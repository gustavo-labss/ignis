# Icarus

Editor de código minimalista, para macOS e Windows, para quem trabalha com Git e com o Claude Code. Feito com Tauri (Rust) e React.

![Editor do Icarus: arquivos à esquerda, código no meio e painel do Git à direita](docs/fotos/editor.png)

<sub>As fotos usam um projeto de exemplo ("loja-api") com dados fictícios.</sub>

## Como a tela é organizada

| Coluna | O que tem |
| --- | --- |
| Esquerda | Arquivos da pasta aberta |
| Meio | Editor, Terminais, Grafo, Kanban ou Anotações |
| Direita | Git ou Claude |

## O que já funciona

### Arquivos e editor

- Árvore de arquivos que se atualiza sozinha quando algo muda no disco (inclusive quando um agente cria ou edita arquivos), com as cores do Git.
- Abas, realce de sintaxe e salvamento com `Cmd+S` (`Ctrl+S` no Windows).
- Aviso antes de perder texto não salvo.

### Git

- Commit dos arquivos escolhidos e envio (push) pela tela, com confirmação antes de cada um.
- Status, branches, histórico e diff da worktree ou do arquivo aberto.
- Histórico em árvore, com uma linha para cada branch.
- Pasta com vários repositórios dentro (ex.: `back` e `front`): o Icarus os encontra e você escolhe qual ver.
- Aba Grafo com três visões: Branches (o ambiente dev, release ou main no meio e as filhas dos lados), PRs e Worktrees, com busca, filtro e limites para repositórios grandes.
- Pull requests do GitHub (pelo `gh`) e do Azure DevOps (os concluídos, lidos do histórico, sem login), com link para abrir no navegador.

![Histórico do Git em árvore, no painel da direita](docs/fotos/historico.png)

### Worktrees

- Lista das worktrees (cópias de trabalho do mesmo repositório) e criação de uma nova pela tela. Clicar numa worktree abre o PR dela no navegador.

![Lista de worktrees](docs/fotos/worktrees.png)

### Terminais com o Claude Code

- Terminais dentro do app: com o Claude Code, escolhendo o modelo ao abrir, ou um terminal simples. Podem abrir na própria janela ou numa janela só de terminais; ao fechá-la, eles continuam na principal.

![Tela de terminais](docs/fotos/terminais.png)

### Painel do Claude

- Quanto resta da sessão e da semana do plano, com gráficos de 24 horas e de 7 dias.
- Monta uma pergunta com o arquivo aberto e o diff, e copia o texto para colar no terminal.

![Painel de uso do Claude](docs/fotos/claude.png)

### Kanban e Anotações

- **Kanban** das tarefas de código: A fazer, Fazendo, Em revisão e Concluído, com tipo, descrição e branch. Dá para arquivar e excluir tarefas.
- **Anotações**: a daily (Ontem, Hoje e Impedimentos, um arquivo por dia) e as suas anotações livres, que podem ser arquivadas ou excluídas.

O kanban e as dailies ficam em `.icarus/`, dentro do projeto aberto. Faça commit dessa pasta para levá-los de um computador para o outro. Num repositório público eles ficam visíveis para todos; para manter só na sua máquina, ponha `.icarus/` no `.gitignore`.

As anotações pessoais não entram no projeto: ficam em `~/.config/minicode/notas`, só no computador em que foram escritas, e aparecem em qualquer projeto aberto.

### Temas

- Três temas prontos: Dracula (padrão), Icarus Grafite e Nord.
- Dá para duplicar, editar as cores, importar e exportar em JSON.

![Tela de temas](docs/fotos/temas.png)

### Atalhos

| Atalho | O que faz |
| --- | --- |
| `Cmd+S` | Salva o arquivo aberto |
| `Cmd+Shift+P` | Abre a lista de comandos |
| `` Ctrl+` `` | Abre um terminal novo |

![Lista de comandos](docs/fotos/comandos.png)

No Windows, use `Ctrl` no lugar de `Cmd`.

## Em andamento

- Trocar de branch clicando no nome dela, no topo.
- Pesquisa geral (arquivos, texto, comandos, branches e pull requests).
- Caminho do arquivo no topo do editor.
- Nova página do Grafo, com a mesma árvore do Histórico.

## Limites da versão atual

- Sem pull, merge ou troca de branch pela tela.
- Arquivos acima de 2 MB não abrem no editor.
- Sem pesquisa no projeto.

## Requisitos

- Node.js 20+ e npm
- Rust (via [rustup](https://rustup.rs))
- No macOS: Xcode Command Line Tools (`xcode-select --install`)
- No Windows: [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) e [Git](https://git-scm.com)
- Opcional: `gh` logado (`gh auth login`) para ver os pull requests
- Opcional: Claude Code instalado (`~/.local/bin/claude` ou no PATH) para abrir terminais com o Claude

## Rodar em desenvolvimento

```bash
npm install
npm run tauri dev
```

## Gerar o app

```bash
npm run tauri build
```

O instalador fica em `src-tauri/target/release/bundle/`.

O GitHub Actions também gera os dois instaladores a cada push na `main` e em cada pull request. Uma tag como `v0.2.0` os publica em Releases.

## Filosofia

Cada função nova precisa responder: "isso é essencial para o fluxo de código ou é ruído?". Se for ruído, fica de fora.

## Licença

Ainda não definida.
