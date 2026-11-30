import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { DOMINIOS_BLOQUEADOS, dominioBloqueado, urlDeDominioBloqueado } from './dominiosBloqueados.ts';
import { classeDaFonte } from './confiancaDaFonte.ts';

describe('dominiosBloqueados', () => {
  it('bloqueia o domínio, o www e os subdomínios', () => {
    assert.equal(dominioBloqueado('facebook.com'), true);
    assert.equal(dominioBloqueado('www.facebook.com'), true);
    assert.equal(dominioBloqueado('m.facebook.com.'), true);
    assert.equal(dominioBloqueado('LinkedIn.com'), true);
  });

  it('não bloqueia domínio parecido nem vazio', () => {
    assert.equal(dominioBloqueado('notfacebook.com'), false);
    assert.equal(dominioBloqueado('facebook.com.br.exemplo.com'), false);
    assert.equal(dominioBloqueado('ibge.gov.br'), false);
    assert.equal(dominioBloqueado(''), false);
  });

  it('classifica por URL e trata URL inválida como não bloqueada', () => {
    assert.equal(urlDeDominioBloqueado('https://www.instagram.com/p/abc'), true);
    assert.equal(urlDeDominioBloqueado('https://sebrae.com.br/x'), false);
    assert.equal(urlDeDominioBloqueado('nao e url'), false);
  });

  it('cabe no limite de 100 domínios do executor e não repete', () => {
    assert.ok(DOMINIOS_BLOQUEADOS.length <= 100);
    assert.equal(new Set(DOMINIOS_BLOQUEADOS).size, DOMINIOS_BLOQUEADOS.length);
  });

  it('bloqueia reputação, jurídico, avaliações, mapas e redes sociais', () => {
    for (const host of [
      'jusbrasil.com.br', 'www.jusbrasil.com.br', 'escavador.com', 'reclameaqui.com.br', 'glassdoor.com', 'glassdoor.com.br',
      'trustpilot.com', 'tripadvisor.com', 'tripadvisor.com.br', 'maps.google.com', 'linkedin.com', 'facebook.com', 'instagram.com',
      'tiktok.com', 'x.com', 'twitter.com',
    ]) {
      assert.equal(dominioBloqueado(host), true, host);
    }
  });

  it('google.com/maps é bloqueado por caminho; o resto do google.com não', () => {
    assert.equal(urlDeDominioBloqueado('https://www.google.com/maps/place/x'), true);
    assert.equal(urlDeDominioBloqueado('https://google.com/maps'), true);
    assert.equal(urlDeDominioBloqueado('https://google.com/mapsfoo'), false);
    assert.equal(urlDeDominioBloqueado('https://www.google.com/search?q=x'), false);
  });

  it('todo domínio bloqueado é classificado como fonte aberta (listas coerentes)', () => {
    for (const dominio of DOMINIOS_BLOQUEADOS) assert.equal(classeDaFonte(dominio), 'aberta', dominio);
  });
});
