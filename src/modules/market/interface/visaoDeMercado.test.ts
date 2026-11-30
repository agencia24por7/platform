import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import '../../../shared/testing/registrarAlias.mjs';
import type { AchadoDoDossie, ExecucaoDePesquisa } from '../infrastructure/mercadoSql.ts';
import { AVISO_DE_DOSSIE_AUSENTE, DESCRICAO_DO_DOSSIE, AVISO_DE_RECORTE_DE_CLIENTES, LIMITE_DA_PESQUISA, hrefSeguro, situacaoDoAchado, visaoDeMercado } from './visaoDeMercado.ts';

const HOJE = '2026-11-28';

const achado = (extra: Partial<AchadoDoDossie> = {}): AchadoDoDossie => ({
  id: '11111111-1111-4111-8111-111111111111',
  runId: '33333333-3333-4333-8333-333333333333',
  lente: 'setor',
  nivel: 'macro',
  tipo: 'tamanho',
  entidade: null,
  titulo: 'Setor cresce',
  resumo: 'Crescimento anual.',
  trecho: 'trecho',
  fonteUrl: 'https://www.ibge.gov.br/pagina?x=1',
  fonteNome: 'IBGE',
  fonteDominio: 'ibge.gov.br',
  classeDaFonte: 'oficial',
  publicadoEm: '2026-10-01',
  observadoEm: '2026-11-20',
  validoAte: '2026-12-20',
  nota: 'A',
  ...extra,
});

const execucao = (extra: Partial<ExecucaoDePesquisa> = {}): ExecucaoDePesquisa => ({
  id: '33333333-3333-4333-8333-333333333333',
  organizationId: '11111111-1111-4111-8111-111111111111',
  clientId: '22222222-2222-4222-8222-222222222222',
  versao: 2,
  estado: 'concluida',
  lentes: ['cliente', 'setor'],
  lentesConcluidas: ['cliente', 'setor'],
  lentesComFalha: [],
  buscas: 4,
  achados: 7,
  descartadosSemFonte: 2,
  descartadosPessoa: 1,
  descartadosInvalidos: 3,
  tokensEntrada: 1,
  tokensSaida: 1,
  criadaEm: new Date(),
  iniciadaEm: null,
  concluidaEm: null,
  erro: null,
  erroDeLente: null,
  ...extra,
});

const base = { achados: [achado()], ultimaExecucao: null, pesquisaLigada: true, podeOperar: true, hoje: HOJE };

describe('visão da seção Mercado', () => {
  it('agrupa por nível e lente, na ordem micro, meso, macro, sem grupos vazios', () => {
    const visao = visaoDeMercado({
      ...base,
      achados: [achado(), achado({ id: '2', lente: 'cliente', nivel: 'micro' }), achado({ id: '3', lente: 'regulacao', nivel: 'macro' })],
    });
    assert.deepEqual(visao.grupos.map((g) => [g.nivel, g.lentes.map((l) => l.lente)]), [
      ['micro', ['cliente']],
      ['macro', ['setor', 'regulacao']],
    ]);
  });

  it('mostra fonte com nome, domínio e link seguro, nota com texto e validade', () => {
    const [item] = visaoDeMercado(base).grupos[0]!.lentes[0]!.achados;
    assert.equal(item?.fonteNome, 'IBGE');
    assert.equal(item?.fonteDominio, 'ibge.gov.br');
    assert.equal(item?.fonteHref, 'https://www.ibge.gov.br/pagina?x=1');
    assert.match(item?.nota ?? '', /^Nota A: /);
    assert.match(item?.janela ?? '', /vale até 20\/12\/2026/);
    assert.equal(item?.situacao.chave, 'vigente');
  });

  it('só gera link para https sem credencial', () => {
    assert.equal(hrefSeguro('javascript:alert(1)'), null);
    assert.equal(hrefSeguro('http://exemplo.com'), null);
    assert.equal(hrefSeguro('https://u:p@exemplo.com'), null);
    assert.equal(hrefSeguro('nao é url'), null);
  });

  it('situação: vigente, vence em breve (7 dias), vencido', () => {
    assert.equal(situacaoDoAchado('2026-12-05', HOJE), 'vence_em_breve');
    assert.equal(situacaoDoAchado('2026-11-28', HOJE), 'vence_em_breve');
    assert.equal(situacaoDoAchado('2026-11-27', HOJE), 'vencido');
    assert.equal(situacaoDoAchado('2026-12-06', HOJE), 'vigente');
  });

  it('sem achado vigente avisa dossiê ausente ou vencido; com vigente não', () => {
    assert.equal(visaoDeMercado({ ...base, achados: [] }).aviso, AVISO_DE_DOSSIE_AUSENTE);
    assert.equal(visaoDeMercado({ ...base, achados: [achado({ validoAte: '2026-11-01' })] }).aviso, AVISO_DE_DOSSIE_AUSENTE);
    assert.equal(visaoDeMercado(base).aviso, null);
  });

  it('traz o aviso fixo de conteúdo não confiável e o limite do filtro de pessoa', () => {
    const visao = visaoDeMercado(base);
    assert.match(visao.avisoDeConteudo, /não confiável/);
    assert.equal(visao.limite, LIMITE_DA_PESQUISA);
    assert.match(visao.limite, /sem @ não é detectável/);
  });

  it('pesquisa aparecendo desligada para quem tem recorte de clientes explica a limitação em vez de mandar ligar', () => {
    const v = visaoDeMercado({ ...base, pesquisaLigada: false, comRecorteDeClientes: true });
    assert.equal(v.pesquisa.motivoDesabilitado, AVISO_DE_RECORTE_DE_CLIENTES);
    assert.match(AVISO_DE_RECORTE_DE_CLIENTES, /acesso é restrito a alguns clientes/);
    assert.match(visaoDeMercado({ ...base, pesquisaLigada: false }).pesquisa.motivoDesabilitado ?? '', /pode ligá-la/);
  });

  it('botão: viewer não vê; operator vê; desligada ou run ativo desabilita com motivo', () => {
    assert.equal(visaoDeMercado({ ...base, podeOperar: false }).pesquisa.exibir, false);
    assert.equal(visaoDeMercado({ ...base, podeOperar: false }).podeArquivar, false);
    const ok = visaoDeMercado(base);
    assert.equal(ok.pesquisa.exibir && ok.pesquisa.habilitado, true);
    assert.equal(ok.pesquisa.lentes.length, 6);
    const desligada = visaoDeMercado({ ...base, pesquisaLigada: false });
    assert.equal(desligada.pesquisa.habilitado, false);
    assert.match(desligada.pesquisa.motivoDesabilitado ?? '', /desligada/);
    for (const estado of ['pendente', 'em_andamento'] as const) {
      const ativa = visaoDeMercado({ ...base, ultimaExecucao: execucao({ estado }) });
      assert.equal(ativa.pesquisa.habilitado, false);
      assert.equal(ativa.execucao?.ativa, true);
    }
  });

  it('estado do último run com texto, ícone e contagens; parcial traz o erro em português', () => {
    const concluida = visaoDeMercado({ ...base, ultimaExecucao: execucao() }).execucao;
    assert.equal(concluida?.estado.rotulo, 'Concluída');
    assert.equal(concluida?.estado.icone, 'check');
    assert.deepEqual(concluida?.contagens, [
      { rotulo: 'Achados', valor: 7 },
      { rotulo: 'Descartados sem fonte', valor: 2 },
      { rotulo: 'Descartados por pessoa', valor: 1 },
      { rotulo: 'Descartados inválidos', valor: 3 },
    ]);
    assert.equal(concluida?.mensagemDoErro, null);
    const parcial = visaoDeMercado({ ...base, ultimaExecucao: execucao({ estado: 'parcial', erro: 'teto_de_buscas', lentesConcluidas: ['cliente'] }) }).execucao;
    assert.equal(parcial?.estado.rotulo, 'Parcial');
    assert.equal(parcial?.mensagemDoErro, 'O teto de buscas por dossiê foi atingido.');
    assert.match(parcial?.lentes ?? '', /1 de 2/);
    const semFonte = visaoDeMercado({ ...base, ultimaExecucao: execucao({ estado: 'falhou', erro: 'sem_fonte_verificavel' }) }).execucao;
    assert.match(semFonte?.mensagemDoErro ?? '', /nenhuma fonte verificável/);
    const falhou = visaoDeMercado({ ...base, ultimaExecucao: execucao({ estado: 'falhou', erro: 'codigo_novo' }) }).execucao;
    assert.equal(falhou?.estado.icone, 'bloqueio');
    assert.match(falhou?.mensagemDoErro ?? '', /terminou com erro/);
  });

  it('texto da tela diz que o achado vale pelo prazo configurado, não por "no máximo 90 dias"', () => {
    const { descricao } = visaoDeMercado(base);
    assert.equal(descricao, DESCRICAO_DO_DOSSIE);
    assert.match(descricao, /pelo prazo configurado \(padrão 30 dias, no máximo 90\)/);
    assert.equal(/por no máximo 90 dias/.test(descricao), false);
  });

  it('lente com falha aparece pelo nome com o motivo curto em português da última falha, também com a execução em andamento', () => {
    for (const [codigo, trecho] of [
      ['sem_busca_realizada', /sem pesquisar na web/],
      ['saida_truncada', /cortada por tamanho/],
      ['tempo_esgotado', /passou do tempo máximo/],
      ['sem_fonte_verificavel', /nenhuma fonte verificável/],
    ] as const) {
      const visao = visaoDeMercado({ ...base, ultimaExecucao: execucao({ estado: 'em_andamento', lentesComFalha: ['cliente'], erroDeLente: codigo }) }).execucao;
      assert.deepEqual(visao?.lentesComFalha, ['Oferta da categoria']);
      assert.match(visao?.motivoDaUltimaFalha ?? '', trecho);
    }
    const sem = visaoDeMercado({ ...base, ultimaExecucao: execucao() }).execucao;
    assert.deepEqual(sem?.lentesComFalha, []);
    assert.equal(sem?.motivoDaUltimaFalha, null);
    const semCodigo = visaoDeMercado({ ...base, ultimaExecucao: execucao({ lentesComFalha: ['setor'], erroDeLente: null }) }).execucao;
    assert.match(semCodigo?.motivoDaUltimaFalha ?? '', /lentes falharam/);
  });
});
