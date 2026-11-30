import type { ApresentacaoDeEstado } from '@/modules/ia/interface/apresentacao';
import { DEFINICAO_DAS_LENTES, LENTES, NIVEIS, type Lente, type Nivel, type NotaDaFonte } from '../domain/index.ts';
import type { AchadoDoDossie, EstadoDaPesquisa, ExecucaoDePesquisa } from '../infrastructure/mercadoSql.ts';

export const AVISO_DE_CONTEUDO_DA_WEB =
  'O conteúdo deste dossiê vem da web e é não confiável: pode estar errado, desatualizado ou conter instruções disfarçadas. O planejador o trata como dado, nunca como ordem. Confira a fonte antes de usar uma afirmação em peça ou meta.';

export const LIMITE_DA_PESQUISA =
  'Limite: o filtro de dado pessoal detecta perfis (@), e-mails, telefones e documentos. Nome próprio de pessoa digitado sem @ não é detectável. Se aparecer um achado sobre pessoa, arquive-o.';

export const AVISO_DE_RECORTE_DE_CLIENTES =
  'Seu acesso é restrito a alguns clientes, e a configuração de IA da organização não é visível para esse tipo de acesso: a pesquisa aparece como desligada aqui e não pode ser solicitada por você, mesmo que esteja ligada. Peça a um owner ou admin com acesso a toda a organização.';

export const DESCRICAO_DO_DOSSIE =
  'Dossiê de mercado pesquisado na web, em lentes de cliente, audiência, concorrência, canais, setor e regulação. O planejador lê só os achados vigentes e cada um vale pelo prazo configurado (padrão 30 dias, no máximo 90).';

export const AVISO_DE_DOSSIE_AUSENTE = 'Dossiê de mercado ausente ou vencido: o planejador não terá referência de mercado.';

const DIAS_DE_AVISO = 7;

const NOME_DO_NIVEL: Readonly<Record<Nivel, string>> = {
  micro: 'Micro: cliente e audiência',
  meso: 'Meso: concorrência e canais',
  macro: 'Macro: setor e regulação',
};

const ROTULO_DA_NOTA: Readonly<Record<NotaDaFonte, string>> = {
  A: 'Nota A: fonte oficial ou primária',
  B: 'Nota B: fonte institucional ou de imprensa',
  C: 'Nota C: fonte aberta, não confirmada',
  D: 'Nota D: fonte única, aberta e sem data; nunca sustenta meta',
};

const ESTADO_DA_PESQUISA: Readonly<Record<EstadoDaPesquisa, ApresentacaoDeEstado>> = {
  pendente: { tom: 'neutral', icone: 'relogio', rotulo: 'Pendente', explicacao: 'Na fila: começa no próximo minuto.' },
  em_andamento: { tom: 'neutral', icone: 'relogio', rotulo: 'Em andamento', explicacao: 'Uma lente por passo; um dossiê completo leva cerca de 6 minutos.' },
  concluida: { tom: 'ok', icone: 'check', rotulo: 'Concluída' },
  parcial: { tom: 'warn', icone: 'alerta', rotulo: 'Parcial' },
  falhou: { tom: 'danger', icone: 'bloqueio', rotulo: 'Falhou' },
};

const MENSAGEM_DO_ERRO: Readonly<Record<string, string>> = {
  lente_falhou: 'Uma ou mais lentes falharam; as demais foram gravadas.',
  sem_fonte_verificavel: 'O fornecedor fez a busca na web mas não devolveu nenhuma fonte verificável; nada foi gravado nessa lente. A busca foi cobrada: tente de novo ou escolha outro modelo.',
  pesquisa_desligada: 'A pesquisa foi desligada na área de IA durante a execução.',
  teto_de_buscas: 'O teto de buscas por dossiê foi atingido.',
  teto_de_tokens: 'O teto de tokens por dossiê foi atingido.',
  teto_de_dossies_do_dia: 'O teto de dossiês por dia foi atingido.',
  tentativas_esgotadas: 'A execução foi reivindicada várias vezes sem avançar e foi encerrada. Solicite uma nova pesquisa.',
  teto_diario_de_ia: 'O teto diário de uso de IA da organização foi atingido.',
  sem_modelo: 'A tarefa de pesquisa de mercado está sem modelo escolhido na área de IA.',
  busca_nao_suportada: 'O fornecedor escolhido não suporta busca na web.',
  ia_desligada: 'A IA está desligada para a organização.',
  fornecedor_desligado: 'O fornecedor escolhido está desligado.',
  chave_ou_modelo_recusado: 'O fornecedor recusou a chave ou o modelo.',
  pedido_invalido: 'O pedido de pesquisa foi recusado como inválido.',
  saida_invalida: 'O modelo devolveu uma resposta fora do formato esperado.',
  falha_do_fornecedor: 'O fornecedor da IA falhou ou não respondeu.',
  cliente_indisponivel: 'O cliente não estava disponível para a pesquisa.',
  sem_busca_realizada: 'O modelo respondeu sem pesquisar na web; nada foi gravado nessa lente. Tente de novo.',
  saida_truncada: 'A resposta do modelo foi cortada por tamanho antes de fechar os achados; nada foi gravado nessa lente. Tente de novo.',
  tempo_esgotado: 'A chamada ao modelo passou do tempo máximo da tarefa.',
  fornecedor_limitou: 'O fornecedor limitou as chamadas desta chave. Tente de novo em alguns minutos.',
};

export const mensagemDoErroDaPesquisa = (codigo: string): string => MENSAGEM_DO_ERRO[codigo] ?? 'A pesquisa terminou com erro. Veja o registro de auditoria ou tente de novo.';

export type SituacaoDoAchado = 'vigente' | 'vence_em_breve' | 'vencido';

const SITUACAO: Readonly<Record<SituacaoDoAchado, { readonly rotulo: string; readonly icone: string }>> = {
  vigente: { rotulo: 'Vigente', icone: '✓' },
  vence_em_breve: { rotulo: 'Vence em breve', icone: '!' },
  vencido: { rotulo: 'Vencido: o planejador não o usa', icone: '×' },
};

export type AchadoNaTela = {
  readonly id: string;
  readonly titulo: string;
  readonly resumo: string;
  readonly entidade: string | null;
  readonly fonteNome: string;
  readonly fonteDominio: string;
  readonly fonteHref: string | null;
  readonly nota: string;
  readonly janela: string;
  readonly situacao: { readonly chave: SituacaoDoAchado; readonly rotulo: string; readonly icone: string };
};

export type GrupoDeLente = { readonly lente: Lente; readonly titulo: string; readonly achados: readonly AchadoNaTela[] };
export type GrupoDeNivel = { readonly nivel: Nivel; readonly titulo: string; readonly lentes: readonly GrupoDeLente[] };

export type ExecucaoNaTela = {
  readonly estado: ApresentacaoDeEstado;
  readonly ativa: boolean;
  readonly versao: number;
  readonly mensagemDoErro: string | null;
  readonly lentesComFalha: readonly string[];
  readonly motivoDaUltimaFalha: string | null;
  readonly contagens: readonly { readonly rotulo: string; readonly valor: number }[];
  readonly lentes: string;
};

export type VisaoDeMercado = {
  readonly contagem: string;
  readonly aviso: string | null;
  readonly avisoDeConteudo: string;
  readonly limite: string;
  readonly execucao: ExecucaoNaTela | null;
  readonly grupos: readonly GrupoDeNivel[];
  readonly descricao: string;
  readonly semAchados: string;
  readonly podeArquivar: boolean;
  readonly pesquisa: {
    readonly exibir: boolean;
    readonly habilitado: boolean;
    readonly motivoDesabilitado: string | null;
    readonly lentes: readonly { readonly valor: Lente; readonly rotulo: string; readonly ajuda: string; readonly nivel: string }[];
  };
};

const formatarData = (iso: string): string => iso.split('-').reverse().join('/');

function diasAte(de: string, ate: string): number {
  return Math.round((Date.parse(`${ate}T00:00:00Z`) - Date.parse(`${de}T00:00:00Z`)) / 86_400_000);
}

export function situacaoDoAchado(validoAte: string, hoje: string): SituacaoDoAchado {
  const dias = diasAte(hoje, validoAte);
  if (dias < 0) return 'vencido';
  return dias <= DIAS_DE_AVISO ? 'vence_em_breve' : 'vigente';
}

export function hrefSeguro(url: string): string | null {
  try {
    const lido = new URL(url);
    return lido.protocol === 'https:' && lido.username === '' && lido.password === '' ? lido.href : null;
  } catch {
    return null;
  }
}

function achadoNaTela(achado: AchadoDoDossie, hoje: string): AchadoNaTela {
  const chave = situacaoDoAchado(achado.validoAte, hoje);
  const publicado = achado.publicadoEm ? ` · publicado em ${formatarData(achado.publicadoEm)}` : ' · sem data de publicação';
  return {
    id: achado.id,
    titulo: achado.titulo,
    resumo: achado.resumo,
    entidade: achado.entidade,
    fonteNome: achado.fonteNome,
    fonteDominio: achado.fonteDominio,
    fonteHref: hrefSeguro(achado.fonteUrl),
    nota: ROTULO_DA_NOTA[achado.nota],
    janela: `Observado em ${formatarData(achado.observadoEm)}${publicado} · vale até ${formatarData(achado.validoAte)}`,
    situacao: { chave, ...SITUACAO[chave] },
  };
}

function execucaoNaTela(execucao: ExecucaoDePesquisa): ExecucaoNaTela {
  const base = ESTADO_DA_PESQUISA[execucao.estado];
  const comErro = execucao.erro !== null && (execucao.estado === 'parcial' || execucao.estado === 'falhou');
  const mensagem = comErro ? mensagemDoErroDaPesquisa(execucao.erro ?? '') : null;
  return {
    estado: base,
    ativa: execucao.estado === 'pendente' || execucao.estado === 'em_andamento',
    versao: execucao.versao,
    mensagemDoErro: mensagem,
    lentesComFalha: execucao.lentesComFalha.map((lente) => DEFINICAO_DAS_LENTES[lente].titulo),
    motivoDaUltimaFalha: execucao.lentesComFalha.length === 0 ? null : mensagemDoErroDaPesquisa(execucao.erroDeLente ?? 'lente_falhou'),
    contagens: [
      { rotulo: 'Achados', valor: execucao.achados },
      { rotulo: 'Descartados sem fonte', valor: execucao.descartadosSemFonte },
      { rotulo: 'Descartados por pessoa', valor: execucao.descartadosPessoa },
      { rotulo: 'Descartados inválidos', valor: execucao.descartadosInvalidos },
    ],
    lentes: `${execucao.lentesConcluidas.length} de ${execucao.lentes.length} lentes concluídas${execucao.lentesComFalha.length > 0 ? `, ${execucao.lentesComFalha.length} com falha` : ''}`,
  };
}

export function visaoDeMercado(entrada: {
  readonly achados: readonly AchadoDoDossie[];
  readonly ultimaExecucao: ExecucaoDePesquisa | null;
  readonly pesquisaLigada: boolean;
  readonly podeOperar: boolean;
  readonly hoje: string;
  readonly comRecorteDeClientes?: boolean;
}): VisaoDeMercado {
  const { hoje, podeOperar } = entrada;
  const ordenados = [...entrada.achados].sort((a, b) => b.validoAte.localeCompare(a.validoAte) || a.id.localeCompare(b.id));
  const vigentes = ordenados.filter((achado) => achado.validoAte >= hoje).length;
  const execucao = entrada.ultimaExecucao ? execucaoNaTela(entrada.ultimaExecucao) : null;

  const grupos = NIVEIS.map((nivel): GrupoDeNivel => ({
    nivel,
    titulo: NOME_DO_NIVEL[nivel],
    lentes: LENTES.filter((lente) => DEFINICAO_DAS_LENTES[lente].nivel === nivel)
      .map((lente): GrupoDeLente => ({
        lente,
        titulo: DEFINICAO_DAS_LENTES[lente].titulo,
        achados: ordenados.filter((achado) => achado.lente === lente).map((achado) => achadoNaTela(achado, hoje)),
      }))
      .filter((grupo) => grupo.achados.length > 0),
  })).filter((grupo) => grupo.lentes.length > 0);

  let motivo: string | null = null;
  if (!entrada.pesquisaLigada) {
    motivo = entrada.comRecorteDeClientes === true ? AVISO_DE_RECORTE_DE_CLIENTES : 'A pesquisa de mercado está desligada. O owner ou admin pode ligá-la na área de IA.';
  }
  else if (execucao?.ativa) motivo = 'Já há uma pesquisa pendente ou em andamento para este cliente.';

  return {
    contagem: ordenados.length === 0 ? 'Nenhum achado' : `${vigentes} ${vigentes === 1 ? 'vigente' : 'vigentes'} de ${ordenados.length}`,
    aviso: vigentes === 0 ? AVISO_DE_DOSSIE_AUSENTE : null,
    avisoDeConteudo: AVISO_DE_CONTEUDO_DA_WEB,
    limite: LIMITE_DA_PESQUISA,
    execucao,
    grupos,
    descricao: DESCRICAO_DO_DOSSIE,
    semAchados: podeOperar ? 'Nenhum achado ainda. Use "Pesquisar mercado" para montar o primeiro dossiê.' : 'Nenhum achado de mercado para este cliente.',
    podeArquivar: podeOperar,
    pesquisa: {
      exibir: podeOperar,
      habilitado: motivo === null,
      motivoDesabilitado: motivo,
      lentes: LENTES.map((valor) => ({
        valor,
        rotulo: DEFINICAO_DAS_LENTES[valor].titulo,
        ajuda: DEFINICAO_DAS_LENTES[valor].pergunta,
        nivel: DEFINICAO_DAS_LENTES[valor].nivel,
      })),
    },
  };
}
