// O que cada pedido original (a cadeia dele) já gastou em execuções iniciadas pelo vigia e em dólar, somando a
// equipe toda (RF-22). Fica gravado neste computador: a conta de um ajudante que termina bem não some da soma,
// e fechar o IGNIS não apaga teto nenhum. Só zera quando o pedido inteiro acaba, ou quando o usuário manda
// continuar num teto (aí o pedido ganha outro teto cheio, a partir dali).
//
// Aqui fica só o que as execuções **encerradas** deixaram. O que as que ainda estão de pé gastaram está na conta
// do vigia de cada bot, e quem soma os dois é o robos.ts: assim nada é contado duas vezes.

const CHAVE = "ignis.vigia.cadeias";
/** Cadeias guardadas ao mesmo tempo. Passando disso, saem as mais antigas: o disco não cresce sem fim. */
const MAX_CADEIAS = 200;

/** Execuções do vigia e gasto estimado, em dólar. Pode ser negativo: é o desconto de quem mandou continuar. */
export type Total = { retomadas: number; gasto: number };
type Guardado = Total & { em: number };

const vazio: Total = { retomadas: 0, gasto: 0 };

function ler(): Record<string, Guardado> {
  try {
    const lido: unknown = JSON.parse(localStorage.getItem(CHAVE) ?? "{}");
    if (!lido || typeof lido !== "object" || Array.isArray(lido)) return {};
    const bom: Record<string, Guardado> = {};
    for (const [cadeia, v] of Object.entries(lido as Record<string, Partial<Guardado>>)) {
      if (!cadeia || typeof v !== "object" || !v) continue;
      const num = (x: unknown) => (typeof x === "number" && Number.isFinite(x) ? x : 0);
      bom[cadeia] = { retomadas: num(v.retomadas), gasto: num(v.gasto), em: num(v.em) };
    }
    return bom;
  } catch {
    return {};
  }
}

function gravar(todos: Record<string, Guardado>) {
  const entradas = Object.entries(todos).sort((a, b) => b[1].em - a[1].em).slice(0, MAX_CADEIAS);
  try {
    if (entradas.length) localStorage.setItem(CHAVE, JSON.stringify(Object.fromEntries(entradas)));
    else localStorage.removeItem(CHAVE);
  } catch {
    // Sem armazenamento, os tetos valem só enquanto o IGNIS estiver aberto.
  }
}

/** O que as execuções já encerradas desta cadeia deixaram na conta. */
export function totalDaCadeia(cadeia: string): Total {
  const g = ler()[cadeia];
  return g ? { retomadas: g.retomadas, gasto: g.gasto } : vazio;
}

/** Todas as cadeias com conta guardada. */
export function cadeiasComTotal(): string[] {
  return Object.keys(ler());
}

/** Uma execução desta cadeia acabou: o que ela gastou continua contando para o pedido. */
export function somarNaCadeia(cadeia: string, parte: Partial<Total>) {
  if (!cadeia || (!parte.retomadas && !parte.gasto)) return;
  const todos = ler();
  const antes = todos[cadeia] ?? { ...vazio, em: 0 };
  todos[cadeia] = { retomadas: antes.retomadas + (parte.retomadas ?? 0), gasto: antes.gasto + (parte.gasto ?? 0), em: Date.now() };
  gravar(todos);
}

/** Deixa a conta da cadeia neste valor. Com `vivo`, desconta o que as execuções de pé já trazem na conta delas. */
export function zerarCadeia(cadeia: string, vivo: Total = vazio) {
  if (!cadeia) return;
  const todos = ler();
  if (!vivo.retomadas && !vivo.gasto) delete todos[cadeia];
  else todos[cadeia] = { retomadas: -vivo.retomadas, gasto: -vivo.gasto, em: Date.now() };
  gravar(todos);
}

/** Ao abrir: guarda só as cadeias que ainda existem em algum bot. O resto é de pedido que já acabou. */
export function manterSoCadeias(vivas: Iterable<string>) {
  const ficam = new Set(vivas);
  const todos = ler();
  let mudou = false;
  for (const cadeia of Object.keys(todos)) {
    if (ficam.has(cadeia)) continue;
    delete todos[cadeia];
    mudou = true;
  }
  if (mudou) gravar(todos);
}
