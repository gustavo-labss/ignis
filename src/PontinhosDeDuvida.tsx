// Três pontinhos ao lado do nome do bot: ele perguntou alguma coisa e está esperando resposta.
//
// A figura do bot não diz mais isso — a peça é escolha do usuário e o estado só mexe nela —,
// então a dúvida aparece aqui, no texto: na lista, nos fixados e no topo da conversa.
// Não é o Contador de resultados novos, que continua existindo e fica em cima do rosto.
import { estadoAgora } from "./RostoDoBot";
import type { Bot } from "./robos";
import "./PontinhosDeDuvida.css";

const TEXTO = "Esperando sua resposta";

/**
 * Só aparece com pergunta sem resposta, que é o que dá "duvida" em `estadoDoBot`. Bot
 * trabalhando nunca mostra: enquanto ele trabalha, o estado dele é "trabalhando".
 */
export function PontinhosDeDuvida({ bot, rodando }: { bot: Bot; rodando?: { esperando?: string } }) {
  if (estadoAgora(bot, rodando) !== "duvida") return null;
  return (
    <span className="pontinhos" role="img" aria-label={TEXTO} title={TEXTO}>
      <i />
      <i />
      <i />
    </span>
  );
}
