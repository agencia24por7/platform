import { AvancarPesquisasDaRotaSchema } from '@/modules/market/application/pesquisadorService';
import { workerRoute } from '@/shared/http/workerRoute';
import { modules } from '@/composition';

export const dynamic = 'force-dynamic';

export const POST = workerRoute(AvancarPesquisasDaRotaSchema, (input, worker) => modules().mercado.avancarPesquisa(input, worker));
