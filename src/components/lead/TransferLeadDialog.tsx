import { useState } from 'react';
import { Search, ArrowRightLeft, Layers, User, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Label } from '@/components/ui/label';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import { ScrollArea } from '@/components/ui/scroll-area';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { cn } from '@/lib/utils';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

interface TransferLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string;
  leadName?: string;
  onTransferred?: () => void;
}

interface CurrentLeadAssignment {
  assigned_to: string | null;
  squad_id: string | null;
  sector_id: string | null;
}

function describeError(error: unknown): string {
  const err = error as { code?: string; message?: string } | null;
  const code = err?.code ?? '';
  const message = (err?.message ?? '').toLowerCase();

  if (code === '42501' || message.includes('permission denied')) {
    return 'Você não tem permissão para transferir este lead.';
  }
  if (message.includes('authentication_required')) {
    return 'Sua sessão expirou. Entre novamente para transferir.';
  }
  if (message.includes('target_user_outside_organization')) {
    return 'O usuário de destino não pertence a esta empresa.';
  }
  if (message.includes('conversation_transfer_forbidden')) {
    return 'Você não pode transferir uma conversa atribuída a outro usuário.';
  }
  if (message.includes('target_user_already_assigned')) {
    return 'A conversa já está com esse vendedor. O vínculo do lead não pôde ser atualizado.';
  }
  return 'Não foi possível transferir o lead. Tente novamente.';
}

export function TransferLeadDialog({
  open,
  onOpenChange,
  leadId,
  leadName,
  onTransferred,
}: TransferLeadDialogProps) {
  const { profile, user } = useAuth();
  const queryClient = useQueryClient();
  const [transferType, setTransferType] = useState<'user' | 'sector'>('user');
  const [searchUser, setSearchUser] = useState('');
  const [selectedUserId, setSelectedUserId] = useState<string | null>(null);
  const [selectedSectorId, setSelectedSectorId] = useState<string | null>(null);
  const [internalNote, setInternalNote] = useState('');
  const [isTransferring, setIsTransferring] = useState(false);
  const [confirmationOpen, setConfirmationOpen] = useState(false);
  const [pendingLead, setPendingLead] = useState<CurrentLeadAssignment | null>(null);

  const { data: teamMembers = [], isLoading: loadingTeam } = useQuery({
    queryKey: ['team-members-lead-transfer', profile?.organization_id],
    queryFn: async () => {
      if (!profile?.organization_id) return [];
      const { data, error } = await supabase
        .from('profiles')
        .select('id, full_name, email')
        .eq('organization_id', profile.organization_id)
        .eq('is_active', true)
        .order('full_name', { ascending: true });
      if (error) throw error;
      return data as Array<{ id: string; full_name: string; email: string }>;
    },
    enabled: !!profile?.organization_id && open,
  });

  const { data: sectors = [], isLoading: loadingSectors } = useQuery({
    queryKey: ['sectors-lead-transfer', profile?.organization_id],
    queryFn: async () => {
      if (!profile?.organization_id) return [];
      const { data, error } = await supabase
        .from('sectors')
        .select('id, name, color')
        .eq('organization_id', profile.organization_id)
        .eq('is_active', true)
        .order('name', { ascending: true });
      if (error) throw error;
      return data as Array<{ id: string; name: string; color: string | null }>;
    },
    enabled: !!profile?.organization_id && open,
  });

  const filteredTeam = teamMembers.filter((m) => {
    const q = searchUser.toLowerCase();
    return (
      (m.full_name || '').toLowerCase().includes(q) ||
      (m.email || '').toLowerCase().includes(q)
    );
  });

  const resetState = () => {
    setSelectedUserId(null);
    setSelectedSectorId(null);
    setInternalNote('');
    setSearchUser('');
    setConfirmationOpen(false);
    setPendingLead(null);
  };

  const performTransfer = async (currentLead: CurrentLeadAssignment) => {
    setIsTransferring(true);
    try {
      const toUserId = transferType === 'user' ? selectedUserId : null;
      const toSectorId =
        transferType === 'sector' ? selectedSectorId : currentLead.sector_id ?? null;
      const reason = internalNote.trim() || null;

      const { data: convo } = await supabase
        .from('webchat_conversations')
        .select('id, assigned_user_id')
        .eq('lead_id', leadId)
        .neq('status', 'closed')
        .order('last_message_at', { ascending: false, nullsFirst: false })
        .limit(1)
        .maybeSingle();

      // A RPC é o fluxo único e atômico para transferir conversa e lead ao usuário.
      if (transferType === 'user' && selectedUserId && convo?.id && convo.assigned_user_id !== selectedUserId) {
        const { error: convErr } = await supabase.rpc('transfer_conversation_to_user', {
            p_conversation_id: convo.id,
            p_to_user_id: selectedUserId,
            p_internal_note: reason ?? undefined,
        });
        if (convErr) throw convErr;
      } else {
        // Sem conversa, conversa já no destino ou transferência para setor: atualiza o lead diretamente.
        const { error: updateError } = await supabase
          .from('leads')
          .update({
            assigned_to: toUserId,
            sector_id: toSectorId,
            previous_assigned_to: currentLead.assigned_to,
            transferred_at: new Date().toISOString(),
            transferred_by: user?.id ?? null,
            transfer_reason: reason,
          })
          .eq('id', leadId);
        if (updateError) throw updateError;

        const { error: historyError } = await supabase
          .from('lead_transfer_history')
          .insert({
            lead_id: leadId,
            from_user_id: currentLead.assigned_to,
            to_user_id: toUserId,
            from_squad_id: currentLead.squad_id,
            to_squad_id: currentLead.squad_id,
            reason,
            transferred_by: user?.id ?? null,
          });
        if (historyError) throw historyError;

        if (convo?.id && transferType === 'sector' && selectedSectorId) {
          const { error: convErr } = await supabase
            .from('webchat_conversations')
            .update({
              assigned_user_id: null,
              sector_id: selectedSectorId,
              status: 'waiting_human',
              updated_at: new Date().toISOString(),
            })
            .eq('id', convo.id);
          if (convErr) throw convErr;

          const sectorName = sectors.find((s) => s.id === selectedSectorId)?.name ?? '';
          await supabase.from('conversation_transfers').insert({
            conversation_id: convo.id,
            from_user_id: convo.assigned_user_id || user?.id,
            to_user_id: null,
            to_queue_id: selectedSectorId,
            internal_note: [`📂 Transferido para o setor: ${sectorName}`, reason]
              .filter(Boolean)
              .join(' — '),
            created_by: user?.id,
          });
        }
      }

      const destination =
        transferType === 'user'
          ? teamMembers.find((m) => m.id === selectedUserId)?.full_name ?? 'novo responsável'
          : sectors.find((s) => s.id === selectedSectorId)?.name ?? 'novo setor';

      toast.success(
        convo?.id
          ? `Lead e conversa transferidos para ${destination}.`
          : `Lead transferido para ${destination}.`,
      );

      void Promise.all([
        queryClient.invalidateQueries({ queryKey: ['leads'] }),
        queryClient.invalidateQueries({ queryKey: ['lead', leadId] }),
        queryClient.invalidateQueries({ queryKey: ['lead-transfer-history', leadId] }),
        queryClient.invalidateQueries({ queryKey: ['webchat-conversations'] }),
        queryClient.invalidateQueries({ queryKey: ['form-submissions'] }),
      ]).catch(() => {});

      resetState();
      onOpenChange(false);
      onTransferred?.();
    } catch (error) {
      console.error('Error transferring lead:', error);
      toast.error(describeError(error));
    } finally {
      setIsTransferring(false);
    }
  };

  const handleTransfer = async () => {
    if (transferType === 'user' && !selectedUserId) {
      toast.error('Selecione um usuário para receber o lead.');
      return;
    }
    if (transferType === 'sector' && !selectedSectorId) {
      toast.error('Selecione um setor para receber o lead.');
      return;
    }

    setIsTransferring(true);
    try {
      const { data: currentLead, error: fetchError } = await supabase
        .from('leads')
        .select('assigned_to, squad_id, sector_id')
        .eq('id', leadId)
        .single();
      if (fetchError) throw fetchError;

      const changingSeller =
        !!currentLead.assigned_to &&
        (transferType === 'sector' || currentLead.assigned_to !== selectedUserId);

      if (changingSeller) {
        setPendingLead(currentLead);
        setConfirmationOpen(true);
        return;
      }

      await performTransfer(currentLead);
    } catch (error) {
      console.error('Error checking lead assignment:', error);
      toast.error(describeError(error));
    } finally {
      setIsTransferring(false);
    }
  };

  const currentSellerName = teamMembers.find(
    (member) => member.id === pendingLead?.assigned_to,
  )?.full_name;

  return (
    <>
      <Dialog open={open} onOpenChange={onOpenChange}>
        <DialogContent className="sm:max-w-[500px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <ArrowRightLeft className="h-5 w-5 text-primary" />
            Transferir Lead{leadName ? `: ${leadName}` : ''}
          </DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-2">
          <RadioGroup
            value={transferType}
            onValueChange={(value) => setTransferType(value as 'user' | 'sector')}
            className="flex flex-wrap gap-4"
          >
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="user" id="lead-transfer-user" />
              <Label htmlFor="lead-transfer-user" className="flex items-center gap-2 cursor-pointer">
                <User className="h-4 w-4" />
                Para usuário
              </Label>
            </div>
            <div className="flex items-center space-x-2">
              <RadioGroupItem value="sector" id="lead-transfer-sector" />
              <Label htmlFor="lead-transfer-sector" className="flex items-center gap-2 cursor-pointer">
                <Layers className="h-4 w-4" />
                Para setor
              </Label>
            </div>
          </RadioGroup>

          {transferType === 'user' ? (
            <div className="space-y-2">
              <Label>Selecionar usuário</Label>
              <div className="relative">
                <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-4 w-4 text-muted-foreground" />
                <Input
                  value={searchUser}
                  onChange={(e) => setSearchUser(e.target.value)}
                  placeholder="Buscar por nome ou email..."
                  className="pl-9"
                />
              </div>
              <ScrollArea className="h-56 rounded-md border">
                <div className="p-1">
                  {loadingTeam ? (
                    <div className="flex justify-center py-6">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  ) : filteredTeam.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Nenhum usuário encontrado.
                    </p>
                  ) : (
                    filteredTeam.map((member) => (
                      <button
                        key={member.id}
                        type="button"
                        onClick={() => setSelectedUserId(member.id)}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-md px-3 py-2 text-left transition-colors hover:bg-muted',
                          selectedUserId === member.id && 'bg-primary/10',
                        )}
                      >
                        <Avatar className="h-8 w-8">
                          <AvatarFallback className="text-xs">
                            {(member.full_name || '?').slice(0, 1).toUpperCase()}
                          </AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="text-sm font-medium truncate">{member.full_name}</p>
                          <p className="text-xs text-muted-foreground truncate">{member.email}</p>
                        </div>
                      </button>
                    ))
                  )}
                </div>
              </ScrollArea>
            </div>
          ) : (
            <div className="space-y-2">
              <Label>Selecionar setor</Label>
              <ScrollArea className="h-56 rounded-md border">
                <div className="p-1">
                  {loadingSectors ? (
                    <div className="flex justify-center py-6">
                      <Loader2 className="h-4 w-4 animate-spin text-muted-foreground" />
                    </div>
                  ) : sectors.length === 0 ? (
                    <p className="py-6 text-center text-sm text-muted-foreground">
                      Nenhum setor ativo cadastrado.
                    </p>
                  ) : (
                    sectors.map((sector) => (
                      <button
                        key={sector.id}
                        type="button"
                        onClick={() => setSelectedSectorId(sector.id)}
                        className={cn(
                          'w-full flex items-center gap-3 rounded-md px-3 py-2 text-left transition-colors hover:bg-muted',
                          selectedSectorId === sector.id && 'bg-primary/10',
                        )}
                      >
                        <span
                          className="h-3 w-3 rounded-full shrink-0"
                          style={{ backgroundColor: sector.color || 'hsl(var(--muted-foreground))' }}
                        />
                        <span className="text-sm font-medium truncate">{sector.name}</span>
                      </button>
                    ))
                  )}
                </div>
              </ScrollArea>
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="lead-transfer-note">Observações internas (opcional)</Label>
            <Textarea
              id="lead-transfer-note"
              value={internalNote}
              onChange={(e) => setInternalNote(e.target.value)}
              placeholder="Adicione uma nota para o próximo atendente..."
              rows={3}
            />
            <p className="text-xs text-muted-foreground">
              Esta mensagem é interna e não será visível para o cliente.
            </p>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)} disabled={isTransferring}>
            Cancelar
          </Button>
          <Button onClick={handleTransfer} disabled={isTransferring} className="gap-2">
            {isTransferring ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <ArrowRightLeft className="h-4 w-4" />
            )}
            Transferir
          </Button>
        </DialogFooter>
        </DialogContent>
      </Dialog>

      <AlertDialog open={confirmationOpen} onOpenChange={setConfirmationOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Lead já vinculado a outro vendedor</AlertDialogTitle>
            <AlertDialogDescription>
              {currentSellerName
                ? `Este lead já está vinculado a ${currentSellerName}. Deseja continuar e alterar o responsável?`
                : 'Este lead já está vinculado a outro vendedor. Deseja continuar e alterar o responsável?'}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={isTransferring}>Não, cancelar</AlertDialogCancel>
            <AlertDialogAction
              disabled={isTransferring || !pendingLead}
              onClick={(event) => {
                event.preventDefault();
                if (!pendingLead) return;
                void performTransfer(pendingLead);
              }}
            >
              {isTransferring && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Sim, continuar
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
