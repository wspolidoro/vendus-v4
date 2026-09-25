import { memo, useState } from 'react';
import { formatDistanceToNow, isPast, differenceInMinutes, format } from 'date-fns';
import { ptBR } from 'date-fns/locale';
import { CalendarPlus, CheckSquare, Clock3, Ellipsis, Eye, Flame, Loader2, MessageCircle, Snowflake, ThermometerSun, TriangleAlert, UserRound, XCircle, Zap } from 'lucide-react';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { cn } from '@/lib/utils';
import { friendlyLeadOrigin } from '@/lib/leadOrigin';
import type { SellerLead } from '@/hooks/useSellerPipeline';

export interface AssignableMember { id: string; full_name?: string | null; email?: string | null; avatar_url?: string | null }

interface Props {
  lead: SellerLead;
  compact?: boolean;
  draggable?: boolean;
  isDragging?: boolean;
  conversationLoading?: boolean;
  members?: AssignableMember[];
  onDragStart?: (event: React.DragEvent) => void;
  onOpen: () => void;
  onConversation: () => void;
  onSchedule: () => void;
  onTask: () => void;
  onClose: () => void;
  onAssign?: (userId: string) => void;
}

const temperature = {
  hot: { label: 'Quente', icon: Flame, className: 'text-destructive bg-destructive/10 border-destructive/20' },
  warm: { label: 'Morno', icon: ThermometerSun, className: 'text-warning bg-warning/10 border-warning/20' },
  cold: { label: 'Frio', icon: Snowflake, className: 'text-info bg-info/10 border-info/20' },
} as const;

const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value);
const initials = (name: string) => name.split(/\s+/).slice(0, 2).map(part => part[0]).join('').toUpperCase();

function IconAction({ label, onClick, children, variant = 'ghost', loading }: { label: string; onClick: () => void; children: React.ReactNode; variant?: 'ghost' | 'whatsapp'; loading?: boolean }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={loading}
          className={cn(
            'h-7 w-7 rounded-md transition-all',
            variant === 'whatsapp'
              ? 'bg-primary/10 text-primary hover:bg-primary hover:text-primary-foreground'
              : 'text-muted-foreground opacity-70 group-hover:opacity-100 hover:text-foreground',
          )}
          aria-label={label}
          onClick={(e) => { e.stopPropagation(); onClick(); }}
        >
          {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : children}
        </Button>
      </TooltipTrigger>
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  );
}

export const PipelineLeadCard = memo(function PipelineLeadCard({
  lead, compact, draggable, isDragging, conversationLoading, members = [],
  onDragStart, onOpen, onConversation, onSchedule, onTask, onClose, onAssign,
}: Props) {
  const [assignOpen, setAssignOpen] = useState(false);
  const temp = lead.temperature ? temperature[lead.temperature] : null;
  const TempIcon = temp?.icon;
  const origin = friendlyLeadOrigin(lead.lead_origin || lead.utm_source || lead.source);
  const hasPhone = !!(lead.phone && lead.phone.replace(/\D/g, '').length >= 10);

  const lastContactDate = lead.last_contact_at ? new Date(lead.last_contact_at) : null;
  const lastContact = lastContactDate ? formatDistanceToNow(lastContactDate, { addSuffix: true, locale: ptBR }) : 'Sem contato';
  const staleHours = lastContactDate ? differenceInMinutes(new Date(), lastContactDate) / 60 : null;

  const nextRun = lead.cadence?.next_run_at ? new Date(lead.cadence.next_run_at) : null;
  const cadenceLate = nextRun ? isPast(nextRun) : false;
  const minutesToNext = nextRun ? differenceInMinutes(nextRun, new Date()) : null;
  const nextSoon = minutesToNext !== null && minutesToNext >= 0 && minutesToNext <= 60;

  // "Sem responsável" só vira alerta quando é realmente acionável.
  const unassignedCritical = !lead.assignee && (lead.temperature === 'hot' || (staleHours ?? 999) > 24 || lastContactDate === null);
  const needsAttention = cadenceLate;

  return (
    <article
      draggable={draggable}
      onDragStart={onDragStart}
      onClick={onOpen}
      className={cn(
        'group relative cursor-pointer rounded-lg border border-border/80 bg-card p-2.5 shadow-sm',
        'transition-all duration-150 hover:-translate-y-0.5 hover:border-primary/40 hover:shadow-md',
        needsAttention && 'border-l-[3px] border-l-destructive',
        !needsAttention && lead.temperature === 'hot' && 'border-l-[3px] border-l-warning',
        isDragging && 'opacity-50',
        compact && 'p-2',
      )}
    >
      {/* Nível 1 — identidade + oportunidade */}
      <div className="flex items-start justify-between gap-2">
        <div className="flex min-w-0 items-center gap-2">
          <Avatar className="h-7 w-7 shrink-0 border border-border">
            <AvatarFallback className="bg-primary/10 text-[10px] font-semibold text-primary">{initials(lead.name || '?')}</AvatarFallback>
          </Avatar>
          <div className="min-w-0">
            <h4 className="truncate text-sm font-semibold leading-tight text-foreground">{lead.name}</h4>
            <span className="truncate text-[11px] text-muted-foreground">{lead.company || lead.phone || lead.email || '—'}</span>
          </div>
        </div>
        {!!lead.deal_value && Number(lead.deal_value) > 0 && (
          <span className="shrink-0 rounded-md bg-primary/10 px-1.5 py-0.5 text-[13px] font-bold tabular-nums text-primary">
            {money(Number(lead.deal_value))}
          </span>
        )}
      </div>

      {/* Nível 2 — origem + temperatura */}
      <div className="mt-2 flex flex-wrap items-center gap-1.5">
        <Badge variant="outline" className={cn('max-w-[150px] gap-1 truncate border px-1.5 py-0 text-[10px] font-medium', origin.tone)}>
          <span aria-hidden>{origin.emoji}</span>
          <span className="truncate">{origin.label}</span>
        </Badge>
        {temp && TempIcon && (
          <Badge variant="outline" className={cn('gap-1 border px-1.5 py-0 text-[10px] font-medium', temp.className)}>
            <TempIcon className="h-3 w-3" />{temp.label}
          </Badge>
        )}
      </div>

      {/* Nível 3 — responsável + último contato */}
      <div className="mt-2 flex items-center justify-between gap-2 text-[11px] text-muted-foreground">
        {lead.assignee ? (
          <span className="inline-flex min-w-0 items-center gap-1.5">
            <Avatar className="h-4 w-4"><AvatarImage src={lead.assignee.avatar_url || undefined} alt="" /><AvatarFallback className="text-[7px]">{initials(lead.assignee.full_name || lead.assignee.email || 'V')}</AvatarFallback></Avatar>
            <span className="truncate">{lead.assignee.full_name || lead.assignee.email}</span>
          </span>
        ) : (
          <Popover open={assignOpen} onOpenChange={setAssignOpen}>
            <PopoverTrigger asChild>
              <button
                type="button"
                onClick={(e) => { e.stopPropagation(); setAssignOpen(true); }}
                className={cn(
                  'inline-flex items-center gap-1 rounded px-1 py-0.5 text-[11px] transition-colors hover:bg-accent',
                  unassignedCritical ? 'font-medium text-warning' : 'text-muted-foreground/70',
                )}
              >
                {unassignedCritical ? <TriangleAlert className="h-3 w-3" /> : <UserRound className="h-3 w-3" />}
                Sem responsável
              </button>
            </PopoverTrigger>
            <PopoverContent align="start" className="w-56 p-1" onClick={(e) => e.stopPropagation()}>
              <p className="px-2 py-1.5 text-[11px] font-medium text-muted-foreground">Atribuir a</p>
              <div className="max-h-56 overflow-y-auto">
                {members.length === 0 && <p className="px-2 py-2 text-xs text-muted-foreground">Nenhum vendedor disponível.</p>}
                {members.map((member) => (
                  <button
                    key={member.id}
                    type="button"
                    className="flex w-full items-center gap-2 rounded px-2 py-1.5 text-left text-xs hover:bg-accent"
                    onClick={() => { onAssign?.(member.id); setAssignOpen(false); }}
                  >
                    <Avatar className="h-5 w-5"><AvatarImage src={member.avatar_url || undefined} alt="" /><AvatarFallback className="text-[8px]">{initials(member.full_name || member.email || 'V')}</AvatarFallback></Avatar>
                    <span className="truncate">{member.full_name || member.email}</span>
                  </button>
                ))}
              </div>
            </PopoverContent>
          </Popover>
        )}
        <span className="inline-flex shrink-0 items-center gap-1"><Clock3 className="h-3 w-3" />{lastContact}</span>
      </div>

      {/* Nível 4 — cadência / próxima ação */}
      {(lead.cadence || nextRun) && (
        <div className="mt-1.5 flex items-center justify-between gap-2 text-[11px]">
          {lead.cadence && (
            <span className="inline-flex items-center gap-1 font-medium text-primary">
              <Zap className="h-3 w-3" />Dia {lead.cadence.current_step} de {lead.cadence.total_steps || '—'}
            </span>
          )}
          {nextRun && (
            <span className={cn(
              'inline-flex shrink-0 items-center gap-1 font-medium',
              cadenceLate ? 'text-destructive' : nextSoon ? 'text-warning' : 'text-muted-foreground',
            )}>
              {cadenceLate
                ? `⚠ Atrasado ${formatDistanceToNow(nextRun, { locale: ptBR })}`
                : nextSoon
                  ? `Próximo em ${minutesToNext} min`
                  : `Próximo ${format(nextRun, "dd/MM' • 'HH:mm", { locale: ptBR })}`}
            </span>
          )}
        </div>
      )}

      {/* Nível 5 — ações */}
      <div className="mt-2 flex items-center gap-1 border-t border-border/70 pt-1.5" onClick={(e) => e.stopPropagation()}>
        {hasPhone ? (
          <IconAction label="Abrir conversa no Inbox" onClick={onConversation} variant="whatsapp" loading={conversationLoading}>
            <MessageCircle className="h-3.5 w-3.5" />
          </IconAction>
        ) : (
          <Tooltip>
            <TooltipTrigger asChild>
              <span><Button variant="ghost" size="icon" className="h-7 w-7 opacity-40" disabled aria-label="Sem WhatsApp"><MessageCircle className="h-3.5 w-3.5" /></Button></span>
            </TooltipTrigger>
            <TooltipContent>Este lead não possui WhatsApp vinculado.</TooltipContent>
          </Tooltip>
        )}
        <IconAction label="Agendar" onClick={onSchedule}><CalendarPlus className="h-3.5 w-3.5" /></IconAction>
        <IconAction label="Criar tarefa" onClick={onTask}><CheckSquare className="h-3.5 w-3.5" /></IconAction>
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" className="ml-auto h-7 w-7 text-muted-foreground opacity-70 group-hover:opacity-100" aria-label="Mais ações"><Ellipsis className="h-3.5 w-3.5" /></Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-48">
            <DropdownMenuItem onSelect={onOpen}><Eye className="mr-2 h-4 w-4" />Abrir lead</DropdownMenuItem>
            <DropdownMenuItem onSelect={onConversation} disabled={!hasPhone}><MessageCircle className="mr-2 h-4 w-4" />Abrir conversa no Inbox</DropdownMenuItem>
            <DropdownMenuItem onSelect={onTask}><CheckSquare className="mr-2 h-4 w-4" />Criar tarefa</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={onClose} className="text-destructive focus:text-destructive"><XCircle className="mr-2 h-4 w-4" />Encerrar lead</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
    </article>
  );
});
