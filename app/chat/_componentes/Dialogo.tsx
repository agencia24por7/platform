'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';

type Props = {
  readonly aberto: boolean;
  readonly aoFechar: () => void;
  readonly titulo: string;
  readonly descricao?: string;
  readonly largo?: boolean;
  readonly children: ReactNode;
};

export function Dialogo({ aberto, aoFechar, titulo, descricao, largo = false, children }: Props) {
  const elemento = useRef<HTMLDialogElement>(null);
  const idTitulo = useId();
  const idDescricao = useId();

  useEffect(() => {
    const dialogo = elemento.current;
    if (!dialogo) return;
    if (aberto && !dialogo.open) dialogo.showModal();
    if (!aberto && dialogo.open) dialogo.close();
  }, [aberto]);

  return (
    <dialog
      ref={elemento}
      role="dialog"
      aria-modal="true"
      aria-labelledby={idTitulo}
      aria-describedby={descricao ? idDescricao : undefined}
      className={largo ? 'chat-dialogo chat-dialogo--largo' : 'chat-dialogo'}
      onClose={aoFechar}
      onCancel={(evento) => {
        evento.preventDefault();
        aoFechar();
      }}
    >
      {aberto ? (
        <div className="chat-dialogo__corpo">
          <h2 className="chat-dialogo__titulo" id={idTitulo}>
            {titulo}
          </h2>
          {descricao ? (
            <p className="chat-dialogo__descricao" id={idDescricao}>
              {descricao}
            </p>
          ) : null}
          {children}
        </div>
      ) : null}
    </dialog>
  );
}
