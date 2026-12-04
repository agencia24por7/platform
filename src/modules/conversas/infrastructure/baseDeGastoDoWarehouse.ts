import type { BaseDeGasto } from '../application/portas.ts';

export const DIAS_MINIMOS_DA_BASE_DE_GASTO = 3;
const JANELA_EM_DIAS = 7;
const MS_POR_DIA = 86_400_000;

type ContaDoCliente = { readonly externalId: string };

type LinhaDeGasto = Readonly<Record<string, string | number | boolean | null>>;

export type ConsultaDeGasto = (pedido: { readonly organizationId: string; readonly clienteId: string; readonly de: string; readonly ate: string }) => Promise<{ readonly linhas: readonly LinhaDeGasto[]; readonly truncado: boolean } | null>;

function normalizarContaDeAnuncio(identificador: string): string {
  return identificador.replace(/^act_/i, '').replace(/-/g, '');
}

export function criarBaseDeGastoDoWarehouse(deps: {
  readonly contasDoCliente: (organizationId: string, clienteId: string) => Promise<readonly ContaDoCliente[]>;
  readonly consultar: ConsultaDeGasto;
  readonly agora?: () => Date;
}): BaseDeGasto {
  const agora = deps.agora ?? (() => new Date());

  return async ({ organizationId, clienteId, moeda }) => {
    const contas = await deps.contasDoCliente(organizationId, clienteId);
    if (contas.length === 0) return null;
    const dia = (deslocamento: number) => new Date(agora().getTime() - deslocamento * MS_POR_DIA).toISOString().slice(0, 10);
    const resposta = await deps.consultar({ organizationId, clienteId, de: dia(JANELA_EM_DIAS), ate: dia(1) });
    if (!resposta || resposta.truncado) return null;

    const porConta = new Map<string, { dias: number[]; ultimoDia: string }>();
    for (const linha of resposta.linhas) {
      const valor = typeof linha.investimento === 'number' ? linha.investimento : Number.NaN;
      if (linha.moeda !== moeda || !Number.isFinite(valor) || typeof linha.ad_account_id !== 'string' || typeof linha.dia !== 'string') return null;
      const chave = normalizarContaDeAnuncio(linha.ad_account_id);
      const atual = porConta.get(chave) ?? { dias: [], ultimoDia: '' };
      atual.dias.push(valor);
      if (linha.dia > atual.ultimoDia) atual.ultimoDia = linha.dia;
      porConta.set(chave, atual);
    }

    let base = 0;
    for (const conta of contas) {
      const doWarehouse = porConta.get(normalizarContaDeAnuncio(conta.externalId));
      if (!doWarehouse || doWarehouse.dias.length < DIAS_MINIMOS_DA_BASE_DE_GASTO || doWarehouse.ultimoDia < dia(2)) return null;
      base += Math.max(...doWarehouse.dias);
    }
    return base;
  };
}
