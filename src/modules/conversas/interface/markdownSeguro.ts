export type Trecho =
  | { readonly tipo: 'texto'; readonly texto: string }
  | { readonly tipo: 'negrito'; readonly texto: string }
  | { readonly tipo: 'italico'; readonly texto: string }
  | { readonly tipo: 'codigo'; readonly texto: string }
  | { readonly tipo: 'link'; readonly texto: string; readonly href: string };

export type Bloco =
  | { readonly tipo: 'paragrafo'; readonly trechos: readonly Trecho[] }
  | { readonly tipo: 'titulo'; readonly nivel: 3 | 4 | 5; readonly trechos: readonly Trecho[] }
  | { readonly tipo: 'lista'; readonly ordenada: boolean; readonly itens: readonly (readonly Trecho[])[] }
  | { readonly tipo: 'citacao'; readonly trechos: readonly Trecho[] }
  | { readonly tipo: 'codigo'; readonly texto: string }
  | { readonly tipo: 'tabela'; readonly cabecalho: readonly (readonly Trecho[])[]; readonly linhas: readonly (readonly (readonly Trecho[])[])[] }
  | { readonly tipo: 'divisor' };

const CONTROLE = /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f​-‏‪-‮⁠-⁩﻿]/g;
const INLINE = /(`[^`\n]+`)|(\*\*[^*\n]+\*\*)|(\[[^\]\n]+\]\([^)\s]+\))|(\*[^*\s][^*\n]*\*)|(_[^_\s][^_\n]*_)/g;
const LINK = /^\[([^\]]+)\]\(([^)\s]+)\)$/;
const PROTOCOLOS_SEGUROS = new Set(['https:', 'http:', 'mailto:']);

function textoComDestino(texto: string, href: string): string {
  const destino = href.startsWith('mailto:') ? href.slice(7) : new URL(href).hostname;
  return texto.includes(destino) ? texto : `${texto} (${destino})`;
}

export function hrefSeguro(href: string): string | null {
  try {
    const url = new URL(href);
    return PROTOCOLOS_SEGUROS.has(url.protocol) ? url.toString() : null;
  } catch {
    return null;
  }
}

export function trechosDe(texto: string): readonly Trecho[] {
  const trechos: Trecho[] = [];
  let fim = 0;
  for (const achado of texto.matchAll(INLINE)) {
    const inicio = achado.index ?? 0;
    if (inicio > fim) trechos.push({ tipo: 'texto', texto: texto.slice(fim, inicio) });
    const bruto = achado[0];
    if (achado[1]) trechos.push({ tipo: 'codigo', texto: bruto.slice(1, -1) });
    else if (achado[2]) trechos.push({ tipo: 'negrito', texto: bruto.slice(2, -2) });
    else if (achado[3]) {
      const partes = LINK.exec(bruto);
      const href = partes ? hrefSeguro(partes[2]!) : null;
      trechos.push(partes && href ? { tipo: 'link', texto: textoComDestino(partes[1]!, href), href } : { tipo: 'texto', texto: bruto });
    } else trechos.push({ tipo: 'italico', texto: bruto.slice(1, -1) });
    fim = inicio + bruto.length;
  }
  if (fim < texto.length) trechos.push({ tipo: 'texto', texto: texto.slice(fim) });
  return trechos;
}

const CERCA = /^```/;
const TITULO = /^(#{1,6})\s+(.+)$/;
const ITEM_NAO_ORDENADO = /^\s*[-*+]\s+(.+)$/;
const ITEM_ORDENADO = /^\s*\d+[.)]\s+(.+)$/;
const CITACAO = /^>\s?(.*)$/;
const DIVISOR = /^\s*([-*_])(\s*\1){2,}\s*$/;
const LINHA_DE_TABELA = /^\s*\|.*\|\s*$/;
const SEPARADOR_DE_TABELA = /^\s*\|?\s*:?-{2,}:?\s*(\|\s*:?-{2,}:?\s*)*\|?\s*$/;

function celulas(linha: string): readonly (readonly Trecho[])[] {
  return linha
    .trim()
    .replace(/^\|/, '')
    .replace(/\|$/, '')
    .split(/(?<!\\)\|/)
    .map((celula) => trechosDe(celula.trim().replace(/\\\|/g, '|')));
}

function iniciaOutroBloco(linha: string): boolean {
  return (
    linha.trim() === '' ||
    CERCA.test(linha) ||
    TITULO.test(linha) ||
    ITEM_NAO_ORDENADO.test(linha) ||
    ITEM_ORDENADO.test(linha) ||
    CITACAO.test(linha) ||
    DIVISOR.test(linha) ||
    LINHA_DE_TABELA.test(linha)
  );
}

export function blocosDoMarkdown(markdown: string): readonly Bloco[] {
  const linhas = markdown.replace(/\r\n?/g, '\n').replace(CONTROLE, '').split('\n');
  const blocos: Bloco[] = [];
  let i = 0;
  while (i < linhas.length) {
    const linha = linhas[i]!;
    if (linha.trim() === '') {
      i += 1;
      continue;
    }
    if (CERCA.test(linha)) {
      const corpo: string[] = [];
      i += 1;
      while (i < linhas.length && !CERCA.test(linhas[i]!)) {
        corpo.push(linhas[i]!);
        i += 1;
      }
      i += 1;
      blocos.push({ tipo: 'codigo', texto: corpo.join('\n') });
      continue;
    }
    const titulo = TITULO.exec(linha);
    if (titulo) {
      blocos.push({ tipo: 'titulo', nivel: Math.min(5, Math.max(3, titulo[1]!.length + 2)) as 3 | 4 | 5, trechos: trechosDe(titulo[2]!) });
      i += 1;
      continue;
    }
    if (DIVISOR.test(linha)) {
      blocos.push({ tipo: 'divisor' });
      i += 1;
      continue;
    }
    if (LINHA_DE_TABELA.test(linha) && i + 1 < linhas.length && SEPARADOR_DE_TABELA.test(linhas[i + 1]!)) {
      const cabecalho = celulas(linha);
      const corpo: (readonly (readonly Trecho[])[])[] = [];
      i += 2;
      while (i < linhas.length && LINHA_DE_TABELA.test(linhas[i]!)) {
        corpo.push(celulas(linhas[i]!));
        i += 1;
      }
      blocos.push({ tipo: 'tabela', cabecalho, linhas: corpo });
      continue;
    }
    const naoOrdenado = ITEM_NAO_ORDENADO.test(linha);
    if (naoOrdenado || ITEM_ORDENADO.test(linha)) {
      const padrao = naoOrdenado ? ITEM_NAO_ORDENADO : ITEM_ORDENADO;
      const itens: (readonly Trecho[])[] = [];
      while (i < linhas.length) {
        const item = padrao.exec(linhas[i]!);
        if (!item) break;
        itens.push(trechosDe(item[1]!));
        i += 1;
      }
      blocos.push({ tipo: 'lista', ordenada: !naoOrdenado, itens });
      continue;
    }
    if (CITACAO.test(linha)) {
      const partes: string[] = [];
      while (i < linhas.length && CITACAO.test(linhas[i]!)) {
        partes.push(CITACAO.exec(linhas[i]!)![1]!);
        i += 1;
      }
      blocos.push({ tipo: 'citacao', trechos: trechosDe(partes.join(' ')) });
      continue;
    }
    const paragrafo: string[] = [linha];
    i += 1;
    while (i < linhas.length && !iniciaOutroBloco(linhas[i]!)) {
      paragrafo.push(linhas[i]!);
      i += 1;
    }
    blocos.push({ tipo: 'paragrafo', trechos: trechosDe(paragrafo.join(' ')) });
  }
  return blocos;
}
