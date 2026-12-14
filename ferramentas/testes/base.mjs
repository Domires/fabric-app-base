// Testes da INFRAESTRUTURA da base: valem para qualquer app copiado dela, com quaisquer tabelas e perfis.
// Não dependem das tabelas de exemplo. Mantenha este arquivo nos apps novos.
export default async function ({ assert, crud, ENTIDADES, vias, sql, raiz, path, readFileSync, alinharPerfilDoToken, criarCacheArquivos, teste }) {
  await teste("envelope { ok, data } / { ok: false, status, message }", async () => {
    assert.deepEqual(JSON.parse(await crud.executar(async () => 1)), { ok: true, data: 1 });
    const r = JSON.parse(await crud.executar(async () => { throw new crud.ErroApp(409, "Repetido."); }));
    assert.deepEqual(r, { ok: false, status: 409, message: "Repetido." });
  });

  // ---------- coerência: entidades.ts x regras das classes (o que vale na API de dados) ----------

  await teste("coerência: cada tabela de entidades.ts bate com a regra da classe", async () => {
    const yml = readFileSync(path.join(raiz, "rayfin/rayfin.yml"), "utf8");
    const claimsLigados = /dynamicClaims:\s*\n\s+enabled:\s*true/.test(yml);
    const acoes = (p) => p.permissoes.flatMap((r) => r.actions.map((a) => (typeof a === "string" ? { action: a } : a)));
    for (const [nome, e] of Object.entries(ENTIDADES)) {
      const classe = sql.permissoes[nome];
      assert.ok(classe, `${nome}: não há classe com esse nome em rayfin/data (a chave de entidades.ts é o nome da classe)`);
      assert.equal(classe.tabela, e.tabela, `${nome}: "tabela" deve ser "${classe.tabela}"`);
      const lista = acoes(classe);
      const leitura = lista.find((a) => a.action === "read" || a.action === "*");
      const escrita = lista.filter((a) => ["create", "update", "delete", "*"].includes(a.action));
      const { leitura: viaLer, gravacao: viaGravar } = vias(e);

      if (viaLer === "api") {
        assert.ok(leitura, `${nome}: leitura "api" exige @authenticated('read') na classe`);
        if (e.ler !== "todos") {
          // a classe tem de liberar exatamente os perfis de "ler" (mais o admin) pela claim "perfil" do token
          assert.ok(claimsLigados, `${nome}: leitura "api" com lista de perfis usa a claim "perfil": ligue services.auth.dynamicClaims no rayfin.yml, ou use leitura "funcao"`);
          const regra = String(leitura.policy?.database || "");
          const naClasse = [...regra.matchAll(/@claims\.perfil eq '([^']+)'/g)].map((m) => m[1]).sort();
          const esperado = [...new Set(["admin", ...e.ler])].sort();
          assert.deepEqual(naClasse, esperado, `${nome}: a regra de leitura da classe deve liberar os perfis ${esperado.join(", ")} com claims.perfil.eq(...) (hoje: ${naClasse.join(", ") || "nenhum"})`);
        }
      } else if (e.ler !== "todos") {
        assert.ok(!leitura || leitura.policy, `${nome}: leitura restrita a perfis, mas a classe deixa qualquer logado ler tudo pela API. Restrinja com policy`);
      }

      if (viaGravar === "funcao") {
        assert.equal(escrita.length, 0, `${nome}: gravação "funcao", mas a classe libera ${escrita.map((a) => a.action)} direto pela API (pularia as regras do crud.ts)`);
      } else {
        assert.ok(e.campoDono, `${nome}: gravação "api" precisa de campoDono`);
        for (const acao of ["create", "update", "delete"]) {
          const regra = escrita.find((a) => a.action === acao);
          assert.ok(regra?.policy?.database?.includes(`@item.${e.campoDono}`), `${nome}: "${acao}" precisa de policy com ${e.campoDono} (regra de dono)`);
        }
        assert.ok(!Object.values(e.campos).some((c) => c.unico), `${nome}: "unico" não é garantido na gravação "api"; use gravação "funcao"`);
        assert.ok(!e.dono, `${nome}: na gravação "api" a regra de dono fica na classe, não em "dono"`);
      }
    }
  });

  // ---------- dynamic claims: token com perfil antigo é renovado (src/api/perfil-token.js) ----------

  await teste("perfil do token: renova quando o perfil mudou; não mexe quando igual ou sem claims", async () => {
    // auth falso: refreshSession() "roda o provedor" e o token passa a ter o perfil do banco
    const authFalso = (perfilToken, perfilBanco, { refresh = true, falha } = {}) => {
      const a = { perfil: perfilToken, renovacoes: 0 };
      return Object.assign(a, {
        getClaims: async () => (a.perfil === undefined ? { sub: "1", email: "a@b.com" } : { sub: "1", email: "a@b.com", perfil: a.perfil }),
        hasRefreshToken: () => refresh,
        refreshSession: async () => {
          a.renovacoes++;
          if (falha) throw Object.assign(new Error("x"), { code: falha });
          a.perfil = perfilBanco ?? "nenhum";
        },
      });
    };
    let a = authFalso("operador", "leitor"); // rebaixado
    let r = await alinharPerfilDoToken(a, "leitor");
    assert.equal(r.renovado, true);
    assert.equal(r.claims.perfil, "leitor");
    assert.equal(a.renovacoes, 1);

    a = authFalso("admin", null); // perdeu o acesso: o provedor devolve "nenhum"
    assert.equal((await alinharPerfilDoToken(a, null)).claims.perfil, "nenhum");

    a = authFalso("nenhum", null); // igual: não renova
    assert.equal((await alinharPerfilDoToken(a, null)).renovado, false);
    a = authFalso("operador", "operador");
    assert.equal((await alinharPerfilDoToken(a, "operador")).renovado, false);
    assert.equal(a.renovacoes, 0);

    a = authFalso(undefined, "leitor"); // dynamic claims desligados: token sem "perfil"
    assert.equal((await alinharPerfilDoToken(a, "leitor")).renovado, false);
    assert.equal(a.renovacoes, 0);

    a = authFalso("operador", "leitor", { refresh: false }); // sem refresh token
    r = await alinharPerfilDoToken(a, "leitor");
    assert.equal(r.renovado, false);
    assert.match(r.aviso, /saia e entre/);

    a = authFalso("operador", "leitor", { falha: "AUTH_CLAIMS_UNAVAILABLE" }); // cold start: tenta de novo na próxima conferência
    r = await alinharPerfilDoToken(a, "leitor");
    assert.deepEqual([r.renovado, r.aviso, r.claims.perfil], [false, "AUTH_CLAIMS_UNAVAILABLE", "operador"]);
  });

  // ---------- cache dos arquivos no navegador (src/api/cache-arquivos.js) com Cache API e localStorage falsos ----------

  await teste("cache de arquivos: guarda, lê, descarta os mais antigos acima do limite e limpa ao sair", async () => {
    const caixas = new Map();
    const caches = {
      open: async (nome) => {
        if (!caixas.has(nome)) caixas.set(nome, new Map());
        const m = caixas.get(nome);
        return {
          match: async (k) => (m.has(k) ? m.get(k).clone() : undefined),
          put: async (k, r) => void m.set(k, r),
          delete: async (k) => m.delete(k),
        };
      },
      delete: async (nome) => caixas.delete(nome),
    };
    const dados = new Map();
    const indice = { getItem: (k) => dados.get(k) ?? null, setItem: (k, v) => dados.set(k, v), removeItem: (k) => dados.delete(k) };
    const cache = criarCacheArquivos({ caches, indice, limiteBytes: 10 });
    const arq = (txt, type = "image/png") => new Blob([txt], { type });
    const espera = (ms) => new Promise((r) => setTimeout(r, ms));

    assert.equal(await cache.ler("2026-12/a.png"), null);
    await cache.guardar("2026-12/a.png", arq("aaaa"));
    const lido = await cache.ler("2026-12/a.png");
    assert.equal(await lido.text(), "aaaa");
    assert.equal(lido.type, "image/png"); // o tipo volta junto (para <img> e para o nome no download)

    await espera(5);
    await cache.guardar("2026-12/b.png", arq("bbbb"));
    await espera(5);
    await cache.ler("2026-12/a.png"); // "a" foi usado agora: "b" passa a ser o mais antigo
    await espera(5);
    await cache.guardar("2026-12/c.png", arq("cccc")); // 12 bytes > limite 10: descarta o usado há mais tempo
    assert.equal(await cache.ler("2026-12/b.png"), null);
    assert.ok(await cache.ler("2026-12/a.png"));
    assert.ok(await cache.ler("2026-12/c.png"));

    await cache.guardar("2026-12/grande.pdf", arq("x".repeat(11), "application/pdf")); // maior que o limite: não guarda
    assert.equal(await cache.ler("2026-12/grande.pdf"), null);

    await cache.limpar();
    assert.equal(await cache.ler("2026-12/a.png"), null);
    assert.equal(dados.size, 0);

    const semCacheApi = criarCacheArquivos({ caches: undefined, indice }); // navegador sem Cache API: não quebra
    await semCacheApi.guardar("x.png", arq("x"));
    assert.equal(await semCacheApi.ler("x.png"), null);
  });
}
