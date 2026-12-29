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

Os testes da interface pedem Node 24 ou mais novo (`node --version`).

**Antes de abrir o IGNIS pela primeira vez**, feche o Icarus e os navegadores dos bots e copie a pasta
`%USERPROFILE%\.config\minicode` para outro lugar. O IGNIS copia os dados dela para
`%USERPROFILE%\.config\ignis` e não altera a antiga, mas isso nunca foi testado no Windows.

## O que está pronto no código

- Nome Icarus trocado por IGNIS, com cópia dos dados, das preferências e do login antigos.
- Tema IGNIS como padrão, logo do planeta, medidas e componentes base do design novo.
- Endereço do repositório trocado para `gustavo-labss/ignis`, inclusive no botão Atualizar.

## Quem está com o quê

Para ninguém fazer o mesmo trabalho em dobro. Atualizado em 29/12/2026.

| Em andamento com a equipe | Onde mexe |
|---|---|
| Teste das etapas 1 e 2 no Mac (ainda sem relatório final) | só testa |
| Achar o Node de nvm, fnm e Volta; encerrar os filhos de um processo | `platform.rs`, `verificar.rs`, `usage.rs`, `navegador.rs`, início e fim de processo em `bot.rs` e `lib.rs` |
| Bugs 1 e 2 da lista abaixo | `bot.rs` (função `folder`), `migracao.rs` |

**Livre para o Gustavo, no Windows:**

- fazer a conferência da próxima seção: só um Windows de verdade responde;
- corrigir o que aparecer nela, fora dos arquivos da tabela;
- decidir e testar o instalador que remove o Icarus antigo ([proposta](windows-troca-de-nome.md)).

Se um bug cair num arquivo da tabela, anote os passos aqui e envie: a equipe corrige.

## Bugs abertos

Achados lendo o código. Nenhum foi visto acontecendo num Windows.

1. **Terminal de bot com pasta própria pode abrir na pasta errada ou nem abrir (Windows).**
   O caminho vai no formato `\\?\C:\...`, que o `cmd` não aceita. Fica em `folder()`, em `src-tauri/src/bot.rs`.
   Para repetir: crie um bot com uma pasta fora do projeto aberto, abra o bot no terminal e veja em que
   pasta ele começou. Mais provável com o Claude Code instalado por npm.
2. **A cópia dos dados antigos falha se o Icarus ou o navegador de um bot estiver aberto (Windows).**
   O Chrome prende arquivos do perfil, e a cópia é tudo ou nada. Nada se perde: o IGNIS avisa, usa a pasta
   antiga naquela sessão e tenta de novo na próxima abertura.
   Para repetir: com o navegador de um bot aberto pelo Icarus, abra o IGNIS pela primeira vez.
   Para contornar: feche os dois e abra o IGNIS de novo.
3. **Verificação de erros que passa do tempo pode deixar programas rodando (Mac e Windows).**
   Fica em `run()`, em `src-tauri/src/verificar.rs`. Para repetir: num projeto em que o ESLint ou o `dotnet`
   leve mais de 3 minutos, espere o aviso "demorou demais" e procure `node` ou `dotnet` no Gerenciador de Tarefas.
4. **O botão Atualizar não tem o que baixar.** O repositório novo ainda não tem nenhuma versão publicada.
   As últimas compilações da `main` no GitHub, em 28/12, nem começaram, com a mensagem "account is locked
   due to a billing issue" (conta travada por cobrança). Não sabemos se continua assim depois da mudança
   para `gustavo-labss`.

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
8. **Instalador:** Icarus e IGNIS ficam lado a lado. Ao remover o Icarus, **não** marque a opção de apagar
   os dados: o IGNIS usa a mesma pasta de preferências.

## Próximos passos, nesta ordem

1. Corrigir os bugs que aparecerem e fechar nome e marca.
2. Achar o Node instalado por nvm, fnm ou Volta (`search_path`, em `src-tauri/src/platform.rs`) e, no
   Mac, encerrar também os filhos de um processo (`kill_tree`).
3. Autocompletar que entende o código: React, Node e Nest; depois Vue; depois Angular.
4. Depurar passo a passo: Node e Nest; depois o navegador.

Ferramentas, versões, licenças e cuidados de cada item estão em [PLANO.md](PLANO.md). A construção dos
itens 3 e 4 ainda não começou; o item 2 está com a equipe.

## Testes

```powershell
npm test
npm run build
cd src-tauri
cargo test --locked
```

## Combinado entre os computadores

- Antes de começar: `git pull`. Ao terminar: `git push`. Sempre em `ignis/atual`.
- Nada vai direto para a `main`: cada push nela publica uma versão nova, quando as compilações do GitHub
  estiverem funcionando.
- O que a equipe está fazendo só aparece em `ignis/atual` depois de revisado e testado.
