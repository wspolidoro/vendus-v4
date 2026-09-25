import { useQuery } from '@tanstack/react-query';
import { Database, Loader2 } from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { supabase } from '@/integrations/supabase/client';

interface EnvironmentCounts {
  tables: number;
  columns: number;
  constraints: number;
  indexes: number;
  routines: number;
  triggers: number;
  views: number;
  enums: number;
  extensions: number;
  rls_tables: number;
  public_policies: number;
  storage_policies: number;
  function_acls: number;
  relation_acls: number;
  realtime_tables: number;
  auth_triggers: number;
  cron_jobs: number;
  storage_buckets: number;
}

type CountKey = keyof EnvironmentCounts;

const GROUPS: { title: string; metrics: { key: CountKey; label: string }[] }[] = [
  {
    title: 'Banco de dados',
    metrics: [
      { key: 'tables', label: 'Tabelas' },
      { key: 'columns', label: 'Colunas' },
      { key: 'constraints', label: 'Constraints' },
      { key: 'indexes', label: 'Índices' },
      { key: 'routines', label: 'Rotinas SQL' },
      { key: 'triggers', label: 'Triggers públicos' },
      { key: 'views', label: 'Views' },
      { key: 'enums', label: 'Enums' },
      { key: 'extensions', label: 'Extensões PostgreSQL' },
    ],
  },
  {
    title: 'Segurança e acesso',
    metrics: [
      { key: 'rls_tables', label: 'Tabelas com RLS' },
      { key: 'public_policies', label: 'Policies públicas' },
      { key: 'storage_policies', label: 'Policies de Storage' },
      { key: 'function_acls', label: 'ACLs críticas de funções validadas' },
      { key: 'relation_acls', label: 'ACLs críticas de relações validadas' },
    ],
  },
  {
    title: 'Recursos da plataforma',
    metrics: [
      { key: 'realtime_tables', label: 'Tabelas no Realtime' },
      { key: 'auth_triggers', label: 'Triggers de autenticação' },
      { key: 'cron_jobs', label: 'Jobs agendados ativos' },
      { key: 'storage_buckets', label: 'Buckets de Storage' },
    ],
  },
];

function normalizeCounts(value: unknown): EnvironmentCounts {
  if (!value || typeof value !== 'object') throw new Error('Contagens indisponíveis');
  const source = value as Record<string, unknown>;
  const result = {} as Record<keyof EnvironmentCounts, number>;
  for (const group of GROUPS) {
    for (const metric of group.metrics) {
      const count = Number(source[metric.key]);
      if (!Number.isInteger(count) || count < 0) throw new Error('Contagem estrutural inválida');
      result[metric.key] = count;
    }
  }
  return result as EnvironmentCounts;
}

export function EnvironmentStructureCard() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['environment-structure-counts'],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('platform-bootstrap', {
        body: { action: 'report' },
      });
      if (error) throw error;
      return normalizeCounts(data?.health?.environment_counts);
    },
    staleTime: 300_000,
    retry: 1,
  });

  const counts: Record<CountKey, number> | null = data ?? null;

  return (
    <Card>
      <CardHeader className="pb-3">
        <CardTitle className="flex items-center gap-2 text-base">
          <Database className="h-4 w-4" />
          Estrutura do ambiente
        </CardTitle>
        <CardDescription>Quantidades existentes neste projeto.</CardDescription>
      </CardHeader>
      <CardContent>
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando contagens…
          </div>
        )}

        {isError && (
          <p className="text-sm text-muted-foreground">Contagens temporariamente indisponíveis.</p>
        )}

        {counts && (
          <div className="grid gap-5 lg:grid-cols-3">
            {GROUPS.map((group) => (
              <section key={group.title} className="space-y-2">
                <h3 className="text-xs font-medium uppercase tracking-wide text-muted-foreground">
                  {group.title}
                </h3>
                <dl className="space-y-1.5">
                  {group.metrics.map((metric) => (
                    <div key={metric.key} className="flex items-center justify-between gap-4 text-sm">
                      <dt className="text-muted-foreground">{metric.label}</dt>
                      <dd className="font-medium tabular-nums text-foreground">{counts[metric.key]}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
