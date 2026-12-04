import { lista, numero, objeto } from './respostaDaPlataforma.ts';

export type UsoDaMeta = {
  readonly percentualDoApp: number;
  readonly porConta: Readonly<Record<string, { readonly percentual: number; readonly aguardarSegundos: number }>>;
};

const soDigitos = (valor: string): string => valor.replace(/\D/g, '');

function lerJson(bruto: string | undefined): Record<string, unknown> {
  if (!bruto) return {};
  try {
    return objeto(JSON.parse(bruto));
  } catch {
    return {};
  }
}

function maior(medidas: Record<string, unknown>): number {
  return Math.max(0, numero(medidas.call_count), numero(medidas.total_cputime), numero(medidas.total_time), numero(medidas.acc_id_util_pct));
}

export function lerUsoDaMeta(cabecalhos: Readonly<Record<string, string>>): UsoDaMeta | null {
  if (!cabecalhos['x-app-usage'] && !cabecalhos['x-business-use-case-usage'] && !cabecalhos['x-ad-account-usage'] && !cabecalhos['retry-after']) return null;
  const porConta: Record<string, { percentual: number; aguardarSegundos: number }> = {};
  for (const [conta, entradas] of Object.entries(lerJson(cabecalhos['x-business-use-case-usage']))) {
    let percentual = 0;
    let aguardarMinutos = 0;
    for (const entrada of lista(entradas)) {
      const medidas = objeto(entrada);
      percentual = Math.max(percentual, maior(medidas));
      aguardarMinutos = Math.max(aguardarMinutos, numero(medidas.estimated_time_to_regain_access));
    }
    porConta[soDigitos(conta)] = { percentual, aguardarSegundos: aguardarMinutos * 60 };
  }
  const daConta = lerJson(cabecalhos['x-ad-account-usage']);
  if (Object.keys(daConta).length > 0 && typeof daConta.acc_id_util_pct !== 'undefined') {
    porConta['*'] = { percentual: numero(daConta.acc_id_util_pct), aguardarSegundos: 0 };
  }
  const espera = numero(cabecalhos['retry-after']);
  if (espera > 0) porConta['*'] = { percentual: porConta['*']?.percentual ?? 0, aguardarSegundos: espera };
  return { percentualDoApp: maior(lerJson(cabecalhos['x-app-usage'])), porConta };
}
