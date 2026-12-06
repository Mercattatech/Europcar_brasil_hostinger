import type { Metadata } from 'next';
import HomeClient from '@/components/home/HomeClient';
import { buildPageMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = buildPageMetadata({
  title: 'Aluguel de Carros no Brasil e Exterior | Europcar',
  description:
    'Alugue seu carro no Brasil, Europa e outros destinos internacionais. Reserve pelo site oficial da Europcar Brasil e conheça as condições de pagamento.',
  path: '/',
  locale: 'pt-BR',
  alternatesLanguages: {
    'pt-BR': '/',
    en: '/en',
    es: '/es',
    'x-default': '/',
  },
});

export default function HomePage() {
  return <HomeClient />;
}
