import type { AchadoDeMercado } from '../domain/mercado.ts';

export type LinhaDeAchado = {
  id: string;
  lente: AchadoDeMercado['lente'];
  nivel: AchadoDeMercado['nivel'];
  tipo: string;
  entidade: string | null;
  titulo: string;
  resumo: string;
  fonte_url: string;
  fonte_nome: string;
  fonte_dominio: string;
  classe_da_fonte: AchadoDeMercado['classeDaFonte'];
  publicado_em: string | null;
  observado_em: string;
  valido_ate: string;
  nota_evidencia: AchadoDeMercado['nota'];
  criado_em: Date;
};

export const paraAchadoDeMercado = (linha: LinhaDeAchado): AchadoDeMercado => ({
  id: linha.id,
  lente: linha.lente,
  nivel: linha.nivel,
  tipo: linha.tipo,
  entidade: linha.entidade,
  titulo: linha.titulo,
  resumo: linha.resumo,
  fonteUrl: linha.fonte_url,
  fonteNome: linha.fonte_nome,
  fonteDominio: linha.fonte_dominio,
  classeDaFonte: linha.classe_da_fonte,
  publicadoEm: linha.publicado_em,
  observadoEm: linha.observado_em,
  validoAte: linha.valido_ate,
  nota: linha.nota_evidencia,
  criadoEm: linha.criado_em,
});
