// A lista de dias da daily (DAY-09 e DAY-10): escrever num dia novo tem de fazer "Excluir" e
// "Dias anotados" aparecerem na hora, e uma leitura atrasada não pode ressuscitar um dia excluído.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comODia, semOsApagados } from "../src/daily-dias.ts";

test("o dia recém-gravado entra na lista, em ordem e sem repetir", () => {
  // Era isto que faltava: a lista só era lida ao trocar de dia, então o dia novo não aparecia
  // e os botões que dependem dela ficavam escondidos.
  assert.deepEqual(comODia([], "2026-12-29"), ["2026-12-29"]);
  assert.deepEqual(comODia(["2026-12-28", "2026-12-20"], "2026-12-29"), ["2026-12-29", "2026-12-28", "2026-12-20"]);
  assert.deepEqual(comODia(["2026-12-29", "2026-12-28"], "2026-12-29"), ["2026-12-29", "2026-12-28"]);
  // Dia antigo, aberto e escrito de novo: entra no lugar certo da ordem.
  assert.deepEqual(comODia(["2026-12-29", "2026-12-20"], "2026-12-25"), ["2026-12-29", "2026-12-25", "2026-12-20"]);
});

test("dia excluído não volta com uma leitura que estava a caminho", () => {
  const apagados = new Set(["2026-12-28"]);
  assert.deepEqual(semOsApagados(["2026-12-29", "2026-12-28"], apagados), ["2026-12-29"]);
  // Sem nada excluído, a lista do disco passa inteira.
  assert.deepEqual(semOsApagados(["2026-12-29"], new Set()), ["2026-12-29"]);
});

test("o caminho inteiro da tela: escrever, excluir, escrever de novo", () => {
  const apagados = new Set<string>();
  let dias: string[] = [];
  const gravou = (dia: string) => {
    apagados.delete(dia);
    dias = comODia(dias, dia);
  };
  const leu = (doDisco: string[]) => {
    dias = semOsApagados(doDisco, apagados);
  };
  const excluiu = (dia: string) => {
    apagados.add(dia);
    dias = dias.filter((d) => d !== dia);
  };

  gravou("2026-12-29");
  assert.ok(dias.includes("2026-12-29"), 'o botão "Excluir" tem de aparecer logo depois de gravar');

  excluiu("2026-12-29");
  assert.deepEqual(dias, []);
  // A leitura pedida antes da exclusão chega agora, ainda com o dia dentro.
  leu(["2026-12-29"]);
  assert.deepEqual(dias, [], "o dia excluído voltou sozinho");

  // A pessoa escreve de novo no mesmo dia: ele volta, agora de propósito.
  gravou("2026-12-29");
  assert.deepEqual(dias, ["2026-12-29"]);
  leu(["2026-12-29"]);
  assert.deepEqual(dias, ["2026-12-29"], "o dia gravado de novo não podia sumir na leitura seguinte");
});
