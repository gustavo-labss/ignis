// A gravação do texto do usuário — um dia da daily, uma anotação —, fora das telas para poder ser
// provada e para continuar valendo depois de a tela sair: o que o disco recusar fica esperando em
// `pendencias` e vai de novo dali, mesmo com a tela já desmontada.
import { invoke } from "@tauri-apps/api/core";
import { longDate, tituloDaNota, writeBoard } from "./board";
import { comoMotivo } from "./erros";
import { gravou, naoGravou, oQueFaltou, type Pendencia } from "./pendencias";

/** O arquivo de um dia da daily. */
export const arquivoDoDia = (date: string) => `daily/${date}.md`;
/** O lugar de uma anotação. Não é o nome do arquivo no disco; é o que a separa das outras aqui. */
export const arquivoDaNota = (id: string) => `notas/${id}`;

/** Guarda o que não foi gravado e devolve o recado para a barra de baixo. */
function guardar(p: Pendencia): string {
  naoGravou(p);
  // Pode haver coisa mais nova esperando por este arquivo: o recado é o do que vale agora.
  return (oQueFaltou(p.chave) ?? p).motivo;
}

/** Grava um dia da daily. Devolve o motivo quando o disco recusa, e null quando grava. */
export function gravarDia(date: string, texto: string, quando = Date.now()): Promise<string | null> {
  const chave = arquivoDoDia(date);
  return writeBoard(chave, texto).then(
    () => {
      gravou(chave, quando, texto);
      return null;
    },
    (e) =>
      guardar({
        chave,
        texto,
        quando,
        motivo: `Não consegui salvar a daily de ${longDate(date)}: ${comoMotivo(e)}.`,
        gravar: () => gravarDia(date, texto, quando),
      }),
  );
}

/** Grava uma anotação. Devolve o motivo quando o disco recusa, e null quando grava. */
export function gravarNota(id: string, texto: string, quando = Date.now()): Promise<string | null> {
  const chave = arquivoDaNota(id);
  return invoke<void>("note_save", { id, text: texto }).then(
    () => {
      gravou(chave, quando, texto);
      return null;
    },
    (e) =>
      guardar({
        chave,
        texto,
        quando,
        // O título separa uma anotação da outra: duas podem estar esperando ao mesmo tempo.
        motivo: `Não consegui salvar a anotação "${tituloDaNota(texto)}": ${comoMotivo(e)}.`,
        gravar: () => gravarNota(id, texto, quando),
      }),
  );
}
