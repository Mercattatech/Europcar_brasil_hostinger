import { NextResponse } from 'next/server';
import prisma from '@/lib/prisma';
import { requireStepUp2FA } from '@/lib/security/twoFactor';
import { invalidateAllComissoesCaches } from '@/lib/commissions/commissionsCache';
import {
  ALL_MARGIN_KEYS,
  buildMarginAdminResponse,
  getMarginKeysForScope,
  normalizeMarginScope,
  parseMarginBlocksToMap,
} from '@/lib/europcar/marginConfig';

export const dynamic = 'force-dynamic';
const NO_STORE = { 'Cache-Control': 'no-store, max-age=0' };

async function loadMarginBlockMap(): Promise<Map<string, number>> {
  const blocks = await prisma.contentBlock.findMany({
    where: { key: { in: ALL_MARGIN_KEYS } },
  });
  return parseMarginBlocksToMap(blocks);
}

export async function GET(request: Request) {
  try {
    const { searchParams } = new URL(request.url);
    const requestedCountry = (searchParams.get('country') || '').trim();
    const requestedStation = (searchParams.get('station') || '').trim();
    const blockMap = await loadMarginBlockMap();
    return NextResponse.json(
      buildMarginAdminResponse(blockMap, requestedCountry, requestedStation),
      { headers: NO_STORE }
    );
  } catch (error: any) {
    console.error('[margin] DB error, margem indisponível:', error.message);
    return NextResponse.json({ error: 'Margem indisponível' }, { status: 503, headers: NO_STORE });
  }
}

async function performReset(rawScope: string | null | undefined, resetScope: 'all' | 'eto' | 'zero') {
  const scope = normalizeMarginScope(rawScope);
  if (!scope || scope === 'GLOBAL') {
    return NextResponse.json(
      { error: 'Reset só pode ser aplicado a Corporativos ou a um dos 9 países corporativos.' },
      { status: 400 }
    );
  }
  const { marginKey, zeroMarginKey } = getMarginKeysForScope(scope);
  const keysToDelete =
    resetScope === 'eto'
      ? [marginKey]
      : resetScope === 'zero'
      ? [zeroMarginKey]
      : [marginKey, zeroMarginKey];

  await prisma.contentBlock.deleteMany({
    where: { key: { in: keysToDelete } },
  });
  invalidateAllComissoesCaches();

  const blockMap = await loadMarginBlockMap();
  return NextResponse.json(
    {
      success: true,
      country: scope,
      reset: true,
      resetScope,
      ...buildMarginAdminResponse(blockMap, scope === 'CORPORATE' ? undefined : scope),
    },
    { headers: NO_STORE }
  );
}

// POST — admin only + Step-Up 2FA
export async function POST(request: Request) {
  const stepUpErr = await requireStepUp2FA(request, 'COMMERCIAL_WRITE', 'Alteração de margem ETO');
  if (stepUpErr) return stepUpErr;

  try {
    const body = await request.json();
    const scope = normalizeMarginScope(body?.country);
    if (!scope) {
      return NextResponse.json(
        { error: 'Escopo inválido. Use GLOBAL (Mundo), CORPORATE (Corporativos) ou um dos 9 países corporativos (PT, IT, ES, FR, GB, IE, BE, AU, DE).' },
        { status: 400 }
      );
    }

    if (body?.reset === true) {
      const rs = body?.resetScope === 'eto' || body?.resetScope === 'zero' ? body.resetScope : 'all';
      return performReset(scope, rs);
    }

    const { marginKey, zeroMarginKey } = getMarginKeysForScope(scope);

    let savedPercent: number | undefined;
    if (body?.percent !== undefined && body?.percent !== null && body?.percent !== '') {
      const parsed = parseFloat(String(body.percent).replace(',', '.'));
      savedPercent = Math.max(0, Number.isFinite(parsed) ? parsed : 0);
      await prisma.contentBlock.upsert({
        where: { key: marginKey },
        update: { value_ptBR: String(savedPercent) },
        create: { key: marginKey, value_ptBR: String(savedPercent) },
      });
    }

    let savedZeroPercent: number | undefined;
    if (body?.zeroExcessPercent !== undefined && body?.zeroExcessPercent !== null && body?.zeroExcessPercent !== '') {
      const parsedZero = parseFloat(String(body.zeroExcessPercent).replace(',', '.'));
      savedZeroPercent = Math.max(0, Number.isFinite(parsedZero) ? parsedZero : 0);
      await prisma.contentBlock.upsert({
        where: { key: zeroMarginKey },
        update: { value_ptBR: String(savedZeroPercent) },
        create: { key: zeroMarginKey, value_ptBR: String(savedZeroPercent) },
      });
    }

    invalidateAllComissoesCaches();
    const blockMap = await loadMarginBlockMap();
    const full = buildMarginAdminResponse(blockMap, scope === 'CORPORATE' ? undefined : scope);

    return NextResponse.json(
      {
        ...full,
        success: true,
        country: scope,
        percent: savedPercent !== undefined ? savedPercent : scope === 'CORPORATE' ? full.corporate.percent : full.percent,
        zeroExcessPercent:
          savedZeroPercent !== undefined
            ? savedZeroPercent
            : scope === 'CORPORATE'
            ? full.corporate.zeroExcessPercent
            : full.zeroExcessPercent,
      },
      { headers: NO_STORE }
    );
  } catch (error: any) {
    console.error('[margin] Error:', error);
    return NextResponse.json({ error: 'Erro ao salvar margem' }, { status: 500 });
  }
}

// DELETE — admin only + Step-Up 2FA (reset de país/grupo para herdar do nível superior)
export async function DELETE(request: Request) {
  const stepUpErr = await requireStepUp2FA(request, 'COMMERCIAL_WRITE', 'Restauração de margem ETO para padrão');
  if (stepUpErr) return stepUpErr;

  try {
    const { searchParams } = new URL(request.url);
    let country = searchParams.get('country');
    let resetScopeRaw = searchParams.get('scope');
    if (!country) {
      try {
        const body = await request.json();
        country = body?.country;
        resetScopeRaw = resetScopeRaw || body?.scope || body?.resetScope;
      } catch {
        // empty body
      }
    }
    const rs = resetScopeRaw === 'eto' || resetScopeRaw === 'zero' ? resetScopeRaw : 'all';
    return performReset(country, rs);
  } catch (error: any) {
    console.error('[margin DELETE] Error:', error);
    return NextResponse.json({ error: 'Erro ao restaurar margem padrão' }, { status: 500 });
  }
}
