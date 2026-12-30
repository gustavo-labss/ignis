// A largura que o usuário escolheu para cada coluna. Fica só neste computador (localStorage),
// como as outras preferências de tela: é tamanho de janela, não dado do trabalho.
import { useState } from "react";

export const chaveDaLargura = (onde: string, coluna: string) => `ignis.largura.${onde}.${coluna}`;

export type Larguras = Record<string, number>;

const dentro = (px: number, min: number, max: number) => Math.round(Math.min(max, Math.max(min, px)));

/** As larguras já escolhidas nesta tela, cada uma presa aos limites de hoje. */
export function lerLarguras(onde: string, colunas: readonly string[], min: number, max: number): Larguras {
  const lidas: Larguras = {};
  for (const coluna of colunas) {
    try {
      const px = Number(localStorage.getItem(chaveDaLargura(onde, coluna)));
      if (Number.isFinite(px) && px > 0) lidas[coluna] = dentro(px, min, max);
    } catch {
      return lidas;
    }
  }
  return lidas;
}

/** Guarda a largura de uma coluna; `null` devolve a coluna ao automático. */
export const gravarLargura = (onde: string, coluna: string, px: number | null) => {
  try {
    const chave = chaveDaLargura(onde, coluna);
    if (px === null) localStorage.removeItem(chave);
    else localStorage.setItem(chave, String(px));
  } catch {
    // Sem armazenamento, a largura vale só enquanto a tela estiver aberta.
  }
};

/**
 * As larguras de um quadro ou de uma lista, lembradas entre uma abertura e outra.
 * Coluna sem largura escolhida fica no automático, e é por isso que o valor some do mapa.
 */
export function useLarguras(onde: string, colunas: readonly string[], min: number, max: number) {
  const [larguras, setLarguras] = useState<Larguras>(() => lerLarguras(onde, colunas, min, max));
  return {
    larguras,
    /** Durante o arrasto: só na tela, sem gravar a cada pixel. */
    ajustar: (coluna: string, px: number) => setLarguras((l) => ({ ...l, [coluna]: dentro(px, min, max) })),
    /** Ao soltar ou pelo teclado: fica guardada. */
    guardar: (coluna: string, px: number) => {
      const certa = dentro(px, min, max);
      setLarguras((l) => ({ ...l, [coluna]: certa }));
      gravarLargura(onde, coluna, certa);
    },
    /** Volta ao automático: a coluna divide o espaço com as outras de novo. */
    automatico: (coluna: string) => {
      setLarguras(({ [coluna]: _tirada, ...resto }) => resto);
      gravarLargura(onde, coluna, null);
    },
  };
}

/** O `grid-template-columns` da tela: px para quem tem largura escolhida, `automatica` para o resto. */
export const colunasDaGrade = (colunas: readonly string[], larguras: Larguras, automatica: string) =>
  colunas.map((c) => (larguras[c] ? `${larguras[c]}px` : automatica)).join(" ");

/** Nome da única coluna ajustável das telas de lista e detalhe (Bots, Anotações, Configurações). */
export const LISTA = "lista";

/** O detalhe nunca fica com menos que isto: lista larga em painel estreito não o engole. */
export const DETALHE_MINIMO = 320;

/**
 * A grade de "lista à esquerda, detalhe à direita": a lista ajustável, o resto no que sobrar.
 * A lista para de crescer quando o detalhe chega no mínimo, e nunca fica abaixo do mínimo dela.
 */
export const gradeDaLista = (larguras: Larguras, automatica: string, min: number) => {
  const escolhida = larguras[LISTA];
  const lista = escolhida ? `min(${escolhida}px, max(${min}px, 100% - ${DETALHE_MINIMO}px))` : automatica;
  return `${lista} minmax(0, 1fr)`;
};
