// A moldura do Detalhe: título, botão de fechar, o conteúdo que rola e os botões embaixo.
import type { ReactNode } from "react";
import { BotaoIcone, Icone } from "../ui";

export function Painel({ titulo, onFechar, rodape, children }: { titulo: string; onFechar: () => void; rodape?: ReactNode; children: ReactNode }) {
  return (
    <aside className="git-detalhe" aria-label="Detalhe">
      <header>
        <h2>{titulo}</h2>
        <BotaoIcone rotulo="Fechar detalhe" tamanho="p" icone={<Icone nome="fechar" />} onClick={onFechar} />
      </header>
      <div className="git-detalhe-corpo">{children}</div>
      {rodape && <footer>{rodape}</footer>}
    </aside>
  );
}
