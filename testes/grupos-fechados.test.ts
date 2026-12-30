// Recolher um grupo na lista de bots, e lembrar disso na próxima abertura.
import "./ambiente.ts";
import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { guardado, limpar } from "./ambiente.ts";

const { comGrupo, guardarFechados, lerFechados } = await import("../src/gruposFechados.ts");
const fonte = (nome: string) => readFileSync(new URL(`../src/${nome}`, import.meta.url), "utf8");

test("o mesmo ícone recolhe e abre o grupo", () => {
  const fechados = comGrupo([], "siscad-v1");
  assert.deepEqual(fechados, ["siscad-v1"]);
  assert.deepEqual(comGrupo(fechados, "siscad-v1"), []);
  assert.deepEqual(comGrupo(fechados, "ignis"), ["siscad-v1", "ignis"]);
});

test("fechar e abrir o app mantém cada grupo como estava", () => {
  limpar();
  guardarFechados(["siscad-v1", ""]);
  assert.equal(guardado.getItem("ignis.bots.recolhidos"), '["siscad-v1",""]');
  assert.deepEqual(lerFechados(), ["siscad-v1", ""], "o grupo sem nome recolhe igual");
});

test("guardado estragado ou sem armazenamento não quebra a lista", () => {
  limpar();
  guardado.setItem("ignis.bots.recolhidos", "{nada disso}");
  assert.deepEqual(lerFechados(), []);
  guardado.setItem("ignis.bots.recolhidos", '["ok", 7, null]');
  assert.deepEqual(lerFechados(), ["ok"]);
  limpar();
  guardado.limite = 1;
  guardado.setItem("outra", "x");
  assert.doesNotThrow(() => guardarFechados(["siscad-v1"]));
  limpar();
});

test("recolhido, fica só o nome do grupo; o ícone diz o que faz", () => {
  const bots = fonte("Bots.tsx");
  assert.match(bots, /const recolhido = comTitulo && fechado\(g\);/);
  assert.match(bots, /\{!recolhido &&\s*\n\s*soltos/, "sem os bots do grupo quando recolhido");
  assert.match(bots, /rotulo=\{`\$\{recolhido \? "Abrir" : "Recolher"\} \$\{nomeDoGrupo\}`\}/);
  assert.match(bots, /aria-expanded=\{!recolhido\}/);
  assert.match(bots, /nome=\{recolhido \? "seta-direita" : "seta-baixo-simples"\}/);
});

test("os fixados não recolhem e um grupo único sem nome mostra tudo", () => {
  const bots = fonte("Bots.tsx");
  assert.match(bots, /const comTitulo = !!g \|\| grupos\.length > 1;/);
  assert.doesNotMatch(bots, /bots-fixados[\s\S]{0,400}recolhido/);
});
