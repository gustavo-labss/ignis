// A visão de todas as automações: cada uma numa linha, mais os bots que rodam sozinhos pela configuração deles.
import type { Bot } from "../robos";
import { ligar, novoQuadro, organizar, PASSO_BLOCO, ehBloco, LARGURA_BLOCO, type Agente, type Gatilho, type Quadro } from "./modelo";

const ALTURA = 130;
const TITULO = 44;
const ENTRE = 70;

/** De onde veio um item da visão geral. */
export type Dono = { quadro: string; bloco: string } | { bot: string };
/** Os ids da visão são "quadro/bloco"; os dos bots, "bot:id/bloco". */
export function donoDe(id: string): Dono {
  const [dono, bloco] = id.split("/");
  return dono.startsWith("bot:") ? { bot: dono.slice(4) } : { quadro: dono, bloco: bloco ?? "" };
}

export const agendados = (bots: Bot[]) => bots.filter((b) => b.config.gatilho !== "manual");

function doBot(b: Bot): Quadro {
  const g: Gatilho = { id: "g", x: 0, y: 0, tipo: "gatilho", quando: b.config.gatilho, hora: b.config.hora, cada: b.config.cada };
  const a: Agente = { id: "a", x: PASSO_BLOCO, y: 0, tipo: "agente", bot: b.id, pedido: "" };
  return { ...novoQuadro("desenho", `${b.config.nome} (horário do bot)`), id: `bot:${b.id}`, tipo: "automacao", itens: [g, a], ligacoes: [{ ...ligar("g", "", "a"), id: "l" }] };
}

export function todasNumQuadro(quadros: Quadro[], bots: Bot[]): Quadro {
  const saida: Quadro = { ...novoQuadro("desenho", "Todas"), id: "todas" };
  let y = 0;
  for (const q of [...quadros.filter((x) => x.tipo === "automacao"), ...agendados(bots).map(doBot)]) {
    const blocos = q.itens.filter(ehBloco);
    const medidas = new Map(blocos.map((b) => [b.id, { w: LARGURA_BLOCO, h: ALTURA }]));
    const fila = organizar({ ...q, itens: blocos }, medidas).itens;
    const x0 = fila.length ? Math.min(...fila.map((b) => b.x)) : 0;
    const y0 = fila.length ? Math.min(...fila.map((b) => b.y)) : 0;
    saida.itens.push({ id: `${q.id}/`, tipo: "texto", cor: "tinta", x: 0, y, texto: q.nome });
    for (const b of fila) saida.itens.push({ ...b, id: `${q.id}/${b.id}`, x: b.x - x0, y: b.y - y0 + y + TITULO });
    for (const l of q.ligacoes) saida.ligacoes.push({ ...l, id: `${q.id}/${l.id}`, de: `${q.id}/${l.de}`, para: `${q.id}/${l.para}` });
    y += TITULO + Math.max(ALTURA, ...fila.map((b) => b.y - y0 + ALTURA)) + ENTRE;
  }
  return saida;
}
