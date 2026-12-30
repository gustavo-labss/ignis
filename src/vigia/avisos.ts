// Quais pendências viram cartão no canto da tela, com que frase e com que botões. Sem tela e sem disco:
// recebe as pendências e a hora, devolve os cartões. Fechar um cartão não muda a tarefa (quem guarda os
// fechados é a tela).
import { ANTIGA } from "../fila.ts";
import type { Pendencia } from "./pendencias.ts";

/** Os botões possíveis de um cartão. A tela diz o que cada um faz. */
export type AcaoDoAviso = "parar" | "parar-tudo" | "parar-e-retomar" | "esperar" | "responder" | "continuar" | "parar-aqui" | "retomar" | "descartar" | "ver";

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
  continuar: "Continuar",
  "parar-aqui": "Parar aqui",
  retomar: "Retomar",
  descartar: "Descartar",
  ver: "Ver",
};

const minutos = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** A frase e os botões de uma pendência, ou nada: nem toda pendência vira cartão. */
function cartao(p: Pendencia, agora: number): Pick<AvisoDoVigia, "texto" | "acoes"> | undefined {
  switch (p.motivo) {
    case "retomando":
      return { texto: `${p.nome} travou. Retomei de onde parou.`, acoes: ["parar", "parar-tudo"] };
    case "travada":
      return { texto: `${p.nome} travou: ${minutos(p.semAvanco ?? 0)} min sem avançar.`, acoes: ["parar-e-retomar", "parar", "parar-tudo"] };
    case "comando":
      return { texto: `${p.nome} está no mesmo comando há ${minutos(p.comando ?? 0)} min. Está certo?`, acoes: ["esperar", "parar", "parar-e-retomar"] };
    case "sem-sinal":
      return { texto: `Não consigo saber se ${p.nome} avançou.`, acoes: ["esperar", "parar", "parar-e-retomar"] };
    case "voce":
      return { texto: `${p.nome} precisa de você: ${p.pergunta?.texto ?? p.item.texto}`, acoes: ["responder"] };
    case "teto":
      return { texto: `Cheguei ao limite ${p.teto ?? "do plano"} nesta tarefa.`, acoes: ["continuar", "parar-aqui"] };
    case "parada":
      return { texto: `${p.nome} saiu de uma tarefa que você parou e travou. Não retomo sozinho.`, acoes: ["parar", "retomar"] };
    case "desistida":
      return { texto: `Parei de tentar: ${p.nome} falhou 3 vezes do mesmo jeito.`, acoes: ["ver"] };
    case "fechou":
      // Interrompida há mais de um dia: o vigia não retoma sem você mandar.
      return agora - p.item.em >= ANTIGA ? { texto: "Há tarefas interrompidas. Retomar?", acoes: ["retomar", "descartar"] } : undefined;
    default:
      return undefined;
  }
}

export const idDoAviso = (p: Pendencia) => `${p.bot}:${p.item.id}:${p.motivo}`;

/** Os cartões de agora, na ordem das pendências. `fechados` são os que você já dispensou. */
export function avisosDoVigia(lista: Pendencia[], agora: number, fechados: ReadonlySet<string> = new Set()): AvisoDoVigia[] {
  return lista.flatMap((pendencia) => {
    const id = idDoAviso(pendencia);
    if (fechados.has(id)) return [];
    const c = cartao(pendencia, agora);
    return c ? [{ id, pendencia, titulo: pendencia.nome, ...c }] : [];
  });
}
