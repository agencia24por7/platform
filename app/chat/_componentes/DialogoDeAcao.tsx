'use client';

import type { AcaoNaTela } from '@/modules/conversas/interface/telaDoChat';
import { Dialogo } from './Dialogo';
import { Selo } from './Selo';

type Props = {
  readonly acao: AcaoNaTela | null;
  readonly decidindo: boolean;
  readonly erro: string | null;
  readonly aoDecidir: (acaoId: string, decisao: 'confirmar' | 'recusar') => void;
  readonly aoFechar: () => void;
};

export function DialogoDeAcao({ acao, decidindo, erro, aoDecidir, aoFechar }: Props) {
  return (
    <Dialogo aberto={acao !== null} aoFechar={aoFechar} titulo={acao?.titulo ?? 'Ação'} descricao={acao?.alvo} largo>
      {acao ? (
        <>
          <Selo icone={acao.icone} tom={acao.tom} rotulo={acao.rotuloDoEstado} />
          {acao.mudancas.length > 0 ? (
            <div className="chat-tabela" role="region" aria-label="Mudanças propostas" tabIndex={0}>
              <table>
                <thead>
                  <tr>
                    <th scope="col">Campo</th>
                    <th scope="col">Antes</th>
                    <th scope="col">Depois</th>
                  </tr>
                </thead>
                <tbody>
                  {acao.mudancas.map((mudanca) => (
                    <tr key={mudanca.campo}>
                      <th scope="row">{mudanca.campo}</th>
                      <td>{mudanca.antes}</td>
                      <td>{mudanca.depois}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : null}
          {acao.impacto ? (
            <div className="chat-impacto" role="group" aria-label="Impacto financeiro">
              <p className="chat-impacto__titulo">Impacto financeiro</p>
              <dl className="chat-impacto__lista">
                <div>
                  <dt>Antes</dt>
                  <dd>{acao.impacto.antes}</dd>
                </div>
                <div>
                  <dt>Depois</dt>
                  <dd>{acao.impacto.depois}</dd>
                </div>
                {acao.impacto.diferenca ? (
                  <div>
                    <dt>Diferença</dt>
                    <dd className="chat-impacto__destaque">{acao.impacto.diferenca}</dd>
                  </div>
                ) : null}
                {acao.impacto.projecaoDoMes ? (
                  <div>
                    <dt>Projeção</dt>
                    <dd className="chat-impacto__destaque">{acao.impacto.projecaoDoMes}</dd>
                  </div>
                ) : null}
              </dl>
            </div>
          ) : null}
          {acao.avisoNaoValidada ? <p className="alert alert--warn">{acao.avisoNaoValidada}</p> : null}
          {acao.avisos.length > 0 ? (
            <ul className="chat-avisos">
              {acao.avisos.map((aviso) => (
                <li key={aviso} className="alert alert--warn">
                  {aviso}
                </li>
              ))}
            </ul>
          ) : null}
          <p className="chat-acao__vencimento">{acao.vencimento}</p>
          {erro ? (
            <p className="alert alert--error" role="alert">
              {erro}
            </p>
          ) : null}
          <div className="chat-dialogo__acoes">
            <button type="button" className="btn" onClick={() => aoDecidir(acao.id, 'recusar')} disabled={decidindo || !acao.podeRecusar}>
              Recusar
            </button>
            {acao.podeConfirmar ? (
              <button type="button" className="btn btn--primary" onClick={() => aoDecidir(acao.id, 'confirmar')} disabled={decidindo} aria-busy={decidindo}>
                {decidindo ? 'Aplicando…' : 'Confirmar e aplicar'}
              </button>
            ) : null}
          </div>
        </>
      ) : null}
    </Dialogo>
  );
}
