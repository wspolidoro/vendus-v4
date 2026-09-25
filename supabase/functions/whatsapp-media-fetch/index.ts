// whatsapp-media-fetch
// Refaz o download de uma mídia inbound (documento/vídeo/áudio/imagem) cujo
// upload inicial no `evolution-webhook` falhou (URL do WhatsApp expira e é
// encriptada). Reusa o mesmo caminho: pega `metadata.media.rawMessage` +
// evolution_message_id/instance_id, chama Evolution Go para decriptar em
// base64 e sobe no bucket público `chat-media`, atualizando a mensagem.
//
// Autenticação: aceita JWT do usuário, com checagem em user_organizations, ou
// a service role somente para o disparo interno feito pelo evolution-webhook.

import { createClient } from 'npm:@supabase/supabase-js@2';
import {
  decryptWhatsAppMedia,
  downloadViaEvolutionGo,
  looksDecrypted,
  type MediaKind,
} from '../_shared/whatsapp-media.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const DEFAULT_MAX_MEDIA_BYTES = 128 * 1024 * 1024;
const MAX_BUFFERED_FALLBACK_BYTES = 24 * 1024 * 1024;

function configuredMaxMediaBytes(): number {
  const configured = Number(Deno.env.get('WHATSAPP_MEDIA_MAX_BYTES') || 0);
  return Number.isFinite(configured) && configured > 0 ? configured : DEFAULT_MAX_MEDIA_BYTES;
}

function isWhatsappEncryptedUrl(value?: string | null): boolean {
  return !!value && /(mmg\.whatsapp\.net|media\.fmaa|whatsapp\.net)/i.test(value);
}

function isSafeRemoteMediaUrl(value?: string | null): value is string {
  if (!value) return false;
  try {
    const url = new URL(value);
    if (url.protocol !== 'https:') return false;
    if (url.username || url.password) return false;
    const host = url.hostname.toLowerCase().replace(/^\[|\]$/g, '');
    if (host === 'localhost' || host === '::1' || host.endsWith('.local') || host.endsWith('.internal')) return false;
    if (/^(127\.|10\.|0\.|169\.254\.|192\.168\.)/.test(host)) return false;
    const match172 = host.match(/^172\.(\d+)\./);
    if (match172 && Number(match172[1]) >= 16 && Number(match172[1]) <= 31) return false;
    return true;
  } catch {
    return false;
  }
}

async function broadcastMediaUpdate(sb: any, conversationId: string, messageId: string, metadata: any) {
  try {
    const channel = sb.channel(`conversation:${conversationId}`, { config: { private: true } });
    await channel.send({
      type: 'broadcast',
      event: 'message_status',
      payload: { id: messageId, metadata },
    });
    await sb.removeChannel(channel);
  } catch (error: any) {
    console.warn('[whatsapp-media-fetch] realtime update failed:', error?.message || String(error));
  }
}

async function persistMediaState(
  sb: any,
  msg: { id: string; conversation_id: string; metadata: any },
  media: any,
  patch: Record<string, unknown>,
) {
  const nextMedia = { ...media, ...patch };
  const nextMetadata = { ...(msg.metadata || {}), media: nextMedia };
  const { error } = await sb
    .from('webchat_messages')
    .update({ metadata: nextMetadata })
    .eq('id', msg.id);
  if (error) throw new Error(`message metadata update failed: ${error.message}`);
  await broadcastMediaUpdate(sb, msg.conversation_id, msg.id, nextMetadata);
  return nextMedia;
}

async function streamProviderMediaToStorage(args: {
  sourceUrl: string;
  uploadUrl: string;
  serviceKey: string;
  mime: string;
  maxBytes: number;
}): Promise<{ size: number; mime: string }> {
  // Não seguimos redirects: a URL já deve apontar para o objeto HTTPS final.
  // Isso impede que um host público redirecione a função para uma rede privada.
  const source = await fetch(args.sourceUrl, { redirect: 'manual' });
  if (!source.ok || !source.body) throw new Error(`provider_media_fetch_${source.status}`);

  const declared = Number(source.headers.get('content-length') || 0);
  if (declared > args.maxBytes) throw new Error('media_too_large');

  let streamedBytes = 0;
  const limitedBody = source.body.pipeThrough(new TransformStream<Uint8Array, Uint8Array>({
    transform(chunk, controller) {
      streamedBytes += chunk.byteLength;
      if (streamedBytes > args.maxBytes) throw new Error('media_too_large');
      controller.enqueue(chunk);
    },
  }));

  const mime = source.headers.get('content-type') || args.mime || 'application/octet-stream';
  const upload = await fetch(args.uploadUrl, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${args.serviceKey}`,
      apikey: args.serviceKey,
      'Content-Type': mime,
      'x-upsert': 'true',
    },
    body: limitedBody,
  });
  if (!upload.ok) throw new Error(`storage_stream_upload_${upload.status}`);
  return { size: streamedBytes || declared, mime };
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function base64ToUint8(b64: string): Uint8Array {
  const cleaned = b64.includes(',') ? b64.split(',', 2)[1] : b64;
  const bin = atob(cleaned);
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

function extFromMime(mime?: string | null, fallback = 'bin'): string {
  if (!mime) return fallback;
  const m = mime.toLowerCase();
  if (m.includes('pdf')) return 'pdf';
  if (m.includes('jpeg') || m.includes('jpg')) return 'jpg';
  if (m.includes('png')) return 'png';
  if (m.includes('webp')) return 'webp';
  if (m.includes('gif')) return 'gif';
  if (m.includes('mp4')) return 'mp4';
  if (m.includes('webm')) return 'webm';
  if (m.includes('ogg')) return 'ogg';
  if (m.includes('mpeg') || m.includes('mp3')) return 'mp3';
  if (m.includes('wav')) return 'wav';
  if (m.includes('m4a')) return 'm4a';
  if (m.includes('msword')) return 'doc';
  if (m.includes('officedocument.wordprocessingml')) return 'docx';
  if (m.includes('ms-excel')) return 'xls';
  if (m.includes('officedocument.spreadsheetml')) return 'xlsx';
  if (m.includes('zip')) return 'zip';
  return fallback;
}

async function attemptDownload(
  evoUrl: string,
  apiKeys: string[],
  rawMessage: any,
  mediaKind: string,
): Promise<{ base64: string; mime?: string; error?: string }> {
  // 1) Decripta localmente com HKDF/AES-CBC (Signal Protocol).
  //    Funciona enquanto o link do WhatsApp estiver vivo (~14 dias).
  const local = await decryptWhatsAppMedia(rawMessage, mediaKind as MediaKind);
  if (local && looksDecrypted(local.base64)) {
    console.log(`[whatsapp-media-fetch] decrypted locally (kind=${mediaKind}, ${local.base64.length} b64)`);
    return local;
  }

  // 2) Fallback: Evolution Go /message/downloadimage com payload canônico
  //    (byte arrays), formato exigido pela API v2 Go.
  const remote = await downloadViaEvolutionGo(evoUrl, apiKeys, rawMessage);
  if (remote?.base64 && remote.base64.length > 50 && looksDecrypted(remote.base64)) {
    console.log(`[whatsapp-media-fetch] downloaded via Evolution Go (${remote.base64.length} b64)`);
    return { base64: remote.base64, mime: remote.mime };
  }
  return { base64: '', mime: undefined, error: remote?.error || 'download indisponível' };
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return json({ error: 'Unauthorized' }, 401);

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const bearerToken = authHeader.slice('Bearer '.length).trim();
  const internalCall = bearerToken === serviceKey;

  // 1) Autentica usuário ou chamada interna do webhook.
  let userId: string | null = null;
  if (!internalCall) {
    const userClient = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await userClient.auth.getUser();
    if (userErr || !userData?.user) return json({ error: 'Unauthorized' }, 401);
    userId = userData.user.id;
  }

  const { message_id } = await req.json().catch(() => ({}));
  if (!message_id || typeof message_id !== 'string') {
    return json({ error: 'missing message_id' }, 400);
  }

  const sb = createClient(supabaseUrl, serviceKey);

  // 2) Carrega mensagem + conversa (para descobrir organization_id)
  const { data: msg, error: msgErr } = await sb
    .from('webchat_messages')
    .select('id, conversation_id, metadata')
    .eq('id', message_id)
    .maybeSingle();
  if (msgErr || !msg) return json({ error: 'message not found' }, 404);

  const metadata = (msg.metadata as any) || {};
  const media = metadata.media || {};
  if (media.url && !media.needs_fetch) {
    return json({ ok: true, url: media.url, cached: true });
  }

  const { data: conv } = await sb
    .from('webchat_conversations')
    .select('id, organization_id')
    .eq('id', msg.conversation_id)
    .maybeSingle();
  if (!conv) return json({ error: 'conversation not found' }, 404);

  // 3) Verifica se o usuário pertence à organização da conversa
  if (!internalCall) {
    const { data: membership } = await sb
      .from('user_organizations')
      .select('organization_id')
      .eq('user_id', userId)
      .eq('organization_id', conv.organization_id)
      .maybeSingle();
    if (!membership) return json({ error: 'forbidden' }, 403);
  }

  const evoMessageId = metadata.evolution_message_id || media.rawMessage?.key?.id;
  const rawName = String(media.filename || '').replace(/[^\w.\-]+/g, '_').slice(0, 80);
  const initialMime = media.mime || 'application/octet-stream';
  const ext = extFromMime(initialMime, rawName.includes('.') ? rawName.split('.').pop()! : 'bin');
  const baseId = String(evoMessageId || crypto.randomUUID()).replace(/[^a-zA-Z0-9_-]+/g, '_');
  const finalName = rawName ? `${baseId}-${rawName}` : `${baseId}.${ext}`;
  const path = `whatsapp-inbound/${conv.organization_id}/${conv.id}/${finalName}`;
  const publicUrl = `${supabaseUrl}/storage/v1/object/public/chat-media/${path}`;
  const uploadUrl = `${supabaseUrl}/storage/v1/object/chat-media/${path}`;
  const maxMediaBytes = configuredMaxMediaBytes();

  const fail = async (code: string, status: number) => {
    try {
      await persistMediaState(sb, msg, media, {
        url: null,
        needs_fetch: true,
        processing_status: 'failed',
        last_error: code,
      });
    } catch (error: any) {
      console.warn('[whatsapp-media-fetch] could not persist failure:', error?.message || String(error));
    }
    return json({ error: code }, status);
  };

  await persistMediaState(sb, msg, media, {
    processing_status: 'processing',
    last_error: null,
  });

  // 4) Caminho preferencial: o Evolution Go entrega mediaUrl via MinIO/S3.
  // Copiamos por streaming para não materializar dezenas de MB em base64.
  const sourceUrl = typeof media.source_url === 'string' ? media.source_url : null;
  if (sourceUrl && !isWhatsappEncryptedUrl(sourceUrl)) {
    if (!isSafeRemoteMediaUrl(sourceUrl)) return await fail('provider_media_url_blocked', 422);
    try {
      const streamed = await streamProviderMediaToStorage({
        sourceUrl,
        uploadUrl,
        serviceKey,
        mime: initialMime,
        maxBytes: maxMediaBytes,
      });
      await persistMediaState(sb, msg, media, {
        url: publicUrl,
        source_url: null,
        mime: streamed.mime,
        size_bytes: media.size_bytes || streamed.size,
        needs_fetch: false,
        processing_status: 'ready',
        last_error: null,
      });
      console.log('[whatsapp-media-fetch] provider media streamed', JSON.stringify({
        kind: media.kind || 'unknown',
        size_bytes: streamed.size,
      }));
      return json({ ok: true, url: publicUrl });
    } catch (error: any) {
      const code = error?.message === 'media_too_large'
        ? 'media_too_large'
        : 'provider_media_stream_failed';
      console.warn('[whatsapp-media-fetch] provider stream failed:', code);
      return await fail(code, code === 'media_too_large' ? 413 : 502);
    }
  }

  // O fallback legado produz múltiplas cópias em memória. Acima deste limite,
  // falhamos de forma visível em vez de derrubar o runtime silenciosamente.
  const declaredSize = Number(media.size_bytes || media.rawMessage?.fileLength || media.rawMessage?.FileLength || 0);
  if (declaredSize > maxMediaBytes) return await fail('media_too_large', 413);
  if (declaredSize > MAX_BUFFERED_FALLBACK_BYTES) {
    return await fail('large_media_requires_provider_storage', 422);
  }

  // 5) Fallback para instalações sem mediaUrl: descobre credenciais e pede a
  // mídia ao Evolution Go. Mantido apenas para arquivos menores.
  const rawMessage = media.rawMessage;
  const evoInstanceId = metadata.evolution_instance_id;

  if (!rawMessage || (!rawMessage.mediaKey && !rawMessage.MediaKey)) {
    return await fail('media_descriptor_unavailable', 422);
  }

  let evoUrl = '';
  const apiKeys: (string | null | undefined)[] = [];

  if (evoInstanceId) {
    const { data: instance } = await sb
      .from('evolution_instances')
      .select('id, instance_id, name, instance_token, organization_id')
      .eq('id', evoInstanceId)
      .maybeSingle();
    if (instance && instance.organization_id === conv.organization_id) {
      apiKeys.push(instance.instance_token);
    }
  }

  const { data: cfg } = await sb
    .from('integration_settings')
    .select('settings')
    .eq('organization_id', conv.organization_id)
    .eq('integration_type', 'whatsapp_provider')
    .maybeSingle();
  const settings = (cfg as any)?.settings || {};
  evoUrl = String(settings.evolution_go_url || '').replace(/\/$/, '');
  apiKeys.push(settings.evolution_go_global_api_key);

  if (!evoUrl || apiKeys.every((k) => !k)) {
    const { data: platformCfg } = await sb
      .from('platform_settings')
      .select('evolution_go_url, evolution_go_global_api_key')
      .limit(1)
      .maybeSingle();
    evoUrl = evoUrl || String((platformCfg as any)?.evolution_go_url || '').replace(/\/$/, '');
    apiKeys.push((platformCfg as any)?.evolution_go_global_api_key);
  }

  // 6) Refaz download (decripta localmente; se falhar, tenta Evolution Go)
  const dl = await attemptDownload(
    evoUrl,
    apiKeys.filter(Boolean) as string[],
    rawMessage,
    String(media.kind || 'document'),
  );
  if (!dl.base64) {
    console.warn('[whatsapp-media-fetch] buffered fallback failed');
    return await fail('provider_media_download_failed', 502);
  }

  // 7) Upload no Storage e atualiza metadata
  const bytes = base64ToUint8(dl.base64);
  const mime = dl.mime || media.mime || 'application/octet-stream';
  const { error: upErr } = await sb.storage
    .from('chat-media')
    .upload(path, bytes, { contentType: mime, upsert: true });
  if (upErr) {
    console.warn('[whatsapp-media-fetch] buffered storage upload failed:', upErr.message);
    return await fail('storage_upload_failed', 500);
  }

  await persistMediaState(sb, msg, media, {
    url: publicUrl,
    mime,
    size_bytes: media.size_bytes || bytes.byteLength,
    needs_fetch: false,
    processing_status: 'ready',
    last_error: null,
  });

  return json({ ok: true, url: publicUrl });
});
