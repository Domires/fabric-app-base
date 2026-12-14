// TELAS DO APP: uma entrada por tela. A ordem do array é a ordem do menu.
// Tela de cadastro: "entidade" é o nome em rayfin/functions/src/entidades.ts e "campos" diz o que aparece
// no formulário e na lista. Ela usa o componente genérico CrudTela.
// Tela própria: { id, titulo, componente: MeuComponente } (recebe a prop "usuario").
//
// Quem vê a tela:
//   - tela de cadastro: quem pode LER a entidade (regra "ler" de entidades.ts). Os botões Novo/Editar/Excluir
//     só aparecem para quem pode GRAVAR. Não repita as regras aqui: elas vêm do backend.
//   - tela própria: todos, ou só os perfis de "perfis: [...]" (o admin sempre vê).
//   - "perfis" também pode restringir uma tela de cadastro além da regra da entidade.
//
// Tipos de campo:
//   texto, textoLongo, numero, inteiro, booleano, data, dataHora, selecao (com "opcoes"),
//   relacao (com "entidade" e "campoRotulo"), imagem, arquivo
//   opcoes: "perfis" -> as opções vêm da lista de perfis do backend (PERFIS em entidades.ts)
// naLista: true        -> aparece como coluna na lista
// padrao: valor        -> valor inicial do formulário num registro novo
// somenteLeitura: true -> só na lista, fora do formulário (ex.: created_date, updated_date, created_by)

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
    // tabela lida e gravada direto pela API de dados (veja Nota em entidades.ts e rayfin/data/Nota.ts)
    id: "notas",
    titulo: "Minhas notas",
    entidade: "Nota",
    campos: [
      { nome: "Titulo", rotulo: "Título", tipo: "texto", obrigatorio: true, naLista: true },
      { nome: "Texto", rotulo: "Texto", tipo: "textoLongo", naLista: true },
      { nome: "Fixada", rotulo: "Fixada", tipo: "booleano", padrao: false, naLista: true },
      { nome: "Lembrete", rotulo: "Lembrete", tipo: "dataHora", naLista: true },
      { nome: "updated_date", rotulo: "Alterada em", tipo: "dataHora", naLista: true, somenteLeitura: true },
    ],
  },
  {
    id: "usuarios",
    titulo: "Usuários",
    entidade: "Usuario",
    campos: [
      { nome: "Email", rotulo: "E-mail", tipo: "texto", obrigatorio: true, naLista: true },
      { nome: "Nome", rotulo: "Nome", tipo: "texto", naLista: true },
      { nome: "Perfil", rotulo: "Perfil", tipo: "selecao", opcoes: "perfis", obrigatorio: true, naLista: true },
      { nome: "Ativo", rotulo: "Ativo", tipo: "booleano", padrao: true, naLista: true },
      { nome: "updated_date", rotulo: "Alterado em", tipo: "dataHora", naLista: true, somenteLeitura: true },
    ],
  },
];

/** true se o usuário (resposta de chamar("contexto")) pode ver a tela. */
export function podeVer(tela, usuario) {
  if (!usuario?.perfil) return false;
  if (tela.perfis && !usuario.isAdmin && !tela.perfis.includes(usuario.perfil)) return false;
  if (tela.entidade) return !!usuario.acessos?.[tela.entidade]?.ler;
  return true;
}
