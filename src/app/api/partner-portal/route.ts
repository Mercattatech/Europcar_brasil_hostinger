import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  createAndSendChallenge,
  getClientMeta,
  maskEmail,
  PARTNER_PORTAL_COOKIE,
  signPartnerPortalToken,
  verifyChallengeCode,
  verifyPartnerPortalCookie,
} from '@/lib/security/twoFactor';
import {
  ensureCouponColumns,
  readCouponDualOverrides,
  mergeCouponDualFields,
  readPartnerCommissionOverrides,
  mergePartnerCommissionFields,
} from '@/lib/coupon/ensureCouponColumns';

export const dynamic = 'force-dynamic';

// GET /api/partner-portal?token=xxx — Dashboard + dados do parceiro (exige 2FA por e-mail)
export async function GET(req: Request) {
  const { searchParams } = new URL(req.url);
  const token = searchParams.get('token');

  if (!token) {
    return NextResponse.json({ error: 'Token não fornecido' }, { status: 401 });
  }

  try {
    const caps = await ensureCouponColumns();
    const overrides = caps.hasCouponDualColumns ? {} : await readCouponDualOverrides();

    const partner = await prisma.partner.findUnique({
      where: { referralToken: token },
      include: {
        coupons: {
          where: { status: { in: ['ACTIVE', 'PAUSED', 'EXPIRED'] } },
          orderBy: { createdAt: 'desc' },
          select: {
            id: true, code: true, name: true, discountType: true, discountValue: true,
            status: true, currentUses: true, maxUses: true, createdAt: true,
            ...(caps.hasCouponDualColumns ? { nationalDiscountPercent: true, internationalDiscountPercent: true, requirePremiumForInternational: true } : {}),
          },
        },
      couponUsages: {
        orderBy: { usedAt: 'desc' },
        take: 50,
        select: {
          id: true, couponCodeSnapshot: true, originalValue: true, discountAmount: true,
          finalValue: true, commissionAmount: true, customerNamePartial: true, status: true, usedAt: true,
        },
      },
      commissions: {
        orderBy: { createdAt: 'desc' },
        take: 50,
        select: {
          id: true, amount: true, status: true, availableAt: true, paidAt: true, createdAt: true,
        },
      },
    },
  });

  if (!partner) {
    return NextResponse.json({ error: 'Parceiro não encontrado' }, { status: 404 });
  }

  if (partner.status !== 'ACTIVE') {
    return NextResponse.json({ error: 'Acesso desativado. Contate o administrador.' }, { status: 403 });
  }

  // Exige validação 2FA por e-mail antes de liberar dados financeiros/vendas do parceiro
  const isVerified = verifyPartnerPortalCookie(req.headers.get('cookie'), partner.id);
  if (!isVerified) {
    return NextResponse.json(
      {
        requires2FA: true,
        partnerName: partner.tradeName || partner.name,
        hasEmail: Boolean(partner.email),
        maskedEmail: partner.email ? maskEmail(partner.email) : null,
      },
      { status: 401 }
    );
  }

  const salesAgg = await prisma.couponUsage.aggregate({
    where: { partnerId: partner.id, status: { notIn: ['CANCELLED', 'REFUNDED'] } },
    _sum: { finalValue: true, discountAmount: true, commissionAmount: true },
    _count: true,
  });

  const commPaid = await prisma.commission.aggregate({
    where: { partnerId: partner.id, status: 'PAID' },
    _sum: { amount: true },
  });

  const commPending = await prisma.commission.aggregate({
    where: { partnerId: partner.id, status: { in: ['FORECAST', 'PENDING', 'RELEASED'] } },
    _sum: { amount: true },
  });

  const enrichedPartner = mergePartnerCommissionFields(
    partner,
    await readPartnerCommissionOverrides()
  );

  return NextResponse.json({
    partner: {
      name: enrichedPartner.name,
      tradeName: enrichedPartner.tradeName,
      type: enrichedPartner.type,
      email: enrichedPartner.email,
      commissionEnabled: enrichedPartner.commissionEnabled,
      commissionType: enrichedPartner.commissionType,
      commissionValue: enrichedPartner.commissionValue,
      nationalCommissionValue: enrichedPartner.nationalCommissionValue,
      internationalCommissionValue: enrichedPartner.internationalCommissionValue,
    },
    coupons: partner.coupons.map((c: any) => caps.hasCouponDualColumns ? c : mergeCouponDualFields(c, overrides)),
    sales: partner.couponUsages,
    commissions: partner.commissions,
    stats: {
      totalSales: salesAgg._count,
      revenue: salesAgg._sum.finalValue || 0,
      discount: salesAgg._sum.discountAmount || 0,
      commissionTotal: salesAgg._sum.commissionAmount || 0,
      commissionPaid: commPaid._sum.amount || 0,
      commissionPending: commPending._sum.amount || 0,
    },
  });
  } catch (err: any) {
    console.error('[GET /api/partner-portal] Erro:', err);
    return NextResponse.json({ error: err?.message || 'Erro ao carregar portal do parceiro.' }, { status: 500 });
  }
}

// POST /api/partner-portal — Solicita e valida código 2FA por e-mail do parceiro
export async function POST(req: Request) {
  try {
    const body = await req.json();
    const token = String(body.token || '').trim();
    const action = body.action === 'verify' ? 'verify' : 'request';

    if (!token) {
      return NextResponse.json({ error: 'Token inválido.' }, { status: 400 });
    }

    const partner = await prisma.partner.findUnique({
      where: { referralToken: token },
      select: { id: true, name: true, tradeName: true, email: true, status: true },
    });

    if (!partner || partner.status !== 'ACTIVE') {
      return NextResponse.json({ error: 'Parceiro não encontrado ou inativo.' }, { status: 403 });
    }

    if (!partner.email) {
      return NextResponse.json(
        { error: 'Este parceiro não possui e-mail cadastrado. Solicite a atualização ao administrador.' },
        { status: 400 }
      );
    }

    const { ipAddress, userAgent } = getClientMeta(req);
    const scope = `PARTNER:${partner.id}`;

    if (action === 'request') {
      const challenge = await createAndSendChallenge({
        email: partner.email,
        recipientName: partner.tradeName || partner.name,
        purpose: 'PARTNER_PORTAL',
        actionScope: scope,
        purposeLabel: 'Acesso ao Portal do Parceiro Europcar',
        ttlSeconds: 600,
        ipAddress,
        userAgent,
      });

      if (!challenge.ok) {
        return NextResponse.json({ error: challenge.error }, { status: challenge.status });
      }

      return NextResponse.json({
        ok: true,
        challengeId: challenge.challengeId,
        maskedEmail: challenge.maskedEmail,
      });
    }

    const challengeId = String(body.challengeId || '').trim();
    const code = String(body.code || '').trim();
    const verified = await verifyChallengeCode({
      challengeId,
      email: partner.email,
      code,
      expectedPurpose: 'PARTNER_PORTAL',
      expectedScope: scope,
      ipAddress,
      userAgent,
    });

    if (!verified.ok) {
      return NextResponse.json({ error: verified.error }, { status: verified.status });
    }

    const cookieVal = signPartnerPortalToken({ partnerId: partner.id, email: partner.email });
    const response = NextResponse.json({ ok: true });
    response.cookies.set(PARTNER_PORTAL_COOKIE, cookieVal, {
      httpOnly: true,
      sameSite: 'lax',
      secure: process.env.NODE_ENV === 'production',
      maxAge: 60 * 60 * 12,
      path: '/',
    });
    return response;
  } catch (err: any) {
    console.error('[PartnerPortal 2FA] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro interno na verificação.' }, { status: 500 });
  }
}
