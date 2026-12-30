// O aviso da junção conta o que já aconteceu no disco deste computador: o arquivo foi trocado e o de antes
// ficou em "excluidos". Ele não pode depender de o envio dar certo depois. O Rust é de mentira: nada toca
// no disco, na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comSincronia, ESTADO, JUNTOU } from "./appFalso.ts";

const QUEBRADO = 'Não consegui ler kanban.json neste computador. Guardei o arquivo em "excluidos" e trouxe a última versão boa da conta.';
const DA_CONTA = 'A conta trouxe kanban.json ilegível. Guardei o que veio em "excluidos" e mandei de volta a última versão boa deste computador.';

/** Uma junção que avisa na primeira vez e não acha mais nada depois — o arquivo já foi trocado. */
const juncao = (avisos: string[]) => {
  let n = 0;
  return () => ({ ...JUNTOU, avisos: n++ ? [] : avisos });
};

test("o aviso da junção aparece mesmo com o envio falhando, e uma vez só", async () => {
  const juntar = juncao([QUEBRADO]);
  let envios = 0;
  const { sincronia, fim } = await comSincronia((c) => {
    if (c === "conta_estado") return ESTADO;
    if (c === "sync_juntar") return juntar();
    if (c === "sync_enviar") {
      if (envios++ === 0) throw "SEM_REDE";
      return [];
    }
    return null;
  });
  try {
    await sincronia.lerConta();

    // Sem internet na hora de enviar: a junção já tinha trocado o arquivo aqui, e isso precisa ser dito.
    assert.equal(await sincronia.sincronizar(), false);
    assert.equal(sincronia.sincronia().fase, "erro");
    assert.deepEqual(sincronia.sincronia().avisos, [QUEBRADO], "o aviso da junção se perdeu com o envio");

    // A internet volta: a junção não acha mais nada, e o aviso de antes continua, sem virar dois.
    assert.equal(await sincronia.sincronizar(), true);
    assert.deepEqual(sincronia.sincronia().avisos, [QUEBRADO], "o aviso sumiu ou entrou duas vezes");
  } finally {
    await fim();
  }
});

test("o envio que recomeça com MUDOU não leva junto o aviso da junção", async () => {
  const juntar = juncao([QUEBRADO]);
  let envios = 0;
  const { sincronia, fim } = await comSincronia((c) => {
    if (c === "conta_estado") return ESTADO;
    if (c === "sync_juntar") return juntar();
    if (c === "sync_enviar") {
      // O outro computador gravou no meio: a sincronização inteira recomeça do começo.
      if (envios++ === 0) throw "MUDOU";
      return [];
    }
    return null;
  });
  try {
    await sincronia.lerConta();
    assert.equal(await sincronia.sincronizar(), true);
    assert.deepEqual(sincronia.sincronia().avisos, [QUEBRADO], "o aviso da primeira passada se perdeu no recomeço");
  } finally {
    await fim();
  }
});

test("a junção que para no meio diz o que já tinha feito", async () => {
  let juncoes = 0;
  const { sincronia, fim } = await comSincronia((c) => {
    if (c === "conta_estado") return ESTADO;
    if (c === "sync_juntar") {
      // Na primeira vez ela guarda o que a conta trouxe quebrado e para ao gravar o arquivo seguinte.
      if (juncoes++ === 0) throw "não há espaço no disco";
      return { ...JUNTOU, avisos: [] };
    }
    if (c === "sync_avisos") return juncoes === 1 ? [DA_CONTA] : [];
    if (c === "sync_enviar") return [];
    return null;
  });
  try {
    await sincronia.lerConta();
    assert.equal(await sincronia.sincronizar(), false);
    assert.deepEqual(sincronia.sincronia().avisos, [DA_CONTA], "a cópia do que a conta trouxe ficou sem aviso");

    // A próxima junção dá certo e não repete o aviso: a tela já o tem.
    assert.equal(await sincronia.sincronizar(), true);
    assert.deepEqual(sincronia.sincronia().avisos, [DA_CONTA], "o aviso sumiu ou entrou duas vezes");
  } finally {
    await fim();
  }
});
