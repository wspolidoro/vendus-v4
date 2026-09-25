/* eslint-disable @typescript-eslint/no-explicit-any */
// marketing-sync — sincroniza catálogo Meta Ads e insights de forma incremental.
// Cron: POST {} com x-platform-worker-secret. Manual: POST { organization_id, credential_id?, since?, until?, full_backfill? }.
// verify_jwt=false; chamadas manuais são autenticadas dentro da função.

import { createClient } from 'npm:@supabase/supabase-js@2';
import { decryptSecret } from '../_shared/meta-crypto.ts';
import { authorizePlatformWorker } from '../_shared/worker-control.ts';
import {
  chunksOf,
  deriveSyncWindow,
  normalizeCatalogMetadataForComparison,
  normalizeInstantForComparison,
  normalizeSignedUrlForComparison,
  partitionChangedRows,
  preserveMetadataKeys,
  preserveResolvedRelationId,
  roundNumberToScale,
  safeSyncError,
  type SyncWindowPlan,
} from '../_shared/marketing-sync-utils.ts';

declare const EdgeRuntime: { waitUntil(promise: Promise<unknown>): void };

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type, x-platform-worker-secret',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const GRAPH = 'https://graph.facebook.com/v20.0';
const WRITE_CHUNK_SIZE = 200;
const READ_CHUNK_SIZE = 150;
const READ_PAGE_SIZE = 1_000;
const LOCK_TTL_MS = 20 * 60 * 1_000;
const DEFAULT_OVERLAP_DAYS = 7;

const STD_ACTION_LABELS: Record<string, string> = {
  lead: 'Leads', purchase: 'Compras', complete_registration: 'Cadastros completos',
  initiate_checkout: 'Checkouts iniciados', add_to_cart: 'Add. ao carrinho',
  view_content: 'Visualização de conteúdo', subscribe: 'Assinaturas', contact: 'Contatos',
  schedule: 'Agendamentos', submit_application: 'Aplicações enviadas',
  add_payment_info: 'Info de pagamento', start_trial: 'Início de trial',
  'onsite_conversion.messaging_conversation_started_7d': 'Conversas iniciadas (7d)',
  'onsite_conversion.messaging_first_reply': 'Primeira resposta (msg)',
  'onsite_conversion.lead_grouped': 'Leads (agrupado)',
  'onsite_conversion.purchase': 'Compras (onsite)',
};
const TRACKABLE_ACTION_PREFIXES = [
  'lead', 'purchase', 'complete_registration', 'initiate_checkout', 'add_to_cart',
  'view_content', 'subscribe', 'contact', 'schedule', 'submit_application',
  'add_payment_info', 'start_trial', 'onsite_conversion.', 'offsite_conversion.',
];

type RecordMetric = { read: number; written: number; unchanged: number };
type SyncTelemetry = {
  mode: SyncWindowPlan['mode'];
  window: { since: string; until: string; overlap_days: number };
  pages: Record<string, number>;
  records: Record<string, RecordMetric>;
  deactivated_definitions: number;
  zeroed_conversions: number;
  attributions_resolved: number;
  duration_ms: { catalog: number; insights_fetch: number; insights_write: number; total: number };
};
type LockedCredential = Record<string, any> & { lock_token: string };

function supa() {
  return createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);
}
function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status, headers: { ...corsHeaders, 'Content-Type': 'application/json' },
  });
}
function labelForActionType(type: string): string {
  if (STD_ACTION_LABELS[type]) return STD_ACTION_LABELS[type];
  if (type.startsWith('offsite_conversion.custom.')) return `Custom · ${type.split('.').pop()}`;
  if (type.startsWith('offsite_conversion.fb_pixel_')) return `Pixel · ${type.replace('offsite_conversion.fb_pixel_', '')}`;
  if (type.startsWith('onsite_conversion.')) return `Onsite · ${type.replace('onsite_conversion.', '')}`;
  return type;
}
function isTrackableAction(type: string): boolean {
  return TRACKABLE_ACTION_PREFIXES.some((prefix) => type === prefix || type.startsWith(prefix));
}
function emptyMetric(): RecordMetric { return { read: 0, written: 0, unchanged: 0 }; }
function createTelemetry(plan: SyncWindowPlan): SyncTelemetry {
  return {
    mode: plan.mode,
    window: { since: plan.since, until: plan.until, overlap_days: plan.overlapDays },
    pages: { custom_conversions: 0, campaigns: 0, adsets: 0, ads: 0, insights: 0 },
    records: {
      conversion_definitions: emptyMetric(), campaigns: emptyMetric(), adsets: emptyMetric(),
      creatives: emptyMetric(), ads: emptyMetric(), insights: emptyMetric(), conversions: emptyMetric(),
    },
    deactivated_definitions: 0, zeroed_conversions: 0, attributions_resolved: 0,
    duration_ms: { catalog: 0, insights_fetch: 0, insights_write: 0, total: 0 },
  };
}
function applyMetric(metric: RecordMetric, read: number, written: number, unchanged: number) {
  metric.read += read; metric.written += written; metric.unchanged += unchanged;
}

async function graphJson(url: URL | string): Promise<any> {
  const response = await fetch(url.toString());
  const body = await response.json().catch(() => ({}));
  if (!response.ok) {
    throw new Error(`meta_graph_request_failed:${response.status}:${Number(body?.error?.code ?? 0)}`);
  }
  return body;
}
async function graphList(path: string, token: string, params: Record<string, string>, maxPages: number) {
  const initial = new URL(`${GRAPH}${path}`);
  initial.searchParams.set('access_token', token);
  for (const [key, value] of Object.entries(params)) initial.searchParams.set(key, value);
  const rows: any[] = [];
  let next: string | null = initial.toString();
  let pages = 0;
  while (next) {
    if (pages >= maxPages) throw new Error('meta_page_limit_exceeded');
    const body = await graphJson(next);
    pages++;
    rows.push(...(Array.isArray(body?.data) ? body.data : []));
    next = typeof body?.paging?.next === 'string' ? body.paging.next : null;
  }
  return { rows, pages };
}

async function fetchExistingByExternalIds(
  sb: any, table: string, select: string, organizationId: string, externalIds: string[],
) {
  const rows: any[] = [];
  for (const ids of chunksOf([...new Set(externalIds.filter(Boolean))], READ_CHUNK_SIZE)) {
    const { data, error } = await sb.from(table).select(select)
      .eq('organization_id', organizationId).eq('provider', 'meta').in('external_id', ids);
    if (error) throw new Error(`db_read_failed:${table}`);
    rows.push(...(data ?? []));
  }
  return rows;
}
async function fetchPagedDateRange(
  sb: any, table: string, select: string, organizationId: string, since: string, until: string,
) {
  const rows: any[] = [];
  for (let offset = 0; ; offset += READ_PAGE_SIZE) {
    const { data, error } = await sb.from(table).select(select)
      .eq('organization_id', organizationId).eq('provider', 'meta')
      .gte('date', since).lte('date', until).order('id')
      .range(offset, offset + READ_PAGE_SIZE - 1);
    if (error) throw new Error(`db_read_failed:${table}`);
    rows.push(...(data ?? []));
    if ((data ?? []).length < READ_PAGE_SIZE) break;
  }
  return rows;
}
async function upsertRows(sb: any, table: string, rows: any[], onConflict: string, returning?: string) {
  const returned: any[] = [];
  for (const batch of chunksOf(rows, WRITE_CHUNK_SIZE)) {
    let query = sb.from(table).upsert(batch, { onConflict });
    if (returning) query = query.select(returning);
    const { data, error } = await query;
    if (error) throw new Error(`db_write_failed:${table}`);
    if (returning) returned.push(...(data ?? []));
  }
  return returned;
}
async function renewLock(sb: any, credentialId: string, lockToken: string) {
  const { data, error } = await sb.from('org_marketing_credentials')
    .update({ last_sync_status: 'running' }).eq('id', credentialId).eq('last_sync_error', lockToken)
    .select('id').maybeSingle();
  if (error || !data) throw new Error('sync_lock_lost');
}

async function syncCatalog(
  sb: any, credential: any, token: string, accountPath: string,
  telemetry: SyncTelemetry, syncedAt: string, heartbeat: () => Promise<void>,
) {
  const organizationId = credential.organization_id;
  const adAccountId = credential.ad_account_id;

  const custom = await graphList(`${accountPath}/customconversions`, token, {
    fields: 'id,name,rule,custom_event_type,pixel,default_conversion_value', limit: '200',
  }, 10);
  telemetry.pages.custom_conversions = custom.pages;
  const { data: storedCustom, error: customReadError } = await sb
    .from('marketing_conversion_definitions')
    .select('id,external_id,kind,name,category,rule,pixel_id,default_currency,is_active,metadata')
    .eq('organization_id', organizationId).eq('provider', 'meta').eq('kind', 'custom');
  if (customReadError) throw new Error('db_read_failed:marketing_conversion_definitions');
  const storedCustomMap = new Map<string, Record<string, unknown>>(
    (storedCustom ?? []).map((row: any) => [row.external_id, row]),
  );
  const customRows = custom.rows.map((conversion: any) => {
    let rule = conversion.rule ?? null;
    if (typeof rule === 'string') { try { rule = JSON.parse(rule); } catch { rule = null; } }
    return {
      organization_id: organizationId, provider: 'meta',
      external_id: `offsite_conversion.custom.${conversion.id}`, kind: 'custom',
      name: conversion.name ?? `Custom ${conversion.id}`, category: conversion.custom_event_type ?? null,
      rule, pixel_id: conversion?.pixel?.id ?? null,
      default_currency: conversion?.default_conversion_value?.currency ?? null,
      is_active: true, metadata: conversion, synced_at: syncedAt,
    };
  });
  const customPartition = partitionChangedRows(customRows, storedCustomMap, (row) => String(row.external_id),
    ['external_id', 'kind', 'name', 'category', 'rule', 'pixel_id', 'default_currency', 'is_active', 'metadata']);
  await upsertRows(sb, 'marketing_conversion_definitions', customPartition.changed,
    'organization_id,provider,external_id');
  applyMetric(telemetry.records.conversion_definitions, customRows.length,
    customPartition.changed.length, customPartition.unchanged);
  const liveCustomIds = new Set(customRows.map((row) => row.external_id));
  const deactivateIds = (storedCustom ?? [])
    .filter((row: any) => row.is_active && !liveCustomIds.has(row.external_id)).map((row: any) => row.id);
  for (const ids of chunksOf(deactivateIds, WRITE_CHUNK_SIZE)) {
    const { error } = await sb.from('marketing_conversion_definitions')
      .update({ is_active: false, is_primary: false, synced_at: syncedAt }).in('id', ids);
    if (error) throw new Error('db_write_failed:marketing_conversion_definitions');
  }
  telemetry.deactivated_definitions = deactivateIds.length;
  telemetry.records.conversion_definitions.written += deactivateIds.length;
  await heartbeat();

  const campaigns = await graphList(`${accountPath}/campaigns`, token, {
    fields: 'id,name,objective,status,daily_budget,lifetime_budget,start_time,stop_time', limit: '200',
  }, 20);
  telemetry.pages.campaigns = campaigns.pages;
  const campaignRows = campaigns.rows.map((campaign: any) => ({
    organization_id: organizationId, provider: 'meta', external_id: campaign.id,
    ad_account_id: adAccountId, name: campaign.name ?? null, objective: campaign.objective ?? null,
    status: campaign.status ?? null,
    daily_budget: campaign.daily_budget ? Number(campaign.daily_budget) / 100 : null,
    lifetime_budget: campaign.lifetime_budget ? Number(campaign.lifetime_budget) / 100 : null,
    start_time: campaign.start_time ?? null, stop_time: campaign.stop_time ?? null,
    metadata: campaign, synced_at: syncedAt,
  }));
  const existingCampaigns = await fetchExistingByExternalIds(sb, 'marketing_campaigns',
    'id,external_id,ad_account_id,name,objective,status,daily_budget,lifetime_budget,start_time,stop_time,metadata',
    organizationId, campaignRows.map((row) => row.external_id));
  const campaignMap = new Map(existingCampaigns.map((row: any) => [row.external_id, row.id]));
  const campaignPartition = partitionChangedRows(campaignRows,
    new Map(existingCampaigns.map((row: any) => [row.external_id, row])), (row) => String(row.external_id),
    ['external_id', 'ad_account_id', 'name', 'objective', 'status', 'daily_budget', 'lifetime_budget', 'start_time', 'stop_time', 'metadata'],
    { start_time: normalizeInstantForComparison, stop_time: normalizeInstantForComparison });
  const changedCampaigns = await upsertRows(sb, 'marketing_campaigns', campaignPartition.changed,
    'organization_id,provider,external_id', 'id,external_id');
  for (const row of changedCampaigns) campaignMap.set(row.external_id, row.id);
  applyMetric(telemetry.records.campaigns, campaignRows.length,
    campaignPartition.changed.length, campaignPartition.unchanged);
  await heartbeat();

  const adsets = await graphList(`${accountPath}/adsets`, token, {
    fields: 'id,name,status,campaign_id,targeting,daily_budget,lifetime_budget', limit: '200',
  }, 30);
  telemetry.pages.adsets = adsets.pages;
  const adsetRows = adsets.rows.map((adset: any) => ({
    organization_id: organizationId, provider: 'meta', external_id: adset.id,
    campaign_id: campaignMap.get(adset.campaign_id) ?? null, campaign_external_id: adset.campaign_id ?? null,
    name: adset.name ?? null, status: adset.status ?? null, targeting: adset.targeting ?? {},
    daily_budget: adset.daily_budget ? Number(adset.daily_budget) / 100 : null,
    lifetime_budget: adset.lifetime_budget ? Number(adset.lifetime_budget) / 100 : null,
    metadata: adset, synced_at: syncedAt,
  }));
  const existingAdsets = await fetchExistingByExternalIds(sb, 'marketing_adsets',
    'id,external_id,campaign_id,campaign_external_id,name,status,targeting,daily_budget,lifetime_budget,metadata',
    organizationId, adsetRows.map((row) => row.external_id));
  const adsetMap = new Map(existingAdsets.map((row: any) => [row.external_id, row.id]));
  const adsetPartition = partitionChangedRows(adsetRows,
    new Map(existingAdsets.map((row: any) => [row.external_id, row])), (row) => String(row.external_id),
    ['external_id', 'campaign_id', 'campaign_external_id', 'name', 'status', 'targeting', 'daily_budget', 'lifetime_budget', 'metadata']);
  const changedAdsets = await upsertRows(sb, 'marketing_adsets', adsetPartition.changed,
    'organization_id,provider,external_id', 'id,external_id');
  for (const row of changedAdsets) adsetMap.set(row.external_id, row.id);
  applyMetric(telemetry.records.adsets, adsetRows.length, adsetPartition.changed.length, adsetPartition.unchanged);
  await heartbeat();

  const ads = await graphList(`${accountPath}/ads`, token, {
    fields: 'id,name,status,campaign_id,adset_id,creative{id,name,title,body,call_to_action_type,thumbnail_url,image_url},preview_shareable_link',
    limit: '200',
  }, 40);
  telemetry.pages.ads = ads.pages;
  const creativeByExternalId = new Map<string, any>();
  for (const ad of ads.rows) if (ad?.creative?.id) creativeByExternalId.set(ad.creative.id, ad.creative);
  const creativeRows = [...creativeByExternalId.values()].map((creative: any) => ({
    organization_id: organizationId, provider: 'meta', external_id: creative.id,
    name: creative.name ?? null, headline: creative.title ?? null, body: creative.body ?? null,
    cta_type: creative.call_to_action_type ?? null, thumbnail_url: creative.thumbnail_url ?? null,
    media_url: creative.image_url ?? null, metadata: creative, synced_at: syncedAt,
  }));
  const existingCreatives = await fetchExistingByExternalIds(sb, 'marketing_creatives',
    'id,external_id,name,headline,body,cta_type,thumbnail_url,media_url,metadata,synced_at',
    organizationId, creativeRows.map((row) => row.external_id));
  const existingCreativeByExternalId = new Map(existingCreatives.map((row: any) => [row.external_id, row]));
  for (const row of creativeRows) {
    row.metadata = preserveMetadataKeys(
      row.metadata,
      existingCreativeByExternalId.get(row.external_id)?.metadata,
      ['source', 'media_type'],
    );
  }
  const creativeMap = new Map(existingCreatives.map((row: any) => [row.external_id, row.id]));
  const comparisonNowMs = Date.parse(syncedAt);
  const mediaUrlNormalizer = (value: unknown, row: Record<string, unknown>) =>
    normalizeSignedUrlForComparison(value, row, comparisonNowMs);
  const creativePartition = partitionChangedRows(creativeRows,
    existingCreativeByExternalId, (row) => String(row.external_id),
    ['external_id', 'name', 'headline', 'body', 'cta_type', 'thumbnail_url', 'media_url', 'metadata'],
    {
      thumbnail_url: mediaUrlNormalizer,
      media_url: mediaUrlNormalizer,
      metadata: normalizeCatalogMetadataForComparison,
    });
  const changedCreatives = await upsertRows(sb, 'marketing_creatives', creativePartition.changed,
    'organization_id,provider,external_id', 'id,external_id');
  for (const row of changedCreatives) creativeMap.set(row.external_id, row.id);
  applyMetric(telemetry.records.creatives, creativeRows.length,
    creativePartition.changed.length, creativePartition.unchanged);

  const adRows = ads.rows.map((ad: any) => ({
    organization_id: organizationId, provider: 'meta', external_id: ad.id,
    campaign_id: campaignMap.get(ad.campaign_id) ?? null, campaign_external_id: ad.campaign_id ?? null,
    adset_id: adsetMap.get(ad.adset_id) ?? null, adset_external_id: ad.adset_id ?? null,
    creative_id: creativeMap.get(ad?.creative?.id) ?? null, creative_external_id: ad?.creative?.id ?? null,
    name: ad.name ?? null, status: ad.status ?? null,
    preview_url: ad.preview_shareable_link ?? null, metadata: ad, synced_at: syncedAt,
  }));
  const existingAds = await fetchExistingByExternalIds(sb, 'marketing_ads',
    'id,external_id,campaign_id,campaign_external_id,adset_id,adset_external_id,creative_id,creative_external_id,name,status,preview_url,metadata',
    organizationId, adRows.map((row) => row.external_id));
  const existingAdByExternalId = new Map(existingAds.map((row: any) => [row.external_id, row]));
  for (const row of adRows) {
    const current = existingAdByExternalId.get(row.external_id);
    row.campaign_id = preserveResolvedRelationId(
      row.campaign_id, row.campaign_external_id, current?.campaign_id, current?.campaign_external_id,
    );
    row.adset_id = preserveResolvedRelationId(
      row.adset_id, row.adset_external_id, current?.adset_id, current?.adset_external_id,
    );
    row.creative_id = preserveResolvedRelationId(
      row.creative_id, row.creative_external_id, current?.creative_id, current?.creative_external_id,
    );
    row.metadata = preserveMetadataKeys(
      row.metadata,
      current?.metadata,
      ['vendus_link'],
    );
  }
  const adPartition = partitionChangedRows(adRows,
    existingAdByExternalId, (row) => String(row.external_id),
    ['external_id', 'campaign_id', 'campaign_external_id', 'adset_id', 'adset_external_id',
      'creative_id', 'creative_external_id', 'name', 'status']);
  await upsertRows(sb, 'marketing_ads', adPartition.changed, 'organization_id,provider,external_id');
  applyMetric(telemetry.records.ads, adRows.length, adPartition.changed.length, adPartition.unchanged);
  await heartbeat();
}

async function syncInsights(
  sb: any, credential: any, token: string, accountPath: string, plan: SyncWindowPlan,
  telemetry: SyncTelemetry, syncedAt: string, heartbeat: () => Promise<void>,
) {
  const fetchStarted = Date.now();
  const response = await graphList(`${accountPath}/insights`, token, {
    level: 'ad',
    fields: 'ad_id,adset_id,campaign_id,spend,impressions,clicks,ctr,cpc,cpm,reach,frequency,actions,action_values,date_start,date_stop',
    time_increment: '1', use_unified_attribution_setting: 'true', action_report_time: 'conversion',
    limit: '500', time_range: JSON.stringify({ since: plan.since, until: plan.until }),
  }, 60);
  telemetry.pages.insights = response.pages;
  telemetry.duration_ms.insights_fetch = Date.now() - fetchStarted;
  await heartbeat();

  const organizationId = credential.organization_id;
  const discoveredActions = new Set<string>();
  const insightByKey = new Map<string, any>();
  const conversionByKey = new Map<string, any>();
  for (const row of response.rows) {
    if (!row?.ad_id || !row?.date_start) continue;
    const actions = Array.isArray(row.actions) ? row.actions : [];
    const actionValues = Array.isArray(row.action_values) ? row.action_values : [];
    const purchases = Number(actions.find((action: any) => action.action_type === 'purchase')?.value ?? 0);
    const revenue = Number(actionValues.find((action: any) => action.action_type === 'purchase')?.value
      ?? actions.find((action: any) => action.action_type === 'purchase_value')?.value ?? 0);
    const ctwa = Number(actions.find((action: any) =>
      action.action_type === 'onsite_conversion.messaging_conversation_started_7d')?.value ?? 0);
    const insight = {
      organization_id: organizationId, provider: 'meta', entity_type: 'ad',
      entity_external_id: row.ad_id, date: row.date_start,
      spend: roundNumberToScale(row.spend ?? 0, 2), impressions: Number(row.impressions ?? 0),
      clicks: Number(row.clicks ?? 0), ctr: row.ctr ? roundNumberToScale(row.ctr, 4) : null,
      cpc: row.cpc ? roundNumberToScale(row.cpc, 4) : null,
      cpm: row.cpm ? roundNumberToScale(row.cpm, 4) : null,
      reach: row.reach ? Number(row.reach) : null,
      frequency: row.frequency ? roundNumberToScale(row.frequency, 4) : null,
      ctwa_clicks: ctwa, purchases, revenue: roundNumberToScale(revenue, 2),
      raw: row, synced_at: syncedAt,
    };
    insightByKey.set(`${row.ad_id}|${row.date_start}`, insight);

    const perAction: Record<string, { count: number; value: number }> = {};
    for (const action of actions) {
      if (!action?.action_type || !isTrackableAction(action.action_type)) continue;
      const bucket = (perAction[action.action_type] ||= { count: 0, value: 0 });
      bucket.count += Number(action.value ?? 0);
      discoveredActions.add(action.action_type);
    }
    for (const actionValue of actionValues) {
      if (!actionValue?.action_type || !isTrackableAction(actionValue.action_type)) continue;
      const bucket = (perAction[actionValue.action_type] ||= { count: 0, value: 0 });
      bucket.value += Number(actionValue.value ?? 0);
      discoveredActions.add(actionValue.action_type);
    }
    for (const [actionType, value] of Object.entries(perAction)) {
      const conversion = {
        organization_id: organizationId, provider: 'meta', date: row.date_start,
        entity_type: 'ad', entity_external_id: row.ad_id, action_type: actionType,
        count: value.count, value: value.value, synced_at: syncedAt,
      };
      conversionByKey.set(`${row.ad_id}|${row.date_start}|${actionType}`, conversion);
    }
  }

  const writeStarted = Date.now();
  const existingInsights = await fetchPagedDateRange(sb, 'marketing_insights_daily',
    'id,entity_type,entity_external_id,date,spend,impressions,clicks,ctr,cpc,cpm,reach,frequency,ctwa_clicks,purchases,revenue',
    organizationId, plan.since, plan.until);
  const insightRows = [...insightByKey.values()];
  const insightPartition = partitionChangedRows(insightRows,
    new Map(existingInsights.map((row: any) => [`${row.entity_external_id}|${row.date}`, row])),
    (row) => `${row.entity_external_id}|${row.date}`,
    ['entity_type', 'entity_external_id', 'date', 'spend', 'impressions', 'clicks', 'ctr',
      'cpc', 'cpm', 'reach', 'frequency', 'ctwa_clicks', 'purchases', 'revenue'],
    {
      spend: (value) => roundNumberToScale(value, 2),
      ctr: (value) => roundNumberToScale(value, 4),
      cpc: (value) => roundNumberToScale(value, 4),
      cpm: (value) => roundNumberToScale(value, 4),
      frequency: (value) => roundNumberToScale(value, 4),
      revenue: (value) => roundNumberToScale(value, 2),
    });
  await upsertRows(sb, 'marketing_insights_daily', insightPartition.changed,
    'organization_id,provider,entity_type,entity_external_id,date');
  applyMetric(telemetry.records.insights, insightRows.length,
    insightPartition.changed.length, insightPartition.unchanged);

  const existingConversions = await fetchPagedDateRange(sb, 'marketing_conversion_metrics_daily',
    'id,entity_type,entity_external_id,date,action_type,count,value',
    organizationId, plan.since, plan.until);
  const processedInsightKeys = new Set(insightByKey.keys());
  for (const current of existingConversions) {
    const insightKey = `${current.entity_external_id}|${current.date}`;
    const conversionKey = `${insightKey}|${current.action_type}`;
    if (processedInsightKeys.has(insightKey) && !conversionByKey.has(conversionKey)
      && (Number(current.count) !== 0 || Number(current.value) !== 0)) {
      conversionByKey.set(conversionKey, {
        organization_id: organizationId, provider: 'meta', date: current.date,
        entity_type: current.entity_type, entity_external_id: current.entity_external_id,
        action_type: current.action_type, count: 0, value: 0, synced_at: syncedAt,
      });
      telemetry.zeroed_conversions++;
    }
  }
  const conversionRows = [...conversionByKey.values()];
  const conversionPartition = partitionChangedRows(conversionRows,
    new Map(existingConversions.map((row: any) => [
      `${row.entity_external_id}|${row.date}|${row.action_type}`, row,
    ])),
    (row) => `${row.entity_external_id}|${row.date}|${row.action_type}`,
    ['entity_type', 'entity_external_id', 'date', 'action_type', 'count', 'value']);
  await upsertRows(sb, 'marketing_conversion_metrics_daily', conversionPartition.changed,
    'organization_id,provider,date,entity_type,entity_external_id,action_type');
  applyMetric(telemetry.records.conversions, conversionRows.length,
    conversionPartition.changed.length, conversionPartition.unchanged);

  const standardRows = [...discoveredActions]
    .filter((actionType) => !actionType.startsWith('offsite_conversion.custom.'))
    .map((actionType) => ({
      organization_id: organizationId, provider: 'meta', external_id: actionType,
      kind: 'standard', name: labelForActionType(actionType),
      category: actionType.split('.')[0], is_active: true, synced_at: syncedAt,
    }));
  const existingDefinitions = await fetchExistingByExternalIds(sb, 'marketing_conversion_definitions',
    'id,external_id,kind,name,category,is_active', organizationId,
    standardRows.map((row) => row.external_id));
  const definitionPartition = partitionChangedRows(standardRows,
    new Map(existingDefinitions.map((row: any) => [row.external_id, row])),
    (row) => String(row.external_id), ['external_id', 'kind', 'name', 'category', 'is_active']);
  await upsertRows(sb, 'marketing_conversion_definitions', definitionPartition.changed,
    'organization_id,provider,external_id');
  applyMetric(telemetry.records.conversion_definitions, standardRows.length,
    definitionPartition.changed.length, definitionPartition.unchanged);
  telemetry.duration_ms.insights_write = Date.now() - writeStarted;
  await heartbeat();
}

async function ensurePrimaryConversion(sb: any, organizationId: string) {
  const { data: definitions, error: definitionsError } = await sb
    .from('marketing_conversion_definitions')
    .select('id,external_id,name,kind,category,pixel_id,is_primary')
    .eq('organization_id', organizationId).eq('provider', 'meta').eq('is_active', true);
  if (definitionsError) throw new Error('db_read_failed:marketing_conversion_definitions');
  const currentPrimary = (definitions ?? []).find((definition: any) => definition.is_primary);
  let chosen = currentPrimary ?? null;
  if (currentPrimary) {
    const normalizeName = (name: string) => name.normalize('NFD')
      .replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const sameGoal = (definitions ?? []).filter((definition: any) =>
      normalizeName(definition.name) === normalizeName(currentPrimary.name));
    if (sameGoal.length > 1) {
      const since30d = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
      const { data: recentMetrics, error: metricsError } = await sb
        .from('marketing_conversion_metrics_daily').select('action_type,count')
        .eq('organization_id', organizationId).eq('provider', 'meta').gte('date', since30d)
        .limit(20_000);
      if (metricsError) throw new Error('db_read_failed:marketing_conversion_metrics_daily');
      const totals: Record<string, number> = {};
      for (const metric of recentMetrics ?? []) {
        totals[metric.action_type] = (totals[metric.action_type] ?? 0) + Number(metric.count ?? 0);
      }
      chosen = [...sameGoal].sort((left: any, right: any) => {
        const score = (definition: any) => (definition.kind === 'custom' ? 10_000 : 0)
          + ((definition.category ?? '').toUpperCase() === 'LEAD' ? 100_000 : 0)
          + (definition.pixel_id ? 1_000 : 0)
          + Math.min(totals[definition.external_id] ?? 0, 999);
        return score(right) - score(left);
      })[0];
    }
  } else {
    const preferred = ['purchase', 'lead', 'onsite_conversion.messaging_conversation_started_7d', 'complete_registration'];
    chosen = (definitions ?? []).find((definition: any) => preferred.includes(definition.external_id))
      ?? definitions?.[0] ?? null;
  }
  if (chosen && (!currentPrimary || chosen.id !== currentPrimary.id)) {
    const { error: resetError } = await sb.from('marketing_conversion_definitions')
      .update({ is_primary: false }).eq('organization_id', organizationId)
      .eq('provider', 'meta').eq('is_primary', true);
    if (resetError) throw new Error('db_write_failed:marketing_conversion_definitions');
    const { error: chooseError } = await sb.from('marketing_conversion_definitions')
      .update({ is_primary: true }).eq('id', chosen.id);
    if (chooseError) throw new Error('db_write_failed:marketing_conversion_definitions');
  }
}

async function resolvePendingAttributions(sb: any, organizationId: string): Promise<number> {
  const { data: leads, error: leadsError } = await sb.from('leads').select('id')
    .eq('organization_id', organizationId).or('ctwa_clid.not.is.null,fbclid.not.is.null').limit(500);
  if (leadsError) return 0;
  const leadIds = (leads ?? []).map((lead: any) => lead.id);
  if (!leadIds.length) return 0;
  const alreadyResolved = new Set<string>();
  for (const ids of chunksOf(leadIds, READ_CHUNK_SIZE)) {
    const { data, error } = await sb.from('journey_events').select('lead_id')
      .eq('organization_id', organizationId).eq('event_type', 'campaign_identified').in('lead_id', ids);
    if (error) return 0;
    for (const event of data ?? []) if (event.lead_id) alreadyResolved.add(event.lead_id);
  }
  let resolved = 0;
  for (const leadId of leadIds) {
    if (alreadyResolved.has(leadId)) continue;
    const { data, error } = await sb.rpc('resolve_click_attribution', { p_lead_id: leadId });
    if (!error && data) resolved++;
  }
  return resolved;
}

async function syncMetaForCredential(
  sb: any,
  credential: LockedCredential,
  plan: SyncWindowPlan,
): Promise<SyncTelemetry> {
  const startedAt = Date.now();
  const telemetry = createTelemetry(plan);
  const token = await decryptSecret(credential.access_token_encrypted).catch(() => null);
  if (!token) throw new Error('credential_decryption_failed');
  if (!credential.ad_account_id) throw new Error('missing_ad_account_id');

  const accountPath = `/${String(credential.ad_account_id).startsWith('act_')
    ? credential.ad_account_id
    : `act_${credential.ad_account_id}`}`;
  const syncedAt = new Date().toISOString();
  const heartbeat = () => renewLock(sb, credential.id, credential.lock_token);

  const catalogStartedAt = Date.now();
  await syncCatalog(sb, credential, token, accountPath, telemetry, syncedAt, heartbeat);
  telemetry.duration_ms.catalog = Date.now() - catalogStartedAt;
  await syncInsights(sb, credential, token, accountPath, plan, telemetry, syncedAt, heartbeat);
  await ensurePrimaryConversion(sb, credential.organization_id);
  telemetry.attributions_resolved = await resolvePendingAttributions(sb, credential.organization_id);
  telemetry.duration_ms.total = Date.now() - startedAt;
  return telemetry;
}

async function runSync(
  sb: any,
  credentials: LockedCredential[],
  request: { since?: string; until?: string; fullBackfill: boolean },
) {
  for (const credential of credentials) {
    const plan = deriveSyncWindow({
      now: new Date(),
      lastSuccessfulAt: credential.last_sync_at,
      lastSyncStatus: credential.last_sync_status_before_lock,
      requestedSince: request.since,
      requestedUntil: request.until,
      fullBackfill: request.fullBackfill,
      overlapDays: DEFAULT_OVERLAP_DAYS,
    });

    try {
      const telemetry = await syncMetaForCredential(sb, credential, plan);
      const completion: Record<string, unknown> = {
        last_sync_status: 'ok',
        last_sync_error: null,
      };
      if (plan.advanceWatermark) completion.last_sync_at = new Date().toISOString();
      const { data: released, error: releaseError } = await sb.from('org_marketing_credentials')
        .update(completion)
        .eq('id', credential.id)
        .eq('last_sync_error', credential.lock_token)
        .select('id')
        .maybeSingle();
      if (releaseError || !released) throw new Error('sync_lock_lost');
      console.log('[marketing-sync] completed', JSON.stringify(telemetry));
    } catch (error) {
      const errorCode = safeSyncError(error);
      await sb.from('org_marketing_credentials')
        .update({ last_sync_status: 'error', last_sync_error: errorCode })
        .eq('id', credential.id)
        .eq('last_sync_error', credential.lock_token);
      console.warn('[marketing-sync] failed', JSON.stringify({ error_code: errorCode, mode: plan.mode }));
    }
  }
}

async function authorizeManualRequest(req: Request, sb: any, organizationId: string): Promise<boolean> {
  const authHeader = req.headers.get('Authorization');
  if (!authHeader?.startsWith('Bearer ')) return false;
  const userClient = createClient(
    Deno.env.get('SUPABASE_URL')!,
    Deno.env.get('SUPABASE_ANON_KEY')!,
    { global: { headers: { Authorization: authHeader } } },
  );
  const { data: claims, error: claimsError } = await userClient.auth
    .getClaims(authHeader.replace('Bearer ', ''));
  const userId = claims?.claims?.sub as string | undefined;
  if (claimsError || !userId) return false;

  const [{ data: isSuper }, { data: membership }] = await Promise.all([
    sb.rpc('is_super_admin', { _user_id: userId }),
    sb.from('user_organizations').select('role')
      .eq('user_id', userId).eq('organization_id', organizationId).maybeSingle(),
  ]);
  return Boolean(isSuper || membership?.role === 'admin' || membership?.role === 'owner');
}

function validDate(value: unknown): value is string {
  return typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value)
    && !Number.isNaN(new Date(`${value}T00:00:00.000Z`).getTime());
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: corsHeaders });
  if (req.method !== 'POST') return json({ error: 'method_not_allowed' }, 405);

  const body = await req.json().catch(() => ({}));
  const manualRequest = Object.keys(body ?? {}).length > 0;
  const organizationId = typeof body?.organization_id === 'string' ? body.organization_id.trim() : '';
  const credentialId = typeof body?.credential_id === 'string' ? body.credential_id.trim() : '';
  const provider = typeof body?.provider === 'string' ? body.provider : 'meta';
  const since = body?.since;
  const until = body?.until;
  const fullBackfill = body?.full_backfill === true;

  if (provider !== 'meta') return json({ error: 'unsupported_provider' }, 400);
  if ((since !== undefined && !validDate(since)) || (until !== undefined && !validDate(until))) {
    return json({ error: 'invalid_sync_date' }, 400);
  }
  if ((since === undefined) !== (until === undefined)) return json({ error: 'complete_window_required' }, 400);
  if (since && until) {
    if (since > until) return json({ error: 'invalid_sync_window' }, 400);
    const windowDays = Math.floor((new Date(`${until}T00:00:00.000Z`).getTime()
      - new Date(`${since}T00:00:00.000Z`).getTime()) / 86_400_000) + 1;
    if (windowDays > 90 || until > new Date().toISOString().slice(0, 10)) {
      return json({ error: 'sync_window_out_of_range' }, 400);
    }
  }
  if (fullBackfill && (since || until)) return json({ error: 'ambiguous_sync_window' }, 400);

  const sb = supa();
  if (manualRequest) {
    if (!organizationId) return json({ error: 'organization_required' }, 400);
    if (!(await authorizeManualRequest(req, sb, organizationId))) return json({ error: 'forbidden' }, 403);
  } else {
    if (!(await authorizePlatformWorker(sb, req))) {
      return json({ error: 'unauthorized' }, 401);
    }
  }

  let query = sb.from('org_marketing_credentials')
    .select('id,organization_id,provider,ad_account_id,access_token_encrypted,last_sync_at,last_sync_status,updated_at')
    .eq('provider', 'meta').eq('is_active', true);
  if (organizationId) query = query.eq('organization_id', organizationId);
  if (credentialId) query = query.eq('id', credentialId);
  const { data: credentials, error: credentialsError } = await query;
  if (credentialsError) return json({ error: 'credentials_read_failed' }, 500);
  if (manualRequest && !(credentials ?? []).length) return json({ error: 'credential_not_found' }, 404);

  const staleBefore = new Date(Date.now() - LOCK_TTL_MS).toISOString();
  const runnable: LockedCredential[] = [];
  let lockFailures = 0;
  for (const credential of credentials ?? []) {
    const lockToken = crypto.randomUUID();
    const { data: claimed, error: claimError } = await sb.from('org_marketing_credentials')
      .update({ last_sync_status: 'running', last_sync_error: lockToken })
      .eq('id', credential.id)
      .or(`last_sync_status.is.null,last_sync_status.neq.running,updated_at.lt.${staleBefore}`)
      .select('id')
      .maybeSingle();
    if (claimError) {
      lockFailures++;
      continue;
    }
    if (claimed) {
      runnable.push({
        ...credential,
        lock_token: lockToken,
        last_sync_status_before_lock: credential.last_sync_status,
      });
    }
  }

  if (runnable.length) {
    const task = runSync(sb, runnable, { since, until, fullBackfill });
    if (typeof EdgeRuntime !== 'undefined' && typeof EdgeRuntime.waitUntil === 'function') {
      EdgeRuntime.waitUntil(task);
    } else {
      await task;
    }
  } else if (lockFailures) {
    return json({ error: 'sync_lock_failed' }, 500);
  }

  const alreadyRunningCount = Math.max(
    0,
    (credentials?.length ?? 0) - runnable.length - lockFailures,
  );
  return json({
    ok: true,
    queued: runnable.length > 0,
    queued_count: runnable.length,
    already_running: alreadyRunningCount > 0,
    already_running_count: alreadyRunningCount,
    lock_failures: lockFailures,
    credentials: credentials?.length ?? 0,
    orgs: runnable.length,
    window: { since: since ?? null, until: until ?? null },
    requested_mode: since ? 'custom' : fullBackfill ? 'full_backfill' : 'automatic',
  }, 202);
});
