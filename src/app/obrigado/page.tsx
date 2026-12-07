"use client";

import { useSearchParams } from "next/navigation";
import { useEffect, useState, Suspense } from "react";
import Link from "next/link";
import PaymentSplitBlocks from "@/components/checkout/PaymentSplitBlocks";
import type { PaymentSplit } from "@/lib/europcar/paymentSplit";
import { pushSafeDataLayerEvent, trackMetaSinglePixel } from "@/lib/tracking/browser";

function ObrigadoContent() {
  const searchParams = useSearchParams();
  const resNumber = searchParams.get("res") || "";
  const method = searchParams.get("method") || "";
  const amountCents = parseInt(searchParams.get("amount") || "0");
  const amountBRL = amountCents > 0 ? (amountCents / 100) : 0;
  // Moeda da estação (enviado pelo checkout para reservas internacionais BALCÃO)
  const stationCurrency  = searchParams.get("currency") || "BRL";
  const exchangeRate     = parseFloat(searchParams.get("exchangeRate") || "1");

  // Valor formatado na moeda da reserva
  const displayAmount = (() => {
    if (amountBRL <= 0) return null;
    if (stationCurrency === "BRL" || exchangeRate <= 0) {
      return `R$ ${amountBRL.toLocaleString("pt-BR", { minimumFractionDigits: 2 })}`;
    }
    // Converte BRL → moeda local
    const localAmount = amountBRL / exchangeRate;
    try {
      return new Intl.NumberFormat("pt-BR", {
        style: "currency",
        currency: stationCurrency,
        minimumFractionDigits: stationCurrency === "JPY" ? 0 : 2,
      }).format(localAmount);
    } catch {
      return `${stationCurrency} ${localAmount.toFixed(2)}`;
    }
  })();

  const [conversionFired, setConversionFired] = useState(false);

  // Regra on-line (payer ba) × balcão — gravada pelo checkout antes do redirecionamento
  const [paymentSplit, setPaymentSplit] = useState<PaymentSplit | null>(null);
  const [savedCoupon, setSavedCoupon] = useState<{ code: string; scope?: string; appliedPercent?: number; discountBRL?: number; discountLabel?: string } | null>(null);
  useEffect(() => {
    if (!resNumber) return;
    try {
      const raw = sessionStorage.getItem(`europcar_payment_split_${resNumber}`);
      const parsed = raw ? JSON.parse(raw) : null;
      if (parsed?.version === 1) setPaymentSplit(parsed);
    } catch { /* ignora */ }
    try {
      const rawCoupon = sessionStorage.getItem(`europcar_coupon_${resNumber}`);
      const parsedCoupon = rawCoupon ? JSON.parse(rawCoupon) : null;
      if (parsedCoupon?.code && Number(parsedCoupon?.discountBRL) > 0) {
        setSavedCoupon(parsedCoupon);
      }
    } catch { /* ignora */ }
  }, [resNumber]);

  // Disparo verificado exclusivamente pelo backend (nunca confia em parâmetros de URL)
  // Garante idempotência persistente no banco + proteção contra duplicidade e sandbox.
  useEffect(() => {
    if (conversionFired || !resNumber) return;

    let cancelled = false;
    const fireVerifiedConversion = async () => {
      try {
        let tk = searchParams.get("tk") || "";
        if (!tk) {
          try {
            tk = sessionStorage.getItem(`europcar_conversion_tk_${resNumber}`) || "";
          } catch { /* ignore */ }
        }
        if (!tk) {
          setConversionFired(true);
          return;
        }

        const res = await fetch(
          `/api/tracking/verify-conversion?res=${encodeURIComponent(resNumber)}&tk=${encodeURIComponent(tk)}`,
          { cache: "no-store" }
        );
        if (!res.ok || cancelled) {
          setConversionFired(true);
          return;
        }

        const verifiedData = await res.json();
        if (
          !verifiedData?.verified ||
          verifiedData.isSandbox ||
          verifiedData.alreadySentBrowser ||
          !verifiedData.consentAllowed ||
          !verifiedData.dataLayerEvent ||
          (!verifiedData.eligibleForPurchase && !verifiedData.eligibleForReservationConfirmed)
        ) {
          setConversionFired(true);
          return;
        }

        // Envio único centralizado via dataLayer (GTM consome e evita disparo duplo gtag+dataLayer)
        const pushed = pushSafeDataLayerEvent({
          event: verifiedData.dataLayerEvent,
          event_id: verifiedData.eventId,
          transaction_id: verifiedData.transactionId,
          payment_method: verifiedData.paymentMethod,
          ecommerce: {
            transaction_id: verifiedData.transactionId,
            value: verifiedData.value,
            currency: verifiedData.currency || "BRL",
            items: verifiedData.items || [{ item_name: "Reserva Europcar", quantity: 1 }],
          },
        });

        // Pixel Meta Browser (opcional e estritamente direcionado ao Pixel oficial 2293361004832895)
        if (verifiedData.marketingAllowed) {
          trackMetaSinglePixel(
            verifiedData.eventName,
            {
              value: verifiedData.value,
              currency: verifiedData.currency || "BRL",
              content_ids: (verifiedData.items || []).map((i: any) => i.item_id),
              content_type: "product",
              order_id: verifiedData.transactionId,
            },
            verifiedData.eventId,
            verifiedData.eventName !== "Purchase"
          );
        }

        if (pushed) {
          await fetch("/api/tracking/verify-conversion", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              res: resNumber,
              tk,
              eventId: verifiedData.eventId,
              eventName: verifiedData.eventName,
            }),
          }).catch(() => {});
        }
      } catch (e) {
        console.error("[obrigado] Erro isolado na verificação de conversão:", e);
      } finally {
        if (!cancelled) setConversionFired(true);
      }
    };

    fireVerifiedConversion();
    return () => {
      cancelled = true;
    };
  }, [resNumber, searchParams, conversionFired]);

  const methodLabel: Record<string, string> = {
    CREDIT: "Cartão de Crédito",
    PIX: "PIX",
    BALCAO: "Pagar no Balcão",
  };

  return (
    <div className="min-h-screen bg-gradient-to-b from-[#f7f7f7] to-gray-100 flex flex-col items-center justify-center p-4 gap-6">
      {/* Logo */}
      <div className="bg-[#008d36] px-6 py-3 rounded-md shadow-md">
        <img src="/logo.jpg" alt="Europcar" className="h-10 object-contain" />
      </div>

      {/* Card */}
      <div className="bg-white p-10 rounded-2xl shadow-xl max-w-lg w-full text-center border-t-8 border-[#008d36]">
        {/* Success Icon */}
        <div className="w-24 h-24 bg-green-100 text-[#008d36] rounded-full flex items-center justify-center mx-auto mb-6 shadow-lg">
          <svg className="w-12 h-12" fill="none" stroke="currentColor" viewBox="0 0 24 24">
            <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="3" d="M5 13l4 4L19 7" />
          </svg>
        </div>

        <h1 className="text-3xl font-black text-gray-900 mb-2">Obrigado pela sua reserva!</h1>
        <p className="text-gray-500 mb-8">Sua reserva foi registrada com sucesso. Anote seu código abaixo.</p>

        {/* Reservation Number */}
        {resNumber && (
          <div className="bg-gray-50 border-2 border-[#008d36]/20 rounded-xl p-6 mb-6">
            <span className="text-xs font-black text-gray-400 uppercase tracking-widest block mb-2">Código de Reserva</span>
            <span className="text-4xl font-black text-[#008d36] tracking-widest">{resNumber}</span>
          </div>
        )}

        {paymentSplit && (
          <div className="text-left mb-6" id="obrigado-payment-split">
            <PaymentSplitBlocks split={paymentSplit} onlineTitle="Pago on-line" />
          </div>
        )}

        {savedCoupon && !paymentSplit?.coupon && (
          <div className="bg-emerald-50 border border-emerald-300 rounded-xl px-4 py-3 mb-6 text-left flex items-center justify-between gap-2" data-testid="obrigado-coupon-banner">
            <div>
              <p className="text-xs font-black text-emerald-900">
                🎉 Cupom {savedCoupon.code} aplicado com sucesso
              </p>
              <p className="text-[11px] text-emerald-800">
                Desconto de {savedCoupon.appliedPercent || 0}% aplicado exclusivamente sobre o Base Rate.
              </p>
            </div>
            <span className="text-xs font-black text-[#008d36] bg-white border border-emerald-200 rounded-lg px-2.5 py-1 shrink-0 whitespace-nowrap">
              -R$ {(Number(savedCoupon.discountBRL) || 0).toFixed(2).replace(".", ",")}
            </span>
          </div>
        )}


        {/* Info box */}
        <div className="bg-amber-50 border border-amber-200 rounded-lg p-4 mb-8 text-left">
          <p className="text-amber-800 text-sm">
            <strong>📧 Importante:</strong> Enviamos um e-mail com todos os detalhes da sua reserva. 
            Apresente o código de reserva no balcão da estação no momento da retirada do veículo.
          </p>
        </div>

        {/* Actions */}
        <div className="flex flex-col sm:flex-row gap-3 justify-center">
          <Link
            href="/reservas"
            className="bg-[#008d36] hover:bg-[#007530] text-white font-bold px-6 py-3 rounded-xl transition-colors text-sm"
          >
            📋 Minhas Reservas
          </Link>
          <Link
            href="/"
            className="bg-gray-100 hover:bg-gray-200 text-gray-700 font-bold px-6 py-3 rounded-xl transition-colors text-sm"
          >
            🏠 Ir para o início
          </Link>
        </div>
      </div>

      {/* Footer */}
      <p className="text-gray-400 text-xs">© {new Date().getFullYear()} Europcar Brasil · Todos os direitos reservados</p>
    </div>
  );
}

export default function ObrigadoPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen flex items-center justify-center">
        <div className="w-10 h-10 border-4 border-[#008d36] border-t-transparent rounded-full animate-spin" />
      </div>
    }>
      <ObrigadoContent />
    </Suspense>
  );
}
