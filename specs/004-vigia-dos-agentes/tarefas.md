# C6: tarefas

- [x] **T1** Regras do vigia, com testes (CA-1 a CA-4, CA-10, CA-12, CA-14, só nas regras). CA-11 (recados) vem do C12.
- [x] **T2** Rust: sinal de avanço (`stream-json`, processador) e `bot_sinais`. O processador é medido no Mac e no Windows: comando parado por 10 minutos é interrompido e retomado, mesmo que só esteja esperando a rede (ok do usuário em 30/12).
- [x] **T3** O que não passa pela fila fica em `emAndamento` e volta por ela ao abrir; o resultado da delegação chega a quem pediu (CA-5). Sem arquivo novo. Acima de 24 h espera o usuário (RF-18) e agente ocupado espera a vez (RF-15). Falta: o fluxo dos Quadros seguir depois da retomada (com o T7).
- [x] **T4** A conferência a cada minuto: travado é parado e retomado (CA-1); rede e limite do plano esperam sem contar falha (CA-8); o tempo em que o computador dormiu não conta.
- [x] **T5** Configurações, pendências (Retomar, Responder, Descartar, Desfazer, Parar e retomar) e "Parar tudo".
- [x] **T6** Pergunta marcada pelo agente, pendência com Responder e chamada no Dock ou na barra (CA-9).
- [ ] **T7** Bloco nos Quadros, junto com o C7 (CA-15, CA-16): fica para a frente dos Quadros, que é a dona da lista "Prontas".
- [x] **T8** Cada pendência diz responsável, pedido, feito e falta; a travada tem ícone, palavra e filete. Os avisos viram cartões no canto (no máximo três, "e mais N nas pendências"), na mesma pilha dos Quadros.
