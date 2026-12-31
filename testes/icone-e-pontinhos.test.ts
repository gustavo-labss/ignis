// Duas coisas que o Gustavo pediu juntas: o ícone dos bots é escolha dele, e a dúvida saiu da
// figura e virou três pontinhos ao lado do nome.
//
// Aqui as telas rodam de verdade (o React desenha em texto); o que não existe no Node é fingido:
// localStorage em memória, nada de WebGL e nada de disco.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { after, before, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import { guardado, limpar } from "./ambiente.ts";

(globalThis as Record<string, unknown>).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
class Olheiro {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(globalThis, {
  IntersectionObserver: Olheiro,
  HTMLElement: class {},
  customElements: { define() {}, get: () => undefined },
  requestAnimationFrame: () => 0,
  requestIdleCallback: () => 0,
});
Object.assign(document, { addEventListener() {}, removeEventListener() {}, createElement: () => ({ getContext: () => null }) });

let vite: ViteDevServer;
let prefs: typeof import("../src/preferencias");
let pontinhos: typeof import("../src/PontinhosDeDuvida");
let losango: typeof import("../src/ui/Losango");
let componente: typeof import("../src/ui/ignis-losango.js");

before(async () => {
  limpar();
  // guardado em memória, com um valor que não existe: tem de voltar ao padrão
  guardado.setItem("ignis.preferencias", JSON.stringify({ menu: "cima", iconeDosBots: "7" }));
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  prefs = (await vite.ssrLoadModule("/src/preferencias.ts")) as typeof prefs;
  pontinhos = (await vite.ssrLoadModule("/src/PontinhosDeDuvida.tsx")) as typeof pontinhos;
  losango = (await vite.ssrLoadModule("/src/ui/Losango.tsx")) as typeof losango;
  componente = (await vite.ssrLoadModule("/src/ui/ignis-losango.js")) as typeof componente;
});
after(() => vite.close());

/* ---------- o ícone dos bots ---------- */

test("peça gravada que não existe volta ao padrão, sem apagar o resto", () => {
  assert.equal(prefs.preferencias().iconeDosBots, "6A");
  assert.equal(prefs.preferencias().menu, "cima");
});

test("a escolha chega ao componente na hora, sem reiniciar", () => {
  assert.equal(componente.pecaDoApp(), "6A");
  prefs.mudarPreferencias({ iconeDosBots: "5" });
  assert.equal(componente.pecaDoApp(), "5");
  // é uma escolha para o app todo, e ela fica gravada para as duas janelas
  assert.equal(JSON.parse(guardado.getItem("ignis.preferencias")!).iconeDosBots, "5");
  prefs.mudarPreferencias({ iconeDosBots: "6A" });
  assert.equal(componente.pecaDoApp(), "6A");
});

test("o losango só manda o atributo da peça quando alguém pede uma", () => {
  const livre = renderToStaticMarkup(createElement(losango.Losango, { estado: "esperando", tamanho: 24, rotulo: "" }));
  assert.doesNotMatch(livre, /peca=/);
  const marca = renderToStaticMarkup(createElement(losango.Losango, { peca: "6A", estado: "esperando", tamanho: 22, rotulo: "" }));
  assert.match(marca, /peca="6A"/);
});

/* ---------- os pontinhos de dúvida ---------- */

type Bot = Parameters<typeof pontinhos.PontinhosDeDuvida>[0]["bot"];

/** Um bot na memória, com a pergunta e o histórico que o teste quiser. */
function bot(estado: Record<string, unknown>, historico: unknown[] = []): Bot {
  return { id: "b1", config: { nome: "Bot", pasta: "/p" }, memoria: "", historico, estado } as unknown as Bot;
}

const texto = (bot: Bot, rodando?: { esperando?: string }) => renderToStaticMarkup(createElement(pontinhos.PontinhosDeDuvida, { bot, rodando }));

test("os pontinhos aparecem com pergunta sem resposta e somem quando ela é respondida", () => {
  const comPergunta = texto(bot({ novos: 0, pergunta: "Qual pasta?" }));
  assert.match(comPergunta, /class="pontinhos"/);
  // três pontinhos, e não um "?"
  assert.equal(comPergunta.match(/<i>/g)?.length, 3);
  assert.doesNotMatch(comPergunta, /\?<|>\?/);
  // dica e leitor de tela dizem a mesma coisa
  assert.match(comPergunta, /aria-label="Esperando sua resposta"/);
  assert.match(comPergunta, /title="Esperando sua resposta"/);
  // respondida: a pergunta sai do estado do bot e os pontinhos somem
  assert.equal(texto(bot({ novos: 0 })), "");
  assert.equal(texto(bot({ novos: 0, pergunta: "" })), "");
});

test("bot trabalhando não mostra os pontinhos", () => {
  // trabalhando: ele está respondendo, não perguntando
  assert.equal(texto(bot({ novos: 0, pergunta: "Qual pasta?" }), { esperando: undefined }), "");
  // parado esperando outro bot da equipe, a pergunta dele volta a valer
  assert.match(texto(bot({ novos: 0, pergunta: "Qual pasta?" }), { esperando: "outro" }), /pontinhos/);
});

test("os pontinhos não são o contador de novos nem mudam a figura do bot", () => {
  // resultado novo sem pergunta nenhuma: quem avisa é o contador, que continua
  assert.equal(texto(bot({ novos: 3 }, [{ em: 0, ms: 1, ok: true, texto: "pronto" }])), "");
  // e a peça do losango não depende disso: ela é a mesma que o usuário escolheu
  assert.equal(componente.pecaDoApp(), prefs.preferencias().iconeDosBots);
});

test("os pontinhos não encolhem nem empurram a hora, e param com movimento reduzido", async () => {
  const css = await import("node:fs").then((fs) => fs.readFileSync(new URL("../src/PontinhosDeDuvida.css", import.meta.url), "utf8"));
  assert.match(css, /flex: none/);
  assert.match(css, /background: var\(--accent\)/);
  // sem cor nova: nada de cor escrita na mão
  assert.doesNotMatch(css, /#[0-9a-f]{3,8}\b|rgb\(|hsl\(/i);
  assert.match(css, /@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none/);
});
