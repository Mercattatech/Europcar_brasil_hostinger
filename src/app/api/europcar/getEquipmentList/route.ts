import { NextResponse } from 'next/server';
import { callXRS } from '@/lib/europcar/xrsClient';
import { isValidXRSDate } from '@/lib/europcar/validate';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { EQUIPMENT_CATALOG } from '@/lib/europcar/equipmentCatalog';
export const dynamic = 'force-dynamic';

/**
 * GET /api/europcar/getEquipmentList
 *
 * Query params:
 *   station  — stationID de retirada (obrigatório)
 *   date     — data de retirada no formato YYYYMMDD (obrigatório)
 *   returnDate — data de devolução no formato YYYYMMDD (obrigatório)
 *   prepaidMode — "NP" (POA) | "PP" (ETO prepaid) — default: "NP"
 */
export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const stationID    = (searchParams.get('station') ?? '').trim().toUpperCase();
  const date         = (searchParams.get('date') ?? '').trim();
  const returnDate   = (searchParams.get('returnDate') ?? '').trim();
  const prepaidMode  = searchParams.get('prepaidMode') === 'PP' ? 'PP' : 'NP';

  if (!stationID) {
    return NextResponse.json({ error: 'Parâmetro station é obrigatório.' }, { status: 400 });
  }
  if (!isValidXRSDate(date)) {
    return NextResponse.json({ error: 'Parâmetro date inválido. Use o formato YYYYMMDD.' }, { status: 400 });
  }
  if (returnDate && !isValidXRSDate(returnDate)) {
    return NextResponse.json({ error: 'Parâmetro returnDate inválido. Use o formato YYYYMMDD.' }, { status: 400 });
  }

  try {
    // ── Build XRS XML request ────────────────────────────────────────────────
    // Use the <checkout stationID> + <checkin stationID> format as documented.
    // The returnDate node is optional but improves availability accuracy.
    const checkinNode = returnDate
      ? `\n        <checkin stationID="${escapeXml(stationID)}" date="${escapeXml(returnDate)}"/>`
      : '';

    const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="getEquipmentList">
    <serviceContext language="pt_PT"/>
    <serviceParameters>
      <reservation prepaidMode="${escapeXml(prepaidMode)}">
        <checkout stationID="${escapeXml(stationID)}" date="${escapeXml(date)}"/>${checkinNode}
      </reservation>
    </serviceParameters>
  </serviceRequest>
</message>`;

    const config = {
      callerCode: process.env.XRS_CALLER_CODE || '',
      password:   process.env.XRS_PASSWORD || '',
      action:     'getEquipmentList',
      sourceFile: 'getEquipmentList/route.ts',
    };

    const xrsResponse = await callXRS(xmlRequest, config);

    // ── Navigate the response ────────────────────────────────────────────────
    const rawList =
      xrsResponse?.message?.serviceResponse?.equipmentList?.equipment ||
      xrsResponse?.serviceResponse?.equipmentList?.equipment ||
      null;

    if (!rawList) {
      // API returned no equipment — not an error, just unavailable for this station
      return NextResponse.json({ equipment: [] });
    }

    const list = Array.isArray(rawList) ? rawList : [rawList];

    // ── Parse + filter equipment items ──────────────────────────────────────
    const equipment = list
      .map((eq: any) => {
        const a = eq.$ || eq;
        const code       = (a.equipmentCode || a.code || '').toString().trim().toUpperCase();
        const statusCode = (a.statusCode || a.status || 'F').toString().trim().toUpperCase();

        // "U" = Unavailable → discard completely
        if (statusCode === 'U') return null;

        const meta   = EQUIPMENT_CATALOG[code];
        const priceRaw = parseFloat(a.price || a.pricePerDay || '0');

        // Attempt to read both NP and PP prices if the API returns them separately
        // Some XRS versions return a single price based on prepaidMode sent
        const priceNP = parseFloat(a.priceNP || (prepaidMode === 'NP' ? (a.price || '0') : '0'));
        const pricePP = parseFloat(a.pricePP || (prepaidMode === 'PP' ? (a.price || '0') : '0'));

        return {
          code,
          name:        meta?.name        || a.equipmentName  || a.description || code,
          icon:        meta?.icon        || '📦',
          description: meta?.description || a.description    || '',
          maxQty:      meta?.maxQty ?? (parseInt(a.maxQuantity || a.maxQty || '1', 10) || 1),
          // Pricing
          price:       priceRaw,
          priceNP,
          pricePP,
          currency:    a.currency        || 'EUR',
          // Availability status
          statusCode,                               // "F" = Free Sell, "R" = On Request
          onRequest:   statusCode === 'R',
          // Extras type (O=optional, M=mandatory, I=included)
          type:        a.type || 'O',
        };
      })
      .filter(Boolean)
      // Only optional equipment — mandatory/included are automatic
      .filter((eq: any) => eq.type === 'O' || eq.type === 'optional' || !eq.type);

    return NextResponse.json({ equipment, prepaidMode });

  } catch (error: any) {
    console.error('[getEquipmentList] Error:', error.message);
    return NextResponse.json(
      { error: error.message || 'Erro ao consultar XRS getEquipmentList' },
      { status: 500 }
    );
  }
}
