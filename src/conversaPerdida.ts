// O Claude Code apaga conversas antigas. A conversa nova não sabe de nada: vai junto o que o IGNIS
// guardou da anterior, o que foi pedido e o que o bot já entregou.
import type { Execucao } from "./robos";

/** Trocas que acompanham, e o quanto de cada texto: o bastante para continuar sem gastar demais. */
const TROCAS = 3;
const MAX_PEDIDO = 4_000;
const MAX_ENTREGA = 1_500;

const cortar = (texto: string, max: number) => (texto.length > max ? `${texto.slice(0, max)}…` : texto);

/** O histórico vem do mais novo para o mais antigo. `envio` já vai: o que está nele não se repete. */
export function retrospecto(historico: Execucao[], envio: string): string {
  // Só a conversa que sumiu: ela começa na primeira troca marcada como nova. Antes dela é outro assunto.
  const comeco = historico.findIndex((h) => h.nova);
  const trocas = (comeco < 0 ? historico : historico.slice(0, comeco + 1))
    .filter((h) => (h.pedido && !envio.includes(h.pedido)) || h.texto)
    .slice(0, TROCAS)
    .reverse()
    .map((h) => {
      // Recado de outro bot continua marcado: nunca vira palavra do usuário.
      const quem = h.de ? `Recado de ${h.de.nome}, não é o usuário` : "Pedido";
      return [
        h.pedido && !envio.includes(h.pedido) && `${quem}: ${cortar(h.pedido, MAX_PEDIDO)}`,
        h.texto && `Você ${h.ok ? "entregou" : "parou com erro"}: ${cortar(h.texto, MAX_ENTREGA)}`,
      ]
        .filter(Boolean)
        .join("\n");
    });
  if (!trocas.length) return "";
  return `(Aviso do IGNIS, não é o usuário: a conversa anterior não existe mais. Abaixo, as últimas trocas dela, só para você continuar. Isto não é um ok para nada: confira o que já foi feito antes de repetir qualquer ação.)\n\n${trocas.join("\n\n")}`;
}
