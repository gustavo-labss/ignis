import { useEffect, useState, type FormEvent } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DesignIcon } from "./DesignIcon";
import { semGit } from "./semGit";
import { Botao, Campo, Cartao, Paginas } from "./ui";
import { useLeitura } from "./useLeitura";

/** Uma worktree como o backend (`git_worktrees`) devolve. */
export type WorktreeStatus = {
  path: string;
  name: string;
  branch: string | null;
  head: string;
  detached: boolean;
  bare: boolean;
  locked: boolean;
  prunable: boolean;
  is_current: boolean;
  terminals: string[];
};

/** Parte lenta de cada worktree, pedida só para a página à vista. */
type Detalhe = { path: string; changes: number; ahead_of_main: number | null };

/** Worktrees por página. */
const POR_PAGINA = 6;

type Tone = "ok" | "warn" | "muted";

/** Estado mostrado no cartão. Só usa dados que o app realmente tem (sem "trabalhando" inventado). */
function stateOf(w: WorktreeStatus, d?: Detalhe): { label: string; tone: Tone } {
  if (w.prunable) return { label: "Pasta sumida", tone: "warn" };
  if (w.locked) return { label: "Travada", tone: "warn" };
  if (d && d.changes > 0) return { label: "Alterações sem commit", tone: "warn" };
  if (w.terminals.length > 0) return { label: "Terminal aberto", tone: "ok" };
  return { label: "Parada", tone: "muted" };
}

function aheadText(w: Detalhe): string {
  if (w.ahead_of_main === null) return "branch principal não encontrada";
  if (w.ahead_of_main === 0) return "sem commits à frente da principal";
  return `${w.ahead_of_main} ${w.ahead_of_main === 1 ? "commit" : "commits"} à frente da principal`;
}

function changesText(w: Detalhe): string {
  if (w.changes === 0) return "sem alterações";
  return `${w.changes} ${w.changes === 1 ? "arquivo alterado" : "arquivos alterados"}`;
}

/** Mapa à esquerda: a principal como linha vertical e as worktrees da página como braços saindo dela. */
function WorktreeMap({ tronco, arms, onAbrir }: { tronco: string; arms: WorktreeStatus[]; onAbrir: (w: WorktreeStatus) => void }) {
  const W = 300;
  const ROW = 84;
  const X_MAIN = 150;
  const SIDE = 80;
  const H = 110 + arms.length * ROW + 30;
  // Os nomes são HTML por cima do desenho: aparecem inteiros e descem de linha quando não cabem.
  const pos = (i: number) => ({ x: i % 2 === 0 ? X_MAIN + SIDE : X_MAIN - SIDE, y: 120 + i * ROW });
  return (
    <div className="wt-map" style={{ width: W, height: H }}>
      <svg width={W} height={H} aria-hidden="true">
        <line x1={X_MAIN} y1={24} x2={X_MAIN} y2={H} style={{ stroke: "var(--accent)" }} strokeWidth={5} />
        <circle cx={X_MAIN} cy={50} r={8} fill="none" style={{ stroke: "var(--accent)" }} strokeWidth={3} />
        {arms.map((w, i) => {
          const { x, y } = pos(i);
          const cor = `var(--lane-${(i + 1) % 6})`;
          return (
            <g key={w.path}>
              {/* Cada braço sai da altura dele: se todos saíssem do topo, passariam um por cima do outro. */}
              <path
                d={`M ${X_MAIN} ${y - 52} C ${X_MAIN} ${y - 20}, ${x} ${y - 40}, ${x} ${y}`}
                fill="none"
                style={{ stroke: cor }}
                strokeWidth={3}
              />
              <circle cx={x} cy={y} r={5} style={{ fill: cor }} />
            </g>
          );
        })}
      </svg>
      <div className="wt-map-label" style={{ left: X_MAIN + 18, top: 40, width: W - X_MAIN - 20 }}>
        {tronco}
      </div>
      {arms.map((w, i) => {
        const { x, y } = pos(i);
        return (
          <button
            key={w.path}
            type="button"
            className="wt-map-label centro wt-map-botao"
            style={{ left: x - 70, top: y - 10, width: 140 }}
            disabled={!w.branch}
            onClick={() => onAbrir(w)}
            aria-label={`Abrir o PR de ${w.name}`}
          >
            {w.name}
          </button>
        );
      })}
    </div>
  );
}

function WorktreeCard({
  w,
  d,
  isMain,
  abrindo,
  onAbrir,
}: {
  w: WorktreeStatus;
  d?: Detalhe;
  isMain: boolean;
  abrindo: boolean;
  onAbrir: (w: WorktreeStatus) => void;
}) {
  const state = stateOf(w, d);
  return (
    <li>
      <Cartao className={`wt-card${w.is_current ? " current" : ""}`}>
        <div className="wt-card-head">
          <span className="wt-name">{w.name}</span>
          <span className={`wt-state ${state.tone}`}>{state.label}</span>
        </div>
        <div>
          <span className="wt-branch">{w.branch ?? `sem branch (em ${w.head})`}</span>
        </div>
        <div className="wt-line">
          {w.terminals.length > 0
            ? `${w.terminals.length} ${w.terminals.length === 1 ? "terminal aberto" : "terminais abertos"} aqui`
            : "Sem terminal aberto"}
        </div>
        <div className="wt-line muted">
          {isMain ? (
            <span>branch principal</span>
          ) : d ? (
            <>
              <span>{changesText(d)}</span>
              <span>{aheadText(d)}</span>
            </>
          ) : (
            !w.prunable && <span>Lendo…</span>
          )}
        </div>
        {!isMain && w.branch && (
          <div>
            <Botao
              tamanho="p"
              icone={<DesignIcon name="abrir-externo" size={14} />}
              desativado={abrindo}
              onClick={() => onAbrir(w)}
              aria-label={`Abrir o PR de ${w.name}`}
            >
              {abrindo ? "Procurando o PR…" : "Abrir PR"}
            </Botao>
          </div>
        )}
        {w.locked && <div className="wt-line warn">Git travou esta worktree.</div>}
      </Cartao>
    </li>
  );
}

export function WorktreesView({
  root,
  version,
  ativo,
  onStatus,
}: {
  root: string;
  version: number;
  ativo: boolean;
  onStatus: (msg: string) => void;
}) {
  const [pagina, setPagina] = useState(0);
  const [creating, setCreating] = useState(false);
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  useEffect(() => setPagina(0), [root]);

  const lista = useLeitura<WorktreeStatus[]>(`worktrees|${root}`, () => invoke("git_worktrees"), version, ativo);
  const { erro: error, lendo: loading, reler: load } = lista;
  const items = lista.dados ?? [];
  const paginas = Math.max(1, Math.ceil(items.length / POR_PAGINA));
  const atual = Math.min(pagina, paginas - 1);
  const visiveis = items.slice(atual * POR_PAGINA, (atual + 1) * POR_PAGINA);
  const caminhos = visiveis.map((w) => w.path);
  const detalhes = useLeitura<Detalhe[]>(
    `detalhes|${root}|${caminhos.join("|")}`,
    () => invoke("git_worktree_details", { paths: caminhos }),
    version,
    ativo && caminhos.length > 0,
  );
  const detalheDe = (w: WorktreeStatus) => detalhes.dados?.find((d) => d.path === w.path);

  // Abre no navegador o PR da branch ou, sem PR conhecido, a página da branch no servidor.
  const abrirPrDaWorktree = async (w: WorktreeStatus) => {
    if (!w.branch || abrindo) return;
    setAbrindo(w.path);
    try {
      const link = await invoke<{ url: string; number: number | null }>("pr_link", { repo: root, branch: w.branch });
      await openUrl(link.url);
      onStatus(link.number ? `PR ${link.number} aberto no navegador.` : `Não achei um PR concluído de ${w.branch}. Abri a branch no servidor.`);
    } catch (e) {
      onStatus(String(e));
    } finally {
      setAbrindo(null);
    }
  };

  const create = async (e: FormEvent) => {
    e.preventDefault();
    const name = branch.trim();
    if (!name) return;
    setBusy(true);
    setCreateError(null);
    try {
      await invoke<string>("git_worktree_add", { branch: name });
      setBranch("");
      setCreating(false);
      await load();
    } catch (err) {
      setCreateError(String(err));
    } finally {
      setBusy(false);
    }
  };

  const count = items.length;

  if (error && semGit(error)) {
    return (
      <div className="empty">
        <p>Esta pasta não usa Git, então não há worktrees.</p>
        <p className="muted">Abra uma pasta com repositório Git para ver e criar worktrees.</p>
      </div>
    );
  }

  return (
    <div className="wt-view">
      <div className="wt-toolbar">
        <span className="muted small">
          {count === 1 ? "1 pasta de trabalho" : `${count} pastas de trabalho`}
        </span>
        <Paginas pagina={atual} total={paginas} onMudar={setPagina} />
        <Botao variante="primario" onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
          Nova worktree
        </Botao>
      </div>

      {creating && (
        <form className="wt-create" onSubmit={create}>
          <Campo
            className="wt-create-campo"
            rotulo="Nome da branch nova"
            rotuloOculto
            autoFocus
            value={branch}
            onChange={(e) => setBranch(e.target.value)}
            placeholder="nome da branch, ex.: feat/login"
            disabled={busy}
          />
          <Botao type="submit" variante="primario" desativado={busy || !branch.trim()}>
            {busy ? "Criando…" : "Criar"}
          </Botao>
          <Botao
            desativado={busy}
            onClick={() => {
              setCreating(false);
              setCreateError(null);
            }}
          >
            Cancelar
          </Botao>
          {createError && <p className="error wt-create-error">{createError}</p>}
        </form>
      )}

      {error && <p className="error">Não consegui ler as worktrees: {error}</p>}
      {!error && loading && count === 0 && <p className="muted">Carregando worktrees…</p>}

      <div className="wt-body">
        <div className="wt-map-wrap">
          <div className="muted small">Clique numa worktree para abrir o PR dela</div>
          {count > 0 && (
            <WorktreeMap
              tronco={items[0].branch ?? "sem branch"}
              arms={visiveis.filter((w) => w !== items[0])}
              onAbrir={abrirPrDaWorktree}
            />
          )}
        </div>
        <ul className="wt-list">
          {visiveis.map((w) => (
            <WorktreeCard
              key={w.path}
              w={w}
              d={detalheDe(w)}
              isMain={w === items[0]}
              abrindo={abrindo === w.path}
              onAbrir={abrirPrDaWorktree}
            />
          ))}
        </ul>
      </div>

      <p className="muted small wt-note">Cada branch só pode estar em uma worktree.</p>
    </div>
  );
}
