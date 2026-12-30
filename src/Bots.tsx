import { useEffect, useRef, useState, type ReactNode } from "react";
import { ask, open } from "@tauri-apps/plugin-dialog";
import {
  ACESSOS,
  GATILHOS,
  HORAS,
  abrirNavegador,
  carregarBots,
  comMemoria,
  configNova,
  criarBot,
  descreverGatilho,
  estadoDoNavegador,
  excluirBot,
  inativo,
  formatarBot,
  mandarMensagem,
  marcarVisto,
  novaConversa,
  rodarBot,
  salvarConfig,
  salvarMemoria,
  sessaoDe,
  useBots,
  type Bot,
  type Config,
  type Execucao,
} from "./robos";
import { CORES, TIPOS, formaDoTipo, rostoDoBot, tipoDaForma } from "./rosto";
import type { Remetente } from "./fila";
import { esteComputador } from "./computador";
import { participar } from "./sincronia";
import { ConversaBot, andamento, type Rodando } from "./ConversaBot";
import { semPastaParaTrabalhar } from "./semPasta";
import { semMarcas } from "./Marcado";
import { limiteDoPlano, textoDoLimite } from "./limiteDoPlano";
import { NavegadorDoBot } from "./NavegadorDoBot";
import { EQUIPE } from "./equipe";
import { EFFORTS, MODELS } from "./claudeOptions";
import { COLECOES, listarSkills, nomeLivre, nomeSeguro, type ArquivoMd } from "./colecoes";
import { SKILLS_DA_IGNIS, trocadaPeloUsuario } from "./ignisSkills";
import { AbrirPastaOuArquivo } from "./AbrirPastaOuArquivo";
import { EscolhaDaConta } from "./EscolhaDaConta";
import { Botao, BotaoIcone, BotaoNovaJanela, Campo, Dica, Engrenagem, MenuSegmentado, Icone, TextoCortavel } from "./ui";
import { useGruposFechados } from "./gruposFechados";
import { contaFixa, fixarContaDoBot, itensDeConta, notaDaContaDoBot, useContas, varias } from "./contasClaude";
import { useTroca } from "./useTroca";
import { useLarguraDaLista } from "./LarguraDaLista";
import "./Bots.css";

type Aba = "conversa" | "configurar" | "memoria";
const ABAS: { id: Aba; rotulo: string }[] = [
  { id: "conversa", rotulo: "Conversa" },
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
  /** Pasta aberta: uma equipe nova trabalha nela e leva o nome dela. */
  root: string | null;
  /** Esta é a tela inicial, sem pasta nenhuma aberta: ela mesma oferece abrir uma. */
  semPasta?: boolean;
  /** Abre uma pasta ou um arquivo no IGNIS. Ausentes na janela separada dos bots. */
  onAbrirPasta?: () => void;
  onAbrirArquivo?: () => void;
  onTerminal: (b: Bot) => void;
  /** Abre esta página numa janela separada. Ausente quando já se está nela. */
  onNovaJanela?: () => void;
  onStatus: (msg: string) => void;
  /** Bot que outra tela pediu para mostrar. */
  pedido?: { id: string; aba?: Aba } | null;
};

/** Página dos bots: a lista à esquerda e, à direita, a conversa, a configuração e a memória do escolhido. */
export function Bots({ root, semPasta, onAbrirPasta, onAbrirArquivo, onTerminal, onNovaJanela, onStatus, pedido }: Props) {
  const projeto = root?.split("/").filter(Boolean).pop() ?? "";
  const { bots, rodando } = useBots();
  const [aberto, setAberto] = useState<string | null>(null);
  const [aba, setAba] = useState<Aba>("conversa");
  const [formularioDaConta, setFormularioDaConta] = useState(false);
  const { botoes, nota, exportarUm } = useTroca(COLECOES.bots, () => void carregarBots());
  const lista = useLarguraDaLista("bots", 220, 420, "var(--bots-lista)", "da lista de bots");
  const bot = bots?.find((b) => b.id === aberto) ?? null;

  const abrir = (id: string, nova: Aba = "conversa") => {
    setAberto(id);
    setAba(nova);
  };
  useEffect(() => {
    if (pedido) abrir(pedido.id, pedido.aba ?? "conversa");
  }, [pedido]);
  // A leitura do disco pode falhar: sem isto a lista ficava em "Carregando os bots…" para sempre.
  const [erroAoLer, setErroAoLer] = useState<string | null>(null);
  const [tentativa, setTentativa] = useState(0);
  useEffect(() => {
    if (bots) return;
    let vivo = true;
    void carregarBots().then(
      () => vivo && setErroAoLer(null),
      (e) => vivo && setErroAoLer(String(e)),
    );
    return () => void (vivo = false);
  }, [bots, tentativa]);
  const novos = bot?.estado.novos ?? 0;
  useEffect(() => {
    if (aberto && aba === "conversa" && novos) void marcarVisto(aberto).catch(() => {});
  }, [aberto, aba, novos]);

  const criar = async (nome: string, funcao: string) => {
    try {
      const livre = nomeLivre(
        nome,
        (bots ?? []).map((b) => b.config.nome),
      );
      abrir(await criarBot({ ...configNova(livre), funcao }), "configurar");
    } catch (e) {
      onStatus(`Não criei o bot: ${e}`);
    }
  };

  // Só as vagas que o projeto ainda não tem: clicar de novo não cria uma segunda equipe.
  const vagas = EQUIPE.filter((v) => !bots?.some((b) => b.config.grupo === projeto && b.config.papel === v.papel));
  const nomeDaEquipe = vagas.length === EQUIPE.length ? "Nova equipe" : "Completar equipe";
  const criarEquipe = async () => {
    try {
      const usados = (bots ?? []).map((b) => b.config.nome);
      let primeiro = "";
      for (const v of vagas) {
        const nome = nomeLivre(`${v.nome} ${projeto}`, usados);
        usados.push(nome);
        const id = await criarBot({
          ...configNova(nome),
          funcao: v.funcao,
          papel: v.papel,
          grupo: projeto,
          // Fixa: num horário marcado, outro projeto pode estar aberto.
          pasta: root ?? "",
          coordena: !!v.coordena,
          fixado: !!v.fixado,
        });
        primeiro ||= id;
      }
      abrir(primeiro);
    } catch (e) {
      onStatus(`Não criei a equipe: ${e}`);
    }
  };

  const { alternar, fechado } = useGruposFechados();
  // A Ignis vem antes de todos.
  const fixados = (bots?.filter((b) => b.config.fixado) ?? []).sort((a, b) => Number(!!b.ide) - Number(!!a.ide));
  const soltos = bots?.filter((b) => !b.config.fixado) ?? [];
  // Primeiro os projetos em que dá para trabalhar aqui.
  const parado = (g: string) => Number(soltos.filter((b) => b.config.grupo === g).every(inativo));
  const grupos = [...new Set(soltos.map((b) => b.config.grupo))].sort((a, b) => parado(a) - parado(b) || Number(!a) - Number(!b) || a.localeCompare(b));

  return (
    <div className={bot ? "bots divide-tela com-aberto" : "bots divide-tela"} style={lista.estilo}>
      <nav className="bots-lista" aria-label="Bots">
        {/* Sem pasta, abrir uma é a primeira coisa da lista, e ela fica à vista mesmo com a lista rolada. */}
        {semPasta && onAbrirPasta && onAbrirArquivo && (
          <div className="bots-abrir-pasta">
            <AbrirPastaOuArquivo grande onPasta={onAbrirPasta} onArquivo={onAbrirArquivo} />
          </div>
        )}
        <div className="bots-novos">
          <Botao tamanho="p" desativado={!bots} onClick={() => criar("Novo bot", "")}>
            Novo bot
          </Botao>
          {projeto && vagas.length > 0 && (
            <Botao tamanho="p" desativado={!bots} dica={`Cria ${vagas.map((v) => v.nome).join(", ")} para ${projeto}`} onClick={criarEquipe}>
              {nomeDaEquipe}
            </Botao>
          )}
          <BotaoNovaJanela rotulo="Abrir os bots em outra janela" onClick={onNovaJanela} />
        </div>
        {/* Enquanto o disco não responde a lista fica vazia: sem esta linha parece que não há bot nenhum.
            A frase fica só aqui: ao lado ela saía de novo, lado a lado, em tela larga. */}
        {!bots && (
          <p className="muted" aria-live="polite">
            {erroAoLer ? (
              <>
                Não consegui ler os bots.{" "}
                <Botao tamanho="p" onClick={() => setTentativa((n) => n + 1)}>
                  Tentar de novo
                </Botao>
              </>
            ) : (
              "Carregando os bots…"
            )}
          </p>
        )}
        {fixados.length > 0 && (
          <div className="bots-fixados">
            {fixados.map((b) => (
              <Dica key={b.id} texto={nomeEPapel(b.config)} soCortado bloco>
                <button className={`bots-fixado${b.id === aberto ? " ativo" : ""}${inativo(b) ? " inativo" : ""}`} aria-current={b.id === aberto} onClick={() => abrir(b.id)}>
                  <span className="bots-rosto">
                    <Engrenagem {...rostoDoBot(b.config)} estado={rodando[b.id] ? "trabalhando" : "dormindo"} tamanho={44} />
                    <Contador n={b.estado.novos} />
                  </span>
                  <span className="ui-corte">{b.config.nome}</span>
                  {b.config.papel && <span className="bots-papel ui-corte">{b.config.papel}</span>}
                </button>
              </Dica>
            ))}
          </div>
        )}
        {grupos.map((g) => {
          // Sem cabeçalho (um grupo só, sem nome) não há como recolher: mostra tudo.
          const nomeDoGrupo = g || "Sem projeto";
          const comTitulo = !!g || grupos.length > 1;
          const recolhido = comTitulo && fechado(g);
          return (
            <section key={g} aria-label={nomeDoGrupo}>
              {comTitulo && (
                <h3 className="bots-grupo">
                  <BotaoIcone
                    className="bots-grupo-seta"
                    tamanho="p"
                    rotulo={`${recolhido ? "Abrir" : "Recolher"} ${nomeDoGrupo}`}
                    aria-expanded={!recolhido}
                    icone={<Icone nome={recolhido ? "seta-direita" : "seta-baixo-simples"} />}
                    onClick={() => alternar(g)}
                  />
                  {/* O nome também abre e recolhe: é o alvo maior, e o nome comprido ganha dica. */}
                  <span className="bots-grupo-nome" onClick={() => alternar(g)}>
                    <TextoCortavel texto={nomeDoGrupo} />
                  </span>
                </h3>
              )}
              {!recolhido &&
                soltos
                  .filter((b) => b.config.grupo === g)
                  .sort((a, b) => (b.historico[0]?.em ?? 0) - (a.historico[0]?.em ?? 0))
                  .map((b) => (
                    <ItemBot key={b.id} bot={b} ativo={b.id === aberto} rodando={rodando[b.id]} onAbrir={() => abrir(b.id)} />
                  ))}
            </section>
          );
        })}
        <span className="espaco" />
        <div className="bots-troca">{botoes}</div>
        {nota}
      </nav>
      {lista.alca}
      {bot ? (
        <Detalhe
          key={bot.id}
          bot={bot}
          aba={aba}
          onAba={setAba}
          rodando={rodando[bot.id]}
          root={root}
          onAbrirPasta={onAbrirPasta}
          onTerminal={onTerminal}
          onStatus={onStatus}
          onExportar={exportarUm}
          onExcluido={() => setAberto(null)}
        />
      ) : (
        <div className="bots-vazio">
          <div className="bots-vazio-meio">
            <h2 className="ui-titulo">Bots</h2>
            <p className="muted">Um agente do Claude Code com uma função, memória própria e hora para rodar.</p>
            {semPasta && <p className="muted">Converse com a Ignis ou crie um bot. Para trabalhar num projeto, abra a pasta dele.</p>}
            {/* Com o formulário da conta aberto, os exemplos saem: em 900x560 não cabem os dois. */}
            {!formularioDaConta && (
              <div className="config-acoes">
                {projeto && vagas.length === EQUIPE.length && (
                  <Botao variante="primario" className="bots-criar-equipe" desativado={!bots} dica={`Um CTO que coordena, mais Dev, DBA e QA, para ${projeto}`} onClick={criarEquipe}>
                    <span className="ui-corte">Criar equipe {projeto}</span>
                  </Botao>
                )}
                {EXEMPLOS.map((e) => (
                  <Botao key={e.nome} desativado={!bots} onClick={() => criar(e.nome, e.funcao)}>
                    Criar “{e.nome}”
                  </Botao>
                ))}
              </div>
            )}
            {semPasta && <EscolhaDaConta cartao onFormulario={setFormularioDaConta} />}
          </div>
        </div>
      )}
    </div>
  );
}

function Contador({ n }: { n?: number }) {
  return n ? (
    <span className="bots-contador" aria-label={`${n} ${n === 1 ? "resultado novo" : "resultados novos"}`}>
      {n > 9 ? "9+" : n}
    </span>
  ) : null;
}

/** Hora se foi hoje; senão, o dia. */
const quandoFoi = (ms: number) => {
  const d = new Date(ms);
  return d.toDateString() === new Date().toDateString()
    ? d.toLocaleTimeString("pt-BR", { hour: "2-digit", minute: "2-digit" })
    : d.toLocaleDateString("pt-BR", { day: "2-digit", month: "2-digit" });
};

/** O que a dica mostra quando o nome ou o papel não cabe. */
const nomeEPapel = (c: Bot["config"]) => [c.nome, c.papel].filter(Boolean).join(" · ");

/** Por que o bot parou, na barra de baixo. Vai depois do nome dele. */
export const recadoDaParada = (e: Execucao): string =>
  limiteDoPlano(e.texto) ? textoDoLimite(e.texto, e.em).barra : `não terminou: ${e.texto}`;

/**
 * O começo do último resultado, na lista. A parada no limite do plano sai em português, com a
 * hora de voltar quando a mensagem traz; o inglês do Claude Code vai na dica, para conferir.
 */
function previaDaUltima(ultima: Execucao): { texto: string; titulo?: string } {
  if (ultima.ok || !limiteDoPlano(ultima.texto)) return { texto: semMarcas(ultima.texto) };
  return { texto: textoDoLimite(ultima.texto, ultima.em).lista, titulo: ultima.texto };
}

/** Linha da lista: rosto, nome, papel, hora e o começo do último resultado. */
function ItemBot({ bot, ativo, rodando, onAbrir }: { bot: Bot; ativo: boolean; rodando: Rodando; onAbrir: () => void }) {
  const { config: c, historico, estado } = bot;
  const ultima = historico[0];
  const previa: { texto: string; titulo?: string } = rodando
    ? { texto: andamento(rodando) }
    : inativo(bot)
      ? { texto: `Inativo aqui${c.origem ? ` · ${c.origem}` : ""}` }
      : ultima
        ? previaDaUltima(ultima)
        : { texto: descreverGatilho(c) };
  return (
    <Dica texto={nomeEPapel(c)} soCortado bloco>
      <button className={`bots-item${ativo ? " ativo" : ""}${inativo(bot) ? " inativo" : ""}`} aria-current={ativo} onClick={onAbrir}>
        <span className="bots-rosto">
          <Engrenagem {...rostoDoBot(c)} estado={rodando ? "trabalhando" : "dormindo"} tamanho={34} />
          <Contador n={estado.novos} />
        </span>
        <span className="bots-item-texto">
          <span className="bots-item-topo">
            <span className="ui-corte bots-nome">{c.nome}</span>
            {c.papel && <span className="bots-papel ui-corte">{c.papel}</span>}
            {ultima && <span className="bots-hora">{quandoFoi(ultima.em)}</span>}
          </span>
          <span className="ui-corte bots-previa" title={previa.titulo}>
            {previa.texto}
          </span>
        </span>
      </button>
    </Dica>
  );
}

const PAINEL = "ignis.bots.navegador";
/** O painel do navegador fica como o usuário deixou. */
const lerPainel = () => {
  try {
    return localStorage.getItem(PAINEL) === "1";
  } catch {
    return false;
  }
};
const guardarPainel = (aberto: boolean) => {
  try {
    localStorage.setItem(PAINEL, aberto ? "1" : "0");
  } catch {
    // Sem armazenamento, só não lembra na próxima vez.
  }
};

type DetalheProps = Omit<Props, "root" | "onNovaJanela" | "semPasta" | "onAbrirArquivo"> & {
  root: string | null;
  bot: Bot;
  aba: Aba;
  onAba: (a: Aba) => void;
  rodando: Rodando;
  onExportar: (a: ArquivoMd) => void;
  onExcluido: () => void;
};

function Detalhe({ bot, aba, onAba, rodando, root, onAbrirPasta, onTerminal, onStatus, onExportar, onExcluido }: DetalheProps) {
  const { config } = bot;
  // Nem o IGNIS nem o bot têm pasta: ele não tem onde trabalhar.
  const semPastaAqui = semPastaParaTrabalhar(root, config.pasta, inativo(bot) !== "");
  const [navegador, setNavegador] = useState(() => lerPainel());
  const comNavegador = config.navegador && config.acesso === "tudo";
  const mostrarNavegador = (abrir: boolean) => {
    setNavegador(abrir);
    guardarPainel(abrir);
  };

  const enviar = async (pedido: string, de?: Remetente) => {
    onAba("conversa");
    // Deixa Configurar guardar o que faltava antes de ele começar.
    await new Promise((r) => window.setTimeout(r));
    const e = pedido ? await mandarMensagem(bot.id, pedido, de) : await rodarBot(bot.id, "manual");
    if (e && e !== "fila") onStatus(e.ok ? `${config.nome} respondeu.` : `${config.nome} ${recadoDaParada(e)}`);
    return e;
  };

  return (
    <section className="bots-detalhe" aria-label={config.nome}>
      <header className="bots-topo">
        <Botao className="bots-voltar" tamanho="p" variante="fantasma" onClick={onExcluido}>
          ‹ Bots
        </Botao>
        <Engrenagem {...rostoDoBot(config)} estado={rodando ? "trabalhando" : "dormindo"} tamanho={30} />
        <h2 className="ui-titulo">
          <TextoCortavel texto={config.nome} />
        </h2>
        {aba === "conversa" && !rodando && sessaoDe(bot) && (
          <Botao tamanho="p" dica="A próxima mensagem começa do zero. A memória dele continua." onClick={() => void novaConversa(bot.id)}>
            Nova conversa
          </Botao>
        )}
        {aba === "conversa" && comNavegador && (
          <BotaoIcone rotulo="Navegador" tamanho="p" ativo={navegador} icone={<Icone nome="navegador" />} onClick={() => mostrarNavegador(!navegador)} />
        )}
      </header>
      <div className="bots-abas">
        <MenuSegmentado rotulo="Partes do bot" itens={ABAS} valor={aba} onMudar={onAba} />
      </div>
      {aba === "conversa" ? (
        <div className="bots-conversa">
          <ConversaBot bot={bot} root={root} rodando={rodando} onEnviar={enviar} onStatus={onStatus} onAbrirPasta={onAbrirPasta} />
          {comNavegador && navegador && <NavegadorDoBot bot={bot} onFechar={() => mostrarNavegador(false)} onStatus={onStatus} />}
        </div>
      ) : (
        <div className="bots-corpo">
          {aba === "configurar" && (
            <Configurar
              bot={bot}
              onStatus={onStatus}
              onFazer={rodando || inativo(bot) || semPastaAqui ? undefined : () => void enviar("")}
              semPasta={semPastaAqui}
              onTerminal={root && !inativo(bot) ? () => onTerminal(bot) : undefined}
              onExportar={() => onExportar({ nome: nomeSeguro(config.nome), texto: comMemoria(formatarBot(config), bot.memoria) })}
              onExcluido={onExcluido}
            />
          )}
          {aba === "memoria" && (
            <>
              <Memoria bot={bot} onStatus={onStatus} />
              <div className="config-acoes">
                <Botao desativado={!bot.memoria.trim()} onClick={() => onExportar({ nome: `${nomeSeguro(config.nome)} - memória`, texto: bot.memoria })}>
                  Exportar memória
                </Botao>
              </div>
            </>
          )}
        </div>
      )}
    </section>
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
    return refs.current.salvar(p.v).catch(refs.current.onErro);
  });
  // Veio de outro computador: o que está na tela passa a ser o novo, a menos que se esteja escrevendo.
  const veioDeFora = useRef(false);
  useEffect(() => participar({ gravar: () => gravar.current(), reler: () => void (veioDeFora.current = true) }), []);
  useEffect(() => {
    if (veioDeFora.current && !pendente.current) setValor(inicial);
    veioDeFora.current = false;
  }, [inicial]);
  useEffect(() => {
    const g = () => void gravar.current();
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
    timer.current = window.setTimeout(() => void gravar.current(), 500);
  };
  return [valor, mudar] as const;
}

function Memoria({ bot, onStatus }: { bot: Bot; onStatus: (m: string) => void }) {
  // Uma execução que termina agora pode acrescentar fatos: aí o texto é relido.
  return <CampoMemoria key={bot.historico[0]?.em ?? 0} bot={bot} onStatus={onStatus} />;
}

function CampoMemoria({ bot, onStatus }: { bot: Bot; onStatus: (m: string) => void }) {
  const [texto, mudar] = useRascunho(
    bot.memoria,
    (v) => salvarMemoria(bot.id, v),
    (e) => onStatus(`Não salvei a memória: ${e}`),
  );
  return (
    <>
      <p className="ui-nota">O que ele aprendeu e leva para a próxima vez. Você pode escrever e apagar.</p>
      <Campo className="config-json" multilinha rotulo="Memória" rotuloOculto rows={18} value={texto} onChange={(e) => mudar(e.target.value)} />
    </>
  );
}

function Linha({ nome, nota, children }: { nome: string; nota?: string; children?: ReactNode }) {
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
  // O escolhido pode ser comprido demais para a coluna (um e-mail inteiro): o nome todo fica na dica.
  return (
    <select className="seletor" aria-label={nome} title={itens.find((i) => i.id === valor)?.nome} value={valor} onChange={(e) => onMudar(e.target.value)}>
      {itens.map((i) => (
        <option key={i.id} value={i.id}>
          {i.nome}
        </option>
      ))}
    </select>
  );
}

const NOTA_ACESSO: Record<Config["acesso"], string> = {
  tudo: "Arquivos, comandos, internet, Azure e Git, sem perguntar. O modo automático do Claude Code barra o que parecer perigoso. Commit, push e PR só quando você pedir.",
  leitura: "Lê os arquivos e o histórico do Git, e responde. Não muda nada.",
  editar: "Altera arquivos da pasta sem perguntar. De comandos, só consulta o Git.",
  comandos: "Altera arquivos e roda comandos sem perguntar. Use só em projetos seus.",
};

type ConfigurarProps = {
  bot: Bot;
  onStatus: (m: string) => void;
  /** Ausente enquanto ele trabalha, ou sem pasta para trabalhar. */
  onFazer?: () => void;
  /** Sem pasta nenhuma: "Fazer agora" espera a pasta e explica. */
  semPasta?: boolean;
  /** Ausente sem uma pasta aberta. */
  onTerminal?: () => void;
  onExportar: () => void;
  onExcluido: () => void;
};

function Configurar({ bot, onStatus, onFazer, semPasta, onTerminal, onExportar, onExcluido }: ConfigurarProps) {
  const contas = useContas();
  const [c, setC] = useRascunho(
    bot.config,
    (v) => salvarConfig(bot.id, { ...v, nome: v.nome.trim() || "Bot" }),
    (e) => onStatus(`Não salvei o bot: ${e}`),
  );
  const [skills, setSkills] = useState<string[]>([]);
  useEffect(() => {
    listarSkills()
      .then(([, l]) => setSkills(l.map((s) => s.nome)))
      .catch(() => {});
  }, []);
  // Uma skill dele no lugar de uma da Ignis já está ligada: não é de escolher.
  const escolhiveis = bot.ide ? skills.filter((s) => !trocadaPeloUsuario(s, SKILLS_DA_IGNIS)) : skills;
  const [navegador, setNavegador] = useState({ nome: "", falta: "" });
  useEffect(() => void estadoDoNavegador().then(setNavegador), []);
  const entrarNosSites = () =>
    abrirNavegador(bot.id).then(
      () => onStatus("Entre nos sites e feche a janela quando terminar."),
      (e) => onStatus(String(e)),
    );
  const notaNavegador =
    c.acesso !== "tudo"
      ? "Só no Automático."
      : navegador.falta || `Um ${navegador.nome || "navegador"} só dele, com clique, teclado e mouse. Entre uma vez nos sites que ele vai usar; o login fica guardado.`;
  const [computador, setComputador] = useState("");
  useEffect(() => void esteComputador().then(setComputador).catch(() => {}), []);
  const noutro = c.gatilho !== "manual" && !!c.computador && !!computador && c.computador !== computador;
  const notaGatilho =
    c.gatilho === "manual"
      ? undefined
      : noutro
        ? // "outro": chegou pela conta sem dizer de qual computador é, e aqui ele não dispara sozinho.
          c.computador === "outro"
          ? "Roda sozinho em outro computador."
          : `Roda sozinho no computador ${c.computador}.`
        : "Só neste computador e com o IGNIS aberto. Um horário perdido ainda roda em até 4 horas.";
  const mudar = (parte: Partial<Config>) => setC({ ...c, ...parte });

  const escolherPasta = async () => {
    const p = await open({ directory: true });
    if (typeof p === "string") mudar({ pasta: p.replace(/\\/g, "/"), origem: "" });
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
      <div className="bots-campos">
        {!bot.ide && <Campo rotulo="Nome" value={c.nome} maxLength={60} onChange={(e) => mudar({ nome: e.target.value })} />}
        <Campo rotulo="Papel" value={c.papel} maxLength={60} placeholder="ex.: Desenvolvedor" onChange={(e) => mudar({ papel: e.target.value })} />
        {!bot.ide && <Campo rotulo="Projeto" value={c.grupo} maxLength={60} placeholder="ex.: Siscad" onChange={(e) => mudar({ grupo: e.target.value })} />}
      </div>
      <Campo
        multilinha
        rotulo="Função"
        rows={8}
        value={c.funcao}
        placeholder="O que ele faz, o que deve olhar e como deve responder."
        onChange={(e) => mudar({ funcao: e.target.value })}
      />
      <div>
        {bot.ide ? (
          <Linha nome="Assistente do IGNIS" nota="Vem com o IGNIS: fica sempre no alto e comanda os bots de todos os projetos. Cada tarefa que ela passa gasta do seu plano." />
        ) : (
          <>
            <Linha
              nome="Coordena outros bots"
              nota={
                c.coordena
                  ? `Cria bots e passa tarefas ${c.grupo ? `para os do projeto ${c.grupo}` : "para todos"}. Cada tarefa gasta do seu plano.`
                  : "Cria bots e passa tarefas para eles."
              }
            >
              <input
                type="checkbox"
                className="config-liga"
                aria-label="Coordena outros bots"
                checked={c.coordena}
                onChange={(e) => mudar({ coordena: e.target.checked })}
              />
            </Linha>
            <Linha nome="Fixar no alto da lista">
              <input
                type="checkbox"
                className="config-liga"
                aria-label="Fixar no alto da lista"
                checked={c.fixado}
                onChange={(e) => mudar({ fixado: e.target.checked })}
              />
            </Linha>
          </>
        )}
        <Linha nome="Quando roda" nota={notaGatilho}>
          <span className="bots-controles">
            <Escolha nome="Quando roda" valor={c.gatilho} itens={[...GATILHOS]} onMudar={(v) => mudar({ gatilho: v as Config["gatilho"], computador: v === "manual" ? "" : computador })} />
            {noutro && (
              <Botao tamanho="p" onClick={() => mudar({ computador })}>
                Passar para este
              </Botao>
            )}
            {(c.gatilho === "todo-dia" || c.gatilho === "dias-uteis") && (
              <input type="time" className="seletor" aria-label="Hora" value={c.hora} onChange={(e) => e.target.value && mudar({ hora: e.target.value })} />
            )}
            {c.gatilho === "horas" && (
              <Escolha
                nome="Intervalo"
                valor={String(c.cada)}
                itens={HORAS.map((h) => ({ id: String(h), nome: `${h} h` }))}
                onMudar={(v) => mudar({ cada: Number(v) })}
              />
            )}
          </span>
        </Linha>
        <Linha nome="Fazer a função agora" nota="Sem esperar a hora marcada. A resposta aparece na conversa.">
          <Botao
            tamanho="p"
            desativado={!onFazer || !c.funcao.trim()}
            dica={semPasta ? "Abra uma pasta ou escolha a pasta do bot" : undefined}
            onClick={onFazer}
          >
            Fazer agora
          </Botao>
        </Linha>
        <Linha nome="Continuar num terminal" nota="A mesma conversa no Claude Code, onde ele pede sua confirmação a cada ação.">
          <Botao tamanho="p" desativado={!onTerminal} dica={onTerminal ? undefined : inativo(bot) || "Abra uma pasta primeiro"} onClick={onTerminal}>
            Abrir no terminal
          </Botao>
        </Linha>
        <Linha nome="O que pode fazer" nota={c.acesso === "tudo" ? NOTA_ACESSO.tudo : `${NOTA_ACESSO[c.acesso]} Commit, push e PR ficam bloqueados.`}>
          <Escolha nome="O que pode fazer" valor={c.acesso} itens={[...ACESSOS]} onMudar={(v) => mudar({ acesso: v as Config["acesso"] })} />
        </Linha>
        <Linha nome="Navegador" nota={notaNavegador}>
          <span className="bots-controles">
            {c.navegador && c.acesso === "tudo" && !navegador.falta && (
              <Botao tamanho="p" onClick={entrarNosSites}>
                Entrar nos sites
              </Botao>
            )}
            <input type="checkbox" className="config-liga" aria-label="Navegador" checked={c.navegador} onChange={(e) => mudar({ navegador: e.target.checked })} />
          </span>
        </Linha>
        <Linha nome="Pasta" nota={c.pasta || "A que estiver aberta no IGNIS"}>
          <span className="bots-controles">
            {c.pasta && (
              <Botao tamanho="p" variante="fantasma" onClick={() => mudar({ pasta: "", origem: "" })}>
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
        {varias(contas) && (
          <Linha nome="Conta do Claude" nota={notaDaContaDoBot(contas, bot.id)}>
            <Escolha
              nome="Conta do Claude"
              valor={contaFixa(contas, bot.id)}
              itens={itensDeConta(contas)}
              onMudar={(conta) => void fixarContaDoBot(bot.id, conta).catch((e) => onStatus(`Não salvei a conta: ${e}`))}
            />
          </Linha>
        )}
        <Linha nome="Rosto">
          <span className="bots-rostos">
            {TIPOS.map((tipo) => (
              // Clicar no tipo que já vale não regrava a forma salva.
              <button key={tipo} type="button" aria-label={`Engrenagem ${tipo}`} aria-pressed={tipoDaForma(c.forma) === tipo} onClick={() => tipoDaForma(c.forma) !== tipo && mudar({ forma: formaDoTipo(tipo) })}>
                <Engrenagem tipo={tipo} cor={c.cor} tamanho={24} />
              </button>
            ))}
            {Array.from({ length: CORES }, (_, cor) => (
              <button key={cor} type="button" aria-label={`Cor ${cor + 1}`} aria-pressed={c.cor === cor} onClick={() => mudar({ cor })}>
                <i style={{ background: `var(--lane-${cor})` }} />
              </button>
            ))}
          </span>
        </Linha>
        <Linha
          nome="Continuar a conversa nos horários"
          nota="Quando roda sozinho, ele lembra do que foi dito, mas gasta mais do plano. A memória vai junto dos dois jeitos."
        >
          <input
            type="checkbox"
            className="config-liga"
            aria-label="Continuar a conversa nos horários"
            checked={c.retomar}
            onChange={(e) => mudar({ retomar: e.target.checked })}
          />
        </Linha>
        {bot.ide && (
          <Linha nome="Skills que vêm com ela" nota="Sempre ligadas. Para mudar uma, crie a sua com o mesmo nome em Configurações > Skills.">
            <ul className="bots-prontas">
              {SKILLS_DA_IGNIS.map((s) => (
                <li key={s.nome}>
                  {s.nome}
                  <small>{trocadaPeloUsuario(s.nome, skills.map((nome) => ({ nome }))) ? "Trocada pela sua." : s.resumo}</small>
                </li>
              ))}
            </ul>
          </Linha>
        )}
        {escolhiveis.length > 0 && (
          <Linha nome={bot.ide ? "Suas skills" : "Skills"}>
            <span className="bots-skills">
              {escolhiveis.map((s) => (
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
        <Botao dica="Um arquivo .md com a função, a configuração e a memória" onClick={onExportar}>
          Exportar bot
        </Botao>
        {!bot.ide && (
          <Botao variante="perigo" onClick={excluir}>
            Excluir bot
          </Botao>
        )}
      </div>
    </>
  );
}
