// Passagem para o tema IGNIS: uma vez por computador, sem levar ninguém junto por engano.
//
// O que está em jogo: o tema escolhido à mão não pode ser trocado, e o tema próprio tem de
// atravessar a 0.7.0 inteiro. Por isso cada caso da regra tem teste.
import assert from "node:assert/strict";
import { test } from "node:test";
import { guardado, limpar } from "./ambiente.ts";
import { escolherTemaPadrao, MARCA_PADRAO_IGNIS, BUILTIN_THEMES, makeCustom, exportThemeJson, parseThemeJson } from "../src/themes.ts";
import { IGNIS_ID } from "../src/temaIgnis.ts";

const CHAVE = "ignis.temas.v1";
const PADRAO = 4;

limpar();

// ---------- A regra, caso a caso ----------

test("sem tema salvo vai para o IGNIS", () => {
  assert.equal(escolherTemaPadrao(null, false), IGNIS_ID);
});

test("quem está no vscode, que é o padrão da 0.7.0, vai para o IGNIS", () => {
  assert.equal(escolherTemaPadrao("vscode", false), IGNIS_ID);
});

test("quem escolheu outro tema pronto fica nele", () => {
  assert.equal(escolherTemaPadrao("nord", false), "nord");
  assert.equal(escolherTemaPadrao("grafite", false), "grafite");
});

test("tema próprio fica", () => {
  assert.equal(escolherTemaPadrao("custom-abc", false), "custom-abc");
});

test("com o marcador no lugar, nada mais é trocado", () => {
  assert.equal(escolherTemaPadrao("vscode", true), "vscode");
  assert.equal(escolherTemaPadrao(null, true), "vscode");
  assert.equal(escolherTemaPadrao("nord", true), "nord");
});

// ---------- A regra ligada no armazenamento ----------

/** Abre o aplicativo "do zero": o módulo de temas é lido de novo, como numa abertura nova. */
async function abrir(): Promise<{ ativo: string; guardadoCru: string | null }> {
  const mod = await import(`../src/themes.ts?abertura=${Math.random()}`);
  return { ativo: (mod as { getActiveId(): string }).getActiveId(), guardadoCru: guardado.getItem(CHAVE) };
}

test("primeira abertura sem nada guardado: entra no IGNIS e deixa o marcador", async () => {
  limpar();
  const { ativo } = await abrir();
  assert.equal(ativo, IGNIS_ID);
  assert.equal(guardado.getItem(MARCA_PADRAO_IGNIS), "1");
  assert.equal(JSON.parse(guardado.getItem(CHAVE)!).padrao, PADRAO);
});

test("segunda abertura não mexe mais: quem voltou para o vscode continua nele", async () => {
  limpar();
  await abrir();
  // O usuário volta para o VS Code em um clique e fecha o aplicativo.
  guardado.setItem(CHAVE, JSON.stringify({ active: "vscode", custom: [], padrao: PADRAO }));
  const { ativo } = await abrir();
  assert.equal(ativo, "vscode");
});

test("quem vinha de um padrão antigo (padrao < 4) entra no IGNIS", async () => {
  limpar();
  guardado.setItem(CHAVE, JSON.stringify({ active: "grafite", custom: [], padrao: 3 }));
  const { ativo } = await abrir();
  assert.equal(ativo, IGNIS_ID);
  assert.equal(JSON.parse(guardado.getItem(CHAVE)!).padrao, PADRAO);
});

test("padrão antigo, mas em tema que não era padrão: fica onde está", async () => {
  limpar();
  guardado.setItem(CHAVE, JSON.stringify({ active: "nord", custom: [], padrao: 2 }));
  const { ativo } = await abrir();
  assert.equal(ativo, "nord");
});

test("o padrao gravado continua 4, para a 0.7.0 não trocar o tema de volta", async () => {
  limpar();
  await abrir();
  assert.equal(JSON.parse(guardado.getItem(CHAVE)!).padrao, 4);
});

test("o marcador não entra no JSON do tema, que é o que sobe para a conta", async () => {
  limpar();
  await abrir();
  assert.equal(Object.keys(JSON.parse(guardado.getItem(CHAVE)!)).includes("temaPadrao"), false);
  assert.match(guardado.getItem(CHAVE)!, /^\{(?!.*temaPadrao).*\}$/s);
});

// ---------- Ida e volta pela 0.7.0 ----------

test("tema próprio sobrevive à ida e volta pela 0.7.0", async () => {
  limpar();
  const meu = makeCustom("Meu tema", BUILTIN_THEMES.find((t) => t.id === "grafite")!.colors, "meu");
  // Como a 0.7.0 grava: ela não conhece o id ignis e deixa o ativo em vscode.
  guardado.setItem(CHAVE, JSON.stringify({ active: "vscode", custom: [meu], padrao: PADRAO }));
  const { ativo } = await abrir();
  assert.equal(ativo, IGNIS_ID);
  const depois = JSON.parse(guardado.getItem(CHAVE)!) as { custom: { id: string; colors: Record<string, string> }[] };
  assert.equal(depois.custom.length, 1);
  assert.deepEqual(depois.custom[0].colors, meu.colors);
  // E o arquivo exportado continua sendo lido de volta inteiro.
  const lido = parseThemeJson(exportThemeJson(meu));
  assert.equal(lido.ok, true);
  assert.deepEqual(lido.ok && lido.colors, meu.colors);
});

test("o tema IGNIS tem as mesmas chaves dos outros temas prontos", () => {
  const ignis = BUILTIN_THEMES.find((t) => t.id === IGNIS_ID)!;
  const vscode = BUILTIN_THEMES.find((t) => t.id === "vscode")!;
  assert.deepEqual(Object.keys(ignis.colors), Object.keys(vscode.colors));
});
