/**
 * Vérification automatisée du moteur prédictif V5 Expert (v5-expert-router).
 * Utilise des données synthétiques strictement isolées pour les tests unitaires
 * d'invariants mathématiques, de non-fuite temporelle et de compatibilité.
 * Ne représente JAMAIS une performance réelle de production.
 */
import assert from 'node:assert/strict';
import {
  ENGINE_V5_VERSION,
  FALLBACK_V5_PARAMS,
  V5_MIN_GLOBAL_CAL_SAMPLES,
  V5_MIN_LEAGUE_CAL_SAMPLES,
  computeContextAuditV5,
  computeV5MatchPrediction,
  buildVipMarketPicksV5,
  runMultiWindowV5Backtest,
} from '../services/poissonEngineV5.ts';
import { computeV2MatchParameters } from '../services/poissonEngineV2.ts';
import { computeV3MatchPrediction } from '../services/poissonEngineV3.ts';
import { computeV4MatchPrediction } from '../services/poissonEngineV4.ts';
import { generateStatisticalAnalysis } from '../services/footballService.ts';

function buildDeterministicHistory(count = 180) {
  const teams = [
    { id: 1, name: 'Team Alpha' },
    { id: 2, name: 'Team Beta' },
    { id: 3, name: 'Team Gamma' },
    { id: 4, name: 'Team Delta' },
    { id: 5, name: 'Team Epsilon' },
    { id: 6, name: 'Team Zeta' },
    { id: 7, name: 'Team Eta' },
    { id: 8, name: 'Team Theta' },
  ];
  const baseTs = Date.UTC(2026, 0, 1, 15, 0, 0);
  const rows = [];
  for (let i = 0; i < count; i++) {
    const hIdx = i % teams.length;
    const aIdx = (i + 1 + Math.floor(i / teams.length) % (teams.length - 1)) % teams.length;
    const home = teams[hIdx];
    const away = teams[aIdx];
    const ftH = (hIdx < 3 ? 2 : 1) + ((i * 7) % 3 === 0 ? 1 : 0) - ((i * 5) % 4 === 0 ? 1 : 0);
    const ftA = (aIdx < 3 ? 1 : 0) + ((i * 3) % 2 === 0 ? 1 : 0);
    const htH = Math.min(ftH, Math.floor((ftH + (i % 2)) / 2));
    const htA = Math.min(ftA, Math.floor((ftA + ((i + 1) % 2)) / 2));
    const compCode = i % 3 === 0 ? 'PD' : 'PL';
    const compName = compCode === 'PD' ? 'La Liga' : 'Premier League';
    rows.push({
      id: 900000 + i,
      utcDate: new Date(baseTs + i * 12 * 3600 * 1000).toISOString(),
      status: 'FINISHED',
      competition: { code: compCode, name: compName },
      homeTeam: home,
      awayTeam: away,
      score: {
        fullTime: { home: Math.max(0, ftH), away: Math.max(0, ftA) },
        halfTime: { home: Math.max(0, htH), away: Math.max(0, htA) },
      },
    });
  }
  return rows;
}

const history = buildDeterministicHistory(160);
const historyNoHT = history.map((m) => ({
  ...m,
  score: { fullTime: m.score.fullTime },
}));
const targetMatch = {
  id: 999999,
  utcDate: new Date(Date.UTC(2026, 3, 1, 18, 0, 0)).toISOString(),
  status: 'TIMED',
  competition: { code: 'PL', name: 'Premier League' },
  homeTeam: { id: 1, name: 'Team Alpha' },
  awayTeam: { id: 5, name: 'Team Epsilon' },
};
const refMs = Date.parse(targetMatch.utcDate);

// 1. Audit contextuel explicite (blessures/compos/xG N/D + 4 niveaux)
{
  const v2 = computeV2MatchParameters(targetMatch, history, { referenceTimeMs: refMs });
  const v3 = computeV3MatchPrediction(targetMatch, history, { referenceTimeMs: refMs });
  const v4 = computeV4MatchPrediction(targetMatch, history, { referenceTimeMs: refMs });
  const ctx = computeContextAuditV5({ v2, v3, v4, rawP1: 0.45, rawPX: 0.28, rawP2: 0.27 });

  assert.equal(ctx.audit.injuriesAvailable, false);
  assert.equal(ctx.audit.injuriesStatus, 'UNKNOWN_NOT_PROVIDED');
  assert.equal(ctx.audit.lineupsAvailable, false);
  assert.equal(ctx.audit.lineupsStatus, 'MISSING_NOT_PROVIDED');
  assert.ok(ctx.audit.missingDataFlags.includes('BLESSURES_INCONNUES'));
  assert.ok(ctx.audit.missingDataFlags.includes('COMPOSITIONS_MANQUANTES'));
  assert.ok(['JOUABLE', 'PRUDENT', 'TRÈS PRUDENT', 'PASSER'].includes(ctx.tier));
  assert.ok(ctx.gateScore >= 0 && ctx.gateScore <= 100);
  console.log(`[PASS 1] Context audit V5 OK (tier=${ctx.tier}, gateScore=${ctx.gateScore}, flags=${ctx.audit.missingDataFlags.join(',')})`);
}

// 2. Prédiction V5 : invariants de probabilité + absence de 1H/2H fictif
{
  const p = computeV5MatchPrediction(targetMatch, history, { referenceTimeMs: refMs });
  assert.equal(p.engineVersion, ENGINE_V5_VERSION);
  assert.ok(Math.abs(p.markets.outcome1N2.sumCheckPct - 100) <= 0.2, `1N2 sum=${p.markets.outcome1N2.sumCheckPct}`);
  assert.ok(Math.abs((p.markets.overUnder.over2_5Pct + p.markets.overUnder.under2_5Pct) - 100) <= 0.2);
  assert.ok(Math.abs((p.markets.btts.yesPct + p.markets.btts.noPct) - 100) <= 0.2);
  assert.equal(p.markets.firstHalf.available, true);
  assert.equal(p.markets.secondHalf.available, true);
  assert.equal(p.confidence.leagueCalibrationApplied, false);

  // Sans score halfTime officiel : AUCUNE donnée 1H ou 2H inventée
  const pNoHT = computeV5MatchPrediction(targetMatch, historyNoHT, { referenceTimeMs: refMs });
  assert.equal(pNoHT.markets.firstHalf.available, false);
  assert.equal(pNoHT.markets.firstHalf.over0_5Pct, null);
  assert.equal(pNoHT.markets.secondHalf.available, false);
  assert.equal(pNoHT.markets.secondHalf.over0_5Pct, null);
  assert.ok(pNoHT.contextAudit.missingDataFlags.includes('SCORE_1H_OFFICIEL_ABSENT'));
  console.log(`[PASS 2] V5 match invariants + no fake 1H/2H OK (1N2=${p.markets.outcome1N2.homeWinPct}/${p.markets.outcome1N2.drawPct}/${p.markets.outcome1N2.awayWinPct})`);
}

// 3. Garde d'échantillon minimum par ligue (< 60 => non appliqué) & routage par marché
{
  const customParams = {
    ...FALLBACK_V5_PARAMS,
    byLeague: {
      PL: { code: 'PL', samplesUsed: 42, weightApplied: 0, outcome1N2Temp: 1.0, over25Shift: 0, bttsShift: 0, applied: false },
      PD: { code: 'PD', samplesUsed: V5_MIN_LEAGUE_CAL_SAMPLES + 5, weightApplied: 0.45, outcome1N2Temp: 1.05, over25Shift: -0.02, bttsShift: 0.01, applied: true },
    },
    selectedEngineByMarket: {
      ...FALLBACK_V5_PARAMS.selectedEngineByMarket,
      outcome1N2: 'V2',
      btts: 'V3',
    },
  };
  const pPL = computeV5MatchPrediction(targetMatch, history, { referenceTimeMs: refMs, learnedParams: customParams });
  const v2 = computeV2MatchParameters(targetMatch, history, { referenceTimeMs: refMs });
  const v3 = computeV3MatchPrediction(targetMatch, history, { referenceTimeMs: refMs });
  assert.equal(pPL.confidence.leagueCalibrationApplied, false);
  assert.equal(pPL.markets.outcome1N2.engineSource, 'V2');
  assert.ok(Math.abs(pPL.markets.outcome1N2.homeWinPct - Number(v2.dixonColes.p1Raw.toFixed(1))) <= 0.1);
  assert.equal(pPL.markets.btts.engineSource, 'V3');
  assert.ok(Math.abs(pPL.markets.btts.yesPct - v3.ensembleProbabilities.bttsYesPct) <= 0.1);

  const pdMatch = { ...targetMatch, competition: { code: 'PD', name: 'La Liga' } };
  const pPD = computeV5MatchPrediction(pdMatch, history, { referenceTimeMs: refMs, learnedParams: customParams });
  assert.equal(pPD.confidence.leagueCalibrationApplied, true);
  console.log(`[PASS 3] League guard (minGlobal=${V5_MIN_GLOBAL_CAL_SAMPLES}, minLeague=${V5_MIN_LEAGUE_CAL_SAMPLES}) + market router OK`);
}

// 4. Rétrocompatibilité generateStatisticalAnalysis + buildVipMarketPicksV5
{
  const analysis = generateStatisticalAnalysis(targetMatch, history);
  assert.equal(analysis.engineVersion, 'v2-dixon-coles', 'MUST keep engineVersion v2-dixon-coles');
  assert.equal(analysis.engineV5Version, ENGINE_V5_VERSION);
  assert.ok(analysis.engineV5);
  assert.ok(analysis.contextAudit);
  assert.equal(analysis.contextAudit.injuriesAvailable, false);
  assert.ok(Array.isArray(analysis.vipPicksV5));
  const picks = buildVipMarketPicksV5(analysis);
  assert.ok(picks.length <= 6);
  for (const pk of picks) {
    assert.equal(pk.engineVersion, ENGINE_V5_VERSION);
    assert.ok(['V2', 'V3', 'V4', 'V5'].includes(pk.engineSource));
    assert.ok(pk.probabilityPct >= 58 && pk.probabilityPct <= 96);
    assert.ok(['JOUABLE', 'PRUDENT', 'TRÈS PRUDENT', 'PASSER'].includes(pk.confidenceTier));
  }
  console.log(`[PASS 4] Backward compatibility + vipPicksV5 OK (picks=${picks.length})`);
}

// 5. Backtest chronologique multi-fenêtres W1/W2/W3 (mêmes matchs exacts V2/V3/V4/V5)
{
  const t0 = Date.now();
  const bt = runMultiWindowV5Backtest(history);
  const elapsedMs = Date.now() - t0;

  assert.equal(bt.status, 'OK');
  assert.equal(bt.engineVersion, ENGINE_V5_VERSION);
  assert.equal(bt.zeroFutureLeakageGuaranteed, true);
  assert.equal(bt.windows.length, 3);
  assert.deepEqual(bt.windows.map((w) => w.label), ['W1', 'W2', 'W3']);

  // Non-chevauchement chronologique strict entre W1, W2 et W3
  assert.ok(Date.parse(bt.windows[0].toUtc) <= Date.parse(bt.windows[1].fromUtc));
  assert.ok(Date.parse(bt.windows[1].toUtc) <= Date.parse(bt.windows[2].fromUtc));

  // Comparaison sur EXACTEMENT les mêmes matchs
  const { V2, V3, V4, V5 } = bt.comparison;
  assert.equal(V2.matchesEvaluated, V3.matchesEvaluated);
  assert.equal(V3.matchesEvaluated, V4.matchesEvaluated);
  assert.equal(V4.matchesEvaluated, V5.matchesEvaluated);
  assert.ok(V5.matchesEvaluated > 0);
  assert.ok(V5.outcome1N2.hitRateCI95Pct !== null);
  assert.ok(V5.byCompetition.length >= 2);
  assert.equal(V5.byWindow.length, 3);
  assert.equal(bt.confidenceTierAudit.length, 4);
  assert.ok(['V2', 'V3', 'V4', 'V5'].includes(bt.comparison.primaryEngineSelected));

  // Bornes stabilisées respectées (plus de saturation 0.80 / ±0.20)
  for (const cal of [
    bt.learnedParams.cal1N2,
    bt.learnedParams.calOu15,
    bt.learnedParams.calOu25,
    bt.learnedParams.calOu35,
    bt.learnedParams.calBtts,
    bt.learnedParams.calHt05,
    bt.learnedParams.calSh05,
  ]) {
    assert.ok(cal.temp >= 0.90 && cal.temp <= 1.25, `temp out of stabilized bounds: ${cal.temp}`);
    assert.ok(cal.shift >= -0.10 && cal.shift <= 0.10, `shift out of stabilized bounds: ${cal.shift}`);
  }
  console.log(
    `[PASS 5] Multi-window W1/W2/W3 backtest OK in ${elapsedMs}ms (n=${V5.matchesEvaluated}, primary=${bt.comparison.primaryEngineSelected}, avgCoreBrier V2=${bt.comparison.avgCoreBrier.V2} V3=${bt.comparison.avgCoreBrier.V3} V4=${bt.comparison.avgCoreBrier.V4} V5=${bt.comparison.avgCoreBrier.V5})`,
  );
}

console.log('ALL V5 CHECKS PASSED (5/5)');
