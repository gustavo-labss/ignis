// A conferência do vigia sobre o que está rodando agora: de tempos em tempos (1 minuto, se não mudado) lê o sinal de avanço e marca quem
// travou. Quem para o processo e retoma a conversa é o robos.ts. Não chama modelo.
import { invoke } from "@tauri-apps/api/core";
import { lerAjustes } from "./ajustes";
import { conferir, type Sinal, type Tarefa } from "./regras";

/** O que o vigia guarda de uma execução em andamento. */
export type ContaDoVigia = Pick<Tarefa, "retomadas" | "falhas" | "passo"> & {
  parar?: "retomar" | "desistir";
  /** O que o vigia já perguntou sobre esta execução e ainda não teve resposta. */
  aviso?: "comando" | "sem-sinal" | "teto" | "desistida";
  /** Travou e o vigia não pôde retomar agora (Parar tudo, teto de retomadas ou três ao mesmo tempo). */
  travada?: boolean;
  /** Há quanto tempo o bot não dá sinal de avanço, em milissegundos. `null`: não dá para saber. */
  semAvanco?: number | null;
  /** Há quanto tempo o mesmo comando está aberto, em milissegundos. */
  comando?: number;
};

export const TRAVOU = "Parei de tentar: travou 3 vezes no mesmo passo.";
export const AVISO_DE_TRAVADO =
  "(Aviso do IGNIS, não é o usuário: você ficou muito tempo sem avançar e foi interrompido. Confira o que já foi feito antes de repetir qualquer ação. Isto não é um ok para nada. Continue a tarefa de onde parou.)";

let ultima = 0;
let acordou = 0;

export async function vigiar(rodando: Map<string, ContaDoVigia>, agora = Date.now()) {
  const ajustes = lerAjustes();
  if (!ajustes.ligado || ajustes.suspenso) return;
  const intervalo = ajustes.intervaloMin * 60_000;
  const passou = agora - ultima;
  // Negativo é o relógio do sistema ter voltado.
  if (passou >= 0 && passou < intervalo) return;
  const dormiu = ultima > 0 && passou > 3 * intervalo;
  ultima = agora;
  // O tempo em que o computador dormiu não conta: dali em diante se mede de novo.
  if (dormiu) acordou = agora;
  if (dormiu || !rodando.size) return;
  const sinais = (await invoke<Record<string, Sinal | undefined>>("bot_sinais")) ?? {};
  const desdeAcordar = acordou && agora >= acordou ? agora - acordou : Infinity;
  for (const s of Object.values(sinais)) {
    if (!s) continue;
    if (s.semAvanco !== null) s.semAvanco = Math.min(s.semAvanco, desdeAcordar);
    if (s.comando != null) s.comando = Math.min(s.comando, desdeAcordar);
  }
  const tarefas = [...rodando].map(([id, c]): Tarefa => ({ id, raiz: id, bot: id, texto: "", estado: "trabalhando", mudou: agora, gasto: 0, retomadas: c.retomadas, falhas: c.falhas, passo: c.passo, perguntou: c.aviso }));
  const r = conferir(tarefas, sinais, agora, ajustes);
  for (const t of r.tarefas) {
    const aviso = t.perguntou === "antiga" ? undefined : t.perguntou;
    const s = sinais[t.id];
    Object.assign(rodando.get(t.id)!, { retomadas: t.retomadas, falhas: t.falhas, passo: t.passo, aviso, travada: t.estado === "travada", semAvanco: s?.semAvanco, comando: s?.comando });
  }
  for (const a of r.acoes) {
    if (a.tipo === "retomar") rodando.get(a.tarefa)!.parar = "retomar";
    else if (a.motivo === "desistida") rodando.get(a.tarefa)!.parar = "desistir";
  }
}
