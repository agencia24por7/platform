import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { derivarConsultas, hashtagDe, SEM_CONSULTAS } from './consultas.ts';

const hoje = new Date('2026-11-29T12:00:00Z');

describe('consultas', () => {
  it('parte do setor, não da marca, e usa o ano corrente', () => {
    const consultas = derivarConsultas({ setor: 'pet shop', praca: 'Campinas' }, 'audiencia', hoje);
    assert.ok(consultas.noticias.every((consulta) => consulta.includes('pet shop')));
    assert.ok(consultas.busca[0]?.includes('2026'));
  });

  it('sem setor usa o primeiro produto, e sem produto as primeiras palavras da descrição', () => {
    assert.ok(derivarConsultas({ produtos: ['banho e tosa'] }, 'setor', hoje).noticias[0]?.includes('banho e tosa'));
    const porDescricao = derivarConsultas({ descricao_do_negocio: 'Clínica veterinária popular com atendimento de urgência vinte e quatro horas' }, 'setor', hoje);
    assert.ok(porDescricao.noticias[0]?.startsWith('Clínica veterinária popular'));
  });

  it('não consulta nada quando não há descrição do negócio', () => {
    assert.deepEqual(derivarConsultas({}, 'setor', hoje), SEM_CONSULTAS);
  });

  it('concorrência: nomeada só se houver concorrente; senão empresas parecidas pela descrição', () => {
    const nomeada = derivarConsultas({ setor: 'pet shop', concorrentes: ['Petz', 'Cobasi'] }, 'concorrencia', hoje);
    assert.deepEqual(nomeada.noticias, ['Petz', 'Cobasi']);
    const generica = derivarConsultas({ setor: 'pet shop', praca: 'Campinas' }, 'concorrencia', hoje);
    assert.ok(generica.noticias[0]?.includes('pet shop') && generica.noticias[0].includes('Campinas'));
    assert.ok(!generica.noticias.includes('Petz'));
  });

  it('hashtags só em audiência e canais, só do setor (nunca de produto, que pode levar marca), sem acento nem espaço', () => {
    const dados = { setor: 'Pet Shop', produtos: ['Banho e Tosa', 'Ração premium'] };
    assert.deepEqual(derivarConsultas(dados, 'audiencia', hoje).hashtags, ['petshop']);
    assert.deepEqual(derivarConsultas({ produtos: ['Banho e Tosa'] }, 'audiencia', hoje).hashtags, []);
    assert.deepEqual(derivarConsultas(dados, 'regulacao', hoje).hashtags, []);
    assert.equal(hashtagDe('Café & Açaí'), 'cafeacai');
    assert.equal(hashtagDe('ab'), null);
  });

  it('limita notícias e busca por lente', () => {
    const consultas = derivarConsultas({ setor: 'pet shop' }, 'setor', hoje);
    assert.ok(consultas.noticias.length <= 2);
    assert.ok(consultas.busca.length <= 1);
  });
});
