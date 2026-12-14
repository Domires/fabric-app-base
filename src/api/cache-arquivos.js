// CACHE DOS ARQUIVOS DO STORAGE NO NAVEGADOR (Cache API): baixa cada arquivo uma vez só.
// Seguro porque um arquivo nunca muda: o caminho tem um uuid e a pasta não libera "update"
// (rayfin/storage/Arquivos.ts). Se um dia liberar, este cache deixa de ser seguro.
//
// - sobrevive a recarregar a página e vale para todas as abas do app;
// - limite de tamanho: passando dele, descarta os arquivos usados há mais tempo;
// - sair() do app apaga tudo (computador compartilhado);
// - sem Cache API (navegador antigo, página fora de https/localhost) não guarda nada e o app segue normal.
// Sem imports, para os testes (ferramentas/testar.mjs) rodarem com um cache falso.

/**
 * @param {object} [op]
 * @param {CacheStorage} [op.caches]  padrão: o do navegador
 * @param {Storage} [op.indice]  onde fica o tamanho e o último uso de cada arquivo (padrão: localStorage)
 * @param {string} [op.nome]  nome do cache
 * @param {number} [op.limiteBytes]  tamanho máximo do cache (padrão 200 MB)
 */
export function criarCacheArquivos({
  caches = globalThis.caches,
  indice = globalThis.localStorage,
  nome = "arquivos-v1",
  limiteBytes = 200 * 1024 * 1024,
} = {}) {
  const ativo = !!caches && !!indice;
  const chaveIndice = `${nome}:indice`;
  // a Cache API exige um endereço http(s) como chave; ".invalid" nunca é acessado de verdade
  const chave = (caminho) => `https://cache-arquivos.invalid/${encodeURIComponent(caminho)}`;
  const lerIndice = () => {
    try {
      return JSON.parse(indice.getItem(chaveIndice) || "{}");
    } catch {
      return {};
    }
  };
  const gravarIndice = (i) => {
    try {
      indice.setItem(chaveIndice, JSON.stringify(i));
    } catch {
      // sem espaço no localStorage: o cache continua, só o controle de tamanho fica aproximado
    }
  };
  // gravações em fila, para dois arquivos guardados ao mesmo tempo não sobrescreverem o índice um do outro
  let fila = Promise.resolve();
  const emFila = (tarefa) => (fila = fila.then(tarefa, tarefa));

  return {
    /** Blob guardado do arquivo, ou null se não está no cache. Nunca lança erro. */
    async ler(caminho) {
      if (!ativo) return null;
      try {
        const r = await (await caches.open(nome)).match(chave(caminho));
        if (!r) return null;
        const blob = await r.blob();
        emFila(() => {
          const i = lerIndice();
          if (i[caminho]) {
            i[caminho].uso = Date.now();
            gravarIndice(i);
          }
        });
        return blob;
      } catch {
        return null;
      }
    },

    /** Guarda o arquivo e descarta os usados há mais tempo se passar do limite. Nunca lança erro. */
    guardar(caminho, blob) {
      if (!ativo || !blob || blob.size > limiteBytes) return Promise.resolve();
      return emFila(async () => {
        try {
          const cache = await caches.open(nome);
          await cache.put(chave(caminho), new Response(blob, { headers: { "Content-Type": blob.type || "application/octet-stream" } }));
          const i = lerIndice();
          i[caminho] = { tamanho: blob.size, uso: Date.now() };
          let total = Object.values(i).reduce((s, x) => s + (x.tamanho || 0), 0);
          for (const [c, info] of Object.entries(i).sort((a, b) => a[1].uso - b[1].uso)) {
            if (total <= limiteBytes) break;
            if (c === caminho) continue;
            await cache.delete(chave(c));
            total -= info.tamanho || 0;
            delete i[c];
          }
          gravarIndice(i);
        } catch {
          // cheio ou indisponível: só não guarda
        }
      });
    },

    /** Apaga o cache inteiro (chamado no sair()). */
    async limpar() {
      if (!ativo) return;
      await fila;
      try {
        await caches.delete(nome);
        indice.removeItem(chaveIndice);
      } catch {
        // indisponível: nada a apagar
      }
    },
  };
}
