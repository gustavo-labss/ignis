# Windows: o que a troca de nome faz no instalador

**Implementado:** o instalador do IGNIS remove o Icarus sozinho e não toca nos dados. O código está em
`src-tauri/windows/trocar-icarus.nsh`, ligado em `bundle.windows.nsis.installerHooks` no
`tauri.conf.json`. **Provado no Wine, não num Windows de verdade** (ver o fim).

Fonte: o modelo NSIS que o Tauri usa para gerar o instalador, na versão que este projeto usa
(`@tauri-apps/cli` 2.13.1), em `crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi` da tag
`tauri-cli-v2.13.1`.

## O que depende do `productName`

Tudo o que o Windows usa para saber que um programa já está instalado:

| O quê | No modelo | Com `productName: "IGNIS"` |
| --- | --- | --- |
| Pasta de instalação | `$LOCALAPPDATA\${PRODUCTNAME}` (ou `$PROGRAMFILES64\${PRODUCTNAME}`) | `...\IGNIS`, ao lado de `...\Icarus` |
| Atalho do menu Iniciar e da área de trabalho | `$SMPROGRAMS\${PRODUCTNAME}.lnk`, `$DESKTOP\${PRODUCTNAME}.lnk` | dois atalhos, "Icarus" e "IGNIS" |
| Chave do desinstalador | `Software\Microsoft\Windows\CurrentVersion\Uninstall\${PRODUCTNAME}` | duas linhas em "Aplicativos instalados" |
| Onde reinstalar por cima | `ReadRegStr ... "${UNINSTKEY}" "UninstallString"` | não acha a do Icarus: instala do zero |
| Executável | `${MAINBINARYNAME}.exe`, hoje o nome do binário do Cargo | `ignis.exe` no lugar de `icarus.exe` |
| Entrada de iniciar junto com o Windows | valor `${PRODUCTNAME}` em `...\CurrentVersion\Run` | a do Icarus fica para trás |

Resultado se nada fosse feito: **os dois programas ficam lado a lado**, cada um com seu atalho e sua
linha em "Aplicativos instalados". Nenhum dado é apagado, mas a pessoa fica com dois ícones e não
sabe qual abrir.

## O que depende do `identifier` (`dev.minicode.app`), que não mudou

No desinstalador, e só quando a pessoa marca "apagar os dados do aplicativo":

```nsis
    SetShellVarContext current
    RmDir /r "$APPDATA\${BUNDLEID}"
    RmDir /r "$LOCALAPPDATA\${BUNDLEID}"
```

`${BUNDLEID}` é o `identifier`, igual nos dois. É ali que fica o armazenamento do WebView2, ou seja
os temas, as preferências e as barras. Então: **desinstalar o Icarus com essa caixa marcada apaga
também o que o IGNIS usa.** A caixa vem desmarcada e o desinstalador só a marca sozinho com
`/DELETEAPPDATA` na linha de comando, mas o risco existe enquanto os dois estiverem instalados.

O kanban, as anotações, os bots e a conta não correm esse risco: ficam em `C:\Users\<nome>\.config\`
(`minicode`, hoje `ignis`), que o desinstalador não toca.

## O que o instalador faz

1. **Instala o IGNIS primeiro, na pasta dele** (`...\IGNIS`). Só depois, no `NSIS_HOOK_POSTINSTALL`,
   mexe no Icarus: se a instalação falhar, a pessoa ainda tem o programa antigo.
2. **Roda o desinstalador do Icarus em silêncio, sem `/DELETEAPPDATA`.** Ele é achado em
   `HKCU\...\Uninstall\Icarus` (o Icarus só se instalava por usuário). Saem a pasta do programa, os
   atalhos e a linha em "Aplicativos instalados". `.config` e `$LOCALAPPDATA\dev.minicode.app` ficam.
3. **Icarus aberto não é fechado à força**, para não derrubar os terminais. Num duplo clique, o
   instalador pede para fechá-lo e clicar em Repetir; em Cancelar, ou com `/S` e `/P`, ele fica
   instalado. A próxima instalação do IGNIS tenta de novo.
4. **Se o desinstalador falhar, a instalação segue.** O Icarus continua inteiro, com o desinstalador
   dele, e pode ser removido em "Aplicativos instalados".
5. **A primeira instalação é manual.** O botão Atualizar da 0.7.0 só aceita instalador vindo de
   `github.com/gustvex/icarus`; como o repositório passou a ser `gustavo-labss/ignis`, a pessoa baixa o
   `.exe` do IGNIS uma vez. Da segunda em diante o Atualizar do próprio IGNIS resolve.
6. **Enquanto os dois existirem, não marcar a caixa de apagar dados** ao remover o Icarus à mão.

## O que foi provado no Wine

Wine 9.0, com o instalador do Icarus 0.7.0 e o do IGNIS gerado aqui, em 29/12/2026. Em cada caso foram
comparados a pasta, os atalhos, o registro e o conteúdo dos arquivos da pessoa, antes e depois:

- troca com `/S` e com `/P`, com usuário `ana` e com usuário `João da Silva`: entra o IGNIS, sai o
  Icarus, nenhum arquivo da pessoa muda. Também a partir do Icarus 0.3.1, 0.4.0, 0.5.0 e 0.6.0;
- sem Icarus instalado: instalação normal;
- `icarus.exe` rodando, ou aberto por outro programa: o IGNIS instala sem travar e o Icarus fica
  inteiro; instalado de novo com ele fechado, o Icarus sai;
- duplo clique com o Icarus aberto: o aviso aparece, Repetir e Cancelar fazem o que dizem;
- desinstalador que não abre ou que sai com erro: o Icarus continua com o desinstalador dele. A
  primeira versão do gancho errava aqui, apagava o desinstalador e deixava o programa sem saída;
- Icarus em outra pasta, com acento e espaço, e pasta do Icarus com um arquivo da pessoa dentro: o
  arquivo fica;
- IGNIS por cima dele mesmo, e desinstalado depois: os dados ficam;
- o IGNIS instalado, ao abrir, copia `.config\minicode` para `.config\ignis` e não altera a antiga.

## O que falta provar

- Tudo isso num Windows de verdade, com antivírus e SmartScreen.
- O Wine já tinha o WebView2 marcado como instalado: baixá-lo durante a instalação não foi testado.
- Se o Icarus for aberto no instante entre a conferência e a remoção, o desinstalador dele o fecha à
  força. No Wine não dá para ver isso.
- Dois aplicativos com o mesmo `identifier` compartilham a pasta do WebView2. Abrir o Icarus e o
  IGNIS ao mesmo tempo nunca foi testado; é preciso ver se um trava o armazenamento do outro.
