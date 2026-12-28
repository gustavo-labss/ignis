# Conta e sincronização

As contas (email e senha) ficam no Firebase Authentication e os dados no Cloud Firestore. O Icarus fala direto com eles; não há servidor próprio. Sem conta, nada sai do computador.

## Preparar a nuvem (uma vez, por quem distribui o Icarus)

1. Em <https://console.firebase.google.com>, crie um projeto. O plano grátis (Spark) basta e não pede cartão.
2. **Authentication > Sign-in method:** ligue **Email/senha**. Deixe "Link do email" desligado.
3. **Authentication > Templates:** escolha o idioma português.
4. **Firestore Database > Criar banco de dados:** edição **Standard**, modo de **produção**, região `southamerica-east1` (São Paulo). A região não pode ser trocada depois.
5. **Firestore Database > Regras:** cole o conteúdo de [firestore.rules](firestore.rules) e publique. Sem isso, ninguém consegue gravar.
6. **Configurações do projeto > Seus apps > Web (`</>`):** registre um app chamado Icarus e copie o trecho `firebaseConfig`.
7. Ponha `apiKey` e `projectId` em `src-tauri/src/sincronia/nuvem.json`. Eles identificam o projeto e não são segredo: quem protege os dados são as regras do passo 5.

Para testar antes de compilar, cole o trecho em **Configurações > Conta** do próprio Icarus.

## O que fica na nuvem

- `contas/{id}`: o índice, com o nome de cada arquivo e a marca do conteúdo.
- `contas/{id}/arquivos/{nome}`: o texto atual e o anterior. O que foi apagado fica marcado como apagado, com o texto.

Quem administra o projeto no Firebase consegue ler esses dados no console. Quem usa pode excluir a conta e tudo o que há nela em **Configurações > Conta**.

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

Antes da primeira mudança do dia que vem de fora, uma cópia do que havia vai para `~/.config/minicode/copias` (as 15 últimas).
