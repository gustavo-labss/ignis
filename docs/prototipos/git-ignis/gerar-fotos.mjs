// Gera as fotos do desenho (mock) e as do protótipo (comparar). Uso: node gerar-fotos.mjs
// Precisa de Node 22+ e do Google Chrome. Sobe um servidor local só enquanto roda.
import { spawn } from 'node:child_process'
import http from 'node:http'
import fs from 'node:fs'
import os from 'node:os'
import path from 'node:path'
const aqui = path.dirname(new URL(import.meta.url).pathname), raiz = path.resolve(aqui, '../..')
const tipos = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript', '.css': 'text/css', '.json': 'application/json', '.webp': 'image/webp', '.ttf': 'font/ttf' }
const srv = http.createServer((q, r) => { const f = path.join(raiz, decodeURIComponent(q.url.split('?')[0])); if (!f.startsWith(raiz) || !fs.existsSync(f)) { r.statusCode = 404; return r.end() } r.setHeader('content-type', tipos[path.extname(f)] || 'application/octet-stream'); fs.createReadStream(f).pipe(r) })
await new Promise(ok => srv.listen(0, '127.0.0.1', ok))
const base = `http://127.0.0.1:${srv.address().port}/git-prototipo/ignis/`
const perfil = fs.mkdtempSync(path.join(os.tmpdir(), 'ignis-fotos-'))
const chrome = spawn('/Applications/Google Chrome.app/Contents/MacOS/Google Chrome', ['--headless=new', '--remote-debugging-port=0', '--user-data-dir=' + perfil, '--no-first-run', '--hide-scrollbars', 'about:blank'])
const wsUrl = await new Promise(ok => chrome.stderr.on('data', d => { const m = /ws:\/\/\S+/.exec(d); if (m) ok(m[0]) }))
const ws = new WebSocket(wsUrl); await new Promise(ok => ws.onopen = ok)
let id = 0; const esp = new Map(), erros = []
ws.onmessage = e => { const m = JSON.parse(e.data); if (m.id) esp.get(m.id)?.(m); else if (m.method === 'Runtime.exceptionThrown') erros.push(m.params.exceptionDetails.exception?.description) }
const cmd = (method, params = {}, sessionId) => new Promise(ok => { esp.set(++id, m => ok(m.result || m.error)); ws.send(JSON.stringify({ id, method, params, sessionId })) })
const { targetId } = await cmd('Target.createTarget', { url: 'about:blank' })
const { sessionId: s } = await cmd('Target.attachToTarget', { targetId, flatten: true })
await cmd('Runtime.enable', {}, s); await cmd('Page.enable', {}, s)
const W = 1440, H = 900
const fotos = [
  ['01-lista-aberta', 'mock/tela.html?lista=aberta', W, H],
  ['02-lista-fechada', 'mock/tela.html?lista=fechada', W, H],
  ['03-diff-no-centro', 'mock/tela.html?lista=aberta&diff', W, H],
  ['04-detalhe-commit', 'mock/tela.html?lista=aberta&commit', W, H],
  ['05-detalhe-pr', 'mock/tela.html?lista=aberta&pr', W, H],
  ['06-pr-azure', 'mock/tela.html?lista=aberta&pr&azure', W, H],
  ['07-mais-etiquetas', 'mock/tela.html?lista=fechada&mais', W, H],
  ['08-ambientes', 'mock/tela.html?lista=aberta&amb', W, H],
  ['09-confirmar', 'mock/tela.html?lista=aberta&confirmar', W, H],
  ['10-tela-cheia', 'mock/tela.html?lista=aberta&full', W, H],
  ['11-largo-1920', 'mock/tela.html', 1920, 1080],
  ['12-janela-1280-fechada', 'mock/tela.html', 1280, 820],
  ['13-janela-1280-lista-por-cima', 'mock/tela.html?lista=aberta', 1280, 820],
  ['14-janela-900', 'mock/tela.html', 900, 560],
  ['15-tema-claro', 'mock/tela.html?lista=aberta&tema=Claro%20(exemplo)', W, H],
  ['16-tema-nord', 'mock/tela.html?lista=aberta&tema=Nord', W, H],
  ['17-janela-1100', 'mock/tela.html', 1100, 700],
  ['P01-prototipo-1440x900', 'comparar/index.html', W, H],
  ['P02-prototipo-1100x700', 'comparar/index.html', 1100, 700],
  ['P03-prototipo-900x560', 'comparar/index.html', 900, 560],
]
for (const [nome, url, w, h] of fotos) {
  await cmd('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s)
  await cmd('Page.navigate', { url: base + url }, s)
  await new Promise(ok => setTimeout(ok, 900))
  const m = await cmd('Runtime.evaluate', { returnByValue: true, expression: `(() => { const c = document.querySelector('.centro'), g = document.querySelector('ignis-git-graph'); if (!c) return null; const corta = [...document.querySelectorAll('.bt .nm, .bt span, #L .nm, #L .row, .bt, dt, #R h2'), ...g.shadowRoot.querySelectorAll('.ref, .row span, .head span')].filter(e => e.offsetParent && e.scrollWidth > e.clientWidth + 1).map(e => (e.className || e.tagName) + ':' + e.textContent.trim().slice(0, 30)); return { centro: c.clientWidth, grafo: g.clientWidth, fonte: document.fonts.check('13px "IGNIS Texto"'), cortado: [...new Set(corta)].slice(0, 12) } })()` }, s)
  const { data } = await cmd('Page.captureScreenshot', { format: 'png' }, s)
  fs.writeFileSync(path.join(aqui, 'fotos', nome + '.png'), Buffer.from(data, 'base64'))
  console.log(nome, JSON.stringify(m.result?.value))
}
console.log('erros:', erros.length, erros.slice(0, 3))
chrome.kill(); srv.close(); ws.close()
setTimeout(() => { fs.rmSync(perfil, { recursive: true, force: true }); process.exit(0) }, 500)
