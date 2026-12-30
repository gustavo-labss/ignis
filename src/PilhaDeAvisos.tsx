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

/** Quantos cartões cabem sem tapar a tela: em janela baixa ou estreita, um só, e o resto vira "e mais N". */
function cabemNaTela() {
  const [tela, setTela] = useState(() => ({ altura: window.innerHeight, largura: window.innerWidth }));
  useEffect(() => {
    const aoMudar = () => setTela({ altura: window.innerHeight, largura: window.innerWidth });
    window.addEventListener("resize", aoMudar);
    return () => window.removeEventListener("resize", aoMudar);
  }, []);
  return tela.altura <= 700 || tela.largura < 1200 ? 1 : MAX_CARTOES;
}

export function PilhaDeAvisos() {
  const { avisos } = useQuadros();
  const { bots, rodando } = useBots();
  const [fechados, setFechados] = useState<ReadonlySet<string>>(new Set());
  const [erros, setErros] = useState<ReadonlyMap<string, string>>(new Map());
  const cabem = cabemNaTela();
  const lista = pendencias((bots ?? []).map((b) => ({ id: b.id, nome: b.config.nome, inativo: !!inativo(b), estado: b.estado, rodando: rodando[b.id], ultimoPedido: b.historico[0]?.pedido })));
  const doVigia = avisosDoVigia(lista, Date.now(), fechados);
  const ultimo = avisos[avisos.length - 1]?.id ?? doVigia[0]?.id;
  useEffect(() => {
    // Com o IGNIS atrás de outra janela, o ícone dele pisca na barra do sistema ou no Dock.
    if (ultimo && !document.hasFocus() && naJanelaPrincipal && noTauri) getCurrentWindow().requestUserAttention(UserAttentionType.Informational).catch(() => {});
  }, [ultimo]);

  const fechar = (id: string) => setFechados((f) => new Set(f).add(id));
  const fazer = (acao: AcaoDoAviso, v: AvisoDoVigia) => {
    const { bot, item } = v.pendencia;
    const tarefa = (): Promise<unknown> | undefined => {
      if (acao === "parar") return pararBot(bot);
      if (acao === "parar-e-retomar") return retomarTravado(bot);
      if (acao === "retomar" || acao === "enviar-agora") return enviarAgora(bot, item.id);
      if (acao === "descartar") return tirarMensagem(bot, item.id);
      if (acao === "parar-tudo") {
        gravarAjustes({ suspenso: true });
        return pararRetomados();
      }
      // O cartão da pergunta só sai quando a conversa abre; a pergunta em si continua nas pendências até
      // você responder.
      if (acao === "responder") return abrirConversa(bot);
      if (acao === "ver") abrirPendencias();
      return undefined;
    };
    const feito = tarefa();
    // Só sai da tela o que deu certo: a falha fica no cartão, como a lista de pendências avisa.
    if (!feito) return fechar(v.id);
    void feito.then(
      () => fechar(v.id),
      (e: unknown) => setErros((m) => new Map(m).set(v.id, acao === "responder" ? `Não abri a conversa: ${e}` : `Não mexi na pendência: ${e}`)),
    );
  };

  const cartoes: AvisoNaTela[] = [
    ...avisos.map((a) => ({ id: `quadro:${a.id}`, titulo: a.titulo, texto: a.texto, onFechar: () => void fecharAviso(a.id) })),
    ...doVigia.map((v) => ({
      id: v.id,
      titulo: v.titulo,
      texto: erros.has(v.id) ? `${v.texto}\n${erros.get(v.id)}` : v.texto,
      onFechar: () => fechar(v.id),
      acoes: v.acoes.map((a) => (
        <Botao key={a} tamanho="p" onClick={() => fazer(a, v)} dica={a === "parar-e-retomar" ? "Pode repetir o que já foi feito" : undefined}>
          {ROTULOS[a]}
        </Botao>
      )),
    })),
  ];
  const sobra = cartoes.length - cabem;
  return (
    <Avisos
      avisos={cartoes.slice(0, cabem)}
      rodape={
        sobra > 0 ? (
          <Botao tamanho="p" onClick={abrirPendencias}>
            e mais {sobra} nas pendências
          </Botao>
        ) : undefined
      }
    />
  );
}
