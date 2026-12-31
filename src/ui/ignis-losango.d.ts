/** Tipos do web component `<ignis-losango>`, que é JavaScript puro. */
import type { EstadoDoLosango } from "../rosto";

/** Em que superfície a peça está: só muda o tom do contorno. */
export type FundoDoLosango = "escuro" | "claro";

/** A lista das peças mora em `pecasDoLosango.ts`, que é o único lugar que as conhece. */
export type { PecaDoLosango } from "./pecasDoLosango";
import type { PecaDoLosango } from "./pecasDoLosango";

/** A peça que vale para quem não pede nenhuma: a que o usuário escolheu nas Configurações. */
export declare function pecaDoApp(): PecaDoLosango;

/** Troca a peça de todo mundo que não pediu uma. Valor desconhecido volta ao padrão. */
export declare function escolheAPeca(qual: unknown): void;

/** Gestos que acontecem uma vez e param, em segundos. */
export declare const UMA_VEZ: Partial<Record<EstadoDoLosango, number>>;

/** Quadro representativo de cada estado, para quando nada pode se mexer. */
export declare const POSE: Record<EstadoDoLosango, number>;

/** O conteúdo do SVG de reserva de uma peça, na grossura de traço que o tamanho pede. */
export declare function desenha(peca: PecaDoLosango, tamanho: number): string;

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
  peca: PecaDoLosango,
  lado: number,
  fundo: FundoDoLosango,
  t: number,
  fim: boolean,
  pequeno?: boolean,
): string;

export declare class IgnisLosango extends HTMLElement {
  get peca(): PecaDoLosango;
  set peca(valor: PecaDoLosango | null);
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
