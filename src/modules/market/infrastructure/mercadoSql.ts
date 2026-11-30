import type { ClasseDaFonte, Lente, NotaDaFonte, Nivel } from '../domain/index.ts';

export const ESTADOS_DA_PESQUISA = ['pendente', 'em_andamento', 'concluida', 'parcial', 'falhou'] as const;
export type EstadoDaPesquisa = (typeof ESTADOS_DA_PESQUISA)[number];

export const LIMITE_DA_LISTA_DE_ACHADOS = 200;

export type ConfiguracaoDePesquisa = {
  readonly ligada: boolean;
  readonly maxBuscasPorDossie: number;
  readonly maxTokensPorDossie: number;
  readonly maxDossiesPorDia: number;
  readonly ttlDias: number;
};

export const CONFIGURACAO_PADRAO_DA_PESQUISA: ConfiguracaoDePesquisa = {
  ligada: false,
  maxBuscasPorDossie: 30,
  maxTokensPorDossie: 300_000,
  maxDossiesPorDia: 5,
  ttlDias: 30,
};

export type ExecucaoDePesquisa = {
  readonly id: string;
  readonly organizationId: string;
  readonly clientId: string;
  readonly versao: number;
  readonly estado: EstadoDaPesquisa;
  readonly lentes: readonly Lente[];
  readonly lentesConcluidas: readonly Lente[];
  readonly lentesComFalha: readonly Lente[];
  readonly buscas: number;
  readonly achados: number;
  readonly descartadosSemFonte: number;
  readonly descartadosPessoa: number;
  readonly descartadosInvalidos: number;
  readonly tokensEntrada: number;
  readonly tokensSaida: number;
  readonly criadaEm: Date;
  readonly iniciadaEm: Date | null;
  readonly concluidaEm: Date | null;
  readonly erro: string | null;
  readonly erroDeLente: string | null;
};

export type AchadoDoDossie = {
  readonly id: string;
  readonly runId: string;
  readonly lente: Lente;
  readonly nivel: Nivel;
  readonly tipo: string;
  readonly entidade: string | null;
  readonly titulo: string;
  readonly resumo: string;
  readonly trecho: string;
  readonly fonteUrl: string;
  readonly fonteNome: string;
  readonly fonteDominio: string;
  readonly classeDaFonte: ClasseDaFonte;
  readonly publicadoEm: string | null;
  readonly observadoEm: string;
  readonly validoAte: string;
  readonly nota: NotaDaFonte;
};

export type NovoAchado = Omit<AchadoDoDossie, 'id' | 'runId' | 'entidade' | 'publicadoEm'> & {
  readonly entidade?: string | undefined;
  readonly publicadoEm?: string | undefined;
};

export const COLUNAS_DA_EXECUCAO = `id, organization_id, client_id, versao, estado, lentes, lentes_concluidas, lentes_com_falha, buscas, achados,
  descartados_sem_fonte, descartados_pessoa, descartados_invalidos, tokens_entrada::float8 AS tokens_entrada, tokens_saida::float8 AS tokens_saida,
  criada_em, iniciada_em, concluida_em, erro, erro_de_lente`;

export type LinhaDeExecucao = {
  id: string;
  organization_id: string;
  client_id: string;
  versao: number;
  estado: EstadoDaPesquisa;
  lentes: Lente[];
  lentes_concluidas: Lente[];
  lentes_com_falha: Lente[];
  buscas: number;
  achados: number;
  descartados_sem_fonte: number;
  descartados_pessoa: number;
  descartados_invalidos: number;
  tokens_entrada: number;
  tokens_saida: number;
  criada_em: Date;
  iniciada_em: Date | null;
  concluida_em: Date | null;
  erro: string | null;
  erro_de_lente: string | null;
};

export const paraExecucao = (linha: LinhaDeExecucao): ExecucaoDePesquisa => ({
  id: linha.id,
  organizationId: linha.organization_id,
  clientId: linha.client_id,
  versao: linha.versao,
  estado: linha.estado,
  lentes: linha.lentes,
  lentesConcluidas: linha.lentes_concluidas,
  lentesComFalha: linha.lentes_com_falha,
  buscas: linha.buscas,
  achados: linha.achados,
  descartadosSemFonte: linha.descartados_sem_fonte,
  descartadosPessoa: linha.descartados_pessoa,
  descartadosInvalidos: linha.descartados_invalidos,
  tokensEntrada: Number(linha.tokens_entrada),
  tokensSaida: Number(linha.tokens_saida),
  criadaEm: linha.criada_em,
  iniciadaEm: linha.iniciada_em,
  concluidaEm: linha.concluida_em,
  erro: linha.erro,
  erroDeLente: linha.erro_de_lente,
});

export const COLUNAS_DO_ACHADO = `id, run_id, lente, nivel, tipo, entidade, titulo, resumo, trecho, fonte_url, fonte_nome, fonte_dominio,
  classe_da_fonte, publicado_em::text AS publicado_em, observado_em::text AS observado_em, valido_ate::text AS valido_ate, nota_evidencia`;

export type LinhaDeAchado = {
  id: string;
  run_id: string;
  lente: Lente;
  nivel: Nivel;
  tipo: string;
  entidade: string | null;
  titulo: string;
  resumo: string;
  trecho: string;
  fonte_url: string;
  fonte_nome: string;
  fonte_dominio: string;
  classe_da_fonte: ClasseDaFonte;
  publicado_em: string | null;
  observado_em: string;
  valido_ate: string;
  nota_evidencia: NotaDaFonte;
};

export const paraAchado = (linha: LinhaDeAchado): AchadoDoDossie => ({
  id: linha.id,
  runId: linha.run_id,
  lente: linha.lente,
  nivel: linha.nivel,
  tipo: linha.tipo,
  entidade: linha.entidade,
  titulo: linha.titulo,
  resumo: linha.resumo,
  trecho: linha.trecho,
  fonteUrl: linha.fonte_url,
  fonteNome: linha.fonte_nome,
  fonteDominio: linha.fonte_dominio,
  classeDaFonte: linha.classe_da_fonte,
  publicadoEm: linha.publicado_em,
  observadoEm: linha.observado_em,
  validoAte: linha.valido_ate,
  nota: linha.nota_evidencia,
});

export type LinhaDeConfiguracao = {
  pesquisa_ligada: boolean;
  pesquisa_max_buscas_por_dossie: number;
  pesquisa_max_tokens_por_dossie: number;
  pesquisa_max_dossies_por_dia: number;
  pesquisa_ttl_dias: number;
};

export const paraConfiguracao = (linha: LinhaDeConfiguracao | undefined): ConfiguracaoDePesquisa =>
  linha === undefined
    ? CONFIGURACAO_PADRAO_DA_PESQUISA
    : {
        ligada: linha.pesquisa_ligada,
        maxBuscasPorDossie: linha.pesquisa_max_buscas_por_dossie,
        maxTokensPorDossie: linha.pesquisa_max_tokens_por_dossie,
        maxDossiesPorDia: linha.pesquisa_max_dossies_por_dia,
        ttlDias: linha.pesquisa_ttl_dias,
      };
