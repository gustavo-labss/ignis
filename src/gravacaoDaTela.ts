// A gravação de uma tela que guarda texto do usuário (anotações, daily, kanban). O recado de erro aparece
// na barra de baixo, como sempre, e o motivo fica guardado: quem fecha o IGNIS precisa saber que o que
// está escrito não chegou ao disco, em vez de fechar como se estivesse tudo salvo.
import { useRef } from "react";

export type GravacaoDaTela = {
  /** No `catch` da gravação: o recado vai para a barra e o motivo fica guardado. */
  naoGravou: (msg: string) => void;
  /** Gravou: o que falhou antes já foi para o disco. */
  gravou: () => void;
  /** O `gravar` de `participar`: grava o que falta e, se não deu, quem fecha fica sabendo o motivo. */
  aoFechar: (gravar: () => unknown) => () => Promise<void>;
};

/** Sem React, para poder ser provado. */
export function gravacaoDaTela(onStatus: (msg: string) => void): GravacaoDaTela {
  let motivo: string | null = null;
  return {
    naoGravou: (msg) => {
      motivo = msg;
      onStatus(msg);
    },
    gravou: () => void (motivo = null),
    aoFechar: (gravar) => async () => {
      await gravar();
      if (motivo) throw new Error(motivo);
    },
  };
}

export function useGravacaoDaTela(onStatus: (msg: string) => void): GravacaoDaTela {
  // As funções não mudam entre as pinturas: elas entram nas dependências de quem grava.
  const avisar = useRef(onStatus);
  avisar.current = onStatus;
  const guardada = useRef<GravacaoDaTela | null>(null);
  guardada.current ??= gravacaoDaTela((msg) => avisar.current(msg));
  return guardada.current;
}
