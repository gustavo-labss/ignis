/** O que os bots e os terminais estão fazendo, e com que expressão o losango mostra isso. Sem tela. */

export type EstadoDoLosango = "trabalhando" | "duvida" | "raiva" | "feliz" | "esperando" | "dormindo";
/** O que um terminal aberto está fazendo. */
export type Estado = "parado" | "trabalhando" | "concluido" | "erro";
const NO_TERMINAL: Record<Estado, EstadoDoLosango> = { parado: "esperando", trabalhando: "trabalhando", concluido: "feliz", erro: "raiva" };
/** Terminal aberto e parado espera; com a sessão encerrada, dorme. */
export const estadoNoTerminal = (estado: Estado, encerrado = false): EstadoDoLosango =>
  encerrado && estado === "parado" ? "dormindo" : NO_TERMINAL[estado];

/**
 * O que cada estado quer dizer, em palavras. As peças do losango não têm rosto nem símbolo,
 * então o estado só chega a quem não vê a figura por este texto: ele vai no `aria-label` do
 * losango e na dica que aparece ao passar o mouse.
 */
export const TEXTO_DO_ESTADO: Record<EstadoDoLosango, string> = {
  trabalhando: "Trabalhando",
  // Só a dúvida pede resposta do usuário; "esperando" é bot livre ou parado por ele.
  duvida: "Esperando sua resposta",
  esperando: "Disponível",
  dormindo: "Dormindo",
  feliz: "Terminou",
  raiva: "Parou com erro",
};

/** Estar parado quer dizer coisas diferentes conforme o lugar; só o estado "esperando" muda de nome. */
export type OndeEsta = "bot" | "equipe" | "terminal";
const ESPERANDO_ONDE: Record<OndeEsta, string> = {
  bot: TEXTO_DO_ESTADO.esperando,
  /** Rodando, mas a vez é de outro bot. */
  equipe: "Aguardando a equipe",
  terminal: "Parado",
};

/** O texto do estado para o `aria-label` e a dica, já no jeito do lugar onde o losango está. */
export const textoDoEstado = (estado: EstadoDoLosango, onde: OndeEsta = "bot"): string =>
  estado === "esperando" ? ESPERANDO_ONDE[onde] : TEXTO_DO_ESTADO[estado];

/** Por quanto tempo o bot comemora um resultado que já foi visto. */
export const FELIZ_MS = 8000;

/** A resposta terminou perguntando: a última linha escrita acaba em "?". */
export const fezPergunta = (texto: string) => /\?[\s*_"'`)\]]*$/.test(texto);

export type SinaisDoBot = {
  rodando?: { esperando?: string };
  /** Inativo neste computador. */
  inativo?: boolean;
  /** Por que a fila dele não anda: "parado" é o usuário; "erro" é uma falha. */
  pausada?: string;
  /** Resultados ainda não vistos. */
  novos?: number;
  /** Há uma pergunta dele sem resposta (`estado.pergunta`): vale mesmo que o texto não termine em "?". */
  pergunta?: boolean;
  ultima?: { em: number; ms: number; ok: boolean; texto: string };
};

/** O rosto do bot, tirado do que está acontecendo com ele de verdade. */
export function estadoDoBot({ rodando, inativo, pausada, novos, pergunta, ultima }: SinaisDoBot, agora: number): EstadoDoLosango {
  if (inativo) return "dormindo";
  // esperando a equipe, ele não está fazendo nada
  if (rodando && !rodando.esperando) return "trabalhando";
  if (rodando) return pergunta ? "duvida" : "esperando";
  if (pausada === "erro") return "raiva";
  if (pausada) return "dormindo";
  if (pergunta) return "duvida";
  if (!ultima) return "esperando";
  // parar foi escolha do usuário, não é erro (o texto é o de src/robos.ts)
  if (!ultima.ok) return ultima.texto.startsWith("Parado por você") ? "esperando" : "raiva";
  if (fezPergunta(ultima.texto)) return "duvida";
  return novos || agora < ultima.em + ultima.ms + FELIZ_MS ? "feliz" : "esperando";
}

/**
 * `forma` e `cor` do arquivo do bot. Desde o losango nenhum dos dois muda o desenho — todos os
 * bots usam a mesma figura —, mas continuam sendo gravados e lidos: quem sincroniza com uma
 * versão anterior do IGNIS não pode perder o que estava no arquivo dele.
 */
export const FORMAS = ["nuvem", "quadrado-grafite", "quadrado-champanhe", "pentagono", "hexagono", "lua", "estrela", "triangulo"] as const;
export type Forma = (typeof FORMAS)[number];
export const CORES = 6;

const soma = (texto: string) => [...texto].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
/** Valor inicial, tirado do nome: o mesmo nome dá sempre o mesmo. */
export const formaDe = (nome: string): Forma => FORMAS[soma(nome) % FORMAS.length];
export const corDe = (nome: string) => soma(`${nome}cor`) % CORES;
