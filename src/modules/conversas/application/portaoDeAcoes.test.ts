import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import '../../../shared/testing/registrarAlias.mjs';
import type { AuditEvent } from '../../audit/domain/auditEvent.ts';
import type { EscopoDoAgente, PreviaDaAcao } from '../../ia/domain/ferramenta.ts';
import type { Acao, EstadoDaAcao } from '../domain/conversa.ts';
import type { AvaliacaoDeGasto, NovaAcao } from './portas.ts';

const { criarRegistroInterno, definirFerramenta } = await import('../../ia/domain/ferramenta.ts');
const { ok } = await import('../../../shared/result/result.ts');
const { createPortaoDeAcoes } = await import('./portaoDeAcoes.ts');

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENTE = '22222222-2222-4222-8222-222222222222';
const OUTRO_CLIENTE = '33333333-3333-4333-8333-333333333333';
const CONVERSA = '44444444-4444-4444-8444-444444444444';
const USUARIO = '55555555-5555-4555-8555-555555555555';

const escopo = (extra: Partial<EscopoDoAgente> = {}): EscopoDoAgente => ({
  credencialId: CONVERSA,
  organizationId: ORG,
  clienteIds: null,
  ferramentas: ['conta_mudar_orcamento'],
  requestId: 'req-1',
  sourceIp: null,
  visao: 'equipe',
  ator: { userId: USUARIO, conversaId: CONVERSA },
  ...extra,
});

function montar(opcoes: { avaliacao?: AvaliacaoDeGasto; previa?: Partial<PreviaDaAcao>; agora?: Date; quebraAoAplicar?: boolean } = {}) {
  const acoes = new Map<string, Acao>();
  const aplicadas: unknown[] = [];
  const eventos: AuditEvent[] = [];
  const avaliadas: number[] = [];
  let sequencia = 0;

  const previa: PreviaDaAcao = {
    clienteId: CLIENTE,
    titulo: 'Mudar orçamento diário',
    alvo: 'campanha "A"',
    mudancas: [{ campo: 'orçamento diário', antes: 'BRL 100.00', depois: 'BRL 110.00' }],
    impactoFinanceiro: { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 110 },
    avisos: [],
    validadaNaPlataforma: true,
    podeAumentarGasto: true,
    ...opcoes.previa,
  };

  const ferramenta = definirFerramenta({
    nome: 'conta_mudar_orcamento',
    titulo: 'Mudar orçamento',
    grupo: 'midia',
    descricao: 'Muda o orçamento.',
    classe: 'irreversivel_ou_gasto_novo',
    entrada: z.object({ valor: z.number() }).strict(),
    async previa() {
      return ok(previa);
    },
    async executar(entrada) {
      if (opcoes.quebraAoAplicar) throw new Error('rede caiu');
      aplicadas.push(entrada);
      return ok({ aplicado: true });
    },
  });

  const repositorio = {
    async proporAcao(nova: NovaAcao): Promise<Acao> {
      sequencia += 1;
      const acao: Acao = {
        id: `66666666-6666-4666-8666-66666666666${sequencia}`,
        conversaId: nova.conversaId,
        organizationId: nova.organizationId,
        clienteId: nova.clienteId,
        ferramenta: nova.ferramenta,
        classe: nova.classe,
        entrada: nova.entrada,
        previa: nova.previa,
        estado: 'pendente',
        automatica: nova.automatica,
        desfecho: null,
        criadaEm: new Date('2026-12-03T12:00:00Z'),
        venceEm: new Date('2026-12-03T12:30:00Z'),
      };
      acoes.set(acao.id, acao);
      return acao;
    },
    async acao(_organizationId: string, id: string) {
      return acoes.get(id) ?? null;
    },
    async mudarEstadoDaAcao(_organizationId: string, id: string, de: EstadoDaAcao, para: EstadoDaAcao, desfecho: string | null) {
      const atual = acoes.get(id);
      if (!atual || atual.estado !== de) return null;
      const nova = { ...atual, estado: para, desfecho };
      acoes.set(id, nova);
      return nova;
    },
  };

  const portao = createPortaoDeAcoes({
    repositorio,
    registro: criarRegistroInterno([ferramenta]),
    avaliarAutonomia: async ({ gastoPorDia }) => {
      avaliadas.push(gastoPorDia);
      return opcoes.avaliacao ?? { veredito: 'dentro_do_limite', motivo: 'dentro dos limites vigentes' };
    },
    audit: { record: async (evento: AuditEvent) => void eventos.push(evento), list: async () => [], search: async () => [] },
    relogio: () => opcoes.agora ?? new Date('2026-12-03T12:05:00Z'),
  });

  return { portao, ferramenta, acoes, aplicadas, eventos, avaliadas };
}

describe('portão de ações', () => {
  it('sem modo automático a ação fica pendente e nada é aplicado', async () => {
    const { portao, ferramenta, aplicadas } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), false);
    assert.ok(submetida.ok);
    assert.equal(submetida.value.estado, 'aguardando_confirmacao');
    assert.equal(submetida.value.acao.estado, 'pendente');
    assert.equal(submetida.value.acao.automatica, false);
    assert.deepEqual(aplicadas, []);
  });

  it('aumento de gasto pede confirmação mesmo no modo automático e dentro do limite', async () => {
    const { portao, ferramenta, aplicadas, avaliadas } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true);
    assert.ok(submetida.ok);
    assert.equal(submetida.value.estado, 'aguardando_confirmacao');
    assert.match(submetida.value.estado === 'aguardando_confirmacao' ? submetida.value.motivoDaConfirmacao : '', /sempre pede confirmação/);
    assert.deepEqual(aplicadas, []);
    assert.deepEqual(avaliadas, [110]);
  });

  it('retomar item sem orçamento conhecido pede confirmação no modo automático', async () => {
    const { portao, ferramenta, aplicadas } = montar({ previa: { impactoFinanceiro: null, podeAumentarGasto: true } });
    const submetida = await portao.submeter(ferramenta, { valor: 0 }, escopo(), true);
    assert.ok(submetida.ok && submetida.value.estado === 'aguardando_confirmacao');
    assert.deepEqual(aplicadas, []);
  });

  it('pausa sem impacto conhecido roda sozinha no modo automático', async () => {
    const { portao, ferramenta, aplicadas } = montar({ previa: { impactoFinanceiro: null, podeAumentarGasto: false } });
    const submetida = await portao.submeter(ferramenta, { valor: 0 }, escopo(), true);
    assert.ok(submetida.ok && submetida.value.estado === 'aplicada');
    assert.equal(aplicadas.length, 1);
  });

  it('no modo automático, cliente sem limite de gasto continua pedindo confirmação', async () => {
    const { portao, ferramenta, aplicadas } = montar({ avaliacao: { veredito: 'sem_limite', motivo: 'não existe limite vigente para a medida' } });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true);
    assert.ok(submetida.ok);
    assert.equal(submetida.value.estado, 'aguardando_confirmacao');
    assert.deepEqual(aplicadas, []);
  });

  it('limite do cliente bloqueia a proposta, com ou sem modo automático', async () => {
    const { portao, ferramenta, acoes } = montar({ avaliacao: { veredito: 'bloqueada', motivo: 'viola o limite vigente (mes, total)' } });
    for (const automatico of [true, false]) {
      const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), automatico);
      assert.equal(submetida.ok, false);
      assert.equal(!submetida.ok && submetida.error.code, 'forbidden');
    }
    assert.equal(acoes.size, 0);
  });

  it('redução de gasto não consulta limite, roda no modo automático e fica auditada com a pessoa como ator', async () => {
    const { portao, ferramenta, avaliadas, aplicadas, eventos } = montar({ previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 50 }, podeAumentarGasto: false } });
    const submetida = await portao.submeter(ferramenta, { valor: 50 }, escopo(), true);
    assert.ok(submetida.ok && submetida.value.estado === 'aplicada');
    assert.equal(submetida.value.acao.estado, 'executada');
    assert.equal(submetida.value.acao.automatica, true);
    assert.deepEqual(aplicadas, [{ valor: 50 }]);
    assert.deepEqual(avaliadas, []);
    assert.deepEqual(eventos.map((evento) => evento.action), ['agente.acao.proposta', 'agente.acao.executada']);
    assert.ok(eventos.every((evento) => evento.actorType === 'user' && evento.actorId === USUARIO));
  });

  it('grava a entrada resolvida pela prévia, não o percentual pedido', async () => {
    const { portao, ferramenta } = montar({ previa: { entradaParaAplicar: { valor: 110 } } });
    const submetida = await portao.submeter(ferramenta, { valor: 999 }, escopo(), false);
    assert.ok(submetida.ok);
    assert.deepEqual(submetida.value.acao.entrada, { valor: 110 });
  });

  it('cliente da prévia fora do recorte de quem pede responde não encontrado', async () => {
    const { portao, ferramenta, acoes } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo({ clienteIds: [OUTRO_CLIENTE] }), true);
    assert.equal(!submetida.ok && submetida.error.code, 'not_found');
    assert.equal(acoes.size, 0);
  });

  it('sem pessoa identificada nenhuma ação nasce', async () => {
    const { portao, ferramenta } = montar();
    const { ator: _semAtor, ...semAtor } = escopo();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, semAtor, true);
    assert.equal(!submetida.ok && submetida.error.code, 'forbidden');
  });

  it('confirmar aplica uma vez só, e a segunda confirmação é conflito', async () => {
    const { portao, ferramenta, aplicadas } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), false);
    assert.ok(submetida.ok);
    const id = submetida.value.acao.id;
    const [primeira, segunda] = await Promise.all([portao.confirmar(id, escopo()), portao.confirmar(id, escopo())]);
    assert.equal([primeira, segunda].filter((resultado) => resultado.ok).length, 1);
    assert.equal(aplicadas.length, 1);
    const terceira = await portao.confirmar(id, escopo());
    assert.equal(!terceira.ok && terceira.error.code, 'conflict');
  });

  it('confirmar de outra conversa ou de outro recorte não encontra a ação', async () => {
    const { portao, ferramenta, aplicadas } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), false);
    assert.ok(submetida.ok);
    const id = submetida.value.acao.id;
    const deOutraConversa = await portao.confirmar(id, escopo({ ator: { userId: USUARIO, conversaId: '77777777-7777-4777-8777-777777777777' } }));
    const deOutroRecorte = await portao.confirmar(id, escopo({ clienteIds: [OUTRO_CLIENTE] }));
    assert.equal(!deOutraConversa.ok && deOutraConversa.error.code, 'not_found');
    assert.equal(!deOutroRecorte.ok && deOutroRecorte.error.code, 'not_found');
    assert.deepEqual(aplicadas, []);
  });

  it('prévia vencida não é aplicada e vira expirada', async () => {
    const { portao, ferramenta, acoes, aplicadas } = montar({ agora: new Date('2026-12-03T13:00:00Z') });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), false);
    assert.ok(submetida.ok);
    const confirmada = await portao.confirmar(submetida.value.acao.id, escopo());
    assert.equal(!confirmada.ok && confirmada.error.code, 'conflict');
    assert.equal(acoes.get(submetida.value.acao.id)?.estado, 'expirada');
    assert.deepEqual(aplicadas, []);
  });

  it('exceção ao aplicar deixa a ação em executando, com desfecho desconhecido', async () => {
    const { portao, ferramenta, acoes } = montar({ quebraAoAplicar: true });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), false);
    assert.ok(submetida.ok);
    const confirmada = await portao.confirmar(submetida.value.acao.id, escopo());
    assert.equal(!confirmada.ok && confirmada.error.code, 'unavailable');
    assert.equal(acoes.get(submetida.value.acao.id)?.estado, 'executando');
  });

  it('recusar encerra a ação sem aplicar', async () => {
    const { portao, ferramenta, aplicadas } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), false);
    assert.ok(submetida.ok);
    const recusada = await portao.recusar(submetida.value.acao.id, escopo());
    assert.ok(recusada.ok && recusada.value.estado === 'recusada');
    const depois = await portao.confirmar(submetida.value.acao.id, escopo());
    assert.equal(!depois.ok && depois.error.code, 'conflict');
    assert.deepEqual(aplicadas, []);
  });
});
