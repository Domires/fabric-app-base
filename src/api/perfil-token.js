// Dynamic claims: deixa o perfil do token igual ao perfil atual (o que as funções leem do banco).
// Sem imports, para os testes (ferramentas/testar.mjs) rodarem com um "auth" falso.
//
// O perfil entra no token no login e o token vale até 24 h. Se um admin trocou o perfil nesse meio-tempo,
// renova o token: refreshSession() roda o provedor de claims de novo, sem a pessoa precisar sair.
// Sem a claim "perfil" no token (dynamic claims desligados), não faz nada.

/**
 * @param {{ getClaims(): Promise<object>, hasRefreshToken(): boolean, refreshSession(): Promise<unknown> }} auth  client.auth
 * @param {string|null} perfilAtual  perfil que a função "contexto" devolveu (null = sem acesso)
 * @returns {Promise<{ claims: object|null, renovado: boolean, aviso?: string }>}
 */
export async function alinharPerfilDoToken(auth, perfilAtual) {
  const claims = await auth.getClaims().catch(() => null);
  if (!claims || !("perfil" in claims)) return { claims, renovado: false };
  if (claims.perfil === (perfilAtual ?? "nenhum")) return { claims, renovado: false };
  if (!auth.hasRefreshToken()) return { claims, renovado: false, aviso: "sessão sem refresh token: saia e entre de novo" };
  try {
    await auth.refreshSession();
  } catch (e) {
    return { claims, renovado: false, aviso: e?.code || e?.message || String(e) };
  }
  return { claims: await auth.getClaims().catch(() => null), renovado: true };
}
