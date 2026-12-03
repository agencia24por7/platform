'use client';

import { useEffect, useState, useSyncExternalStore, type ReactNode } from 'react';
import { painelAberto, type EstadoDoPainel } from '@/modules/conversas/interface/telaDoChat';

const CONSULTA = '(min-width: 1100px)';

function observarLargura(aviso: () => void) {
  const lista = window.matchMedia(CONSULTA);
  lista.addEventListener('change', aviso);
  return () => lista.removeEventListener('change', aviso);
}

function larguraAtual() {
  return window.matchMedia(CONSULTA).matches;
}

type Props = {
  readonly esquerda: ReactNode;
  readonly direita: ReactNode;
  readonly rotuloEsquerda: string;
  readonly rotuloDireita: string;
  readonly children: ReactNode;
};

function atributo(estado: EstadoDoPainel): string {
  return estado === null ? 'padrao' : estado ? 'aberto' : 'fechado';
}

export function MoldeDoChat({ esquerda, direita, rotuloEsquerda, rotuloDireita, children }: Props) {
  const telaLarga = useSyncExternalStore(observarLargura, larguraAtual, () => true);
  const [conversas, setConversas] = useState<EstadoDoPainel>(null);
  const [agente, setAgente] = useState<EstadoDoPainel>(null);
  const conversasAbertas = telaLarga || painelAberto(conversas, false, true);
  const agenteAberto = painelAberto(agente, telaLarga, true);

  useEffect(() => {
    function aoTeclar(evento: KeyboardEvent) {
      if (evento.key !== 'Escape' || telaLarga) return;
      setConversas(false);
      setAgente(false);
    }
    window.addEventListener('keydown', aoTeclar);
    return () => window.removeEventListener('keydown', aoTeclar);
  }, [telaLarga]);

  return (
    <div className="chat">
      <div className="chat-barra">
        {!telaLarga ? (
          <button type="button" className="btn btn--compacto" aria-expanded={conversasAbertas} aria-controls="chat-conversas" onClick={() => setConversas(!conversasAbertas)}>
            {rotuloEsquerda}
          </button>
        ) : null}
        <button type="button" className="btn btn--compacto chat-barra__direita" aria-expanded={agenteAberto} aria-controls="chat-agente" onClick={() => setAgente(!agenteAberto)}>
          {rotuloDireita}
        </button>
      </div>
      <aside id="chat-conversas" className="chat-lateral chat-lateral--esquerda" data-estado={atributo(conversas)} aria-label={rotuloEsquerda}>
        {!telaLarga ? (
          <button type="button" className="btn btn--compacto chat-lateral__fechar" onClick={() => setConversas(false)}>
            Fechar
          </button>
        ) : null}
        {esquerda}
      </aside>
      <div className="chat-centro">{children}</div>
      <aside id="chat-agente" className="chat-lateral chat-lateral--direita" data-estado={atributo(agente)} aria-label={rotuloDireita}>
        <button type="button" className="btn btn--compacto chat-lateral__fechar" onClick={() => setAgente(false)}>
          Fechar
        </button>
        {direita}
      </aside>
    </div>
  );
}
