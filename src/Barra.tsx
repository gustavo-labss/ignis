import { Fragment, useEffect, useLayoutEffect, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { Onda, type Borda } from "./Onda";
import { abasQueCabem, dobrarAbas } from "./abasDoCentro";
import { useDock } from "./useDock";
import type { BarraId } from "./barras";
import { Botao, BotaoIcone, Dica, Icone, MenuDeContexto } from "./ui";
import "./Barra.css";

export type ItemDaBarra = {
  id: string;
  rotulo: string;
  icone: ReactNode;
  /** Não é tela: faz alguma coisa ao ser clicado. */
  acao?: boolean;
  /** Aba: dá para fechar, e some da barra. */
  onFechar?: () => void;
  /** Tem alteração que se perde ao fechar: a aba ganha o ponto. */
  naoSalvo?: boolean;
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
  /** Fecha todas as páginas de uma vez; aparece no menu do "+N". */
  onFecharPaginas?: () => void;
};

/** Nome do item na dica e no leitor de tela; a página com alteração não salva avisa junto. */
const nomeDoItem = (i: ItemDaBarra) => (i.naoSalvo ? `${i.rotulo} · alteração não salva` : i.rotulo);

/** "Mais 1 página aberta" / "Mais 2 páginas abertas": o texto do "+N", na dica e no leitor de tela. */
export const textoDoMaisN = (n: number) => `Mais ${n} ${n === 1 ? "página aberta" : "páginas abertas"}`;

/** Tamanho de um elemento no sentido da barra, com as margens dele. */
const tamanhoCom = (el: Element | null, deitada: boolean) => {
  if (!el) return 0;
  const r = el.getBoundingClientRect();
  const s = getComputedStyle(el);
  const margens = deitada ? parseFloat(s.marginLeft) + parseFloat(s.marginRight) : parseFloat(s.marginTop) + parseFloat(s.marginBottom);
  return (deitada ? r.width : r.height) + (Number.isFinite(margens) ? margens : 0);
};

/** Uma barra de ícones na borda da janela, com a onda no item aberto. */
export function Barra({ id, nome, borda, itens, valor, onAbrir, onMenu, onFecharPaginas }: Props) {
  const caixa = useRef<HTMLDivElement>(null);
  const [medida, setMedida] = useState<{ comprimento: number; antes: number; alvo: number | null }>({ comprimento: 0, antes: 0, alvo: null });
  // Espaço da barra e tamanho de uma vaga, para saber quantas abas cabem.
  const [cabe, setCabe] = useState({ espaco: 0, passo: 0, risco: 0 });
  const [maisN, setMaisN] = useState<{ x: number; y: number } | null>(null);
  const deitada = borda === "cima";
  useDock(caixa, ".barra-item", deitada);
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
      // Mede a barra, não a janela: espaço útil, tamanho de uma vaga (com o espaçamento) e o do risco.
      const fila = el.querySelector(".barra-itens");
      const estilo = getComputedStyle(el);
      const gap = parseFloat(getComputedStyle(fila!).gap);
      const vazio = (v: number) => (Number.isFinite(v) ? v : 0);
      // Em pé a barra cresce com o conteúdo: o espaço de verdade é o que a faixa deixa depois do resto.
      const pai = el.parentElement;
      const sobraDaFaixa = () => {
        if (!pai) return el.clientHeight;
        const dele = getComputedStyle(pai);
        const outros = [...pai.children].reduce((t, c) => (c === el ? t : t + tamanhoCom(c, false)), 0);
        return pai.clientHeight - vazio(parseFloat(dele.paddingTop)) - vazio(parseFloat(dele.paddingBottom)) - outros;
      };
      const espaco = deitada
        ? (fila?.clientWidth ?? 0)
        : sobraDaFaixa() - vazio(parseFloat(estilo.paddingTop)) - vazio(parseFloat(estilo.paddingBottom));
      const passo = tamanhoCom(el.querySelector(".barra-vaga"), deitada) + vazio(gap);
      const risco = tamanhoCom(el.querySelector(".barra-risco"), deitada) + (el.querySelector(".barra-risco") ? vazio(gap) : 0);
      setCabe((c) => (c.espaco === espaco && c.passo === passo && c.risco === risco ? c : { espaco, passo, risco }));
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    // Em pé, quem muda de tamanho com a janela é a faixa, não a barra.
    if (el.parentElement) o.observe(el.parentElement);
    return () => o.disconnect();
  }, [chave, valor, deitada]);

  // O ícone continua no disco enquanto a onda se desfaz.
  const ultimo = useRef<ReactNode>(null);
  if (aberto) ultimo.current = aberto.icone;

  // Sem espaço, as abas inativas mais antigas vão para o "+N" no fim da barra.
  const fixos = itens.filter((i) => !i.onFechar);
  const todasAsAbas = itens.filter((i) => i.onFechar);
  const { escondidas } = dobrarAbas(
    todasAsAbas.map((i) => i.id),
    valor,
    abasQueCabem(cabe.espaco, cabe.passo, fixos.length, cabe.risco, todasAsAbas.length),
  );
  const guardadas = todasAsAbas.filter((i) => escondidas.includes(i.id));
  const mostrados = itens.filter((i) => !escondidas.includes(i.id));

  const telas = mostrados.filter((i) => !i.acao);
  const focavel = aberto?.id ?? telas[0]?.id;

  // Fechou pelo teclado: quando a aba sair da barra, o foco vai para a que ficou no lugar dela.
  const focoDepois = useRef<{ id: string; vizinho: string | undefined } | null>(null);
  useEffect(() => {
    const pedido = focoDepois.current;
    // Ainda na barra: a pergunta de fechar está aberta, ou foi recusada.
    if (!pedido || chave.split("|").includes(pedido.id)) return;
    focoDepois.current = null;
    const caixaAgora = caixa.current;
    const item = (alvo: string | undefined) =>
      alvo ? caixaAgora?.querySelector<HTMLElement>(`[data-item="${CSS.escape(alvo)}"]`) : null;
    // A que ficou aberta nesta barra; se a tela saiu dela, a vizinha da que fechou.
    (item(valor ?? undefined) ?? item(pedido.vizinho) ?? caixaAgora?.querySelector<HTMLElement>('[role="tab"]'))?.focus();
  }, [chave, valor]);

  const teclas = (e: KeyboardEvent) => {
    if ((e.target as HTMLElement).getAttribute("role") !== "tab") return;
    // Delete ou Backspace fecha a aba com o foco.
    if (["Delete", "Backspace"].includes(e.key)) {
      const alvo = (e.target as HTMLElement).dataset.item;
      const fechar = itens.find((i) => i.id === alvo)?.onFechar;
      if (fechar && alvo) {
        e.preventDefault();
        const n = telas.findIndex((i) => i.id === alvo);
        focoDepois.current = { id: alvo, vizinho: (telas[n + 1] ?? telas[n - 1])?.id };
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
  const primeiraAba = mostrados.findIndex((i) => i.onFechar);
  const risco = <span className="barra-risco" aria-hidden="true" />;

  return (
    <div
      ref={caixa}
      className={`barra barra-${borda} menu-${id}`}
      // A barra cresce com as abas, para os ícones fixos não apertarem.
      style={{ "--barra-abas": todasAsAbas.length } as CSSProperties}
      data-dicas={deitada ? undefined : borda}
      onKeyDown={teclas}
      onContextMenu={(e) => !e.defaultPrevented && onMenu(e, id, null)}
    >
      <Onda borda={borda} comprimento={medida.comprimento} antes={medida.antes} alvo={medida.alvo}>
        {ultimo.current}
      </Onda>
      <div className="barra-itens" role="tablist" aria-orientation={deitada ? "horizontal" : "vertical"} aria-label={nome}>
        {mostrados.map((i, n) => {
          const tela = !i.acao;
          const classe = i.onFechar ? `barra-vaga barra-vaga-aba${i.id === valor ? " barra-vaga-ativa" : ""}` : "barra-vaga";
          return (
            <Fragment key={i.id}>
              {n === primeiraAba && risco}
              {/* A dica fica só no ícone: no × vale a dica dele, sem as duas uma sobre a outra. */}
              <span className={classe}>
                <Dica texto={nomeDoItem(i)}>
                  <button
                    type="button"
                    role={tela ? "tab" : undefined}
                    aria-selected={tela ? i.id === valor : undefined}
                    aria-label={nomeDoItem(i)}
                    data-item={i.id}
                    tabIndex={!tela || i.id === focavel ? 0 : -1}
                    className={`barra-item${i.id === valor ? " ativo" : ""}`}
                    onClick={() => onAbrir(i.id)}
                    onAuxClick={(e) => e.button === 1 && i.onFechar?.()}
                    onContextMenu={(e) => onMenu(e, id, i.id)}
                  >
                    {i.icone}
                  </button>
                </Dica>
                {i.naoSalvo && <span className="barra-ponto" aria-hidden="true" />}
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
              </span>
            </Fragment>
          );
        })}
        {guardadas.length > 0 && (
          <Fragment key="mais">
            {primeiraAba < 0 && risco}
            <Dica texto={textoDoMaisN(guardadas.length)} className="barra-vaga">
              <Botao
                variante="fantasma"
                tamanho="p"
                aria-label={textoDoMaisN(guardadas.length)}
                aria-haspopup="menu"
                aria-expanded={!!maisN}
                className="barra-item barra-mais"
                onClick={(e) => {
                  const r = e.currentTarget.getBoundingClientRect();
                  setMaisN(deitada ? { x: r.left, y: r.bottom + 4 } : { x: r.right + 4, y: r.top });
                }}
              >
                +{guardadas.length}
              </Botao>
              {guardadas.some((i) => i.naoSalvo) && <span className="barra-ponto" aria-hidden="true" />}
            </Dica>
          </Fragment>
        )}
      </div>
      {maisN && (
        <MenuDeContexto
          x={maisN.x}
          y={maisN.y}
          rotulo="Páginas abertas"
          opcoes={[
            ...guardadas.map((i) => ({
              texto: nomeDoItem(i),
              onEscolher: () => onAbrir(i.id),
            })),
            ...(onFecharPaginas ? [{ tipo: "linha" } as const, { texto: "Fechar todas as páginas", onEscolher: onFecharPaginas }] : []),
          ]}
          onFechar={() => setMaisN(null)}
        />
      )}
    </div>
  );
}
