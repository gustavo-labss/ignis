/** O Chrome ou o Edge já instalado (ou o de CHROME=/caminho). Os roteiros que desenham telas não instalam nada. */
import { existsSync } from "node:fs";
import { join } from "node:path";

const PROGRAMAS = [process.env.PROGRAMFILES, process.env["PROGRAMFILES(X86)"], process.env.LOCALAPPDATA].filter(Boolean);

export function acharChrome() {
  const achado = [
    process.env.CHROME,
    "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
    ...PROGRAMAS.map((p) => join(p, "Google", "Chrome", "Application", "chrome.exe")),
    ...PROGRAMAS.map((p) => join(p, "Microsoft", "Edge", "Application", "msedge.exe")),
    "/usr/bin/google-chrome",
    "/usr/bin/chromium",
  ].find((c) => c && existsSync(c));
  if (!achado) {
    console.error("Não achei o Chrome nem o Edge. Diga onde está com CHROME=/caminho/do/chrome.");
    process.exit(1);
  }
  return achado;
}
