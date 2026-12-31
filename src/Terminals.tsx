import { useEffect, useLayoutEffect, useRef, useState, type KeyboardEvent as ReactKeyboardEvent } from "react";
import { isMac, ultimoNome } from "./platform";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import { FitAddon } from "@xterm/addon-fit";
import "@xterm/xterm/css/xterm.css";
import { saiuComErro, subscribeTerm, ultimaSaidaDe } from "./terminalBus";
import { currentTheme, subscribeTheme, terminalTheme } from "./themes";
import { isShell, sessionName } from "./claudeOptions";
import { BarraContexto } from "./BarraContexto";
import { anotarTeclas } from "./contexto";
import { useContextos, type Contexto } from "./useContextos";
import { ouvirPreferencias, preferencias } from "./preferencias";
import { ModelPicker } from "./ModelPicker";
import { Botao, BotaoIcone, BotaoNovaJanela, Dica, Icone, Losango } from "./ui";
import { estadoNoTerminal, textoDoEstado, type Estado } from "./rosto";
import "./Terminais.css";

export type TermInfo = {
  id: string;
  model: string;
  effort: string;
  ended: boolean;
  /** Pasta em que o processo roda (a que estava aberta quando ele nasceu). */
  pasta: string;
  /** Reabertura em andamento. */
  reabrindo?: boolean;
  /** Comando do projeto digitado ao abrir. */
  comando?: string;
  /** Terminal de um bot. */
  bot?: { id: string; nome: string; sessao: string | null };
  /** Nome dado pelo agente que abriu o terminal. */
  nome?: string;
  /** Por que a última reabertura falhou. */
  erro?: string;
};

/** Nome do terminal na aba e no cabeçalho, com a pasta quando não é a que está aberta. */
export function nomeDo(s: TermInfo, pastaAtual: string | null): string {
  if (s.bot) return s.bot.nome;
  const nome = s.nome ?? s.comando ?? sessionName(s.model);
  return s.pasta === pastaAtual ? nome : `${nome} · ${ultimoNome(s.pasta)}`;
}

/** O processo roda fora da pasta aberta (ela foi trocada depois)? */
const foraDaPasta = (s: TermInfo, pastaAtual: string | null) => !s.bot && s.pasta !== pastaAtual && !s.pasta.startsWith(`${pastaAtual}/`);

/** As telas montadas nesta janela, para um agente poder ler o que outro está vendo. */
const telas = new Map<string, Terminal>();

/** O texto das últimas linhas do terminal. `null` se ele não está nesta janela. */
export function telaDe(id: string, linhas: number): string | null {
  const buffer = telas.get(id)?.buffer.active;
  if (!buffer) return null;
  const texto: string[] = [];
  for (let i = 0; i < buffer.length; i++) texto.push(buffer.getLine(i)?.translateToString(true) ?? "");
  while (texto.length && !texto[texto.length - 1]) texto.pop();
  return texto.slice(-linhas).join("\n");
}

export function TerminalPane({ id, active }: { id: string; active: boolean }) {
  const hostRef = useRef<HTMLDivElement>(null);
  const termRef = useRef<Terminal | null>(null);

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    const term = new Terminal({
      cursorBlink: preferencias().termPiscar,
      fontFamily: 'ui-monospace, Menlo, "SF Mono", "Cascadia Mono", Consolas, monospace',
      fontSize: preferencias().termFonte,
      scrollback: preferencias().termLinhas,
      windowsPty: navigator.userAgent.includes("Windows") ? { backend: "conpty" } : undefined,
      theme: terminalTheme(currentTheme().colors),
    });
    const unsubTheme = subscribeTheme(() => {
      term.options.theme = terminalTheme(currentTheme().colors);
    });
    const fit = new FitAddon();
    term.loadAddon(fit);

    // Fora do Mac, Ctrl+V cola e Ctrl+C copia quando há texto selecionado.
    // Sem seleção, Ctrl+C continua interrompendo o processo.
    term.attachCustomKeyEventHandler((e) => {
      if (isMac || e.type !== "keydown" || !e.ctrlKey || e.altKey || e.metaKey) return true;
      const key = e.key.toLowerCase();
      if (key === "v") return false;
      if (key === "c" && term.hasSelection()) {
        e.preventDefault();
        navigator.clipboard.writeText(term.getSelection()).catch(() => {});
        term.clearSelection();
        return false;
      }
      return true;
    });
    term.open(host);
    termRef.current = term;
    telas.set(id, term);

    // A barra do terminal fica à vista enquanto houver histórico acima da tela. O xterm some
    // com ela sozinho e as classes dele não servem de sinal, então quem marca é esta classe,
    // conferida a cada desenho, rolagem, mudança de tamanho e troca de buffer. No buffer
    // alternativo (vim, less) não há o que rolar e a barra não aparece.
    const verRolagem = () => {
      const b = term.buffer.active;
      host.classList.toggle("term-rolavel", b.type === "normal" && b.baseY > 0);
    };
    const desenhou = term.onRender(verRolagem);
    const rolou = term.onScroll(verRolagem);
    const mudouTamanho = term.onResize(verRolagem);
    const trocouBuffer = term.buffer.onBufferChange(verRolagem);
    verRolagem();

    const unsub = subscribeTerm(id, {
      data: (bytes) => term.write(bytes),
      exit: () => term.write("\r\n\x1b[90m[sessão encerrada]\x1b[0m\r\n"),
    });

    const input = term.onData((data) => {
      anotarTeclas(id, data);
      invoke("term_write", { id, data }).catch(() => {});
    });

    // Ajusta o tamanho do terminal quando a área muda (janela, painel, aba escondida).
    const sync = () => {
      if (host.offsetWidth === 0 || host.offsetHeight === 0) return;
      try {
        fit.fit();
      } catch {
        return;
      }
      invoke("term_resize", { id, cols: term.cols, rows: term.rows }).catch(() => {});
    };
    const observer = new ResizeObserver(sync);
    observer.observe(host);
    sync();
    const unsubPrefs = ouvirPreferencias(() => {
      const p = preferencias();
      Object.assign(term.options, { cursorBlink: p.termPiscar, fontSize: p.termFonte, scrollback: p.termLinhas });
      sync();
    });

    return () => {
      observer.disconnect();
      unsubPrefs();
      unsubTheme();
      desenhou.dispose();
      rolou.dispose();
      mudouTamanho.dispose();
      trocouBuffer.dispose();
      input.dispose();
      unsub();
      term.dispose();
      termRef.current = null;
      telas.delete(id);
    };
  }, [id]);

  useEffect(() => {
    if (active) termRef.current?.focus();
  }, [active]);

  return <div className="term-host" ref={hostRef} />;
}

type SurfaceProps = {
  sessions: TermInfo[];
  activeId: string | null;
  onSelect: (id: string) => void;
  onAdd: () => void;
  /** Leva os terminais para a janela só deles. Ausente quando já se está nela. */
  onNovaJanela?: () => void;
  onClose: (id: string) => void;
  onChangeModel: (id: string, model: string) => void;
  onChangeEffort: (id: string, effort: string) => void;
  onOpenSimples: () => void;
  onReopen: (id: string) => void;
  onStatus: (msg: string) => void;
  pastaAtual: string | null;
};

/* ----- Estado de cada terminal (design v2, itens 2 e 3) ----- */

/** Depois de saída recente (ms), o terminal ainda conta como trabalhando. */
const ATIVO_MS = 3000;
/** Quanto tempo o losango fica "concluido" depois de voltar a ficar parado. */
const CONCLUIDO_MS = 4000;
/** Intervalo de atualização do estado. */
const TICK_MS = 500;

/** Estado de cada terminal, recalculado a cada 500 ms. Só atualiza a tela quando algo muda de fato. */
function useEstados(sessions: TermInfo[]): Record<string, Estado> {
  const [estados, setEstados] = useState<Record<string, Estado>>({});
  const sessoesRef = useRef(sessions);
  const anteriorRef = useRef<Record<string, Estado>>({});
  const concluidoAteRef = useRef<Record<string, number>>({});

  useEffect(() => {
    sessoesRef.current = sessions;
  }, [sessions]);

  useEffect(() => {
    const tick = () => {
      const agora = Date.now();
      const proximo: Record<string, Estado> = {};

      for (const s of sessoesRef.current) {
        let estado: Estado;
        if (s.ended) {
          estado = s.erro || saiuComErro(s.id) ? "erro" : "parado";
        } else if (agora - ultimaSaidaDe(s.id) < ATIVO_MS) {
          estado = "trabalhando";
        } else {
          // Acabou de parar: mostra "concluido" por alguns segundos.
          if (anteriorRef.current[s.id] === "trabalhando") {
            concluidoAteRef.current[s.id] = agora + CONCLUIDO_MS;
          }
          estado = (concluidoAteRef.current[s.id] ?? 0) > agora ? "concluido" : "parado";
        }
        proximo[s.id] = estado;
      }

      anteriorRef.current = proximo;
      setEstados((antes) => (JSON.stringify(antes) === JSON.stringify(proximo) ? antes : proximo));
    };

    tick();
    const id = setInterval(tick, TICK_MS);
    return () => clearInterval(id);
  }, []);

  return estados;
}


/** Faixa sob o cabeçalho: terminal rodando em outra pasta (M8) e sessão encerrada, com reabrir (B5). */
function AvisoPainel({ s, pastaAtual, onReopen }: { s: TermInfo; pastaAtual: string | null; onReopen: (id: string) => void }) {
  const outra = foraDaPasta(s, pastaAtual);
  if (!outra && !s.ended) return null;
  const texto = !outra
    ? "Sessão encerrada."
    : `${s.ended ? "Encerrado. Rodava" : "Rodando"} em outra pasta: ${ultimoNome(s.pasta)}`;
  return (
    <div className="term-aviso">
      {s.erro ? (
        // O motivo da falha aparece inteiro, quebrando linha.
        <span className="term-aviso-texto erro ui-nota-erro" role="alert">
          Não reabriu: {s.erro}
        </span>
      ) : (
        <span className="term-aviso-texto">
          <Dica texto={outra ? `${texto}\n${s.pasta}` : texto} focavel bloco>
            <span className="ui-corte">{texto}</span>
          </Dica>
        </span>
      )}
      {s.ended && (
        <Botao tamanho="p" desativado={s.reabrindo} onClick={() => onReopen(s.id)}>
          {s.reabrindo ? "Reabrindo…" : outra ? "Reabrir aqui" : "Reabrir"}
        </Botao>
      )}
    </div>
  );
}

/** Estado vazio (tela 09): o losango, o texto e as duas ações. */
function TerminalVazio({ onNovo, onSimples, onNovaJanela }: { onNovo: () => void; onSimples: () => void; onNovaJanela?: () => void }) {
  return (
    <div className="term-vazio">
      {/* Só enfeite: o título e o texto abaixo já dizem que não há terminal nenhum. */}
      <Losango estado="dormindo" tamanho={96} rotulo="" />
      <h2 className="ui-titulo">Nenhum terminal aberto</h2>
      <p>Abra o Claude Code ou um terminal simples.</p>
      <div className="term-vazio-acoes">
        <Botao variante="primario" tamanho="g" onClick={onNovo}>
          Novo terminal
        </Botao>
        <Botao tamanho="g" onClick={onSimples}>
          Terminal simples
        </Botao>
        {onNovaJanela && (
          <Botao tamanho="g" icone={<Icone nome="abrir-externo" />} onClick={onNovaJanela}>
            Abrir em outra janela
          </Botao>
        )}
      </div>
    </div>
  );
}

/** Conteúdo do cabeçalho de um painel: losango, bolinha de estado, nome, seletor (Claude) e fechar. */
function CabecalhoPainel({
  s,
  nome: name,
  estado,
  contexto,
  onChangeModel,
  onChangeEffort,
  onClose,
}: {
  s: TermInfo;
  nome: string;
  estado: Estado;
  contexto?: Contexto;
  onChangeModel: (id: string, model: string) => void;
  onChangeEffort: (id: string, effort: string) => void;
  onClose: (id: string) => void;
}) {
  // A bolinha ao lado é só cor: o estado em palavras só chega pelo losango.
  const estadoAqui = estadoNoTerminal(estado, s.ended);
  return (
    <>
      <Losango estado={estadoAqui} tamanho={24} rotulo={textoDoEstado(estadoAqui, "terminal")} />
      <span className={`estado-dot ${estado}`} aria-hidden="true" />
      <span className="term-pane-nome">
        <Dica texto={name} soCortado focavel bloco>
          <span className="term-pane-title ui-corte">{name}</span>
        </Dica>
      </span>
      {contexto && <BarraContexto {...contexto} />}
      {!isShell(s.model) && (
        <ModelPicker
          key={s.id}
          model={s.model}
          effort={s.effort}
          onModel={(model) => onChangeModel(s.id, model)}
          onEffort={(effort) => onChangeEffort(s.id, effort)}
        />
      )}
      <BotaoIcone
        tamanho="p"
        rotulo={`Fechar ${name}`}
        icone={<Icone nome="fechar" />}
        onClick={(e) => {
          e.stopPropagation();
          onClose(s.id);
        }}
      />
    </>
  );
}

/** O lado do losango na aba. A régua usa a mesma medida, para medir o mesmo que se vê. */
const LOSANGO_DA_ABA = 20;

/**
 * Abas dos terminais, na linguagem do menu principal (pílula de 40 px, ativa afundada).
 * Os nomes nunca cortam: sem espaço, as abas paradas ficam só com o losango (nome na Dica).
 */
function AbasTerminais({
  abas,
  visivelId,
  estados,
  pastaAtual,
  onEscolher,
  onClose,
}: {
  pastaAtual: string | null;
  abas: TermInfo[];
  visivelId: string | null;
  estados: Record<string, Estado>;
  onEscolher: (id: string) => void;
  onClose: (id: string) => void;
}) {
  const caixa = useRef<HTMLDivElement>(null);
  const regua = useRef<HTMLDivElement>(null);
  const lista = useRef<HTMLDivElement>(null);
  const [compacta, setCompacta] = useState(false);
  const chave = abas.map((s) => nomeDo(s, pastaAtual)).join("|");

  // A régua invisível tem as abas completas: diz se os nomes cabem sem depender do que está na tela.
  useLayoutEffect(() => {
    const el = caixa.current;
    if (!el) return;
    const medir = () => {
      if (el.clientWidth > 0) setCompacta((regua.current?.offsetWidth ?? 0) > el.clientWidth);
    };
    medir();
    const observador = new ResizeObserver(medir);
    observador.observe(el);
    return () => observador.disconnect();
  }, [chave]);

  // Com muitas abas a pílula rola; a ativa fica sempre à vista.
  useEffect(() => {
    lista.current?.querySelector('[aria-selected="true"]')?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [visivelId, compacta]);

  const teclas = (e: ReactKeyboardEvent) => {
    if (!(e.target as HTMLElement).matches('[role="tab"]')) return;
    const atual = abas.findIndex((s) => s.id === visivelId);
    let proximo: number;
    if (e.key === "ArrowRight") proximo = (atual + 1) % abas.length;
    else if (e.key === "ArrowLeft") proximo = (atual - 1 + abas.length) % abas.length;
    else if (e.key === "Home") proximo = 0;
    else if (e.key === "End") proximo = abas.length - 1;
    else return;
    e.preventDefault();
    onEscolher(abas[proximo].id);
    lista.current?.querySelectorAll<HTMLElement>('[role="tab"]')[proximo]?.focus();
  };

  return (
    <div ref={caixa} className="term-abas-caixa">
      <div className="term-abas-reguas" aria-hidden="true">
        <div ref={regua} className="term-abas term-abas-regua">
          {abas.map((s) => (
            <span key={s.id} className="term-aba">
              <span className="term-aba-nome">
                {/* Régua invisível, só para medir: no lugar do losango vai um vão do mesmo
                    tamanho, para a peça 3D não gastar desenho onde ninguém a vê. */}
                <span style={{ flex: "none", width: LOSANGO_DA_ABA }} />
                <span>{nomeDo(s, pastaAtual)}</span>
              </span>
              <span className="term-aba-fechar" />
            </span>
          ))}
        </div>
      </div>
      {abas.length > 0 && (
        <div ref={lista} className="term-abas" role="tablist" aria-label="Terminais" onKeyDown={teclas}>
          {abas.map((s) => {
            const name = nomeDo(s, pastaAtual);
            const ativa = s.id === visivelId;
            const soIcone = compacta && !ativa;
            const estadoAqui = estadoNoTerminal(estados[s.id] ?? "parado", s.ended);
            const oQueFaz = textoDoEstado(estadoAqui, "terminal");
            // O `aria-label` do botão cobre o que está dentro dele, então o estado entra aqui, por
            // escrito, e na dica — assim ele chega a quem não vê a figura e a quem passa o mouse.
            const dica = foraDaPasta(s, pastaAtual) ? `${name}\nRodando em ${s.pasta}\n${oQueFaz}` : soIcone ? `${name}\n${oQueFaz}` : oQueFaz;
            return (
              <span key={s.id} role="presentation" className={`term-aba${ativa ? " ativa" : ""}`}>
                <Dica texto={dica}>
                  <button
                    type="button"
                    role="tab"
                    aria-selected={ativa}
                    aria-label={`${name} · ${oQueFaz}`}
                    tabIndex={ativa ? 0 : -1}
                    className="term-aba-nome"
                    onClick={() => onEscolher(s.id)}
                  >
                    <Losango estado={estadoAqui} tamanho={LOSANGO_DA_ABA} rotulo="" />
                    {!soIcone && <span>{name}</span>}
                  </button>
                </Dica>
                {!soIcone && (
                  <button type="button" className="term-aba-fechar" aria-label={`Fechar ${name}`} onClick={() => onClose(s.id)}>
                    <Icone nome="fechar" />
                  </button>
                )}
              </span>
            );
          })}
        </div>
      )}
    </div>
  );
}

/** Abas (uma por terminal) e, abaixo delas, um terminal por vez. */
export function TerminalSurface({
  sessions,
  activeId,
  onSelect,
  onAdd,
  onNovaJanela,
  onClose,
  onChangeModel,
  onChangeEffort,
  onOpenSimples,
  onReopen,
  onStatus,
  pastaAtual,
}: SurfaceProps) {
  const estados = useEstados(sessions);
  const contextos = useContextos(sessions, onStatus);
  // Um terminal visível por vez: o da aba ativa (ou o primeiro, se nenhum estiver ativo).
  const visivelId = (sessions.find((s) => s.id === activeId) ?? sessions[0])?.id ?? null;

  return (
    <div className="term-surface">
      <div className="term-bar">
        <AbasTerminais
          abas={sessions}
          visivelId={visivelId}
          estados={estados}
          pastaAtual={pastaAtual}
          onEscolher={onSelect}
          onClose={onClose}
        />
        <BotaoIcone rotulo="Novo terminal" icone={<Icone nome="mais" />} onClick={onAdd} />
        <BotaoNovaJanela rotulo="Levar para outra janela" tamanho="m" onClick={onNovaJanela} />
      </div>
      <div className="term-body">
        {sessions.length === 0 && <TerminalVazio onNovo={onAdd} onSimples={onOpenSimples} onNovaJanela={onNovaJanela} />}

        {/* Todos os terminais ficam montados (o xterm guarda a tela); só o visível aparece. */}
        {sessions.length > 0 && (
          <div className="term-row">
            {sessions.map((s) => {
              const visivel = s.id === visivelId;
              return (
                <section
                  key={s.id}
                  className={`term-pane ${visivel ? "active" : ""}`}
                  aria-label={nomeDo(s, pastaAtual)}
                  style={visivel ? undefined : { display: "none" }}
                  onMouseDown={() => onSelect(s.id)}
                >
                  <header className="term-pane-head">
                    <CabecalhoPainel
                      s={s}
                      nome={nomeDo(s, pastaAtual)}
                      estado={estados[s.id] ?? "parado"}
                      contexto={contextos[s.id]}
                      onChangeModel={onChangeModel}
                      onChangeEffort={onChangeEffort}
                      onClose={onClose}
                    />
                  </header>
                  <AvisoPainel s={s} pastaAtual={pastaAtual} onReopen={onReopen} />
                  <div className="term-slot">
                    <TerminalPane id={s.id} active={visivel} />
                  </div>
                </section>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
}
