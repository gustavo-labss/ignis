// Quais pendências viram cartão no canto da tela, com que frase e com que botões. Sem tela e sem disco:
// recebe as pendências e a hora, devolve os cartões. Fechar um cartão não muda a tarefa (quem guarda os
// fechados é a tela).
import { ANTIGA } from "../fila.ts";
import { type Pendencia } from "./pendencias.ts";

/** Os botões possíveis de um cartão. A tela diz o que cada um faz. */
export type AcaoDoAviso = "parar" | "parar-tudo" | "parar-e-retomar" | "esperar" | "responder" | "retomar" | "enviar-agora" | "descartar" | "ver";

export type AvisoDoVigia = {
  /** Estável entre uma conferência e outra: é por ele que um cartão fechado continua fechado. */
  id: string;
  pendencia: Pendencia;
  /** Nome do agente. */
  titulo: string;
  texto: string;
  acoes: AcaoDoAviso[];
};

/** No máximo três cartões; o resto vira "e mais N nas pendências". */
export const MAX_CARTOES = 3;

export const ROTULOS: Record<AcaoDoAviso, string> = {
  parar: "Parar",
  "parar-tudo": "Parar tudo",
  "parar-e-retomar": "Parar e retomar",
  esperar: "Esperar mais",
  responder: "Responder",
  retomar: "Retomar",
  "enviar-agora": "Enviar agora",
  descartar: "Descartar",
  ver: "Ver",
};

const minutos = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** O começo da tarefa: sem ele, dois cartões do mesmo agente saem iguais. */
function comeco(texto: string, max = 40) {
  const limpo = texto.replace(/\s+/g, " ").trim();
  return limpo.length > max ? `${limpo.slice(0, max).trimEnd()}…` : limpo;
}

/**
 * A frase e os botões de uma pendência, ou nada: nem toda pendência vira cartão. O nome do agente é o
 * título do cartão, então a frase não o repete.
 */
function cartao(p: Pendencia, agora: number): Pick<AvisoDoVigia, "texto" | "acoes"> | undefined {
  switch (p.motivo) {
    case "retomando":
      return { texto: "Travou. Retomei de onde parou.", acoes: ["parar", "parar-tudo"] };
    case "travada":
      return { texto: `Travou: ${minutos(p.semAvanco ?? 0)} min sem avançar.`, acoes: ["parar-e-retomar", "parar", "parar-tudo"] };
    case "comando":
      return { texto: `Está no mesmo comando há ${minutos(p.comando ?? 0)} min. Está certo?`, acoes: ["esperar", "parar", "parar-e-retomar"] };
    case "sem-sinal":
      return { texto: "Não consigo saber se ele avançou.", acoes: ["esperar", "parar", "parar-e-retomar"] };
    case "voce":
      return { texto: `Precisa de você: ${p.pergunta?.texto ?? p.item.texto}`, acoes: ["responder"] };
    case "teto":
      // Na fila parada pelo limite do plano não há execução para parar: o cartão diz como voltar.
      // Com ele rodando, são os dois mesmos botões da lista de pendências, com os mesmos nomes: "Continuar"
      // escondia que a execução de agora para e recomeça, e "Parar aqui" era outro nome para "Parar".
      return p.rodando ? { texto: `Cheguei ao limite ${p.teto ?? "do plano"}.`, acoes: ["parar-e-retomar", "parar"] } : { texto: "Limite do plano: a fila parou.", acoes: ["enviar-agora"] };
    case "parada":
      return { texto: "Saiu de uma tarefa que você parou e travou. Não retomo sozinho.", acoes: ["parar", "retomar"] };
    case "desistida":
      return { texto: "Parei de tentar: falhou 3 vezes do mesmo jeito.", acoes: ["ver"] };
    case "fechou":
      // Interrompida há mais de um dia: o vigia não retoma sem você mandar.
      return agora - p.item.em >= ANTIGA ? { texto: `Interrompida: ${comeco(p.item.texto) || "tarefa sem texto"}`, acoes: ["retomar", "descartar"] } : undefined;
    default:
      return undefined;
  }
}

/**
 * Estável enquanto for a mesma pendência. A pergunta leva a hora dela: fechado o cartão de uma, a
 * pergunta seguinte do mesmo agente é outra e aparece.
 */
export const idDoAviso = (p: Pendencia) => `${p.bot}:${p.item.id}:${p.motivo}${p.pergunta ? `:${p.pergunta.em}` : ""}`;

/** Os cartões de agora, na ordem das pendências. `fechados` são os que você já dispensou. */
export function avisosDoVigia(lista: Pendencia[], agora: number, fechados: ReadonlySet<string> = new Set()): AvisoDoVigia[] {
  return lista.flatMap((pendencia) => {
    const id = idDoAviso(pendencia);
    if (fechados.has(id)) return [];
    const c = cartao(pendencia, agora);
    return c ? [{ id, pendencia, titulo: pendencia.nome, ...c }] : [];
  });
}
