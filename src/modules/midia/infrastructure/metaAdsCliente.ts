import { META_GRAPH_BASE } from '@/modules/connections/domain/metaGraphVersion';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import type { ClienteDeMidia, CredencialDeMidia, LinhaDeRelatorio, OpcoesDeEscrita } from '../application/portas.ts';
import { AGREGACOES_DE_EVENTOS_DA_META, RECORTES_DA_META, type NivelDeInsights } from '../domain/relatorios.ts';
import { lerUsoDaMeta, type UsoDaMeta } from './usoDaMeta.ts';
import {
  DIGITOS,
  OBJETIVO_NA_META,
  menorUnidadeDe,
  periodoValido,
  valorDeMenorUnidade,
  type Anuncio,
  type Campanha,
  type ContaDeMidia,
  type GrupoDeAnuncios,
  type LinhaDeDesempenho,
  type StatusDeMidia,
} from '../domain/midia.ts';
import {
  LIMITE_DA_PLATAFORMA,
  PLATAFORMA_INDISPONIVEL,
  PLATAFORMA_RECUSOU,
  SEM_PERMISSAO_DE_GESTAO,
  chamarJson,
  falhaDeValidacao,
  lista,
  numero,
  objeto,
  texto,
} from './respostaDaPlataforma.ts';

const CONTA_DA_META = /^act_\d{6,20}$/;
const LIMITE_MAXIMO = 200;
const CODIGOS_DE_PERMISSAO = [10, 190];
const CODIGOS_DE_LIMITE = [4, 17, 32, 613, 80000, 80003, 80004, 80006];
const CODIGO_DE_PARAMETRO_INVALIDO = 100;

const STATUS_NA_META: Readonly<Record<string, StatusDeMidia>> = { ACTIVE: 'ativa', PAUSED: 'pausada', DELETED: 'removida', ARCHIVED: 'removida' };
const STATUS_ENVIADO: Readonly<Record<'ativa' | 'pausada', string>> = { ativa: 'ACTIVE', pausada: 'PAUSED' };
const STATUS_FILTRAVEL: Readonly<Record<'ativa' | 'pausada' | 'removida', readonly string[]>> = {
  ativa: ['ACTIVE'],
  pausada: ['PAUSED'],
  removida: ['DELETED', 'ARCHIVED'],
};

const GRUPOS_DE_ACOES_DE_COMPRA = ['omni_purchase', 'purchase', 'offsite_conversion.fb_pixel_purchase'] as const;
const GRUPOS_DE_ACOES_DE_LEAD = ['lead', 'offsite_conversion.fb_pixel_lead', 'onsite_conversion.lead_grouped'] as const;
const DIAS_MAXIMOS_DE_EVENTOS_DO_DATASET = 28;
const DATASETS_POR_RELATORIO = 3;
const PAGINAS_DE_ESTATISTICAS = 8;
const NOME_DE_EVENTO_SEGURO = /^[\p{L}\p{N}_.: -]{1,60}$/u;
const nomeSeguro = (valor: string): string => (NOME_DE_EVENTO_SEGURO.test(valor) ? valor : '(nome fora do padrão)');
const GRUPOS_DE_ACOES_DE_CONVERSA = ['onsite_conversion.messaging_conversation_started_7d', 'onsite_conversion.total_messaging_connection'] as const;

const recusa = (mensagem: string): Failure => failure('validation', mensagem);

function statusDe(valor: unknown): StatusDeMidia {
  return STATUS_NA_META[String(valor)] ?? 'outro';
}

function limiteSeguro(limite: number): number {
  return Math.min(Math.max(Math.trunc(limite) || 1, 1), LIMITE_MAXIMO);
}

function dataDe(valor: unknown): string | null {
  const bruto = texto(valor);
  return bruto === null ? null : bruto.slice(0, 10);
}

function primeiraAcao(itens: unknown, tipos: readonly string[]): number | null {
  const encontrados = lista(itens).map(objeto);
  for (const tipo of tipos) {
    const item = encontrados.find((candidato) => candidato.action_type === tipo);
    if (item) return numero(item.value);
  }
  return null;
}

function somarAcoes(itens: unknown): number | null {
  const partes = [primeiraAcao(itens, GRUPOS_DE_ACOES_DE_COMPRA), primeiraAcao(itens, GRUPOS_DE_ACOES_DE_LEAD), primeiraAcao(itens, GRUPOS_DE_ACOES_DE_CONVERSA)].filter((valor): valor is number => valor !== null);
  return partes.length === 0 ? null : partes.reduce((total, valor) => total + valor, 0);
}

function falhaDaResposta(status: number, corpo: unknown, credencial: CredencialDeMidia): Failure {
  const erro = objeto(objeto(corpo).error);
  const codigo = Number(erro.code);
  const emPermissao = CODIGOS_DE_PERMISSAO.includes(codigo) || (codigo >= 200 && codigo <= 299);
  if (status === 401 || status === 403 || emPermissao) return SEM_PERMISSAO_DE_GESTAO;
  if (status === 429 || CODIGOS_DE_LIMITE.includes(codigo)) return LIMITE_DA_PLATAFORMA;
  if (codigo === CODIGO_DE_PARAMETRO_INVALIDO) return falhaDeValidacao(texto(erro.error_user_msg) ?? texto(erro.message), credencial);
  if (status >= 400 && status < 500) return PLATAFORMA_RECUSOU;
  return PLATAFORMA_INDISPONIVEL;
}

const ITEM_DE_OUTRA_CONTA = failure('not_found', 'Item não encontrado nesta conta de anúncio.');

export function criarMetaAdsCliente(buscar: typeof fetch = globalThis.fetch, observarUso?: (uso: UsoDaMeta) => void): ClienteDeMidia {
  function conta(contaDeMidia: ContaDeMidia): Result<string, Failure> {
    return CONTA_DA_META.test(contaDeMidia.externalId) ? ok(contaDeMidia.externalId) : err(recusa('Identificador da conta Meta Ads inválido.'));
  }

  function cabecalhos(credencial: CredencialDeMidia, formulario: boolean): Record<string, string> {
    const base = { ...credencial.cabecalhos, Authorization: `Bearer ${credencial.token}` };
    return formulario ? { ...base, 'Content-Type': 'application/x-www-form-urlencoded' } : base;
  }

  async function resolver(credencial: CredencialDeMidia, url: string, metodo: 'GET' | 'POST', corpo?: string): Promise<Result<Record<string, unknown>, Failure>> {
    const resposta = await chamarJson(buscar, url, { method: metodo, headers: cabecalhos(credencial, metodo === 'POST'), body: corpo });
    if (resposta === null) return err(PLATAFORMA_INDISPONIVEL);
    const uso = observarUso ? lerUsoDaMeta(resposta.cabecalhos) : null;
    if (uso && observarUso) observarUso(uso);
    if (resposta.status < 200 || resposta.status >= 300) return err(falhaDaResposta(resposta.status, resposta.corpo, credencial));
    return ok(objeto(resposta.corpo));
  }

  function consulta(credencial: CredencialDeMidia, caminho: string, parametros: Record<string, string>) {
    const formulario = new URLSearchParams({ ...parametros, method: 'GET' });
    if (credencial.provaDoSegredo) formulario.set('appsecret_proof', credencial.provaDoSegredo);
    return resolver(credencial, `${META_GRAPH_BASE}/${caminho}`, 'POST', formulario.toString());
  }

  async function ler(credencial: CredencialDeMidia, caminho: string, parametros: Record<string, string>) {
    const resposta = await consulta(credencial, caminho, parametros);
    return resposta.ok ? ok(lista(resposta.value.data).map(objeto)) : resposta;
  }

  async function lerPaginas(credencial: CredencialDeMidia, caminho: string, parametros: Record<string, string>, maximoDePaginas: number) {
    const itens: Record<string, unknown>[] = [];
    let cursor: string | null = null;
    for (let pagina = 0; pagina < maximoDePaginas; pagina += 1) {
      const resposta = await consulta(credencial, caminho, cursor ? { ...parametros, after: cursor } : parametros);
      if (!resposta.ok) return resposta;
      itens.push(...lista(resposta.value.data).map(objeto));
      const paginacao = objeto(resposta.value.paging);
      const proximo = typeof objeto(paginacao.cursors).after === 'string' && paginacao.next ? String(objeto(paginacao.cursors).after) : null;
      if (!proximo) return ok({ itens, truncado: false });
      cursor = proximo;
    }
    return ok({ itens, truncado: true });
  }

  async function escrever(credencial: CredencialDeMidia, caminho: string, campos: Record<string, string>, opcoes: OpcoesDeEscrita) {
    const formulario = new URLSearchParams(campos);
    if (opcoes.validarSomente) formulario.set('execution_options', JSON.stringify(['validate_only']));
    if (credencial.provaDoSegredo) formulario.set('appsecret_proof', credencial.provaDoSegredo);
    return resolver(credencial, `${META_GRAPH_BASE}/${caminho}`, 'POST', formulario.toString());
  }

  async function garantirNaConta(contaDeMidia: ContaDeMidia, credencial: CredencialDeMidia, id: string): Promise<Result<true, Failure>> {
    const act = conta(contaDeMidia);
    if (!act.ok) return act;
    const lido = await consulta(credencial, id, { fields: 'account_id' });
    if (!lido.ok) return lido;
    return `act_${String(lido.value.account_id ?? '')}` === act.value ? ok(true) : err(ITEM_DE_OUTRA_CONTA);
  }

  function filtro(campo: string, valor: string): { field: string; operator: 'IN'; value: string[] } {
    return { field: campo, operator: 'IN', value: [valor] };
  }

  function parametrosDeLista(campos: string, limite: number, filtros: readonly { field: string; operator: string; value: string[] }[]): Record<string, string> {
    const parametros: Record<string, string> = { fields: campos, limit: String(limiteSeguro(limite)) };
    if (filtros.length > 0) parametros.filtering = JSON.stringify(filtros);
    return parametros;
  }

  function filtrosDeIds(pares: readonly (readonly [string | undefined, string, string])[]): Result<{ field: string; operator: 'IN'; value: string[] }[], Failure> {
    const filtros: { field: string; operator: 'IN'; value: string[] }[] = [];
    for (const [valor, campo, rotulo] of pares) {
      if (valor === undefined) continue;
      if (!DIGITOS.test(valor)) return err(recusa(`Identificador de ${rotulo} inválido.`));
      filtros.push(filtro(campo, valor));
    }
    return ok(filtros);
  }

  const TEXTO_MAXIMO_DA_CELULA = 120;
  const NIVEL_DA_META: Readonly<Record<NivelDeInsights, 'campaign' | 'adset' | 'ad'>> = { campanha: 'campaign', conjunto: 'adset', anuncio: 'ad' };
  const COLUNAS_DE_RECORTE = ['age', 'gender', 'publisher_platform', 'platform_position', 'region', 'device_platform'] as const;
  const GENEROS: Readonly<Record<string, string>> = { '1': 'homens', '2': 'mulheres' };

  const curto = (valor: unknown): string | null => {
    const bruto = texto(valor);
    return bruto === null ? null : bruto.length > TEXTO_MAXIMO_DA_CELULA ? `${bruto.slice(0, TEXTO_MAXIMO_DA_CELULA - 1)}…` : bruto;
  };

  function resumoDaSegmentacao(segmentacao: unknown): string | null {
    const alvo = objeto(segmentacao);
    const partes: string[] = [];
    const geo = objeto(alvo.geo_locations);
    const lugares = [
      ...lista(geo.countries).map(String),
      ...lista(geo.regions).map((regiao) => texto(objeto(regiao).name) ?? ''),
      ...lista(geo.cities).map((cidade) => texto(objeto(cidade).name) ?? ''),
    ].filter((lugar) => lugar.length > 0);
    if (lugares.length > 0) partes.push(`locais: ${lugares.slice(0, 8).join(', ')}`);
    if (alvo.age_min !== undefined || alvo.age_max !== undefined) partes.push(`idade: ${String(alvo.age_min ?? '?')}-${String(alvo.age_max ?? '?')}`);
    const generos = lista(alvo.genders).map((genero) => GENEROS[String(genero)] ?? String(genero));
    if (generos.length > 0) partes.push(`gênero: ${generos.join('/')}`);
    const plataformas = lista(alvo.publisher_platforms).map(String);
    if (plataformas.length > 0) partes.push(`plataformas: ${plataformas.join(', ')}`);
    const interesses = lista(alvo.flexible_spec).flatMap((grupo) => lista(objeto(grupo).interests).map((interesse) => texto(objeto(interesse).name) ?? ''));
    if (interesses.filter((nome) => nome.length > 0).length > 0) partes.push(`interesses: ${interesses.filter((nome) => nome.length > 0).slice(0, 6).join(', ')}`);
    const publicos = lista(alvo.custom_audiences).length;
    if (publicos > 0) partes.push(`públicos personalizados: ${publicos}`);
    const resumo = partes.join('; ');
    return resumo.length === 0 ? null : resumo.length > 240 ? `${resumo.slice(0, 239)}…` : resumo;
  }

  const dinheiroDaMeta = (valor: unknown, moeda: string): number | null => (valor === undefined || valor === null || valor === '' ? null : valorDeMenorUnidade(String(valor), moeda));

  return {
    async relatorio(contaDeMidia, credencial, pedido) {
      const act = conta(contaDeMidia);
      if (!act.ok) return act;
      const limite = Math.min(Math.max(Math.trunc(pedido.limite), 1), LIMITE_MAXIMO);
      const filtros = filtrosDeIds([[pedido.campanhaId, 'campaign.id', 'campanha']]);
      if (!filtros.ok) return filtros;

      if (pedido.relatorio === 'insights_por_recorte') {
        if (!pedido.periodo || !periodoValido(pedido.periodo.inicio, pedido.periodo.fim)) return err(recusa('Período inválido: use datas AAAA-MM-DD com início antes do fim.'));
        const nivel = pedido.nivel ?? 'campanha';
        const campos = ['campaign_id', 'campaign_name', ...(nivel === 'campanha' ? [] : ['adset_id', 'adset_name']), ...(nivel === 'anuncio' ? ['ad_id', 'ad_name'] : []), 'impressions', 'reach', 'frequency', 'clicks', 'spend', 'cpc', 'cpm', 'ctr', 'actions', 'action_values'];
        const parametros: Record<string, string> = {
          level: NIVEL_DA_META[nivel],
          fields: campos.join(','),
          time_range: JSON.stringify({ since: pedido.periodo.inicio, until: pedido.periodo.fim }),
          limit: String(limite + 1),
        };
        if (pedido.recorte) parametros.breakdowns = RECORTES_DA_META[pedido.recorte];
        if (filtros.value.length > 0) parametros.filtering = JSON.stringify(filtros.value);
        const lidas = await ler(credencial, `${act.value}/insights`, parametros);
        if (!lidas.ok) return lidas;
        const colunas = [
          'campanha',
          ...(nivel === 'campanha' ? [] : ['conjunto']),
          ...(nivel === 'anuncio' ? ['anuncio'] : []),
          ...(pedido.recorte ? COLUNAS_DE_RECORTE.filter((coluna) => RECORTES_DA_META[pedido.recorte!].split(',').includes(coluna)) : []),
          'impressoes', 'alcance', 'frequencia', 'cliques', 'gasto', 'cpc', 'cpm', 'ctr', 'resultados', 'valor_das_conversoes',
        ];
        const linhas: LinhaDeRelatorio[] = lidas.value.slice(0, limite).map((linha) => ({
          campanha: curto(linha.campaign_name),
          ...(nivel === 'campanha' ? {} : { conjunto: curto(linha.adset_name) }),
          ...(nivel === 'anuncio' ? { anuncio: curto(linha.ad_name) } : {}),
          ...Object.fromEntries(COLUNAS_DE_RECORTE.filter((coluna) => colunas.includes(coluna)).map((coluna) => [coluna, curto(linha[coluna])])),
          impressoes: numero(linha.impressions),
          alcance: numero(linha.reach),
          frequencia: numero(linha.frequency),
          cliques: numero(linha.clicks),
          gasto: numero(linha.spend),
          cpc: linha.cpc === undefined ? null : numero(linha.cpc),
          cpm: linha.cpm === undefined ? null : numero(linha.cpm),
          ctr: linha.ctr === undefined ? null : numero(linha.ctr),
          resultados: somarAcoes(linha.actions),
          valor_das_conversoes: primeiraAcao(linha.action_values, GRUPOS_DE_ACOES_DE_COMPRA),
        }));
        return ok({ colunas, linhas, truncado: lidas.value.length > limite });
      }

      if (pedido.relatorio === 'acoes_por_tipo') {
        if (!pedido.periodo || !periodoValido(pedido.periodo.inicio, pedido.periodo.fim)) return err(recusa('Período inválido: use datas AAAA-MM-DD com início antes do fim.'));
        const nivel = pedido.nivel ?? 'campanha';
        const campos = ['campaign_id', 'campaign_name', ...(nivel === 'campanha' ? [] : ['adset_id', 'adset_name']), ...(nivel === 'anuncio' ? ['ad_id', 'ad_name'] : []), 'spend', 'actions', 'action_values', 'cost_per_action_type'];
        const parametros: Record<string, string> = {
          level: NIVEL_DA_META[nivel],
          fields: campos.join(','),
          time_range: JSON.stringify({ since: pedido.periodo.inicio, until: pedido.periodo.fim }),
          limit: String(Math.min(limite, 50)),
        };
        if (filtros.value.length > 0) parametros.filtering = JSON.stringify(filtros.value);
        const lidas = await lerPaginas(credencial, `${act.value}/insights`, parametros, 1);
        if (!lidas.ok) return lidas;
        const porTipo = (itens: unknown): Map<string, number> => new Map(lista(itens).map(objeto).map((item) => [String(item.action_type ?? ''), numero(item.value)]));
        const linhas: LinhaDeRelatorio[] = [];
        for (const linha of lidas.value.itens) {
          const custos = porTipo(linha.cost_per_action_type);
          const valores = porTipo(linha.action_values);
          const acoes = lista(linha.actions).map(objeto).sort((a, b) => numero(b.value) - numero(a.value));
          const base = {
            campanha: curto(linha.campaign_name),
            ...(nivel === 'campanha' ? {} : { conjunto: curto(linha.adset_name) }),
            ...(nivel === 'anuncio' ? { anuncio: curto(linha.ad_name) } : {}),
            gasto: numero(linha.spend),
          };
          if (acoes.length === 0) linhas.push({ ...base, tipo_de_acao: null, quantidade: 0, custo_por_acao: null, valor: null });
          for (const acao of acoes) {
            const tipo = String(acao.action_type ?? '');
            linhas.push({ ...base, tipo_de_acao: tipo, quantidade: numero(acao.value), custo_por_acao: custos.get(tipo) ?? null, valor: valores.get(tipo) ?? null });
          }
        }
        const colunas = ['campanha', ...(nivel === 'campanha' ? [] : ['conjunto']), ...(nivel === 'anuncio' ? ['anuncio'] : []), 'gasto', 'tipo_de_acao', 'quantidade', 'custo_por_acao', 'valor'];
        return ok({ colunas, linhas: linhas.slice(0, limite), truncado: lidas.value.truncado || linhas.length > limite });
      }

      if (pedido.relatorio === 'eventos_do_dataset') {
        if (!pedido.periodo || !periodoValido(pedido.periodo.inicio, pedido.periodo.fim)) return err(recusa('Período inválido: use datas AAAA-MM-DD com início antes do fim.'));
        if (pedido.campanhaId !== undefined) return err(recusa('eventos_do_dataset não filtra por campanha: o dataset pertence à conta.'));
        const dias = (Date.parse(`${pedido.periodo.fim}T00:00:00Z`) - Date.parse(`${pedido.periodo.inicio}T00:00:00Z`)) / 86_400_000 + 1;
        if (dias > DIAS_MAXIMOS_DE_EVENTOS_DO_DATASET) return err(recusa(`eventos_do_dataset guarda cerca de ${DIAS_MAXIMOS_DE_EVENTOS_DO_DATASET} dias: use um período menor ou dados_consultar.`));
        const permitidos = new Set(pedido.datasetsPermitidos ?? []);
        const agregacao = AGREGACOES_DE_EVENTOS_DA_META[pedido.agregacao ?? 'evento'];
        const nomeDaColuna = pedido.agregacao ?? 'evento';
        const datasets = await ler(credencial, `${act.value}/adspixels`, { fields: 'id,name,last_fired_time,is_unavailable', limit: '25' });
        if (!datasets.ok) return datasets;
        const doCliente = datasets.value.filter((dataset) => permitidos.has(String(dataset.id ?? '')) && DIGITOS.test(String(dataset.id ?? '')));
        if (doCliente.length === 0) return ok({ colunas: ['aviso'], linhas: [{ aviso: 'Nenhum dataset deste cliente está ligado à conta. Confira em conexões.' }], truncado: false });
        const inicioUnix = Math.floor(Date.parse(`${pedido.periodo.inicio}T00:00:00-03:00`) / 1000);
        const fimUnix = Math.floor(Date.parse(`${pedido.periodo.fim}T00:00:00-03:00`) / 1000) + 86_400;
        const linhas: LinhaDeRelatorio[] = [];
        let truncado = doCliente.length > DATASETS_POR_RELATORIO;
        for (const dataset of doCliente.slice(0, DATASETS_POR_RELATORIO)) {
          const idDoDataset = String(dataset.id);
          const estatisticas = await lerPaginas(credencial, `${idDoDataset}/stats`, { aggregation: agregacao, start_time: String(inicioUnix), end_time: String(fimUnix) }, PAGINAS_DE_ESTATISTICAS);
          if (!estatisticas.ok) {
            linhas.push({ dataset_id: idDoDataset, dataset: curto(dataset.name), [nomeDaColuna]: '(indisponível: a plataforma recusou a leitura deste dataset)', quantidade: null });
            continue;
          }
          truncado = truncado || estatisticas.value.truncado;
          const totais = new Map<string, number>();
          for (const bloco of estatisticas.value.itens) {
            for (const item of lista(bloco.data).map(objeto)) {
              const valor = String(item.value ?? '');
              totais.set(valor, (totais.get(valor) ?? 0) + numero(item.count));
            }
          }
          for (const [valor, quantidade] of [...totais.entries()].sort((a, b) => b[1] - a[1])) {
            linhas.push({ dataset_id: idDoDataset, dataset: curto(dataset.name), ultimo_disparo: curto(dataset.last_fired_time), indisponivel: dataset.is_unavailable === true ? 'sim' : 'nao', [nomeDaColuna]: nomeSeguro(valor), quantidade });
          }
        }
        return ok({ colunas: ['dataset_id', 'dataset', 'ultimo_disparo', 'indisponivel', nomeDaColuna, 'quantidade'], linhas: linhas.slice(0, limite), truncado: truncado || linhas.length > limite });
      }

      if (pedido.relatorio === 'conjuntos_detalhe') {
        const lidos = await ler(
          credencial,
          `${act.value}/adsets`,
          parametrosDeLista('id,name,campaign_id,status,effective_status,daily_budget,lifetime_budget,bid_strategy,bid_amount,optimization_goal,billing_event,destination_type,start_time,end_time,targeting', limite + 1, filtros.value),
        );
        if (!lidos.ok) return lidos;
        const linhas: LinhaDeRelatorio[] = lidos.value.slice(0, limite).map((linha) => ({
          conjunto_id: String(linha.id ?? ''),
          conjunto: curto(linha.name),
          campanha_id: String(linha.campaign_id ?? ''),
          status: curto(linha.effective_status) ?? curto(linha.status),
          orcamento_diario: dinheiroDaMeta(linha.daily_budget, contaDeMidia.moeda),
          orcamento_vitalicio: dinheiroDaMeta(linha.lifetime_budget, contaDeMidia.moeda),
          estrategia_de_lance: curto(linha.bid_strategy),
          valor_do_lance: dinheiroDaMeta(linha.bid_amount, contaDeMidia.moeda),
          meta_de_otimizacao: curto(linha.optimization_goal),
          evento_de_cobranca: curto(linha.billing_event),
          destino: curto(linha.destination_type),
          inicio: curto(linha.start_time),
          fim: curto(linha.end_time),
          segmentacao: resumoDaSegmentacao(linha.targeting),
        }));
        return ok({ colunas: Object.keys(linhas[0] ?? {}), linhas, truncado: lidos.value.length > limite });
      }

      if (pedido.relatorio === 'criativos_e_reprovacoes') {
        const lidos = await ler(
          credencial,
          `${act.value}/ads`,
          parametrosDeLista('id,name,campaign_id,adset_id,effective_status,creative{id,title,body,call_to_action_type,object_type},ad_review_feedback', limite + 1, filtros.value),
        );
        if (!lidos.ok) return lidos;
        const linhas: LinhaDeRelatorio[] = lidos.value.slice(0, limite).map((linha) => {
          const criativo = objeto(linha.creative);
          const globais = objeto(objeto(linha.ad_review_feedback).global);
          return {
            anuncio_id: String(linha.id ?? ''),
            anuncio: curto(linha.name),
            campanha_id: String(linha.campaign_id ?? ''),
            conjunto_id: String(linha.adset_id ?? ''),
            status: curto(linha.effective_status),
            titulo: curto(criativo.title),
            texto: curto(criativo.body),
            chamada_para_acao: curto(criativo.call_to_action_type),
            tipo_de_criativo: curto(criativo.object_type),
            motivos_de_reprovacao: Object.keys(globais).slice(0, 6).join(', ') || null,
          };
        });
        return ok({ colunas: Object.keys(linhas[0] ?? {}), linhas, truncado: lidos.value.length > limite });
      }

      return err(recusa('Este relatório não existe na Meta.'));
    },

    async listarCampanhas(contaDeMidia, credencial, consulta) {
      const act = conta(contaDeMidia);
      if (!act.ok) return act;
      const filtros = filtrosDeIds([[consulta.campanhaId, 'id', 'campanha']]);
      if (!filtros.ok) return filtros;
      const parametros = parametrosDeLista('id,name,status,objective,daily_budget,lifetime_budget,start_time,stop_time', consulta.limite, filtros.value);
      if (consulta.status !== undefined && consulta.status !== 'outro') parametros.effective_status = JSON.stringify(STATUS_FILTRAVEL[consulta.status]);
      const linhas = await ler(credencial, `${act.value}/campaigns`, parametros);
      if (!linhas.ok) return linhas;
      const campanhas: Campanha[] = linhas.value.map((linha) => ({
        id: String(linha.id ?? ''),
        nome: texto(linha.name) ?? '',
        status: statusDe(linha.status),
        objetivo: texto(linha.objective),
        orcamentoDiario: linha.daily_budget ? valorDeMenorUnidade(String(linha.daily_budget), contaDeMidia.moeda) : null,
        orcamentoCompartilhado: false,
        inicio: dataDe(linha.start_time),
        fim: dataDe(linha.stop_time),
      }));
      return ok(campanhas);
    },

    async listarGrupos(contaDeMidia, credencial, consulta) {
      const act = conta(contaDeMidia);
      if (!act.ok) return act;
      const filtros = filtrosDeIds([
        [consulta.campanhaId, 'campaign.id', 'campanha'],
        [consulta.grupoId, 'id', 'grupo'],
      ]);
      if (!filtros.ok) return filtros;
      const linhas = await ler(credencial, `${act.value}/adsets`, parametrosDeLista('id,name,status,campaign_id,daily_budget', consulta.limite, filtros.value));
      if (!linhas.ok) return linhas;
      const grupos: GrupoDeAnuncios[] = linhas.value.map((linha) => ({
        id: String(linha.id ?? ''),
        campanhaId: String(linha.campaign_id ?? ''),
        nome: texto(linha.name) ?? '',
        status: statusDe(linha.status),
        orcamentoDiario: linha.daily_budget ? valorDeMenorUnidade(String(linha.daily_budget), contaDeMidia.moeda) : null,
      }));
      return ok(grupos);
    },

    async listarAnuncios(contaDeMidia, credencial, consulta) {
      const act = conta(contaDeMidia);
      if (!act.ok) return act;
      const filtros = filtrosDeIds([
        [consulta.campanhaId, 'campaign.id', 'campanha'],
        [consulta.grupoId, 'adset.id', 'grupo'],
        [consulta.anuncioId, 'id', 'anúncio'],
      ]);
      if (!filtros.ok) return filtros;
      const linhas = await ler(credencial, `${act.value}/ads`, parametrosDeLista('id,name,status,adset_id,creative{object_type}', consulta.limite, filtros.value));
      if (!linhas.ok) return linhas;
      const anuncios: Anuncio[] = linhas.value.map((linha) => ({
        id: String(linha.id ?? ''),
        grupoId: String(linha.adset_id ?? ''),
        nome: texto(linha.name) ?? '',
        status: statusDe(linha.status),
        tipo: texto(objeto(linha.creative).object_type),
      }));
      return ok(anuncios);
    },

    async desempenho(contaDeMidia, credencial, periodo) {
      const act = conta(contaDeMidia);
      if (!act.ok) return act;
      if (!periodoValido(periodo.inicio, periodo.fim)) return err(recusa('Período inválido: use datas AAAA-MM-DD com início antes do fim.'));
      const linhas = await ler(credencial, `${act.value}/insights`, {
        level: 'campaign',
        fields: 'campaign_id,campaign_name,impressions,clicks,spend,actions,action_values',
        time_range: JSON.stringify({ since: periodo.inicio, until: periodo.fim }),
        limit: String(LIMITE_MAXIMO),
      });
      if (!linhas.ok) return linhas;
      const resultado: LinhaDeDesempenho[] = linhas.value.map((linha) => ({
        campanhaId: String(linha.campaign_id ?? ''),
        campanhaNome: texto(linha.campaign_name) ?? '',
        impressoes: numero(linha.impressions),
        cliques: numero(linha.clicks),
        gasto: numero(linha.spend),
        conversoes: somarAcoes(linha.actions) ?? 0,
        valorDasConversoes: primeiraAcao(linha.action_values, GRUPOS_DE_ACOES_DE_COMPRA),
      }));
      return ok(resultado);
    },

    async mudarStatus(contaDeMidia, credencial, pedido, opcoes) {
      if (!DIGITOS.test(pedido.id)) return err(recusa(`Identificador de ${pedido.nivel} inválido.`));
      const daConta = await garantirNaConta(contaDeMidia, credencial, pedido.id);
      if (!daConta.ok) return daConta;
      const resposta = await escrever(credencial, pedido.id, { status: STATUS_ENVIADO[pedido.status] }, opcoes);
      return resposta.ok ? ok(undefined) : resposta;
    },

    async mudarOrcamentoDiario(contaDeMidia, credencial, pedido, opcoes) {
      if (!DIGITOS.test(pedido.campanhaId)) return err(recusa('Identificador de campanha inválido.'));
      const daConta = await garantirNaConta(contaDeMidia, credencial, pedido.campanhaId);
      if (!daConta.ok) return daConta;
      const resposta = await escrever(credencial, pedido.campanhaId, { daily_budget: String(menorUnidadeDe(pedido.valor, contaDeMidia.moeda)) }, opcoes);
      return resposta.ok ? ok(undefined) : resposta;
    },

    async criarCampanha(contaDeMidia, credencial, pedido, opcoes) {
      const act = conta(contaDeMidia);
      if (!act.ok) return act;
      const resposta = await escrever(
        credencial,
        `${act.value}/campaigns`,
        {
          name: pedido.nome,
          objective: OBJETIVO_NA_META[pedido.objetivo],
          status: 'PAUSED',
          special_ad_categories: '[]',
          daily_budget: String(menorUnidadeDe(pedido.orcamentoDiario, contaDeMidia.moeda)),
          bid_strategy: 'LOWEST_COST_WITHOUT_CAP',
        },
        opcoes,
      );
      if (!resposta.ok) return resposta;
      if (opcoes.validarSomente) return ok({ id: null });
      const id = texto(resposta.value.id);
      return id !== null && DIGITOS.test(id) ? ok({ id }) : err(PLATAFORMA_INDISPONIVEL);
    },
  };
}
