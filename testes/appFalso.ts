// Carrega módulos de `src` que falam com o Rust, com um Rust de mentira no lugar. Como em parar-bot.test.ts,
// quem carrega o módulo é o Vite: o Node sozinho não entende `.tsx` nem os caminhos do Vite.
// Nada aqui toca no disco, na nuvem nem na conta de verdade.
import { fileURLToPath } from "node:url";
import { createServer } from "vite";
import "./ambiente.ts";

/** Um comando do Rust de mentira: recebe o nome e os argumentos, devolve a resposta (ou lança o erro). */
export type Rust = (comando: string, args: Record<string, unknown>) => unknown;

/** Sobe o Vite com o Rust trocado por `rust`. `carregar` lê um módulo de `src`; `fim` desliga tudo. */
export async function comApp(rust: Rust) {
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: () => 0,
    invoke: async (comando: string, args: Record<string, unknown>) => rust(comando, args ?? {}),
  };
  const vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  return {
    carregar: <T>(caminho: string) => vite.ssrLoadModule(caminho) as Promise<T>,
    fim: () => vite.close(),
  };
}

/** O módulo da sincronização, pronto para usar. */
export async function comSincronia(rust: Rust) {
  const { carregar, fim } = await comApp(rust);
  return { sincronia: await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts"), fim };
}

/** Uma conta de exemplo, sem e-mail de ninguém. */
export const CONTA = { id: "u1", email: "pessoa@exemplo.com" };
/** A resposta comum de `sync_juntar`: nada mudou, nada a perguntar. */
export const JUNTOU = { mudou: [] as string[], enviar: true, prefs: {}, avisos: [] as string[], tirar: null, fora: [] };
/** A resposta comum de `conta_estado`. */
export const ESTADO = { nuvem: true, embutida: true, conta: CONTA, computador: "PC-DE-EXEMPLO" };
