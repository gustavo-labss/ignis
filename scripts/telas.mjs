// npm run telas [-- parte-do-nome]: compila e fotografa as telas em .provas/telas, sem abrir o app.
import { spawnSync } from "node:child_process";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const raiz = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const rodar = (comando) => {
  const { status } = spawnSync(comando, { cwd: raiz, stdio: "inherit", shell: true });
  if (status) process.exit(status);
};
// Dá para pedir mais de um filtro de uma vez, separados por vírgula.
const parte = (process.argv[2] ?? "").replace(/[^\p{L}\d,-]/gu, "");
rodar("npm run build");
rodar(`node scripts/varrer-telas.mjs .provas/telas ${parte}`);
