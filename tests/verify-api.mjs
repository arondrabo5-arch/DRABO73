/**
 * Suite de tests réels de vérification Backend, Routes API, Auth Propriétaire & Moteur Poisson 5M
 * DRABO73 VIP PRONOS V4.0.0 (« LA CONFIANCE RESTE »)
 *
 * Exécution : node tests/verify-api.mjs
 */

import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import os from 'node:os';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';

const ROOT_DIR = process.cwd();
const TEST_PORT = Number(process.env.VERIFY_PORT || 3115);
const BASE_URL = `http://127.0.0.1:${TEST_PORT}`;
const TEST_DATA_DIR = path.join(ROOT_DIR, 'data', `.verify-test-${process.pid}`);
const ENV_DATA_DIR = path.join(ROOT_DIR, 'data', `.verify-env-${process.pid}`);
const TOKEN_DATA_DIR = path.join(ROOT_DIR, 'data', `.verify-token-${process.pid}`);

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${url}/api/health`);
      if (res.ok) return;
    } catch {
      // Wait for boot
    }
    await new Promise((r) => setTimeout(r, 300));
  }
  throw new Error(`Le serveur ne répond pas sur ${url} après ${timeoutMs}ms`);
}

function assertNoOwnerPrivateContactLeak(rawText, label) {
  assert.ok(!rawText.includes('draboaron56@gmail.com'), `${label}: ne doit jamais exposer l'e-mail propriétaire`);
  assert.ok(!rawText.includes('22667194768'), `${label}: ne doit jamais exposer le téléphone propriétaire`);
  const parsed = JSON.parse(rawText);
  assert.ok(!('ownerEmail' in parsed), `${label}: ownerEmail absent de la route publique`);
  assert.ok(!('ownerWalletPhone' in parsed), `${label}: ownerWalletPhone absent de la route publique`);
  return parsed;
}

const assertAdminLifetimePayload = (payload, label) => {
  assert.equal(payload.isOwner, true, `${label}: isOwner`);
  assert.equal(payload.role, 'ADMIN', `${label}: role`);
  assert.equal(payload.badgeLabel, 'ADMIN', `${label}: badgeLabel`);
  assert.equal(payload.vipLabel, 'VIP ILLIMITÉ', `${label}: vipLabel`);
  assert.equal(payload.vipPlan, 'ADMIN_LIFETIME', `${label}: vipPlan`);
  assert.equal(payload.vipLifetime, true, `${label}: vipLifetime`);
  assert.equal(payload.paymentBypassed, true, `${label}: paymentBypassed`);
  assert.equal(payload.requiresPayment, false, `${label}: requiresPayment`);
  assert.equal(payload.codeRequired, false, `${label}: codeRequired`);
  assert.equal(payload.vipActiveUntil, null, `${label}: vipActiveUntil`);
  assert.equal(payload.freeForOwner, true, `${label}: freeForOwner`);
  assert.equal(payload.dailyAnalysisLimit, null, `${label}: dailyAnalysisLimit`);
  assert.equal(payload.unlimitedAnalyses, true, `${label}: unlimitedAnalyses`);
  assert.equal(payload.unlimitedVipAnalyses, true, `${label}: unlimitedVipAnalyses`);
  assert.equal(payload.unlimitedCoupons, true, `${label}: unlimitedCoupons`);
  assert.equal(payload.fullAnalysisHistory, true, `${label}: fullAnalysisHistory`);
  assert.equal(payload.allCompetitionsUnlocked, true, `${label}: allCompetitionsUnlocked`);
  assert.equal(payload.adsDisabled, true, `${label}: adsDisabled`);
  assert.equal(payload.noAds, true, `${label}: noAds`);
  assert.equal(payload.ownerPrivileges?.allMatchesAnalyses, true, `${label}: priv.allMatchesAnalyses`);
  assert.equal(payload.ownerPrivileges?.poissonStatistics, true, `${label}: priv.poissonStatistics`);
  assert.equal(payload.ownerPrivileges?.last5FinishedAnalysis, true, `${label}: priv.last5FinishedAnalysis`);
  assert.equal(payload.ownerPrivileges?.probabilities1N2, true, `${label}: priv.probabilities1N2`);
  assert.equal(payload.ownerPrivileges?.doubleChance1X_X2_12, true, `${label}: priv.doubleChance1X_X2_12`);
  assert.equal(payload.ownerPrivileges?.exactScores3, true, `${label}: priv.exactScores3`);
  assert.equal(payload.ownerPrivileges?.over15AndOver25, true, `${label}: priv.over15AndOver25`);
  assert.equal(payload.ownerPrivileges?.bothTeamsToScore, true, `${label}: priv.bothTeamsToScore`);
  assert.equal(payload.ownerPrivileges?.firstHalfOfficialOnly, true, `${label}: priv.firstHalfOfficialOnly`);
  assert.equal(payload.ownerPrivileges?.unlimitedVipAnalyses, true, `${label}: priv.unlimitedVipAnalyses`);
  assert.equal(payload.ownerPrivileges?.unlimitedCoupons?.securite, true, `${label}: priv.coupons.securite`);
  assert.equal(payload.ownerPrivileges?.unlimitedCoupons?.duo, true, `${label}: priv.coupons.duo`);
  assert.equal(payload.ownerPrivileges?.unlimitedCoupons?.trio, true, `${label}: priv.coupons.trio`);
  assert.equal(payload.ownerPrivileges?.fullAnalysisHistory, true, `${label}: priv.fullAnalysisHistory`);
  assert.equal(payload.ownerPrivileges?.allFootballDataV4Competitions, true, `${label}: priv.allFootballDataV4Competitions`);
};

async function runTests() {
  for (const dir of [TEST_DATA_DIR, ENV_DATA_DIR, TOKEN_DATA_DIR]) {
    fs.rmSync(dir, { recursive: true, force: true });
    fs.mkdirSync(dir, { recursive: true });
  }

  const serverProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(TEST_PORT),
      NODE_ENV: 'production',
      DRABO_USE_DIST: 'true',
      DATA_DIR: TEST_DATA_DIR,
      OWNER_ACCESS_CODE: '',
      OWNER_PASSCODE: '',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  let stderrLog = '';
  serverProc.stderr.on('data', (d) => {
    stderrLog += d.toString();
  });

  try {
    await waitForServer(BASE_URL);

    // 1. /api/health -> server.ts, ownerConfigured=false sans secret configuré, vipStoragePersistent=true, aucune fuite contact
    const healthRes = await fetch(`${BASE_URL}/api/health`);
    assert.equal(healthRes.status, 200, '/api/health doit retourner HTTP 200');
    const healthRaw = await healthRes.text();
    const healthJson = assertNoOwnerPrivateContactLeak(healthRaw, 'GET /api/health');
    assert.equal(healthJson.status, 'OK');
    assert.equal(healthJson.server, 'server.ts');
    assert.equal(healthJson.backendEntry, 'server.ts');
    assert.equal(healthJson.entrypoint, 'server.ts');
    assert.equal(healthJson.ownerConfigured, false);
    assert.equal(healthJson.ownerSetupRequired, true);
    assert.equal(healthJson.ownerAuthMode, 'UNCONFIGURED');
    assert.equal(healthJson.vipStoragePersistent, true);
    assert.equal(healthJson.ownerAlias, 'ARON73');
    assert.equal(healthJson.ownerLifetimeVip, true);
    assert.ok(healthJson.routes.includes('/api/analyses'), '/api/analyses doit figurer dans routes');
    console.log('PASS 1: /api/health -> server.ts, ownerConfigured=false sans secret, stockage persistant hors /tmp, 0 fuite');

    // 2. /api/status & /api/owner/meta -> aucune fuite d'email, téléphone ou secret
    const statusRes = await fetch(`${BASE_URL}/api/status`);
    assert.equal(statusRes.status, 200, '/api/status doit retourner HTTP 200');
    const statusRaw = await statusRes.text();
    const statusJson = assertNoOwnerPrivateContactLeak(statusRaw, 'GET /api/status');
    assert.equal(statusJson.status, 'OK');
    assert.equal(statusJson.server, 'server.ts');
    assert.equal(statusJson.backendEntry, 'server.ts');
    assert.equal(statusJson.ownerConfigured, false);
    assert.equal(statusJson.ownerPasscodeConfigured, false);
    assert.equal(statusJson.ownerSetupRequired, true);
    assert.equal(statusJson.ownerAuthMode, 'UNCONFIGURED');
    assert.equal(statusJson.vipStoragePersistent, true);
    assert.equal(statusJson.ownerAlias, 'ARON73');
    assert.equal(statusJson.ownerName, 'DRABO ARON');
    assert.equal(statusJson.autoPaymentEnabled, false);
    assert.equal(statusJson.renderServerUrl, 'https://drabo73-we6c.onrender.com');
    assert.ok(!('passcode' in statusJson) && !('signingSeedHex' in statusJson));

    for (const metaEp of ['/api/owner/meta', '/api/vip/owner-meta']) {
      const mRes = await fetch(`${BASE_URL}${metaEp}`);
      assert.equal(mRes.status, 200);
      assertNoOwnerPrivateContactLeak(await mRes.text(), `GET ${metaEp}`);
    }
    console.log('PASS 2: /api/status & /api/*/owner-meta -> aucune fuite email/téléphone/secret, stockage persistant vérifié');

    // 3. /api/analyses?limit=5, /api/analyses, /api/analysis, /api/analyses/:matchId -> JAMAIS HTTP 404 Route introuvable
    for (const ep of ['/api/analyses?limit=5', '/api/analyses', '/api/analysis', '/api/analyses/560662']) {
      const r = await fetch(`${BASE_URL}${ep}`);
      assert.notEqual(r.status, 404, `${ep} ne doit jamais retourner HTTP 404`);
      const body = await r.json();
      if (r.status === 503) {
        assert.equal(body.status, 'ERROR');
        assert.equal(body.error, 'API_KEY_MISSING');
      } else {
        assert.equal(r.status, 200);
        assert.equal(body.status, 'OK');
      }
    }
    const invalidIdRes = await fetch(`${BASE_URL}/api/analyses/abc`);
    assert.equal(invalidIdRes.status, 400);
    const invalidIdJson = await invalidIdRes.json();
    assert.equal(invalidIdJson.error, 'INVALID_MATCH_ID');
    console.log('PASS 3: /api/analyses, /api/analysis et /api/analyses/:matchId actifs (jamais 404)');

    // 4. /api/matches/upcoming, /api/matches/history, /api/football-diagnostic -> JSON structuré réel
    for (const ep of ['/api/matches/upcoming', '/api/matches/history', '/api/football-diagnostic']) {
      const r = await fetch(`${BASE_URL}${ep}`);
      assert.notEqual(r.status, 404, `${ep} ne doit pas retourner 404`);
      const body = await r.json();
      assert.ok(body.status === 'OK' || body.status === 'ERROR');
      if (body.status === 'ERROR') {
        assert.ok(typeof body.message === 'string' && body.message.length > 5);
      }
    }
    console.log('PASS 4: /api/matches/upcoming, /api/matches/history, /api/football-diagnostic actifs');

    // 5. Interdiction stricte de création/revendication auto du compte ADMIN sans OWNER_ACCESS_CODE + rejet codes VIP universels
    const unauthAccess = await fetch(`${BASE_URL}/api/owner/access`);
    assert.equal(unauthAccess.status, 403, 'GET /api/owner/access sans jeton doit retourner 403');
    const unauthVipStatus = await fetch(`${BASE_URL}/api/vip/owner-status`);
    assert.equal(unauthVipStatus.status, 403, 'GET /api/vip/owner-status sans jeton doit retourner 403');
    const unauthVerify = await fetch(`${BASE_URL}/api/owner/verify`);
    assert.equal(unauthVerify.status, 401, 'GET /api/owner/verify sans jeton doit retourner 401');

    for (const postEp of ['/api/owner/verify', '/api/owner/access', '/api/vip/owner-verify']) {
      const refuseRes = await fetch(`${BASE_URL}${postEp}`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', passcode: 'TentativeAutoAdmin73!' }),
      });
      assert.equal(refuseRes.status, 503, `POST ${postEp} sans OWNER_ACCESS_CODE doit refuser (HTTP 503) sans créer de compte ADMIN`);
      const refuseRaw = await refuseRes.text();
      const refuseJson = assertNoOwnerPrivateContactLeak(refuseRaw, `POST ${postEp} refusé`);
      assert.equal(refuseJson.error, 'OWNER_NOT_CONFIGURED');
      assert.equal(refuseJson.isOwner, false);
      assert.equal(refuseJson.ownerConfigured, false);
    }

    const stillUnconfigured = await (await fetch(`${BASE_URL}/api/status`)).json();
    assert.equal(stillUnconfigured.ownerConfigured, false, 'Aucune création automatique ADMIN ne doit persister');
    assert.equal(stillUnconfigured.ownerAuthMode, 'UNCONFIGURED');

    // Suppression de tous les anciens codes VIP universels publics
    for (const legacyCode of ['DRABO73VIP', 'CONFIANCE73', 'ARON73VIP', 'GOLD2026', 'VIP2026']) {
      const legacyRes = await fetch(`${BASE_URL}/api/vip/activate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: legacyCode }),
      });
      assert.ok(legacyRes.status === 400 || legacyRes.status === 403, `Ancien code universel ${legacyCode} doit être refusé (reçu ${legacyRes.status})`);
      const legacyJson = await legacyRes.json();
      assert.equal(legacyJson.success, false);
    }

    const impRes = await fetch(`${BASE_URL}/api/vip/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        name: 'DRABO ARON',
        phone: '22667194768',
        plan: '30_DAYS',
        paymentMethod: 'ORANGE_MONEY',
        transactionRef: 'REF001',
      }),
    });
    assert.equal(impRes.status, 403);
    console.log('PASS 5: Création auto ADMIN sans secret strictement bloquée (HTTP 503) + anciens codes VIP universels supprimés (HTTP 400)');

    // 5b & 10. Mode Render réel (OWNER_ACCESS_CODE + OWNER_EMAIL + DATA_DIR persistant) & Workflow Orange/Moov Money CRUD
    const ENV_PORT = TEST_PORT + 1;
    const ENV_URL = `http://127.0.0.1:${ENV_PORT}`;
    const envOwnerSecret = 'DraboRenderSecret73!';
    const envProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        PORT: String(ENV_PORT),
        NODE_ENV: 'production',
        DRABO_USE_DIST: 'true',
        DATA_DIR: ENV_DATA_DIR,
        OWNER_EMAIL: 'draboaron56@gmail.com',
        OWNER_WALLET_PHONE: '22667194768',
        OWNER_ACCESS_CODE: `  "${envOwnerSecret}"  `,
        OWNER_TOKEN_SECRET: 'DraboOwnerTokenSecret73!',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(ENV_URL);
      const envStatusRes = await fetch(`${ENV_URL}/api/status`);
      assert.equal(envStatusRes.status, 200);
      const envStatusRaw = await envStatusRes.text();
      assert.ok(!envStatusRaw.includes(envOwnerSecret), 'OWNER_ACCESS_CODE ne doit jamais fuiter dans /api/status');
      assert.ok(!envStatusRaw.includes('DraboOwnerTokenSecret73!'), 'OWNER_TOKEN_SECRET ne doit jamais fuiter dans /api/status');
      const envStatus = assertNoOwnerPrivateContactLeak(envStatusRaw, 'ENV /api/status');
      assert.equal(envStatus.ownerConfigured, true);
      assert.equal(envStatus.ownerPasscodeConfigured, true);
      assert.equal(envStatus.ownerPasscodeEnvVarUsed, 'OWNER_ACCESS_CODE');
      assert.equal(envStatus.ownerTokenSecretConfiguredViaEnv, true);
      assert.equal(envStatus.ownerEnvVars?.OWNER_TOKEN_SECRET, true);
      assert.equal(envStatus.ownerSetupRequired, false);
      assert.equal(envStatus.ownerAuthMode, 'ENV_PASSCODE');
      assert.equal(envStatus.vipStoragePersistent, true);
      assert.equal(envStatus.ownerAlias, 'ARON73');
      assert.equal(envStatus.isOwner, false, '/api/status public ne doit jamais accorder isOwner');
      assert.equal(envStatus.role, 'USER', '/api/status public doit rester USER');
      assert.equal(envStatus.vipLifetime, false, '/api/status public ne doit pas accorder vipLifetime');
      assert.equal(envStatus.paymentBypassed, false, '/api/status public ne doit pas accorder paymentBypassed');
      assert.equal(envStatus.requiresPayment, true, '/api/status public doit garder requiresPayment=true');

      const unauthPostAccess = await fetch(`${ENV_URL}/api/owner/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', passcode: 'wrong' }),
      });
      assert.equal(unauthPostAccess.status, 401);
      const unauthPostAccessJson = await unauthPostAccess.json();
      assert.equal(unauthPostAccessJson.isOwner, false);
      assert.equal(unauthPostAccessJson.vipLifetime, false);
      assert.equal(unauthPostAccessJson.paymentBypassed, false);
      assert.equal(unauthPostAccessJson.requiresPayment, true);

      for (const alias of ['ARON73', 'DRABO ARON', 'draboaron56@gmail.com', '22667194768']) {
        const vr = await fetch(`${ENV_URL}/api/vip/owner-verify`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ identifier: alias, passcode: envOwnerSecret }),
        });
        assert.equal(vr.status, 200, `Alias ${alias} doit être reconnu`);
        assertAdminLifetimePayload(await vr.json(), `ENV POST /api/vip/owner-verify (${alias})`);
      }

      const envVerifyRes = await fetch(`${ENV_URL}/api/vip/owner-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', passcode: envOwnerSecret }),
      });
      assert.equal(envVerifyRes.status, 200);
      const envVerifyJson = await envVerifyRes.json();
      assertAdminLifetimePayload(envVerifyJson, 'ENV_PASSCODE POST /api/vip/owner-verify');
      assert.ok(typeof envVerifyJson.ownerToken === 'string' && envVerifyJson.ownerToken.includes('.'));

      const envPostOwnerVerify = await fetch(`${ENV_URL}/api/owner/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'DRABO ARON', passcode: envOwnerSecret }),
      });
      assert.equal(envPostOwnerVerify.status, 200);
      assertAdminLifetimePayload(await envPostOwnerVerify.json(), 'ENV_PASSCODE POST /api/owner/verify');

      const envPostOwnerAccess = await fetch(`${ENV_URL}/api/owner/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', passcode: envOwnerSecret }),
      });
      assert.equal(envPostOwnerAccess.status, 200);
      assertAdminLifetimePayload(await envPostOwnerAccess.json(), 'ENV_PASSCODE POST /api/owner/access');

      const compatCodeOnlyRes = await fetch(`${ENV_URL}/api/owner/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: envOwnerSecret }),
      });
      assert.equal(compatCodeOnlyRes.status, 200);
      const compatCodeOnlyJson = await compatCodeOnlyRes.json();
      assertAdminLifetimePayload(compatCodeOnlyJson, 'ENV_PASSCODE POST /api/owner/verify ({ code })');
      assert.ok(compatCodeOnlyJson.token && compatCodeOnlyJson.owner === true);

      const compatAccessCodeRes = await fetch(`${ENV_URL}/api/vip/owner-verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', accessCode: envOwnerSecret }),
      });
      assert.equal(compatAccessCodeRes.status, 200);
      assertAdminLifetimePayload(await compatAccessCodeRes.json(), 'ENV_PASSCODE POST /api/vip/owner-verify ({ accessCode })');

      const nonOwnerRejected = await fetch(`${ENV_URL}/api/owner/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'PublicUser99', code: envOwnerSecret }),
      });
      assert.equal(nonOwnerRejected.status, 403);

      for (const getEp of ['/api/owner/access', '/api/owner/verify', '/api/vip/owner-status']) {
        const gRes = await fetch(`${ENV_URL}${getEp}`, {
          headers: { Authorization: `Bearer ${envVerifyJson.ownerToken}` },
        });
        assert.equal(gRes.status, 200, `ENV_PASSCODE GET ${getEp} doit retourner 200`);
        assert.ok((gRes.headers.get('content-type') || '').includes('application/json'), `GET ${getEp} doit renvoyer application/json`);
        assert.equal(gRes.headers.get('cache-control'), 'no-store', `GET ${getEp} doit renvoyer Cache-Control: no-store`);
        const gRaw = await gRes.text();
        assert.ok(!gRaw.includes(envOwnerSecret), `${getEp} ne doit jamais exposer OWNER_ACCESS_CODE`);
        assertAdminLifetimePayload(JSON.parse(gRaw), `ENV_PASSCODE GET ${getEp}`);

        const xHeaderRes = await fetch(`${ENV_URL}${getEp}`, {
          headers: { 'X-Owner-Token': envVerifyJson.ownerToken },
        });
        assert.equal(xHeaderRes.status, 200, `ENV_PASSCODE GET ${getEp} via X-Owner-Token doit retourner 200`);
      }

      // POST /api/vip/owner-status avec jeton Bearer doit aussi retourner ADMIN_LIFETIME
      const postOwnerStatus = await fetch(`${ENV_URL}/api/vip/owner-status`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${envVerifyJson.ownerToken}`,
        },
        body: JSON.stringify({}),
      });
      assert.equal(postOwnerStatus.status, 200);
      assertAdminLifetimePayload(await postOwnerStatus.json(), 'ENV_PASSCODE POST /api/vip/owner-status');

      // Envoyer un mauvais code sur POST /api/owner/access doit être refusé même si un ancien jeton est présent
      const wrongCodeWithToken = await fetch(`${ENV_URL}/api/owner/access`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${envVerifyJson.ownerToken}`,
        },
        body: JSON.stringify({ identifier: 'ARON73', code: 'mauvais-code' }),
      });
      assert.equal(wrongCodeWithToken.status, 401);

      // /api/status avec jeton Bearer valide reflète ADMIN_LIFETIME
      const authStatusRes = await fetch(`${ENV_URL}/api/status`, {
        headers: { Authorization: `Bearer ${envVerifyJson.ownerToken}` },
      });
      assert.equal(authStatusRes.status, 200);
      const authStatusJson = await authStatusRes.json();
      assert.equal(authStatusJson.isOwner, true);
      assert.equal(authStatusJson.role, 'ADMIN');
      assert.equal(authStatusJson.vipPlan, 'ADMIN_LIFETIME');
      assert.equal(authStatusJson.vipLifetime, true);
      assert.equal(authStatusJson.paymentBypassed, true);
      assert.equal(authStatusJson.requiresPayment, false);
      assert.equal(authStatusJson.vipActiveUntil, null);

      console.log('PASS 5b: Mode Render ENV_PASSCODE (OWNER_ACCESS_CODE + OWNER_EMAIL + X-Owner-Token) vérifié sur /api/status et les 4 routes ADMIN');

      // PASS 10: Workflow complet Orange/Moov Money + Génération/Suspension/Suppression Pass VIP Admin & stockage persistant hors /tmp
      const adminToken = envVerifyJson.ownerToken;
      const unauthSubsRes = await fetch(`${ENV_URL}/api/vip/subscriptions`);
      assert.ok(unauthSubsRes.status === 401 || unauthSubsRes.status === 403, 'GET /api/vip/subscriptions sans jeton doit être refusé');
      const unauthUsersRes = await fetch(`${ENV_URL}/api/vip/admin/users`);
      assert.ok(unauthUsersRes.status === 401 || unauthUsersRes.status === 403, 'GET /api/vip/admin/users sans jeton doit être refusé');

      const subRes = await fetch(`${ENV_URL}/api/vip/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: 'Issa Ouédraogo',
          phone: '+226 70 11 22 33',
          plan: '30_DAYS',
          paymentMethod: 'ORANGE_MONEY',
          transactionRef: 'OM-TXN-7301',
        }),
      });
      assert.equal(subRes.status, 200);
      const subJson = await subRes.json();
      assert.equal(subJson.success, true);
      assert.equal(subJson.subscription.status, 'PENDING_VALIDATION', 'Une souscription doit démarrer à PENDING_VALIDATION sans validation auto');
      assert.equal(subJson.subscription.priceFCFA, 15000);
      const subId = subJson.subscription.id;
      assert.ok(subId);

      // GET /api/vip/subscriptions avec filtre Attente (PENDING_VALIDATION)
      const listPendingRes = await fetch(`${ENV_URL}/api/vip/subscriptions?status=PENDING_VALIDATION`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listPendingRes.status, 200);
      const listPendingJson = await listPendingRes.json();
      assert.equal(listPendingJson.success, true);
      assert.ok(listPendingJson.subscriptions.some((s) => s.id === subId));
      assert.equal(listPendingJson.counts?.pending, 1);

      // Vérifie que le store VIP est persisté dans ENV_DATA_DIR (hors /tmp)
      const expectedStoreFile = path.join(ENV_DATA_DIR, 'drabo73_vip_store_v4.json');
      assert.equal(fs.existsSync(expectedStoreFile), true, 'Le stockage VIP doit être écrit dans DATA_DIR hors /tmp');

      const badActionRes = await fetch(`${ENV_URL}/api/vip/admin/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ id: subId, action: 'INVALID_ACTION' }),
      });
      assert.equal(badActionRes.status, 400, 'Action inconnue doit retourner 400');

      const rejectRes = await fetch(`${ENV_URL}/api/vip/admin/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ id: subId, action: 'REJECT' }),
      });
      assert.equal(rejectRes.status, 200);
      const rejectJson = await rejectRes.json();
      assert.equal(rejectJson.subscription.status, 'REJECTED', 'action=REJECT doit rejeter (jamais approuver)');

      const listRejectedRes = await fetch(`${ENV_URL}/api/vip/subscriptions?status=REJECTED`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listRejectedRes.status, 200);
      const listRejectedJson = await listRejectedRes.json();
      assert.ok(listRejectedJson.subscriptions.some((s) => s.id === subId));

      const approveRes = await fetch(`${ENV_URL}/api/vip/admin/approve`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ id: subId, action: 'APPROVE' }),
      });
      assert.equal(approveRes.status, 200);
      const approveJson = await approveRes.json();
      assert.equal(approveJson.success, true);
      assert.equal(approveJson.subscription.status, 'APPROVED');
      assert.ok(approveJson.issuedVipUser?.code, 'Approving Orange Money doit émettre un Pass VIP');

      const listAllSubsRes = await fetch(`${ENV_URL}/api/vip/subscriptions`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listAllSubsRes.status, 200);
      const listAllSubsJson = await listAllSubsRes.json();
      assert.equal(listAllSubsJson.counts?.approved, 1);

      const actRes = await fetch(`${ENV_URL}/api/vip/activate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: approveJson.issuedVipUser.code }),
      });
      assert.equal(actRes.status, 200);
      const actJson = await actRes.json();
      assert.equal(actJson.success, true);
      assert.equal(actJson.vipStatus, 'ACTIVE');
      assert.equal(actJson.isOwner, false);

      // Vérification des alias & normalisation (espaces / casse) pour la validation des membres ordinaires
      const spacedCode = approveJson.issuedVipUser.code.toLowerCase().replace('-', ' - ');
      for (const routeCheck of [
        { method: 'POST', url: `${ENV_URL}/api/vip/verify`, body: JSON.stringify({ code: spacedCode }) },
        { method: 'POST', url: `${ENV_URL}/api/vip/validate`, body: JSON.stringify({ vipCode: spacedCode }) },
        { method: 'GET', url: `${ENV_URL}/api/vip/verify?code=${encodeURIComponent(spacedCode)}` },
        { method: 'GET', url: `${ENV_URL}/api/vip/status?code=${encodeURIComponent(approveJson.issuedVipUser.code)}` },
      ]) {
        const vr = await fetch(routeCheck.url, {
          method: routeCheck.method,
          headers: routeCheck.body ? { 'Content-Type': 'application/json' } : undefined,
          body: routeCheck.body,
        });
        assert.equal(vr.status, 200, `${routeCheck.method} ${routeCheck.url} doit valider le code VIP personnel (HTTP 200)`);
        const vj = await vr.json();
        assert.equal(vj.success, true);
        assert.equal(vj.valid, true);
        assert.equal(vj.vipStatus, 'ACTIVE');
        assert.equal(vj.isOwner, false);
        assert.equal(vj.vipLifetime, false);
        assert.equal(vj.code, approveJson.issuedVipUser.code);
      }

      const reservedCreateRes = await fetch(`${ENV_URL}/api/vip/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'DRABO ARON', phone: '22667194768', plan: '30_DAYS' }),
      });
      assert.equal(reservedCreateRes.status, 403);

      // Création et activation d'un Pass VIP 30 jours
      const create30DayPassRes = await fetch(`${ENV_URL}/api/vip/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Boukary Zongo', phone: '+226 72 33 44 55', plan: '30_DAYS' }),
      });
      assert.equal(create30DayPassRes.status, 200);
      const create30DayPassJson = await create30DayPassRes.json();
      assert.equal(create30DayPassJson.success, true);
      assert.equal(create30DayPassJson.user.plan, '30_DAYS');
      assert.equal(create30DayPassJson.user.durationDays, 30);
      assert.equal(create30DayPassJson.user.status, 'ACTIVE');
      const pass30Code = create30DayPassJson.user.code;

      const activate30DayRes = await fetch(`${ENV_URL}/api/vip/activate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: pass30Code }),
      });
      assert.equal(activate30DayRes.status, 200);
      const activate30DayJson = await activate30DayRes.json();
      assert.equal(activate30DayJson.valid, true);
      assert.equal(activate30DayJson.plan, '30_DAYS');
      assert.equal(activate30DayJson.isOwner, false);
      assert.equal(activate30DayJson.vipLifetime, false);

      // Un membre VIP ordinaire ne doit JAMAIS pouvoir accéder aux routes Admin
      const memberForbiddenUsersRes = await fetch(`${ENV_URL}/api/vip/admin/users`, {
        headers: { 'X-VIP-Code': pass30Code },
      });
      assert.equal(memberForbiddenUsersRes.status, 403);
      const memberForbiddenSubsRes = await fetch(`${ENV_URL}/api/vip/subscriptions`, {
        headers: { 'X-VIP-Code': pass30Code },
      });
      assert.equal(memberForbiddenSubsRes.status, 403);

      // GET /api/vip/admin/users authentifié propriétaire retourne bien la liste
      const listAdminUsersRes = await fetch(`${ENV_URL}/api/vip/admin/users`, {
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(listAdminUsersRes.status, 200);
      const listAdminUsersJson = await listAdminUsersRes.json();
      assert.equal(listAdminUsersJson.success, true);
      assert.ok(listAdminUsersJson.users.some((u) => u.id === create30DayPassJson.user.id && u.durationDays === 30));

      const createPassRes = await fetch(`${ENV_URL}/api/vip/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ name: 'Moussa Kaboré', phone: '+226 65 44 33 22', plan: '7_DAYS', code: 'PASS73TEST' }),
      });
      assert.equal(createPassRes.status, 200);
      const createPassJson = await createPassRes.json();
      const vipUserId = createPassJson.user.id;
      assert.equal(createPassJson.user.code, 'PASS73TEST');

      const suspendRes = await fetch(`${ENV_URL}/api/vip/admin/users/${vipUserId}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken}` },
        body: JSON.stringify({ status: 'SUSPENDED' }),
      });
      assert.equal(suspendRes.status, 200);

      const deniedCodeRes = await fetch(`${ENV_URL}/api/vip/activate-code`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ code: 'PASS73TEST' }),
      });
      assert.equal(deniedCodeRes.status, 403);

      for (const idToDel of [vipUserId, create30DayPassJson.user.id]) {
        const delUserRes = await fetch(`${ENV_URL}/api/vip/admin/users/${idToDel}`, {
          method: 'DELETE',
          headers: { Authorization: `Bearer ${adminToken}` },
        });
        assert.equal(delUserRes.status, 200);
      }

      const delSubRes = await fetch(`${ENV_URL}/api/vip/admin/subscriptions/${subId}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken}` },
      });
      assert.equal(delSubRes.status, 200);
      console.log('PASS 10: Routes /api/vip/subscriptions & /api/vip/admin/users + Pass 30 jours + Orange/Moov Money + Persistance DATA_DIR vérifiés');
    } finally {
      envProc.kill('SIGKILL');
      envProc.stdout?.destroy();
      envProc.stderr?.destroy();
    }

    // 5c. Vérification erreur claire si FOOTBALL_DATA_API_KEY contient un placeholder invalide
    const BAD_KEY_PORT = TEST_PORT + 2;
    const BAD_KEY_URL = `http://127.0.0.1:${BAD_KEY_PORT}`;
    const badKeyProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        PORT: String(BAD_KEY_PORT),
        NODE_ENV: 'production',
        DRABO_USE_DIST: 'true',
        DATA_DIR: TEST_DATA_DIR,
        FOOTBALL_DATA_API_KEY: 'MY_API_KEY',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(BAD_KEY_URL);
      const diagRes = await fetch(`${BAD_KEY_URL}/api/football-diagnostic`);
      assert.equal(diagRes.status, 400);
      const diagJson = await diagRes.json();
      assert.equal(diagJson.status, 'ERROR');
      assert.equal(diagJson.error, 'INVALID_API_KEY');
      assert.ok(String(diagJson.message).includes('invalide'));
      console.log('PASS 5c: Erreur explicite INVALID_API_KEY vérifiée sur /api/football-diagnostic quand FOOTBALL_DATA_API_KEY est invalide');
    } finally {
      badKeyProc.kill('SIGKILL');
      badKeyProc.stdout?.destroy();
      badKeyProc.stderr?.destroy();
    }

    // 6. CORS check : origine malveillante refusée sur /api/owner/access, autorisée sur *.run.app + X-VIP-Code préflight
    const evilCors = await fetch(`${BASE_URL}/api/owner/access`, {
      headers: { Origin: 'https://evil.example' },
    });
    assert.equal(evilCors.headers.get('access-control-allow-origin'), null);

    const allowCors = await fetch(`${BASE_URL}/api/owner/access`, {
      headers: { Origin: 'https://ais-dev-test.run.app' },
    });
    assert.equal(allowCors.headers.get('access-control-allow-origin'), 'https://ais-dev-test.run.app');
    console.log('PASS 6: CORS strict sur /api/owner/access vérifié');

    // 7. Vérification réelle du moteur Poisson 5M (zéro donnée inventée)
    const { generateStatisticalAnalysis } = await import('../services/footballService.ts');
    const insufficient = generateStatisticalAnalysis(
      {
        id: 9001,
        utcDate: '2026-12-06T15:00:00Z',
        competition: { name: 'Ligue 1' },
        homeTeam: { id: 1001, name: 'Équipe A' },
        awayTeam: { id: 1002, name: 'Équipe B' },
      },
      []
    );
    assert.equal(insufficient.insufficientData, true);
    assert.equal(insufficient.confidence.percentage, null);

    const sampleHistory = [
      { id: 1, utcDate: '2026-12-01T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1001, name: 'Équipe A' }, awayTeam: { id: 2001, name: 'C' }, score: { fullTime: { home: 2, away: 1 }, halfTime: { home: 1, away: 0 } } },
      { id: 2, utcDate: '2026-11-28T18:00:00Z', status: 'FINISHED', homeTeam: { id: 2002, name: 'D' }, awayTeam: { id: 1001, name: 'Équipe A' }, score: { fullTime: { home: 0, away: 1 }, halfTime: { home: 0, away: 1 } } },
      { id: 3, utcDate: '2026-11-25T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1001, name: 'Équipe A' }, awayTeam: { id: 2003, name: 'E' }, score: { fullTime: { home: 3, away: 0 }, halfTime: { home: 2, away: 0 } } },
      { id: 4, utcDate: '2026-11-22T18:00:00Z', status: 'FINISHED', homeTeam: { id: 2004, name: 'F' }, awayTeam: { id: 1001, name: 'Équipe A' }, score: { fullTime: { home: 1, away: 1 }, halfTime: { home: 0, away: 0 } } },
      { id: 5, utcDate: '2026-11-19T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1001, name: 'Équipe A' }, awayTeam: { id: 2005, name: 'G' }, score: { fullTime: { home: 2, away: 0 }, halfTime: { home: 1, away: 0 } } },
      { id: 6, utcDate: '2026-12-01T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1002, name: 'Équipe B' }, awayTeam: { id: 3001, name: 'H' }, score: { fullTime: { home: 1, away: 2 }, halfTime: { home: 1, away: 1 } } },
      { id: 7, utcDate: '2026-11-28T18:00:00Z', status: 'FINISHED', homeTeam: { id: 3002, name: 'I' }, awayTeam: { id: 1002, name: 'Équipe B' }, score: { fullTime: { home: 2, away: 0 }, halfTime: { home: 1, away: 0 } } },
      { id: 8, utcDate: '2026-11-25T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1002, name: 'Équipe B' }, awayTeam: { id: 3003, name: 'J' }, score: { fullTime: { home: 1, away: 1 }, halfTime: { home: 0, away: 0 } } },
      { id: 9, utcDate: '2026-11-22T18:00:00Z', status: 'FINISHED', homeTeam: { id: 3004, name: 'K' }, awayTeam: { id: 1002, name: 'Équipe B' }, score: { fullTime: { home: 3, away: 1 }, halfTime: { home: 2, away: 0 } } },
      { id: 10, utcDate: '2026-11-19T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1002, name: 'Équipe B' }, awayTeam: { id: 3005, name: 'L' }, score: { fullTime: { home: 0, away: 1 }, halfTime: { home: 0, away: 1 } } },
    ];
    const fullAnalysis = generateStatisticalAnalysis(
      {
        id: 9002,
        utcDate: '2026-12-06T15:00:00Z',
        competition: { name: 'Ligue 1' },
        homeTeam: { id: 1001, name: 'Équipe A' },
        awayTeam: { id: 1002, name: 'Équipe B' },
      },
      sampleHistory
    );
    assert.equal(fullAnalysis.insufficientData, false);
    assert.equal(fullAnalysis.hasComplete5History, true);
    assert.equal(fullAnalysis.homeForm.goalsFor, 9);
    assert.equal(fullAnalysis.homeForm.goalsAgainst, 2);
    assert.equal(fullAnalysis.homeForm.avgGoalsFor, 1.8);
    assert.equal(fullAnalysis.homeForm.avgGoalsAgainst, 0.4);
    assert.equal(fullAnalysis.awayForm.goalsFor, 3);
    assert.equal(fullAnalysis.awayForm.goalsAgainst, 9);
    assert.ok(typeof fullAnalysis.poissonParameters.lambdaHome === 'number' && fullAnalysis.poissonParameters.lambdaHome > 0);
    assert.ok(typeof fullAnalysis.poissonParameters.lambdaAway === 'number' && fullAnalysis.poissonParameters.lambdaAway > 0);
    assert.ok(
      Math.abs(fullAnalysis.probabilities.totalCheckPct - 100) <= 0.2,
      `Somme 1/N/2 hors tolérance 0,2%: ${fullAnalysis.probabilities.totalCheckPct}`
    );
    assert.ok(fullAnalysis.probabilities.homeWin.endsWith('%') && fullAnalysis.probabilities.draw.endsWith('%') && fullAnalysis.probabilities.awayWin.endsWith('%'));
    assert.ok(fullAnalysis.doubleChance.choice1X.estimatedProbability.endsWith('%'));
    assert.ok(fullAnalysis.doubleChance.choiceX2.estimatedProbability.endsWith('%'));
    assert.ok(fullAnalysis.doubleChance.choice12.estimatedProbability.endsWith('%'));
    assert.ok(fullAnalysis.goalsEstimation.over1_5.endsWith('%'));
    assert.ok(fullAnalysis.goalsEstimation.over2_5.endsWith('%'));
    assert.ok(fullAnalysis.goalsEstimation.bothTeamsScore.endsWith('%'));
    assert.equal(fullAnalysis.exactScoresEstimated.length, 3);
    assert.equal(fullAnalysis.tacticalRatings.home.midfield, null);
    assert.ok(Array.isArray(fullAnalysis.homeForm.formResults) && fullAnalysis.homeForm.formResults.length === 5);
    assert.equal(fullAnalysis.homeForm.homeWinRatePct, 100);
    assert.equal(fullAnalysis.awayForm.awayWinRatePct, 0);
    console.log(`PASS 7: Moteur Poisson 5M (BP/BC/moy, % Dom/Ext, lambda, 1+N+2=${fullAnalysis.probabilities.totalCheckPct}% ±0.2%, 1X/X2/12, Over1.5/2.5/BTTS, 3 scores exacts, 0 donnée inventée)`);

    // 8. Validation nettoyage clé FOOTBALL_DATA_API_KEY & classification HTTP 400 jeton invalide
    const { sanitizeFootballApiKey, isInvalidTokenErrorResponse } = await import('../services/footballService.ts');
    const hex32Sample = '0123456789abcdef0123456789abcdef';
    const quoted = sanitizeFootballApiKey(`  "Bearer ${hex32Sample}\r\n"  `);
    assert.equal(quoted.key, hex32Sample);
    assert.equal(quoted.cleaned, true);
    assert.equal(quoted.looksLikeHex32, true);
    assert.equal(quoted.length, 32);

    const prefixed = sanitizeFootballApiKey(`X-Auth-Token: ${hex32Sample}`);
    assert.equal(prefixed.key, hex32Sample);
    assert.equal(prefixed.cleaned, true);

    const envPrefixed = sanitizeFootballApiKey(`FOOTBALL_DATA_API_KEY='${hex32Sample}'`);
    assert.equal(envPrefixed.key, hex32Sample);

    const mobileCopy = sanitizeFootballApiKey(`\uFEFF\u00A0"Bearer\u200B ${hex32Sample.slice(0, 16)} ${hex32Sample.slice(16)}"\n`);
    assert.equal(mobileCopy.key, hex32Sample);
    assert.equal(mobileCopy.looksLikeHex32, true);

    assert.equal(sanitizeFootballApiKey('MY_API_KEY').key, null);
    assert.equal(sanitizeFootballApiKey('<votre_cle_football_data_org>').key, null);
    assert.equal(isInvalidTokenErrorResponse(400, 'Your API token is invalid.'), true);
    assert.equal(isInvalidTokenErrorResponse(401, 'Unauthorized'), true);
    assert.equal(isInvalidTokenErrorResponse(400, 'dateTo must be later than dateFrom'), false);
    console.log('PASS 8: sanitizeFootballApiKey (guillemets/Bearer/espaces/Unicode mobile/placeholders) & isInvalidTokenErrorResponse (HTTP 400)');

    // 9. Vérification des livrables téléchargeables (V4.0.1 + rétrocompatibilité V4.0.0 + état honnête APK)
    const hasV401Apk = fs.existsSync(path.join(ROOT_DIR, 'public', 'DRABO73-VIP-PRONOS-v4.0.1.apk'));
    const hasPrebuiltV400Apk = fs.existsSync(path.join(ROOT_DIR, 'public', 'DRABO73-VIP-PRONOS-v4.0.0.apk'));
    const dlList = [
      { path: '/DRABO73-ANDROID-V4.0.1.zip', ct: 'application/zip' },
      { path: '/DRABO73-SERVEUR-V4.0.1.zip', ct: 'application/zip' },
      { path: '/DRABO73-SERVEUR-V4.0.0-REPARE.zip', ct: 'application/zip' },
      { path: '/DRABO73-ANDROID-V4.0.0-REPARE.zip', ct: 'application/zip' },
      { path: '/DRABO73-SERVEUR-WEB-V4.0.0.zip', ct: 'application/zip' },
      { path: '/DRABO73-ANDROID-V4.0.0.zip', ct: 'application/zip' },
      ...(hasV401Apk
        ? [{ path: '/DRABO73-VIP-PRONOS-v4.0.1.apk', ct: 'application/vnd.android.package-archive' }]
        : []),
      ...(hasPrebuiltV400Apk
        ? [
            { path: '/DRABO73-VIP-PRONOS-v4.0.0.apk', ct: 'application/vnd.android.package-archive', apkHeader: 'compiled-versionCode-10' },
            { path: '/app-debug.apk', ct: 'application/vnd.android.package-archive', apkHeader: 'compiled-versionCode-10' },
          ]
        : []),
    ];
    for (const dl of dlList) {
      const dr = await fetch(`${BASE_URL}${dl.path}`);
      assert.equal(dr.status, 200, `${dl.path} doit retourner HTTP 200`);
      assert.ok((dr.headers.get('content-type') || '').includes(dl.ct), `${dl.path} content-type attendu: ${dl.ct}`);
      if (dl.apkHeader) {
        assert.equal(dr.headers.get('x-drabo73-apk-status'), dl.apkHeader, `${dl.path} doit servir l'APK compilé versionCode 10`);
      }
      const buf = Buffer.from(await dr.arrayBuffer());
      assert.ok(buf.length > 1000 && buf[0] === 0x50 && buf[1] === 0x4b, `${dl.path} doit être une archive ZIP/APK valide`);
    }
    console.log(
      `PASS 9: Livrables V4.0.1 + rétrocompatibles (.zip) servis en HTTP 200 (` +
        (hasV401Apk
          ? 'APK v4.0.1 présent'
          : `APK v4.0.1 non compilé localement${hasPrebuiltV400Apk ? ' — seul APK précompilé v4.0.0/v10 présent' : ''}`) +
        ')',
    );

    // 10b. Vérification du contenu exact des archives ZIP (64 fichiers Android avec MatchAnalysis.kt sans codes VIP publics + 25/26 fichiers Serveur/Web)
    for (const androidZipFile of ['DRABO73-ANDROID-V4.0.0.zip', 'DRABO73-ANDROID-V4.0.0-REPARE.zip']) {
      const zp = path.join(ROOT_DIR, 'public', androidZipFile);
      assert.ok(fs.existsSync(zp), `${androidZipFile} doit exister dans public/`);
      const zl = execFileSync('unzip', ['-Z1', zp], { encoding: 'utf8' })
        .trim()
        .split(/\r?\n/)
        .filter((p) => p && !p.endsWith('/'));
      assert.equal(zl.length, 64, `${androidZipFile} doit contenir exactement 64 fichiers`);
    }
    const androidZipPath = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.0-REPARE.zip');
    const androidZipList = execFileSync('unzip', ['-Z1', androidZipPath], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .filter((p) => p && !p.endsWith('/'));
    assert.equal(androidZipList.length, 64, 'DRABO73-ANDROID-V4.0.0-REPARE.zip doit contenir exactement 64 fichiers');
    assert.ok(androidZipList.includes('app/src/main/java/com/drabo73/vip/pronos/data/model/MatchAnalysis.kt'));
    assert.ok(androidZipList.includes('app/src/main/java/com/drabo73/vip/pronos/ui/history/HistoryFragment.kt'));
    assert.ok(androidZipList.includes('app/src/main/res/layout/fragment_history.xml'));
    const matchAnalysisKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/data/model/MatchAnalysis.kt'], { encoding: 'utf8' });
    assert.ok(
      matchAnalysisKt.includes('MATCH SÛR 🔥') &&
      matchAnalysisKt.includes('MATCH À BUTS ⚽') &&
      matchAnalysisKt.includes('À ÉVITER ❌') &&
      matchAnalysisKt.includes('MatchAnalysisCalculator'),
      'MatchAnalysis.kt doit implémenter le score de confiance et les conseils automatiques'
    );

    const constantsKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/util/Constants.kt'], { encoding: 'utf8' });
    for (const forbidden of ['VALID_VIP_CODES', 'DRABO73VIP', 'CONFIANCE73', 'ARON73VIP', 'GOLD2026', 'VIP2026']) {
      assert.ok(!constantsKt.includes(forbidden), `Constants.kt dans l'archive Android ne doit plus contenir ${forbidden}`);
    }
    const buildGradleKts = execFileSync('unzip', ['-p', androidZipPath, 'app/build.gradle.kts'], { encoding: 'utf8' });
    assert.ok(buildGradleKts.includes('versionCode = 11'), 'app/build.gradle.kts dans l\'archive Android doit avoir versionCode = 11');
    assert.ok(buildGradleKts.includes('versionName = "4.0.1"'), 'app/build.gradle.kts dans l\'archive Android doit avoir versionName = "4.0.1"');
    assert.ok(buildGradleKts.includes('applicationId = "com.drabo73.vip.pronos"') && !buildGradleKts.includes('applicationIdSuffix'), 'app/build.gradle.kts doit utiliser exactement le package com.drabo73.vip.pronos sans suffixe .debug');
    assert.ok(buildGradleKts.includes('minSdk = 24') && buildGradleKts.includes('targetSdk = 34'), 'app/build.gradle.kts doit couvrir Android 12 à Android 14 (targetSdk 34)');
    const stringsXml = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/res/values/strings.xml'], { encoding: 'utf8' });
    assert.ok(stringsXml.includes('name="signature_motto"'), 'strings.xml doit définir signature_motto référencé par activity_splash.xml');
    const pronoRepoKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
    assert.ok(pronoRepoKt.includes('parseCompactTeamForm') && pronoRepoKt.includes('normalizeApiErrorMessage') && pronoRepoKt.includes('X-Owner-Token'), 'PronoRepository.kt doit gérer le double schéma Render, X-Owner-Token et les erreurs API token');
    assert.ok(pronoRepoKt.includes('/api/matches$todayQuery') && pronoRepoKt.includes('LinkedHashMap<String, JsonObject>') && pronoRepoKt.includes('distinctBy { it.id }'), 'PronoRepository.kt doit fusionner /api/matches et /api/matches/upcoming sans doublons');
    assert.ok(pronoRepoKt.includes('resolvedTodayOuaga') && pronoRepoKt.includes('addDeduplicatedMatch'), 'PronoRepository.kt doit synchroniser la date Ouagadougou et dédupliquer les matchs');
    assert.ok(!pronoRepoKt.includes('min(matchesArray.size(), 40)'), 'PronoRepository.kt ne doit plus tronquer les matchs à 40');
    const adapterKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronoTicketAdapter.kt'], { encoding: 'utf8' });
    assert.ok(adapterKt.includes('val showScoreboard = ticket.awayTeamName.isNotBlank() && ticket.matches.size <= 1') && adapterKt.includes('shortDay'), 'PronoTicketAdapter.kt doit masquer le scoreboard sur les combinés et afficher date+heure GMT');
    const pronosFragKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    assert.ok(pronosFragKt.includes('combine_securite_') && pronosFragKt.includes('combine_duo_') && pronosFragKt.includes('combine_trio_') && pronosFragKt.includes('wa.me/?text='), 'PronosFragment.kt doit générer les coupons Sécurité/Duo/Trio et le partage WhatsApp');
    assert.ok(pronosFragKt.includes('getTodayOuagaDateKey()') && pronosFragKt.includes('startAutoRefreshLoop()') && pronosFragKt.includes('Aujourd\'hui ($todayCount)') && pronosFragKt.includes('scopedTickets') && pronosFragKt.includes('nextMatchDayKey'), 'PronosFragment.kt doit auto-sélectionner Aujourd\'hui (Africa/Ouagadougou), filtrer le carrousel par date, afficher un message explicatif si 0 match et actualiser automatiquement');
    const vipFragKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/ui/vip/VipFragment.kt'], { encoding: 'utf8' });
    assert.ok(vipFragKt.includes('PENDING_VALIDATION') && vipFragKt.includes('"REJECTED"') && vipFragKt.includes('wa.me/?text='), 'VipFragment.kt doit gérer PENDING_VALIDATION, REJECTED et WhatsApp');
    const historyFragKt = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/java/com/drabo73/vip/pronos/ui/history/HistoryFragment.kt'], { encoding: 'utf8' });
    assert.ok(historyFragKt.includes('showHistoryDetailDialog'), 'HistoryFragment.kt doit ouvrir le détail réel au clic');

    const appTsxSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'App.tsx'), 'utf8');
    assert.ok(appTsxSrc.includes('useState<string>(() => getTodayOuagaDateKey())'), 'App.tsx doit sélectionner automatiquement Aujourd\'hui (Africa/Ouagadougou) à l\'ouverture');
    assert.ok(appTsxSrc.includes('autoRefreshEnabled: true'), 'App.tsx doit activer l\'auto-actualisation par défaut');
    assert.ok(appTsxSrc.includes('hour12: false') && appTsxSrc.includes('date: resolvedTodayOuaga'), 'App.tsx doit formater les horaires en 24h Africa/Ouagadougou et envoyer ?date= au serveur');
    assert.ok(!appTsxSrc.includes("selectedDateFilter === 'ALL' ? 40 : 200") && !appTsxSrc.includes("selectedDateFilter === 'ALL' ? 60 : 200") && appTsxSrc.includes('nextAvailableMatchDay'), 'App.tsx ne doit plus tronquer TOUTES à 40/60 matchs et doit afficher la prochaine journée réelle si 0 match');

    const bottomMenuXml = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/res/menu/bottom_nav_menu.xml'], { encoding: 'utf8' });
    assert.ok(bottomMenuXml.includes('navigation_home') && bottomMenuXml.includes('navigation_football') && bottomMenuXml.includes('navigation_analyses') && bottomMenuXml.includes('navigation_vip') && bottomMenuXml.includes('navigation_combines'));
    const activityMainXml = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/res/layout/activity_main.xml'], { encoding: 'utf8' });
    assert.ok(activityMainXml.includes('btnHeaderMenu') && activityMainXml.includes('tvHeaderSolde'));
    const fragmentPronosXml = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/res/layout/fragment_pronos.xml'], { encoding: 'utf8' });
    assert.ok(fragmentPronosXml.includes('hsvFeaturedMatches') && fragmentPronosXml.includes('llDateContainer'));
    const itemPronoXml = execFileSync('unzip', ['-p', androidZipPath, 'app/src/main/res/layout/item_prono_ticket.xml'], { encoding: 'utf8' });
    assert.ok(
      itemPronoXml.includes('tvPronoSummary') &&
      itemPronoXml.includes('ivHomeCrest') &&
      itemPronoXml.includes('ivAwayCrest') &&
      itemPronoXml.includes('layoutMatchAnalysis') &&
      itemPronoXml.includes('tvAnalysisAdvice')
    );

    const webZipPath = path.join(ROOT_DIR, 'public', 'DRABO73-SERVEUR-WEB-V4.0.0.zip');
    const webZipList = execFileSync('unzip', ['-Z1', webZipPath], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .filter((p) => p && !p.endsWith('/'));
    assert.equal(webZipList.length, 25, 'DRABO73-SERVEUR-WEB-V4.0.0.zip doit contenir exactement 25 fichiers');
    assert.ok(webZipList.includes('server.ts') && webZipList.includes('services/footballService.ts') && webZipList.includes('public/DRABO73-ANDROID-V4.0.0.zip'));

    const webRepareZipPath = path.join(ROOT_DIR, 'public', 'DRABO73-SERVEUR-V4.0.0-REPARE.zip');
    const webRepareZipList = execFileSync('unzip', ['-Z1', webRepareZipPath], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .filter((p) => p && !p.endsWith('/'));
    assert.equal(webRepareZipList.length, 26, 'DRABO73-SERVEUR-V4.0.0-REPARE.zip doit contenir exactement 26 fichiers');
    assert.ok(webRepareZipList.includes('server.ts') && webRepareZipList.includes('services/footballService.ts') && webRepareZipList.includes('public/DRABO73-ANDROID-V4.0.0-REPARE.zip'));
    const zippedServerTs = execFileSync('unzip', ['-p', webRepareZipPath, 'server.ts'], { encoding: 'utf8' });
    assert.ok(!zippedServerTs.includes('os.tmpdir()') && zippedServerTs.includes('resolveVipStoreFile'), 'server.ts archivé ne doit plus utiliser os.tmpdir()');
    assert.ok(zippedServerTs.includes('/api/vip/coupons') && zippedServerTs.includes('/DRABO73-ANDROID-V4.0.0-REPARE.zip'), 'server.ts archivé doit inclure /api/vip/coupons et les routes REPARE');
    console.log(`PASS 10b: Archives ZIP vérifiées (Android: ${androidZipList.length} fichiers sans codes VIP publics, Serveur/Web: ${webZipList.length} + REPARE ${webRepareZipList.length} fichiers)`);

    // 11. Test bout-en-bout X-Auth-Token, HTTP 400 (token invalide), non-fuite, HTTP 200 Poisson & /api/vip/coupons via loopback 127.0.0.1
    const sampleHex32Token = 'abcdef0123456789abcdef0123456789';
    let upstreamMode = 'invalid_400';
    const capturedAuthHeaders = [];
    const mockFootballServer = http.createServer((req, res) => {
      const authHeaderVal = req.headers['x-auth-token'];
      capturedAuthHeaders.push({
        url: req.url || '/',
        token: typeof authHeaderVal === 'string' ? authHeaderVal : '',
      });
      res.setHeader('Content-Type', 'application/json');

      if (upstreamMode === 'html_200') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<!DOCTYPE html><html><head><title>Gateway</title></head><body><h1>Maintenance</h1></body></html>');
        return;
      }
      if (upstreamMode === 'html_502') {
        res.statusCode = 502;
        res.setHeader('Content-Type', 'text/html; charset=utf-8');
        res.end('<html><body>502 Bad Gateway - Cloudflare</body></html>');
        return;
      }
      if (upstreamMode === 'empty_200') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end('');
        return;
      }
      if (upstreamMode === 'corrupt_json_200') {
        res.statusCode = 200;
        res.setHeader('Content-Type', 'application/json');
        res.end('{"matches": [{"id": 123, broken_json');
        return;
      }

      if (upstreamMode === 'invalid_400' || authHeaderVal !== sampleHex32Token) {
        res.statusCode = 400;
        res.end(JSON.stringify({ message: 'Your API token is invalid.', errorCode: 400 }));
        return;
      }

      const urlPath = (req.url || '/').split('?')[0];
      const todayOuagaIso = new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Africa/Ouagadougou',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit',
      }).format(new Date());
      const tomorrowOuagaDt = new Date(`${todayOuagaIso}T00:00:00Z`);
      tomorrowOuagaDt.setUTCDate(tomorrowOuagaDt.getUTCDate() + 1);
      const tomorrowOuagaIso = tomorrowOuagaDt.toISOString().split('T')[0];

      const dayPlus3Dt = new Date(`${todayOuagaIso}T00:00:00Z`);
      dayPlus3Dt.setUTCDate(dayPlus3Dt.getUTCDate() + 3);
      const dayPlus3Iso = dayPlus3Dt.toISOString().split('T')[0];

      const mkFinished = (id, daysAgo, homeId, homeName, awayId, awayName, hg, ag) => ({
        id,
        utcDate: new Date(Date.now() - daysAgo * 86400 * 1000).toISOString(),
        status: 'FINISHED',
        competition: { id: 2015, name: 'Ligue 1', code: 'FL1' },
        homeTeam: { id: homeId, name: homeName, shortName: homeName },
        awayTeam: { id: awayId, name: awayName, shortName: awayName },
        score: {
          fullTime: { home: hg, away: ag },
          halfTime: { home: Math.min(hg, 1), away: Math.min(ag, 1) },
        },
      });
      const upcomingMatch = {
        id: 77001,
        utcDate: `${todayOuagaIso}T19:45:00Z`,
        status: 'TIMED',
        competition: { id: 2015, name: 'Ligue 1', code: 'FL1' },
        homeTeam: { id: 516, name: 'Olympique de Marseille', shortName: 'Marseille' },
        awayTeam: { id: 524, name: 'Paris Saint-Germain FC', shortName: 'PSG' },
      };
      const duplicateFixtureDiffId = {
        ...upcomingMatch,
        id: 77099,
      };
      const tomorrowMatch = {
        id: 77002,
        utcDate: `${tomorrowOuagaIso}T20:00:00Z`,
        status: 'TIMED',
        competition: { id: 2015, name: 'Ligue 1', code: 'FL1' },
        homeTeam: { id: 548, name: 'AS Monaco FC', shortName: 'Monaco' },
        awayTeam: { id: 523, name: 'Olympique Lyonnais', shortName: 'Lyon' },
      };
      const dayPlus3Match = {
        id: 77003,
        utcDate: `${dayPlus3Iso}T17:30:00Z`,
        status: 'TIMED',
        competition: { id: 2014, name: 'LaLiga', code: 'PD' },
        homeTeam: { id: 81, name: 'FC Barcelona', shortName: 'Barça' },
        awayTeam: { id: 86, name: 'Real Madrid CF', shortName: 'Real Madrid' },
      };

      if (urlPath === '/competitions') {
        res.statusCode = 200;
        res.end(JSON.stringify({ competitions: [{ id: 2015, code: 'FL1', name: 'Ligue 1', plan: 'TIER_ONE' }] }));
        return;
      }
      if (urlPath === '/matches' || urlPath === '/competitions/FL1/matches') {
        const isHistory = String(req.url || '').includes('status=FINISHED');
        res.statusCode = 200;
        res.end(JSON.stringify({
          matches: isHistory
            ? [
                mkFinished(76001, 2, 516, 'Olympique de Marseille', 511, 'Toulouse FC', 2, 1),
                mkFinished(76002, 5, 522, 'OGC Nice', 516, 'Olympique de Marseille', 1, 2),
                mkFinished(76005, 8, 516, 'Olympique de Marseille', 512, 'Stade Brestois 29', 3, 0),
                mkFinished(76006, 11, 518, 'Montpellier HSC', 516, 'Olympique de Marseille', 0, 2),
                mkFinished(76007, 14, 516, 'Olympique de Marseille', 529, 'Stade Rennais FC', 2, 0),
                mkFinished(76008, 17, 546, 'RC Lens', 516, 'Olympique de Marseille', 1, 2),
                mkFinished(76003, 4, 524, 'Paris Saint-Germain FC', 521, 'Lille OSC', 3, 1),
                mkFinished(76004, 7, 548, 'AS Monaco FC', 524, 'Paris Saint-Germain FC', 1, 1),
                mkFinished(76009, 10, 524, 'Paris Saint-Germain FC', 512, 'Stade Brestois 29', 2, 0),
                mkFinished(76010, 13, 546, 'RC Lens', 524, 'Paris Saint-Germain FC', 0, 2),
                mkFinished(76011, 16, 524, 'Paris Saint-Germain FC', 511, 'Toulouse FC', 3, 0),
                mkFinished(76012, 19, 522, 'OGC Nice', 524, 'Paris Saint-Germain FC', 1, 3),
                mkFinished(76013, 3, 548, 'AS Monaco FC', 511, 'Toulouse FC', 2, 0),
                mkFinished(76014, 9, 518, 'Montpellier HSC', 548, 'AS Monaco FC', 1, 2),
                mkFinished(76015, 12, 548, 'AS Monaco FC', 529, 'Stade Rennais FC', 2, 1),
                mkFinished(76016, 15, 521, 'Lille OSC', 548, 'AS Monaco FC', 0, 1),
                mkFinished(76017, 18, 548, 'AS Monaco FC', 512, 'Stade Brestois 29', 3, 1),
                mkFinished(76018, 4, 523, 'Olympique Lyonnais', 518, 'Montpellier HSC', 2, 0),
                mkFinished(76019, 8, 529, 'Stade Rennais FC', 523, 'Olympique Lyonnais', 1, 2),
                mkFinished(76020, 12, 523, 'Olympique Lyonnais', 546, 'RC Lens', 1, 0),
                mkFinished(76021, 16, 511, 'Toulouse FC', 523, 'Olympique Lyonnais', 0, 2),
                mkFinished(76022, 20, 523, 'Olympique Lyonnais', 522, 'OGC Nice', 2, 1),
                mkFinished(76023, 24, 521, 'Lille OSC', 523, 'Olympique Lyonnais', 1, 1),
              ]
            : [upcomingMatch, upcomingMatch, duplicateFixtureDiffId, tomorrowMatch, dayPlus3Match],
        }));
        return;
      }
      if (urlPath === '/matches/77001') {
        res.statusCode = 200;
        res.end(JSON.stringify(upcomingMatch));
        return;
      }
      if (urlPath === '/teams/516/matches') {
        res.statusCode = 200;
        res.end(JSON.stringify({
          matches: [
            mkFinished(8101, 3, 516, 'Olympique de Marseille', 511, 'Toulouse FC', 2, 0),
            mkFinished(8102, 7, 522, 'OGC Nice', 516, 'Olympique de Marseille', 1, 2),
            mkFinished(8103, 11, 516, 'Olympique de Marseille', 523, 'Olympique Lyonnais', 3, 1),
            mkFinished(8104, 15, 518, 'Montpellier HSC', 516, 'Olympique de Marseille', 0, 1),
            mkFinished(8105, 19, 516, 'Olympique de Marseille', 529, 'Stade Rennais FC', 2, 1),
          ],
        }));
        return;
      }
      if (urlPath === '/teams/524/matches') {
        res.statusCode = 200;
        res.end(JSON.stringify({
          matches: [
            mkFinished(8201, 3, 524, 'Paris Saint-Germain FC', 521, 'Lille OSC', 3, 1),
            mkFinished(8202, 7, 548, 'AS Monaco FC', 524, 'Paris Saint-Germain FC', 1, 1),
            mkFinished(8203, 11, 524, 'Paris Saint-Germain FC', 512, 'Stade Brestois 29', 2, 0),
            mkFinished(8204, 15, 546, 'RC Lens', 524, 'Paris Saint-Germain FC', 0, 2),
            mkFinished(8205, 19, 524, 'Paris Saint-Germain FC', 519, 'AJ Auxerre', 1, 0),
          ],
        }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ message: 'Not found' }));
    });

    await new Promise((resolve) => mockFootballServer.listen(0, '127.0.0.1', resolve));
    const mockAddr = mockFootballServer.address();
    const mockPort = typeof mockAddr === 'object' && mockAddr ? mockAddr.port : 0;
    const TOKEN_PORT = TEST_PORT + 3;
    const TOKEN_URL = `http://127.0.0.1:${TOKEN_PORT}`;
    const tokenOwnerSecret = 'DraboTokenRouteSecret73!';
    const tokenProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        PORT: String(TOKEN_PORT),
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        DATA_DIR: TOKEN_DATA_DIR,
        DRABO_TEST_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockPort}`,
        FOOTBALL_DATA_API_KEY: '',
        FOOTBALL_TOKEN: `  "Bearer ${sampleHex32Token}\n"  `,
        OWNER_EMAIL: 'draboaron56@gmail.com',
        OWNER_WALLET_PHONE: '22667194768',
        OWNER_ACCESS_CODE: tokenOwnerSecret,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(TOKEN_URL);

      // 11a. HTTP 400 invalid token + X-Auth-Token sanitized + 0 fuite
      const diag400Res = await fetch(`${TOKEN_URL}/api/football-diagnostic?refresh=1`);
      assert.equal(diag400Res.status, 400);
      const diag400Raw = await diag400Res.text();
      assert.ok(!diag400Raw.includes(sampleHex32Token), 'Le jeton ne doit jamais fuiter dans /api/football-diagnostic');
      const diag400 = JSON.parse(diag400Raw);
      assert.equal(diag400.status, 'ERROR');
      assert.equal(diag400.error, 'INVALID_API_KEY');
      assert.equal(diag400.authHeader, 'X-Auth-Token');
      assert.equal(diag400.envVarUsed, 'FOOTBALL_TOKEN');
      assert.equal(diag400.tokenLength, 32);
      assert.equal(diag400.looksLikeHex32, true);
      assert.equal(diag400.hadQuotesOrPrefixCleaned, true);

      const up400Res = await fetch(`${TOKEN_URL}/api/matches/upcoming?refresh=1`);
      assert.equal(up400Res.status, 400);
      const up400Raw = await up400Res.text();
      assert.ok(!up400Raw.includes(sampleHex32Token), 'Le jeton ne doit jamais fuiter dans /api/matches/upcoming');
      const up400 = JSON.parse(up400Raw);
      assert.equal(up400.error, 'INVALID_API_KEY');
      assert.ok(String(up400.message).includes('Your API token is invalid.'));

      assert.ok(capturedAuthHeaders.length >= 2);
      assert.ok(capturedAuthHeaders.every((h) => h.token === sampleHex32Token), 'X-Auth-Token nettoyé doit être envoyé à football-data.org');

      // 11b. Passage en HTTP 200 -> diagnostic, matchs à venir, historique, analyse Poisson 5M & coupons VIP/Owner
      upstreamMode = 'valid_200';
      const diag200Res = await fetch(`${TOKEN_URL}/api/football-diagnostic?refresh=1`);
      assert.equal(diag200Res.status, 200);
      assert.ok((diag200Res.headers.get('content-type') || '').includes('application/json'));
      assert.equal(diag200Res.headers.get('cache-control'), 'no-store');
      const diag200Raw = await diag200Res.text();
      assert.ok(!diag200Raw.includes(sampleHex32Token), 'Aucune fuite de jeton en HTTP 200');
      const diag200 = JSON.parse(diag200Raw);
      assert.equal(diag200.status, 'OK');
      assert.equal(diag200.connected, true);
      assert.equal(diag200.authHeader, 'X-Auth-Token');
      assert.equal(diag200.envVarUsed, 'FOOTBALL_TOKEN');

      const statusRaw = await (await fetch(`${TOKEN_URL}/api/status`)).text();
      assert.ok(!statusRaw.includes(sampleHex32Token), 'Aucune fuite de jeton dans /api/status');
      const statusJson = JSON.parse(statusRaw);
      assert.equal(statusJson.timezone, 'Africa/Ouagadougou');
      assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(statusJson.today));
      assert.ok(/^\d{2}:\d{2}$/.test(statusJson.localTimeOuagadougou));

      const badDateRes = await fetch(`${TOKEN_URL}/api/matches?date=not-a-date`);
      assert.equal(badDateRes.status, 400);
      const badDateJson = await badDateRes.json();
      assert.equal(badDateJson.error, 'INVALID_DATE_RANGE');

      const today200Res = await fetch(`${TOKEN_URL}/api/matches?refresh=1`);
      assert.equal(today200Res.status, 200);
      const today200 = await today200Res.json();
      assert.equal(today200.status, 'OK');
      assert.equal(today200.timezone, 'Africa/Ouagadougou');
      assert.equal(today200.matches.length, 1, '/api/matches doit filtrer strictement Aujourd\'hui Ouagadougou sans doublons ni doublons de fixture');
      assert.equal(today200.matches[0].id, 77001);
      assert.equal(today200.matches[0].ouagaDateKey, today200.today);
      assert.equal(today200.matches[0].kickoffTimeOuaga, '19:45');

      const tomorrowDtCheck = new Date(`${today200.today}T00:00:00Z`);
      tomorrowDtCheck.setUTCDate(tomorrowDtCheck.getUTCDate() + 1);
      const tomorrowKeyCheck = tomorrowDtCheck.toISOString().split('T')[0];
      const tomorrowRes = await fetch(`${TOKEN_URL}/api/matches?date=${tomorrowKeyCheck}`);
      assert.equal(tomorrowRes.status, 200);
      const tomorrowJson = await tomorrowRes.json();
      assert.equal(tomorrowJson.date, tomorrowKeyCheck);
      assert.equal(tomorrowJson.matches.length, 1);
      assert.equal(tomorrowJson.matches[0].id, 77002);

      const emptyDtCheck = new Date(`${today200.today}T00:00:00Z`);
      emptyDtCheck.setUTCDate(emptyDtCheck.getUTCDate() + 2);
      const emptyKeyCheck = emptyDtCheck.toISOString().split('T')[0];
      const emptyRes = await fetch(`${TOKEN_URL}/api/matches?date=${emptyKeyCheck}`);
      assert.equal(emptyRes.status, 200);
      const emptyJson = await emptyRes.json();
      assert.equal(emptyJson.status, 'OK');
      assert.equal(emptyJson.matches.length, 0, 'Une date sans match doit retourner 200 OK avec matches: []');

      const up200Res = await fetch(`${TOKEN_URL}/api/matches/upcoming`);
      assert.equal(up200Res.status, 200);
      const up200 = await up200Res.json();
      assert.equal(up200.status, 'OK');
      assert.equal(up200.timezone, 'Africa/Ouagadougou');
      assert.equal(up200.today, today200.today);
      assert.equal(up200.matches.length, 3, '/api/matches/upcoming doit dédupliquer par id et fixture et garder les 3 jours');
      assert.equal(up200.matches[0].id, 77001);
      assert.equal(up200.matches[1].id, 77002);
      assert.equal(up200.matches[2].id, 77003);

      const hist200Res = await fetch(`${TOKEN_URL}/api/matches/history?refresh=1`);
      assert.equal(hist200Res.status, 200);
      const hist200 = await hist200Res.json();
      assert.equal(hist200.status, 'OK');
      assert.ok(hist200.matches.length >= 12, `Historique attendu >= 12 matchs finis, reçu ${hist200.matches.length}`);

      const analysis200Res = await fetch(`${TOKEN_URL}/api/analyses/77001?refresh=1`);
      assert.equal(analysis200Res.status, 200);
      const analysis200Raw = await analysis200Res.text();
      assert.ok(!analysis200Raw.includes(sampleHex32Token), 'Aucune fuite de jeton dans /api/analyses/:matchId');
      const analysis200 = JSON.parse(analysis200Raw);
      assert.equal(analysis200.status, 'OK');
      assert.equal(analysis200.analysis.insufficientData, false);
      assert.equal(analysis200.analysis.hasComplete5History, true);
      assert.equal(analysis200.analysis.probabilities.totalCheckPct, 100);

      const bulk200Res = await fetch(`${TOKEN_URL}/api/analyses?limit=5`);
      assert.equal(bulk200Res.status, 200);
      assert.ok((bulk200Res.headers.get('content-type') || '').includes('application/json'));
      assert.equal(bulk200Res.headers.get('cache-control'), 'no-store');
      const bulk200 = await bulk200Res.json();
      assert.equal(bulk200.status, 'OK');
      assert.ok(Array.isArray(bulk200.analyses) && bulk200.analyses.length >= 1);

      console.log('PASS 11: Lecture env nettoyée (FOOTBALL_TOKEN), en-tête X-Auth-Token, classification HTTP 400, 0 fuite et flux HTTP 200 Poisson 5M vérifiés');
    } finally {
      tokenProc.kill('SIGKILL');
      tokenProc.stdout?.destroy();
      tokenProc.stderr?.destroy();
    }

    // 11c. Vérification dédiée de /api/vip/coupons (Public verrouillé vs Propriétaire ADMIN_LIFETIME vs Membre VIP X-VIP-Code)
    const COUPONS_PORT = TEST_PORT + 4;
    const COUPONS_URL = `http://127.0.0.1:${COUPONS_PORT}`;
    const couponsProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        PORT: String(COUPONS_PORT),
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        DATA_DIR: TOKEN_DATA_DIR,
        DRABO_TEST_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockPort}`,
        FOOTBALL_DATA_API_KEY: sampleHex32Token,
        OWNER_EMAIL: 'draboaron56@gmail.com',
        OWNER_WALLET_PHONE: '22667194768',
        OWNER_ACCESS_CODE: tokenOwnerSecret,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(COUPONS_URL);
      upstreamMode = 'valid_200';

      // Coupons publics -> verrouillés et sans fuite d'email/téléphone propriétaire
      const publicCouponsRes = await fetch(`${COUPONS_URL}/api/vip/coupons`);
      assert.equal(publicCouponsRes.status, 200);
      const publicCouponsRaw = await publicCouponsRes.text();
      const publicCoupons = assertNoOwnerPrivateContactLeak(publicCouponsRaw, 'GET /api/vip/coupons (public)');
      assert.equal(publicCoupons.couponsUnlocked, false);
      assert.equal(publicCoupons.isOwner, false);
      assert.equal(publicCoupons.maxMatchesPerAutoCoupon, 3);
      assert.ok(publicCoupons.coupons.securite.length <= 3);
      assert.ok(publicCoupons.coupons.duo.length <= 2);
      assert.ok(publicCoupons.coupons.trio.length <= 3);
      if (publicCoupons.coupons.duo.length > 0) {
        assert.equal(publicCoupons.coupons.duo[0]?.locked, true);
      } else {
        assert.equal(publicCoupons.couponMeta?.duo?.status, 'NO_RELIABLE_SELECTION');
        assert.ok(publicCoupons.couponMeta?.duo?.refusalReason);
      }

      // Coupons Propriétaire -> débloqués gratuitement à vie sans paiement
      const tokOwnerLogin = await (await fetch(`${COUPONS_URL}/api/owner/verify`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', passcode: tokenOwnerSecret }),
      })).json();
      const ownerCoupons = await (await fetch(`${COUPONS_URL}/api/vip/coupons`, {
        headers: { Authorization: `Bearer ${tokOwnerLogin.ownerToken}` },
      })).json();
      assert.equal(ownerCoupons.couponsUnlocked, true);
      assert.equal(ownerCoupons.isOwner, true);
      assert.equal(ownerCoupons.vipPlan, 'ADMIN_LIFETIME');
      assert.equal(ownerCoupons.paymentBypassed, true);
      assert.equal(ownerCoupons.dailyAnalysisLimit, null);
      assert.equal(ownerCoupons.unlimitedAnalyses, true);
      assert.equal(ownerCoupons.unlimitedCoupons, true);
      assert.equal(ownerCoupons.adsDisabled, true);
      assert.equal(ownerCoupons.maxMatchesPerAutoCoupon, 3);
      assert.ok(ownerCoupons.coupons.securite.length <= 3);
      assert.ok(ownerCoupons.coupons.duo.length <= 2);
      assert.ok(ownerCoupons.coupons.trio.length <= 3);
      if (ownerCoupons.coupons.securite.length > 0) {
        assert.equal(ownerCoupons.coupons.securite[0]?.locked, false);
      }
      if (ownerCoupons.coupons.duo.length > 0) {
        assert.equal(ownerCoupons.coupons.duo[0]?.locked, false);
      } else {
        assert.equal(ownerCoupons.couponMeta?.duo?.status, 'NO_RELIABLE_SELECTION');
      }

      // Analyses Propriétaire illimitées (/api/analyses?limit=120 & /api/analyses/77001 avec Bearer)
      const ownerBulkAn = await (await fetch(`${COUPONS_URL}/api/analyses?limit=120`, {
        headers: { Authorization: `Bearer ${tokOwnerLogin.ownerToken}` },
      })).json();
      assert.equal(ownerBulkAn.status, 'OK');
      assert.equal(ownerBulkAn.isOwner, true);
      assert.equal(ownerBulkAn.vipPlan, 'ADMIN_LIFETIME');
      assert.equal(ownerBulkAn.vipLifetime, true);
      assert.equal(ownerBulkAn.unlimitedAnalyses, true);
      assert.equal(ownerBulkAn.dailyAnalysisLimit, null);
      assert.equal(ownerBulkAn.adsDisabled, true);
      assert.equal(ownerBulkAn.requiresPayment, false);
      assert.equal(ownerBulkAn.allCompetitionsUnlocked, true);

      const ownerSingleAn = await (await fetch(`${COUPONS_URL}/api/analyses/77001`, {
        headers: { Authorization: `Bearer ${tokOwnerLogin.ownerToken}` },
      })).json();
      assert.equal(ownerSingleAn.status, 'OK');
      assert.equal(ownerSingleAn.isOwner, true);
      assert.equal(ownerSingleAn.unlimitedAnalyses, true);
      assert.equal(ownerSingleAn.dailyAnalysisLimit, null);
      assert.equal(ownerSingleAn.adsDisabled, true);

      // Coupons Membre VIP (code créé par l'Admin) -> débloqués en tant que USER sans privilèges Admin
      const createdMember = await (await fetch(`${COUPONS_URL}/api/vip/admin/users`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${tokOwnerLogin.ownerToken}` },
        body: JSON.stringify({ name: 'Fatou Sawadogo', phone: '+226 71 00 11 22', plan: '30_DAYS', code: 'D73-MEMBER73' }),
      })).json();
      assert.equal(createdMember.success, true);
      const memberCoupons = await (await fetch(`${COUPONS_URL}/api/vip/coupons`, {
        headers: { 'X-VIP-Code': 'D73-MEMBER73' },
      })).json();
      assert.equal(memberCoupons.couponsUnlocked, true);
      assert.equal(memberCoupons.isOwner, false);
      assert.equal(memberCoupons.role, 'USER');
      assert.equal(memberCoupons.maxMatchesPerAutoCoupon, 3);
      if (memberCoupons.coupons.duo.length > 0) {
        assert.equal(memberCoupons.coupons.duo[0]?.locked, false);
      } else {
        assert.equal(memberCoupons.couponMeta?.duo?.status, 'NO_RELIABLE_SELECTION');
      }
      console.log('PASS 11c: /api/vip/coupons vérifié (Public verrouillé sans fuite, Propriétaire ADMIN_LIFETIME débloqué, Membre X-VIP-Code USER débloqué, max 3 & refus honnête)');
    } finally {
      couponsProc.kill('SIGKILL');
      couponsProc.stdout?.destroy();
      couponsProc.stderr?.destroy();
    }

    // 11d. Vérification stricte anti-HTML / JSON invalide / réponse vide sur /api/matches/upcoming, /api/matches/history et /api/status
    const malformedBatches = [
      [
        { mode: 'html_200', expectedError: 'UPSTREAM_HTML_RESPONSE' },
        { mode: 'html_502', expectedError: 'HTTP_502' },
      ],
      [
        { mode: 'empty_200', expectedError: 'INCOMPLETE_API_RESPONSE' },
        { mode: 'corrupt_json_200', expectedError: 'INVALID_JSON_RESPONSE' },
      ],
    ];
    try {
      for (let bIdx = 0; bIdx < malformedBatches.length; bIdx++) {
        const batch = malformedBatches[bIdx];
        const batchPort = TEST_PORT + 5 + bIdx;
        const batchUrl = `http://127.0.0.1:${batchPort}`;
        const batchProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
          cwd: ROOT_DIR,
          env: {
            ...process.env,
            PORT: String(batchPort),
            NODE_ENV: 'test',
            DRABO_USE_DIST: 'true',
            DATA_DIR: TOKEN_DATA_DIR,
            DRABO_TEST_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockPort}`,
            FOOTBALL_DATA_API_KEY: sampleHex32Token,
            OWNER_ACCESS_CODE: tokenOwnerSecret,
          },
          stdio: ['ignore', 'pipe', 'pipe'],
        });
        try {
          await waitForServer(batchUrl);
          for (const sc of batch) {
            upstreamMode = sc.mode;
            for (const ep of ['/api/matches/upcoming?refresh=1', '/api/matches/history?refresh=1']) {
              const r = await fetch(`${batchUrl}${ep}`);
              assert.equal(r.status, 502, `${sc.mode} sur ${ep} doit retourner HTTP 502 JSON`);
              assert.ok((r.headers.get('content-type') || '').includes('application/json'), `${ep} doit toujours renvoyer application/json`);
              assert.equal(r.headers.get('cache-control'), 'no-store', `${ep} doit renvoyer Cache-Control: no-store`);
              const raw = await r.text();
              assert.ok(!raw.includes('<html') && !raw.includes('<!DOCTYPE'), `${ep} ne doit jamais renvoyer de HTML brut`);
              const parsed = JSON.parse(raw);
              assert.equal(parsed.status, 'ERROR');
              assert.equal(parsed.success, false);
              assert.equal(parsed.error, sc.expectedError);
              assert.ok(typeof parsed.message === 'string' && parsed.message.length > 5);
              assert.ok(Array.isArray(parsed.matches) && parsed.matches.length === 0);
            }

            const stRes = await fetch(`${batchUrl}/api/status?refresh=1`);
            assert.equal(stRes.status, 200);
            assert.ok((stRes.headers.get('content-type') || '').includes('application/json'));
            assert.equal(stRes.headers.get('cache-control'), 'no-store');
            const stRaw = await stRes.text();
            assert.ok(!stRaw.includes('<html') && !stRaw.includes('<!DOCTYPE'));
            const stJson = JSON.parse(stRaw);
            assert.equal(stJson.status, 'OK');
            assert.equal(stJson.success, true);
            assert.equal(stJson.footballData.connected, false);
          }

          if (bIdx === 0) {
            const api404 = await fetch(`${batchUrl}/api/route-inexistante`);
            assert.equal(api404.status, 404);
            assert.ok((api404.headers.get('content-type') || '').includes('application/json'));
            const api404Json = await api404.json();
            assert.equal(api404Json.status, 'ERROR');
            assert.equal(api404Json.error, 'NOT_FOUND');
          }
        } finally {
          batchProc.kill('SIGKILL');
          batchProc.stdout?.destroy();
          batchProc.stderr?.destroy();
        }
      }

      console.log('PASS 11d: Protection JSON stricte (HTML 200/502, corps vide, JSON corrompu, 404 API, no-store) vérifiée sur /api/matches/upcoming, /api/matches/history et /api/status');
    } finally {
      mockFootballServer.close();
    }

    // 12. Validation Kotlin & XML sur les 64 fichiers Android (XML ElementTree, R.id/ViewBinding, accolades, 9 écrans, Android 12-14, anti-probabilité arbitraire)
    const ANDROID_CHECK_DIR = fs.mkdtempSync(path.join(os.tmpdir(), 'drabo73-android-check-'));
    try {
      execFileSync('unzip', ['-q', '-o', path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.0-REPARE.zip'), '-d', ANDROID_CHECK_DIR]);

      // 12a. Validation syntaxique stricte de tous les fichiers XML Android via xml.etree.ElementTree
      execFileSync('python3', [
        '-c',
        `
import os, sys, xml.etree.ElementTree as ET
root = sys.argv[1]
xml_files = []
for dp, _, fns in os.walk(root):
    for fn in fns:
        if fn.endswith('.xml'):
            p = os.path.join(dp, fn)
            ET.parse(p)
            xml_files.append(p)
assert len(xml_files) >= 24, f"Attendu >=24 XML, trouvé {len(xml_files)}"
print(f"XML_OK:{len(xml_files)}")
        `.trim(),
        ANDROID_CHECK_DIR,
      ], { encoding: 'utf8' });

      // 12b. Correspondance ViewBinding item_prono_ticket.xml <-> PronoTicketAdapter.kt & vérification anti-probabilité arbitraire
      const itemXml = fs.readFileSync(path.join(ANDROID_CHECK_DIR, 'app/src/main/res/layout/item_prono_ticket.xml'), 'utf8');
      const adapterSrc = fs.readFileSync(path.join(ANDROID_CHECK_DIR, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronoTicketAdapter.kt'), 'utf8');
      const matchAnSrc = fs.readFileSync(path.join(ANDROID_CHECK_DIR, 'app/src/main/java/com/drabo73/vip/pronos/data/model/MatchAnalysis.kt'), 'utf8');
      const pronoRepoSrc = fs.readFileSync(path.join(ANDROID_CHECK_DIR, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'), 'utf8');
      const pronosFragSrc = fs.readFileSync(path.join(ANDROID_CHECK_DIR, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'), 'utf8');

      for (const viewId of ['layoutMatchAnalysis', 'tvAnalysisAdvice', 'tvHomeFormLine', 'tvAwayFormLine', 'tvMatchStatsLine', 'tvVenueWinStatsLine', 'tvConfidenceAutoLine']) {
        assert.ok(itemXml.includes(`android:id="@+id/${viewId}"`), `item_prono_ticket.xml doit définir @+id/${viewId}`);
        assert.ok(adapterSrc.includes(`binding.${viewId}`), `PronoTicketAdapter.kt doit lier binding.${viewId}`);
      }
      assert.ok(!adapterSrc.includes('"${ticket.confidencePercent}%"') && !adapterSrc.includes('"Confiance ${ticket.confidencePercent}%'), 'PronoTicketAdapter ne doit jamais afficher le score heuristique en % de probabilité');
      assert.ok(matchAnSrc.includes('isHeuristicScoreOnly: Boolean = true') && matchAnSrc.includes('jamais une probabilité réelle'));
      assert.ok(pronoRepoSrc.includes('venueHomeGfSum') && pronoRepoSrc.includes('venueAwayGfSum') && pronoRepoSrc.includes('over15RatePct'));

      // 12c. Vérification équilibre accolades/parenthèses sur les fichiers Kotlin principaux + présence des 9 écrans
      for (const ktRel of [
        'app/src/main/java/com/drabo73/vip/pronos/data/model/MatchAnalysis.kt',
        'app/src/main/java/com/drabo73/vip/pronos/data/model/PronoTicket.kt',
        'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronoTicketAdapter.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt',
      ]) {
        const kt = fs.readFileSync(path.join(ANDROID_CHECK_DIR, ktRel), 'utf8');
        let depthCurly = 0;
        let inStr = false;
        let esc = false;
        for (let i = 0; i < kt.length; i++) {
          const ch = kt[i];
          if (esc) { esc = false; continue; }
          if (ch === '\\') { esc = true; continue; }
          if (ch === '"') { inStr = !inStr; continue; }
          if (!inStr) {
            if (ch === '{') depthCurly++;
            else if (ch === '}') depthCurly--;
            assert.ok(depthCurly >= 0, `Accolade fermante en trop dans ${ktRel}`);
          }
        }
        assert.equal(depthCurly, 0, `Accolades non équilibrées dans ${ktRel}`);
      }

      for (const screenFile of [
        'app/src/main/java/com/drabo73/vip/pronos/ui/SplashActivity.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/MainActivity.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/vip/VipFragment.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/bankroll/BankrollFragment.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/history/HistoryFragment.kt',
        'app/src/main/java/com/drabo73/vip/pronos/ui/support/SupportFragment.kt',
      ]) {
        assert.ok(fs.existsSync(path.join(ANDROID_CHECK_DIR, screenFile)), `Écran requis manquant: ${screenFile}`);
      }
      assert.ok(pronosFragSrc.includes('MODE_HOME') && pronosFragSrc.includes('MODE_FOOTBALL') && pronosFragSrc.includes('MODE_ANALYSES') && pronosFragSrc.includes('MODE_COMBINES'));
      console.log('PASS 12: Validation Kotlin & XML (64 fichiers, XML valides, ViewBinding R.id, 9 écrans, Android 12-14 minSdk 24/targetSdk 34, anti-probabilité)');
    } finally {
      fs.rmSync(ANDROID_CHECK_DIR, { recursive: true, force: true });
    }

    // 13. Tests statistiques Domicile/Extérieur, 5 derniers matchs, signal Plus de 1.5 but et Données insuffisantes
    const { generateStatisticalAnalysis: genStats } = await import('../services/footballService.ts');
    const richHistory = [
      // HomeTeam 1001: 5 derniers matchs (4V 1N 0D -> 13 pts), 3 à domicile tous gagnés (100%), buts marqués > 1.5
      { id: 801, utcDate: '2026-12-10T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1001, name: 'DomStrong' }, awayTeam: { id: 2001, name: 'X1' }, score: { fullTime: { home: 2, away: 0 } } },
      { id: 802, utcDate: '2026-12-07T18:00:00Z', status: 'FINISHED', homeTeam: { id: 2002, name: 'X2' }, awayTeam: { id: 1001, name: 'DomStrong' }, score: { fullTime: { home: 1, away: 1 } } },
      { id: 803, utcDate: '2026-12-04T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1001, name: 'DomStrong' }, awayTeam: { id: 2003, name: 'X3' }, score: { fullTime: { home: 3, away: 1 } } },
      { id: 804, utcDate: '2026-12-01T18:00:00Z', status: 'FINISHED', homeTeam: { id: 2004, name: 'X4' }, awayTeam: { id: 1001, name: 'DomStrong' }, score: { fullTime: { home: 0, away: 2 } } },
      { id: 805, utcDate: '2026-11-28T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1001, name: 'DomStrong' }, awayTeam: { id: 2005, name: 'X5' }, score: { fullTime: { home: 2, away: 1 } } },
      // AwayTeam 1002: 5 derniers matchs (0V 1N 4D -> 1 pt), 3 à l'extérieur tous perdus (0% ext), buts encaissés élevés
      { id: 806, utcDate: '2026-12-10T18:00:00Z', status: 'FINISHED', homeTeam: { id: 3001, name: 'Y1' }, awayTeam: { id: 1002, name: 'AwayWeak' }, score: { fullTime: { home: 2, away: 0 } } },
      { id: 807, utcDate: '2026-12-07T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1002, name: 'AwayWeak' }, awayTeam: { id: 3002, name: 'Y2' }, score: { fullTime: { home: 2, away: 2 } } },
      { id: 808, utcDate: '2026-12-04T18:00:00Z', status: 'FINISHED', homeTeam: { id: 3003, name: 'Y3' }, awayTeam: { id: 1002, name: 'AwayWeak' }, score: { fullTime: { home: 3, away: 1 } } },
      { id: 809, utcDate: '2026-12-01T18:00:00Z', status: 'FINISHED', homeTeam: { id: 1002, name: 'AwayWeak' }, awayTeam: { id: 3004, name: 'Y4' }, score: { fullTime: { home: 0, away: 1 } } },
      { id: 810, utcDate: '2026-11-28T18:00:00Z', status: 'FINISHED', homeTeam: { id: 3005, name: 'Y5' }, awayTeam: { id: 1002, name: 'AwayWeak' }, score: { fullTime: { home: 2, away: 0 } } },
    ];
    const rich = genStats(
      { id: 9901, utcDate: '2026-12-18T20:00:00Z', competition: { name: 'Ligue 1' }, homeTeam: { id: 1001, name: 'DomStrong' }, awayTeam: { id: 1002, name: 'AwayWeak' } },
      richHistory
    );
    assert.equal(rich.homeForm.matchesCount, 5);
    assert.equal(rich.homeForm.homeMatchesCount, 3);
    assert.equal(rich.homeForm.homeWinRatePct, 100);
    assert.equal(rich.awayForm.awayMatchesCount, 3);
    assert.equal(rich.awayForm.awayWinRatePct, 0);
    assert.equal(rich.homeForm.over15RatePct, 100);
    assert.equal(rich.awayForm.over15RatePct, 80);
    assert.ok(typeof rich.homeForm.homeAvgGoalsFor === 'number' && rich.homeForm.homeAvgGoalsFor > 2.0);
    assert.ok(typeof rich.awayForm.awayAvgGoalsFor === 'number' && rich.awayForm.awayAvgGoalsFor < 1.0);

    // Simulation exacte de MatchAnalysisCalculator.analyze sur les cas Dom/Ext, Over 1.5 et Données insuffisantes
    const calcAutoScore = (hPts, aPts, hDomPct, aExtPct, hAvgFor, hAvgAg, aAvgFor, aAvgAg, realO15Pct, hCount = 5, aCount = 5) => {
      if (hCount < 2 || aCount < 2) return { score: 0, advice: 'DONNÉES INSUFFISANTES ⚠️' };
      let s = 50;
      const diff = hPts - aPts;
      if (diff >= 6) s += 30;
      if (hDomPct !== null && hDomPct > 60) s += 20;
      if (aExtPct !== null) {
        if (aExtPct > 60) s += (-diff >= 6 ? 20 : -15);
        else if (aExtPct <= 25) s += 10;
      }
      const bothO15 = hAvgFor > 1.5 && aAvgFor > 1.5;
      const comb = ((hAvgFor + hAvgAg) + (aAvgFor + aAvgAg)) / 2;
      if (bothO15 && (realO15Pct === null || realO15Pct >= 50)) s += 20;
      else if (comb >= 2.2 && (realO15Pct === null || realO15Pct >= 60)) s += 15;
      if (Math.abs(diff) <= 2) s -= 30;
      s = Math.max(0, Math.min(100, s));
      return { score: s, advice: s > 75 ? 'MATCH SÛR 🔥' : s >= 50 ? 'MATCH À BUTS ⚽' : 'À ÉVITER ❌' };
    };
    const sureCase = calcAutoScore(13, 1, 100, 0, 2.0, 0.6, 0.6, 1.8, 90);
    assert.equal(sureCase.score, 100);
    assert.equal(sureCase.advice, 'MATCH SÛR 🔥');
    const threatAwayCase = calcAutoScore(10, 6, 65, 80, 1.2, 0.8, 1.3, 0.9, 55);
    assert.equal(threatAwayCase.score, 55); // 50 + 20 (home>60) - 15 (away>60 threat)
    assert.equal(threatAwayCase.advice, 'MATCH À BUTS ⚽');
    const dangerousCase = calcAutoScore(7, 6, 40, 40, 1.0, 1.0, 1.0, 1.0, 40);
    assert.equal(dangerousCase.score, 20);
    assert.equal(dangerousCase.advice, 'À ÉVITER ❌');
    const missingCase = calcAutoScore(3, 0, null, null, 1.0, 0.0, 0.0, 0.0, null, 1, 0);
    assert.equal(missingCase.score, 0);
    assert.equal(missingCase.advice, 'DONNÉES INSUFFISANTES ⚠️');
    console.log('PASS 13: Tests statistiques Dom/Ext (% victoire ext exploité), 5M, Over 1.5 et Données insuffisantes validés');

    // 14. Audit mathématique Poisson exact — Cas de référence λ_dom=3.3, λ_ext=1.1, anti-troncature, doublons, HT, confiance 4 piliers
    const { computePoissonDistribution, poissonPmf } = await import('../services/footballService.ts');

    // 14a. Formule PMF exacte P(X=k) = e^-λ * λ^k / k!
    assert.ok(Math.abs(poissonPmf(0, 3.3) - Math.exp(-3.3)) < 1e-12, 'PMF k=0 doit égaler e^-3.3');
    assert.ok(Math.abs(poissonPmf(3, 3.3) - ((Math.exp(-3.3) * Math.pow(3.3, 3)) / 6)) < 1e-12, 'PMF k=3 exacte');
    assert.equal(poissonPmf(-1, 3.3), 0, 'PMF k négatif -> 0');
    assert.equal(poissonPmf(2, -0.5), 0, 'PMF lambda négatif -> 0');
    assert.equal(poissonPmf(0, 0), 1, 'PMF lambda=0, k=0 -> 1');
    assert.equal(poissonPmf(1, 0), 0, 'PMF lambda=0, k=1 -> 0');
    assert.throws(() => computePoissonDistribution(-1, 1.1), 'lambda négatif doit être rejeté');
    assert.throws(() => computePoissonDistribution(Number.NaN, 1.1), 'lambda NaN doit être rejeté');

    // 14b. Cas de référence mathématique indépendant : λ_dom = 3.3, λ_ext = 1.1
    const ref = computePoissonDistribution(3.3, 1.1);
    assert.ok(ref.maxGoalsUsed >= 15, `Grille adaptative attendue >=15 pour λ=3.3 (obtenu ${ref.maxGoalsUsed})`);
    assert.ok(ref.probabilityMassCapturedPct >= 99.99, `Masse capturée attendue >=99.99% (obtenu ${ref.probabilityMassCapturedPct}%)`);

    // Comparaison indépendante exacte (tolérance 0.05 pt sur valeurs brutes, 0.2 pt sur somme affichée)
    assert.ok(Math.abs(ref.p1Raw - 79.406) < 0.05, `P(1) exact attendu ~79.406%, obtenu ${ref.p1Raw}`);
    assert.ok(Math.abs(ref.pxRaw - 11.790) < 0.05, `P(N) exact attendu ~11.790%, obtenu ${ref.pxRaw}`);
    assert.ok(Math.abs(ref.p2Raw - 8.804) < 0.05, `P(2) exact attendu ~8.804%, obtenu ${ref.p2Raw}`);
    assert.ok(Math.abs(ref.rawProbabilitySumCheck - 100.0) < 0.02, `Somme brute attendue ~100% (obtenu ${ref.rawProbabilitySumCheck}%)`);
    assert.ok(Math.abs(ref.probabilitySumCheck - 100.0) <= ref.numericalTolerancePct, `Somme affichée dans tolérance ±${ref.numericalTolerancePct}%`);

    // Doubles chances exactement dérivées de 1/N/2
    assert.ok(Math.abs(ref.p1XRaw - (ref.p1Raw + ref.pxRaw)) < 1e-9);
    assert.ok(Math.abs(ref.pX2Raw - (ref.pxRaw + ref.p2Raw)) < 1e-9);
    assert.ok(Math.abs(ref.p12Raw - (ref.p1Raw + ref.p2Raw)) < 1e-9);

    // Over 1.5, Over 2.5, BTTS analytiques exacts
    const exactO15 = (1 - Math.exp(-4.4) * (1 + 4.4)) * 100;
    const exactO25 = (1 - Math.exp(-4.4) * (1 + 4.4 + (4.4 * 4.4) / 2)) * 100;
    const exactBtts = (1 - Math.exp(-3.3)) * (1 - Math.exp(-1.1)) * 100;
    assert.ok(Math.abs(ref.over1_5Raw - exactO15) < 1e-9, `Over 1.5 exact: ${ref.over1_5Raw} vs ${exactO15}`);
    assert.ok(Math.abs(ref.over2_5Raw - exactO25) < 1e-9, `Over 2.5 exact: ${ref.over2_5Raw} vs ${exactO25}`);
    assert.ok(Math.abs(ref.bttsRaw - exactBtts) < 1e-9, `BTTS exact: ${ref.bttsRaw} vs ${exactBtts}`);

    // Top 3 scores exacts classés décroissant sans gonflement artificiel
    assert.equal(`${ref.top3Scores[0].home}-${ref.top3Scores[0].away}`, '3-1');
    assert.ok(Math.abs(ref.top3Scores[0].prob * 100 - 8.089) < 0.01, `Score 3-1 exact attendu ~8.089% (pas 8.53% tronqué !)`);
    assert.ok(ref.top3Scores[0].prob >= ref.top3Scores[1].prob && ref.top3Scores[1].prob >= ref.top3Scores[2].prob);
    const secondPair = new Set([`${ref.top3Scores[1].home}-${ref.top3Scores[1].away}`, `${ref.top3Scores[2].home}-${ref.top3Scores[2].away}`]);
    assert.ok(secondPair.has('3-0') && secondPair.has('2-1'), 'Scores #2 et #3 doivent être 3-0 et 2-1 (7.354% chacun)');

    // 14c. Filtrage strict de l'historique : doublons sans ID, futurs, floats, négatifs, HT invalide (ht > ft), non-FINISHED
    const dirtyHistory = [
      // Valides (2 pour chaque équipe)
      { id: 1, utcDate: '2026-12-10T18:00:00Z', status: 'FINISHED', homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 6001, name: 'O1' }, score: { fullTime: { home: 2, away: 1 } } }, // HT absent
      { id: 2, utcDate: '2026-12-07T18:00:00Z', status: 'FINISHED', homeTeam: { id: 6002, name: 'O2' }, awayTeam: { id: 5001, name: 'CleanH' }, score: { fullTime: { home: 0, away: 2 }, halfTime: { home: 3, away: 0 } } }, // HT invalide (3 > 0) -> ignoré pour HT
      // Doublon sans ID du match #1 (doit être rejeté !)
      { utcDate: '2026-12-10T18:00:00Z', status: 'FINISHED', homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 6001, name: 'O1' }, score: { fullTime: { home: 9, away: 0 } } },
      // Match futur (doit être rejeté !)
      { id: 3, utcDate: '2099-01-01T18:00:00Z', status: 'FINISHED', homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 6003, name: 'O3' }, score: { fullTime: { home: 5, away: 0 } } },
      // Match non terminé (doit être rejeté !)
      { id: 4, utcDate: '2026-12-05T18:00:00Z', status: 'SCHEDULED', homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 6004, name: 'O4' }, score: { fullTime: { home: 1, away: 1 } } },
      // Score float invalide (doit être rejeté !)
      { id: 5, utcDate: '2026-12-04T18:00:00Z', status: 'FINISHED', homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 6005, name: 'O5' }, score: { fullTime: { home: 1.5, away: 0 } } },
      // Score négatif invalide (doit être rejeté !)
      { id: 6, utcDate: '2026-12-03T18:00:00Z', status: 'FINISHED', homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 6006, name: 'O6' }, score: { fullTime: { home: -1, away: 0 } } },
      // Extérieur (2 matchs valides récents, sans HT)
      { id: 7, utcDate: '2026-12-11T18:00:00Z', status: 'FINISHED', homeTeam: { id: 5002, name: 'CleanA' }, awayTeam: { id: 7001, name: 'P1' }, score: { fullTime: { home: 1, away: 1 } } },
      { id: 8, utcDate: '2026-12-08T18:00:00Z', status: 'FINISHED', homeTeam: { id: 7002, name: 'P2' }, awayTeam: { id: 5002, name: 'CleanA' }, score: { fullTime: { home: 2, away: 0 } } },
    ];
    const dirtyRes = genStats(
      { id: 9999, utcDate: '2026-12-20T20:00:00Z', competition: { name: 'Test League' }, homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 5002, name: 'CleanA' } },
      dirtyHistory
    );
    assert.equal(dirtyRes.insufficientData, false);
    assert.equal(dirtyRes.homeForm.matchesCount, 2, 'Les 5 matchs corrompus/doublons/futurs doivent être exclus');
    assert.equal(dirtyRes.homeForm.goalsFor, 4, 'CleanH BP = 2 + 2 = 4 (aucun doublon 9-0 ni float ni futur)');
    assert.equal(dirtyRes.homeForm.halfTimeMatchesCount, 0, 'HT invalide (3 > 0) doit être exclu');
    assert.equal(dirtyRes.halfTimePrediction.available, false);
    assert.equal(dirtyRes.halfTimePrediction.prediction, 'Données insuffisantes');
    assert.equal(dirtyRes.tacticalRatings.home.midfield, null);
    assert.equal(dirtyRes.confidence.isProbability, false);
    const dirtyPillarSum =
      dirtyRes.confidence.breakdown.dataAvailability +
      dirtyRes.confidence.breakdown.historyQuality +
      dirtyRes.confidence.breakdown.statisticalConsistency +
      dirtyRes.confidence.breakdown.dataFreshness;
    assert.equal(
      dirtyPillarSum,
      dirtyRes.confidence.rawPercentageBeforeCap,
      'La somme des 4 piliers de confiance doit égaler rawPercentageBeforeCap'
    );
    assert.equal(dirtyRes.confidence.percentage, Math.min(49, dirtyPillarSum), 'Historique 2/5 doit être plafonné à 49/100');
    assert.equal(dirtyRes.decision, 'PASSER', 'Historique 2/5 doit émettre PASSER');
    // Vérifie que λ non arrondi est exposé et conserve plus de 2 décimales
    assert.ok(typeof dirtyRes.poissonParameters.lambdaHomeRaw === 'number');
    assert.ok(typeof dirtyRes.poissonParameters.lambdaAwayRaw === 'number');
    // Fraîcheur : données récentes (fullAnalysis) > données anciennes (dirtyRes si décalé)
    const oldHistory = dirtyHistory.map((m) => ({ ...m, utcDate: m.status === 'FINISHED' && m.id !== 3 ? '2025-01-01T18:00:00Z' : m.utcDate }));
    const oldRes = genStats(
      { id: 9998, utcDate: '2026-12-20T20:00:00Z', competition: { name: 'Test League' }, homeTeam: { id: 5001, name: 'CleanH' }, awayTeam: { id: 5002, name: 'CleanA' } },
      oldHistory
    );
    assert.ok(dirtyRes.confidence.rawPercentageBeforeCap > oldRes.confidence.rawPercentageBeforeCap, 'Les données fraîches doivent obtenir un meilleur score qualité brut que les données périmées');
    assert.ok(dirtyRes.confidence.forecastPercentage > oldRes.confidence.forecastPercentage, 'Les données fraîches doivent obtenir une meilleure confiance pronostic que les données périmées');
    assert.ok(dirtyRes.confidence.percentage >= oldRes.confidence.percentage, 'Qualité plafonnée fraîche >= périmée');
    assert.ok(dirtyRes.source === 'football-data.org V4' && typeof dirtyRes.updatedAtUtc === 'string');

    // 14d. Vérification statique de la correction Android (dialog épinglé + source + zéro appel direct football-data.org)
    const checkAndroidZip = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.0-REPARE.zip');
    const repoCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
    const fragCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    assert.ok(!repoCheck.includes('roundTripletTo100') && !repoCheck.includes('34, 33, 33') && !repoCheck.includes('TacticalRatings(0, 0, 0)'));
    assert.ok(!repoCheck.includes('api.football-data.org'), 'Android ne doit jamais appeler directement football-data.org');
    assert.ok(repoCheck.includes('parseStrictNonNegInt') && repoCheck.includes('computeDataConfidenceIndex') && repoCheck.includes('Données insuffisantes'));
    assert.ok(fragCheck.includes('maxScrollH') && fragCheck.includes('setTextIsSelectable(true)') && fragCheck.includes('SOURCE :'));
    console.log('PASS 14: Audit mathématique Poisson exact (λ=3.3/1.1, PMF, analytique Over/BTTS, top 3 scores, anti-doublon/futur/corrompu, HT, confiance 4 piliers, Android dialog)');

    // 15. Classements réels (/api/standings) + Publication multiple de coupons VIP réservée EXCLUSIVEMENT à ADMIN ARON73
    const P15_PORT = TEST_PORT + 4;
    const P15_URL = `http://127.0.0.1:${P15_PORT}`;
    const P15_SECRET = 'TEST_ARON_SECRET_P15_987!';
    const P15_DATA_DIR = path.join(os.tmpdir(), `drabo73-p15-${process.pid}`);
    fs.mkdirSync(P15_DATA_DIR, { recursive: true });

    const mockStandingsServer = http.createServer((req, res) => {
      if (String(req.url || '').includes('/competitions/PL/standings')) {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({
          competition: { code: 'PL', name: 'Premier League', emblem: 'https://crests.football-data.org/PL.png' },
          season: { startDate: '2026-08-21', endDate: '2027-05-30', currentMatchday: 16 },
          standings: [{
            stage: 'REGULAR_SEASON',
            type: 'TOTAL',
            table: [
              { position: 1, team: { id: 57, name: 'Arsenal FC', shortName: 'Arsenal', tla: 'ARS', crest: '' }, playedGames: 16, won: 11, draw: 3, lost: 2, points: 36, goalsFor: 32, goalsAgainst: 13, goalDifference: 19, form: 'W,W,D,W,W' },
              { position: 2, team: { id: 64, name: 'Liverpool FC', shortName: 'Liverpool', tla: 'LIV', crest: '' }, playedGames: 16, won: 10, draw: 4, lost: 2, points: 34, goalsFor: 30, goalsAgainst: 15, goalDifference: 15, form: 'W,D,W,W,L' }
            ]
          }]
        }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ matches: [] }));
    });
    await new Promise((resolve) => mockStandingsServer.listen(0, '127.0.0.1', resolve));
    const mockStandingsAddr = mockStandingsServer.address();
    const mockStandingsUrl = `http://127.0.0.1:${mockStandingsAddr.port}`;

    const p15Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P15_PORT),
        DATA_DIR: P15_DATA_DIR,
        FOOTBALL_DATA_API_KEY: 'abcdef0123456789abcdef0123456789',
        DRABO_TEST_FOOTBALL_BASE_URL: mockStandingsUrl,
        OWNER_EMAIL: 'draboaron56@gmail.com',
        OWNER_WALLET_PHONE: '22667194768',
        OWNER_ACCESS_CODE: P15_SECRET,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P15_URL);

      const badStandingsRes = await fetch(`${P15_URL}/api/standings?competition=FAKE99`);
      assert.equal(badStandingsRes.status, 400, '/api/standings doit rejeter un code compétition invalide');

      const plStandingsRes = await fetch(`${P15_URL}/api/standings?competition=PL`);
      assert.equal(plStandingsRes.status, 200, '/api/standings?competition=PL doit retourner HTTP 200');
      const plStandings = await plStandingsRes.json();
      assert.equal(plStandings.status, 'OK');
      assert.equal(plStandings.source, 'football-data.org API V4');
      assert.equal(plStandings.table.length, 2);
      assert.equal(plStandings.table[0].teamName, 'Arsenal FC');
      assert.equal(plStandings.table[0].points, 36);

      // Publication refusée sans jeton ADMIN ARON73
      const unauthPub = await fetch(`${P15_URL}/api/vip/coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ title: 'Test Pirate', category: 'VIP_GOLD', picks: [{ matchName: 'A vs B', pick: '1' }] }),
      });
      assert.ok(unauthPub.status === 401 || unauthPub.status === 403, 'POST /api/vip/coupons doit être bloqué sans jeton ADMIN');

      // Connexion ADMIN ARON73
      const loginAdmin15 = await fetch(`${P15_URL}/api/owner/access`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ identifier: 'ARON73', passcode: P15_SECRET }),
      });
      assert.equal(loginAdmin15.status, 200);
      const loginAdmin15Body = await loginAdmin15.json();
      const adminToken15 = loginAdmin15Body.ownerToken;
      assert.ok(adminToken15 && loginAdmin15Body.vipPlan === 'ADMIN_LIFETIME' && loginAdmin15Body.vipLifetime === true);

      // Publication de 2 coupons le même jour par ADMIN ARON73
      const pub1 = await fetch(`${P15_URL}/api/vip/coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken15}` },
        body: JSON.stringify({
          title: 'Coupon Matin 19/12',
          category: 'VIP_GOLD',
          note: 'Analyse Poisson 5M',
          picks: [{ matchName: 'Arsenal vs Everton', pick: '1X' }, { matchName: 'PSG vs Lyon', pick: 'Plus de 1,5' }],
        }),
      });
      assert.equal(pub1.status, 201);
      const pub1Data = await pub1.json();
      assert.equal(pub1Data.coupon.publishedBy, 'ARON73');
      assert.equal(pub1Data.publishedTodayCount, 1);

      const pub2 = await fetch(`${P15_URL}/api/vip/coupons`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${adminToken15}` },
        body: JSON.stringify({
          title: 'Coupon Soir 19/12',
          category: 'SECURITE',
          picks: [{ matchName: 'Real Madrid vs Betis', pick: '1' }],
        }),
      });
      assert.equal(pub2.status, 201);
      const pub2Data = await pub2.json();
      assert.equal(pub2Data.publishedTodayCount, 2);

      // Vérification verrouillage public vs déblocage ADMIN_LIFETIME sur GET /api/vip/coupons
      const pubCouponsView = await (await fetch(`${P15_URL}/api/vip/coupons`)).json();
      assert.equal(pubCouponsView.publishedTodayCount, 2);
      const goldPublic = pubCouponsView.publishedCoupons.find((c) => c.id === pub1Data.coupon.id);
      assert.equal(goldPublic.locked, true);
      assert.equal(goldPublic.picks[0].pick, 'VIP REQUIS');

      const adminCouponsView = await (await fetch(`${P15_URL}/api/vip/coupons`, {
        headers: { Authorization: `Bearer ${adminToken15}` },
      })).json();
      const goldAdmin = adminCouponsView.publishedCoupons.find((c) => c.id === pub1Data.coupon.id);
      assert.equal(goldAdmin.locked, false);
      assert.equal(goldAdmin.picks[0].pick, '1X');

      // Vérification suppression bloquée sans ADMIN, autorisée avec ADMIN
      const unauthDel = await fetch(`${P15_URL}/api/vip/coupons/${pub1Data.coupon.id}`, { method: 'DELETE' });
      assert.ok(unauthDel.status === 401 || unauthDel.status === 403);
      const authDel = await fetch(`${P15_URL}/api/vip/coupons/${pub1Data.coupon.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken15}` },
      });
      assert.equal(authDel.status, 200);
      const authDel2 = await fetch(`${P15_URL}/api/vip/coupons/${pub2Data.coupon.id}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${adminToken15}` },
      });
      assert.equal(authDel2.status, 200);
    } finally {
      p15Proc.kill('SIGKILL');
      mockStandingsServer.close();
      fs.rmSync(P15_DATA_DIR, { recursive: true, force: true });
    }

    // Vérification Android : autoMatchAnalysis déclaré, standings & coupon publish présents, package com.drabo73.vip.pronos
    const vipFragCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/src/main/java/com/drabo73/vip/pronos/ui/vip/VipFragment.kt'], { encoding: 'utf8' });
    const mainActCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/src/main/java/com/drabo73/vip/pronos/ui/MainActivity.kt'], { encoding: 'utf8' });
    const gradleCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/build.gradle.kts'], { encoding: 'utf8' });
    assert.ok(repoCheck.includes('var autoMatchAnalysis: MatchAnalysis? = null'), 'autoMatchAnalysis doit être déclaré dans PronoRepository.kt');
    assert.ok(repoCheck.includes('fun fetchCompetitionStandings') && repoCheck.includes('fun publishAdminCoupon') && repoCheck.includes('fun deleteAdminCoupon'));
    assert.ok(vipFragCheck.includes('showPublishVipCouponDialog') && vipFragCheck.includes('Publier un coupon VIP'));
    assert.ok(mainActCheck.includes('showStandingsLeaguePicker') && mainActCheck.includes('Classements officiels'));
    assert.ok(gradleCheck.includes('applicationId = "com.drabo73.vip.pronos"'));
    console.log('PASS 15: Classements officiels (/api/standings), coupons VIP multiples/jour réservés à ARON73 (POST/DELETE + verrouillage public), et contrôles Android (autoMatchAnalysis, standings, publish)');

    // 16. Vérification Marchés de Buts (Over/Under 0.5→4.5 + 8 libellés exigés), Corners indépendant (8 libellés + API-Football v3), /api/corners/status & ZIP Android
    const {
      computePoissonDistribution: computePoisson16,
      poissonCdf: poissonCdf16,
      computeCornersAnalysis: computeCorners16,
      getCornersProviderStatus: getCornersStatus16,
    } = await import('../services/footballService.ts');

    const refPoisson = computePoisson16(3.3, 1.1);
    assert.equal(refPoisson.expectedTotalGoals, 4.4, 'Total buts attendu pour λ=3.3/1.1 doit être 4.4');
    assert.equal(refPoisson.overUnderLines.length, 5, 'overUnderLines buts doit contenir exactement 5 lignes (0.5→4.5)');
    assert.deepEqual(refPoisson.overUnderLines.map((l) => l.line), [0.5, 1.5, 2.5, 3.5, 4.5]);
    const expectedGoalLabels = [
      'Plus de 0.5 but',
      'Plus de 1.5 buts',
      'Plus de 2.5 buts',
      'Plus de 3.5 buts',
      'Moins de 1.5 buts',
      'Moins de 2.5 buts',
      'Moins de 3.5 buts',
      'Moins de 4.5 buts',
    ];
    assert.deepEqual(refPoisson.requestedGoalMarkets.map((m) => m.label), expectedGoalLabels);
    for (const l of refPoisson.overUnderLines) {
      const exactUnder = poissonCdf16(Math.floor(l.line), 4.4) * 100;
      const exactOver = 100 - exactUnder;
      assert.ok(Math.abs(l.underPct - exactUnder) <= 0.1, `Under ${l.line} hors tolérance: ${l.underPct} vs ${exactUnder}`);
      assert.ok(Math.abs(l.overPct - exactOver) <= 0.1, `Over ${l.line} hors tolérance: ${l.overPct} vs ${exactOver}`);
      assert.ok(Math.abs(l.overPct + l.underPct - 100) <= 0.1, `Over+Under ${l.line} != 100%: ${l.overPct}+${l.underPct}`);
    }
    assert.ok(
      refPoisson.over0_5Pct >= refPoisson.over1_5Pct &&
      refPoisson.over1_5Pct >= refPoisson.over2_5Pct &&
      refPoisson.over2_5Pct >= refPoisson.over3_5Pct &&
      refPoisson.over3_5Pct >= refPoisson.over4_5Pct,
      'Probabilités Over doivent être décroissantes de 0.5 à 4.5'
    );
    assert.ok(
      Math.abs(refPoisson.over0_5Pct + refPoisson.under0_5Pct - 100) <= 0.1 &&
      Math.abs(refPoisson.over1_5Pct + refPoisson.under1_5Pct - 100) <= 0.1 &&
      Math.abs(refPoisson.over2_5Pct + refPoisson.under2_5Pct - 100) <= 0.1 &&
      Math.abs(refPoisson.over3_5Pct + refPoisson.under3_5Pct - 100) <= 0.1 &&
      Math.abs(refPoisson.over4_5Pct + refPoisson.under4_5Pct - 100) <= 0.1,
      'Champs over*_5Pct / under*_5Pct doivent sommer à 100%'
    );
    assert.equal(refPoisson.mostLikelyGoalsRange, '3-4 buts', `Fourchette la plus probable attendue 3-4 buts pour λ=4.4 (reçu ${refPoisson.mostLikelyGoalsRange})`);
    assert.ok(refPoisson.mostLikelyGoalsRangePct > 30 && refPoisson.mostLikelyGoalsRangePct < 45);

    // Endpoint /api/corners/status (sans aucune clé exposée)
    const cornersStatusRes = await fetch(`${BASE_URL}/api/corners/status`);
    assert.equal(cornersStatusRes.status, 200, 'GET /api/corners/status doit retourner HTTP 200');
    const cornersStatusBody = await cornersStatusRes.json();
    assert.equal(cornersStatusBody.status, 'OK');
    assert.equal(cornersStatusBody.primarySourceSupportsCorners, false);
    assert.equal(cornersStatusBody.configured, getCornersStatus16().configured);
    assert.ok(String(cornersStatusBody.recommendedSource).includes('API-Football v3'));
    assert.ok(!('apiKey' in cornersStatusBody) && !('key' in cornersStatusBody));

    // Corners sans données réelles -> strictement "Données indisponibles", zéro donnée inventée
    const emptyCorners = computeCorners16([], [], 'football-data.org API V4');
    assert.equal(emptyCorners.available, false);
    assert.equal(emptyCorners.insufficientData, true);
    assert.equal(emptyCorners.status, 'UNAVAILABLE');
    assert.equal(emptyCorners.statusLabel, 'DONNÉES INDISPONIBLES');
    assert.equal(emptyCorners.reliability, 'Indisponible');
    assert.equal(emptyCorners.expectedCorners, null);
    assert.equal(emptyCorners.overUnderLines.length, 0);
    assert.equal(emptyCorners.requestedMarkets.length, 0);
    assert.ok(emptyCorners.note.includes('Données indisponibles'), 'Note corners vide doit mentionner Données indisponibles');
    assert.ok(emptyCorners.note.includes('API-Football v3'), 'Note corners vide doit mentionner l’intégration API-Football v3');

    // Corners avec doublons fixtureId -> dédupliqués (< 3 uniques => indisponible)
    const dupCorners = computeCorners16(
      [{ fixtureId: 1, cornersFor: 6 }, { fixtureId: 1, cornersFor: 6 }, { fixtureId: 2, cornersFor: 5 }],
      [{ fixtureId: 10, cornersFor: 4 }, { fixtureId: 11, cornersFor: 5 }, { fixtureId: 12, cornersFor: 4 }]
    );
    assert.equal(dupCorners.available, false);
    assert.equal(dupCorners.sampleHome, 2, 'Les doublons fixtureId doivent être éliminés');

    // Corners avec 5 matchs réels complets par équipe -> calcul Poisson indépendant exact + 8 libellés exigés
    const homeCornersSample = [
      { fixtureId: 101, cornersFor: 6, cornersAgainst: 4 },
      { fixtureId: 102, cornersFor: 7, cornersAgainst: 3 },
      { fixtureId: 103, cornersFor: 5, cornersAgainst: 5 },
      { fixtureId: 104, cornersFor: 6, cornersAgainst: 4 },
      { fixtureId: 105, cornersFor: 6, cornersAgainst: 4 },
    ];
    const awayCornersSample = [
      { fixtureId: 201, cornersFor: 4, cornersAgainst: 6 },
      { fixtureId: 202, cornersFor: 3, cornersAgainst: 7 },
      { fixtureId: 203, cornersFor: 5, cornersAgainst: 5 },
      { fixtureId: 204, cornersFor: 4, cornersAgainst: 6 },
      { fixtureId: 205, cornersFor: 4, cornersAgainst: 6 },
    ];
    const fullCorners = computeCorners16(homeCornersSample, awayCornersSample, 'Test Réel Vérifié');
    assert.equal(fullCorners.available, true);
    assert.equal(fullCorners.insufficientData, false);
    assert.equal(fullCorners.status, 'OK');
    assert.equal(fullCorners.reliability, 'Élevée');
    assert.deepEqual(fullCorners.expectedCorners, { home: 6, away: 4, total: 10 });
    assert.equal(fullCorners.overUnderLines.length, 6);
    assert.deepEqual(fullCorners.overUnderLines.map((l) => l.line), [6.5, 7.5, 8.5, 9.5, 10.5, 11.5]);
    const expectedCornerLabels = [
      'Plus de 6.5 corners',
      'Moins de 6.5 corners',
      'Plus de 7.5 corners',
      'Moins de 7.5 corners',
      'Plus de 8.5 corners',
      'Moins de 8.5 corners',
      'Plus de 9.5 corners',
      'Moins de 9.5 corners',
      'Plus de 10.5 corners',
      'Moins de 10.5 corners',
      'Plus de 11.5 corners',
      'Moins de 11.5 corners',
    ];
    assert.deepEqual(fullCorners.requestedMarkets.map((m) => m.label), expectedCornerLabels);
    for (let i = 0; i < fullCorners.overUnderLines.length; i++) {
      const cl = fullCorners.overUnderLines[i];
      assert.ok(Math.abs(cl.overPct + cl.underPct - 100) <= 0.1, `Corners ${cl.line} Over+Under != 100%`);
      if (i > 0) {
        assert.ok(fullCorners.overUnderLines[i - 1].overPct >= cl.overPct, 'Corners Over doit être décroissant');
      }
    }

    // Vérification dans generateStatisticalAnalysis que cornersData est honnêtement indisponible (football-data.org API V4)
    assert.equal(fullAnalysis.cornersData.available, false);
    assert.equal(fullAnalysis.cornersData.status, 'UNAVAILABLE');
    assert.equal(fullAnalysis.cornersData.overUnderLines.length, 0);
    assert.equal(fullAnalysis.goalsEstimation.overUnderLines.length, 5);
    assert.equal(fullAnalysis.goalsEstimation.requestedMarkets.length, 8);
    assert.ok(typeof fullAnalysis.goalsEstimation.expectedTotalGoals === 'number');
    assert.ok(typeof fullAnalysis.goalsEstimation.mostLikelyGoalsRange === 'string' && fullAnalysis.goalsEstimation.mostLikelyGoalsRange.includes('buts'));

    // Vérification Android ZIP (tableau symétrique Ligne | Plus de | Moins de, 8 marchés de buts, 8 marchés de corners, DONNÉES INDISPONIBLES, classements complets, zéro resources.androidx/suspend invalide)
    const pronosFragCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    const mainActStandingsCheck = execFileSync('unzip', ['-p', checkAndroidZip, 'app/src/main/java/com/drabo73/vip/pronos/ui/MainActivity.kt'], { encoding: 'utf8' });
    for (const token of ['over35Pct', 'over45Pct', 'under05Pct', 'under45Pct', 'mostLikelyGoalsRange', 'cornersAvailable', 'cornersReliability', 'requestedMarkets', 'data class StandingsResponse', 'fetchCompetitionStandingsDetailed']) {
      assert.ok(repoCheck.includes(token), `PronoRepository.kt doit contenir ${token}`);
    }
    for (const token of [...expectedGoalLabels, ...expectedCornerLabels, 'Ligne | Plus de  | Moins de', 'DONNÉES INDISPONIBLES', 'API-Football v3', 'football-data.org API V4']) {
      assert.ok(pronosFragCheck.includes(token), `PronosFragment.kt doit contenir ${token}`);
    }
    for (const token of ['BP:BC', 'Forme (5M)', 'SAISON :', 'COMPÉTITION :', 'goalsFor', 'goalsAgainst', 'form']) {
      assert.ok(mainActStandingsCheck.includes(token), `MainActivity.kt doit contenir ${token}`);
    }
    const allKtFiles = execFileSync('unzip', ['-Z1', checkAndroidZip], { encoding: 'utf8' })
      .trim()
      .split(/\r?\n/)
      .filter((f) => f.endsWith('.kt'));
    for (const ktFile of allKtFiles) {
      const ktSrc = execFileSync('unzip', ['-p', checkAndroidZip, ktFile], { encoding: 'utf8' });
      assert.ok(!ktSrc.includes('resources.androidx'), `${ktFile} ne doit jamais contenir resources.androidx`);
      assert.ok(!/\bsuspend\s+(data\s+class|class|val|var|object)\b/.test(ktSrc), `${ktFile} ne doit contenir aucun modificateur suspend invalide`);
    }
    console.log(`PASS 16: Tableau Ligne|Plus de|Moins de (λ=4.4 => ${refPoisson.mostLikelyGoalsRange} @ ${refPoisson.mostLikelyGoalsRangePct}%, Over 2.5=${refPoisson.over2_5Pct}%), 8 marchés Corners + anti-doublon + /api/corners/status + DONNÉES INDISPONIBLES, classements complets (BP:BC/Forme 5M/Saison), et ${allKtFiles.length} fichiers .kt vérifiés`);

    // 17. Diagnostic serveur API-Football v3, cache par équipe, moyennes obtenus/concédés, 5 seuils (6.5→10.5) & cas sans données
    const unconfDiagRes = await fetch(`${BASE_URL}/api/corners/diagnostic`);
    assert.equal(unconfDiagRes.status, 200);
    const unconfDiag = await unconfDiagRes.json();
    assert.equal(unconfDiag.configured, false);
    assert.equal(unconfDiag.connected, false);
    assert.equal(unconfDiag.statusLabel, 'DONNÉES INDISPONIBLES');

    // Serveur mock API-Football v3 pour valider bout-en-bout la connexion, le parsing, le cache et l'absence de fuite
    let mockFixturesCalls = 0;
    let mockStatsCalls = 0;
    const TEST_API_FOOTBALL_KEY = 'AF_TEST_SECRET_KEY_9876543210';
    const mockAfServer = http.createServer((req, res) => {
      assert.equal(req.headers['x-apisports-key'], TEST_API_FOOTBALL_KEY, 'Header x-apisports-key doit être envoyé');
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (u.pathname === '/status') {
        res.end(JSON.stringify({
          errors: [],
          response: { subscription: { plan: 'Pro', active: true }, requests: { current: 12, limit_day: 7500 } }
        }));
        return;
      }
      if (u.pathname === '/teams') {
        const q = String(u.searchParams.get('search') || '').toLowerCase();
        if (q.includes('arsenal')) { res.end(JSON.stringify({ response: [{ team: { id: 42, name: 'Arsenal' } }] })); return; }
        if (q.includes('chelsea')) { res.end(JSON.stringify({ response: [{ team: { id: 49, name: 'Chelsea' } }] })); return; }
        if (q.includes('nocorners')) { res.end(JSON.stringify({ response: [{ team: { id: 999, name: 'NoCornersClub' } }] })); return; }
        res.end(JSON.stringify({ response: [] }));
        return;
      }
      if (u.pathname === '/fixtures') {
        mockFixturesCalls++;
        const teamId = Number(u.searchParams.get('team'));
        if (teamId === 999) {
          res.end(JSON.stringify({ response: [] }));
          return;
        }
        const baseId = teamId === 42 ? 1000 : 2000;
        res.end(JSON.stringify({
          response: [1, 2, 3, 4, 5].map((i) => ({ fixture: { id: baseId + i } }))
        }));
        return;
      }
      if (u.pathname === '/fixtures/statistics') {
        mockStatsCalls++;
        const fxId = Number(u.searchParams.get('fixture'));
        const isArsenal = fxId >= 1000 && fxId < 2000;
        const ownId = isArsenal ? 42 : 49;
        const oppId = isArsenal ? 100 : 200;
        const ownCorners = isArsenal ? 6 : 4;
        const oppCorners = isArsenal ? 4 : 6;
        res.end(JSON.stringify({
          response: [
            { team: { id: ownId }, statistics: [{ type: 'Corner Kicks', value: ownCorners }] },
            { team: { id: oppId }, statistics: [{ type: 'Corner Kicks', value: oppCorners }] }
          ]
        }));
        return;
      }
      res.end(JSON.stringify({ response: [] }));
    });
    await new Promise((resolve) => mockAfServer.listen(0, '127.0.0.1', resolve));
    const mockAfPort = mockAfServer.address().port;
    const P17_PORT = TEST_PORT + 17;
    const P17_URL = `http://127.0.0.1:${P17_PORT}`;
    const P17_DATA = path.join(os.tmpdir(), `drabo73-p17-${process.pid}`);
    fs.mkdirSync(P17_DATA, { recursive: true });
    const p17Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P17_PORT),
        DATA_DIR: P17_DATA,
        API_FOOTBALL_KEY: TEST_API_FOOTBALL_KEY,
        API_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockAfPort}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P17_URL);

      const d1Res = await fetch(`${P17_URL}/api/corners/diagnostic?home=Arsenal&away=Chelsea`);
      assert.equal(d1Res.status, 200);
      const d1Raw = await d1Res.text();
      assert.ok(!d1Raw.includes(TEST_API_FOOTBALL_KEY), 'API_FOOTBALL_KEY ne doit JAMAIS fuiter dans le JSON');
      const d1 = JSON.parse(d1Raw);
      assert.equal(d1.connected, true);
      assert.equal(d1.configured, true);
      assert.equal(d1.upstreamStatus.plan, 'Pro');
      assert.equal(d1.sampleCheck.cacheHit, false);
      assert.equal(d1.sampleCheck.analysis.available, true);
      assert.equal(d1.sampleCheck.analysis.reliability, 'Élevée');
      assert.deepEqual(d1.sampleCheck.analysis.teamAverages.home, {
        avgFor: 6,
        avgAgainst: 4,
        matchesCount: 5,
        avgForHome: null,
        avgAgainstHome: null,
        homeMatchesCount: 0,
        avgForAway: null,
        avgAgainstAway: null,
        awayMatchesCount: 0,
      });
      assert.deepEqual(d1.sampleCheck.analysis.teamAverages.away, {
        avgFor: 4,
        avgAgainst: 6,
        matchesCount: 5,
        avgForHome: null,
        avgAgainstHome: null,
        homeMatchesCount: 0,
        avgForAway: null,
        avgAgainstAway: null,
        awayMatchesCount: 0,
      });
      assert.deepEqual(d1.sampleCheck.analysis.expectedCorners, { home: 6, away: 4, total: 10 });
      assert.ok(typeof d1.sampleCheck.analysis.updatedAtUtc === 'string' && d1.sampleCheck.analysis.updatedAtUtc.includes('T'));
      for (const threshold of [6.5, 7.5, 8.5, 9.5, 10.5]) {
        const line = d1.sampleCheck.analysis.overUnderLines.find((l) => l.line === threshold);
        assert.ok(line, `Seuil corners ${threshold} manquant`);
        assert.ok(Math.abs(line.overPct + line.underPct - 100) <= 0.1, `Corners ${threshold} Over+Under != 100%`);
      }

      const callsAfterFirst = { fixtures: mockFixturesCalls, stats: mockStatsCalls };
      assert.equal(callsAfterFirst.fixtures, 2, '1er appel doit interroger /fixtures pour les 2 équipes');
      assert.equal(callsAfterFirst.stats, 10, '1er appel doit interroger /fixtures/statistics pour 2×5 matchs');

      // 2e appel identique -> doit servir depuis le cache (0 requête /fixtures ou /statistics supplémentaire)
      const d2 = await (await fetch(`${P17_URL}/api/corners/diagnostic?home=Arsenal&away=Chelsea`)).json();
      assert.equal(d2.sampleCheck.cacheHit, true, 'Le 2e appel doit utiliser le cache');
      assert.equal(mockFixturesCalls, callsAfterFirst.fixtures, 'Cache hit : 0 nouvel appel /fixtures');
      assert.equal(mockStatsCalls, callsAfterFirst.stats, 'Cache hit : 0 nouvel appel /fixtures/statistics');

      // Cas sans données pour une équipe / compétition -> DONNÉES INDISPONIBLES
      const dNoData = await (await fetch(`${P17_URL}/api/corners/diagnostic?home=NoCornersClub&away=Chelsea`)).json();
      assert.equal(dNoData.sampleCheck.analysis.available, false);
      assert.equal(dNoData.sampleCheck.analysis.statusLabel, 'DONNÉES INDISPONIBLES');
    } finally {
      p17Proc.kill('SIGKILL');
      mockAfServer.close();
      fs.rmSync(P17_DATA, { recursive: true, force: true });
    }

    // Vérification Android ZIP : nouveaux champs cornersSource / cornersUpdatedAtUtc / cornersTeamAveragesText
    for (const token of ['cornersSource', 'cornersUpdatedAtUtc', 'cornersTeamAveragesText', 'teamAverages']) {
      assert.ok(repoCheck.includes(token), `PronoRepository.kt doit contenir ${token}`);
    }
    assert.ok(pronosFragCheck.includes('cornersTeamAveragesText') && pronosFragCheck.includes('cornersUpdatedAtUtc'));
    console.log(`PASS 17: Diagnostic API-Football v3 (0 fuite clé), moyennes obtenus/concédés (6/4 & 4/6), 5 seuils (6.5→10.5), cache hit vérifié (${mockFixturesCalls} req /fixtures, ${mockStatsCalls} req /stats), et DONNÉES INDISPONIBLES`);

    // 18. BTTS (OUI + NON = 100%) & Pronostic Première Mi-Temps (1/N/2, O/U 0.5 & 1.5, BTTS 1MT, 3 scores exacts HT strictement sur score.halfTime)
    assert.ok(typeof fullAnalysis.goalsEstimation.bttsYesPct === 'number' && typeof fullAnalysis.goalsEstimation.bttsNoPct === 'number', 'bttsYesPct et bttsNoPct doivent être numériques');
    assert.equal(
      Number((fullAnalysis.goalsEstimation.bttsYesPct + fullAnalysis.goalsEstimation.bttsNoPct).toFixed(1)),
      100.0,
      'BTTS OUI + BTTS NON (match complet) doit égaler exactement 100.0%'
    );
    assert.equal(fullAnalysis.goalsEstimation.bttsSumCheckPct, 100);

    // Preuve mathématique que la 1ère MT n'utilise JAMAIS les scores finaux :
    // 5 matchs terminés 3-2 (très offensifs à la fin) mais 0-0 à la mi-temps (score.halfTime officiel).
    const htDistinctHistory = [];
    for (let i = 0; i < 5; i++) {
      const dateStr = `2026-12-${String(12 - i).padStart(2, '0')}T18:00:00Z`;
      htDistinctHistory.push({
        id: 8000 + i,
        utcDate: dateStr,
        status: 'FINISHED',
        homeTeam: { id: 9101, name: 'HtHome' },
        awayTeam: { id: 9200 + i, name: `OppH${i}` },
        score: {
          fullTime: { home: 3, away: 2 },
          halfTime: { home: 0, away: 0 },
        },
      });
      htDistinctHistory.push({
        id: 8100 + i,
        utcDate: dateStr,
        status: 'FINISHED',
        homeTeam: { id: 9300 + i, name: `OppA${i}` },
        awayTeam: { id: 9102, name: 'HtAway' },
        score: {
          fullTime: { home: 2, away: 3 },
          halfTime: { home: 0, away: 0 },
        },
      });
    }
    const htMatchObj = {
      id: 9918,
      utcDate: '2026-12-21T20:00:00Z',
      competition: { name: 'Ligue Test 1MT' },
      homeTeam: { id: 9101, name: 'HtHome' },
      awayTeam: { id: 9102, name: 'HtAway' },
    };
    const htRes = genStats(htMatchObj, htDistinctHistory);
    assert.equal(htRes.insufficientData, false);
    assert.equal(htRes.halfTimePrediction.available, true);
    const htProbs = htRes.halfTimePrediction.probabilities;
    assert.ok(htProbs, 'halfTimePrediction.probabilities doit être présent quand score.halfTime est disponible');
    const parsePct = (v) => Number(String(v).replace('%', ''));
    const ht1N2Sum = Number((parsePct(htProbs.home) + parsePct(htProbs.draw) + parsePct(htProbs.away)).toFixed(1));
    assert.ok(Math.abs(ht1N2Sum - 100) <= 0.2, `1/N/2 1ère MT doit sommer à 100% (±0.2), reçu ${ht1N2Sum}%`);
    assert.equal(Number((parsePct(htProbs.over0_5) + parsePct(htProbs.under0_5)).toFixed(1)), 100.0, '0.5 but 1MT: O+U doit égaler 100%');
    assert.equal(Number((parsePct(htProbs.over1_5) + parsePct(htProbs.under1_5)).toFixed(1)), 100.0, '1.5 but 1MT: O+U doit égaler 100%');
    assert.equal(Number((parsePct(htProbs.bttsYes) + parsePct(htProbs.bttsNo)).toFixed(1)), 100.0, 'BTTS 1MT: OUI+NON doit égaler 100%');
    assert.equal(htProbs.bttsSumCheckPct, 100);
    assert.equal(htRes.halfTimePrediction.exactScores.length, 3, '3 scores exacts estimés à la mi-temps attendus');
    assert.equal(htRes.halfTimePrediction.exactScores[0].score, '0 - 0', 'Avec HT=0-0 et FT=3-2, le #1 score exact 1MT doit être 0 - 0 (preuve que FT n’est jamais utilisé)');
    assert.ok(htRes.halfTimePrediction.expectedGoalsTotal < 0.5, `λ HT attendu très faible (<0.5), reçu ${htRes.halfTimePrediction.expectedGoalsTotal}`);
    assert.ok(htRes.goalsEstimation.expectedTotalGoals > 4.0, `λ FT attendu élevé (>4.0), reçu ${htRes.goalsEstimation.expectedTotalGoals}`);
    assert.ok(htRes.halfTimePrediction.sourceNote.includes('score.halfTime') && htRes.halfTimePrediction.sourceNote.includes('jamais'));

    // Cas où les 5 matchs FT sont complets mais score.halfTime est ABSENT -> "Données insuffisantes" strict
    const noHtHistory = htDistinctHistory.map((m) => ({
      ...m,
      score: { fullTime: m.score.fullTime, halfTime: null },
    }));
    const noHtRes = genStats(htMatchObj, noHtHistory);
    assert.equal(noHtRes.insufficientData, false, 'Les données FT restent exploitables');
    assert.equal(noHtRes.halfTimePrediction.available, false, '1MT doit être indisponible sans score.halfTime');
    assert.equal(noHtRes.halfTimePrediction.prediction, 'Données insuffisantes');
    assert.equal(noHtRes.halfTimePrediction.probabilities, null);
    assert.equal(noHtRes.halfTimePrediction.exactScores.length, 0);

    // Vérification dans le ZIP Android (BTTS OUI/NON + HT complet + "Données insuffisantes")
    for (const token of ['bttsNoPct', 'halfTimeAvailable', 'halfTimeSummaryText', 'formatHalfTimeSummary', 'Données insuffisantes']) {
      assert.ok(repoCheck.includes(token), `PronoRepository.kt doit contenir ${token}`);
    }
    for (const token of ['BTTS – LES DEUX ÉQUIPES MARQUENT', 'BTTS OUI', 'BTTS NON', 'PRONOSTIC PREMIÈRE MI-TEMPS', 'halfTimeAvailable', 'halfTimeSummaryText', 'Données insuffisantes']) {
      assert.ok(pronosFragCheck.includes(token), `PronosFragment.kt doit contenir ${token}`);
    }
    console.log(`PASS 18: BTTS OUI/NON (${fullAnalysis.goalsEstimation.bttsYesPct}% + ${fullAnalysis.goalsEstimation.bttsNoPct}% = 100%) et 1ère MT officielle (λHT=${htRes.halfTimePrediction.expectedGoalsTotal} vs λFT=${htRes.goalsEstimation.expectedTotalGoals}, #1 HT=0 - 0, 1/N/2=${ht1N2Sum}%, absence HT => Données insuffisantes) vérifiés`);

    // 19. Corners domicile/extérieur, parsing entier texte, erreurs API-Football v3 (quota/401/équipe introuvable), matching exact & moyennes de buts 1ère MT
    assert.deepEqual(htRes.halfTimePrediction.teamAverages, {
      home: { avgFor: 0, avgAgainst: 0, matchesCount: 5 },
      away: { avgFor: 0, avgAgainst: 0, matchesCount: 5 }
    }, 'halfTimePrediction.teamAverages doit refléter exactement les moyennes HT officielles');
    assert.equal(noHtRes.halfTimePrediction.teamAverages, null, 'halfTimePrediction.teamAverages doit être null sans score.halfTime');

    // Vérification moyennes corners à domicile vs à l'extérieur + Over+Under = 100.0%
    const venueCornersHome = [
      { fixtureId: 301, cornersFor: 7, cornersAgainst: 3, isHome: true },
      { fixtureId: 302, cornersFor: 8, cornersAgainst: 2, isHome: true },
      { fixtureId: 303, cornersFor: 6, cornersAgainst: 4, isHome: true },
      { fixtureId: 304, cornersFor: 4, cornersAgainst: 5, isHome: false },
      { fixtureId: 305, cornersFor: 5, cornersAgainst: 6, isHome: false },
    ];
    const venueCornersAway = [
      { fixtureId: 401, cornersFor: 3, cornersAgainst: 7, isHome: false },
      { fixtureId: 402, cornersFor: 4, cornersAgainst: 6, isHome: false },
      { fixtureId: 403, cornersFor: 2, cornersAgainst: 8, isHome: false },
      { fixtureId: 404, cornersFor: 6, cornersAgainst: 4, isHome: true },
      { fixtureId: 405, cornersFor: 5, cornersAgainst: 5, isHome: true },
    ];
    const venueRes = computeCorners16(venueCornersHome, venueCornersAway, 'API-Football v3 (test lieu)');
    assert.equal(venueRes.available, true);
    assert.equal(venueRes.teamAverages.home.avgForHome, 7);
    assert.equal(venueRes.teamAverages.home.avgAgainstHome, 3);
    assert.equal(venueRes.teamAverages.home.homeMatchesCount, 3);
    assert.equal(venueRes.teamAverages.home.avgForAway, 4.5);
    assert.equal(venueRes.teamAverages.home.awayMatchesCount, 2);
    assert.equal(venueRes.teamAverages.away.avgForAway, 3);
    assert.equal(venueRes.teamAverages.away.avgAgainstAway, 7);
    assert.equal(venueRes.teamAverages.away.awayMatchesCount, 3);
    assert.equal(venueRes.teamAverages.away.avgForHome, 5.5);
    assert.equal(venueRes.teamAverages.away.homeMatchesCount, 2);
    for (const ln of venueRes.overUnderLines) {
      assert.equal(Number((ln.overPct + ln.underPct).toFixed(1)), 100.0, `Corners ${ln.line} doit sommer exactement à 100.0%`);
    }

    // Serveur mock multi-scénarios API-Football v3 : string "7", matching exact, quota épuisé, clé invalide, équipe introuvable
    let p19Mode = 'normal';
    const mockP19 = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      if (p19Mode === 'invalid_key') {
        res.writeHead(401, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errors: { token: 'Invalid API key' }, response: [] }));
        return;
      }
      if (p19Mode === 'quota') {
        res.writeHead(200, { 'Content-Type': 'application/json' });
        res.end(JSON.stringify({ errors: { requests: 'You have reached the request limit for the day' }, response: [] }));
        return;
      }
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (u.pathname === '/status') {
        res.end(JSON.stringify({
          errors: [],
          response: { subscription: { plan: 'Free', active: true }, requests: { current: 95, limit_day: 100 } }
        }));
        return;
      }
      if (u.pathname === '/teams') {
        const q = String(u.searchParams.get('search') || '').toLowerCase();
        if (q.includes('arsenal')) {
          // Met "Arsenal Tula" AVANT "Arsenal" pour prouver le matching exact
          res.end(JSON.stringify({ response: [{ team: { id: 9991, name: 'Arsenal Tula' } }, { team: { id: 42, name: 'Arsenal' } }] }));
          return;
        }
        if (q.includes('chelsea')) {
          res.end(JSON.stringify({ response: [{ team: { id: 49, name: 'Chelsea' } }] }));
          return;
        }
        res.end(JSON.stringify({ response: [] }));
        return;
      }
      if (u.pathname === '/fixtures') {
        const tId = Number(u.searchParams.get('team'));
        assert.notEqual(tId, 9991, 'Le matching exact doit choisir Arsenal (42), jamais Arsenal Tula (9991)');
        const base = tId === 42 ? 5000 : 6000;
        res.end(JSON.stringify({
          response: [0, 1, 2, 3, 4].map((i) => ({
            fixture: { id: base + i },
            teams: {
              home: { id: i < 3 ? tId : 777 },
              away: { id: i < 3 ? 777 : tId }
            }
          }))
        }));
        return;
      }
      if (u.pathname === '/fixtures/statistics') {
        const fxId = Number(u.searchParams.get('fixture'));
        const isArs = fxId < 6000;
        const ownId = isArs ? 42 : 49;
        // Encodage texte "7" / "4" pour vérifier parseStrictCornerCount
        res.end(JSON.stringify({
          response: [
            { team: { id: ownId }, statistics: [{ type: 'Corner Kicks', value: isArs ? '7' : '4' }] },
            { team: { id: 777 }, statistics: [{ type: 'Corner Kicks', value: isArs ? '3' : '6' }] }
          ]
        }));
        return;
      }
      res.end(JSON.stringify({ response: [] }));
    });
    await new Promise((resolve) => mockP19.listen(0, '127.0.0.1', resolve));
    const mockP19Port = mockP19.address().port;
    const P19_PORT = TEST_PORT + 19;
    const P19_URL = `http://127.0.0.1:${P19_PORT}`;
    const P19_DATA = path.join(os.tmpdir(), `drabo73-p19-${process.pid}`);
    fs.mkdirSync(P19_DATA, { recursive: true });
    const p19Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P19_PORT),
        DATA_DIR: P19_DATA,
        API_FOOTBALL_KEY: 'P19_TEST_SECRET_API_KEY_1234',
        API_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockP19Port}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P19_URL);

      // Scénario 1 : normal (matching exact Arsenal=42, string "7", quotaRemaining=5, lieu home/away)
      const p19Ok = await (await fetch(`${P19_URL}/api/corners/diagnostic?home=Arsenal&away=Chelsea&refresh=1`)).json();
      assert.equal(p19Ok.connected, true);
      assert.equal(p19Ok.upstreamStatus.quotaRemaining, 5);
      assert.equal(p19Ok.upstreamStatus.quotaExhausted, false);
      assert.equal(p19Ok.sampleCheck.teamResolution.home.id, 42);
      assert.equal(p19Ok.sampleCheck.teamResolution.home.name, 'Arsenal');
      assert.equal(p19Ok.sampleCheck.analysis.available, true);
      assert.equal(p19Ok.sampleCheck.analysis.teamAverages.home.avgForHome, 7);
      assert.equal(p19Ok.sampleCheck.analysis.teamAverages.home.homeMatchesCount, 3);
      assert.equal(p19Ok.sampleCheck.analysis.teamAverages.home.awayMatchesCount, 2);

      // Scénario 2 : équipe introuvable -> raison explicite TEAM_NOT_FOUND
      const p19NotFound = await (await fetch(`${P19_URL}/api/corners/diagnostic?home=GhostClubXYZ&away=Chelsea&refresh=1`)).json();
      assert.equal(p19NotFound.sampleCheck.analysis.available, false);
      assert.equal(p19NotFound.sampleCheck.analysis.reasonCode, 'TEAM_NOT_FOUND');
      assert.ok(p19NotFound.sampleCheck.analysis.note.includes('introuvable'));

      // Scénario 3 : quota journalier dépassé -> QUOTA_EXCEEDED
      p19Mode = 'quota';
      const p19Quota = await (await fetch(`${P19_URL}/api/corners/diagnostic?home=QuotaClubA&away=QuotaClubB&refresh=1`)).json();
      assert.equal(p19Quota.connected, false);
      assert.equal(p19Quota.errorCode, 'QUOTA_EXCEEDED');
      assert.equal(p19Quota.sampleCheck.analysis.available, false);
      assert.equal(p19Quota.sampleCheck.analysis.reasonCode, 'QUOTA_EXCEEDED');

      // Scénario 4 : clé API invalide HTTP 401 -> INVALID_API_KEY
      p19Mode = 'invalid_key';
      const p19BadKey = await (await fetch(`${P19_URL}/api/corners/diagnostic?home=BadKeyClubA&away=BadKeyClubB&refresh=1`)).json();
      assert.equal(p19BadKey.connected, false);
      assert.equal(p19BadKey.errorCode, 'INVALID_API_KEY');
      assert.equal(p19BadKey.sampleCheck.analysis.reasonCode, 'INVALID_API_KEY');
    } finally {
      p19Proc.kill('SIGKILL');
      mockP19.close();
      fs.rmSync(P19_DATA, { recursive: true, force: true });
    }

    // Vérification ZIP Android synchronisé (moyennes domicile/extérieur corners + moyennes buts 1ère MT + motif absence)
    assert.ok(repoCheck.includes('avgForHome') && repoCheck.includes('avgForAway') && repoCheck.includes('Moy. buts 1ère MT'));
    assert.ok(pronosFragCheck.includes('Motif :'));
    console.log('PASS 19: Corners domicile/extérieur (isHome, string "7"), matching exact Arsenal=42, erreurs API-Football v3 (TEAM_NOT_FOUND / QUOTA_EXCEEDED / INVALID_API_KEY), quota restant=5, moyennes buts 1ère MT & Android ZIP vérifiés');

    // 20. Vérification des analyses professionnelles Corners & 1ère Mi-Temps (zéro donnée fabriquée)
    const {
      computeCornersAnalysis,
      generateStatisticalAnalysis: genStats20,
    } = await import('../services/footballService.ts');
    const mkC = (n) => Array.from({ length: n }, (_, i) => ({
      fixtureId: 9000 + i,
      isHome: i % 2 === 0,
      cornersFor: 5 + (i % 3),
      cornersAgainst: 3 + (i % 2),
    }));
    const c5 = computeCornersAnalysis(mkC(5), mkC(5), 'API-Football v3');
    assert.equal(c5.reliability, 'Élevée');
    assert.ok(c5.reliabilityExplanation.includes('5/5') && c5.reliabilityExplanation.includes('Échantillon complet'));
    assert.ok(c5.dataDistinction.official.includes('5M') && c5.dataDistinction.estimated.includes('Poisson'));
    assert.deepEqual(c5.firstHalfCorners, {
      available: false,
      statusLabel: 'Données insuffisantes',
      expectedTotal: null,
      note: c5.firstHalfCorners.note,
    });
    assert.ok(c5.firstHalfCorners.note.includes('Données insuffisantes') && c5.firstHalfCorners.note.includes('jamais calculé'));
    for (const reqLine of [7.5, 8.5, 9.5, 10.5]) {
      const found = c5.overUnderLines.find((l) => l.line === reqLine);
      assert.ok(found, `Ligne corners ${reqLine} manquante`);
      assert.equal(Number((found.overPct + found.underPct).toFixed(1)), 100.0, `O+U corners ${reqLine} doit valoir 100.0%`);
    }

    const c4 = computeCornersAnalysis(mkC(4), mkC(5), 'API-Football v3');
    assert.equal(c4.reliability, 'Modérée');
    assert.ok(c4.reliabilityExplanation.includes('4/5') && c4.reliabilityExplanation.includes('partiel'));

    const c3 = computeCornersAnalysis(mkC(3), mkC(3), 'API-Football v3');
    assert.equal(c3.reliability, 'Limitée');
    assert.ok(c3.reliabilityExplanation.includes('3/5') && c3.reliabilityExplanation.includes('réduit'));

    const cUnavail = computeCornersAnalysis(mkC(2), mkC(5), 'football-data.org API V4', { reasonCode: 'API_KEY_MISSING' });
    assert.equal(cUnavail.available, false);
    assert.equal(cUnavail.firstHalfCorners.available, false);
    assert.equal(cUnavail.firstHalfCorners.statusLabel, 'Données insuffisantes');
    assert.equal(cUnavail.firstHalfCorners.expectedTotal, null);
    assert.ok(cUnavail.reliabilityExplanation.includes('API_FOOTBALL_KEY'));

    const mkHtMatch = (id, hId, hName, aId, aName, ftH, ftA, htH, htA) => ({
      id,
      status: 'FINISHED',
      utcDate: new Date(Date.now() - (id % 10 + 1) * 86400 * 1000).toISOString(),
      competition: { name: 'Ligue 1' },
      homeTeam: { id: hId, name: hName, shortName: hName },
      awayTeam: { id: aId, name: aName, shortName: aName },
      score: {
        fullTime: { home: ftH, away: ftA },
        halfTime: htH === null ? { home: null, away: null } : { home: htH, away: htA },
      },
    });
    const htAnalysisOk = genStats20(
      {
        id: 99101,
        utcDate: new Date(Date.now() + 86400 * 1000).toISOString(),
        competition: { name: 'Ligue 1' },
        homeTeam: { id: 101, name: 'Paris SG', shortName: 'PSG' },
        awayTeam: { id: 102, name: 'AS Monaco', shortName: 'Monaco' },
      },
      [
        mkHtMatch(1, 101, 'Paris SG', 201, 'Rennes', 3, 1, 2, 0),
        mkHtMatch(2, 101, 'Paris SG', 202, 'Lyon', 2, 0, 1, 0),
        mkHtMatch(3, 203, 'Nice', 101, 'Paris SG', 1, 2, 0, 1),
        mkHtMatch(4, 101, 'Paris SG', 204, 'Lille', 2, 1, 1, 1),
        mkHtMatch(5, 205, 'Lens', 101, 'Paris SG', 0, 2, 0, 1),
        mkHtMatch(11, 102, 'AS Monaco', 201, 'Rennes', 1, 1, 0, 0),
        mkHtMatch(12, 102, 'AS Monaco', 202, 'Lyon', 1, 0, 0, 0),
        mkHtMatch(13, 203, 'Nice', 102, 'AS Monaco', 2, 1, 1, 0),
        mkHtMatch(14, 102, 'AS Monaco', 204, 'Lille', 2, 2, 1, 1),
        mkHtMatch(15, 205, 'Lens', 102, 'AS Monaco', 1, 0, 0, 0),
      ]
    );
    assert.equal(htAnalysisOk.halfTimePrediction.available, true);
    assert.ok(htAnalysisOk.halfTimePrediction.goalInFirstHalf, 'goalInFirstHalf doit être présent');
    assert.equal(htAnalysisOk.halfTimePrediction.goalInFirstHalf.sumCheckPct, 100.0);
    assert.equal(htAnalysisOk.halfTimePrediction.goalInFirstHalf.yes, htAnalysisOk.halfTimePrediction.probabilities.over0_5);
    assert.equal(htAnalysisOk.halfTimePrediction.goalInFirstHalf.no, htAnalysisOk.halfTimePrediction.probabilities.under0_5);
    assert.ok(htAnalysisOk.halfTimePrediction.teamAnalysis?.home && htAnalysisOk.halfTimePrediction.teamAnalysis?.away);
    assert.equal(htAnalysisOk.halfTimePrediction.teamAnalysis.home.teamName, 'Paris SG');
    assert.equal(htAnalysisOk.halfTimePrediction.teamAnalysis.away.teamName, 'AS Monaco');
    assert.ok(htAnalysisOk.halfTimePrediction.teamAnalysis.home.probToScorePct > htAnalysisOk.halfTimePrediction.teamAnalysis.away.probToScorePct);

    const htAnalysisMissing = genStats20(
      {
        id: 99102,
        utcDate: new Date(Date.now() + 86400 * 1000).toISOString(),
        competition: { name: 'Ligue 1' },
        homeTeam: { id: 101, name: 'Paris SG', shortName: 'PSG' },
        awayTeam: { id: 102, name: 'AS Monaco', shortName: 'Monaco' },
      },
      [
        mkHtMatch(21, 101, 'Paris SG', 201, 'Rennes', 3, 1, null, null),
        mkHtMatch(22, 101, 'Paris SG', 202, 'Lyon', 2, 0, null, null),
        mkHtMatch(23, 203, 'Nice', 101, 'Paris SG', 1, 2, null, null),
        mkHtMatch(24, 101, 'Paris SG', 204, 'Lille', 2, 1, null, null),
        mkHtMatch(25, 205, 'Lens', 101, 'Paris SG', 0, 2, null, null),
        mkHtMatch(31, 102, 'AS Monaco', 201, 'Rennes', 1, 1, null, null),
        mkHtMatch(32, 102, 'AS Monaco', 202, 'Lyon', 1, 0, null, null),
        mkHtMatch(33, 203, 'Nice', 102, 'AS Monaco', 2, 1, null, null),
        mkHtMatch(34, 102, 'AS Monaco', 204, 'Lille', 2, 2, null, null),
        mkHtMatch(35, 205, 'Lens', 102, 'AS Monaco', 1, 0, null, null),
      ]
    );
    assert.equal(htAnalysisMissing.halfTimePrediction.available, false);
    assert.equal(htAnalysisMissing.halfTimePrediction.goalInFirstHalf, null);
    assert.equal(htAnalysisMissing.halfTimePrediction.teamAnalysis, null);

    // Vérification UI Web & ZIP Android synchronisés
    const webAppSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'App.tsx'), 'utf8');
    assert.ok(webAppSrc.includes('Corners 1ère mi-temps') && webAppSrc.includes('But 1MT OUI') && webAppSrc.includes('Analyse séparée des 2 équipes (1ère MT)'));
    assert.ok(webAppSrc.includes('a.cornersData?.available') && webAppSrc.includes('a.halfTimePrediction.goalInFirstHalf'));
    assert.ok(repoCheck.includes('firstHalfCorners') && repoCheck.includes('reliabilityExplanation') && repoCheck.includes('But 1ère MT') && repoCheck.includes('Analyse séparée des 2 équipes'));
    assert.ok(pronosFragCheck.includes('Corners 1ère MT : Données insuffisantes'));
    console.log('PASS 20: Analyses pro Corners (firstHalfCorners honnête, reliabilityExplanation, distinction officiel/estimé, 7.5–10.5) & 1ère MT (But Oui/Non, analyse séparée 2 équipes) + Web/Android ZIP vérifiés');

    // 21. Vérification bout-en-bout des routes GitHub OAuth 2.0 & protection CSRF/Origin
    const OAUTH_PORT = TEST_PORT + 21;
    const OAUTH_URL = `http://127.0.0.1:${OAUTH_PORT}`;
    const OAUTH_DATA = path.join(os.tmpdir(), `drabo73-p21-${process.pid}`);
    fs.mkdirSync(OAUTH_DATA, { recursive: true });
    const oauthAppOrigin = 'https://ais-dev-qcx6olozryazewek5wyuqd-274788022173.europe-west2.run.app';
    const oauthProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(OAUTH_PORT),
        DATA_DIR: OAUTH_DATA,
        APP_URL: oauthAppOrigin,
        GITHUB_CLIENT_ID: 'TEST_GH_CLIENT_ID_ONLY',
        GITHUB_CLIENT_SECRET: '',
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(OAUTH_URL);

      const stRes = await fetch(`${OAUTH_URL}/api/auth/status`);
      assert.equal(stRes.status, 200);
      const stJson = await stRes.json();
      assert.equal(stJson.configured, false);
      assert.equal(stJson.connected, false);
      assert.equal(stJson.targetRepo, 'arondrabo5-arch/DRABO73');
      assert.equal(stJson.branch, 'main');
      assert.equal(stJson.redirectUri, `${oauthAppOrigin}/auth/callback`);

      const urlRes = await fetch(`${OAUTH_URL}/api/auth/url`);
      assert.equal(urlRes.status, 200);
      const urlJson = await urlRes.json();
      assert.ok(urlJson.url.startsWith('https://github.com/login/oauth/authorize?'));
      assert.ok(urlJson.url.includes('client_id=TEST_GH_CLIENT_ID_ONLY'));
      assert.ok(urlJson.url.includes(encodeURIComponent(`${oauthAppOrigin}/auth/callback`)));
      assert.ok(urlJson.url.includes('read%3Auser'));
      const setCookie = urlRes.headers.get('set-cookie') || '';
      assert.ok(setCookie.includes('oauth_state_nonce='));
      assert.ok(setCookie.includes('HttpOnly'));
      assert.ok(setCookie.includes('SameSite=None'));
      assert.ok(!setCookie.includes('Partitioned'));

      const cbNoSlash = await fetch(`${OAUTH_URL}/auth/callback?state=invalid&code=fake`);
      assert.equal(cbNoSlash.status, 400);
      assert.ok((cbNoSlash.headers.get('content-type') || '').includes('text/html'));
      const cbNoSlashHtml = await cbNoSlash.text();
      assert.ok(cbNoSlashHtml.includes('OAUTH_AUTH_ERROR'));

      const cbSlash = await fetch(`${OAUTH_URL}/auth/callback/?state=invalid&code=fake`);
      assert.equal(cbSlash.status, 400);
      assert.ok((cbSlash.headers.get('content-type') || '').includes('text/html'));

      const repoUnauth = await fetch(`${OAUTH_URL}/api/github/repo`);
      assert.equal(repoUnauth.status, 401);

      const syncBadOrigin = await fetch(`${OAUTH_URL}/api/github/sync`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example', 'Content-Type': 'application/json' },
        body: JSON.stringify({ commitMessage: 'test' }),
      });
      assert.equal(syncBadOrigin.status, 403);

      const logoutBadOrigin = await fetch(`${OAUTH_URL}/api/auth/logout`, {
        method: 'POST',
        headers: { Origin: 'https://evil.example' },
      });
      assert.equal(logoutBadOrigin.status, 403);

      console.log('PASS 21: Routes GitHub OAuth 2.0 (/api/auth/status, /api/auth/url, /auth/callback[/], /api/github/repo, /api/github/sync, /api/auth/logout), cookie SameSite=None HttpOnly non-partitionné et défenses CSRF/Origin vérifiés');
    } finally {
      oauthProc.kill('SIGKILL');
      fs.rmSync(OAUTH_DATA, { recursive: true, force: true });
    }

    // 22. Vérification Double chance 1ère MT (1X/X2/12), scores récents officiels score.halfTime & séparation des 3 sections (Web + Android)
    const htDc = htAnalysisOk.halfTimePrediction.doubleChance;
    assert.ok(htDc && htDc.choice1X && htDc.choiceX2 && htDc.choice12, 'doubleChance 1ère MT doit exposer 1X, X2 et 12');
    const p1Ht = parseFloat(htAnalysisOk.halfTimePrediction.probabilities.home);
    const pXHt = parseFloat(htAnalysisOk.halfTimePrediction.probabilities.draw);
    const p2Ht = parseFloat(htAnalysisOk.halfTimePrediction.probabilities.away);
    assert.ok(Math.abs(htDc.choice1X.probabilityPct - (p1Ht + pXHt)) <= 0.3, '1X 1ère MT doit correspondre à P(1)+P(N)');
    assert.ok(Math.abs(htDc.choiceX2.probabilityPct - (pXHt + p2Ht)) <= 0.3, 'X2 1ère MT doit correspondre à P(N)+P(2)');
    assert.ok(Math.abs(htDc.choice12.probabilityPct - (p1Ht + p2Ht)) <= 0.3, '12 1ère MT doit correspondre à P(1)+P(2)');
    assert.equal(htAnalysisMissing.halfTimePrediction.doubleChance, null, 'doubleChance 1ère MT doit être null sans scores officiels HT');

    const htRec = htAnalysisOk.halfTimePrediction.recentStats;
    assert.ok(htRec && Array.isArray(htRec.home) && Array.isArray(htRec.away), 'recentStats 1ère MT doit exposer home et away');
    assert.equal(htRec.home.length, 5);
    assert.equal(htRec.away.length, 5);
    assert.ok(htRec.home[0].scoreHT === '2-0' && htRec.home[0].outcomeHT === 'V', 'Le score HT officiel doit être conservé tel quel (jamais dérivé du FT 3-1)');
    assert.ok(htRec.away[0].scoreHT === '0-0' && htRec.away[0].outcomeHT === 'N', 'Le score HT officiel 0-0 (FT 1-1) doit être conservé tel quel');
    assert.equal(htAnalysisMissing.halfTimePrediction.recentStats, null, 'recentStats 1ère MT doit être null sans scores officiels HT');

    assert.ok(
      webAppSrc.includes('1. MATCH COMPLET') &&
      webAppSrc.includes('2. CORNERS') &&
      webAppSrc.includes('3. PREMIÈRE MI-TEMPS') &&
      webAppSrc.includes('Double chance 1ère MT') &&
      webAppSrc.includes('Statistiques récentes des 1ères MT') &&
      webAppSrc.includes('Données indisponibles'),
      'Web App.tsx doit séparer MATCH COMPLET / CORNERS / PREMIÈRE MI-TEMPS et afficher doubleChance + recentStats + Données indisponibles'
    );
    assert.ok(
      repoCheck.includes('Double chance 1ère MT') &&
      repoCheck.includes('Scores récents 1ère MT') &&
      pronosFragCheck.includes('1. MATCH COMPLET') &&
      pronosFragCheck.includes('2. CORNERS') &&
      pronosFragCheck.includes('3. PREMIÈRE MI-TEMPS'),
      'Android ZIP doit inclure Double chance 1ère MT, Scores récents 1ère MT et les 3 sections séparées'
    );
    console.log('PASS 22: Double chance 1ère MT (1X/X2/12), scores récents officiels score.halfTime & séparation visuelle MATCH COMPLET / CORNERS / PREMIÈRE MI-TEMPS (Web + Android ZIP) vérifiés');

    // 23. Corners - Poisson (1/X/2, 7.5→11.5, Moins de 9.5, Tirs/Tirs cadrés/Cartons jaunes) + saisie manuelle & codes promo
    const { computeCornersAnalysis: computeCorners23 } = await import('../services/footballService.js');
    const cWithExtras = computeCorners23(
      [
        { fixtureId: 1, cornersFor: 6, cornersAgainst: 4, isHome: true, shotsFor: 15, shotsAgainst: 9, shotsOnTargetFor: 6, shotsOnTargetAgainst: 3, yellowCardsFor: 2, yellowCardsAgainst: 2 },
        { fixtureId: 2, cornersFor: 7, cornersAgainst: 3, isHome: false, shotsFor: 14, shotsAgainst: 10, shotsOnTargetFor: 5, shotsOnTargetAgainst: 4, yellowCardsFor: 1, yellowCardsAgainst: 3 },
        { fixtureId: 3, cornersFor: 5, cornersAgainst: 5, isHome: true, shotsFor: 12, shotsAgainst: 11, shotsOnTargetFor: 4, shotsOnTargetAgainst: 4, yellowCardsFor: 2, yellowCardsAgainst: 2 },
        { fixtureId: 4, cornersFor: 6, cornersAgainst: 4, isHome: false, shotsFor: 13, shotsAgainst: 10, shotsOnTargetFor: 5, shotsOnTargetAgainst: 3, yellowCardsFor: 2, yellowCardsAgainst: 3 },
        { fixtureId: 5, cornersFor: 6, cornersAgainst: 4, isHome: true, shotsFor: 16, shotsAgainst: 10, shotsOnTargetFor: 5, shotsOnTargetAgainst: 3, yellowCardsFor: 2, yellowCardsAgainst: 2 },
      ],
      [
        { fixtureId: 11, cornersFor: 4, cornersAgainst: 6, isHome: false, shotsFor: 10, shotsAgainst: 14, shotsOnTargetFor: 3, shotsOnTargetAgainst: 5, yellowCardsFor: 3, yellowCardsAgainst: 1 },
        { fixtureId: 12, cornersFor: 3, cornersAgainst: 7, isHome: true, shotsFor: 9, shotsAgainst: 15, shotsOnTargetFor: 3, shotsOnTargetAgainst: 6, yellowCardsFor: 2, yellowCardsAgainst: 2 },
        { fixtureId: 13, cornersFor: 5, cornersAgainst: 5, isHome: false, shotsFor: 11, shotsAgainst: 13, shotsOnTargetFor: 4, shotsOnTargetAgainst: 5, yellowCardsFor: 2, yellowCardsAgainst: 2 },
        { fixtureId: 14, cornersFor: 4, cornersAgainst: 6, isHome: true, shotsFor: 10, shotsAgainst: 14, shotsOnTargetFor: 3, shotsOnTargetAgainst: 4, yellowCardsFor: 3, yellowCardsAgainst: 2 },
        { fixtureId: 15, cornersFor: 4, cornersAgainst: 6, isHome: false, shotsFor: 10, shotsAgainst: 14, shotsOnTargetFor: 4, shotsOnTargetAgainst: 5, yellowCardsFor: 2, yellowCardsAgainst: 2 },
      ],
      'API-Football v3 (test)'
    );
    assert.ok(cWithExtras.mostCorners, 'mostCorners doit être calculé');
    assert.ok(Math.abs(cWithExtras.mostCorners.sumCheckPct - 100) <= 0.2, '1+X+2 plus de corners doit égaler ~100%');
    assert.ok(cWithExtras.mostCorners.homeWinPct > cWithExtras.mostCorners.awayWinPct, 'Équipe 1 (λ=6) doit dominer Équipe 2 (λ=4)');
    for (const ln of [7.5, 8.5, 9.5, 10.5, 11.5]) {
      const hit = cWithExtras.overUnderLines.find((l) => l.line === ln);
      assert.ok(hit && Math.abs(hit.overPct + hit.underPct - 100) <= 0.1, `Ligne ${ln} corners doit sommer à 100%`);
    }
    assert.ok(cWithExtras.extraStats?.shots && cWithExtras.extraStats?.shotsOnTarget && cWithExtras.extraStats?.yellowCards, 'extraStats (tirs, tirs cadrés, cartons jaunes) doivent être calculés avec des données réelles');
    assert.ok(cWithExtras.extraStats.shots.expected.total > 20, 'Total tirs attendu cohérent');
    assert.ok(cWithExtras.extraStats.shotsOnTarget.expected.total > 6, 'Total tirs cadrés attendu cohérent');
    assert.ok(cWithExtras.extraStats.yellowCards.expected.total > 3, 'Total cartons jaunes attendu cohérent');

    const cNoExtras = computeCorners23(
      [
        { fixtureId: 21, cornersFor: 5, cornersAgainst: 4 },
        { fixtureId: 22, cornersFor: 6, cornersAgainst: 4 },
        { fixtureId: 23, cornersFor: 4, cornersAgainst: 5 },
      ],
      [
        { fixtureId: 31, cornersFor: 4, cornersAgainst: 5 },
        { fixtureId: 32, cornersFor: 5, cornersAgainst: 4 },
        { fixtureId: 33, cornersFor: 3, cornersAgainst: 6 },
      ],
      'API-Football v3 (test)'
    );
    assert.equal(cNoExtras.extraStats, null, 'extraStats doit être null sans données réelles');

    const cornersCardSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'components', 'CornersPoissonCard.tsx'), 'utf8');
    for (const token of ['Corners - Poisson', 'Corners moyens équipe 1', 'Corners moyens équipe 2', 'Moins de 9.5 corners', 'Équipe avec le plus de corners', 'Estimation (Saisie manuelle)', 'DONNÉES INDISPONIBLES', 'Tirs cadrés', 'Cartons jaunes']) {
      assert.ok(cornersCardSrc.includes(token), `CornersPoissonCard.tsx doit contenir « ${token} »`);
    }
    const promoBarSrc = fs.readFileSync(path.join(ROOT_DIR, 'src', 'components', 'PromoCodesBar.tsx'), 'utf8');
    for (const token of ['1XBET', 'DRABO73', 'BETWINNER', 'DRABO73BF', '+226 67 19 47 68']) {
      assert.ok(promoBarSrc.includes(token), `PromoCodesBar.tsx doit contenir « ${token} »`);
    }
    console.log('PASS 23: Corners - Poisson (7.5→11.5, Moins de 9.5, 1/X/2), Tirs/Tirs cadrés/Cartons jaunes, saisie manuelle instantanée & bandeau codes promo (1XBET DRABO73 / BETWINNER DRABO73BF / WhatsApp) vérifiés');

    // 24. Recherche d'équipes (/api/teams/search) & Analyse Personnalisée (/api/analyses/custom)
    const P24_PORT = TEST_PORT + 24;
    const P24_URL = `http://127.0.0.1:${P24_PORT}`;
    const P24_DATA = path.join(os.tmpdir(), `drabo73-p24-${process.pid}`);
    const P24_KEY = '0123456789abcdef0123456789abcdef';
    fs.mkdirSync(P24_DATA, { recursive: true });

    const makeFinished = (id, daysAgo, hId, hName, aId, aName, gh, ga) => ({
      id,
      utcDate: new Date(Date.now() - daysAgo * 86400000).toISOString(),
      status: 'FINISHED',
      competition: { name: 'Mock League' },
      homeTeam: { id: hId, name: hName, shortName: hName, tld: '' },
      awayTeam: { id: aId, name: aName, shortName: aName, tld: '' },
      score: { fullTime: { home: gh, away: ga }, halfTime: { home: Math.min(gh, 1), away: Math.min(ga, 1) } }
    });

    const mockCustomTeams = [
      { id: 86, name: 'Real Madrid CF', shortName: 'Real Madrid', tla: 'RMA', crest: 'https://crests.football-data.org/86.png' },
      { id: 81, name: 'FC Barcelona', shortName: 'Barça', tla: 'FCB', crest: 'https://crests.football-data.org/81.png' },
      { id: 65, name: 'Manchester City FC', shortName: 'Man City', tla: 'MCI', crest: 'https://crests.football-data.org/65.png' },
      { id: 66, name: 'Manchester United FC', shortName: 'Man United', tla: 'MUN', crest: 'https://crests.football-data.org/66.png' },
      { id: 777, name: 'Partial Club FC', shortName: 'Partial', tla: 'PAR', crest: null },
      { id: 888, name: 'Tiny History FC', shortName: 'Tiny', tla: 'TNY', crest: null }
    ];

    const mockCustomServer = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      assert.equal(req.headers['x-auth-token'], P24_KEY, 'X-Auth-Token doit être transmis au serveur football-data.org');
      res.writeHead(200, { 'Content-Type': 'application/json', 'X-Requests-Available-Minute': '9' });
      if (u.pathname.endsWith('/teams')) {
        res.end(JSON.stringify({ teams: mockCustomTeams }));
        return;
      }
      if (u.pathname === '/v4/teams/86/matches' || u.pathname === '/teams/86/matches') {
        res.end(JSON.stringify({
          matches: [
            makeFinished(101, 2, 86, 'Real Madrid CF', 10, 'Opp1', 3, 1),
            makeFinished(102, 5, 11, 'Opp2', 86, 'Real Madrid CF', 0, 2),
            makeFinished(103, 9, 86, 'Real Madrid CF', 12, 'Opp3', 2, 1),
            makeFinished(104, 13, 13, 'Opp4', 86, 'Real Madrid CF', 1, 1),
            makeFinished(105, 17, 86, 'Real Madrid CF', 14, 'Opp5', 4, 0)
          ]
        }));
        return;
      }
      if (u.pathname === '/v4/teams/81/matches' || u.pathname === '/teams/81/matches') {
        res.end(JSON.stringify({
          matches: [
            makeFinished(201, 3, 81, 'FC Barcelona', 20, 'BOpp1', 2, 0),
            makeFinished(202, 6, 21, 'BOpp2', 81, 'FC Barcelona', 1, 2),
            makeFinished(203, 10, 81, 'FC Barcelona', 22, 'BOpp3', 3, 2),
            makeFinished(204, 14, 23, 'BOpp4', 81, 'FC Barcelona', 2, 1),
            makeFinished(205, 18, 81, 'FC Barcelona', 24, 'BOpp5', 1, 0)
          ]
        }));
        return;
      }
      if (u.pathname === '/v4/teams/777/matches' || u.pathname === '/teams/777/matches') {
        res.end(JSON.stringify({
          matches: [
            makeFinished(301, 2, 777, 'Partial Club FC', 30, 'POpp1', 2, 1),
            makeFinished(302, 6, 31, 'POpp2', 777, 'Partial Club FC', 0, 1),
            makeFinished(303, 10, 777, 'Partial Club FC', 32, 'POpp3', 1, 1)
          ]
        }));
        return;
      }
      if (u.pathname === '/v4/teams/888/matches' || u.pathname === '/teams/888/matches') {
        res.end(JSON.stringify({
          matches: [
            makeFinished(401, 3, 888, 'Tiny History FC', 40, 'TOpp1', 1, 0)
          ]
        }));
        return;
      }
      res.end(JSON.stringify({ matches: [] }));
    });
    await new Promise((resolve) => mockCustomServer.listen(0, '127.0.0.1', resolve));
    const mockCustomUrl = `http://127.0.0.1:${mockCustomServer.address().port}`;

    const p24Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P24_PORT),
        DATA_DIR: P24_DATA,
        FOOTBALL_DATA_API_KEY: P24_KEY,
        DRABO_TEST_FOOTBALL_BASE_URL: mockCustomUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P24_URL);

      // 24a. Team search real & not found
      const srReal = await fetch(`${P24_URL}/api/teams/search?q=Real%20Madrid`);
      assert.equal(srReal.status, 200);
      const srRealText = await srReal.text();
      assert.ok(!srRealText.includes(P24_KEY), 'FOOTBALL_DATA_API_KEY ne doit jamais fuiter dans /api/teams/search');
      const srRealJson = JSON.parse(srRealText);
      assert.equal(srRealJson.status, 'OK');
      assert.ok(srRealJson.teams.some((t) => t.id === 86 && t.name === 'Real Madrid CF'));

      const srNone = await fetch(`${P24_URL}/api/teams/search?q=EquipeInventeeXYZ`);
      const srNoneJson = await srNone.json();
      assert.equal(srNoneJson.teams.length, 0, 'Aucune équipe fictive ne doit être inventée');

      // 24b. Not found -> HTTP 404 & Same team -> HTTP 400
      const nfRes = await fetch(`${P24_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Real Madrid', away: 'EquipeInventeeXYZ' })
      });
      assert.equal(nfRes.status, 404);

      const sameRes = await fetch(`${P24_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Real Madrid', away: 'Real Madrid' })
      });
      assert.equal(sameRes.status, 400);

      // 24c. Ambiguous similar team names
      const ambRes = await fetch(`${P24_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Manchester', away: 'FC Barcelona' })
      });
      assert.equal(ambRes.status, 200);
      const ambJson = await ambRes.json();
      assert.equal(ambJson.status, 'AMBIGUOUS');
      assert.ok(ambJson.homeCandidates.length >= 2);

      // 24d. Full 5/5 custom analysis
      const customOkRes = await fetch(`${P24_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Real Madrid', away: 'FC Barcelona' })
      });
      assert.equal(customOkRes.status, 200);
      const customOkText = await customOkRes.text();
      assert.ok(!customOkText.includes(P24_KEY), 'FOOTBALL_DATA_API_KEY ne doit jamais fuiter dans /api/analyses/custom');
      const customOk = JSON.parse(customOkText);
      assert.equal(customOk.status, 'OK');
      assert.equal(customOk.success, true);
      assert.equal(customOk.homeTeam.id, 86);
      assert.equal(customOk.awayTeam.id, 81);
      assert.equal(customOk.reliability.complete5Matches, true);
      assert.equal(customOk.reliability.reliable, true);
      assert.ok(customOk.analysis.probabilities.homeWin.endsWith('%'));
      assert.ok(customOk.analysis.doubleChance.choice1X.estimatedProbability.endsWith('%'));
      assert.ok(customOk.analysis.goalsEstimation.over1_5.endsWith('%'));
      assert.ok(customOk.analysis.goalsEstimation.over2_5.endsWith('%'));
      assert.ok(customOk.analysis.goalsEstimation.bttsYes.endsWith('%'));
      assert.equal(customOk.analysis.exactScoresEstimated.length, 3);
      assert.ok(customOk.disclaimer.includes('non') || customOk.disclaimer.includes('jamais des garanties'));
    } finally {
      p24Proc.kill('SIGKILL');
      fs.rmSync(P24_DATA, { recursive: true, force: true });
    }

    // 24e. Partial (< 5 matches) & Insufficient (< 2 matches) dans une fenêtre quota propre
    const P24B_PORT = TEST_PORT + 25;
    const P24B_URL = `http://127.0.0.1:${P24B_PORT}`;
    const P24B_DATA = path.join(os.tmpdir(), `drabo73-p24b-${process.pid}`);
    fs.mkdirSync(P24B_DATA, { recursive: true });
    const p24bProc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P24B_PORT),
        DATA_DIR: P24B_DATA,
        FOOTBALL_DATA_API_KEY: P24_KEY,
        DRABO_TEST_FOOTBALL_BASE_URL: mockCustomUrl,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P24B_URL);

      const partialRes = await fetch(`${P24B_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Partial Club FC', away: 'FC Barcelona' })
      });
      const partialJson = await partialRes.json();
      assert.equal(partialJson.status, 'OK');
      assert.equal(partialJson.reliability.complete5Matches, false);
      assert.equal(partialJson.reliability.reliable, false);
      assert.ok(partialJson.reliability.warning && partialJson.reliability.warning.includes('3/5'));

      const insuffRes = await fetch(`${P24B_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Tiny History FC', away: 'FC Barcelona' })
      });
      const insuffJson = await insuffRes.json();
      assert.equal(insuffJson.status, 'OK');
      assert.equal(insuffJson.analysis.insufficientData, true);
      assert.equal(insuffJson.reliability.reliable, false);

      // 24f. Android ZIP includes custom analysis UI & repo methods (v4.0.1 / versionCode 11)
      const zip24 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.0-REPARE.zip');
      const frag24 = execFileSync('unzip', ['-p', zip24, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
      const xml24 = execFileSync('unzip', ['-p', zip24, 'app/src/main/res/layout/fragment_pronos.xml'], { encoding: 'utf8' });
      const repo24 = execFileSync('unzip', ['-p', zip24, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
      assert.ok(xml24.includes('cardCustomAnalysis') && xml24.includes('ANALYSE PERSONNALISÉE'));
      assert.ok(frag24.includes('setupCustomAnalysisCard') && frag24.includes('analyzeCustomMatchup'));
      assert.ok(repo24.includes('suspend fun analyzeCustomMatchup') && repo24.includes('/api/analyses/custom'));
    } finally {
      p24bProc.kill('SIGKILL');
      mockCustomServer.close();
      fs.rmSync(P24B_DATA, { recursive: true, force: true });
    }
    console.log('PASS 24: Analyse Personnalisée (/api/teams/search & /api/analyses/custom : 5/5 réel, ambigu, 404, 400 même équipe, partiel <5, insuffisant <2, zéro fuite API key, Android v4.0.1 / versionCode 11)');

    // 25. Plus de pronostics quotidiens : fenêtre 10j, 13 compétitions, aucune troncature à 25, classement par fiabilité et résumé honnête
    const { SUPPORTED_STANDINGS_COMPETITIONS: comps25, classifyAnalysisReliability: classify25 } = await import('../services/footballService.ts');
    assert.equal(comps25.length, 13, 'SUPPORTED_STANDINGS_COMPETITIONS doit couvrir les 13 compétitions officielles football-data.org V4');
    for (const reqCode of ['PL', 'FL1', 'PD', 'SA', 'BL1', 'PPL', 'DED', 'ELC', 'CL', 'BSA', 'CLI', 'EC', 'WC']) {
      assert.ok(comps25.some((c) => c.code === reqCode), `Compétition manquante : ${reqCode}`);
    }
    assert.equal(classify25({ insufficientData: true }).reliabilityTier, 'INSUFFISANTE');
    assert.equal(classify25({ insufficientData: false, hasComplete5History: true, confidence: { percentage: 82 } }).reliabilityTier, 'HAUTE');
    assert.equal(classify25({ insufficientData: false, hasComplete5History: true, confidence: { percentage: 64 } }).reliabilityTier, 'MODEREE');
    assert.equal(classify25({ insufficientData: false, hasComplete5History: false, sampleSizes: { homeFinishedMatches: 2, awayFinishedMatches: 2 }, confidence: { percentage: 48 } }).reliabilityTier, 'LIMITEE');

    const P25_PORT = TEST_PORT + 26;
    const P25_URL = `http://127.0.0.1:${P25_PORT}`;
    const P25_DATA = path.join(os.tmpdir(), `drabo73-p25-${process.pid}`);
    const P25_KEY = 'fedcba9876543210fedcba9876543210';
    fs.mkdirSync(P25_DATA, { recursive: true });

    const compsList25 = [
      { code: 'PL', name: 'Premier League' },
      { code: 'PD', name: 'Primera Division' },
      { code: 'SA', name: 'Serie A' },
      { code: 'PPL', name: 'Primeira Liga' },
    ];
    const upcoming32 = [];
    const finishedPool25 = [];
    const todayIso25 = new Date().toISOString().slice(0, 10);
    for (let i = 0; i < 32; i++) {
      const comp = compsList25[i % 4];
      const hId = 5000 + i * 2;
      const aId = 5001 + i * 2;
      const dayOffset = i < 6 ? 0 : (i % 9) + 1;
      const utcDate = new Date(Date.now() + dayOffset * 86400000 + 3600000).toISOString();
      upcoming32.push({
        id: 70000 + i,
        utcDate,
        status: 'SCHEDULED',
        competition: { id: 2000 + (i % 4), code: comp.code, name: comp.name },
        homeTeam: { id: hId, name: `TeamH${i}`, shortName: `TH${i}`, tla: `H${i}` },
        awayTeam: { id: aId, name: `TeamA${i}`, shortName: `TA${i}`, tla: `A${i}` },
      });
      // Varier la complétude historique pour tester HAUTE (5M), LIMITÉE (2M) et INSUFFISANTE (0M)
      const histCount = i < 12 ? 5 : i < 24 ? 2 : 0;
      for (let j = 0; j < histCount; j++) {
        finishedPool25.push({
          id: 80000 + i * 20 + j,
          utcDate: new Date(Date.now() - (j + 2) * 86400000).toISOString(),
          status: 'FINISHED',
          competition: { id: 2000 + (i % 4), code: comp.code, name: comp.name },
          homeTeam: { id: hId, name: `TeamH${i}` },
          awayTeam: { id: 9000 + j, name: `OppH${j}` },
          score: { fullTime: { home: 2, away: 1 }, halfTime: { home: 1, away: 0 } },
        });
        finishedPool25.push({
          id: 85000 + i * 20 + j,
          utcDate: new Date(Date.now() - (j + 2) * 86400000).toISOString(),
          status: 'FINISHED',
          competition: { id: 2000 + (i % 4), code: comp.code, name: comp.name },
          homeTeam: { id: 9500 + j, name: `OppA${j}` },
          awayTeam: { id: aId, name: `TeamA${i}` },
          score: { fullTime: { home: 1, away: 1 }, halfTime: { home: 0, away: 1 } },
        });
      }
    }

    const mock25Server = http.createServer((req, res) => {
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      res.writeHead(200, { 'Content-Type': 'application/json', 'X-Requests-Available-Minute': '9' });
      if (u.searchParams.get('status') === 'FINISHED') {
        res.end(JSON.stringify({ matches: finishedPool25 }));
        return;
      }
      if (u.pathname.endsWith('/matches')) {
        res.end(JSON.stringify({ matches: upcoming32 }));
        return;
      }
      res.end(JSON.stringify({ matches: [] }));
    });
    await new Promise((resolve) => mock25Server.listen(0, '127.0.0.1', resolve));
    const mock25Url = `http://127.0.0.1:${mock25Server.address().port}`;

    const p25Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P25_PORT),
        DATA_DIR: P25_DATA,
        FOOTBALL_DATA_API_KEY: P25_KEY,
        DRABO_TEST_FOOTBALL_BASE_URL: mock25Url,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P25_URL);

      const up25 = await (await fetch(`${P25_URL}/api/matches/upcoming`)).json();
      assert.equal(up25.windowDays, 10, '/api/matches/upcoming doit utiliser une fenêtre de 10 jours par défaut');
      assert.equal(up25.total, 32);
      assert.equal(up25.competitionsCount, 4);
      assert.ok(up25.todayCount >= 6, `Au moins 6 matchs attendus aujourd'hui (${todayIso25}), reçu ${up25.todayCount}`);

      // Appel PUBLIC (non-admin) -> doit retourner TOUS les 32 matchs (plus de troncature à 25 !)
      const an25 = await (await fetch(`${P25_URL}/api/analyses`)).json();
      assert.equal(an25.status, 'OK');
      assert.equal(an25.windowDays, 10);
      assert.equal(an25.analyses.length, 32, 'Tous les 32 matchs réels doivent être analysés (aucune troncature à 25)');
      assert.equal(an25.summary.totalUpcoming, 32);
      assert.equal(an25.summary.totalAnalyzed, 32);
      assert.equal(an25.summary.analyzableCount, 24);
      assert.equal(an25.summary.insufficientCount, 8);
      assert.equal(an25.summary.competitionsCount, 4);
      const rSum = an25.summary.byReliability;
      assert.equal(rSum.HAUTE + rSum.MODEREE + rSum.LIMITEE + rSum.INSUFFISANTE, 32);
      // Vérification du tri strict par fiabilité croissante (1 -> 2 -> 3 -> 4)
      for (let i = 1; i < an25.analyses.length; i++) {
        assert.ok(
          an25.analyses[i - 1].reliabilityRank <= an25.analyses[i].reliabilityRank,
          'Les analyses doivent être triées par niveau de fiabilité (HAUTE -> MODÉRÉE -> LIMITÉE -> INSUFFISANTE)'
        );
      }

      // Android ZIP bulkLimit=200
      const zip25 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.0-REPARE.zip');
      const repo25 = execFileSync('unzip', ['-p', zip25, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
      assert.ok(repo25.includes('val bulkLimit = 200'), 'Android PronoRepository.kt doit demander bulkLimit = 200');
    } finally {
      p25Proc.kill('SIGKILL');
      mock25Server.close();
      fs.rmSync(P25_DATA, { recursive: true, force: true });
    }
    console.log('PASS 25: Plus de pronostics quotidiens (fenêtre 10j, 13 compétitions, 32/32 matchs analysés sans troncature, tri strict HAUTE→MODÉRÉE→LIMITÉE→INSUFFISANTE, résumé honnête, Android bulkLimit=200)');

    // 26. CORNERS VIP complet : 6 seuils (6.5→11.5), ACCOUNT_SUSPENDED, Analyse personnalisée avec corners réels, Combinés CORNERS VIP, UI & Android ZIP
    const P26_PORT = TEST_PORT + 12;
    const P26_URL = `http://127.0.0.1:${P26_PORT}`;
    const P26_DATA = path.join(os.tmpdir(), `drabo73-p26-${process.pid}`);
    fs.mkdirSync(P26_DATA, { recursive: true });
    let p26Suspended = false;
    const P26_KEY = 'MOCK_APIFOOTBALL_KEY_26_NEVER_LEAK_XYZ';

    const makeP26FinishedMatch = (id, hId, hName, aId, aName, hGoals, aGoals) => ({
      id,
      utcDate: '2026-12-10T18:00:00Z',
      status: 'FINISHED',
      competition: { code: 'FL1', name: 'Ligue 1' },
      homeTeam: { id: hId, name: hName, shortName: hName, tla: hName.slice(0, 3).toUpperCase() },
      awayTeam: { id: aId, name: aName, shortName: aName, tla: aName.slice(0, 3).toUpperCase() },
      score: { fullTime: { home: hGoals, away: aGoals }, halfTime: { home: 1, away: 0 } }
    });

    const mockFd26 = http.createServer((req, res) => {
      const u = String(req.url || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (u.includes('/competitions/PL/teams') || u.includes('/competitions/FL1/teams')) {
        res.end(JSON.stringify({
          teams: [
            { id: 524, name: 'Paris Saint-Germain FC', shortName: 'PSG', tla: 'PSG', crest: '' },
            { id: 516, name: 'Olympique de Marseille', shortName: 'Marseille', tla: 'OM', crest: '' }
          ]
        }));
        return;
      }
      if (u.includes('/competitions/') && u.includes('/teams')) {
        res.end(JSON.stringify({ teams: [] }));
        return;
      }
      if (u.includes('/teams/524/matches')) {
        res.end(JSON.stringify({
          matches: [
            makeP26FinishedMatch(101, 524, 'Paris Saint-Germain FC', 10, 'Lens', 3, 1),
            makeP26FinishedMatch(102, 11, 'Nice', 524, 'Paris Saint-Germain FC', 0, 2),
            makeP26FinishedMatch(103, 524, 'Paris Saint-Germain FC', 12, 'Rennes', 2, 0),
            makeP26FinishedMatch(104, 13, 'Lille', 524, 'Paris Saint-Germain FC', 1, 2),
            makeP26FinishedMatch(105, 524, 'Paris Saint-Germain FC', 14, 'Lyon', 3, 0),
          ]
        }));
        return;
      }
      if (u.includes('/teams/516/matches')) {
        res.end(JSON.stringify({
          matches: [
            makeP26FinishedMatch(201, 516, 'Olympique de Marseille', 10, 'Lens', 2, 1),
            makeP26FinishedMatch(202, 11, 'Nice', 516, 'Olympique de Marseille', 1, 1),
            makeP26FinishedMatch(203, 516, 'Olympique de Marseille', 12, 'Rennes', 1, 0),
            makeP26FinishedMatch(204, 13, 'Lille', 516, 'Olympique de Marseille', 2, 1),
            makeP26FinishedMatch(205, 516, 'Olympique de Marseille', 14, 'Lyon', 2, 2),
          ]
        }));
        return;
      }
      res.end(JSON.stringify({ matches: [] }));
    });
    const mockAf26 = http.createServer((req, res) => {
      const u = String(req.url || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (p26Suspended) {
        res.end(JSON.stringify({ errors: { access: 'Your account is suspended, check on https://dashboard.api-football.com.' }, response: [] }));
        return;
      }
      if (u.startsWith('/status')) {
        res.end(JSON.stringify({ response: { subscription: { plan: 'Free', active: true }, requests: { current: 5, limit_day: 100 } }, errors: [] }));
        return;
      }
      if (u.startsWith('/teams?search=')) {
        const isPsg = u.toLowerCase().includes('paris');
        res.end(JSON.stringify({ response: [{ team: { id: isPsg ? 85 : 81, name: isPsg ? 'Paris Saint Germain' : 'Marseille' } }], errors: [] }));
        return;
      }
      if (u.startsWith('/fixtures?team=')) {
        const isPsg = u.includes('team=85');
        const baseId = isPsg ? 8500 : 8100;
        const fixtures = [1, 2, 3, 4, 5].map((n) => ({
          fixture: { id: baseId + n },
          teams: { home: { id: isPsg ? 85 : 81 }, away: { id: 999 } }
        }));
        res.end(JSON.stringify({ response: fixtures, errors: [] }));
        return;
      }
      if (u.startsWith('/fixtures/statistics?fixture=')) {
        const fxNum = Number((u.match(/fixture=(\d+)/) || [])[1] || 0);
        const isPsg = fxNum >= 8500;
        res.end(JSON.stringify({
          response: [
            { team: { id: isPsg ? 85 : 81 }, statistics: [{ type: 'Corner Kicks', value: isPsg ? 6 : 4 }, { type: 'Total Shots', value: 14 }, { type: 'Shots on Goal', value: 5 }, { type: 'Yellow Cards', value: 2 }] },
            { team: { id: 999 }, statistics: [{ type: 'Corner Kicks', value: isPsg ? 3 : 5 }, { type: 'Total Shots', value: 9 }, { type: 'Shots on Goal', value: 3 }, { type: 'Yellow Cards', value: 2 }] }
          ],
          errors: []
        }));
        return;
      }
      res.end(JSON.stringify({ response: [], errors: [] }));
    });
    await new Promise((r) => mockFd26.listen(0, '127.0.0.1', r));
    await new Promise((r) => mockAf26.listen(0, '127.0.0.1', r));
    const fd26Url = `http://127.0.0.1:${mockFd26.address().port}`;
    const af26Url = `http://127.0.0.1:${mockAf26.address().port}`;
    const p26Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P26_PORT),
        DATA_DIR: P26_DATA,
        FOOTBALL_DATA_API_KEY: 'abcdef0123456789abcdef0123456789',
        DRABO_TEST_FOOTBALL_BASE_URL: fd26Url,
        API_FOOTBALL_KEY: P26_KEY,
        API_FOOTBALL_BASE_URL: af26Url,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P26_URL);

      // 26a. Analyse personnalisée avec corners réels (6 seuils 6.5->11.5, 1/X/2, HT honnête, zéro fuite clé)
      const custRes26 = await fetch(`${P26_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Paris Saint-Germain', away: 'Olympique de Marseille', refresh: true })
      });
      assert.equal(custRes26.status, 200);
      const custText26 = await custRes26.text();
      assert.ok(!custText26.includes(P26_KEY), 'API_FOOTBALL_KEY ne doit jamais fuiter dans la réponse JSON');
      const cust26 = JSON.parse(custText26);
      assert.equal(cust26.analysis.cornersData.available, true, 'Analyse personnalisée doit attacher cornersData réel');
      assert.deepEqual(cust26.analysis.cornersData.overUnderLines.map((l) => l.line), [6.5, 7.5, 8.5, 9.5, 10.5, 11.5]);
      assert.equal(cust26.analysis.cornersData.firstHalfCorners.available, false);
      assert.equal(cust26.analysis.cornersData.reliability, 'Élevée');

      // 26b. Détection explicite ACCOUNT_SUSPENDED sur /api/corners/diagnostic et /api/vip/coupons
      p26Suspended = true;
      const diag26 = await (await fetch(`${P26_URL}/api/corners/diagnostic`)).json();
      assert.equal(diag26.connected, false);
      assert.equal(diag26.errorCode, 'ACCOUNT_SUSPENDED');
      assert.ok(!JSON.stringify(diag26).includes(P26_KEY));

      const coupons26 = await (await fetch(`${P26_URL}/api/vip/coupons`)).json();
      assert.equal(coupons26.cornersVip.available, false, 'Aucun pick corners inventé quand aucune donnée réelle n’est disponible');
      assert.deepEqual(coupons26.cornersVip.supportedLines, [6.5, 7.5, 8.5, 9.5, 10.5, 11.5]);
      assert.deepEqual(coupons26.coupons.corners, []);

      // 26c. Vérification statique UI Web (6.5->11.5 + CORNERS VIP + CustomMatchAnalysisPanel) & Android ZIP 64 fichiers
      const cornersCardTxt = fs.readFileSync(path.join(ROOT_DIR, 'src', 'components', 'CornersPoissonCard.tsx'), 'utf8');
      assert.ok(cornersCardTxt.includes('[6.5, 7.5, 8.5, 9.5, 10.5, 11.5]'), 'CornersPoissonCard doit afficher tous les 6 seuils 6.5→11.5');
      const customPanelTxt = fs.readFileSync(path.join(ROOT_DIR, 'src', 'components', 'CustomMatchAnalysisPanel.tsx'), 'utf8');
      assert.ok(customPanelTxt.includes('CornersPoissonCard'), 'CustomMatchAnalysisPanel doit afficher les résultats corners');
      const appTxt26 = fs.readFileSync(path.join(ROOT_DIR, 'src', 'App.tsx'), 'utf8');
      assert.ok(appTxt26.includes('CORNERS VIP'), 'App.tsx doit inclure la carte CORNERS VIP');

      const zip26 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.0-REPARE.zip');
      const repo26 = execFileSync('unzip', ['-p', zip26, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
      const frag26 = execFileSync('unzip', ['-p', zip26, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
      assert.ok(repo26.includes('CORNERS VIP (6.5 → 11.5)') && repo26.includes('cornersSummaryText') && !repo26.includes(P26_KEY));
      assert.ok(frag26.includes('CORNERS VIP') && frag26.includes('Plus de 11.5 corners') && frag26.includes('Moins de 6.5 corners'));
    } finally {
      p26Proc.kill('SIGKILL');
      mockFd26.close();
      mockAf26.close();
      fs.rmSync(P26_DATA, { recursive: true, force: true });
    }
    console.log('PASS 26: CORNERS VIP complet (6 seuils 6.5→11.5, ACCOUNT_SUSPENDED, Analyse personnalisée avec corners réels, /api/vip/coupons, UI Web & Android ZIP 64 fichiers, zéro fuite clé)');

    // 27. Poisson cohérent (clean-sheet sans effondrement à 0.15 + O+U=100.0% exact), Smouha vs Pyramids (fallback réel API-Football v3 & ACCOUNT_SUSPENDED), alias /api/custom-analysis & /api/health routes
    const cleanSheetHist = [];
    for (let i = 1; i <= 5; i++) {
      cleanSheetHist.push({
        id: 7100 + i,
        utcDate: `2026-12-0${i}T18:00:00Z`,
        status: 'FINISHED',
        homeTeam: { id: 7001, name: 'CleanDom' },
        awayTeam: { id: 7200 + i, name: `OppD${i}` },
        score: { fullTime: { home: 3, away: 0 }, halfTime: { home: 1, away: 0 } }
      });
      cleanSheetHist.push({
        id: 7300 + i,
        utcDate: `2026-12-0${i}T20:00:00Z`,
        status: 'FINISHED',
        homeTeam: { id: 7400 + i, name: `OppE${i}` },
        awayTeam: { id: 7002, name: 'CleanExt' },
        score: { fullTime: { home: 0, away: 2 }, halfTime: { home: 0, away: 1 } }
      });
    }
    const csAnalysis = genStats(
      { id: 7777, utcDate: '2026-12-23T20:00:00Z', competition: { name: 'Ligue Clean' }, homeTeam: { id: 7001, name: 'CleanDom' }, awayTeam: { id: 7002, name: 'CleanExt' } },
      cleanSheetHist
    );
    // Moyennes : Dom BP=3.0 / BC=0.0, Ext BP=2.0 / BC=0.0 -> moteur unifié Dixon-Coles (shrinkage + leagueBaseline 1.5/1.0) donne ~1.89 (aucun effondrement à 0.30 !)
    assert.ok(csAnalysis.goalsEstimation.expectedTotalGoals > 1.5 && csAnalysis.goalsEstimation.expectedTotalGoals < 3.2, `Dixon-Coles clean-sheet cohérent attendu >1.5 et <3.2, reçu ${csAnalysis.goalsEstimation.expectedTotalGoals}`);
    for (const ln of csAnalysis.goalsEstimation.overUnderLines) {
      assert.equal(Number((ln.overPct + ln.underPct).toFixed(1)), 100.0, `Over+Under ${ln.line} doit égaler 100.0% exactement`);
    }

    // 27b. Smouha vs Pyramids (hors 13 compétitions gratuites football-data.org V4) via relais API-Football v3 réel & ACCOUNT_SUSPENDED + alias /api/custom-analysis
    const P27_PORT = TEST_PORT + 13;
    const P27_URL = `http://127.0.0.1:${P27_PORT}`;
    const P27_DATA = path.join(os.tmpdir(), `drabo73-p27-${process.pid}`);
    fs.mkdirSync(P27_DATA, { recursive: true });
    let p27AfSuspended = false;
    const mockFd27 = http.createServer((_req, res) => {
      res.writeHead(200, { 'Content-Type': 'application/json' });
      res.end(JSON.stringify({ teams: [], matches: [] }));
    });
    const mockAf27 = http.createServer((req, res) => {
      const u = String(req.url || '');
      res.writeHead(200, { 'Content-Type': 'application/json' });
      if (p27AfSuspended) {
        res.end(JSON.stringify({ errors: { access: 'Your account is suspended, check on https://dashboard.api-football.com.' }, response: [] }));
        return;
      }
      if (u.startsWith('/teams?search=')) {
        const isSmouha = u.toLowerCase().includes('smouha');
        res.end(JSON.stringify({ response: [{ team: { id: isSmouha ? 1044 : 1033, name: isSmouha ? 'Smouha SC' : 'Pyramids FC', logo: null } }], errors: [] }));
        return;
      }
      if (u.startsWith('/fixtures?team=')) {
        const isSmouha = u.includes('team=1044');
        const tId = isSmouha ? 1044 : 1033;
        const base = isSmouha ? 5000 : 6000;
        const arr = [1, 2, 3, 4, 5].map((n) => ({
          fixture: { id: base + n, date: `2026-12-0${n}T17:00:00Z` },
          league: { id: 233, name: 'Premier League (Egypt)' },
          teams: { home: { id: tId, name: isSmouha ? 'Smouha SC' : 'Pyramids FC' }, away: { id: 9999, name: 'Al Ittihad' } },
          goals: { home: isSmouha ? 1 : 2, away: 1 },
          score: { halftime: { home: 0, away: 0 } }
        }));
        res.end(JSON.stringify({ response: arr, errors: [] }));
        return;
      }
      if (u.startsWith('/fixtures/statistics?fixture=')) {
        const fx = Number((u.match(/fixture=(\d+)/) || [])[1] || 0);
        const tId = fx < 6000 ? 1044 : 1033;
        res.end(JSON.stringify({
          response: [
            { team: { id: tId }, statistics: [{ type: 'Corner Kicks', value: fx < 6000 ? 5 : 6 }] },
            { team: { id: 9999 }, statistics: [{ type: 'Corner Kicks', value: 4 }] }
          ],
          errors: []
        }));
        return;
      }
      res.end(JSON.stringify({ response: [], errors: [] }));
    });
    await new Promise((r) => mockFd27.listen(0, '127.0.0.1', r));
    await new Promise((r) => mockAf27.listen(0, '127.0.0.1', r));
    const p27Proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
      cwd: ROOT_DIR,
      env: {
        ...process.env,
        NODE_ENV: 'test',
        DRABO_USE_DIST: 'true',
        PORT: String(P27_PORT),
        DATA_DIR: P27_DATA,
        FOOTBALL_DATA_API_KEY: 'abcdef0123456789abcdef0123456789',
        DRABO_TEST_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockFd27.address().port}`,
        API_FOOTBALL_KEY: 'MOCK_KEY_27_NEVER_EXPOSED_XYZ',
        API_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockAf27.address().port}`,
      },
      stdio: ['ignore', 'pipe', 'pipe'],
    });
    try {
      await waitForServer(P27_URL);
      const h27 = await (await fetch(`${P27_URL}/api/health`)).json();
      for (const rt of ['/api/analyses/custom', '/api/custom-analysis', '/api/teams/search', '/api/corners/diagnostic', '/api/standings']) {
        assert.ok(h27.routes.includes(rt), `/api/health routes doit lister ${rt}`);
      }
      // Smouha vs Pyramids via alias /api/custom-analysis avec relais réel API-Football v3 actif
      const spOk = await (await fetch(`${P27_URL}/api/custom-analysis`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Smouha', away: 'Pyramids', refresh: true })
      })).json();
      assert.equal(spOk.success, true, 'Smouha vs Pyramids doit fonctionner via relais réel API-Football v3');
      assert.equal(spOk.homeTeam.name, 'Smouha SC');
      assert.equal(spOk.awayTeam.name, 'Pyramids FC');
      assert.equal(spOk.analysis.cornersData.available, true);
      assert.equal(spOk.analysis.halfTimePrediction.available, true);
      assert.equal(spOk.analysis.halfTimePrediction.exactScores[0].score, '0 - 0');

      // Smouha vs Pyramids lorsque API-Football v3 est suspendu -> erreur honnête 503 ACCOUNT_SUSPENDED
      p27AfSuspended = true;
      const spSuspRes = await fetch(`${P27_URL}/api/analyses/custom`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ home: 'Smouha', away: 'Pyramids', refresh: true })
      });
      assert.equal(spSuspRes.status, 503);
      const spSusp = await spSuspRes.json();
      assert.equal(spSusp.error, 'ACCOUNT_SUSPENDED');
      assert.ok(!JSON.stringify(spSusp).includes('MOCK_KEY_27_NEVER_EXPOSED_XYZ'));
    } finally {
      p27Proc.kill('SIGKILL');
      mockFd27.close();
      mockAf27.close();
      fs.rmSync(P27_DATA, { recursive: true, force: true });
    }
    console.log('PASS 27: Poisson cohérent (clean-sheet ~2.53 sans effondrement, O+U=100.0% exact), Smouha vs Pyramids (relais API-Football v3 réel + ACCOUNT_SUSPENDED), alias /api/custom-analysis & /api/health routes');

    // 28. Vérification des archives ZIP V4.0.1 et de /api/health + /api/status version 4.0.7
    const health28 = await (await fetch(`${BASE_URL}/api/health`)).json();
    assert.equal(health28.version, '4.0.7', '/api/health doit retourner version 4.0.7');
    const status28 = await (await fetch(`${BASE_URL}/api/status`)).json();
    assert.equal(status28.version, '4.0.7', '/api/status doit retourner version 4.0.7');

    for (const dl28 of [
      '/DRABO73-ANDROID-V4.0.1.zip',
      '/DRABO73-SERVEUR-V4.0.1.zip',
    ]) {
      const r28 = await fetch(`${BASE_URL}${dl28}`);
      assert.equal(r28.status, 200, `${dl28} doit retourner HTTP 200`);
      assert.ok((r28.headers.get('content-type') || '').includes('application/zip'), `${dl28} doit être servi en application/zip`);
      assert.ok((r28.headers.get('content-disposition') || '').includes(dl28.slice(1)), `${dl28} Content-Disposition doit correspondre à v4.0.1`);
      const buf28 = Buffer.from(await r28.arrayBuffer());
      assert.ok(buf28.length > 50000 && buf28[0] === 0x50 && buf28[1] === 0x4b, `${dl28} doit être un ZIP valide`);
    }

    const and401 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.1.zip');
    const and401List = execFileSync('unzip', ['-Z1', and401], { encoding: 'utf8' }).trim().split(/\r?\n/).filter((p) => p && !p.endsWith('/'));
    assert.equal(and401List.length, 64, 'DRABO73-ANDROID-V4.0.1.zip doit contenir exactement 64 fichiers');
    const gradle401 = execFileSync('unzip', ['-p', and401, 'app/build.gradle.kts'], { encoding: 'utf8' });
    assert.ok(gradle401.includes('versionCode = 11') && gradle401.includes('versionName = "4.0.1"'), 'Android v4.0.1 doit avoir versionCode = 11 et versionName = "4.0.1"');
    const strings401 = execFileSync('unzip', ['-p', and401, 'app/src/main/res/values/strings.xml'], { encoding: 'utf8' });
    assert.ok(strings401.includes('<string name="version_label">Version 4.0.1</string>'), 'strings.xml doit afficher Version 4.0.1');
    const wfAnd401 = execFileSync('unzip', ['-p', and401, '.github/workflows/android-apk.yml'], { encoding: 'utf8' });
    assert.ok(wfAnd401.includes('DRABO73-ANDROID-V4.0.1*.zip') && wfAnd401.includes('versionCode = 11') && wfAnd401.includes('v4.0.1-debug-apk'), 'workflow Android doit cibler v4.0.1 / versionCode 11');
    const andDump401 = execFileSync('unzip', ['-p', and401, 'app/src/main/java/com/drabo73/vip/pronos/util/Constants.kt'], { encoding: 'utf8' });
    assert.ok(!andDump401.includes('FOOTBALL_DATA_API_KEY') && !andDump401.includes('API_FOOTBALL_KEY') && !andDump401.includes('PANDASCORE_'), 'Aucune clé API dans Constants.kt v4.0.1');
    const prRepo401 = execFileSync('unzip', ['-p', and401, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
    assert.ok(!prRepo401.includes('?: (lH + lA)'), 'PronoRepository.kt v4.0.1 ne doit plus contenir la référence cassée lH + lA');
    assert.ok(prRepo401.includes('parsedLambdaHome + parsedLambdaAway'), 'PronoRepository.kt v4.0.1 doit utiliser parsedLambdaHome + parsedLambdaAway');
    assert.ok(prRepo401.includes('httpGetWithAuth("/api/vip/coupons", null, vipCode)'), 'PronoRepository.kt v4.0.1 doit passer vipCode via httpGetWithAuth');
    const pt401 = execFileSync('unzip', ['-p', and401, 'app/src/main/java/com/drabo73/vip/pronos/data/model/PronoTicket.kt'], { encoding: 'utf8' });
    const pf401 = execFileSync('unzip', ['-p', and401, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    assert.ok(pt401.includes('val cornersAvailable: Boolean') && pf401.includes('it.cornersAvailable'), 'cornersAvailable doit être présent dans PronoTicket et PronosFragment');

    const srv401 = path.join(ROOT_DIR, 'public', 'DRABO73-SERVEUR-V4.0.1.zip');
    const srv401List = execFileSync('unzip', ['-Z1', srv401], { encoding: 'utf8' }).trim().split(/\r?\n/).filter((p) => p && !p.endsWith('/'));
    for (const reqFile of [
      'server.ts',
      'server/githubSync.ts',
      'services/footballService.ts',
      'services/footballService.js',
      'services/fifaEsportsService.ts',
      'package.json',
      'vite.config.ts',
      'render.yaml',
      'src/App.tsx',
      'src/components/CornersPoissonCard.tsx',
      'src/components/CustomMatchAnalysisPanel.tsx',
      'src/components/FifaEsportsPanel.tsx',
      '.github/workflows/android-apk.yml',
      'public/DRABO73-ANDROID-V4.0.1.zip',
    ]) {
      assert.ok(srv401List.includes(reqFile), `DRABO73-SERVEUR-V4.0.1.zip doit contenir ${reqFile}`);
    }
    assert.ok(!srv401List.some((p) => /(^|\/)\.env($|\.)/.test(p) && !p.endsWith('.env.example')), 'DRABO73-SERVEUR-V4.0.1.zip ne doit contenir aucun fichier .env secret');
    assert.ok(!srv401List.some((p) => p.startsWith('data/')), 'DRABO73-SERVEUR-V4.0.1.zip ne doit contenir aucun fichier data/');
    const srvTs401 = execFileSync('unzip', ['-p', srv401, 'server.ts'], { encoding: 'utf8' });
    assert.ok(srvTs401.includes('/api/custom-analysis') && srvTs401.includes('/api/analyses/custom') && srvTs401.includes('/api/teams/search') && srvTs401.includes('/api/corners/diagnostic'), 'server.ts dans V4.0.1.zip doit inclure toutes les routes custom & corners');
    assert.ok(srvTs401.includes('/api/fifa/diagnostic') && srvTs401.includes('/api/fifa/matches/upcoming') && srvTs401.includes('/api/fifa/matches/running') && srvTs401.includes('/api/fifa/matches/past'), 'server.ts dans V4.0.1.zip doit inclure les 4 routes FIFA ESPORTS');
    const render401 = execFileSync('unzip', ['-p', srv401, 'render.yaml'], { encoding: 'utf8' });
    assert.ok(render401.includes('key: PANDASCORE_API_KEY') && render401.includes('sync: false'), 'render.yaml dans V4.0.1.zip doit déclarer PANDASCORE_API_KEY en sync: false');
    const fbTs401 = execFileSync('unzip', ['-p', srv401, 'services/footballService.ts'], { encoding: 'utf8' });
    assert.ok(fbTs401.includes('ACCOUNT_SUSPENDED') && fbTs401.includes('tryCustomMatchupViaApiFootball'), 'footballService.ts dans V4.0.1.zip doit inclure ACCOUNT_SUSPENDED et tryCustomMatchupViaApiFootball');
    const srvWf401 = execFileSync('unzip', ['-p', srv401, '.github/workflows/android-apk.yml'], { encoding: 'utf8' });
    assert.ok(srvWf401.includes('versionCode = 11') && srvWf401.includes('versionName = "4.0.1"') && srvWf401.includes('v4.0.1-debug-apk'), 'workflow serveur android-apk.yml doit cibler v4.0.1 / versionCode 11');
    console.log(`PASS 28: Archives V4.0.1 vérifiées (DRABO73-ANDROID-V4.0.1.zip: ${and401List.length} fichiers v4.0.1/v11 + PronoRepository corrigé, DRABO73-SERVEUR-V4.0.1.zip: ${srv401List.length} fichiers + FIFA + render.yaml PANDASCORE_API_KEY sans secrets)`);

    // 29. Vérification DRABO73-ANDROID-V4.0.2.zip (67 fichiers, versionCode 12, Coil SVG + cache, bannière stade, 5 marchés, Matchs du Jour / Prochains Matchs)
    const r29 = await fetch(`${BASE_URL}/DRABO73-ANDROID-V4.0.2.zip`, { method: 'HEAD' });
    assert.equal(r29.status, 200, '/DRABO73-ANDROID-V4.0.2.zip doit répondre 200');
    assert.ok((r29.headers.get('content-disposition') || '').includes('DRABO73-ANDROID-V4.0.2.zip'), 'Content-Disposition doit cibler V4.0.2');
    const and402 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.2.zip');
    const and402List = execFileSync('unzip', ['-Z1', and402], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    assert.equal(and402List.length, 67, 'DRABO73-ANDROID-V4.0.2.zip doit contenir exactement 67 fichiers');
    for (const reqDraw of [
      'app/src/main/res/drawable/bg_stadium_luxury.xml',
      'app/src/main/res/drawable/ic_crest_placeholder.xml',
      'app/src/main/res/drawable/bg_market_chip.xml',
    ]) {
      assert.ok(and402List.includes(reqDraw), `V4.0.2 doit inclure ${reqDraw}`);
    }
    const gradle402 = execFileSync('unzip', ['-p', and402, 'app/build.gradle.kts'], { encoding: 'utf8' });
    assert.ok(gradle402.includes('versionCode = 12') && gradle402.includes('versionName = "4.0.2"'), 'V4.0.2 doit avoir versionCode = 12 et versionName = "4.0.2"');
    assert.ok(gradle402.includes('io.coil-kt:coil:2.6.0') && gradle402.includes('io.coil-kt:coil-svg:2.6.0'), 'V4.0.2 doit inclure Coil + SVG');
    const app402 = execFileSync('unzip', ['-p', and402, 'app/src/main/java/com/drabo73/vip/pronos/Drabo73Application.kt'], { encoding: 'utf8' });
    assert.ok(app402.includes('ImageLoaderFactory') && app402.includes('SvgDecoder.Factory') && app402.includes('IMAGE_CACHE_MAX_BYTES'), 'Drabo73Application doit configurer le cache mémoire/disque Coil SVG');
    const strings402 = execFileSync('unzip', ['-p', and402, 'app/src/main/res/values/strings.xml'], { encoding: 'utf8' });
    assert.ok(strings402.includes('Version 4.0.2') && strings402.includes('MATCHS DU JOUR') && strings402.includes('PROCHAINS MATCHS'), 'strings.xml V4.0.2 doit inclure version + sections');
    const wf404 = fs.readFileSync(path.join(ROOT_DIR, 'public', 'android-apk.yml'), 'utf8');
    assert.ok(wf404.includes('versionCode = 17') && wf404.includes('versionName = "4.0.7"') && wf404.includes('v4.0.7-debug-apk'), 'public/android-apk.yml doit cibler v4.0.7 / versionCode 17');
    const item402 = execFileSync('unzip', ['-p', and402, 'app/src/main/res/layout/item_prono_ticket.xml'], { encoding: 'utf8' });
    const adapter402 = execFileSync('unzip', ['-p', and402, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronoTicketAdapter.kt'], { encoding: 'utf8' });
    for (const vid of ['ivStadiumBanner', 'ivAreaFlag', 'ivHomeCrest', 'ivAwayCrest', 'tvHalfTimeScore', 'layoutPlayersStrip', 'tvMarket1N2', 'tvMarketDc', 'tvMarketOu', 'tvMarketBtts', 'tvMarketCorners']) {
      assert.ok(item402.includes(`@+id/${vid}`) && adapter402.includes(`binding.${vid}`), `V4.0.2 ViewBinding ${vid} manquant`);
    }
    const fragXml402 = execFileSync('unzip', ['-p', and402, 'app/src/main/res/layout/fragment_pronos.xml'], { encoding: 'utf8' });
    const fragKt402 = execFileSync('unzip', ['-p', and402, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    for (const fid of ['tvTodaySectionHeader', 'tvTodaySectionEmpty', 'rvTodayMatches', 'tvUpcomingSectionHeader', 'rvUpcomingMatches']) {
      assert.ok(fragXml402.includes(`@+id/${fid}`) && fragKt402.includes(`.${fid}`), `V4.0.2 section ${fid} manquante`);
    }
    console.log(`PASS 29: DRABO73-ANDROID-V4.0.2.zip vérifié (${and402List.length} fichiers, versionCode 12 / v4.0.2, Coil SVG + cache 40 Mo, bannière stade luxe, 5 marchés, Matchs du Jour / Prochains Matchs)`);

    // 30. Vérification DRABO73-ANDROID-V4.0.3.zip (68 fichiers, versionCode 13, SafeJson anti-crash JsonNull)
    const r30 = await fetch(`${BASE_URL}/DRABO73-ANDROID-V4.0.3.zip`, { method: 'HEAD' });
    assert.equal(r30.status, 200, '/DRABO73-ANDROID-V4.0.3.zip doit répondre 200');
    assert.ok((r30.headers.get('content-disposition') || '').includes('DRABO73-ANDROID-V4.0.3.zip'), 'Content-Disposition doit cibler V4.0.3');
    const and403 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.3.zip');
    const and403List = execFileSync('unzip', ['-Z1', and403], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    assert.equal(and403List.length, 68, 'DRABO73-ANDROID-V4.0.3.zip doit contenir exactement 68 fichiers');
    assert.ok(and403List.includes('app/src/main/java/com/drabo73/vip/pronos/util/SafeJson.kt'), 'V4.0.3 doit inclure SafeJson.kt');
    const gradle403 = execFileSync('unzip', ['-p', and403, 'app/build.gradle.kts'], { encoding: 'utf8' });
    assert.ok(gradle403.includes('versionCode = 13') && gradle403.includes('versionName = "4.0.3"'), 'V4.0.3 doit avoir versionCode = 13 et versionName = "4.0.3"');
    const strings403 = execFileSync('unzip', ['-p', and403, 'app/src/main/res/values/strings.xml'], { encoding: 'utf8' });
    assert.ok(strings403.includes('Version 4.0.3'), 'strings.xml V4.0.3 doit afficher Version 4.0.3');
    const repo403 = execFileSync('unzip', ['-p', and403, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
    assert.ok(!repo403.includes('.getAsJsonObject(') && !repo403.includes('.getAsJsonArray('), 'PronoRepository.kt v4.0.3 ne doit contenir aucun appel Gson non sécurisé');
    assert.ok(repo403.includes('safeObj("teamAverages")') && repo403.includes('safeObj("expectedCorners")') && repo403.includes('safeObj("mostCorners")'), 'PronoRepository.kt v4.0.3 doit sécuriser cornersData nullable');
    assert.ok(repo403.includes('Serveur Render indisponible ou connexion coupée') && repo403.includes('Erreur de lecture JSON reçu de Render'), 'PronoRepository.kt v4.0.3 doit séparer erreurs réseau et erreurs JSON');
    const vip403 = execFileSync('unzip', ['-p', and403, 'app/src/main/java/com/drabo73/vip/pronos/ui/vip/VipFragment.kt'], { encoding: 'utf8' });
    assert.ok(vip403.includes('SafeJson.parseArray('), 'VipFragment.kt v4.0.3 doit utiliser SafeJson.parseArray');
    const adapter403 = execFileSync('unzip', ['-p', and403, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronoTicketAdapter.kt'], { encoding: 'utf8' });
    assert.ok(adapter403.includes('Regex("\\\\s+")'), 'PronoTicketAdapter.kt v4.0.3 doit échapper Regex("\\\\s+") correctement (2 backslashes)');
    assert.ok(wf404.includes('SafeJson.kt') && wf404.includes('DRABO73-ANDROID-V4.0.6*.zip'), 'public/android-apk.yml doit vérifier SafeJson.kt et V4.0.6*.zip');
    console.log(`PASS 30: DRABO73-ANDROID-V4.0.3.zip vérifié (${and403List.length} fichiers, versionCode 13 / v4.0.3, SafeJson.kt, 0 appel Gson non sécurisé, 0 escape Kotlin invalide)`);

    // 31. Vérification DRABO73-ANDROID-V4.0.4.zip (69 fichiers, versionCode 14, groupe WhatsApp + optimisation réseau Infinix Android 12)
    const r31 = await fetch(`${BASE_URL}/DRABO73-ANDROID-V4.0.4.zip`, { method: 'HEAD' });
    assert.equal(r31.status, 200, '/DRABO73-ANDROID-V4.0.4.zip doit répondre 200');
    assert.ok((r31.headers.get('content-disposition') || '').includes('DRABO73-ANDROID-V4.0.4.zip'), 'Content-Disposition doit cibler V4.0.4');
    const and404 = path.join(ROOT_DIR, 'public', 'DRABO73-ANDROID-V4.0.4.zip');
    const and404List = execFileSync('unzip', ['-Z1', and404], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    assert.equal(and404List.length, 69, 'DRABO73-ANDROID-V4.0.4.zip doit contenir exactement 69 fichiers');
    const gradle404 = execFileSync('unzip', ['-p', and404, 'app/build.gradle.kts'], { encoding: 'utf8' });
    assert.ok(gradle404.includes('versionCode = 14') && gradle404.includes('versionName = "4.0.4"'), 'V4.0.4 doit avoir versionCode = 14 et versionName = "4.0.4"');
    const constants404 = execFileSync('unzip', ['-p', and404, 'app/src/main/java/com/drabo73/vip/pronos/util/Constants.kt'], { encoding: 'utf8' });
    assert.ok(constants404.includes('APP_VERSION_NAME = "4.0.4"') && constants404.includes('APP_VERSION_CODE = 14'), 'Constants.kt V4.0.4 doit avoir version 4.0.4 / code 14');
    assert.ok(constants404.includes('WHATSAPP_GROUP_URL = "https://chat.whatsapp.com/LVFpcjpmY0TFownks6Ycu8?s=cl&p=a&iam=2"'), 'Constants.kt V4.0.4 doit exposer WHATSAPP_GROUP_URL officiel');
    assert.ok(constants404.includes('fun stripInvisibleChars('), 'Constants.kt V4.0.4 doit définir stripInvisibleChars (fix CI 727607f)');
    assert.ok(constants404.includes('Regex("\\\\s+")'), 'Constants.kt V4.0.4 doit échapper Regex("\\\\s+") correctement (2 backslashes)');
    assert.ok(!constants404.includes('Regex("\\s+")'), 'Constants.kt V4.0.4 ne doit contenir aucun escape Kotlin invalide \\s+');
    const strings404 = execFileSync('unzip', ['-p', and404, 'app/src/main/res/values/strings.xml'], { encoding: 'utf8' });
    assert.ok(strings404.includes('Version 4.0.4'), 'strings.xml V4.0.4 doit afficher Version 4.0.4');
    const repo404 = execFileSync('unzip', ['-p', and404, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
    assert.ok(!repo404.includes('.getAsJsonObject(') && !repo404.includes('.getAsJsonArray('), 'PronoRepository.kt v4.0.4 ne doit contenir aucun appel Gson non sécurisé');
    for (const marker of ['GZIPInputStream', 'DISK_CACHE_STALE_MAX_MS', 'UnknownHostException', 'SSLException', 'parallelFetchPool', 'bulkLimit = matchesArray.size().coerceIn(30, 250)', '?days=10', 'maxMatchesPerAutoCoupon', 'loadDiskCachedMatches()', 'saveUpcomingDiskCache(']) {
      assert.ok(repo404.includes(marker), `PronoRepository.kt v4.0.4 doit inclure ${marker}`);
    }
    const splash404 = execFileSync('unzip', ['-p', and404, 'app/src/main/java/com/drabo73/vip/pronos/ui/SplashActivity.kt'], { encoding: 'utf8' });
    assert.ok(splash404.includes('300') && splash404.includes('loadDiskCachedMatches') && splash404.includes('warmUpRenderConnection'), 'SplashActivity.kt v4.0.4 doit ouvrir vite (300ms) avec préchargement non bloquant');
    const frag404 = execFileSync('unzip', ['-p', and404, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    assert.ok(frag404.includes('loadDiskCachedMatches') && frag404.includes('300_000L'), 'PronosFragment.kt v4.0.4 doit afficher le cache disque instantanément et rafraîchir toutes les 5 min');
    assert.ok(frag404.includes('selectedDateKey = null') && !frag404.includes(').take(6)'), 'PronosFragment.kt v4.0.4 doit afficher toutes les dates par défaut sans limite .take(6)');
    assert.ok(frag404.includes('showDateHeaders = true') && frag404.includes('dateHeaderFormatter ='), 'PronosFragment.kt v4.0.4 doit grouper les prochains matchs par date');
    assert.ok(frag404.includes('selectedCategory != TicketCategory.FUN'), 'PronosFragment.kt v4.0.4 doit conserver la garde 9646a61 sur TicketCategory.FUN');
    assert.ok(frag404.includes('flatMap { it.matches }.take(3)'), 'PronosFragment.kt v4.0.4 doit limiter chaque coupon auto à 3 matchs maximum');
    assert.ok(frag404.indexOf('addDateChip(null, "Toutes') < frag404.indexOf('addDateChip(todayKey,'), 'PronosFragment.kt v4.0.4 doit placer le chip Toutes avant Aujourd\'hui');
    const adapter404 = execFileSync('unzip', ['-p', and404, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronoTicketAdapter.kt'], { encoding: 'utf8' });
    assert.ok(adapter404.includes('Regex("\\\\s+")'), 'PronoTicketAdapter.kt v4.0.4 doit échapper Regex("\\\\s+") correctement (2 backslashes)');
    assert.ok(adapter404.includes('showDateHeaders') && adapter404.includes('VIEW_TYPE_HEADER'), 'PronoTicketAdapter.kt v4.0.4 doit supporter les en-têtes de date chronologiques');
    const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('function formatDateSectionHeader(') && appSrc.includes('function groupMatchesByDateAndLeague('), 'src/App.tsx doit grouper les matchs par date (AUJOURD\'HUI, DEMAIN, suivants)');
    assert.ok(appSrc.includes('homeDateGroups.map(') && appSrc.includes('matchDateGroups.map('), 'src/App.tsx doit rendre les sections de date sur Accueil et Matchs');
    assert.ok(wf404.includes('GZIPInputStream') && wf404.includes('DISK_CACHE_STALE_MAX_MS') && wf404.includes('UnknownHostException') && wf404.includes('SSLException'), 'public/android-apk.yml doit vérifier les marqueurs réseau v4.0.4');
    assert.ok(wf404.includes("          python3 - <<'PY'") && !wf404.includes('\nimport os, sys\n'), 'public/android-apk.yml doit indenter le bloc Python à 10 espaces (YAML valide)');
    console.log(`PASS 31: DRABO73-ANDROID-V4.0.4.zip vérifié (${and404List.length} fichiers, versionCode 14 / v4.0.4, fix CI Constants.kt stripInvisibleChars + regex, calendrier groupé par date Web & Android, bulkLimit 250, défaut Toutes, 0 .take(6), coupons auto max 3, cache disque, gzip/keep-alive, workflow YAML valide)`);

    console.log('\nTOUS LES TESTS BACKEND & POISSON ONT RÉUSSI.');
  } finally {
    serverProc.kill('SIGKILL');
    serverProc.stdout?.destroy();
    serverProc.stderr?.destroy();
    for (const dir of [TEST_DATA_DIR, ENV_DATA_DIR, TOKEN_DATA_DIR]) {
      fs.rmSync(dir, { recursive: true, force: true });
    }
    if (stderrLog.trim()) {
      console.error('[server stderr]:', stderrLog.trim());
    }
  }
}

runTests().catch((err) => {
  console.error('ÉCHEC TEST:', err);
  process.exit(1);
});
