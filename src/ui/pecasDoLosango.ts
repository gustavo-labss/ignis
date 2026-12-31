// As peças que o losango sabe desenhar, e como cada uma se mexe. Esta lista é o único lugar que
// as conhece: quem quiser acrescentar uma quinta peça acrescenta uma linha aqui, ensina o motor 3D
// a construí-la (CONSTRUTORES, em losango3d.ts) e desenha a reserva dela (desenha(), em
// ignis-losango.js) — as telas e o campo das Configurações saem de graça.
//
// A peça é escolha do usuário, em Configurações > Layout, e vale para o app inteiro. O estado
// (trabalhando, dormindo, erro…) não escolhe mais a peça: ele escolhe o MOVIMENTO, e o movimento
// de cada peça está aqui, em `movimentos`. Peça que não diz nada para um estado flutua.
//
// Hoje só existem dois movimentos, e de propósito: vêm protótipos novos do Designer, e trocar ou
// acrescentar movimento tem de ser mexer só neste arquivo (mais o gesto correspondente no motor).

/**
 * O que uma peça pode fazer. Quem não diz nada, flutua.
 * `dura` é quanto o movimento leva, em segundos, quando ele acontece uma vez só e para (um salto,
 * um tremor); `0` é o que não acaba. Quem precisa disso é o relógio do componente, para parar de
 * pedir quadros — e é por isso que a duração mora aqui, com o movimento, e não lá.
 */
export const MOVIMENTOS = {
  /** Sobe e desce devagar, sem se mexer por dentro. É o repouso de todas as peças. */
  flutua: { nota: "flutua", dura: 0 },
  /** Flutua e, por dentro, gira sem parar. Hoje só as Folhas, enquanto o bot trabalha. */
  gira: { nota: "gira sem parar", dura: 0 },
} as const satisfies Record<string, { nota: string; dura: number }>;

export type Movimento = keyof typeof MOVIMENTOS;

/** O movimento de quem não declarou nada para aquele estado. */
export const MOVIMENTO_PADRAO: Movimento = "flutua";

/**
 * Quanto leva a passagem de um movimento para o outro, em segundos. O componente conta o tempo
 * desde que o estado entrou e entrega essa conta ao motor, que usa estes segundos para abrir ao
 * começar e fechar ao parar, sem pulo. Passado este tempo, a conta trava: aí todo mundo que está
 * no mesmo movimento volta a repartir o mesmo desenho.
 */
export const PASSAGEM = 0.4;

export const PECAS = [
  { id: "5", nome: "Folhas", nota: "Folhas empilhadas; girando, abrem em leque", movimentos: { trabalhando: "gira" } },
  { id: "6A", nome: "Completo", nota: "Arestas com o cristal dentro", movimentos: {} },
  { id: "6B", nome: "Linhas", nota: "Só as arestas", movimentos: {} },
  { id: "6C", nome: "Cristal", nota: "A peça cheia, lapidada", movimentos: {} },
] as const satisfies readonly { id: string; nome: string; nota: string; movimentos: Partial<Record<string, Movimento>> }[];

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

/**
 * Como `peca` se mexe em `estado`. Peça que não declara nada para aquele estado flutua — é a
 * regra, e não um esquecimento: enquanto o movimento não existe, a peça fica calma.
 */
export function movimentoDaPeca(peca: unknown, estado: unknown): Movimento {
  const dela = PECAS.find((p) => p.id === peca)?.movimentos as Partial<Record<string, Movimento>> | undefined;
  const qual = dela?.[String(estado)];
  return qual && qual in MOVIMENTOS ? qual : MOVIMENTO_PADRAO;
}

/** Quanto `movimento` dura, em segundos; `0` quando ele não acaba. */
export function duracaoDoMovimento(movimento: unknown): number {
  const m = MOVIMENTOS[movimento as Movimento] as { dura: number } | undefined;
  return m ? m.dura : 0;
}
