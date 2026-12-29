// A lista ao lado do grafo: alterações, branches, pull requests e worktrees.
import { useState, type ReactNode } from "react";
import { Botao, BotaoIcone, Icone, ItemLista, Lista, useMais } from "../ui";
import type { BranchDaLista } from "./lista";
import { NovaWorktree } from "./NovaWorktree";
import { PR_ESTADO, estadoDoPr, type Selecao } from "./tipos";
import type { DadosDoGit } from "./useDadosDoGit";

type Props = {
  dados: DadosDoGit;
  /** Já filtradas pela busca e pelo ambiente. */
  branches: BranchDaLista[];
  prs: DadosDoGit["prs"];
  worktrees: DadosDoGit["worktrees"];
  selecao: Selecao;
  onEscolher: (s: Selecao) => void;
  buscando: boolean;
  /** Cor da trilha de cada branch no grafo. */
  corDe: (branch: string) => string;
};

export function ListaDoGit({ dados, branches, prs, worktrees, selecao, onEscolher, buscando, corDe }: Props) {
  const [fechadas, setFechadas] = useState<Record<string, boolean>>({});
  const [nova, setNova] = useState(false);
  const [vistas, maisBranches] = useMais(branches, 40);
  const arquivos = dados.situacao?.files.length ?? 0;
  const azure = dados.prs.some((p) => p.url.includes("/_git/"));

  const secao = (id: string, titulo: string, quantos: number, corpo: ReactNode, acao?: ReactNode) => {
    // Na busca tudo abre, e o que não achou nada some.
    if (buscando && !quantos) return null;
    const aberta = buscando || !fechadas[id];
    return (
      <section className="git-secao">
        <div className="git-secao-topo">
          <Botao
            variante="fantasma"
            className="git-secao-titulo"
            aria-expanded={aberta}
            icone={<Icone nome={aberta ? "seta-baixo" : "seta-direita"} />}
            onClick={() => setFechadas((f) => ({ ...f, [id]: aberta }))}
          >
            {titulo} <small>{quantos}</small>
          </Botao>
          {acao}
        </div>
        {aberta && corpo}
      </section>
    );
  };

  const fimDaBranch = (b: BranchDaLista) => {
    if (b.atual) return <span className="git-destaque">atual</span>;
    if (b.situacao === "aberta") return <span>{b.aFrente} à frente</span>;
    if (b.situacao === "juntada" || b.situacao === "igual")
      return <Icone nome="aplicar" className="git-ok" rotulo={b.situacao === "juntada" ? `Já está na ${b.base}` : "Sem commits próprios"} />;
    return null;
  };

  return (
    <nav className="git-lista" aria-label="Itens do Git">
      <Lista>
        <ItemLista
          titulo="Alterações"
          inicio={<Icone nome="lapis" />}
          fim={<span className={arquivos ? "git-contador" : undefined}>{arquivos}</span>}
          selecionado={selecao.tipo === "alteracoes"}
          onClick={() => onEscolher({ tipo: "alteracoes" })}
        />
      </Lista>

      {secao(
        "branches",
        "Branches",
        branches.length,
        <>
          <Lista>
            {vistas.map((b) => (
              <ItemLista
                key={b.nome}
                titulo={b.nome}
                inicio={<span className="git-bolinha" style={{ background: corDe(b.nome) }} aria-hidden="true" />}
                fim={fimDaBranch(b)}
                selecionado={selecao.tipo === "branch" && selecao.nome === b.nome}
                onClick={() => onEscolher({ tipo: "branch", nome: b.nome })}
              />
            ))}
          </Lista>
          {maisBranches}
        </>,
      )}

      {secao(
        "prs",
        "Pull requests",
        prs.length,
        <>
          {azure && <p className="ui-nota git-nota">Azure: só PRs concluídos</p>}
          {dados.erroDosPrs ? (
            <p className="ui-nota git-nota" title={dados.erroDosPrs}>
              {/program not found|cannot find|No such file/i.test(dados.erroDosPrs) ? "Para ver os PRs do GitHub, instale o GitHub CLI (gh)." : "Não consegui ler os PRs."}
            </p>
          ) : !dados.lidosPrs ? (
            <p className="ui-nota git-nota">Lendo os PRs…</p>
          ) : (
            !prs.length && <p className="ui-nota git-nota">Nenhum PR.</p>
          )}
          <Lista>
            {prs.map((p) => {
              const estado = estadoDoPr(p);
              return (
                <ItemLista
                  key={p.number}
                  titulo={`#${p.number} ${p.title}`}
                  inicio={<Icone nome={PR_ESTADO[estado].icone} className={`git-pr ${estado}`} rotulo={PR_ESTADO[estado].texto} />}
                  fim={estado === "aberto" || estado === "rascunho" ? <span className={`git-pr ${estado}`}>{PR_ESTADO[estado].texto.toLowerCase()}</span> : null}
                  selecionado={selecao.tipo === "pr" && selecao.numero === p.number}
                  onClick={() => onEscolher({ tipo: "pr", numero: p.number })}
                />
              );
            })}
          </Lista>
          {dados.temMaisPrs && !buscando && (
            <Botao variante="fantasma" tamanho="p" bloco onClick={dados.maisPrs}>
              {dados.lendoPrs ? "Carregando…" : "Mostrar mais PRs"}
            </Botao>
          )}
        </>,
      )}

      {secao(
        "worktrees",
        "Worktrees",
        worktrees.length,
        <>
          {dados.erroDasWorktrees && <p className="ui-nota ui-nota-erro git-nota">Não consegui ler as worktrees: {dados.erroDasWorktrees}</p>}
          <Lista>
            {worktrees.map((w) => (
              <ItemLista
                key={w.path}
                titulo={w.name}
                textoCompleto={w.path}
                inicio={<Icone nome="pasta" />}
                fim={
                  w.prunable ? "sumida" : w.locked ? "travada" : w.terminals.length ? `${w.terminals.length} ${w.terminals.length === 1 ? "terminal" : "terminais"}` : w.is_current ? "em uso" : null
                }
                selecionado={selecao.tipo === "worktree" && selecao.caminho === w.path}
                onClick={() => onEscolher({ tipo: "worktree", caminho: w.path })}
              />
            ))}
          </Lista>
        </>,
        <BotaoIcone rotulo="Nova worktree" tamanho="p" icone={<Icone nome="mais" />} onClick={() => setNova(true)} />,
      )}
      {nova && <NovaWorktree onFechar={() => setNova(false)} onCriada={() => void dados.relerWorktrees()} />}
    </nav>
  );
}
