// O lugar único do que não terminou: o botão na barra de baixo e a lista, com Retomar, Descartar e Parar tudo.
import { useEffect, useRef, useState } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { separarAnexos } from "../anexos";
import { naJanelaPrincipal, noTauri } from "../janelas";
import { devolverNaFila, enviarAgora, inativo, marcarPergunta, pararBot, pararRetomados, retomarTravado, tirarMensagem, useBots } from "../robos";
import { tempoRelativo } from "../tempo";
import { Botao, Chip, Icone, Modal, TextoCortavel } from "../ui";
import { aoPedirConversa, aoPedirPendencias } from "./abrir";
import { idDoAviso } from "./avisos";
import { gravarAjustes, lerAjustes } from "./ajustes";
import { ehTravada, pendencias, type Pendencia } from "./pendencias";
import "./pendencias.css";

export function Pendencias({ onStatus, onAbrirBot }: { onStatus: (msg: string) => void; /** Mostra o bot, aqui ou na janela dele; termina quando o pedido chegou. */ onAbrirBot: (id: string) => unknown }) {
  const { bots, rodando } = useBots();
  const [aberto, setAberto] = useState(false);
  const [suspenso, setSuspenso] = useState(() => !!lerAjustes().suspenso);
  const [descartada, setDescartada] = useState<Pendencia>();
  const lista = pendencias((bots ?? []).map((b) => ({ id: b.id, nome: b.config.nome, inativo: !!inativo(b), estado: b.estado, rodando: rodando[b.id], ultimoPedido: b.historico[0]?.pedido })));
  // Com o vigia desligado nada é retomado, mas o que parou continua listado aqui.
  // Pergunta ou dúvida nova com o IGNIS fora da frente: chama atenção na barra de tarefas ou no Dock.
  const perguntas = lista.filter((p) => p.pergunta || p.rodando).length;
  const antes = useRef(0);
  useEffect(() => {
    if (perguntas > antes.current && !document.hasFocus() && naJanelaPrincipal && noTauri) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
    antes.current = perguntas;
  }, [perguntas]);
  // Os cartões de aviso pedem por aqui para abrir a lista ou a conversa do agente.
  useEffect(() => aoPedirPendencias(() => setAberto(true)), []);
  useEffect(() => aoPedirConversa(onAbrirBot), [onAbrirBot]);
  if (!lista.length && !suspenso && !aberto) return null;

  const falhou = (e: unknown) => onStatus(`Não mexi na pendência: ${e}`);
  const suspender = (sim: boolean) => {
    setSuspenso(!!gravarAjustes({ suspenso: sim }).suspenso);
    if (sim) void pararRetomados().catch(falhou);
  };
  const descartar = (p: Pendencia) => void (p.pergunta ? marcarPergunta(p.bot) : tirarMensagem(p.bot, p.item.id)).then(() => setDescartada(p), falhou);
  const desfazer = (p: Pendencia) => void (p.pergunta ? marcarPergunta(p.bot, p.pergunta) : devolverNaFila(p.bot, p.item)).then(() => setDescartada(undefined), falhou);
  // A lista só fecha depois de a conversa abrir: se o bot não apareceu, você continua com o botão à mão.
  // Responder mesmo é na conversa, então a pergunta segue pendente até você mandar a resposta.
  const responder = (p: Pendencia) =>
    void Promise.resolve(onAbrirBot(p.bot)).then(() => setAberto(false), falhou);

  const botoes = (p: Pendencia) =>
    p.rodando ? (
      <>
        <Botao tamanho="p" dica="Pode repetir o que já foi feito" onClick={() => void retomarTravado(p.bot).catch(falhou)}>
          Parar e retomar
        </Botao>
        <Botao tamanho="p" onClick={() => void pararBot(p.bot).catch(falhou)}>
          Parar
        </Botao>
      </>
    ) : (
      <>
        {p.pergunta ? (
          <Botao tamanho="p" onClick={() => responder(p)}>
            Responder
          </Botao>
        ) : (
          <Botao tamanho="p" desativado={!p.podeRetomar} dica={p.podeRetomar ? undefined : "Este agente não roda neste computador"} onClick={() => void enviarAgora(p.bot, p.item.id).catch(falhou)}>
            {/* Na fila parada pelo plano o texto manda clicar em "Enviar agora": o botão diz o mesmo. */}
            {p.motivo === "teto" ? "Enviar agora" : "Retomar"}
          </Botao>
        )}
        <Botao tamanho="p" onClick={() => descartar(p)}>
          Descartar
        </Botao>
      </>
    );

  return (
    <>
      <Botao tamanho="p" variante="fantasma" onClick={() => setAberto(true)}>
        {suspenso && !lista.length ? "Vigia parada" : suspenso ? `Vigia parada · ${lista.length}` : lista.length === 1 ? "1 pendência" : `${lista.length} pendências`}
      </Botao>
      {/* Suspenso, o caminho de volta é o "Religar" da faixa: no rodapé não há mais o que parar. */}
      <Modal
        aberto={aberto}
        titulo="Pendências"
        onFechar={() => {
          setAberto(false);
          setDescartada(undefined);
        }}
        rodape={
          suspenso ? undefined : (
            <Botao className="pend-parar-tudo" variante="perigo" onClick={() => suspender(true)}>
              Parar tudo
            </Botao>
          )
        }
      >
        {suspenso && (
          <p className="ui-nota">
            Retomadas suspensas: nada volta a rodar sozinho.{" "}
            <Botao tamanho="p" onClick={() => suspender(false)}>
              Religar
            </Botao>
          </p>
        )}
        {!lista.length && <p className="ui-nota">Nada pendente.</p>}
        <ul className="pend-lista">
          {lista.map((p) => (
            <li key={idDoAviso(p)} className={`pend-item${ehTravada(p.motivo) ? " pend-travada" : ""}`}>
              <span className="pend-alto">
                <Chip texto={p.rotulo} tom={p.tom} icone={ehTravada(p.motivo) ? <Icone nome="aviso" /> : undefined} />
                <span className="pend-titulo">
                  <TextoCortavel texto={separarAnexos(p.item.texto).texto || "Imagem"} />
                </span>
                <span className="pend-quando">{tempoRelativo(new Date(p.desde).toISOString())}</span>
              </span>
              <dl className="pend-campos">
                <dt>Responsável</dt>
                <dd>{p.responsavel}</dd>
                <dt>Pedido</dt>
                <dd>
                  <TextoCortavel texto={separarAnexos(p.item.texto).texto || "Imagem"} className="pend-duas" />
                </dd>
                <dt>Feito</dt>
                <dd>
                  <TextoCortavel texto={p.feito} className="pend-duas" />
                </dd>
                <dt>Falta</dt>
                <dd>
                  <TextoCortavel texto={p.falta} className="pend-duas pend-falta" />
                </dd>
              </dl>
              <span className="pend-botoes">{botoes(p)}</span>
            </li>
          ))}
        </ul>
        {descartada && (
          <p className="ui-nota">
            Tarefa descartada.{" "}
            <Botao tamanho="p" onClick={() => desfazer(descartada)}>
              Desfazer
            </Botao>
          </p>
        )}
      </Modal>
    </>
  );
}
