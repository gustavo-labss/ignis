#!/usr/bin/env node
/**
 * Guarda visual do IGNIS. Sem dependência: só Node.
 *
 * Reclama de quatro coisas em src/:
 *   1. <button>, <input>, <select> crus fora de src/ui — controle é componente, não marcação solta.
 *   2. cor escrita na mão (#rrggbb, rgb(), hsl()) em vez de variável de tema.
 *   3. medida em px fora da escala do aplicativo: src/ui/escala.css e src/neo.css.
 *   4. <svg> solto: ícone é <Icone nome="..." />, que garante o mesmo tamanho e o mesmo traço.
 *
 * O que já existia está em scripts/guarda-visual.excecoes.json, como contagem por arquivo e
 * regra. A contagem só pode cair: se um arquivo passar do que está anotado, a guarda falha.
 * Quando cair, a guarda avisa e `--anotar` regrava o arquivo com os números novos.
 *
 *   node scripts/guarda-visual.mjs          confere
 *   node scripts/guarda-visual.mjs --anotar grava a lista de exceções de novo
 */
import { readFileSync, writeFileSync, readdirSync, statSync, existsSync } from "node:fs";
import { join, relative, sep } from "node:path";
import { fileURLToPath } from "node:url";

const RAIZ = join(fileURLToPath(new URL(".", import.meta.url)), "..");
const FONTE = join(RAIZ, "src");
/* A escala do aplicativo é a da 0.7.0: tamanhos de texto e alturas em ui/escala.css,
   raios e espaços em neo.css. A escala do desenho IGNIS (escala-ignis.css) vale só na vitrine. */
const ESCALAS = [join(FONTE, "ui", "escala.css"), join(FONTE, "neo.css")];
const LISTA = join(RAIZ, "scripts", "guarda-visual.excecoes.json");
const ANOTAR = process.argv.includes("--anotar");

/** Arquivos que definem a própria escala e os próprios temas: é ali que cor e medida moram. */
const DONOS = [
  "src/ui/escala-ignis.css",
  "src/ui/escala.css",
  "src/neo.css",
  "src/git/medidas.css",
  "src/themes.ts",
  "src/temaIgnis.ts",
];

/* ---------- escala ---------- */

function medidasPermitidas() {
  const valores = new Set([0, 1, 2, 100]);
  for (const arquivo of ESCALAS) {
    const texto = readFileSync(arquivo, "utf8");
    for (const achado of texto.matchAll(/(-?\d+(?:\.\d+)?)px/g)) valores.add(Number(achado[1]));
  }
  return valores;
}

/* ---------- varredura ---------- */

function arquivos(dir, achados = []) {
  for (const nome of readdirSync(dir)) {
    if (nome === "node_modules" || nome === "assets" || nome.startsWith(".")) continue;
    const caminho = join(dir, nome);
    if (statSync(caminho).isDirectory()) arquivos(caminho, achados);
    else if (/\.(tsx?|css)$/.test(nome)) achados.push(caminho);
  }
  return achados;
}

/** Tira comentários e textos entre aspas, para não acusar o que é só palavra. */
function semRuido(texto) {
  return texto
    .replace(/\/\*[\s\S]*?\*\//g, " ")
    .replace(/(^|[^:])\/\/[^\n]*/g, "$1 ");
}

/** Quem desenha com SVG algo que não é ícone: gráfico, grafo, onda do menu, logo e rostos. */
const DESENHOS = [
  "src/ArvoreAmbiente.tsx",
  "src/ArvoreGit.tsx",
  "src/BotAvatar.tsx",
  "src/Marca.tsx",
  "src/Mascote.tsx",
  "src/git/Grafo.tsx",
  "src/Onda.tsx",
  "src/UsagePanel.tsx",
  "src/quadros/Itens.tsx",
  "src/quadros/Ligacoes.tsx",
  "src/quadros/Tela.tsx",
  "src/ui/CaixaDeMarcar.tsx",
  "src/ui/Icone.tsx",
];

const REGRAS = [
  {
    id: "icone-solto",
    conta(texto, rel) {
      return DESENHOS.includes(rel) ? [] : [...texto.matchAll(/<svg\b/g)].map((a) => a[0]);
    },
    recado: "svg solto; ícone é <Icone nome=\"...\" />, de src/ui",
  },
  {
    id: "controle-cru",
    conta(texto, rel) {
      if (rel.startsWith("src/ui/")) return [];
      return [...texto.matchAll(/<(button|input|select|textarea)[\s>]/g)].map((a) => a[1]);
    },
    recado: "controle cru fora de src/ui; use o componente de src/ui",
  },
  {
    id: "cor-na-mao",
    conta(texto, rel) {
      if (DONOS.includes(rel)) return [];
      const achados = [];
      for (const a of texto.matchAll(/#[0-9a-fA-F]{3,8}\b/g)) {
        // #0 de um id ou de uma âncora não é cor; cor tem 3, 4, 6 ou 8 dígitos.
        if ([4, 5, 7, 9].includes(a[0].length)) achados.push(a[0]);
      }
      for (const a of texto.matchAll(/\b(?:rgba?|hsla?)\(/g)) achados.push(a[0]);
      return achados;
    },
    recado: "cor escrita na mão; use var(--...) do tema",
  },
  {
    id: "medida-fora-da-escala",
    conta(texto, rel, permitidas) {
      if (DONOS.includes(rel)) return [];
      const achados = [];
      for (const a of texto.matchAll(/(-?\d+(?:\.\d+)?)px/g)) {
        if (!permitidas.has(Number(a[1]))) achados.push(a[0]);
      }
      return achados;
    },
    recado: "medida fora da escala de ui/escala.css e neo.css",
  },
];

/* ---------- conferência ---------- */

const permitidas = medidasPermitidas();
const anotadas = existsSync(LISTA) ? JSON.parse(readFileSync(LISTA, "utf8")).excecoes ?? {} : {};
const agora = {};
const exemplos = {};

for (const caminho of arquivos(FONTE)) {
  const rel = relative(RAIZ, caminho).split(sep).join("/");
  const texto = semRuido(readFileSync(caminho, "utf8"));
  for (const regra of REGRAS) {
    const achados = regra.conta(texto, rel, permitidas);
    if (!achados.length) continue;
    const chave = `${rel}::${regra.id}`;
    agora[chave] = achados.length;
    exemplos[chave] = [...new Set(achados)].slice(0, 4).join(", ");
  }
}

if (ANOTAR) {
  const ordenado = Object.fromEntries(Object.entries(agora).sort(([a], [b]) => a.localeCompare(b)));
  writeFileSync(
    LISTA,
    JSON.stringify(
      {
        leiame:
          "O que já existia antes da guarda. Chave: caminho::regra, valor: quantas ocorrências. " +
          "Esses números só podem cair. Arquivo novo não entra aqui: nasce limpo.",
        excecoes: ordenado,
      },
      null,
      2,
    ) + "\n",
  );
  console.log(`anotadas ${Object.keys(ordenado).length} exceções em ${relative(RAIZ, LISTA)}`);
  process.exit(0);
}

const falhas = [];
const folgas = [];
for (const [chave, quantas] of Object.entries(agora)) {
  const limite = anotadas[chave] ?? 0;
  if (quantas > limite) {
    const [arquivo, id] = chave.split("::");
    const regra = REGRAS.find((r) => r.id === id);
    falhas.push(`${arquivo}: ${quantas} de "${regra.recado}" (anotado: ${limite}) — ex.: ${exemplos[chave]}`);
  } else if (quantas < limite) {
    folgas.push(`${chave}: ${quantas} < ${limite}`);
  }
}
for (const chave of Object.keys(anotadas)) {
  if (!(chave in agora)) folgas.push(`${chave}: 0, pode sair da lista`);
}

if (folgas.length) {
  console.log(`guarda visual: ${folgas.length} exceção(ões) encolheram. Rode --anotar para baixar o limite:`);
  for (const f of folgas) console.log(`  ${f}`);
}
if (falhas.length) {
  console.error(`\nguarda visual: ${falhas.length} problema(s)`);
  for (const f of falhas) console.error(`  ${f}`);
  process.exit(1);
}
console.log("guarda visual: tudo dentro do combinado");
