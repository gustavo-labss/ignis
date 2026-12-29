// Detalhe de um commit do grafo.
import { Botao, Icone } from "../ui";
import { tempoRelativo } from "../gitGrafo";
import type { Commit } from "./historico";
import { Painel } from "./Painel";
import type { Selecao } from "./tipos";

export function DetalheCommit({ commit, onEscolher, onCopiar, onFechar }: { commit: Commit; onEscolher: (s: Selecao) => void; onCopiar: (sha: string) => void; onFechar: () => void }) {
  const branches = commit.etiquetas.filter((e) => e.tipo === "branch" && e.nome !== "HEAD");
  const tags = commit.etiquetas.filter((e) => e.tipo === "tag");
  return (
    <Painel
      titulo="Commit"
      onFechar={onFechar}
      rodape={
        <Botao bloco icone={<Icone nome="duplicar" />} onClick={() => onCopiar(commit.sha)}>
          Copiar SHA
        </Botao>
      }
    >
      <h3 className="git-titulo">{commit.assunto}</h3>
      <dl className="git-dados">
        <dt>Autor</dt>
        <dd>{commit.autor}</dd>
        <dt>Data</dt>
        <dd>{tempoRelativo(commit.data)}</dd>
        <dt>SHA</dt>
        <dd className="git-codigo">{commit.sha.slice(0, 7)}</dd>
        <dt>{commit.pais.length > 1 ? "Pais" : "Pai"}</dt>
        <dd>
          {commit.pais.length
            ? commit.pais.map((p) => (
                <Botao key={p} variante="fantasma" tamanho="p" className="git-link git-codigo" onClick={() => onEscolher({ tipo: "commit", sha: p })}>
                  {p.slice(0, 7)}
                </Botao>
              ))
            : "nenhum"}
        </dd>
        {branches.length > 0 && (
          <>
            <dt>Branches</dt>
            <dd>
              {branches.map((b) => (
                <Botao key={b.nome} variante="fantasma" tamanho="p" className="git-link" title={b.nome} onClick={() => onEscolher({ tipo: "branch", nome: b.nome })}>
                  <span className="ui-corte">{b.nome}</span>
                </Botao>
              ))}
            </dd>
          </>
        )}
        {tags.length > 0 && (
          <>
            <dt>Tags</dt>
            <dd>{tags.map((t) => t.nome).join(", ")}</dd>
          </>
        )}
      </dl>
    </Painel>
  );
}
