// O que cada automação pronta lê e faz: junta os dados do IGNIS e do git e entrega o texto de prontas.ts.
import { invoke } from "@tauri-apps/api/core";
import { isoDate, longDate, parseDaily, parseKanban, readBoard, SECTIONS } from "../board";
import { botsAgora } from "../robos";
import type { BlocoPronto } from "./modelo";
import { textoChamado, textoCopia, textoPendente, textoResumo, type Leitura } from "./prontas";

const cartoes = async () => parseKanban(await readBoard("kanban.json"));
const inicioDeHoje = () => new Date().setHours(0, 0, 0, 0);

/** A pasta aberta, a de cada bot e a escolhida no bloco. */
async function lerRepos(extra: string): Promise<Leitura> {
  const aberta = await invoke<string | null>("current_workspace");
  const pastas = [aberta, extra, ...botsAgora().map((b) => b.config.pasta)].filter((p): p is string => !!p);
  return invoke<Leitura>("automacao_repos", { pastas, desde: Math.floor(inicioDeHoje() / 1000) });
}

async function daily(dia: string): Promise<string> {
  const doc = parseDaily(await readBoard(`daily/${dia}.md`));
  return SECTIONS.filter((s) => doc[s.id].trim()).map((s) => `${s.label}: ${doc[s.id].trim()}`).join("\n");
}

export async function rodarPronta(b: BlocoPronto): Promise<{ texto: string; campos?: Record<string, string> }> {
  if (b.qual === "chamado") return { texto: textoChamado(await cartoes()) };
  if (b.qual === "pendente") return textoPendente(await lerRepos(b.pasta));
  if (b.qual === "copia") {
    const agora = new Date();
    const hora = [agora.getHours(), agora.getMinutes(), agora.getSeconds()].map((n) => String(n).padStart(2, "0")).join("-");
    return { texto: textoCopia(await invoke("automacao_copia", { destino: b.pasta, quando: `${isoDate(agora)}_${hora}` })) };
  }
  const dia = isoDate(new Date());
  const desde = inicioDeHoje();
  const execucoes = botsAgora().flatMap((bot) => bot.historico.filter((e) => e.em >= desde).map((e) => ({ bot: bot.config.nome, ok: e.ok })));
  return { texto: textoResumo({ dia: longDate(dia), cartoes: await cartoes(), leitura: await lerRepos(b.pasta), execucoes, daily: await daily(dia) }) };
}
