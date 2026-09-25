import { Building2, Loader2, Mail, UserRoundX } from 'lucide-react';
import { Link } from 'react-router-dom';
import { Button } from '@/components/ui/button';

interface AccessNotFoundPanelProps {
  email?: string | null;
  isGoogleLoading?: boolean;
  blockedBeforeCreation?: boolean;
  platformName?: string;
  onRetryGoogle: () => void | Promise<void>;
  onUseEmail: () => void | Promise<void>;
}

function GoogleIcon({ className = 'h-5 w-5' }: { className?: string }) {
  return (
    <svg aria-hidden="true" className={className} viewBox="0 0 24 24">
      <path fill="#4285F4" d="M21.6 12.23c0-.71-.06-1.4-.18-2.06H12v3.9h5.38a4.6 4.6 0 0 1-2 3.02v2.53h3.24c1.9-1.75 2.98-4.33 2.98-7.39Z" />
      <path fill="#34A853" d="M12 22c2.7 0 4.97-.9 6.62-2.38l-3.24-2.53c-.9.6-2.04.96-3.38.96-2.6 0-4.8-1.76-5.6-4.12H3.06v2.6A10 10 0 0 0 12 22Z" />
      <path fill="#FBBC05" d="M6.4 13.93A6.03 6.03 0 0 1 6.08 12c0-.67.12-1.32.32-1.93v-2.6H3.06A10 10 0 0 0 2 12c0 1.62.39 3.16 1.06 4.53l3.34-2.6Z" />
      <path fill="#EA4335" d="M12 5.95c1.48 0 2.79.5 3.83 1.5l2.86-2.87A9.6 9.6 0 0 0 12 2a10 10 0 0 0-8.94 5.47l3.34 2.6c.8-2.36 3-4.12 5.6-4.12Z" />
    </svg>
  );
}

export function AccessNotFoundPanel({
  email,
  isGoogleLoading = false,
  platformName = 'Vendus',
  onRetryGoogle,
  onUseEmail,
}: AccessNotFoundPanelProps) {
  const displayPlatformName = platformName.trim() || 'Vendus';

  return (
    <div className="space-y-6 text-center" role="status" aria-live="polite">
      <div className="mx-auto flex h-20 w-20 items-center justify-center rounded-3xl border-2 border-primary/80 bg-primary/[0.04] shadow-[0_0_28px_hsl(var(--primary)/0.08)]">
        <UserRoundX className="h-10 w-10 text-primary" strokeWidth={1.8} />
      </div>

      <div className="space-y-3">
        <h2 className="text-2xl font-bold leading-tight text-foreground sm:text-3xl">
          Não encontramos acesso
          <br />
          para este e-mail
        </h2>
        <p className="text-sm leading-relaxed text-muted-foreground sm:text-base">
          A conta selecionada ainda não está vinculada
          <br className="hidden sm:block" /> a nenhuma empresa no {`${displayPlatformName}.`}
        </p>
      </div>

      {email && (
        <div className="flex items-center gap-4 rounded-xl border border-border bg-card/35 px-5 py-4 text-left shadow-sm">
          <GoogleIcon className="h-8 w-8 shrink-0" />
          <div className="min-w-0">
            <p className="text-[10px] font-medium uppercase tracking-wide text-muted-foreground">
              Conta selecionada
            </p>
            <p className="truncate text-sm font-semibold text-foreground sm:text-base">
              {email}
            </p>
          </div>
        </div>
      )}

      <div className="flex items-center gap-4 rounded-xl border border-blue-400/20 bg-blue-400/[0.08] px-5 py-4 text-left">
        <Mail className="h-6 w-6 shrink-0 text-blue-200/80" strokeWidth={1.8} />
        <p className="text-sm leading-relaxed text-muted-foreground">
          Recebeu um convite? Abra o link enviado
          <br className="hidden sm:block" /> ao seu e-mail para concluir o acesso.
        </p>
      </div>

      <div className="space-y-3">
        <Button
          type="button"
          className="h-12 w-full gap-3 text-base"
          onClick={onRetryGoogle}
          disabled={isGoogleLoading}
        >
          {isGoogleLoading ? <Loader2 className="h-5 w-5 animate-spin" /> : <GoogleIcon />}
          Entrar com outra conta Google
        </Button>

        <Button type="button" variant="outline" className="h-12 w-full text-base" asChild>
          <Link to="/vendas">
            <Building2 className="mr-2 h-5 w-5" />
            Conhecer planos
          </Link>
        </Button>

        <Button type="button" variant="ghost" className="w-full" onClick={onUseEmail}>
          Entrar com e-mail e senha
        </Button>
      </div>

      <p className="text-xs leading-relaxed text-muted-foreground">
        Você só irá para a página de planos se escolher “Conhecer planos”.
      </p>
    </div>
  );
}
