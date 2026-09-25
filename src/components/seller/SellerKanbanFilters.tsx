import { useEffect, useMemo, useState } from 'react';
import { CalendarDays, Filter, Search, Thermometer, UserRound, X } from 'lucide-react';
import { format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { useCustomFields } from '@/hooks/useCustomFields';
import { useTeamMembers } from '@/hooks/useTeam';
import { useMyPermissions } from '@/hooks/useUserPermissions';
import type { SellerLead, SellerPipelineFilters } from '@/hooks/useSellerPipeline';

interface Props {
  filters: SellerPipelineFilters;
  leads: SellerLead[];
  organizationId: string;
  activeFilterCount: number;
  onFilterChange: <K extends keyof SellerPipelineFilters>(key: K, value: SellerPipelineFilters[K]) => void;
  onClearFilters: () => void;
  hasActiveFilters: boolean;
}

export function SellerKanbanFilters({ filters, leads, organizationId, activeFilterCount, onFilterChange, onClearFilters, hasActiveFilters }: Props) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState(filters);
  const { fields } = useCustomFields();
  const { data: members = [] } = useTeamMembers(organizationId);
  const { data: permissions } = useMyPermissions();
  const canFilterSeller = !!permissions?.view_all_kanban_cards;
  useEffect(() => setDraft(filters), [filters]);

  const origins = useMemo(() => [...new Set(leads.map(lead => lead.lead_origin || lead.utm_source || lead.source).filter(Boolean) as string[])].sort(), [leads]);
  const activeFields = (fields || []).filter(field => field.is_active);
  const apply = () => {
    (Object.keys(draft) as Array<keyof SellerPipelineFilters>).forEach(key => onFilterChange(key, draft[key] as never));
    setOpen(false);
  };

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-2">
        <Select value={filters.origin} onValueChange={value => onFilterChange('origin', value)}>
          <SelectTrigger className="h-9 w-[180px]"><SelectValue placeholder="Todas as origens" /></SelectTrigger>
          <SelectContent><SelectItem value="all">Todas as origens</SelectItem>{origins.map(origin => <SelectItem key={origin} value={origin}>{origin}</SelectItem>)}</SelectContent>
        </Select>
        {canFilterSeller && (
          <Select value={filters.assigneeId} onValueChange={value => onFilterChange('assigneeId', value)}>
            <SelectTrigger className="h-9 w-[180px]"><UserRound className="mr-2 h-4 w-4 text-muted-foreground" /><SelectValue placeholder="Todos vendedores" /></SelectTrigger>
            <SelectContent><SelectItem value="all">Todos vendedores</SelectItem><SelectItem value="unassigned">Sem responsável</SelectItem>{members.map((member: any) => <SelectItem key={member.id} value={member.id}>{member.full_name || member.email}</SelectItem>)}</SelectContent>
          </Select>
        )}
        <Button variant="outline" className="h-9" onClick={() => setOpen(true)}>
          <Filter className="mr-2 h-4 w-4" />Filtros
          {activeFilterCount > 0 && <Badge className="ml-2 h-5 min-w-5 justify-center px-1.5">{activeFilterCount}</Badge>}
        </Button>
        <div className="relative ml-auto min-w-[220px] flex-1 sm:max-w-sm">
          <Search className="absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
          <Input className="h-9 pl-9" placeholder="Buscar lead, empresa, email..." value={filters.search} onChange={event => onFilterChange('search', event.target.value)} />
        </div>
      </div>

      {hasActiveFilters && (
        <div className="flex flex-wrap gap-1.5">
          {filters.temperature !== 'all' && <Badge variant="secondary">Temperatura: {filters.temperature === 'hot' ? 'Quente' : filters.temperature === 'warm' ? 'Morno' : 'Frio'}<X className="ml-1 h-3 w-3 cursor-pointer" onClick={() => onFilterChange('temperature', 'all')} /></Badge>}
          {filters.origin !== 'all' && <Badge variant="secondary">Origem: {filters.origin}<X className="ml-1 h-3 w-3 cursor-pointer" onClick={() => onFilterChange('origin', 'all')} /></Badge>}
          {filters.minValue !== null && <Badge variant="secondary">A partir de R$ {filters.minValue}<X className="ml-1 h-3 w-3 cursor-pointer" onClick={() => onFilterChange('minValue', null)} /></Badge>}
          {filters.customFieldValue && <Badge variant="secondary">Palavra: {filters.customFieldValue}<X className="ml-1 h-3 w-3 cursor-pointer" onClick={() => onFilterChange('customFieldValue', '')} /></Badge>}
          <Button variant="ghost" size="sm" className="h-6 px-2 text-xs" onClick={onClearFilters}>Limpar tudo</Button>
        </div>
      )}

      <Popover open={open} onOpenChange={setOpen}>
        <PopoverTrigger asChild><span className="hidden" /></PopoverTrigger>
        <PopoverContent align="start" className="w-[min(92vw,680px)] p-0">
          <div className="border-b px-4 py-3"><h3 className="font-semibold">Filtros da Pipeline</h3><p className="text-xs text-muted-foreground">Refine sua operação sem perder o contexto atual.</p></div>
          <div className="grid gap-4 p-4 sm:grid-cols-2">
            <div className="space-y-2"><label className="text-xs font-medium">Data inicial</label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start font-normal"><CalendarDays className="mr-2 h-4 w-4" />{draft.dateFrom ? format(draft.dateFrom, 'dd/MM/yyyy') : 'Sem início'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={draft.dateFrom || undefined} onSelect={date => setDraft(prev => ({ ...prev, dateFrom: date || null }))} locale={ptBR} /></PopoverContent></Popover></div>
            <div className="space-y-2"><label className="text-xs font-medium">Data final</label><Popover><PopoverTrigger asChild><Button variant="outline" className="w-full justify-start font-normal"><CalendarDays className="mr-2 h-4 w-4" />{draft.dateTo ? format(draft.dateTo, 'dd/MM/yyyy') : 'Hoje'}</Button></PopoverTrigger><PopoverContent className="w-auto p-0"><Calendar mode="single" selected={draft.dateTo || undefined} onSelect={date => setDraft(prev => ({ ...prev, dateTo: date || null }))} locale={ptBR} /></PopoverContent></Popover></div>
            <div className="space-y-2"><label className="text-xs font-medium">Valor mínimo</label><Input type="number" placeholder="R$ 0" value={draft.minValue ?? ''} onChange={e => setDraft(prev => ({ ...prev, minValue: e.target.value ? Number(e.target.value) : null }))} /></div>
            <div className="space-y-2"><label className="text-xs font-medium">Temperatura</label><Select value={draft.temperature} onValueChange={value => setDraft(prev => ({ ...prev, temperature: value as SellerPipelineFilters['temperature'] }))}><SelectTrigger><Thermometer className="mr-2 h-4 w-4" /><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">Todas</SelectItem><SelectItem value="hot">Quente</SelectItem><SelectItem value="warm">Morno</SelectItem><SelectItem value="cold">Frio</SelectItem></SelectContent></Select></div>
            {activeFields.length > 0 && <><div className="space-y-2"><label className="text-xs font-medium">Campo personalizado</label><Select value={draft.customFieldKey || 'none'} onValueChange={value => setDraft(prev => ({ ...prev, customFieldKey: value === 'none' ? '' : value }))}><SelectTrigger><SelectValue placeholder="Selecione" /></SelectTrigger><SelectContent><SelectItem value="none">Nenhum</SelectItem>{activeFields.map(field => <SelectItem key={field.id} value={field.field_key}>{field.name}</SelectItem>)}</SelectContent></Select></div><div className="space-y-2"><label className="text-xs font-medium">Palavra-chave</label><Input disabled={!draft.customFieldKey} value={draft.customFieldValue} onChange={e => setDraft(prev => ({ ...prev, customFieldValue: e.target.value }))} placeholder="Trecho do valor" /></div></>}
            <div className="space-y-2"><label className="text-xs font-medium">Ordenar por</label><Select value={draft.sortBy} onValueChange={value => setDraft(prev => ({ ...prev, sortBy: value as SellerPipelineFilters['sortBy'] }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="created_at">Data de criação</SelectItem><SelectItem value="deal_value">Valor</SelectItem><SelectItem value="last_contact_at">Último contato</SelectItem></SelectContent></Select></div>
            <div className="space-y-2"><label className="text-xs font-medium">Direção</label><Select value={draft.sortDirection} onValueChange={value => setDraft(prev => ({ ...prev, sortDirection: value as 'asc' | 'desc' }))}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="desc">Maior / mais recente</SelectItem><SelectItem value="asc">Menor / mais antigo</SelectItem></SelectContent></Select></div>
          </div>
          <div className="flex justify-between border-t p-3"><Button variant="ghost" onClick={() => { onClearFilters(); setOpen(false); }}>Limpar filtros</Button><Button onClick={apply}>Aplicar filtros</Button></div>
        </PopoverContent>
      </Popover>
    </div>
  );
}
