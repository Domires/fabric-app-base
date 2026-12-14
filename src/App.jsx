// Estrutura do app: login do Fabric, cabeçalho com menu (só as telas que o perfil pode ver) e a tela escolhida.
import { useEffect, useRef, useState } from "react";
import { dados } from "./api/dados";
import { alinharPerfilDoToken, chamar, entrar, estaLogado, sair } from "./api/rayfin";
import CrudTela from "./components/CrudTela";
import { podeVer, TELAS } from "./telas";

// De quanto em quanto tempo o app confere se o perfil mudou (também confere ao voltar para a aba).
// Se mudou, atualiza o menu e renova o token, para a API de dados ver o perfil novo. 0 = não confere.
const CONFERIR_PERFIL_MINUTOS = 5;

export default function App() {
  const [estado, setEstado] = useState("carregando"); // carregando | entrar | pronto | erro
  const [usuario, setUsuario] = useState(null); // { email, perfil, isAdmin, perfis, acessos }
  const [erro, setErro] = useState("");
  const [telaId, setTelaId] = useState(TELAS[0].id);

  const perfilNaTela = useRef(undefined);

  // Perfil atual (lido do banco pelas funções) e token com o mesmo perfil (dynamic claims).
  async function carregarUsuario() {
    const eu = await chamar("contexto");
    const token = await alinharPerfilDoToken(eu.perfil);
    if (token.renovado) console.info("Perfil mudou: token renovado. Claims:", token.claims);
    else if (token.aviso) console.warn("Não deu para renovar o token com o perfil novo:", token.aviso);
    if (eu.avisoClaims && !token.renovado) console.warn("Token sem a claim perfil:", eu.avisoClaims);
    if (eu.perfil !== perfilNaTela.current) {
      perfilNaTela.current = eu.perfil;
      dados.configurar(eu.acessos); // como cada tabela é lida e gravada (função ou API de dados)
      setUsuario(eu);
    }
  }

  async function iniciarSessao() {
    try {
      if (!(await estaLogado())) return setEstado("entrar");
      perfilNaTela.current = undefined;
      await carregarUsuario();
      setEstado("pronto");
    } catch (e) {
      setErro(e.message);
      setEstado(e.status === 401 ? "entrar" : "erro");
    }
  }

  useEffect(() => {
    iniciarSessao();
  }, []);

  // confere o perfil de tempos em tempos e ao voltar para a aba (falhas aqui são ignoradas)
  useEffect(() => {
    if (estado !== "pronto" || !CONFERIR_PERFIL_MINUTOS) return;
    const conferir = () => document.visibilityState === "visible" && carregarUsuario().catch(() => {});
    const timer = setInterval(conferir, CONFERIR_PERFIL_MINUTOS * 60_000);
    document.addEventListener("visibilitychange", conferir);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", conferir);
    };
  }, [estado]);

  async function clicarEntrar() {
    setErro("");
    try {
      await entrar(); // precisa partir de um clique
      await iniciarSessao();
    } catch (e) {
      setErro(e.message);
    }
  }

  if (estado === "carregando") return <p className="centro">Carregando...</p>;
  if (estado === "entrar" || estado === "erro")
    return (
      <div className="centro">
        <h1>Fabric App Base</h1>
        {estado === "entrar" && <button className="primario" onClick={clicarEntrar}>Entrar com o Fabric</button>}
        {erro && <p className="erro">{erro}</p>}
      </div>
    );

  const telas = TELAS.filter((t) => podeVer(t, usuario));

  // perfil null (não cadastrado num app fechado, inativo) ou nenhuma tela liberada para o perfil
  if (!usuario.perfil || !telas.length)
    return (
      <div className="centro">
        <h1>Fabric App Base</h1>
        <p>
          {usuario.email}: {usuario.perfil ? `o perfil "${usuario.perfil}" não tem telas liberadas.` : "seu usuário não tem acesso a este app."}
        </p>
        <p>Peça a um administrador para cadastrá-lo na tela Usuários.</p>
        <button onClick={sair}>Sair</button>
      </div>
    );

  const tela = telas.find((t) => t.id === telaId) || telas[0];

  return (
    <>
      <header>
        <strong>Fabric App Base</strong>
        <nav>
          {telas.map((t) => (
            <button key={t.id} className={t.id === tela.id ? "ativo" : ""} onClick={() => setTelaId(t.id)}>
              {t.titulo}
            </button>
          ))}
        </nav>
        <span className="usuario">
          {usuario.email} <span className="perfil">{usuario.perfil}</span>
          <button onClick={sair}>Sair</button>
        </span>
      </header>
      <main>
        {/* tela própria (componente) ou a tela genérica de cadastro */}
        {tela.componente ? <tela.componente key={tela.id} usuario={usuario} /> : <CrudTela key={tela.id} tela={tela} usuario={usuario} />}
      </main>
    </>
  );
}
