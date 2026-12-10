import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReservationEventRecord,
  mapOperationalStatusToEventType,
} from '../src/lib/reservations/reservationEventBuilder.ts';

test('mapOperationalStatusToEventType mapeia todas as transições do ciclo de vida', () => {
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'CONFIRMED_PREPAID', newStatus: 'CANCELLED', previousOpStatus: 'S', newOpStatus: 'CC' }),
    'CANCELADA'
  );
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'CONFIRMED_PREPAID', newStatus: 'CONFIRMED_PREPAID', previousOpStatus: 'S', newOpStatus: 'CO' }),
    'CHECKOUT'
  );
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'CONFIRMED_NON_PREPAID', newStatus: 'CONFIRMED_NON_PREPAID', previousOpStatus: 'S', newOpStatus: 'NS' }),
    'NO_SHOW'
  );
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'ON_REQUEST', newStatus: 'CONFIRMED_PREPAID', previousOpStatus: 'R', newOpStatus: 'CF' }),
    'ON_REQUEST_APROVADA'
  );
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'ON_REQUEST', newStatus: 'ON_REQUEST_REJECTED', previousOpStatus: 'R', newOpStatus: 'CC' }),
    'ON_REQUEST_RECUSADA'
  );
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'CONFIRMED_NON_PREPAID', newStatus: 'CONFIRMED_NON_PREPAID', previousOpStatus: 'S', newOpStatus: 'S', amountChanged: true }),
    'ALTERADA'
  );
  assert.equal(
    mapOperationalStatusToEventType({ previousStatus: 'CONFIRMED_PREPAID', newStatus: 'CONFIRMED_PREPAID', previousOpStatus: 'S', newOpStatus: 'CF' }),
    'STATUS_ATUALIZADO'
  );
});

test('buildReservationEventRecord monta linha ETO com JSON stringified no customerData e calcula Markup Real', () => {
  const customerDataStr = JSON.stringify({
    nome: 'Maria',
    sobrenome: 'Silva',
    email: 'maria@exemplo.com',
    telefone: '(11) 99999-1234',
    cpf: '12345678900',
    paymentMethod: 'CREDIT',
    cieloPaymentId: 'cielo-123',
    sellerId: 'seller-1',
    couponData: { code: 'EURO5', discountBRL: 52.50 },
    paymentSplit: {
      onlineMarkupPercent: 25,
      totalRateEstimateBRL: 1000.00,
      online: { netSubtotalBRL: 800.00 },
      counter: { netSubtotalBRL: 200.00 },
      coupon: { discountBRL: 52.50 },
    },
    booking: {
      pickupStation: 'fcoT01',
      returnStation: 'mxpt01',
      pickupDate: '20261220',
      returnDate: '20261227',
      contractID: '56935466',
      tariffType: 'ETO',
      car: {
        carCategoryCode: 'EDMR',
        name: 'Fiat 500 ou similar',
        currency: 'EUR',
        exchangeRate: '6.25',
        totalRateEstimate: '160.00',
        totalRateEstimateInBookingCurrency: '1000.00',
      },
    },
  });

  const rec = buildReservationEventRecord({
    reservation: {
      id: 'res-uuid-1',
      resNumber: '1209888777',
      merchantOrderId: 'ORD123',
      amountInCents: 99750,
      status: 'CONFIRMED_PREPAID',
      operationalStatus: 'S',
      customerData: customerDataStr,
      totalAmount: 160,
      totalAmountBrl: 1000,
      exchangeRate: 6.25,
      netCurrency: 'EUR',
      xrsQuoteBreakdown: {
        version: 1,
        source: 'BOOK_XRS',
        onlineDueBrl: 800,
        counterDueBrl: 200,
        chargeLines: [],
      },
    },
    eventType: 'EMITIDA',
    source: 'CHECKOUT',
    eventKey: 'emit:res-uuid-1',
    commissionRate: 7.5,
    reason: 'Reserva emitida no checkout',
  });

  assert.equal(rec.eventKey, 'emit:res-uuid-1');
  assert.equal(rec.eventType, 'EMITIDA');
  assert.equal(rec.customerName, 'Maria Silva');
  assert.equal(rec.customerEmail, 'maria@exemplo.com');
  assert.equal(rec.customerPhone, '(11) 99999-1234');
  assert.equal(rec.customerDocument, '12345678900');
  assert.equal(rec.pickupStation, 'FCOT01');
  assert.equal(rec.returnStation, 'MXPT01');
  assert.equal(rec.pickupDate, '2026-12-20');
  assert.equal(rec.returnDate, '2026-12-27');
  assert.equal(rec.tariffType, 'ETO');
  assert.equal(rec.paymentMethod, 'CREDIT_CARD');
  assert.equal(rec.originalXrsBrl, 1000);
  assert.equal(rec.markupRealBrl, 197.5);
  assert.equal(rec.markupRealPercent, 19.75);
  assert.equal(rec.adminMarkupPercent, 25);
  assert.equal(rec.couponCode, 'EURO5');
  assert.equal(rec.couponDiscountBrl, 52.5);
  assert.equal(rec.commissionBrl, 14.81);
  assert.equal(rec.sellerId, 'seller-1');
});

test('buildReservationEventRecord força markup 0 e comissão 0 em reservas POA / Balcão', () => {
  const rec = buildReservationEventRecord({
    reservation: {
      id: 'res-poa-1',
      resNumber: '1209951335',
      merchantOrderId: 'ORD_POA',
      amountInCents: 176920,
      status: 'CONFIRMED_NON_PREPAID',
      operationalStatus: 'CC',
      totalAmountBrl: 1769.20,
      totalAmount: 274.77,
      netCurrency: 'EUR',
      exchangeRate: 6.4388,
      customerData: {
        nome: 'Nagib',
        sobrenome: 'Fattouch',
        email: 'nagib@exemplo.com',
        telefone: '11988887777',
        paymentMethod: 'BALCAO',
        booking: {
          pickupStation: 'ROMC01',
          pickupDate: '20270120',
          returnDate: '20270131',
          contractID: '57269673',
          tariffType: 'POA',
          car: { carCategoryCode: 'IGMR' },
        },
      },
    },
    eventType: 'CANCELADA',
    source: 'CANCEL_API',
    previousStatus: 'CONFIRMED_NON_PREPAID',
    newStatus: 'CANCELLED',
    previousOpStatus: 'S',
    newOpStatus: 'CC',
    reason: 'Cancelamento confirmado via site/painel',
  });

  assert.equal(rec.eventType, 'CANCELADA');
  assert.equal(rec.tariffType, 'POA');
  assert.equal(rec.paymentMethod, 'BALCAO');
  assert.equal(rec.markupRealBrl, 0);
  assert.equal(rec.adminMarkupPercent, 0);
  assert.equal(rec.commissionBrl, 0);
  assert.equal(rec.previousStatus, 'CONFIRMED_NON_PREPAID');
  assert.equal(rec.newStatus, 'CANCELLED');
  assert.equal(rec.previousOpStatus, 'S');
  assert.equal(rec.newOpStatus, 'CC');
});
