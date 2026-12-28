import { useState } from "react";
import { Botao } from "./Botao";

/** Mostra uma lista aos poucos: devolve a parte visível e o botão "Mostrar mais". */
export function useMais<T>(lista: T[], passo: number) {
  const [quantos, setQuantos] = useState(passo);
  const faltam = lista.length - quantos;
  const mais =
    faltam > 0 ? (
      <Botao tamanho="p" bloco onClick={() => setQuantos((n) => n + passo)}>
        Mostrar mais {Math.min(passo, faltam)} de {faltam}
      </Botao>
    ) : null;
  return [lista.slice(0, quantos), mais] as const;
}
