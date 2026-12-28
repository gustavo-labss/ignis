import { useCallback, useEffect, useRef, useState } from "react";

type Resultado = { dados?: unknown; erro?: string };

/** Última resposta de cada leitura: voltar a uma aba mostra os dados na hora, enquanto relê. */
const guardados = new Map<string, Resultado>();
const LIMITE = 40;

/** Descarta tudo o que foi lido: a próxima tela mostra só dados novos. */
export function esquecerLeituras() {
  guardados.clear();
}

/**
 * Lê dados do backend sem empilhar chamadas: com uma leitura em curso, as mudanças que chegarem
 * viram uma única releitura no fim. `gatilho` diz quando reler; com `ativo` falso, nada é lido.
 */
export function useLeitura<T>(chave: string, ler: () => Promise<T>, gatilho: string | number, ativo = true) {
  const [, desenhar] = useState(0);
  const [lendo, setLendo] = useState(false);
  const atual = useRef({ chave, ler });
  atual.current = { chave, ler };
  const emCurso = useRef<{ chave: string; denovo: boolean } | null>(null);
  const montado = useRef(true);
  useEffect(() => {
    montado.current = true;
    return () => {
      montado.current = false;
    };
  }, []);

  const reler = useCallback(async () => {
    const minha = atual.current.chave;
    if (emCurso.current?.chave === minha) {
      emCurso.current.denovo = true;
      return;
    }
    const vez = { chave: minha, denovo: false };
    emCurso.current = vez;
    setLendo(true);
    do {
      vez.denovo = false;
      let r: Resultado;
      try {
        r = { dados: await atual.current.ler() };
      } catch (e) {
        r = { erro: String(e) };
      }
      // Resposta de um repositório ou aba que já não está na tela: fica para a próxima leitura.
      if (atual.current.chave !== minha) break;
      guardados.delete(minha);
      guardados.set(minha, r);
      if (guardados.size > LIMITE) guardados.delete(guardados.keys().next().value!);
      if (montado.current) desenhar((n) => n + 1);
    } while (vez.denovo && montado.current);
    if (emCurso.current === vez) {
      emCurso.current = null;
      if (montado.current) setLendo(false);
    }
  }, []);

  useEffect(() => {
    if (ativo) reler();
  }, [chave, gatilho, ativo, reler]);

  const r = guardados.get(chave);
  return { dados: r?.dados as T | undefined, erro: r?.erro ?? null, lendo, reler };
}
