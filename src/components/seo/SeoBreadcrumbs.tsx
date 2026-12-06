import Link from 'next/link';

export interface BreadcrumbItem {
  name: string;
  path: string;
}

export default function SeoBreadcrumbs({ items }: { items: BreadcrumbItem[] }) {
  return (
    <nav aria-label="Breadcrumb" className="text-xs text-gray-500 mb-6 flex flex-wrap items-center gap-2">
      {items.map((item, idx) => {
        const isLast = idx === items.length - 1;
        return (
          <span key={item.path} className="inline-flex items-center gap-2">
            {idx > 0 && <span aria-hidden="true">/</span>}
            {isLast ? (
              <span className="font-semibold text-gray-800">{item.name}</span>
            ) : (
              <Link href={item.path} className="hover:text-[#008d36] underline-offset-2 hover:underline">
                {item.name}
              </Link>
            )}
          </span>
        );
      })}
    </nav>
  );
}
