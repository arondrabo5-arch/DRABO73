/**
 * DRABO73 VIP PRONOS — Moteur Prédictif V4 (V4.1)
 * Calibration Indépendante par Marché (1N2, Double Chance, Over/Under, BTTS, 1H, 2H)
 * + Profils d'Équipes Enrichis (5/10/15M, Dom/Ext, Taux de Buts/Clean Sheets/BTTS)
 * + Système de Confiance à 4 Niveaux (JOUABLE, PRUDENT, TRÈS PRUDENT, PASSER)
 * + Backtest Chronologique Strict V2 vs V3 vs V4 avec Intervalles de Confiance 95%.
 *
 * Règles absolues :
 *  - Zéro faux match, zéro résultat modifié, zéro statistique simulée, zéro xG inventé.
 *  - Zéro fuite future : apprentissage exclusivement sur TRAIN (50%) / VALIDATION (25%),
 *    évaluation finale sur TEST vierge (25%).
 *  - Une probabilité élevée n'est JAMAIS une garantie de réussite.
 */

import {
  type DixonColesDistribution,
  type CalibrationBin,
  type RiskLevel,
  type VipMarketPick,
  computeDixonColesDistribution,
  computeLeagueBaselineRates,
  computeHeadToHeadSummary,
  computeV2MatchParameters,
} from './poissonEngineV2.ts';
import {
  type StrictFinishedMatchV3,
  type ExtendedTeamForm15,
  filterStrictFinishedMatchesV3,
  computeTeamForm15,
  fitOpponentStrengthRatings,
  computeV3MatchPrediction,
} from './poissonEngineV3.ts';

export const ENGINE_V4_VERSION = 'v4-market-calibrated';

export type ConfidenceTierV4 = 'JOUABLE' | 'PRUDENT' | 'TRÈS PRUDENT' | 'PASSER';

export interface TeamEmpiricalRatesV4 {
  matchesCount15: number;
  venueMatchesCount: number;
  pointsPerGame5: number | null;
  pointsPerGame15: number | null;
  formTrend: 'HAUSSE' | 'STABLE' | 'BAISSE' | 'INCONNU';
  scoredRate: number | null;       // P(GF >= 1)
  concededRate: number | null;     // P(GA >= 1)
  cleanSheetRate: number | null;   // P(GA === 0)
  failedToScoreRate: number | null;// P(GF === 0)
  bttsRate: number | null;
  over15Rate: number | null;
  over25Rate: number | null;
  over35Rate: number | null;
  venueWinRate: number | null;
  venueScoredRate: number | null;
  venueConcededRate: number | null;
  htMatchesCount: number;
  htScoredRate: number | null;
  htConcededRate: number | null;
  htOver05Rate: number | null;
  shMatchesCount: number;
  shOver05Rate: number | null;
  shOver15Rate: number | null;
  dataQualityScore: number; // 0..100
}

export interface LeagueEmpiricalRatesV4 {
  matchesUsed: number;
  competitionScoped: boolean;
  homeGoalsMean: number;
  awayGoalsMean: number;
  over15Rate: number;
  over25Rate: number;
  over35Rate: number;
  bttsRate: number;
  htMatchesUsed: number;
  htHomeGoalsMean: number;
  htAwayGoalsMean: number;
  htOver05Rate: number;
  shHomeGoalsMean: number;
  shAwayGoalsMean: number;
  shOver05Rate: number;
  shOver15Rate: number;
}

export interface LearnedV4MarketParams {
  rho: number;
  weights1n2: { baseline: number; dixonColes: number; opponentAdjusted: number; formVenue: number };
  temp1n2: number;
  tempDc: number;
  // Over/Under weights (Poisson vs Empirical line rate vs League rate) + independent per-line temps
  weightsOu: { poisson: number; empirical: number; league: number };
  tempOu15: number;
  tempOu25: number;
  shiftOu25: number;
  tempOu35: number;
  // BTTS weights (Poisson vs Empirical product vs League rate) + independent calibration
  weightsBtts: { poisson: number; empirical: number; league: number };
  tempBtts: number;
  shiftBtts: number;
  // 1ère mi-temps (strictly official score.halfTime)
  weightsHt05: { poisson: number; empirical: number; league: number };
  tempHt05: number;
  shiftHt05: number;
  // 2ème mi-temps (strictly official fullTime - halfTime)
  tempSh05: number;
  learnedFromData: boolean;
  trainSampleSize: number;
  validationSampleSize: number;
  source: 'chronological_train_val' | 'fallback_prior';
  note: string;
}

export const FALLBACK_V4_PARAMS: LearnedV4MarketParams = {
  rho: -0.09,
  weights1n2: { baseline: 0.25, dixonColes: 0.30, opponentAdjusted: 0.25, formVenue: 0.20 },
  temp1n2: 1.0,
  tempDc: 1.0,
  weightsOu: { poisson: 0.55, empirical: 0.25, league: 0.20 },
  tempOu15: 1.0,
  tempOu25: 1.0,
  shiftOu25: 0.0,
  tempOu35: 1.0,
  weightsBtts: { poisson: 0.50, empirical: 0.30, league: 0.20 },
  tempBtts: 1.0,
  shiftBtts: 0.0,
  weightsHt05: { poisson: 0.55, empirical: 0.25, league: 0.20 },
  tempHt05: 1.0,
  shiftHt05: 0.0,
  tempSh05: 1.0,
  learnedFromData: false,
  trainSampleSize: 0,
  validationSampleSize: 0,
  source: 'fallback_prior',
  note: 'Paramètres neutres par défaut avant apprentissage chronologique Train/Validation sur données réelles.',
};

export interface ConfidenceDecisionV4 {
  tier: ConfidenceTierV4;
  shouldPass: boolean;
  gateScore: number; // 0-100 (qualité & convergence, JAMAIS une probabilité de gain)
  reasons: string[];
  signals: {
    insufficientData: boolean;
    modelDisagreement: boolean;
    highEntropy: boolean;
    limitedSample: boolean;
    staleData: boolean;
  };
  metrics: {
    maxModelGapPct: number;
    disagreementJs: number;
    entropyNormalized: number;
    minTeamMatches15: number;
    minEffectiveSampleSize: number;
    newestMatchAgeDays: number | null;
  };
  disclaimer: string;
}

export interface EngineV4MatchResult {
  engineVersion: typeof ENGINE_V4_VERSION;
  lambdaHome: number;
  lambdaAway: number;
  markets: {
    outcome1N2: {
      homeWinPct: number;
      drawPct: number;
      awayWinPct: number;
      p1Raw: number;
      pxRaw: number;
      p2Raw: number;
      sumCheckPct: number;
      temperatureApplied: number;
    };
    doubleChance: {
      dc1XPct: number;
      dcX2Pct: number;
      dc12Pct: number;
      dc1XRaw: number;
      dcX2Raw: number;
      dc12Raw: number;
      temperatureApplied: number;
    };
    overUnder: {
      over0_5Pct: number; under0_5Pct: number;
      over1_5Pct: number; under1_5Pct: number;
      over2_5Pct: number; under2_5Pct: number;
      over3_5Pct: number; under3_5Pct: number;
      over4_5Pct: number; under4_5Pct: number;
      over1_5Raw: number; over2_5Raw: number; over3_5Raw: number;
      expectedTotalGoals: number;
    };
    btts: {
      yesPct: number;
      noPct: number;
      yesRaw: number;
      empiricalProductPct: number;
      poissonBasePct: number;
      sumCheckPct: number;
    };
    firstHalf: {
      available: boolean;
      lambdaHome: number | null;
      lambdaAway: number | null;
      over0_5Pct: number | null;
      under0_5Pct: number | null;
      over1_5Pct: number | null;
      under1_5Pct: number | null;
      over0_5Raw: number | null;
      bttsYesPct: number | null;
      homePct: number | null;
      drawPct: number | null;
      awayPct: number | null;
      empiricalHtOver05Pct: number | null;
      sourceNote: string;
    };
    secondHalf: {
      available: boolean;
      lambdaHome: number | null;
      lambdaAway: number | null;
      over0_5Pct: number | null;
      under0_5Pct: number | null;
      over1_5Pct: number | null;
      under1_5Pct: number | null;
      over0_5Raw: number | null;
      sh15Raw: number | null;
      sourceNote: string;
    };
    exactScoresTop5: Array<{ home: number; away: number; score: string; pct: number; prob: number }>;
  };
  teamProfiles: {
    home: { form15: ExtendedTeamForm15; empirical: TeamEmpiricalRatesV4; opponentAttackRating: number; opponentDefenseRating: number };
    away: { form15: ExtendedTeamForm15; empirical: TeamEmpiricalRatesV4; opponentAttackRating: number; opponentDefenseRating: number };
  };
  h2hSummary: {
    matchesCount: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    note: string;
  };
  confidence: ConfidenceDecisionV4;
  learnedParams: LearnedV4MarketParams;
  disclaimer: string;
}

export interface UncertaintyCI95 {
  low: number;
  high: number;
}

export interface MarketMetricWithCI {
  count: number;
  hits: number;
  hitRatePct: number | null;
  hitRateCI95Pct: UncertaintyCI95 | null;
  brierScore: number | null;
  brierCI95: UncertaintyCI95 | null;
  logLoss: number | null;
  logLossCI95: UncertaintyCI95 | null;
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

function expWeight(tsMs: number, refMs: number, halfLifeDays: number): number {
  const ageDays = Math.max(0, (refMs - tsMs) / 86_400_000);
  return Math.exp((-Math.LN2 * ageDays) / Math.max(10, halfLifeDays));
}

function safeLogit(p: number): number {
  const pc = clamp(p, 1e-5, 1 - 1e-5);
  return Math.log(pc / (1 - pc));
}

function sigmoid(x: number): number {
  if (x >= 0) {
    const z = Math.exp(-x);
    return 1 / (1 + z);
  }
  const z = Math.exp(x);
  return z / (1 + z);
}

function calibrateBinary(p: number, temp: number, shift = 0): number {
  const safeT = clamp(temp, 0.72, 1.45);
  const safeS = clamp(shift, -0.35, 0.35);
  return clamp(sigmoid(safeLogit(p) / safeT + safeS), 1e-4, 1 - 1e-4);
}

function calibrate3Way(p1: number, px: number, p2: number, temp: number): [number, number, number] {
  const safeT = clamp(temp, 0.78, 1.35);
  const a1 = Math.pow(clamp(p1, 1e-6, 1), 1 / safeT);
  const ax = Math.pow(clamp(px, 1e-6, 1), 1 / safeT);
  const a2 = Math.pow(clamp(p2, 1e-6, 1), 1 / safeT);
  const s = a1 + ax + a2;
  return [a1 / s, ax / s, a2 / s];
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
  return {
    low: Number(Math.max(0, mean - 1.96 * se).toFixed(dec)),
    high: Number((mean + 1.96 * se).toFixed(dec)),
  };
}

function jsDiv3(a: [number, number, number], b: [number, number, number]): number {
  const m: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const kl = (p: [number, number, number], q: [number, number, number]) =>
    p.reduce((acc, pi, idx) => (pi > 1e-9 && q[idx] > 1e-9 ? acc + pi * Math.log(pi / q[idx]) : acc), 0);
  return clamp((0.5 * kl(a, m) + 0.5 * kl(b, m)) / Math.LN2, 0, 1);
}

function normEntropy3(p1: number, px: number, p2: number): number {
  const h = [p1, px, p2].reduce((acc, p) => (p > 1e-9 ? acc - p * Math.log(p) : acc), 0);
  return clamp(h / Math.log(3), 0, 1);
}

function teamMatchesRow(m: StrictFinishedMatchV3, id: number | null, nameLow: string): { matched: boolean; isHome: boolean } {
  if (id && m.homeTeamId && m.awayTeamId) {
    const isH = m.homeTeamId === id;
    const isA = m.awayTeamId === id;
    return { matched: isH !== isA, isHome: isH };
  }
  const isH = (id !== null && m.homeTeamId === id) || (nameLow !== '' && m.homeTeamName.toLowerCase() === nameLow);
  const isA = (id !== null && m.awayTeamId === id) || (nameLow !== '' && m.awayTeamName.toLowerCase() === nameLow);
  return { matched: isH !== isA, isHome: isH };
}

/**
 * Taux empiriques de ligue (compétition ciblée si >= 25M, sinon historique global),
 * incluant les moyennes réelles 1H et 2H issues strictement de score.halfTime officiel.
 */
export function computeLeagueEmpiricalRatesV4(
  competitionCode: string | undefined,
  strictHistory: StrictFinishedMatchV3[],
): LeagueEmpiricalRatesV4 {
  const compUpper = String(competitionCode || '').trim().toUpperCase();
  const scoped = compUpper ? strictHistory.filter((m) => m.competitionCode === compUpper) : [];
  const useScoped = scoped.length >= 25;
  const pool = useScoped ? scoped : strictHistory;
  const n = pool.length;
  if (n < 5) {
    return {
      matchesUsed: n,
      competitionScoped: false,
      homeGoalsMean: 1.48,
      awayGoalsMean: 1.21,
      over15Rate: 0.74,
      over25Rate: 0.50,
      over35Rate: 0.28,
      bttsRate: 0.52,
      htMatchesUsed: 0,
      htHomeGoalsMean: 0.65,
      htAwayGoalsMean: 0.53,
      htOver05Rate: 0.69,
      shHomeGoalsMean: 0.83,
      shAwayGoalsMean: 0.68,
      shOver05Rate: 0.77,
      shOver15Rate: 0.44,
    };
  }

  let hg = 0, ag = 0, o15 = 0, o25 = 0, o35 = 0, btts = 0;
  let htN = 0, htH = 0, htA = 0, ht05 = 0, shH = 0, shA = 0, sh05 = 0, sh15 = 0;
  for (const m of pool) {
    const tot = m.ftHome + m.ftAway;
    hg += m.ftHome; ag += m.ftAway;
    if (tot >= 2) o15++;
    if (tot >= 3) o25++;
    if (tot >= 4) o35++;
    if (m.ftHome > 0 && m.ftAway > 0) btts++;
    if (m.htHome !== null && m.htAway !== null && m.shHome !== null && m.shAway !== null) {
      htN++;
      htH += m.htHome; htA += m.htAway;
      if (m.htHome + m.htAway >= 1) ht05++;
      shH += m.shHome; shA += m.shAway;
      if (m.shHome + m.shAway >= 1) sh05++;
      if (m.shHome + m.shAway >= 2) sh15++;
    }
  }

  // Légère régularisation bayésienne vers les priors football européens
  const blend = (obs: number, cnt: number, prior: number, k = 12) => (cnt * obs + k * prior) / (cnt + k);
  return {
    matchesUsed: n,
    competitionScoped: useScoped,
    homeGoalsMean: round4(blend(hg / n, n, 1.48)),
    awayGoalsMean: round4(blend(ag / n, n, 1.21)),
    over15Rate: round4(blend(o15 / n, n, 0.74)),
    over25Rate: round4(blend(o25 / n, n, 0.50)),
    over35Rate: round4(blend(o35 / n, n, 0.28)),
    bttsRate: round4(blend(btts / n, n, 0.52)),
    htMatchesUsed: htN,
    htHomeGoalsMean: htN >= 5 ? round4(blend(htH / htN, htN, 0.65)) : 0.65,
    htAwayGoalsMean: htN >= 5 ? round4(blend(htA / htN, htN, 0.53)) : 0.53,
    htOver05Rate: htN >= 5 ? round4(blend(ht05 / htN, htN, 0.69)) : 0.69,
    shHomeGoalsMean: htN >= 5 ? round4(blend(shH / htN, htN, 0.83)) : 0.83,
    shAwayGoalsMean: htN >= 5 ? round4(blend(shA / htN, htN, 0.68)) : 0.68,
    shOver05Rate: htN >= 5 ? round4(blend(sh05 / htN, htN, 0.77)) : 0.77,
    shOver15Rate: htN >= 5 ? round4(blend(sh15 / htN, htN, 0.44)) : 0.44,
  };
}

/**
 * Taux empiriques pondérés d'une équipe (buts marqués/encaissés, clean sheets, BTTS, O/U, 1H/2H, tendance).
 */
export function computeTeamEmpiricalRatesV4(
  teamId: number | string | undefined,
  teamName: string,
  forVenue: 'HOME' | 'AWAY',
  strictHistory: StrictFinishedMatchV3[],
  refMs: number,
  halfLifeDays = 32,
): TeamEmpiricalRatesV4 {
  const numId = teamId && Number(teamId) > 0 ? Number(teamId) : null;
  const low = String(teamName || '').trim().toLowerCase();
  const rows: Array<{ m: StrictFinishedMatchV3; isHome: boolean }> = [];
  for (const m of strictHistory) {
    const r = teamMatchesRow(m, numId, low);
    if (r.matched) rows.push({ m, isHome: r.isHome });
    if (rows.length >= 15) break;
  }

  let wSum = 0, wScored = 0, wConceded = 0, wCs = 0, wFts = 0, wBtts = 0, wO15 = 0, wO25 = 0, wO35 = 0;
  let vN = 0, vWSum = 0, vWin = 0, vScored = 0, vConceded = 0;
  let htN = 0, htW = 0, htScored = 0, htConceded = 0, ht05 = 0;
  let shN = 0, shW = 0, sh05 = 0, sh15 = 0;
  let pts5 = 0, cnt5 = 0, pts15 = 0;

  for (let i = 0; i < rows.length; i++) {
    const { m, isHome } = rows[i];
    const gf = isHome ? m.ftHome : m.ftAway;
    const ga = isHome ? m.ftAway : m.ftHome;
    const tot = gf + ga;
    const w = expWeight(m.tsMs, refMs, halfLifeDays);
    const pts = gf > ga ? 3 : gf === ga ? 1 : 0;
    pts15 += pts;
    if (i < 5) { pts5 += pts; cnt5++; }

    wSum += w;
    if (gf >= 1) wScored += w; else wFts += w;
    if (ga >= 1) wConceded += w; else wCs += w;
    if (gf >= 1 && ga >= 1) wBtts += w;
    if (tot >= 2) wO15 += w;
    if (tot >= 3) wO25 += w;
    if (tot >= 4) wO35 += w;

    if ((forVenue === 'HOME' && isHome) || (forVenue === 'AWAY' && !isHome)) {
      vN++; vWSum += w;
      if (gf > ga) vWin += w;
      if (gf >= 1) vScored += w;
      if (ga >= 1) vConceded += w;
    }

    if (m.htHome !== null && m.htAway !== null) {
      const hgf = isHome ? m.htHome : m.htAway;
      const hga = isHome ? m.htAway : m.htHome;
      htN++; htW += w;
      if (hgf >= 1) htScored += w;
      if (hga >= 1) htConceded += w;
      if (hgf + hga >= 1) ht05 += w;
    }

    if (m.shHome !== null && m.shAway !== null) {
      const shTot = m.shHome + m.shAway;
      shN++; shW += w;
      if (shTot >= 1) sh05 += w;
      if (shTot >= 2) sh15 += w;
    }
  }

  const ppg5 = cnt5 > 0 ? Number((pts5 / cnt5).toFixed(2)) : null;
  const ppg15 = rows.length > 0 ? Number((pts15 / rows.length).toFixed(2)) : null;
  let formTrend: TeamEmpiricalRatesV4['formTrend'] = 'INCONNU';
  if (ppg5 !== null && ppg15 !== null && rows.length >= 6) {
    if (ppg5 - ppg15 >= 0.35) formTrend = 'HAUSSE';
    else if (ppg15 - ppg5 >= 0.35) formTrend = 'BAISSE';
    else formTrend = 'STABLE';
  }

  const newestAge = rows.length > 0 ? Math.max(0, (refMs - rows[0].m.tsMs) / 86_400_000) : 99;
  const sampleScore = Math.min(55, (rows.length / 10) * 55);
  const venueScore = Math.min(20, (vN / 5) * 20);
  const htScore = htN >= 5 ? 15 : (htN / 5) * 15;
  const freshScore = newestAge <= 7 ? 10 : newestAge <= 14 ? 7 : newestAge <= 21 ? 4 : 0;
  const dataQualityScore = Math.round(clamp(sampleScore + venueScore + htScore + freshScore, 0, 100));

  const div = (a: number, b: number) => (b > 0 ? round4(a / b) : null);
  return {
    matchesCount15: rows.length,
    venueMatchesCount: vN,
    pointsPerGame5: ppg5,
    pointsPerGame15: ppg15,
    formTrend,
    scoredRate: div(wScored, wSum),
    concededRate: div(wConceded, wSum),
    cleanSheetRate: div(wCs, wSum),
    failedToScoreRate: div(wFts, wSum),
    bttsRate: div(wBtts, wSum),
    over15Rate: div(wO15, wSum),
    over25Rate: div(wO25, wSum),
    over35Rate: div(wO35, wSum),
    venueWinRate: div(vWin, vWSum),
    venueScoredRate: div(vScored, vWSum),
    venueConcededRate: div(vConceded, vWSum),
    htMatchesCount: htN,
    htScoredRate: div(htScored, htW),
    htConcededRate: div(htConceded, htW),
    htOver05Rate: div(ht05, htW),
    shMatchesCount: shN,
    shOver05Rate: div(sh05, shW),
    shOver15Rate: div(sh15, shW),
    dataQualityScore,
  };
}

/**
 * Système de confiance à 4 niveaux : JOUABLE, PRUDENT, TRÈS PRUDENT, PASSER.
 */
export function computeConfidenceTierV4(input: {
  homeForm: ExtendedTeamForm15;
  awayForm: ExtendedTeamForm15;
  subModels: Array<{ p1: number; px: number; p2: number }>;
  ensemble1n2: [number, number, number];
}): ConfidenceDecisionV4 {
  const { homeForm: h, awayForm: a, subModels, ensemble1n2 } = input;
  const minMatches = Math.min(h.matchesCount15, a.matchesCount15);
  const minEss = Math.min(h.effectiveSampleSize, a.effectiveSampleSize);
  const ages = [h.newestMatchAgeDays, a.newestMatchAgeDays].filter((v): v is number => v !== null);
  const maxAge = ages.length > 0 ? Math.max(...ages) : null;

  let maxGap = 0;
  let jsMax = 0;
  for (let i = 0; i < subModels.length; i++) {
    for (let j = i + 1; j < subModels.length; j++) {
      const A: [number, number, number] = [subModels[i].p1, subModels[i].px, subModels[i].p2];
      const B: [number, number, number] = [subModels[j].p1, subModels[j].px, subModels[j].p2];
      maxGap = Math.max(maxGap, Math.abs(A[0] - B[0]) * 100, Math.abs(A[1] - B[1]) * 100, Math.abs(A[2] - B[2]) * 100);
      jsMax = Math.max(jsMax, jsDiv3(A, B));
    }
  }
  const entropyNorm = normEntropy3(ensemble1n2[0], ensemble1n2[1], ensemble1n2[2]);

  const insufficientData = minMatches < 3;
  const limitedSample = minMatches < 6 || minEss < 4.5;
  const modelDisagreement = maxGap >= 14 || jsMax >= 0.035;
  const severeDisagreement = maxGap >= 22 || jsMax >= 0.07;
  const highEntropy = entropyNorm >= 0.955;
  const staleData = maxAge !== null && maxAge > 21;
  const criticalStale = maxAge !== null && maxAge > 32;

  const reasons: string[] = [];
  if (insufficientData) reasons.push(`Données insuffisantes (min ${minMatches} match(s) officiel(s)/équipe).`);
  else if (limitedSample) reasons.push(`Échantillon limité (${minMatches}M min, effectif ${minEss.toFixed(1)}).`);
  if (severeDisagreement) reasons.push(`Désaccord majeur entre modèles (écart max ${maxGap.toFixed(1)} pts).`);
  else if (modelDisagreement) reasons.push(`Divergence entre modèles (écart max ${maxGap.toFixed(1)} pts).`);
  if (highEntropy) reasons.push(`Match très incertain / ouvert (entropie 1N2 ${(entropyNorm * 100).toFixed(1)}%).`);
  if (criticalStale) reasons.push(`Historique trop ancien (${maxAge?.toFixed(0)} jours).`);
  else if (staleData) reasons.push(`Fraîcheur réduite (${maxAge?.toFixed(0)} jours).`);

  let gateScore = 100;
  if (minMatches < 3) gateScore -= 50;
  else if (minMatches < 5) gateScore -= 24;
  else if (minMatches < 8) gateScore -= 10;
  if (minEss < 4.5) gateScore -= 10;
  gateScore -= Math.min(30, Math.max(0, (maxGap - 6) * 1.4));
  gateScore -= Math.min(20, Math.max(0, (entropyNorm - 0.88) * 170));
  if (criticalStale) gateScore -= 30;
  else if (staleData) gateScore -= 14;
  gateScore = Math.round(clamp(gateScore, 0, 100));

  let tier: ConfidenceTierV4 = 'JOUABLE';
  if (minMatches < 2 || severeDisagreement || criticalStale || gateScore < 42) {
    tier = 'PASSER';
  } else if (insufficientData || modelDisagreement || highEntropy || minEss < 4.0 || gateScore < 60) {
    tier = 'TRÈS PRUDENT';
  } else if (minMatches < 8 || limitedSample || staleData || maxGap >= 10 || gateScore < 78) {
    tier = 'PRUDENT';
  }

  if (reasons.length === 0) {
    reasons.push('Convergence inter-modèles satisfaisante et historique récent suffisant.');
  }

  return {
    tier,
    shouldPass: tier === 'PASSER',
    gateScore,
    reasons,
    signals: { insufficientData, modelDisagreement, highEntropy, limitedSample, staleData },
    metrics: {
      maxModelGapPct: round1(maxGap),
      disagreementJs: round4(jsMax),
      entropyNormalized: round4(entropyNorm),
      minTeamMatches15: minMatches,
      minEffectiveSampleSize: Number(minEss.toFixed(2)),
      newestMatchAgeDays: maxAge,
    },
    disclaimer:
      'Indice de qualité statistique (JOUABLE / PRUDENT / TRÈS PRUDENT / PASSER). Une probabilité élevée ne constitue jamais une garantie de réussite.',
  };
}

interface MatchFeaturesV4 {
  home15: ExtendedTeamForm15;
  away15: ExtendedTeamForm15;
  homeEmp: TeamEmpiricalRatesV4;
  awayEmp: TeamEmpiricalRatesV4;
  league: LeagueEmpiricalRatesV4;
  h2h: ReturnType<typeof computeHeadToHeadSummary>;
  ratingsMeta: { homeAttackRating: number; homeDefenseRating: number; awayAttackRating: number; awayDefenseRating: number };
  sub: {
    base: { lamH: number; lamA: number; p1: number; px: number; p2: number; o15: number; o25: number; o35: number; btts: number; d: DixonColesDistribution };
    dc: { lamH: number; lamA: number; p1: number; px: number; p2: number; o15: number; o25: number; o35: number; btts: number; d: DixonColesDistribution };
    opp: { lamH: number; lamA: number; p1: number; px: number; p2: number; o15: number; o25: number; o35: number; btts: number; d: DixonColesDistribution };
    fv: { lamH: number; lamA: number; p1: number; px: number; p2: number; o15: number; o25: number; o35: number; btts: number; d: DixonColesDistribution };
  };
  empO15: number;
  empO25: number;
  empO35: number;
  empBttsProduct: number;
  // 1H official features
  hasRealHT: boolean;
  htLamH: number | null;
  htLamA: number | null;
  htPoisson05: number | null;
  htPoisson15: number | null;
  htBtts: number | null;
  htP1: number | null;
  htPx: number | null;
  htP2: number | null;
  htEmp05: number | null;
  // 2H official features
  hasReal2H: boolean;
  shLamH: number | null;
  shLamA: number | null;
  shPoisson05: number | null;
  shPoisson15: number | null;
  shEmp05: number | null;
}

function buildSub(lamH: number, lamA: number, rho: number) {
  const lh = round4(clamp(lamH, 0.2, 4.3));
  const la = round4(clamp(lamA, 0.18, 3.9));
  const d = computeDixonColesDistribution(lh, la, rho);
  return {
    lamH: lh, lamA: la,
    p1: d.p1Raw / 100, px: d.pxRaw / 100, p2: d.p2Raw / 100,
    o15: d.over1_5Raw / 100, o25: d.over2_5Raw / 100, o35: d.over3_5Raw / 100,
    btts: d.bttsRaw / 100, d,
  };
}

function extractFeaturesV4(
  match: any,
  strictHistory: StrictFinishedMatchV3[],
  refMs: number,
  rho: number,
  cachedRatings?: ReturnType<typeof fitOpponentStrengthRatings>,
): MatchFeaturesV4 {
  const homeName = match?.homeTeam?.name || 'Équipe Domicile';
  const awayName = match?.awayTeam?.name || 'Équipe Extérieur';
  const homeId = match?.homeTeam?.id && Number(match.homeTeam.id) > 0 ? Number(match.homeTeam.id) : null;
  const awayId = match?.awayTeam?.id && Number(match.awayTeam.id) > 0 ? Number(match.awayTeam.id) : null;
  const compCode = match?.competition?.code;

  const home15 = computeTeamForm15(homeId ?? undefined, homeName, strictHistory, refMs, 32);
  const away15 = computeTeamForm15(awayId ?? undefined, awayName, strictHistory, refMs, 32);
  const homeEmp = computeTeamEmpiricalRatesV4(homeId ?? undefined, homeName, 'HOME', strictHistory, refMs, 32);
  const awayEmp = computeTeamEmpiricalRatesV4(awayId ?? undefined, awayName, 'AWAY', strictHistory, refMs, 32);
  const league = computeLeagueEmpiricalRatesV4(compCode, strictHistory);
  const leagueV2 = computeLeagueBaselineRates(compCode, strictHistory);
  const h2h = computeHeadToHeadSummary(homeId ?? undefined, homeName, awayId ?? undefined, awayName, strictHistory);

  const avgG = (league.homeGoalsMean + league.awayGoalsMean) / 2;
  const shrink = (obs: number | null, n: number, prior: number, k: number) =>
    obs === null || n <= 0 ? prior : (n * obs + k * prior) / (n + k);
  const blendV = (ov: number, vObs: number | null, vN: number, vPrior: number, kV = 4.5) => {
    if (vObs === null || vN <= 0) return ov;
    const w = clamp(vN / (vN + kV), 0, 0.52);
    return (1 - w) * ov + w * shrink(vObs, vN, vPrior, kV);
  };

  // Sub-models
  const base = buildSub(league.homeGoalsMean, league.awayGoalsMean, 0);

  const hAtt = blendV(shrink(home15.weightedAvgGoalsFor, home15.matchesCount15, avgG, 3.0), home15.weightedHomeAvgGoalsFor, home15.homeMatchesCount15, league.homeGoalsMean);
  const hDef = blendV(shrink(home15.weightedAvgGoalsAgainst, home15.matchesCount15, avgG, 3.0), home15.weightedHomeAvgGoalsAgainst, home15.homeMatchesCount15, league.awayGoalsMean);
  const aAtt = blendV(shrink(away15.weightedAvgGoalsFor, away15.matchesCount15, avgG, 3.0), away15.weightedAwayAvgGoalsFor, away15.awayMatchesCount15, league.awayGoalsMean);
  const aDef = blendV(shrink(away15.weightedAvgGoalsAgainst, away15.matchesCount15, avgG, 3.0), away15.weightedAwayAvgGoalsAgainst, away15.awayMatchesCount15, league.homeGoalsMean);

  const dc = buildSub(
    league.homeGoalsMean * clamp(hAtt / Math.max(0.4, avgG), 0.4, 2.2) * clamp(aDef / Math.max(0.4, avgG), 0.4, 2.2),
    league.awayGoalsMean * clamp(aAtt / Math.max(0.4, avgG), 0.4, 2.2) * clamp(hDef / Math.max(0.4, avgG), 0.4, 2.2),
    rho,
  );

  const ratings = cachedRatings ?? fitOpponentStrengthRatings(strictHistory, refMs, { competitionCode: compCode, halfLifeDays: 32 });
  const hk = homeId ? `id:${homeId}` : `name:${homeName.trim().toLowerCase()}`;
  const ak = awayId ? `id:${awayId}` : `name:${awayName.trim().toLowerCase()}`;
  const rHa = ratings.att.get(hk) ?? 0;
  const rHd = ratings.def.get(hk) ?? 0;
  const rAa = ratings.att.get(ak) ?? 0;
  const rAd = ratings.def.get(ak) ?? 0;
  const opp = buildSub(
    Math.exp(ratings.mu + ratings.homeAdvLog + rHa - rAd),
    Math.exp(ratings.mu + rAa - rHd),
    rho,
  );

  let fvH = ((shrink(home15.weightedAvgGoalsFor, home15.matchesCount15, avgG, 3.2) + shrink(away15.weightedAvgGoalsAgainst, away15.matchesCount15, avgG, 3.2)) / 2) * (leagueV2.homeGoalsMean / Math.max(0.5, avgG));
  let fvA = ((shrink(away15.weightedAvgGoalsFor, away15.matchesCount15, avgG, 3.2) + shrink(home15.weightedAvgGoalsAgainst, home15.matchesCount15, avgG, 3.2)) / 2) * (leagueV2.awayGoalsMean / Math.max(0.5, avgG));
  if (h2h.matchesCount > 0 && h2h.homeAvgGoals !== null && h2h.awayAvgGoals !== null && h2h.weightApplied > 0) {
    const wh = Math.min(0.10, h2h.weightApplied);
    fvH = (1 - wh) * fvH + wh * h2h.homeAvgGoals;
    fvA = (1 - wh) * fvA + wh * h2h.awayAvgGoals;
  }
  const fv = buildSub(fvH, fvA, rho * 0.8);

  // Empirical rates shrunk to league priors (captures team-specific variance & clean-sheet tendencies!)
  const empO15 = clamp((shrink(homeEmp.over15Rate, homeEmp.matchesCount15, league.over15Rate, 5) + shrink(awayEmp.over15Rate, awayEmp.matchesCount15, league.over15Rate, 5)) / 2, 0.05, 0.98);
  const empO25 = clamp((shrink(homeEmp.over25Rate, homeEmp.matchesCount15, league.over25Rate, 5) + shrink(awayEmp.over25Rate, awayEmp.matchesCount15, league.over25Rate, 5)) / 2, 0.05, 0.95);
  const empO35 = clamp((shrink(homeEmp.over35Rate, homeEmp.matchesCount15, league.over35Rate, 5) + shrink(awayEmp.over35Rate, awayEmp.matchesCount15, league.over35Rate, 5)) / 2, 0.03, 0.90);

  // Dedicated BTTS estimator: P(H scores >= 1) * P(A scores >= 1) using real scoring/conceding rates
  const pScoreH = shrink(
    homeEmp.venueScoredRate !== null && homeEmp.venueMatchesCount >= 3
      ? 0.55 * homeEmp.venueScoredRate + 0.45 * (homeEmp.scoredRate ?? 0.72)
      : homeEmp.scoredRate,
    homeEmp.matchesCount15, 0.74, 5,
  );
  const pConcA = shrink(
    awayEmp.venueConcededRate !== null && awayEmp.venueMatchesCount >= 3
      ? 0.55 * awayEmp.venueConcededRate + 0.45 * (awayEmp.concededRate ?? 0.74)
      : awayEmp.concededRate,
    awayEmp.matchesCount15, 0.74, 5,
  );
  const pScoreA = shrink(
    awayEmp.venueScoredRate !== null && awayEmp.venueMatchesCount >= 3
      ? 0.55 * awayEmp.venueScoredRate + 0.45 * (awayEmp.scoredRate ?? 0.68)
      : awayEmp.scoredRate,
    awayEmp.matchesCount15, 0.68, 5,
  );
  const pConcH = shrink(
    homeEmp.venueConcededRate !== null && homeEmp.venueMatchesCount >= 3
      ? 0.55 * homeEmp.venueConcededRate + 0.45 * (homeEmp.concededRate ?? 0.68)
      : homeEmp.concededRate,
    homeEmp.matchesCount15, 0.68, 5,
  );
  const empBttsFreq = (shrink(homeEmp.bttsRate, homeEmp.matchesCount15, league.bttsRate, 5) + shrink(awayEmp.bttsRate, awayEmp.matchesCount15, league.bttsRate, 5)) / 2;
  const empBttsProd = clamp(0.55 * ((pScoreH + pConcA) / 2) * ((pScoreA + pConcH) / 2) + 0.45 * empBttsFreq, 0.08, 0.92);

  // 1ère MT (strictly official score.halfTime) using league-specific HT means & HT scoring rates!
  const hasRealHT = home15.htMatchesCount15 >= 2 && away15.htMatchesCount15 >= 2;
  let htLamH: number | null = null, htLamA: number | null = null;
  let htPoisson05: number | null = null, htPoisson15: number | null = null, htBtts: number | null = null;
  let htP1: number | null = null, htPx: number | null = null, htP2: number | null = null, htEmp05: number | null = null;
  if (hasRealHT) {
    const hHtF = shrink(home15.weightedHtGoalsFor, home15.htMatchesCount15, league.htHomeGoalsMean, 3.5);
    const hHtA = shrink(home15.weightedHtGoalsAgainst, home15.htMatchesCount15, league.htAwayGoalsMean, 3.5);
    const aHtF = shrink(away15.weightedHtGoalsFor, away15.htMatchesCount15, league.htAwayGoalsMean, 3.5);
    const aHtA = shrink(away15.weightedHtGoalsAgainst, away15.htMatchesCount15, league.htHomeGoalsMean, 3.5);
    htLamH = round4(clamp((hHtF + aHtA) / 2, 0.12, 2.2));
    htLamA = round4(clamp((aHtF + hHtA) / 2, 0.10, 2.0));
    const hd = computeDixonColesDistribution(htLamH, htLamA, rho * 0.6, 8);
    htPoisson05 = hd.over0_5Raw / 100;
    htPoisson15 = hd.over1_5Raw / 100;
    htBtts = hd.bttsRaw / 100;
    htP1 = hd.p1Raw / 100;
    htPx = hd.pxRaw / 100;
    htP2 = hd.p2Raw / 100;
    const hHt05 = shrink(homeEmp.htOver05Rate, homeEmp.htMatchesCount, league.htOver05Rate, 4.5);
    const aHt05 = shrink(awayEmp.htOver05Rate, awayEmp.htMatchesCount, league.htOver05Rate, 4.5);
    const hZero = (1 - shrink(homeEmp.htScoredRate, homeEmp.htMatchesCount, 0.48, 4.5)) * (1 - shrink(awayEmp.htConcededRate, awayEmp.htMatchesCount, 0.48, 4.5));
    const aZero = (1 - shrink(awayEmp.htScoredRate, awayEmp.htMatchesCount, 0.42, 4.5)) * (1 - shrink(homeEmp.htConcededRate, homeEmp.htMatchesCount, 0.42, 4.5));
    const comb = clamp(1 - Math.sqrt(clamp(hZero * aZero, 0.01, 0.99)), 0.15, 0.95);
    htEmp05 = clamp(0.6 * ((hHt05 + aHt05) / 2) + 0.4 * comb, 0.15, 0.95);
  }

  // 2ème MT (strictly official fullTime - halfTime)
  const hasReal2H = home15.shMatchesCount15 >= 2 && away15.shMatchesCount15 >= 2;
  let shLamH: number | null = null, shLamA: number | null = null;
  let shPoisson05: number | null = null, shPoisson15: number | null = null, shEmp05: number | null = null;
  if (hasReal2H) {
    const hShF = shrink(home15.weightedShGoalsFor, home15.shMatchesCount15, league.shHomeGoalsMean, 3.5);
    const hShA = shrink(home15.weightedShGoalsAgainst, home15.shMatchesCount15, league.shAwayGoalsMean, 3.5);
    const aShF = shrink(away15.weightedShGoalsFor, away15.shMatchesCount15, league.shAwayGoalsMean, 3.5);
    const aShA = shrink(away15.weightedShGoalsAgainst, away15.shMatchesCount15, league.shHomeGoalsMean, 3.5);
    shLamH = round4(clamp((hShF + aShA) / 2, 0.12, 2.5));
    shLamA = round4(clamp((aShF + hShA) / 2, 0.10, 2.2));
    const sd = computeDixonColesDistribution(shLamH, shLamA, rho * 0.65, 8);
    shPoisson05 = sd.over0_5Raw / 100;
    shPoisson15 = sd.over1_5Raw / 100;
    shEmp05 = clamp((shrink(homeEmp.shOver05Rate, homeEmp.shMatchesCount, league.shOver05Rate, 4.5) + shrink(awayEmp.shOver05Rate, awayEmp.shMatchesCount, league.shOver05Rate, 4.5)) / 2, 0.15, 0.96);
  }

  return {
    home15, away15, homeEmp, awayEmp, league, h2h,
    ratingsMeta: {
      homeAttackRating: Number(Math.exp(rHa).toFixed(3)),
      homeDefenseRating: Number(Math.exp(-rHd).toFixed(3)),
      awayAttackRating: Number(Math.exp(rAa).toFixed(3)),
      awayDefenseRating: Number(Math.exp(-rAd).toFixed(3)),
    },
    sub: { base, dc, opp, fv },
    empO15, empO25, empO35,
    empBttsProduct: empBttsProd,
    hasRealHT, htLamH, htLamA, htPoisson05, htPoisson15, htBtts, htP1, htPx, htP2, htEmp05,
    hasReal2H, shLamH, shLamA, shPoisson05, shPoisson15, shEmp05,
  };
}

function applyV4ParamsToFeatures(f: MatchFeaturesV4, params: LearnedV4MarketParams) {
  const w1 = params.weights1n2;
  const s1 = w1.baseline + w1.dixonColes + w1.opponentAdjusted + w1.formVenue || 1;
  const rawP1 = (w1.baseline * f.sub.base.p1 + w1.dixonColes * f.sub.dc.p1 + w1.opponentAdjusted * f.sub.opp.p1 + w1.formVenue * f.sub.fv.p1) / s1;
  const rawPX = (w1.baseline * f.sub.base.px + w1.dixonColes * f.sub.dc.px + w1.opponentAdjusted * f.sub.opp.px + w1.formVenue * f.sub.fv.px) / s1;
  const rawP2 = (w1.baseline * f.sub.base.p2 + w1.dixonColes * f.sub.dc.p2 + w1.opponentAdjusted * f.sub.opp.p2 + w1.formVenue * f.sub.fv.p2) / s1;
  const [p1, px, p2] = calibrate3Way(rawP1, rawPX, rawP2, params.temp1n2);

  // Double chance calibrated independently from pre-smoothed raw 1N2 sums (fixes V3 T1N2 over-smoothing!)
  const dc1X = calibrateBinary(rawP1 + rawPX, params.tempDc);
  const dcX2 = calibrateBinary(rawPX + rawP2, params.tempDc);
  const dc12 = calibrateBinary(rawP1 + rawP2, params.tempDc);

  const lamH = round4((w1.baseline * f.sub.base.lamH + w1.dixonColes * f.sub.dc.lamH + w1.opponentAdjusted * f.sub.opp.lamH + w1.formVenue * f.sub.fv.lamH) / s1);
  const lamA = round4((w1.baseline * f.sub.base.lamA + w1.dixonColes * f.sub.dc.lamA + w1.opponentAdjusted * f.sub.opp.lamA + w1.formVenue * f.sub.fv.lamA) / s1);
  const ensDist = computeDixonColesDistribution(lamH, lamA, params.rho);

  // Over/Under dedicated blend + per-line independent calibration
  const wo = params.weightsOu;
  const so = wo.poisson + wo.empirical + wo.league || 1;
  const poisO15 = 0.45 * f.sub.dc.o15 + 0.30 * f.sub.opp.o15 + 0.25 * f.sub.fv.o15;
  const poisO25 = 0.45 * f.sub.dc.o25 + 0.30 * f.sub.opp.o25 + 0.25 * f.sub.fv.o25;
  const poisO35 = 0.45 * f.sub.dc.o35 + 0.30 * f.sub.opp.o35 + 0.25 * f.sub.fv.o35;

  const o05 = calibrateBinary(ensDist.over0_5Raw / 100, params.tempOu15);
  const o15 = calibrateBinary((wo.poisson * poisO15 + wo.empirical * f.empO15 + wo.league * f.league.over15Rate) / so, params.tempOu15);
  const o25 = calibrateBinary((wo.poisson * poisO25 + wo.empirical * f.empO25 + wo.league * f.league.over25Rate) / so, params.tempOu25, params.shiftOu25);
  const o35 = calibrateBinary((wo.poisson * poisO35 + wo.empirical * f.empO35 + wo.league * f.league.over35Rate) / so, params.tempOu35);
  const o45 = calibrateBinary(ensDist.over4_5Raw / 100, params.tempOu35);

  // BTTS dedicated blend + independent calibration
  const wb = params.weightsBtts;
  const sb = wb.poisson + wb.empirical + wb.league || 1;
  const poisBtts = 0.45 * f.sub.dc.btts + 0.30 * f.sub.opp.btts + 0.25 * f.sub.fv.btts;
  const btts = calibrateBinary((wb.poisson * poisBtts + wb.empirical * f.empBttsProduct + wb.league * f.league.bttsRate) / sb, params.tempBtts, params.shiftBtts);

  // 1H dedicated blend + independent calibration
  let ht05: number | null = null;
  if (f.hasRealHT && f.htPoisson05 !== null && f.htEmp05 !== null) {
    const wh = params.weightsHt05;
    const sh = wh.poisson + wh.empirical + wh.league || 1;
    const rawHt05 = (wh.poisson * f.htPoisson05 + wh.empirical * f.htEmp05 + wh.league * f.league.htOver05Rate) / sh;
    ht05 = calibrateBinary(rawHt05, params.tempHt05, params.shiftHt05);
  }

  // 2H dedicated blend + independent calibration
  let sh05: number | null = null;
  if (f.hasReal2H && f.shPoisson05 !== null && f.shEmp05 !== null) {
    const rawSh05 = 0.55 * f.shPoisson05 + 0.25 * f.shEmp05 + 0.20 * f.league.shOver05Rate;
    sh05 = calibrateBinary(rawSh05, params.tempSh05);
  }

  return {
    lamH, lamA, ensDist,
    rawP1, rawPX, rawP2,
    p1, px, p2,
    dc1X, dcX2, dc12,
    o05, o15, o25, o35, o45,
    btts, poisBtts,
    ht05,
    sh05,
    sh15: f.shPoisson15,
  };
}

/**
 * Prédiction complète du moteur V4 pour un match donné.
 */
export function computeV4MatchPrediction(
  match: any,
  rawHistory: any[],
  options: {
    referenceTimeMs?: number;
    learnedParams?: LearnedV4MarketParams;
    strictHistory?: StrictFinishedMatchV3[];
    cachedRatings?: ReturnType<typeof fitOpponentStrengthRatings>;
  } = {},
): EngineV4MatchResult {
  const refMs = options.referenceTimeMs ?? Date.now();
  const params = options.learnedParams ?? FALLBACK_V4_PARAMS;
  const strictHistory = options.strictHistory ?? filterStrictFinishedMatchesV3(rawHistory, refMs);
  const f = extractFeaturesV4(match, strictHistory, refMs, params.rho, options.cachedRatings);
  const out = applyV4ParamsToFeatures(f, params);

  const p1Pct = round1(out.p1 * 100);
  const pxPct = round1(out.px * 100);
  const p2Pct = round1(100 - p1Pct - pxPct);
  const o05Pct = round1(out.o05 * 100);
  const o15Pct = round1(out.o15 * 100);
  const o25Pct = round1(out.o25 * 100);
  const o35Pct = round1(out.o35 * 100);
  const o45Pct = round1(out.o45 * 100);
  const bttsPct = round1(out.btts * 100);

  const confidence = computeConfidenceTierV4({
    homeForm: f.home15,
    awayForm: f.away15,
    subModels: [f.sub.dc, f.sub.opp, f.sub.fv],
    ensemble1n2: [out.p1, out.px, out.p2],
  });

  return {
    engineVersion: ENGINE_V4_VERSION,
    lambdaHome: out.lamH,
    lambdaAway: out.lamA,
    markets: {
      outcome1N2: {
        homeWinPct: p1Pct, drawPct: pxPct, awayWinPct: p2Pct,
        p1Raw: round4(out.p1), pxRaw: round4(out.px), p2Raw: round4(out.p2),
        sumCheckPct: round1(p1Pct + pxPct + p2Pct),
        temperatureApplied: params.temp1n2,
      },
      doubleChance: {
        dc1XPct: round1(out.dc1X * 100),
        dcX2Pct: round1(out.dcX2 * 100),
        dc12Pct: round1(out.dc12 * 100),
        dc1XRaw: round4(out.dc1X),
        dcX2Raw: round4(out.dcX2),
        dc12Raw: round4(out.dc12),
        temperatureApplied: params.tempDc,
      },
      overUnder: {
        over0_5Pct: o05Pct, under0_5Pct: round1(100 - o05Pct),
        over1_5Pct: o15Pct, under1_5Pct: round1(100 - o15Pct),
        over2_5Pct: o25Pct, under2_5Pct: round1(100 - o25Pct),
        over3_5Pct: o35Pct, under3_5Pct: round1(100 - o35Pct),
        over4_5Pct: o45Pct, under4_5Pct: round1(100 - o45Pct),
        over1_5Raw: round4(out.o15), over2_5Raw: round4(out.o25), over3_5Raw: round4(out.o35),
        expectedTotalGoals: round1(out.lamH + out.lamA),
      },
      btts: {
        yesPct: bttsPct,
        noPct: round1(100 - bttsPct),
        yesRaw: round4(out.btts),
        empiricalProductPct: round1(f.empBttsProduct * 100),
        poissonBasePct: round1(out.poisBtts * 100),
        sumCheckPct: 100,
      },
      firstHalf: {
        available: f.hasRealHT && out.ht05 !== null,
        lambdaHome: f.htLamH,
        lambdaAway: f.htLamA,
        over0_5Pct: out.ht05 !== null ? round1(out.ht05 * 100) : null,
        under0_5Pct: out.ht05 !== null ? round1((1 - out.ht05) * 100) : null,
        over1_5Pct: f.htPoisson15 !== null ? round1(f.htPoisson15 * 100) : null,
        under1_5Pct: f.htPoisson15 !== null ? round1((1 - f.htPoisson15) * 100) : null,
        over0_5Raw: out.ht05 !== null ? round4(out.ht05) : null,
        bttsYesPct: f.htBtts !== null ? round1(f.htBtts * 100) : null,
        homePct: f.htP1 !== null ? round1(f.htP1 * 100) : null,
        drawPct: f.htPx !== null ? round1(f.htPx * 100) : null,
        awayPct: f.htP2 !== null ? round1(f.htP2 * 100) : null,
        empiricalHtOver05Pct: f.htEmp05 !== null ? round1(f.htEmp05 * 100) : null,
        sourceNote: f.hasRealHT
          ? `Calibration 1H dédiée sur score.halfTime officiel (${f.home15.htMatchesCount15}M Dom / ${f.away15.htMatchesCount15}M Ext, moyenne ligue ${f.league.htHomeGoalsMean.toFixed(2)}-${f.league.htAwayGoalsMean.toFixed(2)}).`
          : 'Données insuffisantes : score.halfTime officiel absent (< 2 matchs/équipe).',
      },
      secondHalf: {
        available: f.hasReal2H && out.sh05 !== null,
        lambdaHome: f.shLamH,
        lambdaAway: f.shLamA,
        over0_5Pct: out.sh05 !== null ? round1(out.sh05 * 100) : null,
        under0_5Pct: out.sh05 !== null ? round1((1 - out.sh05) * 100) : null,
        over1_5Pct: out.sh15 !== null ? round1(out.sh15 * 100) : null,
        under1_5Pct: out.sh15 !== null ? round1((1 - out.sh15) * 100) : null,
        over0_5Raw: out.sh05 !== null ? round4(out.sh05) : null,
        sh15Raw: out.sh15 !== null ? round4(out.sh15) : null,
        sourceNote: f.hasReal2H
          ? `Calculé strictement sur fullTime - halfTime officiel (${f.home15.shMatchesCount15}M Dom / ${f.away15.shMatchesCount15}M Ext).`
          : 'Données insuffisantes : score.halfTime officiel absent (< 2 matchs/équipe).',
      },
      exactScoresTop5: out.ensDist.top5Scores.map((s) => ({
        home: s.home, away: s.away, score: `${s.home} - ${s.away}`, pct: round1(s.prob * 100), prob: round4(s.prob),
      })),
    },
    teamProfiles: {
      home: { form15: f.home15, empirical: f.homeEmp, opponentAttackRating: f.ratingsMeta.homeAttackRating, opponentDefenseRating: f.ratingsMeta.homeDefenseRating },
      away: { form15: f.away15, empirical: f.awayEmp, opponentAttackRating: f.ratingsMeta.awayAttackRating, opponentDefenseRating: f.ratingsMeta.awayDefenseRating },
    },
    h2hSummary: {
      matchesCount: f.h2h.matchesCount,
      homeWins: f.h2h.homeWins,
      draws: f.h2h.draws,
      awayWins: f.h2h.awayWins,
      note: f.h2h.note,
    },
    confidence,
    learnedParams: params,
    disclaimer:
      'Estimations statistiques calibrées par marché (V4) — aucune probabilité ne garantit un résultat. LA CONFIANCE RESTE.',
  };
}

/**
 * Construit les meilleurs picks VIP directement à partir du moteur V4 calibré par marché.
 * Exclut par défaut les matchs classés PASSER.
 */
export function buildVipMarketPicksV4(analysis: any): Array<VipMarketPick & { confidenceTier: ConfidenceTierV4; engineVersion: typeof ENGINE_V4_VERSION }> {
  const v4: EngineV4MatchResult | undefined = analysis?.engineV4;
  const matchId = analysis?.matchId ?? '';
  const matchName = String(analysis?.matchName || 'Match officiel');
  const competition = String(analysis?.competition || 'Compétition Officielle');
  const utcDate = String(analysis?.utcDate || '');
  const dataQualityScore = Number(analysis?.confidence?.percentage ?? 0);
  const freshnessDays = analysis?.confidence?.maxAgeDays ?? null;

  if (!analysis || analysis.insufficientData || !v4) {
    return [{
      matchId, matchName, competition, utcDate,
      marketGroup: '1N2',
      marketKey: 'insufficient_data',
      marketLabel: 'Données insuffisantes — aucun pronostic émis',
      probabilityPct: 0,
      riskLevel: 'ELEVE',
      rankingScore: 0,
      dataQualityScore: 0,
      dataFreshnessDays: null,
      insufficientData: true,
      confidenceTier: 'PASSER',
      engineVersion: ENGINE_V4_VERSION,
      statisticalJustification: analysis?.reason || 'Moins de 2 matchs officiels terminés par équipe.',
    }];
  }

  const tier = v4.confidence.tier;
  const hM = v4.teamProfiles.home.form15.matchesCount15;
  const aM = v4.teamProfiles.away.form15.matchesCount15;
  const baseJust = `V4 (${tier}) • λ=${v4.lambdaHome.toFixed(2)} vs ${v4.lambdaAway.toFixed(2)} • ${hM}M/${aM}M • qualité ${dataQualityScore}/100`;
  const m = v4.markets;

  const candidates: Array<{ group: VipMarketPick['marketGroup']; key: string; label: string; pct: number; extra: string }> = [
    { group: '1N2', key: 'home_win', label: 'Victoire Domicile (1)', pct: m.outcome1N2.homeWinPct, extra: `T=${m.outcome1N2.temperatureApplied}` },
    { group: '1N2', key: 'away_win', label: 'Victoire Extérieur (2)', pct: m.outcome1N2.awayWinPct, extra: `T=${m.outcome1N2.temperatureApplied}` },
    { group: 'DOUBLE_CHANCE', key: 'dc_1x', label: 'Double Chance 1X', pct: m.doubleChance.dc1XPct, extra: `Calibration DC dédiée T=${m.doubleChance.temperatureApplied}` },
    { group: 'DOUBLE_CHANCE', key: 'dc_x2', label: 'Double Chance X2', pct: m.doubleChance.dcX2Pct, extra: `Calibration DC dédiée T=${m.doubleChance.temperatureApplied}` },
    { group: 'DOUBLE_CHANCE', key: 'dc_12', label: 'Double Chance 12', pct: m.doubleChance.dc12Pct, extra: `Calibration DC dédiée T=${m.doubleChance.temperatureApplied}` },
    { group: 'BUTS', key: 'over_1_5', label: 'Plus de 1.5 buts', pct: m.overUnder.over1_5Pct, extra: `Total attendu ${m.overUnder.expectedTotalGoals}` },
    { group: 'BUTS', key: 'under_1_5', label: 'Moins de 1.5 buts', pct: m.overUnder.under1_5Pct, extra: `Total attendu ${m.overUnder.expectedTotalGoals}` },
    { group: 'BUTS', key: 'over_2_5', label: 'Plus de 2.5 buts', pct: m.overUnder.over2_5Pct, extra: `Total attendu ${m.overUnder.expectedTotalGoals}` },
    { group: 'BUTS', key: 'under_2_5', label: 'Moins de 2.5 buts', pct: m.overUnder.under2_5Pct, extra: `Total attendu ${m.overUnder.expectedTotalGoals}` },
    { group: 'BUTS', key: 'over_3_5', label: 'Plus de 3.5 buts', pct: m.overUnder.over3_5Pct, extra: `Total attendu ${m.overUnder.expectedTotalGoals}` },
    { group: 'BUTS', key: 'under_3_5', label: 'Moins de 3.5 buts', pct: m.overUnder.under3_5Pct, extra: `Total attendu ${m.overUnder.expectedTotalGoals}` },
    { group: 'BTTS', key: 'btts_yes', label: 'Les 2 équipes marquent (Oui)', pct: m.btts.yesPct, extra: `Empirique ${m.btts.empiricalProductPct}% / Poisson ${m.btts.poissonBasePct}%` },
    { group: 'BTTS', key: 'btts_no', label: 'Les 2 équipes marquent (Non)', pct: m.btts.noPct, extra: `Empirique ${(100 - m.btts.empiricalProductPct).toFixed(1)}%` },
  ];

  if (m.firstHalf.available && m.firstHalf.over0_5Pct !== null && m.firstHalf.under1_5Pct !== null) {
    candidates.push(
      { group: 'PREMIERE_MT', key: 'ht_over_0_5', label: '1ère MT : Plus de 0,5 but', pct: m.firstHalf.over0_5Pct, extra: '1H officiel calibré' },
      { group: 'PREMIERE_MT', key: 'ht_under_1_5', label: '1ère MT : Moins de 1,5 but', pct: m.firstHalf.under1_5Pct, extra: '1H officiel' },
    );
  }

  const tierFactor = tier === 'JOUABLE' ? 1.0 : tier === 'PRUDENT' ? 0.94 : tier === 'TRÈS PRUDENT' ? 0.85 : 0.60;
  const freshFactor = freshnessDays !== null && freshnessDays <= 7 ? 1 : freshnessDays !== null && freshnessDays <= 14 ? 0.95 : 0.86;
  const qualityFactor = 0.55 + (clamp(dataQualityScore, 0, 100) / 100) * 0.45;

  return candidates
    .filter((c) => Number.isFinite(c.pct) && c.pct >= 58 && c.pct <= 96)
    .map((c) => {
      const riskLevel: RiskLevel =
        tier === 'JOUABLE' && c.pct >= 72
          ? 'FAIBLE'
          : tier === 'PASSER' || c.pct < 62
            ? 'ELEVE'
            : 'MODERE';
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
        engineVersion: ENGINE_V4_VERSION as typeof ENGINE_V4_VERSION,
        statisticalJustification: `${baseJust} • ${c.extra}`,
      };
    })
    .sort((a, b) => b.rankingScore - a.rankingScore || b.probabilityPct - a.probabilityPct)
    .slice(0, 6);
}

// ================= APPRENTISSAGE INDÉPENDANT PAR MARCHÉ (TRAIN / VAL) =================

function learnSimplex3(
  items: Array<{ a: number; b: number; c: number; y: 0 | 1 }>,
  prior: [number, number, number] = [0.55, 0.25, 0.20],
  reg = 0.04,
): { a: number; b: number; c: number } {
  if (items.length < 18) return { a: prior[0], b: prior[1], c: prior[2] };
  let best = { a: prior[0], b: prior[1], c: prior[2], loss: Infinity };
  for (let ia = 2; ia <= 16; ia++) {
    const wa = ia * 0.05;
    for (let ib = 0; ib <= 20 - ia; ib++) {
      const wb = ib * 0.05;
      const wc = Math.max(0, 1 - wa - wb);
      let ll = 0, br = 0;
      for (const it of items) {
        const p = clamp(wa * it.a + wb * it.b + wc * it.c, 1e-5, 1 - 1e-5);
        ll += -(it.y * Math.log(p) + (1 - it.y) * Math.log(1 - p));
        br += (p - it.y) ** 2;
      }
      const pen = reg * ((wa - prior[0]) ** 2 + (wb - prior[1]) ** 2 + (wc - prior[2]) ** 2);
      const loss = ll / items.length + 0.5 * (br / items.length) + pen;
      if (loss < best.loss) best = { a: wa, b: wb, c: wc, loss };
    }
  }
  return { a: Number(best.a.toFixed(3)), b: Number(best.b.toFixed(3)), c: Number(best.c.toFixed(3)) };
}

function learnTempShift(
  items: Array<{ p: number; y: 0 | 1 }>,
  allowShift = true,
  minN = 30,
): { temp: number; shift: number } {
  if (items.length < minN) return { temp: 1.0, shift: 0.0 };
  let best = { temp: 1.0, shift: 0.0, loss: Infinity };
  const shifts = allowShift ? [-0.20, -0.10, 0.0, 0.10, 0.20] : [0.0];
  for (let t = 0.80; t <= 1.351; t += 0.05) {
    for (const s of shifts) {
      let ll = 0;
      for (const it of items) {
        const pc = calibrateBinary(it.p, t, s);
        ll += -(it.y * Math.log(pc) + (1 - it.y) * Math.log(1 - pc));
      }
      const pen = 0.03 * (t - 1.0) ** 2 + 0.025 * s ** 2;
      const loss = ll / items.length + pen;
      if (loss < best.loss) best = { temp: Number(t.toFixed(2)), shift: Number(s.toFixed(2)), loss };
    }
  }
  return { temp: best.temp, shift: best.shift };
}

// ================= BACKTEST CHRONOLOGIQUE STRICT V2 vs V3 vs V4 (+ CI 95%) =================

interface BinStat {
  hits: number;
  n: number;
  briers: number[];
  lls: number[];
}

function createBinStat(): BinStat {
  return { hits: 0, n: 0, briers: [], lls: [] };
}

function pushBinStat(st: BinStat, p: number, y: 0 | 1) {
  const pc = clamp(p, 1e-6, 1 - 1e-6);
  st.n++;
  if ((pc >= 0.5 ? 1 : 0) === y) st.hits++;
  st.briers.push((pc - y) ** 2);
  st.lls.push(-(y * Math.log(pc) + (1 - y) * Math.log(1 - pc)));
}

function summarizeBinStat(st: BinStat): MarketMetricWithCI {
  const avg = (a: number[]) => (a.length > 0 ? a.reduce((s, x) => s + x, 0) / a.length : null);
  const bMean = avg(st.briers);
  const lMean = avg(st.lls);
  return {
    count: st.n,
    hits: st.hits,
    hitRatePct: st.n > 0 ? round1((st.hits / st.n) * 100) : null,
    hitRateCI95Pct: wilsonCI95Pct(st.hits, st.n),
    brierScore: bMean !== null ? round4(bMean) : null,
    brierCI95: meanCI95(st.briers, 4),
    logLoss: lMean !== null ? round4(lMean) : null,
    logLossCI95: meanCI95(st.lls, 4),
  };
}

export interface V4ModelComparisonReport {
  modelName: string;
  matchesEvaluated: number;
  outcome1N2: MarketMetricWithCI;
  doubleChanceBest: MarketMetricWithCI;
  overUnder1_5: MarketMetricWithCI;
  overUnder2_5: MarketMetricWithCI;
  overUnder3_5: MarketMetricWithCI;
  btts: MarketMetricWithCI;
  firstHalfOver0_5: MarketMetricWithCI;
  secondHalfOver0_5: MarketMetricWithCI;
  exactScoreTop3: { count: number; hits: number; hitRatePct: number | null; hitRateCI95Pct: UncertaintyCI95 | null };
  calibrationEcePct: number | null;
  calibrationBins: CalibrationBin[];
  byCompetition: Array<{
    code: string;
    name: string;
    matches: number;
    outcome1N2HitRatePct: number | null;
    outcome1N2Brier: number | null;
    outcome1N2LogLoss: number | null;
    overUnder2_5HitRatePct: number | null;
    bttsHitRatePct: number | null;
    ht05HitRatePct: number | null;
  }>;
}

function createModelAccV4(modelName: string) {
  const m1n2 = createBinStat(); // stores 1N2 hits/briers/loglosses manually
  const dcBest = createBinStat();
  const o15 = createBinStat();
  const o25 = createBinStat();
  const o35 = createBinStat();
  const btts = createBinStat();
  const ht05 = createBinStat();
  const sh05 = createBinStat();
  let exactHits = 0, totalN = 0;

  const calBins = [
    { label: '0-20%', min: 0, max: 0.2, c: 0, sp: 0, sy: 0 },
    { label: '20-40%', min: 0.2, max: 0.4, c: 0, sp: 0, sy: 0 },
    { label: '40-60%', min: 0.4, max: 0.6, c: 0, sp: 0, sy: 0 },
    { label: '60-80%', min: 0.6, max: 0.8, c: 0, sp: 0, sy: 0 },
    { label: '80-100%', min: 0.8, max: 1.01, c: 0, sp: 0, sy: 0 },
  ];
  const pushCal = (p: number, y: 0 | 1) => {
    const pc = clamp(p, 1e-6, 1 - 1e-6);
    const b = calBins.find((x) => pc >= x.min && pc < x.max) ?? calBins[calBins.length - 1];
    b.c++; b.sp += pc; b.sy += y;
  };
  const byComp = new Map<string, { name: string; n: number; h1: number; b1: number; l1: number; h25: number; hBtts: number; hHt: number; nHt: number }>();

  return {
    record(
      t: StrictFinishedMatchV3,
      p1: number, px: number, p2: number,
      dc1X: number, dcX2: number, dc12: number,
      pO15: number, pO25: number, pO35: number,
      pBtts: number,
      top3: Array<{ home: number; away: number }>,
      pHt05: number | null,
      pSh05: number | null,
    ) {
      totalN++;
      const s = p1 + px + p2 || 1;
      const q1 = clamp(p1 / s, 1e-6, 1 - 1e-6);
      const qx = clamp(px / s, 1e-6, 1 - 1e-6);
      const q2 = clamp(p2 / s, 1e-6, 1 - 1e-6);
      const y: 0 | 1 | 2 = t.ftHome > t.ftAway ? 0 : t.ftHome === t.ftAway ? 1 : 2;
      const pred = q1 >= qx && q1 >= q2 ? 0 : qx >= q2 ? 1 : 2;
      const b1 = (q1 - (y === 0 ? 1 : 0)) ** 2 + (qx - (y === 1 ? 1 : 0)) ** 2 + (q2 - (y === 2 ? 1 : 0)) ** 2;
      const l1 = -Math.log([q1, qx, q2][y]);
      m1n2.n++; if (pred === y) m1n2.hits++; m1n2.briers.push(b1); m1n2.lls.push(l1);

      const bestDc = [
        { p: dc1X, hit: (y !== 2 ? 1 : 0) as 0 | 1 },
        { p: dcX2, hit: (y !== 0 ? 1 : 0) as 0 | 1 },
        { p: dc12, hit: (y !== 1 ? 1 : 0) as 0 | 1 },
      ].sort((a, b) => b.p - a.p)[0];
      pushBinStat(dcBest, bestDc.p, bestDc.hit);

      const tot = t.ftHome + t.ftAway;
      const y15: 0 | 1 = tot >= 2 ? 1 : 0;
      const y25: 0 | 1 = tot >= 3 ? 1 : 0;
      const y35: 0 | 1 = tot >= 4 ? 1 : 0;
      const yBt: 0 | 1 = t.ftHome > 0 && t.ftAway > 0 ? 1 : 0;
      pushBinStat(o15, pO15, y15); pushCal(pO15, y15);
      pushBinStat(o25, pO25, y25); pushCal(pO25, y25);
      pushBinStat(o35, pO35, y35); pushCal(pO35, y35);
      pushBinStat(btts, pBtts, yBt); pushCal(pBtts, yBt);

      let htHit: boolean | null = null;
      if (pHt05 !== null && t.htHome !== null && t.htAway !== null) {
        const yHt: 0 | 1 = t.htHome + t.htAway >= 1 ? 1 : 0;
        pushBinStat(ht05, pHt05, yHt); pushCal(pHt05, yHt);
        htHit = (pHt05 >= 0.5 ? 1 : 0) === yHt;
      }
      if (pSh05 !== null && t.shHome !== null && t.shAway !== null) {
        const ySh: 0 | 1 = t.shHome + t.shAway >= 1 ? 1 : 0;
        pushBinStat(sh05, pSh05, ySh); pushCal(pSh05, ySh);
      }

      if (top3.some((x) => x.home === t.ftHome && x.away === t.ftAway)) exactHits++;

      const code = t.competitionCode || 'OTHER';
      const c = byComp.get(code) ?? { name: t.competitionName, n: 0, h1: 0, b1: 0, l1: 0, h25: 0, hBtts: 0, hHt: 0, nHt: 0 };
      c.n++; if (pred === y) c.h1++; c.b1 += b1; c.l1 += l1;
      if ((pO25 >= 0.5 ? 1 : 0) === y25) c.h25++;
      if ((pBtts >= 0.5 ? 1 : 0) === yBt) c.hBtts++;
      if (htHit !== null) { c.nHt++; if (htHit) c.hHt++; }
      byComp.set(code, c);
    },
    build(): V4ModelComparisonReport {
      const calTotal = calBins.reduce((s, b) => s + b.c, 0);
      const ece = calTotal > 0
        ? round1(calBins.reduce((s, b) => (b.c > 0 ? s + (b.c / calTotal) * Math.abs(b.sp / b.c - b.sy / b.c) : s), 0) * 100)
        : null;
      return {
        modelName,
        matchesEvaluated: totalN,
        outcome1N2: summarizeBinStat(m1n2),
        doubleChanceBest: summarizeBinStat(dcBest),
        overUnder1_5: summarizeBinStat(o15),
        overUnder2_5: summarizeBinStat(o25),
        overUnder3_5: summarizeBinStat(o35),
        btts: summarizeBinStat(btts),
        firstHalfOver0_5: summarizeBinStat(ht05),
        secondHalfOver0_5: summarizeBinStat(sh05),
        exactScoreTop3: {
          count: totalN,
          hits: exactHits,
          hitRatePct: totalN > 0 ? round1((exactHits / totalN) * 100) : null,
          hitRateCI95Pct: wilsonCI95Pct(exactHits, totalN),
        },
        calibrationEcePct: ece,
        calibrationBins: calBins.map((b) => {
          const ap = b.c > 0 ? round1((b.sp / b.c) * 100) : null;
          const oy = b.c > 0 ? round1((b.sy / b.c) * 100) : null;
          return {
            label: b.label,
            minPct: Math.round(b.min * 100),
            maxPct: Math.min(100, Math.round(b.max * 100)),
            count: b.c,
            avgPredictedPct: ap,
            observedHitRatePct: oy,
            absGapPct: ap !== null && oy !== null ? round1(Math.abs(ap - oy)) : null,
          };
        }),
        byCompetition: Array.from(byComp.entries())
          .map(([code, c]) => ({
            code, name: c.name, matches: c.n,
            outcome1N2HitRatePct: c.n > 0 ? round1((c.h1 / c.n) * 100) : null,
            outcome1N2Brier: c.n > 0 ? round4(c.b1 / c.n) : null,
            outcome1N2LogLoss: c.n > 0 ? round4(c.l1 / c.n) : null,
            overUnder2_5HitRatePct: c.n > 0 ? round1((c.h25 / c.n) * 100) : null,
            bttsHitRatePct: c.n > 0 ? round1((c.hBtts / c.n) * 100) : null,
            ht05HitRatePct: c.nHt > 0 ? round1((c.hHt / c.nHt) * 100) : null,
          }))
          .sort((a, b) => b.matches - a.matches),
      };
    },
  };
}

/**
 * Exécute un backtest chronologique indépendant V2 vs V3 vs V4 (sur les MÊMES matchs TEST)
 * avec apprentissage séparé par marché uniquement sur TRAIN (50%) / VALIDATION (25%).
 */
export function runChronologicalV4Backtest(rawFinishedMatches: any[]) {
  const allClean = filterStrictFinishedMatchesV3(rawFinishedMatches, Date.now() + 1000).sort(
    (a, b) => a.tsMs - b.tsMs,
  );

  // Étape 1 : paires walk-forward strictes
  const rows: Array<{ t: StrictFinishedMatchV3; priorDesc: StrictFinishedMatchV3[] }> = [];
  let skipped = 0;
  for (let i = 0; i < allClean.length; i++) {
    const t = allClean[i];
    const priorAsc = allClean.slice(0, i).filter((x) => x.tsMs < t.tsMs);
    if (priorAsc.length < 4) { skipped++; continue; }
    const priorDesc = priorAsc.slice().reverse();
    // Exiger >= 2 matchs antérieurs par équipe pour aligner exactement V2 / V3 / V4
    const cTeam = (id: number | null, name: string) =>
      priorDesc.filter((m) => teamMatchesRow(m, id, name.toLowerCase()).matched).length;
    if (cTeam(t.homeTeamId, t.homeTeamName) < 2 || cTeam(t.awayTeamId, t.awayTeamName) < 2) { skipped++; continue; }
    rows.push({ t, priorDesc });
  }

  const eligible = rows.length;
  const trainEnd = Math.floor(eligible * 0.50);
  const valEnd = Math.floor(eligible * 0.75);

  // Extraire les features V4, V3, V2 pour chaque match (sans fuite future)
  const items: Array<{
    t: StrictFinishedMatchV3;
    f4: MatchFeaturesV4;
    v2: ReturnType<typeof computeV2MatchParameters>;
    v3: ReturnType<typeof computeV3MatchPrediction>;
  }> = [];
  let cachedRKey = '';
  let cachedRatings: ReturnType<typeof fitOpponentStrengthRatings> | undefined;

  for (let i = 0; i < eligible; i++) {
    const { t, priorDesc } = rows[i];
    const matchObj = {
      id: t.id, utcDate: t.utcDate,
      competition: { code: t.competitionCode, name: t.competitionName },
      homeTeam: { id: t.homeTeamId, name: t.homeTeamName },
      awayTeam: { id: t.awayTeamId, name: t.awayTeamName },
    };
    const rKey = `${t.competitionCode}|${Math.floor(priorDesc.length / 4)}`;
    if (rKey !== cachedRKey) {
      cachedRatings = fitOpponentStrengthRatings(priorDesc, t.tsMs, { competitionCode: t.competitionCode, halfLifeDays: 32 });
      cachedRKey = rKey;
    }
    const rawPrior = priorDesc.map((p) => ({
      id: p.id, utcDate: p.utcDate, status: 'FINISHED',
      competition: { code: p.competitionCode, name: p.competitionName },
      homeTeam: { id: p.homeTeamId, name: p.homeTeamName },
      awayTeam: { id: p.awayTeamId, name: p.awayTeamName },
      score: {
        fullTime: { home: p.ftHome, away: p.ftAway },
        halfTime: p.htHome !== null && p.htAway !== null ? { home: p.htHome, away: p.htAway } : undefined,
      },
    }));
    const f4 = extractFeaturesV4(matchObj, priorDesc, t.tsMs, -0.10, cachedRatings);
    const v2 = computeV2MatchParameters(matchObj, rawPrior, { referenceTimeMs: t.tsMs });
    const v3 = computeV3MatchPrediction(matchObj, rawPrior, { referenceTimeMs: t.tsMs });
    items.push({ t, f4, v2, v3 });
  }

  const trainItems = items.slice(0, trainEnd);
  const valItems = items.slice(trainEnd, valEnd);
  const testItems = items.slice(valEnd);

  // Étape 2 : Apprentissage indépendant par marché sur TRAIN uniquement
  let bestRho = -0.10, bestRhoLL = Infinity;
  if (trainItems.length >= 20) {
    for (let rho = -0.18; rho <= 0.041; rho += 0.03) {
      let ll = 0;
      for (const it of trainItems) {
        const d = computeDixonColesDistribution(it.f4.sub.dc.lamH, it.f4.sub.dc.lamA, rho, 8);
        const y = it.t.ftHome > it.t.ftAway ? 0 : it.t.ftHome === it.t.ftAway ? 1 : 2;
        ll += -Math.log(clamp([d.p1Raw / 100, d.pxRaw / 100, d.p2Raw / 100][y], 1e-6, 1));
      }
      if (ll / trainItems.length < bestRhoLL) { bestRhoLL = ll / trainItems.length; bestRho = Number(rho.toFixed(2)); }
    }
  }

  // Poids 1N2 sur TRAIN
  let w1n2 = { ...FALLBACK_V4_PARAMS.weights1n2 };
  if (trainItems.length >= 20) {
    let bestLoss = Infinity;
    for (let ib = 0; ib <= 10; ib++) {
      const wb = ib * 0.05;
      for (let id = 0; id <= 20 - ib; id++) {
        const wd = id * 0.05;
        for (let io = 0; io <= 20 - ib - id; io++) {
          const wo = io * 0.05;
          const wf = Math.max(0, 1 - wb - wd - wo);
          let ll = 0, br = 0;
          for (const it of trainItems) {
            const p1 = clamp(wb * it.f4.sub.base.p1 + wd * it.f4.sub.dc.p1 + wo * it.f4.sub.opp.p1 + wf * it.f4.sub.fv.p1, 1e-6, 1);
            const px = clamp(wb * it.f4.sub.base.px + wd * it.f4.sub.dc.px + wo * it.f4.sub.opp.px + wf * it.f4.sub.fv.px, 1e-6, 1);
            const p2 = clamp(wb * it.f4.sub.base.p2 + wd * it.f4.sub.dc.p2 + wo * it.f4.sub.opp.p2 + wf * it.f4.sub.fv.p2, 1e-6, 1);
            const y = it.t.ftHome > it.t.ftAway ? 0 : it.t.ftHome === it.t.ftAway ? 1 : 2;
            ll += -Math.log([p1, px, p2][y]);
            br += (p1 - (y === 0 ? 1 : 0)) ** 2 + (px - (y === 1 ? 1 : 0)) ** 2 + (p2 - (y === 2 ? 1 : 0)) ** 2;
          }
          const loss = ll / trainItems.length + 0.5 * (br / trainItems.length) + 0.03 * ((wb - 0.25) ** 2 + (wd - 0.25) ** 2 + (wo - 0.25) ** 2 + (wf - 0.25) ** 2);
          if (loss < bestLoss) {
            bestLoss = loss;
            w1n2 = { baseline: Number(wb.toFixed(3)), dixonColes: Number(wd.toFixed(3)), opponentAdjusted: Number(wo.toFixed(3)), formVenue: Number(wf.toFixed(3)) };
          }
        }
      }
    }
  }

  // Poids Over/Under 2.5 dédiés sur TRAIN
  const wOuRaw = learnSimplex3(
    trainItems.map((it) => ({
      a: 0.45 * it.f4.sub.dc.o25 + 0.30 * it.f4.sub.opp.o25 + 0.25 * it.f4.sub.fv.o25,
      b: it.f4.empO25,
      c: it.f4.league.over25Rate,
      y: (it.t.ftHome + it.t.ftAway >= 3 ? 1 : 0) as 0 | 1,
    })),
    [0.50, 0.25, 0.25],
    0.04,
  );

  // Poids BTTS dédiés sur TRAIN
  const wBttsRaw = learnSimplex3(
    trainItems.map((it) => ({
      a: 0.45 * it.f4.sub.dc.btts + 0.30 * it.f4.sub.opp.btts + 0.25 * it.f4.sub.fv.btts,
      b: it.f4.empBttsProduct,
      c: it.f4.league.bttsRate,
      y: (it.t.ftHome > 0 && it.t.ftAway > 0 ? 1 : 0) as 0 | 1,
    })),
    [0.45, 0.30, 0.25],
    0.04,
  );

  // Poids 1ère MT dédiés sur TRAIN
  const htTrain = trainItems.filter((it) => it.f4.hasRealHT && it.f4.htPoisson05 !== null && it.f4.htEmp05 !== null && it.t.htHome !== null && it.t.htAway !== null);
  const wHtRaw = learnSimplex3(
    htTrain.map((it) => ({
      a: it.f4.htPoisson05!,
      b: it.f4.htEmp05!,
      c: it.f4.league.htOver05Rate,
      y: (it.t.htHome! + it.t.htAway! >= 1 ? 1 : 0) as 0 | 1,
    })),
    [0.55, 0.25, 0.20],
    0.04,
  );

  // Étape 3 : Calibration INDÉPENDANTE par marché sur VALIDATION uniquement
  const baseParams: LearnedV4MarketParams = {
    ...FALLBACK_V4_PARAMS,
    rho: bestRho,
    weights1n2: w1n2,
    weightsOu: { poisson: wOuRaw.a, empirical: wOuRaw.b, league: wOuRaw.c },
    weightsBtts: { poisson: wBttsRaw.a, empirical: wBttsRaw.b, league: wBttsRaw.c },
    weightsHt05: { poisson: wHtRaw.a, empirical: wHtRaw.b, league: wHtRaw.c },
  };

  let temp1n2 = 1.0;
  if (valItems.length >= 30) {
    let bestLL = Infinity;
    for (let t = 0.85; t <= 1.251; t += 0.05) {
      let ll = 0;
      for (const it of valItems) {
        const pre = applyV4ParamsToFeatures(it.f4, { ...baseParams, temp1n2: t });
        const y = it.t.ftHome > it.t.ftAway ? 0 : it.t.ftHome === it.t.ftAway ? 1 : 2;
        ll += -Math.log(clamp([pre.p1, pre.px, pre.p2][y], 1e-6, 1));
      }
      const loss = ll / valItems.length + 0.03 * (t - 1.0) ** 2;
      if (loss < bestLL) { bestLL = loss; temp1n2 = Number(t.toFixed(2)); }
    }
  }

  const dcValPairs: Array<{ p: number; y: 0 | 1 }> = [];
  const o15Val: Array<{ p: number; y: 0 | 1 }> = [];
  const o25Val: Array<{ p: number; y: 0 | 1 }> = [];
  const o35Val: Array<{ p: number; y: 0 | 1 }> = [];
  const bttsVal: Array<{ p: number; y: 0 | 1 }> = [];
  const htVal: Array<{ p: number; y: 0 | 1 }> = [];
  const shVal: Array<{ p: number; y: 0 | 1 }> = [];

  for (const it of valItems) {
    const pre = applyV4ParamsToFeatures(it.f4, baseParams);
    const y = it.t.ftHome > it.t.ftAway ? 0 : it.t.ftHome === it.t.ftAway ? 1 : 2;
    const tot = it.t.ftHome + it.t.ftAway;
    dcValPairs.push({ p: pre.rawP1 + pre.rawPX, y: y !== 2 ? 1 : 0 });
    dcValPairs.push({ p: pre.rawPX + pre.rawP2, y: y !== 0 ? 1 : 0 });
    dcValPairs.push({ p: pre.rawP1 + pre.rawP2, y: y !== 1 ? 1 : 0 });
    o15Val.push({ p: pre.o15, y: tot >= 2 ? 1 : 0 });
    o25Val.push({ p: pre.o25, y: tot >= 3 ? 1 : 0 });
    o35Val.push({ p: pre.o35, y: tot >= 4 ? 1 : 0 });
    bttsVal.push({ p: pre.btts, y: it.t.ftHome > 0 && it.t.ftAway > 0 ? 1 : 0 });
    if (pre.ht05 !== null && it.t.htHome !== null && it.t.htAway !== null) {
      htVal.push({ p: pre.ht05, y: it.t.htHome + it.t.htAway >= 1 ? 1 : 0 });
    }
    if (pre.sh05 !== null && it.t.shHome !== null && it.t.shAway !== null) {
      shVal.push({ p: pre.sh05, y: it.t.shHome + it.t.shAway >= 1 ? 1 : 0 });
    }
  }

  const calDc = learnTempShift(dcValPairs, false, 60);
  const calO15 = learnTempShift(o15Val, false, 30);
  const calO25 = learnTempShift(o25Val, true, 30);
  const calO35 = learnTempShift(o35Val, false, 30);
  const calBtts = learnTempShift(bttsVal, true, 30);
  const calHt05 = learnTempShift(htVal, true, 30);
  const calSh05 = learnTempShift(shVal, false, 30);

  const learnedFromData = trainItems.length >= 20;
  const learnedParams: LearnedV4MarketParams = {
    ...baseParams,
    temp1n2,
    tempDc: calDc.temp,
    tempOu15: calO15.temp,
    tempOu25: calO25.temp,
    shiftOu25: calO25.shift,
    tempOu35: calO35.temp,
    tempBtts: calBtts.temp,
    shiftBtts: calBtts.shift,
    tempHt05: calHt05.temp,
    shiftHt05: calHt05.shift,
    tempSh05: calSh05.temp,
    learnedFromData,
    trainSampleSize: trainItems.length,
    validationSampleSize: valItems.length,
    source: learnedFromData ? 'chronological_train_val' : 'fallback_prior',
    note: learnedFromData
      ? `V4 : poids indépendants 1N2/O-U/BTTS/1H appris sur TRAIN (${trainItems.length}M) ; calibrations indépendantes par marché apprises sur VALIDATION (${valItems.length}M). Évaluation finale sur TEST vierge (${testItems.length}M).`
      : `Échantillon insuffisant (${eligible}M) : paramètres neutres conservés.`,
  };

  // Étape 4 : Évaluation identique V2 vs V3 vs V4 sur TEST vierge
  const evalSet = testItems.length > 0 ? testItems : items;
  const accV2 = createModelAccV4('Moteur V2 (Dixon-Coles 10M)');
  const accV3 = createModelAccV4('Moteur V3 (Ensemble 1N2 unique)');
  const accV4 = createModelAccV4('Moteur V4 (Calibration indépendante par marché)');

  const tierAudit: Record<ConfidenceTierV4, { n: number; hits: number; brierSum: number }> = {
    JOUABLE: { n: 0, hits: 0, brierSum: 0 },
    PRUDENT: { n: 0, hits: 0, brierSum: 0 },
    'TRÈS PRUDENT': { n: 0, hits: 0, brierSum: 0 },
    PASSER: { n: 0, hits: 0, brierSum: 0 },
  };

  for (const it of evalSet) {
    const t = it.t;
    // V2
    const d2 = it.v2.dixonColes;
    accV2.record(
      t,
      d2.p1Raw / 100, d2.pxRaw / 100, d2.p2Raw / 100,
      (d2.p1Raw + d2.pxRaw) / 100, (d2.pxRaw + d2.p2Raw) / 100, (d2.p1Raw + d2.p2Raw) / 100,
      d2.over1_5Raw / 100, d2.over2_5Raw / 100, d2.over3_5Raw / 100,
      d2.bttsRaw / 100,
      d2.top3Scores,
      it.v2.halfTimeDixonColes ? it.v2.halfTimeDixonColes.over0_5Raw / 100 : null,
      null,
    );

    // V3 (with fallback prior params since evaluated identically per match)
    const e3 = it.v3.ensembleProbabilities;
    accV3.record(
      t,
      e3.p1Raw, e3.pxRaw, e3.p2Raw,
      e3.dc1XPct / 100, e3.dcX2Pct / 100, e3.dc12Pct / 100,
      e3.over1_5Pct / 100, e3.over2_5Pct / 100, e3.over3_5Pct / 100,
      e3.bttsYesPct / 100,
      e3.exactScoresTop5.slice(0, 3),
      it.v2.halfTimeDixonColes ? it.v2.halfTimeDixonColes.over0_5Raw / 100 : null,
      it.v3.secondHalfPrediction.goalInHalf ? it.v3.secondHalfPrediction.goalInHalf.yesPct / 100 : null,
    );

    // V4
    const p4 = applyV4ParamsToFeatures(it.f4, learnedParams);
    accV4.record(
      t,
      p4.p1, p4.px, p4.p2,
      p4.dc1X, p4.dcX2, p4.dc12,
      p4.o15, p4.o25, p4.o35,
      p4.btts,
      p4.ensDist.top3Scores,
      p4.ht05,
      p4.sh05,
    );

    const conf = computeConfidenceTierV4({
      homeForm: it.f4.home15,
      awayForm: it.f4.away15,
      subModels: [it.f4.sub.dc, it.f4.sub.opp, it.f4.sub.fv],
      ensemble1n2: [p4.p1, p4.px, p4.p2],
    });
    const y = t.ftHome > t.ftAway ? 0 : t.ftHome === t.ftAway ? 1 : 2;
    const pred = p4.p1 >= p4.px && p4.p1 >= p4.p2 ? 0 : p4.px >= p4.p2 ? 1 : 2;
    const br = (p4.p1 - (y === 0 ? 1 : 0)) ** 2 + (p4.px - (y === 1 ? 1 : 0)) ** 2 + (p4.p2 - (y === 2 ? 1 : 0)) ** 2;
    tierAudit[conf.tier].n++;
    if (pred === y) tierAudit[conf.tier].hits++;
    tierAudit[conf.tier].brierSum += br;
  }

  const rV2 = accV2.build();
  const rV3 = accV3.build();
  const rV4 = accV4.build();
  const diff = (a: number | null, b: number | null, dec = 4) => (a !== null && b !== null ? Number((a - b).toFixed(dec)) : null);

  const deltaV4VsV3 = {
    outcome1N2BrierDelta: diff(rV4.outcome1N2.brierScore, rV3.outcome1N2.brierScore),
    outcome1N2LogLossDelta: diff(rV4.outcome1N2.logLoss, rV3.outcome1N2.logLoss),
    doubleChanceBrierDelta: diff(rV4.doubleChanceBest.brierScore, rV3.doubleChanceBest.brierScore),
    overUnder2_5BrierDelta: diff(rV4.overUnder2_5.brierScore, rV3.overUnder2_5.brierScore),
    bttsBrierDelta: diff(rV4.btts.brierScore, rV3.btts.brierScore),
    firstHalfOver0_5BrierDelta: diff(rV4.firstHalfOver0_5.brierScore, rV3.firstHalfOver0_5.brierScore),
    calibrationEceDeltaPct: diff(rV4.calibrationEcePct, rV3.calibrationEcePct, 1),
  };

  const improvedMarketsVsV3 = [
    deltaV4VsV3.outcome1N2BrierDelta,
    deltaV4VsV3.doubleChanceBrierDelta,
    deltaV4VsV3.overUnder2_5BrierDelta,
    deltaV4VsV3.bttsBrierDelta,
    deltaV4VsV3.firstHalfOver0_5BrierDelta,
  ].filter((x) => x !== null && x < 0).length;

  const splitMeta = (arr: typeof items) => ({
    count: arr.length,
    fromUtc: arr.length > 0 ? arr[0].t.utcDate : null,
    toUtc: arr.length > 0 ? arr[arr.length - 1].t.utcDate : null,
  });

  return {
    status: 'OK',
    engineVersion: ENGINE_V4_VERSION,
    generatedAtUtc: new Date().toISOString(),
    zeroFutureLeakageGuaranteed: true,
    totalFinishedMatchesInput: allClean.length,
    eligibleWalkForwardMatches: eligible,
    skippedInsufficientHistory: skipped,
    splits: {
      method: 'chronological_50_25_25',
      train: splitMeta(trainItems),
      validation: splitMeta(valItems),
      test: splitMeta(testItems),
    },
    learnedParams,
    heldOutComparison: {
      v2DixonColes: rV2,
      v3CalibratedEnsemble: rV3,
      v4MarketCalibrated: rV4,
      deltaV4MinusV3: deltaV4VsV3,
      improvedMarketsVsV3,
      verdict:
        testItems.length === 0
          ? 'Échantillon insuffisant pour split TEST séparé.'
          : `Sur le split TEST vierge (${testItems.length}M identiques), V4 améliore ${improvedMarketsVsV3}/5 marchés clés (Brier Score) vs V3 — voir les intervalles IC 95% pour évaluer la significativité.`,
    },
    confidenceTierAudit: (Object.entries(tierAudit) as Array<[ConfidenceTierV4, { n: number; hits: number; brierSum: number }]>).map(([tier, s]) => ({
      tier,
      count: s.n,
      hitRatePct: s.n > 0 ? round1((s.hits / s.n) * 100) : null,
      hitRateCI95Pct: wilsonCI95Pct(s.hits, s.n),
      avgBrier: s.n > 0 ? round4(s.brierSum / s.n) : null,
    })),
    disclaimer:
      'Backtest chronologique strict sans fuite future sur matchs officiels terminés. Les intervalles IC 95% mesurent l’incertitude statistique ; aucune amélioration n’est une garantie de gain.',
  };
}
