import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function GET() {
  return NextResponse.json(
    { status: 'DISABLED', error: 'Endpoint MCP desativado por política de segurança.' },
    { status: 410 }
  );
}

export async function POST() {
  return NextResponse.json(
    { jsonrpc: '2.0', error: { code: -32000, message: 'Endpoint MCP desativado por política de segurança.' }, id: null },
    { status: 410 }
  );
}
