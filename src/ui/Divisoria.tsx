import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import "./ui.css";

type Props = {
  /** O que o leitor de tela anuncia, por exemplo "Largura da coluna A fazer". */
  rotulo: string;
  /** Largura atual em px, quando o chamador a guarda. Ausente quando a coluna está no automático. */
  largura?: number;
  min: number;
  max: number;
  /**
   * Qual elemento esta divisória ajusta: o pai (ela fica dentro da coluna, posicionada por cima da
   * borda) ou o irmão anterior (ela vem logo depois da coluna, numa grade de duas colunas).
   */
  mede?: "pai" | "anterior";
  /** Quanto o teclado move por vez. */
  passo?: number;
  /** Durante o arrasto, a cada movimento. */
  onMudar: (px: number) => void;
  /** Ao soltar: hora de guardar a escolha. */
  onSoltar: (px: number) => void;
  /** Duplo clique ou Backspace: volta à largura automática. */
  onAuto?: () => void;
};

/**
 * Alça entre duas colunas. Arrasta com o ponteiro e também anda pelo teclado, com as setas,
 * para quem não usa mouse. O desenho é o mesmo das divisórias das três colunas da janela.
 */
export function Divisoria({ rotulo, largura, min, max, mede = "anterior", passo = 16, onMudar, onSoltar, onAuto }: Props) {
  const alca = useRef<HTMLDivElement>(null);
  const limitar = (px: number) => Math.round(Math.min(max, Math.max(min, px)));
  const agora = () => {
    const el = alca.current;
    const coluna = mede === "pai" ? el?.parentElement : el?.previousElementSibling;
    return coluna?.getBoundingClientRect().width ?? largura ?? min;
  };

  const arrastar = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const alvo = e.currentTarget;
    const inicio = e.clientX;
    const base = agora();
    const quanto = (ev: globalThis.PointerEvent) => limitar(base + ev.clientX - inicio);
    const mover = (ev: globalThis.PointerEvent) => onMudar(quanto(ev));
    const soltar = (ev: globalThis.PointerEvent) => {
      alvo.removeEventListener("pointermove", mover);
      alvo.releasePointerCapture(ev.pointerId);
      onSoltar(quanto(ev));
    };
    alvo.setPointerCapture(e.pointerId);
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", soltar, { once: true });
    alvo.addEventListener("pointercancel", soltar, { once: true });
  };

  const tecla = (e: KeyboardEvent<HTMLDivElement>) => {
    const passos: Record<string, number> = { ArrowLeft: -passo, ArrowRight: passo };
    if (e.key in passos) {
      e.preventDefault();
      const px = limitar(agora() + passos[e.key]);
      onMudar(px);
      onSoltar(px);
      return;
    }
    if (onAuto && (e.key === "Backspace" || e.key === "Delete")) {
      e.preventDefault();
      onAuto();
    }
  };

  return (
    <div
      ref={alca}
      className={`ui-divisoria ui-divisoria-${mede === "pai" ? "dentro" : "grade"}`}
      role="separator"
      aria-orientation="vertical"
      aria-label={rotulo}
      aria-valuenow={largura}
      aria-valuemin={min}
      aria-valuemax={max}
      tabIndex={0}
      onPointerDown={arrastar}
      onKeyDown={tecla}
      onDoubleClick={onAuto}
    />
  );
}
