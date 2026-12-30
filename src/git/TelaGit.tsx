// A tela de Git, única: barra, lista, grafo e Detalhe. Aqui fica o que está escolhido e o que as partes dividem.
import { useEffect, useLayoutEffect, useMemo, useRef, useState, type CSSProperties, type KeyboardEvent, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { abrirPrDaBranch } from "./abrirPr";
import { semGit } from "../semGit";
import { Botao, Divisoria, useConfirmacao, type OpcaoDoMenu } from "../ui";
import { BotaoRelatar } from "../RelatarErro";
import { BarraDoGit } from "./BarraDoGit";
import { DetalheAlteracoes, type Commit as CommitEscrito } from "./DetalheAlteracoes";
import { DetalheBranch } from "./DetalheBranch";
import { DetalheCommit } from "./DetalheCommit";
import { DetalhePr } from "./DetalhePr";
import { DetalheWorktree } from "./DetalheWorktree";
import { Grafo } from "./Grafo";
import { SEM_COMMIT, achar, comAlteracoes, desenhar, filtrarBranches, pontaDe, type Commit, type Etiqueta } from "./historico";
import { LIMITES, largurasDaTela } from "./larguras";
import { LISTA, useLarguras } from "../larguras";
import { ListaDoGit } from "./ListaDoGit";
import type { Selecao } from "./tipos";
import { useDadosDoGit } from "./useDadosDoGit";
import "./TelaGit.css";

type Props = {
  root: string;
  /** Escolha do repositório, quando a pasta aberta tem mais de um. */
  seletor?: ReactNode;
  /** Falso quando outra tela está na frente: nada é lido. */
  ativo: boolean;
  version: number;
  onStatus: (msg: string) => void;
  /** Depois de um commit ou envio: as outras telas releem o Git. */
  onMudou: () => void;
  /** Tela cheia: esconde as duas barras (controlado pelo App). */
  full?: boolean;
  /** Ausente na janela só dela, que não tem barras para esconder. */
  onToggleFull?: () => void;
  onNovaJanela?: () => void;
};

const AMBIENTE_KEY = "ignis.git.ambiente";

/** Outro repositório começa do zero: seleção, busca e o que estava digitado. */
export function TelaGit(props: Props) {
  return <Tela key={props.root} {...props} />;
}

function Tela({ root, seletor, ativo, version, onStatus, onMudou, full = false, onToggleFull, onNovaJanela }: Props) {
  const dados = useDadosDoGit(root, version, ativo);
  const { situacao, ambientes, branches, prs } = dados;
  const caixa = useRef<HTMLDivElement>(null);
  const [largura, setLargura] = useState(1024);
  const [selecao, setSelecao] = useState<Selecao>({ tipo: "alteracoes" });
  /** Falso até a pessoa escolher algo: a linha "sem commit" não nasce marcada. */
  const [escolheu, setEscolheu] = useState(false);
  const [listaEscolhida, setLista] = useState<boolean>();
  const [detalheEscolhido, setDetalhe] = useState<boolean>();
  const [revelar, setRevelar] = useState(0);
  const [busca, setBusca] = useState("");
  const [ambienteEscolhido, setAmbiente] = useState(() => localStorage.getItem(AMBIENTE_KEY) ?? "todos");
  const [escrito, setEscrito] = useState<CommitEscrito>({ mensagem: "", fora: new Set() });
  const [ocupado, setOcupado] = useState<"commit" | "envio" | null>(null);
  const [erroDoCommit, setErroDoCommit] = useState<string | null>(null);
  const [abrindo, setAbrindo] = useState<string | null>(null);
  const { confirmar, dialogo } = useConfirmacao();

  const semRepositorio = !!dados.erro;
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => el.clientWidth && setLargura(el.clientWidth);
    medir();
    const o = new ResizeObserver(medir);
    o.observe(el);
    return () => o.disconnect();
  }, [semRepositorio]);
  // A largura da lista e a do Detalhe são da pessoa, e ficam lembradas.
  const daLista = useLarguras("git-lista", [LISTA], ...LIMITES.lista);
  const doDetalhe = useLarguras("git-detalhe", [LISTA], ...LIMITES.detalhe);
  const l = largurasDaTela(largura, detalheEscolhido, { lista: daLista.larguras[LISTA], detalhe: doDetalhe.larguras[LISTA] });
  const medidas = {
    ...(l.larguraDaLista && { "--git-lista": `${l.larguraDaLista}px` }),
    ...(doDetalhe.larguras[LISTA] && { "--git-detalhe": `${l.larguraDoDetalhe}px` }),
  } as CSSProperties;
  const lista = listaEscolhida ?? !l.listaPorCima;

  const gatilho = `${version}|${dados.recarga}`;
  const ambiente = ambientes.find((a) => a.id === ambienteEscolhido) ?? null;
  const principalNome = ambientes.find((a) => a.id === "main")?.name;

  const commits = useMemo(() => {
    const todos = dados.commits;
    const filtrados = ambiente ? filtrarBranches(todos, [ambiente.name, principalNome ?? "main"]) : todos;
    return comAlteracoes(filtrados, situacao?.files.length ?? 0);
  }, [dados.commits, ambiente, principalNome, situacao?.files.length]);
  const principal = pontaDe(commits, principalNome ?? "main") ?? pontaDe(commits, "master");
  const numeros = useMemo(() => Object.fromEntries(prs.filter((p) => p.headRefName).map((p) => [p.headRefName, p.number]).reverse()), [prs]);
  const achados = useMemo(() => (busca.trim() ? achar(commits, busca, numeros) : null), [commits, busca, numeros]);

  // As cores da lista são as das trilhas do grafo.
  const cores = useMemo(() => {
    const d = desenhar(commits, principal);
    return { d, commits };
  }, [commits, principal]);
  const corDe = (nome: string) => {
    const ponta = pontaDe(cores.commits, nome);
    const linha = ponta === undefined ? undefined : cores.d.indice.get(ponta);
    return linha === undefined ? "var(--text-muted)" : `var(--lane-${cores.d.nos[linha].cor % 6})`;
  };

  const termo = busca.trim().toLowerCase();
  const acha = (texto: string) => !termo || texto.toLowerCase().includes(termo);
  const branchesVisiveis = branches.filter(
    (b) => (!ambiente || b.ambiente === ambiente.id || b.nome === principalNome) && acha(`${b.nome} ${b.autor} ${b.assunto} ${b.pr ? `#${b.pr}` : ""}`),
  );
  const prsVisiveis = prs.filter((p) => (!ambiente || p.baseRefName === ambiente.name) && acha(`#${p.number} ${p.title} ${p.headRefName}`));
  // A primeira worktree é a pasta do próprio repositório: fica em qualquer ambiente.
  const worktreesVisiveis = dados.worktrees.filter((w, i) => (!ambiente || i === 0 || w.env === ambiente.id) && acha(`${w.name} ${w.branch ?? ""}`));

  const shaDaSelecao = () => {
    if (!escolheu) return null;
    if (selecao.tipo === "alteracoes") return SEM_COMMIT;
    if (selecao.tipo === "commit") return selecao.sha;
    const nome =
      selecao.tipo === "branch"
        ? selecao.nome
        : selecao.tipo === "pr"
          ? prs.find((p) => p.number === selecao.numero)?.headRefName
          : dados.worktrees.find((w) => w.path === selecao.caminho)?.branch;
    return (nome && pontaDe(commits, nome)) || null;
  };

  /** Escolha feita na lista ou no Detalhe leva o grafo até ela; a do próprio grafo não mexe na rolagem. */
  const escolher = (s: Selecao, rolar = true) => {
    setSelecao(s);
    setEscolheu(true);
    setDetalhe(true);
    if (l.listaPorCima) setLista(false);
    if (rolar) setRevelar((n) => n + 1);
  };
  const doGrafo = (sha: string) => escolher(sha === SEM_COMMIT ? { tipo: "alteracoes" } : { tipo: "commit", sha }, false);
  const abrirEtiqueta = (e: Etiqueta, sha: string) => escolher(e.tipo === "tag" ? { tipo: "commit", sha } : { tipo: "branch", nome: e.nome }, false);

  const copiar = (sha: string) =>
    navigator.clipboard.writeText(sha).then(
      () => onStatus("SHA copiado."),
      () => onStatus("Não deu para copiar."),
    );
  const abrirPr = async (branch: string) => {
    setAbrindo(branch);
    await abrirPrDaBranch(root, branch, onStatus);
    setAbrindo(null);
  };

  const opcoes = (commit: Commit, etiqueta?: Etiqueta): OpcaoDoMenu[] => {
    if (commit.sha === SEM_COMMIT) return [{ texto: "Ver alterações", onEscolher: () => escolher({ tipo: "alteracoes" }, false) }];
    const b = etiqueta?.tipo === "branch" ? etiqueta : commit.etiquetas.find((e) => e.tipo === "branch" && e.nome !== "HEAD");
    return [
      ...(b ? [{ texto: `Ver branch ${b.nome}`, onEscolher: () => escolher({ tipo: "branch", nome: b.nome }, false) }] : []),
      ...(b?.remota ? [{ texto: `Abrir PR de ${b.nome}`, onEscolher: () => void abrirPr(b.nome) }] : []),
      { texto: "Copiar SHA", onEscolher: () => void copiar(commit.sha) },
    ];
  };

  const ir = (passo: number) => {
    if (!achados?.length) return;
    const atual = shaDaSelecao();
    const linha = commits.findIndex((c) => c.sha === atual);
    const alvo =
      passo > 0 ? (achados.find((i) => i > linha) ?? achados[0]) : ([...achados].reverse().find((i) => i < linha) ?? achados[achados.length - 1]);
    const sha = commits[alvo].sha;
    escolher(sha === SEM_COMMIT ? { tipo: "alteracoes" } : { tipo: "commit", sha });
  };

  const executar = async (tipo: "commit" | "envio", tarefa: () => Promise<void>) => {
    setOcupado(tipo);
    setErroDoCommit(null);
    try {
      await tarefa();
    } catch (e) {
      if (tipo === "commit") setErroDoCommit(String(e));
      else onStatus(String(e));
    } finally {
      setOcupado(null);
      onMudou();
    }
  };
  const nomeDoRepositorio = root.split(/[\\/]/).pop();

  const fazerCommit = async () => {
    if (!situacao) return;
    const escolhidos = situacao.files.filter((f) => !escrito.fora.has(f.path));
    const sim = await confirmar({
      titulo: `Fazer commit em ${nomeDoRepositorio}?`,
      texto: `Na branch ${situacao.branch}.`,
      detalhes: [...escolhidos.slice(0, 12).map((f) => f.path), ...(escolhidos.length > 12 ? [`e mais ${escolhidos.length - 12}`] : [])],
      rotuloConfirmar: "Fazer commit",
    });
    if (!sim) return;
    await executar("commit", async () => {
      const feito = await invoke<string>("git_commit", {
        repo: root,
        branch: situacao.atual,
        message: escrito.mensagem,
        paths: escolhidos.flatMap((f) => f.caminhos),
        all: escolhidos.length === situacao.files.length,
      });
      setEscrito({ mensagem: "", fora: new Set() });
      onStatus(`Commit feito: ${feito}`);
    });
  };

  const enviar = async () => {
    if (!situacao) return;
    const n = situacao.ahead;
    const sim = await confirmar({
      titulo: n ? `Enviar ${n} ${n === 1 ? "commit" : "commits"}?` : `Enviar a branch ${situacao.branch}?`,
      texto: `Vai de ${situacao.branch} para ${situacao.upstream ?? "origin"}.`,
      rotuloConfirmar: "Enviar",
    });
    if (!sim) return;
    await executar("envio", async () => {
      await invoke("git_push", { repo: root, branch: situacao.atual });
      onStatus("Enviado.");
    });
  };

  // Esc fecha primeiro o que está por cima, sem sair da tela cheia.
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "Escape" || e.defaultPrevented) return;
    if (lista && l.listaPorCima) setLista(false);
    else if (l.detalhe && l.detalhePorCima) setDetalhe(false);
    else return;
    e.preventDefault();
    e.stopPropagation();
  };

  // Um erro novo da leitura vai para a barra de baixo uma vez, sem o texto cru quando é só falta de Git.
  useEffect(() => {
    if (dados.erro) onStatus(semGit(dados.erro) ? "Nenhum repositório Git nesta pasta." : dados.erro);
    // onStatus muda a cada desenho; só um erro novo interessa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dados.erro]);

  if (dados.erro) {
    return (
      <div className="git-tela">
        <div className="git-vazio">
          {seletor}
          {semGit(dados.erro) ? (
            <>
              <p>Esta pasta não usa Git, então não há grafo para mostrar.</p>
              <p className="muted">Abra uma pasta com repositório Git para ver branches, PRs e worktrees.</p>
            </>
          ) : (
            <>
              <p className="error">Não consegui ler o repositório: {dados.erro}</p>
              <BotaoRelatar erro={`Não consegui ler o repositório: ${dados.erro}`} />
            </>
          )}
          <Botao onClick={dados.atualizar}>Tentar de novo</Botao>
        </div>
      </div>
    );
  }

  const fechar = () => setDetalhe(false);
  const detalhe = () => {
    if (selecao.tipo === "commit") {
      const c = dados.commits.find((x) => x.sha === selecao.sha);
      if (c) return <DetalheCommit commit={c} onEscolher={escolher} onCopiar={(s) => void copiar(s)} onFechar={fechar} />;
    }
    if (selecao.tipo === "branch") {
      const b = branches.find((x) => x.nome === selecao.nome);
      if (b)
        return (
          <DetalheBranch
            key={b.nome}
            root={root}
            gatilho={gatilho}
            ativo={ativo}
            branch={b}
            pr={prs.find((p) => p.headRefName === b.nome)}
            onEscolher={escolher}
            abrindo={abrindo === b.nome}
            onAbrirPr={abrirPr}
            onFechar={fechar}
          />
        );
    }
    if (selecao.tipo === "pr") {
      const pr = prs.find((p) => p.number === selecao.numero);
      if (pr) return <DetalhePr key={pr.number} pr={pr} onEscolher={escolher} onFechar={fechar} />;
    }
    if (selecao.tipo === "worktree") {
      const w = dados.worktrees.find((x) => x.path === selecao.caminho);
      if (w)
        return (
          <DetalheWorktree
            key={w.path}
            gatilho={gatilho}
            ativo={ativo}
            worktree={w}
            onEscolher={escolher}
            abrindo={abrindo === w.branch}
            onAbrirPr={abrirPr}
            onFechar={fechar}
          />
        );
    }
    // O que estava escolhido sumiu (branch apagada, outro filtro): volta às alterações.
    return (
      <DetalheAlteracoes
        situacao={situacao}
        commit={escrito}
        onMudar={setEscrito}
        ocupado={!!ocupado}
        erro={erroDoCommit}
        onCommit={() => void fazerCommit()}
        onFechar={fechar}
      />
    );
  };

  return (
    <div className={`git-tela${l.listaPorCima ? " lista-por-cima" : ""}${l.detalhePorCima ? " detalhe-por-cima" : ""}`} ref={caixa} style={medidas} onKeyDown={teclas}>
      <section className="git-centro" aria-label="Git">
        <BarraDoGit
          seletor={seletor}
          lista={lista}
          onLista={() => setLista(!lista)}
          branch={situacao?.branch ?? "…"}
          onBranch={() => situacao?.atual && escolher({ tipo: "branch", nome: situacao.atual })}
          ambientes={ambientes}
          ambiente={ambiente}
          onAmbiente={(id) => {
            setAmbiente(id);
            localStorage.setItem(AMBIENTE_KEY, id);
          }}
          soValorDoAmbiente={l.soValorDoAmbiente}
          soIcones={l.soIcones}
          emDuas={l.barraEmDuas}
          onAtualizar={dados.atualizar}
          enviar={situacao?.enviar ? situacao.ahead : null}
          enviando={ocupado === "envio"}
          onEnviar={() => void enviar()}
          busca={busca}
          onBusca={setBusca}
          onIr={ir}
          achados={achados && achados.length}
          total={commits.length}
          full={full}
          onToggleFull={onToggleFull}
          onNovaJanela={onNovaJanela}
        />
        <div className="git-corpo">
          {lista && (
            <ListaDoGit
              dados={dados}
              branches={branchesVisiveis}
              prs={prsVisiveis}
              worktrees={worktreesVisiveis}
              selecao={selecao}
              onEscolher={escolher}
              buscando={!!termo}
              corDe={corDe}
            />
          )}
          {lista && !l.listaPorCima && (
            <Divisoria
              rotulo="Largura da lista do Git"
              largura={l.larguraDaLista}
              min={LIMITES.lista[0]}
              max={LIMITES.lista[1]}
              onMudar={(px) => daLista.ajustar(LISTA, px)}
              onSoltar={(px) => daLista.guardar(LISTA, px)}
              onAuto={() => daLista.automatico(LISTA)}
            />
          )}
          {dados.carregando ? (
            <p className="ui-nota git-lendo">Lendo o repositório…</p>
          ) : (
            <Grafo
              commits={commits}
              principal={principal}
              escolhido={shaDaSelecao()}
              onEscolher={doGrafo}
              onAbrirEtiqueta={abrirEtiqueta}
              opcoes={opcoes}
              achados={achados}
              revelar={revelar}
              rodape={
                dados.temMais && (
                  <Botao onClick={dados.mais} desativado={dados.lendo}>
                    {dados.lendo ? "Carregando…" : "Carregar mais"}
                  </Botao>
                )
              }
            />
          )}
        </div>
      </section>
      {l.detalhe && !l.detalhePorCima && (
        <Divisoria
          mede="seguinte"
          rotulo="Largura do Detalhe"
          largura={doDetalhe.larguras[LISTA] && l.larguraDoDetalhe}
          min={LIMITES.detalhe[0]}
          max={LIMITES.detalhe[1]}
          onMudar={(px) => doDetalhe.ajustar(LISTA, px)}
          onSoltar={(px) => doDetalhe.guardar(LISTA, px)}
          onAuto={() => doDetalhe.automatico(LISTA)}
        />
      )}
      {l.detalhe && detalhe()}
      {dialogo}
    </div>
  );
}
