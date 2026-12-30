import { createElement } from "react";
import type { EstadoDaEngrenagem, Tipo } from "../rosto";
import { useThemeState } from "../themes";
import "./ignis-engrenagem.js";

type Props = {
  tipo?: Tipo;
  estado?: EstadoDaEngrenagem;
  /** Número da faixa do tema. Sem ele, vale a cor do tipo. */
  cor?: number;
  tamanho?: number;
  /** Para quem é ampliado por fora (zoom dos Quadros): desenha com o dobro de pontos. */
  ampliavel?: boolean;
};

/** A engrenagem do IGNIS: é o rosto de bots, terminais e da marca no rodapé. Só enfeite para o leitor de tela. */
export function Engrenagem({ tipo = "calma", estado = "parado", cor, tamanho = 48, ampliavel }: Props) {
  const { colors } = useThemeState();
  return createElement("ignis-engrenagem", {
    tipo,
    estado,
    cor: cor === undefined ? undefined : colors[`lane${cor}` as keyof typeof colors],
    "sem-sombra": tamanho >= 60 ? undefined : "",
    nitidez: ampliavel ? 2 : undefined,
    // texto, e não `true`: num web component o React grava o booleano como atributo vazio, que não esconde
    "aria-hidden": "true",
    style: { width: tamanho },
  });
}
