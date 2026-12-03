import { z } from 'zod';
import type { Executor } from '@/modules/ia/application/execucao';
import { clienteNoEscopo, definirFerramenta, type FerramentaRegistrada } from '@/modules/ia/domain/ferramenta';
import { ESPECIALISTA_DO_AGENTE } from '@/modules/ia/domain/tarefasInternas';
import type { LeitorDoBrain } from '@/modules/strategy/application/portas';
import { failure } from '@/shared/result/failure';
import { err, ok } from '@/shared/result/result';

export const ESPECIALISTAS = {
  estrategista: {
    titulo: 'Estrategista',
    papel:
      'Papel: estrategista de marketing. Faça o diagnóstico (situação, obstáculo crítico), proponha a política e de três a cinco hipóteses testáveis com métrica e limiar, e diga o que não fazer. Toda afirmação sobre o cliente cita o item do pacote de onde saiu.',
  },
  redator: {
    titulo: 'Redator de anúncios',
    papel:
      'Papel: redator de anúncios. Escreva títulos e textos no tom de voz e dentro das regras de marca e do segmento do cliente que estão no pacote; marque o que depende de aprovação. Não prometa resultado, preço ou condição que não esteja no pacote.',
  },
  analista: {
    titulo: 'Analista de desempenho',
    papel:
      'Papel: analista de desempenho. Leia os números enviados no pedido junto do contexto do cliente, aponte o que mudou, a causa provável e a próxima checagem. Não trate atribuição de plataforma como prova de incrementalidade.',
  },
  planejador_de_midia: {
    titulo: 'Planejador de mídia',
    papel:
      'Papel: planejador de mídia. Proponha estrutura de campanhas, divisão de verba por canal e objetivo, e critérios de parada e de escala, respeitando os limites e regras do cliente no pacote. Separe marca, prospecção e remarketing.',
  },
} as const;

export type ChaveDoEspecialista = keyof typeof ESPECIALISTAS;

const CHAVES = Object.keys(ESPECIALISTAS) as [ChaveDoEspecialista, ...ChaveDoEspecialista[]];

const entrada = z
  .object({
    clienteId: z.uuid().describe('Id do cliente sobre o qual o especialista vai trabalhar.'),
    especialista: z.enum(CHAVES).describe('Qual especialista consultar.'),
    pedido: z.string().trim().min(10).max(4_000).describe('O que o especialista deve entregar, com os números ou trechos que ele precisa considerar.'),
  })
  .strict();

const CLIENTE_NAO_ENCONTRADO = failure('not_found', 'Cliente não encontrado.');
const SO_A_EQUIPE = failure('forbidden', 'O especialista lê a visão da equipe do Brain, e o papel desta pessoa não a alcança.');

export function ferramentasDeEspecialistas(deps: {
  readonly executor: Pick<Executor, 'executar'>;
  readonly leitorDoBrain: Pick<LeitorDoBrain, 'lerPacote'>;
}): readonly FerramentaRegistrada[] {
  return [
    definirFerramenta({
      nome: 'especialista_consultar',
      titulo: 'Consultar um especialista',
      grupo: 'especialistas',
      descricao:
        'Entrega uma tarefa a um subagente especialista (estrategista, redator, analista ou planejador_de_midia), que lê o Brain inteiro do cliente e devolve a resposta, as lacunas e os próximos passos. Somente leitura: o especialista não altera conta nem grava nada. Use para diagnóstico, plano de mídia, textos de anúncio e análise aprofundada de um cliente por vez.',
      classe: 'leitura',
      entrada,
      async executar(pedido, escopo) {
        if (!clienteNoEscopo(escopo, pedido.clienteId)) return err(CLIENTE_NAO_ENCONTRADO);
        if (escopo.visao !== 'equipe') return err(SO_A_EQUIPE);
        const pacote = await deps.leitorDoBrain.lerPacote(escopo.organizationId, pedido.clienteId);
        if (!pacote.ok) return err(pacote.error.codigo === 'cliente_inexistente' ? CLIENTE_NAO_ENCONTRADO : failure('unavailable', 'O Brain do cliente não respondeu agora.'));

        const especialista = ESPECIALISTAS[pedido.especialista];
        const resposta = await deps.executor.executar({
          organizationId: escopo.organizationId,
          tarefa: ESPECIALISTA_DO_AGENTE,
          dados: { pacoteDeLeitura: pacote.value, pedidoDoAgente: pedido.pedido },
          requestId: escopo.requestId,
          instrucaoFinal: especialista.papel,
        });
        if (!resposta.ok) return err(failure(resposta.error.code, resposta.error.message));
        return ok({ especialista: especialista.titulo, clienteId: pedido.clienteId, ...resposta.value.saida });
      },
    }),
  ];
}
