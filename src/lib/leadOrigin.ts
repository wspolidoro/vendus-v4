/**
 * Converte a origem técnica do lead (webhook:..., utm_source, source) em um
 * rótulo comercial legível para o vendedor. O valor técnico permanece
 * armazenado no banco — aqui apenas apresentamos.
 */
export interface FriendlyOrigin {
  label: string;
  emoji: string;
  /** Classe de cor do badge (token semântico, nunca cor fixa). */
  tone: string;
}

const RULES: Array<{ test: RegExp; emoji: string; tone: string; label?: string }> = [
  { test: /meta|facebook|instagram[_-]?ads|fb[_-]?ads/i, emoji: '🔵', tone: 'bg-info/10 text-info border-info/20', label: 'Meta Ads' },
  { test: /instagram|direct/i, emoji: '📸', tone: 'bg-accent text-accent-foreground border-border', label: 'Instagram' },
  { test: /whats|evolution|wa[_-]?cloud/i, emoji: '🟢', tone: 'bg-primary/10 text-primary border-primary/20', label: 'WhatsApp' },
  { test: /google|adwords|gads/i, emoji: '🔎', tone: 'bg-warning/10 text-warning border-warning/20', label: 'Google' },
  { test: /site|website|organic|organico|landing/i, emoji: '🌐', tone: 'bg-muted text-muted-foreground border-border', label: 'Site' },
  { test: /flowinar|webinar|aula|live/i, emoji: '🎥', tone: 'bg-accent text-accent-foreground border-border' },
  { test: /form|formulario|quiz|funil|funnel/i, emoji: '📝', tone: 'bg-accent text-accent-foreground border-border' },
  { test: /indica|referral|parceiro/i, emoji: '🤝', tone: 'bg-accent text-accent-foreground border-border' },
  { test: /import|planilha|csv/i, emoji: '📥', tone: 'bg-muted text-muted-foreground border-border' },
  { test: /hotmart|doppus|cakto|kiwify|eduzz|compra|checkout/i, emoji: '💳', tone: 'bg-primary/10 text-primary border-primary/20' },
];

function titleCase(value: string) {
  return value
    .split(/\s+/)
    .filter(Boolean)
    .map((word) => (word.length > 3 ? word[0].toUpperCase() + word.slice(1) : word))
    .join(' ');
}

/** Limpa prefixos técnicos, colchetes, parênteses de controle e separadores. */
function cleanup(raw: string) {
  let value = raw.trim();
  value = value.replace(/^(webhook|integration|integracao|api|source|canal)\s*[:|-]\s*/i, '');
  value = value.replace(/\[[^\]]*\]/g, ' ');
  value = value.replace(/\((?:recor\w*|recorrente|auto\w*|v\d+|teste)\)/gi, ' ');
  value = value.replace(/[._-]+/g, ' ');
  value = value.replace(/\s{2,}/g, ' ').trim();
  // Corta reticências / truncamentos herdados de nomes longos
  value = value.replace(/\.{2,}$/, '').trim();
  return value;
}

export function friendlyLeadOrigin(raw?: string | null): FriendlyOrigin {
  if (!raw || !raw.trim()) {
    return { label: 'Sem origem', emoji: '•', tone: 'bg-muted text-muted-foreground border-border' };
  }

  const cleaned = cleanup(raw);
  const rule = RULES.find((item) => item.test.test(raw) || item.test.test(cleaned));

  if (rule) {
    return {
      label: rule.label || titleCase(cleaned) || 'Origem',
      emoji: rule.emoji,
      tone: rule.tone,
    };
  }

  return {
    label: titleCase(cleaned).slice(0, 28) || 'Origem',
    emoji: '🏷️',
    tone: 'bg-muted text-muted-foreground border-border',
  };
}
