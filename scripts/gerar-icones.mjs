#!/usr/bin/env node
// Gera os ícones do aplicativo (src-tauri/icons): a engrenagem calma, parada, sobre uma placa escura.
//
// A figura é a do próprio componente (src/ui/ignis-engrenagem.js), desenhada no Chrome ou no Edge
// já instalado. Nada é redesenhado aqui. Até 32 px usa o desenho de ícone pequeno, com a cara maior.
//
// Margem: a placa não encosta na borda do arquivo. Ela ocupa a mesma área visível da 0.7.0,
// medida ponto a ponto: 414 de 512 (margem de 9,6 % de cada lado), e o mesmo no 1024 e nos
// tamanhos do Windows. Fora da placa, tudo transparente. No macOS isso importa: o sistema
// desenha sombra em volta do ícone e corta quem vai até a borda.
//
// Fora do Mac saem os PNG e o .ico; o .icns precisa do iconutil.
// Uso: node scripts/gerar-icones.mjs [--conferir]
//   --conferir  só mostra o que mudaria e grava a tira de conferência em /tmp.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { acharChrome } from "./lib/chrome.mjs";
import { compor, gravarIco, gravarPng, lerPng, novo, redimensionar } from "./lib/imagem.mjs";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const DESTINO = join(RAIZ, "src-tauri", "icons");
const conferir = process.argv.includes("--conferir");

const FUNDO = [5, 7, 13]; // #05070D, o fundo mais profundo do tema
const PEQUENO = 32; // até aqui, a cara maior
const FRACAO_PLACA = 414 / 512; // área visível da 0.7.0, medida ponto a ponto
const CANTO = 0.2237; // raio do canto, em fração do lado da placa

/** A engrenagem parada, em dois desenhos: o grande (1024 px) e o de ícone pequeno (56 px). */
function desenhar() {
  const tmp = mkdtempSync(join(tmpdir(), "ignis-icone-"));
  const componente = readFileSync(join(RAIZ, "src", "ui", "ignis-engrenagem.js"), "utf8").replace(/^export /gm, "");
  const pagina = join(tmp, "icone.html");
  writeFileSync(
    pagina,
    `<meta charset="utf-8"><body><pre id="saida"></pre><script>${componente}
if (document.createElement("canvas").getContext("webgl")) {
  document.getElementById("saida").textContent = [512, 28].map((largura) => {
    const e = document.createElement("ignis-engrenagem");
    e.setAttribute("estado", "parado");
    e.setAttribute("sem-sombra", "");
    e.style.width = largura + "px";
    document.body.append(e);
    e._draw(true);
    return e.shadowRoot.querySelector("canvas").toDataURL();
  }).join(" ");
}
</script>`,
  );
  const dom = execFileSync(
    acharChrome(),
    ["--headless=new", `--user-data-dir=${join(tmp, "perfil")}`, "--force-device-scale-factor=2", "--dump-dom", pathToFileURL(pagina).href],
    { encoding: "utf8", maxBuffer: 64 * 1024 * 1024, timeout: 60000, stdio: ["ignore", "pipe", "ignore"] },
  );
  const figuras = [...dom.matchAll(/data:image\/png;base64,([A-Za-z0-9+/=]+)/g)].slice(-2);
  if (figuras.length !== 2) throw new Error("O navegador não desenhou a engrenagem (precisa de WebGL).");
  const imagens = figuras.map(([, dados], i) => {
    const arquivo = join(tmp, `figura-${i}.png`);
    writeFileSync(arquivo, Buffer.from(dados, "base64"));
    return lerPng(arquivo);
  });
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  return { grande: imagens[0], pequena: imagens[1] };
}

/** Quadrado de cantos redondos, com a borda suavizada. */
function placa(lado) {
  const img = novo(lado, lado);
  const r = lado * CANTO;
  for (let y = 0; y < lado; y++) {
    for (let x = 0; x < lado; x++) {
      const dx = Math.max(r - x - 0.5, x + 0.5 - (lado - r), 0);
      const dy = Math.max(r - y - 0.5, y + 0.5 - (lado - r), 0);
      const alfa = Math.max(0, Math.min(1, r - Math.hypot(dx, dy) + 0.5));
      img.px.set([...FUNDO, Math.round(alfa * 255)], (y * lado + x) * 4);
    }
  }
  return img;
}

/** Ícone no tamanho de arquivo pedido: placa centrada, com a margem transparente. */
function iconeEm(caixa, figuras) {
  const lado = Math.round(caixa * FRACAO_PLACA);
  const canto = Math.round((caixa - lado) / 2);
  const figura = redimensionar(caixa <= PEQUENO ? figuras.pequena : figuras.grande, lado);
  return compor(novo(caixa, caixa), compor(placa(lado), figura, 0, 0), canto, canto);
}

const PNGS = {
  "32x32.png": 32,
  "128x128.png": 128,
  "128x128@2x.png": 256,
  "icon.png": 512,
  "StoreLogo.png": 50,
  "Square30x30Logo.png": 30,
  "Square44x44Logo.png": 44,
  "Square71x71Logo.png": 71,
  "Square89x89Logo.png": 89,
  "Square107x107Logo.png": 107,
  "Square142x142Logo.png": 142,
  "Square150x150Logo.png": 150,
  "Square284x284Logo.png": 284,
  "Square310x310Logo.png": 310,
};
const ICNS = [16, 32, 32, 64, 128, 256, 256, 512, 512, 1024];
const ICNS_NOMES = [
  "icon_16x16.png", "icon_16x16@2x.png", "icon_32x32.png", "icon_32x32@2x.png",
  "icon_128x128.png", "icon_128x128@2x.png", "icon_256x256.png", "icon_256x256@2x.png",
  "icon_512x512.png", "icon_512x512@2x.png",
];
const ICO = [16, 24, 32, 48, 64, 128, 256];

function principal() {
  const figuras = desenhar();
  const feitos = new Map();
  const pegar = (n) => {
    if (!feitos.has(n)) feitos.set(n, iconeEm(n, figuras));
    return feitos.get(n);
  };

  if (conferir) {
    const tira = novo(760, 180, [11, 18, 36, 255]);
    let x = 24;
    for (const n of [16, 32, 128, 512]) {
      const img = n > 128 ? redimensionar(pegar(n), 128) : pegar(n);
      compor(tira, img, x, 90 - Math.round(img.h / 2));
      x += img.w + 24;
    }
    const saida = join(tmpdir(), "ignis-icones-16-32-128-512.png");
    gravarPng(saida, tira);
    console.log(`Tira de conferência: ${saida}`);
    console.log(`Gravaria em ${DESTINO}: ${Object.keys(PNGS).join(", ")}, icon.icns, icon.ico`);
    return;
  }

  mkdirSync(DESTINO, { recursive: true });
  for (const [nome, lado] of Object.entries(PNGS)) gravarPng(join(DESTINO, nome), pegar(lado));

  gravarIco(join(DESTINO, "icon.ico"), ICO.map(pegar));
  if (process.platform !== "darwin") return console.log("PNG e .ico gravados. O icon.icns só sai num Mac: rode lá também.");

  // .icns pelo iconutil do macOS, a partir de uma pasta .iconset.
  const tmp = mkdtempSync(join(tmpdir(), "ignis-iconset-"));
  const pasta = join(tmp, "icon.iconset");
  mkdirSync(pasta);
  ICNS.forEach((lado, i) => gravarPng(join(pasta, ICNS_NOMES[i]), pegar(lado)));
  execFileSync("/usr/bin/iconutil", ["-c", "icns", pasta, "-o", join(DESTINO, "icon.icns")]);
  rmSync(tmp, { recursive: true, force: true });

  console.log(`Ícones gravados em ${DESTINO}.`);
}

principal();
