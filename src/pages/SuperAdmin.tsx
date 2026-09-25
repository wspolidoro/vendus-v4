import { Suspense, useState } from 'react';
import { SuperAdminSidebar } from '@/components/superadmin/SuperAdminSidebar';
import { Skeleton } from '@/components/ui/skeleton';
import { lazyWithRetry } from '@/lib/lazyWithRetry';

// Each panel is loaded only when its section is opened. Loading all of them
// eagerly made the Super Admin bundle very large and slowed the first paint.
const SuperAdminDashboard = lazyWithRetry(() => import('@/components/superadmin/SuperAdminDashboard').then(m => ({ default: m.SuperAdminDashboard })));
const OrganizationsManager = lazyWithRetry(() => import('@/components/superadmin/OrganizationsManager').then(m => ({ default: m.OrganizationsManager })));
const OrganizationDetailPage = lazyWithRetry(() => import('@/components/superadmin/OrganizationDetailPage').then(m => ({ default: m.OrganizationDetailPage })));
const UsersManager = lazyWithRetry(() => import('@/components/superadmin/UsersManager').then(m => ({ default: m.UsersManager })));
const SubscriptionsManager = lazyWithRetry(() => import('@/components/superadmin/SubscriptionsManager').then(m => ({ default: m.SubscriptionsManager })));
const BillingManager = lazyWithRetry(() => import('@/components/superadmin/BillingManager').then(m => ({ default: m.BillingManager })));
const PlatformSettings = lazyWithRetry(() => import('@/components/superadmin/PlatformSettings').then(m => ({ default: m.PlatformSettings })));
const EmailSettings = lazyWithRetry(() => import('@/components/superadmin/EmailSettings').then(m => ({ default: m.EmailSettings })));
const AuditLogs = lazyWithRetry(() => import('@/components/superadmin/AuditLogs').then(m => ({ default: m.AuditLogs })));
const SystemHealth = lazyWithRetry(() => import('@/components/superadmin/SystemHealth').then(m => ({ default: m.SystemHealth })));
const SalesLeadsManager = lazyWithRetry(() => import('@/components/superadmin/SalesLeadsManager').then(m => ({ default: m.SalesLeadsManager })));
const EvolutionManager = lazyWithRetry(() => import('@/components/superadmin/EvolutionManager').then(m => ({ default: m.EvolutionManager })));
const PlansManager = lazyWithRetry(() => import('@/components/superadmin/PlansManager').then(m => ({ default: m.PlansManager })));
const PlatformAIKeysManager = lazyWithRetry(() => import('@/components/superadmin/PlatformAIKeysManager').then(m => ({ default: m.PlatformAIKeysManager })));
const PlatformAIUsageDashboard = lazyWithRetry(() => import('@/components/superadmin/PlatformAIUsageDashboard').then(m => ({ default: m.PlatformAIUsageDashboard })));
const VoicePricingManager = lazyWithRetry(() => import('@/components/superadmin/VoicePricingManager').then(m => ({ default: m.VoicePricingManager })));
const MetaOAuthSettings = lazyWithRetry(() => import('@/components/superadmin/MetaOAuthSettings').then(m => ({ default: m.MetaOAuthSettings })));
const PushVapidTab = lazyWithRetry(() => import('@/components/superadmin/PushVapidTab').then(m => ({ default: m.PushVapidTab })));
const CaktoSuperAdminPanel = lazyWithRetry(() => import('@/components/superadmin/payments/CaktoSuperAdminPanel').then(m => ({ default: m.CaktoSuperAdminPanel })));
const DocsManager = lazyWithRetry(() => import('@/components/superadmin/DocsManager').then(m => ({ default: m.DocsManager })));
const SupportTickets = lazyWithRetry(() => import('@/components/admin/support/SupportTickets').then(m => ({ default: m.SupportTickets })));
const AgentToolExecutionsPanel = lazyWithRetry(() => import('@/components/superadmin/AgentToolExecutionsPanel').then(m => ({ default: m.AgentToolExecutionsPanel })));
const AIQualityPanel = lazyWithRetry(() => import('@/components/superadmin/AIQualityPanel').then(m => ({ default: m.AIQualityPanel })));
const OperationsControlCenter = lazyWithRetry(() => import('@/components/superadmin/OperationsControlCenter').then(m => ({ default: m.OperationsControlCenter })));

function SectionFallback() {
  return (
    <div className="space-y-4">
      <Skeleton className="h-8 w-56" />
      <Skeleton className="h-32 w-full" />
      <Skeleton className="h-64 w-full" />
    </div>
  );
}

export default function SuperAdmin() {
  const [activeSection, setActiveSection] = useState('dashboard');
  const [selectedOrgId, setSelectedOrgId] = useState<string | null>(null);

  const handleViewOrganization = (orgId: string) => {
    setSelectedOrgId(orgId);
    setActiveSection('org-detail');
  };

  const handleBackFromOrgDetail = () => {
    setSelectedOrgId(null);
    setActiveSection('organizations');
  };

  const renderContent = () => {
    switch (activeSection) {
      case 'dashboard':
        return <SuperAdminDashboard onNavigate={setActiveSection} />;
      case 'organizations':
        return <OrganizationsManager onViewOrganization={handleViewOrganization} />;
      case 'org-detail':
        return selectedOrgId ? (
          <OrganizationDetailPage orgId={selectedOrgId} onBack={handleBackFromOrgDetail} />
        ) : null;
      case 'users':
        return <UsersManager />;
      case 'plans':
        return <PlansManager />;
      case 'ai-keys':
        return <PlatformAIKeysManager />;
      case 'ai-usage':
        return <PlatformAIUsageDashboard />;
      case 'voice-pricing':
        return <VoicePricingManager />;
      case 'meta-oauth':
        return <MetaOAuthSettings />;
      case 'subscriptions':
        return <SubscriptionsManager />;
      case 'billing':
        return <BillingManager />;
      case 'payments':
        return <CaktoSuperAdminPanel />;
      case 'branding':
        return <PlatformSettings />;
      case 'email':
        return <EmailSettings />;
      case 'push':
        return <PushVapidTab />;
      case 'audit':
        return <AuditLogs />;
      case 'health':
        return <SystemHealth />;
      case 'operations-control':
        return <OperationsControlCenter />;
      case 'sales-leads':
        return <SalesLeadsManager />;
      case 'whatsapp':
        return <EvolutionManager />;
      case 'docs':
        return <DocsManager />;
      case 'support':
        return <SupportTickets scope="super_admin" />;
      case 'agent-tools':
        return <AgentToolExecutionsPanel />;
      case 'ai-quality':
        return <AIQualityPanel />;
      default:
        return <SuperAdminDashboard onNavigate={setActiveSection} />;
    }
  };

  return (
    <div className="flex min-h-screen bg-background">
      {/* Wizard teleguiado desativado: a orientação é feita pelas aulas + checklist do dashboard. */}
      <SuperAdminSidebar 
        activeSection={activeSection} 
        onSectionChange={setActiveSection} 
      />
      <main className="flex-1 p-4 sm:p-6 overflow-y-auto pt-[calc(3.5rem+env(safe-area-inset-top)+1rem)] lg:pt-6 min-w-0">
        <Suspense fallback={<SectionFallback />}>
          {renderContent()}
        </Suspense>
      </main>
    </div>
  );
}
