import type { PlataformaDeMidia } from './midia.ts';

export type TipoDeColuna = 'texto' | 'numero' | 'micros';

export type ColunaDoRelatorio = { readonly gaql: string; readonly coluna: string; readonly tipo: TipoDeColuna };

export type RelatorioDoGoogle = {
  readonly nome: string;
  readonly titulo: string;
  readonly from: string;
  readonly colunas: readonly ColunaDoRelatorio[];
  readonly filtros: readonly string[];
  readonly usaPeriodo: boolean;
  readonly ordem: string;
  readonly campoDaCampanha: string;
};

const METRICAS_BASICAS: readonly ColunaDoRelatorio[] = [
  { gaql: 'metrics.impressions', coluna: 'impressoes', tipo: 'numero' },
  { gaql: 'metrics.clicks', coluna: 'cliques', tipo: 'numero' },
  { gaql: 'metrics.cost_micros', coluna: 'gasto', tipo: 'micros' },
  { gaql: 'metrics.conversions', coluna: 'conversoes', tipo: 'numero' },
];

export const RELATORIOS_DO_GOOGLE: readonly RelatorioDoGoogle[] = [
  {
    nome: 'palavras_chave',
    titulo: 'Palavras-chave com desempenho, correspondência e índice de qualidade',
    from: 'keyword_view',
    colunas: [
      { gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' },
      { gaql: 'ad_group.name', coluna: 'grupo', tipo: 'texto' },
      { gaql: 'ad_group_criterion.keyword.text', coluna: 'palavra_chave', tipo: 'texto' },
      { gaql: 'ad_group_criterion.keyword.match_type', coluna: 'correspondencia', tipo: 'texto' },
      { gaql: 'ad_group_criterion.status', coluna: 'status', tipo: 'texto' },
      { gaql: 'ad_group_criterion.quality_info.quality_score', coluna: 'indice_de_qualidade', tipo: 'numero' },
      ...METRICAS_BASICAS,
      { gaql: 'metrics.average_cpc', coluna: 'cpc_medio', tipo: 'micros' },
    ],
    filtros: ["ad_group_criterion.status != 'REMOVED'"],
    usaPeriodo: true,
    ordem: 'metrics.cost_micros DESC',
    campoDaCampanha: 'campaign.id',
  },
  {
    nome: 'termos_de_pesquisa',
    titulo: 'Termos de pesquisa que dispararam os anúncios',
    from: 'search_term_view',
    colunas: [
      { gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' },
      { gaql: 'ad_group.name', coluna: 'grupo', tipo: 'texto' },
      { gaql: 'search_term_view.search_term', coluna: 'termo', tipo: 'texto' },
      { gaql: 'search_term_view.status', coluna: 'status', tipo: 'texto' },
      ...METRICAS_BASICAS,
    ],
    filtros: [],
    usaPeriodo: true,
    ordem: 'metrics.cost_micros DESC',
    campoDaCampanha: 'campaign.id',
  },
  {
    nome: 'conversoes_por_acao',
    titulo: 'Conversões e valor por ação de conversão',
    from: 'campaign',
    colunas: [
      { gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' },
      { gaql: 'segments.conversion_action_name', coluna: 'acao_de_conversao', tipo: 'texto' },
      { gaql: 'metrics.conversions', coluna: 'conversoes', tipo: 'numero' },
      { gaql: 'metrics.conversions_value', coluna: 'valor_das_conversoes', tipo: 'numero' },
    ],
    filtros: ['metrics.conversions > 0'],
    usaPeriodo: true,
    ordem: 'metrics.conversions DESC',
    campoDaCampanha: 'campaign.id',
  },
  {
    nome: 'anuncios_e_reprovacoes',
    titulo: 'Anúncios com status, aprovação de política e desempenho',
    from: 'ad_group_ad',
    colunas: [
      { gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' },
      { gaql: 'ad_group.name', coluna: 'grupo', tipo: 'texto' },
      { gaql: 'ad_group_ad.ad.id', coluna: 'anuncio_id', tipo: 'texto' },
      { gaql: 'ad_group_ad.ad.type', coluna: 'tipo', tipo: 'texto' },
      { gaql: 'ad_group_ad.status', coluna: 'status', tipo: 'texto' },
      { gaql: 'ad_group_ad.policy_summary.approval_status', coluna: 'aprovacao', tipo: 'texto' },
      { gaql: 'ad_group_ad.policy_summary.review_status', coluna: 'revisao', tipo: 'texto' },
      ...METRICAS_BASICAS,
    ],
    filtros: ["ad_group_ad.status != 'REMOVED'"],
    usaPeriodo: true,
    ordem: 'metrics.cost_micros DESC',
    campoDaCampanha: 'campaign.id',
  },
  {
    nome: 'localizacao',
    titulo: 'Desempenho por localização geográfica (id do país)',
    from: 'geographic_view',
    colunas: [
      { gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' },
      { gaql: 'geographic_view.country_criterion_id', coluna: 'pais_id', tipo: 'texto' },
      { gaql: 'geographic_view.location_type', coluna: 'tipo_de_local', tipo: 'texto' },
      ...METRICAS_BASICAS,
    ],
    filtros: [],
    usaPeriodo: true,
    ordem: 'metrics.cost_micros DESC',
    campoDaCampanha: 'campaign.id',
  },
  {
    nome: 'dispositivo',
    titulo: 'Desempenho por dispositivo',
    from: 'campaign',
    colunas: [{ gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' }, { gaql: 'segments.device', coluna: 'dispositivo', tipo: 'texto' }, ...METRICAS_BASICAS],
    filtros: [],
    usaPeriodo: true,
    ordem: 'metrics.cost_micros DESC',
    campoDaCampanha: 'campaign.id',
  },
  {
    nome: 'lance_e_orcamento',
    titulo: 'Estratégia de lance, metas e orçamento de cada campanha',
    from: 'campaign',
    colunas: [
      { gaql: 'campaign.id', coluna: 'campanha_id', tipo: 'texto' },
      { gaql: 'campaign.name', coluna: 'campanha', tipo: 'texto' },
      { gaql: 'campaign.status', coluna: 'status', tipo: 'texto' },
      { gaql: 'campaign.bidding_strategy_type', coluna: 'estrategia_de_lance', tipo: 'texto' },
      { gaql: 'campaign_budget.amount_micros', coluna: 'orcamento_diario', tipo: 'micros' },
      { gaql: 'campaign.target_cpa.target_cpa_micros', coluna: 'meta_de_cpa', tipo: 'micros' },
      { gaql: 'campaign.target_roas.target_roas', coluna: 'meta_de_roas', tipo: 'numero' },
      { gaql: 'campaign.maximize_conversions.target_cpa_micros', coluna: 'cpa_maximizar_conversoes', tipo: 'micros' },
      { gaql: 'campaign.maximize_conversion_value.target_roas', coluna: 'roas_maximizar_valor', tipo: 'numero' },
    ],
    filtros: ["campaign.status != 'REMOVED'"],
    usaPeriodo: false,
    ordem: 'campaign.id',
    campoDaCampanha: 'campaign.id',
  },
];

export const RECORTES_DA_META = {
  idade: 'age',
  genero: 'gender',
  idade_e_genero: 'age,gender',
  plataforma: 'publisher_platform',
  posicionamento: 'publisher_platform,platform_position',
  regiao: 'region',
  dispositivo: 'device_platform',
} as const;

export type RecorteDaMeta = keyof typeof RECORTES_DA_META;
export const NOMES_DE_RECORTE = Object.keys(RECORTES_DA_META) as [RecorteDaMeta, ...RecorteDaMeta[]];

export const AGREGACOES_DE_EVENTOS_DA_META = {
  evento: 'event',
  metodo_de_deteccao: 'event_detection_method',
  origem: 'event_source',
  resultado_do_processamento: 'event_processing_results',
} as const;

export type AgregacaoDeEventos = keyof typeof AGREGACOES_DE_EVENTOS_DA_META;
export const NOMES_DE_AGREGACAO_DE_EVENTOS = Object.keys(AGREGACOES_DE_EVENTOS_DA_META) as [AgregacaoDeEventos, ...AgregacaoDeEventos[]];

export const NIVEIS_DE_INSIGHTS = ['campanha', 'conjunto', 'anuncio'] as const;
export type NivelDeInsights = (typeof NIVEIS_DE_INSIGHTS)[number];

export const RELATORIOS_DA_META: readonly { readonly nome: string; readonly titulo: string; readonly usaPeriodo: boolean }[] = [
  { nome: 'insights_por_recorte', titulo: 'Desempenho com recorte (idade, gênero, plataforma, posicionamento, região, dispositivo) por campanha, conjunto ou anúncio', usaPeriodo: true },
  { nome: 'acoes_por_tipo', titulo: 'Todas as ações e conversões por tipo (lead, conversa de WhatsApp, compra, clique, engajamento) com custo e valor, por campanha, conjunto ou anúncio', usaPeriodo: true },
  { nome: 'eventos_do_dataset', titulo: 'Eventos recebidos pelo pixel ou dataset da conta (API de Conversões incluída), por evento, método de detecção navegador ou servidor, origem ou resultado do processamento', usaPeriodo: true },
  { nome: 'conjuntos_detalhe', titulo: 'Conjuntos de anúncios com orçamento, lance, otimização e resumo da segmentação', usaPeriodo: false },
  { nome: 'criativos_e_reprovacoes', titulo: 'Anúncios com criativo (título, texto, chamada) e motivo de reprovação', usaPeriodo: false },
];

export const NOMES_DE_RELATORIO: readonly string[] = [...RELATORIOS_DO_GOOGLE.map((relatorio) => relatorio.nome), ...RELATORIOS_DA_META.map((relatorio) => relatorio.nome)];

export function relatoriosDaPlataforma(plataforma: PlataformaDeMidia): readonly { readonly nome: string; readonly titulo: string; readonly usaPeriodo: boolean }[] {
  return plataforma === 'google' ? RELATORIOS_DO_GOOGLE : RELATORIOS_DA_META;
}

export const DIAS_MAXIMOS_DO_RELATORIO = 90;
export const DIAS_PADRAO_DO_RELATORIO = 7;
export const LINHAS_PADRAO_DO_RELATORIO = 50;
export const LINHAS_MAXIMAS_DO_RELATORIO = 200;
