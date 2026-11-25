import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import {
  buildInitialSeededPopups,
  CHECKOUT_POPUP_TEMPLATES,
  CHECKOUT_POPUPS_BLOCK_KEY,
  sanitizePopupInput,
  type CheckoutPopupItem,
} from '@/lib/checkoutPopups';

export const dynamic = 'force-dynamic';

async function loadStoredPopups(): Promise<CheckoutPopupItem[]> {
  const block = await prisma.contentBlock.findUnique({
    where: { key: CHECKOUT_POPUPS_BLOCK_KEY },
  });

  if (!block) {
    const seeded = buildInitialSeededPopups();
    await prisma.contentBlock.create({
      data: {
        key: CHECKOUT_POPUPS_BLOCK_KEY,
        value_ptBR: JSON.stringify(seeded),
      },
    }).catch(() => {});
    return seeded;
  }

  try {
    const parsed = JSON.parse(block.value_ptBR);
    if (Array.isArray(parsed)) return parsed;
  } catch {}
  return [];
}

async function saveStoredPopups(items: CheckoutPopupItem[]): Promise<void> {
  await prisma.contentBlock.upsert({
    where: { key: CHECKOUT_POPUPS_BLOCK_KEY },
    update: { value_ptBR: JSON.stringify(items) },
    create: { key: CHECKOUT_POPUPS_BLOCK_KEY, value_ptBR: JSON.stringify(items) },
  });
}

// GET /api/admin/checkout-popups — Lista todos os popups + templates disponíveis
export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  try {
    const items = await loadStoredPopups();
    return NextResponse.json({
      items,
      templates: CHECKOUT_POPUP_TEMPLATES,
    });
  } catch (err: any) {
    console.error('[GET /api/admin/checkout-popups] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro ao carregar popups.' }, { status: 500 });
  }
}

// POST /api/admin/checkout-popups — Cria novo popup (protegido por Step-Up 2FA)
export async function POST(req: Request) {
  const stepUpErr = await requireStepUp2FA(req, 'SITE_POPUP_WRITE', 'Criação de popup do checkout');
  if (stepUpErr) return stepUpErr;

  try {
    const body = await req.json();
    if (!body?.title || !String(body.title).trim()) {
      return NextResponse.json({ error: 'O título do popup é obrigatório.' }, { status: 400 });
    }

    const items = await loadStoredPopups();
    const created = sanitizePopupInput({ ...body, id: undefined });

    if (created.startAt && created.endAt && new Date(created.startAt) >= new Date(created.endAt)) {
      return NextResponse.json(
        { error: 'A data/hora de fim deve ser posterior à data/hora de início.' },
        { status: 400 }
      );
    }

    const next = [created, ...items];
    await saveStoredPopups(next);

    return NextResponse.json({ success: true, item: created, items: next });
  } catch (err: any) {
    console.error('[POST /api/admin/checkout-popups] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro ao criar popup.' }, { status: 500 });
  }
}

// PUT /api/admin/checkout-popups — Edita / agenda / ativa / desativa um popup existente
export async function PUT(req: Request) {
  const stepUpErr = await requireStepUp2FA(req, 'SITE_POPUP_WRITE', 'Edição/agendamento de popup do checkout');
  if (stepUpErr) return stepUpErr;

  try {
    const body = await req.json();
    const id = String(body?.id || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do popup é obrigatório.' }, { status: 400 });
    }

    const items = await loadStoredPopups();
    const idx = items.findIndex((i) => i.id === id);
    if (idx === -1) {
      return NextResponse.json({ error: 'Popup não encontrado.' }, { status: 404 });
    }

    const updated = sanitizePopupInput(body, items[idx]);
    if (updated.startAt && updated.endAt && new Date(updated.startAt) >= new Date(updated.endAt)) {
      return NextResponse.json(
        { error: 'A data/hora de fim deve ser posterior à data/hora de início.' },
        { status: 400 }
      );
    }

    const next = [...items];
    next[idx] = updated;
    await saveStoredPopups(next);

    return NextResponse.json({ success: true, item: updated, items: next });
  } catch (err: any) {
    console.error('[PUT /api/admin/checkout-popups] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro ao atualizar popup.' }, { status: 500 });
  }
}

// DELETE /api/admin/checkout-popups?id=xxx — Exclui um popup
export async function DELETE(req: Request) {
  const stepUpErr = await requireStepUp2FA(req, 'SITE_POPUP_WRITE', 'Exclusão de popup do checkout');
  if (stepUpErr) return stepUpErr;

  try {
    const { searchParams } = new URL(req.url);
    const id = String(searchParams.get('id') || '').trim();
    if (!id) {
      return NextResponse.json({ error: 'ID do popup é obrigatório.' }, { status: 400 });
    }

    const items = await loadStoredPopups();
    const next = items.filter((i) => i.id !== id);
    await saveStoredPopups(next);

    return NextResponse.json({ success: true, items: next });
  } catch (err: any) {
    console.error('[DELETE /api/admin/checkout-popups] Erro:', err?.message);
    return NextResponse.json({ error: 'Erro ao excluir popup.' }, { status: 500 });
  }
}
