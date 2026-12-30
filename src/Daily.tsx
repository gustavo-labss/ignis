import { useCallback, useEffect, useRef, useState, type ReactNode } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import {
  SECTIONS,
  emptyDaily,
  formatDaily,
  isoDate,
  longDate,
  parseDaily,
  readBoard,
  shiftDate,
} from "./board";
import { ListaDeDias } from "./daily-dias";
import { colunasDaGrade, useLarguras } from "./larguras";
import { comoMotivo } from "./erros";
import { arquivoDoDia, gravarDia } from "./gravarTexto";
import { doDisco, naoEsperaMais } from "./pendencias";
import { participar } from "./sincronia";
import { Botao, Divisoria } from "./ui";
import type { DailyDoc, SectionId } from "./board";

type Props = { version: number; onStatus: (msg: string) => void; /** Botão que volta para a lista de anotações. */ voltar: ReactNode };

const fileOf = arquivoDoDia;

// Os limites da largura de cada coluna: nem ilegível, nem a tela inteira. Aqui as colunas são
// texto corrido e descem até 120px, o mesmo de `--coluna-minima` em src/Quadros.css.
const MIN_COLUNA = 120;
const MAX_COLUNA = 480;
const IDS_DAS_COLUNAS = SECTIONS.map((s) => s.id);

/** Quadro da daily: um arquivo por dia, salvo sozinho enquanto você digita. */
export function Daily({ version, onStatus, voltar }: Props) {
  const [date, setDate] = useState(() => isoDate(new Date()));
  const [doc, setDoc] = useState<DailyDoc>(emptyDaily);
  const [loaded, setLoaded] = useState<string | null>(null);
  const [days, setDays] = useState<string[]>([]);
  const pending = useRef<{ date: string; doc: DailyDoc } | null>(null);
  const timer = useRef<number | undefined>(undefined);
  const edits = useRef(0);
  const gravando = useRef<Promise<unknown>>(Promise.resolve());
  const [relidas, setRelidas] = useState(0);
  // A lista de dias anotados. Sabe o que esta janela excluiu enquanto a leitura do disco que
  // estava a caminho ainda pode trazer o dia de volta.
  const lista = useRef(new ListaDeDias());
  const largura = useLarguras("daily", IDS_DAS_COLUNAS, MIN_COLUNA, MAX_COLUNA);

  const flush = useCallback(() => {
    window.clearTimeout(timer.current);
    const work = pending.current;
    if (!work) return gravando.current;
    pending.current = null;
    // O que o disco recusar fica esperando em `pendencias`, um por dia, mesmo depois de a tela sair.
    gravando.current = gravarDia(work.date, formatDaily(work.date, work.doc)).then((motivo) => {
      if (motivo) return onStatus(motivo);
      // Gravou: o dia existe a partir de agora. Entra na lista aqui mesmo, senão "Excluir" e
      // "Dias anotados" só apareceriam na próxima troca de dia. O texto da tela não é tocado.
      setDays(lista.current.gravou(work.date));
    });
    return gravando.current;
  }, [onStatus]);
  useEffect(() => participar({ assunto: "notas", gravar: flush, reler: () => setRelidas((n) => n + 1) }), [flush]);

  useEffect(() => {
    let stale = false;
    const seen = edits.current;
    // A leitura sai agora: o que foi excluído até aqui já saiu do disco e não precisa de filtro.
    lista.current.pedindoDoDisco();
    invoke<string[]>("daily_dates")
      .then((list) => !stale && setDays(lista.current.doDisco(list)))
      .catch(() => {});
    readBoard(fileOf(date))
      .then((raw) => {
        if (stale || pending.current || seen !== edits.current) return;
        // O que o disco recusou antes volta à tela aqui. Se a conta trouxe algo mais novo deste dia,
        // vale o da conta: o que ficou para trás não entra por cima dele.
        setDoc(parseDaily(doDisco(fileOf(date), raw ?? "")));
        setLoaded(date);
      })
      .catch((e) => !stale && onStatus(`Não consegui ler a daily: ${comoMotivo(e)}.`));
    return () => {
      stale = true;
    };
  }, [date, version, relidas, onStatus]);

  // Salva o que falta ao sair da janela.
  useEffect(() => {
    const sair = () => void flush();
    window.addEventListener("blur", sair);
    window.addEventListener("beforeunload", sair);
    return () => {
      window.removeEventListener("blur", sair);
      window.removeEventListener("beforeunload", sair);
      sair();
    };
  }, [flush]);

  const change = (next: DailyDoc) => {
    edits.current += 1;
    setDoc(next);
    pending.current = { date, doc: next };
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(flush, 500);
  };

  const go = (next: string) => {
    if (next === date) return;
    flush();
    setLoaded(null);
    setDoc(emptyDaily());
    setDate(next);
  };

  const ready = loaded === date;
  const today = isoDate(new Date());
  const previous = days.find((d) => d < date);

  const bringPrevious = async () => {
    if (!previous) return;
    try {
      const last = parseDaily(await readBoard(fileOf(previous))).hoje.trim();
      if (!last) onStatus(`O "Hoje" de ${longDate(previous)} está vazio.`);
      else change({ ...doc, ontem: doc.ontem.trim() ? `${doc.ontem.trimEnd()}\n${last}` : last });
    } catch (e) {
      onStatus(String(e));
    }
  };

  const removeDay = async () => {
    if (!(await ask(`Excluir a daily de ${longDate(date)}? Não dá para desfazer.`, { title: "Daily", kind: "warning" }))) return;
    window.clearTimeout(timer.current);
    pending.current = null;
    // Uma gravação ainda a caminho recriaria o arquivo logo depois de ele ser apagado.
    await gravando.current;
    try {
      await invoke("daily_delete", { date });
      // Nada do que ficou esperando o disco pode trazer de volta o dia que acabou de ser excluído.
      naoEsperaMais(fileOf(date));
      edits.current += 1;
      setDoc(emptyDaily());
      setDays(lista.current.excluiu(date));
      onStatus("Daily excluída.");
    } catch (e) {
      onStatus(`Não consegui excluir a daily: ${comoMotivo(e)}.`);
    }
  };

  const copy = async () => {
    const text = SECTIONS.map((s) => `${s.label}:\n${doc[s.id].trim() || "-"}`).join("\n\n");
    try {
      await navigator.clipboard.writeText(text);
      onStatus("Daily copiada.");
    } catch (e) {
      onStatus(String(e));
    }
  };

  return (
    <div className="daily">
      <header className="daily-head">
        {voltar}
        <span className="daily-dia">
          <Botao tamanho="p" onClick={() => go(shiftDate(date, -1))} aria-label="Dia anterior">
            ←
          </Botao>
          <input type="date" className="seletor" value={date} onChange={(e) => e.target.value && go(e.target.value)} aria-label="Data" />
          <Botao tamanho="p" onClick={() => go(shiftDate(date, 1))} aria-label="Próximo dia">
            →
          </Botao>
          {date !== today && <Botao tamanho="p" onClick={() => go(today)}>Hoje</Botao>}
        </span>
        <strong className="daily-date">{longDate(date)}</strong>
        <span className="daily-acoes">
          <Botao tamanho="p" onClick={bringPrevious} desativado={!ready || !previous} title='Copia o "Hoje" da última daily para "Ontem"'>
            Trazer da última daily
          </Botao>
          <Botao tamanho="p" onClick={copy} desativado={!ready}>
            Copiar
          </Botao>
          {days.includes(date) && (
            <Botao tamanho="p" variante="perigo" onClick={removeDay} desativado={!ready}>
              Excluir
            </Botao>
          )}
        </span>
      </header>
      <div
        className="daily-board"
        style={{ gridTemplateColumns: colunasDaGrade(IDS_DAS_COLUNAS, largura.larguras, "var(--daily-coluna-automatica)") }}
      >
        {SECTIONS.map((s) => (
          <label key={s.id} className={`daily-col ${s.id}`}>
            <strong>{s.label}</strong>
            <textarea
              value={doc[s.id]}
              disabled={!ready}
              placeholder={s.hint}
              onChange={(e) => change({ ...doc, [s.id as SectionId]: e.target.value })}
            />
            {/* Todas as colunas têm alça, a última também: o quadro rola de lado quando precisa. */}
            <Divisoria
              rotulo={`Largura da coluna ${s.label}`}
              largura={largura.larguras[s.id]}
              min={MIN_COLUNA}
              max={MAX_COLUNA}
              mede="pai"
              onMudar={(px) => largura.ajustar(s.id, px)}
              onSoltar={(px) => largura.guardar(s.id, px)}
              onAuto={() => largura.automatico(s.id)}
            />
          </label>
        ))}
      </div>
      {days.length > 0 && (
        <nav className="daily-days" aria-label="Dias anotados">
          {days.slice(0, 10).map((d) => (
            <button key={d} className={d === date ? "active" : ""} onClick={() => go(d)}>
              {d.slice(8)}/{d.slice(5, 7)}
            </button>
          ))}
        </nav>
      )}
    </div>
  );
}
