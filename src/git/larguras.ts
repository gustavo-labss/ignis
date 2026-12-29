// O que recolhe primeiro quando falta largura (docs/prototipos/git-ignis/ESPEC.md, parte 4). Mede a tela, nunca
// a janela: a mesma tela pode estar numa coluna ou numa janela só dela. Sem imports, para os testes.

/** Largura do Detalhe encaixado. */
const DETALHE = 316;
/** O grafo com a barra nunca fica menor que isto ao lado do Detalhe. */
const CENTRO_MIN = 400;

export function largurasDaTela(tela: number, detalheAberto?: boolean) {
  const detalhePorCima = tela < CENTRO_MIN + DETALHE;
  // Sem escolha da pessoa, o Detalhe abre quando cabe ao lado.
  const detalhe = detalheAberto ?? !detalhePorCima;
  const centro = detalhe && !detalhePorCima ? tela - DETALHE : tela;
  return {
    detalhe,
    detalhePorCima,
    centro,
    // A ESPEC fala em 680, mas a margem do app é maior que a do desenho: em 1440 sobram 674 ao lado do
    // Detalhe, e ali a lista tem de ficar encaixada.
    listaPorCima: centro < 660,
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
