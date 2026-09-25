/// <reference types="npm:@types/react@18.3.1" />
import type { TemplateEntry } from './types.ts'

import { template as platformGeneric } from './platform-generic.tsx'
import { template as testEmail } from './test-email.tsx'
import { template as welcomeAdminAccess } from './welcome-admin-access.tsx'

// Auth templates (wrapped for preview)
import SignupEmail from '../email-templates/signup.tsx'
import InviteEmail from '../email-templates/invite.tsx'
import RecoveryEmail from '../email-templates/recovery.tsx'
import MagicLinkEmail from '../email-templates/magic-link.tsx'
import EmailChangeEmail from '../email-templates/email-change.tsx'
import ReauthenticationEmail from '../email-templates/reauthentication.tsx'

export const TEMPLATES: Record<string, TemplateEntry> = {
  'platform-generic': platformGeneric,
  'test-email': testEmail,
  'welcome-admin-access': welcomeAdminAccess,
  'auth-signup': {
    component: SignupEmail,
    subject: (data) => `Bem-vindo ao ${data.siteName}`,
    displayName: 'Auth: Signup',
    previewData: {
      siteName: 'Aromabern',
      siteUrl: 'https://aromabern.com',
      recipient: 'usuario@exemplo.com',
      confirmationUrl: 'https://aromabern.com/confirm',
    },
  },
  'auth-invite': {
    component: InviteEmail,
    subject: (data) => `Você foi convidado para o ${data.siteName}`,
    displayName: 'Auth: Invite',
    previewData: {
      siteName: 'Aromabern',
      siteUrl: 'https://aromabern.com',
      confirmationUrl: 'https://aromabern.com/invite',
    },
  },
  'auth-recovery': {
    component: RecoveryEmail,
    subject: (data) => `Redefinir sua senha do ${data.siteName}`,
    displayName: 'Auth: Recovery',
    previewData: {
      siteName: 'Aromabern',
      confirmationUrl: 'https://aromabern.com/recovery',
    },
  },
  'auth-magic-link': {
    component: MagicLinkEmail,
    subject: (data) => `Seu link de acesso ao ${data.siteName}`,
    displayName: 'Auth: Magic Link',
    previewData: {
      siteName: 'Aromabern',
      confirmationUrl: 'https://aromabern.com/magic-link',
    },
  },
  'auth-email-change': {
    component: EmailChangeEmail,
    subject: (data) => `Confirme a alteração de e-mail no ${data.siteName}`,
    displayName: 'Auth: Email Change',
    previewData: {
      siteName: 'Aromabern',
      oldEmail: 'velho@exemplo.com',
      newEmail: 'novo@exemplo.com',
      confirmationUrl: 'https://aromabern.com/email-change',
    },
  },
  'auth-reauthentication': {
    component: ReauthenticationEmail,
    subject: 'Seu código de verificação',
    displayName: 'Auth: Reauthentication',
    previewData: {
      token: '123456',
    },
  },
}
