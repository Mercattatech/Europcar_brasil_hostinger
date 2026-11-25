import { NextResponse } from "next/server";
import prisma from "@/lib/prisma";
import { checkAdmin } from "@/lib/checkAdmin";
import { requireStepUp2FA } from "@/lib/security/twoFactor";

export const dynamic = 'force-dynamic';

function maskSecret(val: string | null | undefined): string {
  if (!val) return '';
  if (val.length <= 6) return '••••••••';
  return '••••••••••••' + val.slice(-4);
}

function isMasked(val: string | null | undefined): boolean {
  return typeof val === 'string' && val.includes('••••');
}

export async function GET() {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const config = await prisma.cieloConfig.findFirst();
    if (!config) {
      return NextResponse.json({
        merchantId: '', merchantKey: '', isSandbox: true,
        clientId3ds: '', clientSecret3ds: '',
        establishmentCode: '', merchantName: 'Europcar Brasil', mcc: '7512',
      });
    }
    return NextResponse.json({
      ...config,
      merchantKey: maskSecret(config.merchantKey),
      clientSecret3ds: maskSecret(config.clientSecret3ds),
    });
  } catch {
    try {
      const rows = await prisma.$queryRaw<any[]>`
        SELECT "id", "merchantId", "merchantKey", "isSandbox", "clientId3ds", "clientSecret3ds", "updatedAt"
        FROM "CieloConfig" LIMIT 1
      `;
      if (rows.length > 0) {
        return NextResponse.json({
          ...rows[0],
          merchantKey: maskSecret(rows[0].merchantKey),
          clientSecret3ds: maskSecret(rows[0].clientSecret3ds),
        });
      }
    } catch {}
    return NextResponse.json({});
  }
}

export async function POST(req: Request) {
  const stepUpErr = await requireStepUp2FA(req, 'CIELO_CONFIG', 'Atualização de credenciais Cielo/3DS');
  if (stepUpErr) return stepUpErr;

  try {
    const body = await req.json();
    const trim = (v: any) => (typeof v === 'string' ? v.trim() : v);
    const merchantId = trim(body.merchantId);
    let merchantKey = trim(body.merchantKey);
    const isSandbox = body.isSandbox;
    const clientId3ds = trim(body.clientId3ds);
    let clientSecret3ds = trim(body.clientSecret3ds);
    const establishmentCode = trim(body.establishmentCode);
    const merchantName = trim(body.merchantName);
    const mcc = trim(body.mcc);

    let existingRow: any = null;
    try {
      existingRow = await prisma.cieloConfig.findFirst();
    } catch {
      const rows = await prisma.$queryRaw<any[]>`SELECT "id", "merchantKey", "clientSecret3ds" FROM "CieloConfig" LIMIT 1`;
      existingRow = rows[0] ?? null;
    }

    const existingId: string | null = existingRow?.id ?? null;
    // Se o campo veio mascarado (não foi editado no painel), preserva o segredo original do banco
    if (isMasked(merchantKey) && existingRow?.merchantKey) {
      merchantKey = existingRow.merchantKey;
    }
    if (isMasked(clientSecret3ds) && existingRow?.clientSecret3ds) {
      clientSecret3ds = existingRow.clientSecret3ds;
    }

    try {
      const data = {
        merchantId,
        merchantKey,
        isSandbox: isSandbox === true || isSandbox === 'true',
        clientId3ds:       clientId3ds       || null,
        clientSecret3ds:   clientSecret3ds   || null,
        establishmentCode: establishmentCode || null,
        merchantName:      merchantName      || 'Europcar Brasil',
        mcc:               mcc               || '7512',
      };

      const config = existingId
        ? await prisma.cieloConfig.update({ where: { id: existingId }, data })
        : await prisma.cieloConfig.create({ data });

      return NextResponse.json({
        ...config,
        merchantKey: maskSecret(config.merchantKey),
        clientSecret3ds: maskSecret(config.clientSecret3ds),
        _savedVia: 'prisma',
      });
    } catch (prismaErr: any) {
      console.warn('[CieloConfig] Prisma save falhou (migration pendente?):', prismaErr.message);

      const isSandboxBool = isSandbox === true || isSandbox === 'true';
      const safeClientId  = clientId3ds      || null;
      const safeSecret    = clientSecret3ds  || null;

      if (existingId) {
        await prisma.$executeRaw`
          UPDATE "CieloConfig"
          SET
            "merchantId"      = ${merchantId},
            "merchantKey"     = ${merchantKey},
            "isSandbox"       = ${isSandboxBool},
            "clientId3ds"     = ${safeClientId},
            "clientSecret3ds" = ${safeSecret},
            "updatedAt"       = NOW()
          WHERE id = ${existingId}
        `;
      } else {
        await prisma.$executeRaw`
          INSERT INTO "CieloConfig" (id, "merchantId", "merchantKey", "isSandbox", "clientId3ds", "clientSecret3ds", "updatedAt")
          VALUES (gen_random_uuid(), ${merchantId}, ${merchantKey}, ${isSandboxBool}, ${safeClientId}, ${safeSecret}, NOW())
        `;
      }

      try {
        if (existingId && (establishmentCode || merchantName || mcc)) {
          await prisma.$executeRaw`
            UPDATE "CieloConfig"
            SET
              "establishmentCode" = ${establishmentCode || null},
              "merchantName"      = ${merchantName      || 'Europcar Brasil'},
              "mcc"               = ${mcc               || '7512'}
            WHERE id = ${existingId}
          `;
        }
      } catch {}

      return NextResponse.json({
        merchantId,
        merchantKey: maskSecret(merchantKey),
        isSandbox: isSandboxBool,
        _savedVia: 'rawSql',
      });
    }
  } catch (error: any) {
    console.error('[CieloConfig POST] Erro:', error.message);
    return new NextResponse("Internal server error: " + error.message, { status: 500 });
  }
}
