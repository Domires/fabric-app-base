# Fabric App Base

Projeto base para Microsoft Fabric Apps (Rayfin 2.1, preview). Ele já traz:

- **login** com a conta Microsoft (Entra ID);
- **tabelas** no banco SQL do app;
- **CRUD genérico**: listar com busca, filtro e páginas, criar, alterar e excluir;
- **perfis** (administrador e usuário);
- **upload** de imagens e arquivos.

Copie esta pasta para começar um app novo.

> **Passo a passo de cada funcionalidade** (tabela nova, listar, gravar, função própria, tela própria, upload, permissões, deploy), com fluxo e código completos: veja **[GUIA.md](GUIA.md)**.

| Parte | Onde fica |
| --- | --- |
| Tabelas do banco | `rayfin/data/*.ts` (uma classe por tabela) |
| Pasta de arquivos (Storage) | `rayfin/storage/Arquivos.ts` |
| Backend (funções) | `rayfin/functions/src/function_app.ts` (registro), `crud.ts` (regras), `entidades.ts` (tabelas liberadas) |
| Site (React) | `src/App.jsx`, `src/telas.js` (telas), `src/components/CrudTela.jsx` (tela genérica) |
| Ligação do site com o Fabric | `src/api/rayfin.js` (`entrar`, `chamar`, `crud`, `arquivos`) |
| Configuração do item | `rayfin/rayfin.yml` |
| Testes sem deploy | `ferramentas/testar.mjs` (`npm test`) |

O caminho de uma chamada: **tela** → `crud.salvar()` em `src/api/rayfin.js` → **função** `crudSalvar` no Fabric → `crud.ts` (perfil e validação) → **banco** (`ctx.sql`).

## Exemplos que já vêm prontos

| Tabela | Quem lê | Quem grava | Mostra como fazer |
| --- | --- | --- | --- |
| `Categoria` | Todos | Só administradores | Cadastro simples e campo único |
| `Produto` | Todos | Qualquer um cria; altera e exclui só quem criou ou um admin | Texto, número, inteiro, data, lista fixa, sim/não, relação, foto e anexo |
| `Usuario` | Só administradores | Só administradores | Perfis (`admin`/`usuario`) |

## Começar um projeto novo

1. Copie a pasta **sem** os dados do deploy (no PowerShell, na Área de Trabalho):
   ```powershell
   robocopy fabric-app-base meu-app /E /XD node_modules .temp dist /XF .env .deployments.json .env.local
   cd meu-app
   ```
   Nunca leve `rayfin/.deployments.json` para a cópia. Se ele for junto, o deploy do projeto novo cai no item do projeto antigo.
2. Em `rayfin/rayfin.yml`, troque `id` (nome do item no workspace, sem espaços) e `name`.
3. Em `package.json`, troque `name`.
4. Instale (as dependências das funções vêm junto):
   ```bash
   npm install
   ```
5. Confira que tudo compila e que os testes passam:
   ```bash
   npm run verificar
   npm test
   ```

## Primeiro deploy

```bash
npx rayfin login
npx rayfin up --dry-run --workspace "Nome do Workspace"   # valida sem publicar
npx rayfin up --workspace "Nome do Workspace"             # cria o item: banco, Storage, funções e site
npx rayfin secret set ADMINS                              # e-mails dos administradores, separados por ;
npx rayfin up                                             # publica de novo para as funções verem o segredo
```

Depois:

1. Copie a **App URL** mostrada no fim do `up` para `allowedRedirectUris` no `rayfin/rayfin.yml` e rode `npx rayfin up`. Sem isso, o login fora do portal não volta para o app.
2. Para dar acesso às pessoas: no portal, abra o item do app, clique em **Compartilhar** e escolha a permissão **Executar e interagir**. Membros do workspace já têm acesso.
3. Abra o app pelo portal (entra sozinho) ou pela App URL (botão "Entrar com o Fabric").

Para ver as tabelas, abra o item do app e entre em **SQL Database**. O banco é um item filho do app, não aparece solto no workspace.

## Publicar atualizações

```bash
npm test                  # backend ok?
npx rayfin up --dry-run
npx rayfin up
```

Comandos que publicam só uma parte:

| Mudou só... | Comando |
| --- | --- |
| Telas | `npx rayfin up staticapp deploy` |
| Código das funções | `npx rayfin up functions deploy` |
| Tabelas | `npx rayfin up db apply` |
| `rayfin.yml`, segredos, função nova, ou mais de uma parte | `npx rayfin up` |

## Adicionar uma tabela (exemplo: Cliente)

1. **`rayfin/data/Cliente.ts`**:
   ```typescript
   import { entity, authenticated, uuid, text, boolean } from '@microsoft/rayfin-core';

   @entity()
   @authenticated('read')
   export class Cliente {
     @uuid() id!: string;
     @text({ max: 200 }) Nome!: string;
     @text({ max: 320, optional: true }) Email?: string;
     @boolean({ optional: true, default: true }) Ativo?: boolean;
     @text({ max: 40, optional: true }) created_date?: string;
     @text({ max: 40, optional: true }) updated_date?: string;
     @text({ max: 320, optional: true }) created_by?: string;
   }
   ```
   Todo `@text` precisa de `max`. As três últimas colunas são obrigatórias para o CRUD genérico.
2. **`rayfin/data/schema.ts`**: acrescente `Cliente` no tipo e na lista.
3. **`rayfin/functions/src/entidades.ts`**: libere a tabela. O nome da tabela é o plural que o Rayfin gera, e `npm test` mostra os nomes reais.
   ```typescript
   Cliente: {
     tabela: "Clientes", ler: "todos", gravar: "admin", ordem: "Nome", busca: ["Nome", "Email"],
     campos: {
       Nome: { tipo: "texto", max: 200, obrigatorio: true },
       Email: { tipo: "texto", max: 320, minusculas: true },
       Ativo: { tipo: "booleano", padrao: true },
     },
   },
   ```
4. **`src/telas.js`**: crie a tela.
   ```javascript
   { id: "clientes", titulo: "Clientes", entidade: "Cliente", campos: [
     { nome: "Nome", tipo: "texto", obrigatorio: true, naLista: true },
     { nome: "Email", rotulo: "E-mail", tipo: "texto", naLista: true },
     { nome: "Ativo", tipo: "booleano", padrao: true, naLista: true },
   ] },
   ```
5. Valide e publique: `npm test` e `npx rayfin up`.

Mudar tabelas depois:

| Mudança | Risco | Como fazer |
| --- | --- | --- |
| Tabela nova, coluna opcional nova, aumentar `max` | Seguro | Basta o `npx rayfin up` |
| Coluna obrigatória nova numa tabela com dados | Pode falhar | Crie como `optional`, preencha os dados e só depois torne obrigatória |
| Renomear ou remover coluna ou tabela | **Perde os dados** | O deploy recusa; só passa com `npx rayfin up db apply --force` |

## Usar o CRUD numa tela própria

```javascript
import { crud, arquivos, chamar } from "./api/rayfin";

const { itens, temMais } = await crud.listar("Produto", { busca: "caneta", filtros: { Ativo: true }, ordem: "Nome", pagina: 0, tamanho: 50 });
const produto = await crud.obter("Produto", id);
const novo = await crud.salvar("Produto", { Nome: "Caneta", Preco: 2.5 });  // sem id = cria
await crud.salvar("Produto", { id: novo.id, Preco: 3 });                    // com id = altera só o que veio
await crud.excluir("Produto", novo.id);

const ref = await arquivos.enviar(arquivoDoInput);     // "fabric://arquivos/..." -> grave no registro
const url = await arquivos.url(ref);                   // para <img src={url}>

const eu = await chamar("contexto");                   // { email, isAdmin }
```

Erros chegam como exceção com a mensagem do servidor (`e.message`) e o status (`e.status`: 400 dado inválido, 403 sem permissão, 404 não encontrado, 409 repetido).

## Criar uma função própria (regra que não é CRUD)

Em `rayfin/functions/src/function_app.ts`:

```typescript
udf.func(
  "relatorioPorCategoria",
  async (dados: string, ctx: Ctx): Promise<string> =>
    crud.executar(async () => {
      const c = contexto(ctx);
      const r = await c.sql.query(
        `SELECT c.[Nome] AS Categoria, COUNT(*) AS Quantidade
           FROM [dbo].[Produtos] p JOIN [dbo].[Categorias] c ON c.[id] = p.[categoria_id]
          GROUP BY c.[Nome] ORDER BY c.[Nome]`,
      );
      return r.rows.map(([Categoria, Quantidade]) => ({ Categoria, Quantidade }));
    }),
  [],
);
```

No site: `const linhas = await chamar("relatorioPorCategoria");`. Publique com `npx rayfin up` (uma função nova precisa do `up` completo).

Regras das funções:
- Nome em camelCase e único. **Nunca comece com `admin`**: no Fabric, essas funções falham com `WorkloadException/NotFound`.
- Valores entram no SQL sempre como `@parametro`.
- Limites: 240 segundos por chamada e 4 MB de dados. Os arquivos não passam pelas funções: vão direto ao Storage.

## Perfis e acesso

- **Administrador**: o e-mail está no segredo `ADMINS`, ou o usuário está na tela Usuários com perfil `admin` e ativo.
- **Usuário**: qualquer outra pessoa com acesso ao item no Fabric.
- Em `entidades.ts`, cada tabela diz quem lê (`ler: "todos" | "admin"`) e quem grava (`gravar: "todos" | "admin" | "dono"`).
- A tabela `Usuario` é usada para saber quem é admin. Não a remova de `entidades.ts`.

## Arquivos (Storage)

- O upload vai direto do navegador para a pasta `arquivos`, com até 25 MB por arquivo. O registro guarda só a referência `fabric://arquivos/<mês>/<uuid>__nome`.
- Excluir um registro não apaga o arquivo (a pasta não tem permissão de exclusão pelo navegador).
- **Nunca remova `rayfin/storage/Arquivos.ts`**: isso apaga a pasta e todos os arquivos.

## Desenvolver as telas no seu computador

As funções, o banco e o Storage só existem no Fabric. Faça o primeiro `npx rayfin up`, que gera o `.env.local`, e depois:

```bash
npm run dev     # http://localhost:5173, usando o app publicado
```

Isso exige `http://localhost:5173` em `allowedRedirectUris` (já vem no `rayfin.yml`). Mudou função ou tabela? Rode `npx rayfin up` antes de testar.

## Problemas comuns

| Problema | Solução |
| --- | --- |
| `No entity classes found` | `rayfin/tsconfig.json` precisa de `"experimentalDecorators": false`; a classe precisa de `export` e `@entity()`; rode `npm test`, que mostra as tabelas encontradas |
| Deploy falha gerando o GraphQL | Algum `@text()` está sem `max` |
| "A tabela X não existe no banco" | Nome errado em `entidades.ts` (veja os nomes no `npm test`), ou faltou `npx rayfin up` |
| Login fora do portal não volta ao app | App URL ausente em `allowedRedirectUris` |
| Usuário não abre o app | Falta a permissão **Executar e interagir** no item |
| Ninguém é administrador | Rode `npx rayfin secret set ADMINS` e depois `npx rayfin up` |
| `npx` falha na pasta | O caminho tem `&`. Use `npm run rayfin -- <comando>` |

Documentação completa do Rayfin, instalada junto: `node_modules/@microsoft/rayfin-guide/assets/docs`.
