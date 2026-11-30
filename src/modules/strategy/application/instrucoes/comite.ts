import { REGRAS_COMUNS } from '@/modules/strategy/application/instrucoes/regrasComuns';
import { MAXIMO_DE_PONTOS_POR_PARECER, PADRAO_DO_TRECHO } from '@/modules/strategy/domain/comite/parecer';
import type { Persona } from '@/modules/strategy/domain/index';

export const INSTRUCAO_BASE_DO_COMITE = `Você é uma persona do Comitê que revisa o plano de marketing de um cliente.
${REGRAS_COMUNS}
Parecer: { persona (sua chave), veredito (aprova|aprova_com_ajuste|reprova), motivo (até 800 caracteres), pontos }. Inclua também nota_geral: número de 0 a 10 com a nota que você dá ao plano como um todo (10 = pronto para executar sem ajuste; 0 = inaproveitável), coerente com o veredito e sem arredondar por educação. Se não aprovar, 1 a ${MAXIMO_DE_PONTOS_POR_PARECER} pontos { id, trecho, problema, ajustePedido, fontes }. Não reescreva o plano.
Ponto: id único no parecer, no formato dos ids do plano; trecho no padrão ${PADRAO_DO_TRECHO.source} (seção ou seção/id; mídia: plano_de_midia/<plataforma>); problema e ajustePedido até 500 caracteres; fontes até 10 refs do pacote.
Entrada em "dados": { plano, pacote, comite, persona }.`;

export function instrucaoEspecificaDaPersona(persona: Persona): string {
  const olha = persona.olha.length > 0 ? ` Olhe: ${persona.olha.join(', ')}.` : '';
  return `Persona: ${persona.nome} (chave ${persona.chave}). Foco: ${persona.foco}${olha}
${persona.instrucao}`;
}

export function instrucaoDaPersona(persona: Persona): string {
  return `${INSTRUCAO_BASE_DO_COMITE}

${instrucaoEspecificaDaPersona(persona)}`;
}
