// A barra da tela de Git: lista, repositório, branch atual, ambiente, ações, busca e tela cheia.
import { useState, type KeyboardEvent, type ReactNode } from "react";
import { Botao, BotaoIcone, BotaoNovaJanela, Campo, Icone, MenuDeContexto } from "../ui";
import type { Ambiente } from "./lista";

type Props = {
  seletor?: ReactNode;
  lista: boolean;
  onLista: () => void;
  branch: string;
  onBranch: () => void;
  ambientes: Ambiente[];
  ambiente: Ambiente | null;
  onAmbiente: (id: string) => void;
  soValorDoAmbiente: boolean;
  soIcones: boolean;
  emDuas: boolean;
  onAtualizar: () => void;
  /** Commits a enviar; null quando não há o que enviar. */
  enviar: number | null;
  enviando: boolean;
  onEnviar: () => void;
  busca: string;
  onBusca: (v: string) => void;
  /** Enter vai ao próximo achado; Shift+Enter, ao anterior. */
  onIr: (passo: number) => void;
  achados: number | null;
  total: number;
  full?: boolean;
  onToggleFull?: () => void;
  onNovaJanela?: () => void;
};

export function BarraDoGit(p: Props) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const teclas = (e: KeyboardEvent) => {
    if (e.key !== "Enter") return;
    e.preventDefault();
    p.onIr(e.shiftKey ? -1 : 1);
  };
  // Sem outro ambiente além da principal, não há o que filtrar.
  const temAmbiente = p.ambientes.some((a) => a.id !== "main");
  const valor = p.ambiente?.label ?? "Todos";
  const acao = (rotulo: string, icone: ReactNode, onClick: () => void, extra?: ReactNode, desativado?: boolean, dica?: string) =>
    p.soIcones ? (
      <Botao variante="fantasma" className="git-acao" aria-label={rotulo} dica={dica ?? rotulo} desativado={desativado} icone={icone} onClick={onClick}>
        {extra}
      </Botao>
    ) : (
      <Botao variante="fantasma" className="git-acao" dica={dica} desativado={desativado} icone={icone} onClick={onClick}>
        {rotulo}
        {extra}
      </Botao>
    );

  return (
    <div className={`git-barra${p.emDuas ? " em-duas" : ""}`}>
      <div className="git-barra-onde">
        <BotaoIcone rotulo="Mostrar ou esconder a lista" aria-expanded={p.lista} ativo={p.lista} icone={<Icone nome="painel" />} onClick={p.onLista} />
        {p.seletor}
        <Botao className="git-branch-atual" dica={`Branch atual: ${p.branch}`} icone={<Icone nome="git-branches" />} onClick={p.onBranch}>
          <span className="ui-corte">{p.branch}</span>
        </Botao>
        {temAmbiente && (
          <Botao
            aria-haspopup="menu"
            aria-expanded={!!menu}
            aria-label={`Ambiente: ${valor}`}
            onClick={(e) => {
              const r = e.currentTarget.getBoundingClientRect();
              setMenu({ x: r.left, y: r.bottom + 4 });
            }}
          >
            {p.soValorDoAmbiente ? valor : `Ambiente: ${valor}`}
            <Icone nome="seta-baixo-simples" />
          </Botao>
        )}
      </div>
      <div className="git-barra-acoes">
        {acao("Atualizar", <Icone nome="atualizar" />, p.onAtualizar)}
        {acao(
          "Push",
          <Icone nome="enviar" />,
          p.onEnviar,
          p.enviar ? <span className="git-contador">{p.enviar}</span> : null,
          p.enviar === null || p.enviando,
          p.enviar === null ? "Nada para enviar" : p.enviando ? "Enviando…" : undefined,
        )}
      </div>
      <div className="git-barra-fim">
        <Campo
          busca
          className="git-busca"
          rotulo="Buscar branch, commit, autor ou PR"
          rotuloOculto
          placeholder="Buscar em tudo"
          value={p.busca}
          onChange={(e) => p.onBusca(e.target.value)}
          onKeyDown={teclas}
        />
        {p.achados !== null && (
          <span className="git-achados" role="status">
            {p.achados ? `${p.achados} de ${p.total}` : "nada"}
          </span>
        )}
        <BotaoNovaJanela tamanho="m" onClick={p.onNovaJanela} />
        {p.onToggleFull && <BotaoIcone rotulo="Tela cheia" ativo={!!p.full} onClick={p.onToggleFull} icone={<Icone nome="tela-cheia" />} />}
      </div>
      {menu && (
        <MenuDeContexto
          x={menu.x}
          y={menu.y}
          rotulo="Ambiente"
          opcoes={[{ id: "todos", label: "Todos" }, ...p.ambientes].map((a) => ({
            texto: (p.ambiente?.id ?? "todos") === a.id ? `✓ ${a.label}` : a.label,
            onEscolher: () => p.onAmbiente(a.id),
          }))}
          onFechar={() => setMenu(null)}
        />
      )}
    </div>
  );
}
