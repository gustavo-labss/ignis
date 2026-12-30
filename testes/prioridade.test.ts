// A prioridade do cartão: onde ela é guardada, o que a versão antiga do IGNIS faz com ela e
// o que acontece com os títulos que já traziam "P1 ·" escrito.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

let vite: ViteDevServer;
let b: typeof import("../src/board");
let m: typeof import("../src/marcas");
let p: typeof import("../src/prioridade");
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  b = (await vite.ssrLoadModule("/src/board.ts")) as typeof b;
  m = (await vite.ssrLoadModule("/src/marcas.ts")) as typeof m;
  p = (await vite.ssrLoadModule("/src/prioridade.ts")) as typeof p;
});
after(() => vite.close());

test("a prioridade fica no arquivo de marcas e volta inteira depois de uma versão antiga salvar", () => {
  const urgente = b.makeCard({ title: "Arrumar o login", prioridade: "P1" });
  const depois = b.makeCard({ title: "Trocar o ícone", prioridade: "P3" });
  const sem = b.makeCard({ title: "Ler os logs" });
  const cards = [urgente, depois, sem];

  const quadro = b.formatKanban(cards);
  assert.ok(!quadro.includes("prioridade"), "a prioridade não pode estar em kanban.json");
  const arquivo = m.montarArquivo(cards, []);
  assert.deepEqual(m.lerArquivo(arquivo), [{ id: urgente.id, prioridade: "P1" }, { id: depois.id, prioridade: "P3" }]);

  // O quadro volta do disco com as etiquetas nos cartões certos.
  const lidos = m.aplicar(b.parseKanban(quadro), m.lerArquivo(arquivo));
  assert.deepEqual(lidos.map((c) => p.de(c)), ["P1", "P3", undefined]);
});

test("só P1, P2 e P3 entram; o que não vale é ignorado", () => {
  const card = b.makeCard({ title: "x" });
  for (const lixo of ["P0", "p1", "P4", "", 1, true, null, { P1: true }]) {
    const lido = m.aplicar([card], [{ id: card.id, prioridade: lixo }])[0];
    assert.equal(lido.prioridade, undefined, JSON.stringify(lixo));
  }
  assert.deepEqual(m.lerArquivo(m.montarArquivo([{ ...card, prioridade: "P9" as never }], [])), []);
  assert.deepEqual(p.escolhida("P2"), { prioridade: "P2" });
  assert.deepEqual(p.escolhida(p.SEM), {});
  assert.deepEqual(p.OPCOES.map((o) => o.valor), ["", "P1", "P2", "P3"]);
});

test("quem escreveu a prioridade no título continua vendo a etiqueta, e o título não é mexido", () => {
  const antigo = b.makeCard({ title: "P1 · Arrumar o login" });
  assert.equal(p.de(antigo), "P1");
  assert.equal(antigo.title, "P1 · Arrumar o login", "o título fica como o usuário escreveu");
  // Nada disso vai parar no arquivo de marcas: só a prioridade escolhida de verdade.
  assert.deepEqual(m.lerArquivo(m.montarArquivo([antigo], [])), []);
  // A escolhida manda sobre a do título.
  assert.equal(p.de({ ...antigo, prioridade: "P3" }), "P3");
  // Outras formas de escrever, e o que não é prioridade nenhuma.
  assert.deepEqual(["P2: Subir a versão", "P3 - Revisar", "p1 · minúsculo", "P1Grudado", "Passo 1 · começar"].map((t) => p.doTitulo(t)), [
    "P2",
    "P3",
    undefined,
    undefined,
    undefined,
  ]);
});

test("com a prioridade escrita no título, o seletor diz de onde ela vem", () => {
  // "Sem prioridade" seria mentira: a etiqueta continua na tela, vinda do título.
  assert.deepEqual(p.opcoesPara({ title: "P1 · Arrumar o login" })[0], { valor: p.SEM, rotulo: "P1 (do título)" });
  assert.deepEqual(p.opcoesPara({ title: "Arrumar o login" }), p.OPCOES);
  // As outras opções continuam as mesmas, na mesma ordem.
  assert.deepEqual(p.opcoesPara({ title: "P3 - Revisar" }).map((o) => o.valor), p.OPCOES.map((o) => o.valor));
});

test("mudar a prioridade regrava o arquivo de marcas; mexer no resto do cartão não", () => {
  const card = b.makeCard({ title: "Arrumar o login", prioridade: "P2" });
  // O que vale é o texto que iria para o disco: igual ao de lá, não se regrava nada.
  const antes = m.montarArquivo([card], []);
  assert.notEqual(m.montarArquivo([{ ...card, prioridade: "P1" }], []), antes);
  assert.notEqual(m.montarArquivo([{ ...card, prioridade: undefined }], []), antes);
  assert.equal(m.montarArquivo([{ ...card, title: "Outro nome", description: "x", column: "done" }], []), antes);
  // Tirar a prioridade apaga só ela; a dúvida do mesmo cartão continua.
  const esperando = { ...card, duvida: true as const };
  assert.deepEqual(m.lerArquivo(m.montarArquivo([{ ...esperando, prioridade: undefined }], m.lerArquivo(m.montarArquivo([esperando], [])))), [
    { id: card.id, duvida: true },
  ]);
});
