import { callXRS, DEFAULT_POA_CID, DEFAULT_POA_IATA, getDynamicXRSContractConfig, getXRSErrors } from '@/lib/europcar/xrsClient';
import { buildReservationPaymentAttrs, buildCreateVoucherXml, CID_TO_BA } from '@/lib/europcar/paymentMapping';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { parsePayerList } from '@/lib/europcar/parsePayerList';
import { buildPricingSnapshot, readEtoMarkupPercent, isEtoContract, type PricingSnapshot } from '@/lib/commissions/pricingSnapshot';
import { extractXrsNetFromReservationNode, toPrismaXrsNetData } from '@/lib/commissions/xrsNetExtractor';
import { resolveBookedPaymentSplit } from '@/lib/europcar/paymentSplitBooking';
import { normalizeDriverDocument } from '@/lib/europcar/driverDocument';

export interface BookXRSParams {
  bookingData: any;
  customerData: any;
  paymentData: any;
  voucherData?: any;
  xrsEquipment?: any[];
  xrsInsurances?: any[];
}

export async function executeXRSBooking({ bookingData, customerData, paymentData, voucherData, xrsEquipment, xrsInsurances }: BookXRSParams) {
  let resNumber: string | null = null;
  let isOnRequest = false;
  let onRequestItems: any[] = [];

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

  // Pagamento já capturado pela Cielo antes desta função ser chamada (PIX confirmado,
  // ou reprocessamento de CREDIT) → prepaidMode="PP" com valor e percentual quitados.
  const paymentAttrs = buildReservationPaymentAttrs({
    method: paymentData.method,
    captured: paymentData.method === 'PIX' || paymentData.method === 'CREDIT',
    amountBRL: (paymentData.amountInCents || 0) / 100,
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
    merchantOrderId: paymentData.merchantOrderId,
    iataNumber: isPoaBooking ? resolvedPoaIata : undefined,
  });

  // Refresh rateId via getQuote
  try {
    const quoteXml = `<?xml version="1.0" encoding="UTF-8"?>
<message>
<serviceRequest serviceCode="getQuote">
<serviceParameters>
  <reservation carCategory="${escapeXml(carCategory)}"${contractID ? ` contractID="${escapeXml(contractID)}" type="C"` : ''} chargesDetail="TRE"${rateId ? ` rateId="${escapeXml(rateId)}"` : ''}>
    <checkout stationID="${escapeXml(pickupStation)}" date="${escapeXml(pickupDate)}" time="${escapeXml(bookingData.pickupTime || '1000')}"/>
    <checkin stationID="${escapeXml(returnStation)}" date="${escapeXml(returnDate)}" time="${escapeXml(bookingData.returnTime || '1000')}"/>
    ${paymentAttrs.meanOfPaymentXml}
  </reservation>
  <driver countryOfResidence="BR"${bookingData.driverAge ? ` age="${escapeXml(String(bookingData.driverAge))}"` : ''}/>
</serviceParameters>
</serviceRequest>
</message>`;

    const quoteRes = await callXRS(quoteXml, {
      callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
      password: process.env.XRS_PASSWORD || 'DEMO',
      action: 'getQuote',
      sourceFile: 'bookXRS.ts'
    });
    
    const sr = quoteRes?.message?.serviceResponse || quoteRes?.serviceResponse;
    const srStatus = sr?.status?.$ || sr?.status;
    const retCode = sr?.$?.returnCode || sr?.returnCode || srStatus?.returnCode;
    const errCode = sr?.$?.errorCode || sr?.errorCode;
    if (retCode === 'KO' || errCode === 'rental.vehiclenotavailable') {
      throw new Error(`Veículo indisponível no sistema Europcar (XRS getQuote: ${errCode || 'returnCode=KO'})`);
    }
    
    const resNode = sr?.reservation?.$ || sr?.reservation;
    if (resNode?.rateId) rateId = resNode.rateId;
    
    if (resNode?.productCode) productDataAttr += ` productCode="${resNode.productCode}"`;
    if (resNode?.productFamily) productDataAttr += ` productFamily="${resNode.productFamily}"`;
    if (resNode?.productVersion) productDataAttr += ` productVersion="${resNode.productVersion}"`;
  } catch (quoteErr: any) {
    if (quoteErr.message?.includes('Veículo indisponível')) {
      throw quoteErr;
    }
    console.warn('[xrsBook] Erro no refresh do rateId:', quoteErr.message);
  }

  const contractAttr = contractID ? ` contractID="${escapeXml(contractID)}" type="C"` : '';

  let equipmentXml = '';
  const extras = bookingData.extras || {};
  const extraKeys = Object.keys(extras).filter(k => extras[k] > 0);
  // INTERIOR e PREMPLUS são seguros (não equipamentos) — confirmado pela Europcar (Antonio)
  const insuranceCodes = ['TPL','LDW','CDW','THW','SCDW','SPCDW','STHW','SPTHW','MEDIUM','PREMIUM','PREMPRE','PREMUP','RSA','APP','PAI','PEP','SLDW','WWI','SPAI','INTERIOR','PREMPLUS'];
  const equipmentKeys = extraKeys.filter(k => !insuranceCodes.includes(k));
  if (equipmentKeys.length > 0) {
    equipmentXml = equipmentKeys.map(k => `\n          <equipment code="${escapeXml(k)}" qty="${escapeXml(extras[k])}"/>`).join('');
  }

  if (Array.isArray(xrsEquipment) && xrsEquipment.length > 0) {
    equipmentXml += xrsEquipment
      .filter((eq: any) => eq.code && eq.qty > 0)
      .map((eq: any) => `\n          <equipment code="${escapeXml(eq.code)}" qty="${escapeXml(eq.qty)}"/>`)
      .join('');
  }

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

  const xrsResponse = await callXRS(xmlRequest, {
    callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
    password: process.env.XRS_PASSWORD || 'DEMO',
    action: 'bookReservation',
    sourceFile: 'bookXRS.ts'
  });
  
  const bookResNode = xrsResponse?.message?.serviceResponse?.reservation || xrsResponse?.serviceResponse?.reservation;
  resNumber = bookResNode?.$?.resNumber || null;

  // ── Log do payerList retornado pelo bookReservation (confirma split no GW) ──
  // Com chargesDetail="TRE" na reserva, o GW devolve o split driver/BA confirmado.
  // Este log é a prova de que o GreenWay registrou os valores corretamente.
  const bookPayerSplit = parsePayerList(bookResNode);
  if (bookPayerSplit) {
    console.log(`[xrsBook] ✅ GW split confirmado: driver=€${bookPayerSplit.driverDueXRS} (BRL: ${bookPayerSplit.driverDueBRL}), BA=BRL ${bookPayerSplit.businessDueBRL}`);
  } else {
    console.warn('[xrsBook] ⚠️ GW não retornou payerList no bookReservation — verificar se chargesDetail=TRE foi aceito');
  }

  // ── Extrair quote e warningList do bookReservation ──
  const quoteNode = bookResNode?.quote?.$ || bookResNode?.quote;
  const rawWarnings = xrsResponse?.message?.serviceResponse?.warningList?.warning
    || xrsResponse?.serviceResponse?.warningList?.warning
    || bookResNode?.warningList?.warning;
  const xrsWarnings: Array<{ warningCode?: string; warningDesc?: string }> = Array.isArray(rawWarnings)
    ? rawWarnings.map((w: any) => w.$ || w)
    : rawWarnings ? [rawWarnings.$ || rawWarnings] : [];

  const hasRateNotApplied = xrsWarnings.some((w: any) =>
    (w?.warningDesc || '').toLowerCase().includes('rateidnotapplied') ||
    (w?.warningCode || '').toLowerCase().includes('rateidnotapplied')
  );

  if (hasRateNotApplied) {
    console.warn(`[xrsBook] ⚠️ XRS retornou aviso xrs.rateIDNotApplied para reserva ${resNumber}. Tarifa recalculada pelo Greenway.`);
  }

  let pricingSnapshot: PricingSnapshot | null = null;
  let xrsNetData: ReturnType<typeof toPrismaXrsNetData> | null = null;
  try {
    const extracted = extractXrsNetFromReservationNode(bookResNode, 'BOOK_XRS');
    if (extracted) xrsNetData = toPrismaXrsNetData(extracted);
  } catch (xrsNetErr: any) {
    console.warn(`[xrsBook] Falha ao extrair xrsNet de ${resNumber}:`, xrsNetErr?.message);
  }
  if (quoteNode) {
    const xrsTotalRateBRL = parseFloat(quoteNode.totalRateEstimateInBookingCurrency || quoteNode.totalRateEstimate || '0');
    const xrsTotalRateOrig = parseFloat(quoteNode.totalRateEstimate || '0');
    if (xrsTotalRateBRL > 0) {
      if (!bookingData.car) bookingData.car = {};
      bookingData.car.totalRateEstimate = String(quoteNode.totalRateEstimate || xrsTotalRateOrig);
      bookingData.car.totalRateEstimateInBookingCurrency = String(quoteNode.totalRateEstimateInBookingCurrency || xrsTotalRateBRL);
      if (quoteNode.basePrice) bookingData.car.basePrice = String(quoteNode.basePrice);
      if (quoteNode.currency) bookingData.car.currency = String(quoteNode.currency);
      if (quoteNode.bookingCurrency) bookingData.car.bookingCurrency = String(quoteNode.bookingCurrency);

      // NET real (API) + markup vigente, para o relatório de comissões — mesmo registro do fluxo do cartão.
      // Gravado no próprio customerData (os chamadores PIX/reenvio salvam `{ ...parsedData }` em seguida).
      // Não substitui um NET já registrado e nunca impede a reserva.
      try {
        if (resNumber && !(customerData?.pricingSnapshot?.netBRL > 0)) {
          const targetCountry = bookingData.stationCountry || customerData.pais;
          const markupPct = isEtoContract(contractID) ? await readEtoMarkupPercent(contractID, targetCountry) : 0;
          pricingSnapshot = buildPricingSnapshot({ quoteNode, contractID, markupPercent: markupPct });
          if (pricingSnapshot && customerData) customerData.pricingSnapshot = pricingSnapshot;
        }
      } catch (snapErr: any) {
        console.warn(`[xrsBook] Falha ao registrar NET/markup de ${resNumber}:`, snapErr?.message);
      }
    }
  }

  if (!resNumber) {
    throw new Error("Europcar não retornou número de reserva. Verifique os logs.");
  }

  // ── Regra de pagamento on-line (ba) × balcão — confere a reserva real ──
  // Gravado no próprio customerData (os chamadores salvam `{ ...parsedData }` em seguida).
  try {
    const bookedSplit = resolveBookedPaymentSplit({
      bookResNode,
      bookingData,
      resNumber,
      chargedBRL: (paymentData.amountInCents || 0) / 100,
      paymentMethod: paymentData.method,
    });
    if (bookedSplit && customerData) customerData.paymentSplit = bookedSplit;
  } catch (splitErr: any) {
    console.warn(`[xrsBook] Falha ao conferir o split on-line × balcão de ${resNumber}:`, splitErr?.message);
  }

  const xrsStatusCode: string = bookResNode?.$?.statusCode || 'S';
  isOnRequest = xrsStatusCode === 'R';
  if (isOnRequest) {
    const raw = bookResNode?.onRequestItemList?.onRequestItem;
    if (Array.isArray(raw)) {
      onRequestItems = raw.map((i: any) => i.$ || i);
    } else if (raw) {
      onRequestItems = [raw.$ || raw];
    }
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
  <driver isoLanguage="${escapeXml(bookingData.xrsLanguage || 'pt_BR')}" firstName="${escapeXml(dFirstName)}" lastName="${escapeXml(dLastName)}" title="MR">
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
        sourceFile: 'bookXRS.ts'
      });
      console.log(`[xrsBook] createDriver enviado com sucesso para a reserva ${resNumber}`);
    } catch (driverErr: any) {
      console.error(`[xrsBook] Erro ao criar driver para ${resNumber}:`, driverErr.message);
    }
  }

  // ── createVoucher: registra voucher no GreenWay apenas quando for faturamento pré-pago da agência ──
  // ⚠️ ATENÇÃO: Toda reserva POA é SEMPRE pagamento no destino (prepaidMode="NP").
  // O IATANumber já foi enviado diretamente no nó <reservation> do bookReservation acima.
  // NUNCA chamar createVoucher para reservas POA/balcão, pois o createVoucher cria um voucher
  // de agência (EXO) no GreenWay, transformando a reserva em pré-paga em vez de pagamento no destino!
  const isPrepaidOnline = paymentData.method === 'PIX' || paymentData.method === 'CREDIT';
  const isPoa = isPoaBooking || contractID === DEFAULT_POA_CID || contractID === '55138134' || bookingData.tariffType === 'POA' || paymentData.method === 'BALCAO';
  const isOnlineEXO = isPrepaidOnline && !isEtoBooking && !isPoa;
  const isManualEXO = paymentData.method === 'VOUCHER' && voucherData?.type === 'EXO';

  if (resNumber && (isOnlineEXO || isManualEXO)) {
    try {
      const confirmedCurrency = quoteNode?.currency || quoteNode?.bookingCurrency || car.bookingCurrencyOfTotalRateEstimate || car.currency || 'EUR';
      const confirmedTotal = quoteNode?.totalRateEstimate || quoteNode?.totalRateEstimateInBookingCurrency || car.totalRateEstimate || car.totalRateEstimateInBookingCurrency || car.total || '0';
      const parsedNum = parseFloat(confirmedTotal);
      const voucherAmount = !isNaN(parsedNum) && parsedNum > 0 ? parsedNum.toFixed(2) : '0.00';
      const voucherCurrency = confirmedCurrency;

      let vData: any;
      if (isManualEXO) {
        vData = voucherData;
      } else {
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
        sourceFile: 'bookXRS.ts'
      });
      const voucherErrors = getXRSErrors(voucherRes);
      if (voucherErrors) {
        console.error(`[xrsBook] ⚠️ GW recusou createVoucher (${vData.type}, IATA ${vData.iataNumber || '-'}) para ${resNumber}:`, JSON.stringify(voucherErrors));
      } else {
        console.log(`[xrsBook] createVoucher (${vData.type}, IATA ${vData.iataNumber || '-'}, valor ${voucherCurrency} ${voucherAmount}) aceito pelo GW para a reserva ${resNumber}`);
      }
    } catch (voucherErr: any) {
      console.error(`[xrsBook] Erro ao criar voucher para ${resNumber}:`, voucherErr.message);
    }
  }

  return {
    resNumber,
    isOnRequest,
    onRequestItems,
    xrsStatusCode,
    quote: quoteNode ? {
      totalRateEstimate: quoteNode.totalRateEstimate ? String(quoteNode.totalRateEstimate) : undefined,
      totalRateEstimateInBookingCurrency: quoteNode.totalRateEstimateInBookingCurrency ? String(quoteNode.totalRateEstimateInBookingCurrency) : (quoteNode.totalRateEstimate ? String(quoteNode.totalRateEstimate) : undefined),
      currency: quoteNode.currency ? String(quoteNode.currency) : undefined,
      bookingCurrency: quoteNode.bookingCurrency ? String(quoteNode.bookingCurrency) : undefined,
      basePrice: quoteNode.basePrice ? String(quoteNode.basePrice) : undefined,
    } : undefined,
    warnings: xrsWarnings,
    pricingSnapshot,
    xrsNetData,
  };
}
