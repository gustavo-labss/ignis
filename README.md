# IGNIS

Editor de código minimalista, para macOS e Windows, para quem trabalha com Git e com o Claude Code. Feito com Tauri (Rust) e React.

![Editor do IGNIS: arquivos à esquerda, código no meio e painel do Git à direita](docs/fotos/editor.png)

<sub>As fotos usam um projeto de exemplo ("loja-api") com dados fictícios.</sub>

## Como a tela é organizada

| Coluna | O que tem |
| --- | --- |
| Esquerda | Arquivos da pasta aberta |
| Topo e laterais | Três barras de ícones: o menu principal (em cima ou na lateral, em Configurações > Layout), a da esquerda e a da direita. O que está no menu principal abre no meio; o das laterais abre na coluna daquele lado. Botão direito numa barra adiciona, remove ou manda um item para outra |
| Meio | Editor, Terminais, Grafo, Kanban, Anotações, Bots ou Quadros |
| Direita | Git ou Claude |

## O que já funciona

### Arquivos e editor

- Árvore de arquivos que se atualiza sozinha quando algo muda no disco (inclusive quando um agente cria ou edita arquivos), com as cores do Git.
- Abas, realce de sintaxe e salvamento com `Cmd+S` (`Ctrl+S` no Windows).
- Realce para C#, TypeScript, Java, SCSS, YAML, XML (`.csproj`, `.slnx`) e dezenas de outras linguagens. A codificação do arquivo (UTF-8 com ou sem BOM, UTF-16, ANSI) é mantida ao salvar.
- Autocompletar com palavras da linguagem, trechos prontos, nomes declarados no projeto e palavras dos arquivos abertos. Não entende tipos: não lista os membros de um objeto depois do ponto.
- Verificação de erros a cada salvamento com a ferramenta do próprio projeto (ESLint, TypeScript, compilador do .NET ou Cargo), sublinhada em vermelho. Em TypeScript, JavaScript e JSON, erros de sintaxe aparecem ao digitar.
- Salvamento automático, opcional.
- Aviso antes de perder texto não salvo.

### Outras janelas

- Todo item do menu principal abre numa janela própria: Editor, Terminais, Grafo, Kanban, Anotações, Bots e Quadros. Use o botão da tela, o botão direito no item ou os Comandos.
- O item some do menu enquanto a janela está aberta e volta quando ela fecha, com tudo como estava: terminais, bots e automações não param, e arquivos não salvos continuam abertos.
- O que muda numa janela aparece nas outras. Fechar o IGNIS fecha todas, depois de gravar o que faltava e de perguntar pelos arquivos não salvos.

### Tipos de projeto

O IGNIS reconhece .NET, Node, Rust, Java e Python. O tipo define as pastas geradas que somem da árvore (`bin`, `obj`, `dist`), os nomes do autocompletar, a verificação de erros e os comandos oferecidos ao abrir um terminal. Tudo isso está em [`src-tauri/src/perfis.json`](src-tauri/src/perfis.json), e dá para acrescentar ou substituir tipos em Configurações, Tipos de projeto.

### Git

- Commit dos arquivos escolhidos e envio (push) pela tela, com confirmação antes de cada um.
- Status, histórico e diff da worktree ou do arquivo aberto.
- Histórico em árvore, com uma linha para cada branch.
- Pasta com vários repositórios dentro (ex.: `back` e `front`): o IGNIS os encontra e você escolhe qual ver.
- Aba Grafo em árvore, que rola, arrasta e tem zoom (`Ctrl` e a roda do mouse), com três visões: Branches (o ambiente dev, stage, homologação, release ou main no meio e as filhas dos lados), PRs e Worktrees, com busca, filtro e limites para repositórios grandes.
- Pull requests do GitHub (pelo `gh`) e do Azure DevOps (os concluídos, lidos do histórico, sem login), com link para abrir no navegador.

![Histórico do Git em árvore, no painel da direita](docs/fotos/historico.png)

### Worktrees

- Lista das worktrees (cópias de trabalho do mesmo repositório) e criação de uma nova pela tela. Clicar numa worktree abre o PR dela no navegador.

![Lista de worktrees](docs/fotos/worktrees.png)

### Terminais com o Claude Code

- Terminais dentro do app: com o Claude Code, um terminal simples ou um comando do projeto. Cada terminal novo pergunta modelo, esforço e pasta, só pelo teclado, com favoritos e recentes no topo (Tab favorita).
- Os terminais podem ir para uma [janela própria](#outras-janelas) sem parar.

![Tela de terminais](docs/fotos/terminais.png)

### Contexto

- Uma barra no cabeçalho de cada terminal do Claude mostra quanto do contexto está ocupado.
- Passando do limite (75%, ajustável em Configurações, Terminal), o IGNIS manda compactar sozinho, pedindo para guardar o objetivo, as decisões, os arquivos e o que falta. Só faz isso com o Claude parado e sem nada escrito por você no campo.

### Agentes que orquestram outros terminais

Todo terminal do Claude Code aberto pelo IGNIS já vem com a skill `ignis:orquestrar` e o comando `ignis term`:

```
ignis term list | open | send | read | close
```

- O agente pode abrir outros terminais do Claude (até 6), passar uma tarefa, mandar recados, ler a tela e fechar o que abriu. Os novos aparecem como abas.
- O terminal simples fica de fora. Nenhum recado é enviado a um terminal que está esperando a sua resposta, e um agente aberto por outro não abre mais.
- O app só ouve em `127.0.0.1` e exige um token que apenas os terminais do Claude dele recebem.
- As skills do IGNIS que não existem (ou estão diferentes) em `~/.claude/skills` vão junto, com o prefixo `ignis:`.

### Painel do Claude

- Quanto resta da sessão e da semana do plano, com gráficos de 24 horas e de 7 dias.
- Monta uma pergunta com o arquivo aberto e o diff, e copia o texto para colar no terminal.

![Painel de uso do Claude](docs/fotos/claude.png)

### Kanban e Anotações

- **Kanban** das tarefas de código: A fazer, Fazendo, Em revisão e Concluído, com tipo, descrição e branch. Dá para arquivar e excluir tarefas.
- **Anotações**: a daily (Ontem, Hoje e Impedimentos, um arquivo por dia) e as suas anotações livres, que podem ser arquivadas ou excluídas.

Kanban, daily e anotações são os mesmos em qualquer projeto aberto. Cada tarefa mostra de qual projeto é, e dá para filtrar. Ficam em `~/.config/ignis`, na sua pasta de usuário, e nunca vão junto num commit. O que existia na pasta `.icarus/` de um projeto é trazido na primeira vez que ele é aberto.

### Conta e sincronização

- Dá para usar o IGNIS **sem conta** (tudo fica só no computador) ou com uma **conta de email e senha**, com confirmação por email e troca de senha. A escolha aparece na tela inicial e em **Configurações > Conta**.
- Com conta, anotações, dailies, kanban, skills, bots (função, memória e conversas), tipos de projeto, tema, menus e preferências ficam iguais em todos os computadores. Sincroniza sozinho e ao fechar; sem internet, vai depois.
- Quando algo muda nos dois lados, as mudanças se juntam; na mesma linha de uma anotação ou skill, ficam as duas versões.
- Cada conta tem as próprias coisas, mesmo no mesmo computador.
- A pasta de um bot é de cada computador. Onde o repositório dele não foi escolhido, o bot aparece **inativo** e não roda. Um bot com hora marcada roda em um computador só.
- Como preparar a nuvem e o que é guardado: [docs/nuvem.md](docs/nuvem.md).

### Bots

- Um bot é um agente do Claude Code com uma função, memória própria, skills e hora para rodar: por botão, em horário marcado, a cada algumas horas ou a cada commit novo na pasta.
- Roda com o IGNIS aberto, usando o login e o plano do Claude Code. Começa no modo automático do Claude Code: arquivos, comandos, internet, Azure e Git, sem perguntar, com o próprio Claude Code barrando o que parecer perigoso. Commit, push e PR só quando você pedir. Mesmo assim, o IGNIS barra forçar um push ou apagar uma branch no servidor. Dá para limitar a "só leitura", a editar ou a comandos sem enviar código.
- Cada bot tem um Chrome só dele (precisa do Chrome e do Node.js), com clique, teclado e mouse. O botão **Navegador** mostra ao lado da conversa o que ele está vendo; **Abrir** traz a janela. **Entrar nos sites** abre esse Chrome para você fazer login uma vez.
- A aba **Conversa** é um chat: cada mensagem continua a anterior, até você clicar em **Nova conversa**.
- O que ele aprende fica na memória, que você lê e edita. Dá para continuar a conversa num terminal, com confirmação a cada ação.
- Um bot marcado como coordenador passa tarefas para os outros do mesmo projeto, recebe os resultados e continua até concluir. Na conversa ele responde na hora: você segue falando com ele enquanto a equipe trabalha, e ele avisa quando cada um termina. Também pode criar bots, com as permissões dele, e excluir; a exclusão pode ser desfeita na conversa. Há limites de idas e voltas, de tarefas e de bots criados por execução. Parar um bot para só ele: quem ele chamou continua até terminar.
- A **Ignis** é a assistente que vem com o IGNIS: fica sempre no alto da lista e comanda os bots de todos os projetos. Você muda a função, o rosto e as permissões dela, mas ela não é excluída. Se você já tinha um bot chamado Ignis, ele passa a ser ela, com a memória e as conversas.
- Ela já vem com nove skills de quem coordena bem: dividir o trabalho, levar até o fim, terminar e deixar o projeto em dia, conferir antes de dizer pronto, achar a causa, planejar trabalho grande, tirar dúvidas, situação do dia e cuidar do contexto. Para mudar uma, crie a sua com o mesmo nome em Configurações, Skills.
- "Criar equipe" monta um CTO que coordena, um Dev, um DBA e um QA para o projeto aberto.
- Cada bot é uma pasta em `~/.config/ignis/bots`, com memória só dele. Dá para exportar um bot, só a memória dele ou todos (uma pasta por projeto), em `.md`, e importar de volta.

### Quadros

Uma tela infinita, com dois tipos de quadro:

- **Desenho:** lápis, marca-texto, borracha, notas, formas, setas e texto, em oito cores. Duplo clique escreve; `Ctrl+Z` desfaz; a roda anda e `Ctrl` com a roda aproxima.
- **Automação:** blocos ligados por linhas. O **gatilho** diz quando roda (manual, todo dia, dias úteis, a cada algumas horas ou a cada commit), o **bot** faz o trabalho, a **condição** escolhe o caminho e a **saída** vira um aviso na tela, uma anotação ou uma tarefa no Kanban. Roda inteira ou uma etapa por vez, e cada bloco mostra o que devolveu.
- Um bot passa dados para as etapas seguintes em linhas `nome: valor` no fim da resposta (o IGNIS pede isso a ele sozinho). A condição lê um campo desses, e os textos usam `{nome}` e `{resultado}`.
- **Todas as automações** mostra cada uma numa linha, mais os bots que têm horário próprio.
- Com horário ou commit, a automação só dispara com "Rodar sozinha" ligado, no computador em que foi ligada e com o IGNIS aberto.
- Cada quadro é um arquivo em `~/.config/ignis/quadros`, e vai junto com a conta. Excluir guarda o arquivo em `quadros-excluidos`.

### Skills, exportar e importar

- Em Configurações, Skills: um arquivo `.md` por skill, em `~/.config/ignis/skills`, no formato do Claude Code.
- Skills, anotações e dailies podem ser exportadas (uma ou todas) e importadas em `.md`. Importar nunca apaga nem substitui.

### Atualizar

- Cada mudança que entra na `main` é compilada e publicada pelo GitHub Actions. Quando há uma versão mais nova que a instalada, aparece o botão **Atualizar** na barra de baixo: ele baixa o instalador, pergunta pelo que não foi salvo, fecha o app e abre a instalação.

### Temas

- Sete temas prontos: IGNIS (padrão), VS Code (cinza e azul), Dracula Dark (fundo negro), Oceano, IGNIS Grafite, Dracula e Nord. O Oceano tem fundo negro com tons de verde-água. Um tema novo pode ser feito de seis cores (`temaDaPaleta`, em `src/themes.ts`).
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

- Node.js 22.18 ou mais novo, e npm
- Rust (via [rustup](https://rustup.rs))
- No macOS: Xcode Command Line Tools (`xcode-select --install`)
- No Windows: [Microsoft C++ Build Tools](https://visualstudio.microsoft.com/visual-cpp-build-tools/) e [Git](https://git-scm.com)
- Opcional: `gh` logado (`gh auth login`) para ver os pull requests
- Opcional: Claude Code instalado (`~/.local/bin/claude` ou no PATH) para abrir terminais com o Claude

## Rodar em desenvolvimento

```bash
npm install
npm run provar      # com dados de teste, em .provas/dados: pode ficar aberto junto com o IGNIS instalado
npm run tauri dev   # com os seus dados de verdade
```

Os testes:

```bash
npm test                     # regras da interface
npm run telas                # fotografa todas as telas em .provas/telas (precisa do Chrome ou do Edge)
cd src-tauri && cargo test    # o resto
```

## Gerar o app

```bash
npm run tauri build
```

O instalador fica em `src-tauri/target/release/bundle/`. No Windows ele instala só para o seu usuário, sem pedir administrador, e cria o atalho no menu Iniciar.

### Nomes que continuam "icarus" ou "minicode"

O app chamava-se Icarus e guardava os dados numa pasta chamada `minicode`. Alguns nomes ficaram como
estavam de propósito, para ninguém perder o que já tinha:

- `identifier` `dev.minicode.app` em `src-tauri/tauri.conf.json`. É o que o sistema usa para separar o
  armazenamento do app. Trocando, o macOS criaria outro e as preferências, os temas e os menus
  sumiriam. Não dá para deixar comentário nesse arquivo, porque ele é JSON puro.
- `.icarus` dentro de um projeto (`OLD_DIR`, em `src-tauri/src/board.rs`): o kanban e as anotações que
  ficavam ali continuam sendo trazidos na primeira vez que o projeto é aberto.
- `~/.config/minicode`, as chaves `icarus.*` e `minicode.*` do navegador do app, o formato
  `icarus-theme` dos temas exportados e a entrada "Icarus" no cofre do sistema: são lidos uma vez e
  copiados para os nomes novos (`src-tauri/src/migracao.rs`, `src/migracao.ts`,
  `src-tauri/src/sincronia/cofre.rs` e `src/themes.ts`). A versão antiga nunca é apagada.

A primeira instalação do IGNIS é manual: o botão **Atualizar** do Icarus 0.7.0 só aceita instalador
vindo de `github.com/gustvex/icarus`, e o repositório passou a ser `gustavo-labss/ignis`.

No Windows, o instalador passa a ver IGNIS e Icarus como dois programas diferentes: o que isso muda e
o que fazer está em [docs/windows-troca-de-nome.md](docs/windows-troca-de-nome.md).

O GitHub Actions também gera os dois instaladores a cada push na `main` e em cada pull request. Uma tag como `v0.2.0` os publica em Releases.

## Créditos

As skills da Ignis ([`src/ignisSkills.ts`](src/ignisSkills.ts)) foram escritas para o IGNIS com ideias de duas coleções públicas, ambas com licença MIT: [obra/superpowers](https://github.com/obra/superpowers) (Copyright (c) 2025 Jesse Vincent) e [mattpocock/skills](https://github.com/mattpocock/skills) (Copyright (c) 2026 Matt Pocock).

## Lançar uma versão

Na `main`, com as mudanças prontas (não precisa fazer commit antes):

```bash
npm run versao -- "o que mudou"          # próxima versão: 0.3.0 vira 0.3.1
npm run versao -- 0.4.0 "o que mudou"    # versão escolhida
```

O comando confere se compila, troca o número em todos os arquivos, faz o commit, envia e cria a tag. A tag faz o GitHub Actions gerar os instaladores de Windows e Mac e publicá-los em Releases.

## Filosofia

Cada função nova precisa responder: "isso é essencial para o fluxo de código ou é ruído?". Se for ruído, fica de fora.

## Licença

Ainda não definida.
