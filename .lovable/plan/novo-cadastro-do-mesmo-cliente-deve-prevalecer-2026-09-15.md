# Novo cadastro do mesmo cliente deve prevalecer

## O que eu verifiquei (caso do Paulo Vinicios / 11 94567-6825)

O cadastro de hoje (15/09, 10:02 e 09:43) chegou e foi ligado ao contato que já existia desde 11/05. A leitura dos registros mostra três problemas reais:

1. **A data mostrada é a do primeiro cadastro.** A lista de contatos e o funil exibem e ordenam pela data de criação, que continua sendo 11/05 — por isso aparece "há 4 meses" e o contato fica lá embaixo no funil, mesmo tendo se inscrito hoje.
2. **Só parte das respostas novas foi gravada.** O cadastro de hoje trouxe 10 informações, mas apenas 7 estavam mapeadas para campos do contato. A resposta "Quando quer começar" veio no envio e não foi salva em lugar nenhum.
3. **Respostas antigas continuam misturadas com as novas.** Campos preenchidos há 4 meses (Momento, Interesse, Assistiu Live, Data Call, Mensagem 1 e 2, Tempo assistido) permanecem exatamente como estavam, ao lado das respostas de hoje. Como nada indica a data de cada resposta, o painel dá a impressão de que tudo é atual.

## O que vou fazer

### 1. Contato volta a aparecer como recente
- Ao reaproveitar um contato que se cadastrou de novo, registrar a data/hora dessa nova inscrição no contato.
- Lista de contatos e funil passam a exibir e ordenar por "última atividade" (a mais recente entre criação e novo cadastro), com a data original preservada e visível no detalhe do contato.

### 2. Todas as respostas do novo cadastro são salvas
- Guardar o envio completo do novo cadastro no contato, inclusive as respostas que não têm campo mapeado (como "Quando quer começar"), para nada se perder.
- As respostas novas sobrescrevem as antigas quando tratam do mesmo assunto; valores vazios nunca apagam um dado que já existia.

### 3. Fica claro o que é atual e o que é histórico
- Cada resposta guarda a data em que foi enviada.
- No painel de campos personalizados, mostrar o conjunto do último cadastro em destaque e o histórico anterior recolhido, para o vendedor saber na hora o que o cliente respondeu agora.
- Registrar uma anotação no histórico do contato a cada novo cadastro ("Novo cadastro recebido em ...").

## Detalhes técnicos

- `supabase/functions/webhook-receiver/index.ts`, ação `create_lead` (reuso): passa a gravar `last_contact_at`, `metadata.last_submission_at`, `metadata.submissions[]` (snapshot dos `parsed_fields` com timestamp) e a criar a `interaction` de auditoria.
- Ação `update_field`: ignora valores vazios/nulos e grava também `metadata.custom_field_updated_at[field_key]`.
- Sem migration: tudo usa colunas existentes (`last_contact_at`) e `metadata` (jsonb).
- Frontend: `src/components/admin/leads/LeadsTable.tsx` (coluna de tempo e ordenação por última atividade), `LeadsManager.tsx` (ordenação da consulta) e o painel de campos personalizados do lead (separar "último cadastro" x "histórico").
- Os mesmos ajustes de "respostas novas prevalecem" serão aplicados no envio de formulários (`form-submit`) para manter o comportamento igual nos dois caminhos.
- Nenhum dado existente é apagado e nenhuma mensagem é enviada.
