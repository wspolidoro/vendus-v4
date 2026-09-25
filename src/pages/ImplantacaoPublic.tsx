// Landing pública do link de implantação.
// Antes: renderizava o wizard anonimamente (com bugs de RLS/persistência).
// Agora: exige login antes de resolver o link estável e valida no backend
// JWT, papel e vínculo com a organização. Toda gravação passa a rodar com
// o JWT do admin, reusando os componentes oficiais do painel.
import { useEffect, useRef, useState } from 'react';
import { useParams, useNavigate } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { lovable } from '@/integrations/lovable';
import { useAuth } from '@/hooks/useAuth';
import { Loader2, ShieldAlert, LogIn, KeyRound, Info } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Alert, AlertDescription } from '@/components/ui/alert';
import { toast } from '@/hooks/use-toast';

const ERROR_MESSAGES: Record<string, string> = {
  invalid_token: 'Link inválido. Verifique se a URL está completa.',
  expired_token: 'Este link expirou. Solicite um novo ao seu contato.',
  link_revoked: 'Este link foi revogado pelo administrador.',
  already_applied: 'A implantação desta empresa já foi concluída.',
  org_not_found: 'Empresa não encontrada.',
  org_inactive: 'Esta empresa não está ativa no momento.',
  forbidden: 'Sua conta não possui permissão para realizar a implantação.',
  auth_required: 'Faça login para abrir a implantação.',
  wrong_organization: 'Este usuário não pertence à empresa deste link.',
  not_a_member: 'Este usuário não pertence à empresa deste link.',
  organization_archived: 'Esta empresa não está ativa no momento.',
};

type OnboardingTokenResult = {
  organization_id: string;
};

function errorMessage(error: unknown, fallback: string) {
  return error instanceof Error ? error.message : fallback;
}

export default function ImplantacaoPublic() {
  const { token } = useParams<{ token: string }>();
  const navigate = useNavigate();
  const { user, profile, isLoading: authLoading } = useAuth();
  const userId = user?.id;

  const [checking, setChecking] = useState(true);
  const [switchingOrganization, setSwitchingOrganization] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [orgInfo, setOrgInfo] = useState<{ id: string; name?: string } | null>(null);
  const switchTargetRef = useRef<string | null>(null);

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  // O link não é resolvido anonimamente. Depois do login, a RPC confirma no
  // servidor o papel e o tenant antes de retornar qualquer dado da empresa.
  useEffect(() => {
    let active = true;
    async function run() {
      if (authLoading) return;
      if (!token) { setError('invalid_token'); setChecking(false); return; }
      if (!userId) {
        setOrgInfo(null);
        setError(null);
        setChecking(false);
        return;
      }
      setChecking(true);
      setError(null);
      try {
        const { data, error: e } = await supabase.rpc('validate_onboarding_token', {
          _token: token, _session_token: null, _ip: null,
          _ua: navigator.userAgent.slice(0, 200),
        });
        if (e) throw e;
        const row = (Array.isArray(data) ? data[0] : data) as OnboardingTokenResult | null;
        if (!active) return;
        if (!row) { setError('invalid_token'); return; }
        const orgId: string = row.organization_id;
        const { data: org } = await supabase.from('organizations')
          .select('name').eq('id', orgId).maybeSingle();

        // O link pode apontar para qualquer empresa em que a identidade tenha
        // membership administrativa. Antes do wizard, alinha o contexto ativo
        // usado pelas RLS e força reload para descartar caches do tenant anterior.
        if (profile?.organization_id !== orgId) {
          if (switchTargetRef.current === orgId) return;
          switchTargetRef.current = orgId;
          setSwitchingOrganization(true);

          const { error: switchError } = await supabase.rpc('switch_active_organization', {
            target_org_id: orgId,
          });
          if (switchError) throw switchError;

          await supabase.auth.refreshSession();
          if (active) window.location.replace('/admin/implantacao');
          return;
        }

        setOrgInfo({ id: orgId, name: org?.name });
        navigate('/admin/implantacao', { replace: true });
      } catch (e: unknown) {
        if (!active) return;
        switchTargetRef.current = null;
        setSwitchingOrganization(false);
        const msg = errorMessage(e, 'invalid_token');
        const known = Object.keys(ERROR_MESSAGES).find(k => msg.includes(k));
        setError(known ?? 'invalid_token');
      } finally {
        if (active) setChecking(false);
      }
    }
    run();
    return () => { active = false; };
  }, [authLoading, navigate, profile?.organization_id, token, userId]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!email || !password) return;
    setSubmitting(true);
    try {
      const { error: err } = await supabase.auth.signInWithPassword({ email, password });
      if (err) throw err;
      // O efeito acima faz o redirect após a sessão hidratar
    } catch (err: unknown) {
      toast({
        title: 'Não foi possível entrar',
        description: errorMessage(err, 'Verifique e-mail e senha.'),
        variant: 'destructive',
      });
    } finally {
      setSubmitting(false);
    }
  };

  const currentPath = typeof window !== 'undefined' ? window.location.pathname : '/';

  const handleGoogle = async () => {
    try {
      await lovable.auth.signInWithOAuth('google', {
        redirect_uri: window.location.href,
      });
    } catch (err: unknown) {
      toast({
        title: 'Falha no login com Google',
        description: errorMessage(err, 'Tente novamente.'),
        variant: 'destructive',
      });
    }
  };

  const handleForgot = async () => {
    if (!email) {
      toast({
        title: 'Informe o e-mail',
        description: 'Digite o e-mail do admin para receber o link de definição de senha.',
      });
      return;
    }
    try {
      const { error: err } = await supabase.auth.resetPasswordForEmail(email, {
        redirectTo: `${window.location.origin}/definir-senha?next=${encodeURIComponent(currentPath)}`,
      });
      if (err) throw err;
      toast({
        title: 'E-mail enviado',
        description: 'Verifique sua caixa de entrada para definir uma nova senha.',
      });
    } catch (err: unknown) {
      toast({
        title: 'Não foi possível enviar',
        description: errorMessage(err, 'Tente novamente em instantes.'),
        variant: 'destructive',
      });
    }
  };

  if (authLoading || switchingOrganization || (user && (checking || (!error && !orgInfo)))) {
    return (
      <div className="min-h-screen flex items-center justify-center">
        <Loader2 className="w-8 h-8 animate-spin text-primary" />
      </div>
    );
  }

  if (error) {
    const friendly = ERROR_MESSAGES[error] ?? 'Não foi possível abrir a implantação.';
    return (
      <div className="min-h-screen flex items-center justify-center p-6">
        <div className="max-w-md text-center space-y-4">
          <div className="w-16 h-16 mx-auto rounded-full bg-destructive/10 flex items-center justify-center">
            <ShieldAlert className="w-8 h-8 text-destructive" />
          </div>
          <h1 className="text-2xl font-bold">Não foi possível abrir</h1>
          <p className="text-muted-foreground text-sm">{friendly}</p>
          {error === 'wrong_organization' && (
            <Button
              variant="outline"
              onClick={async () => { await supabase.auth.signOut(); window.location.reload(); }}
            >
              Sair e entrar com outra conta
            </Button>
          )}
        </div>
      </div>
    );
  }

  // Token válido, usuário não logado → tela de login
  return (
    <div className="min-h-screen flex items-center justify-center p-6 bg-muted/30">
      <Card className="w-full max-w-md">
        <CardHeader className="text-center space-y-2">
          <div className="w-12 h-12 mx-auto rounded-full bg-primary/10 flex items-center justify-center">
            <LogIn className="w-6 h-6 text-primary" />
          </div>
          <CardTitle>Implantação — {orgInfo?.name ?? 'sua empresa'}</CardTitle>
          <CardDescription>
            Faça login com sua conta de administrador para iniciar a implantação.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <Alert>
            <Info className="h-4 w-4" />
            <AlertDescription className="text-xs">
              Primeiro acesso? Verifique seu e-mail e clique em <strong>Definir senha</strong> antes
              de entrar. Se já usou este e-mail no Google, entre pelo botão abaixo.
            </AlertDescription>
          </Alert>

          <Button
            type="button"
            variant="outline"
            className="w-full"
            onClick={handleGoogle}
          >
            Entrar com Google
          </Button>

          <div className="relative">
            <div className="absolute inset-0 flex items-center">
              <span className="w-full border-t" />
            </div>
            <div className="relative flex justify-center text-xs uppercase">
              <span className="bg-card px-2 text-muted-foreground">ou com e-mail</span>
            </div>
          </div>

          <form onSubmit={handleLogin} className="space-y-4">
            <div className="space-y-1.5">
              <Label htmlFor="email">E-mail</Label>
              <Input
                id="email" type="email" autoComplete="email"
                value={email} onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between">
                <Label htmlFor="password">Senha</Label>
                <button
                  type="button"
                  onClick={handleForgot}
                  className="text-xs text-primary hover:underline"
                >
                  Esqueci a senha
                </button>
              </div>
              <Input
                id="password" type="password" autoComplete="current-password"
                value={password} onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>
            <Button type="submit" className="w-full" disabled={submitting}>
              {submitting && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
              Entrar e iniciar implantação
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="w-full"
              onClick={handleForgot}
            >
              <KeyRound className="w-4 h-4 mr-2" />
              Primeiro acesso? Definir senha
            </Button>
            <p className="text-xs text-muted-foreground text-center">
              Ainda não tem conta? Solicite o convite de administrador ao seu contato.
            </p>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
