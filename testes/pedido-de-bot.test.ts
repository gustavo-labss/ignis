// "Responder" numa pendência com os bots em janela própria: a principal manda que bot mostrar, e a janela
// dos bots mostra. Antes ela só vinha para a frente, na conversa em que estivesse, e o cartão sumia como se
// tivesse atendido. Aqui estão as três partes que não dependem de tela: o pedido que espera a janela nascer,
// o pedido que não volta quando ela fecha e abre, e a espera de quem pediu até ele chegar.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, beforeEach, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

type Pedido = { id: string; aba: "conversa" | "configurar" };
type Chamada = { comando: string; args: Record<string, unknown> };

/** O que o Rust guardou para a janela dos bots, até ela buscar. */
let guardados: Pedido[] = [];
const chamadas: Chamada[] = [];
/** Quem está ouvindo o evento "recado" nesta janela, como o Tauri faz: número para cada ouvinte. */
const ouvintes = new Map<number, (e: { event: string; id: number; payload: unknown }) => void>();
let proximo = 1;
/** A janela dos bots existe? Enquanto nasce, não há ninguém para avisar — o pedido fica guardado. */
let janelaViva = false;

(window as unknown as Record<string, unknown>).__TAURI_EVENT_PLUGIN_INTERNALS__ = {
  unregisterListener: (_evento: string, id: number) => ouvintes.delete(id),
};
(window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
  metadata: { currentWindow: { label: "bots" }, currentWebview: { windowLabel: "bots", label: "bots" } },
  transformCallback: (f: (e: { event: string; id: number; payload: unknown }) => void) => {
    const id = proximo++;
    ouvintes.set(id, f);
    return id;
  },
  invoke: (comando: string, args: Record<string, unknown>) => {
    chamadas.push({ comando, args });
    if (comando === "plugin:event|listen") return Promise.resolve(args.handler as number);
    if (comando === "plugin:event|unlisten") {
      ouvintes.delete(args.eventId as number);
      return Promise.resolve();
    }
    // Como o comando do Rust: entrega o que esperava e esquece, para a próxima abertura não repetir.
    if (comando === "janela_recados") {
      const recados = guardados;
      guardados = [];
      return Promise.resolve(recados);
    }
    if (comando === "bots_window_open") {
      if (args.pedido) guardados.push(args.pedido as Pedido);
      if (janelaViva) for (const f of ouvintes.values()) f({ event: "recado", id: 0, payload: null });
      return Promise.resolve();
    }
    return Promise.resolve();
  },
};

let vite: ViteDevServer;
let pedidoDeBot: typeof import("../src/pedidoDeBot");
let abrir: typeof import("../src/vigia/abrir");
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  pedidoDeBot = (await vite.ssrLoadModule("/src/pedidoDeBot.ts")) as typeof pedidoDeBot;
  abrir = (await vite.ssrLoadModule("/src/vigia/abrir.ts")) as typeof abrir;
});
after(() => vite.close());

beforeEach(() => {
  guardados = [];
  chamadas.length = 0;
  ouvintes.clear();
  janelaViva = false;
});

const passar = () => new Promise((r) => setTimeout(r, 10));

/** A janela dos bots nasce e começa a ouvir; devolve o que ela mostrou, na ordem. */
async function abrirAJanela() {
  const mostrados: Pedido[] = [];
  const parar = pedidoDeBot.ouvirPedidosDeBot((p) => mostrados.push(p));
  await passar();
  janelaViva = true;
  return { mostrados, fechar: () => (janelaViva = false, parar()) };
}

test("o pedido feito com a janela ainda nascendo espera por ela", async () => {
  // A principal pede antes de haver quem ouça: é o caso de "Responder" com a janela dos bots fechada.
  await pedidoDeBot.pedirBotNaJanela({ id: "b1", aba: "conversa" });
  assert.deepEqual(
    chamadas.filter((c) => c.comando === "bots_window_open").map((c) => c.args.pedido),
    [{ id: "b1", aba: "conversa" }],
    "a principal manda { id, aba } ao abrir a janela",
  );
  const janela = await abrirAJanela();
  assert.deepEqual(janela.mostrados, [{ id: "b1", aba: "conversa" }], "a janela mostra o bot que a esperava");
});

test("com a janela aberta, o pedido chega na hora, e pedir duas vezes o mesmo bot volta à conversa dele", async () => {
  const janela = await abrirAJanela();
  await pedidoDeBot.pedirBotNaJanela({ id: "b1", aba: "conversa" });
  await passar();
  await pedidoDeBot.pedirBotNaJanela({ id: "b2", aba: "configurar" });
  await passar();
  await pedidoDeBot.pedirBotNaJanela({ id: "b1", aba: "conversa" });
  await passar();
  assert.deepEqual(janela.mostrados, [
    { id: "b1", aba: "conversa" },
    { id: "b2", aba: "configurar" },
    { id: "b1", aba: "conversa" },
  ]);
  // Objetos diferentes: é por eles que a tela sabe que houve um pedido novo, mesmo sendo o mesmo bot.
  assert.notEqual(janela.mostrados[0], janela.mostrados[2]);
});

test("o pedido já atendido não volta quando a janela fecha e abre de novo", async () => {
  const janela = await abrirAJanela();
  await pedidoDeBot.pedirBotNaJanela({ id: "b1", aba: "conversa" });
  await passar();
  assert.equal(janela.mostrados.length, 1);
  janela.fechar();
  const denovo = await abrirAJanela();
  assert.deepEqual(denovo.mostrados, [], "quem reabre a janela cai onde estava, não no bot de ontem");
});

test("abrir a janela sem pedido nenhum não mostra bot algum", async () => {
  const janela = await abrirAJanela();
  await pedidoDeBot.abrirJanelaDosBots();
  await passar();
  assert.deepEqual(janela.mostrados, []);
});

test("quem pede a conversa espera ela abrir: o cartão não some antes", async () => {
  // O cartão de aviso fecha quando a promessa termina. Sem promessa, ele sumia na hora, com ou sem bot.
  let abriu: (() => void) | undefined;
  const parar = abrir.aoPedirConversa(() => new Promise<void>((ok) => (abriu = ok)));
  let atendido = false;
  const pedido = abrir.abrirConversa("b1");
  assert.ok(pedido && typeof pedido.then === "function", "abrirConversa devolve a espera de quem mostra");
  void pedido.then(() => (atendido = true));
  await passar();
  assert.equal(atendido, false, "enquanto a conversa não abriu, o cartão continua lá");
  abriu!();
  await passar();
  assert.equal(atendido, true);
  parar();
});

test("sem ninguém para mostrar a conversa, o pedido falha em vez de sumir calado", async () => {
  await assert.rejects(() => abrir.abrirConversa("b1"));
});
