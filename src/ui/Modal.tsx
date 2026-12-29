import { useId, useRef, type ReactNode } from "react";
import { createPortal } from "react-dom";
import { BotaoIcone } from "./BotaoIcone";
import { Icone } from "./Icone";
import { useCamada } from "./useCamada";
import "./ui.css";

type Props = {
  aberto: boolean;
  titulo: string;
  onFechar: () => void;
  children: ReactNode;
  /** Botões do pé, alinhados à direita. */
  rodape?: ReactNode;
  largura?: "p" | "m" | "g";
};

/** Janela modal opaca. Esc e clique no véu fecham; o foco fica preso nela e volta para a origem. */
export function Modal({ aberto, titulo, onFechar, children, rodape, largura = "m" }: Props) {
  const painel = useRef<HTMLDivElement>(null);
  const id = useId();
  useCamada(aberto, painel, onFechar, { prenderFoco: true });
  if (!aberto) return null;
  return createPortal(
    <div
      className="ui-veu"
      onPointerDown={(e) => {
        if (e.target === e.currentTarget) {
          e.preventDefault();
          onFechar();
        }
      }}
    >
      <div
        ref={painel}
        className={`ui-modal ui-modal-${largura}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby={id}
        tabIndex={-1}
      >
        <header className="ui-modal-topo">
          <h2 id={id} className="ui-titulo">
            {titulo}
          </h2>
          <BotaoIcone
            rotulo="Fechar"
            tamanho="p"
            onClick={onFechar}
            icone={<Icone nome="fechar" />}
          />
        </header>
        <div className="ui-modal-corpo">{children}</div>
        {rodape && <footer className="ui-modal-rodape">{rodape}</footer>}
      </div>
    </div>,
    document.body,
  );
}
