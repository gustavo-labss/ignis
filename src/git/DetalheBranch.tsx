// Detalhe de uma branch: situação, PR, último commit e o que ela muda em relação à principal.
import { invoke } from "@tauri-apps/api/core";
import { Botao, Icone } from "../ui";
import { tempoRelativo } from "../gitGrafo";
import { useLeitura } from "../useLeitura";
import { ArquivosAlterados } from "./ArquivosAlterados";
import { situacaoEmTexto, type BranchDaLista } from "./lista";
import { Painel } from "./Painel";
import type { ArquivoDaBranch, Pr, Selecao } from "./tipos";

type Props = {
  root: string;
  gatilho: string;
  ativo: boolean;
  branch: BranchDaLista;
  pr: Pr | undefined;
  onEscolher: (s: Selecao) => void;
  abrindo: boolean;
  onAbrirPr: (branch: string) => void;
  onFechar: () => void;
};

export function DetalheBranch({ root, gatilho, ativo, branch: b, pr, onEscolher, abrindo, onAbrirPr, onFechar }: Props) {
  // A comparação é só das cópias locais, e a principal não se compara com ela mesma.
  const compara = b.local && b.ambiente !== "main";
  const diffs = useLeitura<ArquivoDaBranch[]>(`diffs|${root}`, () => invoke("git_branch_diffs"), gatilho, ativo && compara);
  const arquivos = diffs.dados?.filter((f) => f.branch === b.nome);
  const numero = pr?.number ?? b.pr;
  const onde = b.local && b.remota ? "aqui e no servidor" : b.local ? "só neste computador" : b.remota ? "só no servidor" : "";

  return (
    <Painel
      titulo="Branch"
      onFechar={onFechar}
      rodape={
        b.remota && (
          <Botao bloco icone={<Icone nome="abrir-externo" />} desativado={abrindo} onClick={() => onAbrirPr(b.nome)}>
            {abrindo ? "Procurando o PR…" : numero ? `Abrir PR ${numero}` : "Abrir PR"}
          </Botao>
        )
      }
    >
      <h3 className="git-titulo">{b.nome}</h3>
      <dl className="git-dados">
        <dt>Situação</dt>
        <dd className={b.situacao === "juntada" ? "git-ok" : undefined}>{situacaoEmTexto(b)}</dd>
        {onde && (
          <>
            <dt>Onde está</dt>
            <dd>{onde}</dd>
          </>
        )}
        {pr && (
          <>
            <dt>PR</dt>
            <dd>
              <Botao variante="fantasma" tamanho="p" className="git-link" onClick={() => onEscolher({ tipo: "pr", numero: pr.number })}>
                #{pr.number}
              </Botao>
            </dd>
          </>
        )}
        {b.assunto && (
          <>
            <dt>Último</dt>
            <dd>
              {b.assunto}
              <small>
                {b.autor} · {tempoRelativo(b.data)}
              </small>
            </dd>
          </>
        )}
      </dl>
      {compara && (
        <>
          <h3 className="git-subtitulo">Arquivos contra a principal</h3>
          {diffs.erro ? (
            <p className="ui-nota">
              {diffs.erro.includes("principal") ? "A comparação precisa de uma branch main, master ou develop." : "Não consegui comparar as branches."}
            </p>
          ) : !arquivos ? (
            <p className="ui-nota">Comparando…</p>
          ) : arquivos.length === 0 ? (
            <p className="ui-nota">Nenhuma diferença encontrada. A comparação cobre as 20 branches mais recentes ainda não juntadas.</p>
          ) : (
            <ArquivosAlterados arquivos={arquivos} />
          )}
        </>
      )}
    </Painel>
  );
}
