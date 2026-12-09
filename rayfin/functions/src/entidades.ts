// TABELAS LIBERADAS NO CRUD GENÉRICO
// Para uma tabela nova: crie a classe em rayfin/data, acrescente uma entrada aqui e uma tela em src/telas.js.
// Só os campos listados aqui podem ser gravados pelo navegador; os demais são ignorados.

export type TipoCampo =
  | "texto"     // @text({ max })
  | "numero"    // @decimal()
  | "inteiro"   // @int()
  | "booleano"  // @boolean()
  | "data"      // @text({ max: 10 }) no formato AAAA-MM-DD
  | "id"        // @uuid(): relação com outra tabela (ex.: categoria_id)
  | "arquivo";  // @text({ max: 500 }): referência fabric://arquivos/...

export interface Campo {
  tipo: TipoCampo;
  max?: number;            // tamanho máximo (texto); igual ao max da classe em rayfin/data
  obrigatorio?: boolean;
  padrao?: unknown;        // valor usado na criação quando o campo não vem
  valores?: string[];      // lista fixa de valores aceitos (texto)
  unico?: boolean;         // não deixa repetir (ex.: e-mail)
  minusculas?: boolean;    // grava em minúsculas (ex.: e-mail)
}

// quem pode: "todos" = qualquer usuário logado; "admin" = só administradores;
// "dono" (só para gravar) = qualquer logado cria, mas só quem criou (ou um admin) altera e exclui
export type Acesso = "todos" | "admin";

export interface Entidade {
  tabela: string;          // nome da tabela no banco (plural que o Rayfin dá à classe)
  ler: Acesso;
  gravar: Acesso | "dono";
  ordem?: string;          // campo da ordenação padrão
  busca?: string[];        // campos usados na caixa de busca
  campos: Record<string, Campo>;
}

export const ENTIDADES: Record<string, Entidade> = {
  Categoria: {
    tabela: "Categorias",
    ler: "todos",
    gravar: "admin",
    ordem: "Nome",
    busca: ["Nome", "Descricao"],
    campos: {
      Nome: { tipo: "texto", max: 200, obrigatorio: true, unico: true },
      Descricao: { tipo: "texto", max: 1000 },
      Ativo: { tipo: "booleano", padrao: true },
    },
  },

  Produto: {
    tabela: "Produtos",
    ler: "todos",
    gravar: "dono",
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

  Usuario: {
    tabela: "Usuarios",
    ler: "admin",
    gravar: "admin",
    ordem: "Email",
    busca: ["Email", "Nome"],
    campos: {
      Email: { tipo: "texto", max: 320, obrigatorio: true, unico: true, minusculas: true },
      Nome: { tipo: "texto", max: 200 },
      Perfil: { tipo: "texto", max: 20, obrigatorio: true, valores: ["admin", "usuario"], padrao: "usuario" },
      Ativo: { tipo: "booleano", padrao: true },
    },
  },
};
