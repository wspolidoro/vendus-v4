import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '@/hooks/useAuth';
import { supabase } from '@/integrations/supabase/client';
import { useQuery } from '@tanstack/react-query';
import { useToast } from '@/hooks/use-toast';
import { useEvolutionInstances } from '@/hooks/useEvolutionInstances';
import { useMetaWAConnections } from '@/hooks/useMetaWhatsApp';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Loader2, Search, MessageCircle, User, Phone, BadgeCheck } from 'lucide-react';

interface StartConversationDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onConversationCreated: (conversationId: string) => void;
  initialLead?: StartConversationLead | null;
}

export interface StartConversationLead {
  id: string;
  name: string;
  phone?: string | null;
  email?: string | null;
  company?: string | null;
}

type ConnectionOption = {
  key: string; // `${provider}:${id}`
  provider: 'evolution' | 'meta';
  id: string;
  label: string;
};

export function StartConversationDialog({
  open,
  onOpenChange,
  onConversationCreated,
  initialLead = null,
}: StartConversationDialogProps) {
  const { profile } = useAuth();
  const { toast } = useToast();
  const [search, setSearch] = useState('');
  const [phone, setPhone] = useState('');
  const [message, setMessage] = useState('');
  const [selectedLead, setSelectedLead] = useState<StartConversationLead | null>(null);
  const [isCreating, setIsCreating] = useState(false);
  const [connectionKey, setConnectionKey] = useState<string>('');

  const { data: evoInstances, isLoading: isLoadingEvolution } = useEvolutionInstances();
  const { data: metaConnections, isLoading: isLoadingMeta } = useMetaWAConnections();
  const isLoadingConnections = isLoadingEvolution || isLoadingMeta;
  const initialLeadId = initialLead?.id;
  const initialLeadName = initialLead?.name;
  const initialLeadPhone = initialLead?.phone;
  const initialLeadEmail = initialLead?.email;
  const initialLeadCompany = initialLead?.company;

  const connectionOptions = useMemo<ConnectionOption[]>(() => {
    const opts: ConnectionOption[] = [];
    (evoInstances || []).forEach((inst) => {
      if (inst.status !== 'connected' && inst.status !== 'active') return;
      const name = inst.display_name || inst.name;
      const phone = inst.phone_number ? ` · +${inst.phone_number}` : '';
      opts.push({
        key: `evolution:${inst.id}`,
        provider: 'evolution',
        id: inst.id,
        label: `${name}${phone} — WhatsApp (QR)`,
      });
    });
    (metaConnections || []).forEach((c) => {
      if (c.status !== 'active') return;
      const name = c.display_name || 'WhatsApp Oficial';
      const phone = c.phone_number ? ` · +${c.phone_number}` : '';
      opts.push({
        key: `meta:${c.id}`,
        provider: 'meta',
        id: c.id,
        label: `${name}${phone} — WhatsApp Oficial`,
      });
    });
    return opts;
  }, [evoInstances, metaConnections]);

  useEffect(() => {
    if (open && !connectionKey && connectionOptions.length > 0) {
      setConnectionKey(connectionOptions[0].key);
    }
  }, [open, connectionKey, connectionOptions]);

  useEffect(() => {
    if (!open || !initialLeadId || !initialLeadName) return;
    setSelectedLead({
      id: initialLeadId,
      name: initialLeadName,
      phone: initialLeadPhone,
      email: initialLeadEmail,
      company: initialLeadCompany,
    });
    setPhone(initialLeadPhone || '');
    setSearch('');
  }, [
    open,
    initialLeadId,
    initialLeadName,
    initialLeadPhone,
    initialLeadEmail,
    initialLeadCompany,
  ]);

  // Search leads
  const { data: leads = [] } = useQuery({
    queryKey: ['leads-search', search, profile?.organization_id],
    queryFn: async () => {
      if (!search || search.length < 2 || !profile?.organization_id) return [];
      const { data } = await supabase
        .from('leads')
        .select('id, name, phone, email, company')
        .eq('organization_id', profile.organization_id)
        .or(`name.ilike.%${search}%,phone.ilike.%${search}%,email.ilike.%${search}%`)
        .limit(10);
      return data || [];
    },
    enabled: open && search.length >= 2,
  });

  const handleSelectLead = (lead: StartConversationLead) => {
    setSelectedLead(lead);
    if (lead.phone) setPhone(lead.phone);
    setSearch('');
  };

  const handleCreate = async () => {
    const targetPhone = phone.replace(/\D/g, '');
    if (!targetPhone) {
      toast({ title: 'Informe um telefone', variant: 'destructive' });
      return;
    }

    const chosen = connectionOptions.find((o) => o.key === connectionKey);
    if (!chosen) {
      toast({
        title: 'Selecione uma conexão WhatsApp ativa',
        description: 'Configure ou reconecte uma conta antes de iniciar o atendimento.',
        variant: 'destructive',
      });
      return;
    }

    setIsCreating(true);
    try {
      const { data, error } = await supabase.functions.invoke('start-whatsapp-conversation', {
        body: {
          phone: targetPhone,
          lead_id: selectedLead?.id || null,
          lead_name: selectedLead?.name || null,
          initial_message: message || null,
          provider: chosen.provider,
          connection_id: chosen.id,
        },
      });

      if (error || data?.error) {
        throw new Error(await getInvocationErrorMessage(error, data));
      }

      toast({
        title: data.is_new ? 'Conversa criada' : 'Conversa encontrada',
        description: data.message_warning
          ? data.message_warning
          : data.is_new
            ? `Nova conversa iniciada por ${chosen.label}.`
            : `Conversa aberta por ${chosen.label}.`,
        variant: data.message_warning ? 'destructive' : 'default',
      });

      onConversationCreated(data.conversation_id);
      handleClose();
    } catch (err: unknown) {
      toast({ title: 'Erro', description: errorMessage(err), variant: 'destructive' });
    } finally {
      setIsCreating(false);
    }
  };

  const handleClose = () => {
    setSearch('');
    setPhone('');
    setMessage('');
    setSelectedLead(null);
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <MessageCircle className="h-5 w-5 text-primary" />
            Nova Conversa WhatsApp
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4">
          {/* Connection picker */}
          <div>
            <Label>Enviar por</Label>
            {isLoadingConnections ? (
              <p className="text-xs text-muted-foreground mt-1">
                Carregando conexões WhatsApp...
              </p>
            ) : connectionOptions.length === 0 ? (
              <p className="text-xs text-muted-foreground mt-1">
                Nenhuma conexão WhatsApp ativa. Configure em Conexões.
              </p>
            ) : (
              <Select value={connectionKey} onValueChange={setConnectionKey}>
                <SelectTrigger className="mt-1">
                  <SelectValue placeholder="Escolha a caixa de origem" />
                </SelectTrigger>
                <SelectContent>
                  {connectionOptions.map((o) => (
                    <SelectItem key={o.key} value={o.key}>
                      <span className="flex items-center gap-2">
                        {o.provider === 'meta' ? (
                          <BadgeCheck className="h-3.5 w-3.5 text-emerald-600" />
                        ) : (
                          <Phone className="h-3.5 w-3.5 text-emerald-500" />
                        )}
                        <span>{o.label}</span>
                      </span>
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          </div>

          {/* Lead search */}
          <div>
            <Label>Buscar Lead (opcional)</Label>
            <div className="relative mt-1">
              <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="Nome, telefone ou email..."
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                className="pl-9"
              />
            </div>
            {leads.length > 0 && (
              <ScrollArea className="mt-2 max-h-40 border rounded-md">
                {leads.map((lead) => (
                  <button
                    key={lead.id}
                    onClick={() => handleSelectLead(lead)}
                    className="w-full text-left px-3 py-2 hover:bg-muted/50 flex items-center gap-2 text-sm border-b last:border-0"
                  >
                    <User className="h-4 w-4 text-muted-foreground shrink-0" />
                    <div className="min-w-0">
                      <p className="font-medium truncate">{lead.name}</p>
                      <p className="text-xs text-muted-foreground truncate">
                        {lead.phone || lead.email}
                      </p>
                    </div>
                  </button>
                ))}
              </ScrollArea>
            )}
          </div>

          {/* Selected lead badge */}
          {selectedLead && (
            <div className="flex items-center gap-2 p-2 rounded-md bg-primary/10 text-sm">
              <User className="h-4 w-4 text-primary" />
              <span className="font-medium">{selectedLead.name}</span>
              <Button
                variant="ghost"
                size="sm"
                className="ml-auto h-6 px-2 text-xs"
                onClick={() => { setSelectedLead(null); setPhone(''); }}
              >
                Remover
              </Button>
            </div>
          )}

          {/* Phone */}
          <div>
            <Label>Telefone WhatsApp</Label>
            <div className="relative mt-1">
              <Phone className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
              <Input
                placeholder="5511999999999"
                value={phone}
                onChange={(e) => setPhone(e.target.value)}
                className="pl-9"
              />
            </div>
          </div>

          {/* Initial message */}
          <div>
            <Label>Primeira mensagem (opcional)</Label>
            <Textarea
              placeholder="Olá! Tudo bem?"
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className="mt-1"
              rows={3}
            />
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={handleClose}>
            Cancelar
          </Button>
          <Button
            onClick={handleCreate}
            disabled={isCreating || isLoadingConnections || !connectionKey || !phone.replace(/\D/g, '')}
          >
            {isCreating ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Criando...
              </>
            ) : (
              'Iniciar Conversa'
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

async function getInvocationErrorMessage(error: unknown, data: unknown): Promise<string> {
  const dataRecord = asRecord(data);
  const bodyMessage = dataRecord?.message || dataRecord?.error;
  if (bodyMessage) return translateConversationError(dataRecord?.code, bodyMessage);

  const response = asRecord(error)?.context;
  if (response instanceof Response) {
    try {
      const body = asRecord(await response.clone().json());
      return translateConversationError(body?.code, body?.message || body?.error);
    } catch {
      // O SDK nem sempre disponibiliza um corpo JSON em erros de transporte.
    }
  }

  return errorMessage(error);
}

function translateConversationError(code?: unknown, fallback?: unknown): string {
  switch (code) {
    case 'CONVERSATION_ASSIGNED_TO_ANOTHER_USER':
      return 'Este número já está em atendimento com outra pessoa. Use a opção de transferência na conversa para assumir com segurança.';
    case 'CONNECTION_NOT_ACTIVE':
      return 'A conexão WhatsApp selecionada não está ativa. Reconecte-a e tente novamente.';
    case 'LEAD_NOT_FOUND':
      return 'O lead não existe mais ou pertence a outra empresa.';
    case 'INVALID_PHONE':
      return 'O telefone informado não é válido para iniciar uma conversa.';
    default:
      return typeof fallback === 'string' && fallback
        ? fallback
        : 'Não foi possível iniciar a conversa.';
  }
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value !== null && typeof value === 'object'
    ? value as Record<string, unknown>
    : null;
}

function errorMessage(error: unknown): string {
  return error instanceof Error && error.message
    ? error.message
    : 'Não foi possível iniciar a conversa.';
}
