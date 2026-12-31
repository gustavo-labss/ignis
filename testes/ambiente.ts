// O mínimo de navegador para os módulos de `src` rodarem no `node --test`: memória, nada de disco.
// Nenhum teste toca no localStorage de verdade nem na pasta pessoal.

class Guardado implements Storage {
  private dados = new Map<string, string>();
  /** Quando é maior que zero, só cabem tantas chaves: serve para testar disco cheio. */
  limite = 0;

  get length() {
    return this.dados.size;
  }
  key(i: number) {
    return [...this.dados.keys()][i] ?? null;
  }
  getItem(chave: string) {
    return this.dados.get(chave) ?? null;
  }
  setItem(chave: string, valor: string) {
    if (this.limite > 0 && !this.dados.has(chave) && this.dados.size >= this.limite) {
      throw new Error("QuotaExceededError");
    }
    this.dados.set(chave, String(valor));
  }
  removeItem(chave: string) {
    this.dados.delete(chave);
  }
  clear() {
    this.dados.clear();
  }
  [nome: string]: unknown;
}

export const guardado = new Guardado();

/** Zera tudo entre um teste e outro. */
export function limpar() {
  guardado.clear();
  guardado.limite = 0;
}

const g = globalThis as Record<string, unknown>;

class EventoDeStorage extends Event {
  key: string | null;
  constructor(tipo: string, init?: { key?: string | null }) {
    super(tipo);
    this.key = init?.key ?? null;
  }
}

g.localStorage = guardado;
g.StorageEvent = EventoDeStorage;
const alvo = new EventTarget();
g.window = {
  addEventListener: alvo.addEventListener.bind(alvo),
  removeEventListener: alvo.removeEventListener.bind(alvo),
  dispatchEvent: alvo.dispatchEvent.bind(alvo),
  setTimeout: (...a: Parameters<typeof setTimeout>) => setTimeout(...a),
  clearTimeout: (...a: Parameters<typeof clearTimeout>) => clearTimeout(...a),
  // O relógio que a sincronização usa para olhar a nuvem de tempos em tempos. `unref` para o teste
  // terminar mesmo com ele de pé.
  setInterval: (...a: Parameters<typeof setInterval>) => setInterval(...a).unref(),
  clearInterval: (...a: Parameters<typeof clearInterval>) => clearInterval(...a),
};
g.document = {
  documentElement: {
    style: { setProperty() {}, removeProperty() {} },
    // `data-tema` na raiz: o pouco que depende do tema e não de uma cor (a marca em cinza).
    dataset: {} as Record<string, string>,
  },
};
