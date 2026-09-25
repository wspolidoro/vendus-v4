import { useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Loader2, XCircle } from 'lucide-react';
import { supabase } from '@/integrations/supabase/client';
import { useAuth } from '@/hooks/useAuth';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';

interface CloseLeadDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  leadId: string | null;
  leadName?: string;
  lostStageId: string | null;
  onClosed?: () => void;
}

const MIN = 10;
const MAX = 1000;

export function CloseLeadDialog({ open, onOpenChange, leadId, leadName, lostStageId, onClosed }: CloseLeadDialogProps) {
  const { user } = useAuth();
  const queryClient = useQueryClient();
  const [reason, setReason] = useState('');
  const [saving, setSaving] = useState(false);

  const handleConfirm = async () => {
    if (!leadId) return;
    if (reason.trim().length < MIN) {
      toast.error(`Descreva o motivo com pelo menos ${MIN} caracteres`);
      return;
    }
    setSaving(true);
    try {
      const updates: { temperature: null; current_stage_id?: string } = { temperature: null };
      if (lostStageId) updates.current_stage_id = lostStageId;

      const { error } = await supabase.from('leads').update(updates).eq('id', leadId);
      if (error) throw error;

      if (lostStageId) {
        await supabase.from('lead_stage_history').insert({ lead_id: leadId, stage_id: lostStageId });
      }

      if (user?.id) {
        await supabase.from('lead_notes').insert({
          lead_id: leadId,
          author_id: user.id,
          content: `Lead encerrado (perdido). Motivo: ${reason.trim()}`,
        });
      }

      toast.success('Lead encerrado');
      setReason('');
      onOpenChange(false);
      queryClient.invalidateQueries({ queryKey: ['seller-pipeline-leads'] });
      queryClient.invalidateQueries({ queryKey: ['leads'] });
      queryClient.invalidateQueries({ queryKey: ['lead', leadId] });
      onClosed?.();
    } catch (e) {
      toast.error('Erro ao encerrar o lead');
    } finally {
      setSaving(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={(v) => { if (!saving) onOpenChange(v); }}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <XCircle className="h-5 w-5 text-destructive" />
            Encerrar lead
          </DialogTitle>
          <DialogDescription>
            {leadName
              ? `${leadName} será marcado como perdido e sairá do seu pipeline.`
              : 'O lead será marcado como perdido e sairá do seu pipeline.'}
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-2">
          <label className="text-sm font-medium">Motivo do encerramento *</label>
          <Textarea
            placeholder={`Descreva o motivo (mín. ${MIN} caracteres)`}
            value={reason}
            maxLength={MAX}
            rows={5}
            onChange={(e) => setReason(e.target.value)}
          />
          <div className="flex justify-between text-xs text-muted-foreground">
            <span>Mínimo {MIN} caracteres</span>
            <span>{reason.length}/{MAX}</span>
          </div>
          {!lostStageId && (
            <p className="text-xs text-muted-foreground">
              Este funil não tem etapa de perda configurada — o lead ficará na etapa atual com o motivo registrado.
            </p>
          )}
        </div>

        <div className="flex justify-end gap-2 pt-2">
          <Button variant="ghost" onClick={() => onOpenChange(false)} disabled={saving}>
            Cancelar
          </Button>
          <Button onClick={handleConfirm} disabled={saving || reason.trim().length < MIN}>
            {saving ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Confirmar encerramento'}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
