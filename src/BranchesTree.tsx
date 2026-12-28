import { useEffect, useMemo, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { abrirPrDaBranch, descricaoDoAmbiente, type Ambiente } from "./Ambientes";
import { ArvoreAmbiente } from "./ArvoreAmbiente";
import { DesignIcon } from "./DesignIcon";
import { tempoRelativo } from "./gitGrafo";
import { Botao, Campo, Dica } from "./ui";
import { useLeitura } from "./useLeitura";

type Filha = {
  name: string;
  date: string;
  author: string;
  subject: string;
  ahead: number;
  state: "aberta" | "juntada" | "igual";
  local: boolean;
  remote: boolean;
  pr: number | null;
};
type Arvore = { date: string; author: string; subject: string; total: number; children: Filha[] };
type Filtro = "todas" | "aberta" | "juntada";

/** Filhas mostradas por vez. O backend manda no máximo 300. */
const PASSO = 20;
const FILTROS: { id: Filtro; rotulo: string }[] = [
  { id: "todas", rotulo: "Todas" },
  { id: "aberta", rotulo: "Em aberto" },
  { id: "juntada", rotulo: "Já juntadas" },
];

function situacao(f: Filha, ambiente: string): string {
  if (f.state === "juntada") return `Já está na ${ambiente}`;
  if (f.state === "igual") return "Sem commits próprios";
  return `${f.ahead} ${f.ahead === 1 ? "commit" : "commits"} fora da ${ambiente}`;
}

function onde(f: Filha): string {
  if (f.local && f.remote) return "aqui e no servidor";
  return f.local ? "só neste computador" : "só no servidor";
}

/** A branch do ambiente no meio e as filhas dela dos lados, das mais novas para as mais antigas. */
export function BranchesTree({
  root,
  menu,
  version,
  ativo,
  ambiente,
  onStatus,
}: {
  root: string;
  /** Escolha do ambiente, na mesma linha da busca. */
  menu: ReactNode;
  version: number;
  ativo: boolean;
  ambiente: Ambiente;
  onStatus: (msg: string) => void;
}) {
  const { dados, erro } = useLeitura<Arvore>(
    `arvore|${root}|${ambiente.id}`,
    () => invoke("git_env_tree", { env: ambiente.id }),
    version,
    ativo,
  );
  const [quantas, setQuantas] = useState(PASSO);
  const [filtro, setFiltro] = useState<Filtro>("todas");
  const [busca, setBusca] = useState("");
  const [abrindo, setAbrindo] = useState<string | null>(null);
  useEffect(() => setQuantas(PASSO), [root, ambiente.id, filtro, busca]);

  const lista = useMemo(() => {
    const termo = busca.trim().toLowerCase();
    return (dados?.children ?? []).filter(
      (f) =>
        (filtro === "todas" || f.state === filtro) &&
        (!termo || `${f.name} ${f.author} ${f.subject} ${f.pr ?? ""}`.toLowerCase().includes(termo)),
    );
  }, [dados, filtro, busca]);

  const visiveis = lista.slice(0, quantas);
  const faltam = lista.length - visiveis.length;
  const agora = Date.now();

  const abrir = async (f: Filha) => {
    setAbrindo(f.name);
    await abrirPrDaBranch(root, f.name, onStatus);
    setAbrindo(null);
  };

  const filtros = (
    <div className="aa-filtros">
      {menu}
      <Campo
        busca
        rotulo="Buscar branch"
        rotuloOculto
        placeholder="Buscar branch, card, autor ou PR"
        value={busca}
        onChange={(e) => setBusca(e.target.value)}
      />
      <select className="seletor" aria-label="Situação" value={filtro} onChange={(e) => setFiltro(e.target.value as Filtro)}>
        {FILTROS.map((f) => (
          <option key={f.id} value={f.id}>
            {f.rotulo}
          </option>
        ))}
      </select>
    </div>
  );
  if (erro || !dados) {
    return (
      <>
        {filtros}
        {erro ? <p className="error">Não consegui montar o grafo: {erro}</p> : <p className="muted aa-aviso">Lendo as branches…</p>}
      </>
    );
  }

  return (
    <>
      {filtros}
      <ArvoreAmbiente
        tronco={
          <>
            <strong className="aa-nome">{ambiente.name}</strong>
            <span className="aa-dado">
              {descricaoDoAmbiente(ambiente.id)} · {dados.total} {dados.total === 1 ? "branch filha" : "branches filhas"}
            </span>
            <span className="aa-assunto">{dados.subject}</span>
            <span className="aa-dado">
              {dados.author} · {tempoRelativo(dados.date, agora)}
            </span>
          </>
        }
        galhos={visiveis.map((f) => ({
          id: f.name,
          apagado: f.state !== "aberta",
          conteudo: (
            <>
              <strong className="aa-nome">{f.name}</strong>
              <span className="aa-assunto">{f.subject}</span>
              <span className={`aa-situacao ${f.state}`}>{situacao(f, ambiente.name)}</span>
              <span className="aa-dado">
                {f.author} · {tempoRelativo(f.date, agora)} · {onde(f)}
              </span>
              {f.remote && (
                <span>
                  <Botao
                    tamanho="p"
                    variante="fantasma"
                    icone={<DesignIcon name="abrir-externo" size={14} />}
                    desativado={abrindo === f.name}
                    onClick={() => abrir(f)}
                    aria-label={`${f.pr ? `Abrir PR ${f.pr}` : "Abrir PR"} de ${f.name}`}
                  >
                    {f.pr ? `Abrir PR ${f.pr}` : "Abrir PR"}
                  </Botao>
                </span>
              )}
            </>
          ),
        }))}
        continua={faltam > 0}
        rodape={
          faltam > 0 ? (
            <Botao onClick={() => setQuantas((n) => n + PASSO)}>
              Mostrar mais {Math.min(PASSO, faltam)} de {faltam}
            </Botao>
          ) : visiveis.length === 0 ? (
            <p className="muted">Nenhuma branch com esse filtro.</p>
          ) : dados.total > dados.children.length ? (
            <Dica texto="O limite evita que a tela fique lenta. As mais antigas continuam no Git.">
              <p className="muted">
                Mostrando as {dados.children.length} mais recentes de {dados.total}.
              </p>
            </Dica>
          ) : null
        }
      />
    </>
  );
}
