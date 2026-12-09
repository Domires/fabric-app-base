// Ligação do site com o Fabric App: login, funções (backend) e arquivos (Storage).
// Copie igual em todo projeto. As telas usam só: entrar, sair, estaLogado, chamar, crud e arquivos.
import { RayfinClient, resolveRayfinConfig } from "@microsoft/rayfin-client";
import { browserSession } from "@microsoft/rayfin-auth";
import { ensureSignedInWithFabric, initEmbeddedAuth } from "@microsoft/rayfin-auth-provider-fabric";
import { functionsService } from "@microsoft/rayfin-functions";
import { storageService } from "@microsoft/rayfin-storage";

export class ErroApi extends Error {
  constructor(status, message) {
    super(message);
    this.status = status;
  }
}

const env = import.meta.env;
let pronto = null;

// Cria o cliente uma vez. Publicado: URL e chave vêm do rayfin.config.json do próprio site.
// Em "npm run dev": do .env.local que o "rayfin up" gera.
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
      auth: browserSession({ storage: true }),
      services: { functions: functionsService(), storage: storageService() },
    });
    const opcoes = {
      workspaceId: runtimeConfig.workspaceId,
      projectId: runtimeConfig.itemId,
      fabricPortalUrl: runtimeConfig.portalUrl || "https://app.fabric.microsoft.com",
      tenantId: runtimeConfig.tenantId,
      returnOrigin: window.location.origin,
    };
    // aberto dentro do portal do Fabric: entra sozinho
    await initEmbeddedAuth(client.auth, opcoes).catch((e) => console.warn("login embutido falhou:", e));
    return { client, opcoes };
  })();
  pronto.catch(() => (pronto = null));
  return pronto;
}

// ---------- login ----------

export async function estaLogado() {
  const { client } = await iniciar();
  return !!client.auth.getSession?.()?.isAuthenticated;
}

/** Fora do portal: chame num clique (abre a aba de login do Fabric). */
export async function entrar() {
  const { client, opcoes } = await iniciar();
  await ensureSignedInWithFabric(client.auth, opcoes);
}

export async function sair() {
  const { client } = await iniciar();
  await client.auth.signOut().catch(() => {});
  window.location.reload();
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
const urls = new Map();

export const arquivos = {
  /** Envia um File e devolve a referência para gravar no registro (fabric://arquivos/...). */
  async enviar(arquivo) {
    if (arquivo.size > 25 * 1024 * 1024) throw new ErroApi(413, "Arquivo maior que 25 MB.");
    const { client } = await iniciar();
    const caminho = `${new Date().toISOString().slice(0, 7)}/${crypto.randomUUID()}__${limparNome(arquivo.name)}`;
    await client.storage.arquivos.upload(caminho, arquivo, { contentType: arquivo.type || "application/octet-stream" });
    return PREFIXO + caminho;
  },

  /** Converte a referência num endereço local (blob:) para <img src> ou link. */
  url(ref) {
    if (!String(ref || "").startsWith(PREFIXO)) return Promise.resolve(ref || null);
    if (!urls.has(ref)) {
      const p = (async () => {
        const { client } = await iniciar();
        const r = await client.storage.arquivos.download(ref.slice(PREFIXO.length));
        const blob = await new Response(r.stream).blob();
        return URL.createObjectURL(r.contentType ? new Blob([blob], { type: r.contentType }) : blob);
      })();
      p.catch(() => urls.delete(ref));
      urls.set(ref, p);
    }
    return urls.get(ref);
  },

  /** Nome original do arquivo a partir da referência. */
  nome: (ref) => String(ref || "").split("/").pop().replace(/^[0-9a-f-]{36}__/, ""),
};
