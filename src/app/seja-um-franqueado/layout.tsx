import type { Metadata } from 'next';
import { buildPageMetadata } from '@/lib/seo/metadata';

export const metadata: Metadata = buildPageMetadata({
  title: 'Seja um Franqueado Europcar Brasil — Oportunidade de Mobilidade',
  description:
    'Leve a bandeira global Europcar para a sua região no Brasil. Conheça o modelo operacional de franquia e cadastre sua proposta.',
  path: '/seja-um-franqueado',
});

export default function SejaUmFranqueadoLayout({ children }: { children: React.ReactNode }) {
  return <>{children}</>;
}
