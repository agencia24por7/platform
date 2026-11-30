import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { planoCompleto } from './fixturesDeTeste.ts';
import { reconciliarOrcamentoDaMidia } from './orcamentoDaMidia.ts';
import type { Plano } from './plano.ts';

const campo = (nome: string, valor: string | number) => ({ campo: nome, valor, justificativa: 'j', evidencias: [] });

function comOrcamentos(google: [string, string | number][], meta: [string, string | number][]) {
  const plano = planoCompleto();
  plano.plano_de_midia.plataformas.find((p) => p.plataforma === 'google')!.secoes = [{ secao: 'budget', campos: google.map(([n, v]) => campo(n, v)) }];
  plano.plano_de_midia.plataformas.find((p) => p.plataforma === 'meta')!.secoes = [{ secao: 'campaign', campos: meta.map(([n, v]) => campo(n, v)) }];
  return plano;
}

const valorDe = (plano: Plano, plataforma: string, nome: string) =>
  plano.plano_de_midia.plataformas.find((p) => p.plataforma === plataforma)!.secoes.flatMap((s) => s.campos).find((c) => c.campo === nome)?.valor;

describe('orçamento da mídia recalculado pela verba da campanha', () => {
  it('Google diário: micros = verba da campanha por dia do período, múltiplo de 10000', () => {
    const plano = comOrcamentos([['budget_amount_micros', 55_560_000], ['budget_period', 'DAILY']], []);
    const { plano: reconciliado, camposRecalculados } = reconciliarOrcamentoDaMidia(plano);
    assert.equal(camposRecalculados, 1);
    const micros = valorDe(reconciliado, 'google', 'budget_amount_micros') as number;
    assert.equal(micros % 10_000, 0);
    assert.equal(micros, 6_667 * 10_000);
  });

  it('Google no período inteiro usa a verba toda; Meta diário e vitalício seguem a verba da campanha Meta', () => {
    const periodoInteiro = comOrcamentos([['budget_amount_micros', 1_000_000], ['budget_period', 'CUSTOM_PERIOD']], []);
    assert.equal(valorDe(reconciliarOrcamentoDaMidia(periodoInteiro).plano, 'google', 'budget_amount_micros'), 600_000 * 10_000);
    const meta = comOrcamentos([], [['adset_daily_budget', 1000], ['campaign_lifetime_budget', 1]]);
    const { plano: reconciliado } = reconciliarOrcamentoDaMidia(meta);
    assert.equal(valorDe(reconciliado, 'meta', 'adset_daily_budget'), 4_444);
    assert.equal(valorDe(reconciliado, 'meta', 'campaign_lifetime_budget'), 400_000);
  });

  it('dentro de 1% da verba, ou sem uma única campanha da plataforma, não muda nada', () => {
    const certo = comOrcamentos([['budget_amount_micros', 66_670_000], ['budget_period', 'DAILY']], []);
    assert.equal(reconciliarOrcamentoDaMidia(certo).camposRecalculados, 0);
    const duas = comOrcamentos([['budget_amount_micros', 1_000_000]], []);
    duas.campanhas.campanhas.push({ ...duas.campanhas.campanhas.find((c) => c.plataforma === 'google')!, id: 'cp_busca_2' });
    assert.equal(reconciliarOrcamentoDaMidia(duas).camposRecalculados, 0);
  });

  it('valor que não é inteiro ou campo ausente passam intactos', () => {
    const texto = comOrcamentos([['budget_amount_micros', 'a_confirmar']], [['adset_name', 'x']]);
    assert.equal(reconciliarOrcamentoDaMidia(texto).camposRecalculados, 0);
  });
});
