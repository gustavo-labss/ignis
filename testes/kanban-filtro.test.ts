// O seletor "Projetos" do Kanban.
import test from "node:test";
import assert from "node:assert/strict";

const { TODOS, projetosDe, lerFiltro, gravarFiltro, filtroValido, acertarFiltro } = await import("../src/kanban-filtro.ts");
const projetos = ["ignis", "siscad-v1"];

test("a lista tem cada projeto dos cartões uma vez, em ordem, sem o vazio", () => {
  assert.deepEqual(projetosDe([{ project: "siscad-v1" }, { project: "" }, { project: "ignis" }, { project: "siscad-v1" }]), projetos);
});

test('o valor antigo "1" vira o projeto da pasta aberta', () => {
  assert.equal(lerFiltro("1", "ignis"), "ignis");
  assert.equal(acertarFiltro("1", "ignis", projetos), "p:ignis");
  // Sem saber ainda a pasta aberta, nada é regravado.
  assert.equal(acertarFiltro("1", "", projetos), null);
  assert.equal(lerFiltro("0", "ignis"), TODOS);
  assert.equal(lerFiltro(null, "ignis"), TODOS);
});

test('projeto que sumiu dos cartões volta a "Todos"', () => {
  assert.equal(filtroValido("p:antigo", "ignis", projetos), TODOS);
  assert.equal(acertarFiltro("p:antigo", "ignis", projetos), "0");
  assert.equal(acertarFiltro("p:ignis", "outro", projetos), null);
  assert.equal(acertarFiltro(null, "ignis", projetos), null);
});

test('um projeto chamado "1" não se confunde com o valor antigo', () => {
  assert.equal(lerFiltro(gravarFiltro("1"), "ignis"), "1");
});
