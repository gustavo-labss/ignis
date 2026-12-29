# Plano do IGNIS

Cópia do plano da equipe em 29/12/2026. No desenho aprovado depois, o Git fica todo no centro e sai da coluna da direita. Desenho em uso: [prototipos/git-ignis](prototipos/git-ignis/ESPEC.md). Branch `ignis/git`.ginal.html` citados aqui são do
material de design e de testes, que não está neste repositório.

## Regra do visual (29/12), vale sobre todo o resto
- **A 0.7.0 (commit `f9e9eee`) é a referência visual. Só mudam nome, logo e cores.** Menus com o disco redondo e a curva, botões, campos, etiquetas, abas, tela inicial e confirmações ficam como eram.
- Transformar em componente é trabalho interno: a tela tem que sair igual à da 0.7.0.
- O desenho IGNIS (`original.html`) vale para marca e cores. As medidas e os componentes dele não valem.
- Duas exceções: a tela de Git, que segue o protótipo (os menus em volta não mudam), e a letra da interface, que passa a ser GFS Neohellenic com os algarismos da Commissioner, calibrada para ocupar o mesmo espaço. Código e terminal continuam em Menlo.
- Conferência: cada tela contra a 0.7.0 em 1440x900, 1100x700 e 900x560. Diferença que não seja nome, logo, cor ou letra é erro.

## Etapa 1. Nome (entrega isolada)
- Icarus vira IGNIS em textos, janelas, `productName`, pacote npm, crate, `ignis_lib`, comando `ignis term`, plugin `ignis:orquestrar`, variáveis `IGNIS_*`, workflow, endereços do repositório, README, docs e nomes de componentes e classes.
- Sem perder dados. O que muda de nome precisa ler o antigo e copiar uma vez, sem apagar:
  - chaves `icarus.*` e `minicode.*` do localStorage;
  - entrada "Icarus" no cofre do sistema (sessão da conta);
  - pasta `~/.config/minicode` para `~/.config/ignis`;
  - temas exportados com formato `icarus-theme` continuam importáveis;
  - `.icarus` em projetos continua sendo lido (`OLD_DIR`).
- `identifier` `dev.minicode.app`: manter nesta etapa. Trocar faz o macOS criar outro armazenamento e o usuário perder preferências. CTO propõe depois, se valer a pena.
- Windows: verificar se o instalador com o nome novo deixa o Icarus antigo instalado ao lado e propor a solução.
- Sincronização: um computador com a 0.7.0 e outro com o IGNIS na mesma conta não podem se estragar.
- Critério: busca por "icarus" só encontra os pontos de migração, cada um com comentário.

## Etapa 2. Marca e cores
- **Selo descartado pelo Gustavo (28/12):** a figura lisa com a tocha, dentro do anel branco (`e1361303.webp`), não entra em lugar nenhum: app, ícones, README, janelas. O `original.html` e as telas em `codigo/` e `sistema/` ainda mostram o selo; nesse ponto, este plano vence.
- Só dois logos: `marca/planeta.webp` em fundo escuro e `marca/gravura-fundo-claro.webp` em fundo claro, em todos os tamanhos. Onde o desenho usa o selo (22 px no topo, 36 px no diálogo, ícones de 16 a 32 px), entra o planeta. Para ficar nítido em tamanho pequeno, pode recortar o brilho em volta e ajustar o contraste, sem redesenhar a figura.
- Nome IGNIS sempre pelo SVG, sem carregar fonte da internet (a CSP do app bloqueia).
- Ícones do app gerados de `marca/` (o ícone pronto tem 512 px; para 1024, compor com o planeta de 1700 px).
- Tema "IGNIS" novo e padrão; os outros temas continuam. Quem escolheu outro tema à mão não é trocado.
- Cores: bg #070B16, bg-2 #0B1224, bg-3 #131E3A, line #20305A, text #E6EFFB, muted #8FA6CC, accent #5FA6FF, ok #5FD6B4, warn #F2C078, danger #FF7A90.
- Letra da interface: GFS Neohellenic, com os algarismos da Commissioner, embutidas com as licenças (OFL). Ela desenha pequeno: calibrar para o mesmo espaço da letra atual, sem mudar as medidas da 0.7.0. Entra num commit separado, para poder ser desfeita sozinha. O nome é reservado: uma versão reduzida do arquivo precisa de outro nome.
- Botões, campos, etiquetas, abas, menus, tela inicial e confirmações: iguais aos da 0.7.0, com as cores do tema. Sem horizonte.
- Trava no build: botão, cor ou medida solta fora do padrão falha. O padrão são as medidas da 0.7.0 (`ui/escala.css` e `neo.css`).

## Etapa 3. Componentes
Faixa de título, Lista + detalhe, Estado da tela, Confirmação, Seletor, Caixa de marcar/Liga, Linha de ajuste, Título de seção, Ícone (três sistemas viram um). Só entra o que reproduz a 0.7.0. Depois, troca tela por tela com foto de antes e depois, que têm de sair iguais. Corrigir junto: em Bots, "Criar equipe" cortado com nome de projeto longo.

## Etapa 4. Pastas e arquivos grandes
Pastas por área e arquivos de até 300 linhas. Só começa depois de o Gustavo confirmar que enviou o que está no computador do trabalho.

## Tela de Git

Pedido do Gustavo em 29/12: as telas de Git seguem o protótipo dele, com o mesmo grafo, as mesmas funções e as mesmas medidas. O Git continua na coluna da direita e no centro. Protótipo: [prototipos/git](prototipos/git/LEIA-ME.md). Branch `ignis/git`.

### Onde cada parte fica
- **Detalhe:** dentro do centro, à direita do grafo; quando não cabe, abre por cima. Conforme a escolha, mostra Alterações, Commit, Branch, PR, Worktree ou Stash. A coluna da direita fica com o Claude.
- **Centro, tela Git:** barra (branch atual, Atualizar, Pull, Push com contador, Branch, Stash, busca) e o grafo. O diff de um arquivo abre no centro, com "Grafo" para voltar e "Próximo".
- **Lista** (Alterações, Branches, Pull requests, Worktrees, Stash, Tags): dentro do centro, ao lado do grafo, recolhível. A coluna da esquerda continua com os Arquivos. Este lugar é leitura da equipe; o Gustavo ainda pode corrigir.
- **Visual:** colunas Branch/tag, Grafo, Commit, Autor, Data e SHA; etiquetas, trilhas, faixa colorida, zoom, barras de + e -, gráfico "Commits por dia" e as medidas da tabela do protótipo. Fundo, linhas e texto vêm do tema, não dos cinzas do protótipo. As 8 cores das trilhas viram variáveis derivadas em CSS, sem chave nova em `TOKENS` (`themes.ts`), para não estragar a sincronização com a 0.7.0. Os menus em volta ficam como na 0.7.0, com o disco e a curva.

### O que existe e o que falta
- **Já existe no Rust:** status, commit, push, listar branches, log, diff de arquivo local, listar e criar worktree, listar e detalhar PR, link do PR.
- **Falta (conferido nos comandos registrados):** fetch, pull, trocar de branch, abrir um commit, criar e apagar branch, limpar as já juntadas, cherry-pick, revert, stash (guardar, aplicar, descartar), tags, remover worktree, abrir branch existente em worktree, criar e juntar PR, arquivos e diff de commit, PR, stash e branch, sugestão de mensagem por IA.
- **Não pode sumir:** vários repositórios numa pasta, PRs do Azure, ambientes dev, stage, release e main (como filtro do grafo), tela cheia, abrir o PR no navegador, limites para repositório grande.

### Entregas, cada uma com QA e fotos lado a lado com o protótipo
1. Só leitura: grafo, lista, detalhe e diff.
2. Commit, push, fetch, pull, branches, tags e stash.
3. PRs, worktrees, cherry-pick, revert e sugestão por IA.

### Segurança
- Confirmar antes de: push, pull, juntar ou criar PR, apagar branch, limpar já juntadas, descartar stash, remover worktree, cherry-pick, revert e abrir um commit (explicar que ele sai da branch).
- Nunca forçar: sem `push --force`, sem `branch -D`, sem remover worktree com mudanças.
- Pull só com `--ff-only`. Se os dois lados andaram, explicar e não juntar sozinho.
- Trocar de branch com arquivos alterados: mostrar o que o Git recusou e não perder nada.
- Conflito em stash, cherry-pick ou revert: mostrar e oferecer desistir.
- "Apagar" só mexe na cópia local. "Já está na main" não basta para apagar no servidor.
- Nome de branch e caminho passam pela validação que já existe. Argumentos em lista, nunca por linha de comando montada. Mac e Windows.
- A IA só roda por clique, pelo Claude Code instalado, com aviso de que o diff é enviado a ele.
- Teste de escrita só em repositório descartável.

### O que muda do protótipo para repositório de verdade
- **Limite:** o protótipo carrega o histórico inteiro. No app, carregar por partes.
- **Contas no Rust:** o contador do Push e o "já está na main" do protótipo contam só os commits carregados. Com o histórico cortado, o número sairia errado. Perguntar ao Git.
- **Servidores:** o protótipo tira o nome do servidor, e `origin/x` e `upstream/x` viram uma só. Manter a referência completa.
- **Branch principal:** descobrir qual é; nem sempre se chama `main`.
- **Nomes com acento:** `valid_branch()` recusa. Ele continua valendo para nome novo; branch que já existe é conferida na lista do próprio Git.
- **Stash:** incluir arquivos novos e identificar pelo código do commit, porque a posição muda.
- **Rede:** fetch, pull e push com limite de tempo e sem esperar senha escondida.
- **Largura:** as quebras seguem a largura do centro, não a da janela.
- **Etiquetas em "+1":** precisam abrir por clique e por teclado, não só ao passar o mouse.
- **Cores fixas** do desenho (`#fff`, `#08111f`) viram variáveis, por causa dos temas claros.
- **Azure:** criar e juntar PR abre a página no navegador; o app só lê o histórico de lá.

### Código
- Comandos novos em arquivos próprios em `src-tauri/src/git/`; em `lib.rs` entra só o registro.
- O grafo do protótipo não tem dependência: dá para aproveitar como componente, com tipos e testes.
- As telas antigas saem na entrega que as substitui, depois da aprovação do QA.

## Recursos novos pedidos pelo Gustavo (29/12)

Escopo nas palavras dele: "vamos focar no javascrit por enquanto ok". Primeira versão: JavaScript e TypeScript com React, Node, NestJS, Vue e Angular. C# com .NET 10, Python, Rust e Java ficam para a fase seguinte.

### Ordem
1. Etapas 1 e 2: aprovação do QA e junção em `ignis/base`.
2. **Correções de base**, branch `ignis/processos`, pequena: achar o Node e encerrar os filhos do processo no Mac. Vue, Angular e a depuração dependem disso.
3. **Tela de Git**, branch `ignis/git`: ver a seção "Tela de Git". Vem antes do autocompletar se faltar gente; com Dev livre, os dois andam juntos.
4. **Autocompletar**, branch `ignis/autocompletar`, uma entrega por vez, cada uma com QA:
   a. TypeScript/JavaScript, com React, Node e Nest;
   b. Vue, inclusive dentro do template;
   c. Angular, inclusive dentro do template.
5. **Depuração**, branch `ignis/depurar`, depois do autocompletar e da etapa 3:
   a. Node e Nest (e o lado servidor do Next);
   b. navegador: React, Vue e Angular, em perfil separado.
6. Fase seguinte: C#, Python, Rust e Java (o que já foi apurado está no fim desta seção).

Etapa 3 em paralelo ao autocompletar, em branch própria. O ponto de encontro é `App.tsx`: o autocompletar só acrescenta ali a ligação do editor, e a etapa 3 deixa para o fim a parte do editor em `App.tsx`, `autocompletar.ts` e `problemas.tsx`. A tela de depuração já nasce com os componentes da etapa 3; o desenho pode começar antes. A etapa 4 continua dependendo do Gustavo. Um cargo por vez.

### Regras dos dois
- Nada roda nem é baixado por abrir uma pasta. Baixar pede um clique, com nome, origem e tamanho na tela. Depurar só começa por ação do Gustavo.
- **Confiar no projeto.** Vue e Angular só ligam o servidor depois de um clique em "Confiar neste projeto", lembrado por pasta: o servidor do Vue carrega extensões indicadas pelo próprio projeto (`vueCompilerOptions.plugins`, visto no código). Sem confiança, vale o autocompletar atual.
- As ferramentas não vão dentro do app: são baixadas para `~/.config/ignis/ferramentas/<nome>/<versão>`. Versão, endereço e código de verificação (hash) ficam fixos no IGNIS; arquivo que não confere é recusado. Sem `npm install`. Nunca usar o executável que veio dentro da pasta do projeto.
- O servidor inicia ao abrir um arquivo da linguagem e encerra ao fechar o projeto. Medir memória e tempo de abertura antes e depois.
- Mac e Windows. Visual igual ao do resto do app, textos simples em português.
- A conversa com as ferramentas passa pelo Rust (comandos e eventos do Tauri). A CSP não é afrouxada.
- Avisos de licença do que entra no app ou é baixado ficam na tela Sobre.

### Ferramentas (versões, licenças e tamanhos lidos em 29/12)
| Uso | Ferramenta | Licença | Download | No disco | Precisa de |
|---|---|---|---|---|---|
| TS/JS, React, Node, Nest | [TypeScript 7.1.2 nativo](https://github.com/microsoft/TypeScript) | Apache-2.0 | 10,7 a 11,6 MB | cerca de 30 MB | nada |
| Vue | [Vue language tools 3.4.5](https://github.com/vuejs/language-tools) + [typescript-language-server 6.1.0](https://github.com/typescript-language-server/typescript-language-server) + TypeScript 6.0.3 | MIT, Apache-2.0, Apache-2.0 | 6,2 MB | cerca de 31 MB | Node 22.22.2 ou mais novo |
| Angular | [Angular language server 22.3.4](https://github.com/angular/angular) + TypeScript 6.0.3 | MIT, Apache-2.0 | 9,6 MB (5,1 MB se o TypeScript 6 já veio com o Vue) | cerca de 52 MB (28 MB) | Node 22.22.3+, 24.15+ ou 26+ |
| Depurar Node, Nest e navegador | [vscode-js-debug 1.151.0](https://github.com/microsoft/vscode-js-debug) | MIT | 1,3 MB | 3,9 MB | Node; Chrome ou Edge para o navegador |
| Ligação com o editor (entra no app) | [@codemirror/lsp-client 6.3.2](https://codemirror.net/docs/ref/#lsp-client) | MIT | 72 KB | 340 KB | nada |

O Vue vem do arquivo único publicado no Open VSX (1,2 MB), para não baixar 89 pacotes.

### Por que Vue e Angular usam o TypeScript 6
- Angular 22 aceita só TypeScript 6.0 e o próprio servidor traz o 6.0.3. O [anúncio do TypeScript 7](https://devblogs.microsoft.com/typescript/announcing-typescript-7-0/) manda usar o 6 no editor.
- Vue: o [TypeScript 7.1](https://devblogs.microsoft.com/typescript/announcing-typescript-7-1/) já aceita uma peça para `.vue` (`@vue/content-mapper`), mas ela é alfa e pede mudança no `tsconfig` do projeto. Rever quando sair estável: tira o Node e boa parte da memória.
- Projeto Vue usa só o TypeScript 6, para `.vue` e `.ts`; o 7 não inicia. Projeto Angular usa o 7 no `.ts` e o servidor do Angular nos templates.

### Provas do CTO (29/12, Mac Apple Silicon, projetos mínimos, texto não salvo)
- TypeScript 7: membros reais de biblioteca do projeto (zod) e do serviço injetado no Nest, com tipo. 75 a 85 MB.
- Vue: membros reais no script, no `{{ }}` e no `v-for`. 514 MB somando os dois servidores, com `tsserver.useSyntaxServer: "never"` (703 MB sem isso). As respostas do template vêm do servidor TypeScript com a peça do Vue; o cliente repassa `tsserver/request` e `tsserver/response`.
- Angular: membros reais no arquivo HTML, no `@for` e no template dentro do `.ts`. 368 MB.
- Nest: `nest start` e `nest start --watch`, com parada no `.ts`, entrar no serviço, passar, sair, pausar e parar. Depois de recarregar sozinho, o ponto continuou valendo. Nenhum processo sobrou.
- Navegador: parada dentro de `App.vue` servido pelo Vite, em perfil separado e temporário. React e Angular no navegador: não testados.
- Sem medição: Windows, Mac Intel e projetos grandes.

### Correções de base
- **Node.** `search_path()` só soma três pastas; aberto pelo Finder, o app não vê o Node do nvm. Procurar no `PATH`, depois perguntar uma vez ao terminal do usuário (com limite de tempo, só quando for preciso) e, por fim, nas pastas conhecidas de nvm, fnm e Volta. Respeitar `.nvmrc` quando a versão estiver instalada. Não achou: dizer isso na tela. Prova: app de teste aberto pelo Finder.
- **Filhos do processo.** `kill_tree` no Mac encerra só o processo principal. Usar grupo de processos: pedir para sair, esperar pouco, forçar. Vale para terminal, bots, servidores e depuração, também ao fechar o app e se o depurador cair.

### Autocompletar
- Estrutura única: a linguagem declara seu servidor junto dos perfis (`perfis.json`). C#, Python, Rust e Java só ganham o lugar reservado.
- Entram junto: explicação ao passar o mouse, ir para a definição e erros de tipo na lista de problemas.
- `autocompletar.ts` usa `override` em C# e JS/TS: a fonte do servidor precisa ser somada ali, senão é ignorada. Sem servidor, ou se ele cair ou demorar, vale o autocompletar atual, sem travar e sem perder texto.
- Erro de tipo não pode aparecer duas vezes (servidor e verificação ao salvar em `verificar.rs`).
- **Busca automática de tipos do TypeScript 7.** Por padrão, abrir um `.js` com dependência sem tipos rodou `npm install` sozinho no teste. A opção `disableAutomaticTypeAcquisition` na abertura **não impede**. O que impediu: responder `workspace/configuration` da seção `js/ts` com `tsserver.automaticTypeAcquisition.enabled = false`. Segunda barreira: iniciar esse servidor sem npm no `PATH` (também testado). No TypeScript 6 do Vue, `disableAutomaticTypingAcquisition: true` bastou. Teste automático obrigatório, com pasta desconhecida.
- Texto vindo do servidor é tratado como não confiável: limpar o HTML antes de mostrar.
- Pronto quando: o ponto mostra os membros reais com tipo, inclusive de bibliotecas do projeto e de texto não salvo. Em Vue e Angular, também dentro do template.
- Fora: renomear em todo o projeto, correções automáticas e formatação; Svelte e Astro.

### Depuração
- O vscode-js-debug abre uma conversa nova para cada processo filho (`startDebugging`): o cliente precisa atender várias ao mesmo tempo e repetir os pontos em todas. Usar o caminho real da pasta: com atalho (`/tmp` em vez de `/private/tmp`), o ponto não parou.
- Nest: iniciar pelo comando do projeto, normal ou com recarga.
- Navegador: perfil separado do IGNIS, nunca o pessoal; Chrome ou Edge instalado.
- Tela desenhada à mão pelo Designer, sem créditos de IA.
- Pronto quando: clicar na margem cria o ponto de parada; iniciar, pausar, continuar, passar por cima, entrar, sair e parar funcionam; linha atual destacada; variáveis, pilha e saída visíveis; nenhum processo sobra.
- Fora: ligar a programa já aberto ou a outro computador; ponto de parada com condição; mudar valor de variável; depurar testes; Safari e Firefox.

### O que não dá para prometer por completo
- **Vue e Angular leves:** num projeto mínimo, 514 MB no Vue e 368 MB no Angular.
- **Vue e Angular só com o TypeScript 7:** ainda não dá; os dois precisam do 6 e de Node.
- **Navegador:** só Chrome ou Edge. React e Angular ainda sem teste.
- **Windows:** sem prova em computador de verdade, nada é dado como pronto lá.

### Revisão
Testes automáticos com servidor falso (resposta lenta, queda, texto inválido) e com pasta hostil. QA no app de teste com projetos reais de React e Nest; Vue e Angular com exemplos públicos, porque não achamos projeto dele com os dois. Medir memória num repositório real antes de aprovar.

### Guardado para a fase seguinte (apurado em 29/12, pesquisa parada)
- **C# com .NET 10:** servidor [roslyn-language-server 5.11.0](https://github.com/dotnet/roslyn/blob/main/src/LanguageServer/roslyn-language-server/README.md) (MIT, 66 a 69 MB, cerca de 172 MB no disco). Exige o SDK: 10.0.405, 228,5 a 233,7 MB de download, 675 MB no disco, **não instalado e sem aprovação**. Iniciar com `--telemetryLevel off` e só com projeto confiado, porque o MSBuild pode executar arquivos dele.
- **Depurar C#:** o vsdbg está proibido, porque a [licença](https://github.com/dotnet/vscode-csharp/blob/main/docs/debugger/Microsoft-.NET-Core-Debugger-licensing-and-Microsoft-Visual-Studio-Code.md) só permite uso nos editores da Microsoft. Candidatos: [netcoredbg 3.2.0-1092](https://github.com/Samsung/netcoredbg) (MIT; no Mac ARM é mantido pela comunidade, sem versão para Mac Intel) e [SharpDbg 0.1.22](https://github.com/MattParkerDev/sharpdbg) (MIT). Nada de C# foi testado.
- **Python:** [ty 1.5.0](https://github.com/astral-sh/ty) (MIT, 14,9 a 15,9 MB) e [debugpy 1.8.23](https://github.com/microsoft/debugpy) (MIT, 2,5 a 3,4 MB), testados em projeto mínimo.
- **Rust e Java:** nada apurado.
