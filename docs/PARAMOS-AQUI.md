# Paramos aqui

29/12/2026, 10:30. O Gustavo mandou parar tudo e guardar o ponto exato. Esta branch, `ignis/paramos-aqui`, sai de
`ignis/atual` no commit `aca6bc9` e só acrescenta documentos: o código do aplicativo é o mesmo.

## O que está no código

- Nome, logo, cores e tema IGNIS, com cópia dos dados do Icarus.
- Letra nova (GFS Neohellenic), contorno nas caixas desmarcadas, acertos da Daily e do fechamento de terminais.
- Margem entre os menus e as páginas, rolagem fina, ícones em um componente só, Quadros e o instalador do
  Windows que troca o Icarus: vieram nos commits de 29/12 entre 09:11 e 09:55.

## O que falta

1. **Teste completo do QA em `aca6bc9`.** A última versão testada no app foi `bb8d666`
   ([relatório](qa/funcoes-bb8d666.md)). Letra, rolagem, margem e Quadros ainda não passaram pelo QA.
2. **Instalar o IGNIS no Mac.** O app final ainda não foi gerado.
3. **Conferir num Windows de verdade:** a lista está em [CONTINUAR.md](CONTINUAR.md).
4. **Tela de Git nova.** O desenho está aprovado e a construção não começou: [especificação](prototipos/git-ignis/ESPEC.md),
   fotos em `prototipos/git-ignis/fotos` e modelo em `prototipos/git-ignis/mock/tela.html`.
5. Depois: autocompletar e depurar passo a passo, começando por JavaScript e TypeScript.

O [CONTINUAR.md](CONTINUAR.md) ainda diz que falta o espaço entre menus e páginas: já foi feito em `ab1407a`.

## O que esta branch acrescenta

- `docs/prototipos/git-ignis`: desenho da tela de Git da IGNIS.
- `docs/qa`: relatórios, listas de funções e dados fictícios dos testes.
- `docs/qa/ferramentas`: programas que tiram as fotos das telas e provas de autocompletar e depuração. Os caminhos
  dentro deles são os do Mac; ajuste antes de usar.
