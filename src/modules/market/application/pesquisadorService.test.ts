import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { AuditEvent } from '@/modules/audit/domain/auditEvent';
import type { Executor, PedidoDeExecucao, RespostaDoModelo } from '@/modules/ia/application/execucao';
import type { Failure } from '@/shared/result/failure';
import type { Result } from '@/shared/result/result';
import { LENTES, type Lente, type Sinal } from '../domain/index.ts';
import type { ColetorDeSinais } from './coletor.ts';
import type { EstadoFinal, LenteProcessada, MercadoRepository, ResultadoDaSolicitacao } from '../infrastructure/mercadoRepository.ts';
import { CONFIGURACAO_PADRAO_DA_PESQUISA, type ConfiguracaoDePesquisa, type ExecucaoDePesquisa } from '../infrastructure/mercadoSql.ts';
import type { PesquisadorService } from './pesquisadorService.ts';

const { createPesquisadorService, classificarFalhaDoExecutor, AvancarPesquisasDaRotaSchema } = await import('./pesquisadorService.ts');
const { SEM_MODELO_CONFIGURADO } = await import('@/modules/ia/application/execucao');
const { MENSAGEM_DO_BLOQUEIO } = await import('@/modules/ia/domain/modelos');
const { failure } = await import('@/shared/result/failure');
const { err, ok } = await import('@/shared/result/result');

const ORG = '11111111-1111-4111-8111-111111111111';
const CLI = '22222222-2222-4222-8222-222222222222';
const RUN = '33333333-3333-4333-8333-333333333333';
const AGORA = new Date('2026-11-28T15:00:00Z');
const WORKER = { requestId: 'r1', callerFingerprint: 'fp', sourceIp: null };
const ATOR = { userId: '44444444-4444-4444-8444-444444444444', requestId: 'r2', sourceIp: null };
const PRIVADO = 'META_SECRETA_9000';

function execucaoInicial(extra: Partial<ExecucaoDePesquisa> = {}): ExecucaoDePesquisa {
  return {
    id: RUN,
    organizationId: ORG,
    clientId: CLI,
    versao: 1,
    estado: 'em_andamento',
    lentes: LENTES,
    lentesConcluidas: [],
    lentesComFalha: [],
    buscas: 0,
    achados: 0,
    descartadosSemFonte: 0,
    descartadosPessoa: 0,
    descartadosInvalidos: 0,
    tokensEntrada: 0,
    tokensSaida: 0,
    criadaEm: AGORA,
    iniciadaEm: AGORA,
    concluidaEm: null,
    erro: null,
    erroDeLente: null,
    ...extra,
  };
}

type Estado = {
  execucao: ExecucaoDePesquisa;
  configuracao: ConfiguracaoDePesquisa;
  gravadas: LenteProcessada[];
  encerramentos: { estado: EstadoFinal; erro: string | null }[];
  usosNoEncerramento: unknown[];
  motivoDaReivindicacao?: 'tentativas_esgotadas';
  solicitacao: ResultadoDaSolicitacao;
  pendente: boolean;
  falhaAoGravar: unknown;
  leasesNaGravacao: number[];
  travasLiberadas: number;
};

function criarRepositorio(estado: Estado): MercadoRepository {
  return {
    async solicitar() {
      return estado.solicitacao;
    },
    async lerConfiguracao() {
      return estado.configuracao;
    },
    async ultimaExecucao() {
      return estado.execucao;
    },
    async listarAchados() {
      return [];
    },
    async arquivarAchado() {
      return null;
    },
    async descobrirPendentes() {
      return estado.pendente ? [{ organizationId: ORG, clientId: CLI, id: RUN }] : [];
    },
    async reivindicar() {
      if (estado.motivoDaReivindicacao !== undefined) return { tipo: 'recusada', motivo: estado.motivoDaReivindicacao };
      return { tipo: 'reivindicada', execucao: estado.execucao };
    },
    async lerClientePublico() {
      return {
        descricao: 'Padaria de bairro com pães artesanais.',
        setor: 'Alimentação',
        praca: 'Recife',
        concorrentes: ['Padaria Rival'],
        meta: PRIVADO,
        orcamento: PRIVADO,
        regras: [PRIVADO],
        desempenho: { cpl: PRIVADO },
      } as never;
    },
    async gravarLente(_organizationId, _id, lente, opcoes) {
      if (estado.falhaAoGravar !== undefined) throw estado.falhaAoGravar;
      estado.leasesNaGravacao.push(opcoes.leaseMs);
      estado.gravadas.push(lente);
      const antes = estado.execucao;
      estado.execucao = {
        ...antes,
        buscas: antes.buscas + lente.buscas,
        achados: antes.achados + lente.achados.length,
        descartadosSemFonte: antes.descartadosSemFonte + lente.descartadosSemFonte,
        descartadosPessoa: antes.descartadosPessoa + lente.descartadosPessoa,
        descartadosInvalidos: antes.descartadosInvalidos + lente.descartadosInvalidos,
        erroDeLente: lente.codigoDaFalha ?? antes.erroDeLente,
        tokensEntrada: antes.tokensEntrada + lente.tokensEntrada,
        tokensSaida: antes.tokensSaida + lente.tokensSaida,
        lentesConcluidas: lente.falhou ? antes.lentesConcluidas : [...antes.lentesConcluidas, lente.lente],
        lentesComFalha: lente.falhou ? [...antes.lentesComFalha, lente.lente] : antes.lentesComFalha,
      };
      return { execucao: estado.execucao, criados: lente.achados.length, repetidos: 0, recusadosPeloBanco: 0 };
    },
    async encerrar(_organizationId, _id, finalizado, erro, uso) {
      estado.usosNoEncerramento.push(uso);
      estado.encerramentos.push({ estado: finalizado, erro });
      estado.execucao = { ...estado.execucao, estado: finalizado, erro };
      return estado.execucao;
    },
    async liberarTrava() {
      estado.travasLiberadas += 1;
    },
  };
}

type Resposta = Result<RespostaDoModelo<Record<string, unknown>>, Failure>;

function achado(extra: Record<string, unknown> = {}): Record<string, unknown> {
  return {
    tipo: 'posicionamento',
    entidade: 'Padaria Rival',
    titulo: 'Posicionamento premium',
    resumo: 'A empresa se posiciona como padaria artesanal.',
    trecho: 'Padaria artesanal desde 1990',
    fonte_url: 'https://www.exemplo.com.br/rival',
    fonte_nome: 'Exemplo',
    publicado_em: '2026-10-01',
    ...extra,
  };
}

const FONTE_SEM_RELACAO = 'https://sem-relacao.exemplo.com.br/pagina';

const resposta = (achados: unknown[], fontes: string[], uso: Partial<RespostaDoModelo<unknown>['uso']> = {}): Resposta => {
  const buscasExplicitas = uso.buscas !== undefined;
  const consultadas = fontes.length === 0 && !buscasExplicitas ? [FONTE_SEM_RELACAO] : fontes;
  return ok({
    saida: { achados },
    uso: { tokensDeEntrada: 1000, tokensDeEntradaEmCache: 0, tokensDeSaida: 500, passos: 2, buscas: 2, ...uso },
    fontes: consultadas.map((url) => ({ url })),
  });
};

type Cenario = {
  servico: PesquisadorService;
  estado: Estado;
  pedidos: PedidoDeExecucao<unknown>[];
  auditoria: AuditEvent[];
};

function montar(respostas: (pedido: PedidoDeExecucao<unknown>, indice: number) => Resposta, extra: { execucao?: Partial<ExecucaoDePesquisa>; configuracao?: Partial<ConfiguracaoDePesquisa>; agora?: Date; coletor?: ColetorDeSinais } = {}): Cenario {
  const estado: Estado = {
    execucao: execucaoInicial(extra.execucao),
    configuracao: { ...CONFIGURACAO_PADRAO_DA_PESQUISA, ligada: true, ...extra.configuracao },
    gravadas: [],
    encerramentos: [],
    usosNoEncerramento: [],
    solicitacao: { ok: true, execucao: execucaoInicial({ estado: 'pendente' }) },
    pendente: true,
    falhaAoGravar: undefined,
    leasesNaGravacao: [],
    travasLiberadas: 0,
  };
  const pedidos: PedidoDeExecucao<unknown>[] = [];
  const auditoria: AuditEvent[] = [];
  const executor: Pick<Executor, 'executar'> = {
    async executar<S>(pedido: PedidoDeExecucao<S>) {
      pedidos.push(pedido as PedidoDeExecucao<unknown>);
      return respostas(pedido as PedidoDeExecucao<unknown>, pedidos.length - 1) as unknown as Result<RespostaDoModelo<S>, Failure>;
    },
  };
  const servico = createPesquisadorService({
    repositorio: criarRepositorio(estado),
    executor,
    audit: { record: async (evento: AuditEvent) => void auditoria.push(evento) } as never,
    relogio: () => extra.agora ?? AGORA,
    leaseMs: 123_000,
    ...(extra.coletor === undefined ? {} : { coletor: extra.coletor }),
  });
  return { servico, estado, pedidos, auditoria };
}

const coletorCom = (sinais: Sinal[], falhas: string[] = [], corridasPagas = 0): ColetorDeSinais => ({ coletar: async () => ({ sinais, falhas, corridasPagas }) });
const noticia = (extra: Partial<Sinal> = {}): Sinal => ({ origem: 'google_noticias', url: 'https://news.google.com/rss/articles/AAA', titulo: 'Setor cresce', dominio: 'exame.com', veiculo: 'Exame', publicadoEm: '2026-08-10', ...extra });

const avancar = (cenario: Cenario, passosPorExecucao = 1) => cenario.servico.avancarPesquisa({ limite: 5, passosPorExecucao }, WORKER);

describe('pesquisadorService.solicitarPesquisa', () => {
  const comando = { organizationId: ORG, clientId: CLI, papelDeQuemAge: 'operator' as const };

  it('solicita com todas as lentes por padrão e audita só contagens', async () => {
    const c = montar(() => resposta([], []));
    const resultado = await c.servico.solicitarPesquisa(comando, ATOR);
    assert.equal(resultado.ok, true);
    assert.equal(c.auditoria[0]?.action, 'market.pesquisa.solicitar');
    assert.deepEqual(c.auditoria[0]?.metadata, { clientId: CLI, versao: 1, lentes: 6 });
  });

  it('recusa papel de leitura, escopo inválido e lente inválida ou vazia', async () => {
    const c = montar(() => resposta([], []));
    const leitor = await c.servico.solicitarPesquisa({ ...comando, papelDeQuemAge: 'viewer' }, ATOR);
    assert.equal(!leitor.ok && leitor.error.code, 'forbidden');
    const escopo = await c.servico.solicitarPesquisa({ ...comando, clientId: 'x' }, ATOR);
    assert.equal(!escopo.ok && escopo.error.code, 'validation');
    const invalida = await c.servico.solicitarPesquisa({ ...comando, lentes: ['setor', 'bruxaria'] }, ATOR);
    assert.equal(!invalida.ok && invalida.error.code, 'validation');
    const vazia = await c.servico.solicitarPesquisa({ ...comando, lentes: [] }, ATOR);
    assert.equal(!vazia.ok && vazia.error.code, 'validation');
  });

  it('pesquisa desligada recusa com forbidden', async () => {
    const c = montar(() => resposta([], []));
    c.estado.solicitacao = { ok: false, motivo: 'desligada' };
    const resultado = await c.servico.solicitarPesquisa(comando, ATOR);
    assert.equal(!resultado.ok && resultado.error.code, 'forbidden');
    assert.equal(c.auditoria.length, 0);
  });

  it('dossiê concorrente do cliente recusa com conflict e teto do dia com rate_limited', async () => {
    const c = montar(() => resposta([], []));
    c.estado.solicitacao = { ok: false, motivo: 'ja_em_andamento' };
    const conflito = await c.servico.solicitarPesquisa(comando, ATOR);
    assert.equal(!conflito.ok && conflito.error.code, 'conflict');
    c.estado.solicitacao = { ok: false, motivo: 'teto_do_dia' };
    const teto = await c.servico.solicitarPesquisa(comando, ATOR);
    assert.equal(!teto.ok && teto.error.code, 'rate_limited');
  });

  it('ordena e deduplica as lentes pedidas', async () => {
    let recebidas: readonly Lente[] = [];
    const c = montar(() => resposta([], []));
    const original = c.estado.solicitacao;
    const repositorio = criarRepositorio(c.estado);
    const servico = createPesquisadorService({
      repositorio: { ...repositorio, async solicitar(_e, lentes) { recebidas = lentes; return original; } },
      executor: { executar: async () => err(failure('unavailable', 'x')) },
      audit: { record: async () => undefined } as never,
    });
    await servico.solicitarPesquisa({ ...comando, lentes: ['setor', 'cliente', 'setor'] }, ATOR);
    assert.deepEqual(recebidas, ['cliente', 'setor']);
  });
});

describe('pesquisadorService.avancarPesquisa: uma lente por chamada', () => {
  it('avança só a primeira lente, grava com nota, validade do ttl e libera para a próxima chamada', async () => {
    const c = montar(() => resposta([achado()], ['https://www.exemplo.com.br/rival/?utm_source=x']), { configuracao: { ttlDias: 10 } });
    const resultado = await avancar(c);
    assert.equal(resultado.ok, true);
    assert.equal(c.pedidos.length, 1);
    assert.equal(c.estado.gravadas.length, 1);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.lente, 'cliente');
    assert.equal(gravada.falhou, false);
    assert.equal(gravada.achados.length, 1);
    const novo = gravada.achados[0]!;
    assert.equal(novo.nivel, 'micro');
    assert.equal(novo.fonteDominio, 'exemplo.com.br');
    assert.equal(novo.classeDaFonte, 'aberta');
    assert.equal(novo.nota, 'C');
    assert.equal(novo.observadoEm, '2026-11-28');
    assert.equal(novo.validoAte, '2026-12-08');
    assert.equal(gravada.buscas, 2);
    assert.equal(gravada.tokensEntrada, 1000);
    assert.equal(gravada.tokensSaida, 500);
    assert.deepEqual(c.estado.encerramentos, []);
    assert.equal(resultado.ok && resultado.value.passos, 1);
  });

  it('com passosPorExecucao maior segue as lentes e conclui ao fim', async () => {
    const c = montar(() => resposta([], []));
    const resultado = await avancar(c, 6);
    assert.equal(c.estado.gravadas.length, 6);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'concluida', erro: null }]);
    assert.equal(resultado.ok && resultado.value.concluidas, 1);
  });

  it('libera a trava ao fim de um passo com lentes pendentes, para o próximo minuto seguir sem esperar o lease', async () => {
    const c = montar(() => resposta([], []));
    await avancar(c);
    assert.equal(c.estado.gravadas.length, 1);
    assert.deepEqual(c.estado.encerramentos, []);
    assert.equal(c.estado.travasLiberadas, 1);
  });

  it('não precisa liberar a trava quando o dossiê conclui, porque encerrar já a zera', async () => {
    const c = montar(() => resposta([], []));
    await avancar(c, 6);
    assert.equal(c.estado.travasLiberadas, 0);
  });

  it('retoma da próxima lente pendente', async () => {
    const c = montar(() => resposta([], []), { execucao: { lentesConcluidas: ['cliente', 'audiencia'] } });
    await avancar(c);
    assert.equal(c.estado.gravadas[0]?.lente, 'concorrencia');
  });

  it('estado já completo apenas encerra sem chamar o executor', async () => {
    const c = montar(() => resposta([], []), { execucao: { lentesConcluidas: [...LENTES] } });
    await avancar(c);
    assert.equal(c.pedidos.length, 0);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'concluida', erro: null }]);
  });
});

describe('pesquisadorService: filtros do achado', () => {
  it('descarta achado de pessoa (conta descartados_pessoa) e fica só com o de organização', async () => {
    const c = montar(() =>
      resposta([achado(), achado({ titulo: 'Contato @joaosilva', fonte_url: 'https://exemplo.com.br/b' }), achado({ resumo: 'Fale com joao@mail.com', fonte_url: 'https://exemplo.com.br/c' })], [
        'https://www.exemplo.com.br/rival',
        'https://exemplo.com.br/b',
        'https://exemplo.com.br/c',
      ]),
    );
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.achados.length, 1);
    assert.equal(gravada.descartadosPessoa, 2);
  });

  it('descarta achado cuja fonte não foi consultada (descartados_sem_fonte)', async () => {
    const c = montar(() => resposta([achado(), achado({ fonte_url: 'https://inventada.com.br/x' })], ['https://www.exemplo.com.br/rival']));
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.achados.length, 1);
    assert.equal(gravada.descartadosSemFonte, 1);
  });

  it('descarta domínio bloqueado mesmo que o fornecedor tenha consultado', async () => {
    const c = montar(() => resposta([achado({ fonte_url: 'https://www.instagram.com/rival' }), achado()], ['https://www.instagram.com/rival', 'https://www.exemplo.com.br/rival']));
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.achados.length, 1);
    assert.equal(gravada.achados[0]?.fonteDominio, 'exemplo.com.br');
    assert.equal(gravada.descartadosSemFonte, 1);
  });

  it('descarta achado inválido sem contar como pessoa e não limita a quantidade de achados válidos', async () => {
    const muitos = Array.from({ length: 15 }, (_, i) => achado({ titulo: `Achado ${i}`, fonte_url: `https://exemplo.com.br/${i}` }));
    const c = montar(() => resposta([{ tipo: 'inexistente' }, ...muitos], muitos.map((m) => String(m['fonte_url']))));
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.descartadosPessoa, 0);
    assert.equal(gravada.descartadosInvalidos, 1);
    assert.equal(gravada.achados.length, 15);
  });

  it('corroboração entre domínios distintos não eleva a nota (fonte aberta com data fica C) e a classe vem do domínio', async () => {
    const c = montar(() =>
      resposta(
        [achado({ fonte_url: 'https://exemplo.com.br/a' }), achado({ fonte_url: 'https://outro.com.br/b' }), achado({ entidade: 'IBGE', titulo: 'Setor cresce', fonte_url: 'https://www.ibge.gov.br/x' })],
        ['https://exemplo.com.br/a', 'https://outro.com.br/b', 'https://www.ibge.gov.br/x'],
      ),
    );
    await avancar(c);
    const [a, b, ibge] = c.estado.gravadas[0]!.achados;
    assert.equal(a?.nota, 'C');
    assert.equal(b?.nota, 'C');
    assert.equal(ibge?.classeDaFonte, 'oficial');
    assert.equal(ibge?.nota, 'A');
  });

  it('saída sem lista de achados marca a lente como falha, mantendo os tokens medidos', async () => {
    const c = montar(() => ok({ saida: { outra: 1 }, uso: { tokensDeEntrada: 10, tokensDeEntradaEmCache: 0, tokensDeSaida: 5, passos: 2, buscas: 1 }, fontes: [] }));
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.falhou, true);
    assert.equal(gravada.tokensEntrada, 10);
    assert.equal(gravada.buscas, 1);
  });
});

describe('pesquisadorService: lente que pagou busca e não trouxe fonte', () => {
  const semFonte = () => resposta([achado()], [], { buscas: 3, tokensDeEntrada: 900, tokensDeSaida: 80 });

  it('buscas pagas e nenhuma fonte verificável viram falha da lente com código próprio, somando o uso', async () => {
    const c = montar(semFonte);
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.falhou, true);
    assert.equal(gravada.achados.length, 0);
    assert.equal(gravada.codigoDaFalha, 'sem_fonte_verificavel');
    assert.deepEqual({ buscas: gravada.buscas, tokensEntrada: gravada.tokensEntrada, tokensSaida: gravada.tokensSaida }, { buscas: 3, tokensEntrada: 900, tokensSaida: 80 });
    assert.equal(c.estado.execucao.buscas, 3);
    assert.deepEqual(c.estado.execucao.lentesComFalha, ['cliente']);
  });

  it('o código chega ao erro final da execução (que o CHECK do banco aceita) quando só há falha de lente', async () => {
    const c = montar(semFonte);
    await avancar(c, 6);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'falhou', erro: 'sem_fonte_verificavel' }]);
    assert.match(c.estado.encerramentos[0]!.erro ?? '', /^[a-z][a-z0-9_]{1,63}$/);
  });

  it('com busca feita e fontes, achado fora da lista é descartado e a lente segue como sucesso vazio', async () => {
    const c = montar(() => resposta([achado()], ['https://outra.exemplo.com.br/pagina']));
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.falhou, false);
    assert.equal(gravada.achados.length, 0);
    assert.equal(gravada.descartadosSemFonte, 1);
    assert.equal(gravada.codigoDaFalha, undefined);
  });
});

describe('pesquisadorService: fuso, descartados inválidos e trava', () => {
  it('valida a data de publicação pelo dia de São Paulo, o mesmo que o banco usa', async () => {
    const madrugadaUtc = new Date('2026-11-28T02:00:00Z');
    const c = montar(() => resposta([achado({ publicado_em: '2026-11-28' }), achado({ publicado_em: '2026-11-27', fonte_url: 'https://exemplo.com.br/b' })], ['https://www.exemplo.com.br/rival', 'https://exemplo.com.br/b']), { agora: madrugadaUtc });
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.achados.length, 1);
    assert.equal(gravada.achados[0]?.observadoEm, '2026-11-27');
    assert.equal(gravada.descartadosInvalidos, 1);
    assert.equal(gravada.descartadosPessoa, 0);
  });

  it('URL consultada inválida (http) conta como inválido, nem pessoa nem sem fonte', async () => {
    const c = montar(() => resposta([achado({ fonte_url: 'https://exemplo.com.br/h' })], ['http://exemplo.com.br/h']));
    await avancar(c);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.achados.length, 0);
    assert.equal(gravada.descartadosInvalidos, 1);
    assert.equal(gravada.descartadosSemFonte, 0);
    assert.equal(gravada.descartadosPessoa, 0);
  });

  it('guarda a URL da fonte sem rastreadores', async () => {
    const c = montar(() => resposta([achado({ fonte_url: 'https://exemplo.com.br/p?id=1' })], ['https://exemplo.com.br/p?utm_source=x&id=1&fbclid=abc']));
    await avancar(c);
    assert.equal(c.estado.gravadas[0]?.achados[0]?.fonteUrl, 'https://exemplo.com.br/p?id=1');
  });

  it('renova a trava com o mesmo intervalo da reivindicação ao gravar cada lente', async () => {
    const c = montar(() => resposta([], []));
    await avancar(c, 3);
    assert.deepEqual(c.estado.leasesNaGravacao, [123_000, 123_000, 123_000]);
  });

  it('o esquema da rota aceita no máximo um passo por execução', () => {
    assert.equal(AvancarPesquisasDaRotaSchema.safeParse({ passosPorExecucao: 2 }).success, false);
    assert.equal(AvancarPesquisasDaRotaSchema.parse({}).passosPorExecucao, 1);
  });
});

describe('pesquisadorService: briefing público', () => {
  it('envia ao executor só campos públicos: sem metas, orçamento, regras nem desempenho', async () => {
    const c = montar(() => resposta([], []));
    await avancar(c, 6);
    assert.equal(c.pedidos.length, 6);
    const permitidos = new Set(['descricao_do_negocio', 'setor', 'praca', 'produtos', 'publico_alvo', 'diferencial', 'concorrentes']);
    for (const pedido of c.pedidos) {
      for (const chave of Object.keys(pedido.dados as Record<string, unknown>)) assert.ok(permitidos.has(chave), `campo fora do briefing público: ${chave}`);
      const texto = JSON.stringify(pedido.dados) + (pedido.instrucaoFinal ?? '');
      assert.equal(texto.includes(PRIVADO), false);
      assert.equal(pedido.agente, undefined);
    }
    const cliente = c.pedidos[0]!.dados as Record<string, unknown>;
    assert.deepEqual(Object.keys(cliente).sort(), ['descricao_do_negocio', 'praca', 'setor']);
    const concorrencia = c.pedidos[2]!.dados as Record<string, unknown>;
    assert.deepEqual(concorrencia['concorrentes'], ['Padaria Rival']);
  });

  it('pede a tarefa pesquisa_de_mercado com busca e a lista fixa de domínios bloqueados', async () => {
    const c = montar(() => resposta([], []));
    await avancar(c);
    const pedido = c.pedidos[0]!;
    assert.equal(pedido.tarefa.chave, 'pesquisa_de_mercado');
    assert.equal(pedido.organizationId, ORG);
    assert.ok(pedido.buscaNaWeb?.dominiosBloqueados?.includes('facebook.com'));
    assert.match(pedido.requestId, new RegExp(`^pesquisa:${RUN}:cliente$`));
  });
});

describe('pesquisadorService: tetos no servidor', () => {
  it('maxBuscas da chamada é o menor entre o que resta do teto e o limite por lente (5)', async () => {
    const folgado = montar(() => resposta([], []), { configuracao: { maxBuscasPorDossie: 30 } });
    await avancar(folgado);
    assert.equal(folgado.pedidos[0]?.buscaNaWeb?.maxBuscas, 5);

    const apertado = montar(() => resposta([], []), { configuracao: { maxBuscasPorDossie: 30 }, execucao: { buscas: 27 } });
    await avancar(apertado);
    assert.equal(apertado.pedidos[0]?.buscaNaWeb?.maxBuscas, 3);
  });

  it('para parcial com teto_de_buscas quando as buscas acumuladas atingem o teto, sem chamar o executor', async () => {
    const c = montar(() => resposta([], []), { configuracao: { maxBuscasPorDossie: 10 }, execucao: { buscas: 10, lentesConcluidas: ['cliente'] } });
    const resultado = await avancar(c);
    assert.equal(c.pedidos.length, 0);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'parcial', erro: 'teto_de_buscas' }]);
    assert.equal(resultado.ok && resultado.value.parciais, 1);
  });

  it('para parcial com teto_de_tokens quando entrada mais saída atinge o teto', async () => {
    const c = montar(() => resposta([], []), { configuracao: { maxTokensPorDossie: 10_000 }, execucao: { tokensEntrada: 9_000, tokensSaida: 1_000, lentesConcluidas: ['cliente'] } });
    await avancar(c);
    assert.equal(c.pedidos.length, 0);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'parcial', erro: 'teto_de_tokens' }]);
  });

  it('o fornecedor que ignora o limite não passa: busca acima do pedido é contada e o teto para a próxima lente', async () => {
    const c = montar(() => resposta([], [], { buscas: 14 }), { configuracao: { maxBuscasPorDossie: 12 } });
    await avancar(c, 3);
    assert.equal(c.pedidos.length, 1);
    assert.equal(c.estado.gravadas[0]?.buscas, 14);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'parcial', erro: 'teto_de_buscas' }]);
  });

  it('pesquisa desligada no meio do caminho para antes da lente', async () => {
    const c = montar(() => resposta([], []), { configuracao: { ligada: false }, execucao: { lentesConcluidas: ['cliente'] } });
    await avancar(c);
    assert.equal(c.pedidos.length, 0);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'parcial', erro: 'pesquisa_desligada' }]);
  });
});

describe('pesquisadorService: erro do executor vira código curto', () => {
  const codigoCurto = /^[a-z][a-z0-9_]{1,63}$/;

  it('teto diário de IA com progresso termina parcial', async () => {
    const c = montar(() => err(failure('rate_limited', MENSAGEM_DO_BLOQUEIO.teto_de_chamadas)), { execucao: { lentesConcluidas: ['cliente'] } });
    await avancar(c);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'parcial', erro: 'teto_diario_de_ia' }]);
  });

  it('tarefa sem modelo, sem progresso, termina falhou', async () => {
    const c = montar(() => err(SEM_MODELO_CONFIGURADO));
    await avancar(c);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'falhou', erro: 'sem_modelo' }]);
  });

  it('busca não suportada pelo fornecedor e IA desligada têm código próprio', () => {
    assert.equal(classificarFalhaDoExecutor(failure('unavailable', 'Este fornecedor de modelo não suporta busca na web: escolha Anthropic, OpenAI ou Google para esta tarefa.')).codigo, 'busca_nao_suportada');
    assert.equal(classificarFalhaDoExecutor(failure('forbidden', MENSAGEM_DO_BLOQUEIO.desligada)).codigo, 'ia_desligada');
    assert.equal(classificarFalhaDoExecutor(failure('unauthorized', 'O fornecedor recusou a chave.')).codigo, 'chave_ou_modelo_recusado');
  });

  it('falha do fornecedor ou saída inválida perde só a lente: segue e termina parcial lente_falhou', async () => {
    let chamada = 0;
    const c = montar(() => {
      chamada += 1;
      return chamada === 2 ? err(failure('unavailable', 'O fornecedor de modelo não respondeu como esperado.')) : resposta([], []);
    });
    await avancar(c, 6);
    assert.equal(c.estado.gravadas.length, 6);
    assert.deepEqual(c.estado.gravadas.map((g) => g.falhou), [false, true, false, false, false, false]);
    assert.equal(c.estado.gravadas[1]?.codigoDaFalha, 'falha_do_fornecedor');
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'parcial', erro: 'falha_do_fornecedor' }]);
  });

  it('toda falha de lente grava o código específico da última falha em erro_de_lente', async () => {
    const falhas = [
      failure('validation', 'O modelo devolveu uma resposta fora do formato esperado. [esquema:x]'),
      failure('validation', 'O modelo devolveu uma resposta fora do formato esperado. [saida:truncada]'),
      failure('unavailable', 'A chamada ao modelo passou do tempo máximo da tarefa.'),
    ];
    const c = montar((_pedido, chamada) => err(falhas[chamada]!));
    await avancar(c, 3);
    assert.deepEqual(c.estado.gravadas.map((g) => g.codigoDaFalha), ['saida_invalida', 'saida_truncada', 'tempo_esgotado']);
    assert.equal(c.estado.execucao.erroDeLente, 'tempo_esgotado');
  });

  it('saída sem lista de achados grava saida_invalida como código da lente', async () => {
    const c = montar(() => ok({ saida: { outra: 1 }, uso: { tokensDeEntrada: 10, tokensDeEntradaEmCache: 0, tokensDeSaida: 5, passos: 2, buscas: 1 }, fontes: [{ url: 'https://exemplo.com.br/a' }] }));
    await avancar(c);
    assert.equal(c.estado.gravadas[0]?.codigoDaFalha, 'saida_invalida');
  });

  it('lente em que o modelo não pesquisou (buscas 0) é falha sem_busca_realizada, nunca sucesso vazio, mesmo com achados', async () => {
    const c = montar(() => resposta([achado()], ['https://www.exemplo.com.br/rival'], { buscas: 0, tokensDeEntrada: 400, tokensDeSaida: 60 }));
    await avancar(c, 6);
    const gravada = c.estado.gravadas[0]!;
    assert.equal(gravada.falhou, true);
    assert.equal(gravada.achados.length, 0);
    assert.equal(gravada.codigoDaFalha, 'sem_busca_realizada');
    assert.deepEqual({ buscas: gravada.buscas, entrada: gravada.tokensEntrada, saida: gravada.tokensSaida }, { buscas: 0, entrada: 400, saida: 60 });
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'falhou', erro: 'sem_busca_realizada' }]);
  });

  it('lente com falha soma o uso parcial (buscas e tokens da fase 1) ao dossiê', async () => {
    const parcial = { tokensDeEntrada: 700, tokensDeEntradaEmCache: 0, tokensDeSaida: 40, passos: 1, buscas: 4 };
    const c = montar((_pedido, chamada) => (chamada === 0 ? err({ ...failure('unavailable', 'fase 2'), uso: parcial }) : resposta([], [])));
    await avancar(c);
    assert.equal(c.estado.gravadas[0]?.falhou, true);
    assert.deepEqual(
      { buscas: c.estado.gravadas[0]?.buscas, tokensEntrada: c.estado.gravadas[0]?.tokensEntrada, tokensSaida: c.estado.gravadas[0]?.tokensSaida },
      { buscas: 4, tokensEntrada: 700, tokensSaida: 40 },
    );
    assert.equal(c.estado.execucao.buscas, 4);
  });

  it('falha que para a execução leva o uso parcial ao encerramento', async () => {
    const parcial = { tokensDeEntrada: 300, tokensDeEntradaEmCache: 0, tokensDeSaida: 10, passos: 1, buscas: 3 };
    const c = montar(() => err({ ...failure('validation', 'pedido ruim'), uso: parcial }));
    await avancar(c);
    assert.deepEqual(c.estado.usosNoEncerramento, [{ buscas: 3, tokensEntrada: 300, tokensSaida: 10 }]);
  });

  it('reivindicação recusada por tentativas esgotadas é contada como falha com o código', async () => {
    const c = montar(() => resposta([], []));
    c.estado.motivoDaReivindicacao = 'tentativas_esgotadas';
    const resultado = await avancar(c);
    assert.equal(resultado.ok && resultado.value.falhas, 1);
    assert.equal(resultado.ok && resultado.value.codigos['tentativas_esgotadas'], 1);
  });

  it('todas as lentes falhando termina falhou', async () => {
    const c = montar(() => err(failure('validation', 'O modelo devolveu uma resposta fora do formato esperado. [esquema:x]')));
    await avancar(c, 6);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'falhou', erro: 'saida_invalida' }]);
  });

  it('nunca grava corpo de resposta, chave ou URL no erro do run nem na auditoria', async () => {
    const segredo = 'sk-ant-SEGREDO https://user:senha@api.exemplo.com/v1';
    const c = montar(() => err(failure('unavailable', segredo, { detalhe: segredo })));
    await avancar(c, 6);
    for (const { erro } of c.estado.encerramentos) assert.match(erro ?? '', codigoCurto);
    assert.equal(JSON.stringify([c.estado.encerramentos, c.auditoria]).includes('SEGREDO'), false);
  });

  it('exceção determinística do banco encerra como falhou interno; transitória só é contada', async () => {
    const c = montar(() => resposta([achado()], ['https://www.exemplo.com.br/rival']));
    c.estado.falhaAoGravar = Object.assign(new Error('violação'), { code: '23514' });
    const resultado = await avancar(c);
    assert.equal(resultado.ok && resultado.value.falhas, 1);
    assert.deepEqual(c.estado.encerramentos, [{ estado: 'falhou', erro: 'interno' }]);
    assert.deepEqual(c.estado.usosNoEncerramento, [{ buscas: 2, tokensEntrada: 1000, tokensSaida: 500 }]);

    const transitoria = montar(() => resposta([], []));
    transitoria.estado.falhaAoGravar = Object.assign(new Error('rede'), { code: '08006' });
    await avancar(transitoria);
    assert.deepEqual(transitoria.estado.encerramentos, []);
  });
});

describe('pesquisadorService: auditoria só com contagens', () => {
  it('registra market.pesquisa.avancar sem texto de achado, URL ou briefing', async () => {
    const c = montar(() => resposta([achado()], ['https://www.exemplo.com.br/rival']));
    await avancar(c);
    const evento = c.auditoria.find((e) => e.action === 'market.pesquisa.avancar')!;
    assert.equal(evento.actorType, 'worker');
    assert.equal(evento.organizationId, ORG);
    const texto = JSON.stringify(evento);
    for (const proibido of ['Padaria', 'exemplo.com.br', 'artesanal', PRIVADO]) assert.equal(texto.includes(proibido), false, proibido);
    for (const valor of Object.values(evento.metadata ?? {})) assert.notEqual(typeof valor, 'object');
  });
});

describe('pesquisadorService: leitura e arquivamento', () => {
  const escopo = { organizationId: ORG, clientId: CLI, papelDeQuemAge: 'operator' as const };

  it('listar valida o escopo; arquivar exige papel e id válido', async () => {
    const c = montar(() => resposta([], []));
    const invalida = await c.servico.listarAchados({ organizationId: 'x', clientId: CLI });
    assert.equal(!invalida.ok && invalida.error.code, 'validation');
    const lida = await c.servico.listarAchados({ organizationId: ORG, clientId: CLI });
    assert.ok(lida.ok);
    if (lida.ok) {
      assert.equal(lida.value.pesquisaLigada, true);
      assert.deepEqual(lida.value.achados, []);
    }
    const leitor = await c.servico.arquivarAchado({ ...escopo, papelDeQuemAge: 'viewer', achadoId: RUN }, ATOR);
    assert.equal(!leitor.ok && leitor.error.code, 'forbidden');
    const semId = await c.servico.arquivarAchado({ ...escopo, achadoId: 'nao-uuid' }, ATOR);
    assert.equal(!semId.ok && semId.error.code, 'validation');
    const ausente = await c.servico.arquivarAchado({ ...escopo, achadoId: RUN }, ATOR);
    assert.equal(!ausente.ok && ausente.error.code, 'not_found');
  });
});

describe('pesquisadorService: sinais coletados', () => {
  it('manda os sinais ao modelo em ordem cronológica e tira o nome da marca da consulta', async () => {
    const c = montar(() => resposta([], []), {
      coletor: coletorCom([noticia({ url: 'https://news.google.com/rss/articles/NOVA', publicadoEm: '2026-11-01' }), noticia({ url: 'https://news.google.com/rss/articles/VELHA', publicadoEm: '2026-03-01' })]),
    });
    await avancar(c);
    const enviados = (c.pedidos[0]?.dados as { noticias_coletadas?: { data: string }[] }).noticias_coletadas;
    assert.deepEqual(enviados?.map((item) => item.data), ['2026-03-01', '2026-11-01']);
    assert.match(String(c.pedidos[0]?.instrucaoFinal), /noticias_coletadas/);
  });

  it('entrega à porta as URLs dos sinais como fontes de apoio da fase 2, para a lente valer sem busca nativa', async () => {
    const c = montar(() => resposta([], []), {
      coletor: coletorCom([noticia({ url: 'https://news.google.com/rss/articles/NOVA', publicadoEm: '2026-11-01' })]),
    });
    await avancar(c);
    const apoio = c.pedidos[0]?.buscaNaWeb?.fontesDeApoio;
    assert.equal(apoio?.length, 1);
    assert.equal(apoio?.[0]?.url.includes('NOVA'), true);
  });

  it('achado que cita um sinal é ancorado, ganha a data e a nota do veículo, não do Google Notícias', async () => {
    const url = 'https://news.google.com/rss/articles/AAA';
    const c = montar(() => resposta([achado({ fonte_url: url, publicado_em: '2020-01-01', fonte_nome: 'Exame' })], []), { coletor: coletorCom([noticia({ url, dominio: 'exame.com', publicadoEm: '2026-08-10' })]) });
    await avancar(c);
    const [gravado] = c.estado.gravadas[0]!.achados;
    assert.equal(gravado?.publicadoEm, '2026-08-10');
    assert.equal(gravado?.fonteDominio, 'exame.com');
    assert.equal(gravado?.classeDaFonte, 'imprensa');
    assert.equal(gravado?.nota, 'C');
  });

  it('se o fornecedor também consultou a URL do sinal, a nota do veículo vale (B para imprensa com data)', async () => {
    const url = 'https://news.google.com/rss/articles/AAA';
    const c = montar(() => resposta([achado({ fonte_url: url, fonte_nome: 'Exame' })], [url]), { coletor: coletorCom([noticia({ url, dominio: 'exame.com', publicadoEm: '2026-08-10' })]) });
    await avancar(c);
    assert.equal(c.estado.gravadas[0]?.achados[0]?.nota, 'B');
  });

  it('sem sinais e sem busca realizada a lente continua falhando; com sinais e sem busca nativa ela vale', async () => {
    const semNada = montar(() => resposta([], [], { buscas: 0 }), { coletor: coletorCom([]) });
    await avancar(semNada);
    assert.equal(semNada.estado.gravadas[0]?.codigoDaFalha, 'sem_busca_realizada');
    const url = 'https://news.google.com/rss/articles/AAA';
    const comSinais = montar(() => resposta([achado({ fonte_url: url })], [], { buscas: 0 }), { coletor: coletorCom([noticia({ url })]) });
    await avancar(comSinais);
    assert.equal(comSinais.estado.gravadas[0]?.falhou, false);
    assert.equal(comSinais.estado.gravadas[0]?.achados.length, 1);
  });

  it('achado que cita URL fora das fontes e dos sinais continua descartado', async () => {
    const c = montar(() => resposta([achado({ fonte_url: 'https://inventada.com.br/x' })], ['https://exemplo.com.br/a']), { coletor: coletorCom([noticia()]) });
    await avancar(c);
    assert.equal(c.estado.gravadas[0]?.achados.length, 0);
    assert.equal(c.estado.gravadas[0]?.descartadosSemFonte, 1);
  });

  it('página de hashtag agregada do Instagram é aceita; perfil do Instagram continua barrado', async () => {
    const tag = 'https://www.instagram.com/explore/tags/mercadopet';
    const social: Sinal = { origem: 'social', url: tag, titulo: 'Instagram #mercadopet: 5 posts', dominio: 'instagram.com', publicadoEm: '2026-11-20' };
    const c = montar(() => resposta([achado({ tipo: 'posicionamento', fonte_url: tag, fonte_nome: 'Instagram' }), achado({ fonte_url: 'https://www.instagram.com/padariarival/' })], []), { coletor: coletorCom([social]) });
    await avancar(c);
    const urls = c.estado.gravadas[0]!.achados.map((a) => a.fonteUrl);
    assert.deepEqual(urls, [tag]);
    assert.equal(c.estado.gravadas[0]?.achados[0]?.classeDaFonte, 'aberta');
  });

  it('coletor que lança ou devolve falha não derruba a lente e a falha é avisada', async () => {
    const avisos: string[] = [];
    const quebrado: ColetorDeSinais = { coletar: async () => { throw new Error('boom'); } };
    const c = montar(() => resposta([achado()], ['https://www.exemplo.com.br/rival']), { coletor: quebrado });
    const servico = createPesquisadorService({
      repositorio: criarRepositorio(c.estado),
      executor: { executar: async () => resposta([achado()], ['https://www.exemplo.com.br/rival']) as never },
      audit: { record: async () => undefined } as never,
      coletor: quebrado,
      relogio: () => AGORA,
      avisar: (evento) => void avisos.push(evento),
    });
    await servico.avancarPesquisa({ limite: 5, passosPorExecucao: 1 }, WORKER);
    assert.equal(c.estado.gravadas.length, 1);
    assert.equal(c.estado.gravadas[0]?.falhou, false);
    assert.ok(avisos.includes('market.pesquisa.coleta'));
  });
});
