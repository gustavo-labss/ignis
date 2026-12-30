# IGNIS

Editor de código pessoal do Gustavo, para Windows e macOS: Tauri 2 (Rust em `src-tauri/`) e React 19 com Vite (`src/`). Antes se chamava Icarus. O que está pronto, o que falta e a ordem ficam em [docs/CONTINUAR.md](docs/CONTINUAR.md); o plano completo, em [docs/PLANO.md](docs/PLANO.md). Leia o primeiro antes de começar uma tarefa.

## Conferir o que você fez

| Comando | O que faz | Precisa de |
| --- | --- | --- |
| `npm run build` | Guarda visual, tipos e compilação da interface | Node 22.18+ |
| `npm test` | Regras da interface, em `testes/` | Node 22.18+ |
| `npm run telas` | Fotografa todas as telas com dados de exemplo, em `.provas/telas` | Chrome ou Edge |
| `npm run telas -- bots` | Só as telas com "bots" no nome | Chrome ou Edge |
| `cargo test --lib --locked` (em `src-tauri`) | Regras do Rust | Rust |
| `npm run provar` | Abre o app em desenvolvimento, com dados de teste em `.provas/dados` | Rust |

- Mudou a interface: rode `npm run build`, `npm test` e `npm run telas`, e **olhe as imagens** antes de dizer que ficou bom.
- Mudou o Rust: rode `cargo test`. Sem Rust neste computador, diga isso no resultado; um pull request faz o GitHub compilar e testar no Windows e no Mac.
- Tela nova ou estado novo entra na lista de `scripts/varrer-telas.mjs`. Regra nova entra em `testes/` ou nos testes do módulo em Rust.
- Nunca use `npm run tauri dev` direto: ele abre os dados de verdade do Gustavo e disputa os bots com o IGNIS instalado. Use `npm run provar`.

## Regras do projeto

- **Tudo modular.** Um assunto por arquivo; regra sem tela separada da tela (`quadros/fluxo.ts` e `quadros/Quadros.tsx` são o exemplo).
- **Tudo é componente.** Botão, campo, seletor, lista, modal e ícone vêm de `src/ui`. Ícone é sempre `<Icone nome="..." />`: um tamanho só (`--icone`), desenhos em `src/ui/desenhos.ts`. O rosto de bot e terminal é sempre `<Engrenagem />`; qual aparece em quem está em `src/rosto.ts`.
- **Cor e medida só por variável**, de `src/neo.css` e do tema. A guarda visual falha com cor na mão, medida solta, controle cru ou `<svg>` solto; os números de exceção dela só podem cair.
- **Visual mínimo e escuro.** A referência é a versão 0.7.0 (`f9e9eee`): só mudaram nome, logo, cores, letra, margem entre os menus e as páginas, rolagem, ícones e, desde a 0.10.0, as engrenagens. Fundo do tema padrão continua quase preto.
- **Texto para o usuário em português simples**, curto, dizendo o que aconteceu e o que fazer. Código e comentários também em português, no estilo que já está no arquivo.
- **Windows e Mac sempre.** Diferença de sistema fica em `src-tauri/src/platform.rs`. O Gustavo trabalha no Windows: caminho com `\\?\`, acento, espaço no nome, CRLF e arquivo aberto por outro programa acontecem todo dia.
- **Nada do usuário se perde.** Grava em arquivo temporário e troca; excluir move para uma pasta de excluídos; arquivo que não deu para ler nunca é sobrescrito. O que é do usuário fica em `~/.config/ignis` e precisa ir junto na sincronização (`src-tauri/src/sincronia/dados.rs`).
- **Nada de segredo no código.** O repositório é público.

## Git

- Trabalhe em `ignis/atual` ou numa branch sua a partir dela. **Nunca na `main`**: cada push nela publica uma versão.
- Antes de começar, `git pull`. Commit só com build e testes passando, mensagem em português dizendo o que mudou para quem usa.
- Push e pull request só quando o pedido disser.

## Onde está cada coisa

- `src/App.tsx`: janela, menus e telas. `src/barras.ts`: o que há em cada barra.
- `src/janelas.ts` e `src/JanelaDeTela.tsx`: cada tela na janela dela. `src/entreJanelas.ts`: o que uma janela conta às outras. `src/ponte.ts`: o que as outras pedem à principal, que é quem roda bots e automações.
- `src/robos.ts` e `src-tauri/src/bot.rs`: bots. `src/equipe.ts`: a equipe pronta e como um coordenador delega. `src/ignis.ts`: a Ignis, a assistente que vem com o programa; `src/ignisSkills.ts`: as skills dela (vão em toda conversa: curtas).
- `src/quadros/`: desenhos e automações. `src-tauri/src/sincronia/`: conta e nuvem ([docs/nuvem.md](docs/nuvem.md)).
- `src-tauri/src/migracao.rs` e `src/migracao.ts`: a passagem do Icarus para o IGNIS. O nome antigo só pode aparecer ali e onde um comentário explica.
