// O grafo de commits: linhas em SVG, texto em HTML e só o trecho à vista é desenhado.
import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type MouseEvent, type PointerEvent, type ReactNode } from "react";
import { tempoRelativo } from "../gitGrafo";
import { Botao, BotaoIcone, Icone, MenuDeContexto, type OpcaoDoMenu } from "../ui";
import { SEM_COMMIT, caminho, desenhar, iniciais, type Commit, type Etiqueta } from "./historico";
import { colunasDoGrafo, type Arrastadas } from "./larguras";
import "./Grafo.css";

/** Altura da linha em cada nível de zoom. */
const ZOOM = [24, 28, 32, 38, 44];
/** Altura do cabeçalho das colunas. */
const CABECALHO = 32;
/** Linhas desenhadas além das que se vêem. */
const FOLGA = 4;

type Props = {
  commits: Commit[];
  /** Commit em que está a branch principal: ela fica na primeira trilha. */
  principal?: string;
  escolhido: string | null;
  onEscolher: (sha: string) => void;
  /** Abrir uma etiqueta (branch ou tag) no detalhe. */
  onAbrirEtiqueta: (etiqueta: Etiqueta, sha: string) => void;
  /** Itens do menu do botão direito. */
  opcoes: (commit: Commit, etiqueta?: Etiqueta) => OpcaoDoMenu[];
  /** Linhas que a busca achou; vazio sem busca. */
  achados?: number[] | null;
  /** Rola até o commit escolhido quando este número muda. */
  revelar?: number;
  /** Depois da última linha ("Carregar mais"). */
  rodape?: ReactNode;
};

type Aberto = { x: number; y: number; rotulo: string; opcoes: OpcaoDoMenu[]; botao?: string };

export function Grafo({ commits, principal, escolhido, onEscolher, onAbrirEtiqueta, opcoes, achados, revelar, rodape }: Props) {
  const raiz = useRef<HTMLDivElement>(null);
  const rolagem = useRef<HTMLDivElement>(null);
  const id = useId();
  const [vista, setVista] = useState({ largura: 900, altura: 600 });
  const [topo, setTopo] = useState(0);
  const [zoom, setZoom] = useState(2);
  const [arrastadas, setArrastadas] = useState<Arrastadas>({});
  /** Trilha sob o mouse: as outras esmaecem. */
  const [destaque, setDestaque] = useState<number | null>(null);
  const [menu, setMenu] = useState<Aberto | null>(null);

  const desenho = useMemo(() => desenhar(commits, principal), [commits, principal]);
  const achadas = useMemo(() => (achados ? new Set(achados) : null), [achados]);
  const altura = ZOOM[zoom];
  const col = colunasDoGrafo(vista.largura, desenho.colunas, arrastadas);
  const escolhida = escolhido ? desenho.indice.get(escolhido) : undefined;

  useLayoutEffect(() => {
    const el = raiz.current!;
    const medir = () => {
      // Escondida, a tela mede zero: fica a última medida.
      if (el.clientWidth) setVista({ largura: el.clientWidth, altura: el.clientHeight });
    };
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, []);

  const mostrar = (linha: number) => {
    const el = rolagem.current!;
    const y = linha * altura;
    const cabe = el.clientHeight - CABECALHO;
    if (y < el.scrollTop + altura) el.scrollTop = y - altura * 2;
    else if (y > el.scrollTop + cabe - altura * 2) el.scrollTop = y - cabe + altura * 3;
  };
  useEffect(() => {
    if (revelar && escolhida !== undefined) mostrar(escolhida);
    // Só quando pedem: rolar a cada mudança puxaria a tela de volta.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [revelar]);

  // Ao mudar o zoom, o meio do que se vê continua no meio.
  const meio = useRef<number | null>(null);
  const mudarZoom = (passo: number) => {
    const el = rolagem.current!;
    meio.current = (el.scrollTop + el.clientHeight / 2) / altura;
    setZoom((z) => Math.max(0, Math.min(ZOOM.length - 1, z + passo)));
  };
  useLayoutEffect(() => {
    const el = rolagem.current!;
    if (meio.current === null) return;
    el.scrollTop = meio.current * altura - el.clientHeight / 2;
    meio.current = null;
  }, [altura]);

  const primeira = Math.max(0, Math.floor(topo / altura) - FOLGA);
  const ultima = Math.min(commits.length, Math.ceil((topo + vista.altura) / altura) + FOLGA);
  const x = (coluna: number) => col.etiquetas + 14 + coluna * col.passo;
  const y = (linha: number) => (linha - primeira) * altura + altura / 2;
  const largura = col.etiquetas + col.grafo;
  const raio = Math.min(10, altura / 2 - 3, Math.max(5, col.passo / 2 - 0.5));
  const apagada = (linha: number) => (achadas && !achadas.has(linha)) || (destaque !== null && desenho.nos[linha].trilha !== destaque);
  const cor = (n: number) => `var(--git-lane-${n})`;

  const grade: CSSProperties = {
    gridTemplateColumns: [col.etiquetas, col.grafo, "minmax(0, 1fr)", col.autor && 104, col.data && 84, col.codigo && 76]
      .filter(Boolean)
      .map((c) => (typeof c === "number" ? `${c}${"px"}` : c))
      .join(" "),
  };

  const menuDoCommit = (commit: Commit, px: number, py: number, etiqueta?: Etiqueta) => {
    const itens = opcoes(commit, etiqueta);
    if (itens.length) setMenu({ x: px, y: py, rotulo: "Ações do commit", opcoes: itens });
  };
  const menuDasEtiquetas = (commit: Commit, px: number, py: number, botao?: string) =>
    setMenu({
      x: px,
      y: py,
      botao,
      rotulo: "Etiquetas deste commit",
      opcoes: [
        { tipo: "titulo", texto: "Neste commit" },
        ...commit.etiquetas.map((e) => ({ texto: e.tipo === "tag" ? `Tag ${e.nome}` : e.nome, onEscolher: () => onAbrirEtiqueta(e, commit.sha) })),
      ],
    });
  const fecharMenu = () => {
    setMenu(null);
    rolagem.current?.focus();
  };

  const ir = (passo: number) => {
    const linhas = achados?.length ? achados : null;
    const atual = escolhida ?? (passo > 0 ? -1 : commits.length);
    const alvo = linhas
      ? passo > 0
        ? (linhas.find((i) => i > atual) ?? linhas[0])
        : ([...linhas].reverse().find((i) => i < atual) ?? linhas[linhas.length - 1])
      : Math.max(0, Math.min(commits.length - 1, atual + passo));
    if (!commits[alvo]) return;
    onEscolher(commits[alvo].sha);
    mostrar(alvo);
  };
  const teclas = (e: KeyboardEvent) => {
    if (e.target !== rolagem.current) return;
    const passo = e.key === "ArrowDown" ? 1 : e.key === "ArrowUp" ? -1 : 0;
    if (passo) {
      e.preventDefault();
      return ir(passo);
    }
    if (escolhida === undefined) return;
    const commit = commits[escolhida];
    const linha = document.getElementById(`${id}-${escolhida}`)?.getBoundingClientRect();
    if (!linha) return;
    if (e.key === "ArrowRight" && commit.etiquetas.length) {
      e.preventDefault();
      menuDasEtiquetas(commit, linha.left + 12, linha.bottom);
    } else if (e.key === "ContextMenu" || (e.key === "F10" && e.shiftKey)) {
      e.preventDefault();
      menuDoCommit(commit, linha.left + largura, linha.bottom);
    }
  };

  const puxar = (qual: keyof Arrastadas) => (e: PointerEvent<HTMLElement>) => {
    const el = e.currentTarget;
    const inicio = e.clientX;
    const antes = col[qual === "etiquetas" ? "etiquetas" : "grafo"];
    el.setPointerCapture(e.pointerId);
    const mover = (m: globalThis.PointerEvent) =>
      setArrastadas((a) => ({ ...a, [qual]: Math.max(qual === "etiquetas" ? 80 : 50, antes + m.clientX - inicio) }));
    el.addEventListener("pointermove", mover);
    el.addEventListener("lostpointercapture", () => el.removeEventListener("pointermove", mover), { once: true });
  };

  const pilula = (e: Etiqueta, corDaTrilha: number, sha: string, trilha: number) => (
    <span
      className={`gg-etiqueta${e.tipo === "tag" ? " tag" : ""}${e.atual ? " atual" : ""}`}
      style={{ "--c": cor(corDaTrilha) } as CSSProperties}
      title={e.nome}
      onPointerEnter={() => e.tipo === "branch" && setDestaque(trilha)}
      onPointerLeave={() => setDestaque(null)}
      onClick={(ev) => {
        ev.stopPropagation();
        onAbrirEtiqueta(e, sha);
      }}
      onContextMenu={(ev) => {
        ev.preventDefault();
        ev.stopPropagation();
        onEscolher(sha);
        menuDoCommit(commits[desenho.indice.get(sha)!], ev.clientX, ev.clientY, e);
      }}
    >
      {e.atual && <Icone nome="aplicar" />}
      {e.tipo === "tag" && <Icone nome="etiqueta" />}
      <span className="gg-etiqueta-nome">{e.nome}</span>
      {col.iconesNasEtiquetas && e.local && <Icone nome="computador" rotulo="neste computador" />}
      {col.iconesNasEtiquetas && e.remota && <Icone nome="nuvem" rotulo="no servidor" />}
    </span>
  );

  const agora = Date.now();
  const linhas: ReactNode[] = [];
  for (let i = primeira; i < ultima; i++) {
    const c = commits[i];
    const no = desenho.nos[i];
    const resto = c.etiquetas.length - 1;
    const botao = `${id}-mais-${i}`;
    linhas.push(
      <div
        key={c.sha}
        id={`${id}-${i}`}
        role="option"
        aria-selected={c.sha === escolhido}
        className={`gg-linha${c.pais.length > 1 ? " juncao" : ""}${c.sha === SEM_COMMIT ? " sem-commit" : ""}${apagada(i) ? " apagada" : ""}`}
        style={{ ...grade, top: i * altura, height: altura }}
        onClick={() => onEscolher(c.sha)}
        onContextMenu={(e: MouseEvent) => {
          e.preventDefault();
          onEscolher(c.sha);
          menuDoCommit(c, e.clientX, e.clientY);
        }}
      >
        <span className="gg-etiquetas">
          {c.etiquetas.length > 0 && pilula(c.etiquetas[0], no.cor, c.sha, no.trilha)}
          {resto > 0 && (
            <Botao
              tamanho="p"
              className="gg-mais"
              id={botao}
              tabIndex={-1}
              aria-haspopup="menu"
              aria-expanded={menu?.botao === botao}
              aria-label={`Mais ${resto} neste commit: ${c.etiquetas.slice(1).map((e) => e.nome).join(", ")}`}
              onClick={(e) => {
                e.stopPropagation();
                onEscolher(c.sha);
                const r = e.currentTarget.getBoundingClientRect();
                menuDasEtiquetas(c, r.left, r.bottom + 4, botao);
              }}
            >
              +{resto}
            </Botao>
          )}
        </span>
        <span />
        <span className="gg-assunto" title={c.assunto}>
          {c.assunto}
        </span>
        {col.autor && <span className="gg-dado">{c.autor}</span>}
        {col.data && <span className="gg-dado">{c.data ? tempoRelativo(c.data, agora) : ""}</span>}
        {col.codigo && <span className="gg-dado gg-codigo">{c.sha === SEM_COMMIT ? "" : c.sha.slice(0, 7)}</span>}
      </div>,
    );
  }

  return (
    <div className="git-grafo" ref={raiz}>
      <div
        className="gg-rolagem"
        ref={rolagem}
        tabIndex={0}
        role="listbox"
        aria-label="Histórico de commits"
        aria-activedescendant={escolhida !== undefined && escolhida >= primeira && escolhida < ultima ? `${id}-${escolhida}` : undefined}
        onScroll={(e) => {
          setTopo(e.currentTarget.scrollTop);
          setMenu(null);
        }}
        onKeyDown={teclas}
      >
        <div className="gg-cabecalho" style={grade} aria-hidden="true">
          <span>
            Branch / tag
            <i className="gg-puxador" onPointerDown={puxar("etiquetas")} />
          </span>
          <span>
            Grafo
            <i className="gg-puxador" onPointerDown={puxar("grafo")} />
          </span>
          <span>Commit</span>
          {col.autor && <span>Autor</span>}
          {col.data && <span>Data</span>}
          {col.codigo && <span>SHA</span>}
        </div>
        <div className="gg-corpo" style={{ height: commits.length * altura }}>
          <svg className="gg-desenho" style={{ top: primeira * altura }} width={largura} height={Math.max(0, ultima - primeira) * altura} aria-hidden="true">
            {desenho.nos.slice(primeira, ultima).map((n) => {
              const meia = y(n.linha) - altura / 2 + 1;
              const fraco = apagada(n.linha) ? 0.25 : 1;
              return (
                <g key={n.linha} fill={cor(n.cor)}>
                  <rect x={x(n.coluna)} y={meia} width={Math.max(0, largura - x(n.coluna))} height={altura - 2} opacity={0.13 * fraco} />
                  <rect x={largura - 2} y={meia} width={2} height={altura - 2} opacity={0.9 * fraco} />
                  {commits[n.linha].etiquetas.length > 0 && <rect x={12} y={y(n.linha) - 0.5} width={Math.max(0, x(n.coluna) - 12)} height={1} opacity={0.5 * fraco} />}
                </g>
              );
            })}
            {desenho.ligacoes.map((l, i) =>
              l.ateLinha < primeira || l.deLinha > ultima ? null : (
                <path
                  key={i}
                  className="gg-ligacao"
                  d={caminho(
                    x(l.deColuna),
                    y(l.deLinha),
                    x(l.coluna),
                    x(l.ateColuna),
                    l.ateLinha >= commits.length ? y(l.ateLinha) - altura / 2 : y(l.ateLinha),
                    Math.min(8, altura / 2 - 2),
                  )}
                  stroke={cor(l.cor)}
                  strokeDasharray={l.semCommit ? "3 4" : undefined}
                  opacity={destaque !== null && l.trilha !== destaque ? 0.16 : achadas ? 0.4 : 1}
                />
              ),
            )}
            {desenho.nos.slice(primeira, ultima).map((n) => {
              const c = commits[n.linha];
              const juncao = c.pais.length > 1;
              const r = juncao ? 4.5 : raio;
              const cx = x(n.coluna);
              const cy = y(n.linha);
              return (
                <g key={n.linha}>
                  <circle className="gg-fundo" cx={cx} cy={cy} r={r + 1.5} />
                  <g opacity={apagada(n.linha) ? 0.25 : 1}>
                    {juncao ? (
                      <circle cx={cx} cy={cy} r={r} fill={cor(n.cor)} />
                    ) : (
                      <>
                        <circle cx={cx} cy={cy} r={r - 0.5} className="gg-no" stroke={cor(n.cor)} fill={c.semCommit ? "none" : cor(n.cor)} strokeDasharray={c.semCommit ? "3 3" : undefined} />
                        {!c.semCommit && r >= 8 && (
                          <text className="gg-iniciais" x={cx} y={cy} fontSize={r > 9 ? 9 : 8}>
                            {iniciais(c.autor)}
                          </text>
                        )}
                      </>
                    )}
                  </g>
                  {c.sha === escolhido && <circle className="gg-anel" cx={cx} cy={cy} r={r + 2.5} />}
                </g>
              );
            })}
          </svg>
          {linhas}
        </div>
        {!commits.length && <p className="ui-nota gg-vazio">Nenhum commit para mostrar.</p>}
        {rodape && <div className="gg-rodape">{rodape}</div>}
      </div>
      {col.zoom && (
        <div className="gg-zoom" role="group" aria-label="Altura das linhas">
          <BotaoIcone rotulo="Linhas mais compactas" tamanho="p" icone={<Icone nome="menos" />} desativado={zoom === 0} onClick={() => mudarZoom(-1)} />
          <BotaoIcone rotulo="Linhas mais altas" tamanho="p" icone={<Icone nome="mais" />} desativado={zoom === ZOOM.length - 1} onClick={() => mudarZoom(1)} />
        </div>
      )}
      {menu && <MenuDeContexto x={menu.x} y={menu.y} rotulo={menu.rotulo} opcoes={menu.opcoes} onFechar={fecharMenu} />}
    </div>
  );
}
