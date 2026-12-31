import type { ReactNode } from "react";
import { BotaoIcone } from "./BotaoIcone";
import { Icone } from "./Icone";
import "./ui.css";

export type AvisoNaTela = {
  id: string;
  titulo: string;
  texto: string;
  /** Botões do cartão, no máximo três. */
  acoes?: ReactNode;
  onFechar?: () => void;
};

/**
 * A pilha de cartões do canto de baixo, à direita: avisa sem ser janela e sem tomar o foco.
 * Uma só por tela (Quadros e vigia dividem esta). O rodapé é o "e mais N" quando sobra cartão.
 */
export function Avisos({ avisos, rodape }: { avisos: AvisoNaTela[]; rodape?: ReactNode }) {
  if (!avisos.length && !rodape) return null;
  return (
    <div className="ui-avisos" role="status">
      {avisos.map((a) => (
        <section key={a.id} className="ui-aviso">
          <Icone nome="sino" />
          <div className="ui-aviso-textos">
            <strong>{a.titulo}</strong>
            <p data-rola>{a.texto}</p>
            {a.acoes && <div className="ui-aviso-botoes">{a.acoes}</div>}
          </div>
          {a.onFechar && <BotaoIcone tamanho="p" rotulo="Fechar" icone={<Icone nome="fechar" />} onClick={a.onFechar} />}
        </section>
      ))}
      {rodape}
    </div>
  );
}
