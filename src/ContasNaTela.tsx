// As contas do Claude onde elas aparecem fora de Configurações: o painel de uso e a conversa do bot.
// As regras e as chamadas ao Rust ficam em `src/contasClaude.ts`; aqui só o pedaço de tela.
// Quem troca de conta é o usuário, com um clique: o IGNIS nunca troca sozinho.
import { useEffect, useState } from "react";
import { Botao, Seletor } from "./ui";
import {
  conferirUmaVezNaSessao,
  contaDoBot,
  dicaDoContinuar,
  emUso,
  fixarContaDoBot,
  nomeComSituacao,
  nomeDaConta,
  proximaConta,
  trocaDoContinuar,
  usarConta,
  useContas,
  varias,
  type Contas,
} from "./contasClaude";
import { limiteDoPlano } from "./limiteDoPlano";

/** De qual conta é o consumo que o painel mostra, e a troca rápida. Com uma conta só, não aparece. */
export function ContaDoUso({ contas }: { contas: Contas }) {
  const [erro, setErro] = useState("");
  if (!varias(contas)) return null;
  const atual = emUso(contas).id;
  return (
    <Seletor
      rotulo="Conta em uso"
      className="usage-conta"
      value={atual}
      erro={erro || undefined}
      ajuda="Trocar vale para os próximos pedidos."
      // Passar o IGNIS para uma conta sem login seria parar no primeiro pedido: ela aparece,
      // para a pessoa saber que existe e o que houve com ela, mas não dá para escolher.
      opcoes={contas.contas.map((c) => ({ valor: c.id, rotulo: nomeComSituacao(c), desativada: c.conectada === false && c.id !== atual }))}
      onChange={(e) =>
        void usarConta(e.target.value).then(
          () => setErro(""),
          (x) => setErro(`Não troquei de conta: ${x}`),
        )
      }
    />
  );
}

/**
 * O e-mail da conta cortado no meio, não no fim: o que some é o miolo do nome, e as 6 letras
 * antes do @ e o domínio inteiro ficam sempre à vista. Sem isso, duas contas que começam igual
 * (nome@empresa e nome@pessoal) viram o mesmo rótulo quando a coluna aperta.
 */
function NomeCortadoNoMeio({ nome }: { nome: string }) {
  const arroba = nome.lastIndexOf("@");
  const corte = arroba < 0 ? nome.length : Math.max(0, arroba - 6);
  const comeco = nome.slice(0, corte);
  return (
    <span className="conta-nome">
      {/* O lugar das reticências é guardado só quando há começo de nome para cortar: com um começo
          de uma ou duas letras, o lugar guardado viraria um buraco antes do e-mail. */}
      <span className={comeco.length > 2 ? "ui-corte conta-nome-corta" : "ui-corte"}>{comeco}</span>
      <span>{nome.slice(corte)}</span>
    </span>
  );
}

/** Parou porque o plano acabou: troca para a conta seguinte e manda a mesma mensagem de novo. */
export function ContinuarEmOutraConta({ bot, erro, onTentar, onStatus }: { bot: string; erro: string; onTentar: () => void; onStatus: (m: string) => void }) {
  const contas = useContas();
  const [conferindo, setConferindo] = useState(false);
  const acabou = varias(contas) && limiteDoPlano(erro);
  // Antes de oferecer a troca, uma conferida: uma conta que caiu desde a última abertura ainda
  // aparece como boa, e mandar o bot para ela seria mandá-lo para outra parada.
  useEffect(() => {
    if (!acabou) return;
    let vivo = true;
    setConferindo(true);
    void conferirUmaVezNaSessao().finally(() => {
      if (vivo) setConferindo(false);
    });
    return () => {
      vivo = false;
    };
  }, [acabou]);
  // Enquanto a conferida não volta, o botão aparece desativado: oferecer uma conta antes de
  // saber se ela está de pé é mandar o bot para outra parada.
  if (acabou && conferindo) {
    return (
      <Botao tamanho="p" variante="primario" desativado dica="Conferindo se a outra conta está com login.">
        Conferindo…
      </Botao>
    );
  }
  const outra = acabou ? proximaConta(contas, contaDoBot(contas, bot).id) : null;
  if (!outra) return null;
  const trocar = async () => {
    try {
      // Preso a uma conta, o bot continuaria na que acabou: só a conta dele muda, e as dos
      // outros ficam como estão. Sem conta fixa, a conta do bot é a que estiver em uso.
      if (trocaDoContinuar(contas, bot) === "bot") await fixarContaDoBot(bot, outra.id);
      else await usarConta(outra.id);
      onTentar();
    } catch (e) {
      onStatus(`Não troquei de conta: ${e}`);
    }
  };
  return (
    <Botao
      tamanho="p"
      variante="primario"
      className="continuar-com-a-conta"
      dica={dicaDoContinuar(contas, bot, outra)}
      onClick={() => void trocar()}
    >
      Continuar com <NomeCortadoNoMeio nome={nomeDaConta(outra)} />
    </Botao>
  );
}
