export type OrchestratorDecision = 'human' | 'clarify' | 'route';

export interface OrchestratorDecisionInput {
  intent: string;
  confidence: number;
  productId: string | null;
  allowedProductIds: ReadonlySet<string>;
  questionCount: number;
  maxQuestions: number;
  minConfidence: number;
}

export function decideOrchestratorAction(input: OrchestratorDecisionInput): OrchestratorDecision {
  if (input.intent === 'humano') return 'human';

  const productIsRoutable = Boolean(
    input.productId && input.allowedProductIds.has(input.productId),
  );
  const needsClarification = input.confidence < input.minConfidence || !productIsRoutable;

  if (needsClarification) {
    return input.questionCount >= input.maxQuestions ? 'human' : 'clarify';
  }

  return 'route';
}

const NEXT_AGENT_MARKER = /(?:\[\[|\{\{)\s*proximo_agente\s*(?:\]\]|\}\})/i;

export function getOrchestratorClarification(
  _intent: string,
  suggestedResponse: string | null | undefined,
): string {
  const suggestion = suggestedResponse?.trim() || '';
  // When the decision layer already chose "clarify", a safe model suggestion
  // should keep the configured receptionist tone regardless of the tentative
  // intent label. A transfer marker is never valid in this branch.
  if (suggestion && !NEXT_AGENT_MARKER.test(suggestion)) {
    return suggestion;
  }

  return 'Para eu te encaminhar corretamente, pode me dizer de qual produto ou plano você está falando?';
}
