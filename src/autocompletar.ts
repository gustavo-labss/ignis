// Autocompletar do editor: nomes declarados no projeto, palavras dos arquivos abertos e, por
// linguagem, palavras-chave e trechos prontos. Soma com o que cada linguagem do editor já oferece.
import { invoke } from "@tauri-apps/api/core";
import { snippets as trechosJs } from "@codemirror/lang-javascript";
import { acceptCompletion, autocompletion, currentCompletions, snippetCompletion, type Completion, type CompletionContext, type CompletionSource } from "@codemirror/autocomplete";
import { EditorState, Prec, type Extension } from "@codemirror/state";
import { keymap, type EditorView } from "@codemirror/view";
import { extensaoDe } from "./languages";

type Pacote = { extensoes: string[]; palavras: string; trechos: Completion[] };

/** Acrescentar uma linguagem é acrescentar um item aqui. */
const PACOTES: Pacote[] = [
  {
    extensoes: ["cs", "cshtml", "razor"],
    palavras:
      "abstract async await base bool break byte case catch char class const continue decimal default delegate do double else enum event explicit extern false finally fixed float for foreach get global if implicit in init int interface internal is lock long namespace new null object operator out override params partial private protected public readonly record ref required return sbyte sealed set short sizeof static string struct switch this throw true try typeof uint ulong using var virtual void volatile when where while with yield Task List Dictionary IEnumerable DateTime Guid",
    trechos: [
      snippetCompletion("public ${string} ${Nome} { get; set; }", { label: "prop", detail: "propriedade", type: "keyword" }),
      snippetCompletion("public ${Classe}(${parametros})\n{\n\t${}\n}", { label: "ctor", detail: "construtor", type: "keyword" }),
      snippetCompletion("foreach (var ${item} in ${lista})\n{\n\t${}\n}", { label: "foreach", detail: "laço", type: "keyword" }),
      snippetCompletion("try\n{\n\t${}\n}\ncatch (Exception ${ex})\n{\n\tthrow;\n}", { label: "try", detail: "try e catch", type: "keyword" }),
      snippetCompletion("public async Task<${Tipo}> ${Nome}Async(${parametros})\n{\n\t${}\n}", { label: "metasync", detail: "método async", type: "keyword" }),
      snippetCompletion("Console.WriteLine(${});", { label: "cw", detail: "Console.WriteLine", type: "keyword" }),
    ],
  },
  {
    extensoes: ["ts", "tsx", "js", "jsx", "mjs", "cjs"],
    palavras:
      "abstract any as async await boolean break case catch class const continue debugger default delete do else enum export extends false finally for from function if implements import in infer instanceof interface keyof let never new null number of package private protected public readonly return satisfies static string super switch this throw true try type typeof undefined unknown var void while yield Array Promise Record Partial console document window",
    trechos: [
      ...trechosJs,
      snippetCompletion("console.log(${});", { label: "clg", detail: "console.log", type: "keyword" }),
      snippetCompletion("const ${nome} = async (${parametros}) => {\n\t${}\n};", { label: "afn", detail: "função async", type: "keyword" }),
      snippetCompletion("describe(\"${assunto}\", () => {\n\tit(\"${faz algo}\", async () => {\n\t\t${}\n\t});\n});", { label: "desc", detail: "teste", type: "keyword" }),
    ],
  },
];

const PALAVRA = /[\p{L}_$][\p{L}\p{N}_$]*/u;
const PALAVRAS = /[\p{L}_$][\p{L}\p{N}_$]{2,}/gu;
/** Acima disto o arquivo não entra nas palavras: a varredura pesaria a cada tecla. */
const MAX_TEXTO = 400_000;

let abertos: { path: string; content: string }[] = [];
/** O App avisa quais arquivos estão abertos. */
export function definirArquivosAbertos(files: { path: string; content: string }[]) {
  abertos = files;
}

const porTexto = new WeakMap<object, string[]>();
const cacheTexto = new Map<string, { content: string; palavras: string[] }>();
function palavrasDe(path: string, content: string): string[] {
  const salvo = cacheTexto.get(path);
  if (salvo?.content === content) return salvo.palavras;
  const palavras = content.length > MAX_TEXTO ? [] : [...new Set(content.match(PALAVRAS) ?? [])];
  cacheTexto.set(path, { content, palavras });
  if (cacheTexto.size > 40) cacheTexto.delete(cacheTexto.keys().next().value!);
  return palavras;
}

// Nomes do projeto, lidos uma vez por linguagem e relidos depois de alguns minutos.
const VALIDADE = 3 * 60_000;
const simbolos = new Map<string, { em: number; lista: Promise<Completion[]> }>();
export function esquecerSimbolos() {
  simbolos.clear();
}
function simbolosDe(ext: string): Promise<Completion[]> {
  const salvo = simbolos.get(ext);
  if (salvo && Date.now() - salvo.em < VALIDADE) return salvo.lista;
  const lista = invoke<string[]>("project_symbols", { ext })
    .then((nomes) => nomes.map((label): Completion => ({ label, type: /^\p{Lu}/u.test(label) ? "class" : "function", boost: 1 })))
    .catch(() => []);
  simbolos.set(ext, { em: Date.now(), lista });
  return lista;
}

function fonte(ext: string): CompletionSource {
  const pacote = PACOTES.find((p) => p.extensoes.includes(ext));
  const fixas: Completion[] = [
    ...(pacote?.palavras.split(" ").filter(Boolean).map((label) => ({ label, type: "keyword" })) ?? []),
    ...(pacote?.trechos ?? []),
  ];
  return async (ctx: CompletionContext) => {
    const palavra = ctx.matchBefore(PALAVRA);
    if (!palavra ? !ctx.explicit : palavra.text.length < 2 && !ctx.explicit) return null;
    const vistos = new Set(fixas.map((f) => f.label));
    const opcoes = [...fixas];
    for (const s of await simbolosDe(ext)) {
      if (vistos.has(s.label)) continue;
      vistos.add(s.label);
      opcoes.push(s);
    }
    const doc = ctx.state.doc;
    let aqui = porTexto.get(doc);
    if (!aqui) {
      aqui = doc.length > MAX_TEXTO ? [] : [...new Set(doc.toString().match(PALAVRAS) ?? [])];
      porTexto.set(doc, aqui);
    }
    for (const p of [...aqui, ...abertos.filter((f) => extensaoDe(f.path) === ext).flatMap((f) => palavrasDe(f.path, f.content))]) {
      // A palavra que está sendo digitada não é sugestão dela mesma.
      if (vistos.has(p) || p === palavra?.text) continue;
      vistos.add(p);
      opcoes.push({ label: p, type: "text" });
    }
    return ctx.aborted ? null : { from: palavra?.from ?? ctx.pos, options: opcoes, validFor: /^[\p{L}\p{N}_$]*$/u };
  };
}

/**
 * O editor recusa aceitar nos primeiros instantes da lista, e o Tab cairia no recuo da linha.
 * Com a lista na tela, o Tab é sempre dela: tenta de novo logo depois.
 */
function aceitarComTab(view: EditorView, tentativas = 4): boolean {
  if (acceptCompletion(view)) return true;
  if (!currentCompletions(view.state).length || !tentativas) return false;
  window.setTimeout(() => aceitarComTab(view, tentativas - 1), 40);
  return true;
}

/** Extensões do autocompletar para um arquivo. Tab e Enter aceitam a sugestão. */
export function autocompletar(nome: string): Extension[] {
  const ext = extensaoDe(nome);
  const sugerir = fonte(ext);
  const dados = [{ autocomplete: sugerir }];
  return [
    // Onde há um pacote aqui, ele responde sozinho (senão cada nome viria repetido pela linguagem).
    PACOTES.some((p) => p.extensoes.includes(ext)) ? autocompletion({ override: [sugerir] }) : EditorState.languageData.of(() => dados),
    Prec.highest(keymap.of([{ key: "Tab", run: (view) => aceitarComTab(view) }])),
  ];
}
