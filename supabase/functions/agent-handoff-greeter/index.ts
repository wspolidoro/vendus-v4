// Edge function that fires the "incoming" greeting from the new agent after a handoff.
// Called by webchat-bot via background task (EdgeRuntime.waitUntil) so it runs even
// if the lead does not respond. It honors `handoff_delay_seconds` and renders the
// configured `handoff_incoming_message` template with conversation variables.

// deno-lint-ignore-file no-explicit-any
import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { recordLovableUsage } from "../_shared/ai-router.ts";
import { sendWhatsAppForConversation } from "../_shared/whatsapp-router.ts";
import {
  agentMessageDbFields,
  applyAgentMessageSignature,
  resolveAgentMessageAttribution,
  type AgentMessageAttribution,
} from "../_shared/agent-message-attribution.ts";
import { authorizeAgentExecution } from "../_shared/agent-execution-guard.ts";
import { getHandoffTransitionState } from "../_shared/handoff-ordering.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
};

interface GreeterRequest {
  conversation_id: string;
  to_agent_id: string;
  from_agent_name?: string | null;
  product_id?: string | null;
  // Optional pre-computed summary; if absent and agent has handoff_include_summary, we generate one.
  summary?: string | null;
  // Optional delay override (seconds). If omitted, uses agent's handoff_delay_seconds.
  delay_seconds?: number;
  // Optional overrides coming from a configured transfer rule (aba Regras).
  template_override?: string | null;
  include_summary?: boolean | null;
  // Original message that triggered an orchestrator route. When present, the
  // specialist can answer immediately after its configured introduction.
  continuation_message?: string | null;
  // Correlates this greeting with the orchestrator transition that must arrive first.
  handoff_token?: string | null;
}

type HandoffDeliveryKind = "intro" | "continuation";

function renderTemplate(
  template: string,
  vars: Record<string, string | null | undefined>,
): string {
  return template.replace(/\{\{\s*(\w+)\s*\}\}/g, (_m, key) => {
    const v = vars[key];
    return v == null ? "" : String(v);
  }).replace(/\s{2,}/g, " ").trim();
}

async function generateSummary(
  conversationId: string,
  supabase: any,
  apiKey: string,
  organizationId?: string | null,
): Promise<string> {
  try {
    const { data: msgs } = await supabase
      .from("webchat_messages")
      .select("direction, content, created_at")
      .eq("conversation_id", conversationId)
      .order("created_at", { ascending: false })
      .limit(20);

    const history = (msgs || [])
      .reverse()
      .map((m: any) => `${m.direction === "inbound" ? "Lead" : "Agente"}: ${m.content}`)
      .join("\n")
      .slice(0, 4000);

    if (!history.trim()) return "";

    const res = await fetch("https://ai.gateway.lovable.dev/v1/chat/completions", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${apiKey}`,
      },
      body: JSON.stringify({
        model: "google/gemini-2.5-flash-lite",
        messages: [
          {
            role: "system",
            content:
              "Resuma em UMA frase curta (máx 15 palavras) o assunto principal da conversa abaixo. Responda apenas o tema, sem rodeios. Ex: 'sobre o plano premium', 'sobre agendar uma reunião'.",
          },
          { role: "user", content: history },
        ],
        max_tokens: 60,
        temperature: 0.3,
      }),
    });

    if (!res.ok) return "";
    const j = await res.json();
    await recordLovableUsage(supabase, organizationId, 'content_generation', 'google/gemini-2.5-flash-lite', j?.usage, 'agent-handoff-greeter');
    return (j?.choices?.[0]?.message?.content || "").trim().replace(/^["']|["']$/g, "");
  } catch (e) {
    console.warn("[handoff-greeter] summary failed:", e);
    return "";
  }
}

async function deliverViaChannel(
  supabase: any,
  conv: any,
  text: string,
  attribution: AgentMessageAttribution,
  handoffToken?: string | null,
  kind: HandoffDeliveryKind = "intro",
): Promise<void> {
  // 1) Always persist as bot message — this is what the WebChat/Inbox UI displays.
  await supabase.from("webchat_messages").insert({
    conversation_id: conv.id,
    direction: "outbound",
    sender_type: "bot",
    ...agentMessageDbFields(attribution),
    content: text,
    message_type: "text",
    metadata: {
      ...(kind === "intro"
        ? { auto_handoff_intro: true }
        : { auto_handoff_continuation: true }),
      ...(handoffToken ? { handoff_token: handoffToken } : {}),
    },
  });

  const channel = (conv.channel || "chat").toLowerCase();

  // 2) For chat/widget/inbox: persisting is enough — the realtime subscription
  //    in the client will render the message. No extra outbound call needed.
  if (channel === "chat" || channel === "widget" || channel === "inbox") {
    return;
  }

  // 3) For WhatsApp: deliver via originating connection (Meta Cloud ou Evolution).
  if (channel === "whatsapp" && conv.visitor_phone) {
    try {
      const r = await sendWhatsAppForConversation({
        supabase,
        conversation: {
          id: conv.id,
          organization_id: conv.organization_id,
          meta_connection_id: conv.meta_connection_id ?? null,
          evolution_instance_id: conv.evolution_instance_id ?? null,
          visitor_phone: conv.visitor_phone,
        },
        to: conv.visitor_phone,
        text,
      });
      console.log(`[handoff-greeter] kind=${kind} provider=${r.provider} ok=${r.ok} err=${r.error || '-'}`);
    } catch (e) {
      console.warn("[handoff-greeter] wa-router failed (non-fatal):", e);
    }
  }
}

function toCustomerFacingSummary(value: string): string {
  return value
    .replace(/^\s*(?:o\s+)?usu[aá]rio\s+(?:pergunta|quer\s+saber|solicita|pede|deseja\s+saber)\s+(?:sobre\s+)?/i, "")
    .replace(/^\s*(?:o\s+)?cliente\s+(?:pergunta|quer\s+saber|solicita|pede|deseja\s+saber)\s+(?:sobre\s+)?/i, "")
    .replace(/\s+/g, " ")
    .replace(/[.\s]+$/, "")
    .trim()
    .slice(0, 240);
}

type TransitionWaitResult = "ready" | "failed" | "timeout";

async function waitForOrchestratorTransition(
  supabase: any,
  conversationId: string,
  handoffToken: string,
  channel: string | null | undefined,
  timeoutMs = 45_000,
): Promise<TransitionWaitResult> {
  const deadline = Date.now() + timeoutMs;

  while (Date.now() < deadline) {
    const { data: transition, error } = await supabase
      .from("webchat_messages")
      .select("delivery_status, metadata, created_at")
      .eq("conversation_id", conversationId)
      .eq("direction", "outbound")
      .contains("metadata", { orchestrator: true, handoff_token: handoffToken })
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (error) {
      console.warn("[handoff-greeter] transition lookup failed:", error.message);
    } else {
      const state = getHandoffTransitionState(channel, transition);
      if (state === "ready" || state === "failed") return state;
    }

    await new Promise((resolve) => setTimeout(resolve, 500));
  }

  return "timeout";
}

async function hasDeliveredGreeting(
  supabase: any,
  conversationId: string,
  agentId: string,
  handoffToken: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("webchat_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("ai_agent_id", agentId)
    .contains("metadata", { auto_handoff_intro: true, handoff_token: handoffToken })
    .limit(1)
    .maybeSingle();

  return Boolean(data?.id);
}

async function hasDeliveredContinuation(
  supabase: any,
  conversationId: string,
  agentId: string,
  handoffToken: string,
): Promise<boolean> {
  const { data } = await supabase
    .from("webchat_messages")
    .select("id")
    .eq("conversation_id", conversationId)
    .eq("ai_agent_id", agentId)
    .contains("metadata", { auto_handoff_continuation: true, handoff_token: handoffToken })
    .limit(1)
    .maybeSingle();

  return Boolean(data?.id);
}


serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }

  try {
    const body = (await req.json()) as GreeterRequest;
    if (!body?.conversation_id || !body?.to_agent_id) {
      return new Response(JSON.stringify({ error: "missing conversation_id or to_agent_id" }), {
        status: 400,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const supabase = createClient(
      Deno.env.get("SUPABASE_URL")!,
      Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    );

    // Load the new (incoming) agent
    const { data: agent } = await supabase
      .from("product_agents")
      .select(
        "id, name, agent_type, handoff_incoming_message, handoff_delay_seconds, handoff_include_summary, message_delay_seconds, message_signature_enabled, product_id, organization_id, is_active, tool_configs",
      )
      .eq("id", body.to_agent_id)
      .eq("is_active", true)
      .maybeSingle();

    if (!agent) {
      return new Response(JSON.stringify({ ok: true, skipped: "agent_inactive_or_missing", code: "AGENT_EXECUTION_BLOCKED" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    // Use template configurado, ou um padrão amigável se vazio.
    // Garante que o novo agente SEMPRE se apresenta após handoff,
    // evitando que a primeira fala dele seja uma resposta robótica.
    const DEFAULT_TEMPLATE =
      "Oi {{nome}}, aqui é a {{agent_name}} do time. Vou continuar daqui — me conta um pouco mais do que você está pensando? 😊";
    const template = (body.template_override || "").trim()
      || (agent.handoff_incoming_message || "").trim()
      || DEFAULT_TEMPLATE;

    const delaySec =
      typeof body.delay_seconds === "number"
        ? body.delay_seconds
        : (agent.handoff_delay_seconds ?? 4);

    // Load the channel before waiting: provider-backed channels must confirm the
    // orchestrator delivery before the specialist is allowed to introduce itself.
    let { data: conv } = await supabase
      .from("webchat_conversations")
      .select("id, organization_id, channel, visitor_phone, lead_id, current_agent_id, evolution_instance_id, meta_connection_id")
      .eq("id", body.conversation_id)
      .maybeSingle();

    if (!conv) {
      return new Response(JSON.stringify({ error: "conversation not found" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (body.handoff_token) {
      const transitionState = await waitForOrchestratorTransition(
        supabase,
        body.conversation_id,
        body.handoff_token,
        conv.channel,
      );

      if (transitionState !== "ready") {
        const skipped = transitionState === "failed"
          ? "orchestrator_delivery_failed"
          : "orchestrator_delivery_timeout";
        console.warn(`[handoff-greeter] aborting — ${skipped}`);
        return new Response(JSON.stringify({ ok: true, skipped }), {
          headers: { ...corsHeaders, "Content-Type": "application/json" },
        });
      }
    }

    // The agent's configured delay starts only after the orchestrator transition
    // is confirmed. This preserves a natural pause without using time as ordering.
    const wait = Math.max(0, Math.min(60, delaySec));
    if (wait > 0) await new Promise((r) => setTimeout(r, wait * 1000));

    // Re-load conversation because assignment may have changed while waiting.
    const { data: refreshedConv } = await supabase
      .from("webchat_conversations")
      .select("id, organization_id, channel, visitor_phone, lead_id, current_agent_id, evolution_instance_id, meta_connection_id")
      .eq("id", body.conversation_id)
      .maybeSingle();

    if (!refreshedConv) {
      return new Response(JSON.stringify({ error: "conversation not found after wait" }), {
        status: 404,
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }
    conv = refreshedConv;

    // Safety: only send if this agent is still the active one
    if (conv.current_agent_id && conv.current_agent_id !== body.to_agent_id) {
      console.log("[handoff-greeter] aborting — current_agent_id changed");
      return new Response(JSON.stringify({ ok: true, skipped: "agent_changed" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const afterDelayExecution = await authorizeAgentExecution(supabase, {
      agentId: body.to_agent_id,
      organizationId: conv.organization_id,
    });
    if (!afterDelayExecution.allowed) {
      return new Response(JSON.stringify({ ok: true, skipped: afterDelayExecution.reason, code: "AGENT_EXECUTION_BLOCKED" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const greetingAlreadyDelivered = Boolean(
      body.handoff_token &&
      await hasDeliveredGreeting(supabase, conv.id, body.to_agent_id, body.handoff_token)
    );

    // Resolve variables
    let leadName = "";
    let productName = "";
    if (conv.lead_id) {
      const { data: lead } = await supabase
        .from("leads")
        .select("name, full_name")
        .eq("id", conv.lead_id)
        .maybeSingle();
      leadName = (lead?.full_name || lead?.name || "").split(" ")[0] || "";
    }
    if (agent.product_id) {
      const { data: prod } = await supabase
        .from("products")
        .select("name")
        .eq("id", agent.product_id)
        .maybeSingle();
      productName = prod?.name || "";
    }

    // Summary (optional)
    const wantsSummary = typeof body.include_summary === "boolean"
      ? body.include_summary
      : agent.handoff_include_summary !== false;
    let summary = wantsSummary ? (body.summary || "") : "";
    if (!summary && wantsSummary) {
      const apiKey = Deno.env.get("LOVABLE_API_KEY");
      if (apiKey) summary = await generateSummary(conv.id, supabase, apiKey, conv.organization_id);
    }

    const shouldContinue = Boolean(
      body.continuation_message?.trim() &&
      (agent.tool_configs as any)?.respond_on_orchestrator_handoff !== false
    );
    // The routing summary remains internal when an immediate specialist answer
    // follows. Presentation-only handoffs keep {{resumo}} for compatibility,
    // but remove system-like prefixes before showing it to the customer.
    const visibleSummary = shouldContinue ? "" : toCustomerFacingSummary(summary);
    const renderedText = renderTemplate(template, {
      nome: leadName,
      produto: productName,
      agente_anterior: body.from_agent_name || "",
      agent_name: agent.name || "",
      proximo_agente: agent.name || "",
      resumo: visibleSummary,
    });

    const attribution = resolveAgentMessageAttribution(agent);
    const text = applyAgentMessageSignature(renderedText, attribution);

    if (!text) {
      return new Response(JSON.stringify({ ok: true, skipped: "empty_after_render" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    const beforeDeliveryExecution = await authorizeAgentExecution(supabase, {
      agentId: body.to_agent_id,
      organizationId: conv.organization_id,
    });
    if (!beforeDeliveryExecution.allowed) {
      return new Response(JSON.stringify({ ok: true, skipped: beforeDeliveryExecution.reason, code: "AGENT_EXECUTION_BLOCKED" }), {
        headers: { ...corsHeaders, "Content-Type": "application/json" },
      });
    }

    if (!greetingAlreadyDelivered) {
      await deliverViaChannel(supabase, conv, text, attribution, body.handoff_token, "intro");
    }

    let continuationDelivered = false;
    if (shouldContinue) {
      const continuationAlreadyDelivered = Boolean(
        body.handoff_token &&
        await hasDeliveredContinuation(supabase, conv.id, body.to_agent_id, body.handoff_token)
      );

      if (!continuationAlreadyDelivered) {
        const betweenMessagesSec = Math.max(0, Math.min(30, Number(agent.message_delay_seconds ?? 2)));
        if (betweenMessagesSec > 0) {
          await new Promise((resolve) => setTimeout(resolve, betweenMessagesSec * 1000));
        }

        const { data: beforeContinuationConv } = await supabase
          .from("webchat_conversations")
          .select("current_agent_id, status")
          .eq("id", conv.id)
          .maybeSingle();

        if (
          beforeContinuationConv?.current_agent_id === body.to_agent_id &&
          beforeContinuationConv?.status !== "human_active" &&
          beforeContinuationConv?.status !== "waiting_human"
        ) {
          const continuationExecution = await authorizeAgentExecution(supabase, {
            agentId: body.to_agent_id,
            organizationId: conv.organization_id,
          });

          if (continuationExecution.allowed) {
            try {
              const continuationResponse = await fetch(
                `${Deno.env.get("SUPABASE_URL")}/functions/v1/webchat-bot`,
                {
                  method: "POST",
                  headers: {
                    "Content-Type": "application/json",
                    Authorization: `Bearer ${Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")}`,
                  },
                  body: JSON.stringify({
                    conversation_id: conv.id,
                    message: body.continuation_message,
                    product_id: body.product_id || agent.product_id || null,
                    channel: conv.channel || "chat",
                    visitor_name: leadName || undefined,
                    agent_id: body.to_agent_id,
                    handoff_continuation: {
                      token: body.handoff_token || null,
                      internal_summary: summary || null,
                    },
                    agent_config: {
                      agent_name: agent.name || "Assistente",
                      system_prompt: "",
                      knowledge_base: null,
                      faq: [],
                      fallback_message: "Vou confirmar essa informação e já continuo por aqui.",
                      use_product_brain: true,
                    },
                  }),
                },
              );

              if (!continuationResponse.ok) {
                console.warn("[handoff-greeter] continuation generation failed:", continuationResponse.status);
              } else {
                const continuationData = await continuationResponse.json();
                const continuationText = String(
                  continuationData?.response || continuationData?.message?.content || "",
                ).trim();
                if (continuationText) {
                  const { data: finalConvState } = await supabase
                    .from("webchat_conversations")
                    .select("current_agent_id, status")
                    .eq("id", conv.id)
                    .maybeSingle();
                  if (
                    finalConvState?.current_agent_id === body.to_agent_id &&
                    finalConvState?.status !== "human_active" &&
                    finalConvState?.status !== "waiting_human"
                  ) {
                    await deliverViaChannel(
                      supabase,
                      conv,
                      continuationText,
                      attribution,
                      body.handoff_token,
                      "continuation",
                    );
                    continuationDelivered = true;
                  }
                }
              }
            } catch (continuationError) {
              console.warn("[handoff-greeter] continuation failed (non-fatal):", continuationError);
            }
          }
        }
      }
    }

    console.log("[handoff-greeter] delivered →", agent.name, "in conv", conv.id);

    return new Response(JSON.stringify({
      ok: true,
      delivered: !greetingAlreadyDelivered,
      greeting_already_delivered: greetingAlreadyDelivered,
      continuation_delivered: continuationDelivered,
    }), {
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  } catch (e: any) {
    console.error("[handoff-greeter] error:", e);
    return new Response(JSON.stringify({ error: e.message }), {
      status: 500,
      headers: { ...corsHeaders, "Content-Type": "application/json" },
    });
  }
});
