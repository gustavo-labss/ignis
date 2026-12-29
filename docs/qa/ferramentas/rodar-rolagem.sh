#!/bin/zsh
# Tira as fotos da barra de rolagem em cada tamanho de janela, um de cada vez,
# e guarda a varredura de cada tamanho com nome próprio.
set -u
REPO=~/OpenBot/Shared/Projects/ignis-rolagem
FERR=~/OpenBot/Shared/Projects/ignis-design/ferramentas
SAIDA="$1"
FILTRO="${2:-}"
# Em zsh a lista precisa virar um array de verdade: como uma palavra só, o tamanho sai inválido.
LISTA=(${=TAMANHOS:-})
[ ${#LISTA[@]} -eq 0 ] && LISTA=(1440x900 1100x700 900x560)
for T in $LISTA; do
  echo "===== $T ====="
  # Sobra do tamanho anterior atende na mesma porta e estraga a corrida seguinte, em silêncio.
  for P in 4178 9333; do
    PIDS=$(lsof -nP -tiTCP:$P -sTCP:LISTEN 2>/dev/null)
    [ -n "$PIDS" ] && echo "$PIDS" | xargs kill 2>/dev/null
  done
  sleep 4
  TAMANHOS=$T node "$FERR/fotos-rolagem.mjs" "$REPO" "$SAIDA" "$FILTRO" || echo "FALHOU o tamanho $T"
  # Acrescenta: numa repetição só das telas que falharam, o que já tinha dado certo continua lá.
  [ -f "$SAIDA/varredura.txt" ] && cat "$SAIDA/varredura.txt" >> "$SAIDA/varredura-$T.txt" && rm "$SAIDA/varredura.txt"
done
echo "===== fim ====="
