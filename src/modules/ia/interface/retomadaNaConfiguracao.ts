import type { MemberRole } from '@/modules/identity/domain/user';
import { FAIXA_DA_VALIDADE_DA_RETOMADA, type ConfiguracaoDeRetomadaDeIa } from '../domain/retomada.ts';

export const AJUDA_DA_RETOMADA =
  "Quando uma execução do plano falha ou é cancelada, 'Tentar de novo' continua da etapa em que parou, aproveitando o que já foi feito. Depois deste prazo, contado da criação da execução, a próxima execução começa do zero.";

export type VisaoDaRetomada = {
  readonly ligada: boolean;
  readonly validadeEmDias: number;
  readonly min: number;
  readonly max: number;
  readonly faixa: string;
  readonly ajuda: string;
  readonly podeEditar: boolean;
  readonly semPermissao: string | null;
};

export function visaoDaRetomada(entrada: { readonly configuracao: ConfiguracaoDeRetomadaDeIa; readonly papel: MemberRole }): VisaoDaRetomada {
  const { configuracao, papel } = entrada;
  const podeEditar = papel === 'owner' || papel === 'admin';
  const { min, max } = FAIXA_DA_VALIDADE_DA_RETOMADA;
  return {
    ligada: configuracao.ligada,
    validadeEmDias: configuracao.validadeEmDias,
    min,
    max,
    faixa: `De ${min} a ${max} dias.`,
    ajuda: AJUDA_DA_RETOMADA,
    podeEditar,
    semPermissao: podeEditar ? null : 'Só owner ou admin muda a retomada da execução.',
  };
}
