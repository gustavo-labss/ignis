// O repositório dos dados (espelho em .md com Git local): o que o Rust devolve e o que a tela diz.
// Os comandos estão em src-tauri/src/espelho; o formato, no LEIA-ME de lá.
import type { Prefs } from "./prefsDaConta";

export type Barrado = { arquivo: string; linha: number; tipo: string; trecho: string; marca: string };
export type Fora = { arquivo: string; motivo: string };
export type Relatorio = {
  pasta: string;
  arquivos: number;
  removidos: number;
  barrados: Barrado[];
  fora: Fora[];
  commit: boolean;
  /** Os arquivos foram gravados, mas o Git não registrou. */
  aviso: string | null;
};
export type Restauro = { arquivos: number; fora: Fora[]; preferencias: string | null };

const contar = (n: number, um: string, varios: string) => `${n} ${n === 1 ? um : varios}`;

export function resumoDaExportacao(r: Relatorio): string {
  const partes = [`${contar(r.arquivos, "arquivo", "arquivos")} em ${r.pasta}.`];
  if (r.removidos) partes.push(`${contar(r.removidos, "saiu", "saíram")} porque não existem mais.`);
  if (!r.aviso) partes.push(r.commit ? "Registrado no Git." : "Nada mudou desde a última vez.");
  partes.push("Nada foi enviado.");
  return partes.join(" ");
}

export function resumoDaRestauracao(r: Restauro): string {
  if (!r.arquivos) return "Nada foi restaurado: não havia o que acrescentar.";
  return `${contar(r.arquivos, "arquivo restaurado", "arquivos restaurados")}. O que já existia aqui não mudou.`;
}

/** Linha 0 é o nome do arquivo ou o título. */
export const ondeEsta = (b: Barrado) => (b.linha ? `linha ${b.linha}` : "no nome");

/** A marca identifica a linha: liberada uma vez, sai de todos os avisos iguais daquele arquivo. */
export const semOLiberado = (lista: Barrado[], liberado: Barrado) =>
  lista.filter((b) => b.arquivo !== liberado.arquivo || b.marca !== liberado.marca);

/** Das preferências restauradas, só as que este computador ainda não tem: restaurar nunca passa por cima. */
export function prefsQueFaltam(texto: string | null, aqui: Prefs): Prefs {
  let vindas: unknown;
  try {
    vindas = JSON.parse(texto ?? "{}");
  } catch {
    return {};
  }
  if (!vindas || typeof vindas !== "object") return {};
  return Object.fromEntries(Object.entries(vindas).filter(([nome, v]) => typeof v === "string" && !(nome in aqui)));
}

// ---------- Onde está o repositório de cada conta ----------

function mapa(texto: string | null): Record<string, string> {
  try {
    const v: unknown = JSON.parse(texto ?? "{}");
    return v && typeof v === "object" ? (v as Record<string, string>) : {};
  } catch {
    return {};
  }
}

/** A pasta guardada para a conta, ou `null`: o repositório dela ainda não foi criado. */
export function pastaDaConta(guardado: string | null, conta: string): string | null {
  const pasta = mapa(guardado)[conta];
  return typeof pasta === "string" && pasta ? pasta : null;
}

export const comAPasta = (guardado: string | null, conta: string, pasta: string) => JSON.stringify({ ...mapa(guardado), [conta]: pasta });
