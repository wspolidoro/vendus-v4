import { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { FunctionsHttpError, FunctionsFetchError } from '@supabase/supabase-js';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Loader2, MessageSquarePlus, Smartphone, Cloud, ChevronDown } from 'lucide-react';
import { toast } from 'sonner';

declare global {
  interface Window {
    FB?: {
      init: (params: Record<string, unknown>) => void;
      login: (cb: (res: any) => void, opts: Record<string, unknown>) => void;
    };
    fbAsyncInit?: () => void;
  }
}

interface EmbeddedConfig {
  enabled: boolean;
  app_id: string;
  graph_version: string;
  config_id: string;
}

interface Props {
  organizationId: string;
  onConnected?: (connectionId?: string) => void;
  className?: string;
}

let fbSdkPromise: Promise<void> | null = null;
let fbInitializedAppId: string | null = null;

function loadFacebookSdk(appId: string, version: string): Promise<void> {
  if (typeof window === 'undefined') return Promise.reject(new Error('Window unavailable'));
  if (window.FB && fbInitializedAppId === appId) return Promise.resolve();
  if (window.FB) {
    window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
    fbInitializedAppId = appId;
    return Promise.resolve();
  }
  if (!fbSdkPromise) {
    fbSdkPromise = new Promise<void>((resolve, reject) => {
      window.fbAsyncInit = () => {
        if (!window.FB) {
          reject(new Error('Facebook SDK não inicializou.'));
          return;
        }
        window.FB.init({ appId, autoLogAppEvents: true, xfbml: false, version });
        fbInitializedAppId = appId;
        resolve();
      };
      const existing = document.getElementById('facebook-jssdk');
      if (existing) return;
      const script = document.createElement('script');
      script.id = 'facebook-jssdk';
      script.src = 'https://connect.facebook.net/en_US/sdk.js';
      script.async = true;
      script.defer = true;
      script.onerror = () => {
        fbSdkPromise = null;
        reject(new Error('Não foi possível carregar o SDK do Facebook. Verifique bloqueadores de anúncio.'));
      };
      document.body.appendChild(script);
    });
  }
  return fbSdkPromise;
}

async function extractEdgeError(e: unknown): Promise<string> {
  if (e instanceof FunctionsHttpError) {
    try {
      const b = await e.context.json();
      return b?.error || b?.detail || b?.message || e.message;
    } catch {
      return e.message;
    }
  }
  if (e instanceof FunctionsFetchError || (e as any)?.name === 'FunctionsFetchError') {
    return 'Edge Function "meta-whatsapp-embedded-complete" não implantada no Supabase.';
  }
  return e instanceof Error ? e.message : String(e);
}

export function MetaWhatsAppEmbeddedButton({ organizationId, onConnected, className }: Props) {
  const qc = useQueryClient();
  const [config, setConfig] = useState<EmbeddedConfig | null>(null);
  const [busyMode, setBusyMode] = useState<'cloud_api' | 'coex' | null>(null);

  const sessionDataRef = useRef<{
    waba_id?: string;
    phone_number_id?: string;
    business_id?: string;
    event?: string;
  }>({});

  useEffect(() => {
    let active = true;
    (async () => {
      try {
        const { data, error } = await supabase.functions.invoke('meta-whatsapp-embedded-complete', {
          method: 'GET' as any,
        });
        if (!error && data && active) {
          setConfig(data as EmbeddedConfig);
          return;
        }
      } catch {
        /* fallback below */
      }

      // Fallback leve lendo platform_settings diretamente (se a função ainda não foi implantada)
      try {
        const { data: ps } = await supabase
          .from('platform_settings' as any)
          .select('meta_oauth_app_id, meta_oauth_graph_version, meta_oauth_enabled, meta_wa_embedded_config_id')
          .limit(1)
          .maybeSingle();
        if (ps && active) {
          setConfig({
            enabled: !!(ps as any).meta_oauth_enabled && !!(ps as any).meta_wa_embedded_config_id,
            app_id: String((ps as any).meta_oauth_app_id ?? ''),
            graph_version: String((ps as any).meta_oauth_graph_version ?? 'v21.0'),
            config_id: String((ps as any).meta_wa_embedded_config_id ?? ''),
          });
        }
      } catch {
        /* ignore */
      }
    })();
    return () => {
      active = false;
    };
  }, []);

  // Ouve o evento postMessage do Embedded Signup da Meta (sessionInfoVersion 3)
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (
        event.origin !== 'https://www.facebook.com' &&
        event.origin !== 'https://web.facebook.com'
      ) {
        return;
      }
      try {
        const data = typeof event.data === 'string' ? JSON.parse(event.data) : event.data;
        if (data?.type !== 'WA_EMBEDDED_SIGNUP') return;
        const ev = String(data.event ?? '');
        if (
          ev === 'FINISH' ||
          ev === 'FINISH_ONLY_WABA' ||
          ev === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING'
        ) {
          sessionDataRef.current = {
            waba_id: data?.data?.waba_id ? String(data.data.waba_id) : undefined,
            phone_number_id: data?.data?.phone_number_id ? String(data.data.phone_number_id) : undefined,
            business_id: data?.data?.business_id ? String(data.data.business_id) : undefined,
            event: ev,
          };
        } else if (ev === 'CANCEL') {
          console.info('[WA Embedded Signup] Usuário cancelou na etapa:', data?.data?.current_step);
        } else if (ev === 'ERROR') {
          console.error('[WA Embedded Signup] Erro retornado pela Meta:', data?.data?.error_message);
        }
      } catch {
        /* ignore non-JSON messages */
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, []);

  if (!config?.enabled || !config.app_id || !config.config_id) {
    return null;
  }

  const startSignup = async (mode: 'cloud_api' | 'coex') => {
    setBusyMode(mode);
    sessionDataRef.current = {};

    try {
      await loadFacebookSdk(config.app_id, config.graph_version || 'v21.0');
      if (!window.FB) throw new Error('Facebook SDK indisponível.');

      const extras: Record<string, unknown> = {
        setup: {},
        sessionInfoVersion: '3',
      };
      if (mode === 'coex') {
        extras.featureType = 'whatsapp_business_app_onboarding';
      }

      window.FB.login(
        (response: any) => {
          const code = response?.authResponse?.code;
          if (!code) {
            setBusyMode(null);
            toast.info('Conexão com a Meta cancelada.');
            return;
          }

          (async () => {
            try {
              // Pequena espera para garantir que o postMessage da sessão já chegou
              await new Promise((r) => setTimeout(r, 350));
              const sess = sessionDataRef.current;
              const resolvedMode =
                sess.event === 'FINISH_WHATSAPP_BUSINESS_APP_ONBOARDING' ? 'coex' : mode;

              const { data, error } = await supabase.functions.invoke(
                'meta-whatsapp-embedded-complete',
                {
                  body: {
                    organization_id: organizationId,
                    code,
                    waba_id: sess.waba_id,
                    phone_number_id: sess.phone_number_id,
                    business_id: sess.business_id,
                    mode: resolvedMode,
                  },
                },
              );
              if (error) throw error;
              if ((data as any)?.error) throw new Error((data as any).error);

              qc.invalidateQueries({ queryKey: ['meta-wa-connections'] });
              qc.invalidateQueries({ queryKey: ['meta-wa-templates'] });
              toast.success(
                resolvedMode === 'coex'
                  ? 'WhatsApp Business App (Coexistência) conectado com sucesso!'
                  : 'WhatsApp Oficial (Cloud API) conectado com sucesso!',
              );
              onConnected?.((data as any)?.connection_id);
            } catch (err) {
              toast.error(await extractEdgeError(err));
            } finally {
              setBusyMode(null);
            }
          })();
        },
        {
          config_id: config.config_id,
          response_type: 'code',
          override_default_response_type: true,
          extras,
        },
      );
    } catch (err) {
      setBusyMode(null);
      toast.error(await extractEdgeError(err));
    }
  };

  const isBusy = busyMode !== null;

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button disabled={isBusy} className={className} variant="default">
          {isBusy ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <MessageSquarePlus className="h-4 w-4 mr-2" />
          )}
          {busyMode === 'coex'
            ? 'Conectando Coexistência...'
            : busyMode === 'cloud_api'
              ? 'Conectando Cloud API...'
              : 'Conectar WhatsApp Oficial'}
          <ChevronDown className="h-4 w-4 ml-2 opacity-70" />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80">
        <DropdownMenuItem onClick={() => startSignup('coex')} className="flex items-start gap-3 py-2.5 cursor-pointer">
          <Smartphone className="h-4 w-4 mt-0.5 text-emerald-600 shrink-0" />
          <div>
            <div className="font-medium text-sm">WhatsApp Business App (Coexistência / Coex)</div>
            <div className="text-xs text-muted-foreground">
              Continue usando o app no celular e sincronize mensagens aqui via QR Code oficial da Meta.
            </div>
          </div>
        </DropdownMenuItem>
        <DropdownMenuItem onClick={() => startSignup('cloud_api')} className="flex items-start gap-3 py-2.5 cursor-pointer">
          <Cloud className="h-4 w-4 mt-0.5 text-blue-600 shrink-0" />
          <div>
            <div className="font-medium text-sm">WhatsApp Cloud API (Número dedicado)</div>
            <div className="text-xs text-muted-foreground">
              Conecte um número novo ou migre um número para operar 100% na API Oficial da Meta.
            </div>
          </div>
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

