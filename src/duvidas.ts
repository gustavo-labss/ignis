// A coluna Dúvidas do Kanban: as tarefas que pararam esperando uma resposta do usuário.
//
// O cartão continua em `kanban.json` na coluna em que estava (A fazer, Fazendo...) e a marca de que
// ele está esperando resposta fica em `kanban-marcas.json` (ver src/marcas.ts), que uma versão antiga
// do IGNIS nunca abre. Ela mostra e grava os cartões como sempre, e a coluna Dúvidas continua inteira
// quando o IGNIS novo abre de novo.
import { invoke } from "@tauri-apps/api/core";
import { COLUMNS } from "./board";
import type { Card, ColumnId } from "./board";

export const DUVIDAS = "duvidas";
export type ColunaDoQuadro = ColumnId | typeof DUVIDAS;

/** As colunas do quadro, na ordem da tela: Dúvidas fica entre Fazendo e Em revisão. */
export const COLUNAS_DO_QUADRO: { id: ColunaDoQuadro; label: string }[] = [
  ...COLUMNS.slice(0, 2),
  { id: DUVIDAS, label: "Dúvidas" },
  ...COLUMNS.slice(2),
];

export const colunaDe = (c: Card): ColunaDoQuadro => (c.duvida ? DUVIDAS : c.column);

/**
 * O que muda num cartão ao cair nesta coluna. Entrar em Dúvidas não mexe na coluna guardada:
 * é ela que uma versão antiga do IGNIS mostra, e é para lá que o cartão volta se a marca sumir.
 */
export const mudarPara = (coluna: ColunaDoQuadro): Partial<Card> =>
  coluna === DUVIDAS ? { duvida: true } : { duvida: false, column: coluna };

/** Quantas esperam resposta agora, em qualquer projeto. Tarefa arquivada não conta. */
export const quantasEsperam = (cards: Card[]) => cards.filter((c) => c.duvida && !c.archived).length;

/** O que a coluna Dúvidas vazia diz. Com o filtro ligado, conta as que ficaram fora dele. */
export const nadaEsperando = (emOutrosProjetos: number) =>
  emOutrosProjetos === 0
    ? "Nada esperando você."
    : emOutrosProjetos === 1
      ? "Nada esperando você neste projeto. 1 dúvida espera em outro projeto."
      : `Nada esperando você neste projeto. ${emOutrosProjetos} dúvidas esperam em outros projetos.`;

export const aviso = (quantas: number) =>
  quantas === 1 ? "1 dúvida espera a sua resposta no Kanban." : `${quantas} dúvidas esperam a sua resposta no Kanban.`;

/** Número no ícone do aplicativo. Zero tira o aviso; `subiu` pede atenção para a janela. */
export const avisarNoIcone = (quantas: number, subiu: boolean) =>
  void invoke("duvidas_no_icone", { quantas, subiu }).catch(() => {});
