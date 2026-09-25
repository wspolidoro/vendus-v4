// supabase/functions/_shared/platform-email-send.ts
// Helper para enviar emails da plataforma usando Lovable Emails (envio direto gerenciado).
// Carrega o template do banco (`platform_email_templates`), substitui variáveis {{var}}
// e envia pelo helper gerenciado.

import { createClient } from "npm:@supabase/supabase-js@2";
import {
  loadActivePlatformEmailTemplate,
  renderPlatformEmailHtml,
  renderPlatformEmailSubject,
} from "./platform-email-templates.ts";
import { sendManagedEmail } from "./managed-email-send.ts";

interface SendPlatformEmailArgs {
  slug: string;
  to: string;
  variables?: Record<string, string | number | undefined | null>;
  idempotencyKey?: string;
}

export async function sendPlatformEmail(args: SendPlatformEmailArgs): Promise<{ ok: boolean; error?: string }> {
  const supabase = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

  let tpl;
  try {
    tpl = await loadActivePlatformEmailTemplate(supabase, args.slug);
  } catch (error) {
    console.error("Failed to load platform email template", { slug: args.slug, error });
    return { ok: false, error: `Falha ao carregar template '${args.slug}'` };
  }

  if (!tpl) {
    return { ok: false, error: `Template '${args.slug}' não encontrado` };
  }

  const vars = args.variables ?? {};
  const subject = renderPlatformEmailSubject(tpl.subject, vars);
  const html = renderPlatformEmailHtml(tpl.html_content, vars);

  try {
    const res = await sendManagedEmail({
      to: args.to,
      subject,
      html,
      label: args.slug,
      idempotencyKey: args.idempotencyKey ?? `${args.slug}-${args.to}-${Date.now()}`,
      client: supabase,
    });
    if (!res.sent) return { ok: false, error: "Destinatário bloqueado para envio" };
    return { ok: true };
  } catch (error) {
    console.error("Failed to send platform email", { slug: args.slug, error: (error as Error).message });
    return { ok: false, error: `Falha ao enviar email: ${(error as Error).message}` };
  }
}
