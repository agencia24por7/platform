export const ID_DO_RD = /^[a-f0-9]{24}$/i;
export const TIPOS_DE_TAREFA = ['task', 'call', 'email', 'meeting', 'visit', 'lunch', 'whatsapp'] as const;
export type TipoDeTarefa = (typeof TIPOS_DE_TAREFA)[number];
export type SituacaoDaNegociacao = 'aberta' | 'ganha' | 'perdida';

export type ContaDoCrm = {
  readonly organizationId: string;
  readonly clienteId: string;
  readonly connectionId: string;
  readonly externalId: string;
};

export type EtapaDoFunil = { readonly id: string; readonly nome: string; readonly funilId: string; readonly funil: string };

export type ResumoDaNegociacao = {
  readonly id: string;
  readonly situacao: SituacaoDaNegociacao;
  readonly pausada: boolean;
  readonly etapaId: string | null;
  readonly etapa: string | null;
  readonly funilId: string | null;
  readonly valor: number | null;
  readonly origem: string | null;
  readonly campanha: string | null;
  readonly motivoDaPerda: string | null;
  readonly criadaEm: string | null;
};

export const TAMANHO_MAXIMO_DO_TEXTO = 1000;
export const TAMANHO_MAXIMO_DO_ASSUNTO = 120;
const CARACTERE_DE_CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/;

export function textoValido(texto: string, maximo: number): boolean {
  const limpo = texto.trim();
  return limpo.length > 0 && limpo.length <= maximo && !CARACTERE_DE_CONTROLE.test(limpo);
}

export function situacaoDe(win: unknown): SituacaoDaNegociacao {
  if (win === true) return 'ganha';
  if (win === false) return 'perdida';
  return 'aberta';
}
