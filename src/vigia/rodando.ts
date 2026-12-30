// A conferência do vigia sobre o que está rodando agora: de tempos em tempos (1 minuto, se não mudado) lê o sinal de avanço e marca quem
// travou. Quem para o processo e retoma a conversa é o robos.ts. Não chama modelo.
import { invoke } from "@tauri-apps/api/core";
import { lerAjustes } from "./ajustes";
import { conferir, NOME_DO_TETO, type JaFeito, type Sinal, type Tarefa, type Teto } from "./regras";

/** O que o vigia guarda de uma execução em andamento. */
export type ContaDoVigia = Pick<Tarefa, "retomadas" | "falhas" | "passo" | "peloVigia"> & {
  /** Estimativa de custo das execuções desta tarefa, em dólar. */
  gasto?: number;
  /** `esperar`: a execução para no teto e fica aguardando você, sem encerrar e sem voltar sozinha. */
  parar?: "retomar" | "desistir" | "esperar";
  /**
   * O pedido de onde a execução saiu: os tetos de execuções e de gasto somam a equipe toda por ele.
   * É a cadeia da mensagem que está sendo atendida.
   */
  raiz?: string;
  /** O bot que passou esta tarefa adiante, quando foi um. */
  origem?: string;
  /** O usuário parou esta execução, ou a de onde ela saiu. */
  parada?: boolean;
  /** O teto que ela atingiu, quando atingiu algum. */
  teto?: Teto;
  /** O que o vigia já perguntou sobre esta execução e ainda não teve resposta. */
  aviso?: "comando" | "sem-sinal" | "teto" | "desistida" | "parada";
  /** Travou e o vigia não pôde retomar agora (Parar tudo, teto de retomadas ou três ao mesmo tempo). */
  travada?: boolean;
  /** Há quanto tempo o bot não dá sinal de avanço, em milissegundos. `null`: não dá para saber. */
  semAvanco?: number | null;
  /** Há quanto tempo o mesmo comando está aberto, em milissegundos. */
  comando?: number;
};

export const TRAVOU = "Parei de tentar: travou 3 vezes no mesmo passo.";
/** Por que a execução parou quando um teto foi atingido. Diz qual teto foi. */
export const noTeto = (teto: Teto) => `Parei: cheguei ao limite ${NOME_DO_TETO[teto]} nesta tarefa.`;
export const AVISO_DE_TRAVADO =
  "(Aviso do IGNIS, não é o usuário: você ficou muito tempo sem avançar e foi interrompido. Confira o que já foi feito antes de repetir qualquer ação. Isto não é um ok para nada. Continue a tarefa de onde parou.)";

let ultima = 0;
let acordou = 0;

export async function vigiar(rodando: Map<string, ContaDoVigia>, agora = Date.now(), jaFeito: JaFeito = new Map()) {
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
  const tarefas = [...rodando].map(([id, c]): Tarefa => ({
    id,
    // Sem pedido de origem conhecido, a própria execução é a raiz: ela só soma consigo mesma.
    raiz: c.raiz ?? id,
    // Só aponta para quem está sendo vigiado agora: a cadeia de paradas se lê dentro desta volta.
    ...(c.origem && rodando.has(c.origem) && { origem: c.origem }),
    bot: id,
    texto: "",
    estado: "trabalhando",
    mudou: agora,
    gasto: c.gasto ?? 0,
    retomadas: c.retomadas,
    falhas: c.falhas,
    passo: c.passo,
    peloVigia: c.peloVigia,
    parada: c.parada,
    perguntou: c.aviso,
  }));
  const r = conferir(tarefas, sinais, agora, ajustes, false, jaFeito);
  for (const t of r.tarefas) {
    const aviso = t.perguntou === "antiga" ? undefined : t.perguntou;
    const s = sinais[t.id];
    Object.assign(rodando.get(t.id)!, {
      retomadas: t.retomadas,
      falhas: t.falhas,
      passo: t.passo,
      peloVigia: t.peloVigia,
      teto: t.teto,
      aviso,
      travada: t.estado === "travada",
      semAvanco: s?.semAvanco,
      comando: s?.comando,
    });
  }
  for (const a of r.acoes) {
    if (a.tipo === "retomar") rodando.get(a.tarefa)!.parar = "retomar";
    // Teto atingido: o agente para onde está, a tela diz qual teto foi e a tarefa espera você. Nada volta sozinho.
    else if (a.motivo === "teto") rodando.get(a.tarefa)!.parar = "esperar";
    // Desistida: para e não começa de novo.
    else if (a.motivo === "desistida") rodando.get(a.tarefa)!.parar = "desistir";
  }
}
