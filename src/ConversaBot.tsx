import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ACESSOS, PARADO, gravarAnexo, inativo, pararBot, restaurarBot, salvarConfig, sessaoDe, useBots, type Acesso, type Bot, type Execucao } from "./robos";
import type { Remetente } from "./fila";
import { FilaNaTela } from "./FilaNaTela";
import { RostoDoBot } from "./RostoDoBot";
import { BotInativo } from "./BotInativo";
import { BotSemPasta } from "./BotSemPasta";
import { semPastaParaTrabalhar } from "./semPasta";
import { Marcado } from "./Marcado";
import { tempoRelativo } from "./tempo";
import { separarAnexos, TIPOS_ACEITOS } from "./anexos";
import { anexar, enviarRascunho, mudarRascunho, podeSair, useRascunhoDoBot } from "./rascunhos";
import { AnexosDaMensagem, Miniaturas, useColarESoltar } from "./AnexosNaTela";
import { Botao, BotaoDeArquivo, BotaoIcone, Icone } from "./ui";
import { ContinuarEmOutraConta } from "./ContasNaTela";
import { limiteDoPlano, textoDoLimite } from "./limiteDoPlano";
import { BotaoRelatar } from "./RelatarErro";
import "./ConversaBot.css";

export type Rodando = ReturnType<typeof useBots>["rodando"][string] | undefined;
export const andamento = (r: NonNullable<Rodando>) => (r.esperando ? `Esperando ${r.esperando}…` : "Trabalhando…");

const duracao = (ms: number) => (ms < 60_000 ? `${Math.max(1, Math.round(ms / 1000))} s` : `${Math.round(ms / 60_000)} min`);

type Props = {
  bot: Bot;
  /** Pasta aberta no IGNIS. */
  root: string | null;
  rodando: Rodando;
  /** Manda a mensagem (ocupado, vai para a fila); vazia faz a função dele. Resolve em `null` quando o bot não a aceitou. */
  onEnviar: (texto: string, de?: Remetente) => Promise<unknown>;
  onStatus: (msg: string) => void;
  /** Abre uma pasta no IGNIS. Ausente na janela separada dos bots. */
  onAbrirPasta?: () => void;
};

/** A conversa com um bot: as mensagens no meio, da mais antiga para a mais nova, e o campo embaixo. */
export function ConversaBot({ bot, root, rodando, onEnviar, onStatus, onAbrirPasta }: Props) {
  const { historico, config } = bot;
  const parado = inativo(bot) !== "";
  // Sem pasta nenhuma ele não tem onde trabalhar: o campo escreve e guarda, o envio espera a pasta.
  const semPasta = semPastaParaTrabalhar(root, config.pasta, parado);
  const avisoId = `bot-sem-pasta-${bot.id}`;
  const rolagem = useRef<HTMLDivElement>(null);
  const ultima = historico[0];
  const { area, soltando } = useColarESoltar(bot.id, !parado);
  useLayoutEffect(() => {
    const el = rolagem.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [ultima?.em, !!rodando]);

  // Quem estava no fim continua no fim quando a área encolhe (painel do navegador, campo com mais linhas).
  useEffect(() => {
    const el = rolagem.current!;
    let altura = el.clientHeight;
    const o = new ResizeObserver(() => {
      const estavaNoFim = el.scrollHeight - el.scrollTop - altura < 80;
      altura = el.clientHeight;
      if (estavaNoFim) el.scrollTop = el.scrollHeight;
    });
    o.observe(el);
    return () => o.disconnect();
  }, []);

  // Um recado de bot tentado de novo continua sendo do bot: não vira pedido do usuário.
  const tentar = (e: Execucao) => void onEnviar(e.pedido ?? "", e.de);
  const liberar = async (e: Execucao) => {
    try {
      await salvarConfig(bot.id, { ...config, acesso: ACESSOS[0].id });
      tentar(e);
    } catch (erro) {
      onStatus(`Não liberei: ${erro}`);
    }
  };

  return (
    <div className={`conversa${soltando ? " soltando" : ""}`} {...area}>
      <div className="conversa-rolagem" ref={rolagem}>
        <div className="conversa-meio">
          {!ultima && !rodando && (
            <div className="conversa-vazia">
              {/* Só enfeite: a frase ao lado já diz quem é o bot e que a vez é sua. */}
              <RostoDoBot bot={bot} tamanho={56} rotulo="" />
              <p className="muted">{config.papel ? `${config.nome}, ${config.papel.toLowerCase()}.` : config.nome} O que você precisa?</p>
              {!bot.ide && config.funcao.trim() && !parado && !semPasta && <Botao onClick={() => void onEnviar("")}>Fazer a função dele agora</Botao>}
            </div>
          )}
          {[...historico].reverse().map((e, i) => (
            <Troca
              key={e.em}
              bot={bot}
              e={e}
              separar={!!e.nova && i > 0}
              onTentar={e === ultima && !e.ok && !rodando && !parado && !semPasta ? () => tentar(e) : undefined}
              onLiberar={e === ultima && !rodando && !parado && !semPasta && config.acesso !== ACESSOS[0].id ? () => void liberar(e) : undefined}
              onStatus={onStatus}
            />
          ))}
          {rodando ? (
            <>
              <Minha pedido={rodando.pedido} gatilho={rodando.gatilho} de={rodando.de} />
              <Andamento rodando={rodando} />
            </>
          ) : (
            ultima && !sessaoDe(bot) && <Divisoria />
          )}
        </div>
      </div>
      <FilaNaTela bot={bot} semPasta={semPasta} onStatus={onStatus} />
      {parado ? (
        <BotInativo bot={bot} root={root} onStatus={onStatus} />
      ) : (
        <>
          {semPasta && <BotSemPasta bot={bot} id={avisoId} onAbrirPasta={onAbrirPasta} onStatus={onStatus} />}
          <Compositor bot={bot} rodando={rodando} semPasta={semPasta} descricao={semPasta ? avisoId : undefined} onEnviar={onEnviar} onStatus={onStatus} />
        </>
      )}
    </div>
  );
}

const Divisoria = () => <p className="conversa-divisoria">Nova conversa</p>;

/** O lado de quem pediu: o texto do usuário, ou o que disparou. */
function Minha({ pedido, gatilho, de }: { pedido?: string; gatilho: string; de?: Remetente }) {
  if (!pedido) return <p className="conversa-gatilho">{gatilho === "manual" ? "Fazer a função" : gatilho}</p>;
  const { texto, caminhos } = separarAnexos(pedido);
  return (
    <div className={de ? "conversa-minha conversa-de-bot" : "conversa-minha"}>
      {de && <span className="conversa-remetente">de {de.nome}</span>}
      {texto && <p>{texto}</p>}
      {caminhos.length > 0 && <AnexosDaMensagem caminhos={caminhos} />}
    </div>
  );
}

/**
 * Por que a resposta não veio. O limite do plano sai em português, porque é o único erro que a
 * pessoa resolve sozinha ali mesmo; o inglês do Claude Code fica na dica, para conferir. Os
 * outros erros saem como vieram: mexer neles esconderia o que o programador precisa ler.
 */
function Parada({ e }: { e: Execucao }) {
  if (!limiteDoPlano(e.texto)) return <p className="bots-erro">{e.texto}</p>;
  return (
    <p className="bots-erro" title={e.texto}>
      {textoDoLimite(e.texto, e.em).conversa}
    </p>
  );
}

type TrocaProps = { bot: Bot; e: Execucao; separar: boolean; onTentar?: () => void; onLiberar?: () => void; onStatus: (m: string) => void };

/** Um pedido e a resposta dele. */
function Troca({ bot, e, separar, onTentar, onLiberar, onStatus }: TrocaProps) {
  const excluidos = e.passos?.filter((p) => p.desfazer) ?? [];
  const copiar = () =>
    navigator.clipboard.writeText(e.texto).then(
      () => onStatus("Resposta copiada."),
      () => onStatus("Não consegui copiar."),
    );
  const desfazer = (id: string) => restaurarBot(bot.id, e.em, id).catch((erro) => onStatus(`Não trouxe de volta: ${erro}`));
  return (
    <>
      {separar && <Divisoria />}
      <Minha pedido={e.pedido} gatilho={e.gatilho} de={e.de} />
      <article className="conversa-resposta">
        {e.passos && (
          <details className="conversa-equipe">
            <summary>Equipe: {[...new Set(e.passos.map((p) => p.quem))].join(", ")}</summary>
            <ul>
              {e.passos.map((p, n) => (
                <li key={n} className={p.ok ? "" : "bots-erro"}>
                  <b>{p.quem}</b> <span>{p.texto}</span>
                </li>
              ))}
            </ul>
          </details>
        )}
        {e.ok ? e.texto && <Marcado texto={e.texto} /> : <Parada e={e} />}
        {/* O limite do plano não é erro do IGNIS: não pede issue. */}
        {!e.ok && !e.texto.startsWith(PARADO) && !limiteDoPlano(e.texto) && (
          <p>
            <BotaoRelatar erro={e.texto} />
          </p>
        )}
        {e.interrompida && <p className="conversa-interrompida">Interrompido para atender uma mensagem urgente.</p>}
        {excluidos.map((p) => (
          <p key={p.desfazer} className="conversa-excluido">
            <span className="ui-corte">{p.quem} foi excluído.</span>
            <Botao tamanho="p" onClick={() => desfazer(p.desfazer!)}>
              Desfazer
            </Botao>
          </p>
        ))}
        {e.negados && (
          <details className="conversa-negados">
            <summary>{e.negados.length === 1 ? "1 ação foi barrada" : `${e.negados.length} ações foram barradas`}</summary>
            <ul>
              {e.negados.map((n) => (
                <li key={n}>{n}</li>
              ))}
            </ul>
          </details>
        )}
        <footer>
          <span>
            {tempoRelativo(new Date(e.em).toISOString())} · {duracao(e.ms)}
          </span>
          {e.ok && e.texto && <BotaoIcone rotulo="Copiar resposta" tamanho="p" icone={<Icone nome="duplicar" />} onClick={copiar} />}
          {e.negados && onLiberar && (
            <Botao tamanho="p" onClick={onLiberar}>
              Liberar tudo e tentar de novo
            </Botao>
          )}
          {/* Parou porque o plano acabou: dá para seguir na outra conta, com a mesma mensagem. */}
          {onTentar && <ContinuarEmOutraConta bot={bot.id} erro={e.texto} onTentar={onTentar} onStatus={onStatus} />}
          {onTentar && (
            <Botao tamanho="p" onClick={onTentar}>
              Tentar de novo
            </Botao>
          )}
        </footer>
      </article>
    </>
  );
}

function Andamento({ rodando }: { rodando: NonNullable<Rodando> }) {
  const [, setAgora] = useState(0);
  useEffect(() => {
    const t = window.setInterval(() => setAgora((n) => n + 1), 1000);
    return () => window.clearInterval(t);
  }, []);
  return (
    <p className="bots-rodando">
      <span role="status">{andamento(rodando)}</span> {duracao(Date.now() - rodando.desde)}
      {rodando.esperando && rodando.gatilho === "continuação" && ". Pode continuar conversando."}
    </p>
  );
}

type CompositorProps = Omit<Props, "root" | "onAbrirPasta"> & {
  /** Sem pasta para trabalhar: dá para escrever e anexar, mas não para enviar. */
  semPasta?: boolean;
  /** Id do aviso que explica por que o envio está parado. */
  descricao?: string;
};

function Compositor({ bot, rodando, semPasta, descricao, onEnviar, onStatus }: CompositorProps) {
  const rascunho = useRascunhoDoBot(bot.id);
  const { texto, anexos, aviso, enviando } = rascunho;
  const campo = useRef<HTMLTextAreaElement>(null);
  // Cresce com o texto até o limite do CSS.
  useLayoutEffect(() => {
    const el = campo.current!;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [texto]);
  useEffect(() => campo.current?.focus(), []);

  const podeEnviar = podeSair(rascunho) && !semPasta;
  const enviar = () => {
    if (!podeEnviar) return;
    void enviarRascunho(bot.id, {
      gravar: (nome, base64) => gravarAnexo(bot.id, nome, base64),
      enviar: onEnviar,
    });
  };

  return (
    <div className="compositor">
      {aviso && (
        <p className="compositor-aviso bots-erro" role="alert">
          {aviso}
        </p>
      )}
      <Miniaturas bot={bot.id} anexos={anexos} travado={enviando} />
      <textarea
        ref={campo}
        rows={1}
        aria-label={`Mensagem para ${bot.config.nome}`}
        aria-describedby={descricao}
        placeholder={`Mensagem para ${bot.config.nome}`}
        value={texto}
        readOnly={enviando}
        onChange={(e) => mudarRascunho(bot.id, { texto: e.target.value })}
        onKeyDown={(e) => {
          if (e.key !== "Enter" || e.shiftKey || e.nativeEvent.isComposing) return;
          // Sem pasta, o Enter não envia, não quebra a linha e não apaga nada: o texto fica esperando.
          e.preventDefault();
          if (semPasta) return;
          enviar();
        }}
      />
      <div className="compositor-pe">
        <BotaoDeArquivo rotulo="Anexar imagem" tamanho="p" desativado={enviando} icone={<Icone nome="anexo" />} aceita={TIPOS_ACEITOS.join(",")} onArquivos={(a) => void anexar(bot.id, a)} />
        <select
          className="seletor"
          aria-label="Permissão"
          value={bot.config.acesso}
          onChange={(e) => salvarConfig(bot.id, { ...bot.config, acesso: e.target.value as Acesso }).catch((erro) => onStatus(`Não salvei o bot: ${erro}`))}
        >
          {ACESSOS.map((a) => (
            <option key={a.id} value={a.id}>
              {a.nome}
            </option>
          ))}
        </select>
        <span className="espaco" />
        {rodando && <BotaoIcone className="compositor-enviar" rotulo="Parar" icone={<Icone nome="parar" className="compositor-parar" />} onClick={() => void pararBot(bot.id)} />}
        <BotaoIcone
          className="compositor-enviar"
          rotulo={rodando && !rodando.esperando ? "Pôr na fila" : "Enviar"}
          desativado={!podeEnviar}
          dica={semPasta ? "Abra uma pasta para enviar" : undefined}
          icone={<Icone nome="enviar" />}
          onClick={enviar}
        />
      </div>
    </div>
  );
}
