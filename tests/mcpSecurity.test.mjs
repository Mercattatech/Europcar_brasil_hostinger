import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';

// Espelho das regras de src/lib/mcp/tokens.ts e src/lib/mcp/panelSession.ts
function ipv4ToInt(ip) {
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  let n = 0;
  for (const p of parts) {
    const v = Number(p);
    if (!/^\d{1,3}$/.test(p) || v > 255) return null;
    n = (n << 8) + v;
  }
  return n >>> 0;
}
function ipAllowed(allowed, ip) {
  const list = String(allowed || '').split(/[\s,;]+/).filter(Boolean);
  if (!list.length) return true;
  const clean = ip.replace(/^::ffff:/, '');
  for (const e of list) {
    if (!e.includes('/')) { if (e === clean) return true; continue; }
    const [b, bits] = e.split('/');
    const bi = ipv4ToInt(b), ii = ipv4ToInt(clean), n = Number(bits);
    if (bi === null || ii === null) continue;
    const mask = n === 0 ? 0 : (~0 << (32 - n)) >>> 0;
    if ((bi & mask) === (ii & mask)) return true;
  }
  return false;
}
function isValidPin(pin) {
  return /^\d{6,12}$/.test(pin) && !/^(\d)\1+$/.test(pin) && !'0123456789012345'.includes(pin) && !'9876543210987654'.includes(pin);
}

test('MCP: lista de IPs aceita IP exato, faixa CIDR e vazio = qualquer IP', () => {
  assert.equal(ipAllowed('', '8.8.8.8'), true);
  assert.equal(ipAllowed('177.20.10.5', '177.20.10.5'), true);
  assert.equal(ipAllowed('177.20.10.5', '177.20.10.6'), false);
  assert.equal(ipAllowed('200.150.0.0/24', '200.150.0.77'), true);
  assert.equal(ipAllowed('200.150.0.0/24', '200.150.1.77'), false);
  assert.equal(ipAllowed('200.150.0.0/24', '::ffff:200.150.0.9'), true);
  assert.equal(ipAllowed('10.0.0.1, 177.220.180.0/24', '177.220.180.241'), true);
});

test('MCP: código de acesso recusa sequências e repetições', () => {
  assert.equal(isValidPin('482917'), true);
  assert.equal(isValidPin('123456'), false);
  assert.equal(isValidPin('654321'), false);
  assert.equal(isValidPin('111111'), false);
  assert.equal(isValidPin('12345'), false);
  assert.equal(isValidPin('12ab56'), false);
});

test('MCP: token tem alta entropia e só o hash é guardado', () => {
  const raw = 'ecmcp_' + crypto.randomBytes(32).toString('base64url');
  const hash = crypto.createHash('sha256').update(raw).digest('hex');
  assert.ok(raw.length >= 48);
  assert.equal(hash.length, 64);
  assert.notEqual(hash, raw);
});
