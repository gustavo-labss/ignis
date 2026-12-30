// O botão que abre uma pasta ou um arquivo: o "+" ao lado da pasta atual e o botão da tela inicial.
// São duas opções porque a janela do sistema não deixa escolher pasta e arquivo de uma vez só.
import { useRef, useState, type ReactNode } from "react";
import { open as openDialog } from "@tauri-apps/plugin-dialog";
import { Botao, BotaoIcone, Icone, MenuDeContexto } from "./ui";
import { normalizar } from "./caminhos";

export { dentroDaPasta, pastaDoArquivo } from "./caminhos";

// A janela do sistema devolve "\" no Windows; o resto do IGNIS trabalha com "/".
/** Escolhe uma pasta na janela do sistema. */
export const escolherPasta = async (): Promise<string | null> => {
  const escolhido = await openDialog({ directory: true, multiple: false });
  return typeof escolhido === "string" ? normalizar(escolhido) : null;
};

/** Escolhe um arquivo na janela do sistema. */
export const escolherArquivo = async (): Promise<string | null> => {
  const escolhido = await openDialog({ directory: false, multiple: false });
  return typeof escolhido === "string" ? normalizar(escolhido) : null;
};

type Props = {
  /** Botão grande com texto, para a tela inicial; sem isto, é o "+" do cabeçalho da árvore. */
  grande?: boolean;
  onPasta: () => void;
  onArquivo: () => void;
};

const ROTULO = "Abrir pasta ou arquivo";

/** Botão com as duas opções: abrir pasta ou abrir arquivo. */
export function AbrirPastaOuArquivo({ grande, onPasta, onArquivo }: Props) {
  const caixa = useRef<HTMLSpanElement>(null);
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  // O menu nasce logo abaixo do botão, encostado à esquerda dele.
  const abrir = () => {
    // Com o menu aberto, o mesmo botão fecha.
    if (menu) {
      setMenu(null);
      return;
    }
    const r = caixa.current?.getBoundingClientRect();
    setMenu(r ? { x: r.left, y: r.bottom + 4 } : { x: 0, y: 0 });
  };
  const escolher = (acao: () => void) => () => {
    setMenu(null);
    acao();
  };
  const botao: ReactNode = grande ? (
    <Botao variante="primario" tamanho="g" aria-haspopup="menu" aria-expanded={!!menu} onClick={abrir}>
      {ROTULO}
    </Botao>
  ) : (
    <BotaoIcone
      rotulo={ROTULO}
      tamanho="p"
      icone={<Icone nome="mais" />}
      aria-haspopup="menu"
      aria-expanded={!!menu}
      onClick={abrir}
    />
  );
  return (
    <span className="abrir-pasta-ou-arquivo" ref={caixa}>
      {botao}
      {menu && (
        <MenuDeContexto
          x={menu.x}
          y={menu.y}
          rotulo={ROTULO}
          ancora={caixa}
          opcoes={[
            { texto: "Abrir pasta…", onEscolher: escolher(onPasta) },
            { texto: "Abrir arquivo…", onEscolher: escolher(onArquivo) },
          ]}
          onFechar={() => setMenu(null)}
        />
      )}
    </span>
  );
}
