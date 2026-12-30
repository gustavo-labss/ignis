import assert from "node:assert/strict";
import { test } from "node:test";
import { avisoDaBarra, emFalta, frasesDaSaida, nomeDoTipo, nuvemDaBarra, oQueParaAgora, salvasAqui, situacaoDaConta, tituloDeQuemTrabalha, verbo } from "../src/textosDoEnvio.ts";

const fora = (n: number) => Array.from({ length: n }, (_, i) => ({ tipo: "anotacao", nome: `Nota ${i}`, motivo: "grande" }) as never);
const barra = (p: Partial<Parameters<typeof avisoDaBarra>[0]>) =>
  avisoDaBarra({ temConta: true, pergunta: false, fase: "em-dia", mensagem: "", faltaEnviar: false, fora: [], avisos: 0, ...p });
const conta = (p: Partial<Parameters<typeof situacaoDaConta>[0]>) => situacaoDaConta({ pergunta: false, fase: "em-dia", mensagem: "", quando: "agora", fora: 0, ...p });

test("a pergunta de saída diz o que cada botão faz", () => {
  const muitos = frasesDaSaida(3);
  assert.equal(muitos[0], "Eles não estão mais na sua conta.");
  assert.equal(muitos[1], "Manter e reenviar: continuam neste computador e voltam para a conta.");
  assert.equal(muitos[2], "Tirar daqui: somem do IGNIS deste computador. Fica uma cópia guardada no computador, mas ainda não há tela para trazê-los de volta.");
  assert.equal(muitos[3], "Se não foi você que apagou no outro computador, mantenha.");
});

test("com um item só, a pergunta fica no singular", () => {
  const um = frasesDaSaida(1);
  assert.equal(um[0], "Ele não está mais na sua conta.");
  assert.equal(um[1], "Manter e reenviar: continua neste computador e volta para a conta.");
  assert.ok(um[2].startsWith("Tirar daqui: some do IGNIS"));
  assert.ok(um[2].endsWith("para trazê-lo de volta."));
});

test("um tipo de projeto é uma lista, não um projeto", () => {
  assert.equal(nomeDoTipo("tipos", 1), "lista de tipos de projeto");
  assert.equal(nomeDoTipo("tipos", 2), "listas de tipos de projeto");
  assert.equal(nomeDoTipo("anotacao", 1), "anotação");
  assert.equal(nomeDoTipo("coisa-nova", 2), "itens");
});

test("quem está trabalhando aparece pelo nome certo", () => {
  assert.equal(tituloDeQuemTrabalha(["quadro"]), "Há uma automação trabalhando");
  assert.equal(tituloDeQuemTrabalha(["quadro", "quadro"]), "Há automações trabalhando");
  assert.equal(tituloDeQuemTrabalha(["bot"]), "Há um bot trabalhando");
  assert.equal(tituloDeQuemTrabalha(["bot", "bot"]), "Há bots trabalhando");
  assert.equal(tituloDeQuemTrabalha(["quadro", "bot"]), "Há bots trabalhando");
});

test("o aviso de quem para diz o que o botão faz", () => {
  assert.equal(oQueParaAgora(1, "fechar"), "Se fechar, ele para e fica registrado como interrompido.");
  assert.equal(oQueParaAgora(2, "fechar"), "Se fechar, eles param e ficam registrados como interrompidos.");
  assert.equal(oQueParaAgora(1, "atualizar"), "Se atualizar, ele para e fica registrado como interrompido.");
  assert.equal(verbo("atualizar"), "Atualizar");
  assert.equal(verbo("fechar"), "Fechar");
});

test("a barra de baixo mostra o problema enquanto ele existir", () => {
  assert.equal(barra({ temConta: false, pergunta: true }), null);
  assert.equal(barra({ pergunta: true }), "Falta responder");
  assert.equal(barra({ fase: "erro", mensagem: "Sem internet." }), "Falta enviar: Sem internet.");
  assert.equal(barra({ fase: "sincronizando", faltaEnviar: true }), "Enviando o que ficou da última vez…");
  assert.equal(barra({ fase: "sincronizando" }), null);
  assert.equal(barra({ fora: fora(1) }), '"Nota 0" não foi para a conta.');
  assert.equal(barra({ fora: fora(2) }), "2 itens não foram para a conta.");
  assert.equal(barra({}), null);
  // A pergunta vem antes do que não viajou: ela trava o envio.
  assert.equal(barra({ pergunta: true, fora: fora(2) }), "Falta responder");
});

test("a conta não diz 'tudo' com itens de fora logo abaixo", () => {
  assert.equal(conta({}), "Tudo sincronizado agora.");
  assert.equal(conta({ fora: 1 }), "Sincronizado agora, menos 1 item.");
  assert.equal(conta({ fora: 2 }), "Sincronizado agora, menos 2 itens.");
  assert.equal(conta({ quando: null, fora: 2 }), "Ainda não sincronizou.");
  assert.equal(conta({ pergunta: true }), "Falta responder antes de enviar.");
  assert.equal(conta({ fase: "sincronizando" }), "Sincronizando…");
  assert.equal(conta({ fase: "erro", mensagem: "Sem internet." }), "Sem internet. Suas mudanças estão salvas neste computador.");
  assert.equal(emFalta(fora(1)), '"Nota 0" não foi para a conta.');
});

test("os avisos da sincronização ficam à vista na barra, e não no status que some", () => {
  assert.equal(barra({ avisos: 1 }), "1 aviso da conta");
  assert.equal(barra({ avisos: 3 }), "3 avisos da conta");
  // Com conta nenhuma não há o que avisar.
  assert.equal(barra({ temConta: false, avisos: 3 }), null);
  // A nuvem pede atenção junto com o aviso, mas não vira cara de erro.
  const comAviso = nuvemDaBarra({ temConta: true, pergunta: false, fase: "em-dia", avisos: 2 });
  assert.equal(comAviso.icone, "nuvem");
  assert.equal(comAviso.estado, "pendente");
  // E a Conta diz quantos são, em vez de "tudo sincronizado".
  assert.equal(conta({ avisos: 1 }), "Sincronizado agora, com 1 aviso.");
  assert.equal(conta({ avisos: 2 }), "Sincronizado agora, com 2 avisos.");
});

test("na barra cabe o começo do motivo; o resto fica na Conta", () => {
  const longo = "A nuvem recusou a imagem anexos-kanban/1-0-print.png. Ela continua neste computador e vai de novo na próxima sincronização.";
  assert.equal(barra({ fase: "erro", mensagem: longo }), "Falta enviar: A nuvem recusou a imagem anexos-kanban/1-0-print.png.");
  // Sem ponto nenhum, vai o texto inteiro: é melhor do que cortar no meio de uma palavra.
  assert.equal(barra({ fase: "erro", mensagem: "Sem internet" }), "Falta enviar: Sem internet");
});

test("a pergunta aberta pede atenção, sem deixar a nuvem com cara de erro", () => {
  // Tela 4 do CTO: enquanto falta responder, a nuvem fica inteira; quem explica é o aviso ao lado.
  const falta = nuvemDaBarra({ temConta: true, pergunta: true, fase: "em-dia" });
  assert.equal(falta.icone, "nuvem");
  assert.notEqual(falta.estado, "erro");
  assert.equal(barra({ pergunta: true }), "Falta responder");
  // Erro de verdade e falta de conta continuam com a nuvem cortada.
  assert.equal(nuvemDaBarra({ temConta: true, pergunta: false, fase: "erro" }).icone, "nuvem-fora");
  assert.deepEqual(nuvemDaBarra({ temConta: false, pergunta: false, fase: "em-dia" }), { estado: "sem-conta", icone: "nuvem-fora" });
  assert.deepEqual(nuvemDaBarra({ temConta: true, pergunta: false, fase: "sincronizando" }), { estado: "sincronizando", icone: "nuvem" });
});

test('"Suas mudanças estão salvas neste computador" só aparece quando é verdade', () => {
  // Trava Q1 do QA: com texto que o disco recusou, a frase de sempre seria mentira.
  assert.equal(salvasAqui(0), "Suas mudanças estão salvas neste computador.");
  assert.equal(salvasAqui(1), "1 texto seu ainda não foi salvo neste computador.");
  assert.equal(salvasAqui(2), "2 textos seus ainda não foram salvos neste computador.");
  // A Conta diz o mesmo quando o envio falha.
  assert.equal(conta({ fase: "erro", mensagem: "Sem internet." }), "Sem internet. Suas mudanças estão salvas neste computador.");
  assert.equal(conta({ fase: "erro", mensagem: "Sem internet.", naoSalvos: 1 }), "Sem internet. 1 texto seu ainda não foi salvo neste computador.");
});
