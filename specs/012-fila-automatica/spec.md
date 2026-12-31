# C12: fila automática

**Status:** Aprovada em 30/12/2026 (ordem do usuário: specs não esperam ok)

## Problema
Mensagens paradas na fila de um bot só andam se o usuário mandar uma por uma.

## Objetivo
A fila anda sozinha, a não ser que o usuário tenha parado o bot.

## Requisitos
- **RF-1** Fila parada porque o IGNIS fechou retoma sozinha ao abrir. A mensagem interrompida volta mesmo quando o app encerra o bot ao fechar.
- **RF-2** Mensagem que falhou volta para a fila e é repetida depois de 1 minuto e depois de 5. Na 3ª falha igual, para. Com erros diferentes, para na 6ª.
- **RF-3** Recado retido pelo limite de 20 sai sozinho até 3 vezes por tarefa (blocos até o 80º recado). Depois, o usuário decide.
- **RF-4** Bot parado pelo usuário não retoma, nem solta recados.
- **RF-5** Recado solto ou repetido continua marcado como de bot, nunca como ok do usuário.
- **RF-6** Mensagem repetida ou retomada avisa que foi interrompida e manda conferir o que já foi feito.
- **RF-7** A fila diz o que vai acontecer: se tenta de novo sozinha ou se espera o usuário.
- **RF-8** "Enviar agora" zera a conta de falhas. "Tentar de novo" não duplica a mensagem.

## Critérios de aceite
- [x] **CA-1** (RF-1, RF-6) Fechado no meio, ao abrir a mensagem sai sozinha, com o aviso.
- [x] **CA-2** (RF-2) Falha é repetida só depois da espera; na 3ª igual não repete mais e nada some.
- [x] **CA-3** (RF-3, RF-5) Em círculo, os bots param no 81º recado; os soltos seguem marcados como de bot.
- [x] **CA-4** (RF-4) Parado pelo usuário, o relógio não mexe.
- [x] **CA-5** (RF-8) "Tentar de novo" deixa uma só cópia.

## Fora do escopo
- Tarefa delegada, automação, horário marcado e "rodar" sem mensagem: não passam pela fila.
- Chave para desligar, teto de gasto e detectar agente travado (é o C6).

## Riscos
- Repetir gasta o plano e pode refazer uma ação; o RF-6 reduz, não impede.
- Uma mensagem que faça o app fechar volta a cada abertura, até o usuário parar o bot.
- Só funciona com o IGNIS aberto.
- O C6 (vigia) trata o mesmo assunto e deve partir destas regras, sem repeti-las.
