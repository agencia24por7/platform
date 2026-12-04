import type { z } from 'zod';
import { failure, type Failure } from '@/shared/result/failure';
import { err, type Result } from '@/shared/result/result';

export const CLASSES_DE_FERRAMENTA = ['leitura', 'reversivel_dentro_do_teto', 'irreversivel_ou_gasto_novo'] as const;
export type ClasseDeFerramenta = (typeof CLASSES_DE_FERRAMENTA)[number];

export const CLASSES_LIBERADAS: readonly ClasseDeFerramenta[] = ['leitura'];

export const PADRAO_DO_NOME_DE_FERRAMENTA = /^[a-z][a-z0-9_]{2,63}$/;
const DESCRICAO_MAXIMA = 600;

export const GRUPOS_DE_FERRAMENTA = ['brain', 'clientes', 'midia', 'crm', 'web', 'dados', 'estrategia', 'especialistas'] as const;
export type GrupoDeFerramenta = (typeof GRUPOS_DE_FERRAMENTA)[number];

export type MudancaDaPrevia = { readonly campo: string; readonly antes: string | null; readonly depois: string };

export type ImpactoFinanceiro = {
  readonly moeda: string;
  readonly antesPorDia: number | null;
  readonly depoisPorDia: number | null;
};

export type PreviaDaAcao = {
  readonly clienteId: string;
  readonly titulo: string;
  readonly alvo: string;
  readonly mudancas: readonly MudancaDaPrevia[];
  readonly impactoFinanceiro: ImpactoFinanceiro | null;
  readonly avisos: readonly string[];
  readonly validadaNaPlataforma: boolean;
  readonly podeAumentarGasto: boolean;
  readonly entradaParaAplicar?: Readonly<Record<string, unknown>>;
};

export type PapelDoAtor = 'owner' | 'admin' | 'operator' | 'viewer';

export type AtorDaConversa = { readonly userId: string; readonly conversaId: string; readonly papel?: PapelDoAtor };

export type EscopoDoAgente = {
  readonly credencialId: string;
  readonly organizationId: string;
  readonly clienteIds: readonly string[] | null;
  readonly ferramentas: readonly string[];
  readonly requestId: string;
  readonly sourceIp: string | null;
  readonly visao?: 'cliente' | 'equipe';
  readonly ator?: AtorDaConversa;
};

export type Ferramenta<E = unknown> = {
  readonly nome: string;
  readonly descricao: string;
  readonly classe: ClasseDeFerramenta;
  readonly entrada: z.ZodType<E>;
  readonly titulo?: string;
  readonly grupo?: GrupoDeFerramenta;
  executar(entrada: E, escopo: EscopoDoAgente, previaAprovada?: PreviaDaAcao): Promise<Result<unknown, Failure>>;
  previa?(entrada: E, escopo: EscopoDoAgente): Promise<Result<PreviaDaAcao, Failure>>;
};

export type FerramentaRegistrada = Ferramenta<never>;

export type RegistroDeFerramentas = {
  nomes(): readonly string[];
  permitidas(escopo: Pick<EscopoDoAgente, 'ferramentas'>): readonly FerramentaRegistrada[];
  todas(): readonly FerramentaRegistrada[];
  porNome(nome: string): FerramentaRegistrada | null;
};

export function definirFerramenta<E>(ferramenta: Ferramenta<E>): FerramentaRegistrada {
  return ferramenta as unknown as FerramentaRegistrada;
}

const ENTRADA_INVALIDA = failure('validation', 'Entrada inválida para a ferramenta.');
const ESCRITA_FORA_DO_PORTAO = failure('forbidden', 'Esta ferramenta altera uma conta e só roda pelo portão de ações da conversa.');
const SEM_PREVIA = failure('unavailable', 'Esta ferramenta não sabe descrever a mudança antes de aplicá-la.');

export function alteraConta(ferramenta: Pick<FerramentaRegistrada, 'classe'>): boolean {
  return ferramenta.classe !== 'leitura';
}

export async function executarFerramenta(ferramenta: FerramentaRegistrada, entrada: unknown, escopo: EscopoDoAgente): Promise<Result<unknown, Failure>> {
  if (alteraConta(ferramenta)) return err(ESCRITA_FORA_DO_PORTAO);
  const lida = ferramenta.entrada.safeParse(entrada);
  if (!lida.success) return err(ENTRADA_INVALIDA);
  return ferramenta.executar(lida.data, escopo);
}

export async function preverAcao(ferramenta: FerramentaRegistrada, entrada: unknown, escopo: EscopoDoAgente): Promise<Result<PreviaDaAcao, Failure>> {
  if (!alteraConta(ferramenta) || !ferramenta.previa) return err(SEM_PREVIA);
  const lida = ferramenta.entrada.safeParse(entrada);
  if (!lida.success) return err(ENTRADA_INVALIDA);
  return ferramenta.previa(lida.data, escopo);
}

export async function aplicarAcao(ferramenta: FerramentaRegistrada, entrada: unknown, escopo: EscopoDoAgente, previaAprovada?: PreviaDaAcao): Promise<Result<unknown, Failure>> {
  if (!alteraConta(ferramenta) || !ferramenta.previa) return err(SEM_PREVIA);
  if (!escopo.ator) return err(ESCRITA_FORA_DO_PORTAO);
  const lida = ferramenta.entrada.safeParse(entrada);
  if (!lida.success) return err(ENTRADA_INVALIDA);
  return ferramenta.executar(lida.data, escopo, previaAprovada);
}

export function clienteNoEscopo(escopo: Pick<EscopoDoAgente, 'clienteIds'>, clienteId: string): boolean {
  return escopo.clienteIds === null || escopo.clienteIds.includes(clienteId);
}

function recusaDeForma(ferramenta: FerramentaRegistrada): string | null {
  if (!PADRAO_DO_NOME_DE_FERRAMENTA.test(ferramenta.nome)) return 'nome fora do padrão';
  if (ferramenta.descricao.length === 0 || ferramenta.descricao.length > DESCRICAO_MAXIMA) return 'descrição vazia ou longa demais';
  return null;
}

function recusaExterna(ferramenta: FerramentaRegistrada): string | null {
  const forma = recusaDeForma(ferramenta);
  if (forma) return forma;
  if (!CLASSES_LIBERADAS.includes(ferramenta.classe)) return `classe ${ferramenta.classe} não sai da plataforma (ADR 0063 §4 e ADR 0082)`;
  return null;
}

function recusaInterna(ferramenta: FerramentaRegistrada): string | null {
  const forma = recusaDeForma(ferramenta);
  if (forma) return forma;
  if (!ferramenta.titulo || !ferramenta.grupo) return 'ferramenta do agente interno sem título ou grupo';
  if (alteraConta(ferramenta) && !ferramenta.previa) return 'ferramenta que altera conta sem prévia (ADR 0082)';
  if (!alteraConta(ferramenta) && ferramenta.previa) return 'ferramenta de leitura não tem prévia';
  return null;
}

export function criarRegistro(ferramentas: readonly FerramentaRegistrada[]): RegistroDeFerramentas {
  return montarRegistro(ferramentas, recusaExterna);
}

export function criarRegistroInterno(ferramentas: readonly FerramentaRegistrada[]): RegistroDeFerramentas {
  return montarRegistro(ferramentas, recusaInterna);
}

function montarRegistro(ferramentas: readonly FerramentaRegistrada[], recusa: (ferramenta: FerramentaRegistrada) => string | null): RegistroDeFerramentas {
  const porNome = new Map<string, FerramentaRegistrada>();
  for (const ferramenta of ferramentas) {
    const motivo = recusa(ferramenta);
    if (motivo) throw new Error(`Ferramenta ${ferramenta.nome} recusada pelo registro: ${motivo}.`);
    if (porNome.has(ferramenta.nome)) throw new Error(`Ferramenta ${ferramenta.nome} registrada duas vezes.`);
    porNome.set(ferramenta.nome, ferramenta);
  }
  const ordenadas = [...porNome.values()].sort((a, b) => a.nome.localeCompare(b.nome));

  return {
    nomes: () => ordenadas.map((ferramenta) => ferramenta.nome),
    permitidas: (escopo) => ordenadas.filter((ferramenta) => escopo.ferramentas.includes(ferramenta.nome)),
    todas: () => ordenadas,
    porNome: (nome) => porNome.get(nome) ?? null,
  };
}
