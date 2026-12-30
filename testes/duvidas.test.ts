// A coluna Dúvidas: o que ela guarda, o que ela avisa e o que uma versão antiga do IGNIS faz com ela.
// A versão antiga aqui é SIMULADA: `comoAVersaoAntiga` é o `parseKanban`/`formatKanban` de antes
// desta coluna existir, copiado à mão. Nada aqui executa outra versão do programa nem toca no disco.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { after, before, test } from "node:test";
import { createServer, type ViteDevServer } from "vite";
import "./ambiente.ts";

let vite: ViteDevServer;
let b: typeof import("../src/board");
let d: typeof import("../src/duvidas");
let m: typeof import("../src/marcas");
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
});
after(() => vite.close());

/**
 * O IGNIS de antes da coluna Dúvidas, lendo e gravando `kanban.json`: ele monta cada cartão só com
 * os campos que conhece e troca por "A fazer" qualquer coluna estranha. É por isso que a marca não
 * pode morar neste arquivo.
 */
const COLUNAS_ANTIGAS = ["todo", "doing", "review", "done"];
function comoAVersaoAntiga(texto: string): string {
  const cards = (JSON.parse(texto) as { cards: Record<string, unknown>[] }).cards.map((c) => ({
    id: String(c.id ?? ""),
    title: String(c.title ?? "(sem título)"),
    description: String(c.description ?? ""),
    kind: c.kind ?? "feature",
    branch: String(c.branch ?? ""),
    column: COLUNAS_ANTIGAS.includes(String(c.column)) ? c.column : "todo",
    archived: c.archived === true,
    project: String(c.project ?? ""),
    ...(Array.isArray(c.anexos) ? { anexos: c.anexos } : {}),
  }));
  return JSON.stringify({ version: 1, cards }, null, 2) + "\n";
}

test("uma versão que ignora a coluna abre e salva o quadro sem perder nem estragar os cartões", () => {
  const parado = b.makeCard({ title: "Qual banco de dados?", description: "Postgres ou SQLite?", column: "doing", duvida: true });
  const comum = b.makeCard({ title: "Arrumar o botão", column: "review", anexos: ["/anexos-kanban/a.png"] });
  const cards = [parado, comum];

  // O que vai para o disco: a marca não entra em kanban.json, só no arquivo irmão.
  const quadro = b.formatKanban(cards);
  const arquivo = m.montarArquivo(cards, []);
  assert.ok(!quadro.includes("duvida"), "a marca não pode estar em kanban.json");
  assert.deepEqual(m.lerArquivo(arquivo), [{ id: parado.id, duvida: true }]);

  // A versão antiga abre, mostra e salva. Ela nunca abre o arquivo de marcas, que fica como estava.
  const depois = comoAVersaoAntiga(quadro);
  assert.equal(depois, quadro, "a versão antiga grava o mesmo arquivo, byte a byte");

  // O IGNIS novo abre de novo: a coluna Dúvidas volta inteira, no mesmo lugar e com tudo dentro.
  const lidos = m.aplicar(b.parseKanban(depois), m.lerArquivo(arquivo));
  assert.deepEqual(lidos, cards);
  assert.equal(d.colunaDe(lidos[0]), d.DUVIDAS);
  assert.equal(lidos[0].column, "doing", "a coluna de origem continua guardada");
  assert.equal(d.colunaDe(lidos[1]), "review");
  assert.deepEqual(lidos[1].anexos, comum.anexos);
});

test("o arquivo de marcas não perde o que esta versão não conhece", () => {
  const um = b.makeCard({ title: "Qual provedor?" });
  const dois = b.makeCard({ title: "Arrumar o botão" });
  // Veio de uma versão mais nova, que grava campos que nem existem aqui.
  const doDisco = m.lerArquivo(
    JSON.stringify({ versao: 1, cards: [{ id: um.id, duvida: true, cor: "azul" }, { id: dois.id, lembrete: { em: "amanhã" } }, { id: "sumiu", cor: "verde" }] }),
  );
  // Como o IGNIS faz: lê o quadro, põe as marcas nos cartões e, ao mexer em um, regrava o arquivo.
  const lidos = m.aplicar([um, dois], doDisco);
  const escrito = m.lerArquivo(m.montarArquivo(lidos, doDisco));
  assert.deepEqual(escrito, [
    { id: um.id, cor: "azul", duvida: true },
    { id: dois.id, lembrete: { em: "amanhã" } },
  ]);
  // Sair de Dúvidas tira só a marca desta versão; o resto continua. A linha do cartão apagado sai.
  assert.deepEqual(m.lerArquivo(m.montarArquivo([um, dois], escrito)), [{ id: um.id, cor: "azul" }, { id: dois.id, lembrete: { em: "amanhã" } }]);
  // Ida e volta sem mexer em nada devolve o mesmo arquivo.
  const parado = m.montarArquivo(lidos, doDisco);
  assert.equal(m.montarArquivo(lidos, m.lerArquivo(parado)), parado);
  // Cartão sem marca nenhuma não ocupa linha.
  assert.deepEqual(m.lerArquivo(m.montarArquivo([dois], [])), []);
});

test("entrar e sair da coluna: o cartão volta para onde estava", () => {
  const card = b.makeCard({ title: "Subir a versão?", column: "review" });
  const [emDuvida] = b.moveCard([card], card.id, d.mudarPara(d.DUVIDAS));
  assert.equal(d.colunaDe(emDuvida), d.DUVIDAS);
  assert.equal(emDuvida.column, "review");
  const [devolvido] = b.moveCard([emDuvida], card.id, d.mudarPara(emDuvida.column));
  assert.deepEqual(devolvido, { ...card, duvida: false });
  assert.equal(d.colunaDe(devolvido), "review");
  // Largar na coluna "Concluído" tira a marca e leva o cartão para lá.
  assert.deepEqual(d.mudarPara("done"), { duvida: false, column: "done" });
});

test("arquivo faltando, quebrado ou com lixo dentro vale como nenhuma dúvida", () => {
  for (const raw of [null, "", "{", "[]", '{"cards":"c1"}', '{"cards":[null,1,"",{},{"id":""}]}']) {
    assert.deepEqual(m.lerArquivo(raw), [], JSON.stringify(raw));
  }
  assert.deepEqual(m.lerArquivo('{"cards":[{"id":"c1","duvida":true},{"id":"c2"}]}'), [{ id: "c1", duvida: true }, { id: "c2" }]);
  assert.deepEqual(m.aplicar([b.makeCard({ title: "x" })], []).map((c) => c.duvida), [undefined]);
});

test("a conta do ícone e o aviso na tela: arquivada não espera resposta", () => {
  const esperando = b.makeCard({ title: "a", duvida: true });
  const arquivada = { ...b.makeCard({ title: "b", duvida: true }), archived: true };
  const cards = [esperando, arquivada, b.makeCard({ title: "c" })];
  assert.equal(d.quantasEsperam(cards), 1);
  assert.equal(d.aviso(1), "1 dúvida espera a sua resposta no Kanban.");
  assert.equal(d.aviso(3), "3 dúvidas esperam a sua resposta no Kanban.");
  // Mas a arquivada continua anotada, senão restaurá-la não a devolveria para Dúvidas.
  assert.deepEqual(m.lerArquivo(m.montarArquivo(cards, [])).map((x) => x.id), [esperando.id, arquivada.id]);
  assert.equal(d.quantasEsperam([]), 0);
  // Arquivar ou desarquivar não regrava o arquivo de marcas: só entrar e sair de Dúvidas.
  assert.equal(m.mudou(cards, [esperando, { ...arquivada, archived: false }, cards[2]]), false);
  assert.equal(m.mudou(cards, [{ ...esperando, duvida: false }, arquivada, cards[2]]), true);
});

test("a pergunta do bot vira cartão e sai do texto da resposta", () => {
  const abertas: { titulo: string; texto: string }[] = [];
  const texto = d.separarPerguntas(
    'Comecei pelo que dava.\n<duvida titulo="Qual banco?">Postgres ou SQLite? Eu recomendo SQLite.</duvida>\nSegui com o resto.',
    (p) => (abertas.push(p), true),
  );
  assert.deepEqual(abertas, [{ titulo: "Qual banco?", texto: "Postgres ou SQLite? Eu recomendo SQLite." }]);
  assert.equal(texto, "Comecei pelo que dava.\n\nSegui com o resto.");

  // Sem título, a primeira linha vira o título.
  abertas.length = 0;
  d.separarPerguntas("<duvida>Posso apagar a pasta?\nEla tem 2 GB.</duvida>", (p) => (abertas.push(p), true));
  assert.deepEqual(abertas, [{ titulo: "Posso apagar a pasta?", texto: "Posso apagar a pasta?\nEla tem 2 GB." }]);

  // Quadro fechado: nada se perde, o bloco continua escrito na resposta.
  const inteiro = "Veja:\n<duvida>Posso apagar?</duvida>";
  assert.equal(d.separarPerguntas(inteiro, () => false), inteiro);

  // Dentro de trecho de código é texto do bot, não pedido.
  const codigo = "Escreva assim:\n```\n<duvida>exemplo</duvida>\n```\ne um `<duvida>x</duvida>` na linha.";
  assert.equal(d.separarPerguntas(codigo, () => assert.fail("não era para abrir cartão")), codigo);
});

test("os bots recebem a regra da coluna, e ela fala o que a tela mostra", () => {
  assert.match(d.REGRA_DOS_BOTS, /coluna Dúvidas/);
  assert.match(d.REGRA_DOS_BOTS, /<duvida titulo="[^"]+">/);
  assert.deepEqual(d.COLUNAS_DO_QUADRO.map((c) => c.label), ["A fazer", "Fazendo", "Dúvidas", "Em revisão", "Concluído"]);
});
