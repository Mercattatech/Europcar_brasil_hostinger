import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import {
  ensureCouponColumns,
  COUPON_LEGACY_SELECT,
  COUPON_USAGE_LEGACY_SELECT,
  COUPON_DUAL_OVERRIDES_KEY,
  readCouponDualOverrides,
  saveCouponDualOverride,
  mergeCouponDualFields,
  readPartnerCommissionOverrides,
  mergePartnerCommissionFields,
} from '@/lib/coupon/ensureCouponColumns';
export const dynamic = 'force-dynamic';

// GET /api/coupons/[id] — Detalhe completo do cupom
export async function GET(_req: Request, { params }: { params: { id: string } }) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const caps = await ensureCouponColumns();
    const overrides = caps.hasCouponDualColumns ? {} : await readCouponDualOverrides();

    const rawCoupon: any =
      caps.hasCouponDualColumns && caps.hasUsageDualColumns
        ? await prisma.coupon.findUnique({
            where: { id: params.id },
            include: {
              partner: true,
              usages: { orderBy: { usedAt: 'desc' }, take: 50 },
              auditLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
              _count: { select: { usages: true, commissions: true } },
            },
          })
        : await prisma.coupon.findUnique({
            where: { id: params.id },
            select: {
              ...(caps.hasCouponDualColumns
                ? {
                    ...COUPON_LEGACY_SELECT,
                    nationalDiscountPercent: true,
                    internationalDiscountPercent: true,
                    requirePremiumForInternational: true,
                    applyOnlyToBaseRate: true,
                  }
                : COUPON_LEGACY_SELECT),
              partner: true,
              usages: {
                select: caps.hasUsageDualColumns
                  ? {
                      ...COUPON_USAGE_LEGACY_SELECT,
                      scopeSnapshot: true,
                      baseRateValue: true,
                      appliedPercent: true,
                      premiumTariffApplied: true,
                    }
                  : COUPON_USAGE_LEGACY_SELECT,
                orderBy: { usedAt: 'desc' },
                take: 50,
              },
              auditLogs: { orderBy: { createdAt: 'desc' }, take: 50 },
              _count: { select: { usages: true, commissions: true } },
            },
          });

    if (!rawCoupon) {
      return NextResponse.json({ error: 'Cupom não encontrado' }, { status: 404 });
    }

    const coupon = caps.hasCouponDualColumns ? rawCoupon : mergeCouponDualFields(rawCoupon, overrides);
    if (coupon.partner) {
      coupon.partner = mergePartnerCommissionFields(
        coupon.partner,
        await readPartnerCommissionOverrides()
      );
    }

    // Agregar estatísticas
    const agg = await prisma.couponUsage.aggregate({
      where: { couponId: coupon.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
      _sum: { originalValue: true, discountAmount: true, finalValue: true, commissionAmount: true },
      _avg: { finalValue: true },
    });

    return NextResponse.json({
      ...coupon,
      stats: {
        totalUses: coupon._count?.usages ?? 0,
        revenue: agg._sum.finalValue || 0,
        discount: agg._sum.discountAmount || 0,
        commission: agg._sum.commissionAmount || 0,
        ticketMedio: agg._avg.finalValue || 0,
      },
    });
  } catch (err: any) {
    console.error('[GET /api/coupons/[id]] Erro:', err);
    return NextResponse.json({ error: err?.message || 'Erro ao carregar cupom.' }, { status: 500 });
  }
}

// PUT /api/coupons/[id] — Editar cupom
export async function PUT(req: Request, { params }: { params: { id: string } }) {
  const stepUpErr = await requireStepUp2FA(req, 'COMMERCIAL_WRITE', `Edição de cupom ${params.id}`);
  if (stepUpErr) return stepUpErr;

  const caps = await ensureCouponColumns();

  try {
    const body = await req.json();
    const overrides = caps.hasCouponDualColumns ? {} : await readCouponDualOverrides();
    const rawOld: any = caps.hasCouponDualColumns
      ? await prisma.coupon.findUnique({ where: { id: params.id } })
      : await prisma.coupon.findUnique({ where: { id: params.id }, select: COUPON_LEGACY_SELECT });
    if (!rawOld) return NextResponse.json({ error: 'Cupom não encontrado' }, { status: 404 });

    const old = caps.hasCouponDualColumns ? rawOld : mergeCouponDualFields(rawOld, overrides);

    // Se mudou o código, verificar unicidade
    if (body.code && body.code.toUpperCase().trim() !== old.code) {
      const exists = await prisma.coupon.findUnique({
        where: { code: body.code.toUpperCase().trim() },
        select: { id: true },
      });
      if (exists) return NextResponse.json({ error: `Código "${body.code}" já existe.` }, { status: 409 });
    }

    const parseOptFloat = (v: any) => {
      if (v === undefined || v === null || v === '') return null;
      const n = parseFloat(String(v));
      return Number.isFinite(n) && n >= 0 ? n : null;
    };

    const nextNat = body.nationalDiscountPercent !== undefined ? parseOptFloat(body.nationalDiscountPercent) : old.nationalDiscountPercent;
    const nextIntl = body.internationalDiscountPercent !== undefined ? parseOptFloat(body.internationalDiscountPercent) : old.internationalDiscountPercent;
    const nextLegacy = body.discountValue !== undefined ? parseOptFloat(body.discountValue) : old.discountValue;
    const syncLegacyValue =
      body.nationalDiscountPercent !== undefined || body.internationalDiscountPercent !== undefined
        ? (nextIntl ?? nextNat ?? nextLegacy)
        : nextLegacy;
    const nextReqPremium =
      body.requirePremiumForInternational !== undefined
        ? Boolean(body.requirePremiumForInternational)
        : old.requirePremiumForInternational !== false;
    const nextBaseOnly =
      body.applyOnlyToBaseRate !== undefined
        ? Boolean(body.applyOnlyToBaseRate)
        : old.applyOnlyToBaseRate !== false;

    const updateData: any = {
      ...(body.code && { code: body.code.toUpperCase().trim() }),
      ...(body.name !== undefined && { name: body.name }),
      ...(body.description !== undefined && { description: body.description }),
      ...(body.couponType && { couponType: body.couponType }),
      ...(body.discountType && { discountType: body.discountType }),
      ...(syncLegacyValue !== undefined && { discountValue: syncLegacyValue }),
      ...(body.maxDiscount !== undefined && { maxDiscount: body.maxDiscount ? parseFloat(body.maxDiscount) : null }),
      ...(body.minimumOrderValue !== undefined && { minimumOrderValue: body.minimumOrderValue ? parseFloat(body.minimumOrderValue) : null }),
      ...(body.stackable !== undefined && { stackable: body.stackable }),
      ...(body.allowedCategories !== undefined && { allowedCategories: body.allowedCategories }),
      ...(body.excludedCategories !== undefined && { excludedCategories: body.excludedCategories }),
      ...(body.startsAt !== undefined && { startsAt: body.startsAt ? new Date(body.startsAt) : null }),
      ...(body.expiresAt !== undefined && { expiresAt: body.expiresAt ? new Date(body.expiresAt) : null, hasExpiration: !!body.expiresAt }),
      ...(body.maxUses !== undefined && { maxUses: body.maxUses ? parseInt(body.maxUses) : null }),
      ...(body.maxUsesPerCustomer !== undefined && { maxUsesPerCustomer: body.maxUsesPerCustomer ? parseInt(body.maxUsesPerCustomer) : null }),
      ...(body.maxUsesPerDay !== undefined && { maxUsesPerDay: body.maxUsesPerDay ? parseInt(body.maxUsesPerDay) : null }),
      ...(body.maxUsesPerMonth !== undefined && { maxUsesPerMonth: body.maxUsesPerMonth ? parseInt(body.maxUsesPerMonth) : null }),
      ...(body.status && { status: body.status }),
      ...(body.partnerId !== undefined && { partnerId: body.partnerId || null }),
      ...(body.campaign !== undefined && { campaign: body.campaign }),
      ...(body.requiresApproval !== undefined && { requiresApproval: body.requiresApproval }),
    };

    if (caps.hasCouponDualColumns) {
      if (body.nationalDiscountPercent !== undefined) updateData.nationalDiscountPercent = nextNat;
      if (body.internationalDiscountPercent !== undefined) updateData.internationalDiscountPercent = nextIntl;
      if (body.requirePremiumForInternational !== undefined) updateData.requirePremiumForInternational = nextReqPremium;
      if (body.applyOnlyToBaseRate !== undefined) updateData.applyOnlyToBaseRate = nextBaseOnly;
    }

    const updatedRaw: any = caps.hasCouponDualColumns
      ? await prisma.coupon.update({ where: { id: params.id }, data: updateData, include: { partner: true } })
      : await prisma.coupon.update({
          where: { id: params.id },
          data: updateData,
          select: { ...COUPON_LEGACY_SELECT, partner: true },
        });

    if (
      !caps.hasCouponDualColumns ||
      body.nationalDiscountPercent !== undefined ||
      body.internationalDiscountPercent !== undefined ||
      body.requirePremiumForInternational !== undefined ||
      body.applyOnlyToBaseRate !== undefined
    ) {
      await saveCouponDualOverride(updatedRaw.id, updatedRaw.code, {
        code: updatedRaw.code,
        nationalDiscountPercent: nextNat,
        internationalDiscountPercent: nextIntl,
        requirePremiumForInternational: nextReqPremium,
        applyOnlyToBaseRate: nextBaseOnly,
      });
    }

    const updated = caps.hasCouponDualColumns
      ? updatedRaw
      : mergeCouponDualFields(updatedRaw, {
          [updatedRaw.id]: {
            code: updatedRaw.code,
            nationalDiscountPercent: nextNat,
            internationalDiscountPercent: nextIntl,
            requirePremiumForInternational: nextReqPremium,
            applyOnlyToBaseRate: nextBaseOnly,
          },
        });

    // Auditoria
    await prisma.couponAuditLog.create({
      data: {
        couponId: params.id,
        userId: body.userId || null,
        action: body.status && body.status !== old.status
          ? body.status === 'ACTIVE' ? 'ACTIVATED'
            : body.status === 'PAUSED' ? 'PAUSED'
            : body.status === 'CLOSED' ? 'CLOSED'
            : 'UPDATED'
          : 'UPDATED',
        oldData: old as any,
        newData: updated as any,
      },
    });

    return NextResponse.json(updated);
  } catch (err: any) {
    console.error('[PUT /api/coupons/[id]] Erro:', err);
    return NextResponse.json({ error: err.message }, { status: 500 });
  }
}

// DELETE /api/coupons/[id] — Encerrar (CLOSED) ou Excluir definitivamente (?permanent=true)
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const permanent = new URL(req.url).searchParams.get('permanent') === 'true';
  const stepUpErr = await requireStepUp2FA(
    req,
    'COMMERCIAL_WRITE',
    permanent ? `Exclusão definitiva de cupom ${params.id}` : `Encerramento de cupom ${params.id}`
  );
  if (stepUpErr) return stepUpErr;

  try {
    const coupon = await prisma.coupon.findUnique({
      where: { id: params.id },
      select: { id: true, status: true },
    });
    if (!coupon) return NextResponse.json({ error: 'Cupom não encontrado' }, { status: 404 });

    if (permanent) {
      await prisma.$transaction(async (tx) => {
        await tx.couponAuditLog.deleteMany({ where: { couponId: params.id } });
        await tx.referralEvent.deleteMany({ where: { couponId: params.id } });
        await tx.commission.deleteMany({ where: { couponId: params.id } });
        await tx.couponUsage.deleteMany({ where: { couponId: params.id } });
        await tx.coupon.delete({ where: { id: params.id }, select: { id: true } });
      });

      try {
        const overrides = await readCouponDualOverrides();
        if (overrides[params.id]) {
          const next = { ...overrides };
          delete next[params.id];
          await prisma.contentBlock.upsert({
            where: { key: COUPON_DUAL_OVERRIDES_KEY },
            update: { value_ptBR: JSON.stringify(next) },
            create: { key: COUPON_DUAL_OVERRIDES_KEY, value_ptBR: JSON.stringify(next) },
          });
        }
      } catch { /* non-fatal */ }

      return NextResponse.json({ ok: true, deleted: true });
    }

    await prisma.coupon.update({
      where: { id: params.id },
      data: { status: 'CLOSED' },
      select: { id: true },
    });

    await prisma.couponAuditLog.create({
      data: {
        couponId: params.id,
        action: 'CLOSED',
        oldData: { status: coupon.status },
        newData: { status: 'CLOSED' },
      },
    });

    return NextResponse.json({ ok: true });
  } catch (err: any) {
    console.error('[DELETE /api/coupons/[id]] Erro:', err);
    return NextResponse.json({ error: err?.message || 'Erro ao excluir cupom.' }, { status: 500 });
  }
}
