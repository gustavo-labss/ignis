/** Tipos do web component `<ignis-losango>`, que é JavaScript puro. */
import type { EstadoDoLosango } from "../rosto";

/** Em que superfície a peça está: só muda o tom do contorno. */
export type FundoDoLosango = "escuro" | "claro";

/** As quatro peças da rodada 3: lâminas, aresta com cristal, só aresta e só cristal. */
export type PecaDoLosango = "5" | "6A" | "6B" | "6C";

/** A peça 3D de cada estado. */
export declare const PECA_DO_ESTADO: Record<EstadoDoLosango, PecaDoLosango>;

/** Gestos que acontecem uma vez e param, em segundos. */
export declare const UMA_VEZ: Partial<Record<EstadoDoLosango, number>>;

/** Quadro representativo de cada estado, para quando nada pode se mexer. */
export declare const POSE: Record<EstadoDoLosango, number>;

/** O conteúdo do SVG de reserva de um estado, na grossura de traço que o tamanho pede. */
export declare function desenha(estado: EstadoDoLosango, tamanho: number): string;

/** Em que ponto do gesto o estado está, e se ele já acabou. */
export declare function quadroDoEstado(
  estado: EstadoDoLosango,
  inicio: number,
  agora: number,
  reduzido: boolean,
): { t: number; fim: boolean };

/** A chave de um desenho: quem tem a mesma recebe cópia do mesmo quadro. */
export declare function chaveDoDesenho(
  estado: EstadoDoLosango,
  lado: number,
  fundo: FundoDoLosango,
  t: number,
  fim: boolean,
): string;

export declare class IgnisLosango extends HTMLElement {
  get estado(): EstadoDoLosango;
  set estado(valor: EstadoDoLosango);
  get tamanho(): number;
  set tamanho(valor: number);
  get fundo(): FundoDoLosango;
  set fundo(valor: FundoDoLosango);
}

declare global {
  interface HTMLElementTagNameMap {
    "ignis-losango": IgnisLosango;
  }
}
