#!/usr/bin/env node
// Gera os ícones do aplicativo (src-tauri/icons): o losango do IGNIS parado, sem placa nem fundo.
//
// A figura é a do próprio componente (src/ui/ignis-losango.js), fotografada no Chrome ou no Edge
// já instalado, com o movimento desligado e o fundo transparente. Nada é redesenhado aqui.
//
// ATENÇÃO: os ícones que estão em src-tauri/icons continuam sendo os da engrenagem. A troca do
// losango não os regerou de propósito: o ícone do aplicativo só muda com o Gustavo aprovando
// uma proposta do desenho (ignis-design/preto-e-branco). Este script é o caminho quando for a hora.
//
// Margem: o losango não encosta na borda do arquivo. Ele ocupa a mesma área visível da 0.7.0,
// medida ponto a ponto: 414 de 512 (margem de 9,6 % de cada lado), e o mesmo no 1024 e nos
// tamanhos do Windows. Fora dela, tudo transparente. No macOS isso importa: o sistema desenha
// sombra em volta do ícone e corta quem vai até a borda.
//
// Os PNG, o .ico e o .icns saem em qualquer sistema.
// Uso: node scripts/gerar-icones.mjs [--conferir]
//   --conferir  não grava os ícones: só a tira de conferência, na pasta temporária.

import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { acharChrome } from "./lib/chrome.mjs";
import { compor, gravarIcns, gravarIco, gravarPng, lerPng, novo, recortar, redimensionar } from "./lib/imagem.mjs";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const DESTINO = join(RAIZ, "src-tauri", "icons");
const conferir = process.argv.includes("--conferir");

const FRACAO = 414 / 512; // área visível da 0.7.0, medida ponto a ponto
const FOTO = 1024;

/** O losango parado, fotografado em FOTO x FOTO. */
function desenhar() {
  const tmp = mkdtempSync(join(tmpdir(), "ignis-icone-"));
  const componente = readFileSync(join(RAIZ, "src", "ui", "ignis-losango.js"), "utf8").replace(/^export /gm, "");
  const pagina = join(tmp, "icone.html");
  const foto = join(tmp, "foto.png");
  // Fora do aplicativo não há tema: o branco é a cor do losango, como em fundo escuro.
  writeFileSync(
    pagina,
    `<meta charset="utf-8"><style>html,body{margin:0;background:transparent}ignis-losango{display:block;width:${FOTO}px;color:#fff}</style>
<ignis-losango estado="esperando" tamanho="${FOTO}"></ignis-losango><script>${componente}</script>`,
  );
  execFileSync(
    acharChrome(),
    [
      "--headless=new", `--user-data-dir=${join(tmp, "perfil")}`, "--force-device-scale-factor=1", "--force-prefers-reduced-motion",
      "--default-background-color=00000000", "--hide-scrollbars", `--window-size=${FOTO},${FOTO}`, `--screenshot=${foto}`, pathToFileURL(pagina).href,
    ],
    { timeout: 60000, stdio: "ignore" },
  );
  const imagem = lerPng(foto);
  rmSync(tmp, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
  if (imagem.px[3] !== 0) throw new Error("A foto saiu com fundo: o navegador não respeitou a transparência.");
  return imagem;
}

/** O quadrado justo em volta do que foi desenhado, com a figura no meio. */
function aparar(img) {
  let x0 = img.w, y0 = img.h, x1 = 0, y1 = 0;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      if (img.px[(y * img.w + x) * 4 + 3] <= 8) continue;
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x + 1);
      y1 = Math.max(y1, y + 1);
    }
  }
  const lado = Math.max(x1 - x0, y1 - y0);
  return recortar(img, Math.round((x0 + x1 - lado) / 2), Math.round((y0 + y1 - lado) / 2), lado, lado);
}

/** Ícone no tamanho de arquivo pedido: o losango centrado, com a margem transparente. */
function iconeEm(caixa, figura) {
  const lado = Math.round(caixa * FRACAO);
  const canto = Math.round((caixa - lado) / 2);
  return compor(novo(caixa, caixa), redimensionar(figura, lado), canto, canto);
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
/** Cada entrada do .icns e o lado dela, em pontos da tela (os "@2x" repetem o dobro). */
const ICNS = {
  ic04: 16, ic11: 32, ic05: 32, ic12: 64, ic07: 128,
  ic13: 256, ic08: 256, ic14: 512, ic09: 512, ic10: 1024,
};
const ICO = [16, 24, 32, 48, 64, 128, 256];

function principal() {
  const figura = aparar(desenhar());
  const feitos = new Map();
  const pegar = (n) => {
    if (!feitos.has(n)) feitos.set(n, iconeEm(n, figura));
    return feitos.get(n);
  };

  if (conferir) {
    // A mesma fila em fundo escuro e em claro: sem placa, o losango tem que aparecer nos dois.
    const tira = novo(760, 360, [11, 18, 36, 255]);
    compor(tira, novo(760, 180, [243, 243, 243, 255]), 0, 180);
    let x = 24;
    for (const n of [16, 32, 128, 512]) {
      const img = n > 128 ? redimensionar(pegar(n), 128) : pegar(n);
      for (const y of [90, 270]) compor(tira, img, x, y - Math.round(img.h / 2));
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
  gravarIcns(join(DESTINO, "icon.icns"), Object.entries(ICNS).map(([tipo, lado]) => [tipo, pegar(lado)]));
  console.log(`Ícones gravados em ${DESTINO}.`);
}

principal();
