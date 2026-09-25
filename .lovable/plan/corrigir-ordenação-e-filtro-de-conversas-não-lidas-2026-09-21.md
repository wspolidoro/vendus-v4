# Corrigir ordenação e filtro de conversas não lidas

## Objetivo
Manter a caixa de entrada em ordem cronológica real, como no WhatsApp, e permitir visualizar somente conversas com mensagens não lidas.

## Alterações
1. **Ordenação cronológica**
   - Remover a prioridade artificial que atualmente coloca toda conversa não lida acima das demais.
   - Ordenar os cards exclusivamente pela data/hora da última mensagem, da mais recente para a mais antiga.
   - Avisos de “conversa sem resposta” continuarão sinalizando o atendimento, mas não alterarão sua posição na lista; o card permanecerá na data da última mensagem real.

2. **Filtro “Não lidas”**
   - Adicionar em **Filtros > Status** a opção **Somente não lidas**.
   - Quando ligada, listar apenas conversas cujo contador de mensagens não lidas seja maior que zero.
   - Permitir combinar esse filtro com Produto, Etiqueta, Setor, Usuário, Agente IA, Canal, Conexão, busca e aba atual.
   - Exibir o filtro no contador de filtros ativos e removê-lo corretamente em **Limpar filtros**.

3. **Carregamento completo e consistente**
   - Aplicar “Somente não lidas” no carregamento do backend, não apenas nos cards já carregados, para preservar paginação, totais e resultados completos.
   - Atualizar a função de listagem e a função de contagem mantendo as regras atuais de organização, usuário, setor e permissões.
   - Repassar o novo parâmetro pelo atendimento interno e pelo hook da interface.

## Validação
- Confirmar que uma conversa antiga não lida não sobe acima de uma conversa mais recente.
- Confirmar que um aviso de falta de resposta não altera a data nem a posição cronológica da conversa.
- Confirmar que **Somente não lidas** retorna apenas cards com contador maior que zero.
- Confirmar combinações com busca e demais filtros, além da paginação.
- Confirmar o funcionamento nas abas Atendendo, Agentes, Em Fila e Resolvidos, respeitando a visibilidade de cada usuário.
- Validar tipos, build e o fluxo real em desktop e mobile.

## Detalhes técnicos
Arquivos previstos: lista de conversas, drawer de filtros, estado/filtros do Inbox, hook de carregamento, função `webchat-inbox` e uma migration versionada para estender as RPCs `inbox_list_conversations` e `inbox_count_conversations` com `p_unread_only`, sem alterar dados existentes.
