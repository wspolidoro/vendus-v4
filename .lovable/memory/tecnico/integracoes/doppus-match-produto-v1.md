---
name: Doppus - resolução de produto no webhook
description: Match do produto Doppus é por código normalizado (trim); fallback por token só quando o payload não traz código
type: feature
---

`doppus-webhook` resolve o produto interno comparando `data.items[0].code` com `integration_settings.settings.products[].doppus_product_id`, sempre com `trim()` nos dois lados.

O fallback por `token` só pode ser usado quando o payload NÃO traz código de produto. Vários produtos costumam compartilhar o mesmo token; casar por token atribui a venda ao primeiro item da lista (produto errado) — foi a causa do caso GRC (Vendus Stúdio caindo como Vendus White Label por causa de um espaço no final do código salvo).

A tela `DoppusConfigManager` aplica `trim` em nome/código/token/produto interno ao salvar.
