import {
  buildHumanizationPromptBlock,
  type HumanizationConfig,
} from "./humanizer.ts";

export interface OrchestratorCommunicationConfig {
  agentName?: string | null;
  visitorName?: string | null;
  shouldGreet?: boolean;
  timezone?: string | null;
  toneStyle?: string | null;
  messageStyle?: string | null;
  alwaysEndWithQuestion?: boolean | null;
  requiredPhrases?: string[] | null;
  prohibitedPhrases?: string[] | null;
  humanization?: HumanizationConfig | null;
  reactionContext?: string | null;
}

export function getTimeBasedGreeting(
  timezone = "America/Sao_Paulo",
  now = new Date(),
): "Bom dia" | "Boa tarde" | "Boa noite" {
  let hour = now.getHours();
  try {
    const parts = new Intl.DateTimeFormat("en-US", {
      timeZone: timezone,
      hour: "2-digit",
      hour12: false,
    }).formatToParts(now);
    const parsed = Number(parts.find((part) => part.type === "hour")?.value);
    if (Number.isFinite(parsed)) hour = parsed === 24 ? 0 : parsed;
  } catch {
    // Invalid/missing tenant timezone: retain the runtime's local hour.
  }

  if (hour < 12) return "Bom dia";
  if (hour < 18) return "Boa tarde";
  return "Boa noite";
}

export function buildOrchestratorCommunicationBlock(
  config: OrchestratorCommunicationConfig,
): string {
  const toneRules: Record<string, string> = {
    formal: "formal, respeitoso e profissional, sem frieza",
    consultive: "consultivo, seguro e acolhedor, conduzindo com perguntas claras",
    friendly: "amigável, simpático e próximo, como uma boa recepcionista",
    technical: "preciso e objetivo, mas acessível e cordial",
  };
  const lengthRules: Record<string, string> = {
    short: "até 2 linhas curtas",
    balanced: "até 3 ou 4 linhas curtas",
    detailed: "até 5 ou 6 linhas curtas",
  };

  const agentName = String(config.agentName || "Atendente").trim();
  const visitorName = String(config.visitorName || "").trim();
  const salutation = getTimeBasedGreeting(config.timezone || undefined);
  const greeting = visitorName ? `${salutation}, ${visitorName}!` : `${salutation}!`;
  const required = (config.requiredPhrases || []).map((value) => value.trim()).filter(Boolean);
  const prohibited = (config.prohibitedPhrases || []).map((value) => value.trim()).filter(Boolean);

  const rules = [
    "\n\nPERFIL DE COMUNICAÇÃO DA RECEPCIONISTA (obrigatório):",
    `- Seu nome é ${agentName}.`,
    `- Tom: ${toneRules[config.toneStyle || ""] || toneRules.friendly}.`,
    `- Tamanho: ${lengthRules[config.messageStyle || ""] || lengthRules.balanced}.`,
    "- Fale como uma atendente humana: primeiro acolha, depois faça a pergunta necessária para encaminhar.",
    "- Use o primeiro nome com naturalidade, sem repetir em todas as mensagens.",
  ];

  if (config.shouldGreet) {
    rules.push(
      `- Esta é sua PRIMEIRA fala nesta conversa. Comece exatamente pelo cumprimento contextual "${greeting}" e só então continue.`,
    );
  } else {
    rules.push("- O cliente já foi cumprimentado. NÃO repita bom dia, boa tarde, boa noite nem se apresente novamente.");
  }

  if (config.alwaysEndWithQuestion) {
    rules.push("- Em perguntas de triagem, termine com UMA pergunta que avance o encaminhamento. A mensagem final de transferência pode ser afirmativa.");
  }
  if (required.length) rules.push(`- Inclua estas expressões quando couber naturalmente: ${required.join("; ")}.`);
  if (prohibited.length) rules.push(`- Nunca use estas expressões: ${prohibited.join("; ")}.`);
  if (config.reactionContext?.trim()) {
    rules.push(`- Contexto imediato desta mensagem: ${config.reactionContext.trim()}`);
  }

  const humanizationBlock = buildHumanizationPromptBlock(config.humanization);
  if (humanizationBlock) rules.push(humanizationBlock);

  return rules.join("\n");
}
