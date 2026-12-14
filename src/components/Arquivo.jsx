// Mostra um arquivo do Storage: imagem (miniatura) ou link para abrir.
import { useEffect, useState } from "react";
import { arquivos } from "../api/rayfin";

// valor: referência salva (fabric://arquivos/...) ou File escolhido e ainda não enviado (mostra direto do computador)
export function Imagem({ valor, tamanho = 48 }) {
  const [url, setUrl] = useState(null);
  useEffect(() => {
    let vivo = true;
    setUrl(null);
    if (valor instanceof Blob) {
      const local = URL.createObjectURL(valor);
      setUrl(local);
      return () => URL.revokeObjectURL(local);
    }
    if (valor) arquivos.url(valor).then((u) => vivo && setUrl(u)).catch(() => {});
    return () => {
      vivo = false;
    };
  }, [valor]);
  if (!valor) return null;
  if (!url) return <span className="miniatura vazia" style={{ width: tamanho, height: tamanho }} />;
  return <img className="miniatura" src={url} alt="" style={{ width: tamanho, height: tamanho }} />;
}

export function LinkArquivo({ valor }) {
  if (!valor) return null;
  if (valor instanceof Blob) return <span>{valor.name}</span>; // ainda não enviado
  async function abrir(ev) {
    ev.preventDefault();
    const url = await arquivos.url(valor);
    const a = document.createElement("a");
    a.href = url;
    a.download = arquivos.nome(valor);
    a.click();
  }
  return (
    <a href="#" onClick={abrir}>
      {arquivos.nome(valor)}
    </a>
  );
}
