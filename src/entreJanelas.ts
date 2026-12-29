// O que uma janela conta às outras: um dado que mudou no disco, e a pergunta da principal antes de trocar de pasta,
// juntar o que veio da nuvem ou fechar.
import { emit, emitTo } from "@tauri-apps/api/event";
import { janelaAtual, noTauri, ouvir, soltasAgora, useEvento, type TelaSolta } from "./janelas";

// ---------- O que muda em uma aparece nas outras ----------

/** "tudo" e "nada" vêm só da principal, quando ela termina de juntar o que veio da nuvem. */
export type Assunto = "kanban" | "notas" | "quadros" | "repo" | "git" | "tudo" | "nada";
type Mudou = { de: string; assunto: Assunto };
const DADOS = "dados-mudaram";
/** Kanban, anotações e quadros o próprio disco avisa (contar, em janelas.rs). Isto é para o resto. */
export const contarAsJanelas = (assunto: Assunto) => void (noTauri && emit(DADOS, { de: janelaAtual(), assunto } satisfies Mudou).catch(() => {}));
const deFora = (f: (assunto: Assunto) => unknown) => ({ de, assunto }: Mudou) => void (de !== janelaAtual() && f(assunto));
export const ouvirDadosDeFora = (f: (assunto: Assunto) => unknown) => ouvir<Mudou>(DADOS, deFora(f));
export const useDadosDeFora = (f: (assunto: Assunto) => unknown) => useEvento<Mudou>(DADOS, deFora(f));

// ---------- A principal pergunta, cada janela responde ----------

/** Só gravar o que falta; gravar e esperar a nuvem; trocar de pasta; fechar o app. */
export type Motivo = "gravar" | "esperar" | "trocar" | "janela";
const PEDIDO = "liberar-pedido";
const RESPOSTA = "liberar-resposta";
type Pergunta = { n: number; motivo: Motivo };
type Resposta = { n: number; /** Ausente: a janela só avisou que ouviu. */ pode?: boolean };
/** Uma janela que não dá sinal neste tempo travou, e não pode segurar as outras. */
const SEM_SINAL = 1500;
/** Gravar no disco não demora mais que isto. Já uma pergunta à pessoa espera o quanto for preciso. */
const SEM_GRAVAR = 5000;
let proximo = 1;

async function perguntarA(tela: TelaSolta, motivo: Motivo): Promise<boolean> {
  const n = proximo++;
  let responder: (pode: boolean) => void = () => {};
  const resposta = new Promise<boolean>((r) => (responder = r));
  let limite = window.setTimeout(() => responder(true), SEM_SINAL);
  const parar = await ouvir<Resposta>(RESPOSTA, (r) => {
    if (r.n !== n) return;
    window.clearTimeout(limite);
    if (r.pode !== undefined) responder(r.pode);
    else if (motivo === "gravar" || motivo === "esperar") limite = window.setTimeout(() => responder(true), SEM_GRAVAR);
  });
  await emitTo(`tela-${tela}`, PEDIDO, { n, motivo } satisfies Pergunta).catch(() => responder(true));
  return resposta.finally(parar);
}

/** Pergunta às janelas separadas se pode seguir. Cada uma grava o que falta e, se for preciso, fala com a pessoa. */
export async function liberarJanelas(motivo: Motivo): Promise<boolean> {
  return (await Promise.all(soltasAgora().map((tela) => perguntarA(tela, motivo)))).every(Boolean);
}

/** Do lado da janela separada. */
export function useLiberar(f: (motivo: Motivo) => Promise<boolean>) {
  useEvento<Pergunta>(PEDIDO, async ({ n, motivo }) => {
    const responder = (pode?: boolean) => emitTo("main", RESPOSTA, { n, pode } satisfies Resposta).catch(() => {});
    await responder();
    await responder(await f(motivo).catch(() => true));
  });
}
