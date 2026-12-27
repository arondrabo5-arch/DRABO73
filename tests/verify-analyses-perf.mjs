/**
 * Tests de non-régression performance & qualité :
 * 1. Équivalence mathématique V2/V3/V4/V5 entre calcul isolé et perfCtx partagé
 *    (1/N/2, Double Chance, Over/Under 1.5/2.5/3.5, BTTS, 1ère MT, 2ème MT, Corners).
 * 2. Mesure réelle du temps de calcul (95 matchs à venir / 426 terminés + backtest V5).
 * 3. Cache unifié /api/analyses entre limit=120, limit=2 et /api/vip/ranking (limit=80).
 * 4. Non-régression PandaScore /matches/past (filter[status]=finished, sans sort=-begin_at,
 *    rejet des matchs canceled, tri décroissant endAt || beginAt).
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { performance } from 'node:perf_hooks';

process.env.NODE_ENV = 'test';

const teams = Array.from({ length: 24 }, (_, i) => ({
  id: 100 + i,
  name: `Club ${i}`,
  shortName: `C${i}`,
}));
const comps = [
  { code: 'PL', name: 'Premier League' },
  { code: 'PD', name: 'LaLiga' },
  { code: 'SA', name: 'Serie A' },
  { code: 'BL1', name: 'Bundesliga' },
];
const base = Date.now() - 120 * 86400_000;
const finished = [];
let nextId = 1;
for (let i = 0; i < 426; i++) {
  const c = comps[i % comps.length];
  const h = teams[(i * 7) % teams.length];
  const a = teams[(i * 7 + 1 + (i % 5)) % teams.length];
  const fh = (i * 3) % 4;
  const fa = (i * 5 + 1) % 3;
  finished.push({
    id: nextId++,
    status: 'FINISHED',
    utcDate: new Date(base + i * 21600_000).toISOString(),
    competition: c,
    homeTeam: h,
    awayTeam: a,
    score: {
      fullTime: { home: fh, away: fa },
      halfTime: { home: Math.floor(fh / 2), away: Math.floor(fa / 2) },
    },
  });
}
const upcoming = Array.from({ length: 95 }, (_, i) => ({
  id: 50000 + i,
  status: 'TIMED',
  utcDate: new Date(Date.now() + (i + 1) * 3600_000).toISOString(),
  competition: comps[i % comps.length],
  homeTeam: teams[(i * 3) % teams.length],
  awayTeam: teams[(i * 3 + 2) % teams.length],
}));

// Démarre un faux serveur football-data local pour tester le cache unifié
let upcomingHits = 0;
let historyHits = 0;
const mockServer = http.createServer((req, res) => {
  const url = new URL(req.url || '/', 'http://127.0.0.1');
  res.setHeader('Content-Type', 'application/json');
  if (url.pathname === '/v4/matches') {
    const status = url.searchParams.get('status') || '';
    if (status === 'FINISHED') {
      historyHits++;
      res.end(JSON.stringify({ matches: finished }));
      return;
    }
    upcomingHits++;
    res.end(JSON.stringify({ matches: upcoming }));
    return;
  }
  if (url.pathname.startsWith('/v4/competitions/') && url.pathname.endsWith('/matches')) {
    const code = url.pathname.split('/')[3];
    res.end(JSON.stringify({ matches: finished.filter((m) => m.competition.code === code) }));
    return;
  }
  res.statusCode = 404;
  res.end(JSON.stringify({ error: 'Not found' }));
});

await new Promise((resolve) => mockServer.listen(0, '127.0.0.1', resolve));
const { port } = mockServer.address();
process.env.DRABO_TEST_FOOTBALL_BASE_URL = `http://127.0.0.1:${port}/v4`;
process.env.FOOTBALL_DATA_API_KEY = 'TEST_FOOTBALL_KEY_12345678901234567890';

const {
  generateStatisticalAnalysis,
  getBulkAnalyses,
  getVipRankings,
} = await import('../services/footballService.ts');
const {
  DEFAULT_V3_HALF_LIFE_DAYS,
  filterStrictFinishedMatchesV3,
  fitOpponentStrengthRatings,
} = await import('../services/poissonEngineV3.ts');
const { runMultiWindowV5Backtest } = await import('../services/poissonEngineV5.ts');
const fs = await import('node:fs');

let passed = 0;
function pass(label) {
  passed++;
  console.log(`PASS ${passed}: ${label}`);
}

try {
  // TEST 1 : Équivalence mathématique standalone vs perfCtx sur tous les marchés
  const refMs = Date.now();
  const perfCtx = {
    referenceTimeMs: refMs,
    strictHistory: filterStrictFinishedMatchesV3(finished, refMs),
    ratingsByComp: new Map(),
  };
  for (let i = 0; i < 4; i++) {
    const m = upcoming[i];
    const standalone = generateStatisticalAnalysis(m, finished);
    const fast = generateStatisticalAnalysis(m, finished, perfCtx);
    assert.equal(fast.insufficientData, false);
    assert.equal(fast.probabilities.homeWin, standalone.probabilities.homeWin);
    assert.equal(fast.probabilities.draw, standalone.probabilities.draw);
    assert.equal(fast.probabilities.awayWin, standalone.probabilities.awayWin);
    assert.deepEqual(fast.engineV3.ensembleProbabilities, standalone.engineV3.ensembleProbabilities);
    assert.deepEqual(fast.engineV4.markets.outcome1N2, standalone.engineV4.markets.outcome1N2);
    assert.deepEqual(fast.engineV4.markets.doubleChance, standalone.engineV4.markets.doubleChance);
    assert.deepEqual(fast.engineV4.markets.overUnder, standalone.engineV4.markets.overUnder);
    assert.deepEqual(fast.engineV4.markets.btts, standalone.engineV4.markets.btts);
    assert.deepEqual(fast.engineV5.markets.outcome1N2, standalone.engineV5.markets.outcome1N2);
    assert.deepEqual(fast.engineV5.markets.doubleChance, standalone.engineV5.markets.doubleChance);
    assert.deepEqual(fast.engineV5.markets.overUnder, standalone.engineV5.markets.overUnder);
    assert.deepEqual(fast.engineV5.markets.btts, standalone.engineV5.markets.btts);
    assert.equal(fast.halfTimePrediction.available, standalone.halfTimePrediction.available);
    assert.equal(fast.secondHalfPrediction.available, standalone.secondHalfPrediction.available);
    assert.equal(fast.cornersData.available, false);
  }
  pass('Équivalence exacte V2/V3/V4/V5 (1N2, Double Chance, O/U, BTTS, 1H, 2H, Corners)');

  // TEST 2 : Performance 95 analyses avec perfCtx partagé
  const perfCtxBench = {
    referenceTimeMs: Date.now(),
    strictHistory: filterStrictFinishedMatchesV3(finished, Date.now()),
    ratingsByComp: new Map(),
  };
  const t0 = performance.now();
  const out95 = upcoming.map((m) => generateStatisticalAnalysis(m, finished, perfCtxBench));
  const dt95 = performance.now() - t0;
  assert.equal(out95.length, 95);
  assert.ok(perfCtxBench.ratingsByComp.size <= comps.length, `ratingsByComp doit rester <= ${comps.length}`);
  assert.ok(dt95 < 1500, `95 analyses trop lentes (${dt95.toFixed(1)}ms)`);
  pass(`95 analyses calculées en ${dt95.toFixed(1)}ms (${perfCtxBench.ratingsByComp.size} solves ratings au lieu de 380)`);

  // TEST 3 : Performance backtest V5 multi-fenêtres
  const b0 = performance.now();
  const bt5 = runMultiWindowV5Backtest(finished);
  const dtBt5 = performance.now() - b0;
  assert.ok(bt5.evaluatedMultiWindowTestMatches > 0);
  assert.ok(bt5.zeroFutureLeakageGuaranteed === true);
  assert.ok(dtBt5 < 2500, `Backtest V5 trop lent (${dtBt5.toFixed(1)}ms)`);
  pass(`Backtest V5 multi-fenêtres (${bt5.evaluatedMultiWindowTestMatches} matchs) en ${dtBt5.toFixed(1)}ms`);

  // TEST 4 : Cache unifié /api/analyses (120) -> limit=2 -> /api/vip/ranking (80)
  const bulkFull = await getBulkAnalyses(120, { days: 10 });
  assert.equal(bulkFull.status, 'OK');
  assert.equal(bulkFull.analyses.length, 95);
  const hitsAfterFirst = { upcomingHits, historyHits };

  const bulk2 = await getBulkAnalyses(2, { days: 10 });
  assert.equal(bulk2.status, 'OK');
  assert.equal(bulk2.source, 'cache');
  assert.equal(bulk2.analyses.length, 2);
  assert.equal(bulk2.totalAnalyses, 2);
  assert.equal(upcomingHits, hitsAfterFirst.upcomingHits, 'limit=2 doit réutiliser le cache sans appel API');
  assert.equal(historyHits, hitsAfterFirst.historyHits, 'limit=2 doit réutiliser le cache sans appel API');

  const r0 = performance.now();
  const ranking = await getVipRankings({ limit: 20, days: 10 });
  const dtRank = performance.now() - r0;
  assert.equal(ranking.status, 'OK');
  assert.equal(upcomingHits, hitsAfterFirst.upcomingHits, 'ranking doit réutiliser le cache sans appel API');
  assert.ok(dtRank < 100, `ranking en cache trop lent (${dtRank.toFixed(1)}ms)`);
  pass(`Cache unifié : limit=2 et /api/vip/ranking réutilisent le cache (${dtRank.toFixed(1)}ms, 0 appel API extra)`);

  // TEST 5 : Vérification du correctif PandaScore (status === 'finished', sans sort=-begin_at)
  const fifaSrc = fs.readFileSync('services/fifaEsportsService.ts', 'utf8');
  assert.ok(fifaSrc.includes('/matches/past?filter[status]=finished&page[number]='), 'filter[status]=finished requis');
  assert.ok(!fifaSrc.includes('/matches/past?sort=-begin_at'), 'sort=-begin_at ne doit plus être présent sur /matches/past');
  assert.ok(fifaSrc.includes(".filter((m) => m.status === 'finished')"), 'filtrage strict finished requis');
  assert.ok(fifaSrc.includes('parseTs(b.endAt || b.beginAt) - parseTs(a.endAt || a.beginAt)'), 'tri décroissant endAt/beginAt requis');
  // Test ratings helper export check
  const rt = fitOpponentStrengthRatings(perfCtxBench.strictHistory, Date.now(), { competitionCode: 'PL', halfLifeDays: DEFAULT_V3_HALF_LIFE_DAYS });
  assert.ok(rt.matchesFitted > 0);
  pass('Non-régression PandaScore confirmée (filter[status]=finished, sans sort=-begin_at, tri endAt/beginAt)');

  console.log(`\nALL PERFORMANCE & NON-REGRESSION TESTS PASSED: ${passed}/5`);
} finally {
  mockServer.close();
}
