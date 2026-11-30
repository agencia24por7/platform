import { carregarPainel } from '@/../app/clientes/[id]/_dados';
import { BotaoDeEnvio } from '@/../app/_components/BotaoDeEnvio';
import { EstadoComIcone } from '@/../app/_components/EstadoComIcone';
import { ConfirmarAcao } from '@/../app/clientes/[id]/_componentes/ConfirmarAcao';
import { EstadoVazio } from '@/../app/clientes/[id]/_componentes/EstadoVazio';
import { arquivarAchadoDeMercadoAcao, pesquisarMercadoAcao } from '@/../app/clientes/[id]/(painel)/contexto/mercado/acoes';
import { modules } from '@/composition';
import { hojeEmSaoPaulo } from '@/modules/brain/domain/tempo';
import { visaoDeMercado } from '@/modules/market/interface/visaoDeMercado';

export async function Mercado({ clienteId, aberta }: { readonly clienteId: string; readonly aberta: boolean }) {
  const { ctx, cliente, podeEditar } = await carregarPainel(clienteId);
  const dossie = await modules().mercado.listarAchados({ organizationId: ctx.organization.id, clientId: cliente.id });
  if (!dossie.ok) {
    return (
      <div className="alert alert--error" role="alert">
        Não foi possível carregar o dossiê de mercado deste cliente. Tente de novo.
      </div>
    );
  }
  const visao = visaoDeMercado({ ...dossie.value, podeOperar: podeEditar, hoje: hojeEmSaoPaulo(new Date()), comRecorteDeClientes: ctx.clientIds !== null });
  const campoCliente = <input type="hidden" name="clienteId" value={clienteId} />;
  const execucao = visao.execucao;

  return (
    <details className="card brain-recolhivel" id="mercado-do-cliente" open={aberta || execucao?.ativa === true}>
      <summary className="card__head">
        <h2 className="card__title" id="t-mercado-do-cliente">Mercado</h2>
        <span className="card__sub">{visao.contagem}</span>
      </summary>
      <div className="pilha">
        <p className="subtle small">{visao.descricao}</p>
        <div className="alert" role="note">
          <span aria-hidden="true">!</span> {visao.avisoDeConteudo}
        </div>
        <p className="subtle small">{visao.limite}</p>

        {visao.aviso ? (
          <div className="alert" role="status">
            {visao.aviso}
          </div>
        ) : null}

        {execucao ? (
          <section className="card" aria-labelledby="mercado-ultima">
            <div className="card__head">
              <h3 className="card__title" id="mercado-ultima">
                Última pesquisa (versão {execucao.versao})
              </h3>
              <EstadoComIcone estado={execucao.estado} />
            </div>
            <div className="card__body">
              {execucao.estado.explicacao ? <p className="subtle">{execucao.estado.explicacao}</p> : null}
              <p className="subtle">{execucao.lentes}</p>
              {execucao.lentesComFalha.length > 0 ? (
                <p className="subtle">
                  Lentes com falha: {execucao.lentesComFalha.join(', ')}. Motivo da última falha: {execucao.motivoDaUltimaFalha}
                </p>
              ) : null}
              {execucao.mensagemDoErro && execucao.mensagemDoErro !== execucao.motivoDaUltimaFalha ? (
                <div className="alert alert--error" role="alert">
                  {execucao.mensagemDoErro}
                </div>
              ) : null}
              <ul className="destino-lista">
                {execucao.contagens.map((contagem) => (
                  <li key={contagem.rotulo} className="destino-lista__item">
                    <span className="destino-lista__textos">
                      <strong>{contagem.valor}</strong>
                      <span className="subtle">{contagem.rotulo}</span>
                    </span>
                  </li>
                ))}
              </ul>
            </div>
          </section>
        ) : null}

        {visao.pesquisa.exibir ? (
          <section className="card" aria-labelledby="mercado-pesquisar">
            <div className="card__head">
              <h3 className="card__title" id="mercado-pesquisar">
                Pesquisar mercado
              </h3>
            </div>
            <div className="card__body">
              {visao.pesquisa.motivoDesabilitado ? (
                <div className="alert" role="status">
                  <span aria-hidden="true">!</span> {visao.pesquisa.motivoDesabilitado}
                </div>
              ) : null}
              <form className="destino-form" action={pesquisarMercadoAcao}>
                {campoCliente}
                <fieldset className="field" disabled={!visao.pesquisa.habilitado}>
                  <legend className="field__label">Lentes (todas por padrão)</legend>
                  {visao.pesquisa.lentes.map((lente) => (
                    <label key={lente.valor} className="row">
                      <input type="checkbox" name="lentes" value={lente.valor} defaultChecked />
                      <span>
                        <strong>{lente.rotulo}</strong> <span className="subtle">({lente.nivel}): {lente.ajuda}</span>
                      </span>
                    </label>
                  ))}
                  <BotaoDeEnvio className="btn" pendente="Solicitando…">
                    Pesquisar mercado
                  </BotaoDeEnvio>
                </fieldset>
              </form>
            </div>
          </section>
        ) : null}

        <section className="card" aria-labelledby="mercado-lista">
          <div className="card__head">
            <h3 className="card__title" id="mercado-lista">
              Achados
            </h3>
          </div>
          <div className="card__body">
            {visao.grupos.length === 0 ? (
              <EstadoVazio titulo="Nenhum achado" texto={visao.semAchados} />
            ) : (
              visao.grupos.map((nivel) => (
                <div key={nivel.nivel} className="pilha">
                  <h4 className="card__title">{nivel.titulo}</h4>
                  {nivel.lentes.map((lente) => (
                    <div key={lente.lente}>
                      <h5 className="field__label">{lente.titulo}</h5>
                      <ul className="destino-lista">
                        {lente.achados.map((achado) => (
                          <li key={achado.id} className="destino-lista__item">
                            <span className="destino-lista__textos">
                              <strong>{achado.titulo}</strong>
                              <span>{achado.resumo}</span>
                              {achado.entidade ? <span className="subtle">Entidade: {achado.entidade}</span> : null}
                              <span className="subtle">
                                Fonte:{' '}
                                {achado.fonteHref ? (
                                  <a href={achado.fonteHref} target="_blank" rel="noopener noreferrer">
                                    {achado.fonteNome} ({achado.fonteDominio})
                                  </a>
                                ) : (
                                  <>
                                    {achado.fonteNome} ({achado.fonteDominio})
                                  </>
                                )}
                              </span>
                              <span className="subtle">{achado.nota}</span>
                              <span className="subtle">{achado.janela}</span>
                              <span className="subtle">
                                <span aria-hidden="true">{achado.situacao.icone}</span> {achado.situacao.rotulo}
                              </span>
                            </span>
                            {visao.podeArquivar ? (
                              <ConfirmarAcao
                                gatilho="Arquivar"
                                rotuloDoGatilho={`Arquivar o achado ${achado.titulo}`}
                                titulo="Arquivar o achado?"
                                descricao="Ele sai do Brain e do planejador. Não dá para desfazer pela tela, e uma nova pesquisa não o recria: a mesma fonte, normalizada, nunca volta para este cliente na mesma lente."
                                confirmar="Arquivar"
                                pendente="Arquivando…"
                                action={arquivarAchadoDeMercadoAcao}
                              >
                                {campoCliente}
                                <input type="hidden" name="achadoId" value={achado.id} />
                              </ConfirmarAcao>
                            ) : null}
                          </li>
                        ))}
                      </ul>
                    </div>
                  ))}
                </div>
              ))
            )}
          </div>
        </section>
      </div>
    </details>
  );
}
