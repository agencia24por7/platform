import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { z } from 'zod';
import '../../../shared/testing/registrarAlias.mjs';
import type { FerramentaDoPedido, PedidoDeConversa } from '../../ia/application/execucao.ts';
import type { EscopoDoAgente, PreviaDaAcao } from '../../ia/domain/ferramenta.ts';
import type { Acao, Conversa, Mensagem } from '../domain/conversa.ts';
import type { EventoDoTurno } from './agenteDaConversa.ts';
import type { NovaMensagem } from './portas.ts';

const { criarRegistroInterno, definirFerramenta } = await import('../../ia/domain/ferramenta.ts');
const { failure } = await import('../../../shared/result/failure.ts');
const { err, ok } = await import('../../../shared/result/result.ts');
const { createAgenteDaConversa } = await import('./agenteDaConversa.ts');

const ORG = '11111111-1111-4111-8111-111111111111';
const CLIENTE = '22222222-2222-4222-8222-222222222222';
const CONVERSA = '44444444-4444-4444-8444-444444444444';
const USUARIO = '55555555-5555-4555-8555-555555555555';

const conversa: Conversa = {
  id: CONVERSA,
  organizationId: ORG,
  donoId: USUARIO,
  titulo: 'Teste',
  clientes: [{ id: CLIENTE, nome: 'Cliente A' }],
  criadaEm: new Date('2026-12-03T12:00:00Z'),
  atualizadaEm: new Date('2026-12-03T12:00:00Z'),
};

const escopo: EscopoDoAgente = {
  credencialId: CONVERSA,
  organizationId: ORG,
  clienteIds: null,
  ferramentas: [],
  requestId: 'req-1',
  sourceIp: null,
  visao: 'equipe',
  ator: { userId: USUARIO, conversaId: CONVERSA },
};

const previa: PreviaDaAcao = {
  clienteId: CLIENTE,
  titulo: 'Pausar campanha',
  alvo: 'campanha "A"',
  mudancas: [{ campo: 'status', antes: 'ativa', depois: 'pausada' }],
  impactoFinanceiro: null,
  avisos: [],
  validadaNaPlataforma: true,
  podeAumentarGasto: false,
};

type Roteiro = (ferramentas: readonly FerramentaDoPedido[], pedido: PedidoDeConversa) => Promise<string | null>;

function montar(roteiro: Roteiro, opcoes: { anteriores?: readonly Mensagem[]; modoAutomatico?: boolean } = {}) {
  const gravadas: NovaMensagem[] = [];
  const eventos: EventoDoTurno[] = [];
  const submetidas: { ferramenta: string; modoAutomatico: boolean; permiteAumento?: boolean }[] = [];
  const pedidos: PedidoDeConversa[] = [];

  const registro = criarRegistroInterno([
    definirFerramenta({
      nome: 'conta_ler',
      titulo: 'Ler a conta',
      grupo: 'midia',
      descricao: 'Lê a conta.',
      classe: 'leitura',
      entrada: z.object({ contaId: z.string() }).strict(),
      async executar(entrada) {
        return entrada.contaId === 'quebra' ? err(failure('not_found', 'Conta de anúncio não encontrada.')) : ok({ campanhas: 2 });
      },
    }),
    definirFerramenta({
      nome: 'dados_ler',
      titulo: 'Ler dados',
      grupo: 'dados',
      descricao: 'Lê dados.',
      classe: 'leitura',
      entrada: z.object({}).strict(),
      async executar() {
        return ok({ linhas: [] });
      },
    }),
    definirFerramenta({
      nome: 'midia_relatorio_ao_vivo',
      titulo: 'Relatório ao vivo',
      grupo: 'midia',
      descricao: 'Relatório ao vivo.',
      classe: 'leitura',
      entrada: z.object({}).strict(),
      async executar() {
        return ok({ linhas: [] });
      },
    }),
    definirFerramenta({
      nome: 'conta_pausar',
      titulo: 'Pausar campanha',
      grupo: 'midia',
      descricao: 'Pausa.',
      classe: 'reversivel_dentro_do_teto',
      entrada: z.object({ id: z.string() }).strict(),
      async previa() {
        return ok(previa);
      },
      async executar() {
        return ok({ aplicado: true });
      },
    }),
  ]);

  const acao = { id: '66666666-6666-4666-8666-666666666661', previa, estado: 'pendente' } as unknown as Acao;

  const agente = createAgenteDaConversa({
    repositorio: {
      async mensagens() {
        return opcoes.anteriores ?? [];
      },
      async gravarMensagem(nova) {
        gravadas.push(nova);
        return { id: String(gravadas.length), papel: nova.papel, texto: nova.texto, ferramentas: nova.ferramentas, criadaEm: new Date('2026-12-03T12:01:00Z') };
      },
    },
    configuracao: { ler: async () => ({ modoAutomatico: opcoes.modoAutomatico === true }) },
    registro,
    portao: {
      async submeter(ferramenta, _entrada, _escopo, modoAutomatico, permiteAumento) {
        submetidas.push({ ferramenta: ferramenta.nome, modoAutomatico, permiteAumento });
        return ok({ estado: 'aguardando_confirmacao' as const, acao, motivoDaConfirmacao: 'A organização pede confirmação.' });
      },
    },
    executor: {
      async conversar(pedido) {
        pedidos.push(pedido);
        const texto = await roteiro(pedido.ferramentas, pedido);
        return texto === null
          ? err(failure('unavailable', 'O fornecedor de modelo não respondeu como esperado.'))
          : ok({ texto, uso: { tokensDeEntrada: 1, tokensDeEntradaEmCache: 0, tokensDeSaida: 1, passos: 1 }, encerradaPor: 'stop' });
      },
    },
    relogio: () => new Date('2026-12-03T15:00:00Z'),
  });

  const responder = (texto: string, podeAlterarContas = true) =>
    agente.responder({ conversa, texto, escopo, organizacao: 'Agência', podeAlterarContas, emitir: (evento) => void eventos.push(evento) });

  return { responder, gravadas, eventos, submetidas, pedidos };
}

const chamar = (ferramentas: readonly FerramentaDoPedido[], nome: string, entrada: unknown) => ferramentas.find((ferramenta) => ferramenta.nome === nome)!.executar(entrada);

describe('agente da conversa', () => {
  it('grava a pergunta, chama a ferramenta de leitura e grava a resposta com as ferramentas usadas', async () => {
    const { responder, gravadas, eventos, pedidos } = montar(async (ferramentas) => {
      assert.deepEqual(await chamar(ferramentas, 'conta_ler', { contaId: 'a' }), { campanhas: 2 });
      return 'A conta tem 2 campanhas.';
    });
    const resposta = await responder('Quantas campanhas?');
    assert.ok(resposta.ok);
    assert.deepEqual(gravadas.map((mensagem) => mensagem.papel), ['usuario', 'assistente']);
    assert.deepEqual(gravadas[1]!.ferramentas, [{ nome: 'conta_ler', titulo: 'Ler a conta', desfecho: 'ok' }]);
    assert.deepEqual(eventos.map((evento) => evento.tipo), ['mensagem_do_usuario', 'ferramenta_iniciada', 'ferramenta_concluida', 'resposta']);
    const ultima = pedidos[0]!.mensagens.at(-1)!;
    assert.equal(ultima.papel, 'usuario');
    assert.match(ultima.texto, /<dados>/);
    assert.match(ultima.texto, /Cliente A/);
    assert.match(ultima.texto, /Quantas campanhas\?$/);
  });

  it('ferramenta que altera conta passa pelo portão e devolve o estado da ação ao modelo', async () => {
    const { responder, submetidas, eventos, gravadas } = montar(async (ferramentas) => {
      const saida = (await chamar(ferramentas, 'conta_pausar', { id: '1' })) as { estado: string; acaoId: string };
      assert.equal(saida.estado, 'aguardando_confirmacao');
      return 'A pausa aguarda a sua confirmação.';
    }, { modoAutomatico: true });
    await responder('Pause a campanha 1');
    assert.deepEqual(submetidas, [{ ferramenta: 'conta_pausar', modoAutomatico: true, permiteAumento: true }]);
    assert.ok(eventos.some((evento) => evento.tipo === 'acao'));
    assert.equal(gravadas[1]!.ferramentas[0]!.desfecho, 'aguardando_confirmacao');
  });

  it('chamadas paralelas no modo automático não passam do teto de ações automáticas por turno', async () => {
    const { responder, submetidas } = montar(async (ferramentas) => {
      await Promise.all(Array.from({ length: 7 }, (_, indice) => chamar(ferramentas, 'conta_pausar', { id: String(indice) })));
      return 'Feito.';
    }, { modoAutomatico: true });
    await responder('Pause tudo');
    assert.equal(submetidas.length, 7);
    assert.equal(submetidas.filter((submissao) => submissao.modoAutomatico).length, 5);
  });

  it('turno que falha com ferramenta ainda em curso espera por ela e registra o que ela fez', async () => {
    const { responder, gravadas } = montar(async (ferramentas) => {
      void chamar(ferramentas, 'conta_pausar', { id: '1' });
      return null;
    });
    const resposta = await responder('Pause a campanha 1');
    assert.equal(resposta.ok, false);
    assert.equal(gravadas[1]!.papel, 'registro');
    assert.equal(gravadas[1]!.ferramentas[0]?.desfecho, 'aguardando_confirmacao');
  });

  it('depois de ler dado de terceiros no turno, o aumento automático deixa de ser permitido', async () => {
    const { responder, submetidas } = montar(async (ferramentas) => {
      await chamar(ferramentas, 'conta_pausar', { id: '1' });
      await chamar(ferramentas, 'dados_ler', {});
      await chamar(ferramentas, 'conta_pausar', { id: '2' });
      return 'Feito.';
    }, { modoAutomatico: true });
    await responder('Pause e leia');
    assert.deepEqual(submetidas.map((submissao) => submissao.permiteAumento), [true, false]);
  });

  it('o relatório ao vivo (termos de pesquisa e textos de anúncio) também bloqueia o aumento automático, no turno e no histórico', async () => {
    const noTurno = montar(async (ferramentas) => {
      await chamar(ferramentas, 'midia_relatorio_ao_vivo', {});
      await chamar(ferramentas, 'conta_pausar', { id: '1' });
      return 'Feito.';
    }, { modoAutomatico: true });
    await noTurno.responder('Veja os termos e aja');
    assert.equal(noTurno.submetidas[0]?.permiteAumento, false);

    const antiga = { id: '1', papel: 'assistente' as const, texto: 'li', ferramentas: [{ nome: 'midia_relatorio_ao_vivo', titulo: 'Relatório', desfecho: 'ok' as const }], criadaEm: new Date('2026-12-03T10:00:00Z') };
    const noHistorico = montar(async (ferramentas) => {
      await chamar(ferramentas, 'conta_pausar', { id: '1' });
      return 'Feito.';
    }, { modoAutomatico: true, anteriores: [antiga] });
    await noHistorico.responder('Aumente');
    assert.equal(noHistorico.submetidas[0]?.permiteAumento, false);
  });

  it('a marca de dado de terceiros vale para todo o histórico que o modelo recebe, não só as últimas mensagens', async () => {
    const antiga = { id: '1', papel: 'assistente' as const, texto: 'li os dados', ferramentas: [{ nome: 'dados_consultar', titulo: 'Consultar dados', desfecho: 'ok' as const }], criadaEm: new Date('2026-12-03T10:00:00Z') };
    const recentes = Array.from({ length: 10 }, (_, indice) => ({ id: String(indice + 2), papel: 'usuario' as const, texto: 'oi', ferramentas: [], criadaEm: new Date('2026-12-03T11:00:00Z') }));
    const { responder, submetidas } = montar(async (ferramentas) => {
      await chamar(ferramentas, 'conta_pausar', { id: '1' });
      return 'Feito.';
    }, { modoAutomatico: true, anteriores: [antiga, ...recentes] });
    await responder('Aumente o orçamento');
    assert.equal(submetidas[0]?.permiteAumento, false);
  });

  it('quem não pode alterar contas não chega ao portão', async () => {
    const { responder, submetidas } = montar(async (ferramentas) => {
      const saida = (await chamar(ferramentas, 'conta_pausar', { id: '1' })) as { erro: string };
      assert.match(saida.erro, /não pode alterar contas/);
      return 'Seu papel não permite.';
    });
    await responder('Pause a campanha 1', false);
    assert.deepEqual(submetidas, []);
  });

  it('entrada inválida e falha de leitura voltam ao modelo como erro, sem derrubar o turno', async () => {
    const { responder, gravadas } = montar(async (ferramentas) => {
      assert.deepEqual(await chamar(ferramentas, 'conta_ler', { outro: 1 }), { erro: 'Entrada inválida para a ferramenta.' });
      assert.deepEqual(await chamar(ferramentas, 'conta_ler', { contaId: 'quebra' }), { erro: 'Conta de anúncio não encontrada.' });
      return 'Não achei a conta.';
    });
    const resposta = await responder('Leia a conta');
    assert.ok(resposta.ok);
    assert.deepEqual(gravadas[1]!.ferramentas.map((ferramenta) => ferramenta.desfecho), ['falhou', 'falhou']);
  });

  it('falha do modelo vira registro na conversa e erro para quem chamou', async () => {
    const { responder, gravadas } = montar(async () => null);
    const resposta = await responder('Oi');
    assert.equal(resposta.ok, false);
    assert.deepEqual(gravadas.map((mensagem) => mensagem.papel), ['usuario', 'registro']);
  });

  it('recusa mensagem vazia ou longa demais antes de gravar', async () => {
    const { responder, gravadas } = montar(async () => 'x');
    assert.equal((await responder('   ')).ok, false);
    assert.equal((await responder('a'.repeat(8_001))).ok, false);
    assert.deepEqual(gravadas, []);
  });

  it('o histórico vai antes da mensagem nova e registros entram marcados como registro do sistema', async () => {
    const anteriores: Mensagem[] = [
      { id: '1', papel: 'usuario', texto: 'Pause a campanha 1', ferramentas: [], criadaEm: new Date() },
      { id: '2', papel: 'assistente', texto: 'Aguardando confirmação.', ferramentas: [{ nome: 'conta_pausar', titulo: 'Pausar campanha', desfecho: 'aguardando_confirmacao' }], criadaEm: new Date() },
      { id: '3', papel: 'registro', texto: 'A pessoa confirmou e a ação foi aplicada.', ferramentas: [], criadaEm: new Date() },
    ];
    const { responder, pedidos } = montar(async () => 'Feito.', { anteriores });
    await responder('E agora?');
    const mensagens = pedidos[0]!.mensagens;
    assert.deepEqual(mensagens.map((mensagem) => mensagem.papel), ['usuario', 'assistente', 'usuario']);
    assert.match(mensagens[1]!.texto, /\[nota do sistema, ferramentas usadas neste turno: conta_pausar \(aguardando_confirmacao\)\]/);
    assert.match(mensagens[2]!.texto, /^\[registro do sistema, não é pedido do usuário\]/);
    assert.match(mensagens[2]!.texto, /E agora\?$/);
  });

  it('a nota interna de ferramentas copiada pelo modelo não é gravada na resposta', async () => {
    const { responder, gravadas } = montar(async () => 'São 2 campanhas.\n\n[ferramentas usadas neste turno: conta_ler (ok)]');
    await responder('Quantas?');
    assert.equal(gravadas[1]!.texto, 'São 2 campanhas.');
  });

  it('resultado grande de ferramenta chega ao modelo truncado e avisado', async () => {
    const { saidaParaOModelo, SAIDA_MAXIMA_DE_FERRAMENTA } = await import('../domain/conversa.ts');
    const pequeno = { a: 1 };
    assert.equal(saidaParaOModelo(pequeno), pequeno);
    const grande = saidaParaOModelo({ itens: 'x'.repeat(SAIDA_MAXIMA_DE_FERRAMENTA + 10) }) as { truncado: boolean; inicioDoResultado: string };
    assert.equal(grande.truncado, true);
    assert.equal(grande.inicioDoResultado.length, SAIDA_MAXIMA_DE_FERRAMENTA);
  });
});
