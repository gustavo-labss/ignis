// O que o vigia decide, com relógio de mentira: nada aqui roda bot nem gasta plano.
import assert from "node:assert/strict";
import { test } from "node:test";
import { pendencias } from "../src/vigia/pendencias.ts";
import { ANTIGA, PADRAO, conferir, falhou, type Sinal, type Tarefa } from "../src/vigia/regras.ts";

const MIN = 60_000;
const tarefa = (id: string, extra: Partial<Tarefa> = {}): Tarefa => ({ id, raiz: id, bot: id, texto: id, estado: "trabalhando", mudou: 0, retomadas: 0, gasto: 0, ...extra });
const parado = (min: number, extra: Partial<Sinal> = {}): Sinal => ({ semAvanco: min * MIN, ...extra });

test("travado aos 10 minutos é parado e retomado; antes disso, não", () => {
  assert.deepEqual(conferir([tarefa("a")], { a: parado(9) }, MIN).acoes, []);
  const r = conferir([tarefa("a")], { a: parado(10) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "retomar", tarefa: "a", parar: true }]);
  assert.deepEqual([r.tarefas[0].estado, r.tarefas[0].retomadas], ["trabalhando", 1]);
});

test("comando longo trabalhando não alarma aos 10 minutos e vira uma só pergunta aos 30", () => {
  assert.deepEqual(conferir([tarefa("a")], { a: parado(0, { comando: 10 * MIN }) }, MIN).acoes, []);
  const r = conferir([tarefa("a")], { a: parado(0, { comando: 30 * MIN }) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "comando" }]);
  assert.deepEqual(conferir(r.tarefas, { a: parado(0, { comando: 31 * MIN }) }, 2 * MIN).acoes, []);
});

test("sem saber se avançou, pergunta e não para nada", () => {
  assert.deepEqual(conferir([tarefa("a")], { a: { semAvanco: null } }, MIN).acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "sem-sinal" }]);
});

test("quem espera a equipe, o usuário ou a vez não é travado: só o membro volta", () => {
  const chefe = tarefa("chefe", { estado: "equipe" });
  const outras = [tarefa("v", { estado: "voce" }), tarefa("f", { estado: "fila" })];
  const r = conferir([chefe, tarefa("membro", { raiz: "chefe", origem: "chefe" }), ...outras], { chefe: parado(60), membro: parado(11), v: parado(60), f: parado(60) }, MIN);
  assert.deepEqual(r.acoes, [{ tipo: "retomar", tarefa: "membro", parar: true }]);
});

test("o que o usuário parou não volta, nem o que saiu dela", () => {
  const pai = tarefa("pai", { estado: "interrompida", parada: true });
  const filha = tarefa("filha", { estado: "interrompida", origem: "pai", raiz: "pai" });
  assert.deepEqual(conferir([pai, filha], {}, MIN).acoes, []);
});

test("no máximo três retomadas ao mesmo tempo, e nenhuma com o Parar tudo", () => {
  const cinco = ["a", "b", "c", "d", "e"].map((id) => tarefa(id, { estado: "interrompida" }));
  assert.equal(conferir(cinco, {}, MIN).acoes.length, 3);
  assert.equal(conferir(cinco, {}, MIN, PADRAO, true).acoes.length, 0);
});

test("interrompida há mais de 24 horas só volta com o usuário confirmando", () => {
  const velha = tarefa("a", { estado: "interrompida" });
  assert.deepEqual(conferir([velha], {}, ANTIGA).acoes, [{ tipo: "perguntar", tarefa: "a", motivo: "antiga" }]);
  assert.equal(conferir([{ ...velha, confirmada: true }], {}, ANTIGA).acoes[0].tipo, "retomar");
});

test("na terceira falha igual só aquela é abandonada; desligado, vai até o teto", () => {
  let t = tarefa("a");
  for (let i = 1; i <= 3; i++) t = falhou(t, `erro ${i}`, i, true);
  assert.equal(t.estado, "desistida", "o número no texto não faz o erro ser outro");
  const r = conferir([t, tarefa("b", { estado: "erro" })], {}, MIN);
  assert.deepEqual(r.acoes.map((a) => [a.tipo, a.tarefa]), [["perguntar", "a"], ["retomar", "b"]]);
  let s = tarefa("c", { retomadas: 3 });
  for (let i = 1; i <= 4; i++) s = falhou(s, "erro", i, false);
  assert.deepEqual(conferir([s], {}, MIN, { ...PADRAO, desistir: false }).acoes, [{ tipo: "perguntar", tarefa: "c", motivo: "teto" }]);
});

test("os tetos somam a equipe toda do mesmo pedido", () => {
  const caro = tarefa("a", { estado: "concluida", gasto: 10 });
  const membro = tarefa("b", { raiz: "a", origem: "a", estado: "erro" });
  assert.deepEqual(conferir([caro, membro], {}, MIN).acoes, [{ tipo: "perguntar", tarefa: "b", motivo: "teto" }]);
});

test("sem internet não conta falha e volta sozinha; no limite do plano, para e espera você", () => {
  const rede = falhou(tarefa("a"), "getaddrinfo ENOTFOUND api.anthropic.com", MIN, true);
  assert.deepEqual([rede.estado, rede.falhas, rede.retomadas], ["interrompida", undefined, 0]);
  assert.deepEqual(conferir([rede], {}, 2 * MIN).acoes, [{ tipo: "retomar", tarefa: "a", parar: false }]);
  const plano = falhou(tarefa("a"), "API Error: 429 You have hit your usage limit", MIN, true);
  assert.deepEqual([plano.estado, plano.falhas, plano.retomadas], ["voce", undefined, 0]);
  assert.deepEqual(conferir([plano], {}, 2 * MIN).acoes, [], "não insiste em laço nem troca de conta sozinho");
});

test("pendência é o que parou e precisa de alguém, não o que só espera a vez", () => {
  const item = (id: string, extra = {}) => ({ id, texto: id, em: 1, ...extra });
  const bot = (id: string, estado: object, inativo = false) => ({ id, nome: id, inativo, estado });
  const lista = pendencias([
    bot("anda", { fila: [item("a")] }),
    bot("parou", { pausada: "parado", fila: [item("b")] }),
    bot("retido", { fila: [item("c", { retida: true })] }),
    bot("fora", { fila: [item("d")] }, true),
  ]);
  assert.deepEqual(lista.map((p) => [p.item.id, p.motivo, p.podeRetomar]), [["b", "Parada por você", true], ["c", "Recado retido pelo limite", true], ["d", "Agente inativo neste computador", false]]);
});

test("desligado ou sem tarefas, não faz nada", () => {
  assert.deepEqual(conferir([tarefa("a", { estado: "erro" })], {}, MIN, { ...PADRAO, ligado: false }).acoes, []);
  assert.deepEqual(conferir([], {}, MIN).acoes, []);
});
