// O que foi escrito e anexado e ainda não saiu, por bot (ou por tarefa do Kanban): trocar de bot ou de aba não
// apaga, e uma falha no envio também não.
import { useSyncExternalStore } from "react";
import { avisoDoLimite, base64De, CHAVE_DO_KANBAN, comAnexos, MAX_ANEXOS, nomeDoAnexo, triar, type Onde } from "./anexos";

/** `url` é a imagem inteira em "data:", que serve de miniatura e de conteúdo a gravar. */
export type Anexo = { chave: number; nome: string; url: string };
export type Rascunho = {
  texto: string;
  anexos: Anexo[];
  /** Por que algo não entrou ou não saiu. */
  aviso: string;
  /** Imagens ainda sendo lidas. */
  lendo: number;
  enviando: boolean;
  /** Imagens que a tarefa já tem guardadas e contam para o limite. Só o Kanban preenche. */
  salvas?: number;
};

const VAZIO: Rascunho = { texto: "", anexos: [], aviso: "", lendo: 0, enviando: false };
const guardados = new Map<string, Rascunho>();
const ouvintes = new Set<() => void>();
let proxima = 1;

const assinar = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};
export const rascunhoDe = (bot: string): Rascunho => guardados.get(bot) ?? VAZIO;
export const useRascunhoDoBot = (bot: string) => useSyncExternalStore(assinar, () => rascunhoDe(bot));

export function mudarRascunho(bot: string, parte: Partial<Rascunho>) {
  guardados.set(bot, { ...rascunhoDe(bot), ...parte });
  ouvintes.forEach((f) => f());
}

export const removerAnexo = (bot: string, chave: number) =>
  mudarRascunho(bot, { anexos: rascunhoDe(bot).anexos.filter((a) => a.chave !== chave), aviso: "" });

const lerComoUrl = (arquivo: Blob) =>
  new Promise<string>((ok, erro) => {
    const leitor = new FileReader();
    leitor.onload = () => ok(String(leitor.result));
    leitor.onerror = () => erro(leitor.error);
    leitor.readAsDataURL(arquivo);
  });

/** Põe no rascunho as imagens coladas, soltas ou escolhidas. */
export async function anexar(bot: string, arquivos: File[], ler: (a: File) => Promise<string> = lerComoUrl) {
  if (!arquivos.length || rascunhoDe(bot).enviando) return;
  const onde: Onde = bot.startsWith(CHAVE_DO_KANBAN) ? "tarefa" : "mensagem";
  const salvas = () => rascunhoDe(bot).salvas ?? 0;
  const { aceitos, aviso } = triar(salvas() + rascunhoDe(bot).anexos.length, arquivos, onde);
  mudarRascunho(bot, { aviso, lendo: rascunhoDe(bot).lendo + 1 });
  const lidos: Anexo[] = [];
  const falhas: string[] = [];
  for (const a of aceitos) {
    try {
      // O tipo vai junto na "data:"; sem ele, o do nome vale.
      lidos.push({ chave: proxima++, nome: nomeDoAnexo(a), url: await ler(a) });
    } catch {
      falhas.push(`Não consegui ler ${a.name}.`);
    }
  }
  // Outra leva pode ter entrado enquanto esta era lida: o limite vale para a soma.
  const juntos = [...rascunhoDe(bot).anexos, ...lidos];
  const vagas = Math.max(0, MAX_ANEXOS - salvas());
  if (juntos.length > vagas) falhas.push(avisoDoLimite(juntos.length - vagas, onde));
  mudarRascunho(bot, {
    anexos: juntos.slice(0, vagas),
    aviso: [aviso, ...falhas].filter(Boolean).join(" "),
    lendo: rascunhoDe(bot).lendo - 1,
  });
}

export const podeSair = ({ texto, anexos, lendo, enviando }: Rascunho) => !lendo && !enviando && (!!texto.trim() || anexos.length > 0);

/**
 * Guarda no disco as imagens de um rascunho do Kanban e o esvazia. Devolve os caminhos, ou `null` se algo
 * falhou: aí as imagens continuam no rascunho, com o aviso.
 */
export async function guardarAnexos(chave: string, gravar: Envio["gravar"]): Promise<string[] | null> {
  const antes = rascunhoDe(chave);
  if (antes.lendo || antes.enviando) return null;
  if (!antes.anexos.length) return [];
  mudarRascunho(chave, { enviando: true, aviso: "" });
  const caminhos: string[] = [];
  for (const a of antes.anexos) {
    try {
      caminhos.push(await gravar(a.nome, base64De(a.url)));
    } catch (e) {
      mudarRascunho(chave, { enviando: false, aviso: `Não salvei: falhou ao guardar ${a.nome}. ${e}` });
      return null;
    }
  }
  mudarRascunho(chave, { anexos: [], aviso: "", enviando: false });
  return caminhos;
}

type Envio = {
  /** Guarda uma imagem e devolve o caminho dela. */
  gravar: (nome: string, base64: string) => Promise<string>;
  /** Entrega a mensagem ao bot, que a atende ou põe na fila. Resolve em `null` quando ele não a aceitou. */
  enviar: (mensagem: string) => Promise<unknown>;
};

/** Grava as imagens e manda a mensagem. Se algo falhar, o texto e os anexos continuam no rascunho. */
export async function enviarRascunho(bot: string, { gravar, enviar }: Envio) {
  const antes = rascunhoDe(bot);
  if (!podeSair(antes)) return;
  mudarRascunho(bot, { enviando: true, aviso: "" });
  const caminhos: string[] = [];
  for (const a of antes.anexos) {
    try {
      caminhos.push(await gravar(a.nome, base64De(a.url)));
    } catch (e) {
      mudarRascunho(bot, { enviando: false, aviso: `Não enviei: falhou ao guardar ${a.nome}. ${e}` });
      return;
    }
  }
  mudarRascunho(bot, { texto: "", anexos: [], enviando: false });
  const devolver = (aviso: string) => {
    const agora = rascunhoDe(bot);
    mudarRascunho(bot, {
      texto: [antes.texto, agora.texto].filter(Boolean).join("\n"),
      anexos: [...antes.anexos, ...agora.anexos].slice(0, MAX_ANEXOS),
      aviso,
    });
  };
  // Não se espera aqui: com o bot livre, a resposta só vem quando ele termina.
  void enviar(comAnexos(antes.texto, caminhos)).then(
    (aceito) => {
      if (aceito === null) devolver("Não enviei: ele não pode receber mensagem agora.");
    },
    (e) => devolver(`Não enviei: ${e}`),
  );
}
