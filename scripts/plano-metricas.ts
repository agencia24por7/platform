import { spawnSync } from 'node:child_process';
import { resumirPlano, type UsoDoPlano } from '../src/modules/strategy/domain/metricas.ts';

const AJUDA = `plano-metricas: métricas INTERNAS do planejador (nota por membro, tokens, nota de consumo). Nunca exibir ao cliente.
Sem alvo padrão: informe exatamente um destino.
  --container NOME     Postgres em container Docker local (psql como postgres)
  --url-env VARIAVEL   nome da variável de ambiente com a URL do Postgres, com papel proprietário
  --org UUID           organização (obrigatório)
  --plano UUID         um plano; sem ele, resume os últimos planos da organização
  --limite N           quantos planos resumir sem --plano (padrão 10, máximo 50)
  --help`;

type Argumentos = { container?: string; urlEnv?: string; org?: string; plano?: string; limite: number };

function ler(argv: readonly string[]): Argumentos | null {
  const saida: Argumentos = { limite: 10 };
  for (let i = 0; i < argv.length; i += 1) {
    const chave = argv[i];
    const valor = argv[i + 1];
    if (chave === '--help') return null;
    if (valor === undefined) throw new Error(`falta o valor de ${chave}`);
    if (chave === '--container') saida.container = valor;
    else if (chave === '--url-env') saida.urlEnv = valor;
    else if (chave === '--org') saida.org = valor;
    else if (chave === '--plano') saida.plano = valor;
    else if (chave === '--limite') saida.limite = Math.min(50, Math.max(1, Number.parseInt(valor, 10) || 10));
    else throw new Error(`argumento desconhecido: ${chave}`);
    i += 1;
  }
  return saida;
}

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

function ambienteDaConexao(url: string): NodeJS.ProcessEnv {
  const analisada = new URL(url);
  return {
    ...process.env,
    PGHOST: analisada.hostname,
    PGPORT: analisada.port || '5432',
    PGUSER: decodeURIComponent(analisada.username),
    PGPASSWORD: decodeURIComponent(analisada.password),
    PGDATABASE: analisada.pathname.replace(/^\//, ''),
  };
}

function consultar(args: Argumentos, sql: string): string[][] {
  const comum = ['-At', '-F', '|', '-v', 'ON_ERROR_STOP=1', '-c', sql];
  const resultado =
    args.container !== undefined
      ? spawnSync('docker', ['exec', args.container, 'psql', '-U', 'postgres', '-d', 'tria', ...comum], { encoding: 'utf8' })
      : spawnSync('psql', comum, { encoding: 'utf8', env: ambienteDaConexao(process.env[args.urlEnv as string] as string) });
  if (resultado.status !== 0) throw new Error(`psql falhou: ${resultado.stderr.split('\n')[0] ?? ''}`);
  return resultado.stdout.split('\n').filter((linha) => linha !== '').map((linha) => linha.split('|'));
}

function main(): void {
  const args = ler(process.argv.slice(2));
  if (args === null) return void console.log(AJUDA);
  if ((args.container === undefined) === (args.urlEnv === undefined)) throw new Error('informe exatamente um destino: --container ou --url-env');
  if (args.urlEnv !== undefined && !process.env[args.urlEnv]) throw new Error(`variável ${args.urlEnv} vazia`);
  if (args.org === undefined || !UUID.test(args.org)) throw new Error('--org precisa ser um UUID');
  if (args.plano !== undefined && !UUID.test(args.plano)) throw new Error('--plano precisa ser um UUID');
  console.error(`alvo: ${args.container !== undefined ? `container ${args.container}` : `variável ${args.urlEnv}`}; organização ${args.org}`);
  const contornaRls = consultar(args, 'SELECT rolsuper OR rolbypassrls FROM pg_roles WHERE rolname = current_user')[0]?.[0];
  if (contornaRls !== 't') throw new Error('o papel precisa ser superusuário ou ter BYPASSRLS: com RLS forçada e sem política de leitura ele veria zero linhas');

  const porPlano = consultar(
    args,
    `SELECT plan_id, coalesce(sum(tokens_entrada),0), coalesce(sum(tokens_entrada_cache),0), coalesce(sum(tokens_saida),0), coalesce(sum(chamadas),0), max(created_at)
       FROM core.strategy_plan_metricas WHERE organization_id = '${args.org}' AND tipo = 'uso_do_passo' GROUP BY plan_id ORDER BY max(created_at) DESC`,
  );
  const usos = new Map<string, UsoDoPlano>(
    porPlano.map(([plano, entrada, cache, saida, chamadas]) => [plano as string, { tokensEntrada: Number(entrada), tokensEntradaCache: Number(cache), tokensSaida: Number(saida), chamadas: Number(chamadas) }]),
  );
  const notas = consultar(args, `SELECT plan_id, comite, membro, nota FROM core.strategy_plan_metricas WHERE organization_id = '${args.org}' AND tipo = 'nota_de_membro'`);
  const alvos = args.plano !== undefined ? [args.plano] : porPlano.slice(0, args.limite).map(([plano]) => plano as string);
  const tokensDe = (uso: UsoDoPlano) => uso.tokensEntrada + uso.tokensSaida;

  const resumos = alvos.map((plano) => {
    const uso = usos.get(plano) ?? { chamadas: 0, tokensEntrada: 0, tokensEntradaCache: 0, tokensSaida: 0 };
    const notasDoPlano = notas.filter(([p]) => p === plano);
    const outros = [...usos.entries()].filter(([p]) => p !== plano).map(([, valor]) => tokensDe(valor));
    const resumo = resumirPlano({ notas: notasDoPlano.map(([, , , nota]) => Number(nota)), uso, tokensDosOutrosPlanos: outros });
    return {
      plano,
      ...resumo,
      chamadas: uso.chamadas,
      tokensEntradaEmCache: uso.tokensEntradaCache,
      notasDosMembros: Object.fromEntries(notasDoPlano.map(([, comite, membro, nota]) => [`${comite}/${membro}`, Number(nota)])),
    };
  });
  console.log(JSON.stringify({ organizacao: args.org, planos: resumos }, null, 2));
}

try {
  main();
} catch (erro) {
  console.error(erro instanceof Error ? erro.message : 'erro');
  process.exit(1);
}
