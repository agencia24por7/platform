import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { itensDeProntidao, mensagemDeProntidao } from './prontidaoDoCliente.ts';

describe('prontidão do cliente para iniciar o plano', () => {
  it('sem nenhum limite pede gasto e um limite de custo ou retorno, cada um com premissa sugerida', () => {
    const itens = itensDeProntidao([]);
    assert.deepEqual(itens.map((i) => i.chave), ['limite_de_gasto', 'limite_de_eficiencia']);
    assert.ok(itens.every((i) => i.sugestao.length > 0 && i.comoPreencher.length > 0));
    assert.match(mensagemDeProntidao(itens), /limite de gasto e limite de custo ou retorno/);
  });

  it('só o limite de gasto pede o de eficiência; um limite de eficiência qualquer basta', () => {
    assert.deepEqual(itensDeProntidao(['gasto']).map((i) => i.chave), ['limite_de_eficiencia']);
    assert.deepEqual(itensDeProntidao(['custo_por_lead']).map((i) => i.chave), ['limite_de_gasto']);
    assert.deepEqual(itensDeProntidao(['retorno']).map((i) => i.chave), ['limite_de_gasto']);
  });

  it('com gasto e um limite de eficiência não falta nada', () => {
    assert.deepEqual(itensDeProntidao(['gasto', 'custo_por_aquisicao']), []);
  });
});
