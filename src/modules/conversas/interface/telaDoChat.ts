import type { IconeDeEstado } from '@/modules/ia/interface/apresentacao';
import type { PreviaDaAcao } from '@/modules/ia/domain/ferramenta';
import { MENSAGEM_MAXIMA, type Acao, type DesfechoDaFerramenta, type EstadoDaAcao, type FerramentaUsada, type Mensagem, type PapelGravado } from '../domain/conversa.ts';

export type TomNaTela = 'ok' | 'info' | 'danger' | 'neutral';

type Datavel = Date | string;

export type MensagemBruta = {
  readonly id: string;
  readonly papel: PapelGravado;
  readonly texto: string;
  readonly ferramentas: readonly FerramentaUsada[];
  readonly criadaEm: Datavel;
};

export type AcaoBruta = {
  readonly id: string;
  readonly clienteId: string;
  readonly ferramenta: string;
  readonly classe: Acao['classe'];
  readonly previa: PreviaDaAcao;
  readonly estado: EstadoDaAcao;
  readonly automatica: boolean;
  readonly desfecho: string | null;
  readonly criadaEm: Datavel;
  readonly venceEm: Datavel;
};

export type FerramentaNaConversa = {
  readonly nome: string;
  readonly titulo: string;
  readonly rotulo: string;
  readonly icone: IconeDeEstado;
  readonly tom: TomNaTela;
};

export type MensagemNaTela = {
  readonly id: string;
  readonly papel: PapelGravado;
  readonly texto: string;
  readonly quando: string;
  readonly ferramentas: readonly FerramentaNaConversa[];
  readonly resumoDasFerramentas: string | null;
  readonly acaoIds: readonly string[];
};

export type ImpactoNaTela = {
  readonly antes: string;
  readonly depois: string;
  readonly diferenca: string | null;
  readonly projecaoDoMes: string | null;
  readonly tom: TomNaTela;
};

export type AcaoNaTela = {
  readonly id: string;
  readonly titulo: string;
  readonly alvo: string;
  readonly estado: EstadoDaAcao;
  readonly rotuloDoEstado: string;
  readonly icone: IconeDeEstado;
  readonly tom: TomNaTela;
  readonly desfecho: string | null;
  readonly avisoDeResultado: string | null;
  readonly rotuloAutomatica: string | null;
  readonly mudancas: readonly { readonly campo: string; readonly antes: string; readonly depois: string }[];
  readonly impacto: ImpactoNaTela | null;
  readonly avisos: readonly string[];
  readonly avisoNaoValidada: string | null;
  readonly vencimento: string;
  readonly pendente: boolean;
  readonly podeConfirmar: boolean;
  readonly podeRecusar: boolean;
  readonly avisoDePapel: string | null;
};

export type EventoNaTela =
  | { readonly tipo: 'mensagem_do_usuario'; readonly mensagem: MensagemBruta }
  | { readonly tipo: 'ferramenta_iniciada'; readonly nome: string; readonly titulo: string }
  | { readonly tipo: 'ferramenta_concluida'; readonly nome: string; readonly desfecho: DesfechoDaFerramenta }
  | { readonly tipo: 'acao'; readonly acao: AcaoBruta }
  | { readonly tipo: 'resposta'; readonly mensagem: MensagemBruta }
  | { readonly tipo: 'erro'; readonly mensagem: string };

const dataEHora = new Intl.DateTimeFormat('pt-BR', { dateStyle: 'short', timeStyle: 'short', timeZone: 'America/Sao_Paulo' });

function paraData(valor: Datavel): Date {
  return valor instanceof Date ? valor : new Date(valor);
}

export function quandoTexto(valor: Datavel): string {
  const data = paraData(valor);
  return Number.isNaN(data.getTime()) ? '' : dataEHora.format(data);
}

const DESFECHOS: Readonly<Record<DesfechoDaFerramenta, { readonly rotulo: string; readonly icone: IconeDeEstado; readonly tom: TomNaTela }>> = {
  ok: { rotulo: 'Concluída', icone: 'check', tom: 'ok' },
  falhou: { rotulo: 'Falhou', icone: 'alerta', tom: 'danger' },
  aguardando_confirmacao: { rotulo: 'Aguardando sua confirmação', icone: 'relogio', tom: 'info' },
  aplicada: { rotulo: 'Aplicada', icone: 'check', tom: 'ok' },
};

export function mensagemNaTela(mensagem: MensagemBruta): MensagemNaTela {
  const ferramentas = mensagem.ferramentas.map((ferramenta) => ({
    nome: ferramenta.nome,
    titulo: ferramenta.titulo,
    ...DESFECHOS[ferramenta.desfecho],
  }));
  const resumoDasFerramentas =
    ferramentas.length === 0 ? null : `Ferramentas usadas (${ferramentas.length})`;
  return {
    id: mensagem.id,
    papel: mensagem.papel,
    texto: mensagem.texto,
    quando: quandoTexto(mensagem.criadaEm),
    ferramentas,
    resumoDasFerramentas,
    acaoIds: mensagem.ferramentas.flatMap((ferramenta) => (ferramenta.acaoId ? [ferramenta.acaoId] : [])),
  };
}

const ESTADOS: Readonly<Record<EstadoDaAcao, { readonly rotulo: string; readonly icone: IconeDeEstado; readonly tom: TomNaTela }>> = {
  pendente: { rotulo: 'Aguardando sua decisão', icone: 'relogio', tom: 'info' },
  executando: { rotulo: 'Executando', icone: 'relogio', tom: 'neutral' },
  executada: { rotulo: 'Aplicada', icone: 'check', tom: 'ok' },
  falhou: { rotulo: 'Falhou', icone: 'alerta', tom: 'danger' },
  recusada: { rotulo: 'Recusada', icone: 'bloqueio', tom: 'neutral' },
  expirada: { rotulo: 'Expirada', icone: 'pausa', tom: 'neutral' },
};

export const AVISO_RESULTADO_DESCONHECIDO = 'Resultado desconhecido: confira na plataforma antes de pedir de novo.';
export const AVISO_NAO_VALIDADA = 'Esta prévia não foi validada na plataforma de anúncios. O resultado real pode ser diferente.';
export const AVISO_DE_PAPEL = 'Seu papel não permite aplicar alterações em contas. Você pode recusar a ação.';
export const ROTULO_AUTOMATICA = 'Aplicada no modo automático';

function moedaValida(moeda: string): string | null {
  try {
    new Intl.NumberFormat('pt-BR', { style: 'currency', currency: moeda });
    return moeda;
  } catch {
    return null;
  }
}

export function formatarMoeda(valor: number, moeda: string, comSinal = false): string {
  const codigo = moedaValida(moeda);
  const formatador = codigo
    ? new Intl.NumberFormat('pt-BR', { style: 'currency', currency: codigo, signDisplay: comSinal ? 'exceptZero' : 'auto' })
    : new Intl.NumberFormat('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2, signDisplay: comSinal ? 'exceptZero' : 'auto' });
  const texto = formatador.format(valor);
  return codigo ? texto : `${texto} ${moeda}`;
}

const DIAS_DA_PROJECAO = 30;
const SEM_VALOR = 'sem valor';

export function impactoNaTela(impacto: PreviaDaAcao['impactoFinanceiro']): ImpactoNaTela | null {
  if (!impacto) return null;
  const { moeda, antesPorDia, depoisPorDia } = impacto;
  const temAmbos = antesPorDia !== null && depoisPorDia !== null;
  const diferenca = temAmbos ? depoisPorDia - antesPorDia : null;
  return {
    antes: antesPorDia === null ? SEM_VALOR : `${formatarMoeda(antesPorDia, moeda)} por dia`,
    depois: depoisPorDia === null ? SEM_VALOR : `${formatarMoeda(depoisPorDia, moeda)} por dia`,
    diferenca: diferenca === null ? null : `${formatarMoeda(diferenca, moeda, true)} por dia`,
    projecaoDoMes:
      diferenca === null ? null : `${formatarMoeda(diferenca * DIAS_DA_PROJECAO, moeda, true)} em ${DIAS_DA_PROJECAO} dias`,
    tom: diferenca !== null && diferenca > 0 ? 'info' : 'neutral',
  };
}

export function acaoNaTela(acao: AcaoBruta, podeAlterarContas: boolean, agora: Date): AcaoNaTela {
  const estado = ESTADOS[acao.estado];
  const pendente = acao.estado === 'pendente';
  const venceEm = paraData(acao.venceEm);
  const vencida = venceEm.getTime() <= agora.getTime();
  const verbo = pendente ? (vencida ? 'Venceu em' : 'Vence em') : 'Vencia em';
  return {
    id: acao.id,
    titulo: acao.previa.titulo,
    alvo: acao.previa.alvo,
    estado: acao.estado,
    rotuloDoEstado: estado.rotulo,
    icone: estado.icone,
    tom: estado.tom,
    desfecho: acao.desfecho,
    avisoDeResultado: acao.estado === 'executando' ? AVISO_RESULTADO_DESCONHECIDO : null,
    rotuloAutomatica: acao.automatica ? ROTULO_AUTOMATICA : null,
    mudancas: acao.previa.mudancas.map((mudanca) => ({ campo: mudanca.campo, antes: mudanca.antes ?? 'sem valor', depois: mudanca.depois })),
    impacto: impactoNaTela(acao.previa.impactoFinanceiro),
    avisos: acao.previa.avisos,
    avisoNaoValidada: acao.previa.validadaNaPlataforma ? null : AVISO_NAO_VALIDADA,
    vencimento: `${verbo} ${quandoTexto(venceEm)}`,
    pendente,
    podeConfirmar: pendente && !vencida && podeAlterarContas,
    podeRecusar: pendente && !vencida,
    avisoDePapel: pendente && !podeAlterarContas ? AVISO_DE_PAPEL : null,
  };
}

export type EstadoDaTela = {
  readonly conversaId: string;
  readonly podeAlterarContas: boolean;
  readonly mensagens: readonly MensagemNaTela[];
  readonly acoes: readonly AcaoNaTela[];
  readonly enviando: boolean;
  readonly atividade: string | null;
  readonly erro: string | null;
  readonly ultimoTexto: string | null;
  readonly respondeu: boolean;
  readonly dialogo: string | null;
  readonly acaoEmDecisao: string | null;
  readonly erroDaDecisao: string | null;
};

export function estadoInicial(entrada: {
  readonly conversaId: string;
  readonly mensagens: readonly MensagemBruta[];
  readonly acoes: readonly AcaoBruta[];
  readonly podeAlterarContas: boolean;
  readonly agora: Date;
}): EstadoDaTela {
  const acoes = entrada.acoes.map((acao) => acaoNaTela(acao, entrada.podeAlterarContas, entrada.agora));
  return {
    conversaId: entrada.conversaId,
    podeAlterarContas: entrada.podeAlterarContas,
    mensagens: entrada.mensagens.map(mensagemNaTela),
    acoes,
    enviando: false,
    atividade: null,
    erro: null,
    ultimoTexto: null,
    respondeu: false,
    dialogo: acoes.find((acao) => acao.podeConfirmar)?.id ?? null,
    acaoEmDecisao: null,
    erroDaDecisao: null,
  };
}

export type PassoDaTela =
  | { readonly tipo: 'enviar'; readonly texto: string }
  | { readonly tipo: 'evento'; readonly evento: EventoNaTela; readonly agora: Date }
  | { readonly tipo: 'falha'; readonly mensagem: string }
  | { readonly tipo: 'fim' }
  | { readonly tipo: 'sincronizar'; readonly servidor: EstadoDaTela }
  | { readonly tipo: 'abrir_dialogo'; readonly acaoId: string }
  | { readonly tipo: 'fechar_dialogo' }
  | { readonly tipo: 'decisao_iniciada'; readonly acaoId: string }
  | { readonly tipo: 'decisao_falhou'; readonly mensagem: string }
  | { readonly tipo: 'decidida'; readonly acao: AcaoBruta; readonly registro: MensagemBruta | null; readonly agora: Date };

const ATIVIDADE_ENVIANDO = 'Enviando sua mensagem…';
const ATIVIDADE_PENSANDO = 'Pensando…';
const ERRO_INTERROMPIDO = 'A conexão foi interrompida antes de a resposta terminar. Confira o histórico e tente de novo.';
const ERRO_NA_DECISAO = 'Não foi possível registrar sua decisão. Tente de novo.';

function comoAtividade(titulo: string): string {
  return `${titulo.trim().replace(/[.…]+$/, '')}…`;
}

function acrescentar(mensagens: readonly MensagemNaTela[], bruta: MensagemBruta): readonly MensagemNaTela[] {
  return mensagens.some((mensagem) => mensagem.id === bruta.id) ? mensagens : [...mensagens, mensagemNaTela(bruta)];
}

function substituir(acoes: readonly AcaoNaTela[], nova: AcaoNaTela): readonly AcaoNaTela[] {
  return acoes.some((acao) => acao.id === nova.id) ? acoes.map((acao) => (acao.id === nova.id ? nova : acao)) : [...acoes, nova];
}

function proximoDialogo(acoes: readonly AcaoNaTela[], exceto: string): string | null {
  return acoes.find((acao) => acao.podeConfirmar && acao.id !== exceto)?.id ?? null;
}

export function reduzir(estado: EstadoDaTela, passo: PassoDaTela): EstadoDaTela {
  switch (passo.tipo) {
    case 'enviar':
      return { ...estado, enviando: true, erro: null, respondeu: false, ultimoTexto: passo.texto, atividade: ATIVIDADE_ENVIANDO };
    case 'falha':
      return { ...estado, enviando: false, atividade: null, erro: passo.mensagem };
    case 'sincronizar': {
      if (estado.enviando || estado.acaoEmDecisao !== null) return estado;
      const dialogoValido = estado.dialogo !== null && passo.servidor.acoes.some((acao) => acao.id === estado.dialogo && acao.podeConfirmar);
      return { ...estado, mensagens: passo.servidor.mensagens, acoes: passo.servidor.acoes, dialogo: dialogoValido ? estado.dialogo : null };
    }
    case 'fim':
      if (estado.respondeu || estado.erro) return { ...estado, enviando: false, atividade: null };
      return { ...estado, enviando: false, atividade: null, erro: ERRO_INTERROMPIDO };
    case 'abrir_dialogo':
      return { ...estado, dialogo: passo.acaoId, erroDaDecisao: null };
    case 'fechar_dialogo':
      return { ...estado, dialogo: null, erroDaDecisao: null };
    case 'decisao_iniciada':
      return { ...estado, acaoEmDecisao: passo.acaoId, erroDaDecisao: null };
    case 'decisao_falhou':
      return { ...estado, acaoEmDecisao: null, erroDaDecisao: passo.mensagem || ERRO_NA_DECISAO };
    case 'decidida': {
      const acao = acaoNaTela(passo.acao, estado.podeAlterarContas, passo.agora);
      const acoes = substituir(estado.acoes, acao);
      return {
        ...estado,
        acoes,
        mensagens: passo.registro ? acrescentar(estado.mensagens, passo.registro) : estado.mensagens,
        acaoEmDecisao: null,
        erroDaDecisao: null,
        dialogo: proximoDialogo(acoes, acao.id),
      };
    }
    case 'evento':
      return reduzirEvento(estado, passo.evento, passo.agora);
  }
}

function reduzirEvento(estado: EstadoDaTela, evento: EventoNaTela, agora: Date): EstadoDaTela {
  switch (evento.tipo) {
    case 'mensagem_do_usuario':
      return { ...estado, mensagens: acrescentar(estado.mensagens, evento.mensagem), atividade: ATIVIDADE_PENSANDO, ultimoTexto: null };
    case 'ferramenta_iniciada':
      return { ...estado, atividade: comoAtividade(evento.titulo) };
    case 'ferramenta_concluida':
      return { ...estado, atividade: ATIVIDADE_PENSANDO };
    case 'acao': {
      const acao = acaoNaTela(evento.acao, estado.podeAlterarContas, agora);
      return {
        ...estado,
        acoes: substituir(estado.acoes, acao),
        dialogo: acao.podeConfirmar && estado.dialogo === null ? acao.id : estado.dialogo,
      };
    }
    case 'resposta':
      return { ...estado, mensagens: acrescentar(estado.mensagens, evento.mensagem), respondeu: true, enviando: false, atividade: null };
    case 'erro':
      return { ...estado, enviando: false, atividade: null, erro: evento.mensagem };
  }
}

export function acoesDaMensagem(estado: EstadoDaTela, mensagem: MensagemNaTela): readonly AcaoNaTela[] {
  return estado.acoes.filter((acao) => mensagem.acaoIds.includes(acao.id));
}

export function acoesSoltas(estado: EstadoDaTela): readonly AcaoNaTela[] {
  const ligadas = new Set(estado.mensagens.flatMap((mensagem) => mensagem.acaoIds));
  return estado.acoes.filter((acao) => !ligadas.has(acao.id));
}

export function acaoDoDialogo(estado: EstadoDaTela): AcaoNaTela | null {
  return estado.acoes.find((acao) => acao.id === estado.dialogo) ?? null;
}

export function separarLinhas(resto: string, pedaco: string): { readonly linhas: readonly string[]; readonly resto: string } {
  const partes = `${resto}${pedaco}`.split('\n');
  const novoResto = partes.pop() ?? '';
  return { linhas: partes.map((linha) => linha.replace(/\r$/, '')).filter((linha) => linha.trim() !== ''), resto: novoResto };
}

const TIPOS_DE_EVENTO: ReadonlySet<string> = new Set(['mensagem_do_usuario', 'ferramenta_iniciada', 'ferramenta_concluida', 'acao', 'resposta', 'erro']);

function objeto(valor: unknown): Record<string, unknown> | null {
  return typeof valor === 'object' && valor !== null && !Array.isArray(valor) ? (valor as Record<string, unknown>) : null;
}

export function lerEvento(linha: string): EventoNaTela | null {
  let dado: unknown;
  try {
    dado = JSON.parse(linha);
  } catch {
    return null;
  }
  const evento = objeto(dado);
  if (!evento || typeof evento.tipo !== 'string' || !TIPOS_DE_EVENTO.has(evento.tipo)) return null;
  switch (evento.tipo) {
    case 'mensagem_do_usuario':
    case 'resposta':
      return objeto(evento.mensagem) && typeof objeto(evento.mensagem)!.id === 'string' ? (evento as unknown as EventoNaTela) : null;
    case 'acao': {
      const acao = objeto(evento.acao);
      return acao && typeof acao.id === 'string' && objeto(acao.previa) ? (evento as unknown as EventoNaTela) : null;
    }
    case 'ferramenta_iniciada':
      return typeof evento.nome === 'string' && typeof evento.titulo === 'string' ? (evento as unknown as EventoNaTela) : null;
    case 'ferramenta_concluida':
      return typeof evento.nome === 'string' && typeof evento.desfecho === 'string' ? (evento as unknown as EventoNaTela) : null;
    default:
      return typeof evento.mensagem === 'string' ? (evento as unknown as EventoNaTela) : null;
  }
}

const ERROS_HTTP: Readonly<Record<number, string>> = {
  400: 'A mensagem não pôde ser enviada. Confira o texto e tente de novo.',
  401: 'Sua sessão expirou. Entre de novo para continuar.',
  403: 'Você não tem permissão para usar esta conversa.',
  404: 'Esta conversa não foi encontrada.',
  409: 'O agente ainda está respondendo a outra mensagem desta conversa. Aguarde e tente de novo.',
  429: 'Muitas mensagens em pouco tempo. Aguarde um instante e tente de novo.',
};

export function erroDaResposta(status: number, corpo: unknown): string {
  const enviado = objeto(corpo)?.erro;
  if (typeof enviado === 'string' && enviado.trim() !== '') return enviado;
  return ERROS_HTTP[status] ?? 'Não foi possível falar com o agente agora. Tente de novo.';
}

export const MENSAGEM_DE_REDE = 'Não foi possível conectar. Confira sua internet e tente de novo.';

const AVISO_DO_CONTADOR = Math.floor(MENSAGEM_MAXIMA * 0.85);

export type CompositorNaTela = {
  readonly podeEnviar: boolean;
  readonly mostrarContador: boolean;
  readonly contador: string;
  readonly acimaDoLimite: boolean;
};

export function compositorNaTela(texto: string, enviando: boolean): CompositorNaTela {
  const tamanho = texto.length;
  const acima = tamanho > MENSAGEM_MAXIMA;
  return {
    podeEnviar: !enviando && !acima && texto.trim() !== '',
    mostrarContador: tamanho >= AVISO_DO_CONTADOR,
    contador: `${new Intl.NumberFormat('pt-BR').format(tamanho)} de ${new Intl.NumberFormat('pt-BR').format(MENSAGEM_MAXIMA)} caracteres`,
    acimaDoLimite: acima,
  };
}

export function teclaEnvia(tecla: { readonly key: string; readonly shiftKey: boolean; readonly isComposing: boolean }): boolean {
  return tecla.key === 'Enter' && !tecla.shiftKey && !tecla.isComposing;
}

export const SUGESTOES_DE_PEDIDO: readonly string[] = [
  'Resuma o desempenho dos meus clientes ativos nos últimos 7 dias',
  'Quais campanhas do cliente X estão pausadas?',
  'Aumente em 10% o orçamento diário da campanha Y do cliente X',
  'Peça ao redator três títulos para o cliente X',
];

export type OpcaoDeCliente = { readonly id: string; readonly nome: string };

export function opcoesDeClientes(
  clientes: readonly { readonly id: string; readonly name: string; readonly status: string }[],
  clientIds: readonly string[] | null,
  jaEscolhidos: readonly string[] = [],
): readonly OpcaoDeCliente[] {
  const permitidos = clientIds === null ? null : new Set(clientIds);
  return clientes
    .filter((cliente) => (cliente.status === 'active' || jaEscolhidos.includes(cliente.id)) && (permitidos === null || permitidos.has(cliente.id)))
    .map((cliente) => ({ id: cliente.id, nome: cliente.name }))
    .sort((a, b) => a.nome.localeCompare(b.nome, 'pt-BR'));
}

function semAcento(texto: string): string {
  return texto.normalize('NFD').replace(/[̀-ͯ]/g, '').toLowerCase();
}

export function filtrarOpcoes(opcoes: readonly OpcaoDeCliente[], busca: string): readonly OpcaoDeCliente[] {
  const termo = semAcento(busca.trim());
  return termo === '' ? opcoes : opcoes.filter((opcao) => semAcento(opcao.nome).includes(termo));
}

export function alternarSelecao(ids: readonly string[], id: string): readonly string[] {
  return ids.includes(id) ? ids.filter((atual) => atual !== id) : [...ids, id];
}

export function resumoDoFoco(opcoes: readonly OpcaoDeCliente[], ids: readonly string[]): string {
  if (ids.length === 0) return 'Sem cliente em foco';
  const nomes = ids.map((id) => opcoes.find((opcao) => opcao.id === id)?.nome ?? 'Cliente indisponível');
  return nomes.length <= 2 ? nomes.join(', ') : `${nomes.slice(0, 2).join(', ')} e mais ${nomes.length - 2}`;
}

export const TEXTO_DO_FOCO =
  'O foco só dá contexto ao agente. Ele alcança todos os clientes que você alcança, mesmo os que não estão em foco.';

export type ItemDaLista = {
  readonly id: string;
  readonly href: string;
  readonly titulo: string;
  readonly clientes: readonly string[];
  readonly quando: string;
};

export function itemDaLista(conversa: {
  readonly id: string;
  readonly titulo: string;
  readonly clientes: readonly { readonly nome: string }[];
  readonly atualizadaEm: Datavel;
}): ItemDaLista {
  return {
    id: conversa.id,
    href: `/chat/${conversa.id}`,
    titulo: conversa.titulo,
    clientes: conversa.clientes.map((cliente) => cliente.nome),
    quando: `Atualizada em ${quandoTexto(conversa.atualizadaEm)}`,
  };
}

export type PainelDoAgente = {
  readonly resumo: string;
  readonly grupos: readonly {
    readonly chave: string;
    readonly titulo: string;
    readonly resumo: string;
    readonly ferramentas: readonly { readonly nome: string; readonly titulo: string; readonly descricao: string; readonly rotulo: string; readonly tom: 'leitura' | 'confirma' | 'gasto' }[];
  }[];
  readonly especialistas: readonly { readonly chave: string; readonly titulo: string }[];
  readonly modoAutomatico: boolean;
  readonly textoDoModo: string;
  readonly podeAlterarModo: boolean;
  readonly rotuloDoBotao: string;
  readonly proximoValor: 'sim' | 'nao';
  readonly pedeConfirmacao: boolean;
};

export type CatalogoEntrada = {
  readonly total: number;
  readonly alteramConta: number;
  readonly grupos: readonly {
    readonly chave: string;
    readonly titulo: string;
    readonly resumo: string;
    readonly ferramentas: readonly { readonly nome: string; readonly titulo: string; readonly descricao: string; readonly tom: 'leitura' | 'confirma' | 'gasto'; readonly rotuloDaClasse: string }[];
  }[];
  readonly especialistas: readonly { readonly chave: string; readonly titulo: string }[];
};

export const TEXTO_MODO_PERGUNTA = 'Pergunta antes de alterar contas';
export const TEXTO_MODO_AUTOMATICO = 'Modo automático: pausa, reduz e aumenta verba até 30% dentro do teto do cliente sem perguntar';
export const EXPLICACAO_DO_MODO_AUTOMATICO =
  'Com o modo automático ligado, pausar, reduzir orçamento e aumentar orçamento em até 30% deixam de pedir sua confirmação e são aplicados na hora, até cinco por pedido. O aumento só é automático quando o gasto real recente do cliente, mais os aumentos automáticos das últimas 24 horas e o aumento novo, cabem no teto do cliente; sem esses dados, ele pergunta. Retomar o que está pausado e criar campanha continuam perguntando sempre.';

function plural(quantidade: number, singular: string, pluralTexto: string): string {
  return `${quantidade} ${quantidade === 1 ? singular : pluralTexto}`;
}

export function painelDoAgente(entrada: { readonly catalogo: CatalogoEntrada; readonly modoAutomatico: boolean; readonly podeAdministrar: boolean }): PainelDoAgente {
  const { catalogo, modoAutomatico } = entrada;
  return {
    resumo: `${plural(catalogo.total, 'ferramenta', 'ferramentas')}, ${catalogo.alteramConta} ${catalogo.alteramConta === 1 ? 'altera' : 'alteram'} conta`,
    grupos: catalogo.grupos.map((grupo) => ({
      chave: grupo.chave,
      titulo: grupo.titulo,
      resumo: grupo.resumo,
      ferramentas: grupo.ferramentas.map((ferramenta) => ({
        nome: ferramenta.nome,
        titulo: ferramenta.titulo,
        descricao: ferramenta.descricao,
        rotulo: ferramenta.rotuloDaClasse,
        tom: ferramenta.tom,
      })),
    })),
    especialistas: catalogo.especialistas,
    modoAutomatico,
    textoDoModo: modoAutomatico ? TEXTO_MODO_AUTOMATICO : TEXTO_MODO_PERGUNTA,
    podeAlterarModo: entrada.podeAdministrar,
    rotuloDoBotao: modoAutomatico ? 'Voltar a perguntar antes de alterar' : 'Ligar modo automático',
    proximoValor: modoAutomatico ? 'nao' : 'sim',
    pedeConfirmacao: !modoAutomatico,
  };
}

export type EstadoDoPainel = boolean | null;

export function painelAberto(estado: EstadoDoPainel, telaLarga: boolean, abertoNaTelaLarga: boolean): boolean {
  return estado === null ? telaLarga && abertoNaTelaLarga : estado;
}

export function alternarPainel(estado: EstadoDoPainel, telaLarga: boolean, abertoNaTelaLarga: boolean): boolean {
  return !painelAberto(estado, telaLarga, abertoNaTelaLarga);
}
