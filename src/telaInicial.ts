// Que tela o IGNIS mostra ao abrir. É só isto: a ordem dos ícones do menu continua sendo a das barras.
import type { VisaoId } from "./barras";

/** A tela de sempre ao abrir o app. */
export const TELA_INICIAL: VisaoId = "bots";

/**
 * A tela que aparece ao abrir: Bots, quando ela está no menu principal; se alguém tirou os Bots de lá,
 * a primeira do menu. Sem nenhuma tela no menu, não há o que mostrar.
 */
export const telaInicial = (telasDoMenu: readonly VisaoId[]): VisaoId | null =>
  telasDoMenu.includes(TELA_INICIAL) ? TELA_INICIAL : (telasDoMenu[0] ?? null);
