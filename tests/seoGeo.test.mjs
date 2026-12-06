/**
 * Testes automatizados — EUROPCAR SEO & GEO ENGINE
 *
 * Rodar: npm run test:seo
 */
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  classifyRouteIndexability,
  DEFAULT_CRAWLER_POLICY,
  getAbsoluteCanonicalUrl,
  SITE_CANONICAL_URL,
} from '../src/lib/seo/config.ts';
import { buildPageMetadata } from '../src/lib/seo/metadata.ts';
import {
  buildArticleSchema,
  buildAutoRentalSchema,
  buildBreadcrumbSchema,
  buildFaqSchema,
  buildOrganizationSchema,
  buildWebSiteSchema,
  serializeJsonLd,
} from '../src/lib/seo/schema.ts';
import {
  sanitizeHtmlContent,
  sanitizeSlug,
  validateRedirectRule,
  validateSafeAuditUrl,
} from '../src/lib/seo/sanitize.ts';
import { hasSeoPermissionForRole } from '../src/lib/seo/rbacPolicy.ts';
import {
  HREFLANG_MAP,
  SEED_DESTINATIONS,
  SEED_GEO_ARTICLES,
  SEED_STATIONS,
} from '../src/lib/seo/catalog.ts';
import { evaluateSeoHealth } from '../src/lib/seo/auditEngine.ts';

test('SEO Config: indexabilidade protege todas as rotas privadas/transacionais e libera públicas', () => {
  const privateRoutes = [
    '/login',
    '/esqueci-senha',
    '/reset-senha',
    '/painel',
    '/painel/seo',
    '/checkout',
    '/obrigado',
    '/pagar/tok_123',
    '/pix-retry/ORD123',
    '/reservas',
    '/parceiro/abc',
    '/checkin',
    '/reservation/searchbooking',
    '/seja-um-franqueado/obrigado',
    '/api/reservas',
  ];
  for (const r of privateRoutes) {
    const res = classifyRouteIndexability(r);
    assert.equal(res.indexable, false, `${r} não pode ser indexável`);
    assert.ok(res.robotsHeader.includes('noindex'), `${r} deve ter noindex`);
  }

  const publicRoutes = [
    '/',
    '/frota',
    '/filiais',
    '/promocoes',
    '/aluguel-de-carros',
    '/aluguel-de-carros/lisboa',
    '/unidades/aeroporto-guarulhos-grut01',
    '/guias/guia-completo-aluguel-de-carros-europa',
    '/en/car-rental/sao-paulo',
    '/es/alquiler-de-autos/sao-paulo',
  ];
  for (const r of publicRoutes) {
    assert.equal(classifyRouteIndexability(r).indexable, true, `${r} deve ser indexável`);
  }
});

test('SEO Metadata & Hreflang: canonical individual, sem meta keywords e hreflang recíproco', () => {
  const m = buildPageMetadata({
    title: 'Aluguel de Carros em São Paulo | Europcar Brasil',
    description: 'Reserve carro em São Paulo com cotação em tempo real.',
    path: '/aluguel-de-carros/sao-paulo',
    locale: 'pt-BR',
    alternatesLanguages: HREFLANG_MAP['br-sao-paulo'],
  });

  assert.equal(m.alternates?.canonical, `${SITE_CANONICAL_URL}/aluguel-de-carros/sao-paulo`);
  assert.equal(m.keywords, undefined);
  assert.equal(m.alternates?.languages?.['pt-BR'], `${SITE_CANONICAL_URL}/aluguel-de-carros/sao-paulo`);
  assert.equal(m.alternates?.languages?.en, `${SITE_CANONICAL_URL}/en/car-rental/sao-paulo`);
  assert.equal(m.alternates?.languages?.es, `${SITE_CANONICAL_URL}/es/alquiler-de-autos/sao-paulo`);
  assert.equal(getAbsoluteCanonicalUrl('/'), `${SITE_CANONICAL_URL}/`);

  // Garante reciprocidade entre pt-BR, en e es no catálogo
  for (const group of Object.values(HREFLANG_MAP)) {
    const ptSlug = group['pt-BR'].split('/').pop();
    const enSlug = group.en.split('/').pop();
    const esSlug = group.es.split('/').pop();
    assert.ok(SEED_DESTINATIONS.some((d) => d.locale === 'pt-BR' && d.slug === ptSlug));
    assert.ok(SEED_DESTINATIONS.some((d) => d.locale === 'en' && d.slug === enSlug));
    assert.ok(SEED_DESTINATIONS.some((d) => d.locale === 'es' && d.slug === esSlug));
  }
});

test('Schema.org JSON-LD: entidades válidas, NAP consistente e blindagem contra XSS', () => {
  const org = buildOrganizationSchema();
  const web = buildWebSiteSchema();
  const bc = buildBreadcrumbSchema([{ name: 'Início', path: '/' }]);
  const faq = buildFaqSchema([{ question: 'Precisa de PID na Itália?', answer: 'Sim.' }]);
  const station = buildAutoRentalSchema(SEED_STATIONS[0]);
  const article = buildArticleSchema(SEED_GEO_ARTICLES[0]);

  assert.equal(org['@type'], 'Organization');
  assert.equal(web['@type'], 'WebSite');
  assert.equal(bc['@type'], 'BreadcrumbList');
  assert.equal(faq?.['@type'], 'FAQPage');
  assert.equal(station['@type'], 'AutoRental');
  assert.equal(article['@type'], 'Article');
  assert.equal(station.address.addressLocality, 'Guarulhos');

  const safeJson = serializeJsonLd({ title: '</script><script>alert(1)</script>' });
  assert.equal(safeJson.includes('</script>'), false);
  assert.ok(safeJson.includes('\\u003c/script>'));
});

test('Segurança: sanitização HTML/Slug, anti-open-redirect, anti-loop e guardião anti-SSRF', () => {
  assert.equal(sanitizeSlug('São Paulo — Aeroporto GRU!'), 'sao-paulo-aeroporto-gru');
  const cleanHtml = sanitizeHtmlContent('<p onclick="alert(1)">Texto</p><script>steal()</script><a href="javascript:alert(1)">x</a>');
  assert.equal(cleanHtml.includes('<script>'), false);
  assert.equal(cleanHtml.includes('onclick'), false);
  assert.equal(cleanHtml.includes('javascript:'), false);

  // Redirects
  assert.equal(validateRedirectRule({ sourcePath: '/checkout', targetUrl: '/', statusCode: 301 }).valid, false);
  assert.equal(validateRedirectRule({ sourcePath: '/a', targetUrl: 'https://evil.com/phish', statusCode: 301 }).valid, false);
  assert.equal(validateRedirectRule({ sourcePath: '/a', targetUrl: '/a', statusCode: 301 }).valid, false);
  assert.equal(
    validateRedirectRule({
      sourcePath: '/a',
      targetUrl: '/b',
      statusCode: 301,
      existingRedirects: [{ sourcePath: '/b', targetUrl: '/c', active: true }],
    }).valid,
    false
  );
  assert.equal(validateRedirectRule({ sourcePath: '/antiga', targetUrl: '/aluguel-de-carros/europa', statusCode: 301 }).valid, true);

  // SSRF
  assert.equal(validateSafeAuditUrl('http://127.0.0.1:3000/').valid, false);
  assert.equal(validateSafeAuditUrl('http://169.254.169.254/latest/meta-data/').valid, false);
  assert.equal(validateSafeAuditUrl('https://evil.com/').valid, false);
  assert.equal(validateSafeAuditUrl('https://europcar.com.br/frota').valid, true);
});

test('RBAC SEO: nega acesso a USER/VENDEDOR e respeita escopo por perfil', () => {
  assert.equal(hasSeoPermissionForRole('USER', 'seo.view'), false);
  assert.equal(hasSeoPermissionForRole('VENDEDOR', 'seo.view'), false);
  assert.equal(hasSeoPermissionForRole('EDITOR', 'seo.edit'), true);
  assert.equal(hasSeoPermissionForRole('EDITOR', 'seo.publish'), false);
  assert.equal(hasSeoPermissionForRole('REVIEWER', 'seo.publish'), true);
  assert.equal(hasSeoPermissionForRole('SEO_ANALYST', 'seo.audit.view'), true);
  assert.equal(hasSeoPermissionForRole('ADMIN', 'seo.settings.manage'), true);
});

test('GEO & Audit Engine: 8 clusters presentes, política AI diferenciada e catálogo 100% saudável', async () => {
  assert.equal(SEED_GEO_ARTICLES.length >= 8, true);
  const clusters = new Set(SEED_GEO_ARTICLES.map((a) => a.clusterSlug));
  assert.equal(clusters.size, 8);

  // Crawlers de busca permitidos vs treinamento restrito por padrão
  const oaiSearch = DEFAULT_CRAWLER_POLICY.find((c) => c.userAgent === 'OAI-SearchBot');
  const gptBot = DEFAULT_CRAWLER_POLICY.find((c) => c.userAgent === 'GPTBot');
  assert.equal(oaiSearch?.allowed, true);
  assert.equal(gptBot?.allowed, false);

  const audit = await evaluateSeoHealth();
  assert.equal(audit.p0Count, 0);
  assert.equal(audit.healthScore, 100);
  assert.ok(audit.pagesScanned >= 30);

  // Garante ausência de public/robots.txt duplicado
  assert.equal(fs.existsSync(new URL('../public/robots.txt', import.meta.url)), false);
});
