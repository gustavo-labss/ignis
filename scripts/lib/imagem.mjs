// Imagem sem dependência: lê PNG (8 bits, RGB/RGBA, sem entrelaçar), redimensiona por área,
// compõe, recorta, grava PNG, ICO e ICNS. O que vem em .webp passa antes pelo `sips` do macOS.
import { execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { deflateSync, inflateSync } from "node:zlib";

/** Imagem = { w, h, px } com px em RGBA, 4 bytes por ponto. */

export function lerPng(caminho) {
  const buf = readFileSync(caminho);
  if (buf.readUInt32BE(0) !== 0x89504e47) throw new Error(`${caminho}: não é PNG`);
  let i = 8;
  let w = 0, h = 0, bits = 0, tipo = 0, entrelaca = 0;
  const partes = [];
  let paleta = null;
  while (i < buf.length) {
    const tam = buf.readUInt32BE(i);
    const nome = buf.toString("latin1", i + 4, i + 8);
    const dados = buf.subarray(i + 8, i + 8 + tam);
    if (nome === "IHDR") {
      w = dados.readUInt32BE(0);
      h = dados.readUInt32BE(4);
      bits = dados[8];
      tipo = dados[9];
      entrelaca = dados[12];
    } else if (nome === "PLTE") paleta = Buffer.from(dados);
    else if (nome === "IDAT") partes.push(dados);
    else if (nome === "IEND") break;
    i += 12 + tam;
  }
  if (bits !== 8 || entrelaca !== 0 || ![0, 2, 3, 6].includes(tipo)) {
    throw new Error(`${caminho}: PNG não suportado (bits ${bits}, tipo ${tipo}, entrelaçado ${entrelaca})`);
  }
  const canais = { 0: 1, 2: 3, 3: 1, 6: 4 }[tipo];
  const cru = inflateSync(Buffer.concat(partes));
  const linha = w * canais;
  const bruto = Buffer.alloc(h * linha);
  let p = 0;
  for (let y = 0; y < h; y++) {
    const filtro = cru[p++];
    const atual = bruto.subarray(y * linha, (y + 1) * linha);
    cru.copy(atual, 0, p, p + linha);
    p += linha;
    const acima = y > 0 ? bruto.subarray((y - 1) * linha, y * linha) : null;
    for (let x = 0; x < linha; x++) {
      const a = x >= canais ? atual[x - canais] : 0;
      const b = acima ? acima[x] : 0;
      const c = acima && x >= canais ? acima[x - canais] : 0;
      if (filtro === 1) atual[x] = (atual[x] + a) & 255;
      else if (filtro === 2) atual[x] = (atual[x] + b) & 255;
      else if (filtro === 3) atual[x] = (atual[x] + ((a + b) >> 1)) & 255;
      else if (filtro === 4) {
        const pp = a + b - c;
        const pa = Math.abs(pp - a), pb = Math.abs(pp - b), pc = Math.abs(pp - c);
        atual[x] = (atual[x] + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c)) & 255;
      }
    }
  }
  const px = new Uint8Array(w * h * 4);
  for (let n = 0; n < w * h; n++) {
    const o = n * 4;
    if (tipo === 6) {
      px[o] = bruto[n * 4];
      px[o + 1] = bruto[n * 4 + 1];
      px[o + 2] = bruto[n * 4 + 2];
      px[o + 3] = bruto[n * 4 + 3];
    } else if (tipo === 2) {
      px[o] = bruto[n * 3];
      px[o + 1] = bruto[n * 3 + 1];
      px[o + 2] = bruto[n * 3 + 2];
      px[o + 3] = 255;
    } else if (tipo === 0) {
      px[o] = px[o + 1] = px[o + 2] = bruto[n];
      px[o + 3] = 255;
    } else {
      const k = bruto[n] * 3;
      px[o] = paleta[k];
      px[o + 1] = paleta[k + 1];
      px[o + 2] = paleta[k + 2];
      px[o + 3] = 255;
    }
  }
  return { w, h, px };
}

/** Abre .webp (ou qualquer formato que o sips leia) convertendo para PNG numa pasta temporária. */
export function lerImagem(caminho) {
  if (caminho.toLowerCase().endsWith(".png")) return lerPng(caminho);
  const destino = join(mkdtempSync(join(tmpdir(), "ignis-img-")), "fonte.png");
  execFileSync("/usr/bin/sips", ["-s", "format", "png", caminho, "--out", destino], { stdio: "ignore" });
  return lerPng(destino);
}

export function novo(w, h, cor = [0, 0, 0, 0]) {
  const px = new Uint8Array(w * h * 4);
  for (let i = 0; i < w * h; i++) px.set(cor, i * 4);
  return { w, h, px };
}

export function copiar(img) {
  return { w: img.w, h: img.h, px: new Uint8Array(img.px) };
}

/** Redimensiona pela média da área coberta, com alfa pré-multiplicado (não suja a borda). */
export function redimensionar(img, nw, nh = nw) {
  const { w, h, px } = img;
  const out = new Uint8Array(nw * nh * 4);
  const ex = w / nw;
  const ey = h / nh;
  for (let y = 0; y < nh; y++) {
    const y0 = y * ey, y1 = (y + 1) * ey;
    for (let x = 0; x < nw; x++) {
      const x0 = x * ex, x1 = (x + 1) * ex;
      let r = 0, g = 0, b = 0, a = 0, peso = 0;
      for (let sy = Math.floor(y0); sy < Math.min(h, Math.ceil(y1)); sy++) {
        const fy = Math.min(y1, sy + 1) - Math.max(y0, sy);
        for (let sx = Math.floor(x0); sx < Math.min(w, Math.ceil(x1)); sx++) {
          const f = (Math.min(x1, sx + 1) - Math.max(x0, sx)) * fy;
          const p = (sy * w + sx) * 4;
          const al = px[p + 3] / 255;
          r += px[p] * al * f;
          g += px[p + 1] * al * f;
          b += px[p + 2] * al * f;
          a += px[p + 3] * f;
          peso += f;
        }
      }
      const o = (y * nw + x) * 4;
      const am = a / peso;
      const al = am / 255;
      out[o] = al > 0 ? Math.round(r / peso / al) : 0;
      out[o + 1] = al > 0 ? Math.round(g / peso / al) : 0;
      out[o + 2] = al > 0 ? Math.round(b / peso / al) : 0;
      out[o + 3] = Math.round(am);
    }
  }
  return { w: nw, h: nh, px: out };
}

/** Desenha `src` sobre `base` em (dx, dy). Altera e devolve `base`. */
export function compor(base, src, dx, dy) {
  for (let y = 0; y < src.h; y++) {
    const by = y + dy;
    if (by < 0 || by >= base.h) continue;
    for (let x = 0; x < src.w; x++) {
      const bx = x + dx;
      if (bx < 0 || bx >= base.w) continue;
      const s = (y * src.w + x) * 4;
      const sa = src.px[s + 3] / 255;
      if (sa === 0) continue;
      const b = (by * base.w + bx) * 4;
      const ba = base.px[b + 3] / 255;
      const oa = sa + ba * (1 - sa);
      for (let c = 0; c < 3; c++) base.px[b + c] = Math.round((src.px[s + c] * sa + base.px[b + c] * ba * (1 - sa)) / oa);
      base.px[b + 3] = Math.round(oa * 255);
    }
  }
  return base;
}

/** Recorta; o que ficar fora da origem vira transparente. */
export function recortar(img, x0, y0, w, h) {
  const out = novo(w, h);
  for (let y = 0; y < h; y++) {
    const sy = y + y0;
    if (sy < 0 || sy >= img.h) continue;
    for (let x = 0; x < w; x++) {
      const sx = x + x0;
      if (sx < 0 || sx >= img.w) continue;
      const s = (sy * img.w + sx) * 4;
      out.px.set(img.px.subarray(s, s + 4), (y * w + x) * 4);
    }
  }
  return out;
}

/**
 * Esmaece o alfa num anel, para a imagem não terminar num corte reto.
 * `inicio` e `fim` são frações do lado da caixa, medidas do centro: até `inicio` nada muda,
 * em `fim` o alfa chega a zero, e no meio a passagem é suave (smoothstep). Não redesenha nada:
 * só multiplica o alfa que já existe.
 */
export function esmaecerBorda(img, inicio, fim) {
  const cx = (img.w - 1) / 2;
  const cy = (img.h - 1) / 2;
  const r0 = inicio * img.w;
  const r1 = fim * img.w;
  for (let y = 0; y < img.h; y++) {
    for (let x = 0; x < img.w; x++) {
      const r = Math.hypot(x - cx, y - cy);
      if (r <= r0) continue;
      const t = Math.min(1, (r - r0) / (r1 - r0));
      const fator = 1 - t * t * (3 - 2 * t);
      const i = (y * img.w + x) * 4 + 3;
      img.px[i] = Math.round(img.px[i] * fator);
    }
  }
  return img;
}

function crc32(buf) {
  let c = ~0;
  for (let i = 0; i < buf.length; i++) {
    c ^= buf[i];
    for (let k = 0; k < 8; k++) c = (c >>> 1) ^ (0xedb88320 & -(c & 1));
  }
  return ~c >>> 0;
}

function bloco(tipo, dados) {
  const corpo = Buffer.concat([Buffer.from(tipo, "latin1"), dados]);
  const tam = Buffer.alloc(4);
  tam.writeUInt32BE(dados.length);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(corpo));
  return Buffer.concat([tam, corpo, crc]);
}

/** Escolhe, para cada linha, o filtro PNG que deixa os bytes mais parecidos (comprime melhor). */
function filtrarLinhas(w, h, px) {
  const larg = w * 4;
  const linhas = Buffer.alloc(h * (larg + 1));
  const tentativa = Buffer.alloc(larg);
  let anterior = Buffer.alloc(larg);
  for (let y = 0; y < h; y++) {
    const atual = Buffer.from(px.buffer, px.byteOffset + y * larg, larg);
    let melhor = { tipo: 0, soma: Infinity, dados: null };
    for (let tipo = 0; tipo <= 4; tipo++) {
      let soma = 0;
      for (let x = 0; x < larg; x++) {
        const a = x >= 4 ? atual[x - 4] : 0;
        const b = anterior[x];
        const c = x >= 4 ? anterior[x - 4] : 0;
        let v;
        if (tipo === 0) v = atual[x];
        else if (tipo === 1) v = atual[x] - a;
        else if (tipo === 2) v = atual[x] - b;
        else if (tipo === 3) v = atual[x] - ((a + b) >> 1);
        else {
          const p = a + b - c;
          const pa = Math.abs(p - a), pb = Math.abs(p - b), pc = Math.abs(p - c);
          v = atual[x] - (pa <= pb && pa <= pc ? a : pb <= pc ? b : c);
        }
        tentativa[x] = v & 255;
        soma += Math.min(tentativa[x], 256 - tentativa[x]);
      }
      if (soma < melhor.soma) melhor = { tipo, soma, dados: Buffer.from(tentativa) };
    }
    linhas[y * (larg + 1)] = melhor.tipo;
    melhor.dados.copy(linhas, y * (larg + 1) + 1);
    anterior = atual;
  }
  return linhas;
}

export function pngBuffer(img) {
  const { w, h, px } = img;
  const linhas = filtrarLinhas(w, h, px);
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 6;
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    bloco("IHDR", ihdr),
    bloco("IDAT", deflateSync(linhas, { level: 9 })),
    bloco("IEND", Buffer.alloc(0)),
  ]);
}

export function gravarPng(caminho, img) {
  writeFileSync(caminho, pngBuffer(img));
}

/** ICO com PNG dentro de cada entrada (o mesmo formato que o Tauri gera). */
export function gravarIco(caminho, imgs) {
  const pngs = imgs.map(pngBuffer);
  const cab = Buffer.alloc(6 + 16 * imgs.length);
  cab.writeUInt16LE(1, 2);
  cab.writeUInt16LE(imgs.length, 4);
  let desloc = cab.length;
  imgs.forEach((img, i) => {
    const o = 6 + 16 * i;
    cab[o] = img.w >= 256 ? 0 : img.w;
    cab[o + 1] = img.h >= 256 ? 0 : img.h;
    cab.writeUInt16LE(1, o + 4);
    cab.writeUInt16LE(32, o + 6);
    cab.writeUInt32LE(pngs[i].length, o + 8);
    cab.writeUInt32LE(desloc, o + 12);
    desloc += pngs[i].length;
  });
  writeFileSync(caminho, Buffer.concat([cab, ...pngs]));
}

/**
 * Os tamanhos pequenos do .icns (ic04 e ic05) vão em ARGB, como o iconutil grava: um canal de cada
 * vez, em trechos sem compressão de até 128 bytes (o byte da frente é o tamanho menos um).
 */
function argbBuffer({ w, h, px }) {
  const partes = [Buffer.from("ARGB", "latin1")];
  for (const canal of [3, 0, 1, 2]) {
    const dados = Buffer.from({ length: w * h }, (_, i) => px[i * 4 + canal]);
    for (let i = 0; i < dados.length; i += 128) {
      const trecho = dados.subarray(i, i + 128);
      partes.push(Buffer.from([trecho.length - 1]), trecho);
    }
  }
  return Buffer.concat(partes);
}

/** ICNS do macOS, sem o iconutil: recebe pares [tipo, imagem]. */
export function gravarIcns(caminho, entradas) {
  const cabecalho = (tipo, tamanho) => {
    const b = Buffer.alloc(8);
    b.write(tipo, 0, "latin1");
    b.writeUInt32BE(tamanho, 4);
    return b;
  };
  const partes = entradas.map(([tipo, img]) => {
    const dados = tipo === "ic04" || tipo === "ic05" ? argbBuffer(img) : pngBuffer(img);
    return Buffer.concat([cabecalho(tipo, dados.length + 8), dados]);
  });
  const corpo = Buffer.concat(partes);
  writeFileSync(caminho, Buffer.concat([cabecalho("icns", corpo.length + 8), corpo]));
}

/** Grava .webp com o cwebp, quando existir; devolve false se não houver. */
export function gravarWebp(caminho, img, qualidade = 88) {
  const tmp = join(mkdtempSync(join(tmpdir(), "ignis-webp-")), "fonte.png");
  gravarPng(tmp, img);
  for (const bin of ["/opt/homebrew/bin/cwebp", "/usr/local/bin/cwebp"]) {
    try {
      execFileSync(bin, ["-quiet", "-q", String(qualidade), "-alpha_q", "100", tmp, "-o", caminho], { stdio: "ignore" });
      return true;
    } catch {
      // tenta o próximo caminho
    }
  }
  return false;
}
