import { useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { IcarusMark } from "./Brand";
import { DesignIcon } from "./DesignIcon";
import { Botao, Dica } from "./ui";
import "./Topo.css";

export type ItemTopo<T extends string> = { id: T; rotulo: string; icone: ReactNode };

type Props<T extends string> = {
  itens: ItemTopo<T>[];
  valor: T;
  onMudar: (id: T) => void;
  /** Quantos itens ficam antes do logo. */
  antes: number;
  /** Só há menu com uma pasta aberta; sem ela fica o logo. */
  comMenu: boolean;
  /** Botões da janela do macOS sobre o começo da faixa. */
  comBotoesDoMac: boolean;
  projeto: { pasta: string; branch: string | null; repositorios: number } | null;
  recarregando: boolean;
  onRecarregar: () => void;
};

/** Faixa do topo: só o menu, com o logo no meio dele e no meio da janela. */
export function Topo<T extends string>({ itens, valor, onMudar, antes, comMenu, comBotoesDoMac, ...info }: Props<T>) {
  const caixa = useRef<HTMLElement>(null);

  // As duas metades são um menu só para o teclado: as setas passam por cima do logo.
  const teclas = (e: KeyboardEvent) => {
    const passo = e.key === "ArrowRight" ? 1 : e.key === "ArrowLeft" ? -1 : 0;
    if (!passo || (e.target as HTMLElement).getAttribute("role") !== "tab") return;
    e.preventDefault();
    const atual = itens.findIndex((i) => i.id === valor);
    const proximo = (atual + passo + itens.length) % itens.length;
    onMudar(itens[proximo].id);
    caixa.current?.querySelectorAll<HTMLElement>('[role="tab"]')[proximo]?.focus();
  };

  const metade = (lista: ItemTopo<T>[], rotulo: string) => (
    <div className="topo-metade" role="tablist" aria-label={rotulo}>
      {lista.map((i) => (
        <button
          key={i.id}
          type="button"
          role="tab"
          aria-selected={i.id === valor}
          aria-label={i.rotulo}
          tabIndex={i.id === valor ? 0 : -1}
          className={`topo-item${i.id === valor ? " ativo" : ""}`}
          onClick={() => onMudar(i.id)}
        >
          <Dica texto={i.rotulo} className="topo-icone">
            {i.icone}
          </Dica>
          <span className="topo-rotulo">{i.rotulo}</span>
        </button>
      ))}
    </div>
  );

  return (
    <header ref={caixa} className={`topbar${comBotoesDoMac ? " topbar-mac" : ""}`} data-tauri-drag-region="deep" onKeyDown={teclas}>
      <div className={comMenu ? "topo-menu" : "topo-menu so-logo"}>
        {comMenu && metade(itens.slice(0, antes), "Visões")}
        <Logo {...info} />
        {comMenu && metade(itens.slice(antes), "Mais visões")}
      </div>
    </header>
  );
}

/** Logo com o cartão de informações, que aparece ao passar o mouse, clicar ou focar. */
function Logo({ projeto, recarregando, onRecarregar }: Pick<Props<string>, "projeto" | "recarregando" | "onRecarregar">) {
  const [aberto, setAberto] = useState(false);
  const [versao, setVersao] = useState("");
  const espera = useRef<number | undefined>(undefined);
  const caixa = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if ("__TAURI_INTERNALS__" in window) getVersion().then(setVersao).catch(() => {});
    return () => window.clearTimeout(espera.current);
  }, []);

  // A pequena espera na saída dá tempo de levar o mouse do logo até o cartão.
  const mudar = (abrir: boolean, ms: number) => {
    window.clearTimeout(espera.current);
    espera.current = window.setTimeout(() => setAberto(abrir), ms);
  };

  return (
    <div
      ref={caixa}
      className="topo-logo-caixa"
      onPointerEnter={() => mudar(true, 150)}
      onPointerLeave={() => mudar(false, 250)}
      onBlur={(e) => !caixa.current?.contains(e.relatedTarget as Node) && mudar(false, 0)}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || !aberto) return;
        e.stopPropagation();
        mudar(false, 0);
      }}
    >
      <button type="button" className="topo-logo" aria-label="Sobre o Icarus" aria-expanded={aberto} onClick={() => mudar(true, 0)}>
        <IcarusMark size={30} />
      </button>
      {aberto && (
        <div className="topo-cartao" role="group" aria-label="Informações do Icarus">
          <strong className="topo-nome">Icarus {versao}</strong>
          <span className="topo-dado">Gerado em {new Date(__GERADO_EM__).toLocaleString("pt-BR", { dateStyle: "short", timeStyle: "short" })}</span>
          {projeto && (
            <dl className="topo-dados">
              <dt>Pasta</dt>
              <dd>{projeto.pasta}</dd>
              {projeto.branch && (
                <>
                  <dt>Branch</dt>
                  <dd>{projeto.branch}</dd>
                </>
              )}
              {projeto.repositorios > 1 && (
                <>
                  <dt>Repositórios</dt>
                  <dd>{projeto.repositorios}</dd>
                </>
              )}
            </dl>
          )}
          {projeto && (
            <Botao bloco icone={<DesignIcon name="atualizar" size={14} />} desativado={recarregando} onClick={onRecarregar}>
              {recarregando ? "Recarregando…" : "Recarregar nesta pasta"}
            </Botao>
          )}
        </div>
      )}
    </div>
  );
}
