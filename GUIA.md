# Guia de fluxos: como fazer cada coisa do zero

Cada seção é uma **receita** com quatro partes:

1. o **fluxo** (desenho de quais arquivos participam e em que ordem);
2. o **código** de cada passo;
3. como **testar**;
4. os **erros comuns**.

Os exemplos usam os arquivos deste projeto base. O `README.md` é o resumo rápido; este guia é o passo a passo completo.

## Índice

0. [Mapa do projeto: quem fala com quem](#0-mapa-do-projeto-quem-fala-com-quem)
1. [Começar um projeto](#1-começar-um-projeto)
2. [Criar uma tabela nova (fluxo completo)](#2-criar-uma-tabela-nova-fluxo-completo)
3. [Mudar uma tabela que já existe](#3-mudar-uma-tabela-que-já-existe)
4. [Relacionar duas tabelas](#4-relacionar-duas-tabelas)
5. [Ler dados (listar, buscar, filtrar, paginar)](#5-ler-dados-listar-buscar-filtrar-paginar)
6. [Gravar dados (criar, alterar, excluir)](#6-gravar-dados-criar-alterar-excluir)
7. [Criar uma função própria no backend](#7-criar-uma-função-própria-no-backend)
8. [Criar uma tela própria no menu](#8-criar-uma-tela-própria-no-menu)
9. [Upload e exibição de arquivos](#9-upload-e-exibição-de-arquivos)
10. [Perfis e permissões](#10-perfis-e-permissões)
11. [Segredos (senhas, chaves, listas de e-mails)](#11-segredos-senhas-chaves-listas-de-e-mails)
12. [Login e usuário logado](#12-login-e-usuário-logado)
13. [Testar sem publicar](#13-testar-sem-publicar)
14. [Publicar e atualizar](#14-publicar-e-atualizar)
15. [Rodar as telas no seu computador](#15-rodar-as-telas-no-seu-computador)
16. [Erros comuns](#16-erros-comuns)
17. [Tabela de tipos (cola)](#17-tabela-de-tipos-cola)

---

## 0. Mapa do projeto: quem fala com quem

```
 NAVEGADOR (React, pasta src/)                         FABRIC (publicado pelo "npx rayfin up")
 ─────────────────────────────                         ───────────────────────────────────────

 App.jsx ── menu ── telas.js                            rayfin/functions/src/
    │                  │                                  function_app.ts  (registra as funções)
    │            CrudTela.jsx  (tela genérica)                 │
    │                  │                                       ▼
    └──────────► src/api/rayfin.js ──── chamar() ─────►  crud.ts  (permissão + validação)
                       │                                       │      ▲
                       │                                       │      └── entidades.ts (tabelas liberadas)
                       │                                       ▼
                       │                                  ctx.sql ───► BANCO SQL do app
                       │                                                (tabelas = rayfin/data/*.ts)
                       │
                       └──── arquivos.enviar() ───────────────────► STORAGE (pasta "arquivos")
                                                                     (pastas = rayfin/storage/*.ts)
```

Três regras para guardar:

- **O navegador nunca fala direto com o banco.** Ele chama uma **função** (`chamar("nomeDaFuncao", dados)`), e a função faz o SQL.
- **Os arquivos vão direto do navegador para o Storage.** No banco fica só a referência (`fabric://arquivos/...`).
- **A estrutura vem do código.** Tabelas, pastas e funções existem no Fabric porque estão nos arquivos `rayfin/...`, e o `npx rayfin up` cria ou atualiza tudo.

### Onde mexo para...?

| Quero... | Arquivos | Seção |
| --- | --- | --- |
| Uma tabela nova com tela de cadastro | `rayfin/data/X.ts`, `rayfin/data/schema.ts`, `entidades.ts`, `src/telas.js` | [2](#2-criar-uma-tabela-nova-fluxo-completo) |
| Uma coluna nova | Os mesmos 3: classe, `entidades.ts` e `telas.js` | [3](#3-mudar-uma-tabela-que-já-existe) |
| Mostrar dados numa tela minha | `src/components/MinhaTela.jsx` com `crud.listar` | [5](#5-ler-dados-listar-buscar-filtrar-paginar) |
| Uma regra de negócio, relatório ou SQL próprio | `function_app.ts` (+ `regras.ts`) e `chamar()` no navegador | [7](#7-criar-uma-função-própria-no-backend) |
| Uma página nova no menu | `src/components/X.jsx`, `src/telas.js`, `src/App.jsx` | [8](#8-criar-uma-tela-própria-no-menu) |
| Upload de foto ou anexo | Campo `arquivo` na classe, em `entidades.ts` e em `telas.js` | [9](#9-upload-e-exibição-de-arquivos) |
| Restringir quem vê ou grava | `entidades.ts` (`ler`, `gravar`) | [10](#10-perfis-e-permissões) |

---

## 1. Começar um projeto

### 1.1 Copiando a base (o jeito recomendado)

```
fabric-app-base ──robocopy──► meu-app ──► trocar id/name ──► npm install ──► npm test ──► npx rayfin up
```

No PowerShell, na Área de Trabalho:

```powershell
robocopy fabric-app-base meu-app /E /XD node_modules .temp dist /XF .env .deployments.json .env.local
cd meu-app
```

1. Em `rayfin/rayfin.yml`, troque `id: fabric-app-base` (sem espaços; vira o nome do item no workspace) e `name:`.
2. Em `package.json`, troque `"name"`. Em `src/App.jsx` e `index.html`, troque o título.
3. Rode:
   ```bash
   npm install          # instala também rayfin/functions (script postinstall)
   npm run verificar    # compila tabelas e funções
   npm test             # testa o CRUD sem publicar
   ```
4. Siga a [seção 14](#14-publicar-e-atualizar) para o primeiro deploy.

> **Nunca copie `rayfin/.deployments.json`.** Ele guarda qual item do Fabric é "este app". Se for junto, o deploy do projeto novo cai no item do projeto antigo.

### 1.2 Sem a base (para entender o que cada arquivo faz)

Faça nesta ordem. Os arquivos marcados com **(copie)** são infraestrutura: copie da base sem mudar.

```
1 projeto React       2 dependências         3 configuração Fabric     4 tabelas e storage
npm create vite  ──►  npm install ...  ──►  rayfin/rayfin.yml    ──►  rayfin/data/*.ts
                                            rayfin/tsconfig.json      rayfin/storage/*.ts
        ┌───────────────────────────────────────────────────────────────────┘
        ▼
5 backend                          6 ligação do site            7 telas            8 deploy
rayfin/functions/...          ──►  src/api/rayfin.js       ──►  App.jsx ...   ──►  npx rayfin up
```

```bash
# 1. projeto React
npm create vite@latest meu-app -- --template react
cd meu-app

# 2. dependências do site e do Fabric
npm install @microsoft/rayfin-client @microsoft/rayfin-auth @microsoft/rayfin-auth-provider-fabric @microsoft/rayfin-core @microsoft/rayfin-functions @microsoft/rayfin-storage
npm install --save-dev @microsoft/rayfin-cli typescript @types/node
```

3. **Configuração do Fabric**:
   - `rayfin/rayfin.yml` **(copie e troque `id`/`name`)**: liga login, banco, storage, funções e site.
   - `rayfin/tsconfig.json` **(copie)**: compila as classes das tabelas. Sem `"experimentalDecorators": false` o CLI não acha nenhuma tabela.
   - Em `vite.config.js`, ponha `server: { port: 5173 }` e `build: { outDir: "dist", target: "es2022" }`.
   - Em `package.json`, acrescente os scripts `rayfin`, `verificar`, `test` e `postinstall` **(copie da base)**.
4. **Tabelas e storage**:
   - crie as classes ([seção 2](#2-criar-uma-tabela-nova-fluxo-completo));
   - crie `rayfin/storage/Arquivos.ts` e `rayfin/storage/schema.ts` **(copie)**.
5. **Backend**:
   - crie `rayfin/functions/package.json`, `tsconfig.json`, `host.json` **(copie)** e rode `npm --prefix rayfin/functions install`;
   - copie `src/crud.ts` e `src/function_app.ts`;
   - escreva o seu `src/entidades.ts`.
6. **Ligação do site com o Fabric**: copie `src/api/rayfin.js` **(copie)**.
7. **Telas**: `src/main.jsx`, `src/App.jsx`, `src/telas.js`, `src/components/CrudTela.jsx`, `src/components/Arquivo.jsx`, `src/estilo.css`.
8. **Ferramentas de teste**: `ferramentas/testar.mjs` e `ferramentas/sql-emulado.mjs` **(copie)**. Depois faça o deploy ([seção 14](#14-publicar-e-atualizar)).

---

## 2. Criar uma tabela nova (fluxo completo)

Exemplo: uma tabela **Cliente** com tela de cadastro.

```
 ① rayfin/data/Cliente.ts         define a TABELA (colunas e tipos)          → o "rayfin up" cria dbo.Clientes
        │
 ② rayfin/data/schema.ts          registra a classe na lista do projeto
        │
 ③ rayfin/functions/src/entidades.ts   LIBERA a tabela no CRUD: quem lê, quem grava, regras de cada campo
        │
 ④ src/telas.js                   cria a TELA (campos do formulário e colunas da lista)
        │
 ⑤ npm test  →  npx rayfin up     testa e publica
        │
        ▼
 aparece "Clientes" no menu, com busca, lista, novo, editar e excluir
```

### ① A classe da tabela: `rayfin/data/Cliente.ts`

```typescript
import { entity, authenticated, uuid, text, int, decimal, boolean } from '@microsoft/rayfin-core';

@entity()                    // vira tabela. O nome no banco é o PLURAL: Cliente -> dbo.Clientes
@authenticated('read')       // leitura direta por quem está logado (as telas da base usam as funções)
export class Cliente {       // precisa de "export"
  @uuid() id!: string;                                   // chave: sempre "id" com @uuid()
  @text({ max: 200 }) Nome!: string;                     // obrigatório (sem optional)
  @text({ max: 320, optional: true }) Email?: string;    // todo @text precisa de max
  @text({ max: 20, optional: true }) Telefone?: string;
  @int({ optional: true }) Pontos?: number;
  @decimal({ precision: 12, scale: 2, optional: true }) Limite?: number;
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  // controle (preenchido pelo crud.ts) — obrigatório ter estas três em tabelas do CRUD genérico
  @text({ max: 40, optional: true }) created_date?: string;
  @text({ max: 40, optional: true }) updated_date?: string;
  @text({ max: 320, optional: true }) created_by?: string;
}
```

Regras:

- Um arquivo por tabela. A classe precisa de `@entity()` e de `export`.
- Nome de classe no **singular**. O Rayfin cria a tabela no **plural**:

  | Classe | Tabela |
  | --- | --- |
  | `Cliente` | `Clientes` |
  | `Pedido` | `Pedidos` |
  | `ItemPedido` | `ItemPedidos` |

  Rode `npm test`: a primeira linha mostra os nomes reais.
- Campo sem `optional: true` é `NOT NULL` no banco.

### ② Registrar em `rayfin/data/schema.ts`

```typescript
import { Categoria } from './Categoria.js';
import { Cliente } from './Cliente.js';      // ← novo (sempre com .js no final)
import { Produto } from './Produto.js';
import { Usuario } from './Usuario.js';

export type AppSchema = {
  Categoria: Categoria;
  Cliente: Cliente;                          // ← novo
  Produto: Produto;
  Usuario: Usuario;
};

export const schema = [Categoria, Cliente, Produto, Usuario];   // ← novo
```

### ③ Liberar no CRUD: `rayfin/functions/src/entidades.ts`

Acrescente dentro de `ENTIDADES`:

```typescript
  Cliente: {
    tabela: "Clientes",          // nome REAL no banco (plural)
    ler: "todos",                // "todos" | "admin"
    gravar: "todos",             // "todos" | "admin" | "dono"
    ordem: "Nome",               // ordenação padrão da lista
    busca: ["Nome", "Email"],    // campos da caixa de busca
    campos: {                    // SÓ estes campos podem ser gravados pelo navegador
      Nome: { tipo: "texto", max: 200, obrigatorio: true },
      Email: { tipo: "texto", max: 320, minusculas: true, unico: true },
      Telefone: { tipo: "texto", max: 20 },
      Pontos: { tipo: "inteiro", padrao: 0 },
      Limite: { tipo: "numero" },
      Ativo: { tipo: "booleano", padrao: true },
    },
  },
```

O `max` aqui deve ser igual ao da classe. Os campos `id`, `created_*` e `updated_date` **não** entram aqui: o `crud.ts` cuida deles.

### ④ A tela: `src/telas.js`

Acrescente em `TELAS` (a ordem do array é a ordem do menu):

```javascript
  {
    id: "clientes",              // identificador da tela
    titulo: "Clientes",          // texto do menu e do título
    entidade: "Cliente",         // a chave usada em entidades.ts
    campos: [
      { nome: "Nome", rotulo: "Nome", tipo: "texto", obrigatorio: true, naLista: true },
      { nome: "Email", rotulo: "E-mail", tipo: "texto", naLista: true },
      { nome: "Telefone", rotulo: "Telefone", tipo: "texto", naLista: true },
      { nome: "Pontos", rotulo: "Pontos", tipo: "inteiro", padrao: 0 },
      { nome: "Limite", rotulo: "Limite (R$)", tipo: "numero" },
      { nome: "Ativo", rotulo: "Ativo", tipo: "booleano", padrao: true, naLista: true },
    ],
  },
```

`naLista: true` faz o campo virar coluna da tabela. Sem isso, ele aparece só no formulário.

### ⑤ Testar e publicar

```bash
npm test          # a linha "Tabelas:" deve listar Clientes
npx rayfin up     # cria a tabela no banco e publica funções e site
```

Para ver no Fabric: abra o item do app no workspace e entre em **SQL Database**. A tabela `dbo.Clientes` estará lá.

**Erros comuns**:

- `No entity classes found`: faltou `export` ou `@entity()`, ou o `rayfin/tsconfig.json` está errado.
- "A tabela X não existe no banco": o `tabela:` em `entidades.ts` está diferente do nome real, ou faltou o `up`.
- "Tabela não liberada no CRUD": o `entidade:` da tela está diferente da chave em `entidades.ts`.

---

## 3. Mudar uma tabela que já existe

Exemplo: acrescentar **Cidade** em Cliente.

```
 rayfin/data/Cliente.ts  ──►  entidades.ts (campos)  ──►  telas.js (campos)  ──►  npm test  ──►  npx rayfin up
   (coluna no banco)          (pode gravar/validar)       (aparece na tela)
```

```typescript
// ① rayfin/data/Cliente.ts
@text({ max: 100, optional: true }) Cidade?: string;

// ② entidades.ts, dentro de Cliente.campos
Cidade: { tipo: "texto", max: 100 },
```

```javascript
// ③ telas.js, dentro dos campos da tela "clientes"
{ nome: "Cidade", rotulo: "Cidade", tipo: "texto", naLista: true },
```

Depois rode `npm test` e `npx rayfin up` (ou só `npx rayfin up db apply` se nada mais mudou).

O que é seguro mudar:

| Mudança | Resultado no `up` |
| --- | --- |
| Tabela nova, coluna **opcional** nova, aumentar `max` | Aplica sozinho, sem perder dados |
| Coluna **obrigatória** nova numa tabela com linhas | Pode falhar. Crie como `optional`, preencha os dados e depois tire o `optional` |
| Renomear ou remover coluna ou tabela | **Perde os dados.** O `up` recusa; só passa com `npx rayfin up db apply --force` |

> Para renomear sem perder dados: crie a coluna nova e publique. Copie os dados com uma função própria ([seção 7](#7-criar-uma-função-própria-no-backend)) rodando `UPDATE ... SET [Nova] = [Antiga]`. Só depois remova a antiga.

---

## 4. Relacionar duas tabelas

Exemplo: cada **Pedido** pertence a um **Cliente**.

```
 rayfin/data/Pedido.ts           @uuid({ optional: true }) cliente_id   (guarda o id do Cliente)
        │
 entidades.ts                    cliente_id: { tipo: "id" }             (valida que é um id)
        │
 telas.js                        tipo: "relacao", entidade: "Cliente", campoRotulo: "Nome"
        │                              (o formulário vira uma lista de clientes; a coluna mostra o Nome)
 crud.listar("Pedido", { filtros: { cliente_id } })                     (pedidos de um cliente)
```

```typescript
// rayfin/data/Pedido.ts
import { entity, authenticated, uuid, text, decimal } from '@microsoft/rayfin-core';

@entity()
@authenticated('read')
export class Pedido {
  @uuid() id!: string;
  @uuid({ optional: true }) cliente_id?: string;          // ← a relação
  @text({ max: 10 }) Data!: string;                        // AAAA-MM-DD
  @decimal({ precision: 12, scale: 2, optional: true }) Total?: number;
  @text({ max: 20, optional: true }) Situacao?: string;
  @text({ max: 40, optional: true }) created_date?: string;
  @text({ max: 40, optional: true }) updated_date?: string;
  @text({ max: 320, optional: true }) created_by?: string;
}
```

```typescript
// entidades.ts
  Pedido: {
    tabela: "Pedidos", ler: "todos", gravar: "dono", ordem: "Data",
    campos: {
      cliente_id: { tipo: "id", obrigatorio: true },
      Data: { tipo: "data", obrigatorio: true },
      Total: { tipo: "numero" },
      Situacao: { tipo: "texto", max: 20, valores: ["Aberto", "Pago", "Cancelado"], padrao: "Aberto" },
    },
  },
```

```javascript
// telas.js
  {
    id: "pedidos", titulo: "Pedidos", entidade: "Pedido",
    campos: [
      { nome: "cliente_id", rotulo: "Cliente", tipo: "relacao", entidade: "Cliente", campoRotulo: "Nome", obrigatorio: true, naLista: true },
      { nome: "Data", rotulo: "Data", tipo: "data", obrigatorio: true, naLista: true },
      { nome: "Total", rotulo: "Total (R$)", tipo: "numero", naLista: true },
      { nome: "Situacao", rotulo: "Situação", tipo: "selecao", opcoes: ["Aberto", "Pago", "Cancelado"], padrao: "Aberto", naLista: true },
    ],
  },
```

Lembre de registrar `Pedido` no `rayfin/data/schema.ts` (passo ② da seção 2).

Para listar os pedidos de um cliente:

```javascript
const { itens } = await crud.listar("Pedido", { filtros: { cliente_id: cliente.id }, ordem: "Data", desc: true });
```

Para trazer dados das duas tabelas juntas (JOIN), crie uma função própria ([seção 7](#7-criar-uma-função-própria-no-backend)).

> O banco **não** cria chave estrangeira: apagar um Cliente não apaga nem bloqueia os Pedidos dele. Se precisar bloquear, faça a checagem numa função própria antes de excluir.

---

## 5. Ler dados (listar, buscar, filtrar, paginar)

```
 Sua tela (React)                      src/api/rayfin.js              backend                       banco
 ────────────────                      ─────────────────              ───────                       ─────
 crud.listar("Cliente", opções) ──►  chamar("crudListar", {...}) ──► crud.listar() ──► permissão ──► SELECT ... OFFSET/FETCH
        ▲                                                                                               │
        └──────────────── { itens, pagina, tamanho, temMais } ◄─────────────────────────────────────────┘
```

### 5.1 Pela tela genérica

Se a tabela tem entrada em `telas.js`, a lista, a busca e as páginas já funcionam ([seção 2](#2-criar-uma-tabela-nova-fluxo-completo)). Não há código a escrever.

### 5.2 Numa tela sua

Arquivo `src/components/ClientesAtivos.jsx`:

```jsx
import { useEffect, useState } from "react";
import { crud } from "../api/rayfin";

export default function ClientesAtivos() {
  const [clientes, setClientes] = useState([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    crud
      .listar("Cliente", { filtros: { Ativo: true }, ordem: "Nome", tamanho: 100 })
      .then((r) => setClientes(r.itens))
      .catch((e) => setErro(e.message))
      .finally(() => setCarregando(false));
  }, []);

  if (carregando) return <p>Carregando...</p>;
  if (erro) return <p className="erro">{erro}</p>;
  return (
    <ul>
      {clientes.map((c) => (
        <li key={c.id}>{c.Nome} — {c.Email}</li>
      ))}
    </ul>
  );
}
```

Para colocar essa tela no menu, veja a [seção 8](#8-criar-uma-tela-própria-no-menu).

### 5.3 Todas as opções de `crud.listar`

```javascript
const r = await crud.listar("Cliente", {
  busca: "maria",                           // LIKE %maria% nos campos "busca" de entidades.ts
  filtros: { Ativo: true, Cidade: "Recife" },  // igualdade (E entre eles); null = "está vazio"
  ordem: "Nome",                            // um campo de entidades.ts, ou created_date/updated_date
  desc: false,                              // true = decrescente
  pagina: 0,                                // começa em 0
  tamanho: 50,                              // 1 a 500 (padrão 50)
});
// r = { itens: [...], pagina: 0, tamanho: 50, temMais: true }

const um = await crud.obter("Cliente", id);   // um registro (erro 404 se não existir)
```

O que **não** dá para fazer com `crud.listar`:

- maior, menor ou "entre" (ex.: `Total > 100`);
- OU entre filtros;
- JOIN;
- soma ou contagem.

Para isso, crie uma função própria com SQL ([seção 7](#7-criar-uma-função-própria-no-backend)).

### 5.4 Trazer tudo (mais de 500)

```javascript
async function listarTudo(entidade, opcoes = {}) {
  const todos = [];
  for (let pagina = 0; ; pagina++) {
    const r = await crud.listar(entidade, { ...opcoes, pagina, tamanho: 500 });
    todos.push(...r.itens);
    if (!r.temMais) return todos;
  }
}
```

---

## 6. Gravar dados (criar, alterar, excluir)

```
 crud.salvar("Cliente", { Nome })          ──► crudSalvar ──► crud.salvar(): sem id = INSERT
 crud.salvar("Cliente", { id, Telefone })  ──► crudSalvar ──► crud.salvar(): com id = UPDATE só do que veio
 crud.excluir("Cliente", id)               ──► crudExcluir ──► crud.excluir(): DELETE
                                                   │
                     em todos: permissão (entidades.ts) → validação dos campos → SQL com parâmetros
```

O que o `crud.salvar` faz sozinho:

- preenche `id`, `created_date`, `updated_date` e `created_by` (o e-mail de quem gravou);
- aplica o `padrao` dos campos que não vieram, só na criação;
- valida tipo, `max`, `obrigatorio`, `valores` e `unico` (devolve 409 se repetir);
- converte "2,50" em 2.5 e e-mail para minúsculas;
- ignora campos que não estão em `entidades.ts`;
- devolve o registro como ficou no banco.

### 6.1 Formulário próprio (criar)

```jsx
import { useState } from "react";
import { crud } from "../api/rayfin";

export default function NovoCliente({ aoSalvar }) {
  const [nome, setNome] = useState("");
  const [email, setEmail] = useState("");
  const [erro, setErro] = useState("");
  const [salvando, setSalvando] = useState(false);

  async function salvar(ev) {
    ev.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      const cliente = await crud.salvar("Cliente", { Nome: nome, Email: email });
      setNome("");
      setEmail("");
      aoSalvar?.(cliente);              // cliente já vem com id e datas
    } catch (e) {
      setErro(e.message);               // ex.: "Preencha o campo Nome." / "Já existe um registro com Email = ..."
    } finally {
      setSalvando(false);
    }
  }

  return (
    <form onSubmit={salvar}>
      <input placeholder="Nome" value={nome} onChange={(e) => setNome(e.target.value)} />
      <input placeholder="E-mail" value={email} onChange={(e) => setEmail(e.target.value)} />
      <button className="primario" disabled={salvando}>{salvando ? "Salvando..." : "Salvar"}</button>
      {erro && <p className="erro">{erro}</p>}
    </form>
  );
}
```

### 6.2 Alterar e excluir

```javascript
// altera SÓ os campos enviados; os outros ficam como estão
await crud.salvar("Cliente", { id: cliente.id, Telefone: "81 99999-0000" });

// apagar o valor de um campo: mande null
await crud.salvar("Cliente", { id: cliente.id, Telefone: null });

// excluir
if (confirm("Excluir?")) await crud.excluir("Cliente", cliente.id);
```

### 6.3 Tratar erros

Todo erro chega como exceção com `e.message` (texto pronto para mostrar) e `e.status`:

| `e.status` | Quando |
| --- | --- |
| 400 | Dado inválido: campo obrigatório vazio, texto grande demais, data errada, tabela não liberada |
| 401 | Não foi possível identificar o usuário (sessão expirada) |
| 403 | Sem permissão (regra `ler`/`gravar` de `entidades.ts`) |
| 404 | Registro não encontrado |
| 409 | Valor repetido em campo `unico` (ou erro que você lançar com 409) |
| 500 | Erro inesperado (detalhe no log das funções no Fabric) |

---

## 7. Criar uma função própria no backend

Use quando o CRUD genérico não basta: relatórios, JOIN, somas, regras com várias tabelas ou atualizações em lote.

```
 ① rayfin/functions/src/regras.ts     a LÓGICA (SQL + regras), testável sem Fabric
        │
 ② rayfin/functions/src/function_app.ts   REGISTRA a função: udf.func("nome", ...)
        │
 ③ ferramentas/testar.mjs (opcional)   testa a lógica no SQL emulado
        │
 ④ npx rayfin up                       publica (função NOVA exige o "up" completo)
        │
 ⑤ navegador: await chamar("nome", { ...dados })   ← em qualquer tela
```

### ① A lógica: `rayfin/functions/src/regras.ts` (arquivo novo)

```typescript
// Regras próprias do app (o que não é CRUD genérico). Cada função recebe o Contexto (usuário + banco).
import * as crud from "./crud.js";

/** Relatório: quantidade de produtos e soma do estoque por categoria. */
export async function relatorioPorCategoria(c: crud.Contexto) {
  const r = await c.sql.query(
    `SELECT c.[Nome] AS Categoria, COUNT(p.[id]) AS Quantidade, SUM(p.[Estoque]) AS Estoque
       FROM [dbo].[Categorias] c
       LEFT JOIN [dbo].[Produtos] p ON p.[categoria_id] = c.[id]
      GROUP BY c.[Nome]
      ORDER BY c.[Nome]`,
  );
  // r = { columns: [{ name }], rows: [[...], [...]] }  → converte em objetos
  return r.rows.map((linha) => Object.fromEntries(r.columns.map((col, i) => [col.name, linha[i]])));
}

/** Regra com gravação: baixa o estoque sem deixar ficar negativo. */
export async function baixarEstoque(c: crud.Contexto, id: unknown, quantidade: unknown) {
  const qtd = Number(quantidade);
  if (!Number.isInteger(qtd) || qtd <= 0) throw new crud.ErroApp(400, "Quantidade inválida.");
  const produto = await crud.obter(c, "Produto", id);          // valida o id, a permissão de leitura e se existe
  const r = await c.sql.execute(
    `UPDATE [dbo].[Produtos]
        SET [Estoque] = [Estoque] - @qtd, [updated_date] = @agora
      WHERE [id] = @id AND [Estoque] >= @qtd`,                  // a condição evita estoque negativo
    { id: produto.id, qtd, agora: new Date().toISOString() },
  );
  if (!r.rowsAffected) throw new crud.ErroApp(409, "Estoque insuficiente.");
  return crud.obter(c, "Produto", produto.id);                  // devolve o produto atualizado
}
```

Regras do SQL:

- **Valores sempre como `@parametro`**, nunca colados na string. Evita SQL injection.
- Tabelas como `[dbo].[NomePlural]`, colunas como `[Nome]`.
- `c.sql.query(sql, params)` devolve `{ columns, rows }`; `c.sql.execute(sql, params)` devolve `{ rowsAffected }`.
- Para checar perfil: `if (!(await crud.ehAdmin(c))) throw new crud.ErroApp(403, "Só administradores.");`.
- Para lançar erro com mensagem para a tela: `throw new crud.ErroApp(status, "mensagem")`.
- O e-mail de quem chamou está em `c.email`.

### ② Registrar: `rayfin/functions/src/function_app.ts`

No topo, junto do outro import:

```typescript
import * as regras from "./regras.js";
```

No fim do arquivo:

```typescript
// sem dados -> [{ Categoria, Quantidade, Estoque }]
udf.func(
  "relatorioPorCategoria",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => regras.relatorioPorCategoria(contexto(ctx))),
  [],
);

// dados: { id, quantidade } -> produto atualizado
udf.func(
  "baixarEstoque",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const { id, quantidade } = crud.lerJson(dados);
      return regras.baixarEstoque(contexto(ctx), id, quantidade);
    }),
  [],
);
```

O molde é sempre o mesmo:

- `crud.executar(...)` transforma o resultado em `{ ok, data }` e os erros em `{ ok: false, status, message }`;
- `crud.lerJson(dados)` lê o que o navegador mandou;
- `contexto(ctx)` dá o usuário e o banco.

Nome da função:

- camelCase e único;
- **nunca comece com `admin`**: no Fabric, essas funções dão `WorkloadException/NotFound`.

### ③ Testar sem publicar (opcional, recomendado)

Em `ferramentas/testar.mjs`:

1. Acrescente o `regras.ts` na compilação. Na linha do `crud.ts`, logo depois de `path.join(raiz, "rayfin/functions/src/crud.ts"),`, ponha:
   ```javascript
   path.join(raiz, "rayfin/functions/src/regras.ts"),
   ```
2. Importe, logo abaixo da linha `const crud = await import(...)`:
   ```javascript
   const regras = await import(pathToFileURL(path.join(saida, "regras.js")).href);
   ```
3. Antes do `console.log` final, acrescente:
   ```javascript
   await teste("baixar estoque não deixa ficar negativo", async () => {
     const p = await crud.salvar(ana(), "Produto", { Nome: "Clipe", Estoque: 5 });
     assert.equal((await regras.baixarEstoque(ana(), p.id, 3)).Estoque, 2);
     await erro(regras.baixarEstoque(ana(), p.id, 3), 409);
     await erro(regras.baixarEstoque(ana(), p.id, 0), 400);
   });
   ```

Rode `npm test`. Também rode `npm run verificar`, que confere os tipos de `function_app.ts`.

> O SQL emulado do teste é SQLite: entende `SELECT`, `JOIN`, `GROUP BY`, `UPDATE` e `OFFSET/FETCH`. Coisas só do SQL Server (`TOP`, `GETDATE()`, `ISNULL`, `MERGE`) passam no Fabric, mas falham no teste. Nesse caso, teste direto publicado.

### ④ Publicar

```bash
npx rayfin up        # função NOVA precisa do up completo
# depois, se só mudar o código de funções que já existem:
npx rayfin up functions deploy
```

### ⑤ Chamar no navegador

```javascript
import { chamar } from "../api/rayfin";

const linhas = await chamar("relatorioPorCategoria");                        // sem dados
const produto = await chamar("baixarEstoque", { id: p.id, quantidade: 2 });  // com dados
```

O que a função `return` chega aqui. Se ela lançar `ErroApp`, a chamada lança um erro com `e.message` e `e.status`.

---

## 8. Criar uma tela própria no menu

O menu é montado a partir de `src/telas.js`. Por padrão, toda tela usa a `CrudTela`. Para uma tela sua (relatório, painel, formulário especial):

```
 ① src/components/Relatorio.jsx    a tela (React), usa crud.* ou chamar()
        │
 ② src/telas.js                    entrada { id, titulo, componente: Relatorio }
        │
 ③ src/App.jsx                     (uma vez só) mostrar "componente" quando existir
        │
 ④ npx rayfin up staticapp deploy  (ou "npm run dev" para ver local)
```

### ① A tela: `src/components/Relatorio.jsx`

```jsx
import { useEffect, useState } from "react";
import { chamar } from "../api/rayfin";

export default function Relatorio() {
  const [linhas, setLinhas] = useState([]);
  const [erro, setErro] = useState("");

  useEffect(() => {
    chamar("relatorioPorCategoria").then(setLinhas).catch((e) => setErro(e.message));
  }, []);

  return (
    <section>
      <h2>Produtos por categoria</h2>
      {erro && <p className="erro">{erro}</p>}
      <table>
        <thead>
          <tr><th>Categoria</th><th>Produtos</th><th>Estoque</th></tr>
        </thead>
        <tbody>
          {linhas.map((l) => (
            <tr key={l.Categoria}>
              <td>{l.Categoria}</td><td>{l.Quantidade}</td><td>{l.Estoque ?? 0}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  );
}
```

### ② `src/telas.js`

```javascript
import Relatorio from "./components/Relatorio";   // no topo do arquivo

export const TELAS = [
  // ... telas de cadastro ...
  { id: "relatorio", titulo: "Relatório", componente: Relatorio },
  // só para administradores: { id: "...", titulo: "...", componente: X, soAdmin: true },
];
```

### ③ `src/App.jsx` (só na primeira vez)

Troque a linha:

```jsx
        <CrudTela key={tela.id} tela={tela} />
```

por:

```jsx
        {tela.componente ? <tela.componente key={tela.id} usuario={usuario} /> : <CrudTela key={tela.id} tela={tela} />}
```

Assim toda tela com `componente` usa o seu componente, e as demais continuam genéricas. A tela recebe `usuario` (`{ email, isAdmin }`) se precisar.

---

## 9. Upload e exibição de arquivos

```
 ENVIAR
 <input type="file"> ──► arquivos.enviar(file) ──► Storage: pasta "arquivos"/2026-12/<uuid>__foto.png
                                │
                                └── devolve "fabric://arquivos/2026-12/<uuid>__foto.png"
                                                │
                     crud.salvar("Produto", { id, Foto: ref }) ──► banco guarda SÓ o texto da referência

 MOSTRAR
 registro.Foto ("fabric://...") ──► arquivos.url(ref) ──► baixa do Storage ──► "blob:..." ──► <img src> / link
                                    (componentes prontos: <Imagem valor={ref}/> e <LinkArquivo valor={ref}/>)
```

### 9.1 Campo de foto ou anexo numa tabela (sem escrever código de upload)

São três linhas, uma em cada arquivo do fluxo:

```typescript
// rayfin/data/Cliente.ts — a coluna guarda a referência (texto até 500)
@text({ max: 500, optional: true }) Foto?: string;

// entidades.ts — o tipo "arquivo" só aceita referências fabric://
Foto: { tipo: "arquivo" },
```

```javascript
// telas.js — "imagem" mostra miniatura e aceita só imagens; "arquivo" mostra link e aceita qualquer coisa
{ nome: "Foto", rotulo: "Foto", tipo: "imagem", naLista: true },
```

Publique com `npx rayfin up`. O formulário genérico já envia, mostra e remove.

### 9.2 Upload numa tela sua

```jsx
import { useState } from "react";
import { arquivos, crud } from "../api/rayfin";
import { Imagem, LinkArquivo } from "./Arquivo";

export default function TrocarFoto({ cliente }) {
  const [ref, setRef] = useState(cliente.Foto);
  const [erro, setErro] = useState("");

  async function escolher(ev) {
    const arquivo = ev.target.files?.[0];
    if (!arquivo) return;
    try {
      const nova = await arquivos.enviar(arquivo);                 // 1. manda para o Storage
      await crud.salvar("Cliente", { id: cliente.id, Foto: nova }); // 2. grava a referência
      setRef(nova);
    } catch (e) {
      setErro(e.message);
    }
  }

  return (
    <div>
      <Imagem valor={ref} tamanho={96} />      {/* mostra a imagem */}
      <LinkArquivo valor={ref} />              {/* link para baixar com o nome original */}
      <input type="file" accept="image/*" onChange={escolher} />
      {erro && <p className="erro">{erro}</p>}
    </div>
  );
}
```

Para usar o endereço direto, por exemplo num `<a href>` ou `<iframe>`: `const url = await arquivos.url(ref);`.

### 9.3 Uma pasta nova no Storage

Quase sempre a pasta `arquivos` basta. Só crie outra pasta se ela precisar de **outra permissão** ou de **outro limite de tamanho**.

```
 rayfin/storage/Documentos.ts ──► rayfin/storage/schema.ts ──► npx rayfin up ──► client.storage.documentos.*
```

```typescript
// rayfin/storage/Documentos.ts
import { blob, mb, role, StorageObject } from '@microsoft/rayfin-core';

@blob({ name: 'documentos', maxSize: mb(100), onConflict: 'error' })   // name: nunca mude depois de publicado
@role('authenticated', ['create', 'read'])
export class Documentos extends StorageObject {}
```

```typescript
// rayfin/storage/schema.ts — o Storage SÓ cria as pastas desta lista
import { Arquivos } from './Arquivos.js';
import { Documentos } from './Documentos.js';

export type AppStorageSchema = { arquivos: Arquivos; documentos: Documentos };
export const schema = [Arquivos, Documentos];
```

No `src/api/rayfin.js`, a pasta fica em `client.storage.documentos`, com os mesmos `upload(caminho, arquivo, { contentType })` e `download(caminho)` da pasta `arquivos`. Para isso:

- copie o bloco `arquivos`;
- troque `arquivos` por `documentos` no `PREFIXO` e nas chamadas `client.storage....`;
- exporte o bloco como `documentos`.

> **Nunca apague uma classe de `rayfin/storage`.** O próximo `up` apaga a pasta e **todos os arquivos dela**.

Outros cuidados:

- Excluir um registro **não** apaga o arquivo do Storage.
- O limite é de 25 MB por arquivo na pasta `arquivos`. Ele está em `maxSize` na classe e também em `arquivos.enviar`.

---

## 10. Perfis e permissões

```
 Quem é admin?   segredo ADMINS (e-mails)  OU  tabela Usuarios com Perfil = "admin" e Ativo
                          │
 crud.ts ── ehAdmin(c) ───┤
                          ▼
 entidades.ts:  ler:   "todos" | "admin"
                gravar: "todos" | "admin" | "dono" (cria qualquer um; altera/exclui quem criou ou admin)
                          │
 navegador:     chamar("contexto") → { email, isAdmin }   → esconder telas/botões (soAdmin: true)
```

### Exemplos

```typescript
// entidades.ts
Cliente: { tabela: "Clientes", ler: "todos", gravar: "admin", ... }   // todos veem, só admin mexe
Salario: { tabela: "Salarios", ler: "admin", gravar: "admin", ... }   // só admin vê e mexe
Pedido:  { tabela: "Pedidos",  ler: "todos", gravar: "dono", ... }    // cada um mexe no que criou
```

Numa função própria:

```typescript
if (!(await crud.ehAdmin(c))) throw new crud.ErroApp(403, "Só administradores.");
```

No navegador, para esconder uma tela inteira, use `soAdmin: true` em `telas.js`. Para esconder um botão:

```jsx
{usuario?.isAdmin && <button onClick={...}>Aprovar</button>}
```

> **Esconder na tela não protege.** Quem protege é o backend: `entidades.ts` e as checagens nas funções. Toda regra de acesso precisa estar lá. A tela só esconde o que a pessoa não pode usar.

### Tornar alguém administrador

- **Primeiros administradores**:
  ```bash
  npx rayfin secret set ADMINS    # digite: ana@empresa.com;joao@empresa.com
  npx rayfin up
  ```
- **Depois**: um admin abre a tela **Usuários** e cadastra o e-mail com perfil `admin`. Não precisa publicar de novo.

### Quem pode abrir o app

Isso é controlado pelo **Fabric**, não pelo código. No portal, abra o item do app → **Compartilhar** → permissão **Executar e interagir**. Membros do workspace já têm acesso.

### E o `@authenticated(...)` das classes?

Ele controla a leitura **direta** da tabela pela API de dados do Fabric (GraphQL). A base não usa essa API: tudo passa pelas funções, que acessam o banco com a identidade do app. Por isso as regras de verdade ficam em `entidades.ts`. Deixe `@authenticated('read')` nas classes novas.

---

## 11. Segredos (senhas, chaves, listas de e-mails)

```
 npx rayfin secret set NOME  ──►  npx rayfin up  ──►  função: ctx.getSecret("NOME")
```

```bash
npx rayfin secret set CHAVE_API_CORREIOS    # o CLI pede o valor (não fica no código nem no git)
npx rayfin up                               # as funções só enxergam o segredo depois do up
```

Na função, use o mesmo molde do `ADMINS` em `function_app.ts`:

```typescript
let chave = "";
try {
  // eslint-disable-next-line @typescript-eslint/no-deprecated
  chave = ctx.getSecret("CHAVE_API_CORREIOS") || "";
} catch {
  chave = "";
}
if (!chave) throw new crud.ErroApp(500, "Segredo CHAVE_API_CORREIOS não configurado.");
```

> **Nunca leve um segredo para o navegador** (nem em `src/`, nem num `return` de função). Use-o só dentro da função.

---

## 12. Login e usuário logado

```
 App.jsx abre
    │
 estaLogado()? ──não──► botão "Entrar com o Fabric" ──clique──► entrar() ──► aba de login Microsoft
    │ sim                                                                     │
    ▼                                                                         ▼
 chamar("contexto") ──► { email, isAdmin } ──► monta o menu ◄──────── volta logado
```

- **Aberto pelo portal do Fabric**: entra sozinho (`initEmbeddedAuth`, em `rayfin.js`).
- **Aberto pela App URL ou pelo localhost**: precisa do clique no botão, porque o navegador bloqueia a aba de login fora de um clique. A URL tem que estar em `allowedRedirectUris` no `rayfin.yml`.
- **Sair**: `sair()`.
- **Saber quem está logado**:
  - numa tela: `const eu = await chamar("contexto")`, que devolve `{ email, isAdmin }`;
  - numa função: `c.email`.

---

## 13. Testar sem publicar

| Comando | O que confere |
| --- | --- |
| `npm run verificar` | Erros de tipo nas tabelas (`rayfin/`) e nas funções (`rayfin/functions/`) |
| `npm test` | Acha as tabelas como o `rayfin up` acharia, cria um banco SQLite em memória com elas e roda as regras do `crud.ts` (e do `regras.ts`, se você incluiu) |
| `npm run build` | Se o site compila |
| `npx rayfin up --dry-run` | Valida tudo com o Fabric sem publicar |

Para acrescentar um teste em `ferramentas/testar.mjs`, use o molde:

```javascript
await teste("descrição do que deve acontecer", async () => {
  const novo = await crud.salvar(ana(), "Cliente", { Nome: "Teste" });  // ana() = usuário comum; admin() = administrador
  assert.equal(novo.Ativo, true);                                       // confere um valor
  await erro(crud.salvar(ana(), "Cliente", {}), 400);                   // confere que dá erro 400
});
```

O que **não** dá para testar sem publicar: login, Storage e a chamada real das funções. Teste esses publicados, com `npm run dev` ou pela App URL.

---

## 14. Publicar e atualizar

### Primeiro deploy

```
npx rayfin login ──► up --dry-run ──► up --workspace ──► secret set ADMINS ──► up ──► App URL no rayfin.yml ──► up
```

```bash
npx rayfin login
npx rayfin up --dry-run --workspace "Nome do Workspace"
npx rayfin up --workspace "Nome do Workspace"     # cria o item: banco, Storage, funções e site
npx rayfin secret set ADMINS
npx rayfin up
```

1. No fim do `up`, copie a **App URL** para `allowedRedirectUris` no `rayfin/rayfin.yml` e rode `npx rayfin up` de novo.
2. Dê acesso às pessoas pelo portal: item do app → **Compartilhar** → **Executar e interagir**.

### Atualizações

| Mudou... | Comando |
| --- | --- |
| Só telas (`src/`) | `npx rayfin up staticapp deploy` |
| Só o código de funções que já existem | `npx rayfin up functions deploy` |
| Só tabelas (`rayfin/data`) | `npx rayfin up db apply` |
| Função **nova**, `rayfin.yml`, segredo, Storage ou mais de uma parte | `npx rayfin up` |

Na dúvida, rode `npx rayfin up`: ele publica tudo.

Antes de publicar: `npm test` e `npx rayfin up --dry-run`.

---

## 15. Rodar as telas no seu computador

```
 npx rayfin up (gera .env.local) ──► npm run dev ──► http://localhost:5173 ──► usa banco, funções e Storage PUBLICADOS
```

```bash
npm run dev
```

- O site roda local, mas os dados são os do Fabric. Mexer local mexe nos dados reais do app.
- Mudou função ou tabela? Rode `npx rayfin up` antes: o local chama o que está publicado.
- `http://localhost:5173` precisa estar em `allowedRedirectUris` (já vem no `rayfin.yml`).

---

## 16. Erros comuns

| Erro | Causa e solução |
| --- | --- |
| `No entity classes found` | Faltou `export` ou `@entity()` na classe, ou `rayfin/tsconfig.json` sem `"experimentalDecorators": false`. Rode `npm test` para ver as tabelas encontradas |
| `Static hosting requires Rayfin CLI version '1.35.1' or later` | O CLI que rodou o `up` é antigo. Rode `npm install --save-dev @microsoft/rayfin-cli@latest`, confira com `npx rayfin --version`, e remova um CLI global antigo com `npm uninstall -g @microsoft/rayfin-cli` |
| `npx` falha na pasta | O caminho tem `&`. Use `npm run rayfin -- <comando>` |
| Deploy falha gerando o GraphQL | Algum `@text()` está sem `max` |
| "A tabela X não existe no banco" | `tabela:` errado em `entidades.ts` (veja os nomes no `npm test`), ou faltou o `up` |
| "Tabela não liberada no CRUD: X" | `entidade:` em `telas.js` ou em `crud.*("X")` diferente da chave em `entidades.ts` |
| "Função desconhecida: X" | Nome errado em `chamar("X")`, ou a função nova não foi publicada com `npx rayfin up` |
| Função dá `WorkloadException/NotFound` | O nome começa com `admin`. Renomeie |
| Campo novo não grava (fica vazio) | O campo não está em `entidades.ts` (o CRUD ignora campos desconhecidos) |
| Campo novo não aparece na tela | O campo não está em `telas.js` (ou falta `naLista: true` para virar coluna) |
| `up` recusa por perda de dados | Você removeu ou renomeou coluna ou tabela. Veja a [seção 3](#3-mudar-uma-tabela-que-já-existe) |
| Login fora do portal não volta | A URL não está em `allowedRedirectUris` |
| Usuário não abre o app | Falta a permissão **Executar e interagir** no item |
| Ninguém é administrador | Rode `npx rayfin secret set ADMINS` e depois `npx rayfin up` |

---

## 17. Tabela de tipos (cola)

O mesmo campo aparece em três lugares. Use a linha do tipo que você quer:

| Quero guardar | `rayfin/data/X.ts` (banco) | `entidades.ts` (backend) | `telas.js` (tela) |
| --- | --- | --- | --- |
| Texto curto | `@text({ max: 200, optional: true }) Nome?: string;` | `{ tipo: "texto", max: 200 }` | `tipo: "texto"` |
| Texto longo | `@text({ max: 4000, optional: true }) Obs?: string;` | `{ tipo: "texto", max: 4000 }` | `tipo: "textoLongo"` |
| Lista fixa | `@text({ max: 20, optional: true }) Situacao?: string;` | `{ tipo: "texto", max: 20, valores: ["A", "B"] }` | `tipo: "selecao", opcoes: ["A", "B"]` |
| E-mail | `@text({ max: 320, optional: true }) Email?: string;` | `{ tipo: "texto", max: 320, minusculas: true }` | `tipo: "texto"` |
| Número decimal | `@decimal({ precision: 12, scale: 2, optional: true }) Preco?: number;` | `{ tipo: "numero" }` | `tipo: "numero"` |
| Número inteiro | `@int({ optional: true }) Qtd?: number;` | `{ tipo: "inteiro" }` | `tipo: "inteiro"` |
| Sim/Não | `@boolean({ optional: true, default: true }) Ativo?: boolean;` | `{ tipo: "booleano", padrao: true }` | `tipo: "booleano", padrao: true` |
| Data | `@text({ max: 10, optional: true }) Data?: string;` (AAAA-MM-DD) | `{ tipo: "data" }` | `tipo: "data"` |
| Relação | `@uuid({ optional: true }) cliente_id?: string;` | `{ tipo: "id" }` | `tipo: "relacao", entidade: "Cliente", campoRotulo: "Nome"` |
| Imagem | `@text({ max: 500, optional: true }) Foto?: string;` | `{ tipo: "arquivo" }` | `tipo: "imagem"` |
| Arquivo | `@text({ max: 500, optional: true }) Anexo?: string;` | `{ tipo: "arquivo" }` | `tipo: "arquivo"` |

Opções extras:

| Em `entidades.ts` | Efeito |
| --- | --- |
| `obrigatorio: true` | O backend exige o campo |
| `padrao: x` | Valor usado na criação quando o campo não vem |
| `unico: true` | Não deixa repetir; devolve 409 |
| `minusculas: true` | Grava em minúsculas |

| Em `telas.js` | Efeito |
| --- | --- |
| `obrigatorio: true` | Mostra o `*` no rótulo |
| `naLista: true` | O campo vira coluna da lista |
| `padrao: x` | Valor inicial do formulário num registro novo |

Para um campo **obrigatório no banco**, tire `optional: true` da classe e o `?` do nome (ex.: `Nome!: string`).
