// NÚCLEO DA CAMADA DE DADOS: a mesma interface (listar, obter, salvar, excluir) para as duas vias:
//   "funcao" -> funções crudListar/crudObter/crudSalvar/crudExcluir (regras do crud.ts)
//   "api"    -> API de dados do Fabric direto (client.data.<Entidade>), protegida pela regra da classe
// A via de cada tabela vem do backend (entidades.ts -> chamar("contexto").acessos).
// Este arquivo não importa nada: src/api/dados.js liga ele ao Fabric, e os testes ligam a um cliente falso.

const CONTROLE_FUNCAO = { created_date: "dataHora", updated_date: "dataHora", created_by: "texto" };

/**
 * @param {object} deps
 * @param {() => Promise<{ client: any, usuarioId: string }>} deps.conexao  cliente Rayfin pronto e id de quem está logado
 * @param {(nome: string, dados?: object) => Promise<any>} deps.chamar      chama uma função do backend
 * @param {new (status: number, message: string) => Error} deps.ErroApi
 */
export function criarDados({ conexao, chamar, ErroApi }) {
  let acessos = {};

  function acesso(entidade) {
    const a = acessos[entidade];
    if (!a) throw new ErroApi(400, `Tabela sem configuração: ${entidade} (está em entidades.ts?)`);
    return a;
  }

  // colunas de controle que a tabela tem (gravação por função: created_by; pela API: o campo de dono)
  function controle(a) {
    if (a.gravacao === "api") return { created_date: "dataHora", updated_date: "dataHora", ...(a.campoDono ? { [a.campoDono]: "texto" } : {}) };
    return CONTROLE_FUNCAO;
  }
  function tipoDe(a, coluna) {
    if (coluna === "id") return "id";
    return a.campos[coluna]?.tipo ?? controle(a)[coluna];
  }
  const colunas = (a) => ["id", ...Object.keys(a.campos), ...Object.keys(controle(a))];

  // erro do SDK -> ErroApi com status (403 quando a regra da classe barrou)
  function erroDaApi(e) {
    if (e instanceof ErroApi) return e;
    const status = Number(e?.status ?? e?.statusCode) || (/forbidden|not authorized|permission/i.test(String(e?.message)) ? 403 : 0);
    return new ErroApi(status, e?.message || "Erro na API de dados.");
  }

  // ---------- leitura pela API ----------

  function filtroApi(a, { busca, filtros } = {}) {
    const condicoes = [];
    for (const [campo, valor] of Object.entries(filtros || {})) {
      const tipo = tipoDe(a, campo);
      if (!tipo) throw new ErroApi(400, `Campo desconhecido no filtro: ${campo}`);
      condicoes.push({ [campo]: valor === null || valor === undefined ? { isNull: true } : { eq: paraApi(tipo, valor) } });
    }
    const texto = String(busca || "").trim();
    if (texto && a.busca.length) condicoes.push({ or: a.busca.map((b) => ({ [b]: { contains: texto } })) });
    if (!condicoes.length) return null;
    return condicoes.length === 1 ? condicoes[0] : { and: condicoes };
  }

  async function listarApi(entidade, a, op) {
    const { client } = await conexao();
    const ordem = op.ordem && tipoDe(a, op.ordem) ? op.ordem : a.ordem || "created_date";
    const tamanho = Math.min(Math.max(Math.trunc(Number(op.tamanho)) || 50, 1), 500);
    let q = client.data[entidade].select(colunas(a));
    const where = filtroApi(a, op);
    if (where) q = q.where(where);
    // "id" no fim deixa a ordem estável, que a paginação por cursor exige
    q = q.orderBy(ordem === "id" ? { id: op.desc ? "desc" : "asc" } : { [ordem]: op.desc ? "desc" : "asc", id: "asc" }).first(tamanho);
    if (op.cursor) q = q.after(op.cursor);
    try {
      const r = await q.executePaginated();
      return { itens: r.items.map((l) => normalizar(a, l)), tamanho, temMais: !!r.hasNextPage, cursor: r.endCursor ?? null };
    } catch (e) {
      throw erroDaApi(e);
    }
  }

  async function obterApi(entidade, a, id) {
    const { client } = await conexao();
    let linha;
    try {
      linha = await client.data[entidade].select(colunas(a)).where({ id: { eq: String(id) } }).findFirst();
    } catch (e) {
      throw erroDaApi(e);
    }
    if (!linha) throw new ErroApi(404, "Registro não encontrado.");
    return normalizar(a, linha);
  }

  // ---------- gravação pela API ----------
  // Sem função no meio: a conferência abaixo só ajuda quem usa a tela. Quem garante é o banco
  // (tipo, tamanho, obrigatório) e a regra de dono da classe.

  // confere os campos como o servidor faria (menos "unico" e permissões) e devolve os valores prontos
  function conferirCampos(a, registro) {
    if (!registro || typeof registro !== "object") throw new ErroApi(400, "Dados inválidos.");
    const novo = !registro.id;
    const valores = {};
    for (const [campo, def] of Object.entries(a.campos)) {
      let v = conferir(campo, def, registro[campo], ErroApi);
      if (novo && v === undefined && def.padrao !== undefined) v = def.padrao;
      if (def.obrigatorio && (v === null || (novo && v === undefined))) throw new ErroApi(400, `Preencha o campo ${campo}.`);
      if (v !== undefined) valores[campo] = v === null ? null : paraApi(def.tipo, v);
    }
    return valores;
  }

  async function salvarApi(entidade, a, registro) {
    const valores = conferirCampos(a, registro);
    const { client, usuarioId } = await conexao();
    const novo = !registro.id;
    const agora = new Date().toISOString();
    try {
      if (novo) {
        if (!usuarioId) throw new ErroApi(401, "Não foi possível identificar o usuário logado.");
        const criado = await client.data[entidade].create({
          ...valores,
          ...(a.campoDono ? { [a.campoDono]: usuarioId } : {}),
          created_date: agora,
          updated_date: agora,
        });
        return obterApi(entidade, a, criado.id);
      }
      await client.data[entidade].update({ id: String(registro.id) }, { ...valores, updated_date: agora });
      return obterApi(entidade, a, registro.id);
    } catch (e) {
      throw erroDaApi(e);
    }
  }

  async function excluirApi(entidade, id) {
    const { client } = await conexao();
    try {
      await client.data[entidade].delete({ id: String(id) });
      return { id: String(id) };
    } catch (e) {
      throw erroDaApi(e);
    }
  }

  // ---------- interface ----------

  return {
    /** Recebe chamar("contexto").acessos (chamado pelo App depois do login). */
    configurar(novos) {
      acessos = novos || {};
    },

    /** Via de leitura e gravação de uma tabela: { leitura, gravacao }. */
    via(entidade) {
      const a = acesso(entidade);
      return { leitura: a.leitura, gravacao: a.gravacao };
    },

    /**
     * Lista com busca, filtros de igualdade, ordem e páginas.
     * Devolve { itens, temMais, cursor }. Para a próxima página: pela função, passe pagina + 1;
     * pela API, passe o "cursor" recebido (a tela genérica cuida dos dois).
     */
    async listar(entidade, op = {}) {
      const a = acesso(entidade);
      if (a.leitura === "api") return listarApi(entidade, a, op);
      const r = await chamar("crudListar", { entidade, ...op, cursor: undefined });
      return { itens: r.itens, tamanho: r.tamanho, temMais: r.temMais, cursor: null };
    },

    async obter(entidade, id) {
      const a = acesso(entidade);
      return a.leitura === "api" ? obterApi(entidade, a, id) : chamar("crudObter", { entidade, id });
    },

    /**
     * Confere os campos na tela, sem gravar: obrigatório, tipo, tamanho, lista fixa.
     * Lança ErroApi 400 com a mensagem. Não confere "unico" nem permissões (quem garante é o servidor).
     * Use antes de um passo caro, como enviar arquivos. Campo "arquivo" com um File (ainda não enviado) passa.
     */
    conferir(entidade, registro) {
      const a = acesso(entidade);
      const copia = { ...registro };
      for (const [campo, def] of Object.entries(a.campos)) {
        if (def.tipo === "arquivo" && isArquivoLocal(copia[campo])) copia[campo] = "fabric://pendente";
      }
      conferirCampos(a, copia);
    },

    /** Sem id cria; com id altera só os campos enviados. Devolve o registro gravado. */
    async salvar(entidade, registro) {
      const a = acesso(entidade);
      return a.gravacao === "api" ? salvarApi(entidade, a, registro) : chamar("crudSalvar", { entidade, registro });
    },

    async excluir(entidade, id) {
      const a = acesso(entidade);
      return a.gravacao === "api" ? excluirApi(entidade, id) : chamar("crudExcluir", { entidade, id });
    },
  };
}

// arquivo escolhido na tela e ainda não enviado (File do navegador)
const isArquivoLocal = (v) => typeof Blob !== "undefined" && v instanceof Blob;

// ---------- conversões (mesmo formato que o crud.ts devolve) ----------

// valor da tela -> valor para a API de dados
function paraApi(tipo, v) {
  if (tipo === "data") return `${String(v).slice(0, 10)}T00:00:00.000Z`;
  if (tipo === "dataHora") return new Date(v).toISOString();
  return v;
}

// data/hora vinda da API (Date ou texto, com ou sem fuso) -> "AAAA-MM-DD" ou ISO em UTC
export function lerData(v, tipo) {
  if (v instanceof Date) return tipo === "data" ? v.toISOString().slice(0, 10) : v.toISOString();
  const s = String(v).trim().replace(" ", "T");
  if (tipo === "data") return s.slice(0, 10);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return `${s}T00:00:00.000Z`;
  const semExcesso = s.replace(/(\.\d{3})\d+/, "$1");
  const d = new Date(/([zZ]|[+-]\d{2}:?\d{2})$/.test(semExcesso) ? semExcesso : `${semExcesso}Z`);
  return Number.isNaN(d.getTime()) ? s : d.toISOString();
}

// linha da API -> mesmos tipos que o crud.ts devolve (a API pode mandar "true"/"false", números em texto, Date)
function normalizar(a, linha) {
  const reg = {};
  for (const [coluna, valor] of Object.entries(linha)) {
    const tipo = coluna === "id" ? "id" : a.campos[coluna]?.tipo ?? (["created_date", "updated_date"].includes(coluna) ? "dataHora" : undefined);
    let v = valor === undefined ? null : valor;
    if (v !== null) {
      if (tipo === "id") v = String(v).toLowerCase();
      else if (tipo === "booleano") v = v === true || v === "true" || v === 1 || v === "1";
      else if (tipo === "numero" || tipo === "inteiro") v = Number(v);
      else if (tipo === "data" || tipo === "dataHora") v = lerData(v, tipo);
    }
    reg[coluna] = v;
  }
  return reg;
}

// conferência na tela para gravação pela API (as mesmas regras de campo do crud.ts, exceto "unico")
function conferir(nome, campo, v, ErroApi) {
  if (v === undefined) return undefined;
  if (v === null || v === "") return null;
  const invalido = (msg) => new ErroApi(400, `${nome}: ${msg}`);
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
      if (v === true || v === "true" || v === 1 || v === "1") return true;
      if (v === false || v === "false" || v === 0 || v === "0") return false;
      throw invalido("use sim ou não.");
    case "data": {
      const s = String(v).slice(0, 10);
      if (!/^\d{4}-\d{2}-\d{2}$/.test(s) || Number.isNaN(Date.parse(s))) throw invalido("data inválida (AAAA-MM-DD).");
      return s;
    }
    case "dataHora": {
      const d = new Date(v);
      if (Number.isNaN(d.getTime())) throw invalido("data e hora inválidas.");
      return d.toISOString();
    }
    case "id": {
      const s = String(v).toLowerCase();
      if (!/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/.test(s)) throw invalido("referência inválida.");
      return s;
    }
    case "arquivo": {
      const s = String(v);
      if (!s.startsWith("fabric://") || s.length > 500) throw invalido("referência de arquivo inválida.");
      return s;
    }
    default:
      return v;
  }
}
