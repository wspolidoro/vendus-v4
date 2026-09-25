import { useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { Dialog, DialogContent, DialogTitle } from '@/components/ui/dialog';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { AlertCircle, Loader2, RefreshCw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { useAuth } from '@/hooks/useAuth';
import { useOperationCenterSnapshot } from '@/hooks/useOperationCenter';
import { HealthKpiRow } from './HealthKpiRow';
import { PrioritiesCard } from './PrioritiesCard';
import { TeamPerformanceTable } from './TeamPerformanceTable';
import { RealtimeOpsCard } from './RealtimeOpsCard';
import { LeadsAtRiskTable } from './LeadsAtRiskTable';
import { AIRadarCard } from './AIRadarCard';
import { LeadDetailPage } from '@/components/lead/LeadDetailPage';

export function OperationCenter() {
  const [, setSearchParams] = useSearchParams();
  const { profile } = useAuth();
  const { data, isPending, isError, isFetching, refetch } = useOperationCenterSnapshot();

  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);

  const handleNavigate = (section: string) => {
    setSearchParams({ tab: section }, { replace: true });
  };

  const header = (
    <div className="flex items-start justify-between gap-4">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Central de Operação</h1>
        <p className="text-sm text-muted-foreground mt-1">
          Visão em tempo real da operação comercial da sua equipe.
        </p>
      </div>
      {data && isFetching && (
        <span className="inline-flex items-center gap-1.5 text-xs text-muted-foreground" aria-live="polite">
          <Loader2 className="h-3.5 w-3.5 animate-spin" /> Atualizando
        </span>
      )}
    </div>
  );

  if (!profile?.organization_id) {
    return (
      <div className="space-y-5 animate-fade-in">
        {header}
        <Card className="border-border">
          <CardContent className="flex items-center gap-3 py-8 text-sm text-muted-foreground">
            <AlertCircle className="h-5 w-5" />
            Nenhuma organização está vinculada a este perfil.
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isPending) {
    return (
      <div className="space-y-5 animate-fade-in">
        {header}
        <Card className="border-border">
          <CardContent className="flex items-center justify-center gap-3 py-16 text-sm text-muted-foreground" aria-live="polite">
            <Loader2 className="h-5 w-5 animate-spin" />
            Carregando dados da operação…
          </CardContent>
        </Card>
      </div>
    );
  }

  if (isError || !data) {
    return (
      <div className="space-y-5 animate-fade-in">
        {header}
        <Card className="border-border">
          <CardContent className="flex flex-col items-center justify-center gap-3 py-12 text-center">
            <AlertCircle className="h-6 w-6 text-muted-foreground" />
            <div>
              <p className="text-sm font-medium text-foreground">Não foi possível carregar a operação.</p>
              <p className="mt-1 text-xs text-muted-foreground">Nenhum indicador foi estimado ou substituído por zero.</p>
            </div>
            <Button variant="outline" size="sm" onClick={() => void refetch()}>
              <RefreshCw className="mr-2 h-4 w-4" /> Tentar novamente
            </Button>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="space-y-5 animate-fade-in">
      {header}

      {/* Linha 1 */}
      <HealthKpiRow kpis={data.health} onNavigate={handleNavigate} />

      {/* Linhas 2 + 3 + 6 */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        <div className="lg:col-span-3">
          <PrioritiesCard data={data.priorities} onNavigate={handleNavigate} />
        </div>
        <div className="lg:col-span-6">
          <TeamPerformanceTable rows={data.team} onNavigate={handleNavigate} />
        </div>
        <div className="lg:col-span-3">
          <AIRadarCard items={data.radar} onNavigate={handleNavigate} />
        </div>
      </div>

      {/* Linha 4 */}
      <RealtimeOpsCard data={data.realtime} />

      {/* Linha 5 */}
      <LeadsAtRiskTable rows={data.leadsAtRisk} onResolve={setSelectedLeadId} />

      <Dialog open={!!selectedLeadId} onOpenChange={() => setSelectedLeadId(null)}>
        <DialogContent className="max-w-4xl h-[90vh] flex flex-col overflow-hidden p-0">
          <VisuallyHidden>
            <DialogTitle>Detalhes do Lead</DialogTitle>
          </VisuallyHidden>
          {selectedLeadId && (
            <LeadDetailPage
              leadId={selectedLeadId}
              onBack={() => setSelectedLeadId(null)}
              isAdminView={true}
            />
          )}
        </DialogContent>
      </Dialog>
    </div>
  );
}
