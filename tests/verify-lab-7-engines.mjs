import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  runSevenEngineLabAnalysis,
  compareSevenEngines,
  buildCombinedLabReport,
  runMultiEngineBacktest,
} from '../services/multiEngineLab.ts';

console.log('--- VERIFY LAB 7 ENGINES V2.1 (SIMPLEX + BASELINE + BSS) ---');

// 1. Charger le plus grand échantillon réel disponible (/tmp/drabo_big_hist.json = 203 matchs officiels)
let realMatches = [];
const realPath = fs.existsSync('/tmp/drabo_big_hist.json')
  ? '/tmp/drabo_big_hist.json'
  : fs.existsSync('/tmp/drabo_live_hist.json')
    ? '/tmp/drabo_live_hist.json'
    : null;
if (realPath) {
  const raw = JSON.parse(fs.readFileSync(realPath, 'utf8'));
  realMatches = Array.isArray(raw) ? raw : Array.isArray(raw.matches) ? raw.matches : [];
  console.log(`Loaded real finished matches from ${realPath}: ${realMatches.length}`);
}

function makeMatch(id, daysAgo, comp, homeId, homeName, awayId, awayName, hg, ag) {
  const ts = Date.UTC(2026, 11, 30) - daysAgo * 86400_000;
  return {
    id,
    status: 'FINISHED',
    utcDate: new Date(ts).toISOString(),
    competition: { code: comp, name: comp },
    homeTeam: { id: homeId, name: homeName },
    awayTeam: { id: awayId, name: awayName },
    score: {
      fullTime: { home: hg, away: ag },
      halfTime: { home: Math.floor(hg / 2), away: Math.floor(ag / 2) },
    },
  };
}

const unitTeams = [
  [1, 'Alpha FC'],
  [2, 'Beta United'],
  [3, 'Gamma SC'],
  [4, 'Delta Athletic'],
  [5, 'Epsilon City'],
  [6, 'Zeta Rovers'],
];
const unitHistory = [];
let nextId = 1000;
for (let round = 0; round < 3; round++) {
  for (let i = 0; i < unitTeams.length; i++) {
    for (let j = 0; j < unitTeams.length; j++) {
      if (i === j) continue;
      const daysAgo = 5 + round * 30 + i * 2 + j;
      const hg = (i === 0 ? 2 : i === 5 ? 0 : (i + j + round) % 3);
      const ag = (j === 0 ? 2 : (j + round) % 2);
      unitHistory.push(makeMatch(nextId++, daysAgo, 'PL', unitTeams[i][0], unitTeams[i][1], unitTeams[j][0], unitTeams[j][1], hg, ag));
    }
  }
}

const targetMatch = {
  id: 99999,
  utcDate: new Date(Date.UTC(2026, 11, 30)).toISOString(),
  competition: { code: 'PL', name: 'Premier League' },
  homeTeam: { id: 1, name: 'Alpha FC' },
  awayTeam: { id: 6, name: 'Zeta Rovers' },
};

// Test 1: Sans xG ni cotes => C et G STRICTEMENT INDISPONIBLE
const resNoExt = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory,
  monteCarloSims: 5000,
  seedOverride: 424242,
});
assert.equal(resNoExt.engines.length, 7, 'Must return exactly 7 engines');
const engCNo = resNoExt.engines.find((e) => e.id === 'XG_MODEL');
const engGNo = resNoExt.engines.find((e) => e.id === 'MARKET_ODDS');
assert.equal(engCNo.available, false, 'Engine C (xG) MUST be unavailable without real xG');
assert.equal(engGNo.available, false, 'Engine G (Odds) MUST be unavailable without real odds');

for (const e of resNoExt.engines) {
  if (e.available) {
    const sum = Number((e.prob1 + e.probX + e.prob2).toFixed(1));
    assert.ok(Math.abs(sum - 100) <= 0.15, `Engine ${e.id} probs must sum to 100%, got ${sum}`);
  }
}

// Test 2: ML B produit maintenant BTTS et Over 2.5 réels & Elo E expose rating + davidsonNu
const engB = resNoExt.engines.find((e) => e.id === 'MACHINE_LEARNING');
assert.equal(engB.available, true, 'ML must be active with 90 unit matches');
assert.ok(engB.bttsYes !== null && engB.bttsYes >= 0 && engB.bttsYes <= 100, 'ML must output binary BTTS prob');
assert.ok(engB.over2_5 !== null && engB.over2_5 >= 0 && engB.over2_5 <= 100, 'ML must output binary Over 2.5 prob');

const engE = resNoExt.engines.find((e) => e.id === 'TACTICAL_ANALYSIS');
assert.equal(engE.available, true, 'Elo-Davidson Engine E must be active');
assert.ok(Number.isFinite(engE.diagnostics.homeElo) && Number.isFinite(engE.diagnostics.davidsonNu), 'Engine E must expose Elo & davidsonNu');

// Test 3: Reproductibilité Monte-Carlo (antithétique + Dixon-Coles) avec même graine
const resSeedRepeat = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory,
  monteCarloSims: 5000,
  seedOverride: 424242,
});
const mc1 = resNoExt.engines.find((e) => e.id === 'MONTE_CARLO');
const mc2 = resSeedRepeat.engines.find((e) => e.id === 'MONTE_CARLO');
assert.equal(mc1.prob1, mc2.prob1, 'Monte-Carlo must be reproducible (p1)');
assert.equal(mc1.probX, mc2.probX, 'Monte-Carlo must be reproducible (pX)');
assert.equal(mc1.prob2, mc2.prob2, 'Monte-Carlo must be reproducible (p2)');
assert.deepEqual(mc1.top10Scores, mc2.top10Scores, 'Monte-Carlo Top 10 scores must match for same seed');
assert.equal(mc1.top10Scores.length, 10, 'Monte-Carlo must output 10 exact scores');

// Test 4: Power method de-margining sur cotes réelles (k >= 1.0) + xG réels
const resWithExt = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory,
  realOdds: { odd1: 1.50, oddX: 4.20, odd2: 6.50, bookmaker: 'BookmakerTest' },
  realXg: { homeXgFor: 2.1, homeXgAgainst: 0.7, awayXgFor: 0.8, awayXgAgainst: 1.9, matchesSample: 12, source: 'FBref' },
  monteCarloSims: 5000,
  seedOverride: 424242,
});
const engGYes = resWithExt.engines.find((e) => e.id === 'MARKET_ODDS');
assert.equal(engGYes.available, true, 'Engine G must activate with real odds');
assert.ok(engGYes.diagnostics.powerExponentK >= 1.0, 'Power method exponent k must be >= 1.0');
// La méthode Puissance réduit légèrement la proba de l'outsider (6.50) vs le prorata naïf
assert.ok(engGYes.prob2 <= engGYes.diagnostics.proportionalBaseline.p2, 'Power method must mitigate favorite-longshot bias on longshot');
assert.equal(
  resWithExt.comparator.fullyAvailableEnginesCount + resWithExt.comparator.partialEnginesCount,
  7,
  'All 7 engines active (DISPONIBLE + PARTIEL) when xG + odds + H2H present',
);
assert.equal(resWithExt.comparator.statusCounts.unavailable, 0, 'No engine should be INDISPONIBLE when xG + odds + H2H present');
assert.equal(
  resWithExt.comparator.availableEnginesCount,
  resWithExt.comparator.fullyAvailableEnginesCount,
  'Primary consensus availableEnginesCount must count DISPONIBLE engines only',
);
assert.equal(resWithExt.comparator.partialSignalsSummary.enginesCount, resWithExt.comparator.partialEnginesCount);
assert.ok(resWithExt.comparator.partialEnginesCount >= 1, 'Engine E (Elo without tactical stats) must stay PARTIEL');
assert.equal(resWithExt.combinedReport.consensusBasis, 'DISPONIBLE_UNIQUEMENT');
assert.ok(resWithExt.comparator.jensenShannonDivergence !== null && resWithExt.comparator.jensenShannonDivergence >= 0, 'JSD must be computed');
assert.equal(resWithExt.combinedReport.isProbability, false, 'Confidence score must declare isProbability: false');
assert.equal(resWithExt.combinedReport.coherentTop10Scores.length, 10, 'Combined report must output Top 10 coherent scores');
assert.ok(resWithExt.h2hRecords.length > 0, 'H2H must return real mutual finished matches');
assert.ok(Math.abs(resWithExt.combinedReport.mathAudit.weightsSumPct - 100) <= 0.3, `Weights sum must be ~100%, got ${resWithExt.combinedReport.mathAudit.weightsSumPct}`);
assert.ok(resWithExt.combinedReport.mathAudit.sumCheck1N2Pct !== null && Math.abs(resWithExt.combinedReport.mathAudit.sumCheck1N2Pct - 100) <= 0.2, 'mathAudit 1N2 sum must be ~100%');
assert.equal(resWithExt.combinedReport.confidenceBreakdown.totalScore, resWithExt.combinedReport.independentConfidenceScore, 'confidenceBreakdown.totalScore must match independentConfidenceScore');

// Test 5: ML refuse honnêtement quand < 25 matchs exploitables & refus sur 0 données
const resTiny = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory.slice(0, 10),
  monteCarloSims: 2000,
  seedOverride: 99,
});
assert.equal(resTiny.engines.find((e) => e.id === 'MACHINE_LEARNING').available, false, 'ML must refuse when training samples < 25');

const resEmpty = runSevenEngineLabAnalysis({ match: targetMatch, finishedHistory: [], monteCarloSims: 2000 });
assert.equal(resEmpty.combinedReport.decision, 'PAS DE SÉLECTION', 'Must refuse selection when no data exists');

// Test 6: Détection de contradiction JSD forte => PRUDENT / CONTRADICTOIRE
const contradEngines = resNoExt.engines.map((e) => {
  if (e.id === 'MARKET_ODDS') {
    return { ...e, available: true, dataAvailabilityStatus: 'DISPONIBLE', qualityScore: 90, independenceFactor: 1.0, prob1: 5, probX: 15, prob2: 80, sumCheckPct: 100 };
  }
  if (e.id === 'POISSON_DIXON_COLES') {
    return { ...e, prob1: 78, probX: 14, prob2: 8, sumCheckPct: 100 };
  }
  return e;
});
const contradComp = compareSevenEngines(contradEngines);
const contradReport = buildCombinedLabReport(contradEngines, contradComp, null);
assert.ok(contradComp.jensenShannonDivergence > 0.08, `Expected high JSD on contradiction, got ${contradComp.jensenShannonDivergence}`);
assert.ok(contradComp.agreementLabel === 'CONTRADICTOIRE' || contradComp.agreementLabel === 'DIVERGENT');
assert.ok(contradReport.decision === 'PRUDENT' || contradReport.decision === 'PAS DE SÉLECTION');

// Test 7: Backtest chronologique complet sur vrai échantillon (V2.1 Simplex + Baseline + BSS)
if (realMatches.length >= 20) {
  const bt = runMultiEngineBacktest(realMatches, { maxTargets: 150, monteCarloSims: 2000 });
  assert.equal(bt.status, 'OK');
  assert.equal(bt.zeroFutureLeakageGuaranteed, true);
  assert.ok(bt.baselineReference.evaluatedCount === bt.eligibleTargetsCount, 'Baseline evaluatedCount must match eligibleTargetsCount');
  assert.ok(bt.baselineReference.brier1N2 !== null && bt.baselineReference.brier1N2 > 0, 'Baseline Brier 1N2 must be > 0');
  assert.equal(typeof bt.superiorityClaimAllowed, 'boolean', 'superiorityClaimAllowed must be boolean');
  assert.ok(bt.engines.every((e) => e.brier1N2 === null || Number.isFinite(e.brierSkillScore1N2)), 'Every active engine must carry a finite BSS');
  assert.ok(bt.byCompetition.every((c) => c.matchesCount === 0 || (c.baselineBrier1N2 !== null && Number.isFinite(c.brierSkillScore1N2))), 'Every competition must carry baselineBrier1N2 and BSS');
  assert.ok(bt.byMarket.some((m) => m.market === '1 / N / 2' && m.baselineBrier !== null), '1N2 market must carry baselineBrier');
  assert.ok(bt.handicapMarketsSummary.asianHandicapMinus05.count > 0, 'AH -0.5 must be evaluated');
  assert.ok(bt.exactScoreSummary.count > 0, 'Exact scores must be evaluated');
  assert.ok(bt.dynamicWeightsSnapshot.length > 0, 'Dynamic weights snapshot must be populated');
  assert.ok(bt.dynamicWeightsSnapshot.every((w) => w.method === 'SIMPLEX_LOGLOSS' || w.method === 'FALLBACK_CONSERVATIVE'), 'Every weight must state its optimization method');
  assert.ok(Object.keys(bt.correlationMatrix).length >= 2, 'Correlation matrix must be populated');
  assert.ok(bt.dataPeriod.fromUtc && bt.dataPeriod.toUtc && Number.isFinite(Date.parse(bt.dataPeriod.fromUtc)) && Number.isFinite(Date.parse(bt.dataPeriod.toUtc)), 'dataPeriod must have valid ISO dates');
  assert.equal(bt.roiSummary.status, 'INDISPONIBLE_SANS_COTES_REELLES', 'ROI must honestly report INDISPONIBLE without real bookmaker odds');
  assert.equal(bt.roiSummary.roiPct, null, 'ROI pct must be strictly null without real odds');
  assert.equal(bt.calibrationBins.length, 5, 'Must output 5 reliability calibration bins');

  // Test 8: Échantillon insuffisant (< 40) => superiorityClaimAllowed STRICTEMENT false
  const btSmall = runMultiEngineBacktest(realMatches.slice(0, 30), { maxTargets: 25, monteCarloSims: 1000 });
  assert.equal(btSmall.sampleAdequateForConclusions, false, 'Small sample must flag sampleAdequateForConclusions=false');
  assert.equal(btSmall.superiorityClaimAllowed, false, 'Small sample MUST forbid superiorityClaimAllowed');

  console.log(`\n--- REAL WALK-FORWARD BACKTEST (${realPath}) ---`);
  console.log(`Version: ${bt.engineVersion} | Input: ${bt.totalFinishedMatchesInput} | Eligible: ${bt.eligibleTargetsCount} | Adequate(>=40): ${bt.sampleAdequateForConclusions} | SuperiorityAllowed: ${bt.superiorityClaimAllowed}`);
  console.log(`BestSingle: ${bt.bestSingleEngineId} (${bt.bestSingleEngineBrier1N2}) | DeltaCombinedVsBest: ${bt.combinedVsBestSingleDeltaBrier}`);
  console.log(`Summary: ${bt.baselineComparisonSummary}`);
  console.log(`  SIMPLE_BASELINE        n=${String(bt.baselineReference.evaluatedCount).padStart(3)} Brier=${String(bt.baselineReference.brier1N2).padStart(6)} LL=${String(bt.baselineReference.logLoss1N2).padStart(6)} Hit=${String(bt.baselineReference.hitRate1N2Pct).padStart(5)}% O25=${String(bt.baselineReference.brierOver2_5).padStart(6)} BTTS=${String(bt.baselineReference.brierBtts).padStart(6)}`);
  for (const em of bt.engines) {
    console.log(
      `  ${em.id.padEnd(22)} n=${String(em.evaluatedCount).padStart(3)} Cov=${String(em.coveragePct).padStart(5)}% Brier=${String(em.brier1N2 ?? '—').padStart(6)} BSS=${String(em.brierSkillScore1N2 ?? '—').padStart(7)} LL=${String(em.logLoss1N2 ?? '—').padStart(6)} Hit=${String(em.hitRate1N2Pct ?? '—').padStart(5)}% Cal=${String(em.avgCalibrationGapPct ?? '—').padStart(4)}% ECE=${String(em.ecePct ?? '—').padStart(4)}% O25=${String(em.brierOver2_5 ?? '—').padStart(6)} BTTS=${String(em.brierBtts ?? '—').padStart(6)}`
    );
  }
  console.log('ByMarket:', JSON.stringify(bt.byMarket));
  console.log('Handicaps:', JSON.stringify(bt.handicapMarketsSummary));
  console.log('ExactScores:', JSON.stringify(bt.exactScoreSummary));
  console.log('DynamicWeights:', JSON.stringify(bt.dynamicWeightsSnapshot));
  console.log('ByComp:', JSON.stringify(bt.byCompetition));
  console.log('CorrelationMatrix:', JSON.stringify(bt.correlationMatrix));
  console.log('CalibrationTemps:', JSON.stringify(bt.calibrationTemperatures));
}

console.log('ALL_LAB_7_ENGINES_V2_1_TESTS_PASSED');
