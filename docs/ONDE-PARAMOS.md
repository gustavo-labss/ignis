# Onde paramos (29/12/2026, 19:30)

Para continuar em outra máquina. O que já existia antes deste dia está em [CONTINUAR.md](CONTINUAR.md).

## Versões

| Versão | Onde | Situação |
| --- | --- | --- |
| 0.12.0 | `ignis/0.12`, espera o ok | A Ignis e os coordenadores respondem na hora e avisam quando a equipe termina (`src/robos.ts`). Guarda do Git para os bots (`src-tauri/src/guarda.rs`). Commit e envio conferem a branch da confirmação. |
| 0.11.0 | `main` | Junta a Ignis com as skills (`src/ignis.ts`, `src/ignisSkills.ts`) e as engrenagens no lugar dos ícones. Corrige perda de dados na sincronização, nos arquivos dos bots e ao salvar, e o commit com conflito aberto ou renomeio. |
| 0.9.0 | `main` | Junta tudo: fila de mensagens, imagens nas tarefas do Kanban (PR #8), tela nova do Git, etapas 1 a 3 (PR #7), e a regra dos bots para senha passada na conversa. |

As branches `ignis/kanban`, `ignis/git` e `ignis/senha-nos-bots` já estão na `main`: trabalho novo sai de uma branch a partir dela.

Merge na `main` só com o ok do Gustavo. Cada versão nova ganha um número.

## Próximos passos

1. **Próxima versão:** bot cujo código não está na máquina (`origem:` sem `pasta:`, ou pasta que não existe) fica cinza e inativo, com o aviso "O código em que este agente trabalha está em outro servidor".
2. **Próxima versão:** `src-tauri/src/sincronia/nuvem.json` com o projeto `ignis-16f30`.
3. **Cofre de senhas:** os agentes fazem login recebendo a senha só como variável de ambiente, nunca pela conversa.
4. **Kanban:** criar issue no GitHub com facilidade quando der erro.
5. **Kanban:** navegador do agente só dentro do IGNIS (fora da barra de tarefas), com ponteiro grande, e aberto até a tarefa terminar de verdade.
6. **Tela de Git, etapas 4 a 8:** diff no centro; fetch, pull e branches; stash, cherry-pick e revert; PRs e worktrees; mensagem de commit por IA. README e fotos ainda mostram o Git antigo.

## Da auditoria da 0.9.0, ainda aberto

- A guarda do Git lê o comando que o bot roda, não o programa que ele escreve: um script pode ainda forçar um push no acesso "Tudo". Proteger a `main` no GitHub fecha isso.
- Excluir um bot pela tela, esvaziar uma anotação ou excluir uma daily ainda apaga de vez.
- Falha ao guardar a credencial na troca de conta pode misturar os dados das duas (`sincronia/mod.rs`).
- Colagem grande no terminal pode travar a janela.
- Imagens do Kanban não sincronizam, e o instalador baixado não tem o hash conferido.

## Problemas menores anotados

- Bot acionado por commit pode entrar em laço.
- Bot só de leitura pode acionar um bot automático.
- "Parar" logo no início pode não parar.
- Mensagem urgente no meio de uma automação mistura as respostas.
- A delegação usa a equipe do começo da execução.
- O `CLAUDE.md` ainda cita `ignis/atual` como base.

## Para começar

```sh
git clone https://github.com/gustavo-labss/ignis ~/workspace/ignis
cd ~/workspace/ignis && git switch -c ignis/minha-tarefa && npm ci && npm test
```

Nunca `npm run tauri dev`: use `npm run provar`.
