import { cookies } from 'next/headers';
import { notFound, redirect } from 'next/navigation';
import { MensagemDaUrl } from '@/../app/_components/MensagemDaUrl';
import { modules } from '@/composition';
import { estadoInicial, opcoesDeClientes, type AcaoBruta } from '@/modules/conversas/interface/telaDoChat';
import { COOKIE_DA_PRIMEIRA_MENSAGEM, primeiraMensagemDaConversa } from '@/modules/conversas/interface/primeiraMensagem';
import { requireContext } from '@/shared/http/currentOrganization';
import { podeAlterarContas, quemConversa } from '../_contexto';
import { Conversa } from '../_componentes/Conversa';

export const dynamic = 'force-dynamic';

type Props = {
  readonly params: Promise<{ id: string }>;
  readonly searchParams: Promise<{ erro?: string; feito?: string; n?: string }>;
};

export default async function ConversaPage({ params, searchParams }: Props) {
  const { id } = await params;
  const consulta = await searchParams;
  const ctx = await requireContext();
  const aberta = await modules().conversas.service.abrir(quemConversa(ctx), id);
  if (!aberta.ok) {
    if (aberta.error.code === 'not_found') notFound();
    redirect(`/chat?erro=${encodeURIComponent(aberta.error.message)}`);
  }
  const { conversa, mensagens, acoes } = aberta.value;
  const clientes = await modules().clients.list(ctx.organization.id);
  const emFoco = conversa.clientes.map((cliente) => cliente.id);
  const opcoes = opcoesDeClientes(clientes, ctx.clientIds, emFoco);
  const inicial = estadoInicial({
    conversaId: conversa.id,
    mensagens,
    acoes: acoes as readonly AcaoBruta[],
    podeAlterarContas: podeAlterarContas(ctx),
    agora: new Date(),
  });

  const primeiraMensagem = mensagens.length === 0 ? primeiraMensagemDaConversa((await cookies()).get(COOKIE_DA_PRIMEIRA_MENSAGEM)?.value, conversa.id) : null;

  return (
    <>
      <MensagemDaUrl erro={consulta.erro} feito={consulta.feito} n={consulta.n} />
      <Conversa
        key={conversa.id}
        inicial={inicial}
        titulo={conversa.titulo}
        opcoes={opcoes}
        clientesEmFoco={emFoco}
        primeiraMensagem={primeiraMensagem}
      />
    </>
  );
}
