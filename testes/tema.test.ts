// O tema exportado passa a se chamar `ignis-theme`, mas o arquivo que o Icarus gerou continua entrando.
import assert from "node:assert/strict";
import { test } from "node:test";
import { guardado, limpar } from "./ambiente.ts";
import { BUILTIN_THEMES, exportThemeJson, makeCustom, parseThemeJson, saveCustom } from "../src/themes.ts";

limpar();

const GRAFITE = BUILTIN_THEMES.find((t) => t.id === "grafite")!;

test("o tema de id grafite continua grafite: só o nome na tela mudou", () => {
  assert.equal(GRAFITE.id, "grafite");
  assert.equal(GRAFITE.name, "IGNIS Grafite");
});

test("exporta no formato novo", () => {
  const texto = exportThemeJson(makeCustom("Meu tema", GRAFITE.colors, "meu"));
  assert.equal((JSON.parse(texto) as { format: string }).format, "ignis-theme");
});

test("importa o arquivo antigo do Icarus", () => {
  const antigo = JSON.stringify({ format: "icarus-theme", version: 1, name: "Salvo no Icarus", colors: GRAFITE.colors });
  const lido = parseThemeJson(antigo);
  assert.equal(lido.ok, true);
  assert.equal(lido.ok && lido.name, "Salvo no Icarus");
  assert.deepEqual(lido.ok && lido.colors, GRAFITE.colors);
});

test("importa de volta o que ele mesmo exportou", () => {
  const lido = parseThemeJson(exportThemeJson(makeCustom("Ida e volta", GRAFITE.colors, "ida")));
  assert.equal(lido.ok, true);
  assert.equal(lido.ok && lido.name, "Ida e volta");
});

test("formato de outro programa continua recusado, dizendo o nome certo", () => {
  const lido = parseThemeJson(JSON.stringify({ format: "vscode-theme", name: "x", colors: GRAFITE.colors }));
  assert.equal(lido.ok, false);
  assert.match(lido.ok ? "" : lido.error, /ignis-theme/);
});

test("os temas ficam guardados na chave nova", () => {
  guardado.clear();
  saveCustom(makeCustom("Guardado", GRAFITE.colors, "guardado"));
  assert.notEqual(guardado.getItem("ignis.temas.v1"), null);
  assert.equal(guardado.getItem("icarus.temas.v1"), null);
});
