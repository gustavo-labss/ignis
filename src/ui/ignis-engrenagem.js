// <ignis-engrenagem> — engrenagem com um foguinho de rosto, em SVG, com volume 3D macio. Sem canvas e sem dependências.
//
// Atributos:
//   tipo        "calma" | "curiosa" | "animada" (muda a cor e o ritmo)
//   estado      "trabalhando"  voa dentro da roda girando (padrão)
//               "duvida"       o chat respondeu com uma pergunta
//               "raiva"        deu erro
//               "feliz"        terminou bem
//               "esperando"    acordada, sem nada para fazer
//               "dormindo"     parada
//   cor         da engrenagem e do fogo, em hexadecimal, como "#12b886" (sem ela, vale a cor do tipo)
//   sem-sombra  tira a sombra do chão
//
// O desenho é o original; no IGNIS entraram só duas economias, além do movimento reduzido:
// fora da tela a animação pausa, e a pequena que não está fazendo nada fica parada.

const COR_DO_TIPO = { calma: '#45b8cc', curiosa: '#9a6bf0', animada: '#ff5c9e' }
const ESTADOS = ['trabalhando', 'duvida', 'raiva', 'feliz', 'esperando', 'dormindo']
const CX = 60
const CY = 60
const FURO = 32

// ---------- cores ----------

function paraHsl(hex) {
  let h = String(hex || '').trim().replace(/^#/, '')
  if (/^[0-9a-f]{3}$/i.test(h)) h = h.replace(/./g, '$&$&')
  if (!/^[0-9a-f]{6}$/i.test(h)) return null
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255)
  const max = Math.max(r, g, b)
  const min = Math.min(r, g, b)
  const d = max - min
  const l = (max + min) / 2
  const s = d ? d / (1 - Math.abs(2 * l - 1)) : 0
  let m = 0
  if (d) {
    if (max === r) m = ((g - b) / d + 6) % 6
    else if (max === g) m = (b - r) / d + 2
    else m = (r - g) / d + 4
  }
  return [m * 60, s * 100, l * 100]
}

/** De uma cor só, tira todos os tons do desenho. */
function paleta(hex, tipo) {
  const [h, s, l0] = paraHsl(hex) || paraHsl(COR_DO_TIPO[tipo])
  const l = Math.min(68, Math.max(46, l0)) // cor escura ou clara demais continua legível
  const tom = (ds, nl) => `hsl(${h.toFixed(1)} ${Math.min(100, s * ds).toFixed(1)}% ${nl.toFixed(1)}%)`
  // Amarelo, verde e ciano brilham mais: o fogo dessas cores escurece para os olhos brancos aparecerem.
  const f = l - 13 * Math.max(0, Math.cos(((h - 120) * Math.PI) / 210))
  return {
    base: tom(0.92, l + 3),
    claro: tom(1, Math.min(92, l + 26)),
    escuro: tom(0.85, l * 0.36),
    fundo: tom(0.6, 13),
    'fundo-luz': tom(0.6, 24),
    // O fogo usa a cor da engrenagem, mais viva. O miolo não clareia demais, para o rosto branco aparecer.
    'fogo-ponta': tom(1.25, f - 5),
    'fogo-base': tom(1.25, f + 4),
    'fogo-miolo': tom(1.25, Math.min(68, f + 9)),
    'fogo-luz': tom(1.2, Math.min(94, l + 32)),
    'fogo-sombra': tom(1.1, l * 0.42),
  }
}

// ---------- formas ----------

/** Contorno da engrenagem: 8 dentes macios e um furo no meio. */
const ENGRENAGEM = (() => {
  const pts = []
  for (let i = 0; i < 8; i++) {
    for (const [graus, raio] of [[-16, 44], [-10, 56], [10, 56], [16, 44]]) {
      const a = ((i * 45 + graus) * Math.PI) / 180
      pts.push([CX + raio * Math.sin(a), CY - raio * Math.cos(a)])
    }
  }
  const rumo = (a, b, dist) => {
    const t = Math.min(0.48, dist / Math.hypot(b[0] - a[0], b[1] - a[1]))
    return `${(a[0] + (b[0] - a[0]) * t).toFixed(2)} ${(a[1] + (b[1] - a[1]) * t).toFixed(2)}`
  }
  return pts.map((p, i) => {
    const antes = pts[(i + pts.length - 1) % pts.length]
    const depois = pts[(i + 1) % pts.length]
    return `${i ? 'L' : 'M'}${rumo(p, antes, 6.5)}Q${p[0].toFixed(2)} ${p[1].toFixed(2)} ${rumo(p, depois, 6.5)}`
  }).join('') + `ZM${CX - FURO} ${CY}a${FURO} ${FURO} 0 1 0 ${FURO * 2} 0a${FURO} ${FURO} 0 1 0 ${-FURO * 2} 0Z`
})()

/**
 * Línguas de fogo que nascem no corpo, sobem afinando e somem.
 * O filtro "junta" funde tudo numa chama só e amacia as pontas.
 */
function linguas(ritmo) {
  // x: onde nasce; l: largura; a: altura; vira: para que lado a ponta se curva; sobe: quanto sobe
  const uma = (x, l, a, vira, sobe, inicio) => {
    const ciclo = 1.9 * ritmo
    const forma = `M${x - l} 68C${x - l} ${68 - a * 0.45} ${x - vira} ${68 - a * 0.55} ${x + vira} ${68 - a}C${x + vira * 0.6 + l * 0.5} ${68 - a * 0.65} ${x + l} ${68 - a * 0.4} ${x + l} 68Z`
    return `<path class="lingua" d="${forma}" style="--sobe:${-sobe}px;--dx:${vira * 0.5}px;animation-duration:${ciclo.toFixed(2)}s;animation-delay:calc(var(--atraso) - ${(ciclo * inicio).toFixed(2)}s)"/>`
  }
  return `<g fill="url(#fogo)" filter="url(#macio)"><g filter="url(#junta)">
    <path d="M60.5 84C47 84 39 75 39 64C39 57 43 52 48 49C54 47 58 43 61 38C64 43 68 47 73 50C79 53 82 58 82 64C82 75 74 84 60.5 84Z"/>
    ${uma(59, 14, 38, 4, 13, 0)}${uma(63, 13, 36, -4, 13, 0.5)}
    ${uma(50, 10, 25, -2, 11, 0.3)}${uma(71, 10, 26, 2, 11, 0.8)}
  </g></g>
  <path class="miolo" d="M60.5 80C50 80 45 73 46 65C47 59 51 58 54 55C57 56 60 53 61 49C63 54 71 57 74 62C78 70 73 80 60.5 80Z" filter="url(#difuso)"/>`
}

// O rosto é o do primeiro protótipo: dois olhos ovais, sem boca, em branco.
const ACORDADA = '<g class="olhos"><ellipse cx="52.3" cy="65" rx="3.3" ry="6.4"/><ellipse cx="68.7" cy="65" rx="3.3" ry="6.4"/></g>'

const ROSTO = {
  trabalhando: ACORDADA,
  esperando: ACORDADA,
  dormindo: '<path d="M46.8 63.5Q52.3 75.5 57.8 63.5Q52.3 67.5 46.8 63.5ZM63.2 63.5Q68.7 75.5 74.2 63.5Q68.7 67.5 63.2 63.5Z"/>',
  duvida: '<g class="olhar"><ellipse cx="52.3" cy="67" rx="3.1" ry="4.2"/><ellipse cx="68.7" cy="65" rx="3.6" ry="7"/></g><path class="linha sobrancelha" d="M64 54.5Q69 50.5 73.5 54.5"/>',
  raiva: '<path d="M48.2 61L57 66.2Q56.8 73 52.8 73Q48.2 73 48.2 61ZM72.8 61L64 66.2Q64.2 73 68.2 73Q72.8 73 72.8 61Z"/>',
  feliz: '<path d="M46.8 66.5Q52.3 55.5 57.8 66.5Q52.3 61 46.8 66.5ZM63.2 66.5Q68.7 55.5 74.2 66.5Q68.7 61 63.2 66.5ZM54.5 69.5H66.5Q66 77.5 60.5 77.5Q55 77.5 54.5 69.5Z"/>',
}

const INTERROGACAO = 'M94 15Q94 6.5 102 6.5Q110 6.5 110 13.5Q110 18 105.5 20.5Q102 22.5 102 26M102 34.5V34.6'

/**
 * Dá volume a uma forma chapada: luz em cima à esquerda, sombra embaixo à direita.
 * O filtro fica por fora do que gira, então a luz não roda junto com os dentes.
 */
function volume(id, luz, sombra, forca) {
  const camada = (nome, borrao, dx, dy, cor, opacidade) => `
    <feGaussianBlur in="SourceAlpha" stdDeviation="${borrao}"/>
    <feOffset dx="${dx}" dy="${dy}" result="${nome}o"/>
    <feFlood flood-color="${cor}" flood-opacity="${opacidade}"/>
    <feComposite operator="out" in2="${nome}o"/>
    <feComposite operator="in" in2="SourceAlpha" result="${nome}"/>`
  return `
  <filter id="${id}" x="-45%" y="-45%" width="190%" height="190%" color-interpolation-filters="sRGB">
    ${camada('a', 12, -10, -16, sombra, 0.6 * forca)}
    ${camada('b', 2.6, -2.5, -3.5, sombra, 0.6 * forca)}
    ${camada('c', 2.4, 2.2, 3.2, luz, 0.7 * forca)}
    ${camada('d', 0.9, 1.1, 1.7, '#fff', 0.4 * forca)}
    <feMerge>
      <feMergeNode in="SourceGraphic"/><feMergeNode in="a"/><feMergeNode in="b"/>
      <feMergeNode in="c"/><feMergeNode in="d"/>
    </feMerge>
  </filter>`
}

// ---------- estilo ----------

const CSS = `
  :host { display: inline-block; width: 48px; aspect-ratio: 1; line-height: 0; flex-shrink: 0 }
  :host([hidden]) { display: none }
  .palco, .chama, .corpo { display: grid; width: 100%; height: 100% }
  .palco > *, .chama > *, .corpo > * { grid-area: 1 / 1; width: 100%; height: 100%; overflow: visible }
  .palco { animation: entra .35s ease-out }

  .chama, .corpo { transform-origin: 50% 74% }
  .engrenagem { transform-origin: 50% 50% }
  .olhos, .sobrancelha, .marca { transform-box: fill-box; transform-origin: 50% 50% }
  .roda { transform-origin: ${CX}px ${CY}px; fill: var(--base); fill-rule: evenodd }
  .fogo1 { stop-color: var(--fogo-ponta) }
  .fogo2 { stop-color: var(--fogo-base) }
  .miolo { fill: var(--fogo-miolo) }
  .brilho { stop-color: var(--fogo-base) }
  .rosto { fill: #fff; position: relative; z-index: 1; filter: drop-shadow(0 0 1px rgb(0 0 0 / .5)) }
  .linha { fill: none; stroke: #fff; stroke-width: 2.6; stroke-linecap: round; stroke-linejoin: round }
  .marca { fill: none; stroke: #ffd454; stroke-width: 6; stroke-linecap: round; stroke-linejoin: round }
  .borda { fill: none; stroke: #14121c; stroke-width: 12; stroke-linecap: round; stroke-linejoin: round }
  .engrenagem, .chama, .corpo, .roda, .olhos, .olhar, .sobrancelha, .marca { animation-delay: var(--atraso) }

  /* Trabalhando: voa dentro da roda, com a chama ficando para trás. --volta é o tempo de uma volta no ar. */
  .trabalhando { --volta: 3.4s }
  .calma.trabalhando { --volta: 4.6s }
  .animada.trabalhando { --volta: 2.4s }
  .trabalhando .roda { animation: gira calc(var(--volta) * 2) linear infinite }
  .trabalhando .chama { animation: voa var(--volta) ease-in-out infinite }
  .trabalhando .corpo { transform-origin: 50% 52%; animation: rastro calc(var(--volta) / 2) ease-in-out infinite alternate }
  .trabalhando .olhos, .esperando .olhos { animation: pisca 4.2s linear infinite }

  /* Dúvida: inclina a cabeça, olha em volta e a roda hesita. */
  .duvida .roda { animation: hesita 3.2s ease-in-out infinite }
  .duvida .corpo { animation: inclina 3.2s ease-in-out infinite }
  .duvida .olhar { animation: procura 3.2s ease-in-out infinite }
  .duvida .sobrancelha { animation: ergue 3.2s ease-in-out infinite }
  .duvida .marca { animation: pulsa 1.6s ease-in-out infinite }

  /* Raiva: fogo vermelho e alto, tudo treme. */
  .raiva { --fogo-luz: #ffc06a; --fogo-sombra: #8a0d08 }
  .raiva .brilho { stop-color: #ff4a1c }
  .raiva .fogo1 { stop-color: #c40d12 }
  .raiva .fogo2 { stop-color: #ff4a1c }
  .raiva .miolo { fill: #f2521c }
  .raiva .engrenagem { animation: treme 1.8s linear infinite }
  .raiva .corpo { animation: ferve .5s ease-in-out infinite alternate }

  /* Feliz: pulinhos. */
  .feliz .roda { animation: gira 10s linear infinite }
  .feliz .chama { animation: comemora .5s ease-out infinite alternate }
  .feliz .corpo { animation: gingado 1s ease-in-out infinite alternate }

  /* Dormindo: para, escurece um pouco, o fogo baixa e cochila. */
  .dormindo .engrenagem, .dormindo .forma { filter: saturate(.9) brightness(.9) }
  .dormindo .corpo { animation: respira 3.6s ease-in-out infinite }

  .lingua { transform-box: fill-box; transform-origin: 50% 100%; animation: sobe 1.9s linear infinite }
  @keyframes sobe {
    0% { transform: scale(.9, .35) }
    40% { transform: translate(0, calc(var(--sobe) * .3)) scale(.85, 1) }
    100% { transform: translate(var(--dx), calc(var(--sobe) * 1.6)) scale(.12, .45) }
  }
  @keyframes entra { from { transform: scale(.86) } 60% { transform: scale(1.05) } }
  @keyframes gira { to { transform: rotate(360deg) } }
  @keyframes voa {
    0%, 100% { transform: translate(-3.5%, 1%) }
    25% { transform: translate(0, -4%) rotate(-5deg) }
    50% { transform: translate(4.5%, 0) }
    75% { transform: translate(0, 4%) rotate(5deg) }
  }
  @keyframes rastro {
    from { transform: rotate(-36deg) }
    to { transform: rotate(-29deg) }
  }
  @keyframes pisca { 0%, 93%, 100% { transform: none } 96.5% { transform: scaleY(.1) } }
  @keyframes hesita { 0%, 100% { transform: rotate(-7deg) } 50% { transform: rotate(9deg) } }
  @keyframes inclina { 0%, 100% { transform: rotate(-3deg) } 35%, 75% { transform: rotate(9deg) } }
  @keyframes procura {
    0%, 100% { transform: translate(-1.5px, 0) }
    35%, 75% { transform: translate(2px, -1.8px) }
  }
  @keyframes ergue { 0%, 100% { transform: none } 35%, 75% { transform: translateY(-2px) } }
  @keyframes pulsa { 0%, 100% { transform: scale(.92) rotate(-4deg) } 50% { transform: scale(1.08) rotate(6deg) } }
  @keyframes treme {
    0%, 45%, 100% { transform: none }
    5%, 15%, 25%, 35% { transform: translateX(-2.5%) rotate(-2deg) }
    10%, 20%, 30%, 40% { transform: translateX(2.5%) rotate(2deg) }
  }
  @keyframes ferve { from { transform: translateX(-1%) scale(1.02, 1.04) } to { transform: translateX(1%) scale(1.05, 1.14) } }
  @keyframes comemora { from { transform: scale(1.05, .92) } to { transform: translateY(-7%) } }
  @keyframes gingado { from { transform: rotate(-6deg) } to { transform: rotate(6deg) } }
  @keyframes respira { 0%, 100% { transform: scale(.94, .78) } 50% { transform: scale(.92, .85) } }
  .fora * { animation-play-state: paused !important }
  .quieta * { animation: none !important }
  .quieta .dormindo .corpo { transform: scale(.93, .8) }
  @media (prefers-reduced-motion: reduce) {
    * { animation: none !important }
    .trabalhando .corpo { transform: rotate(-33deg) }
    .dormindo .corpo { transform: scale(.93, .8) }
  }
`

// ---------- componente ----------

/** Daqui para cima a figura respira mesmo sem fazer nada; abaixo, só se mexe quem tem o que dizer. */
const GRANDE = 60

/** A pequena que só espera ou dorme não precisa de quadro nenhum. */
export function ficaParada(estado, largura) {
  return (estado === 'esperando' || estado === 'dormindo') && largura < GRANDE
}

// Um observador para todas: fora da tela, pausa; mudou de tamanho, confere de novo se precisa se mexer.
let naTela
let tamanhos
function observar(elemento) {
  if (typeof IntersectionObserver !== 'undefined') {
    naTela ||= new IntersectionObserver((es) => es.forEach((e) => e.target.shadowRoot.lastElementChild.classList.toggle('fora', !e.isIntersecting)))
    naTela.observe(elemento)
  }
  if (typeof ResizeObserver !== 'undefined') {
    tamanhos ||= new ResizeObserver((es) => es.forEach((e) => e.target.aquieta()))
    tamanhos.observe(elemento)
  }
}

// Três camadas separadas: a chama balança sem obrigar a redesenhar a engrenagem.
function desenha(tipo, estado, sombra) {
  // Ritmo das línguas de fogo: menor é mais rápido.
  const r = { trabalhando: 0.7, raiva: 0.45, feliz: 0.75, dormindo: 1.8 }[estado] ?? 1
  const ritmo = r * { calma: 1.2, curiosa: 1, animada: 0.85 }[tipo]
  const voando = estado === 'trabalhando'
  // Voando, o fogo encolhe um pouco para ter espaço dentro da roda.
  const lugar = `transform="translate(${voando ? '60 84' : '60 89'}) scale(${voando ? 0.86 : 1.1}) translate(-60.5 -84)"`
  return `
  <div class="palco ${tipo} ${estado}" aria-hidden="true">
    <svg class="engrenagem" viewBox="0 0 120 120">
      <defs>
        ${volume('metal', 'var(--claro)', 'var(--escuro)', 1)}
        <radialGradient id="fundo" cx=".6" cy=".72" r=".7">
          <stop offset="0" stop-color="var(--fundo-luz)"/><stop offset="1" stop-color="var(--fundo)"/>
        </radialGradient>
        <radialGradient id="brilho">
          <stop class="brilho" offset="0" stop-opacity=".6"/><stop class="brilho" offset="1" stop-opacity="0"/>
        </radialGradient>
        <radialGradient id="chao"><stop offset="0" stop-opacity=".5"/><stop offset="1" stop-opacity="0"/></radialGradient>
      </defs>
      ${sombra ? '<ellipse cx="60" cy="117" rx="44" ry="7" fill="url(#chao)"/>' : ''}
      <circle cx="${CX}" cy="${CY}" r="${FURO + 2}" fill="url(#fundo)"/>
      ${estado === 'dormindo' ? '' : `<circle cx="${CX}" cy="${CY + 6}" r="${FURO}" fill="url(#brilho)"/>`}
      <g filter="url(#metal)"><g class="roda"><path d="${ENGRENAGEM}"/></g></g>
    </svg>
    <div class="chama">
      <div class="corpo">
      <svg class="forma" viewBox="0 0 120 120">
        <defs>
          ${volume('macio', 'var(--fogo-luz)', 'var(--fogo-sombra)', 0.75)}
          <linearGradient id="fogo" gradientUnits="userSpaceOnUse" x1="0" y1="24" x2="0" y2="84">
            <stop class="fogo1" offset="0"/><stop class="fogo2" offset="1"/>
          </linearGradient>
          <filter id="junta" x="-30%" y="-40%" width="160%" height="170%" color-interpolation-filters="sRGB">
            <feGaussianBlur stdDeviation="2"/>
            <feColorMatrix values="1 0 0 0 0  0 1 0 0 0  0 0 1 0 0  0 0 0 13 -5.2"/>
          </filter>
          <filter id="difuso" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="2.2"/></filter>
        </defs>
        <g ${lugar}>
          ${linguas(ritmo)}
        </g>
      </svg>
      <svg class="rosto" viewBox="0 0 120 120"><g ${lugar}><g${voando ? ' transform="rotate(22 60.5 66)"' : ''}>${ROSTO[estado]}</g></g></svg>
      </div>
    </div>
    ${estado === 'duvida' ? `<svg viewBox="0 0 120 120"><g class="marca"><path class="borda" d="${INTERROGACAO}"/><path d="${INTERROGACAO}"/></g></svg>` : ''}
  </div>`
}

// No servidor (SSR) não existe HTMLElement; a classe só é usada no navegador.
const Base = typeof HTMLElement === 'undefined' ? class {} : HTMLElement

export class IgnisEngrenagem extends Base {
  static observedAttributes = ['tipo', 'estado', 'cor', 'sem-sombra']

  connectedCallback() {
    if (!this.shadowRoot) {
      this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style><div style="display:contents"></div>`
      // Cada uma começa num ponto diferente: a lista não se mexe toda junta.
      this.atraso = `${(-Math.random() * 10).toFixed(2)}s`
    }
    this.atualiza()
    observar(this)
  }

  disconnectedCallback() {
    naTela?.unobserve(this)
    tamanhos?.unobserve(this)
  }

  aquieta() {
    this.shadowRoot.lastElementChild.classList.toggle('quieta', ficaParada(this.estado, this.clientWidth))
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

  atualiza() {
    const pedido = this.getAttribute('tipo')
    const tipo = Object.hasOwn(COR_DO_TIPO, pedido ?? '') ? pedido : 'calma'
    const estado = this.estado
    const sombra = !this.hasAttribute('sem-sombra')
    const palco = this.shadowRoot.lastElementChild

    palco.style.setProperty('--atraso', this.atraso)
    for (const [nome, valor] of Object.entries(paleta(this.getAttribute('cor'), tipo))) {
      palco.style.setProperty(`--${nome}`, valor)
    }
    // Trocar só a cor não redesenha, então a animação não dá salto.
    const chave = `${tipo}|${estado}|${sombra}`
    if (chave !== this.chave) {
      this.chave = chave
      palco.innerHTML = desenha(tipo, estado, sombra)
    }
    this.aquieta()
  }
}

if (typeof customElements !== 'undefined' && !customElements.get('ignis-engrenagem')) {
  customElements.define('ignis-engrenagem', IgnisEngrenagem)
}
