import { useState, useEffect } from 'react';
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useQueryClient } from '@tanstack/react-query';
import { useLeadProductOptions } from '@/hooks/useLeadProductOptions';
import { usePipelineStages } from '@/hooks/useLeads';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/components/ui/select';
import { Loader2 } from 'lucide-react';
import { toast } from 'sonner';

interface LeadEditModalProps {
  isOpen: boolean;
  onClose: () => void;
  lead: {
    id: string;
    name: string;
    email?: string | null;
    phone?: string | null;
    company?: string | null;
    position?: string | null;
    temperature?: 'hot' | 'warm' | 'cold' | null;
    lead_origin?: string | null;
    organization_id: string;
    product_id?: string | null;
    current_stage_id?: string | null;
    products?: { name: string } | null;
  };
  onSave: (updates: Record<string, any>) => Promise<void>;
}

export function LeadEditModal({ isOpen, onClose, lead, onSave }: LeadEditModalProps) {
  const [isSaving, setIsSaving] = useState(false);
  const queryClient = useQueryClient();
  const [productId, setProductId] = useState(lead.product_id || '');
  const [stageId, setStageId] = useState('');
  const productChanged = productId !== (lead.product_id || '');
  const productsQuery = useLeadProductOptions(lead.organization_id, isOpen);
  const products = productsQuery.data || [];
  const stagesQuery = usePipelineStages(isOpen && productChanged ? productId : '');
  const stages = stagesQuery.data || [];
  const productChangeValid = !productChanged || (
    !!productId && products.some(p => p.id === productId) &&
    !productsQuery.isError && !stagesQuery.isPending && !stagesQuery.isError &&
    (!stageId || stages.some(s => s.id === stageId && s.product_id === productId))
  );
  const [formData, setFormData] = useState({
    name: '',
    email: '',
    phone: '',
    company: '',
    position: '',
    temperature: 'warm' as 'hot' | 'warm' | 'cold',
    lead_origin: ''
  });

  useEffect(() => {
    if (lead && isOpen) {
      setProductId(lead.product_id || '');
      setStageId('');
      setFormData({
        name: lead.name || '',
        email: lead.email || '',
        phone: lead.phone || '',
        company: lead.company || '',
        position: lead.position || '',
        temperature: lead.temperature || 'warm',
        lead_origin: lead.lead_origin || ''
      });
    }
  }, [lead, isOpen]);

  const handleSave = async () => {
    if (!productChangeValid) return;
    if (!formData.name.trim()) {
      toast.error('Nome é obrigatório');
      return;
    }

    setIsSaving(true);
    try {
      await onSave({
        name: formData.name.trim(),
        email: formData.email.trim() || null,
        phone: formData.phone.trim() || null,
        company: formData.company.trim() || null,
        position: formData.position.trim() || null,
        temperature: formData.temperature,
        lead_origin: formData.lead_origin.trim() || null,
        // Never reset an existing pipeline when only contact details change.
        ...(productChanged ? { product_id: productId, current_stage_id: stageId || null } : {}),
      });
      for (const queryKey of [
        ['lead', lead.id], ['linked-lead', lead.id], ['leads'], ['admin-leads'],
        ['leads-stats'], ['webchat-conversations'], ['archive-dialog-lead-product', lead.id],
        ['archive-dialog-current-stage', lead.id],
      ]) {
        queryClient.invalidateQueries({ queryKey });
      }
      toast.success('Lead atualizado com sucesso');
      onClose();
    } catch (error) {
      console.error('Error updating lead:', error);
      toast.error('Erro ao atualizar lead');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Dialog open={isOpen} onOpenChange={onClose}>
      <DialogContent className="max-w-lg max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Editar Lead</DialogTitle>
        </DialogHeader>

        <div className="space-y-4 py-4">
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="name">Nome *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => setFormData(prev => ({ ...prev, name: e.target.value }))}
                placeholder="Nome do lead"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => setFormData(prev => ({ ...prev, email: e.target.value }))}
                placeholder="email@exemplo.com"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="phone">Telefone</Label>
              <Input
                id="phone"
                value={formData.phone}
                onChange={(e) => setFormData(prev => ({ ...prev, phone: e.target.value }))}
                placeholder="(00) 00000-0000"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="company">Empresa</Label>
              <Input
                id="company"
                value={formData.company}
                onChange={(e) => setFormData(prev => ({ ...prev, company: e.target.value }))}
                placeholder="Nome da empresa"
              />
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <div className="space-y-2">
              <Label htmlFor="position">Cargo</Label>
              <Input
                id="position"
                value={formData.position}
                onChange={(e) => setFormData(prev => ({ ...prev, position: e.target.value }))}
                placeholder="Cargo ou função"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="temperature">Temperatura</Label>
              <Select 
                value={formData.temperature} 
                onValueChange={(v) => setFormData(prev => ({ ...prev, temperature: v as 'hot' | 'warm' | 'cold' }))}
              >
                <SelectTrigger>
                  <SelectValue placeholder="Selecione" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="hot">🔥 Quente</SelectItem>
                  <SelectItem value="warm">🌡️ Morno</SelectItem>
                  <SelectItem value="cold">❄️ Frio</SelectItem>
                </SelectContent>
              </Select>
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="lead-product">Produto / Negócio</Label>
            <Select value={productId || '__none__'} onValueChange={(id) => {
              setProductId(id === '__none__' ? '' : id);
              setStageId('');
            }} disabled={isSaving || productsQuery.isPending || productsQuery.isError || !lead.organization_id}>
              <SelectTrigger id="lead-product"><SelectValue placeholder="Selecione o produto" /></SelectTrigger>
              <SelectContent>
                {!lead.product_id && <SelectItem value="__none__">Sem produto</SelectItem>}
                {lead.product_id && !products.some(p => p.id === lead.product_id) && (
                  <SelectItem value={lead.product_id}>{lead.products?.name || 'Produto atual (manter vínculo)'}</SelectItem>
                )}
                {products.map(p => <SelectItem key={p.id} value={p.id}>{p.name}</SelectItem>)}
              </SelectContent>
            </Select>
            {productsQuery.isError ? (
              <p role="alert" className="text-xs text-destructive">
                Não foi possível carregar os produtos. <button type="button" className="underline" onClick={() => productsQuery.refetch()}>Tentar novamente</button>
              </p>
            ) : productsQuery.isSuccess && !products.length ? (
              <p className="text-xs text-muted-foreground">Nenhum produto disponível nesta organização.</p>
            ) : null}
          </div>

          {productChanged && productId && (
            <div className="space-y-2">
              <Label htmlFor="lead-product-stage">Estágio no pipeline</Label>
              <Select value={stageId || '__none__'} onValueChange={id => setStageId(id === '__none__' ? '' : id)} disabled={isSaving || stagesQuery.isPending || stagesQuery.isError}>
                <SelectTrigger id="lead-product-stage"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="__none__">Sem estágio definido</SelectItem>
                  {stages.map(s => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                </SelectContent>
              </Select>
              {stagesQuery.isError ? (
                <p role="alert" className="text-xs text-destructive">Não foi possível carregar o pipeline. <button type="button" className="underline" onClick={() => stagesQuery.refetch()}>Tentar novamente</button></p>
              ) : <p className="text-xs text-muted-foreground">Escolha o estágio do produto selecionado ou salve o vínculo sem estágio.</p>}
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="lead_origin">Origem do Lead</Label>
            <Input
              id="lead_origin"
              value={formData.lead_origin}
              onChange={(e) => setFormData(prev => ({ ...prev, lead_origin: e.target.value }))}
              placeholder="Ex: Indicação, Captação na rua, Conhecido, Evento..."
            />
            <p className="text-xs text-muted-foreground">
              Descreva como o lead chegou até você
            </p>
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-4 border-t border-border">
          <Button variant="outline" onClick={onClose} disabled={isSaving}>
            Cancelar
          </Button>
          <Button onClick={handleSave} disabled={isSaving || !productChangeValid}>
            {isSaving ? (
              <>
                <Loader2 className="h-4 w-4 animate-spin mr-2" />
                Salvando...
              </>
            ) : (
              'Salvar Alterações'
            )}
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}
