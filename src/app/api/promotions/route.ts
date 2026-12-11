import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { ensurePromotionRulesColumn } from "@/lib/promotions/ensurePromotionRulesColumn";
import { isPromotionWithinValidity, normalizePromotionRules } from "@/lib/promotions/poaPromotionEngine";
export const dynamic = 'force-dynamic';

// GET /api/promotions - Public API for active promotions
export async function GET() {
  try {
    await ensurePromotionRulesColumn();
    const now = new Date();

    const promotions = await prisma.promotion.findMany({
      where: {
        isActive: true,
        status: "ACTIVE",
      },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        title: true,
        subtitle: true,
        description: true,
        discountValue: true,
        imageUrl: true,
        contractID: true,
        rulesJson: true,
        startDate: true,
        endDate: true,
        isActive: true,
        status: true,
      },
    });

    const validPromotions = promotions.filter((p) => isPromotionWithinValidity(p, now));

    return NextResponse.json(
      validPromotions.map((p) => ({
        ...p,
        rules: normalizePromotionRules(p.rulesJson, { discountValue: p.discountValue, title: p.title }),
      }))
    );
  } catch (e: any) {
    console.error("Error fetching public promotions:", e);
    return NextResponse.json({ error: "Erro ao carregar promoções" }, { status: 500 });
  }
}
