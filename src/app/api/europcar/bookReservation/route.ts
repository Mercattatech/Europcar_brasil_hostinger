import { NextResponse } from 'next/server';
import { callXRS, DEFAULT_POA_CID, DEFAULT_POA_IATA, getDynamicXRSContractConfig, getXRSErrors } from '@/lib/europcar/xrsClient';
import { buildCreateVoucherXml } from '@/lib/europcar/paymentMapping';
import { isValidXRSDate, isValidXRSTime } from '@/lib/europcar/validate';
import { escapeXml } from '@/lib/europcar/xmlEscape';
import { calculateRentalDays } from '@/lib/europcar/rentalDuration';
import prisma from '@/lib/prisma';
import { checkAdmin } from '@/lib/checkAdmin';
import { normalizeDriverDocument } from '@/lib/europcar/driverDocument';
export const dynamic = 'force-dynamic';

export async function POST(request: Request) {
  if (!(await checkAdmin())) {
    return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
  }
  try {
    const body = await request.json();
    const {
      carCategory, rateId,
      pickupStation, returnStation,
      pickupDate, returnDate,
      pickupTime, returnTime,
      driverData, paymentData, contractID,
      voucherData, driverAge
    } = body;

    if (!carCategory || !rateId) {
      return NextResponse.json({ error: 'carCategory e rateId são obrigatórios' }, { status: 400 });
    }
    if (!isValidXRSDate(pickupDate) || !isValidXRSDate(returnDate)) {
      return NextResponse.json({ error: 'Data inválida. Use o formato YYYYMMDD.' }, { status: 400 });
    }
    if ((pickupTime && !isValidXRSTime(pickupTime)) || (returnTime && !isValidXRSTime(returnTime))) {
      return NextResponse.json({ error: 'Horário inválido. Use o formato HHMM.' }, { status: 400 });
    }

    const xrsContractConfig = await getDynamicXRSContractConfig();
    const resolvedPoaIata = xrsContractConfig.poaIata || DEFAULT_POA_IATA;

    // Use POA CID as default when no contractID is provided
    const effectiveCID = contractID || DEFAULT_POA_CID;
    const contractAttr = ` contractID="${escapeXml(effectiveCID)}" type="C"`;
    const isETO = effectiveCID === '56935466' || effectiveCID === '56935495' || (voucherData && voucherData.type === 'ETO');
    const isPoa = !isETO && (!voucherData || voucherData.type === 'POA' || effectiveCID === xrsContractConfig.poaCid || effectiveCID === DEFAULT_POA_CID);
    const iataAttr = (isPoa && resolvedPoaIata) ? ` IATANumber="${escapeXml(resolvedPoaIata)}"` : '';

    // CID to BA mapping for ETO vouchers (provided by Europcar)
    const cidToBa: Record<string, string> = {
      '56935466': '73675595',  // ETO Líquido (Excesso)
      '56935495': '73804373',  // ETO Internacional (Excesso Zero)
    };

    let meanOfPaymentXml = '';
    let isVoucherEXO = false;
    
    if (voucherData && voucherData.type === 'ETO') {
      const ba = cidToBa[effectiveCID] || voucherData.businessAccount || '';
      const duration = calculateRentalDays({
        pickupDate,
        pickupTime: pickupTime || '1000',
        returnDate,
        returnTime: returnTime || '1000',
        station: pickupStation,
        country: driverData?.countryOfResidence || 'BR',
        apiDuration: body.duration || body.car?.duration,
      });

      // Antonio/Europcar: voucherID must be numeric, max 8 digits
      const numericVoucherID = (voucherData?.id && /^\d{1,8}$/.test(voucherData.id)) ? voucherData.id : Date.now().toString().slice(-8);
      meanOfPaymentXml = `
        <meanOfPayment typeCode="VCH" voucherType="ETO" voucherID="${escapeXml(numericVoucherID)}"
                       businessAccount="${escapeXml(ba)}" voucherCarCategory="${escapeXml(carCategory)}"
                       voucherRentalDuration="${escapeXml(duration)}"/>`;
    } else if (voucherData && voucherData.type === 'EXO') {
      isVoucherEXO = true;
    }


    let loyaltyXml = '';
    if (driverData?.loyaltyProgramId && driverData?.loyaltyId) {
      loyaltyXml = `\n        <loyaltyProgram memberID="${escapeXml(driverData.loyaltyId)}" loyaltyID="${escapeXml(driverData.loyaltyProgramId)}"/>`;
    }

    const flightAttr = driverData?.flightNumber
      ? ` flightNumber="${escapeXml(driverData.flightNumber.trim())}"`
      : '';

    const prepaidModeAttr = (voucherData && voucherData.type === 'ETO') ? '' : ' prepaidMode="NP"';

    // Build equipment XML from extras (correct format: code/qty)
    let equipmentXml = '';
    const extras = body.extras || {};
    const extraKeys = Object.keys(extras).filter(k => extras[k] > 0);
    // INTERIOR e PREMPLUS são seguros (não equipamentos) — confirmado pela Europcar (Antonio)
    const insuranceCodes = ['TPL','LDW','CDW','THW','SCDW','SPCDW','STHW','SPTHW','MEDIUM','PREMIUM','PREMPRE','PREMUP','RSA','APP','PAI','PEP','SLDW','WWI','SPAI','INTERIOR','PREMPLUS'];
    const equipmentKeys = extraKeys.filter(k => !insuranceCodes.includes(k));
    if (equipmentKeys.length > 0) {
      equipmentXml = equipmentKeys.map(k => `\n          <equipment code="${escapeXml(k)}" qty="${escapeXml(extras[k])}"/>`).join('');
    }

    // Also include equipment from xrsEquipment array (from Step 3 UI)
    const xrsEquipment = body.xrsEquipment || [];
    if (Array.isArray(xrsEquipment) && xrsEquipment.length > 0) {
      const xrsEqItems = xrsEquipment
        .filter((eq: any) => eq.code && eq.qty > 0)
        .map((eq: any) => `\n          <equipment code="${escapeXml(eq.code)}" qty="${escapeXml(eq.qty)}"/>`)
        .join('');
      equipmentXml += xrsEqItems;
    }

    // Build insurance XML from extras map + xrsInsurances array
    let insuranceXml = '';
    const selectedInsuranceCodes = extraKeys.filter(k => insuranceCodes.includes(k));
    const xrsInsurances = body.xrsInsurances || [];

    // Merge both sources (avoid duplicates)
    const allInsuranceCodes = new Set<string>([
      ...selectedInsuranceCodes,
      ...(Array.isArray(xrsInsurances) ? xrsInsurances.map((ins: any) => ins.code || ins).filter(Boolean) : []),
    ]);

    if (allInsuranceCodes.size > 0) {
      insuranceXml = [...allInsuranceCodes].map(code => `\n          <insurance code="${escapeXml(code)}"/>`).join('');
    }

    const xmlRequest = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="bookReservation">
    <serviceParameters>
      <reservation carCategory="${escapeXml(carCategory)}" rateId="${escapeXml(rateId)}" chargesDetail="TRE"${prepaidModeAttr}${iataAttr}${contractAttr} email="${escapeXml(driverData?.email || '')}"${flightAttr}>
        <checkout stationID="${escapeXml(pickupStation)}" date="${escapeXml(pickupDate)}" time="${escapeXml(pickupTime || '1000')}"/>
        <checkin stationID="${escapeXml(returnStation || pickupStation)}" date="${escapeXml(returnDate)}" time="${escapeXml(returnTime || '1000')}"/>
        <equipmentList>${equipmentXml}</equipmentList>${insuranceXml ? `\n        <insuranceList>${insuranceXml}\n        </insuranceList>` : ''}${meanOfPaymentXml}${loyaltyXml}
      </reservation>
      <driver countryOfResidence="BR"${driverAge ? ` age="${escapeXml(String(driverAge))}"` : ''}
              firstName="${escapeXml(driverData?.firstName || 'Test')}"
              lastName="${escapeXml(driverData?.lastName || 'Client')}"
              title="${escapeXml(driverData?.title || 'MR')}"/>
    </serviceParameters>
  </serviceRequest>
</message>`;

    const config = {
      callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
      password: process.env.XRS_PASSWORD || 'DEMO',
      action: 'bookReservation',
      sourceFile: 'bookReservation/route.ts'
    };

    const xrsResponse = await callXRS(xmlRequest, config);

    // Extract reservation number from response
    const resNumber =
      xrsResponse?.message?.serviceResponse?.reservation?.$?.resNumber ||
      xrsResponse?.serviceResponse?.reservation?.$?.resNumber ||
      null;

    if (resNumber) {
      try {
        const dFirstName = driverData?.firstName || 'Test';
        const dLastName = driverData?.lastName || 'Client';
        const dEmail = driverData?.email || '';
        const dPhone = driverData?.telefone || driverData?.phone || '';
        const driverDoc = normalizeDriverDocument(driverData);
        const dCountry = driverData?.paisEmissao || 'BR';
        const legalIdListXml = driverDoc.xrsDocNumber
          ? `
        <legalIdList>
          <legalId idTy="P" docNumber="${escapeXml(driverDoc.xrsDocNumber)}" country="${escapeXml(dCountry)}"/>
        </legalIdList>`
          : '';

        // Build licenseList XML if CNH data is available
        let licenseListXml = '';
        if (driverData?.cnhNumero || driverData?.cnhValidade) {
          let expirationDate = '';
          if (driverData?.cnhValidade) {
            const parts = driverData.cnhValidade.replace(/\D/g, '/').split('/');
            if (parts.length === 2) {
              const [mm, yyyy] = parts;
              const year = yyyy.length === 2 ? `20${yyyy}` : yyyy;
              expirationDate = `${year}${mm.padStart(2, '0')}01`;
            }
          }
          licenseListXml = `
        <licenseList>
          <license licenseNumber="${escapeXml(driverData.cnhNumero || '')}"${expirationDate ? ` expirationDate="${escapeXml(expirationDate)}"` : ''}${driverData.cnhCidade ? ` cityOfIssuance="${escapeXml(driverData.cnhCidade)}"` : ''} countryOfIssuance="${escapeXml(dCountry)}"/>
        </licenseList>`;
        }

        const createDriverXml = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceRequest serviceCode="createDriver">
    <serviceParameters>
      <reservation resNumber="${escapeXml(resNumber)}"/>
      <driver isoLanguage="pt_BR" firstName="${escapeXml(dFirstName)}" lastName="${escapeXml(dLastName)}" title="${escapeXml(driverData?.title || 'MR')}">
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
          sourceFile: 'bookReservation/route.ts'
        });
        console.log(`[bookReservation] createDriver enviado com sucesso para a reserva ${resNumber}`);
      } catch (driverErr: any) {
        console.error(`[bookReservation] Erro ao criar driver para ${resNumber}:`, driverErr.message);
      }
    }

    // createVoucher APENAS para voucher pré-pago da agência (EXO).
    // Toda reserva POA é SEMPRE pagamento no destino (prepaidMode="NP") com IATANumber no nó <reservation>.
    if (resNumber && isVoucherEXO) {
      try {
        const quoteNode = xrsResponse?.message?.serviceResponse?.reservation?.quote?.$ || xrsResponse?.serviceResponse?.reservation?.quote?.$ || body.car?.quote;
        const confirmedCurrency = quoteNode?.currency || quoteNode?.bookingCurrency || body.car?.currency || body.car?.bookingCurrencyOfTotalRateEstimate || 'EUR';
        const confirmedTotal = quoteNode?.totalRateEstimate || quoteNode?.totalRateEstimateInBookingCurrency || body.car?.totalRateEstimate || body.car?.total || '0';
        const parsedNum = parseFloat(confirmedTotal);
        const voucherAmount = !isNaN(parsedNum) && parsedNum > 0 ? parsedNum.toFixed(2) : '0.00';
        const voucherCurrency = confirmedCurrency;

        const iataNumber = voucherData?.iataNumber || xrsContractConfig.exoIata || resolvedPoaIata;
        const vData = { type: 'EXO', iataNumber, id: resNumber };

        const createVoucherXml = buildCreateVoucherXml(
          resNumber,
          vData,
          voucherAmount,
          voucherCurrency,
          carCategory,
          pickupDate,
          returnDate,
          pickupTime || '1000',
          returnTime || '1000',
        );

        const voucherRes = await callXRS(createVoucherXml, {
          callerCode: process.env.XRS_CALLER_CODE || 'DEMO',
          password: process.env.XRS_PASSWORD || 'DEMO',
          action: 'createVoucher',
          sourceFile: 'bookReservation/route.ts'
        });
        const voucherErrors = getXRSErrors(voucherRes);
        if (voucherErrors) {
          console.error(`[bookReservation] ⚠️ GW recusou createVoucher (${isVoucherEXO ? 'EXO' : 'POA'}, IATA ${iataNumber}) para ${resNumber}:`, JSON.stringify(voucherErrors));
        } else {
          console.log(`[bookReservation] createVoucher (${isVoucherEXO ? 'EXO' : 'POA'}, IATA ${iataNumber}, valor ${voucherCurrency} ${voucherAmount}) aceito pelo GW para a reserva ${resNumber}`);
        }
      } catch (voucherErr: any) {
        console.error(`[bookReservation] Erro ao criar voucher para ${resNumber}:`, voucherErr.message);
      }
    }

    // Save local reservation record — always persist, even without paymentData
    if (resNumber) {
      const resNode =
        xrsResponse?.message?.serviceResponse?.reservation ||
        xrsResponse?.serviceResponse?.reservation;
      const xrsStatusCode = resNode?.$?.statusCode || 'S';
      const isOnRequest = xrsStatusCode === 'R';

      let reservationStatus: string;
      if (paymentData?.paid) {
        reservationStatus = 'CONFIRMED_PREPAID';
      } else if (isOnRequest) {
        reservationStatus = 'ON_REQUEST';
      } else {
        reservationStatus = 'CONFIRMED_NON_PREPAID';
      }

      await prisma.localReservation.create({
        data: {
          resNumber,
          merchantOrderId: paymentData?.merchantOrderId || `ORDER_${Date.now()}`,
          customerData: JSON.stringify({
            ...driverData,
            contractID: contractID || null,
            carCategory,
          }),
          status: reservationStatus,
          operationalStatus: xrsStatusCode,
        }
      });
    }

    return NextResponse.json({
      success: true,
      resNumber,
      raw: xrsResponse
    });

  } catch (error: any) {
    return NextResponse.json(
      { error: error.message || 'Erro ao consultar XRS bookReservation' },
      { status: 500 }
    );
  }
}
