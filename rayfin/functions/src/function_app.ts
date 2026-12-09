// FUNÇÕES DO APP (backend publicado no Fabric).
// Cada função recebe "dados" (texto JSON) e devolve texto JSON { ok, data } ou { ok: false, status, message }.
// A lógica fica em crud.ts; aqui só se monta o contexto (usuário, banco, administradores) e se registra cada função.
//
// Função nova: copie um bloco udf.func, troque o nome (camelCase, nunca começando com "admin") e chame no
// navegador com chamar("nomeNovo", { ... }) (src/api/rayfin.js). Publique com "npx rayfin up".
import { UserDataFunctions, type RayfinContext, type WithSql } from "@microsoft/fabric-user-data-functions";
import * as crud from "./crud.js";

type Ctx = RayfinContext & WithSql; // "& WithSql" libera ctx.sql (SQL no banco do app)

const udf = new UserDataFunctions();

function contexto(ctx: Ctx): crud.Contexto {
  const claims = ctx.getClaims() as unknown as Record<string, unknown>;
  const email = String(claims.email || "").trim().toLowerCase();
  if (!email) throw new crud.ErroApp(401, "Não foi possível identificar o usuário logado.");
  // Segredo ADMINS: e-mails dos administradores separados por ";" (npx rayfin secret set ADMINS).
  // Opcional: sem ele, os administradores vêm só da tabela de usuários.
  let admins = "";
  try {
    // eslint-disable-next-line @typescript-eslint/no-deprecated -- segredo opcional
    admins = ctx.getSecret("ADMINS") || "";
  } catch {
    admins = "";
  }
  return { sql: ctx.sql, email, admins: admins.toLowerCase().split(/[;,\s]+/).filter(Boolean) };
}

// quem está logado: { email, isAdmin }
udf.func(
  "contexto",
  async (dados: string, ctx: Ctx): Promise<string> => crud.executar(async () => crud.quemSou(contexto(ctx))),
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
