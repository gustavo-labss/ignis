// Cor real do fundo de um elemento, e se ela é clara ou escura.
//
// Serve a quem desenha por cima e precisa de contraste: o losango da marca no rodapé, o planeta
// da marca. A conta é a da WCAG, e a decisão é sempre pela COR, nunca pelo id do tema: assim
// vale para os temas claros e para os que o usuário criou, que o aplicativo não conhece.

/**
 * O ponto em que o contraste com branco empata com o contraste com preto. Acima disso, a cor é
 * clara e o que vai por cima tem de ser escuro.
 */
const MEIO = 0.1791;

/** Canal de 0..255 para a escala linear da WCAG. */
function canal(v: number): number {
  const x = v / 255;
  return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4;
}

/**
 * Os três canais de uma cor CSS, em 0..255, ou null se o formato não for conhecido.
 * Aceita o que sai do getComputedStyle (`rgb(...)` e `rgba(...)`, com vírgula ou espaço) e o
 * hexadecimal de três ou seis dígitos que os temas guardam.
 */
export function canaisDaCor(cor: string): [number, number, number] | null {
  const texto = cor.trim();
  const rgb = texto.match(/^rgba?\(([^)]+)\)$/i);
  if (rgb) {
    const partes = rgb[1].split(/[\s,/]+/).filter(Boolean).map(Number);
    if (partes.length < 3 || partes.slice(0, 3).some((n) => !Number.isFinite(n))) return null;
    return [partes[0], partes[1], partes[2]];
  }
  const cru = texto.replace("#", "");
  const hex = cru.length === 3 ? cru.replace(/./g, (c) => c + c) : cru.slice(0, 6);
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [parseInt(hex.slice(0, 2), 16), parseInt(hex.slice(2, 4), 16), parseInt(hex.slice(4, 6), 16)];
}

/** Quanto a cor é opaca (0 a 1). Cor sem alfa, ou de formato desconhecido, conta como opaca. */
function opacidade(cor: string): number {
  const rgb = cor.trim().match(/^rgba?\(([^)]+)\)$/i);
  if (!rgb) return 1;
  const partes = rgb[1].split(/[\s,/]+/).filter(Boolean);
  if (partes.length < 4) return 1;
  const a = Number(partes[3].endsWith("%") ? Number(partes[3].slice(0, -1)) / 100 : partes[3]);
  return Number.isFinite(a) ? a : 1;
}

/**
 * O fundo é claro? Mede o brilho pela regra da WCAG. Cor que não dá para ler conta como escura,
 * que é o fundo da maioria dos temas.
 */
export function fundoClaro(cor: string): boolean {
  const canais = canaisDaCor(cor);
  if (!canais) return false;
  const [r, g, b] = canais;
  return 0.2126 * canal(r) + 0.7152 * canal(g) + 0.0722 * canal(b) > MEIO;
}

/**
 * A cor que de fato aparece atrás do elemento. Sobe pelos pais até achar uma pintura que cubra
 * (o CSS deixa o fundo transparente em quase todo elemento, e aí quem pinta é alguém acima).
 */
export function corDeFundo(el: Element | null): string {
  for (let atual: Element | null = el; atual; atual = atual.parentElement) {
    const cor = getComputedStyle(atual).backgroundColor;
    if (cor && opacidade(cor) > 0.5) return cor;
  }
  return getComputedStyle(document.documentElement).backgroundColor || "";
}

/** Em que superfície o elemento está, pela cor que aparece atrás dele. */
export type Superficie = "escuro" | "claro";

/** A superfície onde o elemento está, agora. Quem acompanha trocas de tema é o useFundoDoElemento. */
export function superficieDe(el: Element | null): Superficie {
  return fundoClaro(corDeFundo(el)) ? "claro" : "escuro";
}
