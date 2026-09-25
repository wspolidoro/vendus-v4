# VEN-70 — Google Auth somente com convite ou provisionamento

## Objetivo

Impedir que o botão **Continuar com Google** crie um usuário do Auth sem empresa,
plano ou convite válido. A recusa deve permanecer no login e explicar as opções
sem enviar a pessoa automaticamente para uma página comercial.

## Causa raiz e fluxo anterior

1. O login iniciava o OAuth Google sem uma regra de admissão anterior à criação.
2. Para um e-mail inédito, o Supabase criava uma linha em `auth.users`.
3. O trigger `on_auth_user_created` chamava `handle_new_user`, que criava um
   `profile` sem `organization_id` e atribuía o papel `seller` por padrão.
4. `ProtectedRoute` verificava apenas a sessão. O usuário autenticado chegava ao
   app sem empresa e via o estado “Você ainda não tem produtos atribuídos”.
5. O resultado era uma conta órfã: existia no Auth, mas não tinha acesso útil.
6. A primeira correção dependia de um Before User Created Hook. O Lovable Cloud
   aplica a função PostgreSQL, mas não expõe nem ativa Auth Hooks; portanto, o
   OAuth continuou autorizado a criar usuários.
7. A proteção de contas órfãs também dependia de `profile !== null`. Se a
   primeira leitura ocorresse antes do trigger de perfil ou falhasse, a rota
   terminava o loading e liberava o app em modo aberto.

## Fluxo aprovado

| Situação | Decisão antes/depois do OAuth | Destino |
|---|---|---|
| Usuário existente, ligado a uma empresa | Login normal | Painel solicitado |
| Usuário convidado | Conclui o link de convite; a Edge Function provisiona a conta pela Admin API | Aceite do convite e depois painel |
| E-mail já provisionado que usa Google | O Auth vincula a identidade Google ao usuário existente | Painel solicitado |
| Usuário Google inédito sem cadastro | `Disable sign-up` recusa o OAuth antes de criar `auth.users` | Tela de acesso não encontrado no login |
| Conta órfã legada sem empresa | `ProtectedRoute` bloqueia mesmo após falha/ausência inicial do perfil | Convite pendente, se houver; senão tela de acesso não encontrado |
| Membro criado por admin autorizado | A Edge Function envia marca interna em `app_metadata` | Fluxo de provisionamento atual |
| Super admin inicial de um Remix | `setup-super-admin` envia marca interna | Bootstrap atual |
| Compra Cakto paga/aprovada | O provisionamento envia marca interna após criar/ativar a empresa e o plano | Acesso administrativo atual |

## Comportamento da tela de recusa

- **Entrar com outra conta Google:** reabre a escolha de conta Google.
- **Conhecer planos:** abre `/vendas` somente por decisão explícita da pessoa.
- **Entrar com e-mail e senha:** volta ao formulário convencional.
- Não existe redirecionamento comercial automático.
- Um cadastro bloqueado antes da criação não exibe o e-mail escolhido. O frontend
  não recebe esse dado quando o Auth Hook recusa a operação, e incluí-lo na URL
  ou mensagem de erro vazaria dado pessoal. Contas órfãs legadas autenticadas
  podem exibir o próprio e-mail.

## Contrato técnico

### Banco versionado

A migration `20260819143000_invite_only_auth_gate.sql`:

1. cria o Auth Hook `before_user_created_vendus(jsonb)`;
2. permite apenas convite pendente/não expirado ou uma marca server-side da
   lista fechada;
3. cria um índice parcial para a consulta normalizada do e-mail convidado;
4. remove a atribuição prematura do papel `seller` em `handle_new_user`;
5. cria `get_my_pending_invitation_path()` para o próprio JWT localizar apenas
   seu convite pendente;
6. revoga a execução do hook para `anon`, `authenticated` e `service_role` e
   libera somente `supabase_auth_admin`;
7. executa pré-check e pós-check dentro da mesma transação.

As marcas aceitas ficam em `app_metadata.vendus_provisioning`. Esse campo é
gravado pela Admin API; `user_metadata` não é usado como prova de autorização.

### Código propagado pelo Git

`supabase/config.toml` declara `[auth] enable_signup = false` como baseline para
ambientes geridos pelo Supabase CLI. O Lovable Cloud não sincroniza essa opção
automaticamente do Git; cada Remix deve espelhá-la manualmente em **Cloud >
Users > Auth settings > Disable sign-up**.

As criações administrativas marcam a origem em:

- `accept-invite-signup`;
- `create-team-member`;
- `create-organization-admin`;
- `provision-team-member`;
- `setup-super-admin`;
- helper compartilhado do provisionamento Cakto, consumido por
  `cakto-webhook` e `cakto-reprocess-order`.

O login sempre define `/login?next=...` como callback OAuth. Isso permite tratar
sucesso, cancelamento, `signup_disabled` e a recusa do hook no mesmo ponto.
`ProtectedRoute` diferencia perfil carregado, ausente e erro; repete a leitura
durante a janela do trigger e nunca renderiza conteúdo privado sem verificação.

## Checklist de implantação por ambiente/Remix

Os valores de OAuth são próprios de cada ambiente e nunca devem ser copiados da
produção.

1. Confirmar que o provedor Google está habilitado no Auth do projeto.
2. Confirmar Client ID, Client Secret, Site URL e Redirect URLs do Remix.
3. Aplicar a migration incremental `20260819143000_invite_only_auth_gate.sql`.
4. Publicar somente as sete Edge Functions de provisionamento listadas acima.
5. No Lovable Cloud, abrir **Cloud > Users > Auth settings** e ativar
   **Disable sign-up**. O switch deve ficar ligado antes do teste público.
6. Confirmar que `supabase/config.toml` contém `[auth] enable_signup = false`
   para ambientes locais e futuros Remixes.
7. Se o ambiente não for Lovable Cloud e oferecer Auth Hooks, manter também o
   hook PostgreSQL `public.before_user_created_vendus` como defesa adicional.
8. Executar os cenários de validação abaixo antes de publicar o frontend.

> `Disable sign-up` não bloqueia `auth.admin.createUser`. Por isso os fluxos de
> convite, equipe, super admin e compra continuam provisionando contas no
> servidor, enquanto o cadastro público pelo Google fica fechado.

## Validação

Usar e-mails controlados, sem expor dados pessoais nos registros do teste.

1. E-mail Google inédito, sem convite: recusa, permanece no login, nenhuma nova
   linha em Auth/profile/empresa.
2. Repetir a tentativa cancelando o seletor Google: mensagem em português e
   formulário utilizável.
3. E-mail convidado: concluir primeiro o link de convite; depois confirmar login
   por senha e, quando aplicável, vínculo automático com Google pelo mesmo e-mail.
4. Usuário existente com empresa: login e rota `next` preservados.
5. Conta órfã legada: nenhum acesso às rotas privadas; tela de recusa.
6. Criar membro pelos fluxos admin e super admin: criação continua funcionando.
7. Processar pedido Cakto pago controlado/reprocessamento idempotente: admin da
   empresa continua sendo provisionado.
8. Executar `npm run test:auth-invite-only`, `npm run audit:remix-db` e
   `npm run build`.

## Riscos e mitigação

- **Disable sign-up não ativado em um Remix:** o OAuth volta a criar contas.
  Mitigação: checklist obrigatório e guarda frontend fail-closed.
- **Edge Function sem marca:** o hook bloqueia a criação administrativa.
  Mitigação: teste de contrato verifica todos os `createUser` versionados.
- **Convite com diferença de caixa/espaços:** e-mails são comparados com
  `lower(btrim(...))` e índice equivalente.
- **Conta existente sem empresa:** hooks de pré-criação não alcançam usuários
  existentes. Mitigação: guarda adicional nas rotas privadas.
- **Falha na leitura do perfil:** o app mostra uma tela segura com “Tentar
  novamente” e “Voltar ao login”; nenhum conteúdo privado é renderizado.

## Rollback

Não editar nem remover a migration aplicada.

1. Reverter o frontend/Edge Functions por novo commit de revert.
2. Criar uma nova migration compensatória a partir de
   `supabase/rollbacks/20260819143000_invite_only_auth_gate.rollback.sql`.
3. A compensação transforma o hook em `fail-open`, restaura o papel `seller` do
   trigger antigo e remove o resolvedor/índice adicionados.
4. Para rollback integral do fechamento público, desativar **Disable sign-up**
   no painel somente após o revert do frontend.
5. Não excluir usuários, perfis, convites ou organizações durante o rollback.
