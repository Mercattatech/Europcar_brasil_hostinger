import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildReservationEventRecord,
  mapOperationalStatusToEventType,
} from '../src/lib/reservations/reservationEventBuilder.ts';
import {
  ALL_RESERVATION_EVENT_TYPES,
  buildRecoveryWebhookPayload,
  getDefaultRecoveryConfig,
  isValidWebhookUrl,
  mergeRecoveryConfig,
  renderRecoveryMessage,
} from '../src/lib/reservations/recoveryConfig.ts';
import {
  MOVIMENTACOES_MCP_TOOLS,
  MOVIMENTACOES_MCP_TOOL_NAMES,
  MOVIMENTACOES_MCP_WRITE_TOOL_NAMES,
} from '../src/lib/mcp/movimentacoesToolDefs.ts';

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

test('recoveryConfig fornece templates padrão para todos os 10 status e faz merge defensivo', () => {
  const defaults = getDefaultRecoveryConfig();
  for (const evType of ALL_RESERVATION_EVENT_TYPES) {
    assert.ok(defaults.templates[evType], `Template ausente para ${evType}`);
    assert.ok(defaults.templates[evType].message.length > 20);
  }
  assert.equal(defaults.templates.CANCELADA.enabled, true);
  assert.equal(defaults.templates.NO_SHOW.enabled, true);
  assert.equal(defaults.templates.PIX_GERADO.enabled, true);
  assert.equal(defaults.templates.EMITIDA.enabled, false);

  const merged = mergeRecoveryConfig(JSON.stringify({
    webhookUrl: 'https://n8n.exemplo.com/webhook/europcar',
    webhookEnabled: true,
    templates: {
      CANCELADA: { enabled: false, message: 'Oi {{primeiro_nome}}!' },
    },
  }));
  assert.equal(merged.webhookUrl, 'https://n8n.exemplo.com/webhook/europcar');
  assert.equal(merged.webhookEnabled, true);
  assert.equal(merged.templates.CANCELADA.enabled, false);
  assert.equal(merged.templates.CANCELADA.message, 'Oi {{primeiro_nome}}!');
  assert.ok(merged.templates.NO_SHOW.message.length > 20);
});

test('renderRecoveryMessage, isValidWebhookUrl e buildRecoveryWebhookPayload montam payload completo para n8n', () => {
  assert.equal(isValidWebhookUrl('https://n8n.minhaempresa.com/webhook/abc'), true);
  assert.equal(isValidWebhookUrl('http://localhost:5678/webhook-test/abc'), true);
  assert.equal(isValidWebhookUrl('ftp://invalido.com'), false);
  assert.equal(isValidWebhookUrl('javascript:alert(1)'), false);

  const cfg = getDefaultRecoveryConfig();
  cfg.templates.CANCELADA.message =
    'Olá {{primeiro_nome}}, reserva {{reserva}} em {{estacao_retirada}} dia {{data_retirada}} valor {{valor_total}} ({{cupom}}).';

  const payload = buildRecoveryWebhookPayload(
    {
      id: 'ev-1',
      eventType: 'CANCELADA',
      eventAt: '2026-12-10T23:00:00.000Z',
      source: 'CANCEL_API',
      reason: 'Cliente cancelou',
      resNumber: '1209998887',
      merchantOrderId: 'ORD999',
      customerName: 'Carlos Alberto',
      customerEmail: 'carlos@exemplo.com',
      customerPhone: '(11) 98765-4321',
      pickupStation: 'FCOT01',
      pickupDate: '2027-01-15',
      returnDate: '2027-01-20',
      clientTotalBrl: 1234.56,
      couponCode: 'EURO5',
    },
    cfg,
    'AUTO'
  );

  assert.equal(payload.trigger, 'AUTO');
  assert.equal(payload.customer.firstName, 'Carlos');
  assert.equal(payload.customer.phoneDigits, '5511987654321');
  assert.ok(payload.customer.whatsappUrl?.startsWith('https://wa.me/5511987654321?text='));
  assert.equal(
    payload.recovery.renderedMessage,
    'Olá Carlos, reserva 1209998887 em FCOT01 dia 15/01/2027 valor R$ 1.234,56 (EURO5).'
  );
  assert.equal(
    renderRecoveryMessage('Teste {{nome_completo}}', { eventType: 'EMITIDA', customerName: 'Ana Paula' }),
    'Teste Ana Paula'
  );
});

test('Catálogo MCP registra todas as 9 ferramentas novas e separa corretamente leitura vs escrita', () => {
  const expectedNames = [
    'consultar_comissoes_xrs',
    'consultar_movimentacoes',
    'executar_backfill_movimentacoes',
    'consultar_config_recuperacao',
    'configurar_mensagem_recuperacao',
    'configurar_webhook_n8n',
    'disparar_webhook_n8n',
    'listar_promocoes_cid',
    'gerenciar_promocao_cid',
  ];
  assert.equal(MOVIMENTACOES_MCP_TOOLS.length, 9);
  for (const name of expectedNames) {
    assert.ok(MOVIMENTACOES_MCP_TOOL_NAMES.has(name), `Falta ferramenta MCP: ${name}`);
    const def = MOVIMENTACOES_MCP_TOOLS.find((t) => t.name === name);
    assert.ok(def && def.description.length > 15 && def.inputSchema?.type === 'object');
  }

  const writeSet = new Set(MOVIMENTACOES_MCP_WRITE_TOOL_NAMES);
  assert.deepEqual(Array.from(writeSet).sort(), [
    'configurar_mensagem_recuperacao',
    'configurar_webhook_n8n',
    'disparar_webhook_n8n',
    'executar_backfill_movimentacoes',
    'gerenciar_promocao_cid',
  ]);
  assert.equal(writeSet.has('consultar_comissoes_xrs'), false);
  assert.equal(writeSet.has('consultar_movimentacoes'), false);
  assert.equal(writeSet.has('consultar_config_recuperacao'), false);
  assert.equal(writeSet.has('listar_promocoes_cid'), false);
});
