// O que decide o navegador do bot: quando ele fecha, quando o painel aparece e onde vai o mouse. Sem tela.
import type { Tela } from "./robos";

/** A tarefa acabou mesmo? Só então o navegador fecha: com pergunta, equipe ou fila esperando, ou erro, ele continua. */
export const tarefaConcluida = (t: { ok: boolean; pergunta?: unknown; fila?: unknown[]; equipe: boolean }) => t.ok && !t.pergunta && !t.fila?.length && !t.equipe;

/** O painel como o usuário deixou: "1" aberto, "0" fechado. Quem nunca mexeu o vê quando há uma página. */
export const painelAparece = (escolha: string | null, temPagina: boolean) => escolha === "1" || (escolha === null && temPagina);

/** Onde desenhar o mouse, em porcentagem da imagem. Antes de ele se mexer, no meio. */
export function lugarDoMouse({ largura, altura, mouse }: Pick<Tela, "largura" | "altura" | "mouse">) {
  const de = (valor: number, total: number) => (total > 0 ? Math.min(100, Math.max(0, (valor / total) * 100)) : 50);
  return mouse ? { left: `${de(mouse.x, largura)}%`, top: `${de(mouse.y, altura)}%` } : { left: "50%", top: "50%" };
}
