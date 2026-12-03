import { META_GRAPH_BASE } from '@/modules/connections/domain/metaGraphVersion';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import type { ClienteDeMidia, CredencialDeMidia, OpcoesDeEscrita } from '../application/portas.ts';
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
  const partes = [primeiraAcao(itens, GRUPOS_DE_ACOES_DE_COMPRA), primeiraAcao(itens, GRUPOS_DE_ACOES_DE_LEAD)].filter((valor): valor is number => valor !== null);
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

export function criarMetaAdsCliente(buscar: typeof fetch = globalThis.fetch): ClienteDeMidia {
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

  return {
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
