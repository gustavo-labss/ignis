// Prova da revisão do CTO: uma imagem que ficou pendente no envio não derruba o resto e o usuário fica
// sabendo. O aviso vai para o estado da sincronização, que é o que a barra de baixo e a tela Conta mostram.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comSincronia, ESTADO, JUNTOU } from "./appFalso.ts";

const PENDENTE = "Não consegui ler a imagem anexos-kanban/1-0-foto.png: Permission denied";
/** O Rust fala o inglês do sistema; o usuário lê a frase em português. */
const NA_TELA = "Não consegui ler a imagem anexos-kanban/1-0-foto.png: o sistema não deu permissão.";

test("imagem que ficou pendente no envio vira aviso, com o texto já na conta", async () => {
  const { sincronia: s, fim } = await comSincronia((comando) => {
    if (comando === "conta_estado") return ESTADO;
    if (comando === "sync_juntar") return JUNTOU;
    // O envio deu certo para os textos e devolve o que ficou pendente.
    if (comando === "sync_enviar") return [PENDENTE];
    return null;
  });
  try {
    await s.lerConta();
    assert.equal(await s.sincronizar(), true, "o texto foi: a sincronização deu certo");
    assert.deepEqual(s.sincronia().avisos, [NA_TELA]);
    assert.equal(s.sincronia().fase, "em-dia");
  } finally {
    await fim();
  }
});
