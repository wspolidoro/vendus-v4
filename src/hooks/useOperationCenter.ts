import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

const OPERATION_CENTER_CONTRACT_VERSION = 1 as const;

const startOfToday = () => {
  const d = new Date();
  d.setHours(0, 0, 0, 0);
  return d.toISOString();
};

const endOfToday = () => {
  const d = new Date();
  d.setHours(23, 59, 59, 999);
  return d.toISOString();
};

const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000).toISOString();
const inMinutes = (minutes: number) => new Date(Date.now() + minutes * 60_000).toISOString();

export interface HealthKpis {
  openConversations: number;
  unanswered: number;
  hotLeads: number;
  hotNeedAction: number;
  todayAgenda: number;
  todayMeetings: number;
  overdueActivities: number;
  scheduledMessagesToday: number;
  onlineAttendants: number;
  attendingNow: number;
}

export interface OperationPriorities {
  unansweredConversations: number;
  hotLeadsUnassigned: number;
  meetingsStartingSoon: number;
  /** @deprecated use meetingsStartingSoon */
  pendingMeetings: number;
  overdueTasks: number;
  scheduledMessagesToday: number;
}

export interface SellerPerformance {
  userId: string;
  name: string;
  avatarUrl: string | null;
  conversations: number;
  unansweredConversations: number;
  leads: number;
  overdue: number;
  meetingsToday: number;
  status: 'healthy' | 'attention' | 'critical';
}

export interface RealtimeOps {
  conversations: {
    withAI: number;
    inAttendance: number;
    humanQueue: number;
    resolvedToday: number;
  };
  cadences: {
    activeEnrollments: number;
    executedToday: number;
    responded: number;
    paused: number;
  };
  agenda: {
    todayMeetings: number;
    confirmed: number;
    pending: number;
  };
}

export interface LeadAtRisk {
  id: string;
  name: string;
  assignedName: string | null;
  reason: string;
  lastActionAt: string | null;
}

export interface RadarInsight {
  id: string;
  icon: 'fire' | 'warn' | 'money' | 'calendar' | 'users';
  title: string;
  hint: string;
  navigateTo?: string;
}

export interface OperationCenterSnapshot {
  version: typeof OPERATION_CENTER_CONTRACT_VERSION;
  generatedAt: string;
  timezone: string;
  health: HealthKpis;
  priorities: OperationPriorities;
  realtime: RealtimeOps;
  team: SellerPerformance[];
  leadsAtRisk: LeadAtRisk[];
  radar: RadarInsight[];
}

function useOrgId() {
  const { profile } = useAuth();
  return profile?.organization_id;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

function parseOperationCenterSnapshot(value: unknown): OperationCenterSnapshot {
  if (
    !isRecord(value)
    || value.version !== OPERATION_CENTER_CONTRACT_VERSION
    || typeof value.generatedAt !== 'string'
    || typeof value.timezone !== 'string'
    || !isRecord(value.health)
    || !isRecord(value.priorities)
    || !isRecord(value.realtime)
    || !Array.isArray(value.team)
    || !Array.isArray(value.leadsAtRisk)
    || !Array.isArray(value.radar)
  ) {
    throw new Error('operation_center_contract_invalid');
  }

  return value as unknown as OperationCenterSnapshot;
}

/**
 * Contrato principal da Central de Operacao.
 * Uma chamada substitui os seis hooks e as 37-38 consultas da implementacao legada.
 */
export function useOperationCenterSnapshot() {
  const orgId = useOrgId();

  return useQuery({
    queryKey: ['operation-center-snapshot', OPERATION_CENTER_CONTRACT_VERSION, orgId],
    enabled: !!orgId,
    staleTime: 20_000,
    refetchInterval: 30_000,
    refetchIntervalInBackground: false,
    queryFn: async (): Promise<OperationCenterSnapshot> => {
      if (!orgId) throw new Error('organization_required');

      const { data, error } = await supabase.rpc('get_operation_center_snapshot', {
        p_organization_id: orgId,
      });

      if (error) throw error;
      return parseOperationCenterSnapshot(data);
    },
  });
}

/**
 * Consumidor legado intencional: a Central de Atividades do vendedor usa apenas
 * estas cinco contagens e nao possui permissao para a RPC administrativa.
 */
export function useOperationPriorities() {
  const orgId = useOrgId();

  return useQuery({
    queryKey: ['op-priorities', orgId],
    enabled: !!orgId,
    staleTime: 30_000,
    queryFn: async (): Promise<OperationPriorities> => {
      const stale = hoursAgo(0.25);
      const today = startOfToday();
      const eod = endOfToday();
      const soonEnd = inMinutes(60);
      const now = new Date().toISOString();

      const results = await Promise.all([
        supabase.from('webchat_conversations').select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId).in('status', ['waiting_human', 'human_active'])
          .lt('last_message_at', stale),
        supabase.from('leads').select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId).eq('temperature', 'hot').is('assigned_to', null),
        supabase.from('calendar_events').select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId).gte('start_time', now).lte('start_time', soonEnd),
        supabase.from('tasks').select('id, leads!inner(organization_id)', { count: 'exact', head: true })
          .eq('leads.organization_id', orgId).lt('due_date', now).neq('status', 'completed'),
        supabase.from('scheduled_messages').select('id', { count: 'exact', head: true })
          .eq('organization_id', orgId).gte('scheduled_at', today).lte('scheduled_at', eod)
          .eq('status', 'pending'),
      ]);

      const failed = results.find((result) => result.error);
      if (failed?.error) throw failed.error;

      const [unanswered, hotUnassigned, soon, overdue, scheduled] = results;
      return {
        unansweredConversations: unanswered.count ?? 0,
        hotLeadsUnassigned: hotUnassigned.count ?? 0,
        meetingsStartingSoon: soon.count ?? 0,
        pendingMeetings: soon.count ?? 0,
        overdueTasks: overdue.count ?? 0,
        scheduledMessagesToday: scheduled.count ?? 0,
      };
    },
  });
}
