# Protótipo da tela de Git

Feito pelo Gustavo. É a referência de layout, medidas, grafo e funções. Os dados são de exemplo.

Para abrir, na raiz do repositório, depois do `npm install`:

```powershell
npx vite docs/prototipos/git --port 5199 --open
```

Abrir o `index.html` direto do disco não funciona: ele precisa de um servidor local.

| Arquivo | O que tem |
|---|---|
| `index.html` | layout, estilos e a tabela de medidas (no fim da página) |
| `tela-git.js` | lista, detalhe, ações e confirmações |
| `ignis-git-graph.js` | o grafo de commits |
| `dados.js` | dados de exemplo |

Estes arquivos não entram no aplicativo e não devem ser editados. O que muda ao levar a tela para o
IGNIS está em [PLANO.md](../../PLANO.md), na seção "Tela de Git".
