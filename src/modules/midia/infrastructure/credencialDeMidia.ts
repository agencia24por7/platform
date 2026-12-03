import type { Platform } from '@/modules/connections/domain/connection';
import type { CofreDeTokens, FalhaDoCofre } from '@/modules/tokens/application/cofreDeTokens';
import { failure, type Failure } from '@/shared/result/failure';
import { err, ok } from '@/shared/result/result';
import type { AbridorDeCredencial } from '../application/portas.ts';
import type { ContaDeMidia } from '../domain/midia.ts';

export type DependenciasDoAbridor = {
  readonly cofre: Pick<CofreDeTokens, 'obterAcesso'>;
  readonly developerToken: string | undefined;
  readonly provaDoSegredoDaMeta: (platform: Platform, token: string) => string | null;
  readonly gerenteDaConta: (conta: ContaDeMidia) => Promise<string | null>;
};

const SEM_DEVELOPER_TOKEN = failure(
  'unavailable',
  'A gestão de Google Ads ainda não está configurada nesta instalação (developer token ausente).',
);
const CONEXAO_A_REAUTORIZAR = failure('forbidden', 'A conexão desta conta precisa ser reautorizada.');
const COFRE_INDISPONIVEL = failure('unavailable', 'Não foi possível abrir a credencial da conexão agora.');

const FALHAS_QUE_PEDEM_REAUTORIZACAO: readonly FalhaDoCofre[] = ['sem_token', 'conexao_inexistente', 'segredo_invalido', 'reautorizar'];

function falhaDoCofre(motivo: FalhaDoCofre): Failure {
  return FALHAS_QUE_PEDEM_REAUTORIZACAO.includes(motivo) ? CONEXAO_A_REAUTORIZAR : COFRE_INDISPONIVEL;
}

const soDigitos = (valor: string): string => valor.replace(/\D/g, '');

export function criarAbridorDeCredencial(dependencias: DependenciasDoAbridor): AbridorDeCredencial {
  return async (conta) => {
    if (conta.plataforma === 'google' && !dependencias.developerToken) return err(SEM_DEVELOPER_TOKEN);

    const acesso = await dependencias.cofre.obterAcesso({ organizationId: conta.organizationId, connectionId: conta.connectionId });
    if (!acesso.ok) return err(falhaDoCofre(acesso.error));
    const token = acesso.value.token;

    if (conta.plataforma === 'meta') {
      return ok({
        token,
        cabecalhos: { ...(acesso.value.cabecalhosExtras ?? {}) },
        provaDoSegredo: dependencias.provaDoSegredoDaMeta('meta', token),
      });
    }

    const gerente = await dependencias.gerenteDaConta(conta);
    const login = soDigitos(gerente ?? conta.externalId);
    return ok({
      token,
      cabecalhos: {
        ...(acesso.value.cabecalhosExtras ?? {}),
        'developer-token': dependencias.developerToken!,
        'login-customer-id': login,
      },
      provaDoSegredo: null,
    });
  };
}
