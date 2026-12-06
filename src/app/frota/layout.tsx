import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = buildPageMetadata({
  title: 'Frota de Veículos Europcar Brasil — Categorias e Grupos ACRISS',
  description:
    'Conheça as categorias de veículos da Europcar Brasil: econômicos, automáticos, SUVs, executivos e minivans para locação no Brasil e no exterior.',
  path: '/frota',
});

export default function FrotaLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
