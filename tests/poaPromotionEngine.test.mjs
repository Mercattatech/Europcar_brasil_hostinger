import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildDefaultBannerText,
  computePoaPromoComparison,
  isForbiddenEtoCid,
  isPromotionEligibleForSearch,
  normalizePromotionRules,
  pickBestMatchingPromotion,
} from '../src/lib/promotions/poaPromotionEngine.ts';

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
