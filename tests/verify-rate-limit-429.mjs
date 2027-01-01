import assert from 'node:assert/strict';
import http from 'node:http';

let team62Hits = 0;
let return429 = false;

const server = http.createServer((req, res) => {
  if (req.url?.startsWith('/teams/62/matches')) {
    team62Hits++;
    if (return429) {
      res.writeHead(429, {
        'Content-Type': 'application/json',
        'Retry-After': '30',
        'X-Requests-Available-Minute': '0',
      });
      res.end(JSON.stringify({ message: 'You reached your request limit. Wait 30 seconds.' }));
      return;
    }
    const now = Date.now();
    const matches = Array.from({ length: 5 }, (_, idx) => ({
      id: 90000 + idx,
      status: 'FINISHED',
      utcDate: new Date(now - (idx + 2) * 86400_000).toISOString(),
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: idx % 2 === 0 ? 62 : 65, name: idx % 2 === 0 ? 'Everton FC' : 'Manchester City FC' },
      awayTeam: { id: idx % 2 === 0 ? 65 : 62, name: idx % 2 === 0 ? 'Manchester City FC' : 'Everton FC' },
      score: {
        fullTime: { home: 2, away: 1 },
        halfTime: { home: 1, away: 0 },
      },
    }));
    res.writeHead(200, {
      'Content-Type': 'application/json',
      'X-Requests-Available-Minute': '8',
    });
    res.end(JSON.stringify({ matches }));
    return;
  }
  res.writeHead(404, { 'Content-Type': 'application/json' });
  res.end(JSON.stringify({ message: 'Not found' }));
});

await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
const { port } = server.address();

process.env.NODE_ENV = 'test';
process.env.DRABO_TEST_FOOTBALL_BASE_URL = `http://127.0.0.1:${port}`;
process.env.FOOTBALL_DATA_API_KEY = 'test-key-local-only';

const {
  fetchTeamLast5FinishedMatches,
  getRateLimitSnapshot,
} = await import('../services/footballService.ts');

try {
  // 1. Premier appel réel simulé -> 200 OK et mise en cache
  const first = await fetchTeamLast5FinishedMatches(62, { bypassCache: false });
  assert.equal(first.status, 'OK');
  assert.equal(first.matches.length, 5);
  assert.equal(team62Hits, 1, 'Initial call should hit upstream exactly once');

  // 2. Second appel sans bypass -> servi depuis le cache sans aucun nouvel appel HTTP
  const second = await fetchTeamLast5FinishedMatches(62, { bypassCache: false });
  assert.equal(second.status, 'OK');
  assert.equal(second.source, 'cache');
  assert.equal(team62Hits, 1, 'Cached call must NOT hit upstream');

  // 3. Simuler un HTTP 429 avec bypassCache=true -> doit servir le stale_cache réel + activer cooldown
  return429 = true;
  const third = await fetchTeamLast5FinishedMatches(62, { bypassCache: true });
  assert.equal(third.status, 'OK', 'Should gracefully return stale real cache on 429');
  assert.equal(third.source, 'stale_cache');
  assert.equal(third.rateLimited, true);
  assert.ok(third.retryAfterSeconds >= 5, `Expected retryAfterSeconds >= 5, got ${third.retryAfterSeconds}`);
  assert.ok(typeof third.cooldownUntilMs === 'number' && third.cooldownUntilMs > Date.now(), 'Expected future cooldownUntilMs');
  assert.equal(team62Hits, 2, 'First 429 should have hit upstream once');

  // 4. Appel répété immédiatement pendant le cooldown -> AUCUN appel HTTP supplémentaire vers /teams/62/matches !
  const fourth = await fetchTeamLast5FinishedMatches(62, { bypassCache: true });
  assert.equal(fourth.status, 'OK');
  assert.equal(fourth.source, 'stale_cache');
  assert.equal(fourth.rateLimited, true);
  assert.equal(team62Hits, 2, 'Repeated call during cooldown MUST NOT hit /teams/62/matches again');

  const rl = getRateLimitSnapshot();
  assert.equal(rl.cooldownActive, true);
  assert.ok(rl.retryAfterSeconds >= 5);
  assert.ok(typeof rl.cooldownUntilMs === 'number' && rl.cooldownUntilMs > Date.now());

  console.log('ALL_RATE_LIMIT_429_TESTS_PASSED', {
    team62Hits,
    retryAfterSeconds: rl.retryAfterSeconds,
    cooldownActive: rl.cooldownActive,
    staleMatchesServed: fourth.matches.length,
  });
} finally {
  server.close();
}
