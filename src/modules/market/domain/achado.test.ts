import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { esquemaDaRespostaDaLente, removerControle, validarAchado } from './achado.ts';

const valido = (extra: Record<string, unknown> = {}) => ({
  tipo: 'posicionamento',
  entidade: 'Marca Exemplo',
  titulo: '  Marca   Exemplo  se posiciona como premium ',
  resumo: 'A empresa comunica produtos de alto valor agregado em seu site institucional.',
  trecho: 'Soluções premium para quem exige o melhor.',
  fonte_url: 'https://www.exemplo.com.br/sobre#topo',
  fonte_nome: 'Site institucional',
  publicado_em: '2026-10-01',
  ...extra,
});

const campos = (r: ReturnType<typeof validarAchado>) => (r.ok ? {} : (r.error.details ?? {}));

describe('achado: validação', () => {
  it('normaliza espaços e remove o fragmento da URL', () => {
    const r = validarAchado(valido(), 'concorrencia');
    assert.ok(r.ok);
    if (!r.ok) return;
    assert.equal(r.value.titulo, 'Marca Exemplo se posiciona como premium');
    assert.equal(r.value.fonte_url, 'https://www.exemplo.com.br/sobre');
  });

  it('entidade e publicado_em são opcionais', () => {
    const { entidade: _e, publicado_em: _p, ...resto } = valido();
    assert.ok(validarAchado(resto, 'cliente').ok);
  });

  it('null em entidade e publicado_em (o modelo escreve null para o que não sabe) vale como ausente', () => {
    const r = validarAchado(valido({ entidade: null, publicado_em: null }), 'cliente');
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.value.publicado_em, undefined);
      assert.equal(r.value.entidade, undefined);
    }
    assert.equal(validarAchado(valido({ titulo: null }), 'cliente').ok, false);
  });

  it('e-mail depois do ponto de corte do trecho ainda descarta o achado como pessoa', () => {
    const r = validarAchado(valido({ trecho: `${'a '.repeat(160)}contato@exemplo.com.br` }), 'cliente');
    assert.equal(r.ok, false);
    assert.ok('trecho' in campos(r));
  });

  it('trecho acima de 300 caracteres é cortado com reticências em vez de descartar o achado; outros campos longos continuam recusados', () => {
    const r = validarAchado(valido({ trecho: 'a'.repeat(450) }), 'cliente');
    assert.ok(r.ok);
    if (r.ok) {
      assert.equal(r.value.trecho.length, 300);
      assert.ok(r.value.trecho.endsWith('…'));
    }
    assert.ok('titulo' in campos(validarAchado(valido({ titulo: 'a'.repeat(161) }), 'cliente')));
    assert.ok('resumo' in campos(validarAchado(valido({ resumo: 'a'.repeat(601) }), 'cliente')));
  });

  it('recusa tipo fora do conjunto da lente', () => {
    assert.ok('tipo' in campos(validarAchado(valido({ tipo: 'sazonalidade' }), 'concorrencia')));
    assert.ok(validarAchado(valido({ tipo: 'sazonalidade' }), 'setor').ok);
  });

  it('recusa campo desconhecido (estrito)', () => {
    assert.equal(validarAchado(valido({ nota: 'A' }), 'cliente').ok, false);
    assert.equal(validarAchado(valido({ organizationId: 'x' }), 'cliente').ok, false);
  });

  it('recusa limites estourados e data inválida', () => {
    assert.equal(validarAchado(valido({ titulo: 'x'.repeat(161) }), 'cliente').ok, false);
    assert.equal(validarAchado(valido({ resumo: 'x'.repeat(601) }), 'cliente').ok, false);
    assert.equal(esquemaDaRespostaDaLente.safeParse({ achados: [valido({ trecho: 'x'.repeat(301) })] }).success, false);
    assert.equal(validarAchado(valido({ fonte_nome: '   ' }), 'cliente').ok, false);
    assert.equal(validarAchado(valido({ publicado_em: '2026-02-30' }), 'cliente').ok, false);
    assert.equal(validarAchado(valido({ fonte_url: `https://a.com.br/${'x'.repeat(2050)}` }), 'cliente').ok, false);
  });

  it('recusa URL com credencial, sem https, com IP ou inválida', () => {
    for (const url of ['https://usuario:senha@exemplo.com.br/a', 'https://usuario@exemplo.com.br/a', 'http://exemplo.com.br/a', 'https://10.0.0.1/a', 'ftp://exemplo.com.br', 'exemplo']) {
      assert.ok('fonte_url' in campos(validarAchado(valido({ fonte_url: url }), 'cliente')), url);
    }
  });

  it('recusa URL que aponta para perfil', () => {
    assert.ok('fonte_url' in campos(validarAchado(valido({ fonte_url: 'https://exemplo.com.br/@fulano' }), 'cliente')));
  });

  it('recusa @perfil, e-mail, telefone e CPF em cada campo de texto', () => {
    const sujeiras = ['siga @fulano_oficial', 'contato fulano@empresa.com.br', 'ligue (11) 91234-5678', 'CPF 123.456.789-09'];
    for (const campo of ['titulo', 'resumo', 'trecho', 'fonte_nome', 'entidade']) {
      for (const sujeira of sujeiras) {
        const r = validarAchado(valido({ [campo]: sujeira }), 'cliente');
        assert.ok(campo in campos(r), `${campo}: ${sujeira}`);
      }
    }
  });
});

describe('achado: resposta da lente', () => {
  it('aceita até o teto técnico de 50 achados e recusa 51', () => {
    assert.ok(esquemaDaRespostaDaLente.safeParse({ achados: Array.from({ length: 50 }, () => valido()) }).success);
    assert.equal(esquemaDaRespostaDaLente.safeParse({ achados: Array.from({ length: 51 }, () => valido()) }).success, false);
  });

  it('aceita lista vazia e recusa campo extra na raiz', () => {
    assert.ok(esquemaDaRespostaDaLente.safeParse({ achados: [] }).success);
    assert.equal(esquemaDaRespostaDaLente.safeParse({ achados: [], extra: 1 }).success, false);
  });

  it('rejeita publicado_em futuro ou anterior a 2000 e aceita as bordas', () => {
    const hoje = { hoje: '2026-11-28' };
    assert.ok('publicado_em' in campos(validarAchado(valido({ publicado_em: '2026-11-29' }), 'concorrencia', hoje)));
    assert.ok('publicado_em' in campos(validarAchado(valido({ publicado_em: '1999-12-31' }), 'concorrencia', hoje)));
    assert.ok(validarAchado(valido({ publicado_em: '2026-11-28' }), 'concorrencia', hoje).ok);
    assert.ok(validarAchado(valido({ publicado_em: '2000-01-01' }), 'concorrencia', hoje).ok);
    assert.ok('publicado_em' in campos(validarAchado(valido({ publicado_em: '2999-01-01' }), 'concorrencia')));
  });

  it('remove NUL e controles do texto do modelo (evita 22021 no Postgres)', () => {
    const r = validarAchado(
      valido({
        titulo: 'Marca\u0000 Exemplo\u0007 premium',
        resumo: 'A empresa\u0000 comunica\tprodutos\nde alto valor.\u007F',
        trecho: 'Soluções\u0000 premium',
        fonte_nome: 'Site\u0000 institucional',
        entidade: 'Marca\u0000Exemplo',
      }),
      'concorrencia',
    );
    assert.ok(r.ok);
    if (!r.ok) return;
    for (const campo of ['titulo', 'resumo', 'trecho', 'fonte_nome', 'entidade'] as const) {
      assert.doesNotMatch(String(r.value[campo]), /[\u0000-\u001F\u007F]/, campo);
    }
    assert.equal(r.value.titulo, 'Marca Exemplo premium');
    assert.equal(r.value.resumo, 'A empresa comunica produtos de alto valor.');
  });

  it('texto só de controle vira vazio e é recusado', () => {
    assert.ok('titulo' in campos(validarAchado(valido({ titulo: '\u0000\u0000' }), 'concorrencia')));
  });
});

describe('achado: controle e invisíveis (Cc e Cf)', () => {
  const familias: readonly [string, string][] = [
    ['C0', '\u0007'],
    ['DEL', '\u007F'],
    ['C1', '\u0085'],
    ['soft hyphen', '\u00AD'],
    ['largura zero', '\u200B'],
    ['joiner', '\u200D'],
    ['marca bidi', '\u200F'],
    ['override bidi', '\u202E'],
    ['isolado bidi', '\u2066'],
    ['BOM', '\uFEFF'],
    ['tag Unicode', '\u{E0041}'],
    ['cancelar tag', '\u{E007F}'],
  ];

  for (const [nome, caractere] of familias) {
    it(`troca ${nome} por espaço antes de normalizar`, () => {
      assert.equal(removerControle(`a${caractere}b`), 'a b');
      const r = validarAchado(valido({ titulo: `Marca${caractere}Exemplo premium` }), 'concorrencia');
      assert.ok(r.ok);
      if (r.ok) assert.equal(r.value.titulo, 'Marca Exemplo premium');
    });
  }

  it('invisível dentro de e-mail ou @perfil não escapa do filtro de pessoa', () => {
    for (const invisivel of ['\u200B', '\u202E', '\u{E0041}', '\u00AD']) {
      const email = validarAchado(valido({ resumo: `Fale com fulano@${invisivel}exemplo.com para detalhes.` }), 'concorrencia');
      assert.equal(email.ok, false);
      assert.ok(Object.values(campos(email)).some((m) => /pessoa/.test(m)));
      const perfil = validarAchado(valido({ resumo: `Veja @${invisivel}perfilpessoal na rede.` }), 'concorrencia');
      assert.equal(perfil.ok, false);
    }
  });

  it('campo só com invisíveis fica vazio e é recusado', () => {
    assert.equal(validarAchado(valido({ trecho: '\u200B\u202E' }), 'concorrencia').ok, false);
  });
});

describe('achado: data de referência', () => {
  it('usa a data informada (dia de São Paulo) em vez de hoje em UTC', () => {
    assert.ok(validarAchado(valido({ publicado_em: '2026-11-27' }), 'concorrencia', { hoje: '2026-11-27' }).ok);
    assert.equal(validarAchado(valido({ publicado_em: '2026-11-28' }), 'concorrencia', { hoje: '2026-11-27' }).ok, false);
  });
});

