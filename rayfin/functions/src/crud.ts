// CRUD GENÉRICO: listar, obter, salvar (criar/alterar) e excluir qualquer tabela de entidades.ts.
// Grava com a identidade do app (ctx.sql), por isso TODA regra de acesso fica aqui:
// - cada tabela diz quais perfis leem e gravam (entidades.ts); o admin pode tudo;
//   "dono: true" deixa alterar/excluir só quem criou o registro (ou um admin);
// - só os campos de entidades.ts são gravados, já validados (tipo, tamanho, obrigatório, lista, único);
// - valores vão sempre como parâmetros (@nome), nunca colados no SQL.
// Este arquivo não depende do Fabric: os testes (ferramentas/testar.mjs) rodam ele sobre um SQL emulado.
import { randomUUID } from "node:crypto";
import { ENTIDADES, PERFIL_PADRAO, PERFIS, vias, type Campo, type Entidade, type Perfil, type Regra, type TipoCampo, type Via } from "./entidades.js";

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
  perfil?: Perfil | null; // cache do perfil durante a chamada (null = sem acesso)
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
// colunas de controle, preenchidas aqui (não vêm do navegador)
const CONTROLE: Record<string, TipoCampo> = { id: "id", created_date: "dataHora", updated_date: "dataHora", created_by: "texto" };

// ---------- datas ----------
// @date() vira DATETIME2 no banco (sem fuso). A base grava sempre em UTC e devolve:
//   "data"     -> "AAAA-MM-DD"
//   "dataHora" -> ISO em UTC: "2026-12-14T13:05:00.000Z" (a tela converte para o horário local)

/** Data e hora atual em UTC, no formato que o DATETIME2 aceita (ISO sem o "Z"). */
export function agoraSql(): string {
  return new Date().toISOString().slice(0, 23);
}

function paraDataHoraSql(d: Date): string {
  return d.toISOString().slice(0, 23);
}

// valor lido do banco -> texto padronizado. Aceita Date ou texto ("2026-12-14 13:05:00.0000000", com ou sem fuso).
function lerData(v: unknown, tipo: "data" | "dataHora"): string {
  if (v instanceof Date) return tipo === "data" ? v.toISOString().slice(0, 10) : v.toISOString();
  const s = String(v).trim().replace(" ", "T");
  if (tipo === "data") return s.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00.000Z`;
  const semExcesso = s.replace(/(\.\d{3})\d+/, "$1"); // DATETIME2 tem até 7 casas decimais
  const comFuso = /([zZ]|[+-]\d{2}:?\d{2})$/.test(semExcesso) ? semExcesso : `${semExcesso}Z`;
  const d = new Date(comFuso);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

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

function tipoDaColuna(e: Entidade, coluna: string): TipoCampo | undefined {
  return e.campos[coluna]?.tipo ?? CONTROLE[coluna];
}

// linha do banco -> objeto, com os tipos acertados (bit -> true/false, decimal -> número, uuid -> minúsculas, datas -> ISO)
function paraObjeto(e: Entidade, r: SqlResultado): Registro[] {
  return r.rows.map((linha) => {
    const reg: Registro = {};
    r.columns.forEach((col, i) => {
      const tipo = tipoDaColuna(e, col.name);
      let v = linha[i];
      if (v === undefined) v = null;
      if (v !== null) {
        if (tipo === "id") v = String(v).toLowerCase();
        else if (tipo === "booleano") v = v === true || v === 1 || v === "1" || v === "true";
        else if (tipo === "numero" || tipo === "inteiro") v = Number(v);
        else if (tipo === "data" || tipo === "dataHora") v = lerData(v, tipo);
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

/**
 * Perfil de quem chamou: "admin" se o e-mail está no segredo ADMINS; senão o da tabela de usuários
 * (cadastro ativo); senão PERFIL_PADRAO. null = sem acesso ao app.
 */
export async function perfilDe(c: Contexto): Promise<Perfil | null> {
  if (c.perfil !== undefined) return c.perfil;
  if (c.admins.includes(c.email)) return (c.perfil = "admin");
  const t = await tabelaSql(c, entidade("Usuario"));
  const r = await c.sql.query(`SELECT [Perfil], [Ativo] FROM ${t} WHERE LOWER([Email]) = @email`, { email: c.email });
  const cadastro = r.rows[0];
  if (!cadastro) return (c.perfil = PERFIL_PADRAO);
  const ativo = cadastro[1] === null || cadastro[1] === undefined || cadastro[1] === true || cadastro[1] === 1 || cadastro[1] === "1";
  const perfil = String(cadastro[0]) as Perfil;
  // inativo, ou com um perfil que saiu da lista: sem acesso
  return (c.perfil = ativo && PERFIS.includes(perfil) ? perfil : null);
}

export async function ehAdmin(c: Contexto): Promise<boolean> {
  return (await perfilDe(c)) === "admin";
}

/** true se quem chamou tem um dos perfis (o admin sempre tem). */
export async function temPerfil(c: Contexto, ...perfis: Perfil[]): Promise<boolean> {
  const p = await perfilDe(c);
  return p !== null && (p === "admin" || perfis.includes(p));
}

function permite(perfil: Perfil | null, regra: Regra): boolean {
  if (perfil === null) return false;
  return perfil === "admin" || regra === "todos" || regra.includes(perfil);
}

async function exigir(c: Contexto, regra: Regra) {
  const p = await perfilDe(c);
  if (permite(p, regra)) return;
  throw new ErroApp(
    403,
    p === null ? "Seu usuário não tem acesso a este app. Peça a um administrador para cadastrá-lo." : `O perfil "${p}" não tem permissão para esta ação.`,
  );
}

/** Lança 403 se quem chamou não tem um dos perfis (o admin sempre passa). Use nas funções próprias. */
export async function exigirPerfil(c: Contexto, ...perfis: Perfil[]) {
  await exigir(c, perfis);
}

async function exigirGravacao(c: Contexto, e: Entidade, atual: Registro | null) {
  await exigir(c, e.gravar);
  if (e.dono && atual && String(atual.created_by || "").toLowerCase() !== c.email && !(await ehAdmin(c))) {
    throw new ErroApp(403, "Só quem criou o registro (ou um administrador) pode alterá-lo ou excluí-lo.");
  }
}

// ---------- validação ----------

function valorDoCampo(nome: string, tipo: TipoCampo, campo: Partial<Campo>, v: unknown): unknown {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const invalido = (msg: string) => new ErroApp(400, `${nome}: ${msg}`);
  switch (tipo) {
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
      const s = v instanceof Date ? v.toISOString().slice(0, 10) : String(v).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw invalido("data inválida (AAAA-MM-DD).");
      return s;
    }
    case "dataHora": {
      // espera ISO com fuso (ex.: "2026-12-14T13:05:00.000Z", que é o que a tela manda); sem fuso, vale como UTC
      const s = v instanceof Date ? v.toISOString() : String(v).trim();
      const d = new Date(/([zZ]|[+-]\d{2}:?\d{2})$/.test(s) || /^\d{4}-\d{2}-\d{2}$/.test(s) ? s : `${s}Z`);
      if (!/^\d{4}-\d{2}-\d{2}/.test(s) || Number.isNaN(d.getTime())) throw invalido("data e hora inválidas (use ISO, ex.: 2026-12-14T13:05:00Z).");
      return paraDataHoraSql(d);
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
  await exigir(c, e.ler);
  const t = await tabelaSql(c, e);

  const params: Record<string, unknown> = {};
  const onde: string[] = [];
  Object.entries(op.filtros || {}).forEach(([campo, valor], i) => {
    const tipo = tipoDaColuna(e, campo);
    if (!tipo) throw new ErroApp(400, `Campo desconhecido no filtro: ${campo}`);
    const v = valorDoCampo(campo, tipo, e.campos[campo] ?? {}, valor);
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

  const ordem = op.ordem && tipoDaColuna(e, op.ordem) ? op.ordem : e.ordem || "created_date";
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
  await exigir(c, e.ler);
  const reg = await buscarPorId(c, e, idValido(id));
  if (!reg) throw new ErroApp(404, "Registro não encontrado.");
  return reg;
}

/** Sem id cria; com id altera só os campos enviados. Devolve o registro gravado. */
// tabela com gravação "api" é gravada direto pela API de dados (regra de dono na classe), nunca por aqui
function exigirGravacaoPorFuncao(nome: string, e: Entidade) {
  if (vias(e).gravacao === "api") throw new ErroApp(400, `A tabela ${nome} é gravada pela API de dados, não pelas funções.`);
}

export async function salvar(c: Contexto, nome: string, dados: unknown) {
  const e = entidade(nome);
  exigirGravacaoPorFuncao(nome, e);
  if (!dados || typeof dados !== "object" || Array.isArray(dados)) throw new ErroApp(400, "Dados inválidos.");
  const entrada = dados as Registro;
  const t = await tabelaSql(c, e);
  const id = entrada.id ? idValido(entrada.id) : null;
  const atual = id ? await buscarPorId(c, e, id) : null;
  if (id && !atual) throw new ErroApp(404, "Registro não encontrado.");
  await exigirGravacao(c, e, atual);

  const valores: Registro = {};
  for (const [campo, def] of Object.entries(e.campos)) {
    let v = valorDoCampo(campo, def.tipo, def, entrada[campo]);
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
  const params: Record<string, unknown> = { agora: agoraSql() };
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
  exigirGravacaoPorFuncao(nome, e);
  const idOk = idValido(id);
  const atual = await buscarPorId(c, e, idOk);
  if (!atual) throw new ErroApp(404, "Registro não encontrado.");
  await exigirGravacao(c, e, atual);
  await c.sql.execute(`DELETE FROM ${await tabelaSql(c, e)} WHERE [id] = @id`, { id: idOk });
  return { id: idOk };
}

/** O que a tela precisa saber de cada tabela: permissões do perfil e como ler/gravar (função ou API de dados). */
export interface Acesso {
  ler: boolean;
  gravar: boolean;
  dono: boolean;
  leitura: Via;
  gravacao: Via;
  campoDono?: string;
  ordem?: string;
  busca: string[];
  campos: Record<string, Campo>;
}

/**
 * Quem está logado e o que pode fazer. A tela usa "acessos" para mostrar só as telas e os botões permitidos
 * (quem protege de verdade continua sendo este arquivo).
 */
export async function quemSou(c: Contexto) {
  const perfil = await perfilDe(c);
  const acessos: Record<string, Acesso> = {};
  for (const [nome, e] of Object.entries(ENTIDADES)) {
    acessos[nome] = {
      ler: permite(perfil, e.ler),
      gravar: permite(perfil, e.gravar),
      dono: !!e.dono && perfil !== "admin",
      ...vias(e),
      campoDono: e.campoDono,
      ordem: e.ordem,
      busca: e.busca ?? [],
      campos: e.campos,
    };
  }
  return { email: c.email, perfil, isAdmin: perfil === "admin", perfis: [...PERFIS], acessos };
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
