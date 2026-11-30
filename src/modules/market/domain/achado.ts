import { z } from 'zod';
import { mencionaPessoa, normalizarTexto, dataIsoValida } from '../../brain/domain/cultura.ts';
import { validarUrlDeDestino } from '../../clients/domain/destino/urlDeDestino.ts';
import { failure, type Failure } from '../../../shared/result/failure.ts';
import { err, ok, type Result } from '../../../shared/result/result.ts';
import { tipoPertenceAALente, TIPOS_DE_ACHADO, type Lente } from './lentes.ts';

export const LIMITES_DO_ACHADO = {
  tipo: 48,
  entidade: 160,
  titulo: 160,
  resumo: 600,
  trecho: 300,
  fonteUrl: 2048,
  fonteNome: 120,
  achadosPorLente: 50,
} as const;

const CONTROLE = /[\p{Cc}\p{Cf}]/gu;

export const removerControle = (valor: string): string => valor.replace(CONTROLE, ' ');

const DATA_MINIMA_DO_ACHADO = '2000-01-01';

const hojeUtc = (): string => new Date().toISOString().slice(0, 10);

const MENSAGEM_DE_PESSOA = 'O achado descreve organização e fenômeno público: sem pessoa, @perfil, e-mail, telefone ou CPF.';

const texto = (rotulo: string, maximo: number) =>
  z
    .string()
    .superRefine((valor, contexto) => {
      if (mencionaPessoa(valor.replace(CONTROLE, ''))) contexto.addIssue({ code: 'custom', message: MENSAGEM_DE_PESSOA });
    })
    .transform((valor) => normalizarTexto(removerControle(valor)))
    .pipe(z.string().min(1, `Informe ${rotulo}.`).max(maximo, `${rotulo} passa de ${maximo} caracteres.`));

export const esquemaDoAchado = z
  .object({
    tipo: z.string().min(1).max(LIMITES_DO_ACHADO.tipo),
    entidade: texto('a entidade', LIMITES_DO_ACHADO.entidade).optional(),
    titulo: texto('o título', LIMITES_DO_ACHADO.titulo),
    resumo: texto('o resumo', LIMITES_DO_ACHADO.resumo),
    trecho: texto('o trecho', LIMITES_DO_ACHADO.trecho),
    fonte_url: z.string().max(LIMITES_DO_ACHADO.fonteUrl, 'URL longa demais.'),
    fonte_nome: texto('o nome da fonte', LIMITES_DO_ACHADO.fonteNome),
    publicado_em: z.string().refine(dataIsoValida, 'Use uma data válida (AAAA-MM-DD).').optional(),
  })
  .strict();

export type Achado = z.output<typeof esquemaDoAchado>;

export const esquemaDaRespostaDaLente = z
  .object({
    achados: z.array(esquemaDoAchado).max(LIMITES_DO_ACHADO.achadosPorLente, `Até ${LIMITES_DO_ACHADO.achadosPorLente} achados por lente.`),
  })
  .strict();

export type RespostaDaLente = z.output<typeof esquemaDaRespostaDaLente>;

const CAMPOS_COM_TEXTO = ['titulo', 'resumo', 'trecho', 'fonte_nome', 'entidade'] as const;

function decodificar(url: string): string {
  try {
    return decodeURIComponent(url);
  } catch {
    return url;
  }
}

const invalido = (detalhes: Record<string, string>): Result<Achado, Failure> => err(failure('validation', 'Achado inválido.', detalhes));

const CHAVES_OPCIONAIS = ['entidade', 'publicado_em'] as const;
const RETICENCIAS = '…';

export function prepararAchadoBruto(bruto: unknown): unknown {
  if (typeof bruto !== 'object' || bruto === null || Array.isArray(bruto)) return bruto;
  const copia: Record<string, unknown> = { ...(bruto as Record<string, unknown>) };
  for (const chave of CHAVES_OPCIONAIS) if (copia[chave] === null) delete copia[chave];
  const trecho = copia['trecho'];
  if (typeof trecho === 'string' && trecho.length > LIMITES_DO_ACHADO.trecho) copia['trecho'] = `${trecho.slice(0, LIMITES_DO_ACHADO.trecho - RETICENCIAS.length)}${RETICENCIAS}`;
  return copia;
}

function trechoOriginalMencionaPessoa(bruto: unknown): boolean {
  if (typeof bruto !== 'object' || bruto === null) return false;
  const trecho = (bruto as Record<string, unknown>)['trecho'];
  return typeof trecho === 'string' && mencionaPessoa(trecho.replace(CONTROLE, ''));
}

export function validarAchado(bruto: unknown, lente: Lente, opcoes: { readonly hoje?: string } = {}): Result<Achado, Failure> {
  if (trechoOriginalMencionaPessoa(bruto)) return invalido({ trecho: MENSAGEM_DE_PESSOA });
  const analise = esquemaDoAchado.safeParse(prepararAchadoBruto(bruto));
  if (!analise.success) {
    return invalido(Object.fromEntries(analise.error.issues.map((item) => [item.path.join('.') || '(raiz)', item.message])));
  }
  const achado = analise.data;
  const hoje = opcoes.hoje ?? hojeUtc();
  if (achado.publicado_em !== undefined && (achado.publicado_em > hoje || achado.publicado_em < DATA_MINIMA_DO_ACHADO)) {
    return invalido({ publicado_em: `Use uma data entre ${DATA_MINIMA_DO_ACHADO} e hoje (${hoje}).` });
  }
  if (!tipoPertenceAALente(lente, achado.tipo)) {
    return invalido({ tipo: `Tipo fora do conjunto da lente ${lente}: ${TIPOS_DE_ACHADO[lente].join(', ')}.` });
  }
  const comPessoa = CAMPOS_COM_TEXTO.filter((campo) => {
    const valor = achado[campo];
    return valor !== undefined && mencionaPessoa(valor);
  });
  if (comPessoa.length > 0) {
    return invalido(Object.fromEntries(comPessoa.map((campo) => [campo, MENSAGEM_DE_PESSOA])));
  }
  const url = validarUrlDeDestino(achado.fonte_url);
  if (!url.ok) return invalido({ fonte_url: url.error.message });
  if (mencionaPessoa(decodificar(url.value))) return invalido({ fonte_url: 'A URL não pode apontar para perfil ou pessoa.' });
  return ok({ ...achado, fonte_url: url.value });
}
