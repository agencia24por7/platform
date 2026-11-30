import type { ConnectionRepository } from '@/modules/connections/infrastructure/connectionRepository';
import type { CofreDeTokens } from '@/modules/tokens/application/cofreDeTokens';

const CONEXAO_QUE_COLETA = 'apify';
const STATUS_USAVEIS: readonly string[] = ['active', 'expiring'];

export function criarTokenDoApify(conexoes: Pick<ConnectionRepository, 'list'>, cofre: Pick<CofreDeTokens, 'obterAcesso'>) {
  return async (organizationId: string): Promise<string | null> => {
    const lista = await conexoes.list(organizationId);
    const conexao = lista.find((item) => item.platform === CONEXAO_QUE_COLETA && STATUS_USAVEIS.includes(item.status));
    if (conexao === undefined) return null;
    const acesso = await cofre.obterAcesso({ organizationId, connectionId: conexao.id });
    return acesso.ok ? acesso.value.token : null;
  };
}
