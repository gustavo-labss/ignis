// O que a fila de um bot faz sozinha, sem o usuário: retomar, repetir o que falhou e soltar o que o limite reteve.
// Regras sem tela, sem disco e sem relógio próprio: o robos.ts chama a cada volta. O que o usuário parou fica parado.
import { MAX_SOLTURAS, blocoDa, desistida, ultimaFalha, type EstadoDaFila, type Item } from "./fila.ts";

/** Quanto esperar depois da 1ª falha e das seguintes: sem rede ou sem limite do plano, insistir na hora não adianta. */
export const ESPERAS = [60_000, 5 * 60_000];

/** A mensagem que acabou de falhar, com a conta. Números mudam a cada vez (horários, ids) e não fazem o erro ser outro. */
export function comFalha(item: Item, erro: string, agora: number): Item {
  const resumo = erro.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().slice(0, 200);
  const antes = item.falhas;
  return { ...item, interrompida: true, falhas: { erro: resumo, iguais: antes?.erro === resumo ? antes.iguais + 1 : 1, total: (antes?.total ?? 0) + 1, em: agora } };
}

/** O que muda na fila nesta volta, ou null. `soltar` diz até que bloco cada cadeia já pode ir. */
export function destravar({ fila = [], pausada }: EstadoDaFila, agora: number): { mudanca: Pick<EstadoDaFila, "fila" | "pausada">; soltar: Map<string, number> } | null {
  if (pausada === "parado") return null;
  const soltar = new Map<string, number>();
  const solta = fila.map((i) => {
    if (!i.retida || !i.cadeia) return i;
    const bloco = blocoDa(i.cadeia.n);
    if (bloco > MAX_SOLTURAS) return i;
    soltar.set(i.cadeia.id, Math.max(bloco, soltar.get(i.cadeia.id) ?? 0));
    const { retida: _, ...livre } = i;
    return { ...livre, cadeia: { ...i.cadeia, soltas: bloco } };
  });
  let segue = pausada === "fechou";
  if (pausada === "erro") {
    const falhou = ultimaFalha(solta);
    segue = !falhou || (!desistida(falhou) && agora - falhou.falhas!.em >= ESPERAS[Math.min(falhou.falhas!.total, ESPERAS.length) - 1]);
  }
  if (!segue && !soltar.size) return null;
  return { mudanca: { fila: solta, pausada: segue ? undefined : pausada }, soltar };
}
