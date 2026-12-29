# Icarus 0.7.0: lista de tudo o que dá para fazer

Lista para conferir, item por item, que nada sumiu depois da troca de nome e do novo desenho (IGNIS).

- Foi feita lendo o código em `ignis-qa`. Nada foi executado nem testado.
- Os caminhos em `arquivo:linha` são relativos à pasta `ignis-qa`.
- "Cmd" é a tecla do Mac. No Windows é "Ctrl".
- Textos entre aspas são os que aparecem na tela hoje. Onde aparece "Icarus", depois da troca deve aparecer o nome novo.

---

## 1. Janela principal: barras, logo e rodapé

Como chegar: abrir o app com uma pasta aberta.

### Barras de ícones

- [ ] JAN-01 Abrir o Editor pelo menu principal (como: ícone "Editor") — `src/App.tsx:631`
- [ ] JAN-02 Abrir os Terminais pelo menu principal; o nome do item mostra quantos há abertos, "Terminais · N" (como: ícone "Terminais") — `src/App.tsx:632`
- [ ] JAN-03 Abrir o Grafo (como: ícone "Grafo") — `src/App.tsx:633`
- [ ] JAN-04 Abrir o Kanban (como: ícone "Kanban") — `src/App.tsx:634`
- [ ] JAN-05 Abrir as Anotações (como: ícone "Anotações") — `src/App.tsx:635`
- [ ] JAN-06 Abrir os Bots (como: ícone "Bots") — `src/App.tsx:636`
- [ ] JAN-07 Abrir a árvore de Arquivos na coluna da esquerda (como: ícone "Arquivos"; vem aberta de fábrica) — `src/App.tsx:637`
- [ ] JAN-08 Trocar de pasta pela barra da esquerda (como: ícone "Abrir pasta") — `src/App.tsx:658`
- [ ] JAN-09 Abrir o painel Git na coluna da direita (como: ícone "Git"; vem aberto de fábrica) — `src/App.tsx:639`
- [ ] JAN-10 Abrir o painel Claude na coluna da direita (como: ícone "Claude") — `src/App.tsx:640`
- [ ] JAN-11 Ver o nome de cada ícone numa dica ao passar o mouse ou focar pelo teclado; Esc fecha a dica (como: passar o mouse) — `src/Barra.tsx:70`
- [ ] JAN-12 Andar entre os itens de uma barra com o teclado, já abrindo cada tela (como: setas) — `src/Barra.tsx:56`
- [ ] JAN-13 Recolher a coluna lateral clicando no item que já está aberto nela (como: clicar de novo) — `src/App.tsx:661`
- [ ] JAN-14 Recolher ou abrir a coluna da esquerda (como: botão "Minimizar barra da esquerda" / "Abrir barra da esquerda"; fica apagado se a barra não tem telas) — `src/App.tsx:753`
- [ ] JAN-15 Recolher ou abrir a coluna da direita (como: botão "Minimizar barra da direita" / "Abrir barra da direita") — `src/App.tsx:753`
- [ ] JAN-16 Mudar a largura das colunas, com largura mínima; a escolha fica guardada (como: arrastar a divisória) — `src/App.tsx:475`
- [ ] JAN-17 Lembrar entre uma abertura e outra quais itens estão em cada barra e qual tela está aberta em cada coluna (automático) — `src/barras.ts:68`

### Menu do botão direito nas barras

- [ ] JAN-18 Tirar um item de uma barra (como: botão direito no ícone, "Remover X") — `src/App.tsx:681`
- [ ] JAN-19 Mandar um item para outra barra: Menu principal, Barra da esquerda ou Barra da direita (como: botão direito no ícone, "Mandar para: …") — `src/App.tsx:682`
- [ ] JAN-20 Marcar ou desmarcar qualquer item numa barra; o menu continua aberto (como: botão direito na barra ou no espaço vazio da faixa, lista com marcas) — `src/App.tsx:689`
- [ ] JAN-21 Voltar as três barras ao padrão (como: botão direito, "Restaurar todas as barras") — `src/App.tsx:694`
- [ ] JAN-22 Navegar no menu com setas e fechar com Esc ou clicando fora (como: teclado) — `src/ui/MenuDeContexto.tsx:26`
- [ ] JAN-23 Ver o aviso de menu principal vazio: "O menu principal está sem telas. Clique nele com o botão direito para adicionar." (como: remover todas as telas dele) — `src/App.tsx:822`

### Logo (cartão de informações)

- [ ] JAN-24 Abrir o cartão do logo (como: passar o mouse, clicar ou focar em "Sobre o Icarus") — `src/Logo.tsx:76`
- [ ] JAN-25 Ver no cartão a versão, "Gerado em", a pasta, a branch e o número de repositórios (quando há mais de um) (como: cartão do logo) — `src/Logo.tsx:83`
- [ ] JAN-26 Selecionar e copiar o texto do cartão sem ele fechar (como: arrastar o mouse no texto) — `src/Logo.tsx:44`
- [ ] JAN-27 Reler a pasta atual sem fechar arquivos nem terminais; arquivos com edição não salva não são relidos (como: "Recarregar nesta pasta"; mostra "Recarregando…") — `src/Logo.tsx:104`
- [ ] JAN-28 Ver o resultado: "Pasta recarregada." ou "Não consegui recarregar: …" (automático) — `src/App.tsx:248`
- [ ] JAN-29 Fechar o cartão (como: Esc, clicar fora ou tirar o mouse) — `src/Logo.tsx:70`

### Rodapé (barra de status)

- [ ] JAN-30 Abrir e fechar as Configurações (como: engrenagem "Configurações") — `src/App.tsx:929`
- [ ] JAN-31 Ler as mensagens do app; texto cortado aparece inteiro na dica (como: rodapé) — `src/App.tsx:938`
- [ ] JAN-32 Ver a contagem de erros e avisos do arquivo aberto e pular para o próximo (como: clicar em "N erros · M avisos"; só com o editor à vista) — `src/App.tsx:941`
- [ ] JAN-33 Abrir a tela da conta pelo ícone de nuvem (como: "Conta e sincronização"; só aparece se há nuvem configurada; a dica mostra o estado) — `src/Nuvem.tsx:25`
- [ ] JAN-34 Receber no rodapé os avisos da sincronização (automático) — `src/Nuvem.tsx:12`
- [ ] JAN-35 Atualizar o app (como: botão "Atualizar"; ver seção 30) — `src/App.tsx:944`
- [ ] JAN-36 Ver o uso do Claude (como: anel "Uso do Claude"; ver seção 17) — `src/App.tsx:945`

### Janela, menu do sistema e fechamento

- [ ] JAN-37 Arrastar a janela pela faixa de cima (como: arrastar) — `src/App.tsx:778`
- [ ] JAN-38 No Mac em tela cheia, o espaço dos três botões da janela some (automático) — `src/App.tsx:168`
- [ ] JAN-39 Sair do app no Mac pelo menu "Quit Icarus" ou Cmd+Q, com a pergunta de arquivos não salvos (como: Cmd+Q) — `src-tauri/src/lib.rs:1244`
- [ ] JAN-40 Usar o menu padrão do Mac: About, Services, Hide, Hide Others; File (Close Window); Edit (Undo, Redo, Cut, Copy, Paste, Select All); View (tela cheia); Window (Minimize, Zoom, Close) (como: barra de menus; os itens vêm da biblioteca Tauri, o app só troca o Quit) — `src-tauri/src/lib.rs:1244`
- [ ] JAN-41 Fechar a janela com botão vermelho ou Cmd+W; se há arquivo não salvo, pergunta antes (como: fechar; Cmd+W fecha a janela, não a aba) — `src/App.tsx:366`
- [ ] JAN-42 Ao fechar, o app ainda sincroniza e mostra "Sincronizando antes de fechar…" (automático, com conta) — `src/App.tsx:368`
- [ ] JAN-43 Fechar a janela principal encerra o app inteiro, mesmo com as janelas de terminais ou bots abertas, e para os bots (automático) — `src-tauri/src/lib.rs:1295`
- [ ] JAN-44 Abrir o app já numa pasta passada na linha de comando (como: `icarus /caminho/da/pasta`) — `src-tauri/src/lib.rs:242`

## 2. Tela inicial (sem pasta aberta)

Como chegar: abrir o app sem pasta.

- [ ] INI-01 Ver a tela "Comece seu voo." com o logo (automático) — `src/Welcome.tsx:60`
- [ ] INI-02 Abrir uma pasta (como: "Abrir pasta") — `src/Welcome.tsx:63`
- [ ] INI-03 Ver "Novo terminal" apagado, com a dica "Abra uma pasta primeiro: o terminal começa dentro dela" — `src/Welcome.tsx:66`
- [ ] INI-04 Abrir a lista de comandos (como: "Comandos ⌘⇧P") — `src/Welcome.tsx:69`
- [ ] INI-05 Entrar ou criar conta já na tela inicial (como: formulário; só se há nuvem) — `src/Welcome.tsx:37`
- [ ] INI-06 Escolher não usar conta; a escolha fica guardada (como: "Usar sem conta") — `src/Welcome.tsx:49`
- [ ] INI-07 Voltar ao formulário depois (como: "Entrar numa conta") — `src/Welcome.tsx:30`
- [ ] INI-08 Ver em qual conta está: "Você está em <email>." — `src/Welcome.tsx:27`
- [ ] INI-09 Abrir as Configurações sem pasta aberta (como: engrenagem do rodapé) — `src/App.tsx:795`

## 3. Lista de comandos

Como chegar: Cmd+Shift+P (abre e fecha) ou o botão "Comandos" da tela inicial. Não existe nas janelas separadas.

- [ ] CMD-01 Abrir e fechar a lista "Comandos" (como: Cmd+Shift+P) — `src/App.tsx:561`
- [ ] CMD-02 Buscar comando por texto, sem ligar para acentos (como: digitar) — `src/CommandPalette.tsx:36`
- [ ] CMD-03 Escolher e rodar (como: ↑ ↓, Enter, ou passar o mouse e clicar) — `src/CommandPalette.tsx:57`
- [ ] CMD-04 Fechar (como: Esc, × ou clicar fora) — `src/ui/Modal.tsx:45`
- [ ] CMD-05 Ver "Nenhum comando com “x”." quando a busca não acha nada — `src/CommandPalette.tsx:57`
- [ ] CMD-06 Comando "Abrir pasta" — `src/commands.ts:59`
- [ ] CMD-07 Comando "Salvar arquivo aberto" (Cmd+S) — `src/commands.ts:60`
- [ ] CMD-08 Comando "Novo terminal" (Ctrl+`) — `src/commands.ts:61`
- [ ] CMD-09 Comando "Terminais em outra janela" — `src/commands.ts:62`
- [ ] CMD-10 Comando "Abrir painel Git" — `src/commands.ts:67`
- [ ] CMD-11 Comando "Ir para Pull requests" (hoje abre o Grafo; ver suspeitas) — `src/commands.ts:71`
- [ ] CMD-12 Comando "Mostrar editor" — `src/commands.ts:76`
- [ ] CMD-13 Comando "Mostrar grafo" — `src/commands.ts:77`
- [ ] CMD-14 Comando "Mostrar terminais" (se estão em outra janela, traz a janela para a frente) — `src/commands.ts:78`
- [ ] CMD-15 Comando "Mostrar kanban" — `src/commands.ts:79`
- [ ] CMD-16 Comando "Mostrar anotações" — `src/commands.ts:80`
- [ ] CMD-17 Comando "Mostrar bots" (se estão em outra janela, traz a janela para a frente) — `src/commands.ts:81`
- [ ] CMD-18 Comando "Abrir painel Claude" — `src/commands.ts:82`
- [ ] CMD-19 Comando "Temas" — `src/commands.ts:83`
- [ ] CMD-20 Comando "Skills" — `src/commands.ts:84`
- [ ] CMD-21 Comando "Configurações" — `src/commands.ts:85`

## 4. Arquivos (árvore)

Como chegar: ícone "Arquivos" (coluna da esquerda). A árvore não tem menu de botão direito, nem criar, renomear, apagar ou arrastar arquivo.

- [ ] ARQ-01 Ver o nome da pasta aberta; a dica mostra o caminho inteiro (como: passar o mouse) — `src/App.tsx:892`
- [ ] ARQ-02 Abrir e fechar pastas (como: clicar) — `src/FileTree.tsx:170`
- [ ] ARQ-03 Abrir um arquivo no editor (como: um clique) — `src/FileTree.tsx:132`
- [ ] ARQ-04 Ver o arquivo aberto marcado na árvore (automático) — `src/FileTree.tsx:127`
- [ ] ARQ-05 Ver cores do Git nos arquivos (modificado, novo, removido) e a letra "M" nos modificados (automático) — `src/FileTree.tsx:128`
- [ ] ARQ-06 Ver o caminho inteiro quando o nome está cortado (como: passar o mouse) — `src/FileTree.tsx:123`
- [ ] ARQ-07 Ver a árvore se atualizar quando algo muda no disco (automático) — `src/App.tsx:602`
- [ ] ARQ-08 Ver o erro no lugar da pasta que não pôde ser lida (automático) — `src/FileTree.tsx:106`

## 5. Editor e abas

Como chegar: ícone "Editor" ou clicar num arquivo.

### Abas e arquivos

- [ ] ED-01 Ver o vazio "Escolha um arquivo na árvore para editar." e "Cmd+S salva o arquivo aberto." — `src/App.tsx:862`
- [ ] ED-02 Trocar de arquivo pelas abas (como: clicar na aba; a dica mostra o caminho inteiro) — `src/AbasArquivos.tsx:40`
- [ ] ED-03 Ver o ponto ● na aba com edição não salva — `src/AbasArquivos.tsx:43`
- [ ] ED-04 Fechar uma aba; se há edição, pergunta antes (como: × "Fechar nome") — `src/AbasArquivos.tsx:45`
- [ ] ED-05 Salvar o arquivo (como: Cmd+S; rodapé mostra "Salvo: nome") — `src/App.tsx:588`
- [ ] ED-06 Ver o erro "Não salvei nome: …" ou "nome não foi salvo." — `src/App.tsx:323`
- [ ] ED-07 Salvar sozinho depois de um segundo sem digitar (como: opção "Salvar automaticamente") — `src/App.tsx:375`
- [ ] ED-08 Arquivo aberto sem edição é relido quando muda no disco (automático) — `src/App.tsx:602`
- [ ] ED-09 Manter o tipo de fim de linha do arquivo (CRLF continua CRLF) ao salvar (automático) — `src/arquivosAbertos.ts:1`

### Dentro do texto

- [ ] ED-10 Ver o código colorido conforme o tipo do arquivo (automático) — `src/languages.ts:1`
- [ ] ED-11 Ver as cores do editor mudarem junto com o tema (automático) — `src/App.tsx:189`
- [ ] ED-12 Desfazer e refazer (como: Cmd+Z / Cmd+Shift+Z; recursos padrão do CodeMirror) — `src/App.tsx:847`
- [ ] ED-13 Procurar e substituir no arquivo (como: Cmd+F; Cmd+G vai ao próximo) — `src/App.tsx:847`
- [ ] ED-14 Selecionar a próxima ocorrência e usar vários cursores (como: Cmd+D) — `src/App.tsx:847`
- [ ] ED-15 Comentar linha, mover linha e recuar texto (como: Cmd+/, Alt+↑↓, Tab, Cmd+[ e Cmd+]) — `src/App.tsx:847`
- [ ] ED-16 Ver números de linha, dobrar blocos de código, fechar parênteses e aspas sozinho (como: setinhas na margem) — `src/App.tsx:847`
- [ ] ED-17 Receber sugestões de nomes do projeto, palavras dos arquivos abertos, palavras da linguagem e atalhos de código (como: digitar ou Ctrl+Espaço) — `src/autocompletar.ts:1`
- [ ] ED-18 Aceitar uma sugestão (como: Tab ou Enter) — `src/autocompletar.ts:121`
- [ ] ED-19 Usar modelos prontos em C# (prop, ctor, foreach, try, metasync, cw) e JS/TS (clg, afn, desc e outros) — `src/autocompletar.ts:1`
- [ ] ED-20 Ver erros de sintaxe enquanto digita em ts, tsx, js, jsx, mjs, cjs e json — `src/problemas.tsx:101`
- [ ] ED-21 Ver marcas de erro na margem (como: passar o mouse na marca) — `src/problemas.tsx:129`
- [ ] ED-22 Abrir a lista de problemas e pular para o próximo (como: Cmd+Shift+M e F8) — `src/App.tsx:847`
- [ ] ED-23 Depois de salvar, rodar as ferramentas do projeto e ver "Verificando…" (como: opção "Verificar erros") — `src/problemas.tsx:47`
- [ ] ED-24 Ver "<ferramenta> não verificou" com o motivo na dica — `src/problemas.tsx:171`
- [ ] ED-25 Pular para o próximo problema pelo rodapé (como: "N erros · M avisos") — `src/problemas.tsx:176`

## 6. Perguntas de "não salvo" e conflito com o disco

Como chegar: fechar aba, trocar de pasta ou fechar o app com edições; ou salvar um arquivo que mudou no disco.

- [ ] SAL-01 Pergunta "Salvar antes de fechar a aba?" (como: Cancelar / Descartar / Salvar) — `src/ModalNaoSalvo.tsx:13`
- [ ] SAL-02 Pergunta "Salvar antes de trocar de pasta?" com "Salvar tudo" quando há vários — `src/ModalNaoSalvo.tsx:74`
- [ ] SAL-03 Pergunta "Salvar antes de fechar o Icarus?" — `src/ModalNaoSalvo.tsx:13`
- [ ] SAL-04 Se um salvamento falhar, nada é fechado nem descartado (automático) — `src/App.tsx:356`
- [ ] SAL-05 Conflito "O arquivo mudou no disco": Cancelar, "Usar a do disco" ou "Manter a minha versão" — `src/ModalNaoSalvo.tsx:99`
- [ ] SAL-06 Conflito "O arquivo foi apagado no disco" com as mesmas escolhas — `src/ModalNaoSalvo.tsx:99`
- [ ] SAL-07 Aviso "O disco mudou de novo enquanto você decidia." — `src/ModalNaoSalvo.tsx:116`
- [ ] SAL-08 Cancelar qualquer dessas perguntas (como: Esc) — `src/ui/Modal.tsx:45`
- [ ] SAL-09 Depois de escolher a versão do disco, ver "Ficou a versão do disco: nome" — `src/App.tsx:323`

## 7. Pasta e repositórios

Como chegar: "Abrir pasta" (tela inicial, barra da esquerda, comando).

- [ ] PAS-01 Escolher uma pasta na janela do sistema (como: "Abrir pasta") — `src/App.tsx:274`
- [ ] PAS-02 Ao trocar de pasta, ver "Pasta aberta." ou o aviso de que o kanban e a daily dela agora valem para todos os projetos — `src/App.tsx:225`
- [ ] PAS-03 Ver o erro no rodapé se a pasta não abrir — `src/App.tsx:225`
- [ ] PAS-04 Escolher o repositório em uso quando a pasta tem vários, com grupo "Worktrees"; a escolha é lembrada por pasta (como: seletor "Repositório" no painel Git ou no Grafo) — `src/Repos.tsx:1`

## 8. Terminais

Como chegar: ícone "Terminais", Ctrl+` ou o comando "Novo terminal".

### Lista, abas e cabeçalho

- [ ] TER-01 Ver o vazio "Nenhum terminal aberto" / "Abra o Claude Code ou um terminal simples." — `src/Terminals.tsx:254`
- [ ] TER-02 Abrir um novo terminal pelo vazio (como: "Novo terminal") — `src/Terminals.tsx:254`
- [ ] TER-03 Abrir direto um terminal simples (como: "Terminal simples" no vazio) — `src/useTerminais.tsx:319`
- [ ] TER-04 Levar os terminais para outra janela pelo vazio (como: "Abrir em outra janela") — `src/Terminals.tsx:254`
- [ ] TER-05 Novo terminal de qualquer tela (como: Ctrl+`; espera se há outra pergunta aberta) — `src/useTerminais.tsx:136`
- [ ] TER-06 Novo terminal pela lista (como: botão "+" "Novo terminal") — `src/Terminals.tsx:466`
- [ ] TER-07 Levar para outra janela pela lista (como: "Levar para outra janela") — `src/Terminals.tsx:468`
- [ ] TER-08 Trocar de terminal (como: clicar na aba ou no próprio terminal) — `src/Terminals.tsx:485`
- [ ] TER-09 Andar nas abas pelo teclado (como: ← → Home End) — `src/Terminals.tsx:400`
- [ ] TER-10 Ver as abas em modo compacto (só ícone) quando falta espaço, com o nome na dica — `src/Terminals.tsx:407`
- [ ] TER-11 Ver o estado de cada terminal no desenho e no ponto: trabalhando, concluído, parado, erro — `src/Terminals.tsx:170`
- [ ] TER-12 Fechar um terminal pela aba (como: ×; fecha na hora, sem perguntar) — `src/useTerminais.tsx:173`
- [ ] TER-13 Fechar um terminal pelo cabeçalho (como: "Fechar nome") — `src/Terminals.tsx:316`
- [ ] TER-14 Ver no cabeçalho o desenho, o ponto de estado e o nome do terminal (bot, agente ou padrão) — `src/Terminals.tsx:278`
- [ ] TER-15 Ver quando o terminal roda em outra pasta: "Rodando em outra pasta: X" — `src/Terminals.tsx:224`

### Dentro do terminal

- [ ] TER-16 Usar o terminal normalmente (digitar, rolar o histórico, selecionar) — `src/Terminals.tsx:64`
- [ ] TER-17 Copiar e colar (como: Cmd+C / Cmd+V no Mac; no Windows Ctrl+V cola e Ctrl+C copia o texto selecionado) — `src/Terminals.tsx:86`
- [ ] TER-18 Aplicar as preferências de letra, cursor piscando e linhas guardadas aos terminais abertos — `src/Terminals.tsx:129`
- [ ] TER-19 Manter o que está na tela ao trocar de tela do app ou de janela (automático) — `src/terminalBus.ts:1`

### Terminal encerrado

- [ ] TER-20 Ver "[sessão encerrada]" e a faixa "Sessão encerrada." quando o processo termina — `src/Terminals.tsx:106`
- [ ] TER-21 Reabrir o terminal no mesmo lugar (como: "Reabrir" ou "Reabrir aqui" quando era de outra pasta; mostra "Reabrindo…") — `src/Terminals.tsx:224`
- [ ] TER-22 Ver "Terminal reaberto com Claude X · Y." ou "Terminal simples reaberto." — `src/useTerminais.tsx:212`
- [ ] TER-23 Ver "Não reabriu: …" e tentar de novo — `src/useTerminais.tsx:192`
- [ ] TER-24 Terminal de "Comando do projeto" digita o comando de novo ao reabrir — `src/useTerminais.tsx:211`

### Modelo, esforço e contexto

- [ ] TER-25 Abrir o seletor de modelo e esforço (como: botão "Claude X · Esforço"; não aparece no terminal simples) — `src/ModelPicker.tsx:54`
- [ ] TER-26 Ver a versão do Claude Code instalada ou "versão indisponível" — `src/ModelPicker.tsx:54`
- [ ] TER-27 Procurar um modelo (como: "Pesquisar modelos"; "Nenhum modelo encontrado.") — `src/ModelPicker.tsx:107`
- [ ] TER-28 Trocar o modelo sem perder a conversa: Opus 5.6, Sonnet 5.6, Haiku 5.5, Opus 5.5, Fable 5.2 — `src/useTerminais.tsx:218`
- [ ] TER-29 Trocar o esforço (Baixo, Médio, Alto, Muito alto, Máximo), com confirmação porque reabre o terminal e perde a conversa — `src/useTerminais.tsx:233`
- [ ] TER-30 Ver a barra de contexto usado, com dica "Contexto: N% de X tokens" ou "aparece depois da próxima resposta" — `src/BarraContexto.tsx:8`
- [ ] TER-31 Compactar sozinho quando o contexto passa do limite e o terminal está parado; rodapé avisa "Contexto em N%: compactando a conversa." — `src/useContextos.ts:46`
- [ ] TER-32 Ver os avisos da barra: "Compactando a conversa…", "Compacta sozinho em N%, quando o Claude parar", "Compactação automática desligada" — `src/BarraContexto.tsx:8`

## 9. Pergunta "Novo terminal" (só teclado)

Como chegar: qualquer "Novo terminal".

- [ ] NT-01 Escolher com o teclado (como: ↑ ↓ e Enter) — `src/TerminalChooser.tsx:196`
- [ ] NT-02 Filtrar digitando; apagar com Backspace; "Nada com esse nome." — `src/TerminalChooser.tsx:204`
- [ ] NT-03 Abrir de novo um dos "Favoritos e recentes" (até 6, ★ nos favoritos) — `src/TerminalChooser.tsx:111`
- [ ] NT-04 Favoritar ou desfavoritar um recente (como: Tab) — `src/TerminalChooser.tsx:199`
- [ ] NT-05 Escolher um modelo do Claude e depois o esforço (o "Alto" vem marcado como predefinido) — `src/TerminalChooser.tsx:123`
- [ ] NT-06 Abrir um "Terminal simples" — `src/TerminalChooser.tsx:131`
- [ ] NT-07 Escolher a pasta quando há mais de uma (repositórios e projetos; "pasta aberta") — `src/TerminalChooser.tsx:98`
- [ ] NT-08 Rodar um "Comando do projeto…" (rodar, compilar, testar) num terminal simples; só aparece se o projeto é reconhecido — `src/TerminalChooser.tsx:139`
- [ ] NT-09 Voltar um passo, limpar o filtro ou cancelar (como: Esc) — `src/TerminalChooser.tsx:188`
- [ ] NT-10 Cancelar fechando a caixa (como: × ou clicar fora) — `src/TerminalChooser.tsx:233`
- [ ] NT-11 Ver "Aberto: …" no rodapé ou o erro se não abrir — `src/useTerminais.tsx:73`

## 10. Janela "Icarus - Terminais"

Como chegar: "Levar para outra janela" ou o comando "Terminais em outra janela".

- [ ] JT-01 Abrir a janela só de terminais, na mesma pasta, levando os terminais abertos com o conteúdo da tela — `src/useTerminais.tsx:113`
- [ ] JT-02 Pelo comando, a janela já abre perguntando por um novo terminal — `src/useTerminais.tsx:117`
- [ ] JT-03 Enquanto a janela existe, o item "Terminais" some das barras da principal — `src/App.tsx:642`
- [ ] JT-04 Pedir novo terminal ou Ctrl+` na principal traz a janela para a frente com a pergunta — `src/useTerminais.tsx:129`
- [ ] JT-05 Fechar a janela devolve os terminais sem encerrar: "Os terminais da outra janela voltaram para cá." — `src/JanelaTerminais.tsx:58`
- [ ] JT-06 Fechar o último terminal (ou cancelar a pergunta sem nenhum aberto) fecha a janela — `src/JanelaTerminais.tsx:25`
- [ ] JT-07 Ver no rodapé da janela as mensagens ou o caminho da pasta — `src/JanelaTerminais.tsx:72`
- [ ] JT-08 A janela acompanha a pasta aberta na principal — `src/janelas.ts:1`
- [ ] JT-09 Ver "Não abri a janela de terminais: …" se falhar — `src/useTerminais.tsx:124`

## 11. Agentes em terminais (`icarus term`)

Como chegar: pedir a um Claude aberto num terminal do app para delegar (skill "orquestrar").

- [ ] AGE-01 Um agente lista os terminais do Claude e o estado de cada um (como: `icarus term list`) — `src-tauri/src/agentes.rs:251`
- [ ] AGE-02 Um agente abre outro terminal do Claude, com nome, modelo, esforço, pasta e tarefa; aparece a aba e "Um agente abriu um terminal." sem roubar o foco (como: `icarus term open`) — `src/useTerminais.tsx:277`
- [ ] AGE-03 Um agente manda recado a outro terminal (como: `icarus term send`); não envia se o outro espera resposta da pessoa — `src-tauri/src/agentes.rs:256`
- [ ] AGE-04 Um agente lê a tela de outro (como: `icarus term read`) — `src-tauri/src/agentes.rs:252`
- [ ] AGE-05 Um agente fecha só os terminais que ele mesmo abriu; a aba some (como: `icarus term close`) — `src-tauri/src/agentes.rs:280`
- [ ] AGE-06 Limites: até 6 agentes abertos, agente aberto por outro não abre mais, terminal simples não aparece para agentes — `src-tauri/src/agentes.rs:271`
- [ ] AGE-07 Os terminais do Claude carregam a skill de orquestrar e as skills da pessoa (automático) — `src-tauri/src/agentes.rs:111`

## 12. Grafo (cabeçalho comum)

Como chegar: ícone "Grafo".

- [ ] GRA-01 Trocar entre "Branches", "PRs" e "Worktrees" (como: botões do meio; setas, Home e End) — `src/GrafoView.tsx:102`
- [ ] GRA-02 Reler os dados (como: "Atualizar") — `src/GrafoView.tsx:114`
- [ ] GRA-03 Entrar em tela cheia, sem as colunas laterais (como: "Tela cheia") — `src/GrafoView.tsx:120`
- [ ] GRA-04 Sair da tela cheia (como: Esc, o mesmo botão ou trocando de tela) — `src/App.tsx:578`
- [ ] GRA-05 Escolher o repositório no topo do Grafo quando o painel Git não está à vista — `src/App.tsx:876`
- [ ] GRA-06 Escolher o ambiente (nas Branches, lembrado; em PRs e Worktrees há também "Todos") — `src/Ambientes.tsx:12`
- [ ] GRA-07 Ver "Esta pasta não usa Git, então não há grafo para mostrar." — `src/GrafoView.tsx:64`
- [ ] GRA-08 Ver "Não consegui ler o repositório: …" e "Lendo o repositório…" — `src/GrafoView.tsx:69`
- [ ] GRA-09 Ver "Não achei as branches dos ambientes." (procura dev, release e main) — `src/GrafoView.tsx:89`
- [ ] GRA-10 Arrastar o fundo do desenho para andar (como: arrastar ou botão do meio; também dá para rolar pelo teclado) — `src/ArvoreAmbiente.tsx:129`
- [ ] GRA-11 Aproximar e afastar, de 40% a 160% (como: Cmd/Ctrl + roda do mouse) — `src/ArvoreAmbiente.tsx:114`
- [ ] GRA-12 Aproximar e afastar pelos botões "Diminuir" e "Aumentar" — `src/ArvoreAmbiente.tsx:200`
- [ ] GRA-13 Ajustar o desenho à largura (como: clicar na porcentagem, "Ajustar à largura") — `src/ArvoreAmbiente.tsx:200`

## 13. Grafo: Branches

- [ ] BR-01 Ver o tronco do ambiente, com número de branches filhas e o último commit — `src/BranchesTree.tsx:124`
- [ ] BR-02 Ver em cada branch: situação ("Já está na X", "Sem commits próprios", "N commits fora da X"), autor, data e onde existe (aqui, no servidor) — `src/BranchesTree.tsx:141`
- [ ] BR-03 Buscar por branch, card, autor ou PR — `src/BranchesTree.tsx:94`
- [ ] BR-04 Filtrar por "Todas", "Em aberto" ou "Já juntadas" — `src/BranchesTree.tsx:102`
- [ ] BR-05 Abrir o PR da branch no navegador (como: "Abrir PR" / "Abrir PR N"; só branches que estão no servidor) — `src/BranchesTree.tsx:147`
- [ ] BR-06 Sem PR conhecido, abrir a página da branch e avisar "Não achei um PR concluído de X. Abri a branch no servidor." — `src/Ambientes.tsx:32`
- [ ] BR-07 Ver mais branches (como: "Mostrar mais N de M") — `src/BranchesTree.tsx:166`
- [ ] BR-08 Ver "Nenhuma branch com esse filtro." — `src/BranchesTree.tsx:171`
- [ ] BR-09 Ver "Mostrando as N mais recentes de M." com a explicação na dica — `src/BranchesTree.tsx:172`
- [ ] BR-10 Ver "Lendo as branches…" ou "Não consegui montar o grafo: …" — `src/BranchesTree.tsx:115`

## 14. Grafo: PRs

- [ ] PR-01 Ver a lista de PRs com número, título, origem, destino, autor e estado (Aberto, Rascunho, Mesclado, Fechado) — `src/PrPanel.tsx:81`
- [ ] PR-02 Filtrar os PRs pelo ambiente de destino — `src/PrPanel.tsx:70`
- [ ] PR-03 Abrir e fechar o detalhe de um PR (como: clicar; clicar de novo fecha) — `src/PrPanel.tsx:90`
- [ ] PR-04 Ver autor, origem, destino e estado no detalhe — `src/PrPanel.tsx:137`
- [ ] PR-05 Abrir o PR no navegador (como: "Abrir no navegador") — `src/PrPanel.tsx:163`
- [ ] PR-06 Ver os arquivos alterados com linhas + e −, e "Mostrar mais" (30 por vez) — `src/PrPanel.tsx:167`
- [ ] PR-07 Ver mais PRs (como: "Mostrar mais 30", até 300) — `src/PrPanel.tsx:94`
- [ ] PR-08 Ver "Mostrando os 300 mais recentes." — `src/PrPanel.tsx:99`
- [ ] PR-09 Ver o aviso do Azure DevOps (só PRs já concluídos) — `src/PrPanel.tsx:77`
- [ ] PR-10 Ver "Nenhum PR para X entre os N mais recentes." — `src/PrPanel.tsx:80`
- [ ] PR-11 Ver "Para ver os PRs do GitHub, instale o GitHub CLI (gh)." ou "Não consegui ler os PRs.", com o erro — `src/PrPanel.tsx:60`
- [ ] PR-12 Ver "Lendo os PRs…", "Não consegui ler os arquivos." (erro na dica) e "Nenhum arquivo listado." — `src/PrPanel.tsx:168`

## 15. Grafo: Worktrees

- [ ] WT-01 Ver a pasta principal no tronco e cada worktree num cartão: nome, branch e situação ("Pasta sumida", "Travada", "Alterações sem commit", "Terminal aberto", "Parada") — `src/WorktreesView.tsx:35`
- [ ] WT-02 Ver "em uso no Icarus", número de terminais, arquivos alterados e commits fora do ambiente — `src/WorktreesView.tsx:64`
- [ ] WT-03 Ver a contagem "N worktrees" e filtrar por ambiente — `src/WorktreesView.tsx:171`
- [ ] WT-04 Criar uma worktree nova (como: "Nova worktree", nome da branch, "Criar"; mostra "Criando…") — `src/WorktreesView.tsx:175`
- [ ] WT-05 Cancelar a criação (como: "Cancelar") — `src/WorktreesView.tsx:195`
- [ ] WT-06 Ver o erro da criação (nome inválido, pasta já existe etc.) — `src/WorktreesView.tsx:204`
- [ ] WT-07 Abrir o PR de uma worktree (como: "Abrir PR"; mostra "Procurando o PR…") — `src/WorktreesView.tsx:70`
- [ ] WT-08 Ver mais worktrees (como: "Mostrar mais N de M", até 60) — `src/WorktreesView.tsx:233`
- [ ] WT-09 Ver "Nenhuma worktree além da pasta do repositório." ou "… de <ambiente>." — `src/WorktreesView.tsx:240`
- [ ] WT-10 Ver "Esta pasta não usa Git, então não há worktrees." — `src/WorktreesView.tsx:158`
- [ ] WT-11 Ver "Carregando worktrees…" ou "Não consegui ler as worktrees: …" — `src/WorktreesView.tsx:208`

## 16. Painel Git

Como chegar: ícone "Git" ou "Abrir painel Git".

### Status, commit e envio

- [ ] GIT-01 Trocar entre "Status", "Histórico" e "Diff" — `src/GitPainel.tsx:145`
- [ ] GIT-02 Ver a branch atual e a situação em relação ao servidor — `src/GitPainel.tsx:46`
- [ ] GIT-03 Ver "Nada alterado" ou "N alterados", com a letra M, A ou D em cada arquivo — `src/GitPainel.tsx:263`
- [ ] GIT-04 Marcar e desmarcar os arquivos que vão no commit — `src/GitPainel.tsx:276`
- [ ] GIT-05 Ver mais arquivos (50 por vez) — `src/GitPainel.tsx:193`
- [ ] GIT-06 Escrever a mensagem do commit — `src/GitPainel.tsx:295`
- [ ] GIT-07 Fazer commit dos marcados (como: "Fazer commit de N arquivos") — `src/GitPainel.tsx:301`
- [ ] GIT-08 Confirmar o commit numa caixa que lista até 12 arquivos — `src/GitPainel.tsx:216`
- [ ] GIT-09 Ver "Commit feito: …" — `src/GitPainel.tsx:230`
- [ ] GIT-10 Enviar para o servidor (como: "Enviar N commits" ou "Enviar branch"; mostra "Enviando…") — `src/GitPainel.tsx:304`
- [ ] GIT-11 Confirmar o envio e ver "Enviado." — `src/GitPainel.tsx:236`
- [ ] GIT-12 Ver o erro do commit ou do envio dentro do painel — `src/GitPainel.tsx:309`

### Histórico e Diff

- [ ] GIT-13 Ver o grafo de commits; a dica mostra código, autor e data — `src/ArvoreGit.tsx:83`
- [ ] GIT-14 Carregar mais commits (como: "Mostrar mais 40 commits"; "Carregando…") — `src/GitPainel.tsx:336`
- [ ] GIT-15 Ver a legenda "Cores por branch" (10 por vez) — `src/GitPainel.tsx:342`
- [ ] GIT-16 Ver no Diff os totais "+a −r" e "Verde entra, vermelho sai." — `src/GitPainel.tsx:387`
- [ ] GIT-17 Ver "Arquivos contra a principal" com barras, 30 por vez, e "Barra cheia = N linhas." — `src/GitPainel.tsx:390`
- [ ] GIT-18 Ver "Nenhuma branch tem mudança contra a branch principal." — `src/GitPainel.tsx:392`

### Estados

- [ ] GIT-19 Ver "Nenhum repositório Git nesta pasta." — `src/GitPainel.tsx:129`
- [ ] GIT-20 Ver "A comparação precisa de uma branch main, master ou develop." — `src/GitPainel.tsx:129`
- [ ] GIT-21 Ver "Não foi possível ler o Git desta pasta." e "Lendo o Git…" — `src/GitPainel.tsx:131`

## 17. Painel Claude e uso do Claude

Como chegar: ícone "Claude" ou "Abrir painel Claude". O uso também fica no anel do rodapé.

### Enviar texto ao terminal

- [ ] CLA-01 Ver o aviso "Sem API: o texto é copiado e você cola no terminal do Claude Code, que usa o seu plano." — `src/PaineisLaterais.tsx:58`
- [ ] CLA-02 Marcar "Incluir arquivo aberto" (vem ligado) — `src/PaineisLaterais.tsx:117`
- [ ] CLA-03 Marcar "Incluir diff do Git" — `src/PaineisLaterais.tsx:131`
- [ ] CLA-04 Escrever a pergunta e copiar tudo (como: "Copiar para o terminal" ou Cmd+Enter) — `src/PaineisLaterais.tsx:147`
- [ ] CLA-05 Botão apagado sem texto, com a dica "Escreva a pergunta primeiro" — `src/PaineisLaterais.tsx:151`
- [ ] CLA-06 Ver "Copiado. Cole no terminal do Claude Code (Cmd+V)." ou o erro — `src/PaineisLaterais.tsx:93`

### Uso

- [ ] USO-01 Ver o cartão de uso com "Sessão restante" e "Semana restante" e quando renova — `src/UsagePanel.tsx:189`
- [ ] USO-02 Ver "Envie uma mensagem num terminal do Claude aberto pelo Icarus para ver o uso." quando não há dados — `src/UsagePanel.tsx:25`
- [ ] USO-03 Pedir os números de novo (como: "Atualizar uso") — `src/UsagePanel.tsx:486`
- [ ] USO-04 Mostrar o histórico (como: "Mostrar histórico") — `src/UsagePanel.tsx:493`
- [ ] USO-05 Ver o gráfico em "24 h" ou "7 dias", com legenda — `src/UsagePanel.tsx:366`
- [ ] USO-06 Ver o valor de um ponto do gráfico (como: passar o mouse) — `src/UsagePanel.tsx:389`
- [ ] USO-07 Ver "Carregando histórico…" ou "Sem amostras …" — `src/UsagePanel.tsx:368`
- [ ] USO-08 Ver o resumo na dica do anel do rodapé e abrir o quadro (como: clicar no anel "Uso do Claude") — `src/UsagePanel.tsx:539`
- [ ] USO-09 Ver os números se atualizarem sozinhos a cada 30 segundos — `src/UsagePanel.tsx:1`

## 18. Kanban

Como chegar: ícone "Kanban" ou "Mostrar kanban". As tarefas valem para todos os projetos.

- [ ] KAN-01 Ver as colunas "A fazer", "Fazendo", "Em revisão" e "Concluído" — `src/Kanban.tsx:146`
- [ ] KAN-02 Alternar entre "Todos os projetos" e o projeto aberto (lembrado) — `src/Kanban.tsx:123`
- [ ] KAN-03 Criar tarefa numa coluna (como: campo "Nova tarefa e Enter") — `src/Kanban.tsx:268`
- [ ] KAN-04 Arrastar um cartão para outra coluna — `src/Kanban.tsx:150`
- [ ] KAN-05 Arrastar um cartão sobre outro para colocar antes dele (mudar a ordem) — `src/Kanban.tsx:178`
- [ ] KAN-06 Mover para a coluna anterior ou seguinte (como: ← →) no cartão — `src/Kanban.tsx:194`
- [ ] KAN-07 Abrir "Editar tarefa" (como: clicar no cartão) — `src/Kanban.tsx:184`
- [ ] KAN-08 Editar Título, Descrição, Branch e Projeto e salvar (como: "Salvar" / "Cancelar" / Esc) — `src/Kanban.tsx:329`
- [ ] KAN-09 Escolher o Tipo: Funcionalidade, Bug, Refatoração ou Documentação — `src/Kanban.tsx:336`
- [ ] KAN-10 Excluir a tarefa de dentro da edição (com confirmação) — `src/Kanban.tsx:311`
- [ ] KAN-11 Arquivar pelo cartão (como: "Arquivar") — `src/Kanban.tsx:209`
- [ ] KAN-12 Excluir pelo cartão, com "Excluir "X"? Não dá para desfazer." — `src/Kanban.tsx:212`
- [ ] KAN-13 Abrir "Arquivadas · N" — `src/Kanban.tsx:136`
- [ ] KAN-14 Restaurar uma tarefa arquivada — `src/Kanban.tsx:252`
- [ ] KAN-15 Excluir uma tarefa arquivada (com confirmação) — `src/Kanban.tsx:255`
- [ ] KAN-16 Ver o aviso de arquivo do quadro quebrado (nada é alterado) — `src/Kanban.tsx:85`
- [ ] KAN-17 Ver "Não consegui salvar o kanban" no rodapé — `src/Kanban.tsx:61`

## 19. Anotações

Como chegar: ícone "Anotações" ou "Mostrar anotações". Abre na Daily.

- [ ] NOT-01 Criar uma anotação (como: "Nova anotação") — `src/Anotacoes.tsx:133`
- [ ] NOT-02 Escrever; a primeira linha vira o título; salva sozinho — `src/Anotacoes.tsx:162`
- [ ] NOT-03 Trocar entre anotações na lista, com título e data — `src/Anotacoes.tsx:117`
- [ ] NOT-04 Anotação em branco é descartada ao sair dela — `src/Anotacoes.tsx:71`
- [ ] NOT-05 Voltar para a daily (como: "Daily") — `src/Anotacoes.tsx:136`
- [ ] NOT-06 Ver o vazio "Anote aqui o que vier à cabeça." — `src/Anotacoes.tsx:140`
- [ ] NOT-07 Arquivar uma anotação com texto (como: "Arquivar") — `src/Anotacoes.tsx:155`
- [ ] NOT-08 Ver as "Arquivadas · N" (abre e fecha) — `src/Anotacoes.tsx:142`
- [ ] NOT-09 Abrir uma arquivada só para leitura ("Arquivada. Restaure para editar.") — `src/Anotacoes.tsx:152`
- [ ] NOT-10 Restaurar (como: "Restaurar") — `src/Anotacoes.tsx:156`
- [ ] NOT-11 Excluir, com confirmação se há texto (como: "Excluir") — `src/Anotacoes.tsx:104`
- [ ] NOT-12 Ver avisos de erro ao ler ou salvar anotações — `src/Anotacoes.tsx:32`

## 20. Daily

Como chegar: Anotações, item "Daily".

- [ ] DAY-01 Escrever em "Ontem", "Hoje" e "Impedimentos"; salva sozinho — `src/Daily.tsx:160`
- [ ] DAY-02 Ir ao dia anterior (como: ←) — `src/Daily.tsx:137`
- [ ] DAY-03 Escolher uma data no calendário — `src/Daily.tsx:140`
- [ ] DAY-04 Ir ao próximo dia (como: →) — `src/Daily.tsx:141`
- [ ] DAY-05 Voltar para hoje (como: "Hoje") — `src/Daily.tsx:144`
- [ ] DAY-06 Copiar o "Hoje" da última daily para "Ontem" (como: "Trazer da última daily") — `src/Daily.tsx:147`
- [ ] DAY-07 Ver o aviso quando o "Hoje" da última daily está vazio — `src/Daily.tsx:102`
- [ ] DAY-08 Copiar a daily como texto (como: "Copiar"; "Daily copiada.") — `src/Daily.tsx:150`
- [ ] DAY-09 Excluir a daily do dia, com confirmação (como: "Excluir"; só em dia já salvo) — `src/Daily.tsx:153`
- [ ] DAY-10 Abrir um dos 10 últimos dias anotados (como: datas embaixo) — `src/Daily.tsx:172`
- [ ] DAY-11 Ver avisos de erro ao ler, salvar ou excluir a daily — `src/Daily.tsx:42`

## 21. Bots: lista

Como chegar: ícone "Bots" ou "Mostrar bots".

- [ ] BOT-01 Criar um bot em branco (como: "Novo bot") — `src/Bots.tsx:134`
- [ ] BOT-02 Criar a equipe do projeto: CTO, Dev, DBA, QA (como: "Nova equipe", "Completar equipe" ou "Criar equipe <projeto>") — `src/Bots.tsx:92`
- [ ] BOT-03 Criar o bot de exemplo "Revisor" — `src/Bots.tsx:39`
- [ ] BOT-04 Criar o bot de exemplo "Resumo do dia" — `src/Bots.tsx:39`
- [ ] BOT-05 Abrir os bots em outra janela (como: "Abrir os bots em outra janela") — `src/Bots.tsx:144`
- [ ] BOT-06 Ver os bots fixados no alto, em grade, com contador de não lidas (até "9+") — `src/Bots.tsx:148`
- [ ] BOT-07 Ver os outros bots agrupados por projeto ("Sem projeto") — `src/Bots.tsx:163`
- [ ] BOT-08 Ver em cada linha nome, papel, hora e prévia ("Trabalhando…", "Inativo aqui", quando roda) — `src/Bots.tsx:229`
- [ ] BOT-09 Abrir um bot (como: clicar) — `src/Bots.tsx:229`
- [ ] BOT-10 Voltar à lista em janela estreita (como: "‹ Bots") — `src/Bots.tsx:294`
- [ ] BOT-11 Importar bots de arquivos (como: "Importar arquivos") — `src/useTroca.tsx:74`
- [ ] BOT-12 Importar bots de uma pasta (como: "Importar pasta") — `src/useTroca.tsx:77`
- [ ] BOT-13 Exportar todos os bots (como: "Exportar tudo") — `src/useTroca.tsx:80`
- [ ] BOT-14 Bot importado entra como manual, só leitura e sem coordenar (automático) — `src/colecoes.ts:135`
- [ ] BOT-15 Ver o vazio "Um agente do Claude Code com uma função, memória própria e hora para rodar." — `src/Bots.tsx:192`
- [ ] BOT-16 Ver "Não criei o bot: …" ou "Não criei a equipe: …" — `src/Bots.tsx:85`

## 22. Bots: conversa

Como chegar: abrir um bot, aba "Conversa".

### Cabeçalho

- [ ] CONV-01 Trocar entre "Conversa", "Configurar" e "Memória" — `src/Bots.tsx:310`
- [ ] CONV-02 Começar do zero sem apagar a memória (como: "Nova conversa") — `src/Bots.tsx:301`
- [ ] CONV-03 Abrir e fechar o painel do navegador (como: "Navegador"; só com navegador ligado e permissão completa) — `src/Bots.tsx:306`

### Mensagens

- [ ] CONV-04 Ver o vazio "<nome>, <papel>. O que você precisa?" — `src/ConversaBot.tsx:65`
- [ ] CONV-05 Rodar a função dele na hora (como: "Fazer a função dele agora") — `src/ConversaBot.tsx:65`
- [ ] CONV-06 Escrever e enviar (como: campo "Mensagem para X", Enter; Shift+Enter pula linha; "Enviar") — `src/ConversaBot.tsx:213`
- [ ] CONV-07 Guardar o rascunho de cada bot ao trocar de bot — `src/ConversaBot.tsx:17`
- [ ] CONV-08 Escolher a permissão pela conversa (como: seletor "Permissão") — `src/ConversaBot.tsx:227`
- [ ] CONV-09 Parar o bot (como: "Parar") — `src/ConversaBot.tsx:240`
- [ ] CONV-10 Ver "Trabalhando…" ou "Esperando X…" com o tempo — `src/ConversaBot.tsx:182`
- [ ] CONV-11 Ver a resposta formatada (títulos, listas, tabelas) — `src/ConversaBot.tsx:136`
- [ ] CONV-12 Abrir links da resposta no navegador (como: clicar no link) — `src/Marcado.tsx:8`
- [ ] CONV-13 Ver o que disparou a rodada (mensagem ou horário/commit) e o divisor "Nova conversa" — `src/ConversaBot.tsx:100`
- [ ] CONV-14 Ver o horário e a duração de cada resposta — `src/ConversaBot.tsx:156`
- [ ] CONV-15 Copiar uma resposta (como: "Copiar resposta"; "Resposta copiada." / "Não consegui copiar.") — `src/ConversaBot.tsx:159`
- [ ] CONV-16 Abrir "Equipe: nomes" para ver quem ele chamou — `src/ConversaBot.tsx:124`
- [ ] CONV-17 Desfazer um bot excluído pelo coordenador ("X foi excluído." + "Desfazer") — `src/ConversaBot.tsx:137`
- [ ] CONV-18 Ver "N ações foram barradas" e a lista (como: abrir) — `src/ConversaBot.tsx:145`
- [ ] CONV-19 Liberar tudo e repetir (como: "Liberar tudo e tentar de novo") — `src/ConversaBot.tsx:160`
- [ ] CONV-20 Repetir depois de erro (como: "Tentar de novo") — `src/ConversaBot.tsx:165`
- [ ] CONV-21 Ver os avisos "Parei antes de concluir: …" e "Terminou sem nada a dizer." — `src/robos.ts:549`
- [ ] CONV-22 Bot coordenador passa trabalho, cria e exclui bots, com limites de rodadas, chamadas e criações — `src/robos.ts:489`

### Bot de outro computador

- [ ] CONV-23 Ver "Inativo neste computador" com o motivo — `src/BotInativo.tsx:28`
- [ ] CONV-24 Ativar com a pasta aberta (como: "Usar a pasta aberta (X)") — `src/BotInativo.tsx:28`
- [ ] CONV-25 Ativar escolhendo a pasta (como: "Escolher a pasta") — `src/BotInativo.tsx:28`
- [ ] CONV-26 Ver "N bots ativados em X." ou "Não ativei: …" — `src/BotInativo.tsx:28`

## 23. Bots: configurar e memória

Como chegar: abrir um bot, abas "Configurar" e "Memória". Tudo salva sozinho.

- [ ] BCF-01 Editar Nome, Papel e Projeto — `src/Bots.tsx:499`
- [ ] BCF-02 Editar a "Função" (o que ele faz) — `src/Bots.tsx:503`
- [ ] BCF-03 Ligar "Coordena outros bots" — `src/Bots.tsx:512`
- [ ] BCF-04 Ligar "Fixar no alto da lista" — `src/Bots.tsx:528`
- [ ] BCF-05 Escolher "Quando roda": Só quando eu mandar, Todo dia, Dias úteis, A cada algumas horas, A cada commit novo na pasta — `src/Bots.tsx:537`
- [ ] BCF-06 Escolher a hora (diário) ou o intervalo de 1, 2, 4, 8 ou 12 horas — `src/Bots.tsx:537`
- [ ] BCF-07 Passar o horário para este computador (como: "Passar para este") — `src/Bots.tsx:541`
- [ ] BCF-08 Rodar agora (como: "Fazer agora") — `src/Bots.tsx:558`
- [ ] BCF-09 Abrir o bot num terminal, continuando a última conversa (como: "Abrir no terminal") — `src/Bots.tsx:563`
- [ ] BCF-10 Escolher "O que pode fazer": Automático, Só leitura, Editar arquivos, Editar e rodar comandos, com explicação — `src/Bots.tsx:568`
- [ ] BCF-11 Ligar o "Navegador" do bot — `src/Bots.tsx:571`
- [ ] BCF-12 Entrar nos sites pelo bot (como: "Entrar nos sites"; fechar a janela ao terminar) — `src/Bots.tsx:575`
- [ ] BCF-13 Escolher a pasta do bot (como: "Usar a aberta" ou "Escolher") — `src/Bots.tsx:581`
- [ ] BCF-14 Escolher modelo e esforço — `src/Bots.tsx:593`
- [ ] BCF-15 Escolher o "Rosto": forma e cor — `src/Bots.tsx:599`
- [ ] BCF-16 Ligar "Continuar a conversa nos horários" — `src/Bots.tsx:613`
- [ ] BCF-17 Marcar as Skills que ele usa — `src/Bots.tsx:625`
- [ ] BCF-18 Exportar o bot (como: "Exportar bot") — `src/Bots.tsx:643`
- [ ] BCF-19 Excluir o bot, com confirmação de que apaga memória e histórico — `src/Bots.tsx:485`
- [ ] BCF-20 Rodar sozinho nos horários e a cada commit com o app aberto; rodapé avisa "X terminou." ou "X não terminou: …" — `src/App.tsx:461`
- [ ] BCF-21 Rodar um horário perdido se foi há menos de 4 horas (automático) — `src/robos.ts:114`
- [ ] BCF-22 Ler e editar a memória do bot — `src/Bots.tsx:391`
- [ ] BCF-23 Exportar só a memória (como: "Exportar memória") — `src/Bots.tsx:335`
- [ ] BCF-24 Ver "Não salvei a memória: …" — `src/Bots.tsx:391`

## 24. Bots: painel do navegador e janela própria

### Painel "Navegador"

- [ ] NAV-01 Ver ao vivo o que o bot vê no navegador (e, num coordenador, o da equipe que está trabalhando) — `src/NavegadorDoBot.tsx:13`
- [ ] NAV-02 Abrir o navegador de verdade (como: clicar na imagem, "Abrir") — `src/NavegadorDoBot.tsx:51`
- [ ] NAV-03 Ver o vazio "Ele ainda não abriu nenhum site." ou "Nenhum site aberto…" — `src/NavegadorDoBot.tsx:64`
- [ ] NAV-04 "Entrar nos sites" pelo painel vazio — `src/NavegadorDoBot.tsx:66`
- [ ] NAV-05 Fechar o painel (como: "Fechar o painel"); aberto ou fechado é lembrado — `src/NavegadorDoBot.tsx:48`

### Janela "Icarus - Bots"

- [ ] JB-01 Usar os bots numa janela própria (lista, conversa, configurar, memória) — `src/JanelaBots.tsx:13`
- [ ] JB-02 Enquanto a janela existe, o item "Bots" some das barras da principal; os bots continuam rodando na principal — `src/App.tsx:415`
- [ ] JB-03 "Abrir no terminal" abre o terminal na janela principal — `src/JanelaBots.tsx:25`
- [ ] JB-04 Fechar a janela faz "Bots" voltar para a principal — `src-tauri/src/lib.rs:1295`
- [ ] JB-05 Ver no rodapé as mensagens ou o caminho da pasta — `src/JanelaBots.tsx:31`
- [ ] JB-06 Ver "Não abri a janela dos bots: …" se falhar — `src/App.tsx:420`

## 25. Configurações: geral, Layout, Editor e Terminal

Como chegar: engrenagem no rodapé ou o comando "Configurações".

- [ ] CFG-01 Trocar de seção: Conta, Temas, Layout, Editor, Terminal, Skills, Exportar e importar, Tipos de projeto, Atalhos, Sobre — `src/Configuracoes.tsx:21`
- [ ] CFG-02 Sair das configurações e voltar à tela de antes (como: "Voltar") — `src/Configuracoes.tsx:70`
- [ ] CFG-03 "Posição do menu": Em cima ou Na lateral — `src/Configuracoes.tsx:116`
- [ ] CFG-04 "Itens das barras": "Restaurar padrão" — `src/Configuracoes.tsx:125`
- [ ] CFG-05 Editor: "Tamanho da letra" (11 a 20) — `src/Configuracoes.tsx:133`
- [ ] CFG-06 Editor: "Quebrar linhas longas" — `src/Configuracoes.tsx:133`
- [ ] CFG-07 Editor: "Autocompletar" — `src/Configuracoes.tsx:133`
- [ ] CFG-08 Editor: "Salvar automaticamente" — `src/Configuracoes.tsx:133`
- [ ] CFG-09 Editor: "Verificar erros" — `src/Configuracoes.tsx:133`
- [ ] CFG-10 Terminal: tamanho da letra — `src/Configuracoes.tsx:159`
- [ ] CFG-11 Terminal: "Cursor piscando" — `src/Configuracoes.tsx:159`
- [ ] CFG-12 Terminal: "Linhas guardadas" (1000, 5000, 20000) — `src/Configuracoes.tsx:159`
- [ ] CFG-13 Terminal: "Compactar o contexto sozinho" — `src/Configuracoes.tsx:159`
- [ ] CFG-14 Terminal: "Compactar a partir de" (50, 60, 70, 75, 80%) — `src/Configuracoes.tsx:159`
- [ ] CFG-15 Favoritar ou desfavoritar um terminal recente (como: "☆ Favoritar" / "★ Favorito") — `src/Configuracoes.tsx:196`
- [ ] CFG-16 Remover um terminal recente (como: "Remover …") — `src/Configuracoes.tsx:205`
- [ ] CFG-17 Ver a lista de "Atalhos" (comandos, lista de comandos, sugestões do editor, procurar no arquivo) — `src/Configuracoes.tsx:331`
- [ ] CFG-18 Ver em "Sobre" a versão, "Gerado em", a pasta aberta e onde ficam kanban, daily e anotações (`~/.config/minicode`) — `src/Configuracoes.tsx:350`

## 26. Configurações: Tipos de projeto, Skills e Exportar/importar

### Tipos de projeto

- [ ] TIP-01 Ver "Encontrados nesta pasta" com os comandos ("Procurando…" / "Nenhum projeto com comandos.") — `src/Configuracoes.tsx:241`
- [ ] TIP-02 Editar "Seus tipos" em JSON e "Salvar" ("Salvo. Já vale para a pasta aberta." ou o erro) — `src/Configuracoes.tsx:241`
- [ ] TIP-03 "Começar de um exemplo" (só quando está vazio) — `src/Configuracoes.tsx:241`
- [ ] TIP-04 "Ver os do Icarus" / "Esconder os do Icarus" — `src/Configuracoes.tsx:241`

### Skills

- [ ] SKI-01 Ver onde ficam os arquivos ("Cada skill é um arquivo .md em …") e a lista — `src/TelaSkills.tsx:130`
- [ ] SKI-02 Criar uma skill (como: "Nova skill") — `src/TelaSkills.tsx:134`
- [ ] SKI-03 Escolher uma skill para ler ou editar; salva sozinho — `src/TelaSkills.tsx:193`
- [ ] SKI-04 Renomear (como: campo do nome, Enter ou sair do campo) — `src/TelaSkills.tsx:167`
- [ ] SKI-05 Excluir, com confirmação (como: "Excluir") — `src/TelaSkills.tsx:177`
- [ ] SKI-06 Exportar uma skill (como: "Exportar") — `src/TelaSkills.tsx:157`
- [ ] SKI-07 Importar arquivos ou pasta e exportar tudo — `src/TelaSkills.tsx:134`
- [ ] SKI-08 Ver "Nenhuma skill ainda. Crie uma ou importe os seus arquivos." — `src/TelaSkills.tsx:145`
- [ ] SKI-09 Ver "Não salvei: …" — `src/TelaSkills.tsx:130`
- [ ] SKI-10 A lista é relida quando a janela volta ao foco (arquivos mudados por fora) — `src/TelaSkills.tsx:1`

### Exportar e importar (anotações e dailies)

- [ ] EXP-01 Exportar todas as anotações para uma pasta nova (como: "Exportar tudo") — `src/useTroca.tsx:45`
- [ ] EXP-02 Exportar todas as dailies (como: "Exportar tudo" no bloco Daily) — `src/TelaTroca.tsx:14`
- [ ] EXP-03 Exportar um item só (como: "Exportar" na linha; escolhe onde salvar) — `src/TelaTroca.tsx:46`
- [ ] EXP-04 Importar arquivos .md (soma, sem apagar) — `src/useTroca.tsx:57`
- [ ] EXP-05 Importar uma pasta de .md — `src/useTroca.tsx:77`
- [ ] EXP-06 Ver o resumo ("Importado: N novos, …", "Nenhum arquivo .md encontrado.", "Não há nada para exportar.") ou o erro — `src/useTroca.tsx:11`
- [ ] EXP-07 Ver a contagem de cada bloco e "Mostrar mais" (8 por vez) — `src/TelaTroca.tsx:32`

## 27. Temas

Como chegar: Configurações, "Temas", ou o comando "Temas".

- [ ] TEM-01 Ver um tema antes de usar (como: passar o mouse ou focar) — `src/ThemesScreen.tsx:132`
- [ ] TEM-02 Usar um tema (como: clicar) — `src/ThemesScreen.tsx:132`
- [ ] TEM-03 Escolher entre os prontos: VS Code (padrão), Icarus Grafite, Dracula, Nord e os demais da lista "Prontos" — `src/themes.ts:74`
- [ ] TEM-04 Ver "Seus temas" e "Nenhum ainda. Duplique um pronto." — `src/ThemesScreen.tsx:171`
- [ ] TEM-05 Duplicar um tema (como: "Duplicar") — `src/ThemesScreen.tsx:194`
- [ ] TEM-06 Renomear um tema seu (como: campo do nome, "Renomear") — `src/ThemesScreen.tsx:178`
- [ ] TEM-07 Excluir um tema seu em dois cliques (como: "Excluir", depois "Confirmar exclusão") — `src/ThemesScreen.tsx:195`
- [ ] TEM-08 Editar cada cor pelo código ou pelo seletor de cor ("Use o formato #rrggbb.") — `src/ThemesScreen.tsx:247`
- [ ] TEM-09 Ver "Tema pronto: duplique para editar as cores." — `src/ThemesScreen.tsx:202`
- [ ] TEM-10 Ver o aviso de contraste baixo e corrigir (como: "Aplicar sugestão") — `src/ThemesScreen.tsx:204`
- [ ] TEM-11 Copiar o tema como JSON (como: "Exportar JSON") — `src/ThemesScreen.tsx:298`
- [ ] TEM-12 Importar um tema em JSON (como: "Importar JSON"), com mensagem de sucesso ou erro — `src/ThemesScreen.tsx:299`

## 28. Conta

Como chegar: Configurações, "Conta", ou o ícone de nuvem.

### Sem estar na conta

- [ ] CON-01 Alternar entre "Entrar" e "Criar conta" — `src/FormularioConta.tsx:178`
- [ ] CON-02 Entrar com email e senha ("Entrar"; "Aguarde…") — `src/FormularioConta.tsx:207`
- [ ] CON-03 Criar conta repetindo a senha ("Criar conta"), com avisos de preenchimento — `src/FormularioConta.tsx:59`
- [ ] CON-04 Recuperar a senha (como: "Esqueci a senha") — `src/FormularioConta.tsx:210`
- [ ] CON-05 Confirmar o email: "Já confirmei" (também confere sozinho a cada 5 s) — `src/FormularioConta.tsx:117`
- [ ] CON-06 "Enviar de novo" o email de confirmação — `src/FormularioConta.tsx:117`
- [ ] CON-07 "Usar outro email" — `src/FormularioConta.tsx:117`
- [ ] CON-08 No primeiro login com dados no computador, escolher "Levar para a minha conta" ou "Deixar separado" — `src/FormularioConta.tsx:157`
- [ ] CON-09 Configurar a própria nuvem colando o firebaseConfig ("Usar esta nuvem" / "Trocar a configuração da nuvem"; só quando o app não traz uma) — `src/TelaConta.tsx:152`
- [ ] CON-10 Ler o que vai para a conta e o que fica só no computador — `src/TelaConta.tsx:30`

### Dentro da conta

- [ ] CON-11 Ver o email e o estado da sincronização — `src/TelaConta.tsx:49`
- [ ] CON-12 "Sincronizar agora" — `src/TelaConta.tsx:73`
- [ ] CON-13 Entrar de novo quando a sessão expirou — `src/TelaConta.tsx:79`
- [ ] CON-14 Ler os avisos e dispensar com "Entendi" — `src/TelaConta.tsx:80`
- [ ] CON-15 "Sair da conta" ("Saindo…") — `src/TelaConta.tsx:95`
- [ ] CON-16 "Excluir a conta": pede a senha, "Excluir de vez" ou "Cancelar"; avisa "Sem internet." — `src/TelaConta.tsx:112`

## 29. Sincronização automática

Como chegar: acontece sozinha com conta.

- [ ] SYN-01 Sincronizar ao abrir, ao voltar à janela, ao voltar a internet, depois de mudanças e a cada 3 minutos — `src/sincronia.ts:150`
- [ ] SYN-02 Esperar a pessoa parar de digitar antes de sincronizar — `src/sincronia.ts:150`
- [ ] SYN-03 Sincronizar ao fechar (espera até 10 s) — `src/sincronia.ts:164`
- [ ] SYN-04 Levar para os outros computadores anotações, dailies, kanban, skills, bots, tipos de projeto, tema, menus e preferências — `src/TelaConta.tsx:7`
- [ ] SYN-05 Ver as mensagens de erro da sincronização (sem internet etc.) — `src/sincronia.ts:95`
- [ ] SYN-06 Reler os tipos de projeto que chegaram de outro computador (automático) — `src/App.tsx:458`

## 30. Atualização do app

Como chegar: botão no rodapé, só quando há versão nova (builds oficiais).

- [ ] ATU-01 Procurar versão nova ao abrir e a cada 30 minutos (automático) — `src/BotaoAtualizar.tsx:13`
- [ ] ATU-02 Atualizar (como: "Atualizar"; confirma "Atualizar o Icarus? Ele fecha para instalar, e os terminais abertos são encerrados.") — `src/BotaoAtualizar.tsx:23`
- [ ] ATU-03 Ver "Baixando…" enquanto baixa — `src/BotaoAtualizar.tsx:23`
- [ ] ATU-04 Perguntar sobre arquivos não salvos antes de instalar — `src/BotaoAtualizar.tsx:29`
- [ ] ATU-05 Baixar, abrir o instalador e fechar o app — `src-tauri/src/atualizar.rs:1`
- [ ] ATU-06 Ver "Não atualizei: …" — `src/BotaoAtualizar.tsx:23`

## 31. Comportamentos comuns das caixas e listas

- [ ] COM-01 Fechar caixas com Esc, × "Fechar" ou clicando fora; o Tab fica preso dentro da caixa — `src/ui/Modal.tsx:45`
- [ ] COM-02 Com várias camadas abertas, Esc fecha só a de cima — `src/ui/useCamada.ts:1`
- [ ] COM-03 Ver dicas em botões só com ícone, também pelo teclado — `src/ui/Dica.tsx:81`
- [ ] COM-04 Botões em grupo viram só ícones quando falta espaço, com o nome na dica — `src/ui/MenuSegmentado.tsx:104`
- [ ] COM-05 Não existe ação de clique duplo no app (nada a conferir além de o clique simples continuar valendo) — `src/App.tsx:776`

---

## Suspeitas de problema já existente na 0.7.0

Lidas no código, **não testadas**. Se aparecerem na versão nova, não são necessariamente culpa da troca de nome ou do desenho. Confirme na 0.7.0 antes de abrir como regressão.

1. **"Ir para Pull requests" não vai para os PRs.** O comando só abre o Grafo, que continua na aba em que estava (no começo, "Branches"). `src/App.tsx:542`, `src/GrafoView.tsx:33`
2. **"Tela cheia" do Grafo não faz nada com o Grafo numa barra lateral.** O botão aparece, mas só age quando o Grafo é a tela do meio (`view === "graph"`). `src/App.tsx:881`
3. **Daily: "Excluir" e "Dias anotados" não aparecem logo depois de escrever num dia novo.** A lista de dias só é relida ao trocar de data, quando algo muda na pasta aberta, numa importação ou numa sincronização, não depois de salvar. `src/Daily.tsx:48`, `src/Daily.tsx:153`
4. **Sem pasta aberta, vários comandos da lista não fazem nada e não avisam.** A tela inicial continua por cima ("Mostrar kanban", "Mostrar editor", "Abrir painel Git", "Novo terminal" etc.). Só os de Configurações, Temas, Skills e Abrir pasta têm efeito visível. `src/App.tsx:501`, `src/App.tsx:796`
5. **Na janela de bots, "aberto no terminal do Icarus." aparece mesmo se o terminal falhar.** A mensagem é mostrada sem esperar resposta da janela principal; o erro só aparece no rodapé dela. `src/JanelaBots.tsx:25`
6. **Seção "Conta" pode ficar em branco.** Se a leitura da conta falhar, o erro é ignorado e a tela não mostra nada. `src/TelaConta.tsx:13`
