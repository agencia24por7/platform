import { CampoDaPrimeiraMensagem } from './_componentes/CampoDaPrimeiraMensagem';
import { BotaoDeEnvio } from '@/../app/_components/BotaoDeEnvio';
import { MensagemDaUrl } from '@/../app/_components/MensagemDaUrl';
import { modules } from '@/composition';
import { opcoesDeClientes, SUGESTOES_DE_PEDIDO } from '@/modules/conversas/interface/telaDoChat';
import { requireContext } from '@/shared/http/currentOrganization';
import { SeletorDeClientes } from './_componentes/SeletorDeClientes';
import { criarConversa } from './acoes';

export const dynamic = 'force-dynamic';

export default async function ChatPage({ searchParams }: { readonly searchParams: Promise<{ erro?: string; feito?: string; n?: string }> }) {
  const ctx = await requireContext();
  const params = await searchParams;
  const clientes = await modules().clients.list(ctx.organization.id);
  const opcoes = opcoesDeClientes(clientes, ctx.clientIds);

  return (
    <section className="chat-conversa" aria-labelledby="chat-nova-titulo">
      <header className="chat-conversa__cabecalho">
        <h1 className="chat-conversa__titulo" id="chat-nova-titulo">
          Nova conversa com o agente
        </h1>
      </header>
      <div className="chat-nova">
        <MensagemDaUrl erro={params.erro} feito={params.feito} n={params.n} />
        <form action={criarConversa} className="chat-nova__form">
          <SeletorDeClientes opcoes={opcoes} inicial={[]} />
          <label className="chat-foco__rotulo" htmlFor="chat-primeira">
            Primeira mensagem (opcional)
          </label>
          <CampoDaPrimeiraMensagem />
          <ul className="chat-sugestoes chat-sugestoes--texto" aria-label="Exemplos de pedido">
            {SUGESTOES_DE_PEDIDO.map((sugestao) => (
              <li key={sugestao}>{sugestao}</li>
            ))}
          </ul>
          <BotaoDeEnvio className="btn btn--primary" pendente="Criando…">
            Começar conversa
          </BotaoDeEnvio>
        </form>
      </div>
    </section>
  );
}
