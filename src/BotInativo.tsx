import { open } from "@tauri-apps/plugin-dialog";
import { ativarBots, inativo, nomeDaPasta, useBots, type Bot } from "./robos";
import { Botao } from "./ui";
import "./BotInativo.css";

type Props = {
  bot: Bot;
  /** Pasta aberta no Icarus. */
  root: string | null;
  onStatus: (msg: string) => void;
};

/** No lugar do campo de mensagem, quando o bot é de um repositório que não está neste computador. */
export function BotInativo({ bot, root, onStatus }: Props) {
  const { bots } = useBots();
  const { origem } = bot.config;
  const juntos = bots?.filter((b) => b.id !== bot.id && origem && b.config.origem === origem && inativo(b)).length ?? 0;
  const ativar = (pasta: string) =>
    ativarBots(bot.id, pasta).then(
      () => onStatus(juntos ? `${juntos + 1} bots ativados em ${nomeDaPasta(pasta)}.` : `${bot.config.nome} ativado em ${nomeDaPasta(pasta)}.`),
      (e) => onStatus(`Não ativei: ${e}`),
    );
  const escolher = async () => {
    const p = await open({ directory: true });
    if (typeof p === "string") await ativar(p.replace(/\\/g, "/"));
  };
  return (
    <div className="bot-inativo" role="note">
      <b>Inativo neste computador</b>
      <p>
        {inativo(bot)} A função, a memória e a conversa estão guardadas. Para usar aqui, diga onde está esse repositório
        {juntos > 0 && `; os outros ${juntos} bots dele são ativados junto`}. Para outro projeto, crie bots novos.
      </p>
      <span>
        {root && (
          <Botao tamanho="p" variante={nomeDaPasta(root) === origem ? "primario" : "padrao"} onClick={() => void ativar(root)}>
            Usar a pasta aberta ({nomeDaPasta(root)})
          </Botao>
        )}
        <Botao tamanho="p" onClick={() => void escolher()}>
          Escolher a pasta
        </Botao>
      </span>
    </div>
  );
}
