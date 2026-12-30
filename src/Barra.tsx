import { Fragment, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Onda, type Borda } from "./Onda";
import type { BarraId } from "./barras";
import { BotaoIcone, Dica, Icone } from "./ui";
import "./Barra.css";

export type ItemDaBarra = {
  id: string;
  rotulo: string;
  icone: ReactNode;
  /** Não é tela: faz alguma coisa ao ser clicado. */
  acao?: boolean;
  /** Aba: dá para fechar, e some da barra. */
  onFechar?: () => void;
};

type Props = {
  id: BarraId;
  nome: string;
  borda: Borda;
  itens: ItemDaBarra[];
  /** Tela aberta por esta barra; uma que não está nela não marca nenhum item. */
  valor: string | null;
  onAbrir: (id: string) => void;
  /** Botão direito na barra ou num item dela. */
  onMenu: (e: MouseEvent, barra: BarraId, item: string | null) => void;
};

/** Uma barra de ícones na borda da janela, com a onda no item aberto. */
export function Barra({ id, nome, borda, itens, valor, onAbrir, onMenu }: Props) {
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

  const telas = itens.filter((i) => !i.acao);
  const focavel = aberto?.id ?? telas[0]?.id;
  const teclas = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).getAttribute("role") !== "tab") return;
    // Delete ou Backspace fecha a aba com o foco.
    if (["Delete", "Backspace"].includes(e.key)) {
      const fechar = itens.find((i) => i.id === (e.target as HTMLElement).dataset.item)?.onFechar;
      if (fechar) {
        e.preventDefault();
        fechar();
      }
      return;
    }
    const passo = ["ArrowRight", "ArrowDown"].includes(e.key) ? 1 : ["ArrowLeft", "ArrowUp"].includes(e.key) ? -1 : 0;
    if (!passo) return;
    e.preventDefault();
    const proximo = (telas.findIndex((i) => i.id === valor) + passo + telas.length) % telas.length;
    onAbrir(telas[proximo].id);
    caixa.current?.querySelectorAll<HTMLElement>('[role="tab"]')[proximo]?.focus();
  };
  // As abas vêm depois de um risco, para não se confundirem com os ícones fixos.
  const primeiraAba = itens.findIndex((i) => i.onFechar);

  return (
    <div
      ref={caixa}
      className={`barra barra-${borda} menu-${id}`}
      // A barra cresce com as abas, para os ícones fixos não apertarem.
      style={{ "--barra-abas": itens.length - (primeiraAba < 0 ? itens.length : primeiraAba) } as CSSProperties}
      data-dicas={deitada ? undefined : borda}
      onKeyDown={teclas}
      onContextMenu={(e) => !e.defaultPrevented && onMenu(e, id, null)}
    >
      <Onda borda={borda} comprimento={medida.comprimento} antes={medida.antes} alvo={medida.alvo}>
        {ultimo.current}
      </Onda>
      <div className="barra-itens" role="tablist" aria-orientation={deitada ? "horizontal" : "vertical"} aria-label={nome}>
        {itens.map((i, n) => {
          const tela = !i.acao;
          const classe = i.onFechar ? `barra-vaga barra-vaga-aba${i.id === valor ? " barra-vaga-ativa" : ""}` : "barra-vaga";
          return (
            <Fragment key={i.id}>
              {n === primeiraAba && <span className="barra-risco" aria-hidden="true" />}
              <Dica texto={i.rotulo} className={classe}>
              <button
                type="button"
                role={tela ? "tab" : undefined}
                aria-selected={tela ? i.id === valor : undefined}
                aria-label={i.rotulo}
                data-item={i.id}
                tabIndex={!tela || i.id === focavel ? 0 : -1}
                className={`barra-item${i.id === valor ? " ativo" : ""}`}
                onClick={() => onAbrir(i.id)}
                onAuxClick={(e) => e.button === 1 && i.onFechar?.()}
                onContextMenu={(e) => onMenu(e, id, i.id)}
              >
                {i.icone}
              </button>
              {i.onFechar && (
                <BotaoIcone
                  className="barra-fechar"
                  rotulo={`Fechar ${i.rotulo}`}
                  tamanho="p"
                  tabIndex={-1}
                  icone={<Icone nome="fechar" />}
                  onClick={i.onFechar}
                />
              )}
              </Dica>
            </Fragment>
          );
        })}
      </div>
    </div>
  );
}
