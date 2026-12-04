import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import { CATALOGO_DE_DADOS } from './catalogo.ts';
import type { ConjuntoDeDados } from './conjunto.ts';

export const DIAS_MAXIMOS_DO_PERIODO = 400;
export const DIAS_PADRAO_DO_PERIODO = 30;
export const LIMITE_PADRAO = 50;
export const LIMITE_MAXIMO = 200;
export const AGRUPAMENTOS_MAXIMOS = 3;
export const FILTROS_MAXIMOS = 5;
export const TAMANHO_MAXIMO_DO_FILTRO = 200;

export const DIAS_DA_JANELA_DA_FOTO = 14;
export const DIMENSAO_DIA = 'dia';
export const DIMENSAO_MES = 'mes_calendario';

const DATA = /^\d{4}-\d{2}-\d{2}$/;
const MS_POR_DIA = 86_400_000;

export type PedidoDeConsulta = {
  readonly conjunto: string;
  readonly clienteId?: string;
  readonly de?: string;
  readonly ate?: string;
  readonly agrupar?: readonly string[];
  readonly metricas?: readonly string[];
  readonly filtros?: readonly { readonly coluna: string; readonly valor: string }[];
  readonly ordenarPor?: string;
  readonly direcao?: 'asc' | 'desc';
  readonly limite?: number;
};

export type EscopoDeDados = {
  readonly organizationId: string;
  readonly clienteIds: readonly string[] | null;
};

export type ConsultaMontada = {
  readonly sql: string;
  readonly parametros: Readonly<Record<string, string | boolean | readonly string[]>>;
  readonly colunas: readonly string[];
  readonly limite: number;
  readonly conjunto: ConjuntoDeDados;
  readonly periodo: { readonly de: string; readonly ate: string } | null;
};

const recusa = (mensagem: string): Failure => failure('validation', mensagem);

export function conjuntoPorNome(nome: string): ConjuntoDeDados | undefined {
  return CATALOGO_DE_DADOS.find((conjunto) => conjunto.nome === nome);
}

function dataValida(valor: string): Date | null {
  if (!DATA.test(valor)) return null;
  const data = new Date(`${valor}T00:00:00Z`);
  return Number.isNaN(data.getTime()) || data.toISOString().slice(0, 10) !== valor ? null : data;
}

function umDia(data: Date): string {
  return data.toISOString().slice(0, 10);
}

function periodoDoPedido(pedido: PedidoDeConsulta, hoje: Date): Result<{ de: string; ate: string }, Failure> {
  const fim = pedido.ate === undefined ? new Date(hoje.getTime() - MS_POR_DIA) : dataValida(pedido.ate);
  if (!fim) return err(recusa('A data final precisa estar no formato AAAA-MM-DD.'));
  const inicio = pedido.de === undefined ? new Date(fim.getTime() - (DIAS_PADRAO_DO_PERIODO - 1) * MS_POR_DIA) : dataValida(pedido.de);
  if (!inicio) return err(recusa('A data inicial precisa estar no formato AAAA-MM-DD.'));
  if (inicio.getTime() > fim.getTime()) return err(recusa('A data inicial não pode ser depois da final.'));
  if ((fim.getTime() - inicio.getTime()) / MS_POR_DIA + 1 > DIAS_MAXIMOS_DO_PERIODO) {
    return err(recusa(`O período máximo é de ${DIAS_MAXIMOS_DO_PERIODO} dias. Divida a consulta em períodos menores.`));
  }
  return ok({ de: umDia(inicio), ate: umDia(fim) });
}

const crase = (identificador: string): string => `\`${identificador}\``;

function expressaoDoAgrupamento(conjunto: ConjuntoDeDados, nome: string): { expressao: string; alias: string } | null {
  if (nome === DIMENSAO_DIA && conjunto.colunaDeData && conjunto.tipo !== 'cadastro') {
    return { expressao: `CAST(${crase(conjunto.colunaDeData)} AS STRING)`, alias: DIMENSAO_DIA };
  }
  if (nome === DIMENSAO_MES && conjunto.colunaDeData && conjunto.tipo !== 'cadastro') {
    return { expressao: `FORMAT_DATE('%Y-%m', ${crase(conjunto.colunaDeData)})`, alias: DIMENSAO_MES };
  }
  return conjunto.dimensoes.includes(nome) ? { expressao: crase(nome), alias: nome } : null;
}

function filtroDoEscopo(escopo: EscopoDeDados, clienteId: string | undefined): { sql: string; parametros: Record<string, string | boolean | readonly string[]> } {
  const base = 'organization_id = @org AND cliente_atual_id IS NOT NULL';
  if (clienteId !== undefined) return { sql: `${base} AND cliente_atual_id = @cliente`, parametros: { org: escopo.organizationId, cliente: clienteId } };
  if (escopo.clienteIds === null) return { sql: base, parametros: { org: escopo.organizationId } };
  return { sql: `${base} AND cliente_atual_id IN UNNEST(@clientes)`, parametros: { org: escopo.organizationId, clientes: escopo.clienteIds } };
}

export function montarConsulta(pedido: PedidoDeConsulta, escopo: EscopoDeDados, destino: { projeto: string; dataset: string }, hoje: Date): Result<ConsultaMontada, Failure> {
  const conjunto = conjuntoPorNome(pedido.conjunto);
  if (!conjunto) return err(recusa('Conjunto de dados desconhecido. Use dados_catalogo para ver os disponíveis.'));
  if (pedido.clienteId !== undefined && escopo.clienteIds !== null && !escopo.clienteIds.includes(pedido.clienteId)) {
    return err(failure('not_found', 'Cliente não encontrado.'));
  }

  const agrupar = pedido.agrupar ?? [];
  if (agrupar.length > AGRUPAMENTOS_MAXIMOS) return err(recusa(`Agrupe por no máximo ${AGRUPAMENTOS_MAXIMOS} colunas.`));
  if (new Set(agrupar).size !== agrupar.length) return err(recusa('Há coluna repetida em agrupar.'));
  const grupos: { expressao: string; alias: string }[] = [];
  for (const nome of agrupar) {
    const grupo = expressaoDoAgrupamento(conjunto, nome);
    if (!grupo) return err(recusa(`Coluna "${nome}" não pode ser usada em agrupar neste conjunto. Use dados_catalogo.`));
    grupos.push(grupo);
  }
  const metricasPedidas = pedido.metricas ?? [];
  const agregar = agrupar.length > 0 || metricasPedidas.length > 0;
  if (agregar && conjunto.dimensoes.includes('moeda') && !agrupar.includes('moeda')) grupos.push({ expressao: crase('moeda'), alias: 'moeda' });

  const metricas: { nome: string; expressao: string }[] = [];
  for (const nome of metricasPedidas) {
    const metrica = conjunto.metricas.find((candidata) => candidata.nome === nome);
    const contagem = conjunto.contagens?.find((candidata) => candidata.nome === nome);
    if (metrica) metricas.push({ nome, expressao: `${metrica.agregacao === 'soma' ? 'SUM' : 'AVG'}(${crase(nome)})` });
    else if (contagem) metricas.push({ nome, expressao: contagem.expressao });
    else return err(recusa(`Métrica "${nome}" não existe neste conjunto. Use dados_catalogo.`));
  }
  if (new Set(metricasPedidas).size !== metricasPedidas.length) return err(recusa('Há métrica repetida em metricas.'));
  if (!agregar && conjunto.semLinhaBruta) {
    return err(recusa('Este conjunto não devolve linhas individuais. Informe agrupar e/ou metricas (por exemplo metricas: ["negociacoes"] com agrupar: ["etapa_nome"]).'));
  }

  const filtros = pedido.filtros ?? [];
  if (filtros.length > FILTROS_MAXIMOS) return err(recusa(`Use no máximo ${FILTROS_MAXIMOS} filtros.`));
  const parametros: Record<string, string | boolean | readonly string[]> = {};
  const condicoes: string[] = [];
  for (const [indice, filtro] of filtros.entries()) {
    if (!conjunto.dimensoes.includes(filtro.coluna)) return err(recusa(`Coluna "${filtro.coluna}" não aceita filtro neste conjunto.`));
    if (filtro.valor.length === 0 || filtro.valor.length > TAMANHO_MAXIMO_DO_FILTRO) return err(recusa('Valor de filtro vazio ou longo demais.'));
    parametros[`f${indice}`] = filtro.valor;
    condicoes.push(`${crase(filtro.coluna)} = @f${indice}`);
  }

  const escopado = filtroDoEscopo(escopo, pedido.clienteId);
  Object.assign(parametros, escopado.parametros);
  const clausulas = [escopado.sql, ...condicoes];

  let periodo: { de: string; ate: string } | null = null;
  const origem = `\`${destino.projeto}.${destino.dataset}.${conjunto.view}\``;
  if (conjunto.tipo === 'diaria' && conjunto.colunaDeData) {
    const calculado = periodoDoPedido(pedido, hoje);
    if (!calculado.ok) return calculado;
    periodo = calculado.value;
    parametros.de = periodo.de;
    parametros.ate = periodo.ate;
    clausulas.push(`${crase(conjunto.colunaDeData)} BETWEEN DATE(@de) AND DATE(@ate)`);
  } else if (conjunto.tipo === 'snapshot' && conjunto.colunaDeData) {
    const data = crase(conjunto.colunaDeData);
    const chaves = (conjunto.chaveDaFoto ?? []).map(crase);
    const janela = `${data} >= DATE_SUB(CURRENT_DATE(), INTERVAL ${DIAS_DA_JANELA_DA_FOTO} DAY)`;
    const subconsulta = `SELECT AS STRUCT ${[...chaves, `MAX(${data})`].join(', ')} FROM ${origem} WHERE ${escopado.sql} AND ${janela}${chaves.length > 0 ? ` GROUP BY ${chaves.join(', ')}` : ''}`;
    clausulas.push(janela, `STRUCT(${[...chaves, data].join(', ')}) IN (${subconsulta})`);
  } else if (conjunto.tipo === 'cadastro') {
    clausulas.push('atual = TRUE');
  }

  const limitePedido = pedido.limite ?? LIMITE_PADRAO;
  if (!Number.isFinite(limitePedido)) return err(recusa('O limite precisa ser um número.'));
  const limite = Math.min(Math.max(Math.trunc(limitePedido), 1), LIMITE_MAXIMO);
  let selecao: string[];
  let colunas: string[];
  let ordem: string;
  const direcao = pedido.direcao === 'asc' ? 'ASC' : 'DESC';

  if (agregar) {
    const medidas = metricas.map((metrica) => `${metrica.expressao} AS ${crase(metrica.nome)}`);
    selecao = [...grupos.map((grupo) => `${grupo.expressao} AS ${crase(grupo.alias)}`), ...medidas];
    colunas = [...grupos.map((grupo) => grupo.alias), ...metricas.map((metrica) => metrica.nome)];
    const alvo = pedido.ordenarPor ?? metricas[0]?.nome ?? grupos[0]?.alias;
    if (alvo === undefined || !colunas.includes(alvo)) return err(recusa('ordenarPor precisa ser uma coluna do resultado.'));
    ordem = `ORDER BY ${crase(alvo)} ${direcao}`;
  } else {
    const medidas = conjunto.metricas.map((metrica) => metrica.nome);
    colunas = [...(conjunto.colunaDeData && conjunto.tipo !== 'cadastro' ? [conjunto.colunaDeData] : []), ...conjunto.dimensoes, ...medidas];
    selecao = colunas.map((nome) => (nome === conjunto.colunaDeData ? `CAST(${crase(nome)} AS STRING) AS ${crase(nome)}` : crase(nome)));
    const alvo = pedido.ordenarPor ?? (conjunto.colunaDeData && conjunto.tipo !== 'cadastro' ? conjunto.colunaDeData : undefined);
    if (alvo !== undefined && !colunas.includes(alvo)) return err(recusa('ordenarPor precisa ser uma coluna do resultado.'));
    ordem = alvo === undefined ? '' : `ORDER BY ${crase(alvo)} ${direcao}`;
  }

  const agrupamento = agregar && grupos.length > 0 ? `GROUP BY ${grupos.map((_, indice) => String(indice + 1)).join(', ')}` : '';
  const sql = [`SELECT ${selecao.join(', ')}`, `FROM ${origem}`, `WHERE ${clausulas.join(' AND ')}`, agrupamento, ordem, `LIMIT ${limite + 1}`].filter((parte) => parte !== '').join('\n');
  return ok({ sql, parametros, colunas, limite, conjunto, periodo });
}
