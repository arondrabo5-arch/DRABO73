import assert from 'node:assert/strict';
import { test } from 'node:test';
import { getFifaMatches } from '../services/fifaService.ts';

test('PandaScore: pagination, cache et protection du quota', async () => {
  const oldKey = process.env.PANDASCORE_API_KEY;
  const oldFetch = globalThis.fetch;
  process.env.PANDASCORE_API_KEY = 'test-server-key';
  let calls = 0;

  try {
    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify([
        { id: 92001, status: 'not_started', opponents: [] },
        { id: 92002, status: 'not_started', opponents: [] }
      ]), {
        status: 200,
        headers: { 'content-type': 'application/json', 'x-rate-limit-remaining': '17', 'x-rate-limit-reset': String(Math.floor(Date.now() / 1000) + 3600) }
      });
    }) as typeof fetch;

    const page: any = await getFifaMatches('past', { page: 2, per_page: 2 });
    assert.equal(page.status, 'OK');
    assert.equal(page.page, 2);
    assert.equal(page.perPage, 2);
    assert.equal(page.hasMore, true);
    assert.equal(page.matches.length, 2);
    assert.equal(page.quota.remaining, 17);

    const cached: any = await getFifaMatches('past', { page: 2, per_page: 2 });
    assert.equal(cached.source, 'cache');
    assert.equal(calls, 1);

    globalThis.fetch = (async () => {
      calls += 1;
      return new Response(JSON.stringify({ error: 'rate limit' }), {
        status: 429,
        headers: { 'content-type': 'application/json', 'retry-after': '30' }
      });
    }) as typeof fetch;

    const limited: any = await getFifaMatches('running', { page: 1, per_page: 5 });
    assert.equal(limited.error, 'PANDASCORE_RATE_LIMIT');
    assert.equal(limited.httpStatus, 429);
    assert.ok(limited.retryAfterSeconds >= 15);

    const blocked: any = await getFifaMatches('upcoming', { page: 3, per_page: 5 });
    assert.equal(blocked.error, 'PANDASCORE_RATE_LIMIT');
    assert.equal(calls, 2);
  } finally {
    globalThis.fetch = oldFetch;
    if (oldKey === undefined) delete process.env.PANDASCORE_API_KEY;
    else process.env.PANDASCORE_API_KEY = oldKey;
  }
});
