// Central, fail-closed authorization for every customer-facing AI action.
//
// Agent rows are deliberately fetched without caches: deactivation is an
// operational kill switch and must take effect even while a response is being
// generated or a queued job is already running.

export type AgentExecutionBlockReason =
  | "agent_id_missing"
  | "agent_lookup_failed"
  | "agent_not_found"
  | "agent_inactive"
  | "agent_organization_mismatch";

export type AgentExecutionAuthorization =
  | {
      allowed: true;
      agent: { id: string; organization_id: string | null; is_active: true };
    }
  | {
      allowed: false;
      reason: AgentExecutionBlockReason;
    };

type AgentGuardClient = {
  from(table: string): unknown;
};

type AgentGuardQuery = {
  select(columns: string): {
    eq(column: string, value: string): {
      maybeSingle(): PromiseLike<{
        data: { id: string; organization_id: string | null; is_active: boolean } | null;
        error: unknown;
      }>;
    };
  };
};

export async function authorizeAgentExecution(
  supabase: AgentGuardClient,
  input: { agentId?: string | null; organizationId?: string | null },
): Promise<AgentExecutionAuthorization> {
  const agentId = String(input.agentId ?? "").trim();
  if (!agentId) return { allowed: false, reason: "agent_id_missing" };

  const query = supabase.from("product_agents") as AgentGuardQuery;
  const { data, error } = await query
    .select("id, organization_id, is_active")
    .eq("id", agentId)
    .maybeSingle();

  if (error) return { allowed: false, reason: "agent_lookup_failed" };
  if (!data) return { allowed: false, reason: "agent_not_found" };
  if (data.is_active !== true) return { allowed: false, reason: "agent_inactive" };
  if (input.organizationId && data.organization_id !== input.organizationId) {
    return { allowed: false, reason: "agent_organization_mismatch" };
  }

  return {
    allowed: true,
    agent: {
      id: data.id,
      organization_id: data.organization_id ?? null,
      is_active: true,
    },
  };
}
