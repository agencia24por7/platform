const CODIGOS_REPETIVEIS: ReadonlySet<string> = new Set(['ia_limite', 'ia_saida_invalida', 'ia_falha', 'ia_tempo', 'brain_indisponivel', 'interno']);

export function erroRepetivel(codigo: string | null): boolean {
  return codigo !== null && CODIGOS_REPETIVEIS.has(codigo);
}

export type VersaoParaRepeticao = { readonly status: string; readonly autorTipo: string };

export function criarPodeRepetir(versoes: readonly VersaoParaRepeticao[]): boolean {
  return !versoes.some((versao) => versao.autorTipo === 'usuario' || versao.status === 'vigente');
}

export type ExecucaoParaRepeticao = { readonly tipo: string; readonly status: string; readonly erroCodigo: string | null };

export function execucaoEncerradaSemConcluir(execucao: Pick<ExecucaoParaRepeticao, 'status'>): boolean {
  return execucao.status === 'falhou' || execucao.status === 'cancelada';
}

export function execucaoRepetivel(execucao: ExecucaoParaRepeticao): boolean {
  if (execucao.tipo === 'corrigir_gate') return false;
  if (execucao.status === 'cancelada') return execucao.tipo === 'criar';
  return execucao.status === 'falhou' && erroRepetivel(execucao.erroCodigo);
}

export const VALIDADE_PADRAO_DA_RETOMADA_EM_DIAS = 10;
export const MAXIMO_DE_RESERVAS_PARA_RETOMAR = 14;
const MS_POR_DIA = 24 * 60 * 60 * 1000;

export type ConfiguracaoDaRetomada = { readonly ligada: boolean; readonly validadeEmDias: number };

export const CONFIGURACAO_PADRAO_DA_RETOMADA: ConfiguracaoDaRetomada = { ligada: true, validadeEmDias: VALIDADE_PADRAO_DA_RETOMADA_EM_DIAS };

export type ExecucaoParaRetomar = ExecucaoParaRepeticao & { readonly etapa: string; readonly tentativas: number; readonly criadaEm: Date };

export function execucaoRetomavel(execucao: ExecucaoParaRetomar, configuracao: ConfiguracaoDaRetomada, agora: Date): boolean {
  if (!configuracao.ligada || !execucaoRepetivel(execucao)) return false;
  if (execucao.etapa === 'fim' || execucao.tentativas > MAXIMO_DE_RESERVAS_PARA_RETOMAR) return false;
  return agora.getTime() - execucao.criadaEm.getTime() <= configuracao.validadeEmDias * MS_POR_DIA;
}
