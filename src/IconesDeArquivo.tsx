// Ícones da árvore de arquivos: qual desenho vale para cada nome. O desenho em si é do Icone.
import { Icone, type NomeDeIcone } from "./ui";

export const IconeDePasta = ({ aberta }: { aberta: boolean }) => (
  <Icone nome={aberta ? "pasta-aberta" : "pasta"} style={{ color: aberta ? "var(--text)" : "var(--text-2)" }} />
);

const CODIGO = ["ts", "tsx", "js", "jsx", "rs", "css", "html", "py", "toml", "java", "cs", "sql", "xml", "vue"];

/** O tipo muda o desenho, a cor fica neutra: a cor é só do estado do Git, no nome. */
function desenhoDo(nome: string): NomeDeIcone {
  const ext = nome.includes(".") ? nome.split(".").pop()!.toLowerCase() : "";
  if (ext === "json") return "arquivo-json";
  if (ext === "md") return "arquivo-texto";
  return CODIGO.includes(ext) ? "arquivo-codigo" : "arquivo";
}

export const IconeDeArquivo = ({ nome }: { nome: string }) => <Icone nome={desenhoDo(nome)} style={{ color: "var(--text-2)" }} />;
