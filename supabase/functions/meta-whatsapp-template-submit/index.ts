// meta-whatsapp-template-submit (autocontido para o editor do Supabase)
import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const GRAPH_BASE = 'https://graph.facebook.com/v21.0';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

let cachedKey: CryptoKey | null = null;

async function getMasterKey(sb: SupabaseClient): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const { data, error } = await sb.rpc('get_or_create_meta_master_key');
  if (error || !data) throw new Error(`master-key error: ${error?.message ?? 'no key'}`);
  const raw = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
  cachedKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return cachedKey;
}

function normalizeEncryptedPayload(payload: unknown): string {
  if (!payload) return '';
  if (typeof payload === 'string') {
    if (payload.startsWith('v1:')) return payload;
    if (payload.startsWith('\\x')) {
      const hex = payload.slice(2);
      if (/^[0-9a-fA-F]+$/.test(hex) && hex.length % 2 === 0) {
        const bytes = new Uint8Array(hex.length / 2);
        for (let i = 0; i < bytes.length; i++) {
          bytes[i] = parseInt(hex.slice(i * 2, i * 2 + 2), 16);
        }
        return new TextDecoder().decode(bytes);
      }
    }
    return payload;
  }
  if (payload instanceof Uint8Array) return new TextDecoder().decode(payload);
  if (payload instanceof ArrayBuffer) return new TextDecoder().decode(new Uint8Array(payload));
  const maybeBuffer = payload as { data?: unknown; value?: unknown };
  if (Array.isArray(maybeBuffer.data)) {
    return new TextDecoder().decode(new Uint8Array(maybeBuffer.data as number[]));
  }
  if (maybeBuffer.value) return normalizeEncryptedPayload(maybeBuffer.value);
  return String(payload);
}

async function decryptSecret(sb: SupabaseClient, payload: unknown): Promise<string> {
  const normalized = normalizeEncryptedPayload(payload);
  if (!normalized) return '';
  if (!normalized.startsWith('v1:')) throw new Error('unknown cipher version');
  const key = await getMasterKey(sb);
  const raw = Uint8Array.from(atob(normalized.slice(3)), (c) => c.charCodeAt(0));
  const iv = raw.slice(0, 12);
  const cipher = raw.slice(12);
  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, key, cipher);
  return new TextDecoder().decode(plain);
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  const auth = req.headers.get('Authorization');
  if (!auth) return json({ error: 'Unauthorized' }, 401);

  const sb = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
  const { connection_id, name, language, category, components } = await req.json().catch(() => ({}));

  if (!connection_id || !name || !language || !category || !components) {
    return json({ error: 'campos obrigatórios: connection_id, name, language, category, components' }, 400);
  }
  if (!['MARKETING', 'UTILITY', 'AUTHENTICATION'].includes(category)) {
    return json({ error: 'category inválida' }, 400);
  }

  const { data: conn, error } = await sb.from('whatsapp_meta_connections').select('*').eq('id', connection_id).maybeSingle();
  if (error || !conn) return json({ error: 'connection not found' }, 404);

  const accessToken = await decryptSecret(sb, conn.access_token_encrypted);

  try {
    const res = await fetch(`${GRAPH_BASE}/${conn.waba_id}/message_templates`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${accessToken}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ name, language, category, components }),
    });
    const text = await res.text();
    let data: any = null;
    try { data = text ? JSON.parse(text) : null; } catch { /* ignore */ }
    if (!res.ok) {
      return json({ error: data?.error?.error_user_msg || data?.error?.message || `Graph ${res.status}` }, res.status);
    }

    await sb.from('whatsapp_meta_templates').upsert({
      connection_id,
      organization_id: conn.organization_id,
      meta_template_id: String(data?.id ?? ''),
      name,
      language,
      category,
      status: data?.status ?? 'PENDING',
      components,
      last_synced_at: new Date().toISOString(),
    }, { onConflict: 'connection_id,name,language' });

    return json({ ok: true, meta_template_id: data?.id, status: data?.status ?? 'PENDING' });
  } catch (e) {
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

function json(b: unknown, s = 200) {
  return new Response(JSON.stringify(b), { status: s, headers: { ...corsHeaders, 'Content-Type': 'application/json' } });
}
