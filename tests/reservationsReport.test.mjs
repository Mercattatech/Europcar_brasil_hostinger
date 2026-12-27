import test from 'node:test';
import assert from 'node:assert/strict';
import { computeReservationMetrics } from '../src/lib/europcar/reservationMetrics.ts';
import {
  buildPreparedReportRow,
  filterAndSummarizeReportRows,
} from '../src/lib/europcar/reservationsReport.ts';

function makeRawReservation(overrides = {}) {
  const { customerData, ...rest } = overrides;
  return {
    id: 'res-1',
    resNumber: '1210000001',
    status: 'CONFIRMED_PREPAID',
    operationalStatus: 'S',
    amountInCents: 120000,
    createdAt: new Date('2026-12-10T15:00:00-03:00'),
    customerData: customerData || {
      paymentMethod: 'CREDIT',
      nome: 'Maria',
      sobrenome: 'Silva',
      email: 'maria@example.com',
      cpf: '12345678900',
      booking: {
        pickupStation: 'FRAT01',
        returnStation: 'FRAT01',
        pickupDate: '20261220',
        pickupTime: '1000',
        returnDate: '20261225',
        returnTime: '1000',
        duration: 5,
        car: {
          carCategorySample: 'VW Golf',
          carCategoryCode: 'CDMR',
          currency: 'EUR',
          exchangeRate: '6.0',
          totalRateEstimate: '200.00',
          totalRateEstimateInBookingCurrency: '1200.00',
        },
      },
    },
    ...rest,
  };
}

test('buildPreparedReportRow mantém paridade exata com computeReservationMetrics', () => {
  const raw = makeRawReservation({
    customerData: {
      paymentMethod: 'CREDIT',
      cardLastFour: '1234',
      nome: 'João',
      sobrenome: 'Souza',
      email: 'joao@example.com',
      booking: {
        pickupStation: 'LIST01',
        returnStation: 'LIST01',
        pickupDate: '20261220',
        pickupTime: '0900',
        returnDate: '20261224',
        returnTime: '0900',
        duration: 4,
        car: {
          carCategorySample: 'Peugeot 208',
          carCategoryCode: 'EDMR',
          currency: 'EUR',
          exchangeRate: '6.2',
          totalRateEstimate: '150.00',
          totalRateEstimateInBookingCurrency: '930.00',
        },
        paymentSplit: {
          hasSplit: true,
          currencyLocal: 'EUR',
          totalBRL: 930.0,
          totalLocal: 150.0,
          online: { subtotalBRL: 744.0, subtotalLocal: 120.0 },
          counter: { subtotalBRL: 186.0, subtotalLocal: 30.0 },
        },
      },
    },
  });

  const direct = computeReservationMetrics(raw);
  const prepared = buildPreparedReportRow(raw);

  assert.equal(prepared.metrics.amountBRL, direct.amountBRL);
  assert.equal(prepared.metrics.amountEUR, direct.amountEUR);
  assert.equal(prepared.metrics.onlinePaidBRL, direct.onlinePaidBRL);
  assert.equal(prepared.metrics.counterDueBRL, direct.counterDueBRL);
  assert.equal(prepared.metrics.totalGeralBRL, direct.totalGeralBRL);
  assert.equal(prepared.metrics.currencyLocal, direct.currencyLocal);
  assert.equal(prepared.metrics.isCreditCard, direct.isCreditCard);
  assert.equal(prepared.metrics.isActive, direct.isActive);
  assert.equal(prepared.metrics.days, direct.days);
});

test('filterAndSummarizeReportRows filtra status, opStatus, datas BRT e pagina mantendo KPIs totais', () => {
  const rows = [
    buildPreparedReportRow(makeRawReservation({
      id: '1',
      resNumber: '1001',
      status: 'CONFIRMED_PREPAID',
      operationalStatus: 'S',
      amountInCents: 100000,
      createdAt: new Date('2026-12-01T12:00:00-03:00'),
      customerData: {
        paymentMethod: 'CREDIT',
        nome: 'A',
        booking: { pickupStation: 'FRAT01', returnStation: 'FRAT01', duration: 2, car: { currency: 'EUR', exchangeRate: '5', totalRateEstimate: '200', totalRateEstimateInBookingCurrency: '1000' } },
      },
    })),
    buildPreparedReportRow(makeRawReservation({
      id: '2',
      resNumber: '1002',
      status: 'CONFIRMED_PREPAID',
      operationalStatus: 'CO',
      amountInCents: 50000,
      createdAt: new Date('2026-12-05T12:00:00-03:00'),
      customerData: {
        paymentMethod: 'PIX',
        nome: 'B',
        booking: { pickupStation: 'LIST01', returnStation: 'LIST01', duration: 3, car: { currency: 'EUR', exchangeRate: '5', totalRateEstimate: '100', totalRateEstimateInBookingCurrency: '500' } },
      },
    })),
    buildPreparedReportRow(makeRawReservation({
      id: '3',
      resNumber: '1003',
      status: 'CONFIRMED_NON_PREPAID',
      operationalStatus: 'S',
      amountInCents: 0,
      createdAt: new Date('2026-12-10T12:00:00-03:00'),
      customerData: {
        paymentMethod: 'BALCAO',
        nome: 'C',
        booking: { pickupStation: 'SAOT01', returnStation: 'SAOT01', duration: 4, car: { currency: 'BRL', exchangeRate: '1', totalRateEstimate: '800', totalRateEstimateInBookingCurrency: '800' } },
      },
    })),
    buildPreparedReportRow(makeRawReservation({
      id: '4',
      resNumber: '1004',
      status: 'PENDING_PIX',
      operationalStatus: 'R',
      amountInCents: 30000,
      createdAt: new Date('2026-12-12T12:00:00-03:00'),
      customerData: {
        paymentMethod: 'PIX',
        nome: 'D',
        booking: { pickupStation: 'OPOT01', returnStation: 'OPOT01', duration: 2, car: { currency: 'EUR', exchangeRate: '6', totalRateEstimate: '50', totalRateEstimateInBookingCurrency: '300' } },
      },
    })),
    buildPreparedReportRow(makeRawReservation({
      id: '5',
      resNumber: '1005',
      status: 'CANCELLED_GREENWAY',
      operationalStatus: 'CC',
      amountInCents: 70000,
      createdAt: new Date('2026-12-15T12:00:00-03:00'),
      customerData: {
        paymentMethod: 'CREDIT',
        nome: 'E',
        booking: { pickupStation: 'FRAT01', returnStation: 'FRAT01', duration: 5, car: { currency: 'EUR', exchangeRate: '5', totalRateEstimate: '140', totalRateEstimateInBookingCurrency: '700' } },
      },
    })),
    buildPreparedReportRow(makeRawReservation({
      id: '6',
      resNumber: '1006',
      status: 'CONFIRMED_PREPAID',
      operationalStatus: 'TD',
      amountInCents: 40000,
      createdAt: new Date('2026-12-20T23:55:00-03:00'),
      customerData: {
        paymentMethod: 'CREDIT',
        nome: 'F',
        booking: { pickupStation: 'FRAT01', returnStation: 'FRAT01', duration: 2, car: { currency: 'EUR', exchangeRate: '5', totalRateEstimate: '80', totalRateEstimateInBookingCurrency: '400' } },
      },
    })),
  ];

  // Todos os registros paginados (pageSize = 2) -> KPIs devem somar todas as filtradas
  const all = filterAndSummarizeReportRows(rows, { page: 1, pageSize: 2 });
  assert.equal(all.total, 6);
  assert.equal(all.totalPages, 3);
  assert.equal(all.items.length, 2);
  assert.equal(all.summary.activeCount, 3);
  assert.equal(all.summary.pendingPixCount, 1);
  assert.equal(all.summary.cancelledCount, 2); // CANCELLED_GREENWAY/CC + TD
  assert.equal(all.summary.totalActiveBRL, 2300); // 1000 + 500 + 800
  assert.equal(all.summary.totalActiveCreditBRL, 1000);
  assert.equal(all.summary.totalActivePixBRL, 500);
  assert.equal(all.summary.totalActiveCounterBRL, 800);
  assert.equal(all.summary.totalCancelledBRL, 1100); // 700 + 400
  assert.equal(all.summary.totalPendingPixBRL, 300);
  assert.equal(all.summary.countMomentary, 2); // 1001(S) + 1003(S)
  assert.equal(all.summary.countCheckedOut, 1); // 1002(CO)

  // Filtro PIX_PAID
  const pixPaid = filterAndSummarizeReportRows(rows, { status: 'PIX_PAID' });
  assert.equal(pixPaid.total, 1);
  assert.equal(pixPaid.items[0].id, '2');

  // Filtro CREDIT_CARD (exclui PIX)
  const credit = filterAndSummarizeReportRows(rows, { status: 'CREDIT_CARD' });
  assert.equal(credit.total, 2);
  assert.deepEqual(credit.items.map(r => r.id), ['1', '6']);

  // Filtro CANCELLED (CANCELLED ou CANCELLED_GREENWAY)
  const cancelled = filterAndSummarizeReportRows(rows, { status: 'CANCELLED' });
  assert.equal(cancelled.total, 1);
  assert.equal(cancelled.summary.totalActiveBRL, 700); // targetCount = cancelled

  // Filtro PENDING_PIX
  const pending = filterAndSummarizeReportRows(rows, { status: 'PENDING_PIX' });
  assert.equal(pending.total, 1);
  assert.equal(pending.summary.totalActiveBRL, 300); // targetCount = pendingPix

  // Filtro operationalStatus DONE / CO / ACTIVE
  assert.equal(filterAndSummarizeReportRows(rows, { operationalStatus: 'CO' }).total, 1);
  assert.equal(filterAndSummarizeReportRows(rows, { operationalStatus: 'DONE' }).total, 3); // CO + CC + TD
  assert.equal(filterAndSummarizeReportRows(rows, { operationalStatus: 'ACTIVE' }).total, 3); // S + S + R

  // Filtro de data em BRT (2026-12-20 23:55 -03:00 deve entrar em 2026-12-20)
  const brtDay = filterAndSummarizeReportRows(rows, { startDate: '2026-12-20', endDate: '2026-12-20' });
  assert.equal(brtDay.total, 1);
  assert.equal(brtDay.items[0].id, '6');

  // Página além do limite volta para última página válida
  const outOfRange = filterAndSummarizeReportRows(rows, { page: 99, pageSize: 2 });
  assert.equal(outOfRange.page, 3);
  assert.equal(outOfRange.items.length, 2);
});
