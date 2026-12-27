import assert from 'node:assert/strict';
import http from 'node:http';
import {
  parseStrictCornerCount,
  readApiFootballRateLimitHeaders,
  extractCornerStatsFromApiFootballResponse,
  computeCornersAnalysis,
  fetchExternalCornersSamples,
  diagnoseCornersProvider,
  getCornersProviderStatus,
  buildCornersActionRequired
} from '../services/footballService.ts';

let passed = 0;
let failed = 0;
const test = async (name, fn) => {
  try {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name}`);
    console.error(err);
  }
};

function makeFixture(id, homeId, awayId, homeName, awayName, ts, season = 2025, statusShort = 'FT') {
  return {
    fixture: { id, timestamp: ts, date: new Date(ts * 1000).toISOString(), status: { short: statusShort } },
    league: { id: 39, name: 'Premier League', season },
    teams: {
      home: { id: homeId, name: homeName },
      away: { id: awayId, name: awayName }
    },
    goals: { home: 2, away: 1 }
  };
}

function makeStatsResponse(homeId, awayId, cHome, cAway, htHome = null, htAway = null, useStringIds = false) {
  const mkRow = (id, corners, htCorners) => {
    const row = {
      team: { id: useStringIds ? String(id) : id, name: `Team ${id}` },
      statistics: [
        { type: 'Corner Kicks', value: corners },
        { type: 'Total Shots', value: 12 },
        { type: 'Shots on Goal', value: 5 },
        { type: 'Yellow Cards', value: 2 }
      ]
    };
    if (htCorners !== null) {
      row.statistics_first_half = [{ type: 'Corner Kicks', value: htCorners }];
    }
    return row;
  };
  return [mkRow(homeId, cHome, htHome), mkRow(awayId, cAway, htAway)];
}

async function withMockServer(handler, fn) {
  const server = http.createServer(handler);
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  const addr = server.address();
  const baseUrl = `http://127.0.0.1:${addr.port}`;
  try {
    await fn(baseUrl);
  } finally {
    await new Promise((resolve) => server.close(resolve));
  }
}

const origEnvKey = process.env.API_FOOTBALL_KEY;
const origBaseUrl = process.env.API_FOOTBALL_BASE_URL;

try {
  await test('parseStrictCornerCount validates strictly without inventing 0', () => {
    assert.equal(parseStrictCornerCount(0), 0);
    assert.equal(parseStrictCornerCount('0'), 0);
    assert.equal(parseStrictCornerCount(7), 7);
    assert.equal(parseStrictCornerCount('11'), 11);
    assert.equal(parseStrictCornerCount(null), null);
    assert.equal(parseStrictCornerCount(undefined), null);
    assert.equal(parseStrictCornerCount(''), null);
    assert.equal(parseStrictCornerCount('-'), null);
    assert.equal(parseStrictCornerCount(-1), null);
    assert.equal(parseStrictCornerCount(3.5), null);
  });

  await test('readApiFootballRateLimitHeaders parses quota accurately', () => {
    const hdrs = new Headers({
      'x-ratelimit-requests-limit': '100',
      'x-ratelimit-requests-remaining': '73'
    });
    const rl = readApiFootballRateLimitHeaders(hdrs);
    assert.equal(rl.limitDay, 100);
    assert.equal(rl.remaining, 73);
    assert.equal(rl.current, 27);
  });

  await test('extractCornerStatsFromApiFootballResponse maps Corner Kicks, string IDs, HT, and mismatch', () => {
    const rows = makeStatsResponse(42, 49, '8', 4, 3, 2, true);
    const parsed = extractCornerStatsFromApiFootballResponse(rows, 42);
    assert.equal(parsed.mismatch, false);
    assert.equal(parsed.cornersFor, 8);
    assert.equal(parsed.cornersAgainst, 4);
    assert.equal(parsed.cornersFirstHalfFor, 3);
    assert.equal(parsed.cornersFirstHalfAgainst, 2);
    assert.equal(parsed.shotsFor, 12);

    const altRows = [
      { team: { id: 10 }, statistics: [{ type: '  corners  ', value: null }] },
      { team: { id: 20 }, statistics: [{ type: 'Corner kicks', value: '5' }] }
    ];
    const altParsed = extractCornerStatsFromApiFootballResponse(altRows, 10);
    assert.equal(altParsed.cornersFor, null, 'null corner value must never become 0');
    assert.equal(altParsed.cornersAgainst, 5);

    const mismatchParsed = extractCornerStatsFromApiFootballResponse(rows, 999);
    assert.equal(mismatchParsed.mismatch, true);
    assert.equal(mismatchParsed.cornersFor, null);
  });

  await test('computeCornersAnalysis uses venue-specific home/away split and real-only HT corners', () => {
    const homeSamples = [
      { fixtureId: 1, cornersFor: 7, cornersAgainst: 3, isHome: true, cornersFirstHalfFor: 3, cornersFirstHalfAgainst: 1 },
      { fixtureId: 2, cornersFor: 8, cornersAgainst: 4, isHome: true, cornersFirstHalfFor: 4, cornersFirstHalfAgainst: 2 },
      { fixtureId: 3, cornersFor: 6, cornersAgainst: 2, isHome: true, cornersFirstHalfFor: 3, cornersFirstHalfAgainst: 1 },
      { fixtureId: 4, cornersFor: 9, cornersAgainst: 3, isHome: true, cornersFirstHalfFor: 4, cornersFirstHalfAgainst: 1 },
      { fixtureId: 5, cornersFor: 5, cornersAgainst: 3, isHome: true, cornersFirstHalfFor: 2, cornersFirstHalfAgainst: 2 },
      { fixtureId: 6, cornersFor: 1, cornersAgainst: 9, isHome: false }
    ];
    const awaySamples = [
      { fixtureId: 11, cornersFor: 4, cornersAgainst: 6, isHome: false, cornersFirstHalfFor: 2, cornersFirstHalfAgainst: 3 },
      { fixtureId: 12, cornersFor: 5, cornersAgainst: 5, isHome: false, cornersFirstHalfFor: 2, cornersFirstHalfAgainst: 2 },
      { fixtureId: 13, cornersFor: 3, cornersAgainst: 7, isHome: false, cornersFirstHalfFor: 1, cornersFirstHalfAgainst: 3 },
      { fixtureId: 14, cornersFor: 4, cornersAgainst: 6, isHome: false, cornersFirstHalfFor: 2, cornersFirstHalfAgainst: 3 },
      { fixtureId: 15, cornersFor: 4, cornersAgainst: 6, isHome: false, cornersFirstHalfFor: 2, cornersFirstHalfAgainst: 2 },
      { fixtureId: 16, cornersFor: 11, cornersAgainst: 1, isHome: true }
    ];
    const res = computeCornersAnalysis(homeSamples, awaySamples, 'API-Football v3');
    assert.equal(res.available, true);
    assert.equal(res.calculationBasis, 'VENUE_SPECIFIC');
    assert.equal(res.homeWindowUsed, 5);
    assert.equal(res.awayWindowUsed, 5);
    assert.equal(res.expectedCorners?.home, 6.5); // (7.0 home avgFor + 6.0 away avgAgainst)/2
    assert.equal(res.expectedCorners?.away, 3.5); // (4.0 away avgFor + 3.0 home avgAgainst)/2
    assert.equal(res.expectedCorners?.total, 10.0);
    assert.equal(res.firstHalfCorners.available, true);
    assert.ok((res.firstHalfCorners.overUnderLines || []).length === 4);

    // Without HT samples, firstHalfCorners must stay unavailable (never divide by 2!)
    const noHt = computeCornersAnalysis(
      homeSamples.map(({ cornersFirstHalfFor, cornersFirstHalfAgainst, ...r }) => r),
      awaySamples.map(({ cornersFirstHalfFor, cornersFirstHalfAgainst, ...r }) => r),
      'API-Football v3'
    );
    assert.equal(noHt.firstHalfCorners.available, false);
    assert.equal(noHt.firstHalfCorners.expectedTotal, null);
    assert.equal(noHt.firstHalfCorners.statusLabel, 'Données insuffisantes');
  });

  await test('fetchExternalCornersSamples falls back from last= to season= with pagination and caches hits', async () => {
    const calls = [];
    const baseTs = Math.floor(Date.UTC(2025, 10, 1) / 1000);
    const fxA = Array.from({ length: 5 }, (_, i) => makeFixture(100 + i, 42, 10 + i, 'Arsenal', `Opp${i}`, baseTs + i * 86400, 2025));
    const fxA2 = Array.from({ length: 5 }, (_, i) => makeFixture(200 + i, 10 + i, 42, `OppA${i}`, 'Arsenal', baseTs - (i + 1) * 86400, 2025));
    const fxB = Array.from({ length: 5 }, (_, i) => makeFixture(300 + i, 20 + i, 49, `OppB${i}`, 'Chelsea', baseTs + i * 86400, 2025));
    const fxB2 = Array.from({ length: 5 }, (_, i) => makeFixture(400 + i, 49, 20 + i, 'Chelsea', `OppBB${i}`, baseTs - (i + 1) * 86400, 2025));

    await withMockServer((req, res) => {
      calls.push(req.url);
      res.setHeader('Content-Type', 'application/json');
      res.setHeader('x-ratelimit-requests-limit', '100');
      res.setHeader('x-ratelimit-requests-remaining', '85');
      const u = new URL(req.url, 'http://127.0.0.1');
      if (u.pathname === '/status') {
        return res.end(JSON.stringify({ response: { subscription: { plan: 'Free', active: true }, requests: { current: 15, limit_day: 100 } }, errors: [] }));
      }
      if (u.pathname === '/teams') {
        const s = (u.searchParams.get('search') || '').toLowerCase();
        const team = s.includes('arsenal') ? { id: 42, name: 'Arsenal' } : { id: 49, name: 'Chelsea' };
        return res.end(JSON.stringify({ response: [{ team }], errors: [] }));
      }
      if (u.pathname === '/fixtures') {
        if (u.searchParams.get('last')) {
          return res.end(JSON.stringify({ response: [], errors: { plan: 'Free plans do not have access to the Last parameter.' } }));
        }
        const tid = Number(u.searchParams.get('team'));
        const page = Number(u.searchParams.get('page') || '1');
        if (tid === 42) {
          return res.end(JSON.stringify({
            paging: { current: page, total: 2 },
            response: page === 1 ? fxA : fxA2,
            errors: []
          }));
        }
        return res.end(JSON.stringify({
          paging: { current: page, total: 2 },
          response: page === 1 ? fxB : fxB2,
          errors: []
        }));
      }
      if (u.pathname === '/fixtures/statistics') {
        const fxId = Number(u.searchParams.get('fixture'));
        const withHt = u.searchParams.get('half') === 'true';
        const isAHome = fxId >= 100 && fxId < 200;
        const isAAway = fxId >= 200 && fxId < 300;
        const isBAway = fxId >= 300 && fxId < 400;
        const rows = isAHome
          ? makeStatsResponse(42, 10, 7, 3, withHt ? 3 : null, withHt ? 1 : null)
          : isAAway
            ? makeStatsResponse(10, 42, 4, 6, withHt ? 2 : null, withHt ? 3 : null)
            : isBAway
              ? makeStatsResponse(20, 49, 5, 4, withHt ? 2 : null, withHt ? 2 : null)
              : makeStatsResponse(49, 20, 6, 3, withHt ? 3 : null, withHt ? 1 : null);
        return res.end(JSON.stringify({ response: rows, errors: [] }));
      }
      res.statusCode = 404;
      res.end('{}');
    }, async (baseUrl) => {
      process.env.API_FOOTBALL_KEY = 'TESTKEY_VALID_FINGERPRINT_123456';
      process.env.API_FOOTBALL_BASE_URL = baseUrl;

      const diag = await diagnoseCornersProvider({ home: 'Arsenal', away: 'Chelsea', includeFirstHalf: true, bypassCache: true });
      assert.equal(diag.connected, true);
      assert.equal(diag.diagnosticSummary.keyConfigured, true);
      assert.equal(diag.diagnosticSummary.exactCause, 'OK');
      assert.equal(diag.sampleCheck.teamResolution.home.lastMethodUsed, 'season_fallback');
      assert.equal(diag.sampleCheck.teamResolution.home.homeFixturesWithCorners, 5);
      assert.equal(diag.sampleCheck.teamResolution.home.awayFixturesWithCorners, 5);
      assert.equal(diag.sampleCheck.analysis.available, true);
      assert.equal(diag.sampleCheck.analysis.calculationBasis, 'VENUE_SPECIFIC');
      assert.equal(diag.sampleCheck.analysis.firstHalfCorners.available, true);
      assert.equal(diag.cacheStats.quotaRemaining, 85);
      assert.ok(!JSON.stringify(diag).includes(process.env.API_FOOTBALL_KEY), 'API key must never leak');

      // Second call must hit cache (zero additional API calls)
      const countBefore = calls.length;
      const cached = await fetchExternalCornersSamples('Arsenal', 'Chelsea', { includeFirstHalf: true });
      assert.equal(cached?.cacheHit, true);
      assert.equal(calls.length, countBefore, 'Second fetch must reuse cache');
    });
  });

  await test('ACCOUNT_SUSPENDED short-circuits without spamming team 2 or leaking key', async () => {
    const calls = [];
    await withMockServer((req, res) => {
      calls.push(req.url);
      res.setHeader('Content-Type', 'application/json');
      res.end(JSON.stringify({
        response: [],
        errors: { access: 'Your account is suspended, check on https://dashboard.api-football.com.' }
      }));
    }, async (baseUrl) => {
      process.env.API_FOOTBALL_KEY = 'TESTKEY_SUSPENDED_9999999999999';
      process.env.API_FOOTBALL_BASE_URL = baseUrl;

      const diag = await diagnoseCornersProvider({ home: 'Arsenal', away: 'Chelsea', bypassCache: true });
      assert.equal(diag.connected, false);
      assert.equal(diag.errorCode, 'ACCOUNT_SUSPENDED');
      assert.equal(diag.diagnosticSummary.exactCause, 'ACCOUNT_SUSPENDED');
      assert.ok(diag.diagnosticSummary.actionRequired.includes('dashboard.api-football.com'));
      assert.equal(calls.length, 1, 'Suspended /status must skip redundant team/fixture calls');
      assert.equal(diag.sampleCheck.analysis.available, false);
      assert.ok(!JSON.stringify(diag).includes(process.env.API_FOOTBALL_KEY), 'API key must never leak');

      const st = getCornersProviderStatus();
      assert.equal(st.errorCode, 'ACCOUNT_SUSPENDED');
      assert.equal(st.isSuspended, true);
      assert.equal(st.availabilityState, 'SUSPENDED');
      assert.equal(st.displayMessage, 'Données corners temporairement indisponibles');
      assert.equal(st.renderFreeCompatible, true);
      assert.equal(st.dedicatedIpRequired, false);
      assert.ok(st.nextRetryAtUtc, 'nextRetryAtUtc must be set during suspension cooldown');
      assert.equal(st.diagnosticSummary.exactCause, 'ACCOUNT_SUSPENDED');
      assert.equal(st.diagnosticSummary.displayMessage, 'Données corners temporairement indisponibles');
      assert.ok(buildCornersActionRequired('QUOTA_EXCEEDED').includes('00:00 UTC'));

      // Cooldown must protect free-tier quota: repeated calls without bypassCache hit cache (0 extra upstream calls)
      const diagCached = await diagnoseCornersProvider({ bypassCache: false });
      assert.equal(diagCached.cacheHit, true);
      assert.equal(diagCached.displayMessage, 'Données corners temporairement indisponibles');
      assert.equal(calls.length, 1, 'Suspended cooldown must reuse cached diagnostic without hitting API-Football');

      const fetchCached = await fetchExternalCornersSamples('Arsenal', 'Chelsea', { bypassCache: false });
      assert.equal(fetchCached?.cacheHit, true);
      assert.equal(fetchCached?.reasonCode, 'ACCOUNT_SUSPENDED');
      assert.equal(calls.length, 1, 'Suspended cooldown must short-circuit match fetch without hitting API-Football');
    });
  });

  await test('Changing API_FOOTBALL_KEY fingerprint clears stale ACCOUNT_SUSPENDED runtime state', () => {
    process.env.API_FOOTBALL_KEY = 'NEW_FRESH_KEY_DIFFERENT_FINGERPRINT_1';
    const st = getCornersProviderStatus();
    assert.equal(st.errorCode, null);
    assert.equal(st.isSuspended, false);
    assert.equal(st.availabilityState, 'NOT_TESTED');
    assert.equal(st.nextRetryAtUtc, null);
    assert.equal(st.statusLabel, 'CONFIGURÉ (non testé)');
    assert.equal(st.diagnosticSummary.exactCause, 'NOT_TESTED_YET');
  });
} finally {
  if (origEnvKey === undefined) delete process.env.API_FOOTBALL_KEY;
  else process.env.API_FOOTBALL_KEY = origEnvKey;
  if (origBaseUrl === undefined) delete process.env.API_FOOTBALL_BASE_URL;
  else process.env.API_FOOTBALL_BASE_URL = origBaseUrl;
}

console.log(`Corners Verification Summary: ${passed} passed, ${failed} failed.`);
if (failed > 0) process.exit(1);
