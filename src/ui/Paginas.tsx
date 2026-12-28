import { useState } from "react";
import { Botao } from "./Botao";
import { BotaoIcone } from "./BotaoIcone";

/** Mostra uma lista aos poucos: devolve a parte visível e o botão "Mostrar mais". */
export function useMais<T>(lista: T[], passo: number) {
  const [quantos, setQuantos] = useState(passo);
  const faltam = lista.length - quantos;
  const mais =
    faltam > 0 ? (
      <Botao tamanho="p" bloco onClick={() => setQuantos((n) => n + passo)}>
        Mostrar mais {Math.min(passo, faltam)} de {faltam}
      </Botao>
    ) : null;
  return [lista.slice(0, quantos), mais] as const;
}

/** Troca de página: anterior, "2 de 3" e próxima. Some quando há uma página só. */
export function Paginas({ pagina, total, onMudar }: { pagina: number; total: number; onMudar: (p: number) => void }) {
  if (total <= 1) return null;
  return (
    <nav className="ui-paginas" aria-label="Páginas">
      <BotaoIcone tamanho="p" rotulo="Página anterior" icone={<span>←</span>} desativado={pagina === 0} onClick={() => onMudar(pagina - 1)} />
      <span aria-live="polite">
        {pagina + 1} de {total}
      </span>
      <BotaoIcone tamanho="p" rotulo="Próxima página" icone={<span>→</span>} desativado={pagina >= total - 1} onClick={() => onMudar(pagina + 1)} />
    </nav>
  );
}
