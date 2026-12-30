// O lugar único do que não terminou: o botão na barra de baixo e a lista, com Retomar, Descartar e Parar tudo.
import { useEffect, useRef, useState } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { separarAnexos } from "../anexos";
import { naJanelaPrincipal, noTauri } from "../janelas";
import { devolverNaFila, enviarAgora, inativo, marcarPergunta, pararBot, pararRetomados, retomarTravado, tirarMensagem, useBots } from "../robos";
import { Botao, Modal, TextoCortavel } from "../ui";
import { gravarAjustes, lerAjustes } from "./ajustes";
import { pendencias, type Pendencia } from "./pendencias";
import "../FilaNaTela.css";

export function Pendencias({ onStatus, onAbrirBot }: { onStatus: (msg: string) => void; onAbrirBot: (id: string) => void }) {
  const { bots, rodando } = useBots();
  const [aberto, setAberto] = useState(false);
  const [suspenso, setSuspenso] = useState(() => !!lerAjustes().suspenso);
  const [descartada, setDescartada] = useState<Pendencia>();
  const lista = pendencias((bots ?? []).map((b) => ({ id: b.id, nome: b.config.nome, inativo: !!inativo(b), estado: b.estado, rodando: rodando[b.id] })));
  // Com o vigia desligado nada é retomado, mas o que parou continua listado aqui.
  // Pergunta ou dúvida nova com o IGNIS fora da frente: chama atenção na barra de tarefas ou no Dock.
  const perguntas = lista.filter((p) => p.pergunta || p.rodando).length;
  const antes = useRef(0);
  useEffect(() => {
    if (perguntas > antes.current && !document.hasFocus() && naJanelaPrincipal && noTauri) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
    antes.current = perguntas;
  }, [perguntas]);
  if (!lista.length && !suspenso && !aberto) return null;

  const falhou = (e: unknown) => onStatus(`Não mexi na pendência: ${e}`);
  const suspender = (sim: boolean) => {
    setSuspenso(!!gravarAjustes({ suspenso: sim }).suspenso);
    if (sim) void pararRetomados().catch(falhou);
  };
  const descartar = (p: Pendencia) => void (p.pergunta ? marcarPergunta(p.bot) : tirarMensagem(p.bot, p.item.id)).then(() => setDescartada(p), falhou);
  const desfazer = (p: Pendencia) => void (p.pergunta ? marcarPergunta(p.bot, p.pergunta) : devolverNaFila(p.bot, p.item)).then(() => setDescartada(undefined), falhou);
  const responder = (p: Pendencia) => {
    setAberto(false);
    onAbrirBot(p.bot);
  };

  return (
    <>
      <Botao tamanho="p" onClick={() => setAberto(true)}>
        {lista.length === 1 ? "1 pendência" : lista.length ? `${lista.length} pendências` : "Retomadas suspensas"}
      </Botao>
      <Modal
        aberto={aberto}
        titulo="Pendências"
        onFechar={() => {
          setAberto(false);
          setDescartada(undefined);
        }}
        rodape={<Botao onClick={() => suspender(!suspenso)}>{suspenso ? "Religar retomadas" : "Parar tudo"}</Botao>}
      >
        {suspenso && <p className="ui-nota">Retomadas suspensas: nada volta a rodar sozinho.</p>}
        {!lista.length && <p className="ui-nota">Nada pendente.</p>}
        <div className="fila">
          <ul>
            {lista.map((p) => (
              <li key={`${p.bot}:${p.item.id}`}>
                <span className="fila-texto">
                  <TextoCortavel texto={separarAnexos(p.item.texto).texto || "Imagem"} />
                  <span className="fila-notas">
                    {p.nome} · {p.motivo} · já fez: {p.feito} · falta: {p.falta}
                  </span>
                </span>
                {p.rodando ? (
                  <Botao tamanho="p" onClick={() => void retomarTravado(p.bot).catch(falhou)}>
                    Parar e retomar
                  </Botao>
                ) : p.pergunta ? (
                  <Botao tamanho="p" onClick={() => responder(p)}>
                    Responder
                  </Botao>
                ) : (
                  <Botao tamanho="p" desativado={!p.podeRetomar} onClick={() => void enviarAgora(p.bot, p.item.id).catch(falhou)}>
                    Retomar
                  </Botao>
                )}
                <Botao tamanho="p" onClick={() => (p.rodando ? void pararBot(p.bot).catch(falhou) : descartar(p))}>
                  {p.rodando ? "Parar" : "Descartar"}
                </Botao>
              </li>
            ))}
          </ul>
        </div>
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
