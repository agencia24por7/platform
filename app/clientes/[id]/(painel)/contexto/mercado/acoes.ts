'use server';

import { redirect } from 'next/navigation';
import { escopoDoClienteNaOrganizacao } from '@/../app/clientes/[id]/_escopo';
import { modules } from '@/composition';
import { comAviso, rotaDoCliente } from '@/modules/clients/domain/painel/enderecos';
import type { MemberRole } from '@/modules/identity/domain/user';
import { atorAtual } from '@/shared/http/ator';
import type { Failure } from '@/shared/result/failure';
import type { Result } from '@/shared/result/result';

const LIMITE_DA_MENSAGEM = 300;
const ANCORA = '#mercado-do-cliente';

function texto(formData: FormData, campo: string): string {
  const valor = formData.get(campo);
  return typeof valor === 'string' ? valor : '';
}

function voltar(clienteId: string, tipo: 'feito' | 'erro', mensagem: string): never {
  redirect(`${comAviso(rotaDoCliente(clienteId, 'contexto', { mercado: 'aberto' }), tipo, mensagem.slice(0, LIMITE_DA_MENSAGEM))}${ANCORA}`);
}

async function executar<T>(
  formData: FormData,
  sucesso: string,
  chamar: (comando: { organizationId: string; clientId: string; papelDeQuemAge: MemberRole }) => Promise<Result<T, Failure>>,
): Promise<never> {
  const escopo = await escopoDoClienteNaOrganizacao(texto(formData, 'clienteId'));
  if (!escopo) redirect('/clientes');
  const resultado = await chamar(escopo.comando);
  if (!resultado.ok) voltar(escopo.cliente.id, 'erro', resultado.error.message);
  return voltar(escopo.cliente.id, 'feito', sucesso);
}

export async function pesquisarMercadoAcao(formData: FormData): Promise<void> {
  const lentes = formData.getAll('lentes').filter((valor): valor is string => typeof valor === 'string');
  const ator = await atorAtual();
  return executar(formData, 'Pesquisa de mercado solicitada. Ela começa no próximo minuto e leva cerca de 6 minutos.', (comando) =>
    modules().mercado.solicitarPesquisa({ ...comando, lentes }, ator),
  );
}

export async function arquivarAchadoDeMercadoAcao(formData: FormData): Promise<void> {
  const achadoId = texto(formData, 'achadoId');
  const ator = await atorAtual();
  return executar(formData, 'Achado de mercado arquivado.', (comando) => modules().mercado.arquivarAchado({ ...comando, achadoId }, ator));
}
