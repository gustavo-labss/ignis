// A árvore de commits, usada pelo Histórico (coluna direita) e pela página Grafo. O desenho (colunas,
// curvas e cores por branch) é o mesmo nos dois; só as medidas mudam.
import { TextoCortavel, Dica } from "./ui";
import { tempoRelativo, type GraphLayout } from "./gitGrafo";
import "./ArvoreGit.css";

export type Medidas = {
  /** Altura de cada linha (um commit). */
  linha: number;
  /** Distância entre colunas. */
  coluna: number;
  /** Espaço antes da primeira coluna e depois da última. */
  margem: number;
  /** Raio da bolinha; a do commit mais novo usa `raioPonta`. */
  raio: number;
  raioPonta: number;
  /** Espessura das linhas; a da main usa `tracoMain`. */
  traco: number;
  tracoMain: number;
};

/** Medidas do Histórico, o visual aprovado: é o padrão. */
export const MEDIDAS_HISTORICO: Medidas = {
  linha: 44,
  coluna: 14,
  margem: 10,
  raio: 4.5,
  raioPonta: 6,
  traco: 2,
  tracoMain: 3,
};

/** Curva só na linha da saída e reta dali em diante: linhas longas não se cruzam pelo caminho. */
function caminho(x1: number, y1: number, x2: number, y2: number, linha: number): string {
  if (x1 === x2) return `M ${x1} ${y1} V ${y2}`;
  // Para a direita sai logo; para a esquerda (encontro) desce na própria coluna e vira no fim.
  const [a, b] = x2 > x1 ? [y1, y1 + linha] : [y2 - linha, y2];
  const meio = (a + b) / 2;
  return `M ${x1} ${y1} V ${a} C ${x1} ${meio}, ${x2} ${meio}, ${x2} ${b} V ${y2}`;
}

/** Largura máxima das colunas do desenho, em px. */
const LARGURA_MAX = 112;

export function ArvoreGit({ layout, medidas = MEDIDAS_HISTORICO }: { layout: GraphLayout; medidas?: Medidas }) {
  const { linha, margem, raio, raioPonta, traco, tracoMain } = medidas;
  // Com muitas branches ao mesmo tempo as colunas se apertam, para sobrar lugar para o texto.
  const coluna = Math.max(4, Math.min(medidas.coluna, LARGURA_MAX / layout.lanes));
  const agora = Date.now();
  const largura = margem * 2 + layout.lanes * coluna;
  const altura = layout.rows.length * linha;
  const x = (lane: number) => margem + lane * coluna + coluna / 2;
  const y = (row: number) => row * linha + linha / 2;

  return (
    <div className="arvore">
      <svg width={largura} height={altura} className="arvore-desenho" aria-hidden="true">
        {layout.edges.map((e, i) => {
          const x1 = x(e.fromLane);
          const y1 = y(e.fromRow);
          const x2 = x(e.toLane);
          const y2 = y(e.toRow);
          return (
            <path
              key={i}
              d={caminho(x1, y1, x2, y2, linha)}
              fill="none"
              stroke={e.color}
              strokeWidth={e.main ? tracoMain : traco}
              strokeLinecap="round"
            />
          );
        })}
        {layout.rows.map((r) => (
          <circle key={r.commit.hash} cx={x(r.lane)} cy={y(r.row)} r={r.row === 0 ? raioPonta : raio} fill={r.color} />
        ))}
      </svg>
      <ol className="arvore-linhas">
        {layout.rows.map((r) => (
          <li key={r.commit.hash} style={{ height: linha }}>
            <TextoCortavel texto={r.commit.subject} className="arvore-msg" />
            {/* Em coluna estreita o código do commit sai da linha e fica só na dica. */}
            <Dica texto={`${r.commit.short} · ${r.commit.author} · ${tempoRelativo(r.commit.date, agora)}`} bloco>
              <span className="ui-corte arvore-meta">
                <span className="arvore-hash">{r.commit.short} · </span>
                {r.commit.author} · {tempoRelativo(r.commit.date, agora)}
              </span>
            </Dica>
          </li>
        ))}
      </ol>
    </div>
  );
}
