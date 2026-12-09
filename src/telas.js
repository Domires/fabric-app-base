// TELAS DO APP: uma entrada por tela de cadastro. Cada tela usa o componente genérico CrudTela.
// "entidade" é o nome em rayfin/functions/src/entidades.ts; "campos" diz o que aparece no formulário e na lista.
//
// Tipos de campo:
//   texto, textoLongo, numero, inteiro, booleano, data, selecao (com "opcoes"),
//   relacao (com "entidade" e "campoRotulo"), imagem, arquivo
// naLista: true  -> aparece como coluna na lista
// padrao: valor  -> valor inicial do formulário num registro novo

export const TELAS = [
  {
    id: "produtos",
    titulo: "Produtos",
    entidade: "Produto",
    campos: [
      { nome: "Foto", rotulo: "Foto", tipo: "imagem", naLista: true },
      { nome: "Nome", rotulo: "Nome", tipo: "texto", obrigatorio: true, naLista: true },
      { nome: "categoria_id", rotulo: "Categoria", tipo: "relacao", entidade: "Categoria", campoRotulo: "Nome", naLista: true },
      { nome: "Preco", rotulo: "Preço (R$)", tipo: "numero", naLista: true },
      { nome: "Estoque", rotulo: "Estoque", tipo: "inteiro", naLista: true },
      { nome: "Situacao", rotulo: "Situação", tipo: "selecao", opcoes: ["Rascunho", "Publicado", "Arquivado"], padrao: "Rascunho", naLista: true },
      { nome: "DataValidade", rotulo: "Validade", tipo: "data" },
      { nome: "Ativo", rotulo: "Ativo", tipo: "booleano", padrao: true, naLista: true },
      { nome: "Descricao", rotulo: "Descrição", tipo: "textoLongo" },
      { nome: "Anexo", rotulo: "Anexo", tipo: "arquivo" },
    ],
  },
  {
    id: "categorias",
    titulo: "Categorias",
    entidade: "Categoria",
    campos: [
      { nome: "Nome", rotulo: "Nome", tipo: "texto", obrigatorio: true, naLista: true },
      { nome: "Descricao", rotulo: "Descrição", tipo: "textoLongo", naLista: true },
      { nome: "Ativo", rotulo: "Ativo", tipo: "booleano", padrao: true, naLista: true },
    ],
  },
  {
    id: "usuarios",
    titulo: "Usuários",
    entidade: "Usuario",
    soAdmin: true,
    campos: [
      { nome: "Email", rotulo: "E-mail", tipo: "texto", obrigatorio: true, naLista: true },
      { nome: "Nome", rotulo: "Nome", tipo: "texto", naLista: true },
      { nome: "Perfil", rotulo: "Perfil", tipo: "selecao", opcoes: ["usuario", "admin"], obrigatorio: true, padrao: "usuario", naLista: true },
      { nome: "Ativo", rotulo: "Ativo", tipo: "booleano", padrao: true, naLista: true },
    ],
  },
];
