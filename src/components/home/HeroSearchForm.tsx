"use client";

import { useState, useEffect, useRef } from "react";
import { useLanguage } from "@/lib/i18n/LanguageContext";
import StationDetailPanel from "./StationDetailPanel";

const TIMES = Array.from({ length: 24 * 4 }).map((_, i) => {
  const h = Math.floor(i / 4)
    .toString()
    .padStart(2, "0");
  const m = ((i % 4) * 15).toString().padStart(2, "0");
  return `${h}:${m}`;
});

const AGES = [
  ...Array.from({ length: 8 }, (_, i) => 18 + i).map(String),
  "26+",
];

const COUNTRIES = [
  { code: "BR", name: "Brasil", emoji: "🇧🇷" },
  { code: "AR", name: "Argentina", emoji: "🇦🇷" },
  { code: "US", name: "Estados Unidos", emoji: "🇺🇸" },
  { code: "CA", name: "Canadá", emoji: "🇨🇦" },
  { code: "MX", name: "México", emoji: "🇲🇽" },
  { code: "AL", name: "Albânia", emoji: "🇦🇱" },
  { code: "AD", name: "Andorra", emoji: "🇦🇩" },
  { code: "AM", name: "Armênia", emoji: "🇦🇲" },
  { code: "AT", name: "Áustria", emoji: "🇦🇹" },
  { code: "BY", name: "Bielorrússia", emoji: "🇧🇾" },
  { code: "BE", name: "Bélgica", emoji: "🇧🇪" },
  { code: "BA", name: "Bósnia e Herzegovina", emoji: "🇧🇦" },
  { code: "BG", name: "Bulgária", emoji: "🇧🇬" },
  { code: "HR", name: "Croácia", emoji: "🇭🇷" },
  { code: "CY", name: "Chipre", emoji: "🇨🇾" },
  { code: "CZ", name: "República Checa", emoji: "🇨🇿" },
  { code: "DK", name: "Dinamarca", emoji: "🇩🇰" },
  { code: "EE", name: "Estônia", emoji: "🇪🇪" },
  { code: "FI", name: "Finlândia", emoji: "🇫🇮" },
  { code: "FR", name: "França", emoji: "🇫🇷" },
  { code: "GE", name: "Geórgia", emoji: "🇬🇪" },
  { code: "DE", name: "Alemanha", emoji: "🇩🇪" },
  { code: "GR", name: "Grécia", emoji: "🇬🇷" },
  { code: "HU", name: "Hungria", emoji: "🇭🇺" },
  { code: "IS", name: "Islândia", emoji: "🇮🇸" },
  { code: "IE", name: "Irlanda", emoji: "🇮🇪" },
  { code: "IT", name: "Itália", emoji: "🇮🇹" },
  { code: "KZ", name: "Cazaquistão", emoji: "🇰🇿" },
  { code: "XK", name: "Kosovo", emoji: "🇽🇰" },
  { code: "LV", name: "Letônia", emoji: "🇱🇻" },
  { code: "LI", name: "Liechtenstein", emoji: "🇱🇮" },
  { code: "LT", name: "Lituânia", emoji: "🇱🇹" },
  { code: "LU", name: "Luxemburgo", emoji: "🇱🇺" },
  { code: "MT", name: "Malta", emoji: "🇲🇹" },
  { code: "MD", name: "Moldávia", emoji: "🇲🇩" },
  { code: "MC", name: "Mônaco", emoji: "🇲🇨" },
  { code: "ME", name: "Montenegro", emoji: "🇲🇪" },
  { code: "NL", name: "Países Baixos", emoji: "🇳🇱" },
  { code: "MK", name: "Macedônia do Norte", emoji: "🇲🇰" },
  { code: "NO", name: "Noruega", emoji: "🇳🇴" },
  { code: "PL", name: "Polônia", emoji: "🇵🇱" },
  { code: "PT", name: "Portugal", emoji: "🇵🇹" },
  { code: "RO", name: "Romênia", emoji: "🇷🇴" },
  { code: "RU", name: "Rússia", emoji: "🇷🇺" },
  { code: "SM", name: "San Marino", emoji: "🇸🇲" },
  { code: "RS", name: "Sérvia", emoji: "🇷🇸" },
  { code: "SK", name: "Eslováquia", emoji: "🇸🇰" },
  { code: "SI", name: "Eslovênia", emoji: "🇸🇮" },
  { code: "ES", name: "Espanha", emoji: "🇪🇸" },
  { code: "SE", name: "Suécia", emoji: "🇸🇪" },
  { code: "CH", name: "Suíça", emoji: "🇨🇭" },
  { code: "TR", name: "Turquia", emoji: "🇹🇷" },
  { code: "UA", name: "Ucrânia", emoji: "🇺🇦" },
  { code: "GB", name: "Reino Unido", emoji: "🇬🇧" },
  { code: "VA", name: "Vaticano", emoji: "🇻🇦" },
];

export default function HeroSearchForm() {
  const { t } = useLanguage();
  const [pickupLocation, setPickupLocation] = useState("");
  const [stationCountryCode, setStationCountryCode] = useState("");
  const [stationQuery, setStationQuery] = useState("");
  const [stations, setStations] = useState<any[]>([]);
  const [showStationsList, setShowStationsList] = useState(false);
  const [hoveredStation, setHoveredStation] = useState<any>(null);
  const [stationDetail, setStationDetail] = useState<any>(null);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const detailCacheRef = useRef<Record<string, any>>({});
  const pickupStationRef = useRef<HTMLDivElement>(null);
  const isSelectingPickupRef = useRef(false);
  const isSelectingReturnRef = useRef(false);

  const handleSelectPickupStation = (station: any) => {
    if (!station) return;
    isSelectingPickupRef.current = true;
    setPickupLocation(station.code);
    setStationCountryCode(station.countryCode || '');
    setStationQuery(station.name);
    setShowStationsList(false);
  };

  const handleSelectReturnStation = (station: any) => {
    if (!station) return;
    isSelectingReturnRef.current = true;
    setReturnLocation(station.code);
    setReturnStationQuery(station.name);
    setShowReturnStationsList(false);
  };

  // Return station (One-Way)
  const [returnLocation, setReturnLocation] = useState("");
  const [returnStationQuery, setReturnStationQuery] = useState("");
  const [returnStations, setReturnStations] = useState<any[]>([]);
  const [showReturnStationsList, setShowReturnStationsList] = useState(false);
  const [hoveredReturnStation, setHoveredReturnStation] = useState<any>(null);
  const [returnStationDetail, setReturnStationDetail] = useState<any>(null);
  const [loadingReturnDetail, setLoadingReturnDetail] = useState(false);
  const returnDetailCacheRef = useRef<Record<string, any>>({});
  const returnStationRef = useRef<HTMLDivElement>(null);

  const [pickupDate, setPickupDate] = useState("");
  const [pickupTime, setPickupTime] = useState("10:00");
  const [returnDate, setReturnDate] = useState("");
  const [returnTime, setReturnTime] = useState("10:00");

  const [age, setAge] = useState("26+");
  const [country, setCountry] = useState("BR");
  const [sameReturnLocation, setSameReturnLocation] = useState(true);

  // Tarifa Popover
  const [showTariffPopover, setShowTariffPopover] = useState(false);
  const [tarifNumber, setTarifNumber] = useState("");

  // Cupom de desconto
  const [showCouponField, setShowCouponField] = useState(false);
  const [couponCode, setCouponCode] = useState("");
  const [couponValid, setCouponValid] = useState<boolean | null>(null);
  const [couponMessage, setCouponMessage] = useState("");
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponLabel, setCouponLabel] = useState("");
  const [couponDetails, setCouponDetails] = useState<{
    nationalDiscountPercent?: number | null;
    internationalDiscountPercent?: number | null;
    requirePremiumForInternational?: boolean;
  } | null>(null);

  const validateCouponCode = async (code: string) => {
    const normalized = code.toUpperCase().trim();
    if (!normalized) return;
    setCouponLoading(true);
    setCouponValid(null);
    setCouponMessage("");
    try {
      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: normalized,
          orderValue: 0,
          stationCountry: stationCountryCode || undefined,
          pickupStation: pickupLocation || undefined,
        }),
      });
      const data = await res.json();
      if (data.valid) {
        setCouponValid(true);
        setCouponCode(data.code || normalized);
        setCouponMessage(data.message || "Cupom válido!");
        setCouponLabel(data.discountLabel || data.benefitHeadline || "");
        setCouponDetails({
          nationalDiscountPercent: data.nationalDiscountPercent ?? null,
          internationalDiscountPercent: data.internationalDiscountPercent ?? null,
          requirePremiumForInternational: data.requirePremiumForInternational !== false,
        });
        document.cookie = `ref_code=${data.code || normalized};path=/;max-age=${60*60*24*30};samesite=lax`;
      } else {
        setCouponValid(false);
        setCouponDetails(null);
        setCouponMessage(data.message || "Cupom inválido.");
      }
    } catch {
      setCouponValid(false);
      setCouponDetails(null);
      setCouponMessage("Erro ao validar. Tente novamente.");
    }
    setCouponLoading(false);
  };

  const removeCouponHome = () => {
    setCouponCode("");
    setCouponValid(null);
    setCouponMessage("");
    setCouponLabel("");
    setCouponDetails(null);
    document.cookie = "ref_code=;path=/;max-age=0";
  };
  const popoverRef = useRef<HTMLDivElement>(null);

  // Auto-fill contractID or coupon/ref from URL
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const urlParams = new URLSearchParams(window.location.search);
      const contractFromURL = urlParams.get('contractID');
      if (contractFromURL) {
        setTarifNumber(contractFromURL);
        setShowTariffPopover(true);
      }
      const couponFromURL = (urlParams.get('coupon') || urlParams.get('cupom') || urlParams.get('ref') || '').trim().toUpperCase();
      if (couponFromURL) {
        setCouponCode(couponFromURL);
        validateCouponCode(couponFromURL);
      }
    }
  // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Date Picker Custom Popover
  const [showDatePicker, setShowDatePicker] = useState(false);

  // Data de hoje calculada em tempo real (garante que ontem nunca fique selecionável)
  const getLocalToday = () => {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, "0");
    const d = String(now.getDate()).padStart(2, "0");
    return `${y}-${m}-${d}`;
  };

  const [minPickupDate, setMinPickupDate] = useState<string>(getLocalToday);

  // Atualiza a data mínima no carregamento e ao focar a aba (evita cache de dia anterior)
  useEffect(() => {
    const syncToday = () => {
      const today = getLocalToday();
      setMinPickupDate(today);
      setPickupDate(prev => (prev && prev < today ? today : prev));
    };
    syncToday();
    window.addEventListener("focus", syncToday);
    const interval = setInterval(syncToday, 60000); // Checa a cada minuto
    return () => {
      window.removeEventListener("focus", syncToday);
      clearInterval(interval);
    };
  }, []);

  // Se a retirada for hoje e o horário padrão já passou, avança para horário futuro seguro
  useEffect(() => {
    if (pickupDate && pickupDate === minPickupDate) {
      const now = new Date();
      const currentHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      if (pickupTime <= currentHM) {
        now.setHours(now.getHours() + 2);
        const h = Math.min(23, now.getHours()).toString().padStart(2, "0");
        const m = (Math.ceil(now.getMinutes() / 15) * 15 % 60).toString().padStart(2, "0");
        const safeSlot = `${h}:${m}`;
        const found = TIMES.find(t => t >= safeSlot && t > currentHM) || TIMES[TIMES.length - 1];
        setPickupTime(found);
      }
    }
  }, [pickupDate, minPickupDate]);

  // Fetch stations on type
  useEffect(() => {
    if (isSelectingPickupRef.current) {
      isSelectingPickupRef.current = false;
      return;
    }
    if (stationQuery.length > 2) {
      const fetchStations = async () => {
        try {
          const res = await fetch(
            `/api/europcar/getStations?q=${encodeURIComponent(stationQuery)}`,
          );
          const data = await res.json();
          setStations(data.stations || []);
          setShowStationsList(true);
          if (data.stations && data.stations.length > 0) {
            setHoveredStation(data.stations[0]);
          }
        } catch (e) {
          console.error(e);
        }
      };
      const debounce = setTimeout(fetchStations, 400);
      return () => clearTimeout(debounce);
    } else {
      setShowStationsList(false);
      setHoveredStation(null);
    }
  }, [stationQuery]);

  // Fetch return stations on type (One-Way)
  useEffect(() => {
    if (sameReturnLocation) return;
    if (isSelectingReturnRef.current) {
      isSelectingReturnRef.current = false;
      return;
    }
    if (returnStationQuery.length > 2) {
      const fetchStations = async () => {
        try {
          const res = await fetch(
            `/api/europcar/getStations?q=${encodeURIComponent(returnStationQuery)}`,
          );
          const data = await res.json();
          setReturnStations(data.stations || []);
          setShowReturnStationsList(true);
          if (data.stations && data.stations.length > 0) {
            setHoveredReturnStation(data.stations[0]);
          }
        } catch (e) {
          console.error(e);
        }
      };
      const debounce = setTimeout(fetchStations, 400);
      return () => clearTimeout(debounce);
    } else {
      setShowReturnStationsList(false);
      setHoveredReturnStation(null);
    }
  }, [returnStationQuery, sameReturnLocation]);

  // Fetch detailed station info (opening hours) when hovering
  useEffect(() => {
    if (!hoveredStation?.code) { setStationDetail(null); return; }
    const code = hoveredStation.code;
    // Use cache to avoid repeated calls
    if (detailCacheRef.current[code]) {
      setStationDetail(detailCacheRef.current[code]);
      return;
    }
    let active = true;
    setStationDetail(null);
    setLoadingDetail(true);
    const timer = setTimeout(() => {
      fetch(`/api/europcar/getStation?code=${code}`)
        .then(r => r.json())
        .then(d => {
          if (d.station) {
            detailCacheRef.current[code] = d.station;
            if (active) setStationDetail(d.station);
          }
        })
        .catch(() => {})
        .finally(() => { if (active) setLoadingDetail(false); });
    }, 200); // small debounce to avoid firing on fast mouse movements
    return () => { active = false; clearTimeout(timer); };
  }, [hoveredStation]);

  // Fetch return station detail when hovering (One-Way)
  useEffect(() => {
    if (!hoveredReturnStation?.code) { setReturnStationDetail(null); return; }
    const code = hoveredReturnStation.code;
    if (returnDetailCacheRef.current[code]) {
      setReturnStationDetail(returnDetailCacheRef.current[code]);
      return;
    }
    let active = true;
    setReturnStationDetail(null);
    setLoadingReturnDetail(true);
    const timer = setTimeout(() => {
      fetch(`/api/europcar/getStation?code=${code}`)
        .then(r => r.json())
        .then(d => {
          if (d.station) {
            returnDetailCacheRef.current[code] = d.station;
            if (active) setReturnStationDetail(d.station);
          }
        })
        .catch(() => {})
        .finally(() => { if (active) setLoadingReturnDetail(false); });
    }, 200);
    return () => { active = false; clearTimeout(timer); };
  }, [hoveredReturnStation]);

  // Handle outside click popovers
  useEffect(() => {
    function handleClickOutside(event: any) {
      if (popoverRef.current && !popoverRef.current.contains(event.target)) {
        setShowTariffPopover(false);
      }
      if (pickupStationRef.current && !pickupStationRef.current.contains(event.target)) {
        setShowStationsList(false);
      }
      if (returnStationRef.current && !returnStationRef.current.contains(event.target)) {
        setShowReturnStationsList(false);
      }
    }
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();

    if (!pickupLocation) {
      alert(t('hero.alertPickup'));
      return;
    }
    if (!sameReturnLocation && !returnLocation) {
      alert(t('hero.alertReturn'));
      return;
    }
    if (!pickupDate) {
      alert(t('hero.alertPickupDate'));
      return;
    }
    // Defesa extra: o widget nativo <input type="date"> pode desincronizar do
    // valor controlado pelo React em alguns navegadores (ex: dígitos extras
    // digitados no campo de ano antes de dia/mês estarem preenchidos). Nunca
    // confiar cegamente no valor — revalidar o formato e o ano antes de usar.
    const isSaneDate = (d: string) => {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(d)) return false;
      const year = parseInt(d.slice(0, 4), 10);
      return year >= 2000 && year <= 2099;
    };
    if (!isSaneDate(pickupDate)) {
      alert(t('hero.alertPickupDateInvalid'));
      return;
    }
    if (returnDate && !isSaneDate(returnDate)) {
      alert(t('hero.alertReturnDateInvalid'));
      return;
    }
    if (minPickupDate && pickupDate < minPickupDate) {
      alert(`A data mínima de retirada é ${minPickupDate}. Por favor selecione uma data válida.`);
      return;
    }

    // Validação para retiradas no mesmo dia: horário não pode ser no passado
    if (pickupDate === minPickupDate) {
      const now = new Date();
      const currentHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
      if (pickupTime < currentHM) {
        alert("Para retiradas no mesmo dia, selecione um horário posterior ao horário atual.");
        return;
      }
    }

    const fmt = (d: string) => d.replace(/-/g, "");
    const fmtTime = (t: string) => t.replace(":", "");

    // Garantir returnDate >= pickupDate (mesma data = 1 dia de aluguel)
    let effectiveReturn = returnDate;
    if (!effectiveReturn || effectiveReturn < pickupDate) {
      const d = new Date(pickupDate);
      d.setDate(d.getDate() + 1);
      effectiveReturn = d.toISOString().split("T")[0];
    }

    const params = new URLSearchParams({
      pickup:      pickupLocation,
      return:      sameReturnLocation ? pickupLocation : (returnLocation || pickupLocation),
      date:        fmt(pickupDate),
      returnDate:  fmt(effectiveReturn),
      time:        fmtTime(pickupTime),
      returnTime:  fmtTime(returnTime),
      country:     country,
      countryName: COUNTRIES.find(c => c.code === country)?.name ?? country,
      age:         age,
    });
    if (stationCountryCode) params.set("stationCountry", stationCountryCode);
    if (tarifNumber) params.set("contractID", tarifNumber);
    const activeCouponForSearch = couponValid === true ? couponCode.trim().toUpperCase() : "";
    if (activeCouponForSearch) params.set("coupon", activeCouponForSearch);

    // Journey tracking — Step 1: Search
    try {
      let sessionId = sessionStorage.getItem("europcar_journey_session");
      if (!sessionId) {
        sessionId = crypto.randomUUID();
        sessionStorage.setItem("europcar_journey_session", sessionId);
      }
      // Find station name from the return dropdown too
      const returnStationName = !sameReturnLocation ? returnStationQuery : stationQuery;
      fetch("/api/journey/track", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionId,
          step: 1,
          pickupStation: pickupLocation,
          pickupStationName: stationQuery,
          returnStation: sameReturnLocation ? pickupLocation : (returnLocation || pickupLocation),
          returnStationName: sameReturnLocation ? stationQuery : returnStationName,
          pickupDate: fmt(pickupDate),
          returnDate: fmt(effectiveReturn),
          pickupTime: fmtTime(pickupTime),
          returnTime: fmtTime(returnTime),
          country,
          contractID: tarifNumber || null,
          ...(activeCouponForSearch ? { couponCode: activeCouponForSearch } : {}),
        }),
      }).catch(() => {});
    } catch {}

    window.location.href = `/reservation/vehicles?${params.toString()}`;
  };

  const selectedCountryEmoji =
    COUNTRIES.find((c) => c.code === country)?.emoji || "🌎";

  return (
    <div className="bg-white rounded-xl shadow-[0_10px_40px_rgba(0,0,0,0.2)] overflow-visible p-4 sm:p-6 md:p-8 relative mt-0">
      <h2 className="text-gray-900 font-bold mb-4 text-base md:text-lg">
        {t('hero.vehicleType')}
      </h2>

      {/* Veículo Type Tabs */}
      <div className="flex gap-0 border border-gray-300 rounded inline-flex mb-6 md:mb-8">
        <button
          type="button"
          className="bg-[#008d36] text-white font-bold px-4 md:px-6 py-2 text-xs md:text-sm rounded shadow-sm flex items-center gap-1 md:gap-2"
        >
          🚗 {t('hero.car')}
        </button>
      </div>

      <form onSubmit={handleSearch}>
        {/* Main Grid Filters */}
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-4 md:gap-6 mb-6 md:mb-8">
          {/* Pickup Location + Return Location */}
          <div className="lg:col-span-2 relative">
            <div className="flex justify-between items-center mb-2">
              <label className="text-sm font-bold text-gray-900">
                {sameReturnLocation ? t('hero.pickupLocation') : t('hero.pickupLocationOnly')}
              </label>
              <label className="text-xs text-gray-400 font-bold flex items-center gap-1 cursor-pointer">
                <input
                  type="checkbox"
                  className="accent-[#008d36] w-4 h-4 rounded text-[#008d36] focus:ring-[#008d36] opacity-80"
                  checked={sameReturnLocation}
                  onChange={(e) => {
                    setSameReturnLocation(e.target.checked);
                    if (e.target.checked) {
                      setReturnLocation("");
                      setReturnStationQuery("");
                      setReturnStations([]);
                      setShowReturnStationsList(false);
                    }
                  }}
                />{" "}
                {t('hero.sameReturn')}
              </label>
            </div>


            {/* Pickup Station Field - always visible */}
            <div className="relative" ref={pickupStationRef}>
                <span className="absolute left-3 top-3.5 text-[#008d36]">
                  <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path>
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path>
                  </svg>
                </span>
                <input
                  type="text"
                  placeholder={sameReturnLocation ? t('hero.pickupPlaceholder') : t('hero.pickupPlaceholderShort')}
                  className="w-full pl-11 p-4 bg-white border border-gray-300 rounded-lg focus:ring-1 focus:ring-[#008d36] focus:border-[#008d36] outline-none text-base font-medium transition-all text-gray-900 placeholder-gray-400"
                  value={stationQuery}
                  onChange={(e) => {
                    setStationQuery(e.target.value);
                    if (!e.target.value) setPickupLocation("");
                  }}
                  required
                />

                {/* Dropdown Autocomplete - Pickup Station (Europcar style) */}
                {showStationsList && stations.length > 0 && (
                  <div className="absolute top-full left-0 w-[calc(100vw-2rem)] sm:w-full md:w-[840px] mt-1 bg-white flex flex-col md:flex-row shadow-2xl rounded-lg z-50 overflow-hidden border border-gray-200 max-h-[85vh] md:max-h-[500px]" style={{ height: 'auto' }}>
                    {/* Left: Station list */}
                    <div className="w-full md:w-[340px] flex flex-col border-b md:border-b-0 md:border-r border-gray-200 shrink-0 max-h-[280px] md:max-h-none overflow-y-auto">
                      <div className="bg-gray-50 font-bold text-[11px] text-gray-500 px-5 py-2.5 border-b border-gray-200 tracking-widest uppercase">Europcar Station</div>
                      <div className="flex-1 overflow-y-auto">
                        {stations.map((station) => (
                          <div
                            key={station.code}
                            className={`px-5 py-3.5 cursor-pointer text-sm border-b border-gray-100 flex items-center gap-3 transition-colors ${hoveredStation?.code === station.code ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                            onMouseEnter={() => setHoveredStation(station)}
                            onClick={() => handleSelectPickupStation(station)}
                          >
                            {/* Station type icon */}
                            {station.type === 'airport' ? (
                              <svg className="w-5 h-5 text-gray-400 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" /></svg>
                            ) : (
                              <svg className="w-5 h-5 text-gray-400 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M15 11V5l-3-3-3 3v2H3v14h18V11h-6zm-8 8H5v-2h2v2zm0-4H5v-2h2v2zm0-4H5V9h2v2zm6 8h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2V9h2v2zm0-4h-2V5h2v2zm6 12h-2v-2h2v2zm0-4h-2v-2h2v2z" /></svg>
                            )}
                            {/* Station name */}
                            <span className="flex-1 font-medium text-gray-800 text-[13px] truncate">{station.name}</span>
                            {/* Electric vehicles indicator — only shown when station has electric vehicles */}
                            {Boolean(station.hasElectricVehicles || detailCacheRef.current[station.code]?.hasElectricVehicles || detailCacheRef.current[station.code]?.features?.hasElectricVehicles) && (
                              <svg className="w-4 h-4 text-[#008d36] shrink-0" fill="currentColor" viewBox="0 0 24 24">
                                <title>Veículos elétricos disponíveis</title>
                                <path d="M7 2v11h3v9l7-12h-4l4-8z" />
                              </svg>
                            )}
                          </div>
                        ))}
                      </div>
                    </div>
                    {/* Right: Station detail panel (compartilhado com devolução) */}
                    <StationDetailPanel
                      hovered={hoveredStation}
                      detail={stationDetail}
                      loading={loadingDetail}
                      onSelect={handleSelectPickupStation}
                      t={t}
                    />
                  </div>
                )}
            </div>

            {/* Return Station Field - only when One-Way (mesmo padrão visual da retirada) */}
            {!sameReturnLocation && (
              <div className="relative mt-3" ref={returnStationRef}>
                <label className="text-sm font-bold text-gray-900 block mb-2">{t('hero.returnLocation')}</label>
                <div className="relative">
                  <span className="absolute left-3 top-3.5 text-[#008d36]">
                    <svg className="w-6 h-6" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M17.657 16.657L13.414 20.9a1.998 1.998 0 01-2.827 0l-4.244-4.243a8 8 0 1111.314 0z"></path>
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 11a3 3 0 11-6 0 3 3 0 016 0z"></path>
                    </svg>
                  </span>
                  <input
                    type="text"
                    placeholder="Cidade, endereço ou ponto de interesse"
                    className="w-full pl-11 p-4 bg-white border border-gray-300 rounded-lg focus:ring-1 focus:ring-[#008d36] focus:border-[#008d36] outline-none text-base font-medium transition-all text-gray-900 placeholder-gray-400"
                    value={returnStationQuery}
                    onChange={(e) => {
                      setReturnStationQuery(e.target.value);
                      if (!e.target.value) setReturnLocation("");
                    }}
                  />

                  {/* Dropdown Autocomplete - Return Station */}
                  {showReturnStationsList && returnStations.length > 0 && (
                    <div className="absolute top-full left-0 w-[calc(100vw-2rem)] sm:w-full md:w-[840px] mt-1 bg-white flex flex-col md:flex-row shadow-2xl rounded-lg z-50 overflow-hidden border border-gray-200 max-h-[85vh] md:max-h-[500px]">
                      <div className="w-full md:w-[340px] flex flex-col border-b md:border-b-0 md:border-r border-gray-200 shrink-0 max-h-[280px] md:max-h-none overflow-y-auto">
                        <div className="bg-gray-50 font-bold text-[11px] text-gray-500 px-5 py-2.5 border-b border-gray-200 tracking-widest uppercase">Local de devolução</div>
                        <div className="flex-1 overflow-y-auto">
                          {returnStations.map((station) => (
                            <div
                              key={station.code}
                              className={`px-5 py-3.5 cursor-pointer text-sm border-b border-gray-100 flex items-center gap-3 transition-colors ${hoveredReturnStation?.code === station.code ? 'bg-blue-50' : 'hover:bg-gray-50'}`}
                              onMouseEnter={() => setHoveredReturnStation(station)}
                              onClick={() => handleSelectReturnStation(station)}
                            >
                              {station.type === 'airport' ? (
                                <svg className="w-5 h-5 text-gray-400 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M21 16v-2l-8-5V3.5c0-.83-.67-1.5-1.5-1.5S10 2.67 10 3.5V9l-8 5v2l8-2.5V19l-2 1.5V22l3.5-1 3.5 1v-1.5L13 19v-5.5l8 2.5z" /></svg>
                              ) : (
                                <svg className="w-5 h-5 text-gray-400 shrink-0" fill="currentColor" viewBox="0 0 24 24"><path d="M15 11V5l-3-3-3 3v2H3v14h18V11h-6zm-8 8H5v-2h2v2zm0-4H5v-2h2v2zm0-4H5V9h2v2zm6 8h-2v-2h2v2zm0-4h-2v-2h2v2zm0-4h-2V9h2v2zm0-4h-2V5h2v2zm6 12h-2v-2h2v2zm0-4h-2v-2h2v2z" /></svg>
                              )}
                              <span className="flex-1 font-medium text-gray-800 text-[13px] truncate">{station.name}</span>
                            </div>
                          ))}
                        </div>
                      </div>
                      <StationDetailPanel
                        hovered={hoveredReturnStation}
                        detail={returnStationDetail}
                        loading={loadingReturnDetail}
                        onSelect={handleSelectReturnStation}
                        t={t}
                      />
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>


          {/* Pickup Date / Time */}
          <div className="relative">
            <label className="text-sm font-bold text-gray-900 block mb-2">
              {t('hero.pickupDate')}
            </label>
            <div className={`flex border rounded-lg overflow-hidden transition-colors border-gray-300 focus-within:border-[#008d36] focus-within:ring-1 focus-within:ring-[#008d36]`}>
              <div className="flex-1 flex items-center bg-white px-3 border-r border-gray-200">
                <input
                  type="date"
                  className="w-full py-3 bg-transparent outline-none text-sm font-bold text-gray-900 cursor-pointer [&::-webkit-datetime-edit-year-field]:max-w-[4ch]"
                  value={pickupDate}
                  min={minPickupDate}
                  max="2099-12-31"
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.length > 10) return;
                    setPickupDate(v);
                  }}
                  required
                />
              </div>
              <select
                className="w-20 px-2 py-3 bg-white border-l-0 outline-none text-sm text-gray-900 font-bold"
                value={pickupTime}
                onChange={(e) => setPickupTime(e.target.value)}
              >
                {TIMES.map((tm) => {
                  const now = new Date();
                  const currentHM = `${String(now.getHours()).padStart(2, "0")}:${String(now.getMinutes()).padStart(2, "0")}`;
                  const isPast = pickupDate === minPickupDate && tm <= currentHM;
                  return (
                    <option key={tm} value={tm} disabled={isPast} className={isPast ? "text-gray-300 bg-gray-50" : ""}>
                      {tm}{isPast ? " (passou)" : ""}
                    </option>
                  );
                })}
              </select>
            </div>
          </div>

          {/* Return Date / Time */}
          <div>
            <label className="text-sm font-bold text-gray-900 block mb-2">
              {t('hero.returnDate')}
            </label>
            <div className={`flex border rounded-lg overflow-hidden transition-colors border-gray-300 focus-within:border-[#008d36] focus-within:ring-1 focus-within:ring-[#008d36]`}>
              <div className="flex-1 flex items-center bg-white px-3 border-r border-gray-200">
                <input
                  type="date"
                  className="w-full py-3 bg-transparent outline-none text-sm font-bold text-gray-900 cursor-pointer [&::-webkit-datetime-edit-year-field]:max-w-[4ch]"
                  value={returnDate}
                  onChange={(e) => {
                    const v = e.target.value;
                    if (v.length > 10) return;
                    setReturnDate(v);
                  }}
                  min={pickupDate || minPickupDate}
                  max="2099-12-31"
                  required
                />
              </div>
              <select
                className="w-20 px-2 py-3 bg-white border-l-0 outline-none text-sm text-gray-900 font-bold"
                value={returnTime}
                onChange={(e) => setReturnTime(e.target.value)}
              >
                {TIMES.map((tm) => (
                  <option key={tm} value={tm}>
                    {tm}
                  </option>
                ))}
              </select>
            </div>
          </div>
        </div>

        {/* Footer Actions */}
        <div className="flex flex-col md:flex-row justify-between items-center gap-6 mt-8">
          <div className="flex flex-wrap gap-4 md:gap-8 items-center w-full md:w-auto">
            {/* Idade Dropdown */}
            <div className="flex items-center gap-1 cursor-pointer text-sm relative group">
              <span className="font-bold text-gray-500">{t('hero.age')}: </span>
              <select
                value={age}
                onChange={(e) => setAge(e.target.value)}
                className="text-gray-900 font-bold bg-transparent border-none appearance-none outline-none pr-4 cursor-pointer"
                style={{ WebkitAppearance: "none", background: "transparent" }}
              >
                {AGES.map((a) => (
                  <option key={a} value={a}>
                    {a}
                  </option>
                ))}
              </select>
              <svg
                className="w-4 h-4 text-[#008d36] absolute right-0 pointer-events-none"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="3"
                  d="M19 9l-7 7-7-7"
                ></path>
              </svg>
            </div>

            {/* País Dropdown */}
            <div className="flex items-center gap-1 cursor-pointer text-sm relative group">
              <span className="font-bold text-gray-500 whitespace-nowrap">
                {t('hero.country')}:{" "}
              </span>

              <div className="relative flex items-center">
                <span className="mr-1">{selectedCountryEmoji}</span>
                <select
                  value={country}
                  onChange={(e) => setCountry(e.target.value)}
                  className="text-gray-900 font-bold bg-transparent border-none appearance-none outline-none pr-4 cursor-pointer"
                  style={{
                    WebkitAppearance: "none",
                    background: "transparent",
                  }}
                >
                  {COUNTRIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.name}
                    </option>
                  ))}
                </select>
                <svg
                  className="w-4 h-4 text-[#008d36] absolute right-0 pointer-events-none"
                  fill="none"
                  stroke="currentColor"
                  viewBox="0 0 24 24"
                >
                  <path
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="3"
                    d="M19 9l-7 7-7-7"
                  ></path>
                </svg>
              </div>
            </div>
          </div>

          <div
            className="flex items-center justify-end gap-6 w-full md:w-auto mt-4 md:mt-0 relative"
            ref={popoverRef}
          >
            {/* Tarifa checkbox / label which opens popover */}
            <div
              className="flex items-center gap-2 cursor-pointer group select-none"
              onClick={() => setShowTariffPopover(!showTariffPopover)}
            >
              <div
                className={`w-5 h-5 rounded flex items-center justify-center transition-colors ${tarifNumber || showTariffPopover ? "bg-[#008d36]" : "border border-gray-300"}`}
              >
                {(tarifNumber || showTariffPopover) && (
                  <svg
                    className="w-3 h-3 text-white"
                    fill="none"
                    stroke="currentColor"
                    viewBox="0 0 24 24"
                  >
                    <path
                      strokeLinecap="round"
                      strokeLinejoin="round"
                      strokeWidth="3"
                      d="M5 13l4 4L19 7"
                    ></path>
                  </svg>
                )}
              </div>
              <span className="text-[14px] text-gray-500 font-bold">
                Tenho uma{" "}
                <span className="text-gray-900">tarifa contratada</span>
              </span>
              <svg
                className="w-4 h-4 text-gray-400 group-hover:text-gray-600"
                fill="none"
                stroke="currentColor"
                viewBox="0 0 24 24"
              >
                <path
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="2"
                  d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"
                ></path>
              </svg>
            </div>

            {/* Tarifa Popover - Exact match implementation */}
            {showTariffPopover && (
              <div className="absolute top-full left-0 md:left-auto right-auto md:right-0 mt-4 w-[calc(100vw-3rem)] sm:w-[350px] bg-white rounded-lg shadow-2xl z-50 overflow-hidden flex flex-col border border-gray-200">
                <div className="p-5 flex flex-col gap-3">
                  <h3 className="font-extrabold text-[#000000] text-[16px] leading-[22px]">
                    Está a viajar em trabalho ou lazer e vai pagar com cartão de
                    crédito ou charge card
                  </h3>
                  <p className="text-[#000000] font-normal text-sm">
                    Indique a sua tarifa contratada
                  </p>

                  <div className="flex items-center gap-2">
                    <div className="flex-1 flex border-2 border-[#008d36] rounded px-3 py-2 items-center">
                      <svg
                        className="w-5 h-5 text-[#008d36] mr-2"
                        fill="currentColor"
                        viewBox="0 0 20 20"
                      >
                        <path
                          d="M10 9a3 3 0 100-6 3 3 0 000 6zm-7 9a7 7 0 1114 0H3z"
                          clipRule="evenodd"
                          fillRule="evenodd"
                        ></path>
                      </svg>
                      <input
                        type="text"
                        placeholder="Insira um número"
                        value={tarifNumber}
                        onChange={(e) => setTarifNumber(e.target.value)}
                        onKeyDown={(e) => { if (e.key === 'Enter') setShowTariffPopover(false); }}
                        className="w-full text-base font-normal outline-none"
                        autoFocus
                      />
                      {tarifNumber && (
                        <button
                          type="button"
                          onClick={() => setTarifNumber('')}
                          className="text-gray-400 hover:text-gray-600 ml-1 shrink-0"
                          title="Limpar"
                        >
                          <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                          </svg>
                        </button>
                      )}
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowTariffPopover(false)}
                      className={`w-12 h-11 rounded flex justify-center items-center transition-colors ${
                        tarifNumber ? 'bg-[#008d36] hover:bg-[#007530]' : 'bg-[#ebebeb] hover:bg-gray-200'
                      }`}
                    >
                      <svg
                        className={`w-6 h-6 font-bold ${ tarifNumber ? 'text-white' : 'text-black'}`}
                        fill="none"
                        stroke="currentColor"
                        strokeWidth="3"
                        viewBox="0 0 24 24"
                      >
                        <path
                          strokeLinecap="round"
                          strokeLinejoin="round"
                          d="M14 5l7 7m0 0l-7 7m7-7H3"
                        ></path>
                      </svg>
                    </button>
                  </div>
                </div>

                <div className="border-t border-gray-200 mt-2 mx-5"></div>

                <div className="p-5 flex flex-col gap-2">
                  <h3 className="font-extrabold text-[#000000] text-[15px] leading-[21px]">
                    Está a viajar em trabalho e quer pagar com outro meio de
                    pagamento ou necessita de um serviço de Entrega/Recolha
                  </h3>
                  <a
                    href="#"
                    className="font-semibold text-sm text-gray-900 mt-2 flex items-center hover:underline"
                  >
                    Ir para acesso de Empresa{" "}
                    <svg
                      className="w-5 h-5 ml-1 mt-0.5 font-bold"
                      fill="none"
                      stroke="currentColor"
                      strokeWidth="2.5"
                      viewBox="0 0 24 24"
                    >
                      <path
                        strokeLinecap="round"
                        strokeLinejoin="round"
                        d="M14 5l7 7m0 0l-7 7m7-7H3"
                      ></path>
                    </svg>
                  </a>
                </div>
              </div>
            )}

            {/* ✅ Badge de tarifa ativa — aparece após fechar o popover com código preenchido */}
            {!showTariffPopover && tarifNumber && (
              <div className="absolute -bottom-7 right-0 flex items-center gap-1.5 bg-green-50 border border-green-300 rounded-full px-3 py-1">
                <svg className="w-3.5 h-3.5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                </svg>
                <span className="text-[11px] font-bold text-green-700">Tarifa contratada ativa:</span>
                <span className="text-[11px] font-mono font-black text-green-800">{tarifNumber}</span>
                <button
                  type="button"
                  onClick={() => setTarifNumber('')}
                  className="text-green-500 hover:text-red-500 ml-1"
                  title="Remover tarifa"
                >
                  <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
                  </svg>
                </button>
              </div>
            )}

            {/* ── Cupom de Desconto ── */}
            <div className="relative w-full md:w-auto">
              <div
                onClick={() => setShowCouponField(!showCouponField)}
                className="flex items-center gap-2 cursor-pointer group select-none"
              >
                <div
                  className={`w-5 h-5 rounded border-2 flex items-center justify-center transition-colors ${
                    couponValid === true
                      ? "bg-[#008d36] border-[#008d36]"
                      : "border-gray-400 group-hover:border-gray-600"
                  }`}
                >
                  {couponValid === true && (
                    <svg className="w-3.5 h-3.5 text-white" fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" d="M5 13l4 4L19 7"></path>
                    </svg>
                  )}
                </div>
                <span className="text-[14px] text-gray-500 font-bold">
                  Tenho um <span className="text-gray-900">cupom de desconto</span>
                </span>
                <svg className="w-4 h-4 text-gray-400 group-hover:text-gray-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M13 16h-1v-4h-1m1-4h.01M21 12a9 9 0 11-18 0 9 9 0 0118 0z"></path>
                </svg>
              </div>

              {showCouponField && (
                <div className="absolute top-full left-0 md:left-auto right-auto md:right-0 mt-4 w-[calc(100vw-3rem)] sm:w-[350px] bg-white rounded-lg shadow-2xl z-50 overflow-hidden border border-gray-200">
                  <div className="p-5 flex flex-col gap-3">
                    <h3 className="font-extrabold text-[#000000] text-[16px] leading-[22px]">
                      🎟️ Cupom de Desconto
                    </h3>
                    <p className="text-[#000000] font-normal text-sm">
                      Digite o código do seu cupom para aplicar o desconto
                    </p>

                    <div className="flex items-center gap-2">
                      <div className="flex-1 flex border-2 border-[#008d36] rounded px-3 py-2 items-center">
                        <span className="text-[#008d36] mr-2 text-lg">🎟️</span>
                        <input
                          type="text"
                          placeholder="Ex: JOAO10"
                          value={couponCode}
                          onChange={(e) => setCouponCode(e.target.value.toUpperCase())}
                          onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); validateCouponCode(couponCode); } }}
                          className="w-full text-base font-mono font-bold outline-none uppercase"
                          autoFocus
                        />
                        {couponCode && (
                          <button type="button" onClick={removeCouponHome} className="text-gray-400 hover:text-gray-600 ml-1 shrink-0" title="Limpar">
                            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                            </svg>
                          </button>
                        )}
                      </div>
                      <button
                        type="button"
                        onClick={() => validateCouponCode(couponCode)}
                        disabled={couponLoading || !couponCode.trim()}
                        className={`w-12 h-11 rounded flex justify-center items-center transition-colors ${
                          couponCode ? 'bg-[#008d36] hover:bg-[#007530]' : 'bg-[#ebebeb] hover:bg-gray-200'
                        }`}
                      >
                        {couponLoading ? (
                          <div className="w-5 h-5 border-2 border-white border-t-transparent rounded-full animate-spin" />
                        ) : (
                          <svg className={`w-6 h-6 font-bold ${couponCode ? 'text-white' : 'text-black'}`} fill="none" stroke="currentColor" strokeWidth="3" viewBox="0 0 24 24">
                            <path strokeLinecap="round" strokeLinejoin="round" d="M14 5l7 7m0 0l-7 7m7-7H3"></path>
                          </svg>
                        )}
                      </button>
                    </div>

                    {/* Feedback */}
                    {couponValid === true && (
                      <div className="bg-green-50 border border-green-200 rounded-lg p-3 flex items-start gap-2">
                        <svg className="w-5 h-5 text-green-600 shrink-0 mt-0.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
                        </svg>
                        <div className="space-y-1">
                          <p className="text-sm font-bold text-green-700">{couponLabel}</p>
                          <p className="text-xs text-green-600">{couponMessage}</p>
                          {couponDetails && (couponDetails.internationalDiscountPercent || couponDetails.nationalDiscountPercent) && (
                            <div className="flex flex-wrap gap-1.5 pt-1">
                              {(couponDetails.nationalDiscountPercent ?? 0) > 0 && (
                                <span className="text-[10px] font-bold bg-white border border-green-300 text-green-800 px-2 py-0.5 rounded-full">
                                  🇧🇷 Brasil: {couponDetails.nationalDiscountPercent}% OFF
                                </span>
                              )}
                              {(couponDetails.internationalDiscountPercent ?? 0) > 0 && (
                                <span className="text-[10px] font-bold bg-white border border-blue-300 text-blue-800 px-2 py-0.5 rounded-full">
                                  🌍 Exterior: {couponDetails.internationalDiscountPercent}% OFF{couponDetails.requirePremiumForInternational ? " (Tarifa Premium)" : ""}
                                </span>
                              )}
                            </div>
                          )}
                        </div>
                      </div>
                    )}
                    {couponValid === false && (
                      <div className="bg-red-50 border border-red-200 rounded-lg p-3 flex items-center gap-2">
                        <svg className="w-5 h-5 text-red-500 shrink-0" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                          <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
                        </svg>
                        <p className="text-sm font-medium text-red-600">{couponMessage}</p>
                      </div>
                    )}
                  </div>

                  <div className="bg-[#f2f2f2] p-4 space-y-1">
                    <p className="text-gray-700 font-medium text-[12px] leading-snug">
                      ✅ <strong>Reservas Internacionais:</strong> desconto aplicado no <strong>Pré-pago</strong> com <strong>Tarifa Premium</strong> sobre o valor da locação (Base Rate).
                    </p>
                    <p className="text-gray-600 font-normal text-[12px] leading-snug">
                      🇧🇷 <strong>Reservas no Brasil:</strong> segue normalmente em POA com desconto no Base Rate.
                    </p>
                  </div>
                </div>
              )}

              {/* Badge cupom ativo */}
              {!showCouponField && couponValid === true && (
                <div className="absolute -bottom-7 right-0 flex items-center gap-1.5 bg-green-50 border border-green-300 rounded-full px-3 py-1">
                  <svg className="w-3.5 h-3.5 text-green-600" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                    <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M5 13l4 4L19 7" />
                  </svg>
                  <span className="text-[11px] font-bold text-green-700">Cupom ativo:</span>
                  <span className="text-[11px] font-mono font-black text-green-800">{couponCode}</span>
                  <button type="button" onClick={removeCouponHome} className="text-green-500 hover:text-red-500 ml-1" title="Remover cupom">
                    <svg className="w-3 h-3" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2.5" d="M6 18L18 6M6 6l12 12" />
                    </svg>
                  </button>
                </div>
              )}
            </div>

            <button
              type="submit"
              className="w-full md:w-56 bg-[#ffcc00] hover:bg-[#e6b800] text-gray-900 font-black py-3.5 md:py-4 px-6 md:px-8 rounded transition-colors text-sm md:text-base flex justify-center items-center shadow-md border-0 touch-target"
            >
              {t('hero.search')}
            </button>
          </div>
        </div>
      </form>
    </div>
  );
}
