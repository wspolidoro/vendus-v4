// Tuca Pay -> Vendus webhook.
// Compatible with the current tucapay-fusion repository, which forwards the
// original Pagar.me body, and with normalized transaction.* payloads.

import { createClient } from 'https://esm.sh/@supabase/supabase-js@2.45.0';
import { normalizePhone, runPostSaleActions } from '../_shared/post-sale-engine.ts';

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, content-type, x-webhook-secret, x-tucapay-delivery, x-tucapay-event, x-tucapay-signature, x-tucapay-timestamp',
};

const MAX_BODY_BYTES = 1_000_000;
const SIGNATURE_TOLERANCE_SECONDS = 5 * 60;

type PostSaleEvent =
  | 'compra_aprovada'
  | 'pix_gerado'
  | 'boleto_gerado'
  | 'checkout_abandonado'
  | 'reembolso'
  | 'chargeback'
  | 'assinatura_cancelada';

type ProductMapping = {
  tucapay_product_id?: string;
  tucapay_product_name?: string;
  internal_product_id?: string;
  checkout_url?: string;
};

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}

function safeEqual(a: string, b: string) {
  const encoder = new TextEncoder();
  const left = encoder.encode(a);
  const right = encoder.encode(b);
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let index = 0; index < left.length; index += 1) diff |= left[index] ^ right[index];
  return diff === 0;
}

async function sha256Hex(value: string) {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

async function hmacSha256Hex(secret: string, value: string) {
  const key = await crypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(secret),
    { name: 'HMAC', hash: 'SHA-256' },
    false,
    ['sign'],
  );
  const digest = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(value));
  return Array.from(new Uint8Array(digest))
    .map((byte) => byte.toString(16).padStart(2, '0'))
    .join('');
}

function signatureValue(value: string | null) {
  if (!value) return '';
  const candidates = value.split(/[ ,]+/).map((candidate) => candidate.trim()).filter(Boolean);
  const signed = candidates.find((candidate) => candidate.toLowerCase().startsWith('sha256='));
  return (signed ?? candidates[0] ?? '').replace(/^sha256=/i, '').toLowerCase();
}

function asObject(value: unknown): Record<string, any> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, any>
    : {};
}

function firstText(...values: unknown[]): string | null {
  for (const value of values) {
    if (value === null || value === undefined) continue;
    const text = String(value).trim();
    if (text) return text;
  }
  return null;
}

function isoDate(...values: unknown[]): string | null {
  const raw = firstText(...values);
  if (!raw) return null;
  const date = new Date(raw);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}

function extractPhone(customer: Record<string, any>) {
  const mobile = asObject(customer.phones?.mobile_phone ?? customer.phone);
  if (Object.keys(mobile).length > 0) {
    return normalizePhone(`${mobile.country_code ?? ''}${mobile.area_code ?? ''}${mobile.number ?? ''}`);
  }
  return normalizePhone(firstText(customer.phone, customer.mobile, customer.whatsapp));
}

function normalizePaymentMethod(raw: unknown): string | null {
  const method = String(raw ?? '').toLowerCase();
  if (!method) return null;
  if (method.includes('pix')) return 'pix';
  if (method.includes('boleto') || method.includes('billet') || method.includes('bank_slip')) return 'boleto';
  if (method.includes('card') || method.includes('credit')) return 'credit_card';
  return method;
}

function mapEvent(eventName: string, status: string, paymentMethod: string | null): PostSaleEvent | null {
  const event = eventName.toLowerCase();
  const state = status.toLowerCase();

  if (event.includes('checkout.abandoned') || event.includes('checkout_abandoned')) return 'checkout_abandonado';
  if (event.includes('chargeback') || event.includes('chargedback') || state.includes('chargeback')) return 'chargeback';
  if (event.includes('refund') || state.includes('refund')) return 'reembolso';
  if ((event.includes('subscription') && (event.includes('cancel') || state.includes('cancel')))) return 'assinatura_cancelada';
  if (event.endsWith('.paid') || event.endsWith('.success') || ['paid', 'success', 'succeeded'].includes(state)) return 'compra_aprovada';
  if (event.includes('failed') || ['failed', 'declined', 'canceled', 'cancelled'].includes(state)) return 'checkout_abandonado';

  const isPending =
    event.endsWith('.created') ||
    event.endsWith('.pending') ||
    ['pending', 'processing', 'waiting_payment'].includes(state);
  if (isPending && paymentMethod === 'pix') return 'pix_gerado';
  if (isPending && paymentMethod === 'boleto') return 'boleto_gerado';
  return null;
}

function orderStatus(event: PostSaleEvent) {
  const statusByEvent: Record<PostSaleEvent, string> = {
    compra_aprovada: 'paid',
    pix_gerado: 'pending',
    boleto_gerado: 'pending',
    checkout_abandonado: 'cancelled',
    reembolso: 'refunded',
    chargeback: 'chargeback',
    assinatura_cancelada: 'cancelled',
  };
  return statusByEvent[event];
}

Deno.serve(async (req) => {
  let eventStoreClient: ReturnType<typeof createClient> | null = null;
  let claimedOrganizationId: string | null = null;
  let claimedDeliveryId: string | null = null;

  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method === 'GET' || req.method === 'HEAD') {
    return req.method === 'HEAD'
      ? new Response(null, { status: 200, headers: corsHeaders })
      : json({ ok: true, provider: 'tucapay', ready: true });
  }
  if (req.method !== 'POST') return json({ error: 'Method not allowed' }, 405);

  try {
    const url = new URL(req.url);
    const orgId = url.searchParams.get('org');
    if (!orgId) return json({ error: 'org query param required' }, 400);

    const declaredLength = Number(req.headers.get('content-length') || 0);
    if (declaredLength > MAX_BODY_BYTES) return json({ error: 'Payload too large' }, 413);
    const rawBody = await req.text();
    if (!rawBody || new TextEncoder().encode(rawBody).byteLength > MAX_BODY_BYTES) {
      return json({ error: 'Invalid or oversized JSON body' }, 400);
    }
    const payload = (() => {
      try {
        return JSON.parse(rawBody);
      } catch {
        return null;
      }
    })();
    if (!payload || typeof payload !== 'object') return json({ error: 'Invalid JSON body' }, 400);

    const admin = createClient(
      Deno.env.get('SUPABASE_URL')!,
      Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );
    eventStoreClient = admin;

    const { data: integration } = await admin
      .from('integration_settings')
      .select('settings, is_configured')
      .eq('organization_id', orgId)
      .eq('integration_type', 'tucapay')
      .maybeSingle();

    if (!integration) return json({ error: 'Tuca Pay integration not configured' }, 404);

    const settings = asObject(integration.settings);
    const expectedSecret = firstText(settings.webhook_secret);
    if (!expectedSecret) {
      console.warn('[tucapay-webhook] integration has no signing secret', { organization_id: orgId });
      return json({ error: 'Webhook signing secret not configured' }, 503);
    }

    const signatureHeader = req.headers.get('x-tucapay-signature');
    if (signatureHeader) {
      const timestamp = req.headers.get('x-tucapay-timestamp') ?? '';
      const timestampSeconds = Number(timestamp);
      const currentSeconds = Math.floor(Date.now() / 1000);
      if (!Number.isInteger(timestampSeconds) || Math.abs(currentSeconds - timestampSeconds) > SIGNATURE_TOLERANCE_SECONDS) {
        console.warn('[tucapay-webhook] rejected stale signature', { organization_id: orgId });
        return json({ error: 'Invalid webhook timestamp' }, 401);
      }
      const receivedSignature = signatureValue(signatureHeader);
      const expectedSignature = await hmacSha256Hex(expectedSecret, `${timestamp}.${rawBody}`);
      if (!receivedSignature || !safeEqual(expectedSignature, receivedSignature)) {
        console.warn('[tucapay-webhook] rejected invalid signature', { organization_id: orgId });
        return json({ error: 'Invalid webhook signature' }, 401);
      }
    } else {
      // Backward compatibility for endpoints created before signed Tuca Pay deliveries.
      // New URLs never contain this secret and always use X-TucaPay-Signature.
      const authorization = req.headers.get('authorization') ?? '';
      const bearer = authorization.toLowerCase().startsWith('bearer ')
        ? authorization.slice(7).trim()
        : null;
      const receivedSecret = firstText(
        req.headers.get('x-webhook-secret'),
        url.searchParams.get('secret'),
        bearer,
      );
      if (!receivedSecret || !safeEqual(expectedSecret, receivedSecret)) {
        console.warn('[tucapay-webhook] rejected invalid legacy secret', { organization_id: orgId });
        return json({ error: 'Invalid webhook secret' }, 401);
      }
    }

    const root = asObject(payload);
    const eventName = firstText(root.type, root.event, root.event_type, asObject(root.data).event) ?? 'unknown';
    const deliveryId = firstText(req.headers.get('x-tucapay-delivery'), root.id);
    if (!deliveryId || deliveryId.length > 200) return json({ error: 'Webhook delivery id required' }, 400);
    const payloadHash = await sha256Hex(rawBody);
    const { data: claimRows, error: claimError } = await admin.rpc('claim_tucapay_webhook_event', {
      p_organization_id: orgId,
      p_delivery_id: deliveryId,
      p_event_type: eventName,
      p_payload_hash: payloadHash,
    });
    if (claimError) {
      console.error('[tucapay-webhook] unable to claim delivery', { organization_id: orgId, code: claimError.code });
      return json({ error: 'Webhook event ledger unavailable' }, 503);
    }
    const claim = Array.isArray(claimRows) ? claimRows[0] : claimRows;
    if (!claim?.claimed) {
      return json({ ok: true, duplicate: Boolean(claim?.already_processed), processing: !claim?.already_processed });
    }
    claimedOrganizationId = orgId;
    claimedDeliveryId = deliveryId;

    if (!integration.is_configured) {
      await admin.from('tucapay_webhook_events').update({
        status: 'failed',
        last_error: 'Integration is not fully configured',
        updated_at: new Date().toISOString(),
      }).eq('organization_id', orgId).eq('delivery_id', deliveryId);
      console.warn('[tucapay-webhook] rejected invalid secret', { organization_id: orgId });
      return json({ error: 'Tuca Pay integration not fully configured' }, 409);
    }

    const data = asObject(root.data ?? root.object ?? root);
    const charge = asObject(data.charge ?? data);
    const transaction = asObject(charge.last_transaction ?? charge.transaction ?? data.transaction);
    const order = asObject(charge.order ?? data.order);
    const subscription = asObject(data.subscription ?? charge.subscription ?? order.subscription);
    const customer = asObject(charge.customer ?? order.customer ?? data.customer ?? transaction.customer);
    const metadata = {
      ...asObject(order.metadata),
      ...asObject(subscription.metadata),
      ...asObject(charge.metadata),
      ...asObject(data.metadata),
    };
    const items = Array.isArray(order.items)
      ? order.items
      : Array.isArray(data.items) ? data.items : [];
    const item = asObject(items[0]);

    const statusRaw = firstText(charge.status, transaction.status, data.status, root.status) ?? '';
    const paymentMethod = normalizePaymentMethod(firstText(
      charge.payment_method,
      transaction.payment_method,
      transaction.transaction_type,
      data.payment_method,
      subscription.payment_method,
    ));
    const mappedEvent = mapEvent(eventName, statusRaw, paymentMethod);
    if (!mappedEvent) {
      await admin.from('tucapay_webhook_events').update({
        status: 'processed',
        processed_at: new Date().toISOString(),
        last_error: null,
        updated_at: new Date().toISOString(),
      }).eq('organization_id', orgId).eq('delivery_id', deliveryId);
      return json({ ok: true, ignored: true, event: eventName, status: statusRaw });
    }

    const externalProductId = firstText(
      root.product_id,
      metadata.product_id,
      item.product_id,
      item.code,
      data.product_id,
    );
    const externalProductName = firstText(
      metadata.product_name,
      item.description,
      item.name,
      data.product_name,
      data.product?.name,
    );
    const mappings: ProductMapping[] = Array.isArray(settings.products) ? settings.products : [];
    const productMapping = mappings.find((mapping) =>
      !!externalProductId && String(mapping.tucapay_product_id ?? '') === externalProductId,
    ) ?? mappings.find((mapping) =>
      !!externalProductName &&
      String(mapping.tucapay_product_name ?? '').trim().toLowerCase() === externalProductName.toLowerCase(),
    );
    const internalProductId = firstText(productMapping?.internal_product_id);

    const transactionId = firstText(
      charge.id,
      transaction.id,
      data.transaction_id,
      order.id,
      subscription.id,
      root.id,
    ) ?? `${eventName}-${Date.now()}`;
    const referenceId = firstText(order.code, order.id, charge.code, transaction.id, transactionId);
    const payloadSource = firstText(root.source)?.toLowerCase() ?? '';
    const normalizedTucaPayload = payloadSource.startsWith('tucapay') && Object.keys(transaction).length > 0;
    const rawAmount = Number(
      charge.paid_amount ?? charge.amount ?? transaction.amount ?? order.amount ?? data.amount ?? 0,
    );
    const amount = Number.isFinite(rawAmount) && rawAmount > 0
      ? normalizedTucaPayload ? rawAmount : rawAmount / 100
      : 0;
    const cents = Math.round(amount * 100);
    const buyerName = firstText(customer.name, customer.full_name, data.customer_name);
    const buyerEmail = firstText(customer.email, data.customer_email)?.toLowerCase() ?? null;
    const buyerPhone = extractPhone(customer) ?? normalizePhone(firstText(data.customer_phone));
    const buyerDocument = firstText(customer.document, customer.document_number, data.customer_document);
    const createdAt = isoDate(charge.created_at, transaction.created_at, order.created_at, data.created_at, root.created_at)
      ?? new Date().toISOString();
    const paidAt = isoDate(charge.paid_at, transaction.paid_at, data.paid_at)
      ?? (mappedEvent === 'compra_aprovada' ? new Date().toISOString() : null);

    let leadId: string | null = null;
    const findLead = async (column: string, value: string | null) => {
      if (!value) return null;
      const { data: lead } = await admin
        .from('leads')
        .select('id')
        .eq('organization_id', orgId)
        .eq(column, value)
        .limit(1)
        .maybeSingle();
      return lead?.id ?? null;
    };

    leadId = await findLead('phone_normalized', buyerPhone) || await findLead('email', buyerEmail);
    if (!leadId && buyerDocument) {
      const { data: lead } = await admin
        .from('leads')
        .select('id')
        .eq('organization_id', orgId)
        .filter('metadata->>document', 'eq', buyerDocument)
        .limit(1)
        .maybeSingle();
      leadId = lead?.id ?? null;
    }

    if (leadId) {
      const { data: current } = await admin.from('leads').select('name, email, phone, product_id, metadata').eq('id', leadId).maybeSingle();
      const patch: Record<string, unknown> = { updated_at: new Date().toISOString() };
      if (buyerName && !current?.name) patch.name = buyerName;
      if (buyerEmail && !current?.email) patch.email = buyerEmail;
      if (buyerPhone && !current?.phone) patch.phone = buyerPhone;
      if (internalProductId && !current?.product_id) patch.product_id = internalProductId;
      if (buyerDocument && !asObject(current?.metadata).document) {
        patch.metadata = { ...asObject(current?.metadata), document: buyerDocument };
      }
      await admin.from('leads').update(patch).eq('id', leadId);
    } else if (buyerEmail || buyerPhone) {
      const { data: created, error: createError } = await admin.from('leads').insert({
        organization_id: orgId,
        name: buyerName ?? buyerEmail ?? 'Comprador Tuca Pay',
        email: buyerEmail,
        phone: buyerPhone,
        product_id: internalProductId,
        source: 'tucapay',
        metadata: {
          ...(buyerDocument ? { document: buyerDocument } : {}),
          tucapay_customer_id: firstText(customer.id),
        },
      }).select('id').single();
      if (!createError) leadId = created?.id ?? null;
      else {
        console.warn('[tucapay-webhook] lead insert conflict', createError.message);
        leadId = await findLead('phone_normalized', buyerPhone) || await findLead('email', buyerEmail);
      }
    }

    const persistedId = `tucapay:${transactionId}`;
    const { data: assignedLead } = leadId
      ? await admin.from('leads').select('assigned_to').eq('id', leadId).maybeSingle()
      : { data: null };
    const { error: orderError } = await admin.from('cakto_orders').upsert({
      provider: 'tucapay',
      scope: 'organization',
      organization_id: orgId,
      cakto_id: persistedId,
      cakto_ref_id: referenceId,
      status: orderStatus(mappedEvent),
      type: eventName,
      payment_method: paymentMethod,
      base_amount: amount,
      amount,
      customer_name: buyerName,
      customer_email: buyerEmail,
      customer_phone: buyerPhone,
      customer_document: buyerDocument,
      product_cakto_id: externalProductId,
      product_name: externalProductName,
      product_id: internalProductId,
      items,
      paid_at: paidAt,
      created_at_cakto: createdAt,
      raw_payload: payload,
      synced_at: new Date().toISOString(),
      assigned_to: assignedLead?.assigned_to ?? null,
      lead_id: leadId,
    }, { onConflict: 'scope,organization_id,cakto_id' });
    if (orderError) throw orderError;

    const eventData: Record<string, unknown> = {
      transaction_id: transactionId,
      order_id: referenceId,
      event: eventName,
      status: statusRaw,
      payment_method: paymentMethod,
      amount,
      amount_cents: cents,
      currency: firstText(charge.currency, order.currency, data.currency) ?? 'BRL',
      product_id: externalProductId,
      product_name: externalProductName,
      customer_name: buyerName,
      customer_email: buyerEmail,
      customer_phone: buyerPhone,
      customer_document: buyerDocument,
      checkout_url: productMapping?.checkout_url ?? null,
      pix_code: firstText(transaction.qr_code, transaction.qr_code_url, data.pix_code),
      boleto_url: firstText(transaction.url, transaction.pdf, data.boleto_url),
      subscription_id: firstText(subscription.id, charge.subscription_id),
    };

    let executed: unknown[] = [];
    if (leadId) {
      const result = await runPostSaleActions(admin, {
        organizationId: orgId,
        productId: internalProductId,
        eventType: mappedEvent,
        leadId,
        eventData,
        source: 'tucapay',
      });
      executed = result.executed;
    }

    await admin.from('post_sale_event_logs').insert({
      organization_id: orgId,
      product_id: internalProductId,
      event_type: mappedEvent,
      lead_id: leadId,
      source: 'tucapay',
      executed_actions: executed,
      event_data: { ...eventData, __raw: payload },
    });

    await admin.from('tucapay_webhook_events').update({
      status: 'processed',
      processed_at: new Date().toISOString(),
      last_error: null,
      updated_at: new Date().toISOString(),
    }).eq('organization_id', orgId).eq('delivery_id', deliveryId);

    return json({
      ok: true,
      provider: 'tucapay',
      event: eventName,
      mapped_event: mappedEvent,
      transaction_id: transactionId,
      lead_id: leadId,
      product_id: internalProductId,
      product_mapped: !!internalProductId,
    });
  } catch (error) {
    console.error('[tucapay-webhook] fatal', error);
    if (eventStoreClient && claimedOrganizationId && claimedDeliveryId) {
      await eventStoreClient.from('tucapay_webhook_events').update({
        status: 'failed',
        last_error: (error instanceof Error ? error.message : 'Internal error').slice(0, 500),
        updated_at: new Date().toISOString(),
      }).eq('organization_id', claimedOrganizationId).eq('delivery_id', claimedDeliveryId);
    }
    return json({ error: error instanceof Error ? error.message : 'Internal error' }, 500);
  }
});
