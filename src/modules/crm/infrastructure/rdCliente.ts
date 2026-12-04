import { failure, type Failure } from '@/shared/result/failure';
import { err, ok, type Result } from '@/shared/result/result';
import { situacaoDe, type EtapaDoFunil, type ResumoDaNegociacao } from '../domain/crm.ts';
import type { ClienteDoCrm, CredencialDoCrm } from '../application/portas.ts';

const BASE = 'https://crm.rdstation.com/api/v1';
const PRAZO_MS = 20_000;
const SEM_PERMISSAO = failure('forbidden', 'A chave de API do RD Station não tem permissão para esta operação: confira a chave da conexão.');
const LIMITE_DO_RD = failure('rate_limited', 'O RD Station pediu para esperar antes de novas chamadas.');
const RECUSOU = failure('validation', 'O RD Station recusou o pedido. Nada foi aplicado.');
const INDISPONIVEL = failure('unavailable', 'O RD Station não respondeu agora. Tente de novo em instantes.');
const NAO_ENCONTRADO = failure('not_found', 'Negociação não encontrada no RD Station.');

const objeto = (valor: unknown): Record<string, unknown> => (valor !== null && typeof valor === 'object' && !Array.isArray(valor) ? (valor as Record<string, unknown>) : {});
const lista = (valor: unknown): readonly unknown[] => (Array.isArray(valor) ? valor : []);
const texto = (valor: unknown): string | null => (typeof valor === 'string' && valor.length > 0 ? valor : null);

function falhaDoStatus(status: number): Failure {
  if (status === 401 || status === 403) return SEM_PERMISSAO;
  if (status === 404) return NAO_ENCONTRADO;
  if (status === 429) return LIMITE_DO_RD;
  if (status >= 500) return INDISPONIVEL;
  return RECUSOU;
}

export function criarRdCliente(buscar: typeof fetch = globalThis.fetch): ClienteDoCrm {
  async function chamar(credencial: CredencialDoCrm, metodo: 'GET' | 'POST' | 'PUT', caminho: string, consulta: Record<string, string> = {}, corpo?: unknown): Promise<Result<unknown, Failure>> {
    const parametros = new URLSearchParams({ ...consulta, token: credencial.token });
    try {
      const resposta = await buscar(`${BASE}/${caminho}?${parametros.toString()}`, {
        method: metodo,
        headers: { accept: 'application/json', ...(corpo === undefined ? {} : { 'content-type': 'application/json' }) },
        body: corpo === undefined ? undefined : JSON.stringify(corpo),
        redirect: 'manual',
        signal: AbortSignal.timeout(PRAZO_MS),
      });
      if (resposta.status < 200 || resposta.status >= 300) return err(falhaDoStatus(resposta.status));
      const conteudo = await resposta.text();
      return ok(conteudo ? JSON.parse(conteudo) : null);
    } catch {
      return err(INDISPONIVEL);
    }
  }

  function resumir(bruto: unknown): ResumoDaNegociacao {
    const deal = objeto(bruto);
    const etapa = objeto(deal.deal_stage);
    const perda = objeto(deal.deal_lost_reason);
    return {
      id: String(deal._id ?? deal.id ?? ''),
      situacao: situacaoDe(deal.win),
      pausada: deal.hold === true,
      etapaId: texto(etapa._id ?? etapa.id),
      etapa: texto(etapa.name),
      funilId: texto(etapa.deal_pipeline_id ?? objeto(deal.deal_pipeline)._id),
      valor: typeof deal.amount_total === 'number' ? deal.amount_total : null,
      origem: texto(objeto(deal.deal_source).name),
      campanha: texto(objeto(deal.campaign).name),
      motivoDaPerda: texto(perda.name),
      criadaEm: texto(deal.created_at),
    };
  }

  return {
    async funis(credencial) {
      const lido = await chamar(credencial, 'GET', 'deal_pipelines');
      if (!lido.ok) return lido;
      const etapas: EtapaDoFunil[] = [];
      for (const funilBruto of lista(lido.value)) {
        const funil = objeto(funilBruto);
        for (const etapaBruta of lista(funil.deal_stages)) {
          const etapa = objeto(etapaBruta);
          etapas.push({ id: String(etapa._id ?? etapa.id ?? ''), nome: String(etapa.name ?? ''), funilId: String(funil._id ?? funil.id ?? ''), funil: String(funil.name ?? '') });
        }
      }
      return ok(etapas);
    },
    async negociacoes(credencial, filtro) {
      const consulta: Record<string, string> = { limit: filtro.situacao === 'aberta' ? '200' : String(filtro.limite), page: '1' };
      if (filtro.situacao === 'ganha') consulta.win = 'true';
      if (filtro.situacao === 'perdida') consulta.win = 'false';
      if (filtro.etapaId) consulta.deal_stage_id = filtro.etapaId;
      const lido = await chamar(credencial, 'GET', 'deals', consulta);
      if (!lido.ok) return lido;
      return ok(lista(objeto(lido.value).deals).map(resumir).filter((deal) => filtro.situacao !== 'aberta' || deal.situacao === 'aberta').slice(0, filtro.limite));
    },
    async negociacao(credencial, id) {
      const lido = await chamar(credencial, 'GET', `deals/${id}`);
      return lido.ok ? ok(resumir(lido.value)) : lido;
    },
    async usuarioDoToken(credencial) {
      const lido = await chamar(credencial, 'GET', 'users/me');
      if (!lido.ok) return lido;
      const id = texto(objeto(lido.value)._id ?? objeto(lido.value).id);
      return id ? ok(id) : err(RECUSOU);
    },
    async criarTarefa(credencial, usuarioId, tarefa) {
      const feito = await chamar(credencial, 'POST', 'tasks', {}, {
        task: { deal_id: tarefa.negociacaoId, user_ids: [usuarioId], subject: tarefa.assunto, type: tarefa.tipo, date: tarefa.data, hour: tarefa.hora, notes: tarefa.notas },
      });
      return feito.ok ? ok(true as const) : feito;
    },
    async criarAnotacao(credencial, usuarioId, negociacaoId, textoDaNota) {
      const feito = await chamar(credencial, 'POST', 'activities', {}, { activity: { deal_id: negociacaoId, user_id: usuarioId, text: textoDaNota } });
      return feito.ok ? ok(true as const) : feito;
    },
    async mudarEtapa(credencial, negociacaoId, etapaId) {
      const feito = await chamar(credencial, 'PUT', `deals/${negociacaoId}`, {}, { deal_stage_id: etapaId });
      return feito.ok ? ok(true as const) : feito;
    },
    async marcarResultado(credencial, negociacaoId, resultado) {
      const deal = resultado.ganha ? { win: true } : { win: false, ...(resultado.motivoDaPerdaId ? { deal_lost_reason_id: resultado.motivoDaPerdaId } : {}) };
      const feito = await chamar(credencial, 'PUT', `deals/${negociacaoId}`, {}, { deal });
      return feito.ok ? ok(true as const) : feito;
    },
  };
}
