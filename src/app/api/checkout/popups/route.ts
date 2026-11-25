import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import {
  CHECKOUT_POPUPS_BLOCK_KEY,
  getPopupScheduleStatus,
  type CheckoutPopupItem,
} from '@/lib/checkoutPopups';

export const dynamic = 'force-dynamic';

const PRIORITY_ORDER: Record<string, number> = {
  security: 0,
  antifraud: 1,
  operational: 2,
  reward: 3,
};

/**
 * GET /api/checkout/popups
 * Rota pública consumida pelo /checkout e /pix-retry/[id].
 * Retorna apenas os popups ativos e dentro da janela agendada [startAt, endAt].
 */
export async function GET() {
  try {
    const block = await prisma.contentBlock.findUnique({
      where: { key: CHECKOUT_POPUPS_BLOCK_KEY },
    });

    if (!block?.value_ptBR) {
      return NextResponse.json(
        { items: [] },
        { headers: { 'Cache-Control': 'no-store, max-age=0' } }
      );
    }

    const parsed: CheckoutPopupItem[] = JSON.parse(block.value_ptBR);
    if (!Array.isArray(parsed)) {
      return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
    }

    const now = new Date();
    const liveItems = parsed
      .filter((item) => getPopupScheduleStatus(item, now) === 'LIVE')
      .sort((a, b) => (PRIORITY_ORDER[a.category] ?? 9) - (PRIORITY_ORDER[b.category] ?? 9));

    return NextResponse.json(
      { items: liveItems },
      { headers: { 'Cache-Control': 'no-store, max-age=0' } }
    );
  } catch (err: any) {
    console.error('[GET /api/checkout/popups] Erro:', err?.message);
    return NextResponse.json({ items: [] }, { headers: { 'Cache-Control': 'no-store, max-age=0' } });
  }
}
