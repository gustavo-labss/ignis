import { useEffect, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { MenuAmbientes, type Ambiente } from "./Ambientes";
import { BranchesTree } from "./BranchesTree";
import { DesignIcon } from "./DesignIcon";
import { Icon } from "./Icons";
import { PrsView } from "./PrPanel";
import { semGit } from "./semGit";
import { BotaoIcone, MenuSegmentado } from "./ui";
import { useLeitura } from "./useLeitura";
import { WorktreesView } from "./WorktreesView";
import "./Grafo.css";

type Aba = "branches" | "prs" | "worktrees";

type Props = {
  root: string;
  /** Escolha do repositório, quando a pasta aberta tem mais de um. */
  seletor?: ReactNode;
  /** Falso quando outra aba está na frente: nada é lido. */
  ativo: boolean;
  onStatus: (msg: string) => void;
  version: number;
  /** Tela cheia: a aba esconde as duas barras (controlado pelo App). */
  full: boolean;
  onToggleFull: () => void;
};

const AMBIENTE_KEY = "icarus.ambiente";

/** Aba Grafo: branches de um ambiente, PRs e worktrees. */
export function GrafoView({ root, seletor, ativo, onStatus, version, full, onToggleFull }: Props) {
  const [aba, setAba] = useState<Aba>("branches");
  const [escolhido, setEscolhido] = useState(() => localStorage.getItem(AMBIENTE_KEY) ?? "main");
  // PRs e worktrees começam com todos os ambientes; a escolha delas não muda a das branches.
  const [filtro, setFiltro] = useState("todos");
  const [recarga, setRecarga] = useState(0);
  useEffect(() => setFiltro("todos"), [root]);

  const leitura = useLeitura<Ambiente[]>(`ambientes|${root}`, () => invoke("git_envs"), `${version}|${recarga}`, ativo);
  const ambientes = leitura.dados ?? [];
  // O repositório pode não ter o ambiente lembrado: fica com o último da lista (a principal).
  const ambiente = ambientes.find((a) => a.id === escolhido) ?? ambientes[ambientes.length - 1];
  const filtroValido = ambientes.some((a) => a.id === filtro) ? filtro : "todos";
  const gatilho = version + recarga;

  const menu = ambientes.length > 0 && (
    <MenuAmbientes
      ambientes={ambientes}
      valor={aba === "branches" ? (ambiente?.id ?? "") : filtroValido}
      todos={aba !== "branches"}
      onMudar={(id) => {
        if (aba !== "branches") return setFiltro(id);
        setEscolhido(id);
        localStorage.setItem(AMBIENTE_KEY, id);
      }}
    />
  );

  let corpo;
  if (leitura.erro && semGit(leitura.erro)) {
    corpo = (
      <div className="empty">
        <p>Esta pasta não usa Git, então não há grafo para mostrar.</p>
        <p className="muted">Abra uma pasta com repositório Git para ver branches, PRs e worktrees.</p>
      </div>
    );
  } else if (leitura.erro) {
    corpo = <p className="error">Não consegui ler o repositório: {leitura.erro}</p>;
  } else if (!leitura.dados) {
    corpo = <p className="muted aa-aviso">Lendo o repositório…</p>;
  } else if (aba === "prs") {
    corpo = <PrsView root={root} ativo={ativo} recarga={recarga} ambiente={ambientes.find((a) => a.id === filtroValido) ?? null} />;
  } else if (aba === "worktrees") {
    corpo = (
      <WorktreesView
        root={root}
        menu={menu}
        version={gatilho}
        ativo={ativo}
        onStatus={onStatus}
        ambiente={ambientes.find((a) => a.id === filtroValido) ?? null}
        principal={ambientes[ambientes.length - 1]?.name ?? null}
      />
    );
  } else if (!ambiente) {
    corpo = (
      <div className="empty">
        <p>Não achei as branches dos ambientes.</p>
        <p className="muted">O Icarus procura dev, release (homologação) e main (produção).</p>
      </div>
    );
  } else {
    corpo = <BranchesTree root={root} menu={menu} version={gatilho} ativo={ativo} ambiente={ambiente} onStatus={onStatus} />;
  }

  return (
    <div className="graph-view">
      <div className="graph-head">
        <div className="graph-head-lado">{seletor}</div>
        <div className="graph-head-centro">
          <MenuSegmentado
            rotulo="Visões do grafo"
            itens={[
              { id: "branches", rotulo: "Branches", icone: <Icon name="graph" size={14} /> },
              { id: "prs", rotulo: "PRs", icone: <Icon name="pr" size={14} /> },
              { id: "worktrees", rotulo: "Worktrees", icone: <DesignIcon name="git-branches" size={14} /> },
            ]}
            valor={aba}
            onMudar={setAba}
          />
        </div>
        <div className="graph-head-lado fim">
          <BotaoIcone
            rotulo="Atualizar"
            tamanho="g"
            onClick={() => setRecarga((n) => n + 1)}
            icone={<DesignIcon name="atualizar" size={16} />}
          />
          <BotaoIcone
            rotulo="Tela cheia"
            tamanho="g"
            ativo={full}
            onClick={onToggleFull}
            icone={
              <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                <path d="M4 9V4h5M20 9V4h-5M4 15v5h5M20 15v5h-5" />
              </svg>
            }
          />
        </div>
      </div>
      {aba === "prs" && menu}
      <div className="grafo-corpo">{corpo}</div>
    </div>
  );
}
