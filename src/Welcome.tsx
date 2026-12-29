import { useState } from "react";
import { FormularioConta } from "./FormularioConta";
import { useSincronia } from "./sincronia";
import { NomeIgnis, Planeta } from "./Marca";
import { SHORTCUTS, rotuloAtalho } from "./commands";
import { Botao } from "./ui";

type Props = {
  onOpenFolder: () => void;
  onOpenPalette: () => void;
};

const SEM_CONTA = "ignis.semConta";
const jaEscolheu = () => {
  try {
    return localStorage.getItem(SEM_CONTA) === "1";
  } catch {
    return true;
  }
};

/** Na primeira vez, pergunta se a pessoa quer uma conta. Usar sem é uma escolha como a outra. */
function EscolhaDaConta() {
  const { info } = useSincronia();
  const [aberta, setAberta] = useState(() => !jaEscolheu());
  if (!info?.nuvem) return null;
  if (info.conta) return <p className="muted">Você está em {info.conta.email}.</p>;
  if (!aberta) {
    return (
      <Botao tamanho="p" variante="fantasma" onClick={() => setAberta(true)}>
        Entrar numa conta
      </Botao>
    );
  }
  return (
    <div className="welcome-conta">
      <FormularioConta />
      <Botao
        bloco
        onClick={() => {
          try {
            localStorage.setItem(SEM_CONTA, "1");
          } catch {
            // Pergunta de novo na próxima vez.
          }
          setAberta(false);
        }}
      >
        Usar sem conta
      </Botao>
    </div>
  );
}

/** Tela inicial, mostrada quando nenhuma pasta está aberta. */
export function Welcome({ onOpenFolder, onOpenPalette }: Props) {
  return (
    // O conteúdo vai num bloco só, com margem automática: assim ele fica no meio da tela e,
    // em janela baixa, dá para rolar até o topo em vez de o logo ficar cortado.
    <section className="welcome ig-horizonte" aria-label="Início">
      <div className="welcome-conteudo">
        <div className="welcome-marca">
          <Planeta tamanho={160} className="welcome-planeta" />
          <NomeIgnis altura={30} className="welcome-nome" />
        </div>
        <h1>Comece um projeto.</h1>
        <p className="welcome-sub">Abra uma pasta e escreva o próximo projeto, sem distrações.</p>
        <div className="welcome-actions">
          <Botao variante="primario" tamanho="g" onClick={onOpenFolder}>
            Abrir pasta
          </Botao>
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
