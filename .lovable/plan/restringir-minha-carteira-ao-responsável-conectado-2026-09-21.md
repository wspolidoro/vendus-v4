# Restringir “Minha Carteira” ao responsável conectado

## Resultado esperado
- Na tela **Minha Carteira de Clientes**, cada pessoa verá exclusivamente os leads em que ela é o **responsável principal**.
- Participação como SDR ou Closer não incluirá o lead nessa carteira.
- Isso valerá também para administradores quando estiverem na área comum: acesso geral continuará disponível somente no **Painel Admin**.

## Alterações
- Separar explicitamente o contexto `portfolio` do contexto administrativo na consulta de leads.
- Forçar `assigned_to = usuário conectado` em toda consulta da Minha Carteira, sem depender da aba selecionada ou de permissões amplas.
- Remover da Minha Carteira as opções **Todos**, **Meu Squad** e **Sem Atendimento**, mantendo apenas **Minha Carteira**.
- Calcular os indicadores Total, Quentes, Mornos e Frios somente com os leads atribuídos ao usuário; remover o indicador **Sem Carteira** dessa tela.
- Restringir busca, filtros, paginação e exportação ao mesmo conjunto da carteira pessoal.
- Manter a Central de Leads do Painel Admin inalterada, com visão geral e controles administrativos.

## Segurança e consistência
- Preservar as regras atuais do banco que permitem ao administrador operar no painel administrativo.
- Aplicar o isolamento também na consulta da tela, evitando que permissões de administrador ampliem a Minha Carteira.
- Garantir que troca de usuário ou empresa invalide os dados em cache para não reaproveitar resultados de outra carteira.

## Validação
- Conta comum: exibe somente `assigned_to = usuário conectado`.
- Ronan: exibe somente os leads atribuídos ao Ronan.
- Administrador na Minha Carteira: exibe somente seus próprios leads.
- Administrador no Painel Admin: continua vendo os leads permitidos da empresa.
- Indicadores, resultados filtrados, paginação e exportação apresentam a mesma quantidade da carteira pessoal.
