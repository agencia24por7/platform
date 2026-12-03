import type { ClasseDeCapacidade, Orcamento, Raciocinio } from './tarefa.ts';

export type PapelDaMensagem = 'usuario' | 'assistente';

export type MensagemDaConversa = { readonly papel: PapelDaMensagem; readonly texto: string };

export type TarefaDeConversa = {
  readonly chave: string;
  readonly titulo: string;
  readonly classe: ClasseDeCapacidade;
  readonly orcamento: Orcamento;
  readonly raciocinio: Raciocinio;
};

export const AGENTE_CONVERSACIONAL: TarefaDeConversa = {
  chave: 'agente_conversacional',
  titulo: 'Agente de mídia: conversa com ferramentas',
  classe: 'raciocinio_forte',
  orcamento: { passos: 12, tempoMs: 240_000 },
  raciocinio: 'low',
};
