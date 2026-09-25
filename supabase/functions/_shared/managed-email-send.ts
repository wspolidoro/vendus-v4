// supabase/functions/_shared/managed-email-send.ts
// Envio direto pelo Lovable Emails (managed): sem fila, sem cron.
// Entrega, retentativas, supressão e descadastro ficam a cargo do Lovable.

import { createClient } from 'npm:@supabase/supabase-js@2'
import { EmailAPIError, sendLovableEmail } from 'npm:@lovable.dev/email-js@0.1.0'
import { getEmailSender } from './email-sender.ts'

export interface ManagedEmailArgs {
  to: string
  subject: string
  html: string
  text?: string
  /** Nome registrado em email_send_log.template_name e no label do envio */
  label: string
  idempotencyKey?: string
  /** Cliente service-role opcional (reaproveitado para log e leitura do remetente) */
  client?: ReturnType<typeof createClient>
}

export type ManagedEmailResult =
  | { sent: true; messageId?: string }
  | { sent: false; reason: 'recipient_suppressed' | 'failed'; error?: string }

function htmlToText(html: string): string {
  return html
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/<br\s*\/?>/gi, '\n')
    .replace(/<\/(p|div|h[1-6]|li|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ')
    .replace(/\n{3,}/g, '\n\n')
    .trim()
}

async function log(
  supabase: ReturnType<typeof createClient>,
  row: Record<string, unknown>,
) {
  const { error } = await supabase.from('email_send_log').insert(row)
  if (error) console.error('email_send_log insert failed', { code: error.code, message: error.message })
}

export async function sendManagedEmail(args: ManagedEmailArgs): Promise<ManagedEmailResult> {
  const supabase =
    args.client ??
    createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!)

  const apiKey = Deno.env.get('LOVABLE_API_KEY')
  if (!apiKey) {
    await log(supabase, {
      template_name: args.label,
      recipient_email: args.to,
      status: 'failed',
      error_message: 'LOVABLE_API_KEY not configured',
    })
    return { sent: false, reason: 'failed', error: 'LOVABLE_API_KEY not configured' }
  }

  const sender = await getEmailSender(supabase)
  const idempotencyKey = args.idempotencyKey ?? `${args.label}-${args.to}-${crypto.randomUUID()}`

  try {
    const res = await sendLovableEmail(
      {
        to: args.to,
        from: sender.from,
        sender_domain: sender.senderDomain,
        subject: args.subject,
        html: args.html,
        text: args.text ?? htmlToText(args.html),
        purpose: 'transactional',
        label: args.label,
        idempotency_key: idempotencyKey,
      },
      { apiKey, sendUrl: Deno.env.get('LOVABLE_SEND_URL'), idempotencyKey },
    )
    await log(supabase, {
      message_id: res.message_id ?? null,
      template_name: args.label,
      recipient_email: args.to,
      status: 'sent',
    })
    return { sent: true, messageId: res.message_id }
  } catch (err) {
    if (err instanceof EmailAPIError && err.code === 'recipient_suppressed') {
      await log(supabase, {
        template_name: args.label,
        recipient_email: args.to,
        status: 'suppressed',
      })
      return { sent: false, reason: 'recipient_suppressed' }
    }
    const message = err instanceof Error ? err.message : String(err)
    await log(supabase, {
      template_name: args.label,
      recipient_email: args.to,
      status: 'failed',
      error_message: message.slice(0, 500),
    })
    throw err
  }
}
