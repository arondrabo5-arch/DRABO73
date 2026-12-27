import assert from 'node:assert/strict';
import {
  ENGINE_V4_VERSION,
  computeTeamEmpiricalRatesV4,
  computeLeagueEmpiricalRatesV4,
  computeConfidenceTierV4,
  computeV4MatchPrediction,
  buildVipMarketPicksV4,
  runChronologicalV4Backtest,
} from '../services/poissonEngineV4.ts';
import { filterStrictFinishedMatchesV3 } from '../services/poissonEngineV3.ts';
import { ENGINE_V2_VERSION } from '../services/poissonEngineV2.ts';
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
  competition: { code: comp, name: comp === 'PL' ? 'Premier League' : 'Championship' },
  homeTeam: { id: hId, name: hName },
  awayTeam: { id: aId, name: aName },
  score: {
    fullTime: { home: ftH, away: ftA },
    ...(htH !== null && htA !== null ? { halfTime: { home: htH, away: htA } } : {}),
  },
});

// 1. Empirical team profile (scored/conceded/clean sheet/BTTS/trend/HT/2H)
check('computeTeamEmpiricalRatesV4 computes real scoring, clean sheet, BTTS, O/U, 1H/2H rates and form trend', () => {
  const hist = [];
  // 5 recent wins (2-1, HT 1-0) -> BTTS=1, O2.5=1, scored=1, 3pts
  for (let i = 0; i < 5; i++) hist.push(makeMatch(10 + i, 2 + i * 3, 'PL', 1, 'Alpha', 20 + i, 'O', 2, 1, 1, 0));
  // 5 older losses (0-1, HT 0-0) -> BTTS=0, O2.5=0, scored=0, cleanSheet=0, 0pts
  for (let i = 0; i < 5; i++) hist.push(makeMatch(30 + i, 25 + i * 4, 'PL', 30 + i, 'O', 1, 'Alpha', 1, 0, 0, 0));

  const clean = filterStrictFinishedMatchesV3(hist, Date.now());
  const emp = computeTeamEmpiricalRatesV4(1, 'Alpha', 'HOME', clean, Date.now(), 32);
  assert.equal(emp.matchesCount15, 10);
  assert.equal(emp.venueMatchesCount, 5);
  assert.equal(emp.pointsPerGame5, 3);
  assert.equal(emp.pointsPerGame15, 1.5);
  assert.equal(emp.formTrend, 'HAUSSE');
  assert.ok(emp.scoredRate > 0.5);
  assert.equal(emp.htMatchesCount, 10);
  assert.equal(emp.shMatchesCount, 10);
  assert.ok(emp.dataQualityScore >= 85);

  const lg = computeLeagueEmpiricalRatesV4('PL', clean);
  assert.equal(lg.htMatchesUsed, 10);
  assert.ok(lg.bttsRate > 0 && lg.bttsRate < 1);
});

// 2. Probability invariants & strict HT/2H guard
check('computeV4MatchPrediction keeps exact sum invariants and blocks 1H/2H without official halfTime scores', () => {
  const histNoHt = [
    makeMatch(1, 3, 'PL', 101, 'Home', 201, 'O1', 2, 1),
    makeMatch(2, 7, 'PL', 202, 'O2', 101, 'Home', 0, 2),
    makeMatch(3, 11, 'PL', 101, 'Home', 203, 'O3', 1, 0),
    makeMatch(4, 3, 'PL', 102, 'Away', 301, 'P1', 1, 1),
    makeMatch(5, 7, 'PL', 302, 'P2', 102, 'Away', 2, 0),
    makeMatch(6, 11, 'PL', 102, 'Away', 303, 'P3', 0, 1),
  ];
  const v4 = computeV4MatchPrediction(
    { id: 777, utcDate: new Date().toISOString(), competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 101, name: 'Home' }, awayTeam: { id: 102, name: 'Away' } },
    histNoHt,
  );
  assert.equal(v4.engineVersion, ENGINE_V4_VERSION);
  assert.ok(Math.abs(v4.markets.outcome1N2.sumCheckPct - 100) <= 0.2);
  assert.ok(Math.abs(v4.markets.overUnder.over2_5Pct + v4.markets.overUnder.under2_5Pct - 100) <= 0.1);
  assert.ok(Math.abs(v4.markets.btts.yesPct + v4.markets.btts.noPct - 100) <= 0.1);
  assert.equal(v4.markets.firstHalf.available, false);
  assert.equal(v4.markets.secondHalf.available, false);
  assert.equal(v4.markets.exactScoresTop5.length, 5);
});

// 3. 4-level confidence system (JOUABLE / PRUDENT / TRÈS PRUDENT / PASSER)
check('computeConfidenceTierV4 cleanly separates JOUABLE, PRUDENT, TRÈS PRUDENT, and PASSER', () => {
  const mkForm = (n, ess, age) => ({
    matchesCount5: Math.min(5, n), matchesCount10: Math.min(10, n), matchesCount15: n,
    wins5: 3, draws5: 1, losses5: 1, wins10: 5, draws10: 2, losses10: 3, wins15: 5, draws15: 2, losses15: 3,
    goalsFor15: 15, goalsAgainst15: 12,
    avgGoalsFor5: 1.5, avgGoalsAgainst5: 1.2, avgGoalsFor10: 1.5, avgGoalsAgainst10: 1.2, avgGoalsFor15: 1.5, avgGoalsAgainst15: 1.2,
    formString15: 'V-N-D', halfLifeDays: 32, effectiveSampleSize: ess, newestMatchAgeDays: age,
    weightedAvgGoalsFor: 1.5, weightedAvgGoalsAgainst: 1.2,
    homeMatchesCount15: 5, awayMatchesCount15: 5,
    weightedHomeAvgGoalsFor: 1.6, weightedHomeAvgGoalsAgainst: 1.0, weightedAwayAvgGoalsFor: 1.3, weightedAwayAvgGoalsAgainst: 1.4,
    htMatchesCount15: n, weightedHtGoalsFor: 0.7, weightedHtGoalsAgainst: 0.5,
    shMatchesCount15: n, weightedShGoalsFor: 0.8, weightedShGoalsAgainst: 0.7, recentSecondHalfMatches: [],
    xgMatchesCount15: 0, weightedXgFor: null, weightedXgAgainst: null,
    bonusStatsMatchesCount15: 0, avgShotsFor: null, avgShotsOnTargetFor: null, avgYellowCards: null,
  });

  const jouable = computeConfidenceTierV4({
    homeForm: mkForm(12, 9.0, 4), awayForm: mkForm(12, 9.0, 4),
    subModels: [{ p1: 0.58, px: 0.24, p2: 0.18 }, { p1: 0.56, px: 0.25, p2: 0.19 }, { p1: 0.55, px: 0.25, p2: 0.20 }],
    ensemble1n2: [0.56, 0.25, 0.19],
  });
  assert.equal(jouable.tier, 'JOUABLE');
  assert.equal(jouable.shouldPass, false);

  const prudent = computeConfidenceTierV4({
    homeForm: mkForm(6, 5.2, 5), awayForm: mkForm(6, 5.2, 5),
    subModels: [{ p1: 0.58, px: 0.24, p2: 0.18 }, { p1: 0.56, px: 0.25, p2: 0.19 }, { p1: 0.55, px: 0.25, p2: 0.20 }],
    ensemble1n2: [0.56, 0.25, 0.19],
  });
  assert.equal(prudent.tier, 'PRUDENT');

  const tresPrudent = computeConfidenceTierV4({
    homeForm: mkForm(10, 7.0, 5), awayForm: mkForm(10, 7.0, 5),
    subModels: [{ p1: 0.58, px: 0.24, p2: 0.18 }, { p1: 0.42, px: 0.29, p2: 0.29 }],
    ensemble1n2: [0.50, 0.26, 0.24],
  });
  assert.equal(tresPrudent.tier, 'TRÈS PRUDENT');

  const passer = computeConfidenceTierV4({
    homeForm: mkForm(10, 7.0, 40), awayForm: mkForm(10, 7.0, 5),
    subModels: [{ p1: 0.58, px: 0.24, p2: 0.18 }, { p1: 0.56, px: 0.25, p2: 0.19 }],
    ensemble1n2: [0.57, 0.24, 0.19],
  });
  assert.equal(passer.tier, 'PASSER');
  assert.equal(passer.shouldPass, true);
});

// 4. Integration inside generateStatisticalAnalysis & buildVipMarketPicksV4
check('generateStatisticalAnalysis attaches engineV4, confidenceTier, and vipPicksV4 while keeping legacy V2 contract', () => {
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
    hist,
  );
  assert.equal(res.engineVersion, ENGINE_V2_VERSION);
  assert.equal(res.engineV4Version, ENGINE_V4_VERSION);
  assert.ok(['JOUABLE', 'PRUDENT', 'TRÈS PRUDENT', 'PASSER'].includes(res.confidenceTier));
  assert.ok(Array.isArray(res.vipPicksV4) && res.vipPicksV4.length > 0);
  assert.equal(res.vipPicksV4[0].engineVersion, ENGINE_V4_VERSION);
  assert.equal(buildVipMarketPicksV4(res).length, res.vipPicksV4.length);
});

// 5. Chronological V2 vs V3 vs V4 backtest with 95% CIs (TEST_FIXTURE_ONLY)
check('runChronologicalV4Backtest runs identical-match V2/V3/V4 comparison with 95% CIs and zero leakage', () => {
  let seed = 73041;
  const rand = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const pois = (lam) => { const L = Math.exp(-lam); let k = 0, p = 1; do { k++; p *= rand(); } while (p > L && k < 12); return k - 1; };

  const teams = Array.from({ length: 10 }, (_, i) => ({ id: 800 + i, name: `T${i}`, str: 0.40 - i * 0.09 }));
  const fixture = [];
  let id = 1;
  const t0 = Date.now() - 240 * 86_400_000;
  for (let r = 0; r < 26; r++) {
    for (let m = 0; m < 5; m++) {
      const h = teams[(r + m) % 10];
      const a = teams[(r + 9 - m) % 10];
      if (h.id === a.id) continue;
      const lH = Math.exp(0.30 + h.str - a.str * 0.6);
      const lA = Math.exp(0.10 + a.str - h.str * 0.6);
      const ftH = pois(lH), ftA = pois(lA);
      const htH = Math.min(ftH, pois(lH * 0.44)), htA = Math.min(ftA, pois(lA * 0.44));
      fixture.push({
        id: id++,
        utcDate: new Date(t0 + r * 8 * 86_400_000 + m * 7_200_000).toISOString(),
        status: 'FINISHED',
        competition: { code: r % 2 === 0 ? 'PL' : 'ELC', name: r % 2 === 0 ? 'Premier League' : 'Championship' },
        homeTeam: { id: h.id, name: h.name },
        awayTeam: { id: a.id, name: a.name },
        score: { fullTime: { home: ftH, away: ftA }, halfTime: { home: htH, away: htA } },
      });
    }
  }

  const bt = runChronologicalV4Backtest(fixture);
  assert.equal(bt.status, 'OK');
  assert.equal(bt.zeroFutureLeakageGuaranteed, true);
  assert.ok(bt.splits.train.toUtc <= bt.splits.validation.fromUtc);
  assert.ok(bt.splits.validation.toUtc <= bt.splits.test.fromUtc);
  assert.equal(bt.learnedParams.learnedFromData, true);
  const c4 = bt.heldOutComparison.v4MarketCalibrated;
  assert.equal(c4.matchesEvaluated, bt.splits.test.count);
  assert.equal(c4.matchesEvaluated, bt.heldOutComparison.v2DixonColes.matchesEvaluated);
  assert.equal(c4.matchesEvaluated, bt.heldOutComparison.v3CalibratedEnsemble.matchesEvaluated);
  assert.ok(c4.outcome1N2.hitRateCI95Pct && c4.outcome1N2.brierCI95 && c4.outcome1N2.logLossCI95);
  assert.ok(c4.outcome1N2.brierScore < 0.65);
  assert.ok(c4.overUnder2_5.brierScore < 0.30);
  assert.ok(c4.btts.brierScore < 0.30);
  assert.ok(c4.byCompetition.length === 2);
  const tierTotal = bt.confidenceTierAudit.reduce((s, x) => s + x.count, 0);
  assert.equal(tierTotal, bt.splits.test.count);
  console.log('V4 unit check (TEST_FIXTURE_ONLY, n=' + c4.matchesEvaluated + '):', {
    v2_brier: bt.heldOutComparison.v2DixonColes.outcome1N2.brierScore,
    v3_brier: bt.heldOutComparison.v3CalibratedEnsemble.outcome1N2.brierScore,
    v4_brier: c4.outcome1N2.brierScore,
    v4_btts_brier: c4.btts.brierScore,
    v4_o25_brier: c4.overUnder2_5.brierScore,
    v4_dc_brier: c4.doubleChanceBest.brierScore,
    v4_ht05_brier: c4.firstHalfOver0_5.brierScore,
    v4_ece: c4.calibrationEcePct,
  });
});

console.log(`\nALL ${passed}/${passed} V4 ENGINE CHECKS PASSED`);
