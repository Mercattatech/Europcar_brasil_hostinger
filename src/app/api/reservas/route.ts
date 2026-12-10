import { NextResponse } from 'next/server';
import { getServerSession } from "next-auth/next";
import { authOptions } from "@/lib/authOptions";
import prisma from '@/lib/prisma';
import { callXRS, DEFAULT_POA_CID, DEFAULT_POA_IATA, getDynamicXRSContractConfig, getXRSErrors } from '@/lib/europcar/xrsClient';
import { ensureGuestAccountAndWelcome } from '@/lib/guestAccount';
import { consultarBin, guessBrandByFirstDigit, mapBrandToCardIssuer, zeroAuthCard, voidCieloPayment } from '@/lib/cielo/cieloClient';
import { buildReservationPaymentAttrs, buildCreateVoucherXml, CID_TO_BA, validateContractPaymentConsistency } from '@/lib/europcar/paymentMapping';
import { calculateRentalDays } from '@/lib/europcar/rentalDuration';
import { getReservationErrorMessage } from '@/lib/cms/reservationErrors';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { registerFailedTransaction } from '@/lib/rejectionService';
import { buildPricingSnapshot, readEtoMarkupPercent, isEtoContract, type PricingSnapshot } from '@/lib/commissions/pricingSnapshot';
import { extractXrsNetFromReservationNode, toPrismaXrsNetData, type ExtractedXrsNetResult } from '@/lib/commissions/xrsNetExtractor';
import { ensureXrsNetColumns } from '@/lib/commissions/ensureXrsNetColumns';
import { resolveBookedPaymentSplit } from '@/lib/europcar/paymentSplitBooking';
import type { PaymentSplit } from '@/lib/europcar/paymentSplit';
import { getActor, validatePaymentLinkForSale, registerSellerSale } from '@/lib/sellers';
import { isValidXRSDate, isValidXRSTime, isValidXRSStation, isValidXRSCategory, isBlockedTestEmail, isFakePhone } from '@/lib/europcar/validate';
import { normalizeDriverDocument, buildCieloCustomer } from '@/lib/europcar/driverDocument';
import { checkAdmin } from '@/lib/checkAdmin';
import { parseConsentFromCookieHeader } from '@/lib/tracking/consent';
import { extractAttributionFromRequest } from '@/lib/tracking/attribution';
import { signConversionToken } from '@/lib/tracking/eventId';
import { dispatchReservationOutcome, upsertTrackingAttribution } from '@/lib/tracking/dispatcher';
import { validateCoupon, type ValidateCouponResult } from '@/lib/coupon/validateCoupon';
import { applyCoupon } from '@/lib/coupon/applyCoupon';
import { isZeroExcessBooking } from '@/lib/europcar/protectionSummary';
import { recordReservationEvent } from '@/lib/reservations/recordReservationEvent';

export const dynamic = 'force-dynamic';

const VALID_PAYMENT_METHODS = new Set(['PIX', 'CREDIT', 'BALCAO', 'VOUCHER']);
const CLIENT_ORDER_ID_RE = /^ORD\d{10,16}$/;
const MIN_ONLINE_PAYMENT_CENTS_PROD = 2000; // R$ 20,00 — bloqueia probes de centavos (R$ 0,01 / R$ 1,12) em produção

// Anti-burst rate limit por IP (máx. 5 tentativas de criação de reserva por minuto)
const reservationIpBuckets = new Map<string, { count: number; resetAt: number }>();
function checkReservationRateLimit(ip: string): boolean {
   if (!ip || ip === 'Desconhecido') return true;
   const now = Date.now();
   if (reservationIpBuckets.size > 2000) {
      for (const [k, v] of reservationIpBuckets) if (v.resetAt <= now) reservationIpBuckets.delete(k);
   }
   const cur = reservationIpBuckets.get(ip);
   if (!cur || cur.resetAt <= now) {
      reservationIpBuckets.set(ip, { count: 1, resetAt: now + 60_000 });
      return true;
   }
   if (cur.count >= 5) return false;
   cur.count += 1;
   return true;
}

export async function POST(request: Request) {
   let customerEmail = '';
   let customerName = '';
   // Declarados fora do try para serem visíveis no catch (auto-void Cielo)
   let cieloConfig: any = null;
   let isSandboxMode = false;
   let cieloPaymentId: string | undefined;
   try {
      const { bookingData, customerData, paymentData, voucherData, xrsEquipment, xrsInsurances, couponData, paymentLinkToken } = await request.json();
      customerEmail = customerData?.email || '';
      customerName = customerData?.nome || '';

      // Link de pagamento de vendedor: valida ANTES de qualquer cobrança.
      const { link: sellerLink, error: sellerLinkError } = await validatePaymentLinkForSale(paymentLinkToken);
      if (sellerLinkError) {
        return NextResponse.json({ error: sellerLinkError }, { status: 410 });
      }
      const sellerActor = sellerLink ? null : await getActor().catch(() => null);

      // Trava de coerência: balcão (pagamento no destino) com contrato/tarifa ETO viraria
      // voucher no GreenWay. Recusa antes de qualquer cobrança ou chamada ao XRS.
      const consistencyError = validateContractPaymentConsistency({
        method: paymentData?.method,
        contractID: bookingData?.contractID || bookingData?.car?.contractID,
        tariffType: bookingData?.tariffType,
      });
      if (consistencyError) {
        console.error(`[reservas] ⛔ Combinação inconsistente bloqueada: method=${paymentData?.method} contractID=${bookingData?.contractID} tariffType=${bookingData?.tariffType}`);
        return NextResponse.json({ error: consistencyError }, { status: 400 });
      }

      const forwardedFor = request.headers.get("x-forwarded-for");
      const ip = (forwardedFor ? forwardedFor.split(',')[0] : 'Desconhecido').trim();

      if (!checkReservationRateLimit(ip)) {
        console.warn(`[reservas] ⛔ Rate limit atingido para IP ${ip}`);
        return NextResponse.json({ error: 'Muitas tentativas em sequência. Aguarde 1 minuto e tente novamente.' }, { status: 429 });
      }

      // Validação estrita do método de pagamento (impede "UNKNOWN" ou gravação sem fluxo válido)
      const rawMethod = String(paymentData?.method || '').trim().toUpperCase();
      if (!VALID_PAYMENT_METHODS.has(rawMethod)) {
        return NextResponse.json({ error: 'Método de pagamento inválido.' }, { status: 400 });
      }
      if (rawMethod === 'VOUCHER' && !sellerActor?.isAdmin) {
        return NextResponse.json({ error: 'Emissão por voucher restrita a administradores.' }, { status: 403 });
      }
      paymentData.method = rawMethod;

      // Validação estrita de estação, categoria, datas, rateId e dados mínimos do condutor
      const reqCar = bookingData?.car || {};
      const reqCategory = String(reqCar.carCategoryCode || reqCar.category || bookingData?.carCategory || '').trim().toUpperCase();
      const reqPickupStation = String(bookingData?.pickupStation || bookingData?.pickupLocation || '').trim().toUpperCase();
      const reqReturnStation = String(bookingData?.returnStation || bookingData?.returnLocation || reqPickupStation).trim().toUpperCase();
      const reqPickupDate = String(bookingData?.pickupDate || '').trim();
      const reqReturnDate = String(bookingData?.returnDate || '').trim();
      const reqPickupTime = String(bookingData?.pickupTime || '1000').trim();
      const reqReturnTime = String(bookingData?.returnTime || '1000').trim();
      const reqRateId = String(reqCar.rateId || reqCar.$?.rateId || bookingData?.rateId || '').trim();

      if (!isValidXRSStation(reqPickupStation) || !isValidXRSStation(reqReturnStation)) {
        return NextResponse.json({ error: 'Código de estação inválido.' }, { status: 400 });
      }
      if (!isValidXRSCategory(reqCategory) || !reqRateId) {
        return NextResponse.json({ error: 'Categoria do veículo ou tarifa (rateId) inválida.' }, { status: 400 });
      }
      if (!isValidXRSDate(reqPickupDate) || !isValidXRSDate(reqReturnDate) || !isValidXRSTime(reqPickupTime) || !isValidXRSTime(reqReturnTime)) {
        return NextResponse.json({ error: 'Datas ou horários de locação inválidos.' }, { status: 400 });
      }
      if (!customerData?.nome?.trim() || !customerData?.sobrenome?.trim() || !String(customerData?.email || '').includes('@')) {
        return NextResponse.json({ error: 'Nome, sobrenome e e-mail válido do condutor são obrigatórios.' }, { status: 400 });
      }
      if (isBlockedTestEmail(customerData.email)) {
        console.warn(`[reservas] ⛔ E-mail de teste/descartável bloqueado: "${customerData.email}" | IP: ${ip}`);
        return NextResponse.json({ error: 'Por favor, informe um endereço de e-mail válido (domínios de teste ou temporários não são aceitos).' }, { status: 400 });
      }
      if (customerData?.telefone && isFakePhone(customerData.telefone)) {
        console.warn(`[reservas] ⛔ Telefone fictício bloqueado: "${customerData.telefone}" | IP: ${ip}`);
        return NextResponse.json({ error: 'Por favor, informe um número de telefone válido com DDD.' }, { status: 400 });
      }

      const rawAmountCents = Number(paymentData?.amountInCents);
      if (!Number.isFinite(rawAmountCents) || Math.round(rawAmountCents) <= 0) {
        return NextResponse.json({ error: 'Valor da reserva inválido (não pode ser R$ 0,00).' }, { status: 400 });
      }
      paymentData.amountInCents = Math.round(rawAmountCents);

      const session = await getServerSession(authOptions);
      const username = session?.user?.name || session?.user?.email || 'Visitante/Deslogado';
      const logOrigem = `Usuário: ${username} | IP: ${ip}`;

      // Cartão de crédito autentica o 3DS no cliente ANTES de chamar esta rota, usando um
      // MerchantOrderId próprio (bpmpi_ordernumber). Exige formato oficial ^ORD\d{10,16}$ e
      // bloqueia replay/tampering case-insensitive (ex.: "ord...", "0ORD...", "ORDPROBE...").
      let merchantOrderId = "ORD" + Date.now();
      if (paymentData?.merchantOrderId !== undefined && paymentData?.merchantOrderId !== null && String(paymentData.merchantOrderId).trim() !== '') {
        const rawClientOrderId = String(paymentData.merchantOrderId).trim();
        if (!CLIENT_ORDER_ID_RE.test(rawClientOrderId)) {
          console.warn(`[reservas] ⛔ MerchantOrderId fora do padrão bloqueado: "${rawClientOrderId}" | IP: ${ip}`);
          return NextResponse.json({ error: 'Identificador de pedido (OrderId) inválido.' }, { status: 400 });
        }
        const existingOrder = await prisma.localReservation.findFirst({
          where: { merchantOrderId: { equals: rawClientOrderId, mode: 'insensitive' } },
          select: { id: true },
        });
        if (existingOrder) {
          console.warn(`[reservas] ⛔ Replay de MerchantOrderId bloqueado: "${rawClientOrderId}" | IP: ${ip}`);
          return NextResponse.json({ error: 'Este pedido já foi processado. Atualize a página para gerar um novo pedido.' }, { status: 409 });
        }
        merchantOrderId = rawClientOrderId;
      }
      
      try {
        cieloConfig = await prisma.cieloConfig.findFirst();
      } catch (dbErr: any) {
        console.warn('[reservas] Prisma findFirst falhou (migration pendente?):', dbErr.message);
        // Fallback: busca apenas as colunas base via query SQL raw para não crashar se 3DS columns não existem
        try {
          const rows = await prisma.$queryRaw<any[]>`SELECT "id", "merchantId", "merchantKey", "isSandbox", "clientId3ds", "clientSecret3ds", "updatedAt" FROM "CieloConfig" LIMIT 1`;
          if (rows.length > 0) cieloConfig = rows[0];
        } catch (rawErr: any) {
          console.warn('[reservas] Raw query também falhou:', rawErr.message);
        }
      }

      // Fallback para .env caso não tenha sido configurado no painel ou o banco falhe
      if (!cieloConfig || !cieloConfig.merchantId) {
        const envMerchantId = process.env.CIELO_MERCHANT_ID;
        const envMerchantKey = process.env.CIELO_MERCHANT_KEY;
        const envSandbox = process.env.CIELO_SANDBOX !== 'false';
        
        if (envMerchantId && envMerchantKey) {
          cieloConfig = { merchantId: envMerchantId, merchantKey: envMerchantKey, isSandbox: envSandbox };
        }
      }

      if ((paymentData.method === 'PIX' || paymentData.method === 'CREDIT') && (!cieloConfig || !cieloConfig.merchantId || !cieloConfig.merchantKey)) {
         return NextResponse.json({ error: 'Chaves da Cielo não configuradas no Admin e nem no .env.' }, { status: 400 });
      }

      // ─────────────────────────────────────────────────────────────────────────────
      // PRE-FLIGHT AVAILABILITY CHECK (XRS GreenWay)
      // Validação obrigatória ANTES de cobrar o cartão ou gerar o QR Code do PIX.
      // Evita cobrar o cliente quando a estação não tem o veículo na frota ou a rota
      // não é permitida (ex: rental.vehiclenotavailable, rental.onewaynotallowed).
      // ─────────────────────────────────────────────────────────────────────────────
      const checkCar = bookingData?.car || {};
      const checkCategory = checkCar.carCategoryCode || checkCar.category || bookingData?.carCategory;
      const checkPickupStation = bookingData?.pickupStation || bookingData?.pickupLocation;
      const checkReturnStation = bookingData?.returnStation || bookingData?.returnLocation || checkPickupStation;
      const checkPickupDate = bookingData?.pickupDate;
      const checkReturnDate = bookingData?.returnDate;
      const checkPickupTime = bookingData?.pickupTime || '1000';
      const checkReturnTime = bookingData?.returnTime || '1000';
      const checkContractID = bookingData?.contractID || checkCar.contractID;
      const checkRateId = checkCar.rateId || checkCar.$?.rateId || bookingData?.rateId;

      if (checkCategory && checkPickupStation && checkPickupDate && checkReturnDate) {
        try {
          const preflightXml = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="getQuote">
    <serviceContext language="pt_PT"/>
    <caller/>
    <serviceParameters>
      <reservation chargesDetail="TRE" rateDetails="Y" prepaidMode="${paymentData.method === 'CREDIT' ? 'PP' : 'NP'}" carCategory="${escapeXml(checkCategory)}"${checkContractID ? ` contractID="${escapeXml(checkContractID)}" type="C"` : ''}${checkRateId ? ` rateId="${escapeXml(checkRateId)}"` : ''}>
        <checkout stationID="${escapeXml(checkPickupStation)}" date="${escapeXml(checkPickupDate)}" time="${escapeXml(checkPickupTime)}"/>
        <checkin stationID="${escapeXml(checkReturnStation)}" date="${escapeXml(checkReturnDate)}" time="${escapeXml(checkReturnTime)}"/>
      </reservation>
      <driver countryOfResidence="BR"${customerData?.idade || bookingData?.driverAge ? ` age="${escapeXml(String(customerData?.idade || bookingData?.driverAge))}"` : ''}/>
    </serviceParameters>
  </serviceRequest>
</message>`;

          const preflightRes = await callXRS(preflightXml, {
            callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
            password:   process.env.XRS_PASSWORD    || 'DEMO',
            action:     'preflightGetQuote',
            sourceFile: 'reservas/route.ts',
          });

          const sr = preflightRes?.message?.serviceResponse || preflightRes?.serviceResponse;
          const srStatus = sr?.status?.$ || sr?.status;
          const retCode = sr?.$?.returnCode || sr?.returnCode || srStatus?.returnCode;
          const errCode = sr?.$?.errorCode || sr?.errorCode;
          const reservation = sr?.reservation;

          if (retCode === 'KO' || errCode || !reservation) {
            console.warn(`[reservas] ❌ Pre-flight check falhou! retCode=${retCode}, errCode=${errCode}`);
            let friendlyMsg = 'Este veículo não está disponível para confirmação na estação e datas selecionadas. Por favor, retorne e escolha outro modelo da frota.';
            if (errCode === 'rental.onewaynotallowed') {
              friendlyMsg = 'A Europcar não permite devolução deste modelo na estação de retorno selecionada (One-Way não permitido para este veículo). Por favor, escolha outro veículo.';
            } else if (errCode === 'rental.vehiclenotavailable') {
              friendlyMsg = 'Veículo indisponível na estação para as datas selecionadas (frota esgotada ou não operada neste local). Por favor, escolha outro modelo da nossa frota.';
            }
            return NextResponse.json({
              error: friendlyMsg,
              code: 'VEHICLE_NOT_AVAILABLE',
              xrsErrorCode: errCode || 'rental.vehiclenotavailable',
            }, { status: 422 });
          }
          console.log(`[reservas] ✅ Pre-flight availability check aprovado para ${checkCategory} em ${checkPickupStation}`);
        } catch (pfErr: any) {
          console.warn('[reservas] ⚠️ Erro no pre-flight check (prosseguindo com cautela):', pfErr.message);
        }
      }

      // Validação server-side do cupom antes de qualquer cobrança na Cielo ou reserva no XRS
      let verifiedCoupon: ValidateCouponResult | null = null;
      let verifiedCouponData = couponData;
      const couponBaseBRL =
        Number(couponData?.baseRateBRL) ||
        Number(bookingData?.coupon?.baseRateNetBRL) ||
        Number(bookingData?.car?.standardBaseNetBRL) ||
        Number(bookingData?.car?.totalRateEstimateInBookingCurrency) ||
        Number(bookingData?.car?.totalRateEstimate) ||
        ((Number(paymentData?.amountInCents) || 0) / 100) ||
        0;
      const couponMarkupPct = Number(
        bookingData?.etoMarginPercent ??
        bookingData?.paymentSplit?.onlineMarkupPercent ??
        couponData?.appliedMarkupBefore ??
        bookingData?.coupon?.appliedMarkupBefore ??
        0
      );
      const isPremiumTariffForCoupon = isZeroExcessBooking(bookingData);
      if (couponData?.code) {
        verifiedCoupon = await validateCoupon({
          code: String(couponData.code).toUpperCase().trim(),
          customerEmail: customerData?.email,
          orderValue: couponBaseBRL,
          carCategory: checkCategory,
          stationCountry: bookingData?.stationCountry,
          pickupStation: checkPickupStation,
          baseRateBRL: couponBaseBRL,
          appliedMarkupPercent: couponMarkupPct,
          isPremiumTariff: isPremiumTariffForCoupon,
        });
        if (!verifiedCoupon.valid || !verifiedCoupon.eligible) {
          return NextResponse.json(
            { error: verifiedCoupon.benefitHeadline || verifiedCoupon.message || 'Cupom inválido ou não elegível para esta reserva.' },
            { status: 400 }
          );
        }
        if (verifiedCoupon.scope === 'INTERNATIONAL' && paymentData.method === 'BALCAO') {
          return NextResponse.json(
            { error: 'Cupons internacionais são válidos apenas para pagamento pré-pago online.' },
            { status: 400 }
          );
        }
        verifiedCouponData = {
          ...couponData,
          code: String(couponData.code).toUpperCase().trim(),
          scope: verifiedCoupon.scope,
          appliedPercent: verifiedCoupon.appliedPercent,
          discountBRL: verifiedCoupon.discountAmount || Number(couponData?.discountBRL) || 0,
          discountLocal: verifiedCoupon.discountLocal || Number(couponData?.discountLocal) || 0,
          baseRateBRL: couponBaseBRL,
          effectiveMarkupAfter: verifiedCoupon.effectiveMarkupAfter,
          isPremiumTariff: isPremiumTariffForCoupon,
          discountLabel: verifiedCoupon.discountLabel || couponData?.discountLabel,
        };
      }

      // 1. Iniciar transação CIELO baseada no paymentData.method
      let cieloLog = "Não enviou para Cielo";
      let pixData: any = null;
      let cieloPaymentStatus: number | null = null;

      // CRITICAL: força coerção explícita de boolean para isSandbox
      // Evita bugs onde raw SQL retorna tipo inesperado ou migration não rodou
      isSandboxMode = cieloConfig?.isSandbox === true;

      // Em produção, bloqueia probes de centavos (R$ 0,01 / R$ 1,12) em pagamentos online
      if ((paymentData.method === 'PIX' || paymentData.method === 'CREDIT') && !isSandboxMode && paymentData.amountInCents < MIN_ONLINE_PAYMENT_CENTS_PROD) {
        console.warn(`[reservas] ⛔ Valor online abaixo do piso bloqueado em produção: ${paymentData.amountInCents} centavos | IP: ${ip}`);
        return NextResponse.json({ error: 'Valor da transação abaixo do mínimo permitido.' }, { status: 400 });
      }
      
      const CIELO_API_URL = isSandboxMode
          ? "https://apisandbox.cieloecommerce.cielo.com.br/1/sales/"
          : "https://api.cieloecommerce.cielo.com.br/1/sales/";
          
      console.log(`[reservas] Modo: ${isSandboxMode ? '🧪 SANDBOX' : '🚀 PRODUÇÃO'} | URL: ${CIELO_API_URL} | MerchantId: ${cieloConfig?.merchantId?.substring(0,8)}...`);
          
      // .trim() defensivo: dados já salvos no banco podem ter espaço/quebra de linha
      // invisível de um copiar-colar antigo, o que a Cielo tolera em /1/card mas rejeita
      // com 401 em /1/sales — sintoma de "teste OK, pagamento real recusado".
      const cieloHeaders = {
         "Content-Type": "application/json",
         "MerchantId": String(cieloConfig?.merchantId || '').trim(),
         "MerchantKey": String(cieloConfig?.merchantKey || '').trim()
      };

      // Campos de identificação do lojista para 3DS 2.2 (Erros 605, 606, 607)
      const merchantName      = cieloConfig?.merchantName      || 'Europcar Brasil';
      const establishmentCode = cieloConfig?.establishmentCode || '';
      const mcc               = cieloConfig?.mcc               || '7512';

      let paymentApproved = false;
      // Preenchido no fluxo CREDIT — usado depois para decidir prepaidMode="PP" (cobrado
      // agora) e, se algum dia existir um fluxo de garantia sem captura, o nó meanOfPayment CC.
      let capturedCreditCard: { number: string; holderName: string; validity: string; cardIssuer: string; captured: boolean } | undefined;
      // PaymentId da Cielo (CREDIT) — guardado no registro local para permitir estorno (void) em caso de cancelamento.
      // (declarado fora do try para ser visível no catch — auto-void em caso de falha XRS)

      if (paymentData.method === 'PIX') {
         const cieloPixCustomer = buildCieloCustomer(customerData, 'PIX');
         if (cieloPixCustomer.error) {
             return NextResponse.json({ error: cieloPixCustomer.error }, { status: 400 });
         }
         const pixPayload = {
             "MerchantOrderId": merchantOrderId,
             // Campos de identificação do lojista — obrigatórios para 3DS 2.2 (Erros 605/606/607)
             ...(establishmentCode && { "EstablishmentCode": establishmentCode }),
             ...(merchantName      && { "MerchantName":      merchantName }),
             "MerchantCategoryCode": mcc,
             "Customer": cieloPixCustomer.customer,
             "Payment": { "Type": "Pix", "Amount": paymentData.amountInCents }
         };

         const resCielo = await fetch(CIELO_API_URL, {
             method: 'POST',
             headers: cieloHeaders,
             body: JSON.stringify(pixPayload)
         });
         
         const rawPixText = await resCielo.text();
         
         prisma.logCielo.create({
             data: {
                 endpoint: CIELO_API_URL,
                 payload: JSON.stringify(pixPayload),
                 response: rawPixText || `[Resposta Vazia] HTTP ${resCielo.status}`
             }
         }).catch(console.error);

         let cieloResponseJson: any = {};
         try {
             cieloResponseJson = rawPixText ? JSON.parse(rawPixText) : {};
         } catch (parseErr) {
             let msg = `Erro de Comunicação com a Cielo PIX (HTTP ${resCielo.status}).`;
             if (resCielo.status === 401) {
                 msg = "Erro 401 (Não Autorizado) na Cielo PIX. Verifique se o MerchantId e MerchantKey estão corretos. Se estiver usando chaves de Produção, o 'Modo Sandbox' deve estar DESMARCADO.";
             }
             await registerFailedTransaction({
               provider: 'Cielo',
               paymentMethod: 'PIX',
               amount: (paymentData?.amountInCents || 0) / 100,
               customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim(),
               customerEmail: customerData?.email,
               customerPhone: customerData?.telefone,
               merchantOrderId,
               httpStatus: resCielo.status,
               endpoint: CIELO_API_URL,
               rawPayload: { error: msg, rawPixText },
               returnCode: resCielo.status === 401 ? '401' : 'PARSE_ERROR',
               returnMessage: msg
             }).catch(console.error);
             throw new Error(msg);
         }
         
         if (!resCielo.ok || !cieloResponseJson.Payment || !cieloResponseJson.Payment.QrCodeString) {
             let errorMsg = cieloResponseJson.Payment?.ReturnMessage;
             if (!errorMsg && Array.isArray(cieloResponseJson) && cieloResponseJson[0]?.Message) {
                 errorMsg = cieloResponseJson.map((e: any) => e.Message).join(', ');
             }
             // Mapeamento CMS: se a Cielo retornar um ReturnCode conhecido, busca a mensagem
             // amigável em ContentBlock["reservation.error.<code>"] antes de cair no fallback técnico.
             const pixReturnCode = cieloResponseJson.Payment?.ReturnCode ?? (Array.isArray(cieloResponseJson) ? cieloResponseJson[0]?.Code : undefined);
             if (!errorMsg) {
                 // Sem shape reconhecido (nem Payment.ReturnMessage, nem array de erros) —
                 // repassa o corpo bruto retornado pela Cielo para diagnóstico, em vez de
                 // adivinhar a causa. Ver também /painel/logs (LogCielo) para o histórico completo.
                 errorMsg = `Código HTTP ${resCielo.status}. Resposta Cielo: ${rawPixText.slice(0, 300) || '[vazia]'}`;
             }
             await registerFailedTransaction({
               provider: 'Cielo',
               paymentMethod: 'PIX',
               amount: (paymentData?.amountInCents || 0) / 100,
               customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim(),
               customerEmail: customerData?.email,
               customerPhone: customerData?.telefone,
               merchantOrderId,
               paymentId: cieloResponseJson?.Payment?.PaymentId,
               httpStatus: resCielo.status,
               endpoint: CIELO_API_URL,
               rawPayload: cieloResponseJson || rawPixText,
               returnCode: pixReturnCode || `HTTP_${resCielo.status}`,
               returnMessage: errorMsg
             }).catch(console.error);
             errorMsg = await getReservationErrorMessage(pixReturnCode, errorMsg);
             throw new Error("Transação PIX Recusada: " + errorMsg);
         }

         cieloLog = "Sucesso PIX Cielo.";
         cieloPaymentStatus = Number(cieloResponseJson.Payment.Status ?? 12);
         pixData = {
            qrCodeBase64: cieloResponseJson.Payment.QrCodeBase64Image,
            qrCodeString: cieloResponseJson.Payment.QrCodeString,
            paymentId: cieloResponseJson.Payment.PaymentId
         };
         // PIX is not approved yet, reservation will be created later by status webhook/polling
      } else if (paymentData.method === 'CREDIT') {
         let validityFormatted = paymentData.creditCard.validity;
         if (validityFormatted.length === 5 && validityFormatted.includes('/')) {
             const [mm, yy] = validityFormatted.split('/');
             validityFormatted = `${mm}/20${yy}`;
         }

         const threeDsAuth = paymentData.creditCard?.threeDsAuth;
         const cardNumClean = paymentData.creditCard.number.replace(/\D/g, '');
         // SEGURANÇA: nunca loga o PAN completo — apenas os 4 últimos dígitos
         const cardMasked = `**** **** **** ${cardNumClean.slice(-4)}`;

         // Consulta BIN — identifica a bandeira real pelos 6 primeiros dígitos (mais
         // preciso que adivinhar pelo primeiro dígito, essencial para Elo x Master x Visa).
         const binInfo = await consultarBin(cardNumClean, cieloHeaders.MerchantId, cieloHeaders.MerchantKey, isSandboxMode);
         const brand = binInfo?.brand || guessBrandByFirstDigit(cardNumClean);
         const cardIssuer = binInfo?.cardIssuer || mapBrandToCardIssuer(brand);

         // Zero Auth — valida se o cartão é funcional ANTES de autorizar, evitando
         // processar uma reserva no XRS para um cartão que nem passa na validação básica.
         const zeroAuth = await zeroAuthCard(
           { number: cardNumClean, holder: paymentData.creditCard.name, expirationDate: validityFormatted, brand },
           cieloHeaders.MerchantId, cieloHeaders.MerchantKey, isSandboxMode
         );
         if (!zeroAuth.valid) {
           await registerFailedTransaction({
             provider: 'Cielo',
             cardBrand: brand,
             paymentMethod: 'CREDIT',
             amount: (paymentData?.amountInCents || 0) / 100,
             customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim(),
             customerEmail: customerData?.email,
             customerPhone: customerData?.telefone,
             merchantOrderId,
             endpoint: 'ZeroAuth',
             rawPayload: { zeroAuth, brand },
             returnCode: 'ZERO_AUTH',
             returnMessage: zeroAuth.message || 'Cartão inválido ou não autorizado pelo emissor.'
           }).catch(console.error);
           const msg = await getReservationErrorMessage('ZERO_AUTH', zeroAuth.message || 'Cartão inválido ou não autorizado pelo emissor.');
           throw new Error("Transação Recusada pela Operadora: " + msg);
         }

         const cieloPaymentNode: any = {
             "Type": "CreditCard",
             "Amount": paymentData.amountInCents,
             "Installments": Math.min(Math.max(paymentData.installments || 1, 1), 6),
             "Capture": true,
             "SoftDescriptor": "EUROPCAR",
             "CreditCard": {
                 "CardNumber": cardNumClean,
                 "Holder": paymentData.creditCard.name,
                 "ExpirationDate": validityFormatted,
                 "SecurityCode": paymentData.creditCard.cvv,
                 "Brand": brand
             }
         };

         // Adiciona nó 3DS quando autenticação foi realizada pelo script Braspag MPI
         if (threeDsAuth?.cavv && threeDsAuth?.eci) {
             cieloPaymentNode.ExternalAuthentication = {
                 Cavv: threeDsAuth.cavv,
                 Xid: threeDsAuth.xid,
                 Eci: threeDsAuth.eci,
                 Version: threeDsAuth.version || '2',
                 ReferenceID: threeDsAuth.referenceId || '',
             };
             console.log(`[Cielo] Cartão ${cardMasked} | 3DS ECI=${threeDsAuth.eci} | LiabilityShift=${['02','05','2','5'].includes(threeDsAuth.eci) ? 'SIM' : 'NÃO'}`);
         } else {
             console.warn(`[Cielo] Cartão ${cardMasked} | SEM 3DS — processando sem Liability Shift`);
         }

         const cieloCreditCustomer = buildCieloCustomer(customerData, 'CREDIT');
         const cieloPayload = {
             "MerchantOrderId": merchantOrderId,
             // Campos de identificação do lojista — obrigatórios para 3DS 2.2 (Erros 605/606/607)
             ...(establishmentCode && { "EstablishmentCode": establishmentCode }),
             ...(merchantName      && { "MerchantName":      merchantName }),
             "MerchantCategoryCode": mcc,
             "Customer": cieloCreditCustomer.customer,
             "Payment": cieloPaymentNode
         };

         // Log seguro: substitui CardNumber pelo valor mascarado
         const safePayload = JSON.parse(JSON.stringify(cieloPayload));
         safePayload.Payment.CreditCard.CardNumber = cardMasked;
         safePayload.Payment.CreditCard.SecurityCode = '***';

         const resCielo = await fetch(CIELO_API_URL, {
             method: 'POST',
             headers: cieloHeaders,
             body: JSON.stringify(cieloPayload)
         });
         
         const rawText = await resCielo.text();
         
         // Salva log no banco com dados mascarados
         prisma.logCielo.create({
             data: {
                 endpoint: CIELO_API_URL,
                 payload: JSON.stringify(safePayload),
                 response: rawText || `[Resposta Vazia] HTTP ${resCielo.status}`
             }
         }).catch(console.error);


         let cieloResponseJson: any = {};
         try {
             cieloResponseJson = rawText ? JSON.parse(rawText) : {};
         } catch (parseErr) {
             let msg = `Erro de Comunicação com a Cielo (HTTP ${resCielo.status}).`;
             if (resCielo.status === 401) {
                 msg = "Erro 401 (Não Autorizado) na Cielo. Verifique se o MerchantId e MerchantKey estão corretos. Se estiver usando chaves de Produção, verifique se o botão 'Modo Sandbox' está DESMARCADO no painel. Chaves reais não funcionam no Sandbox.";
             }
             await registerFailedTransaction({
               provider: 'Cielo',
               cardBrand: brand,
               paymentMethod: 'CREDIT',
               amount: (paymentData?.amountInCents || 0) / 100,
               customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim(),
               customerEmail: customerData?.email,
               customerPhone: customerData?.telefone,
               merchantOrderId,
               httpStatus: resCielo.status,
               endpoint: CIELO_API_URL,
               rawPayload: { error: msg, rawText },
               returnCode: resCielo.status === 401 ? '401' : 'PARSE_ERROR',
               returnMessage: msg
             }).catch(console.error);
             throw new Error(msg);
         }

         if (!resCielo.ok || (cieloResponseJson.Payment?.Status !== 1 && cieloResponseJson.Payment?.Status !== 2)) {
             let errorMsg = cieloResponseJson.Payment?.ReturnMessage;
             const returnCode = cieloResponseJson.Payment?.ReturnCode ?? (Array.isArray(cieloResponseJson) ? cieloResponseJson[0]?.Code : undefined);

             // Fallback técnico padrão — o mapeamento CMS (reservation.error.<code>) abaixo
             // tem prioridade quando o admin cadastrar uma mensagem para o código específico.
             if (returnCode === "002" || returnCode === "2") {
                 errorMsg = `A sua conta Cielo não está habilitada para processar esta bandeira de cartão (${brand}), ou o seu cadastro na Cielo ainda não foi ativado (Credenciais Inválidas - 002). Contate o suporte da Cielo.`;
             } else if (!errorMsg && Array.isArray(cieloResponseJson) && cieloResponseJson[0]?.Message) {
                 errorMsg = cieloResponseJson.map((e: any) => e.Message).join(', ');
             }
             if (!errorMsg) {
                 // Sem shape reconhecido (nem Payment.ReturnMessage, nem array de erros) —
                 // repassa o corpo bruto retornado pela Cielo para diagnóstico, em vez de
                 // adivinhar a causa. Ver também /painel/logs (LogCielo) para o histórico completo.
                 errorMsg = `Código HTTP ${resCielo.status}. Resposta Cielo: ${rawText.slice(0, 300) || '[vazia]'}`;
             }

             await registerFailedTransaction({
               provider: 'Cielo',
               cardBrand: brand,
               paymentMethod: 'CREDIT',
               amount: (paymentData?.amountInCents || 0) / 100,
               customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim(),
               customerEmail: customerData?.email,
               customerPhone: customerData?.telefone,
               merchantOrderId,
               paymentId: cieloResponseJson?.Payment?.PaymentId,
               httpStatus: resCielo.status,
               endpoint: CIELO_API_URL,
               rawPayload: safePayload ? { request: safePayload, response: cieloResponseJson || rawText } : (cieloResponseJson || rawText),
               returnCode: returnCode || `HTTP_${resCielo.status}`,
               returnMessage: errorMsg,
               fraudAnalysis: cieloResponseJson?.Payment?.FraudAnalysis
             }).catch(console.error);

             // CMS: reservation.error.<ReturnCode> — mensagem amigável editável pelo admin,
             // sem nomes fixos no código (ex: ReturnCode 129 = "Affiliation not found").
             errorMsg = await getReservationErrorMessage(returnCode, errorMsg);

             throw new Error("Transação Recusada pela Operadora: " + errorMsg);
         }

         cieloLog = "Sucesso Cartão Cielo: " + cieloResponseJson.Payment.ReturnMessage;
         cieloPaymentStatus = Number(cieloResponseJson.Payment.Status ?? 2);
         paymentApproved = true;
         // Cartão cobrado agora pela Cielo (Capture:true) → XRS recebe prepaidMode="PP".
         capturedCreditCard = { number: cardNumClean, holderName: paymentData.creditCard.name, validity: validityFormatted, cardIssuer, captured: true };
         // Guarda o PaymentId da Cielo — necessário para estornar (void) se a reserva for cancelada depois.
         cieloPaymentId = cieloResponseJson.Payment.PaymentId;
      } else if (paymentData.method === 'BALCAO' || paymentData.method === 'VOUCHER') {
         paymentApproved = true;
      }

      // 2. Chamar Europcar XRS bookReservation se o pagamento estiver aprovado (ou for Balcão/Voucher)
      let resNumber: string | null = null;
      let isOnRequest = false;
      let onRequestItems: any[] = [];
      let xrsStatusCode: string = 'S';
      let xrsWarnings: any[] = [];
      // NET (API) + markup aplicado, gravado na reserva para o relatório de comissões
      let pricingSnapshot: PricingSnapshot | null = null;
      let xrsNetExtracted: ExtractedXrsNetResult | null = null;
      // Regra on-line (ba) × balcão confirmada com o XML da reserva (só tarifas com paymentSplit — ETO)
      let paymentSplit: PaymentSplit | null = null;
      if (paymentApproved) {
        const car = bookingData.car || {};
        const pickupDate = bookingData.pickupDate;
        const returnDate = bookingData.returnDate;
        const pickupStation = bookingData.pickupStation;
        const returnStation = bookingData.returnStation || pickupStation;
        const contractID = bookingData.contractID || DEFAULT_POA_CID;
        const carCategory = car.carCategoryCode;
        let rateId = car.rateId;
        let productDataAttr = '';

        const xrsContractConfig = await getDynamicXRSContractConfig();
        const resolvedPoaIata = xrsContractConfig.poaIata || DEFAULT_POA_IATA;
        const isEtoBooking = contractID === '56935466' || contractID === '56935495' || (voucherData && voucherData.type === 'ETO');
        const isPoaBooking = !isEtoBooking;

        // Atributos de pagamento (prepaidMode/prepaidPercentage/prepaidAmount + meanOfPayment)
        // calculados uma vez e reaproveitados no getQuote (só o meanOfPayment importa lá,
        // para precificação de voucher) e no bookReservation final.
        const paymentAttrs = buildReservationPaymentAttrs({
          method: paymentData.method,
          captured: paymentData.method === 'PIX' || !!capturedCreditCard?.captured,
          amountBRL: (paymentData.amountInCents || 0) / 100,
          // Passa os dados do cartão para QUALQUER fluxo CREDIT (capturado ou não),
          // para que o paymentMapping envie o nó CC correto ao XRS.
          // Antes disso, a condição !capturedCreditCard?.captured excluía o cartão
          // exatamente quando captured=true, deixando o XRS sem meanOfPayment válido.
          creditCardGuarantee: (paymentData.method === 'CREDIT' && capturedCreditCard)
            ? { number: capturedCreditCard.number, holderName: capturedCreditCard.holderName, validity: capturedCreditCard.validity, cardIssuer: capturedCreditCard.cardIssuer }
            : undefined,
          voucherData: paymentData.method === 'VOUCHER' ? voucherData : undefined,
          contractID,
          carCategory,
          pickupDate,
          returnDate,
          pickupTime: bookingData.pickupTime || '1000',
          returnTime: bookingData.returnTime || '1000',
          station: pickupStation,
          country: bookingData.stationCountry || customerData.pais,
          duration: bookingData.duration || bookingData.car?.duration,
          merchantOrderId,
          iataNumber: isPoaBooking ? resolvedPoaIata : undefined,
        });

        // rateId vem do getMultipleRates (Step 2) e é válido para a sessão.
        // ⚠️ O refresh via getQuote foi removido — adicionava 10-20s ao fluxo,
        // causando timeout no cliente APÓS a Cielo já ter capturado o pagamento.
        // Resultado: cliente cobrado sem reserva. O rateId do Step 2 é suficiente.

        const contractAttr = contractID ? ` contractID="${escapeXml(contractID)}" type="C"` : '';

        // Build equipment XML — merge both sources into a Map to avoid duplicates.
        // bookingData.extras (Step 2 quick-add) and xrsEquipment (Step 3 detail selector)
        // can contain overlapping codes. We keep the highest qty per code.
        const equipmentMap = new Map<string, number>();
        // INTERIOR e PREMPLUS são seguros (não equipamentos) — confirmado pela Europcar (Antonio)
        const insuranceCodes = ['TPL','LDW','CDW','THW','SCDW','SPCDW','STHW','SPTHW','MEDIUM','PREMIUM','PREMPRE','PREMUP','RSA','APP','PAI','PEP','SLDW','WWI','SPAI','INTERIOR','PREMPLUS'];

        // Source 1: bookingData.extras (non-insurance codes only)
        const extras = bookingData.extras || {};
        Object.entries(extras).forEach(([code, qty]: any) => {
          if (!insuranceCodes.includes(code) && qty > 0) {
            equipmentMap.set(code, Math.max(equipmentMap.get(code) || 0, qty));
          }
        });

        // Source 2: xrsEquipment from Step 3 — overwrites/updates qty for same code
        if (Array.isArray(xrsEquipment)) {
          xrsEquipment.forEach((eq: any) => {
            if (eq.code && eq.qty > 0) {
              equipmentMap.set(eq.code, Math.max(equipmentMap.get(eq.code) || 0, eq.qty));
            }
          });
        }

        const equipmentXml = [...equipmentMap.entries()]
          .map(([code, qty]) => `\n          <equipment code="${escapeXml(code)}" qty="${escapeXml(qty)}"/>`)
          .join('');

        const extraKeys = Object.keys(extras).filter(k => extras[k] > 0);

        // Build insurance XML from extras map + xrsInsurances
        let insuranceXml = '';
        const selectedInsKeys = extraKeys.filter(k => insuranceCodes.includes(k));
        const allInsCodes = new Set<string>([
          ...selectedInsKeys,
          ...(Array.isArray(xrsInsurances) ? xrsInsurances.map((ins: any) => ins.code || ins).filter(Boolean) : []),
        ]);
        if (allInsCodes.size > 0) {
          insuranceXml = [...allInsCodes].map(code => `\n          <insurance code="${escapeXml(code)}"/>`).join('');
        }

        const { loyaltyProgramId, loyaltyId, flightNumber } = customerData;
        let loyaltyXml = '';
        if (loyaltyProgramId && loyaltyId) {
          loyaltyXml = `\n        <loyaltyProgram memberID="${escapeXml(loyaltyId)}" loyaltyID="${escapeXml(loyaltyProgramId)}"/>`;
        }

        const flightAttr = flightNumber
          ? ` flightNumber="${escapeXml(flightNumber.trim())}"`
          : '';

        const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="bookReservation">
    <serviceParameters>
      <reservation carCategory="${escapeXml(carCategory)}" rateId="${escapeXml(rateId)}"${paymentAttrs.prepaidAttrs}${paymentAttrs.iataAttr || ''}${contractAttr}${productDataAttr} chargesDetail="TRE" preferredLanguage="${escapeXml(bookingData.xrsLanguage || 'pt_BR')}" email="${escapeXml(customerData.email.trim())}"${flightAttr}>
        <checkout stationID="${escapeXml(pickupStation)}" date="${escapeXml(pickupDate)}" time="${escapeXml(bookingData.pickupTime || '1000')}"/>
        <checkin stationID="${escapeXml(returnStation)}" date="${escapeXml(returnDate)}" time="${escapeXml(bookingData.returnTime || '1000')}"/>
        <equipmentList>${equipmentXml}</equipmentList>${insuranceXml ? `\n        <insuranceList>${insuranceXml}\n        </insuranceList>` : ''}${paymentAttrs.meanOfPaymentXml}${loyaltyXml}
      </reservation>
      <driver countryOfResidence="BR"${bookingData.driverAge ? ` age="${escapeXml(String(bookingData.driverAge))}"` : ''}
              firstName="${escapeXml(customerData.nome.trim())}"
              lastName="${escapeXml(customerData.sobrenome.trim())}"
              title="MR"/>
    </serviceParameters>
  </serviceRequest>
</message>`;

        const xrsConfig = {
          callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
          password: process.env.XRS_PASSWORD || 'DEMO',
          action: 'bookReservation',
          sourceFile: 'reservas/route.ts'
        };

        const xrsResponse = await callXRS(xmlRequest, xrsConfig);
        const bookResNode = xrsResponse?.message?.serviceResponse?.reservation || xrsResponse?.serviceResponse?.reservation;
        resNumber = bookResNode?.$?.resNumber || null;

        if (!resNumber) {
          // Extrair mensagem de erro real retornada pelo XRS para diagnóstico
          const errNode = xrsResponse?.message?.serviceResponse?.errors
            || xrsResponse?.message?.errors
            || xrsResponse?.serviceResponse?.errors
            || xrsResponse?.errors;
          const errArr  = errNode ? (Array.isArray(errNode.error) ? errNode.error : [errNode.error]).filter(Boolean) : [];
          const xrsMsg  = errArr.map((e: any) => {
            const a = e.$ || e;
            return [a.errorCode, a.description || a.text || a.message].filter(Boolean).join(': ');
          }).join(' | ');
          const xrsStatusMsg = bookResNode?.$?.statusCode
            ? `XRS statusCode=${bookResNode.$.statusCode}`
            : '';
          const detail = [xrsMsg, xrsStatusMsg].filter(Boolean).join(' | ');
          const firstErrCode = errArr?.[0]?.$?.errorCode || errArr?.[0]?.errorCode || bookResNode?.$?.statusCode || 'XRS_BOOK_FAIL';

          await registerFailedTransaction({
            provider: 'Europcar XRS',
            paymentMethod: paymentData?.method || 'UNKNOWN',
            amount: (paymentData?.amountInCents || 0) / 100,
            customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim(),
            customerEmail: customerData?.email,
            customerPhone: customerData?.telefone,
            merchantOrderId,
            paymentId: cieloPaymentId,
            endpoint: 'XRS bookReservation',
            rawPayload: xrsResponse,
            returnCode: firstErrCode,
            returnMessage: detail || 'Europcar não retornou número de reserva.'
          }).catch(console.error);

          throw new Error(`Europcar não retornou número de reserva.${detail ? ' Motivo: ' + detail : ' Verifique os logs XRS.'}`);
        }

        xrsStatusCode = bookResNode?.$?.statusCode || 'S';
        isOnRequest = xrsStatusCode === 'R';
        if (isOnRequest) {
          const raw = bookResNode?.onRequestItemList?.onRequestItem;
          if (Array.isArray(raw)) {
            onRequestItems = raw.map((i: any) => i.$ || i);
          } else if (raw) {
            onRequestItems = [raw.$ || raw];
          }

          // O status on-request (badge LIMITED) NÃO é persistido no banco: a busca de veículos
          // consulta a XRS a cada pesquisa e usa apenas o statusCode retornado.
        }

        // ── Extrai cotação real e avisos (ex: rateIDNotApplied) do bookReservation ──
        const quoteNode = bookResNode?.quote?.$ || bookResNode?.quote;
        const rawWarnings = xrsResponse?.message?.serviceResponse?.warningList?.warning
          || xrsResponse?.serviceResponse?.warningList?.warning
          || bookResNode?.warningList?.warning;
        xrsWarnings = Array.isArray(rawWarnings)
          ? rawWarnings.map((w: any) => w.$ || w)
          : rawWarnings ? [rawWarnings.$ || rawWarnings] : [];

        const hasRateNotApplied = xrsWarnings.some((w: any) =>
          (w?.warningDesc || '').toLowerCase().includes('rateidnotapplied') ||
          (w?.warningCode || '').toLowerCase().includes('rateidnotapplied')
        );

        if (hasRateNotApplied) {
          console.warn(`[reservas] ⚠️ XRS retornou aviso xrs.rateIDNotApplied para reserva ${resNumber}. A tarifa foi recalculada pelo Greenway.`);
        }

        if (quoteNode) {
          const xrsTotalRateBRL = parseFloat(quoteNode.totalRateEstimateInBookingCurrency || quoteNode.totalRateEstimate || '0');
          const xrsTotalRateOrig = parseFloat(quoteNode.totalRateEstimate || '0');

          if (xrsTotalRateBRL > 0) {
            console.log(`[reservas] ℹ️ Cotação confirmada pelo Greenway para ${resNumber}: totalRate=${xrsTotalRateOrig}, totalRateBRL=${xrsTotalRateBRL}`);
            if (!bookingData.car) bookingData.car = {};
            bookingData.car.totalRateEstimate = String(quoteNode.totalRateEstimate || xrsTotalRateOrig);
            bookingData.car.totalRateEstimateInBookingCurrency = String(quoteNode.totalRateEstimateInBookingCurrency || xrsTotalRateBRL);
            if (quoteNode.basePrice) bookingData.car.basePrice = String(quoteNode.basePrice);
            if (quoteNode.currency) bookingData.car.currency = String(quoteNode.currency);
            if (quoteNode.bookingCurrency) bookingData.car.bookingCurrency = String(quoteNode.bookingCurrency);

            // Registra o NET capturado da API e o markup vigente (não pode impedir a reserva)
            try {
              const targetCountry = bookingData.stationCountry || customerData.pais;
              const markupPct = isEtoContract(contractID) ? await readEtoMarkupPercent(contractID, targetCountry) : 0;
              pricingSnapshot = buildPricingSnapshot({ quoteNode, contractID, markupPercent: markupPct });
            } catch (snapErr: any) {
              console.warn(`[reservas] Falha ao registrar NET/markup de ${resNumber}:`, snapErr?.message);
            }

            // Snapshot imutável XRS NET oficial (xrsBasePrice / totalRateEstimate / câmbio / breakdown completo)
            try {
              xrsNetExtracted = extractXrsNetFromReservationNode(bookResNode, 'BOOK_XRS');
            } catch (xrsNetErr: any) {
              console.warn(`[reservas] Falha ao extrair xrsNet de ${resNumber}:`, xrsNetErr?.message);
            }

            // Para BALCÃO (POA): o valor total registrado deve ser exatamente
            // a tarifa confirmada pelo Greenway + opcionais selecionados
            if (paymentData.method === 'BALCAO') {
              const bookingDays = calculateRentalDays({
                pickupDate: bookingData.pickupDate,
                pickupTime: bookingData.pickupTime || '1000',
                returnDate: bookingData.returnDate,
                returnTime: bookingData.returnTime || '1000',
                station: bookingData.pickupStation,
                country: bookingData.stationCountry || bookingData.driverCountry || customerData.pais,
                apiDuration: bookingData.duration || bookingData.car?.duration,
              });
              const confirmedInsBRL = (Array.isArray(xrsInsurances) ? xrsInsurances : [])
                .reduce((s: number, ins: any) => s + parseFloat(ins.priceBRL || 0), 0);
              const confirmedEquipBRL = (Array.isArray(xrsEquipment) ? xrsEquipment : [])
                .reduce((s: number, eq: any) => {
                  const t = parseFloat(eq.totalBRL || 0);
                  const d = parseFloat(eq.priceBRL || 0);
                  return s + (t > 0 ? t : d * bookingDays) * (eq.qty || 1);
                }, 0);

              const extrasSumBRL = confirmedInsBRL + confirmedEquipBRL;
              // ⚠️ A cotação do XRS (quoteNode.totalRateEstimate) retornada no bookReservation
              // já é o total consolidado da reserva quando opcionais foram incluídos no request.
              // NUNCA somar os extras se xrsTotalRateBRL já os inclui (xrsTotalRateBRL >= extrasSumBRL).
              const fullBalcaoBRL = (xrsTotalRateBRL >= extrasSumBRL || extrasSumBRL === 0)
                ? xrsTotalRateBRL
                : (xrsTotalRateBRL + extrasSumBRL);

              const poaDiscountBRL =
                verifiedCoupon?.eligible && verifiedCoupon.scope === 'NATIONAL' && verifiedCoupon.discountAmount > 0
                  ? verifiedCoupon.discountAmount
                  : 0;
              const finalBalcaoBRL = Math.max(0, Math.round((fullBalcaoBRL - poaDiscountBRL) * 100) / 100);

              paymentData.amountInCents = Math.round(finalBalcaoBRL * 100);
              console.log(`[reservas] 💰 Valor Balcão sincronizado com cotação real do GW: R$ ${finalBalcaoBRL.toFixed(2)} (${paymentData.amountInCents} centavos)`);
            }
          }
        }

        // ── Regra de pagamento on-line (ba) × balcão — confere a reserva real ──
        // Nunca impede a reserva: em caso de erro fica o split da cotação (ou nenhum).
        try {
          paymentSplit = resolveBookedPaymentSplit({
            bookResNode,
            bookingData,
            resNumber,
            chargedBRL: (paymentData.amountInCents || 0) / 100,
            paymentMethod: paymentData.method,
          });
        } catch (splitErr: any) {
          console.warn(`[reservas] Falha ao conferir o split on-line × balcão de ${resNumber}:`, splitErr?.message);
          paymentSplit = bookingData?.paymentSplit || null;
        }

        if (resNumber) {
          try {
            const dFirstName = customerData.nome.trim();
            const dLastName = customerData.sobrenome.trim();
            const dEmail = customerData.email.trim();
            const dPhone = customerData.telefone || '';
            const driverDoc = normalizeDriverDocument(customerData);
            const dCountry = customerData.paisEmissao || bookingData?.driverCountry || bookingData?.country || 'BR';
            const legalIdListXml = driverDoc.xrsDocNumber
              ? `
        <legalIdList>
          <legalId idTy="P" docNumber="${escapeXml(driverDoc.xrsDocNumber)}" country="${escapeXml(dCountry)}"/>
        </legalIdList>`
              : '';

            // Build licenseList XML if CNH data is available
            let licenseListXml = '';
            if (customerData.cnhNumero || customerData.cnhValidade) {
              let expirationDate = '';
              if (customerData.cnhValidade) {
                const parts = customerData.cnhValidade.replace(/\D/g, '/').split('/');
                if (parts.length === 2) {
                  const [mm, yyyy] = parts;
                  const year = yyyy.length === 2 ? `20${yyyy}` : yyyy;
                  expirationDate = `${year}${mm.padStart(2, '0')}01`;
                }
              }
              licenseListXml = `
        <licenseList>
          <license licenseNumber="${escapeXml(customerData.cnhNumero || '')}"${expirationDate ? ` expirationDate="${escapeXml(expirationDate)}"` : ''}${customerData.cnhCidade ? ` cityOfIssuance="${escapeXml(customerData.cnhCidade)}"` : ''} countryOfIssuance="${escapeXml(dCountry)}"/>
        </licenseList>`;
            }

            const createDriverXml = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="createDriver">
    <serviceParameters>
      <reservation resNumber="${escapeXml(resNumber)}"/>
      <driver isoLanguage="pt_BR" firstName="${escapeXml(dFirstName)}" lastName="${escapeXml(dLastName)}" title="MR">
        <addressList>
          <address addressType="P" addressKind="D" addressCountry="${escapeXml(dCountry)}">
            <emails>
              <email emailAddress="${escapeXml(dEmail)}" type="M"/>
            </emails>
            <phones>
              <phone phoneNumber="${escapeXml(dPhone)}" phoneType="M"/>
            </phones>
          </address>
        </addressList>${legalIdListXml}${licenseListXml}
      </driver>
    </serviceParameters>
  </serviceRequest>
</message>`;

            await callXRS(createDriverXml, {
              callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
              password: process.env.XRS_PASSWORD || 'DEMO',
              action: 'createDriver',
              sourceFile: 'reservas/route.ts'
            });
            console.log(`[reservas] createDriver enviado com sucesso para a reserva ${resNumber}`);
          } catch (driverErr: any) {
            console.error(`[reservas] Erro ao criar driver para ${resNumber}:`, driverErr.message);
          }
        }

        // ── createVoucher: registra split ETO ou EXO no GreenWay ──────────────
        // Fluxo em 2 etapas: bookReservation (prepaidMode=NP) → createVoucher
        // Rafael: "VCH must have the complete data: ETO, EXO, etc."
        //
        // Dispara para:
        //   - Pagamentos online (CREDIT capturado / PIX) em QUALQUER contrato
        //   - Voucher manual EXO
        // ── createVoucher: registra split ETO ou EXO no GreenWay ──────────────
        // Fluxo em 2 etapas: bookReservation (prepaidMode=NP) → createVoucher
        // Rafael: "VCH must have the complete data: ETO, EXO, etc."
        //
        // ── createVoucher: registra voucher no GreenWay apenas quando for faturamento pré-pago da agência ──
        // ⚠️ ATENÇÃO: Toda reserva POA é SEMPRE pagamento no destino (prepaidMode="NP").
        // O IATANumber já foi enviado diretamente no nó <reservation> do bookReservation acima.
        // NUNCA chamar createVoucher para reservas POA/balcão, pois o createVoucher cria um voucher
        // de agência (EXO) no GreenWay, transformando a reserva em pré-paga em vez de pagamento no destino!
        const isPrepaidOnline = paymentData.method === 'PIX' || (paymentData.method === 'CREDIT' && !!capturedCreditCard?.captured);
        const isPoa = isPoaBooking || contractID === DEFAULT_POA_CID || contractID === '55138134' || bookingData.tariffType === 'POA' || paymentData.method === 'BALCAO';
        const isOnlineEXO = isPrepaidOnline && !isEtoBooking && !isPoa;
        const isManualEXO = paymentData.method === 'VOUCHER' && voucherData?.type === 'EXO';

        if (resNumber && (isOnlineEXO || isManualEXO)) {
          try {
            // Usa cotação oficial confirmada pelo XRS bookReservation como prioridade máxima
            const quoteNode = bookResNode?.quote?.$ || bookResNode?.quote;
            const confirmedCurrency = quoteNode?.currency || quoteNode?.bookingCurrency || car.bookingCurrencyOfTotalRateEstimate || car.currency || 'EUR';
            const confirmedTotal = quoteNode?.totalRateEstimate || quoteNode?.totalRateEstimateInBookingCurrency || car.totalRateEstimate || car.totalRateEstimateInBookingCurrency || car.total || '0';
            const parsedNum = parseFloat(confirmedTotal);
            const voucherAmount = !isNaN(parsedNum) && parsedNum > 0 ? parsedNum.toFixed(2) : '0.00';
            const voucherCurrency = confirmedCurrency;

            let vData: any;
            if (isManualEXO) {
              vData = voucherData;
            } else {
              // Outros EXO online pré-pagos: Europcar Brasil como agência IATA
              vData = { type: 'EXO', iataNumber: xrsContractConfig.exoIata || resolvedPoaIata, id: resNumber };
            }

            const createVoucherXml = buildCreateVoucherXml(
              resNumber,
              vData,
              voucherAmount,
              voucherCurrency,
              carCategory,
              pickupDate,
              returnDate,
              bookingData.pickupTime || '1000',
              bookingData.returnTime || '1000',
              bookingData.duration,
              pickupStation,
              bookingData.stationCountry || customerData.pais,
            );

            const voucherRes = await callXRS(createVoucherXml, {
              callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
              password: process.env.XRS_PASSWORD || 'DEMO',
              action: 'createVoucher',
              sourceFile: 'reservas/route.ts'
            });
            const voucherErrors = getXRSErrors(voucherRes);
            if (voucherErrors) {
              console.error(`[reservas] ⚠️ GW recusou createVoucher (${vData.type}, IATA ${vData.iataNumber || '-'}) para ${resNumber}:`, JSON.stringify(voucherErrors));
            } else {
              console.log(`[reservas] createVoucher (${vData.type}, IATA ${vData.iataNumber || '-'}, valor ${voucherCurrency} ${voucherAmount}) aceito pelo GW para a reserva ${resNumber}`);
            }
          } catch (voucherErr: any) {
            // createVoucher falhar NÃO deve abortar a reserva — o resNumber já existe.
            // Log para diagnóstico e acompanhamento manual pelo admin.
            console.error(`[reservas] ⚠️ Erro ao criar voucher para ${resNumber}:`, voucherErr.message);
          }
        }

      }

      // 3. Salvar no Banco de Dados local (somente se houve resNumber real do XRS ou QR Code PIX válido)
      if (!paymentApproved && paymentData.method !== 'PIX') {
        throw new Error('Pagamento não aprovado para prosseguir com a reserva.');
      }
      if (paymentData.method !== 'PIX' && !resNumber) {
        throw new Error('Reserva não confirmada pelo sistema Europcar XRS.');
      }
      if (paymentData.method === 'PIX' && !pixData?.qrCodeString) {
        throw new Error('QR Code PIX não gerado pela operadora.');
      }
      const { creditCard: _cc, cvv: _cvv, cardNumber: _cn, ...safeCustomerData } = customerData as any;
      const cardLastFour = paymentData.creditCard?.number
        ? '**** **** **** ' + String(paymentData.creditCard.number.replace(/\D/g, '')).slice(-4)
        : undefined;

      let finalResNumber = resNumber;
      let finalMerchantOrderId = merchantOrderId;
      try {
        await ensureXrsNetColumns().catch(() => {});
        const localRes = await prisma.localReservation.create({
           data: {
              resNumber: resNumber,
              merchantOrderId,
              amountInCents: paymentData.amountInCents || 0,
              status: paymentData.method === 'PIX' ? 'PENDING_PIX' : (isOnRequest ? 'ON_REQUEST' : (paymentData.method === 'BALCAO' ? 'CONFIRMED_NON_PREPAID' : 'CONFIRMED_PREPAID')),
              operationalStatus: xrsStatusCode || (isOnRequest ? 'R' : 'S'),
              ...(xrsNetExtracted ? toPrismaXrsNetData(xrsNetExtracted) : {}),
              customerData: JSON.stringify({
                ...safeCustomerData,      // sem creditCard, cvv, cardNumber
                booking: bookingData,
                xrsInsurances: Array.isArray(xrsInsurances) ? xrsInsurances : [],
                xrsEquipment:  Array.isArray(xrsEquipment)  ? xrsEquipment  : [],
                paymentId: pixData?.paymentId || cieloPaymentId,
                // Metadados de pagamento — usados pelo painel admin para exibição
                // NÃO afeta lógica de cobrança (estrutura de pagamento inalterada)
                paymentMethod: paymentData.method,  // 'PIX' | 'CREDIT' | 'BALCAO' | 'VOUCHER'
                cieloPaymentId: pixData?.paymentId || cieloPaymentId || null,
                cieloPaymentStatus,
                isSandbox: isSandboxMode,
                systemLogOrigem: logOrigem,
                ...(cardLastFour && { cardLastFour }), // apenas **** **** **** 1234
                // Split de pagamento XRS (payerList) — auditoria do que foi cobrado online
                ...(bookingData?.payerSplit && { payerSplit: bookingData.payerSplit }),
                // Cupom de desconto aplicado
                ...(verifiedCouponData && { couponData: verifiedCouponData }),
                ...(() => {
                  const effectiveSellerId = sellerLink ? sellerLink.sellerId : (sellerActor?.isSeller ? sellerActor.id : null);
                  return effectiveSellerId
                    ? {
                        sellerData: {
                          sellerId: effectiveSellerId,
                          paymentLinkToken: sellerLink ? sellerLink.token : undefined,
                        },
                      }
                    : {};
                })(),
                ...(pricingSnapshot && { pricingSnapshot }),
                ...(paymentSplit && { paymentSplit }),
                ...(xrsWarnings.length > 0 && { xrsWarnings }),
              })
           }
        });
        finalResNumber = localRes.resNumber;
        finalMerchantOrderId = localRes.merchantOrderId;

        recordReservationEvent({
          reservation: localRes,
          eventType: paymentData.method === 'PIX' ? 'PIX_GERADO' : 'EMITIDA',
          source: 'CHECKOUT',
          newStatus: localRes.status,
          newOpStatus: localRes.operationalStatus,
          eventKey: `emit:${localRes.id}`,
          reason: paymentData.method === 'PIX' ? 'Reserva iniciada com PIX pendente' : 'Reserva emitida no checkout',
        }).catch(() => {});

         // Vincula a venda ao vendedor (link do cliente ou venda direta do vendedor logado)
         await registerSellerSale({ link: sellerLink, actor: sellerActor, resNumber: localRes.resNumber, merchantOrderId: localRes.merchantOrderId, paymentMethod: paymentData.method, amountInCents: paymentData.amountInCents || 0, bookingData, customerData });

         // Registra uso do cupom e auditoria após reserva salva
         if (verifiedCoupon?.eligible && verifiedCouponData?.code) {
           try {
             const paidOrTotalOrderValue = Math.max(
               couponBaseBRL,
               (Number(paymentData?.amountInCents) || 0) / 100
             );
             const applyResult = await applyCoupon({
               code: verifiedCouponData.code,
               customerEmail: customerData?.email || '',
               customerName: `${customerData?.nome || ''} ${customerData?.sobrenome || ''}`.trim() || undefined,
               reservationId: localRes.id,
               resNumber: localRes.resNumber || undefined,
               orderValue: paidOrTotalOrderValue,
               carCategory: checkCategory,
               scope: verifiedCoupon.scope,
               stationCountry: bookingData?.stationCountry,
               pickupStation: checkPickupStation,
               baseRateBRL: couponBaseBRL,
               appliedMarkupPercent: couponMarkupPct,
               isPremiumTariff: isPremiumTariffForCoupon,
               discountAmountOverride: Number(verifiedCouponData.discountBRL) || verifiedCoupon.discountAmount,
               skipRevalidation: true,
             });
             console.log(
               `[reservas] 🎟️ applyCoupon(${verifiedCouponData.code}, res=${localRes.resNumber}): usageId=${applyResult.usageId || 'none'} commissionId=${applyResult.commissionId || 'none'} err=${applyResult.errorCode || 'none'}`
             );
           } catch (couponLogErr: any) {
             console.warn('[reservas] Falha ao registrar uso do cupom (reserva mantida):', couponLogErr?.message);
           }
         }
      } catch (dbSaveErr: any) {
        // DB save failed — for BALCÃO, we still confirm with local ID
        // PIX/CREDIT would already have been charged, so log and continue
        console.error('DB save failed:', dbSaveErr.message);
        if (paymentData.method !== 'BALCAO') {
          throw new Error('Pagamento processado mas falha ao salvar reserva: ' + dbSaveErr.message);
        }
        // BALCÃO: use in-memory generated resNumber
      }

      // 4. Send Email Confirmation
      if (finalResNumber && paymentData.method !== 'PIX') {
        // Send HTML confirmation email with booking details
        try {
          // Mesmo objeto que foi gravado em LocalReservation.customerData: a montagem das listas
          // de proteções (franquias) e acessórios fica centralizada em reservationEmailVars.
          const emailCustomerData = {
            ...safeCustomerData,
            booking: bookingData,
            xrsInsurances: Array.isArray(xrsInsurances) ? xrsInsurances : [],
            xrsEquipment: Array.isArray(xrsEquipment) ? xrsEquipment : [],
            paymentMethod: paymentData.method,
            ...(verifiedCouponData && { couponData: verifiedCouponData }),
            ...(paymentSplit && { paymentSplit }),
          };

          // On-request → RESERVA_SOB_SOLICITACAO; BALCÃO ou pré-pago → RESERVA_SUCESSO
          // (com fallback hardcoded se o template/provedor falhar)
          const { sendReservationConfirmationEmail } = await import('@/lib/email/sendReservationConfirmationEmail');
          const emailOk = await sendReservationConfirmationEmail({
            customerData: emailCustomerData,
            resNumber: finalResNumber,
            amountInCents: paymentData.amountInCents,
            paymentMethod: paymentData.method,
            isOnRequest,
            extraVars: {
              ITENS_SOB_CONSULTA: onRequestItems.map((i: any) => i.description || i.code).join(', ') || '',
            },
            source: 'reservas',
          });
          console.log(`[reservas] Email de confirmação isOnRequest=${isOnRequest} enviado=`, emailOk);
        } catch (emailErr) {
          console.error('[reservas] Error sending booking confirmation:', emailErr);
        }

        // WhatsApp: disparo para o cliente + números internos (fire-and-forget)
        // Usa RESERVA_BALCAO para pagamento no balcão (loja) e RESERVA_SUCESSO para pré-pagos
        import('@/lib/whatsapp/whatsappService').then(({ sendWhatsappTrigger }) => {
          // On-request usa trigger diferente
          const waTrigger = isOnRequest ? 'RESERVA_SOB_SOLICITACAO' : (paymentData.method === 'BALCAO' ? 'RESERVA_BALCAO' : 'RESERVA_SUCESSO');
          sendWhatsappTrigger(
            waTrigger,
            {
              NOME: customerData.nome || '',
              SOBRENOME: customerData.sobrenome || '',
              NUMERO_RESERVA: finalResNumber || '',
              TELEFONE_CLIENTE: customerData.telefone || '',
              CARRO: bookingData.car?.carCategorySample || bookingData.selectedCarName || bookingData.car?.carCategoryName || bookingData.car?.name || '',
              DATA_RETIRADA: bookingData.pickupDate || '',
              DATA_DEVOLUCAO: bookingData.returnDate || '',
              LOCAL_RETIRADA: bookingData.pickupStation || '',
              LOCAL_DEVOLUCAO: bookingData.returnStation || bookingData.pickupStation || '',
              VALOR_TOTAL: paymentData.amountInCents ? `R$ ${(paymentData.amountInCents / 100).toFixed(2).replace('.', ',')}` : '',
              FORMA_PAGAMENTO: paymentData.method || '',
            },
            customerData.telefone || undefined,
          );
        }).catch(err => console.error('[reservas] WhatsApp trigger falhou:', err));
      }

      // 5. Auto-criação de conta para clientes sem login (guest checkout)
      // Cria uma conta se o e-mail informado ainda não existe no banco e envia a senha.
      // Roda SEMPRE depois do e-mail de confirmação (o cliente recebe a reserva primeiro).
      // PIX: a conta é criada somente quando o pagamento é confirmado (pix-status / cron sync-pix),
      // porque aqui a reserva ainda não está confirmada.
      // Nunca bloqueia a reserva — erros são apenas logados.
      let accountCreated = false;
      if (paymentData.method !== 'PIX' && customerData.email?.trim()) {
        accountCreated = await ensureGuestAccountAndWelcome({
          customerData,
          resNumber: finalResNumber,
        });
      }

      // 6. Infraestrutura Enterprise de Tracking & Atribuição (100% fail-safe / não bloqueante)
      let conversionToken: string | undefined;
      try {
        const reqConsent = parseConsentFromCookieHeader(request.headers.get('cookie'));
        const reqAttribution = extractAttributionFromRequest(request.headers, customerData?.trackingAttribution || null);
        const sessionIdForAttr = customerData?.journeySessionId || null;

        if (sessionIdForAttr) {
          await upsertTrackingAttribution({
            sessionId: sessionIdForAttr,
            merchantOrderId: finalMerchantOrderId,
            resNumber: finalResNumber || null,
            attribution: reqAttribution,
            consent: reqConsent,
          });
        }

        if (finalResNumber && paymentData.method !== 'PIX') {
          conversionToken = signConversionToken({
            resNumber: finalResNumber,
            merchantOrderId: finalMerchantOrderId,
          });

          await dispatchReservationOutcome({
            resNumber: finalResNumber,
            merchantOrderId: finalMerchantOrderId,
            sessionId: sessionIdForAttr,
            paymentMethod: paymentData.method,
            cieloPaymentStatus,
            reservationStatus: isOnRequest ? 'ON_REQUEST' : (paymentData.method === 'BALCAO' ? 'CONFIRMED_NON_PREPAID' : 'CONFIRMED_PREPAID'),
            operationalStatus: xrsStatusCode || (isOnRequest ? 'R' : 'S'),
            amountInCents: paymentData.amountInCents || 0,
            isSandbox: isSandboxMode,
            bookingData,
            customerData: {
              ...customerData,
              trackingConsent: reqConsent,
              trackingAttribution: reqAttribution,
            },
            paymentSplit,
            consent: reqConsent,
            attribution: reqAttribution,
            clientIpAddress: ip !== 'Desconhecido' ? ip : undefined,
            clientUserAgent: request.headers.get('user-agent') || undefined,
          });
        } else if (paymentData.method === 'PIX' && sessionIdForAttr) {
          // Persistimos consentimento/atribuição dentro do customerData? Não altera o fluxo — usamos TrackingAttribution por merchantOrderId
          await upsertTrackingAttribution({
            sessionId: sessionIdForAttr,
            merchantOrderId: finalMerchantOrderId,
            attribution: reqAttribution,
            consent: reqConsent,
          });
        }
      } catch (trackErr: any) {
        console.warn('[reservas] Erro isolado de tracking (reserva preservada):', trackErr?.message);
      }

      return NextResponse.json({
         success: true,
         resNumber: finalResNumber,
         merchantOrderId: finalMerchantOrderId,
         pixData,
         onRequest: isOnRequest,
         onRequestItems,
         accountCreated,
         ...(conversionToken && { conversionToken }),
         ...(paymentSplit && { paymentSplit }),
         cieloLog: `${cieloLog} | ${logOrigem}`
      });

   } catch (error: any) {
      console.error(error);

      // ── AUTO-VOID: se a Cielo já cobrou mas o XRS falhou, estorna automaticamente ──
      // Evita que o cliente pague sem ter reserva criada.
      if (cieloPaymentId && cieloConfig?.merchantId && cieloConfig?.merchantKey) {
        try {
          console.warn(`[reservas] XRS falhou após cobrança Cielo (${cieloPaymentId}) — iniciando void automático.`);
          const voidResult = await voidCieloPayment(
            cieloPaymentId,
            cieloConfig.merchantId,
            cieloConfig.merchantKey,
            isSandboxMode
          );
          if (voidResult.voided) {
            console.log(`[reservas] ✅ Void automático bem-sucedido: PaymentId ${cieloPaymentId}`);
            error.message = error.message + ` | Cobrança estornada automaticamente (PaymentId: ${cieloPaymentId}).`;
          } else {
            console.error(`[reservas] ❌ Void automático FALHOU: ${voidResult.message} — PaymentId ${cieloPaymentId} precisa de estorno manual!`);
            error.message = error.message + ` | ATENÇÃO: estorno automático falhou — PaymentId ${cieloPaymentId} precisa ser estornado manualmente na Cielo.`;
          }
        } catch (voidErr: any) {
          console.error(`[reservas] ❌ Exceção no void automático — PaymentId ${cieloPaymentId} precisa de estorno manual:`, voidErr.message);
          error.message = error.message + ` | ATENÇÃO: estorno automático falhou — PaymentId ${cieloPaymentId} precisa ser estornado manualmente na Cielo.`;
        }
      }

      // Trigger Falha Pagamento — envia para QUALQUER erro no processamento
      if (customerEmail) {
        try {
           import('@/lib/emailService').then(({ sendTransactionalEmail }) => {
              sendTransactionalEmail(customerEmail, 'FALHA_PAGAMENTO', {
                NOME: customerName,
                NUMERO_RESERVA: '',
                ERRO: (error.message || 'Erro desconhecido').slice(0, 200)
              }).catch(console.error);
           });
        } catch(e){}
      }
      return NextResponse.json({ error: 'Erro ao processar reserva: ' + error.message }, { status: 500 });
   }
}

export async function GET(request: Request) {
  if (!(await checkAdmin())) {
     return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  const { searchParams } = new URL(request.url);
  const resNumber = searchParams.get('resNumber');

  if (!resNumber) {
     return NextResponse.json({ error: 'resNumber is required' }, { status: 400 });
  }

  try {
     const reservaLocal = await prisma.localReservation.findUnique({
         where: { resNumber }
     });

     if (!reservaLocal) {
         return NextResponse.json({ error: 'Reserva não encontrada no banco local' }, { status: 404 });
     }

     return NextResponse.json(reservaLocal);
  } catch (error: any) {
     return NextResponse.json({ error: 'Erro ao buscar reserva local' }, { status: 500 });
  }
}
