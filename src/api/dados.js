// Camada de dados usada pelas telas: dados.listar / obter / salvar / excluir.
// Cada tabela é lida e gravada pela via configurada em rayfin/functions/src/entidades.ts
// ("funcao" ou "api"); a tela não precisa saber qual é. Detalhes em src/api/dados-nucleo.js.
import { criarDados } from "./dados-nucleo.js";
import { chamar, conexaoDados, ErroApi } from "./rayfin.js";

export const dados = criarDados({ conexao: conexaoDados, chamar, ErroApi });
