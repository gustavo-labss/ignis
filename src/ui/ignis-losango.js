// <ignis-losango> — o losango que carrega: um quadrado cinza e, na frente, o mesmo quadrado virado 45°.
// Em SVG e CSS, sem canvas e sem dependências. Substitui a engrenagem como rosto de bots, terminais e da marca.
//
// Atributos:
//   estado   "trabalhando"  os dois quadrados giram, um para cada lado, sem parar (padrão)
//            "duvida"       contorno de losango com "?" dentro
//            "raiva"        estrela de oito pontas com "!" recortado
//            "feliz"        losango cheio com um certo recortado
//            "esperando"    losango e quadrado parados
//            "dormindo"     losango pequeno, só contorno, apagado
//   tamanho  largura em pixels; decide a grossura dos traços (até 24, até 59, daí para cima)
//
// Desenho e medidas: ignis-design/preto-e-branco/ESPEC.md, tirados da referência do Figma
// (48x48, dois quadrados de 32, 90° por passo em 250 ms lineares, volta inteira em 1,1 s).
// Economias do IGNIS: fora da tela a animação pausa; com movimento reduzido nada se mexe.

const ESTADOS = ['trabalhando', 'duvida', 'raiva', 'feliz', 'esperando', 'dormindo']

/** Os dois quadrados da referência: 32 de lado, centrados na caixa de 48. */
const QUADRADO = 'x="8" y="8" width="32" height="32"'

/** Até aqui é figurinha pequena: traço mais grosso para o desenho não sumir. */
const PEQUENO = 24
/** Daqui para cima cabe respiração e o gesto da dúvida se repete. */
const GRANDE = 60

/* ---------- desenho ---------- */

/**
 * O conteúdo do SVG de um estado. `tamanho` é a largura em pixels: só muda a grossura
 * dos traços; a geometria dos quadrados é sempre a mesma.
 */
export function desenha(estado, tamanho) {
  const p = tamanho <= PEQUENO
  const g = tamanho >= GRANDE
  const frente = `<rect class="frente" ${QUADRADO}/>`
  const fundo = `<rect class="fundo" ${QUADRADO}/>`
  // Recorte de verdade (máscara), e não um desenho na cor do fundo: vale sobre bg1, bg2 e bg3.
  // O id vive dentro do shadow DOM desta instância, então não briga com o das outras.
  const corte = (d) => `<mask id="corte" maskUnits="userSpaceOnUse" x="0" y="0" width="48" height="48"><rect width="48" height="48" fill="#fff"/>${d}</mask>`
  const traco = (d, w) => `<path d="${d}" fill="none" stroke="#000" stroke-width="${w}" stroke-linecap="square"/>`

  if (estado === 'trabalhando' || estado === 'esperando') return fundo + frente
  if (estado === 'dormindo') return `<rect class="oco" x="12" y="12" width="24" height="24" stroke-width="${p ? 4 : g ? 2.5 : 3}"/>`
  if (estado === 'duvida') {
    const w = p ? 5.5 : 4
    return `<g class="tudo"><rect class="aro" x="10" y="10" width="28" height="28" stroke-width="${p ? 4.5 : 3.5}"/>` +
      `<path class="glifo" d="M19.5 20C19.5 14.5 28.5 14.5 28.5 20C28.5 23.5 24 23.5 24 27.5" stroke-width="${w}"/>` +
      `<rect class="ponto" x="${24 - w / 2}" y="${33 - w / 2}" width="${w}" height="${w}"/></g>`
  }
  if (estado === 'feliz') {
    return corte(traco('M15 24.5L21.5 31L33 18.5', p ? 6.5 : 5)) + `<g class="tudo"><g mask="url(#corte)">${frente}</g></g>`
  }
  // raiva: losango e quadrado cheios viram uma estrela de oito pontas, com o "!" recortado
  const w = p ? 7 : 6
  return corte(`<rect x="${24 - w / 2}" y="12" width="${w}" height="16"/><rect x="${24 - w / 2}" y="${p ? 31 : 32}" width="${w}" height="${w}"/>`) +
    `<g class="tudo"><g mask="url(#corte)">${frente}<rect class="cheio" ${QUADRADO}/></g></g>`
}

/* ---------- estilo ---------- */

const CSS = `
  :host { display: inline-block; width: 48px; aspect-ratio: 1; line-height: 0; flex-shrink: 0; color: var(--text-strong, #fff) }
  :host([hidden]) { display: none }
  .lz { display: block; width: 100%; height: 100%; overflow: visible }
  .lz rect, .lz .tudo { transform-origin: 24px 24px }
  .frente { fill: currentColor; transform: rotate(45deg) }
  .cheio { fill: currentColor }
  .fundo { fill: currentColor; fill-opacity: .22 }
  .oco { fill: none; stroke: var(--text-muted, #999); transform: rotate(45deg) }
  .aro { fill: none; stroke: currentColor; transform: rotate(45deg) }
  .glifo { fill: none; stroke: currentColor; stroke-linecap: square }
  .ponto { fill: currentColor }

  /* Trabalhando: a referência. 90° em 250 ms lineares e 25 ms de descanso no losango = 275 ms por passo. */
  .trabalhando .frente { animation: frente 275ms linear infinite }
  .trabalhando .fundo { animation: fundo 275ms linear infinite }
  @keyframes frente { 0% { transform: rotate(45deg) } 90.9%, 100% { transform: rotate(135deg) } }
  @keyframes fundo { 0% { transform: rotate(0deg) } 90.9%, 100% { transform: rotate(-90deg) } }

  /* Os outros: um gesto quando aparecem, e param. */
  .feliz .tudo { animation: pulo 350ms ease-out 1 }
  .raiva .tudo { animation: treme 400ms linear 1 }
  .duvida .tudo { animation: inclina 600ms ease-in-out 1 }
  .grande.duvida .tudo { animation: inclinaDeNovo 3s ease-in-out infinite }
  .grande.dormindo .oco { animation: respira 4s ease-in-out infinite }
  @keyframes pulo { 0% { transform: scale(.8) } 60% { transform: scale(1.12) } 100% { transform: scale(1) } }
  @keyframes treme { 0%, 100% { transform: none } 20%, 60% { transform: translateX(-3px) } 40%, 80% { transform: translateX(3px) } }
  @keyframes inclina { 0%, 100% { transform: none } 35% { transform: rotate(-12deg) } 70% { transform: rotate(10deg) } }
  @keyframes inclinaDeNovo { 0%, 20%, 100% { transform: none } 7% { transform: rotate(-12deg) } 14% { transform: rotate(10deg) } }
  @keyframes respira { 50% { opacity: .5 } }

  /* Fora da tela, a animação espera. */
  .fora * { animation-play-state: paused !important }

  /* Movimento reduzido: nada se mexe, e trabalhando fica no quadro do meio do giro
     (quadrado reto na frente, losango cinza atrás), que não se confunde com esperando. */
  @media (prefers-reduced-motion: reduce) {
    .lz, .lz * { animation: none !important }
    .trabalhando .frente { transform: none }
    .trabalhando .fundo { transform: rotate(45deg) }
  }
`

/* ---------- componente ---------- */

// Um observador para todas: fora da tela, pausa.
let naTela
function observar(elemento) {
  if (typeof IntersectionObserver === 'undefined') return
  naTela ||= new IntersectionObserver((es) => es.forEach((e) => e.target.shadowRoot.lastElementChild.classList.toggle('fora', !e.isIntersecting)))
  naTela.observe(elemento)
}

// No servidor (SSR) não existe HTMLElement; a classe só é usada no navegador.
const Base = typeof HTMLElement === 'undefined' ? class {} : HTMLElement

export class IgnisLosango extends Base {
  static observedAttributes = ['estado', 'tamanho']

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><svg class="lz" viewBox="0 0 48 48" aria-hidden="true"></svg>`
    }
    this.atualiza()
    observar(this)
  }

  disconnectedCallback() {
    naTela?.unobserve(this)
  }

  attributeChangedCallback(_nome, antes, depois) {
    if (antes !== depois && this.isConnected && this.shadowRoot) this.atualiza()
  }

  get estado() {
    const situacao = this.getAttribute('estado')
    return ESTADOS.includes(situacao) ? situacao : 'trabalhando'
  }

  // o React escreve a propriedade, e não o atributo, quando ela existe: sem isto a tela quebra
  set estado(valor) {
    this.setAttribute('estado', valor)
  }

  get tamanho() {
    const pedido = Number(this.getAttribute('tamanho'))
    return pedido > 0 ? pedido : this.clientWidth || 48
  }

  set tamanho(valor) {
    this.setAttribute('tamanho', String(valor))
  }

  atualiza() {
    const estado = this.estado
    const tamanho = this.tamanho
    const svg = this.shadowRoot.lastElementChild
    // Redesenhar à toa reiniciaria o giro: só mexe quando estado ou grossura mudam de verdade.
    const chave = `${estado}|${tamanho}`
    if (chave === this.chave) return
    this.chave = chave
    // Mexe só nas classes do estado: a de "fora da tela" é do observador e tem que ficar.
    for (const velha of ESTADOS) svg.classList.toggle(velha, velha === estado)
    svg.classList.toggle('grande', tamanho >= GRANDE)
    svg.innerHTML = desenha(estado, tamanho)
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ignis-losango')) {
  customElements.define('ignis-losango', IgnisLosango)
}
