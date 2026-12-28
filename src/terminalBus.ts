import { listen } from "@tauri-apps/api/event";
import { invoke } from "@tauri-apps/api/core";

// Recebe a saída de todos os terminais do Rust e entrega para quem estiver ouvindo.
// Guarda um histórico curto de cada sessão para o terminal não perder nada ao remontar.

type Sink = { data: (bytes: Uint8Array) => void; exit: () => void };
type Pedaco = { start: number; bytes: Uint8Array };
/** `fim` é a posição, na saída inteira do terminal, até onde já temos. */
type History = { chunks: Pedaco[]; size: number; fim: number; exited: boolean };

const MAX_HISTORY = 1024 * 1024; // 1 MB por sessão
const sinks = new Map<string, Sink>();
const history = new Map<string, History>();

// Quando cada terminal escreveu pela última vez (para o estado trabalhando/parado) e se saiu com erro.
const ultimasSaidas = new Map<string, number>();
const saidasComErro = new Map<string, boolean>();

function historyOf(id: string): History {
  let h = history.get(id);
  if (!h) {
    h = { chunks: [], size: 0, fim: 0, exited: false };
    history.set(id, h);
  }
  return h;
}

/** Momento (em ms) da última saída do terminal. Sem saída ainda: 0. */
export function ultimaSaidaDe(id: string): number {
  return ultimasSaidas.get(id) ?? 0;
}

/** true quando o processo saiu com código diferente de zero; undefined se ainda não saiu. */
export function saiuComErro(id: string): boolean | undefined {
  return saidasComErro.get(id);
}

void listen<{ id: string; data: number[]; start: number }>("term-data", (e) => {
  const { id, start } = e.payload;
  const h = historyOf(id);
  // Já veio junto com o histórico buscado no Rust.
  if (start < h.fim) return;
  const bytes = new Uint8Array(e.payload.data);
  h.chunks.push({ start, bytes });
  h.size += bytes.length;
  h.fim = start + bytes.length;
  while (h.size > MAX_HISTORY && h.chunks.length > 1) {
    h.size -= h.chunks.shift()!.bytes.length;
  }
  ultimasSaidas.set(id, Date.now());
  sinks.get(id)?.data(bytes);
});

void listen<{ id: string; ok: boolean }>("term-status", (e) => {
  saidasComErro.set(e.payload.id, !e.payload.ok);
});

void listen<string>("term-exit", (e) => {
  historyOf(e.payload).exited = true;
  sinks.get(e.payload)?.exit();
});

/** Busca a saída de um terminal que nasceu em outra janela. Chame antes de mostrá-lo. */
export async function buscarHistorico(id: string, encerrado: boolean) {
  const [data, fim] = await invoke<[number[], number]>("term_history", { id });
  const h = historyOf(id);
  const bytes = new Uint8Array(data);
  // O que chegou enquanto a busca corria continua valendo.
  const depois = h.chunks.filter((c) => c.start >= fim);
  h.chunks = [{ start: fim - bytes.length, bytes }, ...depois];
  h.size = h.chunks.reduce((n, c) => n + c.bytes.length, 0);
  h.fim = Math.max(h.fim, fim);
  h.exited ||= encerrado;
}

export function subscribeTerm(id: string, sink: Sink): () => void {
  const h = historyOf(id);
  for (const chunk of h.chunks) sink.data(chunk.bytes);
  if (h.exited) sink.exit();
  sinks.set(id, sink);
  return () => {
    if (sinks.get(id) === sink) sinks.delete(id);
  };
}

export function forgetTerm(id: string) {
  sinks.delete(id);
  history.delete(id);
  ultimasSaidas.delete(id);
  saidasComErro.delete(id);
}
