import test from 'node:test';
import assert from 'node:assert/strict';

// Espelho das regras de src/lib/termsUrlPolicy.ts (mantido em sincronia)
const HOSTS = ['europcar.com', 'europcar.com.br', 'europcar.pt', 'europcar.it', 'europcar.es', 'europcar.fr', 'europcar.de', 'europcar.co.uk'];
function isTrusted(raw) {
  if (!raw) return false;
  const v = raw.trim();
  if (/^\/(api\/terms\/(reserva|pais|brasil)|uploads\/[A-Za-z0-9._-]+\.pdf)$/.test(v)) return true;
  let u;
  try { u = new URL(v); } catch { return false; }
  if (u.protocol !== 'https:' || u.username || u.password) return false;
  if (u.port && u.port !== '443') return false;
  const h = u.hostname.toLowerCase().replace(/\.$/, '');
  return HOSTS.some((a) => h === a || h.endsWith(`.${a}`));
}

test('Links de termos: aceita apenas domínios oficiais Europcar em HTTPS', () => {
  assert.equal(isTrusted('https://www.europcar.com/en-us/legal-pages/termsAndConditions'), true);
  assert.equal(isTrusted('https://europcar.com.br/termos'), true);
  assert.equal(isTrusted('/api/terms/pais'), true);
  assert.equal(isTrusted('/uploads/politica-privacidade-1.pdf'), true);

  assert.equal(isTrusted('http://www.europcar.com/termos'), false);
  assert.equal(isTrusted('https://europcar.com.br.site-falso.com/termos'), false);
  assert.equal(isTrusted('https://europcar-brasil.com/termos'), false);
  assert.equal(isTrusted('https://www.europcar.com@golpe.com/'), false);
  assert.equal(isTrusted('javascript:alert(1)'), false);
  assert.equal(isTrusted('data:text/html,<script>alert(1)</script>'), false);
  assert.equal(isTrusted('https://bit.ly/abc'), false);
  assert.equal(isTrusted('/uploads/../../etc/passwd'), false);
});

test('Assinatura binária: só PDF/DOC/DOCX verdadeiros são reconhecidos', () => {
  const detect = (buf) => {
    if (buf.subarray(0, 5).toString('latin1') === '%PDF-') return 'pdf';
    if (buf[0] === 0xd0 && buf[1] === 0xcf && buf[2] === 0x11 && buf[3] === 0xe0) return 'doc';
    if (buf[0] === 0x50 && buf[1] === 0x4b && buf.toString('latin1').includes('word/')) return 'docx';
    return null;
  };
  assert.equal(detect(Buffer.from('%PDF-1.7\n...')), 'pdf');
  assert.equal(detect(Buffer.from('<html><script>steal()</script></html>')), null);
  assert.equal(detect(Buffer.from('<svg onload=alert(1)>')), null);
});
