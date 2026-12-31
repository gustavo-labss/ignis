// Prova, pelo teclado, que o foco não fica no botão errado quando o modal do fechamento troca de
// tela (spec 002, telas 6 e 8). Sem `key` em cada Modal o React reaproveita o anterior: o foco fica
// na posição do botão antigo, e um segundo Enter fecha o IGNIS sem enviar nada para a conta.
//
// Uso:  npm run build && node scripts/provar-foco.mjs
// Sai com código 1 se algum roteiro falhar. Usa o Chrome já instalado; não abre o app de verdade.
import { spawn } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { acharChrome } from "./lib/chrome.mjs";

const RAIZ = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const PORTA_APP = Number(process.env.PORTA ?? 4179);
const PORTA_CDP = PORTA_APP + 5155;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// O mesmo backend simulado das capturas, lido do arquivo para não existir uma segunda cópia dele.
const fonte = readFileSync(join(RAIZ, "scripts", "varrer-telas.mjs"), "utf8");
const inicio = fonte.indexOf("function instalarSimulacao()");
const fim = fonte.indexOf("// ---------- varredura");
if (inicio < 0 || fim < 0) throw new Error("não achei instalarSimulacao() em scripts/varrer-telas.mjs");
const SIMULACAO = fonte.slice(inicio, fim);

// Por cima dele: o envio que não termina (para a tela "Enviando…" ficar à vista) e o registro de
// quando o IGNIS fecha de verdade, que é o que o bug provoca.
const EXTRA = `
instalarSimulacao();
(() => {
  const foco = new URLSearchParams(location.search).get("foco");
  const original = window.__TAURI_INTERNALS__.invoke;
  window.__fechou = false;
  window.__travar = false;
  window.__TAURI_INTERNALS__.invoke = (cmd, args) => {
    if (cmd === "plugin:window|destroy") { window.__fechou = true; return Promise.resolve(null); }
    // "travar": o envio nunca termina. "falhar-ate-travar": falha até o roteiro ligar __travar.
    if (cmd === "sync_buscar" && foco === "travar") return new Promise(() => {});
    if (cmd === "sync_buscar" && foco === "falhar-ate-travar")
      return window.__travar ? new Promise(() => {}) : Promise.reject("SEM_REDE");
    return original(cmd, args);
  };
})();
`;

const preview = spawn(process.execPath, [join(RAIZ, "node_modules", "vite", "bin", "vite.js"), "preview", "--port", String(PORTA_APP), "--strictPort"], { cwd: RAIZ, stdio: "ignore" });
const perfil = mkdtempSync(join(tmpdir(), "ignis-foco-"));
const chrome = spawn(acharChrome(), ["--headless=new", `--remote-debugging-port=${PORTA_CDP}`, `--user-data-dir=${perfil}`, ...(process.getuid?.() === 0 ? ["--no-sandbox"] : []), "about:blank"], { stdio: "ignore" });
const encerrar = () => {
  preview.kill();
  chrome.kill();
  setTimeout(() => rmSync(perfil, { recursive: true, force: true }), 300);
};

let falhas = 0;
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
  const ws = new WebSocket(pagina.webSocketDebuggerUrl);
  await new Promise((r) => (ws.onopen = r));
  let id = 0;
  const espera = new Map();
  ws.onmessage = (ev) => {
    const m = JSON.parse(ev.data);
    if (espera.has(m.id)) {
      espera.get(m.id)(m);
      espera.delete(m.id);
    }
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
  await enviar("Page.addScriptToEvaluateOnNewDocument", { source: `${SIMULACAO}\n${EXTRA}` });

  const tecla = async (key, code, codigo, texto) => {
    for (const type of ["keyDown", "keyUp"]) await enviar("Input.dispatchKeyEvent", { type, key, code, windowsVirtualKeyCode: codigo, nativeVirtualKeyCode: codigo, ...(texto && type === "keyDown" ? { text: texto, unmodifiedText: texto } : {}) });
    await sleep(120);
  };
  const tab = () => tecla("Tab", "Tab", 9);
  const enter = async () => {
    await tecla("Enter", "Enter", 13, "\r");
    await sleep(700);
  };
  const focado = () => rodar(`(document.activeElement?.textContent ?? "").trim() || document.activeElement?.tagName || ""`);
  const titulo = () => rodar(`document.querySelector(".ui-modal h2, .ui-modal-titulo")?.textContent.trim() ?? ""`);
  // Só o teclado: Tab até o botão pedido ficar com o foco.
  const tabAte = async (texto) => {
    for (let i = 0; i < 12; i++) {
      if ((await focado()) === texto) return true;
      await tab();
    }
    return (await focado()) === texto;
  };
  const clicar = async (seletor, texto) => {
    const ok = await rodar(`(() => {
      const re = new RegExp(${JSON.stringify(texto ?? "")});
      const el = [...document.querySelectorAll(${JSON.stringify(seletor)})].find((e) => e.getClientRects().length && re.test(e.getAttribute("aria-label") || e.textContent.trim()));
      if (!el) return false;
      el.click();
      return true;
    })()`);
    await sleep(450);
    if (!ok) throw new Error(`não achei: ${seletor} ${texto ?? ""}`);
  };
  const abrir = async (busca) => {
    await enviar("Page.navigate", { url: `http://localhost:${PORTA_APP}/?${busca}` });
    await sleep(1200);
  };
  const fechar = async () => {
    await rodar(`__emitir("tauri://close-requested", null)`);
    await sleep(900);
  };

  const conta = (nome, ok, achado) => {
    console.log(`${ok ? "ok  " : "FALHOU"}  ${nome}${ok ? "" : `  →  ${achado}`}`);
    if (!ok) falhas++;
  };

  // ---- Roteiro 1: bots trabalhando. "Parar e fechar" vira "Fechar e enviar depois" no mesmo lugar.
  await abrir("cenario=conta-bots&foco=travar");
  await clicar("[role=tab]", "^Bots");
  await clicar(".bots-item", "CTO");
  await rodar(`document.querySelector(".compositor textarea")?.focus()`);
  await enviar("Input.insertText", { text: "Corrija a agência que some ao salvar." });
  await enter();
  await fechar();
  conta("a pergunta dos bots aparece ao fechar", (await titulo()).includes("trabalhando"), await titulo());
  const achouParar = await tabAte("Parar e fechar");
  conta("dá para chegar em 'Parar e fechar' pelo teclado", achouParar, await focado());
  await enter();
  const depoisDeParar = await focado();
  conta("na tela do envio o foco não fica no botão de fechar", depoisDeParar !== "Fechar e enviar depois", depoisDeParar);
  conta("o foco vai para o botão de voltar", depoisDeParar === "Voltar ao IGNIS", depoisDeParar);
  await enter();
  const fechou = await rodar(`window.__fechou`);
  conta("um segundo Enter não fecha o IGNIS sem enviar", fechou === false, `__fechou=${fechou}`);

  // ---- Roteiro 2: "Tentar de novo" leva ao envio; o foco não pode se perder.
  await abrir("cenario=conta-falha&foco=falhar-ate-travar");
  await fechar();
  conta("a falha do envio aparece ao fechar", (await titulo()) === "Não enviei para a conta", await titulo());
  const achouTentar = await tabAte("Tentar de novo");
  conta("dá para chegar em 'Tentar de novo' pelo teclado", achouTentar, await focado());
  // A nova tentativa fica no ar: é a troca de tela que interessa aqui.
  await rodar(`window.__travar = true`);
  await enter();
  const depoisDeTentar = await focado();
  conta("depois de 'Tentar de novo' o foco continua no modal", depoisDeTentar === "Voltar ao IGNIS", depoisDeTentar);

  console.log(falhas ? `\n${falhas} verificação(ões) falharam.` : "\nTudo certo: o foco segue o teclado em cada troca de tela.");
  ws.close();
} finally {
  encerrar();
}
process.exit(falhas ? 1 : 0);
