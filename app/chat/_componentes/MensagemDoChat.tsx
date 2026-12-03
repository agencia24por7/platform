import type { ReactNode } from 'react';
import type { MensagemNaTela } from '@/modules/conversas/interface/telaDoChat';
import { Selo } from './Selo';
import { MarkdownSeguro } from './MarkdownSeguro';

export function MensagemDoChat({ mensagem, children }: { readonly mensagem: MensagemNaTela; readonly children?: ReactNode }) {
  if (mensagem.papel === 'registro') {
    return (
      <li className="chat-msg chat-msg--registro">
        <p>{mensagem.texto}</p>
      </li>
    );
  }
  if (mensagem.papel === 'usuario') {
    return (
      <li className="chat-msg chat-msg--usuario">
        <p className="chat-msg__autor">Você</p>
        <p className="chat-msg__texto">{mensagem.texto}</p>
        <time className="chat-msg__quando">{mensagem.quando}</time>
      </li>
    );
  }
  return (
    <li className="chat-msg chat-msg--agente">
      <p className="chat-msg__autor">Agente</p>
      <MarkdownSeguro texto={mensagem.texto} />
      {mensagem.resumoDasFerramentas ? (
        <details className="chat-ferramentas">
          <summary>{mensagem.resumoDasFerramentas}</summary>
          <ul>
            {mensagem.ferramentas.map((ferramenta, indice) => (
              <li key={`${ferramenta.nome}-${indice}`}>
                <span>{ferramenta.titulo}</span>
                <Selo icone={ferramenta.icone} tom={ferramenta.tom} rotulo={ferramenta.rotulo} />
              </li>
            ))}
          </ul>
        </details>
      ) : null}
      {children}
      <time className="chat-msg__quando">{mensagem.quando}</time>
    </li>
  );
}
