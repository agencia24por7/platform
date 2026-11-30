import assert from 'node:assert/strict';
import { describe, it } from 'node:test';
import { montarBriefingPublico, type ClientePublico } from './briefingPublico.ts';
import { LENTES } from './lentes.ts';

const cliente: ClientePublico = {
  descricao: 'A Marca Exemplo vende calçados confortáveis para quem trabalha em pé.',
  setor: 'varejo de calçados',
  praca: 'São Paulo',
  produtos: ['Tênis', 'Sandália'],
  publicoAlvo: 'Mulheres de 30 a 50 anos que passam o dia em pé',
  concorrentes: ['Rival Um', 'Rival Dois'],
  nomesParaOcultar: ['Marca Exemplo'],
};

const BASE = ['descricao_do_negocio', 'praca', 'produtos', 'publico_alvo', 'setor'];

describe('briefing público', () => {
  it('toda lente leva a descrição do negócio, sem nome de marca nem site', () => {
    for (const lente of LENTES.filter((item) => item !== 'concorrencia')) {
      const { dados } = montarBriefingPublico(cliente, lente);
      assert.deepEqual(Object.keys(dados).sort(), BASE);
      assert.doesNotMatch(JSON.stringify(dados), /Marca Exemplo|nome_fantasia|site/);
    }
  });

  it('o nome da marca dentro da descrição vira "a empresa"', () => {
    const { dados } = montarBriefingPublico(cliente, 'setor');
    assert.equal(dados.descricao_do_negocio, 'A a empresa vende calçados confortáveis para quem trabalha em pé.');
  });

  it('só a lente de concorrência leva os concorrentes cadastrados', () => {
    assert.deepEqual(montarBriefingPublico(cliente, 'concorrencia').dados.concorrentes, ['Rival Um', 'Rival Dois']);
    assert.equal(montarBriefingPublico(cliente, 'canais').dados.concorrentes, undefined);
  });

  it('a concorrência sem concorrentes preenchidos pesquisa por empresas parecidas com a descrição', () => {
    const sem = montarBriefingPublico({ ...cliente, concorrentes: [] }, 'concorrencia');
    assert.equal('concorrentes' in sem.dados, false);
    assert.match(sem.sistema, /Não há concorrentes informados: pesquise empresas parecidas/);
    assert.match(montarBriefingPublico(cliente, 'concorrencia').sistema, /pesquise especificamente cada um deles/);
  });

  it('não vaza campo extra vindo de objeto mais largo', () => {
    const largo = { ...cliente, metas: 'dobrar vendas', orcamento: 'R$ 50 mil', regras: 'nunca citar X', desempenho: 'ROAS 4', textoDoBrain: 'segredo interno', clienteId: 'abc' };
    for (const lente of LENTES) {
      const saida = JSON.stringify(montarBriefingPublico(largo, lente));
      for (const proibido of ['dobrar vendas', 'R$ 50 mil', 'nunca citar X', 'ROAS', 'segredo interno', 'abc']) {
        assert.equal(saida.includes(proibido), false, `${lente}: ${proibido}`);
      }
    }
  });

  it('omite campo ausente e descarta valor com pessoa', () => {
    const { dados } = montarBriefingPublico({ setor: 'siga @fulano', descricao: 'Fale com joao@x.com', concorrentes: ['Rival', 'João joao@x.com', '  '] }, 'concorrencia');
    assert.deepEqual(dados, { concorrentes: ['Rival'] });
  });

  it('limita concorrentes a 10 e produtos a 8', () => {
    const muitos = Array.from({ length: 25 }, (_, i) => `Rival ${i}`);
    const { dados } = montarBriefingPublico({ concorrentes: muitos, produtos: muitos }, 'concorrencia');
    assert.equal(dados.concorrentes?.length, 10);
    assert.equal(dados.produtos?.length, 8);
  });

  it('a instrução fixa o foco no mercado, a ordem temporal, o resumo curto sem limite de quantidade e as regras de segurança', () => {
    const { sistema } = montarBriefingPublico(cliente, 'regulacao');
    assert.match(sistema, /não pesquise a empresa nem a marca/);
    assert.match(sistema, /da mais antiga para a mais nova/);
    assert.match(sistema, /não há limite de quantidade/);
    assert.match(sistema, /Nunca descreva nem nomeie pessoas físicas/);
    assert.match(sistema, /Cite somente o que a busca retornou/);
    assert.match(sistema, /somente o JSON do esquema/);
    assert.match(sistema, /restricao_regulatoria/);
    assert.doesNotMatch(sistema, /Marca Exemplo/);
  });
});
