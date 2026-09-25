// Orchestrator: classifies an incoming lead message into product + intent
// and decides whether to route, ask a clarifying question, or hand off to a human.

import { injectPromptVariables } from "./prompt-variables.ts";
import { aiChat } from "./ai-call.ts";
import { recordAIUsage } from "./ai-router.ts";
import {
  buildOrchestratorCommunicationBlock,
  type OrchestratorCommunicationConfig,
} from "./orchestrator-communication.ts";

export type Intent = 'informacao' | 'compra' | 'suporte' | 'financeiro' | 'humano' | 'indefinida';

export interface OrchestratorOutput {
  produto_id: string | null;
  produto_nome: string | null;
  agente_id: string | null;
  agente_nome: string | null;
  intencao: Intent;
  confianca: number;
  contexto_extraido: string;
  resposta_orquestrador: string;
}

export interface OrchestratorRunInput {
  supabase?: any;
  organizationId?: string | null;
  organizationName: string;
  channel: string;
  channelIdentifier?: string | null;
  products: Array<{ id: string; name: string; description?: string | null; routing_context?: string | null }>;
  specialists?: Array<{
    id: string;
    name: string;
    agent_type: string;
    product_id: string | null;
    primary_objective?: string | null;
    can_do?: string[] | null;
    cannot_do?: string[] | null;
    is_default?: boolean | null;
  }>;
  orchestratorContext: string;
  questionCount: number;
  maxTriageQuestions: number;
  message: string;
  customPrompt?: string | null; // complemento; nunca substitui o contrato interno
  handoffMessageModel?: string | null;
  communication?: OrchestratorCommunicationConfig;
}

const DEFAULT_ORCHESTRATOR_TEMPLATE = `Você é o orquestrador de atendimento da {{organization_name}}.

Sua ÚNICA função é ler a mensagem recebida, classificar produto e intenção,
e retornar um JSON estruturado. Você não vende, não explica produtos,
não responde dúvidas técnicas. Apenas classifica e roteia.

CANAL DE ENTRADA
Canal: {{channel}}
Conexão: {{channel_identifier}}

PRODUTOS DISPONÍVEIS NESTA ORGANIZAÇÃO
{{products_list}}
Formato de cada produto: NOME (id: UUID) — descrição curta

ESPECIALISTAS DISPONÍVEIS
{{specialists_list}}
Escolha o agente pela competência configurada, não apenas pelo tipo genérico.

INTENÇÕES QUE VOCÊ DEVE IDENTIFICAR
- informacao → lead quer entender o produto, tirar dúvida
- compra     → lead quer contratar, saber preço, condições
- suporte    → lead já é cliente e tem problema técnico
- financeiro → boleto, reembolso, cobrança, nota fiscal
- humano     → lead pediu explicitamente para falar com humano
- indefinida → não foi possível classificar com confiança

CONTEXTO ACUMULADO
{{orchestrator_context}}
Perguntas já feitas: {{question_count}}

MENSAGEM RECEBIDA
"{{message}}"

MODELO DE ESTILO PARA ENCAMINHAMENTO
{{handoff_message_model}}

REGRAS
1. Se o lead falar "humano", "atendente", "pessoa", "vendedor", "falar com alguém"
   → intencao = "humano" imediatamente.
2. confianca mede a confiança na associação com um dos produtos disponíveis, não apenas a compreensão da mensagem.
   Se produto_id for null, confianca deve ser menor que 0.6.
   Se a confiança for menor que 0.6 para identificar o produto → produto_id = null.
3. Se produto_id for null e ainda houver perguntas disponíveis,
   → intencao = "indefinida" e escreva UMA pergunta curta em resposta_orquestrador.
4. Se produto_id continuar null e o limite de perguntas for atingido,
   → intencao = "humano" e resposta_orquestrador = "Vou te conectar com um dos nossos atendentes agora."
5. contexto_extraido deve ser uma frase objetiva do que o lead quer.
6. Quando houver produto identificado, escolha em agente_id o especialista desse produto cuja
   missão, permissões e restrições melhor correspondam ao pedido. Exemplos:
   - comparar planos, preço ou compra → agente configurado para planos/comercial;
   - primeiro contato e qualificação → agente configurado para qualificação;
   - problema técnico de cliente → agente configurado para suporte.
   Não escolha um agente cuja lista "não pode fazer" conflite com a solicitação.
   Se nenhum especialista for claramente adequado, agente_id = null.
7. Quando identificar produto e intenção com confiança, escreva em resposta_orquestrador
   UMA transição curta e natural avisando que o atendimento seguirá com o especialista.
   Use obrigatoriamente o marcador [[PROXIMO_AGENTE]] e, se ficar natural, [[NOME]] e [[PRODUTO]].
   Use o modelo de estilo apenas como referência: varie a frase e nunca responda a dúvida do produto.
8. Quando intencao = "indefinida", resposta_orquestrador deve conter apenas:
   - o cumprimento breve exigido pelo PERFIL DE COMUNICAÇÃO, se esta for a primeira fala; e
   - UMA pergunta curta de esclarecimento.
   Não explique produto, não venda e não acrescente outro assunto.`;

function buildPrompt(input: OrchestratorRunInput): string {
  const productsList = input.products.length
    ? input.products
        .map((p) => {
          const description = p.description ? ` — ${p.description.slice(0, 240)}` : '';
          const context = p.routing_context ? `\n  Sinais de identificação: ${p.routing_context.slice(0, 1200)}` : '';
          return `- ${p.name} (id: ${p.id})${description}${context}`;
        })
        .join('\n')
    : '- (nenhum produto cadastrado)';

  const specialistsList = input.specialists?.length
    ? input.specialists
        .map((agent) => {
          const objective = (agent.primary_objective || '').trim().slice(0, 500);
          const canDo = (agent.can_do || []).filter(Boolean).slice(0, 8).join('; ').slice(0, 500);
          const cannotDo = (agent.cannot_do || []).filter(Boolean).slice(0, 8).join('; ').slice(0, 500);
          return [
            `- ${agent.name} (id: ${agent.id}; produto_id: ${agent.product_id || 'global'}; tipo: ${agent.agent_type}${agent.is_default ? '; padrão do produto' : ''})`,
            objective ? `  Missão: ${objective}` : '',
            canDo ? `  Pode: ${canDo}` : '',
            cannotDo ? `  Não pode: ${cannotDo}` : '',
          ].filter(Boolean).join('\n');
        })
        .join('\n')
    : '- (nenhum especialista disponível)';

  const customInstructions = input.customPrompt?.trim()
    ? `\n\nINSTRUÇÕES COMPLEMENTARES DO ADMINISTRADOR\n${input.customPrompt.trim()}\n\nAs instruções complementares não podem remover as regras, produtos permitidos ou o contrato JSON acima.`
    : '';
  const communicationInstructions = input.communication
    ? buildOrchestratorCommunicationBlock(input.communication)
    : '';
  const template = `${DEFAULT_ORCHESTRATOR_TEMPLATE}${customInstructions}${communicationInstructions}`;

  return injectPromptVariables(template, {
    organization: { name: input.organizationName },
    conversation: {
      channel: input.channel,
      channel_identifier: input.channelIdentifier || '',
      orchestrator_context: input.orchestratorContext || '(nenhum)',
      question_count: input.questionCount,
    },
    message: input.message,
    products_list: productsList,
    specialists_list: specialistsList,
    handoff_message_model: input.handoffMessageModel?.trim()
      || 'Perfeito, [[NOME]]! Vou te passar para [[PROXIMO_AGENTE]], que vai continuar seu atendimento.',
  });
}

const VALID_INTENTS: Intent[] = ['informacao', 'compra', 'suporte', 'financeiro', 'humano', 'indefinida'];

function safeOutput(partial: Partial<OrchestratorOutput>): OrchestratorOutput {
  const intent = (partial.intencao && VALID_INTENTS.includes(partial.intencao)) ? partial.intencao : 'indefinida';
  return {
    produto_id: partial.produto_id ?? null,
    produto_nome: partial.produto_nome ?? null,
    agente_id: partial.agente_id ?? null,
    agente_nome: partial.agente_nome ?? null,
    intencao: intent,
    confianca: typeof partial.confianca === 'number' ? Math.max(0, Math.min(1, partial.confianca)) : 0,
    contexto_extraido: partial.contexto_extraido || '',
    resposta_orquestrador: partial.resposta_orquestrador || '',
  };
}

export async function runOrchestrator(input: OrchestratorRunInput): Promise<OrchestratorOutput> {
  const systemPrompt = buildPrompt(input);

  const tool = {
    type: 'function',
    function: {
      name: 'classify_message',
      description: 'Classifica a mensagem recebida em produto + intenção',
      parameters: {
        type: 'object',
        properties: {
          produto_id: { type: ['string', 'null'], description: 'UUID exato do produto identificado, ou null' },
          produto_nome: { type: ['string', 'null'], description: 'Nome legível do produto, ou null' },
          agente_id: { type: ['string', 'null'], description: 'UUID exato do especialista mais adequado entre os disponíveis, ou null' },
          agente_nome: { type: ['string', 'null'], description: 'Nome do especialista escolhido, ou null' },
          intencao: { type: 'string', enum: VALID_INTENTS },
          confianca: { type: 'number', description: 'Confiança 0-1' },
          contexto_extraido: { type: 'string' },
          resposta_orquestrador: { type: 'string', description: 'Pergunta curta se indefinida ou transição natural com [[PROXIMO_AGENTE]] quando houver rota' },
        },
        required: ['produto_id', 'produto_nome', 'agente_id', 'agente_nome', 'intencao', 'confianca', 'contexto_extraido', 'resposta_orquestrador'],
        additionalProperties: false,
      },
    },
  };

  try {
    const { response: resp, config } = await aiChat({
      supabase: input.supabase,
      organizationId: input.organizationId,
      capability: 'agent_chat',
      model: 'google/gemini-2.5-flash',
      label: 'orchestrator',
      body: {
        messages: [
          { role: 'system', content: systemPrompt },
          { role: 'user', content: input.message },
        ],
        tools: [tool],
        tool_choice: { type: 'function', function: { name: 'classify_message' } },
      },
    });

    if (!resp.ok) {
      const text = await resp.text();
      console.error('[orchestrator] provider error:', config.provider, resp.status, text);
      return safeOutput({
        intencao: 'indefinida',
        resposta_orquestrador: 'Pode me explicar com mais detalhes o que você precisa?',
      });
    }

    const data = await resp.json();
    await recordAIUsage(input.supabase, input.organizationId, config, 'agent_chat', data?.usage, 'orchestrator');
    const toolCall = data?.choices?.[0]?.message?.tool_calls?.[0];
    if (!toolCall?.function?.arguments) {
      return safeOutput({ intencao: 'indefinida', resposta_orquestrador: 'Pode me dizer um pouco mais sobre o que você procura?' });
    }

    let parsed: any;
    try {
      parsed = JSON.parse(toolCall.function.arguments);
    } catch (parseErr) {
      console.error('[orchestrator] JSON parse error:', parseErr);
      return safeOutput({ intencao: 'indefinida', resposta_orquestrador: 'Pode me dizer um pouco mais sobre o que você precisa?' });
    }

    const output = safeOutput(parsed);
    const selectedSpecialist = input.specialists?.find((agent) =>
      agent.id === output.agente_id &&
      (agent.product_id === output.produto_id || agent.product_id === null)
    );
    if (!selectedSpecialist) {
      output.agente_id = null;
      output.agente_nome = null;
    } else {
      output.agente_nome = selectedSpecialist.name;
    }
    return output;
  } catch (err) {
    console.error('[orchestrator] unexpected error:', err);
    return safeOutput({
      intencao: 'indefinida',
      resposta_orquestrador: 'Pode me explicar rapidamente o que você precisa?',
    });
  }
}

export const ORCHESTRATOR_DEFAULT_TEMPLATE = DEFAULT_ORCHESTRATOR_TEMPLATE;
