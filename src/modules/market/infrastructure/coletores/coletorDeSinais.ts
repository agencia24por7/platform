import { SEM_COLETA, type ChamadaApify, type ColetorDeSinais, type RegistroDeChamadasApify, type ResultadoDaColeta } from '../../application/coletor.ts';
import type { Sinal } from '../../domain/index.ts';
import { criarCorridasDoApify, type CorridasDoApify } from './apify.ts';
import { criarBuscaDeNoticias, type BuscaDeNoticias } from './googleNoticias.ts';

export type DependenciasDoColetor = {
  readonly obterTokenDoApify: (organizationId: string) => Promise<string | null>;
  readonly noticias?: BuscaDeNoticias;
  readonly apify?: CorridasDoApify;
  readonly registrarChamadas?: RegistroDeChamadasApify;
};

export const PRAZO_DO_REGISTRO_MS = 5_000;

export const CUSTO_ESTIMADO_USD = { busca_google: 0.0001, hashtag_instagram: 0.005 } as const;

type Tentativa = { readonly sinais: readonly Sinal[]; readonly falha?: string; readonly paga: boolean; readonly duracaoMs: number; readonly nome: string; readonly consultas: number };

async function tentar(nome: string, paga: boolean, tarefa: () => Promise<readonly Sinal[]>, consultas = 1): Promise<Tentativa> {
  const inicio = Date.now();
  try {
    return { sinais: await tarefa(), paga, nome, consultas, duracaoMs: Date.now() - inicio };
  } catch (erro) {
    const causa = erro instanceof Error ? erro.message.slice(0, 60) : 'erro';
    return { sinais: [], falha: `${nome}:${causa}`, paga, nome, consultas, duracaoMs: Date.now() - inicio };
  }
}

function paraChamadas(pedido: { organizationId: string; clientId: string; execucaoId: string; lente: ChamadaApify['lente'] }, tentativas: readonly Tentativa[]): readonly ChamadaApify[] {
  return tentativas
    .filter((tentativa) => tentativa.paga)
    .map((tentativa) => {
      const tipo = tentativa.nome === 'apify_social' ? 'hashtag_instagram' : 'busca_google';
      return {
        organizationId: pedido.organizationId,
        clientId: pedido.clientId,
        execucaoId: pedido.execucaoId,
        lente: pedido.lente,
        tipo,
        consultas: tentativa.consultas,
        sinais: tentativa.sinais.length,
        status: tentativa.falha === undefined ? 'ok' : 'falha',
        ...(tentativa.falha === undefined ? {} : { falha: tentativa.falha.slice(0, 80) }),
        duracaoMs: tentativa.duracaoMs,
        custoEstimadoUsd: CUSTO_ESTIMADO_USD[tipo] * tentativa.consultas,
        chamadoEm: new Date().toISOString(),
      };
    });
}

export function criarColetorDeSinais(dependencias: DependenciasDoColetor): ColetorDeSinais {
  const noticias = dependencias.noticias ?? criarBuscaDeNoticias();
  const apify = dependencias.apify ?? criarCorridasDoApify();
  return {
    async coletar(pedido): Promise<ResultadoDaColeta> {
      const { consultas, hoje, sinal } = pedido;
      if (consultas.noticias.length + consultas.busca.length + consultas.hashtags.length === 0) return SEM_COLETA;
      const falhasDoToken: string[] = [];
      const token = consultas.busca.length + consultas.hashtags.length === 0 ? null : await dependencias.obterTokenDoApify(pedido.organizationId).catch(() => {
        falhasDoToken.push('apify_token:indisponivel');
        return null;
      });
      const tarefas: Promise<Tentativa>[] = consultas.noticias.map((consulta) => tentar('google_noticias', false, () => noticias(consulta, hoje, sinal)));
      if (token !== null) {
        tarefas.push(...consultas.busca.map((consulta) => tentar('apify_google', true, () => apify.buscarNoGoogle(consulta, token, hoje, sinal))));
        if (consultas.hashtags.length > 0) tarefas.push(tentar('apify_social', true, () => apify.lerHashtags(consultas.hashtags, token, hoje, sinal), consultas.hashtags.length));
      }
      const tentativas = await Promise.all(tarefas);
      const chamadas = paraChamadas(pedido, tentativas);
      if (chamadas.length > 0 && dependencias.registrarChamadas !== undefined) await Promise.race([dependencias.registrarChamadas(chamadas).catch(() => undefined), new Promise<void>((resolver) => setTimeout(resolver, PRAZO_DO_REGISTRO_MS).unref())]);
      return {
        sinais: tentativas.flatMap((tentativa) => tentativa.sinais),
        falhas: [...falhasDoToken, ...tentativas.flatMap((tentativa) => (tentativa.falha === undefined ? [] : [tentativa.falha]))],
        corridasPagas: tentativas.filter((tentativa) => tentativa.paga).length,
      };
    },
  };
}
