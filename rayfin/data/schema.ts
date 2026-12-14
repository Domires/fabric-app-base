// Índice das tabelas. O CLI cria uma tabela para cada classe @entity() exportada em rayfin/data/*.ts;
// este arquivo serve para os tipos (AppSchema) e para os testes (ferramentas/testar.mjs).
import { Categoria } from './Categoria.js';
import { Nota } from './Nota.js';
import { Produto } from './Produto.js';
import { Usuario } from './Usuario.js';

export type AppSchema = {
  Categoria: Categoria;
  Nota: Nota;
  Produto: Produto;
  Usuario: Usuario;
};

export const schema = [Categoria, Nota, Produto, Usuario];
