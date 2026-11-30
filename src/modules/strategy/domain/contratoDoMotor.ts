export type EtapaDoContrato = 'ler_brain' | 'redigir' | 'comite' | 'ajustar' | 'gates' | 'fim';

export type ContratoDaEtapa = {
  readonly etapa: EtapaDoContrato;
  readonly responsavel: string;
  readonly recebe: readonly string[];
  readonly entrega: readonly string[];
  readonly passaPara: EtapaDoContrato | null;
  readonly gravaEm: string;
};

export const CONTRATOS_DO_MOTOR: readonly ContratoDaEtapa[] = [
  {
    etapa: 'ler_brain',
    responsavel: 'leitor do Brain',
    recebe: ['execução com cliente e pedido'],
    entrega: ['pacote de leitura com entradas e hashes'],
    passaPara: 'redigir',
    gravaEm: 'nada; o pacote é relido nas etapas seguintes',
  },
  {
    etapa: 'redigir',
    responsavel: 'agente de plano (tarefa strategy_plan)',
    recebe: ['pacote do Brain', 'intenção sanitizada', 'problemas da tentativa anterior em corrigir'],
    entrega: ['versão em rascunho com plano válido pelo esquema, sem dado pessoal e com referências conferidas'],
    passaPara: 'comite',
    gravaEm: 'core.strategy_plan_versions',
  },
  {
    etapa: 'comite',
    responsavel: 'comitês convocados (tarefa comite_<chave>) e mesa de cada comitê',
    recebe: ['versão em rascunho', 'pacote do Brain', 'comitês ligados da organização'],
    entrega: ['parecer de cada membro', 'mesas 1 e 2 conferidas', 'um evento parecer por comitê com a cota de pontos'],
    passaPara: 'ajustar',
    gravaEm: 'core.strategy_plan_deliberations e evento parecer',
  },
  {
    etapa: 'ajustar',
    responsavel: 'juiz (tarefa juiz) e agente de plano (tarefa strategy_plan)',
    recebe: ['pareceres da raiz da cadeia', 'pendências obrigatórias', 'falhas do Gate quando houver'],
    entrega: ['veredito do juiz', 'respostas a todos os pontos', 'versão ajustada com evento ajuste'],
    passaPara: 'gates',
    gravaEm: 'evento veredito_juiz e nova versão em rascunho com evento ajuste',
  },
  {
    etapa: 'gates',
    responsavel: 'gates determinísticos e gate de modelo (tarefa gate)',
    recebe: ['versão ajustada', 'pareceres', 'ajuste', 'veredito do juiz', 'limites do cliente'],
    entrega: ['evento gate aprovado ou reprovado, com checagens e locais'],
    passaPara: 'fim',
    gravaEm: 'evento gate',
  },
  {
    etapa: 'fim',
    responsavel: 'motor',
    recebe: ['gate aprovado'],
    entrega: ['execução concluída com versão em rascunho na tela'],
    passaPara: null,
    gravaEm: 'core.strategy_plan_runs',
  },
];

export type DiagnosticoDaFalha = {
  readonly classe: string;
  readonly onde: string;
  readonly porque: string;
  readonly comoCorrigir: string;
};

type RegraDeDiagnostico = {
  readonly casa: RegExp;
  readonly classe: string;
  readonly porque: string;
  readonly comoCorrigir: string;
};

const REGRAS: readonly RegraDeDiagnostico[] = [
  {
    casa: /mesa_invalida/,
    classe: 'mesa_do_comite_invalida',
    porque: 'a mesa do comitê citou membro, rodada ou ponto que não existe nos pareceres dos membros',
    comoCorrigir: 'ler os problemas (mesa:<código>:<detalhe>); se for ponto_desconhecido, conferir a instrução da mesa e os ids em dados.pareceres',
  },
  {
    casa: /esquema:|saida_invalida:esquema/,
    classe: 'saida_fora_do_esquema',
    porque: 'a resposta do modelo violou o esquema zod no caminho informado',
    comoCorrigir: 'ler o caminho e o tipo em problemas; ajustar a instrução da tarefa ou relaxar o esquema enviado ao fornecedor, mantendo o zod completo na validação',
  },
  {
    casa: /saida:truncada/,
    classe: 'saida_truncada',
    porque: 'o modelo parou por tamanho antes de fechar o JSON',
    comoCorrigir: 'conferir tokensDeSaida contra tetoDeSaida na telemetria; reduzir a saída pedida ou subir o teto da tarefa',
  },
  {
    casa: /juiz_acima_do_teto|ajuste_acima_do_teto/,
    classe: 'teto_de_pontos',
    porque: 'mais pontos de comitê do que o juiz ou o ajuste aceitam',
    comoCorrigir: 'conferir a cota por comitê (domain/comite/cota.ts) e se a configuração dos comitês mudou no meio da etapa',
  },
  {
    casa: /dado_pessoal/,
    classe: 'dado_pessoal_na_saida',
    porque: 'a saída do modelo trouxe dado pessoal e foi barrada antes de gravar',
    comoCorrigir: 'revisar a instrução e o pacote enviado; nunca gravar a saída recusada',
  },
  {
    casa: /referencias_invalidas|urn_fora_do_pacote/,
    classe: 'referencia_fora_do_pacote',
    porque: 'o plano cita entrada do Brain que não está no pacote lido',
    comoCorrigir: 'conferir o pacote da chamada e os códigos curtos de referência',
  },
  {
    casa: /rascunho_fora_da_integridade|plano_fora_do_esquema|plano_ajustado_fora|plano_corrigido_fora/,
    classe: 'plano_inconsistente',
    porque: 'o plano montado viola o esquema ou a integridade entre seções',
    comoCorrigir: 'ler os problemas com o caminho da seção e repetir só a seção citada; se citar a_confirmar em campo que a API verifica e que não é marcado como dado_externo_ao_plano no catálogo, o valor falta no plano: corrigir a instrução ou o catálogo',
  },
  {
    casa: /juiz_|ajuste_|respostas_do_grupo|ponto_a_aplicar/,
    classe: 'ajuste_incoerente',
    porque: 'o ajuste não respondeu a todos os pontos ou contrariou o veredito do juiz',
    comoCorrigir: 'comparar os pontos esperados com as respostas dadas informadas no motivo',
  },
  {
    casa: /configuracao_dos_comites_indisponivel|brain_indisponivel/,
    classe: 'dependencia_indisponivel',
    porque: 'uma dependência interna não respondeu',
    comoCorrigir: 'conferir o banco e o leitor do Brain; a repetição da etapa tende a resolver',
  },
  {
    casa: /^ia_nao_configurada|nao_configurada/,
    classe: 'ia_sem_configuracao',
    porque: 'a tarefa não tem modelo ou chave configurados',
    comoCorrigir: 'configurar o modelo da tarefa na Config da IA; repetir não resolve',
  },
  {
    casa: /^ia_limite|limite_atingido/,
    classe: 'teto_de_uso_da_organizacao',
    porque: 'o teto diário de tokens ou de chamadas da organização foi atingido; cada chamada reserva tokens antes de rodar e a falha também consome a reserva',
    comoCorrigir: 'ver o uso do dia na Config da IA (tokens e chamadas), aguardar a virada do dia ou subir o limite da organização; se um só plano gastou o dia, reduzir tentativas ou o pacote por chamada',
  },
  {
    casa: /^ia_tempo|tempo_esgotado/,
    classe: 'tempo_esgotado',
    porque: 'a chamada passou do tempo máximo da tarefa',
    comoCorrigir: 'conferir a duração das chamadas na telemetria e o tempo máximo da tarefa',
  },
  {
    casa: /ia_excecao_interna/,
    classe: 'bug_interno_no_executor',
    porque: 'o executor de IA lançou erro de programação, não falha do fornecedor',
    comoCorrigir: 'procurar o TypeError ou RangeError no log do app pelo requestId da execução; corrigir o código, repetir não resolve',
  },
  {
    casa: /^ia_falha|falha_do_fornecedor|ia_excecao/,
    classe: 'falha_do_fornecedor',
    porque: 'o fornecedor de modelo recusou ou não respondeu',
    comoCorrigir: 'ler o código do fornecedor na telemetria; repetir só se for transitório',
  },
];

const SEGMENTO_SEGURO_DA_RODADA = /^(divergencia|membro|reageA|esperada\d)$/;

export function detalheSeguroDaMesa(detalhe: string): string {
  const [inicio = '', segundo = ''] = detalhe.split(':');
  if (/^rodada\d$/.test(inicio)) return SEGMENTO_SEGURO_DA_RODADA.test(segundo) ? `${inicio}:${segundo}` : inicio;
  return detalhe.replace(/[^A-Za-z0-9_.:]/g, '').slice(0, 60);
}

const EXCECOES_DE_REDE_OU_FORNECEDOR: ReadonlySet<string> = new Set(['AbortError', 'TimeoutError', 'APICallError', 'RetryError', 'FetchError']);
const EXCECOES_DE_BUG_INTERNO: ReadonlySet<string> = new Set(['TypeError', 'RangeError', 'ReferenceError', 'SyntaxError']);

export function motivoDaExcecaoDoExecutor(nome: string | null): string {
  if (nome !== null && EXCECOES_DE_BUG_INTERNO.has(nome)) return `ia_excecao_interna:${nome}`;
  if (nome !== null && EXCECOES_DE_REDE_OU_FORNECEDOR.has(nome)) return `ia_excecao:${nome}`;
  return 'ia_excecao:outra';
}

const SEM_REGRA: Omit<DiagnosticoDaFalha, 'onde'> = {
  classe: 'nao_classificada',
  porque: 'falha sem regra no catálogo do motor',
  comoCorrigir: 'ler codigo, motivo e problemas desta linha e acrescentar a regra em domain/contratoDoMotor.ts',
};

export function diagnosticoDaFalha(entrada: {
  readonly etapa: string;
  readonly codigo: string;
  readonly motivo: string | null;
  readonly tarefa?: string | null;
}): DiagnosticoDaFalha {
  const texto = `${entrada.codigo} ${entrada.motivo ?? ''}`;
  const regra = REGRAS.find((candidata) => candidata.casa.test(texto)) ?? SEM_REGRA;
  const contrato = CONTRATOS_DO_MOTOR.find((c) => c.etapa === entrada.etapa);
  const onde = `etapa ${entrada.etapa}${contrato ? ` (${contrato.responsavel})` : ''}${entrada.tarefa ? `, tarefa ${entrada.tarefa}` : ''}`;
  return { classe: regra.classe, onde, porque: regra.porque, comoCorrigir: regra.comoCorrigir };
}
