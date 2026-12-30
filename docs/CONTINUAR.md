# Contitens 4 e 5 ainda não começou.6. Branch: `ignis/atual`. Ela tem tudo o que foi feito depois da `main` (0.7.0).
Passou pelos testes automáticos e por testes do app inteiro no Linux, e o instalador do Windows foi provado no Wine.
**Num Windows e num Mac de verdade ainda falta conferir**; por isso não entrou na `main`.

## Abrir no Windows

Se houver mudanças sem enviar neste computador, guarde-as primeiro numa branch própria:

```powershell
git config user.name "gustvex"
git config user.email "171323839+gustvex@users.noreply.github.com"
git status
git switch -c trabalho/windows
git add -A
git commit -m "trabalho do Windows antes do IGNIS"
```

Confira a lista do `git status` antes do `git add`: o repositório é público. O e-mail acima é o anônimo
do GitHub, para o pessoal não aparecer nos commits.

Depois, puxe a versão nova:

```powershell
git remote set-url origin https://github.com/gustavo-labss/ignis.git
git push -u origin trabalho/windows   # só se criou a branch acima
git fetch origin
git switch ignis/atual
npm install
npm run provar
```

`npm run provar` abre o app com dados de teste. Nunca use `npm run tauri dev` direto: ele abre os seus dados de verdade.
Os testes da interface pedem Node 22.18 ou mais novo (`node --version`).

**Antes de abrir o IGNIS pela primeira vez**, feche o Icarus e os navegadores dos bots e copie a pasta
`%USERPROFILE%\.config\minicode` para outro lugar. O IGNIS copia os dados dela para
`%USERPROFILE%\.config\ignis` e não altera a antiga, mas isso nunca foi testado no Windows.

## O que está pronto no código

- Nome Icarus trocado por IGNIS, com cópia dos dados, das preferências e do login antigos.
- Tema IGNIS como padrão, cores novas e logo do planeta.
- Endereço do repositório trocado para `gustavo-labss/ignis`, inclusive no botão Atualizar.

**Regra do visual:** a 0.7.0 é a referência. Só mudam nome, logo e cores. Desde 29/12, menus,
botões, abas, tela inicial e confirmações estão de volta como eram. Única diferença de arrumação: em janela
baixa, a tela inicial rola até o topo em vez de cortar o logo. Detalhes em [PLANO.md](PLANO.md).

**Exceções pedidas pelo Gustavo, prontas (29/12):**

- letra nova da interface (GFS Neohellenic, em `src/letra.css`);
- barra de rolagem fina, na cor de destaque (`src/rolagem.css`);
- espaço maior entre os três menus e as páginas (`--folga-do-menu`, em `App.css`);
- ícones menores, todos do mesmo tamanho, num componente só (`src/ui/Icone.tsx`);
- Abrir pasta acima de Arquivos; o planeta saiu do menu e fica no meio do rodapé (desde a 0.11.0, é a engrenagem);
- engrenagens nos bots, nos terminais e no ícone do aplicativo, num componente só (`src/ui/Engrenagem.tsx`);
- módulo **Quadros** (`src/quadros/`): desenho livre e automações na mesma tela infinita, com a visão de todas;
- **outra janela**: todo item do menu principal abre numa janela própria, pelo botão da tela, pelo botão direito no
  item ou pelos comandos (`src/janelas.ts`, `src/entreJanelas.ts`, `src/JanelaDeTela.tsx`, `src-tauri/src/janelas.rs`);
- instalador que tira o Icarus antigo sem apagar os dados (`src-tauri/windows/trocar-icarus.nsh`).

## Quem está com o quê

Para ninguém fazer o mesmo trabalho em dobro. Atualizado em 29/12/2026.

| Reservado | Onde mexe |
|---|---|
| Tela de Git nova, pelo [desenho](prototipos/git-ignis/ESPEC.md). Grafo, tela única no centro, commit e push prontos na branch `ignis/git`; falta a parte que precisa de Rust | `src/git/`, a ligação dela em `App.tsx` e `JanelaDeTela.tsx`, `Repos`, a parte de Git de `src-tauri/src/git/`, `lib.rs`, `pr.rs`, `ambientes.rs` |

**Livre para o Gustavo, no Windows:**

- fazer a conferência da próxima seção: só um Windows de verdade responde;
- corrigir o que aparecer nela, fora dos arquivos da tabela.

Se um bug cair num arquivo da tabela, anote os passos aqui e envie: a equipe corrige.

## Bugs abertos

Todos foram achados lendo o código; nenhum foi visto acontecendo num Windows.

1. **Terminal de bot com pasta própria (Windows): corrigido em 29/12, falta conferir num Windows.**
   A pasta ia no formato `\\?\C:\...`, que o `cmd` não aceita. Para conferir: crie um bot com uma pasta fora
   do projeto aberto, abra o bot no terminal e veja em que pasta ele começou.
2. **Cópia dos dados antigos com programas abertos (Windows): corrigido em parte em 29/12, falta conferir.**
   A trava do Chrome dos bots não entra mais na cópia, e o IGNIS insiste por até 2 segundos se o antivírus
   segurar a pasta. Se outro arquivo estiver preso, nada se perde: uma janela diz o que fechar, o IGNIS usa a
   pasta antiga naquela sessão e tenta de novo na próxima abertura.
   Para conferir: com o navegador de um bot aberto pelo Icarus, abra o IGNIS pela primeira vez.
3. **Verificação de erros que passa do tempo deixava programas rodando: corrigido em 29/12, falta conferir
   num Windows.** O limite de tempo em `run()` (`src-tauri/src/verificar.rs`) encerrava só o programa
   principal; agora encerra o grupo inteiro, como o fechamento de um terminal. Para conferir: num projeto em
   que o ESLint ou o `dotnet` leve mais de 3 minutos, espere o aviso "demorou demais" e procure `node` ou
   `dotnet` no Gerenciador de Tarefas.
4. **O botão Atualizar não tem o que baixar.** O repositório novo ainda não tem nenhuma versão publicada.
   As compilações do GitHub voltaram a funcionar em `gustavo-labss`: em 29/12 saíram os instaladores de
   Windows e Mac de uma branch antiga, ainda Icarus. O IGNIS ainda não foi compilado lá.

## O que conferir no Windows

1. **Primeira abertura:** anotações, quadro, bots, tema e login do Icarus aparecem no IGNIS, e a pasta
   `.config\minicode` continua igual.
2. **Segunda abertura:** nada é copiado de novo nem volta ao estado antigo.
3. **Terminal:** abrir o PowerShell e o Claude Code, colar com Ctrl+V, copiar com Ctrl+C, fechar.
4. **Bots:** rodar, parar no meio, abrir no terminal e abrir o navegador.
5. **Arquivos:** abrir e salvar um arquivo com acento e quebra de linha do Windows; o Git só deve mostrar
   a linha mudada.
6. **Verificação de erros** ao salvar num projeto com ESLint e num de .NET.
7. **Conta:** a mesma conta aberta aqui e na 0.7.0 em outro computador, sem um apagar o que é do outro.
8. **Instalador:** ele tira o Icarus sozinho e não apaga os dados. Conferir que o Icarus sumiu do menu Iniciar e que
   anotações, quadro e bots continuam lá.
9. **Mensagens com acento:** abrir uma pasta que não é do Git, ou enviar para um endereço que não existe, e ver
   se o erro aparece sem símbolos no lugar dos acentos (`run_cmd`, em `lib.rs`).
10. **Bots com o antivírus ligado:** salvar a função de um bot várias vezes seguidas. Se aparecer "Acesso
    negado (os error 5)", anote: a troca do arquivo não insiste como a cópia dos dados (`write`, em `bot.rs`).
11. **Trava do Chrome:** com o navegador de um bot aberto, ver se o arquivo preso se chama mesmo `lockfile` e se
    há outro preso na pasta do perfil.
12. **Sobra de cópia interrompida:** com o IGNIS fechado, crie a pasta vazia `%USERPROFILE%\.config\ignis.copiando-999999`
    e abra o app. Ela tem que sumir, e as pastas `ignis` e `minicode` ficam como estavam (`limpar_sobras`, em
    `migracao.rs`).

13. **Outras janelas:** levar cada item do menu para outra janela, com dois monitores se houver; escrever nela e fechar;
    fechar o IGNIS com um arquivo não salvo na janela do Editor (a pergunta aparece lá).
14. **Quadros:** desenhar, montar uma automação com um bot de verdade e deixar uma com hora marcada.

## Próximos passos, nesta ordem

1. ~~Visual da 0.7.0, letra nova, margens, rolagem, ícones, nome e marca.~~ **Feito em 29/12.** Corrigir o que
   aparecer na conferência no Windows.
2. ~~Achar o Node instalado por nvm, fnm ou Volta e encerrar também os filhos de um processo.~~ **Feito em
   29/12**, em `src-tauri/src/platform.rs`: o `.nvmrc` do projeto manda na versão do Node, e fechar um
   terminal leva junto o shell, o Claude Code e os comandos dele, inclusive os que ficaram em segundo plano.
   Só continua rodando o serviço que se desligou por completo do terminal (como o do `tmux` ou do Docker).
   Um comando aberto só com `nohup ... &` também é encerrado.
3. Tela de Git nova, pelo [desenho](prototipos/git-ignis/ESPEC.md). Na branch `ignis/git` já estão o grafo novo e a
   tela única no centro (lista, grafo e detalhe), com commit e push; o Git saiu da coluna da direita. Falta, com
   Rust: diff no centro e arquivos com + e −; fetch, pull e branches; stash, cherry-pick e revert; criar e juntar
   PR e mexer em worktree; sugestão de mensagem por IA.
4. Autocompletar que entende o código: React, Node e Nest; depois Vue; depois Angular. Se houver gente
   livre, anda junto com o item 3.
5. Depurar passo a passo: Node e Nest; depois o navegador.

Ferramentas, versões, licenças e cuidados de cada item estão em [PLANO.md](PLANO.md). A construção dos
itens 3, 4 e 5 ainda não começou.

## Testes

```powershell
npm test
npm run build
cd src-tauri
cargo test --locked
```

### Achar o Node como o Finder faz (Mac e Linux)

Um app aberto pelo Finder recebe um PATH curto, sem o Node do nvm, do fnm ou do Volta. Para provar que
o IGNIS acha o Node assim mesmo, rode o teste com esse PATH curto (ele depende do Node deste
computador, por isso não entra no `cargo test` normal):

```bash
cd src-tauri
cargo test --locked --no-run                       # mostra o caminho do executável de teste
env -i HOME="$HOME" PATH=/usr/bin:/bin:/usr/sbin:/sbin \
  <executável de teste> --ignored --nocapture finder
```

Ele imprime onde achou o Node. Acrescentando `SHELL=/bin/zsh` e apontando `NVM_DIR`, `FNM_DIR` e
`VOLTA_HOME` para uma pasta vazia, a busca passa a depender só da pergunta ao shell do usuário.
Pelo Finder mesmo: abra o app, crie um bot com navegador e veja se ele reclama de Node.

## Combinado entre os computadores

- Antes de começar: `git pull`. Ao terminar: `git push`. Sempre em `ignis/atual`.
- Nada vai direto para a `main`: cada push nela publica uma versão nova.
- O que a equipe está fazendo só aparece em `ignis/atual` depois de revisado e testado.
