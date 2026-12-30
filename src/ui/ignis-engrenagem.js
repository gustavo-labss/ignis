/**
 * <ignis-engrenagem tipo="calma | curiosa | animada" estado="trabalhando | parado | dormindo | concluido | erro" cor="#7a22f0">
 * Mascotes 3D em canvas, sem dependências. O tamanho vem do CSS (width).
 * `parado` é acordado sem girar. Ícone pequeno que não está fazendo nada é desenhado uma vez e fica quieto.
 * `cor` é opcional e troca a cor padrão do tipo. `sem-sombra` serve para ícones pequenos.
 * Todas as instâncias dividem um único contexto WebGL.
 */

/** Para criar outro personagem, acrescente uma linha. rosto: 0 oval, 1 olhos grandes, 2 sorridente. */
export const TIPOS = {
  calma: { cor: '#7420f2', brilho: '#4a7dff', dentes: 8, rosto: 0 },
  curiosa: { cor: '#1f74ff', brilho: '#35d0ff', dentes: 6, rosto: 1 },
  animada: { cor: '#ff5433', brilho: '#ffa63d', dentes: 7, rosto: 2 },
}
const rgb = h => { const n = parseInt(h.slice(1).replace(/^(.)(.)(.)$/, '$1$1$2$2$3$3'), 16); return [n >> 16 & 255, n >> 8 & 255, n & 255].map(v => v / 255) }

const FRAG = `precision highp float;
uniform vec2 res; uniform float ang, awake, open, breath, aa, big, teeth, kind, mood, dark; uniform vec2 look, tilt; uniform vec3 col, glow;
mat2 rot(float a){float c=cos(a),s=sin(a);return mat2(c,-s,s,c);}
// contorno: um disco com dentes largos de cantos redondos
float gear(vec2 p){
  float r=length(p),k=3.14159265/teeth,a=mod(atan(p.y,p.x)+k,2.*k)-k;
  vec2 q=abs(r*vec2(cos(a),sin(a))-vec2(.72,0.))-vec2(.27,1.42/teeth)+.10;
  float t=length(max(q,0.))+min(max(q.x,q.y),0.)-.10,d=r-.77,h=max(.16-abs(d-t),0.)/.16;
  return min(d,t)-h*h*.04;
}
float map(vec3 p){
  vec3 q=p;q.xy*=rot(ang);
  float R=.15,l=length(p.xy);
  vec2 d=vec2(gear(q.xy)+R,abs(q.z)-.10-.09*(1.-min(l*l,1.)));
  return min(max(d.x,d.y),0.)+length(max(d,0.))-R;
}
vec3 nor(vec3 p){vec2 e=vec2(.004,-.004);return normalize(e.xyy*map(p+e.xyy)+e.yyx*map(p+e.yyx)+e.yxy*map(p+e.yxy)+e.xxx*map(p+e.xxx));}
float box(vec3 d,vec3 c,float a,float b){return smoothstep(a,b,dot(d,normalize(c)));}
float ell(vec2 p,vec2 r){float k=length(p/r);return k*(k-1.)/max(length(p/(r*r)),1e-4);}
vec4 shade(vec2 uv,float px){
  vec3 ro=vec3(0,0,5.),rd=normalize(vec3(uv,-5.));
  ro.yz*=rot(tilt.y);rd.yz*=rot(tilt.y);ro.xz*=rot(tilt.x);rd.xz*=rot(tilt.x);
  float t=4.3;bool hit=false;
  for(int i=0;i<64;i++){float h=map(ro+rd*t);if(h<.0015){hit=true;break;}t+=h*.8;if(t>5.8)break;}
  if(!hit)return vec4(0.);
  vec3 p=ro+rd*t,n=nor(p),r=reflect(rd,n);
  float fr=pow(1.-max(dot(n,-rd),0.),3.),dif=max(dot(n,normalize(vec3(-.4,.8,.7))),0.);
  vec3 c=col*(.56+.42*dif+.14*p.y);
  c=mix(c,glow,.22*smoothstep(.2,1.3,-p.x+p.y));
  c=mix(c,glow,box(r,vec3(-1.,.25,.5),.35,1.)*.55+fr*.25);
  c*=1.-.28*box(r,vec3(.5,-1.,.2),.2,1.);
  c+=vec3(1.)*(box(r,vec3(-.45,.85,.8),.90,.99)*.55+box(r,vec3(.75,.7,.4),.94,1.)*.22);
  c*=mix(.74,1.,awake);
  if(n.z>0.){
    vec2 m=(p.xy-look*.05)/big,f=vec2(abs(m.x),m.y);
    float s=1.-open,eye,pup=1.,mouth;
    // olho fechado: arco para baixo, igual nos três
    vec2 z=f-vec2(.21,.0);z.y-=.06*(z.x*z.x/.01-.6);
    float shut=ell(z,vec2(.105,.028));
    if(kind<.5){                                    // calma
      vec2 e=f-vec2(.2,.06);eye=ell(e,vec2(.08,max(.155*open,.02)));
      vec2 q=m+vec2(0.,.2);q.y-=5.*q.x*q.x-.012;mouth=ell(q,vec2(.08,.02));
    }else if(kind<1.5){                             // curiosa
      vec2 e=f-vec2(.23,.07);eye=ell(e,vec2(.175,max(.185*open,.02)));
      vec2 q=vec2(m.x-sign(m.x)*.23,m.y-.07)-look*vec2(.055,.05);pup=max(ell(q,vec2(.085,.095)),eye);
      mouth=ell(m+vec2(0.,.24),vec2(.042,.045));
    }else{                                          // animada
      vec2 e=f-vec2(.23,.10);e.y+=.075*(e.x*e.x/.011-.5);eye=ell(e,vec2(.115,.03));
      vec2 q=m+vec2(0.,.11);mouth=max(ell(q,vec2(.16,.20)),q.y);
    }
    eye=mix(shut,eye,smoothstep(.0,.35,open));
    mouth=mix(ell(m+vec2(0.,.2),vec2(.04,.032+.014*breath)),mouth,awake);
    if(big>1.2&&kind<1.5)mouth=1.;
    if(mood>1.5){                                   // erro: olhos em X e boca triste
      vec2 e=abs(f-vec2(.22,.07));eye=max(abs(e.x-e.y)*.707-.036,max(e.x,e.y)-.115);pup=1.;
      vec2 q=m+vec2(0.,.23);q.y+=4.*q.x*q.x-.03;mouth=max(ell(q,vec2(.13,.034)),abs(m.x)-.12);
    }else if(mood>.5){                              // concluido: olhos de alegria e boca aberta
      vec2 e=f-vec2(.22,.07);e.y+=.09*(e.x*e.x/.012-.5);eye=ell(e,vec2(.13,.042));pup=1.;
      vec2 q=m+vec2(0.,.11);mouth=max(ell(q,vec2(.15,.17)),q.y);
    }
    // corpo claro: a cara escurece, senão some (e a pupila clareia dentro do olho escuro)
    vec3 white=vec3(1.)*(.9+.12*dif),ink=col*.16;
    c=mix(c,mix(white,ink,dark),smoothstep(px,-px,min(eye,mouth)));
    c=mix(c,mix(ink,white,dark),smoothstep(px,-px,pup)*smoothstep(.2,.5,open));
  }
  return vec4(clamp(c,0.,1.),1.);
}
void main(){
  float px=2.2/res.x;vec2 f=gl_FragCoord.xy;vec4 s=vec4(0.);float n=0.;
  for(int y=0;y<3;y++)for(int x=0;x<3;x++){
    if(float(x)>=aa||float(y)>=aa)continue;
    s+=shade(((f+(vec2(float(x),float(y))+.5)/aa-.5)/res-.5)*2.2,px);n+=1.;
  }
  gl_FragColor=s/n;
}`
let G // contexto único
function gl() {
  if (G !== undefined) return G
  const cv = document.createElement('canvas'), g = cv.getContext('webgl', { alpha: true, premultipliedAlpha: true, preserveDrawingBuffer: true })
  if (!g) return (G = null)
  const p = g.createProgram()
  for (const [t, s] of [[g.VERTEX_SHADER, 'attribute vec2 p;void main(){gl_Position=vec4(p,0.,1.);}'], [g.FRAGMENT_SHADER, FRAG]]) {
    const sh = g.createShader(t); g.shaderSource(sh, s); g.compileShader(sh)
    if (!g.getShaderParameter(sh, g.COMPILE_STATUS)) { console.error(g.getShaderInfoLog(sh)); return (G = null) }
    g.attachShader(p, sh)
  }
  g.linkProgram(p); g.useProgram(p)
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer()); g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW)
  g.enableVertexAttribArray(0); g.bindAttribLocation(p, 0, 'p'); g.vertexAttribPointer(g.getAttribLocation(p, 'p'), 2, g.FLOAT, false, 0, 0)
  const u = Object.fromEntries(['res', 'ang', 'awake', 'open', 'breath', 'aa', 'big', 'teeth', 'kind', 'mood', 'dark', 'col', 'glow', 'look', 'tilt'].map(n => [n, g.getUniformLocation(p, n)]))
  cv.addEventListener('webglcontextlost', () => { G = undefined })
  return (G = { cv, g, u })
}
/** Sem WebGL: a mesma figura, plana. */
function flat(x, S, o, d) {
  const k = S / 2.2
  x.save(); x.translate(S / 2, S / 2); x.scale(k, k)
  const g = x.createLinearGradient(-.8, -.9, .5, .7); g.addColorStop(0, d.brilho); g.addColorStop(.5, d.cor); x.fillStyle = g
  x.save(); x.rotate(o.ang); x.beginPath()
  for (let i = 0; i <= 240; i++) { const a = i / 240 * Math.PI * 2, c = Math.cos(a * d.dentes), R = .88 + .12 * c / Math.sqrt(.15 + c * c); x.lineTo(Math.cos(a) * R, Math.sin(a) * R) }
  x.fill(); x.restore()
  x.scale(o.big, o.big) // nos ícones pequenos a cara cresce, como no 3D
  const tinta = d.claro ? d.escuro : '#fff', pupila = d.claro ? '#fff' : '#0a1a3a'
  x.fillStyle = x.strokeStyle = tinta; x.lineWidth = .05; x.lineCap = 'round'
  if (o.mood) { // concluido e erro, iguais nos três
    x.lineWidth = .08; x.beginPath()
    for (const s of [-1, 1]) {
      if (o.mood === 2) for (const t of [-1, 1]) { x.moveTo(s * .22 - .08, -.07 - t * .08); x.lineTo(s * .22 + .08, -.07 + t * .08) }
      else { x.moveTo(s * .22 - .1, -.03); x.quadraticCurveTo(s * .22, -.19, s * .22 + .1, -.03) }
    }
    x.stroke(); x.beginPath()
    if (o.mood === 2) { x.arc(0, .32, .12, Math.PI + .5, -.5); x.stroke() } else { x.arc(0, .11, .16, 0, Math.PI); x.fill() }
    x.restore(); return
  }
  for (const s of [-1, 1]) {
    x.beginPath()
    if (o.open < .3) { x.arc(s * .21, -.06, .1, .5, Math.PI - .5); x.stroke() }
    else if (d.rosto === 2) { x.arc(s * .23, -.03, .11, Math.PI + .4, -.4); x.stroke() }
    else { x.ellipse(s * .21, -.07, d.rosto ? .175 : .08, (d.rosto ? .185 : .155) * o.open, 0, 0, 7); x.fill(); if (d.rosto) { x.beginPath(); x.fillStyle = pupila; x.arc(s * .21, -.07, .085, 0, 7); x.fill(); x.fillStyle = tinta } }
  }
  x.beginPath(); if (o.awake > .5) { if (d.rosto === 2) { x.arc(0, .11, .17, 0, Math.PI); x.fill() } else { x.arc(0, .13, .09, .7, Math.PI - .7); x.stroke() } } else { x.arc(0, .2, .035, 0, 7); x.fill() }
  x.restore()
}
const calm = matchMedia('(prefers-reduced-motion:reduce)'), all = new Set()
let raf, last = 0
// Só quem mudou ou está se mexendo é redesenhado; sem ninguém se mexendo, o laço para.
function loop(t) {
  raf = 0
  const dt = Math.min(.05, (t - last) / 1000 || .016); last = t
  let live = false
  for (const e of all) if (e._vis && (e._sujo || e._vivo())) { e._step(dt); if (e._vivo()) live = true }
  if (live) raf = requestAnimationFrame(loop)
}
const kick = () => { raf ||= requestAnimationFrame(loop) }
const sujar = e => { e._sujo = true; kick() }
const todos = () => all.forEach(sujar)
calm.addEventListener('change', todos); document.addEventListener('visibilitychange', todos); addEventListener('resize', todos)
const seen = new IntersectionObserver(es => es.forEach(e => { e.target._vis = e.isIntersecting; sujar(e.target) }))
const sized = new ResizeObserver(es => es.forEach(e => sujar(e.target)))

const ESTADOS = { trabalhando: 'trabalhando', parado: 'parada', dormindo: 'dormindo', concluido: 'terminou', erro: 'com erro' }
const TREME = .5 // segundos que ela balança ao dar erro

export class IgnisEngrenagem extends HTMLElement {
  static observedAttributes = ['estado', 'tipo', 'cor', 'nitidez']
  constructor() {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = '<style>:host{display:inline-block;flex:none;width:64px;aspect-ratio:1;vertical-align:middle}canvas{width:100%;height:100%;display:block}</style><canvas></canvas>'
    this.cv = this.shadowRoot.querySelector('canvas'); this.x = this.cv.getContext('2d')
    Object.assign(this, { t: Math.random() * 9, ang: 0, spin: 0, awake: 0, hop: 0, vh: 0, treme: 0, blink: 2, lx: 0, ly: 0, gx: 0, gy: 0, nx: 0, _sujo: true })
  }
  get estado() { const e = this.getAttribute('estado'); return Object.hasOwn(ESTADOS, e) ? e : 'trabalhando' }
  set estado(v) { this.setAttribute('estado', v) }
  get tipo() { return TIPOS[this.getAttribute('tipo')] ? this.getAttribute('tipo') : 'calma' }
  set tipo(v) { this.setAttribute('tipo', v) }
  get cor() { return this.getAttribute('cor') || TIPOS[this.tipo].cor }
  set cor(v) { v ? this.setAttribute('cor', v) : this.removeAttribute('cor') }
  _look() {
    const d = TIPOS[this.tipo], c = this.getAttribute('cor'), own = /^#([\da-f]{3}|[\da-f]{6})$/i.test(c || '')
    const v = rgb(own ? c : d.cor), w = own ? v.map(z => z + (1 - z) * .4) : rgb(d.brilho), css = a => `rgb(${a.map(z => Math.round(z * 255))})`
    // claro demais para a cara branca aparecer (luminância relativa)
    const [r, g, b] = v.map(z => z <= .04045 ? z / 12.92 : ((z + .055) / 1.055) ** 2.4), claro = .2126 * r + .7152 * g + .0722 * b > .6
    this.d = { ...d, cor: css(v), brilho: css(w), v, w, claro, escuro: css(v.map(z => z * .16)), z: css(v.map(z => z + (1 - z) * .55)) }
  }
  // quem entra na tela já nasce no estado dele, sem a transição
  connectedCallback() { this.setAttribute('role', 'img'); this._look(); this._label(); this.spin = this._gira(); this.awake = this._acorda(); all.add(this); seen.observe(this); sized.observe(this) }
  disconnectedCallback() { all.delete(this); seen.unobserve(this); sized.unobserve(this) }
  attributeChangedCallback(n, a, b) {
    if (a === b) return
    this._look(); this._label()
    if (n === 'estado' && this.isConnected) {
      if (b === 'concluido' || (a === 'dormindo' && b !== 'dormindo' && b !== 'erro')) { this.vh = 3.4; this.blink = 1.4 }
      this.treme = b === 'erro' ? TREME : 0
    }
    sujar(this)
  }
  _label() { this.setAttribute('aria-label', `Engrenagem ${this.tipo} ${ESTADOS[this.estado]}`) }
  _gira() { return this.estado === 'trabalhando' ? 1 : 0 }
  _acorda() { return this.estado === 'dormindo' ? 0 : 1 }
  /** Precisa do próximo quadro? Os grandes piscam e respiram; os pequenos só enquanto mudam ou trabalham. */
  _vivo() {
    if (calm.matches) return false
    return this.clientWidth >= 60 || this.estado === 'trabalhando' || this.treme > 0 || Math.abs(this.hop) > .002 || Math.abs(this.vh) > .02 ||
      Math.abs(this.spin - this._gira()) > .01 || Math.abs(this.awake - this._acorda()) > .01
  }
  _step(dt) {
    const work = this._gira(), up = this._acorda(), still = calm.matches
    if (still) { this.awake = up; this.spin = work; this.t = 3; this.hop = this.vh = this.treme = this.lx = this.ly = 0 }
    else {
      const to = (v, g, s) => v + (g - v) * (1 - Math.exp(-dt * s))
      this.t += dt
      this.spin = to(this.spin, work, work ? 3 : 1.6)       // demora a parar, arranca rápido
      this.awake = to(this.awake, up, up ? 9 : 2.6)
      this.treme = Math.max(0, this.treme - dt)
      this.ang -= dt * 1.5 * this.spin
      this.vh += (-90 * this.hop - 9 * this.vh) * dt; this.hop += this.vh * dt
      this.blink -= dt; if (this.blink < -.16) this.blink = 1.6 + Math.random() * 3
      this.nx -= dt; if (this.nx < 0) { this.nx = .5 + Math.random() * 1.2; this.gx = Math.random() * 2 - 1; this.gy = Math.random() * .9 - .6 }
      this.lx = to(this.lx, this.gx * work, 12); this.ly = to(this.ly, this.gy * work, 12)
    }
    // vai parar aqui: assenta tudo, para o desenho parado não ficar no meio de uma piscada
    const parou = !this._vivo()
    if (parou) { this.awake = up; this.spin = work; this.hop = this.vh = this.lx = this.ly = 0 }
    this._draw(parou)
  }
  _draw(still) {
    // `nitidez` desenha com mais pontos quem é ampliado por fora (o zoom dos Quadros)
    const css = this.clientWidth, dpr = Math.min(devicePixelRatio || 1, 2) * (Number(this.getAttribute('nitidez')) || 1), S = Math.min(1024, Math.round(css * dpr)); if (!S) return
    this._sujo = false
    if (this.cv.width !== S) this.cv.width = this.cv.height = S
    const x = this.x, a = this.awake, s = 1 - a, t = this.t, br = still ? 0 : Math.sin(t * 1.7), bl = this.blink < 0 && !still ? Math.abs(this.blink + .08) / .08 : 1
    const mood = this.estado === 'concluido' ? 1 : this.estado === 'erro' ? 2 : 0
    const o = { ang: this.ang, awake: a, mood, big: css < 30 ? 1.5 : css < 60 ? 1.3 : 1, open: Math.max(0, Math.min(1, (a - .12) / .8)) * bl }
    x.clearRect(0, 0, S, S)
    const lift = this.hop * .5 + (still ? 0 : a * Math.sin(t * 3.1) * .008) - s * .02
    const shake = this.treme / TREME, side = Math.sin((1 - shake) * Math.PI * 6) * shake * .07
    if (!this.hasAttribute('sem-sombra')) {
      x.save(); x.translate(S * .5, S * .935); x.scale(1, .13)
      const g = x.createRadialGradient(0, 0, 0, 0, 0, S * .34); g.addColorStop(0, `rgba(20,6,60,${.42 - Math.max(0, lift) * 1.2})`); g.addColorStop(1, 'rgba(20,6,60,0)')
      x.fillStyle = g; x.fillRect(-S / 2, -S * 3, S, S * 6); x.restore()
    }
    const k = gl(), sx = 1 + s * br * .012 - this.hop * .35, sy = 1 + s * br * .028 + this.hop * .35
    x.save(); x.translate(S * (.5 + side), S * (.93 - lift)); x.scale(sx, sy); x.translate(0, -S * .43); x.rotate(-s * .16); x.scale(.95, .95); x.translate(-S / 2, -S / 2)
    if (k) {
      const { g, u, cv } = k
      if (cv.width < S || cv.height < S) cv.width = cv.height = Math.max(S, cv.width)
      const H = cv.height
      g.viewport(0, 0, S, S); g.enable(g.SCISSOR_TEST); g.scissor(0, 0, S, S); g.clearColor(0, 0, 0, 0); g.clear(g.COLOR_BUFFER_BIT)
      g.uniform2f(u.res, S, S); g.uniform1f(u.ang, o.ang); g.uniform1f(u.awake, a); g.uniform1f(u.open, o.open); g.uniform1f(u.breath, br)
      g.uniform1f(u.aa, S < 130 ? 3 : 2); g.uniform1f(u.big, o.big); g.uniform1f(u.mood, mood); g.uniform1f(u.dark, this.d.claro ? 1 : 0); g.uniform2f(u.look, this.lx, this.ly)
      g.uniform1f(u.teeth, this.d.dentes); g.uniform1f(u.kind, this.d.rosto); g.uniform3fv(u.col, this.d.v); g.uniform3fv(u.glow, this.d.w)
      g.uniform2f(u.tilt, .12 + a * this.lx * .08, -.08 - s * .1 + a * this.ly * .05)
      g.drawArrays(g.TRIANGLES, 0, 3)
      x.drawImage(cv, 1, H - S + 1, S - 2, S - 2, 1, 1, S - 2, S - 2)
    } else flat(x, S, o, this.d)
    x.restore()
    // selo de pronto, no canto: o que se lê mesmo num ícone de 20 px
    if (mood === 1) {
      const R = S * (css < 60 ? .23 : .15) // nos grandes a cara já diz; o selo encolhe
      x.save(); x.translate(S * .99 - R, S * .99 - R); x.fillStyle = this.d.claro ? this.d.escuro : '#fff'; x.beginPath(); x.arc(0, 0, R, 0, 7); x.fill()
      x.strokeStyle = this.d.cor; x.lineWidth = R * .35; x.lineCap = x.lineJoin = 'round'
      x.beginPath(); x.moveTo(-R * .48, 0); x.lineTo(-R * .13, R * .35); x.lineTo(R * .52, -R * .35); x.stroke(); x.restore()
    }
    // zzz
    if (s > .5) for (let i = 0; i < 3; i++) {
      const p = still ? .3 + i * .22 : (t * .28 + i / 3) % 1, al = Math.sin(p * Math.PI) * (s - .5) * 2, z = S * (.04 + p * .055)
      const X = S * (.74 + p * .19 + Math.sin(p * 7) * .012), Y = S * (.25 - p * .19)
      x.save(); x.translate(X, Y); x.rotate(.12 + p * .15); x.globalAlpha = al; x.strokeStyle = this.d.z; x.lineWidth = z * .24; x.lineCap = x.lineJoin = 'round'
      x.beginPath(); x.moveTo(-z / 2, -z / 2); x.lineTo(z / 2, -z / 2); x.lineTo(-z / 2, z / 2); x.lineTo(z / 2, z / 2); x.stroke(); x.restore()
    }
  }
}
if (!customElements.get('ignis-engrenagem')) customElements.define('ignis-engrenagem', IgnisEngrenagem)
