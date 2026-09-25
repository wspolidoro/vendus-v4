import { useEffect, useMemo, useState } from 'react';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Textarea } from '@/components/ui/textarea';
import { ArrowDownLeft, ArrowUpRight, Loader2 } from 'lucide-react';
import { toast } from 'sonner';
import {
  type FinancialDirection,
  type FinancialNature,
  type FinancialStatus,
  useCreateFinancialTransaction,
  useFinancialMetadata,
} from '@/hooks/useFinancialManagement';

interface FinancialEntryDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  initialDirection?: FinancialDirection;
}

function today() {
  const date = new Date();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${date.getFullYear()}-${month}-${day}`;
}

function parseMoney(value: string) {
  const normalized = value.replace(/R\$/gi, '').replace(/\s/g, '');
  if (normalized.includes(',') && normalized.includes('.')) return Number(normalized.replace(/\./g, '').replace(',', '.'));
  if (normalized.includes(',')) return Number(normalized.replace(',', '.'));
  if (/^\d{1,3}(\.\d{3})+$/.test(normalized)) return Number(normalized.replace(/\./g, ''));
  return Number(normalized);
}

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error ?? '');
}

export function FinancialEntryDialog({ open, onOpenChange, initialDirection = 'expense' }: FinancialEntryDialogProps) {
  const { data: metadata } = useFinancialMetadata();
  const createEntry = useCreateFinancialTransaction();
  const [direction, setDirection] = useState<FinancialDirection>(initialDirection);
  const [nature, setNature] = useState<FinancialNature>('variable');
  const [status, setStatus] = useState<FinancialStatus>('paid');
  const [description, setDescription] = useState('');
  const [amount, setAmount] = useState('');
  const [date, setDate] = useState(today());
  const [dueDate, setDueDate] = useState(today());
  const [categoryId, setCategoryId] = useState('none');
  const [accountId, setAccountId] = useState('none');
  const [counterparty, setCounterparty] = useState('');
  const [notes, setNotes] = useState('');
  const [repeatMonths, setRepeatMonths] = useState('1');

  useEffect(() => {
    if (open) setDirection(initialDirection);
  }, [initialDirection, open]);

  const categories = useMemo(
    () => (metadata?.categories ?? []).filter((category) => category.direction === direction),
    [direction, metadata?.categories],
  );

  useEffect(() => {
    if (categoryId !== 'none' && !categories.some((category) => category.id === categoryId)) setCategoryId('none');
  }, [categories, categoryId]);

  useEffect(() => {
    const selectedCategory = categories.find((category) => category.id === categoryId);
    if (selectedCategory) setNature(selectedCategory.nature);
  }, [categories, categoryId]);

  useEffect(() => {
    if (accountId === 'none') {
      const defaultAccount = metadata?.accounts.find((account) => account.is_default);
      if (defaultAccount) setAccountId(defaultAccount.id);
    }
  }, [accountId, metadata?.accounts]);

  const reset = () => {
    setDescription(''); setAmount(''); setDate(today()); setDueDate(today());
    setCategoryId('none'); setAccountId('none'); setCounterparty(''); setNotes(''); setStatus('paid'); setNature('variable'); setRepeatMonths('1');
  };

  const submit = async () => {
    const numericAmount = parseMoney(amount);
    if (!description.trim()) return toast.error('Informe a descrição do lançamento.');
    if (!Number.isFinite(numericAmount) || numericAmount <= 0) return toast.error('Informe um valor válido.');
    try {
      await createEntry.mutateAsync({
        direction, nature, status, description: description.trim(), amount: numericAmount,
        competence_date: date, due_date: status === 'pending' ? dueDate : date,
        category_id: categoryId === 'none' ? null : categoryId,
        account_id: accountId === 'none' ? null : accountId,
        counterparty: counterparty.trim() || null,
        notes: notes.trim() || null,
        repeat_months: nature === 'fixed' ? Number(repeatMonths) : 1,
      });
      toast.success(direction === 'income' ? 'Entrada registrada.' : 'Saída registrada.');
      reset(); onOpenChange(false);
    } catch (error: unknown) {
      toast.error(errorMessage(error) || 'Não foi possível salvar o lançamento.');
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[620px]">
        <DialogHeader>
          <DialogTitle>Novo lançamento</DialogTitle>
          <DialogDescription>Registre o que entrou, saiu ou ainda está previsto.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-5 py-2">
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-muted p-1">
            <Button type="button" variant={direction === 'income' ? 'default' : 'ghost'} onClick={() => setDirection('income')} className="gap-2">
              <ArrowDownLeft className="h-4 w-4" /> Entrada
            </Button>
            <Button type="button" variant={direction === 'expense' ? 'destructive' : 'ghost'} onClick={() => setDirection('expense')} className="gap-2">
              <ArrowUpRight className="h-4 w-4" /> Saída
            </Button>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2 sm:col-span-2"><Label>Descrição</Label><Input value={description} onChange={(event) => setDescription(event.target.value)} placeholder="Ex.: Mensalidade do software" /></div>
            <div className="space-y-2"><Label>Valor</Label><Input inputMode="decimal" value={amount} onChange={(event) => setAmount(event.target.value)} placeholder="0,00" /></div>
            <div className="space-y-2"><Label>Situação</Label><Select value={status} onValueChange={(value) => setStatus(value as FinancialStatus)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="paid">Realizado</SelectItem><SelectItem value="pending">Pendente</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><Label>{status === 'paid' ? 'Data do movimento' : 'Competência'}</Label><Input type="date" value={date} onChange={(event) => setDate(event.target.value)} /></div>
            {status === 'pending' && <div className="space-y-2"><Label>Vencimento</Label><Input type="date" value={dueDate} onChange={(event) => setDueDate(event.target.value)} /></div>}
            <div className="space-y-2"><Label>Categoria</Label><Select value={categoryId} onValueChange={setCategoryId}><SelectTrigger><SelectValue placeholder="Sem categoria" /></SelectTrigger><SelectContent><SelectItem value="none">Sem categoria</SelectItem>{categories.map((category) => <SelectItem key={category.id} value={category.id}>{category.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>Comportamento</Label><Select value={nature} onValueChange={(value) => setNature(value as FinancialNature)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="fixed">Fixa</SelectItem><SelectItem value="variable">Variável</SelectItem></SelectContent></Select></div>
            {nature === 'fixed' && <div className="space-y-2"><Label>Programar recorrência</Label><Select value={repeatMonths} onValueChange={setRepeatMonths}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="1">Somente este mês</SelectItem><SelectItem value="3">Próximos 3 meses</SelectItem><SelectItem value="6">Próximos 6 meses</SelectItem><SelectItem value="12">Próximos 12 meses</SelectItem></SelectContent></Select><p className="text-[11px] text-muted-foreground">O primeiro pode ser realizado; os próximos ficam pendentes.</p></div>}
            <div className="space-y-2"><Label>Conta</Label><Select value={accountId} onValueChange={setAccountId}><SelectTrigger><SelectValue placeholder="Conta" /></SelectTrigger><SelectContent><SelectItem value="none">Não informada</SelectItem>{(metadata?.accounts ?? []).map((account) => <SelectItem key={account.id} value={account.id}>{account.name}</SelectItem>)}</SelectContent></Select></div>
            <div className="space-y-2"><Label>{direction === 'income' ? 'Cliente / origem' : 'Fornecedor / destino'}</Label><Input value={counterparty} onChange={(event) => setCounterparty(event.target.value)} placeholder="Opcional" /></div>
            <div className="space-y-2 sm:col-span-2"><Label>Observações</Label><Textarea value={notes} onChange={(event) => setNotes(event.target.value)} placeholder="Informações complementares" rows={3} /></div>
          </div>
        </div>

        <DialogFooter>
          <Button variant="outline" onClick={() => onOpenChange(false)}>Cancelar</Button>
          <Button onClick={submit} disabled={createEntry.isPending} className="min-w-28">
            {createEntry.isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Salvar
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
