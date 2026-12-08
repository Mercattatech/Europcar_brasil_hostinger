import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import {
  ensureCouponColumns,
  COUPON_LEGACY_SELECT,
  COUPON_USAGE_LEGACY_SELECT,
  readCouponDualOverrides,
  mergeCouponDualFields,
} from '@/lib/coupon/ensureCouponColumns';
export const dynamic = 'force-dynamic';

// GET /api/coupons/reports?type=coupons|partners|sales|commissions&format=json|csv&from=&to=&couponId=&partnerId=&partnerType=
export async function GET(req: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const { searchParams } = new URL(req.url);
    const type = searchParams.get('type') || 'coupons';
    const format = searchParams.get('format') || 'json';
    const from = searchParams.get('from');
    const to = searchParams.get('to');
    const couponId = searchParams.get('couponId');
    const partnerId = searchParams.get('partnerId');
    const partnerType = searchParams.get('partnerType');
    const statusFilter = searchParams.get('status');

    const dateFilter: any = {};
    if (from) {
      dateFilter.gte = /^\d{4}-\d{2}-\d{2}$/.test(from)
        ? new Date(`${from}T00:00:00-03:00`)
        : new Date(from);
    }
    if (to) {
      dateFilter.lte = /^\d{4}-\d{2}-\d{2}$/.test(to)
        ? new Date(`${to}T23:59:59.999-03:00`)
        : new Date(to);
    }
    const hasDate = Boolean(from || to);

    let data: any[] = [];
    let csvHeaders = '';
    let summary: any = {};
    let csvSummaryRows: string[] = [];

    const caps = await ensureCouponColumns();
    const overrides = caps.hasCouponDualColumns ? {} : await readCouponDualOverrides();

    switch (type) {
      case 'coupons': {
        const couponWhere: any = {};
        if (hasDate) couponWhere.createdAt = dateFilter;
        if (couponId && couponId !== 'ALL') couponWhere.id = couponId;
        if (partnerId && partnerId !== 'ALL') couponWhere.partnerId = partnerId;
        if (partnerType && partnerType !== 'ALL') couponWhere.partner = { type: partnerType };
        if (statusFilter && statusFilter !== 'ALL') couponWhere.status = statusFilter;

        const rawCoupons: any[] = caps.hasCouponDualColumns
          ? await prisma.coupon.findMany({
              where: couponWhere,
              include: {
                partner: { select: { name: true, type: true } },
                _count: { select: { usages: true } },
              },
              orderBy: { createdAt: 'desc' },
            })
          : (
              await prisma.coupon.findMany({
                where: couponWhere,
                select: {
                  ...COUPON_LEGACY_SELECT,
                  partner: { select: { name: true, type: true } },
                  _count: { select: { usages: true } },
                },
                orderBy: { createdAt: 'desc' },
              })
            ).map((c) => mergeCouponDualFields(c, overrides));

        data = rawCoupons.map((c) => {
          const hasDual = c.nationalDiscountPercent != null || c.internationalDiscountPercent != null;
          const descStr =
            c.discountType === 'PERCENTAGE'
              ? hasDual
                ? `BR ${c.nationalDiscountPercent ?? 0}% | EXT ${c.internationalDiscountPercent ?? 0}%`
                : `${c.discountValue ?? 0}%`
              : c.discountType === 'FIXED_VALUE'
                ? `R$${c.discountValue}`
                : '100%';
          return {
            Codigo: c.code,
            Nome: c.name,
            Tipo: c.couponType,
            Desconto: descStr,
            Parceiro: c.partner?.name || '',
            Campanha: c.campaign || '',
            Usos: c._count.usages,
            LimiteUsos: c.maxUses || 'Ilimitado',
            Status: c.status,
            CriadoEm: c.createdAt.toISOString(),
          };
        });
        csvHeaders = 'Codigo,Nome,Tipo,Desconto,Parceiro,Campanha,Usos,LimiteUsos,Status,CriadoEm';

        const totalUsages = rawCoupons.reduce((s, c) => s + c._count.usages, 0);
        const activeCoupons = rawCoupons.filter((c) => c.status === 'ACTIVE').length;
        summary = {
          totalCoupons: rawCoupons.length,
          activeCoupons,
          totalUsages,
        };
        csvSummaryRows = [
          `\nTOTAL DE CUPONS,,,,,,${totalUsages},,,`,
          `CUPONS ATIVOS: ${activeCoupons} de ${rawCoupons.length},,,,,,,,,`,
        ];
        break;
      }

      case 'partners': {
        const partnerWhere: any = {};
        if (hasDate) partnerWhere.createdAt = dateFilter;
        if (partnerId && partnerId !== 'ALL') partnerWhere.id = partnerId;
        if (partnerType && partnerType !== 'ALL') partnerWhere.type = partnerType;
        if (couponId && couponId !== 'ALL') {
          partnerWhere.coupons = { some: { id: couponId } };
        }

        const partners = await prisma.partner.findMany({
          where: partnerWhere,
          include: { _count: { select: { coupons: true, couponUsages: true } } },
          orderBy: { createdAt: 'desc' },
        });
        const enriched = await Promise.all(
          partners.map(async (p) => {
            const aggWhere: any = { partnerId: p.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } };
            if (couponId && couponId !== 'ALL') aggWhere.couponId = couponId;
            if (hasDate) aggWhere.usedAt = dateFilter;
            const agg = await prisma.couponUsage.aggregate({
              where: aggWhere,
              _sum: { finalValue: true, commissionAmount: true },
              _count: true,
            });
            return {
              Nome: p.name,
              Tipo: p.type,
              Email: p.email || '',
              WhatsApp: p.whatsapp || '',
              Cupons: p._count.coupons,
              Vendas: hasDate || (couponId && couponId !== 'ALL') ? agg._count : p._count.couponUsages,
              Receita: (agg._sum.finalValue || 0).toFixed(2),
              Comissao: (agg._sum.commissionAmount || 0).toFixed(2),
              Status: p.status,
              CriadoEm: p.createdAt.toISOString(),
            };
          })
        );
        data = enriched;
        csvHeaders = 'Nome,Tipo,Email,WhatsApp,Cupons,Vendas,Receita,Comissao,Status,CriadoEm';

        const totalVendas = enriched.reduce((s, p) => s + p.Vendas, 0);
        const totalReceita = enriched.reduce((s, p) => s + parseFloat(p.Receita), 0);
        const totalComissao = enriched.reduce((s, p) => s + parseFloat(p.Comissao), 0);
        summary = {
          totalPartners: enriched.length,
          totalVendas,
          totalReceita,
          totalComissao,
        };
        csvSummaryRows = [
          `\nTOTAL DE PARCEIROS (${enriched.length}),,,,,${totalVendas},${totalReceita.toFixed(2)},${totalComissao.toFixed(2)},,`,
        ];
        break;
      }

      case 'sales': {
        const salesWhere: any = {};
        if (hasDate) salesWhere.usedAt = dateFilter;
        if (couponId && couponId !== 'ALL') salesWhere.couponId = couponId;
        if (partnerId && partnerId !== 'ALL') salesWhere.partnerId = partnerId;
        if (partnerType && partnerType !== 'ALL') salesWhere.partner = { type: partnerType };
        if (statusFilter && statusFilter !== 'ALL') salesWhere.status = statusFilter;

        const usages = await prisma.couponUsage.findMany({
          where: salesWhere,
          select: {
            ...COUPON_USAGE_LEGACY_SELECT,
            coupon: { select: { code: true, name: true } },
            partner: { select: { name: true, type: true } },
          },
          orderBy: { usedAt: 'desc' },
        });
        data = usages.map((u) => ({
          Data: u.usedAt.toISOString(),
          Cupom: u.couponCodeSnapshot,
          Parceiro: u.partner?.name || '',
          Reserva: u.resNumber || '',
          ValorOriginal: u.originalValue.toFixed(2),
          Desconto: u.discountAmount.toFixed(2),
          ValorFinal: u.finalValue.toFixed(2),
          Comissao: (u.commissionAmount || 0).toFixed(2),
          Status: u.status,
        }));
        csvHeaders = 'Data,Cupom,Parceiro,Reserva,ValorOriginal,Desconto,ValorFinal,Comissao,Status';

        const activeUsages = usages.filter((u) => u.status !== 'CANCELLED' && u.status !== 'REFUNDED');
        const cancelledUsages = usages.filter((u) => u.status === 'CANCELLED' || u.status === 'REFUNDED');

        const sumOriginal = activeUsages.reduce((s, u) => s + (u.originalValue || 0), 0);
        const sumDesconto = activeUsages.reduce((s, u) => s + (u.discountAmount || 0), 0);
        const sumFinal = activeUsages.reduce((s, u) => s + (u.finalValue || 0), 0);
        const sumComissao = activeUsages.reduce((s, u) => s + (u.commissionAmount || 0), 0);

        const sumCancelledOriginal = cancelledUsages.reduce((s, u) => s + (u.originalValue || 0), 0);
        const sumCancelledFinal = cancelledUsages.reduce((s, u) => s + (u.finalValue || 0), 0);

        summary = {
          totalUsages: usages.length,
          activeUsages: activeUsages.length,
          cancelledUsages: cancelledUsages.length,
          sumOriginal,
          sumDesconto,
          sumFinal,
          sumComissao,
          sumCancelledOriginal,
          sumCancelledFinal,
        };

        csvSummaryRows = [
          `\nTOTAL ATIVO (${activeUsages.length} vendas),,,,${sumOriginal.toFixed(2)},${sumDesconto.toFixed(2)},${sumFinal.toFixed(2)},${sumComissao.toFixed(2)},ATIVAS (EXCLUI CANCELADAS)`,
        ];
        if (cancelledUsages.length > 0) {
          csvSummaryRows.push(
            `TOTAL CANCELADO (${cancelledUsages.length} vendas),,,,${sumCancelledOriginal.toFixed(2)},,${sumCancelledFinal.toFixed(2)},,CANCELADAS (NÃO SOMADO)`
          );
        }
        break;
      }

      case 'commissions': {
        const commWhere: any = {};
        if (hasDate) commWhere.createdAt = dateFilter;
        if (couponId && couponId !== 'ALL') commWhere.couponId = couponId;
        if (partnerId && partnerId !== 'ALL') commWhere.partnerId = partnerId;
        if (partnerType && partnerType !== 'ALL') commWhere.partner = { type: partnerType };
        if (statusFilter && statusFilter !== 'ALL') commWhere.status = statusFilter;

        const comms = await prisma.commission.findMany({
          where: commWhere,
          include: {
            partner: { select: { name: true, type: true } },
            coupon: { select: { code: true } },
            couponUsage: { select: { resNumber: true } },
          },
          orderBy: { createdAt: 'desc' },
        });
        data = comms.map((c) => ({
          Data: c.createdAt.toISOString(),
          Parceiro: c.partner.name,
          Cupom: c.coupon?.code || '',
          Reserva: c.couponUsage?.resNumber || '',
          Valor: c.amount.toFixed(2),
          Status: c.status,
          Liberacao: c.availableAt?.toISOString() || '',
          Pagamento: c.paidAt?.toISOString() || '',
          Referencia: c.paymentReference || '',
        }));
        csvHeaders = 'Data,Parceiro,Cupom,Reserva,Valor,Status,Liberacao,Pagamento,Referencia';

        const activeComms = comms.filter((c) => c.status !== 'CANCELLED' && c.status !== 'REFUNDED');
        const cancelledComms = comms.filter((c) => c.status === 'CANCELLED' || c.status === 'REFUNDED');
        const paidComms = comms.filter((c) => c.status === 'PAID');
        const pendingComms = comms.filter((c) =>
          ['FORECAST', 'PENDING', 'RELEASED', 'AVAILABLE'].includes(c.status)
        );

        const sumTotal = activeComms.reduce((s, c) => s + (c.amount || 0), 0);
        const sumPaid = paidComms.reduce((s, c) => s + (c.amount || 0), 0);
        const sumPending = pendingComms.reduce((s, c) => s + (c.amount || 0), 0);
        const sumCancelled = cancelledComms.reduce((s, c) => s + (c.amount || 0), 0);

        summary = {
          totalComms: comms.length,
          activeComms: activeComms.length,
          cancelledComms: cancelledComms.length,
          sumTotal,
          sumPaid,
          sumPending,
          sumCancelled,
        };

        csvSummaryRows = [
          `\nTOTAL ATIVO (${activeComms.length} comissões),,,,${sumTotal.toFixed(2)},ATIVAS,,,`,
          `TOTAL PAGO (${paidComms.length}),,,,${sumPaid.toFixed(2)},PAGO,,,`,
          `TOTAL PENDENTE/PREVISTO (${pendingComms.length}),,,,${sumPending.toFixed(2)},PENDENTE,,,`,
        ];
        if (cancelledComms.length > 0) {
          csvSummaryRows.push(
            `TOTAL CANCELADO (${cancelledComms.length}),,,,${sumCancelled.toFixed(2)},CANCELADO,,,`
          );
        }
        break;
      }

      default:
        return NextResponse.json({ error: 'Tipo inválido' }, { status: 400 });
    }

    // Retornar CSV
    if (format === 'csv') {
      const csvRows = data.map((row) =>
        Object.values(row)
          .map((v) => `"${String(v).replace(/"/g, '""')}"`)
          .join(',')
      );
      const csvContent = [csvHeaders, ...csvRows, ...csvSummaryRows].join('\n');
      const bom = '\uFEFF'; // UTF-8 BOM para Excel

      return new Response(bom + csvContent, {
        headers: {
          'Content-Type': 'text/csv; charset=utf-8',
          'Content-Disposition': `attachment; filename="relatorio_${type}_${new Date().toISOString().split('T')[0]}.csv"`,
        },
      });
    }

    return NextResponse.json({ data, summary, total: data.length });
  } catch (err: any) {
    console.error('[GET /api/coupons/reports] Erro:', err);
    return NextResponse.json(
      { error: err?.message || 'Erro ao gerar relatório.' },
      { status: 500 }
    );
  }
}
