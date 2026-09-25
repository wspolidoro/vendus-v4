import { Navigate, useNavigate } from 'react-router-dom';
import { useAuth } from '@/hooks/useAuth';
import { AlertTriangle, Loader2 } from 'lucide-react';
import { useEffect, useState } from 'react';
import { OrgSuspendedGate } from '@/components/billing/OrgSuspendedGate';
import { useOrganizationStatus } from '@/hooks/useOrganizationStatus';
import { AccessNotFoundPanel } from '@/components/auth/AccessNotFoundPanel';
import { supabase } from '@/integrations/supabase/client';
import { startGoogleSignIn } from '@/lib/google-auth';
import { isAccessNotFoundError, translateAuthError } from '@/lib/auth-errors';
import { toast } from 'sonner';


interface ProtectedRouteProps {
  children: React.ReactNode;
  requiredRole?: 'admin' | 'manager' | 'seller';
}

export function ProtectedRoute({ children, requiredRole }: ProtectedRouteProps) {
  const {
    user,
    roles,
    isLoading,
    profile,
    accessDataStatus,
    retryAccessData,
    isAdmin,
    isManager,
    isSuperAdmin,
  } = useAuth();
  const { isSuspended, loaded: statusLoaded } = useOrganizationStatus();
  const [stuck, setStuck] = useState(false);

  useEffect(() => {
    if (!isLoading) return;
    const t = setTimeout(() => setStuck(true), 6000);
    return () => clearTimeout(t);
  }, [isLoading]);

  const showLoader =
    isLoading ||
    (!!user && accessDataStatus === 'loading') ||
    (!!user && !!profile?.organization_id && !isSuperAdmin() && !statusLoaded);

  if (showLoader) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 p-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">
          {stuck ? 'Demorando mais que o esperado…' : 'Entrando…'}
        </p>
        {stuck && (
          <button
            onClick={() => window.location.reload()}
            className="text-sm font-medium text-primary underline-offset-4 hover:underline"
          >
            Tentar novamente
          </button>
        )}
      </div>
    );
  }

  if (!user) {
    const currentPath = window.location.pathname + window.location.search;
    const next = currentPath && currentPath !== '/login' ? `?next=${encodeURIComponent(currentPath)}` : '';
    return <Navigate to={`/login${next}`} replace />;
  }

  // A verificação de perfil/tenant é uma fronteira de segurança. Falhas de
  // rede, RLS ou timeout nunca podem liberar o conteúdo protegido.
  if (accessDataStatus === 'error' || accessDataStatus === 'idle') {
    return <AccessVerificationError onRetry={retryAccessData} />;
  }

  // Contas legadas criadas antes do bloqueio também não podem entrar no app.
  // Se houver convite pendente para o e-mail, conduzimos o usuário ao aceite;
  // caso contrário, mostramos a mesma decisão segura da tela de login.
  if (accessDataStatus === 'missing-profile' || (!profile?.organization_id && !isSuperAdmin())) {
    return <AccessResolutionGate email={user.email} />;
  }

  // Força troca de senha no primeiro acesso (senha provisória)
  const mustChange = profile?.must_change_password === true;
  if (mustChange && window.location.pathname !== '/trocar-senha') {
    const back = window.location.pathname + window.location.search;
    return <Navigate to={`/trocar-senha?next=${encodeURIComponent(back)}`} replace />;
  }

  if (requiredRole) {
    const hasRole = requiredRole === 'admin'
      ? isAdmin()
      : requiredRole === 'manager'
        ? isManager()
        : roles.includes(requiredRole);

    if (!hasRole) {
      return <Navigate to="/" replace />;
    }
  }

  // Empresa suspensa: bloqueia o app inteiro. Para admin, libera apenas
  // /admin?tab=plan para regularizar; demais rotas/abas são redirecionadas.
  if (isSuspended && !isSuperAdmin()) {
    const params = new URLSearchParams(window.location.search);
    const isAdminRoute = window.location.pathname.startsWith('/admin');
    const onPlanRoute = isAdminRoute && params.get('tab') === 'plan';
    if (isAdminRoute && !onPlanRoute) {
      return <Navigate to="/admin?tab=plan" replace />;
    }
    if (!isAdminRoute) {
      return <OrgSuspendedGate />;
    }
  }

  return <>{children}</>;
}

function AccessVerificationError({ onRetry }: { onRetry: () => Promise<void> }) {
  const { signOut } = useAuth();
  const navigate = useNavigate();
  const [isRetrying, setIsRetrying] = useState(false);

  const handleRetry = async () => {
    setIsRetrying(true);
    try {
      await onRetry();
    } finally {
      setIsRetrying(false);
    }
  };

  const handleBackToLogin = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-6 text-center shadow-xl sm:p-8">
        <AlertTriangle className="mx-auto h-10 w-10 text-amber-500" />
        <h1 className="mt-4 text-xl font-semibold text-foreground">Não foi possível verificar seu acesso</h1>
        <p className="mt-2 text-sm text-muted-foreground">
          Por segurança, o Vendus não liberou o painel. Verifique sua conexão e tente novamente.
        </p>
        <div className="mt-6 grid gap-3">
          <button
            type="button"
            onClick={handleRetry}
            disabled={isRetrying}
            className="inline-flex h-11 items-center justify-center rounded-md bg-primary px-4 text-sm font-medium text-primary-foreground disabled:opacity-60"
          >
            {isRetrying ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Tentar novamente'}
          </button>
          <button
            type="button"
            onClick={handleBackToLogin}
            className="h-11 rounded-md border border-border px-4 text-sm font-medium text-foreground"
          >
            Voltar ao login
          </button>
        </div>
      </div>
    </div>
  );
}

function AccessResolutionGate({ email }: { email?: string | null }) {
  const navigate = useNavigate();
  const { signOut } = useAuth();
  const [isResolving, setIsResolving] = useState(true);
  const [isGoogleLoading, setIsGoogleLoading] = useState(false);

  useEffect(() => {
    let active = true;

    void supabase
      .rpc('get_my_pending_invitation_path' as never)
      .then(({ data, error }) => {
        if (!active) return;
        const path = typeof data === 'string' ? data : null;
        if (!error && path?.startsWith('/aceitar-convite?token=')) {
          navigate(path, { replace: true });
          return;
        }
        setIsResolving(false);
      });

    return () => {
      active = false;
    };
  }, [navigate]);

  const handleRetryGoogle = async () => {
    setIsGoogleLoading(true);
    try {
      await signOut();
      const result = await startGoogleSignIn('/');
      if (result.error) {
        if (isAccessNotFoundError(result.error)) {
          navigate('/login?auth_state=access_not_found', { replace: true });
        } else {
          toast.error(translateAuthError(result.error));
          navigate('/login', { replace: true });
        }
      }
    } catch (error) {
      toast.error(translateAuthError(error));
      navigate('/login', { replace: true });
    } finally {
      setIsGoogleLoading(false);
    }
  };

  const handleUseEmail = async () => {
    await signOut();
    navigate('/login', { replace: true });
  };

  if (isResolving) {
    return (
      <div className="min-h-screen bg-background flex flex-col items-center justify-center gap-4 p-6 text-center">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Verificando convite pendente…</p>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-background flex items-center justify-center p-6">
      <div className="w-full max-w-md rounded-2xl border border-border bg-background p-6 shadow-xl sm:p-8">
        <AccessNotFoundPanel
          email={email}
          blockedBeforeCreation={false}
          isGoogleLoading={isGoogleLoading}
          onRetryGoogle={handleRetryGoogle}
          onUseEmail={handleUseEmail}
        />
      </div>
    </div>
  );
}

