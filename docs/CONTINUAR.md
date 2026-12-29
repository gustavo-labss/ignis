# Continuar daqui

Retrato de 29/12/2026. Branch: `ignis/atual`. Ela tem tudo o que foi feito depois da `main` (0.7.0)
e **ainda não passou pela revisão do QA**. Por isso não entrou na `main`.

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
npm run tauri dev
```

**Antes de abrir o IGNIS pela primeira vez**, feche o Icarus e copie a pasta
`%USERPROFILE%\.config\minicode` para outro lugar. O IGNIS copia os dados dela para
`%USERPROFILE%\.config\ignis` e não altera a antiga, mas isso nunca foi testado no Windows.

## O que está pronto no código

- Nome Icarus trocado por IGNIS, com cópia dos dados, das preferências e do login antigos.
- Tema IGNIS como padrão, logo do planeta, medidas e componentes base do design novo.
- Endereço do repositório trocado para `gustavo-labss/ignis`, inclusive no botão Atualizar.

## O que falta conferir (possíveis bugs)

1. Windows: nada deste código foi aberto num Windows de verdade.
2. Cópia dos dados antigos no app montado e a mesma conta aberta aqui e na 0.7.0.
3. Botão Atualizar com o endereço novo. A primeira instalação do IGNIS é manual.
4. Icarus e IGNIS ficam instalados lado a lado no Windows. A proposta está em
   [windows-troca-de-nome.md](windows-troca-de-nome.md) e ainda não foi feita.
   Ao remover o Icarus, **não** marque a opção de apagar os dados: o IGNIS usa a mesma pasta.

## Próximos passos, nesta ordem

1. Corrigir os bugs que aparecerem e fechar nome e marca.
2. Achar o Node instalado por nvm, fnm ou Volta (`search_path`, em `src-tauri/src/platform.rs`) e, no
   Mac, encerrar também os filhos de um processo (`kill_tree`).
3. Autocompletar que entende o código: React, Node e Nest; depois Vue; depois Angular.
4. Depurar passo a passo: Node e Nest; depois o navegador.

Ferramentas, versões, licenças e cuidados de cada item estão em [PLANO.md](PLANO.md). A construção dos
itens 2, 3 e 4 ainda não começou.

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
