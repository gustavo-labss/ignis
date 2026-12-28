import { useEffect, useRef, useState, type ReactNode } from "react";
import { ask, open } from "@tauri-apps/plugin-dialog";
import {
  ACESSOS,
  GATILHOS,
  HORAS,
  carregarBots,
  configNova,
  criarBot,
  descreverGatilho,
  excluirBot,
  marcarVisto,
  pararBot,
  rodarBot,
  salvarConfig,
  salvarMemoria,
  useBots,
  type Bot,
  type Config,
} from "./robos";
import { EFFORTS, MODELS } from "./claudeOptions";
import { COLECOES, listarSkills, nomeLivre } from "./colecoes";
import { tempoRelativo } from "./gitGrafo";
import { Botao, Campo, MenuSegmentado } from "./ui";
import { useTroca } from "./useTroca";
import "./Bots.css";

type Aba = "resultado" | "configurar" | "memoria";
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "resultado", rotulo: "Resultado" },
  { id: "configurar", rotulo: "Configurar" },
  { id: "memoria", rotulo: "Memória" },
];

/** Modelos prontos para começar. */
const EXEMPLOS: { nome: string; funcao: string }[] = [
  {
    nome: "Revisor",
    funcao:
      "Revise os commits mais recentes desta pasta. Aponte erros, riscos e o que falta testar, do mais grave para o menos grave, com arquivo e linha. Se estiver tudo certo, diga em uma frase.",
  },
  { nome: "Resumo do dia", funcao: "Resuma o que mudou neste projeto desde ontem, em até 8 itens curtos, prontos para eu colar na daily." },
];

type Props = {
  /** Há uma pasta aberta: sem ela não há onde abrir terminal. */
  temPasta: boolean;
  onTerminal: (b: Bot) => void;
  onStatus: (msg: string) => void;
};

/** Página dos bots: a lista à esquerda e, à direita, o resultado, a configuração e a memória do escolhido. */
export function Bots({ temPasta, onTerminal, onStatus }: Props) {
  const { bots, rodando, novos } = useBots();
  const [aberto, setAberto] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("resultado");
  const { botoes, nota } = useTroca(COLECOES.bots, () => void carregarBots());
  const bot = bots?.find((b) => b.id === aberto) ?? null;

  const abrir = (id: string, nova: Aba = "resultado") => {
    setAberto(id);
    setAba(nova);
  };
  useEffect(() => {
    if (aberto && aba === "resultado") marcarVisto(aberto);
  }, [aberto, aba, novos]);

  const criar = async (nome: string, funcao: string) => {
    try {
      const livre = nomeLivre(nome, (bots ?? []).map((b) => b.config.nome));
      abrir(await criarBot({ ...configNova(livre), funcao }), "configurar");
    } catch (e) {
      onStatus(`Não criei o bot: ${e}`);
    }
  };

  return (
    <div className="bots">
      <nav className="notas-lista" aria-label="Bots">
        <Botao tamanho="p" bloco desativado={!bots} onClick={() => criar("Novo bot", "")}>
          Novo bot
        </Botao>
        {bots?.map((b) => (
          <button key={b.id} className={`nota-item${b.id === aberto ? " ativa" : ""}`} aria-current={b.id === aberto} onClick={() => abrir(b.id)}>
            <span>
              {b.config.nome}
              {novos.includes(b.id) && <i className="bots-novo" aria-label="resultado novo" />}
            </span>
            <span className="nota-data">{rodando[b.id] ? "Rodando…" : descreverGatilho(b.config)}</span>
          </button>
        ))}
        <span className="espaco" />
        <div className="bots-troca">{botoes}</div>
        {nota}
      </nav>
      {bot ? (
        <Detalhe key={bot.id} bot={bot} aba={aba} onAba={setAba} desde={rodando[bot.id]} temPasta={temPasta} onTerminal={onTerminal} onStatus={onStatus} onExcluido={() => setAberto(null)} />
      ) : (
        <div className="bots-vazio">
          <h2 className="ui-titulo">Bots</h2>
          <p className="muted">Um agente do Claude Code com uma função, memória própria e hora para rodar.</p>
          <div className="config-acoes">
            {EXEMPLOS.map((e) => (
              <Botao key={e.nome} desativado={!bots} onClick={() => criar(e.nome, e.funcao)}>
                Criar “{e.nome}”
              </Botao>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}

const duracao = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

type DetalheProps = Props & { bot: Bot; aba: Aba; onAba: (a: Aba) => void; desde?: number; onExcluido: () => void };

function Detalhe({ bot, aba, onAba, desde, temPasta, onTerminal, onStatus, onExcluido }: DetalheProps) {
  const { config } = bot;
  const [pedido, setPedido] = useState("");
  const semFuncao = !config.funcao.trim();

  const rodar = async () => {
    onAba("resultado");
    const texto = pedido;
    setPedido("");
    const e = await rodarBot(bot.id, "manual", texto);
    if (e) onStatus(e.ok ? `${config.nome} terminou.` : `${config.nome} não terminou: ${e.texto}`);
  };

  return (
    <section className="bots-detalhe" aria-label={config.nome}>
      <header className="bots-topo">
        <h2 className="ui-titulo ui-corte">{config.nome}</h2>
        <span className="espaco" />
        <Botao desativado={!temPasta || semFuncao} dica={temPasta ? "Conversar com ele num terminal, com confirmação a cada ação" : "Abra uma pasta primeiro"} onClick={() => onTerminal(bot)}>
          Abrir no terminal
        </Botao>
        {desde ? (
          <Botao variante="perigo" onClick={() => pararBot(bot.id)}>
            Parar
          </Botao>
        ) : (
          <Botao variante="primario" desativado={semFuncao} dica={semFuncao ? "Escreva a função dele em Configurar" : undefined} onClick={rodar}>
            Rodar
          </Botao>
        )}
      </header>
      <div className="bots-abas">
        <MenuSegmentado rotulo="Partes do bot" itens={ABAS} valor={aba} onMudar={onAba} />
      </div>
      <div className="bots-corpo">
        {aba === "resultado" && (
          <>
            <Campo
              rotulo="Pedido para esta vez"
              rotuloOculto
              placeholder="Pedido só para esta vez (vazio: faz a função dele)"
              value={pedido}
              onChange={(e) => setPedido(e.target.value)}
              onKeyDown={(e) => e.key === "Enter" && !desde && !semFuncao && rodar()}
            />
            {desde && <Rodando desde={desde} />}
            {!desde && bot.historico.length === 0 && <p className="muted">Ainda não rodou.</p>}
            {bot.historico.map((e, i) => (
              <details key={e.em} className="bots-exec" open={i === 0}>
                <summary>
                  <span className={e.ok ? "" : "bots-erro"}>{e.ok ? "Terminou" : "Não terminou"}</span>
                  <span className="nota-data">
                    {tempoRelativo(new Date(e.em).toISOString())} · {e.gatilho} · {duracao(e.ms)}
                  </span>
                </summary>
                <pre>{e.texto}</pre>
              </details>
            ))}
          </>
        )}
        {aba === "configurar" && <Configurar bot={bot} onStatus={onStatus} onExcluido={onExcluido} />}
        {aba === "memoria" && <Memoria bot={bot} onStatus={onStatus} />}
      </div>
    </section>
  );
}

function Rodando({ desde }: { desde: number }) {
  const [, setAgora] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setAgora((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <p className="bots-rodando" role="status">
      Rodando há {duracao(Date.now() - desde)}…
    </p>
  );
}

/** Texto que se salva sozinho meio segundo depois da última tecla e ao sair da tela. */
function useRascunho<T>(inicial: T, salvar: (v: T) => Promise<void>, onErro: (e: unknown) => void) {
  const [valor, setValor] = useState(inicial);
  const pendente = useRef<{ v: T } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const refs = useRef({ salvar, onErro });
  refs.current = { salvar, onErro };
  const gravar = useRef(() => {
    window.clearTimeout(timer.current);
    const p = pendente.current;
    if (!p) return;
    pendente.current = null;
    refs.current.salvar(p.v).catch(refs.current.onErro);
  });
  useEffect(() => {
    const g = gravar.current;
    window.addEventListener("blur", g);
    return () => {
      window.removeEventListener("blur", g);
      g();
    };
  }, []);
  const mudar = (v: T) => {
    setValor(v);
    pendente.current = { v };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(gravar.current, 500);
  };
  return [valor, mudar] as const;
}

function Memoria({ bot, onStatus }: { bot: Bot; onStatus: (m: string) => void }) {
  // Uma execução que termina agora pode acrescentar fatos: aí o texto é relido.
  return <CampoMemoria key={bot.historico[0]?.em ?? 0} bot={bot} onStatus={onStatus} />;
}

function CampoMemoria({ bot, onStatus }: { bot: Bot; onStatus: (m: string) => void }) {
  const [texto, mudar] = useRascunho(bot.memoria, (v) => salvarMemoria(bot.id, v), (e) => onStatus(`Não salvei a memória: ${e}`));
  return (
    <>
      <p className="ui-nota">O que ele aprendeu e leva para a próxima vez. Você pode escrever e apagar.</p>
      <Campo className="config-json" multilinha rotulo="Memória" rotuloOculto rows={18} value={texto} onChange={(e) => mudar(e.target.value)} />
    </>
  );
}

function Linha({ nome, nota, children }: { nome: string; nota?: string; children: ReactNode }) {
  return (
    <div className="config-linha">
      <span className="config-linha-texto">
        <span>{nome}</span>
        {nota && <span className="ui-nota">{nota}</span>}
      </span>
      {children}
    </div>
  );
}

function Escolha({ nome, valor, itens, onMudar }: { nome: string; valor: string; itens: { id: string; nome: string }[]; onMudar: (v: string) => void }) {
  return (
    <select className="seletor" aria-label={nome} value={valor} onChange={(e) => onMudar(e.target.value)}>
      {itens.map((i) => (
        <option key={i.id} value={i.id}>
          {i.nome}
        </option>
      ))}
    </select>
  );
}

const NOTA_ACESSO: Record<Config["acesso"], string> = {
  leitura: "Lê os arquivos e o histórico do Git, e responde. Não muda nada.",
  editar: "Altera arquivos da pasta sem perguntar. De comandos, só consulta o Git.",
  comandos: "Altera arquivos e roda comandos sem perguntar. Use só em projetos seus.",
};

function Configurar({ bot, onStatus, onExcluido }: { bot: Bot; onStatus: (m: string) => void; onExcluido: () => void }) {
  const [c, setC] = useRascunho(bot.config, (v) => salvarConfig(bot.id, { ...v, nome: v.nome.trim() || "Bot" }), (e) => onStatus(`Não salvei o bot: ${e}`));
  const [skills, setSkills] = useState<string[]>([]);
  useEffect(() => {
    listarSkills()
      .then(([, l]) => setSkills(l.map((s) => s.nome)))
      .catch(() => {});
  }, []);
  const mudar = (parte: Partial<Config>) => setC({ ...c, ...parte });

  const escolherPasta = async () => {
    const p = await open({ directory: true });
    if (typeof p === "string") mudar({ pasta: p.replace(/\\/g, "/") });
  };
  const excluir = async () => {
    const sim = await ask(`Excluir "${c.nome}", com a memória e o histórico dele? Não dá para desfazer.`, { title: "Bots", kind: "warning" });
    if (!sim) return;
    try {
      onExcluido();
      await excluirBot(bot.id);
    } catch (e) {
      onStatus(String(e));
    }
  };

  return (
    <>
      <Campo rotulo="Nome" value={c.nome} maxLength={60} onChange={(e) => mudar({ nome: e.target.value })} />
      <Campo
        multilinha
        rotulo="Função"
        rows={8}
        value={c.funcao}
        placeholder="O que ele faz, o que deve olhar e como deve responder."
        onChange={(e) => mudar({ funcao: e.target.value })}
      />
      <div>
        <Linha nome="Quando roda" nota={c.gatilho === "manual" ? undefined : "Só com o Icarus aberto. Um horário perdido ainda roda em até 4 horas."}>
          <span className="bots-controles">
            <Escolha nome="Quando roda" valor={c.gatilho} itens={[...GATILHOS]} onMudar={(v) => mudar({ gatilho: v as Config["gatilho"] })} />
            {(c.gatilho === "todo-dia" || c.gatilho === "dias-uteis") && (
              <input type="time" className="seletor" aria-label="Hora" value={c.hora} onChange={(e) => e.target.value && mudar({ hora: e.target.value })} />
            )}
            {c.gatilho === "horas" && (
              <Escolha nome="Intervalo" valor={String(c.cada)} itens={HORAS.map((h) => ({ id: String(h), nome: `${h} h` }))} onMudar={(v) => mudar({ cada: Number(v) })} />
            )}
          </span>
        </Linha>
        <Linha nome="O que pode fazer" nota={`${NOTA_ACESSO[c.acesso]} Commit, push e PR ficam bloqueados.`}>
          <Escolha nome="O que pode fazer" valor={c.acesso} itens={[...ACESSOS]} onMudar={(v) => mudar({ acesso: v as Config["acesso"] })} />
        </Linha>
        <Linha nome="Pasta" nota={c.pasta || "A que estiver aberta no Icarus"}>
          <span className="bots-controles">
            {c.pasta && (
              <Botao tamanho="p" variante="fantasma" onClick={() => mudar({ pasta: "" })}>
                Usar a aberta
              </Botao>
            )}
            <Botao tamanho="p" onClick={escolherPasta}>
              Escolher
            </Botao>
          </span>
        </Linha>
        <Linha nome="Modelo e esforço">
          <span className="bots-controles">
            <Escolha nome="Modelo" valor={c.modelo} itens={MODELS.map((m) => ({ id: m.id, nome: m.name }))} onMudar={(modelo) => mudar({ modelo })} />
            <Escolha nome="Esforço" valor={c.esforco} itens={EFFORTS.map((e) => ({ id: e.id, nome: e.name }))} onMudar={(esforco) => mudar({ esforco })} />
          </span>
        </Linha>
        <Linha nome="Retomar a última conversa" nota="Ele lembra de tudo o que foi dito, mas gasta mais do plano. A memória vai junto dos dois jeitos.">
          <input type="checkbox" className="config-liga" aria-label="Retomar a última conversa" checked={c.retomar} onChange={(e) => mudar({ retomar: e.target.checked })} />
        </Linha>
        {skills.length > 0 && (
          <Linha nome="Skills">
            <span className="bots-skills">
              {skills.map((s) => (
                <label key={s}>
                  <input
                    type="checkbox"
                    className="config-liga"
                    checked={c.skills.includes(s)}
                    onChange={(e) => mudar({ skills: e.target.checked ? [...c.skills, s] : c.skills.filter((x) => x !== s) })}
                  />
                  {s}
                </label>
              ))}
            </span>
          </Linha>
        )}
      </div>
      <div className="config-acoes">
        <Botao variante="perigo" onClick={excluir}>
          Excluir bot
        </Botao>
      </div>
    </>
  );
}
