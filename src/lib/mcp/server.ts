import { NextResponse } from 'next/server';
import { AI_TOOLS_DEFINITIONS, executeAITool, type AIToolDefinition } from '@/lib/ai/aiTools';
import { ADMIN_TOOL_NAMES, ADMIN_TOOLS_DEFINITIONS, executeAdminTool } from '@/lib/mcp/adminTools';
import { MOVIMENTACOES_MCP_WRITE_TOOL_NAMES } from '@/lib/mcp/movimentacoesToolDefs';
import { authenticateMcpToken, isMcpEnabled, type McpAuthContext } from '@/lib/mcp/tokens';
import { getClientMeta, writeSecurityAudit } from '@/lib/security/twoFactor';
import { sendSecurityAlertEmail } from '@/lib/security/twoFactorEmail';

const SUPPORTED_PROTOCOLS = ['2025-06-18', '2025-03-26', '2024-11-05'];

/** Ferramentas que ALTERAM dados — exigem token com permissão "Leitura + Ações" e confirmar=true. */
export const MCP_WRITE_TOOLS = new Set([
  'cancelar_reserva',
  'alterar_reserva',
  'reenviar_email_confirmacao',
  'criar_cupom',
  'alterar_markup',
  'alterar_status_cupom',
  'ativar_desativar_popup',
  ...MOVIMENTACOES_MCP_WRITE_TOOL_NAMES,
]);

export const ALL_MCP_TOOLS: AIToolDefinition[] = [...AI_TOOLS_DEFINITIONS, ...ADMIN_TOOLS_DEFINITIONS];

export function mcpToolCatalog() {
  return ALL_MCP_TOOLS.map((t) => ({
    name: t.name,
    description: t.description,
    kind: MCP_WRITE_TOOLS.has(t.name) ? 'WRITE' : 'READ',
  }));
}

function toolsForScope(scope: 'READ' | 'WRITE') {
  return ALL_MCP_TOOLS
    .filter((t) => scope === 'WRITE' || !MCP_WRITE_TOOLS.has(t.name))
    .map((t) => {
      const isWrite = MCP_WRITE_TOOLS.has(t.name);
      const inputSchema = isWrite
        ? {
            ...t.inputSchema,
            properties: {
              ...t.inputSchema.properties,
              confirmar: {
                type: 'boolean',
                description: 'Obrigatório = true. Confirme com o usuário antes de executar esta ação que altera dados.',
              },
            },
            required: Array.from(new Set([...(t.inputSchema.required || []), 'confirmar'])),
          }
        : t.inputSchema;
      return {
        name: t.name,
        description: isWrite ? `[AÇÃO] ${t.description}` : t.description,
        inputSchema,
        annotations: {
          readOnlyHint: !isWrite,
          destructiveHint: isWrite,
        },
      };
    });
}

const BASE_HEADERS = {
  'Cache-Control': 'no-store',
  'X-Robots-Tag': 'noindex, nofollow',
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, Mcp-Session-Id, Mcp-Protocol-Version',
};

function rpcError(id: any, code: number, message: string, status = 200) {
  return NextResponse.json({ jsonrpc: '2.0', id: id ?? null, error: { code, message } }, { status, headers: BASE_HEADERS });
}

function summarizeArgs(args: Record<string, any>): Record<string, any> {
  const out: Record<string, any> = {};
  for (const [k, v] of Object.entries(args || {})) {
    if (k === 'confirmar') continue;
    if (/secret|password|token|senha/i.test(k)) {
      out[k] = v ? '[REDACTED]' : '';
      continue;
    }
    out[k] = typeof v === 'string' ? v.slice(0, 120) : Array.isArray(v) ? v.slice(0, 10) : v;
  }
  return out;
}

const MAX_INFLIGHT_PER_TOKEN = 3;
const TOOL_TIMEOUT_MS = 25_000;
const BATCH_CONCURRENCY = 3;
const inflightByToken = new Map<string, number>();
const lastRateLimitAuditAt = new Map<string, number>();

async function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(
          () => reject(new Error('Tempo limite excedido (25s). Tente restringir o período ou filtros da consulta.')),
          ms
        );
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

async function runWithConcurrency<T, R>(items: T[], limit: number, worker: (item: T) => Promise<R>): Promise<R[]> {
  const results: R[] = new Array(items.length);
  let cursor = 0;
  const runners = Array.from({ length: Math.min(limit, items.length) }, async () => {
    while (cursor < items.length) {
      const idx = cursor++;
      results[idx] = await worker(items[idx]);
    }
  });
  await Promise.all(runners);
  return results;
}

async function authOrFail(req: Request, rawToken: string | null) {
  const { ipAddress, userAgent } = getClientMeta(req);
  if (!(await isMcpEnabled())) {
    return { fail: NextResponse.json({ error: 'O MCP está desligado no painel (/painel/mcp).' }, { status: 503, headers: BASE_HEADERS }) };
  }
  const auth = await authenticateMcpToken(rawToken, ipAddress);
  if (!auth.ok) {
    const now = Date.now();
    const auditKey = auth.tokenId || ipAddress;
    const shouldAudit =
      auth.status !== 429 ||
      now - (lastRateLimitAuditAt.get(auditKey) || 0) >= 60_000;
    if (auth.status === 429 && shouldAudit) {
      if (lastRateLimitAuditAt.size > 500) lastRateLimitAuditAt.clear();
      lastRateLimitAuditAt.set(auditKey, now);
    }
    if (shouldAudit) {
      writeSecurityAudit({
        actorEmail: auth.userEmail || 'desconhecido',
        event: 'MCP_AUTH_FAILED',
        scope: auth.tokenId ? `MCP:${auth.tokenId}` : 'MCP',
        metadata: { motivo: auth.error, status: auth.status },
        ipAddress,
        userAgent,
      }).catch(() => {});
    }
    const headers = auth.status === 429 && auth.retryAfterSec
      ? { ...BASE_HEADERS, 'Retry-After': String(auth.retryAfterSec) }
      : BASE_HEADERS;
    return { fail: NextResponse.json({ error: auth.error }, { status: auth.status, headers }) };
  }
  return { ctx: auth.ctx, userAgent };
}

async function handleRpc(msg: any, ctx: McpAuthContext, userAgent: string): Promise<any | null> {
  const { id, method, params } = msg || {};
  const isNotification = id === undefined || id === null;

  if (typeof method === 'string' && method.startsWith('notifications/')) return null;

  if (method === 'initialize') {
    const requested = String(params?.protocolVersion || '');
    return {
      jsonrpc: '2.0',
      id,
      result: {
        protocolVersion: SUPPORTED_PROTOCOLS.includes(requested) ? requested : SUPPORTED_PROTOCOLS[1],
        capabilities: { tools: { listChanged: false } },
        serverInfo: { name: 'europcar-brasil-mcp', version: '2.0.0' },
        instructions:
          `Servidor administrativo Europcar Brasil. Token "${ctx.tokenName}" de ${ctx.userEmail} ` +
          `(${ctx.scope === 'WRITE' ? 'leitura + ações' : 'somente leitura'}). ` +
          'Ferramentas marcadas [AÇÃO] alteram dados reais: confirme com o usuário e envie confirmar=true. Todas as chamadas são registradas.',
      },
    };
  }

  if (method === 'ping') return { jsonrpc: '2.0', id, result: {} };

  if (method === 'tools/list') {
    return { jsonrpc: '2.0', id, result: { tools: toolsForScope(ctx.scope) } };
  }

  if (method === 'tools/call') {
    const name = String(params?.name || '');
    const args = (params?.arguments && typeof params.arguments === 'object') ? params.arguments : {};
    const tool = ALL_MCP_TOOLS.find((t) => t.name === name);
    const isWrite = MCP_WRITE_TOOLS.has(name);
    const started = Date.now();

    const audit = (ok: boolean, error?: string) =>
      writeSecurityAudit({
        actorEmail: ctx.userEmail,
        actorUserId: ctx.userId,
        event: isWrite ? 'MCP_WRITE_ACTION' : 'MCP_TOOL_CALL',
        scope: `MCP:${ctx.tokenId}`,
        metadata: {
          ferramenta: name,
          token: ctx.tokenName,
          prefixo: ctx.tokenPrefix,
          sucesso: ok,
          erro: error,
          duracaoMs: Date.now() - started,
          argumentos: summarizeArgs(args),
        },
        ipAddress: ctx.ip,
        userAgent,
      });

    const toolError = async (text: string) => {
      audit(false, text).catch(() => {});
      return { jsonrpc: '2.0', id, result: { isError: true, content: [{ type: 'text', text }] } };
    };

    if (!tool) return toolError(`Ferramenta desconhecida: ${name}`);
    if (isWrite && ctx.scope !== 'WRITE') {
      return toolError('Este token é somente leitura. Peça a um administrador um token com permissão "Leitura + Ações".');
    }
    if (isWrite && args.confirmar !== true) {
      return toolError('Ação não executada: confirme com o usuário e envie o parâmetro confirmar=true.');
    }

    const active = inflightByToken.get(ctx.tokenId) || 0;
    if (active >= MAX_INFLIGHT_PER_TOKEN) {
      return toolError(`Muitas consultas simultâneas em andamento para este token (máx. ${MAX_INFLIGHT_PER_TOKEN}). Aguarde alguns segundos e tente novamente.`);
    }
    inflightByToken.set(ctx.tokenId, active + 1);

    try {
      const { confirmar: _c, ...cleanArgs } = args;
      const result = await withTimeout(
        ADMIN_TOOL_NAMES.has(name)
          ? executeAdminTool(name, cleanArgs, { actorEmail: ctx.userEmail, tokenName: ctx.tokenName })
          : executeAITool(name, cleanArgs),
        TOOL_TIMEOUT_MS
      );
      if (isWrite) await audit(true).catch(() => {});
      else audit(true).catch(() => {});

      if (isWrite) {
        sendSecurityAlertEmail({
          subject: `Ação via MCP: ${name}`,
          actionLabel: `Ferramenta MCP "${name}" executada`,
          actorEmail: `${ctx.userEmail} (token "${ctx.tokenName}")`,
          details: JSON.stringify(summarizeArgs(cleanArgs)).slice(0, 600),
          ipAddress: ctx.ip,
        }).catch(() => {});
      }

      return {
        jsonrpc: '2.0',
        id,
        result: { content: [{ type: 'text', text: typeof result === 'string' ? result : JSON.stringify(result, null, 2) }] },
      };
    } catch (err: any) {
      return toolError(`Erro ao executar ${name}: ${err?.message || 'falha desconhecida'}`);
    } finally {
      const cur = (inflightByToken.get(ctx.tokenId) || 1) - 1;
      if (cur <= 0) inflightByToken.delete(ctx.tokenId);
      else inflightByToken.set(ctx.tokenId, cur);
    }
  }

  if (isNotification) return null;
  return { jsonrpc: '2.0', id, error: { code: -32601, message: `Método não suportado: ${method}` } };
}

export async function mcpPost(req: Request, rawToken: string | null) {
  const auth = await authOrFail(req, rawToken);
  if ('fail' in auth) return auth.fail;

  let body: any;
  try {
    body = await req.json();
  } catch {
    return rpcError(null, -32700, 'JSON inválido.', 400);
  }

  if (Array.isArray(body)) {
    const out = (
      await runWithConcurrency(body.slice(0, 10), BATCH_CONCURRENCY, (m) => handleRpc(m, auth.ctx, auth.userAgent))
    ).filter(Boolean);
    return out.length ? NextResponse.json(out, { headers: BASE_HEADERS }) : new NextResponse(null, { status: 202, headers: BASE_HEADERS });
  }

  const res = await handleRpc(body, auth.ctx, auth.userAgent);
  if (!res) return new NextResponse(null, { status: 202, headers: BASE_HEADERS });
  return NextResponse.json(res, { headers: BASE_HEADERS });
}

export async function mcpGet(req: Request, rawToken: string | null) {
  const accept = req.headers.get('accept') || '';
  // Este servidor não abre stream SSE: rejeita antes de consultar o banco para evitar loops de reconexão.
  if (accept.includes('text/event-stream')) {
    return new NextResponse(null, { status: 405, headers: { ...BASE_HEADERS, Allow: 'POST' } });
  }

  const auth = await authOrFail(req, rawToken);
  if ('fail' in auth) return auth.fail;

  return NextResponse.json(
    {
      status: 'ONLINE',
      servidor: 'Europcar Brasil MCP',
      token: auth.ctx.tokenName,
      usuario: auth.ctx.userEmail,
      permissao: auth.ctx.scope === 'WRITE' ? 'Leitura + Ações' : 'Somente leitura',
      ferramentasDisponiveis: toolsForScope(auth.ctx.scope).length,
      comoUsar: 'Cole este mesmo link como "conector personalizado" no Claude (ou outro cliente MCP).',
    },
    { headers: BASE_HEADERS }
  );
}

export function mcpOptions() {
  return new NextResponse(null, { status: 204, headers: BASE_HEADERS });
}
