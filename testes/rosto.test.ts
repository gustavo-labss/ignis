import { test } from "node:test";
import assert from "node:assert/strict";
import { CORES, FELIZ_MS, FORMAS, TIPOS, corDe, estadoDoBot, estadoNoTerminal, fezPergunta, formaDe, formaDoTipo, rostoAtual, rostoDoBot, rostoDoTerminal, tipoDaForma } from "../src/rosto.ts";

test("toda forma salva vira um dos três tipos, sempre o mesmo, e os três aparecem", () => {
  const tipos = FORMAS.map(tipoDaForma);
  assert.deepEqual(tipos, FORMAS.map(tipoDaForma));
  assert.deepEqual([...new Set(tipos)].sort(), [...TIPOS].sort());
});

test("escolher um tipo grava uma forma que volta a ser aquele tipo", () => {
  for (const tipo of TIPOS) assert.equal(tipoDaForma(formaDoTipo(tipo)), tipo);
});

test("o bot mantém a forma e a cor que já tinha", () => {
  assert.deepEqual(rostoDoBot({ forma: "lua", cor: 4 }), { tipo: "animada", cor: 4 });
  assert.equal(formaDe("CTO"), formaDe("CTO"));
  assert.equal(corDe("CTO"), corDe("CTO"));
});

test("o tipo do terminal diz o que roda nele, e a cor sai do identificador", () => {
  assert.equal(rostoDoTerminal("t1", "claude").tipo, "calma");
  assert.equal(rostoDoTerminal("t1", "shell").tipo, "curiosa");
  assert.equal(rostoDoTerminal("t1", "comando").tipo, "animada");
  assert.deepEqual(rostoDoTerminal("t1", "claude"), rostoDoTerminal("t1", "claude"));
  const cores = new Set(Array.from({ length: 60 }, (_, i) => rostoDoTerminal(`tmabc${i}x9`, "claude").cor));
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

test("o terminal de um bot acompanha a troca de rosto; sem o bot, fica o de quando abriu", () => {
  const rosto = rostoDoBot({ forma: "lua", cor: 4 });
  const bot = { id: "b0", config: { forma: "nuvem", cor: 1 } };
  assert.deepEqual(rostoAtual({ rosto, bot: { id: "b0" } }, [bot]), rostoDoBot(bot.config));
  assert.equal(rostoAtual({ rosto, bot: { id: "b0" } }, null), rosto);
  assert.equal(rostoAtual({ rosto }, [bot]), rosto);
});
