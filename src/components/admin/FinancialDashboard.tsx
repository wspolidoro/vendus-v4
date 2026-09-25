import { useMemo, useState } from 'react';
import { addDays, endOfMonth, format, startOfMonth, subMonths } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Area, AreaChart, CartesianGrid, ResponsiveContainer, Tooltip as ChartTooltip, XAxis, YAxis } from 'recharts';
import {
  AlertCircle, ArrowDownLeft, ArrowUpRight, Bot, CalendarClock, Check, CircleDollarSign,
  CreditCard, Loader2, Paperclip, Plus, RefreshCw, Settings2, Trash2, TrendingDown, TrendingUp, WalletCards,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Progress } from '@/components/ui/progress';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { toast } from 'sonner';
import {
  type FinancialDirection,
  useDeleteFinancialTransaction,
  useDoppusFinancialHealth,
  useFinancialDashboard,
  useFinancialTransactions,
  useSettleFinancialTransaction,
} from '@/hooks/useFinancialManagement';
import { useSyncPaymentSources } from '@/hooks/useCaktoOrders';
import { FinancialEntryDialog } from './financial/FinancialEntryDialog';
import { FinancialSettingsPanel } from './financial/FinancialSettingsPanel';
import { CaktoSummaryCards } from './payments/CaktoSummaryCards';
import { CaktoOrdersTable } from './payments/CaktoOrdersTable';
import { CaktoAdminPanel } from './payments/CaktoAdminPanel';
import { CommissionManager } from './CommissionManager';
import { DoppusConfigManager } from './integrations/DoppusConfigManager';
import { useMia } from '@/contexts/MiaContext';

const BRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const compactBRL = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', notation: 'compact', maximumFractionDigits: 1 });
type PeriodPreset = 'month' | 'last_month' | '30_days' | '90_days' | 'custom';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error ?? '');
}

function periodFromPreset(preset: PeriodPreset) {
  const now = new Date();
  if (preset === 'last_month') { const month = subMonths(now, 1); return { start: startOfMonth(month), end: endOfMonth(month) }; }
  if (preset === '30_days') return { start: addDays(now, -29), end: now };
  if (preset === '90_days') return { start: addDays(now, -89), end: now };
  return { start: startOfMonth(now), end: endOfMonth(now) };
}

function formatDate(value?: string | null) {
  if (!value) return '—';
  return format(new Date(`${value.slice(0, 10)}T12:00:00`), 'dd MMM', { locale: ptBR });
}

const statusMeta: Record<string, { label: string; className: string }> = {
  paid: { label: 'Realizado', className: 'border-emerald-200 bg-emerald-50 text-emerald-700' },
  pending: { label: 'Pendente', className: 'border-amber-200 bg-amber-50 text-amber-700' },
  cancelled: { label: 'Cancelado', className: 'border-slate-200 bg-slate-50 text-slate-500' },
};

interface FinancialDashboardProps { initialTab?: 'overview' | 'transactions' | 'commissions' | 'receipts' | 'integrations' }

export function FinancialDashboard({ initialTab = 'overview' }: FinancialDashboardProps) {
  const mia = useMia();
  const [activeTab, setActiveTab] = useState(initialTab);
  const [preset, setPreset] = useState<PeriodPreset>('month');
  const initialPeriod = periodFromPreset('month');
  const [start, setStart] = useState(format(initialPeriod.start, 'yyyy-MM-dd'));
  const [end, setEnd] = useState(format(initialPeriod.end, 'yyyy-MM-dd'));
  const [entryOpen, setEntryOpen] = useState(false);
  const [entryDirection, setEntryDirection] = useState<FinancialDirection>('expense');
  const [statusFilter, setStatusFilter] = useState('all');
  const [directionFilter, setDirectionFilter] = useState('all');
  const dashboard = useFinancialDashboard(start, end);
  const transactions = useFinancialTransactions(start, end, statusFilter, directionFilter);
  const settle = useSettleFinancialTransaction();
  const remove = useDeleteFinancialTransaction();
  const sync = useSyncPaymentSources('organization');
  const doppusHealth = useDoppusFinancialHealth();
  const data = dashboard.data;

  const applyPreset = (next: PeriodPreset) => {
    setPreset(next);
    if (next === 'custom') return;
    const period = periodFromPreset(next);
    setStart(format(period.start, 'yyyy-MM-dd')); setEnd(format(period.end, 'yyyy-MM-dd'));
  };
  const openEntry = (direction: FinancialDirection) => { setEntryDirection(direction); setEntryOpen(true); };
  const syncSources = async () => {
    try {
      const result = await sync.mutateAsync();
      await dashboard.refetch();
      if (result.warnings.length) {
        toast.warning(`${result.synced} pagamento(s) sincronizado(s). Uma fonte precisa de atenção.`, { description: result.warnings.join(' · ') });
      } else {
        toast.success(`${result.synced} pagamento(s) sincronizado(s) em todas as fontes.`);
      }
    }
    catch (error: unknown) { toast.error(errorMessage(error) || 'Não foi possível sincronizar os pagamentos.'); }
  };
  const chartData = useMemo(() => (data?.series ?? []).map((item) => ({ ...item, label: format(new Date(`${item.date}T12:00:00`), 'dd/MM') })), [data?.series]);
  const totalExpenseBreakdown = Math.max(data?.expense ?? 0, 1);
  const margin = data?.income ? ((data.net / data.income) * 100) : 0;
  const isMissingSchema = dashboard.error && /financial|get_financial_dashboard|schema cache/i.test(errorMessage(dashboard.error));

  return (
    <div className="space-y-5 pb-8">
      <section className="relative overflow-hidden rounded-3xl border border-emerald-500/20 bg-[#07130f] px-5 py-5 text-white shadow-[0_24px_80px_-38px_rgba(16,185,129,0.55)] sm:px-7">
        <div className="pointer-events-none absolute -right-20 -top-28 h-72 w-72 rounded-full bg-emerald-400/15 blur-3xl" />
        <div className="relative flex flex-col justify-between gap-5 xl:flex-row xl:items-center">
          <div><div className="mb-2 flex items-center gap-2 text-[10px] font-semibold uppercase tracking-[0.24em] text-emerald-300"><CircleDollarSign className="h-3.5 w-3.5" /> Comando financeiro</div><h1 className="text-2xl font-black tracking-tight sm:text-3xl">Financeiro Vendus</h1><p className="mt-1 max-w-2xl text-sm text-slate-300">Caixa real, compromissos e recebimentos em uma única verdade operacional.</p></div>
          <div className="flex flex-wrap items-center gap-2">
            <Select value={preset} onValueChange={(value) => applyPreset(value as PeriodPreset)}><SelectTrigger className="h-10 w-[160px] border-white/10 bg-white/5 text-white"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="month">Este mês</SelectItem><SelectItem value="last_month">Mês passado</SelectItem><SelectItem value="30_days">Últimos 30 dias</SelectItem><SelectItem value="90_days">Últimos 90 dias</SelectItem><SelectItem value="custom">Personalizado</SelectItem></SelectContent></Select>
            {preset === 'custom' && <><Input type="date" value={start} onChange={(event) => setStart(event.target.value)} className="h-10 w-[145px] border-white/10 bg-white/5 text-white [color-scheme:dark]" /><Input type="date" value={end} onChange={(event) => setEnd(event.target.value)} className="h-10 w-[145px] border-white/10 bg-white/5 text-white [color-scheme:dark]" /></>}
            <Button variant="outline" onClick={syncSources} disabled={sync.isPending} className="h-10 border-emerald-400/25 bg-emerald-400/10 text-emerald-200 hover:bg-emerald-400/20 hover:text-white">{sync.isPending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <RefreshCw className="mr-2 h-4 w-4" />} Sincronizar</Button>
            <Button onClick={() => openEntry('expense')} className="h-10 bg-emerald-400 text-slate-950 hover:bg-emerald-300"><Plus className="mr-2 h-4 w-4" /> Lançamento</Button>
          </div>
        </div>
      </section>

      {isMissingSchema && <div className="flex items-start gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-900"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0"/><div><p className="font-semibold">Estrutura financeira ainda não aplicada neste ambiente</p><p className="text-sm">A interface está pronta, mas o banco precisa executar a migração financeira antes de carregar os dados.</p></div></div>}

      {doppusHealth.data?.stale && <div className="flex flex-col gap-3 rounded-2xl border border-amber-300 bg-amber-50 p-4 text-amber-950 sm:flex-row sm:items-center sm:justify-between"><div className="flex items-start gap-3"><AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600"/><div><p className="font-semibold">Doppus sem enviar vendas recentes</p><p className="text-sm">{doppusHealth.data.lastReceivedAt ? `Último evento recebido em ${format(new Date(doppusHealth.data.lastReceivedAt), "dd/MM 'às' HH:mm", { locale: ptBR })}.` : 'Nenhum evento recebido até agora.'} Revise o postback ou configure a sincronização de segurança pela API.</p></div></div><Button variant="outline" className="shrink-0 border-amber-400 bg-white" onClick={() => setActiveTab('integrations')}><Settings2 className="mr-2 h-4 w-4"/>Corrigir integração</Button></div>}

      <Tabs value={activeTab} onValueChange={(value) => setActiveTab(value as typeof activeTab)} className="space-y-5">
        <TabsList className="h-auto w-full justify-start overflow-x-auto rounded-2xl border bg-card p-1.5">
          <TabsTrigger value="overview" className="gap-2 rounded-xl"><TrendingUp className="h-4 w-4" /> Visão geral</TabsTrigger>
          <TabsTrigger value="transactions" className="gap-2 rounded-xl"><WalletCards className="h-4 w-4" /> Lançamentos</TabsTrigger>
          <TabsTrigger value="receipts" className="gap-2 rounded-xl"><CreditCard className="h-4 w-4" /> Recebimentos</TabsTrigger>
          <TabsTrigger value="commissions" className="gap-2 rounded-xl"><CircleDollarSign className="h-4 w-4" /> Comissões</TabsTrigger>
          <TabsTrigger value="integrations" className="gap-2 rounded-xl"><Settings2 className="h-4 w-4" /> Integrações e regras</TabsTrigger>
        </TabsList>

        <TabsContent value="overview" className="space-y-5">
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-4">
            {[
              { label: 'Entradas realizadas', value: data?.income ?? 0, detail: data?.receivable ? `${BRL.format(data.receivable)} a receber` : 'Sem recebíveis no período', icon: ArrowDownLeft, tone: 'emerald' },
              { label: 'Saídas realizadas', value: data?.expense ?? 0, detail: data?.payable ? `${BRL.format(data.payable)} a pagar` : 'Sem pagamentos pendentes', icon: ArrowUpRight, tone: 'rose' },
              { label: 'Resultado líquido', value: data?.net ?? 0, detail: `Margem de ${margin.toFixed(1).replace('.', ',')}%`, icon: data && data.net < 0 ? TrendingDown : TrendingUp, tone: data && data.net < 0 ? 'rose' : 'blue' },
              { label: 'Saldo de compromissos', value: (data?.receivable ?? 0) - (data?.payable ?? 0), detail: `${data?.overdue_count ?? 0} vencido(s) exigem atenção`, icon: CalendarClock, tone: 'amber' },
            ].map((item) => <Card key={item.label} className="rounded-2xl border-border/70 shadow-sm"><CardContent className="p-5"><div className="flex items-start justify-between gap-3"><div><p className="text-xs font-medium text-muted-foreground">{item.label}</p><p className={`mt-2 text-2xl font-black ${item.tone === 'emerald' ? 'text-emerald-600' : item.tone === 'rose' ? 'text-rose-600' : item.tone === 'amber' ? 'text-amber-600' : 'text-blue-600'}`}>{BRL.format(item.value)}</p><p className="mt-1 text-xs text-muted-foreground">{item.detail}</p></div><div className={`rounded-xl p-2.5 ${item.tone === 'emerald' ? 'bg-emerald-50 text-emerald-600' : item.tone === 'rose' ? 'bg-rose-50 text-rose-600' : item.tone === 'amber' ? 'bg-amber-50 text-amber-600' : 'bg-blue-50 text-blue-600'}`}><item.icon className="h-5 w-5" /></div></div></CardContent></Card>)}
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.7fr)_minmax(320px,0.8fr)]">
            <Card className="rounded-2xl"><CardHeader className="pb-2"><div className="flex items-center justify-between"><div><CardTitle className="text-base">Fluxo de caixa</CardTitle><p className="mt-1 text-xs text-muted-foreground">Entradas e saídas realizadas no período</p></div><Badge variant="outline">{format(new Date(`${start}T12:00:00`), 'dd MMM', { locale: ptBR })} — {format(new Date(`${end}T12:00:00`), 'dd MMM', { locale: ptBR })}</Badge></div></CardHeader><CardContent className="pt-3"><div className="h-[300px] w-full"><ResponsiveContainer width="100%" height="100%"><AreaChart data={chartData}><defs><linearGradient id="incomeFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#10b981" stopOpacity={0.28}/><stop offset="95%" stopColor="#10b981" stopOpacity={0}/></linearGradient><linearGradient id="expenseFill" x1="0" y1="0" x2="0" y2="1"><stop offset="5%" stopColor="#f43f5e" stopOpacity={0.2}/><stop offset="95%" stopColor="#f43f5e" stopOpacity={0}/></linearGradient></defs><CartesianGrid strokeDasharray="3 3" vertical={false} stroke="hsl(var(--border))"/><XAxis dataKey="label" axisLine={false} tickLine={false} fontSize={11}/><YAxis axisLine={false} tickLine={false} fontSize={11} tickFormatter={(value) => compactBRL.format(value)}/><ChartTooltip formatter={(value: number) => BRL.format(Number(value))} labelStyle={{ color: '#0f172a' }}/><Area type="monotone" dataKey="income" name="Entradas" stroke="#10b981" strokeWidth={2.5} fill="url(#incomeFill)"/><Area type="monotone" dataKey="expense" name="Saídas" stroke="#f43f5e" strokeWidth={2.2} fill="url(#expenseFill)"/></AreaChart></ResponsiveContainer></div></CardContent></Card>
            <Card className="rounded-2xl"><CardHeader className="pb-3"><CardTitle className="text-base">Composição das saídas</CardTitle></CardHeader><CardContent className="space-y-4">{(data?.expense_categories ?? []).length === 0 ? <div className="flex min-h-52 flex-col items-center justify-center text-center"><CircleDollarSign className="mb-2 h-8 w-8 text-muted-foreground/30"/><p className="text-sm font-medium">Nenhuma saída realizada</p><p className="mt-1 text-xs text-muted-foreground">Registre despesas para acompanhar a composição.</p></div> : data!.expense_categories.map((category) => <div key={category.name}><div className="mb-1.5 flex items-center justify-between gap-3 text-sm"><span className="truncate font-medium">{category.name}</span><span className="shrink-0 text-muted-foreground">{BRL.format(category.value)}</span></div><Progress value={(category.value / totalExpenseBreakdown) * 100} className="h-1.5" /></div>)}<div className="grid grid-cols-2 gap-2 border-t pt-4"><div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Fixas</p><p className="mt-1 font-bold">{BRL.format(data?.fixed_expense ?? 0)}</p></div><div className="rounded-xl bg-slate-50 p-3"><p className="text-[10px] uppercase tracking-wider text-muted-foreground">Variáveis</p><p className="mt-1 font-bold">{BRL.format(data?.variable_expense ?? 0)}</p></div></div></CardContent></Card>
          </div>

          <div className="grid gap-5 xl:grid-cols-[minmax(0,1.4fr)_minmax(320px,0.7fr)]">
            <Card className="rounded-2xl"><CardHeader className="pb-2"><div className="flex items-center justify-between"><CardTitle className="text-base">Movimentos recentes</CardTitle><Button variant="ghost" size="sm" onClick={() => openEntry('income')}><Plus className="mr-1 h-4 w-4"/>Entrada</Button></div></CardHeader><CardContent className="space-y-1">{(data?.recent ?? []).slice(0, 7).map((item) => <div key={item.id} className="flex items-center gap-3 rounded-xl px-2 py-2.5 hover:bg-muted/50"><div className={`rounded-full p-2 ${item.direction === 'income' ? 'bg-emerald-50 text-emerald-600' : 'bg-rose-50 text-rose-600'}`}>{item.direction === 'income' ? <ArrowDownLeft className="h-4 w-4"/> : <ArrowUpRight className="h-4 w-4"/>}</div><div className="min-w-0 flex-1"><p className="truncate text-sm font-medium">{item.description}</p><p className="text-xs text-muted-foreground">{item.category ?? item.provider ?? 'Sem categoria'} · {formatDate(item.competence_date)}</p></div><div className={`text-sm font-bold ${item.direction === 'income' ? 'text-emerald-600' : 'text-foreground'}`}>{item.direction === 'income' ? '+' : '−'} {BRL.format(Number(item.amount))}</div></div>)}{(data?.recent ?? []).length === 0 && <p className="py-10 text-center text-sm text-muted-foreground">Nenhum movimento no período.</p>}</CardContent></Card>
            <Card className="rounded-2xl border-emerald-200 bg-gradient-to-br from-emerald-50 to-white"><CardContent className="p-5"><div className="flex h-10 w-10 items-center justify-center rounded-2xl bg-emerald-500 text-white shadow-lg shadow-emerald-500/20"><Bot className="h-5 w-5"/></div><h3 className="mt-4 font-bold">Converse com a Mia sobre o caixa</h3><p className="mt-2 text-sm leading-6 text-muted-foreground">Pergunte sobre o financeiro ou envie uma foto, PDF, áudio ou comprovante. A Mia lê, prepara e só lança após sua confirmação.</p><div className="mt-4 rounded-xl border bg-white/80 p-3 text-xs text-slate-600">“Mia, analise este comprovante e prepare a saída na categoria correta.”</div><Button onClick={() => mia.openChat({ context: 'financial' })} className="mt-4 w-full bg-emerald-600 hover:bg-emerald-700"><Paperclip className="mr-2 h-4 w-4"/> Abrir chat financeiro</Button></CardContent></Card>
          </div>
        </TabsContent>

        <TabsContent value="transactions" className="space-y-4">
          <div className="flex flex-col justify-between gap-3 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center"><div><h2 className="font-bold">Livro de lançamentos</h2><p className="text-sm text-muted-foreground">Entradas, saídas, contas pagas e compromissos futuros.</p></div><div className="flex flex-wrap gap-2"><Select value={directionFilter} onValueChange={setDirectionFilter}><SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os tipos</SelectItem><SelectItem value="income">Entradas</SelectItem><SelectItem value="expense">Saídas</SelectItem></SelectContent></Select><Select value={statusFilter} onValueChange={setStatusFilter}><SelectTrigger className="w-[140px]"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todos os status</SelectItem><SelectItem value="paid">Realizados</SelectItem><SelectItem value="pending">Pendentes</SelectItem><SelectItem value="cancelled">Cancelados</SelectItem></SelectContent></Select><Button onClick={() => openEntry('expense')}><Plus className="mr-2 h-4 w-4"/>Novo</Button></div></div>
          <Card className="rounded-2xl"><CardContent className="p-0"><div className="overflow-x-auto"><Table><TableHeader><TableRow><TableHead>Data</TableHead><TableHead>Descrição</TableHead><TableHead>Categoria</TableHead><TableHead>Tipo</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Valor</TableHead><TableHead className="text-right">Ações</TableHead></TableRow></TableHeader><TableBody>{transactions.isLoading && <TableRow><TableCell colSpan={7} className="py-10 text-center text-muted-foreground"><Loader2 className="mx-auto h-5 w-5 animate-spin"/></TableCell></TableRow>}{!transactions.isLoading && (transactions.data?.length ?? 0) === 0 && <TableRow><TableCell colSpan={7} className="py-12 text-center text-muted-foreground">Nenhum lançamento encontrado.</TableCell></TableRow>}{transactions.data?.map((item) => { const meta = statusMeta[item.status] ?? statusMeta.pending; const editable = item.source === 'manual' || item.source === 'mia_action'; return <TableRow key={item.id}><TableCell className="whitespace-nowrap text-xs text-muted-foreground">{formatDate(item.competence_date)}</TableCell><TableCell><p className="font-medium">{item.description}</p><p className="text-xs text-muted-foreground">{item.counterparty ?? item.provider ?? (item.source === 'mia_action' ? 'Criado pela Mia' : item.source)}</p></TableCell><TableCell>{item.financial_categories?.name ?? '—'}</TableCell><TableCell><Badge variant="outline" className={item.direction === 'income' ? 'border-emerald-200 text-emerald-700' : 'border-rose-200 text-rose-700'}>{item.direction === 'income' ? 'Entrada' : 'Saída'} · {item.nature === 'fixed' ? 'Fixa' : 'Variável'}</Badge></TableCell><TableCell><Badge variant="outline" className={meta.className}>{meta.label}</Badge></TableCell><TableCell className={`text-right font-bold ${item.direction === 'income' ? 'text-emerald-600' : ''}`}>{item.direction === 'income' ? '+' : '−'} {BRL.format(Number(item.amount))}</TableCell><TableCell className="text-right">{editable && <div className="flex justify-end gap-1">{item.status === 'pending' && <Button size="icon" variant="ghost" title="Marcar como realizado" onClick={() => settle.mutate({ id: item.id, paid: true })}><Check className="h-4 w-4 text-emerald-600"/></Button>}<Button size="icon" variant="ghost" title="Excluir lançamento" onClick={() => remove.mutate(item.id)}><Trash2 className="h-4 w-4 text-muted-foreground"/></Button></div>}</TableCell></TableRow>; })}</TableBody></Table></div></CardContent></Card>
        </TabsContent>

        <TabsContent value="receipts" className="space-y-4"><div><h2 className="text-xl font-bold">Recebimentos conectados</h2><p className="text-sm text-muted-foreground">Pedidos e pagamentos dos gateways alimentam o caixa automaticamente.</p></div><CaktoSummaryCards scope="organization" provider="all"/><CaktoOrdersTable scope="organization" provider="all"/></TabsContent>
        <TabsContent value="commissions"><CommissionManager /></TabsContent>
        <TabsContent value="integrations" className="space-y-5"><FinancialSettingsPanel /><CaktoAdminPanel embedded initialTab="mapping" /><DoppusConfigManager /></TabsContent>
      </Tabs>
      <FinancialEntryDialog open={entryOpen} onOpenChange={setEntryOpen} initialDirection={entryDirection}/>
    </div>
  );
}
