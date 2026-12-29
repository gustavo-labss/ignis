// Lança uma versão: troca o número nos arquivos, confere se compila, faz o commit, envia e cria a tag.
// A tag faz o GitHub Actions gerar e publicar os instaladores de Windows e Mac.
//
//   npm run versao -- "o que mudou"           próxima versão (0.3.0 vira 0.3.1)
//   npm run versao -- 0.4.0 "o que mudou"     versão escolhida
import { execFileSync, execSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";

const parar = (msg) => {
  console.error(`\n${msg}`);
  process.exit(1);
};
const git = (...args) => execFileSync("git", args, { encoding: "utf8" }).trim();
const enviar = (...args) => execFileSync("git", args, { stdio: "inherit" });

process.chdir(git("rev-parse", "--show-toplevel"));

const atual = JSON.parse(readFileSync("package.json", "utf8")).version;
const args = process.argv.slice(2);
const pedida = /^v?\d+\.\d+\.\d+$/.test(args[0] ?? "") ? args.shift().replace(/^v/, "") : null;
const mensagem = args.join(" ").trim();
if (!mensagem) parar('Diga o que mudou. Exemplo: npm run versao -- "corrige o terminal"');

const partes = (v) => v.split(".").map(Number);
const [a, b, c] = partes(atual);
const nova = pedida ?? `${a}.${b}.${c + 1}`;
const [x, y, z] = partes(nova);
if ((x - a || y - b || z - c) <= 0) parar(`A versão nova (${nova}) precisa ser maior que a atual (${atual}).`);
const tag = `v${nova}`;

// Tudo o que pode dar errado é conferido antes de mudar qualquer arquivo.
const branch = git("branch", "--show-current");
if (branch !== "main") parar(`Você está na branch "${branch}". As versões saem da main: junte a branch nela e rode "git switch main".`);
git("fetch", "--quiet", "--tags", "origin", "main");
if (git("rev-list", "--count", "HEAD..origin/main") !== "0") parar('O GitHub tem commits que faltam aqui. Rode "git pull" e tente de novo.');
if (git("tag", "--list", tag)) parar(`A versão ${tag} já foi lançada.`);

console.log("Conferindo se compila…");
try {
  execSync("npm run build", { stdio: "inherit" });
} catch {
  parar("Não compilou. Nada foi alterado nem enviado.");
}

// Cada arquivo e o trecho que vem logo antes do número da versão do IGNIS.
const ARQUIVOS = [
  ["package.json", /("version": ")[^"]+/],
  ["package-lock.json", /("version": ")[^"]+/],
  ["package-lock.json", /("packages": \{\s*"": \{\s*"name": "[^"]+",\s*"version": ")[^"]+/],
  ["src-tauri/tauri.conf.json", /("version": ")[^"]+/],
  ["src-tauri/Cargo.toml", /(^version = ")[^"]+/m],
  ["src-tauri/Cargo.lock", /(name = "ignis"\r?\nversion = ")[^"]+/],
];
const textos = new Map();
for (const [arquivo, onde] of ARQUIVOS) {
  const texto = textos.get(arquivo) ?? readFileSync(arquivo, "utf8");
  if (!onde.test(texto)) parar(`Não achei a versão em ${arquivo}. Nada foi alterado.`);
  textos.set(arquivo, texto.replace(onde, `$1${nova}`));
}
for (const [arquivo, texto] of textos) writeFileSync(arquivo, texto);

git("add", "-A");
console.log(`\nEntra na ${tag}:\n${git("status", "--short")}\n`);
enviar("commit", "--quiet", "-m", `${mensagem} (${nova})`);
git("tag", tag);
// Commit e tag vão juntos: ou os dois chegam, ou nenhum.
try {
  enviar("push", "--atomic", "origin", "main", tag);
} catch {
  parar(`O commit e a tag ${tag} ficaram só nesta máquina. Quando a internet ou o acesso voltar, rode:\n  git push --atomic origin main ${tag}`);
}
console.log(`\n${tag} enviada. Acompanhe os instaladores em https://github.com/gustavo-labss/ignis/actions`);
