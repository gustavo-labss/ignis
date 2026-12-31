// As peças que o losango sabe desenhar. Esta lista é o único lugar que as conhece: quem quiser
// acrescentar uma quinta peça acrescenta uma linha aqui, ensina o motor 3D a construí-la
// (CONSTRUTORES, em losango3d.ts) e desenha a reserva dela (desenha(), em ignis-losango.js) —
// as telas e o campo das Configurações saem de graça.
//
// A peça é escolha do usuário, em Configurações > Layout, e vale para o app inteiro. O estado
// (trabalhando, dormindo, erro…) não escolhe mais a peça: ele manda só no movimento.

export const PECAS = [
  { id: "5", nome: "Folhas", nota: "Folhas empilhadas que abrem em leque" },
  { id: "6A", nome: "Completo", nota: "Arestas com o cristal dentro" },
  { id: "6B", nome: "Linhas", nota: "Só as arestas" },
  { id: "6C", nome: "Cristal", nota: "A peça cheia, lapidada" },
] as const;

export type PecaDoLosango = (typeof PECAS)[number]["id"];

/** A peça de quem nunca escolheu, e para onde volta todo valor desconhecido. */
export const PECA_PADRAO: PecaDoLosango = "6A";

/** É uma peça que existe? Serve para não confiar no que vem gravado nem no que vem do atributo. */
export function ehPeca(valor: unknown): valor is PecaDoLosango {
  return PECAS.some((p) => p.id === valor);
}

/** A peça pedida, ou o padrão quando ela não existe (versão nova, arquivo mexido à mão). */
export function pecaOuPadrao(valor: unknown): PecaDoLosango {
  return ehPeca(valor) ? valor : PECA_PADRAO;
}
