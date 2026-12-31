// A regra do limite do plano, a única de todo o app: teste de mesa com as mensagens reais.
// Uma asserção por mensagem, escrita por extenso, para quem vier depois saber de onde ela vem.
import assert from "node:assert/strict";
import { test } from "node:test";
import "./ambiente.ts";
import { limiteDoPlano, semSaldo, textoDoLimite, voltaDoLimite } from "../src/limiteDoPlano.ts";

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
  // Faltavam (segunda revisão do CTO): o saldo da conta e a cota de um modelo.
  assert.equal(limiteDoPlano("Credit balance is too low"), true);
  assert.equal(limiteDoPlano("API Error: 400 Your credit balance is too low to access the Anthropic API"), true);
  assert.equal(limiteDoPlano("Fable limit reached"), true);
  assert.equal(limiteDoPlano("Opus limit reached · resets 5pm"), true);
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
  // Pegava à toa (segunda revisão do CTO).
  assert.equal(limiteDoPlano("Google Drive: quota exceeded"), false);
  assert.equal(limiteDoPlano("You have reached your rate limit for GitHub API"), false);
  // O modo rápido acabou: a conversa segue devagar, na mesma conta.
  assert.equal(limiteDoPlano("You've hit your fast limit"), false);
  // Cota de disco com o código do sistema junto (segunda revisão do QA).
  assert.equal(limiteDoPlano("npm ERR! code EDQUOT: quota exceeded"), false);
  assert.equal(limiteDoPlano("ENOSPC: Quota exceeded"), false);
  assert.equal(limiteDoPlano("Error: ENOSPC: no space left on device, write"), false);
});

// Hora da mensagem nos testes abaixo: 4 de janeiro de 2026, 10:00 no relógio do computador.
const DEZ_DA_MANHA = new Date(2026, 0, 4, 10, 0, 0).getTime();

/** Um fuso que com certeza não é o deste computador. */
function fusoDeFora(): string {
  const daqui = Intl.DateTimeFormat().resolvedOptions().timeZone;
  return daqui === "America/New_York" ? "Europe/Paris" : "America/New_York";
}

test("acha a hora de voltar em cada forma conhecida da mensagem", () => {
  // Época: um instante, sem depender de fuso nenhum.
  assert.equal(voltaDoLimite("Claude AI usage limit reached|1767000000", DEZ_DA_MANHA), 1_767_000_000_000);
  // Hora do dia, nas duas escritas.
  assert.equal(voltaDoLimite("resets 5pm", DEZ_DA_MANHA), new Date(2026, 0, 4, 17, 0, 0).getTime());
  assert.equal(voltaDoLimite("Resets at 14:00", DEZ_DA_MANHA), new Date(2026, 0, 4, 14, 0, 0).getTime());
  assert.equal(voltaDoLimite("resets at 12am", DEZ_DA_MANHA), new Date(2026, 0, 5, 0, 0, 0).getTime());
  // Hora já passada hoje: é a de amanhã.
  assert.equal(
    voltaDoLimite("resets 5pm", new Date(2026, 0, 4, 18, 0, 0).getTime()),
    new Date(2026, 0, 5, 17, 0, 0).getTime(),
  );
  // Sem hora nenhuma.
  assert.equal(voltaDoLimite("You've hit your usage limit", DEZ_DA_MANHA), null);
  // Com data no meio não adivinha: o dia pode não ser o de hoje nem o de amanhã.
  assert.equal(voltaDoLimite("resets Oct 6 at 1pm", DEZ_DA_MANHA), null);
  // Hora solta, sem minuto e sem am/pm: não dá para saber se é 5 da manhã ou da tarde.
  assert.equal(voltaDoLimite("resets 5", DEZ_DA_MANHA), null);
});

test("hora em outro fuso não vira hora errada na tela", () => {
  // O Claude Code manda a hora no fuso da conta. Dizer "volta às 17:00" para quem está em outro
  // fuso seria mentira, então a hora não é dita.
  assert.equal(voltaDoLimite(`resets 5pm (${fusoDeFora()})`, DEZ_DA_MANHA), null);
  // Num computador em UTC (como o do GitHub), UTC é o fuso daqui: a abreviação de fora é outra.
  const daqui = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const abreviacaoDeFora = daqui.toUpperCase() === "UTC" ? "JST" : "UTC";
  assert.equal(voltaDoLimite(`resets at 2pm ${abreviacaoDeFora}`, DEZ_DA_MANHA), null);
  // O fuso daqui, dito na mensagem, não atrapalha.
  assert.equal(voltaDoLimite(`resets 5pm (${daqui})`, DEZ_DA_MANHA), new Date(2026, 0, 4, 17, 0, 0).getTime());
  // A época continua valendo: ela já é o instante, em qualquer fuso.
  assert.equal(
    voltaDoLimite("Claude AI usage limit reached|1767000000 (America/New_York)", DEZ_DA_MANHA),
    1_767_000_000_000,
  );
});

test("fuso com mais de duas partes é lido inteiro", () => {
  // Há fuso com três partes ("America/North_Dakota/Center", "America/Argentina/Buenos_Aires").
  // Lido pela metade, ele não era reconhecido como fuso nenhum, e a hora de lá aparecia na tela
  // como se fosse a daqui.
  const daqui = Intl.DateTimeFormat().resolvedOptions().timeZone;
  const fora = daqui === "America/North_Dakota/Center" ? "America/Indiana/Vincennes" : "America/North_Dakota/Center";
  assert.equal(voltaDoLimite(`resets 5pm (${fora})`, DEZ_DA_MANHA), null);

  // E, para quem está nele, a hora continua sendo dita.
  const antes = process.env.TZ;
  process.env.TZ = "America/North_Dakota/Center";
  try {
    assert.equal(Intl.DateTimeFormat().resolvedOptions().timeZone, "America/North_Dakota/Center");
    const dez = new Date(2026, 0, 4, 10, 0, 0).getTime();
    assert.equal(
      voltaDoLimite("resets 5pm (America/North_Dakota/Center)", dez),
      new Date(2026, 0, 4, 17, 0, 0).getTime(),
    );
  } finally {
    if (antes === undefined) delete process.env.TZ;
    else process.env.TZ = antes;
  }
});

test("o recado do limite sai em português nos três lugares", () => {
  const agora = DEZ_DA_MANHA;
  const hoje = textoDoLimite("Claude usage limit reached. Your limit resets at 14:00.", agora, agora);
  assert.equal(hoje.conversa, "O limite do plano do Claude acabou. Volta às 14:00.");
  assert.equal(hoje.lista, "Limite do plano · volta às 14:00");
  assert.equal(hoje.barra, "parou no limite do plano. Volta às 14:00.");

  // Depois da meia-noite: o dia entra no recado.
  const amanha = textoDoLimite("resets 5am", new Date(2026, 0, 4, 18, 0, 0).getTime(), agora);
  assert.equal(amanha.conversa, "O limite do plano do Claude acabou. Volta amanhã às 05:00.");
  assert.equal(amanha.lista, "Limite do plano · volta amanhã às 05:00");

  // Conversa antiga: a hora de voltar já passou, e dizer "volta às 05:00" mandaria esperar à toa.
  const velha = textoDoLimite("resets 5am", new Date(2025, 11, 29, 1, 0, 0).getTime(), agora);
  assert.equal(velha.conversa, "O limite do plano do Claude acabou. A hora de voltar (29/12, 05:00) já passou.");
  assert.equal(velha.lista, "Limite do plano atingido");
  assert.equal(velha.barra, "parou no limite do plano.");

  // Sem hora na mensagem: manda olhar o painel de uso.
  const semHora = textoDoLimite("You've hit your usage limit", agora, agora);
  assert.equal(semHora.conversa, "O limite do plano do Claude acabou. Veja no painel de uso quando volta.");
  assert.equal(semHora.lista, "Limite do plano atingido");
  assert.equal(semHora.barra, "parou no limite do plano.");
});

test("saldo acabado não é o limite do período e nunca tem hora de voltar", () => {
  assert.equal(semSaldo("Credit balance is too low"), true);
  assert.equal(semSaldo("You are out of credits"), true);
  // "crédito de uso" é o saldo comprado à parte, não a cota do período: recarregar resolve, esperar não.
  assert.equal(semSaldo("You're out of usage credits"), true);
  assert.equal(limiteDoPlano("You're out of usage credits"), true);
  assert.equal(
    textoDoLimite("You're out of usage credits · resets 1am", DEZ_DA_MANHA, DEZ_DA_MANHA).conversa,
    "O saldo desta conta do Claude acabou.",
  );
  assert.equal(semSaldo("You've hit your usage limit"), false);
  // "out of extra usage" sem crédito nenhum continua sendo a cota do período.
  assert.equal(semSaldo("You're out of extra usage · resets 1am"), false);
  // Recarregar não tem hora marcada: nenhuma das três frases promete volta.
  const saldo = textoDoLimite("Credit balance is too low · resets 5pm", DEZ_DA_MANHA, DEZ_DA_MANHA);
  assert.equal(saldo.conversa, "O saldo desta conta do Claude acabou.");
  assert.equal(saldo.lista, "Saldo da conta acabou");
  assert.equal(saldo.barra, "parou: o saldo desta conta do Claude acabou.");
  assert.equal(voltaDoLimite("Credit balance is too low · resets 5pm", DEZ_DA_MANHA), null);
});
