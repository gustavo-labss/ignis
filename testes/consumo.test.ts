import test from "node:test";
import assert from "node:assert/strict";
import { custoDe, dataBr, diasDoPeriodo, distribuir, precoDe, somar, type Linha } from "../src/consumo/calculo.ts";

const linha = (modelo: string, extra: Partial<Linha> = {}): Linha => ({
  modelo, agente: "", habilidade: "", respostas: 1,
  entrada: 1_000_000, saida: 1_000_000, cache5m: 1_000_000, cache1h: 1_000_000, leitura: 1_000_000,
  ...extra,
});

test("custo separa entrada, saída, gravação e leitura de cache", () => {
  // Sonnet 5.6: 2 + 10 + 2,50 + 4 + 0,10.
  assert.equal(somar([linha("claude-sonnet-5-6")]).custo.toFixed(2), "18.60");
  assert.equal(custoDe(linha("claude-opus-5-5"), "leitura"), 0.2);
  // O nome com data usa o mesmo preço.
  assert.deepEqual(precoDe("claude-haiku-4-5-20251001"), precoDe("claude-haiku-4-5"));
});

test("modo rápido e pedido longo do Haiku custam mais", () => {
  assert.equal(custoDe(linha("claude-opus-5-5", { rapido: true }), "entrada"), 8);
  assert.equal(custoDe(linha("claude-haiku-5-5", { longo: true }), "entrada"), 0.5);
  assert.equal(custoDe(linha("claude-sonnet-5-6", { longo: true }), "entrada"), 2);
});

test("modelo sem preço mantém os tokens e não entra como zero calado", () => {
  const s = somar([linha("claude-novo"), linha("claude-sonnet-5-6")]);
  assert.equal(s.tokens, 10_000_000);
  assert.equal(s.semPreco, 5_000_000);
  assert.equal(custoDe(linha("claude-novo"), "saida"), null);
});

test("período conta os dias vazios e a distribuição ordena", () => {
  const dias = { "2026-12-28": [linha("claude-haiku-4-5")], "2026-12-30": [linha("claude-opus-5-5", { agente: "Explore" })] };
  const hoje = new Date(2026, 11, 30, 10);
  assert.equal(diasDoPeriodo(dias, "7", hoje).length, 7);
  assert.deepEqual(diasDoPeriodo(dias, "tudo", hoje), ["2026-12-28", "2026-12-29", "2026-12-30"]);
  assert.deepEqual(diasDoPeriodo({}, "tudo", hoje), ["2026-12-30"]);
  const todos = diasDoPeriodo(dias, "tudo", hoje);
  assert.deepEqual(distribuir(dias, todos, "agente").map((p) => p.nome), ["Explore", "Conversa principal"]);
  assert.deepEqual(distribuir(dias, todos, "dia").map((p) => dataBr(p.nome)), ["30/12/2026", "28/12/2026"]);
});
