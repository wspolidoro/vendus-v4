import { useState } from 'react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { EyeOff, Loader2, Plus, Tags, WalletCards } from 'lucide-react';
import { toast } from 'sonner';
import {
  type FinancialDirection,
  type FinancialNature,
  useCreateFinancialAccount,
  useCreateFinancialCategory,
  useDeactivateFinancialMetadata,
  useFinancialMetadata,
} from '@/hooks/useFinancialManagement';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error ?? '');
}

export function FinancialSettingsPanel() {
  const metadata = useFinancialMetadata();
  const createAccount = useCreateFinancialAccount();
  const createCategory = useCreateFinancialCategory();
  const deactivate = useDeactivateFinancialMetadata();
  const [accountName, setAccountName] = useState('');
  const [accountType, setAccountType] = useState('checking');
  const [openingBalance, setOpeningBalance] = useState('0');
  const [categoryName, setCategoryName] = useState('');
  const [categoryDirection, setCategoryDirection] = useState<FinancialDirection>('expense');
  const [categoryNature, setCategoryNature] = useState<FinancialNature>('variable');

  const addAccount = async () => {
    const balance = Number(openingBalance.replace(/\./g, '').replace(',', '.'));
    if (!accountName.trim() || !Number.isFinite(balance)) return toast.error('Informe nome e saldo inicial válidos.');
    try {
      await createAccount.mutateAsync({ name: accountName, account_type: accountType, opening_balance: balance });
      setAccountName(''); setOpeningBalance('0'); toast.success('Conta criada.');
    } catch (error: unknown) { toast.error(errorMessage(error) || 'Não foi possível criar a conta.'); }
  };

  const addCategory = async () => {
    if (!categoryName.trim()) return toast.error('Informe o nome da categoria.');
    try {
      await createCategory.mutateAsync({ name: categoryName, direction: categoryDirection, nature: categoryNature });
      setCategoryName(''); toast.success('Categoria criada.');
    } catch (error: unknown) { toast.error(errorMessage(error) || 'Não foi possível criar a categoria.'); }
  };

  const hide = async (kind: 'account' | 'category', id: string) => {
    try { await deactivate.mutateAsync({ kind, id }); toast.success('Item desativado sem apagar o histórico.'); }
    catch (error: unknown) { toast.error(errorMessage(error) || 'Não foi possível desativar.'); }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-2">
      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><WalletCards className="h-4 w-4 text-emerald-600" /> Contas e caixas</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-3">
            <div className="space-y-1.5 sm:col-span-3"><Label>Nome da conta</Label><Input value={accountName} onChange={(event) => setAccountName(event.target.value)} placeholder="Ex.: Banco principal" /></div>
            <div className="space-y-1.5 sm:col-span-2"><Label>Tipo</Label><Select value={accountType} onValueChange={setAccountType}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="checking">Conta corrente</SelectItem><SelectItem value="cash">Caixa</SelectItem><SelectItem value="gateway">Gateway</SelectItem><SelectItem value="investment">Investimento</SelectItem><SelectItem value="other">Outra</SelectItem></SelectContent></Select></div>
            <div className="space-y-1.5"><Label>Saldo inicial</Label><Input inputMode="decimal" value={openingBalance} onChange={(event) => setOpeningBalance(event.target.value)} /></div>
            <Button onClick={addAccount} disabled={createAccount.isPending} className="sm:col-span-3"><Plus className="mr-2 h-4 w-4" />Adicionar conta</Button>
          </div>
          <div className="space-y-2">{metadata.isLoading && <Loader2 className="mx-auto h-5 w-5 animate-spin text-muted-foreground" />}{metadata.data?.accounts.map((account) => <div key={account.id} className="flex items-center justify-between rounded-xl border px-3 py-2.5"><div><p className="text-sm font-medium">{account.name}</p><p className="text-xs text-muted-foreground">Saldo inicial: {new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(account.opening_balance)}</p></div><div className="flex items-center gap-2">{account.is_default && <Badge variant="outline">Padrão</Badge>}<Button size="icon" variant="ghost" title="Desativar sem apagar histórico" onClick={() => hide('account', account.id)}><EyeOff className="h-4 w-4" /></Button></div></div>)}</div>
        </CardContent>
      </Card>

      <Card className="rounded-2xl">
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><Tags className="h-4 w-4 text-emerald-600" /> Categorias</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-3 rounded-xl border bg-muted/20 p-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2"><Label>Nome da categoria</Label><Input value={categoryName} onChange={(event) => setCategoryName(event.target.value)} placeholder="Ex.: Aluguel" /></div>
            <div className="space-y-1.5"><Label>Tipo</Label><Select value={categoryDirection} onValueChange={(value) => setCategoryDirection(value as FinancialDirection)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="income">Entrada</SelectItem><SelectItem value="expense">Saída</SelectItem></SelectContent></Select></div>
            <div className="space-y-1.5"><Label>Comportamento</Label><Select value={categoryNature} onValueChange={(value) => setCategoryNature(value as FinancialNature)}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="fixed">Fixa</SelectItem><SelectItem value="variable">Variável</SelectItem></SelectContent></Select></div>
            <Button onClick={addCategory} disabled={createCategory.isPending} className="sm:col-span-2"><Plus className="mr-2 h-4 w-4" />Adicionar categoria</Button>
          </div>
          <div className="max-h-[360px] space-y-2 overflow-y-auto pr-1">{metadata.data?.categories.map((category) => <div key={category.id} className="flex items-center justify-between rounded-xl border px-3 py-2.5"><div><p className="text-sm font-medium">{category.name}</p><p className="text-xs text-muted-foreground">{category.direction === 'income' ? 'Entrada' : 'Saída'} · {category.nature === 'fixed' ? 'Fixa' : 'Variável'}</p></div><Button size="icon" variant="ghost" title="Desativar sem apagar histórico" onClick={() => hide('category', category.id)}><EyeOff className="h-4 w-4" /></Button></div>)}</div>
        </CardContent>
      </Card>
    </div>
  );
}
