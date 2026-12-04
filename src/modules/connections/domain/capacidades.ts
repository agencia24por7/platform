import { precisaReautorizar, type Connection, type Platform } from './connection.ts';

export type CapacidadeDaConexao = {
  readonly plataforma: Platform;
  readonly conexao: string;
  readonly situacao: 'ok' | 'reautorizar' | 'revogada';
  readonly le: boolean;
  readonly escreve: boolean;
  readonly ferramentas: readonly string[];
  readonly falta: readonly string[];
};

const ESCOPO_GOOGLE_ADS = 'https://www.googleapis.com/auth/adwords';

const LEITURA_DO_WAREHOUSE = ['dados_catalogo', 'dados_consultar'] as const;
const LEITURA_DE_MIDIA = ['midia_listar_contas', 'midia_listar_campanhas', 'midia_relatorio_ao_vivo'] as const;
const ESCRITA_DE_MIDIA = ['midia_pausar_ou_retomar', 'midia_mudar_orcamento_diario', 'midia_criar_campanha_pausada'] as const;

type Conexao = Pick<Connection, 'platform' | 'grantType' | 'scopes' | 'status' | 'versaoDoToken'>;

function situacaoDe(conexao: Conexao): CapacidadeDaConexao['situacao'] {
  if (conexao.status === 'revoked') return 'revogada';
  return precisaReautorizar(conexao) ? 'reautorizar' : 'ok';
}

function semFerramentaAoVivo(plataforma: string): readonly string[] {
  return [`Consulta ao vivo e escrita em ${plataforma} ainda não têm ferramenta; só o warehouse (dados_consultar), até a última coleta.`];
}

export function capacidadesDaConexao(conexao: Conexao): CapacidadeDaConexao {
  const situacao = situacaoDe(conexao);
  const base = { plataforma: conexao.platform, conexao: conexao.platform, situacao };
  if (situacao !== 'ok') {
    return { ...base, le: false, escreve: false, ferramentas: [], falta: [situacao === 'revogada' ? 'A autorização foi revogada: conectar de novo.' : 'Reautorizar a conexão.'] };
  }
  const tem = (escopo: string): boolean => conexao.scopes.includes(escopo);
  switch (conexao.platform) {
    case 'meta': {
      const escreve = tem('ads_management');
      return {
        ...base,
        le: tem('ads_read') || escreve,
        escreve,
        ferramentas: [...LEITURA_DO_WAREHOUSE, ...LEITURA_DE_MIDIA, ...(escreve ? ESCRITA_DE_MIDIA : [])],
        falta: escreve ? [] : ['Escrita na Meta: aprovar ads_management no app da Meta e reautorizar a conexão.'],
      };
    }
    case 'google': {
      const permitido = tem(ESCOPO_GOOGLE_ADS);
      return {
        ...base,
        le: permitido,
        escreve: permitido,
        ferramentas: permitido ? [...LEITURA_DO_WAREHOUSE, ...LEITURA_DE_MIDIA, ...ESCRITA_DE_MIDIA] : [],
        falta: permitido ? [] : ['Reautorizar o Google Ads com o escopo de anúncios.'],
      };
    }
    case 'pixel':
      return { ...base, le: true, escreve: false, ferramentas: [...LEITURA_DO_WAREHOUSE, 'midia_relatorio_ao_vivo (eventos_do_dataset, na Meta)'], falta: ['Envio de eventos (API de Conversões) ainda não tem ferramenta.'] };
    case 'rdstation':
      if (conexao.grantType !== 'api_key') {
        return { ...base, le: false, escreve: false, ferramentas: [], falta: ['A conexão do RD Station por OAuth não serve ao CRM: ligar pela chave de API.'] };
      }
      return {
        ...base,
        le: true,
        escreve: true,
        ferramentas: [...LEITURA_DO_WAREHOUSE, 'crm_listar_etapas', 'crm_listar_negociacoes', 'crm_criar_tarefa', 'crm_anotar', 'crm_mudar_etapa', 'crm_marcar_resultado'],
        falta: ['A escrita depende de a chave de API do RD Station ter permissão; se o RD recusar, o agente avisa. Criar negociação não há: exigiria dado de contato.'],
      };
    case 'ga4':
    case 'searchconsole':
    case 'youtube':
    case 'gbp':
    case 'gtm':
    case 'leadads':
      return { ...base, le: true, escreve: false, ferramentas: [...LEITURA_DO_WAREHOUSE], falta: semFerramentaAoVivo(conexao.platform) };
    default:
      return { ...base, le: false, escreve: false, ferramentas: [], falta: ['Plataforma sem uso pelo agente.'] };
  }
}
