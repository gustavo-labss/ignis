// Mesma conta, uma máquina na 0.7.0 (Icarus) e outra no IGNIS: as preferências têm de ir e voltar inteiras.
// A 0.7.0 aqui é SIMULADA: o que ela guardaria na nuvem está escrito à mão abaixo, no formato dela
// (nomes `tema`, `preferencias` e `barras`, cada um com o JSON que ela tinha nas chaves `icarus.*`).
// Nada aqui executa o programa 0.7.0 nem fala com o Firestore.
import assert from "node:assert/strict";
import { beforeEach, test } from "node:test";
import { guardado, limpar } from "./ambiente.ts";
import { aplicarPrefs, prefsDaqui, type Prefs } from "../src/prefsDaConta.ts";

beforeEach(limpar);

/** O que a 0.7.0 subiu, exatamente como ela monta. */
const DA_070: Prefs = {
  tema: '{"active":"dracula","custom":[],"padrao":4}',
  preferencias:
    '{"menu":"lado","editorFonte":16,"editorQuebra":true,"editorSugestoes":true,"editorSalvarSozinho":false,"editorVerificar":true,"termFonte":15,"termPiscar":false,"termLinhas":20000,"compactar":true,"compactarEm":80}',
  barras:
    '{"itens":{"principal":["editor","terminals","graph","kanban","notas","bots"],"esquerda":["arquivos","pasta"],"direita":["git","claude"]},"conhecidos":["editor","terminals","graph","kanban","notas","bots","arquivos","pasta","git","claude"]}',
};

test("o que veio da 0.7.0 chega nas chaves do IGNIS e é lido pelas telas", async () => {
  aplicarPrefs(DA_070, true);

  assert.equal(guardado.getItem("ignis.temas.v1"), DA_070.tema);
  assert.equal(guardado.getItem("ignis.preferencias"), DA_070.preferencias);
  assert.equal(guardado.getItem("icarus.preferencias"), null, "a chave antiga não é mexida");

  // Importados só agora, para lerem o que acabou de chegar.
  const { preferencias } = await import("../src/preferencias.ts");
  assert.equal(preferencias().menu, "lado");
  assert.equal(preferencias().editorFonte, 16);
  assert.equal(preferencias().termLinhas, 20000);
  assert.equal(preferencias().compactarEm, 80);

  const { barraDe } = await import("../src/barras.ts");
  assert.equal(barraDe("claude"), "direita");
  assert.equal(barraDe("arquivos"), "esquerda");
});

test("o que o IGNIS sobe volta inteiro para a 0.7.0", () => {
  aplicarPrefs(DA_070, true);
  const subindo = prefsDaqui();

  assert.deepEqual(Object.keys(subindo).sort(), ["barras", "preferencias", "tema"]);
  assert.deepEqual(JSON.parse(subindo.tema!), JSON.parse(DA_070.tema!));
  assert.deepEqual(JSON.parse(subindo.preferencias!), JSON.parse(DA_070.preferencias!));
  assert.deepEqual(JSON.parse(subindo.barras!), JSON.parse(DA_070.barras!));
});

test("a coluna aberta é de cada computador: não sobe nem é derrubada pelo outro", () => {
  guardado.setItem(
    "ignis.barras",
    JSON.stringify({ ...JSON.parse(DA_070.barras!), aberta: { esquerda: "arquivos", direita: null } }),
  );

  assert.equal(JSON.parse(prefsDaqui().barras!).aberta, undefined);

  aplicarPrefs({ barras: DA_070.barras });
  const salvo = JSON.parse(guardado.getItem("ignis.barras")!) as { aberta: unknown };
  assert.deepEqual(salvo.aberta, { esquerda: "arquivos", direita: null });
});

test("o número `padrao` do tema nunca desce de 4, senão a 0.7.0 trocaria o tema de quem já escolheu", () => {
  // A 0.7.0 só mexe em quem tem `padrao` MENOR que o 4 dela. O IGNIS grava 5 desde 30/12 (a saída
  // do azul do padrão), e 5 passa reto por ela.
  aplicarPrefs(DA_070, true);
  assert.ok((JSON.parse(prefsDaqui().tema!) as { padrao: number }).padrao >= 4);
});

// O módulo de temas fica para o fim de propósito: assim que ele é lido, a regra do padrão roda e
// mexe no que está guardado, e os testes acima falam do que vai e volta sem ninguém no meio.
test("o tema que a 0.7.0 mandou, se era um padrão antigo, entra no padrão de agora", async () => {
  limpar();
  aplicarPrefs(DA_070, true);

  // O `dracula` era um dos padrões que o aplicativo escolhia; quem está nele nunca escolheu nada.
  const { getActiveId } = await import("../src/themes.ts");
  assert.equal(getActiveId(), "preto-e-branco");
  assert.equal((JSON.parse(guardado.getItem("ignis.temas.v1")!) as { padrao: number }).padrao, 5);
});
