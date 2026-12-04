import { alteraConta, GRUPOS_DE_FERRAMENTA, type ClasseDeFerramenta, type FerramentaRegistrada, type GrupoDeFerramenta } from '@/modules/ia/domain/ferramenta';
import { ESPECIALISTAS } from './especialistas.ts';

export type TomDaFerramenta = 'leitura' | 'confirma' | 'gasto';

export type FerramentaNaTela = {
  readonly nome: string;
  readonly titulo: string;
  readonly descricao: string;
  readonly tom: TomDaFerramenta;
  readonly rotuloDaClasse: string;
};

export type GrupoNaTela = {
  readonly chave: GrupoDeFerramenta;
  readonly titulo: string;
  readonly resumo: string;
  readonly ferramentas: readonly FerramentaNaTela[];
};

export type CatalogoNaTela = {
  readonly total: number;
  readonly alteramConta: number;
  readonly grupos: readonly GrupoNaTela[];
  readonly especialistas: readonly { readonly chave: string; readonly titulo: string }[];
};

const GRUPOS: Readonly<Record<GrupoDeFerramenta, { readonly titulo: string; readonly resumo: string }>> = {
  clientes: { titulo: 'Clientes', resumo: 'Acha o cliente certo pelo nome e mostra quem você alcança.' },
  brain: { titulo: 'Brain', resumo: 'Contexto da empresa: negócio, público, tom de voz, regras, limites e decisões.' },
  midia: { titulo: 'Contas de anúncio', resumo: 'Lê e gerencia campanhas, grupos, anúncios e orçamento no Google Ads e na Meta.' },
  crm: { titulo: 'RD Station', resumo: 'Lê funis e negociações e, com confirmação, cria tarefa e anotação, muda etapa e marca venda ganha ou perdida.' },
  web: { titulo: 'Web', resumo: 'Pesquisa na web com fontes citadas: concorrentes, notícias, regras das plataformas. O que vem da web é tratado como dado de terceiros.' },
  dados: { titulo: 'Dados das plataformas', resumo: 'Consulta o que já foi coletado de Meta, Google, RD Station, GA4, Search Console e YouTube, só dos clientes que você alcança.' },
  estrategia: { titulo: 'Estratégia', resumo: 'Planos de marketing, memória das decisões e plano de produção.' },
  especialistas: { titulo: 'Especialistas', resumo: 'Subagentes que recebem uma tarefa e devolvem o trabalho pronto.' },
};

const CLASSES: Readonly<Record<ClasseDeFerramenta, { readonly tom: TomDaFerramenta; readonly rotulo: string }>> = {
  leitura: { tom: 'leitura', rotulo: 'Só lê' },
  reversivel_dentro_do_teto: { tom: 'confirma', rotulo: 'Altera a conta' },
  irreversivel_ou_gasto_novo: { tom: 'gasto', rotulo: 'Mexe em verba' },
};

const ROTULO_DO_RD_POR_CLASSE: Readonly<Partial<Record<ClasseDeFerramenta, string>>> = {
  reversivel_dentro_do_teto: 'Altera o RD Station',
  irreversivel_ou_gasto_novo: 'Altera o RD Station (irreversível)',
};

const PRIMEIRA_FRASE = /^[^.!?]+[.!?]/;

function descricaoCurta(descricao: string): string {
  return (PRIMEIRA_FRASE.exec(descricao)?.[0] ?? descricao).trim();
}

export function catalogoNaTela(ferramentas: readonly FerramentaRegistrada[]): CatalogoNaTela {
  const grupos = GRUPOS_DE_FERRAMENTA.map((chave) => ({
    chave,
    ...GRUPOS[chave],
    ferramentas: ferramentas
      .filter((ferramenta) => ferramenta.grupo === chave)
      .map((ferramenta) => ({
        nome: ferramenta.nome,
        titulo: ferramenta.titulo ?? ferramenta.nome,
        descricao: descricaoCurta(ferramenta.descricao),
        tom: CLASSES[ferramenta.classe].tom,
        rotuloDaClasse: (ferramenta.grupo === 'crm' ? ROTULO_DO_RD_POR_CLASSE[ferramenta.classe] : undefined) ?? CLASSES[ferramenta.classe].rotulo,
      })),
  })).filter((grupo) => grupo.ferramentas.length > 0);

  return {
    total: ferramentas.length,
    alteramConta: ferramentas.filter(alteraConta).length,
    grupos,
    especialistas: Object.entries(ESPECIALISTAS).map(([chave, especialista]) => ({ chave, titulo: especialista.titulo })),
  };
}
