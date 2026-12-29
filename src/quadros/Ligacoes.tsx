import type { Porta, Quadro } from "./modelo";

/** Onde está cada porta, a partir do canto do bloco: "id:entra", "id:sai", "id:sim", "id:nao". */
export type Portas = ReadonlyMap<string, { x: number; y: number }>;

type Props = {
  quadro: Quadro;
  portas: Portas;
  selecao: ReadonlySet<string>;
  rodando: string[];
  /** A que está sendo puxada agora. */
  solta: { de: string; porta: Porta; ate: { x: number; y: number } } | null;
};

type P = { x: number; y: number };
const curva = (a: P, b: P) => {
  const folga = Math.max(40, Math.abs(b.x - a.x) / 2);
  return `M ${a.x} ${a.y} C ${a.x + folga} ${a.y}, ${b.x - folga} ${b.y}, ${b.x} ${b.y}`;
};

/** As linhas entre os blocos. */
export function Ligacoes({ quadro, portas, selecao, rodando, solta }: Props) {
  const onde = (id: string, porta: string): P | null => {
    const b = quadro.itens.find((i) => i.id === id);
    const p = portas.get(`${id}:${porta}`);
    return b && p ? { x: b.x + p.x, y: b.y + p.y } : null;
  };
  const inicio = solta && onde(solta.de, solta.porta || "sai");
  return (
    <>
      <svg className="q-ligacoes" width={1} height={1} aria-hidden="true">
        {quadro.ligacoes.map((l) => {
          const [a, b] = [onde(l.de, l.porta || "sai"), onde(l.para, "entra")];
          if (!a || !b) return null;
          return (
            <g key={l.id} data-id={l.id} className={`q-ligacao${selecao.has(l.id) ? " q-selecionado" : ""}${rodando.includes(l.para) ? " q-correndo" : ""}`}>
              <path className="q-pega" d={curva(a, b)} />
              <path d={curva(a, b)} />
            </g>
          );
        })}
        {solta && inicio && <path className="q-ligacao q-solta" d={curva(inicio, solta.ate)} />}
      </svg>
    </>
  );
}
