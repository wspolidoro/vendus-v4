import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { decryptSecret, encryptSecret } from '../_shared/meta-crypto.ts';
import { normalizePhone } from '../_shared/post-sale-engine.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
};

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), {
  status,
  headers: { ...corsHeaders, 'Content-Type': 'application/json' },
});

const STATUS_MAP: Record<string, string> = {
  approved: 'paid',
  complete: 'paid',
  waiting: 'pending',
  testing: 'pending',
  reversed: 'refunded',
  refunded: 'refunded',
  in_dispute: 'chargeback',
  declined: 'cancelled',
  denied: 'cancelled',
  cancelled: 'cancelled',
  canceled: 'cancelled',
};

function safeDate(value: unknown): string | null {
  const raw = String(value ?? '').trim();
  if (!raw) return null;
  const iso = /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(raw)
    ? `${raw.replace(' ', 'T')}-03:00`
    : raw;
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

async function getAccessToken(clientId: string, clientSecret: string) {
  const basic = btoa(`${clientId}:${clientSecret}`);
  const response = await fetch('https://api.doppus.app/4.0/Auth/', {
    method: 'POST',
    headers: {
      Authorization: `Basic ${basic}`,
      'Content-Type': 'application/x-www-form-urlencoded',
    },
    body: 'grant_type=client_credentials',
  });
  const payload = await response.json().catch(() => ({}));
  const token = payload?.data?.token;
  if (!response.ok || !token) {
    throw new Error(payload?.message || `Falha de autenticação Doppus (HTTP ${response.status})`);
  }
  return String(token);
}

async function resolveContext(req: Request) {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) throw new Error('unauthorized');
  const url = Deno.env.get('SUPABASE_URL')!;
  const anon = Deno.env.get('SUPABASE_ANON_KEY')!;
  const service = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!;
  const userClient = createClient(url, anon, { global: { headers: { Authorization: authHeader } } });
  const { data: userData, error } = await userClient.auth.getUser(authHeader.slice(7));
  if (error || !userData?.user) throw new Error('unauthorized');
  const admin = createClient(url, service);
  const userId = userData.user.id;
  const [{ data: profile }, { data: roles }] = await Promise.all([
    admin.from('profiles').select('organization_id').eq('id', userId).maybeSingle(),
    admin.from('user_roles').select('role').eq('user_id', userId),
  ]);
  const orgId = profile?.organization_id;
  const allowed = (roles ?? []).some((row: any) => ['admin', 'manager', 'super_admin'].includes(row.role));
  if (!orgId) throw new Error('organization_not_found');
  if (!allowed) throw new Error('forbidden');
  return { admin, orgId };
}

async function loadSettings(admin: any, orgId: string) {
  const { data } = await admin
    .from('integration_settings')
    .select('settings,is_configured,last_verified_at')
    .eq('organization_id', orgId)
    .eq('integration_type', 'doppus')
    .maybeSingle();
  return data ?? null;
}

async function saveApiState(admin: any, orgId: string, settings: Record<string, unknown>, patch: Record<string, unknown>) {
  const next = { ...settings, ...patch };
  const products = Array.isArray(next.products) ? next.products : [];
  const { error } = await admin.from('integration_settings').upsert({
    organization_id: orgId,
    integration_type: 'doppus',
    settings: next,
    is_configured: products.length > 0,
    last_verified_at: new Date().toISOString(),
  }, { onConflict: 'organization_id,integration_type' });
  if (error) throw new Error(error.message);
  return next;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  try {
    const { admin, orgId } = await resolveContext(req);
    const body = await req.json().catch(() => ({}));
    const action = String(body.action ?? 'get_credentials');
    const row = await loadSettings(admin, orgId);
    const settings = (row?.settings && typeof row.settings === 'object') ? row.settings : {};
    const clientId = String(settings.api_client_id ?? '');
    const encryptedSecret = String(settings.api_client_secret_encrypted ?? '');

    if (action === 'get_credentials') {
      const { data: lastOrder } = await admin.from('cakto_orders')
        .select('created_at,synced_at,paid_at')
        .eq('organization_id', orgId).eq('provider', 'doppus')
        .order('created_at', { ascending: false }).limit(1).maybeSingle();
      return json({
        client_id: clientId || null,
        has_secret: Boolean(encryptedSecret),
        status: settings.api_status ?? (clientId && encryptedSecret ? 'configured' : 'not_configured'),
        last_sync_at: settings.api_last_sync_at ?? null,
        last_error: settings.api_last_error ?? null,
        last_received_at: lastOrder?.created_at ?? null,
      });
    }

    if (action === 'save_credentials') {
      const nextClientId = String(body.client_id ?? '').trim();
      const suppliedSecret = String(body.client_secret ?? '').trim();
      if (!nextClientId) return json({ error: 'Client ID obrigatório' }, 400);
      if (!suppliedSecret && !encryptedSecret) return json({ error: 'Client Secret obrigatório' }, 400);
      const nextEncrypted = suppliedSecret ? await encryptSecret(suppliedSecret) : encryptedSecret;
      const secret = suppliedSecret || await decryptSecret(nextEncrypted);
      await getAccessToken(nextClientId, secret);
      await saveApiState(admin, orgId, settings, {
        api_client_id: nextClientId,
        api_client_secret_encrypted: nextEncrypted,
        api_status: 'connected',
        api_last_error: null,
      });
      return json({ ok: true, client_id: nextClientId, has_secret: true, status: 'connected' });
    }

    if (action === 'test_connection') {
      if (!clientId || !encryptedSecret) return json({ error: 'Credenciais da API Doppus não configuradas' }, 400);
      await getAccessToken(clientId, await decryptSecret(encryptedSecret));
      await saveApiState(admin, orgId, settings, { api_status: 'connected', api_last_error: null });
      return json({ ok: true, status: 'connected' });
    }

    if (action !== 'sync_orders') return json({ error: 'unknown_action' }, 400);
    if (!clientId || !encryptedSecret) {
      return json({ ok: false, configured: false, error: 'Configure o Client ID e o Client Secret da API Doppus em Integrações e regras.' }, 400);
    }

    const days = Math.max(1, Math.min(90, Number(body.days ?? 7)));
    const end = new Date();
    const start = new Date(end.getTime() - (days - 1) * 86_400_000);
    const ymd = (date: Date) => date.toISOString().slice(0, 10);
    const token = await getAccessToken(clientId, await decryptSecret(encryptedSecret));
    const products: any[] = Array.isArray(settings.products) ? settings.products : [];
    let page = 1;
    let synced = 0;
    let skippedUnmapped = 0;
    let received = 0;

    while (page <= 20) {
      const query = new URLSearchParams({
        registration_date_start: ymd(start),
        registration_date_end: ymd(end),
        page: String(page),
      });
      const response = await fetch(`https://api.doppus.app/4.0/Sale/checkout?${query}`, {
        headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
      });
      const payload = await response.json().catch(() => ({}));
      if (!response.ok || payload?.success === false) {
        throw new Error(payload?.message || `Falha ao consultar vendas Doppus (HTTP ${response.status})`);
      }
      const sales: any[] = Array.isArray(payload?.data) ? payload.data : [];
      received += sales.length;
      if (!sales.length) break;

      for (const sale of sales) {
        const transaction = sale?.transaction ?? {};
        const customer = sale?.customer ?? {};
        const payment = sale?.payment ?? {};
        const statusData = sale?.status ?? {};
        const items: any[] = Array.isArray(sale?.items) ? sale.items : [];
        const principal = items.find((item) => item?.type === 'principal') ?? items[0] ?? {};
        const externalId = String(transaction.code ?? '').trim();
        const externalProductId = String(principal.code ?? '').trim();
        const mapped = products.find((product) => String(product?.doppus_product_id ?? '') === externalProductId);
        if (!externalId || !mapped?.internal_product_id) { skippedUnmapped++; continue; }

        const rawStatus = String(statusData.code ?? '').toLowerCase();
        const status = STATUS_MAP[rawStatus] ?? 'pending';
        const amount = Math.max(0, Number(transaction.total ?? transaction.subtotal ?? transaction.items ?? 0) / 100);
        const eventAt = safeDate(statusData.registration_date ?? transaction.registration_date) ?? new Date().toISOString();
        const createdAt = safeDate(transaction.registration_date) ?? eventAt;
        const email = String(customer.email ?? '').trim().toLowerCase() || null;
        const phone = normalizePhone(customer.phone ?? null);
        let leadId: string | null = null;
        if (email) {
          const { data } = await admin.from('leads').select('id').eq('organization_id', orgId).eq('email', email).limit(1).maybeSingle();
          leadId = data?.id ?? null;
        }
        if (!leadId && phone) {
          const { data } = await admin.from('leads').select('id').eq('organization_id', orgId).eq('phone_normalized', phone).limit(1).maybeSingle();
          leadId = data?.id ?? null;
        }
        if (!leadId && (email || phone)) {
          const { data } = await admin.from('leads').insert({
            organization_id: orgId,
            name: customer.name ?? email ?? 'Comprador Doppus',
            email,
            phone,
            product_id: mapped.internal_product_id,
            source: 'doppus',
          }).select('id').maybeSingle();
          leadId = data?.id ?? null;
        }

        const { data: lead } = leadId
          ? await admin.from('leads').select('assigned_to').eq('id', leadId).maybeSingle()
          : { data: null } as any;
        const { error } = await admin.from('cakto_orders').upsert({
          provider: 'doppus',
          scope: 'organization',
          organization_id: orgId,
          cakto_id: externalId,
          cakto_ref_id: externalId,
          status,
          payment_method: payment.method ?? null,
          amount,
          customer_name: customer.name ?? null,
          customer_email: email,
          customer_phone: phone,
          product_cakto_id: externalProductId || null,
          product_name: principal.name ?? mapped.name ?? null,
          product_id: mapped.internal_product_id,
          paid_at: status === 'paid' ? eventAt : null,
          created_at_cakto: createdAt,
          assigned_to: lead?.assigned_to ?? null,
          lead_id: leadId,
          raw_payload: sale,
          synced_at: new Date().toISOString(),
        }, { onConflict: 'scope,organization_id,cakto_id' });
        if (error) throw new Error(error.message);
        synced++;
      }

      if (sales.length < 50) break;
      page++;
    }

    await saveApiState(admin, orgId, settings, {
      api_status: 'connected',
      api_last_error: null,
      api_last_sync_at: new Date().toISOString(),
    });
    return json({ ok: true, configured: true, synced, received, skipped_unmapped: skippedUnmapped, days });
  } catch (error) {
    const message = String((error as Error)?.message ?? error).slice(0, 800);
    const status = message === 'unauthorized' ? 401 : message === 'forbidden' ? 403 : 500;
    console.error('[doppus-api]', message);
    return json({ error: message }, status);
  }
});
