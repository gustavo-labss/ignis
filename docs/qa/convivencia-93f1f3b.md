# IGNIS e Icarus no mesmo Mac (parte 1)

29/12. Resultado: **nada aqui segura a instalação.** Não vi perda de dados nem arquivo sobrescrito sem aviso.

## Como foi testado
- Icarus 0.7.0 (f9e9eee) e IGNIS (93f1f3b), os dois com o identificador `dev.minicode.app.qa`, pasta pessoal temporária e chaveiro de teste.
- Versões de teste (debug), janelas fora da tela, links e programas externos bloqueados, sem internet, Claude simulado.
- Entre 93f1f3b e 5826247 o código de migração (`migracao.ts`, `migracao.rs`, `themes.ts`, `main.tsx`) não mudou. Os casos não foram repetidos no 5826247.
- Depois, o a32b5a2 mudou `migracao.rs` (apaga sobra de cópia interrompida). Entra na parte 2.

## Casos

| Caso | O que acontece | Perde algo? |
| --- | --- | --- |
| a) IGNIS aberto com o Icarus aberto | Tema, larguras das colunas, barras e preferências passaram todas | Não |
| b) Os dois abertos, mudando em cada um, fechando nas duas ordens | Todas as chaves `icarus.*`, `minicode.*` e `ignis.*` continuam lá ao reabrir | Não |
| c) Voltar ao Icarus depois de usar o IGNIS | Pasta antiga igual (82 arquivos), projeto igual, mesmas preferências e mesma tela | Não |
| d) `open` no IGNIS com o Icarus aberto (e o contrário) | Abre um segundo app, não só traz o primeiro. Abrir de novo o que já está aberto não cria outro | Não |
| e) Caso parecido com este Mac (pasta antiga só com 4 arquivos) | Sem aviso nem erro. Copia os 2 arquivos de uso. Os 4 antigos ficam iguais. No primeiro terminal do Claude, o IGNIS cria os dele apontando para a pasta nova | Não |
| f) Mesmo arquivo editado nos dois | Quem salva primeiro grava. O segundo recebe "O arquivo mudou no disco", também com salvar sozinho ligado | Não |

## Limites do que foi visto
- d: feito com `open -g` (sem trazer para a frente) e janela fora da tela. Vi o segundo processo e a tela carregada, não a janela na frente.
- f: não cliquei em "Manter a minha versão". É o único caminho que sobrescreve, e é uma escolha de quem usa.
- e: tema, coluna e uso (79%) passaram. O tema escolhido (Dracula) foi mantido. Pelo código, quem está no tema padrão antigo (VS Code) ou sem tema passa para o tema IGNIS.
- Do código, não repeti aqui: sair da conta no IGNIS apaga também o login do Icarus, e robôs com horário ou gatilho de commit rodariam nos dois.

## O que muda na prática
- A cópia acontece **uma vez**, na primeira abertura. Depois não há sincronia: nota, cartão ou preferência criada em um não aparece no outro.

## O que fazer antes de abrir o IGNIS
1. Fechar o Icarus. Não é obrigatório para copiar as preferências, mas evita copiar no meio de uma gravação e rodar robô em dobro.
2. Escolher um dos dois para o trabalho do dia a dia.
3. Não sair da conta no IGNIS enquanto ainda quiser o login no Icarus.
4. Se os dois ficarem instalados, deixar robôs com horário ou gatilho ligados em só um.

Capturas: `convivencia-93f1f3b/` (c-1, c-2, c-3, e-1, f-1, f-2, f-3).
