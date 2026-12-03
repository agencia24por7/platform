'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { modules } from '@/composition';
import type { Acao, Conversa, Mensagem } from '@/modules/conversas/domain/conversa';
import { list, text } from '@/shared/http/actions';
import { atorAtual } from '@/shared/http/ator';
import { requireContext } from '@/shared/http/currentOrganization';
import {
  COOKIE_DA_PRIMEIRA_MENSAGEM,
  empacotarPrimeiraMensagem,
  VALIDADE_DA_PRIMEIRA_MENSAGEM_S,
} from '@/modules/conversas/interface/primeiraMensagem';
import { escopoDoAgente, podeAlterarContas, quemConversa } from './_contexto';

export type EstadoDaDecisao = { readonly erro?: string; readonly acao?: Acao; readonly registro?: Mensagem };
export type EstadoDosClientes = { readonly erro?: string; readonly conversa?: Conversa };

export async function criarConversa(formData: FormData): Promise<void> {
  const ctx = await requireContext();
  const criada = await modules().conversas.service.criar(quemConversa(ctx), { clienteIds: list(formData, 'clienteId'), primeiraMensagem: text(formData, 'mensagem') });
  if (!criada.ok) redirect(`/chat?erro=${encodeURIComponent(criada.error.message)}`);
  const pacote = empacotarPrimeiraMensagem(criada.value.id, text(formData, 'mensagem'));
  if (pacote) {
    (await cookies()).set(COOKIE_DA_PRIMEIRA_MENSAGEM, pacote, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      path: '/chat',
      maxAge: VALIDADE_DA_PRIMEIRA_MENSAGEM_S,
    });
  }
  revalidatePath('/chat');
  redirect(`/chat/${criada.value.id}`);
}

export async function consumirPrimeiraMensagem(): Promise<void> {
  await requireContext();
  (await cookies()).delete({ name: COOKIE_DA_PRIMEIRA_MENSAGEM, path: '/chat' });
}

export async function renomearConversa(formData: FormData): Promise<void> {
  const ctx = await requireContext();
  const id = text(formData, 'conversaId');
  await modules().conversas.service.renomear(quemConversa(ctx), id, text(formData, 'titulo'));
  revalidatePath('/chat');
  redirect(`/chat/${encodeURIComponent(id)}`);
}

export async function apagarConversa(formData: FormData): Promise<void> {
  const ctx = await requireContext();
  await modules().conversas.service.apagar(quemConversa(ctx), text(formData, 'conversaId'), await atorAtual());
  revalidatePath('/chat');
  redirect('/chat');
}

const ENTRADA_INVALIDA = 'Pedido inválido.';
const texto = (valor: unknown): valor is string => typeof valor === 'string' && valor.length <= 64;

export async function definirClientesDaConversa(conversaId: string, clienteIds: readonly string[]): Promise<EstadoDosClientes> {
  const ctx = await requireContext();
  if (!texto(conversaId) || !Array.isArray(clienteIds) || clienteIds.length > 100 || !clienteIds.every(texto)) return { erro: ENTRADA_INVALIDA };
  const definida = await modules().conversas.service.definirClientes(quemConversa(ctx), conversaId, clienteIds);
  if (!definida.ok) return { erro: definida.error.message };
  revalidatePath('/chat');
  return { conversa: definida.value };
}

export async function decidirAcao(conversaId: string, acaoId: string, decisao: 'confirmar' | 'recusar'): Promise<EstadoDaDecisao> {
  const ctx = await requireContext();
  if (!texto(conversaId) || !texto(acaoId)) return { erro: ENTRADA_INVALIDA };
  if (decisao !== 'confirmar' && decisao !== 'recusar') return { erro: 'Decisão inválida.' };
  if (decisao === 'confirmar' && !podeAlterarContas(ctx)) return { erro: 'Seu papel não permite alterar contas de anúncio.' };
  const aberta = await modules().conversas.service.abrir(quemConversa(ctx), conversaId);
  if (!aberta.ok) return { erro: aberta.error.message };

  const decidida = await modules().conversas.service.decidirAcao(conversaId, acaoId, decisao, escopoDoAgente(ctx, conversaId, await atorAtual()));
  if (!decidida.ok) return { erro: decidida.error.message };
  return { acao: decidida.value.acao, registro: decidida.value.registro };
}

export async function definirModoAutomatico(formData: FormData): Promise<void> {
  const ctx = await requireContext();
  const ligado = text(formData, 'ligado') === 'sim';
  const resultado = await modules().conversas.service.definirModoAutomatico({ ...quemConversa(ctx), papel: ctx.role }, ligado, await atorAtual());
  revalidatePath('/chat');
  const voltarPara = text(formData, 'voltarPara');
  const destino = /^\/chat(\/[0-9a-f-]{36})?$/.test(voltarPara) ? voltarPara : '/chat';
  redirect(resultado.ok ? destino : `${destino}?erro=${encodeURIComponent(resultado.error.message)}`);
}

export async function aceitarAvisoDeEscrita(formData: FormData): Promise<void> {
  const ctx = await requireContext();
  const resultado = await modules().conversas.service.aceitarAvisoDeEscrita({ ...quemConversa(ctx), papel: ctx.role }, await atorAtual());
  revalidatePath('/chat');
  const voltarPara = text(formData, 'voltarPara');
  const destino = /^\/chat(\/[0-9a-f-]{36})?$/.test(voltarPara) ? voltarPara : '/chat';
  redirect(resultado.ok ? destino : `${destino}?erro=${encodeURIComponent(resultado.error.message)}`);
}
