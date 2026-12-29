#!/usr/bin/env node
// Prepara a marca IGNIS para a interface: recortes do planeta e da gravura em .webp pequeno,
// e o nome IGNIS em dados de caminho vindos do SVG (nada de fonte baixada da internet).
//
// Saída: src/assets/marca/planeta-{32,64,128,256}.webp
//        src/assets/marca/gravura-{32,64,128,256}.webp
//        src/assets/marca/nomeIgnis.ts
//
// O recorte deixa o disco com a mesma fração da caixa nos dois desenhos (89,3 %), para que
// `<Planeta tamanho={22} />` dê o mesmo tamanho ótico no fundo escuro e no claro.
//
// O brilho em volta do planeta chegava com cor até a beirada do recorte e aparecia como um
// quadrado no fundo escuro. Por isso o alfa some num anel entre a beirada do disco e a da caixa:
// o desenho é o mesmo, só a borda do brilho esmaece.
//
// Precisa do cwebp (brew install webp). Uso: node scripts/gerar-marca.mjs

import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { esmaecerBorda, gravarWebp, lerImagem, recortar, redimensionar } from "./lib/imagem.mjs";

const RAIZ = dirname(dirname(fileURLToPath(import.meta.url)));
const MARCA = join(RAIZ, "..", "ignis-design", "marca");
const DESTINO = join(RAIZ, "src", "assets", "marca");

export const TAMANHOS = [32, 64, 128, 256];
const FRACAO_DISCO = 0.893; // disco dentro da caixa recortada
// Onde o brilho acaba, em fração do lado da caixa. Um pouco antes da beirada: no recorte de
// 32 px, o último ponto já cobre dali até a borda, e assim ele sai transparente de verdade.
const FIM_DO_BRILHO = 0.485;

// Disco de cada desenho, medido nos arquivos originais.
const DESENHOS = [
  { nome: "planeta", arquivo: "planeta.webp", centro: 849.5, disco: 1268 },
  { nome: "gravura", arquivo: "gravura-fundo-claro.webp", centro: 450, disco: 884 },
];

function gerarImagens() {
  mkdirSync(DESTINO, { recursive: true });
  for (const d of DESENHOS) {
    const img = lerImagem(join(MARCA, d.arquivo));
    const caixa = Math.round(d.disco / FRACAO_DISCO);
    const corte = esmaecerBorda(
      recortar(img, Math.round(d.centro - caixa / 2), Math.round(d.centro - caixa / 2), caixa, caixa),
      FRACAO_DISCO / 2,
      FIM_DO_BRILHO,
    );
    for (const n of TAMANHOS) {
      const saida = join(DESTINO, `${d.nome}-${n}.webp`);
      if (!gravarWebp(saida, redimensionar(corte, n), n <= 64 ? 92 : 86)) {
        throw new Error("cwebp não encontrado: instale com `brew install webp`.");
      }
    }
  }
}

function gerarNome() {
  const svg = readFileSync(join(MARCA, "nome-ignis.svg"), "utf8");
  const viewBox = /viewBox="([^"]+)"/.exec(svg)[1];
  const escala = /<g[^>]*transform="([^"]+)"/.exec(svg)[1];
  const caminhos = [...svg.matchAll(/<path transform="translate\(([^)]+)\)" d="([^"]+)"/g)].map(([, t, d]) => ({ t, d }));
  if (caminhos.length === 0) throw new Error("Nenhum caminho encontrado no SVG do nome.");
  const corpo = caminhos.map((c) => `  { t: "${c.t}", d: "${c.d}" },`).join("\n");
  const texto = `// Gerado por scripts/gerar-marca.mjs a partir de ignis-design/marca/nome-ignis.svg. Não edite à mão.
// São as letras IGNIS em contornos; o componente da marca desenha com a cor do texto (currentColor).

export const NOME_VIEWBOX = "${viewBox}";
export const NOME_ESCALA = "${escala}";
export const NOME_LETRAS: { t: string; d: string }[] = [
${corpo}
];
`;
  writeFileSync(join(DESTINO, "nomeIgnis.ts"), texto);
  return caminhos.length;
}

if (process.argv[1] && process.argv[1].endsWith("gerar-marca.mjs")) {
  gerarImagens();
  const n = gerarNome();
  console.log(`Marca gravada em ${DESTINO}: ${DESENHOS.length * TAMANHOS.length} imagens e o nome em ${n} letras.`);
}
