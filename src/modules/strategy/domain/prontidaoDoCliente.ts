import { MEDIDAS, type Medida } from '../../clients/domain/regras/medida.ts';

export const CODIGO_PRONTIDAO_INCOMPLETA = 'prontidao_incompleta';

export const MEDIDAS_DE_EFICIENCIA: readonly Medida[] = MEDIDAS.filter((medida) => medida !== 'gasto');

export type ChaveDeProntidao = 'limite_de_gasto' | 'limite_de_eficiencia';

export type ItemDeProntidao = {
  readonly chave: ChaveDeProntidao;
  readonly rotulo: string;
  readonly motivo: string;
  readonly comoPreencher: string;
  readonly sugestao: string;
};

export function itensDeProntidao(medidasComLimite: readonly Medida[]): ItemDeProntidao[] {
  const itens: ItemDeProntidao[] = [];
  if (!medidasComLimite.includes('gasto')) {
    itens.push({
      chave: 'limite_de_gasto',
      rotulo: 'Limite de gasto',
      motivo: 'Sem um teto de gasto cadastrado, o plano não tem contra o que conferir a verba e fica com a ausência declarada como pendência.',
      comoPreencher: 'Cadastre o limite de gasto do cliente em Regras e limites.',
      sugestao: 'Use como teto total a verba que você vai informar neste pedido, ou o orçamento aprovado com o cliente.',
    });
  }
  if (!MEDIDAS_DE_EFICIENCIA.some((medida) => medidasComLimite.includes(medida))) {
    itens.push({
      chave: 'limite_de_eficiencia',
      rotulo: 'Limite de custo ou retorno',
      motivo: 'Sem nenhum limite de custo por lead, custo por aquisição ou retorno, as metas do plano não têm teto de eficiência para respeitar.',
      comoPreencher: 'Cadastre ao menos um limite entre custo por lead, custo por aquisição e retorno em Regras e limites.',
      sugestao: 'Parta do custo por lead ou por aquisição que o cliente já aceita pagar; se não houver, use a média do histórico do Brain com folga de 20%.',
    });
  }
  return itens;
}

export function mensagemDeProntidao(itens: readonly ItemDeProntidao[]): string {
  return `Antes de iniciar o plano, preencha em Regras e limites: ${itens.map((item) => item.rotulo.toLowerCase()).join(' e ')}.`;
}
