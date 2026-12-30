# P2: cofre de senhas

**Status:** esperando as decisões D1 a D6. O que não depende delas está feito (RF-1 a RF-5).

## Problema
Para um agente usar uma senha, hoje ela passa pela conversa ou fica num `.env` que ele lê. Nos dois casos o modelo vê a senha.

## Objetivo
A senha fica no cofre do sistema, e o agente a usa só por variável de ambiente, sem precisar vê-la.

## O que dá e o que não dá para garantir
O bot roda comandos com o seu usuário do Windows. Quem usa uma variável num comando também consegue transformá-la (inverter, fatiar) antes de imprimir, e quem roda com o seu usuário consegue pedir ao cofre do sistema o que você pode ler.

- **Dá para garantir:** a senha não fica em arquivo, não entra no pedido ao modelo, não volta para a tela e não aparece por acidente (um `printenv`, um erro de conexão que repete a senha).
- **Não dá:** barrar um agente que tente de propósito. Isso só com os bots num usuário separado do sistema, que é outro projeto.

## Requisitos
Feitos agora (valem com qualquer decisão):
- **RF-1** O valor fica só no cofre do sistema (Credenciais do Windows ou Chaves do macOS), separado da entrada da conta.
- **RF-2** Em disco fica só a lista de nomes (`~/.config/ignis/senhas.json`). Ela não vai para a nuvem. Arquivo que não deu para ler não é sobrescrito.
- **RF-3** O nome é o da variável: maiúsculas, números e `_`. Nomes que o sistema, o Git ou o Claude Code já usam são recusados.
- **RF-4** Em Configurações > Senhas dá para guardar, trocar e apagar. Não existe comando que devolva o valor.
- **RF-5** Existe o filtro que troca o valor (e as formas em base64, hexadecimal, endereço e JSON) por `«NOME oculta»`. Ainda não está ligado em lugar nenhum: onde ele entra depende de D1.

Depois das decisões:
- **RF-6** O agente recebe a senha conforme D1, D2 e D3.
- **RF-7** O que volta ao modelo, à tela e ao histórico passa pelo filtro do RF-5.
- **RF-8** O bot sabe quais nomes pode usar, nunca os valores.

## Decisões em aberto
| # | Pergunta | Recomendação |
|---|----------|--------------|
| D1 | A variável fica em todo o processo do bot (A) ou só no comando que precisa dela (B: `ignis cofre usar NOME -- comando`)? | **B.** Com A, qualquer `printenv` mostra a senha ao modelo. Com B, a variável não existe no ambiente do bot e a saída do comando passa pelo filtro. |
| D2 | Quais bots usam cada senha? | Lista por senha, marcada por você. Bot novo começa sem nenhuma. |
| D3 | Cada senha fica presa a um programa (ex.: só `psql`)? | **Sim**, recusando shells e interpretadores. É o que mais dificulta o desvio de propósito. |
| D4 | A lista de nomes vai junto na sincronização? | **Não.** O valor não sai do computador, e um nome sem valor só confunde. |
| D5 | Login em site pelo navegador do bot entra aqui? | **Não**, outro card: o navegador não usa variável de ambiente. |
| D6 | O bot continua podendo digitar uma senha que você escreve na conversa? | Sim para o que não está no cofre. Senha guardada no cofre, nunca pela conversa. |

Sem D1 a D3, o "o agente consegue usá-la pela variável de ambiente" do card **não** está pronto.

## Critérios de aceite
- [x] **CA-1** (RF-1, RF-2) Guardada uma senha, `senhas.json` tem o nome e não tem o valor.
- [x] **CA-2** (RF-3) `PATH`, `GH_TOKEN`, `GIT_X` e `nome com espaço` são recusados.
- [x] **CA-3** (RF-1) Cofre recusando, o nome não entra na lista.
- [x] **CA-4** (RF-5) O filtro cobre o valor puro, base64, hexadecimal, endereço e JSON.
- [ ] **CA-5** (RF-6) O bot usa a senha num comando e ela não aparece na resposta nem no histórico.

## Fora do escopo
- Isolar o bot em outro usuário do sistema.
- Ver ou copiar uma senha guardada.
- Terminais abertos por você (só entram se D1 for A).

## Riscos
- O filtro não pega transformação inventada na hora (texto invertido, uma letra por linha).
- Com `npm run provar`, o cofre usa uma entrada separada ("IGNIS Senhas (teste)") para não tocar nas de verdade.
