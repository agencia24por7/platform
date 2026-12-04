import type { PreviaDaAcao } from '@/modules/ia/domain/ferramenta';
import { withTenant, type TenantSession } from '@/shared/db/tenant';
import type { ConfiguracaoRepository, ConversasRepository } from '../application/portas.ts';
import type { Acao, ClienteDaConversa, Conversa, FerramentaUsada, Mensagem } from '../domain/conversa.ts';

type ConversaRow = {
  id: string;
  organization_id: string;
  owner_id: string;
  title: string;
  created_at: Date;
  updated_at: Date;
  clients: ClienteDaConversa[] | null;
};

type MensagemRow = { id: string; role: Mensagem['papel']; content: string; tools: FerramentaUsada[]; created_at: Date };

type AcaoRow = {
  id: string;
  conversation_id: string;
  organization_id: string;
  client_id: string;
  tool: string;
  tool_class: Acao['classe'];
  input: Record<string, unknown>;
  preview: PreviaDaAcao;
  status: Acao['estado'];
  automatic: boolean;
  outcome: string | null;
  created_at: Date;
  expires_at: Date;
};

const conversa = (row: ConversaRow): Conversa => ({
  id: row.id,
  organizationId: row.organization_id,
  donoId: row.owner_id,
  titulo: row.title,
  clientes: row.clients ?? [],
  criadaEm: row.created_at,
  atualizadaEm: row.updated_at,
});

const mensagem = (row: MensagemRow): Mensagem => ({
  id: String(row.id),
  papel: row.role,
  texto: row.content,
  ferramentas: row.tools,
  criadaEm: row.created_at,
});

const acao = (row: AcaoRow): Acao => ({
  id: row.id,
  conversaId: row.conversation_id,
  organizationId: row.organization_id,
  clienteId: row.client_id,
  ferramenta: row.tool,
  classe: row.tool_class,
  entrada: row.input,
  previa: row.preview,
  estado: row.status,
  automatica: row.automatic,
  desfecho: row.outcome,
  criadaEm: row.created_at,
  venceEm: row.expires_at,
});

async function conversasCom(tx: TenantSession, conversaId: string | null, limite: number): Promise<ConversaRow[]> {
  return (await tx`
    SELECT c.id, c.organization_id, c.owner_id, c.title, c.created_at, c.updated_at,
           (SELECT jsonb_agg(jsonb_build_object('id', k.id, 'nome', k.name) ORDER BY k.name)
              FROM core.agent_conversation_clients v
              JOIN core.clients k ON k.id = v.client_id
             WHERE v.conversation_id = c.id) AS clients
      FROM core.agent_conversations c
     WHERE ${conversaId}::uuid IS NULL OR c.id = ${conversaId}::uuid
     ORDER BY c.updated_at DESC
     LIMIT ${limite}`) as unknown as ConversaRow[];
}

async function vincular(tx: TenantSession, organizationId: string, conversaId: string, clienteIds: readonly string[]): Promise<boolean> {
  if (clienteIds.length === 0) return true;
  const inseridos = (await tx`
    INSERT INTO core.agent_conversation_clients (conversation_id, organization_id, client_id)
    SELECT ${conversaId}::uuid, ${organizationId}::uuid, k.id
      FROM core.clients k
     WHERE k.id = ANY(${[...clienteIds]}::uuid[])
    ON CONFLICT DO NOTHING
    RETURNING client_id`) as unknown as { client_id: string }[];
  return inseridos.length === clienteIds.length;
}

class VinculoRecusado extends Error {}

const JANELA_DOS_AUMENTOS_MS = 72 * 3_600_000;

export function createConversasRepository(): ConversasRepository {
  return {
    async criar(input) {
      try {
        return await withTenant(input.organizationId, async (tx) => {
          const criadas = (await tx`
            INSERT INTO core.agent_conversations (organization_id, owner_id, title)
            VALUES (${input.organizationId}, ${input.donoId}, ${input.titulo})
            RETURNING id`) as unknown as { id: string }[];
          const id = criadas[0]!.id;
          if (!(await vincular(tx, input.organizationId, id, input.clienteIds))) throw new VinculoRecusado();
          const linhas = await conversasCom(tx, id, 1);
          return linhas[0] ? conversa(linhas[0]) : null;
        });
      } catch (erro) {
        if (erro instanceof VinculoRecusado) return null;
        throw erro;
      }
    },

    async listar(organizationId, limite) {
      return withTenant(organizationId, async (tx) => (await conversasCom(tx, null, limite)).map(conversa));
    },

    async obter(organizationId, conversaId) {
      return withTenant(organizationId, async (tx) => {
        const linhas = await conversasCom(tx, conversaId, 1);
        return linhas[0] ? conversa(linhas[0]) : null;
      });
    },

    async renomear(organizationId, conversaId, titulo) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`UPDATE core.agent_conversations SET title = ${titulo} WHERE id = ${conversaId} RETURNING id`) as unknown as unknown[];
        return linhas.length === 1;
      });
    },

    async apagar(organizationId, conversaId) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`DELETE FROM core.agent_conversations WHERE id = ${conversaId} RETURNING id`) as unknown as unknown[];
        return linhas.length === 1;
      });
    },

    async definirClientes(organizationId, conversaId, clienteIds) {
      try {
        return await withTenant(organizationId, async (tx) => {
          const donas = (await tx`SELECT id FROM core.agent_conversations WHERE id = ${conversaId} FOR UPDATE`) as unknown as unknown[];
          if (donas.length !== 1) return false;
          await tx`DELETE FROM core.agent_conversation_clients WHERE conversation_id = ${conversaId} AND NOT (client_id = ANY(${[...clienteIds]}::uuid[]))`;
          const atuais = (await tx`SELECT client_id FROM core.agent_conversation_clients WHERE conversation_id = ${conversaId}`) as unknown as { client_id: string }[];
          const novos = clienteIds.filter((id) => !atuais.some((atual) => atual.client_id === id));
          if (!(await vincular(tx, organizationId, conversaId, novos))) throw new VinculoRecusado();
          await tx`UPDATE core.agent_conversations SET updated_at = now() WHERE id = ${conversaId}`;
          return true;
        });
      } catch (erro) {
        if (erro instanceof VinculoRecusado) return false;
        throw erro;
      }
    },

    async mensagens(organizationId, conversaId, limite) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`
          SELECT id, role, content, tools, created_at FROM (
            SELECT id, role, content, tools, created_at FROM core.agent_messages
             WHERE conversation_id = ${conversaId} ORDER BY id DESC LIMIT ${limite}
          ) recentes ORDER BY id`) as unknown as MensagemRow[];
        return linhas.map(mensagem);
      });
    },

    async gravarMensagem(nova) {
      return withTenant(nova.organizationId, async (tx) => {
        const linhas = (await tx`
          INSERT INTO core.agent_messages (conversation_id, organization_id, role, content, tools, request_id)
          VALUES (${nova.conversaId}, ${nova.organizationId}, ${nova.papel}, ${nova.texto}, ${tx.json(nova.ferramentas as never)}, ${nova.requestId})
          RETURNING id, role, content, tools, created_at`) as unknown as MensagemRow[];
        await tx`UPDATE core.agent_conversations SET updated_at = now() WHERE id = ${nova.conversaId}`;
        return mensagem(linhas[0]!);
      });
    },

    async acoes(organizationId, conversaId) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`
          SELECT * FROM core.agent_actions WHERE conversation_id = ${conversaId} ORDER BY created_at DESC LIMIT 100`) as unknown as AcaoRow[];
        return linhas.map(acao);
      });
    },

    async acao(organizationId, acaoId) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`SELECT * FROM core.agent_actions WHERE id = ${acaoId}`) as unknown as AcaoRow[];
        return linhas[0] ? acao(linhas[0]) : null;
      });
    },

    async proporAcao(nova, verificarAumentoAutomatico) {
      return withTenant(nova.organizationId, async (tx) => {
        let automatica = nova.automatica;
        if (automatica && verificarAumentoAutomatico) {
          await tx`SELECT pg_advisory_xact_lock(hashtextextended(${`agente-aumento:${nova.clienteId}`}, 0))`;
          const desde = new Date(Date.now() - JANELA_DOS_AUMENTOS_MS);
          const campanhaId = typeof nova.entrada.campanhaId === 'string' ? nova.entrada.campanhaId : null;
          const somas = (await tx`
            SELECT
              COALESCE(SUM(aumento), 0)::float8 AS cliente,
              COALESCE(SUM(aumento) FILTER (WHERE campanha = ${campanhaId}), 0)::float8 AS campanha
            FROM (
              SELECT GREATEST((preview #>> '{impactoFinanceiro,depoisPorDia}')::numeric - COALESCE((preview #>> '{impactoFinanceiro,antesPorDia}')::numeric, 0), 0) AS aumento,
                     input ->> 'campanhaId' AS campanha
                FROM core.agent_actions
               WHERE client_id = ${nova.clienteId} AND created_at >= ${desde}
                 AND ((automatic AND status IN ('pendente', 'executando', 'executada')) OR status IN ('executando', 'executada'))
                 AND jsonb_typeof(preview #> '{impactoFinanceiro}') = 'object'
            ) recentes`) as unknown as { cliente: number; campanha: number }[];
          automatica = await verificarAumentoAutomatico({ cliente: Number(somas[0]?.cliente ?? 0), campanha: Number(somas[0]?.campanha ?? 0) });
        }
        const linhas = (await tx`
          INSERT INTO core.agent_actions
            (conversation_id, organization_id, client_id, tool, tool_class, input, preview, automatic, requested_by, request_id)
          VALUES (${nova.conversaId}, ${nova.organizationId}, ${nova.clienteId}, ${nova.ferramenta}, ${nova.classe},
                  ${tx.json(nova.entrada as never)}, ${tx.json(nova.previa as never)}, ${automatica}, ${nova.solicitadaPor}, ${nova.requestId})
          RETURNING *`) as unknown as AcaoRow[];
        return acao(linhas[0]!);
      });
    },

    async mudarEstadoDaAcao(organizationId, acaoId, de, para, desfecho) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`
          UPDATE core.agent_actions SET status = ${para}, outcome = ${desfecho}
           WHERE id = ${acaoId} AND status = ${de}
          RETURNING *`) as unknown as AcaoRow[];
        return linhas[0] ? acao(linhas[0]) : null;
      });
    },
  };
}

export function createConfiguracaoRepository(): ConfiguracaoRepository {
  return {
    async ler(organizationId) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`SELECT auto_mode FROM core.agent_settings WHERE organization_id = ${organizationId}`) as unknown as { auto_mode: boolean }[];
        return { modoAutomatico: linhas[0]?.auto_mode === true };
      });
    },

    async gravar(organizationId, modoAutomatico, userId) {
      await withTenant(organizationId, async (tx) => {
        await tx`
          INSERT INTO core.agent_settings (organization_id, auto_mode, updated_by)
          VALUES (${organizationId}, ${modoAutomatico}, ${userId})
          ON CONFLICT (organization_id) DO UPDATE SET auto_mode = EXCLUDED.auto_mode, updated_by = EXCLUDED.updated_by, updated_at = now()`;
      });
    },

    async avisoAceito(organizationId, userId, versao) {
      return withTenant(organizationId, async (tx) => {
        const linhas = (await tx`
          SELECT 1 FROM core.agent_write_consents
           WHERE organization_id = ${organizationId} AND user_id = ${userId} AND notice_version = ${versao}`) as unknown as unknown[];
        return linhas.length === 1;
      });
    },

    async aceitarAviso(organizationId, userId, versao) {
      await withTenant(organizationId, async (tx) => {
        await tx`
          INSERT INTO core.agent_write_consents (organization_id, user_id, notice_version)
          VALUES (${organizationId}, ${userId}, ${versao})
          ON CONFLICT (organization_id, user_id, notice_version) DO NOTHING`;
      });
    },
  };
}
