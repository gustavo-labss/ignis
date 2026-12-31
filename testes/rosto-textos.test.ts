// As peças do losango não têm rosto nem símbolo: quem não vê a figura só fica sabendo o estado
// pelo texto (`aria-label` e dica do mouse). Então todo estado precisa ter texto, e um texto só dele.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { TEXTO_DO_ESTADO, estadoNoTerminal, textoDoEstado, estadoDoBot, type EstadoDoLosango, type OndeEsta } from "../src/rosto.ts";

const ESTADOS = ["trabalhando", "duvida", "raiva", "feliz", "esperando", "dormindo"] as const;
const ONDES = ["bot", "equipe", "terminal"] as const;
// Se um estado novo entrar no tipo, esta linha para de compilar e o teste abaixo cobra o texto dele.
const TODOS: readonly EstadoDoLosango[] = ESTADOS;
const LUGARES: readonly OndeEsta[] = ONDES;

test("todo estado do losango tem texto, e nenhum está vazio", () => {
  assert.deepEqual([...Object.keys(TEXTO_DO_ESTADO)].sort(), [...ESTADOS].sort());
  for (const e of TODOS) {
    const texto = TEXTO_DO_ESTADO[e];
    assert.equal(typeof texto, "string", e);
    assert.ok(texto.trim().length > 0, `${e} ficou sem texto`);
  }
});

test("cada estado diz uma coisa diferente: é só pelo texto que dá para distingui-los", () => {
  assert.equal(new Set(TODOS.map((e) => TEXTO_DO_ESTADO[e])).size, TODOS.length);
});

test("o texto cabe numa dica: curto, começando em maiúscula e sem ponto final", () => {
  for (const e of TODOS)
    for (const onde of LUGARES) {
      const texto = textoDoEstado(e, onde);
      assert.ok(texto.length <= 30, `${e}/${onde} está comprido demais para a dica: ${texto}`);
      assert.equal(texto, texto.trim(), `${e}/${onde} tem espaço sobrando`);
      assert.equal(texto[0], texto[0].toUpperCase(), `${e}/${onde} não começa em maiúscula`);
      assert.ok(!texto.endsWith("."), `${e}/${onde} termina em ponto`);
    }
});

test("estar parado tem um nome em cada lugar; o resto não muda de nome", () => {
  assert.equal(textoDoEstado("esperando"), "Disponível");
  assert.equal(textoDoEstado("esperando", "bot"), "Disponível");
  assert.equal(textoDoEstado("esperando", "equipe"), "Aguardando a equipe");
  assert.equal(textoDoEstado("esperando", "terminal"), "Parado");
  // Só a dúvida pede resposta do usuário.
  assert.equal(textoDoEstado("duvida"), "Esperando sua resposta");
  for (const e of TODOS.filter((x) => x !== "esperando"))
    for (const onde of LUGARES) assert.equal(textoDoEstado(e, onde), TEXTO_DO_ESTADO[e], `${e} mudou de nome em ${onde}`);
});

test("o que cada terminal diz, do jeito do terminal", () => {
  const diz = (estado: Parameters<typeof estadoNoTerminal>[0], encerrado?: boolean) => textoDoEstado(estadoNoTerminal(estado, encerrado), "terminal");
  assert.equal(diz("parado"), "Parado");
  assert.equal(diz("parado", true), "Dormindo");
  assert.equal(diz("trabalhando"), "Trabalhando");
  assert.equal(diz("concluido"), "Terminou");
  assert.equal(diz("erro"), "Parou com erro");
  // Nenhum terminal pode sair dizendo o texto do bot.
  for (const estado of ["parado", "trabalhando", "concluido", "erro"] as const)
    for (const encerrado of [false, true]) assert.notEqual(diz(estado, encerrado), "Disponível");
});

test("bot rodando e esperando outro bot aguarda a equipe; sozinho, está trabalhando", () => {
  const ondeEstaOBot = (rodando?: { esperando?: string }) => textoDoEstado(estadoDoBot({ rodando }, 0), rodando?.esperando ? "equipe" : "bot");
  assert.equal(ondeEstaOBot({ esperando: "Dev" }), "Aguardando a equipe");
  assert.equal(ondeEstaOBot({}), "Trabalhando");
  assert.equal(ondeEstaOBot(), "Disponível");
});

test("nenhum losango do terminal fica com o texto padrão, que é o do bot", () => {
  const fonte = readFileSync(new URL("../src/Terminals.tsx", import.meta.url), "utf8");
  const usos = fonte.match(/<Losango[^>]*>/g) ?? [];
  assert.ok(usos.length > 0, "o arquivo dos terminais deixou de usar o losango");
  for (const uso of usos) assert.match(uso, /rotulo=(""|\{textoDoEstado\()/, `este losango não escolheu o texto: ${uso}`);
});
