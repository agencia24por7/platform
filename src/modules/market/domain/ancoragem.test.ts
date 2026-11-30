import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { ancorarAchados, limparUrlDaFonte, normalizarUrlDaFonte } from './ancoragem.ts';

const achado = (fonte_url: string) => ({ fonte_url, titulo: fonte_url });

describe('ancoragem', () => {
  it('normaliza host, fragmento, barra final e utm_*', () => {
    assert.equal(normalizarUrlDaFonte('HTTPS://Exemplo.COM.br/Pagina/?utm_source=x&id=7&UTM_medium=y#topo'), 'https://exemplo.com.br/Pagina?id=7');
    assert.equal(normalizarUrlDaFonte('https://exemplo.com.br/'), 'https://exemplo.com.br');
    assert.equal(normalizarUrlDaFonte('lixo'), null);
  });

  it('aceita achado cuja URL difere só por utm, barra final, fragmento e caixa do host', () => {
    const r = ancorarAchados({
      achados: [achado('https://exemplo.com.br/a'), achado('https://exemplo.com.br/b/'), achado('https://EXEMPLO.com.br/c#x')],
      fontesConsultadas: ['https://exemplo.com.br/a?utm_campaign=z', 'https://exemplo.com.br/b', 'https://exemplo.com.br/c/'],
    });
    assert.equal(r.aceitos.length, 3);
    assert.equal(r.descartadosSemFonte.length, 0);
  });

  it('descarta URL não consultada, inclusive com parâmetro real diferente', () => {
    const r = ancorarAchados({
      achados: [achado('https://exemplo.com.br/a?id=1'), achado('https://outro.com.br/x'), achado('invalida')],
      fontesConsultadas: ['https://exemplo.com.br/a?id=2'],
    });
    assert.equal(r.aceitos.length, 0);
    assert.equal(r.descartadosSemFonte.length, 3);
  });

  it('lista de fontes vazia descarta tudo e fonte inválida na lista é ignorada', () => {
    assert.equal(ancorarAchados({ achados: [achado('https://a.com.br/x')], fontesConsultadas: [] }).aceitos.length, 0);
    assert.equal(ancorarAchados({ achados: [achado('https://a.com.br/x')], fontesConsultadas: ['lixo', 'https://a.com.br/x'] }).aceitos.length, 1);
  });

  it('devolve nos aceitos a URL consultada, não a escrita pelo modelo com utm arbitrário', () => {
    const r = ancorarAchados({
      achados: [achado('https://exemplo.com.br/a?utm_term=texto-injetado-pelo-modelo&id=1')],
      fontesConsultadas: ['https://exemplo.com.br/a?id=1'],
    });
    assert.equal(r.aceitos.length, 1);
    assert.equal(r.aceitos[0]?.fonte_url, 'https://exemplo.com.br/a?id=1');
    assert.equal(r.aceitos[0]?.titulo, 'https://exemplo.com.br/a?utm_term=texto-injetado-pelo-modelo&id=1');
  });

  it('normaliza www, http para https, ordem dos parâmetros e rastreadores comuns', () => {
    const alvo = 'https://exemplo.com.br/p?a=1&b=2';
    assert.equal(normalizarUrlDaFonte('http://www.Exemplo.com.br/p/?b=2&a=1'), alvo);
    assert.equal(normalizarUrlDaFonte('https://exemplo.com.br/p?b=2&fbclid=x&a=1&gclid=y&mc_cid=1&mc_eid=2&igshid=3&ref=home&REF=x&utm_id=9'), alvo);
    assert.equal(normalizarUrlDaFonte('ftp://exemplo.com.br/p'), null);
  });

  it('compara a mesma página escrita com variações de www, esquema e ordem', () => {
    const r = ancorarAchados({
      achados: [achado('https://exemplo.com.br/p?b=2&a=1')],
      fontesConsultadas: ['https://www.exemplo.com.br/p?a=1&b=2&utm_source=x&ref=y'],
    });
    assert.equal(r.aceitos.length, 1);
    assert.equal(r.aceitos[0]?.fonte_url, 'https://www.exemplo.com.br/p?a=1&b=2');
  });

  it('a URL guardada sai sem rastreadores e sem fragmento', () => {
    assert.equal(limparUrlDaFonte('https://exemplo.com.br/a?utm_x=1&id=7&fbclid=z#topo'), 'https://exemplo.com.br/a?id=7');
  });

  it('URL consultada inválida ou de pessoa vira descartado inválido, não sem fonte', () => {
    const casos = ['http://exemplo.com.br/a', 'https://usuario:senha@exemplo.com.br/a', 'https://exemplo.com.br/a?contato=fulano@exemplo.com', 'https://exemplo.com.br/%40perfilpessoal', 'https://127.0.0.1/a'];
    for (const consultada of casos) {
      const r = ancorarAchados({ achados: [achado(consultada.replace('http://', 'https://'))], fontesConsultadas: [consultada] });
      assert.equal(r.aceitos.length, 0, consultada);
      assert.equal(r.descartadosInvalidos.length + r.descartadosSemFonte.length, 1, consultada);
    }
    const http = ancorarAchados({ achados: [achado('https://exemplo.com.br/a')], fontesConsultadas: ['http://exemplo.com.br/a'] });
    assert.equal(http.descartadosInvalidos.length, 1);
    assert.equal(http.descartadosSemFonte.length, 0);
    const pessoa = ancorarAchados({ achados: [achado('https://exemplo.com.br/a?contato=fulano@exemplo.com')], fontesConsultadas: ['https://exemplo.com.br/a?contato=fulano@exemplo.com'] });
    assert.equal(pessoa.descartadosInvalidos.length, 1);
  });
});
