// As contas do Claude onde elas aparecem fora de Configurações: o painel de uso e a conversa do bot.
// As regras e as chamadas ao Rust ficam em `src/contasClaude.ts`; aqui só o pedaço de tela.
// Quem troca de conta é o usuário, com um clique: o IGNIS nunca troca sozinho.
import { useEffect, useState } from "react";
import { Botao, Seletor } from "./ui";
import {
  carregarContas,
  contaDoBot,
  contaFixa,
  emUso,
  fixarContaDoBot,
  limiteDoPlano,
  nomeDaConta,
  ouvirContas,
  proximaConta,
  usarConta,
  useContas,
  varias,
  type Contas,
} from "./contasClaude";

/** Lê as contas e acompanha o que mudar em qualquer janela. Chamar em mais de uma tela é inofensivo. */
export function useContasVivas(): Contas {
  useEffect(() => {
    void carregarContas().catch(() => {});
    const parando = ouvirContas();
    return () => void parando.then((parar) => parar()).catch(() => {});
  }, []);
  return useContas();
}

/** De qual conta é o consumo que o painel mostra, e a troca rápida. Com uma conta só, não aparece. */
export function ContaDoUso({ contas }: { contas: Contas }) {
  const [erro, setErro] = useState("");
  if (!varias(contas)) return null;
  return (
    <Seletor
      rotulo="Conta em uso"
      className="usage-conta"
      value={emUso(contas).id}
      erro={erro || undefined}
      ajuda="Trocar vale para os próximos pedidos."
      opcoes={contas.contas.map((c) => ({ valor: c.id, rotulo: nomeDaConta(c) }))}
      onChange={(e) =>
        void usarConta(e.target.value).then(
          () => setErro(""),
          (x) => setErro(`Não troquei de conta: ${x}`),
        )
      }
    />
  );
}

/** Parou porque o plano acabou: troca para a conta seguinte e manda a mesma mensagem de novo. */
export function ContinuarEmOutraConta({ bot, erro, onTentar, onStatus }: { bot: string; erro: string; onTentar: () => void; onStatus: (m: string) => void }) {
  const contas = useContasVivas();
  const outra = varias(contas) && limiteDoPlano(erro) ? proximaConta(contas, contaDoBot(contas, bot).id) : null;
  if (!outra) return null;
  const trocar = async () => {
    try {
      await usarConta(outra.id);
      // Preso a uma conta, o bot continuaria na que acabou: a escolha dele passa a ser a nova.
      if (contaFixa(contas, bot)) await fixarContaDoBot(bot, outra.id);
      onTentar();
    } catch (e) {
      onStatus(`Não troquei de conta: ${e}`);
    }
  };
  return (
    <Botao tamanho="p" onClick={() => void trocar()}>
      <span className="ui-corte">Continuar com {nomeDaConta(outra)}</span>
    </Botao>
  );
}
