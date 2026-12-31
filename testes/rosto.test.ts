import { test } from "node:test";
import assert from "node:assert/strict";
import { CORES, FELIZ_MS, FORMAS, corDe, estadoDoBot, estadoNoTerminal, fezPergunta, formaDe } from "../src/rosto.ts";

// `forma` e `cor` não mudam mais o desenho (o losango é igual para todos), mas continuam
// sendo gravados no arquivo do bot: quem sincroniza com uma versão anterior não pode perdê-los.
test("forma e cor do bot saem do nome e não mudam de uma chamada para a outra", () => {
  assert.ok(FORMAS.includes(formaDe("CTO")));
  assert.equal(formaDe("CTO"), formaDe("CTO"));
  assert.equal(corDe("CTO"), corDe("CTO"));
  assert.ok(corDe("CTO") >= 0 && corDe("CTO") < CORES);
  const cores = new Set(Array.from({ length: 60 }, (_, i) => corDe(`tmabc${i}x9`)));
  assert.equal(cores.size, CORES);
});

test("terminal aberto e parado espera; encerrado, dorme; os avisos continuam", () => {
  assert.equal(estadoNoTerminal("parado"), "esperando");
  assert.equal(estadoNoTerminal("parado", true), "dormindo");
  assert.equal(estadoNoTerminal("trabalhando"), "trabalhando");
  assert.equal(estadoNoTerminal("concluido"), "feliz");
  assert.equal(estadoNoTerminal("erro", true), "raiva");
});

test("o rosto do bot segue o que está acontecendo com ele", () => {
  const ultima = { em: 1000, ms: 500, ok: true, texto: "Feito." };
  const agora = 1500 + FELIZ_MS + 1;
  const e = (sinais: Parameters<typeof estadoDoBot>[0]) => estadoDoBot(sinais, agora);
  assert.equal(e({}), "esperando");
  assert.equal(e({ rodando: {} }), "trabalhando");
  assert.equal(e({ rodando: { esperando: "Dev" } }), "esperando");
  assert.equal(e({ pausada: "parado", ultima }), "dormindo");
  assert.equal(e({ inativo: true, rodando: {} }), "dormindo");
  assert.equal(e({ pausada: "erro", ultima }), "raiva");
  assert.equal(e({ ultima: { ...ultima, ok: false, texto: "Sem internet" } }), "raiva");
  assert.equal(e({ ultima: { ...ultima, ok: false, texto: "Parado por você" } }), "esperando");
  assert.equal(e({ ultima: { ...ultima, texto: "Fiz o resto.\n\n**Autoriza o commit?**" } }), "duvida");
  // a pergunta guardada no bot vale mesmo sem "?" no texto
  assert.equal(e({ ultima, pergunta: true }), "duvida");
  assert.equal(e({ pergunta: true, rodando: { esperando: "Dev" } }), "duvida");
  assert.equal(e({ pergunta: true, rodando: {} }), "trabalhando");
  assert.equal(e({ pergunta: true, pausada: "parado" }), "dormindo");
  // terminou bem: comemora enquanto não foi visto, ou por alguns segundos
  assert.equal(e({ ultima, novos: 1 }), "feliz");
  assert.equal(estadoDoBot({ ultima }, 1501), "feliz");
  assert.equal(e({ ultima }), "esperando");
});

test("só conta como pergunta a que fecha a resposta", () => {
  for (const t of ["Posso subir?", "1. Aprova?\n2. Manda as imagens?  \n", "(ou quer que eu pare?)"]) assert.equal(fezPergunta(t), true, t);
  for (const t of ["Perguntei por quê? Já resolvi.", "Pronto.", ""]) assert.equal(fezPergunta(t), false, t);
});
