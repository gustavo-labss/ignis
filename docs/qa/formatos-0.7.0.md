# Formatos do Icarus 0.7.0

Lidos do código em `ignis-qa`. `R:` é `src-tauri/src/`, `F:` é `src/`.

Pasta de dados: `$HOME/.config/minicode` (`R:lib.rs:900-905`, `R:platform.rs:7-10`; no Windows usa `USERPROFILE`). `XDG_CONFIG_HOME` é ignorado.

Coluna "Copia": o que a migração deve fazer. "-" é arquivo que o app apaga ou regrava sozinho.

## Arquivos (dentro da pasta de dados)

| Caminho | Formato | Copia | Origem |
|---|---|---|---|
| `kanban.json` | `{version:1,cards:[Card]}`, 2 espaços, `\n` no fim | sim | `R:board.rs:24`, `F:board.ts:26,73` |
| `daily/AAAA-MM-DD.md` | Markdown com seções | sim | `R:board.rs:24`, `F:board.ts:114` |
| `notas/<id>.md`, `notas/arquivadas/<id>.md` | texto; a data é o mtime; id = hora em base36 + 5 | sim | `R:board.rs:57-140`, `F:board.ts:43` |
| `importados.txt` | um caminho de projeto por linha | sim | `R:board.rs:14,203` |
| `skills/<nome>.md` | Markdown; o nome do arquivo é o nome da skill | sim | `R:arquivos_md.rs:20,53` |
| `perfis.json` | lista de tipos de projeto; obrigatórios `id`, `nome`, `marcadores` | sim | `R:perfis.rs:18-64,252` |
| `bots/<id>/bot.md` | cabeçalho `chave: valor` entre `---` (`versao: 2`) + função | sim | `R:bot.rs:18,29`, `F:robos.ts:148,176` |
| `bots/<id>/memoria.md` | texto | sim | `R:bot.rs:18` |
| `bots/<id>/historico.json` | lista de execuções, mais nova primeiro, até 50 | sim | `F:robos.ts:70,110,574` |
| `bots/<id>/estado.json` | objeto: `sessao`, `pastaDaSessao`, `novos`, `ultimo`... | sim | `F:robos.ts:85` |
| `bots/<id>/sistema.md`, `permissoes.json` | regravados a cada execução | sim | `R:bot.rs:195,260-261` |
| `bots/<id>/navegador/` | perfil do Chrome; porta em `DevToolsActivePort` | sim, sem `Singleton*` | `R:navegador.rs:53`, `R:chrome.rs:22` |
| `bots/<id>/navegador-arquivos/` | saídas do navegador | sim | `R:navegador.rs:83` |
| `bots/<id>/navegador.json`, `mcp.json` | JSON com caminho absoluto | - | `R:navegador.rs:65-88` |
| `bots/travas.git/` | ganchos git, modo 755 | sim | `R:bot.rs:221` |
| `bots-excluidos/<id>/` | a pasta do bot excluído | sim | `R:bot.rs:25` |
| `conta.json` | `{id,email}` | sim | `R:sincronia/mod.rs:27,47` |
| `nuvem.json` | `{apiKey,projectId}`; só vale se o app não trouxer um embutido | sim | `R:sincronia/nuvem.rs:27-46` |
| `sincronia/<conta>.json` | mapa nome -> texto; `bot.md` com `pasta:` vazia; `preferencias/*.json` | sim | `R:sincronia/mod.rs:229`, `R:sincronia/dados.rs:85,119` |
| `sincronia/<conta>.cofre` | senha em arquivo, só no Linux (não gerado) | sim | `R:sincronia/cofre.rs:33` |
| `copias/AAAA-MM-DD.json` | mesmo mapa, formatado; data em UTC; até 15 | sim | `R:sincronia/mod.rs:345-362` |
| `contas/<id>/`, `contas/sem-conta/` | dados de quem não está em uso: `kanban.json`, `daily`, `notas`, `skills`, `bots`, `bots-excluidos`, `perfis.json`, `importados.txt`, `preferencias-guardadas.json` | sim | `R:sincronia/dados.rs:217-231`, `R:sincronia/mod.rs:146` |
| `preferencias-guardadas.json` | `{tema,preferencias,barras}`, cada um um JSON em texto; `barras` sem `aberta` | sim | `R:sincronia/mod.rs:146-153`, `F:prefsDaConta.ts:2` |
| `claude-usage.json` | JSON que a statusline recebe | sim | `R:usage.rs:11` |
| `claude-usage-history.jsonl` | linhas `{five_hour,seven_day,t}`; 60 s entre amostras; até 2000 | sim | `R:usage.rs:13-20,124` |
| `contexto/<terminal>.json` | apagada ao abrir o app | - | `R:usage.rs:50`, `R:agentes.rs:421` |
| `statusline.sh` / `.ps1` | script com caminho absoluto | não | `R:usage.rs:33-44` |
| `claude-settings.json` | aponta para a statusline | não | `R:lib.rs:910-920` |
| `plugin/` | `.claude-plugin/plugin.json` e `skills/<apelido>/SKILL.md` | não | `R:agentes.rs:112-170` |

Fora da pasta de dados:

| Item | Formato | Origem |
|---|---|---|
| `~/.claude/skills/<nome>/SKILL.md` | só lido, para não repetir skill no plugin | `R:agentes.rs:116` |
| `<projeto>/.icarus/kanban.json`, `daily/*.md` | formato antigo por projeto, importado uma vez | `R:board.rs:12,175` |
| Cofre do sistema: serviço `Icarus`, usuário = id da conta | token (não gerado) | `R:sincronia/cofre.rs:8` |
| Tema exportado | JSON `format: "icarus-theme"`, `version: 1`, 45 cores | `F:themes.ts:468-500` |

## localStorage

Todos os valores são texto.

| Chave | Valor | Origem |
|---|---|---|
| `icarus.temas.v1` | JSON `{active,custom:[Theme],padrao:4}` | `F:themes.ts:341-365` |
| `icarus.preferencias` | JSON das preferências | `F:preferencias.ts:4` |
| `icarus.barras` | JSON `{itens,aberta,conhecidos}` | `F:barras.ts:30` |
| `icarus.termRecentes` | JSON lista, até 30 | `F:recentes.ts:14` |
| `icarus.bots.navegador` | `"1"` ou `"0"` | `F:Bots.tsx:250` |
| `icarus.kanbanDoProjeto` | `"1"` ou `"0"` | `F:Kanban.tsx:10` |
| `icarus.ambiente` | `dev`, `stage`, `homolog`, `release` ou `main` | `F:GrafoView.tsx:29`, `R:ambientes.rs:17` |
| `icarus.semConta` | `"1"` | `F:Welcome.tsx:13` |
| `icarus.repo:<pasta aberta>` | caminho do repositório escolhido | `F:Repos.tsx:5` |
| `minicode.colLeft`, `minicode.colRight` | largura em px (mínimo 200 e 260) | `F:App.tsx:58-59` |
