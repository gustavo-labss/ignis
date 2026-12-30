// A pilha de cartões do canto de baixo, à direita: as automações dos Quadros e o vigia dos agentes
// dividem a mesma. Não é janela, não toma o foco e fechar um cartão não muda a tarefa.
import { useEffect, useState } from "react";
import { getCurrentWindow, UserAttentionType } from "@tauri-apps/api/window";
import { naJanelaPrincipal, noTauri } from "./janelas";
import { fecharAviso, useQuadros } from "./quadros/loja";
import { enviarAgora, inativo, pararBot, pararRetomados, retomarTravado, tirarMensagem, useBots } from "./robos";
import { Avisos, Botao, type AvisoNaTela } from "./ui";
import { abrirConversa, abrirPendencias } from "./vigia/abrir";
import { gravarAjustes } from "./vigia/ajustes";
import { MAX_CARTOES, ROTULOS, avisosDoVigia, type AcaoDoAviso, type AvisoDoVigia } from "./vigia/avisos";
import { pendencias } from "./vigia/pendencias";

export function PilhaDeAvisos() {
  const { avisos } = useQuadros();
  const { bots, rodando } = useBots();
  const [fechados, setFechados] = useState<ReadonlySet<string>>(new Set());
  const lista = pendencias((bots ?? []).map((b) => ({ id: b.id, nome: b.config.nome, inativo: !!inativo(b), estado: b.estado, rodando: rodando[b.id] })));
  const doVigia = avisosDoVigia(lista, Date.now(), fechados);
  const ultimo = avisos[avisos.length - 1]?.id ?? doVigia[0]?.id;
  useEffect(() => {
    // Com o IGNIS atrás de outra janela, o ícone dele pisca na barra do sistema ou no Dock.
    if (ultimo && !document.hasFocus() && naJanelaPrincipal && noTauri) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
  }, [ultimo]);

  const fechar = (id: string) => setFechados((f) => new Set(f).add(id));
  const fazer = (acao: AcaoDoAviso, v: AvisoDoVigia) => {
    const { bot, item, rodando: agora } = v.pendencia;
    const nada = () => {};
    if (acao === "parar" || (acao === "parar-aqui" && agora)) void pararBot(bot).catch(nada);
    if (acao === "parar-e-retomar" || (acao === "continuar" && agora)) void retomarTravado(bot).catch(nada);
    if (acao === "retomar" || (acao === "continuar" && !agora)) void enviarAgora(bot, item.id).catch(nada);
    if (acao === "descartar") void tirarMensagem(bot, item.id).catch(nada);
    if (acao === "parar-tudo") {
      gravarAjustes({ suspenso: true });
      void pararRetomados().catch(nada);
    }
    if (acao === "responder") abrirConversa(bot);
    if (acao === "ver") abrirPendencias();
    fechar(v.id);
  };

  const cartoes: AvisoNaTela[] = [
    ...avisos.map((a) => ({ id: `quadro:${a.id}`, titulo: a.titulo, texto: a.texto, onFechar: () => void fecharAviso(a.id) })),
    ...doVigia.map((v) => ({
      id: v.id,
      titulo: v.titulo,
      texto: v.texto,
      onFechar: () => fechar(v.id),
      acoes: v.acoes.map((a) => (
        <Botao key={a} tamanho="p" onClick={() => fazer(a, v)} dica={a === "parar-e-retomar" ? "Pode repetir o que já foi feito" : undefined}>
          {ROTULOS[a]}
        </Botao>
      )),
    })),
  ];
  const sobra = cartoes.length - MAX_CARTOES;
  return (
    <Avisos
      avisos={cartoes.slice(0, MAX_CARTOES)}
      rodape={
        sobra > 0 ? (
          <Botao tamanho="p" variante="fantasma" onClick={abrirPendencias}>
            e mais {sobra} nas pendências
          </Botao>
        ) : undefined
      }
    />
  );
}
