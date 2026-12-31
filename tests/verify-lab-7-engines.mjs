import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  runSevenEngineLabAnalysis,
  compareSevenEngines,
  buildCombinedLabReport,
  runMultiEngineBacktest,
} from '../services/multiEngineLab.ts';

console.log('--- VERIFY LAB 7 ENGINES ---');

// 1. Charger les 120 vrais matchs Render si présents dans /tmp/drabo_live_hist.json
let realMatches = [];
if (fs.existsSync('/tmp/drabo_live_hist.json')) {
  const raw = JSON.parse(fs.readFileSync('/tmp/drabo_live_hist.json', 'utf8'));
  realMatches = Array.isArray(raw) ? raw : Array.isArray(raw.matches) ? raw.matches : [];
  console.log(`Loaded real finished matches from /tmp/drabo_live_hist.json: ${realMatches.length}`);
}

// Vérifier un échantillon synthétique déterministe UNIQUEMENT pour tester les invariants mathématiques
// (les métriques de backtest ci-dessous tournent exclusivement sur realMatches)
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
assert.equal(engCNo.dataAvailabilityStatus, 'INDISPONIBLE');
assert.equal(engGNo.available, false, 'Engine G (Odds) MUST be unavailable without real odds');
assert.equal(engGNo.dataAvailabilityStatus, 'INDISPONIBLE');

for (const e of resNoExt.engines) {
  if (e.available) {
    const sum = Number((e.prob1 + e.probX + e.prob2).toFixed(1));
    assert.ok(Math.abs(sum - 100) <= 0.15, `Engine ${e.id} probs must sum to 100%, got ${sum}`);
  }
}

// Test 2: Reproductibilité Monte-Carlo avec même graine
const resSeedRepeat = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory,
  monteCarloSims: 5000,
  seedOverride: 424242,
});
const mc1 = resNoExt.engines.find((e) => e.id === 'MONTE_CARLO');
const mc2 = resSeedRepeat.engines.find((e) => e.id === 'MONTE_CARLO');
assert.equal(mc1.prob1, mc2.prob1, 'Monte-Carlo must be reproducible for same seed (p1)');
assert.equal(mc1.probX, mc2.probX, 'Monte-Carlo must be reproducible for same seed (pX)');
assert.equal(mc1.prob2, mc2.prob2, 'Monte-Carlo must be reproducible for same seed (p2)');
assert.deepEqual(mc1.top10Scores, mc2.top10Scores, 'Monte-Carlo Top 10 scores must match for same seed');
assert.equal(mc1.top10Scores.length, 10, 'Monte-Carlo must output 10 exact scores');

// Test 3: Avec vraies cotes et vrais xG => C et G DISPONIBLE + suppression marge exacte
const resWithExt = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory,
  realOdds: { odd1: 1.50, oddX: 4.20, odd2: 6.50, bookmaker: 'BookmakerTest' },
  realXg: { homeXgFor: 2.1, homeXgAgainst: 0.7, awayXgFor: 0.8, awayXgAgainst: 1.9, matchesSample: 12, source: 'FBref' },
  monteCarloSims: 5000,
  seedOverride: 424242,
});
const engCYes = resWithExt.engines.find((e) => e.id === 'XG_MODEL');
const engGYes = resWithExt.engines.find((e) => e.id === 'MARKET_ODDS');
assert.equal(engCYes.available, true, 'Engine C must activate with real xG');
assert.equal(engGYes.available, true, 'Engine G must activate with real odds');
const rawSum = 1 / 1.5 + 1 / 4.2 + 1 / 6.5;
const expectedFair1 = ((1 / 1.5) / rawSum) * 100;
assert.ok(Math.abs(engGYes.prob1 - expectedFair1) <= 0.15, `Vig-free p1 mismatch: ${engGYes.prob1} vs ${expectedFair1}`);
assert.equal(resWithExt.comparator.availableEnginesCount, 7, 'All 7 engines should be active when xG + odds + H2H + history present');
assert.equal(resWithExt.combinedReport.isProbability, false, 'Confidence score must explicitly declare isProbability: false');
assert.equal(resWithExt.combinedReport.coherentTop10Scores.length, 10, 'Combined report must output Top 10 coherent scores');
assert.ok(resWithExt.h2hRecords.length > 0, 'H2H must return real mutual finished matches');
assert.ok(resWithExt.h2hRecords[0].utcDate && resWithExt.h2hRecords[0].competition && resWithExt.h2hRecords[0].score, 'H2H entries must carry date/comp/score');

// Test 4: ML refuse honnêtement quand < 25 matchs exploitables
const resTiny = runSevenEngineLabAnalysis({
  match: targetMatch,
  finishedHistory: unitHistory.slice(0, 10),
  monteCarloSims: 2000,
  seedOverride: 99,
});
const engBTiny = resTiny.engines.find((e) => e.id === 'MACHINE_LEARNING');
assert.equal(engBTiny.available, false, 'ML must refuse when training samples < 25');

// Test 5: Désaccord fort => PRUDENT ou PAS DE SÉLECTION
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
assert.ok(
  contradComp.agreementLabel === 'CONTRADICTOIRE' || contradComp.agreementLabel === 'DIVERGENT',
  `Expected DIVERGENT/CONTRADICTOIRE, got ${contradComp.agreementLabel}`
);
assert.ok(
  contradReport.decision === 'PRUDENT' || contradReport.decision === 'PAS DE SÉLECTION',
  `Expected PRUDENT/PAS DE SÉLECTION on strong disagreement, got ${contradReport.decision}`
);

// Test 6: Backtest réel walk-forward sur /tmp/drabo_live_hist.json
if (realMatches.length >= 10) {
  const bt = runMultiEngineBacktest(realMatches, { maxTargets: 60, monteCarloSims: 2000 });
  assert.equal(bt.status, 'OK');
  assert.equal(bt.zeroFutureLeakageGuaranteed, true);
  console.log('\n--- REAL WALK-FORWARD BACKTEST (/tmp/drabo_live_hist.json) ---');
  console.log(`Input: ${bt.totalFinishedMatchesInput} | Eligible targets: ${bt.eligibleTargetsCount} | Adequate (>=40): ${bt.sampleAdequateForConclusions}`);
  if (bt.warning) console.log(`WARNING: ${bt.warning}`);
  for (const em of bt.engines) {
    console.log(
      `  ${em.id.padEnd(22)} n=${String(em.evaluatedCount).padStart(2)} cov=${String(em.coveragePct).padStart(5)}% ` +
      `Brier=${String(em.brier1N2 ?? '—').padStart(6)} LL=${String(em.logLoss1N2 ?? '—').padStart(6)} ` +
      `Hit=${String(em.hitRate1N2Pct ?? '—').padStart(5)}% CalGap=${String(em.avgCalibrationGapPct ?? '—').padStart(4)}%`
    );
  }
  console.log('By Market:', JSON.stringify(bt.byMarket));
  console.log('By Competition:', JSON.stringify(bt.byCompetition));
} else {
  console.log('Skipping real Render history backtest (/tmp/drabo_live_hist.json not found).');
}

console.log('ALL_LAB_7_ENGINES_TESTS_PASSED');
