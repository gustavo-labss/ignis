// Os anexos na tela: as miniaturas antes de enviar, o que foi junto numa mensagem e o colar ou arrastar.
import { useEffect, useState, type ClipboardEvent, type DragEvent } from "react";
import { nomeDoCaminho } from "./anexos";
import { anexar, removerAnexo, type Anexo } from "./rascunhos";
import { BotaoIcone, Icone, TextoCortavel } from "./ui";
import "./AnexosNaTela.css";

export function Miniaturas({
  bot,
  anexos,
  travado,
  onRemover = (chave) => removerAnexo(bot, chave),
}: {
  bot: string;
  anexos: Anexo[];
  travado: boolean;
  onRemover?: (chave: number) => void;
}) {
  if (!anexos.length) return null;
  return (
    <ul className="anexos" aria-label="Imagens anexadas">
      {anexos.map((a) => (
        <li key={a.chave} className="anexo">
          {a.url ? <img src={a.url} alt={a.nome} /> : <span className="anexo-sem-imagem" role="img" aria-label={a.nome}><Icone nome="anexo" /></span>}
          <BotaoIcone className="anexo-remover" rotulo={`Remover ${a.nome}`} tamanho="p" desativado={travado} icone={<Icone nome="fechar" />} onClick={() => onRemover(a.chave)} />
        </li>
      ))}
    </ul>
  );
}

/** Na conversa: o nome de cada imagem que foi junto. A dica mostra o nome inteiro quando ele não cabe. */
export function AnexosDaMensagem({ caminhos }: { caminhos: string[] }) {
  return (
    <ul className="anexos-enviados" aria-label={caminhos.length === 1 ? "1 imagem anexada" : `${caminhos.length} imagens anexadas`}>
      {caminhos.map((c) => (
        <li key={c}>
          <Icone nome="anexo" />
          <TextoCortavel texto={nomeDoCaminho(c)} />
        </li>
      ))}
    </ul>
  );
}

const temArquivo = (dados: DataTransfer) => dados.types.includes("Files");

/** Colar e arrastar imagens numa área. Com `ativo` falso, nada é aceito. */
export function useColarESoltar(bot: string, ativo: boolean) {
  const [soltando, setSoltando] = useState(false);
  // Um arquivo solto fora da área abriria no lugar do aplicativo: enquanto a conversa existe, é recusado.
  useEffect(() => {
    const recusar = (e: globalThis.DragEvent) => {
      if (e.defaultPrevented || !e.dataTransfer || !temArquivo(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "none";
    };
    window.addEventListener("dragover", recusar);
    window.addEventListener("drop", recusar);
    return () => {
      window.removeEventListener("dragover", recusar);
      window.removeEventListener("drop", recusar);
    };
  }, []);

  const area = {
    onPaste: (e: ClipboardEvent) => {
      const arquivos = [...e.clipboardData.files];
      if (!ativo || !arquivos.length) return;
      // Planilha e editor de texto copiam o texto e uma figura dele: aí vale o texto.
      const texto = e.clipboardData.getData("text/plain");
      if (texto && !arquivos.some((a) => texto.includes(a.name))) return;
      e.preventDefault();
      void anexar(bot, arquivos);
    },
    onDragOver: (e: DragEvent) => {
      if (!ativo || !temArquivo(e.dataTransfer)) return;
      e.preventDefault();
      e.dataTransfer.dropEffect = "copy";
      setSoltando(true);
    },
    onDragLeave: (e: DragEvent) => {
      if (!e.currentTarget.contains(e.relatedTarget as Node | null)) setSoltando(false);
    },
    onDrop: (e: DragEvent) => {
      setSoltando(false);
      if (!ativo || !temArquivo(e.dataTransfer)) return;
      e.preventDefault();
      void anexar(bot, [...e.dataTransfer.files]);
    },
  };
  return { area, soltando: soltando && ativo };
}
