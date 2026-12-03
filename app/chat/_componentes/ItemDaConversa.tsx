'use client';

import Link from 'next/link';
import { usePathname } from 'next/navigation';
import { useState } from 'react';
import { apagarConversa, renomearConversa } from '@/../app/chat/acoes';
import { BotaoDeEnvio } from '@/../app/_components/BotaoDeEnvio';
import type { ItemDaLista } from '@/modules/conversas/interface/telaDoChat';
import { Dialogo } from './Dialogo';

type Dialogos = 'renomear' | 'apagar' | null;

export function ItemDaConversa({ item }: { readonly item: ItemDaLista }) {
  const ativa = usePathname() === item.href;
  const [dialogo, setDialogo] = useState<Dialogos>(null);

  return (
    <li className={ativa ? 'chat-item chat-item--ativa' : 'chat-item'}>
      <Link href={item.href} className="chat-item__link" aria-current={ativa ? 'page' : undefined}>
        <span className="chat-item__titulo">{item.titulo}</span>
        {item.clientes.length > 0 ? (
          <span className="chat-item__etiquetas">
            {item.clientes.map((nome) => (
              <span key={nome} className="chat-etiqueta">
                {nome}
              </span>
            ))}
          </span>
        ) : null}
        <span className="chat-item__quando">{item.quando}</span>
      </Link>
      <div className="chat-item__acoes">
        <button type="button" className="btn btn--compacto" aria-label={`Renomear conversa ${item.titulo}`} onClick={() => setDialogo('renomear')}>
          Renomear
        </button>
        <button type="button" className="btn btn--compacto" aria-label={`Apagar conversa ${item.titulo}`} onClick={() => setDialogo('apagar')}>
          Apagar
        </button>
      </div>

      <Dialogo aberto={dialogo === 'renomear'} aoFechar={() => setDialogo(null)} titulo="Renomear conversa">
        <form action={renomearConversa} className="chat-dialogo__form" onSubmit={() => setTimeout(() => setDialogo(null), 0)}>
          <input type="hidden" name="conversaId" value={item.id} />
          <label className="chat-foco__rotulo" htmlFor={`titulo-${item.id}`}>
            Novo título
          </label>
          <input id={`titulo-${item.id}`} className="input" name="titulo" defaultValue={item.titulo} maxLength={120} required autoFocus />
          <div className="chat-dialogo__acoes">
            <button type="button" className="btn" onClick={() => setDialogo(null)}>
              Cancelar
            </button>
            <BotaoDeEnvio className="btn btn--primary" pendente="Salvando…">
              Salvar
            </BotaoDeEnvio>
          </div>
        </form>
      </Dialogo>

      <Dialogo
        aberto={dialogo === 'apagar'}
        aoFechar={() => setDialogo(null)}
        titulo="Apagar conversa?"
        descricao={`A conversa "${item.titulo}" e suas mensagens serão apagadas. Isso não pode ser desfeito.`}
      >
        <form action={apagarConversa} className="chat-dialogo__form" onSubmit={() => setTimeout(() => setDialogo(null), 0)}>
          <input type="hidden" name="conversaId" value={item.id} />
          <div className="chat-dialogo__acoes">
            <button type="button" className="btn" autoFocus onClick={() => setDialogo(null)}>
              Cancelar
            </button>
            <BotaoDeEnvio className="btn btn--perigo-solido" pendente="Apagando…">
              Apagar conversa
            </BotaoDeEnvio>
          </div>
        </form>
      </Dialogo>
    </li>
  );
}
