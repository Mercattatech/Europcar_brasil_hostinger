'use client';

import { useRouter } from 'next/navigation';

export default function DestinationBookingCta({
  stationCode,
  stationName,
  label = 'Consultar disponibilidade e preços em tempo real',
  locale = 'pt-BR',
}: {
  stationCode?: string;
  stationName?: string;
  label?: string;
  locale?: 'pt-BR' | 'en' | 'es';
}) {
  const router = useRouter();

  const handleClick = () => {
    try {
      if (stationCode) {
        sessionStorage.setItem(
          'europcar_prefill_station',
          JSON.stringify({ stationCode, stationName: stationName || stationCode })
        );
      }
    } catch {
      // non-blocking
    }
    const qs = stationCode ? `?station=${encodeURIComponent(stationCode)}` : '';
    router.push(`/${qs}`);
  };

  return (
    <div className="bg-[#008d36] text-white rounded-2xl p-6 md:p-8 flex flex-col md:flex-row items-start md:items-center justify-between gap-4 shadow-lg">
      <div>
        <p className="text-xs font-bold uppercase tracking-wider text-white/80 mb-1">
          {locale === 'en'
            ? 'Live Official Booking Engine'
            : locale === 'es'
            ? 'Motor Oficial de Reservas en Tiempo Real'
            : 'Motor Oficial de Reservas em Tempo Real'}
        </p>
        <h3 className="text-xl font-black">
          {stationName
            ? `${locale === 'en' ? 'Selected station' : locale === 'es' ? 'Oficina seleccionada' : 'Estação selecionada'}: ${stationName} (${stationCode})`
            : locale === 'en'
            ? 'Check real-time availability and rates'
            : locale === 'es'
            ? 'Consulta disponibilidad y tarifas reales'
            : 'Consulte tarifas reais para suas datas'}
        </h3>
      </div>
      <button
        type="button"
        onClick={handleClick}
        className="bg-[#ffcc00] hover:bg-yellow-400 text-gray-900 font-black px-6 py-3.5 rounded-xl text-sm transition-colors whitespace-nowrap shadow"
      >
        {label} →
      </button>
    </div>
  );
}
