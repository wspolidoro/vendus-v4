export interface PasswordChangeOperationError {
  message?: string;
}

interface PasswordChangeOperationResult {
  error: PasswordChangeOperationError | null;
}

interface CompletePasswordChangeOptions {
  password: string;
  passwordAlreadyUpdated?: boolean;
  updatePassword: (password: string) => Promise<PasswordChangeOperationResult>;
  markPasswordChanged: () => Promise<PasswordChangeOperationResult>;
}

export type CompletePasswordChangeResult =
  | { ok: true; passwordUpdated: true }
  | {
      ok: false;
      passwordUpdated: boolean;
      stage: 'password' | 'profile';
      error: PasswordChangeOperationError;
    };

/**
 * Mantém a ordem de segurança do primeiro acesso: a flag do perfil só é
 * concluída depois que o provedor de autenticação confirma a nova senha.
 *
 * Se a segunda etapa falhar, `passwordUpdated` permite repetir apenas a RPC
 * idempotente, sem submeter novamente uma senha que já foi salva.
 */
export async function completePasswordChange({
  password,
  passwordAlreadyUpdated = false,
  updatePassword,
  markPasswordChanged,
}: CompletePasswordChangeOptions): Promise<CompletePasswordChangeResult> {
  if (!passwordAlreadyUpdated) {
    try {
      const passwordResult = await updatePassword(password);
      if (passwordResult.error) {
        return {
          ok: false,
          passwordUpdated: false,
          stage: 'password',
          error: passwordResult.error,
        };
      }
    } catch (error) {
      return {
        ok: false,
        passwordUpdated: false,
        stage: 'password',
        error: toOperationError(error),
      };
    }
  }

  try {
    const profileResult = await markPasswordChanged();
    if (!profileResult.error) {
      return { ok: true, passwordUpdated: true };
    }

    return {
      ok: false,
      passwordUpdated: true,
      stage: 'profile',
      error: profileResult.error,
    };
  } catch (error) {
    return {
      ok: false,
      passwordUpdated: true,
      stage: 'profile',
      error: toOperationError(error),
    };
  }
}

function toOperationError(error: unknown): PasswordChangeOperationError {
  if (error instanceof Error) return { message: error.message };
  return { message: 'unexpected_error' };
}
