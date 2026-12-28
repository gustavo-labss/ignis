import { semGit } from "./semGit";
import { useLeitura } from "./useLeitura";
import { useEffect, useMemo, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { buildLayout, corDaBranch, parseGraph } from "./gitGrafo";
import { ArvoreGit } from "./ArvoreGit";
import { DesignIcon } from "./DesignIcon";
import { Botao, Campo, Cartao, Dica, ItemLista, Lista, MenuSegmentado, TextoCortavel, type ItemMenu, useMais } from "./ui";
import "./GitPainel.css";

/** Painel Git da coluna direita: Status, Branches, Histórico e Diff. Dados reais; nenhum texto cru na tela. */

type GitTab = "status" | "branches" | "log" | "diff";

const GIT_TABS: ItemMenu<GitTab>[] = [
  { id: "status", rotulo: "Status", icone: <DesignIcon name="ok" size={14} /> },
  { id: "branches", rotulo: "Branches", icone: <DesignIcon name="git-branches" size={14} /> },
  { id: "log", rotulo: "Histórico", icone: <DesignIcon name="commit" size={14} /> },
  { id: "diff", rotulo: "Diff", icone: <DesignIcon name="git-modificado" size={14} /> },
];

/** Uma branch local ou remota, como devolvida por git_branch_info. */
type BranchInfo = {
  name: string;
  remote: boolean;
  current: boolean;
  tip: string;
  ahead: number | null;
  behind: number | null;
};

/** Linhas de um arquivo numa branch, contra a main (git_branch_diffs). */
type BranchDiffFile = { branch: string; path: string; added: number; removed: number };

/** Caminhos de uma linha do status: um, ou dois quando foi renomeado. O git põe aspas se houver espaço. */
const caminhos = (texto: string) =>
  texto.split(" -> ").map((c) => (/^".*"$/.test(c) ? c.slice(1, -1).replace(/\\(["\\])/g, "$1") : c));

/** Lê a saída de `git status --short --branch` em frases e lista de arquivos. */
export function parseGitStatus(text: string) {
  const lines = text.split("\n");
  const header = lines[0]?.startsWith("## ") ? lines[0].slice(3) : "";
  const body = header ? lines.slice(1) : lines;

  const bracket = header.indexOf(" [");
  const track = bracket >= 0 ? header.slice(bracket + 2, -1) : "";
  const names = bracket >= 0 ? header.slice(0, bracket) : header;
  const dots = names.indexOf("...");
  let branch = dots >= 0 ? names.slice(0, dots) : names;
  const upstream = dots >= 0 ? names.slice(dots + 3) : null;
  if (branch.startsWith("No commits yet on ")) branch = branch.slice("No commits yet on ".length);

  const ahead = Number(track.match(/ahead (\d+)/)?.[1] ?? 0);
  const behind = Number(track.match(/behind (\d+)/)?.[1] ?? 0);
  const plural = (n: number, one: string, many: string) => (n === 1 ? one : many);
  let sync: string;
  if (branch.startsWith("HEAD")) sync = "sem branch (HEAD solto)";
  else if (!upstream) sync = "branch ainda não enviada ao servidor";
  else if (track.includes("gone")) sync = `a branch remota ${upstream} foi apagada`;
  else if (ahead && behind) sync = `${ahead} ${plural(ahead, "commit", "commits")} à frente e ${behind} atrás de ${upstream}`;
  else if (ahead) sync = `${ahead} ${plural(ahead, "commit", "commits")} à frente de ${upstream}`;
  else if (behind) sync = `${behind} ${plural(behind, "commit", "commits")} atrás de ${upstream}`;
  else sync = `em dia com ${upstream}`;

  const files = body
    .filter((l) => l.trim().length > 0)
    .map((l) => ({ code: l.slice(0, 2), path: caminhos(l.slice(3)).slice(-1)[0], caminhos: caminhos(l.slice(3)), staged: l[0] !== " " && l[0] !== "?" }));

  // Há o que enviar: commits à frente ou uma branch que ainda não existe no servidor.
  const enviar = !branch.startsWith("HEAD") && !!branch && !header.startsWith("No commits") && (ahead > 0 || !upstream || track.includes("gone"));

  return { branch: branch || "(sem branch)", sync, upstream, ahead, enviar, files };
}

type FileKind = "modificado" | "novo" | "apagado";

/** Agrupa o arquivo em Modificados, Novos ou Removidos (conflito e renomeado ficam em Modificados). */
function kindOf(code: string): FileKind {
  if (code === "??" || code.includes("A")) return "novo";
  if (code.includes("D")) return "apagado";
  return "modificado";
}

/** Letra do selo: M, A ou D. Só A e D ganham cor de sinal; M segue o texto claro. */
function seloDe(kind: FileKind): "M" | "A" | "D" {
  if (kind === "novo") return "A";
  if (kind === "apagado") return "D";
  return "M";
}

const nomeDoArquivo = (p: string) => p.split("/").pop() ?? p;
const pastaDoArquivo = (p: string) => {
  const i = p.lastIndexOf("/");
  return i >= 0 ? p.slice(0, i) : "raiz do projeto";
};

const GIT_CMD: Record<GitTab, string> = {
  status: "git_status",
  branches: "git_branch_info",
  log: "git_graph",
  diff: "git_branch_diffs",
};

/** Commits do Histórico carregados por vez. */
const HISTORICO_PASSO = 40;

export function GitPainel({
  root,
  version,
  ativo,
  onStatus,
  onMudou,
}: {
  root: string;
  version: number;
  /** Falso quando o painel está escondido: nada é lido. */
  ativo: boolean;
  /** Depois de um commit ou envio: as outras telas releem o Git. */
  onMudou: () => void;
  onStatus: (msg: string) => void;
}) {
  const [tab, setTab] = useState<GitTab>("status");
  const [quantos, setQuantos] = useState(HISTORICO_PASSO);
  useEffect(() => setQuantos(HISTORICO_PASSO), [root]);
  const { dados, erro, lendo } = useLeitura<unknown>(
    `painel|${root}|${tab}`,
    () => invoke(GIT_CMD[tab], tab === "log" ? { limit: quantos } : undefined),
    `${version}|${tab === "log" ? quantos : ""}`,
    ativo,
  );
  useEffect(() => {
    if (erro) onStatus(erro);
    // onStatus muda a cada render da coluna; só um erro novo interessa.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [erro]);

  let corpo;
  if (erro) {
    corpo = tab === "diff" && erro.includes("principal") ? (
      <Aviso texto="A comparação precisa de uma branch main, master ou develop." />
    ) : (
      <Aviso texto={semGit(erro) ? "Nenhum repositório Git nesta pasta." : "Não foi possível ler o Git desta pasta."} />
    );
  } else if (dados === undefined) {
    corpo = <p className="ui-nota">Lendo o Git…</p>;
  } else if (tab === "status") {
    corpo = <StatusView key={root} repo={root} texto={String(dados)} onStatus={onStatus} onMudou={onMudou} />;
  } else if (tab === "branches") {
    corpo = <BranchesView key={root} lista={dados as BranchInfo[]} />;
  } else if (tab === "log") {
    corpo = <HistoryView texto={String(dados)} pedidos={quantos} lendo={lendo} onMais={() => setQuantos((n) => n + HISTORICO_PASSO)} />;
  } else {
    corpo = <DiffView key={root} lista={dados as BranchDiffFile[]} />;
  }

  return (
    <div className="gp">
      <MenuSegmentado rotulo="Visões do Git" itens={GIT_TABS} valor={tab} onMudar={setTab} esticar />
      {corpo}
    </div>
  );
}

function Aviso({ texto }: { texto: string }) {
  return (
    <Cartao variante="afundado">
      <p className="ui-nota">{texto}</p>
    </Cartao>
  );
}

/** Barra afundada com um ou mais trechos coloridos, proporcionais à escala. */
function Barra({ partes, escala }: { partes: { valor: number; cor: string }[]; escala: number }) {
  return (
    <div className="gp-barra" aria-hidden="true">
      {partes.map((p, i) =>
        p.valor > 0 ? <span key={i} style={{ width: `${Math.min(100, (p.valor / Math.max(1, escala)) * 100)}%`, background: p.cor }} /> : null,
      )}
    </div>
  );
}

/** Anel com um trecho por grupo; os trechos começam no topo e seguem no sentido horário. */
function Anel({ total, partes }: { total: number; partes: { valor: number; cor: string }[] }) {
  const R = 46;
  const C = 2 * Math.PI * R;
  let acumulado = 0;
  return (
    <svg viewBox="0 0 120 120" className="gp-anel" aria-hidden="true">
      <circle cx={60} cy={60} r={R} fill="none" stroke="var(--neo-trilho)" strokeWidth={12} />
      {total > 0 &&
        partes.map((p, i) => {
          if (p.valor <= 0) return null;
          const tamanho = (p.valor / total) * C;
          const trecho = (
            <circle
              key={i}
              cx={60}
              cy={60}
              r={R}
              fill="none"
              stroke={p.cor}
              strokeWidth={12}
              strokeDasharray={`${tamanho} ${C - tamanho}`}
              strokeDashoffset={-acumulado}
              transform="rotate(-90 60 60)"
            />
          );
          acumulado += tamanho;
          return trecho;
        })}
    </svg>
  );
}

function Selo({ letra }: { letra: "M" | "A" | "D" }) {
  return <span className={`gp-selo gp-selo-${letra.toLowerCase()}`}>{letra}</span>;
}

function StatusView({
  repo,
  texto,
  onStatus,
  onMudou,
}: {
  repo: string;
  texto: string;
  onStatus: (msg: string) => void;
  onMudou: () => void;
}) {
  const s = parseGitStatus(texto);
  const [mensagem, setMensagem] = useState("");
  // Guarda os desmarcados: um arquivo novo na lista já entra marcado.
  const [fora, setFora] = useState<Set<string>>(new Set());
  const [ocupado, setOcupado] = useState<"commit" | "envio" | null>(null);
  const [erro, setErro] = useState<string | null>(null);
  const total = s.files.length;
  const escolhidos = s.files.filter((f) => !fora.has(f.path));
  const [vistos, maisArquivos] = useMais(s.files, 50);
  const nomeRepo = repo.split("/").pop();

  const alternar = (path: string) =>
    setFora((prev) => {
      const novo = new Set(prev);
      if (!novo.delete(path)) novo.add(path);
      return novo;
    });

  const executar = async (tipo: "commit" | "envio", tarefa: () => Promise<void>) => {
    setOcupado(tipo);
    setErro(null);
    try {
      await tarefa();
    } catch (e) {
      setErro(String(e));
    } finally {
      setOcupado(null);
      onMudou();
    }
  };

  const fazerCommit = async () => {
    const lista = escolhidos.slice(0, 12).map((f) => `• ${f.path}`);
    if (escolhidos.length > 12) lista.push(`e mais ${escolhidos.length - 12}`);
    const sim = await ask(`Fazer commit em ${nomeRepo}, na branch ${s.branch}?\n\n${lista.join("\n")}`, { title: "Commit", kind: "info" });
    if (!sim) return;
    await executar("commit", async () => {
      const feito = await invoke<string>("git_commit", {
        repo,
        message: mensagem,
        paths: escolhidos.flatMap((f) => f.caminhos),
        all: escolhidos.length === total,
      });
      setMensagem("");
      setFora(new Set());
      onStatus(`Commit feito: ${feito}`);
    });
  };

  const enviar = async () => {
    const oque = s.ahead ? `${s.ahead} ${s.ahead === 1 ? "commit" : "commits"} da branch ${s.branch}` : `a branch ${s.branch}`;
    const sim = await ask(`Enviar ${oque} de ${nomeRepo} para ${s.upstream ?? "origin"}?`, { title: "Enviar", kind: "info" });
    if (!sim) return;
    await executar("envio", async () => {
      await invoke("git_push", { repo });
      onStatus("Enviado.");
    });
  };
  const grupos: { kind: FileKind; rotulo: string; cor: string }[] = [
    { kind: "modificado", rotulo: "Modificados", cor: "var(--neo-texto-2)" },
    { kind: "novo", rotulo: "Novos", cor: "var(--success)" },
    { kind: "apagado", rotulo: "Removidos", cor: "var(--error)" },
  ];
  const contagem = (kind: FileKind) => s.files.filter((f) => kindOf(f.code) === kind).length;
  const commitRotulo = `Fazer commit${escolhidos.length ? ` de ${escolhidos.length} ${escolhidos.length === 1 ? "arquivo" : "arquivos"}` : ""}`;

  // "em dia com origin/main" vira duas linhas: o estado e o nome remoto, sem quebrar no meio.
  const remoto = s.upstream && s.sync.endsWith(s.upstream) ? s.upstream : null;
  const estado = remoto ? s.sync.slice(0, -remoto.length).trim() : s.sync;

  return (
    <>
      <div className="gp-sub">
        <TextoCortavel texto={s.branch} className="gp-sub-branch" />
        <TextoCortavel texto={estado} />
        {remoto && <TextoCortavel texto={remoto} />}
      </div>
      <Cartao className="gp-status">
        <div className="gp-anel-wrap">
          <Anel total={total} partes={grupos.map((g) => ({ valor: contagem(g.kind), cor: g.cor }))} />
          <div className="gp-anel-centro">
            <strong>{total}</strong>
            <span>alterados</span>
          </div>
        </div>
        <ul className="gp-resumo">
          {grupos.map((g) => (
            <li key={g.kind}>
              <div>
                <span>{g.rotulo}</span>
                <b>{contagem(g.kind)}</b>
              </div>
              <Barra partes={[{ valor: contagem(g.kind), cor: g.cor }]} escala={total} />
            </li>
          ))}
        </ul>
      </Cartao>

      <h3 className="gp-titulo">Arquivos · {total}</h3>
      {total === 0 ? (
        <Aviso texto="Nenhum arquivo alterado." />
      ) : (
        <Cartao className="gp-lista">
          <Lista>
            {vistos.map((f) => (
              <ItemLista
                key={f.path + f.code}
                titulo={nomeDoArquivo(f.path)}
                sub={pastaDoArquivo(f.path)}
                textoCompleto={f.path}
                inicio={
                  <input
                    type="checkbox"
                    className="gp-marca"
                    checked={!fora.has(f.path)}
                    onChange={() => alternar(f.path)}
                    aria-label={`Incluir ${f.path} no commit`}
                  />
                }
                fim={<Selo letra={seloDe(kindOf(f.code))} />}
              />
            ))}
          </Lista>
          {maisArquivos}
        </Cartao>
      )}

      <div className="gp-commit">
        <Campo
          multilinha
          rotulo="Mensagem do commit"
          rotuloOculto
          placeholder="Mensagem do commit"
          value={mensagem}
          onChange={(e) => setMensagem(e.target.value)}
        />
        <Botao bloco desativado={!!ocupado || !escolhidos.length || !mensagem.trim()} onClick={fazerCommit}>
          {ocupado === "commit" ? "Fazendo commit…" : commitRotulo}
        </Botao>
        {s.enviar && (
          <Botao bloco desativado={!!ocupado} onClick={enviar}>
            {ocupado === "envio" ? "Enviando…" : s.ahead ? `Enviar ${s.ahead} ${s.ahead === 1 ? "commit" : "commits"}` : "Enviar branch"}
          </Botao>
        )}
        {erro && <p className="ui-nota ui-nota-erro gp-erro">{erro}</p>}
      </div>
    </>
  );
}

function setaDe(n: number | null) {
  return n === null ? "—" : String(n);
}

function BranchesView({ lista }: { lista: BranchInfo[] }) {
  const locais = lista.filter((b) => !b.remote);
  const remotas = lista.filter((b) => b.remote);
  const origem = remotas[0]?.name.split("/")[0] ?? "origin";
  const [locaisVistas, maisLocais] = useMais(locais, 20);
  const [remotasVistas, maisRemotas] = useMais(remotas, 20);
  const [remotasAbertas, setRemotasAbertas] = useState(true);

  const linha = (b: BranchInfo, nome: string) => (
    <ItemLista
      key={b.name}
      titulo={nome}
      sub={`${b.current ? "atual · " : ""}↑ ${setaDe(b.ahead)} · ↓ ${setaDe(b.behind)}`}
      textoCompleto={`${b.name}\n${setaDe(b.ahead)} à frente e ${setaDe(b.behind)} atrás da principal`}
      inicio={<span className="gp-bolinha" style={{ background: corDaBranch(b.name) }} aria-hidden="true" />}
      selecionado={b.current}
    />
  );

  return (
    <>
      <h3 className="gp-titulo">Locais · {locais.length}</h3>
      <Cartao className="gp-lista">
        <Lista>{locaisVistas.map((b) => linha(b, b.name))}</Lista>
        {maisLocais}
      </Cartao>

      {remotas.length > 0 && (
        <>
          <Botao
            variante="fantasma"
            tamanho="p"
            bloco
            className="gp-cabecalho"
            aria-expanded={remotasAbertas}
            onClick={() => setRemotasAbertas((v) => !v)}
          >
            <span aria-hidden="true">{remotasAbertas ? "▾" : "▸"}</span>
            <span className="ui-corte">
              Remotas · {origem} · {remotas.length}
            </span>
          </Botao>
          {remotasAbertas && (
            <Cartao className="gp-lista">
              <Lista>{remotasVistas.map((b) => linha(b, b.name.slice(origem.length + 1)))}</Lista>
              {maisRemotas}
            </Cartao>
          )}
        </>
      )}

      <p className="ui-nota">↑ à frente da branch principal, ↓ atrás. A bolinha é a cor da branch no Histórico.</p>
    </>
  );
}

function HistoryView({
  texto,
  pedidos,
  lendo,
  onMais,
}: {
  texto: string;
  pedidos: number;
  lendo: boolean;
  onMais: () => void;
}) {
  const commits = useMemo(() => parseGraph(texto), [texto]);
  const layout = useMemo(() => buildLayout(commits), [commits]);
  const [legenda, maisLegenda] = useMais(layout.legend, 10);

  return (
    <>
      <Cartao className="gp-historico">
        <ArvoreGit layout={layout} />
      </Cartao>
      {/* Veio menos do que foi pedido: o histórico acabou. */}
      {(commits.length >= pedidos || lendo) && (
        <Botao tamanho="p" bloco onClick={onMais}>
          {commits.length < pedidos ? "Carregando…" : `Mostrar mais ${HISTORICO_PASSO} commits`}
        </Botao>
      )}

      <h3 className="gp-titulo">Cores por branch</h3>
      <Cartao className="gp-lista">
        <Lista>
          {legenda.map((l) => (
            <ItemLista
              key={l.name}
              titulo={l.name}
              inicio={<span className="gp-bolinha" style={{ background: l.color }} aria-hidden="true" />}
            />
          ))}
        </Lista>
        {maisLegenda}
      </Cartao>
      <p className="ui-nota">
        {commits.length} commits, mais recentes primeiro.
      </p>
    </>
  );
}

function DiffView({ lista }: { lista: BranchDiffFile[] }) {
  const adicionadas = lista.reduce((s, f) => s + f.added, 0);
  const removidas = lista.reduce((s, f) => s + f.removed, 0);
  const [vistos, mais] = useMais(lista, 30);
  const escala = Math.max(10, lista.reduce((m, f) => Math.max(m, f.added + f.removed), 0));

  return (
    <>
      <Cartao className="gp-totais">
        <div className="gp-cabeca">
          <span>Total de linhas</span>
          <span>{lista.length === 1 ? "1 arquivo" : `${lista.length} arquivos`}</span>
        </div>
        <div className="gp-numeros">
          <strong className="sinal-ok">+{adicionadas}</strong>
          <strong className="sinal-erro">−{removidas}</strong>
          <span>{adicionadas + removidas} linhas</span>
        </div>
        <Barra
          partes={[
            { valor: adicionadas, cor: "var(--success)" },
            { valor: removidas, cor: "var(--error)" },
          ]}
          escala={adicionadas + removidas}
        />
        <p className="ui-nota">Verde entra, vermelho sai.</p>
      </Cartao>

      <h3 className="gp-titulo">Arquivos contra a principal</h3>
      {lista.length === 0 ? (
        <Aviso texto="Nenhuma branch tem mudança contra a branch principal." />
      ) : (
        <Cartao className="gp-lista">
          <ul className="gp-diffs">
            {vistos.map((f) => (
              <li key={f.branch + f.path} className="gp-diff-item">
                <div className="gp-diff-texto">
                  <Dica texto={`${f.path}\n${f.branch}`} soCortado focavel bloco>
                    <span className="gp-linha-texto">
                      <span className="gp-nome-arq ui-corte">{nomeDoArquivo(f.path)}</span>
                      <span className="gp-pasta ui-corte">{f.branch}</span>
                    </span>
                  </Dica>
                </div>
                <span className="gp-contagem">
                  <b className="sinal-ok">+{f.added}</b> <b className="sinal-erro">−{f.removed}</b>
                </span>
                <Barra
                  partes={[
                    { valor: f.added, cor: "var(--success)" },
                    { valor: f.removed, cor: "var(--error)" },
                  ]}
                  escala={escala}
                />
              </li>
            ))}
          </ul>
          {mais}
        </Cartao>
      )}
      <p className="ui-nota">Barra cheia = {escala} linhas. Arquivos sem mudança não aparecem.</p>
    </>
  );
}
