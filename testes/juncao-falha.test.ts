// A junção pode parar no meio (o outro computador gravou primeiro). Prova da revisão do CTO: quando isso
// acontece, a tela relê o disco antes de tentar de novo, para não gravar por cima o que já chegou aqui.
import assert from "node:assert/strict";
import { test } from "node:test";
import { comSincronia, ESTADO, JUNTOU } from "./appFalso.ts";

test("junção que para no meio faz a tela reler tudo antes da próxima tentativa", async () => {
  let juncoes = 0;
  const relidos: (string[] | "tudo")[] = [];
  const { sincronia: s, fim } = await comSincronia((comando) => {
    if (comando === "conta_estado") return ESTADO;
    if (comando === "sync_juntar") {
      // Na primeira passada parte dos arquivos já foi gravada aqui antes de parar.
      if (++juncoes === 1) throw "MUDOU";
      return { ...JUNTOU, mudou: ["notas/n.md"] };
    }
    return null;
  });
  try {
    await s.lerConta();
    const sair = s.participar({ reler: (arquivos) => void relidos.push(arquivos) });
    assert.equal(await s.sincronizar(), true);
    assert.equal(juncoes, 2, "tentou de novo depois do MUDOU");
    assert.deepEqual(relidos, ["tudo", ["notas/n.md"]], "releu tudo antes de tentar de novo");
    sair();
  } finally {
    await fim();
  }
});
