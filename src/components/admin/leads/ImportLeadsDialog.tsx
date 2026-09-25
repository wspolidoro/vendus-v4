import { useState, useRef, useMemo } from 'react';
import * as XLSX from 'xlsx';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Upload, Download, Loader2, CheckCircle2, AlertTriangle, FileSpreadsheet, FileText } from 'lucide-react';
import { parseCsv } from '@/lib/leadsExport';
import {
  buildLeadUpdate,
  cleanPhoneDigits,
  coalesceImportedRows,
  guessLeadImportField,
  LEAD_IMPORT_TEMPLATE_HEADERS,
  LEAD_IMPORT_TEMPLATE_SAMPLE,
  normalizePhoneBr,
  normalizeTagName,
  parseTagNames,
  type ExistingLeadSnapshot,
  type ImportedLeadRow,
} from '@/lib/leadsImport';
import { supabase } from '@/integrations/supabase/client';
import type { TablesInsert, TablesUpdate } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';
import { useQueryClient } from '@tanstack/react-query';

interface Props {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  products: { id: string; name: string }[];
  squads: { id: string; name: string }[];
  teamMembers?: { id: string; full_name: string }[];
  onDone?: () => void;
}

const FIELD_OPTIONS = [
  { value: '__skip', label: '— ignorar —' },
  { value: 'name', label: 'Nome' },
  { value: 'email', label: 'E-mail' },
  { value: 'phone', label: 'Telefone' },
  { value: 'company', label: 'Empresa' },
  { value: 'position', label: 'Cargo' },
  { value: 'lead_origin', label: 'Origem' },
  { value: 'lead_channel', label: 'Canal' },
  { value: 'temperature', label: 'Temperatura (hot/warm/cold)' },
  { value: 'deal_value', label: 'Valor' },
  { value: 'notes', label: 'Notas' },
  { value: 'tag_names', label: 'Etiquetas (separe múltiplas com |)' },
];

type ExistingLead = ExistingLeadSnapshot & { phone_normalized: string | null };

type ImportResult = {
  created: number;
  updated: number;
  unchanged: number;
  tagAssignmentsProcessed: number;
  tagsApplied: number;
  tagsNotFound: number;
  tagColumnMapped: boolean;
  errors: number;
};

async function readFileToRows(file: File): Promise<{ headers: string[]; rows: Record<string, string>[] }> {
  const ext = file.name.split('.').pop()?.toLowerCase() || '';
  if (['xlsx', 'xls', 'ods'].includes(ext)) {
    const buf = await file.arrayBuffer();
    const wb = XLSX.read(buf, { type: 'array' });
    const sheet = wb.Sheets[wb.SheetNames[0]];
    const json = XLSX.utils.sheet_to_json<Record<string, unknown>>(sheet, { defval: '', raw: false });
    if (json.length === 0) return { headers: [], rows: [] };
    const headers = Object.keys(json[0]).map((h) => String(h).trim());
    const rows = json.map((r) => {
      const o: Record<string, string> = {};
      headers.forEach((h) => { o[h] = r[h] == null ? '' : String(r[h]).trim(); });
      return o;
    });
    return { headers, rows };
  }
  // csv / tsv / txt
  const text = await file.text();
  return parseCsv(text);
}

export function ImportLeadsDialog({ open, onOpenChange, products, squads, teamMembers = [], onDone }: Props) {
  const { profile, user } = useAuth();
  const queryClient = useQueryClient();
  const [step, setStep] = useState<'upload' | 'map' | 'verifying' | 'confirm' | 'importing' | 'done'>('upload');
  const [headers, setHeaders] = useState<string[]>([]);
  const [rows, setRows] = useState<Record<string, string>[]>([]);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [productId, setProductId] = useState<string>('__none');
  const [squadId, setSquadId] = useState<string>('__none');
  const [assignedTo, setAssignedTo] = useState<string>('__none');
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<ImportResult | null>(null);
  const [dragActive, setDragActive] = useState(false);
  const [fileName, setFileName] = useState<string>('');
  const [verifyProgress, setVerifyProgress] = useState({ done: 0, total: 0 });
  const [verifyMap, setVerifyMap] = useState<Map<string, { exists: boolean; normalized: string | null }>>(new Map());
  const [verifySkipped, setVerifySkipped] = useState(false);
  const [verifyError, setVerifyError] = useState<string | null>(null);
  const [includeNoPhone, setIncludeNoPhone] = useState(false);
  const [skipVerify, setSkipVerify] = useState(false);
  const [existingLeadsByPhone, setExistingLeadsByPhone] = useState<Map<string, ExistingLead>>(new Map());
  const [leadTagsByName, setLeadTagsByName] = useState<Map<string, { id: string; name: string }>>(new Map());
  const [contextError, setContextError] = useState<string | null>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  const reset = () => {
    setStep('upload'); setHeaders([]); setRows([]); setMapping({});
    setProductId('__none'); setSquadId('__none'); setAssignedTo('__none');
    setProgress(0); setResult(null); setFileName('');
    setVerifyProgress({ done: 0, total: 0 }); setVerifyMap(new Map());
    setVerifySkipped(false); setVerifyError(null); setIncludeNoPhone(false);
    setSkipVerify(false); setExistingLeadsByPhone(new Map()); setLeadTagsByName(new Map());
    setContextError(null);
  };

  const handleFile = async (file: File) => {
    setFileName(file.name);
    try {
      const { headers: h, rows: r } = await readFileToRows(file);
      if (h.length === 0 || r.length === 0) {
        toast.error('Arquivo vazio ou inválido');
        return;
      }
      setHeaders(h);
      setRows(r);
      const m: Record<string, string> = {};
      h.forEach((col) => { m[col] = guessLeadImportField(col); });
      setMapping(m);
      setStep('map');
    } catch (err: unknown) {
      console.error('[import] parse error', err);
      toast.error('Não foi possível ler o arquivo. Verifique o formato.');
    }
  };

  const onDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setDragActive(false);
    const f = e.dataTransfer.files?.[0];
    if (f) handleFile(f);
  };

  const downloadTemplateCsv = () => {
    const csv = LEAD_IMPORT_TEMPLATE_HEADERS.join(',') + '\n' + LEAD_IMPORT_TEMPLATE_SAMPLE.map((v) => `"${v}"`).join(',');
    const blob = new Blob(['\uFEFF' + csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url; a.download = 'modelo-leads.csv'; a.click();
    URL.revokeObjectURL(url);
  };

  const downloadTemplateXlsx = () => {
    const ws = XLSX.utils.aoa_to_sheet([
      [...LEAD_IMPORT_TEMPLATE_HEADERS],
      [...LEAD_IMPORT_TEMPLATE_SAMPLE],
    ]);
    const wb = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(wb, ws, 'Leads');
    XLSX.writeFile(wb, 'modelo-leads.xlsx');
  };

  const validCount = useMemo(() => {
    if (!rows.length) return 0;
    return rows.filter((r) => {
      const hasName = Object.entries(mapping).some(([col, f]) => f === 'name' && r[col]);
      const hasEmail = Object.entries(mapping).some(([col, f]) => f === 'email' && r[col]);
      const hasPhone = Object.entries(mapping).some(([col, f]) => f === 'phone' && r[col]);
      return hasName || hasEmail || hasPhone;
    }).length;
  }, [rows, mapping]);

  const hasTagMapping = useMemo(
    () => Object.values(mapping).includes('tag_names'),
    [mapping],
  );

  // Extrai as linhas mapeadas (aplicando o mapping) — usado tanto na verificação quanto na importação.
  const buildMappedRows = (): ImportedLeadRow[] => {
    const mapped = rows.map((r) => {
      const obj: ImportedLeadRow = {};
      Object.entries(mapping).forEach(([col, field]) => {
        if (field === '__skip') return;
        const v = r[col];
        if (v == null || v === '') return;
        if (field === 'deal_value') obj.deal_value = parseFloat(String(v).replace(/[^\d.,-]/g, '').replace(',', '.')) || 0;
        else if (field === 'temperature') {
          const t = String(v).toLowerCase();
          if (['hot', 'warm', 'cold'].includes(t)) obj.temperature = t;
        }
        else if (field === 'tag_names') obj.tag_names = parseTagNames(v);
        else (obj as Record<string, unknown>)[field] = v;
      });
      return obj;
    }).filter((r) => r.name || r.email || r.phone);
    return coalesceImportedRows(mapped);
  };

  const loadImportContext = async (mapped: ImportedLeadRow[]) => {
    if (!profile?.organization_id) throw new Error('Organização não identificada');

    const phoneKeys = Array.from(new Set(mapped.map((r) => normalizePhoneBr(r.phone)).filter(Boolean))) as string[];
    const leadsMap = new Map<string, ExistingLead>();
    const LOOKUP_CHUNK = 100;

    for (let i = 0; i < phoneKeys.length; i += LOOKUP_CHUNK) {
      const slice = phoneKeys.slice(i, i + LOOKUP_CHUNK);
      const { data, error } = await supabase
        .from('leads')
        .select('id, phone_normalized, name, email, phone, company, position, lead_origin, lead_channel, temperature, deal_value, notes, product_id, squad_id, assigned_to')
        .eq('organization_id', profile.organization_id)
        .in('phone_normalized', slice);
      if (error) throw error;
      for (const lead of data || []) {
        if (lead.phone_normalized) leadsMap.set(lead.phone_normalized, lead as ExistingLead);
      }
    }

    const { data: tags, error: tagsError } = await supabase
      .from('lead_tags')
      .select('id, name')
      .eq('organization_id', profile.organization_id);
    if (tagsError) throw tagsError;

    const tagsMap = new Map<string, { id: string; name: string }>();
    for (const tag of tags || []) tagsMap.set(normalizeTagName(tag.name), tag);

    setExistingLeadsByPhone(leadsMap);
    setLeadTagsByName(tagsMap);
    return { leadsMap, tagsMap };
  };

  const startVerification = async () => {
    if (!profile?.organization_id) return;
    const mapped = buildMappedRows();
    setStep('verifying');
    setVerifyMap(new Map());
    setVerifyError(null);
    setContextError(null);

    try {
      const { leadsMap } = await loadImportContext(mapped);
      const uniquePhones = Array.from(new Set(
        mapped
          .filter((r) => {
            const normalized = normalizePhoneBr(r.phone);
            return normalized && !leadsMap.has(normalized);
          })
          .map((r) => cleanPhoneDigits(r.phone))
          .filter(Boolean),
      ));

      setVerifyProgress({ done: 0, total: uniquePhones.length });

      if (skipVerify) {
        setVerifySkipped(true);
        setStep('confirm');
        return;
      }

      if (uniquePhones.length === 0) {
        setVerifySkipped(false);
        setStep('confirm');
        return;
      }

      const acc = new Map<string, { exists: boolean; normalized: string | null }>();
      const CHUNK = 50;

      for (let i = 0; i < uniquePhones.length; i += CHUNK) {
        const slice = uniquePhones.slice(i, i + CHUNK);
        const { data, error } = await supabase.functions.invoke('whatsapp-check-numbers-batch', {
          body: { organization_id: profile.organization_id, phones: slice },
        });
        if (error) throw error;
        if (data?.ok === false) {
          const msg =
            data?.error === 'no_instance' ? 'Nenhuma conexão WhatsApp encontrada nesta empresa.'
            : data?.error === 'provider_not_configured' ? 'Provedor WhatsApp não configurado.'
            : data?.error === 'provider_unreachable' ? (data?.message || 'Provedor WhatsApp inacessível. Verifique se a instância está online.')
            : (data?.message || 'Não foi possível validar os números.');
          setVerifyError(msg);
          setStep('confirm');
          return;
        }
        for (const r of data?.results || []) {
          const clean = cleanPhoneDigits(r.input);
          if (clean) acc.set(clean, { exists: !!r.exists, normalized: r.normalized || null });
        }
        setVerifyProgress({ done: Math.min(i + slice.length, uniquePhones.length), total: uniquePhones.length });
      }
      setVerifyMap(acc);
      setVerifySkipped(false);
      setStep('confirm');
    } catch (err: unknown) {
      console.error('[import] context/verify error', err);
      setContextError('Não foi possível comparar a planilha com os leads e etiquetas atuais. Nenhuma alteração foi realizada.');
      setStep('confirm');
    }
  };

  // Classifica os leads mapeados após a verificação.
  const classified = useMemo(() => {
    const mapped = buildMappedRows();
    const existing: Array<{ row: ImportedLeadRow; existing: ExistingLead }> = [];
    const valid: ImportedLeadRow[] = [];
    const invalid: ImportedLeadRow[] = [];
    const noPhone: ImportedLeadRow[] = [];
    for (const r of mapped) {
      const normalized = normalizePhoneBr(r.phone);
      const current = normalized ? existingLeadsByPhone.get(normalized) : undefined;
      if (current) {
        existing.push({ row: r, existing: current });
        continue;
      }

      const clean = cleanPhoneDigits(r.phone);
      if (!clean) { noPhone.push(r); continue; }
      const v = verifyMap.get(clean);
      if (verifySkipped || verifyError) {
        // Sem validação disponível — tratar todos como "não verificados"
        invalid.push({ ...r });
        continue;
      }
      if (v?.exists) {
        valid.push({ ...r, phone: v.normalized || clean });
      } else {
        invalid.push(r);
      }
    }
    return { existing, valid, invalid, noPhone };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [verifyMap, verifySkipped, verifyError, rows, mapping, existingLeadsByPhone]);

  const unknownTagNames = useMemo(() => {
    const names = new Map<string, string>();
    for (const row of buildMappedRows()) {
      for (const name of row.tag_names || []) {
        const key = normalizeTagName(name);
        if (key && !leadTagsByName.has(key)) names.set(key, name);
      }
    }
    return Array.from(names.values()).sort((a, b) => a.localeCompare(b, 'pt-BR'));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [rows, mapping, leadTagsByName]);

  const doImport = async (opts: { includeInvalid?: boolean }) => {
    if (!profile?.organization_id || contextError) return;
    setStep('importing');
    setProgress(0);

    const applySelectedDefaults = (row: ImportedLeadRow): ImportedLeadRow => ({
      ...row,
      ...(productId !== '__none' ? { product_id: productId } : {}),
      ...(squadId !== '__none' ? { squad_id: squadId } : {}),
      ...(assignedTo !== '__none' ? { assigned_to: assignedTo } : {}),
    });

    const existingRows = classified.existing.map(({ row, existing }) => ({
      row: applySelectedDefaults(row),
      existing,
    }));
    const newRows = classified.valid.map(applySelectedDefaults);
    if (opts.includeInvalid) newRows.push(...classified.invalid.map(applySelectedDefaults));
    if (includeNoPhone) newRows.push(...classified.noPhone.map(applySelectedDefaults));

    const totalRows = existingRows.length + newRows.length;
    const leadRefs: Array<{ leadId: string; row: ImportedLeadRow }> = [];
    const successfulExistingIds = new Set<string>();
    const fieldUpdatedIds = new Set<string>();
    const tagUpdatedExistingIds = new Set<string>();
    let created = 0;
    let errors = 0;
    let processed = 0;
    const WRITE_CHUNK = 20;

    const updateExisting = async (row: ImportedLeadRow, existing: ExistingLead) => {
      const update = buildLeadUpdate(row, existing);
      if (Object.keys(update).length === 0) {
        return { ok: true as const, leadId: existing.id, changed: false };
      }

      const { error } = await supabase
        .from('leads')
        .update(update as TablesUpdate<'leads'>)
        .eq('id', existing.id)
        .eq('organization_id', profile.organization_id);
      if (error) return { ok: false as const };
      return { ok: true as const, leadId: existing.id, changed: true };
    };

    for (let i = 0; i < existingRows.length; i += WRITE_CHUNK) {
      const slice = existingRows.slice(i, i + WRITE_CHUNK);
      const outcomes = await Promise.all(slice.map(({ row, existing }) => updateExisting(row, existing)));
      outcomes.forEach((outcome, index) => {
        if (!outcome.ok) {
          errors++;
          return;
        }
        const row = slice[index].row;
        successfulExistingIds.add(outcome.leadId);
        if (outcome.changed) fieldUpdatedIds.add(outcome.leadId);
        leadRefs.push({ leadId: outcome.leadId, row });
      });
      processed += slice.length;
      setProgress(Math.round((processed / Math.max(totalRows, 1)) * 85));
    }

    const existingSelect = 'id, phone_normalized, name, email, phone, company, position, lead_origin, lead_channel, temperature, deal_value, notes, product_id, squad_id, assigned_to';

    for (let i = 0; i < newRows.length; i += WRITE_CHUNK) {
      const slice = newRows.slice(i, i + WRITE_CHUNK);
      const outcomes = await Promise.all(slice.map(async (row) => {
        const { tag_names: _tagNames, ...leadValues } = row;
        const payload = {
          ...leadValues,
          name: String(leadValues.name || leadValues.phone || leadValues.email || 'Lead importado'),
          organization_id: profile.organization_id,
        };
        const { data, error } = await supabase.from('leads').insert(payload as TablesInsert<'leads'>).select('id').single();
        if (!error && data) return { ok: true as const, kind: 'created' as const, leadId: data.id, row };

        // A race may create the same phone after the preview. Reconcile it instead of
        // reverting to the old "duplicated" behavior.
        if (error?.code === '23505') {
          const normalized = normalizePhoneBr(row.phone);
          if (normalized) {
            const { data: concurrentLead, error: lookupError } = await supabase
              .from('leads')
              .select(existingSelect)
              .eq('organization_id', profile.organization_id)
              .eq('phone_normalized', normalized)
              .maybeSingle();
            if (!lookupError && concurrentLead) {
              const existing = concurrentLead as ExistingLead;
              const updateOutcome = await updateExisting(row, existing);
              if (updateOutcome.ok) {
                return {
                  ok: true as const,
                  kind: updateOutcome.changed ? 'updated' as const : 'unchanged' as const,
                  leadId: existing.id,
                  row,
                };
              }
            }
          }
        }

        return { ok: false as const };
      }));

      outcomes.forEach((outcome) => {
        if (!outcome.ok) {
          errors++;
          return;
        }
        if (outcome.kind === 'created') {
          created++;
        } else {
          successfulExistingIds.add(outcome.leadId);
          if (outcome.kind === 'updated') fieldUpdatedIds.add(outcome.leadId);
        }
        leadRefs.push({ leadId: outcome.leadId, row: outcome.row });
      });
      processed += slice.length;
      setProgress(Math.round((processed / Math.max(totalRows, 1)) * 85));
    }

    const pairByKey = new Map<string, { lead_id: string; tag_id: string; applied_by: string | null; source: 'manual' }>();
    const selectedUnknownTags = new Set<string>();
    for (const { leadId, row } of leadRefs) {
      for (const name of row.tag_names || []) {
        const key = normalizeTagName(name);
        const tag = leadTagsByName.get(key);
        if (!tag) {
          selectedUnknownTags.add(key);
          continue;
        }
        pairByKey.set(`${leadId}:${tag.id}`, {
          lead_id: leadId,
          tag_id: tag.id,
          applied_by: user?.id ?? null,
          source: 'manual',
        });
      }
    }

    let tagsApplied = 0;
    const tagPairs = Array.from(pairByKey.values());
    const TAG_CHUNK = 100;
    for (let i = 0; i < tagPairs.length; i += TAG_CHUNK) {
      const slice = tagPairs.slice(i, i + TAG_CHUNK);
      const { data, error } = await supabase
        .from('lead_tag_assignments')
        .upsert(slice, { onConflict: 'lead_id,tag_id', ignoreDuplicates: true })
        .select('lead_id, tag_id');
      if (error) {
        errors += slice.length;
      } else {
        tagsApplied += data?.length || 0;
        for (const assignment of data || []) {
          if (successfulExistingIds.has(assignment.lead_id)) tagUpdatedExistingIds.add(assignment.lead_id);
        }
      }
      setProgress(85 + Math.round(((i + slice.length) / Math.max(tagPairs.length, 1)) * 15));
    }

    const updatedIds = new Set([...fieldUpdatedIds, ...tagUpdatedExistingIds]);
    const updated = Array.from(successfulExistingIds).filter((id) => updatedIds.has(id)).length;
    const unchanged = Math.max(0, successfulExistingIds.size - updated);

    setResult({
      created,
      updated,
      unchanged,
      tagAssignmentsProcessed: tagPairs.length,
      tagsApplied,
      tagsNotFound: selectedUnknownTags.size,
      tagColumnMapped: hasTagMapping,
      errors,
    });
    setProgress(100);
    setStep('done');
    queryClient.invalidateQueries({ queryKey: ['lead-tags'] });
    queryClient.invalidateQueries({ queryKey: ['lead-tag-assignments'] });
    onDone?.();
  };

  return (
    <Dialog open={open} onOpenChange={(o) => { onOpenChange(o); if (!o) reset(); }}>
      <DialogContent className="max-w-2xl">
        <DialogHeader>
          <DialogTitle>Importar leads</DialogTitle>
          <DialogDescription>
            Baixe o modelo, preencha e faça upload. Aceita CSV, XLSX e XLS.
          </DialogDescription>
        </DialogHeader>

        {step === 'upload' && (
          <div className="space-y-4 py-2">
            {/* Template card */}
            <div className="rounded-lg border bg-muted/30 p-4 space-y-3">
              <div className="flex items-start gap-3">
                <div className="rounded-md bg-primary/10 p-2">
                  <FileSpreadsheet className="h-5 w-5 text-primary" />
                </div>
                <div className="flex-1">
                  <p className="font-medium text-sm">Baixe o modelo de referência</p>
                  <p className="text-xs text-muted-foreground mt-0.5">
                    Use: nome, email, telefone, empresa, cargo, origem, canal, temperatura, valor, notas e etiquetas. Separe múltiplas etiquetas com |.
                  </p>
                </div>
              </div>
              <div className="flex gap-2">
                <Button variant="outline" size="sm" onClick={downloadTemplateCsv} className="gap-2">
                  <Download className="h-4 w-4" /> Modelo CSV
                </Button>
                <Button variant="outline" size="sm" onClick={downloadTemplateXlsx} className="gap-2">
                  <Download className="h-4 w-4" /> Modelo Excel (.xlsx)
                </Button>
              </div>
            </div>

            {/* Dropzone */}
            <div
              onDragOver={(e) => { e.preventDefault(); setDragActive(true); }}
              onDragLeave={() => setDragActive(false)}
              onDrop={onDrop}
              onClick={() => inputRef.current?.click()}
              className={`rounded-lg border-2 border-dashed p-8 text-center cursor-pointer transition-colors ${
                dragActive ? 'border-primary bg-primary/5' : 'border-border hover:bg-muted/30'
              }`}
            >
              <input
                ref={inputRef}
                type="file"
                accept=".csv,.tsv,.txt,.xlsx,.xls,.ods,text/csv,application/vnd.ms-excel,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
                onChange={(e) => e.target.files?.[0] && handleFile(e.target.files[0])}
                className="hidden"
              />
              <Upload className="h-8 w-8 mx-auto text-muted-foreground" />
              <p className="mt-2 text-sm font-medium">Arraste seu arquivo aqui ou clique para selecionar</p>
              <p className="text-xs text-muted-foreground mt-1">Formatos aceitos: CSV, TSV, XLSX, XLS, ODS</p>
              {fileName && <p className="text-xs text-primary mt-2 flex items-center justify-center gap-1"><FileText className="h-3 w-3" />{fileName}</p>}
            </div>
          </div>
        )}

        {step === 'map' && (
          <div className="space-y-4 py-2">
            <div className="flex items-center justify-between">
              <p className="text-sm text-muted-foreground">
                {rows.length} linhas · <span className="text-foreground font-medium">{validCount} válidas</span>
                {rows.length - validCount > 0 && <span className="text-amber-600"> · {rows.length - validCount} serão ignoradas</span>}
              </p>
            </div>
            <div className="max-h-64 overflow-y-auto space-y-2 pr-2">
              {headers.map((h) => (
                <div key={h} className="grid grid-cols-2 gap-3 items-center">
                  <Input value={h} disabled />
                  <Select value={mapping[h]} onValueChange={(v) => setMapping((m) => ({ ...m, [h]: v }))}>
                    <SelectTrigger><SelectValue /></SelectTrigger>
                    <SelectContent>
                      {FIELD_OPTIONS.map((o) => (
                        <SelectItem key={o.value} value={o.value}>{o.label}</SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              ))}
            </div>
            {!hasTagMapping && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900 p-3 flex gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-900 dark:text-amber-200">Nenhuma coluna foi mapeada como Etiquetas</p>
                  <p className="text-amber-800/80 dark:text-amber-200/80 text-xs mt-0.5">
                    Os demais campos serão importados normalmente, mas nenhuma etiqueta será aplicada. Adicione a coluna
                    {' '}<strong>etiquetas</strong> ao arquivo ou escolha “Etiquetas” em um dos seletores acima.
                  </p>
                </div>
              </div>
            )}
            <div className="grid grid-cols-3 gap-3 pt-3 border-t">
              <div>
                <Label className="text-xs">Produto (opcional)</Label>
                <Select value={productId} onValueChange={setProductId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Sem produto</SelectItem>
                    {products.map((p) => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Squad (opcional)</Label>
                <Select value={squadId} onValueChange={setSquadId}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Sem squad</SelectItem>
                    {squads.map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
              <div>
                <Label className="text-xs">Atribuir carteira</Label>
                <Select value={assignedTo} onValueChange={setAssignedTo}>
                  <SelectTrigger><SelectValue /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="__none">Sem carteira (pool)</SelectItem>
                    {teamMembers.map((m) => <SelectItem key={m.id} value={m.id}>{m.full_name}</SelectItem>)}
                  </SelectContent>
                </Select>
              </div>
            </div>
            <label className="flex items-center gap-2 text-sm cursor-pointer pt-2 border-t">
              <input
                type="checkbox"
                checked={skipVerify}
                onChange={(e) => setSkipVerify(e.target.checked)}
                className="h-4 w-4"
              />
              Pular verificação de WhatsApp (importar direto)
            </label>
          </div>
        )}

        {step === 'verifying' && (
          <div className="py-8 space-y-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
            <p className="font-medium">Comparando leads e verificando WhatsApp...</p>
            <Progress value={verifyProgress.total ? Math.round((verifyProgress.done / verifyProgress.total) * 100) : 0} />
            <p className="text-sm text-muted-foreground">
              {verifyProgress.total > 0
                ? `${verifyProgress.done} de ${verifyProgress.total} números novos verificados`
                : 'Consultando leads e etiquetas existentes'}
            </p>
          </div>
        )}

        {step === 'confirm' && (
          <div className="py-4 space-y-4">
            {contextError && (
              <div className="rounded-lg border border-destructive/30 bg-destructive/5 p-3 flex gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-destructive shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-destructive">Comparação interrompida</p>
                  <p className="text-muted-foreground text-xs mt-0.5">{contextError}</p>
                </div>
              </div>
            )}

            {(verifyError || verifySkipped || (classified.valid.length === 0 && classified.invalid.length > 0)) && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900 p-3 flex gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-900 dark:text-amber-200">
                    {verifyError
                      || (verifySkipped ? 'Verificação de WhatsApp ignorada' : 'Nenhum número foi confirmado no WhatsApp')}
                  </p>
                  <p className="text-amber-800/80 dark:text-amber-200/80 text-xs mt-0.5">
                    {verifyError || (classified.valid.length === 0 && !verifySkipped)
                      ? 'Verifique se a instância WhatsApp está online. Você pode importar mesmo assim.'
                      : 'Sem validação, os leads podem ir para o CRM mesmo sem WhatsApp confirmado.'}
                  </p>
                </div>
              </div>
            )}

            {!hasTagMapping && !contextError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900 p-3 flex gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-900 dark:text-amber-200">Esta importação não aplicará etiquetas</p>
                  <p className="text-amber-800/80 dark:text-amber-200/80 text-xs mt-0.5">
                    Nenhuma coluna da planilha está mapeada como Etiquetas. Notas e etiquetas são campos diferentes.
                  </p>
                </div>
              </div>
            )}

            {unknownTagNames.length > 0 && !contextError && (
              <div className="rounded-lg border border-amber-200 bg-amber-50 dark:bg-amber-950/20 dark:border-amber-900 p-3 flex gap-2 text-sm">
                <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                <div>
                  <p className="font-medium text-amber-900 dark:text-amber-200">
                    {unknownTagNames.length} etiqueta(s) não encontrada(s)
                  </p>
                  <p className="text-amber-800/80 dark:text-amber-200/80 text-xs mt-0.5">
                    Crie-as em Configurações antes de importar: {unknownTagNames.slice(0, 6).join(', ')}
                    {unknownTagNames.length > 6 ? ` e mais ${unknownTagNames.length - 6}` : ''}.
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-lg border p-4 space-y-2">
              <div className="flex items-center justify-between pb-2 border-b">
                <span className="text-sm flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-blue-500" />
                  Já existentes (serão atualizados)
                </span>
                <span className="font-semibold">{classified.existing.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm flex items-center gap-2">
                  <CheckCircle2 className="h-4 w-4 text-emerald-500" />
                  Com WhatsApp confirmado
                </span>
                <span className="font-semibold">{classified.valid.length}</span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-sm flex items-center gap-2 text-muted-foreground">
                  <AlertTriangle className="h-4 w-4 text-rose-500" />
                  {verifyError || verifySkipped ? 'Não verificados' : 'Sem WhatsApp'}
                </span>
                <span className="font-semibold text-muted-foreground">{classified.invalid.length}</span>
              </div>
              {classified.noPhone.length > 0 && (
                <div className="flex items-center justify-between pt-2 border-t">
                  <label className="text-sm flex items-center gap-2 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={includeNoPhone}
                      onChange={(e) => setIncludeNoPhone(e.target.checked)}
                      className="h-4 w-4"
                    />
                    Incluir {classified.noPhone.length} sem telefone
                  </label>
                </div>
              )}
            </div>

            <p className="text-xs text-muted-foreground text-center">
              Leads existentes serão atualizados independentemente da verificação. Para novos leads, apenas os confirmados no WhatsApp serão importados.
              {classified.invalid.length > 0 && !verifyError && !verifySkipped &&
                ' Os sem WhatsApp serão descartados.'}
            </p>
          </div>
        )}

        {step === 'importing' && (
          <div className="py-8 space-y-3 text-center">
            <Loader2 className="h-8 w-8 animate-spin mx-auto text-primary" />
            <Progress value={progress} />
            <p className="text-sm text-muted-foreground">Importando... {progress}%</p>
          </div>
        )}

        {step === 'done' && result && (
          <div className="py-6 space-y-3 text-center">
            <CheckCircle2 className="h-10 w-10 text-emerald-500 mx-auto" />
            <p className="font-medium">Importação concluída</p>
            <div className="text-sm text-muted-foreground space-y-1">
              <p>✓ {result.created} criados</p>
              <p>↻ {result.updated} atualizados</p>
              <p>– {result.unchanged} já estavam atualizados</p>
              {result.tagColumnMapped ? (
                <p>
                  🏷 {result.tagAssignmentsProcessed} vínculos de etiqueta processados
                  {result.tagsApplied > 0 ? ` · ${result.tagsApplied} novos` : ''}
                </p>
              ) : (
                <p className="text-amber-600">⚠ Nenhuma coluna de etiquetas foi mapeada</p>
              )}
              {result.tagsNotFound > 0 && <p className="text-amber-600">⚠ {result.tagsNotFound} etiquetas não encontradas</p>}
              {result.errors > 0 && <p className="text-destructive flex items-center justify-center gap-1"><AlertTriangle className="h-4 w-4" /> {result.errors} erros</p>}
            </div>
          </div>
        )}

        <DialogFooter>
          {step === 'map' && (
            <>
              <Button variant="outline" onClick={() => setStep('upload')}>Voltar</Button>
              <Button onClick={startVerification} disabled={validCount === 0}>
                {skipVerify ? `Importar ${validCount} leads` : `Verificar ${validCount} leads`}
              </Button>
            </>
          )}
          {step === 'confirm' && (() => {
            const noneConfirmedButTried = !verifyError && !verifySkipped && classified.valid.length === 0 && classified.invalid.length > 0;
            const showFallback = verifyError || verifySkipped || noneConfirmedButTried;
            const totalFallback = classified.existing.length + classified.valid.length + classified.invalid.length + (includeNoPhone ? classified.noPhone.length : 0);
            const totalValid = classified.existing.length + classified.valid.length + (includeNoPhone ? classified.noPhone.length : 0);
            return (
              <>
                <Button variant="outline" onClick={() => setStep('map')}>Voltar</Button>
                {noneConfirmedButTried && (
                  <Button variant="ghost" onClick={startVerification}>Tentar novamente</Button>
                )}
                {showFallback ? (
                  <Button
                    onClick={() => doImport({ includeInvalid: true })}
                    disabled={totalFallback === 0 || !!contextError}
                  >
                    Importar sem validar ({totalFallback})
                  </Button>
                ) : (
                  <Button
                    onClick={() => doImport({ includeInvalid: false })}
                    disabled={totalValid === 0 || !!contextError}
                  >
                    Importar {totalValid} válidos
                  </Button>
                )}
              </>
            );
          })()}
          {step === 'done' && (
            <Button onClick={() => onOpenChange(false)}>Fechar</Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
