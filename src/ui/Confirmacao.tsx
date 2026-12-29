import { useEffect, useRef } from "react";
import { Botao } from "./Botao";
import { Modal } from "./Modal";
import "./ignis.css";

type Props = {
  aberto: boolean;
  titulo: string;
  /** O que vai acontecer, em uma ou duas linhas, sem rodeio. */
  texto: string;
  /** Itens afetados, quando ajuda ver a lista (arquivos, branches). */
  detalhes?: string[];
  /** Texto do botão que faz a coisa. Use o verbo, não "OK". */
  rotuloConfirmar?: string;
  rotuloCancelar?: string;
  /** Ação que não dá para desfazer: o botão fica vermelho. */
  perigo?: boolean;
  /** Em andamento: os botões travam e o texto do confirmar muda. */
  ocupado?: boolean;
  aoConfirmar: () => void;
  aoCancelar: () => void;
};

/**
 * Pergunta antes de uma ação séria. Uma só forma para apagar, descartar e sair sem salvar.
 *
 * O foco começa no botão de cancelar, para que um Enter distraído não apague nada; Esc e o
 * clique fora cancelam (vem do Modal), e o foco volta para onde estava.
 */
export function Confirmacao({
  aberto,
  titulo,
  texto,
  detalhes,
  rotuloConfirmar = "Confirmar",
  rotuloCancelar = "Cancelar",
  perigo,
  ocupado,
  aoConfirmar,
  aoCancelar,
}: Props) {
  const cancelar = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    if (aberto) cancelar.current?.focus();
  }, [aberto]);

  return (
    <Modal
      aberto={aberto}
      titulo={titulo}
      largura="p"
      onFechar={() => !ocupado && aoCancelar()}
      rodape={
        <>
          <Botao ref={cancelar} onClick={aoCancelar} desativado={ocupado}>
            {rotuloCancelar}
          </Botao>
          <Botao variante={perigo ? "perigo" : "primario"} onClick={aoConfirmar} desativado={ocupado}>
            {ocupado ? "Aguarde…" : rotuloConfirmar}
          </Botao>
        </>
      }
    >
      <p className="ig-confirmar-texto">{texto}</p>
      {detalhes && detalhes.length > 0 && (
        <ul className="ig-confirmar-lista">
          {detalhes.map((d) => (
            <li key={d}>{d}</li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
