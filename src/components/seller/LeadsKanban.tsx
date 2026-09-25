import { useEffect, useMemo, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { Calendar, Columns3, Expand, List, Loader2, Minimize, Plus, Table2, Target, TrendingUp, Users, WalletCards } from 'lucide-react';
import { usePipelineStages, useMoveLead, useCreateLead, useUpdateLead } from '@/hooks/useLeads';
import { useSellerPipelineFilters, useSellerLeads, useSellerLeadCadences, type SellerLead } from '@/hooks/useSellerPipeline';
import { usePipelineViewSession, restorePipelineScroll, savePipelineScroll } from '@/hooks/usePipelineSession';
import { useOpenLeadConversation } from '@/hooks/useOpenLeadConversation';
import { useTeamMembers } from '@/hooks/useTeam';
import { useAuth } from '@/hooks/useAuth';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { TooltipProvider } from '@/components/ui/tooltip';
import { VisuallyHidden } from '@radix-ui/react-visually-hidden';
import { DealModal } from '@/components/seller/DealModal';
import { CloseLeadDialog } from '@/components/seller/CloseLeadDialog';
import { SellerKanbanFilters } from '@/components/seller/SellerKanbanFilters';
import { PipelineLeadCard } from '@/components/seller/PipelineLeadCard';
import { LeadDetailPage } from '@/components/lead/LeadDetailPage';
import { SquadQueueBanner } from '@/components/seller/SquadQueueBanner';
import { EventModal } from '@/components/calendar/EventModal';
import { useCreateTask } from '@/hooks/useTasks';
import { friendlyLeadOrigin } from '@/lib/leadOrigin';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import { toast } from 'sonner';

interface Props { productId: string; productName: string; organizationId: string; onConversationCreated?: (conversationId: string) => void; }
const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value);
const STAGE_FALLBACK = ['#3b82f6', '#8b5cf6', '#a855f7', '#14b8a6', '#f97316', '#22c55e'];

export function LeadsKanban({ productId, productName, organizationId, onConversationCreated }: Props) {
  const { user, profile } = useAuth();
  const queryClient = useQueryClient();
  const { filters, updateFilter, clearFilters, hasActiveFilters, activeFilterCount } = useSellerPipelineFilters(productId);
  const { data: rawLeads = [], isLoading: leadsLoading } = useSellerLeads(productId, filters, organizationId);
  const { data: cadenceMap = {} } = useSellerLeadCadences(rawLeads);
  const leads = useMemo(() => rawLeads.map(lead => ({ ...lead, cadence: cadenceMap[lead.id] || null })), [rawLeads, cadenceMap]);
  const { data: stages = [], isLoading: stagesLoading } = usePipelineStages(productId);
  const { view, setView, activeStageIndex, setActiveStageIndex } = usePipelineViewSession(productId);
  const moveLead = useMoveLead();
  const createLead = useCreateLead();
  const createTask = useCreateTask();
  const updateLead = useUpdateLead();
  const { data: members = [] } = useTeamMembers(organizationId);
  const boardRef = useRef<HTMLDivElement>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isAddingLead, setIsAddingLead] = useState(false);
  const [newLead, setNewLead] = useState({ name: '', company: '', email: '', phone: '' });
  const [draggedLeadId, setDraggedLeadId] = useState<string | null>(null);
  const [dragOverStageId, setDragOverStageId] = useState<string | null>(null);
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(null);
  const [dealLead, setDealLead] = useState<{ id: string; name: string } | null>(null);
  const [closeLead, setCloseLead] = useState<{ id: string; name: string } | null>(null);
  const [eventLead, setEventLead] = useState<SellerLead | null>(null);
  const [taskLead, setTaskLead] = useState<SellerLead | null>(null);
  const [taskForm, setTaskForm] = useState({ title: '', description: '', date: new Date().toISOString().slice(0, 16) });

  const sortedStages = useMemo(() => [...stages].sort((a, b) => a.order_index - b.order_index), [stages]);
  const lostStageId = sortedStages.find(stage => stage.is_lost)?.id || null;
  const leadsByStage = useMemo(() => new Map(sortedStages.map(stage => [stage.id, leads.filter(lead => lead.current_stage_id === stage.id)])), [leads, sortedStages]);
  const totals = useMemo(() => {
    const value = leads.reduce((sum, lead) => sum + Number(lead.deal_value || 0), 0);
    const withOpportunity = leads.filter(lead => Number(lead.deal_value || 0) > 0);
    return {
      value,
      count: leads.length,
      average: withOpportunity.length ? value / withOpportunity.length : 0,
      opportunityRate: leads.length ? Math.round((withOpportunity.length / leads.length) * 100) : 0,
    };
  }, [leads]);

  const stageColor = (index: number, color?: string | null) => color || STAGE_FALLBACK[index % STAGE_FALLBACK.length];

  useEffect(() => {
    const saved = restorePipelineScroll(productId);
    if (saved && boardRef.current) { boardRef.current.scrollLeft = saved.horizontal; boardRef.current.scrollTop = saved.vertical; }
  }, [productId, view]);
  useEffect(() => () => { const el = boardRef.current; if (el) savePipelineScroll(productId, el.scrollLeft, el.scrollTop); }, [productId]);

  const persistScroll = () => { const el = boardRef.current; if (el) savePipelineScroll(productId, el.scrollLeft, el.scrollTop); };

  const { open: openConversation, resolvingLeadId } = useOpenLeadConversation((conversationId) => {
    persistScroll();
    onConversationCreated?.(conversationId);
  });

  const assign = async (leadId: string, userId: string) => {
    try {
      await updateLead.mutateAsync({ id: leadId, assigned_to: userId });
      queryClient.invalidateQueries({ queryKey: ['seller-pipeline-leads'] });
      toast.success('Responsável atribuído');
    } catch { toast.error('Não foi possível atribuir o responsável'); }
  };

  const openDetail = (lead: SellerLead) => setSelectedLeadId(lead.id);
  const cardProps = (lead: SellerLead) => ({
    lead, members, conversationLoading: resolvingLeadId === lead.id,
    onOpen: () => openDetail(lead), onConversation: () => void openConversation(lead),
    onSchedule: () => setEventLead(lead), onTask: () => { setTaskLead(lead); setTaskForm(prev => ({ ...prev, title: `Follow-up com ${lead.name}` })); },
    onClose: () => setCloseLead({ id: lead.id, name: lead.name }),
    onAssign: (userId: string) => void assign(lead.id, userId),
  });

  const move = async (leadId: string, stageId: string) => {
    const stage = sortedStages.find(item => item.id === stageId);
    const lead = leads.find(item => item.id === leadId);
    if (!stage || !lead || lead.current_stage_id === stageId) return;
    if (stage.is_won) setDealLead({ id: lead.id, name: lead.name });
    try { await moveLead.mutateAsync({ leadId, stageId }); queryClient.invalidateQueries({ queryKey: ['seller-pipeline-leads'] }); if (!stage.is_won) toast.success('Lead movido'); }
    catch { toast.error('Erro ao mover lead'); }
  };

  const addLead = async () => {
    if (!newLead.name.trim()) return toast.error('Nome é obrigatório');
    try {
      await createLead.mutateAsync({ ...newLead, company: newLead.company || null, email: newLead.email || null, phone: newLead.phone || null, product_id: productId, assigned_to: user?.id, organization_id: profile?.organization_id || organizationId, current_stage_id: sortedStages[0]?.id || null });
      setNewLead({ name: '', company: '', email: '', phone: '' }); setIsAddingLead(false); queryClient.invalidateQueries({ queryKey: ['seller-pipeline-leads'] }); toast.success('Lead adicionado');
    } catch { toast.error('Erro ao criar lead'); }
  };

  const saveTask = async () => {
    if (!taskLead || !user?.id || !taskForm.title.trim()) return;
    try { await createTask.mutateAsync({ title: taskForm.title.trim(), description: taskForm.description.trim() || null, due_date: new Date(taskForm.date).toISOString(), user_id: user.id, created_by: user.id, lead_id: taskLead.id, product_id: productId, type: 'task', priority: 'medium', status: 'pending' } as any); setTaskLead(null); toast.success('Tarefa criada'); }
    catch { toast.error('Erro ao criar tarefa'); }
  };

  if (stagesLoading) return <div className="flex justify-center py-20"><Loader2 className="h-8 w-8 animate-spin text-primary" /></div>;
  if (!sortedStages.length) return <div className="flex flex-col items-center justify-center py-20 text-center"><Calendar className="mb-3 h-10 w-10 text-primary" /><h3 className="font-semibold">Pipeline não configurado</h3><p className="text-sm text-muted-foreground">Um administrador precisa configurar as etapas.</p></div>;

  return (
    <TooltipProvider delayDuration={250}>
      <section className={cn('flex min-h-0 flex-col gap-3 bg-background', isFullscreen && 'fixed inset-0 z-50 p-4')}>
        <SquadQueueBanner productId={productId} />

        <header className="flex flex-wrap items-end justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-xl font-bold tracking-tight">Pipeline de Leads</h2>
            <p className="truncate text-xs text-muted-foreground">
              {totals.count} lead{totals.count === 1 ? '' : 's'} <span className="text-border">•</span> {money(totals.value)} no pipeline <span className="text-border">•</span> Ticket {money(totals.average)}
            </p>
          </div>
          <Dialog open={isAddingLead} onOpenChange={setIsAddingLead}>
            <DialogTrigger asChild><Button size="sm" className="shadow-sm"><Plus className="mr-2 h-4 w-4" />Novo Lead</Button></DialogTrigger>
            <DialogContent><DialogHeader><DialogTitle>Adicionar Lead</DialogTitle></DialogHeader><div className="grid gap-3"><Input placeholder="Nome *" value={newLead.name} onChange={e => setNewLead({ ...newLead, name: e.target.value })} /><Input placeholder="Empresa" value={newLead.company} onChange={e => setNewLead({ ...newLead, company: e.target.value })} /><Input placeholder="Email" value={newLead.email} onChange={e => setNewLead({ ...newLead, email: e.target.value })} /><Input placeholder="Telefone" value={newLead.phone} onChange={e => setNewLead({ ...newLead, phone: e.target.value })} /><Button onClick={addLead} disabled={createLead.isPending}>{createLead.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Adicionar Lead'}</Button></div></DialogContent>
          </Dialog>
        </header>

        <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
          {[
            { label: 'Valor no pipeline', value: money(totals.value), icon: TrendingUp },
            { label: 'Leads no período', value: String(totals.count), icon: Users },
            { label: 'Com oportunidade', value: `${totals.opportunityRate}%`, icon: Target },
            { label: 'Ticket médio', value: money(totals.average), icon: WalletCards },
          ].map(metric => (
            <div key={metric.label} className="flex min-w-0 items-center gap-2.5 rounded-xl border border-border/70 bg-card px-3 py-2.5 shadow-[0_1px_2px_rgba(0,0,0,0.04)]">
              <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-primary/10"><metric.icon className="h-4 w-4 text-primary" /></span>
              <div className="min-w-0">
                <p className="truncate text-[10px] font-medium uppercase tracking-wide text-muted-foreground">{metric.label}</p>
                <p className="truncate text-base font-bold leading-tight sm:text-lg">{metric.value}</p>
              </div>
            </div>
          ))}
        </div>

        <SellerKanbanFilters filters={filters} leads={leads} organizationId={organizationId} activeFilterCount={activeFilterCount} onFilterChange={updateFilter} onClearFilters={clearFilters} hasActiveFilters={hasActiveFilters} />

        <div ref={boardRef} onScroll={persistScroll} className="relative min-h-[420px] flex-1 overflow-auto rounded-xl border bg-muted/20">
          {leadsLoading && <div className="absolute inset-0 z-10 flex items-center justify-center bg-background/70"><Loader2 className="h-6 w-6 animate-spin text-primary" /></div>}
          {view === 'kanban' && (
            <div className="hidden h-[calc(100dvh-24rem)] min-h-[420px] gap-3 p-3 md:flex">
              {sortedStages.map((stage, index) => {
                const stageLeads = leadsByStage.get(stage.id) || [];
                const color = stageColor(index, stage.color);
                const isOver = dragOverStageId === stage.id;
                return (
                  <div
                    key={stage.id}
                    className="flex h-full w-[286px] shrink-0 flex-col"
                    onDragOver={e => { e.preventDefault(); setDragOverStageId(stage.id); }}
                    onDragLeave={() => setDragOverStageId(current => (current === stage.id ? null : current))}
                    onDrop={e => { e.preventDefault(); if (draggedLeadId) void move(draggedLeadId, stage.id); setDraggedLeadId(null); setDragOverStageId(null); }}
                  >
                    <div
                      className="flex items-center justify-between rounded-t-xl border border-b-0 px-3 py-2"
                      style={{ borderTopColor: color, borderTopWidth: 3, background: `linear-gradient(180deg, ${color}1f, transparent)` }}
                    >
                      <div className="min-w-0">
                        <h3 className="truncate text-[11px] font-bold uppercase tracking-wide">{stage.name}</h3>
                        <p className="text-[11px] font-medium text-muted-foreground">{money(stageLeads.reduce((sum, lead) => sum + Number(lead.deal_value || 0), 0))}</p>
                      </div>
                      <span className="shrink-0 rounded-full px-2 py-0.5 text-[11px] font-semibold" style={{ background: `${color}22`, color }}>{stageLeads.length}</span>
                    </div>
                    <div
                      className={cn('flex-1 space-y-2 overflow-y-auto rounded-b-xl border bg-muted/20 p-2 transition-colors')}
                      style={isOver ? { background: `${color}14`, borderColor: color } : undefined}
                    >
                      {stageLeads.map(lead => <PipelineLeadCard key={lead.id} {...cardProps(lead)} compact draggable isDragging={draggedLeadId === lead.id} onDragStart={e => { setDraggedLeadId(lead.id); e.dataTransfer.effectAllowed = 'move'; }} />)}
                      {stageLeads.length === 0 && <div className="py-10 text-center text-xs text-muted-foreground">Nenhum lead nesta etapa</div>}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
          {(view === 'kanban' || view === 'list') && <div className={cn('p-3 md:hidden', view === 'list' && 'md:block')}>
            <Select value={String(Math.min(activeStageIndex, sortedStages.length - 1))} onValueChange={value => setActiveStageIndex(Number(value))}><SelectTrigger className="mb-3"><SelectValue /></SelectTrigger><SelectContent>{sortedStages.map((stage, index) => <SelectItem key={stage.id} value={String(index)}>{stage.name} ({(leadsByStage.get(stage.id) || []).length})</SelectItem>)}</SelectContent></Select>
            {view === 'list' ? sortedStages.map(stage => <div key={stage.id} className="mb-4"><div className="mb-2 flex items-center justify-between"><h3 className="text-sm font-semibold">{stage.name}</h3><Badge variant="secondary">{(leadsByStage.get(stage.id) || []).length}</Badge></div><div className="grid gap-2 lg:grid-cols-2 xl:grid-cols-3">{(leadsByStage.get(stage.id) || []).map(lead => <PipelineLeadCard key={lead.id} {...cardProps(lead)} compact />)}</div></div>) : <div className="space-y-2">{(leadsByStage.get(sortedStages[Math.min(activeStageIndex, sortedStages.length - 1)]?.id) || []).map(lead => <PipelineLeadCard key={lead.id} {...cardProps(lead)} />)}</div>}
          </div>}
          {view === 'table' && <div className="min-w-[900px]"><table className="w-full text-sm"><thead className="sticky top-0 bg-card"><tr className="border-b text-left text-xs text-muted-foreground"><th className="p-3">Lead</th><th>Etapa</th><th>Origem</th><th>Responsável</th><th>Temperatura</th><th>Último contato</th><th className="text-right">Valor</th></tr></thead><tbody>{leads.map(lead => <tr key={lead.id} className="cursor-pointer border-b hover:bg-accent/30" onClick={() => openDetail(lead)}><td className="p-3 font-medium">{lead.name}<span className="block text-xs font-normal text-muted-foreground">{lead.phone || lead.email}</span></td><td>{sortedStages.find(stage => stage.id === lead.current_stage_id)?.name || 'Sem etapa'}</td><td>{friendlyLeadOrigin(lead.lead_origin || lead.utm_source || lead.source).label}</td><td>{lead.assignee?.full_name || lead.assignee?.email || 'Sem responsável'}</td><td>{lead.temperature === 'hot' ? 'Quente' : lead.temperature === 'warm' ? 'Morno' : lead.temperature === 'cold' ? 'Frio' : '—'}</td><td>{lead.last_contact_at ? new Date(lead.last_contact_at).toLocaleDateString('pt-BR') : 'Sem contato'}</td><td className="pr-3 text-right font-medium">{Number(lead.deal_value || 0) > 0 ? money(Number(lead.deal_value)) : '—'}</td></tr>)}</tbody></table>{!leads.length && <p className="py-16 text-center text-sm text-muted-foreground">Nenhum lead encontrado</p>}</div>}
        </div>

        <footer className="flex items-center justify-between gap-2 text-xs text-muted-foreground"><span>{leads.length} lead{leads.length === 1 ? '' : 's'} no período</span><div className="flex items-center rounded-md border bg-card p-1"><Button variant={view === 'kanban' ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" onClick={() => setView('kanban')} aria-label="Kanban"><Columns3 className="h-3.5 w-3.5" /></Button><Button variant={view === 'list' ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" onClick={() => setView('list')} aria-label="Lista"><List className="h-3.5 w-3.5" /></Button><Button variant={view === 'table' ? 'secondary' : 'ghost'} size="icon" className="h-7 w-7" onClick={() => setView('table')} aria-label="Tabela"><Table2 className="h-3.5 w-3.5" /></Button><Button variant="ghost" size="icon" className="h-7 w-7" onClick={() => setIsFullscreen(value => !value)} aria-label={isFullscreen ? 'Sair da tela cheia' : 'Tela cheia'}>{isFullscreen ? <Minimize className="h-3.5 w-3.5" /> : <Expand className="h-3.5 w-3.5" />}</Button></div></footer>

        {dealLead && <DealModal isOpen onClose={() => setDealLead(null)} leadId={dealLead.id} leadName={dealLead.name} productId={productId} organizationId={organizationId} />}
        <CloseLeadDialog open={!!closeLead} onOpenChange={open => { if (!open) setCloseLead(null); }} leadId={closeLead?.id || null} leadName={closeLead?.name} lostStageId={lostStageId} />
        <Dialog open={!!selectedLeadId} onOpenChange={open => { if (!open) setSelectedLeadId(null); }}><DialogContent className="h-[90vh] max-w-4xl overflow-hidden p-0"><VisuallyHidden><DialogTitle>Detalhes do Lead</DialogTitle></VisuallyHidden>{selectedLeadId && <LeadDetailPage leadId={selectedLeadId} onBack={() => setSelectedLeadId(null)} isAdminView={false} onConversationCreated={onConversationCreated} />}</DialogContent></Dialog>
        <EventModal open={!!eventLead} onOpenChange={open => { if (!open) setEventLead(null); }} defaultLeadId={eventLead?.id} defaultProductId={productId} />
        <Dialog open={!!taskLead} onOpenChange={open => { if (!open) setTaskLead(null); }}><DialogContent><DialogHeader><DialogTitle>Nova tarefa</DialogTitle></DialogHeader><div className="space-y-3"><div><Label>Título</Label><Input value={taskForm.title} onChange={e => setTaskForm({ ...taskForm, title: e.target.value })} /></div><div><Label>Vencimento</Label><Input type="datetime-local" value={taskForm.date} onChange={e => setTaskForm({ ...taskForm, date: e.target.value })} /></div><div><Label>Descrição</Label><Textarea value={taskForm.description} onChange={e => setTaskForm({ ...taskForm, description: e.target.value })} /></div><Button className="w-full" onClick={saveTask} disabled={createTask.isPending}>Criar tarefa</Button></div></DialogContent></Dialog>
      </section>
    </TooltipProvider>
  );
}
