import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { AuditEvent } from '../../audit/domain/auditEvent.ts';
import type { EscopoDoAgente } from '../../ia/domain/ferramenta.ts';
import type { Acao } from '../domain/conversa.ts';

const { createConversaService } = await import('./conversaService.ts');
const { VERSAO_DO_AVISO_DE_ESCRITA } = await import('../domain/avisoDeEscrita.ts');

const ORG = '11111111-1111-4111-8111-111111111111';
const USUARIO = '55555555-5555-4555-8555-555555555555';
const OUTRA_PESSOA = '66666666-6666-4666-8666-666666666666';
const CONVERSA = '44444444-4444-4444-8444-444444444444';
const ACAO = '77777777-7777-4777-8777-777777777777';

function montar() {
  const aceites = new Set<string>();
  const eventos: AuditEvent[] = [];
  const confirmadas: string[] = [];
  const acao = { id: ACAO, conversaId: CONVERSA, organizationId: ORG, previa: { titulo: 'Pausar campanha' } } as unknown as Acao;

  const service = createConversaService({
    repositorio: {
      async acao() {
        return acao;
      },
      async gravarMensagem(nova: { texto: string }) {
        return { id: '1', papel: 'registro', texto: nova.texto, ferramentas: [], criadaEm: new Date() };
      },
    } as never,
    configuracao: {
      async avisoAceito(organizationId: string, userId: string, versao: number) {
        return aceites.has(`${organizationId}|${userId}|${versao}`);
      },
      async aceitarAviso(organizationId: string, userId: string, versao: number) {
        aceites.add(`${organizationId}|${userId}|${versao}`);
      },
    } as never,
    portao: {
      async confirmar(id: string) {
        confirmadas.push(id);
        return { ok: true, value: acao };
      },
      async recusar() {
        return { ok: true, value: acao };
      },
    } as never,
    audit: { record: async (evento: AuditEvent) => void eventos.push(evento), list: async () => [], search: async () => [] },
  });

  const escopo = (userId: string): EscopoDoAgente => ({
    credencialId: CONVERSA,
    organizationId: ORG,
    clienteIds: null,
    ferramentas: [],
    requestId: 'req-1',
    sourceIp: null,
    ator: { userId, conversaId: CONVERSA },
  });
  const ator = { userId: USUARIO, requestId: 'req-1', sourceIp: null };
  return { service, escopo, eventos, confirmadas, ator };
}

describe('aviso de escrita no serviço da conversa', () => {
  it('confirmar ação sem aceite do aviso é recusado e nada chega ao portão', async () => {
    const { service, escopo, confirmadas } = montar();
    const resultado = await service.decidirAcao(CONVERSA, ACAO, 'confirmar', escopo(USUARIO));
    assert.ok(!resultado.ok);
    assert.equal(resultado.error.code, 'forbidden');
    assert.match(resultado.error.message, /Aceite o aviso/);
    assert.deepEqual(confirmadas, []);
  });

  it('depois do aceite a mesma pessoa confirma, e o aceite de uma pessoa não vale para outra', async () => {
    const { service, escopo, confirmadas, ator } = montar();
    const aceite = await service.aceitarAvisoDeEscrita({ organizationId: ORG, userId: USUARIO, papel: 'operator' }, ator);
    assert.ok(aceite.ok);
    assert.equal((await service.decidirAcao(CONVERSA, ACAO, 'confirmar', escopo(USUARIO))).ok, true);
    assert.deepEqual(confirmadas, [ACAO]);
    const outra = await service.decidirAcao(CONVERSA, ACAO, 'confirmar', escopo(OUTRA_PESSOA));
    assert.ok(!outra.ok && outra.error.code === 'forbidden');
    assert.deepEqual(confirmadas, [ACAO]);
  });

  it('recusar não exige o aceite', async () => {
    const { service, escopo } = montar();
    assert.equal((await service.decidirAcao(CONVERSA, ACAO, 'recusar', escopo(USUARIO))).ok, true);
  });

  it('o aceite fica na auditoria com a versão e só quem opera contas aceita', async () => {
    const { service, eventos, ator } = montar();
    const leitor = await service.aceitarAvisoDeEscrita({ organizationId: ORG, userId: USUARIO, papel: 'viewer' }, ator);
    assert.ok(!leitor.ok && leitor.error.code === 'forbidden');
    assert.equal(await service.avisoDeEscritaAceito({ organizationId: ORG, userId: USUARIO }), false);
    assert.equal(eventos.length, 0);

    assert.ok((await service.aceitarAvisoDeEscrita({ organizationId: ORG, userId: USUARIO, papel: 'admin' }, ator)).ok);
    assert.equal(await service.avisoDeEscritaAceito({ organizationId: ORG, userId: USUARIO }), true);
    assert.equal(eventos.length, 1);
    assert.equal(eventos[0]!.action, 'agente.aviso_de_escrita.aceito');
    assert.equal(eventos[0]!.actorId, USUARIO);
    assert.deepEqual(eventos[0]!.metadata, { versao: VERSAO_DO_AVISO_DE_ESCRITA });
  });
});
