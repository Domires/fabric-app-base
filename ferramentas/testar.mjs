// Testa o backend sem deploy: compila rayfin/data e o crud.ts e roda as regras sobre o SQL emulado.
// Uso: npm test   (rode depois de mudar tabelas, entidades.ts ou crud.ts)
import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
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
  [tsc, "--ignoreConfig", path.join(raiz, "rayfin/functions/src/crud.ts"), "--outDir", saida, "--module", "nodenext", "--moduleResolution", "nodenext", "--target", "es2022", "--skipLibCheck", "--types", "node"],
  { stdio: "inherit", cwd: raiz },
);
const crud = await import(pathToFileURL(path.join(saida, "crud.js")).href);
const { ENTIDADES, vias } = await import(pathToFileURL(path.join(saida, "entidades.js")).href);
const { criarDados } = await import(pathToFileURL(path.join(raiz, "src/api/dados-nucleo.js")).href);
const { alinharPerfilDoToken } = await import(pathToFileURL(path.join(raiz, "src/api/perfil-token.js")).href);
const { criarCacheArquivos } = await import(pathToFileURL(path.join(raiz, "src/api/cache-arquivos.js")).href);
const sql = await criarSqlEmulado(raiz);
console.log(`Tabelas: ${sql.tabelas.join(", ")}`);

const ADMINS = ["admin@empresa.com"]; // como o segredo ADMINS
const ctx = (email) => ({ sql, email, admins: ADMINS });
const admin = () => ctx("admin@empresa.com");
const ana = () => ctx("ana@empresa.com"); // operadora (cadastrada no primeiro teste)
const bia = () => ctx("bia@empresa.com"); // operadora
const leo = () => ctx("leo@empresa.com"); // não cadastrado: recebe o PERFIL_PADRAO (leitor)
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


const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

await teste("perfis: admin pelo segredo; não cadastrado recebe o perfil padrão", async () => {
  const eu = await crud.quemSou(admin());
  assert.equal(eu.perfil, "admin");
  assert.equal(eu.isAdmin, true);
  assert.deepEqual(eu.perfis, ["admin", "operador", "leitor"]);
  assert.equal((await crud.quemSou(leo())).perfil, "leitor");
});

await teste("admin cadastra operadores; e-mail em minúsculas; perfil fora da lista é recusado", async () => {
  const u = await crud.salvar(admin(), "Usuario", { Email: "Ana@Empresa.com", Perfil: "operador" });
  assert.equal(u.Email, "ana@empresa.com");
  await crud.salvar(admin(), "Usuario", { Email: "bia@empresa.com", Perfil: "operador" });
  assert.equal((await crud.quemSou(ana())).perfil, "operador");
  await erro(crud.salvar(admin(), "Usuario", { Email: "x@empresa.com", Perfil: "gerente" }), 400);
  await erro(crud.salvar(admin(), "Usuario", { Email: "y@empresa.com" }), 400); // perfil obrigatório
});

await teste("acessos devolvidos para a tela seguem entidades.ts", async () => {
  const { acessos } = await crud.quemSou(ana());
  const so = ({ ler, gravar, dono, leitura, gravacao }) => ({ ler, gravar, dono, leitura, gravacao });
  assert.deepEqual(so(acessos.Produto), { ler: true, gravar: true, dono: true, leitura: "api", gravacao: "funcao" });
  assert.deepEqual(so(acessos.Categoria), { ler: true, gravar: false, dono: false, leitura: "api", gravacao: "funcao" });
  assert.deepEqual(so(acessos.Usuario), { ler: false, gravar: false, dono: false, leitura: "funcao", gravacao: "funcao" });
  assert.deepEqual(so(acessos.Nota), { ler: true, gravar: true, dono: false, leitura: "api", gravacao: "api" });
  assert.equal(acessos.Nota.campoDono, "dono_id");
  assert.deepEqual(acessos.Produto.busca, ["Nome", "Descricao"]);
  assert.equal(acessos.Produto.campos.DataValidade.tipo, "data");
  assert.deepEqual(so((await crud.quemSou(admin())).acessos.Produto), { ler: true, gravar: true, dono: false, leitura: "api", gravacao: "funcao" });
  assert.deepEqual(so((await crud.quemSou(leo())).acessos.Produto), { ler: false, gravar: false, dono: true, leitura: "api", gravacao: "funcao" });
});

let cat;
await teste("criar categoria (admin) com padrão e datas de controle em ISO UTC", async () => {
  cat = await crud.salvar(admin(), "Categoria", { Nome: "Papelaria" });
  assert.equal(cat.Nome, "Papelaria");
  assert.equal(cat.Ativo, true); // padrao de entidades.ts
  assert.equal(cat.created_by, "admin@empresa.com");
  assert.match(cat.created_date, ISO_UTC);
  assert.ok(Math.abs(Date.parse(cat.created_date) - Date.now()) < 60_000);
  assert.ok(cat.id);
});

await teste("só admin grava categoria; campo único não repete", async () => {
  await erro(crud.salvar(ana(), "Categoria", { Nome: "Outra" }), 403);
  assert.match(await erro(crud.salvar(admin(), "Categoria", { Nome: "papelaria" }), 409), /Já existe/);
});

let prod;
await teste("operador cria produto; tipos e datas convertidos", async () => {
  prod = await crud.salvar(ana(), "Produto", {
    Nome: "  Caneta azul ", Preco: "2,50", Estoque: 10, DataValidade: "2027-01-31T15:00:00Z", categoria_id: cat.id.toUpperCase(),
    Foto: "fabric://arquivos/2026-12/x__caneta.png", CampoQueNaoExiste: "ignorado",
  });
  assert.equal(prod.Nome, "Caneta azul");
  assert.equal(prod.Preco, 2.5);
  assert.equal(prod.Estoque, 10);
  assert.equal(prod.DataValidade, "2027-01-31"); // tipo "data": só a data
  assert.equal(prod.categoria_id, cat.id);
  assert.equal(prod.Situacao, "Rascunho");
  assert.equal(prod.Ativo, true);
  assert.equal("CampoQueNaoExiste" in prod, false);
});

await teste("leitor (perfil padrão) lê categorias, mas não vê produtos nem grava", async () => {
  assert.equal((await crud.listar(leo(), "Categoria")).itens.length, 1);
  assert.match(await erro(crud.listar(leo(), "Produto"), 403), /leitor/); // Produto: ler ["operador"]
  assert.match(await erro(crud.salvar(leo(), "Produto", { Nome: "X" }), 403), /leitor/);
  await erro(crud.excluir(leo(), "Produto", prod.id), 403);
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
  assert.match(alt.updated_date, ISO_UTC);
  assert.ok(alt.updated_date >= prod.updated_date);
  assert.equal(alt.created_date, prod.created_date); // criação não muda
  await erro(crud.salvar(bia(), "Produto", { id: prod.id, Preco: 1 }), 403); // outra operadora
  assert.equal((await crud.salvar(admin(), "Produto", { id: prod.id, Ativo: false })).Ativo, false);
  await erro(crud.salvar(ana(), "Produto", { id: prod.id, Nome: null }), 400); // obrigatório não pode ficar vazio
});

await teste("listar: busca, filtro (inclusive por data), ordem e paginação", async () => {
  for (const nome of ["Borracha", "Lápis", "Régua", "Apontador"]) await crud.salvar(bia(), "Produto", { Nome: nome, categoria_id: cat.id });
  const todos = await crud.listar(ana(), "Produto", { tamanho: 500 });
  assert.equal(todos.itens.length, 5);
  assert.deepEqual(todos.itens.map((p) => p.Nome), ["Apontador", "Borracha", "Caneta azul", "Lápis", "Régua"]);
  assert.equal((await crud.listar(ana(), "Produto", { busca: "caneta" })).itens.length, 1);
  assert.equal((await crud.listar(ana(), "Produto", { filtros: { Ativo: true } })).itens.length, 4);
  assert.equal((await crud.listar(ana(), "Produto", { filtros: { created_by: "bia@empresa.com" } })).itens.length, 4);
  assert.equal((await crud.listar(ana(), "Produto", { filtros: { DataValidade: "2027-01-31" } })).itens.length, 1);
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

await teste("usuários: só admin; inativo fica sem acesso; temPerfil/exigirPerfil", async () => {
  await erro(crud.listar(ana(), "Usuario"), 403);
  assert.equal(await crud.temPerfil(ana(), "operador"), true);
  assert.equal(await crud.temPerfil(leo(), "operador"), false);
  assert.equal(await crud.temPerfil(admin(), "operador"), true); // admin sempre passa
  await erro(crud.exigirPerfil(leo(), "operador"), 403);
  const { itens } = await crud.listar(admin(), "Usuario", { filtros: { Email: "bia@empresa.com" } });
  await crud.salvar(admin(), "Usuario", { id: itens[0].id, Ativo: false });
  assert.equal((await crud.quemSou(bia())).perfil, null);
  assert.match(await erro(crud.listar(bia(), "Produto"), 403), /não tem acesso/);
});

await teste("datas: lê os formatos que o SQL Server pode devolver", async () => {
  const id = "0b5f2f7e-1c1d-4c4e-9a38-3f1f7f0a9d11";
  const respostas = [
    ["2026-12-14 13:05:00.1234567", "2027-01-31T00:00:00"], // texto com espaço e 7 casas
    ["2026-12-14T13:05:00.123Z", "2027-01-31"], // ISO com fuso
    [new Date("2026-12-14T13:05:00.123Z"), new Date("2027-01-31T00:00:00Z")], // objetos Date
  ];
  for (const [criado, validade] of respostas) {
    const falso = {
      query: async (q) => /sys\.tables/.test(q)
        ? { columns: [{ name: "s" }, { name: "t" }], rows: [["dbo", "Produtos"]] }
        : { columns: [{ name: "id" }, { name: "created_date" }, { name: "DataValidade" }], rows: [[id.toUpperCase(), criado, validade]] },
      execute: async () => ({ rowsAffected: 0 }),
    };
    const p = await crud.obter({ sql: falso, email: "admin@empresa.com", admins: ADMINS }, "Produto", id);
    assert.equal(p.id, id);
    assert.equal(p.created_date, "2026-12-14T13:05:00.123Z");
    assert.equal(p.DataValidade, "2027-01-31");
  }
});

await teste("envelope { ok, data } / { ok: false, status, message }", async () => {
  assert.deepEqual(JSON.parse(await crud.executar(async () => 1)), { ok: true, data: 1 });
  const r = JSON.parse(await crud.executar(() => crud.salvar(ana(), "Categoria", { Nome: "X" })));
  assert.deepEqual(r, { ok: false, status: 403, message: 'O perfil "operador" não tem permissão para esta ação.' });
});

// ---------- coerência: entidades.ts x regras das classes (o que vale na API de dados) ----------

await teste("coerência: cada tabela de entidades.ts bate com a regra da classe", async () => {
  const yml = readFileSync(path.join(raiz, "rayfin/rayfin.yml"), "utf8");
  const claimsLigados = /dynamicClaims:\s*\n\s+enabled:\s*true/.test(yml);
  const acoes = (p) => p.permissoes.flatMap((r) => r.actions.map((a) => (typeof a === "string" ? { action: a } : a)));
  for (const [nome, e] of Object.entries(ENTIDADES)) {
    const classe = sql.permissoes[nome];
    assert.ok(classe, `${nome}: não há classe com esse nome em rayfin/data (a chave de entidades.ts é o nome da classe)`);
    assert.equal(classe.tabela, e.tabela, `${nome}: "tabela" deve ser "${classe.tabela}"`);
    const lista = acoes(classe);
    const leitura = lista.find((a) => a.action === "read" || a.action === "*");
    const escrita = lista.filter((a) => ["create", "update", "delete", "*"].includes(a.action));
    const { leitura: viaLer, gravacao: viaGravar } = vias(e);

    if (viaLer === "api") {
      assert.ok(leitura, `${nome}: leitura "api" exige @authenticated('read') na classe`);
      if (e.ler !== "todos") {
        // a classe tem de liberar exatamente os perfis de "ler" (mais o admin) pela claim "perfil" do token
        assert.ok(claimsLigados, `${nome}: leitura "api" com lista de perfis usa a claim "perfil": ligue services.auth.dynamicClaims no rayfin.yml, ou use leitura "funcao"`);
        const regra = String(leitura.policy?.database || "");
        const naClasse = [...regra.matchAll(/@claims\.perfil eq '([^']+)'/g)].map((m) => m[1]).sort();
        const esperado = [...new Set(["admin", ...e.ler])].sort();
        assert.deepEqual(naClasse, esperado, `${nome}: a regra de leitura da classe deve liberar os perfis ${esperado.join(", ")} com claims.perfil.eq(...) (hoje: ${naClasse.join(", ") || "nenhum"})`);
      }
    } else if (e.ler !== "todos") {
      assert.ok(!leitura || leitura.policy, `${nome}: leitura restrita a perfis, mas a classe deixa qualquer logado ler tudo pela API. Restrinja com policy`);
    }

    if (viaGravar === "funcao") {
      assert.equal(escrita.length, 0, `${nome}: gravação "funcao", mas a classe libera ${escrita.map((a) => a.action)} direto pela API (pularia as regras do crud.ts)`);
    } else {
      assert.ok(e.campoDono, `${nome}: gravação "api" precisa de campoDono`);
      for (const acao of ["create", "update", "delete"]) {
        const regra = escrita.find((a) => a.action === acao);
        assert.ok(regra?.policy?.database?.includes(`@item.${e.campoDono}`), `${nome}: "${acao}" precisa de policy com ${e.campoDono} (regra de dono)`);
      }
      assert.ok(!Object.values(e.campos).some((c) => c.unico), `${nome}: "unico" não é garantido na gravação "api"; use gravação "funcao"`);
      assert.ok(!e.dono, `${nome}: na gravação "api" a regra de dono fica na classe, não em "dono"`);
    }
  }
});

await teste("tabela com gravação pela API não é gravada pelas funções", async () => {
  await erro(crud.salvar(admin(), "Nota", { Titulo: "x" }), 400);
  await erro(crud.excluir(admin(), "Nota", "0b5f2f7e-1c1d-4c4e-9a38-3f1f7f0a9d11"), 400);
});

// ---------- camada de dados da tela (src/api/dados-nucleo.js) com um cliente falso ----------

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

await teste("dados: leitura pela API monta filtro, busca, ordem estável e cursor, e normaliza tipos", async () => {
  const { acessos } = await crud.quemSou(ana());
  const linha = { id: "ABC", Nome: "Caneta", Ativo: "false", Preco: "2.50", DataValidade: "2027-01-31T00:00:00", created_date: "2026-12-14T13:05:00", categoria_id: null };
  const { client, log } = clienteFalso([linha]);
  const dados = criarDados({ conexao: async () => ({ client, usuarioId: "sub-ana" }), chamar: async () => assert.fail("não devia chamar função"), ErroApi: ErroApiFalso });
  dados.configurar(acessos);

  const r = await dados.listar("Produto", { busca: "can", filtros: { Ativo: true, categoria_id: null }, ordem: "Nome", desc: true, tamanho: 20, cursor: "cursor-1" });
  assert.deepEqual(r.itens[0], { id: "abc", Nome: "Caneta", Ativo: false, Preco: 2.5, DataValidade: "2027-01-31", created_date: "2026-12-14T13:05:00.000Z", categoria_id: null });
  assert.equal(r.temMais, true);
  assert.equal(r.cursor, "cursor-2");
  const ops = Object.fromEntries(log[0].ops);
  assert.ok(ops.select.includes("id") && ops.select.includes("created_by") && ops.select.includes("DataValidade"));
  assert.deepEqual(ops.where, { and: [{ Ativo: { eq: true } }, { categoria_id: { isNull: true } }, { or: [{ Nome: { contains: "can" } }, { Descricao: { contains: "can" } }] }] });
  assert.deepEqual(ops.orderBy, { Nome: "desc", id: "asc" });
  assert.equal(ops.first, 20);
  assert.equal(ops.after, "cursor-1");
  await assert.rejects(dados.listar("Produto", { filtros: { Senha: "x" } }), (e) => e.status === 400);
});

await teste("dados: gravação pela API confere campos e preenche dono e datas; pela função chama crudSalvar", async () => {
  const { acessos } = await crud.quemSou(ana());
  const { client, log } = clienteFalso([{ id: "nova-id", Titulo: "Ligar", Fixada: "true" }]);
  const chamadas = [];
  const dados = criarDados({
    conexao: async () => ({ client, usuarioId: "sub-ana" }),
    chamar: async (nome, d) => (chamadas.push([nome, d]), { ok: true }),
    ErroApi: ErroApiFalso,
  });
  dados.configurar(acessos);

  const nota = await dados.salvar("Nota", { Titulo: "  Ligar ", Lembrete: "2026-12-20T15:00:00.000Z" });
  assert.equal(nota.Fixada, true);
  const criado = log.find((l) => l.create).create;
  assert.equal(criado.Titulo, "Ligar");
  assert.equal(criado.Fixada, false); // padrao
  assert.equal(criado.dono_id, "sub-ana"); // a classe confere que é o próprio
  assert.match(criado.created_date, ISO_UTC);
  assert.equal(criado.Lembrete, "2026-12-20T15:00:00.000Z");

  await dados.salvar("Nota", { id: "nova-id", Texto: "às 15h" });
  const alterado = log.find((l) => l.update).update;
  assert.deepEqual(alterado[0], { id: "nova-id" });
  assert.equal(alterado[1].Texto, "às 15h");
  assert.ok(!("dono_id" in alterado[1]) && !("created_date" in alterado[1])); // a classe também barra

  await assert.rejects(dados.salvar("Nota", { Texto: "sem título" }), (e) => e.status === 400);
  await assert.rejects(dados.salvar("Nota", { Titulo: "x".repeat(201) }), (e) => e.status === 400);
  await dados.excluir("Nota", "nova-id");
  assert.deepEqual(log.find((l) => l.delete).delete, { id: "nova-id" });

  // conferir: valida antes de enviar arquivos (nada é gravado); File ainda não enviado passa no campo "arquivo"
  const antes = log.length + chamadas.length;
  const foto = new Blob(["x"], { type: "image/png" });
  dados.conferir("Produto", { Nome: "Caneta", Foto: foto, Anexo: foto });
  await assert.rejects(async () => dados.conferir("Produto", { Foto: foto }), (e) => e.status === 400 && /Nome/.test(e.message));
  await assert.rejects(async () => dados.conferir("Produto", { Nome: "A", Situacao: "Outro", Foto: foto }), (e) => e.status === 400);
  await assert.rejects(async () => dados.conferir("Produto", { Nome: "A", Foto: "https://site/x.png" }), (e) => e.status === 400);
  assert.equal(log.length + chamadas.length, antes);

  await dados.salvar("Produto", { Nome: "Caneta" }); // Produto grava pela função
  assert.deepEqual(chamadas[0], ["crudSalvar", { entidade: "Produto", registro: { Nome: "Caneta" } }]);
  assert.ok(!log.some((l) => l.entidade === "Produto" && (l.create || l.update)));
});

// ---------- dynamic claims: token com perfil antigo é renovado (src/api/perfil-token.js) ----------

await teste("perfil do token: renova quando o perfil mudou; não mexe quando igual ou sem claims", async () => {
  // auth falso: refreshSession() "roda o provedor" e o token passa a ter o perfil do banco
  const authFalso = (perfilToken, perfilBanco, { refresh = true, falha } = {}) => {
    const a = { perfil: perfilToken, renovacoes: 0 };
    return Object.assign(a, {
      getClaims: async () => (a.perfil === undefined ? { sub: "1", email: "a@b.com" } : { sub: "1", email: "a@b.com", perfil: a.perfil }),
      hasRefreshToken: () => refresh,
      refreshSession: async () => {
        a.renovacoes++;
        if (falha) throw Object.assign(new Error("x"), { code: falha });
        a.perfil = perfilBanco ?? "nenhum";
      },
    });
  };
  let a = authFalso("operador", "leitor"); // rebaixado
  let r = await alinharPerfilDoToken(a, "leitor");
  assert.equal(r.renovado, true);
  assert.equal(r.claims.perfil, "leitor");
  assert.equal(a.renovacoes, 1);

  a = authFalso("admin", null); // perdeu o acesso: o provedor devolve "nenhum"
  assert.equal((await alinharPerfilDoToken(a, null)).claims.perfil, "nenhum");

  a = authFalso("nenhum", null); // igual: não renova
  assert.equal((await alinharPerfilDoToken(a, null)).renovado, false);
  a = authFalso("operador", "operador");
  assert.equal((await alinharPerfilDoToken(a, "operador")).renovado, false);
  assert.equal(a.renovacoes, 0);

  a = authFalso(undefined, "leitor"); // dynamic claims desligados: token sem "perfil"
  assert.equal((await alinharPerfilDoToken(a, "leitor")).renovado, false);
  assert.equal(a.renovacoes, 0);

  a = authFalso("operador", "leitor", { refresh: false }); // sem refresh token
  r = await alinharPerfilDoToken(a, "leitor");
  assert.equal(r.renovado, false);
  assert.match(r.aviso, /saia e entre/);

  a = authFalso("operador", "leitor", { falha: "AUTH_CLAIMS_UNAVAILABLE" }); // cold start: tenta de novo na próxima conferência
  r = await alinharPerfilDoToken(a, "leitor");
  assert.deepEqual([r.renovado, r.aviso, r.claims.perfil], [false, "AUTH_CLAIMS_UNAVAILABLE", "operador"]);
});

// ---------- cache dos arquivos no navegador (src/api/cache-arquivos.js) com Cache API e localStorage falsos ----------

await teste("cache de arquivos: guarda, lê, descarta os mais antigos acima do limite e limpa ao sair", async () => {
  const caixas = new Map();
  const caches = {
    open: async (nome) => {
      if (!caixas.has(nome)) caixas.set(nome, new Map());
      const m = caixas.get(nome);
      return {
        match: async (k) => (m.has(k) ? m.get(k).clone() : undefined),
        put: async (k, r) => void m.set(k, r),
        delete: async (k) => m.delete(k),
      };
    },
    delete: async (nome) => caixas.delete(nome),
  };
  const dados = new Map();
  const indice = { getItem: (k) => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, v), removeItem: (k) => dados.delete(k) };
  const cache = criarCacheArquivos({ caches, indice, limiteBytes: 10 });
  const arq = (txt, type = "image/png") => new Blob([txt], { type });
  const espera = (ms) => new Promise((r) => setTimeout(r, ms));

  assert.equal(await cache.ler("2026-12/a.png"), null);
  await cache.guardar("2026-12/a.png", arq("aaaa"));
  const lido = await cache.ler("2026-12/a.png");
  assert.equal(await lido.text(), "aaaa");
  assert.equal(lido.type, "image/png"); // o tipo volta junto (para <img> e para o nome no download)

  await espera(5);
  await cache.guardar("2026-12/b.png", arq("bbbb"));
  await espera(5);
  await cache.ler("2026-12/a.png"); // "a" foi usado agora: "b" passa a ser o mais antigo
  await espera(5);
  await cache.guardar("2026-12/c.png", arq("cccc")); // 12 bytes > limite 10: descarta o usado há mais tempo
  assert.equal(await cache.ler("2026-12/b.png"), null);
  assert.ok(await cache.ler("2026-12/a.png"));
  assert.ok(await cache.ler("2026-12/c.png"));

  await cache.guardar("2026-12/grande.pdf", arq("x".repeat(11), "application/pdf")); // maior que o limite: não guarda
  assert.equal(await cache.ler("2026-12/grande.pdf"), null);

  await cache.limpar();
  assert.equal(await cache.ler("2026-12/a.png"), null);
  assert.equal(dados.size, 0);

  const semCacheApi = criarCacheArquivos({ caches: undefined, indice }); // navegador sem Cache API: não quebra
  await semCacheApi.guardar("x.png", arq("x"));
  assert.equal(await semCacheApi.ler("x.png"), null);
});

console.log(`\n${n} testes passaram.`);
