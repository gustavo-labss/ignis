# Roteiro da migração Icarus 0.7.0 para IGNIS

Estado: **escrito, ainda não executado**. Precisa do hash com as etapas 1 e 2 (a etapa 1 voltou ao Dev IGNIS com 3 correções na migração); **não montar nem abrir app antes dele**. Base: `PLANO.md` (revisão do CTO) e `formatos-0.7.0.md`.

## Antes de tudo

### Montar os dois apps de teste (um cargo por vez)
```sh
export CARGO_TARGET_DIR=~/OpenBot/Shared/Projects/ignis-target CARGO_PROFILE_DEV_DEBUG=0
# no código do IGNIS (hash do CTO)
npm ci && npm run tauri build -- --debug --bundles app --config '{"identifier":"dev.minicode.app.qa","productName":"IGNIS QA"}'
# guardar o .app fora do target; depois, no código f9e9eee
npm ci && npm run tauri build -- --debug --bundles app --config '{"identifier":"dev.minicode.app.qa","productName":"Icarus QA"}'
```
- `--debug` é obrigatório: só assim o app aceita o simulador (`ICARUS_NUVEM`) e abre o inspetor.
- Se o nome da variável mudou para `IGNIS_NUVEM`, o comando abaixo já manda as duas.

### Trava (parar se qualquer item falhar)
| # | Conferir | Como | Esperado |
|---|---|---|---|
| T1 | Identificador dos dois apps, **antes de abrir** | `plutil -extract CFBundleIdentifier raw "<app>/Contents/Info.plist"` | `dev.minicode.app.qa` |
| T2 | Pasta pessoal isolada | abrir com `HOME` temporário; olhar `ls -d ~/.config/ignis` antes e depois | os dados aparecem em `$H/.config`; nada novo na pasta real |
| T3 | Preferências isoladas | `ls ~/Library/WebKit \| grep minicode` | o teste usa só `dev.minicode.app.qa` |
| T4 | Cofre com `HOME` temporário | chaveiro de teste dentro do `HOME` (abaixo); criar conta no simulador | a conta é criada e o chaveiro real não muda. Conferido pelo CTO só com `security`; **falta confirmar que o app se comporta igual** |
| T5 | Nada sai para a internet | `GET /_estado` do simulador mostra os pedidos | toda abertura usa o simulador |

**Antes de abrir qualquer app na tela, avisar o CTO IGNIS:** o app rouba o foco e o Gustavo pode estar usando o Mac.

### Chaveiro de teste (um por `HOME`)
Com `HOME` temporário, `security default-keychain` responde que não há chaveiro padrão e a lista mostra só o `System.keychain`. Sem um chaveiro de teste, criar conta deve falhar.

```sh
real() { env HOME=~ security default-keychain; env HOME=~ security list-keychains; }
real > $QA/chaveiro-real.txt   # anotar ANTES; o padrão esperado é ~/Library/Keychains/login.keychain-db
guarda() {  # $1 = HOME de teste; o resto é o comando do security
  local h=$1; shift
  env HOME="$h" security "$@" || return 1
  diff $QA/chaveiro-real.txt <(real) || { echo "O CHAVEIRO REAL MUDOU: parar e avisar o CTO"; return 1; }
}
chaveiro() {  # $1 = HOME de teste, já gerado
  local kc="$1/Library/Keychains/teste.keychain-db"
  mkdir -p "$1/Library/Keychains" "$1/Library/Preferences"
  guarda "$1" create-keychain -p teste "$kc" &&
  guarda "$1" default-keychain -s "$kc" &&
  guarda "$1" unlock-keychain -p teste "$kc"
}
```
**Trava obrigatória:** se `guarda` acusar diferença, parar tudo e avisar o CTO. Se o chaveiro trancar sozinho no meio do teste, repetir o `unlock-keychain` por `guarda`.

### Preparar cada cenário
```sh
QADIR=~/OpenBot/Shared/Projects/ignis-design/qa
export QA=$(mktemp -d /tmp/ignis-qa-mig.XXXXXX); export H=$QA/home
node $QADIR/gerar-dados.mjs "$H"
node $QADIR/nuvem-falsa.mjs 9099 > $QA/nuvem.log 2>&1 &   # anotar o PID e encerrar só ele
abrir() { env HOME="$H" ICARUS_NUVEM=http://127.0.0.1:9099,http://127.0.0.1:9099 IGNIS_NUVEM=http://127.0.0.1:9099,http://127.0.0.1:9099 "$1"/Contents/MacOS/*; }
foto() { (cd "$1" && find . -type f -exec shasum {} + | sort -k2; find . -type l -exec sh -c 'for l; do echo "$l -> $(readlink "$l")"; done' _ {} + | sort); }
```
Depois de definir as funções abaixo: `chaveiro "$H"`.

Preferências antigas: abrir o **Icarus QA**, abrir o inspetor, colar `$H/localStorage-injetar.js`, conferir as telas e fechar. Depois tirar `foto "$H/.config/minicode" > $QA/antes.txt`.

Os cenários 1, 2, 3 e 5 seguem em sequência no mesmo `H`, sem limpar. Entre os demais: fechar os apps e apagar `~/Library/WebKit/dev.minicode.app.qa` e `~/Library/Caches/dev.minicode.app.qa` (são só do teste).

Dados de exemplo para contar: 3 bots e 1 excluído, 5 cartões no kanban, 3 dias de daily, 2 anotações e 1 arquivada, 2 skills.

## Cenários

### 1. Primeira abertura
Passos: preparar, criar as preferências no Icarus QA, abrir o IGNIS QA.
- [ ] Existe `$H/.config/ignis/migrado.json`.
- [ ] `diff $QA/antes.txt <(foto "$H/.config/minicode")` vazio: a pasta antiga não mudou.
- [ ] Tudo foi copiado, menos `plugin/`, `statusline.*`, `claude-settings.json` e `Singleton*` (os três primeiros podem reaparecer porque o app os recria).
- [ ] Foram junto: `conta.json`, `nuvem.json`, `sincronia/`, `contas/`, `copias/`, `bots-excluidos/`, `importados.txt`, perfil do navegador do bot, histórico de uso.
- [ ] `bots/travas.git/*` continua executável (`ls -l`).
- [ ] Nenhuma pasta provisória sobrando em `$H/.config`.
- [ ] No inspetor: cada chave `icarus.*` e `minicode.*` de `localStorage.json` tem a `ignis.*` igual; `ignis.migrado` existe; as antigas continuam.
- [ ] Contagens iguais às do Icarus QA; larguras das colunas, barras, repositório escolhido e terminais recentes iguais.
- [ ] `navegador.json` e `mcp.json` dos bots passam a apontar para `.config/ignis` depois de abrir o navegador do bot.

### 2. Segunda abertura
Passos: fechar; anotar `stat -f %m "$H/.config/ignis/migrado.json"`; mudar uma anotação na pasta **antiga**; reabrir o IGNIS QA.
- [ ] O marcador não mudou; nada duplicado nem sobrescrito.
- [ ] A mudança feita na pasta antiga **não** aparece (esperado; avisar o Gustavo).
- [ ] **Antes do cenário 3**, tirar foto nova: `foto "$H/.config/minicode" > $QA/antes.txt` (senão a mudança acima vira diferença falsa).

### 3. Apagar no IGNIS e reabrir
Passos: apagar uma anotação, um cartão, uma skill e um bot; limpar o repositório escolhido e desmarcar "kanban do projeto"; fechar e reabrir.
- [ ] Nada volta, nem dado nem preferência.
- [ ] A pasta antiga ainda tem tudo (`diff` com `antes.txt`).

### 4. Falha no meio
**4a. Arquivo preso.** `chmod 000` em uma anotação da pasta antiga, abrir o IGNIS QA.
- [ ] Aparece aviso na tela; o app usa a pasta antiga e **não abre vazio**.
- [ ] Sem `ignis/migrado.json` e sem pasta provisória.
- [ ] `chmod 644`, reabrir: migra inteiro e grava o marcador.

**4b. `ignis` já existe sem marcador.** Criar `$H/.config/ignis/kanban.json` diferente antes de abrir.
- [ ] O arquivo existente não é sobrescrito; o resto é completado; o marcador é gravado.

**4c. App morto durante a cópia.** Colocar um arquivo de 500 MB em `bots/<id>/navegador-arquivos/` (exige mais de 6 GB livres), abrir e encerrar pelo PID durante a cópia.
- [ ] Ao reabrir, a migração termina e nenhum arquivo fica pela metade.
- [ ] Registrar se sobrou pasta provisória.

**4d. `notas` antiga é um atalho.** Antes de abrir: `mv "$H/.config/minicode/notas" "$H/notas-fora" && ln -s "$H/notas-fora" "$H/.config/minicode/notas"`.
- [ ] As 2 anotações e a arquivada aparecem no IGNIS (no código df18c72 somem sem aviso).
- [ ] `$H/notas-fora` não mudou.

**4e. Edição feita depois da falha.** Criar `$H/.config/ignis/notas/` com a cópia de uma anotação (A); `chmod 000` em outra (B) na pasta antiga. Abrir o IGNIS QA, editar A na sessão que usa a pasta antiga, fechar, `chmod 644` em B e reabrir.
- [ ] A edição está em A no IGNIS (no código df18c72 vence a cópia velha).

**4f. Duas aberturas ao mesmo tempo.** `abrir "<app>" & abrir "<app>" &`, com o mesmo `H` e o arquivo grande do 4c para as duas se cruzarem. Criar uma anotação em cada janela.
- [ ] As duas terminam usando `.config/ignis`: as duas anotações estão lá e nenhuma na pasta antiga (no código df18c72 uma fica gravando na antiga).

### 5. Voltar a abrir a 0.7.0
Passos: depois do cenário 3, abrir o Icarus QA no mesmo `H`.
- [ ] Os dados antigos estão lá, inclusive o que foi apagado no IGNIS.
- [ ] Preferências e tema antigos sem mudança.
- [ ] O que foi criado no IGNIS não aparece (esperado; avisar o Gustavo).
- [ ] Abrir o IGNIS de novo: nada do que mudou na 0.7.0 é copiado outra vez.

### 6. Tema
Em cada linha: limpar o WebKit de teste, gravar o valor em `icarus.temas.v1` pelo Icarus QA e abrir o IGNIS QA.

| Caso | `active` | `padrao` | Esperado no IGNIS |
|---|---|---|---|
| Nunca escolheu | sem a chave | - | ignis |
| Padrão da 0.7.0 | `vscode` | 4 | ignis |
| Padrão antigo | `grafite`, `dracula`, `oceano`, `dracula-dark` | 3 | ignis |
| Escolhido à mão | `nord` | 4 | continua nord |
| Antigo escolhido à mão | `dracula` | 4 | continua dracula |
| Tema próprio | `custom-exemplo-1a2b` | 4 | continua o próprio |

- [ ] `ignis.temaPadrao` é gravado; trocar de tema e reabrir mantém a escolha.
- [ ] `padrao` continua 4 (nunca 5).
- [ ] Tema próprio continua inteiro; exportado sai `ignis-theme`; importa `exportados/Maré de Exemplo.json` (`icarus-theme`).

### 7. Sair da conta e reabrir
Preparar: apagar `$H/.config/minicode/conta.json` e `sincronia/`; trocar `nuvem.json` por `{"apiKey":"chave-falsa","projectId":"ignis-qa"}`. No Icarus QA, criar a conta no simulador. Abrir o IGNIS QA (migra), sair da conta, fechar e reabrir.
- [ ] Continua fora da conta: o login não ressuscita.
- [ ] `env HOME="$H" security find-generic-password -s IGNIS` e `-s Icarus` (sem `-w`) não acham o id de teste. Sem o `HOME="$H"` a busca olha o chaveiro errado.
- [ ] Dados da conta guardados em `ignis/contas/<id>/`; "sem conta" mostra os dados certos.
- [ ] Preferências apagadas ao sair não voltam das chaves antigas.
- [ ] Entrar de novo traz tudo.
- [ ] Caso real a observar: o macOS pede permissão para o IGNIS ler a entrada "Icarus"? Negando, deve pedir login de novo sem perder dados.

### 8. 0.7.0 e IGNIS na mesma conta
Dois computadores = duas pastas (`HA` com Icarus QA, `HB` com IGNIS QA), **um app aberto por vez** (mesmo identificador).

Preparar os dois: `chaveiro "$HA"` e `chaveiro "$HB"`. Assim cada "computador" deve ter o seu login (a confirmar no app). Se um sair e o outro perder o login, dar ao Icarus QA o identificador `dev.minicode.app.qa2`.

- [ ] A cria conta, tema próprio e anotação; B entra e recebe tudo.
- [ ] B edita a anotação e escolhe o tema IGNIS; A sincroniza: mostra VS Code para o tema que não conhece, sem quebrar e sem apagar temas próprios.
- [ ] A troca de tema; B recebe. `ignis.temaPadrao` não aparece em `/_estado`; `padrao` no servidor é 4.
- [ ] A mesma anotação mudada nos dois sem sincronizar: nada se perde (há cópia em `copias/`).
- [ ] `/_modo` `erro500`, `sem-rede` e `falha-no-commit`: aviso na tela, nada apagado, sincroniza depois.
- [ ] **Problema antigo da 0.7.0, não barra as etapas 1 e 2** (confirmado pelo CTO no código, `copia_do_dia` em `sincronia/mod.rs`): no mesmo `HOME` e no mesmo dia, sincronizar a conta 1, sair, entrar na conta 2 e sincronizar. Olhar `copias/`: hoje a segunda conta fica sem cópia de segurança.

## Critério para barrar
Qualquer um: dado perdido ou pasta antiga alterada; app abrindo vazio sem aviso; login encerrado voltando; tema escolhido à mão trocado; a 0.7.0 apagando algo por causa do IGNIS; o selo descartado em qualquer lugar.
