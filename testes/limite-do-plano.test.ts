// A regra do limite do plano, a única de todo o app: teste de mesa com as mensagens reais.
// Uma asserção por mensagem, escrita por extenso, para quem vier depois saber de onde ela vem.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./ambiente.ts";
import { limiteDoPlano } from "../src/limiteDoPlano.ts";

test("reconhece as mensagens de limite do Claude Code", () => {
  // Como o Claude Code avisa, em inglês, que a assinatura chegou ao fim do período.
  assert.equal(limiteDoPlano("Claude AI usage limit reached|1767000000"), true);
  assert.equal(limiteDoPlano("You've hit your session limit"), true);
  assert.equal(limiteDoPlano("You've hit your usage limit"), true);
  assert.equal(limiteDoPlano("5-hour limit reached"), true);
  assert.equal(limiteDoPlano("Weekly limit reached"), true);
  assert.equal(limiteDoPlano("usage limit reached"), true);
  assert.equal(limiteDoPlano("rate limit"), true);
  assert.equal(limiteDoPlano("quota exceeded"), true);
  assert.equal(limiteDoPlano("You have reached your 5-hour limit. Resets at 14:00"), true);
  assert.equal(limiteDoPlano("Rate limit exceeded"), true);
  assert.equal(limiteDoPlano("Your weekly limit will reset on Monday"), true);
  assert.equal(limiteDoPlano("Quota exhausted for this organization"), true);
  // O que o próprio IGNIS mostra, em português, quando resume a parada.
  assert.equal(limiteDoPlano("limite de uso"), true);
  assert.equal(limiteDoPlano("limite do plano"), true);
  assert.equal(limiteDoPlano("Limite de uso do plano atingido"), true);
});

test("não confunde erro comum com limite do plano", () => {
  // Erros do dia a dia: trocar de conta não resolveria nenhum deles.
  assert.equal(limiteDoPlano("Error: ENOENT: no such file or directory"), false);
  assert.equal(limiteDoPlano("TypeError: Cannot read properties of undefined"), false);
  assert.equal(limiteDoPlano("fatal: not a git repository"), false);
  assert.equal(limiteDoPlano("request timed out"), false);
  assert.equal(limiteDoPlano("permission denied"), false);
  assert.equal(limiteDoPlano("API Error: 500"), false);
  assert.equal(limiteDoPlano(""), false);
  assert.equal(limiteDoPlano("Parado por você"), false);
  assert.equal(limiteDoPlano("Passou de 2 horas e foi interrompido"), false);
  assert.equal(limiteDoPlano("O Claude Code não respondeu"), false);
  assert.equal(limiteDoPlano("Erro de conexão: timeout"), false);
});
