// Edge Function: create-organization-admin
// Provisiona o admin principal da empresa.
// Contas novas recebem senha provisória. Identidades existentes são apenas
// vinculadas à nova empresa, sem alterar senha, perfil ou contexto ativo.
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.45.0";
import { sendPlatformEmail } from "../_shared/platform-email-send.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
};

interface Payload {
  action?: "check_email" | "provision";
  organization_id?: string;
  email: string;
  full_name?: string;
  password?: string;
  public_app_url?: string;
}

function json(body: unknown, status = 200) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

async function findAuthUserIdByEmail(admin: any, email: string) {
  let page = 1;
  while (true) {
    const { data, error } = await admin.auth.admin.listUsers({ page, perPage: 200 });
    if (error) throw error;
    const found = data.users.find((u: any) => (u.email || "").toLowerCase() === email);
    if (found) return found.id as string;
    if (data.users.length < 200) break;
    page++;
  }
  return null;
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") {
    return new Response(null, { headers: corsHeaders });
  }

  try {
    const SUPABASE_URL = Deno.env.get("SUPABASE_URL")!;
    const SERVICE_KEY = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!;
    const ANON_KEY = Deno.env.get("SUPABASE_ANON_KEY")!;

    const authHeader = req.headers.get("Authorization");
    if (!authHeader) return json({ ok: false, error: "Não autenticado" }, 401);

    const userClient = createClient(SUPABASE_URL, ANON_KEY, {
      global: { headers: { Authorization: authHeader } },
    });
    const {
      data: { user: caller },
    } = await userClient.auth.getUser();
    if (!caller) return json({ ok: false, error: "Sessão inválida" }, 401);

    const admin = createClient(SUPABASE_URL, SERVICE_KEY, {
      auth: { persistSession: false, autoRefreshToken: false },
    });

    const { data: isSuper } = await admin.rpc("is_super_admin", {
      _user_id: caller.id,
    });
    if (!isSuper) return json({ ok: false, error: "Permissão negada" }, 403);

    const body = (await req.json()) as Payload;
    const action = body.action || "provision";
    const organization_id = (body.organization_id || "").trim();
    const email = (body.email || "").trim().toLowerCase();
    const full_name = (body.full_name || "").trim() || email;
    const password = (body.password || "").trim();
    const requestedAppUrl = (body.public_app_url || "").trim();

    if (!email || !email.includes("@")) {
      return json({ ok: false, error: "E-mail inválido" }, 400);
    }

    const existingUserId = await findAuthUserIdByEmail(admin, email);
    let existingProfile: { organization_id: string | null } | null = null;
    if (existingUserId) {
      const { data: profile, error: profileLookupError } = await admin
        .from("profiles")
        .select("organization_id")
        .eq("id", existingUserId)
        .maybeSingle();
      if (profileLookupError) throw profileLookupError;
      existingProfile = profile;
    }

    if (action === "check_email") {
      return json({
        ok: true,
        exists: Boolean(existingUserId),
        reusable: Boolean(existingUserId),
        requires_password: !existingUserId,
      });
    }

    if (!organization_id) {
      return json({ ok: false, error: "organization_id é obrigatório" }, 400);
    }

    // A existência no Auth é suficiente para preservar a credencial. Um perfil
    // ausente é um estado órfão a ser reparado, nunca autorização para trocar a
    // senha de uma identidade global já existente.
    const reused = Boolean(existingUserId);
    if (!reused && (!password || password.length < 10)) {
      return json({ ok: false, error: "A senha provisória precisa ter pelo menos 10 caracteres." }, 400);
    }

    const { data: organization, error: organizationError } = await admin
      .from("organizations")
      .select("name")
      .eq("id", organization_id)
      .maybeSingle();
    if (organizationError) throw organizationError;
    if (!organization) {
      return json({ ok: false, error: "Empresa não encontrada" }, 404);
    }

    // Link de implantação para o próximo destino após o primeiro login
    let onboardingToken: string | null = null;
    try {
      const { data: linkData } = await userClient.rpc("create_onboarding_link", {
        _organization_id: organization_id,
        _force_reopen: false,
      });
      const row = Array.isArray(linkData) ? linkData[0] : linkData;
      onboardingToken = (row?.token as string) ?? null;
    } catch (e) {
      console.warn("[create-organization-admin] onboarding link skipped:", e);
    }

    let userId = existingUserId;
    let created = false;

    if (!userId) {
      const { data: createdUser, error: createError } = await admin.auth.admin.createUser({
        email,
        password,
        email_confirm: true,
        app_metadata: { vendus_provisioning: "create_organization_admin" },
        user_metadata: { full_name },
      });
      if (createError || !createdUser?.user) {
        const msg = (createError?.message || "").toLowerCase();
        if (msg.includes("pwned") || msg.includes("weak")) {
          return json({ ok: false, error: "Esta senha foi exposta em vazamentos. Escolha outra." }, 422);
        }
        throw createError || new Error("Falha ao criar usuário");
      }
      userId = createdUser.user.id;
      created = true;
    }

    const activeOrganizationId = existingProfile?.organization_id ?? null;
    const shouldActivateTarget = !reused || !activeOrganizationId || activeOrganizationId === organization_id;

    const { data: currentMembership, error: membershipLookupError } = await admin
      .from("user_organizations")
      .select("id, role")
      .eq("user_id", userId!)
      .eq("organization_id", organization_id)
      .maybeSingle();
    if (membershipLookupError) throw membershipLookupError;
    const alreadyMember = Boolean(currentMembership);
    const roleUpdated = alreadyMember && currentMembership?.role !== "admin";
    const accessChanged = !alreadyMember || roleUpdated;

    if (created) {
      // Somente uma identidade realmente nova recebe credencial provisória e
      // troca obrigatória no primeiro acesso.
      const { error: profileError } = await admin.from("profiles").upsert(
        {
          id: userId!,
          email,
          full_name,
          organization_id,
          must_change_password: true,
          password_set_at: null,
        },
        { onConflict: "id" },
      );
      if (profileError) throw profileError;
    } else if (!existingProfile) {
      // Repara somente a camada da aplicação de uma identidade Auth órfã. A
      // senha, confirmação e metadados de autenticação permanecem intocados.
      const { error: profileError } = await admin.from("profiles").upsert(
        {
          id: userId!,
          email,
          full_name,
          organization_id,
        },
        { onConflict: "id" },
      );
      if (profileError) throw profileError;
    } else if (!activeOrganizationId) {
      // Perfis legítimos sem contexto ativo adotam a primeira empresa sem que
      // isso implique redefinição de senha ou sobrescrita de metadados pessoais.
      const { error: activateProfileError } = await admin
        .from("profiles")
        .update({ organization_id })
        .eq("id", userId!);
      if (activateProfileError) throw activateProfileError;
    }

    // O vínculo é a fonte de verdade multiempresa. Uma identidade existente
    // mantém sua empresa ativa/padrão até escolher a nova no seletor.
    const { error: membershipError } = await admin
      .from("user_organizations")
      .upsert(
        {
          user_id: userId!,
          organization_id,
          role: "admin",
          joined_via: "provisioned",
          is_default: shouldActivateTarget,
        },
        { onConflict: "user_id,organization_id" },
      );
    if (membershipError) throw membershipError;

    if (shouldActivateTarget) {
      // user_roles representa apenas o contexto ativo. Nunca elevamos o papel
      // de uma identidade reutilizada enquanto ela está em outra empresa.
      const { error: roleError } = await admin
        .from("user_roles")
        .upsert(
          { user_id: userId!, role: "admin" },
          { onConflict: "user_id,role" },
        );
      if (roleError) throw roleError;

      const { error: staleRoleError } = await admin
        .from("user_roles")
        .delete()
        .eq("user_id", userId!)
        .neq("role", "admin")
        .neq("role", "super_admin");
      if (staleRoleError) throw staleRoleError;

      const { error: permissionsError } = await admin.rpc("initialize_user_permissions", {
        p_user_id: userId!,
        p_organization_id: organization_id,
        p_role: "admin",
      });
      if (permissionsError) {
        console.warn(
          "[create-organization-admin] initialize_user_permissions failed:",
          permissionsError.message,
        );
      }
    }

    // Envia e-mail com credenciais e link direto para o login → implantação
    let appOrigin: string;
    try {
      appOrigin = new URL(requestedAppUrl || req.headers.get("origin") || "").origin;
    } catch {
      throw new Error("URL pública da aplicação inválida");
    }
    const nextPath = reused
      ? "/"
      : onboardingToken
        ? `/implantacao/${onboardingToken}`
        : "/admin/implantacao";
    const loginUrl = `${appOrigin}/login?next=${encodeURIComponent(nextPath)}`;

    const { data: platformSettings } = await admin
      .from("platform_settings")
      .select("platform_name")
      .maybeSingle();
    const platformName = platformSettings?.platform_name || "Vendus";
    const organizationName = organization?.name || platformName;
    const emailResult: { ok: boolean; error?: string } = !accessChanged
      ? { ok: true }
      : await sendPlatformEmail(
        reused
          ? {
              slug: "organization_access_granted",
              to: email,
              idempotencyKey: `organization-access-${organization_id}-${userId}`,
              variables: {
                platform_name: platformName,
                organization_name: organizationName,
                login_email: email,
                login_url: loginUrl,
              },
            }
          : {
              slug: "provisional_credentials",
              to: email,
              idempotencyKey: `provisioned-admin-${organization_id}-${userId}`,
              variables: {
                platform_name: platformName,
                organization_name: organizationName,
                login_email: email,
                provisional_password: password,
                login_url: loginUrl,
              },
            },
      );
    if (!emailResult.ok) {
      console.error("[create-organization-admin] email error:", emailResult.error);
    }

    // Audit
    if (accessChanged) {
      const { error: auditError } = await admin.from("platform_audit_logs").insert({
        actor_id: caller.id,
        action: reused
          ? "Conta existente vinculada como admin da empresa"
          : "Admin da empresa provisionado",
        entity_type: "organization",
        entity_id: organization_id,
        metadata: { user_id: userId, created, reused },
      });
      if (auditError) {
        console.warn("[create-organization-admin] audit failed:", auditError.message);
      }
    }

    return json({
      ok: true,
      user_id: userId,
      created,
      reused,
      already_member: alreadyMember,
      role_updated: roleUpdated,
      credentials_issued: created,
      login_email: email,
      login_url: loginUrl,
      next_path: nextPath,
      email_sent: emailResult.ok,
    });
  } catch (err) {
    console.error("[create-organization-admin] error:", err);
    return json({ ok: false, error: (err as Error).message || "Erro interno" }, 500);
  }
});
