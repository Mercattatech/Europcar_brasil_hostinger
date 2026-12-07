import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkAdmin } from "@/lib/checkAdmin";
import { requireStepUp2FA } from "@/lib/security/twoFactor";
import {
  ensureXrsConfigColumns,
  readXrsContractsFromContentBlock,
  XRS_CONTRACTS_BLOCK_KEY,
} from "@/lib/europcar/xrsClient";
export const dynamic = 'force-dynamic';

const DEFAULT_XRS_CONFIG = {
  poaCid: '57269673',
  poaIata: '02170722',
  etoZeroExcessCid: '56935495',
  etoZeroExcessBa: '73804373',
  etoExcessCid: '56935466',
  etoExcessBa: '73675595',
  exoCid: '57269673',
  exoIata: '02170722',
  callerCode: process.env.XRS_CALLER_CODE || '',
  password: process.env.XRS_PASSWORD || '',
};

const XRS_SELECT_FULL = {
  id: true,
  callerCode: true,
  password: true,
  poaCid: true,
  poaIata: true,
  etoZeroExcessCid: true,
  etoZeroExcessBa: true,
  etoExcessCid: true,
  etoExcessBa: true,
  exoCid: true,
  exoIata: true,
} as const;

const XRS_SELECT_NO_POA_IATA = {
  id: true,
  callerCode: true,
  password: true,
  poaCid: true,
  etoZeroExcessCid: true,
  etoZeroExcessBa: true,
  etoExcessCid: true,
  etoExcessBa: true,
  exoCid: true,
  exoIata: true,
} as const;

export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }

  await ensureXrsConfigColumns();

  let cbIata: string | undefined;
  try {
    const cb = await prisma.contentBlock.findUnique({ where: { key: 'XRS_POA_IATA' } });
    if (cb?.value_ptBR) cbIata = cb.value_ptBR.trim();
  } catch {}

  const cbContracts = await readXrsContractsFromContentBlock();

  let config: any = null;
  try {
    config = await prisma.xRSConfig.findFirst({ select: XRS_SELECT_FULL });
  } catch (err: any) {
    console.warn('[XRSConfig GET] fallback sem poaIata:', err?.message);
    try {
      config = await prisma.xRSConfig.findFirst({ select: XRS_SELECT_NO_POA_IATA });
    } catch {
      config = null;
    }
  }

  return NextResponse.json(
    {
      callerCode: config?.callerCode || DEFAULT_XRS_CONFIG.callerCode,
      password: config?.password || DEFAULT_XRS_CONFIG.password ? '••••••••' : '',
      poaCid: config?.poaCid || cbContracts?.poaCid || DEFAULT_XRS_CONFIG.poaCid,
      poaIata: config?.poaIata || cbContracts?.poaIata || cbIata || DEFAULT_XRS_CONFIG.poaIata,
      etoZeroExcessCid: config?.etoZeroExcessCid || cbContracts?.etoZeroExcessCid || DEFAULT_XRS_CONFIG.etoZeroExcessCid,
      etoZeroExcessBa: config?.etoZeroExcessBa || cbContracts?.etoZeroExcessBa || DEFAULT_XRS_CONFIG.etoZeroExcessBa,
      etoExcessCid: config?.etoExcessCid || cbContracts?.etoExcessCid || DEFAULT_XRS_CONFIG.etoExcessCid,
      etoExcessBa: config?.etoExcessBa || cbContracts?.etoExcessBa || DEFAULT_XRS_CONFIG.etoExcessBa,
      exoCid: config?.exoCid || cbContracts?.exoCid || DEFAULT_XRS_CONFIG.exoCid,
      exoIata: config?.exoIata || cbContracts?.exoIata || DEFAULT_XRS_CONFIG.exoIata,
    },
    { headers: { 'Cache-Control': 'no-store' } }
  );
}

export async function POST(req: Request) {
  const stepUpErr = await requireStepUp2FA(req, 'XRS_CONFIG', 'Atualização de contratos/credenciais XRS');
  if (stepUpErr) return stepUpErr;

  await ensureXrsConfigColumns();

  try {
    const body = await req.json();
    const trim = (v: any) => (typeof v === 'string' ? v.trim() : v);

    const existingCreds = await prisma.xRSConfig
      .findFirst({ select: { id: true, callerCode: true, password: true } })
      .catch(() => null);

    const poaCid = trim(body.poaCid) || DEFAULT_XRS_CONFIG.poaCid;
    const poaIata = trim(body.poaIata) || DEFAULT_XRS_CONFIG.poaIata;
    const etoZeroExcessCid = trim(body.etoZeroExcessCid) || DEFAULT_XRS_CONFIG.etoZeroExcessCid;
    const etoZeroExcessBa = trim(body.etoZeroExcessBa) || DEFAULT_XRS_CONFIG.etoZeroExcessBa;
    const etoExcessCid = trim(body.etoExcessCid) || DEFAULT_XRS_CONFIG.etoExcessCid;
    const etoExcessBa = trim(body.etoExcessBa) || DEFAULT_XRS_CONFIG.etoExcessBa;
    const exoCid = trim(body.exoCid) || DEFAULT_XRS_CONFIG.exoCid;
    const exoIata = trim(body.exoIata) || DEFAULT_XRS_CONFIG.exoIata;
    const callerCode = trim(body.callerCode) || existingCreds?.callerCode || DEFAULT_XRS_CONFIG.callerCode;
    const rawPass = trim(body.password);
    const password =
      !rawPass || String(rawPass).includes('••••')
        ? existingCreds?.password || DEFAULT_XRS_CONFIG.password
        : rawPass;

    const contractsSnapshot = {
      poaCid,
      poaIata,
      etoZeroExcessCid,
      etoZeroExcessBa,
      etoExcessCid,
      etoExcessBa,
      exoCid,
      exoIata,
    };

    // Garantia imediata em ContentBlock (resiliente mesmo se XRSConfig estiver defasada no banco)
    let savedToContentBlock = false;
    try {
      await prisma.contentBlock.upsert({
        where: { key: XRS_CONTRACTS_BLOCK_KEY },
        update: { value_ptBR: JSON.stringify(contractsSnapshot) },
        create: { key: XRS_CONTRACTS_BLOCK_KEY, value_ptBR: JSON.stringify(contractsSnapshot) },
      });
      await prisma.contentBlock.upsert({
        where: { key: 'XRS_POA_IATA' },
        update: { value_ptBR: String(poaIata) },
        create: { key: 'XRS_POA_IATA', value_ptBR: String(poaIata) },
      });
      savedToContentBlock = true;
    } catch (cbErr: any) {
      console.warn('[XRSConfig POST] ContentBlock save error:', cbErr?.message);
    }

    const data: any = {
      callerCode,
      password,
      ...contractsSnapshot,
    };

    let config: any = null;
    try {
      config = existingCreds?.id
        ? await prisma.xRSConfig.update({ where: { id: existingCreds.id }, data, select: XRS_SELECT_FULL })
        : await prisma.xRSConfig.create({ data, select: XRS_SELECT_FULL });
    } catch (dbErr: any) {
      console.warn('[XRSConfig POST] update sem poaIata direto na tabela (fallback ativo):', dbErr?.message);
      const { poaIata: _omit, ...dataNoPoaIata } = data;
      try {
        config = existingCreds?.id
          ? await prisma.xRSConfig.update({
              where: { id: existingCreds.id },
              data: dataNoPoaIata,
              select: XRS_SELECT_NO_POA_IATA,
            })
          : await prisma.xRSConfig.create({
              data: dataNoPoaIata,
              select: XRS_SELECT_NO_POA_IATA,
            });
        config = { ...config, poaIata };
      } catch (fallbackErr: any) {
        console.warn('[XRSConfig POST] Fallback XRSConfig falhou:', fallbackErr?.message);
        if (!savedToContentBlock) {
          throw fallbackErr;
        }
        config = { id: existingCreds?.id || 'content-block', ...contractsSnapshot };
      }
    }

    return NextResponse.json({
      success: true,
      config: {
        ...contractsSnapshot,
        ...(config || {}),
        password: config?.password ? '••••••••' : '',
      },
    });
  } catch (error: any) {
    console.error('[XRSConfig POST] Erro:', error?.message);
    return NextResponse.json({ error: 'Erro ao salvar configuracao: ' + error?.message }, { status: 500 });
  }
}
