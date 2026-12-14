// Testes das TABELAS DE EXEMPLO da base (Categoria, Produto, Nota) e dos perfis "operador" e "leitor".
// Eles exercitam o crud.ts e a camada dados.js com casos concretos.
// Num app novo, ao remover os exemplos, apague este arquivo e escreva os seus em ferramentas/testes/ (veja o README, seção 16).
export default async function ({ assert, crud, criarDados, ENTIDADES, PERFIS, PERFIL_PADRAO, ADMINS, ctx, admin, erro, teste, pular, clienteFalso, ErroApiFalso }) {
  const exemplos = ["Categoria", "Produto", "Nota"];
  if (!exemplos.every((n) => n in ENTIDADES) || !PERFIS.includes("operador") || PERFIL_PADRAO !== "leitor") {
    return pular('exemplos da base (Categoria, Produto, Nota, perfis "operador" e "leitor") não estão mais no projeto: apague ferramentas/testes/exemplos.mjs');
  }
  const ana = () => ctx("ana@empresa.com"); // operadora (cadastrada no primeiro teste)
  const bia = () => ctx("bia@empresa.com"); // operadora
  const leo = () => ctx("leo@empresa.com"); // não cadastrado: recebe o PERFIL_PADRAO (leitor)
  const ISO_UTC = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;

  await teste("perfis: admin pelo segredo; não cadastrado recebe o perfil padrão", async () => {
    const eu = await crud.quemSou(admin());
    assert.equal(eu.perfil, "admin");
    assert.equal(eu.isAdmin, true);
    assert.deepEqual(eu.perfis, ["admin", "operador", "leitor"]);
    assert.equal((await crud.quemSou(leo())).perfil, "leitor");
  });

  await teste("admin cadastra operadores; e-mail em minúsculas; perfil fora da lista é recusado", async () => {
    const u = await crud.salvar(admin(), "Usuario", { Email: "Ana@Empresa.com", Perfil: "operador" });
    assert.equal(u.Email, "ana@empresa.com");
    await crud.salvar(admin(), "Usuario", { Email: "bia@empresa.com", Perfil: "operador" });
    assert.equal((await crud.quemSou(ana())).perfil, "operador");
    await erro(crud.salvar(admin(), "Usuario", { Email: "x@empresa.com", Perfil: "gerente" }), 400);
    await erro(crud.salvar(admin(), "Usuario", { Email: "y@empresa.com" }), 400); // perfil obrigatório
  });

  await teste("acessos devolvidos para a tela seguem entidades.ts", async () => {
    const { acessos } = await crud.quemSou(ana());
    const so = ({ ler, gravar, dono, leitura, gravacao }) => ({ ler, gravar, dono, leitura, gravacao });
    assert.deepEqual(so(acessos.Produto), { ler: true, gravar: true, dono: true, leitura: "api", gravacao: "funcao" });
    assert.deepEqual(so(acessos.Categoria), { ler: true, gravar: false, dono: false, leitura: "api", gravacao: "funcao" });
    assert.deepEqual(so(acessos.Usuario), { ler: false, gravar: false, dono: false, leitura: "funcao", gravacao: "funcao" });
    assert.deepEqual(so(acessos.Nota), { ler: true, gravar: true, dono: false, leitura: "api", gravacao: "api" });
    assert.equal(acessos.Nota.campoDono, "dono_id");
    assert.deepEqual(acessos.Produto.busca, ["Nome", "Descricao"]);
    assert.equal(acessos.Produto.campos.DataValidade.tipo, "data");
    assert.deepEqual(so((await crud.quemSou(admin())).acessos.Produto), { ler: true, gravar: true, dono: false, leitura: "api", gravacao: "funcao" });
    assert.deepEqual(so((await crud.quemSou(leo())).acessos.Produto), { ler: false, gravar: false, dono: true, leitura: "api", gravacao: "funcao" });
  });

  let cat;
  await teste("criar categoria (admin) com padrão e datas de controle em ISO UTC", async () => {
    cat = await crud.salvar(admin(), "Categoria", { Nome: "Papelaria" });
    assert.equal(cat.Nome, "Papelaria");
    assert.equal(cat.Ativo, true); // padrao de entidades.ts
    assert.equal(cat.created_by, "admin@empresa.com");
    assert.match(cat.created_date, ISO_UTC);
    assert.ok(Math.abs(Date.parse(cat.created_date) - Date.now()) < 60_000);
    assert.ok(cat.id);
  });

  await teste("só admin grava categoria; campo único não repete", async () => {
    await erro(crud.salvar(ana(), "Categoria", { Nome: "Outra" }), 403);
    assert.match(await erro(crud.salvar(admin(), "Categoria", { Nome: "papelaria" }), 409), /Já existe/);
  });

  let prod;
  await teste("operador cria produto; tipos e datas convertidos", async () => {
    prod = await crud.salvar(ana(), "Produto", {
      Nome: "  Caneta azul ", Preco: "2,50", Estoque: 10, DataValidade: "2027-01-31T15:00:00Z", categoria_id: cat.id.toUpperCase(),
      Foto: "fabric://arquivos/2026-12/x__caneta.png", CampoQueNaoExiste: "ignorado",
    });
    assert.equal(prod.Nome, "Caneta azul");
    assert.equal(prod.Preco, 2.5);
    assert.equal(prod.Estoque, 10);
    assert.equal(prod.DataValidade, "2027-01-31"); // tipo "data": só a data
    assert.equal(prod.categoria_id, cat.id);
    assert.equal(prod.Situacao, "Rascunho");
    assert.equal(prod.Ativo, true);
    assert.equal("CampoQueNaoExiste" in prod, false);
  });

  await teste("leitor (perfil padrão) lê categorias, mas não vê produtos nem grava", async () => {
    assert.equal((await crud.listar(leo(), "Categoria")).itens.length, 1);
    assert.match(await erro(crud.listar(leo(), "Produto"), 403), /leitor/); // Produto: ler ["operador"]
    assert.match(await erro(crud.salvar(leo(), "Produto", { Nome: "X" }), 403), /leitor/);
    await erro(crud.excluir(leo(), "Produto", prod.id), 403);
  });

  await teste("validação: obrigatório, tamanho, lista, número, data, arquivo", async () => {
    await erro(crud.salvar(ana(), "Produto", { Preco: 1 }), 400);
    await erro(crud.salvar(ana(), "Produto", { Nome: "x".repeat(201) }), 400);
    await erro(crud.salvar(ana(), "Produto", { Nome: "A", Situacao: "Outro" }), 400);
    await erro(crud.salvar(ana(), "Produto", { Nome: "A", Estoque: 1.5 }), 400);
    await erro(crud.salvar(ana(), "Produto", { Nome: "A", DataValidade: "31/01/2027" }), 400);
    await erro(crud.salvar(ana(), "Produto", { Nome: "A", Foto: "https://site/foto.png" }), 400);
    await erro(crud.salvar(ana(), "Tabela", { Nome: "A" }), 400);
  });

  await teste("alterar: só os campos enviados; dono ou admin", async () => {
    const alt = await crud.salvar(ana(), "Produto", { id: prod.id, Preco: 3 });
    assert.equal(alt.Preco, 3);
    assert.equal(alt.Nome, "Caneta azul");
    assert.match(alt.updated_date, ISO_UTC);
    assert.ok(alt.updated_date >= prod.updated_date);
    assert.equal(alt.created_date, prod.created_date); // criação não muda
    await erro(crud.salvar(bia(), "Produto", { id: prod.id, Preco: 1 }), 403); // outra operadora
    assert.equal((await crud.salvar(admin(), "Produto", { id: prod.id, Ativo: false })).Ativo, false);
    await erro(crud.salvar(ana(), "Produto", { id: prod.id, Nome: null }), 400); // obrigatório não pode ficar vazio
  });

  await teste("listar: busca, filtro (inclusive por data), ordem e paginação", async () => {
    for (const nome of ["Borracha", "Lápis", "Régua", "Apontador"]) await crud.salvar(bia(), "Produto", { Nome: nome, categoria_id: cat.id });
    const todos = await crud.listar(ana(), "Produto", { tamanho: 500 });
    assert.equal(todos.itens.length, 5);
    assert.deepEqual(todos.itens.map((p) => p.Nome), ["Apontador", "Borracha", "Caneta azul", "Lápis", "Régua"]);
    assert.equal((await crud.listar(ana(), "Produto", { busca: "caneta" })).itens.length, 1);
    assert.equal((await crud.listar(ana(), "Produto", { filtros: { Ativo: true } })).itens.length, 4);
    assert.equal((await crud.listar(ana(), "Produto", { filtros: { created_by: "bia@empresa.com" } })).itens.length, 4);
    assert.equal((await crud.listar(ana(), "Produto", { filtros: { DataValidade: "2027-01-31" } })).itens.length, 1);
    const p1 = await crud.listar(ana(), "Produto", { tamanho: 2, pagina: 0 });
    const p3 = await crud.listar(ana(), "Produto", { tamanho: 2, pagina: 2 });
    assert.equal(p1.itens.length, 2);
    assert.equal(p1.temMais, true);
    assert.equal(p3.itens.length, 1);
    assert.equal(p3.temMais, false);
    assert.equal((await crud.listar(ana(), "Produto", { ordem: "Nome", desc: true })).itens[0].Nome, "Régua");
    await erro(crud.listar(ana(), "Produto", { filtros: { Senha: "x" } }), 400);
  });

  await teste("obter e excluir (dono ou admin)", async () => {
    assert.equal((await crud.obter(bia(), "Produto", prod.id)).Nome, "Caneta azul");
    await erro(crud.excluir(bia(), "Produto", prod.id), 403);
    await crud.excluir(ana(), "Produto", prod.id);
    await erro(crud.obter(ana(), "Produto", prod.id), 404);
    await erro(crud.obter(ana(), "Produto", "nao-e-um-id"), 400);
  });

  await teste("usuários: só admin; inativo fica sem acesso; temPerfil/exigirPerfil", async () => {
    await erro(crud.listar(ana(), "Usuario"), 403);
    assert.equal(await crud.temPerfil(ana(), "operador"), true);
    assert.equal(await crud.temPerfil(leo(), "operador"), false);
    assert.equal(await crud.temPerfil(admin(), "operador"), true); // admin sempre passa
    await erro(crud.exigirPerfil(leo(), "operador"), 403);
    const { itens } = await crud.listar(admin(), "Usuario", { filtros: { Email: "bia@empresa.com" } });
    await crud.salvar(admin(), "Usuario", { id: itens[0].id, Ativo: false });
    assert.equal((await crud.quemSou(bia())).perfil, null);
    assert.match(await erro(crud.listar(bia(), "Produto"), 403), /não tem acesso/);
  });

  await teste("datas: lê os formatos que o SQL Server pode devolver", async () => {
    const id = "0b5f2f7e-1c1d-4c4e-9a38-3f1f7f0a9d11";
    const respostas = [
      ["2026-12-14 13:05:00.1234567", "2027-01-31T00:00:00"], // texto com espaço e 7 casas
      ["2026-12-14T13:05:00.123Z", "2027-01-31"], // ISO com fuso
      [new Date("2026-12-14T13:05:00.123Z"), new Date("2027-01-31T00:00:00Z")], // objetos Date
    ];
    for (const [criado, validade] of respostas) {
      const falso = {
        query: async (q) => /sys\.tables/.test(q)
          ? { columns: [{ name: "s" }, { name: "t" }], rows: [["dbo", "Produtos"]] }
          : { columns: [{ name: "id" }, { name: "created_date" }, { name: "DataValidade" }], rows: [[id.toUpperCase(), criado, validade]] },
        execute: async () => ({ rowsAffected: 0 }),
      };
      const p = await crud.obter({ sql: falso, email: "admin@empresa.com", admins: ADMINS }, "Produto", id);
      assert.equal(p.id, id);
      assert.equal(p.created_date, "2026-12-14T13:05:00.123Z");
      assert.equal(p.DataValidade, "2027-01-31");
    }
  });

  await teste("envelope: erro de perfil chega com status e mensagem", async () => {
    assert.deepEqual(JSON.parse(await crud.executar(async () => 1)), { ok: true, data: 1 });
    const r = JSON.parse(await crud.executar(() => crud.salvar(ana(), "Categoria", { Nome: "X" })));
    assert.deepEqual(r, { ok: false, status: 403, message: 'O perfil "operador" não tem permissão para esta ação.' });
  });


  await teste("tabela com gravação pela API não é gravada pelas funções", async () => {
    await erro(crud.salvar(admin(), "Nota", { Titulo: "x" }), 400);
    await erro(crud.excluir(admin(), "Nota", "0b5f2f7e-1c1d-4c4e-9a38-3f1f7f0a9d11"), 400);
  });

  // ---------- camada de dados da tela (src/api/dados-nucleo.js) com um cliente falso ----------

  await teste("dados: leitura pela API monta filtro, busca, ordem estável e cursor, e normaliza tipos", async () => {
    const { acessos } = await crud.quemSou(ana());
    const linha = { id: "ABC", Nome: "Caneta", Ativo: "false", Preco: "2.50", DataValidade: "2027-01-31T00:00:00", created_date: "2026-12-14T13:05:00", categoria_id: null };
    const { client, log } = clienteFalso([linha]);
    const dados = criarDados({ conexao: async () => ({ client, usuarioId: "sub-ana" }), chamar: async () => assert.fail("não devia chamar função"), ErroApi: ErroApiFalso });
    dados.configurar(acessos);

    const r = await dados.listar("Produto", { busca: "can", filtros: { Ativo: true, categoria_id: null }, ordem: "Nome", desc: true, tamanho: 20, cursor: "cursor-1" });
    assert.deepEqual(r.itens[0], { id: "abc", Nome: "Caneta", Ativo: false, Preco: 2.5, DataValidade: "2027-01-31", created_date: "2026-12-14T13:05:00.000Z", categoria_id: null });
    assert.equal(r.temMais, true);
    assert.equal(r.cursor, "cursor-2");
    const ops = Object.fromEntries(log[0].ops);
    assert.ok(ops.select.includes("id") && ops.select.includes("created_by") && ops.select.includes("DataValidade"));
    assert.deepEqual(ops.where, { and: [{ Ativo: { eq: true } }, { categoria_id: { isNull: true } }, { or: [{ Nome: { contains: "can" } }, { Descricao: { contains: "can" } }] }] });
    assert.deepEqual(ops.orderBy, { Nome: "desc", id: "asc" });
    assert.equal(ops.first, 20);
    assert.equal(ops.after, "cursor-1");
    await assert.rejects(dados.listar("Produto", { filtros: { Senha: "x" } }), (e) => e.status === 400);
  });

  await teste("dados: gravação pela API confere campos e preenche dono e datas; pela função chama crudSalvar", async () => {
    const { acessos } = await crud.quemSou(ana());
    const { client, log } = clienteFalso([{ id: "nova-id", Titulo: "Ligar", Fixada: "true" }]);
    const chamadas = [];
    const dados = criarDados({
      conexao: async () => ({ client, usuarioId: "sub-ana" }),
      chamar: async (nome, d) => (chamadas.push([nome, d]), { ok: true }),
      ErroApi: ErroApiFalso,
    });
    dados.configurar(acessos);

    const nota = await dados.salvar("Nota", { Titulo: "  Ligar ", Lembrete: "2026-12-20T15:00:00.000Z" });
    assert.equal(nota.Fixada, true);
    const criado = log.find((l) => l.create).create;
    assert.equal(criado.Titulo, "Ligar");
    assert.equal(criado.Fixada, false); // padrao
    assert.equal(criado.dono_id, "sub-ana"); // a classe confere que é o próprio
    assert.match(criado.created_date, ISO_UTC);
    assert.equal(criado.Lembrete, "2026-12-20T15:00:00.000Z");

    await dados.salvar("Nota", { id: "nova-id", Texto: "às 15h" });
    const alterado = log.find((l) => l.update).update;
    assert.deepEqual(alterado[0], { id: "nova-id" });
    assert.equal(alterado[1].Texto, "às 15h");
    assert.ok(!("dono_id" in alterado[1]) && !("created_date" in alterado[1])); // a classe também barra

    await assert.rejects(dados.salvar("Nota", { Texto: "sem título" }), (e) => e.status === 400);
    await assert.rejects(dados.salvar("Nota", { Titulo: "x".repeat(201) }), (e) => e.status === 400);
    await dados.excluir("Nota", "nova-id");
    assert.deepEqual(log.find((l) => l.delete).delete, { id: "nova-id" });

    // conferir: valida antes de enviar arquivos (nada é gravado); File ainda não enviado passa no campo "arquivo"
    const antes = log.length + chamadas.length;
    const foto = new Blob(["x"], { type: "image/png" });
    dados.conferir("Produto", { Nome: "Caneta", Foto: foto, Anexo: foto });
    await assert.rejects(async () => dados.conferir("Produto", { Foto: foto }), (e) => e.status === 400 && /Nome/.test(e.message));
    await assert.rejects(async () => dados.conferir("Produto", { Nome: "A", Situacao: "Outro", Foto: foto }), (e) => e.status === 400);
    await assert.rejects(async () => dados.conferir("Produto", { Nome: "A", Foto: "https://site/x.png" }), (e) => e.status === 400);
    assert.equal(log.length + chamadas.length, antes);

    await dados.salvar("Produto", { Nome: "Caneta" }); // Produto grava pela função
    assert.deepEqual(chamadas[0], ["crudSalvar", { entidade: "Produto", registro: { Nome: "Caneta" } }]);
    assert.ok(!log.some((l) => l.entidade === "Produto" && (l.create || l.update)));
  });
}
