// O quadro do Kanban: as setas que movem o cartão, o arquivo de marcas que não deu para ler e o
// cartão em digitação que não pode ser jogado fora pelo + de outra coluna.
// Nada aqui toca no disco: o arquivo de marcas é texto na memória e a leitura é uma função falsa.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

// O cartão em digitação vem com a casca do tema junto; sem janela de verdade, ela precisa disto.
(globalThis as Record<string, unknown>).matchMedia = () => ({ matches: false, addEventListener() {}, removeEventListener() {} });
class Olheiro {
  observe() {}
  unobserve() {}
  disconnect() {}
}
Object.assign(globalThis, {
  IntersectionObserver: Olheiro,
  ResizeObserver: Olheiro,
  MutationObserver: Olheiro,
  HTMLElement: class {},
  customElements: { define() {}, get() {} },
  addEventListener() {},
  removeEventListener() {},
  requestAnimationFrame: () => 0,
});
Object.assign(document, { querySelectorAll: () => [], querySelector: () => null, addEventListener() {}, removeEventListener() {} });

let vite: ViteDevServer;
let b: typeof import("../src/board");
let d: typeof import("../src/duvidas");
let m: typeof import("../src/marcas");
let n: typeof import("../src/KanbanNovoCartao");
let k: typeof import("../src/Kanban");
before(async () => {
  vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  b = (await vite.ssrLoadModule("/src/board.ts")) as typeof b;
  d = (await vite.ssrLoadModule("/src/duvidas.ts")) as typeof d;
  m = (await vite.ssrLoadModule("/src/marcas.ts")) as typeof m;
  n = (await vite.ssrLoadModule("/src/KanbanNovoCartao.tsx")) as typeof n;
  k = (await vite.ssrLoadModule("/src/Kanban.tsx")) as typeof k;
});
after(() => vite.close());

/** O mesmo caminho da seta na tela: a coluna de agora, mais um passo para o lado. */
const andar = (card: import("../src/board").Card, delta: number) => {
  const agora = d.colunaDe(card);
  const proxima = d.COLUNAS_DO_QUADRO[d.COLUNAS_DO_QUADRO.findIndex((c) => c.id === agora) + delta];
  return proxima ? b.moveCard([card], card.id, d.mudarPara(proxima.id))[0] : card;
};

const caminho = (de: string, delta: number) => {
  let card = b.makeCard({ title: "T", column: de });
  const passou = [d.colunaDe(card)];
  for (let i = 0; i < 6; i++) {
    card = andar(card, delta);
    if (d.colunaDe(card) === passou[passou.length - 1]) break;
    passou.push(d.colunaDe(card));
  }
  return passou;
};

test("trava 1: a seta → anda pelas cinco colunas em ordem, e a ← desanda", () => {
  assert.deepEqual(caminho("todo", 1), ["todo", "doing", "duvidas", "review", "done"]);
  assert.deepEqual(caminho("done", -1), ["done", "review", "duvidas", "doing", "todo"]);
});

test("trava 1: passar por Dúvidas e sair devolve o cartão à coluna seguinte, sem marca", () => {
  const card = b.makeCard({ title: "T", column: "doing" });
  const emDuvida = andar(card, 1);
  assert.equal(emDuvida.duvida, true);
  // A coluna guardada não muda enquanto ele está em Dúvidas: é ela que uma versão antiga mostra.
  assert.equal(emDuvida.column, "doing");
  const saiu = andar(emDuvida, 1);
  assert.equal(saiu.duvida, false);
  assert.equal(d.colunaDe(saiu), "review");
  // E o arquivo de marcas volta a não ter nada deste cartão.
  assert.deepEqual(m.lerArquivo(m.montarArquivo([saiu], [])), []);
});

test("trava 1: depois de mover pela seta, o foco fica numa seta do mesmo cartão", () => {
  // No meio do quadro é a mesma seta: dá para andar várias colunas seguidas sem procurar nada.
  assert.equal(k.setaComFoco(1, 1, 5), 1);
  assert.equal(k.setaComFoco(3, -1, 5), -1);
  // Na ponta ela fica desligada, e quem recebe o foco é a seta do outro lado.
  assert.equal(k.setaComFoco(4, 1, 5), -1);
  assert.equal(k.setaComFoco(0, -1, 5), 1);
});

test("trava 2: arquivo de marcas quebrado avisa dizendo o nome dele e o que deixa de ser salvo", async () => {
  const cards = [b.makeCard({ title: "um" }), b.makeCard({ title: "dois" })];
  const inteiro = m.montarArquivo([{ ...cards[0], duvida: true }, { ...cards[1], prioridade: "P1" }], []);
  const lido = await m.lerDoDisco(async () => inteiro.slice(0, -4));
  assert.match(lido.aviso ?? "", /kanban-marcas\.json/);
  assert.match(lido.aviso ?? "", /não ficam salvas/);
  // O que dava para ler continua valendo na tela, inclusive a prioridade do segundo cartão.
  assert.deepEqual(m.aplicar(cards, lido.marcas).map((c) => [c.duvida, c.prioridade]), [[true, undefined], [undefined, "P1"]]);
});

test("trava 2: a marca grande demais ou de id comprido vale como arquivo que não deu para ler", () => {
  const grande = m.lerTexto(`{"versao":1,"cards":[],"lixo":"${"x".repeat(900_001)}"}`);
  assert.deepEqual(grande.marcas, []);
  assert.match(grande.aviso ?? "", /kanban-marcas\.json/);
  const comprido = m.lerTexto(JSON.stringify({ versao: 1, cards: [{ id: "x".repeat(65), duvida: true }, { id: "c1", duvida: true }] }));
  assert.deepEqual(comprido.marcas.map((x) => x.id), ["c1"]);
  assert.match(comprido.aviso ?? "", /kanban-marcas\.json/);
});

test("trava 2: arquivo de marcas quebrado e cheio de chaves dentro de chaves não trava a janela", () => {
  // 192 KB de chaves aninhadas, sem fechar a de fora: o pior caso, que lia cada chave de novo.
  const niveis = 32_000;
  const texto = `{"versao":1,"cards":[{"id":"c1","duvida":true},${'{"a":'.repeat(niveis)}1${"}".repeat(niveis)}]`;
  const comecou = Date.now();
  const lido = m.lerTexto(texto);
  const levou = Date.now() - comecou;
  // O cartão que dava para ler continua saindo de lá, e a leitura é rápida.
  assert.deepEqual(lido.marcas.map((x) => x.id), ["c1"]);
  assert.ok(levou < 2000, `a leitura levou ${levou} ms`);
});

test("segurança: id de cartão com aspas não derruba a tela ao mover pela seta", () => {
  // O id vem do kanban.json, que um bot, a nuvem da conta ou a mão de alguém pode escrever, e o
  // `parseKanban` aceita qualquer texto. Dentro de um seletor, estas aspas lançavam SyntaxError
  // no meio do efeito, e sem ErrorBoundary a janela ficava em branco até recarregar.
  const id = 'a"b]\\c';
  const botoes = [id, "c1"].flatMap((x) =>
    [-1, 1].map((delta) => ({ dataset: { seta: `${x} ${delta}` }, focado: 0, focus() { this.focado++; } })),
  );
  const quadro = {
    querySelectorAll(seletor: string) {
      // Como o navegador: o seletor inválido lança, e `[data-seta]` casa com todas as setas.
      if (seletor !== "[data-seta]") throw new SyntaxError(`'${seletor}' não é um seletor válido`);
      return botoes;
    },
  } as unknown as ParentNode;

  const achada = k.acharSeta(id, 1, quadro);
  assert.equal(achada?.dataset.seta, `${id} 1`);
  achada?.focus();
  assert.deepEqual(botoes.map((b) => b.focado), [0, 1, 0, 0]);
  // E o cartão de id comum continua sendo achado, sem pegar a seta do outro.
  assert.equal(k.acharSeta("c1", -1, quadro)?.dataset.seta, "c1 -1");
  // Era por aqui que a tela caía: o id montado dentro do seletor.
  assert.throws(() => quadro.querySelectorAll(`[data-seta="${id} 1"]`), SyntaxError);
});

test("R2: arquivo de marcas vazio, ou só com espaços, conta como quebrado e avisa", async () => {
  // Quem esvaziou o arquivo foi alguém de fora do IGNIS: ele grava por arquivo temporário e troca.
  // As marcas que havia nele continuam nos outros computadores, então a tela não pode regravá-lo
  // calada — é o `podeGravarMarcas` de src/Kanban.tsx, que se desliga quando vem um aviso.
  for (const vazio of ["", "   ", "\n\t \r\n"]) {
    const lido = await m.lerDoDisco(async () => vazio);
    assert.deepEqual(lido.marcas, [], JSON.stringify(vazio));
    assert.match(lido.aviso ?? "", /kanban-marcas\.json/, JSON.stringify(vazio));
    assert.match(lido.aviso ?? "", /não ficam salvas/, JSON.stringify(vazio));
  }
  // O arquivo que ainda não existe continua abrindo calado: é o caso aceito de apagá-lo à mão.
  assert.deepEqual(await m.lerDoDisco(async () => null), { marcas: [], aviso: null });
});

test("trava 3: sem permissão ou em outra codificação, o quadro abre e o aviso acusa o arquivo certo", async () => {
  const semPermissao = await m.lerDoDisco(() => Promise.reject(new Error("Permissão negada (os error 13)")));
  assert.deepEqual(semPermissao.marcas, []);
  assert.match(semPermissao.aviso ?? "", /^Não consegui ler o kanban-marcas\.json: /);
  assert.match(semPermissao.aviso ?? "", /Permissão negada/);
  assert.doesNotMatch(semPermissao.aviso ?? "", /\bkanban\.json\b/);
  // UTF-16: o texto chega cheio de bytes nulos e nenhum cartão sai de lá, mas o quadro continua.
  const utf16 = m.lerTexto(Buffer.from('{"versao":1,"cards":[]}', "utf16le").toString("utf8"));
  assert.deepEqual(utf16.marcas, []);
  assert.match(utf16.aviso ?? "", /kanban-marcas\.json/);
});

test("trava 4: o + de outra coluna não apaga o que já foi digitado ou colado", () => {
  // Com rascunho, o + de outra coluna só traz o cursor de volta; sem nada escrito, ele troca.
  assert.equal(n.aoApertarOMais("todo", "done", true), "focar");
  assert.equal(n.aoApertarOMais("todo", "done", false), "trocar");
  // O + da mesma coluna nunca atrapalha, e o primeiro + abre o cartão.
  assert.equal(n.aoApertarOMais("todo", "todo", true), "trocar");
  assert.equal(n.aoApertarOMais(null, "done", true), "trocar");
  // Conta como rascunho o que foi digitado e também só a imagem colada.
  assert.equal(n.temConteudo("Arrumar o login", []), true);
  assert.equal(n.temConteudo("   ", ["imagem-colada.png"]), true);
  assert.equal(n.temConteudo("   ", []), false);
});
