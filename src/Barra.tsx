import { useLayoutEffect, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Onda, type Borda } from "./Onda";
import { ehVisao, type BarraId, type ItemId } from "./barras";
import { Dica } from "./ui";
import "./Barra.css";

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

/** Uma barra de ícones na borda da janela, com a onda no item aberto. */
export function Barra({ id, nome, borda, itens, valor, onAbrir, onMenu, logo }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<{ comprimento: number; antes: number; alvo: number | null }>({ comprimento: 0, antes: 0, alvo: null });
  const deitada = borda === "cima";
  const aberto = itens.find((i) => i.id === valor);
  const chave = itens.map((i) => i.id).join("|");

  useLayoutEffect(() => {
    const el = caixa.current!;
    const medir = () => {
      const r = el.getBoundingClientRect();
      const a = el.querySelector(".barra-item.ativo")?.getBoundingClientRect();
      const nova = {
        comprimento: deitada ? r.width : r.height,
        antes: deitada ? r.left : el.offsetTop,
        alvo: a ? (deitada ? (a.left + a.right) / 2 - r.left : (a.top + a.bottom) / 2 - r.top) : null,
      };
      setMedida((m) => (m.comprimento === nova.comprimento && m.antes === nova.antes && m.alvo === nova.alvo ? m : nova));
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [chave, valor, deitada]);

  // O ícone continua no disco enquanto a onda se desfaz.
  const ultimo = useRef<ReactNode>(null);
  if (aberto) ultimo.current = aberto.icone;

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
      <Onda borda={borda} comprimento={medida.comprimento} antes={medida.antes} alvo={medida.alvo}>
        {ultimo.current}
      </Onda>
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
