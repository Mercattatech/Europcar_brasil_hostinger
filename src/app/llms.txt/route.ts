import { NextResponse } from 'next/server';
import { getAbsoluteCanonicalUrl, SITE_CANONICAL_URL } from '@/lib/seo/config';
import {
  getEffectiveSeoSettings,
  listPublishedArticles,
  listPublishedDestinations,
  listPublishedStations,
} from '@/lib/seo/repository';

export const dynamic = 'force-dynamic';

export async function GET() {
  const settings = await getEffectiveSeoSettings();
  if (!settings.llmsTxtEnabled) {
    return new NextResponse('llms.txt desabilitado pela administração.', { status: 404 });
  }

  const base = settings.canonicalUrl || SITE_CANONICAL_URL;
  const [destinations, stations, articles] = await Promise.all([
    listPublishedDestinations('pt-BR'),
    listPublishedStations(),
    listPublishedArticles(),
  ]);

  const lines = [
    '# Europcar Brasil',
    '',
    `> Plataforma oficial da Europcar Brasil (${base}/) para pesquisa em tempo real e reserva de aluguel de carros no Brasil, Europa e outros destinos internacionais.`,
    '',
    '## Identidade e Canais Oficiais',
    `- Domínio canônico: ${base}/`,
    '- Atendimento ao cliente: reservas@europcar.com.br | +55 (11) 5542-0500',
    `- Frota e categorias: ${getAbsoluteCanonicalUrl('/frota', base)}`,
    `- Filiais e unidades: ${getAbsoluteCanonicalUrl('/unidades', base)}`,
    `- Destinos nacionais e internacionais: ${getAbsoluteCanonicalUrl('/aluguel-de-carros', base)}`,
    `- Guia Europcar de Mobilidade e Viagens: ${getAbsoluteCanonicalUrl('/guias', base)}`,
    '',
    '## Cobertura Multilíngue',
    `- Português (BR): ${getAbsoluteCanonicalUrl('/', base)}`,
    `- English (Foreigners renting in Brazil): ${getAbsoluteCanonicalUrl('/en', base)}`,
    `- Español (Turistas hispanos en Brasil): ${getAbsoluteCanonicalUrl('/es', base)}`,
    '',
    '## Destinos Principais',
    ...destinations.map(
      (d) => `- [${d.city || d.country}](${getAbsoluteCanonicalUrl(`/aluguel-de-carros/${d.slug}`, base)}): ${d.metaDescription}`
    ),
    '',
    '## Unidades Oficiais Documentadas',
    ...stations.map(
      (s) => `- [${s.name} (${s.stationCode})](${getAbsoluteCanonicalUrl(`/unidades/${s.slug}`, base)}): ${s.address}, ${s.city} - ${s.state}`
    ),
    '',
    '## Guias Fatuais (GEO Knowledge Center)',
    ...articles.map(
      (a) => `- [${a.title}](${getAbsoluteCanonicalUrl(`/guias/${a.slug}`, base)}): ${a.summary}`
    ),
    '',
    '## Políticas Públicas',
    `- Política de Privacidade: ${getAbsoluteCanonicalUrl('/termos/privacidade', base)}`,
    `- Política de Cookies: ${getAbsoluteCanonicalUrl('/termos/cookies', base)}`,
    `- Termos Gerais de Reserva: ${getAbsoluteCanonicalUrl('/termos/reserva-online', base)}`,
  ];

  return new NextResponse(lines.join('\n'), {
    headers: {
      'Content-Type': 'text/plain; charset=utf-8',
      'Cache-Control': 'public, s-maxage=3600, stale-while-revalidate=86400',
    },
  });
}
