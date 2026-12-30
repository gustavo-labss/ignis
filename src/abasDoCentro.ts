// As abas do dock central: as telas que estão no meio sem ter ícone fixo no menu principal.
// São as telas do registro (Configurações, por exemplo) e as que vieram de uma barra lateral.
// Uma tela está em aba ou na coluna de uma barra, nunca nos dois lugares ao mesmo tempo.
import type { BarraId, LadoId } from "./barras";

/** As abas abertas, na ordem em que foram abertas. */
export type Abas = readonly string[];

/** Acrescenta a aba no fim, sem repetir. */
export const comAba = (abas: Abas, id: string): Abas => (abas.includes(id) ? abas : [...abas, id]);

/** Tira a aba. Sem ela na lista, devolve a mesma lista. */
export const semAba = (abas: Abas, id: string): Abas => (abas.includes(id) ? abas.filter((a) => a !== id) : abas);

/**
 * Painéis: telas que moram na coluna de uma barra lateral e nunca viram aba. Com a coluna fechada,
 * clicar no ícone abre a coluna com o painel; o meio e a aba da frente ficam como estavam.
 */
export const PAINEIS: readonly string[] = ["arquivos", "claude"];

/** É um painel da coluna (Arquivos, Claude) e não uma página do centro? */
export const ehPainel = (id: string): boolean => PAINEIS.includes(id);

/**
 * O que acontece ao abrir uma tela pelo item da barra em que ela está: a página de uma barra lateral
 * vai para o centro, com aba própria no dock, e a coluna daquele lado fecha. A do menu principal já está
 * no centro e não ganha aba: o ícone dela é a aba. Painel nenhum ganha aba: ele abre na coluna.
 */
export const aoAbrirDaBarra = (barra: BarraId | null, id: string): { aba: boolean; recolher: LadoId | null } =>
  (barra === "esquerda" || barra === "direita") && !ehPainel(id) ? { aba: true, recolher: barra } : { aba: false, recolher: null };

/** Onde a tela aparece agora: no centro (item do menu principal ou aba) ou na coluna da barra dela. */
export const ondeAparece = (barra: BarraId | null, emAba: boolean): BarraId => (emAba || !barra ? "principal" : barra);

/**
 * Quantas abas cabem na barra, medindo a barra e não a janela. Tudo nas mesmas unidades (pixels):
 * `espaco` é o tamanho útil da barra, `passo` o de uma vaga e `risco` o do traço antes das abas.
 * Sem espaço, uma vaga vira o "+N", e sempre fica pelo menos uma aba (a ativa).
 */
export function abasQueCabem(espaco: number, passo: number, fixos: number, risco: number, abas: number): number {
  if (abas <= 0 || passo <= 0) return 0;
  const sobra = espaco - fixos * passo - risco;
  if (abas * passo <= sobra) return abas;
  return Math.max(1, Math.floor(sobra / passo) - 1);
}

/**
 * Divide as abas entre as que ficam na barra e as que vão para o "+N": saem as inativas mais
 * antigas, a ativa nunca sai, e a ordem de abertura se mantém dos dois lados.
 */
export function dobrarAbas(abas: Abas, ativa: string | null, cabem: number): { visiveis: string[]; escondidas: string[] } {
  if (cabem >= abas.length) return { visiveis: [...abas], escondidas: [] };
  const ficam = new Set<string>();
  if (ativa && abas.includes(ativa)) ficam.add(ativa);
  for (let i = abas.length - 1; i >= 0 && ficam.size < cabem; i--) ficam.add(abas[i]);
  return { visiveis: abas.filter((a) => ficam.has(a)), escondidas: abas.filter((a) => !ficam.has(a)) };
}

/** O que cada página tem de não salvo: a frase do aviso por tela aberta. Vazio quando está tudo salvo. */
export type NaoSalvo = Readonly<Record<string, string>>;

/**
 * A página avisa que tem (ou não tem mais) alteração não salva. `aviso` pode ser a frase do que se
 * perde; `true` usa a frase padrão com o título da tela; `false` ou vazio diz que está tudo salvo.
 */
export function comNaoSalvo(mapa: NaoSalvo, id: string, titulo: string, aviso: string | boolean): NaoSalvo {
  const texto = typeof aviso === "string" ? aviso : aviso ? `O que você começou em ${titulo} será perdido.` : "";
  if ((mapa[id] ?? "") === texto) return mapa;
  if (!texto) {
    const { [id]: _fora, ...resto } = mapa;
    return resto;
  }
  return { ...mapa, [id]: texto };
}

/** A pergunta antes de fechar páginas com coisa não salva, ou `null` quando não há nada a perder. */
export function pedidoDeFechar(mapa: NaoSalvo, ids: readonly string[]) {
  const avisos = ids.map((id) => mapa[id]).filter(Boolean);
  if (avisos.length === 0) return null;
  return {
    titulo: "Fechar sem salvar?",
    texto: avisos[0],
    ...(avisos.length > 1 && { detalhes: avisos.slice(1) }),
    rotuloConfirmar: "Fechar",
    perigo: true,
  };
}
