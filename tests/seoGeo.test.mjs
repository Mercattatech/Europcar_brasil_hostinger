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
import {
  DEFAULT_OG_DESCRIPTION,
  DEFAULT_OG_IMAGE_ALT,
  DEFAULT_OG_IMAGE_HEIGHT,
  DEFAULT_OG_IMAGE_TYPE,
  DEFAULT_OG_IMAGE_URL,
  DEFAULT_OG_IMAGE_WIDTH,
  DEFAULT_OG_TITLE,
  DEFAULT_ROOT_METADATA,
  SITE_NAME,
  buildPageMetadata,
  buildPrivatePageMetadata,
  resolveOgImage,
} from '../src/lib/seo/metadata.ts';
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
import {
  mergePublishedDestinations,
  mergePublishedStations,
} from '../src/lib/seo/repository.ts';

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

test('Open Graph & Twitter Cards: imagem institucional explícita, override seguro e proteção de rotas privadas', () => {
  const m = buildPageMetadata({
    title: DEFAULT_OG_TITLE,
    description: DEFAULT_OG_DESCRIPTION,
    path: '/',
    locale: 'pt-BR',
  });

  // Open Graph obrigatório
  assert.equal(m.openGraph?.title, 'Aluguel de Carros no Brasil e Exterior | Europcar');
  assert.equal(
    m.openGraph?.description,
    'Alugue seu carro no Brasil, na Europa e em outros destinos internacionais. Reserve pelo site oficial da Europcar Brasil.'
  );
  assert.equal(m.openGraph?.type, 'website');
  assert.equal(m.openGraph?.url, `${SITE_CANONICAL_URL}/`);
  assert.equal(m.openGraph?.siteName, SITE_NAME);
  assert.equal(m.openGraph?.locale, 'pt_BR');
  assert.ok(Array.isArray(m.openGraph?.images) && m.openGraph.images.length === 1);
  const ogImg = m.openGraph.images[0];
  assert.equal(ogImg.url, DEFAULT_OG_IMAGE_URL);
  assert.equal(ogImg.secureUrl, DEFAULT_OG_IMAGE_URL);
  assert.equal(ogImg.width, DEFAULT_OG_IMAGE_WIDTH);
  assert.equal(ogImg.height, DEFAULT_OG_IMAGE_HEIGHT);
  assert.equal(ogImg.type, DEFAULT_OG_IMAGE_TYPE);
  assert.equal(ogImg.alt, DEFAULT_OG_IMAGE_ALT);

  // Twitter / X Cards obrigatório
  assert.equal(m.twitter?.card, 'summary_large_image');
  assert.equal(m.twitter?.title, m.openGraph?.title);
  assert.equal(m.twitter?.description, m.openGraph?.description);
  assert.ok(Array.isArray(m.twitter?.images) && m.twitter.images.length === 1);
  assert.equal(m.twitter.images[0].url, DEFAULT_OG_IMAGE_URL);
  assert.equal(m.twitter.images[0].alt, DEFAULT_OG_IMAGE_ALT);

  // Root metadata fallback consistente
  assert.equal(DEFAULT_ROOT_METADATA.openGraph?.images?.[0]?.url, DEFAULT_OG_IMAGE_URL);
  assert.equal(DEFAULT_ROOT_METADATA.twitter?.images?.[0]?.url, DEFAULT_OG_IMAGE_URL);
  assert.equal(m.facebook?.appId, '24795114410148961');
  assert.equal(DEFAULT_ROOT_METADATA.facebook?.appId, '24795114410148961');

  // Override customizado e bloqueio de URLs inseguras / Unsplash
  const customPng = resolveOgImage({ ogImage: '/banners/promo-europa.png', ogImageAlt: 'Promo Europa' });
  assert.equal(customPng.url, `${SITE_CANONICAL_URL}/banners/promo-europa.png`);
  assert.equal(customPng.secureUrl, `${SITE_CANONICAL_URL}/banners/promo-europa.png`);
  assert.equal(customPng.type, 'image/png');
  assert.equal(customPng.alt, 'Promo Europa');

  const unsplashFallback = resolveOgImage({
    ogImage: 'https://images.unsplash.com/photo-1549317661-bd32c8ce0db2?q=80&w=2070',
  });
  assert.equal(unsplashFallback.url, DEFAULT_OG_IMAGE_URL);

  const unsafeFallback = resolveOgImage({ ogImage: 'javascript:alert(1)' });
  assert.equal(unsafeFallback.url, DEFAULT_OG_IMAGE_URL);

  // Rotas privadas: noindex, nofollow e OG institucional sem dados sensíveis
  const priv = buildPrivatePageMetadata({ title: 'Checkout de Reserva' });
  assert.equal(priv.robots?.index, false);
  assert.equal(priv.robots?.follow, false);
  assert.equal(priv.openGraph?.url, `${SITE_CANONICAL_URL}/`);
  assert.equal(priv.openGraph?.images?.[0]?.url, DEFAULT_OG_IMAGE_URL);
  assert.equal(priv.twitter?.images?.[0]?.url, DEFAULT_OG_IMAGE_URL);
  assert.equal(priv.facebook?.appId, '24795114410148961');

  // Valida arquivo físico public/og-europcar-brasil.jpg (JPEG 1200x630)
  const imgBuf = fs.readFileSync(new URL('../public/og-europcar-brasil.jpg', import.meta.url));
  assert.equal(imgBuf[0], 0xff);
  assert.equal(imgBuf[1], 0xd8);
  assert.ok(imgBuf.length < 200_000, 'Imagem OG deve ser otimizada (< 200 KB)');

  // Extrai dimensões reais do marcador SOF0/SOF2 JPEG
  let offset = 2;
  let width = 0;
  let height = 0;
  while (offset < imgBuf.length) {
    if (imgBuf[offset] !== 0xff) break;
    const marker = imgBuf[offset + 1];
    if (marker === 0xc0 || marker === 0xc2) {
      height = imgBuf.readUInt16BE(offset + 5);
      width = imgBuf.readUInt16BE(offset + 7);
      break;
    }
    const len = imgBuf.readUInt16BE(offset + 2);
    offset += 2 + len;
  }
  assert.equal(width, 1200);
  assert.equal(height, 630);
});

test('Lojas ativas: GIGT01/Galeão e Rio de Janeiro removidos do seed e overrides ARCHIVED suprimem seed', () => {
  // Seed não contém mais Galeão (GIGT01) nem páginas de rio-de-janeiro sem loja
  assert.equal(
    SEED_STATIONS.some((s) => s.stationCode === 'GIGT01' || s.slug === 'aeroporto-galeao-gigt01'),
    false,
    'SEED_STATIONS não deve conter GIGT01 / aeroporto-galeao-gigt01'
  );
  assert.equal(
    SEED_DESTINATIONS.some((d) => d.slug === 'rio-de-janeiro' || d.stationCode === 'GIGT01'),
    false,
    'SEED_DESTINATIONS não deve conter rio-de-janeiro / GIGT01'
  );
  assert.equal('br-rio' in HREFLANG_MAP, false, 'HREFLANG_MAP não deve conter br-rio');

  // mergePublishedStations remove seed quando banco tem ARCHIVED/DRAFT/indexable=false e adiciona nova PUBLISHED
  const mergedStations = mergePublishedStations(SEED_STATIONS, [
    { slug: 'aeroporto-guarulhos-grut01', status: 'ARCHIVED', indexable: false },
    {
      slug: 'aeroporto-viracopos-vcpt01',
      stationCode: 'VCPT01',
      name: 'Europcar Viracopos (VCPT01)',
      address: 'Rod. Santos Dumont',
      city: 'Campinas',
      state: 'SP',
      country: 'BR',
      phone: '+55 (11) 5542-0500',
      metaTitle: 'VCPT01',
      metaDescription: 'VCPT01',
      status: 'PUBLISHED',
      indexable: true,
      updatedAt: new Date(),
    },
  ]);
  assert.equal(mergedStations.some((s) => s.slug === 'aeroporto-guarulhos-grut01'), false);
  assert.equal(mergedStations.some((s) => s.slug === 'aeroporto-viracopos-vcpt01'), true);

  // mergePublishedDestinations remove destino do seed quando banco marca ARCHIVED ou indexable=false
  const mergedDests = mergePublishedDestinations(
    SEED_DESTINATIONS,
    [
      { locale: 'pt-BR', slug: 'sao-paulo', status: 'ARCHIVED', indexable: false },
      { locale: 'pt-BR', slug: 'guarulhos', status: 'DRAFT', indexable: true },
      { locale: 'pt-BR', slug: 'lisboa', status: 'PUBLISHED', indexable: false },
    ],
    'pt-BR'
  );
  assert.equal(mergedDests.some((d) => d.slug === 'sao-paulo'), false);
  assert.equal(mergedDests.some((d) => d.slug === 'guarulhos'), false);
  assert.equal(mergedDests.some((d) => d.slug === 'lisboa'), false);
  assert.equal(mergedDests.some((d) => d.slug === 'porto'), true);
});
