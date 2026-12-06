import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = buildPageMetadata({
  title: 'Promoções e Ofertas de Aluguel de Carros | Europcar Brasil',
  description:
    'Confira ofertas vigentes e condições promocionais de aluguel de carros no Brasil e exterior diretamente pelo portal oficial Europcar Brasil.',
  path: '/promocoes',
});

export default function PromocoesLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
