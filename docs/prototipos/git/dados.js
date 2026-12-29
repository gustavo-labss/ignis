// Dados de exemplo. Branches, PRs #1 a #4 e boa parte dos commits vêm dos prints da IDE.
const h = 60, G = 'Gustvex', C = 'Claude'
export const hash = s => { let o = '', n = 7; for (let k = 0; k < 40; k++) { for (const c of s + k) n = (n * 31 + c.charCodeAt(0)) >>> 0; o += (n >>> 9 & 15).toString(16) } return o }
const log = [
  ['g1', 'g2', G, 25, 'feat: painel único de Git'],
  ['f1', 'f2', C, 1.5 * h, 'test: foco depois de trocar de aba'],
  ['g2', 'm1', G, 3 * h, 'refactor: junta status, histórico e diff'],
  ['m1', 'm2', C, 7 * h, 'feat: conta com email e senha e sincronização entre computadores (0.7.0)'],
  ['f2', 'm3', G, 7.5 * h, 'fix: foco volta ao terminal'],
  ['m2', 'm3', C, 8 * h, 'feat: moldura única'],
  ['m3', 'm4', C, 8.5 * h, 'feat: conversa com os bots'],
  ['m4', 'm5', C, 9 * h, 'feat: barra de contexto'],
  ['m5', 'm6', C, 10 * h, 'feat: equipes de bots'],
  ['m6', 'm7 o1', C, 10.2 * h, 'Junta a orquestração de terminais'],
  ['m7', 'm8 p4', C, 10.4 * h, "Merge remote-tracking branch 'origin/main'"],
  ['m8', 'm9', C, 10.6 * h, 'feat: bots com função'],
  ['p4', 'p1 b1', G, 11 * h, 'Merge pull request #4 from feat/botao-atualizar'],
  ['b1', 'p1', G, 11.1 * h, 'feat: botão Atualizar quando há versão nova na main'],
  ['o1', 'p1', G, 11.2 * h, 'feat: agentes do Claude orquestram outros terminais pelo comando term'],
  ['p1', 'v1 m9', G, 11.4 * h, 'Merge pull request #1 from sprint-4'],
  ['m9', 'm10 p2', C, 11.6 * h, "Merge remote-tracking branch 'origin/sprint-4' into windows-kanban-daily-bot"],
  ['m10', 'm11', C, 11.8 * h, 'feat: grafo em árvore com zoom'],
  ['p2', 'v1 m11', G, 12 * h, 'Merge pull request #2 from windows-kanban-daily-bot'],
  ['m11', 'm12', C, 13 * h, 'feat: Kanban e daily pelo bot'],
  ['m12', 'v1', C, 20 * h, 'fix: caminhos do Windows no terminal'],
  ['v1', 'v2 a1', G, 72 * h, 'Junta os ajustes da sprint 3'],
  ['v2', 'v3', G, 120 * h, 'feat: terminais lado a lado, seletor com 4 opções e terminal comum'],
  ['a1', 'v3', G, 122 * h, 'fix: popover de ajuda opaco'],
  ['v3', 'v4', G, 140 * h, 'feat: abas do editor'],
  ['v4', '', G, 168 * h, 'chore: início do projeto']]
const b = (name, local, remote = local) => ({ name, local: local && hash(local), remote: remote && hash(remote) })
const f = (path, add, del, st = 'M') => ({ path, add, del, st })
export const prFiles = { 4: [f('.github/workflows/build.yml', 21, 1), f('README.md', 4, 0), f('src-tauri/src/atualizar.rs', 118, 0, 'A'), f('src-tauri/src/lib.rs', 4, 0), f('src/App.tsx', 2, 0), f('src/BotaoAtualizar.tsx', 41, 0, 'A')] }
const pool = [f('src/App.tsx', 18, 6), f('src/componentes/Moldura.tsx', 64, 22), f('src/telas/Terminal.tsx', 37, 9), f('src-tauri/src/lib.rs', 12, 3), f('src-tauri/src/git.rs', 88, 14), f('src/estilos/base.css', 26, 31), f('README.md', 7, 1), f('src/bots/equipe.ts', 53, 0, 'A')]
/** Arquivos de um commit: fixos por SHA. */
export const filesOf = sha => { if (sha === hash('b1')) return prFiles[4]; const n = parseInt(sha.slice(0, 6), 16), k = 1 + n % 4; return Array.from({ length: k }, (_, i) => pool[(n + i * 3) % pool.length]).filter((x, i, a) => a.indexOf(x) === i) }
export const novo = () => ({
  commits: log.map(([id, p, author, m, message]) => ({ sha: hash(id), parents: p ? p.split(' ').map(hash) : [], author, date: new Date(Date.now() - m * 6e4).toISOString(), message })),
  head: 'feat/tela-git',
  branches: [b('main', 'm1'), b('feat/tela-git', 'g1', 'g2'), b('fix/foco-terminal', null, 'f1'), b('feat/botao-atualizar', null, 'b1'), b('feat/orquestracao-terminais', null, 'o1'), b('sprint-4', null, 'm9'), b('windows-kanban-daily-bot', null, 'm9'), b('sprint-3-visual', null, 'v2'), b('sprint-3-ajustes', null, 'a1')],
  tags: [{ name: 'v0.7.0', sha: hash('m1') }, { name: 'v0.2.0', sha: hash('p2') }],
  prs: [{ n: 5, t: 'fix: foco volta ao terminal', from: 'fix/foco-terminal', to: 'main', by: 'gustvex', open: true }, { n: 4, t: 'feat: botão Atualizar quando há versão nova na main', from: 'feat/botao-atualizar', to: 'main', by: 'gustvex' }, { n: 3, t: 'feat: agentes do Claude orquestram outros terminais', from: 'feat/orquestracao-terminais', to: 'main', by: 'gustvex' }, { n: 2, t: 'Windows, grafo por ambiente, terminais em janela e Kanban', from: 'windows-kanban-daily-bot', to: 'sprint-4', by: 'gustvex' }, { n: 1, t: 'Novo visual, Git, terminais e README com fotos', from: 'sprint-4', to: 'main', by: 'gustvex' }],
  worktrees: [{ name: 'ignis', path: '~/projetos/ignis', main: true }, { name: 'ignis-foco', path: '~/projetos/ignis-foco', branch: 'fix/foco-terminal', busy: true }],
  stashes: [{ name: 'Teste de cores do grafo', files: [f('src/estilos/git.css', 19, 4)] }],
  files: [{ ...f('src/telas/Git.tsx', 86, 41), on: true }, { ...f('src/componentes/Grafo.tsx', 212, 0, 'A'), on: true }, f('src/estilos/git.css', 34, 58), f('README.md', 6, 2)],
  msg: '', ctx: { k: 'wip' }, shut: { tags: true, stash: true }, seq: 1,
})
/** Trecho de diff por tipo de arquivo. Linha começa com espaço, + ou -. */
export const trecho = path => ({
  tsx: ` export function TelaGit({ repo }: Props) {
-  const [aba, setAba] = useState('branches')
-  const [lado, setLado] = useState('historico')
+  const [selecao, setSelecao] = useState<Selecao>({ tipo: 'alteracoes' })
   const dados = useGit(repo)
 
   return (
-    <Abas valor={aba} onTroca={setAba}>
-      <Branches /> <Prs /> <Worktrees />
-    </Abas>
+    <Moldura>
+      <ListaGit dados={dados} onEscolhe={setSelecao} />
+      <Grafo dados={dados} selecao={selecao} />
+      <Detalhe selecao={selecao} />
+    </Moldura>
   )
 }`,
  css: ` .git {
   display: grid;
-  grid-template-columns: 1fr 296px;
+  grid-template-columns: var(--lado) minmax(0, 1fr) var(--detalhe);
 }
-.aba { height: 30px; font-size: 14px }
-.botao { height: 34px }
+.controle { height: var(--h); font-size: var(--texto) }`,
  rs: ` #[tauri::command]
+pub async fn versao_nova(app: AppHandle) -> Result<Option<String>, String> {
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
  md: ` ## Git
 
-As telas ficam em Branches, PRs, Worktrees, Status, Histórico e Diff.
+Tudo fica em uma tela: lista, grafo e detalhe.
 `,
  ts: ` export type Bot = { nome: string; funcao: string }
+export type Equipe = { nome: string; bots: Bot[] }
+
+export const criarEquipe = (nome: string, bots: Bot[]): Equipe => ({ nome, bots })`,
}[path.split('.').pop()] || ' ')
