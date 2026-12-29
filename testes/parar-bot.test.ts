// Parar um bot para só ele: quem ele chamou é independente e termina o trabalho.
// Os bots importam telas (.tsx), por isso quem carrega o módulo é o Vite, com o Rust trocado por um de mentira.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createServer } from "vite";
import "./ambiente.ts";

type Job = { id: string };
type Resposta = { texto: string; sessao: string; negados: string[] };

test("parar o coordenador não para a equipe", async () => {
  const rodando = new Map<string, { responder: (r: Resposta) => void; falhar: (e: string) => void }>();
  const parados: string[] = [];
  // É por aqui que o `invoke` do Tauri chega no Rust.
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: () => 0,
    invoke: (comando: string, args: { job: Job; id: string }) => {
      if (comando === "bot_run") return new Promise((responder, falhar) => rodando.set(args.job.id, { responder, falhar }));
      if (comando === "bot_stop") {
        parados.push(args.id);
        rodando.get(args.id)?.falhar("Parado por você");
      }
      return Promise.resolve();
    },
  };
  const vite = await createServer({
    configFile: false,
    root: fileURLToPath(new URL("..", import.meta.url)),
    logLevel: "silent",
    server: { middlewareMode: true, hmr: false, ws: false, watch: null },
  });
  try {
    const robos = (await vite.ssrLoadModule("/src/robos.ts")) as typeof import("../src/robos");
    const novo = (nome: string, coordena: boolean) => robos.criarBot({ ...robos.configNova(nome), pasta: "/projeto", coordena, navegador: false });
    const chefe = await novo("Chefe", true);
    const dev = await novo("Dev", false);
    const passar = () => new Promise((r) => setTimeout(r, 20));
    const achar = (id: string) => robos.botsAgora().find((b) => b.id === id)!;

    const doChefe = robos.rodarBot(chefe, "manual", { pedido: "faça" });
    await passar();
    rodando.get(chefe)!.responder({ texto: '<delegar para="Dev">tarefa</delegar>', sessao: "s1", negados: [] });
    await passar();
    assert.ok(robos.botOcupado(dev), "o Dev devia estar trabalhando");

    await robos.pararBot(chefe);
    const parado = await doChefe;
    assert.equal(parado?.ok, false);
    assert.match(parado!.texto, /^Parado por você\. Continuam trabalhando: Dev\./);
    assert.equal(robos.botOcupado(chefe), false, "o coordenador já pode receber outra mensagem");
    assert.equal(robos.botOcupado(dev), true);
    assert.deepEqual(parados, [chefe]);

    rodando.get(dev)!.responder({ texto: "terminei", sessao: "s2", negados: [] });
    await passar();
    assert.equal(robos.botOcupado(dev), false);
    assert.equal(achar(dev).historico[0].texto, "terminei");
    assert.equal(achar(dev).historico[0].ok, true);
  } finally {
    await vite.close();
  }
});
