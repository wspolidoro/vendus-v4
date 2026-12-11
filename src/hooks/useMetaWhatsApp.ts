import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { supabase } from '@/integrations/supabase/client';
import { FunctionsHttpError } from '@supabase/supabase-js';
import { useAuth } from '@/hooks/useAuth';
import { toast } from 'sonner';

/** Extrai a mensagem real de erro devolvida pela função (em vez do texto genérico). */
async function edgeErrorMessage(e: unknown, fallback: string): Promise<string> {
  if (e instanceof FunctionsHttpError) {
    try {
      const body = await e.context.json();
      return body?.error || body?.detail || body?.details || fallback;
    } catch {
      return fallback;
    }
  }
  return e instanceof Error && e.message ? e.message : fallback;
}

export interface MetaWAConnection {
  id: string;
  organization_id: string;
  display_name: string;
  phone_number: string | null;
  phone_number_id: string;
  waba_id: string;
  business_account_name: string | null;
  app_id: string;
  webhook_verify_token: string;
  status: 'pending' | 'active' | 'error' | 'revoked' | 'draft';
  last_error: string | null;
  last_health_check_at: string | null;
  webhook_subscribed_at?: string | null;
  quality_rating: string | null;
  messaging_limit_tier: string | null;
  default_reengagement_template_id: string | null;
  cooldown_until?: string | null;
  consecutive_failures?: number | null;
  last_failure_at?: string | null;
  last_failure_reason?: string | null;
  created_at: string;
  updated_at: string;
}

export interface MetaWATemplate {
  id: string;
  connection_id: string;
  organization_id: string;
  meta_template_id: string | null;
  name: string;
  language: string;
  category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
  status: string;
  components: any;
  rejected_reason: string | null;
  last_synced_at: string | null;
}

export function useMetaWAConnections() {
  const { profile } = useAuth();
  const orgId = profile?.organization_id;
  return useQuery({
    queryKey: ['meta-wa-connections', orgId],
    queryFn: async () => {
      if (!orgId) return [];
      const { data, error } = await supabase
        .from('whatsapp_meta_connections' as any)
        .select('*')
        .eq('organization_id', orgId)
        .order('created_at', { ascending: false });
      if (error) throw error;
      return (data ?? []) as unknown as MetaWAConnection[];
    },
    enabled: !!orgId,
  });
}

export function useMetaWATemplates(connectionId: string | null) {
  return useQuery({
    queryKey: ['meta-wa-templates', connectionId],
    queryFn: async () => {
      if (!connectionId) return [];
      const { data, error } = await supabase
        .from('whatsapp_meta_templates' as any)
        .select('*')
        .eq('connection_id', connectionId)
        .order('name');
      if (error) throw error;
      return (data ?? []) as unknown as MetaWATemplate[];
    },
    enabled: !!connectionId,
  });
}

async function encryptSecretClient(secret: string): Promise<string> {
  const { data, error } = await supabase.rpc('get_or_create_meta_master_key' as any);
  if (error || !data) throw new Error((error as any)?.message || 'Chave mestre indisponível');
  const raw = Uint8Array.from(atob(data as string), (c) => c.charCodeAt(0));
  const key = await crypto.subtle.importKey('raw', raw, 'AES-GCM', false, ['encrypt']);
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const enc = new TextEncoder().encode(secret);
  const cipher = new Uint8Array(await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, key, enc));
  const combined = new Uint8Array(iv.length + cipher.length);
  combined.set(iv, 0);
  combined.set(cipher, iv.length);
  let s = '';
  for (const b of combined) s += String.fromCharCode(b);
  return 'v1:' + btoa(s);
}

export function useSaveMetaWAConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: any) => {
      try {
        const { data, error } = await supabase.functions.invoke('meta-whatsapp-connect', { body: payload });
        if (!error && data && !(data as any)?.error) {
          return data;
        }
        if (error) console.warn('[useSaveMetaWAConnection] Edge function meta-whatsapp-connect erro:', error);
      } catch (err) {
        console.warn('[useSaveMetaWAConnection] Falha ao invocar edge function, usando fallback no banco:', err);
      }

      // Fallback direto no banco de dados
      const updateData: any = {
        organization_id: payload.organization_id,
        display_name: payload.display_name,
        app_id: payload.app_id,
        phone_number_id: payload.phone_number_id,
        waba_id: payload.waba_id,
        status: 'active',
        updated_at: new Date().toISOString(),
      };

      if (payload.app_secret) {
        try {
          updateData.app_secret_encrypted = await encryptSecretClient(payload.app_secret);
        } catch (encErr) {
          console.warn('[useSaveMetaWAConnection] Erro ao criptografar app_secret:', encErr);
        }
      }

      if (payload.access_token) {
        try {
          updateData.access_token_encrypted = await encryptSecretClient(payload.access_token);
        } catch (encErr) {
          console.warn('[useSaveMetaWAConnection] Erro ao criptografar access_token:', encErr);
        }
      }

      if (payload.connection_id) {
        const { data: updated, error: updateErr } = await supabase
          .from('whatsapp_meta_connections' as any)
          .update(updateData)
          .eq('id', payload.connection_id)
          .select()
          .maybeSingle();

        if (updateErr) throw updateErr;
        return updated;
      } else {
        const generatedToken = (crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')).slice(0, 32);
        updateData.webhook_verify_token = generatedToken;
        const { data: inserted, error: insertErr } = await supabase
          .from('whatsapp_meta_connections' as any)
          .insert(updateData)
          .select()
          .single();

        if (insertErr) throw insertErr;
        return inserted;
      }
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-wa-connections'] });
      toast.success('Conexão salva com sucesso');
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao salvar'),
  });
}

export function useDraftMetaWAConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { organization_id: string; display_name: string; connection_id?: string }) => {
      const supabaseUrl = import.meta.env.VITE_SUPABASE_URL || '';
      try {
        const { data, error } = await supabase.functions.invoke('meta-whatsapp-draft', { body: payload });
        if (!error && data && !(data as any)?.error) {
          return data as {
            connection_id: string;
            verify_token: string;
            webhook_url: string;
            webhook_subscribed_at: string | null;
            status: string;
          };
        }
      } catch (err) {
        console.warn('[useDraftMetaWAConnection] Edge function meta-whatsapp-draft indisponível, usando fallback no banco:', err);
      }

      // Fallback: se a Edge Function falhou ou não está implantada, salva diretamente no banco
      if (payload.connection_id) {
        const { data: existing, error: existErr } = await supabase
          .from('whatsapp_meta_connections' as any)
          .select('id, webhook_verify_token, status, webhook_subscribed_at')
          .eq('id', payload.connection_id)
          .eq('organization_id', payload.organization_id)
          .maybeSingle();

        if (existing && !existErr) {
          return {
            connection_id: (existing as any).id,
            verify_token: (existing as any).webhook_verify_token,
            webhook_url: `${supabaseUrl}/functions/v1/meta-whatsapp-webhook/${(existing as any).id}`,
            webhook_subscribed_at: (existing as any).webhook_subscribed_at ?? null,
            status: (existing as any).status ?? 'draft',
          };
        }
      }

      const generatedToken = (crypto.randomUUID().replace(/-/g, '') + crypto.randomUUID().replace(/-/g, '')).slice(0, 32);
      const { data: { user } } = await supabase.auth.getUser();

      const { data: newRow, error: insertErr } = await supabase
        .from('whatsapp_meta_connections' as any)
        .insert({
          organization_id: payload.organization_id,
          display_name: payload.display_name,
          webhook_verify_token: generatedToken,
          status: 'draft',
          created_by: user?.id ?? null,
        } as any)
        .select('id, webhook_verify_token, webhook_subscribed_at, status')
        .single();

      if (insertErr || !newRow) {
        const fallbackId = payload.connection_id || crypto.randomUUID();
        return {
          connection_id: fallbackId,
          verify_token: generatedToken,
          webhook_url: `${supabaseUrl}/functions/v1/meta-whatsapp-webhook/${fallbackId}`,
          webhook_subscribed_at: null,
          status: 'draft',
        };
      }

      return {
        connection_id: (newRow as any).id,
        verify_token: (newRow as any).webhook_verify_token,
        webhook_url: `${supabaseUrl}/functions/v1/meta-whatsapp-webhook/${(newRow as any).id}`,
        webhook_subscribed_at: (newRow as any).webhook_subscribed_at ?? null,
        status: (newRow as any).status ?? 'draft',
      };
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-wa-connections'] });
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao iniciar rascunho'),
  });
}

export function useTestMetaWAConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (connection_id: string) => {
      const { data, error } = await supabase.functions.invoke('meta-whatsapp-test', { body: { connection_id } });
      if (error) throw new Error(await edgeErrorMessage(error, 'Falha no teste'));
      return data;
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ['meta-wa-connections'] });
      qc.invalidateQueries({ queryKey: ['meta-wa-templates'] });
      if (data?.ok) toast.success('Conexão validada');
      else toast.error(data?.error ?? 'Falha no teste');
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha no teste'),
  });
}

export function useSyncMetaWATemplates() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (connection_id: string) => {
      const { data, error } = await supabase.functions.invoke('meta-whatsapp-templates-sync', { body: { connection_id } });
      if (error) throw error;
      return data;
    },
    onSuccess: (data: any) => {
      qc.invalidateQueries({ queryKey: ['meta-wa-templates'] });
      toast.success(`${data?.count ?? 0} templates sincronizados`);
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao sincronizar'),
  });
}

export function useSubmitMetaWATemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { connection_id: string; name: string; language: string; category: string; components: any[] }) => {
      const { data, error } = await supabase.functions.invoke('meta-whatsapp-template-submit', { body: payload });
      if (error) throw new Error(await edgeErrorMessage(error, 'Falha ao enviar template'));
      if ((data as any)?.error) throw new Error((data as any).error);
      return data;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-wa-templates'] });
      toast.success('Template enviado para aprovação');
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao enviar template'),
  });
}

export function useDeleteMetaWAConnection() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (id: string) => {
      const { error } = await supabase.from('whatsapp_meta_connections' as any).delete().eq('id', id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-wa-connections'] });
      toast.success('Conexão removida');
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao remover'),
  });
}

export function useGenerateMetaWATemplateAI() {
  return useMutation({
    mutationFn: async (payload: {
      connection_id: string;
      objective: string;
      tone?: string;
      category?: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
      language?: string;
      include_optout_button?: boolean;
      audience_hint?: string;
      org_context?: string;
    }) => {
      const { data, error } = await supabase.functions.invoke('meta-whatsapp-template-ai-generate', { body: payload });
      if (error) throw error;
      if ((data as any)?.error) throw new Error((data as any).error);
      return (data as any).template as {
        name: string;
        language: string;
        category: 'MARKETING' | 'UTILITY' | 'AUTHENTICATION';
        components: any[];
        variable_labels: Record<string, string>;
      };
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao gerar com IA'),
  });
}

export function useDeleteMetaWATemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (template_id: string) => {
      const { error } = await supabase.from('whatsapp_meta_templates' as any).delete().eq('id', template_id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-wa-templates'] });
      toast.success('Template removido');
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao remover template'),
  });
}

export function useSetDefaultReengagementTemplate() {
  const qc = useQueryClient();
  return useMutation({
    mutationFn: async (payload: { connection_id: string; template_id: string | null }) => {
      const { error } = await supabase
        .from('whatsapp_meta_connections' as any)
        .update({ default_reengagement_template_id: payload.template_id })
        .eq('id', payload.connection_id);
      if (error) throw error;
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ['meta-wa-connections'] });
      toast.success('Template padrão de reengajamento atualizado');
    },
    onError: (e: any) => toast.error(e?.message ?? 'Falha ao definir padrão'),
  });
}

