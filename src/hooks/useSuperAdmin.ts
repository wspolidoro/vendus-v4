import { useQuery, useMutation, useQueryClient, type UseQueryResult } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import type { Database } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { getPublicAppUrl } from '@/lib/publicUrl';

// Check if user is super admin
export function useIsSuperAdmin() {
  const { user } = useAuth();
  
  return useQuery({
    queryKey: ['is-super-admin', user?.id],
    queryFn: async () => {
      if (!user?.id) return false;
      
      const { data, error } = await supabase
        .rpc('is_super_admin', { _user_id: user.id });
      
      if (error) {
        console.error('Error checking super admin status:', error);
        return false;
      }
      
      return data || false;
    },
    enabled: !!user?.id,
  });
}

// Platform settings hook
export function usePlatformSettings() {
  return useQuery({
    queryKey: ['platform-settings'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('platform_settings')
        .select('*')
        .limit(1)
        .single();
      
      if (error) throw error;
      return data;
    },
  });
}

export function useUpdatePlatformSettings() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (
      settings: Database['public']['Tables']['platform_settings']['Update'],
    ) => {
      const { data: existing } = await supabase
        .from('platform_settings')
        .select('id')
        .limit(1)
        .single();

      if (existing) {
        const { data: updated, error } = await supabase
          .from('platform_settings')
          .update(settings)
          .eq('id', existing.id)
          .select('*')
          .maybeSingle();
        if (error) throw error;
        return updated;
      }
      return null;
    },
    onSuccess: (updated) => {
      // Limpa o cache local antigo (placeholder visual) para não voltar ao estado anterior
      try {
        localStorage.removeItem('platform-branding-cache-v1');
      } catch {
        // ignore
      }

      // Semeia imediatamente o resultado na query canônica de branding
      // para que Logo, Login, favicon, cores etc. atualizem na mesma sessão
      // sem precisar de refresh manual.
      if (updated) {
        try {
          localStorage.setItem(
            'platform-branding-cache-v1',
            JSON.stringify(updated)
          );
        } catch {
          // ignore
        }
        queryClient.setQueryData(['platform-branding'], updated);
      }

      queryClient.invalidateQueries({ queryKey: ['platform-settings'] });
      queryClient.invalidateQueries({ queryKey: ['platform-branding'] });
      // Refetch ativo garante que qualquer dado derivado no servidor
      // (defaults, triggers, etc.) entre na UI imediatamente.
      queryClient.refetchQueries({ queryKey: ['platform-branding'] });
    },
  });
}

// Platform email settings hook
export function usePlatformEmailSettings() {
  return useQuery({
    queryKey: ['platform-email-settings'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('platform_email_settings')
        .select('*')
        .limit(1)
        .maybeSingle();

      if (error) throw error;
      return data;
    },
  });
}

export function useUpdatePlatformEmailSettings() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (settings: {
      provider?: string;
      sender_email?: string | null;
      sender_name?: string | null;
      sender_domain?: string | null;
      from_domain?: string | null;
      domain_validated_at?: string | null;
      smtp_host?: string;
      smtp_port?: number;
      reminder_days_before?: number;
      reminder_on_due_date?: boolean;
      alert_days_after?: number;
      suspend_days_after?: number;
    }) => {
      const { data: existing } = await supabase
        .from('platform_email_settings')
        .select('id')
        .limit(1)
        .maybeSingle();

      if (existing) {
        const { error } = await supabase
          .from('platform_email_settings')
          .update(settings)
          .eq('id', existing.id);
        if (error) throw error;
      } else {
        // Em cópias novas (Remix) a tabela pode estar vazia — cria a linha base.
        const { error } = await supabase
          .from('platform_email_settings')
          .insert(settings);
        if (error) throw error;
      }
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['platform-email-settings'] });
    },
  });
}


// Organizations management
export function useAllOrganizations() {
  return useQuery({
    queryKey: ['all-organizations'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('organizations')
        .select(`
          *,
          subscriptions (*)
        `)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
  });
}

export interface OrganizationDetailProfile {
  id: string;
  full_name: string | null;
  email: string | null;
  avatar_url: string | null;
  organization_id: string | null;
  membership_role: Database['public']['Enums']['app_role'];
  membership_is_default: boolean;
  membership_created_at: string;
  is_active_in_organization: boolean;
  user_roles: { user_id: string; role: Database['public']['Enums']['app_role'] }[];
}

type OrganizationRow = Database['public']['Tables']['organizations']['Row'];
type SubscriptionRow = Database['public']['Tables']['subscriptions']['Row'];
type PlatformPlanRow = Database['public']['Tables']['platform_plans']['Row'];

export type OrganizationDetail = OrganizationRow & {
  subscriptions: SubscriptionRow[];
  platform_plans: Pick<PlatformPlanRow, 'id' | 'name' | 'slug' | 'price_monthly'> | null;
  profiles: OrganizationDetailProfile[];
};

export function useOrganizationDetails(
  orgId: string | null,
): UseQueryResult<OrganizationDetail | null, Error> {
  return useQuery<OrganizationDetail | null, Error>({
    queryKey: ['organization-details', orgId],
    queryFn: async () => {
      if (!orgId) return null;
      
      // A empresa ativa do perfil não define membership. A listagem usa
      // user_organizations como fonte de verdade multiempresa.
      const { data: org, error: orgError } = await supabase
        .from('organizations')
        .select(`
          *,
          subscriptions (*),
          platform_plans:platform_plans!organizations_plan_id_fkey (
            id, name, slug, price_monthly
          )
        `)
        .eq('id', orgId)
        .single();
      
      if (orgError) throw orgError;
      
      const { data: memberships, error: membershipError } = await supabase
        .from('user_organizations')
        .select('user_id, role, is_default, created_at')
        .eq('organization_id', orgId);
      if (membershipError) throw membershipError;

      const userIds = (memberships || []).map((membership) => membership.user_id);
      let profiles: Array<{
        id: string;
        full_name: string | null;
        email: string | null;
        avatar_url: string | null;
        organization_id: string | null;
      }> = [];
      if (userIds.length > 0) {
        const { data, error } = await supabase
          .from('profiles')
          .select('id, full_name, email, avatar_url, organization_id')
          .in('id', userIds);
        if (error) throw error;
        profiles = data || [];
      }

      const profilesById = new Map(profiles.map((profile) => [profile.id, profile]));
      const organizationProfiles: OrganizationDetailProfile[] = (memberships || [])
        .map((membership) => {
          const profile = profilesById.get(membership.user_id);
          if (!profile) return null;
          return {
            ...profile,
            membership_role: membership.role,
            membership_is_default: membership.is_default,
            membership_created_at: membership.created_at,
            is_active_in_organization: profile.organization_id === orgId,
            // Compatibilidade temporária com os componentes existentes.
            user_roles: [{ user_id: profile.id, role: membership.role }],
          };
        })
        .filter((profile) => profile !== null);

      // A relação é 1:1 no schema atual, então o Supabase retorna um objeto.
      // Normalizamos para array para manter o contrato já consumido pela tela.
      const subscriptions = org.subscriptions
        ? (Array.isArray(org.subscriptions) ? org.subscriptions : [org.subscriptions])
        : [];

      const organizationDetail: OrganizationDetail = {
        ...org,
        subscriptions,
        profiles: organizationProfiles,
      };
      return organizationDetail;
    },
    enabled: !!orgId,
  });
}

export function useUpdateOrganization() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({
      id,
      ...updates
    }: { id: string } & Database['public']['Tables']['organizations']['Update']) => {
      const { error } = await supabase
        .from('organizations')
        .update(updates)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-organizations'] });
      queryClient.invalidateQueries({ queryKey: ['organization-details'] });
      queryClient.invalidateQueries({ queryKey: ['all-subscriptions'] });
    },
  });
}

export function useArchiveOrganization() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ organizationId, reason }: { organizationId: string; reason?: string }) => {
      const { data, error } = await supabase.functions.invoke(
        'delete-organization',
        { body: { organization_id: organizationId, action: 'archive', reason } }
      );
      if (error) throw error;
      if (data && data.ok === false) throw new Error(data.error || 'Falha ao arquivar');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-organizations'] });
      queryClient.invalidateQueries({ queryKey: ['all-subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['platform-stats'] });
    },
  });
}

export function useRestoreOrganization() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async (organizationId: string) => {
      const { data, error } = await supabase.functions.invoke('delete-organization', {
        body: { organization_id: organizationId, action: 'restore' },
      });
      if (error) throw error;
      if (data && data.ok === false) throw new Error(data.error || 'Falha ao restaurar');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-organizations'] });
      queryClient.invalidateQueries({ queryKey: ['organization-details'] });
      queryClient.invalidateQueries({ queryKey: ['all-subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['platform-stats'] });
    },
  });
}

// Subscriptions management
export function useAllSubscriptions() {
  return useQuery({
    queryKey: ['all-subscriptions'],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('subscriptions')
        .select(`
          *,
          organizations (id, name, email, status)
        `)
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
  });
}

export function useUpdateSubscription() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({
      id,
      ...updates
    }: { id: string } & Database['public']['Tables']['subscriptions']['Update']) => {
      const { error } = await supabase
        .from('subscriptions')
        .update(updates)
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['all-organizations'] });
    },
  });
}

export function useCreateSubscription() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (subscription: {
      organization_id: string;
      plan_type: string;
      price_monthly: number;
      billing_cycle?: string;
      current_period_start?: string;
      current_period_end?: string;
      plan_id?: string | null;
    }) => {
      const { error } = await supabase
        .from('subscriptions')
        .upsert(subscription, { onConflict: 'organization_id' });
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-subscriptions'] });
      queryClient.invalidateQueries({ queryKey: ['all-organizations'] });
    },
  });
}

// Billing history
export function useBillingHistory(orgId?: string) {
  return useQuery({
    queryKey: ['billing-history', orgId],
    queryFn: async () => {
      let query = supabase
        .from('billing_history')
        .select(`
          *,
          organizations (name)
        `)
        .order('created_at', { ascending: false });
      
      if (orgId) {
        query = query.eq('organization_id', orgId);
      }
      
      const { data, error } = await query;
      if (error) throw error;
      return data;
    },
  });
}

// Audit logs
export function useAuditLogs(limit = 50) {
  return useQuery({
    queryKey: ['audit-logs', limit],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('platform_audit_logs')
        .select(`
          *,
          profiles:actor_id (full_name, email)
        `)
        .order('created_at', { ascending: false })
        .limit(limit);
      
      if (error) throw error;
      return data;
    },
  });
}

export function useCreateAuditLog() {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (log: {
      action: string;
      entity_type?: string;
      entity_id?: string;
      metadata?: Database['public']['Tables']['platform_audit_logs']['Insert']['metadata'];
    }) => {
      const { error } = await supabase
        .from('platform_audit_logs')
        .insert({
          action: log.action,
          entity_type: log.entity_type,
          entity_id: log.entity_id,
          metadata: log.metadata,
          actor_id: user?.id,
        });
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['audit-logs'] });
    },
  });
}

// Dashboard stats
export function useSuperAdminStats() {
  return useQuery({
    queryKey: ['super-admin-stats'],
    queryFn: async () => {
      const { count: orgsCount } = await supabase
        .from('organizations')
        .select('*', { count: 'exact', head: true });

      const { count: usersCount } = await supabase
        .from('profiles')
        .select('*', { count: 'exact', head: true });

      const { data: subscriptions } = await supabase
        .from('subscriptions')
        .select('price_monthly, status, plan_type');

      const activeSubscriptions = subscriptions?.filter(s => s.status === 'active') || [];
      const mrr = activeSubscriptions.reduce((sum, s) => sum + (Number(s.price_monthly) || 0), 0);

      const { count: leadsCount } = await supabase
        .from('leads')
        .select('*', { count: 'exact', head: true });

      const { data: deals } = await supabase
        .from('deals')
        .select('deal_value');
      const totalDealsValue = deals?.reduce((sum, d) => sum + (Number(d.deal_value) || 0), 0) || 0;

      // Distribuição dinâmica baseada nos planos reais cadastrados
      const [plansRes, orgsRes] = await Promise.all([
        supabase
          .from('platform_plans')
          .select('id, name, slug, display_order')
          .eq('is_active', true)
          .order('display_order'),
        supabase
          .from('organizations')
          .select('plan_id'),
      ]);

      const planList = (plansRes.data || []) as Array<{ id: string; name: string; slug: string; display_order: number }>;
      const orgs = (orgsRes.data || []) as Array<{ plan_id: string | null }>;

      const PALETTE = ['#9ca3af', '#3b82f6', '#10b981', '#8b5cf6', '#f59e0b', '#ef4444', '#06b6d4', '#ec4899'];
      const colorFor = (slug: string) => {
        let h = 0;
        for (let i = 0; i < slug.length; i++) h = (h * 31 + slug.charCodeAt(i)) >>> 0;
        return PALETTE[h % PALETTE.length];
      };

      const planDistribution = planList.map((p) => ({
        id: p.id,
        name: p.name,
        slug: p.slug,
        color: colorFor(p.slug),
        count: orgs.filter((o) => o.plan_id === p.id).length,
      }));

      const unassignedCount = orgs.filter((o) => !o.plan_id).length;
      if (unassignedCount > 0) {
        planDistribution.push({
          id: 'unassigned',
          name: 'Sem plano',
          slug: 'unassigned',
          color: '#6b7280',
          count: unassignedCount,
        });
      }

      return {
        organizations: orgsCount || 0,
        users: usersCount || 0,
        activeSubscriptions: activeSubscriptions.length,
        mrr,
        arr: mrr * 12,
        leads: leadsCount || 0,
        totalDealsValue,
        planDistribution,
      };
    },
  });
}

// Create organization
export function useCreateOrganization() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (org: {
      name: string;
      email: string;
      cnpj?: string | null;
      phone?: string | null;
      max_users?: number;
      max_products?: number;
      status?: string;
      plan_id?: string | null;
      features?: Database['public']['Tables']['organizations']['Insert']['features'];
    }) => {
      const { data, error } = await supabase
        .from('organizations')
        .insert(org)
        .select()
        .single();
      
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['all-organizations'] });
      queryClient.invalidateQueries({ queryKey: ['super-admin-stats'] });
    },
  });
}

// All users across organizations
export function useAllUsers() {
  return useQuery({
    queryKey: ['all-users'],
    queryFn: async () => {
      // Buscar profiles primeiro (evita erro 300 de múltiplos relacionamentos)
      const { data: profiles, error: profilesError } = await supabase
        .from('profiles')
        .select('*')
        .order('created_at', { ascending: false });
      
      if (profilesError) {
        console.error('Error fetching profiles:', profilesError);
        throw profilesError;
      }
      if (!profiles || profiles.length === 0) return [];
      
      // Buscar organizações (apenas se houver org_ids válidos)
      const orgIds = [...new Set(profiles.map(p => p.organization_id).filter(Boolean))] as string[];
      let organizations: { id: string; name: string }[] = [];
      
      if (orgIds.length > 0) {
        const { data: orgsData, error: orgsError } = await supabase
          .from('organizations')
          .select('id, name')
          .in('id', orgIds);
        
        if (orgsError) {
          console.error('Error fetching organizations:', orgsError);
        } else {
          organizations = orgsData || [];
        }
      }
      
      // Buscar roles
      const userIds = profiles.map(p => p.id);
      let roles: { user_id: string; role: string }[] = [];
      
      if (userIds.length > 0) {
        const { data: rolesData, error: rolesError } = await supabase
          .from('user_roles')
          .select('user_id, role')
          .in('user_id', userIds);
        
        if (rolesError) {
          console.error('Error fetching roles:', rolesError);
        } else {
          roles = rolesData || [];
        }
      }
      
      // Mapear tudo
      return profiles.map(profile => ({
        ...profile,
        organizations: organizations.find(o => o.id === profile.organization_id) || null,
        user_roles: roles.filter(r => r.user_id === profile.id) || []
      }));
    },
    staleTime: 1000 * 30, // 30 segundos
  });
}

// Update user role (Super Admin)
export function useUpdateUserRole() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ userId, organizationId, newRole }: {
      userId: string;
      organizationId: string;
      newRole: 'admin' | 'manager' | 'seller';
    }) => {
      const { data, error } = await supabase.rpc('update_organization_member_role', {
        p_user_id: userId,
        p_organization_id: organizationId,
        p_role: newRole,
      });
      if (error) throw error;
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-details'] });
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
    },
  });
}

// Remove somente o vínculo da empresa; a identidade Auth é global e permanece.
export function useRemoveUserFromOrganization() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ userId, organizationId }: { userId: string; organizationId: string }) => {
      const { data, error } = await supabase.functions.invoke('delete-team-member', {
        body: { user_id: userId, organization_id: organizationId },
      });
      if (error) throw error;
      if (data?.ok === false) throw new Error(data.error || 'Falha ao remover vínculo');
      return data;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['organization-details'] });
      queryClient.invalidateQueries({ queryKey: ['all-users'] });
    },
  });
}

// Create invitation for organization (Super Admin)
export function useCreateOrganizationInvitation() {
  const queryClient = useQueryClient();
  const { user } = useAuth();
  
  return useMutation({
    mutationFn: async ({ 
      email, 
      role, 
      organizationId 
    }: {
      email: string;
      role: 'admin' | 'manager' | 'seller';
      organizationId: string;
    }) => {
      // Verificar se já existe convite pendente
      const { data: existing } = await supabase
        .from('team_invitations')
        .select('id')
        .eq('email', email.toLowerCase())
        .eq('organization_id', organizationId)
        .eq('status', 'pending')
        .maybeSingle();
      
      if (existing) {
        throw new Error('Já existe um convite pendente para este email');
      }
      
      // Criar convite
      const { data, error } = await supabase
        .from('team_invitations')
        .insert({
          email: email.toLowerCase(),
          role,
          organization_id: organizationId,
          invited_by: user?.id,
        })
        .select()
        .single();
      
      if (error) throw error;
      
      // Buscar nome da organização para o email
      const { data: org } = await supabase
        .from('organizations')
        .select('name')
        .eq('id', organizationId)
        .single();
      
      // Enviar email de convite
      await supabase.functions.invoke('send-invite-email', {
        body: {
          email: email.toLowerCase(),
          inviteLink: `${getPublicAppUrl()}/aceitar-convite?token=${data.token}`,
          role,
          organizationName: org?.name,
          invitedByName: 'Super Admin',
        },
      });
      
      return data;
    },
    onSuccess: (_, { organizationId }) => {
      queryClient.invalidateQueries({ queryKey: ['organization-details', organizationId] });
      queryClient.invalidateQueries({ queryKey: ['organization-invitations', organizationId] });
    },
  });
}

// List pending invitations for organization
export function useOrganizationInvitations(orgId: string | null) {
  return useQuery({
    queryKey: ['organization-invitations', orgId],
    queryFn: async () => {
      if (!orgId) return [];
      
      const { data, error } = await supabase
        .from('team_invitations')
        .select('*')
        .eq('organization_id', orgId)
        .eq('status', 'pending')
        .order('created_at', { ascending: false });
      
      if (error) throw error;
      return data;
    },
    enabled: !!orgId,
  });
}

// Delete/cancel an invitation
export function useDeleteOrganizationInvitation() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async ({ invitationId, organizationId }: { invitationId: string; organizationId: string }) => {
      const { error } = await supabase
        .from('team_invitations')
        .delete()
        .eq('id', invitationId);
      
      if (error) throw error;
      return { organizationId };
    },
    onSuccess: (result) => {
      queryClient.invalidateQueries({ queryKey: ['organization-invitations', result.organizationId] });
    },
  });
}

// Resend invitation email
export function useResendOrganizationInvitation() {
  return useMutation({
    mutationFn: async ({ 
      invitation, 
      organizationName 
    }: { 
      invitation: { id: string; email: string; role: string; token: string };
      organizationName: string;
    }) => {
      await supabase.functions.invoke('send-invite-email', {
        body: {
          email: invitation.email,
          inviteLink: `${getPublicAppUrl()}/aceitar-convite?token=${invitation.token}`,
          role: invitation.role,
          organizationName,
          invitedByName: 'Super Admin',
        },
      });
      return invitation;
    },
  });
}
