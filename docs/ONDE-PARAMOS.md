# Onde paramos (29/12/2026, 17:30)

Para continuar em outra máquina. O que já existia antes deste dia está em [CONTINUAR.md](CONTINUAR.md).

## Versões

| Versão | Onde | Situação |
| --- | --- | --- |
| 0.8.0 | `main` (`4735666`) | Instalada no Windows. Tem a fila de mensagens. |
| 0.8.1 | `ignis/kanban`, PR #8 | Imagens nas tarefas do Kanban. CI passou no Windows e no Mac. Falta o parecer do QA, testar e o merge. |
| Tela de Git, etapas 1 a 3 | `ignis/git`, PR #7 (rascunho) | Falta testar e o merge. |

Merge na `main` só com o ok do Gustavo. Cada versão nova ganha um número.

## Próximos passos

1. **0.8.2:** delegar em segundo plano (`src/robos.ts`, `src/fila.ts`), com o resultado voltando pela fila. A conversa não pode travar por mais de 1 minuto.
2. **0.8.2:** bot cujo código não está na máquina (`origem:` sem `pasta:`, ou pasta que não existe) fica cinza e inativo, com o aviso "O código em que este agente trabalha está em outro servidor".
3. **0.8.2:** `src-tauri/src/sincronia/nuvem.json` com o projeto `ignis-16f30`.
4. **Kanban:** cofre de senhas, entregue aos agentes só como variáveis de ambiente.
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
cd ~/workspace/ignis && git switch ignis/kanban && npm ci && npm test
```

Nunca `npm run tauri dev`: use `npm run provar`.
