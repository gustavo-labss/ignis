// O efeito do Dock do Mac: quanto cada ícone cresce conforme a distância do ponteiro. Sem tela.

/** Quanto cresce o ícone que está bem embaixo do ponteiro. */
export const MAIOR = 1.5;
/** Daqui em diante o ponteiro não mexe mais no ícone (px, de centro a ponteiro). */
export const ALCANCE = 140;

/** 1 é o tamanho normal. Cai suave do ponteiro até o alcance, sem degrau para os vizinhos. */
export function escalaDoDock(distancia: number): number {
  const d = Math.abs(distancia);
  if (d >= ALCANCE) return 1;
  return 1 + (MAIOR - 1) * Math.cos((d / ALCANCE) * (Math.PI / 2)) ** 2;
}
