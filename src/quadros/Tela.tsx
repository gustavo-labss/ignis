// A tela infinita: aproximar, andar, escolher, mover, desenhar e ligar blocos. Serve aos dois tipos de quadro
// e à visão de todas as automações (`leitura`), em que clicar só abre.
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent as Ponteiro, type ReactNode } from "react";
import { FormaNaTela, NotaNaTela, Risco, TextoNaTela } from "./Itens";
import { Ligacoes, type Portas } from "./Ligacoes";
import {
  caixaDe, caixaDeTodos, comZoom, conectar, duplicar, ehBloco, ehForma, ehTraco, enquadrar, idsDaCopia, novoId, semItens, seTocam, simplificar, temTamanho,
  type Bloco, type Caixa, type Camera, type Cor, type FormaId, type Item, type Medidas, type Porta, type Quadro,
} from "./modelo";

export type Ferramenta = "escolher" | "mao" | "lapis" | "marca" | "borracha" | "nota" | "texto" | "seta" | FormaId;
type Ponto = { x: number; y: number };

/** O que a barra de baixo manda a tela fazer. */
export type Comandos = { enquadrar: () => void; zoom: (fator: number) => void; medidas: () => Medidas; centro: () => Ponto };

type Props = {
  quadro: Quadro;
  ferramenta: Ferramenta;
  onFerramenta: (f: Ferramenta) => void;
  cor: Cor;
  comandos: { current: Comandos | null };
  onCamera: (c: Camera) => void;
  /** `passo` guarda antes, para desfazer. */
  onAlterar?: (f: (q: Quadro) => Quadro, passo?: boolean) => void;
  onMarcar?: () => void;
  onDesfazer?: () => void;
  onRefazer?: () => void;
  onAviso?: (msg: string) => void;
  bloco: (b: Bloco) => ReactNode;
  /** Etapas rodando agora. */
  rodando?: string[];
  /** Ligação solta no vazio: oferece um bloco novo ali. */
  onSoltar?: (de: string, porta: Porta, onde: Ponto, tela: Ponto) => void;
  onMenu?: (onde: Ponto, tela: Ponto) => void;
  /** Só para ver: clicar num bloco chama isto com o id dele. */
  leitura?: (id: string) => void;
};

type Gesto =
  /** `clique`: em leitura, o item embaixo do mouse, que abre se não houver arraste. */
  | { tipo: "andar"; x: number; y: number; de: Camera; clique?: string }
  | { tipo: "mover"; x: number; y: number; de: Map<string, Ponto>; andou: boolean }
  | { tipo: "area"; de: Ponto; ate: Ponto; somar: Set<string> }
  | { tipo: "tamanho"; id: string; x: number; y: number; w: number; h: number }
  | { tipo: "traco"; pontos: number[] }
  | { tipo: "criar"; id: string; de: Ponto; andou: boolean }
  | { tipo: "apagar" }
  | { tipo: "ligar"; de: string; porta: Porta; ate: Ponto };

const cameras = new Map<string, Camera>();
/** Ao abrir, nada aparece menor do que isto; "Mostrar tudo" pode encolher mais. */
const LEGIVEL = 0.65;
/** Coisas de um bloco que se usam com o mouse: ali o arraste não começa. */
const CONTROLES = "input, textarea, select, button, a, label, [contenteditable], [data-rola]";
const TECLAS: Record<string, Ferramenta> = { v: "escolher", h: "mao", p: "lapis", m: "marca", e: "borracha", n: "nota", t: "texto", a: "seta", r: "retangulo", o: "elipse", d: "losango" };

export function Tela(p: Props) {
  const { quadro, ferramenta, cor, leitura } = p;
  const raiz = useRef<HTMLDivElement>(null);
  const mundo = useRef<HTMLDivElement>(null);
  const [camera, setCamera] = useState<Camera>(() => cameras.get(quadro.id) ?? { x: 0, y: 0, z: 1 });
  const [selecao, setSelecao] = useState<ReadonlySet<string>>(new Set());
  const [editando, setEditando] = useState<string | null>(null);
  const [gesto, setGesto] = useState<Gesto | null>(null);
  const [espaco, setEspaco] = useState(false);
  const gestoRef = useRef<Gesto | null>(null);
  const porGesto = (g: Gesto | null) => {
    gestoRef.current = g;
    setGesto(g);
  };
  const cam = useRef(camera);
  cam.current = camera;
  const q = useRef(quadro);
  q.current = quadro;
  const props = useRef(p);
  props.current = p;

  const irPara = useCallback((c: Camera) => {
    cameras.set(q.current.id, c);
    cam.current = c;
    setCamera(c);
    props.current.onCamera(c);
  }, []);

  // ----- Medidas do que a página desenha: blocos, textos e as portas deles -----
  const medidas = useRef(new Map<string, { w: number; h: number }>());
  const [portas, setPortas] = useState<Portas>(new Map());
  const medir = useCallback(() => {
    const m = mundo.current;
    if (!m || !m.offsetParent) return;
    const novas: Map<string, Ponto> = new Map();
    const z = cam.current.z;
    medidas.current.clear();
    for (const el of m.querySelectorAll<HTMLElement>("[data-mede]")) {
      const id = el.dataset.mede!;
      medidas.current.set(id, { w: el.offsetWidth, h: el.offsetHeight });
      const caixa = el.getBoundingClientRect();
      for (const porta of el.querySelectorAll<HTMLElement>("[data-porta]")) {
        const r = porta.getBoundingClientRect();
        novas.set(`${id}:${porta.dataset.porta}`, { x: Math.round((r.left + r.width / 2 - caixa.left) / z), y: Math.round((r.top + r.height / 2 - caixa.top) / z) });
      }
    }
    setPortas((a) => (a.size === novas.size && [...novas].every(([k, v]) => a.get(k)?.x === v.x && a.get(k)?.y === v.y) ? a : novas));
  }, []);
  const observador = useRef<ResizeObserver | null>(null);
  const chaveDosBlocos = quadro.itens.filter((i) => ehBloco(i) || i.tipo === "texto").map((i) => i.id).join();
  useLayoutEffect(() => {
    medir();
    const o = (observador.current = new ResizeObserver(medir));
    mundo.current!.querySelectorAll("[data-mede]").forEach((el) => o.observe(el));
    return () => o.disconnect();
  }, [medir, chaveDosBlocos]);

  // ----- Câmera -----
  const enquadrarTudo = useCallback((minimo = 0) => {
    const r = raiz.current;
    if (r) irPara(enquadrar(caixaDeTodos(q.current.itens, medidas.current), r.clientWidth, r.clientHeight - 90, minimo));
  }, [irPara]);
  // Um quadro aberto pela primeira vez aparece inteiro; depois, volta onde estava.
  useLayoutEffect(() => {
    setSelecao(new Set());
    setEditando(null);
    porGesto(null);
    const guardada = cameras.get(quadro.id);
    if (guardada) return irPara(guardada);
    if (raiz.current?.clientWidth) return enquadrarTudo(LEGIVEL);
    // Ainda escondida: espera aparecer.
    const o = new ResizeObserver(() => {
      if (!raiz.current?.clientWidth) return;
      o.disconnect();
      medir();
      enquadrarTudo(LEGIVEL);
    });
    o.observe(raiz.current!);
    return () => o.disconnect();
  }, [quadro.id, irPara, enquadrarTudo, medir]);

  const noMundo = (cx: number, cy: number): Ponto => {
    const r = raiz.current!.getBoundingClientRect();
    return { x: (cx - r.left - cam.current.x) / cam.current.z, y: (cy - r.top - cam.current.y) / cam.current.z };
  };
  p.comandos.current = {
    enquadrar: () => enquadrarTudo(),
    zoom: (fator) => {
      const r = raiz.current!;
      irPara(comZoom(cam.current, cam.current.z * fator, r.clientWidth / 2, r.clientHeight / 2));
    },
    medidas: () => medidas.current,
    centro: () => {
      const r = raiz.current!.getBoundingClientRect();
      return noMundo(r.left + r.width / 2, r.top + r.height / 2 - 60);
    },
  };

  // A roda anda; com Ctrl (ou a pinça do touchpad) aproxima. React não deixa cancelar a rolagem, então é direto.
  useEffect(() => {
    const el = raiz.current!;
    const roda = (e: WheelEvent) => {
      const rola = (e.target as Element).closest<HTMLElement>("[data-rola], textarea");
      if (rola && rola.scrollHeight > rola.clientHeight + 1 && !e.ctrlKey && !e.metaKey) return;
      e.preventDefault();
      const r = el.getBoundingClientRect();
      if (e.ctrlKey || e.metaKey) irPara(comZoom(cam.current, cam.current.z * Math.exp(-e.deltaY * (Math.abs(e.deltaY) < 40 ? 0.01 : 0.002)), e.clientX - r.left, e.clientY - r.top));
      else {
        const [dx, dy] = e.shiftKey && !e.deltaX ? [e.deltaY, 0] : [e.deltaX, e.deltaY];
        irPara({ ...cam.current, x: cam.current.x - dx, y: cam.current.y - dy });
      }
    };
    // A pinça no Mac chega como gesto, com a escala desde o começo dele.
    let inicio = 1;
    const gestoDaPinca = (e: Event) => {
      e.preventDefault();
      const g = e as Event & { scale?: number; clientX?: number; clientY?: number };
      if (e.type === "gesturestart") return void (inicio = cam.current.z);
      const r = el.getBoundingClientRect();
      irPara(comZoom(cam.current, inicio * (g.scale ?? 1), (g.clientX ?? 0) - r.left, (g.clientY ?? 0) - r.top));
    };
    el.addEventListener("wheel", roda, { passive: false });
    el.addEventListener("gesturestart", gestoDaPinca);
    el.addEventListener("gesturechange", gestoDaPinca);
    return () => {
      el.removeEventListener("wheel", roda);
      el.removeEventListener("gesturestart", gestoDaPinca);
      el.removeEventListener("gesturechange", gestoDaPinca);
    };
  }, [irPara]);

  /** O que recebe o teclado fora da vista faz a câmera andar até ele. */
  const trazer = (el: Element) => {
    const [t, r] = [raiz.current!.getBoundingClientRect(), el.getBoundingClientRect()];
    const falta = (de: number, ate: number, min: number, max: number) => (ate > max ? Math.max(max - ate, min - de) : de < min ? min - de : 0);
    const [dx, dy] = [falta(r.left, r.right, t.left + 20, t.right - 20), falta(r.top, r.bottom, t.top + 70, t.bottom - 80)];
    if (dx || dy) irPara({ ...cam.current, x: cam.current.x + dx, y: cam.current.y + dy });
  };

  // ----- Mudanças -----
  const alterar = (f: (q: Quadro) => Quadro, passo = true) => p.onAlterar?.(f, passo);
  const trocarItem = (id: string, f: (i: Item) => Item, passo = true) =>
    alterar((x) => {
      const itens = x.itens.map((i) => (i.id === id ? f(i) : i));
      return itens.every((i, n) => i === x.itens[n]) ? x : { ...x, itens };
    }, passo);
  /** Texto que já tem um passo guardado para desfazer. Um item recém-criado já guardou o dele. */
  const comPasso = useRef<string | null>(null);
  const digitar = (id: string, texto: string) => {
    const item = q.current.itens.find((i) => i.id === id);
    if (!item || !("texto" in item) || item.texto === texto) return;
    if (comPasso.current !== id) p.onMarcar?.();
    comPasso.current = id;
    trocarItem(id, (i) => ("texto" in i && i.texto !== texto ? { ...i, texto } : i), false);
  };
  const escrever = (id: string, texto: string) => {
    setEditando(null);
    comPasso.current = null;
    // Um texto que ficou vazio não tem o que mostrar.
    if (!texto.trim() && q.current.itens.some((i) => i.id === id && i.tipo === "texto")) alterar((x) => semItens(x, new Set([id])), false);
    else digitar(id, texto);
    comPasso.current = null;
  };
  const idEm = (x: number, y: number) => document.elementFromPoint(x, y)?.closest<SVGElement | HTMLElement>("[data-id]")?.dataset.id;
  const apagarEm = (x: number, y: number) => {
    const id = idEm(x, y);
    if (!id || !raiz.current!.contains(document.elementFromPoint(x, y))) return;
    const item = q.current.itens.find((i) => i.id === id);
    // A borracha é do desenho: um bloco só sai com Delete.
    if (item && !ehBloco(item)) alterar((a) => semItens(a, new Set([id])), false);
  };

  // ----- Mouse -----
  const baixou = (e: Ponteiro<HTMLDivElement>) => {
    const alvo = e.target as Element;
    if (editando && alvo.closest("[data-id]")?.getAttribute("data-id") === editando) return;
    if (e.button === 2) return;
    const ponto = noMundo(e.clientX, e.clientY);
    const controle = alvo.closest(CONTROLES);
    const pegar = () => {
      e.preventDefault();
      raiz.current!.focus({ preventScroll: true });
      raiz.current!.setPointerCapture(e.pointerId);
    };
    if (e.button === 1 || espaco || leitura || (ferramenta === "mao" && !controle)) {
      pegar();
      const clique = e.button === 0 && !espaco ? alvo.closest<HTMLElement>("[data-id]")?.dataset.id : undefined;
      return porGesto({ tipo: "andar", x: e.clientX, y: e.clientY, de: cam.current, clique });
    }
    const porta = alvo.closest<HTMLElement>("[data-porta]");
    if (porta && porta.dataset.porta !== "entra") {
      pegar();
      return porGesto({ tipo: "ligar", de: porta.closest<HTMLElement>("[data-id]")!.dataset.id!, porta: (porta.dataset.porta === "sai" ? "" : porta.dataset.porta) as Porta, ate: ponto });
    }
    if (ferramenta === "lapis" || ferramenta === "marca") {
      if (controle) return;
      pegar();
      return porGesto({ tipo: "traco", pontos: [ponto.x, ponto.y] });
    }
    if (ferramenta === "borracha") {
      pegar();
      p.onMarcar?.();
      apagarEm(e.clientX, e.clientY);
      return porGesto({ tipo: "apagar" });
    }
    if (ferramenta !== "escolher") {
      if (controle || ferramenta === "mao") return;
      pegar();
      const id = novoId();
      const base = { id, x: ponto.x, y: ponto.y, cor };
      const item: Item =
        ferramenta === "texto" ? { ...base, tipo: "texto", y: ponto.y - 12, texto: "" }
        : ferramenta === "seta" ? { ...base, tipo: "seta", dx: 0, dy: 0 }
        : ferramenta === "nota" ? { ...base, tipo: "nota", cor: cor === "tinta" ? "amarelo" : cor, w: 1, h: 1, texto: "" }
        : { ...base, tipo: ferramenta, w: 1, h: 1, texto: "" };
      alterar((x) => ({ ...x, itens: [...x.itens, item] }));
      setSelecao(new Set([id]));
      if (ferramenta === "texto") {
        p.onFerramenta("escolher");
        raiz.current!.releasePointerCapture(e.pointerId);
        comPasso.current = id;
        return setEditando(id);
      }
      return porGesto({ tipo: "criar", id, de: ponto, andou: false });
    }

    const alca = alvo.closest<HTMLElement>("[data-alca]");
    const id = alca?.dataset.alca ?? alvo.closest<HTMLElement>("[data-id]")?.dataset.id;
    if (alca && id) {
      pegar();
      p.onMarcar?.();
      const i = quadro.itens.find((x) => x.id === id)!;
      const [w, h] = i.tipo === "seta" ? [i.dx, i.dy] : temTamanho(i) ? [i.w, i.h] : [0, 0];
      return porGesto({ tipo: "tamanho", id, x: e.clientX, y: e.clientY, w, h });
    }
    if (id) {
      const nova = e.shiftKey ? new Set(selecao.has(id) ? [...selecao].filter((x) => x !== id) : [...selecao, id]) : selecao.has(id) ? selecao : new Set([id]);
      setSelecao(nova);
      if (controle) return;
      pegar();
      const de = new Map(quadro.itens.filter((i) => nova.has(i.id)).map((i) => [i.id, { x: i.x, y: i.y }]));
      return porGesto({ tipo: "mover", x: e.clientX, y: e.clientY, de, andou: false });
    }
    pegar();
    const somar = e.shiftKey ? new Set(selecao) : new Set<string>();
    setSelecao(somar);
    porGesto({ tipo: "area", de: ponto, ate: ponto, somar });
  };

  const moveu = (e: Ponteiro<HTMLDivElement>) => {
    const g = gestoRef.current;
    if (!g) return;
    const z = cam.current.z;
    const ponto = noMundo(e.clientX, e.clientY);
    if (g.tipo === "andar") return irPara({ ...g.de, x: g.de.x + e.clientX - g.x, y: g.de.y + e.clientY - g.y });
    if (g.tipo === "mover") {
      const [dx, dy] = [(e.clientX - g.x) / z, (e.clientY - g.y) / z];
      if (!g.andou) {
        // Um clique com a mão trêmula não é um arraste.
        if (Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) return;
        g.andou = true;
        p.onMarcar?.();
      }
      return alterar((x) => ({ ...x, itens: x.itens.map((i) => (g.de.has(i.id) ? { ...i, x: Math.round(g.de.get(i.id)!.x + dx), y: Math.round(g.de.get(i.id)!.y + dy) } : i)) }), false);
    }
    if (g.tipo === "area") {
      const area: Caixa = { x: Math.min(g.de.x, ponto.x), y: Math.min(g.de.y, ponto.y), w: Math.abs(ponto.x - g.de.x), h: Math.abs(ponto.y - g.de.y) };
      setSelecao(new Set([...g.somar, ...quadro.itens.filter((i) => seTocam(area, caixaDe(i, medidas.current))).map((i) => i.id)]));
      return porGesto({ ...g, ate: ponto });
    }
    if (g.tipo === "tamanho") {
      const [w, h] = [Math.round(g.w + (e.clientX - g.x) / z), Math.round(g.h + (e.clientY - g.y) / z)];
      return trocarItem(g.id, (i) => (i.tipo === "seta" ? { ...i, dx: w, dy: h } : { ...i, w: Math.max(24, w), h: Math.max(24, h) } as Item), false);
    }
    if (g.tipo === "traco") {
      const [x, y] = [g.pontos[g.pontos.length - 2], g.pontos[g.pontos.length - 1]];
      return Math.hypot(ponto.x - x, ponto.y - y) * z < 1.5 ? undefined : porGesto({ ...g, pontos: [...g.pontos, ponto.x, ponto.y] });
    }
    if (g.tipo === "criar") {
      const [dx, dy] = [ponto.x - g.de.x, ponto.y - g.de.y];
      if (!g.andou && Math.hypot(dx, dy) * z < 4) return;
      g.andou = true;
      return trocarItem(g.id, (i) => (i.tipo === "seta" ? { ...i, dx: Math.round(dx), dy: Math.round(dy) } : { ...i, x: Math.min(g.de.x, ponto.x), y: Math.min(g.de.y, ponto.y), w: Math.max(1, Math.abs(dx)), h: Math.max(1, Math.abs(dy)) } as Item), false);
    }
    if (g.tipo === "apagar") return apagarEm(e.clientX, e.clientY);
    porGesto({ ...g, ate: ponto });
  };

  const soltou = (e: Ponteiro<HTMLDivElement>) => {
    const g = gestoRef.current;
    if (!g) return;
    porGesto(null);
    if (g.tipo === "andar") {
      if (g.clique && Math.hypot(e.clientX - g.x, e.clientY - g.y) < 4) leitura?.(g.clique);
      return;
    }
    if (g.tipo === "traco") {
      const [x, y] = g.pontos;
      const pontos = simplificar(g.pontos.map((v, i) => v - (i % 2 ? y : x)), 0.6 / cam.current.z);
      const tipo = ferramenta === "marca" ? "marca" : "lapis";
      return alterar((a) => ({ ...a, itens: [...a.itens, { id: novoId(), tipo, cor, x: Math.round(x), y: Math.round(y), pontos }] }));
    }
    if (g.tipo === "criar") {
      // Só clicou: nasce no tamanho de costume.
      if (!g.andou) trocarItem(g.id, (i) => (i.tipo === "seta" ? { ...i, dx: 140 } : { ...i, w: i.tipo === "nota" ? 180 : 160, h: i.tipo === "nota" ? 140 : 90 } as Item), false);
      else trocarItem(g.id, (i) => (temTamanho(i) ? { ...i, x: Math.round(i.x), y: Math.round(i.y), w: Math.max(24, Math.round(i.w)), h: Math.max(24, Math.round(i.h)) } : i), false);
      if (ferramenta === "nota") {
        comPasso.current = g.id;
        setEditando(g.id);
      }
      return p.onFerramenta("escolher");
    }
    if (g.tipo === "ligar") {
      const para = idEm(e.clientX, e.clientY);
      const ponto = noMundo(e.clientX, e.clientY);
      const alvo = quadro.itens.find((i) => i.id === para);
      if (!alvo || !ehBloco(alvo)) return p.onSoltar?.(g.de, g.porta, ponto, { x: e.clientX, y: e.clientY });
      const r = conectar(quadro, g.de, g.porta, alvo.id);
      if (typeof r === "string") return r ? p.onAviso?.(r) : undefined;
      alterar((x) => {
        const novo = conectar(x, g.de, g.porta, alvo.id);
        return typeof novo === "string" ? x : novo;
      });
    }
  };

  const abrirTexto = (e: { clientX: number; clientY: number }) => {
    // Com o mouse preso pelo gesto, o evento chega na tela e não no item: quem está embaixo vem do lugar.
    const alvo = document.elementFromPoint(e.clientX, e.clientY);
    if (leitura || !alvo || alvo.closest(CONTROLES)) return;
    const id = alvo.closest<HTMLElement>("[data-id]")?.dataset.id;
    const item = quadro.itens.find((i) => i.id === id);
    if (item && "texto" in item && !ehBloco(item)) return setEditando(item.id);
    if (id || ferramenta !== "escolher") return;
    const ponto = noMundo(e.clientX, e.clientY);
    const novo: Item = { id: novoId(), tipo: "texto", cor, x: Math.round(ponto.x), y: Math.round(ponto.y - 12), texto: "" };
    alterar((x) => ({ ...x, itens: [...x.itens, novo] }));
    setSelecao(new Set([novo.id]));
    comPasso.current = novo.id;
    setEditando(novo.id);
  };

  // ----- Teclado -----
  const teclou = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.target !== e.currentTarget) return;
    const mod = e.ctrlKey || e.metaKey;
    const tecla = e.key.toLowerCase();
    const feito = () => {
      e.preventDefault();
      e.stopPropagation();
    };
    if (e.key === " ") return feito(), setEspaco(true);
    if (leitura) return;
    if (mod && tecla === "z") return feito(), e.shiftKey ? p.onRefazer?.() : p.onDesfazer?.();
    if (mod && tecla === "y") return feito(), p.onRefazer?.();
    if (mod && tecla === "a") return feito(), setSelecao(new Set(quadro.itens.map((i) => i.id)));
    if (mod && tecla === "d" && selecao.size) {
      feito();
      const novos = idsDaCopia(selecao);
      alterar((x) => duplicar(x, novos));
      return setSelecao(new Set(novos.values()));
    }
    if (mod || e.altKey) return;
    if ((e.key === "Delete" || e.key === "Backspace") && selecao.size) {
      feito();
      alterar((x) => semItens(x, selecao));
      return setSelecao(new Set());
    }
    const passo = { ArrowLeft: [-1, 0], ArrowRight: [1, 0], ArrowUp: [0, -1], ArrowDown: [0, 1] }[e.key];
    if (passo && selecao.size) {
      feito();
      const n = e.shiftKey ? 20 : 4;
      return alterar((x) => ({ ...x, itens: x.itens.map((i) => (selecao.has(i.id) ? { ...i, x: i.x + passo[0] * n, y: i.y + passo[1] * n } : i)) }), !e.repeat);
    }
    if (e.key === "Escape" && (selecao.size || ferramenta !== "escolher")) {
      // Primeiro solta o que está na mão; só o Esc seguinte sai da tela cheia.
      feito();
      setSelecao(new Set());
      return p.onFerramenta("escolher");
    }
    if (e.key === "Enter" && selecao.size === 1) {
      const item = quadro.itens.find((i) => selecao.has(i.id));
      if (item && "texto" in item && !ehBloco(item)) return feito(), setEditando(item.id);
    }
    if (TECLAS[tecla]) return feito(), p.onFerramenta(TECLAS[tecla]);
  };

  // ----- Desenho -----
  // As formas menores ficam por cima: uma dentro da outra continua ao alcance do clique.
  const formas = useMemo(() => quadro.itens.filter(ehForma).sort((a, b) => b.w * b.h - a.w * a.h), [quadro.itens]);
  const riscos = useMemo(() => quadro.itens.filter((i) => ehTraco(i) || i.tipo === "seta"), [quadro.itens]);
  const unico = selecao.size === 1 ? quadro.itens.find((i) => selecao.has(i.id)) : undefined;
  const alca = !leitura && unico && !editando && (temTamanho(unico) ? { x: unico.x + unico.w, y: unico.y + unico.h } : unico.tipo === "seta" ? { x: unico.x + unico.dx, y: unico.y + unico.dy } : null);
  const comTexto = (i: Item) => ({ selecionado: selecao.has(i.id), editando: editando === i.id, onEscrever: (t: string) => digitar(i.id, t), onTexto: (t: string) => escrever(i.id, t) });
  const cursor = gesto?.tipo === "andar" ? "agarrando" : espaco || ferramenta === "mao" || leitura ? "mao" : ferramenta;

  return (
    <div
      ref={raiz}
      className={`q-tela q-cursor-${cursor}${leitura ? " q-leitura" : ""}`}
      tabIndex={0}
      role="application"
      aria-label={leitura ? "Todas as automações" : `Quadro ${quadro.nome}`}
      style={{ backgroundPosition: `${camera.x}px ${camera.y}px`, backgroundSize: `${24 * camera.z}px ${24 * camera.z}px` }}
      onPointerDown={baixou}
      onPointerMove={moveu}
      onPointerUp={soltou}
      onPointerCancel={() => porGesto(null)}
      onDoubleClick={abrirTexto}
      onKeyDown={teclou}
      onKeyUp={(e) => e.key === " " && setEspaco(false)}
      onBlur={() => setEspaco(false)}
      onFocus={(e) => e.target !== e.currentTarget && !gestoRef.current && trazer(e.target)}
      onInput={(e) => (e.target as HTMLElement).isContentEditable && trazer(e.target as Element)}
      onContextMenu={(e) => {
        if ((e.target as Element).closest(CONTROLES)) return;
        e.preventDefault();
        if (!leitura) p.onMenu?.(noMundo(e.clientX, e.clientY), { x: e.clientX, y: e.clientY });
      }}
    >
      <div ref={mundo} className="q-mundo" style={{ transform: `translate(${camera.x}px, ${camera.y}px) scale(${camera.z})` }}>
        {formas.map((i) => <FormaNaTela key={i.id} item={i} {...comTexto(i)} />)}
        {quadro.itens.map((i) => (i.tipo === "nota" ? <NotaNaTela key={i.id} item={i} {...comTexto(i)} /> : null))}
        <Ligacoes quadro={quadro} portas={portas} selecao={selecao} rodando={p.rodando ?? []} solta={gesto?.tipo === "ligar" ? gesto : null} />
        {quadro.itens.filter(ehBloco).map((i) => (
          <div key={i.id} data-id={i.id} data-mede={i.id} className={`q-item q-bloco-lugar${selecao.has(i.id) ? " q-selecionado" : ""}`} style={{ left: i.x, top: i.y }}>
            {p.bloco(i)}
          </div>
        ))}
        {quadro.itens.map((i) => (i.tipo === "texto" ? <TextoNaTela key={i.id} item={i} {...comTexto(i)} /> : null))}
        <svg className="q-desenhos" width={1} height={1} aria-hidden="true">
          {riscos.map((i) => (ehTraco(i) || i.tipo === "seta" ? <Risco key={i.id} item={i} selecionado={selecao.has(i.id)} /> : null))}
          {gesto?.tipo === "traco" && <Risco item={{ id: "", x: 0, y: 0, tipo: ferramenta === "marca" ? "marca" : "lapis", cor, pontos: gesto.pontos }} selecionado={false} />}
        </svg>
        {gesto?.tipo === "area" && (
          <div
            className="q-area"
            style={{ left: Math.min(gesto.de.x, gesto.ate.x), top: Math.min(gesto.de.y, gesto.ate.y), width: Math.abs(gesto.ate.x - gesto.de.x), height: Math.abs(gesto.ate.y - gesto.de.y) }}
          />
        )}
        {alca && <span className="q-alca" data-alca={unico!.id} style={{ left: alca.x, top: alca.y, transform: `translate(-50%, -50%) scale(${1 / camera.z})` }} />}
      </div>
    </div>
  );
}
