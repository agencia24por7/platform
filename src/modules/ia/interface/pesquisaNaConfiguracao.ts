import type { MemberRole } from '@/modules/identity/domain/user';
import { FAIXAS_DA_PESQUISA, type ConfiguracaoDePesquisaDeIa, type TetosDePesquisa } from '../domain/pesquisa.ts';
import type { ApresentacaoDeEstado } from './apresentacao.ts';

const numero = new Intl.NumberFormat('pt-BR');

export const AVISO_DA_PESQUISA =
  'A pesquisa de mercado usa a busca na web do fornecedor da chave guardada, com custo próprio de busca além dos tokens. Ela envia ao fornecedor só o nome fantasia, o site, o setor e a praça do cliente (e os concorrentes cadastrados). Metas, orçamento e demais textos do Brain não são enviados.';

export type CampoDeTeto = {
  readonly nome: keyof TetosDePesquisa;
  readonly rotulo: string;
  readonly ajuda: string;
  readonly min: number;
  readonly max: number;
  readonly valor: number;
  readonly faixa: string;
};

export type VisaoDaPesquisa = {
  readonly estado: ApresentacaoDeEstado;
  readonly aviso: string;
  readonly podeLigarOuDesligar: boolean;
  readonly podeEditarTetos: boolean;
  readonly acaoDoInterruptor: { readonly ligar: boolean; readonly rotulo: string; readonly pendente: string };
  readonly campos: readonly CampoDeTeto[];
  readonly semPermissaoParaTetos: string | null;
};

const ROTULOS: Readonly<Record<keyof TetosDePesquisa, { readonly rotulo: string; readonly ajuda: string }>> = {
  maxBuscasPorDossie: { rotulo: 'Buscas por dossiê', ajuda: 'A pesquisa para quando o fornecedor atinge este número de buscas.' },
  maxTokensPorDossie: { rotulo: 'Tokens por dossiê', ajuda: 'Soma medida de entrada e saída de todas as lentes de um dossiê.' },
  maxDossiesPorDia: { rotulo: 'Dossiês por dia', ajuda: 'Pedidos de pesquisa aceitos por dia na organização.' },
  ttlDias: { rotulo: 'Validade dos achados (dias)', ajuda: 'Depois deste prazo o achado deixa de valer para o planejador.' },
};

const ORDEM: readonly (keyof TetosDePesquisa)[] = ['maxBuscasPorDossie', 'maxTokensPorDossie', 'maxDossiesPorDia', 'ttlDias'];

export function visaoDaPesquisa(entrada: { readonly configuracao: ConfiguracaoDePesquisaDeIa; readonly papel: MemberRole }): VisaoDaPesquisa {
  const { configuracao, papel } = entrada;
  const podeLigarOuDesligar = papel === 'owner' || papel === 'admin';
  const podeEditarTetos = papel === 'owner';
  const estado: ApresentacaoDeEstado = configuracao.ligada
    ? { tom: 'ok', icone: 'check', rotulo: 'Ligada', explicacao: 'Owner, admin e operator podem pedir pesquisa na página do cliente, dentro dos tetos abaixo.' }
    : { tom: 'neutral', icone: 'pausa', rotulo: 'Desligada', explicacao: 'Nenhuma pesquisa de mercado roda e nada sai para a web enquanto estiver desligada.' };
  return {
    estado,
    aviso: AVISO_DA_PESQUISA,
    podeLigarOuDesligar,
    podeEditarTetos,
    acaoDoInterruptor: configuracao.ligada
      ? { ligar: false, rotulo: 'Desligar a pesquisa de mercado', pendente: 'Desligando…' }
      : { ligar: true, rotulo: 'Ligar a pesquisa de mercado', pendente: 'Ligando…' },
    campos: ORDEM.map((nome) => {
      const faixa = FAIXAS_DA_PESQUISA[nome];
      return {
        nome,
        ...ROTULOS[nome],
        min: faixa.min,
        max: faixa.max,
        valor: configuracao[nome],
        faixa: `De ${numero.format(faixa.min)} a ${numero.format(faixa.max)}.`,
      };
    }),
    semPermissaoParaTetos: podeEditarTetos ? null : 'Só quem responde pela organização (owner) muda os tetos da pesquisa.',
  };
}
