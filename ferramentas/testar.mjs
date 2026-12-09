// Testa o backend sem deploy: compila rayfin/data e o crud.ts e roda as regras sobre o SQL emulado.
// Uso: npm test   (rode depois de mudar tabelas, entidades.ts ou crud.ts)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import path from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { criarSqlEmulado } from "./sql-emulado.mjs";

const raiz = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const tsc = path.join(raiz, "node_modules/typescript/bin/tsc");
const saida = path.join(raiz, "rayfin/.temp/teste-funcoes");

// 1) compila as tabelas (como o rayfin up) e o crud das funções
execFileSync(process.execPath, [tsc, "-p", path.join(raiz, "rayfin")], { stdio: "inherit" });
execFileSync(
  process.execPath,
  [tsc, path.join(raiz, "rayfin/functions/src/crud.ts"), "--outDir", saida, "--module", "nodenext", "--moduleResolution", "nodenext", "--target", "es2022", "--skipLibCheck", "--types", "node"],
  { stdio: "inherit", cwd: raiz },
);
const crud = await import(pathToFileURL(path.join(saida, "crud.js")).href);
const sql = await criarSqlEmulado(raiz);
console.log(`Tabelas: ${sql.tabelas.join(", ")}`);

const admin = () => ({ sql, email: "admin@empresa.com", admins: ["admin@empresa.com"] });
const ana = () => ({ sql, email: "ana@empresa.com", admins: ["admin@empresa.com"] });
const bia = () => ({ sql, email: "bia@empresa.com", admins: ["admin@empresa.com"] });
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
async function teste(nome, fn) {
  await fn();
  console.log(`  ok  ${nome}`);
  n++;
}

await teste("perfil: admin pelo segredo, comum para os demais", async () => {
  assert.deepEqual(await crud.quemSou(admin()), { email: "admin@empresa.com", isAdmin: true });
  assert.equal((await crud.quemSou(ana())).isAdmin, false);
});

let cat;
await teste("criar categoria (admin) com padrão e data de controle", async () => {
  cat = await crud.salvar(admin(), "Categoria", { Nome: "Papelaria" });
  assert.equal(cat.Nome, "Papelaria");
  assert.equal(cat.Ativo, true); // padrao de entidades.ts
  assert.equal(cat.created_by, "admin@empresa.com");
  assert.ok(cat.created_date && cat.id);
});

await teste("só admin grava categoria; campo único não repete", async () => {
  await erro(crud.salvar(ana(), "Categoria", { Nome: "Outra" }), 403);
  assert.match(await erro(crud.salvar(admin(), "Categoria", { Nome: "papelaria" }), 409), /Já existe/);
});

let prod;
await teste("qualquer logado cria produto; tipos convertidos", async () => {
  prod = await crud.salvar(ana(), "Produto", {
    Nome: "  Caneta azul ", Preco: "2,50", Estoque: 10, DataValidade: "2027-01-31", categoria_id: cat.id.toUpperCase(),
    Foto: "fabric://arquivos/2026-12/x__caneta.png", CampoQueNaoExiste: "ignorado",
  });
  assert.equal(prod.Nome, "Caneta azul");
  assert.equal(prod.Preco, 2.5);
  assert.equal(prod.Estoque, 10);
  assert.equal(prod.categoria_id, cat.id);
  assert.equal(prod.Situacao, "Rascunho");
  assert.equal(prod.Ativo, true);
  assert.equal("CampoQueNaoExiste" in prod, false);
});

await teste("validação: obrigatório, tamanho, lista, número, data, arquivo", async () => {
  await erro(crud.salvar(ana(), "Produto", { Preco: 1 }), 400);
  await erro(crud.salvar(ana(), "Produto", { Nome: "x".repeat(201) }), 400);
  await erro(crud.salvar(ana(), "Produto", { Nome: "A", Situacao: "Outro" }), 400);
  await erro(crud.salvar(ana(), "Produto", { Nome: "A", Estoque: 1.5 }), 400);
  await erro(crud.salvar(ana(), "Produto", { Nome: "A", DataValidade: "31/01/2027" }), 400);
  await erro(crud.salvar(ana(), "Produto", { Nome: "A", Foto: "https://site/foto.png" }), 400);
  await erro(crud.salvar(ana(), "Tabela", { Nome: "A" }), 400);
});

await teste("alterar: só os campos enviados; dono ou admin", async () => {
  const alt = await crud.salvar(ana(), "Produto", { id: prod.id, Preco: 3 });
  assert.equal(alt.Preco, 3);
  assert.equal(alt.Nome, "Caneta azul");
  assert.ok(alt.updated_date >= prod.updated_date);
  await erro(crud.salvar(bia(), "Produto", { id: prod.id, Preco: 1 }), 403);
  assert.equal((await crud.salvar(admin(), "Produto", { id: prod.id, Ativo: false })).Ativo, false);
  await erro(crud.salvar(ana(), "Produto", { id: prod.id, Nome: null }), 400); // obrigatório não pode ficar vazio
});

await teste("listar: busca, filtro, ordem e paginação", async () => {
  for (const nome of ["Borracha", "Lápis", "Régua", "Apontador"]) await crud.salvar(bia(), "Produto", { Nome: nome, categoria_id: cat.id });
  const todos = await crud.listar(ana(), "Produto", { tamanho: 500 });
  assert.equal(todos.itens.length, 5);
  assert.deepEqual(todos.itens.map((p) => p.Nome), ["Apontador", "Borracha", "Caneta azul", "Lápis", "Régua"]);
  assert.equal((await crud.listar(ana(), "Produto", { busca: "caneta" })).itens.length, 1);
  assert.equal((await crud.listar(ana(), "Produto", { filtros: { Ativo: true } })).itens.length, 4);
  assert.equal((await crud.listar(ana(), "Produto", { filtros: { created_by: "bia@empresa.com" } })).itens.length, 4);
  const p1 = await crud.listar(ana(), "Produto", { tamanho: 2, pagina: 0 });
  const p3 = await crud.listar(ana(), "Produto", { tamanho: 2, pagina: 2 });
  assert.equal(p1.itens.length, 2);
  assert.equal(p1.temMais, true);
  assert.equal(p3.itens.length, 1);
  assert.equal(p3.temMais, false);
  assert.equal((await crud.listar(ana(), "Produto", { ordem: "Nome", desc: true })).itens[0].Nome, "Régua");
  await erro(crud.listar(ana(), "Produto", { filtros: { Senha: "x" } }), 400);
});

await teste("obter e excluir (dono ou admin)", async () => {
  assert.equal((await crud.obter(bia(), "Produto", prod.id)).Nome, "Caneta azul");
  await erro(crud.excluir(bia(), "Produto", prod.id), 403);
  await crud.excluir(ana(), "Produto", prod.id);
  await erro(crud.obter(ana(), "Produto", prod.id), 404);
  await erro(crud.obter(ana(), "Produto", "nao-e-um-id"), 400);
});

await teste("usuários: só admin; perfil admin pela tabela; e-mail em minúsculas", async () => {
  await erro(crud.listar(ana(), "Usuario"), 403);
  const u = await crud.salvar(admin(), "Usuario", { Email: "Bia@Empresa.com", Perfil: "admin" });
  assert.equal(u.Email, "bia@empresa.com");
  assert.equal((await crud.quemSou(bia())).isAdmin, true);
  await crud.salvar(admin(), "Usuario", { id: u.id, Ativo: false });
  assert.equal((await crud.quemSou(bia())).isAdmin, false); // inativo perde o perfil
});

await teste("envelope { ok, data } / { ok: false, status, message }", async () => {
  assert.deepEqual(JSON.parse(await crud.executar(async () => 1)), { ok: true, data: 1 });
  const r = JSON.parse(await crud.executar(() => crud.salvar(ana(), "Categoria", { Nome: "X" })));
  assert.deepEqual(r, { ok: false, status: 403, message: "Acesso restrito aos administradores." });
});

console.log(`\n${n} testes passaram.`);
