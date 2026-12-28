// Marca do Icarus: três lâminas em forma de asa, sem fundo, na cor de destaque do tema.
// O ícone do aplicativo (com a placa grafite) fica em src-tauri/icons.

type MarkProps = { size?: number; cor?: string };

export function IcarusMark({ size = 24, cor = "var(--accent)" }: MarkProps) {
  return (
    <svg className="icarus-mark" width={size} height={size} viewBox="230 211 820 820" fill={cor} aria-hidden="true" focusable="false">
      <polygon points="245,1020 480,645 1035,222 918,482 475,752" />
      <polygon points="245,1020 475,752 946,525 838,692 465,845" opacity={0.68} />
      <polygon points="245,1020 465,845 838,745 735,848 438,915" opacity={0.42} />
    </svg>
  );
}
