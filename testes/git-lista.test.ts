import { test } from "node:test";
import assert from "node:assert/strict";
import { letraDe, nomeDaBranch, parseGitStatus } from "../src/git/status.ts";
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

test("só é HEAD solto quem o git chama assim; nome começado por HEAD é branch normal", () => {
  // O painel manda `atual` para o Rust conferir antes do commit. Com `atual` nulo numa branch
  // de verdade, a confirmação recusa com "A branch mudou: era nenhuma e agora é HEADER-novo".
  const solto = parseGitStatus("## HEAD (no branch)\n");
  assert.deepEqual([solto.branch, solto.atual, solto.enviar], ["HEAD (no branch)", null, false]);
  assert.equal(solto.sync, "sem branch (HEAD solto)");

  const header = parseGitStatus("## HEADER-novo\n M src/a.ts\n");
  assert.deepEqual([header.branch, header.atual, header.enviar], ["HEADER-novo", "HEADER-novo", true]);
  assert.equal(header.sync, "branch ainda não enviada ao servidor");

  const comum = parseGitStatus("## main...origin/main\n");
  assert.deepEqual([comum.branch, comum.atual, comum.enviar], ["main", "main", false]);
  assert.equal(comum.sync, "em dia com origin/main");
});

test("o nome da branch do cabeçalho do app segue a mesma regra do HEAD solto", () => {
  // O nome vai para o cabeçalho e para o seletor de branch: "HEADER-novo" é branch de verdade.
  assert.equal(nomeDaBranch("## HEAD (no branch)\n"), "HEAD (sem branch)");
  assert.equal(nomeDaBranch("## HEADER-novo\n"), "HEADER-novo");
  assert.equal(nomeDaBranch("## main...origin/main [ahead 1]\n"), "main");
  assert.equal(nomeDaBranch("## No commits yet on main\n"), "main");
  assert.equal(nomeDaBranch(" M src/a.ts\n"), null);
});

test("a lista junta ambientes e etiquetas, com a atual primeiro", () => {
  const commit = (nome: string) => ({ etiquetas: [{ tipo: "branch", nome, local: true, remota: false }], assunto: "a", autor: "b", data: "2026-01-01" });
  const filha = { name: "feat/x", local: true, remote: true, state: "juntada", ahead: 0, pr: null, subject: "s", author: "a", date: "2026-01-02" };
  const lista = juntarBranches([{ id: "main", name: "main" }], [{ children: [filha] }], [commit("main"), commit("teste"), commit("HEAD")], "teste");
  assert.deepEqual(lista.map((b) => b.nome), ["teste", "main", "feat/x"]);
  assert.equal(situacaoEmTexto(lista[1]), "Branch principal");
  assert.equal(situacaoEmTexto(lista[2]), "Já está na main");
});
