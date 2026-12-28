import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { getVersion } from "@tauri-apps/api/app";
import { IcarusMark } from "./Brand";
import { DesignIcon } from "./DesignIcon";
import { Botao, Dica } from "./ui";
import "./Topo.css";

export type ItemTopo<T extends string> = { id: T; rotulo: string; icone: ReactNode };

type Props<T extends string> = {
  itens: ItemTopo<T>[];
  /** Visão aberta; uma que não está no menu (as configurações) não marca nenhum item. */
  valor: string;
  onMudar: (id: T) => void;
  /** Quantos itens ficam antes do logo. */
  antes: number;
  /** Só há menu com uma pasta aberta; sem ela fica o logo. */
  comMenu: boolean;
  /** Botões da janela do macOS sobre o começo da faixa. */
  comBotoesDoMac: boolean;
  projeto: { pasta: string; branch: string | null; repositorios: number } | null;
  recarregando: boolean;
  onRecarregar: () => void;
};

const FORMA = { altura: 42, onda: 18, meia: 76, raio: 18, orelha: 12, disco: 40 };

/** Contorno do menu: preso à borda de cima, cantos redondos embaixo e uma onda em volta de `c`. */
function contorno(largura: number, c: number, onda: number, meia: number): string {
  const { altura: h, raio: r, orelha: o } = FORMA;
  const b = h + onda;
  // Perto da ponta a onda fica mais curta daquele lado, sem passar do canto.
  const e = Math.max(0, Math.min(meia, c - r));
  const d = Math.max(0, Math.min(meia, largura - c - r));
  return [
    `M ${-o} -1 Q 0 -1 0 ${o}`,
    `V ${h - r} Q 0 ${h} ${r} ${h}`,
    `H ${c - e} C ${c - e * 0.55} ${h}, ${c - e * 0.5} ${b}, ${c} ${b}`,
    `C ${c + d * 0.5} ${b}, ${c + d * 0.55} ${h}, ${c + d} ${h}`,
    `H ${largura - r} Q ${largura} ${h} ${largura} ${h - r}`,
    `V ${o} Q ${largura} -1 ${largura + o} -1`,
  ].join(" ");
}

/** Move a onda até o alvo como uma mola: em movimento ela se alarga e abaixa, e assenta com um leve balanço. */
function useOnda(largura: number, alvo: number) {
  const forma = useRef<SVGPathElement>(null);
  const disco = useRef<HTMLSpanElement>(null);
  const mola = useRef<{ x: number; v: number } | null>(null);
  const larguraAntes = useRef(0);

  useLayoutEffect(() => {
    if (!largura) return;
    const desenhar = (x: number, v: number) => {
      const pressa = Math.min(1, Math.abs(v) / 1800);
      const onda = FORMA.onda * (1 - 0.5 * pressa);
      forma.current?.setAttribute("d", contorno(largura, x, onda, FORMA.meia * (1 + 0.45 * pressa)));
      if (disco.current) {
        const y = FORMA.altura + onda - FORMA.disco - 5;
        disco.current.style.transform = `translate(${x - FORMA.disco / 2}px, ${y}px)`;
      }
    };
    const parar = () => {
      mola.current = { x: alvo, v: 0 };
      desenhar(alvo, 0);
    };
    // Na abertura, ao mudar o tamanho da janela ou sem animações no sistema, vai direto.
    const direto = !mola.current || larguraAntes.current !== largura || window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    larguraAntes.current = largura;
    if (direto) return parar();

    let quadro = 0;
    let antes = performance.now();
    const passo = (agora: number) => {
      const m = mola.current!;
      // Passos curtos e fixos: a mola não estoura se um quadro atrasar.
      for (let falta = Math.min(0.05, (agora - antes) / 1000); falta > 0; falta -= 0.004) {
        const dt = Math.min(falta, 0.004);
        m.v += ((alvo - m.x) * 190 - m.v * 21) * dt;
        m.x += m.v * dt;
      }
      antes = agora;
      if (Math.abs(alvo - m.x) < 0.3 && Math.abs(m.v) < 4) return parar();
      desenhar(m.x, m.v);
      quadro = requestAnimationFrame(passo);
    };
    quadro = requestAnimationFrame(passo);
    return () => cancelAnimationFrame(quadro);
  }, [largura, alvo]);
  return { forma, disco };
}

/** Faixa do topo: só o menu, com o logo no meio dele e uma onda que vai até a visão aberta. */
export function Topo<T extends string>({ itens, valor, onMudar, antes, comMenu, comBotoesDoMac, ...info }: Props<T>) {
  const caixa = useRef<HTMLElement>(null);
  const menu = useRef<HTMLDivElement>(null);
  // Largura do menu e centro do item aberto (ou do logo, quando nenhum está).
  const [medida, setMedida] = useState({ largura: 0, alvo: 0 });
  const chave = itens.map((i) => i.id).join("|");
  const ativo = comMenu ? itens.find((i) => i.id === valor) : undefined;

  useLayoutEffect(() => {
    const el = menu.current;
    if (!el) return;
    const medir = () => {
      const r = el.getBoundingClientRect();
      const a = (el.querySelector(".topo-item.ativo") ?? el.querySelector(".topo-logo"))!.getBoundingClientRect();
      const nova = { largura: r.width, alvo: (a.left + a.right) / 2 - r.left };
      setMedida((m) => (m.largura === nova.largura && m.alvo === nova.alvo ? m : nova));
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [chave, valor, comMenu]);
  const { forma, disco } = useOnda(medida.largura, medida.alvo);

  // As duas metades são um menu só para o teclado: as setas passam por cima do logo.
  const teclas = (e: KeyboardEvent) => {
    const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!passo || (e.target as HTMLElement).getAttribute("role") !== "tab") return;
    e.preventDefault();
    const atual = itens.findIndex((i) => i.id === valor);
    const proximo = (atual + passo + itens.length) % itens.length;
    onMudar(itens[proximo].id);
    caixa.current?.querySelectorAll<HTMLElement>('[role="tab"]')[proximo]?.focus();
  };

  const metade = (lista: ItemTopo<T>[], rotulo: string) => (
    <div className="topo-metade" role="tablist" aria-label={rotulo}>
      {lista.map((i) => (
        <button
          key={i.id}
          type="button"
          role="tab"
          aria-selected={i.id === valor}
          aria-label={i.rotulo}
          tabIndex={i.id === (itens.some((x) => x.id === valor) ? valor : itens[0].id) ? 0 : -1}
          className={`topo-item${i.id === valor ? " ativo" : ""}`}
          onClick={() => onMudar(i.id)}
        >
          <Dica texto={i.rotulo} className="topo-icone">
            {i.icone}
          </Dica>
          <span className="topo-rotulo">{i.rotulo}</span>
        </button>
      ))}
    </div>
  );

  return (
    <header ref={caixa} className={`topbar${comBotoesDoMac ? " topbar-mac" : ""}`} data-tauri-drag-region="deep" onKeyDown={teclas}>
      <div ref={menu} className={comMenu ? "topo-menu" : "topo-menu so-logo"}>
        <svg className="topo-forma" width={medida.largura} height={FORMA.altura + FORMA.onda + 2} aria-hidden="true">
          <path ref={forma} />
        </svg>
        <span ref={disco} className="topo-disco" aria-hidden="true">
          {ativo ? ativo.icone : <IcarusMark cor="currentColor" />}
        </span>
        {comMenu && metade(itens.slice(0, antes), "Visões")}
        <Logo {...info} noDisco={!ativo} />
        {comMenu && metade(itens.slice(antes), "Mais visões")}
      </div>
    </header>
  );
}

/** Logo com o cartão de informações, que aparece ao passar o mouse, clicar ou focar. */
function Logo({ projeto, recarregando, onRecarregar, noDisco }: Pick<Props<string>, "projeto" | "recarregando" | "onRecarregar"> & { noDisco: boolean }) {
  const [aberto, setAberto] = useState(false);
  const [versao, setVersao] = useState("");
  const espera = useRef<number | undefined>(undefined);
  const caixa = useRef<HTMLDivElement>(null);
  const cartao = useRef<HTMLDivElement>(null);
  const [lugar, setLugar] = useState({ left: 0, top: 0 });

  useLayoutEffect(() => {
    if (!aberto) return;
    const medir = () => {
      const r = caixa.current!.getBoundingClientRect();
      setLugar({ left: (r.left + r.right) / 2, top: r.bottom + 8 });
    };
    // O texto selecionado mantém o cartão aberto; um clique fora fecha.
    const fora = (e: PointerEvent) => {
      const alvo = e.target as Node;
      if (!caixa.current?.contains(alvo) && !cartao.current?.contains(alvo)) setAberto(false);
    };
    medir();
    window.addEventListener("resize", medir);
    window.addEventListener("pointerdown", fora, true);
    return () => {
      window.removeEventListener("resize", medir);
      window.removeEventListener("pointerdown", fora, true);
    };
  }, [aberto]);

  const selecionando = () => {
    const s = window.getSelection();
    return !!s && !s.isCollapsed && !!cartao.current?.contains(s.anchorNode);
  };

  useEffect(() => {
    if ("__TAURI_INTERNALS__" in window) getVersion().then(setVersao).catch(() => {});
    return () => window.clearTimeout(espera.current);
  }, []);

  // A pequena espera na saída dá tempo de levar o mouse do logo até o cartão.
  const mudar = (abrir: boolean, ms: number) => {
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setAberto(abrir), ms);
  };

  return (
    <div
      ref={caixa}
      className="topo-logo-caixa"
      onPointerEnter={() => mudar(true, 150)}
      onPointerLeave={(e) => !e.buttons && !selecionando() && mudar(false, 250)}
      onBlur={(e) => {
        const vai = e.relatedTarget as Node | null;
        if (vai && !caixa.current?.contains(vai) && !cartao.current?.contains(vai)) mudar(false, 0);
      }}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !aberto) return;
        e.stopPropagation();
        mudar(false, 0);
      }}
    >
      <button type="button" className={noDisco ? "topo-logo no-disco" : "topo-logo"} aria-label="Sobre o Icarus" aria-expanded={aberto} onClick={() => mudar(true, 0)}>
        <IcarusMark size={26} />
      </button>
      {/* Fora da faixa do topo: ali, arrastar move a janela em vez de selecionar o texto. */}
      {aberto &&
        createPortal(
        <div ref={cartao} className="topo-cartao" style={lugar} tabIndex={-1} role="group" aria-label="Informações do Icarus">
          <strong className="topo-nome">Icarus {versao}</strong>
          <span className="topo-dado">Gerado em {new Date(__GERADO_EM__).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
          {projeto && (
            <dl className="topo-dados">
              <dt>Pasta</dt>
              <dd>{projeto.pasta}</dd>
              {projeto.branch && (
                <>
                  <dt>Branch</dt>
                  <dd>{projeto.branch}</dd>
                </>
              )}
              {projeto.repositorios > 1 && (
                <>
                  <dt>Repositórios</dt>
                  <dd>{projeto.repositorios}</dd>
                </>
              )}
            </dl>
          )}
          {projeto && (
            <Botao bloco icone={<DesignIcon name="atualizar" size={14} />} desativado={recarregando} onClick={onRecarregar}>
              {recarregando ? "Recarregando…" : "Recarregar nesta pasta"}
            </Botao>
          )}
        </div>,
        document.body,
        )}
    </div>
  );
}
