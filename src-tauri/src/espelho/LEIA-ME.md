# Espelho dos dados (fase 1 do repositório)

Exporta bots, memórias, skills, cards por projeto, anotações, daily e quadros em `.md`, numa pasta com git local. **Não envia nada.** Leva só a conta em uso. Nunca vão: conversas, permissões, credenciais, navegador, outras contas do computador e excluídos.

## Comandos

`espelho_exportar({ pasta?, preferencias? })`: sem `pasta`, usa a da conta em uso (a última escolhida ou `repo-dados/<conta>` dentro dos dados do IGNIS). A pasta de uma conta é recusada para as outras, também ao restaurar. Só aceita pasta vazia, nova ou que já é um espelho. `preferencias` é o mesmo mapa texto → texto da troca de conta.

```
{ pasta, arquivos, removidos, commit, aviso,
  barrados: [{ arquivo, linha, tipo, trecho, marca }],   // parecem ter senha ou dado pessoal
  fora: [{ arquivo, motivo }] }
```

`espelho_liberar({ arquivo, marca })`: o usuário diz que aquela linha não é segredo. Vale só neste computador e só para a conta em uso.

`espelho_restaurar({ pasta })` → `{ arquivos, fora, preferencias }`: grava só o que não existe aqui; nunca passa por cima. A interface aplica `preferencias`.

## Limites

- A barreira barra senha, chave, CPF, NIS, código familiar, e-mail, telefone e campos de nome ou endereço do SISCAD, no texto e no nome do arquivo (`linha: 0`). Não pega nome ou endereço solto, nem lê imagem.
- Imagens dos cards não vão: falta o usuário decidir.
- Ainda não há exportação de um projeto só.
