// O que recolhe primeiro quando falta largura (docs/prototipos/git-ignis/ESPEC.md, parte 4). Mede a tela, nunca
// a janela: a mesma tela pode estar numa coluna ou numa janela só dela. Sem imports, para os testes.

/** Largura do Detalhe encaixado, sem escolha da pessoa. */
const DETALHE = 316;
/** O grafo com a barra nunca fica menor que isto ao lado do Detalhe. */
const CENTRO_MIN = 400;
/** A lista do Git sem escolha da pessoa (--git-lista em medidas.css). */
const LISTA = 248;
/**
 * Com menos que isto no centro, a lista passa por cima. A ESPEC fala em 680, mas a margem do app é maior
 * que a do desenho: em 1440 sobram 674 ao lado do Detalhe, e ali a lista tem de ficar encaixada.
 */
const LISTA_AO_LADO = 660;
/** Menor e maior largura que a pessoa escolhe para a lista e para o Detalhe. */
export const LIMITES = { lista: [180, 420], detalhe: [280, 520] } as const;

export function largurasDaTela(tela: number, detalheAberto?: boolean, escolhidas: { lista?: number; detalhe?: number } = {}) {
  // Alargar o Detalhe não faz a lista nem o grafo sumirem: ele para onde os dois ainda cabem no mínimo.
  const teto = tela - CENTRO_MIN - (tela - DETALHE >= LISTA_AO_LADO ? LIMITES.lista[0] : 0);
  const larguraDoDetalhe = escolhidas.detalhe ? Math.max(LIMITES.detalhe[0], Math.min(escolhidas.detalhe, teto)) : DETALHE;
  const detalhePorCima = tela < CENTRO_MIN + larguraDoDetalhe;
  // Sem escolha da pessoa, o Detalhe abre quando cabe ao lado.
  const detalhe = detalheAberto ?? !detalhePorCima;
  const centro = detalhe && !detalhePorCima ? tela - larguraDoDetalhe : tela;
  const alargado = detalhe && !!escolhidas.detalhe;
  return {
    larguraDoDetalhe,
    // Com o Detalhe alargado, a lista encolhe para o grafo continuar legível.
    larguraDaLista: escolhidas.lista || alargado ? Math.max(LIMITES.lista[0], Math.min(escolhidas.lista ?? LISTA, centro - CENTRO_MIN)) : undefined,
    detalhe,
    detalhePorCima,
    centro,
    listaPorCima: centro < (alargado ? CENTRO_MIN + LIMITES.lista[0] : LISTA_AO_LADO),
    soIcones: centro < 1148,
    barraEmDuas: centro < 760,
    soValorDoAmbiente: centro < 480,
  };
}

export type Arrastadas = { etiquetas?: number; grafo?: number };

/** Colunas do grafo para a largura dele. `trilhas` é quantas colunas o desenho usa. */
export function colunasDoGrafo(largura: number, trilhas: number, arrastadas: Arrastadas = {}) {
  const pequeno = largura < 560;
  const padrao = largura < 420 ? 104 : pequeno ? 150 : largura < 900 ? 170 : 230;
  const etiquetas = Math.round(Math.min(arrastadas.etiquetas ?? padrao, largura * 0.45));
  const grafo = Math.round(Math.min(arrastadas.grafo ?? trilhas * 22 + 24, largura * (pequeno ? 0.3 : 0.45)));
  const passo = Math.min(22, Math.max(4, (grafo - 28) / Math.max(1, trilhas - 1)));
  return {
    etiquetas,
    grafo,
    passo,
    autor: largura > 900,
    data: !pequeno,
    codigo: largura > 900,
    zoom: !pequeno,
    iconesNasEtiquetas: largura >= 420,
  };
}
