# C6: vigia dos agentes

**Status:** Rascunho

## Problema
O usuário passa tarefas aos agentes e só descobre que uma parou, ou que um agente travou, quando vai olhar. Um travado pode ficar até 2 horas assim, e o trabalho não anda sozinho até o fim.

## Objetivo
O próprio IGNIS acompanha as tarefas, retoma o que parou e mantém os agentes trabalhando até tudo terminar ou faltar uma decisão do usuário. A conferência não gasta tokens.

## Cenários
1. **Agente travado:** fica 10 minutos sem avançar. O vigia para e retoma de onde estava.
2. **App fechado no meio:** ao reabrir, as tarefas interrompidas continuam.
3. **Falta um ok:** um agente precisa fazer push. O usuário recebe a pergunta e os outros agentes seguem.
4. **Sempre o mesmo erro:** na terceira falha igual, o vigia desiste daquela tarefa, avisa e segue o resto.
5. **Build demorado:** um comando de 15 minutos que está trabalhando não gera alarme.

## Situação hoje
Lida na `origin/main` (`75becf2`, 0.11.0), só pelo código.
- O app recebe a resposta do bot só no fim: não há sinal de avanço durante a execução. O único limite é o de 2 horas.
- A fila de um bot para quando ele é parado, quando há erro ou quando o app fecha no meio. Recado além do 20º da cadeia fica retido até o usuário mandar.
- Cada execução de coordenador tem limites próprios: 6 idas e voltas, 20 tarefas, 5 bots criados e 3 níveis de delegação.
- Mensagens do usuário e recados ficam guardados enquanto são atendidos. Tarefa delegada, automação, horário marcado e "rodar" não ficam: se o app fecha no meio, somem sem registro.
- Delegar a um agente ocupado falha na hora.

## Requisitos

### Acompanhar
- **RF-1** Com o app aberto, inclusive minimizado, o vigia confere a cada 1 minuto. Vem ligado e pode ser desligado em Configurações.
- **RF-2** Cada tarefa fica em um estado: na fila, trabalhando, esperando a equipe, esperando você, travada, concluída, com erro, desistida, interrompida ou descartada.
- **RF-3** **Concluída** é o agente ter terminado a resposta sem erro e sem pergunta pendente. O vigia não julga se o trabalho ficou certo.

### Contexto de cada tarefa
- **RF-4** Toda tarefa é registrada quando é passada: mensagem do usuário, recado, delegação, automação e horário marcado.
- **RF-5** O registro tem o texto da tarefa, quem pediu, o agente, a pasta, a conversa, a tarefa de origem, o estado, o último passo, o que a equipe já entregou, as retomadas, as falhas e o gasto.
- **RF-6** O registro é salvo a cada mudança e continua lá depois de fechar ou encerrar o app à força. Fica só neste computador.

### O que conta como avanço
- **RF-7** Conta o agente escrever, usar uma ferramenta ou receber o resultado dela (inclusive um ajudante dele), e um comando que ele abriu estar usando o processador ou produzindo saída.
- **RF-8** Não conta o programa só estar aberto, o tempo passar ou a animação na tela.
- **RF-9** Depois de 10 minutos sem avanço, o agente é **travado**. O tempo em que o computador dormiu não conta.
- **RF-10** Não é travado quem espera a equipe, o usuário ou a vez na fila.
- **RF-11** Um único comando com mais de 30 minutos, ou um agente de quem o vigia não consegue saber se avançou, vira pergunta. Nada é parado.

### Retomar e reatribuir
- **RF-12** O vigia retoma sozinho o que travou, falhou ou foi interrompido: o mesmo agente, na mesma conversa. Se a conversa não existir mais, começa outra com o contexto do registro.
- **RF-13** Toda retomada manda conferir o que já foi feito antes de repetir uma ação.
- **RF-14** Se o agente não puder fazer a tarefa (inativo, excluído ou desistência), ela volta para quem passou, com o contexto e a falha. O coordenador escolhe outro membro; se quem passou foi o usuário, o app pergunta. O vigia não escolhe agente.
- **RF-15** Agente ocupado recebe a tarefa na fila, em vez de ela falhar.
- **RF-16** Retomar usa as mesmas permissões do agente. O vigia nunca as aumenta.
- **RF-17** Sem internet, o vigia espera e tenta depois; isso não conta como retomada, e as tentativas sem rede têm teto próprio para não repetirem para sempre. Com o limite do plano esgotado ele **não** tenta de novo sozinho: a fila do agente fica parada e o usuário decide, esperando a renovação ou trocando de conta antes de mandar seguir. *(era "espera e tenta depois" nos dois casos; mudou para combinar com a troca de conta, que é escolha do usuário)*
- **RF-18** Tarefa interrompida há mais de 24 horas só é retomada se o usuário confirmar. No máximo 3 retomadas rodam ao mesmo tempo.

### O que o vigia não pode
- **RF-19** Recado do vigia nunca vale como ok do usuário, e o agente recebe isso escrito. *(recomendação do Ignis)*
- **RF-20** O que o usuário parou não é retomado, nem as tarefas que saíram dele. *(recomendação do Ignis)*

### Recados e tetos
- **RF-21** O limite de 20 recados por cadeia continua. Com tarefa em aberto e dentro dos tetos, o vigia libera o bloco seguinte de 20; no teto, pergunta. *(tetos no lugar de tirar o limite: recomendação do Ignis; valores em D2)*
- **RF-22** Cada pedido original tem teto de retomadas por tarefa, de recados, de execuções iniciadas pelo vigia e de gasto estimado, somando a equipe toda — inclusive o que os ajudantes já concluídos ou falhados gastaram, e o que ficou de antes de o app fechar. Atingido um teto, o vigia pergunta antes de continuar; cada "Continuar" dá um teto novo inteiro ao pedido.
  - O teto de gasto é um freio das retomadas automáticas, não um limite de gasto: o valor é uma estimativa somada da equipe, execução parada no meio entra como zero (o custo só chega na resposta) e a conta só é conferida na hora de retomar uma travada, nunca interrompendo execução em andamento.
- **RF-23** Os limites de cada execução do coordenador continuam valendo.

### Quando para
- **RF-24** O vigia segue até não haver tarefa que possa andar sozinha. Para quando:
  - tudo está concluído;
  - o que resta espera o usuário: uma resposta, um ok ou a liberação de um teto;
  - uma tarefa tem 3 falhas iguais (mesmo agente, mesmo erro ou travamento no mesmo passo): só ela é abandonada. *(recomendação do Ignis; o usuário pode desligar, e os tetos continuam)*
- **RF-25** Ação que exige ok (commit, push, PR, merge, apagar, banco de dados, produção, instalar, comprar, enviar mensagem a outras pessoas) vira pergunta. As outras tarefas seguem. A resposta do usuário chega ao agente como mensagem dele.
- **RF-26** Há um botão **Parar tudo**, que para o que o vigia retomou e suspende as retomadas até o usuário religar.

### Pendências e avisos
- **RF-27** Há um lugar único com o que não terminou, o motivo e as perguntas, com **Retomar** ou **Descartar**. Quando espera o usuário, **Responder** abre a conversa. Descartar pode ser desfeito e não apaga a conversa.
- **RF-28** Se o app não estiver na frente, uma pergunta nova chama atenção na barra de tarefas ou no Dock. Há uma pergunta por motivo, e ela some se deixar de fazer sentido.

### Qualidade
- **RQ-1** Conferir não chama nenhum modelo. Cada retomada é uma execução, gasta tokens e conta no teto.
- **RQ-2** Uma conferência não trava a tela e leva menos de 1 segundo com 20 agentes.
- **RQ-3** O vigia não lê o texto das conversas para saber se houve avanço.
- **RQ-4** Vale para Mac e Windows.

## Critérios de aceite
Com agentes de teste e relógio simulado, sem gastar tokens.
- [ ] **CA-1** (RF-1, RF-9, RF-12) Dado um agente parado, então em até 11 minutos ele é retomado na mesma conversa.
- [ ] **CA-2** (RF-7, RF-9) Dado um agente que avança a cada 9 minutos, então nunca é travado.
- [ ] **CA-3** (RF-7, RF-11) Dado um comando usando o processador, então nada acontece aos 10 minutos e há pergunta aos 30.
- [ ] **CA-4** (RF-10) Dado um coordenador esperando um membro travado, então só o membro é retomado.
- [ ] **CA-5** (RF-4, RF-6, RF-12) Dada uma delegação em andamento e o app encerrado à força, quando reabre, então é retomada e o resultado chega ao coordenador.
- [ ] **CA-6** (RF-12) Dada uma conversa que não existe mais, então a nova recebe o texto da tarefa e o que já foi entregue.
- [ ] **CA-7** (RF-14, RF-15) Dado um membro inativo, então a tarefa volta ao coordenador; dado um ocupado, ela espera na fila.
- [ ] **CA-8** (RF-17) Dado sem internet, então não conta retomada e a tarefa segue quando a rede volta; dado o limite do plano esgotado, então a fila fica parada com o motivo na tela e só anda quando o usuário manda.
- [ ] **CA-9** (RF-19, RF-25) Dado um agente que precisa de ok, então há pergunta, os outros seguem e nenhum texto do vigia conta como resposta.
- [ ] **CA-10** (RF-20) Dada uma tarefa parada pelo usuário, então nem ela nem as que saíram dela voltam.
- [ ] **CA-11** (RF-21, RF-22) Dada uma cadeia que se repete, então passa de 20 recados e para no teto com pergunta.
- [ ] **CA-12** (RF-24) Dadas 3 falhas iguais, então só aquela tarefa é abandonada; com a opção desligada, ela para no teto de retomadas.
- [ ] **CA-13** (RF-26, RF-27, RF-28) Parar tudo interrompe e suspende; as pendências mostram o motivo; minimizado, o app chama atenção.
- [ ] **CA-14** (RF-1, RQ-1) Em instalação nova vem ligado; sem tarefas, não inicia execução alguma.

## Nos Quadros
Vale junto com a spec 005 (automações prontas).

- **RF-29** O vigia pode ser ligado e desligado em Configurações ou no bloco **Vigia dos agentes** dos Quadros. É um só: mudar num lugar muda no outro, e não há um segundo motor.
- **RF-30** Os dois tempos são ajustáveis nos mesmos lugares: o intervalo de conferência (1 minuto, de 1 a 60) e o tempo para considerar travado (10 minutos, de 2 a 120). Onde esta spec diz 1 e 10 minutos, vale o ajustado.
- **RF-31** O bloco entrega um texto ao bloco seguinte quando há novidade: travamento, retomada, pergunta, tarefa abandonada ou tudo concluído. O texto diz o agente, a tarefa em uma linha e o que aconteceu. Sem novidade, nada segue.
- **RF-32** O texto que segue para um bot não vale como ok do usuário, e esse bot gasta o plano como qualquer outro.

- [ ] **CA-15** (RF-29, RF-30) Dado o tempo de travado mudado para 3 minutos no bloco, então Configurações mostra o mesmo e um agente parado é retomado em até 4 minutos.
- [ ] **CA-16** (RF-31) Dado um travamento, então o bloco seguinte recebe o texto uma vez; nas conferências sem novidade, não recebe nada.

## Telas
Só na janela principal, com os componentes da base. Cada estado entra nas fotos de tela.

1. **Cartões no canto**, como os avisos das automações. Não são janela modal, não pegam o foco e ficam até serem fechados ou deixarem de valer. No máximo 3, depois "e mais N nas pendências". Fechar um cartão não para nada.
   - Retomada: "<Agente> travou. Retomei de onde parou." Botão "Parar". Não chama atenção na barra ou no Dock.
   - Comando longo: "<Agente> está no mesmo comando há 30 min. Está certo?" Sem sinal: "Não consigo saber se <Agente> avançou." Botões nos dois: "Esperar mais", "Parar", "Parar e retomar" (dica: "Pode repetir o que já foi feito").
   - Ok ou dúvida: "<Agente> precisa de você: <pergunta>". Botão "Responder", que abre a conversa.
   - Teto: "Cheguei ao limite de <o quê> nesta tarefa." Botões "Continuar" e "Parar aqui".
   - Mais de 24 horas: "Há tarefas interrompidas. Retomar?" Botões "Retomar" e "Descartar".
   - Desistência: "Parei de tentar: <agente> falhou 3 vezes do mesmo jeito."
2. **Pendências:** botão "N pendências" na barra de baixo, só quando houver. A lista mostra perguntas e travadas primeiro, com agente, primeira linha da tarefa, motivo e há quanto tempo.
   - Motivos: "Travada, retomando", "Esperando você: <pergunta>", "Teto atingido", "3 falhas iguais", "Terminou com erro", "Interrompida ao fechar", "Fila parada", "Parada por você", "Recado retido pelo limite", "Agente inativo neste computador" e "Agente ocupado".
   - Botões: "Retomar" e "Descartar". Em "Esperando você", "Responder" no lugar de "Retomar". Sem como retomar, o botão fica desativado e diz por quê.
   - Descartar mostra "Tarefa descartada. Desfazer" e mantém a conversa.
   - No topo, "Parar tudo". Depois de usado: "Retomadas suspensas" e "Religar". Lista vazia aberta: "Nada pendente."
3. **Configurações, seção "Vigia":** "Vigiar os agentes" (ligada), "Conferir a cada" (1 min), "Considerar travado após" (10 min) e "Desistir após 3 falhas iguais" (ligada).
   - Texto: "Retoma quem travou e avisa quando precisa de você. Conferir não gasta o plano; retomar gasta. Só funciona com o IGNIS aberto."
   - Desligada, não confere, não retoma e não avisa. As tarefas continuam registradas e listadas nas pendências.

## Fora do escopo
- Julgar a qualidade do que foi entregue.
- Perceber um agente que avança sem sair do lugar (os tetos limitam o gasto).
- Vigiar com o app fechado.
- Terminais dos bots abertos à mão e cartões do Kanban, que não têm dono.

## Decisões
- Pedido do usuário: o vigia retoma, guarda o contexto e mantém todos trabalhando até terminar.
- "Dúvida vira pergunta": na dúvida o vigia pergunta, e a dúvida ou o pedido de ok de um agente chega ao usuário. Para isso o agente marca a pergunta na resposta, sem execução extra.
- Escolhas técnicas, podem mudar: 30 minutos por comando, 24 horas para retomar sem confirmar e 3 retomadas ao mesmo tempo.
- **Aviso:** retomando sozinho, agentes com acesso total agem sem ninguém olhando. Pedir o ok é uma regra dada ao agente: hoje o app só bloqueia o push forçado.
- **[DECIDIR] D1.** "Terminou sem erro" basta para contar como concluída? Recomendo que sim: conferir o conteúdo gastaria tokens.
- **[DECIDIR] D2.** Tetos por pedido: recomendo 3 retomadas por tarefa, 60 recados, 30 execuções do vigia e US$ 10 de custo estimado.
- **[DECIDIR] D3.** Manter a parada em 3 falhas iguais? Recomendo que sim.
- **[DECIDIR] D4.** Aviso só no app e na barra ou no Dock, ou também notificação do sistema? Recomendo sem notificação por enquanto.
