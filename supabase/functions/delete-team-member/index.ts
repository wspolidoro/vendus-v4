// Edge Function: delete-team-member
// Remove um membro DA EMPRESA do caller.
// A identidade Auth é global. Esta função remove somente o vínculo da empresa,
// mesmo quando era o último vínculo. Exclusão de conta é um fluxo separado.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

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
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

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

    const body = (await req.json()) as { user_id?: string; organization_id?: string };
    const targetId = (body.user_id || "").trim();
    if (!targetId) return json({ ok: false, error: "user_id é obrigatório" }, 400);
    if (targetId === caller.id) {
      return json({ ok: false, error: "Você não pode excluir a própria conta." }, 400);
    }

    // Empresa em contexto = a do caller (ou a informada, se super admin)
    const { data: callerProfile } = await admin
      .from("profiles")
      .select("organization_id")
      .eq("id", caller.id)
      .maybeSingle();

    const { data: rolesRows } = await admin
      .from("user_roles")
      .select("role")
      .eq("user_id", caller.id);
    const callerRoles = (rolesRows || []).map((r: any) => r.role);
    const isSuper = callerRoles.includes("super_admin");
    if (!isSuper && !callerRoles.includes("admin")) {
      return json({ ok: false, error: "Permissão negada" }, 403);
    }

    const orgId = (isSuper && body.organization_id) || callerProfile?.organization_id;
    if (!orgId) return json({ ok: false, error: "Organização não encontrada" }, 400);

    // A RPC executa a guarda de último admin, remove somente a membership e,
    // se necessário, move o contexto ativo para outra empresa. Ela jamais
    // apaga auth.users.
    const { data: removal, error: removalError } = await userClient.rpc(
      "remove_user_from_organization",
      { p_user_id: targetId, p_organization_id: orgId },
    );
    if (removalError) {
      const message = removalError.message || "Falha ao remover vínculo";
      if (message.includes("last_admin")) {
        return json({
          ok: false,
          error: "Não é possível remover o último administrador de uma empresa não arquivada.",
          code: "last_admin",
        }, 409);
      }
      if (message.includes("membership_not_found")) {
        return json({ ok: false, error: "Este usuário não pertence à empresa.", code: "membership_not_found" }, 404);
      }
      if (message.includes("forbidden")) {
        return json({ ok: false, error: "Permissão negada", code: "forbidden" }, 403);
      }
      return json({ ok: false, error: message }, 422);
    }

    // ---- Limpeza operacional escopada nesta empresa -------------------------

    // Setores e squads desta empresa
    const { data: orgSectors } = await admin
      .from("sectors")
      .select("id")
      .eq("organization_id", orgId);
    const sectorIds = (orgSectors || []).map((s: any) => s.id);
    if (sectorIds.length > 0) {
      await admin
        .from("sector_members")
        .delete()
        .eq("user_id", targetId)
        .in("sector_id", sectorIds);
    }

    const { data: orgSquads } = await admin
      .from("sales_squads")
      .select("id")
      .eq("organization_id", orgId);
    const squadIds = (orgSquads || []).map((s: any) => s.id);
    if (squadIds.length > 0) {
      await admin
        .from("squad_members")
        .delete()
        .eq("user_id", targetId)
        .in("squad_id", squadIds);
    }

    // Libera carteira desta empresa
    await admin
      .from("leads")
      .update({ assigned_to: null })
      .eq("assigned_to", targetId)
      .eq("organization_id", orgId);
    await admin
      .from("deals")
      .update({ seller_id: null })
      .eq("seller_id", targetId)
      .eq("organization_id", orgId);

    return json({
      ...(removal as Record<string, unknown>),
      ok: true,
      mode: "membership_removed",
      identity_preserved: true,
    });
  } catch (err) {
    console.error("[delete-team-member] error:", err);
    return json({ ok: false, error: (err as Error).message || "Erro interno" }, 500);
  }
});
