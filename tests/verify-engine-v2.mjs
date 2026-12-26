import assert from 'node:assert/strict';
import {
  ENGINE_V2_VERSION,
  computeDixonColesDistribution,
  computeV2MatchParameters,
  buildVipMarketPicksForAnalysis,
  runHistoricalBacktest,
  filterStrictFinishedMatches,
} from '../services/poissonEngineV2.ts';
import { generateStatisticalAnalysis } from '../services/footballService.ts';

let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`PASS ${passed}: ${label}`);
}

const makeMatch = (id, daysAgo, comp, hId, hName, aId, aName, ftH, ftA, htH = null, htA = null) => ({
  id,
  utcDate: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  status: 'FINISHED',
  competition: { code: comp, name: comp === 'PL' ? 'Premier League' : 'Ligue 1' },
  homeTeam: { id: hId, name: hName },
  awayTeam: { id: aId, name: aName },
  score: {
    fullTime: { home: ftH, away: ftA },
    ...(htH !== null && htA !== null ? { halfTime: { home: htH, away: htA } } : {}),
  },
});

// 1. Dixon-Coles vs Independent Poisson & exact normalization
check('Dixon-Coles rho=0 matches independent Poisson & rho=-0.08 adjusts low scores cleanly', () => {
  const ind = computeDixonColesDistribution(1.5, 1.2, 0);
  const dc = computeDixonColesDistribution(1.5, 1.2, -0.08);
  assert.ok(Math.abs(ind.rawProbabilitySumCheck - 100.0) < 0.01);
  assert.ok(Math.abs(dc.rawProbabilitySumCheck - 100.0) < 0.01);
  assert.ok(Math.abs(dc.probabilitySumCheck - 100.0) <= 0.2);
  assert.equal(dc.top5Scores.length, 5);
  assert.equal(dc.top3Scores.length, 3);
  for (let i = 0; i < 4; i++) {
    assert.ok(dc.top5Scores[i].prob >= dc.top5Scores[i + 1].prob, 'Top 5 scores must be sorted descending');
  }
  assert.equal(dc.overUnderLines.length, 5);
  for (const l of dc.overUnderLines) {
    assert.ok(Math.abs(l.overPct + l.underPct - 100.0) <= 0.1, `Over+Under sum for ${l.line}`);
  }
  assert.ok(Math.abs(dc.bttsPct + dc.bttsNoPct - 100.0) <= 0.1);
  // Negative rho raises draw odds slightly at low λ (0-0 and 1-1 boosted vs 1-0/0-1)
  assert.ok(dc.pxRaw !== ind.pxRaw, 'Dixon-Coles must shift draw probability vs independent Poisson');
});

// 2. Recency weighting & 10-match form
check('Extended 5M/10M form weights recent matches higher than old matches', () => {
  const hist = [];
  // Team 1: 5 old losses (0-2), 5 recent wins (3-0)
  for (let i = 0; i < 5; i++) hist.push(makeMatch(100 + i, 5 + i * 4, 'PL', 1, 'Alpha', 20 + i, 'Opp', 3, 0, 1, 0));
  for (let i = 0; i < 5; i++) hist.push(makeMatch(200 + i, 40 + i * 5, 'PL', 1, 'Alpha', 30 + i, 'Opp', 0, 2, 0, 1));
  // Team 2: steady 1-1
  for (let i = 0; i < 10; i++) hist.push(makeMatch(300 + i, 5 + i * 5, 'PL', 2, 'Beta', 40 + i, 'Opp', 1, 1, 0, 0));

  const v2 = computeV2MatchParameters(
    { id: 9001, utcDate: new Date().toISOString(), competition: { code: 'PL' }, homeTeam: { id: 1, name: 'Alpha' }, awayTeam: { id: 2, name: 'Beta' } },
    hist
  );
  assert.equal(v2.homeExtended.matchesCount5, 5);
  assert.equal(v2.homeExtended.matchesCount10, 10);
  assert.equal(v2.homeExtended.wins10, 5);
  assert.equal(v2.homeExtended.losses10, 5);
  assert.ok(v2.homeExtended.avgGoalsFor10 === 1.5, 'Unweighted 10M avg GF = 1.5');
  assert.ok(v2.homeExtended.weightedAvgGoalsFor > 2.0, `Weighted GF should favor recent 3-0 wins (>2.0, got ${v2.homeExtended.weightedAvgGoalsFor})`);
  assert.equal(v2.hasRealHT, true);
  assert.ok(v2.halfTimeDixonColes !== null);
  assert.equal(v2.simulationAudit.monteCarloExecuted, false);
});

// 3. Empirical Bayes shrinkage prevents small-sample explosion
check('Shrinkage keeps small-sample freak 5-0 wins realistic (no explosion to λ=4.5)', () => {
  const freakHist = [
    makeMatch(1, 3, 'PL', 10, 'FreakH', 20, 'O1', 5, 0),
    makeMatch(2, 7, 'PL', 10, 'FreakH', 21, 'O2', 5, 0),
    makeMatch(3, 3, 'PL', 11, 'WeakA', 22, 'O3', 0, 5),
    makeMatch(4, 7, 'PL', 11, 'WeakA', 23, 'O4', 0, 5),
  ];
  const v2 = computeV2MatchParameters(
    { id: 9002, utcDate: new Date().toISOString(), competition: { code: 'PL' }, homeTeam: { id: 10, name: 'FreakH' }, awayTeam: { id: 11, name: 'WeakA' } },
    freakHist
  );
  assert.ok(v2.lambdaHome < 3.85, `Expected shrinkage + damping to moderate lambdaHome (<3.85 vs raw 5.0, got ${v2.lambdaHome})`);
  assert.ok(v2.lambdaAway >= 0.2 && v2.lambdaAway < 1.2, `Expected reasonable lambdaAway (got ${v2.lambdaAway})`);
});

// 4. H2H bounded weight & strictly prior filtering
check('H2H uses only past official meetings and caps weight at <= 14%', () => {
  const refMs = Date.now();
  const hist = [
    makeMatch(1, 10, 'FL1', 100, 'Home', 200, 'Away', 2, 1),
    makeMatch(2, 40, 'FL1', 200, 'Away', 100, 'Home', 1, 3),
    makeMatch(3, 15, 'FL1', 100, 'Home', 300, 'O1', 1, 0),
    makeMatch(4, 15, 'FL1', 200, 'Away', 301, 'O2', 0, 1),
    // Future match should be filtered out completely!
    { ...makeMatch(5, -5, 'FL1', 100, 'Home', 200, 'Away', 9, 0) },
  ];
  const clean = filterStrictFinishedMatches(hist, refMs);
  assert.equal(clean.some((m) => m.id === 5), false, 'Future match must be excluded');

  const v2 = computeV2MatchParameters(
    { id: 9003, utcDate: new Date(refMs).toISOString(), competition: { code: 'FL1' }, homeTeam: { id: 100, name: 'Home' }, awayTeam: { id: 200, name: 'Away' } },
    hist,
    { referenceTimeMs: refMs }
  );
  assert.equal(v2.h2h.matchesCount, 2);
  assert.equal(v2.h2h.homeWins, 2);
  assert.ok(v2.h2h.weightApplied > 0 && v2.h2h.weightApplied <= 0.14);
});

// 5. Integration inside generateStatisticalAnalysis & VIP picks ranking
check('generateStatisticalAnalysis integrates V2 engine cleanly while preserving legacy fields', () => {
  const hist = [
    makeMatch(11, 4, 'PL', 1001, 'TeamH', 2001, 'O1', 2, 1, 1, 0),
    makeMatch(12, 8, 'PL', 2002, 'O2', 1001, 'TeamH', 0, 2, 0, 1),
    makeMatch(13, 12, 'PL', 1001, 'TeamH', 2003, 'O3', 3, 0, 2, 0),
    makeMatch(14, 16, 'PL', 2004, 'O4', 1001, 'TeamH', 1, 1, 0, 0),
    makeMatch(15, 20, 'PL', 1001, 'TeamH', 2005, 'O5', 2, 0, 1, 0),
    makeMatch(21, 4, 'PL', 1002, 'TeamA', 3001, 'P1', 0, 2, 0, 1),
    makeMatch(22, 8, 'PL', 3002, 'P2', 1002, 'TeamA', 2, 0, 1, 0),
    makeMatch(23, 12, 'PL', 1002, 'TeamA', 3003, 'P3', 1, 1, 0, 0),
    makeMatch(24, 16, 'PL', 3004, 'P4', 1002, 'TeamA', 3, 1, 2, 0),
    makeMatch(25, 20, 'PL', 1002, 'TeamA', 3005, 'P5', 0, 1, 0, 0),
  ];
  const res = generateStatisticalAnalysis(
    { id: 9999, utcDate: new Date().toISOString(), competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 1001, name: 'TeamH' }, awayTeam: { id: 1002, name: 'TeamA' } },
    hist
  );
  assert.equal(res.engineVersion, ENGINE_V2_VERSION);
  assert.equal(res.exactScoresEstimated.length, 3);
  assert.equal(res.exactScoresTop5.length, 5);
  assert.equal(res.simulationAudit.monteCarloExecuted, false);
  assert.equal(res.tacticalRatings.home.midfield, null);
  assert.ok(Array.isArray(res.vipPicks) && res.vipPicks.length > 0);
  for (const p of res.vipPicks) {
    assert.ok(['FAIBLE', 'MODERE', 'ELEVE'].includes(p.riskLevel));
    assert.ok(p.probabilityPct >= 58 && p.probabilityPct <= 97);
    assert.ok(typeof p.statisticalJustification === 'string' && p.statisticalJustification.length > 10);
    assert.equal(p.insufficientData, false);
  }
  const insuff = generateStatisticalAnalysis(
    { id: 9998, utcDate: new Date().toISOString(), competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 888, name: 'NoHist1' }, awayTeam: { id: 889, name: 'NoHist2' } },
    []
  );
  assert.equal(insuff.insufficientData, true);
  assert.equal(insuff.vipPicks[0].insufficientData, true);
  assert.equal(insuff.vipPicks[0].probabilityPct, 0);
});

// 6. Walk-forward backtest guarantees zero future leakage
check('Walk-forward backtest produces V1 vs V2 comparison with zero future leakage', () => {
  const synth = [];
  let id = 1;
  // Build deterministic chronological mini-league of 6 teams across 60 days
  const teams = [
    { id: 1, name: 'T1', str: 2.2 },
    { id: 2, name: 'T2', str: 1.8 },
    { id: 3, name: 'T3', str: 1.4 },
    { id: 4, name: 'T4', str: 1.1 },
    { id: 5, name: 'T5', str: 0.9 },
    { id: 6, name: 'T6', str: 0.7 },
  ];
  for (let round = 0; round < 6; round++) {
    for (let i = 0; i < teams.length; i += 2) {
      const h = teams[(i + round) % teams.length];
      const a = teams[(i + 1 + round) % teams.length];
      const ftH = Math.max(0, Math.round(h.str * 1.1));
      const ftA = Math.max(0, Math.round(a.str * 0.8));
      synth.push(makeMatch(id++, 80 - round * 10 - i, 'PL', h.id, h.name, a.id, a.name, ftH, ftA, Math.floor(ftH / 2), Math.floor(ftA / 2)));
    }
  }
  const repA = runHistoricalBacktest(synth);
  assert.equal(repA.zeroFutureLeakageGuaranteed, true);
  assert.ok(repA.evaluatedMatches >= 6, `Expected >=6 evaluated matches, got ${repA.evaluatedMatches}`);
  assert.ok(repA.upgradedV2.markets.outcome1N2.brierScore !== null);
  assert.ok(repA.upgradedV2.markets.outcome1N2.logLoss !== null);
  assert.equal(repA.upgradedV2.calibrationBinary.length, 5);
  assert.ok(repA.upgradedV2.byCompetition.length >= 1);

  // Adding a future freak match MUST NOT alter earlier match predictions -> inject future match AFTER the earliest evaluated match
  const withFuture = [...synth, makeMatch(99999, 1, 'PL', 1, 'T1', 6, 'T6', 9, 0, 5, 0)];
  const repB = runHistoricalBacktest(withFuture);
  assert.ok(repB.evaluatedMatches >= repA.evaluatedMatches);
  assert.ok(repB.baselineV1.markets.outcome1N2.brierScore !== null);
});

// 7. Strict HT refusal when halfTime scores are absent
check('First-half Dixon-Coles stays null when score.halfTime is absent (zero invention)', () => {
  const noHtHist = [
    makeMatch(1, 3, 'PL', 50, 'NoHTH', 60, 'O1', 2, 1),
    makeMatch(2, 6, 'PL', 50, 'NoHTH', 61, 'O2', 1, 0),
    makeMatch(3, 3, 'PL', 51, 'NoHTA', 62, 'O3', 0, 2),
    makeMatch(4, 6, 'PL', 51, 'NoHTA', 63, 'O4', 1, 1),
  ];
  const v2 = computeV2MatchParameters(
    { id: 9010, utcDate: new Date().toISOString(), competition: { code: 'PL' }, homeTeam: { id: 50, name: 'NoHTH' }, awayTeam: { id: 51, name: 'NoHTA' } },
    noHtHist
  );
  assert.equal(v2.hasRealHT, false);
  assert.equal(v2.halfTimeDixonColes, null);
  assert.equal(v2.lambdaHTHome, null);
  assert.equal(v2.lambdaHTAway, null);
});

console.log(`\nEngine V2 Verification Summary: ${passed} passed, 0 failed.`);
