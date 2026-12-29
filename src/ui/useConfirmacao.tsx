import { useCallback, useRef, useState, type ReactNode } from "react";
import { Confirmacao } from "./Confirmacao";

export type PedidoDeConfirmacao = {
  titulo: string;
  /** O que vai acontecer, em uma ou duas linhas. */
  texto: string;
  /** Itens afetados, quando ajuda ver a lista. */
  detalhes?: string[];
  /** Verbo do botão que faz a coisa ("Excluir", "Descartar"), nunca "OK". */
  rotuloConfirmar?: string;
  rotuloCancelar?: string;
  /** Ação que não dá para desfazer: o botão fica vermelho. */
  perigo?: boolean;
};

/**
 * Pergunta de sim ou não dentro do aplicativo, no lugar da caixa do sistema.
 *
 * Devolve `confirmar`, que espera a resposta, e `dialogo`, que precisa aparecer no desenho
 * da tela. Com uma pergunta já aberta, a seguinte responde "não", para nada passar sem
 * alguém ver. A fonte e as cores vêm do tema, como no resto da tela.
 */
export function useConfirmacao(): { confirmar: (pedido: PedidoDeConfirmacao) => Promise<boolean>; dialogo: ReactNode } {
  const [pedido, setPedido] = useState<(PedidoDeConfirmacao & { responder: (r: boolean) => void }) | null>(null);
  const aberta = useRef(false);

  const confirmar = useCallback(
    (novo: PedidoDeConfirmacao) =>
      new Promise<boolean>((resolve) => {
        if (aberta.current) {
          resolve(false);
          return;
        }
        aberta.current = true;
        setPedido({
          ...novo,
          responder: (r) => {
            aberta.current = false;
            setPedido(null);
            resolve(r);
          },
        });
      }),
    [],
  );

  const dialogo = pedido ? (
    <Confirmacao
      aberto
      titulo={pedido.titulo}
      texto={pedido.texto}
      detalhes={pedido.detalhes}
      rotuloConfirmar={pedido.rotuloConfirmar}
      rotuloCancelar={pedido.rotuloCancelar}
      perigo={pedido.perigo}
      aoConfirmar={() => pedido.responder(true)}
      aoCancelar={() => pedido.responder(false)}
    />
  ) : null;

  return { confirmar, dialogo };
}
