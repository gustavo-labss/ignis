import type { Theme, ThemeColors } from "./themes";

// Tema IGNIS: o desenho da marca virado em cores da interface, do editor, do terminal e do grafo.
//
// Este arquivo só define o tema. Ligar o IGNIS como padrão é a etapa seguinte (a regra do plano,
// com a marca local `ignis.temaPadrao`); aqui nada é registrado, para não mexer em themes.ts.
//
// REGRA DE COMPATIBILIDADE: as chaves são exatamente as de TOKENS, nem uma a mais nem uma a menos.
// Chave nova ou chave a menos apagaria, pela sincronização, os temas que o usuário criou.
//
// ---------- O que vem do desenho (ignis-design/PLANO.md e codigo/3-design-system.html) ----------
//   #05070D fundo mais profundo  -> bg0 e fundo do terminal
//   #070B16 fundo                -> bg1 (editor)
//   #0B1224 fundo 2              -> bg2 (colunas e painéis)
//   #131E3A fundo 3              -> bg3 (barras e hover)
//   #20305A linha                -> border
//   #E6EFFB texto                -> text e texto do terminal
//   #8FA6CC apagado              -> textMuted
//   #5FA6FF destaque             -> accent
//   #5FD6B4 certo                -> success
//   #F2C078 aviso                -> warning
//   #FF7A90 perigo               -> error
//
// ---------- O que o desenho não define, e de onde foi tirado ----------
//   textStrong #F5FAFF  texto do desenho puxado para o branco: título e item ativo acima do texto comum.
//   text2      #BCD0EA  meio do caminho entre o texto e o apagado, para a segunda linha dos itens.
//   selection  #24406E  destaque misturado no fundo 3 até virar superfície; o texto sobre ela dá 8,9:1.
//   info       #7DBBFF  o azul claro das bordas do desenho (rgba(125,187,255,…)), fechado em opaco.
//   keyword    #5FA6FF  destaque.
//   string     #5FD6B4  certo.
//   number     #F2C078  aviso.
//   function   #9FC8FF  destaque clareado, para separar da palavra-chave sem sair da família.
//   type       #6FC6D8  entre o destaque e o certo (azul-verde), a cor que faltava na escala.
//   comment    #7389B0  apagado escurecido até o limite: fica discreto e ainda passa de 4,5:1 (5,55:1).
//   ANSI 0-7   fundo 3, perigo, certo, aviso, destaque, roxo #C3A2FF, ciano #6FD8E8, texto.
//              O roxo e o ciano completam as oito cores do terminal mantendo o tom frio da marca.
//   ANSI 8-15  o apagado como preto brilhante; os outros são a cor normal misturada com 30 % de branco
//              (a mesma conta dos temas prontos), e o branco brilhante é o branco puro.
//   Faixas do grafo: destaque, certo, aviso, roxo, ciano, perigo — nessa ordem, para que duas branches
//              vizinhas no desenho nunca caiam em tons parecidos.
//
// ---------- Contraste medido sobre o fundo do editor (#070B16) ----------
//   textStrong 18,72  text 16,94  text2 12,49  textMuted 7,95  accent 7,85
//   success 11,01  warning 11,78  error 7,90  info 9,76
//   keyword 7,85  string 11,01  number 11,78  function 11,40  type 10,06  comment 5,55
//   terminal: texto #E6EFFB sobre fundo #05070D = 17,36
//   Todos acima de 4,5:1. O menor é o comentário, de propósito: é o que menos precisa saltar.

export const IGNIS_ID = "ignis";

const CORES: ThemeColors = {
  bg0: "#05070d",
  bg1: "#070b16",
  bg2: "#0b1224",
  bg3: "#131e3a",
  border: "#20305a",
  selection: "#24406e",
  textStrong: "#f5faff",
  text: "#e6effb",
  text2: "#bcd0ea",
  textMuted: "#8fa6cc",
  accent: "#5fa6ff",
  success: "#5fd6b4",
  warning: "#f2c078",
  error: "#ff7a90",
  info: "#7dbbff",
  keyword: "#5fa6ff",
  string: "#5fd6b4",
  number: "#f2c078",
  function: "#9fc8ff",
  type: "#6fc6d8",
  comment: "#7389b0",
  termBg: "#05070d",
  termFg: "#e6effb",
  ansi0: "#131e3a",
  ansi1: "#ff7a90",
  ansi2: "#5fd6b4",
  ansi3: "#f2c078",
  ansi4: "#5fa6ff",
  ansi5: "#c3a2ff",
  ansi6: "#6fd8e8",
  ansi7: "#e6effb",
  ansi8: "#8fa6cc",
  ansi9: "#ffa2b1",
  ansi10: "#8fe2cb",
  ansi11: "#f6d3a1",
  ansi12: "#8fc1ff",
  ansi13: "#d5beff",
  ansi14: "#9ae4ef",
  ansi15: "#ffffff",
  lane0: "#5fa6ff",
  lane1: "#5fd6b4",
  lane2: "#f2c078",
  lane3: "#c3a2ff",
  lane4: "#6fd8e8",
  lane5: "#ff7a90",
};

export const IGNIS: Theme = { id: IGNIS_ID, name: "IGNIS", builtin: true, colors: CORES };
