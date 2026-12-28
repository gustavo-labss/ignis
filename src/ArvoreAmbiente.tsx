import { useCallback, useEffect, useLayoutEffect, useRef, useState, type PointerEvent, type ReactNode } from "react";
import { Botao, BotaoIcone } from "./ui";

export type Galho = { id: string; conteudo: ReactNode; apagado?: boolean };

type Props = {
  /** Branch do meio. */
  tronco: ReactNode;
  galhos: Galho[];
  /** Há mais galhos do que os mostrados: o tronco termina esmaecendo. */
  continua?: boolean;
  /** Botão ou aviso no pé. */
  rodape?: ReactNode;
};

/** Medidas do desenho, em px, sem zoom. */
const M = {
  cartao: 320,
  cartaoLargo: 420,
  /** Do tronco até a borda de dentro do cartão. */
  folga: 36,
  /** Espaço livre acima de cada ponto: é onde a curva sai do tronco e chega nele. */
  curva: 76,
  /** Quanto o fio da filha acompanha o tronco antes de virar. */
  fio: 110,
  /** Do ponto até o cartão. */
  ponto: 14,
  margem: 16,
};
const ZOOM_MIN = 0.4;
const ZOOM_MAX = 1.6;
const limitar = (z: number) => Math.min(ZOOM_MAX, Math.max(ZOOM_MIN, z));

/** Põe cada galho no lado que está mais curto: os lados se alternam e a ordem de cima para baixo se mantém. */
function posicionar(alturas: number[], topo: number) {
  const fim = { esquerda: topo, direita: topo + 46 };
  const nos = alturas.map((altura) => {
    const lado: "esquerda" | "direita" = fim.esquerda <= fim.direita ? "esquerda" : "direita";
    const y = fim[lado] + M.curva;
    fim[lado] = y + M.ponto + altura;
    return { lado, y };
  });
  return { nos, fim: Math.max(fim.esquerda, fim.direita) };
}

/** Desce colado no tronco e vira em S até o ponto. */
function curva(meio: number, x: number, y: number, topo: number): string {
  const lado = x < meio ? -1 : 1;
  const saida = meio + lado * 4;
  const vira = y - M.curva + 8;
  return `M ${saida} ${Math.max(topo, vira - M.fio)} V ${vira} C ${saida} ${vira + 46}, ${x} ${y - 46}, ${x} ${y}`;
}

/**
 * Tela em árvore: o ambiente no alto, o tronco descendo e cada filha num fio colorido que termina num ponto com o
 * cartão dela. Rola nos dois sentidos, arrasta pelo fundo e tem zoom (Ctrl e a roda do mouse, ou os botões).
 */
export function ArvoreAmbiente({ tronco, galhos, continua, rodape }: Props) {
  const tela = useRef<HTMLDivElement>(null);
  const topoRef = useRef<HTMLDivElement>(null);
  const itens = useRef(new Map<string, HTMLLIElement>());
  const [medidas, setMedidas] = useState<{ topo: number; alturas: Record<string, number> }>({ topo: 100, alturas: {} });
  const [area, setArea] = useState(0);
  // null: o zoom acompanha a largura, para a árvore caber sem rolar para os lados.
  const [zoomEscolhido, setZoom] = useState<number | null>(null);

  const largo = area >= 1000;
  const cartao = largo ? M.cartaoLargo : M.cartao;
  const largura = 2 * (cartao + M.folga + M.margem);
  const zoom = zoomEscolhido ?? limitar(Math.min(1, (area || largura) / largura));
  const meio = largura / 2;
  const { nos, fim } = posicionar(galhos.map((g) => medidas.alturas[g.id] ?? 140), medidas.topo);
  const altura = fim + (rodape ? 96 : 32);

  // Os textos mudam a altura dos cartões; o desenho segue o tamanho real de cada um.
  const chave = galhos.map((g) => g.id).join("|");
  useLayoutEffect(() => {
    const medir = () => {
      const alturas: Record<string, number> = {};
      for (const [id, el] of itens.current) alturas[id] = el.offsetHeight;
      const topo = (topoRef.current?.offsetHeight ?? 80) + M.margem;
      setMedidas((m) => (m.topo === topo && JSON.stringify(m.alturas) === JSON.stringify(alturas) ? m : { topo, alturas }));
      // Escondida, a tela mede zero: mantém a última medida.
      if (tela.current?.clientWidth) setArea(tela.current.clientWidth);
    };
    medir();
    const o = new ResizeObserver(medir);
    if (tela.current) o.observe(tela.current);
    if (topoRef.current) o.observe(topoRef.current);
    itens.current.forEach((el) => o.observe(el));
    return () => o.disconnect();
  }, [chave]);

  // Ao mudar o zoom, o ponto sob o mouse (ou o centro) fica parado.
  const ancora = useRef<{ x: number; y: number; cx: number; cy: number } | null>(null);
  const zoomRef = useRef(zoom);
  zoomRef.current = zoom;
  const mudarZoom = useCallback((novo: number, em?: { x: number; y: number }) => {
    const el = tela.current;
    if (!el) return;
    const p = em ?? { x: el.clientWidth / 2, y: el.clientHeight / 2 };
    const z = zoomRef.current;
    ancora.current = { ...p, cx: (el.scrollLeft + p.x) / z, cy: (el.scrollTop + p.y) / z };
    setZoom(limitar(novo));
  }, []);
  useLayoutEffect(() => {
    const el = tela.current;
    const a = ancora.current;
    if (!el || !a) return;
    ancora.current = null;
    el.scrollTo(a.cx * zoom - a.x, a.cy * zoom - a.y);
  }, [zoom]);

  // A roda com Ctrl precisa de um ouvinte que possa impedir o zoom da página inteira.
  useEffect(() => {
    const el = tela.current;
    if (!el) return;
    const roda = (e: WheelEvent) => {
      if (!e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      mudarZoom(zoomRef.current * Math.exp(-e.deltaY * 0.0015), { x: e.clientX - r.left, y: e.clientY - r.top });
    };
    el.addEventListener("wheel", roda, { passive: false });
    return () => el.removeEventListener("wheel", roda);
  }, [mudarZoom]);

  // Arrasta pelo fundo (ou com o botão do meio em qualquer lugar); nos cartões o texto continua selecionável.
  const arrastar = (e: PointerEvent) => {
    const el = tela.current;
    const noCartao = (e.target as Element).closest(".aa-galho, .aa-tronco, .aa-rodape");
    if (!el || !(e.button === 1 || (e.button === 0 && !noCartao))) return;
    e.preventDefault();
    const inicio = { x: e.clientX + el.scrollLeft, y: e.clientY + el.scrollTop };
    el.setPointerCapture(e.pointerId);
    el.classList.add("arrastando");
    const mover = (m: globalThis.PointerEvent) => el.scrollTo(inicio.x - m.clientX, inicio.y - m.clientY);
    const soltar = () => {
      el.classList.remove("arrastando");
      el.removeEventListener("pointermove", mover);
      el.removeEventListener("pointerup", soltar);
      el.removeEventListener("pointercancel", soltar);
    };
    el.addEventListener("pointermove", mover);
    el.addEventListener("pointerup", soltar);
    el.addEventListener("pointercancel", soltar);
  };

  const xDe = (lado: "esquerda" | "direita") => meio + (lado === "esquerda" ? -1 : 1) * (M.folga + cartao / 2);
  const cor = (i: number) => `var(--lane-${i % 6})`;

  return (
    <div className="aa-caixa">
      <div className="aa-tela" ref={tela} onPointerDown={arrastar} tabIndex={0} role="group" aria-label="Árvore de branches">
        <div className="aa-espaco" style={{ width: largura * zoom, height: altura * zoom }}>
          <div className="aa" style={{ width: largura, height: altura, transform: `scale(${zoom})` }}>
            <svg className="aa-desenho" width={largura} height={altura} aria-hidden="true">
              <defs>
                <linearGradient id="aa-fim" gradientUnits="userSpaceOnUse" x1="0" x2="0" y1={fim - 160} y2={fim}>
                  <stop offset="0" stopColor="var(--accent)" />
                  <stop offset="1" stopColor="var(--accent)" stopOpacity={continua ? 0.15 : 1} />
                </linearGradient>
              </defs>
              {nos.length > 0 && (
                <path d={`M ${meio} ${medidas.topo} V ${continua ? fim : nos[nos.length - 1].y - M.curva + 8}`} stroke="url(#aa-fim)" strokeWidth={5} />
              )}
              {nos.map((n, i) => (
                <g key={galhos[i].id} opacity={galhos[i].apagado ? 0.6 : 1}>
                  <path d={curva(meio, xDe(n.lado), n.y, medidas.topo)} stroke={cor(i)} strokeWidth={3} />
                  <circle cx={xDe(n.lado)} cy={n.y} r={6} fill={cor(i)} />
                </g>
              ))}
            </svg>
            <div className="aa-tronco" ref={topoRef} style={{ maxWidth: largura - 2 * M.margem }}>
              {tronco}
            </div>
            <ul className="aa-galhos">
              {galhos.map((g, i) => (
                <li
                  key={g.id}
                  ref={(el) => {
                    if (el) itens.current.set(g.id, el);
                    else itens.current.delete(g.id);
                  }}
                  className={`aa-galho ${nos[i].lado}${g.apagado ? " apagado" : ""}`}
                  style={{ width: cartao, left: xDe(nos[i].lado) - cartao / 2, top: nos[i].y + M.ponto }}
                >
                  {g.conteudo}
                </li>
              ))}
            </ul>
            {rodape && (
              <div className="aa-rodape" style={{ top: fim + 32 }}>
                {rodape}
              </div>
            )}
          </div>
        </div>
      </div>
      <div className="aa-zoom" role="group" aria-label="Zoom">
        <BotaoIcone rotulo="Diminuir" tamanho="p" icone={<span aria-hidden="true">−</span>} onClick={() => mudarZoom(zoom / 1.2)} />
        <Botao tamanho="p" dica="Ajustar à largura" onClick={() => setZoom(null)}>
          {Math.round(zoom * 100)}%
        </Botao>
        <BotaoIcone rotulo="Aumentar" tamanho="p" icone={<span aria-hidden="true">+</span>} onClick={() => mudarZoom(zoom * 1.2)} />
      </div>
    </div>
  );
}
