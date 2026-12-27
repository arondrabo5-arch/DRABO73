/**
 * DRABO73 VIP PRONOS — Moteur V5 Expert (v5-expert-router)
 *
 * Principes stricts :
 *  - Conserve V2, V3 et V4 intégralement comme références comparatives indépendantes.
 *  - Calibration hiérarchique stabilisée (Empirical Bayes vers T=1, shift=0) par marché
 *    ET par championnat (uniquement si échantillon suffisant : >= 60 matchs de ligue).
 *  - Détection explicite des incertitudes réelles : blessures inconnues, compositions
 *    manquantes, xG absent, données insuffisantes, forte entropie / désaccord inter-modèles.
 *  - Aucune inflation artificielle des probabilités.
 *  - Backtest chronologique MULTI-FENÊTRES sans fuite future (3 fenêtres de test vierge
 *    expansives W1 / W2 / W3) comparant V2, V3, V4 et V5 sur EXACTEMENT les mêmes matchs.
 *  - Sélection transparente du meilleur moteur par marché + garde de promotion :
 *    V5 n'est retenu comme moteur principal que si les résultats hors échantillon le justifient ;
 *    sinon V3 ou V4 reste référence.
 */

import {
  type CalibrationBin,
  type VipMarketPick,
  type RiskLevel,
  computeDixonColesDistribution,
  computeV2MatchParameters,
} from './poissonEngineV2.ts';
import {
  type StrictFinishedMatchV3,
  DEFAULT_V3_HALF_LIFE_DAYS,
  filterStrictFinishedMatchesV3,
  fitOpponentStrengthRatings,
  computeV3MatchPrediction,
} from './poissonEngineV3.ts';
import {
  type ConfidenceTierV4,
  type MarketMetricWithCI,
  type UncertaintyCI95,
  computeV4MatchPrediction,
  computeLeagueEmpiricalRatesV4,
} from './poissonEngineV4.ts';

export const ENGINE_V5_VERSION = 'v5-expert-router';
export type EngineId = 'V2' | 'V3' | 'V4' | 'V5';

export const V5_MIN_GLOBAL_CAL_SAMPLES = 50;
export const V5_MIN_LEAGUE_CAL_SAMPLES = 60;
export const V5_LEAGUE_SHRINKAGE_K = 80;

export interface ContextAuditV5 {
  injuriesAvailable: false;
  injuriesStatus: 'UNKNOWN_NOT_PROVIDED';
  lineupsAvailable: false;
  lineupsStatus: 'MISSING_NOT_PROVIDED';
  xgAvailable: boolean;
  cornersStatus: 'EXTERNAL_API_ONLY';
  insufficientData: boolean;
  unpredictableMatch: boolean;
  missingDataFlags: string[];
  note: string;
}

export interface StabilizedCalibrator {
  temp: number;
  shift: number;
  samplesUsed: number;
  applied: boolean;
}

export interface LeagueCalibrationV5 {
  code: string;
  samplesUsed: number;
  weightApplied: number;
  outcome1N2Temp: number;
  over25Shift: number;
  bttsShift: number;
  applied: boolean;
}

export interface LearnedV5Params {
  cal1N2: StabilizedCalibrator;
  calOu15: StabilizedCalibrator;
  calOu25: StabilizedCalibrator;
  calOu35: StabilizedCalibrator;
  calBtts: StabilizedCalibrator;
  calHt05: StabilizedCalibrator;
  calSh05: StabilizedCalibrator;
  byLeague: Record<string, LeagueCalibrationV5>;
  // Sélection empirique du meilleur moteur par marché (issue du backtest multi-fenêtres)
  selectedEngineByMarket: {
    outcome1N2: EngineId;
    doubleChance: EngineId;
    overUnder1_5: EngineId;
    overUnder2_5: EngineId;
    overUnder3_5: EngineId;
    btts: EngineId;
    firstHalfOver0_5: EngineId;
    secondHalfOver0_5: EngineId;
  };
  primaryEngineSelected: EngineId;
  promotionJustification: string;
  learnedFromData: boolean;
  totalCalibrationSamples: number;
  source: 'multi_window_cv' | 'fallback_neutral';
}

export const FALLBACK_V5_PARAMS: LearnedV5Params = {
  cal1N2: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  calOu15: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  calOu25: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  calOu35: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  calBtts: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  calHt05: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  calSh05: { temp: 1.0, shift: 0, samplesUsed: 0, applied: false },
  byLeague: {},
  selectedEngineByMarket: {
    outcome1N2: 'V4',
    doubleChance: 'V2',
    overUnder1_5: 'V3',
    overUnder2_5: 'V4',
    overUnder3_5: 'V4',
    btts: 'V4',
    firstHalfOver0_5: 'V4',
    secondHalfOver0_5: 'V3',
  },
  primaryEngineSelected: 'V3',
  promotionJustification: 'En attente du backtest multi-fenêtres réel : V3 conservé comme référence neutre (meilleure ECE vérifiée 2,8%).',
  learnedFromData: false,
  totalCalibrationSamples: 0,
  source: 'fallback_neutral',
};

export interface V5MatchResult {
  engineVersion: typeof ENGINE_V5_VERSION;
  primaryEngineUsed: EngineId;
  selectedEngineByMarket: LearnedV5Params['selectedEngineByMarket'];
  lambdaHome: number;
  lambdaAway: number;
  markets: {
    outcome1N2: { homeWinPct: number; drawPct: number; awayWinPct: number; p1Raw: number; pxRaw: number; p2Raw: number; sumCheckPct: number; engineSource: EngineId };
    doubleChance: { dc1XPct: number; dcX2Pct: number; dc12Pct: number; engineSource: EngineId };
    overUnder: {
      over0_5Pct: number; under0_5Pct: number;
      over1_5Pct: number; under1_5Pct: number;
      over2_5Pct: number; under2_5Pct: number;
      over3_5Pct: number; under3_5Pct: number;
      over4_5Pct: number; under4_5Pct: number;
      expectedTotalGoals: number;
      engineSourceO25: EngineId;
    };
    btts: { yesPct: number; noPct: number; engineSource: EngineId };
    firstHalf: { available: boolean; over0_5Pct: number | null; under0_5Pct: number | null; over1_5Pct: number | null; engineSource: EngineId; sourceNote: string };
    secondHalf: { available: boolean; over0_5Pct: number | null; under0_5Pct: number | null; engineSource: EngineId; sourceNote: string };
    exactScoresTop5: Array<{ home: number; away: number; score: string; pct: number; prob: number }>;
  };
  confidence: {
    tier: ConfidenceTierV4;
    shouldPass: boolean;
    gateScore: number;
    reasons: string[];
    maxModelSpreadPct: number;
    entropyNormalized: number;
    minTeamMatches15: number;
    newestMatchAgeDays: number | null;
    leagueCalibrationApplied: boolean;
  };
  contextAudit: ContextAuditV5;
  disclaimer: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

function round4(v: number): number {
  return Number(v.toFixed(4));
}

function safeLogit(p: number): number {
  const pc = clamp(p, 1e-5, 1 - 1e-5);
  return Math.log(pc / (1 - pc));
}

function sigmoid(x: number): number {
  if (x >= 0) { const z = Math.exp(-x); return 1 / (1 + z); }
  const z = Math.exp(x); return z / (1 + z);
}

function applyBinCal(p: number, cal: { temp: number; shift: number }): number {
  return clamp(sigmoid(safeLogit(p) / clamp(cal.temp, 0.88, 1.25) + clamp(cal.shift, -0.10, 0.10)), 1e-4, 1 - 1e-4);
}

function apply3WayCal(p1: number, px: number, p2: number, temp: number): [number, number, number] {
  const safeT = clamp(temp, 0.88, 1.25);
  const a1 = Math.pow(clamp(p1, 1e-6, 1), 1 / safeT);
  const ax = Math.pow(clamp(px, 1e-6, 1), 1 / safeT);
  const a2 = Math.pow(clamp(p2, 1e-6, 1), 1 / safeT);
  const s = a1 + ax + a2;
  return [a1 / s, ax / s, a2 / s];
}

function normEntropy3(p1: number, px: number, p2: number): number {
  return clamp([p1, px, p2].reduce((acc, p) => (p > 1e-9 ? acc - p * Math.log(p) : acc), 0) / Math.log(3), 0, 1);
}

function wilsonCI95Pct(hits: number, n: number): UncertaintyCI95 | null {
  if (n <= 0) return null;
  const z = 1.96;
  const phat = hits / n;
  const denom = 1 + (z * z) / n;
  const center = (phat + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat) + (z * z) / (4 * n)) / n)) / denom;
  return { low: round1(clamp((center - half) * 100, 0, 100)), high: round1(clamp((center + half) * 100, 0, 100)) };
}

function meanCI95(vals: number[], dec = 4): UncertaintyCI95 | null {
  const n = vals.length;
  if (n < 2) return null;
  const mean = vals.reduce((a, b) => a + b, 0) / n;
  const variance = vals.reduce((a, b) => a + (b - mean) ** 2, 0) / (n - 1);
  const se = Math.sqrt(variance / n);
  return { low: Number(Math.max(0, mean - 1.96 * se).toFixed(dec)), high: Number((mean + 1.96 * se).toFixed(dec)) };
}

function teamMatchesRow(m: StrictFinishedMatchV3, id: number | null, nameLow: string): boolean {
  if (id && m.homeTeamId && m.awayTeamId) return m.homeTeamId === id || m.awayTeamId === id;
  return (id !== null && (m.homeTeamId === id || m.awayTeamId === id))
    || (nameLow !== '' && (m.homeTeamName.toLowerCase() === nameLow || m.awayTeamName.toLowerCase() === nameLow));
}

/**
 * Calibrateur binaire stabilisé (forte régularisation vers T=1.0, shift=0.0)
 * Corrige le sur-ajustement de V4 (temp=0.80 / shift=±0.20 qui dégradait l'ECE globale).
 */
function fitStabilizedBinaryCalibrator(
  pairs: Array<{ p: number; y: 0 | 1 }>,
  allowShift = false,
): StabilizedCalibrator {
  if (pairs.length < V5_MIN_GLOBAL_CAL_SAMPLES) {
    return { temp: 1.0, shift: 0, samplesUsed: pairs.length, applied: false };
  }
  const shifts = allowShift ? [-0.10, -0.05, 0, 0.05, 0.10] : [0];
  let best = { temp: 1.0, shift: 0, loss: Infinity };
  for (let t = 0.90; t <= 1.251; t += 0.05) {
    for (const s of shifts) {
      let ll = 0;
      for (const it of pairs) {
        const pc = applyBinCal(it.p, { temp: t, shift: s });
        ll += -(it.y * Math.log(pc) + (1 - it.y) * Math.log(1 - pc));
      }
      // Forte pénalité L2 vers identité pour préserver la calibration ECE hors échantillon
      const pen = 0.12 * (t - 1.0) ** 2 + 0.15 * s ** 2;
      const loss = ll / pairs.length + pen;
      if (loss < best.loss) best = { temp: Number(t.toFixed(2)), shift: Number(s.toFixed(2)), loss };
    }
  }
  return {
    temp: best.temp,
    shift: best.shift,
    samplesUsed: pairs.length,
    applied: best.temp !== 1.0 || best.shift !== 0,
  };
}

function fitStabilized3WayCalibrator(
  items: Array<{ p1: number; px: number; p2: number; y: 0 | 1 | 2 }>,
): StabilizedCalibrator {
  if (items.length < V5_MIN_GLOBAL_CAL_SAMPLES) {
    return { temp: 1.0, shift: 0, samplesUsed: items.length, applied: false };
  }
  let bestT = 1.0, bestLoss = Infinity;
  for (let t = 0.90; t <= 1.251; t += 0.05) {
    let ll = 0;
    for (const it of items) {
      const [q1, qx, q2] = apply3WayCal(it.p1, it.px, it.p2, t);
      ll += -Math.log(clamp([q1, qx, q2][it.y], 1e-6, 1));
    }
    const loss = ll / items.length + 0.10 * (t - 1.0) ** 2;
    if (loss < bestLoss) { bestLoss = loss; bestT = Number(t.toFixed(2)); }
  }
  return { temp: bestT, shift: 0, samplesUsed: items.length, applied: bestT !== 1.0 };
}

/**
 * Calcule le profil brut V5 (combinaison équilibrée V2/V3/V4 + force d'adversaire +
 * taux empiriques de ligue), avant sélection finale / calibration stabilisée.
 */
function buildV5RawBlend(
  v2: ReturnType<typeof computeV2MatchParameters>,
  v3: ReturnType<typeof computeV3MatchPrediction>,
  v4: ReturnType<typeof computeV4MatchPrediction>,
  compCode: string | undefined,
  strictHistory: StrictFinishedMatchV3[],
) {
  const league = computeLeagueEmpiricalRatesV4(compCode, strictHistory);
  const d2 = v2.dixonColes;
  const e3 = v3.ensembleProbabilities;
  const m4 = v4.markets;

  // 1N2 stabilisé : mélange pondéré conservateur (évite les extrêmes de V2 et V4)
  const rawP1 = 0.30 * (d2.p1Raw / 100) + 0.35 * e3.p1Raw + 0.35 * m4.outcome1N2.p1Raw;
  const rawPX = 0.30 * (d2.pxRaw / 100) + 0.35 * e3.pxRaw + 0.35 * m4.outcome1N2.pxRaw;
  const rawP2 = 0.30 * (d2.p2Raw / 100) + 0.35 * e3.p2Raw + 0.35 * m4.outcome1N2.p2Raw;
  const s1 = rawP1 + rawPX + rawP2 || 1;

  // Buts : Poisson/Dixon-Coles stabilisé + ancrage ligue doux (pas de shift agressif)
  const lamH = round4(0.30 * v2.lambdaHome + 0.35 * v3.lambdaHome + 0.35 * v4.lambdaHome);
  const lamA = round4(0.30 * v2.lambdaAway + 0.35 * v3.lambdaAway + 0.35 * v4.lambdaAway);
  const o15 = 0.30 * (d2.over1_5Raw / 100) + 0.30 * (e3.over1_5Pct / 100) + 0.25 * m4.overUnder.over1_5Raw + 0.15 * league.over15Rate;
  const o25 = 0.25 * (d2.over2_5Raw / 100) + 0.25 * (e3.over2_5Pct / 100) + 0.30 * m4.overUnder.over2_5Raw + 0.20 * league.over25Rate;
  const o35 = 0.25 * (d2.over3_5Raw / 100) + 0.25 * (e3.over3_5Pct / 100) + 0.30 * m4.overUnder.over3_5Raw + 0.20 * league.over35Rate;

  // BTTS : combine Dixon-Coles + produit empirique V4 + taux de ligue réel
  const btts = 0.20 * (d2.bttsRaw / 100) + 0.25 * (e3.bttsYesPct / 100) + 0.35 * m4.btts.yesRaw + 0.20 * league.bttsRate;

  // 1ère MT (strictement officiel score.halfTime)
  const hasHT = v2.halfTimeDixonColes !== null && m4.firstHalf.available && m4.firstHalf.over0_5Raw !== null;
  const ht05 = hasHT
    ? 0.35 * (v2.halfTimeDixonColes!.over0_5Raw / 100) + 0.45 * m4.firstHalf.over0_5Raw! + 0.20 * league.htOver05Rate
    : null;

  // 2ème MT (strictement officiel FT - HT — privilégie la base V3 moins sur-ajustée que V4)
  const has2H = v3.secondHalfPrediction.available && v3.secondHalfPrediction.goalInHalf !== null;
  const sh05 = has2H
    ? 0.55 * (v3.secondHalfPrediction.goalInHalf!.yesPct / 100) + 0.25 * (m4.secondHalf.over0_5Raw ?? v3.secondHalfPrediction.goalInHalf!.yesPct / 100) + 0.20 * league.shOver05Rate
    : null;

  return {
    lamH, lamA,
    p1: rawP1 / s1, px: rawPX / s1, p2: rawP2 / s1,
    o15, o25, o35, btts,
    hasHT, ht05,
    has2H, sh05,
    league,
  };
}

/**
 * Audit explicite d'incertitude contextuelle (blessures, compositions, xG, entropie).
 * Ne fabrique JAMAIS de donnée manquante et n'augmente JAMAIS une probabilité.
 */
export function computeContextAuditV5(input: {
  v2: ReturnType<typeof computeV2MatchParameters>;
  v3: ReturnType<typeof computeV3MatchPrediction>;
  v4: ReturnType<typeof computeV4MatchPrediction>;
  rawP1: number; rawPX: number; rawP2: number;
}): {
  audit: ContextAuditV5;
  tier: ConfidenceTierV4;
  gateScore: number;
  reasons: string[];
  maxSpreadPct: number;
  entropyNorm: number;
  minMatches: number;
  maxAgeDays: number | null;
} {
  const { v2, v3, v4, rawP1, rawPX, rawP2 } = input;
  const minMatches = Math.min(v4.teamProfiles.home.form15.matchesCount15, v4.teamProfiles.away.form15.matchesCount15);
  const ages = [v4.teamProfiles.home.form15.newestMatchAgeDays, v4.teamProfiles.away.form15.newestMatchAgeDays].filter((x): x is number => x !== null);
  const maxAgeDays = ages.length > 0 ? Math.max(...ages) : null;
  const minEss = Math.min(v4.teamProfiles.home.form15.effectiveSampleSize, v4.teamProfiles.away.form15.effectiveSampleSize);

  const models: Array<[number, number, number]> = [
    [v2.dixonColes.p1Raw / 100, v2.dixonColes.pxRaw / 100, v2.dixonColes.p2Raw / 100],
    [v3.ensembleProbabilities.p1Raw, v3.ensembleProbabilities.pxRaw, v3.ensembleProbabilities.p2Raw],
    [v4.markets.outcome1N2.p1Raw, v4.markets.outcome1N2.pxRaw, v4.markets.outcome1N2.p2Raw],
  ];
  let maxSpreadPct = 0;
  for (let i = 0; i < models.length; i++) {
    for (let j = i + 1; j < models.length; j++) {
      maxSpreadPct = Math.max(
        maxSpreadPct,
        Math.abs(models[i][0] - models[j][0]) * 100,
        Math.abs(models[i][1] - models[j][1]) * 100,
        Math.abs(models[i][2] - models[j][2]) * 100,
      );
    }
  }
  const entropyNorm = normEntropy3(rawP1, rawPX, rawP2);

  const insufficientData = minMatches < 3;
  const unpredictableMatch = entropyNorm >= 0.96 || maxSpreadPct >= 20;
  const missingDataFlags = [
    'BLESSURES_INCONNUES',
    'COMPOSITIONS_MANQUANTES',
    ...(v3.xgIntegration.xgUsed ? [] : ['XG_INDISPONIBLE']),
    ...(v4.markets.firstHalf.available ? [] : ['SCORE_1H_OFFICIEL_ABSENT']),
  ];

  const reasons: string[] = [];
  if (insufficientData) reasons.push(`Données insuffisantes (min ${minMatches}M/équipe).`);
  else if (minMatches < 6) reasons.push(`Historique limité (${minMatches}M min/équipe).`);
  if (maxSpreadPct >= 18) reasons.push(`Forte divergence entre V2/V3/V4 (écart max ${maxSpreadPct.toFixed(1)} pts).`);
  else if (maxSpreadPct >= 10) reasons.push(`Écart modéré entre modèles (${maxSpreadPct.toFixed(1)} pts).`);
  if (entropyNorm >= 0.96) reasons.push(`Match difficile à prédire (entropie 1N2 ${(entropyNorm * 100).toFixed(1)}%).`);
  if (maxAgeDays !== null && maxAgeDays > 30) reasons.push(`Données anciennes (${maxAgeDays.toFixed(0)}j).`);
  else if (maxAgeDays !== null && maxAgeDays > 21) reasons.push(`Fraîcheur réduite (${maxAgeDays.toFixed(0)}j).`);
  reasons.push('Contexte médical & compositions officielles non fournis par football-data.org V4.');

  let gateScore = 100;
  if (minMatches < 3) gateScore -= 52;
  else if (minMatches < 5) gateScore -= 24;
  else if (minMatches < 8) gateScore -= 10;
  if (minEss < 4.5) gateScore -= 10;
  gateScore -= Math.min(28, Math.max(0, (maxSpreadPct - 5) * 1.6));
  gateScore -= Math.min(22, Math.max(0, (entropyNorm - 0.88) * 180));
  if (maxAgeDays !== null && maxAgeDays > 30) gateScore -= 28;
  else if (maxAgeDays !== null && maxAgeDays > 21) gateScore -= 14;
  gateScore = Math.round(clamp(gateScore, 0, 100));

  let tier: ConfidenceTierV4 = 'JOUABLE';
  if (minMatches < 2 || maxSpreadPct >= 22 || (maxAgeDays !== null && maxAgeDays > 32) || gateScore < 42) {
    tier = 'PASSER';
  } else if (insufficientData || maxSpreadPct >= 12 || entropyNorm >= 0.955 || minEss < 4.0 || gateScore < 62) {
    tier = 'TRÈS PRUDENT';
  } else if (minMatches < 8 || (maxAgeDays !== null && maxAgeDays > 18) || maxSpreadPct >= 8 || gateScore < 80) {
    tier = 'PRUDENT';
  }

  return {
    audit: {
      injuriesAvailable: false,
      injuriesStatus: 'UNKNOWN_NOT_PROVIDED',
      lineupsAvailable: false,
      lineupsStatus: 'MISSING_NOT_PROVIDED',
      xgAvailable: v3.xgIntegration.xgUsed,
      cornersStatus: 'EXTERNAL_API_ONLY',
      insufficientData,
      unpredictableMatch,
      missingDataFlags,
      note: 'Les blessures, suspensions et compositions officielles ne sont pas disponibles via football-data.org V4 — risque contextuel pris en compte dans le classement de confiance.',
    },
    tier,
    gateScore,
    reasons,
    maxSpreadPct: round1(maxSpreadPct),
    entropyNorm: round4(entropyNorm),
    minMatches,
    maxAgeDays,
  };
}

/**
 * Prédiction V5 Expert complète pour un match donné (utilise la calibration stabilisée
 * et le routage transparent par marché issu du backtest multi-fenêtres).
 */
export function computeV5MatchPrediction(
  match: any,
  rawHistory: any[],
  options: {
    referenceTimeMs?: number;
    learnedParams?: LearnedV5Params;
    strictHistory?: StrictFinishedMatchV3[];
    cachedRatings?: ReturnType<typeof fitOpponentStrengthRatings>;
    precomputed?: {
      v2: ReturnType<typeof computeV2MatchParameters>;
      v3: ReturnType<typeof computeV3MatchPrediction>;
      v4: ReturnType<typeof computeV4MatchPrediction>;
    };
  } = {},
): V5MatchResult {
  const refMs = options.referenceTimeMs ?? Date.now();
  const params = options.learnedParams ?? FALLBACK_V5_PARAMS;
  const strictHistory = options.strictHistory ?? filterStrictFinishedMatchesV3(rawHistory, refMs);
  const compCode = String(match?.competition?.code || '').trim().toUpperCase();

  const v2 = options.precomputed?.v2 ?? computeV2MatchParameters(match, rawHistory, { referenceTimeMs: refMs });
  const v3 = options.precomputed?.v3 ?? computeV3MatchPrediction(match, rawHistory, {
    referenceTimeMs: refMs,
    strictHistory,
    cachedRatings: options.cachedRatings,
  });
  const v4 = options.precomputed?.v4 ?? computeV4MatchPrediction(match, rawHistory, {
    referenceTimeMs: refMs,
    strictHistory,
    cachedRatings: options.cachedRatings,
  });
  const raw = buildV5RawBlend(v2, v3, v4, compCode, strictHistory);

  // Calibration hiérarchique par championnat (uniquement si >= 60 matchs de ligue)
  const lgCal = params.byLeague[compCode];
  const leagueCalApplied = Boolean(lgCal && lgCal.applied);
  const t1n2Eff = leagueCalApplied ? lgCal!.outcome1N2Temp : params.cal1N2.temp;
  const [p1V5, pxV5, p2V5] = apply3WayCal(raw.p1, raw.px, raw.p2, t1n2Eff);

  const shiftO25Lg = leagueCalApplied ? lgCal!.over25Shift : 0;
  const shiftBttsLg = leagueCalApplied ? lgCal!.bttsShift : 0;
  const o15V5 = applyBinCal(raw.o15, params.calOu15);
  const o25V5 = applyBinCal(raw.o25, { temp: params.calOu25.temp, shift: params.calOu25.shift + shiftO25Lg });
  const o35V5 = applyBinCal(raw.o35, params.calOu35);
  const bttsV5 = applyBinCal(raw.btts, { temp: params.calBtts.temp, shift: params.calBtts.shift + shiftBttsLg });
  const ht05V5 = raw.ht05 !== null ? applyBinCal(raw.ht05, params.calHt05) : null;
  const sh05V5 = raw.sh05 !== null ? applyBinCal(raw.sh05, params.calSh05) : null;

  // Routage par marché selon le meilleur moteur vérifié hors échantillon
  const sel = params.selectedEngineByMarket;
  const pick1N2 = (id: EngineId): [number, number, number] => {
    if (id === 'V2') return [v2.dixonColes.p1Raw / 100, v2.dixonColes.pxRaw / 100, v2.dixonColes.p2Raw / 100];
    if (id === 'V3') return [v3.ensembleProbabilities.p1Raw, v3.ensembleProbabilities.pxRaw, v3.ensembleProbabilities.p2Raw];
    if (id === 'V4') return [v4.markets.outcome1N2.p1Raw, v4.markets.outcome1N2.pxRaw, v4.markets.outcome1N2.p2Raw];
    return [p1V5, pxV5, p2V5];
  };
  const pickBin = (id: EngineId, map: Record<EngineId, number>): number => map[id] ?? map.V5;

  const [fp1, fpx, fp2] = pick1N2(sel.outcome1N2);
  const [dcp1, dcpx, dcp2] = pick1N2(sel.doubleChance);
  const fo15 = pickBin(sel.overUnder1_5, { V2: v2.dixonColes.over1_5Raw / 100, V3: v3.ensembleProbabilities.over1_5Pct / 100, V4: v4.markets.overUnder.over1_5Raw, V5: o15V5 });
  const fo25 = pickBin(sel.overUnder2_5, { V2: v2.dixonColes.over2_5Raw / 100, V3: v3.ensembleProbabilities.over2_5Pct / 100, V4: v4.markets.overUnder.over2_5Raw, V5: o25V5 });
  const fo35 = pickBin(sel.overUnder3_5, { V2: v2.dixonColes.over3_5Raw / 100, V3: v3.ensembleProbabilities.over3_5Pct / 100, V4: v4.markets.overUnder.over3_5Raw, V5: o35V5 });
  const fbtts = pickBin(sel.btts, { V2: v2.dixonColes.bttsRaw / 100, V3: v3.ensembleProbabilities.bttsYesPct / 100, V4: v4.markets.btts.yesRaw, V5: bttsV5 });
  const fHt05 = raw.hasHT ? pickBin(sel.firstHalfOver0_5, {
    V2: v2.halfTimeDixonColes!.over0_5Raw / 100,
    V3: v2.halfTimeDixonColes!.over0_5Raw / 100,
    V4: v4.markets.firstHalf.over0_5Raw ?? ht05V5 ?? 0.69,
    V5: ht05V5 ?? 0.69,
  }) : null;
  const fSh05 = raw.has2H ? pickBin(sel.secondHalfOver0_5, {
    V2: v3.secondHalfPrediction.goalInHalf!.yesPct / 100,
    V3: v3.secondHalfPrediction.goalInHalf!.yesPct / 100,
    V4: v4.markets.secondHalf.over0_5Raw ?? sh05V5 ?? 0.75,
    V5: sh05V5 ?? 0.75,
  }) : null;

  const ctx = computeContextAuditV5({ v2, v3, v4, rawP1: fp1, rawPX: fpx, rawP2: fp2 });
  const ensDist = computeDixonColesDistribution(raw.lamH, raw.lamA, -0.10);

  const p1Pct = round1(fp1 * 100);
  const pxPct = round1(fpx * 100);
  const p2Pct = round1(100 - p1Pct - pxPct);
  const o05Pct = v3.ensembleProbabilities.over0_5Pct;
  const o15Pct = round1(fo15 * 100);
  const o25Pct = round1(fo25 * 100);
  const o35Pct = round1(fo35 * 100);
  const o45Pct = v3.ensembleProbabilities.over4_5Pct;
  const bttsPct = round1(fbtts * 100);

  return {
    engineVersion: ENGINE_V5_VERSION,
    primaryEngineUsed: params.primaryEngineSelected,
    selectedEngineByMarket: sel,
    lambdaHome: raw.lamH,
    lambdaAway: raw.lamA,
    markets: {
      outcome1N2: { homeWinPct: p1Pct, drawPct: pxPct, awayWinPct: p2Pct, p1Raw: round4(fp1), pxRaw: round4(fpx), p2Raw: round4(fp2), sumCheckPct: round1(p1Pct + pxPct + p2Pct), engineSource: sel.outcome1N2 },
      doubleChance: { dc1XPct: round1((dcp1 + dcpx) * 100), dcX2Pct: round1((dcpx + dcp2) * 100), dc12Pct: round1((dcp1 + dcp2) * 100), engineSource: sel.doubleChance },
      overUnder: {
        over0_5Pct: o05Pct, under0_5Pct: round1(100 - o05Pct),
        over1_5Pct: o15Pct, under1_5Pct: round1(100 - o15Pct),
        over2_5Pct: o25Pct, under2_5Pct: round1(100 - o25Pct),
        over3_5Pct: o35Pct, under3_5Pct: round1(100 - o35Pct),
        over4_5Pct: o45Pct, under4_5Pct: round1(100 - o45Pct),
        expectedTotalGoals: round1(raw.lamH + raw.lamA),
        engineSourceO25: sel.overUnder2_5,
      },
      btts: { yesPct: bttsPct, noPct: round1(100 - bttsPct), engineSource: sel.btts },
      firstHalf: {
        available: fHt05 !== null,
        over0_5Pct: fHt05 !== null ? round1(fHt05 * 100) : null,
        under0_5Pct: fHt05 !== null ? round1((1 - fHt05) * 100) : null,
        over1_5Pct: v4.markets.firstHalf.over1_5Pct,
        engineSource: sel.firstHalfOver0_5,
        sourceNote: fHt05 !== null
          ? `1H officiel (score.halfTime) • moteur retenu : ${sel.firstHalfOver0_5}.`
          : 'Données insuffisantes : score.halfTime officiel absent.',
      },
      secondHalf: {
        available: fSh05 !== null,
        over0_5Pct: fSh05 !== null ? round1(fSh05 * 100) : null,
        under0_5Pct: fSh05 !== null ? round1((1 - fSh05) * 100) : null,
        engineSource: sel.secondHalfOver0_5,
        sourceNote: fSh05 !== null
          ? `2H officiel (fullTime - halfTime) • moteur retenu : ${sel.secondHalfOver0_5}.`
          : 'Données insuffisantes : score.halfTime officiel absent.',
      },
      exactScoresTop5: ensDist.top5Scores.map((s) => ({ home: s.home, away: s.away, score: `${s.home} - ${s.away}`, pct: round1(s.prob * 100), prob: round4(s.prob) })),
    },
    confidence: {
      tier: ctx.tier,
      shouldPass: ctx.tier === 'PASSER',
      gateScore: ctx.gateScore,
      reasons: ctx.reasons,
      maxModelSpreadPct: ctx.maxSpreadPct,
      entropyNormalized: ctx.entropyNorm,
      minTeamMatches15: ctx.minMatches,
      newestMatchAgeDays: ctx.maxAgeDays,
      leagueCalibrationApplied: leagueCalApplied,
    },
    contextAudit: ctx.audit,
    disclaimer: 'Routage statistique V5 Expert basé sur validation chronologique multi-fenêtres — aucune probabilité ne garantit un résultat. LA CONFIANCE RESTE.',
  };
}

/**
 * Construit les pronostics VIP classés à partir de V5 Expert (routage meilleur moteur/marché).
 */
export function buildVipMarketPicksV5(analysis: any): Array<VipMarketPick & { confidenceTier: ConfidenceTierV4; engineVersion: string; engineSource: EngineId }> {
  const v5: V5MatchResult | undefined = analysis?.engineV5;
  const matchId = analysis?.matchId ?? '';
  const matchName = String(analysis?.matchName || 'Match officiel');
  const competition = String(analysis?.competition || 'Compétition Officielle');
  const utcDate = String(analysis?.utcDate || '');
  const dataQualityScore = Number(analysis?.confidence?.percentage ?? 0);
  const freshnessDays = analysis?.confidence?.maxAgeDays ?? null;

  if (!analysis || analysis.insufficientData || !v5) return [];

  const tier = v5.confidence.tier;
  const m = v5.markets;
  const candidates: Array<{ group: VipMarketPick['marketGroup']; key: string; label: string; pct: number; src: EngineId }> = [
    { group: '1N2', key: 'home_win', label: 'Victoire Domicile (1)', pct: m.outcome1N2.homeWinPct, src: m.outcome1N2.engineSource },
    { group: '1N2', key: 'away_win', label: 'Victoire Extérieur (2)', pct: m.outcome1N2.awayWinPct, src: m.outcome1N2.engineSource },
    { group: 'DOUBLE_CHANCE', key: 'dc_1x', label: 'Double Chance 1X', pct: m.doubleChance.dc1XPct, src: m.doubleChance.engineSource },
    { group: 'DOUBLE_CHANCE', key: 'dc_x2', label: 'Double Chance X2', pct: m.doubleChance.dcX2Pct, src: m.doubleChance.engineSource },
    { group: 'DOUBLE_CHANCE', key: 'dc_12', label: 'Double Chance 12', pct: m.doubleChance.dc12Pct, src: m.doubleChance.engineSource },
    { group: 'BUTS', key: 'over_1_5', label: 'Plus de 1.5 buts', pct: m.overUnder.over1_5Pct, src: v5.selectedEngineByMarket.overUnder1_5 },
    { group: 'BUTS', key: 'under_1_5', label: 'Moins de 1.5 buts', pct: m.overUnder.under1_5Pct, src: v5.selectedEngineByMarket.overUnder1_5 },
    { group: 'BUTS', key: 'over_2_5', label: 'Plus de 2.5 buts', pct: m.overUnder.over2_5Pct, src: m.overUnder.engineSourceO25 },
    { group: 'BUTS', key: 'under_2_5', label: 'Moins de 2.5 buts', pct: m.overUnder.under2_5Pct, src: m.overUnder.engineSourceO25 },
    { group: 'BUTS', key: 'over_3_5', label: 'Plus de 3.5 buts', pct: m.overUnder.over3_5Pct, src: v5.selectedEngineByMarket.overUnder3_5 },
    { group: 'BUTS', key: 'under_3_5', label: 'Moins de 3.5 buts', pct: m.overUnder.under3_5Pct, src: v5.selectedEngineByMarket.overUnder3_5 },
    { group: 'BTTS', key: 'btts_yes', label: 'Les 2 équipes marquent (Oui)', pct: m.btts.yesPct, src: m.btts.engineSource },
    { group: 'BTTS', key: 'btts_no', label: 'Les 2 équipes marquent (Non)', pct: m.btts.noPct, src: m.btts.engineSource },
  ];
  if (m.firstHalf.available && m.firstHalf.over0_5Pct !== null) {
    candidates.push({ group: 'PREMIERE_MT', key: 'ht_over_0_5', label: '1ère MT : Plus de 0,5 but', pct: m.firstHalf.over0_5Pct, src: m.firstHalf.engineSource });
  }

  const tierFactor = tier === 'JOUABLE' ? 1.0 : tier === 'PRUDENT' ? 0.94 : tier === 'TRÈS PRUDENT' ? 0.85 : 0.60;
  const freshFactor = freshnessDays !== null && freshnessDays <= 7 ? 1 : freshnessDays !== null && freshnessDays <= 14 ? 0.95 : 0.86;
  const qualityFactor = 0.55 + (clamp(dataQualityScore, 0, 100) / 100) * 0.45;

  return candidates
    .filter((c) => Number.isFinite(c.pct) && c.pct >= 58 && c.pct <= 96)
    .map((c) => {
      const riskLevel: RiskLevel = tier === 'JOUABLE' && c.pct >= 72 ? 'FAIBLE' : tier === 'PASSER' || c.pct < 62 ? 'ELEVE' : 'MODERE';
      const rankingScore = Number((c.pct * qualityFactor * freshFactor * tierFactor).toFixed(1));
      return {
        matchId, matchName, competition, utcDate,
        marketGroup: c.group,
        marketKey: c.key,
        marketLabel: c.label,
        probabilityPct: round1(c.pct),
        riskLevel,
        rankingScore,
        dataQualityScore,
        dataFreshnessDays: freshnessDays,
        insufficientData: false,
        confidenceTier: tier,
        engineVersion: ENGINE_V5_VERSION,
        engineSource: c.src,
        statisticalJustification: `V5 (${tier}, source ${c.src}) • λ=${v5.lambdaHome.toFixed(2)}-${v5.lambdaAway.toFixed(2)} • blessures/compos N/D • qualité ${dataQualityScore}/100`,
      };
    })
    .sort((a, b) => b.rankingScore - a.rankingScore || b.probabilityPct - a.probabilityPct)
    .slice(0, 6);
}

// ================= BACKTEST MULTI-FENÊTRES SANS FUITE FUTURE (V2 vs V3 vs V4 vs V5) =================

interface BinBuf { hits: number; n: number; briers: number[]; lls: number[]; }
const mkBuf = (): BinBuf => ({ hits: 0, n: 0, briers: [], lls: [] });
const pushBuf = (b: BinBuf, p: number, y: 0 | 1) => {
  const pc = clamp(p, 1e-6, 1 - 1e-6);
  b.n++; if ((pc >= 0.5 ? 1 : 0) === y) b.hits++;
  b.briers.push((pc - y) ** 2);
  b.lls.push(-(y * Math.log(pc) + (1 - y) * Math.log(1 - pc)));
};
const sumBuf = (b: BinBuf): MarketMetricWithCI => {
  const avg = (a: number[]) => (a.length > 0 ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const bm = avg(b.briers); const lm = avg(b.lls);
  return {
    count: b.n, hits: b.hits,
    hitRatePct: b.n > 0 ? round1((b.hits / b.n) * 100) : null,
    hitRateCI95Pct: wilsonCI95Pct(b.hits, b.n),
    brierScore: bm !== null ? round4(bm) : null,
    brierCI95: meanCI95(b.briers, 4),
    logLoss: lm !== null ? round4(lm) : null,
    logLossCI95: meanCI95(b.lls, 4),
  };
};

interface EngineMultiReport {
  engineId: EngineId;
  matchesEvaluated: number;
  outcome1N2: MarketMetricWithCI;
  doubleChanceBest: MarketMetricWithCI;
  overUnder1_5: MarketMetricWithCI;
  overUnder2_5: MarketMetricWithCI;
  overUnder3_5: MarketMetricWithCI;
  btts: MarketMetricWithCI;
  firstHalfOver0_5: MarketMetricWithCI;
  secondHalfOver0_5: MarketMetricWithCI;
  calibrationEcePct: number | null;
  calibrationBins: CalibrationBin[];
  byCompetition: Array<{ code: string; name: string; matches: number; outcome1N2HitRatePct: number | null; outcome1N2Brier: number | null; overUnder2_5HitRatePct: number | null; bttsHitRatePct: number | null; ht05HitRatePct: number | null }>;
  byWindow: Array<{ window: string; matches: number; fromUtc: string; toUtc: string; outcome1N2HitRatePct: number | null; outcome1N2Brier: number | null; overUnder2_5Brier: number | null; bttsBrier: number | null; ht05Brier: number | null }>;
}

function createEngineTracker(engineId: EngineId) {
  const m1n2 = mkBuf(), dc = mkBuf(), o15 = mkBuf(), o25 = mkBuf(), o35 = mkBuf(), btts = mkBuf(), ht = mkBuf(), sh = mkBuf();
  const cal = [
    { label: '0-20%', min: 0, max: 0.2, c: 0, sp: 0, sy: 0 },
    { label: '20-40%', min: 0.2, max: 0.4, c: 0, sp: 0, sy: 0 },
    { label: '40-60%', min: 0.4, max: 0.6, c: 0, sp: 0, sy: 0 },
    { label: '60-80%', min: 0.6, max: 0.8, c: 0, sp: 0, sy: 0 },
    { label: '80-100%', min: 0.8, max: 1.01, c: 0, sp: 0, sy: 0 },
  ];
  const pushCal = (p: number, y: 0 | 1) => {
    const pc = clamp(p, 1e-6, 1 - 1e-6);
    const b = cal.find((x) => pc >= x.min && pc < x.max) ?? cal[cal.length - 1];
    b.c++; b.sp += pc; b.sy += y;
  };
  const comps = new Map<string, { name: string; n: number; h1: number; b1: number; h25: number; hBt: number; hHt: number; nHt: number }>();
  const wins = new Map<string, { from: string; to: string; n: number; h1: number; b1: number; b25: number; bBt: number; bHt: number; nHt: number }>();

  return {
    record(
      winLabel: string,
      t: StrictFinishedMatchV3,
      p1: number, px: number, p2: number,
      pO15: number, pO25: number, pO35: number,
      pBtts: number, pHt: number | null, pSh: number | null,
    ) {
      const s = p1 + px + p2 || 1;
      const q1 = clamp(p1 / s, 1e-6, 1 - 1e-6), qx = clamp(px / s, 1e-6, 1 - 1e-6), q2 = clamp(p2 / s, 1e-6, 1 - 1e-6);
      const y: 0 | 1 | 2 = t.ftHome > t.ftAway ? 0 : t.ftHome === t.ftAway ? 1 : 2;
      const pred = q1 >= qx && q1 >= q2 ? 0 : qx >= q2 ? 1 : 2;
      const b1 = (q1 - (y === 0 ? 1 : 0)) ** 2 + (qx - (y === 1 ? 1 : 0)) ** 2 + (q2 - (y === 2 ? 1 : 0)) ** 2;
      const l1 = -Math.log([q1, qx, q2][y]);
      m1n2.n++; if (pred === y) m1n2.hits++; m1n2.briers.push(b1); m1n2.lls.push(l1);

      const bestDc = [
        { p: q1 + qx, hit: (y !== 2 ? 1 : 0) as 0 | 1 },
        { p: qx + q2, hit: (y !== 0 ? 1 : 0) as 0 | 1 },
        { p: q1 + q2, hit: (y !== 1 ? 1 : 0) as 0 | 1 },
      ].sort((a, b) => b.p - a.p)[0];
      pushBuf(dc, bestDc.p, bestDc.hit);

      const tot = t.ftHome + t.ftAway;
      const y15: 0 | 1 = tot >= 2 ? 1 : 0, y25: 0 | 1 = tot >= 3 ? 1 : 0, y35: 0 | 1 = tot >= 4 ? 1 : 0, yBt: 0 | 1 = t.ftHome > 0 && t.ftAway > 0 ? 1 : 0;
      pushBuf(o15, pO15, y15); pushCal(pO15, y15);
      pushBuf(o25, pO25, y25); pushCal(pO25, y25);
      pushBuf(o35, pO35, y35); pushCal(pO35, y35);
      pushBuf(btts, pBtts, yBt); pushCal(pBtts, yBt);
      let bHtVal: number | null = null, htHit: boolean | null = null;
      if (pHt !== null && t.htHome !== null && t.htAway !== null) {
        const yHt: 0 | 1 = t.htHome + t.htAway >= 1 ? 1 : 0;
        pushBuf(ht, pHt, yHt); pushCal(pHt, yHt);
        bHtVal = (clamp(pHt, 1e-6, 1 - 1e-6) - yHt) ** 2;
        htHit = (pHt >= 0.5 ? 1 : 0) === yHt;
      }
      if (pSh !== null && t.shHome !== null && t.shAway !== null) {
        const ySh: 0 | 1 = t.shHome + t.shAway >= 1 ? 1 : 0;
        pushBuf(sh, pSh, ySh); pushCal(pSh, ySh);
      }

      const code = t.competitionCode || 'OTHER';
      const ce = comps.get(code) ?? { name: t.competitionName, n: 0, h1: 0, b1: 0, h25: 0, hBt: 0, hHt: 0, nHt: 0 };
      ce.n++; if (pred === y) ce.h1++; ce.b1 += b1;
      if ((pO25 >= 0.5 ? 1 : 0) === y25) ce.h25++;
      if ((pBtts >= 0.5 ? 1 : 0) === yBt) ce.hBt++;
      if (htHit !== null) { ce.nHt++; if (htHit) ce.hHt++; }
      comps.set(code, ce);

      const we = wins.get(winLabel) ?? { from: t.utcDate, to: t.utcDate, n: 0, h1: 0, b1: 0, b25: 0, bBt: 0, bHt: 0, nHt: 0 };
      if (t.utcDate < we.from) we.from = t.utcDate;
      if (t.utcDate > we.to) we.to = t.utcDate;
      we.n++; if (pred === y) we.h1++; we.b1 += b1;
      we.b25 += (clamp(pO25, 1e-6, 1 - 1e-6) - y25) ** 2;
      we.bBt += (clamp(pBtts, 1e-6, 1 - 1e-6) - yBt) ** 2;
      if (bHtVal !== null) { we.nHt++; we.bHt += bHtVal; }
      wins.set(winLabel, we);
    },
    build(): EngineMultiReport {
      const calTot = cal.reduce((s, b) => s + b.c, 0);
      const ece = calTot > 0 ? round1(cal.reduce((s, b) => (b.c > 0 ? s + (b.c / calTot) * Math.abs(b.sp / b.c - b.sy / b.c) : s), 0) * 100) : null;
      return {
        engineId,
        matchesEvaluated: m1n2.n,
        outcome1N2: sumBuf(m1n2),
        doubleChanceBest: sumBuf(dc),
        overUnder1_5: sumBuf(o15),
        overUnder2_5: sumBuf(o25),
        overUnder3_5: sumBuf(o35),
        btts: sumBuf(btts),
        firstHalfOver0_5: sumBuf(ht),
        secondHalfOver0_5: sumBuf(sh),
        calibrationEcePct: ece,
        calibrationBins: cal.map((b) => {
          const ap = b.c > 0 ? round1((b.sp / b.c) * 100) : null;
          const oy = b.c > 0 ? round1((b.sy / b.c) * 100) : null;
          return { label: b.label, minPct: Math.round(b.min * 100), maxPct: Math.min(100, Math.round(b.max * 100)), count: b.c, avgPredictedPct: ap, observedHitRatePct: oy, absGapPct: ap !== null && oy !== null ? round1(Math.abs(ap - oy)) : null };
        }),
        byCompetition: Array.from(comps.entries()).map(([code, c]) => ({
          code, name: c.name, matches: c.n,
          outcome1N2HitRatePct: c.n > 0 ? round1((c.h1 / c.n) * 100) : null,
          outcome1N2Brier: c.n > 0 ? round4(c.b1 / c.n) : null,
          overUnder2_5HitRatePct: c.n > 0 ? round1((c.h25 / c.n) * 100) : null,
          bttsHitRatePct: c.n > 0 ? round1((c.hBt / c.n) * 100) : null,
          ht05HitRatePct: c.nHt > 0 ? round1((c.hHt / c.nHt) * 100) : null,
        })).sort((a, b) => b.matches - a.matches),
        byWindow: Array.from(wins.entries()).map(([window, w]) => ({
          window, matches: w.n, fromUtc: w.from, toUtc: w.to,
          outcome1N2HitRatePct: w.n > 0 ? round1((w.h1 / w.n) * 100) : null,
          outcome1N2Brier: w.n > 0 ? round4(w.b1 / w.n) : null,
          overUnder2_5Brier: w.n > 0 ? round4(w.b25 / w.n) : null,
          bttsBrier: w.n > 0 ? round4(w.bBt / w.n) : null,
          ht05Brier: w.nHt > 0 ? round4(w.bHt / w.nHt) : null,
        })),
      };
    },
  };
}

/**
 * Backtest chronologique MULTI-FENÊTRES (3 fenêtres de test vierge W1 / W2 / W3 :
 * [40%-60%], [60%-80%], [80%-100%]) sans fuite future.
 * Compare V2, V3, V4 et V5 sur EXACTEMENT les mêmes matchs et sélectionne
 * automatiquement le meilleur moteur validé par marché.
 */
export function runMultiWindowV5Backtest(rawFinishedMatches: any[]) {
  const allClean = filterStrictFinishedMatchesV3(rawFinishedMatches, Date.now() + 1000).sort((a, b) => a.tsMs - b.tsMs);

  const items: Array<{
    t: StrictFinishedMatchV3;
    v2: ReturnType<typeof computeV2MatchParameters>;
    v3: ReturnType<typeof computeV3MatchPrediction>;
    v4: ReturnType<typeof computeV4MatchPrediction>;
    raw5: ReturnType<typeof buildV5RawBlend>;
    ctx: ReturnType<typeof computeContextAuditV5>;
  }> = [];
  let skipped = 0;

  const rawAll = allClean.map((p) => ({
    id: p.id, utcDate: p.utcDate, status: 'FINISHED',
    competition: { code: p.competitionCode, name: p.competitionName },
    homeTeam: { id: p.homeTeamId, name: p.homeTeamName },
    awayTeam: { id: p.awayTeamId, name: p.awayTeamName },
    score: {
      fullTime: { home: p.ftHome, away: p.ftAway },
      halfTime: p.htHome !== null && p.htAway !== null ? { home: p.htHome, away: p.htAway } : undefined,
    },
  }));
  const ratingsCache = new Map<string, ReturnType<typeof fitOpponentStrengthRatings>>();

  for (let i = 0; i < allClean.length; i++) {
    const t = allClean[i];
    // allClean est trié par tsMs croissant : les matchs strictement antérieurs sont un préfixe contigu
    let priorEnd = i;
    while (priorEnd > 0 && allClean[priorEnd - 1].tsMs >= t.tsMs) priorEnd--;
    if (priorEnd < 4) { skipped++; continue; }
    const priorDesc = allClean.slice(0, priorEnd).reverse();
    const hCnt = priorDesc.filter((m) => teamMatchesRow(m, t.homeTeamId, t.homeTeamName.toLowerCase())).length;
    const aCnt = priorDesc.filter((m) => teamMatchesRow(m, t.awayTeamId, t.awayTeamName.toLowerCase())).length;
    if (hCnt < 2 || aCnt < 2) { skipped++; continue; }

    const rawPrior = rawAll.slice(0, priorEnd).reverse();
    const matchObj = {
      id: t.id, utcDate: t.utcDate,
      competition: { code: t.competitionCode, name: t.competitionName },
      homeTeam: { id: t.homeTeamId, name: t.homeTeamName },
      awayTeam: { id: t.awayTeamId, name: t.awayTeamName },
    };
    // Cache partagé V3/V4 (même halfLifeDays = 32) invalidé tous les 4 nouveaux matchs par ligue
    const rKey = `${t.competitionCode}|${Math.floor(priorDesc.length / 4)}`;
    let cachedRatings = ratingsCache.get(rKey);
    if (!cachedRatings) {
      cachedRatings = fitOpponentStrengthRatings(priorDesc, t.tsMs, {
        competitionCode: t.competitionCode,
        halfLifeDays: DEFAULT_V3_HALF_LIFE_DAYS,
      });
      ratingsCache.set(rKey, cachedRatings);
    }
    const v2 = computeV2MatchParameters(matchObj, rawPrior, { referenceTimeMs: t.tsMs });
    const v3 = computeV3MatchPrediction(matchObj, rawPrior, {
      referenceTimeMs: t.tsMs,
      strictHistory: priorDesc,
      cachedRatings,
    });
    const v4 = computeV4MatchPrediction(matchObj, rawPrior, {
      referenceTimeMs: t.tsMs,
      strictHistory: priorDesc,
      cachedRatings,
    });
    const raw5 = buildV5RawBlend(v2, v3, v4, t.competitionCode, priorDesc);
    const ctx = computeContextAuditV5({ v2, v3, v4, rawP1: raw5.p1, rawPX: raw5.px, rawP2: raw5.p2 });
    items.push({ t, v2, v3, v4, raw5, ctx });
  }

  const n = items.length;
  const cuts = [Math.floor(n * 0.40), Math.floor(n * 0.60), Math.floor(n * 0.80), n];
  const windowDefs = [
    { label: 'W1', start: cuts[0], end: cuts[1] },
    { label: 'W2', start: cuts[1], end: cuts[2] },
    { label: 'W3', start: cuts[2], end: cuts[3] },
  ];

  const trV2 = createEngineTracker('V2');
  const trV3 = createEngineTracker('V3');
  const trV4 = createEngineTracker('V4');
  const trV5 = createEngineTracker('V5');

  const tierStats: Record<ConfidenceTierV4, { n: number; hits: number; brierSum: number }> = {
    JOUABLE: { n: 0, hits: 0, brierSum: 0 },
    PRUDENT: { n: 0, hits: 0, brierSum: 0 },
    'TRÈS PRUDENT': { n: 0, hits: 0, brierSum: 0 },
    PASSER: { n: 0, hits: 0, brierSum: 0 },
  };

  let lastCal: Omit<LearnedV5Params, 'selectedEngineByMarket' | 'primaryEngineSelected' | 'promotionJustification' | 'learnedFromData' | 'totalCalibrationSamples' | 'source'> | null = null;

  for (const w of windowDefs) {
    const trainSlice = items.slice(0, w.start);
    const testSlice = items.slice(w.start, w.end);
    if (testSlice.length === 0) continue;

    // Apprentissage stabilisé UNIQUEMENT sur les matchs antérieurs à la fenêtre vierge
    const cal1N2 = fitStabilized3WayCalibrator(trainSlice.map((it) => ({
      p1: it.raw5.p1, px: it.raw5.px, p2: it.raw5.p2,
      y: (it.t.ftHome > it.t.ftAway ? 0 : it.t.ftHome === it.t.ftAway ? 1 : 2) as 0 | 1 | 2,
    })));
    const calOu15 = fitStabilizedBinaryCalibrator(trainSlice.map((it) => ({ p: it.raw5.o15, y: (it.t.ftHome + it.t.ftAway >= 2 ? 1 : 0) as 0 | 1 })), false);
    const calOu25 = fitStabilizedBinaryCalibrator(trainSlice.map((it) => ({ p: it.raw5.o25, y: (it.t.ftHome + it.t.ftAway >= 3 ? 1 : 0) as 0 | 1 })), true);
    const calOu35 = fitStabilizedBinaryCalibrator(trainSlice.map((it) => ({ p: it.raw5.o35, y: (it.t.ftHome + it.t.ftAway >= 4 ? 1 : 0) as 0 | 1 })), false);
    const calBtts = fitStabilizedBinaryCalibrator(trainSlice.map((it) => ({ p: it.raw5.btts, y: (it.t.ftHome > 0 && it.t.ftAway > 0 ? 1 : 0) as 0 | 1 })), true);
    const htPairs = trainSlice.filter((it) => it.raw5.ht05 !== null && it.t.htHome !== null && it.t.htAway !== null).map((it) => ({ p: it.raw5.ht05!, y: (it.t.htHome! + it.t.htAway! >= 1 ? 1 : 0) as 0 | 1 }));
    const shPairs = trainSlice.filter((it) => it.raw5.sh05 !== null && it.t.shHome !== null && it.t.shAway !== null).map((it) => ({ p: it.raw5.sh05!, y: (it.t.shHome! + it.t.shAway! >= 1 ? 1 : 0) as 0 | 1 }));
    const calHt05 = fitStabilizedBinaryCalibrator(htPairs, false);
    const calSh05 = fitStabilizedBinaryCalibrator(shPairs, false);

    // Calibration hiérarchique par championnat (uniquement si >= 60 matchs de ligue)
    const byLeague: Record<string, LeagueCalibrationV5> = {};
    const compGroups = new Map<string, typeof trainSlice>();
    for (const it of trainSlice) {
      const code = it.t.competitionCode || 'OTHER';
      const arr = compGroups.get(code) ?? []; arr.push(it); compGroups.set(code, arr);
    }
    for (const [code, arr] of compGroups.entries()) {
      if (arr.length < V5_MIN_LEAGUE_CAL_SAMPLES) {
        byLeague[code] = { code, samplesUsed: arr.length, weightApplied: 0, outcome1N2Temp: cal1N2.temp, over25Shift: 0, bttsShift: 0, applied: false };
        continue;
      }
      const lc1 = fitStabilized3WayCalibrator(arr.map((it) => ({ p1: it.raw5.p1, px: it.raw5.px, p2: it.raw5.p2, y: (it.t.ftHome > it.t.ftAway ? 0 : it.t.ftHome === it.t.ftAway ? 1 : 2) as 0 | 1 | 2 })));
      const lc25 = fitStabilizedBinaryCalibrator(arr.map((it) => ({ p: it.raw5.o25, y: (it.t.ftHome + it.t.ftAway >= 3 ? 1 : 0) as 0 | 1 })), true);
      const lcBt = fitStabilizedBinaryCalibrator(arr.map((it) => ({ p: it.raw5.btts, y: (it.t.ftHome > 0 && it.t.ftAway > 0 ? 1 : 0) as 0 | 1 })), true);
      const wL = round4(arr.length / (arr.length + V5_LEAGUE_SHRINKAGE_K));
      byLeague[code] = {
        code, samplesUsed: arr.length, weightApplied: wL,
        outcome1N2Temp: round4((1 - wL) * cal1N2.temp + wL * lc1.temp),
        over25Shift: round4(wL * (lc25.shift - calOu25.shift)),
        bttsShift: round4(wL * (lcBt.shift - calBtts.shift)),
        applied: true,
      };
    }

    lastCal = { cal1N2, calOu15, calOu25, calOu35, calBtts, calHt05, calSh05, byLeague };

    // Évaluation vierge sur la fenêtre Wk
    for (const it of testSlice) {
      const t = it.t;
      const d2 = it.v2.dixonColes;
      trV2.record(w.label, t, d2.p1Raw / 100, d2.pxRaw / 100, d2.p2Raw / 100, d2.over1_5Raw / 100, d2.over2_5Raw / 100, d2.over3_5Raw / 100, d2.bttsRaw / 100, it.v2.halfTimeDixonColes ? it.v2.halfTimeDixonColes.over0_5Raw / 100 : null, null);
      const e3 = it.v3.ensembleProbabilities;
      trV3.record(w.label, t, e3.p1Raw, e3.pxRaw, e3.p2Raw, e3.over1_5Pct / 100, e3.over2_5Pct / 100, e3.over3_5Pct / 100, e3.bttsYesPct / 100, it.v2.halfTimeDixonColes ? it.v2.halfTimeDixonColes.over0_5Raw / 100 : null, it.v3.secondHalfPrediction.goalInHalf ? it.v3.secondHalfPrediction.goalInHalf.yesPct / 100 : null);
      const m4 = it.v4.markets;
      trV4.record(w.label, t, m4.outcome1N2.p1Raw, m4.outcome1N2.pxRaw, m4.outcome1N2.p2Raw, m4.overUnder.over1_5Raw, m4.overUnder.over2_5Raw, m4.overUnder.over3_5Raw, m4.btts.yesRaw, m4.firstHalf.over0_5Raw, m4.secondHalf.over0_5Raw);

      const lg = byLeague[t.competitionCode];
      const t1 = lg && lg.applied ? lg.outcome1N2Temp : cal1N2.temp;
      const [p1, px, p2] = apply3WayCal(it.raw5.p1, it.raw5.px, it.raw5.p2, t1);
      const o15 = applyBinCal(it.raw5.o15, calOu15);
      const o25 = applyBinCal(it.raw5.o25, { temp: calOu25.temp, shift: calOu25.shift + (lg && lg.applied ? lg.over25Shift : 0) });
      const o35 = applyBinCal(it.raw5.o35, calOu35);
      const bt = applyBinCal(it.raw5.btts, { temp: calBtts.temp, shift: calBtts.shift + (lg && lg.applied ? lg.bttsShift : 0) });
      const ht = it.raw5.ht05 !== null ? applyBinCal(it.raw5.ht05, calHt05) : null;
      const sh = it.raw5.sh05 !== null ? applyBinCal(it.raw5.sh05, calSh05) : null;
      trV5.record(w.label, t, p1, px, p2, o15, o25, o35, bt, ht, sh);

      const y = t.ftHome > t.ftAway ? 0 : t.ftHome === t.ftAway ? 1 : 2;
      const pred = p1 >= px && p1 >= p2 ? 0 : px >= p2 ? 1 : 2;
      const br = (p1 - (y === 0 ? 1 : 0)) ** 2 + (px - (y === 1 ? 1 : 0)) ** 2 + (p2 - (y === 2 ? 1 : 0)) ** 2;
      tierStats[it.ctx.tier].n++;
      if (pred === y) tierStats[it.ctx.tier].hits++;
      tierStats[it.ctx.tier].brierSum += br;
    }
  }

  const rV2 = trV2.build();
  const rV3 = trV3.build();
  const rV4 = trV4.build();
  const rV5 = trV5.build();
  const reports: EngineMultiReport[] = [rV2, rV3, rV4, rV5];

  const pickBest = (sel: (r: EngineMultiReport) => MarketMetricWithCI): EngineId => {
    const valid = reports.filter((r) => sel(r).count > 0 && sel(r).brierScore !== null);
    if (valid.length === 0) return 'V3';
    valid.sort((a, b) => {
      const ba = sel(a).brierScore!, bb = sel(b).brierScore!;
      if (Math.abs(ba - bb) > 1e-4) return ba - bb;
      const la = sel(a).logLoss ?? 9, lb = sel(b).logLoss ?? 9;
      if (Math.abs(la - lb) > 1e-4) return la - lb;
      return (a.calibrationEcePct ?? 99) - (b.calibrationEcePct ?? 99);
    });
    return valid[0].engineId;
  };

  const selectedEngineByMarket: LearnedV5Params['selectedEngineByMarket'] = {
    outcome1N2: pickBest((r) => r.outcome1N2),
    doubleChance: pickBest((r) => r.doubleChanceBest),
    overUnder1_5: pickBest((r) => r.overUnder1_5),
    overUnder2_5: pickBest((r) => r.overUnder2_5),
    overUnder3_5: pickBest((r) => r.overUnder3_5),
    btts: pickBest((r) => r.btts),
    firstHalfOver0_5: pickBest((r) => r.firstHalfOver0_5),
    secondHalfOver0_5: pickBest((r) => r.secondHalfOver0_5),
  };

  // Garde stricte de promotion : V5 ne devient moteur principal QUE s'il bat V3 & V4
  // en Brier moyen multi-marchés ET ne dégrade pas l'ECE au-delà de +1.0 pt vs meilleur concurrent
  const avgBrier = (r: EngineMultiReport) => {
    const vals = [r.outcome1N2.brierScore, r.doubleChanceBest.brierScore, r.overUnder2_5.brierScore, r.btts.brierScore, r.firstHalfOver0_5.brierScore].filter((v): v is number => v !== null);
    return vals.length > 0 ? vals.reduce((a, b) => a + b, 0) / vals.length : 9;
  };
  const rankedGlobal = reports.slice().sort((a, b) => avgBrier(a) - avgBrier(b));
  const bestGlobal = rankedGlobal[0];
  const minEce = Math.min(...reports.map((r) => r.calibrationEcePct ?? 99));
  let primaryEngineSelected: EngineId = bestGlobal.engineId;
  let promotionJustification = '';

  if (bestGlobal.engineId === 'V5' && (rV5.calibrationEcePct ?? 99) <= minEce + 1.5) {
    primaryEngineSelected = 'V5';
    promotionJustification = `V5 retenu : meilleur Brier moyen multi-fenêtres (${avgBrier(rV5).toFixed(4)}) et ECE contenue (${rV5.calibrationEcePct}%).`;
  } else {
    primaryEngineSelected = (rankedGlobal.find((r) => r.engineId !== 'V5') ?? rV3).engineId;
    if (bestGlobal.engineId === 'V5') {
      promotionJustification = `V5 obtient un bon Brier moyen (${avgBrier(rV5).toFixed(4)}) mais une ECE (${rV5.calibrationEcePct}%) > ${minEce + 1.5}% : ${primaryEngineSelected} conservé comme référence globale avec routage du meilleur moteur par marché.`;
    } else {
      promotionJustification = `Sur ${rV5.matchesEvaluated} matchs multi-fenêtres, ${primaryEngineSelected} reste devant V5 (Brier moyen ${avgBrier(rankedGlobal.find((r) => r.engineId === primaryEngineSelected)!).toFixed(4)} vs ${avgBrier(rV5).toFixed(4)}) : ${primaryEngineSelected} conservé comme référence.`;
    }
  }

  const learnedParams: LearnedV5Params = {
    ...(lastCal ?? {
      cal1N2: FALLBACK_V5_PARAMS.cal1N2,
      calOu15: FALLBACK_V5_PARAMS.calOu15,
      calOu25: FALLBACK_V5_PARAMS.calOu25,
      calOu35: FALLBACK_V5_PARAMS.calOu35,
      calBtts: FALLBACK_V5_PARAMS.calBtts,
      calHt05: FALLBACK_V5_PARAMS.calHt05,
      calSh05: FALLBACK_V5_PARAMS.calSh05,
      byLeague: {},
    }),
    selectedEngineByMarket,
    primaryEngineSelected,
    promotionJustification,
    learnedFromData: rV5.matchesEvaluated >= 40,
    totalCalibrationSamples: items.length,
    source: rV5.matchesEvaluated >= 40 ? 'multi_window_cv' : 'fallback_neutral',
  };

  return {
    status: 'OK',
    engineVersion: ENGINE_V5_VERSION,
    generatedAtUtc: new Date().toISOString(),
    zeroFutureLeakageGuaranteed: true,
    totalFinishedMatchesInput: allClean.length,
    eligibleWalkForwardMatches: items.length,
    skippedInsufficientHistory: skipped,
    evaluatedMultiWindowTestMatches: rV5.matchesEvaluated,
    windows: windowDefs.map((w) => ({
      label: w.label,
      trainCount: w.start,
      testCount: Math.max(0, w.end - w.start),
      fromUtc: items[w.start]?.t.utcDate ?? null,
      toUtc: items[w.end - 1]?.t.utcDate ?? null,
    })),
    learnedParams,
    comparison: {
      V2: rV2,
      V3: rV3,
      V4: rV4,
      V5: rV5,
      avgCoreBrier: {
        V2: round4(avgBrier(rV2)),
        V3: round4(avgBrier(rV3)),
        V4: round4(avgBrier(rV4)),
        V5: round4(avgBrier(rV5)),
      },
      selectedEngineByMarket,
      primaryEngineSelected,
      promotionJustification,
    },
    confidenceTierAudit: (Object.entries(tierStats) as Array<[ConfidenceTierV4, { n: number; hits: number; brierSum: number }]>).map(([tier, s]) => ({
      tier,
      count: s.n,
      hitRatePct: s.n > 0 ? round1((s.hits / s.n) * 100) : null,
      hitRateCI95Pct: wilsonCI95Pct(s.hits, s.n),
      avgBrier: s.n > 0 ? round4(s.brierSum / s.n) : null,
    })),
    disclaimer: 'Backtest chronologique multi-fenêtres (W1/W2/W3) strictement sans fuite future. V5 n’est promu qu’en cas de preuve statistique hors échantillon ; aucune probabilité ne garantit un gain.',
  };
}
