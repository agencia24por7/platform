import { modules } from '@/composition';
import type { Ator } from '@/modules/audit/domain/actor';
import type { EscopoDoAgente } from '@/modules/ia/domain/ferramenta';
import { canOperate } from '@/modules/identity/domain/user';
import type { ActiveContext } from '@/shared/http/currentOrganization';

export function quemConversa(ctx: ActiveContext) {
  return { organizationId: ctx.organization.id, userId: ctx.session.user.id };
}

export function podeAlterarContas(ctx: ActiveContext): boolean {
  return canOperate(ctx.role);
}

export function escopoDoAgente(ctx: ActiveContext, conversaId: string, ator: Ator): EscopoDoAgente {
  return {
    credencialId: conversaId,
    organizationId: ctx.organization.id,
    clienteIds: ctx.clientIds,
    ferramentas: modules().conversas.registro.nomes(),
    requestId: ator.requestId,
    sourceIp: ator.sourceIp,
    visao: canOperate(ctx.role) ? 'equipe' : 'cliente',
    ator: { userId: ctx.session.user.id, conversaId, papel: ctx.role },
  };
}
