// Detalhe de uma worktree. A parte lenta (alterações e commits à frente) é pedida só para a escolhida.
import { invoke } from "@tauri-apps/api/core";
import { Botao, Icone } from "../ui";
import { useLeitura } from "../useLeitura";
import { Painel } from "./Painel";
import type { DetalheDaWorktree, Selecao, Worktree } from "./tipos";

type Props = {
  gatilho: string;
  ativo: boolean;
  worktree: Worktree;
  onEscolher: (s: Selecao) => void;
  abrindo: boolean;
  onAbrirPr: (branch: string) => void;
  onFechar: () => void;
};

export function DetalheWorktree({ gatilho, ativo, worktree: w, onEscolher, abrindo, onAbrirPr, onFechar }: Props) {
  const detalhes = useLeitura<DetalheDaWorktree[]>(`detalhes|${w.path}`, () => invoke("git_worktree_details", { paths: [w.path] }), gatilho, ativo && !w.prunable);
  const d = detalhes.dados?.find((x) => x.path === w.path);
  const terminais = w.terminals.length;

  const mudancas = !d ? "Lendo…" : d.changes === 0 ? "sem alterações" : `${d.changes} ${d.changes === 1 ? "arquivo alterado" : "arquivos alterados"}`;
  const aFrente = !d
    ? "Lendo…"
    : d.ahead === null || !d.base
      ? "sem branch de ambiente para comparar"
      : d.ahead === 0
        ? `nada fora da ${d.base}`
        : `${d.ahead} ${d.ahead === 1 ? "commit" : "commits"} fora da ${d.base}`;

  return (
    <Painel
      titulo="Worktree"
      onFechar={onFechar}
      rodape={
        w.branch && (
          <Botao bloco icone={<Icone nome="abrir-externo" />} desativado={abrindo} onClick={() => onAbrirPr(w.branch!)}>
            {abrindo ? "Procurando o PR…" : "Abrir PR"}
          </Botao>
        )
      }
    >
      <h3 className="git-titulo">{w.name}</h3>
      <dl className="git-dados">
        <dt>Pasta</dt>
        <dd className="git-codigo">{w.path}</dd>
        <dt>Branch</dt>
        <dd>
          {w.branch ? (
            <Botao variante="fantasma" tamanho="p" className="git-link" title={w.branch} onClick={() => onEscolher({ tipo: "branch", nome: w.branch! })}>
              <span className="ui-corte">{w.branch}</span>
            </Botao>
          ) : (
            `sem branch (em ${w.head})`
          )}
        </dd>
        <dt>Estado</dt>
        <dd className={w.prunable || w.locked ? "git-atencao" : undefined}>
          {w.prunable ? "A pasta não existe mais" : w.locked ? "Travada" : w.is_current ? "Em uso no IGNIS" : "Parada"}
          {terminais > 0 && <small>{terminais === 1 ? "1 terminal aberto" : `${terminais} terminais abertos`}</small>}
        </dd>
        {!w.prunable && (
          <>
            <dt>Mudanças</dt>
            <dd>{mudancas}</dd>
            <dt>Commits</dt>
            <dd>{aFrente}</dd>
          </>
        )}
      </dl>
    </Painel>
  );
}
