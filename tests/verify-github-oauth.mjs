import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import net from 'node:net';
import { spawn } from 'node:child_process';

let passed = 0;
function ok(label) {
  passed += 1;
  console.log(`PASS [${passed}] ${label}`);
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 20000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error('Server did not become healthy in time');
}

let serverProc = null;

try {
  // ---------------- 1. UNIT TESTS ----------------
  const prevAppUrl = process.env.APP_URL;
  const prevRenderUrl = process.env.RENDER_EXTERNAL_URL;
  const prevSecret = process.env.SESSION_SECRET;
  process.env.SESSION_SECRET = crypto.randomBytes(24).toString('hex');

  const oauth = await import('../server/oauthHelpers.ts');

  // URL resolution priority
  process.env.APP_URL = 'https://ais-dev-example.run.app/';
  process.env.RENDER_EXTERNAL_URL = 'https://drabo73-we6c.onrender.com';
  assert.deepEqual(oauth.getAppUrlMeta(), { url: 'https://ais-dev-example.run.app', source: 'APP_URL' });
  assert.equal(oauth.getRedirectUri('/auth/callback'), 'https://ais-dev-example.run.app/auth/callback');
  assert.deepEqual(oauth.getOAuthCookieOptions(), {
    httpOnly: true,
    secure: true,
    sameSite: 'none',
    path: '/',
  });

  delete process.env.APP_URL;
  assert.deepEqual(oauth.getAppUrlMeta(), {
    url: 'https://drabo73-we6c.onrender.com',
    source: 'RENDER_EXTERNAL_URL',
  });
  delete process.env.RENDER_EXTERNAL_URL;
  assert.deepEqual(oauth.getAppUrlMeta(), {
    url: 'http://localhost:3000',
    source: 'LOCAL_FALLBACK',
  });
  assert.deepEqual(oauth.getOAuthCookieOptions(), {
    httpOnly: true,
    secure: false,
    sameSite: 'lax',
    path: '/',
  });
  process.env.APP_URL = 'https://ais-dev-example.run.app';
  ok('APP_URL / RENDER_EXTERNAL_URL priority and HTTPS vs HTTP cookie options verified');

  // Multi-nonce cookie ring (double-tap / 2 tabs)
  const flow1 = oauth.createOAuthState();
  const flow2 = oauth.createOAuthState();
  let jar = oauth.appendNonceToCookie(undefined, flow1.nonce);
  jar = oauth.appendNonceToCookie(jar, flow2.nonce);
  assert.equal(oauth.parseNoncesFromCookie(jar).length, 2);

  // Missing cookie does NOT delete valid pending state (anti-DoS)
  const missingCheck = oauth.consumeOAuthState(flow1.state, undefined);
  assert.equal(missingCheck.ok, false);
  assert.equal(missingCheck.reason, 'MISSING_NONCE_COOKIE');

  // Wrong nonce does NOT delete valid pending state
  const wrongCheck = oauth.consumeOAuthState(flow1.state, crypto.randomBytes(32).toString('hex'));
  assert.equal(wrongCheck.ok, false);
  assert.equal(wrongCheck.reason, 'NONCE_MISMATCH');

  // Completing flow 1 works even after flow 2 appended its nonce!
  const ok1 = oauth.consumeOAuthState(flow1.state, jar);
  assert.equal(ok1.ok, true);
  assert.equal(ok1.matchedNonce, flow1.nonce);
  jar = oauth.removeNonceFromCookie(jar, ok1.matchedNonce) || '';
  assert.equal(oauth.parseNoncesFromCookie(jar).length, 1);

  // Double callback while IN_PROGRESS
  const inProg = oauth.consumeOAuthState(flow1.state, jar);
  assert.equal(inProg.ok, false);
  assert.equal(inProg.reason, 'IN_PROGRESS');

  // Mark completed & verify idempotent same-session vs rejected different-session replay
  const testSid = crypto.randomBytes(32).toString('hex');
  oauth.markOAuthStateCompleted(flow1.state, {
    status: 'success',
    sessionId: testSid,
    userLogin: 'arondrabo5-arch',
  });
  const dupSame = oauth.consumeOAuthState(flow1.state, undefined, testSid);
  assert.equal(dupSame.ok, false);
  assert.equal(dupSame.reason, 'ALREADY_COMPLETED_SAME_SESSION');
  assert.equal(dupSame.userLogin, 'arondrabo5-arch');

  const dupOther = oauth.consumeOAuthState(flow1.state, undefined, 'other-sid');
  assert.equal(dupOther.ok, false);
  assert.equal(dupOther.reason, 'ALREADY_COMPLETED');

  // Flow 2 still works independently with remaining nonce!
  const ok2 = oauth.consumeOAuthState(flow2.state, jar);
  assert.equal(ok2.ok, true);
  ok('Multi-nonce ring, anti-DoS, single-use, and double-callback idempotency verified');

  // Format & XSS escaping
  const badFmt = oauth.consumeOAuthState('not-a-valid-state', flow2.nonce);
  assert.equal(badFmt.ok, false);
  assert.equal(badFmt.reason, 'INVALID_FORMAT');

  const xssHtml = oauth.renderOAuthCallbackHtml(false, '<script>alert(1)</script>', 'NONCE_MISMATCH');
  assert.ok(!xssHtml.includes('<script>alert(1)</script>'));
  assert.ok(xssHtml.includes('&lt;script&gt;alert(1)&lt;/script&gt;'));
  assert.ok(xssHtml.includes('window.location.origin'));
  assert.ok(!xssHtml.includes("postMessage(msg, '*')"));
  ok('State format check and callback HTML XSS escaping / strict origin verified');

  // ---------------- 2. LIVE HTTP INTEGRATION TESTS ----------------
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const fakeAppUrl = 'https://ais-dev-oauth-test.run.app';
  const fakeClientId = 'Ov23liTESTCLIENTID00';
  const fakeClientSecret = `TEST_SECRET_${crypto.randomBytes(12).toString('hex')}`;

  serverProc = spawn('npx', ['tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      APP_URL: fakeAppUrl,
      GITHUB_CLIENT_ID: fakeClientId,
      GITHUB_CLIENT_SECRET: fakeClientSecret,
      FOOTBALL_DATA_API_KEY: '',
    },
    stdio: 'pipe',
  });

  await waitForHealth(baseUrl);

  // /api/auth/url sets unpartitioned HttpOnly; Secure; SameSite=None; Path=/ cookie + no-store
  const urlResp1 = await fetch(`${baseUrl}/api/auth/url?target=owner&switch=1`);
  assert.equal(urlResp1.status, 200);
  assert.equal(urlResp1.headers.get('cache-control'), 'no-store');
  const setCookie1 = urlResp1.headers.get('set-cookie') || '';
  assert.ok(setCookie1.includes('oauth_state_nonce='));
  assert.ok(setCookie1.includes('HttpOnly'));
  assert.ok(setCookie1.includes('Secure'));
  assert.ok(setCookie1.includes('SameSite=None'));
  assert.ok(setCookie1.includes('Path=/'));
  assert.ok(!/Partitioned/i.test(setCookie1));
  const cookiePair1 = setCookie1.split(';')[0];
  const urlJson1 = await urlResp1.json();
  assert.equal(urlJson1.redirectUri, `${fakeAppUrl}/auth/callback`);
  const parsedAuth1 = new URL(urlJson1.url);
  const state1 = parsedAuth1.searchParams.get('state');
  assert.equal(parsedAuth1.searchParams.get('redirect_uri'), `${fakeAppUrl}/auth/callback`);
  assert.ok(state1);
  ok('GET /api/auth/url emits no-store, exact APP_URL redirect_uri, and unpartitioned Secure SameSite=None cookie');

  // Second concurrent /api/auth/url preserves first nonce in cookie ring
  const urlResp2 = await fetch(`${baseUrl}/api/auth/url`, {
    headers: { Cookie: cookiePair1 },
  });
  const setCookie2 = urlResp2.headers.get('set-cookie') || '';
  const cookiePair2 = setCookie2.split(';')[0];
  const decodedCookie2 = decodeURIComponent(cookiePair2.split('=')[1] || '');
  assert.equal(decodedCookie2.split('.').length, 2);
  ok('Concurrent GET /api/auth/url preserves both nonces in oauth_state_nonce cookie');

  // /auth/github redirects 302 directly to GitHub authorize URL
  const ghRedir = await fetch(`${baseUrl}/auth/github?target=owner&switch=1`, {
    redirect: 'manual',
    headers: { Cookie: cookiePair2 },
  });
  assert.equal(ghRedir.status, 302);
  const loc = ghRedir.headers.get('location') || '';
  assert.ok(loc.startsWith('https://github.com/login/oauth/authorize?'));
  assert.ok(loc.includes(encodeURIComponent(`${fakeAppUrl}/auth/callback`)));
  ok('GET /auth/github issues 302 redirect directly to GitHub with exact redirect_uri');

  // Callback WITHOUT cookie returns 400 MISSING_NONCE_COOKIE (and keeps state1 alive!)
  const cbNoCookie = await fetch(`${baseUrl}/auth/callback?code=FAKE_CODE_1&state=${encodeURIComponent(state1)}`);
  assert.equal(cbNoCookie.status, 400);
  const cbNoCookieHtml = await cbNoCookie.text();
  assert.ok(cbNoCookieHtml.includes('MISSING_NONCE_COOKIE'));
  ok('GET /auth/callback without cookie reports MISSING_NONCE_COOKIE clearly');

  // Callback WITH valid cookie ring consumes state1 (never returns 502/503/504)
  const cbWithCookie = await fetch(`${baseUrl}/auth/callback?code=FAKE_CODE_1&state=${encodeURIComponent(state1)}`, {
    headers: { Cookie: cookiePair2 },
  });
  assert.ok(![502, 503, 504].includes(cbWithCookie.status));
  const cbText = await cbWithCookie.text();
  assert.ok(!cbText.includes('MISSING_NONCE_COOKIE'));
  assert.ok(!cbText.includes('NONCE_MISMATCH'));
  assert.ok(!cbText.includes(fakeClientSecret));
  ok('GET /auth/callback with valid cookie ring passes CSRF check cleanly without leaking secret');

  // Replay of already-consumed state1 returns 409 ALREADY_COMPLETED (trailing slash route too!)
  const cbReplay = await fetch(`${baseUrl}/auth/callback/?code=FAKE_CODE_1&state=${encodeURIComponent(state1)}`, {
    headers: { Cookie: cookiePair2 },
  });
  assert.equal(cbReplay.status, 409);
  const cbReplayHtml = await cbReplay.text();
  assert.ok(cbReplayHtml.includes('ALREADY_COMPLETED'));
  ok('Replayed GET /auth/callback/ returns 409 ALREADY_COMPLETED without re-exchanging code');

  // /api/auth/status leaks zero secrets and reports exact diagnostics
  const statusResp = await fetch(`${baseUrl}/api/auth/status`);
  assert.equal(statusResp.status, 200);
  assert.equal(statusResp.headers.get('cache-control'), 'no-store');
  const statusJson = await statusResp.json();
  assert.equal(statusJson.configured, true);
  assert.equal(statusJson.connected, false);
  assert.equal(statusJson.redirectUri, `${fakeAppUrl}/auth/callback`);
  assert.equal(statusJson.oauthDiagnostics.redirectUriSource, 'APP_URL');
  assert.equal(statusJson.oauthDiagnostics.secureCookies, true);
  assert.equal(statusJson.oauthDiagnostics.sameSite, 'none');
  assert.equal(statusJson.oauthDiagnostics.stateCookiePath, '/');
  assert.ok(!JSON.stringify(statusJson).includes(fakeClientSecret));
  ok('GET /api/auth/status reports transparent diagnostics with zero secret leaks');

  // Cross-origin logout blocked (CSRF Origin defense)
  const badLogout = await fetch(`${baseUrl}/api/auth/logout`, {
    method: 'POST',
    headers: { Origin: 'https://evil.example.com' },
  });
  assert.equal(badLogout.status, 403);
  ok('POST /api/auth/logout blocks cross-origin requests (HTTP 403)');

  // Restore env vars
  if (prevAppUrl !== undefined) process.env.APP_URL = prevAppUrl;
  else delete process.env.APP_URL;
  if (prevRenderUrl !== undefined) process.env.RENDER_EXTERNAL_URL = prevRenderUrl;
  else delete process.env.RENDER_EXTERNAL_URL;
  if (prevSecret !== undefined) process.env.SESSION_SECRET = prevSecret;
  else delete process.env.SESSION_SECRET;

  console.log(`\nALL GITHUB OAUTH CHECKS PASSED: ${passed}/${passed}`);
} finally {
  if (serverProc && serverProc.pid) {
    try {
      serverProc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  process.exit(passed === 11 ? 0 : 1);
}
