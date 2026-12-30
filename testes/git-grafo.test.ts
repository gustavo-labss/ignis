// O grafo da tela de Git: o que vem do git log, as trilhas, o filtro, a busca e o que recolhe com pouca largura.
import test from "node:test";
import assert from "node:assert/strict";

const { SEM_COMMIT, achar, caminho, comAlteracoes, desenhar, filtrarBranches, iniciais, lerGrafo, pontaDe } = await import("../src/git/historico.ts");
const { colunasDoGrafo, largurasDaTela } = await import("../src/git/larguras.ts");

const linha = (sha: string, pais: string, enfeites = "", assunto = sha) => [sha, pais, enfeites, "Ana Lima", "2026-01-15T10:00:00-03:00", assunto].join("\x1f");

// main: m2 → m1 → base; feat: f1 → base; a develop está em m1.
const RAW = [
  linha("f1", "base", "origin/feat/x", "feat: carrinho"),
  linha("m2", "m1", "HEAD -> main, origin/main, origin/HEAD, tag: v1.0"),
  linha("m1", "base", "develop"),
  linha("base", ""),
].join("\r\n");

test("a mesma branch aqui e no servidor é uma etiqueta só, com a atual na frente", () => {
  const [f1, m2] = lerGrafo(RAW);
  assert.deepEqual(f1.etiquetas, [{ nome: "feat/x", tipo: "branch", local: false, remota: true, atual: false }]);
  assert.deepEqual(
    m2.etiquetas.map((e) => [e.nome, e.tipo, e.local, e.remota, e.atual]),
    [
      ["main", "branch", true, true, true],
      ["v1.0", "tag", false, false, false],
    ],
  );
});

test("o stash e os commits de apoio dele não entram no grafo", () => {
  const raw = [linha("s", "m2 indice novos", "refs/stash", "WIP on main"), linha("indice", "m2"), linha("novos", ""), linha("m2", "", "HEAD -> main")].join("\n");
  assert.deepEqual(
    lerGrafo(raw).map((c) => c.sha),
    ["m2"],
  );
});

test("a principal fica na primeira coluna mesmo com outra branch mais nova", () => {
  const commits = lerGrafo(RAW);
  const d = desenhar(commits, pontaDe(commits, "main"));
  assert.deepEqual(
    d.nos.map((n) => n.coluna),
    [1, 0, 0, 0],
  );
  assert.equal(d.nos[1].cor, 0);
  assert.notEqual(d.nos[0].cor, 0);
  assert.equal(d.colunas, 2);
  // Toda ligação chega a um commit carregado.
  assert.ok(d.ligacoes.every((l) => l.ateLinha < commits.length));
});

test("o que está alterado vira uma linha acima do commit em que você está", () => {
  const commits = comAlteracoes(lerGrafo(RAW), 3);
  assert.equal(commits[0].sha, SEM_COMMIT);
  assert.deepEqual(commits[0].pais, ["m2"]);
  assert.equal(commits[0].assunto, "3 arquivos alterados, sem commit");
  assert.equal(comAlteracoes(lerGrafo(RAW), 0).length, 4);
  assert.ok(desenhar(commits, "m2").ligacoes[0].semCommit);
});

test("pai que não foi carregado: a linha segue até o fim", () => {
  const d = desenhar(lerGrafo(linha("a", "sumido", "HEAD -> main")), "a");
  assert.deepEqual([d.ligacoes[0].ateLinha, d.ligacoes[0].ateColuna], [1, 0]);
});

test("o filtro de ambiente deixa só o que é das branches pedidas", () => {
  const commits = lerGrafo(RAW);
  assert.deepEqual(
    filtrarBranches(commits, ["develop"]).map((c) => c.sha),
    ["m1", "base"],
  );
  assert.equal(filtrarBranches(commits, ["nao-existe"]).length, 4);
});

test("a busca acha por assunto, branch, código e número do PR", () => {
  const commits = lerGrafo(RAW);
  assert.deepEqual(achar(commits, "CARRINHO"), [0]);
  assert.deepEqual(achar(commits, "develop"), [2]);
  assert.deepEqual(achar(commits, "#14", { "feat/x": 14 }), [0]);
  assert.deepEqual(achar(commits, "  "), []);
});

test("o caminho tem canto nas curvas e reta na mesma trilha", () => {
  assert.equal(caminho(10, 16, 10, 10, 80, 8), "M 10 16 V 80");
  assert.equal(caminho(10, 16, 32, 32, 80, 8), "M 10 16 H 24 Q 32 16 32 24 V 80");
  assert.equal(caminho(32, 16, 32, 10, 80, 8), "M 32 16 V 72 Q 32 80 24 80 H 10");
  assert.equal(iniciais("Ana de Lima"), "AL");
});

test("com pouca largura somem colunas, textos da barra e o Detalhe passa a abrir por cima", () => {
  // Janela de 1440 com a coluna da direita recolhida.
  const folgada = largurasDaTela(1022);
  assert.deepEqual([folgada.detalhe, folgada.detalhePorCima, folgada.centro, folgada.listaPorCima], [true, false, 706, false]);
  const apertada = largurasDaTela(680);
  assert.deepEqual([apertada.detalhe, apertada.detalhePorCima, apertada.centro], [false, true, 680]);
  assert.equal(largurasDaTela(680, true).detalhe, true);
  // Em 1440 a lista fica ao lado; em 1280, por cima.
  assert.equal(largurasDaTela(990).listaPorCima, false);
  assert.equal(largurasDaTela(862).listaPorCima, true);
  assert.deepEqual([largurasDaTela(1600).soIcones, largurasDaTela(1600).barraEmDuas], [false, false]);

  assert.deepEqual(
    [colunasDoGrafo(1000, 4).autor, colunasDoGrafo(700, 4).autor, colunasDoGrafo(700, 4).data, colunasDoGrafo(500, 4).data],
    [true, false, true, false],
  );
  assert.equal(colunasDoGrafo(1200, 4).etiquetas, 230);
  assert.equal(colunasDoGrafo(500, 4).etiquetas, 150);
  assert.equal(colunasDoGrafo(400, 4).etiquetas, 104);
  assert.equal(colunasDoGrafo(1200, 40).passo < 22, true);
});

test("a largura escolhida da lista e do Detalhe vale enquanto o grafo couber", () => {
  const folgada = largurasDaTela(1400, undefined, { lista: 360, detalhe: 480 });
  assert.deepEqual([folgada.larguraDaLista, folgada.larguraDoDetalhe, folgada.centro], [360, 480, 920]);
  // Tela menor: o Detalhe encolhe até o grafo caber, sem passar por cima.
  const menor = largurasDaTela(760, true, { detalhe: 480 });
  assert.deepEqual([menor.larguraDoDetalhe, menor.detalhePorCima, menor.centro], [360, false, 400]);
  // Onde a lista já estava ao lado, alargar o Detalhe a encolhe em vez de escondê-la.
  const comLista = largurasDaTela(1027, undefined, { detalhe: 520 });
  assert.deepEqual([comLista.larguraDoDetalhe, comLista.larguraDaLista, comLista.listaPorCima], [447, 180, false]);
  // Sem escolha, nada muda.
  assert.deepEqual([largurasDaTela(1022).larguraDaLista, largurasDaTela(1022).larguraDoDetalhe], [undefined, 316]);
});
