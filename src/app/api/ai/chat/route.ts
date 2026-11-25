import { NextResponse } from 'next/server';

export const dynamic = 'force-dynamic';

export async function POST() {
  return NextResponse.json(
    { error: 'O Agente de IA foi permanentemente desativado por política de segurança.' },
    { status: 410 }
  );
}
