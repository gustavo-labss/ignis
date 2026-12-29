// Fotos de todas as telas (backend simulado, dados inventados) para comparar antes e depois do IGNIS.
// Versão de QA do scripts/varrer-telas.mjs, que não acompanha a 0.7.0 (fica em branco). Fora do código.
// Uso (depois do npm run build):  node fotos-qa.mjs <repositorio> <pasta-das-fotos> [filtro]
// Precisa do Google Chrome já instalado; não instala nada.
import { spawn } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";

const RAIZ = resolve(process.argv[2]);
const SAIDA = resolve(process.argv[3]);
const FILTRO = new RegExp(process.argv[4] ?? "");
const PORTA_APP = 4178;
const PORTA_CDP = 9333;
const CHROME = process.env.CHROME ?? "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome";
const TAMANHOS = (process.env.TAMANHOS ?? "1440x900,1100x700,900x560").split(",").map((t) => t.split("x").map(Number));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// Reaproveita o backend simulado e a varredura do script do repositório.
const original = readFileSync(join(RAIZ, "scripts/varrer-telas.mjs"), "utf8");
const trecho = (de, ate) => original.slice(original.indexOf(de), original.indexOf(ate));
const varrer = trecho("function varrer()", "// ---------- roteiro");

/** Completa o simulado antigo com o que a 0.7.0 pede. Roda dentro da página. */
function completar(respostas) {
  const q = new URLSearchParams(location.search);
  const cenario = q.get("cenario") ?? "";
  const agora = Date.parse("2026-12-28T10:00:00-03:00");
  const raiz = "/Exemplo/projeto-de-demonstracao-com-um-nome-de-pasta-bem-comprido";
  const bot = (id, nome, papel, extra, historico, memoria) => ({
    id,
    bot: `---\nversao: 2\nnome: ${nome}\nmodelo: opus\nesforco: high\npasta: ${raiz}\norigem: projeto-de-demonstracao\nacesso: auto\nskills: revisar-codigo\ngatilho: ${extra.gatilho ?? "manual"}\nhora: 09:00\ncada: 4\ncomputador: Mac de exemplo\npapel: ${papel}\ngrupo: Demonstração\nfixado: ${extra.fixado ?? "nao"}\ncoordena: ${extra.coordena ?? "nao"}\ncor: ${extra.cor ?? 2}\nnavegador: sim\nretomar: nao\n---\n\nVocê é um bot de exemplo. Revise o que mudou e diga o que encontrou.\n`,
    memoria,
    historico: JSON.stringify(historico),
    estado: JSON.stringify({ novos: extra.novos ?? 0 }),
  });
  const bots = [
    bot("bot-1", "Revisora de Exemplo", "Revisão de código", { fixado: "sim", novos: 2 }, [
      { em: agora - 3600e3, ms: 42000, gatilho: "manual", ok: true, pedido: "Revise a branch de relatórios.", texto: "Revisei **3 arquivos**.\n\n- um nome confuso\n- um teste faltando\n\n```js\nconst porta = process.env.PORT;\n```" },
      { em: agora - 86400e3, ms: 9000, gatilho: "diario", ok: false, texto: "Não consegui rodar os testes.", negados: ["Bash: npm publish"] },
    ], "- O projeto usa Node.\n- Os testes ficam em tests/.\n"),
    bot("bot-2", "Coordenador com um nome de exemplo bem comprido", "Coordenação", { coordena: "sim", gatilho: "diario", cor: 4 }, [], ""),
    bot("bot-3", "Documentador", "Documentação", { cor: 1 }, [], ""),
  ];
  const cartao = (id, title, column, kind, branch) => ({ id, title, description: "Descrição de exemplo com duas frases. A segunda é um pouco mais longa.", kind, branch, column, archived: false, project: "projeto-de-demonstracao" });
  const colunas = ["todo", "doing", "review", "done"];
  // Kanban cheio: colunas com cartões demais para caber, para a barra aparecer em cada uma.
  const kanban = JSON.stringify({ version: 1, cards: [
    cartao("k1", "Renovação automática de sessão com provedores externos e testes de erro", "doing", "feature", "feat/autenticacao"),
    cartao("k2", "Porta por variável de ambiente", "review", "fix", "fix/porta-por-ambiente"),
    cartao("k3", "Documentar instalação", colunas[0], "docs", ""),
    cartao("k4", "Rota /health", colunas[3], "feature", ""),
    ...Array.from({ length: 36 }, (_, i) =>
      cartao(`k${i + 5}`, `Tarefa de exemplo número ${i + 1} com um título comprido o bastante para dobrar de linha`, colunas[i % 4], ["feature", "fix", "docs"][i % 3], i % 2 ? "feat/exemplo" : "")),
  ] });
  const skill = (nome, desc) => ({ nome, texto: `---\nname: ${nome}\ndescription: ${desc}\n---\n\n# ${nome}\n\nInstruções de exemplo.\n` });
  const repo = (nome, worktree) => ({ path: worktree ? `${raiz}-wt-1` : raiz, name: nome, worktree });
  Object.assign(respostas, {
    atualizacao_ver: 8,
    bots_list: ["/Exemplo/.config/minicode/bots", bots],
    bot_screen: null,
    pr_list: JSON.stringify([[14, "Renovação automática de sessão com provedores externos e testes de erro", "feat/autenticacao-com-provedores-externos-e-renovacao-automatica-de-sessao", "OPEN", false], [13, "Lê a porta pela variável PORT", "fix/porta-por-ambiente", "OPEN", true], [12, "Relatórios exportáveis em CSV e PDF", "feat/relatorios-exportaveis", "MERGED", false]].map(([number, title, headRefName, state, isDraft]) => ({ number, title, headRefName, baseRefName: "main", state, isDraft, author: { login: "pessoa-de-exemplo" }, url: `https://example.com/pr/${number}` }))),
    git_envs: [{ id: "dev", label: "Dev", name: "dev" }, { id: "release", label: "Release", name: "release" }, { id: "main", label: "Main", name: "main" }],
    git_env_tree: { date: "2026-12-28T09:00:00-03:00", author: "Pessoa de Exemplo", subject: "Merge pull request #12", total: 3, children: [
      { name: "feat/autenticacao-com-provedores-externos-e-renovacao-automatica-de-sessao", date: "2026-12-27T15:00:00-03:00", author: "Pessoa de Exemplo com Sobrenome Comprido", subject: "Renova a sessão sozinha quando o token está perto de expirar", ahead: 2, state: "aberta", local: true, remote: true, pr: 14 },
      { name: "fix/porta-por-ambiente", date: "2026-12-26T10:00:00-03:00", author: "Pessoa de Exemplo", subject: "Lê a porta pela variável PORT", ahead: 1, state: "aberta", local: true, remote: false, pr: 13 },
      { name: "feat/relatorios-exportaveis", date: "2026-12-20T10:00:00-03:00", author: "Pessoa de Exemplo", subject: "Gera relatórios exportáveis", ahead: 0, state: "juntada", local: false, remote: true, pr: 12 },
    ] },
    term_window_take: [],
    term_open: null,
    term_resize: null,
    sync_buscar: null,
    sync_juntar: { prefs: {}, mudou: [], avisos: [] },
    sync_enviar: null,
    sync_pendente: false,
    git_worktree_details: [{ path: raiz, changes: 2, base: "main", ahead: 0 }, { path: `${raiz}-wt-1`, changes: 1, base: "main", ahead: 2 }],
    bot_write: null,
    bot_head: "a1b2c3d",
    pastas_existem: [true, true, true],
    navegador_estado: "ok",
    conta_estado: { nuvem: true, embutida: false, conta: cenario.includes("sem-conta") ? null : { id: "conta-exemplo", email: "pessoa@example.com" }, computador: "Mac de exemplo" },
    git_repos: [repo("projeto-de-demonstracao", false), repo("outro-repositorio-de-exemplo", false)],
    git_select_repo: null,
    board_old: null,
    daily_dates: ["2026-12-28", "2026-12-27", "2026-12-20"],
    notes_list: [
      { id: "n1", text: "Ideias para a próxima versão\n\n- exportar relatório\n- atalho novo", changed: agora - 7200e3, archived: false },
      { id: "n2", text: "Lista de compras de exemplo com um título comprido o bastante para ser cortado na lista", changed: agora - 86400e3, archived: false },
      { id: "n3", text: "Nota antiga arquivada", changed: agora - 90 * 86400e3, archived: true },
    ],
    skills_list: ["/Exemplo/.claude/skills", [skill("revisar-codigo", "Revisa o que mudou"), skill("escrever-release", "Monta o texto da versão")]],
    profiles_read: { usuario: "[]\n", padrao: '[\n  {"id": "node", "nome": "Node", "marcadores": ["package.json"]}\n]\n', caminho: "/Exemplo/.config/minicode/perfis.json" },
    project_tasks: [{ pasta: raiz, perfil: "Node", comandos: [{ nome: "dev", comando: "npm run dev" }, { nome: "test", comando: "npm test" }] }],
    current_workspace: cenario.includes("vazio") ? null : raiz,
  });
  if (cenario.includes("vazio")) respostas.startup_folder = null;
  // Arquivo comprido e com uma linha muito longa: barra vertical e horizontal no editor.
  const longo = [
    "const http = require(\"http\");",
    "",
    `const descricaoDeUmaLinhaMuitoComprida = "${"texto de exemplo repetido para alargar a linha ".repeat(8)}";`,
    "",
    ...Array.from({ length: 300 }, (_, i) => `function exemploNumero${i + 1}(entrada) {\n  return entrada + ${i + 1};\n}\n`),
  ].join("\n");
  const notaLonga = `Nota de exemplo com muito texto\n\n${"Parágrafo de exemplo escrito para encher a tela e fazer a barra de rolagem aparecer no campo de texto.\n\n".repeat(30)}`;
  respostas.notes_list = [{ id: "n1", text: notaLonga, changed: agora - 7200e3, archived: false }, ...respostas.notes_list.slice(1)];
  return {
    board_read: (a) => (a?.name === "kanban.json" ? kanban : "## Ontem\n\n- Fechei a rota de saúde\n\n## Hoje\n\n- Revisar relatórios\n\n## Impedimentos\n\n- Nenhum\n"),
    read_file: (a) => (String(a?.path ?? "").endsWith("server.js") ? longo : "export function exemplo() {\n  return 1;\n}\n"),
  };
}

function instalar(simuladoAntigo, completarFn) {
  // O simulado antigo define window.__TAURI_INTERNALS__; aqui ele é envolvido.
  let respostas;
  const fonte = simuladoAntigo.toString().replace("localStorage.clear();", "localStorage.clear(); capturar(respostas);");
  new Function("capturar", `(${fonte})()`)((r) => (respostas = r));
  const porArgs = completarFn(respostas);
  const q = new URLSearchParams(location.search);
  const cenario = q.get("cenario") ?? "";
  if (cenario.includes("lado")) localStorage.setItem("icarus.preferencias", JSON.stringify({ menu: "lado" }));
  const tema = q.get("tema");
  if (tema) localStorage.setItem("ignis.temas.v1", JSON.stringify({ active: tema, custom: [], padrao: 4 }));
  window.__faltando = new Set();

  // Canal de eventos de mentira: o simulado antigo devolve 1 em transformCallback e nunca
  // chama ninguém. Aqui os ouvintes ficam guardados para a foto poder mandar saída de
  // terminal (term-data) como o Rust mandaria.
  const ouvintes = new Map();
  const funcoes = new Map();
  let proximo = 1;
  window.__TAURI_INTERNALS__.transformCallback = (cb) => {
    const i = proximo++;
    funcoes.set(i, cb);
    return i;
  };
  window.__emitir = (evento, payload) => {
    for (const i of ouvintes.get(evento) ?? []) funcoes.get(i)?.({ event: evento, id: i, payload });
  };
  window.__termId = null;

  const antigo = window.__TAURI_INTERNALS__.invoke;
  window.__TAURI_INTERNALS__.metadata = { currentWindow: { label: q.get("janela") ?? "main" }, currentWebview: { label: q.get("janela") ?? "main" } };
  window.__TAURI_INTERNALS__.invoke = async (cmd, a) => {
    if (cenario.includes("sem-git") && /^(git_|github_)/.test(cmd)) throw "fatal: not a git repository (or any of the parent directories): .git";
    if (cmd === "plugin:event|listen") {
      const lista = ouvintes.get(a.event) ?? [];
      lista.push(a.handler);
      ouvintes.set(a.event, lista);
      return a.handler;
    }
    if (cmd === "term_open") window.__termId = a?.id ?? null;
    if (porArgs[cmd]) return porArgs[cmd](a);
    if (!(cmd in respostas) && !cmd.startsWith("plugin:")) window.__faltando.add(cmd);
    return antigo(cmd, a);
  };
}

const simulado = trecho("function instalarSimulacao", "// ---------- varredura").replace(/const semGit[^\n]*\n/, "const semGit = () => false;\n");
const fonte = `(${instalar})(${simulado.trim()}, ${completar})`;

const preview = spawn("npx", ["vite", "preview", "--port", String(PORTA_APP), "--strictPort"], { cwd: RAIZ, stdio: "ignore" });
const perfil = mkdtempSync(join(tmpdir(), "qa-fotos-chrome-"));
const chrome = spawn(CHROME, ["--headless=new", `--remote-debugging-port=${PORTA_CDP}`, `--user-data-dir=${perfil}`, "about:blank"], { stdio: "ignore" });

try {
  let pagina;
  for (let i = 0; i < 50 && !pagina; i++) {
    await sleep(200);
    try {
      pagina = (await (await fetch(`http://127.0.0.1:${PORTA_CDP}/json/list`)).json()).find((t) => t.type === "page");
      await fetch(`http://localhost:${PORTA_APP}/`);
    } catch {
      pagina = undefined;
    }
  }
  if (!pagina) throw new Error("Chrome ou vite preview não subiu");
  // Com --strictPort, um preview esquecido de outra pasta continua atendendo e as fotos saem
  // da compilação errada, sem aviso. Confere que o servidor é mesmo o desta pasta.
  const servido = await (await fetch(`http://localhost:${PORTA_APP}/`)).text();
  const noDisco = readFileSync(join(RAIZ, "dist/index.html"), "utf8");
  const css = (t) => (t.match(/assets\/[^"']+\.css/) ?? [""])[0];
  if (!css(servido) || css(servido) !== css(noDisco)) {
    throw new Error(`a porta ${PORTA_APP} já tem outro vite preview (serve ${css(servido) || "nada"}, o disco tem ${css(noDisco)}); feche-o antes`);
  }
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const espera = new Map();
  const erros = [];
  const faltando = new Set();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (m.method === "Runtime.exceptionThrown") erros.push(m.params.exceptionDetails.exception?.description?.split("\n")[0].slice(0, 200));
    espera.get(m.id)?.(m);
    espera.delete(m.id);
  };
  const enviar = (method, params = {}) =>
    new Promise((res) => {
      const i = ++id;
      espera.set(i, res);
      ws.send(JSON.stringify({ id: i, method, params }));
    });
  const rodar = async (expression) => {
    const r = await enviar("Runtime.evaluate", { expression, awaitPromise: true, returnByValue: true });
    if (r.result?.exceptionDetails) throw new Error(JSON.stringify(r.result.exceptionDetails).slice(0, 300));
    return r.result?.result?.value;
  };
  await enviar("Runtime.enable");
  await enviar("Page.enable");
  await enviar("Page.addScriptToEvaluateOnNewDocument", { source: fonte });

  const clicar = async (seletor, texto, evento = "click") => {
    const ok = await rodar(`(() => {
      const re = new RegExp(${JSON.stringify(texto ?? "")});
      const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find(
        (e) => e.getClientRects().length && re.test(e.getAttribute("aria-label") || e.textContent.trim()));
      if (!el) return false;
      const r = el.getBoundingClientRect();
      const o = { bubbles: true, cancelable: true, view: window, clientX: r.left + r.width / 2, clientY: r.top + r.height / 2 };
      if (${JSON.stringify(evento)} === "click") el.click(); else el.dispatchEvent(new MouseEvent(${JSON.stringify(evento)}, o));
      return true;
    })()`);
    if (!ok) throw new Error(`não achei ${seletor} ${texto ?? ""}`);
    await sleep(300);
  };
  const aba = (nome) => clicar("button.barra-item", `^${nome}`);
  const botao = (nome) => clicar("button, [role=tab], [role=option]", nome);
  const config = async (secao) => {
    await clicar(".statusbar-config");
    await clicar(".config button", `^${secao}`);
  };
  let janela = 0;
  const arrastar = async (qual, x) => {
    const p = await rodar(`(() => { const r = document.querySelectorAll(".col-split")[${qual}].getBoundingClientRect(); return [r.left + r.width / 2, r.top + 200]; })()`);
    const mouse = (type, px, buttons) => enviar("Input.dispatchMouseEvent", { type, x: px, y: p[1], button: "left", buttons, clickCount: 1 });
    await mouse("mousePressed", p[0], 1);
    await mouse("mouseMoved", (p[0] + x) / 2, 1);
    await mouse("mouseMoved", x, 1);
    await mouse("mouseReleased", x, 0);
    await sleep(350);
  };
  const editor = async () => {
    await aba("Editor");
    for (const n of ["Formulario", "server"]) await clicar(".tree-row", n);
  };
  const umBot = async () => {
    await aba("Bots");
    await clicar(".bots-item, .bots-fixado", "Revisora");
  };

  /** Manda saída de terminal como o Rust mandaria, pelo canal de eventos simulado. */
  const escrever = (texto) => rodar(`(() => {
    const bytes = [...new TextEncoder().encode(${JSON.stringify(texto)})];
    window.__emitir("term-data", { id: window.__termId, data: bytes, start: window.__pos ?? 0 });
    window.__pos = (window.__pos ?? 0) + bytes.length;
    return true;
  })()`);
  const linhas = (n, texto) => Array.from({ length: n }, (_, i) => `${texto} ${i + 1}`).join("\r\n") + "\r\n";
  const terminal = async (depois) => {
    await aba("Terminais");
    await botao("^Terminal simples$");
    await sleep(400);
    await escrever(`$ node servidor.js\r\n${linhas(200, "linha de saída de exemplo número")}$ `);
    await sleep(400);
    if (depois) await depois();
    await sleep(300);
  };
  const encherCampo = async () => {
    await rodar(`(() => {
      const el = [...document.querySelectorAll("textarea")].find((e) => e.getClientRects().length);
      if (!el) return false;
      const setter = Object.getOwnPropertyDescriptor(HTMLTextAreaElement.prototype, "value").set;
      setter.call(el, "Texto de exemplo para encher o campo.\\n\\n".repeat(40));
      el.dispatchEvent(new Event("input", { bubbles: true }));
      el.scrollTop = 0;
      return true;
    })()`);
    await sleep(300);
  };

  const telas = [
    ["editor-arquivo-longo", editor],
    ["editor-arquivo-longo-nord", editor, "tema=nord"],
    ["kanban-cheio", async () => aba("Kanban")],
    ["kanban-cheio-nord", async () => aba("Kanban"), "tema=nord"],
    ["kanban-tarefa", async () => { await aba("Kanban"); await clicar(".kb-open", "Porta por"); }],
    ["anotacoes-nota-longa", async () => { await aba("Anotações"); await clicar("button, [role=option], .ui-item", "Nota de exemplo"); }],
    ["anotacoes-daily-campo", async () => { await aba("Anotações"); await encherCampo(); }],
    ["terminal-com-historico", async () => terminal()],
    ["terminal-com-historico-nord", async () => terminal(), "tema=nord"],
    ["terminal-depois-do-clear", async () => terminal(() => escrever("\x1b[H\x1b[2J\x1b[3J$ "))],
    ["terminal-no-less", async () => terminal(() => escrever(`\x1b[?1049h${linhas(20, "página do less, linha")}:`))],
    ["terminal-saindo-do-less", async () => terminal(async () => { await escrever(`\x1b[?1049h${linhas(20, "página do less, linha")}:`); await sleep(300); await escrever("\x1b[?1049l"); })],
    ["ajustes-temas", async () => config("Temas")],
    ["ajustes-atalhos", async () => config("Atalhos")],
    ["bot-conversa", umBot],
    ["lista-de-comandos", async () => {
      await rodar(`window.dispatchEvent(new KeyboardEvent("keydown", { key: "p", code: "KeyP", metaKey: true, shiftKey: true, bubbles: true }))`);
      await sleep(300);
      if (!(await rodar(`!!document.querySelector("[role=dialog], .palette")`))) throw new Error("lista de comandos não abriu");
    }],
    ["grafo-historico", async () => { await aba("Grafo"); await botao("^Hist"); }],
    ["janela-terminais", async () => { await sleep(400); await botao("^Terminal simples$").catch(() => {}); await sleep(300); await escrever(`$ node servidor.js\r\n${linhas(200, "linha de saída de exemplo número")}$ `); }, "janela=terminais"],
  ].filter(([n]) => FILTRO.test(n));

  /** O que a barra está fazendo nesta tela: onde aparece, de que cor e se o terminal marcou. */
  function medir() {
    const achados = [];
    const lista = [];
    for (const e of document.querySelectorAll("body *, body")) {
      const s = getComputedStyle(e);
      const rolaY = e.scrollHeight - e.clientHeight > 1 && /auto|scroll/.test(s.overflowY);
      const rolaX = e.scrollWidth - e.clientWidth > 1 && /auto|scroll/.test(s.overflowX);
      if (!rolaY && !rolaX) continue;
      const classe = typeof e.className === "string" ? e.className.trim().split(/\s+/).slice(0, 2).join(".") : "";
      const largura = e.offsetWidth - e.clientWidth;
      lista.push(`${e.tagName.toLowerCase()}${classe ? "." + classe : ""} ${rolaY ? "V" : ""}${rolaX ? "H" : ""} reserva=${largura}px`);
    }
    if (lista.length) achados.push("BARRA  " + lista.slice(0, 12).join(" | "));
    const host = document.querySelector(".term-host");
    if (host) {
      const slider = host.querySelector(".xterm-scrollable-element > .scrollbar.vertical > .slider");
      const barra = host.querySelector(".xterm-scrollable-element > .scrollbar.vertical");
      const s = slider && getComputedStyle(slider);
      const b = barra && getComputedStyle(barra);
      achados.push(`TERMINAL  marcado=${host.classList.contains("term-rolavel")} punho=${s ? s.width : "-"} cor=${s ? s.backgroundColor : "-"} opacidade=${b ? b.opacity : "-"} clique=${b ? b.width : "-"}`);
    }
    return achados;
  }

  mkdirSync(SAIDA, { recursive: true });
  const relatorio = [];
  for (const [largura, altura] of TAMANHOS) {
    await enviar("Emulation.setDeviceMetricsOverride", { width: largura, height: altura, deviceScaleFactor: 1, mobile: false });
    janela = largura;
    for (const [nome, abrir, consulta] of telas) {
      erros.length = 0;
      await enviar("Page.navigate", { url: `http://localhost:${PORTA_APP}/${consulta ? `?${consulta}` : ""}` });
      await sleep(800);
      let falha = "";
      try {
        await abrir();
      } catch (e) {
        falha = e.message;
      }
      await sleep(450);
      const foto = await enviar("Page.captureScreenshot", { format: "png" });
      // Sem chegar à tela pedida, a foto não leva o nome dela.
      writeFileSync(join(SAIDA, `${falha ? "FALHOU-" : ""}${nome}-${largura}x${altura}.png`), Buffer.from(foto.result.data, "base64"));
      let achados = [];
      try {
        achados = await rodar(`(${medir})()`);
        achados = achados.concat(await rodar(`(${varrer})()`));
        for (const c of (await rodar(`[...(window.__faltando ?? [])]`)) ?? []) faltando.add(c);
        if (!(await rodar(`document.body.innerText.trim().length`))) achados.unshift("TELA EM BRANCO");
      } catch (e) {
        achados = [`varredura falhou: ${e.message}`];
      }
      relatorio.push(`\n## ${nome} ${largura}x${altura}`, ...(falha ? [`FALHOU  ${falha}`] : []), ...achados, ...erros.map((e) => `ERRO  ${e}`));
      // Grava a cada tela: uma corrida interrompida ainda deixa o que já foi medido.
      writeFileSync(join(SAIDA, "varredura.txt"), relatorio.join("\n") + "\n");
    }
  }
  relatorio.push(`\n## comandos do backend sem resposta simulada`, [...faltando].sort().join(" "));
  writeFileSync(join(SAIDA, "varredura.txt"), relatorio.join("\n") + "\n");
  const resumo = relatorio.join("\n").split("\n").filter((l) => /^(## |FALHOU|ERRO|TELA)/.test(l));
  console.log(resumo.filter((l, i) => !l.startsWith("## ") || /^(FALHOU|ERRO|TELA)/.test(resumo[i + 1] ?? "")).join("\n"));
  console.log("sem simulação:", [...faltando].sort().join(" "));
  ws.close();
} finally {
  preview.kill();
  chrome.kill();
  await sleep(500);
  rmSync(perfil, { recursive: true, force: true });
}
