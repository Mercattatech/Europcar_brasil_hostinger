import { NextResponse } from "next/server";
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from "@/lib/prisma";
import { ensurePromotionRulesColumn } from "@/lib/promotions/ensurePromotionRulesColumn";
import { isForbiddenEtoCid, normalizePromotionRules } from "@/lib/promotions/poaPromotionEngine";
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensurePromotionRulesColumn();
    const promotions = await prisma.promotion.findMany({
      orderBy: { createdAt: "desc" },
    });
    return NextResponse.json(
      promotions.map((p) => ({
        ...p,
        rules: normalizePromotionRules(p.rulesJson, { discountValue: p.discountValue, title: p.title }),
      }))
    );
  } catch (e) {
    console.error("Error listing promotions:", e);
    return new NextResponse("Internal server error", { status: 500 });
  }
}

export async function POST(req: Request) {
  if (!(await checkAdmin())) {
    return new NextResponse("Unauthorized", { status: 403 });
  }

  try {
    await ensurePromotionRulesColumn();
    const json = await req.json();
    const cleanCid = json.contractID ? String(json.contractID).trim() : null;

    if (cleanCid && isForbiddenEtoCid(cleanCid)) {
      return NextResponse.json(
        {
          error: `O Contract ID ${cleanCid} é exclusivo da tarifa ETO (Pagar Agora). Promoções de CID aceitam apenas contratos POA (Pagar no Balcão).`,
        },
        { status: 400 }
      );
    }

    const discountVal =
      json.discountValue !== undefined && json.discountValue !== null && json.discountValue !== ""
        ? Number(json.discountValue)
        : null;

    const rules = normalizePromotionRules(json.rules ?? json.rulesJson, {
      discountValue: discountVal,
      title: json.title,
    });

    const promotion = await prisma.promotion.create({
      data: {
        title: json.title,
        subtitle: json.subtitle || null,
        description: json.description,
        discountValue: discountVal,
        imageUrl: json.imageUrl || null,
        contractID: cleanCid,
        rulesJson: rules as any,
        startDate: json.startDate ? new Date(json.startDate) : null,
        endDate: json.endDate ? new Date(json.endDate) : null,
        isActive: json.isActive !== undefined ? json.isActive : true,
        status: json.status || "ACTIVE",
      },
    });

    return NextResponse.json({
      ...promotion,
      rules,
    });
  } catch (e: any) {
    console.error("Error creating promotion:", e);
    return new NextResponse("Internal server error", { status: 500 });
  }
}
