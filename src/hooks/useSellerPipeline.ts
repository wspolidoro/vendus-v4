import { useEffect, useMemo, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useMyPermissions } from '@/hooks/useUserPermissions';
import { loadPipelineSession } from '@/hooks/usePipelineSession';

export interface SellerPipelineFilters {
  search: string;
  minValue: number | null;
  dateFrom: Date | null;
  dateTo: Date | null;
  temperature: 'all' | 'hot' | 'warm' | 'cold';
  origin: string;
  assigneeId: string;
  customFieldKey: string;
  customFieldValue: string;
  sortBy: 'created_at' | 'deal_value' | 'last_contact_at';
  sortDirection: 'asc' | 'desc';
}

function last30Days(): Date {
  const d = new Date();
  d.setDate(d.getDate() - 30);
  d.setHours(0, 0, 0, 0);
  return d;
}

export const defaultSellerFilters = (): SellerPipelineFilters => ({
  search: '', minValue: null, dateFrom: last30Days(), dateTo: null,
  temperature: 'all', origin: 'all', assigneeId: 'all',
  customFieldKey: '', customFieldValue: '', sortBy: 'last_contact_at', sortDirection: 'desc',
});

export function useSellerPipelineFilters(productId = '') {
  const [filters, setFilters] = useState<SellerPipelineFilters>(() => loadPipelineSession(productId, defaultSellerFilters()).filters);

  useEffect(() => {
    setFilters(loadPipelineSession(productId, defaultSellerFilters()).filters);
  }, [productId]);

  useEffect(() => {
    if (!productId) return;
    try {
      const key = `seller:pipeline:${productId}`;
      const current = JSON.parse(sessionStorage.getItem(key) || '{}');
      sessionStorage.setItem(key, JSON.stringify({ ...current, filters }));
    } catch { /* storage unavailable */ }
  }, [filters, productId]);

  const updateFilter = <K extends keyof SellerPipelineFilters>(key: K, value: SellerPipelineFilters[K]) => {
    setFilters((prev) => ({ ...prev, [key]: value }));
  };
  const clearFilters = () => setFilters(defaultSellerFilters());
  const hasActiveFilters = useMemo(() => (
    filters.search !== '' || filters.minValue !== null || filters.dateTo !== null ||
    filters.temperature !== 'all' || filters.origin !== 'all' || filters.assigneeId !== 'all' ||
    filters.customFieldValue !== '' || filters.sortBy !== 'last_contact_at' || filters.sortDirection !== 'desc'
  ), [filters]);
  const activeFilterCount = useMemo(() => [
    filters.search, filters.minValue !== null, filters.dateTo, filters.temperature !== 'all',
    filters.origin !== 'all', filters.assigneeId !== 'all', filters.customFieldValue,
    filters.sortBy !== 'last_contact_at' || filters.sortDirection !== 'desc',
  ].filter(Boolean).length, [filters]);

  return { filters, updateFilter, clearFilters, hasActiveFilters, activeFilterCount };
}

export interface SellerLead {
  id: string;
  name: string;
  email: string | null;
  phone: string | null;
  company: string | null;
  temperature: 'hot' | 'warm' | 'cold' | null;
  current_stage_id: string | null;
  assigned_to: string | null;
  created_at: string;
  last_contact_at: string | null;
  deal_value: number | null;
  cadence_day: number | null;
  source: string | null;
  lead_origin: string | null;
  utm_source: string | null;
  organization_id: string;
  product_id: string | null;
  assignee: { id: string; full_name: string | null; avatar_url: string | null; email: string | null } | null;
  cadence?: { name: string; current_step: number; total_steps: number; next_run_at: string | null } | null;
}

export function useSellerLeads(productId: string, filters: SellerPipelineFilters, organizationId?: string) {
  const { user } = useAuth();
  const { data: perms } = useMyPermissions();
  const canSeeAll = !!perms?.view_all_kanban_cards;

  return useQuery({
    queryKey: ['seller-pipeline-leads', productId, organizationId, user?.id, canSeeAll, filters],
    queryFn: async () => {
      let query = supabase.from('leads').select(`
        id, name, email, phone, company, temperature, current_stage_id, assigned_to,
        created_at, last_contact_at, deal_value, cadence_day, source, lead_origin,
        utm_source, organization_id, product_id,
        assignee:profiles!leads_assigned_to_fkey(id, full_name, avatar_url, email)
      `).eq('product_id', productId);
      if (organizationId) query = query.eq('organization_id', organizationId);
      if (!canSeeAll && user?.id) query = query.or(`assigned_to.eq.${user.id},assigned_to.is.null`);
      if (canSeeAll && filters.assigneeId !== 'all') {
        query = filters.assigneeId === 'unassigned' ? query.is('assigned_to', null) : query.eq('assigned_to', filters.assigneeId);
      }
      if (filters.search) {
        const s = filters.search.replace(/[%,]/g, '');
        query = query.or(`name.ilike.%${s}%,email.ilike.%${s}%,company.ilike.%${s}%,phone.ilike.%${s}%`);
      }
      if (filters.temperature !== 'all') query = query.eq('temperature', filters.temperature);
      if (filters.origin !== 'all') {
        const origin = filters.origin.replace(/[%,]/g, '');
        query = query.or(`lead_origin.eq.${origin},utm_source.eq.${origin},source.eq.${origin}`);
      }
      if (filters.minValue !== null) query = query.gte('deal_value', filters.minValue);
      if (filters.dateFrom) query = query.gte('created_at', filters.dateFrom.toISOString());
      if (filters.dateTo) {
        const end = new Date(filters.dateTo); end.setHours(23, 59, 59, 999);
        query = query.lte('created_at', end.toISOString());
      }
      if (filters.customFieldKey && filters.customFieldValue) {
        const value = filters.customFieldValue.replace(/[%,]/g, '');
        query = query.ilike(`metadata->custom_fields->>${filters.customFieldKey}`, `%${value}%`);
      }
      const ascending = filters.sortDirection === 'asc';
      query = filters.sortBy === 'last_contact_at'
        ? query.order('last_contact_at', { ascending, nullsFirst: false }).order('created_at', { ascending })
        : query.order(filters.sortBy, { ascending });
      const { data, error } = await query.limit(2000);
      if (error) throw error;
      return (data || []) as unknown as SellerLead[];
    },
    enabled: !!productId && !!organizationId,
  });
}

export function useSellerLeadCadences(leads: SellerLead[]) {
  const leadIds = useMemo(() => leads.map(lead => lead.id), [leads]);
  return useQuery({
    queryKey: ['seller-pipeline-cadences', leadIds],
    queryFn: async () => {
      if (!leadIds.length) return {} as Record<string, SellerLead['cadence']>;
      const { data: enrollments, error } = await supabase.from('cadence_enrollments')
        .select('id, lead_id, cadence_id, current_step_index, cadences(name)')
        .in('lead_id', leadIds).eq('status', 'active');
      if (error) throw error;
      const cadenceIds = [...new Set((enrollments || []).map((item: any) => item.cadence_id))];
      const enrollmentIds = (enrollments || []).map((item: any) => item.id);
      const [{ data: steps }, { data: runs }] = await Promise.all([
        cadenceIds.length ? supabase.from('cadence_steps').select('cadence_id').in('cadence_id', cadenceIds) : Promise.resolve({ data: [] }),
        enrollmentIds.length ? supabase.from('cadence_step_runs').select('enrollment_id, scheduled_at').in('enrollment_id', enrollmentIds).eq('status', 'scheduled').order('scheduled_at') : Promise.resolve({ data: [] }),
      ]);
      const totalByCadence = (steps || []).reduce<Record<string, number>>((acc, step: any) => { acc[step.cadence_id] = (acc[step.cadence_id] || 0) + 1; return acc; }, {});
      const nextByEnrollment = new Map<string, string>();
      (runs || []).forEach((run: any) => { if (!nextByEnrollment.has(run.enrollment_id)) nextByEnrollment.set(run.enrollment_id, run.scheduled_at); });
      return (enrollments || []).reduce<Record<string, SellerLead['cadence']>>((acc, enrollment: any) => {
        acc[enrollment.lead_id] = { name: enrollment.cadences?.name || 'Cadência', current_step: (enrollment.current_step_index || 0) + 1, total_steps: totalByCadence[enrollment.cadence_id] || 0, next_run_at: nextByEnrollment.get(enrollment.id) || null };
        return acc;
      }, {});
    },
    enabled: leadIds.length > 0,
    staleTime: 30_000,
  });
}
