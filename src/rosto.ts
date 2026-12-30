/** A aparência dos bots e dos terminais: que engrenagem, em que cor e com que expressão. Sem tela. */

export type Tipo = "calma" | "curiosa" | "animada";
export type EstadoDaEngrenagem = "dormindo" | "parado" | "trabalhando" | "concluido" | "erro";
/** `cor` é o número de uma das faixas do grafo, que cada tema define. */
export type Rosto = { tipo: Tipo; cor: number };
/** O que um terminal aberto está fazendo. */
export type Estado = Exclude<EstadoDaEngrenagem, "dormindo">;
/** Terminal parado dorme, como o bot parado. */
export const estadoNoTerminal = (estado: Estado): EstadoDaEngrenagem => (estado === "parado" ? "dormindo" : estado);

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
