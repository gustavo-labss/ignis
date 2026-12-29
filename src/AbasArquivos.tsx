import { useEffect, useRef } from "react";
import { Botao, BotaoIcone, BotaoNovaJanela, Icone } from "./ui";

type Aba = { path: string; name: string; content: string; saved: string };

type Props = {
  abas: Aba[];
  ativa: string | null;
  onAtivar: (path: string) => void;
  onFechar: (path: string) => void;
  onNovaJanela?: () => void;
};

/**
 * Abas dos arquivos abertos, na linguagem do menu principal: trilho elevado e a aba ativa afundada.
 * Nome longo corta com "…" (a dica mostra o caminho) e o "×" continua à vista; muitas abas rolam.
 */
export function AbasArquivos({ abas, ativa, onAtivar, onFechar, onNovaJanela }: Props) {
  const trilho = useRef<HTMLDivElement>(null);

  // A aba escolhida (pela árvore, por exemplo) rola para dentro da vista.
  useEffect(() => {
    trilho.current?.querySelector(".aba-ativa")?.scrollIntoView({ block: "nearest", inline: "nearest" });
  }, [ativa, abas.length]);

  return (
    <div className="abas">
      <div className="abas-trilho" role="tablist" aria-label="Arquivos abertos" ref={trilho}>
        {abas.map((f) => {
          const eAtiva = f.path === ativa;
          return (
            <div key={f.path} className={`aba${eAtiva ? " aba-ativa" : ""}`}>
              <Botao
                variante="fantasma"
                tamanho="p"
                role="tab"
                aria-selected={eAtiva}
                className="aba-nome"
                dica={f.path}
                onClick={() => onAtivar(f.path)}
              >
                <span className="ui-corte">{f.name}</span>
                {f.content !== f.saved && <span className="aba-suja">●</span>}
              </Botao>
              <BotaoIcone
                rotulo={`Fechar ${f.name}`}
                tamanho="p"
                className="aba-fechar"
                icone={<Icone nome="fechar" />}
                onClick={() => onFechar(f.path)}
              />
            </div>
          );
        })}
      </div>
      <BotaoNovaJanela onClick={onNovaJanela} />
    </div>
  );
}
