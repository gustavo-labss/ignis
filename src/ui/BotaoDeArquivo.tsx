import { useRef, type ComponentProps } from "react";
import { BotaoIcone } from "./BotaoIcone";

type Props = Omit<ComponentProps<typeof BotaoIcone>, "onClick"> & {
  /** Tipos que o seletor do sistema mostra, como no `accept` do HTML. */
  aceita: string;
  onArquivos: (arquivos: File[]) => void;
};

/** Botão de ícone que abre o seletor de arquivos do sistema. */
export function BotaoDeArquivo({ aceita, onArquivos, ...botao }: Props) {
  const campo = useRef<HTMLInputElement>(null);
  return (
    <>
      <BotaoIcone {...botao} onClick={() => campo.current?.click()} />
      <input
        ref={campo}
        type="file"
        accept={aceita}
        multiple
        hidden
        onChange={(e) => {
          onArquivos([...(e.target.files ?? [])]);
          // Sem limpar, escolher o mesmo arquivo de novo não faria nada.
          e.target.value = "";
        }}
      />
    </>
  );
}
