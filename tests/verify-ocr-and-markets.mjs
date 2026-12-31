import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  rankOfficialTeamCandidates,
  pickSafeUniqueTeamCandidate,
  generateStatisticalAnalysis,
} from '../services/footballService.ts';
import {
  runHistoricalBacktest,
} from '../services/poissonEngineV2.ts';

console.log('=== DRABO73 V4 — TESTS AUTOMATISÉS ANTI-CONFUSION & INTÉGRITÉ DES MARCHÉS ===');

// 1. Catalogue factice minimal STRICTEMENT pour tester l'algorithme de résolution/anti-confusion
const catalog = [
  { id: 1, name: 'Real Madrid CF', shortName: 'Real Madrid', tla: 'RMA', crest: null, competitionCode: 'PD', competitionName: 'Primera Division' },
  { id: 2, name: 'Real Betis Balompié', shortName: 'Real Betis', tla: 'BET', crest: null, competitionCode: 'PD', competitionName: 'Primera Division' },
  { id: 3, name: 'Real Sociedad de Fútbol', shortName: 'Real Sociedad', tla: 'RSO', crest: null, competitionCode: 'PD', competitionName: 'Primera Division' },
  { id: 4, name: 'Manchester City FC', shortName: 'Man City', tla: 'MCI', crest: null, competitionCode: 'PL', competitionName: 'Premier League' },
  { id: 5, name: 'Manchester United FC', shortName: 'Man United', tla: 'MUN', crest: null, competitionCode: 'PL', competitionName: 'Premier League' },
  { id: 6, name: 'FC Internazionale Milano', shortName: 'Inter', tla: 'INT', crest: null, competitionCode: 'SA', competitionName: 'Serie A' },
  { id: 7, name: 'AC Milan', shortName: 'Milan', tla: 'MIL', crest: null, competitionCode: 'SA', competitionName: 'Serie A' },
  { id: 8, name: 'Borussia Dortmund', shortName: 'Dortmund', tla: 'BVB', crest: null, competitionCode: 'BL1', competitionName: 'Bundesliga' },
  { id: 9, name: 'Borussia Mönchengladbach', shortName: 'M\'gladbach', tla: 'BMG', crest: null, competitionCode: 'BL1', competitionName: 'Bundesliga' },
  { id: 10, name: 'Paris Saint-Germain FC', shortName: 'PSG', tla: 'PSG', crest: null, competitionCode: 'FL1', competitionName: 'Ligue 1' },
  { id: 11, name: 'Olympique de Marseille', shortName: 'Marseille', tla: 'OM', crest: null, competitionCode: 'FL1', competitionName: 'Ligue 1' },
  { id: 12, name: 'Club Atlético de Madrid', shortName: 'Atleti', tla: 'ATM', crest: null, competitionCode: 'PD', competitionName: 'Primera Division' },
  { id: 13, name: 'Athletic Club', shortName: 'Athletic', tla: 'ATH', crest: null, competitionCode: 'PD', competitionName: 'Primera Division' },
];

// Ambiguous queries MUST return null (never silently pick wrong club!)
for (const amb of ['Real', 'Manchester', 'Borussia', 'Milan']) {
  const cands = rankOfficialTeamCandidates(catalog, amb);
  const picked = pickSafeUniqueTeamCandidate(amb, cands);
  assert.equal(picked, null, `La requête ambiguë "${amb}" ne doit JAMAIS sélectionner silencieusement un club.`);
}
// Unambiguous aliases MUST resolve cleanly to the exact right club
const exactCases = [
  { q: 'PSG', expectedId: 10 },
  { q: 'OM', expectedId: 11 },
  { q: 'Man City', expectedId: 4 },
  { q: 'Man Utd', expectedId: 5 },
  { q: 'BVB', expectedId: 8 },
  { q: 'Gladbach', expectedId: 9 },
  { q: 'Inter Milan', expectedId: 6 },
  { q: 'AC Milan', expectedId: 7 },
  { q: 'Real Betis', expectedId: 2 },
  { q: 'Atleti', expectedId: 12 },
];
for (const tc of exactCases) {
  const cands = rankOfficialTeamCandidates(catalog, tc.q);
  const picked = pickSafeUniqueTeamCandidate(tc.q, cands);
  assert.equal(picked?.id, tc.expectedId, `Alias "${tc.q}" doit résoudre #${tc.expectedId}, obtenu #${picked?.id}`);
}
// Weak single candidate (<85) MUST NOT be auto-picked (anti-confusion when only Real Betis is cached for "Real Madrid")
const onlyBetis = [catalog[1]];
const wrongCands = rankOfficialTeamCandidates(onlyBetis, 'Real Madrid');
assert.equal(pickSafeUniqueTeamCandidate('Real Madrid', wrongCands), null, 'Ne doit jamais substituer Real Betis à Real Madrid !');
console.log('PASS 1: Anti-confusion & résolution officielle des alias vérifiées (4 ambiguës refusées, 10 exactes validées, 0 substitution).');

// 2. Intégrité mathématique 100.0% sur chaque marché (sans score MT -> HT strictement indisponible)
const histFixture = [
  { id: 101, utcDate: '2026-11-01T19:00:00Z', status: 'FINISHED', competition: { code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 10, name: 'Paris Saint-Germain FC' }, awayTeam: { id: 11, name: 'Olympique de Marseille' }, score: { fullTime: { home: 2, away: 0 }, halfTime: { home: null, away: null } } },
  { id: 102, utcDate: '2026-11-08T19:00:00Z', status: 'FINISHED', competition: { code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 10, name: 'Paris Saint-Germain FC' }, awayTeam: { id: 8, name: 'Borussia Dortmund' }, score: { fullTime: { home: 3, away: 1 }, halfTime: { home: null, away: null } } },
  { id: 103, utcDate: '2026-11-15T19:00:00Z', status: 'FINISHED', competition: { code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 4, name: 'Manchester City FC' }, awayTeam: { id: 10, name: 'Paris Saint-Germain FC' }, score: { fullTime: { home: 1, away: 2 }, halfTime: { home: null, away: null } } },
  { id: 104, utcDate: '2026-11-02T19:00:00Z', status: 'FINISHED', competition: { code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 11, name: 'Olympique de Marseille' }, awayTeam: { id: 4, name: 'Manchester City FC' }, score: { fullTime: { home: 1, away: 1 }, halfTime: { home: null, away: null } } },
  { id: 105, utcDate: '2026-11-09T19:00:00Z', status: 'FINISHED', competition: { code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 8, name: 'Borussia Dortmund' }, awayTeam: { id: 11, name: 'Olympique de Marseille' }, score: { fullTime: { home: 0, away: 1 }, halfTime: { home: null, away: null } } },
  { id: 106, utcDate: '2026-11-16T19:00:00Z', status: 'FINISHED', competition: { code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 11, name: 'Olympique de Marseille' }, awayTeam: { id: 7, name: 'AC Milan' }, score: { fullTime: { home: 2, away: 1 }, halfTime: { home: null, away: null } } },
];
const upcomingMatch = {
  id: 999,
  utcDate: '2026-12-01T20:00:00Z',
  status: 'SCHEDULED',
  competition: { code: 'FL1', name: 'Ligue 1' },
  homeTeam: { id: 10, name: 'Paris Saint-Germain FC', shortName: 'PSG', tla: 'PSG' },
  awayTeam: { id: 11, name: 'Olympique de Marseille', shortName: 'OM', tla: 'OM' },
};
const parsePct = (s) => parseFloat(String(s).replace('%', '').replace(',', '.'));
const aNoHt = generateStatisticalAnalysis(upcomingMatch, histFixture);
assert.equal(aNoHt.insufficientData, false);
assert.equal(aNoHt.halfTimePrediction.available, false, '1ère MT doit être strictement indisponible si score.halfTime est absent !');
const s1n2 = parsePct(aNoHt.probabilities.homeWin) + parsePct(aNoHt.probabilities.draw) + parsePct(aNoHt.probabilities.awayWin);
assert.ok(Math.abs(s1n2 - 100) <= 0.2, `Somme 1N2 invalide: ${s1n2}`);
const sBtts = parsePct(aNoHt.goalsEstimation.bttsYes) + parsePct(aNoHt.goalsEstimation.bttsNo);
assert.ok(Math.abs(sBtts - 100) <= 0.2, `Somme BTTS invalide: ${sBtts}`);
for (const l of ['0_5', '1_5', '2_5', '3_5', '4_5']) {
  const ov = parsePct(aNoHt.goalsEstimation[`over${l}`]);
  const un = parsePct(aNoHt.goalsEstimation[`under${l}`]);
  assert.ok(Math.abs(ov + un - 100) <= 0.2, `Somme O/U ${l} invalide: ${ov + un}`);
}
assert.equal(aNoHt.exactScoresTop10.length, 10, 'exactScoresTop10 doit retourner les 10 scores exacts les plus probables.');
assert.equal(aNoHt.exactScoresEstimated.length, 3, 'exactScoresEstimated (legacy) conserve le Top 3.');
assert.equal(aNoHt.handicapAnalysis.asian.home.length, 15, '15 lignes AH Dom attendues.');
assert.equal(aNoHt.handicapAnalysis.asian.away.length, 15, '15 lignes AH Ext attendues.');
assert.equal(aNoHt.handicapAnalysis.european.length, 4, '4 lignes EH attendues.');
console.log('PASS 2: Intégrité 100.0% vérifiée (1N2, O/U 0.5–4.5, BTTS, Top 10 scores, 15 AH, 4 EH, HT strictement refusé sans score officiel).');

// 3. Test HT avec score.halfTime officiel présent
const histWithHt = histFixture.map((m) => ({ ...m, score: { ...m.score, halfTime: { home: Math.min(1, m.score.fullTime.home), away: Math.min(1, m.score.fullTime.away) } } }));
const aHt = generateStatisticalAnalysis(upcomingMatch, histWithHt);
assert.equal(aHt.halfTimePrediction.available, true, '1ère MT doit être disponible quand score.halfTime officiel existe.');
const htSum = parsePct(aHt.halfTimePrediction.probabilities.home) + parsePct(aHt.halfTimePrediction.probabilities.draw) + parsePct(aHt.halfTimePrediction.probabilities.away);
assert.ok(Math.abs(htSum - 100) <= 0.2, `Somme 1N2 HT invalide: ${htSum}`);
console.log(`PASS 3: 1ère Mi-Temps officielle activée & vérifiée (somme 1N2 HT = ${htSum.toFixed(1)}%).`);

// 4. Vérification backtest strictement chronologique sur données réelles Render si disponibles
if (fs.existsSync('/tmp/drabo_live_hist.json')) {
  const realHist = JSON.parse(fs.readFileSync('/tmp/drabo_live_hist.json', 'utf8'));
  const before = runHistoricalBacktest(realHist, { minMatchesPerTeam: 2, shrinkageK: 3.2, venueShrinkageK: 3.8, halfLifeDays: 35 });
  const after = runHistoricalBacktest(realHist, { minMatchesPerTeam: 2 });
  assert.equal(after.zeroFutureLeakageGuaranteed, true);
  console.log(`PASS 4: Backtest réel sans fuite (${after.evaluatedMatches}M) — AVANT (k=3.2/3.8) vs APRÈS (k=5.0/5.8):`);
  console.log(`   Brier 1N2 : ${before.upgradedV2.markets.outcome1N2.brierScore} -> ${after.upgradedV2.markets.outcome1N2.brierScore}`);
  console.log(`   LogLoss1N2: ${before.upgradedV2.markets.outcome1N2.logLoss} -> ${after.upgradedV2.markets.outcome1N2.logLoss}`);
  console.log(`   Brier O2.5: ${before.upgradedV2.markets.overUnder2_5.brierScore} -> ${after.upgradedV2.markets.overUnder2_5.brierScore}`);
  console.log(`   Brier BTTS: ${before.upgradedV2.markets.btts.brierScore} -> ${after.upgradedV2.markets.btts.brierScore}`);
  console.log(`   CalGap    : ${before.upgradedV2.avgCalibrationGapPct}% -> ${after.upgradedV2.avgCalibrationGapPct}%`);
}

console.log('ALL_OCR_AND_MARKETS_TESTS_PASSED');
