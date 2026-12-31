// <ignis-losango> — o rosto de bots, terminais e da marca. Hoje são as quatro peças 3D da
// rodada 3 do Designer, desenhadas em WebGL pelo motor `losango3d.ts`, que entra sob demanda.
//
// Atributos:
//   estado   "trabalhando"  5 Lâminas: leque abrindo e girando, sem parar (padrão)
//            "esperando"    6B, só as arestas, com flutuação lenta
//            "duvida"       6A, arestas com o cristal claro dentro: o mais vivo dos parados
//            "dormindo"     6C, cristal grafite pousado, quase sem movimento
//            "feliz"        6A com um salto e um giro completo, uma vez, e depois quieta
//            "raiva"        6C baixa, com tremor curto e contorno bem claro
//   tamanho  lado da caixa em pixels (de 20 a 96 no app)
//   fundo    "escuro" (padrão) ou "claro": só diz em que superfície a peça está, para o
//            contorno aparecer sobre o cinza claro do rodapé
//
// Nenhuma peça leva o quadrado cinza atrás, e nenhuma tem rosto ou símbolo: o estado chega a
// quem não vê a figura pelo `aria-label` que o embrulho React põe (TEXTO_DO_ESTADO, src/rosto.ts).
//
// Economias do IGNIS (seção 3 do contrato):
//   · um único contexto WebGL para o app inteiro, no motor;
//   · um desenho por combinação de estado, tamanho e fundo, copiado para os iguais;
//   · teto de 30 quadros por segundo, e o laço para quando nada mais se mexe;
//   · pausa fora da tela (IntersectionObserver) e com a janela oculta (visibilitychange);
//   · solta o contexto e os desenhos quando o último losango sai da tela;
//   · contexto perdido, sem WebGL ou motor ainda carregando: aparece a reserva, que é o
//     desenho SVG de sempre, parado. Nunca um buraco.
//
// Desenho e medidas da reserva: ignis-design/preto-e-branco/ESPEC.md (48x48, dois quadrados de 32).

/** Os estados que o losango sabe mostrar. */
const ESTADOS = ['trabalhando', 'duvida', 'raiva', 'feliz', 'esperando', 'dormindo']

/** Em que superfície a peça está. */
const FUNDOS = ['escuro', 'claro']

/**
 * A peça 3D de cada estado (seção 2 do contrato): 5 = lâminas, 6A = arestas com o cristal
 * dentro, 6B = só as arestas, 6C = só o cristal.
 */
export const PECA_DO_ESTADO = {
  trabalhando: '5',
  esperando: '6B',
  duvida: '6A',
  dormindo: '6C',
  feliz: '6A',
  raiva: '6C',
}

/**
 * Gestos que acontecem uma vez e param, em segundos. Passado isso a peça fica parada e o mesmo
 * quadro serve a todo mundo. Tem que durar mais que o movimento em `losango3d.ts`.
 */
export const UMA_VEZ = { feliz: 1.4, raiva: 0.8 }

/**
 * Quadro representativo de cada estado, para quando nada pode se mexer: o leque aberto, a peça
 * no alto do salto, a raiva já assentada. Nenhum deles pega a peça de perfil.
 */
export const POSE = { trabalhando: 2.72, esperando: 0.8, duvida: 1.6, dormindo: 0, feliz: 0.63, raiva: 1.2 }

/** Os dois quadrados da referência: 32 de lado, centrados na caixa de 48. */
const QUADRADO = 'x="8" y="8" width="32" height="32"'

/** Até aqui é figurinha pequena: traço mais grosso para o desenho não sumir. */
const PEQUENO = 24
/** Daqui para cima cabe respiração; abaixo disso a peça 3D vai no enquadramento justo. */
const GRANDE = 60

/** No máximo 30 quadros por segundo. */
const PERIODO = 1000 / 30
/** Sem nenhum losango na tela por este tempo, o contexto WebGL é devolvido. */
const ESPERA_PARA_SOLTAR = 8000
/** Depois de perder o contexto, espera isto antes de tentar montar o motor de novo. */
const ESPERA_PARA_REVIVER = 2000

/* ---------- reserva: o desenho SVG, parado ---------- */

/**
 * O conteúdo do SVG de um estado. `tamanho` é a largura em pixels: só muda a grossura
 * dos traços; a geometria dos quadrados é sempre a mesma.
 *
 * É a reserva: aparece enquanto o motor 3D carrega, onde não há WebGL e se o contexto se perder.
 * Desenha a silhueta da mesma peça que o 3D mostraria — sem rosto e sem símbolo, como o resto.
 * Duas peças cobrem dois estados cada (6A e 6C), então aqui elas ficam iguais, igual ao 3D.
 */
export function desenha(estado, tamanho) {
  const p = tamanho <= PEQUENO
  const grosso = p ? 4.5 : tamanho >= GRANDE ? 2.5 : 3.5
  const frente = `<rect class="frente" ${QUADRADO}/>`
  const fundo = `<rect class="fundo" ${QUADRADO}/>`
  const arestas = `<rect class="aro" x="10" y="10" width="28" height="28" stroke-width="${grosso}"/>`

  switch (PECA_DO_ESTADO[estado]) {
    // 5 Lâminas: o leque no meio do giro, quadrado reto na frente e losango atrás.
    case '5':
      return fundo + frente
    // 6A: as arestas com o cristal dentro.
    case '6A':
      return arestas + `<rect class="cristal" x="18" y="18" width="12" height="12"/>`
    // 6B: só as arestas.
    case '6B':
      return arestas
    // 6C: a peça cheia.
    default:
      return frente
  }
}

/* ---------- estilo ---------- */

const CSS = `
  :host { display: inline-block; width: 48px; aspect-ratio: 1; line-height: 0; flex-shrink: 0; color: var(--text-strong, #fff) }
  :host([hidden]) { display: none }
  /* Sobre superfície clara a reserva segue a cor do texto de quem está em volta, senão some. */
  :host([fundo="claro"]) { color: inherit }
  .lz, .peca { display: block; width: 100%; height: 100% }
  .lz { overflow: visible }
  /* classe, e não o atributo "hidden": num <svg> ele não existe como propriedade */
  .escondida { display: none }

  .lz rect { transform-origin: 24px 24px }
  .frente { fill: currentColor; transform: rotate(45deg) }
  .fundo { fill: currentColor; fill-opacity: .22 }
  .aro { fill: none; stroke: currentColor; transform: rotate(45deg) }
  /* O cristal de dentro da 6A: o mesmo losango, menor e mais apagado. */
  .cristal { fill: currentColor; fill-opacity: .55; transform: rotate(45deg) }

  /* A reserva nunca se mexe. Trabalhando fica no quadro do meio do giro (quadrado reto na
     frente, losango cinza atrás), que não se confunde com esperando. */
  .trabalhando .frente { transform: none }
  .trabalhando .fundo { transform: rotate(45deg) }
`

/* ---------- quando desenhar ---------- */

/**
 * Em que ponto do gesto o estado está: `t` em segundos e `fim` quando nada mais vai se mexer.
 * `inicio` é o relógio de quando o estado entrou, e `agora` é o do quadro.
 */
export function quadroDoEstado(estado, inicio, agora, reduzido) {
  if (reduzido) return { t: POSE[estado] ?? 0, fim: true }
  const dura = UMA_VEZ[estado]
  if (!dura) return { t: agora / 1000, fim: false }
  const passado = Math.max(0, agora - inicio) / 1000
  // o gesto de uma vez só anda em passos de 1/30 s: quem entrou junto reparte o mesmo desenho
  return passado >= dura ? { t: dura, fim: true } : { t: Math.round(passado * 30) / 30, fim: false }
}

/**
 * A chave de um desenho. Dois losangos com a mesma chave recebem cópia do mesmo quadro — é
 * daqui que sai "um desenho por combinação de estado e tamanho".
 */
export function chaveDoDesenho(estado, lado, fundo, t, fim, pequeno = false) {
  // `pequeno` entra na chave porque muda o enquadramento: dois tamanhos que arredondam para o mesmo
  // lado em pixels (59,9 e 60,1 com dpr 2) não podem repartir o desenho se um deles for justo.
  return `${estado}|${fundo}|${lado}|${pequeno ? 'justo' : 'folga'}|${fim ? 'fim' : UMA_VEZ[estado] ? t.toFixed(2) : 'anda'}`
}

/* ---------- o palco: um motor, um relógio, um desenho por combinação ---------- */

/** Os losangos que estão na página. */
const vivos = new Set()
/** Canvas de rascunho, um por tamanho: é neles que o motor desenha antes de copiar. */
const rascunhos = new Map()

let motor = null
/** 'parado' | 'carregando' | 'pronto' | 'perdido' | 'sem' */
let situacao = 'parado'
let pedido = 0
let ultimo = -1e9
let soltura = 0
let midiaParada = null

const relogio = () => (typeof performance !== 'undefined' ? performance.now() : Date.now())
const oculta = () => typeof document !== 'undefined' && document.hidden === true
const adia = (fn) => (typeof requestIdleCallback === 'function' ? requestIdleCallback(fn, { timeout: 1000 }) : setTimeout(fn, 200))

/** Com `prefers-reduced-motion: reduce`, nada se mexe: um quadro só, representativo do estado. */
function movimentoReduzido() {
  if (typeof matchMedia !== 'function') return false
  if (!midiaParada) {
    midiaParada = matchMedia('(prefers-reduced-motion: reduce)')
    midiaParada.addEventListener?.('change', () => {
      for (const el of vivos) el.pintada = false
      pedeQuadro()
    })
  }
  return midiaParada.matches
}

function pedeQuadro() {
  if (pedido || situacao !== 'pronto' || oculta()) return
  if (typeof requestAnimationFrame !== 'function') return
  pedido = requestAnimationFrame(quadro)
}

function quadro(ms) {
  pedido = 0
  if (situacao !== 'pronto' || oculta()) return
  // teto de 30 quadros por segundo
  if (ms - ultimo < PERIODO - 2) {
    pedeQuadro()
    return
  }
  ultimo = ms
  if (desenhaTodos(ms)) pedeQuadro()
}

/** Desenha o quadro de todo mundo. Devolve `true` se alguma peça ainda está se mexendo. */
function desenhaTodos(ms) {
  const reduzido = movimentoReduzido()
  const dpr = Math.min(2, (typeof devicePixelRatio === 'number' && devicePixelRatio) || 1)
  const grupos = new Map()
  let mexendo = false
  for (const el of vivos) {
    // fora da tela, ninguém desenha
    if (!el.visivel || !el.isConnected) continue
    const tamanho = el.tamanho
    const lado = Math.round(tamanho * dpr)
    if (!lado) continue
    const estado = el.estado
    const { t, fim } = quadroDoEstado(estado, el.inicio ?? ms, ms, reduzido)
    if (!fim) mexendo = true
    const pequeno = tamanho < GRANDE
    const chave = chaveDoDesenho(estado, lado, el.fundo, t, fim, pequeno)
    let g = grupos.get(chave)
    if (!g) grupos.set(chave, (g = { estado, fundo: el.fundo, pequeno, lado, t, fim, quem: [] }))
    g.quem.push(el)
  }
  for (const g of grupos.values()) {
    // um desenho por combinação: os iguais copiam este mesmo quadro
    const refaz = !g.fim || g.quem.some((el) => !el.pintada)
    const r = rascunho(g.lado)
    if (!r) continue
    if (refaz) {
      let ok = false
      try {
        ok = motor.desenhaPeca(g.estado, r.ctx, g.lado, g.pequeno, g.t, g.fundo === 'claro')
      } catch {
        ok = false
      }
      if (!ok) {
        semMotor()
        return false
      }
    }
    for (const el of g.quem) if (refaz || !el.pintada) el.copiaDoRascunho(r.tela)
  }
  return mexendo
}

function rascunho(lado) {
  let r = rascunhos.get(lado)
  if (!r) {
    if (typeof document === 'undefined') return null
    const tela = document.createElement('canvas')
    tela.width = tela.height = lado
    const ctx = tela.getContext('2d')
    if (!ctx) return null
    rascunhos.set(lado, (r = { tela, ctx }))
  }
  return r
}

/** Nada de WebGL neste computador (ou o motor não carregou): a reserva fica. */
function semMotor() {
  situacao = 'sem'
  motor = null
  for (const el of vivos) el.mostraReserva()
}

/**
 * O contexto se perdeu ou voltou. Enquanto não volta, todo mundo mostra a reserva — e, passado um
 * tempinho, o motor é montado do zero. Perder o contexto é passageiro (o computador dormiu, a placa
 * de vídeo trocou, o navegador estourou o número de contextos): não pode condenar a sessão inteira.
 */
function contextoMudou(ativo) {
  if (ativo) {
    situacao = 'pronto'
    for (const el of vivos) el.pintada = false
    pedeQuadro()
    return
  }
  situacao = 'perdido'
  for (const el of vivos) el.mostraReserva()
  clearTimeout(revive)
  revive = setTimeout(() => {
    if (situacao !== 'perdido') return
    // o módulo já está carregado; `liga()` cria renderizador e cenas de novo
    if (motor?.liga()) {
      situacao = 'pronto'
      for (const el of vivos) el.pintada = false
      pedeQuadro()
    } else {
      semMotor()
    }
  }, ESPERA_PARA_REVIVER)
}
let revive

/** Busca o motor 3D sob demanda: o three.js não atrasa a abertura do app. */
function querMotor() {
  if (situacao !== 'parado') {
    pedeQuadro()
    return
  }
  situacao = 'carregando'
  adia(() => {
    import('./losango3d')
      .then((m) => {
        if (!vivos.size) {
          // ninguém mais precisa: nem liga o contexto
          situacao = 'parado'
          return
        }
        if (!m.liga()) {
          semMotor()
          return
        }
        motor = m
        m.avisaDoContexto(contextoMudou)
        situacao = 'pronto'
        pedeQuadro()
      })
      .catch(() => semMotor())
  })
}

/** Sem losango na tela, devolve o contexto WebGL e os rascunhos (com folga: trocar de tela
 *  desmonta e monta de novo em seguida). */
function talvezSolte() {
  clearTimeout(soltura)
  if (vivos.size) return
  soltura = setTimeout(() => {
    if (vivos.size) return
    for (const r of rascunhos.values()) r.tela.width = r.tela.height = 0
    rascunhos.clear()
    motor?.libera()
  }, ESPERA_PARA_SOLTAR)
}

// Um observador para todas: fora da tela, pausa.
let naTela
function observar(elemento) {
  if (typeof IntersectionObserver === 'undefined') return
  naTela ||= new IntersectionObserver((es) => {
    for (const e of es) e.target.visivel = e.isIntersecting
    pedeQuadro()
  })
  naTela.observe(elemento)
}

// Janela oculta: o laço para e só volta quando ela aparece de novo.
if (typeof document !== 'undefined' && typeof document.addEventListener === 'function') {
  document.addEventListener('visibilitychange', () => {
    if (!oculta()) pedeQuadro()
  })
}

/* ---------- componente ---------- */

// No servidor (SSR) não existe HTMLElement; a classe só é usada no navegador.
const Base = typeof HTMLElement === 'undefined' ? class {} : HTMLElement

export class IgnisLosango extends Base {
  static observedAttributes = ['estado', 'tamanho', 'fundo']

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML =
        `<style>${CSS}</style><svg class="lz" viewBox="0 0 48 48" aria-hidden="true"></svg><canvas class="peca escondida" aria-hidden="true"></canvas>`
    }
    this.svg = this.shadowRoot.querySelector('svg')
    this.tela = this.shadowRoot.querySelector('canvas')
    this.visivel = true
    this.pintada = false
    this.chave = ''
    this.atualiza()
    observar(this)
    vivos.add(this)
    clearTimeout(soltura)
    querMotor()
  }

  disconnectedCallback() {
    naTela?.unobserve(this)
    vivos.delete(this)
    this.pintada = false
    talvezSolte()
  }

  attributeChangedCallback(_nome, antes, depois) {
    if (antes !== depois && this.isConnected && this.shadowRoot) this.atualiza()
  }

  get estado() {
    const situacaoDele = this.getAttribute('estado')
    return ESTADOS.includes(situacaoDele) ? situacaoDele : 'trabalhando'
  }

  // o React escreve a propriedade, e não o atributo, quando ela existe: sem isto a tela quebra
  set estado(valor) {
    this.setAttribute('estado', valor)
  }

  get tamanho() {
    const pedidoDele = Number(this.getAttribute('tamanho'))
    return pedidoDele > 0 ? pedidoDele : this.clientWidth || 48
  }

  set tamanho(valor) {
    this.setAttribute('tamanho', String(valor))
  }

  get fundo() {
    const qual = this.getAttribute('fundo')
    return FUNDOS.includes(qual) ? qual : 'escuro'
  }

  set fundo(valor) {
    this.setAttribute('fundo', valor)
  }

  /** Copia para cá o quadro que o motor acabou de desenhar no rascunho. */
  copiaDoRascunho(fonte) {
    const lado = fonte.width
    const tela = this.tela
    if (!tela) return
    if (tela.width !== lado) tela.width = tela.height = lado
    const ctx = (this.ctx ||= tela.getContext('2d'))
    if (!ctx) return
    ctx.clearRect(0, 0, lado, lado)
    ctx.drawImage(fonte, 0, 0)
    this.pintada = true
    tela.classList.remove('escondida')
    this.svg.classList.add('escondida')
  }

  /** Volta para o desenho SVG, parado. */
  mostraReserva() {
    this.pintada = false
    this.tela?.classList.add('escondida')
    this.svg?.classList.remove('escondida')
  }

  atualiza() {
    const estado = this.estado
    const tamanho = this.tamanho
    const chave = `${estado}|${tamanho}|${this.fundo}`
    if (chave === this.chave) return
    // o gesto que acontece uma vez começa quando o estado entra
    // Arredondado para 1/10 s: dez bots que terminam quase juntos repartem um desenho só, em vez de
    // pedirem um render cada. A diferença no gesto não se vê.
    if (this.chave.split('|')[0] !== estado) this.inicio = Math.round(relogio() / 100) * 100
    this.chave = chave
    this.pintada = false
    // a reserva fica sempre pronta por baixo: é ela que aparece se o 3D não puder desenhar
    const svg = this.svg
    for (const velha of ESTADOS) svg.classList.toggle(velha, velha === estado)
    svg.innerHTML = desenha(estado, tamanho)
    if (situacao !== 'pronto') this.mostraReserva()
    pedeQuadro()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ignis-losango')) {
  customElements.define('ignis-losango', IgnisLosango)
}
