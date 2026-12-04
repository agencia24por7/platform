import { GOOGLE_ADS_VERSION } from '@/modules/connections/domain/googleAdsVersion';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import type { ClienteDeMidia, CredencialDeMidia, LinhaDeRelatorio, OpcoesDeEscrita } from '../application/portas.ts';
import { LINHAS_MAXIMAS_DO_RELATORIO, RELATORIOS_DO_GOOGLE, type TipoDeColuna } from '../domain/relatorios.ts';
import {
  DIGITOS,
  ESTRATEGIA_NO_GOOGLE,
  microsDe,
  periodoValido,
  valorDeMicros,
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

const BASE_DA_API = `https://googleads.googleapis.com/${GOOGLE_ADS_VERSION}`;
const CLIENTE_DO_GOOGLE = /^\d{3}-?\d{3}-?\d{4}$/;
const ANUNCIO_DO_GOOGLE = /^\d{1,20}~\d{1,20}$/;
const FIM_SEM_DATA = '2037-12-30';
const LIMITE_MAXIMO = 1000;

const STATUS_NO_GOOGLE: Readonly<Record<string, StatusDeMidia>> = { ENABLED: 'ativa', PAUSED: 'pausada', REMOVED: 'removida' };
const STATUS_ENVIADO: Readonly<Record<'ativa' | 'pausada', string>> = { ativa: 'ENABLED', pausada: 'PAUSED' };
const STATUS_FILTRAVEL: Readonly<Record<'ativa' | 'pausada' | 'removida', string>> = {
  ativa: 'ENABLED',
  pausada: 'PAUSED',
  removida: 'REMOVED',
};

const recusa = (mensagem: string): Failure => failure('validation', mensagem);

function statusDe(valor: unknown): StatusDeMidia {
  return STATUS_NO_GOOGLE[String(valor)] ?? 'outro';
}

function limiteSeguro(limite: number): number {
  return Math.min(Math.max(Math.trunc(limite) || 1, 1), LIMITE_MAXIMO);
}

function idNumerico(valor: string, rotulo: string): Result<string, Failure> {
  return DIGITOS.test(valor) ? ok(valor) : err(recusa(`Identificador de ${rotulo} inválido.`));
}

function clienteDaConta(conta: ContaDeMidia): Result<string, Failure> {
  if (!CLIENTE_DO_GOOGLE.test(conta.externalId)) return err(recusa('Identificador da conta Google Ads inválido.'));
  return ok(conta.externalId.replace(/-/g, ''));
}

function mensagemDoErro(corpo: unknown): string | null {
  const erro = objeto(objeto(corpo).error);
  for (const detalhe of lista(erro.details)) {
    for (const item of lista(objeto(detalhe).errors)) {
      const mensagem = texto(objeto(item).message);
      if (mensagem) return mensagem;
    }
  }
  return texto(erro.message);
}

function tokenDeDesenvolvedorRecusado(corpo: unknown): boolean {
  const erro = objeto(objeto(corpo).error);
  return lista(erro.details).some((detalhe) =>
    lista(objeto(detalhe).errors).some((item) => String(objeto(objeto(item).errorCode).authorizationError).startsWith('DEVELOPER_TOKEN')),
  );
}

function falhaDaResposta(status: number, corpo: unknown, credencial: CredencialDeMidia): Failure {
  const situacao = texto(objeto(objeto(corpo).error).status);
  if (tokenDeDesenvolvedorRecusado(corpo)) {
    return failure('unavailable', 'O developer token do Google Ads ainda não tem acesso para gerir esta conta.');
  }
  if (status === 401 || status === 403 || situacao === 'PERMISSION_DENIED' || situacao === 'UNAUTHENTICATED') return SEM_PERMISSAO_DE_GESTAO;
  if (status === 429 || situacao === 'RESOURCE_EXHAUSTED') return LIMITE_DA_PLATAFORMA;
  if (status === 400 || situacao === 'INVALID_ARGUMENT') return falhaDeValidacao(mensagemDoErro(corpo), credencial);
  if (status >= 400 && status < 500) return PLATAFORMA_RECUSOU;
  return PLATAFORMA_INDISPONIVEL;
}

export function criarGoogleAdsCliente(buscar: typeof fetch = globalThis.fetch): ClienteDeMidia {
  async function chamar(conta: ContaDeMidia, credencial: CredencialDeMidia, caminho: string, corpo: unknown): Promise<Result<Record<string, unknown>, Failure>> {
    const cliente = clienteDaConta(conta);
    if (!cliente.ok) return cliente;
    const resposta = await chamarJson(buscar, `${BASE_DA_API}/customers/${cliente.value}/${caminho}`, {
      method: 'POST',
      headers: { ...credencial.cabecalhos, Authorization: `Bearer ${credencial.token}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(corpo),
    });
    if (resposta === null) return err(PLATAFORMA_INDISPONIVEL);
    if (resposta.status < 200 || resposta.status >= 300) return err(falhaDaResposta(resposta.status, resposta.corpo, credencial));
    return ok(objeto(resposta.corpo));
  }

  async function consultar(conta: ContaDeMidia, credencial: CredencialDeMidia, query: string): Promise<Result<readonly Record<string, unknown>[], Failure>> {
    const resposta = await chamar(conta, credencial, 'googleAds:search', { query });
    if (!resposta.ok) return resposta;
    return ok(lista(resposta.value.results).map(objeto));
  }

  async function mutar(conta: ContaDeMidia, credencial: CredencialDeMidia, caminho: string, operacoes: readonly unknown[], opcoes: OpcoesDeEscrita) {
    return chamar(conta, credencial, caminho, { operations: operacoes, validateOnly: opcoes.validarSomente });
  }

  function campanhaDe(linha: Record<string, unknown>): Campanha {
    const campanha = objeto(linha.campaign);
    const orcamento = objeto(linha.campaignBudget);
    const fim = texto(campanha.endDate);
    return {
      id: String(campanha.id ?? ''),
      nome: texto(campanha.name) ?? '',
      status: statusDe(campanha.status),
      objetivo: texto(campanha.advertisingChannelType),
      orcamentoDiario: orcamento.amountMicros === undefined ? null : valorDeMicros(String(orcamento.amountMicros)),
      orcamentoCompartilhado: orcamento.explicitlyShared === true,
      inicio: texto(campanha.startDate),
      fim: fim === FIM_SEM_DATA ? null : fim,
    };
  }

  const TEXTO_MAXIMO_DA_CELULA = 120;

  function camel(campoGaql: string): string[] {
    return campoGaql.split('.').map((parte) => parte.replace(/_([a-z])/g, (_, letra: string) => letra.toUpperCase()));
  }

  function valorDoCaminho(linha: Record<string, unknown>, caminho: readonly string[]): unknown {
    let atual: unknown = linha;
    for (const parte of caminho) atual = objeto(atual)[parte];
    return atual;
  }

  function celula(valor: unknown, tipo: TipoDeColuna): string | number | null {
    if (valor === undefined || valor === null) return null;
    if (tipo === 'numero') return Number.isFinite(Number(valor)) ? Number(valor) : null;
    if (tipo === 'micros') return Number.isFinite(Number(valor)) ? valorDeMicros(String(valor)) : null;
    const texto = String(valor);
    return texto.length > TEXTO_MAXIMO_DA_CELULA ? `${texto.slice(0, TEXTO_MAXIMO_DA_CELULA - 1)}…` : texto;
  }

  return {
    async relatorio(conta, credencial, pedido) {
      const definicao = RELATORIOS_DO_GOOGLE.find((candidato) => candidato.nome === pedido.relatorio);
      if (!definicao) return err(recusa('Este relatório não existe no Google Ads.'));
      const filtros = [...definicao.filtros];
      if (definicao.usaPeriodo) {
        if (!pedido.periodo || !periodoValido(pedido.periodo.inicio, pedido.periodo.fim)) return err(recusa('Período inválido: use datas AAAA-MM-DD com início antes do fim.'));
        filtros.push(`segments.date BETWEEN '${pedido.periodo.inicio}' AND '${pedido.periodo.fim}'`);
      }
      if (pedido.campanhaId !== undefined) {
        const id = idNumerico(pedido.campanhaId, 'campanha');
        if (!id.ok) return id;
        filtros.push(`${definicao.campoDaCampanha} = ${id.value}`);
      }
      const limite = Math.min(Math.max(Math.trunc(pedido.limite), 1), LINHAS_MAXIMAS_DO_RELATORIO);
      const query = [
        `SELECT ${definicao.colunas.map((coluna) => coluna.gaql).join(', ')} FROM ${definicao.from}`,
        filtros.length > 0 ? `WHERE ${filtros.join(' AND ')}` : '',
        `ORDER BY ${definicao.ordem} LIMIT ${limite + 1}`,
      ]
        .filter((parte) => parte !== '')
        .join(' ');
      const linhas = await consultar(conta, credencial, query);
      if (!linhas.ok) return linhas;
      const caminhos = definicao.colunas.map((coluna) => ({ coluna, caminho: camel(coluna.gaql) }));
      const resultado: LinhaDeRelatorio[] = linhas.value.slice(0, limite).map((linha) =>
        Object.fromEntries(caminhos.map(({ coluna, caminho }) => [coluna.coluna, celula(valorDoCaminho(linha, caminho), coluna.tipo)])),
      );
      return ok({ colunas: definicao.colunas.map((coluna) => coluna.coluna), linhas: resultado, truncado: linhas.value.length > limite });
    },

    async listarCampanhas(conta, credencial, consulta) {
      const filtros: string[] = [];
      if (consulta.campanhaId !== undefined) {
        const id = idNumerico(consulta.campanhaId, 'campanha');
        if (!id.ok) return id;
        filtros.push(`campaign.id = ${id.value}`);
      }
      const filtravel = consulta.status === undefined || consulta.status === 'outro' ? null : STATUS_FILTRAVEL[consulta.status];
      filtros.push(filtravel ? `campaign.status = '${filtravel}'` : `campaign.status != 'REMOVED'`);
      const query = [
        'SELECT campaign.id, campaign.name, campaign.status, campaign.advertising_channel_type, campaign.start_date, campaign.end_date,',
        'campaign_budget.amount_micros, campaign_budget.explicitly_shared FROM campaign',
        `WHERE ${filtros.join(' AND ')} ORDER BY campaign.id LIMIT ${limiteSeguro(consulta.limite)}`,
      ].join(' ');
      const linhas = await consultar(conta, credencial, query);
      return linhas.ok ? ok(linhas.value.map(campanhaDe)) : linhas;
    },

    async listarGrupos(conta, credencial, consulta) {
      const filtros = [`ad_group.status != 'REMOVED'`];
      for (const [valor, campo, rotulo] of [
        [consulta.campanhaId, 'campaign.id', 'campanha'],
        [consulta.grupoId, 'ad_group.id', 'grupo'],
      ] as const) {
        if (valor === undefined) continue;
        const id = idNumerico(valor, rotulo);
        if (!id.ok) return id;
        filtros.push(`${campo} = ${id.value}`);
      }
      const query = `SELECT ad_group.id, ad_group.name, ad_group.status, campaign.id FROM ad_group WHERE ${filtros.join(' AND ')} ORDER BY ad_group.id LIMIT ${limiteSeguro(consulta.limite)}`;
      const linhas = await consultar(conta, credencial, query);
      if (!linhas.ok) return linhas;
      const grupos: GrupoDeAnuncios[] = linhas.value.map((linha) => ({
        id: String(objeto(linha.adGroup).id ?? ''),
        campanhaId: String(objeto(linha.campaign).id ?? ''),
        nome: texto(objeto(linha.adGroup).name) ?? '',
        status: statusDe(objeto(linha.adGroup).status),
        orcamentoDiario: null,
      }));
      return ok(grupos);
    },

    async listarAnuncios(conta, credencial, consulta) {
      const filtros = [`ad_group_ad.status != 'REMOVED'`];
      for (const [valor, campo, rotulo] of [
        [consulta.campanhaId, 'campaign.id', 'campanha'],
        [consulta.grupoId, 'ad_group.id', 'grupo'],
      ] as const) {
        if (valor === undefined) continue;
        const id = idNumerico(valor, rotulo);
        if (!id.ok) return id;
        filtros.push(`${campo} = ${id.value}`);
      }
      if (consulta.anuncioId !== undefined) {
        if (!ANUNCIO_DO_GOOGLE.test(consulta.anuncioId)) return err(recusa('Identificador de anúncio inválido.'));
        const [grupo, anuncio] = consulta.anuncioId.split('~');
        filtros.push(`ad_group.id = ${grupo}`, `ad_group_ad.ad.id = ${anuncio}`);
      }
      const query = [
        'SELECT ad_group_ad.ad.id, ad_group_ad.ad.name, ad_group_ad.ad.type, ad_group_ad.status, ad_group.id FROM ad_group_ad',
        `WHERE ${filtros.join(' AND ')} ORDER BY ad_group_ad.ad.id LIMIT ${limiteSeguro(consulta.limite)}`,
      ].join(' ');
      const linhas = await consultar(conta, credencial, query);
      if (!linhas.ok) return linhas;
      const anuncios: Anuncio[] = linhas.value.map((linha) => {
        const grupoId = String(objeto(linha.adGroup).id ?? '');
        const par = objeto(linha.adGroupAd);
        const anuncio = objeto(par.ad);
        const id = String(anuncio.id ?? '');
        return { id: `${grupoId}~${id}`, grupoId, nome: texto(anuncio.name) ?? `Anúncio ${id}`, status: statusDe(par.status), tipo: texto(anuncio.type) };
      });
      return ok(anuncios);
    },

    async desempenho(conta, credencial, periodo) {
      if (!periodoValido(periodo.inicio, periodo.fim)) return err(recusa('Período inválido: use datas AAAA-MM-DD com início antes do fim.'));
      const query = [
        'SELECT campaign.id, campaign.name, metrics.impressions, metrics.clicks, metrics.cost_micros, metrics.conversions, metrics.conversions_value FROM campaign',
        `WHERE segments.date BETWEEN '${periodo.inicio}' AND '${periodo.fim}' ORDER BY metrics.cost_micros DESC LIMIT 200`,
      ].join(' ');
      const linhas = await consultar(conta, credencial, query);
      if (!linhas.ok) return linhas;
      const resultado: LinhaDeDesempenho[] = linhas.value.map((linha) => {
        const metricas = objeto(linha.metrics);
        return {
          campanhaId: String(objeto(linha.campaign).id ?? ''),
          campanhaNome: texto(objeto(linha.campaign).name) ?? '',
          impressoes: numero(metricas.impressions),
          cliques: numero(metricas.clicks),
          gasto: valorDeMicros(numero(metricas.costMicros)),
          conversoes: numero(metricas.conversions),
          valorDasConversoes: metricas.conversionsValue === undefined ? null : numero(metricas.conversionsValue),
        };
      });
      return ok(resultado);
    },

    async mudarStatus(conta, credencial, pedido, opcoes) {
      const cliente = clienteDaConta(conta);
      if (!cliente.ok) return cliente;
      const status = STATUS_ENVIADO[pedido.status];
      const alvo = alvoDoStatus(cliente.value, pedido.nivel, pedido.id);
      if (!alvo.ok) return alvo;
      const resposta = await mutar(conta, credencial, alvo.value.caminho, [{ updateMask: 'status', update: { resourceName: alvo.value.recurso, status } }], opcoes);
      return resposta.ok ? ok(undefined) : resposta;
    },

    async mudarOrcamentoDiario(conta, credencial, pedido, opcoes) {
      const cliente = clienteDaConta(conta);
      if (!cliente.ok) return cliente;
      const id = idNumerico(pedido.campanhaId, 'campanha');
      if (!id.ok) return id;
      const linhas = await consultar(conta, credencial, `SELECT campaign.campaign_budget, campaign_budget.explicitly_shared FROM campaign WHERE campaign.id = ${id.value}`);
      if (!linhas.ok) return linhas;
      const linha = linhas.value[0];
      if (!linha) return err(failure('not_found', 'Campanha não encontrada nesta conta.'));
      if (objeto(linha.campaignBudget).explicitlyShared === true) {
        return err(recusa('Esta campanha usa um orçamento compartilhado com outras campanhas; mudar o valor afetaria todas elas.'));
      }
      const recurso = texto(objeto(linha.campaign).campaignBudget);
      if (recurso === null || !new RegExp(`^customers/${cliente.value}/campaignBudgets/\\d+$`).test(recurso)) {
        return err(PLATAFORMA_INDISPONIVEL);
      }
      const resposta = await mutar(
        conta,
        credencial,
        'campaignBudgets:mutate',
        [{ updateMask: 'amountMicros', update: { resourceName: recurso, amountMicros: String(microsDe(pedido.valor)) } }],
        opcoes,
      );
      return resposta.ok ? ok(undefined) : resposta;
    },

    async criarCampanha(conta, credencial, pedido, opcoes) {
      const cliente = clienteDaConta(conta);
      if (!cliente.ok) return cliente;
      const orcamentoTemporario = `customers/${cliente.value}/campaignBudgets/-1`;
      const campanha = {
        name: pedido.nome,
        status: 'PAUSED',
        advertisingChannelType: 'SEARCH',
        campaignBudget: orcamentoTemporario,
        networkSettings: { targetGoogleSearch: true, targetSearchNetwork: true, targetContentNetwork: false },
        containsEuPoliticalAdvertising: 'DOES_NOT_CONTAIN_EU_POLITICAL_ADVERTISING',
        [ESTRATEGIA_NO_GOOGLE[pedido.objetivo]]: {},
      };
      const orcamento = {
        resourceName: orcamentoTemporario,
        name: `${pedido.nome} - orçamento ${Date.now()}`,
        amountMicros: String(microsDe(pedido.orcamentoDiario)),
        deliveryMethod: 'STANDARD',
        explicitlyShared: false,
      };
      const resposta = await chamar(conta, credencial, 'googleAds:mutate', {
        mutateOperations: [{ campaignBudgetOperation: { create: orcamento } }, { campaignOperation: { create: campanha } }],
        validateOnly: opcoes.validarSomente,
      });
      if (!resposta.ok) return resposta;
      if (opcoes.validarSomente) return ok({ id: null });
      const criada = texto(objeto(objeto(lista(resposta.value.mutateOperationResponses)[1]).campaignResult).resourceName);
      const id = criada?.split('/').pop() ?? null;
      return id !== null && DIGITOS.test(id) ? ok({ id }) : err(PLATAFORMA_INDISPONIVEL);
    },
  };
}

function alvoDoStatus(cliente: string, nivel: 'campanha' | 'grupo' | 'anuncio', id: string): Result<{ caminho: string; recurso: string }, Failure> {
  if (nivel === 'anuncio') {
    if (!ANUNCIO_DO_GOOGLE.test(id)) return err(recusa('Identificador de anúncio inválido.'));
    return ok({ caminho: 'adGroupAds:mutate', recurso: `customers/${cliente}/adGroupAds/${id}` });
  }
  if (!DIGITOS.test(id)) return err(recusa(`Identificador de ${nivel} inválido.`));
  const colecao = nivel === 'campanha' ? 'campaigns' : 'adGroups';
  return ok({ caminho: `${colecao}:mutate`, recurso: `customers/${cliente}/${colecao}/${id}` });
}
