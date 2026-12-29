import './ignis-git-graph.js'
import { novo, hash, filesOf, prFiles, trecho } from './dados.js'
const $ = s => document.querySelector(s), app = $('#app'), graph = $('ignis-git-graph')
const esc = s => String(s ?? '').replace(/[&<>"']/g, m => `&#${m.charCodeAt(0)};`)
const P = {
  code: 'M5.5 4 1.5 8l4 4M10.5 4l4 4-4 4', term: 'M2.5 4l4 4-4 4M8.5 12h5', git: 'M5 5.5v5M5 5.5a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5zM5 14a1.75 1.75 0 1 0 0-3.5A1.75 1.75 0 0 0 5 14zM11.5 7a1.75 1.75 0 1 0 0-3.5 1.75 1.75 0 0 0 0 3.5zM11.5 7c0 2.5-6.5 1.500-6.500 3.500',
  fire: 'M8 14.500c-2.800 0-4.500-1.900-4.500-4.300C3.500 7 6.800 5.800 6.500 1.500c3.500 1.700 6 5 6 8.500 0 2.700-1.800 4.500-4.500 4.500zM8 14.500c-1.300 0-2-.9-2-2 0-1.500 1.500-2 1.800-3.500 1.300.9 2.200 2.200 2.200 3.500 0 1.200-.8 2-2 2z',
  board: 'M3.500 3v10M8 3v6M12.500 3v8', doc: 'M4 1.500h5l3.500 3.500v9.500H4zM6 8h4.500M6 11h3', bot: 'M3 6h10v7H3zM8 6V3M8 2.500v.01M6 9v1M10 9v1M1 9v2M15 9v2',
  side: 'M2 3h12v10H2zM6 3v10', sideR: 'M2 3h12v10H2zM10 3v10', folder: 'M1.500 4a1 1 0 0 1 1-1H6l1.500 2h6a1 1 0 0 1 1 1v6a1 1 0 0 1-1 1h-11a1 1 0 0 1-1-1z', file: 'M4 1.500h5l3.500 3.500v9.500H4zM9 1.500V5h3.500',
  ai: 'M8 1.500 9.700 6.300 14.500 8 9.700 9.700 8 14.500 6.300 9.700 1.500 8l4.800-1.700z', fetch: 'M13.500 7A5.500 5.500 0 0 0 3.500 4.700M3.500 2v3h3M2.500 9a5.500 5.500 0 0 0 10 2.300M12.500 14v-3h-3',
  down: 'M8 2v9M4.500 7.500 8 11l3.500-3.500M3 14h10', up: 'M8 11V2M4.500 5.500 8 2l3.500 3.500M3 14h10', stash: 'M2 9.500 4 3h8l2 6.500V13H2zM2 9.500h4l.8 1.500h2.400l.8-1.500h4', plus: 'M8 3v10M3 8h10',
  chev: 'M6 4l4 4-4 4', check: 'M3 8.500 6.500 12 13 4.500', close: 'M4 4l8 8M12 4l-8 8', back: 'M10 3 5 8l5 5', pr: 'M4 5.500v5M4 5.500A1.500 1.500 0 1 0 4 2.500a1.500 1.500 0 0 0 0 3zM4 13.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM12 13.500a1.500 1.500 0 1 0 0-3 1.500 1.500 0 0 0 0 3zM12 10.500V6a2 2 0 0 0-2-2H7.500M9 2.500 7.500 4 9 5.500',
  tree: 'M3 2v9.500h4M3 6h4M8.500 4h5v4h-5zM8.500 9.500h5v4h-5z', tag: 'M2.500 2.500h5l6 6-5 5-6-6zM5.400 5.400v.01', edit: 'M3 13l.6-3L11 2.600 13.400 5 6 12.400z', open: 'M9 2.500h4.500V7M13.500 2.500 7.500 8.500M12 9.500v4H2.500V4h4', gear: 'M8 10.200a2.200 2.200 0 1 0 0-4.400 2.200 2.200 0 0 0 0 4.400zM8 1.500v2M8 12.500v2M1.500 8h2M12.500 8h2M3.400 3.400l1.400 1.400M11.200 11.200l1.400 1.400M12.600 3.400l-1.400 1.400M4.800 11.200l-1.400 1.400',
}
const ic = n => `<svg class="i" viewBox="0 0 16 16" aria-hidden="true"><path d="${P[n]}"/></svg>`
document.querySelectorAll('[data-i]').forEach(e => e.insertAdjacentHTML('afterbegin', ic(e.dataset.i)))
const ago = d => { const m = Math.max(0, (Date.now() - new Date(d)) / 6e4); return m < 1 ? 'agora' : m < 60 ? `há ${m | 0} min` : m < 1440 ? `há ${m / 60 | 0} h` : `há ${m / 1440 | 0} d` }
const pl = (n, a, b) => `${n} ${n === 1 ? a : b}`
let S, q = '', view = 'git', quiet = false, amb = 'todos'
const qs = new URLSearchParams(location.search), estreito = () => $('.centro').clientWidth < 680
const AMB = [['todos', 'Todos'], ['develop', 'Dev'], ['release', 'Release'], ['main', 'Main']]
const azure = qs.has('azure')

const br = n => S.branches.find(b => b.name === n), tip = b => b.local || b.remote
const byS = s => S.commits.find(c => c.sha === s)
const reach = s => graph._reach(s)
const unpushed = b => !b?.local ? 0 : b.remote ? [...reach(b.local)].filter(s => !reach(b.remote).has(s)).length : graph.branchStatus(b.name)?.ahead || 0
const prOf = n => S.prs.find(p => p.from === n)

function feed() {
  const refs = {}
  const put = (sha, r) => { if (sha) (refs[sha] ||= []).push(r) }
  for (const b of S.branches) {
    const same = b.local === b.remote, head = b.name === S.head
    if (b.local) put(b.local, { name: b.name, type: 'branch', local: true, remote: same, head })
    if (b.remote && !same) put(b.remote, { name: b.name, type: 'branch', remote: true })
  }
  S.tags.forEach(t => put(t.sha, { name: t.name, type: 'tag' }))
  const todos = S.commits.map(c => ({ ...c, refs: refs[c.sha] || [] }))
  let vis = todos
  if (amb !== 'todos') { const by = new Map(todos.map(c => [c.sha, c])), keep = new Set(), st = [tip(br(amb)), tip(br('main'))]; while (st.length) { const s = st.pop(); if (keep.has(s) || !by.has(s)) continue; keep.add(s); st.push(...by.get(s).parents) } vis = todos.filter(c => keep.has(c.sha)) }
  graph.data = { main: 'main', wip: S.files.length, commits: vis, prs: Object.fromEntries(S.prs.map(p => [p.from, { number: p.n }])) }
}
const colorOf = sha => { const i = graph.g.bySha.get(sha); return i === undefined ? 7 : graph.g.nodes[i].color }

// ---------- lista da esquerda
const row = (key, icon, name, end, on, extra = '') => `<button class="row ${on ? 'on' : ''}" data-k="${esc(key)}" ${extra}>${icon}<span class="nm">${esc(name)}</span>${end || ''}</button>`
const isCtx = (k, id) => S.ctx.k === k && S.ctx.id === id
function sidebar() {
  if (view === 'files') {
    const t = [['folder', '.github'], ['folder', 'docs'], ['folder', 'public'], ['folder', 'scripts'], ['folder', 'src'], ['folder', 'src-tauri'], ['file', '.gitignore'], ['file', 'index.html'], ['file', 'package.json'], ['file', 'README.md'], ['file', 'tsconfig.json'], ['file', 'vite.config.ts']]
    return '<h2>Arquivos</h2>' + t.map(([i, n]) => `<div class="row">${ic(i)}<span class="nm">${n}</span></div>`).join('')
  }
  const ok = s => s.toLowerCase().includes(q.toLowerCase())
  const sec = (id, title, n, body, add) => q && !body ? '' : `<div class="sec"><button class="tog ${S.shut[id] && !q ? '' : 'op'}" data-k="sec:${id}" data-shut="${id}" aria-expanded="${!(S.shut[id] && !q)}">${ic('chev')}<span>${title}</span><small>${n}</small></button>${add ? `<button class="ib" data-do="${add[0]}" aria-label="${add[1]}" title="${add[1]}">${ic('plus')}</button>` : ''}</div>${S.shut[id] && !q ? '' : body || '<p class="nada">Nada encontrado</p>'}`
  const list = S.branches.filter(b => ok(b.name)).map(b => ({ b, st: graph.branchStatus(b.name) })).sort((x, y) => (y.b.name === S.head) - (x.b.name === S.head) || (y.st.kind === 'main') - (x.st.kind === 'main') || (y.st.kind === 'open') - (x.st.kind === 'open'))
  const dead = S.branches.filter(b => b.local && b.name !== S.head && !['develop', 'release', 'main'].includes(b.name) && ['merged', 'empty'].includes(graph.branchStatus(b.name).kind)).length
  return row('wip', ic('edit'), 'Alterações', `<small class="${S.files.length ? 'badge' : ''}">${S.files.length}</small>`, S.ctx.k === 'wip', 'data-ctx="wip"') +
    sec('branches', 'Branches', S.branches.length, list.map(({ b, st }) => row('b:' + b.name, `<i class="dot" style="--c:var(--ignis-lane-${colorOf(tip(b))})"></i>`, b.name,
      b.name === S.head ? '<small class="cur">atual</small>' : st.kind === 'open' ? `<small>${st.ahead} à frente</small>` : st.kind === 'main' ? '' : `<small class="ok" title="${esc(st.text)}">${ic('check')}</small>`, isCtx('branch', b.name), `data-ctx="branch" data-id="${esc(b.name)}" title="${esc(b.name)}"`)).join('') +
      (dead && !q ? `<button class="row lnk" data-k="limpar" data-do="clean">Apagar ${pl(dead, 'que já está', 'que já estão')} na main</button>` : ''), ['new-branch', 'Nova branch']) +
    sec('prs', 'Pull requests', S.prs.length, (azure && !q ? '<p class="nota">Azure: só PRs concluídos</p>' : '') + S.prs.filter(p => ok(`#${p.n} ${p.t} ${p.from}`)).map(p => row('p:' + p.n, `<span class="${p.open ? 'ok' : 'mg'}">${ic('pr')}</span>`, `#${p.n} ${p.t}`, p.open ? '<small class="ok">aberto</small>' : '', isCtx('pr', p.n), `data-ctx="pr" data-id="${p.n}" title="${esc(p.t)}"`)).join(''), ['create-pr', 'Novo PR']) +
    sec('trees', 'Worktrees', S.worktrees.length, S.worktrees.filter(w => ok(w.name)).map(w => row('w:' + w.name, ic('tree'), w.name, w.busy ? '<small class="ok">rodando</small>' : '', isCtx('tree', w.name), `data-ctx="tree" data-id="${esc(w.name)}"`)).join(''), ['new-tree', 'Nova worktree']) +
    sec('stash', 'Stash', S.stashes.length, S.stashes.filter(s => ok(s.name)).map((s, i) => row('s:' + i, ic('stash'), s.name, '', isCtx('stash', i), `data-ctx="stash" data-id="${i}"`)).join('')) +
    sec('tags', 'Tags', S.tags.length, S.tags.filter(t => ok(t.name)).map(t => row('t:' + t.name, ic('tag'), t.name, '', S.ctx.k === 'commit' && S.ctx.id === t.sha, `data-ctx="commit" data-id="${t.sha}"`)).join(''))
}

// ---------- detalhe da direita
const btn = (a, t, id, cls = '', dis) => `<button class="bt ${cls}" data-k="${a}:${esc(id)}" data-do="${a}" data-id="${esc(id)}" ${dis ? 'disabled' : ''}>${t}</button>`
const total = fs => { const a = fs.reduce((s, f) => s + f.add, 0), d = fs.reduce((s, f) => s + f.del, 0), t = a + d || 1; return `<div class="tot"><b class="ad">+${a}</b><b class="de">−${d}</b><span>${pl(fs.length, 'arquivo', 'arquivos')}</span></div><div class="split"><i style="width:${a / t * 100}%"></i><i style="width:${d / t * 100}%"></i></div>` }
const files = (fs, stage) => { const mx = Math.max(...fs.map(f => f.add + f.del), 1); return fs.map((f, i) => { const k = f.path.lastIndexOf('/')
  return `<div class="fl ${S.diff === f.path ? 'on' : ''}">${stage ? `<input type="checkbox" data-stage="${esc(f.path)}" data-k="ck:${esc(f.path)}" ${f.on ? 'checked' : ''} aria-label="Incluir ${esc(f.path)} no commit">` : ''}<button data-k="f:${esc(f.path)}" data-diff="${esc(f.path)}" title="${esc(f.path)}"><span class="st ${f.st}">${f.st}</span><span class="nm">${esc(f.path.slice(k + 1))}<small>${esc(k < 0 ? '' : f.path.slice(0, k))}</small></span><span class="mini" aria-hidden="true"><i style="width:${f.add / mx * 100}%"></i><i style="width:${f.del / mx * 100}%"></i></span><span class="nu"><b class="ad">+${f.add}</b> <b class="de">−${f.del}</b></span></button></div>` }).join('') }
const kv = o => '<dl>' + o.map(([a, b]) => `<dt>${a}</dt><dd>${b}</dd>`).join('') + '</dl>'
const goB = n => br(n) ? `<button class="a" data-ctx="branch" data-id="${esc(n)}">${esc(n)}</button>` : esc(n)
const ctxFiles = () => { const c = S.ctx; return c.k === 'wip' ? S.files : c.k === 'commit' ? filesOf(c.id) : c.k === 'pr' ? prFiles[c.id] || filesOf(hash('pr' + c.id)) : c.k === 'stash' ? S.stashes[c.id].files : c.k === 'branch' ? filesOf(tip(br(c.id))) : [] }
function detail() {
  const c = S.ctx, F = ctxFiles()
  if (c.k === 'wip') {
    const on = S.files.filter(f => f.on).length
    return ['Alterações', S.files.length ? total(F) + `<h3><label><input type="checkbox" id="all" ${on === F.length ? 'checked' : ''}> ${on} de ${F.length} no commit</label></h3>` + files(F, true) : '<p class="nada">Nada alterado. Sua cópia está igual ao último commit.</p>',
      `<label class="lb" for="msg">Mensagem do commit <button class="a" data-do="suggest">Sugerir com IA</button></label><textarea id="msg" rows="3" placeholder="feat: o que mudou">${esc(S.msg)}</textarea>${btn('commit', `Fazer commit em ${esc(S.head)}`, '', 'pri', !on || !S.msg.trim())}`]
  }
  if (c.k === 'commit') {
    const x = byS(c.id)
    return ['Commit', `<h3 class="ti">${esc(x.message)}</h3>` + kv([['Autor', esc(x.author)], ['Data', ago(x.date)], ['SHA', `<code>${x.sha.slice(0, 7)}</code> <button class="a" data-do="copy-sha" data-id="${x.sha}">Copiar</button>`], [x.parents.length > 1 ? 'Pais' : 'Pai', x.parents.map(p => `<button class="a" data-ctx="commit" data-id="${p}"><code>${p.slice(0, 7)}</code></button>`).join(' ') || 'nenhum']]) + total(F) + files(F),
      `<div class="two">${btn('create-branch', 'Criar branch', c.id)}${btn('cherry-pick', 'Cherry-pick', c.id)}${btn('revert', 'Reverter', c.id)}${btn('checkout-commit', 'Checkout', c.id)}</div>`]
  }
  if (c.k === 'branch') {
    const b = br(c.id), st = graph.branchStatus(b.name), pr = prOf(b.name), cur = b.name === S.head, mx = Math.max(st.ahead || 0, st.behind || 0, 1)
    return ['Branch', `<h3 class="ti">${esc(b.name)}</h3>` + kv([['Situação', st.kind === 'main' ? 'Branch principal' : `<span class="${st.kind === 'merged' ? 'ok' : ''}">${st.kind === 'open' ? 'Em andamento' : esc(st.text)}</span>`], ['Onde está', b.local && b.remote ? unpushed(b) ? `${pl(unpushed(b), 'commit', 'commits')} para enviar` : 'local e servidor' : b.local ? 'só local' : 'só no servidor'], ['PR', pr ? `<button class="a" data-ctx="pr" data-id="${pr.n}">#${pr.n}</button> ${pr.open ? 'aberto' : 'mesclado'}` : 'nenhum'], ['Último', `<button class="a" data-ctx="commit" data-id="${tip(b)}">${esc(byS(tip(b)).message)}</button>`]]) +
      (st.kind === 'open' ? `<div class="ab"><span>${st.behind} atrás</span><i class="l"><u style="width:${st.behind / mx * 100}%"></u></i><i><u style="width:${st.ahead / mx * 100}%"></u></i><span>${st.ahead} à frente</span></div>` : '') +
      '<h3>Commits por dia</h3><canvas id="act" role="img" aria-label="Commits por dia nos últimos 8 dias"></canvas>',
      `<div class="two">${cur ? '' : btn('checkout', 'Checkout', b.name, 'pri')}${pr ? btn('see-pr', `Ver PR #${pr.n}`, pr.n) : st.kind === 'open' ? btn('create-pr', 'Criar PR', b.name) : ''}${cur || !b.local || ['main', 'develop', 'release'].includes(b.name) ? '' : btn('delete-branch', 'Apagar', b.name)}${btn('new-tree', 'Abrir em worktree', b.name)}</div>`]
  }
  if (c.k === 'pr') {
    const p = S.prs.find(z => z.n === c.id)
    return ['Pull request', `<h3 class="ti">#${p.n} ${esc(p.t)}</h3>` + kv([['Estado', `<span class="${p.open ? 'ok' : 'mg'}">${p.open ? 'Aberto' : 'Mesclado'}</span>`], ['Autor', esc(p.by)], ['Origem', goB(p.from)], ['Destino', goB(p.to)]]) + total(F) + files(F), `<div class="two">${p.open && !azure ? btn('merge', 'Mesclar', p.n, 'pri') : ''}${btn('browser', 'Abrir no navegador', p.n, azure ? 'pri' : '')}</div>`]
  }
  if (c.k === 'tree') {
    const w = S.worktrees.find(z => z.name === c.id), n = w.main ? S.head : w.branch
    return ['Worktree', `<h3 class="ti">${esc(w.name)}</h3>` + kv([['Pasta', `<code>${esc(w.path)}</code>`], ['Branch', goB(n)], ['Estado', w.busy ? '<span class="ok">Agente rodando</span>' : 'Parada'], ['Mudanças', w.main && S.files.length ? pl(S.files.length, 'arquivo', 'arquivos') : 'sem alterações']]), `<div class="two">${btn('open-term', 'Abrir terminal', w.name, 'pri')}${w.main ? '' : btn('del-tree', 'Remover', w.name)}</div>`]
  }
  const s = S.stashes[c.id]
  return ['Stash', `<h3 class="ti">${esc(s.name)}</h3>` + total(F) + files(F), `<div class="two">${btn('pop', 'Aplicar', c.id, 'pri')}${btn('drop', 'Descartar', c.id)}</div>`]
}
function chart() {
  const cv = $('#act'); if (!cv) return
  const N = 8, W = cv.clientWidth, H = cv.clientHeight, d = devicePixelRatio || 1, x = cv.getContext('2d'), b = br(S.ctx.id)
  cv.width = W * d; cv.height = H * d; x.scale(d, d)
  const day = t => new Date(t).setHours(0, 0, 0, 0), today = day(Date.now()), v = Array(N).fill(0)
  for (const s of reach(tip(b))) { const k = Math.round((today - day(byS(s).date)) / 864e5); if (k < N) v[N - 1 - k]++ }
  const mx = Math.max(...v, 1), w = W / N, cs = getComputedStyle(cv)
  x.font = '12px ' + cs.getPropertyValue('--ignis-font'); x.textAlign = 'center'
  v.forEach((n, i) => {
    const h = n / mx * (H - 40), cx = i * w + w / 2
    x.fillStyle = cs.getPropertyValue(n ? '--ignis-lane-' + colorOf(tip(b)) : '--line'); x.beginPath(); x.roundRect(cx - Math.min(12, w * .35), H - 20 - Math.max(h, 2), Math.min(24, w * .7), Math.max(h, 2), 3); x.fill()
    x.fillStyle = cs.getPropertyValue('--dim'); x.fillText(new Date(today - (N - 1 - i) * 864e5 + 432e5).getDate(), cx, H - 4)
    if (n) { x.fillStyle = cs.getPropertyValue('--ink'); x.fillText(n, cx, H - 25 - h) }
  })
}
function diff() {
  const el = $('#diff'), f = S.diff && ctxFiles().find(z => z.path === S.diff)
  if (!f) S.diff = null
  el.hidden = !f; graph.hidden = !!f; $('.zoom').hidden = !!f
  if (!f) return
  const F = ctxFiles(), i = F.indexOf(f); let a = 24, b = 24
  el.innerHTML = `<header><button class="bt" data-do="close-diff">${ic('back')}Grafo</button><span class="nm" title="${esc(f.path)}">${esc(f.path)}</span><span class="nu"><b class="ad">+${f.add}</b> <b class="de">−${f.del}</b></span>${F.length > 1 ? `<button class="bt" data-diff="${esc(F[(i + 1) % F.length].path)}">Próximo</button>` : ''}</header><div class="cd">` +
    trecho(f.path).split('\n').map(l => { const t = l[0] === '+' ? 'p' : l[0] === '-' ? 'm' : ''; return `<div class="${t}"><i>${t === 'p' ? '' : a++}</i><i>${t === 'm' ? '' : b++}</i><span>${l[0] === '-' ? '−' : esc(l[0] || ' ')} ${esc(l.slice(1))}</span></div>` }).join('') + '</div><p class="nada">Trecho de exemplo. Na IDE entra o diff completo do arquivo.</p>'
}
function render() {
  const k = document.activeElement?.dataset?.k, sc = $('#L').scrollTop
  $('#L').innerHTML = sidebar(); $('#L').scrollTop = sc
  const [t, body, foot] = detail()
  $('#R').innerHTML = `<header><h2>${t}</h2><button class="ib rx" data-do="tog-r" aria-label="Fechar detalhe">${ic('close')}</button></header><div class="bd">${body}</div><footer>${foot}</footer>`
  const h = br(S.head), n = unpushed(h)
  $('#cur').textContent = S.head
  $('#pn').textContent = n || ''; $('[data-do=push]').disabled = !n && !!h.remote; $('#sb').textContent = !h.remote ? `${S.head}: ainda não está no servidor` : n ? `${S.head}: ${pl(n, 'commit', 'commits')} para enviar` : `${S.head}: em dia com o servidor`
  $('[data-do=stash]').disabled = !S.files.length
  document.querySelectorAll('.railL [data-view]').forEach(b => b.classList.toggle('act', b.dataset.view === view))
  chart(); diff()
  if (k) [...document.querySelectorAll('[data-k]')].find(e => e.dataset.k === k)?.focus({ preventScroll: true })
}
function go(k, id, reveal = true) {
  if (k === 'pr' || k === 'stash') id = +id
  S.ctx = { k, id }; S.diff = null
  const sha = k === 'wip' ? 'WIP' : k === 'commit' ? id : k === 'branch' ? tip(br(id)) : k === 'pr' ? (b => b && tip(b))(br(S.prs.find(p => p.n === id).from)) : null
  app.classList.add('R'); if (estreito()) app.classList.remove('L')
  render()
  if (sha && reveal) { quiet = true; graph.select(sha); quiet = false }
}
const refresh = () => { feed(); render() }

// ---------- ações (aqui só mexem nos dados de exemplo; na IDE, chamam o git)
let tm
const say = t => { const e = $('#toast'); e.textContent = t; e.hidden = false; clearTimeout(tm); tm = setTimeout(() => { e.hidden = true }, 3000) }
const addCommit = (message, parents) => { const h = br(S.head), sha = hash('n' + S.seq++ + message); S.commits.unshift({ sha, parents: parents || [tip(h)], author: 'Ana Lima', date: new Date().toISOString(), message }); h.local = sha; return sha }
function ask(title, label, val, cb) {
  const d = $('dialog'); d.querySelector('h2').textContent = title; d.querySelector('label').textContent = label
  const i = $('#nome'); i.value = val; d.returnValue = ''; d.showModal(); i.select()
  d.onclose = () => { const v = i.value.trim().replace(/\s+/g, '-'); if (d.returnValue === 'ok' && v) cb(v) }
}
const drop = names => { S.branches = S.branches.filter(b => !names.includes(b.name)); if (S.ctx.k === 'branch' && names.includes(S.ctx.id)) S.ctx = { k: 'wip' } }
const A = {
  fetch: () => say('Tudo atualizado'),
  pull: () => say(`${S.head} já está em dia`),
  push() { const b = br(S.head), n = unpushed(b); b.remote = b.local; refresh(); say(n ? pl(n, 'commit enviado', 'commits enviados') : `${b.name} publicada`) },
  'new-branch': () => A['create-branch'](S.ctx.k === 'commit' ? S.ctx.id : tip(br(S.head))),
  'create-branch': sha => ask('Nova branch', 'Nome da branch', 'feat/', n => { if (br(n)) return say('Já existe uma branch com esse nome'); S.branches.push({ name: n, local: sha === 'WIP' ? tip(br(S.head)) : sha, remote: null }); feed(); go('branch', n); say(`Branch ${n} criada`) }),
  'new-tree': id => ask('Nova worktree', 'Nome da pasta', 'loja-', n => { if (S.worktrees.some(w => w.name === n)) return say('Já existe uma worktree com esse nome'); S.worktrees.push({ name: n, path: '~/exemplos/' + n, branch: id || S.head }); go('tree', n) }),
  'del-tree': id => { S.worktrees = S.worktrees.filter(w => w.name !== id); S.ctx = { k: 'wip' }; render(); say('Worktree removida') },
  checkout(n) { const b = br(n); b.local ||= b.remote; S.head = n; feed(); go('branch', n); say(`Agora em ${n}`) },
  'checkout-commit': sha => say(`Checkout de ${sha.slice(0, 7)}`),
  'delete-branch': n => { drop([n]); refresh(); say(`${n} apagada`) },
  clean() { const x = S.branches.filter(b => b.local && !['main', 'develop', 'release'].includes(b.name) && b.name !== S.head && ['merged', 'empty'].includes(graph.branchStatus(b.name).kind)).map(b => b.name); drop(x); refresh(); say(pl(x.length, 'branch apagada', 'branches apagadas')) },
  suggest() { S.msg = S.files.some(f => f.path.includes('Git.tsx')) ? 'feat: junta as telas de Git em uma só' : 'chore: ajustes gerais'; render() },
  commit() { const m = S.msg.trim(); if (!m || !S.files.some(f => f.on)) { go('wip'); return $('#msg').focus() } S.files = S.files.filter(f => !f.on); S.msg = ''; const s = addCommit(m); feed(); go('commit', s); say('Commit feito') },
  'cherry-pick': s => { const n = addCommit(byS(s).message); feed(); go('commit', n) },
  revert: s => { const n = addCommit(`Reverte "${byS(s).message}"`); feed(); go('commit', n) },
  stash() { S.stashes.unshift({ name: `Em ${S.head}`, files: S.files.map(f => ({ ...f })) }); S.files = []; S.shut.stash = false; S.ctx = { k: 'stash', id: 0 }; S.diff = null; refresh(); say('Alterações guardadas') },
  pop(i) { const s = S.stashes.splice(+i, 1)[0]; for (const f of s.files) if (!S.files.some(z => z.path === f.path)) S.files.push(f); feed(); go('wip') },
  drop(i) { S.stashes.splice(+i, 1); S.ctx = { k: 'wip' }; render() },
  'create-pr'(n) { n ||= S.head; if (prOf(n)) return go('pr', prOf(n).n); if (graph.branchStatus(n).kind !== 'open') return say('Essa branch não tem commits fora da main'); const b = br(n), k = Math.max(...S.prs.map(p => p.n)) + 1; b.remote = tip(b); S.prs.unshift({ n: k, t: byS(tip(b)).message, from: n, to: 'main', by: 'gustvex', open: true }); feed(); go('pr', k); say(`PR #${k} criado`) },
  'see-pr': n => go('pr', n), 'open-pr': n => go('pr', prOf(n).n),
  merge(n) { const p = S.prs.find(z => z.n === +n), m = br(p.to), sha = hash('mg' + S.seq++); S.commits.unshift({ sha, parents: [tip(m), tip(br(p.from))], author: 'Ana Lima', date: new Date().toISOString(), message: `Merge pull request #${p.n} from ${p.from}` }); m.local = m.remote = sha; p.open = false; feed(); go('pr', n); graph.select(sha); say(`PR #${p.n} mesclado`) },
  browser: n => say(`Abriria o PR #${n} no navegador`), 'open-term': n => say(`Abriria um terminal em ${n}`),
  'copy-sha': s => navigator.clipboard.writeText(s).then(() => say('SHA copiado'), () => say('Não deu para copiar')),
  'close-diff': () => { S.diff = null; render() },
  'open-ref': n => br(n) ? go('branch', n) : go('commit', S.tags.find(x => x.name === n).sha),
  full: () => { const on = !app.classList.contains('full'); app.classList.toggle('full', on); $('[data-do=full]').setAttribute('aria-pressed', on) },
  pop_amb: () => { const m = $('#mamb'), b = $('[data-do=pop_amb]').getBoundingClientRect(), c = $('.centro').getBoundingClientRect(); m.hidden = !m.hidden; m.style.left = b.left - c.left + 'px'; m.style.top = b.bottom - c.top + 4 + 'px' },
  env: id => { amb = id; $('#mamb').hidden = true; $('#amb').textContent = AMB.find(a => a[0] === id)[1]; refresh() },
  'tog-l': () => { app.classList.toggle('L'); $('[data-do=tog-l]').setAttribute('aria-expanded', app.classList.contains('L')) }, 'tog-r': () => app.classList.toggle('R'), wip: () => go('wip'), here: () => go('branch', S.head),
  zi: () => graph.zoomBy(1), zo: () => graph.zoomBy(-1), fora: () => say('Este protótipo cobre só a tela de Git'),
}
app.addEventListener('click', e => {
  const t = s => e.target.closest(s); let x
  if (x = t('[data-do]')) { e.preventDefault(); return A[x.dataset.do](x.dataset.id) }
  if (x = t('[data-diff]')) { S.diff = x.dataset.diff; if (innerWidth < 760) app.classList.remove('R'); return render() }
  if (x = t('[data-shut]')) { S.shut[x.dataset.shut] = !S.shut[x.dataset.shut]; return render() }
  if (x = t('[data-ctx]')) return go(x.dataset.ctx, x.dataset.id)
  if (x = t('[data-view]')) { view = x.dataset.view; app.classList.add('L'); render() }
})
app.addEventListener('input', e => {
  if (e.target.id === 'msg') { S.msg = e.target.value; $('[data-do=commit].pri').disabled = !S.msg.trim() || !S.files.some(f => f.on) }
  if (e.target.id === 'q') { q = e.target.value.trim(); view = 'git'; graph.setQuery(q); render() }
})
app.addEventListener('change', e => {
  if (e.target.id === 'all') { S.files.forEach(f => { f.on = e.target.checked }); render() }
  if (e.target.dataset.stage) { S.files.find(f => f.path === e.target.dataset.stage).on = e.target.checked; render() }
})
graph.addEventListener('graph-select', e => { if (!quiet) go(e.detail.sha === 'WIP' ? 'wip' : 'commit', e.detail.sha, false) })
graph.addEventListener('graph-action', e => { const d = e.detail; (A[d.action] || A.fora)(d.ref || d.sha) })
new ResizeObserver(chart).observe($('#R'))
const start = d => {
  S = d?.S || novo(); feed()
  app.classList.toggle('L', qs.get('lista') ? qs.get('lista') === 'aberta' : !estreito()); app.classList.add('R')
  $('#mamb').innerHTML = AMB.map(([id, n]) => `<button role="menuitemradio" data-do="env" data-id="${id}">${n}</button>`).join('')
  render()
  if (qs.has('diff')) { S.diff = S.files[0].path; render() }
  if (qs.has('commit')) { go('commit', S.commits[2].sha) }
  if (qs.has('pr')) { go('pr', 5) }
  if (qs.has('full')) A.full()
  if (qs.has('amb')) A.pop_amb()
  if (qs.has('mais')) setTimeout(() => { const i = graph.commits.findIndex(c => (c.refs || []).length > 1 && c.refs.some(r => r.name === 'sprint-4')); graph.select(graph.commits[i].sha); graph._refs(i) }, 300)
  if (qs.has('confirmar')) { go('branch', 'feat/cupons'); const d = $('#conf'); d.showModal() }
}
const T = await (await fetch('temas.json')).json(), c = T[qs.get('tema') || 'IGNIS']
for (const [k, v] of Object.entries(c)) document.documentElement.style.setProperty('--' + k.replace(/([a-z])([A-Z0-9])/g, '$1-$2').toLowerCase(), v)
document.documentElement.style.colorScheme = qs.get('tema')?.startsWith('Claro') ? 'light' : 'dark'
await Promise.all(['13px "IGNIS Texto"', '700 13px "IGNIS Texto"'].map(f => document.fonts.load(f, 'a1')))
start()
