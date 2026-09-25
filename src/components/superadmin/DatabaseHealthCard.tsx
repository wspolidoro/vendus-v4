import { useQuery } from '@tanstack/react-query';
import { AlertCircle, AlertTriangle, Database, Loader2 } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import type { Database as SupabaseDatabase } from '@/integrations/supabase/types';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Progress } from '@/components/ui/progress';

type HealthSnapshot = SupabaseDatabase['public']['Tables']['platform_health_snapshots']['Row'];

const STALE_AFTER_MS = 12 * 60 * 1_000;

const STATUS_LABEL: Record<string, string> = {
  ok: 'Saudável',
  warning: 'Atenção',
  critical: 'Crítico',
};

function formatBytes(bytes: number) {
  if (!bytes) return '0 B';
  const units = ['B', 'KB', 'MB', 'GB', 'TB'];
  const index = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  return `${(bytes / Math.pow(1024, index)).toFixed(1)} ${units[index]}`;
}

function formatAge(capturedAt: string) {
  const ageMs = Math.max(0, Date.now() - new Date(capturedAt).getTime());
  const minutes = Math.floor(ageMs / 60_000);

  if (minutes < 1) return 'há menos de 1 minuto';
  if (minutes < 60) return `há ${minutes} minuto${minutes === 1 ? '' : 's'}`;

  const hours = Math.floor(minutes / 60);
  return `há ${hours} hora${hours === 1 ? '' : 's'}`;
}

function isSnapshotStale(capturedAt: string) {
  const capturedAtMs = new Date(capturedAt).getTime();
  return !Number.isFinite(capturedAtMs) || Date.now() - capturedAtMs > STALE_AFTER_MS;
}

function statusBadge(snapshot: HealthSnapshot, isStale: boolean) {
  if (isStale) {
    return (
      <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400">
        Coleta atrasada
      </Badge>
    );
  }

  if (snapshot.status === 'critical') {
    return <Badge variant="destructive">{STATUS_LABEL.critical}</Badge>;
  }

  if (snapshot.status === 'warning') {
    return (
      <Badge variant="outline" className="border-amber-500/40 text-amber-600 dark:text-amber-400">
        {STATUS_LABEL.warning}
      </Badge>
    );
  }

  if (snapshot.status === 'ok') {
    return (
      <Badge variant="outline" className="border-emerald-500/40 text-emerald-600 dark:text-emerald-400">
        {STATUS_LABEL.ok}
      </Badge>
    );
  }

  return <Badge variant="outline">Status informado: {snapshot.status}</Badge>;
}

export function DatabaseHealthCard() {
  const { data, isLoading, isError } = useQuery({
    queryKey: ['platform-health-snapshots'],
    queryFn: async () => {
      const [latestResult, alertsResult] = await Promise.all([
        supabase
          .from('platform_health_snapshots')
          .select('*')
          .order('captured_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
        supabase
          .from('platform_health_snapshots')
          .select('*')
          .neq('status', 'ok')
          .order('captured_at', { ascending: false })
          .limit(5),
      ]);

      if (latestResult.error) throw latestResult.error;
      if (alertsResult.error) throw alertsResult.error;

      return {
        latest: latestResult.data as HealthSnapshot | null,
        alerts: (alertsResult.data ?? []) as HealthSnapshot[],
      };
    },
    staleTime: 60_000,
    refetchInterval: 300_000,
    refetchIntervalInBackground: false,
    retry: 1,
  });

  const latest = data?.latest ?? null;
  const alerts = data?.alerts ?? [];
  const collectionIsStale = latest ? isSnapshotStale(latest.captured_at) : false;
  const connectionPercentage = latest ? Math.max(0, Number(latest.connections_pct)) : 0;

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center gap-2">
          <Database className="h-5 w-5" />
          Saúde do Banco de Dados
        </CardTitle>
        <CardDescription>
          Coleta automática a cada 5 minutos: conexões, tamanho, consultas longas e sessões idle em transação
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {isLoading && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Carregando métricas reais…
          </div>
        )}

        {isError && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Métricas temporariamente indisponíveis</AlertTitle>
            <AlertDescription>
              Não foi possível consultar as coletas deste ambiente. Nenhum estado operacional foi inferido.
            </AlertDescription>
          </Alert>
        )}

        {!isLoading && !isError && !latest && (
          <Alert>
            <AlertCircle className="h-4 w-4" />
            <AlertTitle>Sem dados de saúde</AlertTitle>
            <AlertDescription>
              Nenhuma coleta foi encontrada neste ambiente. O status do banco não pode ser determinado.
            </AlertDescription>
          </Alert>
        )}

        {!isError && latest && (
          <>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              {statusBadge(latest, collectionIsStale)}
              <span className="text-xs text-muted-foreground">
                Coletado {formatAge(latest.captured_at)} ·{' '}
                {new Date(latest.captured_at).toLocaleString('pt-BR')}
              </span>
            </div>

            {collectionIsStale && (
              <Alert className="border-amber-500/40">
                <AlertTriangle className="h-4 w-4 text-amber-600 dark:text-amber-400" />
                <AlertTitle>Coleta atrasada</AlertTitle>
                <AlertDescription>
                  A última leitura tem mais de 12 minutos. Os valores abaixo são históricos e não comprovam o estado atual.
                </AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Conexões</p>
                <p className="text-lg font-semibold">
                  {latest.connections_used} / {latest.connections_max}
                </p>
                <Progress value={Math.min(connectionPercentage, 100)} className="h-2" />
                <p className="text-xs text-muted-foreground">
                  {connectionPercentage.toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% do limite informado
                </p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Tamanho do banco</p>
                <p className="text-lg font-semibold">{formatBytes(Number(latest.db_size_bytes))}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Consultas longas (&gt;60s)</p>
                <p className="text-lg font-semibold">{latest.long_running_queries}</p>
              </div>
              <div className="space-y-1">
                <p className="text-sm text-muted-foreground">Idle em transação (&gt;60s)</p>
                <p className="text-lg font-semibold">{latest.idle_in_transaction}</p>
              </div>
            </div>

            <section className="space-y-2 border-t pt-4">
              <div>
                <h3 className="text-sm font-medium">Leituras com alerta do banco</h3>
                <p className="text-xs text-muted-foreground">
                  Últimas amostras warning ou critical disponíveis, com retenção de até 7 dias.
                </p>
              </div>

              {alerts.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  Nenhuma leitura com alerta foi encontrada nos dados disponíveis.
                </p>
              ) : (
                <ul className="space-y-2">
                  {alerts.map((alert) => (
                    <li key={alert.id} className="rounded-md border px-3 py-2 text-xs">
                      <span className="font-medium">
                        {STATUS_LABEL[alert.status] ?? alert.status}
                      </span>{' '}
                      · {new Date(alert.captured_at).toLocaleString('pt-BR')} ·{' '}
                      {Number(alert.connections_pct).toLocaleString('pt-BR', { maximumFractionDigits: 1 })}% de conexões ·{' '}
                      {alert.long_running_queries} consulta(s) longa(s) ·{' '}
                      {alert.idle_in_transaction} idle em transação
                    </li>
                  ))}
                </ul>
              )}
            </section>
          </>
        )}
      </CardContent>
    </Card>
  );
}
