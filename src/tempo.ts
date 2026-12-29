/** Tempo relativo em português, a partir de uma data ISO. */
export function tempoRelativo(iso: string, agora: number = Date.now()): string {
  const quando = Date.parse(iso);
  if (Number.isNaN(quando)) return "";
  const min = Math.max(0, Math.round((agora - quando) / 60000));
  if (min < 1) return "agora";
  if (min < 60) return `há ${min} min`;
  const h = Math.round(min / 60);
  if (h < 24) return `há ${h} h`;
  const d = Math.round(h / 24);
  if (d < 30) return `há ${d} ${d === 1 ? "dia" : "dias"}`;
  const m = Math.round(d / 30);
  return `há ${m} ${m === 1 ? "mês" : "meses"}`;
}
