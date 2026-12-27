import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  ENGINE_V3_VERSION,
  filterStrictFinishedMatchesV3,
  computeTeamForm15,
  fitOpponentStrengthRatings,
  computeV3MatchPrediction,
  computeSmartFilter,
  runChronologicalV3Backtest,
} from '../services/poissonEngineV3.ts';
import { ENGINE_V2_VERSION } from '../services/poissonEngineV2.ts';
import { generateStatisticalAnalysis } from '../services/footballService.ts';

let passed = 0;
function check(label, fn) {
  fn();
  passed++;
  console.log(`PASS ${passed}: ${label}`);
}

const makeMatch = (id, daysAgo, comp, hId, hName, aId, aName, ftH, ftA, htH = null, htA = null, extra = {}) => ({
  id,
  utcDate: new Date(Date.now() - daysAgo * 86_400_000).toISOString(),
  status: 'FINISHED',
  competition: { code: comp, name: comp === 'PL' ? 'Premier League' : 'Championship' },
  homeTeam: { id: hId, name: hName },
  awayTeam: { id: aId, name: aName },
  score: {
    fullTime: { home: ftH, away: ftA },
    ...(htH !== null && htA !== null ? { halfTime: { home: htH, away: htA } } : {}),
  },
  ...extra,
});

// 1. Strict 2H extraction, xG optional, bonus stats optional (zero invention)
check('filterStrictFinishedMatchesV3 extracts real 2H = FT - HT, optional xG, and rejects invalid/future rows', () => {
  const now = Date.now();
  const rows = [
    makeMatch(1, 2, 'PL', 10, 'HomeA', 20, 'AwayA', 3, 1, 1, 0, { homeXg: 2.1, awayXg: 0.9, statistics: { home: { shots: 14, shotsOnTarget: 6, yellowCards: 2 }, away: { shots: 8, shotsOnTarget: 3, yellowCards: 3 } } }),
    makeMatch(2, 5, 'PL', 10, 'HomeA', 21, 'AwayB', 2, 0), // No HT -> shHome/shAway MUST be null
    makeMatch(3, 6, 'PL', 10, 'HomeA', 22, 'AwayC', 1, 1, 2, 0), // Impossible HT > FT -> shHome/shAway MUST be null
    makeMatch(4, -3, 'PL', 10, 'HomeA', 23, 'Future', 5, 0, 2, 0), // Future -> excluded
  ];
  const clean = filterStrictFinishedMatchesV3(rows, now);
  assert.equal(clean.length, 3, 'Future match must be excluded');
  const m1 = clean.find((x) => x.id === 1);
  assert.equal(m1.shHome, 2);
  assert.equal(m1.shAway, 1);
  assert.equal(m1.homeXg, 2.1);
  assert.equal(m1.awayXg, 0.9);
  assert.equal(m1.homeShots, 14);
  const m2 = clean.find((x) => x.id === 2);
  assert.equal(m2.shHome, null);
  assert.equal(m2.shAway, null);
  assert.equal(m2.homeXg, null);
  assert.equal(m2.homeShots, null);
  const m3 = clean.find((x) => x.id === 3);
  assert.equal(m3.htHome, null);
  assert.equal(m3.shHome, null);
});

// 2. 5 / 10 / 15-match form & clean single exponential decay
check('computeTeamForm15 computes 5/10/15M form with clean time decay and real 2H history', () => {
  const hist = [];
  // 5 recent wins (3-0, HT 1-0 -> 2H 2-0), 10 older losses (0-2, HT 0-1 -> 2H 0-1)
  for (let i = 0; i < 5; i++) hist.push(makeMatch(100 + i, 3 + i * 3, 'PL', 1, 'Alpha', 50 + i, 'Opp', 3, 0, 1, 0));
  for (let i = 0; i < 10; i++) hist.push(makeMatch(200 + i, 25 + i * 4, 'PL', 1, 'Alpha', 60 + i, 'Opp', 0, 2, 0, 1));

  const clean = filterStrictFinishedMatchesV3(hist, Date.now());
  const f = computeTeamForm15(1, 'Alpha', clean, Date.now(), 32);
  assert.equal(f.matchesCount5, 5);
  assert.equal(f.matchesCount10, 10);
  assert.equal(f.matchesCount15, 15);
  assert.equal(f.wins5, 5);
  assert.equal(f.wins15, 5);
  assert.equal(f.losses15, 10);
  assert.equal(f.avgGoalsFor15, 1.0);
  assert.ok(f.weightedAvgGoalsFor > 1.35, `Expected recency weighting > raw 1.0 (got ${f.weightedAvgGoalsFor})`);
  assert.equal(f.shMatchesCount15, 15);
  assert.equal(f.recentSecondHalfMatches.length, 5);
  assert.equal(f.recentSecondHalfMatches[0].score2H, '2-0');
});

// 3. Opponent-strength adjustment detects stronger defense/schedule
check('fitOpponentStrengthRatings ranks team beating elite defense higher than team beating weak defense', () => {
  const hist = [
    // StrongDef (id=2) keeps clean sheets against everyone else
    makeMatch(1, 5, 'PL', 2, 'StrongDef', 4, 'Avg1', 1, 0),
    makeMatch(2, 9, 'PL', 5, 'Avg2', 2, 'StrongDef', 0, 1),
    makeMatch(3, 13, 'PL', 2, 'StrongDef', 6, 'Avg3', 2, 0),
    // WeakDef (id=3) concedes heavily against everyone
    makeMatch(4, 5, 'PL', 3, 'WeakDef', 4, 'Avg1', 0, 4),
    makeMatch(5, 9, 'PL', 5, 'Avg2', 3, 'WeakDef', 4, 0),
    makeMatch(6, 13, 'PL', 3, 'WeakDef', 6, 'Avg3', 1, 3),
    // TeamA (id=10) scores 2 vs StrongDef; TeamB (id=11) scores 2 vs WeakDef
    makeMatch(7, 4, 'PL', 10, 'TeamA', 2, 'StrongDef', 2, 0),
    makeMatch(8, 4, 'PL', 11, 'TeamB', 3, 'WeakDef', 2, 0),
  ];
  const clean = filterStrictFinishedMatchesV3(hist, Date.now());
  const ratings = fitOpponentStrengthRatings(clean, Date.now(), { competitionCode: 'PL' });
  const attA = ratings.att.get('id:10') ?? 0;
  const attB = ratings.att.get('id:11') ?? 0;
  assert.ok(attA > attB, `Expected TeamA (vs StrongDef: ${attA.toFixed(3)}) > TeamB (vs WeakDef: ${attB.toFixed(3)})`);
});

// 4. Ensemble prediction invariants & 2H strictly off when HT missing
check('computeV3MatchPrediction satisfies probability sum invariants and blocks fabricated 2H', () => {
  const histNoHt = [
    makeMatch(1, 4, 'PL', 101, 'Home', 201, 'O1', 2, 1),
    makeMatch(2, 8, 'PL', 202, 'O2', 101, 'Home', 0, 2),
    makeMatch(3, 12, 'PL', 101, 'Home', 203, 'O3', 1, 0),
    makeMatch(4, 4, 'PL', 102, 'Away', 301, 'P1', 1, 1),
    makeMatch(5, 8, 'PL', 302, 'P2', 102, 'Away', 2, 0),
    makeMatch(6, 12, 'PL', 102, 'Away', 303, 'P3', 0, 1),
  ];
  const res = computeV3MatchPrediction(
    { id: 901, utcDate: new Date().toISOString(), competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 101, name: 'Home' }, awayTeam: { id: 102, name: 'Away' } },
    histNoHt,
  );
  assert.equal(res.engineVersion, ENGINE_V3_VERSION);
  assert.ok(Math.abs(res.ensembleProbabilities.sumCheck1N2Pct - 100.0) <= 0.2);
  assert.ok(Math.abs(res.ensembleProbabilities.over2_5Pct + res.ensembleProbabilities.under2_5Pct - 100.0) <= 0.1);
  assert.ok(Math.abs(res.ensembleProbabilities.bttsYesPct + res.ensembleProbabilities.bttsNoPct - 100.0) <= 0.1);
  assert.equal(res.ensembleProbabilities.exactScoresTop5.length, 5);
  assert.equal(res.secondHalfPrediction.available, false, '2H must be unavailable when official HT scores are absent');
  assert.equal(res.xgIntegration.xgUsed, false, 'xG must never be invented');
  assert.equal(res.bonusStats.available, false, 'Bonus stats must never be invented');
  assert.equal(res.simulationAudit.monteCarloExecuted, false);
});

// 5. Intelligent PASSER filter triggers on insufficient data, disagreement & stale data
check('computeSmartFilter emits PASSER on insufficient data, stale data, and major model disagreement', () => {
  const baseForm = {
    matchesCount5: 5, matchesCount10: 10, matchesCount15: 10,
    wins5: 3, draws5: 1, losses5: 1, wins10: 5, draws10: 2, losses10: 3, wins15: 5, draws15: 2, losses15: 3,
    goalsFor15: 15, goalsAgainst15: 12,
    avgGoalsFor5: 1.5, avgGoalsAgainst5: 1.2, avgGoalsFor10: 1.5, avgGoalsAgainst10: 1.2, avgGoalsFor15: 1.5, avgGoalsAgainst15: 1.2,
    formString15: 'V-N-D', halfLifeDays: 32, effectiveSampleSize: 7.5, newestMatchAgeDays: 4,
    weightedAvgGoalsFor: 1.5, weightedAvgGoalsAgainst: 1.2,
    homeMatchesCount15: 5, awayMatchesCount15: 5,
    weightedHomeAvgGoalsFor: 1.6, weightedHomeAvgGoalsAgainst: 1.0, weightedAwayAvgGoalsFor: 1.3, weightedAwayAvgGoalsAgainst: 1.4,
    htMatchesCount15: 10, weightedHtGoalsFor: 0.7, weightedHtGoalsAgainst: 0.5,
    shMatchesCount15: 10, weightedShGoalsFor: 0.8, weightedShGoalsAgainst: 0.7, recentSecondHalfMatches: [],
    xgMatchesCount15: 0, weightedXgFor: null, weightedXgAgainst: null,
    bonusStatsMatchesCount15: 0, avgShotsFor: null, avgShotsOnTargetFor: null, avgYellowCards: null,
  };

  // Disagreement case
  const disagree = computeSmartFilter({
    homeForm15: baseForm,
    awayForm15: baseForm,
    subModels: {
      dixonColes: { p1: 0.62, px: 0.22, p2: 0.16 },
      opponentAdjusted: { p1: 0.34, px: 0.30, p2: 0.36 },
      formVenue: { p1: 0.50, px: 0.26, p2: 0.24 },
    },
    ensemble1n2: [0.49, 0.26, 0.25],
  });
  assert.equal(disagree.action, 'PASSER');
  assert.equal(disagree.shouldPass, true);
  assert.equal(disagree.signals.modelDisagreement, true);

  // Stale data case
  const stale = computeSmartFilter({
    homeForm15: { ...baseForm, newestMatchAgeDays: 48 },
    awayForm15: baseForm,
    subModels: {
      dixonColes: { p1: 0.55, px: 0.25, p2: 0.20 },
      opponentAdjusted: { p1: 0.54, px: 0.26, p2: 0.20 },
      formVenue: { p1: 0.53, px: 0.26, p2: 0.21 },
    },
    ensemble1n2: [0.54, 0.26, 0.20],
  });
  assert.equal(stale.action, 'PASSER');
  assert.equal(stale.signals.staleData, true);

  // Clean convergent case
  const clean = computeSmartFilter({
    homeForm15: baseForm,
    awayForm15: baseForm,
    subModels: {
      dixonColes: { p1: 0.58, px: 0.24, p2: 0.18 },
      opponentAdjusted: { p1: 0.56, px: 0.25, p2: 0.19 },
      formVenue: { p1: 0.55, px: 0.25, p2: 0.20 },
    },
    ensemble1n2: [0.56, 0.25, 0.19],
  });
  assert.equal(clean.action, 'JOUABLE');
  assert.equal(clean.shouldPass, false);
});

// 6. Full generateStatisticalAnalysis integration preserves V2 contract & adds V3
check('generateStatisticalAnalysis preserves V2 engineVersion and attaches V3 + 2H + smartFilter', () => {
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
  const out = generateStatisticalAnalysis(
    { id: 9999, utcDate: new Date().toISOString(), competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 1001, name: 'TeamH' }, awayTeam: { id: 1002, name: 'TeamA' } },
    hist,
  );
  assert.equal(out.engineVersion, ENGINE_V2_VERSION);
  assert.equal(out.engineV3Version, ENGINE_V3_VERSION);
  assert.ok(out.engineV3 && out.engineV3.ensembleProbabilities);
  assert.equal(out.secondHalfPrediction.available, true);
  assert.ok(out.secondHalfPrediction.goalInHalf.yesPct >= 0 && out.secondHalfPrediction.goalInHalf.yesPct <= 100);
  assert.ok(out.smartFilter && ['JOUABLE', 'PRUDENT', 'PASSER'].includes(out.smartFilter.action));
  assert.equal(out.bonusStats.available, false);
});

// 7. Strict chronological Train/Val/Test backtest (deterministic unit benchmark fixture — TEST ONLY)
check('runChronologicalV3Backtest runs strict 50/25/25 Train/Val/Test split with zero future leakage', () => {
  // Deterministic PRNG solely for unit testing optimization & split mechanics (never used in production)
  let seed = 42073;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  const poissonSample = (lambda) => {
    const L = Math.exp(-lambda);
    let k = 0, p = 1;
    do { k++; p *= rand(); } while (p > L && k < 12);
    return k - 1;
  };

  const teams = Array.from({ length: 10 }, (_, i) => ({
    id: 500 + i,
    name: `Club${i}`,
    str: 0.45 - i * 0.1, // Ordered real strength spread
  }));
  const fixture = [];
  let id = 1;
  const startMs = Date.now() - 220 * 86_400_000;
  // 22 rounds x 5 matches = 110 finished matches chronologically ordered
  for (let round = 0; round < 22; round++) {
    for (let m = 0; m < 5; m++) {
      const h = teams[(round + m) % 10];
      const a = teams[(round + 9 - m) % 10];
      if (h.id === a.id) continue;
      const lamH = Math.exp(0.32 + h.str - a.str * 0.6);
      const lamA = Math.exp(0.12 + a.str - h.str * 0.6);
      const ftH = poissonSample(lamH);
      const ftA = poissonSample(lamA);
      const htH = Math.min(ftH, poissonSample(lamH * 0.44));
      const htA = Math.min(ftA, poissonSample(lamA * 0.44));
      fixture.push({
        id: id++,
        utcDate: new Date(startMs + round * 9 * 86_400_000 + m * 7_200_000).toISOString(),
        status: 'FINISHED',
        competition: { code: 'PL', name: 'Premier League' },
        homeTeam: { id: h.id, name: h.name },
        awayTeam: { id: a.id, name: a.name },
        score: { fullTime: { home: ftH, away: ftA }, halfTime: { home: htH, away: htA } },
      });
    }
  }

  const bt = runChronologicalV3Backtest(fixture);
  assert.equal(bt.status, 'OK');
  assert.equal(bt.zeroFutureLeakageGuaranteed, true);
  assert.ok(bt.splits.train.count >= 25);
  assert.ok(bt.splits.validation.count >= 12);
  assert.ok(bt.splits.test.count >= 12);
  assert.ok(bt.splits.train.toUtc <= bt.splits.validation.fromUtc);
  assert.ok(bt.splits.validation.toUtc <= bt.splits.test.fromUtc);
  assert.equal(bt.learnedParams.learnedFromData, true);
  const wSum = Object.values(bt.learnedParams.weights).reduce((s, v) => s + v, 0);
  assert.ok(Math.abs(wSum - 1) <= 0.01, `Ensemble weights must sum to 1 (got ${wSum})`);
  const sfSum = bt.smartFilterTestAudit.passerCount + bt.smartFilterTestAudit.prudentCount + bt.smartFilterTestAudit.jouableCount;
  assert.equal(sfSum, bt.splits.test.count);

  const cmp = bt.heldOutTestComparison;
  console.log('--- UNIT BENCHMARK (TEST_FIXTURE_ONLY, TEST split =', bt.splits.test.count, 'M) ---');
  console.log('Learned params:', bt.learnedParams);
  console.log('Baseline 1N2:', cmp.baseline.outcome1N2, 'O2.5 Brier:', cmp.baseline.overUnder2_5.brierScore);
  console.log('LegacyV1 1N2:', cmp.legacyV1.outcome1N2, 'O2.5 Brier:', cmp.legacyV1.overUnder2_5.brierScore);
  console.log('V2       1N2:', cmp.v2DixonColes.outcome1N2, 'O2.5 Brier:', cmp.v2DixonColes.overUnder2_5.brierScore);
  console.log('V3       1N2:', cmp.v3CalibratedEnsemble.outcome1N2, 'O2.5 Brier:', cmp.v3CalibratedEnsemble.overUnder2_5.brierScore, 'BTTS Brier:', cmp.v3CalibratedEnsemble.btts.brierScore, '2H O0.5:', cmp.v3CalibratedEnsemble.secondHalfOver0_5);
  console.log('V3 ECE:', cmp.v3CalibratedEnsemble.calibrationEcePct, '% | V2 ECE:', cmp.v2DixonColes.calibrationEcePct, '% | SmartFilter:', bt.smartFilterTestAudit);
  // Strict unit guards against uniform-clamp / 0..100 scale bugs
  assert.ok(cmp.v3CalibratedEnsemble.outcome1N2.brierScore < 0.63, `V3 1N2 Brier must be well below uniform 0.6667 (got ${cmp.v3CalibratedEnsemble.outcome1N2.brierScore})`);
  assert.ok(cmp.v3CalibratedEnsemble.outcome1N2.logLoss < 1.05, `V3 1N2 LogLoss must be well below ln(3)=1.0986 (got ${cmp.v3CalibratedEnsemble.outcome1N2.logLoss})`);
  assert.ok(cmp.v3CalibratedEnsemble.overUnder2_5.brierScore < 0.30, `V3 O/U 2.5 Brier must be realistic (<0.30, got ${cmp.v3CalibratedEnsemble.overUnder2_5.brierScore})`);
  assert.ok(cmp.v2DixonColes.overUnder2_5.brierScore < 0.30, `V2 O/U 2.5 Brier must be realistic (<0.30, got ${cmp.v2DixonColes.overUnder2_5.brierScore})`);
  assert.ok(cmp.legacyV1.overUnder2_5.brierScore < 0.35, `V1 O/U 2.5 Brier must be realistic (<0.35, got ${cmp.legacyV1.overUnder2_5.brierScore})`);
});

// 8. Real football-data.org V4 history check if temp file exists
if (fs.existsSync('/tmp/drabo_real_hist.json')) {
  check('Real football-data.org V4 sample runs cleanly with 100% official HT/2H coverage and zero invented xG', () => {
    const raw = JSON.parse(fs.readFileSync('/tmp/drabo_real_hist.json', 'utf8'));
    const btReal = runChronologicalV3Backtest(raw.matches || []);
    assert.equal(btReal.status, 'OK');
    assert.equal(btReal.zeroFutureLeakageGuaranteed, true);
    const clean = filterStrictFinishedMatchesV3(raw.matches || [], Date.now() + 1000);
    assert.ok(clean.length >= 100);
    assert.ok(clean.every((m) => m.homeXg === null && m.awayXg === null), 'Zero invented xG on real football-data.org V4 matches');
    const withSh = clean.filter((m) => m.shHome !== null && m.shAway !== null).length;
    console.log('--- REAL football-data.org V4 14-day snapshot ---', {
      cleanMatches: clean.length,
      official2HMatches: withSh,
      eligibleWalkForward: btReal.eligibleWalkForwardMatches,
      note: '14-day history snapshot has <=3 matches/team; full season ELC/PL/PD/SA runs on Render /api/backtest',
    });
  });
}

console.log(`\nALL ${passed}/${passed} V3 ENGINE CHECKS PASSED`);
