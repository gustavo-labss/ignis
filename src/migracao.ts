// Mudança de nome: o que o app guarda no navegador sai das chaves `icarus.*` e `minicode.*` e passa
// para `ignis.*`. A cópia é feita uma vez só e nunca apaga a chave antiga.
//
// Precisa acontecer antes de themes.ts, preferencias.ts e barras.ts, que leem assim que são
// importados: por isso este é o primeiro import de main.tsx e a cópia roda aqui, ao carregar.
//
// O marcador é o que diz que já passou. Sem ele, uma preferência apagada de propósito — ao sair da
// conta, por exemplo — voltaria da chave antiga na abertura seguinte.

/** Gravado quando a cópia terminou inteira. */
export const MARCADOR = "ignis.migrado";
/** Prefixos de antes: "icarus." do nome do app e "minicode." de antes dele. */
export const ANTIGOS = ["icarus.", "minicode."];
export const NOVO = "ignis.";

/** Copia as chaves antigas para os nomes novos, uma vez só. Devolve as chaves que criou. */
export function migrarChaves(guardado: Storage): string[] {
  let jaPassou: string | null;
  try {
    jaPassou = guardado.getItem(MARCADOR);
  } catch {
    // Sem armazenamento (janela privada, por exemplo): o app abre com os padrões.
    return [];
  }
  if (jaPassou !== null) return [];

  // A lista de chaves é tirada antes, porque gravar muda a ordem de `key(i)`.
  const chaves: string[] = [];
  for (let i = 0; i < guardado.length; i++) {
    const chave = guardado.key(i);
    if (chave !== null) chaves.push(chave);
  }

  const criadas: string[] = [];
  let faltou = false;
  for (const antiga of chaves) {
    const prefixo = ANTIGOS.find((p) => antiga.startsWith(p));
    if (prefixo === undefined) continue;
    const nova = NOVO + antiga.slice(prefixo.length);
    // O que já existe com o nome novo manda: ele é mais recente que a chave antiga.
    if (guardado.getItem(nova) !== null) continue;
    const valor = guardado.getItem(antiga);
    if (valor === null) continue;
    try {
      guardado.setItem(nova, valor);
      criadas.push(nova);
    } catch {
      // Sem espaço: nada do que já foi copiado se perde e o resto vem na próxima abertura.
      faltou = true;
    }
  }

  // Só marca quando copiou tudo, senão o que faltou nunca mais viria.
  if (!faltou) {
    try {
      guardado.setItem(MARCADOR, new Date().toISOString());
    } catch {
      // Sem espaço nem para o marcador: a cópia é tentada de novo na próxima abertura.
    }
  }
  return criadas;
}

if (typeof localStorage !== "undefined") migrarChaves(localStorage);
