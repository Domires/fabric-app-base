// CRUD GENÉRICO: listar, obter, salvar (criar/alterar) e excluir qualquer tabela de entidades.ts.
// Grava com a identidade do app (ctx.sql), por isso TODA regra de acesso fica aqui:
// - ler/gravar "admin" exige administrador; "dono" deixa alterar/excluir só quem criou (ou um admin);
// - só os campos de entidades.ts são gravados, já validados (tipo, tamanho, obrigatório, lista, único);
// - valores vão sempre como parâmetros (@nome), nunca colados no SQL.
// Este arquivo não depende do Fabric: os testes (ferramentas/testar.mjs) rodam ele sobre um SQL emulado.
import { randomUUID } from "node:crypto";
import { ENTIDADES, type Acesso, type Campo, type Entidade } from "./entidades.js";

export interface SqlResultado {
  columns: { name: string }[];
  rows: unknown[][];
}
export interface Sql {
  query(sql: string, params?: Record<string, unknown>): Promise<SqlResultado>;
  execute(sql: string, params?: Record<string, unknown>): Promise<{ rowsAffected: number }>;
}
export interface Contexto {
  sql: Sql;
  email: string; // e-mail de quem chamou, em minúsculas
  admins: string[]; // administradores do segredo ADMINS
  admin?: boolean; // cache do perfil durante a chamada
}

export type Registro = Record<string, unknown>;

/** Erro com status HTTP: 400 dados inválidos, 403 sem permissão, 404 não encontrado, 409 duplicado. */
export class ErroApp extends Error {
  constructor(
    public status: number,
    message: string,
  ) {
    super(message);
  }
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const CONTROLE = ["id", "created_date", "updated_date", "created_by"];

// ---------- tabelas ----------

export function entidade(nome: string): Entidade {
  if (!Object.hasOwn(ENTIDADES, nome)) throw new ErroApp(400, `Tabela não liberada no CRUD: ${nome}`);
  return ENTIDADES[nome];
}

// nome completo da tabela no banco ([esquema].[Tabela]), lido do catálogo uma vez
const nomesSql = new Map<string, string>();
async function tabelaSql(c: Contexto, e: Entidade): Promise<string> {
  const pronto = nomesSql.get(e.tabela);
  if (pronto) return pronto;
  const r = await c.sql.query(
    "SELECT s.name, t.name FROM sys.tables t JOIN sys.schemas s ON s.schema_id = t.schema_id WHERE t.name = @nome",
    { nome: e.tabela },
  );
  if (!r.rows.length) throw new ErroApp(500, `A tabela ${e.tabela} não existe no banco. Confira o nome em entidades.ts e rode "npx rayfin up".`);
  const esquemas = r.rows.map((l) => String(l[0]));
  const nome = `[${esquemas.includes("dbo") ? "dbo" : esquemas[0]}].[${e.tabela}]`;
  nomesSql.set(e.tabela, nome);
  return nome;
}

// linha do banco -> objeto, com os tipos acertados (bit -> true/false, decimal -> número, uuid -> minúsculas)
function paraObjeto(e: Entidade, r: SqlResultado): Registro[] {
  return r.rows.map((linha) => {
    const reg: Registro = {};
    r.columns.forEach((col, i) => {
      const campo = e.campos[col.name];
      let v = linha[i];
      if (v === undefined) v = null;
      if (v !== null) {
        if (col.name === "id" || campo?.tipo === "id") v = String(v).toLowerCase();
        else if (campo?.tipo === "booleano") v = v === true || v === 1 || v === "1" || v === "true";
        else if (campo?.tipo === "numero" || campo?.tipo === "inteiro") v = Number(v);
      }
      reg[col.name] = v;
    });
    return reg;
  });
}

async function buscarPorId(c: Contexto, e: Entidade, id: string): Promise<Registro | null> {
  const r = await c.sql.query(`SELECT * FROM ${await tabelaSql(c, e)} WHERE [id] = @id`, { id });
  return paraObjeto(e, r)[0] ?? null;
}

function idValido(v: unknown): string {
  const id = String(v ?? "").toLowerCase();
  if (!UUID.test(id)) throw new ErroApp(400, "Id inválido.");
  return id;
}

// ---------- perfis ----------

export async function ehAdmin(c: Contexto): Promise<boolean> {
  if (c.admin !== undefined) return c.admin;
  if (c.admins.includes(c.email)) return (c.admin = true);
  // perfil cadastrado na tabela de usuários (entidade "Usuario" de entidades.ts)
  const t = await tabelaSql(c, entidade("Usuario"));
  const r = await c.sql.query(`SELECT [Perfil] FROM ${t} WHERE LOWER([Email]) = @email AND ([Ativo] IS NULL OR [Ativo] = 1)`, { email: c.email });
  return (c.admin = r.rows.some((l) => String(l[0]) === "admin"));
}

async function exigirAcesso(c: Contexto, acesso: Acesso) {
  if (acesso === "admin" && !(await ehAdmin(c))) throw new ErroApp(403, "Acesso restrito aos administradores.");
}

async function exigirGravacao(c: Contexto, e: Entidade, atual: Registro | null) {
  if (e.gravar === "admin") return exigirAcesso(c, "admin");
  if (e.gravar === "dono" && atual && String(atual.created_by || "").toLowerCase() !== c.email && !(await ehAdmin(c))) {
    throw new ErroApp(403, "Só quem criou o registro (ou um administrador) pode alterá-lo ou excluí-lo.");
  }
}

// ---------- validação ----------

function valorDoCampo(nome: string, campo: Campo, v: unknown): unknown {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const invalido = (msg: string) => new ErroApp(400, `${nome}: ${msg}`);
  switch (campo.tipo) {
    case "texto": {
      let s = String(v).trim();
      if (!s) return null;
      if (campo.minusculas) s = s.toLowerCase();
      if (campo.max && s.length > campo.max) throw invalido(`máximo de ${campo.max} caracteres.`);
      if (campo.valores && !campo.valores.includes(s)) throw invalido(`use um destes valores: ${campo.valores.join(", ")}.`);
      return s;
    }
    case "numero": {
      const n = typeof v === "number" ? v : Number(String(v).replace(",", "."));
      if (!Number.isFinite(n)) throw invalido("número inválido.");
      return n;
    }
    case "inteiro": {
      const n = Number(v);
      if (!Number.isInteger(n)) throw invalido("use um número inteiro.");
      return n;
    }
    case "booleano":
      if (v === true || v === 1 || v === "1" || v === "true") return true;
      if (v === false || v === 0 || v === "0" || v === "false") return false;
      throw invalido("use sim ou não.");
    case "data": {
      const s = String(v).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw invalido("data inválida (AAAA-MM-DD).");
      return s;
    }
    case "id":
      if (!UUID.test(String(v))) throw invalido("referência inválida.");
      return String(v).toLowerCase();
    case "arquivo": {
      const s = String(v);
      if (!s.startsWith("fabric://") || s.length > 500) throw invalido("referência de arquivo inválida.");
      return s;
    }
  }
}

// ---------- operações ----------

export interface OpcoesListar {
  busca?: string; // texto procurado nos campos "busca" da entidade
  filtros?: Record<string, unknown>; // igualdade: { Ativo: true, categoria_id: "..." }
  ordem?: string;
  desc?: boolean;
  pagina?: number; // começa em 0
  tamanho?: number; // até 500
}

export async function listar(c: Contexto, nome: string, op: OpcoesListar = {}) {
  const e = entidade(nome);
  await exigirAcesso(c, e.ler);
  const t = await tabelaSql(c, e);

  const params: Record<string, unknown> = {};
  const onde: string[] = [];
  Object.entries(op.filtros || {}).forEach(([campo, valor], i) => {
    if (!Object.hasOwn(e.campos, campo) && !CONTROLE.includes(campo)) throw new ErroApp(400, `Campo desconhecido no filtro: ${campo}`);
    const v = Object.hasOwn(e.campos, campo) ? valorDoCampo(campo, e.campos[campo], valor) : valor === null ? null : String(valor);
    if (v === null || v === undefined) {
      onde.push(`[${campo}] IS NULL`);
    } else {
      params[`f${i}`] = v;
      onde.push(`[${campo}] = @f${i}`);
    }
  });
  const busca = String(op.busca || "").trim();
  if (busca && e.busca?.length) {
    params.busca = `%${busca}%`;
    onde.push(`(${e.busca.map((b) => `[${b}] LIKE @busca`).join(" OR ")})`);
  }

  const ordem = op.ordem && (Object.hasOwn(e.campos, op.ordem) || CONTROLE.includes(op.ordem)) ? op.ordem : e.ordem || "created_date";
  const tamanho = Math.min(Math.max(Math.trunc(Number(op.tamanho)) || 50, 1), 500);
  const pagina = Math.max(Math.trunc(Number(op.pagina)) || 0, 0);
  const r = await c.sql.query(
    `SELECT * FROM ${t}${onde.length ? ` WHERE ${onde.join(" AND ")}` : ""} ORDER BY [${ordem}] ${op.desc ? "DESC" : "ASC"}, [id] ` +
      `OFFSET ${pagina * tamanho} ROWS FETCH NEXT ${tamanho + 1} ROWS ONLY`,
    params,
  );
  const itens = paraObjeto(e, r);
  return { itens: itens.slice(0, tamanho), pagina, tamanho, temMais: itens.length > tamanho };
}

export async function obter(c: Contexto, nome: string, id: unknown) {
  const e = entidade(nome);
  await exigirAcesso(c, e.ler);
  const reg = await buscarPorId(c, e, idValido(id));
  if (!reg) throw new ErroApp(404, "Registro não encontrado.");
  return reg;
}

/** Sem id cria; com id altera só os campos enviados. Devolve o registro gravado. */
export async function salvar(c: Contexto, nome: string, dados: unknown) {
  const e = entidade(nome);
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new ErroApp(400, "Dados inválidos.");
  const entrada = dados as Registro;
  const t = await tabelaSql(c, e);
  const id = entrada.id ? idValido(entrada.id) : null;
  const atual = id ? await buscarPorId(c, e, id) : null;
  if (id && !atual) throw new ErroApp(404, "Registro não encontrado.");
  await exigirGravacao(c, e, atual);

  const valores: Registro = {};
  for (const [campo, def] of Object.entries(e.campos)) {
    let v = valorDoCampo(campo, def, entrada[campo]);
    if (!atual && v === undefined && def.padrao !== undefined) v = def.padrao;
    if (def.obrigatorio && (v === null || (!atual && v === undefined))) throw new ErroApp(400, `Preencha o campo ${campo}.`);
    if (v !== undefined) valores[campo] = v;
  }

  for (const [campo, def] of Object.entries(e.campos)) {
    if (!def.unico || valores[campo] === undefined || valores[campo] === null) continue;
    const r = await c.sql.query(
      `SELECT [id] FROM ${t} WHERE LOWER([${campo}]) = LOWER(@valor)${atual ? " AND [id] <> @id" : ""}`,
      atual ? { valor: valores[campo], id } : { valor: valores[campo] },
    );
    if (r.rows.length) throw new ErroApp(409, `Já existe um registro com ${campo} = ${valores[campo]}.`);
  }

  const nomes = Object.keys(valores);
  const params: Record<string, unknown> = { agora: new Date().toISOString() };
  nomes.forEach((n, i) => (params[`v${i}`] = valores[n]));

  if (atual) {
    params.id = id;
    const sets = [...nomes.map((n, i) => `[${n}] = @v${i}`), "[updated_date] = @agora"];
    await c.sql.execute(`UPDATE ${t} SET ${sets.join(", ")} WHERE [id] = @id`, params);
    return (await buscarPorId(c, e, id!))!;
  }

  params.id = randomUUID();
  params.email = c.email;
  const colunas = ["id", ...nomes, "created_date", "updated_date", "created_by"].map((n) => `[${n}]`);
  const marcas = ["@id", ...nomes.map((_, i) => `@v${i}`), "@agora", "@agora", "@email"];
  await c.sql.execute(`INSERT INTO ${t} (${colunas.join(", ")}) VALUES (${marcas.join(", ")})`, params);
  return (await buscarPorId(c, e, params.id as string))!;
}

export async function excluir(c: Contexto, nome: string, id: unknown) {
  const e = entidade(nome);
  const idOk = idValido(id);
  const atual = await buscarPorId(c, e, idOk);
  if (!atual) throw new ErroApp(404, "Registro não encontrado.");
  await exigirGravacao(c, e, atual);
  await c.sql.execute(`DELETE FROM ${await tabelaSql(c, e)} WHERE [id] = @id`, { id: idOk });
  return { id: idOk };
}

export async function quemSou(c: Contexto) {
  return { email: c.email, isAdmin: await ehAdmin(c) };
}

// ---------- envelope ----------

/** Roda uma operação e devolve JSON { ok, data } ou { ok: false, status, message } (o navegador mostra a mensagem). */
export async function executar(operacao: () => Promise<unknown>): Promise<string> {
  try {
    return JSON.stringify({ ok: true, data: (await operacao()) ?? null });
  } catch (e: any) {
    const status = e instanceof ErroApp ? e.status : Number(e?.status) || 500;
    if (status >= 500) console.error(e);
    const message = e instanceof ErroApp || status < 500 ? String(e?.message || e) : "Erro interno no servidor.";
    return JSON.stringify({ ok: false, status, message });
  }
}

export function lerJson(texto: string): Registro {
  try {
    const v = texto ? JSON.parse(texto) : {};
    return v && typeof v === "object" ? v : {};
  } catch {
    throw new ErroApp(400, "JSON inválido.");
  }
}
