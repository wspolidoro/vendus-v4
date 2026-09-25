// Edge Function: delete-organization
// O nome da função é preservado por compatibilidade, mas a operação padrão é
// arquivamento lógico. Nenhuma identidade Auth é removida neste fluxo.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

type Action = "archive" | "restore";

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
  if (req.method !== "POST") return json({ ok: false, error: "method_not_allowed" }, 405);

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ ok: false, error: "Não autenticado" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: { user: caller } } = await userClient.auth.getUser();
    if (!caller) return json({ ok: false, error: "Sessão inválida" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });
    const { data: isSuper } = await admin.rpc("is_super_admin", { _user_id: caller.id });
    if (!isSuper) return json({ ok: false, error: "Permissão negada" }, 403);

    const body = (await req.json()) as {
      organization_id?: string;
      action?: Action;
      reason?: string;
    };
    const organizationId = (body.organization_id || "").trim();
    const action: Action = body.action || "archive";
    const reason = (body.reason || "manual (super admin)").trim();
    if (!organizationId) {
      return json({ ok: false, error: "organization_id obrigatório" }, 400);
    }
    if (action !== "archive" && action !== "restore") {
      return json({ ok: false, error: "Ação inválida" }, 400);
    }

    const rpcName = action === "archive"
      ? "archive_organization"
      : "restore_archived_organization";
    const rpcArgs = action === "archive"
      ? { _organization_id: organizationId, _reason: reason }
      : { _organization_id: organizationId };
    const { data, error } = await userClient.rpc(rpcName, rpcArgs);
    if (error) {
      const message = error.message || "Falha ao atualizar empresa";
      const status = /not_authenticated/i.test(message)
        ? 401
        : /forbidden/i.test(message)
          ? 403
          : /not_found/i.test(message)
            ? 404
            : 422;
      return json({ ok: false, error: message }, status);
    }

    // Ao arquivar, tenta derrubar sessões externas. Falha aqui não desfaz o
    // arquivamento seguro já concluído no banco.
    if (action === "archive") {
      try {
        const { data: settings } = await admin
          .from("platform_settings")
          .select("evolution_global_url, evolution_global_token")
          .limit(1)
          .maybeSingle();
        const url = (settings as any)?.evolution_global_url;
        const token = (settings as any)?.evolution_global_token;
        if (url && token) {
          const { data: instances } = await admin
            .from("evolution_instances")
            .select("name")
            .eq("organization_id", organizationId);
          for (const instance of instances ?? []) {
            try {
              await fetch(
                `${url.replace(/\/$/, "")}/instance/logout/${encodeURIComponent((instance as any).name)}`,
                { method: "DELETE", headers: { apikey: token } },
              );
            } catch (logoutError) {
              console.warn("[delete-organization] evolution logout failed:", logoutError);
            }
          }
        }
      } catch (externalError) {
        console.warn("[delete-organization] external shutdown skipped:", externalError);
      }
    }

    return json({
      ...(data as Record<string, unknown>),
      ok: true,
      action,
      identities_deleted: 0,
    });
  } catch (err) {
    console.error("[delete-organization] error:", err);
    return json({ ok: false, error: (err as Error).message || "Erro interno" }, 500);
  }
});
