// O tema IGNIS azul deixa de ser o padrão de quem nunca escolheu nada.
//
// Pedido do Gustavo em 30/12: "troque o fundo da ideio de azul para um cinza claro". O preto e
// branco já era o `DEFAULT_ID`, mas o número `padrao` continuava 4 e o azul não estava entre os
// padrões antigos — então quem abriu o IGNIS antes e nunca tocou em Temas seguia no azul. Agora
// `PADRAO` é 5 e o azul entra em `PADROES_ANTIGOS`.
//
// O que está em jogo: a troca é de uma vez só. Ela pega quem tem o número antigo gravado e não
// pode voltar a pegar quem escolher o azul de novo depois, nem alcançar quem escolheu outro tema.
// O azul continua na lista de Configurações > Temas: ninguém perde o tema, só o padrão mudou.
import assert from "node:assert/strict";
import { test } from "node:test";
import { guardado, limpar } from "./ambiente.ts";
import { MARCA_PADRAO_IGNIS, BUILTIN_THEMES } from "../src/themes.ts";
import { IGNIS_ID } from "../src/temaIgnis.ts";
import { PRETO_E_BRANCO_ID } from "../src/temaPretoEBranco.ts";

const CHAVE = "ignis.temas.v1";
/** O número gravado antes do pedido, quando o azul ainda alcançava quem não escolheu. */
const PADRAO_ANTES = 4;
/** O número de agora. */
const PADRAO_AGORA = 5;

/** Abre o aplicativo "do zero": o módulo de temas é lido de novo, como numa abertura nova. */
async function abrir(): Promise<{ ativo: string; padraoGravado: number }> {
  const { getActiveId } = (await import(`../src/themes.ts?abertura=${Math.random()}`)) as { getActiveId(): string };
  const guardadoCru = JSON.parse(guardado.getItem(CHAVE)!) as { padrao: number };
  return { ativo: getActiveId(), padraoGravado: guardadoCru.padrao };
}

/** Marcador no lugar, como em qualquer computador que já abriu o IGNIS uma vez. */
function jaAbriuAntes() {
  limpar();
  guardado.setItem(MARCA_PADRAO_IGNIS, "1");
}

// ---------- 1. Quem está no azul sem ter escolhido vai para o preto e branco ----------

test("quem está no azul e nunca escolheu nada abre no preto e branco depois da troca", async () => {
  jaAbriuAntes();
  // Exatamente o que estava gravado no computador do Gustavo: o azul veio do aplicativo, com o
  // número de padrão anterior.
  guardado.setItem(CHAVE, JSON.stringify({ active: IGNIS_ID, custom: [], padrao: PADRAO_ANTES }));

  const { ativo, padraoGravado } = await abrir();

  assert.equal(ativo, PRETO_E_BRANCO_ID);
  // E o número sobe, para a troca não se repetir na abertura seguinte.
  assert.equal(padraoGravado, PADRAO_AGORA);
});

test("o tema próprio de quem estava no azul atravessa a troca inteiro", async () => {
  jaAbriuAntes();
  const meu = { id: "meu", name: "Meu tema", builtin: false, colors: BUILTIN_THEMES.find((t) => t.id === "nord")!.colors };
  guardado.setItem(CHAVE, JSON.stringify({ active: IGNIS_ID, custom: [meu], padrao: PADRAO_ANTES }));

  const { ativo } = await abrir();

  assert.equal(ativo, PRETO_E_BRANCO_ID);
  const depois = JSON.parse(guardado.getItem(CHAVE)!) as { custom: { id: string; colors: Record<string, string> }[] };
  assert.equal(depois.custom.length, 1);
  assert.deepEqual(depois.custom[0].colors, meu.colors);
});

// ---------- 2. Quem escolheu um tema que não é padrão antigo fica onde está ----------

test("quem escolheu um tema que nunca foi padrão fica nele, mesmo com o número antigo gravado", async () => {
  jaAbriuAntes();
  guardado.setItem(CHAVE, JSON.stringify({ active: "nord", custom: [], padrao: PADRAO_ANTES }));

  const { ativo } = await abrir();

  assert.equal(ativo, "nord");
});

test("tema próprio escolhido também fica, mesmo com o número antigo gravado", async () => {
  jaAbriuAntes();
  const meu = { id: "meu", name: "Meu tema", builtin: false, colors: BUILTIN_THEMES.find((t) => t.id === "grafite")!.colors };
  guardado.setItem(CHAVE, JSON.stringify({ active: meu.id, custom: [meu], padrao: PADRAO_ANTES }));

  const { ativo } = await abrir();

  assert.equal(ativo, meu.id);
});

// ---------- 3. Quem volta ao azul depois da troca não é trocado de novo ----------

test("quem escolhe o azul depois da troca continua nele na abertura seguinte", async () => {
  jaAbriuAntes();
  // Primeiro a troca acontece, como no caso 1.
  guardado.setItem(CHAVE, JSON.stringify({ active: IGNIS_ID, custom: [], padrao: PADRAO_ANTES }));
  assert.equal((await abrir()).ativo, PRETO_E_BRANCO_ID);

  // Agora o usuário vai a Configurações > Temas e escolhe o azul de novo. É assim que `setActive`
  // grava: o tema escolhido com o número de padrão de agora.
  const guardadoAgora = JSON.parse(guardado.getItem(CHAVE)!) as Record<string, unknown>;
  guardado.setItem(CHAVE, JSON.stringify({ ...guardadoAgora, active: IGNIS_ID }));

  const { ativo, padraoGravado } = await abrir();

  assert.equal(ativo, IGNIS_ID);
  assert.equal(padraoGravado, PADRAO_AGORA);

  // E nem na terceira abertura: a troca é de uma vez só.
  assert.equal((await abrir()).ativo, IGNIS_ID);
});

// ---------- O azul não sai do aplicativo, só do padrão ----------

test("o tema IGNIS azul continua na lista de Temas", () => {
  assert.ok(BUILTIN_THEMES.some((t) => t.id === IGNIS_ID));
});
