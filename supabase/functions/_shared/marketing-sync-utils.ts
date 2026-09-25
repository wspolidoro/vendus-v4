export type SyncMode = 'bootstrap' | 'incremental' | 'full_backfill' | 'custom';

export type SyncWindowPlan = {
  since: string;
  until: string;
  mode: SyncMode;
  advanceWatermark: boolean;
  overlapDays: number;
};

type WindowInput = {
  now: Date;
  lastSuccessfulAt?: string | null;
  lastSyncStatus?: string | null;
  requestedSince?: string;
  requestedUntil?: string;
  fullBackfill?: boolean;
  overlapDays?: number;
};

export type ComparableNormalizer = (
  value: unknown,
  row: Record<string, unknown>,
) => unknown;

export type ComparableNormalizers = Partial<Record<string, ComparableNormalizer>>;

const DAY_MS = 86_400_000;

function ymd(date: Date): string {
  return date.toISOString().slice(0, 10);
}

function addUtcDays(value: string, days: number): string {
  const date = new Date(`${value}T00:00:00.000Z`);
  if (Number.isNaN(date.getTime())) throw new Error('invalid_sync_date');
  date.setUTCDate(date.getUTCDate() + days);
  return ymd(date);
}

export function deriveSyncWindow(input: WindowInput): SyncWindowPlan {
  const overlapDays = Math.min(30, Math.max(1, Math.trunc(input.overlapDays ?? 7)));
  const today = ymd(input.now);

  if (input.requestedSince || input.requestedUntil) {
    if (!input.requestedSince || !input.requestedUntil) throw new Error('complete_window_required');
    if (input.requestedSince > input.requestedUntil) throw new Error('invalid_sync_window');
    return {
      since: input.requestedSince,
      until: input.requestedUntil,
      mode: 'custom',
      advanceWatermark: false,
      overlapDays,
    };
  }

  if (input.fullBackfill) {
    return {
      since: ymd(new Date(input.now.getTime() - 89 * DAY_MS)),
      until: today,
      mode: 'full_backfill',
      advanceWatermark: true,
      overlapDays,
    };
  }

  if (input.lastSuccessfulAt && input.lastSyncStatus === 'ok') {
    const cursor = input.lastSuccessfulAt.slice(0, 10);
    return {
      since: addUtcDays(cursor, -overlapDays),
      until: today,
      mode: 'incremental',
      advanceWatermark: true,
      overlapDays,
    };
  }

  return {
    since: ymd(new Date(input.now.getTime() - 89 * DAY_MS)),
    until: today,
    mode: 'bootstrap',
    advanceWatermark: true,
    overlapDays,
  };
}

function canonicalize(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value && typeof value === 'object') {
    return Object.fromEntries(
      Object.entries(value as Record<string, unknown>)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([key, entry]) => [key, canonicalize(entry)]),
    );
  }
  if (typeof value === 'number' && Object.is(value, -0)) return 0;
  return value ?? null;
}

export function normalizeInstantForComparison(value: unknown): unknown {
  if (typeof value !== 'string' || !value.trim()) return value ?? null;
  const timestamp = Date.parse(value);
  return Number.isNaN(timestamp) ? value : new Date(timestamp).toISOString();
}

export function roundNumberToScale(value: unknown, scale: number): number | null {
  if (value == null || value === '') return null;
  const number = Number(value);
  if (!Number.isFinite(number)) return null;
  const factor = 10 ** scale;
  return Math.round((number + Number.EPSILON) * factor) / factor;
}

function urlWithoutEphemeralParts(value: string): string {
  try {
    const url = new URL(value);
    return `${url.origin}${url.pathname}`;
  } catch {
    return value;
  }
}

function signedUrlExpiryMs(value: string): number | null {
  try {
    const url = new URL(value);
    for (const key of ['oe', '_nc_oe', 'expires', 'exp']) {
      const raw = url.searchParams.get(key);
      if (!raw) continue;
      const seconds = key === 'oe' || key === '_nc_oe'
        ? Number.parseInt(raw, 16)
        : Number(raw);
      if (Number.isFinite(seconds) && seconds > 0) return seconds * 1_000;
    }
  } catch {
    // A URL inválida permanece comparável pelo valor original.
  }
  return null;
}

export function normalizeSignedUrlForComparison(
  value: unknown,
  row: Record<string, unknown>,
  nowMs: number,
  refreshAheadMs = DAY_MS,
): unknown {
  if (typeof value !== 'string' || !value.includes('?')) return value ?? null;
  const expiryMs = signedUrlExpiryMs(value);
  const syncedAtMs = typeof row.synced_at === 'string' ? Date.parse(row.synced_at) : Number.NaN;
  const expiresSoon = expiryMs != null && expiryMs <= nowMs + refreshAheadMs;
  const fallbackRefreshDue = expiryMs == null
    && Number.isFinite(syncedAtMs)
    && syncedAtMs <= nowMs - refreshAheadMs;
  return expiresSoon || fallbackRefreshDue ? value : urlWithoutEphemeralParts(value);
}

export function normalizeCatalogMetadataForComparison(value: unknown): unknown {
  const visit = (entry: unknown, key?: string): unknown => {
    if (Array.isArray(entry)) return entry.map((item) => visit(item));
    if (entry && typeof entry === 'object') {
      return Object.fromEntries(
        Object.entries(entry as Record<string, unknown>)
          .map(([childKey, child]) => [childKey, visit(child, childKey)]),
      );
    }
    if ((key === 'thumbnail_url' || key === 'image_url') && typeof entry === 'string') {
      return urlWithoutEphemeralParts(entry);
    }
    return entry ?? null;
  };
  return visit(value);
}

export function preserveMetadataKeys(
  incoming: unknown,
  current: unknown,
  keys: readonly string[],
): Record<string, unknown> {
  const next = incoming && typeof incoming === 'object' && !Array.isArray(incoming)
    ? { ...(incoming as Record<string, unknown>) }
    : {};
  if (!current || typeof current !== 'object' || Array.isArray(current)) return next;
  for (const key of keys) {
    const value = (current as Record<string, unknown>)[key];
    if (next[key] === undefined && value !== undefined) next[key] = value;
  }
  return next;
}

export function preserveResolvedRelationId(
  incomingId: unknown,
  incomingExternalId: unknown,
  currentId: unknown,
  currentExternalId: unknown,
): unknown {
  if (incomingId != null) return incomingId;
  if (incomingExternalId != null && incomingExternalId === currentExternalId) return currentId ?? null;
  return null;
}

export function comparableEqual(
  current: Record<string, unknown> | undefined,
  incoming: Record<string, unknown>,
  fields: readonly string[],
  normalizers: ComparableNormalizers = {},
): boolean {
  if (!current) return false;
  for (const field of fields) {
    const normalize = normalizers[field];
    const left = JSON.stringify(canonicalize(normalize ? normalize(current[field], current) : current[field]));
    const right = JSON.stringify(canonicalize(normalize ? normalize(incoming[field], incoming) : incoming[field]));
    if (left !== right) return false;
  }
  return true;
}

export function partitionChangedRows<T extends Record<string, unknown>>(
  incoming: T[],
  existing: Map<string, any>,
  keyOf: (row: T) => string,
  fields: readonly string[],
  normalizers: ComparableNormalizers = {},
): { changed: T[]; unchanged: number } {
  const changed: T[] = [];
  let unchanged = 0;
  for (const row of incoming) {
    if (comparableEqual(existing.get(keyOf(row)), row, fields, normalizers)) unchanged++;
    else changed.push(row);
  }
  return { changed, unchanged };
}

export function chunksOf<T>(rows: T[], size = 200): T[][] {
  if (!Number.isInteger(size) || size < 1) throw new Error('invalid_chunk_size');
  const chunks: T[][] = [];
  for (let index = 0; index < rows.length; index += size) {
    chunks.push(rows.slice(index, index + size));
  }
  return chunks;
}

export function safeSyncError(error: unknown): string {
  const raw = error instanceof Error ? error.message : String(error ?? 'unknown_error');
  const code = raw.match(/^[a-z0-9_:-]+$/i)?.[0];
  return (code ?? 'sync_failed').slice(0, 120);
}
