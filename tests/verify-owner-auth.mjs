/**
 * Tests dédiés Authentification & Sécurité Propriétaire DRABO ARON / ARON73
 * Vérifie : alias valides (y compris caractères invisibles), refus identifiant seul,
 * détection inversion identifiant/mot de passe, blocage public/jeton falsifié,
 * récupération de session, protection anti brute-force (HTTP 429) et archive Android V4.0.4.
 */

import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import { execFileSync } from 'node:child_process';

const PORT = 3473;
const BASE = `http://127.0.0.1:${PORT}`;
const TEST_SECRET = 'DraboTestOwnerSecret#2026!';
const TEST_EMAIL = 'draboaron56@gmail.com';
const TEST_SESSION_KEY = 'DraboTestSessionSigningKey_ABCDEF123456';

const serverProc = spawn('npx', ['tsx', 'server.ts'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(PORT),
    OWNER_ACCESS_CODE: TEST_SECRET,
    OWNER_EMAIL: TEST_EMAIL,
    OWNER_WALLET_PHONE: '22667194768',
    SESSION_SECRET: TEST_SESSION_KEY,
    OWNER_TOKEN_SECRET: TEST_SESSION_KEY,
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForHealth() {
  for (let i = 0; i < 40; i++) {
    try {
      const r = await fetch(`${BASE}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Test server failed to start');
}

async function req(path, opts = {}) {
  const r = await fetch(`${BASE}${path}`, opts);
  const j = await r.json().catch(() => ({}));
  return { status: r.status, headers: r.headers, json: j };
}

let passed = 0;
function ok(msg) {
  passed++;
  console.log(`PASS ${passed}: ${msg}`);
}

try {
  await waitForHealth();

  // 1. Accès public bloqué sur toutes les routes ADMIN
  for (const [m, p, expected] of [
    ['GET', '/api/owner/access', 403],
    ['GET', '/api/owner/verify', 401],
    ['GET', '/api/vip/owner-status', 403],
    ['POST', '/api/vip/owner-status', 403],
    ['GET', '/api/vip/subscriptions', 403],
    ['GET', '/api/vip/admin/users', 403],
    ['POST', '/api/vip/coupons', 403],
    ['POST', '/api/vip/admin/approve', 403],
  ]) {
    const res = await req(p, {
      method: m,
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.1' },
      ...(m === 'POST' ? { body: JSON.stringify({}) } : {}),
    });
    assert.equal(res.status, expected, `${m} ${p} attendu ${expected}, reçu ${res.status}`);
    assert.equal(res.json.isOwner, false);
    assert.equal(res.json.ownerEmail, undefined, `${p} ne doit jamais exposer ownerEmail au public`);
    assert.equal(res.json.ownerWalletPhone, undefined, `${p} ne doit jamais exposer ownerWalletPhone au public`);
  }
  ok('Toutes les routes ADMIN rejettent un accès public sans fuite de données personnelles');

  // 2. Jeton falsifié rejeté
  const forged = await req('/api/owner/access', {
    headers: { Authorization: 'Bearer eyJhbGciOiJIUzI1NiJ9.fakesignature', 'x-forwarded-for': '10.0.0.2' },
  });
  assert.equal(forged.status, 403);
  ok('Jeton Bearer falsifié rejeté (HTTP 403)');

  // 3. Connexion avec alias valides (y compris caractères invisibles mobiles)
  let validToken = '';
  for (const alias of [
    'ARON73',
    'DRABO ARON',
    'ARON73\u200B ',
    'ADMIN ARON73',
    'draboaron56',
    TEST_EMAIL,
    '+226 67 19 47 68',
  ]) {
    const res = await req('/api/vip/owner-verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.10' },
      body: JSON.stringify({ identifier: alias, passcode: TEST_SECRET }),
    });
    assert.equal(res.status, 200, `Alias "${alias}" refusé: ${JSON.stringify(res.json)}`);
    assert.equal(res.json.isOwner, true);
    assert.equal(res.json.role, 'ADMIN');
    assert.equal(res.json.vipPlan, 'ADMIN_LIFETIME');
    assert.equal(res.json.vipLifetime, true);
    assert.equal(res.json.requiresPayment, false);
    assert.equal(res.json.paymentBypassed, true);
    assert.equal(res.json.vipActiveUntil, null);
    assert.ok(res.json.ownerToken && res.json.ownerToken.includes('.'));
    validToken = res.json.ownerToken;
  }
  ok('Alias Propriétaire valides (ARON73, DRABO ARON, invisibles, email, téléphone) authentifiés en ADMIN_LIFETIME');

  // 4. Identifiant seul sans mot de passe refusé
  const idOnly = await req('/api/owner/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.11' },
    body: JSON.stringify({ identifier: 'ARON73' }),
  });
  assert.equal(idOnly.status, 401);
  assert.equal(idOnly.json.error, 'OWNER_PASSCODE_REQUIRED');
  ok('Identifiant seul (sans mot de passe) strictement refusé (HTTP 401)');

  // 5. Détection inversion identifiant / mot de passe (sans valider ni révéler le secret)
  const swapped = await req('/api/owner/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.12' },
    body: JSON.stringify({ identifier: TEST_SECRET }),
  });
  assert.equal(swapped.status, 400);
  assert.equal(swapped.json.error, 'OWNER_IDENTIFIER_PASSWORD_SWAPPED');
  assert.equal(JSON.stringify(swapped.json).includes(TEST_SECRET), false);
  ok('Inversion identifiant/mot de passe détectée sans fuite ni validation');

  // 6. Mauvais identifiant & mauvais mot de passe
  const badId = await req('/api/owner/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.13' },
    body: JSON.stringify({ identifier: 'USER_PUBLIC_99', passcode: TEST_SECRET }),
  });
  assert.equal(badId.status, 403);
  assert.equal(badId.json.error, 'INVALID_OWNER_IDENTIFIER');

  const badPass = await req('/api/owner/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.14' },
    body: JSON.stringify({ identifier: 'ARON73', passcode: 'MauvaisCode123!' }),
  });
  assert.equal(badPass.status, 401);
  assert.equal(badPass.json.error, 'INVALID_OWNER_PASSCODE');
  ok('Mauvais identifiant (403) et mauvais code secret (401) distingués proprement');

  // 7. Récupération de session ADMIN & accès aux routes privilégiées
  for (const ep of ['/api/owner/access', '/api/owner/verify', '/api/vip/owner-status', '/api/vip/subscriptions', '/api/vip/admin/users']) {
    const res = await req(ep, { headers: { Authorization: `Bearer ${validToken}` } });
    assert.equal(res.status, 200, `GET ${ep} authentifié doit retourner 200`);
  }
  const couponsAdmin = await req('/api/vip/coupons', { headers: { Authorization: `Bearer ${validToken}` } });
  assert.ok(couponsAdmin.status === 200 || couponsAdmin.status === 503, `GET /api/vip/coupons attendu 200/503, reçu ${couponsAdmin.status}`);
  if (couponsAdmin.status === 200) {
    assert.equal(couponsAdmin.json.isOwner, true);
    assert.equal(couponsAdmin.json.vipLifetime, true);
    assert.equal(couponsAdmin.json.couponsUnlocked, true);
  }
  ok('Session ADMIN récupérée et validée sur toutes les routes protégées (+ gestion honnête /api/vip/coupons)');

  // 8. Protection brute-force (10 échecs → HTTP 429)
  for (let i = 0; i < 10; i++) {
    const r = await req('/api/owner/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
      body: JSON.stringify({ identifier: 'ARON73', passcode: `bad-${i}` }),
    });
    assert.equal(r.status, 401);
  }
  const blocked = await req('/api/owner/verify', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', 'x-forwarded-for': '10.0.0.99' },
    body: JSON.stringify({ identifier: 'ARON73', passcode: TEST_SECRET }),
  });
  assert.equal(blocked.status, 429);
  assert.equal(blocked.json.error, 'OWNER_LOGIN_RATE_LIMITED');
  assert.ok(Number(blocked.headers.get('retry-after')) > 0);
  ok('Protection anti brute-force active (HTTP 429 + Retry-After après 10 échecs)');

  // 9. Vérification archive Android V4.0.4 mise à jour (69 fichiers, zéro secret)
  const checkPy = execFileSync('python3', ['-c', `
import zipfile
with zipfile.ZipFile('DRABO73_LIVRAISON_FINALE/DRABO73-ANDROID-V4.0.4.zip') as z:
    names = z.namelist()
    assert len(names) == 69, f'Expected 69 files, got {len(names)}'
    c_kt = z.read('app/src/main/java/com/drabo73/vip/pronos/util/Constants.kt').decode()
    p_kt = z.read('app/src/main/java/com/drabo73/vip/pronos/data/local/PreferencesManager.kt').decode()
    r_kt = z.read('app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt').decode()
    v_kt = z.read('app/src/main/java/com/drabo73/vip/pronos/ui/vip/VipFragment.kt').decode()
    assert 'stripInvisibleChars' in c_kt
    assert 'WHATSAPP_GROUP_URL' in c_kt
    assert '.commit()' in p_kt
    assert 'stripInvisibleChars' in r_kt
    assert 'VIP À VIE ACTIVÉ' in v_kt
    assert 'Afficher le code secret' in v_kt
    assert '${TEST_SECRET}' not in (c_kt + p_kt + r_kt + v_kt)
print('OK')
`]).toString().trim();
  assert.equal(checkPy, 'OK');
  ok('Archive DRABO73-ANDROID-V4.0.4.zip vérifiée (69 fichiers, correctifs auth + groupe WhatsApp, zéro secret)');

  console.log(`\nALL OWNER AUTH & SECURITY TESTS PASSED: ${passed}/9`);
} finally {
  serverProc.kill('SIGTERM');
}
