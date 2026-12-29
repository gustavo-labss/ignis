# Referência da 0.7.0 (base f9e9eee)

| Item | Onde | Estado |
|---|---|---|
| Código só de leitura | `Shared/Projects/ignis-qa` | `npm ci` e `npm run build` passaram; nada alterado |
| Fotos de antes | `ignis-design/fotos/antes` | 141 fotos: 47 telas em 1440x900, 1100x700 e 900x560, com `varredura.txt` |
| Lista de funções | `qa/funcoes-0.7.0.md` | 462 itens em 31 seções, lidos do código |
| Dados de exemplo | `qa/gerar-dados.mjs` + `qa/formatos-0.7.0.md` | testado em pasta temporária: 136 itens conferidos |
| Roteiro da migração | `qa/roteiro-migracao.md` | escrito, não executado |
| Simulador de login e Firestore | `qa/nuvem-falsa.mjs` | testado só com `curl` |

As fotos são do app com dados simulados (`ferramentas/fotos-qa.mjs`), não do app empacotado.

## Telas sem foto
Navegador do bot ao vivo, "Nova equipe", alterações não salvas e conflito no disco, criar conta e recuperar senha, painel da Nuvem, anel de uso, lista de repositórios, "Nova worktree", detalhe de PR, menu da árvore de arquivos, barra de contexto do terminal, bot inativo, progresso de atualização, janelas nativas, erros de Git e de PR. Conferir essas pela lista de funções.

## Item 6: dá para testar a sincronização sem instalar nada?
**Sim, pela leitura do código; falta provar com o app.**
- O simulador em Node responde login, renovação de sessão e Firestore (ler, gravar tudo ou nada, conflito). No teste com `curl`: documento ausente 404, primeira gravação 200, gravação em conflito 409, leitura e lista corretas.
- O app só aceita o simulador em build de desenvolvimento (`--debug`), por `ICARUS_NUVEM`, com um `nuvem.json` falso no `HOME` temporário.
- **Não verificado:** nenhum `cargo` rodou; não se sabe se o `HOME` temporário isola o chaveiro e as preferências do WebKit.

## Problemas que já existem na 0.7.0

### Vistos nas fotos (dados simulados)
1. **Janela no tamanho mínimo (900x560):** a coluna direita fica cortada, a aba Diff some e os botões de commit aparecem pela metade. Prova: `fotos/antes/editor-900x560.png`.
2. **Bots sem equipe:** o botão "Criar equipe <nome da pasta>" passa da borda com nome longo. Prova: `fotos/antes/bots-lista-1440x900.png`.
3. **`scripts/varrer-telas.mjs` não funciona:** todas as fotos saem em branco e o script quebra no meio.

### Lidos no código, ainda não testados
1. "Ir para Pull requests" só abre o Grafo na aba em que estava (`App.tsx:542`, `GrafoView.tsx:33`).
2. "Tela cheia" não faz nada com o Grafo na barra lateral (`App.tsx:881`).
3. Daily: "Excluir" e "Dias anotados" não aparecem logo após escrever um dia novo (`Daily.tsx:48,153`).
4. Sem pasta aberta, alguns comandos da lista não fazem nada e não avisam (`App.tsx:501,796`).
5. Janela de bots diz que abriu no terminal mesmo quando falha (`JanelaBots.tsx:25`).
6. A seção Conta pode ficar em branco se a leitura da conta falhar (`TelaConta.tsx:13`).
7. A cópia de segurança é uma por dia para todas as contas: trocando de conta no mesmo dia, a segunda fica sem cópia (`sincronia/mod.rs:345-362`). A data do arquivo é em UTC.

## Riscos da troca para vigiar
- O macOS pode pedir permissão quando o IGNIS ler a senha "Icarus" do chaveiro.
- O botão Atualizar da 0.7.0 não vai oferecer o IGNIS: a primeira instalação é manual.
- Depois da migração, o que mudar na 0.7.0 não passa para o IGNIS neste computador.
