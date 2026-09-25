import { useMemo, useState } from 'react';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Database, ChevronDown, ChevronUp } from 'lucide-react';
import { format, parseISO, isValid } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { useCustomFields, type CustomField } from '@/hooks/useCustomFields';

interface Props {
  metadata: any;
}

function formatLabel(key: string) {
  return key.replace(/_/g, ' ').replace(/\b\w/g, (l) => l.toUpperCase());
}

function tryFormatDate(v: any): string | null {
  if (typeof v !== 'string') return null;
  const d = parseISO(v);
  if (!isValid(d)) return null;
  return format(d, "dd/MM/yyyy HH:mm", { locale: ptBR });
}

function renderValue(value: any, type?: CustomField['field_type']) {
  if (value === null || value === undefined || value === '') return <span className="text-muted-foreground">—</span>;

  switch (type) {
    case 'number': {
      const n = Number(value);
      return <span className="font-medium">{isNaN(n) ? String(value) : n.toLocaleString('pt-BR')}</span>;
    }
    case 'date': {
      const f = tryFormatDate(value);
      return <span className="font-medium">{f ?? String(value)}</span>;
    }
    case 'boolean':
      return <span className="font-medium">{value ? 'Sim' : 'Não'}</span>;
    case 'select':
      return <Badge variant="secondary" className="text-xs">{String(value)}</Badge>;
    default: {
      // text / unknown — try date auto-detect, then objects/arrays
      const asDate = tryFormatDate(value);
      if (asDate) return <span className="font-medium">{asDate}</span>;
      if (Array.isArray(value)) {
        if (value.length === 0) return <span className="text-muted-foreground">—</span>;

        // Poll / quiz answers → question + answer
        const isQA = value.some((i) => i && typeof i === 'object' && (i.pergunta || i.question));
        if (isQA) {
          return (
            <ul className="space-y-2">
              {value.map((item: any, i) => {
                const when = tryFormatDate(item?.respondido_em || item?.horario);
                return (
                  <li key={i} className="rounded-md border bg-muted/40 px-2.5 py-2">
                    <p className="text-xs text-muted-foreground break-words">{item?.pergunta || item?.question}</p>
                    <p className="text-sm font-medium break-words">{item?.resposta || item?.answer || '—'}</p>
                    {when && <p className="text-[11px] text-muted-foreground mt-0.5">{when}</p>}
                  </li>
                );
              })}
            </ul>
          );
        }

        // Chat messages → time + full text
        const isMessages = value.some((i) => i && typeof i === 'object' && (i.mensagem || i.message || i.text));
        if (isMessages) {
          return (
            <ul className="space-y-1.5">
              {value.map((item: any, i) => {
                const when = tryFormatDate(item?.horario || item?.created_at);
                return (
                  <li key={i} className="text-sm break-words">
                    {when && <span className="text-xs text-muted-foreground mr-1.5">{when.slice(-5)}</span>}
                    {item?.mensagem || item?.message || item?.text}
                  </li>
                );
              })}
            </ul>
          );
        }

        return (
          <ul className="list-disc list-inside space-y-0.5">
            {value.map((item, i) => (
              <li key={i} className="text-sm break-words">
                {typeof item === 'object' ? JSON.stringify(item) : String(item)}
              </li>
            ))}
          </ul>
        );
      }
      if (typeof value === 'object') {
        return <span className="font-mono text-xs break-all">{JSON.stringify(value)}</span>;
      }
      return <span className="font-medium break-words">{String(value)}</span>;
    }
  }
}

export function LeadCustomFields({ metadata }: Props) {
  const { fields } = useCustomFields();
  const [showHistory, setShowHistory] = useState(false);

  const values = (metadata?.custom_fields || {}) as Record<string, any>;
  const updatedAt = (metadata?.custom_field_updated_at || {}) as Record<string, string>;
  const lastSubmissionAt: string | null = metadata?.last_submission_at || null;

  const { recent, older } = useMemo(() => {
    const entries = Object.entries(values).filter(([, v]) => v !== null && v !== undefined && v !== '');
    const fieldByKey = new Map(fields.map((f) => [f.field_key, f]));

    const mapped = entries
      .map(([key, value]) => ({
        key,
        value,
        field: fieldByKey.get(key),
        at: updatedAt[key] || null,
      }))
      .sort((a, b) => {
        const aHas = a.field ? 0 : 1;
        const bHas = b.field ? 0 : 1;
        if (aHas !== bHas) return aHas - bHas;
        const aName = a.field?.name || a.key;
        const bName = b.field?.name || b.key;
        return aName.localeCompare(bName);
      });

    if (!lastSubmissionAt) return { recent: mapped, older: [] as typeof mapped };

    // Answers from the latest submission (small tolerance for actions written seconds apart)
    const cutoff = new Date(lastSubmissionAt).getTime() - 5 * 60 * 1000;
    const recent = mapped.filter((i) => i.at && new Date(i.at).getTime() >= cutoff);
    if (recent.length === 0) return { recent: mapped, older: [] as typeof mapped };
    const older = mapped.filter((i) => !recent.includes(i));
    return { recent, older };
  }, [values, fields, updatedAt, lastSubmissionAt]);

  const total = recent.length + older.length;
  if (total === 0) return null;

  const renderGrid = (items: typeof recent) => (
    <dl className="grid grid-cols-1 md:grid-cols-2 gap-x-4 gap-y-3 text-sm">
      {items.map(({ key, value, field }) => (
        <div key={key} className="min-w-0">
          <dt className="text-xs text-muted-foreground truncate">
            {field?.name || metadata?.custom_field_labels?.[key] || formatLabel(key)}
          </dt>
          <dd className="mt-0.5">{renderValue(value, field?.field_type)}</dd>
        </div>
      ))}
    </dl>
  );

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="text-sm font-medium flex items-center gap-2">
          <Database className="h-4 w-4" />
          <span>Campos personalizados</span>
          <span className="text-xs font-normal text-muted-foreground">· {total} {total === 1 ? 'campo' : 'campos'}</span>
        </CardTitle>
      </CardHeader>
      <CardContent className="pt-0 space-y-4">
        {older.length > 0 && lastSubmissionAt && (
          <div className="flex items-center gap-2">
            <Badge variant="secondary" className="text-xs">
              Último cadastro · {tryFormatDate(lastSubmissionAt) ?? ''}
            </Badge>
          </div>
        )}
        {renderGrid(recent)}

        {older.length > 0 && (
          <div className="border-t pt-3">
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="h-7 px-2 text-xs text-muted-foreground"
              onClick={() => setShowHistory((v) => !v)}
            >
              {showHistory ? <ChevronUp className="h-3 w-3 mr-1" /> : <ChevronDown className="h-3 w-3 mr-1" />}
              Respostas anteriores ({older.length})
            </Button>
            {showHistory && <div className="mt-3 opacity-80">{renderGrid(older)}</div>}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
