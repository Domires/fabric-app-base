// Estrutura do app: login do Fabric, cabeçalho com menu e a tela escolhida.
import { useEffect, useState } from "react";
import { chamar, entrar, estaLogado, sair } from "./api/rayfin";
import CrudTela from "./components/CrudTela";
import { TELAS } from "./telas";

export default function App() {
  const [estado, setEstado] = useState("carregando"); // carregando | entrar | pronto | erro
  const [usuario, setUsuario] = useState(null);
  const [erro, setErro] = useState("");
  const [telaId, setTelaId] = useState(TELAS[0].id);

  async function iniciarSessao() {
    try {
      if (!(await estaLogado())) return setEstado("entrar");
      setUsuario(await chamar("contexto"));
      setEstado("pronto");
    } catch (e) {
      setErro(e.message);
      setEstado(e.status === 401 ? "entrar" : "erro");
    }
  }

  useEffect(() => {
    iniciarSessao();
  }, []);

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

  const telas = TELAS.filter((t) => !t.soAdmin || usuario?.isAdmin);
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
          {usuario?.email}
          {usuario?.isAdmin && " (admin)"}
          <button onClick={sair}>Sair</button>
        </span>
      </header>
      <main>
        <CrudTela key={tela.id} tela={tela} />
      </main>
    </>
  );
}
