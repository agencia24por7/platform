import type { ReactNode } from 'react';
import { blocosDoMarkdown, type Trecho } from '@/modules/conversas/interface/markdownSeguro';

function Trechos({ trechos }: { readonly trechos: readonly Trecho[] }) {
  return (
    <>
      {trechos.map((trecho, indice) => {
        switch (trecho.tipo) {
          case 'negrito':
            return <strong key={indice}>{trecho.texto}</strong>;
          case 'italico':
            return <em key={indice}>{trecho.texto}</em>;
          case 'codigo':
            return (
              <code key={indice} className="chat-md__codigo">
                {trecho.texto}
              </code>
            );
          case 'link':
            return (
              <a key={indice} href={trecho.href} target="_blank" rel="noopener noreferrer nofollow">
                {trecho.texto}
              </a>
            );
          default:
            return <span key={indice}>{trecho.texto}</span>;
        }
      })}
    </>
  );
}

export function MarkdownSeguro({ texto }: { readonly texto: string }) {
  const blocos = blocosDoMarkdown(texto);
  return (
    <div className="chat-md">
      {blocos.map((bloco, indice): ReactNode => {
        switch (bloco.tipo) {
          case 'titulo': {
            const Titulo = `h${bloco.nivel}` as 'h3' | 'h4' | 'h5';
            return (
              <Titulo key={indice} className="chat-md__titulo">
                <Trechos trechos={bloco.trechos} />
              </Titulo>
            );
          }
          case 'lista': {
            const Lista = bloco.ordenada ? 'ol' : 'ul';
            return (
              <Lista key={indice}>
                {bloco.itens.map((item, i) => (
                  <li key={i}>
                    <Trechos trechos={item} />
                  </li>
                ))}
              </Lista>
            );
          }
          case 'citacao':
            return (
              <blockquote key={indice}>
                <Trechos trechos={bloco.trechos} />
              </blockquote>
            );
          case 'codigo':
            return (
              <pre key={indice} className="chat-md__bloco" tabIndex={0}>
                <code>{bloco.texto}</code>
              </pre>
            );
          case 'tabela':
            return (
              <div key={indice} className="chat-md__tabela" tabIndex={0} role="region" aria-label="Tabela">
                <table>
                  <thead>
                    <tr>
                      {bloco.cabecalho.map((celula, i) => (
                        <th key={i} scope="col">
                          <Trechos trechos={celula} />
                        </th>
                      ))}
                    </tr>
                  </thead>
                  <tbody>
                    {bloco.linhas.map((linha, i) => (
                      <tr key={i}>
                        {linha.map((celula, j) => (
                          <td key={j}>
                            <Trechos trechos={celula} />
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            );
          case 'divisor':
            return <hr key={indice} />;
          default:
            return (
              <p key={indice}>
                <Trechos trechos={bloco.trechos} />
              </p>
            );
        }
      })}
    </div>
  );
}
