'use client';

import { useRouter } from 'next/navigation';
import { useEffect, useReducer, useRef } from 'react';
import { consumirPrimeiraMensagem, decidirAcao } from '@/../app/chat/acoes';
import {
  acaoDoDialogo,
  acoesDaMensagem,
  acoesSoltas,
  erroDaResposta,
  lerEvento,
  MENSAGEM_DE_REDE,
  reduzir,
  separarLinhas,
  SUGESTOES_DE_PEDIDO,
  type EstadoDaTela,
  type OpcaoDeCliente,
} from '@/modules/conversas/interface/telaDoChat';
import { CartaoDeAcao } from './CartaoDeAcao';
import { Compositor } from './Compositor';
import { DialogoDeAcao } from './DialogoDeAcao';
import { MensagemDoChat } from './MensagemDoChat';
import { SeletorDeClientes } from './SeletorDeClientes';

type Props = {
  readonly inicial: EstadoDaTela;
  readonly titulo: string;
  readonly opcoes: readonly OpcaoDeCliente[];
  readonly clientesEmFoco: readonly string[];
  readonly primeiraMensagem: string | null;
};

export function Conversa({ inicial, titulo, opcoes, clientesEmFoco, primeiraMensagem }: Props) {
  const [estado, passo] = useReducer(reduzir, inicial);
  const router = useRouter();
  const fim = useRef<HTMLDivElement>(null);
  const jaEnviouAoAbrir = useRef(false);
  const dialogo = acaoDoDialogo(estado);

  useEffect(() => {
    passo({ tipo: 'sincronizar', servidor: inicial });
  }, [inicial]);

  useEffect(() => {
    fim.current?.scrollIntoView({ block: 'end' });
  }, [estado.mensagens.length, estado.acoes.length, estado.atividade, estado.erro]);

  async function enviar(texto: string) {
    passo({ tipo: 'enviar', texto });
    try {
      const resposta = await fetch(`/api/chat/${encodeURIComponent(estado.conversaId)}/mensagens`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ texto }),
      });
      if (!resposta.ok || !resposta.body) {
        const corpo: unknown = await resposta.json().catch(() => null);
        passo({ tipo: 'falha', mensagem: erroDaResposta(resposta.status, corpo) });
        return;
      }
      const leitor = resposta.body.getReader();
      const decodificador = new TextDecoder();
      let resto = '';
      for (;;) {
        const { done, value } = await leitor.read();
        const separado = separarLinhas(resto, decodificador.decode(value, { stream: !done }) + (done ? '\n' : ''));
        resto = separado.resto;
        for (const linha of separado.linhas) {
          const evento = lerEvento(linha);
          if (evento) passo({ tipo: 'evento', evento, agora: new Date() });
        }
        if (done) break;
      }
      passo({ tipo: 'fim' });
    } catch {
      passo({ tipo: 'falha', mensagem: MENSAGEM_DE_REDE });
    } finally {
      router.refresh();
    }
  }

  useEffect(() => {
    if (jaEnviouAoAbrir.current) return;
    jaEnviouAoAbrir.current = true;
    if (primeiraMensagem && inicial.mensagens.length === 0) {
      void consumirPrimeiraMensagem().then(() => enviar(primeiraMensagem));
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  async function decidir(acaoId: string, decisao: 'confirmar' | 'recusar') {
    passo({ tipo: 'decisao_iniciada', acaoId });
    try {
      const resultado = await decidirAcao(estado.conversaId, acaoId, decisao);
      if (resultado.erro || !resultado.acao) {
        passo({ tipo: 'decisao_falhou', mensagem: resultado.erro ?? '' });
        return;
      }
      passo({ tipo: 'decidida', acao: resultado.acao, registro: resultado.registro ?? null, agora: new Date() });
      router.refresh();
    } catch {
      passo({ tipo: 'decisao_falhou', mensagem: MENSAGEM_DE_REDE });
    }
  }

  const vazia = estado.mensagens.length === 0 && !estado.enviando;

  return (
    <section className="chat-conversa" aria-label={`Conversa: ${titulo}`}>
      <header className="chat-conversa__cabecalho">
        <h1 className="chat-conversa__titulo">{titulo}</h1>
        <SeletorDeClientes opcoes={opcoes} inicial={clientesEmFoco} conversaId={estado.conversaId} />
      </header>

      <div className="chat-mensagens" role="log" aria-live="polite" aria-relevant="additions" aria-label="Mensagens">
        {vazia ? (
          <div className="chat-vazio">
            <p className="chat-vazio__titulo">Comece pedindo algo ao agente</p>
            <ul className="chat-sugestoes">
              {SUGESTOES_DE_PEDIDO.map((sugestao) => (
                <li key={sugestao}>
                  <button type="button" className="chat-sugestao" onClick={() => void enviar(sugestao)} disabled={estado.enviando}>
                    {sugestao}
                  </button>
                </li>
              ))}
            </ul>
          </div>
        ) : (
          <ol className="chat-lista">
            {estado.mensagens.map((mensagem) => (
              <MensagemDoChat key={mensagem.id} mensagem={mensagem}>
                {acoesDaMensagem(estado, mensagem).map((acao) => (
                  <CartaoDeAcao
                    key={acao.id}
                    acao={acao}
                    emDecisao={estado.acaoEmDecisao === acao.id}
                    aoRevisar={(id) => passo({ tipo: 'abrir_dialogo', acaoId: id })}
                    aoRecusar={(id) => void decidir(id, 'recusar')}
                  />
                ))}
              </MensagemDoChat>
            ))}
            {acoesSoltas(estado).map((acao) => (
              <li key={acao.id} className="chat-msg chat-msg--solta">
                <CartaoDeAcao
                  acao={acao}
                  emDecisao={estado.acaoEmDecisao === acao.id}
                  aoRevisar={(id) => passo({ tipo: 'abrir_dialogo', acaoId: id })}
                  aoRecusar={(id) => void decidir(id, 'recusar')}
                />
              </li>
            ))}
          </ol>
        )}
        {estado.atividade ? (
          <p className="chat-atividade" role="status">
            <span className="chat-atividade__ponto" aria-hidden="true" />
            {estado.atividade}
          </p>
        ) : null}
        {estado.erro ? (
          <div className="alert alert--error chat-erro" role="alert">
            <span>{estado.erro}</span>
            {estado.ultimoTexto ? (
              <button type="button" className="btn btn--compacto" onClick={() => void enviar(estado.ultimoTexto ?? '')} disabled={estado.enviando}>
                Tentar de novo
              </button>
            ) : null}
          </div>
        ) : null}
        <div ref={fim} />
      </div>

      <Compositor enviando={estado.enviando} aoEnviar={(texto) => void enviar(texto)} />

      <DialogoDeAcao
        acao={dialogo}
        decidindo={estado.acaoEmDecisao !== null}
        erro={estado.erroDaDecisao}
        aoDecidir={(id, decisao) => void decidir(id, decisao)}
        aoFechar={() => passo({ tipo: 'fechar_dialogo' })}
      />
    </section>
  );
}
