# Banco fora do ar agora — verificação e recuperação

## O que foi medido agora (14:15 UTC / 11:15 SP)

Não está normal. Três verificações independentes falharam por tempo esgotado:

- Estado do backend: a checagem de autenticação → banco não respondeu (tempo esgotado).
- Métricas do banco: endpoint de métricas não respondeu.
- Consulta mínima (`select 1`): o pooler de conexões não respondeu.

Ou seja, o bloqueio está no backend/banco, não em um usuário específico nem na tela de login. Como o próprio endpoint de métricas está inacessível, a causa interna exata ainda não pode ser afirmada — é o mesmo padrão do incidente de 10/08 (esgotamento de conexões no pooler por carga interna), mas isso só pode ser confirmado depois que o banco voltar a responder.

## Plano de recuperação

1. Reiniciar de forma controlada a instância do Lovable Cloud, para liberar conexões presas.
2. Aguardar o retorno e validar, nesta ordem: estado do backend, `select 1`, métricas/pool, login real.
3. Com o banco respondendo, coletar as evidências: saturação de conexões e memória, reinícios, transações revertidas, consultas mais lentas e volume de chamadas.
4. Aplicar apenas a correção sustentada pelos dados (otimização de consulta/polling, índice, ou aumento da instância se houver saturação real de compute).

## Segurança

- O reinício não apaga dados; causa alguns minutos de indisponibilidade.
- Nenhuma senha, chave, migration ou configuração será alterada nesta etapa.

## Critérios de conclusão

- Consulta simples responde e métricas ficam acessíveis.
- Login cria sessão e carrega o perfil sem tempo esgotado.
- Causa registrada com evidência objetiva, não suposição.
