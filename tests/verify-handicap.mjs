import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import {
  ASIAN_HANDICAP_LINES,
  EUROPEAN_HANDICAP_LINES,
  computeDixonColesDistribution,
  computeHandicapAnalysis,
  computeHandicapAnalysisFromCells,
  computeV2MatchParameters,
} from '../services/poissonEngineV2.ts';
import { generateStatisticalAnalysis } from '../services/footballService.ts';

console.log('=== VERIFICATION MODULE HANDICAP DRABO73 VIP PRONOS V4.0.6 ===\n');

// 1. Deterministic hand-verified settlement test (exact quarter-line math)
const toyCells = [
  { home: 0, away: 0, prob: 0.15 }, // draw
  { home: 1, away: 0, prob: 0.25 }, // +1
  { home: 2, away: 0, prob: 0.20 }, // +2
  { home: 0, away: 1, prob: 0.20 }, // -1
  { home: 1, away: 2, prob: 0.10 }, // -1
  { home: 3, away: 0, prob: 0.10 }, // +3
];
const toy = computeHandicapAnalysisFromCells(toyCells, {
  homeTeamName: 'DomTest',
  awayTeamName: 'ExtTest',
  gridDimensions: 'toy',
  rho: 0,
});
const findAh = (side, line) => toy.asian[side].find((r) => r.line === line);
// AH Home 0: win (+1,+2,+3)=55%, push (0)=15%, loss (-1)=30%
assert.equal(findAh('home', 0).winPct, 55.0);
assert.equal(findAh('home', 0).pushPct, 15.0);
assert.equal(findAh('home', 0).lossPct, 30.0);
// AH Home -0.25 (split 0 & -0.5): +1/+2/+3 -> win 55%, 0 -> halfLoss 15%, -1 -> loss 30%
assert.equal(findAh('home', -0.25).winPct, 55.0);
assert.equal(findAh('home', -0.25).halfLossPct, 15.0);
assert.equal(findAh('home', -0.25).lossPct, 30.0);
// AH Home +0.25 (split 0 & +0.5): +1/+2/+3 -> win 55%, 0 -> halfWin 15%, -1 -> loss 30%
assert.equal(findAh('home', 0.25).winPct, 55.0);
assert.equal(findAh('home', 0.25).halfWinPct, 15.0);
assert.equal(findAh('home', 0.25).lossPct, 30.0);
// AH Home -0.75 (split -0.5 & -1): +2/+3 -> win 30%, +1 -> halfWin 25%, 0/-1 -> loss 45%
assert.equal(findAh('home', -0.75).winPct, 30.0);
assert.equal(findAh('home', -0.75).halfWinPct, 25.0);
assert.equal(findAh('home', -0.75).lossPct, 45.0);
// AH Home -1.25 (split -1 & -1.5): +2/+3 -> win 30%, +1 -> halfLoss 25%, 0/-1 -> loss 45%
assert.equal(findAh('home', -1.25).winPct, 30.0);
assert.equal(findAh('home', -1.25).halfLossPct, 25.0);
assert.equal(findAh('home', -1.25).lossPct, 45.0);
// AH Home -2: +3 -> win 10%, +2 -> push 20%, rest -> loss 70%
assert.equal(findAh('home', -2).winPct, 10.0);
assert.equal(findAh('home', -2).pushPct, 20.0);
assert.equal(findAh('home', -2).lossPct, 70.0);
// EH -1: adj>a (+2,+3)=30%, adj=a (+1)=25%, adj<a (0,-1)=45%
const ehM1 = toy.european.find((e) => e.line === -1);
assert.equal(ehM1.homePct, 30.0);
assert.equal(ehM1.drawPct, 25.0);
assert.equal(ehM1.awayPct, 45.0);
console.log('TEST 1 PASS: Règles de règlement exactes (0, ±0.25, -0.75, -1.25, -2, EH -1) validées à la décimale.');

// 2. Full Dixon-Coles distribution: exact 100.0% sum, 15 AH lines, 4 EH lines, symmetry & 1N2 identities
const hc = computeHandicapAnalysis(2.15, 1.05, -0.04, 'Arsenal FC', 'Chelsea FC');
const dc = computeDixonColesDistribution(2.15, 1.05, -0.04);
assert.equal(hc.asian.lines.length, 15);
assert.equal(hc.asian.home.length, 15);
assert.equal(hc.asian.away.length, 15);
assert.equal(hc.european.length, 4);
assert.deepEqual([...hc.asian.lines], [...ASIAN_HANDICAP_LINES]);
assert.deepEqual(hc.european.map((e) => e.line), [...EUROPEAN_HANDICAP_LINES]);

for (const side of ['home', 'away']) {
  for (const row of hc.asian[side]) {
    const sum = Number((row.winPct + row.halfWinPct + row.pushPct + row.halfLossPct + row.lossPct).toFixed(1));
    assert.equal(sum, 100.0, `AH ${side} ${row.label} sum=${sum}`);
    assert.equal(row.sumCheckPct, 100.0);
  }
}
for (const er of hc.european) {
  const sum = Number((er.homePct + er.drawPct + er.awayPct).toFixed(1));
  assert.equal(sum, 100.0, `EH ${er.label} sum=${sum}`);
  assert.equal(er.sumCheckPct, 100.0);
}
// Symmetry: AH Home(h) <-> AH Away(-h)
for (const line of ASIAN_HANDICAP_LINES) {
  const hRow = hc.asian.home.find((r) => r.line === line);
  const aRow = hc.asian.away.find((r) => r.line === -line);
  assert.ok(hRow && aRow);
  assert.ok(Math.abs(hRow.raw.win - aRow.raw.loss) < 0.001, `Symmetry win/loss failed for ${line}`);
  assert.ok(Math.abs(hRow.raw.halfWin - aRow.raw.halfLoss) < 0.001, `Symmetry halfWin/halfLoss failed for ${line}`);
  assert.ok(Math.abs(hRow.raw.push - aRow.raw.push) < 0.001, `Symmetry push failed for ${line}`);
}
// Identity with 1N2 / DC
assert.ok(Math.abs(hc.asian.home.find((r) => r.line === -0.5).raw.win - dc.p1Raw) < 0.01, 'AH -0.5 win == 1');
assert.ok(Math.abs(hc.asian.home.find((r) => r.line === 0.5).raw.win - dc.p1XRaw) < 0.01, 'AH +0.5 win == 1X');
assert.ok(Math.abs(hc.asian.home.find((r) => r.line === 0).raw.push - dc.pxRaw) < 0.01, 'AH 0 push == N');
console.log(`TEST 2 PASS: 15 lignes AH (Dom/Ext) + 4 lignes EH (-1,-2,+1,+2) = 100.0% exact, symétrie & identités 1N2/DC vérifiées (${hc.gridDimensions}, ${hc.gridCellsUsed} cellules).`);

// 3. Integration inside generateStatisticalAnalysis (valid & insufficientData) + anti-repetition audit
const now = Date.now();
const mk = (id, daysAgo, hId, hName, aId, aName, fh, fa, hh, ha) => ({
  id,
  utcDate: new Date(now - daysAgo * 86_400_000).toISOString(),
  status: 'FINISHED',
  competition: { code: 'PL', name: 'Premier League' },
  homeTeam: { id: hId, name: hName },
  awayTeam: { id: aId, name: aName },
  score: { fullTime: { home: fh, away: fa }, halfTime: { home: hh, away: ha } },
});
const hist = [
  mk(1, 2, 100, 'Alpha FC', 201, 'Opp1', 3, 0, 1, 0),
  mk(2, 6, 202, 'Opp2', 100, 'Alpha FC', 0, 2, 0, 1),
  mk(3, 10, 100, 'Alpha FC', 203, 'Opp3', 4, 1, 2, 0),
  mk(4, 14, 204, 'Opp4', 100, 'Alpha FC', 1, 3, 0, 1),
  mk(5, 18, 100, 'Alpha FC', 205, 'Opp5', 2, 0, 1, 0),
  mk(6, 3, 300, 'Beta FC', 201, 'Opp1', 1, 2, 0, 1),
  mk(7, 7, 202, 'Opp2', 300, 'Beta FC', 3, 0, 1, 0),
  mk(8, 11, 300, 'Beta FC', 203, 'Opp3', 0, 2, 0, 1),
  mk(9, 15, 204, 'Opp4', 300, 'Beta FC', 2, 1, 1, 0),
  mk(10, 19, 300, 'Beta FC', 205, 'Opp5', 1, 1, 0, 0),
];
const match = {
  id: 99001,
  utcDate: new Date(now + 86_400_000).toISOString(),
  competition: { code: 'PL', name: 'Premier League' },
  homeTeam: { id: 100, name: 'Alpha FC', shortName: 'Alpha' },
  awayTeam: { id: 300, name: 'Beta FC', shortName: 'Beta' },
};
const full = generateStatisticalAnalysis(match, hist);
assert.equal(full.handicapAnalysis.available, true);
assert.equal(full.handicapAnalysis.asian.home.length, 15);
assert.equal(full.handicapAnalysis.european.length, 4);
assert.ok(full.v2Engine.scoreProfile.antiRepetitionNote.length > 10);
assert.ok(full.v2Engine.scoreProfile.topScoreEntropyBits > 0);
assert.ok(full.v2Engine.scoreProfile.top1Score !== '1 - 1' && full.v2Engine.scoreProfile.top1Score !== '2 - 1', `Attendu score offensif dominant, reçu ${full.v2Engine.scoreProfile.top1Score}`);
assert.ok(Array.isArray(full.vipPicks) && full.vipPicks.some((p) => p.marketGroup === 'HANDICAP'), 'vipPicks doit inclure des sélections HANDICAP');

const insuff = generateStatisticalAnalysis(match, [hist[0]]);
assert.equal(insuff.insufficientData, true);
assert.equal(insuff.handicapAnalysis.available, false);
assert.equal(insuff.handicapAnalysis.asian.home.length, 0);
console.log(`TEST 3 PASS: Intégration generateStatisticalAnalysis + VIP (score #1=${full.v2Engine.scoreProfile.top1Score}, entropie=${full.v2Engine.scoreProfile.topScoreEntropyBits} bits, ρ=${full.v2Engine.scoreProfile.rhoApplied}) & refus honnête si insuffisant.`);

// 4. Web & Android V4.0.6 Handicap integration + security check
const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
assert.ok(appSrc.includes('HANDICAP ASIATIQUE') && appSrc.includes('Handicap Européen') && appSrc.includes('Handicap VIP'));
assert.ok(!appSrc.includes('API_FOOTBALL_KEY='));

const zip1 = 'public/DRABO73-ANDROID-V4.0.6.zip';
const zip2 = 'DRABO73_LIVRAISON_FINALE/DRABO73-ANDROID-V4.0.6.zip';
const h1 = crypto.createHash('sha256').update(fs.readFileSync(zip1)).digest('hex');
const h2 = crypto.createHash('sha256').update(fs.readFileSync(zip2)).digest('hex');
assert.equal(h1, h2);
const pyOut = execFileSync('python3', [
  '-c',
  `import zipfile
with zipfile.ZipFile("${zip1}") as z:
    assert len(z.namelist()) == 69
    pr = z.read("app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt").decode()
    assert "handicapAnalysis" in pr and "handicapSummaryText" in pr and "handicapVipText" in pr
    assert ".getAsJsonObject(" not in pr and ".getAsJsonArray(" not in pr
    pf = z.read("app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt").decode()
    assert "HANDICAP ASIATIQUE & EUROPÉEN" in pf and "handicapVipText" in pf
    print("OK")`,
], { encoding: 'utf8' }).trim();
assert.equal(pyOut, 'OK');
console.log(`TEST 4 PASS: Web + Android V4.0.6 (69 fichiers, SafeJson, SHA-256 ${h1.slice(0, 12)}…) vérifiés.\n`);

// 5. Mission Prioritaire V4 : Totaux par équipe, Handicap 1ère MT officiel, explications Handicap,
//    indicateurs statistiques sourcés, cohérence bloquante et parsing strict de la possession.
const { parseStrictPercentage, computeCornersAnalysis } = await import('../services/footballService.ts');
const ge = full.goalsEstimation;
assert.ok(ge.homeTeamTotal && ge.awayTeamTotal, 'homeTeamTotal/awayTeamTotal présents');
assert.equal(ge.homeTeamTotal.overUnderLines.length, 4);
assert.equal(ge.awayTeamTotal.overUnderLines.length, 4);
for (const side of [ge.homeTeamTotal, ge.awayTeamTotal]) {
  assert.ok(side.expectedGoals > 0);
  for (const tl of side.overUnderLines) {
    assert.equal(tl.sumCheckPct, 100, `teamTotal ${tl.line} sum === 100`);
  }
}

// Handicap explications gagnant / remboursé / perdant
for (const row of full.handicapAnalysis.asian.home) {
  assert.ok(row.explanation && row.explanation.includes('Gagnant') && row.explanation.includes('Remboursé') && row.explanation.includes('Perdant'));
}
for (const er of full.handicapAnalysis.european) {
  assert.ok(er.explanation && er.explanation.length > 20);
}

// Handicap 1ère MT basé STRICTEMENT sur score.halfTime officiel
assert.equal(full.halfTimePrediction.available, true);
assert.ok(full.halfTimePrediction.handicapAnalysis?.available, '1H handicap available when score.halfTime present');
for (const row of full.halfTimePrediction.handicapAnalysis.asian.home) {
  assert.equal(row.sumCheckPct, 100, `1H AH ${row.label} sum === 100`);
}

// Cohérence mathématique
assert.equal(full.consistencyCheck.isConsistent, true);
assert.equal(full.consistencyCheck.isBlocked, false);
assert.ok(Array.isArray(full.consistencyCheck.checksPerformed) && full.consistencyCheck.checksPerformed.length >= 5);

// 9 indicateurs statistiques sourcés + HONNÊTETÉ DONNÉES INDISPONIBLES
const expectedIndKeys = ['attack', 'defense', 'recentForm', 'opponentStrength', 'shots', 'shotsOnTarget', 'yellowCards', 'possession', 'historyQuality'];
for (const k of expectedIndKeys) {
  const ind = full.statisticalIndicators[k];
  assert.ok(ind && ind.label && ind.source && ind.statusLabel, `Indicator ${k} complete`);
}
assert.equal(full.statisticalIndicators.possession.statusLabel, 'DONNÉES INDISPONIBLES');
assert.equal(full.statisticalIndicators.shots.statusLabel, 'DONNÉES INDISPONIBLES');
assert.equal(full.statisticalIndicators.yellowCards.statusLabel, 'DONNÉES INDISPONIBLES');

// Parsing strict de la possession & computeCornersAnalysis
assert.equal(parseStrictPercentage('54%'), 54);
assert.equal(parseStrictPercentage('61.5 %'), 61.5);
assert.equal(parseStrictPercentage('120%'), null);
assert.equal(parseStrictPercentage('N/A'), null);
const makePossSample = (cFor, cAg, poss) => ({ cornersFor: cFor, cornersAgainst: cAg, possessionPctFor: poss, possessionPctAgainst: 100 - poss, isHome: true });
const cornersWithPoss = computeCornersAnalysis(
  [makePossSample(6, 4, 58), makePossSample(7, 3, 62), makePossSample(5, 5, 55)],
  [makePossSample(4, 6, 44), makePossSample(3, 7, 41), makePossSample(5, 4, 48)],
  'API-Football V3',
);
assert.equal(cornersWithPoss.available, true);
assert.equal(cornersWithPoss.extraStats?.possession?.available, true);
assert.ok(cornersWithPoss.extraStats.possession.homeAvgPct > 55 && cornersWithPoss.extraStats.possession.awayAvgPct < 48);

// Vérification Android V4.0.6 étendue
const pyOut5 = execFileSync('python3', [
  '-c',
  `import zipfile
with zipfile.ZipFile("${zip1}") as z:
    pr = z.read("app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt").decode()
    assert "teamTotalsSummaryText" in pr and "halfTimeHandicapText" in pr and "indicatorsSummaryText" in pr and "isBlockedInconsistent" in pr
    pf = z.read("app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt").decode()
    assert "TOTAUX DE BUTS PAR ÉQUIPE" in pf and "Handicap 1ère MT" in pf and "INDICATEURS STATISTIQUES" in pf
    print("OK")`,
], { encoding: 'utf8' }).trim();
assert.equal(pyOut5, 'OK');
console.log('TEST 5 PASS: Totaux Dom/Ext, Handicap 1ère MT officiel, explications, 9 indicateurs sourcés, cohérence & possession stricte vérifiés.\n');

console.log('ALL_HANDICAP_MODULE_TESTS_PASSED');
