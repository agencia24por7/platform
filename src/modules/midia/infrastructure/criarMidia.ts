import type { AuditRecorder } from '@/modules/audit/application/auditRecorder';
import type { AdAccount } from '@/modules/connections/domain/adAccount';
import { createDiscoveredAccountRepository, type DiscoveredAccountRepository } from '@/modules/connections/infrastructure/discoveredAccountRepository';
import type { AdAccountRepository } from '@/modules/connections/infrastructure/adAccountRepository';
import type { CofreDeTokens } from '@/modules/tokens/application/cofreDeTokens';
import { provaDoSegredoDaMeta } from '@/modules/tokens/infrastructure/criarModuloDeTokens';
import { env } from '@/shared/config/env';
import { criarGuardaDeApi } from '../application/guardaDeApi.ts';
import { createMidiaService, type MidiaService } from '../application/midiaService.ts';
import type { AvaliadorDeGasto, LeitorDeContas } from '../application/portas.ts';
import type { ContaDeMidia } from '../domain/midia.ts';
import { criarAbridorDeCredencial } from './credencialDeMidia.ts';
import { criarGoogleAdsCliente } from './googleAdsCliente.ts';
import { criarMetaAdsCliente } from './metaAdsCliente.ts';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export type DependenciasDaMidia = {
  readonly audit: Pick<AuditRecorder, 'record'>;
  readonly cofre: Pick<CofreDeTokens, 'obterAcesso'>;
  readonly adAccounts: Pick<AdAccountRepository, 'findById' | 'listByOrganization'>;
  readonly avaliarGasto: AvaliadorDeGasto;
  readonly contasDescobertas?: Pick<DiscoveredAccountRepository, 'listByConnection' | 'listByClient'>;
};

function paraContaDeMidia(conta: AdAccount): ContaDeMidia | null {
  if (conta.status === 'unlinked') return null;
  if (conta.platform !== 'google' && conta.platform !== 'meta') return null;
  return {
    id: conta.id,
    organizationId: conta.organizationId,
    clienteId: conta.clientId,
    connectionId: conta.connectionId,
    plataforma: conta.platform,
    externalId: conta.externalId,
    nome: conta.name,
    moeda: conta.currency,
    fuso: conta.timezone,
  };
}

function criarLeitorDeContas(adAccounts: DependenciasDaMidia['adAccounts']): LeitorDeContas {
  return {
    async porId(organizationId, contaId) {
      if (!UUID.test(contaId)) return null;
      const conta = await adAccounts.findById(organizationId, contaId);
      return conta ? paraContaDeMidia(conta) : null;
    },
    async daOrganizacao(organizationId) {
      const contas = await adAccounts.listByOrganization(organizationId);
      return contas.map(paraContaDeMidia).filter((conta): conta is ContaDeMidia => conta !== null);
    },
  };
}

const soDigitos = (valor: string): string => valor.replace(/\D/g, '');

export function criarMidia(dependencias: DependenciasDaMidia): MidiaService {
  const config = env();
  const descobertas = dependencias.contasDescobertas ?? createDiscoveredAccountRepository();

  const abrirCredencial = criarAbridorDeCredencial({
    cofre: dependencias.cofre,
    developerToken: config.GOOGLE_ADS_DEVELOPER_TOKEN,
    provaDoSegredoDaMeta,
    async gerenteDaConta(conta) {
      const lista = await descobertas.listByConnection(conta.organizationId, conta.connectionId);
      const descoberta = lista.find((item) => soDigitos(item.externalId) === soDigitos(conta.externalId));
      return descoberta?.managerExternalId ?? null;
    },
  });

  const guarda = criarGuardaDeApi();

  return createMidiaService({
    contas: criarLeitorDeContas(dependencias.adAccounts),
    abrirCredencial,
    clientes: { google: criarGoogleAdsCliente(), meta: criarMetaAdsCliente(globalThis.fetch, (uso) => guarda.registrarUso('meta', uso)) },
    guarda,
    datasetsDoCliente: async (organizationId, clienteId) => (await descobertas.listByClient(organizationId, clienteId)).filter((conta) => conta.platform === 'pixel').map((conta) => conta.externalId),
    audit: dependencias.audit,
    avaliarGasto: dependencias.avaliarGasto,
  });
}
