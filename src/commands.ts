// Fonte única dos atalhos: o teclado (App.tsx), as dicas dos botões e a lista de comandos
// usam estes mesmos valores, para que nada mostre um atalho que não funciona.

import { MOD } from "./platform";

export const SHORTCUTS = {
  save: `${MOD}+S`,
  newTerminal: "Ctrl+`",
  palette: `${MOD}+Shift+P`,
};

export type ShortcutId = keyof typeof SHORTCUTS;

/** Mostra o atalho com os símbolos do Mac: Cmd+Shift+P vira ⌘⇧P. */
export function rotuloAtalho(s: string): string {
  return s.replace("Cmd+Shift+", "⌘⇧").replace("Cmd+", "⌘");
}

/** Confere se o evento de teclado é o atalho pedido (Cmd no Mac, Ctrl nas outras plataformas). */
export function isShortcut(e: KeyboardEvent, id: ShortcutId): boolean {
  const key = e.key.toLowerCase();
  switch (id) {
    case "save":
      return (e.metaKey || e.ctrlKey) && key === "s";
    case "newTerminal":
      return e.ctrlKey && !e.metaKey && !e.altKey && e.code === "Backquote";
    case "palette":
      return (e.metaKey || e.ctrlKey) && e.shiftKey && !e.altKey && key === "p";
  }
}

export type CommandId =
  | "openFolder"
  | "save"
  | "newTerminal"
  | "newTerminalWindow"
  | "newEditorWindow"
  | "newGraphWindow"
  | "newKanbanWindow"
  | "newNotasWindow"
  | "newBotsWindow"
  | "newQuadrosWindow"
  | "viewTerminals"
  | "panelGit"
  | "focusPrs"
  | "viewEditor"
  | "viewGraph"
  | "viewKanban"
  | "viewNotas"
  | "viewBots"
  | "viewQuadros"
  | "panelClaude"
  | "settings"
  | "themes"
  | "skills"
  | "palette";

export type Command = { id: CommandId; label: string; shortcut?: string };
export type CommandGroup = { group: string; items: Command[] };

/** Lista de comandos, organizada por grupo. Cada id tem um efeito em App.tsx (runCommand). */
export const COMMAND_GROUPS: CommandGroup[] = [
  {
    group: "Arquivo",
    items: [
      { id: "openFolder", label: "Abrir pasta" },
      { id: "save", label: "Salvar arquivo aberto", shortcut: SHORTCUTS.save },
      { id: "newTerminal", label: "Novo terminal", shortcut: SHORTCUTS.newTerminal },
    ],
  },
  {
    group: "Git",
    items: [{ id: "panelGit", label: "Abrir painel Git" }],
  },
  {
    group: "Pull requests",
    items: [{ id: "focusPrs", label: "Ir para Pull requests" }],
  },
  {
    group: "Exibir",
    items: [
      { id: "viewEditor", label: "Mostrar editor" },
      { id: "viewGraph", label: "Mostrar grafo" },
      { id: "viewTerminals", label: "Mostrar terminais" },
      { id: "viewKanban", label: "Mostrar kanban" },
      { id: "viewNotas", label: "Mostrar anotações" },
      { id: "viewBots", label: "Mostrar bots" },
      { id: "viewQuadros", label: "Mostrar quadros" },
      { id: "panelClaude", label: "Abrir painel Claude" },
      { id: "themes", label: "Temas" },
      { id: "skills", label: "Skills" },
      { id: "settings", label: "Configurações" },
    ],
  },
  {
    group: "Outra janela",
    items: [
      { id: "newEditorWindow", label: "Editor em outra janela" },
      { id: "newTerminalWindow", label: "Terminais em outra janela" },
      { id: "newGraphWindow", label: "Grafo em outra janela" },
      { id: "newKanbanWindow", label: "Kanban em outra janela" },
      { id: "newNotasWindow", label: "Anotações em outra janela" },
      { id: "newBotsWindow", label: "Bots em outra janela" },
      { id: "newQuadrosWindow", label: "Quadros em outra janela" },
    ],
  },
];

/** Texto da dica de um botão: nome e, quando existir, o atalho. */
export function tooltip(label: string, shortcut?: string): string {
  return shortcut ? `${label} · ${shortcut}` : label;
}
