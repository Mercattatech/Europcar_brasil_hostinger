import crypto from 'crypto';
import { NextResponse } from 'next/server';
import { getCioSettings } from '@/lib/cio/cioDb';

export const dynamic = 'force-dynamic';

export async function GET(req: Request) {
  const settings = await getCioSettings();
  if (!settings.zoho_login_client_id) {
    return NextResponse.redirect(new URL('/comunicado?erro=zoho', req.url));
  }

  const state = crypto.randomBytes(16).toString('base64url');
  const host = req.headers.get('host') || 'europcar.com.br';
  const proto = req.headers.get('x-forwarded-proto') || 'https';
  const redirectUri = `${proto}://${host}/api/comunicado/auth/callback`;

  const params = new URLSearchParams({
    client_id: settings.zoho_login_client_id,
    response_type: 'code',
    scope: 'openid email profile',
    redirect_uri: redirectUri,
    state,
    access_type: 'online',
  });

  const resp = NextResponse.redirect(`https://accounts.zoho.com/oauth/v2/auth?${params.toString()}`);
  resp.cookies.set('cio_oidc_state', state, {
    httpOnly: true,
    sameSite: 'lax',
    path: '/',
    maxAge: 600,
  });
  return resp;
}
