import { useLayoutEffect, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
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
   * borda), o irmão anterior (ela vem logo depois da coluna) ou o seguinte (ela vem antes de uma
   * coluna da direita, que cresce para a esquerda).
   */
  mede?: "pai" | "anterior" | "seguinte";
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
  const colunaMedida = () => {
    const el = alca.current;
    if (mede === "pai") return el?.parentElement;
    return (mede === "seguinte" ? el?.nextElementSibling : el?.previousElementSibling) as HTMLElement | null | undefined;
  };
  // Numa coluna da direita, andar para a esquerda é alargar.
  const sinal = mede === "seguinte" ? -1 : 1;
  const agora = () => colunaMedida()?.getBoundingClientRect().width ?? largura ?? min;

  // No automático não há largura escolhida para anunciar: vale a que a coluna tem na tela.
  const [medida, setMedida] = useState<number>();
  useLayoutEffect(() => {
    if (largura !== undefined) return;
    const coluna = colunaMedida();
    if (!coluna) return;
    const ver = () => setMedida(Math.round(coluna.getBoundingClientRect().width));
    ver();
    if (typeof ResizeObserver === "undefined") return;
    const olho = new ResizeObserver(ver);
    olho.observe(coluna);
    return () => olho.disconnect();
  }, [largura, mede]);

  const arrastar = (e: PointerEvent<HTMLDivElement>) => {
    if (e.button !== 0) return;
    e.preventDefault();
    const alvo = e.currentTarget;
    const inicio = e.clientX;
    const base = agora();
    const quanto = (ev: globalThis.PointerEvent) => limitar(base + sinal * (ev.clientX - inicio));
    // Clicar sem arrastar não escolhe largura nenhuma: a coluna continua como estava.
    let arrastou = false;
    const mover = (ev: globalThis.PointerEvent) => {
      if (ev.clientX === inicio) return;
      arrastou = true;
      onMudar(quanto(ev));
    };
    const soltar = (ev: globalThis.PointerEvent) => {
      alvo.removeEventListener("pointermove", mover);
      alvo.releasePointerCapture(ev.pointerId);
      if (arrastou) onSoltar(quanto(ev));
    };
    alvo.setPointerCapture(e.pointerId);
    alvo.addEventListener("pointermove", mover);
    alvo.addEventListener("pointerup", soltar, { once: true });
    alvo.addEventListener("pointercancel", soltar, { once: true });
  };

  const tecla = (e: KeyboardEvent<HTMLDivElement>) => {
    const passos: Record<string, number> = { ArrowLeft: -passo * sinal, ArrowRight: passo * sinal };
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
      aria-valuenow={largura ?? medida}
      aria-valuemin={min}
      aria-valuemax={max}
      title={onAuto ? "Arraste; duplo clique volta ao automático" : "Arraste"}
      tabIndex={0}
      onPointerDown={arrastar}
      onKeyDown={tecla}
      onDoubleClick={onAuto}
    />
  );
}
