// Em que superfície um elemento está, medida na cor que o fundo tem de verdade e mantida em dia
// enquanto o app está aberto.
//
// Quem desenha por cima precisa disto para o contorno aparecer. A decisão é sempre pela COR,
// nunca pelo id do tema: assim vale nos temas claros e nos que o usuário criou, que o aplicativo
// não conhece. A conta está em `corDoFundo.ts`; aqui fica só quando medir.

import { useCallback, useEffect, useLayoutEffect, useState, type RefObject } from "react";
import { superficieDe, type Superficie } from "./corDoFundo";

/** Quem quer saber que a pintura mudou, e o observador que avisa todo mundo. */
const ouvintes = new Set<() => void>();
let vigia: MutationObserver | null = null;

/**
 * Avisa quando as cores da raiz mudam, que é o que trocar de tema faz (`applyTheme` reescreve as
 * variáveis no `documentElement`). Um observador só serve a todas as peças da tela, e ele pega
 * também a troca feita na outra janela, porque ela chega à raiz do mesmo jeito.
 */
function ouvirAPintura(aviso: () => void): () => void {
  ouvintes.add(aviso);
  if (!vigia && typeof MutationObserver === "function" && typeof document !== "undefined") {
    vigia = new MutationObserver(() => {
      for (const o of ouvintes) o();
    });
    vigia.observe(document.documentElement, { attributes: true, attributeFilter: ["style", "class", "data-theme"] });
  }
  return () => {
    ouvintes.delete(aviso);
    if (!ouvintes.size) {
      vigia?.disconnect();
      vigia = null;
    }
  };
}

/**
 * A superfície onde o elemento está. `dado` é a resposta de quem já sabe: passando um valor, nada
 * é medido e ele manda.
 *
 * Mede ao montar, a cada troca de tema e sempre que o componente redesenha — que é quando a
 * superfície de baixo pode ter mudado (aba ativa, item selecionado, modal por cima). Nunca a cada
 * quadro: a figura 3D se mexe dentro do web component, sem passar pelo React.
 */
export function useFundoDoElemento(ref: RefObject<HTMLElement | null>, dado?: Superficie): Superficie {
  const [medido, setMedido] = useState<Superficie>("escuro");
  const medir = useCallback(() => {
    if (ref.current) setMedido(superficieDe(ref.current));
  }, [ref]);
  // sem lista de dependências de propósito: vale a cada desenho, e aí a superfície já está pintada
  useLayoutEffect(() => {
    if (!dado) medir();
  });
  useEffect(() => (dado ? undefined : ouvirAPintura(medir)), [dado, medir]);
  return dado ?? medido;
}
