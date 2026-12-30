// Quando uma tela quebra ao desenhar, no lugar da janela vazia fica o que aconteceu e o que fazer.
import { Component, type ReactNode } from "react";
import { BotaoRelatar } from "./RelatarErro";
import { guardarErro } from "./relatoErro";
import { Botao, EstadoDaTela } from "./ui";

// Erros que ninguém tratou ficam guardados para entrar na issue.
window.addEventListener("error", (e) => guardarErro(e.error ?? e.message));
window.addEventListener("unhandledrejection", (e) => guardarErro(e.reason));

export class TelaDeErro extends Component<{ children: ReactNode }, { erro: string | null }> {
  state = { erro: null as string | null };

  static getDerivedStateFromError(e: unknown) {
    const erro = e as Error | null;
    return { erro: erro?.stack?.includes(erro.message) ? erro.stack.split("\n").slice(0, 8).join("\n") : String(e) };
  }

  render() {
    const { erro } = this.state;
    if (erro === null) return this.props.children;
    return (
      <EstadoDaTela
        variante="erro"
        titulo="Esta janela quebrou"
        texto="Recarregue para continuar. Se repetir, registre o erro."
        acoes={
          <>
            <Botao tamanho="p" variante="primario" onClick={() => location.reload()}>
              Recarregar
            </Botao>
            <BotaoRelatar erro={erro} />
          </>
        }
      />
    );
  }
}
