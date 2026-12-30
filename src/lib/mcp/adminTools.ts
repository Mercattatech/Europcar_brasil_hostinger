import prisma from '@/lib/prisma';
import type { AIToolDefinition } from '@/lib/ai/aiTools';
import { CHECKOUT_POPUPS_BLOCK_KEY, getPopupScheduleStatus, type CheckoutPopupItem } from '@/lib/checkoutPopups';
import { evaluateStoredTerms, TERMS_TYPES } from '@/lib/termsSecurity';
import {
  MOVIMENTACOES_MCP_TOOLS,
  MOVIMENTACOES_MCP_TOOL_NAMES,
  executeMovimentacoesMcpTool,
} from '@/lib/mcp/movimentacoesTools';
import { invalidateAllComissoesCaches } from '@/lib/commissions/commissionsCache';
import {
  ALL_MARGIN_KEYS,
  ALL_VALID_MARGIN_SCOPES,
  CORPORATE_COUNTRY_CODES,
  buildMarginAdminResponse,
  getMarginKeysForScope,
  normalizeMarginScope,
  parseMarginBlocksToMap,
} from '@/lib/europcar/marginConfig';

export interface AdminToolContext {
  actorEmail: string;
  tokenName: string;
}

const MARGIN_KEY = 'eto_margin_percent';
const ZERO_MARGIN_KEY = 'eto_zero_excess_margin_percent';
const NOT_SOLD = ['PENDING_PIX', 'CANCELLED', 'CANCELLED_GREENWAY', 'ON_REQUEST_REJECTED'];

/** Ferramentas administrativas adicionais do MCP (além do catálogo original em aiTools.ts). */
export const ADMIN_TOOLS_DEFINITIONS: AIToolDefinition[] = [
  {
    name: 'consultar_markup',
    description: 'Mostra o percentual de markup (margem ETO) aplicado às tarifas "Pagar agora" — Mundo (GLOBAL), Corporativos (CORPORATE) e os 9 países corporativos (PT, IT, ES, FR, GB, IE, BE, AU, DE), com e sem Franquia Zero.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'alterar_markup',
    description: 'Altera o percentual de markup (margem ETO) do painel /painel/margem. Use pais=GLOBAL (Mundo), pais=CORPORATE (Corporativos) ou um dos 9 países corporativos (PT, IT, ES, FR, GB, IE, BE, AU, DE). Para voltar um país ou Corporativos ao padrão superior, envie usarGlobal=true ou usarPadrao=true.',
    inputSchema: {
      type: 'object',
      properties: {
        pais: { type: 'string', enum: ALL_VALID_MARGIN_SCOPES, description: 'Escopo do markup (padrão GLOBAL).' },
        percentual: { type: 'number', description: 'Novo markup em % para tarifas com franquia (ex.: 12 = 12%). Entre 0 e 100.' },
        percentualFranquiaZero: { type: 'number', description: 'Novo markup em % para tarifas Franquia Zero. Entre 0 e 100.' },
        usarGlobal: { type: 'boolean', description: 'Remove a personalização e volta a herdar do nível superior (Corporativos ou Mundo).' },
        usarPadrao: { type: 'boolean', description: 'Alias de usarGlobal: remove a personalização e volta ao padrão superior.' },
      },
    },
  },
  {
    name: 'resumo_dashboard',
    description: 'Resumo executivo de hoje, ontem e do mês atual (horário de Brasília): reservas criadas, vendas confirmadas, faturamento em R$, PIX pendentes e cancelamentos.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'listar_pix_pendentes',
    description: 'Lista reservas com PIX gerado e ainda não pago nas últimas horas (padrão 48h), com cliente, valor e horário — útil para recuperação de vendas.',
    inputSchema: {
      type: 'object',
      properties: { horas: { type: 'number', description: 'Janela em horas (padrão 48, máximo 720).' } },
    },
  },
  {
    name: 'status_monitor_xrs',
    description: 'Mostra a saúde da integração com a Europcar (XRS): status do monitor, último erro e quantidade de erros na última hora.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'listar_usuarios_admin',
    description: 'Lista os usuários com acesso ao painel (ADMIN, VENDEDOR_ADMIN e VENDEDOR): nome, e-mail, perfil, status e última alteração.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'alterar_status_cupom',
    description: 'Ativa, pausa ou encerra um cupom de desconto pelo código.',
    inputSchema: {
      type: 'object',
      properties: {
        codigo: { type: 'string', description: 'Código do cupom (ex.: EUROPCAR10).' },
        status: { type: 'string', enum: ['ACTIVE', 'PAUSED', 'CLOSED'], description: 'Novo status.' },
      },
      required: ['codigo', 'status'],
    },
  },
  {
    name: 'consultar_popups_checkout',
    description: 'Lista os avisos/popups da tela de pagamento (/painel/conteudo-site) com status (no ar, programado, encerrado, pausado) e período.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'ativar_desativar_popup',
    description: 'Liga ou desliga um popup da tela de pagamento pelo ID (veja consultar_popups_checkout).',
    inputSchema: {
      type: 'object',
      properties: {
        id: { type: 'string', description: 'ID do popup.' },
        ativo: { type: 'boolean', description: 'true para ativar, false para pausar.' },
      },
      required: ['id', 'ativo'],
    },
  },
  {
    name: 'consultar_termos_status',
    description: 'Verifica os Termos e Condições publicados (Reserva, País de Destino, Brasil): arquivo/link atual, quem enviou, quando e se passou na verificação de segurança.',
    inputSchema: { type: 'object', properties: {} },
  },
  {
    name: 'consultar_log_seguranca',
    description: 'Consulta o log de segurança: logins com código por e-mail, falhas, ações críticas no painel e chamadas MCP. Filtros opcionais por e-mail e tipo de evento.',
    inputSchema: {
      type: 'object',
      properties: {
        horas: { type: 'number', description: 'Janela em horas (padrão 24, máximo 720).' },
        email: { type: 'string', description: 'Filtrar por e-mail (parcial).' },
        evento: { type: 'string', description: 'Filtrar por evento (ex.: 2FA_FAILED, STEP_UP_ACTION, MCP_TOOL_CALL).' },
        limit: { type: 'number', description: 'Máximo de linhas (padrão 100, máximo 300).' },
      },
    },
  },
  {
    name: 'status_manutencao',
    description: 'Mostra se o site está em modo manutenção, o link de redirecionamento e a data de retorno.',
    inputSchema: { type: 'object', properties: {} },
  },
  ...MOVIMENTACOES_MCP_TOOLS,
];

export const ADMIN_TOOL_NAMES = new Set(ADMIN_TOOLS_DEFINITIONS.map((t) => t.name));

function brtDayStart(offsetDays = 0): Date {
  const now = new Date();
  const brt = new Date(now.getTime() - 3 * 3600_000);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), brt.getUTCDate() + offsetDays, 3, 0, 0));
}

function brtMonthStart(): Date {
  const brt = new Date(Date.now() - 3 * 3600_000);
  return new Date(Date.UTC(brt.getUTCFullYear(), brt.getUTCMonth(), 1, 3, 0, 0));
}

function parseCd(raw: any): any {
  if (!raw) return {};
  if (typeof raw === 'string') {
    try { return JSON.parse(raw); } catch { return {}; }
  }
  return raw;
}

interface SummaryRow {
  status: string;
  amountInCents: number | null;
  createdAt: Date;
  paymentMethod: string | null;
}

function emptySummaryBucket() {
  return {
    total: 0,
    vendas: 0,
    faturamento: 0,
    pixPendentes: 0,
    canceladas: 0,
    porPagamento: {} as Record<string, { qtd: number; valorBRL: number }>,
  };
}

function accumulateBucket(b: ReturnType<typeof emptySummaryBucket>, r: SummaryRow) {
  b.total++;
  if (r.status === 'PENDING_PIX') b.pixPendentes++;
  if (r.status.startsWith('CANCELLED')) b.canceladas++;
  if (!NOT_SOLD.includes(r.status)) {
    b.vendas++;
    const v = (r.amountInCents || 0) / 100;
    b.faturamento += v;
    const pm = String(r.paymentMethod || 'OUTRO').toUpperCase();
    b.porPagamento[pm] = b.porPagamento[pm] || { qtd: 0, valorBRL: 0 };
    b.porPagamento[pm].qtd++;
    b.porPagamento[pm].valorBRL = Number((b.porPagamento[pm].valorBRL + v).toFixed(2));
  }
}

function formatSummaryBucket(b: ReturnType<typeof emptySummaryBucket>) {
  return {
    reservasCriadas: b.total,
    vendasConfirmadas: b.vendas,
    faturamentoBRL: Number(b.faturamento.toFixed(2)),
    ticketMedioBRL: b.vendas ? Number((b.faturamento / b.vendas).toFixed(2)) : 0,
    pixPendentes: b.pixPendentes,
    canceladas: b.canceladas,
    porFormaPagamento: b.porPagamento,
  };
}

async function summarizeRanges(hoje: Date, amanha: Date, ontem: Date, mesInicio: Date) {
  const earliest = ontem < mesInicio ? ontem : mesInicio;
  let rows: SummaryRow[];
  try {
    rows = await prisma.$queryRaw<SummaryRow[]>`
      SELECT
        "status",
        "amountInCents",
        "createdAt",
        CASE WHEN jsonb_typeof("customerData"::jsonb) = 'object' THEN ("customerData"::jsonb)->>'paymentMethod' ELSE NULL END AS "paymentMethod"
      FROM "LocalReservation"
      WHERE "createdAt" >= ${earliest} AND "createdAt" < ${amanha}
    `;
  } catch {
    const fallback = await prisma.localReservation.findMany({
      where: { createdAt: { gte: earliest, lt: amanha } },
      orderBy: { createdAt: 'desc' },
      take: 2000,
      select: { status: true, amountInCents: true, customerData: true, createdAt: true },
    });
    rows = fallback.map((r) => ({
      status: r.status,
      amountInCents: r.amountInCents,
      createdAt: r.createdAt,
      paymentMethod: parseCd(r.customerData).paymentMethod || null,
    }));
  }

  const hojeBucket = emptySummaryBucket();
  const ontemBucket = emptySummaryBucket();
  const mesBucket = emptySummaryBucket();

  const hojeMs = hoje.getTime();
  const amanhaMs = amanha.getTime();
  const ontemMs = ontem.getTime();
  const mesMs = mesInicio.getTime();

  for (const r of rows) {
    const t = new Date(r.createdAt).getTime();
    if (t >= hojeMs && t < amanhaMs) accumulateBucket(hojeBucket, r);
    if (t >= ontemMs && t < hojeMs) accumulateBucket(ontemBucket, r);
    if (t >= mesMs && t < amanhaMs) accumulateBucket(mesBucket, r);
  }

  return {
    fusoHorario: 'America/Sao_Paulo',
    hoje: formatSummaryBucket(hojeBucket),
    ontem: formatSummaryBucket(ontemBucket),
    mesAtual: formatSummaryBucket(mesBucket),
  };
}

async function readMarkup() {
  const blocks = await prisma.contentBlock.findMany({ where: { key: { in: ALL_MARGIN_KEYS } } });
  const map = parseMarginBlocksToMap(blocks);
  const full = buildMarginAdminResponse(map);
  const paises: Record<string, any> = {};
  for (const code of CORPORATE_COUNTRY_CODES) {
    const c = full.countries[code];
    paises[code] = {
      nome: c.name,
      percentual: c.percent,
      percentualFranquiaZero: c.zeroExcessPercent,
      personalizado: c.custom,
      herdadoDe: c.inheritedFrom,
    };
  }
  return {
    MUNDO_GLOBAL: { percentual: full.global.percent, percentualFranquiaZero: full.global.zeroExcessPercent },
    CORPORATIVOS: {
      percentual: full.corporate.percent,
      percentualFranquiaZero: full.corporate.zeroExcessPercent,
      personalizado: full.corporate.custom,
      herdadoDe: 'GLOBAL',
    },
    PAISES_CORPORATIVOS: paises,
  };
}

function pct(value: any, field: string): number | undefined {
  if (value === undefined || value === null || value === '') return undefined;
  const n = Number(value);
  if (!Number.isFinite(n) || n < 0 || n > 100) throw new Error(`${field} deve ser um número entre 0 e 100.`);
  return Number(n.toFixed(2));
}

export async function executeAdminTool(name: string, args: Record<string, any>, ctx: AdminToolContext): Promise<any> {
  if (MOVIMENTACOES_MCP_TOOL_NAMES.has(name)) {
    return executeMovimentacoesMcpTool(name, args, ctx);
  }
  switch (name) {
    case 'consultar_markup': {
      return { markup: await readMarkup(), observacao: 'Valores em %. Países sem personalização seguem o GLOBAL.' };
    }

    case 'alterar_markup': {
      const scope = normalizeMarginScope(args.pais || 'GLOBAL');
      if (!scope) {
        throw new Error(`pais inválido. Use GLOBAL (Mundo), CORPORATE (Corporativos) ou um dos 9 países corporativos (${CORPORATE_COUNTRY_CODES.join(', ')}).`);
      }
      const { marginKey, zeroMarginKey } = getMarginKeysForScope(scope);
      const antes = await readMarkup();

      if (args.usarGlobal === true || args.usarPadrao === true) {
        if (scope === 'GLOBAL') throw new Error('usarGlobal/usarPadrao só pode ser usado com CORPORATE ou um país corporativo.');
        await prisma.contentBlock.deleteMany({ where: { key: { in: [marginKey, zeroMarginKey] } } });
      } else {
        const p = pct(args.percentual, 'percentual');
        const z = pct(args.percentualFranquiaZero, 'percentualFranquiaZero');
        if (p === undefined && z === undefined) throw new Error('Informe percentual e/ou percentualFranquiaZero.');
        if (p !== undefined) {
          await prisma.contentBlock.upsert({
            where: { key: marginKey },
            update: { value_ptBR: String(p) },
            create: { key: marginKey, value_ptBR: String(p) },
          });
        }
        if (z !== undefined) {
          await prisma.contentBlock.upsert({
            where: { key: zeroMarginKey },
            update: { value_ptBR: String(z) },
            create: { key: zeroMarginKey, value_ptBR: String(z) },
          });
        }
      }
      invalidateAllComissoesCaches();
      const depois = await readMarkup();
      const pickScope = (snap: Awaited<ReturnType<typeof readMarkup>>) =>
        scope === 'GLOBAL'
          ? snap.MUNDO_GLOBAL
          : scope === 'CORPORATE'
          ? snap.CORPORATIVOS
          : snap.PAISES_CORPORATIVOS[scope];
      return {
        sucesso: true,
        escopo: scope,
        alteradoPor: `${ctx.actorEmail} (token MCP "${ctx.tokenName}")`,
        antes: pickScope(antes),
        depois: pickScope(depois),
      };
    }

    case 'resumo_dashboard': {
      const hoje = brtDayStart(0);
      const amanha = brtDayStart(1);
      const ontem = brtDayStart(-1);
      return summarizeRanges(hoje, amanha, ontem, brtMonthStart());
    }

    case 'listar_pix_pendentes': {
      const horas = Math.min(720, Math.max(1, Number(args.horas) || 48));
      const rows = await prisma.localReservation.findMany({
        where: { status: 'PENDING_PIX', createdAt: { gte: new Date(Date.now() - horas * 3600_000) } },
        orderBy: { createdAt: 'desc' },
        take: 200,
        select: { resNumber: true, merchantOrderId: true, amountInCents: true, customerData: true, createdAt: true },
      });
      const list = rows.map((r) => {
        const cd = parseCd(r.customerData);
        return {
          orderId: r.merchantOrderId,
          numeroReserva: r.resNumber || '—',
          cliente: `${cd.nome || ''} ${cd.sobrenome || ''}`.trim() || '—',
          email: cd.email || '—',
          telefone: cd.telefone || '—',
          valorBRL: Number(((r.amountInCents || 0) / 100).toFixed(2)),
          criadoEm: r.createdAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
          linkNovoPix: `/pix-retry/${r.merchantOrderId}`,
        };
      });
      return {
        janelaHoras: horas,
        total: list.length,
        valorTotalBRL: Number(list.reduce((a, r) => a + r.valorBRL, 0).toFixed(2)),
        pendentes: list,
      };
    }

    case 'status_monitor_xrs': {
      const cfg = await prisma.xrsMonitorConfig.findFirst().catch(() => null);
      const errosUltimaHora = await prisma.logXRS.count({
        where: { hasError: true, createdAt: { gte: new Date(Date.now() - 3600_000) } },
      }).catch(() => 0);
      const chamadasUltimaHora = await prisma.logXRS.count({
        where: { createdAt: { gte: new Date(Date.now() - 3600_000) } },
      }).catch(() => 0);
      return {
        monitorAtivo: cfg?.enabled ?? false,
        ultimoStatus: cfg?.lastStatus || 'UNKNOWN',
        ultimaVerificacao: cfg?.lastCheckAt || null,
        ultimoErro: cfg?.lastErrorAt || null,
        mensagemUltimoErro: cfg?.lastErrorMessage || null,
        ultimaRecuperacao: cfg?.lastRecoveryAt || null,
        chamadasXrsUltimaHora: chamadasUltimaHora,
        errosXrsUltimaHora: errosUltimaHora,
      };
    }

    case 'listar_usuarios_admin': {
      const users = await prisma.user.findMany({
        where: { role: { in: ['ADMIN', 'VENDEDOR_ADMIN', 'VENDEDOR'] } },
        orderBy: { createdAt: 'asc' },
        select: { name: true, email: true, role: true, status: true, createdAt: true, updatedAt: true },
      });
      return { total: users.length, usuarios: users };
    }

    case 'alterar_status_cupom': {
      const code = String(args.codigo || '').trim().toUpperCase();
      const status = String(args.status || '').toUpperCase();
      if (!['ACTIVE', 'PAUSED', 'CLOSED'].includes(status)) throw new Error('status deve ser ACTIVE, PAUSED ou CLOSED.');
      const coupon = await prisma.coupon.findUnique({ where: { code }, select: { id: true, status: true } });
      if (!coupon) return { sucesso: false, mensagem: `Cupom "${code}" não encontrado.` };
      await prisma.coupon.update({ where: { id: coupon.id }, data: { status }, select: { id: true } });
      await prisma.couponAuditLog.create({
        data: {
          couponId: coupon.id,
          userId: ctx.actorEmail,
          action: status === 'ACTIVE' ? 'ACTIVATED' : status === 'PAUSED' ? 'PAUSED' : 'CLOSED',
          oldData: { status: coupon.status, via: 'MCP', token: ctx.tokenName },
          newData: { status },
        },
      }).catch(() => {});
      return { sucesso: true, cupom: code, de: coupon.status, para: status };
    }

    case 'consultar_popups_checkout': {
      const block = await prisma.contentBlock.findUnique({ where: { key: CHECKOUT_POPUPS_BLOCK_KEY } });
      let items: CheckoutPopupItem[] = [];
      try { items = block?.value_ptBR ? JSON.parse(block.value_ptBR) : []; } catch {}
      return {
        total: items.length,
        popups: items.map((i) => ({
          id: i.id,
          titulo: i.title,
          categoria: i.category,
          quando: i.trigger,
          ativo: i.active,
          situacao: getPopupScheduleStatus(i),
          inicio: i.startAt,
          fim: i.endAt,
        })),
      };
    }

    case 'ativar_desativar_popup': {
      const id = String(args.id || '').trim();
      const block = await prisma.contentBlock.findUnique({ where: { key: CHECKOUT_POPUPS_BLOCK_KEY } });
      let items: CheckoutPopupItem[] = [];
      try { items = block?.value_ptBR ? JSON.parse(block.value_ptBR) : []; } catch {}
      const idx = items.findIndex((i) => i.id === id);
      if (idx === -1) return { sucesso: false, mensagem: `Popup "${id}" não encontrado.` };
      items[idx] = { ...items[idx], active: Boolean(args.ativo), updatedAt: new Date().toISOString() };
      await prisma.contentBlock.update({
        where: { key: CHECKOUT_POPUPS_BLOCK_KEY },
        data: { value_ptBR: JSON.stringify(items) },
      });
      return { sucesso: true, id, titulo: items[idx].title, ativo: items[idx].active, situacao: getPopupScheduleStatus(items[idx]) };
    }

    case 'consultar_termos_status': {
      const blocks = await prisma.contentBlock.findMany({
        where: { key: { in: TERMS_TYPES.map((t) => `terms_doc_${t}`) } },
      });
      return {
        documentos: TERMS_TYPES.map((t) => {
          const b = blocks.find((x) => x.key === `terms_doc_${t}`);
          if (!b) return { tipo: t, configurado: false };
          let v: any = {};
          try { v = JSON.parse(b.value_ptBR); } catch {}
          return {
            tipo: t,
            configurado: true,
            arquivoOuLink: v.fileName,
            atualizadoEm: v.updatedAt || b.updatedAt,
            enviadoPor: v.uploadedBy || 'desconhecido',
            sha256: v.sha256 || null,
            verificacao: evaluateStoredTerms(v),
          };
        }),
      };
    }

    case 'consultar_log_seguranca': {
      const horas = Math.min(720, Math.max(1, Number(args.horas) || 24));
      const limit = Math.min(300, Math.max(1, Number(args.limit) || 100));
      const where: any = { createdAt: { gte: new Date(Date.now() - horas * 3600_000) } };
      if (args.email) where.actorEmail = { contains: String(args.email).toLowerCase() };
      if (args.evento) where.event = String(args.evento).toUpperCase();
      const rows = await prisma.securityAuditLog.findMany({ where, orderBy: { createdAt: 'desc' }, take: limit });
      return {
        janelaHoras: horas,
        total: rows.length,
        eventos: rows.map((r) => ({
          quando: r.createdAt.toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo' }),
          email: r.actorEmail,
          evento: r.event,
          escopo: r.scope,
          ip: r.ipAddress,
          detalhes: r.metadata,
        })),
      };
    }

    case 'status_manutencao': {
      const cfg = await prisma.maintenanceConfig.findFirst({ orderBy: { updatedAt: 'desc' } }).catch(() => null);
      return cfg
        ? { ativo: cfg.isActive, redirecionaPara: cfg.redirectUrl, retornoPrevisto: cfg.returnDate, motivo: cfg.reason, atualizadoEm: cfg.updatedAt }
        : { ativo: false, mensagem: 'Modo manutenção nunca configurado.' };
    }

    default:
      throw new Error(`Ferramenta administrativa desconhecida: "${name}".`);
  }
}
