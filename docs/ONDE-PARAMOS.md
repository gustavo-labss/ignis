# Onde paramos (29/12/2026, 19:30)

Para continuar em outra máquina. O que já existia antes deste dia está em [CONTINUAR.md](CONTINUAR.md).

## Versões

| Versão | Onde | Situação |
| --- | --- | --- |
| 0.10.0 | `ignis/engrenagens` | Engrenagens no lugar dos ícones de bots e terminais, no rodapé e no ícone do aplicativo, com as caras de pronto e de erro. Falta juntar na `main`. |
| 0.9.0 | `main` | Junta tudo: fila de mensagens, imagens nas tarefas do Kanban (PR #8), tela nova do Git, etapas 1 a 3 (PR #7), e a regra dos bots para senha passada na conversa. |
| 0.10.0 | `ignis/assistente` | A Ignis vem com o IGNIS (`src/ignis.ts`): sempre no alto, comanda todos os bots e adota a que o usuário já tinha. Vem com oito skills de coordenação (`src/ignisSkills.ts`). Falta o ok para entrar na `main`. |

As branches `ignis/kanban`, `ignis/git` e `ignis/senha-nos-bots` já estão na `main`: trabalho novo sai de uma branch a partir dela.

Merge na `main` só com o ok do Gustavo. Cada versão nova ganha um número.

## Próximos passos

1. **Próxima versão:** delegar em segundo plano (`src/robos.ts`, `src/fila.ts`), com o resultado voltando pela fila. A conversa não pode travar por mais de 1 minuto.
2. **Próxima versão:** bot cujo código não está na máquina (`origem:` sem `pasta:`, ou pasta que não existe) fica cinza e inativo, com o aviso "O código em que este agente trabalha está em outro servidor".
3. **Próxima versão:** `src-tauri/src/sincronia/nuvem.json` com o projeto `ignis-16f30`.
4. **Cofre de senhas:** os agentes fazem login recebendo a senha só como variável de ambiente, nunca pela conversa.
5. **Kanban:** criar issue no GitHub com facilidade quando der erro.
6. **Kanban:** navegador do agente só dentro do IGNIS (fora da barra de tarefas), com ponteiro grande, e aberto até a tarefa terminar de verdade.
7. **Tela de Git, etapas 4 a 8:** diff no centro; fetch, pull e branches; stash, cherry-pick e revert; PRs e worktrees; mensagem de commit por IA. README e fotos ainda mostram o Git antigo.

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
