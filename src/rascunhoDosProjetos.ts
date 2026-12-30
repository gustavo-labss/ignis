// O JSON dos tipos de projeto enquanto a pessoa escreve.
//
// Cada seção das Configurações é uma tela diferente: trocar de seção desmonta a que estava aberta.
// Por isso o que foi escrito fica aqui, fora da seção, e volta inteiro ao voltar para "Tipos de
// projeto". Só sai daqui ao salvar, ao desfazer ou ao fechar a página das Configurações.

let rascunho: string | null = null;

/** O que está escrito e ainda não foi salvo, ou `null` quando não há nada guardado. */
export const lerRascunho = (): string | null => rascunho;

/** Guarda o que está escrito. */
export const escreverRascunho = (texto: string): void => {
  rascunho = texto;
};

/** Esquece o rascunho: foi salvo, desfeito ou a página fechou. */
export const limparRascunho = (): void => {
  rascunho = null;
};

/** Tem alteração por salvar? `salvo` é o que está no arquivo; `null` enquanto ele não foi lido. */
export const porSalvar = (salvo: string | null, texto: string): boolean => salvo !== null && texto !== salvo;
