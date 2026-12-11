import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
import { normalizePhoneBR } from "../_shared/phone.ts";
import { advanceLeadOnFirstHumanContact } from "../_shared/advance-lead-first-contact.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version",
};

type WhatsAppProvider = "evolution" | "meta";

type StartConversationBody = {
  phone?: unknown;
  lead_id?: string | null;
  lead_name?: string | null;
  initial_message?: string | null;
  provider?: WhatsAppProvider;
  connection_id?: string | null;
  source_conversation_id?: string | null;
};

type SupabaseClient = ReturnType<typeof createClient>;

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response(null, { headers: corsHeaders });

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL")!;
    const supabaseKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const supabase = createClient(supabaseUrl, supabaseKey);

    const authHeader = req.headers.get("Authorization");
    if (!authHeader?.startsWith("Bearer ")) return json({ error: "Unauthorized" }, 401);

    const token = authHeader.slice("Bearer ".length);
    const { data: { user }, error: authError } = await supabase.auth.getUser(token);
    if (authError || !user) return json({ error: "Unauthorized" }, 401);

    const { data: profile, error: profileError } = await supabase
      .from("profiles")
      .select("organization_id")
      .eq("id", user.id)
      .maybeSingle();

    if (profileError || !profile?.organization_id) {
      return json({ error: "No organization" }, 400);
    }

    const { assertOrgActive } = await import("../_shared/org-status.ts");
    const organizationGuard = await assertOrgActive(supabase, profile.organization_id);
    if (!organizationGuard.ok) {
      return json(organizationGuard.body, organizationGuard.status);
    }

    const body = await req.json().catch(() => null) as StartConversationBody | null;
    if (!body) return json({ error: "Invalid request body" }, 400);

    const normalizedPhone = normalizePhoneBR(body.phone);
    if (!normalizedPhone || !/^55\d{10,11}$/.test(normalizedPhone)) {
      return json({
        error: "Invalid phone",
        code: "INVALID_PHONE",
        message: "O telefone informado não é válido para iniciar uma conversa.",
      }, 400);
    }

    let provider = body.provider;
    let connectionId = body.connection_id;
    if ((!provider || !connectionId) && body.source_conversation_id) {
      const { data: sourceConversation } = await supabase
        .from("webchat_conversations")
        .select("meta_connection_id, evolution_instance_id")
        .eq("id", body.source_conversation_id)
        .eq("organization_id", profile.organization_id)
        .eq("channel", "whatsapp")
        .maybeSingle();

      if (sourceConversation?.meta_connection_id) {
        provider = "meta";
        connectionId = sourceConversation.meta_connection_id;
      } else if (sourceConversation?.evolution_instance_id) {
        provider = "evolution";
        connectionId = sourceConversation.evolution_instance_id;
      }
    }
    if ((provider !== "meta" && provider !== "evolution") || !connectionId) {
      return json({
        error: "Active connection is required",
        code: "CONNECTION_NOT_ACTIVE",
        message: "Selecione uma conexão WhatsApp ativa.",
      }, 400);
    }

    const connectionIsActive = await validateConnection(
      supabase,
      profile.organization_id,
      provider,
      connectionId,
    );
    if (!connectionIsActive) {
      return json({
        error: "Connection not active",
        code: "CONNECTION_NOT_ACTIVE",
        message: "A conexão WhatsApp selecionada não está ativa.",
      }, 422);
    }

    let validatedLead: { id: string; name: string; phone: string | null } | null = null;
    if (body.lead_id) {
      const { data: lead, error: leadError } = await supabase
        .from("leads")
        .select("id, name, phone")
        .eq("id", body.lead_id)
        .eq("organization_id", profile.organization_id)
        .maybeSingle();

      if (leadError || !lead) {
        return json({
          error: "Lead not found",
          code: "LEAD_NOT_FOUND",
          message: "O lead não existe mais ou pertence a outra empresa.",
        }, 404);
      }
      validatedLead = lead;
    }

    const trimmedInitialMessage = body.initial_message?.trim() || null;
    if (trimmedInitialMessage && trimmedInitialMessage.length > 4096) {
      return json({
        error: "Initial message is too long",
        message: "A primeira mensagem deve ter no máximo 4.096 caracteres.",
      }, 400);
    }

    let conversationLookup = supabase
      .from("webchat_conversations")
      .select("id, status, assigned_user_id, lead_id")
      .eq("organization_id", profile.organization_id)
      .eq("channel", "whatsapp")
      .eq("visitor_phone", normalizedPhone);

    conversationLookup = provider === "meta"
      ? conversationLookup.eq("meta_connection_id", connectionId)
      : conversationLookup
        .eq("evolution_instance_id", connectionId)
        .is("meta_connection_id", null);

    const { data: conversations, error: lookupError } = await conversationLookup
      .order("last_message_at", { ascending: false, nullsFirst: false })
      .order("created_at", { ascending: false })
      .limit(10);

    if (lookupError) {
      console.error("[start-whatsapp-conversation] lookup failed", lookupError);
      return json({ error: lookupError.message || "Conversation lookup failed" }, 500);
    }

    const existing = conversations?.find((conversation) => conversation.status !== "closed")
      ?? conversations?.[0]
      ?? null;

    if (existing) {
      if (
        existing.status !== "closed"
        && existing.assigned_user_id
        && existing.assigned_user_id !== user.id
      ) {
        return assignedElsewhere(existing.id);
      }

      const { data: updatedConversation, error: updateError } = await supabase
        .from("webchat_conversations")
        .update(conversationAssignment({
          userId: user.id,
          leadId: existing.lead_id || validatedLead?.id || null,
          provider,
          connectionId,
        }))
        .eq("id", existing.id)
        .eq("organization_id", profile.organization_id)
        .or(`assigned_user_id.is.null,assigned_user_id.eq.${user.id},status.eq.closed`)
        .select("id")
        .maybeSingle();

      if (updateError) {
        console.error("[start-whatsapp-conversation] existing update failed", updateError);
        return json({ error: "Conversation update failed" }, 500);
      }
      if (!updatedConversation) return assignedElsewhere(existing.id);

      await logAssignment(supabase, existing.id, existing.assigned_user_id, user.id);
      await claimLeadForUser(supabase, existing.lead_id || validatedLead?.id || null, user.id);

      const messageWarning = await sendInitialMessage({
        supabase,
        provider,
        connectionId,
        organizationId: profile.organization_id,
        conversationId: existing.id,
        normalizedPhone,
        initialMessage: trimmedInitialMessage,
        senderId: user.id,
      });
      if (trimmedInitialMessage && !messageWarning) {
        await advanceLeadOnFirstHumanContact({
          supabase,
          conversationId: existing.id,
          userId: user.id,
          channel: "whatsapp",
        });
      }

      return json({
        conversation_id: existing.id,
        is_new: false,
        message_warning: messageWarning,
      });
    }

    const { data: widget } = await supabase
      .from("webchat_widgets")
      .select("id")
      .eq("organization_id", profile.organization_id)
      .eq("is_active", true)
      .limit(1)
      .maybeSingle();

    const conversationData = {
      organization_id: profile.organization_id,
      visitor_id: crypto.randomUUID(),
      channel: "whatsapp",
      status: "human_active",
      assigned_user_id: user.id,
      accepted_at: new Date().toISOString(),
      accepted_by: user.id,
      current_agent_id: null,
      visitor_phone: normalizedPhone,
      visitor_phone_normalized: normalizedPhone,
      visitor_name: validatedLead?.name || body.lead_name?.trim() || normalizedPhone,
      widget_id: widget?.id || null,
      lead_id: validatedLead?.id || null,
      meta_connection_id: provider === "meta" ? connectionId : null,
      evolution_instance_id: provider === "evolution" ? connectionId : null,
    };

    let { data: newConversation, error: insertError } = await supabase
      .from("webchat_conversations")
      .insert(conversationData)
      .select("id, status, assigned_user_id, lead_id")
      .single();
    let isNew = true;
    let previousAssigneeForAudit: string | null = null;

    if (insertError?.code === "23505") {
      let raceLookup = supabase
        .from("webchat_conversations")
        .select("id, status, assigned_user_id, lead_id")
        .eq("organization_id", profile.organization_id)
        .eq("channel", "whatsapp")
        .eq("visitor_phone", normalizedPhone)
        .neq("status", "closed");

      raceLookup = provider === "meta"
        ? raceLookup.eq("meta_connection_id", connectionId)
        : raceLookup
          .eq("evolution_instance_id", connectionId)
          .is("meta_connection_id", null);

      const { data: raceWinner } = await raceLookup
        .limit(1)
        .maybeSingle();

      if (raceWinner?.assigned_user_id && raceWinner.assigned_user_id !== user.id) {
        return assignedElsewhere(raceWinner.id);
      }

      if (raceWinner?.id) {
        const { data: updatedRaceWinner, error: raceUpdateError } = await supabase
          .from("webchat_conversations")
          .update(conversationAssignment({
            userId: user.id,
            leadId: raceWinner.lead_id || validatedLead?.id || null,
            provider,
            connectionId,
          }))
          .eq("id", raceWinner.id)
          .eq("organization_id", profile.organization_id)
          .or(`assigned_user_id.is.null,assigned_user_id.eq.${user.id},status.eq.closed`)
          .select("id")
          .maybeSingle();

        if (raceUpdateError) {
          console.error("[start-whatsapp-conversation] race update failed", raceUpdateError);
          return json({ error: "Conversation update failed" }, 500);
        }
        if (!updatedRaceWinner) return assignedElsewhere(raceWinner.id);
        newConversation = raceWinner;
        insertError = null;
        isNew = false;
        previousAssigneeForAudit = raceWinner.assigned_user_id;
      }
    }

    if (insertError || !newConversation?.id) {
      console.error("[start-whatsapp-conversation] insert failed", insertError);
      return json({ error: "Conversation creation failed" }, 500);
    }

    await logAssignment(
      supabase,
      newConversation.id,
      previousAssigneeForAudit,
      user.id,
    );

    await claimLeadForUser(
      supabase,
      newConversation.lead_id || validatedLead?.id || null,
      user.id,
    );

    const messageWarning = await sendInitialMessage({
      supabase,
      provider,
      connectionId,
      organizationId: profile.organization_id,
      conversationId: newConversation.id,
      normalizedPhone,
      initialMessage: trimmedInitialMessage,
      senderId: user.id,
    });
    if (trimmedInitialMessage && !messageWarning) {
      await advanceLeadOnFirstHumanContact({
        supabase,
        conversationId: newConversation.id,
        userId: user.id,
        channel: "whatsapp",
      });
    }

    return json({
      conversation_id: newConversation.id,
      is_new: isNew,
      message_warning: messageWarning,
    });
  } catch (error) {
    console.error("[start-whatsapp-conversation] unexpected error", error);
    return json({ error: "Unexpected error" }, 500);
  }
});

function assignedElsewhere(conversationId: string): Response {
  return json({
    error: "Conversation assigned to another user",
    code: "CONVERSATION_ASSIGNED_TO_ANOTHER_USER",
    message: "Este número já está em atendimento com outra pessoa.",
    conversation_id: conversationId,
  }, 409);
}

function conversationAssignment({
  userId,
  leadId,
  provider,
  connectionId,
}: {
  userId: string;
  leadId: string | null;
  provider: WhatsAppProvider;
  connectionId: string;
}) {
  return {
    assigned_user_id: userId,
    status: "human_active",
    closed_at: null,
    accepted_at: new Date().toISOString(),
    accepted_by: userId,
    current_agent_id: null,
    lead_id: leadId,
    meta_connection_id: provider === "meta" ? connectionId : null,
    evolution_instance_id: provider === "evolution" ? connectionId : null,
  };
}

async function claimLeadForUser(
  supabase: SupabaseClient,
  leadId: string | null,
  userId: string,
): Promise<void> {
  if (!leadId) return;
  try {
    const { data: lead } = await supabase
      .from("leads")
      .select("id, assigned_to")
      .eq("id", leadId)
      .maybeSingle();

    if (!lead || lead.assigned_to) return;

    const { error: claimError } = await supabase
      .from("leads")
      .update({ assigned_to: userId, updated_at: new Date().toISOString() })
      .eq("id", leadId)
      .is("assigned_to", null);

    if (claimError) {
      console.error("[start-whatsapp-conversation] lead claim failed", claimError);
      return;
    }

    const { data: profile } = await supabase
      .from("profiles")
      .select("full_name")
      .eq("id", userId)
      .maybeSingle();

    await supabase.from("lead_transfer_history").insert({
      lead_id: leadId,
      from_user_id: null,
      to_user_id: userId,
      transferred_by: userId,
      reason: "Conversa iniciada pelo vendedor",
    });

    await supabase.from("lead_notes").insert({
      lead_id: leadId,
      author_id: userId,
      content: `Lead vinculado a ${profile?.full_name || "agente"} ao iniciar a conversa no WhatsApp`,
    });
  } catch (e) {
    console.warn("[start-whatsapp-conversation] lead claim non-fatal", (e as Error).message);
  }
}


async function logAssignment(
  supabase: SupabaseClient,
  conversationId: string,
  previousAssigneeId: string | null,
  userId: string,
): Promise<void> {
  if (previousAssigneeId === userId) return;

  const { error } = await supabase.from("webchat_assignment_events").insert({
    conversation_id: conversationId,
    from_user_id: previousAssigneeId,
    to_user_id: userId,
    action: previousAssigneeId ? "transferred" : "assigned",
  });
  if (error) {
    console.error("[start-whatsapp-conversation] assignment audit failed", error);
  }
}

async function validateConnection(
  supabase: SupabaseClient,
  organizationId: string,
  provider: WhatsAppProvider,
  connectionId: string,
): Promise<boolean> {
  if (provider === "meta") {
    const { data, error } = await supabase
      .from("whatsapp_meta_connections")
      .select("id, status")
      .eq("id", connectionId)
      .eq("organization_id", organizationId)
      .maybeSingle();
    return !error && data?.status === "active";
  }

  const { data, error } = await supabase
    .from("evolution_instances")
    .select("id, status")
    .eq("id", connectionId)
    .eq("organization_id", organizationId)
    .maybeSingle();
  return !error && (data?.status === "connected" || data?.status === "active");
}

async function sendInitialMessage({
  supabase,
  provider,
  connectionId,
  organizationId,
  conversationId,
  normalizedPhone,
  initialMessage,
  senderId,
}: {
  supabase: SupabaseClient;
  provider: WhatsAppProvider;
  connectionId: string;
  organizationId: string;
  conversationId: string;
  normalizedPhone: string;
  initialMessage: string | null;
  senderId: string;
}): Promise<string | null> {
  if (!initialMessage) return null;

  if (provider === "meta") {
    const { data, error } = await supabase.functions.invoke("meta-whatsapp-send", {
      body: {
        connection_id: connectionId,
        organization_id: organizationId,
        to: normalizedPhone,
        conversation_id: conversationId,
        type: "text",
        text: initialMessage,
      },
    });
    if (error || data?.ok === false || data?.error) {
      console.error("[start-whatsapp-conversation] Meta initial send failed", error || data?.error);
      return data?.message || "A conversa foi aberta, mas a primeira mensagem não pôde ser enviada.";
    }
    return null;
  }

  const { data, error } = await supabase.functions.invoke("evolution-send", {
    body: {
      organization_id: organizationId,
      instance_id: connectionId,
      conversation_id: conversationId,
      type: "text",
      to: normalizedPhone,
      payload: { text: initialMessage },
    },
  });

  if (error || data?.ok === false || data?.error) {
    console.error("[start-whatsapp-conversation] Evolution initial send failed", error || data?.error);
    const detail = data?.error || (error instanceof Error ? error.message : null);
    return detail
      ? `A conversa foi aberta, mas a mensagem falhou: ${detail}`
      : "A conversa foi aberta, mas a primeira mensagem não pôde ser enviada.";
  }

  const { error: messageError } = await supabase.from("webchat_messages").insert({
    conversation_id: conversationId,
    direction: "outbound",
    sender_type: "agent",
    sender_id: senderId,
    content: initialMessage,
    content_type: "text",
    delivery_status: "sent",
    metadata: { provider: "evolution", started_from_lead: true },
  });

  if (messageError) {
    console.error("[start-whatsapp-conversation] sent message persistence failed", messageError);
    return "A mensagem foi enviada, mas não foi possível registrá-la no histórico.";
  }

  await supabase
    .from("webchat_conversations")
    .update({ last_message_at: new Date().toISOString() })
    .eq("id", conversationId)
    .eq("organization_id", organizationId);

  return null;
}
