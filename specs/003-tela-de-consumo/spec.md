# Tela de consumo do Claude

**Status:** Rascunho de 30/12/2026, aguardando o ok do usuário. Sem código.

**Falta o exemplo:** as quatro imagens citadas no card (`1798604533188-3`, `…204-4`, `…209-5`, `…215-6`) não estão neste computador. Nomes, ordem e textos abaixo vêm só do card; nada visual foi conferido.

## Problema
O painel de uso mostra só quanto resta do plano (sessão e semana). Não diz quanto foi gasto, em quê, nem quando.

## Objetivo
Uma tela com o consumo real do Claude, aberta pelo ícone de gráfico do painel de uso.

## Requisitos
- **RF-1** O ícone de gráfico do painel do Claude (barra lateral direita) fecha o painel e abre a tela no centro, com a aba dela ativa no dock. O mesmo vale no cartão aberto pelo anel do rodapé.
- **RF-2** Seções, nesta ordem: **Seus planos** (recolhível); **custo total e resumo**; **Custo por dia**; **Totais**; **Distribuição** (Modelo, Agente, Dia, Habilidade); **datas da coleta**; **Sobre essas estimativas**.
- **RF-3** Só números reais. Sem dado, a seção diz que ainda não há e o que fazer.
- **RF-4** O gráfico de 24 h e 7 dias que hoje abre dentro do painel passa para "Seus planos": nada some.
- **RF-5** Custo é estimativa: tokens × preço público por modelo, separando entrada, saída, gravação e leitura de cache. Aparece em US$, marcado como estimativa.
- **RF-6** Cada resposta do Claude conta uma vez só.
- **RF-7** O histórico não some quando o Claude Code apaga as conversas antigas.
- **RF-8** Modelo sem preço na tabela aparece com os tokens e "sem preço"; não entra calado como zero.
- **RF-9** A leitura não trava a tela e, depois da primeira, lê só o que mudou.
- **RF-10** Guarda só números, datas e nomes (modelo, agente, habilidade, pasta, conta). Nunca o texto das conversas.
- **RF-11** Igual no Windows e no Mac, só com componentes de `src/ui` e variáveis do tema.

## O que o IGNIS já grava
| Onde | O que tem | Serve para |
| --- | --- | --- |
| `claude-usage*.json` | último `rate_limits` de cada conta | Seus planos |
| `claude-usage-history.jsonl` | % de sessão e semana, até 2000 amostras | gráfico de 24 h e 7 dias |
| `contexto/<terminal>.json` | último JSON de cada terminal | nada aqui |

Nenhum deles guarda tokens, custo, modelo, agente ou habilidade.

## O que falta coletar
A fonte são as conversas do Claude Code (`~/.claude/projects/**/*.jsonl`), que todas as contas compartilham. Conferido neste computador, só pelos nomes dos campos: cada resposta traz data, modelo, tokens (entrada, saída, cache), pasta, branch, sessão e, quando há, o agente e a habilidade.

Três cuidados:
1. **Linhas repetidas.** A mesma resposta aparece em várias linhas (46.919 linhas para 22.578 respostas na amostra). Somar linha a linha dobra o custo. Vale o último número de cada resposta.
2. **Apagadas em 30 dias.** É o padrão do Claude Code, e a conversa mais antiga aqui é de 30/11. O IGNIS precisa guardar o total de cada dia em `~/.config/ignis/consumo/`, sem cortar, e levar na sincronização (um arquivo por computador, para um não sobrescrever o outro).
3. **A conversa não diz a conta.** Para separar o gasto por conta, gravar daqui para a frente a ligação sessão → conta, pelo script de status (terminais) e pelo que roda os bots. O que veio antes fica como "conta não identificada".

## Critérios de aceite
- [ ] **CA-1** (RF-1) Clicar no ícone fecha o painel, abre a tela no centro e marca a aba.
- [ ] **CA-2** (RF-2) Seções e textos batem com o exemplo, no Windows e no Mac.
- [ ] **CA-3** (RF-5, RF-6) Uma conversa de teste com linhas repetidas soma o valor calculado à mão.
- [ ] **CA-4** (RF-7) Apagada a conversa, o dia já contado continua igual.
- [ ] **CA-5** (RF-8) Modelo desconhecido aparece como "sem preço".
- [ ] **CA-6** (RF-9, RF-10) Com 1 GB de conversas a tela abre sem travar; o arquivo guardado não tem texto de conversa.
- [ ] **CA-7** (RF-3, RF-4) Sem dados, cada seção avisa; o gráfico de 24 h e 7 dias continua acessível.

## Fora do escopo
- Fatura real da Anthropic e conversão para reais.
- Teto de gasto e alertas.
- Consumo do claude.ai e de computadores sem o IGNIS.

## Riscos
- O formato das conversas não é contrato público e pode mudar numa versão do Claude Code.
- A tabela de preços envelhece; a data dela aparece em "Sobre essas estimativas".
- Quem assina um plano não paga por token: o valor é o equivalente pela API, e a tela diz isso.
- A primeira leitura só recupera os últimos 30 dias.

## Perguntas para o usuário
1. Pode mandar as quatro imagens do exemplo? Sem elas os textos e o desenho não fecham.
2. Entram as conversas de todo o Claude Code deste computador (recomendado) ou só as abertas pelo IGNIS?
3. "Agente" é o subagente do Claude Code (recomendado, é o que as conversas gravam) ou o bot do IGNIS?
4. Período: seguir o exemplo; se ele não disser, 7 e 30 dias e "tudo"?
