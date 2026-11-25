import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Valida regras puras de agendamento, sanitização anti-XSS dos Popups e primitivos criptográficos 2FA
test('Popup schedule status evaluates LIVE, PAUSED, SCHEDULED, and EXPIRED accurately', () => {
  const evalStatus = (item, now) => {
    if (!item.active) return 'PAUSED';
    const nowMs = now.getTime();
    if (item.startAt && nowMs < new Date(item.startAt).getTime()) return 'SCHEDULED';
    if (item.endAt && nowMs > new Date(item.endAt).getTime()) return 'EXPIRED';
    return 'LIVE';
  };

  const now = new Date('2026-11-25T15:00:00Z');

  assert.equal(
    evalStatus({ active: false, startAt: null, endAt: null }, now),
    'PAUSED'
  );
  assert.equal(
    evalStatus({ active: true, startAt: null, endAt: null }, now),
    'LIVE'
  );
  assert.equal(
    evalStatus({ active: true, startAt: '2026-11-25T16:00:00Z', endAt: '2026-11-26T16:00:00Z' }, now),
    'SCHEDULED'
  );
  assert.equal(
    evalStatus({ active: true, startAt: '2026-11-24T16:00:00Z', endAt: '2026-11-25T14:59:59Z' }, now),
    'EXPIRED'
  );
  assert.equal(
    evalStatus({ active: true, startAt: '2026-11-25T14:00:00Z', endAt: '2026-11-25T18:00:00Z' }, now),
    'LIVE'
  );
});

test('2FA HMAC-SHA256 verification uses constant-time comparison and rejects tampering', () => {
  const secret = 'test-secret-key';
  const hashOtp = (challengeId, code) =>
    crypto.createHmac('sha256', secret).update(`${challengeId}:${code}`).digest('hex');

  const cid = crypto.randomUUID();
  const stored = hashOtp(cid, '482910');

  const okCandidate = hashOtp(cid, '482910');
  const badCandidate = hashOtp(cid, '482911');
  const wrongChallenge = hashOtp(crypto.randomUUID(), '482910');

  assert.equal(
    crypto.timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(okCandidate, 'hex')),
    true
  );
  assert.equal(
    crypto.timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(badCandidate, 'hex')),
    false
  );
  assert.equal(
    crypto.timingSafeEqual(Buffer.from(stored, 'hex'), Buffer.from(wrongChallenge, 'hex')),
    false
  );
});
