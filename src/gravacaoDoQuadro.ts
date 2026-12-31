// A gravação do quadro, fora do React para poder ser provada. Quando o disco recusa (sem espaço, pasta
// só de leitura), o que está na tela não chegou ao arquivo: o quadro recusado fica guardado e vai de novo
// quando o IGNIS está fechando, como Anotações faz com a nota pendente. Sem isso, o usuário libera o
// espaço, manda fechar e o quadro fecha com o cartão só na tela.
import { useRef } from "react";
import type { Card } from "./board";
import { comoMotivo } from "./erros";
import { gravacaoDaTela, type GravacaoDaTela } from "./gravacaoDaTela";

export type QuadroGravado = {
  /** Manda o quadro para o disco. Nunca falha para quem chama: o erro vira recado na barra. */
  gravar: (cards: Card[]) => Promise<void>;
  /** A gravação em curso, para reler só depois dela. */
  feito: () => Promise<unknown>;
  /** O `gravar` de `participar`: grava o que o disco recusou antes e só então deixa fechar. */
  aoFechar: () => Promise<void>;
};

export function gravacaoDoQuadro(escrever: (cards: Card[]) => Promise<unknown>, tela: GravacaoDaTela): QuadroGravado {
  let gravando: Promise<unknown> = Promise.resolve();
  let faltou: Card[] | null = null;
  const gravar = (cards: Card[]) =>
    // Uma gravação de cada vez: o arquivo de marcas é comparado com o que a anterior deixou no disco.
    (gravando = gravando.then(() => escrever(cards)).then(
      () => {
        faltou = null;
        tela.gravou();
      },
      (e) => {
        faltou = cards;
        tela.naoGravou(`Não consegui salvar o kanban: ${comoMotivo(e)}.`);
      },
    ));
  return {
    gravar,
    feito: () => gravando,
    aoFechar: tela.aoFechar(async () => {
      await gravando;
      if (faltou) await gravar(faltou);
    }),
  };
}

/** A mesma coisa dentro de uma tela: as funções não mudam entre as pinturas. */
export function useQuadroGravado(escrever: (cards: Card[]) => Promise<unknown>, onStatus: (msg: string) => void): QuadroGravado {
  const avisar = useRef(onStatus);
  avisar.current = onStatus;
  const guardado = useRef<QuadroGravado | null>(null);
  guardado.current ??= gravacaoDoQuadro(escrever, gravacaoDaTela((msg) => avisar.current(msg)));
  return guardado.current;
}
