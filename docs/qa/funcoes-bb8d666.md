# IGNIS: funções no commit bb8d666

29/12. **Resultado: NÃO SEGURA a instalação.** Nada que testei impede instalar no Mac. Os dados antigos passam, nada se perdeu e os processos terminam ao fechar.

## 1. Versão testada

- Versão release de `bb8d666`, identificador `dev.minicode.app.qa`, arm64, assinatura local (adhoc) verificada, 7,9 MB. Compilou sem erro, com `--locked` e sem mudar arquivo versionado.
- O número da versão continua **0.7.0**, igual ao do Icarus.
- Guardada em `~/OpenBot/Agents/agent-fc40c66c-9375-4ba1-b04c-3eda00acd446/qa-0955/apps/IGNIS QA.app` (SHA-256 do programa começa em `94ba0348`).

## 2. Isolamento: onde o WebKit grava

**Vai toda para a pasta temporária. Nada em `~/Library/WebKit/dev.minicode.app.qa` da pasta real.**

- Preferências da tela, caches e estatísticas apareceram só em `<pasta temporária>/Library/WebKit` e `/Library/Caches`.
- Na pasta real não foi criada pasta do WebKit nem de cache, e as do `dev.minicode.app` não mudaram de data.
- Igual numa cópia reassinada com a proteção do macOS ligada (hardened runtime).
- Usei `HOME` e `CFFIXED_USER_HOME` juntos. Só com `HOME` não testei.

**O que o macOS grava fora da pasta temporária, mesmo assim:**

- `~/Library/Preferences/dev.minicode.app.qa.plist` real, com uma linha só (versão de uma lista interna do WebKit). Com o app final, a mesma linha iria para o `dev.minicode.app.plist` real, que já a tem.
- Cache de vídeo do sistema em `/var/folders`.
- Evitar abrir a janela de escolher pasta do sistema: ela grava a última pasta nas preferências reais.

**Conclusão:** o IGNIS.app final, com o identificador normal, pode ser aberto por nós, desde que com `HOME` e `CFFIXED_USER_HOME` temporários. Nenhuma versão com `dev.minicode.app` foi aberta nesta rodada.

## 3. Funções

| Área | O que foi feito | Resultado |
| --- | --- | --- |
| Abrir e copiar dados | Icarus antigo ajustado, depois IGNIS | Passou: preferências e tema iguais, pasta antiga sem mudança |
| Fechar e reabrir | Várias vezes | Passou: nada se perdeu |
| Arquivos e editor | Abrir, salvar com acento e emoji, arquivo mudado no disco (as duas escolhas) | Passou |
| Kanban | Criar, editar, mover, arquivar, voltar, excluir (Não e Sim) | Passou |
| Anotações | Criar, arquivar, abrir arquivada, voltar | Passou |
| Ajustes | Letra do editor muda e continua após reabrir | Passou |
| Git, repositório descartável | Status, diff, commit, envio para cópia local, histórico, grafo | Passou |
| Daily | Dia novo, excluir, escrever de novo | Passou |
| Fechar aba do terminal | Com `npm run dev &` e `nohup sleep 600 &` | Passou: tudo terminou |
| Fechar o app | Mesmos processos, dois terminais | Passou: saiu em menos de 0,3 s |
| Fechar o app com programa que se recusa a sair | Ignora os pedidos de encerrar | Passou: forçado, app saiu em 1,1 s |
| Sobra da cópia | Primeira abertura e abertura com dados já copiados | Passou |

**Daily:** em dia novo, "Excluir" e a data aparecem sem trocar de dia. Excluído logo após digitar, o dia não voltou (nem trocando de tela). Escrevendo de novo, voltou.

**Sobra da cópia:** só saiu a `ignis.copiando-<número que não existe>`. Ficaram `ignis`, `minicode`, `ignis.de-antes-1234`, `ignis.copiando-antigo`, a de um processo vivo, um atalho com nome de sobra e o que ele apontava.

**Sobre o primeiro teste do terminal:** o `nohup sleep 600` ficou vivo. A causa era a minha trava de teste, que bloqueava o comando `ps`, usado pelo app para achar os processos. Liberei só o `ps` e repeti: passou. Fica registrado que, se o `ps` falhar de verdade, o que foi posto em segundo plano com `nohup` continua rodando.

## 4. Defeitos conhecidos ainda abertos

Nenhum impede instalar.

| Defeito | Já existia na 0.7.0? | Como sei |
| --- | --- | --- |
| Painel Claude: as duas caixas desmarcadas ficam invisíveis | Sim | Visto antes; corrigido no `b6af203`, que não testei |
| Grafo na barra lateral: "Tela cheia" não faz nada | Sim | Repeti |
| Comando "Ir para Pull requests" abre a última aba, não os PRs | Sim | Repeti |
| Sem pasta aberta, comando como "Mostrar kanban" não faz nada | Sim | Repeti |
| Erro em inglês no rodapé quando a pasta não abre | Sim | Repeti, com a escolha da pasta simulada |
| Cadastro da conta: erro antigo continua no formulário | Sim, pelo código | Não repeti; o arquivo não mudou |
| Temas: "Fundo mais profundo" fica por baixo do campo da cor | Sim | Visto nos dois |
| Fotos do README ainda mostram o Icarus | Não se aplica | Arquivos sem mudança |
| Aviso de cópia que falhou diz "arquivo aberto em outro programa" mesmo quando é falta de permissão | Não (não há cópia) | Repeti |

**Fecharam desde a `0955b8f`:**

- Aviso de falha na cópia agora fica na tela até clicar em "Entendi". Testado.
- Pasta provisória da cópia interrompida sai na abertura seguinte. Testado.
- Daily de dia novo. Testado.
- Endereço de atualização aponta para o repositório novo. Só conferido no código, na rodada anterior.

## 5. O que ficou sem testar

- Janela, menu, Cmd+Q e copiar e colar de verdade no Mac. Minhas janelas ficam fora da tela.
- As caixas de confirmação do macOS: respondi por simulação.
- Navegador, Claude, GitHub e conta de verdade: tudo simulado, sem internet.
- Botão de atualizar.
- App final, com o identificador normal.
- Windows.
- A lista completa de funções: só o que este pedido listou.
- Letra nova e o contorno das caixas: entram na conferência do commit candidato.

## Antes de instalar

Vale o que já saiu da convivência: fechar o Icarus antes da primeira abertura, usar um dos dois no dia a dia e não sair da conta no IGNIS enquanto quiser o login no Icarus.

Capturas em `funcoes-bb8d666/`.
