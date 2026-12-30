import { useCallback, useEffect, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { ask } from "@tauri-apps/plugin-dialog";
import { COLECOES, descricaoDaSkill, listarSkills, nomeLivre, type ArquivoMd } from "./colecoes";
import { participar } from "./sincronia";
import { Botao, Campo, ItemLista, Lista } from "./ui";
import { useTroca } from "./useTroca";
import { useLarguraDaLista } from "./LarguraDaLista";

/** Cabeçalho que o Claude Code espera numa skill. */
const modelo = (nome: string) => `---
name: ${nome}
description: Quando usar esta skill
---

# ${nome}

Escreva aqui as instruções.
`;

/** Seção "Skills": um .md por skill, na pasta do usuário, salvo sozinho enquanto se digita. */
export function TelaSkills() {
  const [pasta, setPasta] = useState("");
  const [skills, setSkills] = useState<ArquivoMd[] | null>(null);
  const [aberta, setAberta] = useState<string | null>(null);
  const [nome, setNome] = useState("");
  const [erro, setErro] = useState<string | null>(null);
  const pendente = useRef<ArquivoMd | null>(null);
  const timer = useRef<number | undefined>(undefined);

  const gravar = useCallback(async () => {
    window.clearTimeout(timer.current);
    const s = pendente.current;
    if (!s) return;
    pendente.current = null;
    try {
      await invoke("skill_save", { name: s.nome, text: s.texto });
      setErro(null);
    } catch (e) {
      pendente.current ??= s;
      setErro(`Não salvei: ${e}`);
    }
  }, []);

  const reler = useCallback(async () => {
    await gravar();
    try {
      const [dir, lista] = await listarSkills();
      if (pendente.current) return;
      setPasta(dir);
      setSkills(lista);
    } catch (e) {
      setErro(String(e));
    }
  }, [gravar]);

  // Os arquivos também podem ser mudados por fora: ao voltar para a janela, lê de novo.
  useEffect(() => {
    reler();
    const sair = () => void gravar();
    window.addEventListener("focus", reler);
    window.addEventListener("blur", sair);
    return () => {
      window.removeEventListener("focus", reler);
      window.removeEventListener("blur", sair);
      sair();
    };
  }, [reler, gravar]);

  useEffect(() => participar({ gravar, reler }), [gravar, reler]);

  const { botoes, nota, exportarUm, ocupado } = useTroca(COLECOES.skills, reler);
  const atual = skills?.find((s) => s.nome === aberta) ?? null;
  const lista = useLarguraDaLista("skills", 220, 420, "var(--skills-lista)", "da lista de skills");

  const abrir = (n: string) => {
    gravar();
    setAberta(n);
    setNome(n);
    setErro(null);
  };

  const nova = async () => {
    const livre = nomeLivre("nova-skill", (skills ?? []).map((s) => s.nome));
    pendente.current = { nome: livre, texto: modelo(livre) };
    await reler();
    abrir(livre);
  };

  const mudar = (texto: string) => {
    if (!atual) return;
    const s = { nome: atual.nome, texto };
    setSkills((prev) => prev?.map((x) => (x.nome === s.nome ? s : x)) ?? prev);
    pendente.current = s;
    window.clearTimeout(timer.current);
    timer.current = window.setTimeout(gravar, 500);
  };

  const renomear = async () => {
    const novo = nome.trim();
    if (!atual || novo === atual.nome) return;
    try {
      await gravar();
      await invoke("skill_rename", { from: atual.nome, to: novo });
      // O nome do cabeçalho e o título acompanham, se eram os mesmos do arquivo.
      const texto = atual.texto.replace(/^(---\n(?:.*\n)*?name: )(.+)$/m, (tudo, antes, velho) => (velho.trim() === atual.nome ? antes + novo : tudo)).split("\n").map((l) => (l === `# ${atual.nome}` ? `# ${novo}` : l)).join("\n");
      if (texto !== atual.texto) pendente.current = { nome: novo, texto };
      setAberta(novo);
      setNome(novo);
      await reler();
    } catch (e) {
      setErro(String(e));
      setNome(atual.nome);
    }
  };

  const excluir = async () => {
    if (!atual) return;
    const sim = await ask(`Excluir a skill "${atual.nome}"? Não dá para desfazer.`, { title: "Skills", kind: "warning" });
    if (!sim) return;
    window.clearTimeout(timer.current);
    pendente.current = null;
    try {
      await invoke("skill_delete", { name: atual.nome });
      setAberta(null);
      await reler();
    } catch (e) {
      setErro(String(e));
    }
  };

  return (
    <>
      <p className="ui-nota">Cada skill é um arquivo .md em {pasta || "…"}</p>
      <div className="config-acoes">
        <Botao variante="primario" desativado={!skills} onClick={nova}>
          Nova skill
        </Botao>
        {botoes}
      </div>
      {nota}
      {erro && (
        <p className="ui-nota ui-nota-erro" role="alert">
          {erro}
        </p>
      )}
      {skills?.length === 0 && <p className="ui-nota">Nenhuma skill ainda. Crie uma ou importe os seus arquivos.</p>}
      {!!skills?.length && (
        <div className="skills" style={lista.estilo}>
          <Lista className="skills-lista">
            {skills.map((s) => (
              <ItemLista
                key={s.nome}
                titulo={s.nome}
                sub={descricaoDaSkill(s.texto) || undefined}
                selecionado={s.nome === aberta}
                onClick={() => abrir(s.nome)}
                fim={
                  <Botao tamanho="p" desativado={ocupado} onClick={() => exportarUm(s)}>
                    Exportar
                  </Botao>
                }
              />
            ))}
          </Lista>
          {lista.alca}
          {atual ? (
            <section className="skills-editor" aria-label={`Skill ${atual.nome}`}>
              <div className="config-acoes">
                <Campo
                  className="skills-nome"
                  rotulo="Nome da skill"
                  rotuloOculto
                  value={nome}
                  maxLength={80}
                  onChange={(e) => setNome(e.target.value)}
                  onBlur={renomear}
                  onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                />
                <Botao variante="perigo" onClick={excluir}>
                  Excluir
                </Botao>
              </div>
              <Campo
                className="config-json"
                multilinha
                rotulo="Texto da skill"
                rotuloOculto
                rows={22}
                spellCheck={false}
                value={atual.texto}
                onChange={(e) => mudar(e.target.value)}
              />
            </section>
          ) : (
            <p className="ui-nota">Escolha uma skill para ler ou editar.</p>
          )}
        </div>
      )}
    </>
  );
}
