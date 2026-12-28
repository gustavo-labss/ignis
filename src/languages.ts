import { useEffect, useState } from "react";
import type { Extension } from "@codemirror/state";
import { LanguageDescription } from "@codemirror/language";
import { languages } from "@codemirror/language-data";

/** Extensões que o catálogo do editor não conhece, ligadas à linguagem mais próxima. */
const APELIDOS: Record<string, string> = {
  csproj: "XML", vbproj: "XML", fsproj: "XML", props: "XML", targets: "XML", slnx: "XML", config: "XML", resx: "XML", xaml: "XML", nuspec: "XML",
  cshtml: "HTML", razor: "HTML", aspx: "HTML", ascx: "HTML", master: "HTML",
  "code-workspace": "JSON", jsonc: "JSON",
  mts: "TypeScript", cts: "TypeScript",
};

export const extensaoDe = (nome: string) => (nome.includes(".") ? nome.split(".").pop()!.toLowerCase() : "");

function descricao(nome: string): LanguageDescription | null {
  const apelido = APELIDOS[extensaoDe(nome)];
  return apelido ? LanguageDescription.matchLanguageName(languages, apelido) : LanguageDescription.matchFilename(languages, nome);
}

/** Realce de sintaxe pelo nome do arquivo. Cada linguagem só é carregada quando aparece. */
export function useLinguagem(nome: string | null): Extension[] {
  const [carregada, setCarregada] = useState<{ nome: string; ext: Extension[] } | null>(null);
  const alvo = nome ? descricao(nome) : null;
  const chave = alvo?.name ?? "";
  useEffect(() => {
    if (!alvo) return;
    let vivo = true;
    alvo
      .load()
      .then((l) => vivo && setCarregada({ nome: alvo.name, ext: [l] }))
      // Sem o realce o arquivo continua editável.
      .catch(() => {});
    return () => {
      vivo = false;
    };
    // `alvo` é o mesmo objeto do catálogo para a mesma linguagem.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chave]);
  return carregada && carregada.nome === chave ? carregada.ext : SEM_LINGUAGEM;
}

const SEM_LINGUAGEM: Extension[] = [];
