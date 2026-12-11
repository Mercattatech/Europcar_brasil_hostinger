"use client";

import { useState, useEffect, useRef } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import LoginModal from "@/components/auth/LoginModal";
import { calculateRentalDays, formatRentalDays } from "@/lib/europcar/rentalDuration";
import { isZeroExcessBooking } from "@/lib/europcar/protectionSummary";
import PaymentSplitBlocks from "@/components/checkout/PaymentSplitBlocks";
import CheckoutSecurityPopup from "@/components/checkout/CheckoutSecurityPopup";
import { safeTermsHref } from "@/lib/termsUrlPolicy";
import { useEtoPaymentSplit } from "./usePaymentSplit";
import { formatPhoneInput } from "@/lib/europcar/driverDocument";
import { resolveStationScope } from "@/lib/coupon/couponPricing";

// Helper: detecta se um item representa correntes para neve
const isSnowChainsItem = (item: any): boolean => {
  if (!item) return false;
  const code = (item.code || item.auxK || item.id || '').toString().toUpperCase();
  const descr = (item.descr || item.name || item.chrgTyDesc || '').toString().toLowerCase();
  if (code === 'SNO' || code === 'CHN' || code === 'SNC' || code.includes('SNOW')) return true;
  if (descr.includes('snow chain') || descr.includes('snowchain') || descr.includes('snow-chain')) return true;
  if (descr.includes('corrente') && descr.includes('neve')) return true;
  if (descr.includes('catene') && descr.includes('neve')) return true;
  return false;
};

export default function CheckoutPage() {
  const { data: session, status } = useSession();
  const router = useRouter();
  const [booking, setBooking] = useState<any>(null);
  // Vendedor: link de pagamento (cliente chegou por um link) / geração de link (vendedor logado)
  const [paymentLinkToken, setPaymentLinkToken] = useState<string>("");
  const [sellerLinkUrl, setSellerLinkUrl] = useState<string>("");
  const [sellerLinkLoading, setSellerLinkLoading] = useState(false);
  const [sellerLinkError, setSellerLinkError] = useState<string>("");
  const [sellerLinkCopied, setSellerLinkCopied] = useState(false);
  const sessionRole = String((session?.user as any)?.role || "").toUpperCase();
  // Vendedor (Apenas Vendedor ou Vendedor + Admin): o link gerado registra a venda no nome dele
  const isSellerRoleSession = sessionRole === "VENDEDOR" || sessionRole === "VENDEDOR_ADMIN";
  const isSellerSession = isSellerRoleSession && !paymentLinkToken;
  // Qualquer pessoa (inclusive usuário comum/visitante) pode gerar um link de compartilhamento — sem vendedor
  const canShareLink = !paymentLinkToken;
  const [carCategoryOverrides, setCarCategoryOverrides] = useState<Record<string, string>>({});
  const [pickupStationName, setPickupStationName] = useState<string>("");
  const [returnStationName, setReturnStationName] = useState<string>("");
  const [pickupStationAddress, setPickupStationAddress] = useState<string>("");
  const [returnStationAddress, setReturnStationAddress] = useState<string>("");

  // Condutor
  const [nome, setNome] = useState("");
  const [sobrenome, setSobrenome] = useState("");
  const [email, setEmail] = useState("");
  const [emailError, setEmailError] = useState("");
  const [telefone, setTelefone] = useState("");
  const [documentType, setDocumentType] = useState<"CPF" | "PASSPORT">("CPF");
  const [cpf, setCpf] = useState("");
  const [passport, setPassport] = useState("");
  const [loyaltyProgramId, setLoyaltyProgramId] = useState("");
  const [loyaltyProgramName, setLoyaltyProgramName] = useState("");
  const [loyaltyPrograms, setLoyaltyPrograms] = useState<any[]>([]);
  const [loyaltyId, setLoyaltyId] = useState("");
  const [flightNumber, setFlightNumber] = useState("");

  // Cupom de desconto
  const [couponCode, setCouponCode] = useState("");
  const [couponResult, setCouponResult] = useState<any>(null);
  const [couponLoading, setCouponLoading] = useState(false);
  const [couponError, setCouponError] = useState("");
  const [acceptCouponTerms, setAcceptCouponTerms] = useState(false);

  const handleValidateCoupon = async (overrideCode?: unknown) => {
    const rawCode = typeof overrideCode === "string" ? overrideCode : couponCode;
    const codeToUse = rawCode.toUpperCase().trim();
    if (!codeToUse) return;
    setCouponLoading(true);
    setCouponError("");
    setCouponResult(null);
    try {
      const sc = booking?.stationCountry;
      const ps = booking?.pickupStation || booking?.car?.pickupLoc;
      const scope = resolveStationScope(sc, ps);
      const isZeroExcess = isZeroExcessBooking(booking);
      const isEto = booking?.tariffType === "ETO";
      const markupPct = isEto ? (Number(booking?.etoMarginPercent ?? paymentSplit?.onlineMarkupPercent ?? 0)) : 0;
      const markupFactor = isEto && markupPct > 0 ? 1 + markupPct / 100 : 1;
      const hasOptionalExtras = Boolean((booking?.xrsEquipment?.length || 0) > 0 || (booking?.xrsInsurances?.length || 0) > 0);
      const rawBaseBRL = isEto
        ? (Number(booking?.coupon?.baseRateNetBRL) ||
           Number(booking?.packageNetBRL) ||
           (!hasOptionalExtras && Number(paymentSplit?.online?.netSubtotalBRL) > 0 ? Number(paymentSplit?.online?.netSubtotalBRL) : 0) ||
           Math.round((Math.max(0, (Number(booking?.car?.totalRateEstimateInBookingCurrency) || 0) - (Number(booking?.car?.mandatorySnowBRL) || 0)) / markupFactor) * 100) / 100)
        : (Number(booking?.car?.baseRateEstimateInBookingCurrency) || Number(booking?.car?.totalRateEstimateInBookingCurrency) || Number(booking?.car?.totalRateEstimate) || 0);
      const rawBaseLocal = isEto
        ? (Number(booking?.coupon?.baseRateNetLocal ?? booking?.coupon?.baseRateLocal) ||
           Number(booking?.packageNetLocal) ||
           (!hasOptionalExtras && Number(paymentSplit?.online?.netSubtotalLocal) > 0 ? Number(paymentSplit?.online?.netSubtotalLocal) : 0) ||
           Math.round((Math.max(0, (Number(booking?.car?.totalRateEstimate) || 0) - (Number(booking?.car?.mandatorySnowLocal) || 0)) / markupFactor) * 100) / 100)
        : (Number(booking?.car?.baseRateEstimate) || Number(booking?.car?.totalRateEstimate) || 0);

      const res = await fetch("/api/coupons/validate", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          code: codeToUse,
          customerEmail: email,
          orderValue: rawBaseBRL,
          stationCountry: sc,
          pickupStation: ps,
          baseRateBRL: rawBaseBRL,
          baseRateLocal: rawBaseLocal,
          appliedMarkupPercent: markupPct,
          isPremiumTariff: isZeroExcess,
        }),
      });
      const data = await res.json();
      if (data.valid && data.eligible !== false) {
        setCouponCode(codeToUse);
        const verifiedDiscBRL = Number(data.discountBRL ?? data.discountAmount) || 0;
        setCouponResult({ ...data, discountBRL: verifiedDiscBRL });
        const nextCoupon = {
          code: codeToUse,
          eligible: true,
          scope: data.scope || scope,
          requestedPercent: data.requestedPercent,
          appliedPercent: data.appliedPercent,
          appliedMarkupBefore: data.appliedMarkupBefore ?? markupPct,
          effectiveMarkupAfter: data.effectiveMarkupAfter ?? markupPct,
          baseRateNetBRL: data.baseRateBRL || rawBaseBRL,
          baseRateLocal: data.baseRateLocal || rawBaseLocal,
          discountBRL: verifiedDiscBRL,
          discountLocal: data.discountLocal || 0,
          requirePremiumForInternational: data.requirePremiumForInternational === true,
          isPremiumTariff: isZeroExcess,
          discountLabel: data.discountLabel,
          benefitHeadline: data.benefitHeadline || data.message,
        };
        setBooking((prev: any) => {
          if (!prev) return prev;
          const updated = { ...prev, coupon: nextCoupon };
          try { sessionStorage.setItem("europcar_booking", JSON.stringify(updated)); } catch {}
          return updated;
        });
        if (nextCoupon.scope === "INTERNATIONAL" && paymentMethod === "BALCAO") {
          setPaymentMethod("CREDIT");
        }
      } else {
        setCouponError(data.benefitHeadline || data.message || "Cupom inválido.");
        setBooking((prev: any) => {
          if (!prev || !prev.coupon) return prev;
          const { coupon: _c, ...rest } = prev;
          try { sessionStorage.setItem("europcar_booking", JSON.stringify(rest)); } catch {}
          return rest;
        });
      }
    } catch {
      setCouponError("Erro ao validar cupom.");
    }
    setCouponLoading(false);
  };

  const removeCoupon = () => {
    setCouponResult(null);
    setCouponCode("");
    setCouponError("");
    setAcceptCouponTerms(false);
    setBooking((prev: any) => {
      if (!prev || !prev.coupon) return prev;
      const { coupon: _c, ...rest } = prev;
      try { sessionStorage.setItem("europcar_booking", JSON.stringify(rest)); } catch {}
      return rest;
    });
  };

  // Auto-preencher cupom se veio por link de referral (cookie)
  useEffect(() => {
    const cookies = document.cookie.split(';').reduce((acc: Record<string, string>, c) => {
      const [k, v] = c.trim().split('=');
      if (k && v) acc[k] = v;
      return acc;
    }, {});
    if (cookies.ref_code && !couponCode) {
      setCouponCode(cookies.ref_code);
    }
  }, []);

  // Mascaras e Validações
  const maskPhone = (value: string) => formatPhoneInput(value);

  const handleDocumentTypeChange = (nextType: "CPF" | "PASSPORT") => {
    setDocumentType(nextType);
    if (nextType === "PASSPORT" && paymentMethod === "PIX") {
      setPaymentMethod(booking?.tariffType === "ETO" ? "CREDIT" : "BALCAO");
    }
  };

  const validateEmail = (email: string) => {
    const re = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;
    return re.test(email);
  };

  // Pagamento
  const [paymentMethod, setPaymentMethod] = useState<"BALCAO" | "CREDIT" | "PIX" | "VOUCHER_ETO" | "VOUCHER_EXO">("BALCAO");
  useEffect(() => {
    if (booking?.coupon?.eligible !== false && booking?.coupon?.scope === "INTERNATIONAL" && paymentMethod === "BALCAO") {
      setPaymentMethod("CREDIT");
    }
  }, [booking?.coupon?.scope, booking?.coupon?.eligible, paymentMethod]);
  const [ccName, setCcName] = useState("");
  const [ccNumber, setCcNumber] = useState("");
  const [ccValidity, setCcValidity] = useState("");
  const [ccCvv, setCcCvv] = useState("");
  const [ccInstallments, setCcInstallments] = useState(1);

  const [threeDsReady, setThreeDsReady] = useState(false); // script MPI carregado
  const [threeDsAccessToken, setThreeDsAccessToken] = useState(""); // token Braspag MPI
  const [threeDsProcessing, setThreeDsProcessingState] = useState(false); // aguardando desafio/resposta do banco
  // Ref espelhando threeDsProcessing — os callbacks do bpmpi_config (montados uma vez, fora
  // do ciclo de render) precisam checar o valor ATUAL, não uma closure velha do state.
  const threeDsProcessingRef = useRef(false);
  const setThreeDsProcessing = (val: boolean) => { threeDsProcessingRef.current = val; setThreeDsProcessingState(val); };
  // MerchantOrderId gerado no cliente quando o método é CREDIT — precisa ser o MESMO
  // valor usado na autenticação 3DS (bpmpi_ordernumber) e depois na venda na Cielo,
  // senão o banco emissor pode recusar por inconsistência entre auth e cobrança.
  const [ccOrderNumber, setCcOrderNumber] = useState("");
  // Ref sempre atualizada com a função de submissão mais recente — necessária porque
  // window.bpmpi_config() é lida pelo script UMA vez no carregamento; os callbacks
  // precisam chamar a versão atual do handler (com o estado atual do formulário),
  // não a closure capturada no momento em que o script carregou.
  const submitReservationRef = useRef<(threeDsAuth?: any) => void>(() => { });
  // Ref direta pro campo oculto do access token — usada para escrever um token recém-buscado
  // no DOM na hora (síncrono), sem esperar o próximo render do React.
  const accessTokenInputRef = useRef<HTMLInputElement>(null);

  // Status
  const [loading, setLoading] = useState(false);
  const [pixQrCode, setPixQrCode] = useState<string | null>(null);
  const [resNumber, setResNumber] = useState<string | null>(null);
  const [accountCreated, setAccountCreated] = useState(false);
  const [merchantOrderId, setMerchantOrderId] = useState<string | null>(null);
  const [timeLeft, setTimeLeft] = useState(900); // 15 minutos para polling PIX

  const [imgSrcIdx, setImgSrcIdx] = useState(0);
  const [extrasDetails, setExtrasDetails] = useState<any[]>([]);
  const [showIncludes, setShowIncludes] = useState(false);

  // ✅ standardQuote = preço cheio sem contractID (via getQuote); comparado com car price (já contratado)
  const [standardQuote, setStandardQuote] = useState<any>(null);
  const [loadingQuote, setLoadingQuote] = useState(false);

  // On Request state
  const [isOnRequest, setIsOnRequest] = useState(false);
  const [onRequestItems, setOnRequestItems] = useState<any[]>([]);

  // Terms & Conditions
  const [acceptTermsReserva, setAcceptTermsReserva] = useState(false);
  const [acceptTermsPais, setAcceptTermsPais] = useState(false);
  const [termsAvailable, setTermsAvailable] = useState<{ reserva: boolean, pais: boolean, paisUrl: string, brasil: boolean }>({ reserva: false, pais: false, paisUrl: '', brasil: false });

  // Promo modal for Balcão
  const [showBalcaoPromoModal, setShowBalcaoPromoModal] = useState(false);
  const [promoPopupConfig, setPromoPopupConfig] = useState<any>(null);

  // 🇮🇹 Modal alerta PID+CNH para reservas na Itália
  const [showPidModal, setShowPidModal] = useState(false);
  const [pidAcknowledged, setPidAcknowledged] = useState(false);
  const [pidCheckbox, setPidCheckbox] = useState(false);

  useEffect(() => {
    fetch("/api/admin/config/promo-popup")
      .then(res => res.json())
      .then(data => setPromoPopupConfig(data))
      .catch(() => {});
  }, []);


  useEffect(() => {
    // Cliente que chegou por um link de vendedor: token + dados do condutor pré-preenchidos
    let linkHasCpf = false;
    const tk = sessionStorage.getItem("europcar_payment_link_token");
    if (tk) {
      setPaymentLinkToken(tk);
      try {
        const c = JSON.parse(sessionStorage.getItem("europcar_payment_link_customer") || "null");
        if (c) {
          if (c.nome) setNome(c.nome);
          if (c.sobrenome) setSobrenome(c.sobrenome);
          if (c.email) setEmail(c.email);
          if (c.telefone) setTelefone(c.telefone);
          if (c.cpf) {
            setCpf(c.cpf);
            linkHasCpf = true;
          }
          if (c.documentType === "PASSPORT" || (!c.cpf && c.passport)) {
            setDocumentType("PASSPORT");
            if (c.passport) setPassport(c.passport);
          }
          if (c.flightNumber) setFlightNumber(c.flightNumber);
          if (c.loyaltyProgramId) setLoyaltyProgramId(c.loyaltyProgramId);
          if (c.loyaltyProgramName) setLoyaltyProgramName(c.loyaltyProgramName);
          if (c.loyaltyId) setLoyaltyId(c.loyaltyId);
        }
      } catch { /* ignora */ }
    }
    const data = sessionStorage.getItem("europcar_booking");
    if (data) {
      const parsed = JSON.parse(data);
      // Remove equipamentos de corrente de neve adicionados se a tarifa já inclui correntes (ex: Snow chains Italy)
      const hasIncludedSnowChains = (parsed.quoteInsurances || []).some(isSnowChainsItem) ||
        (parsed.car?.includedInsurances || []).some(isSnowChainsItem) ||
        (parsed.xrsInsurances || []).some(isSnowChainsItem);
      if (hasIncludedSnowChains && parsed.xrsEquipment?.length) {
        parsed.xrsEquipment = parsed.xrsEquipment.filter((eq: any) => !isSnowChainsItem(eq));
        try { sessionStorage.setItem("europcar_booking", JSON.stringify(parsed)); } catch {}
      }
      setBooking(parsed);
      if (!linkHasCpf && parsed.driverCountry && parsed.driverCountry.toUpperCase() !== "BR") {
        setDocumentType("PASSPORT");
      }
      if (parsed.pickupStationName) setPickupStationName(parsed.pickupStationName);
      if (parsed.returnStationName) setReturnStationName(parsed.returnStationName);
      if (parsed.pickupStationAddress) setPickupStationAddress(parsed.pickupStationAddress);
      if (parsed.returnStationAddress) setReturnStationAddress(parsed.returnStationAddress);
      // ETO tariff: force payment method to CREDIT (no Balcão allowed)
      if (parsed.tariffType === 'ETO' && paymentMethod === 'BALCAO') {
        setPaymentMethod('CREDIT');
      }
      // Hidrata cupom vindo da Step 1/2/3 automaticamente
      if (parsed.coupon?.code) {
        setCouponCode(parsed.coupon.code);
        if (parsed.coupon.eligible !== false) {
          setCouponResult({
            valid: true,
            eligible: true,
            code: parsed.coupon.code,
            scope: parsed.coupon.scope,
            requestedPercent: parsed.coupon.requestedPercent,
            appliedPercent: parsed.coupon.appliedPercent,
            appliedMarkupBefore: parsed.coupon.appliedMarkupBefore,
            effectiveMarkupAfter: parsed.coupon.effectiveMarkupAfter,
            baseRateBRL: parsed.coupon.baseRateNetBRL ?? parsed.coupon.baseRateBRL,
            baseRateLocal: parsed.coupon.baseRateLocal,
            discountBRL: parsed.coupon.discountBRL,
            discountLocal: parsed.coupon.discountLocal,
            requirePremiumForInternational: parsed.coupon.requirePremiumForInternational,
            isPremiumTariff: parsed.coupon.isPremiumTariff,
            discountLabel:
              parsed.coupon.discountLabel ||
              `${parsed.coupon.appliedPercent || 0}% OFF ${(parsed.coupon.scope || resolveStationScope(parsed.stationCountry, parsed.pickupStation)) === "INTERNATIONAL" ? "no pacote" : "nas diárias"}`,
            message: parsed.coupon.benefitHeadline || parsed.coupon.message || "Cupom aplicado com sucesso!",
          });
          if (parsed.coupon.scope === "INTERNATIONAL" && paymentMethod === "BALCAO") {
            setPaymentMethod("CREDIT");
          }
        }
      }
      // Journey tracking — Step 4: Reached checkout
      try {
        const sessionId = sessionStorage.getItem("europcar_journey_session");
        if (sessionId) {
          const journeyDays = calculateRentalDays({
            pickupDate: parsed.pickupDate,
            pickupTime: parsed.pickupTime,
            returnDate: parsed.returnDate,
            returnTime: parsed.returnTime,
            station: parsed.pickupStation,
            country: parsed.stationCountry || parsed.driverCountry,
            apiDuration: parsed.duration || parsed.car?.duration,
          });
          const baseCarPrice = parseFloat(parsed.car?.totalRateEstimateInBookingCurrency || "0");
          const insList = (parsed.xrsInsurances || []).map((ins: any) => ({
            code: ins.code,
            name: ins.name,
            priceBRL: parseFloat(ins.priceBRL) || 0,
          }));
          const eqList = (parsed.xrsEquipment || []).map((eq: any) => ({
            code: eq.code,
            name: eq.name,
            qty: eq.qty || 1,
            priceBRL: parseFloat(eq.priceBRL) || 0,
            totalBRL: parseFloat(eq.totalBRL || (parseFloat(eq.priceBRL || 0) * journeyDays * (eq.qty || 1))) || 0,
          }));
          const insTotal = insList.reduce((acc: number, c: any) => acc + c.priceBRL, 0);
          const eqTotal = eqList.reduce((acc: number, c: any) => acc + c.totalBRL, 0);
          const extrasTotal = insTotal + eqTotal;
          const totalPrice = baseCarPrice + extrasTotal;

          fetch("/api/journey/track", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId,
              step: 4,
              selectedCar: parsed.car?.carCategoryCode,
              selectedCarName: parsed.car?.headline || parsed.car?.vehicleGroupDesc || parsed.car?.category,
              carPrice: baseCarPrice,
              selectedExtras: {
                insurances: insList,
                equipment: eqList,
                insurancesTotal: insTotal,
                equipmentTotal: eqTotal,
                extrasTotal: extrasTotal,
                carPrice: baseCarPrice,
                totalPrice: totalPrice,
                ...(parsed.coupon?.code ? { coupon: parsed.coupon } : {}),
              },
              ...(parsed.coupon?.code ? { couponCode: parsed.coupon.code, couponDiscountBRL: parsed.coupon.discountBRL || 0 } : {}),
              paymentMethod: parsed.tariffType === 'ETO' ? 'CREDIT' : paymentMethod,
            }),
          }).catch(() => { });
        }
      } catch { }
    }
  }, []);

  // Fetch loyalty programs for dropdown
  useEffect(() => {
    fetch('/api/loyalty-programs')
      .then(r => r.json())
      .then(data => setLoyaltyPrograms(Array.isArray(data) ? data : []))
      .catch(() => { });

    fetch('/api/cars/categories')
      .then(res => res.json())
      .then(data => {
        if (Array.isArray(data)) {
          const map = data.reduce((acc: any, item: any) => ({ ...acc, [item.carCode]: item.friendlyName }), {});
          setCarCategoryOverrides(map);
        }
      })
      .catch(console.error);
  }, []);

  // Resolução de nomes amigáveis e endereços para as estações caso não tenham vindo no payload
  useEffect(() => {
    const pickup = booking?.pickupStation || booking?.car?.pickupLoc;
    const ret = booking?.returnStation || pickup;
    if (pickup && (!pickupStationName || !pickupStationAddress)) {
      fetch(`/api/europcar/getStations?q=${pickup}`)
        .then(r => r.json())
        .then(d => {
          const s = d.stations?.find((x: any) => x.code === pickup) || d.stations?.[0];
          if (s?.name && !pickupStationName) setPickupStationName(s.name);
          if (s?.address) setPickupStationAddress(s.address);
        })
        .catch(() => { });
    }
    if (ret && (!returnStationName || !returnStationAddress)) {
      if (ret === pickup) {
        if (pickupStationName && !returnStationName) setReturnStationName(pickupStationName);
        if (pickupStationAddress && !returnStationAddress) setReturnStationAddress(pickupStationAddress);
      } else {
        fetch(`/api/europcar/getStations?q=${ret}`)
          .then(r => r.json())
          .then(d => {
            const s = d.stations?.find((x: any) => x.code === ret) || d.stations?.[0];
            if (s?.name && !returnStationName) setReturnStationName(s.name);
            if (s?.address) setReturnStationAddress(s.address);
          })
          .catch(() => { });
      }
    }
  }, [booking, pickupStationName, returnStationName, pickupStationAddress, returnStationAddress]);

  // Carrega o script Braspag MPI para autenticação 3DS 2.2.
  //
  // Contrato real do BP.Mpi.3ds20.min.js (confirmado no exemplo oficial da Braspag):
  // - window.bpmpi_config() precisa existir ANTES do script carregar e retorna os
  //   callbacks (onSuccess/onFailure/onUnenrolled/onDisabled/onError/onUnsupportedBrand)
  //   + Environment ("SDB"/"PRD") + Debug.
  // - A autenticação só roda quando window.bpmpi_authenticate() é chamada explicitamente
  //   (não há interceptação automática do submit do form).
  // - Os callbacks recebem os dados direto no objeto (e.Cavv, e.Xid, e.Eci, ...), sem
  //   CustomEvent/.detail — a versão anterior deste código escutava eventos que o script
  //   nunca dispara, por isso o 3DS nunca completava (nenhum alerta de confirmação surgia).
  useEffect(() => {
    if (paymentMethod !== 'CREDIT') return;

    const scriptId = 'braspag-mpi-3ds';
    if (document.getElementById(scriptId)) { setThreeDsReady(true); return; }

    // MerchantOrderId gerado uma única vez ao entrar no modo CREDIT — precisa estar
    // pronto bem antes do clique em "Finalizar", pois é lido do DOM (bpmpi_ordernumber)
    // no momento da autenticação, e reaproveitado depois na cobrança real na Cielo.
    setCcOrderNumber(prev => prev || ('ORD' + Date.now()));

    let cancelled = false;

    // IMPORTANTE: busca o Access Token e a config admin ANTES de anexar o <script>.
    // O script roda uma checagem própria assim que carrega (antes de qualquer clique do
    // usuário) e já lê o campo oculto bpmpi_accesstoken nesse momento — se as duas buscas
    // rodassem em paralelo com o script sendo anexado assim que a config (mais rápida)
    // resolvesse, o script podia começar a rodar com o token AINDA vazio (a busca do token
    // depende de uma chamada externa à Braspag, mais lenta), causando 401 imediato ao
    // carregar a página, antes mesmo do formulário ser preenchido.
    const log3dsClientError = (event: string, details: any) => {
      const fullCustomerName = `${nome || ''} ${sobrenome || ''}`.trim();
      fetch('/api/cielo/log-error', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          event,
          details,
          cardBin: ccNumber ? ccNumber.replace(/\D/g, '').slice(0, 6) : undefined,
          customerName: fullCustomerName || undefined,
          customerEmail: email || undefined,
          customerPhone: telefone || undefined,
          userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
          orderId: ccOrderNumber,
        }),
      }).catch(() => {});
    };

    (async () => {
      try {
        // NOTA: Não chamamos /api/admin/config/cielo aqui pois essa rota exige
        // autenticação de admin e retorna 401 para clientes normais, impedindo
        // o script MPI de carregar. O campo `environment` já vem na resposta
        // do get3dsToken (sandbox | production) — usamos ele diretamente.
        const tokenRes = await fetch('/api/cielo/get3dsToken', { method: 'POST' });

        // Proteção contra 502/503: .json() quebra se o servidor retornar "Bad Gateway"
        if (!tokenRes.ok) {
          const msg = `get3dsToken retornou HTTP ${tokenRes.status}`;
          console.warn(`[3DS] ${msg} — 3DS indisponível no momento.`);
          log3dsClientError('GET_TOKEN_HTTP_ERROR', { status: tokenRes.status });
          return;
        }

        const tokenData = await tokenRes.json();
        if (cancelled) return;

        if (tokenData.accessToken) {
          setThreeDsAccessToken(tokenData.accessToken);
          if (accessTokenInputRef.current) accessTokenInputRef.current.value = tokenData.accessToken;
        } else {
          console.warn('[3DS] Sem access token:', tokenData.error);
          log3dsClientError('NO_ACCESS_TOKEN', tokenData);
        }

        // `environment` vem do get3dsToken: 'sandbox' | 'production'
        const isSandboxEnv = tokenData.environment !== 'production';

        (window as any).bpmpi_config = function () {
          return {
            onReady: function () {
              setThreeDsReady(true);
              console.log('[3DS] Script MPI pronto.');
            },
            onSuccess: function (e: any) {
              setThreeDsProcessing(false);
              console.log('[3DS] Autenticado com sucesso! ECI:', e?.Eci);
              submitReservationRef.current({
                cavv: e?.Cavv || '', xid: e?.Xid || '', eci: e?.Eci || '',
                version: e?.Version || '2', referenceId: e?.ReferenceId || '',
              });
            },
            onFailure: function (e: any) {
              setThreeDsProcessing(false);
              console.warn('[3DS] Autenticação falhou — prosseguindo sem Liability Shift:', e);
              log3dsClientError('ON_FAILURE', e);
              submitReservationRef.current(undefined);
            },
            onUnenrolled: function (e: any) {
              setThreeDsProcessing(false);
              console.warn('[3DS] Cartão não elegível para 3DS — prosseguindo sem Liability Shift:', e);
              log3dsClientError('ON_UNENROLLED', e);
              submitReservationRef.current(undefined);
            },
            onDisabled: function () {
              setThreeDsProcessing(false);
              console.warn('[3DS] Autenticação desabilitada (bpmpi_auth=false) — prosseguindo sem 3DS.');
              log3dsClientError('ON_DISABLED', {});
              submitReservationRef.current(undefined);
            },
            onError: function (e: any) {
              const wasUserInitiated = threeDsProcessingRef.current;
              setThreeDsProcessing(false);
              console.error('[3DS] Erro sistêmico na autenticação:', e);
              log3dsClientError('ON_ERROR', { error: e, wasUserInitiated });
              if (wasUserInitiated) {
                console.warn('[3DS] Prosseguindo sem 3DS após erro sistêmico (mobile/Amex/timeout).');
                submitReservationRef.current(undefined);
              }
            },
            onUnsupportedBrand: function (e: any) {
              const wasUserInitiated = threeDsProcessingRef.current;
              setThreeDsProcessing(false);
              console.error('[3DS] Bandeira não suportada pelo 3DS:', e);
              log3dsClientError('ON_UNSUPPORTED_BRAND', e);
              if (wasUserInitiated) {
                alert('A bandeira deste cartão não é suportada pela autenticação 3DS.\n\n' + (e?.ReturnMessage || ''));
                setLoading(false);
              }
            },
            Environment: isSandboxEnv ? 'SDB' : 'PRD',
            Debug: true,
          };
        };

        const script = document.createElement('script');
        script.id = scriptId;
        script.src = isSandboxEnv
          ? 'https://mpisandbox.braspag.com.br/Scripts/BP.Mpi.3ds20.min.js'
          : 'https://mpi.braspag.com.br/Scripts/BP.Mpi.3ds20.min.js';
        script.async = true;
        script.onerror = function (e) {
          console.error('[3DS] Falha ao carregar o script Braspag MPI:', e);
          log3dsClientError('SCRIPT_LOAD_ERROR', 'Falha ao carregar script BP.Mpi.3ds20.min.js via CDN Braspag');
        };
        document.head.appendChild(script);
      } catch (err: any) {
        console.warn('[3DS] Falha ao preparar autenticação 3DS:', err.message);
        log3dsClientError('PREPARE_EXCEPTION', err.message);
      }
    })();

    return () => { cancelled = true; };
  }, [paymentMethod]);


  // Fetch available terms documents
  useEffect(() => {
    fetch('/api/admin/terms')
      .then(r => r.json())
      .then(data => {
        if (Array.isArray(data)) {
          const paisDoc = data.find((d: any) => d.type === 'PAIS');
          setTermsAvailable({
            reserva: data.some((d: any) => d.type === 'RESERVA'),
            pais: !!paisDoc,
            paisUrl: paisDoc?.mimeType === 'text/uri-list' ? safeTermsHref(paisDoc.fileName, '/api/terms/pais') : '/api/terms/pais',
            brasil: data.some((d: any) => d.type === 'BRASIL_ONLINE'),
          });
        }
      })
      .catch(() => { });
  }, []);

  // When booking loads, resolve selected extras from xrsInsurances (real getQuote data)
  useEffect(() => {
    if (!booking) return;
    const extrasMap: Record<string, number> = booking.extras || {};
    const selectedCodes = Object.keys(extrasMap).filter(k => extrasMap[k] > 0);
    if (selectedCodes.length === 0) { setExtrasDetails([]); return; }

    // xrsInsurances now has { code, name, price, priceBRL } from getQuote
    const xrsIns: any[] = booking.xrsInsurances || [];
    // Fallback: optionalInsurances from booking.car (old format)
    const allInsurances: any[] = booking.car?.optionalInsurances || [];
    const resolved = selectedCodes.map(code => {
      const qi = xrsIns.find((i: any) => i.code === code);
      const ins = allInsurances.find((i: any) => i.code === code);
      const priceBRL = qi?.priceBRL || parseFloat(ins?.priceInBookingCurrency || ins?.price || "0");
      return {
        id: code,
        name: qi?.name || code,
        pricePerDay: priceBRL, // total price (rentalPriceInBookingCurrencyAI is already total)
        pricePerDayEUR: qi?.price || parseFloat(ins?.price || "0"),
        qty: extrasMap[code],
        isTotal: !!qi, // if from quoteInsurances, priceBRL is already total (not per day)
        ins: ins || qi,
      };
    }).filter(Boolean);
    setExtrasDetails(resolved);
  }, [booking]);

  // Regra on-line (payer ba) × balcão (payer sem ba) — ETO: refaz a cotação com os opcionais
  const { split: paymentSplit, status: splitStatus } = useEtoPaymentSplit(booking, setBooking);

  // ETO CIDs have their own separate flow — no price-comparison getQuote
  const ETO_CIDS = ['56935466', '56935495'];

  // Tariff type from booking (POA or ETO)
  const tariffType: string = booking?.tariffType || 'POA';
  const stationCountry: string = booking?.stationCountry || '';

  // ✅ Buscar preço SEM contrato via getQuote para calcular economia real
  // O preço COM contrato já está em booking.car (veio do getMultipleRates com contractID)
  useEffect(() => {
    if (!booking) return;
    const contractID = booking.contractID;
    if (!contractID) return;
    if (ETO_CIDS.includes(contractID)) return; // ETO flow has its own getQuote — skip CC comparison

    const fetchStandardPrice = async () => {
      setLoadingQuote(true);
      try {
        const res = await fetch("/api/europcar/getQuote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            carCategory: booking.car?.carCategoryCode,
            pickupStation: booking.pickupStation,
            returnStation: booking.returnStation || booking.pickupStation,
            pickupDate: booking.pickupDate,
            returnDate: booking.returnDate,
            pickupTime: booking.pickupTime || "1000",
            returnTime: booking.returnTime || "1000",
            // ⚠️ SEM contractID → retorna preço de tabela (sem desconto)
          }),
        });
        const data = await res.json();

        // xml2js com explicitArray:false → atributos XML ficam em $
        // Estrutura: data.message.serviceResponse.reservation.$
        const resNode = data?.message?.serviceResponse?.reservation;
        const attrs = resNode?.$ ?? resNode ?? null;

        console.log("[checkout] getQuote SEM contrato - attrs:", JSON.stringify(attrs)?.slice(0, 300));

        if (attrs?.totalRateEstimate) {
          setStandardQuote(attrs);
        } else {
          console.warn("[checkout] getQuote não retornou totalRateEstimate. Estrutura:", JSON.stringify(data)?.slice(0, 500));
        }
      } catch (e) {
        console.error("[checkout] Falha ao buscar preço padrão:", e);
      } finally {
        setLoadingQuote(false);
      }
    };

    fetchStandardPrice();
  }, [booking]);

  // --- Auto-fill when logged in (login still optional) ---
  const [showLogin, setShowLogin] = useState(false);

  useEffect(() => {
    const isLinkFlow = typeof window !== "undefined" && !!sessionStorage.getItem("europcar_payment_link_token");
    const roleNow = String((session?.user as any)?.role || "").toUpperCase();
    const sellerNow = roleNow === "VENDEDOR" || roleNow === "VENDEDOR_ADMIN";
    // Vendedor vendendo para um cliente: fidelidade e voo começam vazios (só preenche se o vendedor digitar)
    if (status === "authenticated" && sellerNow && !isLinkFlow) {
      setLoyaltyProgramId("");
      setLoyaltyProgramName("");
      setLoyaltyId("");
      setFlightNumber("");
    }
    if (status === "authenticated" && session?.user?.email && !isLinkFlow && !sellerNow) {
      // Fetch full profile to get phone, city, cpf
      fetch("/api/auth/me")
        .then(r => r.json())
        .then(user => {
          if (user.name) {
            const parts = user.name.split(" ");
            setNome(parts[0]);
            if (parts.length > 1) setSobrenome(parts.slice(1).join(" "));
          }
          if (user.email) setEmail(user.email);
          if (user.phone) setTelefone(user.phone);
          if (user.cpf) setCpf(user.cpf);
        })
        .catch(console.error);
    }
  }, [status, session]);

  // State to show last pix-status response for debugging
  const [pixDebug, setPixDebug] = useState<string>("");

  // Timer countdown (visual only)
  useEffect(() => {
    let timer: NodeJS.Timeout;
    if (merchantOrderId && !resNumber && paymentMethod === "PIX") {
      timer = setInterval(() => {
        setTimeLeft(prev => {
          if (prev <= 1) { clearInterval(timer); return 0; }
          return prev - 1;
        });
      }, 1000);
    }
    return () => clearInterval(timer);
  }, [merchantOrderId, resNumber, paymentMethod]);

  // PIX status polling — separate from timer to avoid React state updater issues
  useEffect(() => {
    let pollTimer: NodeJS.Timeout;
    if (merchantOrderId && !resNumber && paymentMethod === "PIX") {
      const checkPixStatus = async () => {
        try {
          const res = await fetch(`/api/reservas/pix-status?orderId=${merchantOrderId}`);
          const d = await res.json();
          setPixDebug(`[${new Date().toLocaleTimeString()}] HTTP ${res.status} → ${JSON.stringify(d)}`);
          
          if (d.status === "PAID" && d.resNumber) {
            setResNumber(d.resNumber);
            clearInterval(pollTimer);
            if (d.conversionToken) {
              try { sessionStorage.setItem(`europcar_conversion_tk_${d.resNumber}`, d.conversionToken); } catch {}
            }
            // Journey tracking — Step 5: PIX payment confirmed
            try {
              const sessionId = sessionStorage.getItem("europcar_journey_session");
              if (sessionId) {
              const customerName = `${nome} ${sobrenome}`.trim();
              fetch("/api/journey/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId,
                  step: 5,
                  resNumber: d.resNumber,
                  paymentMethod: "PIX",
                  status: "COMPLETED",
                  userId: customerName ? `${customerName} (${email})` : (session?.user?.email || undefined),
                }),
              }).catch(() => { });
              sessionStorage.removeItem("europcar_journey_session");
              }
            } catch { }
            // Regra on-line × balcão: leva os blocos para a tela de confirmação
            try {
              const b = JSON.parse(sessionStorage.getItem("europcar_booking") || "null");
              if (b?.paymentSplit) sessionStorage.setItem(`europcar_payment_split_${d.resNumber}`, JSON.stringify(b.paymentSplit));
            } catch { }
            // Redirect to thank you page
            window.location.href = `/obrigado?res=${encodeURIComponent(d.resNumber)}&method=PIX`;
          }
        } catch (err: any) {
          setPixDebug(`[${new Date().toLocaleTimeString()}] ERRO: ${err.message}`);
        }
      };

      // First check immediately, then every 5 seconds
      checkPixStatus();
      pollTimer = setInterval(checkPixStatus, 5000);
    }
    return () => clearInterval(pollTimer);
  }, [merchantOrderId, resNumber, paymentMethod]);

  // Allow rendering even when session is still loading — guests don't need a session
  // Only show loading spinner if status===loading AND we haven't loaded the booking data yet
  // (prevents flash for logged-in users whose data auto-fills)

  if (!booking) return (
    <div className="min-h-screen bg-[#f7f7f7] flex items-center justify-center">
      <p className="font-bold text-gray-600">Carregando reserva... Se não aparecer, volte e selecione um veículo.</p>
    </div>
  );

  // --- Extract values from XRS car object ---
  const car = booking.car || {};
  const carCode = car.carCategoryCode || "";
  const carName = car.carCategorySample || carCategoryOverrides[carCode] || car.carCategoryName || car.name || "Veículo não identificado";
  const carCategoryDesc = car.carCategoryName || "";
  const carSample = car.carCategorySample || "";
  const currency = car.currency || "EUR";


  // Pickup/return info
  const pickupStation = booking.pickupStation || car.pickupLoc || "";
  const returnStation = booking.returnStation || booking.pickupStation || "";
  const isSameStation = !returnStation || returnStation === pickupStation;
  const displayPickupStationName = pickupStationName || booking.pickupStationName || pickupStation;
  const displayReturnStationName = returnStationName || booking.returnStationName || (isSameStation ? displayPickupStationName : returnStation);
  const displayPickupStationAddress = pickupStationAddress || booking.pickupStationAddress || booking.pickupAddress || "";
  const displayReturnStationAddress = returnStationAddress || booking.returnStationAddress || booking.returnAddress || (isSameStation ? displayPickupStationAddress : "");
  const pickupDate = booking.pickupDate || "";
  const returnDate = booking.returnDate || "";
  const pickupTime = booking.pickupTime || "1000";
  const returnTime = booking.returnTime || booking.pickupTime || "1000";
  const driverCountry = booking.driverCountry || "BR";
  const driverCountryName = booking.driverCountryName || "Brasil";
  const formatDate = (d: string) => d?.length === 8 ? `${d.slice(6, 8)}/${d.slice(4, 6)}/${d.slice(0, 4)}` : d;

  // --- Calculate prices ---
  const contractID = booking?.contractID || "";
  const bookingCurrency = car.bookingCurrencyOfTotalRateEstimate || "";

  // ✅ Preço do carro JÁ É o preço contratado (veio de getMultipleRates com contractID)
  const totalRateXRS = parseFloat(car.totalRateEstimate || car.total || 0);
  const totalBRL = parseFloat(car.totalRateEstimateInBookingCurrency || 0);

  // Preço de tabela SEM contrato (do getQuote chamado sem contractID)
  const standardTotalXRS = standardQuote
    ? parseFloat(standardQuote.totalRateEstimate || standardQuote.totalRate || 0)
    : 0;
  const standardTotalBRL = standardQuote
    ? parseFloat(standardQuote.totalRateEstimateInBookingCurrency || standardQuote.totalRateInBookingCurrency || 0)
    : 0;

  // Economia = preço cheio (standardQuote) − preço contratado (car), OU desconto capturado na aplicação do CID POA em Passo 2
  const poaPromotion = booking?.poaPromotion && tariffType !== 'ETO' ? booking.poaPromotion : null;
  const discountXRS = standardTotalXRS > 0 && totalRateXRS > 0 ? standardTotalXRS - totalRateXRS : 0;
  const discountBRL = standardTotalBRL > 0 && totalBRL > 0 ? standardTotalBRL - totalBRL : 0;
  const poaPromoSavingsBRL =
    paymentMethod === 'BALCAO'
      ? (poaPromotion && Number(poaPromotion.savingsBRL) > 0.01
          ? Number(poaPromotion.savingsBRL)
          : (discountBRL > 0.01 && contractID ? discountBRL : 0))
      : 0;
  const poaPromoSavingsLocal =
    paymentMethod === 'BALCAO'
      ? (poaPromotion && Number(poaPromotion.savingsLocal) > 0.01
          ? Number(poaPromotion.savingsLocal)
          : (discountXRS > 0.01 && contractID ? discountXRS : 0))
      : 0;
  const poaPromoPct =
    poaPromotion && Number(poaPromotion.actualDiscountPct) > 0
      ? Number(poaPromotion.actualDiscountPct)
      : (standardTotalBRL > 0 && poaPromoSavingsBRL > 0.01
          ? Math.round((poaPromoSavingsBRL / standardTotalBRL) * 100)
          : 0);
  const hasContract = contractID !== "";  // tag aparece SEMPRE quando há contrato
  const hasDiscountValue = discountXRS > 0.01 || poaPromoSavingsBRL > 0.01; // valor exato quando capturado ou via getQuote

  const exchangeRate = parseFloat(car?.exchangeRate || booking?.car?.exchangeRate || '1') || 1;
  const hasLocal = currency !== 'BRL' && exchangeRate > 0;
  const localSymbol = currency === 'EUR' ? '€' : currency;

  const fmtBRL = (val: number) => `R$ ${val.toFixed(2).replace('.', ',')}`;
  const fmtLocal = (val: number) => {
    try {
      return new Intl.NumberFormat('pt-BR', {
        style: 'currency',
        currency: currency || 'EUR',
        minimumFractionDigits: 2,
        maximumFractionDigits: 2,
      }).format(val);
    } catch {
      return `${localSymbol || currency} ${val.toFixed(2).replace('.', ',')}`;
    }
  };

  // Itens mandatórios de equipamento para POA
  const mandatoryEquipList: any[] = booking?.mandatoryEquipment?.length
    ? booking.mandatoryEquipment
    : (car?.mandatoryEquipmentList || []);
  const mandatoryEquipBRL = mandatoryEquipList.reduce((s: number, m: any) => s + (parseFloat(m.priceBRL) || 0), 0);
  const mandatoryEquipLocal = mandatoryEquipList.reduce((s: number, m: any) => s + (parseFloat(m.priceLocal) || 0), 0);

  const baseVehicleTotalBRL = paymentMethod === 'BALCAO' && mandatoryEquipBRL > 0
    ? (car.baseRateEstimateInBookingCurrency ? parseFloat(car.baseRateEstimateInBookingCurrency) : Math.max(0, (totalBRL > 0 ? totalBRL : totalRateXRS) - mandatoryEquipBRL))
    : (totalBRL > 0 ? totalBRL : totalRateXRS);

  const baseVehicleTotalLocal = paymentMethod === 'BALCAO' && mandatoryEquipLocal > 0
    ? (car.baseRateEstimate ? parseFloat(car.baseRateEstimate) : (exchangeRate > 0 ? baseVehicleTotalBRL / exchangeRate : 0))
    : (exchangeRate > 0 ? (totalBRL > 0 ? totalBRL : totalRateXRS) / exchangeRate : totalRateXRS);

  // Calculate days (ciclos de 24h + tolerância do país + prioridade da API XRS)
  const days = calculateRentalDays({
    pickupDate,
    pickupTime,
    returnDate,
    returnTime,
    station: pickupStation,
    country: stationCountry || driverCountry,
    apiDuration: booking?.duration || car?.duration || booking?._duration,
  });

  // Build car image URL
  const carImgUrl = car.imageUrl
    || (carCode ? `https://static.europcar.com/carvisuals/partners/835x557/${carCode}_IT.png` : "")
    || `https://placehold.co/400x200/f5f5f5/008d36?text=${carCode || "CAR"}`;

  // ── Valor a cobrar online ────────────────────────────────────────────────
  // totalBRL = tarifa total do XRS (chargesDetail=TRE, dado real)
  // airportSurchargeBRL = sobretaxa de aeroporto (pago no balcão pela Europcar)
  // Cielo cobra: totalBRL − airportSurchargeBRL
  //
  // ⚠️ NÃO usar payerSplit.driverDueBRL para definir o valor da Cielo:
  // o campo dueToPayInBookingCurrency do XRS pode incluir valores adicionais
  // (ex: depósito, tarifas futuras) que não correspondem ao valor real a cobrar online.
  // payerSplit é mantido apenas para auditoria/GW.
  const payerSplit = booking?.payerSplit ?? null;

  // Cobranças a pagar no balcão — definidas pelo XRS via campo paidBy
  // paidBy='business' → conta corporativa (BA) → pago no balcão, NÃO cobrar online
  // paidBy='counter'  → chrgTy 00024 (airport surcharge) → SEMPRE balcão
  // paidBy='driver'   → motorista → cobrar online via Cielo
  const AIRPORT_CODES = ['APF','APT','AIRPORTFEE','APS','ASF','APF2','APTF','STF'];
  const counterCharges = (booking?.quoteInsurances || []).filter((i: any) => {
    // paidBy='counter' ou 'business' = balcão
    if (i.paidBy === 'counter' || i.paidBy === 'business') return true;
    // Airport surcharge codes sem paidBy = balcão (fallback por código)
    if (!i.paidBy && AIRPORT_CODES.includes((i.code || '').toUpperCase())) return true;
    return false;
  });
  const hasXRSPayerData = (booking?.quoteInsurances || []).some((i: any) => i.paidBy && i.paidBy !== 'unknown');
  const airportSurchargeBRL = counterCharges.reduce((sum: number, ins: any) => {
    const val = ins.rentalPriceInBookingCurrencyAI > 0
      ? ins.rentalPriceInBookingCurrencyAI
      : (ins.priceInBookingCurrency > 0 ? ins.priceInBookingCurrency : ins.price);
    return sum + (parseFloat(val) || 0);
  }, 0);

  // Valor a cobrar online = total XRS − sobretaxa aeroporto (paga no balcão)
  const checkoutScope = resolveStationScope(booking?.stationCountry, booking?.pickupStation || car?.pickupLoc);
  const isBrazilReservation = checkoutScope === "NATIONAL";
  const isIntlCouponActive = !isBrazilReservation && !!couponResult && couponResult.eligible !== false;
  const activeCouponDiscountBRL =
    tariffType === "ETO"
      ? (paymentSplit?.coupon?.discountBRL ?? (!paymentSplit && couponResult?.eligible !== false ? Number(couponResult?.discountBRL ?? couponResult?.discountAmount) || 0 : 0))
      : (isBrazilReservation && couponResult && couponResult.eligible !== false ? Math.max(0, Number(couponResult.discountBRL ?? couponResult.discountAmount) || 0) : 0);

  // ETO com regra por linha: on-line = linhas com payer ba (payerList) + margem do painel.
  // Com o split ativo NUNCA cai no cálculo antigo: sem linha com ba, on-line = 0 (tudo no balcão).
  const legacyCouponDeductionBRL = !paymentSplit && couponResult?.eligible !== false ? (Number(couponResult?.discountBRL ?? couponResult?.discountAmount) || 0) : 0;
  const legacyBaseAmountBRL = Math.max(0, (totalBRL > 0 ? totalBRL : totalRateXRS) - airportSurchargeBRL - legacyCouponDeductionBRL);
  const baseAmountBRL = paymentSplit ? (paymentSplit.online?.subtotalBRL ?? 0) : legacyBaseAmountBRL;
  const amountInCents = Math.round(baseAmountBRL * 100);
  const splitLoading = tariffType === 'ETO' && (splitStatus === 'loading' || splitStatus === 'idle');
  // ETO sem nenhuma linha com ba: não há o que cobrar on-line — não é possível pagar esta tarifa no site.
  const etoNothingOnline = !!paymentSplit && !paymentSplit.online && paymentMethod !== 'BALCAO';
  // Nomes PT-BR dos opcionais escolhidos (para itens que o mapa do XRS não traduz)
  const splitNameOverrides: Record<string, string> = {};
  for (const ins of booking?.xrsInsurances || []) if (ins?.code && ins?.name) splitNameOverrides[String(ins.code).toUpperCase()] = ins.name;
  for (const eq of booking?.xrsEquipment || []) if (eq?.code && eq?.name) splitNameOverrides[String(eq.code).toUpperCase()] = eq.name;
  const rememberSplitForConfirmation = (res: string, serverSplit?: any) => {
    const s = serverSplit || paymentSplit;
    if (!res) return;
    if (s) {
      try { sessionStorage.setItem(`europcar_payment_split_${res}`, JSON.stringify(s)); } catch { }
    }
    if (couponResult && couponResult.eligible !== false && activeCouponDiscountBRL > 0) {
      try {
        sessionStorage.setItem(`europcar_coupon_${res}`, JSON.stringify({
          code: couponCode.toUpperCase().trim(),
          scope: couponResult.scope,
          appliedPercent: couponResult.appliedPercent,
          discountBRL: activeCouponDiscountBRL,
          discountLabel: couponResult.discountLabel,
        }));
      } catch { }
    }
  };

  // Para BALCÃO: total completo = veículo + proteções (xrsInsurances) + equipamentos + extras DB
  const _extrasSumBRL = extrasDetails.reduce((s: number, e: any) => {
    const val = e.isTotal ? e.pricePerDay : e.pricePerDay * days;
    return s + val * e.qty;
  }, 0);
  const _equipSumBRL = (booking?.xrsEquipment || []).reduce((s: number, eq: any) => {
    const t = parseFloat(eq.totalBRL || 0);
    const d = parseFloat(eq.priceBRL || 0);
    return s + (t > 0 ? t : d * days) * (eq.qty || 1);
  }, 0);
  // Proteções XRS selecionadas (Super CDW, WWI, PREMIUM, etc.)
  const _insSumBRL = (booking?.xrsInsurances || []).reduce((s: number, ins: any) => {
    return s + parseFloat(ins.priceBRL || 0);
  }, 0);
  // Full amount for BALCÃO confirmation page and EUR display (all paid at counter)
  const poaCouponDeductionBRL = isBrazilReservation && couponResult?.eligible !== false ? (Number(couponResult?.discountBRL ?? couponResult?.discountAmount) || 0) : 0;
  const balcaoFullAmountCents = Math.round(Math.max(0, (totalBRL > 0 ? totalBRL : totalRateXRS) + _extrasSumBRL + _equipSumBRL + _insSumBRL - poaCouponDeductionBRL) * 100);


  // Fidelidade e voo são opcionais: só envia o que foi realmente preenchido
  const buildOptionalTravelData = () => {
    const out: Record<string, string> = {};
    const progId = loyaltyProgramId.trim();
    const memberId = loyaltyId.trim();
    if (progId && memberId) {
      out.loyaltyProgramId = progId;
      out.loyaltyProgramName = loyaltyProgramName;
      out.loyaltyId = memberId;
    }
    const flight = flightNumber.trim();
    if (flight) out.flightNumber = flight;
    return out;
  };

  // Envia a reserva de fato para o backend. threeDsAuth vem preenchido quando o
  // callback onSuccess do BP.Mpi trouxe CAVV/ECI; undefined nos demais casos
  // (falha, não elegível, desabilitado) — a cobrança segue sem Liability Shift.
  const submitReservation = async (threeDsAuth?: { cavv: string; xid: string; eci: string; version: string; referenceId: string }) => {
    try {
      const journeySessionId = sessionStorage.getItem("europcar_journey_session") || undefined;
      const res = await fetch("/api/reservas", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingData: booking,
          paymentLinkToken: paymentLinkToken || undefined,
          customerData: {
            nome,
            sobrenome,
            email,
            telefone,
            documentType,
            cpf: documentType === "CPF" ? cpf : "",
            passport: documentType === "PASSPORT" ? passport : "",
            journeySessionId,
            ...buildOptionalTravelData(),
            ...(pidAcknowledged ? { pidAcknowledged: true, pidAcknowledgedAt: new Date().toISOString() } : {}),
          },
          paymentData: {
            method: paymentMethod,
            amountInCents: paymentMethod === 'BALCAO' ? balcaoFullAmountCents : amountInCents,
            installments: paymentMethod === "CREDIT" ? ccInstallments : 1,
            // Reaproveita o mesmo MerchantOrderId autenticado no 3DS — evita
            // inconsistência entre a autenticação e a cobrança na Cielo.
            merchantOrderId: paymentMethod === "CREDIT" ? ccOrderNumber : undefined,
            creditCard: paymentMethod === "CREDIT" ? {
              name: ccName,
              number: ccNumber,
              validity: ccValidity,
              cvv: ccCvv,
              threeDsAuth,
            } : undefined,
          },
          xrsEquipment: booking?.xrsEquipment || [],
          xrsInsurances: booking?.xrsInsurances || [],
          voucherData: undefined,
          // Cupom de desconto
          ...(couponResult && couponResult.eligible !== false ? {
            couponData: {
              code: couponCode.toUpperCase().trim(),
              scope: couponResult.scope,
              appliedPercent: couponResult.appliedPercent,
              discountBRL: activeCouponDiscountBRL,
              discountLocal: couponResult.discountLocal || paymentSplit?.coupon?.discountLocal || 0,
              baseRateBRL: couponResult.baseRateBRL || booking?.coupon?.baseRateNetBRL || 0,
              appliedMarkupBefore: couponResult.appliedMarkupBefore ?? booking?.coupon?.appliedMarkupBefore ?? 0,
              effectiveMarkupAfter: couponResult.effectiveMarkupAfter ?? booking?.coupon?.effectiveMarkupAfter ?? 0,
              isPremiumTariff: isZeroExcessBooking(booking),
              discountLabel: couponResult.discountLabel,
              accepted: acceptCouponTerms,
              acceptedAt: new Date().toISOString(),
              acceptedText: isBrazilReservation
                ? "Desconto aplicado sobre o Base Rate da locação nacional"
                : "Desconto válido exclusivamente para pagamentos pré-pagos com Tarifa Premium sobre o Base Rate",
            },
          } : {}),
        }),
      });
      const json = await res.json();
      if (res.ok) {
        if (paymentLinkToken) {
          sessionStorage.removeItem("europcar_payment_link_token");
          sessionStorage.removeItem("europcar_payment_link_customer");
        }
        if (paymentMethod === "PIX" && json.pixData) {
          setPixQrCode(json.pixData.qrCodeString);
          setMerchantOrderId(json.merchantOrderId);
        } else if (json.onRequest) {
          setIsOnRequest(true);
          setOnRequestItems(json.onRequestItems || []);
          setResNumber(json.resNumber);
          if (json.accountCreated) setAccountCreated(true);
          // Journey tracking — Step 5: Reservation completed (on-request)
          try {
            const sessionId = sessionStorage.getItem("europcar_journey_session");
            if (sessionId) {
              const customerName = `${nome} ${sobrenome}`.trim();
              fetch("/api/journey/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId,
                  step: 5,
                  resNumber: json.resNumber,
                  paymentMethod,
                  status: "COMPLETED",
                  userId: customerName ? `${customerName} (${email})` : (session?.user?.email || undefined),
                }),
              }).catch(() => { });
              sessionStorage.removeItem("europcar_journey_session");
            }
          } catch { }
          // Redirect to thank you page after a brief delay (let on-request UI show first)
          rememberSplitForConfirmation(json.resNumber, json.paymentSplit);
          if (json.conversionToken) {
            try { sessionStorage.setItem(`europcar_conversion_tk_${json.resNumber}`, json.conversionToken); } catch {}
          }
          setTimeout(() => {
            window.location.href = (() => {
              const redirectAmount = paymentMethod === 'BALCAO' ? balcaoFullAmountCents : amountInCents;
              const base = `/obrigado?res=${encodeURIComponent(json.resNumber)}&method=${paymentMethod === 'BALCAO' ? 'BALCAO' : 'CREDIT'}&amount=${redirectAmount}`;
              // Para BALCÃO: passa moeda e taxa de câmbio para exibir na moeda da estação
              if (paymentMethod === 'BALCAO' && currency && currency !== 'BRL') {
                const exchRate = parseFloat(car?.exchangeRate || '1');
                return base + `&currency=${encodeURIComponent(currency)}&exchangeRate=${exchRate}`;
              }
              return base;
            })();
          }, 2000);
        } else {
          setResNumber(json.resNumber);
          if (json.accountCreated) setAccountCreated(true);
          // Journey tracking — Step 5: Reservation completed (credit/balcão)
          try {
            const sessionId = sessionStorage.getItem("europcar_journey_session");
            if (sessionId) {
              const customerName = `${nome} ${sobrenome}`.trim();
              fetch("/api/journey/track", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({
                  sessionId,
                  step: 5,
                  resNumber: json.resNumber,
                  paymentMethod,
                  status: "COMPLETED",
                  userId: customerName ? `${customerName} (${email})` : (session?.user?.email || undefined),
                }),
              }).catch(() => { });
              sessionStorage.removeItem("europcar_journey_session");
            }
          } catch { }
          // Redirect to thank you page
          rememberSplitForConfirmation(json.resNumber, json.paymentSplit);
          if (json.conversionToken) {
            try { sessionStorage.setItem(`europcar_conversion_tk_${json.resNumber}`, json.conversionToken); } catch {}
          }
          window.location.href = (() => {
              const redirectAmount = paymentMethod === 'BALCAO' ? balcaoFullAmountCents : amountInCents;
              const base = `/obrigado?res=${encodeURIComponent(json.resNumber)}&method=${paymentMethod === 'BALCAO' ? 'BALCAO' : 'CREDIT'}&amount=${redirectAmount}`;
              // Para BALCÃO: passa moeda e taxa de câmbio para exibir na moeda da estação
              if (paymentMethod === 'BALCAO' && currency && currency !== 'BRL') {
                const exchRate = parseFloat(car?.exchangeRate || '1');
                return base + `&currency=${encodeURIComponent(currency)}&exchangeRate=${exchRate}`;
              }
              return base;
            })();
        }
      } else {
        const errorMsg = json.error || "Desconhecido";
        try {
          const sessionId = sessionStorage.getItem("europcar_journey_session");
          if (sessionId) {
            const customerName = `${nome} ${sobrenome}`.trim();
            fetch("/api/journey/track", {
              method: "POST",
              headers: { "Content-Type": "application/json" },
              body: JSON.stringify({
                sessionId,
                step: 4,
                status: "ABANDONED",
                abandonedAt: `Etapa 4 - Falha no pagamento: ${errorMsg}`,
                userId: customerName ? `${customerName} (${email})` : undefined,
                paymentMethod,
                selectedExtras: {
                  customer: {
                    name: customerName,
                    email,
                    phone: telefone,
                    cpf: documentType === "CPF" ? cpf : "",
                    passport: documentType === "PASSPORT" ? passport : "",
                    documentType,
                  },
                  attemptError: errorMsg,
                  lastAttemptAt: new Date().toISOString(),
                },
              }),
            }).catch(() => { });
          }
        } catch { }
        if (json.code === 'VEHICLE_NOT_AVAILABLE') {
          if (confirm(`${errorMsg}\n\nDeseja voltar para a seleção de veículos e escolher outro modelo disponível?`)) {
            window.location.href = '/reservation/vehicles';
            return;
          }
        } else {
          alert("Erro ao finalizar reserva: " + errorMsg);
        }
      }
    } catch {
      try {
        const sessionId = sessionStorage.getItem("europcar_journey_session");
        if (sessionId) {
          const customerName = `${nome} ${sobrenome}`.trim();
          fetch("/api/journey/track", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              sessionId,
              step: 4,
              status: "ABANDONED",
              abandonedAt: "Etapa 4 - Falha de conexão / timeout",
              userId: customerName ? `${customerName} (${email})` : undefined,
              paymentMethod,
              selectedExtras: {
                customer: {
                  name: customerName,
                  email,
                  phone: telefone,
                  cpf: documentType === "CPF" ? cpf : "",
                  passport: documentType === "PASSPORT" ? passport : "",
                  documentType,
                },
                attemptError: "Falha de conexão / timeout ao processar reserva",
                lastAttemptAt: new Date().toISOString(),
              },
            }),
          }).catch(() => { });
        }
      } catch { }
      alert("Falha de conexão.");
    } finally {
      setLoading(false);
    }
  };

  // Ref sempre com a versão mais atual de submitReservation — os callbacks do BP.Mpi
  // (montados uma vez em window.bpmpi_config) chamam submitReservationRef.current(...).
  // Atribuição direta (não useEffect): este ponto do componente fica DEPOIS de vários
  // "return" condicionais acima (status==="loading", !booking, ...) — um useEffect aqui
  // violaria a ordem de hooks entre renders (React error #310) porque nem sempre seria
  // alcançado. Atribuição de ref durante o render é segura e não tem essa restrição.
  submitReservationRef.current = submitReservation;

  // Vendedor: congela a cotação e gera o link para o cliente pagar
  const handleGenerateSellerLink = async () => {
    setSellerLinkError("");
    if (!booking) return;
    if (!nome.trim() || !sobrenome.trim() || !validateEmail(email)) {
      setSellerLinkError("Preencha nome, sobrenome e um e-mail válido do condutor antes de gerar o link.");
      return;
    }
    setSellerLinkLoading(true);
    try {
      const res = await fetch("/api/vendedor/links", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          bookingData: booking,
          amountInCents,
          customerData: {
            nome,
            sobrenome,
            email,
            telefone,
            documentType,
            cpf: documentType === "CPF" ? cpf : "",
            passport: documentType === "PASSPORT" ? passport : "",
            ...buildOptionalTravelData(),
          },
        }),
      });
      const json = await res.json();
      if (!res.ok) { setSellerLinkError(json.error || "Não foi possível gerar o link."); return; }
      setSellerLinkUrl(`${window.location.origin}/pagar/${json.token}`);
    } catch {
      setSellerLinkError("Erro de conexão ao gerar o link. Tente novamente.");
    } finally {
      setSellerLinkLoading(false);
    }
  };

  const handleCheckout = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!booking) return;
    if (splitLoading || etoNothingOnline) return; // nada a cobrar on-line (ou valores ainda sendo calculados)
    if (!validateEmail(email)) {
      setEmailError("Por favor, insira um e-mail válido.");
      return;
    }
    setEmailError("");

    const isDocumentRequired = paymentMethod === "PIX" || paymentMethod === "CREDIT";
    if (isDocumentRequired && documentType === "CPF" && cpf.replace(/\D/g, "").length < 11) {
      alert("Por favor, informe um CPF válido com 11 dígitos.");
      return;
    }
    if (documentType === "PASSPORT" && ((isDocumentRequired && passport.trim().length < 4) || (passport.trim().length > 0 && passport.trim().length < 4))) {
      alert("Por favor, informe um número de passaporte válido.");
      return;
    }
    if (documentType === "PASSPORT" && paymentMethod === "PIX") {
      alert("O pagamento via PIX está disponível apenas para portadores de CPF. Utilize Cartão de Crédito.");
      setPaymentMethod(booking?.tariffType === "ETO" ? "CREDIT" : "BALCAO");
      return;
    }

    // 🇮🇹 Alerta PID+CNH para reservas na Itália — exige confirmação antes de prosseguir
    const isItalyReservation = (booking?.stationCountry || '').toUpperCase() === 'IT';
    if (isItalyReservation && !pidAcknowledged) {
      setShowPidModal(true);
      return;
    }

    setLoading(true);

    // Cartão de crédito precisa autenticar 3DS ANTES de cobrar — a submissão real
    // acontece dentro dos callbacks do BP.Mpi (onSuccess/onFailure/onUnenrolled/...),
    // chamados via submitReservationRef depois que window.bpmpi_authenticate() resolver.
    if (paymentMethod === "CREDIT") {
      const fullCustName = `${nome || ''} ${sobrenome || ''}`.trim();
      if (!threeDsReady || typeof (window as any).bpmpi_authenticate !== 'function') {
        alert("O sistema de segurança 3DS ainda está carregando. Aguarde alguns segundos e tente novamente.");
        fetch('/api/cielo/log-error', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'SUBMIT_3DS_NOT_READY',
            details: 'Cliente clicou em Pagar mas o script Braspag MPI não estava pronto ou carregado no DOM',
            cardBin: ccNumber ? ccNumber.replace(/\D/g, '').slice(0, 6) : undefined,
            customerName: fullCustName || undefined,
            customerEmail: email || undefined,
            customerPhone: telefone || undefined,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
            orderId: ccOrderNumber,
          }),
        }).catch(() => {});
        setLoading(false);
        return;
      }

      // Busca um Access Token 3DS FRESCO agora — o token buscado ao entrar no modo Cartão
      // pode ter expirado enquanto o cliente preenchia o resto do formulário, causando 401
      // em mpi.braspag.com.br/v2/3ds/init. Escreve direto no DOM (ref) para o script ler o
      // valor correto imediatamente, sem esperar o próximo render do React.
      try {
        const tokenRes = await fetch('/api/cielo/get3dsToken', { method: 'POST' });
        if (!tokenRes.ok) {
          alert(`Não foi possível iniciar a autenticação 3DS (HTTP ${tokenRes.status}). Tente novamente em instantes.`);
          fetch('/api/cielo/log-error', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'FRESH_TOKEN_HTTP_ERROR',
              details: { status: tokenRes.status },
              cardBin: ccNumber ? ccNumber.replace(/\D/g, '').slice(0, 6) : undefined,
              customerName: fullCustName || undefined,
              customerEmail: email || undefined,
              customerPhone: telefone || undefined,
              userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
              orderId: ccOrderNumber,
            }),
          }).catch(() => {});
          setLoading(false);
          return;
        }
        const tokenData = await tokenRes.json();
        if (!tokenData.accessToken) {
          alert("Não foi possível iniciar a autenticação 3DS: " + (tokenData.error || "token indisponível") + ". Tente novamente.");
          fetch('/api/cielo/log-error', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              event: 'FRESH_TOKEN_NO_ACCESS_TOKEN',
              details: tokenData,
              cardBin: ccNumber ? ccNumber.replace(/\D/g, '').slice(0, 6) : undefined,
              customerName: fullCustName || undefined,
              customerEmail: email || undefined,
              customerPhone: telefone || undefined,
              userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
              orderId: ccOrderNumber,
            }),
          }).catch(() => {});
          setLoading(false);
          return;
        }
        setThreeDsAccessToken(tokenData.accessToken);
        if (accessTokenInputRef.current) accessTokenInputRef.current.value = tokenData.accessToken;
      } catch (err: any) {
        alert("Falha ao preparar a autenticação 3DS. Verifique sua conexão e tente novamente.");
        fetch('/api/cielo/log-error', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            event: 'FRESH_TOKEN_EXCEPTION',
            details: err?.message,
            cardBin: ccNumber ? ccNumber.replace(/\D/g, '').slice(0, 6) : undefined,
            customerName: fullCustName || undefined,
            customerEmail: email || undefined,
            customerPhone: telefone || undefined,
            userAgent: typeof navigator !== 'undefined' ? navigator.userAgent : undefined,
            orderId: ccOrderNumber,
          }),
        }).catch(() => {});
        setLoading(false);
        return;
      }

      setThreeDsProcessing(true);
      (window as any).bpmpi_authenticate();
      return;
    }

    // PIX / BALCÃO / VOUCHER não passam por 3DS — envia direto.
    await submitReservation();
  };

  // ---- On Request confirmation screen ----
  if (resNumber && isOnRequest) {
    return (
      <div className="min-h-screen bg-[#f7f7f7] flex flex-col items-center justify-center p-4 gap-6">
        <div className="bg-[#008d36] px-6 py-3 rounded-md shadow-md">
          <img src="/logo.jpg" alt="Europcar" className="h-10 object-contain" />
        </div>
        <div className="bg-white p-10 rounded-lg shadow-xl max-w-lg w-full text-center border-t-8 border-yellow-400">
          <div className="w-20 h-20 bg-yellow-100 text-yellow-600 rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24">
              <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
            </svg>
          </div>
          <h1 className="text-2xl font-black text-gray-900 mb-2">Reserva em Análise</h1>
          <p className="text-gray-600 mb-4 text-sm">
            Um ou mais itens da sua reserva precisam de confirmação pela estação. A Europcar entrará em contato em até <strong>8 horas úteis</strong>.
          </p>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 mb-6">
            <span className="text-xs font-bold text-gray-500 uppercase tracking-widest block mb-1">Código de Reserva</span>
            <span className="text-3xl font-black text-[#008d36] tracking-widest">{resNumber}</span>
            <span className="block mt-2 text-xs text-yellow-700 font-bold bg-yellow-50 border border-yellow-200 rounded px-2 py-1">
              Status: Aguardando Confirmação (On Request)
            </span>
          </div>
          {onRequestItems.length > 0 && (
            <div className="text-left mb-6">
              <p className="text-xs font-bold text-gray-500 uppercase mb-2">Itens aguardando aprovação:</p>
              <ul className="space-y-1">
                {onRequestItems.map((item: any, i: number) => (
                  <li key={i} className="text-sm text-gray-700 flex items-center gap-2">
                    <span className="w-2 h-2 bg-yellow-400 rounded-full inline-block" />
                    {item.description || item.code || JSON.stringify(item)}
                  </li>
                ))}
              </ul>
            </div>
          )}
          <p className="text-xs text-gray-400 mb-6">
            Guarde o código acima. Se a solicitação não for confirmada, a reserva será cancelada automaticamente e você será contatado para alternativas.
          </p>
          <button onClick={() => window.location.href = "/"} className="font-bold text-[#008d36] hover:underline">
            Voltar para o início
          </button>
        </div>
      </div>
    );
  }

  // ---- Confirmation screen ----
  if (resNumber) {
    return (
      <div className="min-h-screen bg-[#f7f7f7] flex flex-col items-center justify-center p-4 gap-6">
        {/* Logo */}
        <div className="bg-[#008d36] px-6 py-3 rounded-md shadow-md">
          <img src="/logo.jpg" alt="Europcar" className="h-10 object-contain" />
        </div>

        <div className="bg-white p-10 rounded-lg shadow-xl max-w-lg w-full text-center border-t-8 border-[#008d36]">
          <div className="w-20 h-20 bg-green-100 text-[#008d36] rounded-full flex items-center justify-center mx-auto mb-6">
            <svg className="w-10 h-10" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" /></svg>
          </div>
          <h1 className="text-3xl font-black text-gray-900 mb-2">Reserva Confirmada!</h1>
          <p className="text-gray-600 mb-8">Anote seu código de reserva para apresentar no balcão.</p>
          <div className="bg-gray-50 border border-gray-200 rounded-lg p-6 mb-8">
            <span className="text-xs font-bold text-gray-500 uppercase tracking-widest block mb-1">Código de Reserva</span>
            <span className="text-4xl font-black text-[#008d36] tracking-widest">{resNumber}</span>
          </div>

          {/* Account creation notice */}
          {accountCreated && (
            <div className="bg-blue-50 border border-blue-200 rounded-lg p-4 mb-6 text-left">
              <p className="text-blue-800 font-bold text-sm mb-1">🎉 Conta criada automaticamente!</p>
              <p className="text-blue-700 text-sm">
                Enviamos um e-mail para <strong>{email}</strong> com seu login e senha temporária.
                Use-os para acessar suas reservas em qualquer momento.
              </p>
            </div>
          )}

          <button onClick={() => window.location.href = "/"} className="font-bold text-[#008d36] hover:underline">Voltar para o início</button>
        </div>
      </div>
    );
  }

  // ---- PIX QR screen ----
  if (merchantOrderId && !resNumber && paymentMethod === "PIX") {
    const minutes = Math.floor(Math.max(0, timeLeft) / 60);
    const seconds = Math.max(0, timeLeft) % 60;

    // Compute total for summary
    const extrasSumBRL = extrasDetails.reduce((s: number, e: any) => {
      const val = e.isTotal ? e.pricePerDay : e.pricePerDay * days;
      return s + val * e.qty;
    }, 0);
    const equipSumBRL = (booking?.xrsEquipment || []).reduce((s: number, eq: any) => {
      // totalBRL = rentalPriceInBookingCurrencyAI (total real do período do XRS)
      // priceBRL = priceInBookingCurrency (preço diário — fallback se totalBRL não existir)
      const eqTotalBRL = parseFloat(eq.totalBRL || 0);
      const eqDailyBRL = parseFloat(eq.priceBRL || 0);
      const p = eqTotalBRL > 0 ? eqTotalBRL : eqDailyBRL * days;
      return s + p * (eq.qty || 1);
    }, 0);

    const baseBRL = totalBRL > 0 ? totalBRL : totalRateXRS;
    // Proteções e acessórios são pagos na loja de destino — o valor cobrado
    // agora (amountInCents) é totalBRL menos a sobretaxa de aeroporto.
    const extrasAndEquipTotal = extrasSumBRL + equipSumBRL;

    const insNames: Record<string, string> = {
      TPL: "Resp. Civil (TPL)", LDW: "Danos e Roubo (LDW)",
      CDW: "Colisão (CDW)", THW: "Roubo (THW)",
      SCDW: "Super CDW", SPCDW: "Super CDW Premium",
      STHW: "Super THW", SPTHW: "Super THW Premium",
      MEDIUM: "Cobertura Média", PREMIUM: "Cobertura Premium",
      PREMPRE: "Premium Pré-pago", PREMUP: "Upgrade Premium",
      RSA: "Assistência 24h", APP: "Proteção Aparência",
      PAI: "Acidentes Pessoais", PEP: "Efeitos Pessoais",
    };

    return (
      <div className="min-h-screen bg-[#f7f7f7] flex flex-col items-center justify-center p-6 gap-6">
        {/* Logo */}
        <div className="bg-[#008d36] px-6 py-3 rounded-md shadow-md">
          <img src="/logo.jpg" alt="Europcar" className="h-10 object-contain" />
        </div>

        {/* Card — two columns on md+ */}
        <div className="bg-white rounded-xl shadow-xl w-full max-w-3xl overflow-hidden border-t-8 border-[#1b75bb]">
          <div className="flex flex-col md:flex-row">

            {/* Left — QR Code + Processing Status */}
            <div className="flex-1 flex flex-col items-center justify-center p-10 border-b md:border-b-0 md:border-r border-gray-100">
              <h1 className="text-2xl font-black text-gray-900 mb-1">Pague via PIX</h1>
              <p className="text-xs text-gray-500 mb-4 text-center">
                Pedido <strong className="text-gray-700">{merchantOrderId}</strong>.<br />Escaneie o QR Code ou copie o código abaixo.
              </p>

              <div className="bg-gray-50 rounded-lg p-4 mb-4">
                {timeLeft > 0 ? (
                  <>
                    {pixQrCode ? (
                      <img
                        src={`https://api.qrserver.com/v1/create-qr-code/?size=220x220&data=${encodeURIComponent(pixQrCode)}`}
                        alt="QR Code PIX"
                        className="w-48 h-48 mx-auto"
                      />
                    ) : (
                      <div className="w-48 h-48 bg-gray-200 animate-pulse flex items-center justify-center text-xs text-gray-500">Gerando...</div>
                    )}
                  </>
                ) : (
                  <div className="w-48 h-48 flex flex-col items-center justify-center text-red-500">
                    <span className="font-bold text-lg">QR Code Expirado</span>
                    <span className="text-xs text-gray-500 mt-1">Refaça a reserva.</span>
                  </div>
                )}
              </div>

              {/* Copy Pix Code */}
              {pixQrCode && timeLeft > 0 && (
                <button
                  onClick={() => { navigator.clipboard.writeText(pixQrCode); }}
                  className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-2.5 rounded-lg text-xs transition-colors mb-4 flex items-center justify-center gap-2"
                >
                  📋 Copiar código PIX
                </button>
              )}

              {/* Processing Status Bar */}
              {timeLeft > 0 && (
                <div className="w-full bg-blue-50 border border-blue-200 rounded-xl p-4 mb-4">
                  {/* Pulsing indicator */}
                  <div className="flex items-center gap-3 mb-3">
                    <div className="relative">
                      <div className="w-3 h-3 bg-blue-500 rounded-full animate-ping absolute" />
                      <div className="w-3 h-3 bg-blue-500 rounded-full relative" />
                    </div>
                    <span className="text-blue-800 font-bold text-sm">Aguardando confirmação do pagamento...</span>
                  </div>

                  {/* Progress bar */}
                  <div className="w-full bg-blue-200/50 rounded-full h-2 mb-2 overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-blue-400 via-blue-500 to-blue-400 rounded-full transition-all duration-1000"
                      style={{
                        width: `${Math.max(2, ((900 - timeLeft) / 900) * 100)}%`,
                        backgroundSize: '200% 100%',
                        animation: 'shimmer 2s ease-in-out infinite',
                      }}
                    />
                  </div>
                  <style>{`@keyframes shimmer { 0%,100% { background-position: 0% 50%; } 50% { background-position: 100% 50%; } }`}</style>

                  {/* Timer */}
                  <div className="flex items-center justify-between">
                    <span className="text-blue-600 text-xs font-medium">Verificando a cada 5 segundos</span>
                    <div className="flex items-center gap-1 text-blue-700">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                        <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 8v4l3 3m6-3a9 9 0 11-18 0 9 9 0 0118 0z" />
                      </svg>
                      <span className="text-sm font-black tabular-nums">
                        {String(minutes).padStart(2, "0")}:{String(seconds).padStart(2, "0")}
                      </span>
                    </div>
                  </div>
                </div>
              )}

              {/* Warning - do not close */}
              {timeLeft > 0 && (
                <div className="w-full bg-amber-50 border border-amber-200 rounded-lg p-3 mb-4">
                  <p className="text-amber-800 text-xs text-center font-medium">
                    ⚠️ <strong>Não feche esta página!</strong> Após o pagamento, você será redirecionado automaticamente para a confirmação da sua reserva.
                  </p>
                </div>
              )}

              {/* Debug — último resultado do polling (visível para diagnóstico) */}
              {pixDebug && (
                <div className="w-full bg-gray-100 rounded-lg p-2 mb-3 border border-gray-200">
                  <p className="text-[10px] font-mono text-gray-500 break-all leading-tight">{pixDebug}</p>
                </div>
              )}

              <button
                onClick={() => window.location.href = "/"}
                className="w-full bg-gray-100 hover:bg-gray-200 text-gray-600 font-bold py-3 rounded-lg text-sm transition-colors"
              >
                ← Voltar ao início
              </button>
            </div>

            {/* Right — Booking Summary */}
            <div className="w-full md:w-[280px] shrink-0 bg-gray-50 p-8 flex flex-col gap-4">
              <h2 className="text-xs font-black text-gray-500 uppercase tracking-widest border-b border-gray-200 pb-3">
                Resumo do Pagamento
              </h2>

              {/* Vehicle */}
              <div className="flex flex-col gap-0.5">
                <span className="text-[10px] font-bold text-[#008d36] uppercase tracking-wider">Veículo</span>
                <span className="font-black text-gray-900 text-sm uppercase leading-tight">{carName}</span>
                {carCategoryDesc && <span className="text-xs text-gray-400">{carCategoryDesc}</span>}
                {carCode && (
                  <span className="text-[10px] bg-gray-200 text-gray-600 font-bold px-2 py-0.5 rounded-full w-fit mt-0.5">{carCode}</span>
                )}
              </div>

              {/* Locations */}
              <div className="flex flex-col gap-1 border-t border-gray-200 pt-3">
                <div className="flex justify-between text-xs">
                  <span className="text-gray-500 font-bold">Retirada</span>
                  <span className="font-black text-gray-900 text-right">
                    {displayPickupStationName}
                    {displayPickupStationAddress ? (
                      <span className="text-[10px] text-gray-500 font-normal block">📍 {displayPickupStationAddress}</span>
                    ) : pickupStation && displayPickupStationName !== pickupStation ? (
                      <span className="text-[10px] text-gray-400 font-normal block">({pickupStation})</span>
                    ) : null}
                    <span className="font-normal text-gray-500 block">{formatDate(pickupDate)}</span>
                  </span>
                </div>
                <div className="flex justify-between text-xs mt-1">
                  <span className="text-gray-500 font-bold">Devolução</span>
                  <span className="font-black text-gray-900 text-right">
                    {displayReturnStationName}
                    {displayReturnStationAddress ? (
                      <span className="text-[10px] text-gray-500 font-normal block">📍 {displayReturnStationAddress}</span>
                    ) : (returnStation || pickupStation) && displayReturnStationName !== (returnStation || pickupStation) ? (
                      <span className="text-[10px] text-gray-400 font-normal block">({returnStation || pickupStation})</span>
                    ) : null}
                    <span className="font-normal text-gray-500 block">{formatDate(returnDate)}</span>
                  </span>
                </div>
                <div className="flex justify-between text-xs mt-1">
                  <span className="text-gray-500 font-bold">Duração</span>
                  <span className="font-black text-gray-900">{formatRentalDays(days)}</span>
                </div>
              </div>

              {/* Price breakdown (fluxo antigo — com split os itens aparecem nos blocos abaixo) */}
              {!paymentSplit && (
              <div className="flex flex-col gap-1 border-t border-gray-200 pt-3 text-xs">
                <div className="flex justify-between">
                  <span className="text-gray-500">Aluguel ({currency})</span>
                  <span className="font-bold text-gray-900">{currency} {(baseVehicleTotalLocal || (baseVehicleTotalBRL / (exchangeRate || 1))).toFixed(2).replace(".", ",")}</span>
                </div>
                {baseVehicleTotalBRL > 0 && (
                  <div className="flex justify-between">
                    <span className="text-gray-500">Em BRL</span>
                    <span className="font-bold text-gray-900">R$ {baseVehicleTotalBRL.toFixed(2).replace(".", ",")}</span>
                  </div>
                )}

                {/* Itens mandatórios */}
                {mandatoryEquipList.length > 0 && (
                  <>
                    <div className="text-[10px] font-bold text-blue-700 uppercase mt-2 mb-1">Itens obrigatórios da estação</div>
                    {mandatoryEquipList.map((m: any) => (
                      <div key={`acc-m-${m.code}`} className="flex justify-between text-blue-800">
                        <span className="flex items-center gap-1">{m.icon || '❄️'} {m.name || m.descr || m.code} (Obrigatório)</span>
                        <span className="font-bold">
                          {hasLocal && m.priceLocal > 0
                            ? fmtLocal(m.priceLocal)
                            : (parseFloat(m.priceBRL) || 0) > 0
                              ? `R$ ${parseFloat(m.priceBRL).toFixed(2).replace(".", ",")}`
                              : 'Incluso'}
                        </span>
                      </div>
                    ))}
                  </>
                )}

                {/* Extras */}
                {extrasDetails.length > 0 && (
                  <>
                    <div className="text-[10px] font-bold text-[#008d36] uppercase mt-2 mb-1">Proteções adicionadas</div>
                    {extrasDetails.map((extra: any) => (
                      <div key={extra.id} className="flex justify-between">
                        <span className="text-gray-500">{insNames[extra.id] || extra.id}</span>
                        <span className="font-bold text-gray-900">
                          R$ {((extra.isTotal ? extra.pricePerDay : extra.pricePerDay * days) * extra.qty).toFixed(2).replace(".", ",")}
                        </span>
                      </div>
                    ))}
                  </>
                )}

                {/* XRS Equipment / Accessories */}
                {booking?.xrsEquipment?.length > 0 && (
                  <>
                    <div className="text-[10px] font-bold text-[#e67e00] uppercase mt-2 mb-1">Acessórios</div>
                    <div className="text-[9px] text-gray-400 mb-1 leading-tight">Pagamento na loja de destino.</div>
                    {booking.xrsEquipment.map((eq: any) => {
                      const eqName = eq.name || eq.code;
                      const eqIcon = eq.icon || '📦';
                      const eqPriceBRL = parseFloat(eq.priceBRL || 0);
                      const eqTotalBRL = parseFloat(eq.totalBRL || 0);
                      const eqPriceEUR = parseFloat(eq.price || 0);
                      const eqCurrency = eq.currency || 'EUR';
                      // Prefer totalBRL (rentalPriceInBookingCurrencyAI = real period total)
                      // over priceBRL*days (daily rate * days may not match XRS total due to caps/taxes)
                      const eqTotal = eqTotalBRL > 0
                        ? eqTotalBRL * eq.qty
                        : eqPriceBRL > 0
                          ? eqPriceBRL * eq.qty * days
                          : eqPriceEUR * eq.qty * days;

                      return (
                        <div key={eq.code} className="flex justify-between items-center">
                          <span className="text-gray-500">{eqIcon} {eqName} ×{eq.qty}</span>
                          <span className="font-bold text-gray-900">
                            {eqPriceBRL > 0
                              ? `R$ ${eqTotal.toFixed(2).replace(".", ",")}`
                              : `${eqCurrency} ${eqTotal.toFixed(2)}`
                            }
                          </span>
                        </div>
                      );
                    })}
                  </>
                )}
              </div>
              )}

              {/* Grand total — PIX (online vs balcão) */}
              {(() => {
                if (paymentSplit) {
                  return (
                    <div className="mt-auto">
                      <PaymentSplitBlocks
                        split={paymentSplit}
                        nameOverrides={splitNameOverrides}
                        onlineTitle="Pagar agora via PIX"
                        compact
                        isZeroExcess={isZeroExcessBooking(booking)}
                      />
                    </div>
                  );
                }
                const totalBalcaoPIX = airportSurchargeBRL + extrasAndEquipTotal;
                const totalReservaPIX = baseAmountBRL + totalBalcaoPIX;
                return (
                  <>
                    <div className="bg-[#008d36] rounded-xl p-4 mt-auto text-white shadow-xs">
                      <div className="flex justify-between items-start">
                        <div>
                          <div className="text-[10px] font-black text-green-200 uppercase tracking-wide mb-0.5">
                            💳 Pagar Agora via PIX
                          </div>
                          <div className="text-2xl font-black text-white">
                            R$ {baseAmountBRL.toFixed(2).replace(".", ",")}
                          </div>
                          <div className="text-[10px] text-green-100 mt-1">Aluguel + proteções incluídas, taxas e impostos</div>
                        </div>
                        {totalBalcaoPIX > 0 && (
                          <div className="text-right pl-2">
                            <span className="text-[10px] font-bold text-green-200 uppercase block">Total Geral</span>
                            <span className="text-sm font-black text-white whitespace-nowrap">
                              R$ {totalReservaPIX.toFixed(2).replace(".", ",")}
                            </span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* Balcão items */}
                    {totalBalcaoPIX > 0 && (
                      <div className="bg-amber-50 border border-amber-300 rounded-xl p-3.5 mt-3">
                        <div className="flex justify-between items-center mb-1.5">
                          <span className="text-[10px] font-black text-amber-900 uppercase">🏪 Pagar no Balcão (Destino)</span>
                          <span className="text-sm font-black text-amber-950">R$ {totalBalcaoPIX.toFixed(2).replace(".", ",")}</span>
                        </div>
                    <div className="space-y-0.5">
                      {airportSurchargeBRL > 0 && (
                        <div className="flex justify-between text-[10px] text-orange-700">
                          <span>✈ Sobretaxa aeroporto</span>
                          <span className="font-bold">R$ {airportSurchargeBRL.toFixed(2).replace(".", ",")}</span>
                        </div>
                      )}
                      {extrasDetails.map((extra: any, idx: number) => {
                        const totalExtra = (extra.isTotal ? extra.pricePerDay : extra.pricePerDay * days) * extra.qty;
                        return (
                          <div key={`px-e-${idx}`} className="flex justify-between text-[10px] text-orange-700">
                            <span>🛡️ {insNames[extra.id] || extra.id}</span>
                            <span className="font-bold">R$ {totalExtra.toFixed(2).replace(".", ",")}</span>
                          </div>
                        );
                      })}
                      {booking?.xrsEquipment?.map((eq: any) => {
                        const eqTBRL = parseFloat(eq.totalBRL || 0);
                        const eqDBRL = parseFloat(eq.priceBRL || 0);
                        const eqTotal = (eqTBRL > 0 ? eqTBRL : eqDBRL * days) * (eq.qty || 1);
                        return (
                          <div key={`px-eq-${eq.code}`} className="flex justify-between text-[10px] text-orange-700">
                            <span>{eq.icon || '📦'} {eq.name || eq.code} ×{eq.qty || 1}</span>
                            <span className="font-bold">R$ {eqTotal.toFixed(2).replace(".", ",")}</span>
                          </div>
                        );
                      })}
                    </div>
                    <p className="text-[8px] text-orange-500 mt-1.5 pt-1 border-t border-orange-200 leading-tight">
                      Cobrado diretamente no balcão de retirada.
                    </p>
                  </div>
                )}
              </>
            );
          })()}
            </div>

          </div>
        </div>
      </div>
    );
  }


  // ---- Main checkout ----
  return (
    <div className="min-h-screen bg-[#f7f7f7] font-sans pb-20">
      <header className="bg-white border-b border-gray-200">
        <div className="max-w-7xl mx-auto px-4 h-14 md:h-20 flex justify-between items-center text-sm font-bold text-gray-900">
          <button onClick={() => window.history.back()} className="flex items-center gap-2 hover:text-[#008d36]">
            <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M15 19l-7-7 7-7" /></svg>
            Voltar
          </button>
          <img src="/logo.jpg" alt="Europcar" className="h-10 object-contain" />
          <div className="flex items-center gap-2">PAGAMENTO 🔒</div>
        </div>
      </header>

      <div className="max-w-7xl mx-auto px-4 py-6 md:py-10 flex flex-col-reverse md:flex-row gap-6 md:gap-8">
        {/* Form */}
        <div className="flex-1">
          <form id="checkout-form" onSubmit={handleCheckout} className="space-y-8">
            {/* Dados condutor */}
            <div className="bg-white rounded-lg border border-gray-200 p-5 md:p-8 shadow-sm">
              <h2 className="text-lg md:text-xl font-black text-gray-900 mb-4 md:mb-6">1. Dados do Condutor Principal</h2>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mb-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Nome</label>
                  <input required value={nome} onChange={e => setNome(e.target.value)} className="w-full border rounded p-3 outline-none focus:border-[#008d36]" placeholder="João" />
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Sobrenome</label>
                  <input required value={sobrenome} onChange={e => setSobrenome(e.target.value)} className="w-full border rounded p-3 outline-none focus:border-[#008d36]" placeholder="Silva" />
                </div>
              </div>
              <div className="mb-4">
                <label className="block text-xs font-bold text-gray-700 mb-1">E-mail</label>
                <input
                  required
                  type="email"
                  value={email}
                  onChange={e => {
                    setEmail(e.target.value);
                    if (emailError) setEmailError("");
                  }}
                  onBlur={() => {
                    if (email && !validateEmail(email)) setEmailError("E-mail inválido");
                  }}
                  className={`w-full border rounded p-3 outline-none focus:border-[#008d36] ${emailError ? 'border-red-500' : ''}`}
                  placeholder="exemplo@email.com"
                />
                {emailError && <span className="text-red-500 text-[10px] font-bold mt-1">{emailError}</span>}
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Telefone / Celular</label>
                  <input
                    required
                    value={telefone}
                    onChange={e => setTelefone(maskPhone(e.target.value))}
                    className="w-full border rounded p-3 outline-none focus:border-[#008d36]"
                    placeholder={documentType === "PASSPORT" ? "+1 415 555 0199" : "+55 (11) 99999-9999"}
                  />
                </div>
                <div>
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <label className="block text-xs font-bold text-gray-700">
                      {documentType === "CPF" ? "CPF" : "Passaporte"}
                      {paymentMethod === "BALCAO" && (
                        <span className="text-gray-400 font-normal ml-1">(Opcional no balcão)</span>
                      )}
                    </label>
                    <div className="inline-flex rounded border border-gray-200 bg-gray-50 p-0.5 text-[11px]">
                      <button
                        type="button"
                        onClick={() => handleDocumentTypeChange("CPF")}
                        className={`px-2 py-0.5 rounded font-bold transition-colors ${documentType === "CPF" ? "bg-[#008d36] text-white" : "text-gray-600 hover:text-gray-900"}`}
                      >
                        Brasileiro
                      </button>
                      <button
                        type="button"
                        onClick={() => handleDocumentTypeChange("PASSPORT")}
                        className={`px-2 py-0.5 rounded font-bold transition-colors ${documentType === "PASSPORT" ? "bg-[#008d36] text-white" : "text-gray-600 hover:text-gray-900"}`}
                      >
                        Estrangeiro
                      </button>
                    </div>
                  </div>
                  {documentType === "CPF" ? (
                    <input
                      required={paymentMethod === "PIX" || paymentMethod === "CREDIT"}
                      value={cpf}
                      onChange={e => setCpf(e.target.value)}
                      className="w-full border rounded p-3 outline-none focus:border-[#008d36]"
                      placeholder="000.000.000-00"
                    />
                  ) : (
                    <>
                      <input
                        required={paymentMethod === "PIX" || paymentMethod === "CREDIT"}
                        value={passport}
                        onChange={e => setPassport(e.target.value.toUpperCase().replace(/[^A-Z0-9-]/g, "").slice(0, 20))}
                        className="w-full border rounded p-3 outline-none focus:border-[#008d36] uppercase"
                        placeholder="Ex: AB123456"
                      />
                      <span className="block text-[10px] text-gray-500 mt-1">
                        {paymentMethod === "BALCAO"
                          ? "Opcional para pagamento no balcão — você pode apresentar o documento na retirada."
                          : "Sem CPF? Informe o passaporte (pagamento via Cartão de Crédito)."}
                      </span>
                    </>
                  )}
                </div>
              </div>

              {/* Programa de Fidelidade e Voo */}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-4 pt-4 border-t border-gray-100">
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Programa de Fidelidade <span className="text-gray-400 font-normal">(Opcional)</span></label>
                  <select
                    value={loyaltyProgramId}
                    autoComplete="off"
                    onChange={e => {
                      setLoyaltyProgramId(e.target.value);
                      const prog = loyaltyPrograms.find(p => p.code === e.target.value);
                      setLoyaltyProgramName(prog?.name || '');
                    }}
                    className="w-full border rounded p-3 outline-none focus:border-[#008d36] bg-white text-gray-900"
                  >
                    <option value="">Selecione um programa</option>
                    {loyaltyPrograms.map(p => (
                      <option key={p.id} value={p.code}>{p.name}</option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="block text-xs font-bold text-gray-700 mb-1">Número Fidelidade <span className="text-gray-400 font-normal">(Opcional)</span></label>
                  <input value={loyaltyId} onChange={e => setLoyaltyId(e.target.value)} name="loyalty-member-id" autoComplete="off" className="w-full border rounded p-3 outline-none focus:border-[#008d36]" placeholder="Ex: 12345678" />
                </div>
              </div>
              <div className="mt-4">
                <label className="block text-xs font-bold text-gray-700 mb-1">Número do Voo <span className="text-gray-400 font-normal">(Opcional)</span></label>
                <input value={flightNumber} onChange={e => setFlightNumber(e.target.value.toUpperCase())} name="flight-number-optional" autoComplete="off" maxLength={8} className="w-full border rounded p-3 outline-none focus:border-[#008d36]" placeholder="Ex: LA3212" />
              </div>
            </div>

            {/* Pagamento */}
            <div className="bg-white rounded-lg border border-gray-200 p-5 md:p-8 shadow-sm">
              <h2 className="text-xl font-black text-gray-900 mb-6">2. Forma de Pagamento</h2>
              <div className="space-y-4">
                {/* Balcão — only for POA tariff and not blocked by international coupon */}
                {tariffType !== 'ETO' && !isIntlCouponActive && (
                  <label
                    onClick={() => {
                      const isBrazilStation = !booking?.stationCountry || booking.stationCountry === 'BR' || (booking?.pickupStation && booking.pickupStation.toUpperCase().startsWith('BR'));
                      if (!isBrazilStation && (promoPopupConfig?.active !== false)) {
                        setShowBalcaoPromoModal(true);
                      }
                    }}
                    className={`block border-2 rounded-lg p-5 cursor-pointer flex items-center gap-4 transition-colors ${paymentMethod === "BALCAO" ? "border-[#008d36] bg-green-50" : "border-gray-200 hover:border-gray-300"}`}
                  >
                    <input type="radio" checked={paymentMethod === "BALCAO"} onChange={() => setPaymentMethod("BALCAO")} className="w-5 h-5 accent-[#008d36]" />
                    <div>
                      <span className="font-bold text-gray-900 block">Pagar no balcão da loja</span>
                      <span className="text-xs text-gray-500">Pague apenas no momento de retirada do veículo.</span>
                    </div>
                  </label>
                )}

                {/* Tariff type indicator */}

                {/* PIX e Cartão de Crédito — somente quando for ETO (Pagar Agora) */}
                {tariffType === 'ETO' && (
                  <>
                <label className={`block border-2 rounded-lg p-5 flex items-center gap-4 transition-colors ${documentType === "PASSPORT" ? "opacity-55 cursor-not-allowed bg-gray-50 border-gray-200" : paymentMethod === "PIX" ? "cursor-pointer border-[#008d36] bg-green-50" : "cursor-pointer border-gray-200 hover:border-gray-300"}`}>
                  <input
                    type="radio"
                    disabled={documentType === "PASSPORT"}
                    checked={documentType !== "PASSPORT" && paymentMethod === "PIX"}
                    onChange={() => {
                      if (documentType !== "PASSPORT") setPaymentMethod("PIX");
                    }}
                    className="w-5 h-5 accent-[#008d36]"
                  />
                  <div>
                    <span className="font-bold text-gray-900 flex items-center gap-2">
                      Pagar Online via PIX
                      <span className="bg-[#1b75bb] text-white text-[10px] px-2 py-0.5 rounded font-bold">RÁPIDO</span>
                    </span>
                    <span className="text-xs text-gray-500">
                      {documentType === "PASSPORT"
                        ? "PIX disponível apenas para portadores de CPF. Para passaporte, utilize Cartão de Crédito."
                        : "Aprovação imediata."}
                    </span>
                  </div>
                </label>


                <div className={`border-2 rounded-lg overflow-hidden transition-colors ${paymentMethod === "CREDIT" ? "border-[#008d36]" : "border-gray-200"}`}>
                  <label className={`block p-5 cursor-pointer flex items-center gap-4 ${paymentMethod === "CREDIT" ? "bg-green-50 border-b border-[#008d36]" : "hover:bg-gray-50"}`}>
                    <input type="radio" checked={paymentMethod === "CREDIT"} onChange={() => setPaymentMethod("CREDIT")} className="w-5 h-5 accent-[#008d36]" />
                    <div>
                      <span className="font-bold text-gray-900 block">Pagar Online com Cartão de Crédito</span>
                      <span className="text-xs text-gray-500">100% seguro via Cielo.</span>
                    </div>
                  </label>
                  {paymentMethod === "CREDIT" && (
                    <div className="p-6 space-y-4">
                      {/* Campos ocultos obrigatórios para o script Braspag MPI 3DS 2.2 —
                          nomes de classe conferidos com o exemplo oficial da Braspag
                          (github.com/Braspag/braspag.github.io, _posts/emv3ds/exemplo.html) */}
                      <input type="hidden" className="bpmpi_auth" value="true" readOnly />
                      <input type="hidden" className="bpmpi_auth_notifyonly" value="false" readOnly />
                      <input ref={accessTokenInputRef} type="hidden" className="bpmpi_accesstoken" value={threeDsAccessToken} readOnly />
                      <input type="hidden" className="bpmpi_ordernumber" value={ccOrderNumber} readOnly />
                      <input type="hidden" className="bpmpi_currency" value="BRL" readOnly />
                      <input type="hidden" className="bpmpi_totalamount" value={amountInCents} readOnly />
                      <input type="hidden" className="bpmpi_paymentmethod" value="Credit" readOnly />
                      <input type="hidden" className="bpmpi_installments" value={ccInstallments} readOnly />

                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Nome no Cartão</label>
                        <input
                          required
                          id="cc-holder-name"
                          value={ccName}
                          onChange={e => setCcName(e.target.value)}
                          className="w-full border rounded p-3 outline-none focus:border-[#008d36]"
                          placeholder="NOME DO TITULAR"
                          autoComplete="cc-name"
                        />
                      </div>
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Número do Cartão</label>
                        <input
                          required
                          id="cc-number"
                          value={ccNumber}
                          onChange={e => setCcNumber(e.target.value)}
                          className="bpmpi_cardnumber w-full border rounded p-3 outline-none focus:border-[#008d36] tracking-widest"
                          placeholder="0000 0000 0000 0000"
                          maxLength={19}
                          autoComplete="cc-number"
                        />
                      </div>
                      <div className="grid grid-cols-2 gap-4">
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1">Validade (MM/AAAA)</label>
                          <input
                            required
                            id="cc-expiry"
                            value={ccValidity}
                            onChange={e => { let v = e.target.value.replace(/\D/g, ""); if (v.length >= 2) v = v.slice(0, 2) + "/" + v.slice(2, 6); setCcValidity(v); }}
                            className="w-full border rounded p-3 outline-none focus:border-[#008d36]"
                            placeholder="12/2030"
                            maxLength={7}
                            autoComplete="cc-exp"
                          />
                          {/* O script MPI espera mês/ano separados em 2 dígitos (MM e YY), não um campo combinado */}
                          <input type="hidden" className="bpmpi_cardexpirationmonth" value={ccValidity.split('/')[0] || ''} readOnly />
                          <input type="hidden" className="bpmpi_cardexpirationyear" value={(ccValidity.split('/')[1] || '').slice(-2)} readOnly />
                        </div>
                        <div>
                          <label className="block text-xs font-bold text-gray-700 mb-1">CVV</label>
                          <input
                            required
                            id="cc-cvv"
                            value={ccCvv}
                            onChange={e => setCcCvv(e.target.value)}
                            className="w-full border rounded p-3 outline-none focus:border-[#008d36]"
                            placeholder="123"
                            maxLength={4}
                            autoComplete="cc-csc"
                          />
                        </div>
                      </div>

                      {/* Parcelas */}
                      <div>
                        <label className="block text-xs font-bold text-gray-700 mb-1">Parcelas</label>
                        <select
                          id="cc-installments"
                          value={ccInstallments}
                          onChange={e => setCcInstallments(Number(e.target.value))}
                          className="w-full border rounded p-3 outline-none focus:border-[#008d36] bg-white text-gray-900"
                        >
                          {[1, 2, 3, 4, 5, 6].map(n => {
                            const parcela = baseAmountBRL / n;
                            return (
                              <option key={n} value={n}>
                                {n}x de R$ {parcela.toFixed(2).replace('.', ',')} sem juros
                              </option>
                            );
                          })}
                        </select>
                      </div>
                      {threeDsProcessing ? (
                        <p className="text-xs text-blue-600 flex items-center gap-2 font-bold">
                          <span className="w-3 h-3 border-2 border-blue-500 border-t-transparent rounded-full animate-spin inline-block" />
                          Aguardando confirmação do seu banco — se aparecer uma tela ou notificação de aprovação, confirme para continuar.
                        </p>
                      ) : threeDsReady ? (
                        <p className="text-[10px] text-gray-400 flex items-center gap-1">
                          <svg className="w-3 h-3 text-green-500" fill="currentColor" viewBox="0 0 20 20"><path fillRule="evenodd" d="M2.166 4.999A11.954 11.954 0 0010 1.944 11.954 11.954 0 0017.834 5c.11.65.166 1.32.166 2.001 0 5.225-3.34 9.67-8 11.317C5.34 16.67 2 12.225 2 7c0-.682.057-1.35.166-2.001zm11.541 3.708a1 1 0 00-1.414-1.414L9 10.586 7.707 9.293a1 1 0 00-1.414 1.414l2 2a1 1 0 001.414 0l4-4z" clipRule="evenodd" /></svg>
                          Proteção 3DS 2.2 ativa — autenticação segura pelo seu banco
                        </p>
                      ) : null}
                    </div>
                  )}
                </div>
                  </>
                )}
              </div>
            </div>

            {/* Terms & Conditions Checkboxes */}
            <div className="bg-gray-50 border border-gray-200 rounded-xl p-6 mb-6 space-y-4">
              <h4 className="text-sm font-black text-gray-900 uppercase tracking-wide flex items-center gap-2">
                <svg className="w-5 h-5 text-[#008d36]" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M9 12l2 2 4-4m6 2a9 9 0 11-18 0 9 9 0 0118 0z" /></svg>
                Termos e Condições
              </h4>

              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={acceptTermsReserva}
                  onChange={e => setAcceptTermsReserva(e.target.checked)}
                  className="mt-1 w-5 h-5 accent-[#008d36] rounded cursor-pointer shrink-0"
                />
                <span className="text-sm text-gray-700 group-hover:text-gray-900 transition-colors">
                  Li e aceito os{' '}
                  <a href="/api/terms/reserva" target="_blank" rel="noopener noreferrer" className="text-[#008d36] font-bold underline hover:text-[#006d28]">
                    Termos e Condições da Reserva
                  </a>
                </span>
              </label>

              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  type="checkbox"
                  checked={acceptTermsPais}
                  onChange={e => setAcceptTermsPais(e.target.checked)}
                  className="mt-1 w-5 h-5 accent-[#008d36] rounded cursor-pointer shrink-0"
                />
                <span className="text-sm text-gray-700 group-hover:text-gray-900 transition-colors">
                  Li e aceito os{' '}
                  <a href={safeTermsHref(termsAvailable.paisUrl, "/api/terms/pais")} target="_blank" rel="noopener noreferrer" className="text-[#008d36] font-bold underline hover:text-[#006d28]">
                    Termos e Condições do País
                  </a>
                  {' '}onde a reserva está sendo realizada
                </span>
              </label>

              {!acceptTermsReserva || !acceptTermsPais ? (
                <p className="text-xs text-red-500 font-medium flex items-center gap-1">
                  <svg className="w-4 h-4" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
                  Você precisa aceitar ambos os termos para finalizar a reserva.
                </p>
              ) : null}
            </div>

            {/* Cupom de Desconto */}
            <div className="bg-green-50 border border-green-100 rounded-xl p-5 space-y-3">
              <h3 className="text-sm font-bold text-gray-700 flex items-center gap-2">🎟️ Cupom de Desconto</h3>
              {couponResult ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between bg-green-100 rounded-lg p-3 gap-2">
                    <div className="min-w-0">
                      <p className="text-sm font-bold text-green-800">🎉 Benefício ativo — Cupom {couponCode.toUpperCase()} ({couponResult.discountLabel})</p>
                      <p className="text-xs text-green-700">{couponResult.benefitHeadline || couponResult.message}</p>
                      {activeCouponDiscountBRL > 0 && (
                        <p className="text-xs font-black text-[#008d36] mt-0.5">
                          Economia aplicada {isBrazilReservation ? 'nas diárias' : 'no pacote'}: -{fmtBRL(activeCouponDiscountBRL)}
                        </p>
                      )}
                    </div>
                    <button type="button" onClick={removeCoupon} className="text-xs text-red-500 font-bold hover:underline shrink-0">Remover</button>
                  </div>

                  {/* Checkbox de aceite obrigatório */}
                  <label className="flex items-start gap-2 cursor-pointer bg-amber-50 border border-amber-200 rounded-lg p-3 group">
                    <input
                      type="checkbox"
                      checked={acceptCouponTerms}
                      onChange={e => setAcceptCouponTerms(e.target.checked)}
                      className="mt-0.5 w-4 h-4 rounded border-gray-300 text-green-600 focus:ring-green-500 accent-green-600"
                    />
                    <span className="text-xs text-gray-700 leading-relaxed">
                      {isBrazilReservation ? (
                        <>Declaro que estou ciente que o <strong>desconto concedido pelo cupom</strong> incide exclusivamente sobre o <strong>valor das diárias</strong> para pagamento direto no balcão da loja no Brasil, sem incluir extras ou opcionais.</>
                      ) : (
                        <>Declaro que estou ciente que o <strong>desconto concedido pelo cupom</strong> é válido exclusivamente para pagamentos pré-pagos (<strong>cartão de crédito</strong> ou <strong>PIX</strong>), aplicado sobre o <strong>valor do pacote selecionado</strong>.</>
                      )}
                    </span>
                  </label>
                  {!acceptCouponTerms && (
                    <p className="text-xs text-amber-600 font-medium flex items-center gap-1">
                      <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M12 9v2m0 4h.01m-6.938 4h13.856c1.54 0 2.502-1.667 1.732-2.5L13.732 4c-.77-.833-1.964-.833-2.732 0L4.082 16.5c-.77.833.192 2.5 1.732 2.5z" /></svg>
                      Aceite os termos do cupom para prosseguir.
                    </p>
                  )}
                </div>
              ) : (
                <div>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={couponCode}
                      onChange={e => setCouponCode(e.target.value.toUpperCase())}
                      placeholder="Digite o código do cupom"
                      className="flex-1 border border-gray-300 rounded-lg px-4 py-2.5 text-sm outline-none focus:border-green-600 uppercase font-mono"
                    />
                    <button
                      type="button"
                      onClick={() => handleValidateCoupon()}
                      disabled={couponLoading || !couponCode.trim()}
                      className="bg-[#008d36] hover:bg-[#007a2d] text-white font-bold px-4 py-2.5 rounded-lg text-sm transition-colors disabled:opacity-50"
                    >
                      {couponLoading ? "..." : "Aplicar"}
                    </button>
                  </div>
                  {couponError && <p className="text-xs text-red-500 font-medium mt-1">{couponError}</p>}
                </div>
              )}
            </div>

            {canShareLink && (
              <div className="rounded-lg border-2 border-dashed border-[#008d36] bg-green-50 p-4 space-y-3">
                {isSellerSession ? (
                  <>
                    <p className="text-sm font-bold text-[#006b29]">🧑‍💼 Modo vendedor</p>
                    <p className="text-xs text-gray-600">Preencha os dados do cliente e gere um link para ele concluir o pagamento (PIX ou cartão). A venda será registrada no seu nome.</p>
                  </>
                ) : (
                  <>
                    <p className="text-sm font-bold text-[#006b29]">🔗 Compartilhar link de pagamento</p>
                    <p className="text-xs text-gray-600">Gere um link desta reserva para enviar a outra pessoa concluir o pagamento (PIX ou cartão).</p>
                  </>
                )}
                {sellerLinkError && <p className="text-xs text-red-600 font-medium">{sellerLinkError}</p>}
                <button type="button" onClick={handleGenerateSellerLink} disabled={sellerLinkLoading || splitLoading || etoNothingOnline}
                  className="w-full md:w-auto bg-[#1f2421] hover:bg-black text-white font-bold py-3 px-6 rounded-lg text-sm disabled:opacity-50">
                  {sellerLinkLoading ? "Gerando link..." : isSellerSession ? "🔗 Gerar link para enviar ao cliente" : "🔗 Gerar link de compartilhamento"}
                </button>
              </div>
            )}

            <div className="text-right">
              {etoNothingOnline && (
                <p id="checkout-eto-nothing-online" className="mb-3 text-sm text-amber-900 bg-amber-50 border border-amber-300 rounded-lg px-3 py-2">
                  Nesta tarifa todos os valores são cobrados no balcão, na retirada (veja o resumo ao lado). Não há valor a pagar on-line — volte e escolha a tarifa de pagamento na retirada.
                </p>
              )}
              <button id="checkout-submit" disabled={loading || splitLoading || etoNothingOnline || !acceptTermsReserva || !acceptTermsPais || (couponResult && !acceptCouponTerms)} type="submit" className="w-full md:w-auto bg-[#008d36] hover:bg-[#007a2d] text-white font-black py-4 md:py-5 px-8 md:px-10 rounded-lg shadow-lg uppercase tracking-wide text-base md:text-lg disabled:opacity-50 disabled:cursor-not-allowed transition-colors touch-target">
                {loading ? "Processando..." : splitLoading ? "Calculando valores..." : "Finalizar e Reservar Agora"}
              </button>
            </div>
          </form>
        </div>

        {sellerLinkUrl && (
          <div className="fixed inset-0 z-[70] flex items-center justify-center bg-black/60 p-4" onClick={() => setSellerLinkUrl("")}>
            <div className="bg-white rounded-xl max-w-md w-full p-6 space-y-4 shadow-2xl" onClick={(e) => e.stopPropagation()}>
              <h3 className="text-lg font-black text-gray-900">✅ Link gerado!</h3>
              <p className="text-sm text-gray-600">Envie ao cliente. Ele confere a reserva e paga por PIX ou cartão. O link vale por 24 horas e só pode ser usado uma vez.</p>
              <input readOnly value={sellerLinkUrl} onFocus={(e) => e.currentTarget.select()} className="w-full border border-gray-300 rounded-lg px-3 py-2 text-xs text-gray-800 bg-gray-50" />
              <div className="flex flex-col sm:flex-row gap-2">
                <button type="button" onClick={async () => { try { await navigator.clipboard.writeText(sellerLinkUrl); setSellerLinkCopied(true); setTimeout(() => setSellerLinkCopied(false), 2000); } catch { /* ignore */ } }}
                  className="flex-1 bg-[#008d36] hover:bg-[#007a2d] text-white font-bold py-2.5 rounded-lg text-sm">{sellerLinkCopied ? "✓ Copiado!" : "Copiar link"}</button>
                <a target="_blank" rel="noreferrer"
                  href={`https://wa.me/${(telefone || "").replace(/\D/g, "")}?text=${encodeURIComponent(`Olá, ${nome}! Aqui está o link oficial da Europcar Brasil para concluir o pagamento da sua reserva: ${sellerLinkUrl}`)}`}
                  className="flex-1 text-center bg-[#25D366] hover:bg-[#1ebe5b] text-white font-bold py-2.5 rounded-lg text-sm">Enviar por WhatsApp</a>
              </div>
              <button type="button" onClick={() => setSellerLinkUrl("")} className="w-full text-sm text-gray-500 hover:text-gray-800 py-1">Fechar</button>
            </div>
          </div>
        )}

        {/* Resumo */}
        <div className="w-full md:w-[380px] shrink-0">
          <div className="bg-white rounded-lg border border-gray-200 overflow-hidden shadow-sm sticky top-8">

            {/* ═══════════════ SEÇÃO 1: VEÍCULO ═══════════════ */}
            <div className="p-5 pb-4">


              {/* Nome do carro + imagem */}
              <div className="flex items-start gap-3 mb-3">
                <div className="flex-1 min-w-0">
                  <h4 className="font-bold text-gray-900 text-sm uppercase leading-tight truncate">{carName}</h4>
                  {carCategoryDesc && (
                    <span className="inline-block mt-1 text-[10px] bg-gray-100 text-gray-600 font-medium px-2 py-0.5 rounded-full border border-gray-200">
                      OU SIMILAR {carCategoryDesc.toUpperCase()}
                    </span>
                  )}
                  {/* Car specs */}
                  <div className="flex items-center gap-2.5 mt-2.5 text-gray-500 text-[11px]">
                    {car.carCategorySeats && (
                      <span className="flex items-center gap-0.5" title="Assentos">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M16 7a4 4 0 11-8 0 4 4 0 018 0zM12 14a7 7 0 00-7 7h14a7 7 0 00-7-7z"/></svg>
                        {car.carCategorySeats}
                      </span>
                    )}
                    {car.carCategoryDoors && (
                      <span className="flex items-center gap-0.5" title="Portas">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M3 12l2-2m0 0l7-7 7 7M5 10v10a1 1 0 001 1h3m10-11l2 2m-2-2v10a1 1 0 01-1 1h-3m-4 0h4"/></svg>
                        {car.carCategoryDoors}
                      </span>
                    )}
                    {car.carCategoryBaggageQuantity && (
                      <span className="flex items-center gap-0.5" title="Bagagem">
                        <svg className="w-3.5 h-3.5" fill="none" stroke="currentColor" viewBox="0 0 24 24"><path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M20 7l-8-4-8 4m16 0l-8 4m8-4v10l-8 4m0-10L4 7m8 4v10M4 7v10l8 4"/></svg>
                        {car.carCategoryBaggageQuantity}
                      </span>
                    )}
                    <span className="flex items-center gap-0.5" title="Transmissão">
                      {carCode?.[2] === 'A' ? 'A' : 'M'}
                    </span>
                    {(car.carCategoryAirCond === 'Y') && (
                      <span className="flex items-center gap-0.5" title="Ar condicionado">
                        ❄ A/C
                      </span>
                    )}
                  </div>
                </div>
                {/* Car image */}
                <div className="w-28 h-20 shrink-0">
                  {(() => {
                    const sources = [
                      car.imageUrl || null,
                      carCode ? `https://static.europcar.com/carvisuals/partners/835x557/${carCode}_IT.png` : null,
                      carSample ? `https://www.europcar.com/vehicles/images/223/cars/${carSample.split(" ")[0].toLowerCase()}/${carSample.split(" ").slice(1, 3).join("-").toLowerCase().replace(/[^a-z0-9-]/g, "")}.png` : null,
                      `https://placehold.co/400x200/f5f5f5/008d36?text=${carCode || "CAR"}`,
                    ].filter(Boolean) as string[];
                    return (
                      <img
                        src={sources[imgSrcIdx] || sources[0]}
                        alt={carSample || carName}
                        onError={() => { if (imgSrcIdx < sources.length - 1) setImgSrcIdx(i => i + 1); }}
                        className="w-full h-full object-contain mix-blend-multiply"
                      />
                    );
                  })()}
                </div>
              </div>

              {/* Total de diárias contratadas */}
              <div className="text-sm font-semibold text-gray-700 mb-2">
                ({days} {days === 1 ? 'diária contratada' : 'diárias contratadas'})
              </div>

              {/* O QUE ESTÁ INCLUÍDO? — colapsável */}
              <button
                onClick={() => setShowIncludes(!showIncludes)}
                className="flex items-center gap-1 text-xs font-bold text-[#008d36] hover:text-[#006d28] uppercase mt-2 transition-colors"
              >
                O que está incluído?
                <svg className={`w-3.5 h-3.5 transition-transform ${showIncludes ? 'rotate-180' : ''}`} fill="none" stroke="currentColor" viewBox="0 0 24 24">
                  <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M19 9l-7 7-7-7"/>
                </svg>
              </button>
              {showIncludes && (
                <div className="mt-2 space-y-1 text-[11px] text-gray-500 border-t border-gray-100 pt-2">
                  <div className="flex justify-between">
                    <span>Quilometragem {car?.mileageType === 'Livre' ? 'Ilimitada' : 'Limitada'}</span>
                    <span className="text-gray-400">Incluída</span>
                  </div>
                  {isZeroExcessBooking(booking) && (
                    <div className="flex justify-between font-bold text-[#008d36]">
                      <span>🛡️ Proteção Premium (Franquia Zero)</span>
                      <span>Incluída</span>
                    </div>
                  )}
                  {/* Itens inclusos da API — excluindo sobretaxa de aeroporto (exibida separadamente) quando NÃO é BALCAO */}
                  {booking?.quoteInsurances?.filter((i: any) => {
                    const d = (i.descr || '').toLowerCase();
                    const isAirport = d.includes('aeroporto') || d.includes('airport') ||
                      d.includes('ferroviária') || d.includes('railway') ||
                      d === 'sobretaxa de aeroporto/estação ferroviária';
                    const isZero = isZeroExcessBooking(booking);
                    const isBasic = i.code === 'CDW' || i.code === 'THW' || i.code === 'LDW' || d.includes('colis') || d.includes('roubo') || d.includes('dano');
                    if (isZero && isBasic) return false;
                    return (paymentMethod === 'BALCAO' || !isAirport) && (i.type === 'M' || i.type === 'I' || i.includedInTotal === 'Y');
                  }).map((ins: any, idx: number) => (
                    <div key={idx} className="flex justify-between">
                      <span>{ins.descr || ins.code}</span>
                      <span className="text-gray-400">Incluída</span>
                    </div>
                  ))}
                </div>
              )}

              {/* Retirada / Devolução — box com borda */}
              <div className="mt-4 border border-gray-200 rounded-lg overflow-hidden">
                <div className="p-3 border-b border-gray-100">
                  <div className="text-[10px] text-gray-400 font-bold uppercase mb-0.5">Retirada</div>
                  <div className="text-sm font-bold text-gray-900 leading-snug">{displayPickupStationName}</div>
                  {displayPickupStationAddress ? (
                    <div className="text-[11px] text-gray-500 font-normal mt-0.5 leading-tight">
                      📍 {displayPickupStationAddress}
                    </div>
                  ) : pickupStation && displayPickupStationName !== pickupStation ? (
                    <div className="text-[11px] text-gray-400 font-medium">({pickupStation})</div>
                  ) : null}
                  <div className="text-xs text-gray-500 mt-1">{formatDate(pickupDate)} · {(booking.pickupTime || '1000').slice(0,2)}:{(booking.pickupTime || '1000').slice(2)}</div>
                </div>
                <div className="p-3">
                  <div className="text-[10px] text-gray-400 font-bold uppercase mb-0.5">Devolução</div>
                  <div className="text-sm font-bold text-gray-900 leading-snug">{displayReturnStationName}</div>
                  {displayReturnStationAddress ? (
                    <div className="text-[11px] text-gray-500 font-normal mt-0.5 leading-tight">
                      📍 {displayReturnStationAddress}
                    </div>
                  ) : (returnStation || pickupStation) && displayReturnStationName !== (returnStation || pickupStation) ? (
                    <div className="text-[11px] text-gray-400 font-medium">({returnStation || pickupStation})</div>
                  ) : null}
                  <div className="text-xs text-gray-500 mt-1">{formatDate(returnDate)} · {(booking.returnTime || '1000').slice(0,2)}:{(booking.returnTime || '1000').slice(2)}</div>
                </div>
              </div>

              {/* País de residência */}
              <div className="flex justify-between items-center text-xs text-gray-500 mt-3">
                <span>País de residência</span>
                <span className="font-bold text-gray-700 flex items-center gap-1">
                  <span className="bg-gray-100 text-gray-600 font-bold px-1.5 py-0.5 rounded text-[10px]">{driverCountry}</span>
                  {driverCountryName}
                </span>
              </div>

              {/* Fidelidade */}
              {loyaltyProgramName && (
                <div className="flex justify-between items-center text-xs text-gray-500 mt-1">
                  <span>Fidelidade</span>
                  <span className="font-bold text-[#e67e00]">✈️ {loyaltyProgramName}</span>
                </div>
              )}
            </div>


            {/* ═══════════════ RESUMO FINANCEIRO (DIRETRIZES DE PAGAMENTO) ═══════════════ */}
            <div className="border-t border-gray-200 p-5 bg-gradient-to-b from-gray-50/60 to-white">
              {(() => {
                const currencyNames: Record<string, string> = {
                  CHF: 'francos suíços (CHF)',
                  EUR: 'euros (EUR)',
                  USD: 'dólares americanos (USD)',
                  GBP: 'libras esterlinas (GBP)',
                  CAD: 'dólares canadenses (CAD)',
                  AUD: 'dólares australianos (AUD)',
                  BRL: 'reais (BRL)',
                  AED: 'dirhams (AED)',
                  CLP: 'pesos chilenos (CLP)',
                  UYU: 'pesos uruguaios (UYU)',
                  ARS: 'pesos argentinos (ARS)',
                  ZAR: 'rands sul-africanos (ZAR)',
                  NZD: 'dólares neozelandeses (NZD)',
                  NOK: 'coroas norueguesas (NOK)',
                  SEK: 'coroas suecas (SEK)',
                  DKK: 'coroas dinamarquesas (DKK)',
                };
                const currencyNameStr = currencyNames[currency] || (currency ? `${currency}` : 'moeda local');

                // Extras e equipamentos
                const extrasVal = extrasDetails.reduce((s: number, e: any) => {
                  const val = e.isTotal ? e.pricePerDay : e.pricePerDay * days;
                  return s + val * e.qty;
                }, 0);
                const equipVal = (booking?.xrsEquipment || []).reduce((s: number, eq: any) => {
                  const eqT = parseFloat(eq.totalBRL || 0);
                  const eqD = parseFloat(eq.priceBRL || 0);
                  return s + (eqT > 0 ? eqT : eqD * days) * (eq.qty || 1);
                }, 0);

                const isBalcaoOnly = paymentMethod === 'BALCAO';
                const vehicleTotalBRL = totalBRL > 0 ? totalBRL : totalRateXRS;
                const nonSplitCouponBRL = activeCouponDiscountBRL > 0 ? activeCouponDiscountBRL : 0;

                // Valores em BRL
                const balcaoAmountBRL = isBalcaoOnly
                  ? Math.max(0, vehicleTotalBRL + extrasVal + equipVal - (isBrazilReservation ? nonSplitCouponBRL : 0))
                  : (airportSurchargeBRL + extrasVal + equipVal);
                const onlineAmountBRL = isBalcaoOnly ? 0 : baseAmountBRL;
                const totalGeralBRL = onlineAmountBRL + balcaoAmountBRL;
                const totalDirectSavingsBRL = (nonSplitCouponBRL || 0) + (isBalcaoOnly ? poaPromoSavingsBRL : 0);
                const originalTotalGeralBRL = totalDirectSavingsBRL > 0 ? totalGeralBRL + totalDirectSavingsBRL : totalGeralBRL;

                // Valores em moeda local
                const onlineLocal = hasLocal ? onlineAmountBRL / exchangeRate : 0;
                const balcaoLocal = hasLocal ? balcaoAmountBRL / exchangeRate : 0;
                const totalGeralLocal = hasLocal ? totalGeralBRL / exchangeRate : 0;

                // Regra on-line (payer ba) × balcão — ETO com cotação recalculada
                if (paymentSplit) {
                  return (
                    <PaymentSplitBlocks
                      split={paymentSplit}
                      nameOverrides={splitNameOverrides}
                      onlineTitle={paymentMethod === 'PIX' ? 'Pagar on-line (PIX)' : 'Pagar on-line'}
                      installments={paymentMethod === 'CREDIT' ? ccInstallments : 1}
                      isZeroExcess={isZeroExcessBooking(booking)}
                    />
                  );
                }
                if (splitLoading) {
                  return (
                    <div className="flex items-center gap-2 text-gray-500 text-sm py-4" id="split-loading">
                      <div className="w-4 h-4 border-2 border-[#008d36] border-t-transparent rounded-full animate-spin" />
                      <p>Calculando o que é pago on-line e o que é pago no balcão...</p>
                    </div>
                  );
                }

                const isZeroExcess = isZeroExcessBooking(booking);

                // Determinar o nome da proteção e valor da franquia para o resumo Pagar Online
                let protectionTitle = "Proteção Básica";
                let franchiseText = "";

                if (isZeroExcess) {
                  protectionTitle = "Proteção Premium";
                  franchiseText = "Franquia: R$ 0";
                } else {
                  if (booking?.selectedProtectionPackage === 'medium') {
                    protectionTitle = "Proteção Média";
                  } else if (booking?.selectedProtectionPackage === 'premium') {
                    protectionTitle = "Proteção Premium";
                  }

                  const dedRaw = parseFloat(car?.deductibleAmount || car?.deductible || '0');
                  const basicInsWithExcess = (booking?.quoteInsurances || []).find(
                    (ins: any) => (ins.type === 'I' || ins.type === 'M') && parseFloat(ins.excessWithPOM || ins.deductible || '0') > 0
                  );
                  const dedVal = dedRaw > 0 ? dedRaw : parseFloat(basicInsWithExcess?.excessWithPOM || '0');
                  const dedCur = car?.deductibleCurrency || currency || 'EUR';
                  const dedBRL = parseFloat(basicInsWithExcess?.bkExcessWithPOM || '0') || (exchangeRate > 0 ? dedVal * exchangeRate : 0);

                  if (dedVal > 0) {
                    const localFmt = `${dedCur} ${dedVal.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
                    const brlFmt = dedBRL > 0 && dedCur !== 'BRL'
                      ? ` Aprox. R$ ${dedBRL.toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`
                      : '';
                    franchiseText = `Franquia: ${localFmt}${brlFmt}`;
                  } else {
                    franchiseText = "com franquia";
                  }
                }

                return (
                  <div className="space-y-3.5">
                    {isBalcaoOnly && (poaPromotion || poaPromoSavingsBRL > 0.01) && (
                      <div className="bg-rose-50 border border-rose-300 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-2xs" data-testid="summary-poa-promo-banner">
                        <div className="min-w-0">
                          <p className="text-xs font-black text-rose-950">
                            🏷️ Promoção POA — {poaPromotion?.title || 'Tarifa Contratada'}{' '}
                            <span className="font-mono text-[10px] bg-[#d6004b] text-white px-1.5 py-0.5 rounded ml-1">
                              CID {poaPromotion?.contractID || contractID}
                            </span>
                          </p>
                          <p className="text-[11px] text-rose-800 font-medium leading-snug mt-0.5">
                            {poaPromoSavingsBRL > 0.01
                              ? `Desconto de ${poaPromoPct > 0 ? `${poaPromoPct}%` : 'tarifa especial'} aplicado no Pagar no Balcão.`
                              : 'Tarifa promocional aplicada ao contrato no balcão.'}
                          </p>
                        </div>
                        {poaPromoSavingsBRL > 0.01 && (
                          <span className="text-xs font-black text-[#d6004b] bg-white border border-rose-200 rounded-lg px-2 py-1 shrink-0 whitespace-nowrap">
                            -{fmtBRL(poaPromoSavingsBRL)}
                          </span>
                        )}
                      </div>
                    )}
                    {nonSplitCouponBRL > 0 && couponResult && (
                      <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-3.5 py-2.5 flex items-center justify-between gap-2 shadow-2xs" data-testid="summary-coupon-banner">
                        <div className="min-w-0">
                          <p className="text-xs font-black text-emerald-900">
                            🎉 Benefício ativo — Cupom {couponCode.toUpperCase()}
                          </p>
                          <p className="text-[11px] text-emerald-800 font-medium leading-snug">
                            Desconto de {couponResult.appliedPercent}% aplicado {isBrazilReservation ? 'sobre as diárias (Brasil)' : 'sobre o pacote selecionado'}.
                          </p>
                        </div>
                        <span className="text-xs font-black text-[#008d36] bg-white border border-emerald-200 rounded-lg px-2 py-1 shrink-0 whitespace-nowrap">
                          -{fmtBRL(nonSplitCouponBRL)}
                        </span>
                      </div>
                    )}
                    {/* ── 1. PAGAR ONLINE ── */}
                    <div className="bg-white border-2 border-emerald-500/30 rounded-xl p-4 shadow-2xs">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                          <span className="text-base">💳</span>
                          <span className="text-xs font-black uppercase tracking-wider text-emerald-950 whitespace-nowrap">
                            PAGAR ONLINE:
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-base sm:text-lg font-black text-gray-900 whitespace-nowrap block">
                            {fmtBRL(onlineAmountBRL)}
                          </span>
                          {hasLocal && (
                            <span className="text-xs font-semibold text-gray-500 whitespace-nowrap block mt-0.5">
                              (Aprox. {fmtLocal(onlineLocal)})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Itens inclusos no online */}
                      {!isBalcaoOnly ? (
                        <div className="mt-3 pt-2.5 border-t border-emerald-100 space-y-1.5 text-xs text-gray-700">
                          <div className="flex items-start gap-1.5 min-w-0">
                            <span className="text-gray-400 font-bold">-</span>
                            <span>Diárias ({days} {days === 1 ? 'diária' : 'diárias'})</span>
                          </div>
                          <div className="flex items-start gap-1.5 min-w-0">
                            <span className="text-gray-400 font-bold mt-0.5">-</span>
                            <div>
                              <span className="text-gray-900 font-medium">{protectionTitle}</span>{' '}
                              <span className={isZeroExcess ? "text-emerald-700 font-bold" : "text-gray-500"}>({franchiseText})</span>
                            </div>
                          </div>
                          {paymentMethod === 'CREDIT' && ccInstallments > 1 && (
                            <div className="mt-2 bg-emerald-50 border border-emerald-200/70 rounded-lg px-2.5 py-1 flex items-center justify-between text-[11px]">
                              <span className="text-emerald-800 font-medium">Parcelamento:</span>
                              <span className="font-black text-[#008d36]">
                                {ccInstallments}x de R$ {(onlineAmountBRL / ccInstallments).toFixed(2).replace('.', ',')} <span className="font-normal text-[10px] text-emerald-700">sem juros</span>
                              </span>
                            </div>
                          )}
                        </div>
                      ) : (
                        <div className="mt-2 text-xs text-gray-500 flex items-center gap-1.5">
                          <span className="text-gray-400 font-bold">-</span>
                          <span>Reserva confirmada sem cobrança antecipada</span>
                        </div>
                      )}
                    </div>

                    {/* ── 2. PAGAR NA RETIRADA ── */}
                    <div className="bg-white border-2 border-amber-300/80 rounded-xl p-4 shadow-2xs">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                          <span className="text-base">🏪</span>
                          <span className="text-xs font-black uppercase tracking-wider text-amber-950 whitespace-nowrap">
                            PAGAR NA RETIRADA:
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          <span className="text-base sm:text-lg font-black text-gray-900 whitespace-nowrap block">
                            {hasLocal ? fmtLocal(balcaoLocal) : fmtBRL(balcaoAmountBRL)}
                          </span>
                          {hasLocal && (
                            <span className="text-xs font-semibold text-gray-500 whitespace-nowrap block mt-0.5">
                              (Aprox. {fmtBRL(balcaoAmountBRL)})
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Itens detalhados da retirada */}
                      <div className="mt-3 pt-2.5 border-t border-gray-100 space-y-1.5 text-xs text-gray-700">
                        {isBalcaoOnly && (
                          <>
                            <div className="flex justify-between items-start gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <span className="text-gray-400 font-bold">-</span>
                                <span>Aluguel do veículo ({days} {days === 1 ? 'diária' : 'diárias'}) + taxas</span>
                              </div>
                              <span className="font-semibold text-gray-900 shrink-0">
                                {hasLocal ? fmtLocal(baseVehicleTotalLocal) : fmtBRL(baseVehicleTotalBRL)}
                              </span>
                            </div>

                            {mandatoryEquipList.map((m: any) => (
                              <div key={`ret-m-${m.code}`} className="flex justify-between items-start gap-2">
                                <div className="flex items-start gap-1.5 min-w-0">
                                  <span className="text-blue-500 font-bold">-</span>
                                  <span>
                                    {m.icon || '❄️'} {m.name || m.descr || m.code}{' '}
                                    <span className="text-[10px] text-blue-700 font-bold uppercase">(Obrigatório)</span>
                                  </span>
                                </div>
                                <span className="font-semibold text-gray-900 shrink-0">
                                  {hasLocal && m.priceLocal > 0
                                    ? fmtLocal(m.priceLocal)
                                    : (parseFloat(m.priceBRL) || 0) > 0
                                      ? fmtBRL(parseFloat(m.priceBRL))
                                      : <span className="text-[#008d36] font-bold">Incluso</span>}
                                </span>
                              </div>
                            ))}
                          </>
                        )}

                        {booking?.xrsEquipment?.map((eq: any) => {
                          const eqT = parseFloat(eq.totalBRL || 0);
                          const eqD = parseFloat(eq.priceBRL || 0);
                          const eqTotal = (eqT > 0 ? eqT : eqD * days) * (eq.qty || 1);
                          const q = eq.qty || 1;
                          const name = eq.name || eq.code;
                          const qtySuffix = q > 1 ? ` (${q} unidades)` : '';
                          return (
                            <div key={`ret-eq-${eq.code}`} className="flex justify-between items-start gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <span className="text-gray-400 font-bold">-</span>
                                <span>{name}{qtySuffix}</span>
                              </div>
                              <span className="font-semibold text-gray-900 shrink-0">
                                {hasLocal ? fmtLocal(eqTotal / exchangeRate) : fmtBRL(eqTotal)}
                              </span>
                            </div>
                          );
                        })}

                        {extrasDetails.map((extra: any, idx: number) => {
                          const insNamesBalcao: Record<string, string> = {
                            TPL: "Proteção a Terceiros (TPL)",
                            LDW: "Proteção contra Danos e Roubo (LDW)",
                            CDW: "Proteção contra Danos por Colisão (CDW)",
                            THW: "Proteção contra Roubo (THW)",
                            SCDW: "Super Proteção contra Danos (SCDW)",
                            SPCDW: "Super Proteção contra Danos e Acidentes (SPCDW)",
                            STHW: "Super Proteção contra Roubo (STHW)",
                            SPTHW: "Proteção Total contra Roubo (SPTHW)",
                            MEDIUM: "Cobertura Média",
                            PREMIUM: "Cobertura Premium",
                            PREMPRE: "Proteção Plus (Pré-pago)",
                            PREMUP: "Proteção Premium Plus",
                            PREMPLUS: "Proteção Premium Plus",
                            RSA: "Assistência na Estrada 24h",
                            APP: "Proteção de Aparência",
                            WWI: "Proteção de Para-brisas e Pneus (WWI)",
                            PAI: "Proteção para Acidentes Pessoais (PAI)",
                            PEP: "Proteção de Bens Pessoais (PEP)",
                            SLI: "Proteção Suplementar a Terceiros (SLI)",
                            SLDW: "Super Proteção LDW",
                            SPAI: "Super Proteção para Acidentes Pessoais",
                            INTERIOR: "Cobertura de Danos ao Interior",
                          };
                          const totalExtra = (extra.isTotal ? extra.pricePerDay : extra.pricePerDay * days) * extra.qty;
                          const code = (extra.id || extra.code || '').toUpperCase();
                          const name = insNamesBalcao[code] || extra.name || extra.id;
                          return (
                            <div key={`ret-e-${idx}`} className="flex justify-between items-start gap-2">
                              <div className="flex items-start gap-1.5 min-w-0">
                                <span className="text-gray-400 font-bold">-</span>
                                <span>{name}</span>
                              </div>
                              <span className="font-semibold text-gray-900 shrink-0">
                                {hasLocal ? fmtLocal(totalExtra / exchangeRate) : fmtBRL(totalExtra)}
                              </span>
                            </div>
                          );
                        })}

                        {airportSurchargeBRL > 0 && (
                          <div className="flex justify-between items-start gap-2">
                            <div className="flex items-start gap-1.5 min-w-0">
                              <span className="text-gray-400 font-bold">-</span>
                              <span>Taxa de aeroporto</span>
                            </div>
                            <span className="font-semibold text-gray-900 shrink-0">
                              {hasLocal ? fmtLocal(airportSurchargeBRL / exchangeRate) : fmtBRL(airportSurchargeBRL)}
                            </span>
                          </div>
                        )}

                        {isBalcaoOnly && poaPromoSavingsBRL > 0.01 && (
                          <div className="flex justify-between items-start gap-2 pt-1.5 border-t border-rose-100 text-[#d6004b] font-bold">
                            <span className="truncate">
                              🏷️ Desconto Promoção {poaPromotion?.title ? `(${poaPromotion.title})` : `(CID ${contractID})`}
                              {poaPromoPct > 0 ? ` · ${poaPromoPct}% OFF` : ''}
                            </span>
                            <span className="shrink-0 whitespace-nowrap">
                              -{hasLocal && poaPromoSavingsLocal > 0 ? fmtLocal(poaPromoSavingsLocal) : fmtBRL(poaPromoSavingsBRL)}
                            </span>
                          </div>
                        )}

                        {isBalcaoOnly && nonSplitCouponBRL > 0 && couponResult && (
                          <div className="flex justify-between items-start gap-2 pt-1.5 border-t border-emerald-100 text-[#008d36] font-bold">
                            <span className="truncate">🏷️ Cupom {couponCode.toUpperCase()} ({couponResult.appliedPercent}% {isBrazilReservation ? 'nas diárias' : 'no pacote'})</span>
                            <span className="shrink-0 whitespace-nowrap">-{fmtBRL(nonSplitCouponBRL)}</span>
                          </div>
                        )}

                        {balcaoAmountBRL === 0 && (
                          <div className="text-gray-500 text-[11px] italic flex items-center gap-1.5">
                            <span className="text-gray-400 font-bold">-</span>
                            <span>Nenhum valor adicional a pagar na retirada (apenas a caução temporária no cartão de crédito)</span>
                          </div>
                        )}
                      </div>
                    </div>

                    {/* ── 3. VALOR TOTAL ── */}
                    <div className="bg-amber-50/90 border-2 border-amber-300 rounded-xl p-4 shadow-xs relative overflow-hidden">
                      <div className="flex items-start justify-between gap-2 mb-1">
                        <div className="flex items-center gap-1.5 shrink-0 pt-0.5">
                          <span className="text-base">🟢</span>
                          <span className="text-xs font-black uppercase tracking-wider text-amber-950 whitespace-nowrap">
                            VALOR TOTAL:
                          </span>
                        </div>
                        <div className="text-right shrink-0">
                          {totalDirectSavingsBRL > 0.01 && (
                            <span className="text-[11px] font-semibold text-amber-800/70 line-through whitespace-nowrap block">
                              De {fmtBRL(originalTotalGeralBRL)}
                            </span>
                          )}
                          <span className="text-lg sm:text-xl font-black text-amber-950 whitespace-nowrap block">
                            {fmtBRL(totalGeralBRL)}
                          </span>
                          {hasLocal && (
                            <span className="text-xs font-semibold text-amber-800 whitespace-nowrap block mt-0.5">
                              (Aprox. {fmtLocal(totalGeralLocal)})
                            </span>
                          )}
                          {totalDirectSavingsBRL > 0.01 && (
                            <span className="text-[10px] font-bold text-[#008d36] whitespace-nowrap block mt-0.5">
                              Você economizou {fmtBRL(totalDirectSavingsBRL)}
                            </span>
                          )}
                        </div>
                      </div>

                      {/* Diretriz Luiz: frase informativa de retirada em moeda local */}
                      <div className="mt-3 pt-2.5 border-t border-amber-200/80 text-xs text-amber-950 leading-snug">
                        O pagamento da retirada será realizado em <strong className="font-bold">{currencyNameStr}</strong>, no balcão da Europcar.
                      </div>
                    </div>
                  </div>
                );
              })()}
            </div>

          </div>
        </div>
      </div>
      {/* 🇮🇹 Modal Alerta PID+CNH — Reservas na Itália */}
      {showPidModal && (
        <div className="fixed inset-0 z-[60] flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm">
          <div className="bg-white rounded-2xl shadow-2xl max-w-lg w-full overflow-hidden">
            {/* Header */}
            <div className="bg-gradient-to-r from-[#009246] via-white to-[#ce2b37] p-1" />
            <div className="bg-[#1a1a1a] px-6 py-5">
              <div className="flex items-center gap-3">
                <span className="text-4xl">🇮🇹</span>
                <div>
                  <h2 className="text-white font-black text-lg">Atenção — Reserva na Itália</h2>
                  <p className="text-gray-400 text-sm">Documentação obrigatória para retirada do veículo</p>
                </div>
              </div>
            </div>

            {/* Body */}
            <div className="px-6 py-5 space-y-4">
              <div className="bg-red-50 border border-red-200 rounded-xl p-4">
                <p className="text-red-800 font-bold text-sm mb-2 flex items-center gap-2">
                  <span>⚠️</span> Exigência obrigatória das locadoras na Itália
                </p>
                <p className="text-red-700 text-sm leading-relaxed">
                  Para retirar o veículo na Itália, é <strong>obrigatória</strong> a apresentação dos seguintes documentos <strong>FÍSICOS</strong> no balcão:
                </p>
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div className="bg-blue-50 border border-blue-200 rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">🪪</div>
                  <p className="font-black text-blue-900 text-sm">PID</p>
                  <p className="text-blue-700 text-xs mt-1">Permissão Internacional para Dirigir</p>
                  <p className="text-blue-600 text-[11px] mt-2 italic">Documento físico — não aceito digital</p>
                </div>
                <div className="bg-green-50 border border-green-200 rounded-xl p-4 text-center">
                  <div className="text-3xl mb-2">📄</div>
                  <p className="font-black text-green-900 text-sm">CNH Brasileira</p>
                  <p className="text-green-700 text-xs mt-1">Carteira Nacional de Habilitação</p>
                  <p className="text-green-600 text-[11px] mt-2 italic">Documento físico — não aceito digital</p>
                </div>
              </div>

              <div className="bg-amber-50 border border-amber-200 rounded-xl p-3">
                <p className="text-amber-800 text-xs leading-relaxed">
                  <strong>📋 Como obter a PID:</strong> Emitida pelo DETRAN do seu estado ou pelo Departamento Nacional de Trânsito (DENATRAN). Válida por 3 anos. Necessária apenas para conduzir no exterior.
                </p>
              </div>

              {/* Checkbox de ciência */}
              <label className="flex items-start gap-3 cursor-pointer group">
                <input
                  id="pid-acknowledge-checkbox"
                  type="checkbox"
                  checked={pidCheckbox}
                  onChange={e => setPidCheckbox(e.target.checked)}
                  className="mt-0.5 w-4 h-4 accent-[#008d36] shrink-0 cursor-pointer"
                />
                <span className="text-sm text-gray-700 leading-relaxed group-hover:text-gray-900 transition-colors">
                  Estou ciente de que é <strong>obrigatório</strong> apresentar minha <strong>PID física</strong> e <strong>CNH física brasileira</strong> no balcão da locadora na Itália. A não apresentação pode resultar na <strong>recusa do veículo</strong>.
                </span>
              </label>
            </div>

            {/* Footer */}
            <div className="px-6 pb-6 flex gap-3">
              <button
                onClick={() => { setShowPidModal(false); setPidCheckbox(false); }}
                className="flex-1 bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 rounded-xl text-sm transition-colors"
              >
                Voltar
              </button>
              <button
                id="pid-confirm-btn"
                disabled={!pidCheckbox}
                onClick={() => {
                  setPidAcknowledged(true);
                  setShowPidModal(false);
                  // Retoma o checkout automaticamente após confirmação
                  setTimeout(() => {
                    const form = document.getElementById('checkout-form') as HTMLFormElement | null;
                    if (form) form.requestSubmit();
                  }, 100);
                }}
                className="flex-1 bg-[#008d36] hover:bg-[#007a2e] disabled:opacity-40 disabled:cursor-not-allowed text-white font-bold py-3 rounded-xl text-sm transition-colors"
              >
                ✅ Confirmar ciência e continuar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Promo Alert Modal for International Pay at Counter */}
      {showBalcaoPromoModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-sm animate-fade-in">
          <div className="bg-white rounded-2xl shadow-2xl max-w-md w-full p-6 md:p-8 text-center border border-gray-100 relative overflow-hidden">
            <div className="absolute top-0 left-0 right-0 h-2 bg-gradient-to-r from-emerald-500 via-green-500 to-teal-500" />
            <button
              onClick={() => setShowBalcaoPromoModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600 p-1 rounded-full hover:bg-gray-100 transition-colors z-10"
            >
              <svg className="w-5 h-5" fill="none" stroke="currentColor" viewBox="0 0 24 24">
                <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M6 18L18 6M6 6l12 12" />
              </svg>
            </button>

            {promoPopupConfig?.imageUrl ? (
              <div className="mb-4 rounded-xl overflow-hidden max-h-48 border border-gray-100 shadow-sm">
                <img src={promoPopupConfig.imageUrl} alt="Promo" className="w-full h-full object-cover" />
              </div>
            ) : (
              <div className="w-16 h-16 bg-emerald-100 text-emerald-600 rounded-full flex items-center justify-center mx-auto mb-4 shadow-inner">
                <span className="text-3xl">🏷️</span>
              </div>
            )}

            {promoPopupConfig?.badgeText && (
              <span className="inline-block bg-emerald-100 text-emerald-700 text-[10px] font-black px-2.5 py-0.5 rounded-full mb-2 uppercase tracking-wide">
                {promoPopupConfig.badgeText}
              </span>
            )}

            <h3 className="text-xl font-black text-gray-900 mb-3">
              {promoPopupConfig?.title || "Aproveite a Promoção!"}
            </h3>

            <p className="text-gray-600 text-sm leading-relaxed mb-6 font-medium whitespace-pre-line">
              {promoPopupConfig?.message || "Aproveite a promoção, pagamento no cartão de crédito ou pix com até 6% de desconto e cancelamento grátis."}
            </p>

            <div className="space-y-3">
              <button
                onClick={() => {
                  setShowBalcaoPromoModal(false);
                  window.location.href = `/reservation/vehicles?pickupStation=${booking?.pickupStation || ''}&returnStation=${booking?.returnStation || ''}&pickupDate=${booking?.pickupDate || ''}&returnDate=${booking?.returnDate || ''}&pickupTime=${booking?.pickupTime || ''}&returnTime=${booking?.returnTime || ''}`;
                }}
                className="w-full bg-[#008d36] hover:bg-[#007530] text-white font-black py-3.5 px-6 rounded-xl shadow-lg shadow-green-900/20 transition-all transform hover:-translate-y-0.5 text-sm flex items-center justify-center gap-2"
              >
                <span>💳</span> {promoPopupConfig?.primaryBtnText || "Garantir Desconto (Pagar Online)"}
              </button>
              <button
                onClick={() => {
                  setPaymentMethod("BALCAO");
                  setShowBalcaoPromoModal(false);
                }}
                className="w-full bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold py-3 px-6 rounded-xl text-xs transition-colors"
              >
                {promoPopupConfig?.secondaryBtnText || "Continuar sem Desconto (Pagar no Balcão)"}
              </button>
            </div>
          </div>
        </div>
      )}

      <CheckoutSecurityPopup paymentMethod={paymentMethod} pixActive={Boolean(pixQrCode)} />
    </div>
  );
}
