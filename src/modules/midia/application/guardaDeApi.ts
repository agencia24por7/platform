import { failure, type Failure } from '@/shared/result/failure';
import { err, type Result } from '@/shared/result/result';
import type { PlataformaDeMidia } from '../domain/midia.ts';

export type LimitesDaPlataforma = {
  readonly porMinutoPorConta: number;
  readonly simultaneasPorConta: number;
  readonly porTurno: number;
  readonly porDiaDaPlataforma: number;
};

export const LIMITES_PADRAO: Readonly<Record<PlataformaDeMidia, LimitesDaPlataforma>> = {
  google: { porMinutoPorConta: 20, simultaneasPorConta: 3, porTurno: 8, porDiaDaPlataforma: 3_000 },
  meta: { porMinutoPorConta: 25, simultaneasPorConta: 3, porTurno: 8, porDiaDaPlataforma: 6_000 },
};

export const PAUSA_APOS_LIMITE_S = 60;
export const PRESSAO_DE_USO_QUE_PAUSA = 80;
export const PAUSA_POR_PRESSAO_S = 90;
const PAUSA_MAXIMA_S = 3_600;
const JANELA_DO_MINUTO_MS = 60_000;
const VALIDADE_DO_CONTADOR_DE_TURNO_MS = 600_000;
const CACHE_TTL_PADRAO_MS = 120_000;
const CACHE_MAXIMO = 300;
const MS_POR_DIA = 86_400_000;

export type OrigemDaChamada = {
  readonly plataforma: PlataformaDeMidia;
  readonly contaExterna: string;
  readonly turno: string;
};

type Relogio = () => number;

const soDigitos = (valor: string): string => valor.replace(/\D/g, '');

function espera(segundos: number, motivo: string): Failure {
  return failure('rate_limited', `${motivo} Aguarde cerca de ${Math.max(1, Math.ceil(segundos))} segundos antes de nova leitura ao vivo; para histórico e tendência use dados_consultar, que não gasta cota da plataforma. Não repita a mesma chamada.`);
}

export function criarGuardaDeApi(opcoes: { readonly limites?: Readonly<Record<PlataformaDeMidia, LimitesDaPlataforma>>; readonly relogio?: Relogio; readonly cacheTtlMs?: number } = {}) {
  const limites = opcoes.limites ?? LIMITES_PADRAO;
  const agora = opcoes.relogio ?? (() => Date.now());
  const cacheTtl = opcoes.cacheTtlMs ?? CACHE_TTL_PADRAO_MS;

  const pausaDaPlataforma = new Map<PlataformaDeMidia, number>();
  const pausaDaConta = new Map<string, number>();
  const chamadasPorMinuto = new Map<string, number[]>();
  const simultaneas = new Map<string, number>();
  const porTurno = new Map<string, { n: number; expira: number }>();
  const dia = new Map<PlataformaDeMidia, { n: number; ate: number }>();
  const cache = new Map<string, { valor: unknown; expira: number }>();

  const chaveDaConta = (plataforma: PlataformaDeMidia, contaExterna: string) => `${plataforma}:${soDigitos(contaExterna)}`;

  function limpar(instante: number): void {
    for (const [turno, contador] of porTurno) if (contador.expira <= instante) porTurno.delete(turno);
    for (const [chave, expira] of cache) if (expira.expira <= instante) cache.delete(chave);
    while (cache.size > CACHE_MAXIMO) cache.delete(cache.keys().next().value as string);
  }

  function pausar(plataforma: PlataformaDeMidia, contaExterna: string | null, segundos: number): void {
    const ate = agora() + Math.min(Math.max(segundos, 1), PAUSA_MAXIMA_S) * 1000;
    if (contaExterna === null) pausaDaPlataforma.set(plataforma, Math.max(pausaDaPlataforma.get(plataforma) ?? 0, ate));
    else {
      const chave = chaveDaConta(plataforma, contaExterna);
      pausaDaConta.set(chave, Math.max(pausaDaConta.get(chave) ?? 0, ate));
    }
  }

  function verificar(origem: OrigemDaChamada): Failure | null {
    const instante = agora();
    const limite = limites[origem.plataforma];
    const chave = chaveDaConta(origem.plataforma, origem.contaExterna);

    const pausas = [pausaDaPlataforma.get(origem.plataforma) ?? 0, pausaDaConta.get(chave) ?? 0];
    const ate = Math.max(...pausas);
    if (ate > instante) return espera((ate - instante) / 1000, 'A plataforma pediu para reduzir o ritmo de chamadas.');

    const contadorDoTurno = porTurno.get(origem.turno);
    if (contadorDoTurno && contadorDoTurno.n >= limite.porTurno) {
      return failure('rate_limited', `Limite de ${limite.porTurno} leituras ao vivo por pergunta atingido. Responda com o que já foi lido ou use dados_consultar; não faça novas leituras ao vivo neste turno.`);
    }

    const diaAtual = dia.get(origem.plataforma);
    if (diaAtual && diaAtual.ate > instante && diaAtual.n >= limite.porDiaDaPlataforma) {
      return failure('rate_limited', 'A cota diária de leituras ao vivo desta plataforma foi usada. Use dados_consultar (warehouse) até amanhã.');
    }

    const recentes = (chamadasPorMinuto.get(chave) ?? []).filter((momento) => instante - momento < JANELA_DO_MINUTO_MS);
    chamadasPorMinuto.set(chave, recentes);
    if (recentes.length >= limite.porMinutoPorConta) {
      const maisAntiga = recentes[0] ?? instante;
      return espera((JANELA_DO_MINUTO_MS - (instante - maisAntiga)) / 1000, 'Muitas leituras recentes nesta conta.');
    }
    if ((simultaneas.get(chave) ?? 0) >= limite.simultaneasPorConta) {
      return failure('rate_limited', 'Já há leituras em andamento nesta conta. Espere elas terminarem antes de pedir outra.');
    }
    return null;
  }

  function contar(origem: OrigemDaChamada): void {
    const instante = agora();
    const chave = chaveDaConta(origem.plataforma, origem.contaExterna);
    chamadasPorMinuto.set(chave, [...(chamadasPorMinuto.get(chave) ?? []), instante]);
    const contador = porTurno.get(origem.turno);
    porTurno.set(origem.turno, { n: (contador?.n ?? 0) + 1, expira: instante + VALIDADE_DO_CONTADOR_DE_TURNO_MS });
    const diaAtual = dia.get(origem.plataforma);
    if (!diaAtual || diaAtual.ate <= instante) dia.set(origem.plataforma, { n: 1, ate: instante + MS_POR_DIA });
    else diaAtual.n += 1;
  }

  return {
    async executar<T>(origem: OrigemDaChamada, chaveDoCache: string | null, chamada: () => Promise<Result<T, Failure>>): Promise<Result<T, Failure> & { readonly doCache?: boolean }> {
      limpar(agora());
      const chaveCompleta = chaveDoCache === null ? null : `${chaveDaConta(origem.plataforma, origem.contaExterna)}|${chaveDoCache}`;
      const guardado = chaveCompleta === null ? undefined : cache.get(chaveCompleta);
      if (guardado && guardado.expira > agora()) return { ...(guardado.valor as Result<T, Failure>), doCache: true } as Result<T, Failure> & { doCache: boolean };

      const recusada = verificar(origem);
      if (recusada) return err(recusada);

      const chave = chaveDaConta(origem.plataforma, origem.contaExterna);
      contar(origem);
      simultaneas.set(chave, (simultaneas.get(chave) ?? 0) + 1);
      try {
        const resultado = await chamada();
        if (!resultado.ok && resultado.error.code === 'rate_limited') pausar(origem.plataforma, origem.contaExterna, PAUSA_APOS_LIMITE_S);
        if (resultado.ok && chaveCompleta !== null) cache.set(chaveCompleta, { valor: resultado, expira: agora() + cacheTtl });
        return resultado;
      } finally {
        simultaneas.set(chave, Math.max((simultaneas.get(chave) ?? 1) - 1, 0));
      }
    },

    registrarUso(plataforma: PlataformaDeMidia, uso: { readonly percentualDoApp: number; readonly porConta: Readonly<Record<string, { readonly percentual: number; readonly aguardarSegundos: number }>> }): void {
      if (uso.percentualDoApp >= PRESSAO_DE_USO_QUE_PAUSA) pausar(plataforma, null, PAUSA_POR_PRESSAO_S);
      for (const [conta, medida] of Object.entries(uso.porConta)) {
        if (conta === '*' || conta === '') continue;
        if (medida.aguardarSegundos > 0) pausar(plataforma, conta, medida.aguardarSegundos);
        else if (medida.percentual >= PRESSAO_DE_USO_QUE_PAUSA) pausar(plataforma, conta, PAUSA_POR_PRESSAO_S);
      }
    },

    registrarLimite(plataforma: PlataformaDeMidia, contaExterna: string | null, segundos: number = PAUSA_APOS_LIMITE_S): void {
      pausar(plataforma, contaExterna, segundos);
    },
  };
}

export type GuardaDeApi = ReturnType<typeof criarGuardaDeApi>;
