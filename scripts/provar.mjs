// npm run provar: abre o IGNIS em desenvolvimento com dados de teste, em .provas/dados.
// O IGNIS instalado pode continuar aberto: os dados, as preferências e os bots de verdade não são tocados.
// Precisa do Rust (ver "Requisitos" no README).
import { spawn, spawnSync } from "node:child_process";
import { mkdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
if (spawnSync("cargo", ["--version"], { stdio: "ignore", shell: true }).status) {
  console.error("Falta o Rust neste computador. Instale por https://rustup.rs e abra um terminal novo.");
  process.exit(1);
}
const provas = join(raiz, ".provas");
mkdirSync(join(provas, "dados"), { recursive: true });
const ambiente = {
  ...process.env,
  IGNIS_DADOS: join(provas, "dados"),
  // Onde a janela guarda temas e preferências no Windows e no Linux. No Mac o app de desenvolvimento
  // divide essa parte com o instalado.
  WEBVIEW2_USER_DATA_FOLDER: join(provas, "webview"),
  XDG_DATA_HOME: join(provas, "webview"),
};
spawn("npm run tauri dev", { cwd: raiz, stdio: "inherit", shell: true, env: ambiente }).on("exit", (c) => process.exit(c ?? 0));
