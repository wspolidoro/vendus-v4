// Autorização compartilhada para funções que rodam com service role.
// Aceita: (1) chamadas internas com SERVICE_ROLE_KEY, (2) usuário autenticado
// que pertence à organização alvo (ou super_admin).

import { createClient } from "https://esm.sh/@supabase/supabase-js@2";

const JSON_HEADERS = { "Content-Type": "application/json" };

export function isServiceRoleCall(req: Request): boolean {
  const serviceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")?.trim();
  const authHeader = req.headers.get("Authorization")?.trim();
  if (!serviceKey || !authHeader?.startsWith("Bearer ")) return false;
  return authHeader.slice("Bearer ".length).trim() === serviceKey;
}

export type CallerAuthResult =
  | { ok: true; userId: string | null; serviceRole: boolean; role: string | null }
  | { ok: false; status: number; error: string };

export type AuthorizeOrgCallerOptions = {
  allowedRoles?: string[];
};

/**
 * Verifica se o requisitante pode executar ações na organização informada.
 * Falha fechado quando a organização não foi informada. Isso impede que uma
 * chamada autenticada transforme um endpoint service-role em um proxy global.
 */
export async function authorizeOrgCaller(
  req: Request,
  organizationId: string | null | undefined,
  options: AuthorizeOrgCallerOptions = {},
): Promise<CallerAuthResult> {
  if (isServiceRoleCall(req)) {
    return { ok: true, userId: null, serviceRole: true, role: "service_role" };
  }

  if (!organizationId) return { ok: false, status: 400, error: "organization_required" };

  const authHeader = req.headers.get("Authorization") ?? "";
  const token = authHeader.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) return { ok: false, status: 401, error: "unauthorized" };

  const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
  const anonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? Deno.env.get("SUPABASE_PUBLISHABLE_KEY") ?? "";
  const authClient = createClient(supabaseUrl, anonKey, {
    global: { headers: { Authorization: `Bearer ${token}` } },
  });

  const { data: userData, error: userErr } = await authClient.auth.getUser();
  const user = userData?.user;
  if (userErr || !user) return { ok: false, status: 401, error: "unauthorized" };

  const admin = createClient(supabaseUrl, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  const { data: isSuper } = await admin.rpc("has_role", {
    _user_id: user.id,
    _role: "super_admin",
  });
  if (isSuper === true) {
    return { ok: true, userId: user.id, serviceRole: false, role: "super_admin" };
  }

  const { data: membership } = await admin
    .from("user_organizations")
    .select("role")
    .eq("user_id", user.id)
    .eq("organization_id", organizationId)
    .maybeSingle();
  if (!membership) return { ok: false, status: 403, error: "forbidden" };

  const role = typeof membership.role === "string" ? membership.role : null;
  if (options.allowedRoles?.length && (!role || !options.allowedRoles.includes(role))) {
    return { ok: false, status: 403, error: "insufficient_role" };
  }

  return { ok: true, userId: user.id, serviceRole: false, role };
}

export function authErrorResponse(
  result: Extract<CallerAuthResult, { ok: false }>,
  corsHeaders: Record<string, string>,
): Response {
  return new Response(JSON.stringify({ error: result.error }), {
    status: result.status,
    headers: { ...corsHeaders, ...JSON_HEADERS },
  });
}
