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

/**
 * A tela precisa de uma pasta aberta para servir para alguma coisa? Sem pasta, o IGNIS fica nos bots:
 * dá para conversar com a Ignis e criar bots antes de escolher um projeto (`_equipe/design/4b-bots-sem-pasta.md`).
 */
export const precisaDePasta = (id: string): boolean => id !== TELA_INICIAL;

/** Sem pasta: os bots, quando estão no menu principal e nesta janela; senão, as boas-vindas. */
export const telaSemPasta = (menuPrincipal: readonly string[], foraDaqui: (id: string) => boolean): "bots" | "boas-vindas" =>
  menuPrincipal.includes(TELA_INICIAL) && !foraDaqui(TELA_INICIAL) ? "bots" : "boas-vindas";
