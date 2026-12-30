// O que o IGNIS mostra e diz enquanto nenhuma pasta está aberta (ver _equipe/design/4b-bots-sem-pasta.md).
//
// Qual tela abre sem pasta está em `telaInicial.ts`, junto da tela de sempre: `precisaDePasta` e
// `telaSemPasta`. Aqui ficam as frases da barra de baixo e a conta do bot que não tem onde trabalhar.

/** A frase da barra de baixo na tela dos bots sem pasta. */
export const AVISO_SEM_PASTA = "Nenhuma pasta aberta.";
/** A frase da barra de baixo na tela de boas-vindas. */
export const AVISO_BOAS_VINDAS = "Abra uma pasta ou um arquivo para começar.";
/** Quem pede uma tela que precisa de pasta ouve isto, e a tela não muda. */
export const AVISO_PRECISA_DE_PASTA = "Abra uma pasta primeiro.";

/** O bot não tem onde trabalhar: nem a janela nem ele têm pasta. */
export const semPastaParaTrabalhar = (root: string | null, pastaDoBot: string | undefined, parado: boolean): boolean =>
  !root && !pastaDoBot && !parado;
