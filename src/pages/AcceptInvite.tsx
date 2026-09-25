import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { AlertTriangle, CheckCircle, Loader2, LogIn, Mail, XCircle } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useAuth } from '@/hooks/useAuth';
import {
  useAcceptInvitation,
  useInvitationByToken,
} from '@/hooks/useTeamInvitations';
import { translateAuthError } from '@/lib/auth-errors';
import { supabase } from '@/integrations/supabase/client';

type InviteSignupResult = {
  ok?: boolean;
  error?: string;
  message?: string;
  email?: string;
};

type InviteSignupFailure = Error & { code?: string };

async function functionFailure(error: unknown): Promise<InviteSignupFailure> {
  const fallback = error instanceof Error ? error.message : 'Não foi possível criar a conta.';
  const context = (error as { context?: { clone?: () => Response } } | null)?.context;

  if (context?.clone) {
    try {
      const payload = await context.clone().json() as InviteSignupResult;
      return Object.assign(new Error(payload.message || fallback), { code: payload.error });
    } catch {
      // A resposta pode não ser JSON; usa a mensagem segura do cliente.
    }
  }

  return new Error(fallback);
}

export default function AcceptInvite() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const token = searchParams.get('token');
  const nextParam = searchParams.get('next');
  const destination = nextParam?.startsWith('/') && !nextParam.startsWith('//') ? nextParam : '/';
  const returnToInvite = token
    ? `/aceitar-convite?token=${encodeURIComponent(token)}${
        nextParam ? `&next=${encodeURIComponent(destination)}` : ''
      }`
    : '/aceitar-convite';

  const { user, isLoading: loadingAuth } = useAuth();
  const {
    data: invitation,
    isLoading: loadingInvitation,
    isError: invitationQueryFailed,
    refetch: refetchInvitation,
  } = useInvitationByToken(token);
  const acceptInvitation = useAcceptInvitation();
  const [accepted, setAccepted] = useState(false);
  const [acceptError, setAcceptError] = useState<string | null>(null);
  const [fullName, setFullName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [creatingAccount, setCreatingAccount] = useState(false);
  const [accountExists, setAccountExists] = useState(false);
  const [postSignupLoginRequired, setPostSignupLoginRequired] = useState(false);
  const attemptedForUserRef = useRef<string | null>(null);

  const invitationEmail = (invitation?.email || '').trim().toLowerCase();
  const currentUserEmail = (user?.email || '').trim().toLowerCase();
  const emailMatches = Boolean(invitationEmail && currentUserEmail && invitationEmail === currentUserEmail);
  const invitationState = invitation?.state || invitation?.status;

  const acceptForCurrentUser = useCallback(async () => {
    if (accepted || !token || !user || invitationState !== 'pending' || !emailMatches) return;
    if (attemptedForUserRef.current === user.id) return;

    attemptedForUserRef.current = user.id;
    setAcceptError(null);

    try {
      await acceptInvitation.mutateAsync({ token, userId: user.id });
      setAccepted(true);
      toast.success('Convite aceito com sucesso!');
      window.setTimeout(() => navigate(destination, { replace: true }), 1200);
    } catch (error: unknown) {
      const rawMessage = error instanceof Error ? error.message : 'Erro ao aceitar convite';
      const message = translateAuthError(rawMessage) || rawMessage;
      setAcceptError(message);
      toast.error(message);
    }
  }, [acceptInvitation, accepted, destination, emailMatches, invitationState, navigate, token, user]);

  useEffect(() => {
    if (!invitation) return;
    void acceptForCurrentUser();
  }, [
    acceptForCurrentUser,
    invitation,
  ]);

  const handleRetry = () => {
    attemptedForUserRef.current = null;
    setAcceptError(null);
    void acceptForCurrentUser();
  };

  const handleUseInvitedAccount = async () => {
    await supabase.auth.signOut();
    navigate(`/login?next=${encodeURIComponent(returnToInvite)}`, { replace: true });
  };

  const handleCreateAccount = async (event: React.FormEvent) => {
    event.preventDefault();
    const normalizedName = fullName.trim();

    if (!token || !invitationEmail) {
      toast.error('Convite inválido.');
      return;
    }
    if (normalizedName.length < 2) {
      toast.error('Informe seu nome completo.');
      return;
    }
    if (password.length < 10) {
      toast.error('A senha precisa ter pelo menos 10 caracteres.');
      return;
    }
    if (password !== confirmPassword) {
      toast.error('As senhas não coincidem.');
      return;
    }

    setCreatingAccount(true);
    setAcceptError(null);
    setAccountExists(false);

    try {
      const { data, error } = await supabase.functions.invoke('accept-invite-signup', {
        body: {
          token,
          full_name: normalizedName,
          password,
          attempt_id: crypto.randomUUID(),
        },
      });

      if (error) throw await functionFailure(error);

      const result = (data || {}) as InviteSignupResult;
      if (!result.ok) {
        throw Object.assign(
          new Error(result.message || 'Não foi possível criar a conta.'),
          { code: result.error },
        );
      }

      const { error: signInError } = await supabase.auth.signInWithPassword({
        email: result.email || invitationEmail,
        password,
      });

      setAccepted(true);
      if (signInError) {
        setPostSignupLoginRequired(true);
        toast.success('Conta criada e convite aceito. Faça login para continuar.');
        return;
      }

      toast.success('Conta criada e convite aceito!');
      window.setTimeout(() => navigate(destination, { replace: true }), 1200);
    } catch (error: unknown) {
      const failure = error as InviteSignupFailure;
      if (failure.code === 'account_exists') {
        setAccountExists(true);
        setAcceptError(null);
        toast.info('Esta conta já existe. Entre com sua senha atual.');
        return;
      }

      const message = translateAuthError(failure.message) || failure.message || 'Não foi possível criar a conta.';
      setAcceptError(message);
      toast.error(message);
    } finally {
      setCreatingAccount(false);
    }
  };

  if (loadingAuth || loadingInvitation) {
    return (
      <InviteShell>
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
        <p className="text-sm text-muted-foreground">Consultando convite...</p>
      </InviteShell>
    );
  }

  if (!token || invitationQueryFailed) {
    return (
      <InviteShell>
        <AlertTriangle className="h-12 w-12 text-yellow-500" />
        <h1 className="text-xl font-semibold">Não foi possível consultar o convite</h1>
        <p className="text-center text-sm text-muted-foreground">
          Confira o link recebido ou tente novamente em alguns instantes.
        </p>
        {token && <Button onClick={() => refetchInvitation()}>Tentar novamente</Button>}
      </InviteShell>
    );
  }

  if (!invitation || invitationState === 'invalid') {
    return (
      <InviteShell>
        <XCircle className="h-12 w-12 text-destructive" />
        <h1 className="text-xl font-semibold">Convite inválido</h1>
        <p className="text-center text-sm text-muted-foreground">
          Este link não existe ou não está mais disponível.
        </p>
        <Button asChild><Link to="/login">Ir para o login</Link></Button>
      </InviteShell>
    );
  }

  if (invitationState === 'expired') {
    return (
      <InviteShell>
        <XCircle className="h-12 w-12 text-destructive" />
        <h1 className="text-xl font-semibold">Convite expirado</h1>
        <p className="text-center text-sm text-muted-foreground">
          Solicite ao administrador da empresa o reenvio do convite.
        </p>
        <Button asChild><Link to="/login">Ir para o login</Link></Button>
      </InviteShell>
    );
  }

  if (invitationState === 'accepted' || accepted) {
    return (
      <InviteShell>
        <CheckCircle className="h-12 w-12 text-emerald-500" />
        <h1 className="text-xl font-semibold">
          {accepted ? 'Convite aceito!' : 'Convite já aceito'}
        </h1>
        <p className="text-center text-sm text-muted-foreground">
          {postSignupLoginRequired
            ? 'Sua conta foi criada e vinculada. Entre para continuar.'
            : accepted
              ? 'Redirecionando para o painel...'
              : 'Esta conta já foi vinculada à empresa.'}
        </p>
        {postSignupLoginRequired ? (
          <Button asChild>
            <Link to={`/login?next=${encodeURIComponent(destination)}`}>Fazer login</Link>
          </Button>
        ) : !accepted && (
          <Button asChild>
            <Link to={user ? destination : `/login?next=${encodeURIComponent(destination)}`}>
              {user ? 'Continuar' : 'Fazer login'}
            </Link>
          </Button>
        )}
      </InviteShell>
    );
  }

  if (invitationState === 'processing') {
    return (
      <InviteShell>
        <Loader2 className="h-9 w-9 animate-spin text-primary" />
        <h1 className="text-xl font-semibold">Convite em processamento</h1>
        <p className="text-center text-sm text-muted-foreground">
          Aguarde alguns instantes e tente novamente.
        </p>
        <Button variant="outline" onClick={() => refetchInvitation()}>Atualizar</Button>
      </InviteShell>
    );
  }

  if (user && !emailMatches) {
    return (
      <InviteShell>
        <AlertTriangle className="h-12 w-12 text-yellow-500" />
        <h1 className="text-xl font-semibold">Entre com a conta convidada</h1>
        <p className="text-center text-sm text-muted-foreground">
          A conta conectada não corresponde ao e-mail deste convite.
        </p>
        <Button className="w-full" onClick={handleUseInvitedAccount}>
          Sair e fazer outro login
        </Button>
        <Button variant="outline" className="w-full" asChild>
          <Link to={destination}>Cancelar</Link>
        </Button>
      </InviteShell>
    );
  }

  if (user && emailMatches) {
    return (
      <InviteShell>
        {acceptError ? (
          <>
            <XCircle className="h-12 w-12 text-destructive" />
            <h1 className="text-xl font-semibold">Não foi possível aceitar</h1>
            <p role="alert" className="text-center text-sm text-muted-foreground">{acceptError}</p>
            <Button onClick={handleRetry}>Tentar novamente</Button>
          </>
        ) : (
          <>
            <Loader2 className="h-9 w-9 animate-spin text-primary" />
            <h1 className="text-xl font-semibold">Aceitando convite...</h1>
            <p className="text-center text-sm text-muted-foreground">
              Estamos vinculando sua conta à empresa.
            </p>
          </>
        )}
      </InviteShell>
    );
  }

  if (accountExists) {
    return (
      <InviteShell>
        <LogIn className="h-12 w-12 text-primary" />
        <h1 className="text-xl font-semibold">Esta conta já existe</h1>
        <p className="text-center text-sm text-muted-foreground">
          Entre com sua senha atual. O convite será aceito automaticamente depois do login.
        </p>
        <Button className="w-full" asChild>
          <Link to={`/login?next=${encodeURIComponent(returnToInvite)}`}>
            Entrar e aceitar convite
          </Link>
        </Button>
      </InviteShell>
    );
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center">
          <div className="mb-3 flex justify-center">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-primary/10">
              <Mail className="h-7 w-7 text-primary" />
            </div>
          </div>
          <CardTitle>Você recebeu um convite</CardTitle>
          <CardDescription>
            Crie seu acesso para entrar na empresa.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5">
          <form className="space-y-4" onSubmit={handleCreateAccount}>
            <div className="space-y-2">
              <Label htmlFor="invite-full-name">Nome completo</Label>
              <Input
                id="invite-full-name"
                value={fullName}
                onChange={(event) => setFullName(event.target.value)}
                autoComplete="name"
                minLength={2}
                maxLength={160}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-email">E-mail</Label>
              <Input id="invite-email" value={invitationEmail} disabled className="bg-muted" />
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-password">Senha</Label>
              <Input
                id="invite-password"
                type="password"
                value={password}
                onChange={(event) => setPassword(event.target.value)}
                autoComplete="new-password"
                minLength={10}
                maxLength={128}
                required
              />
              <p className="text-xs text-muted-foreground">Use pelo menos 10 caracteres.</p>
            </div>

            <div className="space-y-2">
              <Label htmlFor="invite-confirm-password">Confirmar senha</Label>
              <Input
                id="invite-confirm-password"
                type="password"
                value={confirmPassword}
                onChange={(event) => setConfirmPassword(event.target.value)}
                autoComplete="new-password"
                minLength={10}
                maxLength={128}
                required
              />
            </div>

            {acceptError && <p role="alert" className="text-sm text-destructive">{acceptError}</p>}

            <Button type="submit" className="w-full" disabled={creatingAccount}>
              {creatingAccount && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
              Criar conta e aceitar convite
            </Button>
          </form>

          <p className="text-center text-sm text-muted-foreground">
            Já possui uma conta?{' '}
            <Link className="font-medium text-primary hover:underline" to={`/login?next=${encodeURIComponent(returnToInvite)}`}>
              Fazer login
            </Link>
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

function InviteShell({ children }: { children: React.ReactNode }) {
  return (
    <div className="min-h-screen flex items-center justify-center bg-background p-4">
      <Card className="w-full max-w-md">
        <CardContent className="flex flex-col items-center gap-4 py-10">
          {children}
        </CardContent>
      </Card>
    </div>
  );
}
