import { test } from "node:test";
import assert from "node:assert/strict";
import { CORES, FORMAS, TIPOS, corDe, estadoNoTerminal, formaDe, formaDoTipo, rostoAtual, rostoDoBot, rostoDoTerminal, tipoDaForma } from "../src/rosto.ts";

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

test("terminal parado dorme; os avisos continuam", () => {
  assert.equal(estadoNoTerminal("parado"), "dormindo");
  for (const e of ["trabalhando", "concluido", "erro"] as const) assert.equal(estadoNoTerminal(e), e);
});

test("o terminal de um bot acompanha a troca de rosto; sem o bot, fica o de quando abriu", () => {
  const rosto = rostoDoBot({ forma: "lua", cor: 4 });
  const bot = { id: "b0", config: { forma: "nuvem", cor: 1 } };
  assert.deepEqual(rostoAtual({ rosto, bot: { id: "b0" } }, [bot]), rostoDoBot(bot.config));
  assert.equal(rostoAtual({ rosto, bot: { id: "b0" } }, null), rosto);
  assert.equal(rostoAtual({ rosto }, [bot]), rosto);
});
