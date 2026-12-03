'use client';

import { useId, useState, useTransition } from 'react';
import { definirClientesDaConversa } from '@/../app/chat/acoes';
import { alternarSelecao, filtrarOpcoes, resumoDoFoco, TEXTO_DO_FOCO, type OpcaoDeCliente } from '@/modules/conversas/interface/telaDoChat';

type Props = {
  readonly opcoes: readonly OpcaoDeCliente[];
  readonly inicial: readonly string[];
  readonly conversaId?: string;
  readonly rotulo?: string;
};

export function SeletorDeClientes({ opcoes, inicial, conversaId, rotulo = 'Clientes em foco' }: Props) {
  const [escolhidos, setEscolhidos] = useState<readonly string[]>(inicial);
  const [salvos, setSalvos] = useState<readonly string[]>(inicial);
  const [busca, setBusca] = useState('');
  const [aberto, setAberto] = useState(conversaId === undefined);
  const [erro, setErro] = useState<string | null>(null);
  const [salvando, iniciar] = useTransition();
  const idBusca = useId();
  const idTexto = useId();
  const visiveis = filtrarOpcoes(opcoes, busca);
  const alterado = escolhidos.length !== salvos.length || escolhidos.some((id) => !salvos.includes(id));

  function salvar() {
    if (!conversaId) return;
    setErro(null);
    iniciar(async () => {
      const resultado = await definirClientesDaConversa(conversaId, escolhidos);
      if (resultado.erro) {
        setErro(resultado.erro);
        return;
      }
      setSalvos(escolhidos);
      setAberto(false);
    });
  }

  return (
    <div className="chat-foco">
      {conversaId ? (
        <button type="button" className="btn btn--compacto" aria-expanded={aberto} onClick={() => setAberto(!aberto)}>
          {rotulo}: {resumoDoFoco(opcoes, salvos)}
        </button>
      ) : (
        <p className="chat-foco__rotulo">{rotulo}</p>
      )}
      {aberto ? (
        <div className="chat-foco__painel">
          <label className="chat-foco__rotulo" htmlFor={idBusca}>
            Buscar cliente
          </label>
          <input id={idBusca} className="input input--compacto" type="search" value={busca} onChange={(evento) => setBusca(evento.target.value)} autoComplete="off" />
          <p className="chat-foco__ajuda" id={idTexto}>
            {TEXTO_DO_FOCO}
          </p>
          <ul className="chat-foco__lista" aria-label="Clientes disponíveis">
            {visiveis.map((opcao) => (
              <li key={opcao.id}>
                <label className="chat-foco__opcao">
                  <input type="checkbox" checked={escolhidos.includes(opcao.id)} onChange={() => setEscolhidos(alternarSelecao(escolhidos, opcao.id))} />
                  <span>{opcao.nome}</span>
                </label>
              </li>
            ))}
            {visiveis.length === 0 ? <li className="chat-foco__vazio">Nenhum cliente encontrado.</li> : null}
          </ul>
          {conversaId === undefined
            ? escolhidos.map((id) => <input key={id} type="hidden" name="clienteId" value={id} />)
            : null}
          {erro ? (
            <p className="alert alert--error" role="alert">
              {erro}
            </p>
          ) : null}
          {conversaId ? (
            <div className="chat-foco__acoes">
              <button type="button" className="btn btn--compacto" onClick={() => { setEscolhidos(salvos); setAberto(false); }}>
                Cancelar
              </button>
              <button type="button" className="btn btn--primary btn--compacto" onClick={salvar} disabled={salvando || !alterado} aria-busy={salvando}>
                {salvando ? 'Salvando…' : 'Salvar foco'}
              </button>
            </div>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}
