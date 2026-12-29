// Dados de exemplo, todos inventados (loja fictícia). Mesma forma do protótipo.
const h = 60, G = 'Ana Lima', C = 'Bruno Reis'
export const hash = s => { let o = '', n = 7; for (let k = 0; k < 40; k++) { for (const c of s + k) n = (n * 31 + c.charCodeAt(0)) >>> 0; o += (n >>> 9 & 15).toString(16) } return o }
const log = [
  ['g1', 'g2', G, 25, 'feat: carrinho em uma tela'],
  ['f1', 'f2', C, 1.5 * h, 'test: total depois de tirar um item'],
  ['g2', 'm1', G, 3 * h, 'refactor: junta resumo e pagamento'],
  ['m1', 'm2', C, 7 * h, 'feat: conta do cliente com email e senha (0.7.0)'],
  ['f2', 'm3', G, 7.5 * h, 'fix: frete zerado no checkout'],
  ['m2', 'm3', C, 8 * h, 'feat: vitrine nova'],
  ['m3', 'm4', C, 8.5 * h, 'feat: busca de produtos'],
  ['m4', 'm5', C, 9 * h, 'feat: filtro por categoria'],
  ['m5', 'm6', C, 10 * h, 'feat: lista de desejos'],
  ['m6', 'm7 o1', C, 10.2 * h, 'Junta os cupons de desconto'],
  ['m7', 'm8 p4', C, 10.4 * h, "Merge remote-tracking branch 'origin/main'"],
  ['m8', 'm9', C, 10.6 * h, 'feat: avaliação de produtos'],
  ['p4', 'p1 b1', G, 11 * h, 'Merge pull request #4 from feat/aviso-estoque'],
  ['b1', 'p1', G, 11.1 * h, 'feat: avisa quando o produto voltar ao estoque'],
  ['o1', 'p1', G, 11.2 * h, 'feat: cupons de desconto no carrinho'],
  ['p1', 'v1 m9', G, 11.4 * h, 'Merge pull request #1 from sprint-4'],
  ['m9', 'm10 p2', C, 11.6 * h, "Merge remote-tracking branch 'origin/sprint-4' into painel-de-pedidos"],
  ['m10', 'm11', C, 11.8 * h, 'feat: galeria com zoom'],
  ['p2', 'v1 m11', G, 12 * h, 'Merge pull request #2 from painel-de-pedidos'],
  ['m11', 'm12', C, 13 * h, 'feat: painel de pedidos'],
  ['m12', 'v1', C, 20 * h, 'fix: CEP com traço'],
  ['v1', 'v2 a1', G, 72 * h, 'Junta os ajustes da sprint 3'],
  ['v2', 'v3', G, 120 * h, 'feat: comparar produtos lado a lado'],
  ['a1', 'v3', G, 122 * h, 'fix: aviso de cookies opaco'],
  ['v3', 'v4', G, 140 * h, 'feat: abas da conta'],
  ['v4', '', G, 168 * h, 'chore: início do projeto']]
const b = (name, local, remote = local) => ({ name, local: local && hash(local), remote: remote && hash(remote) })
const f = (path, add, del, st = 'M') => ({ path, add, del, st })
export const prFiles = { 4: [f('.github/workflows/build.yml', 21, 1), f('README.md', 4, 0), f('src/api/estoque.ts', 118, 0, 'A'), f('src/api/rotas.ts', 4, 0), f('src/App.tsx', 2, 0), f('src/AvisoEstoque.tsx', 41, 0, 'A')] }
const pool = [f('src/App.tsx', 18, 6), f('src/componentes/Vitrine.tsx', 64, 22), f('src/telas/Pagamento.tsx', 37, 9), f('src/api/rotas.ts', 12, 3), f('src/api/pedidos.ts', 88, 14), f('src/estilos/base.css', 26, 31), f('README.md', 7, 1), f('src/api/cupons.ts', 53, 0, 'A')]
/** Arquivos de um commit: fixos por SHA. */
export const filesOf = sha => { if (sha === hash('b1')) return prFiles[4]; const n = parseInt(sha.slice(0, 6), 16), k = 1 + n % 4; return Array.from({ length: k }, (_, i) => pool[(n + i * 3) % pool.length]).filter((x, i, a) => a.indexOf(x) === i) }
export const novo = () => ({
  commits: log.map(([id, p, author, m, message]) => ({ sha: hash(id), parents: p ? p.split(' ').map(hash) : [], author, date: new Date(Date.now() - m * 6e4).toISOString(), message })),
  head: 'feat/carrinho',
  branches: [b('main', 'm1'), b('feat/carrinho', 'g1', 'g2'), b('fix/frete-zerado', null, 'f1'), b('feat/aviso-estoque', null, 'b1'), b('feat/cupons', 'o1'), b('develop', 'm3'), b('release', 'm5'), b('sprint-4', null, 'm9'), b('painel-de-pedidos', null, 'm9'), b('sprint-3-visual', null, 'v2'), b('sprint-3-ajustes', null, 'a1')],
  tags: [{ name: 'v0.7.0', sha: hash('m1') }, { name: 'v0.2.0', sha: hash('p2') }],
  prs: [{ n: 5, t: 'fix: frete zerado no checkout', from: 'fix/frete-zerado', to: 'main', by: 'ana-lima', open: true }, { n: 4, t: 'feat: avisa quando o produto voltar ao estoque', from: 'feat/aviso-estoque', to: 'main', by: 'ana-lima' }, { n: 3, t: 'feat: agentes do Claude orquestram outros terminais', from: 'feat/cupons', to: 'main', by: 'ana-lima' }, { n: 2, t: 'Painel de pedidos e filtro por data', from: 'painel-de-pedidos', to: 'sprint-4', by: 'ana-lima' }, { n: 1, t: 'Novo visual da loja e README com fotos', from: 'sprint-4', to: 'main', by: 'ana-lima' }],
  worktrees: [{ name: 'loja-exemplo', path: '~/exemplos/loja-exemplo', main: true }, { name: 'loja-frete', path: '~/exemplos/loja-frete', branch: 'fix/frete-zerado', busy: true }],
  stashes: [{ name: 'Teste de cores do botão', files: [f('src/estilos/loja.css', 19, 4)] }],
  files: [{ ...f('src/telas/Carrinho.tsx', 86, 41), on: true }, { ...f('src/componentes/Resumo.tsx', 212, 0, 'A'), on: true }, f('src/estilos/loja.css', 34, 58), f('README.md', 6, 2)],
  msg: '', ctx: { k: 'wip' }, shut: { tags: true, stash: true }, seq: 1,
})
/** Trecho de diff por tipo de arquivo. Linha começa com espaço, + ou -. */
export const trecho = path => ({
  tsx: ` export function Carrinho({ repo }: Props) {
-  const [aba, setAba] = useState('branches')
-  const [lado, setLado] = useState('historico')
+  const [selecao, setSelecao] = useState<Selecao>({ tipo: 'alteracoes' })
   const dados = useCarrinho(loja)
 
   return (
-    <Abas valor={aba} onTroca={setAba}>
-      <Itens /> <Frete /> <Cupom />
-    </Abas>
+    <Moldura>
+      <ListaDeItens dados={dados} onEscolhe={setSelecao} />
+      <Resumo dados={dados} selecao={selecao} />
+      <Detalhe selecao={selecao} />
+    </Moldura>
   )
 }`,
  css: ` .loja {
   display: grid;
-  grid-template-columns: 1fr 296px;
+  grid-template-columns: var(--lado) minmax(0, 1fr) var(--detalhe);
 }
-.aba { height: 30px; font-size: 14px }
-.botao { height: 34px }
+.controle { height: var(--h); font-size: var(--texto) }`,
  rs: ` #[tauri::command]
+pub async fn estoque_novo(app: AppHandle) -> Result<Option<String>, String> {
+    let atual = app.package_info().version.to_string();
+    let main = git::versao_da_main().await.map_err(|e| e.to_string())?;
+    Ok((main != atual).then_some(main))
+}
 
 pub fn registrar(app: &mut App) {`,
  yml: ` jobs:
   build:
-    runs-on: macos-latest
+    strategy:
+      matrix:
+        os: [macos-latest, windows-latest]
+    runs-on: \${{ matrix.os }}`,
  md: ` ## Carrinho
 
-As telas ficam em Itens, Frete e Pagamento.
+Tudo fica em uma tela: itens, resumo e total.
 `,
  ts: ` export type Cupom = { codigo: string; valor: number }
+export type Pedido = { id: string; cupons: Cupom[] }
+
+export const criarPedido = (id: string, cupons: Cupom[]): Pedido => ({ id, cupons })`,
}[path.split('.').pop()] || ' ')
