'use client';

import { guardarRascunho } from '@/modules/conversas/interface/rascunhoDaPrimeiraMensagem';

export function CampoDaPrimeiraMensagem() {
  return (
    <textarea
      id="chat-primeira"
      name="mensagem"
      className="chat-compositor__campo"
      rows={3}
      maxLength={2000}
      placeholder="Peça algo ao agente"
      onChange={(evento) => guardarRascunho(window.sessionStorage, evento.currentTarget.value, Date.now())}
    />
  );
}
