import { useEffect, useRef, useState } from "react";
import { ask } from "@tauri-apps/plugin-dialog";
import { Icon } from "./Icons";
import { Botao, Campo, ItemLista, Lista, Modal } from "./ui";
import { COLUMNS, KINDS, formatKanban, makeCard, moveCard, parseKanban, readBoard, writeBoard } from "./board";
import type { Card, ColumnId, KindId, NewCard } from "./board";

const FILE = "kanban.json";

/** Quadro do projeto. Relê o arquivo quando ele muda no disco (git pull, outro editor). */
export function useKanban(root: string | null, version: number, onStatus: (msg: string) => void) {
  const [cards, setCards] = useState<Card[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [ready, setReady] = useState(false);
  const cardsRef = useRef<Card[]>([]);
  // Conta as mudanças locais, para ignorar uma leitura que começou antes delas.
  const edits = useRef(0);
  const loadedRoot = useRef<string | null>(null);

  useEffect(() => {
    let stale = false;
    if (loadedRoot.current !== root) {
      loadedRoot.current = root;
      cardsRef.current = [];
      setCards([]);
      setReady(false);
      setError(null);
    }
    if (!root) return;
    const seen = edits.current;
    readBoard(root, FILE)
      .then((raw) => {
        if (stale || seen !== edits.current) return;
        cardsRef.current = parseKanban(raw);
        setCards(cardsRef.current);
        setError(null);
        setReady(true);
      })
      .catch((e) => {
        if (stale) return;
        setReady(false);
        setError(e instanceof Error ? e.message : String(e));
      });
    return () => {
      stale = true;
    };
  }, [root, version]);

  const update = (change: (cards: Card[]) => Card[]) => {
    if (!root || !ready) return false;
    const next = change(cardsRef.current);
    if (next === cardsRef.current) return true;
    edits.current += 1;
    cardsRef.current = next;
    setCards(next);
    writeBoard(root, FILE, formatKanban(next)).catch((e) => onStatus(`Não consegui salvar o kanban: ${e}`));
    return true;
  };

  const add = (list: NewCard[]) => update((prev) => [...prev, ...list.map(makeCard)]);

  return { cards, error, ready, update, add };
}

type Props = {
  board: ReturnType<typeof useKanban>;
};

export function Kanban({ board }: Props) {
  const { cards, error, ready, update, add } = board;
  const [dragging, setDragging] = useState<string | null>(null);
  const [over, setOver] = useState<ColumnId | null>(null);
  const [editing, setEditing] = useState<Card | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  if (error) {
    return (
      <div className="empty">
        <p className="error">Não consegui ler o quadro: {error}</p>
        <p className="muted">
          Corrija <code>.icarus/kanban.json</code> (pode ser um conflito de merge). Nada foi alterado.
        </p>
      </div>
    );
  }
  if (!ready) return null;

  const drop = (column: ColumnId, beforeId?: string) => {
    if (dragging) update((prev) => moveCard(prev, dragging, column, beforeId));
    setDragging(null);
    setOver(null);
  };

  const step = (card: Card, delta: number) => {
    const next = COLUMNS[COLUMNS.findIndex((c) => c.id === card.column) + delta];
    if (next) update((prev) => moveCard(prev, card.id, next.id));
  };

  const archive = (card: Card, archived: boolean) =>
    update((prev) => prev.map((c) => (c.id === card.id ? { ...c, archived } : c)));

  const remove = async (card: Card) => {
    if (!(await ask(`Excluir "${card.title}"? Não dá para desfazer.`, { title: "Kanban", kind: "warning" }))) return false;
    update((prev) => prev.filter((c) => c.id !== card.id));
    return true;
  };

  const archived = cards.filter((c) => c.archived);

  return (
    <div className="kanban-tela">
    {archived.length > 0 && (
      <div className="kanban-topo">
        <Botao tamanho="p" icone={<Icon name="arquivar" size={14} />} onClick={() => setShowArchived(true)}>
          Arquivadas · {archived.length}
        </Botao>
      </div>
    )}
    <div className="kanban">
      {COLUMNS.map((col, colIndex) => {
        const mine = cards.filter((c) => c.column === col.id && !c.archived);
        return (
          <section
            key={col.id}
            className={`kb-column ${over === col.id ? "over" : ""}`}
            aria-label={col.label}
            onDragOver={(e) => {
              e.preventDefault();
              setOver(col.id);
            }}
            onDrop={(e) => {
              e.preventDefault();
              drop(col.id);
            }}
          >
            <header className="kb-head">
              <strong>{col.label}</strong>
              <span className="muted">{mine.length}</span>
            </header>
            <div className="kb-cards">
              {mine.map((card) => (
                <article
                  key={card.id}
                  className={`kb-card ${dragging === card.id ? "dragging" : ""}`}
                  draggable
                  onDragStart={(e) => {
                    e.dataTransfer.effectAllowed = "move";
                    e.dataTransfer.setData("text/plain", card.title);
                    setDragging(card.id);
                  }}
                  onDragEnd={() => {
                    setDragging(null);
                    setOver(null);
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    drop(col.id, card.id);
                  }}
                >
                  <button className="kb-open" onClick={() => setEditing(card)}>
                    <span className={`kb-kind ${card.kind}`}>{KINDS.find((k) => k.id === card.kind)?.label}</span>
                    <span className="kb-title">{card.title}</span>
                    {card.description && <span className="kb-desc">{card.description}</span>}
                    {card.branch && <code className="kb-branch">{card.branch}</code>}
                  </button>
                  <div className="kb-actions">
                    <button
                      disabled={colIndex === 0}
                      onClick={() => step(card, -1)}
                      aria-label={`Mover "${card.title}" para a coluna anterior`}
                    >
                      ←
                    </button>
                    <button
                      disabled={colIndex === COLUMNS.length - 1}
                      onClick={() => step(card, 1)}
                      aria-label={`Mover "${card.title}" para a próxima coluna`}
                    >
                      →
                    </button>
                    <span className="espaco" />
                    <button onClick={() => archive(card, true)} aria-label={`Arquivar "${card.title}"`} title="Arquivar">
                      <Icon name="arquivar" size={14} />
                    </button>
                    <button
                      className="kb-excluir"
                      onClick={() => remove(card)}
                      aria-label={`Excluir "${card.title}"`}
                      title="Excluir"
                    >
                      <Icon name="excluir" size={14} />
                    </button>
                  </div>
                </article>
              ))}
            </div>
            <QuickAdd column={col.label} onAdd={(title) => add([{ title, column: col.id }])} />
          </section>
        );
      })}
      {editing && (
        <CardEditor
          card={editing}
          onCancel={() => setEditing(null)}
          onSave={(card) => {
            // O cartão pode ter mudado de coluna enquanto a janela estava aberta.
            update((prev) => prev.map((c) => (c.id === card.id ? { ...card, column: c.column } : c)));
            setEditing(null);
          }}
          onDelete={async () => {
            if (await remove(editing)) setEditing(null);
          }}
        />
      )}
      <Modal aberto={showArchived && archived.length > 0} titulo="Tarefas arquivadas" onFechar={() => setShowArchived(false)}>
        <Lista className="arquivadas">
          {archived.map((card) => (
            <ItemLista
              key={card.id}
              titulo={card.title}
              sub={COLUMNS.find((c) => c.id === card.column)?.label}
              fim={
                <>
                  <Botao tamanho="p" onClick={() => archive(card, false)}>
                    Restaurar
                  </Botao>
                  <Botao tamanho="p" variante="perigo" onClick={() => remove(card)}>
                    Excluir
                  </Botao>
                </>
              }
            />
          ))}
        </Lista>
      </Modal>
    </div>
    </div>
  );
}

function QuickAdd({ column, onAdd }: { column: string; onAdd: (title: string) => void }) {
  const [title, setTitle] = useState("");
  return (
    <form
      className="kb-add"
      onSubmit={(e) => {
        e.preventDefault();
        if (!title.trim()) return;
        onAdd(title);
        setTitle("");
      }}
    >
      <Campo
        rotulo={`Nova tarefa em ${column}`}
        rotuloOculto
        value={title}
        onChange={(e) => setTitle(e.target.value)}
        placeholder="Nova tarefa e Enter"
      />
    </form>
  );
}

function CardEditor({
  card,
  onCancel,
  onSave,
  onDelete,
}: {
  card: Card;
  onCancel: () => void;
  onSave: (card: Card) => void;
  onDelete: () => void;
}) {
  const [draft, setDraft] = useState(card);
  return (
    <Modal
      aberto
      titulo="Editar tarefa"
      onFechar={onCancel}
      rodape={
        <>
          <Botao variante="perigo" onClick={onDelete}>
            Excluir
          </Botao>
          <span className="espaco" />
          <Botao onClick={onCancel}>Cancelar</Botao>
          <Botao variante="primario" type="submit" form="kb-form" desativado={!draft.title.trim()}>
            Salvar
          </Botao>
        </>
      }
    >
      <form
        id="kb-form"
        className="kb-form"
        onSubmit={(e) => {
          e.preventDefault();
          if (draft.title.trim()) onSave({ ...draft, title: draft.title.trim() });
        }}
      >
        <Campo rotulo="Título" value={draft.title} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
        <Campo
          multilinha
          rotulo="Descrição"
          rows={5}
          value={draft.description}
          onChange={(e) => setDraft({ ...draft, description: e.target.value })}
        />
        <div className="kb-fields">
          <label className="kb-tipo">
            <span className="ui-rotulo">Tipo</span>
            <select
              className="seletor"
              value={draft.kind}
              onChange={(e) => setDraft({ ...draft, kind: e.target.value as KindId })}
            >
              {KINDS.map((k) => (
                <option key={k.id} value={k.id}>
                  {k.label}
                </option>
              ))}
            </select>
          </label>
          <Campo rotulo="Branch" value={draft.branch} onChange={(e) => setDraft({ ...draft, branch: e.target.value })} />
        </div>
      </form>
    </Modal>
  );
}
