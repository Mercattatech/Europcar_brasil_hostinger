import { NextResponse } from 'next/server';
import type { NextRequest } from 'next/server';
import { parseConsentFromCookieHeader } from '@/lib/tracking/consent';
import {
   SERVER_ATTRIBUTION_COOKIE_NAME,
   extractTouchFromSearchParams,
   hasCampaignSignal,
   mergeAttributionPayload,
} from '@/lib/tracking/attribution';

import {
   SEO_CANONICAL_REDIRECT_ENABLED,
   SITE_CANONICAL_URL,
   classifyRouteIndexability,
} from '@/lib/seo/config';
import { isProtectedCheckoutRoute } from '@/lib/tracking/config';

const maintenanceCache: { checkedAt: number; maintenance: boolean; redirectUrl: string } = {
   checkedAt: 0,
   maintenance: false,
   redirectUrl: '',
};
const MAINTENANCE_TTL_MS = 10_000;

/**
 * Middleware que intercepta requisições ANTES da renderização.
 * Verifica se o site está em modo manutenção e redireciona se necessário.
 * Rotas do painel, API, assets estáticos e next internals são excluídas.
 */
export async function middleware(request: NextRequest) {
   // Defesa em profundidade contra bypass por x-middleware-subrequest (CVE-2025-29927)
   if (request.headers.has('x-middleware-subrequest')) {
      return new NextResponse('Forbidden', { status: 403 });
   }

   const { pathname } = request.nextUrl;
   const requestHeaders = new Headers(request.headers);
   requestHeaders.set('x-europcar-pathname', pathname);

   // Ignorar rotas que não devem ser redirecionadas
   if (
      pathname.startsWith('/painel') ||
      pathname.startsWith('/comunicado') ||
      pathname.startsWith('/api') ||
      pathname.startsWith('/_next') ||
      pathname.startsWith('/favicon') ||
      pathname.includes('.')
   ) {
      return NextResponse.next({ request: { headers: requestHeaders } });
   }

   // ── Redirecionamento Canônico Opcional (controlado por flag SEO_CANONICAL_REDIRECT_ENABLED) ──
   // Nunca redireciona rotas de pagamento, APIs, autenticação ou webhooks.
   if (
      SEO_CANONICAL_REDIRECT_ENABLED &&
      request.method === 'GET' &&
      !isProtectedCheckoutRoute(pathname) &&
      !pathname.startsWith('/login') &&
      !pathname.startsWith('/comunicado')
   ) {
      try {
         const canonicalHost = new URL(SITE_CANONICAL_URL).hostname.toLowerCase();
         const reqHost = (request.headers.get('host') || request.nextUrl.host || '')
            .split(':')[0]
            .toLowerCase();
         if (
            reqHost &&
            canonicalHost &&
            reqHost !== canonicalHost &&
            (reqHost === 'europcar.com.br' || reqHost === 'www.europcar.com.br')
         ) {
            const target = new URL(request.nextUrl.toString());
            target.protocol = 'https:';
            target.host = canonicalHost;
            return NextResponse.redirect(target.toString(), 308);
         }
      } catch {
         // Nunca bloqueia navegação em caso de erro
      }
   }

   try {
      const now = Date.now();
      let isMaint = maintenanceCache.maintenance;
      let maintRedirect = maintenanceCache.redirectUrl;

      if (now - maintenanceCache.checkedAt > MAINTENANCE_TTL_MS) {
         const protocol = request.headers.get('x-forwarded-proto') || 'https';
         const host = request.headers.get('host') || request.nextUrl.host;
         const statusUrl = `${protocol}://${host}/api/maintenance/status?_t=${now}`;
         const controller = new AbortController();
         const timeout = setTimeout(() => controller.abort(), 1500);
         try {
            const res = await fetch(statusUrl, {
               method: 'GET',
               cache: 'no-store',
               signal: controller.signal,
               headers: {
                  'Content-Type': 'application/json',
                  'Cache-Control': 'no-cache, no-store, must-revalidate',
                  'Pragma': 'no-cache',
               },
            });
            if (res.ok) {
               const data = await res.json();
               isMaint = Boolean(data.maintenance);
               maintRedirect = String(data.redirectUrl || '');
               maintenanceCache.checkedAt = now;
               maintenanceCache.maintenance = isMaint;
               maintenanceCache.redirectUrl = maintRedirect;
            }
         } finally {
            clearTimeout(timeout);
         }
      }

      if (isMaint && maintRedirect) {
         return NextResponse.redirect(maintRedirect, 307);
      }
   } catch (error) {
      // Em caso de erro, não bloqueia o site — deixa passar
      console.error('Maintenance middleware error:', error);
   }

   // ── Tracking de Referral (cupom por link) ──
   const refCode = request.nextUrl.searchParams.get('ref');
   const utmSource = request.nextUrl.searchParams.get('utm_source');
   const utmMedium = request.nextUrl.searchParams.get('utm_medium');
   const utmCampaign = request.nextUrl.searchParams.get('utm_campaign');
   const utmContent = request.nextUrl.searchParams.get('utm_content');

   const response = addSecurityHeaders(NextResponse.next({ request: { headers: requestHeaders } }));

   if (refCode) {
      // Salvar cookie com o código de referral (30 dias)
      response.cookies.set('ref_code', refCode.toUpperCase(), {
         maxAge: 60 * 60 * 24 * 30, // 30 dias
         path: '/',
         httpOnly: false,
         sameSite: 'lax',
      });

      // Salvar UTMs se presentes
      if (utmSource) response.cookies.set('utm_source', utmSource, { maxAge: 60 * 60 * 24 * 30, path: '/' });
      if (utmMedium) response.cookies.set('utm_medium', utmMedium, { maxAge: 60 * 60 * 24 * 30, path: '/' });
      if (utmCampaign) response.cookies.set('utm_campaign', utmCampaign, { maxAge: 60 * 60 * 24 * 30, path: '/' });
      if (utmContent) response.cookies.set('utm_content', utmContent, { maxAge: 60 * 60 * 24 * 30, path: '/' });

      // Registrar evento de referral (fire-and-forget via API)
      try {
         const protocol = request.headers.get('x-forwarded-proto') || 'https';
         const host = request.headers.get('host') || request.nextUrl.host;
         fetch(`${protocol}://${host}/api/referral-event`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
               couponCode: refCode.toUpperCase(),
               event: 'LINK_OPENED',
               source: utmSource,
               medium: utmMedium,
               campaign: utmCampaign,
               content: utmContent,
               referrer: request.headers.get('referer') || null,
               ipAddress: request.headers.get('x-forwarded-for')?.split(',')[0] || null,
               userAgent: request.headers.get('user-agent') || null,
            }),
         }).catch(() => {}); // fire-and-forget
      } catch { /* ignore */ }
   }

   // ── Atribuição LGPD (First-Touch / Last-Touch) fora do fluxo ?ref= ──
   try {
      const consent = parseConsentFromCookieHeader(request.headers.get('cookie'));
      if (consent.decided && (consent.analytics || consent.marketing)) {
         const touch = extractTouchFromSearchParams(request.nextUrl.searchParams, {
            landingPage: request.nextUrl.toString(),
            referrer: request.headers.get('referer') || undefined,
         });
         if (hasCampaignSignal(touch)) {
            let existingAttr: any = null;
            const rawAttrCookie = request.cookies.get(SERVER_ATTRIBUTION_COOKIE_NAME)?.value;
            if (rawAttrCookie) {
               try { existingAttr = JSON.parse(decodeURIComponent(rawAttrCookie)); } catch {}
            }
            const merged = mergeAttributionPayload(existingAttr, touch);
            response.cookies.set(SERVER_ATTRIBUTION_COOKIE_NAME, JSON.stringify(merged), {
               maxAge: 60 * 60 * 24 * 30,
               path: '/',
               httpOnly: false,
               sameSite: 'lax',
            });
         }
      }
   } catch { /* atribuição nunca bloqueia resposta */ }

   const indexability = classifyRouteIndexability(pathname);
   if (!indexability.indexable) {
      response.headers.set('X-Robots-Tag', indexability.robotsHeader);
   }

   return response;
}

/** Adiciona headers de segurança a toda response */
function addSecurityHeaders(response: NextResponse): NextResponse {
   response.headers.set('X-Frame-Options', 'SAMEORIGIN');
   response.headers.set('X-Content-Type-Options', 'nosniff');
   response.headers.set('X-XSS-Protection', '1; mode=block');
   response.headers.set('Referrer-Policy', 'strict-origin-when-cross-origin');
   response.headers.delete('X-Powered-By');
   return response;
}

export const config = {
   matcher: [
      /*
       * Match all request paths except:
       * - api (API routes)
       * - painel (admin panel)
       * - _next/static (static files)
       * - _next/image (image optimization)
       * - favicon.ico (favicon)
       * - Files with extensions (static assets)
       */
      '/((?!api|_next/static|_next/image|favicon.ico).*)',
   ],
};
