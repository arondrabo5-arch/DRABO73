import {
  computeDixonColesDistribution,
  computeV2MatchParameters,
  filterStrictFinishedMatches,
  type HandicapAnalysisResult,
  type StrictFinishedMatch,
} from './poissonEngineV2.ts';

export type LabEngineId =
  | 'POISSON_DIXON_COLES'
  | 'MACHINE_LEARNING'
  | 'XG_MODEL'
  | 'MONTE_CARLO'
  | 'TACTICAL_ANALYSIS'
  | 'H2H_HISTORY'
  | 'MARKET_ODDS';

export type LabAvailability = 'DISPONIBLE' | 'PARTIEL' | 'INDISPONIBLE';

export interface ExactScoreEntry {
  score: string;
  home: number;
  away: number;
  probabilityPct: number;
}

export interface RealXgInput {
  homeXgFor: number;
  homeXgAgainst: number;
  awayXgFor: number;
  awayXgAgainst: number;
  matchesSample?: number;
  source?: string;
}

export interface RealOddsInput {
  odd1: number;
  oddX: number;
  odd2: number;
  bookmaker?: string;
  capturedAtUtc?: string;
}

export interface DynamicCalibrationState {
  temperatures1N2: Partial<Record<LabEngineId | 'COMBINED_LAB', number>>;
  temperaturesO25: Partial<Record<LabEngineId | 'COMBINED_LAB', number>>;
  temperaturesBtts: Partial<Record<LabEngineId | 'COMBINED_LAB', number>>;
  pastLogLoss1N2: Partial<Record<LabEngineId, { n: number; logLoss: number; brier: number }>>;
  pastLogLossO25: Partial<Record<LabEngineId, { n: number; logLoss: number }>>;
  pastLogLossBtts: Partial<Record<LabEngineId, { n: number; logLoss: number }>>;
  optimalSimplexWeights1N2?: Partial<Record<LabEngineId, number>>;
  simplexSampleSize1N2?: number;
  correlationPenalty: Partial<Record<LabEngineId, number>>;
  pairwiseCorrelationMatrix: Record<string, Record<string, number>>;
}

export interface EngineSourceDiagnostic {
  source: string;
  lastFetchedAtUtc: string | null;
  dataCount: number;
  dataUnit: string;
  error: string | null;
  status: LabAvailability;
}

export interface SourceDiagnosticsMetaInput {
  h2hFetchedAtUtc?: string | null;
  h2hError?: string | null;
  xgFetchedAtUtc?: string | null;
  xgError?: string | null;
  xgMatchesCount?: number;
  oddsFetchedAtUtc?: string | null;
  oddsError?: string | null;
  oddsBookmakersCount?: number;
}

export interface PartialSignalEntry {
  code: string;
  id: LabEngineId;
  name: string;
  shortName: string;
  status: 'PARTIEL';
  prob1: number | null;
  probX: number | null;
  prob2: number | null;
  favorite: '1' | 'N' | '2' | null;
  reason: string;
}

export interface CoreEngineDivergencePair {
  pairLabel: string;
  engineA: { code: string; id: LabEngineId; shortName: string; status: LabAvailability; fav: '1' | 'N' | '2' };
  engineB: { code: string; id: LabEngineId; shortName: string; status: LabAvailability; fav: '1' | 'N' | '2' };
  delta1Pct: number;
  deltaXPct: number;
  delta2Pct: number;
  maxDeltaPct: number;
  jsd: number;
  sameFavorite: boolean;
  severity: 'ALIGNÉ' | 'MODÉRÉ' | 'DIVERGENT' | 'OPPOSÉ';
  explanation: string;
}

export interface EnginePredictionCard {
  id: LabEngineId;
  code: string;
  name: string;
  shortName: string;
  family: 'PROBABILISTE' | 'APPRENTISSAGE' | 'QUALITÉ_OCCASIONS' | 'SIMULATION' | 'TACTIQUE' | 'HISTORIQUE' | 'MARCHÉ';
  available: boolean;
  dataAvailabilityStatus: LabAvailability;
  unavailableReason: string | null;
  qualityScore: number;
  independenceFactor: number;
  prob1: number | null;
  probX: number | null;
  prob2: number | null;
  sumCheckPct: number | null;
  bttsYes: number | null;
  over1_5: number | null;
  over2_5: number | null;
  over3_5: number | null;
  expectedGoalsHome: number | null;
  expectedGoalsAway: number | null;
  top10Scores: ExactScoreEntry[];
  summaryNote: string;
  strengths: string[];
  limitations: string[];
  sourceDiagnostic: EngineSourceDiagnostic;
  diagnostics: Record<string, unknown>;
}

export interface LabComparatorSummary {
  availableEnginesCount: number;
  fullyAvailableEnginesCount: number;
  partialEnginesCount: number;
  totalEnginesCount: number;
  enginesUsed: LabEngineId[];
  partialEnginesUsed: LabEngineId[];
  statusCounts: { disponible: number; partial: number; unavailable: number };
  unavailableEngines: Array<{ code: string; id: LabEngineId; name: string; reason: string }>;
  agreementBasisNote: string;
  meanProb1Pct: number | null;
  meanProbXPct: number | null;
  meanProb2Pct: number | null;
  maxSpread1Pct: number | null;
  maxSpreadXPct: number | null;
  maxSpread2Pct: number | null;
  stdDev1Pct: number | null;
  jensenShannonDivergence: number | null;
  agreementLabel: 'FORT' | 'MODÉRÉ' | 'DIVERGENT' | 'CONTRADICTOIRE' | 'INSUFFISANT';
  favoriteVotes: { home: number; draw: number; away: number };
  unanimousFavorite: '1' | 'N' | '2' | null;
  primaryConsensus: {
    basis: 'DISPONIBLE_UNIQUEMENT';
    enginesCount: number;
    enginesIds: LabEngineId[];
    votes: { home: number; draw: number; away: number };
    favorite: '1' | 'N' | '2' | null;
    meanProb1Pct: number | null;
    meanProbXPct: number | null;
    meanProb2Pct: number | null;
  };
  partialSignalsSummary: {
    enginesCount: number;
    votes: { home: number; draw: number; away: number };
    meanProb1Pct: number | null;
    meanProbXPct: number | null;
    meanProb2Pct: number | null;
    differsFromPrimaryConsensus: boolean;
    signals: PartialSignalEntry[];
  };
  crossGroupDivergences: string[];
  coreEngineDivergences: CoreEngineDivergencePair[];
  disagreements: string[];
}

export interface CombinedFinalReport {
  consensusBasis: 'DISPONIBLE_UNIQUEMENT';
  primaryEnginesUsedCount: number;
  partialSignalsCount: number;
  decision: 'SOUTENU' | 'PRUDENT' | 'PAS DE SÉLECTION';
  recommendedOutcome: '1' | 'N' | '2' | '1X' | 'X2' | '12' | null;
  recommendedLabel: string;
  prob1: number | null;
  probX: number | null;
  prob2: number | null;
  sumCheckPct: number | null;
  bttsYes: number | null;
  bttsNo: number | null;
  overUnderLines: Array<{ line: number; overPct: number; underPct: number }>;
  coherentTop10Scores: ExactScoreEntry[];
  handicapSummary: {
    available: boolean;
    bestAsianLabel: string | null;
    bestAsianDetail: string | null;
    europeanSummary: Array<{ displayLabel: string; homePct: number; drawPct: number; awayPct: number }>;
  };
  halfTimeSummary: {
    available: boolean;
    note: string;
    prob1: number | null;
    probX: number | null;
    prob2: number | null;
    over0_5: number | null;
    bttsYes: number | null;
  };
  independentConfidenceScore: number;
  isProbability: false;
  confidenceLabel: string;
  modelWeights: Array<{ id: LabEngineId; name: string; rawWeight: number; normalizedWeightPct: number; reason: string }>;
  calibrationApplied: {
    temperature1N2: number;
    temperatureO25: number;
    temperatureBtts: number;
    method: string;
  };
  doubleCountingMitigationNote: string;
  confidenceBreakdown: {
    engineCoveragePts: number;
    meanQualityPts: number;
    agreementPenaltyPts: number;
    jsdPenaltyPts: number;
    appliedPenaltyPts: number;
    totalScore: number;
    formula: string;
  };
  mathAudit: {
    weightsSumPct: number;
    weightedProb1CheckPct: number | null;
    weightedProbXCheckPct: number | null;
    weightedProb2CheckPct: number | null;
    maxDeltaVsCombinedPct: number | null;
    sumCheck1N2Pct: number | null;
    temperatureApplied1N2: number;
    doubleCountingMitigated: boolean;
    correlationPenaltyAppliedCount: number;
  };
  strengths: string[];
  weaknesses: string[];
  disagreements: string[];
  divergenceAlert: {
    active: boolean;
    severity: 'NONE' | 'MODÉRÉE' | 'FORTE';
    label: 'ALERTE DIVERGENCE' | null;
    blocked: boolean;
    confidenceCapApplied: number | null;
    reason: string | null;
  };
  conclusion: string;
  disclaimer: string;
}

export interface LabFullAnalysisResult {
  status: 'OK';
  generatedAtUtc: string;
  match: {
    id: number | null;
    utcDate: string | null;
    competitionCode: string | null;
    competitionName: string | null;
    homeTeamName: string;
    awayTeamName: string;
    homeTeamId: number | null;
    awayTeamId: number | null;
  };
  engines: EnginePredictionCard[];
  comparator: LabComparatorSummary;
  combinedReport: CombinedFinalReport;
  handicapAnalysis: HandicapAnalysisResult | null;
  h2hRecords: Array<{
    utcDate: string;
    competition: string;
    homeTeam: string;
    awayTeam: string;
    score: string;
    weight: number;
  }>;
  disclaimer: string;
}

export interface EngineBacktestMetrics {
  id: LabEngineId | 'COMBINED_LAB';
  name: string;
  evaluatedCount: number;
  coveragePct: number;
  brier1N2: number | null;
  logLoss1N2: number | null;
  hitRate1N2Pct: number | null;
  brierSkillScore1N2: number | null; // BSS = 1 - Brier / Brier_Baseline (>0 = bat la référence simple)
  brierOver2_5: number | null;
  logLossOver2_5: number | null;
  hitRateOver2_5Pct: number | null;
  brierBtts: number | null;
  logLossBtts: number | null;
  hitRateBttsPct: number | null;
  avgCalibrationGapPct: number | null;
  ecePct: number | null;
  note: string;
}

export interface SimpleBaselineMetrics {
  name: string;
  evaluatedCount: number;
  brier1N2: number | null;
  logLoss1N2: number | null;
  hitRate1N2Pct: number | null;
  brierOver2_5: number | null;
  logLossOver2_5: number | null;
  brierBtts: number | null;
  logLossBtts: number | null;
}

export interface MultiEngineBacktestResult {
  status: 'OK';
  generatedAtUtc: string;
  engineVersion: string;
  totalFinishedMatchesInput: number;
  eligibleTargetsCount: number;
  zeroFutureLeakageGuaranteed: true;
  sampleAdequateForConclusions: boolean;
  minimumRecommendedMatches: number;
  superiorityClaimAllowed: boolean;
  bestSingleEngineId: LabEngineId | null;
  bestSingleEngineBrier1N2: number | null;
  combinedVsBestSingleDeltaBrier: number | null;
  baselineReference: SimpleBaselineMetrics;
  baselineComparisonSummary: string;
  engines: EngineBacktestMetrics[];
  byCompetition: Array<{
    competitionCode: string;
    matchesCount: number;
    baselineBrier1N2: number | null;
    poissonBrier1N2: number | null;
    combinedBrier1N2: number | null;
    brierSkillScore1N2: number | null;
    combinedHitRate1N2Pct: number | null;
    combinedLogLoss1N2: number | null;
  }>;
  byMarket: Array<{
    market: string;
    evaluatedCount: number;
    baselineBrier: number | null;
    poissonBrier: number | null;
    combinedBrier: number | null;
    combinedLogLoss: number | null;
    combinedHitRatePct: number | null;
  }>;
  handicapMarketsSummary: {
    asianHandicap0: { settledCount: number; pushCount: number; pushRatePct: number | null; hitRatePct: number | null; brier: number | null };
    asianHandicapMinus05: { count: number; hitRatePct: number | null; brier: number | null };
    europeanHandicapMinus1: { count: number; hitRatePct: number | null; brier: number | null };
  };
  exactScoreSummary: {
    count: number;
    top1HitPct: number | null;
    top3HitPct: number | null;
    top5HitPct: number | null;
    top10HitPct: number | null;
    exactLogLoss: number | null;
    uniqueTop1Scores: number;
    top1Share11Pct: number | null;
  };
  dynamicWeightsSnapshot: Array<{ id: LabEngineId; normalizedWeightPct: number; pastLogLoss: number | null; correlationPenalty: number; method: string }>;
  calibrationTemperatures: Record<string, number>;
  calibrationBins: Array<{
    rangeLabel: string;
    count: number;
    avgPredictedPct: number | null;
    actualHitRatePct: number | null;
    gapPct: number | null;
  }>;
  dataPeriod: {
    fromUtc: string | null;
    toUtc: string | null;
    evaluatedFromUtc: string | null;
    evaluatedToUtc: string | null;
    spanDays: number | null;
  };
  roiSummary: {
    status: 'INDISPONIBLE_SANS_COTES_REELLES';
    roiPct: null;
    reason: string;
  };
  correlationMatrix: Record<string, Record<string, number>>;
  warning: string | null;
  disclaimer: string;
}

export const LAB_ENGINE_VERSION = 'DRABO73-LAB-V2.2-LIVE-SOURCES-ENSEMBLE';

const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
const round1 = (v: number) => Math.round(v * 10) / 10;
const round2 = (v: number) => Math.round(v * 100) / 100;
const round4 = (v: number) => Math.round(v * 10000) / 10000;

function normalize3Pct(p1: number, px: number, p2: number): { p1: number; px: number; p2: number; sum: number } {
  const s = Math.max(1e-9, Math.max(0, p1) + Math.max(0, px) + Math.max(0, p2));
  const r1 = round1((Math.max(0, p1) / s) * 100);
  const rx = round1((Math.max(0, px) / s) * 100);
  const r2 = round1(Math.max(0, 100 - r1 - rx));
  return { p1: r1, px: rx, p2: r2, sum: round1(r1 + rx + r2) };
}

function normalize3Unit(p1: number, px: number, p2: number): [number, number, number] {
  const a = Math.max(1e-6, p1);
  const b = Math.max(1e-6, px);
  const c = Math.max(1e-6, p2);
  const s = a + b + c;
  return [a / s, b / s, c / s];
}

function applyTemperature3(probs: [number, number, number], temperature: number): [number, number, number] {
  const t = clamp(temperature, 0.55, 2.5);
  if (Math.abs(t - 1) < 0.01) return normalize3Unit(probs[0], probs[1], probs[2]);
  const invT = 1 / t;
  const l0 = Math.log(Math.max(1e-7, probs[0])) * invT;
  const l1 = Math.log(Math.max(1e-7, probs[1])) * invT;
  const l2 = Math.log(Math.max(1e-7, probs[2])) * invT;
  const mx = Math.max(l0, l1, l2);
  const e0 = Math.exp(l0 - mx);
  const e1 = Math.exp(l1 - mx);
  const e2 = Math.exp(l2 - mx);
  const s = e0 + e1 + e2;
  return [e0 / s, e1 / s, e2 / s];
}

function applyTemperatureBinary(prob: number, temperature: number): number {
  const p = clamp(prob, 0.005, 0.995);
  const t = clamp(temperature, 0.55, 2.5);
  if (Math.abs(t - 1) < 0.01) return p;
  const logit = Math.log(p / (1 - p));
  return 1 / (1 + Math.exp(-logit / t));
}

function fitTemperature3(samples: Array<{ p: [number, number, number]; y: 0 | 1 | 2 }>): number {
  if (samples.length < 60) return 1.0;
  const loss = (t: number) => {
    let s = 0;
    for (const item of samples) {
      const cal = applyTemperature3(item.p, t);
      s += -Math.log(Math.max(1e-6, cal[item.y]));
    }
    return s / samples.length;
  };
  let bestT = 1.0;
  let bestL = loss(1.0);
  for (let t = 0.80; t <= 1.45; t += 0.05) {
    const l = loss(t);
    if (l < bestL - 0.0005) {
      bestL = l;
      bestT = t;
    }
  }
  const lo = Math.max(0.78, bestT - 0.05);
  const hi = Math.min(1.48, bestT + 0.05);
  for (let t = lo; t <= hi; t += 0.015) {
    const l = loss(t);
    if (l < bestL) {
      bestL = l;
      bestT = t;
    }
  }
  // Régularisation prudente vers T=1.0 tant que l'échantillon est < 120 matchs
  const shrink = Math.min(1, samples.length / 120);
  return round2(1 + (bestT - 1) * shrink);
}

function fitTemperatureBinary(samples: Array<{ p: number; y: 0 | 1 }>): number {
  if (samples.length < 60) return 1.0;
  const loss = (t: number) => {
    let s = 0;
    for (const item of samples) {
      const cal = clamp(applyTemperatureBinary(item.p, t), 1e-5, 1 - 1e-5);
      s += -(item.y * Math.log(cal) + (1 - item.y) * Math.log(1 - cal));
    }
    return s / samples.length;
  };
  let bestT = 1.0;
  let bestL = loss(1.0);
  for (let t = 0.82; t <= 1.50; t += 0.05) {
    const l = loss(t);
    if (l < bestL - 0.0005) {
      bestL = l;
      bestT = t;
    }
  }
  const shrink = Math.min(1, samples.length / 120);
  return round2(1 + (bestT - 1) * shrink);
}

function pearsonCorrelation(xs: number[], ys: number[]): number {
  const n = Math.min(xs.length, ys.length);
  if (n < 8) return 0;
  let mx = 0;
  let my = 0;
  for (let i = 0; i < n; i++) {
    mx += xs[i];
    my += ys[i];
  }
  mx /= n;
  my /= n;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < n; i++) {
    const ax = xs[i] - mx;
    const ay = ys[i] - my;
    num += ax * ay;
    dx += ax * ax;
    dy += ay * ay;
  }
  const denom = Math.sqrt(dx * dy);
  return denom > 1e-9 ? round2(clamp(num / denom, -1, 1)) : 0;
}

/**
 * Divergence de Jensen-Shannon normalisée dans [0, 1] entre K distributions 1N2.
 * 0 = accord parfait, > 0.06 = divergence nette, > 0.14 = contradiction forte.
 */
function computeJensenShannonDivergence(distributions: Array<[number, number, number]>): number {
  if (distributions.length < 2) return 0;
  const k = distributions.length;
  const mean: [number, number, number] = [0, 0, 0];
  for (const d of distributions) {
    mean[0] += d[0] / k;
    mean[1] += d[1] / k;
    mean[2] += d[2] / k;
  }
  const entropy = (p: [number, number, number]) => {
    let h = 0;
    for (let c = 0; c < 3; c++) {
      if (p[c] > 1e-9) h -= p[c] * Math.log(p[c]);
    }
    return h;
  };
  const hMean = entropy(mean);
  let avgH = 0;
  for (const d of distributions) avgH += entropy(d) / k;
  return round4(clamp((hMean - avgH) / Math.log(3), 0, 1));
}

/**
 * PRNG déterministe reproductible (Mulberry32).
 */
function createSeededRng(seed: number): () => number {
  let t = seed >>> 0;
  return () => {
    t += 0x6d2b79f5;
    let r = Math.imul(t ^ (t >>> 15), 1 | t);
    r ^= r + Math.imul(r ^ (r >>> 7), 61 | r);
    return ((r ^ (r >>> 14)) >>> 0) / 4294967296;
  };
}

function hashSeed(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return (h >>> 0) || 73073;
}

function sampleStandardNormal(rng: () => number): number {
  const u1 = Math.max(1e-7, rng());
  const u2 = rng();
  return Math.sqrt(-2 * Math.log(u1)) * Math.cos(2 * Math.PI * u2);
}

function samplePoisson(lambda: number, rng: () => number): number {
  const lam = clamp(lambda, 0, 12);
  if (lam === 0) return 0;
  const L = Math.exp(-lam);
  let k = 0;
  let p = 1;
  do {
    k++;
    p *= rng();
  } while (p > L && k < 20);
  return Math.max(0, k - 1);
}

/**
 * Suppression de la marge bookmaker par la MÉTHODE PUISSANCE (corrige le biais favori-outsider).
 */
function deMarginPowerMethod(odd1: number, oddX: number, odd2: number): {
  fair: { p1: number; px: number; p2: number; sum: number };
  proportional: { p1: number; px: number; p2: number; sum: number };
  exponentK: number;
  overroundPct: number;
} {
  const r1 = 1 / odd1;
  const rx = 1 / oddX;
  const r2 = 1 / odd2;
  const bookSum = r1 + rx + r2;
  const proportional = normalize3Pct(r1, rx, r2);
  let lo = 1.0;
  let hi = 2.5;
  for (let iter = 0; iter < 42; iter++) {
    const mid = (lo + hi) * 0.5;
    const s = Math.pow(r1, mid) + Math.pow(rx, mid) + Math.pow(r2, mid);
    if (s > 1) lo = mid;
    else hi = mid;
  }
  const k = bookSum <= 1.0001 ? 1.0 : (lo + hi) * 0.5;
  const fair = normalize3Pct(Math.pow(r1, k), Math.pow(rx, k), Math.pow(r2, k));
  return {
    fair,
    proportional,
    exponentK: round4(k),
    overroundPct: round2((bookSum - 1) * 100),
  };
}

/**
 * Profil empirique adaptatif de la compétition calculé STRICTEMENT sur les matchs passés.
 */
interface AdaptiveLeagueProfile {
  competitionCode: string;
  sampleSize: number;
  globalFallbackSize: number;
  avgHomeGoals: number;
  avgAwayGoals: number;
  avgTotalGoals: number;
  homeWinRate: number;
  drawRate: number;
  awayWinRate: number;
  bttsRate: number;
  over25Rate: number;
  homeAdvEloPts: number;
  davidsonNu: number; // paramètre d'attraction des nuls dans Bradley-Terry-Davidson
}

function computeAdaptiveLeagueProfile(
  strictHistory: StrictFinishedMatch[],
  competitionCode: string,
  refMs: number,
): AdaptiveLeagueProfile {
  const code = (competitionCode || '').toUpperCase();
  const priors = {
    homeGoals: 1.46,
    awayGoals: 1.16,
    homeWin: 0.445,
    draw: 0.258,
    awayWin: 0.297,
    btts: 0.515,
    over25: 0.495,
  };

  const agg = (arr: StrictFinishedMatch[]) => {
    let wTot = 0;
    let hg = 0;
    let ag = 0;
    let hw = 0;
    let d = 0;
    let aw = 0;
    let btts = 0;
    let o25 = 0;
    for (const m of arr) {
      if (m.tsMs >= refMs) continue;
      const ageDays = Math.max(0, (refMs - m.tsMs) / 86_400_000);
      const wt = Math.exp((-Math.LN2 * ageDays) / 90);
      wTot += wt;
      hg += m.ftHome * wt;
      ag += m.ftAway * wt;
      if (m.ftHome > m.ftAway) hw += wt;
      else if (m.ftHome === m.ftAway) d += wt;
      else aw += wt;
      if (m.ftHome > 0 && m.ftAway > 0) btts += wt;
      if (m.ftHome + m.ftAway >= 3) o25 += wt;
    }
    return { wTot, hg, ag, hw, d, aw, btts, o25 };
  };

  const globalAgg = agg(strictHistory);
  const compMatches = code
    ? strictHistory.filter((m) => (m.competitionCode || '').toUpperCase() === code)
    : [];
  const compAgg = agg(compMatches);

  // Shrinkage hiérarchique : compétition -> global -> prior européen empirique
  const gAlpha = globalAgg.wTot / (globalAgg.wTot + 25);
  const gHomeGoals = gAlpha * (globalAgg.hg / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.homeGoals;
  const gAwayGoals = gAlpha * (globalAgg.ag / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.awayGoals;
  const gHomeWin = gAlpha * (globalAgg.hw / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.homeWin;
  const gDraw = gAlpha * (globalAgg.d / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.draw;
  const gAwayWin = gAlpha * (globalAgg.aw / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.awayWin;
  const gBtts = gAlpha * (globalAgg.btts / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.btts;
  const gO25 = gAlpha * (globalAgg.o25 / Math.max(1e-6, globalAgg.wTot)) + (1 - gAlpha) * priors.over25;

  const cAlpha = compAgg.wTot / (compAgg.wTot + 20);
  const avgHomeGoals = clamp(cAlpha * (compAgg.hg / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gHomeGoals, 0.9, 2.2);
  const avgAwayGoals = clamp(cAlpha * (compAgg.ag / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gAwayGoals, 0.7, 1.9);
  const hwrRaw = cAlpha * (compAgg.hw / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gHomeWin;
  const drRaw = cAlpha * (compAgg.d / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gDraw;
  const awrRaw = cAlpha * (compAgg.aw / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gAwayWin;
  const [homeWinRate, drawRate, awayWinRate] = normalize3Unit(hwrRaw, drRaw, awrRaw);
  const bttsRate = clamp(cAlpha * (compAgg.btts / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gBtts, 0.30, 0.72);
  const over25Rate = clamp(cAlpha * (compAgg.o25 / Math.max(1e-6, compAgg.wTot)) + (1 - cAlpha) * gO25, 0.28, 0.75);

  // Avantage domicile Elo calibré à partir du ratio réel victoires dom / victoires ext
  const ratioHA = clamp(homeWinRate / Math.max(0.15, awayWinRate), 1.05, 2.5);
  const homeAdvEloPts = round1(clamp(190 * Math.log10(ratioHA) + 18, 25, 95));
  // Paramètre Davidson ν dérivé exactement de P(N) / sqrt(P(1)*P(2))
  const davidsonNu = round4(clamp(drawRate / Math.sqrt(Math.max(1e-4, homeWinRate * awayWinRate)), 0.45, 1.25));

  return {
    competitionCode: code || 'GLOBAL',
    sampleSize: compMatches.length,
    globalFallbackSize: strictHistory.length,
    avgHomeGoals: round2(avgHomeGoals),
    avgAwayGoals: round2(avgAwayGoals),
    avgTotalGoals: round2(avgHomeGoals + avgAwayGoals),
    homeWinRate: round4(homeWinRate),
    drawRate: round4(drawRate),
    awayWinRate: round4(awayWinRate),
    bttsRate: round4(bttsRate),
    over25Rate: round4(over25Rate),
    homeAdvEloPts,
    davidsonNu,
  };
}

/**
 * Classement Elo chronologique strict (zéro fuite future) pondéré par l'écart de buts.
 */
function computeChronologicalEloMap(
  strictHistory: StrictFinishedMatch[],
  refMs: number,
  homeAdvEloPts: number,
): Map<string, { elo: number; matches: number; lastTsMs: number; momentum5: number }> {
  const ratings = new Map<string, { elo: number; matches: number; lastTsMs: number; recentDeltas: number[]; momentum5: number }>();
  const keyOf = (id: number | null, name: string) => (id !== null ? `id:${id}` : `nm:${name.trim().toLowerCase()}`);
  const getRating = (id: number | null, name: string) => {
    const k = keyOf(id, name);
    let entry = ratings.get(k);
    if (!entry) {
      entry = { elo: 1500, matches: 0, lastTsMs: 0, recentDeltas: [], momentum5: 0 };
      ratings.set(k, entry);
    }
    return entry;
  };

  const chronoAsc = [...strictHistory].filter((m) => m.tsMs < refMs).sort((a, b) => a.tsMs - b.tsMs);
  for (const m of chronoAsc) {
    const h = getRating(m.homeTeamId, m.homeTeamName);
    const a = getRating(m.awayTeamId, m.awayTeamName);
    const diff = h.elo + homeAdvEloPts - a.elo;
    const expectedH = 1 / (1 + Math.pow(10, -diff / 400));
    const actualH = m.ftHome > m.ftAway ? 1 : m.ftHome === m.ftAway ? 0.5 : 0;
    const gd = Math.abs(m.ftHome - m.ftAway);
    const marginMult = gd <= 1 ? 1.0 : 1 + 0.35 * Math.log(gd);
    const kBase = Math.max(18, 30 - Math.min(h.matches, a.matches) * 0.6);
    const delta = kBase * marginMult * (actualH - expectedH);
    h.elo += delta;
    a.elo -= delta;
    h.recentDeltas.push(delta);
    if (h.recentDeltas.length > 5) h.recentDeltas.shift();
    a.recentDeltas.push(-delta);
    if (a.recentDeltas.length > 5) a.recentDeltas.shift();
    h.momentum5 = h.recentDeltas.reduce((s, v) => s + v, 0);
    a.momentum5 = a.recentDeltas.reduce((s, v) => s + v, 0);
    h.matches++;
    a.matches++;
    h.lastTsMs = m.tsMs;
    a.lastTsMs = m.tsMs;
  }
  return ratings;
}

/**
 * Extraction de 11 caractéristiques réelles pondérées par récence strictement antérieures à refMs.
 */
interface ExtractedMatchFeatures {
  valid: boolean;
  features: number[];
  homeMatches: number;
  awayMatches: number;
  homeRestDays: number | null;
  awayRestDays: number | null;
  mostRecentAgeDays: number | null;
  homeGoalsVar: number | null;
  awayGoalsVar: number | null;
  homeVenueMatches: number;
  awayVenueMatches: number;
}

function extractPastFeatures(
  homeId: number | null,
  homeName: string,
  awayId: number | null,
  awayName: string,
  strictHistory: StrictFinishedMatch[],
  refMs: number,
  leagueHomeWinBaseline = 0.445,
): ExtractedMatchFeatures {
  const matchTeam = (m: StrictFinishedMatch, tid: number | null, name: string) => {
    const nl = name.trim().toLowerCase();
    const isH = (tid !== null && m.homeTeamId === tid) || (nl !== '' && m.homeTeamName.toLowerCase() === nl);
    const isA = (tid !== null && m.awayTeamId === tid) || (nl !== '' && m.awayTeamName.toLowerCase() === nl);
    return { matched: isH !== isA, isHome: isH, oppId: isH ? m.awayTeamId : m.homeTeamId, oppName: isH ? m.awayTeamName : m.homeTeamName };
  };

  // Moyenne rapide de force offensive/défensive de chaque adversaire (strictement passé) pour SOS
  const oppTotals = new Map<string, { w: number; pts: number }>();
  const keyOf = (id: number | null, nm: string) => (id !== null ? `id:${id}` : `nm:${nm.trim().toLowerCase()}`);
  for (const m of strictHistory) {
    if (m.tsMs >= refMs) continue;
    const hK = keyOf(m.homeTeamId, m.homeTeamName);
    const aK = keyOf(m.awayTeamId, m.awayTeamName);
    const hPts = m.ftHome > m.ftAway ? 1 : m.ftHome === m.ftAway ? 0.333 : 0;
    const aPts = m.ftAway > m.ftHome ? 1 : m.ftHome === m.ftAway ? 0.333 : 0;
    const hE = oppTotals.get(hK) || { w: 0, pts: 0 };
    hE.w++;
    hE.pts += hPts;
    oppTotals.set(hK, hE);
    const aE = oppTotals.get(aK) || { w: 0, pts: 0 };
    aE.w++;
    aE.pts += aPts;
    oppTotals.set(aK, aE);
  }

  const collect = (tid: number | null, name: string) => {
    const arr: Array<{ gf: number; ga: number; pts: number; isHome: boolean; tsMs: number; wt: number; oppStr: number }> = [];
    for (const m of strictHistory) {
      if (m.tsMs >= refMs) continue;
      const r = matchTeam(m, tid, name);
      if (!r.matched) continue;
      const gf = r.isHome ? m.ftHome : m.ftAway;
      const ga = r.isHome ? m.ftAway : m.ftHome;
      const pts = gf > ga ? 3 : gf === ga ? 1 : 0;
      const ageDays = Math.max(0, (refMs - m.tsMs) / 86_400_000);
      const wt = Math.exp((-Math.LN2 * ageDays) / 45);
      const opp = oppTotals.get(keyOf(r.oppId, r.oppName));
      const oppStr = opp && opp.w > 0 ? (opp.pts + 1.5) / (opp.w + 3) : 0.45;
      arr.push({ gf, ga, pts, isHome: r.isHome, tsMs: m.tsMs, wt, oppStr });
      if (arr.length >= 12) break;
    }
    return arr;
  };

  const hArr = collect(homeId, homeName);
  const aArr = collect(awayId, awayName);
  if (hArr.length < 2 || aArr.length < 2) {
    return {
      valid: false,
      features: [],
      homeMatches: hArr.length,
      awayMatches: aArr.length,
      homeRestDays: hArr[0] ? round1(clamp((refMs - hArr[0].tsMs) / 86_400_000, 0, 60)) : null,
      awayRestDays: aArr[0] ? round1(clamp((refMs - aArr[0].tsMs) / 86_400_000, 0, 60)) : null,
      mostRecentAgeDays: null,
      homeGoalsVar: null,
      awayGoalsVar: null,
      homeVenueMatches: hArr.filter((x) => x.isHome).length,
      awayVenueMatches: aArr.filter((x) => !x.isHome).length,
    };
  }

  const wAvg = (items: Array<{ wt: number }>, fn: (x: any) => number) => {
    let ws = 0;
    let vs = 0;
    for (const it of items) {
      ws += it.wt;
      vs += it.wt * fn(it);
    }
    return ws > 0 ? vs / ws : 0;
  };
  const variance = (xs: number[]) => {
    if (xs.length < 2) return null;
    const mean = xs.reduce((a, b) => a + b, 0) / xs.length;
    return xs.reduce((a, b) => a + (b - mean) ** 2, 0) / xs.length;
  };

  const hGf = wAvg(hArr, (x) => x.gf);
  const hGa = wAvg(hArr, (x) => x.ga);
  const hPts = wAvg(hArr, (x) => x.pts) / 3;
  const hSos = wAvg(hArr, (x) => x.oppStr);
  const hBtts = wAvg(hArr, (x) => (x.gf > 0 && x.ga > 0 ? 1 : 0));
  const hO25 = wAvg(hArr, (x) => (x.gf + x.ga >= 3 ? 1 : 0));

  const aGf = wAvg(aArr, (x) => x.gf);
  const aGa = wAvg(aArr, (x) => x.ga);
  const aPts = wAvg(aArr, (x) => x.pts) / 3;
  const aSos = wAvg(aArr, (x) => x.oppStr);
  const aBtts = wAvg(aArr, (x) => (x.gf > 0 && x.ga > 0 ? 1 : 0));
  const aO25 = wAvg(aArr, (x) => (x.gf + x.ga >= 3 ? 1 : 0));

  const hVenueArr = hArr.filter((x) => x.isHome);
  const aVenueArr = aArr.filter((x) => !x.isHome);
  const hVenueGd = hVenueArr.length > 0 ? wAvg(hVenueArr, (x) => x.gf - x.ga) : hGf - hGa;
  const aVenueGd = aVenueArr.length > 0 ? wAvg(aVenueArr, (x) => x.gf - x.ga) : aGf - aGa;

  const hRest = clamp((refMs - hArr[0].tsMs) / 86_400_000, 0, 45);
  const aRest = clamp((refMs - aArr[0].tsMs) / 86_400_000, 0, 45);
  const restDiff = clamp((hRest - aRest) / 14, -1, 1);
  const mostRecentAgeDays = round1(Math.max(hRest, aRest));

  return {
    valid: true,
    homeMatches: hArr.length,
    awayMatches: aArr.length,
    homeRestDays: round1(hRest),
    awayRestDays: round1(aRest),
    mostRecentAgeDays,
    homeGoalsVar: variance(hArr.map((x) => x.gf)),
    awayGoalsVar: variance(aArr.map((x) => x.gf)),
    homeVenueMatches: hVenueArr.length,
    awayVenueMatches: aVenueArr.length,
    features: [
      clamp(hPts - aPts, -1, 1), // 0: diff forme points pondérée
      clamp((hGf - hGa) / 3, -1.5, 1.5), // 1: diff buts dom
      clamp((aGf - aGa) / 3, -1.5, 1.5), // 2: diff buts ext
      clamp((hGf + aGa - (aGf + hGa)) / 4, -1.5, 1.5), // 3: croisement att/def
      clamp((hVenueGd - aVenueGd) / 3, -1.5, 1.5), // 4: split terrain spécifique
      clamp((hGf + aGf + hGa + aGa) / 10, 0, 1.5), // 5: rythme offensif total
      restDiff, // 6: différentiel de repos
      clamp(hSos - aSos, -0.6, 0.6), // 7: niveau relatif des adversaires (SOS)
      clamp((hBtts + aBtts) / 2, 0, 1), // 8: propension BTTS
      clamp((hO25 + aO25) / 2, 0, 1), // 9: propension Over 2.5
      clamp(leagueHomeWinBaseline - 0.44, -0.2, 0.2), // 10: avantage domicile de la ligue
    ],
  };
}

/**
 * Standardisation Z-score calculée STRICTEMENT sur l'ensemble d'entraînement passé.
 */
function standardizeFeatures(trainX: number[][], targetX: number[]): { scaledTrain: number[][]; scaledTarget: number[] } {
  const cols = targetX.length;
  const n = trainX.length;
  const means = new Array(cols).fill(0);
  const stds = new Array(cols).fill(1);
  for (let c = 0; c < cols; c++) {
    let s = 0;
    for (let i = 0; i < n; i++) s += trainX[i][c];
    const m = s / Math.max(1, n);
    means[c] = m;
    let v = 0;
    for (let i = 0; i < n; i++) v += (trainX[i][c] - m) ** 2;
    stds[c] = Math.max(0.08, Math.sqrt(v / Math.max(1, n)));
  }
  const scaledTrain = trainX.map((row) => row.map((val, c) => clamp((val - means[c]) / stds[c], -3.5, 3.5)));
  const scaledTarget = targetX.map((val, c) => clamp((val - means[c]) / stds[c], -3.5, 3.5));
  return { scaledTrain, scaledTarget };
}

/**
 * Régression logistique multinomiale L2 pondérée par récence avec taux d'apprentissage décroissant.
 */
function fitLogisticSoftmax(
  trainX: number[][],
  trainY: number[],
  trainWeights: number[],
  l2 = 0.22,
): (targetX: number[]) => [number, number, number] {
  const numFeatures = trainX[0]?.length || 0;
  const counts = [0, 0, 0];
  let wSum = 0;
  for (let i = 0; i < trainY.length; i++) {
    counts[trainY[i]] += trainWeights[i];
    wSum += trainWeights[i];
  }
  // Initialisation des biais sur les vrais priors empiriques de la fenêtre passée
  const prior0 = (counts[0] + 1) / (wSum + 3);
  const prior1 = (counts[1] + 1) / (wSum + 3);
  const prior2 = (counts[2] + 1) / (wSum + 3);
  const bias = [Math.log(prior0), Math.log(prior1), Math.log(prior2)];
  const weights = [
    new Array(numFeatures).fill(0),
    new Array(numFeatures).fill(0),
    new Array(numFeatures).fill(0),
  ];

  const softmax = (logits: [number, number, number]): [number, number, number] => {
    const mx = Math.max(logits[0], logits[1], logits[2]);
    const e0 = Math.exp(logits[0] - mx);
    const e1 = Math.exp(logits[1] - mx);
    const e2 = Math.exp(logits[2] - mx);
    const sum = e0 + e1 + e2;
    return [e0 / sum, e1 / sum, e2 / sum];
  };

  const epochs = 160;
  const invWSum = 1 / Math.max(1e-6, wSum);
  for (let ep = 0; ep < epochs; ep++) {
    const lr = 0.14 / (1 + ep * 0.015);
    const gW = [
      new Array(numFeatures).fill(0),
      new Array(numFeatures).fill(0),
      new Array(numFeatures).fill(0),
    ];
    const gB = [0, 0, 0];
    for (let i = 0; i < trainX.length; i++) {
      const x = trainX[i];
      const y = trainY[i];
      const wt = trainWeights[i];
      const logits: [number, number, number] = [bias[0], bias[1], bias[2]];
      for (let c = 0; c < 3; c++) {
        for (let f = 0; f < numFeatures; f++) logits[c] += weights[c][f] * x[f];
      }
      const p = softmax(logits);
      for (let c = 0; c < 3; c++) {
        const diff = (p[c] - (c === y ? 1 : 0)) * wt;
        gB[c] += diff;
        for (let f = 0; f < numFeatures; f++) gW[c][f] += diff * x[f];
      }
    }
    for (let c = 0; c < 3; c++) {
      bias[c] -= lr * gB[c] * invWSum;
      for (let f = 0; f < numFeatures; f++) {
        weights[c][f] -= lr * (gW[c][f] * invWSum + l2 * weights[c][f]);
      }
    }
  }

  return (targetX: number[]) => {
    const outLogits: [number, number, number] = [bias[0], bias[1], bias[2]];
    for (let c = 0; c < 3; c++) {
      for (let f = 0; f < numFeatures; f++) outLogits[c] += weights[c][f] * targetX[f];
    }
    return softmax(outLogits);
  };
}

function trainAndPredictLogisticSoftmax(
  trainX: number[][],
  trainY: number[],
  trainWeights: number[],
  targetX: number[],
  l2 = 0.22,
): [number, number, number] {
  return fitLogisticSoftmax(trainX, trainY, trainWeights, l2)(targetX);
}

/**
 * Régression logistique binaire L2 pondérée (utilisée par Engine B pour Over/Under 2.5 et BTTS).
 */
function trainAndPredictBinaryLogistic(
  trainX: number[][],
  trainY: number[],
  trainWeights: number[],
  targetX: number[],
  l2 = 0.25,
): number {
  const cols = targetX.length;
  let pos = 0;
  let wSum = 0;
  for (let i = 0; i < trainY.length; i++) {
    pos += trainY[i] * trainWeights[i];
    wSum += trainWeights[i];
  }
  const prior = clamp((pos + 1) / (wSum + 2), 0.15, 0.85);
  let bias = Math.log(prior / (1 - prior));
  const w = new Array(cols).fill(0);
  const invW = 1 / Math.max(1e-6, wSum);
  for (let ep = 0; ep < 130; ep++) {
    const lr = 0.12 / (1 + ep * 0.015);
    let gB = 0;
    const gW = new Array(cols).fill(0);
    for (let i = 0; i < trainX.length; i++) {
      const x = trainX[i];
      let z = bias;
      for (let f = 0; f < cols; f++) z += w[f] * x[f];
      const p = 1 / (1 + Math.exp(-clamp(z, -12, 12)));
      const diff = (p - trainY[i]) * trainWeights[i];
      gB += diff;
      for (let f = 0; f < cols; f++) gW[f] += diff * x[f];
    }
    bias -= lr * gB * invW;
    for (let f = 0; f < cols; f++) w[f] -= lr * (gW[f] * invW + l2 * w[f]);
  }
  let out = bias;
  for (let f = 0; f < cols; f++) out += w[f] * targetX[f];
  return clamp(1 / (1 + Math.exp(-clamp(out, -12, 12))), 0.05, 0.95);
}

/**
 * Random Forest 41 arbres (profondeur 3, minLeaf 5) avec lissage de Laplace ancré aux priors empiriques.
 */
interface DecisionStumpNode {
  leafProbs?: [number, number, number];
  featureIdx?: number;
  threshold?: number;
  left?: DecisionStumpNode;
  right?: DecisionStumpNode;
}

function classProbsWithPrior(labels: number[], priors: [number, number, number], strength = 4): [number, number, number] {
  let c0 = priors[0] * strength;
  let c1 = priors[1] * strength;
  let c2 = priors[2] * strength;
  for (const y of labels) {
    if (y === 0) c0++;
    else if (y === 1) c1++;
    else c2++;
  }
  const s = c0 + c1 + c2;
  return [c0 / s, c1 / s, c2 / s];
}

function giniImpurity(labels: number[]): number {
  if (labels.length === 0) return 0;
  let c0 = 0;
  let c1 = 0;
  let c2 = 0;
  for (const y of labels) {
    if (y === 0) c0++;
    else if (y === 1) c1++;
    else c2++;
  }
  const n = labels.length;
  return 1 - ((c0 / n) ** 2 + (c1 / n) ** 2 + (c2 / n) ** 2);
}

function buildSmallTree(
  X: number[][],
  y: number[],
  depth: number,
  maxDepth: number,
  priors: [number, number, number],
  rng: () => number,
): DecisionStumpNode {
  if (depth >= maxDepth || y.length < 10) {
    return { leafProbs: classProbsWithPrior(y, priors) };
  }
  const numFeatures = X[0]?.length || 0;
  const featureCandidates: number[] = [];
  const sampleCount = Math.max(2, Math.floor(Math.sqrt(numFeatures)));
  while (featureCandidates.length < sampleCount && featureCandidates.length < numFeatures) {
    const f = Math.floor(rng() * numFeatures);
    if (!featureCandidates.includes(f)) featureCandidates.push(f);
  }
  const parentImp = giniImpurity(y);
  let bestGain = 0.008;
  let bestFeat = -1;
  let bestThresh = 0;
  let bestLeft: number[] = [];
  let bestRight: number[] = [];

  for (const f of featureCandidates) {
    const vals = X.map((row) => row[f]).sort((a, b) => a - b);
    const quantiles = [0.25, 0.5, 0.75];
    for (const q of quantiles) {
      const th = vals[Math.floor(q * (vals.length - 1))];
      const leftIdx: number[] = [];
      const rightIdx: number[] = [];
      for (let i = 0; i < X.length; i++) {
        if (X[i][f] <= th) leftIdx.push(i);
        else rightIdx.push(i);
      }
      if (leftIdx.length < 5 || rightIdx.length < 5) continue;
      const ly = leftIdx.map((i) => y[i]);
      const ry = rightIdx.map((i) => y[i]);
      const weighted = (ly.length / y.length) * giniImpurity(ly) + (ry.length / y.length) * giniImpurity(ry);
      const gain = parentImp - weighted;
      if (gain > bestGain) {
        bestGain = gain;
        bestFeat = f;
        bestThresh = th;
        bestLeft = leftIdx;
        bestRight = rightIdx;
      }
    }
  }

  if (bestFeat === -1) return { leafProbs: classProbsWithPrior(y, priors) };

  return {
    featureIdx: bestFeat,
    threshold: bestThresh,
    left: buildSmallTree(
      bestLeft.map((i) => X[i]),
      bestLeft.map((i) => y[i]),
      depth + 1,
      maxDepth,
      priors,
      rng,
    ),
    right: buildSmallTree(
      bestRight.map((i) => X[i]),
      bestRight.map((i) => y[i]),
      depth + 1,
      maxDepth,
      priors,
      rng,
    ),
  };
}

function predictTree(node: DecisionStumpNode, x: number[]): [number, number, number] {
  if (node.leafProbs) return node.leafProbs;
  const f = node.featureIdx ?? 0;
  const th = node.threshold ?? 0;
  return x[f] <= th ? predictTree(node.left!, x) : predictTree(node.right!, x);
}

function fitRandomForest(
  trainX: number[][],
  trainY: number[],
  priors: [number, number, number],
  seed: number,
  numTrees = 41,
): (targetX: number[]) => [number, number, number] {
  const rng = createSeededRng(seed);
  const forest: DecisionStumpNode[] = [];
  for (let t = 0; t < numTrees; t++) {
    const bagX: number[][] = [];
    const bagY: number[] = [];
    for (let i = 0; i < trainX.length; i++) {
      const idx = Math.floor(rng() * trainX.length);
      bagX.push(trainX[idx]);
      bagY.push(trainY[idx]);
    }
    forest.push(buildSmallTree(bagX, bagY, 0, 2, priors, rng));
  }
  return (targetX: number[]) => {
    let sum0 = 0;
    let sum1 = 0;
    let sum2 = 0;
    for (let t = 0; t < forest.length; t++) {
      const p = predictTree(forest[t], targetX);
      sum0 += p[0];
      sum1 += p[1];
      sum2 += p[2];
    }
    return normalize3Unit(sum0 / forest.length, sum1 / forest.length, sum2 / forest.length);
  };
}

function trainAndPredictRandomForest(
  trainX: number[][],
  trainY: number[],
  priors: [number, number, number],
  targetX: number[],
  seed: number,
  numTrees = 41,
): [number, number, number] {
  return fitRandomForest(trainX, trainY, priors, seed, numTrees)(targetX);
}

/**
 * Exécute les 7 moteurs indépendants optimisés, le comparateur JSD et le rapport combiné calibré.
 */
export function runSevenEngineLabAnalysis(params: {
  match: {
    id?: number | null;
    utcDate?: string | null;
    competition?: { code?: string | null; name?: string | null };
    homeTeam?: { id?: number | null; name?: string | null };
    awayTeam?: { id?: number | null; name?: string | null };
  };
  finishedHistory: any[];
  officialH2hMatches?: any[];
  h2hSourceLabel?: string | null;
  realXg?: RealXgInput | null;
  realOdds?: RealOddsInput | null;
  monteCarloSims?: number;
  seedOverride?: number;
  referenceTimeMs?: number;
  calibrationState?: DynamicCalibrationState | null;
  sourceDiagnosticsMeta?: SourceDiagnosticsMetaInput;
}): LabFullAnalysisResult {
  const refMs =
    params.referenceTimeMs ??
    (params.match.utcDate ? new Date(params.match.utcDate).getTime() : Date.now());
  const safeRefMs = Number.isFinite(refMs) ? refMs : Date.now();
  const homeName = String(params.match.homeTeam?.name || 'Équipe Domicile').trim();
  const awayName = String(params.match.awayTeam?.name || 'Équipe Extérieur').trim();
  const homeId = params.match.homeTeam?.id ? Number(params.match.homeTeam.id) : null;
  const awayId = params.match.awayTeam?.id ? Number(params.match.awayTeam.id) : null;
  const compCode = String(params.match.competition?.code || '').trim().toUpperCase();
  const strictHistory = filterStrictFinishedMatches(params.finishedHistory, safeRefMs);
  const latestHistoryDateUtc = strictHistory[0]?.utcDate ?? null;
  const srcMeta = params.sourceDiagnosticsMeta ?? {};
  const leagueProfile = computeAdaptiveLeagueProfile(strictHistory, compCode, safeRefMs);
  const calState = params.calibrationState ?? null;

  const cal1N2 = (id: LabEngineId, raw: [number, number, number]): [number, number, number] => {
    const t = calState?.temperatures1N2?.[id] ?? 1.0;
    return applyTemperature3(raw, t);
  };
  const calBin = (map: Partial<Record<LabEngineId | 'COMBINED_LAB', number>> | undefined, id: LabEngineId, p: number): number => {
    const t = map?.[id] ?? 1.0;
    return applyTemperatureBinary(p, t);
  };

  // ---- MOTEUR A : POISSON / DIXON-COLES (paramètres adaptatifs par ligue + grille ≥ 13×13) ----
  const v2 = computeV2MatchParameters(
    {
      id: params.match.id ?? null,
      utcDate: params.match.utcDate || new Date(safeRefMs).toISOString(),
      competition: {
        code: compCode,
        name: params.match.competition?.name || 'Compétition Officielle',
      },
      homeTeam: { id: homeId, name: homeName },
      awayTeam: { id: awayId, name: awayName },
    },
    params.finishedHistory,
    { referenceTimeMs: safeRefMs },
  );
  const dc = v2.dixonColes;
  const poissonHasEnough =
    v2.homeExtended.matchesCount10 >= 2 && v2.awayExtended.matchesCount10 >= 2;
  const targetFeat = extractPastFeatures(
    homeId,
    homeName,
    awayId,
    awayName,
    strictHistory,
    safeRefMs,
    leagueProfile.homeWinRate,
  );
  const freshnessPenalty =
    targetFeat.mostRecentAgeDays !== null && targetFeat.mostRecentAgeDays > 30
      ? Math.min(22, Math.round((targetFeat.mostRecentAgeDays - 30) * 0.6))
      : 0;

  // Léger ancrage adaptatif vers la moyenne empirique de la compétition sans écraser la diversité des scores
  const sampleMin = Math.min(v2.homeExtended.matchesCount10, v2.awayExtended.matchesCount10);
  const compAnchorWeight = sampleMin >= 7 ? 0.04 : sampleMin >= 4 ? 0.08 : 0.14;
  const adaptedLamH = clamp(
    v2.lambdaHome * (1 - compAnchorWeight) + leagueProfile.avgHomeGoals * compAnchorWeight,
    0.25,
    4.8,
  );
  const adaptedLamA = clamp(
    v2.lambdaAway * (1 - compAnchorWeight) + leagueProfile.avgAwayGoals * compAnchorWeight,
    0.20,
    4.2,
  );
  const adaptedDc = computeDixonColesDistribution(adaptedLamH, adaptedLamA, dc.rho, 13);
  const rawPoissonUnit = normalize3Unit(adaptedDc.p1, adaptedDc.px, adaptedDc.p2);
  const calPoissonUnit = cal1N2('POISSON_DIXON_COLES', rawPoissonUnit);
  const poissonProbs = normalize3Pct(calPoissonUnit[0], calPoissonUnit[1], calPoissonUnit[2]);
  const poissonBtts = round1(calBin(calState?.temperaturesBtts, 'POISSON_DIXON_COLES', adaptedDc.bttsPct / 100) * 100);
  const poissonO25 = round1(
    calBin(
      calState?.temperaturesO25,
      'POISSON_DIXON_COLES',
      (adaptedDc.overUnderLines.find((l) => l.line === 2.5)?.overPct ?? 50) / 100,
    ) * 100,
  );

  const engineA: EnginePredictionCard = poissonHasEnough
    ? {
        id: 'POISSON_DIXON_COLES',
        code: 'A',
        name: 'Poisson / Dixon-Coles Adaptatif',
        shortName: 'Poisson-DC',
        family: 'PROBABILISTE',
        available: true,
        dataAvailabilityStatus:
          v2.homeExtended.matchesCount10 >= 5 && v2.awayExtended.matchesCount10 >= 5 && freshnessPenalty < 10
            ? 'DISPONIBLE'
            : 'PARTIEL',
        unavailableReason: null,
        qualityScore: Math.max(
          28,
          Math.min(
            94,
            Math.round(
              42 +
                Math.min(10, v2.homeExtended.matchesCount10) * 2.6 +
                Math.min(10, v2.awayExtended.matchesCount10) * 2.6 -
                freshnessPenalty,
            ),
          ),
        ),
        independenceFactor: 1.0,
        prob1: poissonProbs.p1,
        probX: poissonProbs.px,
        prob2: poissonProbs.p2,
        sumCheckPct: poissonProbs.sum,
        bttsYes: poissonBtts,
        over1_5: adaptedDc.overUnderLines.find((l) => l.line === 1.5)?.overPct ?? null,
        over2_5: poissonO25,
        over3_5: adaptedDc.overUnderLines.find((l) => l.line === 3.5)?.overPct ?? null,
        expectedGoalsHome: round2(adaptedLamH),
        expectedGoalsAway: round2(adaptedLamA),
        top10Scores: adaptedDc.top10Scores.map((s) => ({
          score: `${s.home} - ${s.away}`,
          home: s.home,
          away: s.away,
          probabilityPct: round2(s.prob * 100),
        })),
        summaryNote: `Grille ${adaptedDc.gridDimensions} • λ=${adaptedLamH.toFixed(2)}/${adaptedLamA.toFixed(2)} • ligue ${leagueProfile.competitionCode} (${leagueProfile.avgHomeGoals}/${leagueProfile.avgAwayGoals}) • ρ=${adaptedDc.rho} • T=${(calState?.temperatures1N2?.POISSON_DIXON_COLES ?? 1).toFixed(2)}.`,
        strengths: [
          `Grille exacte normalisée ${adaptedDc.gridDimensions} (masse ${adaptedDc.probabilityMassCapturedPct}%).`,
          `Ancrage empirique adaptatif sur ${leagueProfile.competitionCode} (${leagueProfile.sampleSize} matchs ligue / ${leagueProfile.globalFallbackSize} matchs global).`,
        ],
        limitations: [
          freshnessPenalty > 0 ? `Fraîcheur réduite (match le plus ancien vieux de ${targetFeat.mostRecentAgeDays}j).` : 'Ne capte pas compositions, blessures ni météo.',
        ],
        sourceDiagnostic: {
          source: 'football-data.org v4 (matchs officiels terminés)',
          lastFetchedAtUtc: latestHistoryDateUtc,
          dataCount: v2.homeExtended.matchesCount10 + v2.awayExtended.matchesCount10,
          dataUnit: 'matchs récents (Dom+Ext)',
          error: null,
          status:
            v2.homeExtended.matchesCount10 >= 5 && v2.awayExtended.matchesCount10 >= 5 && freshnessPenalty < 10
              ? 'DISPONIBLE'
              : 'PARTIEL',
        },
        diagnostics: {
          gridDimensions: adaptedDc.gridDimensions,
          rhoApplied: adaptedDc.rho,
          expectedTotalGoals: round2(adaptedLamH + adaptedLamA),
          temperature1N2: calState?.temperatures1N2?.POISSON_DIXON_COLES ?? 1.0,
          temperatureBtts: calState?.temperaturesBtts?.POISSON_DIXON_COLES ?? 1.0,
          temperatureO25: calState?.temperaturesO25?.POISSON_DIXON_COLES ?? 1.0,
          rawUncalibrated1N2: normalize3Pct(rawPoissonUnit[0], rawPoissonUnit[1], rawPoissonUnit[2]),
          rawUncalibratedBttsPct: adaptedDc.bttsPct,
          leagueAnchorWeight: round2(compAnchorWeight),
          leagueProfile,
          mostRecentAgeDays: targetFeat.mostRecentAgeDays,
          homeMatchesUsed: v2.homeExtended.matchesCount10,
          awayMatchesUsed: v2.awayExtended.matchesCount10,
        },
      }
    : {
        id: 'POISSON_DIXON_COLES',
        code: 'A',
        name: 'Poisson / Dixon-Coles Adaptatif',
        shortName: 'Poisson-DC',
        family: 'PROBABILISTE',
        available: false,
        dataAvailabilityStatus: 'INDISPONIBLE',
        unavailableReason: `Historique officiel insuffisant (${v2.homeExtended.matchesCount10} matchs Dom / ${v2.awayExtended.matchesCount10} matchs Ext, min. 2 matchs/équipe).`,
        qualityScore: 0,
        independenceFactor: 1.0,
        prob1: null,
        probX: null,
        prob2: null,
        sumCheckPct: null,
        bttsYes: null,
        over1_5: null,
        over2_5: null,
        over3_5: null,
        expectedGoalsHome: null,
        expectedGoalsAway: null,
        top10Scores: [],
        summaryNote: 'Données insuffisantes pour calibrer Poisson / Dixon-Coles.',
        strengths: [],
        limitations: ['Minimum 2 matchs officiels terminés requis par équipe.'],
        sourceDiagnostic: {
          source: 'football-data.org v4 (matchs officiels terminés)',
          lastFetchedAtUtc: latestHistoryDateUtc,
          dataCount: v2.homeExtended.matchesCount10 + v2.awayExtended.matchesCount10,
          dataUnit: 'matchs récents (Dom+Ext)',
          error: `Historique insuffisant (${v2.homeExtended.matchesCount10} Dom / ${v2.awayExtended.matchesCount10} Ext).`,
          status: 'INDISPONIBLE',
        },
        diagnostics: { homeMatchesUsed: v2.homeExtended.matchesCount10, awayMatchesUsed: v2.awayExtended.matchesCount10 },
      };

  // ---- MOTEUR B : MACHINE LEARNING (LogReg L2 pondérée + Random Forest 41 arbres + classifieurs BTTS & O/U 2.5) ----
  const trainX: number[][] = [];
  const trainY: number[] = [];
  const trainYBtts: number[] = [];
  const trainYO25: number[] = [];
  const trainWeights: number[] = [];
  const chronoAsc = [...strictHistory].sort((a, b) => a.tsMs - b.tsMs);
  const keyOfMl = (id: number | null, nm: string) => (id !== null ? `id:${id}` : `nm:${nm.trim().toLowerCase()}`);
  const oppTotalsMl = new Map<string, { w: number; pts: number }>();
  const teamHistMl = new Map<string, Array<{ gf: number; ga: number; pts: number; isHome: boolean; tsMs: number; oppKey: string }>>();
  let batchStart = 0;
  for (let i = 0; i < chronoAsc.length; i++) {
    const m = chronoAsc[i];
    // Flush strictly older timestamps before reading features so no same-timestamp future leakage occurs
    while (batchStart < i && chronoAsc[batchStart].tsMs < m.tsMs) {
      const pm = chronoAsc[batchStart];
      const hK = keyOfMl(pm.homeTeamId, pm.homeTeamName);
      const aK = keyOfMl(pm.awayTeamId, pm.awayTeamName);
      const hPtsNorm = pm.ftHome > pm.ftAway ? 1 : pm.ftHome === pm.ftAway ? 0.333 : 0;
      const aPtsNorm = pm.ftAway > pm.ftHome ? 1 : pm.ftHome === pm.ftAway ? 0.333 : 0;
      const hE = oppTotalsMl.get(hK) || { w: 0, pts: 0 };
      hE.w++;
      hE.pts += hPtsNorm;
      oppTotalsMl.set(hK, hE);
      const aE = oppTotalsMl.get(aK) || { w: 0, pts: 0 };
      aE.w++;
      aE.pts += aPtsNorm;
      oppTotalsMl.set(aK, aE);

      const hList = teamHistMl.get(hK) || [];
      hList.push({ gf: pm.ftHome, ga: pm.ftAway, pts: pm.ftHome > pm.ftAway ? 3 : pm.ftHome === pm.ftAway ? 1 : 0, isHome: true, tsMs: pm.tsMs, oppKey: aK });
      if (hList.length > 12) hList.shift();
      teamHistMl.set(hK, hList);

      const aList = teamHistMl.get(aK) || [];
      aList.push({ gf: pm.ftAway, ga: pm.ftHome, pts: pm.ftAway > pm.ftHome ? 3 : pm.ftAway === pm.ftHome ? 1 : 0, isHome: false, tsMs: pm.tsMs, oppKey: hK });
      if (aList.length > 12) aList.shift();
      teamHistMl.set(aK, aList);
      batchStart++;
    }

    const hKey = keyOfMl(m.homeTeamId, m.homeTeamName);
    const aKey = keyOfMl(m.awayTeamId, m.awayTeamName);
    const hRaw = teamHistMl.get(hKey);
    const aRaw = teamHistMl.get(aKey);
    if (!hRaw || !aRaw || hRaw.length < 2 || aRaw.length < 2) continue;

    let hWs = 0, hGf = 0, hGa = 0, hPts = 0, hSos = 0, hBtts = 0, hO25 = 0, hVWs = 0, hVGd = 0;
    for (let j = hRaw.length - 1; j >= 0; j--) {
      const it = hRaw[j];
      const wt = Math.exp((-Math.LN2 * Math.max(0, (m.tsMs - it.tsMs) / 86_400_000)) / 45);
      const opp = oppTotalsMl.get(it.oppKey);
      const oppStr = opp && opp.w > 0 ? (opp.pts + 1.5) / (opp.w + 3) : 0.45;
      hWs += wt;
      hGf += wt * it.gf;
      hGa += wt * it.ga;
      hPts += wt * it.pts;
      hSos += wt * oppStr;
      if (it.gf > 0 && it.ga > 0) hBtts += wt;
      if (it.gf + it.ga >= 3) hO25 += wt;
      if (it.isHome) {
        hVWs += wt;
        hVGd += wt * (it.gf - it.ga);
      }
    }
    let aWs = 0, aGf = 0, aGa = 0, aPts = 0, aSos = 0, aBtts = 0, aO25 = 0, aVWs = 0, aVGd = 0;
    for (let j = aRaw.length - 1; j >= 0; j--) {
      const it = aRaw[j];
      const wt = Math.exp((-Math.LN2 * Math.max(0, (m.tsMs - it.tsMs) / 86_400_000)) / 45);
      const opp = oppTotalsMl.get(it.oppKey);
      const oppStr = opp && opp.w > 0 ? (opp.pts + 1.5) / (opp.w + 3) : 0.45;
      aWs += wt;
      aGf += wt * it.gf;
      aGa += wt * it.ga;
      aPts += wt * it.pts;
      aSos += wt * oppStr;
      if (it.gf > 0 && it.ga > 0) aBtts += wt;
      if (it.gf + it.ga >= 3) aO25 += wt;
      if (!it.isHome) {
        aVWs += wt;
        aVGd += wt * (it.gf - it.ga);
      }
    }
    const hGfM = hGf / hWs, hGaM = hGa / hWs, hPtsM = (hPts / hWs) / 3, hSosM = hSos / hWs, hBttsM = hBtts / hWs, hO25M = hO25 / hWs;
    const aGfM = aGf / aWs, aGaM = aGa / aWs, aPtsM = (aPts / aWs) / 3, aSosM = aSos / aWs, aBttsM = aBtts / aWs, aO25M = aO25 / aWs;
    const hVenueGd = hVWs > 0 ? hVGd / hVWs : hGfM - hGaM;
    const aVenueGd = aVWs > 0 ? aVGd / aVWs : aGfM - aGaM;
    const hRest = clamp((m.tsMs - hRaw[hRaw.length - 1].tsMs) / 86_400_000, 0, 45);
    const aRest = clamp((m.tsMs - aRaw[aRaw.length - 1].tsMs) / 86_400_000, 0, 45);

    const ageDays = Math.max(0, (safeRefMs - m.tsMs) / 86_400_000);
    trainWeights.push(Math.exp((-Math.LN2 * ageDays) / 60));
    trainX.push([
      clamp(hPtsM - aPtsM, -1, 1),
      clamp((hGfM - hGaM) / 3, -1.5, 1.5),
      clamp((aGfM - aGaM) / 3, -1.5, 1.5),
      clamp((hGfM + aGaM - (aGfM + hGaM)) / 4, -1.5, 1.5),
      clamp((hVenueGd - aVenueGd) / 3, -1.5, 1.5),
      clamp((hGfM + aGfM + hGaM + aGaM) / 10, 0, 1.5),
      clamp((hRest - aRest) / 14, -1, 1),
      clamp(hSosM - aSosM, -0.6, 0.6),
      clamp((hBttsM + aBttsM) / 2, 0, 1),
      clamp((hO25M + aO25M) / 2, 0, 1),
      clamp(leagueProfile.homeWinRate - 0.44, -0.2, 0.2),
    ]);
    trainY.push(m.ftHome > m.ftAway ? 0 : m.ftHome === m.ftAway ? 1 : 2);
    trainYBtts.push(m.ftHome > 0 && m.ftAway > 0 ? 1 : 0);
    trainYO25.push(m.ftHome + m.ftAway >= 3 ? 1 : 0);
  }
  const mlMinSamples = 25;
  const baseSeed = params.seedOverride ?? hashSeed(`${homeId ?? homeName}|${awayId ?? awayName}|${params.match.utcDate || ''}`);
  let engineB: EnginePredictionCard;
  if (targetFeat.valid && trainX.length >= mlMinSamples) {
    // 1N2 : 4 variables physiques à fort signal (forme pondérée, croisement att/def, split terrain, SOS) + forte L2
    const core1N2Idx = [0, 3, 4, 7];
    const trainXCore = trainX.map((r) => core1N2Idx.map((idx) => r[idx]));
    const targetXCore = core1N2Idx.map((idx) => targetFeat.features[idx]);
    const { scaledTrain: scaledCoreTrain, scaledTarget: scaledCoreTarget } = standardizeFeatures(trainXCore, targetXCore);
    const { scaledTrain, scaledTarget } = standardizeFeatures(trainX, targetFeat.features);
    const wSumAll = trainWeights.reduce((a, b) => a + b, 0);
    const cP: [number, number, number] = [0, 0, 0];
    for (let i = 0; i < trainY.length; i++) cP[trainY[i]] += trainWeights[i];
    const rawEmpPriors = normalize3Unit(cP[0] + 1.5, cP[1] + 1.5, cP[2] + 1.5);
    const priorAnchor = normalize3Unit(leagueProfile.homeWinRate, leagueProfile.drawRate, leagueProfile.awayWinRate);
    const pAlpha = trainX.length / (trainX.length + 50);
    const empPriors = normalize3Unit(
      rawEmpPriors[0] * pAlpha + priorAnchor[0] * (1 - pAlpha),
      rawEmpPriors[1] * pAlpha + priorAnchor[1] * (1 - pAlpha),
      rawEmpPriors[2] * pAlpha + priorAnchor[2] * (1 - pAlpha),
    );
    const adaptiveL2 = clamp(28 / Math.max(20, trainX.length), 0.25, 1.35);

    const lrProbs = trainAndPredictLogisticSoftmax(scaledCoreTrain, trainY, trainWeights, scaledCoreTarget, adaptiveL2);
    const rfProbs = trainAndPredictRandomForest(scaledCoreTrain, trainY, empPriors, scaledCoreTarget, baseSeed + 17, 41);

    // Pondération LR vs RF + métriques de validation chronologique (tranche interne 80/20 strictement passée)
    let lrWeight = 0.60;
    let valSampleCount = 0;
    let valLrLogLoss: number | null = null;
    let valRfLogLoss: number | null = null;
    let valLogLoss: number | null = null;
    let valBrier: number | null = null;
    let valBaselineLogLoss: number | null = null;
    let valBaselineBrier: number | null = null;
    let valBrierSkillScore: number | null = null;
    let valLogLossDelta: number | null = null;
    if (scaledCoreTrain.length >= 45) {
      const splitIdx = Math.floor(scaledCoreTrain.length * 0.8);
      const subX = scaledCoreTrain.slice(0, splitIdx);
      const subY = trainY.slice(0, splitIdx);
      const subW = trainWeights.slice(0, splitIdx);
      const subCounts: [number, number, number] = [0, 0, 0];
      for (const y of subY) subCounts[y]++;
      const basePriors = normalize3Unit(subCounts[0] + 1, subCounts[1] + 1, subCounts[2] + 1);
      let lrLl = 0;
      let rfLl = 0;
      let blendLl = 0;
      let blendBrier = 0;
      let baseLl = 0;
      let baseBrier = 0;
      let evalN = 0;
      const predictLrVal = fitLogisticSoftmax(subX, subY, subW, adaptiveL2);
      const predictRfVal = fitRandomForest(subX, subY, empPriors, baseSeed + 17, 19);
      const tempVals: Array<{ pLr: [number, number, number]; pRf: [number, number, number]; y: 0 | 1 | 2 }> = [];
      for (let v = splitIdx; v < scaledCoreTrain.length; v++) {
        const pLrV = predictLrVal(scaledCoreTrain[v]);
        const pRfV = predictRfVal(scaledCoreTrain[v]);
        const yV = trainY[v] as 0 | 1 | 2;
        lrLl += -Math.log(Math.max(1e-5, pLrV[yV]));
        rfLl += -Math.log(Math.max(1e-5, pRfV[yV]));
        baseLl += -Math.log(Math.max(1e-5, basePriors[yV]));
        baseBrier +=
          (basePriors[0] - (yV === 0 ? 1 : 0)) ** 2 +
          (basePriors[1] - (yV === 1 ? 1 : 0)) ** 2 +
          (basePriors[2] - (yV === 2 ? 1 : 0)) ** 2;
        tempVals.push({ pLr: pLrV, pRf: pRfV, y: yV });
        evalN++;
      }
      if (evalN > 0) {
        valSampleCount = evalN;
        valLrLogLoss = round4(lrLl / evalN);
        valRfLogLoss = round4(rfLl / evalN);
        valBaselineLogLoss = round4(baseLl / evalN);
        valBaselineBrier = round4(baseBrier / evalN);
        const sLr = Math.exp(-lrLl / evalN);
        const sRf = Math.exp(-rfLl / evalN);
        lrWeight = clamp(sLr / (sLr + sRf), 0.35, 0.80);
        for (const tv of tempVals) {
          const pB = normalize3Unit(
            tv.pLr[0] * lrWeight + tv.pRf[0] * (1 - lrWeight),
            tv.pLr[1] * lrWeight + tv.pRf[1] * (1 - lrWeight),
            tv.pLr[2] * lrWeight + tv.pRf[2] * (1 - lrWeight),
          );
          blendLl += -Math.log(Math.max(1e-5, pB[tv.y]));
          blendBrier +=
            (pB[0] - (tv.y === 0 ? 1 : 0)) ** 2 +
            (pB[1] - (tv.y === 1 ? 1 : 0)) ** 2 +
            (pB[2] - (tv.y === 2 ? 1 : 0)) ** 2;
        }
        valLogLoss = round4(blendLl / evalN);
        valBrier = round4(blendBrier / evalN);
        valBrierSkillScore = valBaselineBrier > 0 ? round4(1 - valBrier / valBaselineBrier) : null;
        valLogLossDelta = round4(valLogLoss - valBaselineLogLoss);
      }
    }

    const validationStatus: 'VALIDÉ_SUPÉRIEUR' | 'SOUS_RÉFÉRENCE' | 'ÉCHANTILLON_INSUFFISANT' =
      valSampleCount < 10 || valBrier === null || valBaselineBrier === null || valLogLoss === null || valBaselineLogLoss === null
        ? 'ÉCHANTILLON_INSUFFISANT'
        : valBrier < valBaselineBrier && valLogLoss <= valBaselineLogLoss + 0.015
          ? 'VALIDÉ_SUPÉRIEUR'
          : 'SOUS_RÉFÉRENCE';

    let mlQualityScore: number;
    if (validationStatus === 'VALIDÉ_SUPÉRIEUR') {
      const bssPct = Math.max(0, (valBrierSkillScore ?? 0) * 100);
      const llGain = Math.max(0, ((valBaselineLogLoss ?? 0) - (valLogLoss ?? 0)) * 60);
      mlQualityScore = clamp(
        Math.round(52 + Math.min(24, bssPct * 1.4) + Math.min(10, llGain) + Math.min(6, valSampleCount * 0.15) - freshnessPenalty * 0.5),
        48,
        86,
      );
    } else if (validationStatus === 'ÉCHANTILLON_INSUFFISANT') {
      mlQualityScore = clamp(Math.round(42 + Math.min(8, valSampleCount * 0.8) - freshnessPenalty * 0.5), 25, 50);
    } else {
      mlQualityScore = clamp(Math.round(35 + clamp((valBrierSkillScore ?? -0.1) * 40, -15, 10) - freshnessPenalty * 0.4), 20, 45);
    }

    const mlAvailabilityStatus: LabAvailability =
      validationStatus === 'VALIDÉ_SUPÉRIEUR' && trainX.length >= 60 ? 'DISPONIBLE' : 'PARTIEL';

    const rawBlend = normalize3Unit(
      lrProbs[0] * lrWeight + rfProbs[0] * (1 - lrWeight),
      lrProbs[1] * lrWeight + rfProbs[1] * (1 - lrWeight),
      lrProbs[2] * lrWeight + rfProbs[2] * (1 - lrWeight),
    );
    const calBlend = cal1N2('MACHINE_LEARNING', rawBlend);
    const mlProbs = normalize3Pct(calBlend[0], calBlend[1], calBlend[2]);

    const binL2 = clamp(48 / Math.max(20, trainX.length), 0.45, 2.0);
    const rawO25Ml = trainAndPredictBinaryLogistic(scaledTrain, trainYO25, trainWeights, scaledTarget, binL2);
    const rawBttsMl = trainAndPredictBinaryLogistic(scaledTrain, trainYBtts, trainWeights, scaledTarget, binL2);
    const mlO25 = round1(calBin(calState?.temperaturesO25, 'MACHINE_LEARNING', rawO25Ml) * 100);
    const mlBtts = round1(calBin(calState?.temperaturesBtts, 'MACHINE_LEARNING', rawBttsMl) * 100);

    const mlErrorNote =
      validationStatus === 'SOUS_RÉFÉRENCE'
        ? `Calibration sous la référence naïve (Brier ${valBrier?.toFixed(4)} vs ${valBaselineBrier?.toFixed(4)}, BSS ${valBrierSkillScore !== null ? `${(valBrierSkillScore * 100).toFixed(1)}%` : '—'}).`
        : validationStatus === 'ÉCHANTILLON_INSUFFISANT'
          ? `Validation chronologique trop courte (n=${valSampleCount}/10 requis pour valider la supériorité).`
          : null;

    engineB = {
      id: 'MACHINE_LEARNING',
      code: 'B',
      name: 'Machine Learning (LogReg L2 + Random Forest 41)',
      shortName: 'ML (LR+RF)',
      family: 'APPRENTISSAGE',
      available: true,
      dataAvailabilityStatus: mlAvailabilityStatus,
      unavailableReason: null,
      qualityScore: mlQualityScore,
      independenceFactor: 0.92,
      prob1: mlProbs.p1,
      probX: mlProbs.px,
      prob2: mlProbs.p2,
      sumCheckPct: mlProbs.sum,
      bttsYes: mlBtts,
      over1_5: null,
      over2_5: mlO25,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: `${trainX.length} matchs passés standardisés (11 variables, wEff=${wSumAll.toFixed(1)}) • mix LR ${(lrWeight * 100).toFixed(0)}%/RF ${((1 - lrWeight) * 100).toFixed(0)}%${valBrier !== null ? ` • val. chrono Brier ${valBrier.toFixed(4)} (réf. ${valBaselineBrier?.toFixed(4)}, BSS ${valBrierSkillScore !== null ? `${(valBrierSkillScore * 100).toFixed(1)}%` : '—'}) / LL ${valLogLoss?.toFixed(4)} (n=${valSampleCount}, ${validationStatus})` : ` • ${validationStatus}`} • BTTS & O/U 2.5 ML actifs.`,
      strengths: [
        '11 variables passées pondérées par récence (inclut SOS adversaires, splits terrain, repos, propension buts).',
        validationStatus === 'VALIDÉ_SUPÉRIEUR'
          ? `Validation chronologique interne 80/20 validée au-dessus de la référence naïve (BSS +${((valBrierSkillScore ?? 0) * 100).toFixed(1)}%, n=${valSampleCount}).`
          : 'Score de qualité strictement plafonné tant que la calibration chronologique ne bat pas la référence naïve.',
      ],
      limitations: [
        ...(mlErrorNote ? [mlErrorNote] : []),
        ...(trainX.length < 60 ? [`Échantillon d’entraînement encore modéré (${trainX.length} matchs).`] : ['Limité aux variables officielles football-data.org V4.']),
      ],
      sourceDiagnostic: {
        source: 'Historique officiel football-data.org V4 (validation chrono 80/20)',
        lastFetchedAtUtc: latestHistoryDateUtc,
        dataCount: trainX.length,
        dataUnit: 'matchs entraînement',
        error: mlErrorNote,
        status: mlAvailabilityStatus,
      },
      diagnostics: {
        trainingMatchesCount: trainX.length,
        featuresCount: targetFeat.features.length,
        lrWeightApplied: round2(lrWeight),
        logisticRegression: normalize3Pct(lrProbs[0], lrProbs[1], lrProbs[2]),
        randomForest: normalize3Pct(rfProbs[0], rfProbs[1], rfProbs[2]),
        temperature1N2: calState?.temperatures1N2?.MACHINE_LEARNING ?? 1.0,
        qualityScoreBasis: 'CALIBRATION_CHRONOLOGIQUE_VS_BASELINE',
        chronologicalValidation: {
          sampleCount: valSampleCount,
          brier: valBrier,
          logLoss: valLogLoss,
          baselineBrier: valBaselineBrier,
          baselineLogLoss: valBaselineLogLoss,
          brierSkillScore: valBrierSkillScore,
          logLossDelta: valLogLossDelta,
          lrLogLoss: valLrLogLoss,
          rfLogLoss: valRfLogLoss,
          validationStatus,
        },
      },
    };
  } else {
    engineB = {
      id: 'MACHINE_LEARNING',
      code: 'B',
      name: 'Machine Learning (LogReg L2 + Random Forest 41)',
      shortName: 'ML (LR+RF)',
      family: 'APPRENTISSAGE',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: `Échantillon passé insuffisant (${trainX.length}/${mlMinSamples} matchs exploitables requis pour éviter le surapprentissage).`,
      qualityScore: 0,
      independenceFactor: 0.92,
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: 'Modèle ML volontairement désactivé (données insuffisantes).',
      strengths: [],
      limitations: [`Minimum ${mlMinSamples} matchs passés exploitables requis.`],
      sourceDiagnostic: {
        source: 'Historique officiel football-data.org V4',
        lastFetchedAtUtc: latestHistoryDateUtc,
        dataCount: trainX.length,
        dataUnit: 'matchs exploitables',
        error: `Échantillon insuffisant (${trainX.length}/${mlMinSamples} requis).`,
        status: 'INDISPONIBLE',
      },
      diagnostics: { trainingMatchesCount: trainX.length },
    };
  }

  // ---- MOTEUR C : MODÈLE xG (strictement si source xG réelle fournie — JAMAIS assimilé aux buts) ----
  const xg = params.realXg;
  const hasValidXg =
    Boolean(xg) &&
    Number.isFinite(xg!.homeXgFor) &&
    Number.isFinite(xg!.homeXgAgainst) &&
    Number.isFinite(xg!.awayXgFor) &&
    Number.isFinite(xg!.awayXgAgainst) &&
    xg!.homeXgFor >= 0 &&
    xg!.homeXgAgainst >= 0 &&
    xg!.awayXgFor >= 0 &&
    xg!.awayXgAgainst >= 0;

  let engineC: EnginePredictionCard;
  if (hasValidXg && xg) {
    const sampleXg = Math.max(1, xg.matchesSample ?? 8);
    const shrinkXg = sampleXg / (sampleXg + 6);
    const rawLamH = ((xg.homeXgFor + xg.awayXgAgainst) / 2) * 1.07;
    const rawLamA = ((xg.awayXgFor + xg.homeXgAgainst) / 2) * 0.93;
    const xLamH = clamp(rawLamH * shrinkXg + leagueProfile.avgHomeGoals * (1 - shrinkXg), 0.25, 4.8);
    const xLamA = clamp(rawLamA * shrinkXg + leagueProfile.avgAwayGoals * (1 - shrinkXg), 0.20, 4.2);
    const xgDc = computeDixonColesDistribution(xLamH, xLamA, adaptedDc.rho, 13);
    const calXg = cal1N2('XG_MODEL', normalize3Unit(xgDc.p1, xgDc.px, xgDc.p2));
    const xgProbs = normalize3Pct(calXg[0], calXg[1], calXg[2]);

    engineC = {
      id: 'XG_MODEL',
      code: 'C',
      name: 'Modèle Expected Goals (xG réel)',
      shortName: 'xG Réel',
      family: 'QUALITÉ_OCCASIONS',
      available: true,
      dataAvailabilityStatus: sampleXg >= 8 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: Math.min(92, Math.round(58 + Math.min(20, sampleXg) * 1.6)),
      independenceFactor: 0.95,
      prob1: xgProbs.p1,
      probX: xgProbs.px,
      prob2: xgProbs.p2,
      sumCheckPct: xgProbs.sum,
      bttsYes: xgDc.bttsPct,
      over1_5: xgDc.overUnderLines.find((l) => l.line === 1.5)?.overPct ?? null,
      over2_5: xgDc.overUnderLines.find((l) => l.line === 2.5)?.overPct ?? null,
      over3_5: xgDc.overUnderLines.find((l) => l.line === 3.5)?.overPct ?? null,
      expectedGoalsHome: round2(xLamH),
      expectedGoalsAway: round2(xLamA),
      top10Scores: xgDc.top10Scores.map((s) => ({
        score: `${s.home} - ${s.away}`,
        home: s.home,
        away: s.away,
        probabilityPct: round2(s.prob * 100),
      })),
      summaryNote: `xG réel (${xg.source || 'source vérifiée'}, n=${sampleXg}) • λxG=${xLamH.toFixed(2)}/${xLamA.toFixed(2)} (shrinkage ${(shrinkXg * 100).toFixed(0)}%).`,
      strengths: ['Mesure la qualité réelle des occasions (réduit le bruit de finition).', 'Régularisé vers la ligue selon la taille d’échantillon xG.'],
      limitations: ['Dépend de la fiabilité et de l’actualisation du fournisseur xG saisi.'],
      sourceDiagnostic: {
        source: xg.source || 'API-Football v3 (expected_goals)',
        lastFetchedAtUtc: srcMeta.xgFetchedAtUtc ?? null,
        dataCount: sampleXg,
        dataUnit: 'matchs xG',
        error: null,
        status: sampleXg >= 8 ? 'DISPONIBLE' : 'PARTIEL',
      },
      diagnostics: { source: xg.source || 'Saisie vérifiée', matchesSample: sampleXg, shrinkageApplied: round2(shrinkXg) },
    };
  } else {
    engineC = {
      id: 'XG_MODEL',
      code: 'C',
      name: 'Modèle Expected Goals (xG réel)',
      shortName: 'xG Réel',
      family: 'QUALITÉ_OCCASIONS',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason:
        srcMeta.xgError ||
        'DONNÉES INDISPONIBLES : football-data.org V4 ne fournit pas les Expected Goals (xG). Les buts réels ne sont jamais assimilés à des xG.',
      qualityScore: 0,
      independenceFactor: 0.95,
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: 'Non calculé — aucune donnée xG réelle fournie.',
      strengths: [],
      limitations: ['Fournir des xG officiels (Opta, Understat, FBref, API-Football) pour activer ce moteur.'],
      sourceDiagnostic: {
        source: 'API-Football v3 (expected_goals)',
        lastFetchedAtUtc: srcMeta.xgFetchedAtUtc ?? null,
        dataCount: srcMeta.xgMatchesCount ?? 0,
        dataUnit: 'matchs xG',
        error:
          srcMeta.xgError ||
          'Source xG réelle indisponible (clé absente ou compte refusé).',
        status: 'INDISPONIBLE',
      },
      diagnostics: { realXgProvided: false },
    };
  }

  // ---- MOTEUR D : SIMULATION MONTE-CARLO (plancher strict 10 000 tirages pour analyse de match ; mode backtest batch CPU-safe via flag interne) ----
  const nSims = Math.max(
    params.seedOverride !== undefined ? 1000 : 10000,
    Math.min(25000, Math.floor(params.monteCarloSims ?? 10000)),
  );
  let engineD: EnginePredictionCard;
  if (poissonHasEnough) {
    const rng = createSeededRng(baseSeed);
    // Surdispersion calibrée empiriquement depuis la variance réelle des buts de chaque équipe
    const sigmaFromVar = (v: number | null, mean: number) => {
      if (v === null || mean <= 0.1) return 0.06;
      const excessVar = Math.max(0, v - mean);
      return clamp(Math.sqrt(excessVar / (mean * mean + 0.3)), 0.04, 0.22);
    };
    const sigmaH = sigmaFromVar(targetFeat.homeGoalsVar, adaptedLamH);
    const sigmaA = sigmaFromVar(targetFeat.awayGoalsVar, adaptedLamA);
    const rho = adaptedDc.rho;
    const dcTau = (h: number, a: number) => {
      if (h === 0 && a === 0) return clamp(1 - adaptedLamH * adaptedLamA * rho, 0.65, 1.35);
      if (h === 0 && a === 1) return clamp(1 + adaptedLamH * rho, 0.65, 1.35);
      if (h === 1 && a === 0) return clamp(1 + adaptedLamA * rho, 0.65, 1.35);
      if (h === 1 && a === 1) return clamp(1 - rho, 0.65, 1.35);
      return 1.0;
    };

    let w1 = 0;
    let wx = 0;
    let w2 = 0;
    let bttsCnt = 0;
    let o15 = 0;
    let o25 = 0;
    let o35 = 0;
    let gH = 0;
    let gA = 0;
    let wTot = 0;
    const scoreWeights = new Map<string, { home: number; away: number; weight: number }>();

    const pairs = Math.ceil(nSims / 2);
    for (let s = 0; s < pairs; s++) {
      const zH = sampleStandardNormal(rng);
      const zA = sampleStandardNormal(rng);
      // Variables antithétiques (+z et -z) pour réduire la variance Monte-Carlo
      for (const sign of [1, -1]) {
        const multH = Math.exp(sign * zH * sigmaH - 0.5 * sigmaH * sigmaH);
        const multA = Math.exp(sign * zA * sigmaA - 0.5 * sigmaA * sigmaA);
        const h = samplePoisson(adaptedLamH * multH, rng);
        const a = samplePoisson(adaptedLamA * multA, rng);
        const wt = dcTau(h, a);
        wTot += wt;
        gH += h * wt;
        gA += a * wt;
        if (h > a) w1 += wt;
        else if (h === a) wx += wt;
        else w2 += wt;
        if (h > 0 && a > 0) bttsCnt += wt;
        const tot = h + a;
        if (tot >= 2) o15 += wt;
        if (tot >= 3) o25 += wt;
        if (tot >= 4) o35 += wt;
        const key = `${h} - ${a}`;
        const existing = scoreWeights.get(key);
        if (existing) existing.weight += wt;
        else scoreWeights.set(key, { home: h, away: a, weight: wt });
      }
    }

    const calMc = cal1N2('MONTE_CARLO', normalize3Unit(w1, wx, w2));
    const mcProbs = normalize3Pct(calMc[0], calMc[1], calMc[2]);
    const mcBtts = round1(calBin(calState?.temperaturesBtts, 'MONTE_CARLO', bttsCnt / Math.max(1e-6, wTot)) * 100);
    const mcO25 = round1(calBin(calState?.temperaturesO25, 'MONTE_CARLO', o25 / Math.max(1e-6, wTot)) * 100);
    const top10Mc: ExactScoreEntry[] = Array.from(scoreWeights.entries())
      .sort((a, b) => b[1].weight - a[1].weight)
      .slice(0, 10)
      .map(([score, info]) => ({
        score,
        home: info.home,
        away: info.away,
        probabilityPct: round2((info.weight / Math.max(1e-6, wTot)) * 100),
      }));
    const sePct = round2(Math.sqrt((0.5 * 0.5) / nSims) * 100);
    const ci95Pct = round2(1.96 * Math.sqrt((0.5 * 0.5) / nSims) * 100);

    engineD = {
      id: 'MONTE_CARLO',
      code: 'D',
      name: 'Simulation Monte-Carlo (Surdispersion + Antithétique)',
      shortName: 'Monte-Carlo',
      family: 'SIMULATION',
      available: true,
      dataAvailabilityStatus:
        v2.homeExtended.matchesCount10 >= 5 && v2.awayExtended.matchesCount10 >= 5 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: Math.max(
        30,
        Math.min(89, Math.round(38 + Math.min(10, v2.homeExtended.matchesCount10) * 2.5 + Math.min(10, v2.awayExtended.matchesCount10) * 2.5 - freshnessPenalty * 0.5)),
      ),
      independenceFactor: 0.42, // fortement corrélé à Poisson-DC -> pondération réduite contre le double-comptage
      prob1: mcProbs.p1,
      probX: mcProbs.px,
      prob2: mcProbs.p2,
      sumCheckPct: mcProbs.sum,
      bttsYes: mcBtts,
      over1_5: round1((o15 / Math.max(1e-6, wTot)) * 100),
      over2_5: mcO25,
      over3_5: round1((o35 / Math.max(1e-6, wTot)) * 100),
      expectedGoalsHome: round2(gH / Math.max(1e-6, wTot)),
      expectedGoalsAway: round2(gA / Math.max(1e-6, wTot)),
      top10Scores: top10Mc,
      summaryNote: `${(pairs * 2).toLocaleString('fr-FR')} tirages antithétiques • σ=${sigmaH.toFixed(2)}/${sigmaA.toFixed(2)} • ρ=${rho} • IC95% ±${ci95Pct}%.`,
      strengths: ['Variables antithétiques + surdispersion log-normale calibrée sur la variance réelle.', 'Couplage Dixon-Coles exact sur petits scores (0-0, 1-0, 0-1, 1-1).'],
      limitations: ['Partage les taux λ avec Poisson-DC (poids d’indépendance plafonné à 42% contre double-comptage).'],
      sourceDiagnostic: {
        source: 'Simulation Monte-Carlo antithétique (paramètres Poisson-DC)',
        lastFetchedAtUtc: latestHistoryDateUtc,
        dataCount: pairs * 2,
        dataUnit: 'tirages simulés',
        error: null,
        status:
          v2.homeExtended.matchesCount10 >= 5 && v2.awayExtended.matchesCount10 >= 5 ? 'DISPONIBLE' : 'PARTIEL',
      },
      diagnostics: {
        simulationsCount: pairs * 2,
        seedUsed: baseSeed,
        sigmaHome: round4(sigmaH),
        sigmaAway: round4(sigmaA),
        maxStdErrorPct: sePct,
        ci95HalfWidthPct: ci95Pct,
      },
    };
  } else {
    engineD = {
      id: 'MONTE_CARLO',
      code: 'D',
      name: 'Simulation Monte-Carlo (Surdispersion + Antithétique)',
      shortName: 'Monte-Carlo',
      family: 'SIMULATION',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: 'Historique officiel insuffisant pour paramétrer Monte-Carlo.',
      qualityScore: 0,
      independenceFactor: 0.42,
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: 'Simulations non lancées faute de taux offensifs/défensifs vérifiés.',
      strengths: [],
      limitations: ['Minimum 2 matchs terminés par équipe requis.'],
      sourceDiagnostic: {
        source: 'Simulation Monte-Carlo antithétique',
        lastFetchedAtUtc: latestHistoryDateUtc,
        dataCount: 0,
        dataUnit: 'tirages simulés',
        error: 'Historique insuffisant pour paramétrer les taux λ.',
        status: 'INDISPONIBLE',
      },
      diagnostics: { seedUsed: baseSeed },
    };
  }

  // ---- MOTEUR E : ELO DYNAMIQUE + BRADLEY-TERRY-DAVIDSON (véritable alternative indépendante à Poisson !) ----
  const eloMap = computeChronologicalEloMap(strictHistory, safeRefMs, leagueProfile.homeAdvEloPts);
  const kOf = (id: number | null, nm: string) => (id !== null ? `id:${id}` : `nm:${nm.trim().toLowerCase()}`);
  const hEloEntry = eloMap.get(kOf(homeId, homeName));
  const aEloEntry = eloMap.get(kOf(awayId, awayName));
  const eloHasData = Boolean(hEloEntry && aEloEntry && hEloEntry.matches >= 2 && aEloEntry.matches >= 2);

  let engineE: EnginePredictionCard;
  if (eloHasData && hEloEntry && aEloEntry) {
    const restAdjPts = targetFeat.valid ? targetFeat.features[6] * 18 : 0;
    const momentumAdjPts = clamp((hEloEntry.momentum5 - aEloEntry.momentum5) * 0.16, -22, 22);
    const eloDiff = hEloEntry.elo + leagueProfile.homeAdvEloPts + restAdjPts + momentumAdjPts - aEloEntry.elo;
    // Modèle Bradley-Terry-Davidson avec ν appris sur le taux réel de nuls de la compétition
    const alpha = Math.pow(10, clamp(eloDiff, -450, 450) / 400);
    const beta = 1;
    const nu = leagueProfile.davidsonNu;
    const drawTerm = nu * Math.sqrt(alpha * beta);
    const rawEloUnit = normalize3Unit(alpha, drawTerm, beta);
    const calEloUnit = cal1N2('TACTICAL_ANALYSIS', rawEloUnit);
    const eloProbs = normalize3Pct(calEloUnit[0], calEloUnit[1], calEloUnit[2]);

    engineE = {
      id: 'TACTICAL_ANALYSIS',
      code: 'E',
      name: 'Elo Dynamique & Forme Tactique (Davidson)',
      shortName: 'Elo/Tactique',
      family: 'TACTIQUE',
      available: true,
      dataAvailabilityStatus: 'PARTIEL', // toujours PARTIEL sans possession/compositions/pressing
      unavailableReason: null,
      qualityScore: Math.max(
        30,
        Math.min(
          82,
          Math.round(38 + Math.min(8, hEloEntry.matches) * 2.5 + Math.min(8, aEloEntry.matches) * 2.5 - freshnessPenalty * 0.5),
        ),
      ),
      independenceFactor: 0.85, // vraie indépendance structurelle (système Elo vs moyennes de buts Poisson !)
      prob1: eloProbs.p1,
      probX: eloProbs.px,
      prob2: eloProbs.p2,
      sumCheckPct: eloProbs.sum,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: `Elo ${Math.round(hEloEntry.elo)} vs ${Math.round(aEloEntry.elo)} (+${leagueProfile.homeAdvEloPts} dom, mom ${momentumAdjPts >= 0 ? '+' : ''}${momentumAdjPts.toFixed(0)}) • ν=${nu.toFixed(2)} • repos ${targetFeat.homeRestDays ?? 'N/D'}j/${targetFeat.awayRestDays ?? 'N/D'}j.`,
      strengths: [
        'Classement Elo chronologique pondéré par marge de buts + dynamique 5 derniers matchs (structurellement distinct de Poisson).',
        `Taux de nul Davidson calibré empiriquement sur ${leagueProfile.competitionCode}.`,
      ],
      limitations: ['DONNÉES INDISPONIBLES : possession, pressing, tirs, compositions officielles et blessures.'],
      sourceDiagnostic: {
        source: 'football-data.org v4 (Elo chronologique + Davidson)',
        lastFetchedAtUtc: latestHistoryDateUtc,
        dataCount: hEloEntry.matches + aEloEntry.matches,
        dataUnit: 'matchs Elo (Dom+Ext)',
        error: 'Données tactiques avancées absentes (possession, pressing, compositions).',
        status: 'PARTIEL',
      },
      diagnostics: {
        homeElo: round1(hEloEntry.elo),
        awayElo: round1(aEloEntry.elo),
        homeEloMomentum5: round1(hEloEntry.momentum5),
        awayEloMomentum5: round1(aEloEntry.momentum5),
        momentumAdjPts: round1(momentumAdjPts),
        eloDiffEffective: round1(eloDiff),
        homeAdvEloPts: leagueProfile.homeAdvEloPts,
        davidsonNu: nu,
        homeRestDays: targetFeat.homeRestDays,
        awayRestDays: targetFeat.awayRestDays,
        possessionAvailable: false,
        lineupsAvailable: false,
      },
    };
  } else {
    engineE = {
      id: 'TACTICAL_ANALYSIS',
      code: 'E',
      name: 'Elo Dynamique & Forme Tactique (Davidson)',
      shortName: 'Elo/Tactique',
      family: 'TACTIQUE',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: 'Données récentes insuffisantes pour estimer un classement Elo fiable (min. 2 matchs/équipe).',
      qualityScore: 0,
      independenceFactor: 0.85,
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: 'Rating Elo non calculable (historique insuffisant).',
      strengths: [],
      limitations: ['Possession, tirs et compositions absents du flux gratuit.'],
      sourceDiagnostic: {
        source: 'football-data.org v4 (Elo chronologique + Davidson)',
        lastFetchedAtUtc: latestHistoryDateUtc,
        dataCount: (hEloEntry?.matches ?? 0) + (aEloEntry?.matches ?? 0),
        dataUnit: 'matchs Elo (Dom+Ext)',
        error: 'Minimum 2 matchs/équipe requis pour calculer un Elo.',
        status: 'INDISPONIBLE',
      },
      diagnostics: {},
    };
  }

  // ---- MOTEUR F : HISTORIQUE H2H OFFICIEL (fusion historique + endpoint officiel /head2head sans doublons ni fuite future) ----
  const h2hPool =
    Array.isArray(params.officialH2hMatches) && params.officialH2hMatches.length > 0
      ? filterStrictFinishedMatches([...params.finishedHistory, ...params.officialH2hMatches], safeRefMs)
      : strictHistory;
  const h2hSeen = new Set<string>();
  const h2hMutual = h2hPool
    .filter((m) => {
      const hMatchA = (homeId !== null && m.homeTeamId === homeId) || m.homeTeamName.toLowerCase() === homeName.toLowerCase();
      const aMatchB = (awayId !== null && m.awayTeamId === awayId) || m.awayTeamName.toLowerCase() === awayName.toLowerCase();
      const hMatchB = (awayId !== null && m.homeTeamId === awayId) || m.homeTeamName.toLowerCase() === awayName.toLowerCase();
      const aMatchA = (homeId !== null && m.awayTeamId === homeId) || m.awayTeamName.toLowerCase() === homeName.toLowerCase();
      if (!((hMatchA && aMatchB) || (hMatchB && aMatchA))) return false;
      const key = `${String(m.utcDate || '').slice(0, 10)}|${m.homeTeamName.toLowerCase()}|${m.awayTeamName.toLowerCase()}|${m.ftHome}-${m.ftAway}`;
      if (h2hSeen.has(key)) return false;
      h2hSeen.add(key);
      return true;
    })
    .slice(0, 10);
  const h2hSourceLabel = params.h2hSourceLabel || 'Historique officiel football-data.org V4';

  const h2hRecords = h2hMutual.map((m) => {
    const ageDays = Math.max(0, (safeRefMs - m.tsMs) / 86_400_000);
    const weight = round2(Math.exp((-Math.LN2 * ageDays) / 365));
    return {
      utcDate: m.utcDate,
      competition: m.competitionName || m.competitionCode || 'Officiel',
      homeTeam: m.homeTeamName,
      awayTeam: m.awayTeamName,
      score: `${m.ftHome}-${m.ftAway}`,
      weight,
    };
  });

  let engineF: EnginePredictionCard;
  if (h2hMutual.length >= 2) {
    // Prior Dirichlet hiérarchique ancré aux taux réels de la ligue (force = 3.5)
    const priorStr = 3.5;
    let wHome = leagueProfile.homeWinRate * priorStr;
    let wDraw = leagueProfile.drawRate * priorStr;
    let wAway = leagueProfile.awayWinRate * priorStr;
    let wBtts = leagueProfile.bttsRate * 2.0;
    let wO25 = leagueProfile.over25Rate * 2.0;
    let wTot = 2.0;
    let rawHomeWins = 0;
    let rawDraws = 0;
    let rawAwayWins = 0;
    let rawGoalsSum = 0;
    for (let i = 0; i < h2hMutual.length; i++) {
      const m = h2hMutual[i];
      const isSameOrient =
        (homeId !== null && m.homeTeamId === homeId) || m.homeTeamName.toLowerCase() === homeName.toLowerCase();
      const wt = h2hRecords[i].weight * (isSameOrient ? 1.18 : 0.92);
      const gh = isSameOrient ? m.ftHome : m.ftAway;
      const ga = isSameOrient ? m.ftAway : m.ftHome;
      rawGoalsSum += gh + ga;
      if (gh > ga) {
        wHome += wt;
        rawHomeWins++;
      } else if (gh === ga) {
        wDraw += wt;
        rawDraws++;
      } else {
        wAway += wt;
        rawAwayWins++;
      }
      if (gh > 0 && ga > 0) wBtts += wt;
      if (gh + ga >= 3) wO25 += wt;
      wTot += wt;
    }
    const avgGoalsH2h = round2(rawGoalsSum / h2hMutual.length);
    const calH2h = cal1N2('H2H_HISTORY', normalize3Unit(wHome, wDraw, wAway));
    const h2hProbs = normalize3Pct(calH2h[0], calH2h[1], calH2h[2]);
    engineF = {
      id: 'H2H_HISTORY',
      code: 'F',
      name: 'Historique Confrontations Directes (H2H Bayesien)',
      shortName: 'H2H Réel',
      family: 'HISTORIQUE',
      available: true,
      dataAvailabilityStatus: h2hMutual.length >= 4 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: Math.min(80, 32 + h2hMutual.length * 9),
      independenceFactor: 0.80,
      prob1: h2hProbs.p1,
      probX: h2hProbs.px,
      prob2: h2hProbs.p2,
      sumCheckPct: h2hProbs.sum,
      bttsYes: round1((wBtts / wTot) * 100),
      over1_5: null,
      over2_5: round1((wO25 / wTot) * 100),
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: `${h2hMutual.length} duel(s) officiel(s) (${rawHomeWins}V/${rawDraws}N/${rawAwayWins}D • moy. ${avgGoalsH2h} buts • ${h2hSourceLabel}) • prior Dirichlet ${leagueProfile.competitionCode}.`,
      strengths: ['Capture les dynamiques stylistiques spécifiques entre les deux clubs.', 'Ancré au prior réel de la compétition pour éviter les extrêmes 100%/0%.'],
      limitations: [h2hMutual.length < 4 ? 'Échantillon H2H restreint — fort lissage bayésien appliqué.' : 'Les effectifs évoluent entre saisons.'],
      sourceDiagnostic: {
        source: h2hSourceLabel,
        lastFetchedAtUtc: srcMeta.h2hFetchedAtUtc ?? h2hMutual[0]?.utcDate ?? null,
        dataCount: h2hMutual.length,
        dataUnit: 'duels officiels H2H',
        error: srcMeta.h2hError ?? null,
        status: h2hMutual.length >= 4 ? 'DISPONIBLE' : 'PARTIEL',
      },
      diagnostics: {
        matchesCount: h2hMutual.length,
        rawHomeWins,
        rawDraws,
        rawAwayWins,
        avgTotalGoals: avgGoalsH2h,
        priorStrength: priorStr,
        source: h2hSourceLabel,
      },
    };
  } else {
    engineF = {
      id: 'H2H_HISTORY',
      code: 'F',
      name: 'Historique Confrontations Directes (H2H Bayesien)',
      shortName: 'H2H Réel',
      family: 'HISTORIQUE',
      available: false,
      dataAvailabilityStatus: h2hMutual.length === 1 ? 'PARTIEL' : 'INDISPONIBLE',
      unavailableReason:
        h2hMutual.length === 1
          ? '1 seule confrontation directe trouvée (insuffisant ; min. 2 matchs officiels).'
          : srcMeta.h2hError || 'Aucune confrontation directe officielle disponible dans l’historique chargé.',
      qualityScore: 0,
      independenceFactor: 0.80,
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: h2hMutual.length === 1 ? '1 seul duel H2H affiché à titre informatif.' : 'DONNÉES INDISPONIBLES — aucun duel H2H récent.',
      strengths: [],
      limitations: ['Minimum 2 duels officiels requis pour une estimation H2H.'],
      sourceDiagnostic: {
        source: h2hSourceLabel,
        lastFetchedAtUtc: srcMeta.h2hFetchedAtUtc ?? h2hMutual[0]?.utcDate ?? null,
        dataCount: h2hMutual.length,
        dataUnit: 'duels officiels H2H',
        error:
          h2hMutual.length === 1
            ? '1 seul duel trouvé (minimum 2 requis).'
            : srcMeta.h2hError || 'Aucune confrontation officielle disponible.',
        status: h2hMutual.length === 1 ? 'PARTIEL' : 'INDISPONIBLE',
      },
      diagnostics: { matchesCount: h2hMutual.length },
    };
  }

  // ---- MOTEUR G : ANALYSE DES COTES (Méthode Puissance anti-biais favori-outsider) ----
  const odds = params.realOdds;
  const hasValidOdds =
    Boolean(odds) &&
    Number.isFinite(odds!.odd1) &&
    Number.isFinite(odds!.oddX) &&
    Number.isFinite(odds!.odd2) &&
    odds!.odd1 > 1.01 &&
    odds!.oddX > 1.01 &&
    odds!.odd2 > 1.01;

  let engineG: EnginePredictionCard;
  if (hasValidOdds && odds) {
    const dm = deMarginPowerMethod(odds.odd1, odds.oddX, odds.odd2);
    const fair = dm.fair;
    const edge1 = engineA.prob1 !== null ? round1(engineA.prob1 - fair.p1) : null;
    const edgeX = engineA.probX !== null ? round1(engineA.probX - fair.px) : null;
    const edge2 = engineA.prob2 !== null ? round1(engineA.prob2 - fair.p2) : null;

    const oddsCapturedMs = odds.capturedAtUtc ? new Date(odds.capturedAtUtc).getTime() : NaN;
    const oddsIsStale = Number.isFinite(oddsCapturedMs) && Date.now() - oddsCapturedMs > 24 * 3_600_000;
    const oddsStatus: LabAvailability = oddsIsStale ? 'PARTIEL' : 'DISPONIBLE';
    engineG = {
      id: 'MARKET_ODDS',
      code: 'G',
      name: 'Analyse des Cotes (Méthode Puissance Sans Marge)',
      shortName: 'Cotes Marché',
      family: 'MARCHÉ',
      available: true,
      dataAvailabilityStatus: oddsStatus,
      unavailableReason: null,
      qualityScore: dm.overroundPct >= 0 && dm.overroundPct <= 12 ? (oddsIsStale ? 78 : 91) : 74,
      independenceFactor: 1.0,
      prob1: fair.p1,
      probX: fair.px,
      prob2: fair.p2,
      sumCheckPct: fair.sum,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: `Cotes ${odds.bookmaker ? `(${odds.bookmaker}) ` : ''}: ${odds.odd1.toFixed(2)}/${odds.oddX.toFixed(2)}/${odds.odd2.toFixed(2)} • marge ${dm.overroundPct.toFixed(2)}% • puissance k=${dm.exponentK}.`,
      strengths: ['Corrige le biais favori-outsider (méthode Puissance supérieure au simple prorata).', 'Totalement indépendant des calculs internes.'],
      limitations: [oddsIsStale ? 'Cotes âgées de plus de 24h (classées PARTIEL).' : 'Dépend de l’horodatage réel des cotes fournies.'],
      sourceDiagnostic: {
        source: odds.bookmaker || 'The Odds API v4',
        lastFetchedAtUtc: srcMeta.oddsFetchedAtUtc ?? odds.capturedAtUtc ?? null,
        dataCount: srcMeta.oddsBookmakersCount ?? 1,
        dataUnit: 'bookmaker(s)',
        error: oddsIsStale ? 'Cotes horodatées à plus de 24h.' : null,
        status: oddsStatus,
      },
      diagnostics: {
        bookmaker: odds.bookmaker || 'Saisie vérifiée',
        capturedAtUtc: odds.capturedAtUtc || null,
        rawOdds: { odd1: odds.odd1, oddX: odds.oddX, odd2: odds.odd2 },
        overroundMarginPct: dm.overroundPct,
        powerExponentK: dm.exponentK,
        proportionalBaseline: dm.proportional,
        modelEdgeVsMarketPct: { e1: edge1, eX: edgeX, e2: edge2 },
      },
    };
  } else {
    engineG = {
      id: 'MARKET_ODDS',
      code: 'G',
      name: 'Analyse des Cotes (Méthode Puissance Sans Marge)',
      shortName: 'Cotes Marché',
      family: 'MARCHÉ',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason:
        srcMeta.oddsError ||
        'DONNÉES INDISPONIBLES : aucune cote bookmaker réelle fournie (zéro cote inventée).',
      qualityScore: 0,
      independenceFactor: 1.0,
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: 'Non calculé — fournissez de vraies cotes 1/N/2 pour activer ce moteur.',
      strengths: [],
      limitations: ['Requiert des cotes décimales réelles (> 1.01) ou THE_ODDS_API_KEY côté serveur.'],
      sourceDiagnostic: {
        source: 'The Odds API v4 (h2h 1N2)',
        lastFetchedAtUtc: srcMeta.oddsFetchedAtUtc ?? null,
        dataCount: 0,
        dataUnit: 'bookmaker(s)',
        error:
          srcMeta.oddsError ||
          'Clé THE_ODDS_API_KEY absente ou aucune cote réelle retournée.',
        status: 'INDISPONIBLE',
      },
      diagnostics: { realOddsProvided: false },
    };
  }

  const engines = [engineA, engineB, engineC, engineD, engineE, engineF, engineG];
  const comparator = compareSevenEngines(engines);
  const combinedReport = buildCombinedLabReport(engines, comparator, v2, calState, adaptedDc);

  return {
    status: 'OK',
    generatedAtUtc: new Date().toISOString(),
    match: {
      id: params.match.id ?? null,
      utcDate: params.match.utcDate ?? null,
      competitionCode: compCode || null,
      competitionName: params.match.competition?.name ?? null,
      homeTeamName: homeName,
      awayTeamName: awayName,
      homeTeamId: homeId,
      awayTeamId: awayId,
    },
    engines,
    comparator,
    combinedReport,
    handicapAnalysis: v2.handicapAnalysis,
    h2hRecords,
    disclaimer:
      'Analyse probabiliste multi-moteurs basée exclusivement sur des données officielles réelles. Aucune garantie de résultat sportif. DRABO73 — LA CONFIANCE RESTE.',
  };
}

function favoriteOf(p1: number, px: number, p2: number): '1' | 'N' | '2' {
  if (p1 >= px && p1 >= p2) return '1';
  if (p2 >= px && p2 >= p1) return '2';
  return 'N';
}

function explainCorePairDivergence(
  a: EnginePredictionCard,
  b: EnginePredictionCard,
  sameFav: boolean,
  maxDelta: number,
): string {
  const pairSet = new Set([a.id, b.id]);
  const base =
    pairSet.has('POISSON_DIXON_COLES') && pairSet.has('MONTE_CARLO')
      ? 'Mêmes taux λ de buts, écart lié à la surdispersion log-normale et au bruit d’échantillonnage antithétique.'
      : pairSet.has('POISSON_DIXON_COLES') && pairSet.has('TACTICAL_ANALYSIS')
        ? 'Poisson raisonne en moyennes de buts récentes ; Elo/Davidson réagit aux victoires/défaites cumulées, au momentum 5 matchs et aux jours de repos.'
        : pairSet.has('MACHINE_LEARNING') && pairSet.has('TACTICAL_ANALYSIS')
          ? 'Le ML combine 11 variables normalisées (force des adversaires, splits terrain, propension buts) ; Elo dépend uniquement de l’historique de résultats et du repos.'
          : pairSet.has('POISSON_DIXON_COLES') && pairSet.has('MACHINE_LEARNING')
            ? 'Poisson modélise une grille bivariée de scores ; le ML pondère 11 signaux statistiques hors hypothèse Poisson.'
            : pairSet.has('MONTE_CARLO') && pairSet.has('TACTICAL_ANALYSIS')
              ? 'Monte-Carlo simule des scores sur λ (surdispersés) ; Elo mesure la force relative cumulée sans distribuer de buts.'
              : 'Divergence issue de familles mathématiques et pondérations différentes.';
  if (!sameFav) {
    return `Opposition directe sur le favori (${a.shortName} vs ${b.shortName}, Δ max ${maxDelta.toFixed(1)} pts) : ${base}`;
  }
  return maxDelta >= 8
    ? `Même favori mais amplitude divergente (Δ max ${maxDelta.toFixed(1)} pts) : ${base}`
    : `Approches globalement alignées (Δ max ${maxDelta.toFixed(1)} pts).`;
}

/**
 * Comparateur indépendant avec séparation stricte :
 * - Consensus principal & votes : UNIQUEMENT moteurs DISPONIBLES.
 * - Signaux complémentaires : moteurs PARTIELS affichés séparément.
 * - Analyse paire-à-paire précise : Poisson (A), ML (B), Monte-Carlo (D), Elo (E).
 */
export function compareSevenEngines(engines: EnginePredictionCard[]): LabComparatorSummary {
  const statusCounts = {
    disponible: engines.filter((e) => e.dataAvailabilityStatus === 'DISPONIBLE').length,
    partial: engines.filter((e) => e.dataAvailabilityStatus === 'PARTIEL').length,
    unavailable: engines.filter((e) => e.dataAvailabilityStatus === 'INDISPONIBLE').length,
  };
  const completeEngines = engines.filter(
    (e) =>
      e.available &&
      e.dataAvailabilityStatus === 'DISPONIBLE' &&
      e.prob1 !== null &&
      e.probX !== null &&
      e.prob2 !== null,
  );
  const partialProbEngines = engines.filter(
    (e) =>
      e.available &&
      e.dataAvailabilityStatus === 'PARTIEL' &&
      e.prob1 !== null &&
      e.probX !== null &&
      e.prob2 !== null,
  );
  const fullyAvailableEnginesCount = completeEngines.length;
  const partialEnginesCount = partialProbEngines.length;
  const unavailableEngines = engines
    .filter((e) => !e.available || e.prob1 === null || e.probX === null || e.prob2 === null)
    .map((e) => ({
      code: e.code,
      id: e.id,
      name: e.shortName,
      reason: e.unavailableReason || 'Source réelle indisponible (exclu du vote).',
    }));

  const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const spread = (arr: number[]) => Math.max(...arr) - Math.min(...arr);
  const stdDev = (arr: number[]) => {
    const m = mean(arr);
    return Math.sqrt(arr.reduce((a, b) => a + (b - m) ** 2, 0) / arr.length);
  };

  // Signaux complémentaires PARTIELS (calculés séparément, JAMAIS ajoutés au vote principal)
  const partialVotes = { home: 0, draw: 0, away: 0 };
  const partialSignals: PartialSignalEntry[] = partialProbEngines.map((e) => {
    const fav = favoriteOf(e.prob1!, e.probX!, e.prob2!);
    if (fav === '1') partialVotes.home++;
    else if (fav === '2') partialVotes.away++;
    else partialVotes.draw++;
    return {
      code: e.code,
      id: e.id,
      name: e.name,
      shortName: e.shortName,
      status: 'PARTIEL' as const,
      prob1: e.prob1,
      probX: e.probX,
      prob2: e.prob2,
      favorite: fav,
      reason: e.sourceDiagnostic?.error || e.limitations[0] || 'Données partielles (hors consensus principal).',
    };
  });
  const partialMean1 = partialProbEngines.length > 0 ? round1(mean(partialProbEngines.map((e) => e.prob1!))) : null;
  const partialMeanX = partialProbEngines.length > 0 ? round1(mean(partialProbEngines.map((e) => e.probX!))) : null;
  const partialMean2 = partialProbEngines.length > 0 ? round1(mean(partialProbEngines.map((e) => e.prob2!))) : null;

  // Analyse paire-à-paire précise entre les 4 moteurs cœur : Poisson (A), ML (B), Monte-Carlo (D), Elo (E)
  const coreIds: LabEngineId[] = ['POISSON_DIXON_COLES', 'MACHINE_LEARNING', 'MONTE_CARLO', 'TACTICAL_ANALYSIS'];
  const coreActive = coreIds
    .map((id) => engines.find((e) => e.id === id))
    .filter((e): e is EnginePredictionCard => Boolean(e && e.available && e.prob1 !== null && e.probX !== null && e.prob2 !== null));
  const coreEngineDivergences: CoreEngineDivergencePair[] = [];
  for (let i = 0; i < coreActive.length; i++) {
    for (let j = i + 1; j < coreActive.length; j++) {
      const a = coreActive[i];
      const b = coreActive[j];
      const d1 = round1(Math.abs(a.prob1! - b.prob1!));
      const dx = round1(Math.abs(a.probX! - b.probX!));
      const d2 = round1(Math.abs(a.prob2! - b.prob2!));
      const maxD = Math.max(d1, dx, d2);
      const favA = favoriteOf(a.prob1!, a.probX!, a.prob2!);
      const favB = favoriteOf(b.prob1!, b.probX!, b.prob2!);
      const sameFav = favA === favB;
      const pairJsd = computeJensenShannonDivergence([
        normalize3Unit(a.prob1!, a.probX!, a.prob2!),
        normalize3Unit(b.prob1!, b.probX!, b.prob2!),
      ]);
      const severity: CoreEngineDivergencePair['severity'] = !sameFav
        ? 'OPPOSÉ'
        : maxD >= 12 || pairJsd >= 0.03
          ? 'DIVERGENT'
          : maxD >= 6 || pairJsd >= 0.01
            ? 'MODÉRÉ'
            : 'ALIGNÉ';
      coreEngineDivergences.push({
        pairLabel: `${a.shortName} (${a.code}) vs ${b.shortName} (${b.code})`,
        engineA: { code: a.code, id: a.id, shortName: a.shortName, status: a.dataAvailabilityStatus, fav: favA },
        engineB: { code: b.code, id: b.id, shortName: b.shortName, status: b.dataAvailabilityStatus, fav: favB },
        delta1Pct: d1,
        deltaXPct: dx,
        delta2Pct: d2,
        maxDeltaPct: maxD,
        jsd: pairJsd,
        sameFavorite: sameFav,
        severity,
        explanation: explainCorePairDivergence(a, b, sameFav, maxD),
      });
    }
  }

  const agreementBasisNote =
    `${fullyAvailableEnginesCount} moteur(s) DISPONIBLE(S) dans le consensus principal • ` +
    `${partialEnginesCount} signal(aux) PARTIEL(S) affiché(s) séparément (hors vote principal)` +
    (unavailableEngines.length > 0
      ? ` • ${unavailableEngines.length} INDISPONIBLE(S) (${unavailableEngines.map((x) => x.code).join(', ')}, exclu(s)).`
      : '.');

  if (completeEngines.length === 0) {
    return {
      availableEnginesCount: 0,
      fullyAvailableEnginesCount: 0,
      partialEnginesCount,
      totalEnginesCount: engines.length,
      enginesUsed: [],
      partialEnginesUsed: partialProbEngines.map((e) => e.id),
      statusCounts,
      unavailableEngines,
      agreementBasisNote,
      meanProb1Pct: null,
      meanProbXPct: null,
      meanProb2Pct: null,
      maxSpread1Pct: null,
      maxSpreadXPct: null,
      maxSpread2Pct: null,
      stdDev1Pct: null,
      jensenShannonDivergence: null,
      agreementLabel: 'INSUFFISANT',
      favoriteVotes: { home: 0, draw: 0, away: 0 },
      unanimousFavorite: null,
      primaryConsensus: {
        basis: 'DISPONIBLE_UNIQUEMENT',
        enginesCount: 0,
        enginesIds: [],
        votes: { home: 0, draw: 0, away: 0 },
        favorite: null,
        meanProb1Pct: null,
        meanProbXPct: null,
        meanProb2Pct: null,
      },
      partialSignalsSummary: {
        enginesCount: partialProbEngines.length,
        votes: partialVotes,
        meanProb1Pct: partialMean1,
        meanProbXPct: partialMeanX,
        meanProb2Pct: partialMean2,
        differsFromPrimaryConsensus: false,
        signals: partialSignals,
      },
      crossGroupDivergences: [],
      coreEngineDivergences,
      disagreements:
        partialProbEngines.length > 0
          ? [`Aucun moteur complet (DISPONIBLE) pour le consensus principal ; ${partialProbEngines.length} signal(aux) PARTIEL(S) affiché(s) séparément.`]
          : ['Aucun moteur ne dispose de données suffisantes pour produire une estimation fiable.'],
    };
  }

  const p1s = completeEngines.map((e) => e.prob1!);
  const pxs = completeEngines.map((e) => e.probX!);
  const p2s = completeEngines.map((e) => e.prob2!);

  const votes = { home: 0, draw: 0, away: 0 };
  const favHomeNames: string[] = [];
  const favDrawNames: string[] = [];
  const favAwayNames: string[] = [];
  for (const e of completeEngines) {
    const f = favoriteOf(e.prob1!, e.probX!, e.prob2!);
    if (f === '1') {
      votes.home++;
      favHomeNames.push(`${e.shortName} (${e.prob1!.toFixed(1)}%)`);
    } else if (f === '2') {
      votes.away++;
      favAwayNames.push(`${e.shortName} (${e.prob2!.toFixed(1)}%)`);
    } else {
      votes.draw++;
      favDrawNames.push(`${e.shortName} (${e.probX!.toFixed(1)}%)`);
    }
  }

  const mean1 = round1(mean(p1s));
  const meanX = round1(mean(pxs));
  const mean2 = round1(mean(p2s));
  const primaryFavorite = favoriteOf(mean1, meanX, mean2);

  const jsd = computeJensenShannonDivergence(
    completeEngines.map((e) => normalize3Unit(e.prob1!, e.probX!, e.prob2!)),
  );

  const unanimousFavorite: '1' | 'N' | '2' | null =
    votes.home === completeEngines.length ? '1' : votes.away === completeEngines.length ? '2' : votes.draw === completeEngines.length ? 'N' : null;

  const s1 = round1(spread(p1s));
  const sx = round1(spread(pxs));
  const s2 = round1(spread(p2s));
  const maxSpread = Math.max(s1, sx, s2);
  const disagreements: string[] = [];

  const extremumText = (getter: (e: EnginePredictionCard) => number) => {
    const sorted = [...completeEngines].sort((a, b) => getter(b) - getter(a));
    const hi = sorted[0];
    const lo = sorted[sorted.length - 1];
    return `${hi.shortName} ${getter(hi).toFixed(1)}% vs ${lo.shortName} ${getter(lo).toFixed(1)}%`;
  };

  if (votes.home > 0 && votes.away > 0) {
    disagreements.push(
      `Opposition directe au sein du consensus principal (DISPONIBLES) : [1] ${favHomeNames.join(', ')} vs [2] ${favAwayNames.join(', ')}.`,
    );
  }
  if (votes.draw > 0 && (votes.home > 0 || votes.away > 0)) {
    disagreements.push(`Divergence sur le nul (DISPONIBLES) : [N] ${favDrawNames.join(', ')}.`);
  }
  if (jsd >= 0.08) {
    disagreements.push(`Divergence de Jensen-Shannon élevée (JSD = ${jsd.toFixed(4)}) entre moteurs DISPONIBLES.`);
  }
  if (s1 >= 18) disagreements.push(`Écart marqué sur victoire domicile (1) : ${s1.toFixed(1)} pts (${extremumText((e) => e.prob1!)}).`);
  if (s2 >= 18) disagreements.push(`Écart marqué sur victoire extérieur (2) : ${s2.toFixed(1)} pts (${extremumText((e) => e.prob2!)}).`);
  if (sx >= 12) disagreements.push(`Écart notable sur le match nul (N) : ${sx.toFixed(1)} pts (${extremumText((e) => e.probX!)}).`);

  // Divergences croisées entre le consensus DISPONIBLE et les signaux complémentaires PARTIELS (signalées sans fausser le vote principal)
  const crossGroupDivergences: string[] = [];
  let differsFromPrimaryConsensus = false;
  for (const sig of partialSignals) {
    if (sig.favorite && sig.favorite !== primaryFavorite) {
      differsFromPrimaryConsensus = true;
      crossGroupDivergences.push(
        `Signal PARTIEL divergent : ${sig.shortName} (${sig.code}) penche vers [${sig.favorite}] (${(sig.favorite === '1' ? sig.prob1 : sig.favorite === '2' ? sig.prob2 : sig.probX)?.toFixed(1)}%) contre [${primaryFavorite}] pour le consensus complet (${mean1.toFixed(1)}%/${meanX.toFixed(1)}%/${mean2.toFixed(1)}%).`,
      );
    } else if (sig.prob1 !== null && sig.prob2 !== null) {
      const gap = Math.max(Math.abs(sig.prob1 - mean1), Math.abs(sig.prob2 - mean2));
      if (gap >= 10) {
        differsFromPrimaryConsensus = true;
        crossGroupDivergences.push(
          `Écart notable avec le signal PARTIEL ${sig.shortName} (${sig.code}) : ${gap.toFixed(1)} pts vs consensus complet.`,
        );
      }
    }
  }

  const agreementLabel: LabComparatorSummary['agreementLabel'] =
    completeEngines.length < 2
      ? 'INSUFFISANT'
      : (votes.home > 0 && votes.away > 0 && maxSpread >= 24) || jsd >= 0.12
        ? 'CONTRADICTOIRE'
        : maxSpread >= 18 || jsd >= 0.055 || (votes.home > 0 && votes.away > 0)
          ? 'DIVERGENT'
          : maxSpread >= 10 || jsd >= 0.025
            ? 'MODÉRÉ'
            : 'FORT';

  return {
    availableEnginesCount: completeEngines.length,
    fullyAvailableEnginesCount,
    partialEnginesCount,
    totalEnginesCount: engines.length,
    enginesUsed: completeEngines.map((e) => e.id),
    partialEnginesUsed: partialProbEngines.map((e) => e.id),
    statusCounts,
    unavailableEngines,
    agreementBasisNote,
    meanProb1Pct: mean1,
    meanProbXPct: meanX,
    meanProb2Pct: mean2,
    maxSpread1Pct: s1,
    maxSpreadXPct: sx,
    maxSpread2Pct: s2,
    stdDev1Pct: round1(stdDev(p1s)),
    jensenShannonDivergence: jsd,
    agreementLabel,
    favoriteVotes: votes,
    unanimousFavorite,
    primaryConsensus: {
      basis: 'DISPONIBLE_UNIQUEMENT',
      enginesCount: completeEngines.length,
      enginesIds: completeEngines.map((e) => e.id),
      votes,
      favorite: primaryFavorite,
      meanProb1Pct: mean1,
      meanProbXPct: meanX,
      meanProb2Pct: mean2,
    },
    partialSignalsSummary: {
      enginesCount: partialProbEngines.length,
      votes: partialVotes,
      meanProb1Pct: partialMean1,
      meanProbXPct: partialMeanX,
      meanProb2Pct: partialMean2,
      differsFromPrimaryConsensus,
      signals: partialSignals,
    },
    crossGroupDivergences,
    coreEngineDivergences,
    disagreements,
  };
}

/**
 * Rapport Final Combiné : consensus principal calculé STRICTEMENT sur les moteurs DISPONIBLES,
 * avec pondération DYNAMIQUE fondée sur le LogLoss hors échantillon et anti-corrélation.
 */
export function buildCombinedLabReport(
  engines: EnginePredictionCard[],
  comparator: LabComparatorSummary,
  v2: ReturnType<typeof computeV2MatchParameters> | null,
  calState: DynamicCalibrationState | null = null,
  adaptedDc: ReturnType<typeof computeDixonColesDistribution> | null = null,
): CombinedFinalReport {
  const usable = engines.filter(
    (e) =>
      e.available &&
      e.dataAvailabilityStatus === 'DISPONIBLE' &&
      e.prob1 !== null &&
      e.probX !== null &&
      e.prob2 !== null,
  );
  const partialCount = engines.filter(
    (e) => e.available && e.dataAvailabilityStatus === 'PARTIEL' && e.prob1 !== null && e.probX !== null && e.prob2 !== null,
  ).length;
  const unavailableNames = engines.filter((e) => !e.available).map((e) => e.shortName);

  if (usable.length === 0) {
    return {
      consensusBasis: 'DISPONIBLE_UNIQUEMENT',
      primaryEnginesUsedCount: 0,
      partialSignalsCount: partialCount,
      decision: 'PAS DE SÉLECTION',
      recommendedOutcome: null,
      recommendedLabel: 'PAS DE SÉLECTION — Aucun moteur complet (DISPONIBLE)',
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      bttsNo: null,
      overUnderLines: [],
      coherentTop10Scores: [],
      handicapSummary: { available: false, bestAsianLabel: null, bestAsianDetail: null, europeanSummary: [] },
      halfTimeSummary: {
        available: false,
        note: 'DONNÉES INDISPONIBLES — scores officiels de 1ère mi-temps insuffisants.',
        prob1: null,
        probX: null,
        prob2: null,
        over0_5: null,
        bttsYes: null,
      },
      independentConfidenceScore: 0,
      isProbability: false,
      confidenceLabel: 'INSUFFISANT',
      modelWeights: [],
      calibrationApplied: { temperature1N2: 1.0, temperatureO25: 1.0, temperatureBtts: 1.0, method: 'Aucune (données insuffisantes)' },
      doubleCountingMitigationNote: 'Aucun moteur actif.',
      confidenceBreakdown: {
        engineCoveragePts: 0,
        meanQualityPts: 0,
        agreementPenaltyPts: 0,
        jsdPenaltyPts: 0,
        appliedPenaltyPts: 0,
        totalScore: 0,
        formula: 'clamp(qualité×0.65 + couverture×35 − max(pénalitéAccord, JSD×160), 10, 92)',
      },
      mathAudit: {
        weightsSumPct: 0,
        weightedProb1CheckPct: null,
        weightedProbXCheckPct: null,
        weightedProb2CheckPct: null,
        maxDeltaVsCombinedPct: null,
        sumCheck1N2Pct: null,
        temperatureApplied1N2: 1.0,
        doubleCountingMitigated: false,
        correlationPenaltyAppliedCount: 0,
      },
      strengths: [],
      weaknesses: ['Données insuffisantes sur les équipes pour produire un pronostic combiné.'],
      disagreements: comparator.disagreements,
      divergenceAlert: {
        active: false,
        severity: 'NONE',
        label: null,
        blocked: true,
        confidenceCapApplied: 0,
        reason: 'Données insuffisantes pour évaluer la divergence.',
      },
      conclusion: 'Refus honnête de sélection faute de données officielles suffisantes.',
      disclaimer: 'Aucune donnée inventée — DRABO73 VIP PRONOS.',
    };
  }

  // Combinaison adaptative : si l'optimiseur convexe Simplex-LogLoss a appris sur >= 20 matchs passés communs,
  // utiliser ces poids optimaux (donne quasi 0 aux moteurs qui dégradent le LogLoss hors échantillon !).
  const simplexMap = calState?.optimalSimplexWeights1N2;
  const hasSimplex =
    Boolean(simplexMap) &&
    (calState?.simplexSampleSize1N2 ?? 0) >= 20 &&
    usable.every((e) => simplexMap![e.id] !== undefined || e.id === 'XG_MODEL' || e.id === 'MARKET_ODDS' || e.id === 'H2H_HISTORY');

  const rawWeights = usable.map((e) => {
    const perf = calState?.pastLogLoss1N2?.[e.id];
    const corrPenalty = clamp(calState?.correlationPenalty?.[e.id] ?? 1.0, 0.25, 1.0);
    if (hasSimplex && simplexMap && simplexMap[e.id] !== undefined) {
      const optW = Math.max(0.0, simplexMap[e.id]!);
      const reasonParts: string[] = [`Simplex-LL ${(optW * 100).toFixed(1)}%`];
      if (perf && perf.n >= 10) reasonParts.push(`LL ${perf.logLoss.toFixed(3)} (${perf.n} matchs)`);
      if (corrPenalty < 0.99) reasonParts.push(`corr ${(corrPenalty * 100).toFixed(0)}%`);
      return { engine: e, raw: Math.max(0.005, optW), reason: reasonParts.join(' • ') };
    }
    // Repli conservateur (avant 20 matchs passés ou moteur externe nouvellement activé comme xG/Cotes)
    const perfMult =
      perf && perf.n >= 10
        ? clamp(Math.exp(-8.5 * (perf.logLoss - 1.07)), 0.12, 2.6)
        : 1.0;
    const base = (e.qualityScore / 100) * e.independenceFactor * perfMult * corrPenalty;
    const reasonParts: string[] = [`qual ${e.qualityScore}`, `indép ${(e.independenceFactor * 100).toFixed(0)}%`];
    if (perf && perf.n >= 10) reasonParts.push(`LL ${perf.logLoss.toFixed(3)} (${perf.n} matchs)`);
    if (corrPenalty < 0.99) reasonParts.push(`anti-corr ${(corrPenalty * 100).toFixed(0)}%`);
    return { engine: e, raw: Math.max(0.01, base), reason: reasonParts.join(' • ') };
  });
  const wSum = rawWeights.reduce((acc, w) => acc + w.raw, 0);

  const rawComb1 = rawWeights.reduce((acc, w) => acc + (w.raw / wSum) * (w.engine.prob1! / 100), 0);
  const rawCombX = rawWeights.reduce((acc, w) => acc + (w.raw / wSum) * (w.engine.probX! / 100), 0);
  const rawComb2 = rawWeights.reduce((acc, w) => acc + (w.raw / wSum) * (w.engine.prob2! / 100), 0);
  const individualAlreadyCalibrated = usable.some((e) => Math.abs((calState?.temperatures1N2?.[e.id] ?? 1.0) - 1.0) > 0.02);
  const combTemp = individualAlreadyCalibrated ? 1.0 : (calState?.temperatures1N2?.COMBINED_LAB ?? 1.0);
  const combTempO25 = individualAlreadyCalibrated ? 1.0 : (calState?.temperaturesO25?.COMBINED_LAB ?? 1.0);
  const combTempBtts = individualAlreadyCalibrated ? 1.0 : (calState?.temperaturesBtts?.COMBINED_LAB ?? 1.0);
  const calCombUnit = applyTemperature3(normalize3Unit(rawComb1, rawCombX, rawComb2), combTemp);
  const combinedProbs = normalize3Pct(calCombUnit[0], calCombUnit[1], calCombUnit[2]);

  // Scores exacts cohérents pondérés sur les moteurs à distribution complète (A, C, D)
  const scoreEngines = rawWeights.filter((w) => w.engine.top10Scores.length > 0);
  const scoreWTotal = scoreEngines.reduce((acc, w) => acc + w.raw, 0);
  const scoreAccum = new Map<string, { home: number; away: number; prob: number }>();
  for (const sw of scoreEngines) {
    const share = sw.raw / Math.max(1e-6, scoreWTotal);
    for (const s of sw.engine.top10Scores) {
      const ex = scoreAccum.get(s.score);
      if (ex) ex.prob += s.probabilityPct * share;
      else scoreAccum.set(s.score, { home: s.home, away: s.away, prob: s.probabilityPct * share });
    }
  }
  const coherentTop10Scores: ExactScoreEntry[] = Array.from(scoreAccum.entries())
    .sort((a, b) => b[1].prob - a[1].prob)
    .slice(0, 10)
    .map(([score, info]) => ({ score, home: info.home, away: info.away, probabilityPct: round2(info.prob) }));

  // BTTS et Over/Under 2.5 dynamiques pondérés par skill LogLoss réel par marché
  const bttsCandidates = rawWeights
    .filter((w) => w.engine.bttsYes !== null)
    .map((w) => {
      const p = calState?.pastLogLossBtts?.[w.engine.id];
      const mult = p && p.n >= 15 ? clamp(Math.exp(-3.0 * (p.logLoss - 0.69)), 0.45, 1.8) : 1.0;
      return { w: w.raw * mult, val: w.engine.bttsYes! / 100 };
    });
  const bSum = bttsCandidates.reduce((acc, c) => acc + c.w, 0);
  const bttsYesRaw = bSum > 0 ? bttsCandidates.reduce((acc, c) => acc + (c.w / bSum) * c.val, 0) : null;
  const bttsYes = bttsYesRaw !== null ? round1(applyTemperatureBinary(bttsYesRaw, combTempBtts) * 100) : null;
  const bttsNo = bttsYes !== null ? round1(100 - bttsYes) : null;

  const o25Candidates = rawWeights
    .filter((w) => w.engine.over2_5 !== null)
    .map((w) => {
      const p = calState?.pastLogLossO25?.[w.engine.id];
      const mult = p && p.n >= 15 ? clamp(Math.exp(-3.0 * (p.logLoss - 0.69)), 0.45, 1.8) : 1.0;
      return { w: w.raw * mult, val: w.engine.over2_5! / 100 };
    });
  const o25Sum = o25Candidates.reduce((acc, c) => acc + c.w, 0);
  const o25CombPct = o25Sum > 0 ? round1(applyTemperatureBinary(o25Candidates.reduce((acc, c) => acc + (c.w / o25Sum) * c.val, 0), combTempO25) * 100) : null;

  const dcRef = adaptedDc ?? v2?.dixonColes ?? null;
  const overUnderLines = dcRef
    ? dcRef.overUnderLines.map((l) => {
        if (l.line === 2.5 && o25CombPct !== null) {
          return { line: 2.5, overPct: o25CombPct, underPct: round1(100 - o25CombPct) };
        }
        return { line: l.line, overPct: l.overPct, underPct: l.underPct };
      })
    : [];

  // Indice de confiance indépendant (≠ probabilité de victoire)
  const availCoverage = Math.min(1, usable.length / 5);
  const avgQual = usable.reduce((a, e) => a + e.qualityScore, 0) / usable.length;
  const jsdPenalty = (comparator.jensenShannonDivergence ?? 0) * 160;
  const spreadPenalty =
    comparator.agreementLabel === 'CONTRADICTOIRE'
      ? 24
      : comparator.agreementLabel === 'DIVERGENT'
        ? 12
        : comparator.agreementLabel === 'MODÉRÉ'
          ? 4
          : 0;
  const rawConfidenceScore = Math.round(
    clamp(avgQual * 0.65 + availCoverage * 35 - Math.max(spreadPenalty, jsdPenalty), 10, 92),
  );

  // Contrôle automatique ALERTE DIVERGENCE : réduit ou bloque la confiance VIP si les modèles divergent fortement
  const jsdVal = comparator.jensenShannonDivergence ?? 0;
  const maxSpreadVal = Math.max(comparator.maxSpread1Pct ?? 0, comparator.maxSpread2Pct ?? 0);
  const isStrongDivergence = comparator.agreementLabel === 'CONTRADICTOIRE' || jsdVal >= 0.10;
  const isModerateDivergence = !isStrongDivergence && (comparator.agreementLabel === 'DIVERGENT' || jsdVal >= 0.055);
  const confidenceCapApplied: number | null = isStrongDivergence ? 32 : isModerateDivergence ? 52 : null;
  const independentConfidenceScore =
    confidenceCapApplied !== null ? Math.min(rawConfidenceScore, confidenceCapApplied) : rawConfidenceScore;

  const divergenceAlert: CombinedFinalReport['divergenceAlert'] = isStrongDivergence
    ? {
        active: true,
        severity: 'FORTE',
        label: 'ALERTE DIVERGENCE',
        blocked: true,
        confidenceCapApplied: 32,
        reason: `Contradiction forte entre moteurs actifs (JSD ${jsdVal.toFixed(3)} • écart max ${maxSpreadVal.toFixed(1)} pts) : confiance plafonnée à 32/100 et sélection VIP bloquée.`,
      }
    : isModerateDivergence
      ? {
          active: true,
          severity: 'MODÉRÉE',
          label: 'ALERTE DIVERGENCE',
          blocked: false,
          confidenceCapApplied: 52,
          reason: `Divergence notable entre moteurs actifs (JSD ${jsdVal.toFixed(3)} • écart max ${maxSpreadVal.toFixed(1)} pts) : confiance plafonnée à 52/100 (prudence requise).`,
        }
      : {
          active: false,
          severity: 'NONE',
          label: null,
          blocked: false,
          confidenceCapApplied: null,
          reason: null,
        };

  // Règle de décision stricte & honnête : refus de sélection si contradiction forte ou données insuffisantes
  let decision: CombinedFinalReport['decision'];
  let recommendedOutcome: CombinedFinalReport['recommendedOutcome'] = null;
  let recommendedLabel = 'PAS DE SÉLECTION';

  const p1X = round1(combinedProbs.p1 + combinedProbs.px);
  const pX2 = round1(combinedProbs.px + combinedProbs.p2);
  const top1N2 = Math.max(combinedProbs.p1, combinedProbs.px, combinedProbs.p2);

  if (usable.length < 2 || isStrongDivergence || independentConfidenceScore < 35) {
    decision = 'PAS DE SÉLECTION';
    recommendedLabel = isStrongDivergence
      ? `PAS DE SÉLECTION — ALERTE DIVERGENCE forte (JSD ${jsdVal.toFixed(3)})`
      : 'PAS DE SÉLECTION — Trop peu de moteurs indépendants ou qualité insuffisante';
  } else if (isModerateDivergence) {
    decision = 'PRUDENT';
    recommendedLabel = `PRUDENT — ALERTE DIVERGENCE (écart max ${maxSpreadVal.toFixed(1)} pts)`;
  } else if (top1N2 >= 53) {
    decision = 'SOUTENU';
    recommendedOutcome = top1N2 === combinedProbs.p1 ? '1' : top1N2 === combinedProbs.p2 ? '2' : 'N';
    recommendedLabel = `Résultat soutenu : ${recommendedOutcome} (${top1N2.toFixed(1)}%)`;
  } else if (p1X >= 72) {
    decision = comparator.agreementLabel === 'FORT' || comparator.agreementLabel === 'MODÉRÉ' ? 'SOUTENU' : 'PRUDENT';
    recommendedOutcome = '1X';
    recommendedLabel = `Double Chance soutenue : 1X (${p1X.toFixed(1)}%)`;
  } else if (pX2 >= 72) {
    decision = comparator.agreementLabel === 'FORT' || comparator.agreementLabel === 'MODÉRÉ' ? 'SOUTENU' : 'PRUDENT';
    recommendedOutcome = 'X2';
    recommendedLabel = `Double Chance soutenue : X2 (${pX2.toFixed(1)}%)`;
  } else {
    decision = 'PRUDENT';
    recommendedLabel = 'PRUDENT — Écart trop serré pour une sélection forte';
  }

  const ahPick = v2?.handicapAnalysis?.recommendedPicks?.[0] ?? null;
  const htDc = v2?.halfTimeDixonColes ?? null;
  const strengths: string[] = [
    `${usable.length}/7 moteurs actifs • accord ${comparator.agreementLabel}${comparator.jensenShannonDivergence !== null ? ` (JSD ${comparator.jensenShannonDivergence.toFixed(3)})` : ''}.`,
    `Pondération dynamique + anti-corrélation + calibration par température (T=${combTemp.toFixed(2)}).`,
  ];
  const weaknesses: string[] = [];
  if (unavailableNames.length > 0) {
    weaknesses.push(`Moteurs indisponibles faute de source réelle : ${unavailableNames.join(', ')}.`);
  }
  if (divergenceAlert.active && divergenceAlert.reason) {
    weaknesses.push(divergenceAlert.reason);
  }
  if (comparator.crossGroupDivergences.length > 0) {
    for (const cgd of comparator.crossGroupDivergences) {
      weaknesses.push(cgd);
    }
  }
  weaknesses.push('Compositions officielles, blessures et météo non fournies par football-data.org V4.');

  return {
    consensusBasis: 'DISPONIBLE_UNIQUEMENT',
    primaryEnginesUsedCount: usable.length,
    partialSignalsCount: partialCount,
    decision,
    recommendedOutcome,
    recommendedLabel,
    prob1: combinedProbs.p1,
    probX: combinedProbs.px,
    prob2: combinedProbs.p2,
    sumCheckPct: combinedProbs.sum,
    bttsYes,
    bttsNo,
    overUnderLines,
    coherentTop10Scores,
    handicapSummary: {
      available: Boolean(v2?.handicapAnalysis?.available),
      bestAsianLabel: ahPick ? `${ahPick.marketLabel} (${ahPick.lineLabel})` : null,
      bestAsianDetail: ahPick ? `${ahPick.primaryProbabilityPct.toFixed(1)}% — ${ahPick.justification}` : null,
      europeanSummary: (v2?.handicapAnalysis?.european || []).map((eh) => ({
        displayLabel: eh.displayLabel,
        homePct: eh.homePct,
        drawPct: eh.drawPct,
        awayPct: eh.awayPct,
      })),
    },
    halfTimeSummary: {
      available: Boolean(v2?.hasRealHT && htDc),
      note:
        v2?.hasRealHT && htDc
          ? `Calculé strictement sur score.halfTime officiel (${v2.homeExtended.htMatchesCount10} matchs Dom / ${v2.awayExtended.htMatchesCount10} matchs Ext).`
          : 'DONNÉES INDISPONIBLES — scores officiels de 1ère mi-temps insuffisants (jamais déduits du score final).',
      prob1: htDc ? htDc.p1 : null,
      probX: htDc ? htDc.px : null,
      prob2: htDc ? htDc.p2 : null,
      over0_5: htDc ? (htDc.overUnderLines.find((l) => l.line === 0.5)?.overPct ?? null) : null,
      bttsYes: htDc ? htDc.bttsPct : null,
    },
    independentConfidenceScore,
    isProbability: false,
    confidenceLabel:
      independentConfidenceScore >= 72
        ? 'CONFIANCE SOLIDE'
        : independentConfidenceScore >= 52
          ? 'CONFIANCE MODÉRÉE'
          : 'CONFIANCE LIMITÉE',
    modelWeights: rawWeights.map((w) => ({
      id: w.engine.id,
      name: w.engine.shortName,
      rawWeight: round2(w.raw),
      normalizedWeightPct: round1((w.raw / wSum) * 100),
      reason: w.reason,
    })),
    calibrationApplied: {
      temperature1N2: combTemp,
      temperatureO25: combTempO25,
      temperatureBtts: combTempBtts,
      method: calState ? 'Temperature Scaling chronologique strict (hors échantillon)' : 'Prior neutre (T=1.00 — historique insuffisant)',
    },
    doubleCountingMitigationNote:
      'Double-comptage corrigé dynamiquement via le facteur d’indépendance structurel ET la matrice de corrélation observée hors échantillon.',
    confidenceBreakdown: {
      engineCoveragePts: round1(availCoverage * 35),
      meanQualityPts: round1(avgQual * 0.65),
      agreementPenaltyPts: round1(spreadPenalty),
      jsdPenaltyPts: round1(jsdPenalty),
      appliedPenaltyPts: round1(Math.max(spreadPenalty, jsdPenalty)),
      totalScore: independentConfidenceScore,
      formula: 'clamp(qualité×0.65 + couverture×35 − max(pénalitéAccord, JSD×160), 10, 92)',
    },
    mathAudit: (() => {
      const weightsPctList = rawWeights.map((w) => round1((w.raw / wSum) * 100));
      const weightsSumPct = round1(weightsPctList.reduce((acc, v) => acc + v, 0));
      const wCheck1 = round1(rawComb1 * 100);
      const wCheckX = round1(rawCombX * 100);
      const wCheck2 = round1(rawComb2 * 100);
      const maxDelta = round1(
        Math.max(
          Math.abs(wCheck1 - combinedProbs.p1),
          Math.abs(wCheckX - combinedProbs.px),
          Math.abs(wCheck2 - combinedProbs.p2),
        ),
      );
      const corrCount = usable.filter((e) => (calState?.correlationPenalty?.[e.id] ?? 1.0) < 0.99).length;
      return {
        weightsSumPct,
        weightedProb1CheckPct: wCheck1,
        weightedProbXCheckPct: wCheckX,
        weightedProb2CheckPct: wCheck2,
        maxDeltaVsCombinedPct: maxDelta,
        sumCheck1N2Pct: combinedProbs.sum,
        temperatureApplied1N2: round2(combTemp),
        doubleCountingMitigated: corrCount > 0 || usable.some((e) => e.independenceFactor < 0.99),
        correlationPenaltyAppliedCount: corrCount,
      };
    })(),
    strengths,
    weaknesses,
    disagreements: comparator.disagreements,
    divergenceAlert,
    conclusion: `Verdict : ${recommendedLabel}. Synthèse calibrée 1/N/2 : ${combinedProbs.p1.toFixed(1)}% / ${combinedProbs.px.toFixed(1)}% / ${combinedProbs.p2.toFixed(1)}% (indice qualité indépendant ${independentConfidenceScore}/100 — jamais une probabilité de victoire).`,
    disclaimer: 'Rapport probabiliste combiné à visée analytique uniquement — aucune garantie de gain. LA CONFIANCE RESTE.',
  };
}

/**
 * Backtest chronologique walk-forward STRICT (zéro fuite future) avec :
 * - Calibration probabiliste par température apprise UNIQUEMENT sur les prédictions strictement passées
 * - Pondération dynamique et anti-corrélation apprises UNIQUEMENT sur les prédictions strictement passées
 * - Mesure complète par moteur, par marché (1N2, BTTS, O/U 2.5, AH 0, AH -0.5, EH -1, Scores exacts) et par compétition
 */
export function runMultiEngineBacktest(
  rawFinishedMatches: any[],
  options: { maxTargets?: number; monteCarloSims?: number } = {},
): MultiEngineBacktestResult {
  const allClean = filterStrictFinishedMatches(rawFinishedMatches, Date.now() + 1000).sort(
    (a, b) => a.tsMs - b.tsMs,
  );
  const maxTargets = Math.max(10, Math.min(250, Math.floor(options.maxTargets ?? 150)));
  const startIdx = Math.max(12, allClean.length - maxTargets);
  const mcSims = Math.max(1000, Math.min(4000, Math.floor(options.monteCarloSims ?? 1500)));

  const ids: Array<LabEngineId | 'COMBINED_LAB'> = [
    'POISSON_DIXON_COLES',
    'MACHINE_LEARNING',
    'XG_MODEL',
    'MONTE_CARLO',
    'TACTICAL_ANALYSIS',
    'H2H_HISTORY',
    'MARKET_ODDS',
    'COMBINED_LAB',
  ];
  const labelMap: Record<LabEngineId | 'COMBINED_LAB', string> = {
    POISSON_DIXON_COLES: 'A. Poisson / Dixon-Coles Adaptatif',
    MACHINE_LEARNING: 'B. Machine Learning (LR+RF 41)',
    XG_MODEL: 'C. Modèle xG Réel',
    MONTE_CARLO: 'D. Monte-Carlo Antithétique',
    TACTICAL_ANALYSIS: 'E. Elo Dynamique (Davidson)',
    H2H_HISTORY: 'F. Historique H2H Bayesien',
    MARKET_ODDS: 'G. Cotes Marché (Puissance)',
    COMBINED_LAB: 'Rapport Final Combiné',
  };

  type Acc = {
    name: string;
    n: number;
    brier1N2: number;
    ll1N2: number;
    hits1N2: number;
    predMaxSum: number;
    bins: Array<{ cnt: number; predSum: number; hitSum: number }>;
    nO25: number;
    brierO25: number;
    llO25: number;
    hitsO25: number;
    nBtts: number;
    brierBtts: number;
    llBtts: number;
    hitsBtts: number;
  };
  const makeAcc = (name: string): Acc => ({
    name,
    n: 0,
    brier1N2: 0,
    ll1N2: 0,
    hits1N2: 0,
    predMaxSum: 0,
    bins: Array.from({ length: 5 }, () => ({ cnt: 0, predSum: 0, hitSum: 0 })),
    nO25: 0,
    brierO25: 0,
    llO25: 0,
    hitsO25: 0,
    nBtts: 0,
    brierBtts: 0,
    llBtts: 0,
    hitsBtts: 0,
  });
  const accMap = new Map<LabEngineId | 'COMBINED_LAB', Acc>();
  for (const id of ids) accMap.set(id, makeAcc(labelMap[id]));

  // Historique strictement passé pour calibration et pondération dynamique EN LIGNE
  const online1N2 = new Map<LabEngineId | 'COMBINED_LAB', Array<{ p: [number, number, number]; y: 0 | 1 | 2 }>>();
  const onlineO25 = new Map<LabEngineId | 'COMBINED_LAB', Array<{ p: number; y: 0 | 1 }>>();
  const onlineBtts = new Map<LabEngineId | 'COMBINED_LAB', Array<{ p: number; y: 0 | 1 }>>();
  const onlineP1Series = new Map<LabEngineId, number[]>();
  const pastIdxP1 = new Map<LabEngineId, Array<{ targetIdx: number; p1: number }>>();
  const onlineIdx1N2 = new Map<LabEngineId, Array<{ targetIdx: number; p: [number, number, number]; y: 0 | 1 | 2 }>>();
  for (const id of ids) {
    online1N2.set(id, []);
    onlineO25.set(id, []);
    onlineBtts.set(id, []);
    if (id !== 'COMBINED_LAB') {
      onlineP1Series.set(id, []);
      pastIdxP1.set(id, []);
      onlineIdx1N2.set(id, []);
    }
  }

  // Référence simple strictement passée (fréquences empiriques lissées par compétition : zéro fuite future)
  let baseN = 0;
  let baseBrier1N2 = 0;
  let baseLl1N2 = 0;
  let baseHits1N2 = 0;
  let baseBrierO25 = 0;
  let baseLlO25 = 0;
  let baseBrierBtts = 0;
  let baseLlBtts = 0;

  // Handicap & Exact scores trackers (sur le rapport combiné / Poisson-DC)
  let ah0Settled = 0;
  let ah0Pushes = 0;
  let ah0Hits = 0;
  let ah0Brier = 0;
  let ah05Count = 0;
  let ah05Hits = 0;
  let ah05Brier = 0;
  let eh1Count = 0;
  let eh1Hits = 0;
  let eh1Brier = 0;

  let esCount = 0;
  let esTop1 = 0;
  let esTop3 = 0;
  let esTop5 = 0;
  let esTop10 = 0;
  let esLl = 0;
  let es11Cnt = 0;
  const esDistinct = new Set<string>();

  const compStats = new Map<string, { n: number; bBrier: number; bN: number; pBrier: number; pN: number; cBrier: number; cLl: number; cHits: number; cN: number }>();

  const buildOnlineCalState = (): DynamicCalibrationState => {
    const temperatures1N2: Partial<Record<LabEngineId | 'COMBINED_LAB', number>> = {};
    const temperaturesO25: Partial<Record<LabEngineId | 'COMBINED_LAB', number>> = {};
    const temperaturesBtts: Partial<Record<LabEngineId | 'COMBINED_LAB', number>> = {};
    const pastLogLoss1N2: Partial<Record<LabEngineId, { n: number; logLoss: number; brier: number }>> = {};
    const pastLogLossO25: Partial<Record<LabEngineId, { n: number; logLoss: number }>> = {};
    const pastLogLossBtts: Partial<Record<LabEngineId, { n: number; logLoss: number }>> = {};
    const correlationPenalty: Partial<Record<LabEngineId, number>> = {};
    const pairwiseCorrelationMatrix: Record<string, Record<string, number>> = {};

    for (const id of ids) {
      const s1 = online1N2.get(id)!;
      if (s1.length >= 25) temperatures1N2[id] = fitTemperature3(s1);
      const so = onlineO25.get(id)!;
      if (so.length >= 25) temperaturesO25[id] = fitTemperatureBinary(so);
      const sb = onlineBtts.get(id)!;
      if (sb.length >= 25) temperaturesBtts[id] = fitTemperatureBinary(sb);

      if (id !== 'COMBINED_LAB' && s1.length >= 10) {
        let ll = 0;
        let br = 0;
        for (const row of s1) {
          ll += -Math.log(Math.max(1e-6, row.p[row.y]));
          br += (row.p[0] - (row.y === 0 ? 1 : 0)) ** 2 + (row.p[1] - (row.y === 1 ? 1 : 0)) ** 2 + (row.p[2] - (row.y === 2 ? 1 : 0)) ** 2;
        }
        pastLogLoss1N2[id] = { n: s1.length, logLoss: round4(ll / s1.length), brier: round4(br / s1.length) };
      }
      if (id !== 'COMBINED_LAB' && so.length >= 10) {
        let ll = 0;
        for (const row of so) {
          const pp = clamp(row.p, 1e-5, 1 - 1e-5);
          ll += -(row.y * Math.log(pp) + (1 - row.y) * Math.log(1 - pp));
        }
        pastLogLossO25[id] = { n: so.length, logLoss: round4(ll / so.length) };
      }
      if (id !== 'COMBINED_LAB' && sb.length >= 10) {
        let ll = 0;
        for (const row of sb) {
          const pp = clamp(row.p, 1e-5, 1 - 1e-5);
          ll += -(row.y * Math.log(pp) + (1 - row.y) * Math.log(1 - pp));
        }
        pastLogLossBtts[id] = { n: sb.length, logLoss: round4(ll / sb.length) };
      }
    }

    // Corrélation inter-moteurs mesurée STRICTEMENT sur les paires de prédictions passées communes
    const activeIds = ids.filter((id): id is LabEngineId => id !== 'COMBINED_LAB' && (pastIdxP1.get(id)?.length ?? 0) >= 12);
    for (const idA of activeIds) {
      pairwiseCorrelationMatrix[idA] = {};
      const mapA = new Map(pastIdxP1.get(idA)!.map((x) => [x.targetIdx, x.p1]));
      let maxAbsCorr = 0;
      for (const idB of activeIds) {
        if (idA === idB) {
          pairwiseCorrelationMatrix[idA][idB] = 1.0;
          continue;
        }
        const xs: number[] = [];
        const ys: number[] = [];
        for (const itemB of pastIdxP1.get(idB)!) {
          const vA = mapA.get(itemB.targetIdx);
          if (vA !== undefined) {
            xs.push(vA);
            ys.push(itemB.p1);
          }
        }
        const corr = pearsonCorrelation(xs, ys);
        pairwiseCorrelationMatrix[idA][idB] = corr;
        if (idA !== 'POISSON_DIXON_COLES' && corr > 0.72) {
          maxAbsCorr = Math.max(maxAbsCorr, corr);
        }
      }
      correlationPenalty[idA] = maxAbsCorr > 0.72 ? round2(clamp(1 - (maxAbsCorr - 0.72) * 1.6, 0.35, 1.0)) : 1.0;
    }

    // Optimisation convexe Simplex-LogLoss (Exponentiated Gradient / Hedge) sur les prédictions strictement passées communes
    const optimalSimplexWeights1N2: Partial<Record<LabEngineId, number>> = {};
    let simplexSampleSize1N2 = 0;
    const simplexCandidates = activeIds.filter((id) => (onlineIdx1N2.get(id)?.length ?? 0) >= 20);
    if (simplexCandidates.length >= 2) {
      const maps = simplexCandidates.map((id) => new Map(onlineIdx1N2.get(id)!.map((r) => [r.targetIdx, r])));
      const commonKeys: number[] = [];
      for (const k of maps[0].keys()) {
        if (maps.every((mp) => mp.has(k))) commonKeys.push(k);
      }
      simplexSampleSize1N2 = commonKeys.length;
      if (commonKeys.length >= 20) {
        const mCnt = simplexCandidates.length;
        // Prior strictement passé basé sur le LogLoss individuel (évite de tirer les bons moteurs vers 1/m)
        const pastLls = simplexCandidates.map((id) => pastLogLoss1N2[id]?.logLoss ?? 1.12);
        const minLl = Math.min(...pastLls);
        const priorRaw = pastLls.map((ll) => Math.exp(-18 * (ll - minLl)));
        const priorSum = priorRaw.reduce((a, b) => a + b, 0);
        const priorW = priorRaw.map((v) => v / Math.max(1e-9, priorSum));

        const w = priorW.slice();
        const lr = 0.85;
        for (let iter = 0; iter < 60; iter++) {
          const grad = new Array(mCnt).fill(0);
          for (const k of commonKeys) {
            let pMix = 0;
            for (let j = 0; j < mCnt; j++) {
              const row = maps[j].get(k)!;
              pMix += w[j] * row.p[row.y];
            }
            const invMix = 1 / Math.max(1e-5, pMix);
            for (let j = 0; j < mCnt; j++) {
              const row = maps[j].get(k)!;
              grad[j] -= row.p[row.y] * invMix;
            }
          }
          const invN = 1 / commonKeys.length;
          let sumW = 0;
          for (let j = 0; j < mCnt; j++) {
            // Multiplicative weights update (préserve w_j >= 0, ∑ w_j = 1)
            w[j] = w[j] * Math.exp(-lr * (grad[j] * invN));
            sumW += w[j];
          }
          for (let j = 0; j < mCnt; j++) w[j] /= Math.max(1e-9, sumW);
        }
        // Régularisation douce vers le prior past-only (performance LogLoss) quand l'échantillon < 80
        const alpha = commonKeys.length / (commonKeys.length + 45);
        for (let j = 0; j < mCnt; j++) {
          optimalSimplexWeights1N2[simplexCandidates[j]] = round4(w[j] * alpha + priorW[j] * (1 - alpha));
        }
      }
    }

    return {
      temperatures1N2,
      temperaturesO25,
      temperaturesBtts,
      pastLogLoss1N2,
      pastLogLossO25,
      pastLogLossBtts,
      optimalSimplexWeights1N2,
      simplexSampleSize1N2,
      correlationPenalty,
      pairwiseCorrelationMatrix,
    };
  };

  const recordAcc = (
    acc: Acc,
    p1Pct: number,
    pxPct: number,
    p2Pct: number,
    o25Pct: number | null,
    bttsPct: number | null,
    ftH: number,
    ftA: number,
  ) => {
    const [np1, npx, np2] = normalize3Unit(p1Pct / 100, pxPct / 100, p2Pct / 100);
    const y0 = ftH > ftA ? 1 : 0;
    const y1 = ftH === ftA ? 1 : 0;
    const y2 = ftH < ftA ? 1 : 0;
    acc.brier1N2 += (np1 - y0) ** 2 + (npx - y1) ** 2 + (np2 - y2) ** 2;
    const pTrue = y0 ? np1 : y1 ? npx : np2;
    acc.ll1N2 += -Math.log(Math.max(1e-6, pTrue));
    const predMax = Math.max(np1, npx, np2);
    const predClass = predMax === np1 ? 0 : predMax === np2 ? 2 : 1;
    const actualClass = y0 ? 0 : y2 ? 2 : 1;
    const hit = predClass === actualClass ? 1 : 0;
    if (hit) acc.hits1N2++;
    acc.predMaxSum += predMax * 100;
    const binIdx = Math.min(4, Math.floor(predMax * 5));
    acc.bins[binIdx].cnt++;
    acc.bins[binIdx].predSum += predMax * 100;
    acc.bins[binIdx].hitSum += hit * 100;
    acc.n++;

    if (o25Pct !== null) {
      const po = clamp(o25Pct / 100, 0.005, 0.995);
      const yo = ftH + ftA >= 3 ? 1 : 0;
      acc.brierO25 += (po - yo) ** 2;
      acc.llO25 += -(yo * Math.log(po) + (1 - yo) * Math.log(1 - po));
      if ((po >= 0.5 ? 1 : 0) === yo) acc.hitsO25++;
      acc.nO25++;
    }
    if (bttsPct !== null) {
      const pb = clamp(bttsPct / 100, 0.005, 0.995);
      const yb = ftH > 0 && ftA > 0 ? 1 : 0;
      acc.brierBtts += (pb - yb) ** 2;
      acc.llBtts += -(yb * Math.log(pb) + (1 - yb) * Math.log(1 - pb));
      if ((pb >= 0.5 ? 1 : 0) === yb) acc.hitsBtts++;
      acc.nBtts++;
    }
  };

  let eligibleTargets = 0;
  let evalFirstUtc: string | null = null;
  let evalLastUtc: string | null = null;
  let lastWeights: CombinedFinalReport['modelWeights'] = [];
  let cachedCalState: DynamicCalibrationState | null = null;
  let cachedCalAt = -999;
  for (let i = startIdx; i < allClean.length; i++) {
    const target = allClean[i];
    const priorRaw = allClean
      .slice(0, i)
      .filter((m) => m.tsMs < target.tsMs)
      .map((p) => ({
        id: p.id,
        utcDate: p.utcDate,
        status: 'FINISHED',
        competition: { code: p.competitionCode, name: p.competitionName },
        homeTeam: { id: p.homeTeamId, name: p.homeTeamName },
        awayTeam: { id: p.awayTeamId, name: p.awayTeamName },
        score: {
          fullTime: { home: p.ftHome, away: p.ftAway },
          halfTime: p.htHome !== null && p.htAway !== null ? { home: p.htHome, away: p.htAway } : undefined,
        },
      }));

    // État de calibration & pondération STRICTEMENT antérieur à ce match !
    // Réactualisation tous les 4 matchs après 20 observations (zéro fuite future, CPU réduit ×4 sur Render Free).
    if (eligibleTargets >= 10 && (!cachedCalState || eligibleTargets < 24 || eligibleTargets - cachedCalAt >= 4)) {
      cachedCalState = buildOnlineCalState();
      cachedCalAt = eligibleTargets;
    }
    const calStateBefore = eligibleTargets >= 10 ? cachedCalState : null;

    // Évaluer d'abord les moteurs BRUTS pour alimenter onlineCalibration sans double-température
    const lab = runSevenEngineLabAnalysis({
      match: {
        id: target.id,
        utcDate: target.utcDate,
        competition: { code: target.competitionCode, name: target.competitionName },
        homeTeam: { id: target.homeTeamId, name: target.homeTeamName },
        awayTeam: { id: target.awayTeamId, name: target.awayTeamName },
      },
      finishedHistory: priorRaw,
      monteCarloSims: mcSims,
      referenceTimeMs: target.tsMs,
      calibrationState: calStateBefore,
    });

    if (lab.comparator.availableEnginesCount === 0) continue;
    eligibleTargets++;
    if (!evalFirstUtc) evalFirstUtc = target.utcDate;
    evalLastUtc = target.utcDate;
    lastWeights = lab.combinedReport.modelWeights;

    const actualY: 0 | 1 | 2 = target.ftHome > target.ftAway ? 0 : target.ftHome === target.ftAway ? 1 : 2;
    const actualO25: 0 | 1 = target.ftHome + target.ftAway >= 3 ? 1 : 0;
    const actualBtts: 0 | 1 = target.ftHome > 0 && target.ftAway > 0 ? 1 : 0;

    const priorStrict = allClean.slice(0, i).filter((m) => m.tsMs < target.tsMs);
    const baseProfile = computeAdaptiveLeagueProfile(priorStrict, target.competitionCode, target.tsMs);
    const [bp1, bpx, bp2] = normalize3Unit(baseProfile.homeWinRate, baseProfile.drawRate, baseProfile.awayWinRate);
    const y0Base = actualY === 0 ? 1 : 0;
    const y1Base = actualY === 1 ? 1 : 0;
    const y2Base = actualY === 2 ? 1 : 0;
    const targetBaseBrier = (bp1 - y0Base) ** 2 + (bpx - y1Base) ** 2 + (bp2 - y2Base) ** 2;
    baseBrier1N2 += targetBaseBrier;
    baseLl1N2 += -Math.log(Math.max(1e-6, actualY === 0 ? bp1 : actualY === 1 ? bpx : bp2));
    const bMax = Math.max(bp1, bpx, bp2);
    if ((bMax === bp1 ? 0 : bMax === bp2 ? 2 : 1) === actualY) baseHits1N2++;
    const bo25 = clamp(baseProfile.over25Rate, 0.005, 0.995);
    baseBrierO25 += (bo25 - actualO25) ** 2;
    baseLlO25 += -(actualO25 * Math.log(bo25) + (1 - actualO25) * Math.log(1 - bo25));
    const bbtts = clamp(baseProfile.bttsRate, 0.005, 0.995);
    baseBrierBtts += (bbtts - actualBtts) ** 2;
    baseLlBtts += -(actualBtts * Math.log(bbtts) + (1 - actualBtts) * Math.log(1 - bbtts));
    baseN++;

    for (const eng of lab.engines) {
      if (!eng.available || eng.prob1 === null || eng.probX === null || eng.prob2 === null) continue;
      recordAcc(accMap.get(eng.id)!, eng.prob1, eng.probX, eng.prob2, eng.over2_5, eng.bttsYes, target.ftHome, target.ftAway);
      const tApplied1 = calStateBefore?.temperatures1N2?.[eng.id] ?? 1.0;
      const raw1 = applyTemperature3(normalize3Unit(eng.prob1, eng.probX, eng.prob2), 1 / tApplied1);
      online1N2.get(eng.id)!.push({ p: raw1, y: actualY });
      pastIdxP1.get(eng.id)!.push({ targetIdx: eligibleTargets, p1: raw1[0] });
      onlineIdx1N2.get(eng.id)!.push({ targetIdx: eligibleTargets, p: raw1, y: actualY });
      if (eng.over2_5 !== null) {
        const tO = calStateBefore?.temperaturesO25?.[eng.id] ?? 1.0;
        onlineO25.get(eng.id)!.push({ p: clamp(applyTemperatureBinary(eng.over2_5 / 100, 1 / tO), 0.005, 0.995), y: actualO25 });
      }
      if (eng.bttsYes !== null) {
        const tB = calStateBefore?.temperaturesBtts?.[eng.id] ?? 1.0;
        onlineBtts.get(eng.id)!.push({ p: clamp(applyTemperatureBinary(eng.bttsYes / 100, 1 / tB), 0.005, 0.995), y: actualBtts });
      }
    }

    const cr = lab.combinedReport;
    if (cr.prob1 !== null && cr.probX !== null && cr.prob2 !== null) {
      const o25Comb = cr.overUnderLines.find((l) => l.line === 2.5)?.overPct ?? null;
      recordAcc(accMap.get('COMBINED_LAB')!, cr.prob1, cr.probX, cr.prob2, o25Comb, cr.bttsYes, target.ftHome, target.ftAway);
      const tComb1 = cr.calibrationApplied?.temperature1N2 ?? 1.0;
      online1N2.get('COMBINED_LAB')!.push({ p: applyTemperature3(normalize3Unit(cr.prob1, cr.probX, cr.prob2), 1 / tComb1), y: actualY });
      if (o25Comb !== null) {
        const tCombO = cr.calibrationApplied?.temperatureO25 ?? 1.0;
        onlineO25.get('COMBINED_LAB')!.push({ p: clamp(applyTemperatureBinary(o25Comb / 100, 1 / tCombO), 0.005, 0.995), y: actualO25 });
      }
      if (cr.bttsYes !== null) {
        const tCombB = cr.calibrationApplied?.temperatureBtts ?? 1.0;
        onlineBtts.get('COMBINED_LAB')!.push({ p: clamp(applyTemperatureBinary(cr.bttsYes / 100, 1 / tCombB), 0.005, 0.995), y: actualBtts });
      }

      // Suivi par compétition
      const compKey = target.competitionCode || 'AUTRE';
      const cs = compStats.get(compKey) || { n: 0, bBrier: 0, bN: 0, pBrier: 0, pN: 0, cBrier: 0, cLl: 0, cHits: 0, cN: 0 };
      cs.n++;
      cs.bBrier += targetBaseBrier;
      cs.bN++;
      const [cp1, cpx, cp2] = normalize3Unit(cr.prob1 / 100, cr.probX / 100, cr.prob2 / 100);
      const y0 = actualY === 0 ? 1 : 0;
      const y1 = actualY === 1 ? 1 : 0;
      const y2 = actualY === 2 ? 1 : 0;
      cs.cBrier += (cp1 - y0) ** 2 + (cpx - y1) ** 2 + (cp2 - y2) ** 2;
      cs.cLl += -Math.log(Math.max(1e-6, actualY === 0 ? cp1 : actualY === 1 ? cpx : cp2));
      const cPredMax = Math.max(cp1, cpx, cp2);
      if ((cPredMax === cp1 ? 0 : cPredMax === cp2 ? 2 : 1) === actualY) cs.cHits++;
      cs.cN++;

      const engA = lab.engines.find((e) => e.id === 'POISSON_DIXON_COLES');
      if (engA?.available && engA.prob1 !== null && engA.probX !== null && engA.prob2 !== null) {
        const [ap1, apx, ap2] = normalize3Unit(engA.prob1 / 100, engA.probX / 100, engA.prob2 / 100);
        cs.pBrier += (ap1 - y0) ** 2 + (apx - y1) ** 2 + (ap2 - y2) ** 2;
        cs.pN++;
      }
      compStats.set(compKey, cs);

      // Suivi Handicaps réels (AH 0 DNB, AH -0.5, EH -1)
      const pHomeNoDraw = cp1 / Math.max(1e-6, cp1 + cp2);
      if (target.ftHome === target.ftAway) {
        ah0Pushes++;
      } else {
        ah0Settled++;
        const actualHome = target.ftHome > target.ftAway ? 1 : 0;
        ah0Brier += (pHomeNoDraw - actualHome) ** 2;
        if ((pHomeNoDraw >= 0.5 ? 1 : 0) === actualHome) ah0Hits++;
      }
      ah05Count++;
      const actualAh05 = target.ftHome > target.ftAway ? 1 : 0;
      ah05Brier += (cp1 - actualAh05) ** 2;
      if ((cp1 >= 0.5 ? 1 : 0) === actualAh05) ah05Hits++;

      if (lab.handicapAnalysis?.available) {
        const ehM1 = lab.handicapAnalysis.european?.find((eh) => eh.line === -1);
        if (ehM1) {
          eh1Count++;
          const [ep1, epx, ep2] = normalize3Unit(ehM1.homePct / 100, ehM1.drawPct / 100, ehM1.awayPct / 100);
          const margin = target.ftHome - target.ftAway;
          const actEh = margin >= 2 ? 0 : margin === 1 ? 1 : 2;
          eh1Brier += (ep1 - (actEh === 0 ? 1 : 0)) ** 2 + (epx - (actEh === 1 ? 1 : 0)) ** 2 + (ep2 - (actEh === 2 ? 1 : 0)) ** 2;
          const epMax = Math.max(ep1, epx, ep2);
          if ((epMax === ep1 ? 0 : epMax === ep2 ? 2 : 1) === actEh) eh1Hits++;
        }
      }

      // Suivi Scores Exacts Top 1 / 3 / 5 / 10
      if (cr.coherentTop10Scores.length > 0) {
        esCount++;
        const actualScore = `${target.ftHome} - ${target.ftAway}`;
        const t1 = cr.coherentTop10Scores[0];
        esDistinct.add(t1.score);
        if (t1.score === '1 - 1') es11Cnt++;
        const idxHit = cr.coherentTop10Scores.findIndex((s) => s.score === actualScore);
        if (idxHit === 0) esTop1++;
        if (idxHit >= 0 && idxHit < 3) esTop3++;
        if (idxHit >= 0 && idxHit < 5) esTop5++;
        if (idxHit >= 0 && idxHit < 10) esTop10++;
        const exactMatch = idxHit >= 0 ? cr.coherentTop10Scores[idxHit].probabilityPct / 100 : 0.004;
        esLl += -Math.log(Math.max(0.002, exactMatch));
      }
    }
  }

  const finalCalState = buildOnlineCalState();

  const avgBaseBrier1N2 = baseN > 0 ? baseBrier1N2 / baseN : null;
  const avgBaseBrierO25 = baseN > 0 ? baseBrierO25 / baseN : null;
  const avgBaseBrierBtts = baseN > 0 ? baseBrierBtts / baseN : null;
  const baselineReference: SimpleBaselineMetrics = {
    name: 'Référence simple (fréquences historiques lissées par compétition)',
    evaluatedCount: baseN,
    brier1N2: avgBaseBrier1N2 !== null ? round4(avgBaseBrier1N2) : null,
    logLoss1N2: baseN > 0 ? round4(baseLl1N2 / baseN) : null,
    hitRate1N2Pct: baseN > 0 ? round1((baseHits1N2 / baseN) * 100) : null,
    brierOver2_5: avgBaseBrierO25 !== null ? round4(avgBaseBrierO25) : null,
    logLossOver2_5: baseN > 0 ? round4(baseLlO25 / baseN) : null,
    brierBtts: avgBaseBrierBtts !== null ? round4(avgBaseBrierBtts) : null,
    logLossBtts: baseN > 0 ? round4(baseLlBtts / baseN) : null,
  };

  const enginesMetrics: EngineBacktestMetrics[] = ids.map((id) => {
    const a = accMap.get(id)!;
    const isExternalMissing = (id === 'XG_MODEL' || id === 'MARKET_ODDS') && a.n === 0;
    const ece =
      a.n > 0
        ? round1(a.bins.reduce((sum, b) => sum + (b.cnt > 0 ? (b.cnt / a.n) * Math.abs(b.predSum / b.cnt - b.hitSum / b.cnt) : 0), 0))
        : null;
    const modelBrier = a.n > 0 ? a.brier1N2 / a.n : null;
    const bss =
      modelBrier !== null && avgBaseBrier1N2 !== null && avgBaseBrier1N2 > 0
        ? round4(1 - modelBrier / avgBaseBrier1N2)
        : null;
    return {
      id,
      name: a.name,
      evaluatedCount: a.n,
      coveragePct: eligibleTargets > 0 ? round1((a.n / eligibleTargets) * 100) : 0,
      brier1N2: modelBrier !== null ? round4(modelBrier) : null,
      logLoss1N2: a.n > 0 ? round4(a.ll1N2 / a.n) : null,
      hitRate1N2Pct: a.n > 0 ? round1((a.hits1N2 / a.n) * 100) : null,
      brierSkillScore1N2: bss,
      brierOver2_5: a.nO25 > 0 ? round4(a.brierO25 / a.nO25) : null,
      logLossOver2_5: a.nO25 > 0 ? round4(a.llO25 / a.nO25) : null,
      hitRateOver2_5Pct: a.nO25 > 0 ? round1((a.hitsO25 / a.nO25) * 100) : null,
      brierBtts: a.nBtts > 0 ? round4(a.brierBtts / a.nBtts) : null,
      logLossBtts: a.nBtts > 0 ? round4(a.llBtts / a.nBtts) : null,
      hitRateBttsPct: a.nBtts > 0 ? round1((a.hitsBtts / a.nBtts) * 100) : null,
      avgCalibrationGapPct: a.n > 0 ? round1(Math.abs(a.predMaxSum / a.n - (a.hits1N2 / a.n) * 100)) : null,
      ecePct: ece,
      note: isExternalMissing
        ? 'DONNÉES INDISPONIBLES dans football-data.org V4 (zéro backtest inventé).'
        : a.n === 0
          ? 'Aucun match éligible sur cette fenêtre.'
          : `${a.n} match(s) évalués hors échantillon.`,
    };
  });

  const poissonAcc = accMap.get('POISSON_DIXON_COLES')!;
  const combAcc = accMap.get('COMBINED_LAB')!;
  const byMarket = [
    {
      market: '1 / N / 2',
      evaluatedCount: combAcc.n,
      baselineBrier: baselineReference.brier1N2,
      poissonBrier: poissonAcc.n > 0 ? round4(poissonAcc.brier1N2 / poissonAcc.n) : null,
      combinedBrier: combAcc.n > 0 ? round4(combAcc.brier1N2 / combAcc.n) : null,
      combinedLogLoss: combAcc.n > 0 ? round4(combAcc.ll1N2 / combAcc.n) : null,
      combinedHitRatePct: combAcc.n > 0 ? round1((combAcc.hits1N2 / combAcc.n) * 100) : null,
    },
    {
      market: 'Plus / Moins 2.5',
      evaluatedCount: combAcc.nO25,
      baselineBrier: baselineReference.brierOver2_5,
      poissonBrier: poissonAcc.nO25 > 0 ? round4(poissonAcc.brierO25 / poissonAcc.nO25) : null,
      combinedBrier: combAcc.nO25 > 0 ? round4(combAcc.brierO25 / combAcc.nO25) : null,
      combinedLogLoss: combAcc.nO25 > 0 ? round4(combAcc.llO25 / combAcc.nO25) : null,
      combinedHitRatePct: combAcc.nO25 > 0 ? round1((combAcc.hitsO25 / combAcc.nO25) * 100) : null,
    },
    {
      market: 'BTTS (Oui / Non)',
      evaluatedCount: combAcc.nBtts,
      baselineBrier: baselineReference.brierBtts,
      poissonBrier: poissonAcc.nBtts > 0 ? round4(poissonAcc.brierBtts / poissonAcc.nBtts) : null,
      combinedBrier: combAcc.nBtts > 0 ? round4(combAcc.brierBtts / combAcc.nBtts) : null,
      combinedLogLoss: combAcc.nBtts > 0 ? round4(combAcc.llBtts / combAcc.nBtts) : null,
      combinedHitRatePct: combAcc.nBtts > 0 ? round1((combAcc.hitsBtts / combAcc.nBtts) * 100) : null,
    },
    {
      market: 'Handicap Asiatique 0 (DNB)',
      evaluatedCount: ah0Settled,
      baselineBrier: null,
      poissonBrier: null,
      combinedBrier: ah0Settled > 0 ? round4(ah0Brier / ah0Settled) : null,
      combinedLogLoss: null,
      combinedHitRatePct: ah0Settled > 0 ? round1((ah0Hits / ah0Settled) * 100) : null,
    },
    {
      market: 'Handicap Asiatique -0.5',
      evaluatedCount: ah05Count,
      baselineBrier: null,
      poissonBrier: null,
      combinedBrier: ah05Count > 0 ? round4(ah05Brier / ah05Count) : null,
      combinedLogLoss: null,
      combinedHitRatePct: ah05Count > 0 ? round1((ah05Hits / ah05Count) * 100) : null,
    },
    {
      market: 'Handicap Européen -1',
      evaluatedCount: eh1Count,
      baselineBrier: null,
      poissonBrier: null,
      combinedBrier: eh1Count > 0 ? round4(eh1Brier / eh1Count) : null,
      combinedLogLoss: null,
      combinedHitRatePct: eh1Count > 0 ? round1((eh1Hits / eh1Count) * 100) : null,
    },
  ];

  const byCompetition = Array.from(compStats.entries())
    .sort((a, b) => b[1].n - a[1].n)
    .map(([code, cs]) => {
      const bAvg = cs.bN > 0 ? cs.bBrier / cs.bN : null;
      const cAvg = cs.cN > 0 ? cs.cBrier / cs.cN : null;
      const bss = bAvg !== null && cAvg !== null && bAvg > 0 ? round4(1 - cAvg / bAvg) : null;
      return {
        competitionCode: code,
        matchesCount: cs.n,
        baselineBrier1N2: bAvg !== null ? round4(bAvg) : null,
        poissonBrier1N2: cs.pN > 0 ? round4(cs.pBrier / cs.pN) : null,
        combinedBrier1N2: cAvg !== null ? round4(cAvg) : null,
        brierSkillScore1N2: bss,
        combinedHitRate1N2Pct: cs.cN > 0 ? round1((cs.cHits / cs.cN) * 100) : null,
        combinedLogLoss1N2: cs.cN > 0 ? round4(cs.cLl / cs.cN) : null,
      };
    });

  const calibrationTemperatures: Record<string, number> = {};
  for (const id of ids) {
    calibrationTemperatures[id] = finalCalState.temperatures1N2[id] ?? 1.0;
  }

  const dynamicWeightsSnapshot = lastWeights.map((w) => ({
    id: w.id,
    normalizedWeightPct: w.normalizedWeightPct,
    pastLogLoss: finalCalState.pastLogLoss1N2[w.id]?.logLoss ?? null,
    correlationPenalty: finalCalState.correlationPenalty[w.id] ?? 1.0,
    method: w.reason.startsWith('Simplex-LL') ? 'SIMPLEX_LOGLOSS' : 'FALLBACK_CONSERVATIVE',
  }));

  const minRecommended = 40;
  const sampleAdequate = eligibleTargets >= minRecommended;

  // Meilleur moteur individuel mesuré sur un échantillon comparable (>= 50% de couverture)
  const singleCandidates = enginesMetrics.filter(
    (e) => e.id !== 'COMBINED_LAB' && e.brier1N2 !== null && e.evaluatedCount >= Math.max(10, Math.floor(eligibleTargets * 0.5)),
  );
  singleCandidates.sort((a, b) => (a.brier1N2 ?? 99) - (b.brier1N2 ?? 99));
  const bestSingle = singleCandidates[0] ?? null;
  const combinedMetric = enginesMetrics.find((e) => e.id === 'COMBINED_LAB') ?? null;
  const combinedBrierVal = combinedMetric?.brier1N2 ?? null;
  const combBssVal = combinedMetric?.brierSkillScore1N2 ?? null;
  const deltaBestSingle =
    combinedBrierVal !== null && bestSingle?.brier1N2 !== null
      ? round4(combinedBrierVal - bestSingle.brier1N2)
      : null;

  // Interdiction stricte de revendiquer une supériorité sans preuve suffisante hors échantillon
  const superiorityClaimAllowed =
    sampleAdequate &&
    combBssVal !== null &&
    combBssVal > 0 &&
    deltaBestSingle !== null &&
    deltaBestSingle <= 0;

  let baselineComparisonSummary: string;
  if (!sampleAdequate) {
    baselineComparisonSummary = `Échantillon insuffisant (${eligibleTargets}/${minRecommended}) : aucune conclusion statistique de supériorité autorisée.`;
  } else if (combBssVal === null || baselineReference.brier1N2 === null || combinedBrierVal === null) {
    baselineComparisonSummary = 'Comparaison à la référence simple indisponible faute de données suffisantes.';
  } else if (combBssVal <= 0) {
    baselineComparisonSummary = `Le rapport combiné (${combinedBrierVal.toFixed(4)}) ne bat PAS la référence simple (${baselineReference.brier1N2.toFixed(4)}, BSS ${(combBssVal * 100).toFixed(1)}%).`;
  } else if (deltaBestSingle !== null && deltaBestSingle > 0 && bestSingle) {
    baselineComparisonSummary = `Le combiné bat la référence simple (BSS +${(combBssVal * 100).toFixed(1)}%), mais reste derrière ${bestSingle.id} (+${deltaBestSingle.toFixed(4)} Brier).`;
  } else {
    baselineComparisonSummary = `Le combiné (${combinedBrierVal.toFixed(4)}) bat la référence simple (${baselineReference.brier1N2.toFixed(4)}, BSS +${(combBssVal * 100).toFixed(1)}%) et égale/bat le meilleur moteur individuel${bestSingle ? ` (${bestSingle.id})` : ''}.`;
  }

  return {
    status: 'OK',
    generatedAtUtc: new Date().toISOString(),
    engineVersion: LAB_ENGINE_VERSION,
    totalFinishedMatchesInput: allClean.length,
    eligibleTargetsCount: eligibleTargets,
    zeroFutureLeakageGuaranteed: true,
    sampleAdequateForConclusions: sampleAdequate,
    minimumRecommendedMatches: minRecommended,
    superiorityClaimAllowed,
    bestSingleEngineId: (bestSingle?.id as LabEngineId) ?? null,
    bestSingleEngineBrier1N2: bestSingle?.brier1N2 ?? null,
    combinedVsBestSingleDeltaBrier: deltaBestSingle,
    baselineReference,
    baselineComparisonSummary,
    engines: enginesMetrics,
    byCompetition,
    byMarket,
    handicapMarketsSummary: {
      asianHandicap0: {
        settledCount: ah0Settled,
        pushCount: ah0Pushes,
        pushRatePct: ah0Settled + ah0Pushes > 0 ? round1((ah0Pushes / (ah0Settled + ah0Pushes)) * 100) : null,
        hitRatePct: ah0Settled > 0 ? round1((ah0Hits / ah0Settled) * 100) : null,
        brier: ah0Settled > 0 ? round4(ah0Brier / ah0Settled) : null,
      },
      asianHandicapMinus05: {
        count: ah05Count,
        hitRatePct: ah05Count > 0 ? round1((ah05Hits / ah05Count) * 100) : null,
        brier: ah05Count > 0 ? round4(ah05Brier / ah05Count) : null,
      },
      europeanHandicapMinus1: {
        count: eh1Count,
        hitRatePct: eh1Count > 0 ? round1((eh1Hits / eh1Count) * 100) : null,
        brier: eh1Count > 0 ? round4(eh1Brier / eh1Count) : null,
      },
    },
    exactScoreSummary: {
      count: esCount,
      top1HitPct: esCount > 0 ? round1((esTop1 / esCount) * 100) : null,
      top3HitPct: esCount > 0 ? round1((esTop3 / esCount) * 100) : null,
      top5HitPct: esCount > 0 ? round1((esTop5 / esCount) * 100) : null,
      top10HitPct: esCount > 0 ? round1((esTop10 / esCount) * 100) : null,
      exactLogLoss: esCount > 0 ? round4(esLl / esCount) : null,
      uniqueTop1Scores: esDistinct.size,
      top1Share11Pct: esCount > 0 ? round1((es11Cnt / esCount) * 100) : null,
    },
    dynamicWeightsSnapshot,
    calibrationTemperatures,
    calibrationBins: [
      '0–20%',
      '20–40%',
      '40–60%',
      '60–80%',
      '80–100%',
    ].map((rangeLabel, idx) => {
      const b = combAcc.bins[idx];
      const avgP = b.cnt > 0 ? round1(b.predSum / b.cnt) : null;
      const hitR = b.cnt > 0 ? round1(b.hitSum / b.cnt) : null;
      return {
        rangeLabel,
        count: b.cnt,
        avgPredictedPct: avgP,
        actualHitRatePct: hitR,
        gapPct: avgP !== null && hitR !== null ? round1(Math.abs(avgP - hitR)) : null,
      };
    }),
    dataPeriod: (() => {
      const fromUtc = allClean.length > 0 ? allClean[0].utcDate : null;
      const toUtc = allClean.length > 0 ? allClean[allClean.length - 1].utcDate : null;
      const spanDays =
        fromUtc && toUtc
          ? Math.max(0, Math.round((new Date(toUtc).getTime() - new Date(fromUtc).getTime()) / (24 * 60 * 60 * 1000)))
          : null;
      return {
        fromUtc,
        toUtc,
        evaluatedFromUtc: evalFirstUtc,
        evaluatedToUtc: evalLastUtc,
        spanDays,
      };
    })(),
    roiSummary: {
      status: 'INDISPONIBLE_SANS_COTES_REELLES',
      roiPct: null,
      reason: 'Aucune cote historique bookmaker réelle n’est fournie par football-data.org V4 — ROI volontairement non calculé (zéro cote inventée).',
    },
    correlationMatrix: finalCalState.pairwiseCorrelationMatrix,
    warning: sampleAdequate
      ? null
      : `Échantillon limité (${eligibleTargets}/${minRecommended} matchs évalués) : ne pas considérer ces chiffres comme une preuve définitive.`,
    disclaimer:
      'Backtest walk-forward chronologique strict (zéro fuite future) avec calibration par température, pondération convexe Simplex-LogLoss et comparaison à une référence simple apprises uniquement sur le passé.',
  };
}
