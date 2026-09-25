export const IMPORTABLE_LEAD_FIELDS = [
  'name',
  'email',
  'phone',
  'company',
  'position',
  'lead_origin',
  'lead_channel',
  'temperature',
  'deal_value',
  'notes',
  'product_id',
  'squad_id',
  'assigned_to',
] as const;

export const LEAD_IMPORT_TEMPLATE_HEADERS = [
  'nome',
  'email',
  'telefone',
  'empresa',
  'cargo',
  'origem',
  'canal',
  'temperatura',
  'valor',
  'notas',
  'etiquetas',
] as const;

export const LEAD_IMPORT_TEMPLATE_SAMPLE = [
  'João Silva',
  'joao@email.com',
  '11999999999',
  'Acme',
  'Diretor',
  'site',
  'whatsapp',
  'warm',
  '1500',
  'Lead vindo do form',
  'Interessado|Evento',
] as const;

export type ImportableLeadField = (typeof IMPORTABLE_LEAD_FIELDS)[number];

export type ImportedLeadRow = Partial<Record<ImportableLeadField, string | number>> & {
  tag_names?: string[];
};

export type ExistingLeadSnapshot = {
  id: string;
} & Partial<Record<ImportableLeadField, string | number | null>>;

export function guessLeadImportField(header: string): string {
  const normalized = header.toLowerCase().trim();
  if (/(^|\b)(nome|name)\b/.test(normalized)) return 'name';
  if (/e-?mail/.test(normalized)) return 'email';
  if (/(telefone|phone|whatsapp|celular)/.test(normalized)) return 'phone';
  if (/(empresa|company)/.test(normalized)) return 'company';
  if (/(cargo|position|funcao)/.test(normalized)) return 'position';
  if (/origem/.test(normalized)) return 'lead_origin';
  if (/canal|channel/.test(normalized)) return 'lead_channel';
  if (/temperatura|temperature/.test(normalized)) return 'temperature';
  if (/valor|price|deal/.test(normalized)) return 'deal_value';
  if (/notas?|obs/.test(normalized)) return 'notes';
  if (/etiquetas?|tags?|r[oó]tulos?/.test(normalized)) return 'tag_names';
  return '__skip';
}

export function cleanPhoneDigits(value: unknown): string {
  return String(value ?? '').replace(/\D/g, '');
}
// Mirrors public.normalize_phone_br(), which drives leads_org_phone_unique.
export function normalizePhoneBr(value: unknown): string | null {
  let digits = cleanPhoneDigits(value).replace(/^0+/, '');
  if (digits.length < 8) return null;

  if (digits.startsWith('55') && (digits.length === 12 || digits.length === 13)) {
    digits = digits.slice(2);
  }

  if (digits.length === 10) {
    const subscriber = digits.slice(2);
    if (/^[6-9]/.test(subscriber)) {
      digits = `${digits.slice(0, 2)}9${subscriber}`;
    }
  }

  if (digits.length === 10 || digits.length === 11) {
    digits = `55${digits}`;
  }

  return digits;
}

export function normalizeTagName(value: unknown): string {
  return String(value ?? '')
    .normalize('NFKC')
    .trim()
    .replace(/\s+/g, ' ')
    .toLocaleLowerCase('pt-BR');
}

export function parseTagNames(value: unknown): string[] {
  const seen = new Set<string>();
  const names: string[] = [];

  for (const part of String(value ?? '').split(/[|;\n]+/)) {
    const name = part.trim().replace(/\s+/g, ' ');
    const key = normalizeTagName(name);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    names.push(name);
  }

  return names;
}

function hasImportedValue(value: unknown): boolean {
  return value !== undefined && value !== null && !(typeof value === 'string' && value.trim() === '');
}

function mergeTagNames(current: string[] = [], incoming: string[] = []): string[] {
  const byKey = new Map<string, string>();
  for (const name of [...current, ...incoming]) {
    const key = normalizeTagName(name);
    if (key) byKey.set(key, name);
  }
  return Array.from(byKey.values());
}

/**
 * Collapses duplicate phones inside the same file before any write. Later
 * non-empty values win, while tag names are accumulated idempotently.
 */
export function coalesceImportedRows(rows: ImportedLeadRow[]): ImportedLeadRow[] {
  const result: ImportedLeadRow[] = [];
  const indexByPhone = new Map<string, number>();

  for (const row of rows) {
    const phone = normalizePhoneBr(row.phone);
    if (!phone) {
      result.push({ ...row, tag_names: mergeTagNames([], row.tag_names) });
      continue;
    }

    const existingIndex = indexByPhone.get(phone);
    if (existingIndex === undefined) {
      indexByPhone.set(phone, result.length);
      result.push({ ...row, tag_names: mergeTagNames([], row.tag_names) });
      continue;
    }

    const merged = { ...result[existingIndex] };
    for (const field of IMPORTABLE_LEAD_FIELDS) {
      if (hasImportedValue(row[field])) merged[field] = row[field] as never;
    }
    merged.tag_names = mergeTagNames(merged.tag_names, row.tag_names);
    result[existingIndex] = merged;
  }

  return result;
}

/** Returns only imported, non-empty fields that actually differ. */
export function buildLeadUpdate(
  imported: ImportedLeadRow,
  existing: ExistingLeadSnapshot,
): Partial<Record<ImportableLeadField, string | number>> {
  const update: Partial<Record<ImportableLeadField, string | number>> = {};

  for (const field of IMPORTABLE_LEAD_FIELDS) {
    const value = imported[field];
    if (!hasImportedValue(value)) continue;
    if (existing[field] === value) continue;
    update[field] = value as never;
  }

  return update;
}
