// CONFIGURAÇÃO DO BACKEND: perfis do app e tabelas liberadas no CRUD genérico.
// Para uma tabela nova: crie a classe em rayfin/data, acrescente uma entrada em ENTIDADES e uma tela em src/telas.js.
// Só os campos listados aqui podem ser gravados pelo navegador; os demais são ignorados.

// ---------- perfis ----------

// Perfis do app. "admin" é obrigatório: ele pode tudo e é quem cadastra os usuários.
// Para mudar a lista, edite aqui e republique as funções. O banco não muda: o perfil fica numa coluna de texto.
export const PERFIS = ["admin", "operador", "leitor"] as const;
export type Perfil = (typeof PERFIS)[number];

// Perfil de quem tem acesso ao item no Fabric mas não está cadastrado na tela Usuários.
// null = app fechado: só entra quem um admin cadastrou (ou quem está no segredo ADMINS).
export const PERFIL_PADRAO: Perfil | null = "leitor";

// Quem pode: "todos" = qualquer perfil; ou a lista de perfis. O admin sempre pode, mesmo fora da lista.
export type Regra = "todos" | readonly Perfil[];

// ---------- campos ----------

export type TipoCampo =
  | "texto"     // @text({ max })
  | "numero"    // @decimal()
  | "inteiro"   // @int()
  | "booleano"  // @boolean()
  | "data"      // @date(): só a data (AAAA-MM-DD)
  | "dataHora"  // @date(): data e hora (ISO, em UTC)
  | "id"        // @uuid(): relação com outra tabela (ex.: categoria_id)
  | "arquivo";  // @text({ max: 500 }): referência fabric://arquivos/...

export interface Campo {
  tipo: TipoCampo;
  max?: number;            // tamanho máximo (texto); igual ao max da classe em rayfin/data
  obrigatorio?: boolean;
  padrao?: unknown;        // valor usado na criação quando o campo não vem
  valores?: readonly string[]; // lista fixa de valores aceitos (texto)
  unico?: boolean;         // não deixa repetir (ex.: e-mail)
  minusculas?: boolean;    // grava em minúsculas (ex.: e-mail)
}

// ---------- tabelas ----------

// Por onde a tela lê e grava cada tabela:
//   "funcao" = pelas funções deste projeto (crud.ts): perfis e todas as validações daqui valem.
//   "api"    = direto pela API de dados do Fabric, sem função. Quem protege é a regra da CLASSE
//              (@authenticated em rayfin/data), que vê o perfil pela claim "perfil" do token (dynamic claims):
//              - leitura "api" com ler: "todos": a classe usa @authenticated('read');
//              - leitura "api" com lista de perfis: a classe exige claims.perfil.eq(...) de cada perfil da lista
//                e do "admin". ATENÇÃO: o perfil do token só muda no próximo login (o token vale até 24 h);
//                pelas funções a troca de perfil vale na hora;
//              - gravação "api" só para tabela simples "cada um com o seu" (regra de dono na classe),
//                sem regra de negócio: as validações daqui viram só conferência na tela.
//              O teste "coerência" (npm test) confere que as classes batem com o que está aqui.
export type Via = "funcao" | "api";

export interface Entidade {
  tabela: string;          // nome da tabela no banco (plural que o Rayfin dá à classe)
  leitura?: Via;           // padrão "funcao"
  gravacao?: Via;          // padrão "funcao"
  campoDono?: string;      // gravação "api": coluna com o id de quem criou (a tela preenche; a classe confere)
  ler: Regra;              // quem lista e abre registros
  gravar: Regra;           // quem cria, altera e exclui
  dono?: boolean;          // true = alterar e excluir só quem criou o registro (ou um admin)
  ordem?: string;          // campo da ordenação padrão
  busca?: string[];        // campos usados na caixa de busca
  campos: Record<string, Campo>;
}

export const ENTIDADES: Record<string, Entidade> = {
  // lê pela API de dados (todos leem); grava pela função (só admin, nome único)
  Categoria: {
    tabela: "Categorias",
    leitura: "api",
    ler: "todos",
    gravar: ["admin"],
    ordem: "Nome",
    busca: ["Nome", "Descricao"],
    campos: {
      Nome: { tipo: "texto", max: 200, obrigatorio: true, unico: true },
      Descricao: { tipo: "texto", max: 1000 },
      Ativo: { tipo: "booleano", padrao: true },
    },
  },

  // lê pela API de dados só quem é admin ou operador (claim "perfil" na regra da classe Produto);
  // grava pela função (regras de negócio: lista fixa, dono, auditoria)
  Produto: {
    tabela: "Produtos",
    leitura: "api",
    ler: ["operador"],
    gravar: ["operador"],
    dono: true,
    ordem: "Nome",
    busca: ["Nome", "Descricao"],
    campos: {
      Nome: { tipo: "texto", max: 200, obrigatorio: true },
      Descricao: { tipo: "texto", max: 2000 },
      Preco: { tipo: "numero" },
      Estoque: { tipo: "inteiro" },
      DataValidade: { tipo: "data" },
      Situacao: { tipo: "texto", max: 20, valores: ["Rascunho", "Publicado", "Arquivado"], padrao: "Rascunho" },
      Ativo: { tipo: "booleano", padrao: true },
      categoria_id: { tipo: "id" },
      Foto: { tipo: "arquivo" },
      Anexo: { tipo: "arquivo" },
    },
  },

  // Usada para saber o perfil de cada pessoa. Não remova.
  // Lê e grava pela função: só admin lê, e a API de dados não sabe quem é admin.
  Usuario: {
    tabela: "Usuarios",
    ler: ["admin"],
    gravar: ["admin"],
    ordem: "Email",
    busca: ["Email", "Nome"],
    campos: {
      Email: { tipo: "texto", max: 320, obrigatorio: true, unico: true, minusculas: true },
      Nome: { tipo: "texto", max: 200 },
      Perfil: { tipo: "texto", max: 20, obrigatorio: true, valores: PERFIS },
      Ativo: { tipo: "booleano", padrao: true },
    },
  },

  // Tabela "cada um com o seu": lê e grava direto pela API de dados, sem função.
  // A regra de dono está na classe (rayfin/data/Nota.ts): cada pessoa só vê e mexe nas próprias.
  Nota: {
    tabela: "Notas",
    leitura: "api",
    gravacao: "api",
    campoDono: "dono_id",
    ler: "todos",
    gravar: "todos",
    ordem: "updated_date",
    busca: ["Titulo", "Texto"],
    campos: {
      Titulo: { tipo: "texto", max: 200, obrigatorio: true },
      Texto: { tipo: "texto", max: 4000 },
      Fixada: { tipo: "booleano", padrao: false },
      Lembrete: { tipo: "dataHora" },
    },
  },
};

/** Via efetiva de leitura e gravação de uma entidade. */
export function vias(e: Entidade): { leitura: Via; gravacao: Via } {
  return { leitura: e.leitura ?? "funcao", gravacao: e.gravacao ?? "funcao" };
}
