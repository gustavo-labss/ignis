// O texto que o disco recusou fica guardado aqui, fora das telas, um por arquivo: cada dia da daily,
// cada anotação. Trocar de anotação, abrir a daily ou ir para outra aba desmonta a tela, e o que não
// foi gravado iria junto. Aqui ele espera: aparece de volta ao voltar à tela, vai de novo quando o
// IGNIS fecha e, se ainda assim não der, quem fecha vê o motivo em vez de fechar calado.
// Duas regras que o guardado de uma tela só não dava conta:
// - o sucesso de um arquivo não apaga a falha de outro: cada um tem o seu lugar aqui;
// - uma tentativa nunca passa por cima de uma versão mais nova do mesmo arquivo, nem da que a conta
//   trouxe: assim que o disco muda por outra mão, o que estava esperando é descartado.
import { useSyncExternalStore } from "react";

export type Pendencia = {
  /** Um arquivo: "daily/2026-01-31.md", "notas/<id>". */
  chave: string;
  /** O que o usuário escreveu e não chegou ao disco. */
  texto: string;
  /** Quando essa edição aconteceu: uma tentativa velha não entra por cima de uma mais nova. */
  quando: number;
  /** O recado pronto, com o motivo do disco, para a barra e para a janela de fechar. */
  motivo: string;
  /** Grava este mesmo texto de novo. Não precisa da tela de pé. */
  gravar: () => Promise<unknown>;
};

const faltando = new Map<string, Pendencia>();
/** O que sabemos que está no disco, por arquivo: muda quando gravamos e quando a tela lê. */
const noDisco = new Map<string, string>();
const ouvintes = new Set<() => void>();
const avisar = () => {
  for (const f of [...ouvintes]) f();
};

/** O disco recusou este texto: ele fica esperando. */
export function naoGravou(p: Pendencia): void {
  const atual = faltando.get(p.chave);
  // Já há coisa mais nova esperando por este arquivo: a antiga não volta.
  if (atual && atual.quando > p.quando) return;
  faltando.set(p.chave, p);
  avisar();
}

/** Gravou: o que esperava por este arquivo já está no disco, se não for mais novo que o gravado. */
export function gravou(chave: string, quando: number, texto: string): void {
  noDisco.set(chave, texto);
  esquecer(chave, quando);
}

/** Este arquivo não espera mais nada: foi excluído, e o que ficou para trás não o traz de volta. */
export const naoEsperaMais = (chave: string) => esquecer(chave, Infinity);

function esquecer(chave: string, quando: number): void {
  const atual = faltando.get(chave);
  if (!atual || atual.quando > quando) return;
  faltando.delete(chave);
  avisar();
}

/**
 * O que o disco tem agora deste arquivo, na leitura da tela. Devolve o que a tela deve mostrar: o
 * que ficou esperando, para ele não sumir ao voltar, ou o do disco quando ele mudou por outra mão
 * (a conta trouxe, outra janela gravou) — aí o que esperava é descartado, em vez de apagar o mais novo.
 */
export function doDisco(chave: string, texto: string): string {
  const atual = faltando.get(chave);
  const sabido = noDisco.get(chave);
  noDisco.set(chave, texto);
  if (!atual) return texto;
  if (sabido === undefined || sabido === texto) return atual.texto;
  faltando.delete(chave);
  avisar();
  return texto;
}

/** O que ficou esperando por este arquivo. */
export const oQueFaltou = (chave: string) => faltando.get(chave);

/** Quantos arquivos têm texto que não chegou ao disco. */
export const quantasFaltam = () => faltando.size;

/** O motivo de cada arquivo que não chegou ao disco, para a janela de fechar. */
export const motivos = () => [...faltando.values()].map((p) => p.motivo);

/** Tenta de novo tudo o que o disco recusou. Nunca falha para quem chama: o que não der continua aqui. */
export async function gravarDeNovo(): Promise<void> {
  await Promise.allSettled([...faltando.values()].map((p) => p.gravar()));
}

/** Para os testes: começa de novo, sem nada esperando. */
export function limparPendencias(): void {
  faltando.clear();
  noDisco.clear();
  avisar();
}

function ouvir(f: () => void): () => void {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}

/** Quantos arquivos estão esperando o disco, numa tela que se repinta quando isso muda. */
export const usePendencias = () => useSyncExternalStore(ouvir, quantasFaltam, quantasFaltam);
