import { DatabaseHealthCard } from '@/components/superadmin/DatabaseHealthCard';
import { EnvironmentStructureCard } from '@/components/superadmin/EnvironmentStructureCard';

export function SystemHealth() {
  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-foreground">Saúde do Sistema</h1>
        <p className="text-muted-foreground">
          Métricas coletadas diretamente deste ambiente
        </p>
      </div>

      <DatabaseHealthCard />
      <EnvironmentStructureCard />
    </div>
  );
}
