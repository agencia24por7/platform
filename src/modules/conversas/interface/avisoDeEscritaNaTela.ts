import {
  PONTOS_DO_AVISO_DE_ESCRITA,
  ROTULO_DO_ACEITE_DE_ESCRITA,
  TITULO_DO_AVISO_DE_ESCRITA,
  VERSAO_DO_AVISO_DE_ESCRITA,
} from '../domain/avisoDeEscrita.ts';

export type AvisoDeEscritaNaTela = {
  readonly versao: number;
  readonly titulo: string;
  readonly pontos: readonly string[];
  readonly rotuloDoBotao: string;
};

export function avisoDeEscritaNaTela(entrada: { readonly podeOperarContas: boolean; readonly aceito: boolean }): AvisoDeEscritaNaTela | null {
  if (!entrada.podeOperarContas || entrada.aceito) return null;
  return {
    versao: VERSAO_DO_AVISO_DE_ESCRITA,
    titulo: TITULO_DO_AVISO_DE_ESCRITA,
    pontos: PONTOS_DO_AVISO_DE_ESCRITA,
    rotuloDoBotao: ROTULO_DO_ACEITE_DE_ESCRITA,
  };
}
