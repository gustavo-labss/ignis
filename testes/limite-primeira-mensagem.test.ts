// O limite do plano chegando logo na primeira mensagem: a conversa já nasceu no Claude Code,
// então o número dela tem de ficar guardado. Senão, quem trocar de conta e mandar de novo
// recomeça do zero e perde o que o bot já tinha feito.
// Os bots importam telas (.tsx), por isso quem carrega o módulo é o Vite, com o Rust trocado por um de mentira.
import assert from "node:assert/strict";
import { fileURLToPath } from "node:url";
import { test } from "node:test";
import { createServer } from "vite";
import "./ambiente.ts";

type Job = { id: string; sessao: string | null; sessaoNova: string | null };

test("o limite na primeira mensagem não perde a conversa que nasceu", async () => {
  const pedidos: Job[] = [];
  const rodando = new Map<string, (e: string) => void>();
  (window as unknown as Record<string, unknown>).__TAURI_INTERNALS__ = {
    metadata: { currentWindow: { label: "main" }, currentWebview: { windowLabel: "main", label: "main" } },
    transformCallback: () => 0,
    invoke: (comando: string, args: { job: Job }) => {
      if (comando !== "bot_run") return Promise.resolve();
      pedidos.push(args.job);
      return new Promise((_ok, falhar) => rodando.set(args.job.id, falhar));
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
    const bot = await robos.criarBot({ ...robos.configNova("Dev"), pasta: "/projeto", navegador: false });
    const passar = () => new Promise((r) => setTimeout(r, 20));
    const achar = (id: string) => robos.botsAgora().find((b) => b.id === id)!;

    const indo = robos.rodarBot(bot, "manual", { pedido: "faça" });
    await passar();
    const primeiro = pedidos.at(-1)!;
    assert.equal(primeiro.sessao, null, "a primeira mensagem começa sem conversa");
    assert.ok(primeiro.sessaoNova, "e manda o número da conversa que vai nascer");

    // Como o Claude Code responde quando a assinatura chegou ao fim do período.
    rodando.get(bot)!("Claude AI usage limit reached|1767000000");
    const parado = await indo;
    assert.equal(parado?.ok, false);

    assert.equal(achar(bot).estado.sessao, primeiro.sessaoNova, "a conversa que nasceu ficou guardada");

    // Mandando de novo (o que a pessoa faz depois de trocar de conta), continua da mesma conversa.
    const deNovo = robos.rodarBot(bot, "manual", { pedido: "continue" });
    await passar();
    assert.equal(pedidos.at(-1)!.sessao, primeiro.sessaoNova, "a segunda ida retoma a conversa de antes");
    rodando.get(bot)!("Parado por você");
    await deNovo;
  } finally {
    await vite.close();
  }
});
