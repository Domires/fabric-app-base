// Testa o backend sem deploy: compila rayfin/data e as funções e roda os testes sobre o SQL emulado.
// Uso: npm test   (rode depois de mudar tabelas, entidades.ts, crud.ts ou as suas funções)
//
// Os testes ficam em ferramentas/testes/*.mjs e rodam em ordem alfabética, sobre o MESMO banco emulado:
//   base.mjs      infraestrutura da base (coerência, envelope, perfil do token, cache): mantenha em todo app
//   exemplos.mjs  tabelas de exemplo (Categoria, Produto, Nota): apague ao remover os exemplos
//   <seu-app>.mjs os testes do seu app (molde no README, seção 16)
// Cada arquivo exporta: export default async function ({ assert, crud, funcoes, ctx, admin, erro, teste, ... }) { ... }
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { criarSqlEmulado } from "./sql-emulado.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsc = path.join(raiz, "node_modules/typescript/bin/tsc");
const saida = path.join(raiz, "rayfin/.temp/teste-funcoes");
const pastaFuncoes = path.join(raiz, "rayfin/functions/src");

// 1) compila as tabelas (como o rayfin up) e TODOS os .ts das funções, menos o registro (function_app.ts)
//    e os gerados. Assim um regras.ts novo entra sozinho no teste.
execFileSync(process.execPath, [tsc, "-p", path.join(raiz, "rayfin")], { stdio: "inherit" });
const fontes = readdirSync(pastaFuncoes, { recursive: true })
  .map(String)
  .filter((f) => f.endsWith(".ts") && !f.endsWith(".d.ts") && !f.endsWith(".generated.ts") && path.basename(f) !== "function_app.ts");
execFileSync(
  process.execPath,
  [tsc, "--ignoreConfig", ...fontes.map((f) => path.join(pastaFuncoes, f)), "--rootDir", pastaFuncoes, "--outDir", saida, "--module", "nodenext", "--moduleResolution", "nodenext", "--target", "es2022", "--skipLibCheck", "--types", "node"],
  { stdio: "inherit", cwd: raiz },
);
// funcoes.crud, funcoes.entidades, funcoes.regras... (o nome do arquivo, sem .ts)
const funcoes = {};
for (const f of fontes) {
  const nome = f.replace(/\.ts$/, "").split(path.sep).join("/");
  funcoes[nome] = await import(pathToFileURL(path.join(saida, nome + ".js")).href);
}
const { crud } = funcoes;
const { ENTIDADES, PERFIS, PERFIL_PADRAO, vias } = funcoes.entidades;
const { criarDados } = await import(pathToFileURL(path.join(raiz, "src/api/dados-nucleo.js")).href);
const { alinharPerfilDoToken } = await import(pathToFileURL(path.join(raiz, "src/api/perfil-token.js")).href);
const { criarCacheArquivos } = await import(pathToFileURL(path.join(raiz, "src/api/cache-arquivos.js")).href);
const sql = await criarSqlEmulado(raiz);
console.log(`Tabelas: ${sql.tabelas.join(", ")}`);

// 2) auxiliares para os testes
const ADMINS = ["admin@empresa.com"]; // como o segredo ADMINS
const ctx = (email) => ({ sql, email, admins: ADMINS }); // quem chama: ctx("ana@empresa.com")
const admin = () => ctx("admin@empresa.com");
const erro = async (promessa, status) => {
  try {
    await promessa;
  } catch (e) {
    assert.equal(e.status, status, `esperava ${status}, veio ${e.status}: ${e.message}`);
    return e.message;
  }
  assert.fail(`esperava erro ${status}`);
};
let n = 0;
let pulados = 0;
async function teste(nome, fn) {
  await fn();
  console.log(`  ok  ${nome}`);
  n++;
}
function pular(motivo) {
  console.log(`  --  pulado: ${motivo}`);
  pulados++;
}

// camada de dados da tela (src/api/dados-nucleo.js) com um cliente falso da API de dados
class ErroApiFalso extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

// imita client.data.<Entidade>: guarda as chamadas e devolve linhas como a API de dados (booleano e número em texto)
function clienteFalso(linhas) {
  const log = [];
  const consulta = (entidade) => {
    const q = { entidade, ops: [] };
    const passo = (nome) => (arg) => (q.ops.push([nome, arg]), q);
    Object.assign(q, { select: passo("select"), where: passo("where"), orderBy: passo("orderBy"), first: passo("first"), after: passo("after") });
    q.executePaginated = async () => (log.push(q), { items: linhas, hasNextPage: true, endCursor: "cursor-2" });
    q.findFirst = async () => (log.push(q), linhas[0] ?? null);
    return q;
  };
  const data = new Proxy({}, {
    get: (_, entidade) => ({
      select: (c) => consulta(entidade).select(c),
      create: async (v) => (log.push({ entidade, create: v }), { id: "nova-id" }),
      update: async (w, v) => (log.push({ entidade, update: [w, v] }), { id: w.id }),
      delete: async (w) => (log.push({ entidade, delete: w }), { id: w.id }),
    }),
  });
  return { client: { data }, log };
}

// 3) roda cada arquivo de ferramentas/testes/
const kit = {
  assert, raiz, path, readFileSync, sql, funcoes, crud, ENTIDADES, PERFIS, PERFIL_PADRAO, vias,
  criarDados, alinharPerfilDoToken, criarCacheArquivos, ADMINS, ctx, admin, erro, teste, pular, clienteFalso, ErroApiFalso,
};
const pastaTestes = path.join(raiz, "ferramentas/testes");
for (const arquivo of readdirSync(pastaTestes).filter((f) => f.endsWith(".mjs")).sort()) {
  console.log(`\n${arquivo}`);
  const { default: rodar } = await import(pathToFileURL(path.join(pastaTestes, arquivo)).href);
  await rodar(kit);
}

console.log(`\n${n} testes passaram.${pulados ? ` ${pulados} arquivo(s) pulado(s).` : ""}`);
