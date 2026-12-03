import type { PainelDoAgente as Painel } from '@/modules/conversas/interface/telaDoChat';
import { ModoDeConfirmacao } from './ModoDeConfirmacao';

export function PainelDoAgente({ painel }: { readonly painel: Painel }) {
  return (
    <div className="chat-painel">
      <h2 className="chat-painel__titulo">O que o agente pode fazer</h2>
      <p className="chat-painel__resumo">{painel.resumo}</p>
      {painel.grupos.map((grupo) => (
        <section key={grupo.chave} className="chat-grupo">
          <h3 className="chat-painel__subtitulo">{grupo.titulo}</h3>
          <p className="chat-grupo__resumo">{grupo.resumo}</p>
          <ul className="chat-grupo__lista">
            {grupo.ferramentas.map((ferramenta) => (
              <li key={ferramenta.nome}>
                <span className="chat-grupo__nome">{ferramenta.titulo}</span>
                <span className={`chat-tom chat-tom--${ferramenta.tom}`}>{ferramenta.rotulo}</span>
                <span className="chat-grupo__descricao">{ferramenta.descricao}</span>
              </li>
            ))}
          </ul>
        </section>
      ))}
      {painel.especialistas.length > 0 ? (
        <section className="chat-grupo">
          <h3 className="chat-painel__subtitulo">Especialistas</h3>
          <ul className="chat-grupo__lista">
            {painel.especialistas.map((especialista) => (
              <li key={especialista.chave}>{especialista.titulo}</li>
            ))}
          </ul>
        </section>
      ) : null}
      <ModoDeConfirmacao painel={painel} />
    </div>
  );
}
