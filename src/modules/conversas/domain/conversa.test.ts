import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { historicoParaOModelo, type Mensagem } from './conversa.ts';

const mensagem = (parcial: Partial<Mensagem> & Pick<Mensagem, 'papel' | 'texto'>): Mensagem => ({
  id: '1',
  ferramentas: [],
  criadaEm: new Date('2026-12-03T00:00:00Z'),
  ...parcial,
});

describe('historicoParaOModelo', () => {
  it('registro de turno que falhou mostra ao modelo as ações já criadas', () => {
    const historico = historicoParaOModelo([
      mensagem({ papel: 'usuario', texto: 'Crie a campanha X' }),
      mensagem({
        papel: 'registro',
        texto: 'O agente não conseguiu responder.',
        ferramentas: [{ nome: 'midia_criar_campanha_pausada', titulo: 'Criar campanha pausada', desfecho: 'aguardando_confirmacao', acaoId: 'abcdef1234567890' }],
      }),
    ]);
    const texto = historico.map((item) => item.texto).join('\n');
    assert.match(texto, /midia_criar_campanha_pausada \(aguardando_confirmacao, ação abcdef12\)/);
    assert.match(texto, /registro do sistema/);
  });

  it('registro sem ferramentas segue só com o texto rotulado', () => {
    const historico = historicoParaOModelo([mensagem({ papel: 'registro', texto: 'A pessoa recusou.' })]);
    assert.match(historico[0]?.texto ?? '', /^\[registro do sistema, não é pedido do usuário\] A pessoa recusou\.$/);
  });
});
