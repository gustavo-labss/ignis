#!/usr/bin/env node
// Gera os ícones do aplicativo (src-tauri/icons) a partir da marca IGNIS.
//
// Fontes (ignis-design/marca):
//   icone-app-512.webp  ícone pronto, com a placa de cantos arredondados. Serve até 512 px.
//   planeta.webp        planeta de 1700 px, fundo transparente. Serve para compor o 1024.
//
// Enquadramento: no ícone pronto o disco do planeta tem 85,5 % do lado do quadrado e fica
// no centro, 1 % abaixo. O 1024 repete essa conta com o planeta grande, para não ampliar
// o arquivo de 512. Até 32 px o brilho em volta do disco é cortado e o contraste sobe um
// pouco, senão o ícone vira uma mancha clara. Nada é redesenhado.
//
// Margem: a placa não encosta na borda do arquivo. Ela ocupa a mesma área visível da 0.7.0,
// medida ponto a ponto: 414 de 512 (margem de 9,6 % de cada lado), e o mesmo no 1024 e nos
// tamanhos do Windows, que na 0.7.0 também usam essa fração. Fora da placa, tudo transparente.
// No macOS isso importa: o sistema desenha sombra em volta do ícone e corta quem vai até a borda.
//
// Uso: node scripts/gerar-icones.mjs [--conferir]
//   --conferir  só mostra o que mudaria e grava a tira de conferência em /tmp.

import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import {
  aplicarMascara, compor, contraste, firmarAlfa, gravarIco, gravarPng, lerImagem, novo, recortar, redimensionar,
} from "./lib/imagem.mjs";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const MARCA = join(RAIZ, "..", "ignis-design", "marca");
const DESTINO = join(RAIZ, "src-tauri", "icons");
const conferir = process.argv.includes("--conferir");

// Medidas tiradas do ícone pronto (ver scripts/lib/imagem.mjs para as ferramentas).
const FUNDO = [5, 7, 13, 255]; // #05070D, o fundo mais profundo do tema
const DISCO = { x: 216, y: 216, lado: 1268 }; // disco opaco dentro do planeta de 1700
const FRACAO_DISCO = 0.855; // parte do lado do quadrado ocupada pelo disco
const DESCIDA = 0.0098; // o disco fica um pouco abaixo do centro
const PEQUENO = 32; // até aqui, corta o brilho e levanta o contraste
const MARGEM_BRILHO = 0.08; // quanto do brilho fica, em fração do diâmetro
const FRACAO_PLACA = 414 / 512; // área visível da 0.7.0, medida ponto a ponto

const icone = lerImagem(join(MARCA, "icone-app-512.webp"));
const planeta = lerImagem(join(MARCA, "planeta.webp"));

/** Placa + planeta no mesmo enquadramento do ícone pronto, no tamanho pedido. */
function compor1024(lado) {
  const tam = Math.round((lado * FRACAO_DISCO * planeta.w) / DISCO.lado);
  const base = novo(lado, lado, FUNDO);
  const canto = Math.round((lado - tam) / 2);
  compor(base, redimensionar(planeta, tam), canto, canto + Math.round(lado * DESCIDA));
  return aplicarMascara(base, firmarAlfa(redimensionar(icone, lado), 3));
}

/** Tamanho pequeno: mesmo enquadramento, brilho cortado e contraste um pouco maior. */
function comporPequeno(lado, caixa) {
  const janela = Math.round(DISCO.lado * (1 + MARGEM_BRILHO));
  const folga = Math.round((janela - DISCO.lado) / 2);
  const corte = recortar(planeta, DISCO.x - folga, DISCO.y - folga, janela, janela);
  const alvo = Math.round((lado * FRACAO_DISCO * janela) / DISCO.lado);
  const base = novo(lado, lado, FUNDO);
  const canto = Math.round((lado - alvo) / 2);
  compor(base, redimensionar(corte, alvo), canto, canto + Math.round(lado * DESCIDA));
  contraste(base, caixa <= 16 ? 1.2 : 1.15);
  return aplicarMascara(base, redimensionar(icone, lado));
}

/** A placa, no tamanho que ela ocupa dentro do arquivo. */
function placaEm(lado, caixa) {
  if (lado > icone.w) return compor1024(lado);
  if (caixa <= PEQUENO) return comporPequeno(lado, caixa);
  return redimensionar(icone, lado);
}

/** Ícone no tamanho de arquivo pedido: placa centrada, com a margem transparente da 0.7.0. */
export function iconeEm(caixa) {
  const lado = Math.round(caixa * FRACAO_PLACA);
  const canto = Math.round((caixa - lado) / 2);
  return compor(novo(caixa, caixa), placaEm(lado, caixa), canto, canto);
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
  if (!existsSync(join(MARCA, "icone-app-512.webp"))) throw new Error(`Marca não encontrada em ${MARCA}`);
  const feitos = new Map();
  const pegar = (n) => {
    if (!feitos.has(n)) feitos.set(n, iconeEm(n));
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

  // .icns pelo iconutil do macOS, a partir de uma pasta .iconset.
  const tmp = mkdtempSync(join(tmpdir(), "ignis-iconset-"));
  const pasta = join(tmp, "icon.iconset");
  mkdirSync(pasta);
  ICNS.forEach((lado, i) => gravarPng(join(pasta, ICNS_NOMES[i]), pegar(lado)));
  execFileSync("/usr/bin/iconutil", ["-c", "icns", pasta, "-o", join(DESTINO, "icon.icns")]);
  rmSync(tmp, { recursive: true, force: true });

  gravarIco(join(DESTINO, "icon.ico"), ICO.map(pegar));
  console.log(`Ícones gravados em ${DESTINO}.`);
}

if (process.argv[1] && process.argv[1].endsWith("gerar-icones.mjs")) principal();
