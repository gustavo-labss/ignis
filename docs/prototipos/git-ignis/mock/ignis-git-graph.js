/**
 * <ignis-git-graph> — grafo de commits da IGNIS.
 * Web component sem dependências: linhas em <canvas>, texto em DOM, só o trecho visível é desenhado.
 *
 *   import { parseGitLog, GIT_LOG_ARGS } from './ignis-git-graph.js'
 *   const el = document.querySelector('ignis-git-graph')
 *   el.data = { commits: parseGitLog(stdoutDoGit), main: 'main', wip: 3, prs: { 'feat/x': { number: 42, url } } }
 *   el.addEventListener('graph-action', e => e.detail) // { action, sha, ref, pr }
 *   el.addEventListener('graph-select', e => e.detail) // { sha, commit }
 */

// git <GIT_LOG_ARGS>: passe como array para spawn/execFile, sem shell.
export const GIT_LOG_ARGS = ['log', '--branches', '--remotes', '--tags', 'HEAD', '--date-order', '--decorate=full',
  '--pretty=format:%H%x1f%P%x1f%an%x1f%aI%x1f%D%x1f%s%x1e']

/** Saída do git log -> [{ sha, parents, author, date, refs:[{name,type,local,remote,head}], message }] */
export function parseGitLog(text) {
  return text.split('\x1e').map(r => r.replace(/^\r?\n/, '')).filter(Boolean).map(rec => {
    const [sha, parents, author, date, deco, message] = rec.split('\x1f')
    const refs = new Map()
    for (let d of deco ? deco.split(', ') : []) {
      const head = d.startsWith('HEAD -> ')
      if (head) d = d.slice(8)
      if (d.startsWith('tag: ')) { const n = d.slice(5).replace('refs/tags/', ''); refs.set('t:' + n, { name: n, type: 'tag' }); continue }
      if (d === 'HEAD') { refs.set('HEAD', { name: 'HEAD', type: 'branch', local: true, head: true }); continue }
      const remote = d.startsWith('refs/remotes/')
      if (!remote && !d.startsWith('refs/heads/')) continue
      const name = remote ? d.slice(13).replace(/^[^/]+\//, '') : d.slice(11)
      if (remote && name === 'HEAD') continue
      const ref = refs.get(name) || { name, type: 'branch' }
      ref[remote ? 'remote' : 'local'] = true
      if (head) ref.head = true
      refs.set(name, ref)
    }
    return { sha, parents: parents ? parents.split(' ') : [], author, date, message, refs: [...refs.values()] }
  })
}

/** Distribui os commits em trilhas. A main fica sempre na trilha 0. */
export function layoutGraph(commits, mainTip, colors = 8) {
  const bySha = new Map(commits.map((c, i) => [c.sha, i]))
  const chain = new Set()
  for (let s = mainTip; s && bySha.has(s) && !chain.has(s);) { chain.add(s); s = commits[bySha.get(s)].parents[0] }
  const lanes = [], edges = [], nodes = []
  let nextId = 0, turn = 0, max = 0
  const open = (sha, col) => {
    let color = 0
    if (nextId) {
      const used = new Set(lanes.filter(Boolean).map(l => l.color))
      for (let k = 0; k < colors - 1; k++) { color = 1 + (turn++ % (colors - 1)); if (!used.has(color)) break }
    }
    max = Math.max(max, col)
    return (lanes[col] = { sha, color, id: nextId++, edges: [] })
  }
  const free = from => { let c = from; while (lanes[c]) c++; return c }
  if (chain.size) open(mainTip, 0)
  else nextId = 1

  commits.forEach((c, row) => {
    const waiting = []
    lanes.forEach((l, i) => { if (l && l.sha === c.sha) waiting.push(i) })
    const col = waiting.length ? waiting[0] : free(chain.size ? 1 : 0)
    const lane = waiting.length ? lanes[col] : open(c.sha, col)
    for (const i of waiting) for (const e of lanes[i].edges) { e.toRow = row; e.toCol = col }
    nodes.push({ row, col, color: lane.color, lane: lane.id })
    const link = (l, laneCol) => {
      const e = { fromRow: row, fromCol: col, col: laneCol, toRow: commits.length, toCol: laneCol, color: l.color, lane: l.id, wip: c.wip }
      edges.push(e); l.edges.push(e)
    }
    // Os demais pais entram antes de liberar as trilhas desta linha, para as curvas não se sobreporem.
    c.parents.slice(1).forEach(p => {
      let i = lanes.findIndex((l, k) => l && l.sha === p && k !== col)
      if (i < 0) { i = free(col + 1); open(p, i) }
      link(lanes[i], i)
    })
    waiting.slice(1).forEach(i => { lanes[i] = null })
    if (c.parents.length) { lane.sha = c.parents[0]; lane.edges = []; link(lane, col) } else lanes[col] = null
  })
  return { nodes, edges, cols: max + 1, bySha, chain }
}

const esc = s => String(s ?? '').replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`)
const ic = d => `<svg viewBox="0 0 16 16" aria-hidden="true"><path d="${d}"/></svg>`
const ICON = {
  check: ic('M3 8.5 6.5 12 13 4.5'),
  local: ic('M3.5 3.5h9v6.5h-9zM1.5 12.5h13'),
  remote: ic('M4.7 12.5a3 3 0 0 1-.3-6 3.8 3.8 0 0 1 7.3.9 2.6 2.6 0 0 1-.2 5.1z'),
  tag: ic('M2.5 2.5h5l6 6-5 5-6-6zM5.4 5.4v.01'),
  close: ic('M4 4l8 8M12 4l-8 8'),
}
const ago = d => {
  const m = Math.max(0, (Date.now() - new Date(d)) / 6e4)
  return m < 1 ? 'agora' : m < 60 ? `há ${m | 0} min` : m < 1440 ? `há ${m / 60 | 0} h` : m < 43200 ? `há ${m / 1440 | 0} d` : new Date(d).toLocaleDateString('pt-BR')
}
const initials = n => { const p = n.trim().split(/\s+/); return ((p[0]?.[0] || '?') + (p.length > 1 ? p.at(-1)[0] : '')).toUpperCase() }
const HEAD = 32, ZOOM = [24, 28, 32, 38, 44]

const CSS = `
:host{--bg:var(--ignis-bg,#0d1117);--panel:var(--ignis-panel,#131924);--ink:var(--ignis-ink,#e4eaf3);--dim:var(--ignis-dim,#93a0b4);
--line:var(--ignis-line,#222b3a);--accent:var(--ignis-accent,#4d9bff);
--l0:var(--ignis-lane-0,#4d9bff);--l1:var(--ignis-lane-1,#2fc4b2);--l2:var(--ignis-lane-2,#e0a83e);--l3:var(--ignis-lane-3,#a98bf5);
--l4:var(--ignis-lane-4,#ee7d62);--l5:var(--ignis-lane-5,#a3bf52);--l6:var(--ignis-lane-6,#e079b0);--l7:var(--ignis-lane-7,#8fa9c9);
display:flex;flex-direction:column;position:relative;height:100%;min-height:260px;overflow:hidden;background:var(--bg);color:var(--ink);
font:13px/1.4 var(--ignis-font,Inter,system-ui,sans-serif);container-type:inline-size}
:host([hidden]){display:none}
/* bare: só o grafo. Barra e painel ficam por conta da tela que o usa. */
:host([bare]) .bar,:host([bare]) aside{display:none}
*{box-sizing:border-box;min-width:0}
button,input,select{font:inherit;color:inherit}
button{cursor:pointer}
:focus-visible{outline:2px solid var(--accent);outline-offset:1px}
svg{width:14px;height:14px;flex:none;fill:none;stroke:currentColor;stroke-width:1.5;stroke-linecap:round;stroke-linejoin:round}
.bar{display:flex;gap:8px;padding:8px 12px;border-bottom:1px solid var(--line);align-items:center}
.bar button,.bar input,.bar select,.act{height:30px;border:1px solid var(--line);border-radius:6px;background:var(--panel);padding:0 10px}
.bar button:hover,.act:hover{border-color:var(--dim)}
.find{flex:1;max-width:420px;position:relative}
.find input{width:100%;padding-right:74px}
.find output{position:absolute;right:10px;top:6px;color:var(--dim);font-variant-numeric:tabular-nums}
.bar select{max-width:210px}
.zoom{display:flex;margin-left:auto}
.zoom button{width:32px;padding:0}.zoom button:first-child{border-radius:6px 0 0 6px}.zoom button:last-child{border-radius:0 6px 6px 0;margin-left:-1px}
.main{flex:1;display:flex;min-height:0}
.scroll{flex:1;overflow:auto;overflow-x:hidden;position:relative;outline-offset:-2px;scrollbar-color:var(--line) transparent}
.head,.row{display:grid;grid-template-columns:var(--wr) var(--wg) minmax(0,1fr) 104px 84px 76px;align-items:center}
.head{position:sticky;top:0;height:${HEAD}px;z-index:4;background:var(--bg);border-bottom:1px solid var(--line);color:var(--dim);font-size:12px}
.head span{padding:0 12px;position:relative;line-height:${HEAD}px}
.head .c-author,.head .c-date,.head .c-sha{padding:0}
.grip{position:absolute;right:-4px;top:0;width:9px;height:100%;cursor:col-resize;touch-action:none}
.grip::after{content:"";position:absolute;left:4px;top:7px;bottom:7px;width:1px;background:var(--line)}
.grip:hover::after{background:var(--accent)}
canvas{position:sticky;top:${HEAD}px;display:block;z-index:1;pointer-events:none}
.rows{position:absolute;left:0;right:0;top:${HEAD}px}
.row{position:absolute;left:0;right:0;height:var(--rh);cursor:default}
.row:hover{background:color-mix(in srgb,var(--ink) 5%,transparent)}
.row.sel{background:color-mix(in srgb,var(--accent) 20%,transparent)}
.row>*{transition:opacity .12s}
.row.off>*{opacity:.28}
.refs{display:flex;gap:4px;padding-left:10px;position:relative;z-index:2;align-items:center}
.ref{display:flex;align-items:center;gap:5px;height:calc(var(--rh) - 8px);max-height:24px;padding:0 7px;border-radius:5px;
border:1px solid color-mix(in srgb,var(--c) 55%,var(--bg));background:color-mix(in srgb,var(--c) 22%,var(--bg));font-size:12px;flex:0 1 auto}
.ref b{font-weight:500;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.ref.head{background:var(--c);border-color:var(--c);color:var(--sobre-lane,var(--ignis-bg))}
.ref.tag{background:var(--bg);color:var(--dim);border-color:var(--line)}
.more{color:var(--dim);background:var(--bg);font-size:12px;flex:none;height:24px;min-width:24px;padding:0 4px;border:1px solid var(--line);border-radius:5px}
.more:hover,.more[aria-expanded=true]{color:var(--ink);border-color:var(--dim)}
.menu .tit{padding:4px 9px;font-size:12px;color:var(--dim)}.menu button i{display:inline-block;width:8px;height:8px;border-radius:50%;background:var(--c);margin-right:8px}
.msg{padding-left:12px;padding-right:12px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.merge .msg,.wip .msg,.meta{color:var(--dim)}.wip .msg{font-style:italic}
.meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:12px;padding-right:10px}
.sha{font-family:var(--ignis-mono,ui-monospace,Menlo,Consolas,monospace)}
.none{position:absolute;inset:80px 20px auto;text-align:center;color:var(--dim)}
aside{width:290px;flex:none;border-left:1px solid var(--line);background:var(--panel);padding:14px 16px;overflow:auto;position:relative;z-index:5}
aside[hidden]{display:none}
aside h3{font-size:15px;line-height:1.35;font-weight:600;margin:0 28px 10px 0;overflow-wrap:anywhere}
aside p{margin:0 0 12px;color:var(--dim)}
.x{position:absolute;right:10px;top:10px;width:28px;height:28px;border:0;background:none;display:grid;place-items:center;border-radius:6px;color:var(--dim)}
.x:hover{background:var(--line);color:var(--ink)}
.br{border-top:1px solid var(--line);padding:12px 0}
.br strong{display:flex;gap:6px;align-items:center;font-weight:600;overflow-wrap:anywhere}
.br strong i{width:9px;height:9px;border-radius:50%;background:var(--c);flex:none}
.br small{display:block;font-size:12px;color:var(--dim);margin:3px 0 9px 15px}
.br small.ok{color:var(--l1)}
.acts{display:flex;flex-wrap:wrap;gap:6px}
.act{background:var(--bg)}
.link{border:0;background:none;padding:0;color:var(--accent)}.link:hover{text-decoration:underline}
.menu{position:absolute;z-index:9;min-width:210px;max-width:280px;padding:5px;border-radius:8px;border:1px solid var(--line);background:var(--panel);box-shadow:var(--sombra,0 8px 24px #0005)}
.menu button{display:block;width:100%;text-align:left;border:0;background:none;border-radius:5px;padding:6px 9px;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.menu button:hover,.menu button:focus{background:color-mix(in srgb,var(--accent) 26%,transparent);outline:0}
.menu hr{border:0;border-top:1px solid var(--line);margin:5px 0}
@container (max-width:900px){.head,.row{grid-template-columns:var(--wr) var(--wg) minmax(0,1fr) 84px}.c-author,.c-sha{display:none}aside{position:absolute;right:0;top:0;bottom:0;box-shadow:-12px 0 32px #0008}.main{position:relative}}
@container (max-width:420px){.ref svg{display:none}}
@container (max-width:560px){.head,.row{grid-template-columns:var(--wr) var(--wg) minmax(0,1fr)}.c-date,.zoom,.bar select{display:none}.msg{padding-right:8px}aside{left:0;top:auto;width:auto;max-height:65%;border-left:0;border-top:1px solid var(--line)}.bar button{height:40px}.bar input{height:40px;font-size:16px}.find output{top:11px}}
@media(prefers-reduced-motion:reduce){*{transition:none!important}}`

const Base = globalThis.HTMLElement || class {}
export class IgnisGitGraph extends Base {
  constructor() {
    super()
    this.attachShadow({ mode: 'open' }).innerHTML = `<style>${CSS}</style>
<div class="bar"><button data-go="main">main</button>
<div class="find"><input type="search" id="q" placeholder="Buscar commit, branch, autor ou PR" aria-label="Buscar no histórico"><output></output></div>
<select id="f" aria-label="Filtrar branches"></select>
<div class="zoom"><button data-z="-1" aria-label="Linhas mais compactas">−</button><button data-z="1" aria-label="Linhas mais altas">+</button></div></div>
<div class="main"><div class="scroll" tabindex="0" role="listbox" aria-label="Histórico de commits">
<div class="head" aria-hidden="true"><span>Branch / tag<i class="grip" data-grip="wr"></i></span><span>Grafo<i class="grip" data-grip="wg"></i></span><span>Commit</span><span class="c-author">Autor</span><span class="c-date">Data</span><span class="c-sha">SHA</span></div>
<canvas></canvas><div class="rows" role="presentation"></div></div><aside hidden aria-label="Detalhes do commit"></aside></div>`
    const $ = s => this.shadowRoot.querySelector(s)
    Object.assign(this, { $, scroller: $('.scroll'), canvas: $('canvas'), rowsEl: $('.rows'), aside: $('aside'), zoom: 2, commits: [], all: [], q: '', hits: null, sel: null, hl: null, w: {} })
    this._bind()
  }
  connectedCallback() { this._ro = new ResizeObserver(() => this._resize()); this._ro.observe(this.scroller) }
  disconnectedCallback() { this._ro.disconnect() }

  set data({ commits = [], main = 'main', wip = 0, prs = {} }) {
    this.src = { main, wip, prs }
    this.all = commits
    this.index = new Map(commits.map(c => [c.sha, c]))
    this.branches = commits.flatMap(c => (c.refs || []).filter(r => r.type !== 'tag').map(r => ({ ...r, sha: c.sha })))
    this.mainTip = this.branches.find(b => b.name === main)?.sha
    this.mainSet = this._reach(this.mainTip)
    const f = this.$('#f'), keep = f.value
    f.innerHTML = `<option value="">Todas as branches</option><option value="first">Só a ${esc(main)}, sem desvios</option><optgroup label="Uma branch e a ${esc(main)}">` +
      this.branches.filter(b => b.name !== main).map(b => `<option value="b:${esc(b.name)}">${esc(b.name)}</option>`).join('') + '</optgroup>'
    f.value = keep; if (f.selectedIndex < 0) f.value = ''
    this.$('[data-go]').textContent = main
    this._build()
  }

  _reach(tip) {
    const seen = new Set(), st = tip ? [tip] : []
    while (st.length) { const s = st.pop(); if (seen.has(s) || !this.index.has(s)) continue; seen.add(s); st.push(...this.index.get(s).parents) }
    return seen
  }
  _build() {
    const f = this.$('#f').value, head = this.branches.find(b => b.head)
    let list = this.all
    if (f === 'first') {
      const c = []; let s = this.mainTip
      while (s && this.index.has(s)) { const x = this.index.get(s); c.push({ ...x, parents: x.parents.slice(0, 1) }); s = x.parents[0] }
      list = c
    } else if (f) {
      const keep = this._reach(this.branches.find(b => 'b:' + b.name === f)?.sha)
      list = list.filter(c => keep.has(c.sha) || this.mainSet.has(c.sha))
    }
    if (this.src.wip && head && list.some(c => c.sha === head.sha)) {
      const n = this.src.wip
      list = [{ sha: 'WIP', wip: true, parents: [head.sha], author: '', message: n === 1 ? '1 arquivo alterado, sem commit' : `${n} arquivos alterados, sem commit`, refs: [] }, ...list]
    }
    this.commits = list
    this.g = layoutGraph(list, this.mainTip)
    this._search(); this._resize()
  }
  get rh() { return ZOOM[this.zoom] }

  _resize() {
    if (!this.g) return
    const W = this.scroller.clientWidth, small = W < 560
    this.wr = Math.min(this.w.wr || (small ? (W < 420 ? 104 : 150) : W < 900 ? 170 : 230), W * .45)
    this.wg = Math.min(this.w.wg || this.g.cols * 22 + 24, W * (small ? .3 : .45))
    this.lw = Math.min(26, Math.max(4, (this.wg - 28) / Math.max(1, this.g.cols - 1)))
    this.lw = Math.min(this.lw, 22)
    const H = Math.max(0, this.scroller.clientHeight - HEAD), dpr = devicePixelRatio || 1, cw = this.wr + this.wg
    this.style.setProperty('--wr', this.wr + 'px'); this.style.setProperty('--wg', this.wg + 'px'); this.style.setProperty('--rh', this.rh + 'px')
    Object.assign(this.canvas.style, { width: cw + 'px', height: H + 'px' })
    this.canvas.width = cw * dpr; this.canvas.height = H * dpr
    this.canvas.style.marginBottom = Math.max(0, this.commits.length * this.rh - H) + 'px'
    this.H = H
    const cs = getComputedStyle(this)
    this.colors = [0, 1, 2, 3, 4, 5, 6, 7].map(i => cs.getPropertyValue('--l' + i).trim())
    this.bg = cs.getPropertyValue('--bg').trim(); this.strong = cs.getPropertyValue('--ink-forte').trim() || cs.getPropertyValue('--ink').trim(); this.font = cs.fontFamily
    this.range = ''
    this._paint()
  }
  _paint() {
    const top = this.scroller.scrollTop, a = Math.max(0, (top / this.rh | 0) - 4), b = Math.min(this.commits.length, Math.ceil((top + this.H) / this.rh) + 4)
    if (this.range !== a + ':' + b) { this.range = a + ':' + b; this.rowsEl.innerHTML = this.commits.length ? this.commits.slice(a, b).map((c, i) => this._row(c, a + i)).join('') : '<div class="none">Nenhum commit para mostrar.</div>' }
    this._state(); this._draw(a, b, top)
  }
  _off(i) { return (this.hits && !this.hits.has(i)) || (this.hl != null && this.g.nodes[i].lane !== this.hl) }
  _state() {
    for (const r of this.rowsEl.querySelectorAll('.row')) {
      const on = this.commits[r.dataset.i].sha === this.sel
      r.classList.toggle('sel', on); r.classList.toggle('off', this._off(+r.dataset.i)); r.setAttribute('aria-selected', on)
    }
    this.scroller.setAttribute('aria-activedescendant', this.sel ? 'r' + this.g.bySha.get(this.sel) : '')
  }
  _pill(r, color) {
    const pr = this.src.prs[r.name]
    return `<span class="ref ${r.type === 'tag' ? 'tag' : ''} ${r.head ? 'head' : ''}" style="--c:var(--l${color})" data-ref="${esc(r.name)}" title="${esc(r.name)}${pr ? ` · PR #${esc(pr.number)}` : ''}">${r.head ? ICON.check : ''}${r.type === 'tag' ? ICON.tag : ''}<b>${esc(r.name)}</b>${r.local ? ICON.local : ''}${r.remote ? ICON.remote : ''}</span>`
  }
  _row(c, i) {
    const n = this.g.nodes[i], refs = [...(c.refs || [])].sort((x, y) => (y.head ? 1 : 0) - (x.head ? 1 : 0) || (x.type === 'tag') - (y.type === 'tag'))
    return `<div class="row ${c.parents.length > 1 ? 'merge' : ''} ${c.wip ? 'wip' : ''}" id="r${i}" role="option" data-i="${i}" style="top:${i * this.rh}px">
<div class="refs">${refs.length ? this._pill(refs[0], n.color) : ''}${refs.length > 1 ? `<button class="more" tabindex="-1" aria-haspopup="menu" aria-expanded="false" aria-label="Mais ${refs.length - 1} neste commit: ${esc(refs.slice(1).map(r => r.name).join(', '))}" title="${esc(refs.slice(1).map(r => r.name).join('\n'))}">+${refs.length - 1}</button>` : ''}</div><div></div>
<div class="msg">${esc(c.message)}</div><div class="meta c-author">${esc(c.author)}</div><div class="meta c-date">${c.date ? ago(c.date) : ''}</div><div class="meta sha c-sha">${c.wip ? '' : esc(c.sha.slice(0, 7))}</div></div>`
  }
  _draw(a, b, top) {
    const x = this.canvas.getContext('2d'), dpr = devicePixelRatio || 1, { rh, lw, wr, wg } = this
    x.setTransform(dpr, 0, 0, dpr, 0, 0); x.clearRect(0, 0, wr + wg, this.H)
    const X = c => wr + 14 + c * lw, Y = r => r * rh + rh / 2 - top, R = Math.min(10, rh / 2 - 3, Math.max(5, lw / 2 - .5))
    // Faixa colorida do commit até a mensagem, e a ligação do rótulo com o nó
    for (let i = a; i < b; i++) {
      const n = this.g.nodes[i], col = this.colors[n.color], y = Y(i)
      const off = this._off(i) ? .25 : 1
      x.fillStyle = col
      x.globalAlpha = .13 * off; x.fillRect(X(n.col), y - rh / 2 + 1, wr + wg - X(n.col), rh - 2)
      x.globalAlpha = .9 * off; x.fillRect(wr + wg - 2, y - rh / 2 + 1, 2, rh - 2)
      if (this.commits[i].refs?.length) { x.globalAlpha = .5 * off; x.fillRect(12, y - .5, X(n.col) - 12, 1) }
    }
    x.lineWidth = 2; x.lineJoin = 'round'
    const cr = Math.min(8, rh / 2 - 2)
    for (const e of this.g.edges) {
      if (e.toRow < a || e.fromRow > b) continue
      const x1 = X(e.fromCol), xl = X(e.col), x2 = X(e.toCol), y1 = Y(e.fromRow), y2 = e.toRow >= this.commits.length ? e.toRow * rh - top : Y(e.toRow)
      x.strokeStyle = this.colors[e.color]
      x.globalAlpha = this.hl != null && e.lane !== this.hl ? .16 : this.hits ? .4 : 1
      x.setLineDash(e.wip ? [3, 4] : [])
      x.beginPath(); x.moveTo(x1, y1)
      if (xl !== x1) x.arcTo(xl, y1, xl, y2, Math.min(cr, Math.abs(xl - x1)))
      if (xl !== x2) { x.arcTo(xl, y2, x2, y2, Math.min(cr, Math.abs(xl - x2))); x.lineTo(x2, y2) } else x.lineTo(xl, y2)
      x.stroke()
    }
    x.setLineDash([]); x.textAlign = 'center'; x.textBaseline = 'middle'
    for (let i = a; i < b; i++) {
      const n = this.g.nodes[i], c = this.commits[i], cx = X(n.col), cy = Y(i), col = this.colors[n.color], small = c.parents.length > 1
      const circle = r => { x.beginPath(); x.arc(cx, cy, r, 0, 7) }
      x.globalAlpha = 1; x.fillStyle = this.bg; circle((small ? 4.5 : R) + 1.5); x.fill()
      x.globalAlpha = this._off(i) ? .25 : 1
      if (small) { x.fillStyle = col; circle(4.5); x.fill() }
      else {
        x.strokeStyle = col; x.lineWidth = 1.75
        if (c.wip) x.setLineDash([3, 3])
        else { x.globalAlpha *= .28; x.fillStyle = col; circle(R); x.fill(); x.globalAlpha = this._off(i) ? .25 : 1 }
        circle(R - .5); x.stroke(); x.setLineDash([])
        if (!c.wip && R >= 8) { x.fillStyle = this.strong; x.font = `600 ${R > 9 ? 9 : 8}px ${this.font}`; x.fillText(initials(c.author), cx, cy + .5) }
      }
      if (c.sha === this.sel) { x.globalAlpha = 1; x.strokeStyle = this.strong; x.lineWidth = 1.5; circle((small ? 4.5 : R) + 2.5); x.stroke() }
    }
    x.globalAlpha = 1
  }

  _search() {
    const q = this.q.trim().toLowerCase(), out = this.$('output')
    this.hits = null; out.textContent = ''
    if (!q) return
    this.hits = new Set()
    this.commits.forEach((c, i) => {
      const t = [c.message, c.author, c.sha, ...(c.refs || []).flatMap(r => [r.name, this.src.prs[r.name] ? '#' + this.src.prs[r.name].number : ''])].join('\n').toLowerCase()
      if (t.includes(q)) this.hits.add(i)
    })
    out.textContent = this.hits.size ? `${this.hits.size} de ${this.commits.length}` : 'nada'
  }
  /** Seleciona e rola até um commit. */
  select(sha, reveal = true) {
    if (!this.g.bySha.has(sha)) return
    this.sel = sha
    this._panel()
    if (reveal) {
      const y = this.g.bySha.get(sha) * this.rh, s = this.scroller
      if (y < s.scrollTop + this.rh) s.scrollTop = y - this.rh * 2
      else if (y > s.scrollTop + this.H - this.rh * 2) s.scrollTop = y - this.H + this.rh * 3
    }
    this._paint()
    this._emit('graph-select', { sha, commit: this.commits[this.g.bySha.get(sha)] })
  }
  /** Para telas com barra própria (atributo bare). */
  setQuery(q) { this.q = q; this._search(); this._paint(); return this.hits ? this.hits.size : null }
  zoomBy(d) { const S = this.scroller, mid = (S.scrollTop + this.H / 2) / this.rh; this.zoom = Math.max(0, Math.min(ZOOM.length - 1, this.zoom + d)); this._resize(); S.scrollTop = mid * this.rh - this.H / 2 }
  _emit(n, detail) { this.dispatchEvent(new CustomEvent(n, { detail, bubbles: true, composed: true })) }
  /** Situação da branch em relação à principal. */
  branchStatus(name) {
    const b = this.branches.find(x => x.name === name)
    if (!b) return null
    if (name === this.src.main) return { kind: 'main', text: 'Branch principal' }
    if (this.mainSet.has(b.sha)) return this.g.chain.has(b.sha) ? { kind: 'empty', text: 'Sem commits próprios' } : { kind: 'merged', text: `Já está na ${this.src.main}` }
    const r = this._reach(b.sha), ahead = [...r].filter(s => !this.mainSet.has(s)).length, behind = [...this.mainSet].filter(s => !r.has(s)).length
    return { kind: 'open', ahead, behind, text: `${ahead} à frente, ${behind} atrás da ${this.src.main}` }
  }
  _panel() {
    const i = this.g.bySha.get(this.sel), c = this.commits[i], n = this.g.nodes[i], P = this.aside
    P.hidden = !c
    if (!c) return
    const btn = (a, t, ref) => `<button class="act" data-act="${a}" ${ref ? `data-ref="${esc(ref)}"` : ''}>${t}</button>`
    P.innerHTML = `<button class="x" aria-label="Fechar detalhes">${ICON.close}</button><h3>${esc(c.message)}</h3>` + (c.wip ? `<div class="acts">${btn('commit', 'Fazer commit')}${btn('stash', 'Guardar no stash')}</div>` :
      `<p>${esc(c.author)}, ${ago(c.date)}<br><span class="sha">${esc(c.sha.slice(0, 10))}</span> <button class="link" data-act="copy-sha">Copiar SHA</button><br>${c.parents.length > 1 ? 'Pais' : 'Pai'}: ${c.parents.map(p => `<button class="link sha" data-sha="${esc(p)}">${esc(p.slice(0, 7))}</button>`).join(' ') || 'nenhum'}</p>` +
      (c.refs || []).filter(r => r.type !== 'tag').map(r => {
        const s = this.branchStatus(r.name), pr = this.src.prs[r.name]
        const where = r.local && r.remote ? 'local e no servidor' : r.local ? 'só local' : 'só no servidor'
        return `<div class="br" style="--c:var(--l${n.color})"><strong><i></i>${esc(r.name)}</strong><small class="${s?.kind === 'merged' ? 'ok' : ''}">${esc(s?.text || '')}, ${where}</small><div class="acts">${r.head ? '' : btn('checkout', 'Checkout', r.name)}${pr ? btn('open-pr', `Abrir PR #${esc(pr.number)}`, r.name) : r.name !== this.src.main && s?.kind === 'open' ? btn('create-pr', 'Criar PR', r.name) : ''}</div></div>`
      }).join(''))
  }
  _menu(sha, ref, px, py) {
    this._closeMenu()
    const c = this.commits[this.g.bySha.get(sha)], r = c.refs?.find(z => z.name === ref && z.type !== 'tag') || c.refs?.find(z => z.type !== 'tag')
    const pr = r && this.src.prs[r.name], b = (a, t, k) => `<button role="menuitem" data-act="${a}" ${k ? `data-ref="${esc(k)}"` : ''}>${esc(t)}</button>`
    const m = document.createElement('div')
    m.className = 'menu'; m.setAttribute('role', 'menu')
    m.innerHTML = c.wip ? b('commit', 'Fazer commit') + b('stash', 'Guardar no stash') :
      (r && !r.head ? b('checkout', `Checkout ${r.name}`, r.name) : '') + (pr ? b('open-pr', `Abrir PR #${pr.number}`, r.name) : '') + (r ? '<hr>' : '') +
      b('checkout-commit', 'Checkout deste commit') + b('create-branch', 'Criar branch aqui') + b('cherry-pick', 'Cherry-pick') + b('revert', 'Reverter') + '<hr>' + b('copy-sha', 'Copiar SHA')
    this.shadowRoot.append(m)
    const h = this.getBoundingClientRect()
    m.style.left = Math.max(4, Math.min(px - h.left, h.width - m.offsetWidth - 6)) + 'px'
    m.style.top = Math.max(4, Math.min(py - h.top, h.height - m.offsetHeight - 6)) + 'px'
    m.querySelector('button').focus()
  }
  _refs(i) {
    this._closeMenu()
    const row = this.shadowRoot.querySelector('.row[data-i="' + i + '"]'), btn = row?.querySelector('.more'); if (!btn) return
    const c = this.commits[i], n = this.g.nodes[i], m = document.createElement('div')
    m.className = 'menu'; m.setAttribute('role', 'menu'); m.setAttribute('aria-label', 'Etiquetas deste commit')
    m.innerHTML = '<div class="tit">Neste commit</div>' + c.refs.map(r => `<button role="menuitem" data-act="open-ref" data-ref="${esc(r.name)}" style="--c:var(--l${n.color})"><i></i>${esc(r.name)}</button>`).join('')
    this.shadowRoot.append(m); btn.setAttribute('aria-expanded', 'true')
    const h = this.getBoundingClientRect(), b = btn.getBoundingClientRect()
    m.style.left = Math.max(4, Math.min(b.left - h.left, h.width - m.offsetWidth - 6)) + 'px'
    m.style.top = Math.max(4, Math.min(b.bottom - h.top + 4, h.height - m.offsetHeight - 6)) + 'px'
    m.querySelector('button').focus()
  }
  _closeMenu() { this.$('.menu')?.remove(); this.shadowRoot.querySelector('.more[aria-expanded=true]')?.setAttribute('aria-expanded', 'false') }
  _act(b) {
    const action = b.dataset.act, ref = b.dataset.ref || null, sha = this.sel
    if (action === 'copy-sha') navigator.clipboard?.writeText(sha).catch(() => {})
    this._closeMenu(); this._emit('graph-action', { action, sha, ref, pr: this.src.prs[ref] || null })
  }

  _bind() {
    const root = this.shadowRoot, S = this.scroller
    let raf
    S.addEventListener('scroll', () => { this._closeMenu(); cancelAnimationFrame(raf); raf = requestAnimationFrame(() => this.g && this._paint()) }, { passive: true })
    root.addEventListener('click', e => {
      const t = s => e.target.closest(s)
      if (t('[data-act]')) return this._act(t('[data-act]'))
      this._closeMenu()
      if (t('.more')) { const i = +t('.row').dataset.i; this.select(this.commits[i].sha, false); return this._refs(i) }
      if (t('[data-sha]')) return this.select(t('[data-sha]').dataset.sha)
      if (t('.x')) { this.sel = null; this.aside.hidden = true; this._paint(); return S.focus() }
      if (t('[data-go]')) return this.mainTip && this.select(this.mainTip)
      if (t('[data-z]')) return this.zoomBy(+t('[data-z]').dataset.z)
      if (t('.row')) this.select(this.commits[t('.row').dataset.i].sha, false)
    })
    root.addEventListener('dblclick', e => {
      const p = e.target.closest('.ref:not(.tag):not(.head)')
      if (p) this._emit('graph-action', { action: 'checkout', sha: this.sel, ref: p.dataset.ref, pr: this.src.prs[p.dataset.ref] || null })
    })
    root.addEventListener('contextmenu', e => {
      const r = e.target.closest('.row'); if (!r) return
      e.preventDefault()
      const sha = this.commits[r.dataset.i].sha; this.select(sha, false); this._menu(sha, e.target.closest('.ref')?.dataset.ref, e.clientX, e.clientY)
    })
    const hl = v => { if (v !== this.hl) { this.hl = v; this._paint() } }
    this.rowsEl.addEventListener('pointerover', e => { const p = e.target.closest('.ref'); hl(p && !p.classList.contains('tag') ? this.g.nodes[p.closest('.row').dataset.i].lane : null) })
    this.rowsEl.addEventListener('pointerleave', () => hl(null))
    const jump = d => {
      const list = this.hits ? [...this.hits] : this.commits.map((_, i) => i), cur = this.sel ? this.g.bySha.get(this.sel) ?? -1 : -1
      const n = d > 0 ? list.find(i => i > cur) : list.findLast(i => i < cur)
      const to = n ?? (this.hits ? (d > 0 ? list[0] : list.at(-1)) : undefined)
      if (to !== undefined) this.select(this.commits[to].sha)
    }
    this.$('#q').addEventListener('input', e => { this.q = e.target.value; this._search(); this._paint() })
    this.$('#q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); jump(e.shiftKey ? -1 : 1) } })
    this.$('#f').addEventListener('change', () => { S.scrollTop = 0; this._build(); if (!this.g.bySha.has(this.sel)) { this.sel = null; this.aside.hidden = true; this._paint() } })
    S.addEventListener('keydown', e => {
      const k = e.key
      if (k === 'ArrowDown' || k === 'ArrowUp') { e.preventDefault(); jump(k === 'ArrowDown' ? 1 : -1) }
      if (k === 'ArrowRight' && this.sel) { e.preventDefault(); this._refs(this.g.bySha.get(this.sel)) }
      if ((k === 'ContextMenu' || (k === 'F10' && e.shiftKey)) && this.sel) { e.preventDefault(); const r = this.$('.row.sel')?.getBoundingClientRect(); if (r) this._menu(this.sel, null, r.left + this.wr + this.wg, r.bottom) }
    })
    root.addEventListener('keydown', e => {
      const m = this.$('.menu')
      if (e.key === 'Escape') { if (m) { this._closeMenu(); S.focus() } else if (this.sel) { this.sel = null; this.aside.hidden = true; this._paint() } }
      if (m && /Arrow(Up|Down)/.test(e.key)) { e.preventDefault(); const b = [...m.querySelectorAll('button')], i = b.indexOf(root.activeElement); b[(i + (e.key === 'ArrowDown' ? 1 : -1) + b.length) % b.length].focus() }
    })
    root.addEventListener('pointerdown', e => {
      const g = e.target.closest('.grip'); if (!g) return
      const k = g.dataset.grip, x0 = e.clientX, w0 = this[k]
      g.setPointerCapture(e.pointerId)
      const mv = z => { this.w[k] = Math.max(k === 'wr' ? 80 : 50, w0 + z.clientX - x0); this._resize() }
      g.addEventListener('pointermove', mv)
      g.addEventListener('lostpointercapture', () => g.removeEventListener('pointermove', mv), { once: true })
    })
  }
}
if (globalThis.customElements && !customElements.get('ignis-git-graph')) customElements.define('ignis-git-graph', IgnisGitGraph)
