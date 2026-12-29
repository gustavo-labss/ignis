#!/usr/bin/env node
/**
 * Junta as fotos da entrega numa imagem só, de cima para baixo, sobre fundo escuro.
 *
 *   node scripts/montar-entrega.mjs saida.png parte1.png parte2.png ...
 *
 * Sem dependência: usa o mesmo kit de imagem dos ícones.
 */
import { lerImagem, novo, compor, gravarPng, redimensionar } from "./lib/imagem.mjs";

const [saida, ...partes] = process.argv.slice(2);
if (!saida || !partes.length) {
  console.error("uso: node scripts/montar-entrega.mjs saida.png parte1.png [parte2.png ...]");
  process.exit(1);
}

const FUNDO = [16, 16, 16, 255];
const FOLGA = 24;

const imagens = partes.map((p) => lerImagem(p));
const largura = Math.max(...imagens.map((i) => i.w)) + FOLGA * 2;
const escalados = imagens.map((i) => (i.w > largura - FOLGA * 2 ? redimensionar(i, largura - FOLGA * 2) : i));
const altura = escalados.reduce((soma, i) => soma + i.h + FOLGA, FOLGA);

const folha = novo(largura, altura, FUNDO);
let y = FOLGA;
for (const img of escalados) {
  compor(folha, img, Math.round((largura - img.w) / 2), y);
  y += img.h + FOLGA;
}
gravarPng(saida, folha);
console.log(`${saida}: ${largura}x${altura}`);
