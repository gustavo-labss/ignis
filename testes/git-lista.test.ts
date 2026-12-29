import { test } from "node:test";
import assert from "node:assert/strict";
import { letraDe, parseGitStatus } from "../src/git/status.ts";
import { juntarBranches, situacaoEmTexto } from "../src/git/lista.ts";

test("o status diz o que falta enviar e separa os arquivos", () => {
  const s = parseGitStatus('## feat/x...origin/feat/x [ahead 2]\n M src/a.ts\n?? "com espaço.md"\nR  velho.ts -> novo.ts\n D antigo.js\n');
  assert.deepEqual([s.branch, s.atual, s.ahead, s.enviar], ["feat/x", "feat/x", 2, true]);
  assert.equal(s.sync, "2 commits à frente de origin/feat/x");
  assert.deepEqual(s.files.map((f) => f.path), ["src/a.ts", "com espaço.md", "novo.ts", "antigo.js"]);
  assert.deepEqual(s.files[2].caminhos, ["velho.ts", "novo.ts"]);
  assert.deepEqual(s.files.map((f) => letraDe(f.code)), ["M", "A", "M", "D"]);
});

test("branch nova pode ser enviada; em dia e HEAD solto, não", () => {
  assert.equal(parseGitStatus("## nova\n").enviar, true);
  assert.equal(parseGitStatus("## main...origin/main\n").enviar, false);
  const solto = parseGitStatus("## HEAD (no branch)\n");
  assert.deepEqual([solto.atual, solto.enviar], [null, false]);
});

test("a lista junta ambientes e etiquetas, com a atual primeiro", () => {
  const commit = (nome: string) => ({ etiquetas: [{ tipo: "branch", nome, local: true, remota: false }], assunto: "a", autor: "b", data: "2026-01-01" });
  const filha = { name: "feat/x", local: true, remote: true, state: "juntada", ahead: 0, pr: null, subject: "s", author: "a", date: "2026-01-02" };
  const lista = juntarBranches([{ id: "main", name: "main" }], [{ children: [filha] }], [commit("main"), commit("teste"), commit("HEAD")], "teste");
  assert.deepEqual(lista.map((b) => b.nome), ["teste", "main", "feat/x"]);
  assert.equal(situacaoEmTexto(lista[1]), "Branch principal");
  assert.equal(situacaoEmTexto(lista[2]), "Já está na main");
});
