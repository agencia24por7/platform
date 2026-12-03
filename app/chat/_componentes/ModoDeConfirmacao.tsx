'use client';

import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { definirModoAutomatico } from '@/../app/chat/acoes';
import { BotaoDeEnvio } from '@/../app/_components/BotaoDeEnvio';
import { EXPLICACAO_DO_MODO_AUTOMATICO, type PainelDoAgente } from '@/modules/conversas/interface/telaDoChat';
import { Dialogo } from './Dialogo';

export function ModoDeConfirmacao({ painel }: { readonly painel: PainelDoAgente }) {
  const caminho = usePathname();
  const [confirmando, setConfirmando] = useState(false);
  const formulario = (
    <form action={definirModoAutomatico} className="chat-dialogo__form">
      <input type="hidden" name="ligado" value={painel.proximoValor} />
      <input type="hidden" name="voltarPara" value={caminho} />
      {painel.pedeConfirmacao ? (
        <div className="chat-dialogo__acoes">
          <button type="button" className="btn" autoFocus onClick={() => setConfirmando(false)}>
            Cancelar
          </button>
          <BotaoDeEnvio className="btn btn--primary" pendente="Ligando…">
            Ligar modo automático
          </BotaoDeEnvio>
        </div>
      ) : (
        <BotaoDeEnvio className="btn btn--compacto" pendente="Salvando…">
          {painel.rotuloDoBotao}
        </BotaoDeEnvio>
      )}
    </form>
  );

  return (
    <section className="chat-modo" aria-labelledby="chat-modo-titulo">
      <h2 className="chat-painel__subtitulo" id="chat-modo-titulo">
        Modo de confirmação
      </h2>
      <p className="chat-modo__estado">{painel.textoDoModo}</p>
      {painel.podeAlterarModo ? (
        painel.pedeConfirmacao ? (
          <>
            <button type="button" className="btn btn--compacto" onClick={() => setConfirmando(true)}>
              {painel.rotuloDoBotao}
            </button>
            <Dialogo aberto={confirmando} aoFechar={() => setConfirmando(false)} titulo="Ligar o modo automático?" descricao={EXPLICACAO_DO_MODO_AUTOMATICO}>
              {formulario}
            </Dialogo>
          </>
        ) : (
          formulario
        )
      ) : null}
    </section>
  );
}
