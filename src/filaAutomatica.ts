// O que a fila de um bot faz sozinha, sem o usuário: retomar, repetir o que falhou e soltar o que o limite reteve.
// Regras sem tela, sem disco e sem relógio próprio: o robos.ts chama a cada volta. O que o usuário parou fica parado.
import { MAX_SOLTURAS, blocoDa, desistida, ehSemRede, ultimaFalha, velha, type EstadoDaFila, type Item } from "./fila.ts";
import { ehLimiteDoPlano } from "./limiteDoPlano.ts";

/** Quanto esperar depois da 1ª falha e das seguintes: insistir na hora não adianta. */
export const ESPERAS = [60_000, 5 * 60_000];

/** A mensagem que acabou de falhar, com a conta. Números mudam a cada vez (horários, ids) e não fazem o erro ser outro. */
export function comFalha(item: Item, erro: string, agora: number): Item {
  const resumo = erro.replace(/\d+/g, "#").replace(/\s+/g, " ").trim().slice(0, 200);
  const antes = item.falhas;
  // O limite do plano não é tentativa: a fila para e espera você, sem gastar a conta.
  if (ehLimiteDoPlano(erro)) return { ...item, interrompida: true, falhas: { erro: resumo, iguais: antes?.iguais ?? 0, total: antes?.total ?? 0, em: agora } };
  // A rede caída não é culpa do bot e não soma falhas iguais, mas toda tentativa conta no total: com ela
  // também há um teto, e a mensagem não fica repetindo para sempre.
  // Guardado do erro inteiro: o resumo troca os números por "#" e "529" deixaria de ser reconhecido depois.
  const semRede = ehSemRede(erro);
  const iguais = semRede ? (antes?.iguais ?? 0) : antes?.erro === resumo ? antes.iguais + 1 : 1;
  return { ...item, interrompida: true, falhas: { erro: resumo, iguais, total: (antes?.total ?? 0) + 1, em: agora, ...(semRede && { semRede: true }) } };
}

/** O que muda na fila nesta volta, ou null. `soltar` diz até que bloco cada cadeia já pode ir. */
export function destravar({ fila = [], pausada }: EstadoDaFila, agora: number): { mudanca: Pick<EstadoDaFila, "fila" | "pausada">; soltar: Map<string, number> } | null {
  // Parada por você, ou pelo limite do plano: só volta quando você mandar (ou ao trocar de conta).
  if (pausada === "parado" || pausada === "plano") return null;
  const soltar = new Map<string, number>();
  const solta = fila.map((i) => {
    if (!i.retida || !i.cadeia) return i;
    const bloco = blocoDa(i.cadeia.n);
    if (bloco > MAX_SOLTURAS) return i;
    soltar.set(i.cadeia.id, Math.max(bloco, soltar.get(i.cadeia.id) ?? 0));
    const { retida: _, ...livre } = i;
    return { ...livre, cadeia: { ...i.cadeia, soltas: bloco } };
  });
  // A que parou num teto espera você: reabrir o IGNIS não a solta.
  let segue = pausada === "fechou" && !velha(solta, agora) && !solta.some((i) => i.teto);
  if (pausada === "erro") {
    const falhou = ultimaFalha(solta);
    const f = falhou?.falhas;
    // Sem rede, espera o maior intervalo; nas outras, cresce com as tentativas.
    const espera = f && ESPERAS[f.semRede ?? ehSemRede(f.erro) ? ESPERAS.length - 1 : Math.max(0, Math.min(f.total, ESPERAS.length) - 1)];
    segue = !falhou || (!desistida(falhou) && agora - f!.em >= espera!);
  }
  if (!segue && !soltar.size) return null;
  return { mudanca: { fila: solta, pausada: segue ? undefined : pausada }, soltar };
}
