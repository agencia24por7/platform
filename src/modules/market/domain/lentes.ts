export const LENTES = ['cliente', 'audiencia', 'concorrencia', 'canais', 'setor', 'regulacao'] as const;
export type Lente = (typeof LENTES)[number];

export const NIVEIS = ['micro', 'meso', 'macro'] as const;
export type Nivel = (typeof NIVEIS)[number];

export type DefinicaoDaLente = {
  readonly nivel: Nivel;
  readonly titulo: string;
  readonly pergunta: string;
};

export const DEFINICAO_DAS_LENTES: Readonly<Record<Lente, DefinicaoDaLente>> = {
  cliente: {
    nivel: 'micro',
    titulo: 'Oferta da categoria',
    pergunta: 'Como as empresas desse segmento se posicionam, o que oferecem, a que preço e como comunicam hoje, para situar a proposta de valor desta empresa.',
  },
  audiencia: {
    nivel: 'micro',
    titulo: 'Audiência',
    pergunta: 'Quem é a comunidade consumidora desse segmento: o que compra, o que busca, o que comenta e quais objeções e tendências de comportamento aparecem em notícias, redes sociais e fóruns, e como isso muda ao longo dos meses.',
  },
  concorrencia: {
    nivel: 'meso',
    titulo: 'Concorrência',
    pergunta: 'Quem disputa esse mercado, como se posiciona e quais preços e campanhas são públicos.',
  },
  canais: {
    nivel: 'meso',
    titulo: 'Canais',
    pergunta: 'Onde a categoria investe, em quais formatos e quais benchmarks de mídia existem.',
  },
  setor: {
    nivel: 'macro',
    titulo: 'Setor',
    pergunta: 'Qual o tamanho, o crescimento, a sazonalidade e as tendências econômicas do setor.',
  },
  regulacao: {
    nivel: 'macro',
    titulo: 'Regulação',
    pergunta: 'Quais regras públicas limitam a comunicação do setor.',
  },
};

export const nivelDaLente = (lente: Lente): Nivel => DEFINICAO_DAS_LENTES[lente].nivel;

export const ehLente = (valor: unknown): valor is Lente => typeof valor === 'string' && (LENTES as readonly string[]).includes(valor);

export const TIPOS_DE_ACHADO: Readonly<Record<Lente, readonly string[]>> = {
  cliente: ['posicionamento', 'produto', 'preco_publico', 'campanha', 'presenca_em_canal'],
  audiencia: ['perfil_de_publico', 'motivacao_de_compra', 'objecao_publica', 'comportamento_de_busca'],
  concorrencia: ['posicionamento', 'produto', 'preco_publico', 'campanha', 'presenca_em_canal'],
  canais: ['benchmark_de_midia', 'formato_em_alta', 'investimento_da_categoria'],
  setor: ['tamanho_de_mercado', 'crescimento', 'sazonalidade', 'tendencia_economica'],
  regulacao: ['restricao_regulatoria', 'norma_publicitaria', 'autorregulamentacao'],
};

export const tipoPertenceAALente = (lente: Lente, tipo: string): boolean => TIPOS_DE_ACHADO[lente].includes(tipo);
