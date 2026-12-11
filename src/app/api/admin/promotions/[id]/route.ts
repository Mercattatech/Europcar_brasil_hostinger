import { NextResponse } from "next/server";
import { checkAdmin } from '@/lib/checkAdmin';
import prisma from "@/lib/prisma";
import { ensurePromotionRulesColumn } from "@/lib/promotions/ensurePromotionRulesColumn";
import { isForbiddenEtoCid, normalizePromotionRules } from "@/lib/promotions/poaPromotionEngine";
export const dynamic = 'force-dynamic';

export async function PUT(req: Request, { params }: { params: { id: string } }) {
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

    const promotion = await prisma.promotion.update({
      where: { id: params.id },
      data: {
        title: json.title,
        subtitle: json.subtitle,
        description: json.description,
        discountValue: discountVal,
        imageUrl: json.imageUrl,
        contractID: cleanCid,
        rulesJson: rules as any,
        startDate: json.startDate ? new Date(json.startDate) : null,
        endDate: json.endDate ? new Date(json.endDate) : null,
        isActive: json.isActive,
        status: json.status,
      },
    });

    return NextResponse.json({
      ...promotion,
      rules,
    });
  } catch (e: any) {
    console.error("Error updating promotion:", e);
    return new NextResponse("Internal server error", { status: 500 });
  }
}

export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  if (!(await checkAdmin())) {
    return new NextResponse("Unauthorized", { status: 403 });
  }

  try {
    await prisma.promotion.delete({ where: { id: params.id } });
    return new NextResponse(null, { status: 204 });
  } catch (e) {
    return new NextResponse("Internal server error", { status: 500 });
  }
}
