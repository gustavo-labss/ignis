// Trocar de conta no IGNIS: o que era da conta anterior não pode continuar na tela nem valer para a nova,
// e nada é sincronizado enquanto as pastas estão sendo trocadas. O Rust é de mentira: nada toca no disco,
// na nuvem nem na conta de verdade.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comApp, ESTADO } from "./appFalso.ts";

const dorme = (ms: number) => new Promise((r) => setTimeout(r, ms));
const PERGUNTA = { chave: "k1", total: 7, grupos: [{ tipo: "notas", nomes: ["1.md"] }] };
const FORA = [{ tipo: "notas", nome: "grande.md", motivo: "grande demais" }];

test("entrar em outra conta não deixa nada da anterior na tela nem na próxima junção", async () => {
  const juncoes: unknown[] = [];
  const { carregar, fim } = await comApp((c, args) => {
    if (c === "conta_estado") return ESTADO;
    if (c === "sync_juntar") {
      juncoes.push(args.resposta);
      // A conta de antes tinha itens a tirar e itens que não cabem nela: a pergunta fica de pé.
      return { mudou: [], enviar: false, prefs: {}, avisos: ["aviso da conta de antes"], tirar: PERGUNTA, fora: FORA };
    }
    if (c === "conta_usar") return { perguntar: false, prefs: null };
    return null;
  });
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    await s.lerConta();
    await s.sincronizar();
    await s.responderSaida(true);
    assert.deepEqual(juncoes, [null, { chave: "k1", manter: true }], "a resposta do usuário foi para a junção");
    assert.equal(s.sincronia().pergunta?.chave, "k1");

    await s.usarConta(null);
    const limpo = s.sincronia();
    assert.equal(limpo.pergunta, null, "a pergunta da conta anterior continua na tela");
    assert.deepEqual(limpo.fora, [], "os nomes do que não coube na conta anterior continuam na tela");
    assert.deepEqual(limpo.avisos, [], "os avisos da conta anterior continuam na tela");
    assert.equal(limpo.ultima, null);

    // E a resposta guardada não vale para a conta nova: a junção dela começa sem resposta nenhuma.
    while (juncoes.length < 3) await dorme(5);
    assert.equal(juncoes[2], null, "a resposta dada na conta anterior foi usada na nova");
  } finally {
    await fim();
  }
});

test("nada é sincronizado enquanto as pastas da conta estão sendo trocadas", async () => {
  const feitos: string[] = [];
  const { carregar, fim } = await comApp((c) => {
    feitos.push(c);
    if (c === "conta_estado") return ESTADO;
    // A troca mexe nas pastas e demora: é a janela em que uma sincronização gravaria na pasta errada.
    if (c === "conta_usar") return dorme(40).then(() => ({ perguntar: false, prefs: null }));
    return null;
  });
  try {
    const s = await carregar<typeof import("../src/sincronia")>("/src/sincronia.ts");
    await s.lerConta();

    const trocando = s.usarConta(null);
    await dorme(10);
    assert.equal(await s.sincronizar(), false, "a sincronização começou no meio da troca");
    assert.ok(!feitos.includes("sync_buscar"), `a troca foi interrompida por uma busca: ${feitos}`);

    await trocando;
    // Terminada a troca, quem sincroniza é a própria troca, já com a conta nova.
    while (!feitos.includes("sync_buscar")) await dorme(5);
  } finally {
    await fim();
  }
});
