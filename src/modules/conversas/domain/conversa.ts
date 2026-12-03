import type { ClasseDeFerramenta, PreviaDaAcao } from '@/modules/ia/domain/ferramenta';
import type { MensagemDaConversa } from '@/modules/ia/domain/conversa';

export const TITULO_MAXIMO = 120;
export const MENSAGEM_MAXIMA = 8_000;
export const RESPOSTA_MAXIMA = 40_000;
export const CLIENTES_POR_CONVERSA = 50;
export const CONVERSAS_NA_LISTA = 100;
export const MENSAGENS_NO_HISTORICO = 40;
export const CARACTERES_NO_HISTORICO = 60_000;
export const FERRAMENTAS_POR_MENSAGEM = 40;

export type PapelGravado = 'usuario' | 'assistente' | 'registro';

export type DesfechoDaFerramenta = 'ok' | 'falhou' | 'aguardando_confirmacao' | 'aplicada';

export type FerramentaUsada = {
  readonly nome: string;
  readonly titulo: string;
  readonly desfecho: DesfechoDaFerramenta;
  readonly acaoId?: string;
};

export type Mensagem = {
  readonly id: string;
  readonly papel: PapelGravado;
  readonly texto: string;
  readonly ferramentas: readonly FerramentaUsada[];
  readonly criadaEm: Date;
};

export type ClienteDaConversa = { readonly id: string; readonly nome: string };

export type Conversa = {
  readonly id: string;
  readonly organizationId: string;
  readonly donoId: string;
  readonly titulo: string;
  readonly clientes: readonly ClienteDaConversa[];
  readonly criadaEm: Date;
  readonly atualizadaEm: Date;
};

export const ESTADOS_DA_ACAO = ['pendente', 'executando', 'executada', 'falhou', 'recusada', 'expirada'] as const;
export type EstadoDaAcao = (typeof ESTADOS_DA_ACAO)[number];

export type Acao = {
  readonly id: string;
  readonly conversaId: string;
  readonly organizationId: string;
  readonly clienteId: string;
  readonly ferramenta: string;
  readonly classe: Exclude<ClasseDeFerramenta, 'leitura'>;
  readonly entrada: Record<string, unknown>;
  readonly previa: PreviaDaAcao;
  readonly estado: EstadoDaAcao;
  readonly automatica: boolean;
  readonly desfecho: string | null;
  readonly criadaEm: Date;
  readonly venceEm: Date;
};

const ESPACOS = /\s+/g;

export function tituloDaPrimeiraMensagem(texto: string): string {
  const limpo = texto.replace(ESPACOS, ' ').trim();
  if (limpo.length === 0) return 'Nova conversa';
  return limpo.length <= 60 ? limpo : `${limpo.slice(0, 57).trimEnd()}...`;
}

export function tituloValido(titulo: string): string | null {
  const limpo = titulo.replace(ESPACOS, ' ').trim();
  return limpo.length >= 1 && limpo.length <= TITULO_MAXIMO ? limpo : null;
}

export function acaoVencida(acao: Pick<Acao, 'venceEm'>, agora: Date): boolean {
  return acao.venceEm.getTime() <= agora.getTime();
}

const ABERTURA_DA_NOTA_DE_FERRAMENTAS = '[nota do sistema, ferramentas usadas neste turno: ';
const NOTA_DE_FERRAMENTAS_NO_FIM = /\s*\[(?:nota do sistema, )?ferramentas usadas neste turno:[^\]]*\]\s*$/i;

export function semNotaDeFerramentas(texto: string): string {
  return texto.replace(NOTA_DE_FERRAMENTAS_NO_FIM, '').trimEnd();
}

export const SAIDA_MAXIMA_DE_FERRAMENTA = 24_000;

export function saidaParaOModelo(saida: unknown): unknown {
  const texto = JSON.stringify(saida ?? null);
  if (texto.length <= SAIDA_MAXIMA_DE_FERRAMENTA) return saida;
  return {
    truncado: true,
    aviso: 'O resultado passou do tamanho que cabe num turno. Peça de novo com filtro, limite menor ou modo resumido, ou leia um item por vez.',
    inicioDoResultado: texto.slice(0, SAIDA_MAXIMA_DE_FERRAMENTA),
  };
}

const ROTULO_DO_REGISTRO = '[registro do sistema, não é pedido do usuário]';

function textoParaOModelo(mensagem: Mensagem): string {
  if (mensagem.papel === 'usuario' || mensagem.ferramentas.length === 0) {
    return mensagem.papel === 'registro' ? `${ROTULO_DO_REGISTRO} ${mensagem.texto}` : mensagem.texto;
  }
  const usadas = mensagem.ferramentas.map((ferramenta) => `${ferramenta.nome} (${ferramenta.desfecho}${ferramenta.acaoId ? `, ação ${ferramenta.acaoId.slice(0, 8)}` : ''})`).join(', ');
  if (mensagem.papel === 'registro') return `${ROTULO_DO_REGISTRO} ${mensagem.texto}\n\n${ABERTURA_DA_NOTA_DE_FERRAMENTAS}${usadas}]`;
  return `${mensagem.texto}\n\n${ABERTURA_DA_NOTA_DE_FERRAMENTAS}${usadas}]`;
}

function papelParaOModelo(papel: PapelGravado): MensagemDaConversa['papel'] {
  return papel === 'assistente' ? 'assistente' : 'usuario';
}

export function historicoParaOModelo(mensagens: readonly Mensagem[]): readonly MensagemDaConversa[] {
  const recentes = mensagens.slice(-MENSAGENS_NO_HISTORICO);
  const escolhidas: MensagemDaConversa[] = [];
  let caracteres = 0;
  for (let i = recentes.length - 1; i >= 0; i -= 1) {
    const mensagem = recentes[i]!;
    const texto = textoParaOModelo(mensagem);
    if (escolhidas.length > 0 && caracteres + texto.length > CARACTERES_NO_HISTORICO) break;
    caracteres += texto.length;
    escolhidas.unshift({ papel: papelParaOModelo(mensagem.papel), texto });
  }
  while (escolhidas.length > 0 && escolhidas[0]!.papel !== 'usuario') escolhidas.shift();

  const fundidas: MensagemDaConversa[] = [];
  for (const mensagem of escolhidas) {
    const anterior = fundidas.at(-1);
    if (anterior && anterior.papel === mensagem.papel) {
      fundidas[fundidas.length - 1] = { papel: anterior.papel, texto: `${anterior.texto}\n\n${mensagem.texto}` };
      continue;
    }
    fundidas.push(mensagem);
  }
  return fundidas;
}
