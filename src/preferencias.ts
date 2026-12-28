// Preferências do editor e do terminal, escolhidas na página de configurações. Valem nas duas janelas.
import { useSyncExternalStore } from "react";

const KEY = "icarus.preferencias";

export type Preferencias = {
  editorFonte: number;
  editorQuebra: boolean;
  editorSugestoes: boolean;
  editorSalvarSozinho: boolean;
  /** Rodar a verificação do projeto a cada salvamento. */
  editorVerificar: boolean;
  termFonte: number;
  termPiscar: boolean;
  /** Linhas que dá para rolar para cima. */
  termLinhas: number;
  /** Compactar a conversa do Claude quando o contexto passar de `compactarEm` por cento. */
  compactar: boolean;
  compactarEm: number;
};

const PADRAO: Preferencias = { editorFonte: 13, editorQuebra: false, editorSugestoes: true, editorSalvarSozinho: false, editorVerificar: true, termFonte: 13, termPiscar: true, termLinhas: 5000, compactar: true, compactarEm: 75 };

export const FONTES = [11, 12, 13, 14, 15, 16, 18, 20];
export const LIMITES = [50, 60, 70, 75, 80];
export const LINHAS = [1000, 5000, 20000];

function ler(): Preferencias {
  try {
    const salvo = JSON.parse(localStorage.getItem(KEY) ?? "{}") ?? {};
    // Só entra o que tem o tipo certo; o resto fica no padrão.
    const certas = Object.entries(PADRAO).map(([k, v]) => [k, typeof salvo[k] === typeof v ? salvo[k] : v]);
    return Object.fromEntries(certas) as Preferencias;
  } catch {
    return PADRAO;
  }
}

let atual = ler();
const ouvintes = new Set<() => void>();
const avisar = () => ouvintes.forEach((f) => f());

// A outra janela mudou alguma coisa.
window.addEventListener("storage", (e) => {
  if (e.key !== KEY) return;
  atual = ler();
  avisar();
});

export const preferencias = () => atual;

export function mudarPreferencias(novas: Partial<Preferencias>) {
  atual = { ...atual, ...novas };
  localStorage.setItem(KEY, JSON.stringify(atual));
  avisar();
}

export function ouvirPreferencias(f: () => void): () => void {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
}

export const usePreferencias = () => useSyncExternalStore(ouvirPreferencias, preferencias);
