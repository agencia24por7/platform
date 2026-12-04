import { z } from 'zod';
import { definirFerramenta, type FerramentaRegistrada } from '@/modules/ia/domain/ferramenta';
import { ok } from '@/shared/result/result';
import type { createCrmService } from '../application/crmService.ts';
import { TIPOS_DE_TAREFA } from '../domain/crm.ts';

type CrmService = ReturnType<typeof createCrmService>;

const clienteId = z.uuid().describe('Id do cliente, como devolvido por clientes_listar.');
const idDoRd = z.string().regex(/^[a-f0-9]{24}$/i, 'identificador do RD Station inválido');
const negociacaoId = idDoRd.describe('Id da negociação, como devolvido por crm_listar_negociacoes.');

const entradaDeEtapas = z.object({ clienteId }).strict();
const entradaDeNegociacoes = z
  .object({
    clienteId,
    situacao: z.enum(['aberta', 'ganha', 'perdida']).optional().describe('Filtra pela situação; sem filtro traz todas.'),
    etapaId: idDoRd.optional().describe('Filtra por etapa, como devolvida por crm_listar_etapas.'),
    limite: z.number().int().min(1).max(50).default(20),
  })
  .strict();
const entradaDeTarefa = z
  .object({
    clienteId,
    negociacaoId,
    assunto: z.string().min(1).max(120),
    tipo: z.enum(TIPOS_DE_TAREFA).default('task'),
    data: z.string().regex(/^\d{4}-\d{2}-\d{2}$/, 'use AAAA-MM-DD'),
    hora: z.string().regex(/^\d{2}:\d{2}$/, 'use HH:MM'),
    notas: z.string().min(1).max(1000).optional(),
  })
  .strict();
const entradaDeAnotacao = z.object({ clienteId, negociacaoId, texto: z.string().min(1).max(1000) }).strict();
const entradaDeEtapa = z.object({ clienteId, negociacaoId, etapaId: idDoRd.describe('Etapa de destino, do mesmo funil da negociação.') }).strict();
const entradaDeResultado = z
  .object({
    clienteId,
    negociacaoId,
    resultado: z.enum(['ganha', 'perdida']),
    motivoDaPerdaId: idDoRd.optional().describe('Só para perdida: id do motivo de perda no RD Station.'),
  })
  .strict();

export function ferramentasDoCrm(crm: CrmService): readonly FerramentaRegistrada[] {
  return [
    definirFerramenta({
      nome: 'crm_listar_etapas',
      titulo: 'Listar funis e etapas do RD Station',
      grupo: 'crm',
      descricao: 'Lista os funis e as etapas do RD Station do cliente, com ids. Somente leitura. Use antes de mudar a etapa de uma negociação.',
      classe: 'leitura',
      entrada: entradaDeEtapas,
      async executar(entrada, escopo) {
        const lidas = await crm.listarEtapas(escopo, entrada);
        return lidas.ok ? ok({ etapas: lidas.value }) : lidas;
      },
    }),
    definirFerramenta({
      nome: 'crm_listar_negociacoes',
      titulo: 'Listar negociações do RD Station',
      grupo: 'crm',
      descricao: 'Lista negociações do RD Station do cliente (id, situação, etapa, valor, origem, campanha, motivo de perda), sem nome nem contato de lead. Somente leitura, ao vivo. Para histórico e tendência prefira dados_consultar.',
      classe: 'leitura',
      entrada: entradaDeNegociacoes,
      executar: (entrada, escopo) => crm.listarNegociacoes(escopo, entrada),
    }),
    definirFerramenta({
      nome: 'crm_criar_tarefa',
      titulo: 'Criar tarefa no RD Station',
      grupo: 'crm',
      descricao: 'Cria uma tarefa numa negociação do RD Station (assunto, tipo, data AAAA-MM-DD, hora HH:MM, notas). A tarefa fica em nome do dono da chave de API. Passa pela prévia e pela aprovação antes de aplicar de verdade.',
      classe: 'reversivel_dentro_do_teto',
      entrada: entradaDeTarefa,
      previa: (entrada, escopo) => crm.preverTarefa(escopo, entrada),
      executar: (entrada, escopo) => crm.aplicarTarefa(escopo, entrada),
    }),
    definirFerramenta({
      nome: 'crm_anotar',
      titulo: 'Registrar anotação no RD Station',
      grupo: 'crm',
      descricao: 'Registra uma anotação de texto numa negociação do RD Station. Anotação não pode ser editada nem apagada depois. Não inclua dado pessoal de lead. Passa pela prévia e pela aprovação antes de aplicar de verdade.',
      classe: 'irreversivel_ou_gasto_novo',
      entrada: entradaDeAnotacao,
      previa: (entrada, escopo) => crm.preverAnotacao(escopo, entrada),
      executar: (entrada, escopo) => crm.aplicarAnotacao(escopo, entrada),
    }),
    definirFerramenta({
      nome: 'crm_mudar_etapa',
      titulo: 'Mudar etapa no RD Station',
      grupo: 'crm',
      descricao: 'Move uma negociação aberta para outra etapa do mesmo funil. Altera o funil e as métricas. Passa pela prévia e pela aprovação antes de aplicar; confere o resultado depois de aplicar.',
      classe: 'reversivel_dentro_do_teto',
      entrada: entradaDeEtapa,
      previa: (entrada, escopo) => crm.preverMudarEtapa(escopo, entrada),
      executar: (entrada, escopo, previa) => crm.aplicarMudarEtapa(escopo, entrada, previa),
    }),
    definirFerramenta({
      nome: 'crm_marcar_resultado',
      titulo: 'Marcar venda ganha ou perdida no RD Station',
      grupo: 'crm',
      descricao: 'Marca uma negociação aberta como ganha ou perdida (perdida aceita o id do motivo). Muda funil, CAC e relatórios. Passa pela prévia e pela aprovação antes de aplicar; confere o resultado depois de aplicar.',
      classe: 'irreversivel_ou_gasto_novo',
      entrada: entradaDeResultado,
      previa: (entrada, escopo) => crm.preverResultado(escopo, entrada),
      executar: (entrada, escopo) => crm.aplicarResultado(escopo, entrada),
    }),
  ];
}
