// Botão e janela para abrir uma issue a partir de um erro. A regra (o que sai do texto) está em
// relatoErro.ts. Nada vai para fora sem o clique do usuário, e quem envia a issue é ele, no GitHub.
import { useEffect, useState } from "react";
import { getVersion } from "@tauri-apps/api/app";
import { openUrl } from "@tauri-apps/plugin-opener";
import { isMac } from "./platform";
import { enderecoDaIssue, limpar, montarRelato, type Relato } from "./relatoErro";
import { Botao, Campo, Modal } from "./ui";

const sistema = isMac ? "macOS" : /Windows/.test(navigator.userAgent) ? "Windows" : "Linux";

const versaoDoApp = async (): Promise<string> => ("__TAURI_INTERNALS__" in window ? ((await getVersion().catch(() => "")) ?? "") : "");

export function JanelaDeRelato({ aberta, erro, onFechar }: { aberta: boolean; erro: string; onFechar: () => void }) {
  /** O rascunho fica guardado ao fechar: um clique fora não apaga o que foi escrito. */
  const [rascunho, setRascunho] = useState<{ erro: string; relato: Relato } | null>(null);
  const [aviso, setAviso] = useState("");

  useEffect(() => {
    if (!aberta) return;
    let vale = true;
    setAviso("");
    void versaoDoApp().then((versao) => {
      if (vale) setRascunho((r) => (r?.erro === erro ? r : { erro, relato: montarRelato({ erro, versao, sistema }) }));
    });
    return () => {
      vale = false;
    };
    // `erro` só conta na hora de abrir: um erro novo não troca o texto enquanto o usuário escreve
  }, [aberta]);

  if (!aberta || !rascunho) return null;
  const { relato } = rascunho;
  const mudar = (parte: Partial<Relato>) => {
    setAviso("");
    setRascunho({ ...rascunho, relato: { ...relato, ...parte } });
  };

  const enviar = async () => {
    const limpo = { titulo: limpar(relato.titulo), texto: limpar(relato.texto) };
    if (limpo.titulo !== relato.titulo || limpo.texto !== relato.texto) {
      mudar(limpo);
      setAviso("Tirei o que parecia pessoal. Confira e clique de novo.");
      return;
    }
    try {
      await openUrl(enderecoDaIssue(limpo).url);
      setRascunho(null);
      onFechar();
    } catch (e) {
      setAviso(`Não consegui abrir o navegador: ${e}`);
    }
  };

  return (
    <Modal
      aberto
      titulo="Criar issue no GitHub"
      largura="g"
      onFechar={onFechar}
      rodape={
        <>
          <Botao onClick={onFechar}>Cancelar</Botao>
          <Botao variante="primario" desativado={!relato.titulo.trim()} onClick={() => void enviar()}>
            Abrir no GitHub
          </Botao>
        </>
      }
    >
      <p className="ui-nota">O repositório é público. Leia tudo e apague o que for seu. A issue só é criada quando você confirmar na página do GitHub.</p>
      <Campo rotulo="Título" value={relato.titulo} onChange={(e) => mudar({ titulo: e.target.value })} />
      <Campo
        multilinha
        rotulo="Texto"
        rows={12}
        value={relato.texto}
        onChange={(e) => mudar({ texto: e.target.value })}
        ajuda={enderecoDaIssue(relato).cortado ? "Texto grande demais: o final vai ser cortado." : undefined}
      />
      {aviso && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {aviso}
        </p>
      )}
    </Modal>
  );
}

export function BotaoRelatar({ erro }: { erro: string }) {
  const [aberta, setAberta] = useState(false);
  return (
    <>
      <Botao tamanho="p" onClick={() => setAberta(true)}>
        Criar issue
      </Botao>
      <JanelaDeRelato aberta={aberta} erro={erro} onFechar={() => setAberta(false)} />
    </>
  );
}
