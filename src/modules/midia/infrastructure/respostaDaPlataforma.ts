import { failure, type Failure } from '@/shared/result/failure';
import type { CredencialDeMidia } from '../application/portas.ts';

export const PRAZO_DA_CHAMADA_MS = 20_000;
export const TAMANHO_MAXIMO_DA_MENSAGEM = 300;

export const SEM_PERMISSAO_DE_GESTAO = failure(
  'forbidden',
  'A conexão não tem permissão de gestão nesta conta: reautorize a conexão com permissão de gerenciar anúncios.',
);
export const LIMITE_DA_PLATAFORMA = failure('rate_limited', 'A plataforma pediu para esperar antes de novas chamadas.');
export const PLATAFORMA_RECUSOU = failure('validation', 'A plataforma de anúncios recusou o pedido. Nada foi aplicado.');
export const PLATAFORMA_INDISPONIVEL = failure('unavailable', 'A plataforma de anúncios não respondeu agora. Tente de novo em instantes.');

const ENDERECO = /https?:\/\/\S+/gi;

export function resumirMensagem(texto: string, credencial: CredencialDeMidia): string {
  let limpo = texto.replace(ENDERECO, '[endereço]');
  for (const segredo of [credencial.token, credencial.provaDoSegredo, ...Object.values(credencial.cabecalhos)]) {
    if (segredo && segredo.length >= 6) limpo = limpo.split(segredo).join('[oculto]');
  }
  limpo = limpo.replace(/\s+/g, ' ').trim();
  return limpo.length > TAMANHO_MAXIMO_DA_MENSAGEM ? `${limpo.slice(0, TAMANHO_MAXIMO_DA_MENSAGEM - 1)}…` : limpo;
}

export function falhaDeValidacao(mensagem: string | null, credencial: CredencialDeMidia): Failure {
  const resumo = mensagem ? resumirMensagem(mensagem, credencial) : '';
  return failure('validation', resumo ? `A plataforma recusou a mudança: ${resumo}` : 'A plataforma recusou a mudança.');
}

export type ResultadoHttp = { readonly status: number; readonly corpo: unknown; readonly cabecalhos: Readonly<Record<string, string>> };

const CABECALHOS_DE_USO = ['x-app-usage', 'x-business-use-case-usage', 'x-ad-account-usage', 'retry-after'];

export async function chamarJson(
  buscar: typeof fetch,
  url: string,
  init: { readonly method: 'GET' | 'POST'; readonly headers: Record<string, string>; readonly body?: string },
): Promise<ResultadoHttp | null> {
  try {
    const resposta = await buscar(url, {
      method: init.method,
      headers: init.headers,
      body: init.body,
      redirect: 'manual',
      signal: AbortSignal.timeout(PRAZO_DA_CHAMADA_MS),
    });
    const texto = await resposta.text();
    const cabecalhos: Record<string, string> = {};
    for (const nome of CABECALHOS_DE_USO) {
      const valor = resposta.headers?.get?.(nome);
      if (typeof valor === 'string') cabecalhos[nome] = valor;
    }
    return { status: resposta.status, corpo: texto ? JSON.parse(texto) : null, cabecalhos };
  } catch {
    return null;
  }
}

export function objeto(valor: unknown): Record<string, unknown> {
  return valor !== null && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {};
}

export function lista(valor: unknown): readonly unknown[] {
  return Array.isArray(valor) ? valor : [];
}

export function texto(valor: unknown): string | null {
  return typeof valor === 'string' && valor.length > 0 ? valor : null;
}

export function numero(valor: unknown): number {
  const convertido = Number(valor);
  return Number.isFinite(convertido) ? convertido : 0;
}
