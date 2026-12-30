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
  assert.equal(limiteDoPlano("quota exceeded"), true);
  assert.equal(limiteDoPlano("You have reached your 5-hour limit. Resets at 14:00"), true);
  assert.equal(limiteDoPlano("Your weekly limit will reset on Monday"), true);
  assert.equal(limiteDoPlano("Quota exhausted for this organization"), true);
  // Mensagens que faltavam (revisão do CTO e do QA).
  assert.equal(limiteDoPlano("You're out of extra usage"), true);
  assert.equal(limiteDoPlano("You're out of extra usage · resets 1am"), true);
  assert.equal(limiteDoPlano("You've hit your channel's monthly spend limit"), true);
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

test("aperto passageiro e limite de outro serviço não são o limite do plano", () => {
  // O servidor segurando a vez: passa sozinho, e a outra conta esbarraria no mesmo servidor.
  assert.equal(limiteDoPlano("Server is temporarily limiting requests (not your usage limit)"), false);
  assert.equal(limiteDoPlano("429 rate_limit_error"), false);
  assert.equal(limiteDoPlano("API Error: 429 {\"type\":\"rate_limit_error\"}"), false);
  assert.equal(limiteDoPlano("rate limit"), false);
  assert.equal(limiteDoPlano("Rate limit exceeded"), false);
  // O disco do computador, não a assinatura.
  assert.equal(limiteDoPlano("Disk quota exceeded"), false);
  assert.equal(limiteDoPlano("write error: disk quota exceeded"), false);
  // Limite de outro serviço: o do GitHub aparece na saída do `gh`.
  assert.equal(limiteDoPlano("API rate limit exceeded for user ID 1234"), false);
  assert.equal(limiteDoPlano("GitHub API rate limit exceeded"), false);
  // A conversa ficou grande demais: a outra conta tem o mesmo teto.
  assert.equal(limiteDoPlano("context limit reached"), false);
  assert.equal(limiteDoPlano("Prompt is too long: context window exceeded"), false);
});
