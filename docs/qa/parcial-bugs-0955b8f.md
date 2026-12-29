# QA IGNIS: bugs abertos na 0955b8f

29/12. A rodada no Mac terminou. **Nada foi testado no Windows.** Nenhum bug impede o uso no Mac; um impede publicar (B1).

Fotos na pasta `bugs-0955b8f/`. As contas e os dados que aparecem são inventados.

## 1. Bugs confirmados

| Nº | Gravidade | Tela | Resumo | Também na 0.7.0? |
| --- | --- | --- | --- | --- |
| B1 | barra a publicação | Atualizar | Procura versão nova no endereço antigo | Não se aplica |
| B2 | importa | Claude | Caixas desmarcadas ficam invisíveis | Sim |
| B3 | importa | Grafo | "Tela cheia" não faz nada na barra lateral | Sim |
| B4 | detalhe | Rodapé | Aviso de falha na migração some | Não (não há migração) |
| B5 | detalhe | Disco | Pasta provisória fica para trás | Não (não há migração) |
| B6 | detalhe | Inicial | Brilho do planeta cortado em quadrado | Não (não há planeta) |
| B7 | detalhe | README | Fotos com o nome e o logo antigos | Não se aplica |
| B8 | detalhe | Comandos | "Ir para Pull requests" não abre os PRs | Sim |
| B9 | detalhe | Daily | "Excluir" e a data não aparecem em dia novo | Sim |
| B10 | detalhe | Rodapé | Erro em inglês quando a pasta não abre | Sim |
| B11 | detalhe | Comandos | Sem pasta aberta, o comando não faz nada | Sim |
| B12 | detalhe | Conta | Erro antigo continua no formulário | Pelo código, sim |

### B1. Atualizar aponta para o endereço antigo (barra a publicação)
- **Como ver:** lido no código da 0955b8f. O botão não aparece em montagem local, então não dá para repetir na tela.
- **Esperava:** `gustavo-labss/ignis`.
- **Aconteceu:** `gustvex/ignis`.
- **Situação:** o commit `1497c80` troca o endereço. Não testei esse commit.
- **Foto:** não há.

### B2. Caixas invisíveis no painel Claude (importa)
- **Passos:** abrir uma pasta; abrir o painel Claude; olhar "Incluir arquivo aberto" e "Incluir diff do Git" desmarcadas.
- **Esperava:** um quadradinho vazio ao lado de cada texto.
- **Aconteceu:** só o texto. Não dá para saber que é uma opção de marcar.
- **0.7.0:** igual, nas duas caixas.
- **Fotos:** `D4-caixas-ignis.png`, `D4-caixas-070.png`. O erro no rodapé da primeira foi provocado pelo teste.

### B3. "Tela cheia" do Grafo na barra lateral (importa)
- **Passos:** clicar com o botão direito em Grafo, no topo; "Mandar para: Barra da direita"; abrir o Grafo na barra; clicar em "Tela cheia".
- **Esperava:** o Grafo ocupar a janela.
- **Aconteceu:** nada muda.
- **Foto:** `A2-tela-cheia-070.png` (0.7.0, depois do clique).

### B4. Aviso de falha na migração some (detalhe)
- **Passos:** antes de abrir o IGNIS pela primeira vez, tirar a permissão de leitura de uma anotação em `.config/minicode` (no Mac, `chmod 000`; no Windows, pelas permissões do arquivo, não testado). Fazer isso só com dados de teste. Abrir o IGNIS e depois abrir uma pasta.
- **Esperava:** aviso inteiro e visível até a pessoa ler.
- **Aconteceu:** aparece cortado em uma linha, o texto inteiro só na dica, e "Pasta aberta…" passa por cima. Nenhum dado se perde.
- **Fotos:** `D1-aviso-cortado.png` (caminhos cobertos), `D1-aviso-some.png`.

### B5. Pasta provisória fica para trás (detalhe)
- **Passos:** com dados de teste, pôr um arquivo de 500 MB na pasta de um bot em `.config/minicode`; abrir o IGNIS; encerrar o processo durante a cópia; abrir de novo.
- **Esperava:** não sobrar nada da cópia interrompida.
- **Aconteceu:** a migração termina, mas `.config/ignis.copiando-<número>` fica no disco (11 MB no teste; pode ser maior).
- **Foto:** não há, não aparece na tela.

### B6. Brilho do planeta cortado (detalhe)
- **Passos:** abrir o IGNIS sem pasta.
- **Esperava:** brilho redondo, sumindo no fundo.
- **Aconteceu:** borda quadrada em volta do planeta.
- **Foto:** `D3-brilho-quadrado.png` (ampliada e clareada para dar para ver).

### B7. Fotos do README antigas (detalhe)
- **Passos:** abrir as imagens de `docs/fotos/`.
- **Esperava:** nome IGNIS e logo do planeta.
- **Aconteceu:** ainda mostram "Icarus", o visual roxo e a asa.
- **Foto:** os próprios arquivos de `docs/fotos/`.

### B8. "Ir para Pull requests" (detalhe)
- **Passos:** abrir o Grafo e deixar em "Branches"; ir para o Editor; abrir Comandos e escolher "Ir para Pull requests".
- **Esperava:** abrir na aba "PRs".
- **Aconteceu:** abre em "Branches", a última usada.
- **Foto:** `A1-ir-para-prs.png`.

### B9. Daily de um dia novo (detalhe)
- **Passos:** Anotações, Daily; escolher uma data sem nada; escrever em "Ontem" e esperar.
- **Esperava:** aparecer o botão "Excluir" e a data na lista de baixo.
- **Aconteceu:** nenhum dos dois aparece. Pelo código, voltam ao trocar de dia; não conferi.
- **Foto:** `A3-A4-daily-e-erro-070.png` (0.7.0, dia 15/12).

### B10. Erro em inglês no rodapé (detalhe)
- **Passos:** fazer o app abrir uma pasta que não existe. Só reproduzi simulando a resposta da janela de escolher pasta; no uso normal é difícil.
- **Esperava:** frase em português.
- **Aconteceu:** `No such file or directory (os error 2)`.
- **Foto:** `A3-A4-daily-e-erro-070.png`, no rodapé.

### B11. Comando sem pasta aberta (detalhe)
- **Passos:** abrir o app sem pasta; Comandos; "Mostrar kanban"; Enter.
- **Esperava:** abrir o kanban ou dizer por que não abre.
- **Aconteceu:** a lista fecha e a tela inicial fica igual. O "Abra uma pasta para começar." do rodapé já estava lá antes. Outros comandos fazem o mesmo.
- **Fotos:** `A5-comando-antes.png`, `A5-comando-depois.png`.

### B12. Erro antigo no cadastro (detalhe)
- **Passos:** Conta, "Criar conta"; na tela "Confirme seu email", clicar "Já confirmei" sem confirmar; clicar "Usar outro email".
- **Esperava:** formulário limpo.
- **Aconteceu:** "O email ainda não foi confirmado." continua, junto do aviso de senha curta.
- **0.7.0:** o código desse formulário é idêntico; não repeti na tela.
- **Foto:** `A6-erro-antigo-no-cadastro.png`.

## 2. O que já passou

- **Segurança do teste:** as 5 travas (identificador de teste, pasta e preferências isoladas, chaveiro de teste, nuvem simulada).
- **Migração:** os cenários do roteiro (primeira e segunda abertura, apagar e reabrir, falha, app morto na cópia, atalho, duas aberturas juntas, volta à 0.7.0). Nenhum dado perdido e a pasta antiga sem alteração.
- **Conta e tema:** tema preservado, login não volta depois de sair, 0.7.0 e IGNIS na mesma conta (com conflito, sem rede e erro 500).
- **Funções:** 431 de 462 ok. Entre as testadas, nenhuma função da 0.7.0 sumiu.
- **Fechar e reabrir:** sincroniza antes de fechar, encerra os processos e reabre a pasta pedida.
- **Marca:** o selo descartado não apareceu no app, nos ícones nem nas janelas.

## 3. O que falta testar

| O que | Itens | Tempo estimado | Depende de |
| --- | --- | --- | --- |
| Janela, teclado e menu do Mac de verdade | JAN-37 a 40, TER-17, CMD-14, CMD-17 | 30 min | Liberar o controle do computador para o QA, ou uma pessoa fazer |
| Navegador de verdade | BCF-12, NAV-01, 02, 04 | 20 min | Mesmo acima |
| Mensagens e falhas difíceis de provocar | TER-11, TER-32, GRA-08, BR-09, BR-10, WT-11, BOT-06, EXP-06, CFG-07, COM-03, JT-09, JB-06, SYN-06 | 45 min | Alguns podem não ser possíveis |
| Atualizar | ATU-01, ATU-05 | sem estimativa | Uma versão publicada |
| Não dá para chegar | WT-10 | nenhum | O Grafo mostra o aviso dele antes, como na 0.7.0 |
| Commit `1497c80` e o visual novo | Comparação com a 0.7.0 em três tamanhos | 1 h 30 | Receber o commit |
| Windows | Instalar, abrir, migrar, terminais, atualizar | sem estimativa | Um Windows; não tenho como testar daqui |
