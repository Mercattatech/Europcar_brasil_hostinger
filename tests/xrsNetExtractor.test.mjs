import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  extractXrsNetFromXml,
  computeDisplayMetricsFromDb,
  toPrismaXrsNetData,
} from '../src/lib/commissions/xrsNetExtractor.ts';

const XML_1209163275 = `<?xml version="1.0" encoding="UTF-8"?>
<message>
  <serviceResponse returnCode="OK">
    <reservation resNumber="1209163275" carCategory="EDMR" statusCode="CO">
      <quote
        areTaxesIncluded="Y"
        bookingCurrencyOfTotalRateEstimate="BRL"
        currency="EUR"
        exchangeRate="6.412"
        isPrepaid="Y"
        isPriceSecret="Y"
        rentingCurrencyOfTotalRateEstimate="EUR"
        xrsBasePrice="212.39"
        totalRateEstimate="265.02"
        totalRateEstimateInBookingCurrency="1699.43"
        totalRateEstimateInRentingCurrency="265.02">
        <insuranceList>
          <insurance code="CDW" type="I" price="0.00" priceInBookingCurrency="0.00" excessWithPOM="1900.00" bkExcessWithPOM="12182.80" />
          <insurance code="THW" type="I" price="0.00" priceInBookingCurrency="0.00" excessWithPOM="2910.00" bkExcessWithPOM="18658.92" />
          <insurance code="RSA" descr="Roadside Assistance" type="O" price="6.00" priceInBookingCurrency="38.49" rentalPriceAI="42.02" rentalPriceInBookingCurrencyAI="269.43" />
        </insuranceList>
        <chargeList>
          <chargeLine chrgTy="00001" chrgTyDesc="BASIC RENTAL" price="200.00" priceInBookingCurrency="1282.40">
            <payer ba="73675595" />
          </chargeLine>
          <chargeLine chrgTy="00024" auxK="8" chrgTyDesc="AIRPORT SURCHARGE" price="17.23" priceInBookingCurrency="110.48">
            <payer ba="73675595" />
          </chargeLine>
          <chargeLine chrgTy="00028" auxK="73675595" chrgPct="22.00" chrgTyDesc="VAT" price="47.79" priceInBookingCurrency="306.55">
            <payer ba="73675595" />
          </chargeLine>
        </chargeList>
        <payerList>
          <payer ba="73675595" dueToPayInRentingCurrency="265.02" dueToPayInBookingCurrency="1699.43" />
        </payerList>
      </quote>
    </reservation>
  </serviceResponse>
</message>`;

test('Critério de aceite — Reserva real 1209163275 calcula Net, Markup, Total, % Markup e exclui opcional RSA', async () => {
  const extracted = await extractXrsNetFromXml(XML_1209163275, '1209163275', 'LOG_XRS');
  assert.ok(extracted);
  assert.equal(extracted.hasValidNet, true);

  // Net: EUR 212,39 | R$ 1.361,84
  assert.equal(extracted.netCurrency, 'EUR');
  assert.equal(extracted.netAmount, 212.39);
  assert.equal(extracted.netBrl, 1361.84);

  // Markup: EUR 52,63 | R$ 337,46
  assert.equal(extracted.markupAmount, 52.63);
  assert.equal(extracted.markupBrl, 337.46);

  // Total: EUR 265,02 | R$ 1.699,43
  assert.equal(extracted.totalAmount, 265.02);
  assert.equal(extracted.totalAmountBrl, 1699.43);

  // % markup sobre o net: 24,78%
  assert.equal(extracted.markupPercent, 24.78);
  assert.equal(extracted.exchangeRate, 6.412);
  assert.equal(extracted.xrsStatusCode, 'CO');

  // Opcional RSA (R$ 269,43) fica separado em optionalInsurances e NÃO altera Net, Markup ou Total
  assert.equal(extracted.breakdown.includedInsurances.length, 2);
  assert.equal(extracted.breakdown.optionalInsurances.length, 1);
  const rsa = extracted.breakdown.optionalInsurances[0];
  assert.equal(rsa.code, 'RSA');
  assert.equal(rsa.type, 'O');
  assert.equal(rsa.dailyPrice, 6.00);
  assert.equal(rsa.dailyPriceBrl, 38.49);
  assert.equal(rsa.rentalPriceAI, 42.02);
  assert.equal(rsa.rentalPriceBrlAI, 269.43);

  // Simula leitura do banco (snapshot imutável sem recalcular com câmbio do dia)
  const dbPayload = toPrismaXrsNetData(extracted);
  const display = computeDisplayMetricsFromDb(dbPayload);
  assert.equal(display.hasNet, true);
  assert.equal(display.netLocal, 212.39);
  assert.equal(display.netBrl, 1361.84);
  assert.equal(display.markupLocal, 52.63);
  assert.equal(display.markupBrl, 337.46);
  assert.equal(display.totalLocal, 265.02);
  assert.equal(display.totalBrl, 1699.43);
  assert.equal(display.markupPercent, 24.78);
});

test('Regra 4 — Não arredonda antes de calcular markup nem antes de converter pelo exchangeRate', async () => {
  // 100.004 e 125.009 têm diferença 25.005 (que se arredondado antes daria 125.01 - 100.00 = 25.01; sem arredondar dá 25.005 -> 25.01, e * 6.000 = 150.03)
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
  <message>
    <serviceResponse returnCode="OK">
      <reservation resNumber="999000111">
        <quote currency="EUR" bookingCurrencyOfTotalRateEstimate="BRL" exchangeRate="6.000" xrsBasePrice="100.004" totalRateEstimate="125.009" totalRateEstimateInBookingCurrency="750.05" />
      </reservation>
    </serviceResponse>
  </message>`;

  const extracted = await extractXrsNetFromXml(xml, '999000111', 'XRS_SEARCHBYID');
  assert.ok(extracted);
  // 125.009 - 100.004 = 25.005 -> * 6 = 150.03 (se tivesse subtraído após arredondar 125.01 - 100.00 = 25.01 * 6 = 150.06 — errado!)
  assert.equal(extracted.markupBrl, 150.03);
  assert.equal(extracted.netBrl, 600.02);
});

test('Regra 5 — Reserva antiga sem xrsBasePrice marca net indisponível e mantém null sem estimar', async () => {
  const xmlLegacy = `<?xml version="1.0" encoding="UTF-8"?>
  <message>
    <serviceResponse returnCode="OK">
      <reservation resNumber="1208543518" statusCode="CF">
        <quote currency="EUR" bookingCurrencyOfTotalRateEstimate="BRL" exchangeRate="5.8125" basePrice="186.94" totalRateEstimate="251.67" totalRateEstimateInBookingCurrency="1462.83" />
      </reservation>
    </serviceResponse>
  </message>`;

  const extracted = await extractXrsNetFromXml(xmlLegacy, '1208543518', 'LOG_XRS');
  assert.ok(extracted);
  assert.equal(extracted.hasValidNet, false);
  assert.equal(extracted.netAmount, null);
  assert.equal(extracted.markupAmount, null);
  assert.equal(extracted.netBrl, null);
  assert.equal(extracted.markupBrl, null);
  assert.equal(extracted.markupPercent, null);
  assert.equal(extracted.totalAmount, 251.67);
  assert.equal(extracted.totalAmountBrl, 1462.83);
  assert.equal(extracted.breakdown.netAvailable, false);

  const display = computeDisplayMetricsFromDb(toPrismaXrsNetData(extracted));
  assert.equal(display.hasNet, false);
  assert.equal(display.netLocal, null);
  assert.equal(display.markupLocal, null);
  assert.equal(display.markupPercent, null);
});

test('Separa chargeList, payerList (online vs balcão), equipamentos e reserva em BRL (exchangeRate ausente -> 1)', async () => {
  const xmlBrl = `<?xml version="1.0" encoding="UTF-8"?>
  <message>
    <serviceResponse returnCode="OK">
      <reservation resNumber="1209555000" statusCode="S">
        <quote currency="BRL" bookingCurrencyOfTotalRateEstimate="BRL" xrsBasePrice="400.00" totalRateEstimate="480.00" totalRateEstimateInBookingCurrency="480.00">
          <insuranceList>
            <insurance code="SNOW-IT" descr="Correntes" type="M" price="10.00" priceInBookingCurrency="10.00" rentalPriceAI="50.00" rentalPriceInBookingCurrencyAI="50.00" />
          </insuranceList>
          <equipmentList>
            <equipment code="CST" descr="Cadeira bebe" qty="1" type="O" price="20.00" priceInBookingCurrency="20.00" rentalPriceAI="60.00" rentalPriceInBookingCurrencyAI="60.00" />
          </equipmentList>
          <chargeList>
            <chargeLine chrgTy="00001" chrgTyDesc="BASIC RENTAL" price="400.00" priceInBookingCurrency="400.00"><payer ba="73675595" /></chargeLine>
            <chargeLine chrgTy="00028" chrgTyDesc="VAT" price="80.00" priceInBookingCurrency="80.00"><payer dvrName="Joao" /></chargeLine>
          </chargeList>
          <payerList>
            <payer ba="73675595" dueToPayInRentingCurrency="400.00" dueToPayInBookingCurrency="400.00" />
            <payer dvrName="Joao" dueToPayInRentingCurrency="80.00" dueToPayInBookingCurrency="80.00" />
          </payerList>
        </quote>
      </reservation>
    </serviceResponse>
  </message>`;

  const extracted = await extractXrsNetFromXml(xmlBrl, '1209555000', 'BOOK_XRS');
  assert.ok(extracted);
  assert.equal(extracted.hasValidNet, true);
  assert.equal(extracted.exchangeRate, 1);
  assert.equal(extracted.netBrl, 400);
  assert.equal(extracted.markupBrl, 80);
  assert.equal(extracted.markupPercent, 20);
  assert.equal(extracted.breakdown.onlineDueBrl, 400);
  assert.equal(extracted.breakdown.counterDueBrl, 80);
  assert.equal(extracted.breakdown.mandatoryInsurances.length, 1);
  assert.equal(extracted.breakdown.equipments.length, 1);
  assert.equal(extracted.breakdown.chargeLines.length, 2);
});
