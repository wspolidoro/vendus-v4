import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { CaktoScope } from './useCaktoCredentials';

export type PaymentProvider = 'tucapay' | 'cakto' | 'doppus' | 'hotmart' | 'kiwify' | 'manual';

export interface CaktoOrder {
  id: string;
  scope: CaktoScope;
  organization_id: string | null;
  provider: PaymentProvider;
  cakto_id: string;
  cakto_ref_id: string | null;
  status: string;
  type: string | null;
  payment_method: string | null;
  amount: number | null;
  base_amount: number | null;
  discount: number | null;
  customer_name: string | null;
  customer_email: string | null;
  product_name: string | null;
  product_image: string | null;
  paid_at: string | null;
  created_at_cakto: string | null;
  synced_at: string;
  assigned_to: string | null;
  lead_id: string | null;
  cakto_offer_slug?: string | null;
  product_cakto_id?: string | null;
  customer_phone?: string | null;
  customer_document?: string | null;
  raw_payload?: any;
  created_at?: string;
}

export interface CaktoSummary {
  totalRevenue: number;
  paidCount: number;
  refundedCount: number;
  pendingCount: number;
  ticketAvg: number;
}

export interface CaktoOrdersFilters {
  status?: string;
  search?: string;
  from?: string;
  to?: string;
  provider?: PaymentProvider | 'all';
}

export function useCaktoOrders(scope: CaktoScope, filters: CaktoOrdersFilters = {}) {
  return useQuery({
    queryKey: ['cakto-orders', scope, filters],
    queryFn: async () => {
      let q = supabase.from('cakto_orders').select('*').eq('scope', scope).order('paid_at', { ascending: false, nullsFirst: false }).limit(200);
      if (filters.status && filters.status !== 'all') q = q.eq('status', filters.status);
      if (filters.provider && filters.provider !== 'all') q = q.eq('provider', filters.provider);
      if (filters.search) q = q.or(`customer_name.ilike.%${filters.search}%,customer_email.ilike.%${filters.search}%,cakto_ref_id.ilike.%${filters.search}%,product_name.ilike.%${filters.search}%`);
      if (filters.from) q = q.gte('paid_at', filters.from);
      if (filters.to) q = q.lte('paid_at', filters.to);
      const { data, error } = await q;
      if (error) throw error;
      return (data as unknown as CaktoOrder[]) ?? [];
    },
  });
}

export function useCaktoSummary(scope: CaktoScope) {
  return useQuery({
    queryKey: ['cakto-summary', scope],
    queryFn: async () => {
      const { data, error } = await supabase.functions.invoke('cakto-proxy', {
        body: { action: 'get_summary', scope },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data as CaktoSummary;
    },
  });
}

/** Summary calculado direto do banco (pedidos persistidos), agregando todos os providers ou um específico. */
export function usePaymentsSummary(scope: CaktoScope, provider: PaymentProvider | 'all' = 'all') {
  return useQuery({
    queryKey: ['payments-summary', scope, provider],
    queryFn: async (): Promise<CaktoSummary> => {
      let q = supabase.from('cakto_orders').select('status, amount, provider').eq('scope', scope).limit(5000);
      if (provider !== 'all') q = q.eq('provider', provider);
      const { data, error } = await q;
      if (error) throw error;
      const rows = (data ?? []) as Array<{ status: string; amount: number | null }>;
      let totalRevenue = 0, paidCount = 0, refundedCount = 0, pendingCount = 0;
      for (const r of rows) {
        const amt = Number(r.amount ?? 0);
        if (r.status === 'paid') { totalRevenue += amt; paidCount++; }
        else if (r.status === 'refunded' || r.status === 'chargeback') refundedCount++;
        else if (r.status === 'pending' || r.status === 'waiting_payment') pendingCount++;
      }
      const ticketAvg = paidCount > 0 ? totalRevenue / paidCount : 0;
      return { totalRevenue, paidCount, refundedCount, pendingCount, ticketAvg };
    },
  });
}

export function useSyncCaktoOrders(scope: CaktoScope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async () => {
      const { data, error } = await supabase.functions.invoke('cakto-proxy', {
        body: { action: 'sync_orders', scope },
      });
      if (error) throw error;
      if (data?.error) throw new Error(data.error);
      return data as { synced: number };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cakto-orders', scope] });
      qc.invalidateQueries({ queryKey: ['cakto-summary', scope] });
      qc.invalidateQueries({ queryKey: ['cakto-credentials', scope] });
    },
  });
}

export interface PaymentSourceSyncResult {
  synced: number;
  providers: Array<{ provider: string; synced: number; ok: boolean; message?: string }>;
  warnings: string[];
}

/**
 * Sincroniza as fontes que oferecem consulta por API. O webhook segue sendo o
 * caminho em tempo real; esta rotina é a rede de segurança para recuperar
 * eventos perdidos sem fazer uma fonte derrubar as demais.
 */
export function useSyncPaymentSources(scope: CaktoScope) {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (): Promise<PaymentSourceSyncResult> => {
      const calls = [
        { provider: 'cakto', promise: supabase.functions.invoke('cakto-proxy', { body: { action: 'sync_orders', scope } }) },
        ...(scope === 'organization'
          ? [{ provider: 'doppus', promise: supabase.functions.invoke('doppus-api', { body: { action: 'sync_orders', days: 7 } }) }]
          : []),
      ];
      const settled = await Promise.all(calls.map(async ({ provider, promise }) => {
        try {
          const { data, error } = await promise;
          if (error) throw error;
          if (data?.error) throw new Error(data.error);
          return { provider, synced: Number(data?.synced ?? 0), ok: true as const };
        } catch (error: any) {
          return { provider, synced: 0, ok: false as const, message: error?.message ?? `Falha ao sincronizar ${provider}` };
        }
      }));
      const succeeded = settled.filter((item) => item.ok);
      const warnings = settled.filter((item) => !item.ok).map((item) => `${item.provider}: ${item.message}`);
      if (!succeeded.length) throw new Error(warnings.join(' · ') || 'Nenhuma fonte pôde ser sincronizada.');
      return {
        synced: succeeded.reduce((sum, item) => sum + item.synced, 0),
        providers: settled,
        warnings,
      };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['cakto-orders', scope] });
      qc.invalidateQueries({ queryKey: ['cakto-summary', scope] });
      qc.invalidateQueries({ queryKey: ['payments-summary', scope] });
      qc.invalidateQueries({ queryKey: ['financial-dashboard'] });
      qc.invalidateQueries({ queryKey: ['financial-transactions'] });
      qc.invalidateQueries({ queryKey: ['doppus-financial-health'] });
    },
  });
}
