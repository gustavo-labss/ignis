// Combinações de terminal já usadas (modelo, esforço, pasta ou comando), para abrir de novo com um Enter.
import { EFFORTS, MODELS, SHELL_MODEL } from "./claudeOptions";

export type Combinacao = {
  model: string;
  effort: string;
  /** Pasta a partir da aberta; vazio é a própria. */
  pasta: string;
  /** Comando digitado ao abrir (só no terminal simples). */
  comando?: string;
};
export type Recente = Combinacao & { em: number; favorito: boolean };

const KEY = "icarus.termRecentes";
const MAXIMO = 30;

const chave = (c: Combinacao) => [c.model, c.effort, c.pasta, c.comando ?? ""].join("|");
const valido = (r: Recente) =>
  typeof r?.pasta === "string" &&
  (r.model === SHELL_MODEL || (MODELS.some((m) => m.id === r.model) && EFFORTS.some((e) => e.id === r.effort)));

/** Favoritos primeiro, depois os mais novos. */
export function lerRecentes(): Recente[] {
  try {
    const lista = JSON.parse(localStorage.getItem(KEY) ?? "[]");
    return (Array.isArray(lista) ? lista.filter(valido) : []).sort((a, b) => Number(b.favorito) - Number(a.favorito) || b.em - a.em);
  } catch {
    return [];
  }
}

const gravar = (lista: Recente[]) => localStorage.setItem(KEY, JSON.stringify(lista.slice(0, MAXIMO)));

export function lembrar(c: Combinacao) {
  const lista = lerRecentes();
  const antigo = lista.find((r) => chave(r) === chave(c));
  gravar([...lista.filter((r) => r.favorito && r !== antigo), { ...c, em: Date.now(), favorito: antigo?.favorito ?? false }, ...lista.filter((r) => !r.favorito && r !== antigo)]);
}

export function esquecerRecente(c: Combinacao) {
  gravar(lerRecentes().filter((r) => chave(r) !== chave(c)));
}

export function alternarFavorito(c: Combinacao) {
  gravar(lerRecentes().map((r) => (chave(r) === chave(c) ? { ...r, favorito: !r.favorito } : r)));
}
