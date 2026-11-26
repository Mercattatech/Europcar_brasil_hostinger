import { NextResponse } from 'next/server';
import { getServerSession } from 'next-auth';
import { authOptions } from '@/lib/authOptions';
import { checkAdmin } from '@/lib/checkAdmin';
import { getClientMeta, isOwnerAccountEmail, requireStepUp2FA, writeSecurityAudit } from '@/lib/security/twoFactor';
import { checkPin, getPinHash, isValidPinFormat, savePin } from '@/lib/mcp/panelSession';

export const dynamic = 'force-dynamic';

// POST: define ou troca o código de acesso da central MCP (somente a conta proprietária + código por e-mail)
export async function POST(req: Request) {
  if (!(await checkAdmin())) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  const session = await getServerSession(authOptions);
  const email = String(session?.user?.email || '').toLowerCase();
  if (!isOwnerAccountEmail(email)) {
    return NextResponse.json({ error: 'Somente a conta proprietária pode definir o código de acesso do MCP.' }, { status: 403 });
  }

  const body = await req.json().catch(() => ({}));
  const newPin = String(body.newPin || '').trim();
  const { ipAddress, userAgent } = getClientMeta(req);

  if (!isValidPinFormat(newPin)) {
    return NextResponse.json(
      { error: 'O código precisa ter de 6 a 12 números e não pode ser sequência (123456) nem repetido (111111).' },
      { status: 400 }
    );
  }

  if (await getPinHash()) {
    const pinCheck = await checkPin(email, String(body.currentPin || ''), ipAddress);
    if (!pinCheck.ok) return NextResponse.json({ error: pinCheck.error }, { status: pinCheck.status });
  }

  const stepUpErr = await requireStepUp2FA(req, 'MCP_ADMIN', 'Definição/troca do código de acesso da central MCP');
  if (stepUpErr) return stepUpErr;

  await savePin(newPin);
  await writeSecurityAudit({ actorEmail: email, event: 'MCP_PIN_CHANGED', scope: 'MCP_PANEL', ipAddress, userAgent });
  return NextResponse.json({ success: true });
}
