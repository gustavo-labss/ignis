// Prova da revisão do QA: o que o sistema diz em inglês chega ao usuário em português.
import assert from "node:assert/strict";
import { test } from "node:test";
import { emPortugues } from "../src/erros.ts";

test("a mensagem do sistema chega em português, sem o número do erro", () => {
  assert.equal(emPortugues("No space left on device (os error 28)"), "não há espaço no disco");
  assert.equal(emPortugues(new Error("Permission denied (os error 13)")), "o sistema não deu permissão");
  assert.equal(emPortugues("Read-only file system (os error 30)"), "o disco só deixa ler");
  assert.equal(emPortugues("No such file or directory (os error 2)"), "a pasta não está mais aí");
  // Windows fala com outras palavras, e o usuário lê a mesma frase.
  assert.equal(emPortugues("Access is denied. (os error 5)"), "o sistema não deu permissão");
  assert.equal(emPortugues("The system cannot find the path specified. (os error 3)"), "a pasta não está mais aí");
  assert.equal(emPortugues("QuotaExceededError"), "o limite de espaço deste computador acabou");
});

test("o que não conhecemos vai inteiro, em vez de virar um 'erro' qualquer", () => {
  assert.equal(emPortugues("O bot parou por você"), "O bot parou por você");
  assert.equal(emPortugues("algo muito específico do sistema (os error 99)"), "algo muito específico do sistema");
});

test("a frase entra no meio do recado da tela", () => {
  assert.equal(`Não consegui salvar a anotação: ${emPortugues("No space left on device (os error 28)")}.`, "Não consegui salvar a anotação: não há espaço no disco.");
});
