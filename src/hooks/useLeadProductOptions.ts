import { useQuery } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';

// CRM assignments use the organization's available businesses, including drafts.
// Publication controls the sales material; it is not an is_active flag.
export function useLeadProductOptions(organizationId: string | null | undefined, enabled: boolean) {
  return useQuery({
    queryKey: ['lead-product-options', organizationId],
    enabled: enabled && !!organizationId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('products')
        .select('id, name')
        .eq('organization_id', organizationId!)
        .or('status.neq.archived,status.is.null')
        .order('name', { ascending: true });
      if (error) throw error;
      return data;
    },
  });
}
