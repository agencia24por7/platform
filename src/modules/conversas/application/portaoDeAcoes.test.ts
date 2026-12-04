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

function montar(opcoes: { avaliacao?: AvaliacaoDeGasto; avaliar?: (gastoPorDia: number) => AvaliacaoDeGasto; base?: number | null; acumulado?: number; acumuladoDaCampanha?: number; previa?: Partial<PreviaDaAcao>; agora?: Date; quebraAoAplicar?: boolean } = {}) {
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
    async proporAcao(nova: NovaAcao, verificar?: (recentes: { cliente: number; campanha: number }) => Promise<boolean>): Promise<Acao> {
      sequencia += 1;
      const automatica = nova.automatica && verificar ? await verificar({ cliente: opcoes.acumulado ?? 0, campanha: opcoes.acumuladoDaCampanha ?? 0 }) : nova.automatica;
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
        automatica,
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
      return opcoes.avaliar?.(gastoPorDia) ?? opcoes.avaliacao ?? { veredito: 'dentro_do_limite', motivo: 'dentro dos limites vigentes' };
    },
    ...(opcoes.base === undefined ? {} : { baseDeGasto: async () => opcoes.base ?? null }),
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

  it('aumento de gasto sem base de gasto real pede confirmação mesmo no modo automático', async () => {
    const { portao, ferramenta, aplicadas } = montar({ base: null });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true);
    assert.ok(submetida.ok);
    assert.equal(submetida.value.estado, 'aguardando_confirmacao');
    assert.deepEqual(aplicadas, []);
  });

  it('modo automático aplica aumento de até 30% quando gasto real, aumentos recentes e o aumento cabem no teto', async () => {
    const { portao, ferramenta, aplicadas, avaliadas, eventos } = montar({ base: 500, acumulado: 50 });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true, true);
    assert.ok(submetida.ok);
    assert.equal(submetida.value.estado, 'aplicada');
    assert.equal(submetida.value.acao.automatica, true);
    assert.deepEqual(aplicadas, [{ valor: 110 }]);
    assert.deepEqual(avaliadas, [110, 560]);
    assert.ok(eventos.some((evento) => evento.action === 'agente.acao.executada'));
  });

  it('o aumento automático que somado passa do teto, ou acima de 30%, ou de valor desconhecido, pede confirmação', async () => {
    const acima = montar({ base: 500, acumulado: 400, avaliar: (gasto) => (gasto > 800 ? { veredito: 'bloqueada', motivo: 'passa do teto' } : { veredito: 'dentro_do_limite', motivo: 'ok' }) });
    const a = await acima.portao.submeter(acima.ferramenta, { valor: 110 }, escopo(), true, true);
    assert.ok(a.ok && a.value.estado === 'aguardando_confirmacao');
    assert.match(a.value.estado === 'aguardando_confirmacao' ? a.value.motivoDaConfirmacao : '', /passaria do teto/);

    const grande = montar({ base: 500, previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 140 } } });
    const b = await grande.portao.submeter(grande.ferramenta, { valor: 140 }, escopo(), true, true);
    assert.ok(b.ok && b.value.estado === 'aguardando_confirmacao');
    assert.deepEqual(grande.aplicadas, []);

    const semAntes = montar({ base: 500, previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: null, depoisPorDia: 110 } } });
    const c = await semAntes.portao.submeter(semAntes.ferramenta, { valor: 110 }, escopo(), true, true);
    assert.ok(c.ok && c.value.estado === 'aguardando_confirmacao');

    const retomada = montar({ base: 500, previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: 0, depoisPorDia: 100 } } });
    const d = await retomada.portao.submeter(retomada.ferramenta, { valor: 100 }, escopo(), true, true);
    assert.ok(d.ok && d.value.estado === 'aguardando_confirmacao');
  });

  it('turno que leu dados de terceiros nunca aplica aumento sozinho, mas ainda aplica pausa e redução', async () => {
    const { portao, ferramenta, aplicadas } = montar({ base: 500 });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true, false);
    assert.ok(submetida.ok && submetida.value.estado === 'aguardando_confirmacao');
    assert.match(submetida.value.estado === 'aguardando_confirmacao' ? submetida.value.motivoDaConfirmacao : '', /dados de terceiros/);
    assert.deepEqual(aplicadas, []);
    const reducao = montar({ base: 500, previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 80 }, podeAumentarGasto: false } });
    const r = await reducao.portao.submeter(reducao.ferramenta, { valor: 80 }, escopo(), true, false);
    assert.ok(r.ok && r.value.estado === 'aplicada');
  });

  it('o teto é conferido na mesma operação que grava a ação: se a soma estourar, a ação nasce pedindo confirmação', async () => {
    const { portao, ferramenta, aplicadas, acoes } = montar({ base: 500, acumulado: 400, avaliar: (gasto) => (gasto > 800 ? { veredito: 'bloqueada', motivo: 'passa do teto' } : { veredito: 'dentro_do_limite', motivo: 'ok' }) });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true, true);
    assert.ok(submetida.ok && submetida.value.estado === 'aguardando_confirmacao');
    assert.equal([...acoes.values()][0]!.automatica, false);
    assert.deepEqual(aplicadas, []);
  });

  it('aumentos seguidos na mesma campanha não passam de 30% sobre o valor de partida, mesmo com teto de sobra', async () => {
    const dentro = montar({ base: 500, acumuladoDaCampanha: 20, previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: 120, depoisPorDia: 130 } } });
    const a = await dentro.portao.submeter(dentro.ferramenta, { valor: 130 }, escopo(), true, true);
    assert.ok(a.ok && a.value.estado === 'aplicada');
    const estoura = montar({ base: 500, acumuladoDaCampanha: 30, previa: { impactoFinanceiro: { moeda: 'BRL', antesPorDia: 130, depoisPorDia: 140 } } });
    const b = await estoura.portao.submeter(estoura.ferramenta, { valor: 140 }, escopo(), true, true);
    assert.ok(b.ok && b.value.estado === 'aguardando_confirmacao');
    assert.deepEqual(estoura.aplicadas, []);
  });

  it('aumento sem validação da plataforma nunca é aplicado sozinho, mesmo com base e teto', async () => {
    const { portao, ferramenta, aplicadas } = montar({ base: 500, previa: { validadaNaPlataforma: false } });
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true, true);
    assert.ok(submetida.ok && submetida.value.estado === 'aguardando_confirmacao');
    assert.deepEqual(aplicadas, []);
  });

  it('aumento de gasto pede confirmação mesmo no modo automático e dentro do limite', async () => {
    const { portao, ferramenta, aplicadas, avaliadas } = montar();
    const submetida = await portao.submeter(ferramenta, { valor: 110 }, escopo(), true);
    assert.ok(submetida.ok);
    assert.equal(submetida.value.estado, 'aguardando_confirmacao');
    assert.match(submetida.value.estado === 'aguardando_confirmacao' ? submetida.value.motivoDaConfirmacao : '', /pedem confirmação/);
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
