import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { newId, tituloDaNota } from "./board";
import { Daily } from "./Daily";
import { comoMotivo } from "./erros";
import { arquivoDaNota, gravarNota } from "./gravarTexto";
import { telaDaqui } from "./janelas";
import { doDisco, oQueFaltou } from "./pendencias";
import { participar } from "./sincronia";
import { Botao, BotaoNovaJanela, Dica } from "./ui";
import { useLarguraDaLista } from "./LarguraDaLista";

const ABERTA = "ignis.notas.aberta";
/** Ao ir para a janela dela, ou voltar, a tela continua na mesma anotação. Abrir o IGNIS começa pela daily. */
let continuar = !!telaDaqui();

type Nota = { id: string; text: string; changed: number; archived: boolean };
type Props = { version: number; /** Muda a cada importação. */ importadas: number; onStatus: (msg: string) => void; onNovaJanela?: () => void };

const quando = (ms: number) =>
  new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Daily e anotações livres: as mesmas em qualquer projeto. */
export function Anotacoes({ version, importadas, onStatus, onNovaJanela }: Props) {
  const [notas, setNotas] = useState<Nota[] | null>(null);
  // null = a daily está aberta.
  const [aberta, setAberta] = useState<string | null>(() => (continuar && localStorage.getItem(ABERTA)) || null);
  useEffect(() => {
    continuar = true;
    localStorage.setItem(ABERTA, aberta ?? "");
  }, [aberta]);
  // Só faz diferença sem largura para as duas partes: aí aparece a lista ou o que está aberto.
  const [naLista, setNaLista] = useState(false);
  const lista = useLarguraDaLista("notas", 180, 400, "var(--notas-lista)", "da lista de anotações");
  const pendente = useRef<Nota | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const campo = useRef<HTMLTextAreaElement>(null);
  const gravando = useRef<Promise<unknown>>(Promise.resolve());

  const gravar = useCallback(() => {
    window.clearTimeout(timer.current);
    const nota = pendente.current;
    if (!nota) return gravando.current;
    pendente.current = null;
    // O que o disco recusar fica esperando em `pendencias`, uma por anotação: salvar outra não
    // apaga esta, e trocar de anotação não leva junto o que não foi gravado.
    gravando.current = gravarNota(nota.id, nota.text).then((motivo) => void (motivo && onStatus(motivo)));
    return gravando.current;
  }, [onStatus]);

  const ler = useCallback(async () => {
    try {
      const lidas = await invoke<Nota[]>("notes_list");
      // O que o disco recusou volta à tela; se a conta trouxe algo mais novo, vale o da conta.
      const doDiscoOuFalha = lidas.map((n) => ({ ...n, text: doDisco(arquivoDaNota(n.id), n.text) }));
      // O que está sendo escrito agora vale mais que o disco.
      const p = pendente.current;
      const outras = p ? [p, ...doDiscoOuFalha.filter((n) => n.id !== p.id)] : doDiscoOuFalha;
      // Uma recém-criada, ainda em branco, não está no disco; uma que o disco recusou também não.
      setNotas((prev) => [
        ...(prev ?? []).filter((n) => (!n.text.trim() || oQueFaltou(arquivoDaNota(n.id))) && !outras.some((o) => o.id === n.id)),
        ...outras,
      ]);
    } catch (e) {
      onStatus(`Não consegui ler as anotações: ${comoMotivo(e)}.`);
    }
  }, [onStatus]);

  // Lê de novo quando algo foi importado ou veio de outro computador.
  useEffect(() => {
    void gravar();
    void ler();
  }, [gravar, ler, importadas]);
  useEffect(() => participar({ assunto: "notas", gravar, reler: ler }), [gravar, ler]);

  // Salva o que falta ao trocar de projeto ou sair da janela.
  useEffect(() => {
    const sair = () => void gravar();
    window.addEventListener("blur", sair);
    window.addEventListener("beforeunload", sair);
    return () => {
      window.removeEventListener("blur", sair);
      window.removeEventListener("beforeunload", sair);
      sair();
    };
  }, [gravar]);

  useEffect(() => {
    if (aberta) campo.current?.focus();
  }, [aberta]);

  const abrir = (id: string | null) => {
    gravar();
    // Anotação que ficou em branco não é guardada.
    setNotas((prev) => prev?.filter((n) => n.id === id || n.text.trim()) ?? prev);
    setAberta(id);
    setNaLista(false);
  };

  const nova = () => {
    const id = newId();
    abrir(id);
    setNotas((prev) => [{ id, text: "", changed: Date.now(), archived: false }, ...(prev ?? [])]);
  };

  const mudar = (id: string, text: string) => {
    const nota = { id, text, changed: Date.now(), archived: false };
    setNotas((prev) => prev?.map((n) => (n.id === id ? nota : n)) ?? prev);
    pendente.current = nota;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(gravar, 500);
  };

  const arquivar = async (nota: Nota, archived: boolean) => {
    gravar();
    try {
      await invoke("note_archive", { id: nota.id, archived });
      setNotas((prev) => prev?.map((n) => (n.id === nota.id ? { ...n, archived } : n)) ?? prev);
      if (archived) setAberta(null);
      onStatus(archived ? "Anotação arquivada." : "Anotação restaurada.");
    } catch (e) {
      onStatus(String(e));
    }
  };

  const excluir = async (nota: Nota) => {
    if (nota.text.trim()) {
      const sim = await ask(`Excluir "${tituloDaNota(nota.text)}"? Não dá para desfazer.`, { title: "Anotações", kind: "warning" });
      if (!sim) return;
    }
    pendente.current = { ...nota, text: "" };
    gravar();
    setNotas((prev) => prev?.filter((n) => n.id !== nota.id) ?? prev);
    setAberta(null);
  };

  const ativas = notas?.filter((n) => !n.archived) ?? [];
  const arquivadas = notas?.filter((n) => n.archived) ?? [];
  const item = (n: Nota) => (
    <Dica key={n.id} texto={tituloDaNota(n.text)} soCortado bloco>
      <button className={`nota-item${n.id === aberta ? " ativa" : ""}`} aria-current={n.id === aberta} onClick={() => abrir(n.id)}>
        <span className="ui-corte">{tituloDaNota(n.text)}</span>
        <span className="nota-data">{quando(n.changed)}</span>
      </button>
    </Dica>
  );
  const atual = notas?.find((n) => n.id === aberta) ?? null;
  const voltar = (
    <Botao className="notas-voltar" tamanho="p" variante="fantasma" onClick={() => setNaLista(true)}>
      ‹ Anotações
    </Botao>
  );

  return (
    <div className={`notas divide-tela${naLista ? " na-lista" : ""}`} style={lista.estilo}>
      <nav className="notas-lista" aria-label="Anotações">
        <div className="notas-novas">
          <Botao tamanho="p" bloco onClick={nova} desativado={!notas}>
            Nova anotação
          </Botao>
          <BotaoNovaJanela onClick={onNovaJanela} />
        </div>
        <button className={`nota-item${atual ? "" : " ativa"}`} aria-current={!atual} onClick={() => abrir(null)}>
          <span>Daily</span>
        </button>
        <h3>Minhas anotações</h3>
        {notas && ativas.length === 0 && <p className="muted nota-item">Anote aqui o que vier à cabeça.</p>}
        {ativas.map(item)}
        {arquivadas.length > 0 && (
          <details className="notas-arquivadas">
            <summary>Arquivadas · {arquivadas.length}</summary>
            {arquivadas.map(item)}
          </details>
        )}
      </nav>
      {lista.alca}
      {atual ? (
        <section className="nota">
          <header className="nota-topo">
            {voltar}
            <span className="nota-data">{atual.archived ? "Arquivada. Restaure para editar." : "Vale para todos os projetos"}</span>
            <span className="espaco" />
            {atual.text.trim() && (
              <Botao tamanho="p" onClick={() => arquivar(atual, !atual.archived)}>
                {atual.archived ? "Restaurar" : "Arquivar"}
              </Botao>
            )}
            <Botao tamanho="p" variante="perigo" onClick={() => excluir(atual)}>
              Excluir
            </Botao>
          </header>
          <textarea
            ref={campo}
            value={atual.text}
            readOnly={atual.archived}
            onChange={(e) => mudar(atual.id, e.target.value)}
            placeholder="Escreva. A primeira linha vira o título."
            aria-label="Texto da anotação"
          />
        </section>
      ) : (
        <Daily version={version + importadas} onStatus={onStatus} voltar={voltar} />
      )}
    </div>
  );
}
