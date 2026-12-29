; Troca de nome: o IGNIS entra no lugar do Icarus.
;
; O Windows separa os programas pelo nome, então os dois ficariam lado a lado. Depois de instalar o
; IGNIS, este gancho roda o desinstalador do Icarus, que só tira a pasta do programa, os atalhos e a
; linha em "Aplicativos instalados". Os dados ficam: sem /DELETEAPPDATA ele não toca neles, e a
; pasta .config nem é conhecida por ele.
;
; Nada aqui cancela a instalação. Se o Icarus estiver aberto ou o desinstalador falhar, ele continua
; instalado e pode ser removido depois em "Aplicativos instalados".

!define ICARUS_CHAVE "Software\Microsoft\Windows\CurrentVersion\Uninstall\Icarus"

!macro NSIS_HOOK_POSTINSTALL
  Push $R6
  Push $R7
  Push $R8

  ; O instalador do Icarus é só por usuário. O valor vem entre aspas: "C:\...\Icarus".
  ReadRegStr $R8 HKCU "${ICARUS_CHAVE}" "InstallLocation"
  StrCpy $R7 $R8 1
  ${If} $R7 == '"'
    StrCpy $R8 $R8 -1 1
  ${EndIf}

  ${If} $R8 != ""
  ${AndIf} $R8 != $INSTDIR
  ${AndIf} ${FileExists} "$R8\uninstall.exe"
    icarus_aberto:
    ; Um programa em uso não abre para escrita. Fechá-lo à força derrubaria os terminais da pessoa.
    StrCpy $R7 0
    ${If} ${FileExists} "$R8\icarus.exe"
      ClearErrors
      FileOpen $R6 "$R8\icarus.exe" a
      ${If} ${Errors}
        StrCpy $R7 1
      ${Else}
        FileClose $R6
      ${EndIf}
    ${EndIf}
    ${If} $R7 = 1
      ${If} $PassiveMode <> 1
      ${AndIfNot} ${Silent}
        MessageBox MB_RETRYCANCEL|MB_ICONINFORMATION "O IGNIS foi instalado. Feche o Icarus e clique em Repetir para removê-lo. Seus dados não são apagados." IDRETRY icarus_aberto
      ${EndIf}
      DetailPrint "O Icarus estava aberto e continua instalado."
    ${Else}
      DetailPrint "Removendo o Icarus (os dados ficam)..."
      ; Com _?= ele roda no lugar e o ExecWait espera de verdade; por isso não apaga a si mesmo.
      ClearErrors
      ExecWait '"$R8\uninstall.exe" /S _?=$R8' $R7
      ; Se ele nem chegou a abrir, $R7 não muda e só o erro avisa. Sem o Icarus removido de fato, o
      ; desinstalador fica: é o que "Aplicativos instalados" usa.
      ${IfNot} ${Errors}
      ${AndIf} $R7 = 0
      ${AndIfNot} ${FileExists} "$R8\icarus.exe"
        Delete "$R8\uninstall.exe"
        RMDir "$R8"
      ${Else}
        DetailPrint "Não deu para remover o Icarus. Remova-o em Aplicativos instalados."
      ${EndIf}
    ${EndIf}
  ${EndIf}

  Pop $R8
  Pop $R7
  Pop $R6
!macroend
