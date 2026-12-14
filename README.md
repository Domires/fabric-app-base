# Fabric App Base

Projeto base para **Microsoft Fabric Apps** com **Rayfin 2.1** (preview). Ele já traz:

- **login** com a conta Microsoft (Entra ID);
- **tabelas** no banco SQL do app;
- **CRUD genérico**: listar com busca, filtro e páginas, criar, alterar e excluir;
- **duas vias por tabela**: ler e gravar pelas funções (regras de negócio) ou direto pela API de dados do Fabric;
- **perfis** (administrador e usuário);
- **upload** de imagens e arquivos.

Copie esta pasta para começar um app novo. Este README é o guia completo: cada seção é uma **receita** com o fluxo (quais arquivos participam e em que ordem), o código, como testar e os erros comuns.

## Índice

0. [Requisitos e versões](#0-requisitos-e-versões)
1. [Mapa do projeto: quem fala com quem](#1-mapa-do-projeto-quem-fala-com-quem)
2. [Começar um projeto](#2-começar-um-projeto)
3. [Primeiro deploy](#3-primeiro-deploy)
4. [Criar uma tabela nova (fluxo completo)](#4-criar-uma-tabela-nova-fluxo-completo)
5. [Mudar uma tabela que já existe](#5-mudar-uma-tabela-que-já-existe)
6. [Relacionar duas tabelas](#6-relacionar-duas-tabelas)
7. [Ler dados (listar, buscar, filtrar, paginar)](#7-ler-dados-listar-buscar-filtrar-paginar)
8. [Gravar dados (criar, alterar, excluir)](#8-gravar-dados-criar-alterar-excluir)
9. [Criar uma função própria no backend](#9-criar-uma-função-própria-no-backend)
10. [Criar uma tela própria no menu](#10-criar-uma-tela-própria-no-menu)
11. [Upload e exibição de arquivos](#11-upload-e-exibição-de-arquivos)
12. [Perfis e permissões](#12-perfis-e-permissões)
13. [Segredos (senhas, chaves, listas de e-mails)](#13-segredos-senhas-chaves-listas-de-e-mails)
14. [Login e usuário logado](#14-login-e-usuário-logado)
15. [Rodar no seu computador](#15-rodar-no-seu-computador)
16. [Testar sem publicar](#16-testar-sem-publicar)
17. [Publicar atualizações](#17-publicar-atualizações)
18. [Limites](#18-limites)
19. [Erros comuns](#19-erros-comuns)
20. [Tabela de tipos (cola)](#20-tabela-de-tipos-cola)

---

## 0. Requisitos e versões

| Ferramenta | Versão | Por quê |
| --- | --- | --- |
| **Node.js** | **24 LTS** (testado com 24.24.0) | O Rayfin 2.1 aceita só Node 20, 22 ou 24 (`engines` do `@microsoft/rayfin-cli`). O Node 26 já é LTS, mas o Rayfin ainda não o aceita |
| npm | 11 ou 12 | Vem com o Node. O npm 12 pede aprovação de scripts de instalação; este projeto já traz as aprovações em `allowScripts` |
| **Azure Functions Core Tools** | 4.x | O `npm run dev` (`rayfin dev`) sobe o host local das funções com ele |
| GitHub CLI | qualquer recente | Listado nos pré-requisitos oficiais do Rayfin |
| Conta do Fabric | workspace com capacidade e Fabric Apps habilitado | O banco, o login e o Storage existem só no Fabric |

Instalar no Windows (PowerShell):

```powershell
winget install -e --id OpenJS.NodeJS.24            # NÃO use OpenJS.NodeJS.LTS: hoje ele instala o Node 26
winget install -e --id Microsoft.Azure.FunctionsCoreTools
winget install -e --id GitHub.cli
node -v; func --version; gh --version
```

Versões dos pacotes do projeto:

| Pacote | Versão |
| --- | --- |
| `@microsoft/rayfin-*` (cli, client, core, auth, auth-provider-fabric, data, functions, storage, local-dev) | 2.1.0 (a `latest` estável; a 2.3 ainda é `experimental`) |
| `@microsoft/fabric-user-data-functions` | 2.1.0 |
| React | 19.3 |
| Vite / `@vitejs/plugin-react` | 8.4 / 6.3 |
| TypeScript | 6.0 (o `@microsoft/rayfin-core` aceita TS 5.7+ ou 6; o 7 ainda não) |
| `@types/node` | 24 (igual ao Node usado) |

Não é preciso Docker. O `rayfin dev` usa o backend no Fabric por padrão; o modo com Docker (`--provider docker`) é opcional e não é usado aqui.

> Documentação oficial instalada junto: `node_modules/@microsoft/rayfin-guide/assets/docs`. Os templates oficiais saem de `npm create @microsoft/rayfin@latest`.

---

## 1. Mapa do projeto: quem fala com quem

```
 NAVEGADOR (React, pasta src/)                              FABRIC (publicado pelo "npx rayfin up")
 ─────────────────────────────                              ───────────────────────────────────────

 App.jsx ── menu ── telas.js
    │                  │
    │            CrudTela.jsx  (tela genérica)
    │                  │
    │          src/api/dados.js  (listar, obter, salvar, excluir)
    │             │                 │
    │     via "funcao"           via "api"
    │             │                 │
    │             │                 └── client.data.X ─────► API DE DADOS ──► BANCO SQL do app
    │             │                                          (regra da classe:   (tabelas =
    │             │                                           @authenticated)     rayfin/data/*.ts)
    │             │                                                                    ▲
    │             └── chamar("crud...") ──► FUNÇÕES: function_app.ts → crud.ts ──ctx.sql┘
    │                                       (perfil + validação; entidades.ts diz as regras)
    │
    └──── arquivos.enviar() ───────────────────────────────► STORAGE (pasta "arquivos")
                                                               (pastas = rayfin/storage/*.ts)
```

Três regras para guardar:

- **Cada tabela tem uma via de leitura e uma de gravação: função ou API de dados.** A tela não precisa saber qual é: `dados.listar/salvar` decidem pela configuração em `entidades.ts`. Veja [Duas vias](#duas-vias-função-ou-api-de-dados) logo abaixo.
- **Os arquivos vão direto do navegador para o Storage.** No banco fica só a referência (`fabric://arquivos/...`).
- **A estrutura vem do código.** Tabelas, pastas e funções existem no Fabric porque estão nos arquivos `rayfin/...`, e o `npx rayfin up` cria ou atualiza tudo.

### Duas vias: função ou API de dados

| | Via **função** | Via **API de dados** |
| --- | --- | --- |
| Caminho | tela → função (`crud.ts`) → `ctx.sql` → banco | tela → `client.data.X` → banco |
| Quem protege | `crud.ts`, com as regras de `entidades.ts` | A regra da **classe** (`@authenticated` em `rayfin/data`) |
| Conhece os perfis da base? | Sim, o atual (lê o banco a cada chamada) | Sim, pela claim `perfil` do token ([dynamic claims](#dynamic-claims-o-perfil-dentro-do-token)), atualizada quando a pessoa abre ou recarrega a página ([detalhes](#troca-de-perfil-e-o-token)) |
| Regras de negócio, campo único, auditoria confiável (`created_by`) | Sim | Não: só tipo, tamanho, obrigatório e a regra de dono da classe |
| Velocidade | Uma etapa a mais (host de funções) | Direto |
| Funciona no `npm run dev`? | Só chamando as funções publicadas | Sim |

Como cada tabela da base usa:

| Tabela | Leitura | Gravação | Por quê |
| --- | --- | --- | --- |
| `Categoria` | API | Função | Todos leem; só admin grava, com nome único |
| `Produto` | API | Função | Só admin e operador leem (claim `perfil` na classe); gravação com regras (lista fixa, dono, auditoria) |
| `Usuario` | Função | Função | Só admin lê. Fica na função de propósito: se os dynamic claims forem desligados, o admin continua gerenciando os usuários |
| `Nota` | API | API | "Cada um com o seu": a classe só deixa cada pessoa ver e mexer nas próprias |

Como escolher para uma tabela nova:

- **Leitura pela API** quando todos podem ler (`ler: "todos"`) ou, com os dynamic claims ligados, quando só alguns perfis leem (`ler: ["operador"]` + regra `claims.perfil` na classe, como o `Produto`). Prefira a função quando tirar o acesso precisa valer na hora, à prova de quem chama a API por fora ([troca de perfil e o token](#troca-de-perfil-e-o-token)).
- **Gravação pela API** só quando a única regra é "cada um mexe no que é seu" e não há regra de negócio. Em qualquer outro caso, grave pela função.
- O `npm test` confere que as classes batem com `entidades.ts` (teste "coerência"). Ele falha, por exemplo, se uma tabela gravada por função tiver na classe uma regra que libere gravação direta pela API, o que pularia as validações do `crud.ts`.

> Esconder botões na tela não protege nada. Na via função quem barra é o `crud.ts`; na via API, a regra da classe. Nas duas, tudo que vem do navegador é tratado como não confiável.

### Onde fica cada coisa

| Parte | Onde fica |
| --- | --- |
| Tabelas do banco | `rayfin/data/*.ts` (uma classe por tabela, com a regra da API de dados) e `rayfin/data/schema.ts` |
| Pasta de arquivos (Storage) | `rayfin/storage/Arquivos.ts` e `rayfin/storage/schema.ts` |
| Regras e vias de cada tabela, perfis | `rayfin/functions/src/entidades.ts` |
| Backend (funções) | `rayfin/functions/src/function_app.ts` (registro) e `crud.ts` (regras) |
| Site (React) | `src/App.jsx`, `src/telas.js` (telas), `src/components/CrudTela.jsx` (tela genérica) |
| Ler e gravar nas telas | `src/api/dados.js` (`dados.listar`, `obter`, `salvar`, `excluir`) |
| Ligação do site com o Fabric | `src/api/rayfin.js` (`entrar`, `sair`, `chamar`, `arquivos`) |
| Cache dos arquivos no navegador | `src/api/cache-arquivos.js` (usado por `arquivos.url` e `arquivos.enviar` em `rayfin.js`) |
| Perfil no token (dynamic claims) | provedor `udf.authClaims` em `function_app.ts`; renovação do token em `src/api/perfil-token.js` |
| Configuração do item | `rayfin/rayfin.yml` |
| Testes sem deploy | `ferramentas/testar.mjs` (`npm test`) roda os arquivos de `ferramentas/testes/`: `base.mjs` (infraestrutura), `exemplos.mjs` (tabelas de exemplo) e os seus |

### Exemplos que já vêm prontos

Perfis que vêm configurados: `admin`, `operador` e `leitor` (quem não está cadastrado entra como `leitor`). Dá para trocar a lista; veja a [seção 12](#12-perfis-e-permissões).

| Tabela | Quem lê | Quem grava | Mostra como fazer |
| --- | --- | --- | --- |
| `Categoria` | Todos | Só `admin` | Cadastro simples e campo único |
| `Produto` | `admin` e `operador` (pela API, com a claim `perfil`) | `operador` cria; altera e exclui só quem criou (ou um `admin`) | Texto, número, inteiro, data, lista fixa, sim/não, relação, foto e anexo |
| `Usuario` | Só `admin` | Só `admin` | Cadastro de perfis e data e hora (coluna "Alterado em") |
| `Nota` | Cada um as suas | Cada um as suas | Tabela pessoal lida e gravada direto pela API de dados |

### Onde mexo para...?

| Quero... | Arquivos | Seção |
| --- | --- | --- |
| Uma tabela nova com tela de cadastro | `rayfin/data/X.ts`, `rayfin/data/schema.ts`, `entidades.ts`, `src/telas.js` | [4](#4-criar-uma-tabela-nova-fluxo-completo) |
| Uma coluna nova | Os mesmos 3: classe, `entidades.ts` e `telas.js` | [5](#5-mudar-uma-tabela-que-já-existe) |
| Trocar a via de uma tabela (função ↔ API) | `leitura`/`gravacao` em `entidades.ts` e a regra da classe | [4](#4-criar-uma-tabela-nova-fluxo-completo) |
| Mostrar dados numa tela minha | `src/components/MinhaTela.jsx` com `dados.listar` | [7](#7-ler-dados-listar-buscar-filtrar-paginar) |
| Uma regra de negócio, relatório ou SQL próprio | `function_app.ts` (+ `regras.ts`) e `chamar()` no navegador | [9](#9-criar-uma-função-própria-no-backend) |
| Uma página nova no menu | `src/components/X.jsx` e `src/telas.js` | [10](#10-criar-uma-tela-própria-no-menu) |
| Upload de foto ou anexo | Campo `arquivo` na classe, em `entidades.ts` e em `telas.js` | [11](#11-upload-e-exibição-de-arquivos) |
| Mudar os perfis do app | `PERFIS` e `PERFIL_PADRAO` em `entidades.ts` | [12](#12-perfis-e-permissões) |
| Restringir quem vê ou grava | `entidades.ts` (`ler`, `gravar`, `dono`) e, na via API, a classe | [12](#12-perfis-e-permissões) |

---

## 2. Começar um projeto

### 2.1 Copiando a base (o jeito recomendado)

```
fabric-app-base ──robocopy──► meu-app ──► trocar id/name ──► npm install ──► npm test ──► primeiro deploy
```

No PowerShell, na Área de Trabalho:

```powershell
robocopy fabric-app-base meu-app /E /XD node_modules .temp dist .git /XF .env .deployments.json .env.local local.settings.json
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
4. Siga a [seção 3](#3-primeiro-deploy).

**Começar sem as tabelas de exemplo** (`Categoria`, `Produto`, `Nota`):

- apague as classes em `rayfin/data` e tire-as de `rayfin/data/schema.ts`;
- tire as entradas delas de `ENTIDADES` (`entidades.ts`) e as telas de `src/telas.js`;
- apague `ferramentas/testes/exemplos.mjs` (se esquecer, o `npm test` pula esse arquivo e avisa);
- **não apague** `Usuario` nem `ferramentas/testes/base.mjs`.

Ao trocar os perfis (`PERFIS`), as regras das tabelas de exemplo deixam de compilar: remova os exemplos junto.

> **Nunca copie `rayfin/.deployments.json`.** Ele guarda qual item do Fabric é "este app". Se for junto, o deploy do projeto novo cai no item do projeto antigo.

### 2.2 Sem a base (para entender o que cada arquivo faz)

O ponto de partida oficial é `npm create @microsoft/rayfin@latest`, que gera um app React + Vite já configurado. Para montar este projeto à mão, faça nesta ordem. Os arquivos marcados com **(copie)** são infraestrutura: copie da base sem mudar.

```
1 projeto React       2 dependências         3 configuração Fabric     4 tabelas e storage
npm create vite  ──►  npm install ...  ──►  rayfin/rayfin.yml    ──►  rayfin/data/*.ts
                                            tsconfig.json (raiz)      rayfin/storage/*.ts
                                            rayfin/tsconfig.json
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
npm install @microsoft/rayfin-client @microsoft/rayfin-auth @microsoft/rayfin-auth-provider-fabric @microsoft/rayfin-core @microsoft/rayfin-functions @microsoft/rayfin-storage @microsoft/rayfin-data @microsoft/rayfin-local-dev
npm install --save-dev @microsoft/rayfin-cli typescript @types/node
```

3. **Configuração do Fabric**:
   - `rayfin/rayfin.yml` **(copie e troque `id`/`name`)**: liga login, banco, storage, funções e site.
   - `tsconfig.json` da raiz e `rayfin/tsconfig.json` **(copie)**: a raiz aponta para `rayfin/` (`references`) e o `rayfin/tsconfig.json` compila as classes das tabelas. Sem `"experimentalDecorators": false` o CLI não acha nenhuma tabela.
   - `vite.config.js` **(copie)**: plugin `rayfinLocalDev()`, porta do `rayfin dev` (`VITE_PORT` com `strictPort`) e `build.target: "es2022"`.
   - Em `package.json`, copie os scripts `dev`, `dev:frontend`, `prebuild`, `rayfin`, `verificar`, `test`, `postinstall` e o bloco `allowScripts`.
4. **Tabelas e storage**:
   - crie as classes ([seção 4](#4-criar-uma-tabela-nova-fluxo-completo));
   - crie `rayfin/storage/Arquivos.ts` e `rayfin/storage/schema.ts` **(copie)**.
5. **Backend**:
   - crie `rayfin/functions/package.json`, `tsconfig.json`, `host.json` **(copie)** e rode `npm --prefix rayfin/functions install` (ou use `npx rayfin functions init`, que gera a estrutura oficial);
   - copie `src/crud.ts` e `src/function_app.ts`;
   - escreva o seu `src/entidades.ts`.
6. **Ligação do site com o Fabric**: copie `src/api/rayfin.js`, `src/api/dados.js`, `src/api/dados-nucleo.js`, `src/api/perfil-token.js` e `src/api/cache-arquivos.js` **(copie)**.
7. **Telas**: `src/main.jsx`, `src/App.jsx`, `src/telas.js`, `src/components/CrudTela.jsx`, `src/components/Arquivo.jsx`, `src/estilo.css`.
8. **Ferramentas de teste**: `ferramentas/testar.mjs`, `ferramentas/sql-emulado.mjs` e `ferramentas/testes/base.mjs` **(copie)**; escreva os seus testes em `ferramentas/testes/`. Depois faça o deploy ([seção 3](#3-primeiro-deploy)).

---

## 3. Primeiro deploy

```
rayfin login ──► up --dry-run ──► up --workspace ──► secret set ADMINS ──► up ──► App URL no rayfin.yml ──► up
```

```bash
npx rayfin login
npx rayfin up --dry-run --workspace "Nome do Workspace"   # só mostra o que faria (não compila nem publica)
npx rayfin up --workspace "Nome do Workspace"             # cria o item: banco, Storage, funções e site
npx rayfin secret set ADMINS                              # e-mails dos administradores, separados por ;
npx rayfin up                                             # publica de novo
```

Depois:

1. Copie a **App URL** mostrada no fim do `up` para `allowedRedirectUris` no `rayfin/rayfin.yml` e rode `npx rayfin up`. Sem isso, o login fora do portal não volta para o app.
2. Para dar acesso às pessoas: no portal, abra o item do app, clique em **Compartilhar** e escolha a permissão **Executar e interagir**. Membros do workspace já têm acesso.
3. Abra o app pelo portal (entra sozinho) ou pela App URL (botão "Entrar com o Fabric").

Para ver as tabelas, abra o item do app e entre em **SQL Database**. O banco é um item filho do app e não aparece solto no workspace.

> O `rayfin up` grava em `rayfin/.deployments.json` e `rayfin/.env` qual item é este app. Os dois ficam fora do Git (`.gitignore`).

---

## 4. Criar uma tabela nova (fluxo completo)

Exemplo: uma tabela **Cliente** com tela de cadastro.

```
 ① rayfin/data/Cliente.ts         define a TABELA (colunas e tipos)          → o "rayfin up" cria dbo.Clientes
        │
 ② rayfin/data/schema.ts          registra a classe na lista do projeto
        │
 ③ rayfin/functions/src/entidades.ts   CONFIGURA a tabela: via (função/API), quem lê, quem grava, regras de cada campo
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
import { entity, authenticated, uuid, text, int, decimal, boolean, date } from '@microsoft/rayfin-core';

@entity()                    // vira tabela. O nome no banco é o PLURAL: Cliente -> dbo.Clientes
@authenticated('read')       // leitura direta por quem está logado (as telas da base usam as funções)
export class Cliente {       // precisa de "export"
  @uuid() id!: string;                                   // chave: sempre "id" com @uuid()
  @text({ max: 200 }) Nome!: string;                     // obrigatório (sem optional)
  @text({ max: 320, optional: true }) Email?: string;    // todo @text precisa de max
  @text({ max: 20, optional: true }) Telefone?: string;
  @int({ optional: true }) Pontos?: number;
  @decimal({ precision: 12, scale: 2, optional: true }) Limite?: number;
  @date({ optional: true }) Nascimento?: Date;           // data: coluna DATETIME2
  @boolean({ optional: true, default: true }) Ativo?: boolean;
  // controle (preenchido pelo crud.ts) — obrigatório ter estas três em tabelas do CRUD genérico
  @date({ optional: true }) created_date?: Date;         // data e hora em UTC
  @date({ optional: true }) updated_date?: Date;
  @text({ max: 320, optional: true }) created_by?: string;
}
```

Regras:

- Um arquivo por tabela. A classe precisa de `@entity()` e de `export`.
- Imports entre arquivos de `rayfin/` terminam em `.js` (ex.: `'./Cliente.js'`); sem isso a compilação falha com `TS2835`.
- Nome de classe no **singular**. O Rayfin cria a tabela no **plural** com as regras do **inglês** (biblioteca `pluralize`, em `EntityNameResolver.getPlural`). Na maioria dos nomes em português isso é só acrescentar "s", mas não em todos:

  | Classe | Tabela |
  | --- | --- |
  | `Cliente` | `Clientes` |
  | `ItemPedido` | `ItemPedidos` |
  | `Fornecedor` | `Fornecedors` |
  | `Anotacao` | `Anotacaos` |
  | `Pais`, `Mes` | `Pais`, `Mes` (terminados em "s" não mudam) |
  | `Status` | `Statuses` (palavras do inglês seguem o inglês) |

  Rode `npm test`: a primeira linha mostra os nomes reais. Use sempre esse nome em `tabela:` de `entidades.ts`.
- Campo sem `optional: true` é `NOT NULL` no banco.
- Todo `@text` precisa de `max`. Sem ele a coluna vira `NVARCHAR(MAX)` e a API de dados pode falhar depois do deploy.
- Datas usam `@date()`, que vira `DATETIME2` no SQL Server (data e hora, sem fuso). Não guarde data em `@text`: no banco, no OneLake e no Power BI ela deixaria de ser uma data. Em `entidades.ts`, escolha o tipo `"data"` (só o dia) ou `"dataHora"` (dia e hora); veja a [seção 20](#20-tabela-de-tipos-cola).
- Toda tabela precisa de uma regra de permissão (`@authenticated(...)`). Uma tabela sem nenhuma recebe `authenticated: *` (qualquer logado lê e grava direto pela API de dados).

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

### ③ Configurar em `rayfin/functions/src/entidades.ts`

Acrescente dentro de `ENTIDADES`. A chave (`Cliente`) é o **nome da classe**:

```typescript
  Cliente: {
    tabela: "Clientes",          // nome REAL no banco (plural)
    leitura: "api",              // por onde a tela lê: "api" (só se ler for "todos") ou "funcao" (padrão)
    gravacao: "funcao",          // por onde a tela grava: "funcao" (padrão) ou "api" (só tabela "cada um com o seu")
    ler: "todos",                // "todos" ou lista de perfis, ex.: ["operador", "leitor"]
    gravar: ["operador"],        // idem (o admin sempre pode, mesmo fora da lista)
    dono: false,                 // true = alterar/excluir só quem criou (ou um admin)
    ordem: "Nome",               // ordenação padrão da lista
    busca: ["Nome", "Email"],    // campos da caixa de busca
    campos: {                    // SÓ estes campos podem ser gravados pelo navegador
      Nome: { tipo: "texto", max: 200, obrigatorio: true },
      Email: { tipo: "texto", max: 320, minusculas: true, unico: true },
      Telefone: { tipo: "texto", max: 20 },
      Pontos: { tipo: "inteiro", padrao: 0 },
      Limite: { tipo: "numero" },
      Nascimento: { tipo: "data" },
      Ativo: { tipo: "booleano", padrao: true },
    },
  },
```

O `max` aqui deve ser igual ao da classe. Os campos `id`, `created_*` e `updated_date` **não** entram aqui: o `crud.ts` cuida deles.

**A regra da classe tem que combinar com a via** (o `npm test` confere):

| `leitura` / `gravacao` | Regra na classe (`rayfin/data/Cliente.ts`) |
| --- | --- |
| `"api"` / `"funcao"` (o caso do exemplo) | `@authenticated('read')`: qualquer logado lê; ninguém grava direto |
| `"funcao"` / `"funcao"`, leitura só de alguns perfis | `@authenticated('read', { policy: ... })` restringindo (ex.: só a própria linha), ou uma regra que nunca libera tudo. Nunca `@authenticated('read')` puro |
| `"api"` / `"api"` (tabela pessoal) | Regra de dono em todas as ações, como em `rayfin/data/Nota.ts` (abaixo) |

**Tabela pessoal gravada pela API** (o modelo é a `Nota`):

```typescript
// rayfin/data/Nota.ts
@entity()
@authenticated('create', { policy: (claims, item) => claims.sub.eq(item.dono_id) })            // só cria com o próprio id
@authenticated(['read', 'delete'], { policy: (claims, item) => claims.sub.eq(item.dono_id) })  // só vê e apaga as suas
@authenticated('update', {
  policy: (claims, item) => claims.sub.eq(item.dono_id),
  exclude: ['dono_id', 'created_date'],                                                       // não troca o dono
})
export class Nota {
  @uuid() id!: string;
  @text({ max: 200 }) Titulo!: string;
  // ... seus campos ...
  @text({ max: 200 }) dono_id!: string;            // id de quem criou (claims.sub)
  @date({ optional: true }) created_date?: Date;
  @date({ optional: true }) updated_date?: Date;
}
```

```typescript
// entidades.ts
  Nota: {
    tabela: "Notas", leitura: "api", gravacao: "api", campoDono: "dono_id",
    ler: "todos", gravar: "todos", ordem: "updated_date", busca: ["Titulo", "Texto"],
    campos: { Titulo: { tipo: "texto", max: 200, obrigatorio: true }, /* ... */ },
  },
```

Numa tabela gravada pela API: as colunas de controle são `created_date`, `updated_date` e a do `campoDono` (não há `created_by`); não use `unico` nem `dono` (o teste recusa); e a tabela não pode ser gravada pelas funções (`crudSalvar` responde 400).

> O Rayfin faz o plural pelas regras do inglês (`Nota` → `Notas`, `Anotacao` → `Anotacaos`, `Pais` → `Pais`; veja a [seção 4](#4-criar-uma-tabela-nova-fluxo-completo)). Escolha nomes de classe que fiquem bem no plural assim; o `npm test` mostra os nomes reais na primeira linha.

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
      { nome: "Nascimento", rotulo: "Nascimento", tipo: "data" },
      { nome: "Ativo", rotulo: "Ativo", tipo: "booleano", padrao: true, naLista: true },
      { nome: "created_date", rotulo: "Criado em", tipo: "dataHora", naLista: true, somenteLeitura: true },
    ],
  },
```

- `naLista: true` faz o campo virar coluna da tabela. Sem isso, ele aparece só no formulário.
- `somenteLeitura: true` mostra o campo só na lista (bom para `created_date`, `updated_date` e `created_by`).
- Não repita as permissões aqui: a tela aparece para quem pode **ler** a entidade, e os botões Novo, Editar e Excluir só aparecem para quem pode **gravar**. As duas coisas vêm de `entidades.ts`.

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

## 5. Mudar uma tabela que já existe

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

Depois rode `npm test` e `npx rayfin up` (ou só `npx rayfin up db apply` se nada mais mudou). Com `npm run dev` rodando, o `rayfin dev` também aplica a mudança no banco ao iniciar; reinicie-o depois de mudar uma tabela.

O que é seguro mudar:

| Mudança | Resultado no `up` |
| --- | --- |
| Tabela nova, coluna **opcional** nova, aumentar `max` | Aplica sozinho, sem perder dados |
| Coluna **obrigatória** nova numa tabela com linhas | Pode falhar. Crie como `optional`, preencha os dados e depois tire o `optional` |
| Renomear ou remover coluna ou tabela | **Perde os dados.** O `up` recusa; só passa com `npx rayfin up db apply --force` |
| Trocar o tipo de uma coluna com dados (ex.: `@text` → `@date`) | Trate como renomear: não troque no lugar |

> Para renomear (ou trocar o tipo) sem perder dados: crie a coluna nova e publique. Copie os dados com uma função própria ([seção 9](#9-criar-uma-função-própria-no-backend)) rodando `UPDATE ... SET [Nova] = [Antiga]` (ou `TRY_CONVERT(datetime2, [Antiga])` para virar data). Só depois remova a antiga.
>
> Apps criados com uma versão anterior desta base guardavam as datas em texto. Se um deles já está publicado com dados, não copie as classes novas por cima. Faça a migração acima ou mantenha o tipo antigo nesse app.

---

## 6. Relacionar duas tabelas

Exemplo: cada **Pedido** pertence a um **Cliente**.

```
 rayfin/data/Pedido.ts           @uuid({ optional: true }) cliente_id   (guarda o id do Cliente)
        │
 entidades.ts                    cliente_id: { tipo: "id" }             (valida que é um id)
        │
 telas.js                        tipo: "relacao", entidade: "Cliente", campoRotulo: "Nome"
        │                              (o formulário vira uma lista de clientes; a coluna mostra o Nome)
 dados.listar("Pedido", { filtros: { cliente_id } })                    (pedidos de um cliente)
```

```typescript
// rayfin/data/Pedido.ts
import { entity, authenticated, uuid, text, decimal, date } from '@microsoft/rayfin-core';

@entity()
@authenticated('read')
export class Pedido {
  @uuid() id!: string;
  @uuid({ optional: true }) cliente_id?: string;          // ← a relação (nome sempre <algo>_id)
  @date() Data!: Date;                                     // obrigatória; tipo "data" em entidades.ts
  @decimal({ precision: 12, scale: 2, optional: true }) Total?: number;
  @text({ max: 20, optional: true }) Situacao?: string;
  @date({ optional: true }) created_date?: Date;
  @date({ optional: true }) updated_date?: Date;
  @text({ max: 320, optional: true }) created_by?: string;
}
```

```typescript
// entidades.ts
  Pedido: {
    tabela: "Pedidos", leitura: "api", ler: "todos", gravar: ["operador"], dono: true, ordem: "Data",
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

Lembre de registrar `Pedido` no `rayfin/data/schema.ts` (passo ② da seção 4).

Para listar os pedidos de um cliente:

```javascript
const { itens } = await dados.listar("Pedido", { filtros: { cliente_id: cliente.id }, ordem: "Data", desc: true });
```

Para trazer dados das duas tabelas juntas (JOIN), crie uma função própria ([seção 9](#9-criar-uma-função-própria-no-backend)).

> Aqui a relação é só uma coluna `cliente_id`, sem chave estrangeira no banco: apagar um Cliente não apaga nem bloqueia os Pedidos dele. Se precisar bloquear, faça a checagem numa função própria antes de excluir. (O Rayfin também tem os decorators de navegação `@one()`/`@many()`, usados pela API de dados; esta base não precisa deles porque acessa o banco pelas funções.)

---

## 7. Ler dados (listar, buscar, filtrar, paginar)

```
 Sua tela (React)              src/api/dados.js                      Fabric
 ────────────────              ────────────────                      ──────
 dados.listar("Cliente", op) ─► leitura "api"    ─► client.data.Cliente ─► API de dados (regra da classe) ─► banco
                             └► leitura "funcao" ─► chamar("crudListar") ─► crud.ts (perfil) ─► ctx.sql ─► banco
        ▲                                                                                                  │
        └──────────────────────── { itens, temMais, cursor } ◄─────────────────────────────────────────────┘
```

As duas vias devolvem os registros no mesmo formato (ids em minúsculas, sim/não como `true`/`false`, números como número, datas padronizadas). A tela não precisa saber por onde veio.

### 7.1 Pela tela genérica

Se a tabela tem entrada em `telas.js`, a lista, a busca e as páginas já funcionam ([seção 4](#4-criar-uma-tabela-nova-fluxo-completo)). Não há código a escrever.

### 7.2 Numa tela sua

Arquivo `src/components/ClientesAtivos.jsx`:

```jsx
import { useEffect, useState } from "react";
import { dados } from "../api/dados";

export default function ClientesAtivos() {
  const [clientes, setClientes] = useState([]);
  const [erro, setErro] = useState("");
  const [carregando, setCarregando] = useState(true);

  useEffect(() => {
    dados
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

Para colocar essa tela no menu, veja a [seção 10](#10-criar-uma-tela-própria-no-menu).

### 7.3 Todas as opções de `dados.listar`

```javascript
const r = await dados.listar("Cliente", {
  busca: "maria",                           // contém "maria" nos campos "busca" de entidades.ts
  filtros: { Ativo: true, Cidade: "Recife" },  // igualdade (E entre eles); null = "está vazio"
  ordem: "Nome",                            // um campo de entidades.ts, ou created_date/updated_date
  desc: false,                              // true = decrescente
  tamanho: 50,                              // 1 a 500 (padrão 50)
  pagina: 0,                                // próxima página, leitura "funcao": pagina + 1
  cursor: null,                             // próxima página, leitura "api": o r.cursor da página anterior
});
// r = { itens: [...], tamanho: 50, temMais: true, cursor: "..." (só na leitura "api") }

const um = await dados.obter("Cliente", id);   // um registro (erro 404 se não existir)
```

A API de dados pagina por **cursor**, não por número de página: para a página seguinte, passe o `cursor` que veio. Passe os dois (`pagina` e `cursor`) que a camada usa o que a tabela precisa; a tela genérica já faz isso.

O que **não** dá para fazer com `dados.listar`:

- maior, menor ou "entre" (ex.: `Total > 100`);
- OU entre filtros;
- JOIN;
- soma ou contagem.

Para isso:

- **tabela com leitura "api"**: use o cliente da API de dados direto, que tem `gt`, `lt`, `in`, `or`, relações e agregações:
  ```javascript
  import { conexaoDados } from "../api/rayfin";

  const { client } = await conexaoDados();
  const caros = await client.data.Produto.select(["id", "Nome", "Preco"])
    .where({ Preco: { gt: 100 }, Ativo: { eq: true } })
    .orderBy({ Preco: "desc" })
    .first(50)
    .executePaginated();   // { items, hasNextPage, endCursor }. Os campos vêm "crus" (datas podem ser texto, sim/não pode vir "true")
  ```
- **tabela com leitura "funcao"**, ou JOIN/soma: crie uma função própria com SQL ([seção 9](#9-criar-uma-função-própria-no-backend)).

### 7.4 Trazer tudo (mais de 500)

```javascript
async function listarTudo(entidade, opcoes = {}) {
  const todos = [];
  let pagina = 0;
  let cursor = null;
  for (;;) {
    const r = await dados.listar(entidade, { ...opcoes, pagina, cursor, tamanho: 500 });
    todos.push(...r.itens);
    if (!r.temMais) return todos;
    pagina += 1;          // vale para a leitura "funcao"
    cursor = r.cursor;    // vale para a leitura "api"
  }
}
```

---

## 8. Gravar dados (criar, alterar, excluir)

```
 dados.salvar("Cliente", { Nome })          sem id = cria
 dados.salvar("Cliente", { id, Telefone })  com id = altera só o que veio
 dados.excluir("Cliente", id)
        │
        ├─ gravação "funcao" ─► crudSalvar / crudExcluir ─► crud.ts: perfil → validação → SQL com parâmetros
        └─ gravação "api"    ─► client.data.Cliente.create / update / delete ─► regra de dono da classe
```

**Gravação pela função**: o `crud.salvar` faz sozinho:

- preenche `id`, `created_date` e `updated_date` (data e hora em UTC) e `created_by` (o e-mail de quem gravou);
- aplica o `padrao` dos campos que não vieram, só na criação;
- valida tipo, `max`, `obrigatorio`, `valores` e `unico` (devolve 409 se repetir);
- converte "2,50" em 2.5 e e-mail para minúsculas;
- devolve datas sempre no mesmo formato: tipo `"data"` como `"2027-01-31"` e tipo `"dataHora"` como ISO em UTC (`"2026-12-14T13:05:00.000Z"`). A tela genérica mostra no horário local;
- ignora campos que não estão em `entidades.ts`;
- devolve o registro como ficou no banco.

**Gravação pela API de dados** (tabelas como `Nota`): o `dados.salvar` confere os mesmos campos **na tela** (tipo, `max`, `obrigatorio`, `valores`, menos `unico`), preenche o campo de dono com o id de quem está logado e as datas, e grava direto. Essa conferência só ajuda quem usa a tela. No servidor valem apenas o tipo, o tamanho e o obrigatório da coluna, mais a regra de dono da classe. As datas de controle vêm do navegador, então não sirvem como auditoria.

### 8.1 Formulário próprio (criar)

```jsx
import { useState } from "react";
import { dados } from "../api/dados";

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
      const cliente = await dados.salvar("Cliente", { Nome: nome, Email: email });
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

### 8.2 Alterar e excluir

```javascript
// altera SÓ os campos enviados; os outros ficam como estão
await dados.salvar("Cliente", { id: cliente.id, Telefone: "81 99999-0000" });

// apagar o valor de um campo: mande null
await dados.salvar("Cliente", { id: cliente.id, Telefone: null });

// excluir
if (confirm("Excluir?")) await dados.excluir("Cliente", cliente.id);
```

### 8.3 Tratar erros

Todo erro chega como exceção com `e.message` (texto pronto para mostrar) e `e.status`:

| `e.status` | Quando |
| --- | --- |
| 400 | Dado inválido: campo obrigatório vazio, texto grande demais, data errada, tabela não liberada |
| 401 | Não foi possível identificar o usuário (sessão expirada) |
| 403 | Sem permissão: o perfil não está em `ler`/`gravar`, a regra `dono` barrou, ou o usuário não tem acesso ao app |
| 404 | Registro não encontrado |
| 409 | Valor repetido em campo `unico` (ou erro que você lançar com 409) |
| 500 | Erro inesperado (detalhe no log das funções no Fabric) |

---

## 9. Criar uma função própria no backend

Use quando o CRUD genérico não basta: relatórios, JOIN, somas, regras com várias tabelas ou atualizações em lote.

```
 ① rayfin/functions/src/regras.ts     a LÓGICA (SQL + regras), testável sem Fabric
        │
 ② rayfin/functions/src/function_app.ts   REGISTRA a função: udf.func("nome", ...)
        │
 ③ ferramentas/testes/*.mjs (opcional)  testa a lógica no SQL emulado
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
  await crud.exigirPerfil(c, "operador", "leitor");             // quem pode ver (o admin sempre pode)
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
    { id: produto.id, qtd, agora: crud.agoraSql() },          // data e hora atual em UTC, no formato do DATETIME2
  );
  if (!r.rowsAffected) throw new crud.ErroApp(409, "Estoque insuficiente.");
  return crud.obter(c, "Produto", produto.id);                  // devolve o produto atualizado
}
```

Regras do SQL:

- **Valores sempre como `@parametro`**, nunca colados na string. Evita SQL injection.
- Tabelas como `[dbo].[NomePlural]`, colunas como `[Nome]`.
- `c.sql.query(sql, params)` devolve `{ columns, rows }`; `c.sql.execute(sql, params)` devolve `{ rowsAffected }`.
- Selecione só as colunas necessárias: o `ctx.sql` tem limite de linhas e de tamanho do resultado e, se passar, dá erro (não corta o resultado).
- Para exigir perfil: `await crud.exigirPerfil(c, "operador");` (lança 403; o admin sempre passa). Para só perguntar: `await crud.temPerfil(c, "operador")`. O perfil atual está em `await crud.perfilDe(c)`.
- Para gravar data e hora atual: `crud.agoraSql()`. Datas lidas direto do `c.sql` chegam como o banco devolve; o `crud.listar`/`crud.obter` já devolvem padronizadas.
- Para lançar erro com mensagem para a tela: `throw new crud.ErroApp(status, "mensagem")`.
- O e-mail de quem chamou está em `c.email`.

> **Por que `ctx.sql` e não a API de dados?** O `ctx.sql` (contexto `RayfinContext & WithSql`) acessa o banco com a identidade do app, sem as políticas das entidades. Por isso toda regra de acesso desta base fica no `crud.ts`. A alternativa oficial `ctx.getDataClient()` usa a identidade de quem chamou e respeita as políticas `@authenticated(...)`. Ela exigiria liberar gravação direta nas entidades, e aí o navegador poderia gravar sem passar pelas validações do `crud.ts`.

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

- `Ctx` é `RayfinContext & WithSql`: o `& WithSql` é o que libera o `ctx.sql` (sem ele, o código nem compila);
- `crud.executar(...)` transforma o resultado em `{ ok, data }` e os erros em `{ ok: false, status, message }`;
- `crud.lerJson(dados)` lê o que o navegador mandou;
- `contexto(ctx)` dá o usuário e o banco.

Nome da função:

- camelCase e único;
- **não comece com `admin`**: na prática, funções assim deram `WorkloadException/NotFound` no Fabric. Isso não está na documentação oficial; foi observado no uso.

### ③ Testar sem publicar (opcional, recomendado)

O `npm test` compila sozinho todos os `.ts` de `rayfin/functions/src` (menos o `function_app.ts`), então o `regras.ts` já entra no teste como `funcoes.regras`. Crie `ferramentas/testes/regras.mjs`:

```javascript
export default async function ({ assert, crud, funcoes, ctx, admin, erro, teste }) {
  const { regras } = funcoes;                       // rayfin/functions/src/regras.ts
  const edu = () => ctx("edu@empresa.com");         // quem chama

  await teste("baixar estoque não deixa ficar negativo", async () => {
    await crud.salvar(admin(), "Usuario", { Email: "edu@empresa.com", Perfil: "operador" });
    const p = await crud.salvar(edu(), "Produto", { Nome: "Clipe", Estoque: 5 });
    assert.equal((await regras.baixarEstoque(edu(), p.id, 3)).Estoque, 2);
    await erro(regras.baixarEstoque(edu(), p.id, 3), 409);
    await erro(regras.baixarEstoque(edu(), p.id, 0), 400);
  });
}
```

Rode `npm test`. Também rode `npm run verificar`, que confere os tipos de `function_app.ts`.

> O SQL emulado do teste é SQLite: entende `SELECT`, `JOIN`, `GROUP BY`, `UPDATE` e `OFFSET/FETCH`. Coisas só do SQL Server (`TOP`, `GETDATE()`, `ISNULL`, `MERGE`) passam no Fabric, mas falham no teste. Nesse caso, teste direto publicado.

### ④ Publicar

```bash
npx rayfin up        # função NOVA precisa do up completo
# depois, se só mudar o código de funções que já existem:
npx rayfin up functions deploy
```

O deploy compila as funções com o `npm run build` de `rayfin/functions` (`tsc --build`, saída em `rayfin/functions/dist`) e publica o pacote.

### ⑤ Chamar no navegador

```javascript
import { chamar } from "../api/rayfin";

const linhas = await chamar("relatorioPorCategoria");                        // sem dados
const produto = await chamar("baixarEstoque", { id: p.id, quantidade: 2 });  // com dados
```

O que a função `return` chega aqui. Se ela lançar `ErroApp`, a chamada lança um erro com `e.message` e `e.status`.

---

## 10. Criar uma tela própria no menu

O menu é montado a partir de `src/telas.js`. Por padrão, toda tela usa a `CrudTela`. Para uma tela sua (relatório, painel, formulário especial):

```
 ① src/components/Relatorio.jsx    a tela (React), usa crud.* ou chamar()
        │
 ② src/telas.js                    entrada { id, titulo, componente: Relatorio, perfis? }
        │
 ③ npx rayfin up staticapp deploy  (ou "npm run dev" para ver local)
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
  { id: "relatorio", titulo: "Relatório", componente: Relatorio, perfis: ["operador", "leitor"] },
  // sem "perfis": todos veem. O admin sempre vê.
];
```

O `App.jsx` já mostra o `componente` quando a tela tem um. A tela recebe a prop `usuario` (a resposta de `chamar("contexto")`, [seção 14](#14-login-e-usuário-logado)).

> `perfis` na tela só esconde o menu. Quem protege os dados é a função: no exemplo, `exigirPerfil` dentro de `relatorioPorCategoria`.

---

## 11. Upload e exibição de arquivos

```
 ESCOLHER (nada é enviado ainda)
 <input type="file"> ──► o File fica no formulário ──► <Imagem>/<LinkArquivo> mostram direto do computador

 SALVAR
 dados.conferir(...) ──► campo inválido? para aqui, sem enviar nada
        │ ok
 arquivos.enviar(file) (todos os arquivos ao mesmo tempo) ──► Storage: pasta "arquivos"/2026-12/<uuid>__foto.png
        │
        └── devolve "fabric://arquivos/2026-12/<uuid>__foto.png"
                        │
 dados.salvar("Produto", { id, Foto: ref }) ──► banco guarda SÓ o texto da referência

 MOSTRAR
 registro.Foto ("fabric://...") ──► arquivos.url(ref) ──► está no cache do navegador? ──sim──► "blob:..." ──► <img src> / link
                                                                │ não
                                                       baixa do Storage e guarda no cache
                                    (componentes prontos: <Imagem valor={ref}/> e <LinkArquivo valor={ref}/>)
```

### 11.1 Campo de foto ou anexo numa tabela (sem escrever código de upload)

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

**Quando o arquivo é enviado:** só no **Salvar**. Ao escolher, o arquivo fica no formulário e aparece na hora (direto do computador), com o aviso "será enviado ao salvar". Assim:

- **Cancelar** ou **trocar de arquivo** antes de salvar não deixa arquivo perdido no Storage (o navegador não pode apagar arquivos: a pasta só libera `create` e `read`);
- no Salvar, a tela **confere os campos primeiro** (`dados.conferir`: obrigatório, tipo, tamanho, lista fixa). Se algo estiver errado, mostra o erro **sem enviar** nada;
- foto e anexo sobem **ao mesmo tempo**, e o botão mostra "Enviando arquivos...";
- se o envio der certo mas a gravação falhar (ex.: nome repetido, que só o servidor confere), o arquivo já enviado fica guardado no formulário: corrigir e salvar de novo **não envia outra vez**. Só se a pessoa cancelar nesse ponto o arquivo fica sem registro.

O limite de 25 MB é conferido ao escolher (`arquivos.tamanhoMaximo`, igual ao `maxSize` de `rayfin/storage/Arquivos.ts`).

**Cache dos arquivos no navegador** (`src/api/cache-arquivos.js`): cada arquivo é baixado do Storage **uma vez só**. Depois fica guardado no navegador (Cache API) e aparece na hora, mesmo depois de recarregar a página e em outras abas do app. O arquivo que você acabou de enviar já entra no cache.

- É seguro guardar "para sempre" porque um arquivo nunca muda: o caminho tem um uuid e a pasta não libera `update`. **Se um dia liberar `update` em `Arquivos.ts`, revise o cache**, senão a tela pode mostrar a versão antiga.
- Limite de **200 MB** (`limiteBytes` em `criarCacheArquivos`); passando dele, descarta os arquivos usados há mais tempo.
- **Sair** (`sair()`) apaga o cache, para não deixar arquivos do app num computador compartilhado. Quem só fecha o navegador sem sair deixa os arquivos guardados naquele computador.
- Quem perdeu o acesso ao app ainda consegue ver, **naquele computador**, arquivos que já tinha aberto, até sair ou o cache descartar. Os arquivos novos continuam protegidos pelo Storage.
- Navegador sem Cache API: o app funciona igual, só sem o cache.

**Por que o envio demora alguns segundos mesmo com arquivo pequeno:** o SDK faz 4 etapas (pede a sessão, espera a URL de envio, manda os bytes direto ao OneLake, confirma e espera concluir), consultando o status em intervalos de 0,5 s, 1 s, 2 s, 4 s... Esse tempo fixo é da plataforma e não é configurável.

### 11.2 Upload numa tela sua

```jsx
import { useState } from "react";
import { dados } from "../api/dados";
import { arquivos } from "../api/rayfin";
import { Imagem, LinkArquivo } from "./Arquivo";

export default function TrocarFoto({ cliente }) {
  const [ref, setRef] = useState(cliente.Foto);
  const [erro, setErro] = useState("");

  // aqui a troca é imediata: escolheu, envia e grava. Num formulário com "Salvar", guarde o File
  // e envie só no Salvar, depois de dados.conferir(...), como o CrudTela.jsx faz.
  async function escolher(ev) {
    const arquivo = ev.target.files?.[0];
    if (!arquivo) return;
    try {
      const nova = await arquivos.enviar(arquivo);                 // 1. manda para o Storage
      await dados.salvar("Cliente", { id: cliente.id, Foto: nova }); // 2. grava a referência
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

Para usar o endereço direto, por exemplo num `<a href>` ou `<iframe>`: `const url = await arquivos.url(ref);`. `<Imagem>` e `<LinkArquivo>` também aceitam um `File` ainda não enviado (mostram direto do computador).

### 11.3 Uma pasta nova no Storage

Quase sempre a pasta `arquivos` basta. Só crie outra pasta se ela precisar de **outra permissão** ou de **outro limite de tamanho**.

```
 rayfin/storage/Documentos.ts ──► rayfin/storage/schema.ts ──► npx rayfin up ──► client.storage.documentos.*
```

```typescript
// rayfin/storage/Documentos.ts
import { blob, mb, role, StorageObject } from '@microsoft/rayfin-core';

@blob({ name: 'documentos', maxSize: mb(100), onConflict: 'error' })   // name: nunca mude depois de publicado
@role('authenticated', ['create', 'read'])                             // toda pasta precisa de regra "authenticated"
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

Para aplicar só as pastas, sem publicar o resto: `npx rayfin up storage apply`.

> **Nunca apague uma classe de `rayfin/storage`.** Remover a declaração apaga a pasta e **todos os arquivos dela**, sem volta (com arquivos dentro, o apply exige `--force`). O nome da pasta também não pode ser reutilizado até a limpeza terminar.

Outros cuidados:

- Excluir um registro **não** apaga o arquivo do Storage.
- O limite é de 25 MB por arquivo na pasta `arquivos`. Ele está em `maxSize` na classe e também em `arquivos.enviar`.
- O Storage não tem versão local: tanto publicado quanto no `npm run dev`, os arquivos vão para o Storage do Fabric.

---

## 12. Perfis e permissões

```
 Qual o perfil?   1. e-mail no segredo ADMINS                       → "admin"
                  2. cadastro ATIVO na tabela Usuarios               → o Perfil cadastrado
                  3. não cadastrado                                  → PERFIL_PADRAO (ou sem acesso, se for null)
                  (inativo, ou perfil que saiu da lista              → sem acesso)
                          │
 crud.ts ── perfilDe(c) ──┤
                          ▼
 entidades.ts:  ler / gravar: "todos" | ["perfil", ...]    (o admin sempre pode)
                dono: true → alterar/excluir só quem criou (ou admin)
                          │
 navegador:     chamar("contexto") → { email, perfil, perfis, acessos } → menu e botões só do que pode
```

### Configurar os perfis do app

Tudo fica no topo de `rayfin/functions/src/entidades.ts`:

```typescript
export const PERFIS = ["admin", "operador", "leitor"] as const;   // "admin" é obrigatório
export const PERFIL_PADRAO: Perfil | null = "leitor";              // não cadastrado entra como leitor
```

- **Trocar a lista** (ex.: `["admin", "gestor", "vendedor", "consulta"]`): edite `PERFIS`, ajuste as regras de `ENTIDADES` e publique as funções (`npx rayfin up functions deploy`). O banco não muda, porque o perfil é uma coluna de texto validada pelo backend. Por isso a classe `Usuario` não usa `@set`. A tela **Usuários** passa a oferecer os perfis novos sozinha (`opcoes: "perfis"` em `telas.js`).
- **App fechado** (só entra quem foi cadastrado): `PERFIL_PADRAO = null`. Quem não está na tela Usuários vê "seu usuário não tem acesso a este app".
- Se você tirar um perfil da lista, quem estava cadastrado com ele fica **sem acesso** até um admin trocar o perfil.
- O TypeScript confere as regras: um perfil escrito errado em `ENTIDADES` ou em `exigirPerfil(...)` não compila (`npm run verificar`).

### Regras por tabela

```typescript
// entidades.ts
Cliente: { tabela: "Clientes", ler: "todos", gravar: ["operador"], ... }               // todos veem; operador mexe
Salario: { tabela: "Salarios", ler: ["admin"], gravar: ["admin"], ... }                 // só admin vê e mexe
Produto: { tabela: "Produtos", leitura: "api", ler: ["operador"], ... }               // admin e operador leem pela API (claim perfil)
Pedido:  { tabela: "Pedidos",  ler: "todos", gravar: ["operador"], dono: true, ... }    // operador mexe só no que criou
Ajuda:   { tabela: "Ajudas",   ler: "todos", gravar: "todos", ... }                     // qualquer perfil grava
```

O `admin` passa em todas as regras, mesmo fora da lista, e não é barrado pelo `dono`.

### Numa função própria

```typescript
await crud.exigirPerfil(c, "operador");                // 403 para quem não é operador (nem admin)
if (await crud.temPerfil(c, "operador")) { ... }       // só pergunta
const perfil = await crud.perfilDe(c);                 // "admin" | "operador" | "leitor" | null
if (await crud.ehAdmin(c)) { ... }
```

### No navegador

`chamar("contexto")` devolve o que o usuário pode fazer, calculado pelo backend a partir de `entidades.ts`:

```javascript
{
  email: "ana@empresa.com",
  perfil: "operador",                       // null = sem acesso
  isAdmin: false,
  perfis: ["admin", "operador", "leitor"],
  acessos: {
    Produto:   { ler: true, gravar: true, dono: true },
    Categoria: { ler: true, gravar: false, dono: false },
    Usuario:   { ler: false, gravar: false, dono: false },
  },
}
```

- **Telas de cadastro** já usam isso sozinhas: a tela só aparece no menu para quem pode ler, e Novo/Editar/Excluir só para quem pode gravar. Com `dono`, Editar e Excluir aparecem só nos registros da própria pessoa.
- **Telas próprias**: `perfis: [...]` em `telas.js` ([seção 10](#10-criar-uma-tela-própria-no-menu)).
- **Um botão**: use a prop `usuario` que a tela recebe:

```jsx
{usuario.acessos.Pedido.gravar && <button onClick={...}>Aprovar</button>}
{["admin", "operador"].includes(usuario.perfil) && <button onClick={...}>Exportar</button>}
```

> **Esconder na tela não protege.** Quem protege é o backend: `entidades.ts` e as checagens nas funções. Toda regra de acesso precisa estar lá. A tela só esconde o que a pessoa não pode usar.

> O perfil é consultado na tabela Usuarios a cada chamada de função. Mudanças feitas na tela Usuários valem na hora, sem publicar e sem a pessoa sair e entrar de novo.

### Tornar alguém administrador

- **Primeiros administradores**:
  ```bash
  npx rayfin secret set ADMINS    # digite: ana@empresa.com;joao@empresa.com
  ```
  A função publicada pode guardar o valor em cache por alguns minutos; a mudança aparece logo depois.
- **Depois**: um admin abre a tela **Usuários** e cadastra o e-mail com o perfil desejado (`admin`, `operador`…). Não precisa publicar de novo.
- Para tirar o acesso de alguém sem apagar o cadastro, desmarque **Ativo**.

### Quem pode abrir o app

São duas portas:

1. **Fabric**: no portal, abra o item do app → **Compartilhar** → permissão **Executar e interagir**. Membros do workspace já têm acesso. Sem isso, a pessoa nem chega ao app.
2. **Perfil do app**: depois de entrar, o perfil define o que ela vê e faz. Com `PERFIL_PADRAO = null`, só quem foi cadastrado na tela Usuários usa o app.

### E o `@authenticated(...)` das classes?

Ele é a regra da **API de dados**: vale para toda leitura e gravação que passa por ela, seja da tela genérica (tabelas com via `"api"`) ou de qualquer pessoa logada chamando a API direto. As funções não passam por ela: o `ctx.sql` usa a identidade do app.

Por isso a regra da classe precisa combinar com `entidades.ts` (o teste "coerência" do `npm test` confere):

- `@authenticated('read')`: qualquer logado **lê** direto. Combina com `ler: "todos"`, com leitura `"api"` ou `"funcao"`; ninguém grava direto;
- tabela com leitura restrita e leitura `"api"`: a classe libera **exatamente** os perfis de `ler` mais o `admin`, pela claim `perfil`, como o `Produto`:
  ```typescript
  // entidades.ts: ler: ["operador"]
  @authenticated('read', { policy: (claims) => claims.perfil.eq('admin').or(claims.perfil.eq('operador')) })
  ```
  Exige os dynamic claims ligados no `rayfin.yml`. O teste falha se faltar ou sobrar um perfil na classe;
- tabela com leitura restrita e leitura `"funcao"`: a classe também restringe a leitura direta, como a `Usuario` faz (`policy: (claims, item) => claims.email.eq(item.Email)`: cada um lê só a própria linha);
- tabela gravada pela função: a classe **não** libera `create`/`update`/`delete`;
- tabela gravada pela API: regra de dono em todas as ações, como a `Nota`;
- nunca deixe a classe sem regra: sem nenhuma, ela recebe `authenticated: *` (ler e gravar direto).

> A API de dados só conhece o que está no token de login. É a claim `perfil` (dynamic claims, abaixo) que deixa uma regra de classe dizer "só operadores leem". Sem ela, com `@authenticated('read')`, qualquer pessoa logada (até um "sem acesso" de um app fechado) lê a tabela pela API.
>
> Quando a regra da classe barra a leitura, a API **não dá erro**: a lista vem vazia. Na tela isso não aparece, porque quem não pode ler nem vê o menu da tabela.

### Dynamic claims: o perfil dentro do token

A base já vem com os dynamic claims **ligados**:

- `rayfin/rayfin.yml`: `services.auth.dynamicClaims.enabled: true`;
- `rayfin/functions/src/function_app.ts`: o provedor `udf.authClaims`, que roda a cada login e devolve `{ perfil }` com a mesma regra das funções (`crud.perfilDe`: segredo `ADMINS` → tabela Usuarios → `PERFIL_PADRAO`). Quem não tem acesso recebe `"nenhum"`.
- `rayfin/auth/claims.generated.d.ts` e os `claims.contract.json` (em `rayfin/auth/` e `rayfin/functions/`): gerados pelo `npx rayfin up` a partir do retorno do provedor; não edite à mão. São eles que fazem `claims.perfil` existir nas regras das classes (um nome errado dá erro no `npm run verificar`).

```
 login ──► provedor udf.authClaims (lê ADMINS + Usuarios) ──► token com perfil="operador" ──► regras das classes usam claims.perfil
```

**Conferir:** depois do `npx rayfin up`, saia e entre de novo (a claim só entra num token novo) e abra a tela Produtos como admin ou operador: ela lista pela API, com a regra `claims.perfil`. Se o token vier sem a claim, o console mostra `Token sem a claim perfil: ...` com o motivo. Numa tela sua: `const claims = await lerClaims()` (`src/api/rayfin.js`).

**Usar numa classe** (toda claim personalizada chega como texto). O `Produto` da base já usa:

```typescript
@authenticated('read', { policy: (claims) => claims.perfil.eq('admin').or(claims.perfil.eq('operador')) })
```

#### Troca de perfil e o token

O perfil entra no token no login, e o token vale **até 24 horas**. Para uma troca de perfil feita na tela Usuários (ou desativar o cadastro, ou mudar o `ADMINS`) não esperar esse tempo, o app renova o token quando a pessoa **abre ou recarrega a página** (F5):

```
 App.jsx, ao abrir ou recarregar a página
   │
 chamar("contexto") ──► perfil atual (as funções leem o banco)
   │
 perfil do token igual? ──sim──► nada a fazer
   │ não
 client.auth.refreshSession() ──► o provedor de claims roda de novo ──► token novo com o perfil atual
   │
 menu e tabelas atualizados, sem a pessoa sair do app
```

- O código: `alinharPerfilDoToken` em `src/api/perfil-token.js` (o teste "perfil do token" do `npm test` cobre os casos) e a conferência em `src/App.jsx`.
- **Não gasta capacidade a mais**: a conferência aproveita a chamada à função `contexto` que o app já faz ao abrir (para montar o menu). Nada roda em segundo plano. A renovação (que roda o provedor de claims, uma função) só acontece quando o perfil mudou.
- Quem fica com o app aberto sem recarregar mantém o perfil antigo até recarregar a página ou o token ser renovado sozinho perto de vencer (até 24 h). Para a mudança valer na hora, peça para a pessoa recarregar a página (F5).

> ⚠️ **Limite: tirar acesso pela API não é instantâneo contra quem age de propósito.** A renovação acima roda **no navegador** da própria pessoa. Quem copiar o token antigo e chamar a API de dados por fora (sem o app) continua com o perfil antigo **até o token vencer (até 24 h)**. Não existe como encurtar a validade do token (o `rayfin.yml` só configura a do *refresh token*) nem como um admin derrubar a sessão de outra pessoa (`signOutAll()` só derruba as sessões de quem chama).
>
> - **Ganhar** acesso (promoção): vale quando a pessoa recarrega a página.
> - **Perder** acesso (rebaixamento, desativação): vale quando a pessoa recarrega a página; com o app aberto sem recarregar, ou contra uso proposital da API por fora, até 24 h.
> - **Gravação** e tabelas com leitura `"funcao"`: valem **na hora** sempre, porque as funções leem o banco a cada chamada.
>
> Tabela em que perder o acesso tem de valer na hora em qualquer caso (salários, dados pessoais): use leitura `"funcao"`.

Ao testar depois de um `npx rayfin up` que muda o provedor, saia e entre de novo (ou use uma janela anônima): o navegador guarda o token antigo.

**Cuidados:**

- o provedor deixa cada login um pouco mais lento, e no cold start das funções pode dar `AUTH_CLAIMS_UNAVAILABLE` (espere e entre de novo);
- o SQL dentro do provedor depende de um recurso que a plataforma libera à parte e "falha fechado": se não estiver ligado no seu tenant, **o login falha para todos** (`AUTH_CLAIMS_FAILED`);
- até 8 claims; `role` e as claims padrão (`sub`, `email`...) são reservadas.

**Desligar (se o login quebrar):** em `rayfin.yml`, `dynamicClaims.enabled: false`, e rode `npx rayfin up --exclude-services functions`. O login volta na hora. Mas, sem a claim, as tabelas com regra `claims.perfil` (o `Produto`) passam a vir **vazias** pela API. Para elas voltarem, mude-as para `leitura: "funcao"` (ou `ler: "todos"` com `@authenticated('read')`) e publique de novo com `npx rayfin up`. O `npm test` aponta quais tabelas precisam mudar quando os dynamic claims estão desligados.

---

## 13. Segredos (senhas, chaves, listas de e-mails)

```
 npx rayfin secret set NOME  ──►  rayfin.yml registra o nome  ──►  função lê ctx.Secrets.NOME
```

```bash
npx rayfin secret set CHAVE_API_CORREIOS    # o CLI pede o valor (não fica no código nem no Git)
npx rayfin secret list                      # lista os nomes (nunca os valores)
```

O `secret set` exige um deploy anterior (o segredo fica guardado no item do Fabric). Ele também registra o nome no `rayfin.yml` e gera `rayfin/functions/src/secrets.generated.ts`. Esse arquivo é o que dá o tipo de `ctx.Secrets.NOME`; não edite à mão.

Na função, leia pelo `ctx.Secrets`:

```typescript
const chave = ctx.Secrets.CHAVE_API_CORREIOS;   // string; lança erro se o segredo não foi definido
```

Para um segredo **opcional** (como o `ADMINS` desta base), use o molde de `function_app.ts`, que não falha quando ele não existe:

```typescript
const admins = segredoOpcional(ctx, "ADMINS");   // "" quando o segredo não foi criado
```

> O `ctx.getSecret("NOME")` antigo está **obsoleto** (deprecated) no Rayfin 2.x. Use `ctx.Secrets`.

**Segredos rodando local:** o host local das funções não recebe os segredos do Fabric. Para testar localmente, ponha o valor em `rayfin/functions/local.settings.json` (gerado pelo `rayfin dev` e fora do Git):

```json
{
  "IsEncrypted": false,
  "Values": {
    "FUNCTIONS_WORKER_RUNTIME": "node",
    "ADMINS": "ana@empresa.com"
  }
}
```

> **Nunca leve um segredo para o navegador** (nem em `src/`, nem num `return` de função). Use-o só dentro da função.

---

## 14. Login e usuário logado

```
 App.jsx abre
    │
 estaLogado()? ──não──► botão "Entrar com o Fabric" ──clique──► entrar() ──► janela de login Microsoft
    │ sim                                                                     │
    ▼                                                                         ▼
 chamar("contexto") ──► { email, perfil, acessos } ──► monta o menu ◄── volta logado
```

- **Aberto pelo portal do Fabric**: entra sozinho (`initEmbeddedAuth`, em `rayfin.js`).
- **Aberto pela App URL ou pelo localhost**: precisa do clique no botão. O navegador bloqueia a janela de login se ela não sair direto de um clique, por isso `entrar()` é chamado no `onClick` sem nenhuma espera antes. A URL tem que estar em `allowedRedirectUris` no `rayfin.yml`.
- **Sair**: `sair()`.
- **Saber quem está logado**:
  - numa tela: `const eu = await chamar("contexto")`, que devolve `{ email, perfil, isAdmin, perfis, acessos }` ([seção 12](#12-perfis-e-permissões)); as telas recebem isso na prop `usuario`;
  - numa função: `c.email` e `await crud.perfilDe(c)`.

---

## 15. Rodar no seu computador

### Dá para rodar sem publicar?

**Sem Docker, não totalmente.** Login, banco e Storage só existem no Fabric, então o app precisa ter sido publicado **uma vez**. Depois disso, o dia a dia é local.

| Comando | Precisa de um deploy antes? | O que roda no seu computador |
| --- | --- | --- |
| `npm run dev` (`rayfin dev`) | **Sim**, um `npx rayfin up --workspace "..."` | Site e host das funções. Login, banco e Storage são os do item publicado |
| `npm test` / `npm run verificar` | Não | As regras do `crud.ts` e das suas funções num SQL emulado, e a checagem de tipos. Sem tela |
| `npm run dev:frontend` | Na prática, sim | Só o site (Vite). Sem o `.env.local` que um deploy gera, não há login nem dados |
| `npx rayfin dev --provider docker` | Não | Tudo, com o backend em contêineres. É **preview**: exige Docker e `RAYFIN_FEATURE_FLAGS=docker-local-dev`. A base não usa nem foi testada com ele |

**O fluxo recomendado:**

1. Publique **uma vez** num workspace de **desenvolvimento** (separado do de produção): `npx rayfin up --workspace "Apps Dev"`.
2. Daí em diante, use `npm run dev`: telas mudam na hora no `localhost`, **sem publicar o site**.
3. Para regras e funções, use `npm test` (sem publicar) e, quando quiser ver no app, `npx rayfin up functions deploy`.

O que o `npm run dev` **ainda mexe no Fabric**, mesmo sem publicar o site:

- aplica no item as mudanças de **tabelas** e de **pastas do Storage** ao iniciar (`--skip-db-apply` pula o banco);
- os **dados** que você cria ou apaga são os **reais** daquele item;
- as **funções** da base são as **publicadas** (o `ctx.sql` só funciona publicado; veja abaixo).

> **Sem nenhum deploy antes, o `npm run dev` cria um item sozinho no "Meu workspace"**, ou seja, publica mesmo assim. Faça o primeiro `up` no workspace certo antes.

### Como o `npm run dev` funciona

```
 npx rayfin up (primeira vez) ──► npm run dev ──► site local (Vite) ──► login, banco, Storage e funções PUBLICADOS
                                       │
                                       └─► também sobe o host local das funções (Core Tools, porta 7071)
```

```bash
npm run dev       # = rayfin dev
```

O que o `rayfin dev` faz (sem Docker):

- usa o backend no **Fabric**: login, banco e Storage são os do app publicado. **Mexer local mexe nos dados reais do app**;
- aplica no Fabric as mudanças de tabelas e pastas do Storage ao iniciar (use `--skip-db-apply` para pular o banco). Reinicie-o depois de mudar uma tabela;
- gera `rayfin/.env` e `.env.local`, escolhe uma porta fixa para este projeto (`VITE_PORT`) e já a cadastra no login do app publicado;
- compila e sobe as funções num host local (Azure Functions Core Tools), com recompilação automática (`build:watch`);
- abre o site com o Vite (`npm run dev:frontend`).

> **Rode `npx rayfin up --workspace "..."` antes do primeiro `npm run dev`.** Sem um deploy registrado, o `rayfin dev` cria um item novo sozinho, no **Meu workspace**, ou no workspace de `RAYFIN_WORKSPACE_ID`.

**Funções locais × publicadas:** o `crud.ts` usa `ctx.sql`, e o SDK só libera o `ctx.sql` numa chamada publicada. No host local ele responde *"Raw SQL access is not available when running locally"*. Por isso esta base manda as chamadas do `npm run dev` para as **funções publicadas** (`FUNCOES_LOCAIS = false` em `src/api/rayfin.js`). Na prática:

- mudou **tela**: aparece na hora no `npm run dev`;
- tabelas com leitura ou gravação **"api"** (ex.: Produtos, Notas) funcionam por inteiro no `npm run dev`: a tela fala direto com a API de dados publicada, sem função no meio;
- mudou **função**: publique com `npx rayfin up functions deploy` e teste no `npm run dev`. Ou cubra a lógica com `npm test`, que roda o `crud.ts` num SQL emulado;
- função **sem** `ctx.sql` (ex.: chama uma API externa): para depurar no host local, ponha `FUNCOES_LOCAIS = true`. As chamadas vão para `/.rayfin/api/<nome>`, que o plugin `rayfinLocalDev()` repassa ao host local. Para depurar no VS Code, use a configuração **Functions: Attach** que o `rayfin dev` cria.

Só o site, sem o host local das funções: `npm run dev:frontend` (depois de um `npm run dev` ou `npx rayfin env --framework vite` ter gerado o `.env.local`).

---

## 16. Testar sem publicar

| Comando | O que confere |
| --- | --- |
| `npm run verificar` | Erros de tipo nas tabelas (`rayfin/`) e nas funções (`rayfin/functions/`) |
| `npm test` | Acha as tabelas como o `rayfin up` acharia, cria um banco SQLite em memória com elas, compila as funções (`crud.ts`, `regras.ts`...) e roda os testes de `ferramentas/testes/`. Confere a **coerência** entre as regras das classes e `entidades.ts`, e testa a camada `dados` (as duas vias) com um cliente falso da API de dados |
| `npm run build` | Se o site compila (antes, o `prebuild` atualiza o `.env.local` com `rayfin env`) |
| `npx rayfin up --dry-run` | Mostra o que o deploy faria, sem compilar, criar item ou publicar |

Como os testes estão organizados:

| Arquivo | O que testa | Num app novo |
| --- | --- | --- |
| `ferramentas/testar.mjs` | Prepara tudo: compila, cria o SQL emulado, os auxiliares, e roda os arquivos abaixo em ordem alfabética | Não mexa |
| `ferramentas/testes/base.mjs` | Infraestrutura: coerência das classes com `entidades.ts`, envelope das respostas, perfil do token, cache de arquivos | **Mantenha** |
| `ferramentas/testes/exemplos.mjs` | O `crud.ts` e a camada `dados` usando `Categoria`, `Produto`, `Nota` e os perfis `operador`/`leitor` | Apague ao remover os exemplos (sem eles, o arquivo é pulado com um aviso) |
| `ferramentas/testes/<seu-app>.mjs` | As suas tabelas e funções | Crie |

Molde de um arquivo de testes (`ferramentas/testes/clientes.mjs`):

```javascript
export default async function ({ assert, crud, funcoes, ctx, admin, erro, teste }) {
  const ana = () => ctx("ana.clientes@empresa.com");   // quem chama (e-mail)
  const leo = () => ctx("leo.clientes@empresa.com");   // não cadastrado: recebe o PERFIL_PADRAO

  await teste("operador cadastra cliente; leitor não grava", async () => {
    await crud.salvar(admin(), "Usuario", { Email: "ana.clientes@empresa.com", Perfil: "operador" });
    const novo = await crud.salvar(ana(), "Cliente", { Nome: "Teste" });
    assert.equal(novo.Ativo, true);                         // confere um valor
    await erro(crud.salvar(ana(), "Cliente", {}), 400);     // confere que dá erro 400
    await erro(crud.salvar(leo(), "Cliente", { Nome: "X" }), 403);
  });
}
```

- O que cada arquivo recebe: `assert`, `crud`, `funcoes` (todos os módulos de `rayfin/functions/src`: `funcoes.regras`...), `ENTIDADES`, `PERFIS`, `ctx(email)`, `admin()` (está no `ADMINS` do teste), `erro(promessa, status)`, `teste(nome, fn)`, `pular(motivo)`, `criarDados`, `clienteFalso` e `ErroApiFalso` (para testar a camada `dados` sem a API de verdade).
- Todos os arquivos usam o **mesmo banco emulado**, na ordem alfabética. Use e-mails próprios em cada arquivo para não colidir com cadastros de outro (a tabela Usuarios não aceita e-mail repetido).
- Teste também o **acesso negado** (403), não só o caminho feliz.

O que **não** dá para testar sem publicar: login, Storage, a chamada real das funções com `ctx.sql` e a API de dados de verdade (as regras das classes rodando no Fabric). Teste esses publicados, pela App URL ou com `npm run dev`.

---

## 17. Publicar atualizações

```bash
npm test                  # backend ok?
npx rayfin up --dry-run
npx rayfin up
```

| Mudou... | Comando |
| --- | --- |
| Só telas (`src/`) | `npx rayfin up staticapp deploy` (exige um `up` completo antes; não aplica mudança de `assetAccess`) |
| Só o código de funções que já existem | `npx rayfin up functions deploy` |
| Só tabelas (`rayfin/data`) | `npx rayfin up db apply` |
| Só pastas do Storage (`rayfin/storage`) | `npx rayfin up storage apply` |
| Função **nova**, `rayfin.yml` ou mais de uma parte | `npx rayfin up` |

Na dúvida, rode `npx rayfin up`: ele publica tudo.

---

## 18. Limites

| O quê | Limite |
| --- | --- |
| Tempo de uma função | 250 s: teto do host do Fabric, segundo o SDK (`timeoutMs` é limitado a ele). O Microsoft Learn cita 240 s; conte com cerca de 4 minutos |
| Dados enviados a uma função | 4 MB somados, segundo a documentação das User Data Functions (o Learn avisa que isso ainda não foi confirmado no Rayfin). Arquivos não passam pelas funções: vão direto ao Storage |
| Pacote das funções | 30 MB (ZIP) |
| Site publicado | ZIP de até 100 MB |
| Upload na pasta `arquivos` | 25 MB por arquivo (`maxSize` da classe) |
| Resultado do `ctx.sql` | Teto de linhas e de tamanho; passou, dá erro |

---

## 19. Erros comuns

| Erro | Causa e solução |
| --- | --- |
| `No entity classes found` | Faltou `export` ou `@entity()` na classe, ou `rayfin/tsconfig.json` sem `"experimentalDecorators": false`. Rode `npm test` para ver as tabelas encontradas |
| `npm test` quebra depois de trocar os perfis ou remover os exemplos | Os testes das tabelas de exemplo ficam em `ferramentas/testes/exemplos.mjs`: apague esse arquivo e escreva os seus ([seção 16](#16-testar-sem-publicar)) |
| `TS2835` ao compilar `rayfin/` | Import relativo sem `.js` (ex.: `'./Cliente'` → `'./Cliente.js'`) |
| `npm install` avisa `EBADENGINE` ou o CLI recusa a versão do Node | Use o Node 24 (veja a [seção 0](#0-requisitos-e-versões)) |
| npm 12 avisa `install-scripts ... blocked` | Um pacote novo precisa rodar script de instalação. Confira com `npm install-scripts ls` e aprove com `npm install-scripts approve <pacote>` |
| `Static hosting requires Rayfin CLI version ... or later` | O CLI que rodou o `up` é antigo. Use o do projeto (`npx rayfin --version`) e remova um CLI global antigo com `npm uninstall -g @microsoft/rayfin-cli` |
| `npx` falha na pasta | O caminho tem `&`. Use `npm run rayfin -- <comando>` |
| Deploy falha gerando o GraphQL | Algum `@text()` está sem `max` |
| "A tabela X não existe no banco" | `tabela:` errado em `entidades.ts` (veja os nomes no `npm test`), ou faltou o `up` |
| "Tabela não liberada no CRUD: X" | `entidade:` em `telas.js` ou em `crud.*("X")` diferente da chave em `entidades.ts` |
| "Função desconhecida: X" | Nome errado em `chamar("X")`, ou a função nova não foi publicada com `npx rayfin up` |
| Teste "coerência" falha no `npm test` | A regra da classe não combina com `entidades.ts`. A mensagem diz o quê; o caso mais comum é uma classe de tabela gravada por função liberando `create`/`update`/`delete`. Veja a [seção 4](#4-criar-uma-tabela-nova-fluxo-completo), passo ③ |
| "A tabela X é gravada pela API de dados, não pelas funções" | A tabela tem `gravacao: "api"`. Grave com `dados.salvar` (não com `crud.salvar`/`chamar("crudSalvar")`) |
| `403` ao gravar ou ler uma tabela da via API | A regra da classe barrou (ex.: o `dono_id` não é o de quem está logado) |
| Lista da via API vem vazia, mas há dados no banco | A regra de leitura da classe filtra as linhas (ex.: só as próprias), ou a classe não tem `read` |
| `Raw SQL access is not available when running locally` | A chamada foi para o host local (`FUNCOES_LOCAIS = true`) numa função que usa `ctx.sql`. Volte para `false` ([seção 15](#15-rodar-no-seu-computador)) |
| `502` nas funções no `npm run dev` | `FUNCOES_LOCAIS = true` e o host local das funções parou. Reinicie o `npm run dev` |
| `404` no `up functions deploy` | As funções não estão ligadas no item publicado. Rode um `npx rayfin up` completo |
| Função dá `WorkloadException/NotFound` | O nome começa com `admin`. Renomeie |
| Campo novo não grava (fica vazio) | O campo não está em `entidades.ts` (o CRUD ignora campos desconhecidos) |
| Campo novo não aparece na tela | O campo não está em `telas.js` (ou falta `naLista: true` para virar coluna) |
| `up` recusa por perda de dados | Você removeu ou renomeou coluna ou tabela. Veja a [seção 5](#5-mudar-uma-tabela-que-já-existe) |
| Login fora do portal não volta | A URL não está em `allowedRedirectUris` |
| Janela de login não abre (bloqueada) | `entrar()` não foi chamado direto num clique |
| Usuário não abre o app | Falta a permissão **Executar e interagir** no item |
| Troquei o perfil de alguém e a pessoa ainda vê (ou ainda não vê) uma tabela | Tabela lida pela API com `claims.perfil`: o app renova o token quando a pessoa abre ou recarrega a página. Peça para ela recarregar (F5) ([troca de perfil e o token](#troca-de-perfil-e-o-token)) |
| Tela de uma tabela lida pela API vem vazia, sem erro | A regra da classe barrou a leitura: perfil do token fora da regra, token antigo (saia e entre de novo) ou dynamic claims desligados |
| Login falha com `AUTH_CLAIMS_FAILED` / `AUTH_CLAIMS_INVALID_OUTPUT` | O provedor de dynamic claims falhou (ou o SQL nele não está liberado no tenant). Desligue: `dynamicClaims.enabled: false` + `npx rayfin up --exclude-services functions` ([seção 12](#12-perfis-e-permissões)) |
| `AUTH_CLAIMS_UNAVAILABLE` no login | Cold start das funções. Espere 1–2 min e entre de novo |
| Ninguém é administrador | Rode `npx rayfin secret set ADMINS` (depois do primeiro `up`) |
| "Seu usuário não tem acesso a este app" | Não cadastrado com `PERFIL_PADRAO = null`, cadastro inativo, ou perfil que saiu de `PERFIS`. Um admin cadastra ou corrige na tela Usuários |
| 'O perfil "x" não tem permissão para esta ação' | O perfil não está em `ler`/`gravar` da tabela (ou em `exigirPerfil`). Ajuste `entidades.ts` se ele devia poder |
| Tela some do menu | O perfil não pode ler a entidade da tela (`ler` em `entidades.ts`) ou não está em `perfis` da tela |
| Data aparece com horas a menos ou a mais | É o fuso: `dataHora` vem em UTC e a tela mostra no horário local. Para um dia sem hora, use o tipo `data` |

---

## 20. Tabela de tipos (cola)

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
| Data (só o dia) | `@date({ optional: true }) Data?: Date;` | `{ tipo: "data" }` → `"2027-01-31"` | `tipo: "data"` |
| Data e hora | `@date({ optional: true }) Inicio?: Date;` | `{ tipo: "dataHora" }` → ISO em UTC | `tipo: "dataHora"` (mostra no horário local) |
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
| `somenteLeitura: true` | Só na lista, fora do formulário |
| `opcoes: "perfis"` | Num `selecao`, as opções são os perfis do backend |
| `perfis: [...]` (na tela) | Só esses perfis veem a tela no menu (o admin sempre vê) |

Para um campo **obrigatório no banco**, tire `optional: true` da classe e o `?` do nome (ex.: `Nome!: string`).
