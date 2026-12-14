// Ligação do site com o Fabric App: login, funções (backend), API de dados e arquivos (Storage).
// Copie igual em todo projeto. As telas usam: entrar, sair, estaLogado, chamar, arquivos,
// e "dados" (src/api/dados.js), que lê e grava pela função ou pela API de dados conforme a tabela.
import { RayfinClient, resolveRayfinConfig } from "@microsoft/rayfin-client";
import { browserSession } from "@microsoft/rayfin-auth";
import { ensureSignedInWithFabric, initEmbeddedAuth } from "@microsoft/rayfin-auth-provider-fabric";
import { dataService } from "@microsoft/rayfin-data";
import { functionsService } from "@microsoft/rayfin-functions";
import { resolveRayfinFunctionsBaseUrl } from "@microsoft/rayfin-local-dev";
import { storageService } from "@microsoft/rayfin-storage";
import { criarCacheArquivos } from "./cache-arquivos.js";
import { alinharPerfilDoToken as alinharPerfil } from "./perfil-token.js";

export class ErroApi extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const env = import.meta.env;

// Onde rodam as funções no "npm run dev":
// - false (padrão): nas funções PUBLICADAS no Fabric. Necessário nesta base, porque o crud.ts usa ctx.sql,
//   e o SDK só libera ctx.sql numa chamada publicada (no host local ele responde
//   "Raw SQL access is not available when running locally").
// - true: no host local que o "rayfin dev" sobe (porta 7071), para depurar funções que NÃO usam ctx.sql.
// No site publicado este valor não muda nada.
const FUNCOES_LOCAIS = false;

let pronto = null;
let conexao = null; // { client, opcoes } depois que iniciar() termina

// Cria o cliente uma vez. Publicado: URL e chave vêm do rayfin.config.json do próprio site.
// Em "npm run dev": do .env.local que o "rayfin dev" gera.
function iniciar() {
  pronto ??= (async () => {
    const { baseUrl, publishableKey, runtimeConfig } = await resolveRayfinConfig({
      apiUrl: env.VITE_RAYFIN_API_URL,
      publishableKey: env.VITE_RAYFIN_PUBLISHABLE_KEY,
      workspaceId: env.VITE_FABRIC_WORKSPACE_ID,
      itemId: env.VITE_FABRIC_ITEM_ID,
      portalUrl: env.VITE_FABRIC_PORTAL_URL,
      tenantId: env.VITE_FABRIC_TENANT_ID,
    });
    if (!baseUrl || !publishableKey) throw new ErroApi(0, 'App sem configuração do Fabric. Rode "npx rayfin up".');
    const client = RayfinClient.create({
      baseUrl,
      publishableKey,
      runtimeConfig,
      // undefined = funções publicadas. resolveRayfinFunctionsBaseUrl() só devolve um endereço no "npm run dev"
      // (rota /.rayfin/api/... do Vite, repassada ao host local); no build publicado devolve undefined.
      functionsBaseUrl: FUNCOES_LOCAIS ? resolveRayfinFunctionsBaseUrl() : undefined,
      auth: browserSession({ storage: true }),
      services: { data: dataService(), functions: functionsService(), storage: storageService() },
    });
    const opcoes = {
      workspaceId: runtimeConfig.workspaceId,
      projectId: runtimeConfig.itemId,
      fabricPortalUrl: runtimeConfig.portalUrl || "https://app.fabric.microsoft.com",
      tenantId: runtimeConfig.tenantId,
      returnOrigin: window.location.origin,
    };
    // aberto dentro do portal do Fabric: entra sozinho (devolve null fora do portal ou se falhar)
    await initEmbeddedAuth(client.auth, opcoes).catch((e) => console.warn("login embutido falhou:", e));
    return (conexao = { client, opcoes });
  })();
  pronto.catch(() => (pronto = null));
  return pronto;
}

/** Cliente pronto e id de quem está logado (o mesmo claims.sub das regras das classes). Usado por src/api/dados.js. */
export async function conexaoDados() {
  const { client } = await iniciar();
  return { client, usuarioId: client.auth.getSession?.()?.user?.id ?? "" };
}

// ---------- login ----------

export async function estaLogado() {
  const { client } = await iniciar();
  return !!client.auth.getSession?.()?.isAuthenticated;
}

/**
 * Fora do portal: chame direto no onClick de um botão (abre a janela de login do Fabric).
 * O navegador só deixa abrir a janela quando ela sai do clique sem espera antes,
 * por isso o cliente já pronto é usado sem "await".
 */
export function entrar() {
  if (!conexao) return iniciar().then(({ client, opcoes }) => ensureSignedInWithFabric(client.auth, opcoes));
  return ensureSignedInWithFabric(conexao.client.auth, conexao.opcoes);
}

export async function sair() {
  await cacheArquivos.limpar(); // não deixa arquivos do app no computador
  const { client } = await iniciar();
  await client.auth.signOut().catch(() => {});
  window.location.reload();
}

/**
 * Claims do token de quem está logado (sub, email, role... e as dos dynamic claims, como "perfil").
 * Toda claim personalizada chega como texto. null se não houver sessão.
 */
export async function lerClaims() {
  const { client } = await iniciar();
  return client.auth.getClaims().catch(() => null);
}

/** Renova o token se o perfil dele não é o atual (dynamic claims). Ver src/api/perfil-token.js. */
export async function alinharPerfilDoToken(perfilAtual) {
  const { client } = await iniciar();
  return alinharPerfil(client.auth, perfilAtual);
}

// ---------- funções ----------

/** Chama uma função do backend (rayfin/functions) e devolve "data". Erros viram ErroApi com a mensagem do servidor. */
export async function chamar(nome, dados = {}) {
  const { client } = await iniciar();
  const fn = client.functions[nome];
  if (!fn) throw new ErroApi(404, `Função desconhecida: ${nome}`);
  let saida;
  try {
    saida = await fn.invoke({ dados: JSON.stringify(dados) }, { timeoutMs: 240_000 });
  } catch (e) {
    throw new ErroApi(Number(e?.status) || 0, e?.message || "Sem conexão com o servidor.");
  }
  const r = typeof saida === "string" ? JSON.parse(saida) : saida;
  if (!r?.ok) throw new ErroApi(r?.status || 500, r?.message || "Erro no servidor.");
  return r.data;
}

/** CRUD genérico: as tabelas liberadas estão em rayfin/functions/src/entidades.ts. */
/** CRUD só pelas funções (ignora a via configurada). Nas telas, prefira "dados" (src/api/dados.js). */
export const crud = {
  listar: (entidade, opcoes = {}) => chamar("crudListar", { entidade, ...opcoes }),
  obter: (entidade, id) => chamar("crudObter", { entidade, id }),
  salvar: (entidade, registro) => chamar("crudSalvar", { entidade, registro }),
  excluir: (entidade, id) => chamar("crudExcluir", { entidade, id }),
};

// ---------- arquivos (Storage, pasta "arquivos") ----------

const PREFIXO = "fabric://arquivos/";
const limparNome = (n) =>
  String(n || "arquivo")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^\w.-]+/g, "_")
    .slice(-100);
const urls = new Map(); // referência -> endereço blob: (na memória da aba)
const cacheArquivos = criarCacheArquivos(); // no navegador: sobrevive à recarga (src/api/cache-arquivos.js)

export const arquivos = {
  /** Tamanho máximo de um arquivo, igual ao maxSize de rayfin/storage/Arquivos.ts. */
  tamanhoMaximo: 25 * 1024 * 1024,

  /** Envia um File e devolve a referência para gravar no registro (fabric://arquivos/...). */
  async enviar(arquivo) {
    if (arquivo.size > arquivos.tamanhoMaximo) throw new ErroApi(413, "Arquivo maior que 25 MB.");
    const { client } = await iniciar();
    const caminho = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}__${limparNome(arquivo.name)}`;
    await client.storage.arquivos.upload(caminho, arquivo, { contentType: arquivo.type || "application/octet-stream" });
    cacheArquivos.guardar(caminho, arquivo); // mostrar logo depois não baixa de novo
    return PREFIXO + caminho;
  },

  /**
   * Converte a referência num endereço local (blob:) para <img src> ou link.
   * Procura na memória da aba, depois no cache do navegador; só baixa do Storage se não achar.
   */
  url(ref) {
    if (!String(ref || "").startsWith(PREFIXO)) return Promise.resolve(ref || null);
    if (!urls.has(ref)) {
      const p = (async () => {
        const caminho = ref.slice(PREFIXO.length);
        let blob = await cacheArquivos.ler(caminho);
        if (!blob) {
          const { client } = await iniciar();
          const r = await client.storage.arquivos.download(caminho);
          blob = await new Response(r.stream).blob();
          if (r.contentType) blob = new Blob([blob], { type: r.contentType });
          cacheArquivos.guardar(caminho, blob);
        }
        return URL.createObjectURL(blob);
      })();
      p.catch(() => urls.delete(ref));
      urls.set(ref, p);
    }
    return urls.get(ref);
  },

  /** Nome original do arquivo a partir da referência. */
  nome: (ref) => String(ref || "").split("/").pop().replace(/^[0-9a-f-]{36}__/, ""),
};
