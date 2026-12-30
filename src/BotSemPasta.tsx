import { open } from "@tauri-apps/plugin-dialog";
import { nomeDaPasta, salvarConfig, type Bot } from "./robos";
import { normalizar } from "./caminhos";
import { Botao, TextoCortavel } from "./ui";
import "./BotInativo.css";

type Props = {
  bot: Bot;
  /** Para o campo de mensagem apontar o aviso a quem lê a tela. */
  id: string;
  /** Abre uma pasta no IGNIS. Ausente na janela separada dos bots, que não abre pasta. */
  onAbrirPasta?: () => void;
  onStatus: (msg: string) => void;
};

/**
 * Acima do campo de mensagem, quando nem o IGNIS nem o bot têm pasta: ele não tem onde trabalhar.
 * O campo continua escrevendo e guardando; só o envio espera a pasta.
 */
export function BotSemPasta({ bot, id, onAbrirPasta, onStatus }: Props) {
  const escolher = async () => {
    const p = await open({ directory: true });
    if (typeof p !== "string") return;
    const pasta = normalizar(p);
    try {
      await salvarConfig(bot.id, { ...bot.config, pasta, origem: "" });
      onStatus(`${bot.config.nome} vai trabalhar em ${nomeDaPasta(pasta)}.`);
    } catch (e) {
      onStatus(`Não salvei a pasta: ${e}`);
    }
  };
  return (
    <div className="bot-inativo" role="note" id={id}>
      <b>
        <TextoCortavel texto={`${bot.config.nome} não tem pasta para trabalhar`} />
      </b>
      <p>
        {onAbrirPasta
          ? "Abra uma pasta para enviar. O que você escrever fica aqui."
          : "Abra uma pasta na janela principal do IGNIS para enviar. O que você escrever fica aqui."}
      </p>
      {(onAbrirPasta || !bot.ide) && (
        <span>
          {onAbrirPasta && (
            <Botao tamanho="p" variante="primario" onClick={onAbrirPasta}>
              Abrir pasta…
            </Botao>
          )}
          {/* A Ignis trabalha na pasta aberta: pasta fixa só faz sentido para os outros bots. */}
          {!bot.ide && (
            <Botao tamanho="p" onClick={() => void escolher()}>
              Escolher a pasta do bot
            </Botao>
          )}
        </span>
      )}
    </div>
  );
}
