import type { AcaoNaTela } from '@/modules/conversas/interface/telaDoChat';
import { Selo } from './Selo';

type Props = {
  readonly acao: AcaoNaTela;
  readonly emDecisao: boolean;
  readonly aoRevisar: (acaoId: string) => void;
  readonly aoRecusar: (acaoId: string) => void;
};

export function CartaoDeAcao({ acao, emDecisao, aoRevisar, aoRecusar }: Props) {
  return (
    <section className="chat-acao" aria-label={`Ação: ${acao.titulo}`}>
      <div className="chat-acao__topo">
        <div>
          <h3 className="chat-acao__titulo">{acao.titulo}</h3>
          <p className="chat-acao__alvo">{acao.alvo}</p>
        </div>
        <Selo icone={acao.icone} tom={acao.tom} rotulo={acao.rotuloDoEstado} />
      </div>
      {acao.rotuloAutomatica ? <p className="chat-acao__auto">{acao.rotuloAutomatica}</p> : null}
      {acao.mudancas.length > 0 ? (
        <ul className="chat-acao__mudancas">
          {acao.mudancas.map((mudanca) => (
            <li key={mudanca.campo}>
              <span className="chat-acao__campo">{mudanca.campo}</span>: {mudanca.antes} <span aria-hidden="true">→</span>
              <span className="so-leitor"> para </span> {mudanca.depois}
            </li>
          ))}
        </ul>
      ) : null}
      {acao.desfecho ? <p className="chat-acao__desfecho">{acao.desfecho}</p> : null}
      {acao.avisoDeResultado ? <p className="chat-acao__aviso">{acao.avisoDeResultado}</p> : null}
      {acao.pendente ? (
        <div className="chat-acao__rodape">
          <span className="chat-acao__vencimento">{acao.vencimento}</span>
          {acao.avisoDePapel ? <span className="chat-acao__vencimento">{acao.avisoDePapel}</span> : null}
          <div className="chat-acao__botoes">
            {acao.podeConfirmar ? (
              <button type="button" className="btn btn--primary btn--compacto" onClick={() => aoRevisar(acao.id)} disabled={emDecisao}>
                Revisar e decidir
              </button>
            ) : null}
            {acao.podeRecusar ? (
              <button type="button" className="btn btn--compacto" onClick={() => aoRecusar(acao.id)} disabled={emDecisao}>
                Recusar
              </button>
            ) : null}
          </div>
        </div>
      ) : null}
    </section>
  );
}
