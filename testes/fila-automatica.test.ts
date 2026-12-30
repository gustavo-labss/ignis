// O que a fila faz sozinha: retomar, repetir o que falhou e soltar o que o limite reteve. Sem tela e sem bot rodando.
import assert from "node:assert/strict";
import { test } from "node:test";
import { avisoDaFila, desistida, paraOAgente, proxima, seguirCadeia, type Item } from "../src/fila.ts";
import { ESPERAS, comFalha, destravar } from "../src/filaAutomatica.ts";

const item = (id: string, extra: Partial<Item> = {}): Item => ({ id, texto: id, em: 0, ...extra });
const retida = (n: number) => item(`r${n}`, { retida: true, cadeia: { id: "x", n }, de: { id: "1", nome: "Dev" } });

test("parada pelo usuário não anda, nem solta o que o limite reteve", () => {
  assert.equal(destravar({ fila: [item("a"), retida(21)], pausada: "parado" }, 1e9), null);
});

test("a que o IGNIS fechou no meio retoma sozinha", () => {
  assert.equal(destravar({ fila: [item("a")], pausada: "fechou" }, 0)!.mudanca.pausada, undefined);
  assert.equal(destravar({ fila: [item("a")] }, 0), null);
});

test("a que falhou espera um pouco, e para na terceira falha igual", () => {
  let a = comFalha(item("a"), "limite até 1700000001", 1000);
  assert.equal(destravar({ fila: [a], pausada: "erro" }, 1000 + ESPERAS[0] - 1), null);
  assert.equal(destravar({ fila: [a], pausada: "erro" }, 1000 + ESPERAS[0])!.mudanca.pausada, undefined);
  a = comFalha(a, "limite até 1700009999", 2000);
  assert.equal(destravar({ fila: [a], pausada: "erro" }, 2000 + ESPERAS[1] - 1), null, "a segunda espera é maior");
  a = comFalha(a, "limite até 1700012345", 3000);
  assert.equal(a.falhas!.iguais, 3, "os números do erro não o fazem ser outro");
  assert.ok(desistida(a));
  assert.equal(destravar({ fila: [a], pausada: "erro" }, 1e12), null);
  assert.equal(proxima({ fila: [a, item("b")] })?.id, "b", "a desistida não sai sozinha");
  assert.match(avisoDaFila({ fila: [a], pausada: "erro" }), /Parei de tentar depois de 3 falhas/);
});

test("com um erro diferente a cada vez, para na sexta", () => {
  let a = item("a");
  for (const erro of ["a", "b", "c", "d", "e"]) a = comFalha(a, erro, 1);
  assert.equal(desistida(a), false);
  assert.equal(desistida(comFalha(a, "f", 1)), true);
});

test("o limite se solta três vezes por tarefa: no 81º o usuário decide", () => {
  const passo = destravar({ fila: [retida(21), retida(61), retida(81)] }, 0)!;
  assert.deepEqual(passo.mudanca.fila!.map((i) => !!i.retida), [false, false, true]);
  assert.equal(passo.soltar.get("x"), 3);
  assert.equal(passo.mudanca.fila![0].de!.nome, "Dev", "continua sendo de um bot");
  // Solto um bloco, os recados seguintes dele passam direto.
  assert.equal(seguirCadeia({ id: "x", n: 21 }, 0, 1).retida, false);
  assert.equal(seguirCadeia({ id: "x", n: 40 }, 0, 1).retida, true);
  assert.equal(seguirCadeia({ id: "x", n: 80 }, 0, 3).retida, true);
});

test("o aviso de retomada não passa por palavra do usuário", () => {
  assert.match(paraOAgente(item("faça", { interrompida: true })), /^faça\n\n\(Aviso do IGNIS, não é o usuário:.*Confira o que já foi feito/s);
  const recado = paraOAgente(item("faça", { interrompida: true, de: { id: "1", nome: "Dev" } }));
  assert.match(recado, /^Recado do bot Dev\. Não é o usuário[\s\S]*> faça\n\n\(Aviso do IGNIS/);
});
