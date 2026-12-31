import type { Theme, ThemeColors } from "./themes";

// Tema IGNIS Preto e Branco: a interface inteira em cinzas, com cor só onde ela informa.
// Pedido do Gustavo em 30/12 ("trocar o visual para algo preto e branco"); medidas e valores
// em ignis-design/preto-e-branco/ESPEC.md.
//
// Este arquivo só define o tema. Quem o registra em BUILTIN_THEMES e quem decide o tema de
// abertura é themes.ts.
//
// REGRA DE COMPATIBILIDADE: as chaves são exatamente as de TOKENS, nem uma a mais nem uma a menos.
// Chave nova ou chave a menos apagaria, pela sincronização, os temas que o usuário criou.
//
// ---------- O que é cinza e o que não é ----------
//   Interface, informação, sintaxe e faixas do grafo: cinzas.
//   Continuam coloridos, discretos, só onde a cor é o recado: error e success (as linhas − e +
//   do diff), warning e as cores ANSI do terminal, que são um contrato com os programas.
//
// ---------- Contraste medido (WCAG) ----------
//   Texto, estados e sintaxe: >= 5,5:1 sobre bg1 e bg2, >= 4,9:1 sobre bg3 e > 4,5:1 sobre a seleção.
//   Terminal: texto #e4e4e4 sobre #000000 = 16,5:1. ANSI 1 a 15: >= 6,2:1 sobre o fundo do terminal.
//   ansi0 é o "preto" do terminal: fica perto do fundo de propósito, como em todos os temas.
//
// ---------- Faixas do grafo ----------
//   Seis cinzas que alternam claro e escuro, para que duas branches vizinhas nunca se confundam:
//   entre vizinhas (inclusive da sexta para a primeira) >= 2,5:1, e todas >= 3:1 sobre o fundo.

export const PRETO_E_BRANCO_ID = "preto-e-branco";

const CORES: ThemeColors = {
  bg0: "#000000",
  bg1: "#0a0a0a",
  bg2: "#121212",
  bg3: "#1f1f1f",
  border: "#333333",
  selection: "#2e2e2e",
  textStrong: "#ffffff",
  text: "#e4e4e4",
  text2: "#bdbdbd",
  textMuted: "#a0a0a0",
  accent: "#f2f2f2",
  success: "#8fc79a",
  warning: "#d6b671",
  error: "#f08a8a",
  info: "#c4c4c4",
  keyword: "#ffffff",
  string: "#b0b0b0",
  number: "#d4d4d4",
  function: "#ececec",
  type: "#c6c6c6",
  comment: "#969696",
  termBg: "#000000",
  termFg: "#e4e4e4",
  ansi0: "#1f1f1f",
  ansi1: "#e07f7f",
  ansi2: "#86bd91",
  ansi3: "#ccae6e",
  ansi4: "#8ea8c8",
  ansi5: "#b49ac4",
  ansi6: "#84b8bc",
  ansi7: "#d0d0d0",
  ansi8: "#969696",
  ansi9: "#f2a3a3",
  ansi10: "#a8d5b1",
  ansi11: "#e2ca92",
  ansi12: "#adc3de",
  ansi13: "#cdb8db",
  ansi14: "#a6d3d6",
  ansi15: "#ffffff",
  lane0: "#f5f5f5",
  lane1: "#767676",
  lane2: "#d0d0d0",
  lane3: "#666666",
  lane4: "#b8b8b8",
  lane5: "#6e6e6e",
};

export const PRETO_E_BRANCO: Theme = { id: PRETO_E_BRANCO_ID, name: "IGNIS Preto e Branco", builtin: true, colors: CORES };
