// A lista de dias da daily (DAY-09 e DAY-10): escrever num dia novo tem de fazer "Excluir" e
// "Dias anotados" aparecerem na hora, uma leitura atrasada não pode ressuscitar um dia excluído,
// e um dia que outro computador escreveu de novo tem de voltar.
// Os testes usam a mesma ListaDeDias da tela, nas mesmas ordens em que a tela a chama: gravou e
// excluiu marcam na hora e devolvem a conta que vai para o setDays, aplicada aqui como o React
// a aplicaria, que pode ser só no desenho seguinte.
import assert from "node:assert/strict";
import { test } from "node:test";
import { ListaDeDias, comODia } from "../src/daily-dias.ts";

test("o dia recém-gravado entra na lista, em ordem e sem repetir", () => {
  // Era isto que faltava: a lista só era lida ao trocar de dia, então o dia novo não aparecia
  // e os botões que dependem dela ficavam escondidos.
  assert.deepEqual(comODia([], "2026-12-29"), ["2026-12-29"]);
  assert.deepEqual(comODia(["2026-12-28", "2026-12-20"], "2026-12-29"), ["2026-12-29", "2026-12-28", "2026-12-20"]);
  assert.deepEqual(comODia(["2026-12-29", "2026-12-28"], "2026-12-29"), ["2026-12-29", "2026-12-28"]);
  // Dia antigo, aberto e escrito de novo: entra no lugar certo da ordem.
  assert.deepEqual(comODia(["2026-12-29", "2026-12-20"], "2026-12-25"), ["2026-12-29", "2026-12-25", "2026-12-20"]);
});

test("dia excluído aqui volta quando outro computador escreve nele", () => {
  const lista = new ListaDeDias();
  let dias = lista.excluiu("2026-12-29")(["2026-12-29", "2026-12-28"]);
  assert.deepEqual(dias, ["2026-12-28"]);

  // Outro computador da mesma conta grava o dia 29 e a sincronia manda reler.
  lista.pedindoDoDisco();
  dias = lista.doDisco(["2026-12-29", "2026-12-28"]);
  assert.deepEqual(dias, ["2026-12-29", "2026-12-28"], "a releitura tem de confiar no disco");
});

test("dia excluído não volta com uma leitura que estava a caminho", () => {
  const lista = new ListaDeDias();
  // A leitura sai primeiro; a exclusão acontece enquanto ela ainda está no caminho.
  lista.pedindoDoDisco();
  let dias = lista.excluiu("2026-12-29")(["2026-12-29", "2026-12-28"]);
  dias = lista.doDisco(["2026-12-29", "2026-12-28"]);
  assert.deepEqual(dias, ["2026-12-28"], "o dia excluído voltou sozinho");
});

test("dia excluído não volta nem se a tela só for desenhada depois da leitura antiga", () => {
  // A tela chama setDoc antes do setDays, então o React costuma adiar a conta da lista até o
  // desenho seguinte. A marca da exclusão não pode esperar por ele: a resposta da leitura
  // antiga é um valor pronto, calculado na hora em que chega e aplicado por último.
  const lista = new ListaDeDias();
  lista.pedindoDoDisco();
  const adiada = lista.excluiu("2026-12-29");
  const daLeituraAntiga = lista.doDisco(["2026-12-29", "2026-12-28"]);

  // O React aplica a fila na ordem: primeiro a conta adiada, depois o valor da leitura, que
  // substitui a lista inteira e é o que fica na tela.
  assert.deepEqual(adiada(["2026-12-29", "2026-12-28"]), ["2026-12-28"]);
  assert.deepEqual(daLeituraAntiga, ["2026-12-28"], "o dia excluído voltou porque a marca chegou tarde");
});

test("o caminho inteiro da tela: escrever, excluir, escrever de novo", () => {
  const lista = new ListaDeDias();
  let dias = lista.gravou("2026-12-29")([]);
  assert.ok(dias.includes("2026-12-29"), 'o botão "Excluir" tem de aparecer logo depois de gravar');

  lista.pedindoDoDisco();
  dias = lista.excluiu("2026-12-29")(dias);
  assert.deepEqual(dias, []);
  // A leitura pedida antes da exclusão chega agora, ainda com o dia dentro.
  dias = lista.doDisco(["2026-12-29"]);
  assert.deepEqual(dias, [], "o dia excluído voltou sozinho");

  // A pessoa escreve de novo no mesmo dia: ele volta, agora de propósito.
  dias = lista.gravou("2026-12-29")(dias);
  assert.deepEqual(dias, ["2026-12-29"]);
  dias = lista.doDisco(["2026-12-29"]);
  assert.deepEqual(dias, ["2026-12-29"], "o dia gravado de novo não podia sumir na leitura seguinte");
});
