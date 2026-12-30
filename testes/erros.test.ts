// Prova da revisão do QA: o que o sistema diz em inglês chega ao usuário em português.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comoFrase, comoMotivo, emPortugues } from "../src/erros.ts";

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

test("o começo do recado não some: só o trecho do sistema é traduzido", () => {
  // Como os avisos de imagem chegam do Rust: a frase diz de que arquivo se trata.
  assert.equal(
    emPortugues("Não consegui ler a imagem anexos-kanban/1-0-print.png: No such file or directory (os error 2)"),
    "Não consegui ler a imagem anexos-kanban/1-0-print.png: a pasta não está mais aí",
  );
  assert.equal(emPortugues("Não consegui guardar a imagem foto.png: No space left on device"), "Não consegui guardar a imagem foto.png: não há espaço no disco");
});

test("o motivo no meio do recado não termina com dois pontos finais", () => {
  // O erro já vinha com frase própria: o ponto é de quem escreve o recado, e não pode dobrar.
  assert.equal(
    `Não consegui salvar a anotação: ${comoMotivo("a pasta das anotações sumiu. The system cannot find the path specified. (os error 3)")}.`,
    "Não consegui salvar a anotação: a pasta das anotações sumiu. a pasta não está mais aí.",
  );
  assert.equal(`Não consegui salvar o kanban: ${comoMotivo("No space left on device (os error 28)")}.`, "Não consegui salvar o kanban: não há espaço no disco.");
});

test("o trecho do sistema vira frase inteira quando aparece sozinho", () => {
  assert.equal(comoFrase(emPortugues("No space left on device (os error 28)")), "Não há espaço no disco.");
  assert.equal(comoFrase("A nuvem recusou o acesso."), "A nuvem recusou o acesso.");
  assert.equal(comoFrase(""), "");
});
