import { useEffect, useRef } from "react";
import { invoke } from "@tauri-apps/api/core";
import { Terminal } from "@xterm/xterm";
import "@xterm/xterm/css/xterm.css";
import { DEFAULT_EFFORT, EFFORTS, MODELS, SHELL_MODEL, effortName, isShell, modelName } from "./claudeOptions";
import { alternarFavorito, lerRecentes, type Combinacao } from "./recentes";
import type { Repo } from "./Repos";
import { currentTheme, terminalTheme } from "./themes";
import { Modal } from "./ui";
import "./Terminais.css";

// Perguntas de um terminal novo, só pelo teclado, como num terminal: setas, Enter, e digitar filtra.
// Não é um processo real: é uma tela que lê as teclas.

export type PropsPerguntas = {
  onDone: (c: Combinacao) => void;
  onCancel: () => void;
};

type Projeto = { pasta: string; perfil: string; comandos: { nome: string; comando: string }[] };
type Linha = { grupo: string; texto: string; nota?: string; recente?: Combinacao; escolher: () => void };
type Etapa = "inicio" | "esforco" | "pasta" | "comando";

const COLS = 74;
const LINHAS = 14; // opções à vista; o resto rola
const DIM = "\x1b[90m";
const BOLD = "\x1b[1m";
const RESET = "\x1b[0m";
const REVERSE = "\x1b[7m";
const RECENTES = 6;

const cortar = (t: string, max: number) => (t.length > max ? `${t.slice(0, max - 1)}…` : t);
const nomeDaPasta = (p: string) => p || "pasta aberta";

export const descrever = (c: Combinacao) =>
  isShell(c.model) ? (c.comando ?? "Terminal simples") : `Claude ${modelName(c.model)} · ${effortName(c.effort)}`;

export function TerminalChooser({ onDone, onCancel }: PropsPerguntas) {
  const hostRef = useRef<HTMLDivElement>(null);
  // Callbacks em ref: a tela não deve ser recriada a cada render.
  const cbRef = useRef({ onDone, onCancel });
  cbRef.current = { onDone, onCancel };

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;

    // Mesmo fundo do modal. O xterm precisa de um valor literal, então lê a variável do tema.
    const tema = terminalTheme(currentTheme().colors);
    const solido = getComputedStyle(host).getPropertyValue("--neo-cartao").trim() || tema.background;
    const term = new Terminal({
      cursorBlink: false,
      fontFamily: 'ui-monospace, Menlo, "SF Mono", "Cascadia Mono", Consolas, monospace',
      fontSize: 13,
      cols: COLS,
      rows: LINHAS + 5,
      theme: { ...tema, background: solido, cursorAccent: solido },
    });
    term.open(host);
    term.focus();

    let vivo = true;
    let etapa: Etapa = "inicio";
    let indice = 0;
    let topo = 0;
    let filtro = "";
    let pronto = false;
    let pastas: string[] = [""];
    let projetos: Projeto[] = [];
    const feito: Combinacao = { model: "", effort: "", pasta: "" };

    const terminar = (c: Combinacao) => {
      pronto = true;
      cbRef.current.onDone(c);
    };
    const ir = (nova: Etapa, posicao = 0) => {
      etapa = nova;
      indice = posicao;
      topo = 0;
      filtro = "";
      desenhar();
    };
    // Com uma pasta só não há o que perguntar.
    const perguntarPasta = () => (pastas.length > 1 ? ir("pasta") : terminar({ ...feito, pasta: "" }));

    const opcoes = (): Linha[] => {
      if (etapa === "esforco") {
        return EFFORTS.map((e) => ({
          grupo: "",
          texto: e.name,
          nota: e.id === DEFAULT_EFFORT ? "predefinido" : undefined,
          escolher: () => {
            feito.effort = e.id;
            perguntarPasta();
          },
        }));
      }
      if (etapa === "pasta") {
        return pastas.map((p) => ({ grupo: "", texto: nomeDaPasta(p), escolher: () => terminar({ ...feito, pasta: p }) }));
      }
      if (etapa === "comando") {
        return projetos.flatMap((p) =>
          p.comandos.map((c) => ({
            grupo: `${nomeDaPasta(p.pasta)} · ${p.perfil}`,
            texto: c.nome,
            nota: c.comando,
            escolher: () => terminar({ model: SHELL_MODEL, effort: "", pasta: p.pasta, comando: c.comando }),
          })),
        );
      }
      const recentes = lerRecentes()
        .filter((r) => pastas.includes(r.pasta) || projetos.some((p) => p.pasta === r.pasta))
        .slice(0, RECENTES)
        .map((r) => ({
          grupo: "Favoritos e recentes",
          texto: `${r.favorito ? "★" : " "} ${descrever(r)}`,
          nota: r.pasta || undefined,
          recente: r,
          escolher: () => terminar({ model: r.model, effort: r.effort, pasta: r.pasta, comando: r.comando }),
        }));
      const novos: Linha[] = [
        ...MODELS.map((m) => ({
          grupo: "Novo",
          texto: `Claude ${m.name}`,
          escolher: () => {
            feito.model = m.id;
            ir("esforco", Math.max(0, EFFORTS.findIndex((e) => e.id === DEFAULT_EFFORT)));
          },
        })),
        {
          grupo: "Novo",
          texto: "Terminal simples",
          escolher: () => {
            Object.assign(feito, { model: SHELL_MODEL, effort: "" });
            perguntarPasta();
          },
        },
      ];
      if (projetos.length) novos.push({ grupo: "Novo", texto: "Comando do projeto…", nota: "rodar, compilar, testar", escolher: () => ir("comando") });
      return [...recentes, ...novos];
    };

    const visiveis = () => {
      const termos = filtro.toLowerCase().split(" ").filter(Boolean);
      return opcoes().filter((o) => termos.every((t) => `${o.grupo} ${o.texto} ${o.nota ?? ""}`.toLowerCase().includes(t)));
    };

    const titulo = () => {
      if (etapa === "esforco") return `Esforço para Claude ${modelName(feito.model)}`;
      if (etapa === "pasta") return `Em que pasta abrir ${descrever(feito)}`;
      if (etapa === "comando") return "Comando do projeto";
      return "Novo terminal";
    };

    // Redesenha a tela inteira a cada tecla: simples e sem resíduos de linhas anteriores.
    function desenhar() {
      const lista = visiveis();
      indice = Math.max(0, Math.min(indice, lista.length - 1));
      // Os títulos de grupo ocupam linhas: monta tudo e mostra a janela em volta da escolhida.
      const linhas: { texto: string; opcao: number }[] = [];
      lista.forEach((o, i) => {
        if (o.grupo && o.grupo !== lista[i - 1]?.grupo) linhas.push({ texto: `${DIM}${cortar(o.grupo, COLS)}${RESET}`, opcao: -1 });
        const nota = o.nota ? cortar(o.nota, 34) : "";
        const texto = cortar(o.texto, COLS - nota.length - 6);
        linhas.push({ texto: `${i === indice ? `${REVERSE}  ${texto}  ${RESET}` : `  ${texto}  `}${nota ? ` ${DIM}${nota}${RESET}` : ""}`, opcao: i });
      });
      const atual = linhas.findIndex((l) => l.opcao === indice);
      if (atual < topo + 1) topo = Math.max(0, atual - 1);
      if (atual >= topo + LINHAS) topo = atual - LINHAS + 1;
      const parte = linhas.slice(topo, topo + LINHAS);
      let out = `\x1b[?25l\x1b[2J\x1b[H${BOLD}${cortar(titulo(), COLS)}${RESET}\r\n`;
      out += `${DIM}> ${RESET}${filtro || `${DIM}digite para filtrar${RESET}`}\r\n\r\n`;
      out += parte.length ? parte.map((l) => l.texto).join("\r\n") : `${DIM}Nada com esse nome.${RESET}`;
      const favoritar = lista[indice]?.recente ? " · Tab favorita" : "";
      const resto = linhas.length > topo + LINHAS ? " · ↓ tem mais" : "";
      out += `\x1b[${LINHAS + 5};1H${DIM}↑ ↓ escolhem · Enter abre · Esc ${etapa === "inicio" ? "cancela" : "volta"}${favoritar}${resto}${RESET}`;
      term.write(out);
    }

    const mover = (passo: number) => {
      const n = visiveis().length;
      if (n) indice = (indice + passo + n) % n;
      desenhar();
    };

    const input = term.onData((data) => {
      if (pronto) return;
      if (data === "\x1b") {
        // Esc desfaz um passo por vez: o filtro, a etapa e, por fim, a janela.
        if (filtro) {
          filtro = "";
          return desenhar();
        }
        return etapa === "inicio" ? cbRef.current.onCancel() : ir("inicio");
      }
      if (data === "\x1b[A" || data === "\x1bOA") return mover(-1);
      if (data === "\x1b[B" || data === "\x1bOB") return mover(1);
      if (data === "\r" || data === "\n") return visiveis()[indice]?.escolher();
      if (data === "\t") {
        const r = visiveis()[indice]?.recente;
        if (r) alternarFavorito(r);
        return desenhar();
      }
      if (data === "\x7f" || data === "\b") filtro = filtro.slice(0, -1);
      else if (/^[^\x00-\x1f\x7f]+$/.test(data)) filtro += data;
      else return;
      indice = 0;
      topo = 0;
      desenhar();
    });
    desenhar();
    // As pastas e os comandos chegam logo depois; a lista já pode ser usada antes disso.
    Promise.all([
      invoke<Repo[]>("git_repos").catch(() => []),
      invoke<Projeto[]>("project_tasks").catch(() => []),
      invoke<string | null>("current_workspace").catch(() => null),
    ]).then(([repos, lista, root]) => {
      if (!vivo || pronto) return;
      projetos = lista;
      const relativas = repos.filter((r) => root && r.path.startsWith(`${root}/`)).map((r) => r.path.slice(root!.length + 1));
      pastas = [...new Set(["", ...relativas, ...lista.map((p) => p.pasta)])];
      desenhar();
    });

    return () => {
      vivo = false;
      input.dispose();
      term.dispose();
    };
  }, []);

  return (
    <Modal aberto titulo="Novo terminal" onFechar={onCancel} largura="g">
      <div className="chooser-term" data-teclas-proprias ref={hostRef} />
    </Modal>
  );
}
