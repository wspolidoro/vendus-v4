/* eslint-disable @typescript-eslint/no-explicit-any -- tabelas entram nos tipos gerados após aplicar a migração */
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { addMonths, format } from 'date-fns';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';

export type FinancialDirection = 'income' | 'expense';
export type FinancialNature = 'fixed' | 'variable';
export type FinancialStatus = 'pending' | 'paid' | 'cancelled';

export interface FinancialCategory {
  id: string;
  name: string;
  direction: FinancialDirection;
  nature: FinancialNature;
  color: string;
  system_key?: string | null;
}

export interface FinancialAccount {
  id: string;
  name: string;
  account_type: string;
  color: string;
  opening_balance: number;
  is_default: boolean;
}

export interface FinancialTransaction {
  id: string;
  description: string;
  direction: FinancialDirection;
  nature: FinancialNature;
  status: FinancialStatus;
  amount: number;
  competence_date: string;
  due_date?: string | null;
  paid_at?: string | null;
  source: string;
  provider?: string | null;
  counterparty?: string | null;
  notes?: string | null;
  category_id?: string | null;
  account_id?: string | null;
  financial_categories?: { name: string; color: string } | null;
  financial_accounts?: { name: string; color: string } | null;
}

export interface FinancialDashboardData {
  income: number;
  expense: number;
  net: number;
  receivable: number;
  payable: number;
  fixed_expense: number;
  variable_expense: number;
  overdue_count: number;
  transaction_count: number;
  series: Array<{ date: string; income: number; expense: number }>;
  expense_categories: Array<{ name: string; value: number; color: string }>;
  recent: Array<FinancialTransaction & { category?: string; account?: string; sort_date?: string }>;
  accounts: Array<{ id: string; name: string; type: string; color: string; balance: number }>;
}

const EMPTY_DASHBOARD: FinancialDashboardData = {
  income: 0,
  expense: 0,
  net: 0,
  receivable: 0,
  payable: 0,
  fixed_expense: 0,
  variable_expense: 0,
  overdue_count: 0,
  transaction_count: 0,
  series: [],
  expense_categories: [],
  recent: [],
  accounts: [],
};

function normalizeDashboard(raw: any): FinancialDashboardData {
  return {
    ...EMPTY_DASHBOARD,
    ...(raw || {}),
    income: Number(raw?.income ?? 0),
    expense: Number(raw?.expense ?? 0),
    net: Number(raw?.net ?? 0),
    receivable: Number(raw?.receivable ?? 0),
    payable: Number(raw?.payable ?? 0),
    fixed_expense: Number(raw?.fixed_expense ?? 0),
    variable_expense: Number(raw?.variable_expense ?? 0),
    overdue_count: Number(raw?.overdue_count ?? 0),
    transaction_count: Number(raw?.transaction_count ?? 0),
    series: (raw?.series ?? []).map((item: any) => ({
      date: item.date,
      income: Number(item.income ?? 0),
      expense: Number(item.expense ?? 0),
    })),
    expense_categories: (raw?.expense_categories ?? []).map((item: any) => ({
      name: item.name,
      value: Number(item.value ?? 0),
      color: item.color ?? '#64748b',
    })),
    accounts: (raw?.accounts ?? []).map((item: any) => ({ ...item, balance: Number(item.balance ?? 0) })),
  };
}

export function useFinancialDashboard(start: string, end: string) {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['financial-dashboard', profile?.organization_id, start, end],
    enabled: Boolean(profile?.organization_id),
    queryFn: async () => {
      const { data, error } = await (supabase as any).rpc('get_financial_dashboard', {
        p_start: start,
        p_end: end,
        p_organization_id: profile!.organization_id,
      });
      if (error) throw error;
      return normalizeDashboard(data);
    },
  });
}

export function useDoppusFinancialHealth() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['doppus-financial-health', profile?.organization_id],
    enabled: Boolean(profile?.organization_id),
    refetchInterval: 60_000,
    queryFn: async () => {
      const orgId = profile!.organization_id;
      const [config, latest] = await Promise.all([
        (supabase as any).from('integration_settings')
          .select('is_configured,last_verified_at,settings')
          .eq('organization_id', orgId)
          .eq('integration_type', 'doppus')
          .maybeSingle(),
        (supabase as any).from('cakto_orders')
          .select('created_at,paid_at,status')
          .eq('organization_id', orgId)
          .eq('provider', 'doppus')
          .order('created_at', { ascending: false })
          .limit(1)
          .maybeSingle(),
      ]);
      if (config.error) throw config.error;
      if (latest.error) throw latest.error;
      const settings = config.data?.settings ?? {};
      const lastReceivedAt = latest.data?.created_at ?? null;
      const ageMs = lastReceivedAt ? Date.now() - new Date(lastReceivedAt).getTime() : null;
      return {
        configured: Boolean(config.data?.is_configured),
        apiConfigured: Boolean(settings.api_client_id && settings.api_client_secret_encrypted),
        apiStatus: settings.api_status ?? null,
        apiLastSyncAt: settings.api_last_sync_at ?? null,
        lastReceivedAt,
        stale: Boolean(config.data?.is_configured && (!lastReceivedAt || (ageMs != null && ageMs > 24 * 60 * 60 * 1000))),
      };
    },
  });
}

export function useFinancialMetadata() {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['financial-metadata', profile?.organization_id],
    enabled: Boolean(profile?.organization_id),
    queryFn: async () => {
      const [categories, accounts] = await Promise.all([
        (supabase as any).from('financial_categories').select('id,name,direction,nature,color,system_key').eq('organization_id', profile!.organization_id).eq('is_active', true).order('name'),
        (supabase as any).from('financial_accounts').select('id,name,account_type,color,opening_balance,is_default').eq('organization_id', profile!.organization_id).eq('is_active', true).order('is_default', { ascending: false }),
      ]);
      if (categories.error) throw categories.error;
      if (accounts.error) throw accounts.error;
      return { categories: (categories.data ?? []) as FinancialCategory[], accounts: (accounts.data ?? []) as FinancialAccount[] };
    },
  });
}

export function useFinancialTransactions(start: string, end: string, status = 'all', direction = 'all') {
  const { profile } = useAuth();
  return useQuery({
    queryKey: ['financial-transactions', profile?.organization_id, start, end, status, direction],
    enabled: Boolean(profile?.organization_id),
    queryFn: async () => {
      let query = (supabase as any)
        .from('financial_transactions')
        .select('*,financial_categories(name,color),financial_accounts(name,color)')
        .eq('organization_id', profile!.organization_id)
        .gte('competence_date', start)
        .lte('competence_date', end)
        .order('competence_date', { ascending: false })
        .limit(500);
      if (status !== 'all') query = query.eq('status', status);
      if (direction !== 'all') query = query.eq('direction', direction);
      const { data, error } = await query;
      if (error) throw error;
      return (data ?? []) as FinancialTransaction[];
    },
  });
}

export interface CreateFinancialTransactionInput {
  direction: FinancialDirection;
  nature: FinancialNature;
  status: FinancialStatus;
  description: string;
  amount: number;
  competence_date: string;
  due_date?: string | null;
  account_id?: string | null;
  category_id?: string | null;
  counterparty?: string | null;
  notes?: string | null;
  repeat_months?: number;
}

export function useCreateFinancialTransaction() {
  const { profile, user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: CreateFinancialTransactionInput) => {
      if (!profile?.organization_id) throw new Error('Organização não encontrada.');
      const total = Math.max(1, Math.min(24, input.nature === 'fixed' ? Number(input.repeat_months ?? 1) : 1));
      const recurrenceGroupId = total > 1 ? crypto.randomUUID() : null;
      const { repeat_months: _repeatMonths, ...baseInput } = input;
      void _repeatMonths;
      const competenceBase = new Date(`${input.competence_date}T12:00:00`);
      const dueBase = new Date(`${input.due_date ?? input.competence_date}T12:00:00`);
      const rows = Array.from({ length: total }, (_, index) => {
        const competenceDate = format(addMonths(competenceBase, index), 'yyyy-MM-dd');
        const dueDate = format(addMonths(dueBase, index), 'yyyy-MM-dd');
        const status: FinancialStatus = index === 0 ? input.status : 'pending';
        return {
          ...baseInput,
          status,
          competence_date: competenceDate,
          due_date: dueDate,
          organization_id: profile.organization_id,
          created_by: user?.id ?? null,
          source: 'manual',
          paid_at: status === 'paid' ? new Date(`${competenceDate}T12:00:00`).toISOString() : null,
          recurrence_group_id: recurrenceGroupId,
          installment_current: total > 1 ? index + 1 : null,
          installment_total: total > 1 ? total : null,
        };
      });
      const { data, error } = await (supabase as any).from('financial_transactions').insert(rows).select();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financial-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['financial-transactions'] });
    },
  });
}

export function useSettleFinancialTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ id, paid }: { id: string; paid: boolean }) => {
      const { error } = await (supabase as any).from('financial_transactions').update({
        status: paid ? 'paid' : 'pending',
        paid_at: paid ? new Date().toISOString() : null,
      }).eq('id', id).in('source', ['manual', 'mia_action']);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financial-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['financial-transactions'] });
    },
  });
}

export function useDeleteFinancialTransaction() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await (supabase as any).from('financial_transactions').delete().eq('id', id).in('source', ['manual', 'mia_action']);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financial-dashboard'] });
      queryClient.invalidateQueries({ queryKey: ['financial-transactions'] });
    },
  });
}

export function useCreateFinancialAccount() {
  const { profile, user } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; account_type: string; opening_balance: number }) => {
      if (!profile?.organization_id) throw new Error('Organização não encontrada.');
      const { data, error } = await (supabase as any).from('financial_accounts').insert({
        organization_id: profile.organization_id,
        created_by: user?.id ?? null,
        name: input.name.trim(),
        account_type: input.account_type,
        opening_balance: input.opening_balance,
      }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financial-metadata'] });
      queryClient.invalidateQueries({ queryKey: ['financial-dashboard'] });
    },
  });
}

export function useCreateFinancialCategory() {
  const { profile } = useAuth();
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async (input: { name: string; direction: FinancialDirection; nature: FinancialNature }) => {
      if (!profile?.organization_id) throw new Error('Organização não encontrada.');
      const { data, error } = await (supabase as any).from('financial_categories').insert({
        organization_id: profile.organization_id,
        name: input.name.trim(),
        direction: input.direction,
        nature: input.nature,
      }).select().single();
      if (error) throw error;
      return data;
    },
    onSuccess: () => queryClient.invalidateQueries({ queryKey: ['financial-metadata'] }),
  });
}

export function useDeactivateFinancialMetadata() {
  const queryClient = useQueryClient();
  return useMutation({
    mutationFn: async ({ kind, id }: { kind: 'account' | 'category'; id: string }) => {
      const table = kind === 'account' ? 'financial_accounts' : 'financial_categories';
      const { error } = await (supabase as any).from(table).update({ is_active: false }).eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['financial-metadata'] });
      queryClient.invalidateQueries({ queryKey: ['financial-dashboard'] });
    },
  });
}
