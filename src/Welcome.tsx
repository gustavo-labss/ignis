import { AbrirPastaOuArquivo } from "./AbrirPastaOuArquivo";
import { EscolhaDaConta } from "./EscolhaDaConta";
import { Planeta } from "./Marca";
import { SHORTCUTS, rotuloAtalho } from "./commands";
import { Botao } from "./ui";

type Props = {
  onAbrirPasta: () => void;
  onAbrirArquivo: () => void;
  onOpenPalette: () => void;
};

/** Tela inicial, mostrada quando os bots não estão no menu principal desta janela e não há pasta aberta. */
export function Welcome({ onAbrirPasta, onAbrirArquivo, onOpenPalette }: Props) {
  return (
    // O conteúdo vai num bloco só, centralizado pela margem automática: em janela baixa
    // dá para rolar até o topo, em vez de o logo ficar cortado.
    <section className="welcome" aria-label="Início">
      <div className="welcome-conteudo">
        <Planeta tamanho={160} className="welcome-planeta" />
        <h1>Comece seu voo.</h1>
        <p className="welcome-sub">Abra uma pasta ou um arquivo e escreva o próximo projeto, sem distrações.</p>
        <div className="welcome-actions">
          <AbrirPastaOuArquivo grande onPasta={onAbrirPasta} onArquivo={onAbrirArquivo} />
          <Botao tamanho="g" desativado dica="Abra uma pasta primeiro: o terminal começa dentro dela">
            Novo terminal
          </Botao>
          <Botao tamanho="g" onClick={onOpenPalette}>
            Comandos <kbd>{rotuloAtalho(SHORTCUTS.palette)}</kbd>
          </Botao>
        </div>
        <EscolhaDaConta />
      </div>
    </section>
  );
}
