'use client';

import { useEffect, useId, useRef, useState } from 'react';
import { compositorNaTela, teclaEnvia } from '@/modules/conversas/interface/telaDoChat';

type Props = {
  readonly enviando: boolean;
  readonly aoEnviar: (texto: string) => void;
};

const ALTURA_MAXIMA = 220;

export function Compositor({ enviando, aoEnviar }: Props) {
  const [texto, setTexto] = useState('');
  const campo = useRef<HTMLTextAreaElement>(null);
  const idContador = useId();
  const visao = compositorNaTela(texto, enviando);

  useEffect(() => {
    const elemento = campo.current;
    if (!elemento) return;
    elemento.style.height = 'auto';
    elemento.style.height = `${Math.min(elemento.scrollHeight, ALTURA_MAXIMA)}px`;
  }, [texto]);

  useEffect(() => {
    if (!enviando) campo.current?.focus();
  }, [enviando]);

  function enviar() {
    if (!visao.podeEnviar) return;
    aoEnviar(texto.trim());
    setTexto('');
  }

  return (
    <form
      className="chat-compositor"
      onSubmit={(evento) => {
        evento.preventDefault();
        enviar();
      }}
    >
      <label className="so-leitor" htmlFor="chat-texto">
        Mensagem para o agente
      </label>
      <textarea
        id="chat-texto"
        ref={campo}
        className="chat-compositor__campo"
        rows={1}
        value={texto}
        placeholder="Peça algo ao agente. Enter envia, Shift+Enter quebra a linha."
        disabled={enviando}
        aria-describedby={visao.mostrarContador ? idContador : undefined}
        onChange={(evento) => setTexto(evento.target.value)}
        onKeyDown={(evento) => {
          if (!teclaEnvia({ key: evento.key, shiftKey: evento.shiftKey, isComposing: evento.nativeEvent.isComposing })) return;
          evento.preventDefault();
          enviar();
        }}
      />
      <div className="chat-compositor__rodape">
        {visao.mostrarContador ? (
          <span id={idContador} className={visao.acimaDoLimite ? 'chat-compositor__contador chat-compositor__contador--acima' : 'chat-compositor__contador'}>
            {visao.contador}
          </span>
        ) : (
          <span />
        )}
        <button type="submit" className="btn btn--primary" disabled={!visao.podeEnviar} aria-busy={enviando}>
          {enviando ? 'Aguarde…' : 'Enviar'}
        </button>
      </div>
    </form>
  );
}
