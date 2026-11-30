import { withTenant, withoutTenant, type TenantSession } from '@/shared/db/tenant';
import { normalizarUrlDaFonte } from '../domain/ancoragem.ts';
import type { ClientePublico, Lente } from '../domain/index.ts';
import {
  COLUNAS_DA_EXECUCAO,
  COLUNAS_DO_ACHADO,
  LIMITE_DA_LISTA_DE_ACHADOS,
  paraAchado,
  paraConfiguracao,
  paraExecucao,
  type AchadoDoDossie,
  type ConfiguracaoDePesquisa,
  type ExecucaoDePesquisa,
  type LinhaDeAchado,
  type LinhaDeConfiguracao,
  type LinhaDeExecucao,
  type NovoAchado,
} from './mercadoSql.ts';

export type EscopoDeMercado = { readonly organizationId: string; readonly clientId: string };
export type ExecucaoPendente = { readonly organizationId: string; readonly clientId: string; readonly id: string };

export type RecusaDaSolicitacao = 'cliente_inexistente' | 'desligada' | 'ja_em_andamento' | 'teto_do_dia';
export type ResultadoDaSolicitacao = { readonly ok: true; readonly execucao: ExecucaoDePesquisa } | { readonly ok: false; readonly motivo: RecusaDaSolicitacao };

export type RecusaDaReivindicacao = 'desligada' | 'teto_do_dia' | 'tentativas_esgotadas';
export const MAXIMO_DE_TENTATIVAS = 5;
export type UsoParcial = { readonly buscas: number; readonly tokensEntrada: number; readonly tokensSaida: number };
export type ResultadoDaReivindicacao = { readonly tipo: 'reivindicada'; readonly execucao: ExecucaoDePesquisa } | { readonly tipo: 'recusada'; readonly motivo: RecusaDaReivindicacao };

export type LenteProcessada = {
  readonly lente: Lente;
  readonly achados: readonly NovoAchado[];
  readonly buscas: number;
  readonly descartadosSemFonte: number;
  readonly descartadosPessoa: number;
  readonly descartadosInvalidos: number;
  readonly codigoDaFalha?: string;
  readonly tokensEntrada: number;
  readonly tokensSaida: number;
  readonly falhou: boolean;
};

export type ResultadoDoAvanco = {
  readonly execucao: ExecucaoDePesquisa;
  readonly criados: number;
  readonly repetidos: number;
  readonly recusadosPeloBanco: number;
};

export type EstadoFinal = 'concluida' | 'parcial' | 'falhou';

export type MercadoRepository = {
  solicitar(escopo: EscopoDeMercado, lentes: readonly Lente[]): Promise<ResultadoDaSolicitacao>;
  lerConfiguracao(organizationId: string): Promise<ConfiguracaoDePesquisa>;
  ultimaExecucao(escopo: EscopoDeMercado): Promise<ExecucaoDePesquisa | null>;
  listarAchados(escopo: EscopoDeMercado): Promise<readonly AchadoDoDossie[]>;
  arquivarAchado(escopo: EscopoDeMercado, achadoId: string): Promise<AchadoDoDossie | null>;
  descobrirPendentes(limite: number): Promise<readonly ExecucaoPendente[]>;
  reivindicar(organizationId: string, execucaoId: string, opcoes: { readonly leaseMs: number }): Promise<ResultadoDaReivindicacao | null>;
  lerClientePublico(escopo: EscopoDeMercado): Promise<ClientePublico | null>;
  gravarLente(organizationId: string, execucaoId: string, lente: LenteProcessada, opcoes: { readonly leaseMs: number }): Promise<ResultadoDoAvanco | null>;
  encerrar(organizationId: string, execucaoId: string, estado: EstadoFinal, erro: string | null, uso?: UsoParcial): Promise<ExecucaoDePesquisa | null>;
  liberarTrava(organizationId: string, execucaoId: string): Promise<void>;
};

const FUSO_DO_PRODUTO = 'America/Sao_Paulo';
const CHECK_VIOLATION = '23514';
const CAMPOS_PUBLICOS_DA_EMPRESA = ['nome_empresa', 'segmento', 'cidade', 'descricao_do_cliente', 'melhor_cliente_hoje'] as const;
const MAXIMO_DE_PRODUTOS_LIDOS = 8;
const MAXIMO_DE_CONCORRENTES_LIDOS = 30;

type Savepoint = { savepoint<T>(trabalho: (tx: TenantSession) => Promise<T>): Promise<T> };

const comSavepoint = <T>(tx: TenantSession, trabalho: (sp: TenantSession) => Promise<T>): Promise<T> => (tx as unknown as Savepoint).savepoint(trabalho);

const recusadoPeloBanco = (falha: unknown): boolean => typeof falha === 'object' && falha !== null && (falha as { code?: string }).code === CHECK_VIOLATION;

const travarOrganizacao = (tx: TenantSession, organizationId: string) =>
  tx`SELECT pg_advisory_xact_lock(hashtextextended(${`market_research_runs:org:${organizationId}`}, 0))`;

async function lerConfiguracaoNaTransacao(tx: TenantSession, organizationId: string): Promise<ConfiguracaoDePesquisa> {
  const linhas = (await tx`
    SELECT pesquisa_ligada, pesquisa_max_buscas_por_dossie, pesquisa_max_tokens_por_dossie, pesquisa_max_dossies_por_dia, pesquisa_ttl_dias
      FROM core.ai_settings WHERE organization_id = ${organizationId}
  `) as unknown as LinhaDeConfiguracao[];
  return paraConfiguracao(linhas[0]);
}

async function inserirAchado(tx: TenantSession, organizationId: string, clientId: string, execucaoId: string, achado: NovoAchado, fonteUrlNormalizada: string): Promise<boolean> {
  const criados = (await tx`
    INSERT INTO core.client_market_findings
      (organization_id, client_id, run_id, lente, nivel, tipo, entidade, titulo, resumo, trecho, fonte_url, fonte_url_normalizada, fonte_nome, fonte_dominio,
       classe_da_fonte, publicado_em, observado_em, valido_ate, nota_evidencia)
    SELECT ${organizationId}::uuid, ${clientId}::uuid, ${execucaoId}::uuid, ${achado.lente}, ${achado.nivel}, ${achado.tipo}, ${achado.entidade ?? null}, ${achado.titulo},
           ${achado.resumo}, ${achado.trecho}, ${achado.fonteUrl}, ${fonteUrlNormalizada}, ${achado.fonteNome}, ${achado.fonteDominio}, ${achado.classeDaFonte},
           ${achado.publicadoEm ?? null}::date, ${achado.observadoEm}::date, ${achado.validoAte}::date, ${achado.nota}
     WHERE NOT EXISTS (
       SELECT 1 FROM core.client_market_findings arquivado
        WHERE arquivado.client_id = ${clientId}::uuid AND arquivado.lente = ${achado.lente}
          AND arquivado.fonte_url_normalizada = ${fonteUrlNormalizada} AND arquivado.arquivado_em IS NOT NULL)
    ON CONFLICT (client_id, fonte_url_normalizada, lente, observado_em) DO NOTHING
    RETURNING id
  `) as unknown as { id: string }[];
  return criados.length === 1;
}

export function createMercadoRepository(): MercadoRepository {
  return {
    async solicitar(escopo, lentes) {
      return withTenant(escopo.organizationId, async (tx) => {
        await travarOrganizacao(tx, escopo.organizationId);
        await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`market_research_runs:${escopo.clientId}`}, 0))`;
        const clientes = (await tx`
          SELECT 1 AS ok FROM core.clients
           WHERE id = ${escopo.clientId} AND organization_id = ${escopo.organizationId} AND excluido_em IS NULL
        `) as unknown as unknown[];
        if (clientes.length === 0) return { ok: false, motivo: 'cliente_inexistente' } as const;

        const configuracao = await lerConfiguracaoNaTransacao(tx, escopo.organizationId);
        if (!configuracao.ligada) return { ok: false, motivo: 'desligada' } as const;

        const abertas = (await tx`
          SELECT 1 AS ok FROM core.market_research_runs
           WHERE client_id = ${escopo.clientId} AND organization_id = ${escopo.organizationId} AND estado IN ('pendente', 'em_andamento')
        `) as unknown as unknown[];
        if (abertas.length > 0) return { ok: false, motivo: 'ja_em_andamento' } as const;

        const [hoje] = (await tx`
          SELECT count(*)::int AS total FROM core.market_research_runs
           WHERE organization_id = ${escopo.organizationId}
             AND (criada_em AT TIME ZONE ${FUSO_DO_PRODUTO})::date = (now() AT TIME ZONE ${FUSO_DO_PRODUTO})::date
        `) as unknown as { total: number }[];
        if ((hoje?.total ?? 0) >= configuracao.maxDossiesPorDia) return { ok: false, motivo: 'teto_do_dia' } as const;

        const linhas = (await tx`
          INSERT INTO core.market_research_runs (organization_id, client_id, lentes)
          VALUES (${escopo.organizationId}, ${escopo.clientId}, ${lentes as string[]}::text[])
          RETURNING ${tx.unsafe(COLUNAS_DA_EXECUCAO)}
        `) as unknown as LinhaDeExecucao[];
        return { ok: true, execucao: paraExecucao(linhas[0]!) } as const;
      });
    },

    async lerConfiguracao(organizationId) {
      return withTenant(organizationId, (tx) => lerConfiguracaoNaTransacao(tx, organizationId));
    },

    async ultimaExecucao(escopo) {
      return withTenant(escopo.organizationId, async (tx) => {
        const linhas = (await tx`
          SELECT ${tx.unsafe(COLUNAS_DA_EXECUCAO)} FROM core.market_research_runs
           WHERE organization_id = ${escopo.organizationId} AND client_id = ${escopo.clientId}
           ORDER BY versao DESC LIMIT 1
        `) as unknown as LinhaDeExecucao[];
        return linhas[0] ? paraExecucao(linhas[0]) : null;
      });
    },

    async listarAchados(escopo) {
      return withTenant(escopo.organizationId, async (tx) => {
        const linhas = (await tx`
          SELECT ${tx.unsafe(COLUNAS_DO_ACHADO)} FROM core.client_market_findings
           WHERE organization_id = ${escopo.organizationId} AND client_id = ${escopo.clientId} AND arquivado_em IS NULL
           ORDER BY valido_ate DESC, observado_em DESC, id
           LIMIT ${LIMITE_DA_LISTA_DE_ACHADOS}
        `) as unknown as LinhaDeAchado[];
        return linhas.map(paraAchado);
      });
    },

    async arquivarAchado(escopo, achadoId) {
      return withTenant(escopo.organizationId, async (tx) => {
        const linhas = (await tx`
          UPDATE core.client_market_findings SET arquivado_em = now()
           WHERE id = ${achadoId} AND organization_id = ${escopo.organizationId} AND client_id = ${escopo.clientId} AND arquivado_em IS NULL
          RETURNING ${tx.unsafe(COLUNAS_DO_ACHADO)}
        `) as unknown as LinhaDeAchado[];
        return linhas[0] ? paraAchado(linhas[0]) : null;
      });
    },

    async descobrirPendentes(limite) {
      return withoutTenant(async (tx) => {
        const linhas = (await tx`
          SELECT organization_id, client_id, id FROM core.market_runs_pendentes(${limite}::int)
        `) as unknown as { organization_id: string; client_id: string; id: string }[];
        return linhas.map((linha) => ({ organizationId: linha.organization_id, clientId: linha.client_id, id: linha.id }));
      });
    },

    async reivindicar(organizationId, execucaoId, opcoes) {
      return withTenant(organizationId, async (tx) => {
        await travarOrganizacao(tx, organizationId);
        const candidatas = (await tx`
          SELECT estado, tentativas FROM core.market_research_runs
           WHERE id = ${execucaoId} AND organization_id = ${organizationId}
             AND (estado = 'pendente' OR (estado = 'em_andamento' AND (lease_ate IS NULL OR lease_ate < now())))
           FOR UPDATE SKIP LOCKED
        `) as unknown as { estado: string; tentativas: number }[];
        if (candidatas.length === 0) return null;

        if (candidatas[0]!.tentativas + 1 > MAXIMO_DE_TENTATIVAS) {
          await tx`
            UPDATE core.market_research_runs
               SET estado = 'falhou', erro = 'tentativas_esgotadas', tentativas = tentativas + 1, lease_ate = NULL
             WHERE id = ${execucaoId} AND organization_id = ${organizationId}
          `;
          return { tipo: 'recusada', motivo: 'tentativas_esgotadas' } as const;
        }

        if (candidatas[0]!.estado === 'pendente') {
          const configuracao = await lerConfiguracaoNaTransacao(tx, organizationId);
          const [hoje] = (await tx`
            SELECT count(*)::int AS total FROM core.market_research_runs
             WHERE organization_id = ${organizationId} AND id <> ${execucaoId}
               AND (iniciada_em AT TIME ZONE ${FUSO_DO_PRODUTO})::date = (now() AT TIME ZONE ${FUSO_DO_PRODUTO})::date
          `) as unknown as { total: number }[];
          const recusa = !configuracao.ligada ? ('desligada' as const) : (hoje?.total ?? 0) >= configuracao.maxDossiesPorDia ? ('teto_do_dia' as const) : null;
          if (recusa !== null) {
            await tx`
              UPDATE core.market_research_runs
                 SET estado = 'falhou', erro = ${recusa === 'desligada' ? 'pesquisa_desligada' : 'teto_de_dossies_do_dia'}, lease_ate = NULL
               WHERE id = ${execucaoId} AND organization_id = ${organizationId}
            `;
            return { tipo: 'recusada', motivo: recusa } as const;
          }
        }

        const linhas = (await tx`
          UPDATE core.market_research_runs
             SET estado = 'em_andamento', tentativas = tentativas + 1, iniciada_em = coalesce(iniciada_em, now()), lease_ate = now() + make_interval(secs => ${opcoes.leaseMs / 1000})
           WHERE id = ${execucaoId} AND organization_id = ${organizationId}
          RETURNING ${tx.unsafe(COLUNAS_DA_EXECUCAO)}
        `) as unknown as LinhaDeExecucao[];
        return { tipo: 'reivindicada', execucao: paraExecucao(linhas[0]!) } as const;
      });
    },

    async lerClientePublico(escopo) {
      return withTenant(escopo.organizationId, async (tx) => {
        const clientes = (await tx`
          SELECT name, segment FROM core.clients
           WHERE id = ${escopo.clientId} AND organization_id = ${escopo.organizationId} AND excluido_em IS NULL
        `) as unknown as { name: string; segment: string | null }[];
        const cliente = clientes[0];
        if (!cliente) return null;
        const campos = (await tx`
          SELECT field_key, value #>> '{}' AS texto FROM core.client_context_entries
           WHERE client_id = ${escopo.clientId} AND organization_id = ${escopo.organizationId} AND section IN ('empresa', 'publico')
             AND field_key = ANY(${CAMPOS_PUBLICOS_DA_EMPRESA as unknown as string[]}::text[])
             AND review = 'confirmado' AND jsonb_typeof(value) = 'string'
        `) as unknown as { field_key: string; texto: string }[];
        const concorrentes = (await tx`
          SELECT data ->> 'nome' AS nome FROM core.client_context_items
           WHERE client_id = ${escopo.clientId} AND organization_id = ${escopo.organizationId} AND section = 'mercado' AND list_key = 'concorrentes'
             AND review = 'confirmado'
           ORDER BY position, id LIMIT ${MAXIMO_DE_CONCORRENTES_LIDOS}
        `) as unknown as { nome: string | null }[];
        const produtos = (await tx`
          SELECT data ->> 'nome' AS nome FROM core.client_context_items
           WHERE client_id = ${escopo.clientId} AND organization_id = ${escopo.organizationId} AND section = 'produtos' AND list_key = 'produtos'
             AND review = 'confirmado'
           ORDER BY position, id LIMIT ${MAXIMO_DE_PRODUTOS_LIDOS}
        `) as unknown as { nome: string | null }[];
        const porCampo = new Map(campos.map((campo) => [campo.field_key, campo.texto]));
        return {
          descricao: porCampo.get('descricao_do_cliente'),
          setor: porCampo.get('segmento') ?? cliente.segment ?? undefined,
          praca: porCampo.get('cidade'),
          produtos: produtos.map((item) => item.nome).filter((nome): nome is string => typeof nome === 'string'),
          publicoAlvo: porCampo.get('melhor_cliente_hoje'),
          nomesParaOcultar: [porCampo.get('nome_empresa'), cliente.name].filter((nome): nome is string => typeof nome === 'string'),
          concorrentes: concorrentes.map((item) => item.nome).filter((nome): nome is string => typeof nome === 'string'),
        };
      });
    },

    async gravarLente(organizationId, execucaoId, lente, opcoes) {
      return withTenant(organizationId, async (tx) => {
        const atuais = (await tx`
          SELECT client_id, estado, lentes_concluidas || lentes_com_falha AS processadas FROM core.market_research_runs
           WHERE id = ${execucaoId} AND organization_id = ${organizationId} FOR UPDATE
        `) as unknown as { client_id: string; estado: string; processadas: string[] }[];
        const atual = atuais[0];
        if (!atual || atual.estado !== 'em_andamento' || atual.processadas.includes(lente.lente)) return null;

        let criados = 0;
        let repetidos = 0;
        let recusados = 0;
        for (const achado of lente.achados) {
          try {
            const normalizada = normalizarUrlDaFonte(achado.fonteUrl);
            if (normalizada === null) {
              recusados += 1;
              continue;
            }
            const criado = await comSavepoint(tx, (sp) => inserirAchado(sp, organizationId, atual.client_id, execucaoId, achado, normalizada));
            if (criado) criados += 1;
            else repetidos += 1;
          } catch (falha) {
            if (!recusadoPeloBanco(falha)) throw falha;
            recusados += 1;
          }
        }

        const linhas = (await tx`
          UPDATE core.market_research_runs
             SET buscas = buscas + ${lente.buscas},
                 achados = achados + ${criados},
                 descartados_sem_fonte = descartados_sem_fonte + ${lente.descartadosSemFonte},
                 descartados_pessoa = descartados_pessoa + ${lente.descartadosPessoa},
                 descartados_invalidos = descartados_invalidos + ${lente.descartadosInvalidos + recusados},
                 erro_de_lente = coalesce(${lente.codigoDaFalha ?? null}::text, erro_de_lente),
                 tokens_entrada = tokens_entrada + ${lente.tokensEntrada},
                 tokens_saida = tokens_saida + ${lente.tokensSaida},
                 lentes_concluidas = CASE WHEN ${lente.falhou} THEN lentes_concluidas ELSE array_append(lentes_concluidas, ${lente.lente}) END,
                 lentes_com_falha = CASE WHEN ${lente.falhou} THEN array_append(lentes_com_falha, ${lente.lente}) ELSE lentes_com_falha END,
                 tentativas = 0,
                 lease_ate = now() + make_interval(secs => ${opcoes.leaseMs / 1000})
           WHERE id = ${execucaoId} AND organization_id = ${organizationId}
          RETURNING ${tx.unsafe(COLUNAS_DA_EXECUCAO)}
        `) as unknown as LinhaDeExecucao[];
        return { execucao: paraExecucao(linhas[0]!), criados, repetidos, recusadosPeloBanco: recusados };
      });
    },

    async encerrar(organizationId, execucaoId, estado, erro, uso) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`
          UPDATE core.market_research_runs
             SET estado = ${estado}, erro = ${erro}, lease_ate = NULL,
                 buscas = buscas + ${uso?.buscas ?? 0},
                 tokens_entrada = tokens_entrada + ${uso?.tokensEntrada ?? 0},
                 tokens_saida = tokens_saida + ${uso?.tokensSaida ?? 0}
           WHERE id = ${execucaoId} AND organization_id = ${organizationId} AND estado IN ('pendente', 'em_andamento')
          RETURNING ${tx.unsafe(COLUNAS_DA_EXECUCAO)}
        `) as unknown as LinhaDeExecucao[];
        return linhas[0] ? paraExecucao(linhas[0]) : null;
      });
    },

    async liberarTrava(organizationId, execucaoId) {
      await withTenant(organizationId, async (tx) => {
        await tx`
          UPDATE core.market_research_runs
             SET lease_ate = NULL
           WHERE id = ${execucaoId} AND organization_id = ${organizationId} AND estado = 'em_andamento'
        `;
      });
    },
  };
}
