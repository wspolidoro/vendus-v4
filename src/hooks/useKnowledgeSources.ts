import { useQuery, useMutation, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { Tables, TablesInsert, TablesUpdate } from '@/integrations/supabase/types';

type KnowledgeSource = Tables<'product_knowledge_sources'>;
type KnowledgeSourceInsert = TablesInsert<'product_knowledge_sources'>;
type KnowledgeSourceUpdate = TablesUpdate<'product_knowledge_sources'>;

const hasActiveProcessing = (sources?: KnowledgeSource[]) =>
  sources?.some((source) => ['pending', 'processing'].includes(source.processing_status || '')) ?? false;

async function processKnowledgeSource(sourceId: string, productId: string, force = false) {
  const { data, error } = await supabase.functions.invoke('process-knowledge-source', {
    body: { sourceType: 'file', sourceId, productId, force },
  });

  if (error) {
    const response = (error as { context?: Response }).context;
    if (response) {
      try {
        const details = await response.clone().json() as { error?: string };
        if (details.error) throw new Error(details.error);
      } catch (detailsError) {
        if (detailsError instanceof Error && detailsError.message !== 'Unexpected end of JSON input') {
          throw detailsError;
        }
      }
    }
    throw error;
  }
  if (!data?.success) throw new Error(data?.error || 'Falha ao processar arquivo');
  return data;
}

export function useKnowledgeSources(productId?: string) {
  return useQuery({
    queryKey: ['knowledge-sources', productId],
    queryFn: async () => {
      let query = supabase
        .from('product_knowledge_sources')
        .select('*')
        .order('created_at', { ascending: false });

      if (productId) {
        query = query.eq('product_id', productId);
      }

      const { data, error } = await query;
      if (error) throw error;
      return data as KnowledgeSource[];
    },
    enabled: !!productId,
    refetchInterval: (query) => hasActiveProcessing(query.state.data) ? 3000 : false,
  });
}

export function useKnowledgeSourcesByType(productId: string, sourceType: string) {
  return useQuery({
    queryKey: ['knowledge-sources', productId, sourceType],
    queryFn: async () => {
      const { data, error } = await supabase
        .from('product_knowledge_sources')
        .select('*')
        .eq('product_id', productId)
        .eq('source_type', sourceType)
        .order('created_at', { ascending: false });

      if (error) throw error;
      return data as KnowledgeSource[];
    },
    enabled: !!productId && !!sourceType,
    refetchInterval: (query) => hasActiveProcessing(query.state.data) ? 3000 : false,
  });
}

export function useKnowledgeSourceStats(productId: string) {
  return useQuery({
    queryKey: ['knowledge-sources-stats', productId],
    queryFn: async () => {
      const [knowledgeResult, catalogResult] = await Promise.all([
        supabase
          .from('product_knowledge_sources')
          .select('source_type, processing_status')
          .eq('product_id', productId)
          .eq('is_active', true),
        supabase
          .from('product_catalog_items')
          .select('id', { count: 'exact', head: true })
          .eq('product_id', productId)
          .eq('is_active', true),
      ]);

      if (knowledgeResult.error) throw knowledgeResult.error;
      if (catalogResult.error) throw catalogResult.error;

      const data = knowledgeResult.data;
      const catalog = catalogResult.count || 0;

      const stats = {
        file: 0,
        website: 0,
        youtube: 0,
        faq: 0,
        data: 0,
        training: 0,
        catalog,
        total: data?.length || 0,
        overviewTotal: (data?.length || 0) + catalog,
        completed: data?.filter(s => s.processing_status === 'completed').length || 0,
        processing: data?.filter(s => s.processing_status === 'processing').length || 0,
        failed: data?.filter(s => s.processing_status === 'failed').length || 0,
      };

      data?.forEach(source => {
        const type = source.source_type as keyof typeof stats;
        if (type in stats && typeof stats[type] === 'number') {
          (stats[type] as number)++;
        }
      });

      return stats;
    },
    enabled: !!productId,
  });
}

export function useCreateKnowledgeSource() {
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  return useMutation({
    mutationFn: async (source: Omit<KnowledgeSourceInsert, 'organization_id' | 'created_by'>) => {
      if (!profile?.organization_id) throw new Error('Organization not found');

      const { data, error } = await supabase
        .from('product_knowledge_sources')
        .insert({
          ...source,
          organization_id: profile.organization_id,
          created_by: profile.id,
        })
        .select()
        .single();

      if (error) throw error;

      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', data.product_id] });
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources-stats', data.product_id] });
    },
  });
}

export function useProcessKnowledgeSource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ sourceId, productId }: { sourceId: string; productId: string }) =>
      processKnowledgeSource(sourceId, productId, true),
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', variables.productId] });
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources-stats', variables.productId] });
    },
  });
}

export function useUpdateKnowledgeSource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, ...updates }: KnowledgeSourceUpdate & { id: string }) => {
      const { data, error } = await supabase
        .from('product_knowledge_sources')
        .update(updates)
        .eq('id', id)
        .select()
        .single();

      if (error) throw error;
      return data;
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', data.product_id] });
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources-stats', data.product_id] });
    },
  });
}

export function useDeleteKnowledgeSource() {
  const queryClient = useQueryClient();

  return useMutation({
    mutationFn: async ({ id, productId }: { id: string; productId: string }) => {
      const { error } = await supabase
        .from('product_knowledge_sources')
        .delete()
        .eq('id', id);

      if (error) throw error;
      return { productId };
    },
    onSuccess: (data) => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', data.productId] });
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources-stats', data.productId] });
    },
  });
}

export function useUploadKnowledgeDocument() {
  const queryClient = useQueryClient();
  const { profile } = useAuth();

  return useMutation({
    mutationFn: async ({ 
      file, 
      productId, 
      title, 
      description 
    }: { 
      file: File; 
      productId: string; 
      title: string; 
      description?: string;
    }) => {
      if (!profile?.organization_id) throw new Error('Organization not found');

      // Upload file to storage
      const fileExt = file.name.split('.').pop();
      // A primeira pasta DEVE ser a organização (exigido pelas policies do bucket)
      const fileName = `${profile.organization_id}/${productId}/${crypto.randomUUID()}.${fileExt}`;

      const { error: uploadError } = await supabase.storage
        .from('product-documents')
        .upload(fileName, file);

      if (uploadError) throw uploadError;

      const { data: { publicUrl } } = supabase.storage
        .from('product-documents')
        .getPublicUrl(fileName);

      // Create knowledge source record
      const { data, error } = await supabase
        .from('product_knowledge_sources')
        .insert({
          product_id: productId,
          organization_id: profile.organization_id,
          source_type: 'file',
          title,
          description,
          file_url: publicUrl,
          file_type: file.type,
          file_size: file.size,
          processing_status: 'pending',
          created_by: profile.id,
        })
        .select()
        .single();

      if (error) throw error;

      try {
        await processKnowledgeSource(data.id, productId);
      } catch (processError) {
        const message = processError instanceof Error ? processError.message : 'Falha ao processar arquivo';
        await supabase
          .from('product_knowledge_sources')
          .update({ processing_status: 'failed', processing_error: message })
          .eq('id', data.id);
        throw processError;
      }

      return data;
    },
    onSettled: (_data, _error, variables) => {
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources', variables.productId] });
      queryClient.invalidateQueries({ queryKey: ['knowledge-sources-stats', variables.productId] });
    },
  });
}
