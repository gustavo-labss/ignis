// Marca do IGNIS: o planeta e o nome.
//
// Planeta: dois desenhos, um para fundo escuro (planeta) e outro para fundo claro (gravura).
// Cada um vem em 32, 64, 128 e 256 px; o navegador escolhe pelo srcset, então mostrar 22 px
// não baixa o arquivo grande da pasta da marca. O selo antigo não é mais usado.
//
// Nome: as letras vêm do SVG da marca, em contornos. Não há fonte baixada da internet.

import { useThemeState } from "./themes";
import { fundoClaro } from "./corDoFundo";
import { NOME_ESCALA, NOME_LETRAS, NOME_VIEWBOX } from "./assets/marca/nomeIgnis";
import planeta32 from "./assets/marca/planeta-32.webp";
import planeta64 from "./assets/marca/planeta-64.webp";
import planeta128 from "./assets/marca/planeta-128.webp";
import planeta256 from "./assets/marca/planeta-256.webp";
import gravura32 from "./assets/marca/gravura-32.webp";
import gravura64 from "./assets/marca/gravura-64.webp";
import gravura128 from "./assets/marca/gravura-128.webp";
import gravura256 from "./assets/marca/gravura-256.webp";
import "./Marca.css";

const ESCURO = [planeta32, planeta64, planeta128, planeta256];
const CLARO = [gravura32, gravura64, gravura128, gravura256];
const LARGURAS = [32, 64, 128, 256];

/** Vive em corDoFundo.ts, junto com a leitura da cor real de um elemento. Segue saindo daqui. */
export { fundoClaro };

type PlanetaProps = {
  /** Lado em px. 22 na faixa do topo, 36 no diálogo do terminal. */
  tamanho?: number;
  /** Força o desenho; sem isto, segue o fundo do tema. */
  fundo?: "escuro" | "claro";
  /** Texto para leitor de tela. Sem ele, o planeta é só enfeite. */
  rotulo?: string;
  className?: string;
};

/** Planeta da marca, no tamanho pedido. */
export function Planeta({ tamanho = 22, fundo, rotulo, className }: PlanetaProps) {
  const tema = useThemeState();
  const claro = fundo ? fundo === "claro" : fundoClaro(tema.colors.bg1);
  const fontes = claro ? CLARO : ESCURO;
  return (
    <img
      className={className ? `marca-planeta ${className}` : "marca-planeta"}
      src={fontes[1]}
      srcSet={fontes.map((src, i) => `${src} ${LARGURAS[i]}w`).join(", ")}
      sizes={`${tamanho}px`}
      width={tamanho}
      height={tamanho}
      alt={rotulo ?? ""}
      aria-hidden={rotulo ? undefined : true}
      draggable={false}
    />
  );
}

type NomeProps = {
  /** Altura das letras em px. */
  altura?: number;
  /** Texto para leitor de tela. Sem ele, o nome é só enfeite (já há texto ao lado). */
  rotulo?: string;
  className?: string;
};

/** Nome IGNIS em contornos, na cor do texto em volta. */
export function NomeIgnis({ altura = 16, rotulo = "IGNIS", className }: NomeProps) {
  const [, , largura, alta] = NOME_VIEWBOX.split(" ").map(Number);
  return (
    <svg
      className={className ? `marca-nome ${className}` : "marca-nome"}
      viewBox={NOME_VIEWBOX}
      width={Math.round((altura * largura) / alta)}
      height={altura}
      role={rotulo ? "img" : undefined}
      aria-label={rotulo || undefined}
      aria-hidden={rotulo ? undefined : true}
      focusable="false"
    >
      <g transform={NOME_ESCALA} fill="currentColor">
        {NOME_LETRAS.map((letra) => (
          <path key={letra.t} transform={`translate(${letra.t})`} d={letra.d} />
        ))}
      </g>
    </svg>
  );
}

/** Planeta e nome lado a lado. O nome é o rótulo; o planeta fica como enfeite. */
export function Marca({ tamanho = 22, fundo, className }: { tamanho?: number; fundo?: "escuro" | "claro"; className?: string }) {
  return (
    <span className={className ? `marca ${className}` : "marca"}>
      <Planeta tamanho={tamanho} fundo={fundo} />
      <NomeIgnis altura={Math.round(tamanho * 0.62)} />
    </span>
  );
}
