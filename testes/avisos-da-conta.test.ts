// Os avisos da sincronização: eles somam sem repetir, ficam até o "Entendi" da Conta e chegam em português.
// O Rust é de mentira: nada toca no disco, na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO, JUNTOU } from "./appFalso.ts";

const IMAGEM = "não consegui ler a imagem anexos-kanban/1-0-print.png: Permission denied (os error 13)";
const EM_PORTUGUES = "Não consegui ler a imagem anexos-kanban/1-0-print.png: o sistema não deu permissão.";
const DISCO = "não consegui gravar o índice das imagens: No space left on device (os error 28)";
const DISCO_EM_PORTUGUES = "Não consegui gravar o índice das imagens: não há espaço no disco.";

/** Sobe a sincronização com uma fila de respostas para `sync_enviar`, uma por sincronização. */
async function comEnvios(fila: string[][]) {
  const { carregar, fim } = await comApp((c) => {
    if (c === "conta_estado") return ESTADO;
    // Uma resposta nova a cada junção: a de verdade vem do Rust, e ninguém escreve na anterior.
    if (c === "sync_juntar") return { ...JUNTOU, avisos: [] };
    if (c === "sync_enviar") return fila.shift() ?? [];
    return null;
  });
  const sincronia = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
  await sincronia.lerConta();
  return { sincronia, fim };
}

test("o aviso da conta fica à vista até o 'Entendi', sem repetir e sem se perder", async () => {
  const { sincronia, fim } = await comEnvios([[IMAGEM], [], [IMAGEM], [DISCO]]);
  try {
    await sincronia.sincronizar();
    assert.deepEqual(sincronia.sincronia().avisos, [EM_PORTUGUES], "o aviso do envio chegou em português");

    // A sincronização seguinte não traz aviso nenhum: o que o usuário ainda não leu continua na tela.
    await sincronia.sincronizar();
    assert.deepEqual(sincronia.sincronia().avisos, [EM_PORTUGUES], "o aviso sumiu na sincronização seguinte");

    // O mesmo problema de novo não vira um segundo item na lista.
    await sincronia.sincronizar();
    assert.deepEqual(sincronia.sincronia().avisos, [EM_PORTUGUES], "o mesmo aviso entrou duas vezes");

    // Um problema diferente soma ao que já estava lá.
    await sincronia.sincronizar();
    assert.deepEqual(sincronia.sincronia().avisos, [EM_PORTUGUES, DISCO_EM_PORTUGUES], "o aviso novo não somou ao antigo");
  } finally {
    await fim();
  }
});

test("depois do 'Entendi', o mesmo aviso não volta nesta sessão", async () => {
  const { sincronia, fim } = await comEnvios([[IMAGEM], [IMAGEM, DISCO]]);
  try {
    await sincronia.sincronizar();
    assert.deepEqual(sincronia.sincronia().avisos, [EM_PORTUGUES]);

    sincronia.limparAvisos();
    assert.deepEqual(sincronia.sincronia().avisos, [], "o 'Entendi' não limpou a lista");

    // O problema continua e a sincronização avisa de novo: o aviso já lido fica quieto, o novo aparece.
    await sincronia.sincronizar();
    assert.deepEqual(sincronia.sincronia().avisos, [DISCO_EM_PORTUGUES], "o aviso já lido voltou depois do 'Entendi'");
  } finally {
    await fim();
  }
});
