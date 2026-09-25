function sanitizeNextPath(nextPath: string): string {
  return nextPath.startsWith('/') && !nextPath.startsWith('//') ? nextPath : '/';
}

export async function startGoogleSignIn(nextPath = '/') {
  const safeNext = sanitizeNextPath(nextPath);
  const { lovable } = await import('@/integrations/lovable');

  return lovable.auth.signInWithOAuth('google', {
    // O callback sempre volta ao Login. Assim, tanto o sucesso quanto a recusa
    // do Auth Hook têm uma tela determinística para concluir o fluxo.
    redirect_uri: `${window.location.origin}/login?next=${encodeURIComponent(safeNext)}`,
  });
}
