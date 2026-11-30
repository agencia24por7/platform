import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { classeDaFonte, dominioDaUrl, dominioRegistravel, notaDaFonte, type ClasseDaFonte, type NotaDaFonte } from './confiancaDaFonte.ts';

describe('domínio e classe da fonte', () => {
  it('extrai o host em minúsculo e sem www', () => {
    assert.equal(dominioDaUrl('https://WWW.Exemplo.com.br/a?b=1'), 'exemplo.com.br');
    assert.equal(dominioDaUrl('não é url'), null);
  });

  it('classifica oficial, institucional, imprensa e aberta', () => {
    assert.equal(classeDaFonte('www.ibge.gov.br'), 'oficial');
    assert.equal(classeDaFonte('servicos.receita.fazenda.gov.br'), 'oficial');
    assert.equal(classeDaFonte('tjsp.jus.br'), 'oficial');
    assert.equal(classeDaFonte('usp.edu.br'), 'oficial');
    assert.equal(classeDaFonte('mit.edu'), 'oficial');
    assert.equal(classeDaFonte('data.worldbank.org'), 'oficial');
    assert.equal(classeDaFonte('sebrae.com.br'), 'institucional');
    assert.equal(classeDaFonte('portal.fgv.br'), 'institucional');
    assert.equal(classeDaFonte('g1.globo.com'), 'imprensa');
    assert.equal(classeDaFonte('www.reuters.com'), 'imprensa');
    assert.equal(classeDaFonte('blogdaempresa.com.br'), 'aberta');
  });

  it('rede social, blog, fórum e agregador são sempre abertos', () => {
    for (const dominio of ['instagram.com', 'm.youtube.com', 'meublog.medium.com', 'x.substack.com', 'old.reddit.com', 'br.quora.com', 'news.google.com', 'loja.blogspot.com']) {
      assert.equal(classeDaFonte(dominio), 'aberta', dominio);
    }
  });

  it('não confunde sufixo parecido com o domínio da lista', () => {
    assert.equal(classeDaFonte('falsogov.br'), 'aberta');
    assert.equal(classeDaFonte('gov.br.malicioso.com'), 'aberta');
    assert.equal(classeDaFonte('notsebrae.com.br'), 'aberta');
    assert.equal(classeDaFonte(''), 'aberta');
  });
});

describe('nota da fonte', () => {
  const casos: readonly [ClasseDaFonte, boolean, number, NotaDaFonte][] = [
    ['oficial', true, 1, 'A'],
    ['oficial', true, 3, 'A'],
    ['oficial', false, 9, 'C'],
    ['oficial', false, 1, 'C'],
    ['oficial', false, 2, 'C'],
    ['institucional', true, 1, 'B'],
    ['institucional', true, 2, 'B'],
    ['institucional', false, 1, 'C'],
    ['imprensa', true, 1, 'B'],
    ['imprensa', true, 2, 'B'],
    ['imprensa', false, 5, 'C'],
    ['aberta', true, 1, 'C'],
    ['aberta', true, 2, 'C'],
    ['aberta', true, 9, 'C'],
    ['aberta', false, 1, 'D'],
    ['aberta', false, 0, 'D'],
    ['aberta', false, 2, 'C'],
  ];

  for (const [classe, temData, corroboracoes, esperada] of casos) {
    it(`${classe}, ${temData ? 'com' : 'sem'} data, ${corroboracoes} domínio(s): ${esperada}`, () => {
      assert.equal(notaDaFonte({ classe, temDataDePublicacao: temData, corroboracoes }), esperada);
    });
  }
});

describe('domínio registrável', () => {
  it('usa os dois últimos rótulos e trata sufixos compostos brasileiros', () => {
    assert.equal(dominioRegistravel('a.blogspot.com'), 'blogspot.com');
    assert.equal(dominioRegistravel('www.Exemplo.com.br'), 'exemplo.com.br');
    assert.equal(dominioRegistravel('x.y.exemplo.org.br'), 'exemplo.org.br');
    assert.equal(dominioRegistravel('portal.ibge.gov.br'), 'ibge.gov.br');
    assert.equal(dominioRegistravel('meu.github.io'), 'github.io');
    assert.equal(dominioRegistravel('exemplo.com'), 'exemplo.com');
    assert.equal(dominioRegistravel('localhost'), 'localhost');
  });
});
