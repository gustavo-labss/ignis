/** A aparência dos bots e dos terminais: que engrenagem, em que cor e com que expressão. Sem tela. */

export type Tipo = "calma" | "curiosa" | "animada";
export type EstadoDaEngrenagem = "trabalhando" | "duvida" | "raiva" | "feliz" | "esperando" | "dormindo";
/** `cor` é o número de uma das faixas do grafo, que cada tema define. */
export type Rosto = { tipo: Tipo; cor: number };
/** O que um terminal aberto está fazendo. */
export type Estado = "parado" | "trabalhando" | "concluido" | "erro";
const NO_TERMINAL: Record<Estado, EstadoDaEngrenagem> = { parado: "esperando", trabalhando: "trabalhando", concluido: "feliz", erro: "raiva" };
/** Terminal aberto e parado espera; com a sessão encerrada, dorme. */
export const estadoNoTerminal = (estado: Estado, encerrado = false): EstadoDaEngrenagem =>
  encerrado && estado === "parado" ? "dormindo" : NO_TERMINAL[estado];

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
export function estadoDoBot({ rodando, inativo, pausada, novos, pergunta, ultima }: SinaisDoBot, agora: number): EstadoDaEngrenagem {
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

export const TIPOS: readonly Tipo[] = ["calma", "curiosa", "animada"];

/** Os nomes gravados no arquivo do bot. Continuam os de antes: quem sincroniza com uma versão antiga não perde o rosto. */
export const FORMAS = ["nuvem", "quadrado-grafite", "quadrado-champanhe", "pentagono", "hexagono", "lua", "estrela", "triangulo"] as const;
export type Forma = (typeof FORMAS)[number];
export const CORES = 6;

const soma = (texto: string) => [...texto].reduce((n, c) => (n * 31 + c.charCodeAt(0)) % 9973, 7);
/** Rosto inicial, tirado do nome: o mesmo nome dá sempre o mesmo. */
export const formaDe = (nome: string): Forma => FORMAS[soma(nome) % FORMAS.length];
export const corDe = (nome: string) => soma(`${nome}cor`) % CORES;

export const tipoDaForma = (forma: Forma): Tipo => TIPOS[FORMAS.indexOf(forma) % TIPOS.length];
/** A forma que se grava quando alguém escolhe o tipo na tela. */
export const formaDoTipo = (tipo: Tipo): Forma => FORMAS[TIPOS.indexOf(tipo)];

export const rostoDoBot = (c: { forma: Forma; cor: number }): Rosto => ({ tipo: tipoDaForma(c.forma), cor: c.cor });

/** Terminal que não é de bot: o tipo diz o que roda nele, a cor sai do identificador. */
export function rostoDoTerminal(id: string, natureza: "claude" | "shell" | "comando"): Rosto {
  const tipo: Tipo = natureza === "claude" ? "calma" : natureza === "shell" ? "curiosa" : "animada";
  return { tipo, cor: corDe(id) };
}

/** O terminal de um bot acompanha o rosto dele; sem o bot à mão, fica o de quando abriu. */
export function rostoAtual(terminal: { rosto: Rosto; bot?: { id: string } }, bots: { id: string; config: { forma: Forma; cor: number } }[] | null): Rosto {
  const bot = terminal.bot && bots?.find((b) => b.id === terminal.bot?.id);
  return bot ? rostoDoBot(bot.config) : terminal.rosto;
}
