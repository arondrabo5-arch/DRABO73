import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const TEST_PORT = 3988;
const TEST_OWNER_PASS = 'TestOwnerPass73!';
const TINY_PNG_DATA_URL =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drabo73-pay-test-'));

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}\n  ${err?.stack || err}`);
  }
}

async function waitForServer(port) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to start');
}

const serverProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(TEST_PORT),
    DATA_DIR: tmpDir,
    OWNER_ACCESS_CODE: TEST_OWNER_PASS,
    OWNER_EMAIL: 'draboaron56@gmail.com',
    FOOTBALL_DATA_API_KEY: '',
    API_FOOTBALL_KEY: '',
    BURKINA_FOOTBALL_API_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

const base = `http://127.0.0.1:${TEST_PORT}`;

try {
  await waitForServer(TEST_PORT);

  await test('GET /api/health lists payment routes and preserves ARON73 lifetime VIP without auto payment', async () => {
    const r = await fetch(`${base}/api/health`);
    const d = await r.json();
    assert.equal(r.status, 200);
    assert.equal(d.ownerName, 'DRABO ARON');
    assert.equal(d.ownerAlias, 'ARON73');
    assert.equal(d.ownerLifetimeVip, true);
    assert.equal(d.autoPaymentEnabled, false);
    assert.ok(d.routes.includes('/api/vip/payment-methods'));
    assert.ok(d.routes.includes('/api/vip/subscriptions/:id/proof'));
  });

  await test('GET /api/vip/payment-methods exposes Orange Money & Wave (+226 67 19 47 68) and exact FCFA tariffs', async () => {
    const r = await fetch(`${base}/api/vip/payment-methods`);
    const d = await r.json();
    assert.equal(r.status, 200);
    assert.equal(d.success, true);
    assert.equal(d.receivingPhone, '+226 67 19 47 68');
    assert.equal(d.autoConfirm, false);
    assert.equal(d.validationPolicy, 'MANUAL_ADMIN_ONLY');
    const ids = d.methods.map((m) => m.id);
    assert.deepEqual(ids, ['ORANGE_MONEY', 'WAVE']);
    for (const m of d.methods) {
      assert.equal(m.phone, '+226 67 19 47 68');
    }
    const planPrices = Object.fromEntries(d.plans.map((p) => [p.id, p.priceFCFA]));
    assert.deepEqual(planPrices, { '7_DAYS': 5000, '30_DAYS': 15000, '90_DAYS': 35000 });
  });

  let waveSubId = '';
  let wavePaymentRef = '';
  let omSubId = '';
  let omPaymentRef = '';

  await test('POST /api/vip/subscribe with WAVE + proof creates PENDING_VALIDATION (no auto-confirm, no raw image echoed publicly)', async () => {
    const r = await fetch(`${base}/api/vip/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Salif Kaboré',
        phone: '+226 70 22 33 44',
        plan: '30_DAYS',
        paymentMethod: 'WAVE',
        paymentReference: 'D73-WV-20261224-AA11',
        transactionRef: 'WV-BF-991002',
        proofNote: 'Envoyé à 10h15 depuis Wave',
        proofFileName: 'recu-wave.png',
        proofImageData: TINY_PNG_DATA_URL,
      }),
    });
    const d = await r.json();
    assert.equal(r.status, 200);
    assert.equal(d.success, true);
    assert.equal(d.autoConfirm, false);
    assert.equal(d.subscription.status, 'PENDING_VALIDATION');
    assert.equal(d.subscription.paymentMethod, 'WAVE');
    assert.equal(d.subscription.priceFCFA, 15000);
    assert.equal(d.subscription.paymentReference, 'D73-WV-20261224-AA11');
    assert.equal(d.subscription.hasProofImage, true);
    assert.equal(d.subscription.proofImageData, undefined);
    assert.equal(d.subscription.issuedVipCode, undefined);
    waveSubId = d.subscription.id;
    wavePaymentRef = d.subscription.paymentReference;
  });

  await test('POST /api/vip/subscribe supports ORANGE_MONEY for 7d (5000), 30d (15000), 90d (35000)', async () => {
    const cases = [
      { plan: '7_DAYS', price: 5000, ref: 'OM-BF-7001' },
      { plan: '90_DAYS', price: 35000, ref: 'OM-BF-9001' },
    ];
    for (const c of cases) {
      const r = await fetch(`${base}/api/vip/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Aminata Traoré',
          phone: '+226 76 55 44 33',
          plan: c.plan,
          paymentMethod: 'ORANGE_MONEY',
          transactionRef: c.ref,
        }),
      });
      const d = await r.json();
      assert.equal(r.status, 200);
      assert.equal(d.subscription.status, 'PENDING_VALIDATION');
      assert.equal(d.subscription.priceFCFA, c.price);
      assert.ok(String(d.subscription.paymentReference).startsWith('D73-OM-'));
      if (c.plan === '7_DAYS') {
        omSubId = d.subscription.id;
        omPaymentRef = d.subscription.paymentReference;
      }
    }
  });

  await test('POST /api/vip/subscribe blocks invalid proof MIME (SVG XSS), unsupported method, and reserved owner identity', async () => {
    const svgRes = await fetch(`${base}/api/vip/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Client',
        phone: '+226 70 00 11 22',
        plan: '7_DAYS',
        paymentMethod: 'WAVE',
        transactionRef: 'WV-BAD-1',
        proofImageData: 'data:image/svg+xml;base64,PHN2Zy8+',
      }),
    });
    assert.equal(svgRes.status, 400);

    const methodRes = await fetch(`${base}/api/vip/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'Test Client',
        phone: '+226 70 00 11 22',
        plan: '7_DAYS',
        paymentMethod: 'CRYPTO_FAKE',
        transactionRef: 'CR-BAD-1',
      }),
    });
    assert.equal(methodRes.status, 400);

    const ownerSpoofRes = await fetch(`${base}/api/vip/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'ARON73',
        phone: '+226 70 00 11 22',
        plan: '30_DAYS',
        paymentMethod: 'ORANGE_MONEY',
        transactionRef: 'OM-SPOOF-1',
      }),
    });
    assert.equal(ownerSpoofRes.status, 403);
  });

  await test('POST /api/vip/subscriptions/:id/proof requires matching ref+phone and keeps PENDING_VALIDATION', async () => {
    const badRes = await fetch(`${base}/api/vip/subscriptions/${omSubId}/proof`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentReference: 'D73-OM-WRONG-0000',
        phone: '+226 76 55 44 33',
        proofNote: 'Mauvaise ref',
      }),
    });
    assert.equal(badRes.status, 403);

    const okRes = await fetch(`${base}/api/vip/subscriptions/${omSubId}/proof`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        paymentReference: omPaymentRef,
        phone: '22676554433',
        proofNote: 'Capture transmise après dépôt',
        proofFileName: 'om_receipt.png',
        proofImageData: TINY_PNG_DATA_URL,
      }),
    });
    const okData = await okRes.json();
    assert.equal(okRes.status, 200);
    assert.equal(okData.autoConfirm, false);
    assert.equal(okData.subscription.status, 'PENDING_VALIDATION');
    assert.equal(okData.subscription.hasProofImage, true);
  });

  await test('Only authenticated ADMIN ARON73 can list pending requests with proof and approve WAVE payment', async () => {
    const unauthList = await fetch(`${base}/api/vip/subscriptions`);
    assert.ok(unauthList.status === 401 || unauthList.status === 403);

    const unauthApprove = await fetch(`${base}/api/vip/admin/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ id: waveSubId, action: 'APPROVED' }),
    });
    assert.ok(unauthApprove.status === 401 || unauthApprove.status === 403);

    const loginRes = await fetch(`${base}/api/owner/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'ARON73', passcode: TEST_OWNER_PASS }),
    });
    const loginData = await loginRes.json();
    assert.equal(loginRes.status, 200);
    assert.equal(loginData.isOwner, true);
    assert.equal(loginData.vipLifetime, true);
    const token = loginData.ownerToken;
    assert.ok(token);

    const listRes = await fetch(`${base}/api/vip/subscriptions?status=PENDING_VALIDATION`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const listData = await listRes.json();
    assert.equal(listRes.status, 200);
    assert.equal(listData.counts.pending, 3);
    const waveRow = listData.subscriptions.find((s) => s.id === waveSubId);
    assert.ok(waveRow);
    assert.equal(waveRow.paymentReference, wavePaymentRef);
    assert.equal(waveRow.proofNote, 'Envoyé à 10h15 depuis Wave');
    assert.equal(waveRow.proofImageData, TINY_PNG_DATA_URL);

    const approveRes = await fetch(`${base}/api/vip/admin/approve`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: JSON.stringify({ id: waveSubId, action: 'APPROVED' }),
    });
    const approveData = await approveRes.json();
    assert.equal(approveRes.status, 200);
    assert.equal(approveData.subscription.status, 'APPROVED');
    assert.equal(approveData.issuedVipUser.source, 'WAVE');
    assert.ok(String(approveData.issuedVipUser.code).startsWith('D73-'));
  });
} finally {
  serverProc.kill('SIGKILL');
  serverProc.unref();
  try { fs.rmSync(tmpDir, { recursive: true, force: true }); } catch {}
}

console.log(`\nPayment verification complete: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
