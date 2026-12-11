import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultBannerText,
  computePoaPromoComparison,
  isForbiddenEtoCid,
  isPromotionEligibleForSearch,
  normalizePromotionRules,
  parseXrsDiscountRate,
  pickBestMatchingPromotion,
} from '../src/lib/promotions/poaPromotionEngine.ts';
import { resolveXrsFuelInfo } from '../src/lib/europcar/fuelLabel.ts';

test('isForbiddenEtoCid bloqueia estritamente os CIDs ETO 56935466 e 56935495', () => {
  assert.equal(isForbiddenEtoCid('56935466'), true);
  assert.equal(isForbiddenEtoCid('56935495'), true);
  assert.equal(isForbiddenEtoCid('55138134'), false);
  assert.equal(isForbiddenEtoCid('45944876'), false);
});

test('isPromotionEligibleForSearch valida país, estação, mín/máx diárias, período de retirada e vigência', () => {
  const promo = {
    id: 'p1',
    title: 'Portugal Verão 15%',
    discountValue: 15,
    contractID: '45944876',
    isActive: true,
    status: 'ACTIVE',
    startDate: '2026-01-01T00:00:00.000Z',
    endDate: '2027-12-31T23:59:59.000Z',
    rulesJson: {
      bannerEnabled: true,
      bannerText: 'Desconto especial para a sua busca! Economize até 15%*',
      ctaLabel: 'Aplicar promoção',
      countries: ['pt', 'es'],
      stations: ['LIST01', 'OPOT01'],
      minDays: 3,
      maxDays: 14,
      pickupStartDate: '2026-12-01',
      pickupEndDate: '2027-03-31',
    },
  };

  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'list01',
      stationCountry: 'PT',
      pickupDate: '20261218',
      durationDays: 8,
      now: new Date('2026-12-10T12:00:00Z'),
    }),
    true
  );

  // Estação fora da regra
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'FAOT01',
      stationCountry: 'PT',
      pickupDate: '20261218',
      durationDays: 8,
      now: new Date('2026-12-10T12:00:00Z'),
    }),
    false
  );

  // País fora da regra
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'FCOT01',
      stationCountry: 'IT',
      pickupDate: '20261218',
      durationDays: 8,
      now: new Date('2026-12-10T12:00:00Z'),
    }),
    false
  );

  // Menos diárias que minDays
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'LIST01',
      stationCountry: 'PT',
      pickupDate: '20261218',
      durationDays: 2,
      now: new Date('2026-12-10T12:00:00Z'),
    }),
    false
  );

  // Mais diárias que maxDays
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'LIST01',
      stationCountry: 'PT',
      pickupDate: '20261218',
      durationDays: 20,
      now: new Date('2026-12-10T12:00:00Z'),
    }),
    false
  );

  // Data de retirada fora da janela
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'LIST01',
      stationCountry: 'PT',
      pickupDate: '20270501',
      durationDays: 5,
      now: new Date('2026-12-10T12:00:00Z'),
    }),
    false
  );

  // CID ETO nunca passa
  assert.equal(
    isPromotionEligibleForSearch(
      { ...promo, contractID: '56935466' },
      {
        pickupStation: 'LIST01',
        stationCountry: 'PT',
        pickupDate: '20261218',
        durationDays: 8,
        now: new Date('2026-12-10T12:00:00Z'),
      }
    ),
    false
  );
});

test('pickBestMatchingPromotion escolhe maior desconto e computePoaPromoComparison calcula economia POA', () => {
  const promos = [
    { id: 'p1', title: '10% Europa', discountValue: 10, contractID: '11111111', isActive: true, status: 'ACTIVE', rulesJson: { countries: [] } },
    { id: 'p2', title: '15% Especial', discountValue: 15, contractID: '22222222', isActive: true, status: 'ACTIVE', rulesJson: { countries: ['PT'] } },
  ];
  const { best, eligible } = pickBestMatchingPromotion(promos, {
    pickupStation: 'LIST01',
    stationCountry: 'PT',
    pickupDate: '20261218',
    durationDays: 8,
    now: new Date('2026-12-10T12:00:00Z'),
  });
  assert.equal(eligible.length, 2);
  assert.equal(best?.id, 'p2');
  assert.ok(best);
  assert.equal(buildDefaultBannerText(best), 'Desconto especial para a sua busca! Economize até 15%*');

  const cmp = computePoaPromoComparison({
    regularBRL: 1351.88,
    regularLocal: 210.0,
    promoBRL: 1149.10,
    promoLocal: 178.50,
  });
  assert.equal(cmp.hasDiscount, true);
  assert.equal(cmp.savingsBRL, 202.78);
  assert.equal(cmp.savingsLocal, 31.50);
  assert.equal(cmp.actualDiscountPct, 15.0);

  const normalized = normalizePromotionRules({ countries: 'pt, es', bannerEnabled: true }, { discountValue: 12, title: 'Promo' });
  assert.deepEqual(normalized.countries, ['PT', 'ES']);
  assert.equal(normalized.tariffScope, 'POA_ONLY');
});

test('inferência de país pela estação (LIST01 -> PT) e nomes de país + vigência endDate até 23:59 BRT', () => {
  const promo = {
    id: 'p-lis',
    title: 'Portugal 15% Balcão',
    discountValue: 15,
    contractID: '45944876',
    isActive: true,
    status: 'ACTIVE',
    startDate: '2026-12-01T00:00:00.000Z',
    endDate: '2026-12-10T00:00:00.000Z',
    rulesJson: {
      bannerEnabled: true,
      countries: ['Portugal'],
      stations: [],
    },
  };

  // Sem stationCountry na URL, infere PT via LIST01 e mantém endDate inclusivo até 23:59 BRT (02:59Z do dia seguinte)
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'LIST01',
      stationCountry: '',
      pickupDate: '20261218',
      durationDays: 8,
      now: new Date('2026-12-11T01:55:00.000Z'), // 22:55 BRT de 10/12
    }),
    true
  );

  // Após 23:59 BRT (03:01Z de 11/12), expira
  assert.equal(
    isPromotionEligibleForSearch(promo, {
      pickupStation: 'LIST01',
      stationCountry: '',
      pickupDate: '20261218',
      durationDays: 8,
      now: new Date('2026-12-11T03:01:00.000Z'),
    }),
    false
  );
});

test('desconto real XRS (57269673 vs 55138134 com discountRate="10%") e fallback via discountRate', () => {
  assert.equal(parseXrsDiscountRate('10%'), 10);
  assert.equal(parseXrsDiscountRate('12,5%'), 12.5);
  assert.equal(parseXrsDiscountRate(''), null);

  // Comparação real obtida na XRS (LIST01 17/12 -> 24/12, CITROEN C3 EDMR)
  const cmpReal = computePoaPromoComparison({
    regularBRL: 849.59,
    regularLocal: 133.27,
    promoBRL: 764.68,
    promoLocal: 119.95,
    xrsDiscountRate: '10%',
  });
  assert.equal(cmpReal.hasDiscount, true);
  assert.equal(cmpReal.savingsBRL, 84.91);
  assert.equal(cmpReal.savingsLocal, 13.32);
  assert.equal(cmpReal.actualDiscountPct, 9.99);
  assert.equal(cmpReal.xrsDiscountPct, 10);

  // Se o baseline já veio com o mesmo valor, usa o discountRate oficial da XRS para derivar a economia
  const cmpFallback = computePoaPromoComparison({
    regularBRL: 764.68,
    regularLocal: 119.95,
    promoBRL: 764.68,
    promoLocal: 119.95,
    xrsDiscountRate: '10%',
  });
  assert.equal(cmpFallback.hasDiscount, true);
  assert.equal(cmpFallback.actualDiscountPct, 10);
  assert.equal(cmpFallback.regularBRL, 849.64);
  assert.equal(cmpFallback.savingsBRL, 84.96);
});

test('resolveXrsFuelInfo classifica Gasolina (UL), Diesel (DS), Elétrico (EL), Híbrido e Plug-in sem inventar', () => {
  assert.deepEqual(
    resolveXrsFuelInfo({ fuelTypeCode: 'UL', acrissCode: 'EDMR', carCategoryType: 'Eco-responsable', carCategorySample: 'CITROEN C3' }),
    { label: 'Gasolina', kind: 'gasoline' }
  );
  assert.deepEqual(
    resolveXrsFuelInfo({ fuelTypeCode: 'DS', acrissCode: 'CDMD', carCategoryType: 'Eco-responsable', carCategorySample: 'FIAT TIPO DIESEL' }),
    { label: 'Diesel', kind: 'diesel' }
  );
  assert.deepEqual(
    resolveXrsFuelInfo({ fuelTypeCode: 'EL', acrissCode: 'UDAE', carCategoryType: 'Electric', carCategorySample: 'TESLA MODEL 3' }),
    { label: 'Elétrico', kind: 'electric' }
  );
  assert.deepEqual(
    resolveXrsFuelInfo({ fuelTypeCode: 'UL', acrissCode: 'CDAH', carCategoryType: 'Hybrid', carCategorySample: 'TOYOTA COROLLA HYBRID AUTOMATIC' }),
    { label: 'Híbrido', kind: 'hybrid' }
  );
  assert.deepEqual(
    resolveXrsFuelInfo({ fuelTypeCode: 'UL', acrissCode: 'IFAI', carCategoryType: 'Hybrid', carCategorySample: 'CITROËN C5 AIRCROSS PHEV' }),
    { label: 'Híbrido Plug-in', kind: 'plugin_hybrid' }
  );
  assert.deepEqual(
    resolveXrsFuelInfo({ fuelTypeCode: 'DS', acrissCode: 'UDAH', carCategoryType: 'Hybrid', carCategorySample: 'AUDI A5 SPORTBACK HYBRID AUTOMATIC' }),
    { label: 'Híbrido Diesel', kind: 'hybrid' }
  );
  assert.equal(
    resolveXrsFuelInfo({ fuelTypeCode: '', acrissCode: 'CDMR', carCategoryType: '', carCategorySample: 'FORD FOCUS' }),
    null
  );
});
