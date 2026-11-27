import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import prisma from '@/lib/prisma';
import { CIO_COOKIE_NAME, createCioSession } from '@/lib/cio/cioAuth';
import { auditCio, ensureCioSchema, getCioSettings } from '@/lib/cio/cioDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  try {
    await ensureCioSchema();
    const { searchParams } = new URL(req.url);
    const code = searchParams.get('code') || '';
    const state = searchParams.get('state') || '';
    const savedState = cookies().get('cio_oidc_state')?.value || '';

    if (!code || !state || state !== savedState) {
      return NextResponse.redirect(new URL('/comunicado?erro=sessao', req.url));
    }

    const settings = await getCioSettings();
    const host = req.headers.get('host') || 'europcar.com.br';
    const proto = req.headers.get('x-forwarded-proto') || 'https';
    const redirectUri = `${proto}://${host}/api/comunicado/auth/callback`;

    const tokenRes = await fetch('https://accounts.zoho.com/oauth/v2/token', {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: new URLSearchParams({
        grant_type: 'authorization_code',
        client_id: settings.zoho_login_client_id,
        client_secret: settings.zoho_login_client_secret,
        redirect_uri: redirectUri,
        code,
      }).toString(),
    });

    const tokenBody = await tokenRes.json().catch(() => ({}));
    if (!tokenRes.ok || !tokenBody.id_token) {
      return NextResponse.redirect(new URL('/comunicado?erro=zoho', req.url));
    }

    // Decodifica payload do id_token (recebido diretamente via TLS de accounts.zoho.com)
    const parts = String(tokenBody.id_token).split('.');
    const payload = JSON.parse(Buffer.from(parts[1], 'base64url').toString('utf8'));
    const email = String(payload.email || '').trim().toLowerCase();

    if (!email || !email.endsWith(`@${settings.allowed_domain}`)) {
      await auditCio('login_negado', null, email, '', 'domínio não autorizado');
      return NextResponse.redirect(new URL('/comunicado?erro=conta', req.url));
    }

    const uRows = await prisma.$queryRawUnsafe<Array<any>>(
      `SELECT id FROM cio_users WHERE email = $1 AND active = 1`,
      email,
    );
    if (!uRows[0]) {
      await auditCio('login_negado', null, email, '', 'e-mail fora da lista de autorizados');
      return NextResponse.redirect(new URL('/comunicado?erro=sem-acesso', req.url));
    }

    const { token } = await createCioSession(Number(uRows[0].id));
    await auditCio('login', Number(uRows[0].id), email);

    const resp = NextResponse.redirect(new URL('/comunicado', req.url));
    resp.cookies.set(CIO_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: 'lax',
      path: '/',
      maxAge: 7 * 86400,
    });
    resp.cookies.delete('cio_oidc_state');
    return resp;
  } catch (err) {
    console.error('[CIO OIDC Callback]', err);
    return NextResponse.redirect(new URL('/comunicado?erro=zoho', req.url));
  }
}
