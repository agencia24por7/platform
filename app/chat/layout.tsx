import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import { Shell } from '@/../app/_components/Shell';
import { modules } from '@/composition';
import { canAdminister } from '@/modules/identity/domain/user';
import { itemDaLista, painelDoAgente } from '@/modules/conversas/interface/telaDoChat';
import { requireContext } from '@/shared/http/currentOrganization';
import { quemConversa } from './_contexto';
import { ItemDaConversa } from './_componentes/ItemDaConversa';
import { MoldeDoChat } from './_componentes/MoldeDoChat';
import { PainelDoAgente } from './_componentes/PainelDoAgente';
import Link from 'next/link';

export const dynamic = 'force-dynamic';

export const metadata: Metadata = { title: 'Agente' };

export default async function ChatLayout({ children }: { readonly children: ReactNode }) {
  const ctx = await requireContext();
  const conversas = await modules().conversas.service.listar(quemConversa(ctx));
  const configuracao = await modules().conversas.service.configuracao(ctx.organization.id);
  const painel = painelDoAgente({
    catalogo: modules().conversas.catalogo(),
    modoAutomatico: configuracao.modoAutomatico,
    podeAdministrar: canAdminister(ctx.role),
  });

  return (
    <Shell title="Agente" organization={ctx.organization} active="/chat">
      <MoldeDoChat
        rotuloEsquerda="Conversas"
        rotuloDireita="O que o agente pode fazer"
        esquerda={
          <nav className="chat-conversas" aria-label="Conversas">
            <Link href="/chat" className="btn btn--primary chat-conversas__nova">
              Nova conversa
            </Link>
            {conversas.length === 0 ? (
              <p className="chat-conversas__vazio">Nenhuma conversa ainda.</p>
            ) : (
              <ul className="chat-conversas__lista">
                {conversas.map((conversa) => (
                  <ItemDaConversa key={conversa.id} item={itemDaLista(conversa)} />
                ))}
              </ul>
            )}
          </nav>
        }
        direita={<PainelDoAgente painel={painel} />}
      >
        {children}
      </MoldeDoChat>
    </Shell>
  );
}
