// O que não terminou e por quê, tirado da fila de cada bot e do que o vigia sabe de quem está rodando.
// Sem tela, sem disco e sem chamar modelo: só monta as quatro linhas de cada tarefa (pedido, feito, falta
// e responsável) a partir do que já está guardado. Nada aqui inventa resumo.
import { desistida, type EstadoDaFila, type Item } from "../fila.ts";
import { NOME_DO_TETO, TETOS, type Teto } from "./regras.ts";

export type BotComFila = {
  id: string;
  nome: string;
  inativo: boolean;
  estado: EstadoDaFila & { pergunta?: { texto: string; em: number } };
  /** O pedido da última entrada do histórico: com a execução encerrada, é a tarefa da pergunta em aberto. */
  ultimoPedido?: string;
  /** A execução de agora, quando o vigia tem algo a dizer sobre ela. */
  rodando?: {
    desde: number;
    pedido: string;
    de?: { nome: string };
    esperando?: string;
    aviso?: "comando" | "sem-sinal" | "teto" | "desistida" | "parada";
    teto?: Teto;
    travada?: boolean;
    retomadas?: number;
    passo?: string;
    semAvanco?: number | null;
    comando?: number;
  };
};

/** Por que a tarefa está pendente. É isto que escolhe o chip, o tom e a frase do "Falta". */
export type Motivo = "travada" | "retomando" | "comando" | "sem-sinal" | "voce" | "teto" | "desistida" | "erro" | "fechou" | "parado" | "parada" | "retida" | "inativo";
export type Tom = "neutro" | "destaque" | "erro";

/** Uma linha da lista: o pedido (`item`), o responsável, o que já foi feito, o que falta e o motivo. */
export type Pendencia = {
  bot: string;
  nome: string;
  item: Item;
  motivo: Motivo;
  /** O que aparece no chip do estado. */
  rotulo: string;
  tom: Tom;
  /** "Bot Dev · pedido por Bot CTO" (ou "· pedido por você"). */
  responsavel: string;
  /** O último sinal de trabalho que o IGNIS tem dela. */
  feito: string;
  /** O que ainda precisa acontecer para ela terminar. */
  falta: string;
  /** Desde quando ela está assim. */
  desde: number;
  /** Só no motivo "teto": qual teto foi atingido, por extenso. */
  teto?: string;
  /** Só na execução de agora: há quanto tempo sem avançar e há quanto tempo no mesmo comando. */
  semAvanco?: number;
  comando?: number;
  podeRetomar: boolean;
  /** Espera a sua resposta, e o botão é Responder. */
  pergunta?: { texto: string; em: number };
  /** É a execução de agora: parar antes de retomar. */
  rodando?: true;
};

/** Chip e tom de cada motivo. A travada não depende só da cor: tem ícone, a palavra e o filete na linha. */
const CHIPS: Record<Motivo, readonly [string, Tom]> = {
  travada: ["Travada", "erro"],
  retomando: ["Travada, retomando", "destaque"],
  comando: ["No mesmo comando há muito tempo", "destaque"],
  "sem-sinal": ["Não sei se está avançando", "destaque"],
  voce: ["Esperando você", "destaque"],
  teto: ["Teto atingido", "erro"],
  desistida: ["3 falhas iguais", "erro"],
  parada: ["Saiu de uma tarefa que você parou", "destaque"],
  erro: ["Terminou com erro", "neutro"],
  fechou: ["Interrompida ao fechar", "neutro"],
  parado: ["Parada por você", "neutro"],
  retida: ["Recado retido pelo limite", "neutro"],
  inativo: ["Agente inativo neste computador", "neutro"],
};

/** O chip da travada e o da retomada ganham o filete de erro na linha. */
export const ehTravada = (m: Motivo) => m === "travada" || m === "retomando";

const minutos = (ms: number) => Math.max(1, Math.round(ms / 60_000));

/** A fila parada pelo limite do plano: o caminho de volta não é um botão do IGNIS. */
export const LIMITE_DO_PLANO = "Quando o plano voltar, clique em Enviar agora, ou troque de conta.";

/**
 * O teto de gasto não é a conta do plano: é soma de estimativas, e só é conferida antes de retomar. Curto
 * de propósito — em janela de 900x560 o aviso inteiro era cortado, e o que sobrava não dizia o principal.
 */
export const GASTO_ESTIMADO = "É uma estimativa: execução parada no meio conta como zero.";

function faltaDe(m: Motivo, d: { semAvanco: number; comando: number; retomadas: number; teto: string; agora: boolean; pergunta?: string }): string {
  switch (m) {
    case "travada":
      return `Terminar. Está sem avançar há ${minutos(d.semAvanco)} min.`;
    case "retomando":
      return `Terminar. Retomada ${d.retomadas} de ${TETOS.retomadas}.`;
    case "comando":
      return `Sua decisão: está no mesmo comando há ${minutos(d.comando)} min.`;
    case "sem-sinal":
      return "Sua decisão: não consigo saber se ele avançou.";
    case "voce":
      return `Sua resposta: ${d.pergunta ?? "ele parou para perguntar."}`;
    case "teto":
      return d.agora ? `Sua decisão: cheguei ao limite ${d.teto}.${d.teto.includes("estimados") ? ` ${GASTO_ESTIMADO}` : ""}` : LIMITE_DO_PLANO;
    case "desistida":
      return "Parei de tentar. Clique em Retomar ou Descartar.";
    case "parada":
      return "Sua decisão: ela saiu de uma tarefa que você parou. Não retomo sozinho.";
    case "retida":
      return "Passou do limite de recados entre bots. Clique em Retomar para soltar o recado.";
    case "inativo":
      return "Este agente não roda neste computador. Falta passar a tarefa a outro.";
    default:
      return "Terminar. Clique em Retomar.";
  }
}

/** O que a equipe já devolveu entra na fila com esta marca (ver `emTexto`, em robos.ts). */
const ehEntrega = (i: Item) => !!i.de && /^\[(resultado|problema): /.test(i.texto);

function feitoDe(item: Item, b: BotComFila, agora: boolean): string {
  const partes: string[] = [];
  const passo = agora ? b.rodando?.passo : undefined;
  if (passo) partes.push(`Último passo: ${passo}.`);
  else if (item.falhas?.erro) partes.push(`Parou em: ${item.falhas.erro}.`);
  else if (item.interrompida) partes.push("Começou e parou no meio.");
  const entregues = [...new Set((b.estado.fila ?? []).filter(ehEntrega).map((i) => i.de!.nome))];
  if (entregues.length) partes.push(`Equipe: ${entregues.join(", ")} entregou.`);
  if (agora && b.rodando?.esperando) partes.push(`Equipe: ${b.rodando.esperando} está trabalhando.`);
  return partes.join(" ") || "Nada registrado ainda.";
}

const PARADAS = { parado: "parado", erro: "erro", fechou: "fechou", plano: "teto" } as const;

function motivoDe(item: Item, { inativo, estado }: BotComFila): Motivo | undefined {
  if (inativo) return "inativo";
  if (desistida(item)) return "desistida";
  if (item.retida) return "retida";
  // Numa fila que anda, o que espera a vez não é pendência.
  return estado.pausada && PARADAS[estado.pausada];
}

function linha(b: BotComFila, item: Item, motivo: Motivo, extra: Partial<Pendencia> = {}): Pendencia {
  const [chip, tom] = CHIPS[motivo];
  const agora = !!extra.rodando;
  // Fora de uma execução, o único teto que para a fila é o do plano, e o chip diz isso.
  const rotulo = motivo === "teto" && !agora ? "Limite do plano" : chip;
  // Na execução de agora o teto é o do vigia; na fila parada, o único que para a fila é o do plano.
  const teto = agora ? NOME_DO_TETO[b.rodando?.teto ?? "retomadas"] : "do plano";
  const quem = (agora ? b.rodando?.de?.nome : item.de?.nome) ?? "você";
  return {
    bot: b.id,
    nome: b.nome,
    item,
    motivo,
    rotulo,
    tom,
    responsavel: `${b.nome} · pedido por ${quem}`,
    feito: feitoDe(item, b, agora),
    falta: faltaDe(motivo, {
      semAvanco: b.rodando?.semAvanco ?? 0,
      comando: b.rodando?.comando ?? 0,
      retomadas: b.rodando?.retomadas ?? 0,
      teto,
      agora,
      pergunta: extra.pergunta?.texto,
    }),
    desde: item.em,
    ...(motivo === "teto" && { teto }),
    ...(agora && { semAvanco: b.rodando?.semAvanco ?? undefined, comando: b.rodando?.comando }),
    podeRetomar: !b.inativo,
    ...extra,
  };
}

function doBot(b: BotComFila): Pendencia[] {
  const paradas: Pendencia[] = (b.estado.fila ?? []).flatMap((item) => {
    const m = motivoDe(item, b);
    return m ? [linha(b, item, m)] : [];
  });
  const { rodando } = b;
  if (rodando?.aviso || rodando?.retomadas || rodando?.travada) {
    const motivo: Motivo = rodando.aviso ?? (rodando.travada ? "travada" : "retomando");
    const item = { id: "rodando", texto: rodando.pedido || "Tarefa em andamento", em: rodando.desde };
    paradas.push(linha(b, item, motivo, { rodando: true, podeRetomar: true }));
  }
  const { pergunta } = b.estado;
  if (!pergunta) return paradas;
  // O pedido é a tarefa em que ele parou para perguntar; a pergunta fica no "Falta", sem repetir.
  const item = { id: "pergunta", texto: rodando?.pedido || b.estado.emAndamento?.texto || b.ultimoPedido || pergunta.texto, em: pergunta.em };
  return [...paradas, linha(b, item, "voce", { pergunta, podeRetomar: false })];
}

/** Precisa de você ou travou primeiro; depois as outras, a mais antiga em cima. */
const naFrente = (p: Pendencia) => Number(ehTravada(p.motivo) || p.motivo === "voce" || p.motivo === "comando" || p.motivo === "sem-sinal");

export const pendencias = (bots: BotComFila[]): Pendencia[] => bots.flatMap(doBot).sort((a, b) => naFrente(b) - naFrente(a) || a.desde - b.desde);
