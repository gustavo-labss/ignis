# C6: plano

Base: `origin/ignis/0.12` mais a correção do PR #12 e o C12 (fila automática), ainda sem commit.

## Como
- **Regras sem tela** (`src/vigia/regras.ts`): recebem as tarefas, os sinais e a hora; devolvem as tarefas atualizadas e o que fazer. Não chamam modelo.
- **Sinal de avanço** (Rust, `bot.rs`): o Claude Code passa a rodar com `--output-format stream-json`; cada evento marca a hora e o último passo. Comando usando o processador também conta. Comando novo `bot_sinais`.
- **Registro** em `~/.config/ignis/vigia.json`, gravado a cada mudança por arquivo temporário e troca; fora da sincronização.
- **Retomada** pela fila do C12 (`interrompida`, falhas iguais). O vigia não tem segunda fila.
- **Telas:** pendências, cartões e Configurações, com os componentes de `src/ui`.

## Decisões (seguindo as recomendações da spec)
D1 terminou sem erro = concluída. D2 por pedido: 3 retomadas por tarefa, 60 recados, 30 execuções do vigia, US$ 10. D3 para na 3ª falha igual. D4 sem notificação do sistema.

**Conflito:** o C12 solta recados até o 80º; o D2 diz 60. Fica o C12 (pedido explícito) até o usuário decidir.

## Riscos
- `stream-json` muda a leitura da resposta de todos os bots: testar com respostas gravadas.
- Retomar gasta o plano; os tetos limitam.
