# Navegador do agente só dentro da IDE, com mouse visível

**Status:** implementada em 30/12/2026, menos o que está em "Decisões suas" (card P2 do Kanban)

## Problema
O navegador do bot é uma janela do Chrome jogada para fora da tela: aparece na barra de tarefas, fecha quando a execução
acaba e não mostra onde o mouse dele está.

## O que dá para fazer no Tauri
| Pedido | Dá? | Como |
| --- | --- | --- |
| Chrome fora da barra de tarefas | Sim | `--headless=new`: o mesmo Chrome ou Edge, sem janela nenhuma. Testado no Windows com Edge 159: 16 processos, 0 janelas. |
| Ver dentro da IDE | Sim, como imagem | O Tauri não embute um Chrome numa tela. A IDE pede uma foto pelo protocolo de depuração (já era assim) a cada 0,5 s com o bot rodando. Não é vídeo. |
| Mouse grande | Sim | O clique do Playwright não desenha cursor. Um script na página anota a posição e a IDE desenha o mouse por cima da foto. |
| Continuar aberto entre execuções | Sim | Quem abre o navegador passa a ser o IGNIS; o Playwright só se liga nele (`cdpEndpoint`). Testado: o navegador sobrevive à saída do Playwright. |
| Clicar e digitar pela IDE | Sim, mas não feito | Daria para repassar mouse e teclado pelo mesmo protocolo. Ver decisão 2. |

## Requisitos
- **RF-1** O navegador do bot roda sem janela: nada na barra de tarefas nem no Dock.
- **RF-2** Só abre quando o bot usa uma ferramenta do navegador.
- **RF-3** O painel mostra a página e um mouse grande, sempre; sem movimento ainda, no meio. Clique pisca.
- **RF-4** Clicar na imagem amplia dentro da IDE.
- **RF-5** Continua aberto enquanto o bot roda, espera a equipe, fez uma pergunta, tem mensagem na fila, falhou ou foi parado.
- **RF-6** Fecha quando a tarefa termina bem, pelo botão do painel, ao excluir o bot, ao trocar de conta e ao fechar o IGNIS.
- **RF-7** "Entrar nos sites" continua abrindo uma janela de verdade (é você usando), fechando antes a escondida.
- **RF-8** O painel começa aberto para quem nunca o fechou.

## Critérios de aceite
- [ ] **CA-1** (RF-1) Com o bot navegando, nenhum ícone do Chrome ou Edge aparece.
- [ ] **CA-2** (RF-3) O mouse acompanha onde o bot clica, inclusive dentro de iframe.
- [ ] **CA-3** (RF-5) O bot faz uma pergunta: a página continua no painel; respondido, ele segue dela.
- [ ] **CA-4** (RF-6) Tarefa concluída ou IGNIS fechado: nenhum processo do navegador do bot sobra.

## Limites
- Site que recusa navegador sem janela (o nome dele diz `HeadlessChrome`) pode bloquear ou pedir login de novo.
- Cada bot esperando mantém um navegador aberto (centenas de MB).
- Recado mandado a um colega não conta como espera: o IGNIS não sabe se o bot aguarda resposta.
- O vigia deixa de somar o processador do navegador ao medir se o bot avança.
- No Mac não foi testado.

## Decisões suas
1. Se um site bloquear: deixar o bot se apresentar como Chrome comum, ou abrir janela só para esse bot? Hoje: nenhum dos dois.
2. Quer clicar e digitar na página pelo próprio painel (login e código por SMS sem abrir janela)?
3. Bot parado ou travado mantém o navegador até você fechar pelo painel ou fechar o IGNIS. Quer um prazo?
