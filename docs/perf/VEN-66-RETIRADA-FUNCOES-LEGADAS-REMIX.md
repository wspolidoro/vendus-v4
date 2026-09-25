# VEN-66 — Retirada de funções internas legadas do Remix

## Decisão

As Edge Functions `agent-apply-export` e `launch-meta-insights` foram
classificadas como legado sem consumidor ativo e removidas do contrato
versionado usado por novos Remixes.

Não foi criada tela no Super Admin, entrada no Vault ou mecanismo de rotação:
gerenciar credenciais para funções sem consumidor aumentaria a superfície de
ataque e manteria uma etapa técnica desnecessária para compradores White Label.

## Evidências

- nenhum chamador no frontend ou nas demais Edge Functions;
- nenhum chamador nos jobs ou crons do banco;
- nenhum chamador nos bundles publicados em produção;
- as telas Meta usam os fluxos OAuth, sync, campanhas e CAPI próprios;
- o fluxo oficial de importação de agentes usa `import-agent-from-document`;
- zero eventos para ambas as funções em `Lovable Cloud → Logs`, tipo
  `Edge logs`, no maior período oferecido pela interface: cinco dias.

A retenção de cinco dias não prova ausência histórica absoluta. A decisão usa o
conjunto das evidências e adota retirada em duas etapas para limitar o risco.

## Etapa versionada

- remover os dois diretórios de Edge Functions;
- remover a configuração pública da função de insights;
- remover a exigência de tokens internos do `platform-bootstrap`;
- remover a exigência do manifesto e do auditor de Remix;
- manter migrations antigas imutáveis;
- adicionar teste de regressão que falha se os diretórios ou requisitos forem
  reintroduzidos.

## Validação

1. executar `npm run audit:remix-db`;
2. executar os testes de contrato do Remix;
3. executar lint e build;
4. validar Meta Ads e a importação oficial de agentes;
5. criar Remix novo e confirmar ausência do formulário de tokens internos.

## Produção e rollback

A retirada do código não autoriza deploy ou exclusão automática no Lovable
Cloud. As funções já publicadas podem permanecer temporariamente como proteção
reversível durante a validação do novo Remix.

Rollback de código: reverter o commit. Se uma dependência externa legítima for
descoberta, republicar apenas a função afetada na versão anterior e migrar o
consumidor antes de uma nova tentativa de retirada.
