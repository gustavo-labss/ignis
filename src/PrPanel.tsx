import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { openUrl } from "@tauri-apps/plugin-opener";
import { DesignIcon } from "./DesignIcon";
import { Botao, Chip, Dica, ItemLista, Lista, TextoCortavel, useMais } from "./ui";
import { useLeitura } from "./useLeitura";
import type { Ambiente } from "./Ambientes";
import "./PrPanel.css";

// Pull requests (GitHub CLI ou histórico do Azure DevOps) e o painel de detalhes do PR escolhido.

export type Pr = {
  number: number;
  title: string;
  headRefName: string;
  baseRefName: string;
  isDraft: boolean;
  state: "OPEN" | "CLOSED" | "MERGED";
  url: string;
  author: { login: string } | null;
  /** Commit de mesclagem (merge ou squash) e ponta da branch do PR: ligam o PR às bolinhas da árvore. */
  mergeCommit?: { oid: string } | null;
  headRefOid?: string;
};

/** Estado visível do PR: rascunho e aberto vêm do GitHub; mesclado e fechado são estados próprios. */
type PrEstado = "open" | "draft" | "merged" | "closed";

function prEstado(pr: Pr): PrEstado {
  if (pr.state === "MERGED") return "merged";
  if (pr.state === "CLOSED") return "closed";
  return pr.isDraft ? "draft" : "open";
}

const PR_ESTADO: Record<PrEstado, { texto: string; icone: "pr-aberto" | "pr-rascunho" | "pr-mesclado" | "fechar" }> = {
  open: { texto: "Aberto", icone: "pr-aberto" },
  draft: { texto: "Rascunho", icone: "pr-rascunho" },
  merged: { texto: "Mesclado", icone: "pr-mesclado" },
  closed: { texto: "Fechado", icone: "fechar" },
};

type PrFile = { path: string; additions?: number; deletions?: number };

/** PRs lidos por vez. O backend manda no máximo 300. */
const PASSO = 30;
const MAXIMO = 300;

/** Aba PRs: lista por ambiente e, ao lado, o detalhe do escolhido. */
export function PrsView({ root, ativo, recarga, ambiente }: { root: string; ativo: boolean; recarga: number; ambiente: Ambiente | null }) {
  const [limite, setLimite] = useState(PASSO);
  const [escolhido, setEscolhido] = useState<number | null>(null);
  useEffect(() => {
    setLimite(PASSO);
    setEscolhido(null);
  }, [root]);
  // Relê só ao trocar de repositório, pedir mais ou clicar em Atualizar: no GitHub isso usa a rede.
  const { dados, erro, lendo } = useLeitura<string>(`prs|${root}`, () => invoke("pr_list", { limit: limite }), `${limite}|${recarga}`, ativo);
  const todos = useMemo(() => (dados ? (JSON.parse(dados) as Pr[]) : null), [dados]);

  if (erro) {
    return (
      <div className="empty">
        <p>{/program not found|cannot find|No such file/i.test(erro) ? "Para ver os PRs do GitHub, instale o GitHub CLI (gh)." : "Não consegui ler os PRs."}</p>
        <p className="muted">{erro}</p>
      </div>
    );
  }
  if (!todos) return <p className="muted aa-aviso">Lendo os PRs…</p>;

  const lista = ambiente ? todos.filter((pr) => pr.baseRefName === ambiente.name) : todos;
  const pr = lista.find((p) => p.number === escolhido) ?? null;
  const temMais = todos.length >= limite && limite < MAXIMO;

  return (
    <div className={`prs${pr ? "" : " sem-detalhe"}`}>
      <div className="prs-lista">
        {todos.some((p) => p.url.includes("/_git/")) && (
          <p className="ui-nota">No Azure DevOps aparecem os PRs já concluídos, lidos do histórico.</p>
        )}
        {lista.length === 0 && <p className="muted">Nenhum PR {ambiente ? `para ${ambiente.name} ` : ""}entre os {todos.length} mais recentes.</p>}
        <Lista>
          {lista.map((p) => (
            <ItemLista
              key={p.number}
              titulo={`#${p.number} ${p.title}`}
              sub={[p.headRefName, p.baseRefName && `para ${p.baseRefName}`, p.author?.login].filter(Boolean).join(" · ")}
              inicio={<DesignIcon name={PR_ESTADO[prEstado(p)].icone} size={16} className={`pr-state ${prEstado(p)}`} />}
              fim={PR_ESTADO[prEstado(p)].texto}
              selecionado={p.number === escolhido}
              onClick={() => setEscolhido((atual) => (atual === p.number ? null : p.number))}
            />
          ))}
        </Lista>
        {temMais && (
          <Botao bloco onClick={() => setLimite((n) => Math.min(MAXIMO, n + PASSO))}>
            {lendo && todos.length < limite ? "Carregando…" : `Mostrar mais ${PASSO}`}
          </Botao>
        )}
        {todos.length >= MAXIMO && <p className="ui-nota">Mostrando os {MAXIMO} mais recentes.</p>}
      </div>
      {pr && (
        <aside className="prs-detalhe" aria-label={`Detalhes do PR ${pr.number}`}>
          <PrDetails key={pr.number} pr={pr} />
        </aside>
      )}
    </div>
  );
}

/** Detalhes de um PR: título, autor, branches de origem e destino e arquivos alterados. */
function PrDetails({ pr }: { pr: Pr }) {
  const [files, setFiles] = useState<PrFile[] | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let alive = true;
    setFiles(null);
    setError(null);
    invoke<string>("pr_detail", { number: pr.number })
      .then((raw) => {
        if (alive) setFiles((JSON.parse(raw) as { files?: PrFile[] }).files ?? []);
      })
      .catch((e) => {
        if (alive) setError(String(e));
      });
    return () => {
      alive = false;
    };
  }, [pr.number]);

  const [vistos, mais] = useMais(files ?? [], 30);
  const estado = prEstado(pr);

  return (
    <div className="detail-body pr-detalhe">
      <TextoCortavel texto={`#${pr.number} ${pr.title}`} className="detail-title" />
      <dl className="detail-meta">
        <dt>Autor</dt>
        <dd>
          <TextoCortavel texto={pr.author?.login ?? "desconhecido"} />
        </dd>
        <dt>Origem</dt>
        <dd>
          <TextoCortavel texto={pr.headRefName || "branch já apagada"} className="pr-ramo" />
        </dd>
        {pr.baseRefName && (
          <>
            <dt>Destino</dt>
            <dd>
              <TextoCortavel texto={pr.baseRefName} className="pr-ramo" />
            </dd>
          </>
        )}
        <dt>Estado</dt>
        <dd>
          <Chip
            texto={PR_ESTADO[estado].texto}
            tom={estado === "open" ? "sucesso" : estado === "merged" ? "destaque" : "neutro"}
            icone={<DesignIcon name={PR_ESTADO[estado].icone} size={14} />}
          />
        </dd>
      </dl>
      <Botao bloco icone={<DesignIcon name="abrir-externo" size={14} />} onClick={() => openUrl(pr.url)}>
        Abrir no navegador
      </Botao>

      <h3 className="pr-corner-titulo">Arquivos alterados{files ? ` · ${files.length}` : ""}</h3>
      {error && (
        <Dica texto={error} focavel bloco>
          <p className="ui-nota ui-nota-erro">Não consegui ler os arquivos.</p>
        </Dica>
      )}
      {!error && files === null && <p className="ui-nota">Carregando…</p>}
      {files?.length === 0 && <p className="ui-nota">Nenhum arquivo listado.</p>}
      <Lista>
        {vistos.map((f) => {
          const corte = f.path.lastIndexOf("/");
          return (
            <ItemLista
              key={f.path}
              titulo={f.path.slice(corte + 1)}
              sub={corte >= 0 ? f.path.slice(0, corte) : undefined}
              textoCompleto={f.path}
              fim={
                typeof f.additions === "number" && typeof f.deletions === "number" ? (
                  <span className="file-stat">
                    <span className="add">+{f.additions}</span> <span className="del">−{f.deletions}</span>
                  </span>
                ) : undefined
              }
            />
          );
        })}
      </Lista>
      {mais}
    </div>
  );
}
