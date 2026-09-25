// Helper compartilhado para resolver a chave de IA de uma organização.
// Cada organização pode ter chaves próprias da OpenAI / Anthropic / Gemini
// salvas em `org_ai_credentials` (modelo white-label).
// O roteador `org_ai_routing` decide qual provedor usar para cada capacidade.

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { decryptSecret } from "./meta-crypto.ts";

async function readStoredKey(stored: string | null | undefined): Promise<string> {
  if (!stored) return "";
  if (stored.startsWith("v1:")) {
    try { return await decryptSecret(stored); } catch { return ""; }
  }
  return stored; // legacy plaintext
}

export type AICapability =
  | "agent_chat"
  | "sales_copilot"
  | "audio_transcription"
  | "image_vision"
  | "content_generation"
  | "analysis_insights"
  | "embeddings";

export type AIProvider = "lovable" | "openai" | "anthropic" | "gemini";

export interface ResolvedAIProvider {
  provider: AIProvider;
  apiKey: string;
  model?: string;
  fallbackToLovable: boolean;
  /** Preenchido quando a chave veio do pool da plataforma (Super Admin). */
  platformKeyId?: string;
  keyLabel?: string;
}

/**
 * Busca uma chave do pool da plataforma para o provedor pedido,
 * desde que o plano da empresa libere a IA da plataforma.
 */
async function pickPlatformKey(
  supabase: ReturnType<typeof adminClient>,
  organizationId: string,
  provider: AIProvider,
): Promise<{ id: string; api_key: string; model_default?: string; label: string } | null> {
  try {
    const { data: org } = await supabase
      .from("organizations")
      .select("plan_id, platform_plans!inner(allow_platform_ai, platform_ai_strategy)")
      .eq("id", organizationId)
      .maybeSingle();
    const plan = (org as any)?.platform_plans;
    if (plan?.allow_platform_ai === false) return null;

    const { data, error } = await supabase.rpc("pick_platform_ai_key", {
      p_provider: provider,
      p_strategy: plan?.platform_ai_strategy || "random",
    });
    if (error) {
      console.warn("[ai-credentials] pick_platform_ai_key error:", error);
      return null;
    }
    const row = Array.isArray(data) ? data[0] : data;
    if (!row) return null;
    const key = await readStoredKey(row.api_key_encrypted);
    if (!key) return null;
    return { id: row.id, api_key: key, model_default: row.model_default ?? undefined, label: row.label };
  } catch (e) {
    console.warn("[ai-credentials] pickPlatformKey threw:", e);
    return null;
  }
}

const SUPABASE_URL = Deno.env.get("SUPABASE_URL") ?? Deno.env.get("VITE_SUPABASE_URL")!;
const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;

export function adminClient() {
  return createClient(SUPABASE_URL, SERVICE_KEY, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

// Defaults — usados quando a org não definiu roteamento explícito.
const DEFAULT_ROUTING: Record<AICapability, { provider: AIProvider; model?: string }> = {
  agent_chat:           { provider: "lovable", model: "google/gemini-2.5-flash" },
  sales_copilot:        { provider: "lovable", model: "google/gemini-2.5-flash" },
  audio_transcription:  { provider: "openai",  model: "whisper-1" },
  image_vision:         { provider: "lovable", model: "google/gemini-2.5-flash" },
  content_generation:   { provider: "lovable", model: "google/gemini-3-flash-preview" },
  analysis_insights:    { provider: "lovable", model: "google/gemini-2.5-flash" },
  embeddings:           { provider: "openai",  model: "text-embedding-3-small" },
};

export async function resolveAIProvider(
  organizationId: string,
  capability: AICapability,
): Promise<ResolvedAIProvider> {
  const supabase = adminClient();

  // 1) Lê roteamento da org (se existir).
  const { data: routing } = await supabase
    .from("org_ai_routing")
    .select("provider, model, fallback_to_lovable")
    .eq("organization_id", organizationId)
    .eq("capability", capability)
    .maybeSingle();

  const wanted = routing
    ? { provider: routing.provider as AIProvider, model: routing.model || undefined, fallback: routing.fallback_to_lovable ?? true }
    : { provider: DEFAULT_ROUTING[capability].provider, model: DEFAULT_ROUTING[capability].model, fallback: true };

  // 2) Resolve a chave.
  if (wanted.provider === "lovable") {
    const key = Deno.env.get("LOVABLE_API_KEY");
    if (!key) throw new Error("LOVABLE_API_KEY não configurada na plataforma");
    return { provider: "lovable", apiKey: key, model: wanted.model, fallbackToLovable: false };
  }

  // Provedor externo: tenta chave da org primeiro.
  const { data: cred } = await supabase
    .from("org_ai_credentials")
    .select("api_key_encrypted, model_default")
    .eq("organization_id", organizationId)
    .eq("provider", wanted.provider)
    .maybeSingle();

  if (cred?.api_key_encrypted) {
    const rawKey = await readStoredKey(cred.api_key_encrypted);
    if (rawKey) {
      return {
        provider: wanted.provider,
        apiKey: rawKey,
        model: wanted.model || cred.model_default || undefined,
        fallbackToLovable: wanted.fallback,
      };
    }
  }

  // Sem chave própria: se o plano da empresa libera a IA da plataforma, usa a chave
  // do pool cadastrado pelo Super Admin (transcrição de áudio e leitura de imagem).
  const platformKey = await pickPlatformKey(supabase, organizationId, wanted.provider);
  if (platformKey) {
    return {
      provider: wanted.provider,
      apiKey: platformKey.api_key,
      // Áudio/embeddings usam modelos específicos — o model_default da chave (chat) não serve.
      model:
        capability === "audio_transcription" || capability === "embeddings"
          ? wanted.model || DEFAULT_ROUTING[capability].model
          : wanted.model || platformKey.model_default || DEFAULT_ROUTING[capability].model,
      fallbackToLovable: wanted.fallback,
      platformKeyId: platformKey.id,
      keyLabel: platformKey.label,
    };
  }

  // Multi-tenant exige credencial explícita quando o plano não libera IA da plataforma.
  // Fallback automático para Lovable AI (se permitido pelo roteamento).
  if (wanted.fallback) {
    const lovKey = Deno.env.get("LOVABLE_API_KEY");
    if (lovKey) {
      console.warn(`[ai-credentials] org ${organizationId} pediu ${wanted.provider} para ${capability} mas não tem chave — usando Lovable AI`);
      return { provider: "lovable", apiKey: lovKey, model: DEFAULT_ROUTING[capability].model, fallbackToLovable: false };
    }
  }

  throw new Error(`AI_NO_CREDENTIAL: ${wanted.provider} não configurado para a organização ${organizationId}. Cadastre em Admin → Integrações.`);
}

/**
 * Resolve uma chave OpenAI para capacidades que só rodam na OpenAI
 * (transcrição de áudio e leitura de imagem): chave própria da empresa
 * primeiro, depois o pool de chaves da plataforma (Super Admin).
 */
export async function resolveOpenAIKey(
  organizationId: string,
  capability: AICapability,
): Promise<{ apiKey: string; model?: string; platformKeyId?: string } | null> {
  const supabase = adminClient();

  const { data: cred } = await supabase
    .from("org_ai_credentials")
    .select("api_key_encrypted, model_default")
    .eq("organization_id", organizationId)
    .eq("provider", "openai")
    .maybeSingle();

  if (cred?.api_key_encrypted) {
    const rawKey = await readStoredKey(cred.api_key_encrypted);
    if (rawKey) return { apiKey: rawKey, model: cred.model_default || undefined };
  }

  const platformKey = await pickPlatformKey(supabase, organizationId, "openai");
  if (platformKey) {
    return {
      apiKey: platformKey.api_key,
      model: capability === "image_vision" ? platformKey.model_default || undefined : undefined,
      platformKeyId: platformKey.id,
    };
  }
  return null;
}

export async function logRouterFailure(
  organizationId: string,
  capability: AICapability,
  provider: AIProvider,
  statusCode: number | null,
  errorMessage: string,
  fellBackTo?: AIProvider,
) {
  try {
    const supabase = adminClient();
    await supabase.from("ai_router_failures").insert({
      organization_id: organizationId,
      capability,
      provider,
      status_code: statusCode,
      error_message: errorMessage.slice(0, 500),
      fell_back_to: fellBackTo ?? null,
    });
  } catch (e) {
    console.error("[ai-credentials] failed to log router failure", e);
  }
}
