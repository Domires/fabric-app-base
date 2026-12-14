// FUNÇÕES DO APP (backend publicado no Fabric).
// Cada função recebe "dados" (texto JSON) e devolve texto JSON { ok, data } ou { ok: false, status, message }.
// A lógica fica em crud.ts; aqui só se monta o contexto (usuário, banco, administradores) e se registra cada função.
//
// Função nova: copie um bloco udf.func, troque o nome (camelCase, nunca começando com "admin") e chame no
// navegador com chamar("nomeNovo", { ... }) (src/api/rayfin.js). Publique com "npx rayfin up".
import { UserDataFunctions, type AuthClaimsContext, type RayfinContext, type WithSql } from "@microsoft/fabric-user-data-functions";
import * as crud from "./crud.js";

type Ctx = RayfinContext & WithSql; // "& WithSql" libera ctx.sql (SQL no banco do app)

const udf = new UserDataFunctions();

// Claims do token de quem chamou. Com o provedor de dynamic claims declarado, ctx.getClaims() exige a claim
// "perfil" e lança erro quando ela falta (token anterior ao deploy, ou a plataforma não emitiu a claim).
// As funções não dependem dela: nesse caso leem o token direto (o host já validou a assinatura) e
// guardam o motivo em "avisoClaims", que a função "contexto" devolve ao navegador.
function lerClaimsDoToken(ctx: Ctx): { claims: Record<string, unknown>; avisoClaims?: string } {
  try {
    return { claims: ctx.getClaims() as unknown as Record<string, unknown> };
  } catch (e) {
    const avisoClaims = String((e as Error)?.message || e);
    console.warn("dynamic claims:", avisoClaims);
    return { claims: decodificarToken(ctx.accessToken), avisoClaims };
  }
}

// Mesmo desembrulho do SDK: no token FMI as claims vêm em xms_attr.<emissor>.rfn_<nome> (ou dc_<nome>).
function decodificarToken(token: string | undefined): Record<string, unknown> {
  const parte = String(token || "").split(".")[1];
  if (!parte) return {};
  const payload = JSON.parse(Buffer.from(parte, "base64url").toString("utf8")) as Record<string, unknown>;
  const claims: Record<string, unknown> = { ...payload };
  const attr = payload.xms_attr;
  if (attr && typeof attr === "object") {
    for (const grupo of Object.values(attr as Record<string, unknown>)) {
      if (!grupo || typeof grupo !== "object") continue;
      for (const [nome, valor] of Object.entries(grupo as Record<string, unknown>)) {
        const m = /^(?:rfn_|dc_)(.+)$/.exec(nome);
        if (m && claims[m[1]] === undefined) claims[m[1]] = valor;
      }
    }
  }
  for (const [nome, valor] of Object.entries(payload)) {
    if (nome.startsWith("dc_") && claims[nome.slice(3)] === undefined) claims[nome.slice(3)] = valor;
  }
  return claims;
}

function contexto(ctx: Ctx): crud.Contexto & { avisoClaims?: string } {
  const { claims, avisoClaims } = lerClaimsDoToken(ctx);
  const email = String(claims.email || "").trim().toLowerCase();
  if (!email) throw new crud.ErroApp(401, "Não foi possível identificar o usuário logado.");
  // Segredo ADMINS: e-mails dos administradores separados por ";" (npx rayfin secret set ADMINS).
  // Opcional: sem ele, os administradores vêm só da tabela de usuários.
  const admins = segredoOpcional(ctx, "ADMINS");
  return { sql: ctx.sql, email, admins: admins.toLowerCase().split(/[;,\s]+/).filter(Boolean), avisoClaims };
}

// Lê um segredo por ctx.Secrets sem falhar quando ele ainda não foi criado.
// (ctx.Secrets.NOME lança erro se o segredo não existe; o "in" só pergunta se ele existe.)
// Com o segredo já criado, prefira o acesso tipado direto: ctx.Secrets.NOME.
function segredoOpcional(ctx: Ctx, nome: string): string {
  const segredos = ctx.Secrets as Readonly<Record<string, string>>;
  return nome in segredos ? segredos[nome] : "";
}

// quem está logado e o que pode: { email, perfil, isAdmin, perfis, acessos: { Entidade: { ler, gravar, dono } } }
udf.func(
  "contexto",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const c = contexto(ctx);
      return { ...(await crud.quemSou(c)), avisoClaims: c.avisoClaims ?? null };
    }),
  [],
);

// dados: { entidade, busca?, filtros?, ordem?, desc?, pagina?, tamanho? } -> { itens, pagina, tamanho, temMais }
udf.func(
  "crudListar",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const { entidade, ...opcoes } = crud.lerJson(dados);
      return crud.listar(contexto(ctx), String(entidade), opcoes);
    }),
  [],
);

// dados: { entidade, id } -> registro
udf.func(
  "crudObter",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const { entidade, id } = crud.lerJson(dados);
      return crud.obter(contexto(ctx), String(entidade), id);
    }),
  [],
);

// dados: { entidade, registro } (registro sem id cria; com id altera) -> registro gravado
udf.func(
  "crudSalvar",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const { entidade, registro } = crud.lerJson(dados);
      return crud.salvar(contexto(ctx), String(entidade), registro);
    }),
  [],
);

// dados: { entidade, id } -> { id }
udf.func(
  "crudExcluir",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const { entidade, id } = crud.lerJson(dados);
      return crud.excluir(contexto(ctx), String(entidade), id);
    }),
  [],
);

// DYNAMIC CLAIMS: roda a cada login (e renovação do token) e põe o perfil no token como a claim "perfil".
// Mesma regra das funções (crud.perfilDe): segredo ADMINS → tabela Usuarios → PERFIL_PADRAO.
// "nenhum" = sem acesso (o login continua; o app mostra a tela "sem acesso").
// Nas classes de rayfin/data: policy: (claims, item) => claims.perfil.eq("admin")  (o valor chega como texto).
// No navegador: await lerClaims() (src/api/rayfin.js). Liga/desliga em rayfin.yml (services.auth.dynamicClaims).
udf.authClaims(async (ctx: AuthClaimsContext & WithSql): Promise<{ perfil: string }> => {
  const email = String(ctx.auth.email || "").trim().toLowerCase();
  const admins = String(ctx.getSecret("ADMINS") || "").toLowerCase().split(/[;,\s]+/).filter(Boolean);
  const perfil = await crud.perfilDe({ sql: ctx.sql, email, admins });
  return { perfil: perfil ?? "nenhum" };
});
