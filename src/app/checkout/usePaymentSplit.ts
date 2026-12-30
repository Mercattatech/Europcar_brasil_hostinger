"use client";

/**
 * useEtoPaymentSplit — refaz a cotação no XRS no checkout (com os opcionais escolhidos)
 * e aplica a regra on-line (payer ba) × balcão (payer sem ba).
 *
 * - Só para tarifas ETO (POA segue o fluxo antigo, por decisão do negócio).
 * - Os opcionais (insuranceList type="O" e equipamentos) vão na requisição: o lado em que
 *   cada um cai é decidido pelo payer da linha retornada — nunca presumido.
 * - Markup ETO (margem do painel) aplicado SOMENTE ao bloco on-line.
 * - A cotação vai com o MESMO meio de pagamento do bookReservation ETO (mirrorEtoPayment),
 *   para o payer de cada linha ser o mesmo da reserva real no GW.
 * - Linha sem ba = balcão, SEMPRE (inclusive taxa de aeroporto e taxa de devolução em outra loja).
 *   Se nenhuma linha tiver ba, tudo vai para o balcão e nada é cobrado on-line.
 * - Só volta ao cálculo antigo (status "fallback") se a cotação falhar.
 */
import { useEffect, useRef, useState } from "react";
import { computePaymentSplit, type PaymentSplit } from "@/lib/europcar/paymentSplit";
import { isZeroExcessBooking } from "@/lib/europcar/protectionSummary";
import { buildCheckoutTariffSwitch } from "@/lib/europcar/tariffComparison";

// Mesma lista de códigos de proteção usada em api/reservas e bookXRS
const INSURANCE_CODES = ['TPL', 'LDW', 'CDW', 'THW', 'SCDW', 'SPCDW', 'STHW', 'SPTHW', 'MEDIUM', 'PREMIUM', 'PREMPRE', 'PREMUP', 'RSA', 'APP', 'PAI', 'PEP', 'SLDW', 'WWI', 'SPAI', 'INTERIOR', 'PREMPLUS'];

export type SplitStatus = "idle" | "loading" | "ready" | "fallback";

async function readMarkupPercent(booking: any): Promise<number> {
  const fromBooking = Number(booking?.etoMarginPercent);
  if (Number.isFinite(fromBooking)) return fromBooking;
  try {
    const params = new URLSearchParams();
    if (booking?.stationCountry) params.set('country', String(booking.stationCountry));
    if (booking?.pickupStation) params.set('station', String(booking.pickupStation));
    const qs = params.toString();
    const r = await fetch(`/api/admin/margin${qs ? `?${qs}` : ''}`, { cache: "no-store" });
    const d = await r.json();
    if (r.ok && typeof d?.percent === "number") {
      return isZeroExcessBooking(booking) && typeof d?.zeroExcessPercent === "number"
        ? d.zeroExcessPercent
        : d.percent;
    }
  } catch { /* ignora */ }
  throw new Error("margem ETO indisponível");
}

function buildOptionalLists(booking: any) {
  const extras: Record<string, number> = booking?.extras || {};
  const insurance = new Set<string>();
  const equipment = new Map<string, number>();
  for (const [code, qty] of Object.entries(extras)) {
    if (!(Number(qty) > 0)) continue;
    if (INSURANCE_CODES.includes(code)) insurance.add(code);
    else equipment.set(code, Math.max(equipment.get(code) || 0, Number(qty)));
  }
  for (const ins of booking?.xrsInsurances || []) {
    const code = ins?.code || ins;
    if (code) insurance.add(String(code));
  }
  for (const eq of booking?.xrsEquipment || []) {
    if (eq?.code && Number(eq.qty) > 0) equipment.set(eq.code, Math.max(equipment.get(eq.code) || 0, Number(eq.qty)));
  }
  return {
    insuranceList: [...insurance].map((code) => ({ code })),
    equipmentList: [...equipment.entries()].map(([code, qty]) => ({ code, qty })),
  };
}

function buildCouponArg(coupon: any, zeroExcess: boolean) {
  if (!coupon?.code || !(Number(coupon.discountBRL) > 0)) return null;
  if (coupon.eligible === false) return null;
  if (coupon.scope === "INTERNATIONAL" && coupon.requirePremiumForInternational === true && !zeroExcess) {
    return null;
  }
  return {
    code: String(coupon.code),
    scope: coupon.scope || "INTERNATIONAL",
    appliedPercent: Number(coupon.appliedPercent) || 0,
    discountBRL: Number(coupon.discountBRL) || 0,
    discountLocal: Number(coupon.discountLocal) || 0,
    baseRateNetBRL: Number(coupon.baseRateNetBRL ?? coupon.baseRateBRL) || undefined,
    effectiveMarkupAfter: coupon.effectiveMarkupAfter != null ? Number(coupon.effectiveMarkupAfter) : undefined,
    discountLabel: coupon.discountLabel,
    isPremiumTariff: zeroExcess,
  };
}

export function useEtoPaymentSplit(booking: any, setBooking: (updater: (prev: any) => any) => void) {
  const [split, setSplit] = useState<PaymentSplit | null>(null);
  const [status, setStatus] = useState<SplitStatus>("idle");
  const requested = useRef(false);
  const rawQuoteRef = useRef<{
    reservation: any;
    markup: number;
    isZeroExcess: boolean;
    extraCodes: Set<string>;
    knownExtrasBRL: number;
    knownExtrasLocal: number;
  } | null>(null);

  useEffect(() => {
    if (!booking || requested.current) return;
    const etoSwitch = buildCheckoutTariffSwitch(booking, "CREDIT");
    if (!etoSwitch.hasOnlineOption) return;
    const etoBooking = etoSwitch.effectiveBooking;
    requested.current = true;
    setStatus("loading");

    const persist = (next: any) => {
      try { sessionStorage.setItem("europcar_booking", JSON.stringify(next)); } catch { /* ignora */ }
      return next;
    };
    const fallback = (reason: string) => {
      console.warn(`[checkout] Regra on-line × balcão indisponível (${reason}) — usando cálculo antigo.`);
      setSplit(null);
      setStatus("fallback");
      setBooking((prev: any) => {
        if (!prev?.paymentSplit) return prev;
        const { paymentSplit: _old, ...rest } = prev;
        return persist(rest);
      });
    };

    (async () => {
      try {
        const car = etoBooking.car || {};
        const markup = await readMarkupPercent(etoBooking);
        const { insuranceList, equipmentList } = buildOptionalLists(etoBooking);
        const res = await fetch("/api/europcar/getQuote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            carCategory: car.carCategoryCode,
            pickupStation: etoBooking.pickupStation,
            returnStation: etoBooking.returnStation || etoBooking.pickupStation,
            pickupDate: etoBooking.pickupDate,
            returnDate: etoBooking.returnDate,
            pickupTime: etoBooking.pickupTime,
            returnTime: etoBooking.returnTime,
            contractID: etoBooking.contractID,
            rateId: car.rateId || car.$?.rateId || "",
            prepaidMode: "PP",
            driverAge: etoBooking.driverAge,
            xrsLanguage: etoBooking.xrsLanguage,
            equipmentList,
            insuranceList,
            mirrorEtoPayment: true,
            stationCountry: etoBooking.stationCountry,
          }),
        });
        const data = await res.json();
        const reservation = data?.message?.serviceResponse?.reservation || data?.serviceResponse?.reservation;
        if (!res.ok || data?._xrsError || !reservation) {
          fallback(data?._errorCode || `HTTP ${res.status}`);
          return;
        }
        const extraCodes = new Set<string>();
        for (const ins of insuranceList) if (ins?.code) extraCodes.add(String(ins.code).toUpperCase());
        for (const eq of equipmentList) if (eq?.code) extraCodes.add(String(eq.code).toUpperCase());
        for (const [code, qty] of Object.entries(etoBooking?.extras || {})) {
          if (Number(qty) > 0) extraCodes.add(String(code).toUpperCase());
        }

        const days = etoBooking.duration || 1;
        const knownExtrasBRL = Math.round((
          (etoBooking?.xrsInsurances || []).reduce((s: number, i: any) => s + (parseFloat(i.priceBRL) || 0), 0) +
          (etoBooking?.xrsEquipment || []).reduce((s: number, e: any) => s + (parseFloat(e.totalBRL) || (parseFloat(e.priceBRL || 0) * days * (e.qty || 1))), 0)
        ) * 100) / 100;
        const knownExtrasLocal = Math.round((
          (etoBooking?.xrsInsurances || []).reduce((s: number, i: any) => s + (parseFloat(i.price) || 0), 0) +
          (etoBooking?.xrsEquipment || []).reduce((s: number, e: any) => s + ((parseFloat(e.price) || 0) * days * (e.qty || 1)), 0)
        ) * 100) / 100;

        const isZeroExcess = isZeroExcessBooking(etoBooking);
        rawQuoteRef.current = {
          reservation,
          markup,
          isZeroExcess,
          extraCodes,
          knownExtrasBRL,
          knownExtrasLocal,
        };

        const computed = computePaymentSplit(reservation, {
          onlineMarkupPercent: markup,
          isZeroExcess,
          extraCodes,
          knownExtrasBRL,
          knownExtrasLocal,
          coupon: buildCouponArg(etoBooking?.coupon, isZeroExcess),
        });
        if (!computed) {
          fallback("cotação sem chargeList");
          return;
        }
        if (!computed.online) {
          // Regra: linha sem ba = balcão. Nenhuma linha com ba → tudo no balcão, nada on-line.
          console.warn(`[checkout] Cotação ETO sem nenhuma linha com payer ba (mirror=${data?._etoMirror}) — tudo a pagar no balcão.`);
        }
        setSplit(computed);
        setStatus("ready");
        setBooking((prev: any) => persist({ ...prev, paymentSplit: computed }));
      } catch (err: any) {
        fallback(err?.message || "erro");
      }
    })();
  }, [booking, setBooking]);

  const couponCode = booking?.coupon?.code || "";
  const couponDiscountBRL = Number(booking?.coupon?.discountBRL) || 0;
  const couponEligible = booking?.coupon?.eligible !== false;
  useEffect(() => {
    const raw = rawQuoteRef.current;
    if (!raw || status !== "ready") return;
    const computed = computePaymentSplit(raw.reservation, {
      onlineMarkupPercent: raw.markup,
      isZeroExcess: raw.isZeroExcess,
      extraCodes: raw.extraCodes,
      knownExtrasBRL: raw.knownExtrasBRL,
      knownExtrasLocal: raw.knownExtrasLocal,
      coupon: buildCouponArg(booking?.coupon, raw.isZeroExcess),
    });
    if (!computed) return;
    setSplit(computed);
    setBooking((prev: any) => {
      try { sessionStorage.setItem("europcar_booking", JSON.stringify({ ...prev, paymentSplit: computed })); } catch { /* ignora */ }
      return { ...prev, paymentSplit: computed };
    });
  }, [couponCode, couponDiscountBRL, couponEligible, status]);

  return { split, status };
}
