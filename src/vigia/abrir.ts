// Como um cartão de aviso pede para abrir a janela "Pendências" ou a conversa de um bot. Só um recado
// entre duas peças da mesma tela: quem abre de verdade é o PendenciasNaTela, que se inscreve aqui.
const ouvintes = new Set<() => void>();
const deConversa = new Set<(bot: string) => void>();

export function abrirPendencias() {
  for (const f of ouvintes) f();
}

export function aoPedirPendencias(f: () => void) {
  ouvintes.add(f);
  return () => void ouvintes.delete(f);
}

export function abrirConversa(bot: string) {
  for (const f of deConversa) f(bot);
}

export function aoPedirConversa(f: (bot: string) => void) {
  deConversa.add(f);
  return () => void deConversa.delete(f);
}
