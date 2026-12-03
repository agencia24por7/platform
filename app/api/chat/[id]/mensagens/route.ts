import { type NextRequest, NextResponse } from 'next/server';
import { modules } from '@/composition';
import type { EventoDoTurno } from '@/modules/conversas/application/agenteDaConversa';
import { MENSAGEM_MAXIMA } from '@/modules/conversas/domain/conversa';
import { env } from '@/shared/config/env';
import { atorAtual } from '@/shared/http/ator';
import { activeContext } from '@/shared/http/currentOrganization';
import { declaradoAcimaDoLimite, lerCorpoLimitado } from '@/shared/http/corpoLimitado';
import { logger } from '@/shared/logging/logger';
import { consume } from '@/shared/security/rateLimit';
import { escopoDoAgente, podeAlterarContas, quemConversa } from '../../../../chat/_contexto';

export const dynamic = 'force-dynamic';
export const maxDuration = 300;

const CORPO_MAXIMO = 64 * 1024;
const MENSAGENS_POR_MINUTO = 12;
const JANELA_MS = 60_000;

declare global {
  var __orlaTurnosAbertos: Set<string> | undefined;
}
globalThis.__orlaTurnosAbertos ??= new Set<string>();
const turnosAbertos = globalThis.__orlaTurnosAbertos;

function recusa(status: number, mensagem: string): NextResponse {
  return NextResponse.json({ erro: mensagem }, { status });
}

function mesmaOrigem(request: NextRequest): boolean {
  const origem = request.headers.get('origin');
  return origem !== null && origem === new URL(env().TRIA_APP_BASE_URL).origin;
}

async function textoDoCorpo(request: NextRequest): Promise<string | null> {
  if (!(request.headers.get('content-type') ?? '').toLowerCase().startsWith('application/json')) return null;
  if (declaradoAcimaDoLimite(request.headers.get('content-length'), CORPO_MAXIMO)) return null;
  try {
    const bruto = await lerCorpoLimitado(request.body, CORPO_MAXIMO);
    const corpo = JSON.parse(bruto) as { texto?: unknown };
    const texto = typeof corpo.texto === 'string' ? corpo.texto.trim() : '';
    return texto.length > 0 && texto.length <= MENSAGEM_MAXIMA ? texto : null;
  } catch {
    return null;
  }
}

export async function POST(request: NextRequest, { params }: { params: Promise<{ id: string }> }): Promise<Response> {
  if (!mesmaOrigem(request)) return recusa(403, 'Origem não permitida.');
  const ctx = await activeContext();
  if (!ctx) return recusa(401, 'Sessão encerrada. Entre de novo.');

  const { id } = await params;
  const quem = quemConversa(ctx);
  const aberta = await modules().conversas.service.abrir(quem, id);
  if (!aberta.ok) return recusa(404, 'Conversa não encontrada.');

  const texto = await textoDoCorpo(request);
  if (texto === null) return recusa(400, `Envie uma mensagem de 1 a ${MENSAGEM_MAXIMA} caracteres.`);
  if (!consume('ia', `chat:${quem.organizationId}:${quem.userId}`, MENSAGENS_POR_MINUTO, JANELA_MS).allowed) {
    return recusa(429, 'Muitas mensagens em pouco tempo. Aguarde um minuto.');
  }
  const escritaLiberada = podeAlterarContas(ctx) && (await modules().conversas.service.avisoDeEscritaAceito(quem));
  const ator = await atorAtual();
  const escopo = escopoDoAgente(ctx, id, ator);
  const codificador = new TextEncoder();
  if (turnosAbertos.has(id)) return recusa(409, 'O agente ainda está respondendo nesta conversa.');
  turnosAbertos.add(id);

  const fluxo = new ReadableStream<Uint8Array>({
    async start(controle) {
      let aberto = true;
      const emitir = (evento: EventoDoTurno) => {
        if (!aberto) return;
        try {
          controle.enqueue(codificador.encode(`${JSON.stringify(evento)}\n`));
        } catch {
          aberto = false;
        }
      };
      try {
        const resposta = await modules().conversas.agente.responder({
          conversa: aberta.value.conversa,
          texto,
          escopo,
          organizacao: ctx.organization.name,
          podeAlterarContas: escritaLiberada,
          sinal: request.signal,
          emitir,
        });
        if (!resposta.ok) emitir({ tipo: 'erro', mensagem: resposta.error.message });
      } catch (erro) {
        logger.error('chat.turno.falhou', { requestId: ator.requestId, erro: erro instanceof Error ? erro.name : 'desconhecido' });
        emitir({ tipo: 'erro', mensagem: 'O agente não conseguiu responder agora. Tente de novo.' });
      } finally {
        turnosAbertos.delete(id);
        if (aberto) controle.close();
      }
    },
  });

  return new Response(fluxo, {
    headers: {
      'Content-Type': 'application/x-ndjson; charset=utf-8',
      'Cache-Control': 'no-store, no-transform',
      'X-Accel-Buffering': 'no',
    },
  });
}
