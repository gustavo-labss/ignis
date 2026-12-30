// As contas do Claude onde elas aparecem fora de Configurações: o painel de uso e a conversa do bot.
// As regras e as chamadas ao Rust ficam em `src/contasClaude.ts`; aqui só o pedaço de tela.
// Quem troca de conta é o usuário, com um clique: o IGNIS nunca troca sozinho.
import { useState } from "react";
import { Botao, Seletor } from "./ui";
import {
  contaDoBot,
  dicaDoContinuar,
  emUso,
  fixarContaDoBot,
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
  const contas = useContas();
  const outra = varias(contas) && limiteDoPlano(erro) ? proximaConta(contas, contaDoBot(contas, bot).id) : null;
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
    <Botao tamanho="p" dica={dicaDoContinuar(contas, bot, outra)} onClick={() => void trocar()}>
      <span className="ui-corte">Continuar com {nomeDaConta(outra)}</span>
    </Botao>
  );
}
