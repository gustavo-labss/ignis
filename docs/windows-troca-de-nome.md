# Windows: o que a troca de nome faz no instalador

Proposta, ainda não implementada. Nada neste documento está no código.

Fonte: o modelo NSIS que o Tauri usa para gerar o instalador, na versão que este projeto usa
(`@tauri-apps/cli` 2.13.1), em `crates/tauri-bundler/src/bundle/windows/nsis/installer.nsi` da tag
`tauri-cli-v2.13.1`. Não foi possível testar num Windows de verdade: o GitHub Actions do repositório
não está gerando os instaladores (cobrança bloqueada), então nada aqui foi visto rodando.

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

Resultado sem fazer nada: **os dois programas ficam lado a lado**, cada um com seu atalho e sua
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

## Proposta

1. **O instalador do IGNIS desinstala o Icarus, sem apagar dados.** O Tauri permite enganchar código
   no instalador (`bundle.windows.nsis.installerHooks`, um `.nsh` com `NSIS_HOOK_PREINSTALL`). No
   gancho: ler `UninstallString` em `...\Uninstall\Icarus` (em `HKCU` e em `HKLM`); se existir, rodar
   esse desinstalador em modo silencioso **sem** `/DELETEAPPDATA`, esperar terminar e seguir. O
   desinstalador antigo só mexe na pasta de instalação, nos atalhos e na chave dele: `.config` e
   `$LOCALAPPDATA\dev.minicode.app` ficam intactos.
2. **Se a desinstalação falhar, continuar assim mesmo** e avisar numa linha que o Icarus antigo pode
   ser removido à mão por "Aplicativos instalados". Nunca cancelar a instalação por causa disso.
3. **Não reaproveitar a pasta do Icarus.** Instalar o IGNIS na pasta dele (`...\IGNIS`) e deixar o
   desinstalador antigo limpar a pasta antiga; misturar os dois executáveis na mesma pasta é pior.
4. **Primeira instalação é manual mesmo.** O botão Atualizar da 0.7.0 só aceita instalador vindo de
   `github.com/gustvex/icarus`; como o repositório passou a ser `gustavo-labss/ignis`, a pessoa baixa o
   `.exe` do IGNIS uma vez. Da segunda em diante o Atualizar do próprio IGNIS resolve.
5. **Enquanto os dois existirem, não marcar a caixa de apagar dados** ao remover o Icarus. Vale pôr
   isso no aviso de atualização, não só aqui.

## O que falta provar

- Rodar o instalador num Windows: nada disso foi testado, só lido no modelo.
- Dois aplicativos com o mesmo `identifier` compartilham a pasta do WebView2. Abrir o Icarus e o
  IGNIS ao mesmo tempo nunca foi testado; é preciso ver se um trava o armazenamento do outro.
