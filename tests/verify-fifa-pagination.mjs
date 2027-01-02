import assert from 'node:assert/strict';
import http from 'node:http';
import {
  clearFifaCache,
  diagnoseFifaProvider,
  getFifaHistoryPool,
  getFifaMatches,
  getFifaRuntimeDiagnostics,
} from '../services/fifaEsportsService.ts';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed += 1;
    console.log(`PASS ${passed}: ${name}`);
  } catch (err) {
    failed += 1;
    console.error(`FAIL: ${name}`);
    console.error(`  -> ${err?.stack || err?.message || err}`);
  }
}

function buildMockMatch(id, beginIso, status = 'finished') {
  return {
    id,
    name: `Player_${id}_A vs Player_${id}_B`,
    slug: `mock-match-${id}`,
    status,
    begin_at: beginIso,
    scheduled_at: beginIso,
    end_at: status === 'finished' ? beginIso : null,
    draw: false,
    number_of_games: 1,
    league: { name: 'Mock FC Pro League' },
    serie: { full_name: 'Split 1' },
    tournament: { name: 'Group A' },
    opponents: [
      { type: 'player', opponent: { id: 1000 + id, name: `Player_${id}_A`, acronym: 'PA' } },
      { type: 'player', opponent: { id: 2000 + id, name: `Player_${id}_B`, acronym: 'PB' } },
    ],
    results:
      status === 'finished'
        ? [
            { team_id: 1000 + id, score: id % 2 === 0 ? 1 : 0 },
            { team_id: 2000 + id, score: id % 2 === 0 ? 0 : 1 },
          ]
        : [],
    winner_id: status === 'finished' ? (id % 2 === 0 ? 1000 + id : 2000 + id) : null,
  };
}

// 30 unique finished matches sorted descending by begin_at
const allPastMatches = Array.from({ length: 30 }, (_, idx) => {
  const id = 5000 + (30 - idx);
  const dt = new Date(Date.UTC(2026, 11, 20, 12, 0, 0) - idx * 3_600_000).toISOString();
  return buildMockMatch(id, dt, 'finished');
});

// Insert a duplicate deliberately to ensure deduplication handles upstream duplicates cleanly
const allUpcomingMatches = [];
const allRunningMatches = [];

let serverRequests = 0;
let rateLimitRemaining = 50;
let force429 = false;
let forceProviderCap = null;
let forceZeroRemaining = false;

const mockServer = http.createServer((req, res) => {
  serverRequests += 1;
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  const commonHeaders = {
    'Content-Type': 'application/json',
    'X-Rate-Limit-Limit': '1000',
    'X-Rate-Limit-Remaining': String(forceZeroRemaining ? 0 : Math.max(0, rateLimitRemaining)),
  };

  if (force429) {
    res.writeHead(429, { ...commonHeaders, 'Retry-After': '30' });
    res.end(JSON.stringify({ error: 'Rate limit exceeded' }));
    return;
  }

  rateLimitRemaining -= 1;

  const pageNum = Math.max(1, Number(u.searchParams.get('page[number]') || 1));
  const requestedSize = Math.max(1, Number(u.searchParams.get('page[size]') || 50));
  const effectiveSize = forceProviderCap ? Math.min(requestedSize, forceProviderCap) : requestedSize;

  if (u.pathname.startsWith('/fifa/matches/past')) {
    const start = (pageNum - 1) * effectiveSize;
    const slice = allPastMatches.slice(start, start + effectiveSize);
    // Inject a duplicate on page 1 if slice non-empty to verify dedup
    const payload = pageNum === 1 && slice.length > 1 ? [slice[0], ...slice] : slice;
    res.writeHead(200, {
      ...commonHeaders,
      'X-Total': String(allPastMatches.length),
      'X-Page': String(pageNum),
      'X-Per-Page': String(effectiveSize),
    });
    res.end(JSON.stringify(payload));
    return;
  }

  if (u.pathname.startsWith('/fifa/matches/upcoming') || u.pathname.startsWith('/ea-sports-fc/matches/upcoming')) {
    res.writeHead(200, {
      ...commonHeaders,
      'X-Total': String(allUpcomingMatches.length),
      'X-Page': String(pageNum),
      'X-Per-Page': String(effectiveSize),
    });
    res.end(JSON.stringify(allUpcomingMatches));
    return;
  }

  if (u.pathname.startsWith('/fifa/matches/running') || u.pathname.startsWith('/ea-sports-fc/matches/running')) {
    res.writeHead(200, {
      ...commonHeaders,
      'X-Total': String(allRunningMatches.length),
      'X-Page': String(pageNum),
      'X-Per-Page': String(effectiveSize),
    });
    res.end(JSON.stringify(allRunningMatches));
    return;
  }

  if (u.pathname.startsWith('/fifa/matches') || u.pathname.startsWith('/ea-sports-fc/matches')) {
    res.writeHead(200, {
      ...commonHeaders,
      'X-Total': '0',
      'X-Page': String(pageNum),
      'X-Per-Page': String(effectiveSize),
    });
    res.end(JSON.stringify([]));
    return;
  }

  res.writeHead(404, commonHeaders);
  res.end(JSON.stringify({ error: 'Not found' }));
});

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
const addr = mockServer.address();
const mockBase = `http://127.0.0.1:${addr.port}`;

const prevBase = process.env.PANDASCORE_BASE_URL;
const prevKey = process.env.PANDASCORE_API_KEY;
process.env.PANDASCORE_BASE_URL = mockBase;
process.env.PANDASCORE_API_KEY = 'ps_test_pagination_mock_token_123456';

try {
  await test('Exact pagination across all pages yields 30 unique matches with 0 duplicates and 0 losses', async () => {
    clearFifaCache();
    forceProviderCap = null;
    serverRequests = 0;
    const collected = [];
    let page = 1;
    let hasMore = true;
    while (hasMore && page <= 10) {
      const r = await getFifaMatches({ type: 'past', limit: 10, page });
      assert.equal(r.available, true);
      collected.push(...r.data);
      hasMore = Boolean(r.paginationMeta?.hasMore);
      page += 1;
    }
    const uniqueIds = new Set(collected.map((m) => m.id));
    assert.equal(page - 1, 3, 'Expected exactly 3 pages for 30 items at 10/page (no wasted page 4 call!)');
    assert.equal(uniqueIds.size, 30, 'Expected all 30 unique matches with zero loss');
    assert.equal(collected.length, 30, 'Expected zero duplicates across pages and inside page 1');
  });

  await test('Respects provider real X-Per-Page cap (10 returned when 25 requested)', async () => {
    clearFifaCache();
    forceProviderCap = 10;
    const r = await getFifaMatches({ type: 'past', limit: 25, page: 1 });
    assert.equal(r.available, true);
    assert.equal(r.data.length, 10);
    assert.equal(r.paginationMeta?.requestedPerPage, 25);
    assert.equal(r.paginationMeta?.perPageHeader, 10);
    assert.equal(r.paginationMeta?.effectivePerPage, 10);
    assert.equal(r.paginationMeta?.totalHeader, 30);
    assert.equal(r.paginationMeta?.hasMore, true);
    forceProviderCap = null;
  });

  await test('Per-endpoint pagination headers prevent upcoming (X-Total: 0) from overwriting past (X-Total: 30)', async () => {
    clearFifaCache();
    const diag = await diagnoseFifaProvider({ bypassCache: true });
    assert.equal(diag.connected, true);
    assert.equal(diag.counts.past, 30);
    assert.equal(diag.counts.upcoming, 0);
    assert.equal(diag.counts.running, 0);
    assert.equal(diag.pagination.lastTotalHeader, 30, 'Global lastTotalHeader must not be clobbered to 0');
    assert.equal(diag.pagination.byEndpoint.past.totalHeader, 30);
    assert.equal(diag.pagination.byEndpoint.upcoming.totalHeader, 0);
    assert.equal(diag.pagination.byEndpoint.running.totalHeader, 0);
  });

  await test('getFifaHistoryPool stops cleanly when X-Total is already satisfied on page 1', async () => {
    clearFifaCache();
    serverRequests = 0;
    const pool = await getFifaHistoryPool({ perPage: 100, maxPages: 3 });
    assert.equal(pool.available, true);
    assert.equal(pool.data.length, 30);
    assert.equal(serverRequests, 1, 'Must stop after page 1 because X-Total=30 is already fetched');
  });

  await test('Cache avoids repeated PandaScore requests within TTL', async () => {
    const before = serverRequests;
    const cachedRes = await getFifaMatches({ type: 'past', limit: 100, page: 1 });
    assert.equal(cachedRes.cached, true);
    assert.equal(serverRequests, before, 'Cached call must not hit PandaScore');
  });

  await test('X-Rate-Limit-Remaining=0 triggers immediate cooldown and blocks follow-up upstream calls', async () => {
    clearFifaCache();
    forceZeroRemaining = true;
    serverRequests = 0;
    const r1 = await getFifaMatches({ type: 'past', limit: 10, page: 1 });
    assert.equal(r1.available, true);
    const rt = getFifaRuntimeDiagnostics();
    assert.equal(rt.rateLimit.remaining, 0);
    assert.equal(rt.rateLimit.cooldownActive, true);
    assert.ok(rt.rateLimit.cooldownRemainingSeconds > 0);
    const afterFirst = serverRequests;
    const r2 = await getFifaMatches({ type: 'past', limit: 10, page: 2 });
    assert.equal(r2.available, false);
    assert.equal(r2.reasonCode, 'RATE_LIMIT_EXCEEDED');
    assert.equal(r2.data.length, 0);
    assert.equal(serverRequests, afterFirst, 'Cooldown must block upstream HTTP call');
    forceZeroRemaining = false;
  });

  await test('HTTP 429 + Retry-After triggers cooldown and serves stale cache honestly if available', async () => {
    clearFifaCache();
    force429 = false;
    const seeded = await getFifaMatches({ type: 'past', limit: 10, page: 1 });
    assert.equal(seeded.available, true);
    force429 = true;
    const r429 = await getFifaMatches({ type: 'past', limit: 10, page: 1, bypassCache: true });
    assert.equal(r429.reasonCode, 'RATE_LIMIT_EXCEEDED');
    assert.equal(r429.available, false);
    assert.equal(r429.data.length, 0);
    // Subsequent non-bypass call hits stale cache safely while cooldown is active
    const afterHit = serverRequests;
    const rFallback = await getFifaMatches({ type: 'past', limit: 10, page: 1 });
    assert.equal(rFallback.available, true);
    assert.equal(rFallback.cached, true);
    assert.equal(serverRequests, afterHit);
    force429 = false;
  });
} finally {
  clearFifaCache();
  if (prevBase === undefined) delete process.env.PANDASCORE_BASE_URL;
  else process.env.PANDASCORE_BASE_URL = prevBase;
  if (prevKey === undefined) delete process.env.PANDASCORE_API_KEY;
  else process.env.PANDASCORE_API_KEY = prevKey;
  mockServer.close();
}

console.log(`\nFIFA Pagination & Quota Summary: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
