# QA IGNIS: resultado da versão 0955b8f

Comparada com a 0.7.0 (f9e9eee). App montado, cópia isolada, 29/12.

## Veredito

- **Migração dos dados: aprovada.** Nenhum dado perdido e a pasta antiga não foi alterada.
- **Funções: aprovadas no que deu para testar.** Nenhuma função da 0.7.0 sumiu entre as testadas. 16 não foram testadas e 11 só em parte.
- **Visual: não julgado.** O CTO IGNIS informou que o visual volta ao da 0.7.0 (mudam só nome, logo e cores). A conferência visual parou.
- **A 0955b8f em si não deve ser publicada:** o visual vai mudar e o botão "Atualizar" dela aponta para o endereço antigo (`gustvex/ignis`). O commit `1497c80` já existe e **não foi testado**.

## Aprovado

### Travas

| Trava | O que prova | Resultado |
|---|---|---|
| T1 | Identificador de teste nos dois apps | ✓ |
| T2 | Pasta pessoal isolada | ✓ |
| T3 | Preferências isoladas | ✓ |
| T4 | Chaveiro de teste, o real não mudou | ✓ |
| T5 | Nuvem só no simulador | ✓ |

### Cenários do roteiro

| Cenário | Resultado |
|---|---|
| 1. Primeira abertura | ✓ marcador gravado, pasta antiga igual, preferências copiadas |
| 2. Segunda abertura | ✓ nada duplicado nem sobrescrito |
| 3. Apagar e reabrir | ✓ nada volta |
| 4a. Arquivo preso | ✓ com o defeito D1 |
| 4b. `ignis` sem marcador | ✓ |
| 4c. App morto na cópia | ✓ com o defeito D2 |
| 4d. `notas` como atalho | ✓ |
| 4e. Edição depois da falha | ✓ na versão corrigida (ver abaixo) |
| 4f. Duas aberturas juntas | ✓ |
| 5. Voltar à 0.7.0 | ✓ |
| 6. Tema | ✓ |
| 7. Sair da conta e reabrir | ✓ o login não volta |
| 8. 0.7.0 e IGNIS na mesma conta | ✓ inclusive conflito, sem rede e erro 500 |

**Correção no roteiro (4e):** o passo original criava a pasta `ignis` antes de abrir. O que já está nela ganha, por desenho, então o teste não reproduzia o caso real. Refeito sem esse passo: passou.

### Funções: 431 de 462 testadas e ok

Todas as das seções da lista, menos as 31 citadas em "Reprovado" e "Não testado". Destaques conferidos no fim:

- **Fechar o app com mudança por sincronizar:** a nuvem não tinha o texto antes de fechar e tinha depois; o rodapé mostrou "Sincronizando antes de fechar…"; janelas e processos do app encerraram.
- **Reabrir:** abre a pasta passada na linha de comando e lembra as telas das barras laterais.

### Marca (conferida antes da mudança de referência)

O selo descartado não apareceu no app, nos ícones nem nas janelas. Ícone e barra do topo usam o planeta. No ícone de 16 px a figura não se distingue (observação).

## Reprovado

### Defeitos desta versão

**D1. Aviso de falha na migração some (baixo).**
1. Na pasta pessoal de teste, tirar a leitura de uma anotação em `~/.config/minicode` (`chmod 000`).
2. Abrir o IGNIS.
3. O aviso aparece cortado em uma linha no rodapé. O texto inteiro só na dica.
4. Abrir uma pasta: "Pasta aberta…" substitui o aviso.

Os dados não se perdem. Prova: `fotos-app-0955b8f/4a-aviso.png`, `4a-aviso-sem-pasta.png`, `4a-aviso-dica-900x560.png`.

**D2. Pasta provisória fica para trás (baixo).**
1. Colocar um arquivo de 500 MB nos dados antigos.
2. Abrir o IGNIS e encerrar o processo durante a cópia.
3. Reabrir: a migração termina, mas `~/.config/ignis.copiando-<número>` continua no disco (11 MB no teste; pode ser maior).

Causa lida no código: o nome leva o número do processo, então a sobra nunca é apagada. Prova: listagem feita no teste.

**D3. Brilho do planeta cortado em quadrado na tela inicial (visual).** Continua sendo defeito, segundo o CTO. Prova: `inicio-com-conta.png`.

**D4. Caixas "Incluir arquivo aberto" e "Incluir diff do Git" invisíveis quando desmarcadas (visual, antigo).** Conferido depois na 0.7.0 aberta: igual. Prova: `bugs-0955b8f/D4-caixas-070.png`.

**D5. Fotos do README ainda mostram o nome "Icarus" e o logo antigo de asa (baixo).** Arquivos em `docs/fotos/`.

### Defeitos antigos, que já vinham da 0.7.0 no código (4 funções)

| Função | O que acontece |
|---|---|
| CMD-11 | "Ir para Pull requests" abre o Grafo na última aba usada |
| GRA-03 | "Tela cheia" não faz nada com o Grafo na barra lateral |
| DAY-09, DAY-10 | "Excluir" e "Dias anotados" não aparecem logo depois de escrever num dia novo |

Também visto: sem pasta aberta, vários comandos não fazem nada e não avisam; erro em inglês quando a pasta não abre. Conferidos depois na 0.7.0 aberta, junto com as 4 funções acima: acontecem igual. Lista completa com passos em `parcial-bugs-0955b8f.md`.

## Não testado

### Funções não testadas (16)

| Funções | Motivo |
|---|---|
| JAN-37, 38, 39, 40 | Exigem janela na tela: arrastar, tela cheia do Mac, Cmd+Q, menu do Mac |
| JT-09, JB-06 | Não consegui forçar a falha da segunda janela |
| BR-10, WT-11 | A mensagem não apareceu no teste |
| WT-10 | Não dá para chegar: o Grafo mostra o aviso dele antes (igual na 0.7.0) |
| BCF-12, NAV-01, 02, 04 | Precisam de navegador de verdade |
| ATU-01, 05 | Montagem local não procura versão; não baixei nem instalei nada |
| SYN-06 | Não montei o caso de tipos de projeto vindos de outro computador |

### Testadas só em parte (11)

| Função | O que faltou |
|---|---|
| TER-11 | Só vi "trabalhando" e "parado"; "concluído" e "erro" não |
| TER-17 | Colar só simulado; Cmd+C e Cmd+V de verdade não |
| TER-32 | Vi "Compactando a conversa…"; os outros dois textos só no código |
| CMD-14, 17 | Não dá para ver se a janela vem para a frente |
| GRA-08 | Vi o erro; "Lendo o repositório…" não |
| BR-09 | Não vi a dica |
| BOT-06 | Contador "9+" não |
| EXP-06 | A mensagem de importação vazia não |
| CFG-07 | Opção presente, efeito não conferido |
| COM-03 | Dica pelo teclado só no código |

Além disso: os limites de ligações e criações entre bots não foram forçados.

### Fora da lista de funções

- **Botão "Atualizar" no commit novo** (endereço `gustavo-labss/ignis`).
- **Primeira abertura no Mac de verdade:** pelo código e pela assinatura do app, o macOS deve pedir a senha do chaveiro para ler o login antigo (dedução, não visto). Negando, é só entrar de novo.
- Visual nos três tamanhos, para o próximo commit.
- `npm ci` não foi refeito; as suítes que o CTO já rodou não foram repetidas.

## Avisos para o Gustavo antes da troca

- O que mudar na 0.7.0 depois da primeira abertura do IGNIS não passa para o IGNIS.
- O que for criado no IGNIS não aparece na 0.7.0.
- A 0.7.0 que receber o tema "IGNIS" mostra o visual VS Code, sem tema marcado.

## "icarus" e "minicode" que sobraram

No código da 0955b8f: **67 linhas em 15 arquivos**.

| Grupo | Linhas | Motivo |
|---|---|---|
| README e guia do Windows | 26 | Explicam a migração e os nomes mantidos |
| Migração e compatibilidade (Rust e tela) | 19 | Precisam do nome antigo para achar dados, login, preferências e temas |
| Testes | 17 | Simulam dados antigos |
| `.icarus` (pasta dentro dos projetos) | 2 | Mantida de propósito |
| Comentários em `lib.rs` | 2 | Explicam a mudança de pasta |
| `tauri.conf.json` | 1 | Identificador `dev.minicode.app`, mantido de propósito |

Na tela: só a pasta `.icarus` na árvore de arquivos. O número da versão ainda é 0.7.0.

## Como testei e limites

- Janelas fora da tela, comandadas por dentro do app, com cliques e teclas simulados.
- Pasta pessoal temporária, chaveiro de teste e sandbox. Janelas de senha do chaveiro desligadas.
- Nuvem, `claude`, `gh`, `npx` e `cargo` falsos. Janelas do sistema, links e área de transferência simulados.
- Relógio de desenho trocado por temporizador. Assinatura reforçada desligada nas cópias de teste. Código do app sem alteração.
- Aviso de sincronização e botão "Atualizar" forçados na tela para poder testar.
- **Um incidente:** numa das primeiras janelas, a simulação de link não pegou. O endereço inexistente `https://teste.invalido` **pode** ter aberto uma aba no navegador do Gustavo (não verifiquei). Depois disso, abrir programas externos ficou bloqueado.

## Fotos do app real

Pasta: `~/OpenBot/Shared/Projects/ignis-design/qa/fotos-app-0955b8f/`

`tela-inicial-1440x900.png`, `tela-inicial-900x560.png`, `editor.png`, `terminais.png`, `grafo-branches.png`, `kanban-editar.png`, `bots-janela.png`, `claude-painel.png`, `git-historico.png`, `ajustes-terminal.png`.
