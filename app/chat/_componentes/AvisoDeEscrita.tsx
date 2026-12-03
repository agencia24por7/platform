'use client';

import { usePathname } from 'next/navigation';
import { aceitarAvisoDeEscrita } from '@/../app/chat/acoes';
import { BotaoDeEnvio } from '@/../app/_components/BotaoDeEnvio';
import type { AvisoDeEscritaNaTela } from '@/modules/conversas/interface/avisoDeEscritaNaTela';

export function AvisoDeEscrita({ aviso }: { readonly aviso: AvisoDeEscritaNaTela }) {
  const caminho = usePathname();
  return (
    <section className="alert chat-aviso" role="region" aria-labelledby="chat-aviso-titulo">
      <h2 className="chat-aviso__titulo" id="chat-aviso-titulo">
        {aviso.titulo}
      </h2>
      <ul className="chat-aviso__pontos">
        {aviso.pontos.map((ponto) => (
          <li key={ponto}>{ponto}</li>
        ))}
      </ul>
      <form action={aceitarAvisoDeEscrita} className="chat-aviso__form">
        <input type="hidden" name="voltarPara" value={caminho} />
        <BotaoDeEnvio className="btn btn--primary" pendente="Registrando…">
          {aviso.rotuloDoBotao}
        </BotaoDeEnvio>
        <p className="chat-aviso__nota">Até você aceitar, o agente só lê: nenhuma alteração em conta de anúncio é proposta nem confirmada.</p>
      </form>
    </section>
  );
}
