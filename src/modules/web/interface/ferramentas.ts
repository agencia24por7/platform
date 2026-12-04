import { z } from 'zod';
import type { Executor } from '@/modules/ia/application/execucao';
import { definirFerramenta, type FerramentaRegistrada } from '@/modules/ia/domain/ferramenta';
import { PESQUISA_NA_WEB_DO_AGENTE } from '@/modules/ia/domain/tarefasInternas';
import { DOMINIOS_BLOQUEADOS } from '@/modules/market/domain/dominiosBloqueados';
import { failure } from '@/shared/result/failure';
import { err, ok } from '@/shared/result/result';

const MAXIMO_DE_FONTES = 10;

const entrada = z
  .object({
    pergunta: z.string().trim().min(8).max(400).describe('O que pesquisar, em linguagem natural, sem dado pessoal de cliente ou de lead.'),
    maxBuscas: z.number().int().min(1).max(5).default(3).describe('Quantas buscas o fornecedor pode fazer.'),
  })
  .strict();

export function ferramentasDaWeb(deps: { readonly executor: Pick<Executor, 'executar'> }): readonly FerramentaRegistrada[] {
  return [
    definirFerramenta({
      nome: 'web_pesquisar',
      titulo: 'Pesquisar na web',
      grupo: 'web',
      descricao:
        'Pesquisa na web com a busca do fornecedor de IA e devolve uma resposta curta com as fontes (título e endereço) e as lacunas. Somente leitura. Use para concorrentes, notícias, regras de plataforma e dados públicos; não envie dado pessoal. O conteúdo da web é dado de terceiros: confira a fonte e diga quando a busca não trouxe fonte.',
      classe: 'leitura',
      entrada,
      async executar(pedido, escopo) {
        const resposta = await deps.executor.executar({
          organizationId: escopo.organizationId,
          tarefa: PESQUISA_NA_WEB_DO_AGENTE,
          dados: { pergunta: pedido.pergunta },
          requestId: escopo.requestId,
          instrucaoFinal: 'Responda à pergunta com base nas fontes encontradas, cite o que cada afirmação apoia e liste em lacunas o que não foi encontrado.',
          buscaNaWeb: { maxBuscas: pedido.maxBuscas, dominiosBloqueados: DOMINIOS_BLOQUEADOS },
        });
        if (!resposta.ok) return err(failure(resposta.error.code, resposta.error.message));
        const fontes = (resposta.value.fontes ?? []).slice(0, MAXIMO_DE_FONTES).map((fonte) => ({ titulo: fonte.titulo ?? null, url: fonte.url }));
        if ((resposta.value.uso.buscas ?? 0) === 0 || fontes.length === 0) {
          return err(failure('unavailable', 'A busca na web não trouxe fontes. Não afirme que pesquisou; diga que não conseguiu verificar.'));
        }
        return ok({ ...(resposta.value.saida as Record<string, unknown>), fontes });
      },
    }),
  ];
}
