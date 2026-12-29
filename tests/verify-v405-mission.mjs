import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  computeDixonColesDistribution,
  computeV2MatchParameters,
} from '../services/poissonEngineV2.ts';
import {
  generateStatisticalAnalysis,
  computeCornersAnalysis,
} from '../services/footballService.ts';

function makeFinished(id, dateIso, homeId, homeName, awayId, awayName, hg, ag, hth, hta, comp = 'FL1') {
  return {
    id,
    utcDate: dateIso,
    status: 'FINISHED',
    competition: { code: comp, name: 'Ligue 1' },
    homeTeam: { id: homeId, name: homeName, shortName: homeName },
    awayTeam: { id: awayId, name: awayName, shortName: awayName },
    score: {
      fullTime: { home: hg, away: ag },
      halfTime: hth !== null && hta !== null ? { home: hth, away: hta } : { home: null, away: null },
    },
  };
}

const refMs = Date.UTC(2026, 11, 29, 20, 0, 0);
const upcomingMatch = {
  id: 888001,
  utcDate: new Date(refMs).toISOString(),
  status: 'SCHEDULED',
  competition: { code: 'FL1', name: 'Ligue 1' },
  homeTeam: { id: 10, name: 'Olympique Alpha', shortName: 'Alpha' },
  awayTeam: { id: 20, name: 'AS Beta', shortName: 'Beta' },
};

// Build realistic 5-match histories WITH genuine half-time scores and distinct team strengths
const history5 = [
  makeFinished(1, new Date(refMs - 4 * 86400_000).toISOString(), 10, 'Olympique Alpha', 31, 'Club C', 3, 1, 2, 0),
  makeFinished(2, new Date(refMs - 8 * 86400_000).toISOString(), 32, 'Club D', 10, 'Olympique Alpha', 0, 2, 0, 1),
  makeFinished(3, new Date(refMs - 12 * 86400_000).toISOString(), 10, 'Olympique Alpha', 33, 'Club E', 4, 0, 2, 0),
  makeFinished(4, new Date(refMs - 16 * 86400_000).toISOString(), 34, 'Club F', 10, 'Olympique Alpha', 1, 2, 0, 1),
  makeFinished(5, new Date(refMs - 20 * 86400_000).toISOString(), 10, 'Olympique Alpha', 35, 'Club G', 2, 1, 1, 0),
  // Away team struggles defensively
  makeFinished(6, new Date(refMs - 4 * 86400_000).toISOString(), 41, 'Club H', 20, 'AS Beta', 3, 0, 1, 0),
  makeFinished(7, new Date(refMs - 8 * 86400_000).toISOString(), 20, 'AS Beta', 42, 'Club I', 1, 2, 0, 1),
  makeFinished(8, new Date(refMs - 12 * 86400_000).toISOString(), 43, 'Club J', 20, 'AS Beta', 2, 0, 1, 0),
  makeFinished(9, new Date(refMs - 16 * 86400_000).toISOString(), 20, 'AS Beta', 44, 'Club K', 0, 3, 0, 1),
  makeFinished(10, new Date(refMs - 20 * 86400_000).toISOString(), 45, 'Club L', 20, 'AS Beta', 2, 1, 1, 0),
  // Extra opponent matches so SOS has real opponents with >= 2 finished games
  makeFinished(11, new Date(refMs - 24 * 86400_000).toISOString(), 31, 'Club C', 32, 'Club D', 1, 0, 0, 0),
  makeFinished(12, new Date(refMs - 28 * 86400_000).toISOString(), 33, 'Club E', 34, 'Club F', 0, 1, 0, 0),
  makeFinished(13, new Date(refMs - 30 * 86400_000).toISOString(), 41, 'Club H', 42, 'Club I', 2, 1, 1, 0),
  makeFinished(14, new Date(refMs - 32 * 86400_000).toISOString(), 43, 'Club J', 44, 'Club K', 1, 1, 0, 0),
];

// Test 1: Normalization of Poisson grid (>= 12x12)
const v2 = computeV2MatchParameters(upcomingMatch, history5, { referenceTimeMs: refMs });
const dc = v2.dixonColes;
assert.ok(dc.maxGoalsUsed + 1 >= 12, `Grille doit être ≥ 12×12 (trouvé ${dc.gridDimensions})`);
assert.ok(dc.gridCellsCount >= 144, `Minimum 144 cellules attendues (trouvé ${dc.gridCellsCount})`);
assert.ok(Math.abs(dc.normalizedSumCheckPct - 100) <= 0.001, `Somme normalisée doit être 100% (trouvé ${dc.normalizedSumCheckPct}%)`);
console.log(`TEST 1 PASS: Grille Poisson ${dc.gridDimensions} (${dc.gridCellsCount} cellules) normalisée à ${dc.normalizedSumCheckPct}% (masse brute ${dc.probabilityMassCapturedPct}%).`);

// Test 2: Ranking of Top 10 exact scores
assert.equal(dc.top10Scores.length, 10, 'Doit retourner exactement 10 scores exacts');
for (let i = 0; i < 9; i++) {
  assert.ok(dc.top10Scores[i].prob >= dc.top10Scores[i + 1].prob - 1e-12, `Top 10 non trié au rang ${i}`);
}
console.log(`TEST 2 PASS: Top 10 scores exacts classés décroissant (${dc.top10Scores.slice(0, 5).map((s) => `${s.home}-${s.away}:${(s.prob * 100).toFixed(2)}%`).join(', ')}...).`);

// Test 3: 1 / N / 2 = 100%
assert.ok(Math.abs(dc.p1 + dc.px + dc.p2 - 100) <= 0.2, `1+N+2=${dc.p1 + dc.px + dc.p2}`);
console.log(`TEST 3 PASS: 1/N/2 = ${dc.p1}% + ${dc.px}% + ${dc.p2}% = ${(dc.p1 + dc.px + dc.p2).toFixed(1)}%.`);

// Test 4: Plus/Moins 0.5 -> 4.5 = 100%
for (const line of [0.5, 1.5, 2.5, 3.5, 4.5]) {
  const row = dc.overUnderLines.find((r) => r.line === line);
  assert.ok(row, `Ligne ${line} manquante`);
  assert.ok(Math.abs(row.overPct + row.underPct - 100) <= 0.1, `O/U ${line} somme=${row.overPct + row.underPct}`);
}
console.log('TEST 4 PASS: Plus/Moins 0.5 à 4.5 = 100.0% sur chaque ligne.');

// Test 5: BTTS OUI + NON = 100%
assert.ok(Math.abs(dc.bttsPct + dc.bttsNoPct - 100) <= 0.1, `BTTS somme=${dc.bttsPct + dc.bttsNoPct}`);
console.log(`TEST 5 PASS: BTTS OUI (${dc.bttsPct}%) + NON (${dc.bttsNoPct}%) = ${(dc.bttsPct + dc.bttsNoPct).toFixed(1)}%.`);

// Test 6: Lambda coherence (grid expected goals match lambdas closely when rho=0)
const indep = computeDixonColesDistribution(2.15, 1.05, 0);
assert.ok(Math.abs(indep.gridExpectedHome - 2.15) < 0.01, `E[H]=${indep.gridExpectedHome} vs 2.15`);
assert.ok(Math.abs(indep.gridExpectedAway - 1.05) < 0.01, `E[A]=${indep.gridExpectedAway} vs 1.05`);
assert.ok(v2.opponentStrength && v2.opponentStrength.homeOpponentsAnalyzed >= 2, 'SOS doit analyser les vrais adversaires');
console.log(`TEST 6 PASS: Cohérence λ vérifiée (ΔDom=${indep.lambdaHomeGap}, ΔExt=${indep.lambdaAwayGap}) + SOS actif (${v2.opponentStrength.homeOpponentsAnalyzed} adv. Dom / ${v2.opponentStrength.awayOpponentsAnalyzed} adv. Ext).`);

// Test 7: Separate 1st half calculation strictly from score.halfTime
const fullAnalysis = generateStatisticalAnalysis(upcomingMatch, history5);
assert.equal(fullAnalysis.halfTimePrediction.available, true, '1ère MT doit être disponible quand score.halfTime officiel présent');
assert.equal(fullAnalysis.halfTimePrediction.exactScores.length, 3, '1ère MT doit exposer 3 scores exacts');
assert.ok(fullAnalysis.halfTimePrediction.probabilities.bttsYes && fullAnalysis.halfTimePrediction.probabilities.bttsNo, '1ère MT BTTS OUI/NON requis');
assert.ok(fullAnalysis.halfTimePrediction.doubleChance?.choice1X, '1ère MT double chance requise');
assert.ok(fullAnalysis.exactScoresTop10.length === 10, 'generateStatisticalAnalysis doit exposer exactScoresTop10 (10 scores)');
assert.ok(fullAnalysis.qualityIndicators?.dataQuality.isProbability === false, 'Qualité données jamais une probabilité');
assert.ok(fullAnalysis.qualityIndicators?.forecastConfidence?.isProbability === false, 'Confiance pronostic jamais une probabilité');

// V4.0.6 Single Source of Truth checks: 1/N/2, DC, O/U, BTTS, Top 10, HT & gridDimensions
const p1Disp = parseFloat(fullAnalysis.probabilities.homeWin);
const pxDisp = parseFloat(fullAnalysis.probabilities.draw);
const p2Disp = parseFloat(fullAnalysis.probabilities.awayWin);
assert.equal(Number((p1Disp + pxDisp + p2Disp).toFixed(1)), 100.0, '1+N+2 affiché doit égaler exactement 100.0%');
assert.equal(parseFloat(fullAnalysis.doubleChance.choice1X.estimatedProbability), Number((p1Disp + pxDisp).toFixed(1)), '1X doit égaler 1+N');
assert.equal(parseFloat(fullAnalysis.doubleChance.choiceX2.estimatedProbability), Number((pxDisp + p2Disp).toFixed(1)), 'X2 doit égaler N+2');
assert.equal(parseFloat(fullAnalysis.doubleChance.choice12.estimatedProbability), Number((p1Disp + p2Disp).toFixed(1)), '12 doit égaler 1+2');
const topKey = fullAnalysis.qualityIndicators.statisticalProbability.topOutcome1N2;
const topExpected = topKey === '1' ? p1Disp : topKey === '2' ? p2Disp : pxDisp;
assert.equal(fullAnalysis.qualityIndicators.statisticalProbability.topOutcome1N2Pct, topExpected, 'Probabilité carte qualité doit correspondre exactement à probabilities');
assert.equal(fullAnalysis.exactScoresEstimated[0].score, fullAnalysis.exactScoresTop10[0].score, 'Top 3 et Top 10 doivent partager exactement le même #1');
assert.equal(fullAnalysis.poissonParameters.gridDimensions, fullAnalysis.v2Engine.dixonColes.gridDimensions, 'Grille FT unifiée');
assert.equal(fullAnalysis.halfTimePrediction.gridDimensions, fullAnalysis.v2Engine.halfTimeDixonColes.gridDimensions, 'Grille HT unifiée');
assert.equal(fullAnalysis.halfTimePrediction.probabilities.home, `${fullAnalysis.v2Engine.halfTimeDixonColes.p1}%`, '1ère MT unifiée (home)');
assert.equal(fullAnalysis.halfTimePrediction.probabilities.draw, `${fullAnalysis.v2Engine.halfTimeDixonColes.px}%`, '1ère MT unifiée (draw)');
assert.equal(fullAnalysis.halfTimePrediction.probabilities.away, `${fullAnalysis.v2Engine.halfTimeDixonColes.p2}%`, '1ère MT unifiée (away)');
assert.ok(!fullAnalysis.confidence.disclaimer.includes('12×12'), 'Disclaimer ne doit plus coder 12×12 en dur');

// Missing HT must NOT deduce from fullTime!
const noHtHistory = history5.map((m) => ({
  ...m,
  score: { fullTime: m.score.fullTime, halfTime: { home: null, away: null } },
}));
const noHtAnalysis = generateStatisticalAnalysis(upcomingMatch, noHtHistory);
assert.equal(noHtAnalysis.halfTimePrediction.available, false, 'Sans score.halfTime officiel, 1ère MT doit être indisponible');
assert.equal(noHtAnalysis.halfTimePrediction.exactScores.length, 0, 'Aucun score HT ne doit être fabriqué');
console.log('TEST 7 PASS: 1ère MT calculée séparément (3 scores HT, BTTS HT, DC HT) & refus honnête sans score.halfTime officiel.');

// Test 8: Incomplete history (2/5) displays 2/5 and lowers quality score
const partial2 = [history5[0], history5[1], history5[5], history5[6]];
const partialAnalysis = generateStatisticalAnalysis(upcomingMatch, partial2);
assert.equal(partialAnalysis.insufficientData, false);
assert.equal(partialAnalysis.sampleSizes.homeFinishedMatches, 2);
assert.equal(partialAnalysis.sampleSizes.awayFinishedMatches, 2);
assert.ok(partialAnalysis.dataCompletenessNote.includes('2/5'), 'Doit afficher explicitement 2/5');
assert.ok(
  partialAnalysis.confidence.percentage <= 49,
  `Qualité 2/5 (${partialAnalysis.confidence.percentage}) doit être plafonnée <= 49/100`,
);
assert.equal(partialAnalysis.decision, 'PASSER', 'Historique 2/5 doit émettre PASSER');
assert.equal(partialAnalysis.qualityIndicators.forecastConfidence.decision, 'PASSER', 'forecastConfidence doit émettre PASSER sur 2/5');
assert.ok(partialAnalysis.qualityIndicators.dataQuality.capApplied, 'capApplied doit justifier le plafonnement');
assert.ok(partialAnalysis.qualityIndicators.modelConfidence.sampleWarning?.includes('2/5'));
console.log(`TEST 8 PASS: Historique partiel 2/5 plafonné à ${partialAnalysis.confidence.percentage}/100 (PASSER) vs 5/5 ${fullAnalysis.confidence.percentage}/100 (${fullAnalysis.decision}).`);

// Test 9 & 10: No fake matches & no fake stats (corners unavailable when API absent)
const tinyAnalysis = generateStatisticalAnalysis(upcomingMatch, [history5[0]]);
assert.equal(tinyAnalysis.insufficientData, true, 'Moins de 2 matchs réels doit refuser honnêtement');
const cornersEmpty = computeCornersAnalysis([], [], 'football-data.org API V4');
assert.equal(cornersEmpty.available, false);
assert.ok(cornersEmpty.statusLabel.toUpperCase().includes('INDISPONIBLE'));
const appCode = fs.readFileSync('src/App.tsx', 'utf8');
assert.ok(!appCode.includes('API_FOOTBALL_KEY='), 'Aucune clé API_FOOTBALL_KEY dans src/App.tsx');
console.log('TEST 9 & 10 PASS: Zéro match fictif, zéro statistique fictive, corners DONNÉES INDISPONIBLES, aucune clé exposée.');

// Test 11: API error handling check (source verification)
const fbCode = fs.readFileSync('services/footballService.ts', 'utf8');
assert.ok(fbCode.includes('INVALID_API_KEY') && fbCode.includes('ACCOUNT_SUSPENDED'), 'Gestion explicite INVALID_API_KEY & ACCOUNT_SUSPENDED');
console.log('TEST 11 PASS: Gestion explicite des erreurs API vérifiée.');

// Test 12: Owner ARON73 / DRABO ARON preserved
const srvCode = fs.readFileSync('server.ts', 'utf8');
assert.ok(srvCode.includes('DRABO ARON') && srvCode.includes('ARON73') && srvCode.includes('ADMIN_LIFETIME'), 'Propriétaire ARON73 ADMIN_LIFETIME préservé');
console.log('TEST 12 PASS: Accès propriétaire DRABO ARON / ARON73 ADMIN + VIP à vie préservés.');

// Test 13: Android V4.0.6 (69 files, versionCode 16, versionName 4.0.6, Top 10, WhatsApp, 9 screens, SafeJson)
const zip1 = 'public/DRABO73-ANDROID-V4.0.6.zip';
const zip2 = 'DRABO73_LIVRAISON_FINALE/DRABO73-ANDROID-V4.0.6.zip';
const h1 = crypto.createHash('sha256').update(fs.readFileSync(zip1)).digest('hex');
const h2 = crypto.createHash('sha256').update(fs.readFileSync(zip2)).digest('hex');
assert.equal(h1, h2, 'Miroirs ZIP V4.0.6 identiques');
const pyOut = execFileSync('python3', [
  '-c',
  `import zipfile
with zipfile.ZipFile("${zip1}") as z:
    names = z.namelist()
    assert len(names) == 69, len(names)
    g = z.read("app/build.gradle.kts").decode()
    assert 'applicationId = "com.drabo73.vip.pronos"' in g
    assert 'versionCode = 16' in g
    assert 'versionName = "4.0.6"' in g
    c = z.read("app/src/main/java/com/drabo73/vip/pronos/util/Constants.kt").decode()
    assert 'APP_VERSION_NAME = "4.0.6"' in c and 'APP_VERSION_CODE = 16' in c
    assert 'WHATSAPP_GROUP_URL' in c
    s = z.read("app/src/main/res/values/strings.xml").decode()
    assert 'Version 4.0.6' in s
    pr = z.read("app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt").decode()
    assert pr.count("exactScoresTop10") == 3
    assert "forecastConfidence" in pr and "gridDimensions" in pr
    assert ".getAsJsonObject(" not in pr and ".getAsJsonArray(" not in pr
    pf = z.read("app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt").decode()
    assert "TOP 10 SCORES EXACTS" in pf and "Confiance pronostic" in pf
    print("OK")`,
], { encoding: 'utf8' }).trim();
assert.equal(pyOut, 'OK');
console.log(`TEST 13 PASS: Android V4.0.6 vérifié (69 fichiers, versionCode 16, com.drabo73.vip.pronos, Top 10, WhatsApp, SHA-256 ${h1.slice(0, 12)}…).`);

// Test 14: Render compatibility checks
assert.ok(srvCode.includes("version: '4.0.6'") && srvCode.includes('/DRABO73-ANDROID-V4.0.6.zip'), 'server.ts prêt pour Render V4.0.6');
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
assert.equal(pkg.version, '4.0.6', 'package.json doit être en 4.0.6');
const wf = fs.readFileSync('public/android-apk.yml', 'utf8');
assert.ok(wf.includes('versionCode = 16') && wf.includes('versionName = "4.0.6"') && wf.includes('exactScoresTop10'), 'workflow Actions V4.0.6');
console.log('TEST 14 PASS: Compatibilité serveur Render V4.0.6, package.json et workflow GitHub Actions vérifiés.');

console.log('\nALL_14_V405_MISSION_TESTS_PASSED');
