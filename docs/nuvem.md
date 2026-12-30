# Conta e sincronização

As contas (email e senha) ficam no Firebase Authentication e os dados no Cloud Firestore. O IGNIS fala direto com eles; não há servidor próprio. Sem conta, nada sai do computador.

## Preparar a nuvem (uma vez, por quem distribui o IGNIS)

1. Em <https://console.firebase.google.com>, crie um projeto. O plano grátis (Spark) basta e não pede cartão.
2. **Authentication > Sign-in method:** ligue **Email/senha**. Deixe "Link do email" desligado.
3. **Authentication > Templates:** escolha o idioma português.
4. **Firestore Database > Criar banco de dados:** edição **Standard**, modo de **produção**, região `southamerica-east1` (São Paulo). A região não pode ser trocada depois.
5. **Firestore Database > Regras:** cole o conteúdo de [firestore.rules](firestore.rules) e publique. Sem isso, ninguém consegue gravar.
6. **Configurações do projeto > Seus apps > Web (`</>`):** registre um app chamado IGNIS e copie o trecho `firebaseConfig`.
7. Ponha `apiKey` e `projectId` em `src-tauri/src/sincronia/nuvem.json`. Eles identificam o projeto e não são segredo: quem protege os dados são as regras do passo 5.

Para testar antes de compilar, cole o trecho em **Configurações > Conta** do próprio IGNIS.

## O que fica na nuvem

- `contas/{id}`: o índice, com o nome de cada arquivo e a marca do conteúdo.
- `contas/{id}/arquivos/{nome}`: o texto atual e o anterior. O que foi apagado fica marcado como apagado, com o texto.

Vão anotações, dailies, kanban, skills, tipos de projeto, preferências e os bots (função, memória e conversas). As imagens anexadas às tarefas (`anexos-kanban`) e às conversas dos bots (`bots/<id>/anexos`) vão junto; o código dos projetos, a pasta de cada bot, os logins do Chrome deles e as senhas ficam só no computador.

Quem administra o projeto no Firebase consegue ler esses dados no console — **inclusive as imagens das conversas**. Quem usa pode excluir a conta e tudo o que há nela em **Configurações > Conta**.

### Imagens, em pedaços

Um documento do Firestore cabe em 1 MB, e uma imagem de 5 MB não cabe em um. Cada imagem vira base64 e é gravada em pedaços de 900 000 bytes, com o nome `<pasta>/<arquivo>.1de4`, `.2de4`… Só quando todos os pedaços estão lá a imagem conta como enviada; um envio interrompido no meio deixa pedaços soltos, que são ignorados e reenviados depois.

Dentro dos arquivos, o caminho da imagem é sempre o curto (`anexos-kanban/<nome>`), e não o caminho absoluto deste computador: o mesmo texto serve nos dois sistemas. Na chegada, cada computador põe de volta o caminho dele. O caminho de outro computador — inclusive um do Windows com `\`, ou um que depois da letra do disco repete a pasta deste — fica como está e não vira imagem desta conta.

O texto vai primeiro e as imagens depois, uma de cada vez: uma imagem que não abre ou que a conta recusa vira aviso na barra de baixo e continua pendente, sem segurar o que você escreveu nem carregar todas as imagens na memória de uma vez. As imagens só são gravadas aqui depois de respondida a pergunta sobre o que sairia deste computador.

**Anexos de uma tarefa mudados nos dois computadores:** ficam os dois. A junção é item por item, contra a última versão em comum — o que um computador tirou de propósito sai, e o que o outro pôs fica.

Arquivo maior que 5 MB ou texto que não é legível não sobem: aparecem em **Configurações > Conta**, com o nome e o motivo, e continuam aqui. Sobe só o que é mesmo imagem e está mesmo dentro da pasta de anexos: um arquivo de texto com nome `.png`, ou uma ligação para outro lugar do disco, fica onde está. Na chegada vale o mesmo limite do envio — 5 MB e no máximo 8 pedaços —, e o que não for imagem não vira arquivo aqui.

**A imagem que você remove do IGNIS continua guardada na sua conta.** A sincronização nunca apaga imagem: um computador que ficou dias sem abrir ainda pode precisar dela para não perder o anexo de um cartão. Para tirar de vez, exclua a conta em **Configurações > Conta**.

### Tamanho, no plano grátis

O Spark dá 1 GiB guardado e 20 000 gravações por dia. As imagens são o que pesa: 2,7 MB de anexos viram cerca de 3,6 MB em base64, ou umas 16 gravações. Cada sincronização só grava o que mudou.

## Ao fechar o app

Fechar o IGNIS envia o que falta para a conta antes de sair, mas nunca prende: a janela mostra o que está acontecendo e os botões de sair aparecem desde o primeiro instante. Com bot ou automação trabalhando, ele avisa antes de parar. Sem internet ou com a sessão vencida, ele diz o motivo e as mudanças ficam salvas no computador para a próxima vez.

O que você escreve durante o próprio envio também vai: terminado o envio, o IGNIS confere de novo e manda o que ficou para trás, até três vezes. Passadas elas, ele fecha e o resto vai na próxima abertura.

Se a gravação neste computador não deu certo — disco cheio, pasta sem permissão —, fechar não segue como se estivesse tudo salvo: a janela mostra o motivo, com **Voltar ao IGNIS** ou **Fechar mesmo assim**. Gravar e conferir têm prazo: passado ele, a janela aparece com os botões em vez de a tela ficar parada.

Quando a sincronização tiraria muita coisa deste computador (porque saiu da conta), ela pergunta antes. Até a resposta, nada é apagado aqui nem enviado para lá.

## Nada se perde

- Antes de cada mudança que vem de fora, uma cópia do que havia vai para `~/.config/ignis/copias/<conta>`: ficam as 15 últimas de cada conta, e a 16ª apaga a mais velha. Não há prazo — uma cópia só sai quando chegam 15 mais novas. As duas listas contam separado: 15 cópias do dia e 15 de antes de tirar, para que um dia de muitas mudanças vindas de fora não leve junto as cópias de dias atrás. Duas cópias feitas no mesmo segundo são duas. No Mac e no Linux, a pasta é `0700` e os arquivos `0600`: só o dono do computador lê.
- O que sai daqui por ter saído da conta vai para `~/.config/ignis/excluidos` (e os bots para `bots-excluidos`), com a hora no nome quando já existe um arquivo com aquele nome.
- O envio é por lotes. O computador só passa a considerar a versão nova como a "última em comum" quando o envio inteiro foi aceito.

## Dois IGNIS de versões diferentes

Uma versão antiga ignora o que não conhece, e ao enviar só reescreve o que ela mesma conhece: os pedaços das imagens continuam na conta e voltam inteiros no computador que tem a versão nova. Na versão antiga, uma tarefa com imagem mostra o caminho curto no lugar da imagem — nada se perde.

## Como as versões se juntam

Cada computador guarda a última versão em comum com a nuvem. O que mudou só de um lado vale; quando os dois mudaram:

| O quê | Como fica |
| --- | --- |
| Anotação e skill | Linhas diferentes se juntam. Na mesma linha, ficam as duas versões |
| Daily e memória dos bots | As linhas dos dois lados |
| Kanban, tipos de projeto | Tarefa por tarefa e campo por campo |
| Bot | Cada configuração por si. A função mudada nos dois lados: fica a deste computador, com aviso |
| Conversas dos bots | As dos dois lados, por hora |
| Apagado de um lado e mudado do outro | Fica o que mudou |
| Imagem anexada | Nunca é apagada pela sincronização; falta aqui, vem de lá |

## Para depois: o índice num documento só

O índice da conta (`contas/{id}`) é um documento do Firestore, e um documento cabe em 1 MB. Ele guarda o nome de cada arquivo e a marca do conteúdo, mais o nome de cada pedaço de imagem: com muitos arquivos e muitas imagens, esse documento cresce até o limite, e aí a sincronização inteira para de gravar.

Ainda não há conta perto disso, e a correção muda o formato na nuvem (o índice passaria a ser dividido, com as versões antigas tendo de continuar lendo o de hoje). Fica para um card próprio, do Controlador: aqui só o registro de que o limite existe e de onde ele bate.
