// TELA GENÉRICA DE CADASTRO: busca, lista paginada, criar, editar, excluir e enviar arquivos.
// Configurada por src/telas.js. Lê e grava por "dados" (src/api/dados.js): pela função ou pela API de dados,
// conforme a tabela em entidades.ts. Os botões seguem os acessos do perfil (usuario.acessos, vindos do backend).
// Esconder não protege: quem barra de verdade é o crud.ts (via função) ou a regra da classe (via API).
import { useCallback, useEffect, useRef, useState } from "react";
import { dados } from "../api/dados";
import { arquivos } from "../api/rayfin";
import { Imagem, LinkArquivo } from "./Arquivo";

const TAMANHO_PAGINA = 20;

export default function CrudTela({ tela, usuario }) {
  const { entidade, campos, titulo } = tela;
  const acesso = usuario?.acessos?.[entidade] || {};
  // com "dono", só quem criou (ou o admin, que recebe dono: false) altera e exclui
  const podeMexer = (reg) => !!acesso.gravar && (!acesso.dono || reg.created_by === usuario.email);

  const [lista, setLista] = useState({ itens: [], pagina: 0, temMais: false });
  const [busca, setBusca] = useState("");
  const [carregando, setCarregando] = useState(false);
  const [erro, setErro] = useState("");
  const [editando, setEditando] = useState(null); // null = fechado; {} = novo; registro = edição
  const [relacoes, setRelacoes] = useState({}); // { campo: [{ id, rotulo }] }
  // pela API de dados a página seguinte é pedida por cursor: cursores[n] = cursor que traz a página n
  const cursores = useRef([null]);

  const carregar = useCallback(
    async (pagina = 0) => {
      setCarregando(true);
      setErro("");
      if (pagina === 0) cursores.current = [null];
      try {
        const r = await dados.listar(entidade, { busca, pagina, cursor: cursores.current[pagina], tamanho: TAMANHO_PAGINA });
        if (r.cursor) cursores.current[pagina + 1] = r.cursor;
        setLista({ itens: r.itens, pagina, temMais: r.temMais });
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
      if (!usuario?.acessos?.[c.entidade]?.ler) continue; // sem acesso à tabela relacionada
      dados
        .listar(c.entidade, { tamanho: 500, ordem: c.campoRotulo })
        .then((r) => setRelacoes((atual) => ({ ...atual, [c.nome]: r.itens.map((i) => ({ id: i.id, rotulo: i[c.campoRotulo] })) })))
        .catch((e) => setErro(e.message));
    }
  }, [campos, usuario]);

  async function excluir(reg) {
    if (!confirm("Excluir este registro?")) return;
    try {
      await dados.excluir(entidade, reg.id);
      carregar(lista.pagina);
    } catch (e) {
      setErro(e.message);
    }
  }

  const naLista = campos.filter((c) => c.naLista);
  const comAcoes = !!acesso.gravar;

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
        {acesso.gravar && (
          <button className="primario" onClick={() => setEditando({})}>
            Novo
          </button>
        )}
      </div>

      {erro && <p className="erro">{erro}</p>}

      <table>
        <thead>
          <tr>
            {naLista.map((c) => (
              <th key={c.nome}>{c.rotulo || c.nome}</th>
            ))}
            {comAcoes && <th />}
          </tr>
        </thead>
        <tbody>
          {lista.itens.map((reg) => (
            <tr key={reg.id}>
              {naLista.map((c) => (
                <td key={c.nome}>{exibir(c, reg[c.nome], relacoes)}</td>
              ))}
              {comAcoes && (
                <td className="acoes">
                  {podeMexer(reg) && (
                    <>
                      <button onClick={() => setEditando(reg)}>Editar</button>
                      <button className="perigo" onClick={() => excluir(reg)}>
                        Excluir
                      </button>
                    </>
                  )}
                </td>
              )}
            </tr>
          ))}
          {!lista.itens.length && (
            <tr>
              <td colSpan={naLista.length + (comAcoes ? 1 : 0)} className="vazio">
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
          perfis={usuario?.perfis || []}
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

function Formulario({ tela, inicial, relacoes, perfis, onFechar, onSalvo }) {
  // campos "somenteLeitura" (ex.: datas de controle) só aparecem na lista
  const editaveis = tela.campos.filter((c) => !c.somenteLeitura);
  // registro novo começa com os valores "padrao" de telas.js
  const [form, setForm] = useState(() =>
    inicial.id ? inicial : Object.fromEntries(editaveis.filter((c) => c.padrao !== undefined).map((c) => [c.nome, c.padrao])),
  );
  const [salvando, setSalvando] = useState(false);
  const [enviando, setEnviando] = useState(false); // enviando os arquivos (no "Salvar")
  const [erro, setErro] = useState("");
  const mudar = (nome, valor) => setForm((f) => ({ ...f, [nome]: valor }));

  // O arquivo escolhido fica só no formulário (File) e é enviado ao Storage no "Salvar".
  // Assim, cancelar ou trocar de arquivo não deixa arquivo sem registro no Storage.
  function escolherArquivo(campo, arquivo) {
    if (!arquivo) return;
    if (arquivo.size > arquivos.tamanhoMaximo) return setErro(`${campo.rotulo || campo.nome}: arquivo maior que 25 MB.`);
    setErro("");
    mudar(campo.nome, arquivo);
  }

  async function salvar(ev) {
    ev.preventDefault();
    setSalvando(true);
    setErro("");
    try {
      // manda só os campos editáveis da tela. Na edição, campo vazio vai como null (apaga);
      // num registro novo, campo não preenchido não vai (o servidor usa o "padrao" de entidades.ts)
      const registro = Object.fromEntries(editaveis.map((c) => [c.nome, form.id ? (form[c.nome] ?? null) : form[c.nome]]));
      if (form.id) registro.id = form.id;

      const pendentes = editaveis.filter((c) => registro[c.nome] instanceof Blob);
      if (pendentes.length) {
        dados.conferir(tela.entidade, registro); // erro de campo aparece antes de gastar tempo enviando
        setEnviando(true);
        // todos os arquivos ao mesmo tempo; a referência volta para o formulário, então um novo
        // "Salvar" depois de um erro na gravação não envia o mesmo arquivo de novo
        await Promise.all(
          pendentes.map(async (c) => {
            try {
              registro[c.nome] = await arquivos.enviar(registro[c.nome]);
            } catch (e) {
              throw new Error(`Não foi possível enviar o arquivo de ${c.rotulo || c.nome}: ${e.message}`);
            }
            mudar(c.nome, registro[c.nome]);
          }),
        );
        setEnviando(false);
      }

      await dados.salvar(tela.entidade, registro);
      onSalvo();
    } catch (e) {
      setErro(e.message);
    } finally {
      setEnviando(false);
      setSalvando(false);
    }
  }

  return (
    <div className="fundo" onClick={onFechar}>
      <form className="janela" onSubmit={salvar} onClick={(ev) => ev.stopPropagation()}>
        <h3>{form.id ? "Editar" : "Novo"}</h3>
        {editaveis.map((c) => (
          <label key={c.nome}>
            <span>
              {c.rotulo || c.nome}
              {c.obrigatorio && " *"}
            </span>
            <Campo
              campo={c}
              valor={form[c.nome]}
              mudar={mudar}
              relacoes={relacoes}
              perfis={perfis}
              escolherArquivo={escolherArquivo}
            />
          </label>
        ))}
        {erro && <p className="erro">{erro}</p>}
        <div className="botoes">
          <button type="button" onClick={onFechar}>
            Cancelar
          </button>
          <button className="primario" disabled={salvando}>
            {enviando ? "Enviando arquivos..." : salvando ? "Salvando..." : "Salvar"}
          </button>
        </div>
      </form>
    </div>
  );
}

// ISO em UTC ("2026-12-14T13:05:00.000Z") <-> valor do <input type="datetime-local"> no horário local
function isoParaLocal(iso) {
  if (!iso) return "";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "";
  const p = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}T${p(d.getHours())}:${p(d.getMinutes())}`;
}
const localParaIso = (local) => (local ? new Date(local).toISOString() : null);

function Campo({ campo: c, valor, mudar, relacoes, perfis, escolherArquivo }) {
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
    case "dataHora":
      return <input type="datetime-local" value={isoParaLocal(valor)} onChange={(e) => mudar(c.nome, localParaIso(e.target.value))} />;
    case "selecao": {
      const opcoes = c.opcoes === "perfis" ? perfis : c.opcoes;
      return (
        <select value={v} onChange={(e) => mudar(c.nome, e.target.value || null)}>
          <option value="">—</option>
          {opcoes.map((o) => (
            <option key={o}>{o}</option>
          ))}
        </select>
      );
    }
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
        <div className="arquivo" key={valor instanceof Blob ? "local" : "salvo"}>
          {c.tipo === "imagem" ? <Imagem valor={valor} tamanho={64} /> : <LinkArquivo valor={valor} />}
          <input type="file" accept={c.tipo === "imagem" ? "image/*" : undefined} onChange={(e) => escolherArquivo(c, e.target.files?.[0])} />
          {valor instanceof Blob && <small>será enviado ao salvar</small>}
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
    case "dataHora": {
      const d = new Date(v);
      return Number.isNaN(d.getTime()) ? String(v) : d.toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" });
    }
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
