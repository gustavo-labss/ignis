// A prioridade da tarefa: P1 (primeiro), P2 e P3. Guardada em `kanban-marcas.json` (ver src/marcas.ts),
// nunca no `kanban.json`, porque uma versão antiga do IGNIS apagaria o campo ao regravar o quadro.
import type { Card } from "./board";

export const PRIORIDADES = ["P1", "P2", "P3"] as const;
export type Prioridade = (typeof PRIORIDADES)[number];

export const ehPrioridade = (v: unknown): v is Prioridade => PRIORIDADES.some((p) => p === v);

/** Quem escreveu a prioridade no título ("P1 · Arrumar o login") continua vendo a etiqueta. Nada é regravado. */
const NO_TITULO = /^\s*(P[123])\s*(?:·|:|-|–|\.)\s+/;
export const doTitulo = (title: string): Prioridade | undefined => {
  const achou = NO_TITULO.exec(title)?.[1];
  return ehPrioridade(achou) ? achou : undefined;
};

/** A prioridade que vale para este cartão: a escolhida; na falta dela, a que está escrita no título. */
export const de = (card: Card): Prioridade | undefined => card.prioridade ?? doTitulo(card.title);

/** A cor só ajuda; quem diz a prioridade é o texto da etiqueta. */
export const TOM: Record<Prioridade, "erro" | "destaque" | "neutro"> = { P1: "erro", P2: "destaque", P3: "neutro" };

export const SEM = "";
export const OPCOES = [{ valor: SEM, rotulo: "Sem prioridade" }, ...PRIORIDADES.map((p) => ({ valor: p, rotulo: p }))];

/**
 * As opções do seletor para este cartão. Com a prioridade escrita no título, "Sem prioridade" não
 * é verdade: o cartão continua com a etiqueta. O seletor diz de onde ela vem.
 */
export const opcoesPara = (card: Pick<Card, "title">) => {
  const noTitulo = doTitulo(card.title);
  return noTitulo ? [{ valor: SEM, rotulo: `${noTitulo} (do título)` }, ...OPCOES.slice(1)] : OPCOES;
};

/** O que entra no cartão ao escolher no seletor. Sem prioridade, o campo nem existe. */
export const escolhida = (valor: string): Pick<Card, "prioridade"> => (ehPrioridade(valor) ? { prioridade: valor } : {});
