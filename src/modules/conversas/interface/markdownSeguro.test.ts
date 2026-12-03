import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { blocosDoMarkdown, hrefSeguro, trechosDe } from './markdownSeguro.ts';

describe('markdownSeguro', () => {
  it('aceita só http, https e mailto nos links', () => {
    assert.equal(hrefSeguro('javascript:alert(1)'), null);
    assert.equal(hrefSeguro('data:text/html,x'), null);
    assert.ok(hrefSeguro('https://orla.app/a'));
    assert.ok(hrefSeguro('mailto:a@b.com'));
  });

  it('link perigoso vira texto puro', () => {
    const trechos = trechosDe('[clique](javascript:alert)');
    assert.deepEqual(trechos, [{ tipo: 'texto', texto: '[clique](javascript:alert)' }]);
  });

  it('html do modelo permanece texto', () => {
    const [bloco] = blocosDoMarkdown('<script>alert(1)</script> **ok**');
    assert.equal(bloco?.tipo, 'paragrafo');
    if (bloco?.tipo !== 'paragrafo') return;
    assert.equal(bloco.trechos[0]?.texto, '<script>alert(1)</script> ');
    assert.equal(bloco.trechos[1]?.tipo, 'negrito');
  });

  it('reconhece título, listas, citação, código e divisor', () => {
    const blocos = blocosDoMarkdown('# A\n\n- um\n- dois\n\n1. x\n2. y\n\n> nota\n\n```\ncodigo **cru**\n```\n\n---');
    assert.deepEqual(
      blocos.map((bloco) => bloco.tipo),
      ['titulo', 'lista', 'lista', 'citacao', 'codigo', 'divisor'],
    );
    const codigo = blocos[4];
    assert.equal(codigo?.tipo === 'codigo' ? codigo.texto : '', 'codigo **cru**');
  });

  it('reconhece tabela', () => {
    const [tabela] = blocosDoMarkdown('| Campanha | Gasto |\n| --- | ---: |\n| A | 10 |\n| B | 20 |');
    assert.equal(tabela?.tipo, 'tabela');
    if (tabela?.tipo !== 'tabela') return;
    assert.equal(tabela.cabecalho.length, 2);
    assert.equal(tabela.linhas.length, 2);
  });

  it('une linhas de um parágrafo e separa por linha em branco', () => {
    const blocos = blocosDoMarkdown('a\nb\n\nc');
    assert.equal(blocos.length, 2);
  });

  it('remove caracteres de controle', () => {
    const [bloco] = blocosDoMarkdown('a\u0000b‮C');
    assert.equal(bloco?.tipo === 'paragrafo' ? bloco.trechos[0]?.texto : '', 'abC');
  });
});
