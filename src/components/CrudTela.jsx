// TELA GENÉRICA DE CADASTRO: busca, lista paginada, criar, editar, excluir e enviar arquivos.
// Configurada por src/telas.js; grava pelas funções crudListar/crudSalvar/crudExcluir.
import { useCallback, useEffect, useState } from "react";
import { arquivos, crud } from "../api/rayfin";
import { Imagem, LinkArquivo } from "./Arquivo";

const TAMANHO_PAGINA = 20;

export default function CrudTela({ tela }) {
  const { entidade, campos, titulo } = tela;
  const [lista, setLista] = useState({ itens: [], pagina: 0, temMais: false });
  const [busca, setBusca] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState(null); // null = fechado; {} = novo; registro = edição
  const [relacoes, setRelacoes] = useState({}); // { campo: [{ id, rotulo }] }

  const carregar = useCallback(
    async (pagina = 0) => {
      setCarregando(true);
      setErro("");
      try {
        setLista(await crud.listar(entidade, { busca, pagina, tamanho: TAMANHO_PAGINA }));
      } catch (e) {
        setErro(e.message);
      } finally {
        setCarregando(false);
      }
    },
    [entidade, busca],
  );

  useEffect(() => {
    carregar(0);
  }, [entidade]); // eslint-disable-line react-hooks/exhaustive-deps

  // opções dos campos de relação (ex.: lista de categorias)
  useEffect(() => {
    for (const c of campos.filter((c) => c.tipo === "relacao")) {
      crud
        .listar(c.entidade, { tamanho: 500, ordem: c.campoRotulo })
        .then((r) => setRelacoes((atual) => ({ ...atual, [c.nome]: r.itens.map((i) => ({ id: i.id, rotulo: i[c.campoRotulo] })) })))
        .catch((e) => setErro(e.message));
    }
  }, [campos]);

  async function excluir(reg) {
    if (!confirm("Excluir este registro?")) return;
    try {
      await crud.excluir(entidade, reg.id);
      carregar(lista.pagina);
    } catch (e) {
      setErro(e.message);
    }
  }

  const naLista = campos.filter((c) => c.naLista);

  return (
    <section>
      <div className="barra">
        <h2>{titulo}</h2>
        <form
          className="busca"
          onSubmit={(ev) => {
            ev.preventDefault();
            carregar(0);
          }}
        >
          <input placeholder="Buscar..." value={busca} onChange={(ev) => setBusca(ev.target.value)} />
          <button type="submit">Buscar</button>
        </form>
        <button className="primario" onClick={() => setEditando({})}>
          Novo
        </button>
      </div>

      {erro && <p className="erro">{erro}</p>}

      <table>
        <thead>
          <tr>
            {naLista.map((c) => (
              <th key={c.nome}>{c.rotulo || c.nome}</th>
            ))}
            <th />
          </tr>
        </thead>
        <tbody>
          {lista.itens.map((reg) => (
            <tr key={reg.id}>
              {naLista.map((c) => (
                <td key={c.nome}>{exibir(c, reg[c.nome], relacoes)}</td>
              ))}
              <td className="acoes">
                <button onClick={() => setEditando(reg)}>Editar</button>
                <button className="perigo" onClick={() => excluir(reg)}>
                  Excluir
                </button>
              </td>
            </tr>
          ))}
          {!lista.itens.length && (
            <tr>
              <td colSpan={naLista.length + 1} className="vazio">
                {carregando ? "Carregando..." : "Nenhum registro."}
              </td>
            </tr>
          )}
        </tbody>
      </table>

      <div className="paginas">
        <button disabled={lista.pagina === 0 || carregando} onClick={() => carregar(lista.pagina - 1)}>
          Anterior
        </button>
        <span>Página {lista.pagina + 1}</span>
        <button disabled={!lista.temMais || carregando} onClick={() => carregar(lista.pagina + 1)}>
          Próxima
        </button>
      </div>

      {editando && (
        <Formulario
          tela={tela}
          inicial={editando}
          relacoes={relacoes}
          onFechar={() => setEditando(null)}
          onSalvo={() => {
            setEditando(null);
            carregar(lista.pagina);
          }}
        />
      )}
    </section>
  );
}

function Formulario({ tela, inicial, relacoes, onFechar, onSalvo }) {
  // registro novo começa com os valores "padrao" de telas.js
  const [form, setForm] = useState(() =>
    inicial.id ? inicial : Object.fromEntries(tela.campos.filter((c) => c.padrao !== undefined).map((c) => [c.nome, c.padrao])),
  );
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState("");
  const [erro, setErro] = useState("");
  const mudar = (nome, valor) => setForm((f) => ({ ...f, [nome]: valor }));

  async function enviarArquivo(campo, arquivo) {
    if (!arquivo) return;
    setEnviando(campo.nome);
    setErro("");
    try {
      mudar(campo.nome, await arquivos.enviar(arquivo));
    } catch (e) {
      setErro(`Não foi possível enviar o arquivo: ${e.message}`);
    } finally {
      setEnviando("");
    }
  }

  async function salvar(ev) {
    ev.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      // manda só os campos da tela. Na edição, campo vazio vai como null (apaga);
      // num registro novo, campo não preenchido não vai (o servidor usa o "padrao" de entidades.ts)
      const registro = Object.fromEntries(tela.campos.map((c) => [c.nome, form.id ? (form[c.nome] ?? null) : form[c.nome]]));
      if (form.id) registro.id = form.id;
      await crud.salvar(tela.entidade, registro);
      onSalvo();
    } catch (e) {
      setErro(e.message);
    } finally {
      setSalvando(false);
    }
  }

  return (
    <div className="fundo" onClick={onFechar}>
      <form className="janela" onSubmit={salvar} onClick={(ev) => ev.stopPropagation()}>
        <h3>{form.id ? "Editar" : "Novo"}</h3>
        {tela.campos.map((c) => (
          <label key={c.nome}>
            <span>
              {c.rotulo || c.nome}
              {c.obrigatorio && " *"}
            </span>
            <Campo campo={c} valor={form[c.nome]} mudar={mudar} relacoes={relacoes} enviarArquivo={enviarArquivo} enviando={enviando === c.nome} />
          </label>
        ))}
        {erro && <p className="erro">{erro}</p>}
        <div className="botoes">
          <button type="button" onClick={onFechar}>
            Cancelar
          </button>
          <button className="primario" disabled={salvando || !!enviando}>
            {salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}

function Campo({ campo: c, valor, mudar, relacoes, enviarArquivo, enviando }) {
  const v = valor ?? "";
  switch (c.tipo) {
    case "textoLongo":
      return <textarea rows={4} value={v} onChange={(e) => mudar(c.nome, e.target.value)} />;
    case "numero":
    case "inteiro":
      return (
        <input
          type="number"
          step={c.tipo === "inteiro" ? 1 : "any"}
          value={v}
          onChange={(e) => mudar(c.nome, e.target.value === "" ? null : Number(e.target.value))}
        />
      );
    case "booleano":
      return <input type="checkbox" checked={!!valor} onChange={(e) => mudar(c.nome, e.target.checked)} />;
    case "data":
      return <input type="date" value={String(v).slice(0, 10)} onChange={(e) => mudar(c.nome, e.target.value || null)} />;
    case "selecao":
      return (
        <select value={v} onChange={(e) => mudar(c.nome, e.target.value || null)}>
          <option value="">—</option>
          {c.opcoes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    case "relacao":
      return (
        <select value={v} onChange={(e) => mudar(c.nome, e.target.value || null)}>
          <option value="">—</option>
          {(relacoes[c.nome] || []).map((o) => (
            <option key={o.id} value={o.id}>
              {o.rotulo}
            </option>
          ))}
        </select>
      );
    case "imagem":
    case "arquivo":
      return (
        <div className="arquivo">
          {c.tipo === "imagem" ? <Imagem valor={valor} tamanho={64} /> : <LinkArquivo valor={valor} />}
          <input type="file" accept={c.tipo === "imagem" ? "image/*" : undefined} onChange={(e) => enviarArquivo(c, e.target.files?.[0])} />
          {enviando && <small>Enviando...</small>}
          {valor && (
            <button type="button" onClick={() => mudar(c.nome, null)}>
              Remover
            </button>
          )}
        </div>
      );
    default:
      return <input value={v} onChange={(e) => mudar(c.nome, e.target.value)} />;
  }
}

function exibir(c, v, relacoes) {
  if (v === null || v === undefined || v === "") return "";
  switch (c.tipo) {
    case "booleano":
      return v ? "Sim" : "Não";
    case "numero":
      return Number(v).toLocaleString("pt-BR", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
    case "data":
      return String(v).slice(0, 10).split("-").reverse().join("/");
    case "relacao":
      return (relacoes[c.nome] || []).find((o) => o.id === v)?.rotulo || "";
    case "imagem":
      return <Imagem valor={v} />;
    case "arquivo":
      return <LinkArquivo valor={v} />;
    case "textoLongo":
      return String(v).length > 80 ? `${String(v).slice(0, 80)}...` : v;
    default:
      return String(v);
  }
}
