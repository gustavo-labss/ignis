// Qual tema vale na abertura: o padrão só alcança quem não escolheu, e nunca leva ninguém junto
// por engano.
//
// O que está em jogo: o tema escolhido à mão não pode ser trocado, e o tema próprio tem de
// atravessar a 0.7.0 inteiro. Por isso cada caso da regra tem teste.
// Desde 30/12 o padrão é o preto e branco. No mesmo dia, com o pedido de tirar o azul da moldura,
// o número `padrao` foi a 5 e o tema IGNIS entrou na lista dos padrões antigos: quem continuava
// nele sem nunca ter escolhido nada é levado ao preto e branco uma vez só. Quem escolher o azul
// depois disso fica nele — é o que os testes de `testes/tema-azul-sai-do-padrao.test.ts` guardam.
import assert from "node:assert/strict";
import { test } from "node:test";
import { guardado, limpar } from "./ambiente.ts";
import { escolherTemaPadrao, MARCA_PADRAO_IGNIS, BUILTIN_THEMES, makeCustom, exportThemeJson, parseThemeJson } from "../src/themes.ts";
import { IGNIS_ID } from "../src/temaIgnis.ts";
import { PRETO_E_BRANCO_ID } from "../src/temaPretoEBranco.ts";
import { aplicarPrefs } from "../src/prefsDaConta.ts";

const CHAVE = "ignis.temas.v1";
const PADRAO = 5;

limpar();

// ---------- A regra, caso a caso ----------

test("sem tema salvo vai para o padrão de agora, o preto e branco", () => {
  assert.equal(escolherTemaPadrao(null, false), PRETO_E_BRANCO_ID);
});

test("quem está no vscode, que é o padrão da 0.7.0, vai para o padrão de agora", () => {
  assert.equal(escolherTemaPadrao("vscode", false), PRETO_E_BRANCO_ID);
});

// Esta regra olha só o marcador: quem vem de um padrão antigo do aplicativo é levado pelo número
// `padrao`, no armazenamento, e não por aqui.
test("quem escolheu outro tema pronto fica nele", () => {
  assert.equal(escolherTemaPadrao("nord", false), "nord");
  assert.equal(escolherTemaPadrao("grafite", false), "grafite");
  assert.equal(escolherTemaPadrao(IGNIS_ID, false), IGNIS_ID);
});

test("tema próprio fica", () => {
  assert.equal(escolherTemaPadrao("custom-abc", false), "custom-abc");
});

test("com o marcador no lugar, o tema gravado fica como está", () => {
  assert.equal(escolherTemaPadrao("vscode", true), "vscode");
  assert.equal(escolherTemaPadrao("nord", true), "nord");
});

test("sem nada gravado, o padrão de agora vale mesmo com o marcador já no lugar", () => {
  // Acontece de verdade: entrar ou sair da conta apaga o tema guardado quando o outro
  // lado não tem preferências. O VS Code só volta quando está gravado como escolha.
  assert.equal(escolherTemaPadrao(null, true), PRETO_E_BRANCO_ID);
});

// ---------- A regra ligada no armazenamento ----------

type Temas = {
  getActiveId(): string;
  findTheme(id: string): { id: string };
  saveCustom(t: ReturnType<typeof makeCustom>): void;
  setActive(id: string): void;
  deleteCustom(id: string): void;
};

/** Abre o aplicativo "do zero": o módulo de temas é lido de novo, como numa abertura nova. */
async function abrir(): Promise<{ ativo: string; guardadoCru: string | null; temas: Temas }> {
  const temas = (await import(`../src/themes.ts?abertura=${Math.random()}`)) as Temas;
  return { ativo: temas.getActiveId(), guardadoCru: guardado.getItem(CHAVE), temas };
}

/** Marcador no lugar, como em qualquer computador que já abriu o IGNIS uma vez. */
function jaAbriuAntes() {
  limpar();
  guardado.setItem(MARCA_PADRAO_IGNIS, "1");
}

test("primeira abertura sem nada guardado: entra no preto e branco e deixa o marcador", async () => {
  limpar();
  const { ativo } = await abrir();
  assert.equal(ativo, PRETO_E_BRANCO_ID);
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

test("quem vinha de um padrão antigo (padrao < 5) entra no padrão de agora", async () => {
  limpar();
  guardado.setItem(CHAVE, JSON.stringify({ active: "grafite", custom: [], padrao: 3 }));
  const { ativo } = await abrir();
  assert.equal(ativo, PRETO_E_BRANCO_ID);
  assert.equal(JSON.parse(guardado.getItem(CHAVE)!).padrao, PADRAO);
});

test("padrão antigo, mas em tema que não era padrão: fica onde está", async () => {
  limpar();
  guardado.setItem(CHAVE, JSON.stringify({ active: "nord", custom: [], padrao: 2 }));
  const { ativo } = await abrir();
  assert.equal(ativo, "nord");
});

test("o padrao gravado nunca desce de 4, para a 0.7.0 não trocar o tema de volta", async () => {
  limpar();
  await abrir();
  // A 0.7.0 só mexe em quem tem `padrao` MENOR que o 4 dela. Gravando 5, ela passa reto.
  assert.ok(JSON.parse(guardado.getItem(CHAVE)!).padrao >= 4);
  assert.equal(JSON.parse(guardado.getItem(CHAVE)!).padrao, PADRAO);
});

test("o marcador não entra no JSON do tema, que é o que sobe para a conta", async () => {
  limpar();
  await abrir();
  assert.equal(Object.keys(JSON.parse(guardado.getItem(CHAVE)!)).includes("temaPadrao"), false);
  assert.match(guardado.getItem(CHAVE)!, /^\{(?!.*temaPadrao).*\}$/s);
});

// ---------- Nada gravado depois do marcador: vale o padrão de agora ----------

test("entrar numa conta sem preferências guardadas não leva de volta para o vscode", async () => {
  jaAbriuAntes();
  guardado.setItem(CHAVE, JSON.stringify({ active: IGNIS_ID, custom: [], padrao: PADRAO }));
  const { temas } = await abrir();
  // É o que a conta faz quando o outro lado não tem nada: apaga as chaves e avisa as telas.
  aplicarPrefs({}, true);
  // Sem nada gravado, cai no padrão de agora — e não num padrão antigo.
  assert.equal(temas.getActiveId(), PRETO_E_BRANCO_ID);
});

test("quem escolheu o tema IGNIS depois da troca fica nele", async () => {
  jaAbriuAntes();
  guardado.setItem(CHAVE, JSON.stringify({ active: IGNIS_ID, custom: [], padrao: PADRAO }));
  const { ativo } = await abrir();
  assert.equal(ativo, IGNIS_ID);
});

test("JSON do tema ilegível cai no padrão de agora", async () => {
  jaAbriuAntes();
  guardado.setItem(CHAVE, "{isto não é json");
  const { ativo } = await abrir();
  assert.equal(ativo, PRETO_E_BRANCO_ID);
});

test("id de tema desconhecido cai no padrão de agora", async () => {
  jaAbriuAntes();
  const { temas } = await abrir();
  assert.equal(temas.findTheme("tema-que-nao-existe").id, PRETO_E_BRANCO_ID);
});

test("apagar o tema próprio em uso volta para o padrão de agora", async () => {
  jaAbriuAntes();
  const { temas } = await abrir();
  const meu = makeCustom("Meu tema", BUILTIN_THEMES.find((t) => t.id === "nord")!.colors, "meu");
  temas.saveCustom(meu);
  temas.setActive(meu.id);
  temas.deleteCustom(meu.id);
  assert.equal(temas.getActiveId(), PRETO_E_BRANCO_ID);
});

test("padrão antigo (padrao < 5) chegando depois do marcador entra no padrão de agora", async () => {
  jaAbriuAntes();
  guardado.setItem(CHAVE, JSON.stringify({ active: "grafite", custom: [], padrao: 3 }));
  const { ativo } = await abrir();
  assert.equal(ativo, PRETO_E_BRANCO_ID);
});

test("quem gravou o vscode com o padrao de agora continua nele", async () => {
  jaAbriuAntes();
  guardado.setItem(CHAVE, JSON.stringify({ active: "vscode", custom: [], padrao: PADRAO }));
  const { ativo } = await abrir();
  assert.equal(ativo, "vscode");
});

// ---------- Ida e volta pela 0.7.0 ----------

test("tema próprio sobrevive à ida e volta pela 0.7.0", async () => {
  limpar();
  const meu = makeCustom("Meu tema", BUILTIN_THEMES.find((t) => t.id === "grafite")!.colors, "meu");
  // Como a 0.7.0 grava: ela não conhece o id ignis, deixa o ativo em vscode e grava o padrao dela, 4.
  guardado.setItem(CHAVE, JSON.stringify({ active: "vscode", custom: [meu], padrao: 4 }));
  const { ativo } = await abrir();
  assert.equal(ativo, PRETO_E_BRANCO_ID);
  const depois = JSON.parse(guardado.getItem(CHAVE)!) as { custom: { id: string; colors: Record<string, string> }[] };
  assert.equal(depois.custom.length, 1);
  assert.deepEqual(depois.custom[0].colors, meu.colors);
  // E o arquivo exportado continua sendo lido de volta inteiro.
  const lido = parseThemeJson(exportThemeJson(meu));
  assert.equal(lido.ok, true);
  assert.deepEqual(lido.ok && lido.colors, meu.colors);
});

test("os temas do IGNIS têm as mesmas chaves dos outros temas prontos", () => {
  const vscode = BUILTIN_THEMES.find((t) => t.id === "vscode")!;
  for (const id of [IGNIS_ID, PRETO_E_BRANCO_ID]) {
    const nosso = BUILTIN_THEMES.find((t) => t.id === id)!;
    assert.deepEqual(Object.keys(nosso.colors), Object.keys(vscode.colors), id);
  }
});

test("nenhum tema pronto some com a chegada do preto e branco", () => {
  const ids = BUILTIN_THEMES.map((t) => t.id);
  for (const id of [PRETO_E_BRANCO_ID, IGNIS_ID, "vscode", "dracula-dark", "oceano", "grafite", "dracula", "nord"]) {
    assert.ok(ids.includes(id), id);
  }
});
