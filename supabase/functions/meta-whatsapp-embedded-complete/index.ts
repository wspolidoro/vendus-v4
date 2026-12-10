// meta-whatsapp-embedded-complete (autocontido para o editor do Supabase)
// GET  -> retorna { enabled, app_id, graph_version, config_id } para o botão Embedded Signup.
// POST -> recebe { organization_id, code, waba_id?, phone_number_id?, business_id?, mode? }
//         troca code -> token, descobre WABA/número se preciso, inscreve webhook (/subscribed_apps),
//         registra número (se Cloud API puro) e salva conexão ativa em whatsapp_meta_connections.

import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers':
    'authorization, x-client-info, apikey, content-type, x-supabase-client-platform, x-supabase-client-platform-version, x-supabase-client-runtime, x-supabase-client-runtime-version',
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

let cachedKey: CryptoKey | null = null;

async function getMasterKey(sb: SupabaseClient): Promise<CryptoKey> {
  if (cachedKey) return cachedKey;
  const { data, error } = await sb.rpc('get_or_create_meta_master_key');
  if (error || !data) throw new Error(`master-key error: ${error?.message ?? 'no key'}`);
  const raw = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
  cachedKey = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt', 'decrypt']);
  return cachedKey;
}

async function encryptSecret(sb: SupabaseClient, plaintext: string): Promise<string> {
  if (!plaintext) return '';
  const key = await getMasterKey(sb);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder().encode(plaintext);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc));
  const combined = new Uint8Array(iv.length + cipher.length);
  combined.set(iv, 0);
  combined.set(cipher, iv.length);
  let s = '';
  for (const b of combined) s += String.fromCharCode(b);
  return 'v1:' + btoa(s);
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

function generateVerifyToken(): string {
  const arr = crypto.getRandomValues(new Uint8Array(24));
  let s = '';
  for (const b of arr) s += String.fromCharCode(b);
  return btoa(s).replace(/[+/=]/g, '').slice(0, 32);
}

async function graphRequest(url: string, token?: string, init: RequestInit = {}) {
  const headers = new Headers(init.headers);
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (!headers.has('Content-Type') && init.body && typeof init.body === 'string') {
    headers.set('Content-Type', 'application/json');
  }
  const res = await fetch(url, { ...init, headers });
  const text = await res.text();
  let body: any = null;
  try { body = text ? JSON.parse(text) : null; } catch { /* ignore */ }
  return { ok: res.ok, status: res.status, body };
}

Deno.serve(async (req: Request) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });

  const supabaseUrl = Deno.env.get('SUPABASE_URL')!;
  const anonKey = Deno.env.get('SUPABASE_ANON_KEY')!;
  const serviceKey = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;

  const sbAdmin = createClient(supabaseUrl, serviceKey);

  // GET: retorna configuração pública do Embedded Signup para o botão na UI
  if (req.method === 'GET') {
    const { data: ps, error } = await sbAdmin
      .from('platform_settings')
      .select('meta_oauth_app_id, meta_oauth_graph_version, meta_oauth_enabled, meta_wa_embedded_config_id')
      .limit(1)
      .maybeSingle();
    if (error) return json({ error: error.message }, 500);
    return json({
      enabled: !!(ps as any)?.meta_oauth_enabled && !!(ps as any)?.meta_wa_embedded_config_id && !!(ps as any)?.meta_oauth_app_id,
      app_id: String((ps as any)?.meta_oauth_app_id ?? ''),
      graph_version: String((ps as any)?.meta_oauth_graph_version ?? 'v21.0'),
      config_id: String((ps as any)?.meta_wa_embedded_config_id ?? ''),
    });
  }

  if (req.method !== 'POST') return json({ error: 'method not allowed' }, 405);

  try {
    const authHeader = req.headers.get('Authorization');
    if (!authHeader) return json({ error: 'Unauthorized' }, 401);

    const sbUser = createClient(supabaseUrl, anonKey, {
      global: { headers: { Authorization: authHeader } },
    });
    const { data: userData, error: userErr } = await sbUser.auth.getUser();
    if (userErr || !userData?.user) return json({ error: 'Unauthorized' }, 401);
    const userId = userData.user.id;

    const body = await req.json().catch(() => ({}));
    const organization_id = String(body?.organization_id ?? '').trim();
    const code = String(body?.code ?? '').trim();
    let wabaId = String(body?.waba_id ?? '').trim();
    let phoneNumberId = String(body?.phone_number_id ?? '').trim();
    const mode: 'cloud_api' | 'coex' = body?.mode === 'coex' ? 'coex' : 'cloud_api';

    if (!organization_id || !code) {
      return json({ error: 'organization_id e code são obrigatórios.' }, 400);
    }

    // Verifica permissão na organização
    const [{ data: belongs }, { data: isSuper }] = await Promise.all([
      sbAdmin.rpc('user_belongs_to_organization', { _user_id: userId, _org_id: organization_id }),
      sbAdmin.rpc('is_super_admin', { _user_id: userId }),
    ]);
    if (!belongs && !isSuper) {
      return json({ error: 'Sem permissão para esta empresa.' }, 403);
    }

    // Carrega credenciais do Meta App Tech Provider
    const { data: ps, error: psErr } = await sbAdmin
      .from('platform_settings')
      .select('meta_oauth_app_id, meta_oauth_app_secret_encrypted, meta_oauth_graph_version, meta_oauth_enabled, meta_wa_webhook_verify_token')
      .limit(1)
      .maybeSingle();
    if (psErr || !(ps as any)?.meta_oauth_app_id || !(ps as any)?.meta_oauth_app_secret_encrypted) {
      return json({ error: 'Meta App Tech Provider não configurado no Super Admin.' }, 400);
    }

    const appId = String((ps as any).meta_oauth_app_id);
    const appSecret = await decryptSecret(sbAdmin, (ps as any).meta_oauth_app_secret_encrypted);
    const graphVersion = String((ps as any).meta_oauth_graph_version || 'v21.0');
    const graphBase = `https://graph.facebook.com/${graphVersion}`;
    const globalVerifyToken = String((ps as any).meta_wa_webhook_verify_token || '') || generateVerifyToken();

    // 1) Troca code -> access_token (Embedded Signup via JS SDK NÃO envia redirect_uri)
    const tokenUrl = new URL(`${graphBase}/oauth/access_token`);
    tokenUrl.searchParams.set('client_id', appId);
    tokenUrl.searchParams.set('client_secret', appSecret);
    tokenUrl.searchParams.set('code', code);

    const tokenRes = await graphRequest(tokenUrl.toString());
    if (!tokenRes.ok || !tokenRes.body?.access_token) {
      const detail = tokenRes.body?.error?.message ?? JSON.stringify(tokenRes.body);
      return json({ error: `Falha ao trocar código na Meta: ${detail}` }, 400);
    }
    const accessToken = String(tokenRes.body.access_token);

    // 2) Fallback: se waba_id não veio no postMessage, descobre via debug_token
    if (!wabaId) {
      const debugUrl = new URL(`${graphBase}/debug_token`);
      debugUrl.searchParams.set('input_token', accessToken);
      debugUrl.searchParams.set('access_token', `${appId}|${appSecret}`);
      const dbg = await graphRequest(debugUrl.toString());
      const scopes = (dbg.body?.data?.granular_scopes ?? []) as Array<{ scope?: string; target_ids?: string[] }>;
      const waScope = scopes.find(
        (s) => s.scope === 'whatsapp_business_management' || s.scope === 'whatsapp_business_messaging',
      );
      wabaId = String(waScope?.target_ids?.[0] ?? '');
    }

    if (!wabaId) {
      return json({ error: 'Não foi possível identificar a conta do WhatsApp Business (WABA ID).' }, 400);
    }

    // 3) Fallback: se phone_number_id não veio no postMessage, busca primeiro número da WABA
    if (!phoneNumberId) {
      const phonesRes = await graphRequest(
        `${graphBase}/${wabaId}/phone_numbers?fields=id,display_phone_number,verified_name,quality_rating,messaging_limit_tier,is_on_biz_app`,
        accessToken,
      );
      const firstPhone = phonesRes.body?.data?.[0];
      phoneNumberId = String(firstPhone?.id ?? '');
    }

    if (!phoneNumberId) {
      return json({ error: 'Nenhum número de telefone encontrado nesta conta do WhatsApp Business.' }, 400);
    }

    // 4) Busca detalhes do número e da WABA
    const [phoneRes, wabaRes] = await Promise.all([
      graphRequest(
        `${graphBase}/${phoneNumberId}?fields=display_phone_number,verified_name,quality_rating,messaging_limit_tier,is_on_biz_app`,
        accessToken,
      ),
      graphRequest(`${graphBase}/${wabaId}?fields=id,name`, accessToken),
    ]);

    const phoneInfo = phoneRes.body ?? {};
    const wabaInfo = wabaRes.body ?? {};
    const isCoex = mode === 'coex' || phoneInfo?.is_on_biz_app === true;

    // 5) Inscreve nosso Meta App na WABA do cliente (para receber webhooks automaticamente)
    const subRes = await graphRequest(`${graphBase}/${wabaId}/subscribed_apps`, accessToken, {
      method: 'POST',
    });
    if (!subRes.ok) {
      console.warn('[meta-whatsapp-embedded-complete] subscribed_apps warn:', subRes.status, subRes.body);
    }

    // 6) Para Cloud API puro (não Coex), registra o número na Cloud API (best-effort)
    if (!isCoex) {
      const regRes = await graphRequest(`${graphBase}/${phoneNumberId}/register`, accessToken, {
        method: 'POST',
        body: JSON.stringify({ messaging_product: 'whatsapp', pin: '000000' }),
      });
      if (!regRes.ok) {
        console.warn('[meta-whatsapp-embedded-complete] register warn (non-fatal):', regRes.status, regRes.body);
      }
    }

    // 7) Salva/atualiza conexão em whatsapp_meta_connections
    const displayName =
      String(body?.display_name ?? '').trim() ||
      phoneInfo?.verified_name ||
      wabaInfo?.name ||
      (isCoex ? 'WhatsApp Business (Coex)' : 'WhatsApp Oficial');

    const { data: existing } = await sbAdmin
      .from('whatsapp_meta_connections')
      .select('id, webhook_verify_token')
      .eq('organization_id', organization_id)
      .eq('phone_number_id', phoneNumberId)
      .maybeSingle();

    const basePayload: Record<string, unknown> = {
      organization_id,
      display_name: displayName,
      app_id: appId,
      app_secret_encrypted: await encryptSecret(sbAdmin, appSecret),
      access_token_encrypted: await encryptSecret(sbAdmin, accessToken),
      phone_number_id: phoneNumberId,
      waba_id: wabaId,
      phone_number: phoneInfo?.display_phone_number ?? null,
      business_account_name: wabaInfo?.name ?? null,
      quality_rating: phoneInfo?.quality_rating ?? null,
      messaging_limit_tier: phoneInfo?.messaging_limit_tier ?? null,
      webhook_verify_token: existing?.webhook_verify_token || globalVerifyToken,
      webhook_subscribed_at: new Date().toISOString(),
      status: 'active',
      last_error: null,
      last_health_check_at: new Date().toISOString(),
    };

    let savedId: string;
    if (existing?.id) {
      const { data, error } = await sbAdmin
        .from('whatsapp_meta_connections')
        .update(basePayload)
        .eq('id', existing.id)
        .select('id')
        .single();
      if (error) return json({ error: error.message }, 500);
      savedId = data.id;
    } else {
      const { data, error } = await sbAdmin
        .from('whatsapp_meta_connections')
        .insert({ ...basePayload, created_by: userId })
        .select('id')
        .single();
      if (error) return json({ error: error.message }, 500);
      savedId = data.id;
    }

    // 8) Dispara sync de templates em background (best-effort)
    fetch(`${supabaseUrl}/functions/v1/meta-whatsapp-templates-sync`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: authHeader,
      },
      body: JSON.stringify({ connection_id: savedId }),
    }).catch(() => {});

    return json({
      ok: true,
      connection_id: savedId,
      mode: isCoex ? 'coex' : 'cloud_api',
      phone_number: phoneInfo?.display_phone_number ?? null,
      waba_id: wabaId,
      phone_number_id: phoneNumberId,
      subscribed_apps: subRes.ok,
    });
  } catch (e) {
    console.error('[meta-whatsapp-embedded-complete] unhandled:', e);
    return json({ error: e instanceof Error ? e.message : String(e) }, 500);
  }
});

