// As preferências que acompanham a conta. Ficam no navegador do app; aqui se junta o que vai e se aplica o que vem.
const CHAVES = {
  tema: "icarus.temas.v1",
  preferencias: "icarus.preferencias",
  barras: "icarus.barras",
} as const;
type Nome = keyof typeof CHAVES;
export type Prefs = Partial<Record<Nome, string>>;

type Objeto = Record<string, unknown>;
const ler = (nome: Nome): Objeto | null => {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(CHAVES[nome]) ?? "null");
    return v && typeof v === "object" ? (v as Objeto) : null;
  } catch {
    return null;
  }
};

/** Qual coluna está aberta muda a toda hora e é de cada computador: não vai. */
const semAberta = ({ aberta: _, ...resto }: Objeto) => resto;

export function prefsDaqui(): Prefs {
  const prefs: Prefs = {};
  for (const nome of Object.keys(CHAVES) as Nome[]) {
    const v = ler(nome);
    if (v) prefs[nome] = JSON.stringify(nome === "barras" ? semAberta(v) : v);
  }
  return prefs;
}

/** Grava e avisa quem usa, como se tivesse mudado noutra janela. Com `todas`, o que faltar volta ao padrão. */
export function aplicarPrefs(prefs: Prefs, todas = false) {
  for (const nome of Object.keys(CHAVES) as Nome[]) {
    const texto = prefs[nome];
    if (texto === undefined && !todas) continue;
    const chave = CHAVES[nome];
    try {
      if (texto === undefined) localStorage.removeItem(chave);
      else if (nome === "barras") localStorage.setItem(chave, JSON.stringify({ aberta: ler("barras")?.aberta, ...(JSON.parse(texto) as Objeto) }));
      else localStorage.setItem(chave, texto);
    } catch {
      continue;
    }
    window.dispatchEvent(new StorageEvent("storage", { key: chave }));
  }
}
