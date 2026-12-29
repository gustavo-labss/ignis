# Tela de Git do IGNIS: especificação para os Devs

Desenho montado em `mock/`, fotos em `fotos/` (dados inventados). Só desenho: nada foi mudado no app.

## 0. Como ler

- **Dentro da tela de Git** (centro e Detalhe): medidas, grafo e funções do protótipo (`../arquivos/`).
- **Tudo em volta** (menus com disco azul e curva, colunas, barra de baixo, confirmações): igual à 0.7.0. O `mock/tela.html` só imita essa parte para a foto; no app, não se mexe nela.
- **Letra:** GFS Neohellenic com algarismos da Commissioner. Código e SHA em Menlo.
- O CSS e o JS de `mock/` servem de referência de valores. Não são código para colar inteiro no app.

Para abrir: `node gerar-fotos.mjs` refaz todas as fotos (sobe e fecha o próprio servidor).

## 1. Cores

Copie o bloco de `mock/tema-git.css`, aplicado em `.git-tela` (centro) e `.git-detalhe` (coluna direita). Nenhuma chave nova em `TOKENS`.

| Protótipo | No IGNIS |
|---|---|
| `--frame` | `--bg-2` |
| `--panel`, `--ig` | `--bg-1` |
| `--up` | `--bg-3` |
| `--line` | `color-mix(in srgb, var(--border) 70%, var(--bg-1))` |
| `--ink` | `--text` |
| `--dim` | `--text-muted` |
| `--ac` | `--accent` |
| `--ok` | `--success` |
| `--del` | `--error` |
| `--ignis-bg` | `--bg-1` |
| `--ignis-panel`, `--ignis-dialog` (#262829) | `--bg-2` |
| `--ignis-ink` / `-dim` / `-line` / `-accent` | `--ink` / `--dim` / `--line` / `--ac` |
| `--ignis-lane-0` a `-5` | `--lane-0` a `--lane-5` |
| `--ignis-lane-6` | `color-mix(in srgb, var(--lane-3) 50%, var(--lane-5))` |
| `--ignis-lane-7` | `color-mix(in srgb, var(--lane-2) 45%, var(--text-muted))` |

Cores fixas:

| Cor fixa | Onde | No IGNIS |
|---|---|---|
| `#fff` | iniciais no nó, anel do commit escolhido | `--text-strong` |
| `#08111f` | texto da etiqueta da branch atual | `--bg-1` |
| `#0b1626` | botão principal, contadores | `--on-accent` |
| `#0d1a2e` | ícone no disco do menu | `--on-accent` (já é assim na 0.7.0) |
| `#383b3e` | botão com o mouse em cima | `color-mix(in srgb, var(--text) 8%, var(--bg-3))` |
| `#6ea6fc` | botão principal com o mouse | `color-mix(in srgb, var(--accent) 85%, var(--text-strong))` |
| `#33363b` | linha escolhida | `--bg-3` |
| `#8db8fc` | texto da linha escolhida, links | `color-mix(in srgb, var(--accent) 55%, var(--text-strong))` |
| `#7d8086` | número de linha do diff | `--text-muted` |
| `#81c99524` / `#ee8d7624` | fundo de linha que entrou / saiu | `--success` / `--error` a 14% |
| `#000a` | fundo atrás de confirmação | o da confirmação do app |
| `#0008`, `#0009` | sombras | `0 8px 24px rgba(0,0,0,.3)` |
| `#17181a` | texto do aviso (toast) | usar o aviso que o app já tem |

### Tema claro

Todos os temas prontos são escuros. Claro só existe como tema criado pela pessoa, e a tela acompanha sozinha, porque tudo sai das variáveis. `colorScheme` precisa seguir o tema (não fixar `dark` no CSS, como o protótipo faz). Exemplo em `fotos/15-tema-claro.png`: bg0 #e8ecf3, bg1 #fff, bg2 #f3f5f9, bg3 #e6ebf4, border #c9d2e3, textStrong #0b1220, text #1d2738, textMuted #56637a, accent #1d5fd1, success #137a5c, warning #8a5a00, error #b8324f, trilhas #1d5fd1, #137a5c, #8a5a00, #6d42c2, #0b7285, #b8324f.

### Contraste medido (mínimo para texto: 4,5)

| Tema | Texto | Apagado | Apagado em bg2 | Item escolhido | Botão principal | Etiqueta (pior) | Etiqueta atual (pior) | +linhas | -linhas |
|---|---|---|---|---|---|---|---|---|---|
| IGNIS | 16,9 | 7,9 | 7,5 | 9,9 | 7,1 | 10,6 | 7,8 | 11,0 | 7,9 |
| VS Code | 10,3 | 6,1 | 5,1 | 6,5 | 5,8 | 5,7 | 5,4 | 8,2 | 6,7 |
| Dracula Dark | 18,6 | 7,9 | 7,1 | 9,2 | 7,3 | 10,2 | 7,3 | 14,4 | 6,3 |
| Oceano | 15,9 | 9,4 | 8,1 | 7,4 | 7,9 | 9,8 | 8,7 | 11,6 | 8,7 |
| IGNIS Grafite | 10,4 | 5,9 | 5,1 | 11,5 | 14,6 | 6,4 | 6,5 | 7,0 | 6,4 |
| Dracula | 13,4 | 5,7 | 4,9 | 6,8 | 7,3 | 6,7 | 5,2 | 10,4 | 4,5 |
| Nord | 9,2 | 5,5 | **4,4** | 5,6 | 8,9 | 5,5 | **4,4** | 6,1 | 4,5 |
| Claro (exemplo) | 15,0 | 6,1 | 5,6 | 8,8 | 5,8 | 10,6 | 5,3 | 5,3 | 5,8 |

Nord fica 0,1 abaixo em dois casos (cores do próprio tema). Em Grafite, Nord e Oceano as trilhas 6 e 7 se parecem com outras; o nome na etiqueta continua distinguindo.

## 2. Letra

`mock/letra.css` tem as três regras. Os arquivos estão em `ignis-design/fontes/` (com OFL) e vão embutidos no app.

- Texto: GFS Neohellenic, `size-adjust: 106%`. Algarismos (U+30 a 39): Commissioner, `size-adjust: 89%`.
- Os tamanhos continuam 13, 12 e 15 px. Nenhuma medida muda.
- Calibrado pela largura contra a letra do sistema do Mac. A minúscula fica um pouco mais baixa (cerca de 9%); o QA deve olhar a leitura em 12 px.
- Conferido nas fotos: barra, lista, etiquetas, colunas e contadores cabem. Títulos longos de PR cortam com reticências (também no protótipo), e o nome completo vai no `title`.
- A letra entra em commit separado (regra do plano), então a tela precisa funcionar com as duas.

## 3. Lugar de cada parte

```
| menu de cima (0.7.0)                                                          |
| lado | Arquivos | 10 | barra                              | 10 | Detalhe | lado |
|      | (app)    |    | lista 248 | grafo ou diff          |    | aba Git |      |
| barra de baixo (0.7.0)                                                        |
```

- **Colunas do app:** as de hoje, sem mudança (Arquivos mín. 200, direita mín. 260, centro mín. 400, divisores 10). Sem largura salva, a direita na aba Git abre com 316.
- **Detalhe:** substitui o menu Status / Histórico / Diff. Abre em Alterações, mesmo com código no centro.
- **Centro, aba do grafo:** barra, lista recolhível e grafo. Substitui Branches / PRs / Worktrees.
- **Lista:** botão de 32 px no começo da barra (`aria-expanded`). O botão da lateral esquerda continua abrindo só os Arquivos.
- **Diff:** toma o lugar do grafo; lista e barra ficam. "Grafo" ou Esc volta; "Próximo" passa ao arquivo seguinte; o zoom some.

### Medidas

| Item | px |
|---|---|
| Botão, campo, linha da lista, linha do grafo | 32 |
| Linha de arquivo | 44 |
| Ícone | 16 |
| Texto / apoio / título do Detalhe | 13 / 12 / 15 |
| Espaços | 8, 12, 16 |
| Cantos dos controles | 8 |
| Lista / Detalhe | 248 / 316 |
| Lista por cima do grafo | 264 |
| Barra: respiro | 12 em cima, 8 dos lados, 10 embaixo, linha de 1 |
| Zoom (altura da linha) | 24, 28, 32, 38, 44 |
| Campo de busca | até 240 (linha única) ou o resto da linha (duas linhas) |
| Menu de etiquetas e de ambiente | mín. 150, respiro 5, itens com canto 5, menu com canto 8 |

Confirmações, avisos e o menu do botão direito usam os componentes do app (`Confirmacao`, aviso de status, `MenuDeContexto`), com a aparência da 0.7.0. A caixa do `mock` vale só pelos textos.

## 4. Larguras: o que recolhe primeiro

Medir o **centro** (`C`), nunca a janela. Usar um envoltório com `container: centro / inline-size`; a grade lista+grafo fica num filho, porque o CSS do contêiner não muda o próprio contêiner.

`G` é a largura do grafo (`C − 248` com a lista encaixada, senão `C`).

Na ordem em que acontece ao estreitar:

| Quando | O que muda |
|---|---|
| C < 1148 | Atualizar, Pull, Push, Branch e Stash viram só ícone (com `title`; o contador do Push fica) |
| G ≤ 900 | somem Autor e SHA |
| C < 760 | barra em duas linhas: (lista, repositório, branch, ambiente) e (ações, busca, tela cheia) |
| C < 680 | a lista sai da grade e abre por cima do grafo, fechada por padrão; fecha ao escolher ou com Esc |
| G < 560 | somem Data e o zoom do componente; Branch/tag passa a 150 (no protótipo é 104: cortava "main" em "m") |
| C < 480 | o botão de ambiente mostra só o valor ("Todos") |
| G < 420 | Branch/tag 104 e etiquetas sem os ícones de computador/nuvem |

Coluna Branch/tag: 230 com G ≥ 900, 170 de 560 a 899, nunca mais que 45% de G.

Valores de referência (Arquivos 280, direita 316): `C = janela − 734`.

| Janela | C | Lista | Colunas |
|---|---|---|---|
| 1920 | 1186 | encaixada | todas, ações com texto |
| 1440 | 706 | encaixada (G 458) | Branch/tag, Grafo, Commit |
| 1280 (padrão do app) | 546 | por cima, fechada | Branch/tag, Grafo, Commit |
| 1100 e 900 | 400 (mínimo) | por cima, fechada | Branch/tag, Grafo, Commit |

Tela cheia em 1440: C 1342, todas as colunas.

## 5. Funções que o protótipo não mostra

| Função | Onde | Como |
|---|---|---|
| Vários repositórios | barra, antes da branch | `RepoSelect` de hoje (com o grupo Worktrees), só com 2 ou mais. Se o grafo não está no centro, vai no topo do Detalhe. Nunca nos dois. Trocar limpa seleção, diff e busca |
| Ambientes | barra, depois da branch: "Ambiente: Todos" | menu com os que existem (Dev, Stage, Homologação, Release, Main, de `ambientes.rs`). Filtra o grafo ao ambiente + main, e também as listas de PRs e Worktrees. Sem nenhum ambiente além da main, o botão não aparece |
| Tela cheia | último ícone da barra | esconde Arquivos e a coluna direita (`aria-pressed`); Esc sai; sai sozinha ao deixar a aba |
| Abrir PR no navegador | rodapé do Detalhe do PR; botão direito na etiqueta e na linha da lista | usa o link que o Rust já entrega |
| PRs do Azure | seção Pull requests, com a nota "Azure: só PRs concluídos" | sem "Mesclar"; "Abrir no navegador" é o botão principal; criar PR abre o navegador |
| Repositório grande | fim do grafo | linha "Carregar mais"; contador do Push e "já está na main" calculados pelo Git, não pelos commits carregados |

Manter os textos atuais de carregando, vazio, pasta sem Git e erro.

### Etiquetas escondidas ("+1")

- É um **botão** (24×24 no mínimo), com `aria-haspopup="menu"`, `aria-expanded` e nome "Mais 1 neste commit: painel-de-pedidos".
- **Clique:** escolhe o commit e abre o menu "Neste commit" com todas as etiquetas, encostado no botão.
- **Teclado:** com o commit escolhido no grafo, seta para a direita abre o menu. O foco vai à primeira; setas andam; Enter abre a branch ou tag no Detalhe; Esc fecha e volta ao grafo. Shift+F10 num item abre as ações dele.
- Fecha ao clicar fora ou rolar.
- No mock, clique, seta para a direita e a lista de etiquetas existem; Shift+F10 dentro do menu fica para o Dev.

### Ajustes de segurança sobre o protótipo

- "Apagar" e "Apagar já juntadas" só valem para cópia local. Sem cópia local, o botão não aparece. main, develop e release nunca entram.
- Confirmar antes de: push, pull, mesclar ou criar PR, apagar branch, limpar, descartar stash, remover worktree, cherry-pick, revert e abrir um commit. Foco inicial em "Cancelar".
- Demais regras (sem forçar, `--ff-only`, conflitos, aviso da IA): seção "Segurança" do `PLANO.md`.

| Ação | Título | Texto | Botão |
|---|---|---|---|
| Push | Enviar 1 commit? | Vai de feat/carrinho para origin/feat/carrinho. | Enviar |
| Pull | Trazer do servidor? | Só avança se não houver commits dos dois lados. | Fazer pull |
| Mesclar PR | Mesclar o PR #5? | fix/frete-zerado entra em main, no servidor. | Mesclar |
| Criar PR | Criar o PR? | Abre um PR de fix/frete-zerado para main, com o título que você escreveu. | Criar PR |
| Apagar branch | Apagar a branch feat/cupons? | Só a cópia neste computador é apagada. A do servidor continua. | Apagar branch |
| Limpar | Apagar 1 branch já juntada? | Lista os nomes. Só as cópias deste computador. | Apagar |
| Descartar stash | Descartar este stash? | As mudanças guardadas nele se perdem. | Descartar |
| Remover worktree | Remover o worktree loja-frete? | A pasta é apagada. A branch continua. | Remover |
| Cherry-pick | Copiar o commit para feat/carrinho? | Cria um commit novo nesta branch. | Cherry-pick |
| Revert | Desfazer este commit? | Cria um commit novo com o contrário. O antigo continua no histórico. | Reverter |
| Abrir commit | Abrir este commit? | Você sai da branch. Para continuar trabalhando, crie uma branch. | Abrir |

## 6. Fotos para o QA comparar

`fotos/P01`, `P02` e `P03` são o protótipo em 1440x900, 1100x700 e 900x560 com os **mesmos dados**. Para os outros estados, servir `ignis-design/git-prototipo/` e abrir `ignis/comparar/index.html`, clicando até o estado.

| # | Estado no app | Desenho | No protótipo |
|---|---|---|---|
| 1 | Lista aberta, Alterações | 01 | P01 |
| 2 | Lista fechada | 02 | botão da lista |
| 3 | Diff no centro | 03 | clicar em Carrinho.tsx |
| 4 | Detalhe de commit | 04 | clicar num commit |
| 5 | Detalhe de PR (GitHub) | 05 | PR #5 |
| 6 | PR do Azure | 06 | não existe |
| 7 | Menu do "+1" | 07 | não existe (só dica ao passar o mouse) |
| 8 | Filtro de ambiente | 08 | não existe |
| 9 | Confirmação | 09 (só o texto) | não existe; comparar com a da 0.7.0 |
| 10 | Tela cheia | 10 | não existe |
| 11 | 1920, todas as colunas | 11 | janela 1920 |
| 12 | 1280, lista fechada e por cima | 12, 13 | janela 1280 |
| 13 | 1100x700 | 17 | P02 |
| 14 | 900x560 | 14 | P03 |
| 15 | Tema claro e Nord | 15, 16 | não existe |

Em cada par conferir: grafo (trilhas, nós, faixa, etiquetas), alturas e colunas, barra, lista, Detalhe, textos. **Esperado diferente:** cores, letra, menus em volta, coluna de Arquivos e os itens desta especificação.

Fotos extras, sem desenho: Detalhe de Branch (com "Commits por dia"), Worktree e Stash; busca; repositório único; pasta sem Git.

## 7. Dúvidas para o Gustavo (os Devs seguem com o padrão acima)

1. **Janela de 1280:** a lista abre por cima do grafo, porque não cabe ao lado. Alternativa: encaixar e recolher os Arquivos sozinho.
2. **Lista dentro do centro:** leitura da equipe; a alternativa é na coluna da esquerda, no lugar dos Arquivos.
3. **900x560:** a coluna direita já sai cortada na 0.7.0 (`fotos/antes/grafo-900x560.png`), e o Detalhe herda o corte (foto 14). Corrigir muda algo fora da tela de Git; não foi mudado.
