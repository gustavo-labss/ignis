import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { newId } from "./board";
import { Daily } from "./Daily";
import { Botao } from "./ui";

type Nota = { id: string; text: string; changed: number; archived: boolean };
type Props = { root: string; version: number; onStatus: (msg: string) => void };

/** A primeira linha escrita é o título, sem as marcas de Markdown. */
const titulo = (text: string) =>
  text.split("\n").map((l) => l.replace(/^[#\-*\s]+/, "").trim()).find(Boolean) ?? "Nova anotação";

const quando = (ms: number) =>
  new Date(ms).toLocaleString("pt-BR", { day: "2-digit", month: "2-digit", hour: "2-digit", minute: "2-digit" });

/** Daily do projeto e anotações pessoais, que valem para qualquer projeto. */
export function Anotacoes({ root, version, onStatus }: Props) {
  const [notas, setNotas] = useState<Nota[] | null>(null);
  // null = a daily está aberta.
  const [aberta, setAberta] = useState<string | null>(null);
  const pendente = useRef<Nota | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const campo = useRef<HTMLTextAreaElement>(null);

  const gravar = useCallback(() => {
    window.clearTimeout(timer.current);
    const nota = pendente.current;
    if (!nota) return;
    pendente.current = null;
    invoke("note_save", { id: nota.id, text: nota.text }).catch((e) => {
      pendente.current ??= nota;
      onStatus(`Não consegui salvar a anotação: ${e}`);
    });
  }, [onStatus]);

  useEffect(() => {
    invoke<Nota[]>("notes_list")
      .then(setNotas)
      .catch((e) => onStatus(`Não consegui ler as anotações: ${e}`));
  }, [onStatus]);

  // Salva o que falta ao trocar de projeto ou sair da janela.
  useEffect(() => {
    window.addEventListener("blur", gravar);
    window.addEventListener("beforeunload", gravar);
    return () => {
      window.removeEventListener("blur", gravar);
      window.removeEventListener("beforeunload", gravar);
      gravar();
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
      const sim = await ask(`Excluir "${titulo(nota.text)}"? Não dá para desfazer.`, { title: "Anotações", kind: "warning" });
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
    <button
      key={n.id}
      className={`nota-item${n.id === aberta ? " ativa" : ""}`}
      aria-current={n.id === aberta}
      onClick={() => abrir(n.id)}
    >
      <span>{titulo(n.text)}</span>
      <span className="nota-data">{quando(n.changed)}</span>
    </button>
  );
  const atual = notas?.find((n) => n.id === aberta) ?? null;

  return (
    <div className="notas">
      <nav className="notas-lista" aria-label="Anotações">
        <Botao tamanho="p" bloco onClick={nova} desativado={!notas}>
          Nova anotação
        </Botao>
        <h3>Deste projeto</h3>
        <button className={`nota-item${atual ? "" : " ativa"}`} aria-current={!atual} onClick={() => abrir(null)}>
          <span>Daily</span>
        </button>
        <h3>Pessoais</h3>
        {notas && ativas.length === 0 && <p className="muted nota-item">Anote aqui o que vier à cabeça.</p>}
        {ativas.map(item)}
        {arquivadas.length > 0 && (
          <details className="notas-arquivadas">
            <summary>Arquivadas · {arquivadas.length}</summary>
            {arquivadas.map(item)}
          </details>
        )}
      </nav>
      {atual ? (
        <section className="nota">
          <header className="nota-topo">
            <span className="nota-data">{atual.archived ? "Arquivada. Restaure para editar." : "Só neste computador, fora do projeto"}</span>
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
        <Daily root={root} version={version} onStatus={onStatus} />
      )}
    </div>
  );
}
