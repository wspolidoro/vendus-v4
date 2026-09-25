# Liberar conexões WhatsApp da GRC para o Ronan

## Causa encontrada
- Ronan está ativo na GRC com perfil **Vendedor**.
- Gustavo está ativo na GRC com perfil **Admin**.
- A conexão Oficial já pode ser consultada por qualquer membro da empresa.
- As duas conexões WhatsApp por QR estão protegidas por uma regra antiga que permite consulta somente a Admin e Gestor. Por isso Gustavo vê todas, enquanto Ronan vê apenas a Oficial.

## Correção
1. Atualizar somente a regra de visualização das conexões WhatsApp por QR.
2. Permitir que qualquer usuário autenticado e ativo consulte as conexões pertencentes à própria empresa.
3. Manter criação, alteração, exclusão e configuração das conexões restritas aos perfis administrativos atuais.
4. Não alterar vínculos de leads, históricos, responsáveis, mensagens ou conexões existentes.

## Validação
- Confirmar que Ronan passa a receber as duas conexões QR e a conexão Oficial no seletor “Enviar por”.
- Confirmar que conexões de outras empresas continuam invisíveis.
- Confirmar que Ronan não ganhou permissão para cadastrar, editar ou excluir conexões.
- Verificar que Gustavo e os administradores continuam com o comportamento atual.

## Alteração técnica
- Será adicionada uma migration alterando exclusivamente a política de leitura da tabela `evolution_instances`.
- Nenhuma tabela, coluna ou índice será criado.
- Nenhuma Edge Function ou frontend precisa ser alterado ou publicado para esta correção.
