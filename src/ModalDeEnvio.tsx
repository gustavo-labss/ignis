// Ao fechar o IGNIS: o que ainda não foi para a conta. A ordem é a do spec 002 — arquivo não salvo
// (ModalNaoSalvo), bots trabalhando, envio. Sem nada a enviar e sem bot rodando, fecha direto.
import { useRef, useState } from "react";
import { pararTudo, trabalhando, type Trabalhando } from "./aoFechar";
import { adiarSaida, antesDeFechar, responderSaida, sincronia, sincronizar, useSincronia, verSaida, type Pergunta } from "./sincronia";
import { Botao, ItemLista, Lista, Modal } from "./ui";

/** Nome de cada tipo no plural e no singular, para a lista do que sairia daqui. */
const TIPOS: Record<string, [string, string]> = {
  anotacao: ["anotação", "anotações"],
  daily: ["daily", "dailies"],
  skill: ["skill", "skills"],
  quadro: ["automação", "automações"],
  bot: ["bot", "bots"],
  tarefa: ["tarefa", "tarefas"],
  tipos: ["tipos de projeto", "tipos de projeto"],
  imagem: ["imagem", "imagens"],
};
export const nomeDoTipo = (tipo: string, n: number) => TIPOS[tipo]?.[n === 1 ? 0 : 1] ?? (n === 1 ? "item" : "itens");

const MOSTRAR = 5;

/** A lista de um tipo: até cinco nomes e "e mais N". */
function Grupo({ tipo, nomes }: { tipo: string; nomes: string[] }) {
  const sobra = nomes.length - MOSTRAR;
  return (
    <>
      <p className="ui-nota">
        {nomes.length} {nomeDoTipo(tipo, nomes.length)}
      </p>
      <Lista>
        {nomes.slice(0, MOSTRAR).map((n, i) => (
          <ItemLista key={`${n}-${i}`} titulo={n} textoCompleto={n} />
        ))}
        {sobra > 0 && <ItemLista key="mais" titulo={`e mais ${sobra}`} />}
      </Lista>
    </>
  );
}

/** Tela 4: antes de tirar itens deste computador. */
export function ModalDeSaida({ pergunta, aoResponder }: { pergunta: Pergunta; aoResponder?: () => void }) {
  const [indo, setIndo] = useState(false);
  // Com um tipo só, o título diz qual é; com vários, "itens" não engana sobre a conta.
  const oQue = pergunta.grupos.length === 1 ? nomeDoTipo(pergunta.grupos[0].tipo, pergunta.total) : pergunta.total === 1 ? "item" : "itens";
  const responder = (manter: boolean) => {
    setIndo(true);
    aoResponder?.();
    void responderSaida(manter).finally(() => setIndo(false));
  };
  return (
    <Modal
      aberto
      titulo={`Tirar ${pergunta.total} ${oQue} deste computador?`}
      onFechar={adiarSaida}
      rodape={
        <>
          <Botao variante="fantasma" data-autofocus desativado={indo} onClick={adiarSaida}>
            Decidir depois
          </Botao>
          <Botao variante="perigo" desativado={indo} onClick={() => responder(false)}>
            Tirar daqui
          </Botao>
          <Botao variante="primario" desativado={indo} onClick={() => responder(true)}>
            Manter e reenviar
          </Botao>
        </>
      }
    >
      <p>Eles não estão mais na sua conta. Se você não os apagou no outro computador, mantenha.</p>
      {pergunta.grupos.map((g) => (
        <Grupo key={g.tipo} tipo={g.tipo} nomes={g.nomes} />
      ))}
    </Modal>
  );
}

type Situacao =
  | { tela: "bots"; itens: Trabalhando[] }
  | { tela: "pergunta" }
  | { tela: "enviando" }
  | { tela: "falha"; mensagem: string; entrar: boolean };

/**
 * O fechamento do app, do ponto de vista da conta. `aoFechar` resolve `true` quando dá para fechar.
 * Nada aqui segura o app: os botões de sair aparecem desde o primeiro instante.
 */
export function useModalDeEnvio({ onConta }: { onConta: () => void }) {
  const { pergunta, adiada } = useSincronia();
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const decidir = useRef<((fechar: boolean) => void) | null>(null);

  const responder = (fechar: boolean) => {
    setSituacao(null);
    const f = decidir.current;
    decidir.current = null;
    f?.(fechar);
  };

  /** Envia e, conforme o resultado, fecha ou mostra o motivo. */
  const enviar = () => {
    setSituacao({ tela: "enviando" });
    void sincronizar().then((ok) => {
      // Enquanto isso o usuário pode ter escolhido voltar ou fechar.
      if (!decidir.current) return;
      if (ok) return responder(true);
      const { mensagem, entrar, pergunta } = sincronia();
      if (pergunta) return setSituacao({ tela: "pergunta" });
      setSituacao({ tela: "falha", mensagem: mensagem || "Não consegui enviar.", entrar });
    });
  };

  const aoFechar = async (): Promise<boolean> => {
    // Uma segunda tentativa de fechar com a janela aberta não faz nada.
    if (decidir.current) return false;
    const ocupados = trabalhando();
    const plano = await antesDeFechar();
    if (plano === "fechar" && !ocupados.length) return true;
    return new Promise<boolean>((resolve) => {
      decidir.current = resolve;
      if (ocupados.length) return setSituacao({ tela: "bots", itens: ocupados });
      if (plano === "pergunta") return setSituacao({ tela: "pergunta" });
      enviar();
    });
  };

  /** "Parar e fechar": o que foi feito até aqui fica registrado e vai junto. */
  const pararEFechar = (itens: Trabalhando[]) => {
    setSituacao({ tela: "enviando" });
    void pararTudo(itens).then(async () => {
      if (!decidir.current) return;
      if ((await antesDeFechar()) === "fechar") return responder(true);
      enviar();
    });
  };

  let modal = null;
  if (situacao?.tela === "bots") {
    const { itens } = situacao;
    modal = (
      <Modal
        aberto
        titulo="Há bots trabalhando"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
            <Botao variante="perigo" onClick={() => pararEFechar(itens)}>
              Parar e fechar
            </Botao>
          </>
        }
      >
        <p>Se fechar, eles param e fica registrado como interrompido.</p>
        <Lista>
          {itens.map((i) => (
            <ItemLista key={`${i.tipo}-${i.id}`} titulo={i.nome} sub={i.tipo === "bot" ? "Bot" : "Automação"} />
          ))}
        </Lista>
      </Modal>
    );
  } else if (situacao?.tela === "pergunta") {
    modal = (
      <Modal
        aberto
        titulo="Há uma pergunta antes de enviar"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" onClick={() => responder(true)}>
              Fechar e enviar depois
            </Botao>
            <Botao
              variante="primario"
              data-autofocus
              onClick={() => {
                verSaida();
                responder(false);
              }}
            >
              Ver
            </Botao>
          </>
        }
      >
        <p>A sincronização tiraria itens deste computador e está esperando você decidir. Até lá, nada sai nem é enviado.</p>
      </Modal>
    );
  } else if (situacao?.tela === "enviando") {
    modal = (
      <Modal
        aberto
        titulo="Enviando para a conta…"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
            <Botao onClick={() => responder(true)}>Fechar e enviar depois</Botao>
          </>
        }
      >
        <p role="status">Guardando suas mudanças na conta, para o outro computador já encontrar tudo.</p>
        <div className="envio-andamento" aria-hidden="true">
          <span />
        </div>
      </Modal>
    );
  } else if (situacao?.tela === "falha") {
    const { mensagem, entrar } = situacao;
    modal = (
      <Modal
        aberto
        titulo="Não enviei para a conta"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
            <Botao onClick={() => responder(true)}>Fechar e enviar depois</Botao>
            {entrar ? (
              <Botao
                variante="primario"
                onClick={() => {
                  onConta();
                  responder(false);
                }}
              >
                Entrar de novo
              </Botao>
            ) : (
              <Botao variante="primario" onClick={enviar}>
                Tentar de novo
              </Botao>
            )}
          </>
        }
      >
        <p role="alert">{mensagem}</p>
        <p>Suas mudanças estão salvas neste computador.</p>
      </Modal>
    );
  }

  // A pergunta do RF-7 aparece sozinha, fora do fechamento, enquanto não for respondida nem adiada.
  if (!modal && pergunta && !adiada) modal = <ModalDeSaida pergunta={pergunta} />;
  return { aoFechar, modal };
}
