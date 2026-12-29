// A mudança de nome não pode apagar o que estava guardado no navegador do app.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { guardado, limpar } from "./ambiente.ts";
import { MARCADOR, migrarChaves } from "../src/migracao.ts";

beforeEach(limpar);

test("copia as chaves antigas, dos dois nomes, e deixa as outras em paz", () => {
  guardado.setItem("icarus.preferencias", '{"editorFonte":16}');
  guardado.setItem("icarus.repo:/Users/eu/projeto", '"main"');
  guardado.setItem("minicode.colLeft", "320");
  guardado.setItem("outra.coisa", "fica");

  const criadas = migrarChaves(guardado);

  assert.deepEqual(criadas.sort(), ["ignis.colLeft", "ignis.preferencias", "ignis.repo:/Users/eu/projeto"]);
  assert.equal(guardado.getItem("ignis.preferencias"), '{"editorFonte":16}');
  assert.equal(guardado.getItem("ignis.repo:/Users/eu/projeto"), '"main"');
  assert.equal(guardado.getItem("ignis.colLeft"), "320");
  assert.equal(guardado.getItem("outra.coisa"), "fica");
  // A antiga continua lá: quem abrir a versão velha encontra tudo como deixou.
  assert.equal(guardado.getItem("icarus.preferencias"), '{"editorFonte":16}');
  assert.notEqual(guardado.getItem(MARCADOR), null);
});

test("a segunda abertura não mexe em nada", () => {
  guardado.setItem("icarus.preferencias", '{"editorFonte":16}');
  migrarChaves(guardado);
  const marca = guardado.getItem(MARCADOR);

  // O usuário mudou a fonte no IGNIS e só então abriu de novo.
  guardado.setItem("ignis.preferencias", '{"editorFonte":11}');
  const criadas = migrarChaves(guardado);

  assert.deepEqual(criadas, []);
  assert.equal(guardado.getItem("ignis.preferencias"), '{"editorFonte":11}');
  assert.equal(guardado.getItem(MARCADOR), marca);
});

test("chave nova que já existe vence a antiga", () => {
  guardado.setItem("icarus.barras", '{"itens":"velho"}');
  guardado.setItem("ignis.barras", '{"itens":"novo"}');

  const criadas = migrarChaves(guardado);

  assert.deepEqual(criadas, []);
  assert.equal(guardado.getItem("ignis.barras"), '{"itens":"novo"}');
});

test("chave apagada no IGNIS não ressuscita", () => {
  guardado.setItem("icarus.semConta", "1");
  migrarChaves(guardado);
  assert.equal(guardado.getItem("ignis.semConta"), "1");

  guardado.removeItem("ignis.semConta");
  migrarChaves(guardado);

  assert.equal(guardado.getItem("ignis.semConta"), null);
});

test("cópia pela metade não é marcada e termina na próxima abertura", () => {
  guardado.setItem("icarus.a", "1");
  guardado.setItem("icarus.b", "2");
  // Cabe só mais uma chave: a segunda cópia não entra.
  guardado.limite = 3;

  const criadas = migrarChaves(guardado);

  assert.equal(criadas.length, 1);
  assert.equal(guardado.getItem(MARCADOR), null, "sem marcador, a próxima abertura tenta de novo");

  guardado.limite = 0;
  migrarChaves(guardado);

  assert.equal(guardado.getItem("ignis.a"), "1");
  assert.equal(guardado.getItem("ignis.b"), "2");
  assert.notEqual(guardado.getItem(MARCADOR), null);
});

test("sem nada antigo, só marca e segue", () => {
  const criadas = migrarChaves(guardado);
  assert.deepEqual(criadas, []);
  assert.notEqual(guardado.getItem(MARCADOR), null);
});
