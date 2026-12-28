import Markdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { openUrl } from "@tauri-apps/plugin-opener";
import "./Marcado.css";

const PARTES: Components = {
  // Link abre no navegador. Só http: um caminho de arquivo na resposta não vira link.
  a: ({ href, children }) =>
    /^https?:/.test(href ?? "") ? (
      <a
        href={href}
        onClick={(e) => {
          e.preventDefault();
          void openUrl(href!);
        }}
      >
        {children}
      </a>
    ) : (
      <span>{children}</span>
    ),
  img: ({ alt }) => <span>{alt}</span>,
  // Tabela larga rola sozinha, sem empurrar a conversa.
  table: ({ children }) => (
    <div className="marcado-tabela">
      <table>{children}</table>
    </div>
  ),
};

/** Texto em Markdown, como o Claude responde. HTML no meio do texto não é interpretado. */
export function Marcado({ texto }: { texto: string }) {
  return (
    <div className="marcado">
      <Markdown remarkPlugins={[remarkGfm]} components={PARTES}>
        {texto}
      </Markdown>
    </div>
  );
}

/** O mesmo texto sem as marcas, para uma linha de prévia. */
export const semMarcas = (texto: string) => texto.replace(/[*`#>]+|^\s*-\s/gm, "").replace(/\s+/g, " ").trim();
