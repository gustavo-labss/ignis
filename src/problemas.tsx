// Erros no código: os de sintaxe, na hora, e os da ferramenta do projeto, a cada salvamento.
import { useEffect, useSyncExternalStore, type RefObject } from "react";
import { invoke } from "@tauri-apps/api/core";
import { syntaxTree } from "@codemirror/language";
import { forEachDiagnostic, lintGutter, linter, nextDiagnostic, type Diagnostic } from "@codemirror/lint";
import { StateEffect, StateField, type EditorState, type Extension } from "@codemirror/state";
import { EditorView } from "@codemirror/view";
import { extensaoDe } from "./languages";
import { Dica } from "./ui";

type Problema = {
  path: string;
  linha: number;
  coluna: number;
  fimLinha: number | null;
  fimColuna: number | null;
  erro: boolean;
  mensagem: string;
};
type Regra = { indice: number; nome: string; chave: string };
export type Contagem = { erros: number; avisos: number };

// ---------- Resultados das ferramentas ----------

const porRegra = new Map<string, { nome: string; problemas: Problema[]; falha: string | null }>();
const rodando = new Set<string>();
/** Salvos de novo enquanto a verificação corria: ela roda mais uma vez no fim. */
const denovo = new Set<string>();
const ouvintes = new Set<() => void>();
let versao = 0;
const avisar = () => {
  versao++;
  ouvintes.forEach((f) => f());
};
const ouvir = (f: () => void) => {
  ouvintes.add(f);
  return () => ouvintes.delete(f);
};
const useVersao = () => useSyncExternalStore(ouvir, () => versao);

export function esquecerProblemas() {
  porRegra.clear();
  avisar();
}

/** Roda as ferramentas do projeto para um arquivo recém-salvo. Cada uma aparece assim que termina. */
export async function verificar(path: string) {
  const regras = await invoke<Regra[]>("check_rules", { path }).catch(() => []);
  for (const r of regras) void rodarRegra(path, r);
}

async function rodarRegra(path: string, r: Regra) {
  if (rodando.has(r.chave)) return void denovo.add(r.chave);
  rodando.add(r.chave);
  avisar();
  try {
    do {
      denovo.delete(r.chave);
      const { problemas, falha } = await invoke<{ problemas: Problema[]; falha: string | null }>("check_run", { path, indice: r.indice });
      if (!denovo.has(r.chave)) porRegra.set(r.chave, { nome: r.nome, problemas, falha });
    } while (denovo.has(r.chave));
  } catch {
    // A pasta foi trocada no meio: não há mais o que mostrar.
    porRegra.delete(r.chave);
  } finally {
    rodando.delete(r.chave);
    avisar();
  }
}

// ---------- No editor ----------

const definir = StateEffect.define<Diagnostic[]>();

/** Problemas das ferramentas, que acompanham o texto enquanto ele muda. */
const externos = StateField.define<Diagnostic[]>({
  create: () => [],
  update(lista, tr) {
    for (const e of tr.effects) if (e.is(definir)) return e.value;
    if (!tr.docChanged) return lista;
    return lista.map((d) => ({ ...d, from: tr.changes.mapPos(d.from, 1), to: tr.changes.mapPos(d.to, -1) })).filter((d) => d.to > d.from);
  },
});

function posicao(state: EditorState, p: Problema): Diagnostic | null {
  if (p.linha < 1 || p.linha > state.doc.lines) return null;
  const linha = state.doc.line(p.linha);
  let from = Math.min(linha.from + Math.max(0, p.coluna - 1), linha.to);
  let to = from;
  if (p.fimLinha && p.fimColuna && p.fimLinha <= state.doc.lines) {
    const fim = state.doc.line(p.fimLinha);
    to = Math.min(fim.from + p.fimColuna - 1, fim.to);
  }
  // Sem o fim, marca a palavra; no fim da linha, o último caractere.
  if (to <= from) to = state.wordAt(from)?.to ?? Math.min(from + 1, linha.to);
  if (to <= from) from = Math.max(linha.from, to - 1);
  return to > from ? { from, to, severity: p.erro ? "error" : "warning", message: p.mensagem } : null;
}

/** Linguagens em que o leitor do editor é completo o bastante para apontar erro de sintaxe sem engano. */
const COM_SINTAXE = ["ts", "tsx", "js", "jsx", "mjs", "cjs", "json"];
/** Aceitam comentários, que o JSON puro não aceita. */
const JSON_COM_COMENTARIO = /^(tsconfig|jsconfig)(\..+)?\.json$|^\.|^(settings|launch|tasks|extensions)\.json$/;

function errosDeSintaxe(state: EditorState): Diagnostic[] {
  const achados: Diagnostic[] = [];
  syntaxTree(state).iterate({
    enter: (no) => {
      if (achados.length >= 20) return false;
      if (!no.type.isError) return;
      const linha = state.doc.lineAt(no.from);
      const to = Math.min(Math.max(no.to, no.from + 1), Math.max(linha.to, no.from));
      const from = to > no.from ? no.from : Math.max(linha.from, no.from - 1);
      if (to > from) achados.push({ from, to, severity: "error", message: "Erro de sintaxe" });
    },
  });
  return achados;
}

export function extensaoProblemas(nome: string, onContagem: (c: Contagem) => void): Extension[] {
  const sintaxe = COM_SINTAXE.includes(extensaoDe(nome)) && !JSON_COM_COMENTARIO.test(nome);
  let ultima = "0|0";
  return [
    externos,
    linter((view) => [...(sintaxe ? errosDeSintaxe(view.state) : []), ...view.state.field(externos)], {
      delay: 500,
      needsRefresh: (u) => u.transactions.some((t) => t.effects.some((e) => e.is(definir))),
    }),
    lintGutter(),
    EditorView.updateListener.of((u) => {
      const c = { erros: 0, avisos: 0 };
      forEachDiagnostic(u.state, (d) => (d.severity === "error" ? c.erros++ : c.avisos++));
      const agora = `${c.erros}|${c.avisos}`;
      if (agora === ultima) return;
      ultima = agora;
      onContagem(c);
    }),
  ];
}

/** Leva para o editor os problemas do arquivo aberto, quando chegam e quando ele é aberto. */
export function useProblemas(editor: RefObject<EditorView | null>, path: string | null) {
  const v = useVersao();
  useEffect(() => {
    if (!path) return;
    // Espera o editor do arquivo ser criado.
    const t = window.setTimeout(() => {
      const view = editor.current;
      if (!view?.dom.isConnected || !view.state.field(externos, false)) return;
      const daqui = [...porRegra.values()].flatMap((r) => r.problemas.filter((p) => p.path === path));
      view.dispatch({ effects: definir.of(daqui.map((p) => posicao(view.state, p)).filter((d) => d !== null)) });
    }, 60);
    return () => window.clearTimeout(t);
  }, [v, path, editor]);
}

export const irParaProximo = (view: EditorView) => {
  nextDiagnostic(view);
  view.focus();
};

/** Na barra de baixo: quantos erros há no arquivo; clicar vai para o próximo. */
export function ProblemasDoArquivo({ contagem, onIr }: { contagem: Contagem; onIr: () => void }) {
  useVersao();
  const { erros, avisos } = contagem;
  const falhas = [...porRegra.values()].filter((r) => r.falha);
  const partes = [erros && `${erros} ${erros === 1 ? "erro" : "erros"}`, avisos && `${avisos} ${avisos === 1 ? "aviso" : "avisos"}`].filter(Boolean);
  return (
    <span className="problemas">
      {rodando.size > 0 && <span className="muted">Verificando…</span>}
      {falhas.map((r) => (
        <Dica key={r.nome} texto={`${r.nome}: ${r.falha}`} focavel>
          <span className="sinal-erro">{r.nome} não verificou</span>
        </Dica>
      ))}
      {partes.length > 0 && (
        <button type="button" className={erros ? "sinal-erro" : ""} onClick={onIr}>
          {partes.join(" · ")}
        </button>
      )}
    </span>
  );
}
