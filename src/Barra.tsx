import { useRef, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { ehVisao, type BarraId, type ItemId } from "./barras";
import { Dica } from "./ui";
import "./Barra.css";

/** De que borda da janela a barra é: o traço do item aberto fica do lado da página. */
export type Borda = "cima" | "esquerda" | "direita";

export type ItemDaBarra = { id: ItemId; rotulo: string; icone: ReactNode };

type Props = {
  id: BarraId;
  nome: string;
  borda: Borda;
  itens: ItemDaBarra[];
  /** Tela aberta por esta barra; uma que não está nela não marca nenhum item. */
  valor: string | null;
  onAbrir: (id: ItemId) => void;
  /** Botão direito na barra ou num item dela. */
  onMenu: (e: MouseEvent, barra: BarraId, item: ItemId | null) => void;
  /** Vai no meio dos itens, na barra de cima, ou antes deles. */
  logo?: ReactNode;
};

/** Uma barra de ícones na borda da janela, com o item aberto marcado como no desenho. */
export function Barra({ id, nome, borda, itens, valor, onAbrir, onMenu, logo }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const deitada = borda === "cima";
  const aberto = itens.find((i) => i.id === valor);

  const telas = itens.filter((i) => ehVisao(i.id));
  const focavel = aberto?.id ?? telas[0]?.id;
  // As metades são um menu só para o teclado: as setas passam por cima do logo.
  const teclas = (e: KeyboardEvent) => {
    const passo = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 0;
    if (!passo || (e.target as HTMLElement).getAttribute("role") !== "tab") return;
    e.preventDefault();
    const proximo = (telas.findIndex((i) => i.id === valor) + passo + telas.length) % telas.length;
    onAbrir(telas[proximo].id);
    caixa.current?.querySelectorAll<HTMLElement>('[role="tab"]')[proximo]?.focus();
  };

  const grupo = (lista: ItemDaBarra[], rotulo: string) => (
    <div className="barra-itens" role="tablist" aria-orientation={deitada ? "horizontal" : "vertical"} aria-label={rotulo}>
      {lista.map((i) => {
        const tela = ehVisao(i.id);
        return (
          <Dica key={i.id} texto={i.rotulo} className="barra-vaga">
            <button
              type="button"
              role={tela ? "tab" : undefined}
              aria-selected={tela ? i.id === valor : undefined}
              aria-label={i.rotulo}
              tabIndex={!tela || i.id === focavel ? 0 : -1}
              className={`barra-item${i.id === valor ? " ativo" : ""}`}
              onClick={() => onAbrir(i.id)}
              onContextMenu={(e) => onMenu(e, id, i.id)}
            >
              {i.icone}
            </button>
          </Dica>
        );
      })}
    </div>
  );
  const metade = Math.ceil(itens.length / 2);

  return (
    <div
      ref={caixa}
      className={`barra barra-${borda} menu-${id}${logo ? " com-logo" : ""}`}
      data-dicas={deitada ? undefined : borda}
      onKeyDown={teclas}
      onContextMenu={(e) => !e.defaultPrevented && onMenu(e, id, null)}
    >
      {deitada && logo ? (
        <>
          {grupo(itens.slice(0, metade), nome)}
          {logo}
          {grupo(itens.slice(metade), `${nome}, continuação`)}
        </>
      ) : (
        <>
          {logo}
          {grupo(itens, nome)}
        </>
      )}
    </div>
  );
}
