import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { Tables } from '@/integrations/supabase/types';
import { useAuth } from './useAuth';
import { useNotificationSettings } from './useNotificationSettings';

type Notification = Tables<'notifications'>;

/**
 * Escopo por empresa: quem escolheu "somente a empresa logada" só vê
 * notificações da empresa ativa (ou antigas, sem empresa registrada).
 */
function useNotificationOrgScope() {
  const { user, profile } = useAuth();
  const { data: settings } = useNotificationSettings(user?.id);
  const scope = settings?.push_org_scope ?? 'current';
  const orgId = profile?.organization_id ?? null;
  return { restrictToOrg: scope !== 'all' && !!orgId, orgId };
}

export function useNotifications(userId: string) {
  const { restrictToOrg, orgId } = useNotificationOrgScope();

  return useQuery({
    queryKey: ['notifications', userId, restrictToOrg ? orgId : 'all'],
    queryFn: async () => {
      let query = supabase
        .from('notifications')
        .select('*')
        .eq('user_id', userId);

      if (restrictToOrg && orgId) {
        query = query.or(`organization_id.eq.${orgId},organization_id.is.null`);
      }

      const { data, error } = await query
        .order('created_at', { ascending: false })
        .limit(50);

      if (error) throw error;
      return data as Notification[];
    },
    enabled: !!userId
  });
}

export function useUnreadNotificationsCount(userId: string) {
  const { restrictToOrg, orgId } = useNotificationOrgScope();

  return useQuery({
    queryKey: ['notifications', 'unread', userId, restrictToOrg ? orgId : 'all'],
    queryFn: async () => {
      let query = supabase
        .from('notifications')
        .select('*', { count: 'exact', head: true })
        .eq('user_id', userId)
        .eq('is_read', false);

      if (restrictToOrg && orgId) {
        query = query.or(`organization_id.eq.${orgId},organization_id.is.null`);
      }

      const { count, error } = await query;

      if (error) throw error;
      return count ?? 0;
    },
    enabled: !!userId
  });
}

export function useMarkNotificationRead() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });
}

export function useMarkAllNotificationsRead() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (userId: string) => {
      const { error } = await supabase
        .from('notifications')
        .update({ is_read: true })
        .eq('user_id', userId)
        .eq('is_read', false);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });
}

export function useDeleteNotification() {
  const queryClient = useQueryClient();
  
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase
        .from('notifications')
        .delete()
        .eq('id', id);
      
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['notifications'] });
    }
  });
}
