/** Tipos do web component `<ignis-engrenagem>`, que é JavaScript puro. */
import type { EstadoDaEngrenagem, Tipo } from "../rosto";

/** `rosto`: 0 oval, 1 olhos grandes, 2 sorridente. */
export declare const TIPOS: Record<Tipo, { cor: string; brilho: string; dentes: number; rosto: 0 | 1 | 2 }>;

export declare class IgnisEngrenagem extends HTMLElement {
  estado: EstadoDaEngrenagem;
  tipo: Tipo;
  /** Hexadecimal. `null` volta à cor do tipo. */
  get cor(): string;
  set cor(valor: string | null | undefined);
}

declare global {
  interface HTMLElementTagNameMap {
    "ignis-engrenagem": IgnisEngrenagem;
  }
}
