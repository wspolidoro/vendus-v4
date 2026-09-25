# Usar as chaves OpenAI da plataforma na transcrição de áudio e leitura de imagem

## Situação hoje (verificado)

- Existe 1 chave OpenAI ativa no pool da plataforma ("OpenAi Clientes", modelo padrão `gpt-5`).
- Os 4 planos (Start, Pro, Escala, Piloto Mia) estão com IA da plataforma liberada, mas com provedor da plataforma definido como Lovable.
- Transcrição de áudio e embeddings só funcionam via OpenAI. Como o pool do plano é "Lovable", o sistema exige que **cada empresa** cadastre a própria chave OpenAI — por isso o campo "Provedor" da Transcrição aparece vazio/bloqueado ("sem chave") e o áudio falha com "cadastre sua chave OpenAI".
- A leitura de imagem tem o mesmo bloqueio quando a empresa escolhe OpenAI sem ter chave própria.

## O que muda

Para empresas cujo plano tem IA liberada:

1. Áudio e imagem passam a usar automaticamente a chave OpenAI cadastrada por você no pool da plataforma, sem a empresa precisar cadastrar chave nenhuma.
2. Se a empresa tiver chave própria, ela continua tendo prioridade (nada muda para quem já configurou).
3. Se o plano **não** tiver IA liberada, continua exigindo chave própria (comportamento atual preservado).
4. Na tela de Integrações, a Transcrição e a Leitura de imagens deixam de aparecer bloqueadas: o provedor OpenAI fica selecionável com a indicação "usando a chave da plataforma".
5. O consumo continua sendo registrado por empresa (mesmo relatório de uso de IA de hoje), identificando qual chave da plataforma foi usada.

## Detalhes técnicos

**Banco (1 função, nenhuma tabela nova)**
- Nova função `public.platform_has_ai_provider(_provider text)` (security definer, leitura) devolvendo se existe chave ativa daquele provedor no pool — usada só pelo painel para liberar a opção na interface. Sem exposição de chaves.

**`supabase/functions/_shared/ai-router.ts`**
- Novo helper interno `pickPlatformKeyForProvider('openai', strategy)` reutilizando o RPC `pick_platform_ai_key`.
- Em `resolveAIConfig`: quando a org não tem credencial própria, o plano permite IA da plataforma e a capacidade exige OpenAI (`audio_transcription`, `embeddings`) — ou o roteamento da org pede `openai` — buscar a chave OpenAI do pool antes de cair no provedor padrão do plano.
- `resolveTranscriptionConfig` e `resolveEmbeddingsConfig`: mensagem de erro só quando não há chave própria **nem** chave OpenAI no pool.

**`supabase/functions/_shared/ai-credentials.ts`** (usada por `process-media-message`)
- Após não encontrar `org_ai_credentials`, consultar o plano da empresa; se IA da plataforma estiver liberada, usar a chave OpenAI do pool antes de cair no Lovable/erro.
- Devolver também o modelo padrão da chave do pool.

**`supabase/functions/process-media-message/index.ts`**
- Usar o modelo resolvido (em vez de `gpt-4o-mini` fixo) para a leitura de imagem, mantendo `whisper-1`/`gpt-4o-transcribe` para áudio.
- Registrar o uso em `ai_usage_logs` com `platform_key_id` e origem `platform`.

**Frontend `AIRoutingPanel.tsx` / `useAIRouting.ts`**
- Considerar o provedor OpenAI disponível quando houver chave no pool e o plano permitir; legenda "chave da plataforma" no lugar de "sem chave".

**Publicação**
- Migration da função de leitura + publicar `process-media-message`, `transcribe-audio`, `mia-transcribe-audio`, `evolution-webhook`, `meta-whatsapp-webhook`, `instagram-webhook`, `webchat-bot` e `memory-embedder` (todas usam o roteador compartilhado).

## Fora do escopo

- Não altera planos, chaves cadastradas nem cotas de tokens.
- Não implementa Anthropic/Gemini para áudio e imagem.
