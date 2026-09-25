import { useEffect, useMemo, useState } from 'react';
import { useMutation, useQuery, useQueryClient } from '@tanstack/react-query';
import { CheckCircle2, Copy, ExternalLink, KeyRound, Loader2, Plus, Trash2, Webhook } from 'lucide-react';
import { toast } from 'sonner';
import { supabase } from '@/integrations/supabase/client';
import type { Json } from '@/integrations/supabase/types';
import { useAuth } from '@/hooks/useAuth';
import { useProducts } from '@/hooks/useProducts';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';

type TucaPayProductMapping = {
  id: string;
  tucapay_product_id: string;
  tucapay_product_name: string;
  internal_product_id: string;
  checkout_url?: string;
};

type TucaPaySettings = {
  dashboard_url?: string;
  webhook_secret?: string;
  products?: TucaPayProductMapping[];
};

const TUCA_REPOSITORY = 'https://github.com/guigascruz25/tucapay-fusion';
const TUCA_EVENTS = [
  'purchase.approved',
  'purchase.failed',
  'purchase.refunded',
  'purchase.chargeback',
  'pix.generated',
  'boleto.generated',
  'checkout.abandoned',
  'subscription.created',
  'subscription.overdue',
  'subscription.cancelled',
];

export function TucaPayConfigManager() {
  const { profile } = useAuth();
  const orgId = profile?.organization_id ?? null;
  const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
  const queryClient = useQueryClient();
  const { data: internalProducts = [] } = useProducts();

  const { data: settingsRow, isLoading } = useQuery({
    queryKey: ['tucapay-settings', orgId],
    enabled: !!orgId,
    queryFn: async () => {
      const { data, error } = await supabase
        .from('integration_settings')
        .select('settings, is_configured, last_verified_at')
        .eq('organization_id', orgId!)
        .eq('integration_type', 'tucapay')
        .maybeSingle();
      if (error) throw error;
      return data;
    },
  });

  const settings = (settingsRow?.settings ?? {}) as TucaPaySettings;
  const mappings = settings.products ?? [];
  const [dashboardUrl, setDashboardUrl] = useState('');
  const [webhookSecretDraft, setWebhookSecretDraft] = useState('');

  useEffect(() => {
    setDashboardUrl(settings.dashboard_url ?? '');
  }, [settings.dashboard_url]);

  const saveSettings = useMutation({
    mutationFn: async (patch: Partial<TucaPaySettings>) => {
      if (!orgId) throw new Error('Organização não identificada');
      const merged: TucaPaySettings = { ...settings, ...patch };
      const { error } = await supabase.from('integration_settings').upsert(
        {
          organization_id: orgId,
          integration_type: 'tucapay',
          settings: merged as unknown as Json,
          is_configured: !!merged.webhook_secret && (merged.products?.length ?? 0) > 0,
          last_verified_at: new Date().toISOString(),
        },
        { onConflict: 'organization_id,integration_type' },
      );
      if (error) throw error;
    },
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ['tucapay-settings', orgId] });
      queryClient.invalidateQueries({ queryKey: ['all-integration-settings', orgId] });
    },
    onError: (error: Error) => toast.error(error.message || 'Não foi possível salvar a integração'),
  });

  const webhookUrl = useMemo(() => {
    if (!orgId || !supabaseUrl) return '';
    const query = new URLSearchParams({ org: orgId });
    return `${supabaseUrl}/functions/v1/tucapay-webhook?${query}`;
  }, [orgId, supabaseUrl]);

  const copy = async (value: string, message: string) => {
    await navigator.clipboard.writeText(value);
    toast.success(message);
  };

  const saveMapping = async (mapping: TucaPayProductMapping) => {
    const next = [...mappings];
    const index = next.findIndex((item) => item.id === mapping.id);
    if (index >= 0) next[index] = mapping;
    else next.push(mapping);
    await saveSettings.mutateAsync({ products: next });

    if (mapping.checkout_url) {
      const product = internalProducts.find((item) => item.id === mapping.internal_product_id);
      const existingLinks = product?.external_links && typeof product.external_links === 'object' && !Array.isArray(product.external_links)
        ? product.external_links as Record<string, Json>
        : {};
      const { error } = await supabase
        .from('products')
        .update({
          external_links: {
            ...existingLinks,
            checkout: mapping.checkout_url,
            checkout_provider: 'tucapay',
          },
        })
        .eq('id', mapping.internal_product_id);
      if (error) throw error;
      queryClient.invalidateQueries({ queryKey: ['products'] });
      queryClient.invalidateQueries({ queryKey: ['product', mapping.internal_product_id] });
    }

    toast.success('Produto Tuca Pay vinculado');
  };

  const removeMapping = async (id: string) => {
    await saveSettings.mutateAsync({ products: mappings.filter((item) => item.id !== id) });
    toast.success('Vínculo removido');
  };

  if (isLoading) {
    return <div className="flex justify-center py-12"><Loader2 className="h-7 w-7 animate-spin text-muted-foreground" /></div>;
  }

  const connected = !!settings.webhook_secret && mappings.length > 0;

  return (
    <div className="space-y-5">
      <div className="flex items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-lg font-semibold">Tuca Pay</h3>
            <Badge variant="outline" className={connected ? 'border-emerald-600 text-emerald-600' : 'border-amber-600 text-amber-600'}>
              {connected ? <CheckCircle2 className="mr-1 h-3 w-3" /> : <Webhook className="mr-1 h-3 w-3" />}
              {connected ? 'Conectado' : 'Configuração pendente'}
            </Badge>
          </div>
          <p className="text-sm text-muted-foreground">
            Receba vendas do gateway próprio, vincule produtos e acione o pós-venda do CRM.
          </p>
        </div>
        <Button variant="ghost" size="icon" asChild>
          <a href={TUCA_REPOSITORY} target="_blank" rel="noreferrer" title="Abrir código do Tuca Pay">
            <ExternalLink className="h-4 w-4" />
          </a>
        </Button>
      </div>

      <Tabs defaultValue="connection">
        <TabsList className="grid w-full grid-cols-3">
          <TabsTrigger value="connection">Conexão</TabsTrigger>
          <TabsTrigger value="products">Produtos</TabsTrigger>
          <TabsTrigger value="webhook">Webhook</TabsTrigger>
        </TabsList>

        <TabsContent value="connection" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Instância Tuca Pay</CardTitle>
              <CardDescription>O endereço serve como atalho para o painel. Nenhuma chave do Pagar.me é exposta ao CRM.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="space-y-1.5">
                <Label htmlFor="tucapay-dashboard-url">URL do painel ou domínio do Tuca Pay</Label>
                <Input
                  id="tucapay-dashboard-url"
                  value={dashboardUrl}
                  onChange={(event) => setDashboardUrl(event.target.value)}
                  placeholder="https://app.tucapay.com"
                />
              </div>
              <div className="flex justify-end gap-2">
                {settings.dashboard_url && (
                  <Button variant="outline" asChild>
                    <a href={settings.dashboard_url} target="_blank" rel="noreferrer">Abrir painel <ExternalLink className="ml-2 h-4 w-4" /></a>
                  </Button>
                )}
                <Button
                  disabled={saveSettings.isPending}
                  onClick={async () => {
                    await saveSettings.mutateAsync({ dashboard_url: dashboardUrl.trim() });
                    toast.success('Instância salva');
                  }}
                >
                  {saveSettings.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Salvar
                </Button>
              </div>
            </CardContent>
          </Card>

          <Alert>
            <KeyRound className="h-4 w-4" />
            <AlertTitle>Integração sem chave do adquirente</AlertTitle>
            <AlertDescription>
              O CRM recebe somente os eventos necessários. As credenciais Pagar.me continuam isoladas no backend do Tuca Pay.
            </AlertDescription>
          </Alert>
        </TabsContent>

        <TabsContent value="products" className="space-y-3 pt-4">
          {mappings.map((mapping) => (
            <Card key={mapping.id}>
              <CardContent className="flex items-start justify-between gap-3 p-4">
                <div className="min-w-0">
                  <p className="font-medium">{mapping.tucapay_product_name || mapping.tucapay_product_id}</p>
                  <p className="text-xs text-muted-foreground">ID Tuca Pay: <code>{mapping.tucapay_product_id || 'por nome'}</code></p>
                  <p className="text-xs text-muted-foreground">
                    CRM: {internalProducts.find((product) => product.id === mapping.internal_product_id)?.name ?? mapping.internal_product_id}
                  </p>
                  {mapping.checkout_url && (
                    <a href={mapping.checkout_url} target="_blank" rel="noreferrer" className="mt-1 inline-flex items-center text-xs text-primary hover:underline">
                      Abrir checkout <ExternalLink className="ml-1 h-3 w-3" />
                    </a>
                  )}
                </div>
                <Button variant="ghost" size="icon" className="text-destructive" onClick={() => removeMapping(mapping.id)}>
                  <Trash2 className="h-4 w-4" />
                </Button>
              </CardContent>
            </Card>
          ))}

          <NewTucaPayMapping products={internalProducts} busy={saveSettings.isPending} onSave={saveMapping} />
        </TabsContent>

        <TabsContent value="webhook" className="space-y-4 pt-4">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Endpoint assinado</CardTitle>
              <CardDescription>Cadastre a URL no Tuca Pay e valide cada entrega com assinatura HMAC. O segredo nunca fica na URL.</CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <div className="space-y-1.5">
                <Label>1. URL de destino</Label>
                <div className="flex gap-2">
                  <Input value={webhookUrl} readOnly className="font-mono text-xs" />
                  <Button variant="outline" size="icon" onClick={() => copy(webhookUrl, 'URL copiada')}>
                    <Copy className="h-4 w-4" />
                  </Button>
                </div>
                <p className="text-xs text-muted-foreground">Use esta URL em Tuca Pay → Integrações → Webhooks.</p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="tucapay-signing-secret">2. Segredo de assinatura do Tuca Pay</Label>
                <Input
                  id="tucapay-signing-secret"
                  type="password"
                  autoComplete="new-password"
                  value={webhookSecretDraft}
                  onChange={(event) => setWebhookSecretDraft(event.target.value)}
                  placeholder={settings.webhook_secret ? 'Configurado — cole outro para substituir' : 'tuca_whsec_...'}
                />
                <p className="text-xs text-muted-foreground">
                  Depois de criar o webhook no Tuca Pay, copie o segredo exibido uma única vez e cole aqui.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3">
                <Badge variant="outline" className={settings.webhook_secret ? 'border-emerald-600 text-emerald-600' : 'border-amber-600 text-amber-600'}>
                  {settings.webhook_secret ? 'Assinatura configurada' : 'Aguardando segredo'}
                </Badge>
                <Button
                  disabled={saveSettings.isPending || webhookSecretDraft.trim().length < 24}
                  onClick={async () => {
                    await saveSettings.mutateAsync({ webhook_secret: webhookSecretDraft.trim() });
                    setWebhookSecretDraft('');
                    toast.success(settings.webhook_secret ? 'Segredo de assinatura atualizado' : 'Assinatura do Tuca Pay ativada');
                  }}
                >
                  {saveSettings.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  {settings.webhook_secret ? 'Atualizar segredo' : 'Ativar assinatura'}
                </Button>
              </div>

              <div>
                <p className="mb-2 text-xs font-medium text-muted-foreground">Eventos aceitos</p>
                <div className="flex flex-wrap gap-1.5">
                  {TUCA_EVENTS.map((event) => <Badge key={event} variant="secondary" className="font-mono text-[10px]">{event}</Badge>)}
                </div>
              </div>
              <Alert>
                <Webhook className="h-4 w-4" />
                <AlertTitle>Proteção contra fraude e duplicidade</AlertTitle>
                <AlertDescription>
                  A assinatura usa o corpo original e expira em cinco minutos. Entregas repetidas não executam novamente o pós-venda. URLs antigas com segredo continuam aceitas para migração; substitua-as pela URL limpa acima após cadastrar o segredo de assinatura.
                </AlertDescription>
              </Alert>
            </CardContent>
          </Card>
        </TabsContent>
      </Tabs>
    </div>
  );
}

function NewTucaPayMapping({
  products,
  busy,
  onSave,
}: {
  products: Array<{ id: string; name: string }>;
  busy: boolean;
  onSave: (mapping: TucaPayProductMapping) => Promise<void>;
}) {
  const [externalId, setExternalId] = useState('');
  const [externalName, setExternalName] = useState('');
  const [internalId, setInternalId] = useState('');
  const [checkoutUrl, setCheckoutUrl] = useState('');
  const valid = internalId && (externalId.trim() || externalName.trim());

  return (
    <Card className="border-dashed">
      <CardHeader>
        <CardTitle className="flex items-center gap-2 text-base"><Plus className="h-4 w-4" /> Vincular produto</CardTitle>
        <CardDescription>Use o ID gravado em <code>metadata.product_id</code>. O nome funciona como fallback para cobranças avulsas.</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label>ID do produto no Tuca Pay</Label>
            <Input value={externalId} onChange={(event) => setExternalId(event.target.value)} placeholder="UUID do produto" />
          </div>
          <div className="space-y-1.5">
            <Label>Nome no Tuca Pay</Label>
            <Input value={externalName} onChange={(event) => setExternalName(event.target.value)} placeholder="Nome exato no checkout" />
          </div>
        </div>
        <div className="space-y-1.5">
          <Label>Produto interno do CRM</Label>
          <Select value={internalId} onValueChange={setInternalId}>
            <SelectTrigger><SelectValue placeholder="Selecione um produto" /></SelectTrigger>
            <SelectContent>
              {products.map((product) => <SelectItem key={product.id} value={product.id}>{product.name}</SelectItem>)}
            </SelectContent>
          </Select>
        </div>
        <div className="space-y-1.5">
          <Label>URL do checkout (opcional)</Label>
          <Input value={checkoutUrl} onChange={(event) => setCheckoutUrl(event.target.value)} placeholder="https://seu-tucapay.com/checkout/..." />
        </div>
        <div className="flex justify-end">
          <Button
            disabled={!valid || busy}
            onClick={async () => {
              await onSave({
                id: crypto.randomUUID(),
                tucapay_product_id: externalId.trim(),
                tucapay_product_name: externalName.trim(),
                internal_product_id: internalId,
                checkout_url: checkoutUrl.trim() || undefined,
              });
              setExternalId('');
              setExternalName('');
              setInternalId('');
              setCheckoutUrl('');
            }}
          >
            {busy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Adicionar vínculo
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
