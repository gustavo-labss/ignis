// Como um cartão de aviso pede para abrir a janela "Pendências" ou a conversa de um bot. Só um recado
// entre duas peças da mesma tela: quem abre de verdade é o PendenciasNaTela, que se inscreve aqui.
const ouvintes = new Set<() => void>();
const deConversa = new Set<(bot: string) => unknown>();

export function abrirPendencias() {
  for (const f of ouvintes) f();
}

export function aoPedirPendencias(f: () => void) {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}

/**
 * Espera a conversa abrir de verdade: os bots podem estar em outra janela, e quem pediu só se dá por
 * atendido depois. Sem ninguém para mostrá-la, é uma falha — não um pedido que some sem nada acontecer.
 */
export function abrirConversa(bot: string): Promise<unknown> {
  if (!deConversa.size) return Promise.reject(new Error("não há lista de pendências nesta tela para abrir a conversa"));
  return Promise.all([...deConversa].map((f) => f(bot)));
}

export function aoPedirConversa(f: (bot: string) => unknown) {
  deConversa.add(f);
  return () => void deConversa.delete(f);
}
