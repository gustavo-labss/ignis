// Ao fechar o IGNIS: o que ainda não foi para a conta. A ordem é a do spec 002 — arquivo não salvo
// (ModalNaoSalvo), bots trabalhando, envio. Sem nada a enviar e sem bot rodando, fecha direto.
// O mesmo fluxo vale para atualizar (RF-5); aí os botões falam em atualizar, que é o que acontece.
import { useRef, useState } from "react";
import { pararTudo, trabalhando, type Trabalhando } from "./aoFechar";
import { usePendencias } from "./pendencias";
import { enviarAteAcabar } from "./fluxoDeEnvio";
import { adiarSaida, antesDeFechar, oQueNaoGravou, planoDeFechar, responderSaida, useSincronia, verSaida, type Pergunta } from "./sincronia";
import { frasesDaSaida, nomeDoTipo, oQueParaAgora, salvasAqui, seVerbo, tituloDeQuemTrabalha, verbo, type Motivo } from "./textosDoEnvio";
import { Botao, ItemLista, Lista, Modal } from "./ui";

const MOSTRAR = 4;

/** A lista de um tipo: até quatro nomes e "e mais N". */
function Grupo({ tipo, nomes }: { tipo: string; nomes: string[] }) {
  const sobra = nomes.length - MOSTRAR;
  return (
    <>
      <p className="envio-saida-tipo">
        {nomes.length} {nomeDoTipo(tipo, nomes.length)}
      </p>
      <Lista>
        {nomes.slice(0, MOSTRAR).map((n, i) => (
          <ItemLista key={`${n}-${i}`} titulo={n} textoCompleto={n} />
        ))}
      </Lista>
      {sobra > 0 && <p className="ui-nota">e mais {sobra}</p>}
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
          {/* Longe do botão principal: tirar daqui não se faz por engano. */}
          <Botao className="envio-saida-longe" variante="perigo" desativado={indo} onClick={() => responder(false)}>
            Tirar daqui
          </Botao>
          <Botao variante="fantasma" data-autofocus desativado={indo} onClick={adiarSaida}>
            Decidir depois
          </Botao>
          <Botao variante="primario" desativado={indo} onClick={() => responder(true)}>
            Manter e reenviar
          </Botao>
        </>
      }
    >
      <div className="envio-saida">
        {frasesDaSaida(pergunta.total).map((f) => (
          <p key={f}>{f}</p>
        ))}
        {pergunta.grupos.map((g) => (
          <Grupo key={g.tipo} tipo={g.tipo} nomes={g.nomes} />
        ))}
      </div>
    </Modal>
  );
}

type Situacao =
  | { tela: "bots"; itens: Trabalhando[] }
  | { tela: "pergunta" }
  | { tela: "enviando" }
  | { tela: "falha"; mensagem: string; entrar: boolean }
  | { tela: "disco"; motivos: string[] };

/**
 * O fechamento do app, do ponto de vista da conta. `aoFechar` resolve `true` quando dá para fechar.
 * Nada aqui segura o app: os botões de sair aparecem desde o primeiro instante.
 */
export function useModalDeEnvio({ onConta }: { onConta: () => void }) {
  const { pergunta, adiada } = useSincronia();
  const naoSalvos = usePendencias();
  const [situacao, setSituacao] = useState<Situacao | null>(null);
  const [motivo, setMotivo] = useState<Motivo>("fechar");
  const decidir = useRef<((fechar: boolean) => void) | null>(null);
  /** Qual tentativa de envio vale agora: a resposta de uma tentativa abandonada não fecha o app. */
  const tentativa = useRef(0);

  const responder = (fechar: boolean) => {
    tentativa.current++;
    setSituacao(null);
    const f = decidir.current;
    decidir.current = null;
    f?.(fechar);
  };

  /** Envia e, conforme o resultado, fecha ou mostra o motivo. */
  const enviar = () => {
    const minha = ++tentativa.current;
    // A tentativa ainda é esta, e o usuário não escolheu voltar nem fechar enquanto isso.
    const atual = () => minha === tentativa.current && !!decidir.current;
    setSituacao({ tela: "enviando" });
    void enviarAteAcabar(atual).then((passo) => {
      if (!passo || !atual()) return;
      if (passo.tela === "fechar") return responder(true);
      setSituacao(passo);
    });
  };

  const aoFechar = (porque: Motivo = "fechar"): Promise<boolean> => {
    // Uma segunda tentativa de fechar com a janela aberta não faz nada.
    if (decidir.current) return Promise.resolve(false);
    setMotivo(porque);
    const ocupados = trabalhando();
    const minha = tentativa.current;
    // A tentativa ainda é esta, e o usuário não decidiu enquanto gravava e conferia.
    const atual = () => minha === tentativa.current && !!decidir.current;
    return new Promise<boolean>((resolve) => {
      decidir.current = resolve;
      // Gravar e conferir podem demorar: a janela aparece sozinha, com os botões, em vez de a tela ficar parada.
      void planoDeFechar(() => atual() && setSituacao({ tela: "enviando" })).then((plano) => {
        if (!atual()) return;
        if (plano === "fechar" && !ocupados.length) return responder(true);
        // O que o usuário escreveu não chegou ao disco: isso vem antes de bot e de envio.
        if (plano === "disco") return setSituacao({ tela: "disco", motivos: oQueNaoGravou() });
        if (ocupados.length) return setSituacao({ tela: "bots", itens: ocupados });
        if (plano === "pergunta") return setSituacao({ tela: "pergunta" });
        enviar();
      });
    });
  };

  /** "Parar e fechar": o que foi feito até aqui fica registrado e vai junto. */
  const pararEFechar = (itens: Trabalhando[]) => {
    const minha = ++tentativa.current;
    setSituacao({ tela: "enviando" });
    void pararTudo(itens).then(async () => {
      if (minha !== tentativa.current || !decidir.current) return;
      const plano = await antesDeFechar();
      if (minha !== tentativa.current || !decidir.current) return;
      if (plano === "fechar") return responder(true);
      if (plano === "disco") return setSituacao({ tela: "disco", motivos: oQueNaoGravou() });
      if (plano === "pergunta") return setSituacao({ tela: "pergunta" });
      enviar();
    });
  };

  // `key`: cada tela é um modal novo. Sem isso o React reaproveita o anterior, e o foco fica no botão
  // que ocupava aquele lugar — um segundo Enter fecharia sem enviar.
  let modal = null;
  if (situacao?.tela === "bots") {
    const { itens } = situacao;
    modal = (
      <Modal
        key="bots"
        aberto
        titulo={tituloDeQuemTrabalha(itens.map((i) => i.tipo))}
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
            <Botao variante="perigo" onClick={() => pararEFechar(itens)}>
              Parar e {motivo === "atualizar" ? "atualizar" : "fechar"}
            </Botao>
          </>
        }
      >
        <p>{oQueParaAgora(itens.length, motivo)}</p>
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
        key="pergunta"
        aberto
        titulo="Há uma pergunta antes de enviar"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" onClick={() => responder(true)}>
              {verbo(motivo)} e responder depois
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
        <p>Alguns itens deste computador não estão mais na sua conta. Enquanto você não decidir, nada é apagado nem enviado.</p>
      </Modal>
    );
  } else if (situacao?.tela === "enviando") {
    modal = (
      <Modal
        key="enviando"
        aberto
        titulo="Enviando para a conta…"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
            <Botao onClick={() => responder(true)}>{verbo(motivo)} e enviar depois</Botao>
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
        key="falha"
        aberto
        titulo="Não enviei para a conta"
        onFechar={() => responder(false)}
        rodape={
          <>
            <Botao variante="fantasma" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
            <Botao onClick={() => responder(true)}>{verbo(motivo)} e enviar depois</Botao>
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
              <Botao variante="primario" onClick={() => enviar()}>
                Tentar de novo
              </Botao>
            )}
          </>
        }
      >
        <p role="alert">{mensagem}</p>
        {/* Só diz que está tudo salvo aqui quando for verdade: pode haver texto que o disco recusou. */}
        <p>{salvasAqui(naoSalvos)}</p>
      </Modal>
    );
  } else if (situacao?.tela === "disco") {
    const { motivos } = situacao;
    modal = (
      <Modal
        key="disco"
        aberto
        titulo="Não consegui salvar neste computador"
        onFechar={() => responder(false)}
        rodape={
          <>
            {/* Longe do botão principal: fechar assim perde o que foi escrito. */}
            <Botao className="envio-saida-longe" variante="perigo" onClick={() => responder(true)}>
              {verbo(motivo)} mesmo assim
            </Botao>
            <Botao variante="primario" data-autofocus onClick={() => responder(false)}>
              Voltar ao IGNIS
            </Botao>
          </>
        }
      >
        <p role="alert">Se {seVerbo(motivo)} agora, o que você escreveu depois da última gravação se perde.</p>
        <Lista>
          {motivos.map((m, i) => (
            <ItemLista key={`${m}-${i}`} titulo={m} textoCompleto={m} />
          ))}
        </Lista>
      </Modal>
    );
  }

  // A pergunta do RF-7 aparece sozinha, fora do fechamento, enquanto não for respondida nem adiada.
  if (!modal && pergunta && !adiada) modal = <ModalDeSaida pergunta={pergunta} />;
  return { aoFechar, modal };
}
