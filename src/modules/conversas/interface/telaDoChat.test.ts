import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import {
  acaoNaTela,
  alternarSelecao,
  compositorNaTela,
  erroDaResposta,
  estadoInicial,
  filtrarOpcoes,
  impactoNaTela,
  lerEvento,
  opcoesDeClientes,
  painelAberto,
  painelDoAgente,
  reduzir,
  separarLinhas,
  teclaEnvia,
  type AcaoBruta,
  type EstadoDaTela,
  type MensagemBruta,
} from './telaDoChat.ts';

const AGORA = new Date('2026-12-03T12:00:00Z');

function acao(extra: Partial<AcaoBruta> = {}): AcaoBruta {
  return {
    id: 'a1',
    clienteId: 'c1',
    ferramenta: 'ajustar_orcamento',
    classe: 'reversivel_dentro_do_teto',
    previa: {
      clienteId: 'c1',
      titulo: 'Aumentar orçamento',
      alvo: 'Campanha Y',
      mudancas: [{ campo: 'Orçamento diário', antes: null, depois: 'R$ 110,00' }],
      impactoFinanceiro: { moeda: 'BRL', antesPorDia: 100, depoisPorDia: 110 },
      avisos: [],
      validadaNaPlataforma: true,
    podeAumentarGasto: true,
    },
    estado: 'pendente',
    automatica: false,
    desfecho: null,
    criadaEm: '2026-12-03T11:00:00Z',
    venceEm: '2026-12-03T13:00:00Z',
    ...extra,
  };
}

function mensagem(id: string, papel: MensagemBruta['papel'] = 'assistente', extra: Partial<MensagemBruta> = {}): MensagemBruta {
  return { id, papel, texto: 'oi', ferramentas: [], criadaEm: '2026-12-03T11:00:00Z', ...extra };
}

function inicial(podeAlterarContas = true, acoes: readonly AcaoBruta[] = []): EstadoDaTela {
  return estadoInicial({ conversaId: 'conv', mensagens: [], acoes, podeAlterarContas, agora: AGORA });
}

describe('leitor de NDJSON', () => {
  it('junta pedaços partidos no meio da linha', () => {
    const primeiro = separarLinhas('', '{"tipo":"erro","mens');
    assert.deepEqual(primeiro.linhas, []);
    const segundo = separarLinhas(primeiro.resto, 'agem":"x"}\n{"tipo":"erro","mensagem":"y"}\n{"tipo"');
    assert.equal(segundo.linhas.length, 2);
    assert.equal(segundo.resto, '{"tipo"');
  });

  it('ignora linhas vazias e CRLF', () => {
    assert.deepEqual(separarLinhas('', 'a\r\n\r\nb\n').linhas, ['a', 'b']);
  });

  it('descarta linha inválida e tipo desconhecido', () => {
    assert.equal(lerEvento('não é json'), null);
    assert.equal(lerEvento('{"tipo":"outro"}'), null);
    assert.equal(lerEvento('{"tipo":"resposta"}'), null);
    assert.deepEqual(lerEvento('{"tipo":"erro","mensagem":"falhou"}'), { tipo: 'erro', mensagem: 'falhou' });
  });
});

describe('erros HTTP', () => {
  it('prefere a mensagem do servidor', () => {
    assert.equal(erroDaResposta(429, { erro: 'Calma' }), 'Calma');
  });
  it('tem texto para cada status conhecido', () => {
    for (const status of [400, 401, 403, 404, 409, 429]) assert.notEqual(erroDaResposta(status, null), erroDaResposta(500, null));
  });
});

describe('ação na tela', () => {
  it('calcula diferença e projeção de 30 dias', () => {
    const impacto = impactoNaTela({ moeda: 'BRL', antesPorDia: 100, depoisPorDia: 110 });
    assert.match(impacto!.diferenca!, /10,00/);
    assert.match(impacto!.projecaoDoMes!, /300,00.*30 dias/);
  });

  it('sem valor antes não calcula diferença', () => {
    const impacto = impactoNaTela({ moeda: 'BRL', antesPorDia: null, depoisPorDia: 50 });
    assert.equal(impacto!.diferenca, null);
    assert.equal(impacto!.antes, 'sem valor');
  });

  it('moeda inválida não quebra', () => {
    assert.doesNotThrow(() => impactoNaTela({ moeda: 'xx', antesPorDia: 1, depoisPorDia: 2 }));
  });

  it('papel sem permissão não confirma mas pode recusar', () => {
    const vista = acaoNaTela(acao(), false, AGORA);
    assert.equal(vista.podeConfirmar, false);
    assert.equal(vista.podeRecusar, true);
    assert.ok(vista.avisoDePapel);
  });

  it('ação vencida não confirma', () => {
    const vista = acaoNaTela(acao({ venceEm: '2026-12-03T11:30:00Z' }), true, AGORA);
    assert.equal(vista.podeConfirmar, false);
    assert.match(vista.vencimento, /^Venceu em/);
  });

  it('avisa quando não foi validada e quando está executando', () => {
    const vista = acaoNaTela(acao({ estado: 'executando', previa: { ...acao().previa, validadaNaPlataforma: false } }), true, AGORA);
    assert.ok(vista.avisoNaoValidada);
    assert.match(vista.avisoDeResultado!, /Resultado desconhecido/);
  });

  it('marca ação automática', () => {
    assert.equal(acaoNaTela(acao({ automatica: true, estado: 'executada' }), true, AGORA).rotuloAutomatica, 'Aplicada no modo automático');
  });
});

describe('reducer do turno', () => {
  it('abre o diálogo para ação pendente ao abrir a conversa', () => {
    assert.equal(inicial(true, [acao()]).dialogo, 'a1');
    assert.equal(inicial(false, [acao()]).dialogo, null);
  });

  it('segue o turno até a resposta', () => {
    let estado = reduzir(inicial(), { tipo: 'enviar', texto: 'oi' });
    assert.equal(estado.enviando, true);
    estado = reduzir(estado, { tipo: 'evento', agora: AGORA, evento: { tipo: 'ferramenta_iniciada', nome: 'brain', titulo: 'Consultando o Brain' } });
    assert.equal(estado.atividade, 'Consultando o Brain…');
    estado = reduzir(estado, { tipo: 'evento', agora: AGORA, evento: { tipo: 'acao', acao: acao() } });
    assert.equal(estado.dialogo, 'a1');
    estado = reduzir(estado, { tipo: 'evento', agora: AGORA, evento: { tipo: 'resposta', mensagem: mensagem('m1') } });
    assert.equal(estado.enviando, false);
    assert.equal(estado.mensagens.length, 1);
    estado = reduzir(estado, { tipo: 'fim' });
    assert.equal(estado.erro, null);
  });

  it('depois de refresh a tela passa a mostrar a ação como o servidor a tem', () => {
    let estado = inicial(true, [acao()]);
    assert.equal(estado.dialogo, 'a1');
    const servidor = inicial(true, [acao({ estado: 'expirada' })]);
    estado = reduzir(estado, { tipo: 'sincronizar', servidor });
    assert.equal(estado.acoes[0]?.id, 'a1');
    assert.equal(estado.acoes[0]?.podeConfirmar, false);
    assert.equal(estado.dialogo, null);
  });

  it('não sobrescreve a tela enquanto um turno está em andamento', () => {
    const enviando = reduzir(inicial(), { tipo: 'enviar', texto: 'oi' });
    assert.equal(reduzir(enviando, { tipo: 'sincronizar', servidor: inicial(true, [acao()]) }).acoes.length, 0);
  });

  it('depois que o servidor gravou a mensagem, o erro não oferece reenviar o texto', () => {
    let estado = reduzir(inicial(), { tipo: 'enviar', texto: 'oi' });
    estado = reduzir(estado, { tipo: 'evento', agora: AGORA, evento: { tipo: 'mensagem_do_usuario', mensagem: mensagem('u1', 'usuario') } });
    assert.equal(estado.ultimoTexto, null);
  });

  it('fim sem resposta vira erro', () => {
    const estado = reduzir(reduzir(inicial(), { tipo: 'enviar', texto: 'oi' }), { tipo: 'fim' });
    assert.ok(estado.erro);
    assert.equal(estado.ultimoTexto, 'oi');
  });

  it('não duplica mensagem repetida', () => {
    const evento = { tipo: 'resposta', mensagem: mensagem('m1') } as const;
    let estado = reduzir(inicial(), { tipo: 'evento', agora: AGORA, evento });
    estado = reduzir(estado, { tipo: 'evento', agora: AGORA, evento });
    assert.equal(estado.mensagens.length, 1);
  });

  it('decisão atualiza o cartão, acrescenta o registro e fecha o diálogo', () => {
    let estado = inicial(true, [acao()]);
    estado = reduzir(estado, { tipo: 'decisao_iniciada', acaoId: 'a1' });
    assert.equal(estado.acaoEmDecisao, 'a1');
    estado = reduzir(estado, { tipo: 'decidida', acao: acao({ estado: 'executada' }), registro: mensagem('r1', 'registro'), agora: AGORA });
    assert.equal(estado.acoes[0]?.estado, 'executada');
    assert.equal(estado.mensagens[0]?.papel, 'registro');
    assert.equal(estado.dialogo, null);
    assert.equal(estado.acaoEmDecisao, null);
  });

  it('liga o cartão à mensagem pelo acaoId das ferramentas', () => {
    const estado = reduzir(inicial(true, [acao()]), {
      tipo: 'evento',
      agora: AGORA,
      evento: { tipo: 'resposta', mensagem: mensagem('m1', 'assistente', { ferramentas: [{ nome: 'x', titulo: 'X', desfecho: 'aguardando_confirmacao', acaoId: 'a1' }] }) },
    });
    assert.deepEqual(estado.mensagens[0]?.acaoIds, ['a1']);
    assert.equal(estado.mensagens[0]?.resumoDasFerramentas, 'Ferramentas usadas (1)');
  });
});

describe('compositor', () => {
  it('mostra o contador perto do limite e bloqueia acima', () => {
    assert.equal(compositorNaTela('oi', false).mostrarContador, false);
    assert.equal(compositorNaTela('a'.repeat(7_000), false).mostrarContador, true);
    assert.equal(compositorNaTela('a'.repeat(8_001), false).podeEnviar, false);
  });
  it('não envia vazio nem durante o turno', () => {
    assert.equal(compositorNaTela('   ', false).podeEnviar, false);
    assert.equal(compositorNaTela('oi', true).podeEnviar, false);
    assert.equal(compositorNaTela('oi', false).podeEnviar, true);
  });
  it('Enter envia, Shift+Enter e composição não', () => {
    assert.equal(teclaEnvia({ key: 'Enter', shiftKey: false, isComposing: false }), true);
    assert.equal(teclaEnvia({ key: 'Enter', shiftKey: true, isComposing: false }), false);
    assert.equal(teclaEnvia({ key: 'Enter', shiftKey: false, isComposing: true }), false);
  });
});

describe('clientes em foco', () => {
  const clientes = [
    { id: '1', name: 'Zeta', status: 'active' },
    { id: '2', name: 'Água Viva', status: 'active' },
    { id: '3', name: 'Pausado', status: 'paused' },
  ];
  it('filtra por escopo e status e ordena', () => {
    assert.deepEqual(opcoesDeClientes(clientes, null).map((o) => o.id), ['2', '1']);
    assert.deepEqual(opcoesDeClientes(clientes, ['1', '3']).map((o) => o.id), ['1']);
    assert.deepEqual(opcoesDeClientes(clientes, null, ['3']).map((o) => o.id), ['2', '3', '1']);
  });
  it('busca sem acento e alterna seleção', () => {
    assert.deepEqual(filtrarOpcoes(opcoesDeClientes(clientes, null), 'agua').map((o) => o.id), ['2']);
    assert.deepEqual(alternarSelecao(['1'], '2'), ['1', '2']);
    assert.deepEqual(alternarSelecao(['1', '2'], '1'), ['2']);
  });
});

describe('painel do agente', () => {
  const catalogo = { total: 3, alteramConta: 1, grupos: [], especialistas: [] };
  it('só admin altera o modo e ligar pede confirmação', () => {
    const painel = painelDoAgente({ catalogo, modoAutomatico: false, podeAdministrar: true });
    assert.equal(painel.podeAlterarModo, true);
    assert.equal(painel.pedeConfirmacao, true);
    assert.equal(painel.proximoValor, 'sim');
    assert.equal(painelDoAgente({ catalogo, modoAutomatico: false, podeAdministrar: false }).podeAlterarModo, false);
  });
  it('desligar não pede confirmação', () => {
    const painel = painelDoAgente({ catalogo, modoAutomatico: true, podeAdministrar: true });
    assert.equal(painel.pedeConfirmacao, false);
    assert.equal(painel.proximoValor, 'nao');
    assert.match(painel.textoDoModo, /Modo automático/);
  });
  it('painel segue o padrão da largura até o usuário escolher', () => {
    assert.equal(painelAberto(null, true, true), true);
    assert.equal(painelAberto(null, false, true), false);
    assert.equal(painelAberto(true, false, true), true);
  });
});
