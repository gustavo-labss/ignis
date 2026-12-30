// As automações prontas dos Quadros: o quadro com que nascem, o texto que entregam e por onde o fluxo segue.
import test from "node:test";
import assert from "node:assert/strict";
import { rodarFluxo, type Maos } from "../src/quadros/fluxo.ts";
import { formatarQuadro, lerQuadro, PRONTAS } from "../src/quadros/modelo.ts";
import { quadroPronto, textoChamado, textoPendente, textoResumo, type Leitura } from "../src/quadros/prontas.ts";

const vazia: Leitura = { repos: 2, pendentes: [], feitos: [], falhas: [] };
const parado: Leitura = { ...vazia, pendentes: [{ pasta: "C:/x/back", branch: "main", alterados: 1, semEnvio: 2, semServidor: false }] };
const rodar = async (qual: (typeof PRONTAS)[number], leitura: Leitura) => {
  const entregues: string[] = [];
  const maos: Maos = {
    perguntar: async () => assert.fail("uma pronta não usa bot"),
    entregar: async (_, __, texto) => void entregues.push(texto),
    pronta: async (b) => (b.qual === "pendente" ? textoPendente(leitura) : { texto: b.qual }),
  };
  const r = await rodarFluxo(quadroPronto(qual, "x"), maos, { aoMudar: () => {} });
  return { ...r, entregues };
};

test("as quatro nascem prontas para rodar e sobrevivem ao disco", async () => {
  for (const qual of PRONTAS) {
    const q = quadroPronto(qual, "x");
    assert.equal(formatarQuadro(lerQuadro(q.id, formatarQuadro(q))), formatarQuadro(q), qual);
    assert.equal(q.ligada, false);
    assert.equal((await rodar(qual, parado)).entregues.length, 1, qual);
  }
});

test("o aviso de git só chega quando há pendência ou não deu para saber", async () => {
  assert.equal((await rodar("pendente", vazia)).entregues.length, 0);
  assert.match((await rodar("pendente", parado)).entregues[0], /back \(main\): 1 arquivo sem commit, 2 commits sem push/);
  assert.equal(textoPendente({ ...vazia, repos: 0 }).campos.pendente, "sim");
  assert.equal(textoPendente({ ...vazia, falhas: ["x: sumiu"] }).campos.pendente, "sim");
  assert.doesNotMatch(textoPendente({ ...vazia, falhas: ["x: sumiu"] }).texto, /Nada sem commit/);
});

test("o resumo e o lembrete usam o que há no Kanban", () => {
  const cartoes = [
    { title: "Fazendo isto", column: "doing", archived: false },
    { title: "Guardado", column: "doing", archived: true },
  ];
  const resumo = textoResumo({ dia: "hoje", cartoes, leitura: vazia, execucoes: [{ bot: "Dev", ok: false }], daily: "" });
  assert.match(resumo, /Fazendo:\n- Fazendo isto/);
  assert.match(resumo, /Dev: 1 tarefa, 1 sem terminar/);
  assert.doesNotMatch(textoChamado(cartoes), /Guardado/);
  assert.match(textoResumo({ dia: "hoje", cartoes: [], leitura: vazia, execucoes: [], daily: "" }), /Nada registrado hoje/);
});
