import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import net from 'node:net';
import { setTimeout as delay } from 'node:timers/promises';

import {
  sanitizePandaScoreKey,
  buildFifaMatchAnalysis,
  computeTeamPerformance,
  summarizeFifaCompetitions,
  detectFifaScoreUnit,
  deduplicateFifaMatches,
  runFifaBacktest,
  FIFA_SUPPORTED_OVER_UNDER_LINES,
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

function makeFixtureMatch({
  id,
  homeId,
  homeName,
  awayId,
  awayName,
  homeScore,
  awayScore,
  status = 'finished',
  drawAllowed = true,
  leagueName = 'FC Pro Open Test Fixture',
  serieName = 'Test Split',
  beginAt = '2026-01-10T18:00:00Z',
}) {
  return {
    id,
    name: `${homeName} vs ${awayName}`,
    slug: `fixture-${id}`,
    game: 'ea-sports-fc',
    status,
    statusLabel: status === 'finished' ? 'TERMINÉ' : 'PROGRAMMÉ',
    beginAt,
    scheduledAt: beginAt,
    endAt: status === 'finished' ? beginAt : null,
    drawAllowed,
    matchFormat: drawAllowed ? 'Match unique (1/N/2)' : 'BO3 (élimination / sans nul)',
    numberOfGames: drawAllowed ? 1 : 3,
    videogameTitle: 'EA Sports FC 27',
    leagueName,
    serieName,
    tournamentName: 'Unit Test Tournament',
    homeTeam: { id: homeId, name: homeName, acronym: homeName.slice(0, 3).toUpperCase(), slug: null, type: 'player', imageUrl: null, location: null, game: 'ea-sports-fc' },
    awayTeam: { id: awayId, name: awayName, acronym: awayName.slice(0, 3).toUpperCase(), slug: null, type: 'player', imageUrl: null, location: null, game: 'ea-sports-fc' },
    homeScore,
    awayScore,
    winnerId: homeScore !== null && awayScore !== null ? (homeScore > awayScore ? homeId : awayScore > homeScore ? awayId : null) : null,
    sourceUrl: null,
    source: 'PandaScore API',
    isOfficialScore: status === 'finished' && homeScore !== null && awayScore !== null,
  };
}

// Fixtures uniquement pour tests unitaires mathématiques (jamais retournés par l'API de production)
const fixtureHistory = [
  makeFixtureMatch({ id: 1, homeId: 101, homeName: 'PlayerA', awayId: 202, awayName: 'PlayerB', homeScore: 3, awayScore: 2, beginAt: '2026-01-01T18:00:00Z' }),
  makeFixtureMatch({ id: 2, homeId: 101, homeName: 'PlayerA', awayId: 303, awayName: 'PlayerC', homeScore: 2, awayScore: 2, beginAt: '2026-01-02T18:00:00Z' }),
  makeFixtureMatch({ id: 3, homeId: 404, homeName: 'PlayerD', awayId: 101, awayName: 'PlayerA', homeScore: 1, awayScore: 4, beginAt: '2026-01-03T18:00:00Z' }),
  makeFixtureMatch({ id: 4, homeId: 202, homeName: 'PlayerB', awayId: 303, awayName: 'PlayerC', homeScore: 1, awayScore: 0, beginAt: '2026-01-04T18:00:00Z' }),
  makeFixtureMatch({ id: 5, homeId: 404, homeName: 'PlayerD', awayId: 202, awayName: 'PlayerB', homeScore: 2, awayScore: 2, beginAt: '2026-01-05T18:00:00Z' }),
  makeFixtureMatch({ id: 6, homeId: 202, homeName: 'PlayerB', awayId: 101, awayName: 'PlayerA', homeScore: 1, awayScore: 2, beginAt: '2026-01-06T18:00:00Z' }),
  makeFixtureMatch({ id: 7, homeId: 101, homeName: 'PlayerA', awayId: 404, awayName: 'PlayerD', homeScore: 3, awayScore: 1, leagueName: 'eChampions League Fixture', beginAt: '2026-01-07T18:00:00Z' }),
  makeFixtureMatch({ id: 8, homeId: 303, homeName: 'PlayerC', awayId: 404, awayName: 'PlayerD', homeScore: 0, awayScore: 0, status: 'not_started', leagueName: 'eChampions League Fixture', beginAt: '2026-01-20T18:00:00Z' }),
];

await test('sanitizePandaScoreKey rejects missing, short, and placeholder tokens', () => {
  assert.equal(sanitizePandaScoreKey(null).key, null);
  assert.equal(sanitizePandaScoreKey('').key, null);
  assert.equal(sanitizePandaScoreKey('short').key, null);
  assert.equal(sanitizePandaScoreKey('your_api_key').key, null);
  assert.equal(sanitizePandaScoreKey('placeholder').key, null);
  assert.equal(sanitizePandaScoreKey('<MY_TOKEN_HERE_123>').key, null);
});

await test('sanitizePandaScoreKey strips quotes, Bearer prefix, env prefix, and whitespace', () => {
  const sample = 'ps_test_token_1234567890';
  const r1 = sanitizePandaScoreKey(`  "Bearer ${sample}"  `);
  assert.equal(r1.key, sample);
  assert.equal(r1.cleaned, true);
  const r2 = sanitizePandaScoreKey(`PANDASCORE_API_KEY='${sample}'`);
  assert.equal(r2.key, sample);
  const r3 = sanitizePandaScoreKey(`PANDASCORE_TOKEN="${sample}"`);
  assert.equal(r3.key, sample);
});

await test('buildFifaMatchAnalysis handles draw-allowed format (1/N/2 sums to 100%)', () => {
  const target = makeFixtureMatch({
    id: 900,
    homeId: 101,
    homeName: 'PlayerA',
    awayId: 202,
    awayName: 'PlayerB',
    homeScore: null,
    awayScore: null,
    status: 'not_started',
    drawAllowed: true,
  });
  const analysis = buildFifaMatchAnalysis(target, fixtureHistory);
  assert.equal(analysis.available, true);
  assert.equal(analysis.insufficientData, false);
  assert.equal(analysis.drawApplicable, true);
  assert.ok(analysis.probabilities1N2);
  const sum = analysis.probabilities1N2.homeWinPct + (analysis.probabilities1N2.drawPct ?? 0) + analysis.probabilities1N2.awayWinPct;
  assert.ok(Math.abs(sum - 100) <= 0.2, `1/N/2 sum expected ~100, got ${sum}`);
  assert.ok(analysis.probabilities1N2.drawPct !== null && analysis.probabilities1N2.drawPct > 0);
});

await test('buildFifaMatchAnalysis handles no-draw format (BO3: drawPct null, H+A = 100%)', () => {
  const target = makeFixtureMatch({
    id: 901,
    homeId: 101,
    homeName: 'PlayerA',
    awayId: 202,
    awayName: 'PlayerB',
    homeScore: null,
    awayScore: null,
    status: 'not_started',
    drawAllowed: false,
  });
  const analysis = buildFifaMatchAnalysis(target, fixtureHistory);
  assert.equal(analysis.available, true);
  assert.equal(analysis.drawApplicable, false);
  assert.equal(analysis.probabilities1N2?.drawPct, null);
  const sum = (analysis.probabilities1N2?.homeWinPct ?? 0) + (analysis.probabilities1N2?.awayWinPct ?? 0);
  assert.ok(Math.abs(sum - 100) <= 0.2, `H+A sum expected ~100, got ${sum}`);
});

await test('Over/Under lines (0.5..7.5), BTTS, and Top-5 exact scores are coherent', () => {
  const target = makeFixtureMatch({
    id: 902,
    homeId: 101,
    homeName: 'PlayerA',
    awayId: 202,
    awayName: 'PlayerB',
    homeScore: null,
    awayScore: null,
    status: 'not_started',
    drawAllowed: true,
  });
  const analysis = buildFifaMatchAnalysis(target, fixtureHistory);
  assert.equal(analysis.overUnderLines.length, FIFA_SUPPORTED_OVER_UNDER_LINES.length);
  for (const line of analysis.overUnderLines) {
    assert.ok(Math.abs(line.overPct + line.underPct - 100) <= 0.2, `Line ${line.line} sum mismatch`);
    assert.equal(line.checkSumPct, 100);
  }
  assert.ok(analysis.btts);
  assert.ok(Math.abs(analysis.btts.yesPct + analysis.btts.noPct - 100) <= 0.2);
  assert.equal(analysis.btts.checkSumPct, 100);

  assert.equal(analysis.exactScoresEstimated.length, 5);
  for (let i = 1; i < analysis.exactScoresEstimated.length; i += 1) {
    assert.ok(analysis.exactScoresEstimated[i - 1].probabilityPct >= analysis.exactScoresEstimated[i].probabilityPct);
  }
  assert.match(analysis.exactScoresEstimated[0].score, /^\d+ - \d+$/);
});

await test('H2H and team performance stats match fixture totals', () => {
  const perfA = computeTeamPerformance(101, 'PlayerA', fixtureHistory);
  assert.equal(perfA.matchesCount, 5);
  assert.equal(perfA.wins, 4);
  assert.equal(perfA.draws, 1);
  assert.equal(perfA.losses, 0);
  assert.equal(perfA.goalsFor, 14);
  assert.equal(perfA.goalsAgainst, 7);
  assert.equal(perfA.form.length, 5);

  const target = makeFixtureMatch({
    id: 903,
    homeId: 101,
    homeName: 'PlayerA',
    awayId: 202,
    awayName: 'PlayerB',
    homeScore: null,
    awayScore: null,
    status: 'not_started',
  });
  const analysis = buildFifaMatchAnalysis(target, fixtureHistory);
  assert.equal(analysis.h2h.totalMatches, 2);
  assert.equal(analysis.h2h.homeWins, 2);
  assert.equal(analysis.h2h.draws, 0);
  assert.equal(analysis.h2h.awayWins, 0);
  assert.equal(analysis.h2h.avgTotalGoals, 4);
});

await test('Insufficient history refuses to invent probabilities', () => {
  const target = makeFixtureMatch({
    id: 904,
    homeId: 9991,
    homeName: 'NewPlayer1',
    awayId: 9992,
    awayName: 'NewPlayer2',
    homeScore: null,
    awayScore: null,
    status: 'not_started',
  });
  const analysis = buildFifaMatchAnalysis(target, fixtureHistory);
  assert.equal(analysis.available, false);
  assert.equal(analysis.insufficientData, true);
  assert.equal(analysis.reasonCode, 'INSUFFICIENT_HISTORY');
  assert.equal(analysis.reliabilityTier, 'INSUFFISANTE');
  assert.equal(analysis.probabilities1N2, null);
  assert.equal(analysis.overUnderLines.length, 0);
  assert.equal(analysis.btts, null);
  assert.equal(analysis.exactScoresEstimated.length, 0);
});

await test('summarizeFifaCompetitions aggregates counts and averages accurately', () => {
  const comps = summarizeFifaCompetitions(fixtureHistory);
  assert.equal(comps.length, 2);
  const fcPro = comps.find((c) => c.leagueName === 'FC Pro Open Test Fixture');
  assert.ok(fcPro);
  assert.equal(fcPro.totalMatches, 6);
  assert.equal(fcPro.finishedCount, 6);
  assert.equal(fcPro.matchesWithScores, 6);
  assert.ok(fcPro.avgGoalsPerMatch !== null && fcPro.avgGoalsPerMatch > 0);
  const eCl = comps.find((c) => c.leagueName === 'eChampions League Fixture');
  assert.ok(eCl);
  assert.equal(eCl.totalMatches, 2);
  assert.equal(eCl.upcomingCount, 1);
  assert.equal(eCl.finishedCount, 1);
});

await test('detectFifaScoreUnit flags BO1 1-0/0-1/0-0 as series_wins and blocks fake goals/Over-Under/BTTS', () => {
  const seriesHistory = [
    makeFixtureMatch({ id: 501, homeId: 10, homeName: 'Tekkz', awayId: 20, awayName: 'jafonso', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-11-01T18:00:00Z' }),
    makeFixtureMatch({ id: 502, homeId: 10, homeName: 'Tekkz', awayId: 30, awayName: 'Vejrgang', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-11-02T18:00:00Z' }),
    makeFixtureMatch({ id: 503, homeId: 20, homeName: 'jafonso', awayId: 30, awayName: 'Vejrgang', homeScore: 0, awayScore: 0, drawAllowed: true, beginAt: '2026-11-03T18:00:00Z' }),
    makeFixtureMatch({ id: 504, homeId: 30, homeName: 'Vejrgang', awayId: 10, awayName: 'Tekkz', homeScore: 0, awayScore: 1, drawAllowed: false, beginAt: '2026-11-04T18:00:00Z' }),
    makeFixtureMatch({ id: 505, homeId: 20, homeName: 'jafonso', awayId: 10, awayName: 'Tekkz', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-11-05T18:00:00Z' }),
  ];
  assert.equal(detectFifaScoreUnit(seriesHistory), 'series_wins');
  assert.equal(detectFifaScoreUnit(fixtureHistory), 'goals');

  const targetNoDraw = makeFixtureMatch({
    id: 599, homeId: 10, homeName: 'Tekkz', awayId: 20, awayName: 'jafonso',
    homeScore: null, awayScore: null, status: 'not_started', drawAllowed: false, beginAt: '2026-11-10T18:00:00Z',
  });
  const aNoDraw = buildFifaMatchAnalysis(targetNoDraw, seriesHistory);
  assert.equal(aNoDraw.scoreUnit, 'series_wins');
  assert.equal(aNoDraw.goalsStatsAvailable, false);
  assert.equal(aNoDraw.expectedGoals, null);
  assert.equal(aNoDraw.btts, null);
  assert.equal(aNoDraw.overUnderLines.length, 0);
  assert.equal(aNoDraw.exactScoresEstimated.length, 0);
  assert.equal(aNoDraw.doubleChance?.available, false);
  assert.ok(aNoDraw.eloRatings && aNoDraw.eloRatings.home > aNoDraw.eloRatings.away);
  assert.ok(['JOUABLE', 'PRUDENT', 'TRÈS PRUDENT', 'PASSER'].includes(aNoDraw.recommendation));
  assert.ok(aNoDraw.justifications.length >= 3);

  const targetDraw = { ...targetNoDraw, id: 600, drawAllowed: true };
  const aDraw = buildFifaMatchAnalysis(targetDraw, seriesHistory);
  assert.equal(aDraw.doubleChance?.available, true);
  assert.ok(aDraw.doubleChance?.dc1XPct !== null && aDraw.doubleChance.dc1XPct >= 50);
  assert.equal(aDraw.probabilities1N2?.checkSumPct, 100);
});

await test('buildFifaMatchAnalysis strictly blocks self-leakage and future-match leakage', () => {
  const pastSeries = [
    makeFixtureMatch({ id: 701, homeId: 1, homeName: 'A', awayId: 2, awayName: 'B', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-12-01T18:00:00Z' }),
    makeFixtureMatch({ id: 702, homeId: 1, homeName: 'A', awayId: 3, awayName: 'C', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-12-02T18:00:00Z' }),
    makeFixtureMatch({ id: 703, homeId: 2, homeName: 'B', awayId: 3, awayName: 'C', homeScore: 0, awayScore: 1, drawAllowed: false, beginAt: '2026-12-03T18:00:00Z' }),
    makeFixtureMatch({ id: 704, homeId: 1, homeName: 'A', awayId: 2, awayName: 'B', homeScore: 0, awayScore: 1, drawAllowed: false, beginAt: '2026-12-10T18:00:00Z' }),
    makeFixtureMatch({ id: 705, homeId: 2, homeName: 'B', awayId: 1, awayName: 'A', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-12-20T18:00:00Z' }),
  ];
  // Analyse le match 704 : ni 704 (lui-même) ni 705 (futur) ne doivent entrer dans H2H ou perfs
  const target = pastSeries[3];
  const analysis = buildFifaMatchAnalysis(target, pastSeries);
  assert.equal(analysis.zeroFutureLeakage, true);
  assert.equal(analysis.h2h.totalMatches, 1);
  assert.equal(analysis.h2h.recentMatches[0].id, 701);
  assert.equal(analysis.homePerformance.matchesCount, 2);
  assert.equal(analysis.awayPerformance.matchesCount, 2);
});

await test('deduplicateFifaMatches removes duplicates and runFifaBacktest reports hits + misses cleanly', () => {
  const series = [
    makeFixtureMatch({ id: 801, homeId: 1, homeName: 'A', awayId: 2, awayName: 'B', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-10-01T18:00:00Z' }),
    makeFixtureMatch({ id: 802, homeId: 1, homeName: 'A', awayId: 3, awayName: 'C', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-10-02T18:00:00Z' }),
    makeFixtureMatch({ id: 803, homeId: 2, homeName: 'B', awayId: 3, awayName: 'C', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-10-03T18:00:00Z' }),
    makeFixtureMatch({ id: 804, homeId: 3, homeName: 'C', awayId: 2, awayName: 'B', homeScore: 0, awayScore: 1, drawAllowed: false, beginAt: '2026-10-04T18:00:00Z' }),
    makeFixtureMatch({ id: 805, homeId: 1, homeName: 'A', awayId: 2, awayName: 'B', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-10-05T18:00:00Z' }),
    makeFixtureMatch({ id: 806, homeId: 2, homeName: 'B', awayId: 1, awayName: 'A', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-10-06T18:00:00Z' }),
    makeFixtureMatch({ id: 807, homeId: 1, homeName: 'A', awayId: 3, awayName: 'C', homeScore: 1, awayScore: 0, drawAllowed: false, beginAt: '2026-10-07T18:00:00Z' }),
  ];
  const withDup = [...series, series[0], series[2]];
  assert.equal(deduplicateFifaMatches(withDup).length, 7);

  const bt = runFifaBacktest(withDup);
  assert.equal(bt.available, true);
  assert.equal(bt.scoreUnit, 'series_wins');
  assert.equal(bt.zeroFutureLeakage, true);
  assert.equal(bt.totalUniqueFinished, 7);
  assert.equal(bt.outcomeMarket.hits + bt.outcomeMarket.misses, bt.evaluatedMatches);
  assert.equal(bt.goalsMarkets.available, false);
  assert.ok(bt.outcomeMarket.hitRateCI95Pct !== null);
  assert.ok(bt.outcomeMarket.brierScore !== null);
  assert.ok(bt.byCompetition.length >= 1);
  assert.equal(bt.byRecommendation.length, 4);
});

await test('summarizeFifaCompetitions sets avgGoalsPerMatch and bttsRatePct null on series_wins mode', () => {
  const series = [
    makeFixtureMatch({ id: 951, homeId: 1, homeName: 'A', awayId: 2, awayName: 'B', homeScore: 1, awayScore: 0, drawAllowed: false, leagueName: 'UEFA eEuro Test' }),
    makeFixtureMatch({ id: 952, homeId: 2, homeName: 'B', awayId: 1, awayName: 'A', homeScore: 0, awayScore: 0, drawAllowed: true, leagueName: 'UEFA eEuro Test' }),
  ];
  const comps = summarizeFifaCompetitions(series);
  assert.equal(comps.length, 1);
  assert.equal(comps[0].scoreUnit, 'series_wins');
  assert.equal(comps[0].avgGoalsPerMatch, null);
  assert.equal(comps[0].bttsRatePct, null);
  assert.equal(comps[0].homeWins, 1);
  assert.equal(comps[0].draws, 1);
  assert.equal(comps[0].awayWins, 0);
});

// ================= LIVE HTTP TESTS AGAINST ISOLATED server.ts =================
async function getFreePort() {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address();
      srv.close(() => resolve(addr.port));
    });
    srv.on('error', reject);
  });
}

const port = await getFreePort();
const testOwnerCode = `TEST_OWNER_${crypto.randomBytes(8).toString('hex')}`;
const baseUrl = `http://127.0.0.1:${port}`;
const serverProc = spawn(
  process.platform === 'win32' ? 'npx.cmd' : 'npx',
  ['tsx', 'server.ts'],
  {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      PANDASCORE_TOKEN: '',
      PANDASCORE_API_KEY: '',
      FIFA_ESPORTS_API_KEY: '',
      OWNER_ACCESS_CODE: testOwnerCode,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  },
);

let serverLogs = '';
serverProc.stdout.on('data', (chunk) => { serverLogs += chunk.toString(); });
serverProc.stderr.on('data', (chunk) => { serverLogs += chunk.toString(); });

async function waitForServer(timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${baseUrl}/api/fifa/status`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await delay(300);
  }
  throw new Error(`Test server did not start within ${timeoutMs}ms.\n${serverLogs}`);
}

try {
  await waitForServer();

  await test('GET /api/fifa/status reports UNAVAILABLE honestly without PandaScore key', async () => {
    const res = await fetch(`${baseUrl}/api/fifa/status`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.section, 'FIFA_ESPORTS');
    assert.equal(json.independentFromRealFootball, true);
    assert.equal(json.configured, false);
    assert.equal(json.statusLabel, 'DONNÉES INDISPONIBLES');
    assert.equal(json.access?.isVipUnlocked, false);
    assert.equal(JSON.stringify(json).includes(testOwnerCode), false);
  });

  await test('GET /api/fifa/diagnostic returns API_KEY_MISSING with connected=false and lists the 4 routes', async () => {
    const res = await fetch(`${baseUrl}/api/fifa/diagnostic`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.connected, false);
    assert.equal(json.configured, false);
    assert.equal(json.keyConfigured, false);
    assert.equal(json.errorCode, 'API_KEY_MISSING');
    assert.equal(json.statusLabel, 'DONNÉES INDISPONIBLES');
    assert.equal(json.endpoints?.upcoming, '/api/fifa/matches/upcoming');
    assert.equal(json.endpoints?.running, '/api/fifa/matches/running');
    assert.equal(json.endpoints?.past, '/api/fifa/matches/past');
  });

  await test('GET /api/fifa/matches/upcoming, /running, /past return HTTP 200 with pagination metadata', async () => {
    for (const mode of ['upcoming', 'running', 'past']) {
      const res = await fetch(`${baseUrl}/api/fifa/matches/${mode}?page=2&per_page=10`);
      assert.equal(res.status, 200, `${mode} should return HTTP 200`);
      const json = await res.json();
      assert.equal(json.mode, mode);
      assert.equal(json.page, 2);
      assert.equal(json.perPage, 10);
      assert.equal(json.hasMore, false);
      assert.equal(json.available, false);
      assert.equal(json.reasonCode, 'API_KEY_MISSING');
      assert.deepEqual(json.matches, []);
      assert.equal(json.total, 0);
      assert.equal(json.count, 0);
    }
  });

  await test('GET /api/fifa/matches returns zero fake matches when unconfigured', async () => {
    const res = await fetch(`${baseUrl}/api/fifa/matches?type=all&limit=20`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.available, false);
    assert.equal(json.reasonCode, 'API_KEY_MISSING');
    assert.deepEqual(json.matches, []);
    assert.equal(json.count, 0);
  });

  await test('GET /api/health lists all canonical /api/fifa/* routes', async () => {
    const res = await fetch(`${baseUrl}/api/health`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.ok(Array.isArray(json.routes));
    for (const r of ['/api/fifa/diagnostic', '/api/fifa/matches/upcoming', '/api/fifa/matches/running', '/api/fifa/matches/past']) {
      assert.ok(json.routes.includes(r), `/api/health missing route ${r}`);
    }
  });

  await test('GET /api/fifa/matches/:matchId validates integer IDs (HTTP 400)', async () => {
    const rBad = await fetch(`${baseUrl}/api/fifa/matches/abc`);
    assert.equal(rBad.status, 400);
    const jBad = await rBad.json();
    assert.equal(jBad.error, 'INVALID_FIFA_MATCH_ID');
    const rNeg = await fetch(`${baseUrl}/api/fifa/matches/-5`);
    assert.equal(rNeg.status, 400);
  });

  await test('GET /api/fifa/players, /competitions, /history, /overview return honest empty unavailable payloads', async () => {
    const rPlayers = await fetch(`${baseUrl}/api/fifa/players`);
    const jPlayers = await rPlayers.json();
    assert.equal(jPlayers.available, false);
    assert.deepEqual(jPlayers.players, []);
    assert.deepEqual(jPlayers.teams, []);

    const rComp = await fetch(`${baseUrl}/api/fifa/competitions`);
    const jComp = await rComp.json();
    assert.equal(jComp.available, false);
    assert.deepEqual(jComp.competitions, []);

    const rHist = await fetch(`${baseUrl}/api/fifa/history`);
    const jHist = await rHist.json();
    assert.equal(jHist.available, false);
    assert.deepEqual(jHist.results, []);
    assert.deepEqual(jHist.performances, []);

    const rOver = await fetch(`${baseUrl}/api/fifa/overview`);
    const jOver = await rOver.json();
    assert.equal(jOver.available, false);
    assert.equal(jOver.independentFromRealFootball, true);
    assert.deepEqual(jOver.matches, []);
    assert.equal(jOver.access?.isVipUnlocked, false);
  });

  await test('Owner ARON73 Bearer token unlocks VIP access on /api/fifa/status and /overview without leaking secret', async () => {
    const authRes = await fetch(`${baseUrl}/api/owner/access`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: testOwnerCode }),
    });
    assert.equal(authRes.status, 200);
    const authJson = await authRes.json();
    const token = authJson.token || authJson.accessToken || authJson.ownerToken || authJson.sessionToken;
    assert.ok(token, `Expected owner session token in /api/owner/access response, got keys: ${Object.keys(authJson).join(',')}`);

    const statusRes = await fetch(`${baseUrl}/api/fifa/status`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const statusJson = await statusRes.json();
    assert.equal(statusJson.access?.isOwner, true);
    assert.equal(statusJson.access?.isVipUnlocked, true);
    assert.equal(statusJson.access?.freeForOwner, true);
    assert.equal(JSON.stringify(statusJson).includes(testOwnerCode), false);
    assert.equal(JSON.stringify(statusJson).includes(token), false);

    const overviewRes = await fetch(`${baseUrl}/api/fifa/overview`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const overviewJson = await overviewRes.json();
    assert.equal(overviewJson.access?.isOwner, true);
    assert.equal(overviewJson.access?.isVipUnlocked, true);
    assert.equal(JSON.stringify(overviewJson).includes(testOwnerCode), false);
  });
} finally {
  serverProc.kill('SIGKILL');
  serverProc.unref();
}

console.log(`\nFIFA ESPORTS Verification Summary: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
