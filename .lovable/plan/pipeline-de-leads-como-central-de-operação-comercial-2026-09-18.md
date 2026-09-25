# Pipeline de Leads como central de operação comercial

Redesenhar somente a área principal da Pipeline do vendedor, seguindo a tela de referência enviada. A sidebar, as rotas gerais, as permissões, o drag-and-drop, as cadências e as integrações permanecem intactos.

## Decisões fechadas

- Desktop priorizado, com adaptação completa para tablet e mobile.
- Entregar três visualizações funcionais: **Kanban, Lista e Tabela**.
- Manter apenas as métricas confiáveis já existentes: **Valor Total, Total de Leads e Ticket Médio**; sem percentuais ou conversão inventados.
- O botão de conversa abre o **Inbox interno em tela completa**, nunca WhatsApp Web.
- Preservar filtros, busca, visualização, estágio selecionado e posições de rolagem ao ir ao Inbox e voltar.
- “Ligar” continua removido até existir um fluxo funcional.
- O lead só avança de “Novo Lead” para “Primeiro Contato” após uma mensagem realmente enviada, nunca ao abrir o chat.

## 1. Estrutura compacta da tela

- Manter o cabeçalho global e a navegação lateral atuais sem alterações.
- Compactar o título da Pipeline, descrição e botão “Novo Lead” em uma faixa curta.
- Trocar os três cards altos por uma faixa horizontal de métricas, calculada sobre os leads filtrados.
- Fazer o Kanban começar imediatamente depois das métricas e filtros, usando praticamente toda a altura restante.
- Preservar o aviso de fila do setor quando houver conteúdo, sem criar espaço vazio quando não houver.

## 2. Filtros operacionais

- Deixar visíveis apenas os controles rápidos de período, origem, vendedor quando permitido, e o botão “Filtros”.
- Mover busca, datas, valor mínimo, temperatura, campo personalizado, palavra-chave e ordenação para um painel amplo.
- Incluir “Aplicar filtros” e “Limpar filtros”, contador no botão e chips removíveis para filtros ativos.
- Origem usará os dados reais de `lead_origin`, com fallback para `utm_source`/`source` quando necessário.
- O filtro de vendedor respeitará `view_all_kanban_cards`; sem essa permissão, a tela continuará limitada aos próprios leads e aos sem responsável.
- Persistir filtros e busca ao trocar entre Pipeline e Inbox.

## 3. Cards compactos e acionáveis

Criar um card compartilhado entre desktop e mobile, com conteúdo condicional e sem espaços reservados:

- nome e valor da oportunidade quando maior que zero;
- origem com badge e ícone;
- tempo desde o último contato;
- telefone ou e-mail principal;
- responsável com avatar real ou iniciais; alerta “Sem responsável” quando aplicável;
- temperatura com texto e ícone;
- cadência ativa, etapa atual/total e próxima execução ou atraso, usando consultas em lote;
- prioridade visual limitada ao alerta mais importante para evitar poluição.

Ações do card:

- corpo: abre o Perfil 360º existente;
- calendário: abre o fluxo existente de agendamento;
- conversa: localiza/cria a conversa pelo fluxo existente e abre o Inbox interno correto;
- tarefa: abre a criação de tarefa existente;
- menu “Mais”: abrir lead, Chamar com IA, nota, mover etapa, responsável, temperatura, etiqueta e encerrar/excluir somente conforme permissões e recursos já existentes;
- não incluir ligação.

Todos os ícones terão nome acessível, tooltip, foco por teclado e estado desabilitado adequado.

## 4. Kanban, Lista, Tabela e tela cheia

- **Kanban:** colunas fixas com rolagem horizontal, cabeçalho compacto com total financeiro e quantidade; manter cores das etapas com saturação moderada.
- **Lista:** agrupamento legível por etapa, mesmos dados e ações do card, adequada para leitura sequencial.
- **Tabela:** colunas essenciais, ordenação e ações sem duplicar consultas; responsiva com rolagem horizontal.
- As três visualizações compartilharão a mesma fonte de dados, filtros, permissões e seleção do lead.
- Rodapé discreto com total filtrado, seletor Kanban/Lista/Tabela e tela cheia.
- Tela cheia maximiza apenas a área interna da Pipeline; a sidebar global não será alterada.
- Empty states serão compactos, com “Novo Lead” somente onde fizer sentido.

## 5. Mobile e tablet

- Unificar o mobile com a mesma query segura do desktop; hoje o mobile usa uma fonte diferente e não aplica todos os filtros/permissões do vendedor.
- Tablet mantém colunas de largura estável e rolagem horizontal.
- Mobile mostra um seletor de estágio e lista vertical, com troca por gesto quando não conflitar com ações.
- “Conversar” será a ação principal visível no card mobile.
- Preservar o painel atual do Perfil 360º e o fluxo de criação de lead.

## 6. Inbox e retorno exato à Pipeline

- Reutilizar `StartConversationDialog`, `start-whatsapp-conversation`, o parâmetro de conversa pendente e `SellerInbox`; não criar um segundo chat.
- Antes de abrir o Inbox, salvar visualização, filtros, busca, estágio mobile e posições horizontal/vertical.
- Abrir diretamente a conversa do lead.
- Exibir no Inbox um retorno contextual à Pipeline quando a entrada vier de um card.
- Ao voltar, restaurar exatamente o estado salvo.

## 7. Primeiro contato real e timeline

Criar uma rotina compartilhada e idempotente no backend para avançar o lead apenas após confirmação de envio humano:

1. identificar o lead da conversa;
2. identificar as duas primeiras etapas abertas do produto pela ordem configurada, sem depender de nomes renomeáveis;
3. atualizar somente se o lead ainda estiver na primeira etapa;
4. inserir `lead_stage_history` para manter a timeline e os eventos já existentes;
5. registrar uma interação de sistema com usuário, canal, motivo e data para exibir: “Primeiro contato iniciado por [nome] via [canal]”.

Aplicar a rotina somente nos caminhos manuais reais:

- envio normal do Inbox (`webchat-inbox`);
- mensagem inicial Evolution (`start-whatsapp-conversation`);
- template oficial enviado manualmente (`meta-whatsapp-send`).

A rotina não será executada ao abrir o chat, em mensagens recebidas, respostas automáticas, bot ou cadências. A atualização condicional evita avanço duplicado em envios simultâneos.

## 8. Performance

- Expandir a query principal apenas com dados leves do lead e responsável.
- Buscar cadências e próximos passos em lote pelos IDs visíveis, sem histórico completo por card.
- Paginar/carregar progressivamente as visualizações em vez do limite único atual de 1.000 registros.
- Virtualizar Lista/Tabela e listas longas por coluna quando necessário.
- Memorizar cards, colunas e agregações para manter drag-and-drop fluido.
- Dados pesados continuam sendo carregados somente ao abrir o Perfil 360º.

## Arquivos previstos

### Alterar

- `src/components/seller/LeadsKanban.tsx`
- `src/components/seller/SellerKanbanFilters.tsx`
- `src/hooks/useSellerPipeline.ts`
- `src/components/mobile/MobileKanban.tsx`
- `src/pages/Index.tsx`
- `src/components/seller/SellerInbox.tsx`
- `src/hooks/useWebChat.ts` apenas se necessário para sincronizar o retorno/estado
- `supabase/functions/webchat-inbox/index.ts`
- `supabase/functions/start-whatsapp-conversation/index.ts`
- `supabase/functions/meta-whatsapp-send/index.ts`

### Criar, mantendo componentes pequenos

- componentes compartilhados da barra, métricas, card, coluna, lista, tabela, rodapé e menu de ações da Pipeline;
- hook de persistência/restauração da sessão da Pipeline;
- hook/query em lote para cadência e próxima ação;
- helper compartilhado das funções para avanço após primeiro contato.

Não haverá alteração da sidebar, remoção de funcionalidades, reativação de voz ou mudança das regras de permissão.

## Validação

- Testar Kanban, Lista e Tabela com filtros ativos e sem dados.
- Testar drag-and-drop, ganho, encerramento e abertura do Perfil 360º.
- Testar responsável, origem, temperatura, valor, cadência e alertas com dados presentes e ausentes.
- Testar abrir conversa, enviar a primeira mensagem, avanço automático e timeline; confirmar que apenas abrir o chat não move o lead.
- Testar envio comum, mensagem inicial Evolution e template oficial.
- Testar usuário sem e com `view_all_kanban_cards`.
- Testar restauração da Pipeline após voltar do Inbox.
- Validar desktop, tablet e mobile, acessibilidade, ausência de sobreposição e desempenho com volume alto.
- Executar testes direcionados, verificação de tipos, build e inspeção visual final no navegador.
