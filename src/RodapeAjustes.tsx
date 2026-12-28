import { SHORTCUTS, tooltip } from "./commands";
import { Icon } from "./Icons";
import { BotaoIcone } from "./ui";

type Props = {
  /** Classe extra da faixa (tela cheia do Grafo). */
  className?: string;
  compacta?: boolean;
  podeTerminal: boolean;
  onComandos: () => void;
  onNovoTerminal: () => void;
  configAberta: boolean;
  onConfig: () => void;
};

/** Comandos, Novo terminal e Configurações, na base da barra lateral (ou da aba Grafo em tela cheia). */
export function RodapeAjustes({ className, compacta, podeTerminal, onComandos, onNovoTerminal, configAberta, onConfig }: Props) {
  return (
    <div className={`sidebar-foot${className ? ` ${className}` : ""}${compacta ? " compact" : ""}`}>
      <BotaoIcone
        rotulo="Lista de comandos"
        dica={tooltip("Lista de comandos", SHORTCUTS.palette)}
        tamanho="g"
        icone={<Icon name="command" />}
        onClick={onComandos}
      />
      <BotaoIcone
        rotulo="Novo terminal"
        dica={podeTerminal ? tooltip("Novo terminal", SHORTCUTS.newTerminal) : "Abra uma pasta primeiro"}
        tamanho="g"
        icone={<Icon name="plus" />}
        desativado={!podeTerminal}
        onClick={onNovoTerminal}
      />
      <BotaoIcone rotulo="Configurações" tamanho="g" icone={<Icon name="gear" />} ativo={configAberta} onClick={onConfig} />
    </div>
  );
}
