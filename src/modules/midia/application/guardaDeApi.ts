import { failure, type Failure } from '@/shared/result/failure';
import { err, type Result } from '@/shared/result/result';
import type { PlataformaDeMidia } from '../domain/midia.ts';

export type LimitesDaPlataforma = {
  readonly porMinutoPorConta: number;
  readonly simultaneasPorConta: number;
  readonly porTurno: number;
  readonly porDiaDaPlataforma: number;
  readonly porMinutoPorOrganizacao: number;
  readonly porDiaPorOrganizacao: number;
};

export const LIMITES_PADRAO: Readonly<Record<PlataformaDeMidia, LimitesDaPlataforma>> = {
  google: { porMinutoPorConta: 20, simultaneasPorConta: 3, porTurno: 8, porDiaDaPlataforma: 3_000, porMinutoPorOrganizacao: 40, porDiaPorOrganizacao: 600 },
  meta: { porMinutoPorConta: 25, simultaneasPorConta: 3, porTurno: 8, porDiaDaPlataforma: 6_000, porMinutoPorOrganizacao: 50, porDiaPorOrganizacao: 1_200 },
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
  readonly organizacao: string;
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
  const diaPorOrganizacao = new Map<string, { n: number; ate: number }>();
  const minutoPorOrganizacao = new Map<string, number[]>();
  const cache = new Map<string, { valor: unknown; expira: number }>();

  const chaveDaConta = (plataforma: PlataformaDeMidia, contaExterna: string) => `${plataforma}:${soDigitos(contaExterna)}`;
  const chaveDaContaNaOrganizacao = (origem: OrigemDaChamada) => `${origem.organizacao}|${chaveDaConta(origem.plataforma, origem.contaExterna)}`;
  const chaveDoTurno = (origem: OrigemDaChamada) => `${origem.organizacao}|${origem.turno}`;
  const chaveDaOrganizacao = (origem: OrigemDaChamada) => `${origem.organizacao}|${origem.plataforma}`;

  function limpar(instante: number): void {
    for (const [turno, contador] of porTurno) if (contador.expira <= instante) porTurno.delete(turno);
    for (const [chave, expira] of cache) if (expira.expira <= instante) cache.delete(chave);
    for (const [chave, expira] of pausaDaConta) if (expira <= instante) pausaDaConta.delete(chave);
    for (const [chave, momentos] of chamadasPorMinuto) if (momentos.every((momento) => instante - momento >= JANELA_DO_MINUTO_MS)) chamadasPorMinuto.delete(chave);
    for (const [chave, momentos] of minutoPorOrganizacao) if (momentos.every((momento) => instante - momento >= JANELA_DO_MINUTO_MS)) minutoPorOrganizacao.delete(chave);
    for (const [chave, contador] of diaPorOrganizacao) if (contador.ate <= instante) diaPorOrganizacao.delete(chave);
    for (const [chave, quantidade] of simultaneas) if (quantidade <= 0) simultaneas.delete(chave);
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
    const chaveNaOrganizacao = chaveDaContaNaOrganizacao(origem);

    const pausas = [pausaDaPlataforma.get(origem.plataforma) ?? 0, pausaDaConta.get(chave) ?? 0];
    const ate = Math.max(...pausas);
    if (ate > instante) return espera((ate - instante) / 1000, 'A plataforma pediu para reduzir o ritmo de chamadas.');

    const contadorDoTurno = porTurno.get(chaveDoTurno(origem));
    if (contadorDoTurno && contadorDoTurno.n >= limite.porTurno) {
      return failure('rate_limited', `Limite de ${limite.porTurno} leituras ao vivo por pergunta atingido. Responda com o que já foi lido ou use dados_consultar; não faça novas leituras ao vivo neste turno.`);
    }

    const doDiaDaOrganizacao = diaPorOrganizacao.get(chaveDaOrganizacao(origem));
    if (doDiaDaOrganizacao && doDiaDaOrganizacao.ate > instante && doDiaDaOrganizacao.n >= limite.porDiaPorOrganizacao) {
      return failure('rate_limited', 'A cota diária de leituras ao vivo desta organização foi usada. Use dados_consultar (warehouse) até amanhã.');
    }
    const recentesDaOrganizacao = (minutoPorOrganizacao.get(chaveDaOrganizacao(origem)) ?? []).filter((momento) => instante - momento < JANELA_DO_MINUTO_MS);
    minutoPorOrganizacao.set(chaveDaOrganizacao(origem), recentesDaOrganizacao);
    if (recentesDaOrganizacao.length >= limite.porMinutoPorOrganizacao) {
      return espera((JANELA_DO_MINUTO_MS - (instante - (recentesDaOrganizacao[0] ?? instante))) / 1000, 'Muitas leituras recentes desta organização.');
    }

    const diaAtual = dia.get(origem.plataforma);
    if (diaAtual && diaAtual.ate > instante && diaAtual.n >= limite.porDiaDaPlataforma) {
      return failure('rate_limited', 'A cota diária de leituras ao vivo desta plataforma foi usada. Use dados_consultar (warehouse) até amanhã.');
    }

    const recentes = (chamadasPorMinuto.get(chaveNaOrganizacao) ?? []).filter((momento) => instante - momento < JANELA_DO_MINUTO_MS);
    chamadasPorMinuto.set(chaveNaOrganizacao, recentes);
    if (recentes.length >= limite.porMinutoPorConta) {
      const maisAntiga = recentes[0] ?? instante;
      return espera((JANELA_DO_MINUTO_MS - (instante - maisAntiga)) / 1000, 'Muitas leituras recentes nesta conta.');
    }
    if ((simultaneas.get(chaveNaOrganizacao) ?? 0) >= limite.simultaneasPorConta) {
      return failure('rate_limited', 'Já há leituras em andamento nesta conta. Espere elas terminarem antes de pedir outra.');
    }
    return null;
  }

  function contar(origem: OrigemDaChamada): void {
    const instante = agora();
    const chave = chaveDaContaNaOrganizacao(origem);
    chamadasPorMinuto.set(chave, [...(chamadasPorMinuto.get(chave) ?? []), instante]);
    const contador = porTurno.get(chaveDoTurno(origem));
    porTurno.set(chaveDoTurno(origem), { n: (contador?.n ?? 0) + 1, expira: instante + VALIDADE_DO_CONTADOR_DE_TURNO_MS });
    minutoPorOrganizacao.set(chaveDaOrganizacao(origem), [...(minutoPorOrganizacao.get(chaveDaOrganizacao(origem)) ?? []), instante]);
    const doDia = diaPorOrganizacao.get(chaveDaOrganizacao(origem));
    if (!doDia || doDia.ate <= instante) diaPorOrganizacao.set(chaveDaOrganizacao(origem), { n: 1, ate: instante + MS_POR_DIA });
    else doDia.n += 1;
    const diaAtual = dia.get(origem.plataforma);
    if (!diaAtual || diaAtual.ate <= instante) dia.set(origem.plataforma, { n: 1, ate: instante + MS_POR_DIA });
    else diaAtual.n += 1;
  }

  return {
    async executar<T>(origem: OrigemDaChamada, chaveDoCache: string | null, chamada: () => Promise<Result<T, Failure>>): Promise<Result<T, Failure> & { readonly doCache?: boolean }> {
      limpar(agora());
      const chaveCompleta = chaveDoCache === null ? null : `${origem.organizacao}|${chaveDaConta(origem.plataforma, origem.contaExterna)}|${chaveDoCache}`;
      const guardado = chaveCompleta === null ? undefined : cache.get(chaveCompleta);
      if (guardado && guardado.expira > agora()) return { ...(guardado.valor as Result<T, Failure>), doCache: true } as Result<T, Failure> & { doCache: boolean };

      const recusada = verificar(origem);
      if (recusada) return err(recusada);

      const chave = chaveDaContaNaOrganizacao(origem);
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
