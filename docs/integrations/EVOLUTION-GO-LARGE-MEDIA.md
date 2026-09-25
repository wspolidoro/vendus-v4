# Evolution Go — mídias grandes no WhatsApp

## Contrato obrigatório por ambiente

Para que vídeos grandes não sejam incorporados ao JSON do webhook, o Evolution
Go deve usar armazenamento de objetos e enviar `mediaUrl`:

- `WEBHOOK_FILES=true` (com MinIO ativo, a mídia é enviada como `mediaUrl`
  em vez de base64);
- `MINIO_ENABLED=true`;
- `MINIO_ENDPOINT`, `MINIO_BUCKET`, `MINIO_ACCESS_KEY` e
  `MINIO_SECRET_KEY` presentes no ambiente do Evolution Go;
- `MINIO_USE_SSL=true` quando o endpoint for HTTPS.

Os valores das credenciais são específicos do ambiente e nunca devem ser
versionados. Depois da alteração, reinicie apenas o serviço Evolution Go e não
repareie nem recrie as instâncias existentes.

O webhook do Vendus aceita o formato anterior para mídias menores, mas vídeos
são persistidos imediatamente com estado `pending` e processados pela função
`whatsapp-media-fetch`. Quando `mediaUrl` está presente, essa função copia o
arquivo por streaming para `chat-media`, evitando base64 e buffers integrais.

## Ordem de implantação

1. Publicar `whatsapp-media-fetch`.
2. Publicar `evolution-webhook`.
3. Atualizar o Evolution Go com o contrato acima e reiniciar o serviço.
4. Enviar um vídeo pequeno e depois o vídeo controlado de aproximadamente
   70 MB.
5. Confirmar a transição `pending → processing → ready`, reprodução no chat e
   ausência de conteúdo base64 nos logs.

Não há migration de banco nesta correção: os estados ficam em
`webchat_messages.metadata.media`, mantendo compatibilidade com Remixes e com
mensagens anteriores.

## Limites e falha segura

- Limite padrão de mídia copiada por streaming: 128 MiB.
- O limite pode ser reduzido por ambiente com `WHATSAPP_MEDIA_MAX_BYTES` na
  função `whatsapp-media-fetch`.
- Sem `mediaUrl`, o fallback em memória é limitado a 24 MiB. Acima disso, a
  mensagem permanece visível com erro recuperável em vez de desaparecer ou
  encerrar o runtime.
- URLs privadas, locais ou com credenciais embutidas são bloqueadas antes do
  download.

## Rollback

1. Preservar `WEBHOOK_FILES=true` e o MinIO ativo para não voltar a incorporar
   mídias grandes em base64.
2. Reverter o commit do Vendus.
3. Republicar `evolution-webhook` e `whatsapp-media-fetch` nas versões
   anteriores.

Mensagens já gravadas como `pending` ou `failed` devem ser preservadas. Não há
rollback de banco e nenhum SQL deve ser executado.
