import { useEffect, useState, type FormEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { abrirPrDaBranch, descricaoDoAmbiente, type Ambiente } from "./Ambientes";
import { ArvoreAmbiente } from "./ArvoreAmbiente";
import { DesignIcon } from "./DesignIcon";
import { semGit } from "./semGit";
import { Botao, Campo } from "./ui";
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
  env: string | null;
  terminals: string[];
};

/** Parte lenta de cada worktree, pedida só para a página à vista. */
type Detalhe = { path: string; changes: number; base: string | null; ahead: number | null };

/** Worktrees acrescentadas ao desenho por vez e o máximo mostrado. */
const PASSO = 6;
const MAXIMO = 60;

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
  if (w.ahead === null || !w.base) return "sem branch de ambiente para comparar";
  if (w.ahead === 0) return `nada fora da ${w.base}`;
  return `${w.ahead} ${w.ahead === 1 ? "commit" : "commits"} fora da ${w.base}`;
}

function changesText(w: Detalhe): string {
  if (w.changes === 0) return "sem alterações";
  return `${w.changes} ${w.changes === 1 ? "arquivo alterado" : "arquivos alterados"}`;
}

/** Cartão de uma worktree, usado no tronco e nos galhos. */
function Cartao({ w, d, onAbrir, abrindo }: { w: WorktreeStatus; d?: Detalhe; abrindo: boolean; onAbrir?: (w: WorktreeStatus) => void }) {
  const estado = stateOf(w, d);
  const terminais = w.terminals.length;
  return (
    <>
      <strong className="aa-nome">{w.name}</strong>
      <span className="aa-assunto">{w.branch ?? `sem branch (em ${w.head})`}</span>
      <span className="aa-linha">
        <span className={`aa-situacao ${estado.tone === "ok" ? "juntada" : estado.tone === "warn" ? "atencao" : ""}`}>{estado.label}</span>
        {w.is_current && <span className="aa-dado">em uso no Icarus</span>}
        {terminais > 0 && <span className="aa-dado">{terminais === 1 ? "1 terminal" : `${terminais} terminais`}</span>}
      </span>
      <span className="aa-dado">{d ? `${changesText(d)} · ${aheadText(d)}` : w.prunable ? "a pasta não existe mais" : "Lendo…"}</span>
      {onAbrir && w.branch && (
        <span>
          <Botao
            tamanho="p"
            variante="fantasma"
            icone={<DesignIcon name="abrir-externo" size={14} />}
            desativado={abrindo}
            onClick={() => onAbrir(w)}
            aria-label={`Abrir o PR de ${w.name}`}
          >
            {abrindo ? "Procurando o PR…" : "Abrir PR"}
          </Botao>
        </span>
      )}
    </>
  );
}

export function WorktreesView({
  root,
  menu,
  version,
  ativo,
  onStatus,
  ambiente,
  principal,
}: {
  root: string;
  /** Escolha do ambiente, na mesma linha dos controles. */
  menu: ReactNode;
  version: number;
  ativo: boolean;
  onStatus: (msg: string) => void;
  /** Só as worktrees deste ambiente; null mostra todas. */
  ambiente: Ambiente | null;
  /** Nome da branch principal, para o meio do desenho. */
  principal: string | null;
}) {
  const [quantas, setQuantas] = useState(PASSO);
  const [creating, setCreating] = useState(false);
  const [branch, setBranch] = useState("");
  const [busy, setBusy] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  useEffect(() => setQuantas(PASSO), [root, ambiente?.id]);

  const lista = useLeitura<WorktreeStatus[]>(`worktrees|${root}`, () => invoke("git_worktrees"), version, ativo);
  const { erro: error, lendo: loading, reler: load } = lista;
  const items = lista.dados ?? [];
  // A primeira é a pasta do próprio repositório: fica no tronco. As outras são os galhos.
  const [casa, ...outras] = items;
  const galhos = ambiente ? outras.filter((w) => w.env === ambiente.id) : outras;
  const visiveis = galhos.slice(0, Math.min(quantas, MAXIMO));
  const faltam = Math.min(galhos.length, MAXIMO) - visiveis.length;
  const caminhos = [casa, ...visiveis].filter(Boolean).map((w) => w.path);
  const detalhes = useLeitura<Detalhe[]>(
    `detalhes|${root}`,
    () => invoke("git_worktree_details", { paths: caminhos }),
    `${version}|${caminhos.join("|")}`,
    ativo && caminhos.length > 0,
  );
  const detalheDe = (w: WorktreeStatus) => detalhes.dados?.find((d) => d.path === w.path);

  const abrirPr = async (w: WorktreeStatus) => {
    if (!w.branch) return;
    setAbrindo(w.path);
    await abrirPrDaBranch(root, w.branch, onStatus);
    setAbrindo(null);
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

  const count = galhos.length;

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
        {menu}
        <span className="muted small">
          {count === 1 ? "1 worktree" : `${count} worktrees`}
          {ambiente ? ` de ${ambiente.name}` : ""}
        </span>
        <Botao onClick={() => setCreating((v) => !v)} aria-expanded={creating}>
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
      {!error && loading && items.length === 0 && <p className="muted">Carregando worktrees…</p>}

      {casa && (
        <ArvoreAmbiente
          tronco={
            ambiente && ambiente.name !== casa.branch ? (
              <>
                <strong className="aa-nome">{ambiente.name}</strong>
                <span className="aa-dado">{descricaoDoAmbiente(ambiente.id)}</span>
              </>
            ) : (
              <>
                <span className="aa-dado">{principal && casa.branch !== principal ? `principal: ${principal}` : "pasta do repositório"}</span>
                <Cartao w={casa} d={detalheDe(casa)} abrindo={false} />
              </>
            )
          }
          galhos={visiveis.map((w) => ({
            id: w.path,
            conteudo: <Cartao w={w} d={detalheDe(w)} abrindo={abrindo === w.path} onAbrir={abrirPr} />,
          }))}
          continua={faltam > 0}
          rodape={
            faltam > 0 ? (
              <Botao onClick={() => setQuantas((n) => n + PASSO)}>
                Mostrar mais {Math.min(PASSO, faltam)} de {faltam}
              </Botao>
            ) : galhos.length > MAXIMO ? (
              <p className="muted">
                Mostrando {MAXIMO} de {galhos.length} worktrees.
              </p>
            ) : galhos.length === 0 ? (
              <p className="muted">Nenhuma worktree{ambiente ? ` de ${ambiente.name}` : " além da pasta do repositório"}.</p>
            ) : null
          }
        />
      )}

    </div>
  );
}
