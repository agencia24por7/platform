import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';

const { capacidadesDaConexao } = await import('./capacidades.ts');
const { createCapacidadesService } = await import('../application/capacidadesService.ts');
const { ferramentasDeCapacidades } = await import('../interface/ferramentas.ts');

const base = { grantType: 'oauth_user', status: 'active', versaoDoToken: 1 } as const;

describe('capacidades da conexão', () => {
  it('Meta só com ads_read lê e diz o que falta para escrever', () => {
    const c = capacidadesDaConexao({ ...base, platform: 'meta', scopes: ['ads_read'] });
    assert.equal(c.le, true);
    assert.equal(c.escreve, false);
    assert.ok(!c.ferramentas.includes('midia_mudar_orcamento_diario'));
    assert.match(c.falta[0]!, /ads_management/);
  });

  it('Meta com ads_management escreve e lista as ferramentas de escrita', () => {
    const c = capacidadesDaConexao({ ...base, platform: 'meta', scopes: ['ads_read', 'ads_management'] });
    assert.equal(c.escreve, true);
    assert.ok(c.ferramentas.includes('midia_mudar_orcamento_diario'));
    assert.deepEqual(c.falta, []);
  });

  it('conexão a reautorizar ou revogada não lê nem escreve', () => {
    assert.equal(capacidadesDaConexao({ ...base, platform: 'meta', scopes: ['ads_management'], status: 'reauth_pending' }).situacao, 'reautorizar');
    const revogada = capacidadesDaConexao({ ...base, platform: 'google', scopes: [], status: 'revoked' });
    assert.equal(revogada.situacao, 'revogada');
    assert.equal(revogada.le || revogada.escreve, false);
  });

  it('GA4 lê só pelo warehouse e diz que falta ferramenta ao vivo', () => {
    const c = capacidadesDaConexao({ ...base, platform: 'ga4', scopes: [] });
    assert.deepEqual(c.ferramentas, ['dados_catalogo', 'dados_consultar']);
    assert.equal(c.escreve, false);
  });

  it('RD Station lê e escreve pelas ferramentas crm_', () => {
    const c = capacidadesDaConexao({ ...base, grantType: 'api_key', platform: 'rdstation', scopes: [] });
    assert.equal(c.escreve, true);
    assert.ok(c.ferramentas.includes('crm_marcar_resultado'));
    assert.equal(capacidadesDaConexao({ ...base, platform: 'rdstation', scopes: [] }).escreve, false);
  });
});

describe('plataformas_capacidades', () => {
  const conexao = { ...base, id: 'n1', platform: 'meta', scopes: ['ads_read'], label: 'Conta · abcd…wxyz' };
  const servico = createCapacidadesService({
    conexoes: { list: async () => [conexao as never] },
    contas: { listByClient: async (_org: string, clienteId: string) => (clienteId === 'k1' ? [{ connectionId: 'n1' }, { connectionId: 'outra' }] : []) as never },
    contasDeAnuncio: { listByOrganization: async () => [{ clientId: 'k1', connectionId: 'n1', status: 'linked' }, { clientId: 'k2', connectionId: 'n1', status: 'linked' }, { clientId: 'k1', connectionId: 'n1', status: 'unlinked' }] as never },
  });
  const [ferramenta] = ferramentasDeCapacidades(servico);
  const escopo = (clienteIds: string[] | null) => ({ credencialId: 'c', organizationId: 'o1', clienteIds, ferramentas: [], requestId: 'r', sourceIp: null });

  it('agrupa contas por conexão e ignora conta sem conexão da organização', async () => {
    const r = await servico.doCliente('o1', 'k1');
    assert.equal(r.plataformas.length, 1);
    assert.equal(r.plataformas[0]!.contas, 2);
    assert.ok(!JSON.stringify(r).includes('abcd'));
  });

  it('cliente fora do recorte da pessoa é recusado', async () => {
    const entrada = ferramenta!.entrada.parse({ clienteId: '00000000-0000-4000-8000-000000000001' });
    const r = await ferramenta!.executar(entrada as never, escopo(['00000000-0000-4000-8000-000000000002']) as never);
    assert.equal(r.ok, false);
  });
});
