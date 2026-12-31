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

export interface EnginePredictionCard {
  id: LabEngineId;
  code: string; // 'A'..'G'
  name: string;
  shortName: string;
  family: 'PROBABILISTE' | 'APPRENTISSAGE' | 'QUALITÉ_OCCASIONS' | 'SIMULATION' | 'TACTIQUE' | 'HISTORIQUE' | 'MARCHÉ';
  available: boolean;
  dataAvailabilityStatus: LabAvailability;
  unavailableReason: string | null;
  qualityScore: number; // 0-100 (jamais une probabilité de victoire)
  independenceFactor: number; // 0-1 (poids d'indépendance anti-double-comptage)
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
  diagnostics: Record<string, unknown>;
}

export interface LabComparatorSummary {
  availableEnginesCount: number;
  totalEnginesCount: number;
  enginesUsed: LabEngineId[];
  meanProb1Pct: number | null;
  meanProbXPct: number | null;
  meanProb2Pct: number | null;
  maxSpread1Pct: number | null;
  maxSpreadXPct: number | null;
  maxSpread2Pct: number | null;
  stdDev1Pct: number | null;
  agreementLabel: 'FORT' | 'MODÉRÉ' | 'DIVERGENT' | 'CONTRADICTOIRE' | 'INSUFFISANT';
  favoriteVotes: { home: number; draw: number; away: number };
  unanimousFavorite: '1' | 'N' | '2' | null;
  disagreements: string[];
}

export interface CombinedFinalReport {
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
  independentConfidenceScore: number; // 0-100, isProbability: false
  isProbability: false;
  confidenceLabel: string;
  modelWeights: Array<{ id: LabEngineId; name: string; rawWeight: number; normalizedWeightPct: number; reason: string }>;
  doubleCountingMitigationNote: string;
  strengths: string[];
  weaknesses: string[];
  disagreements: string[];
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
  brierOver2_5: number | null;
  brierBtts: number | null;
  avgCalibrationGapPct: number | null;
  note: string;
}

export interface MultiEngineBacktestResult {
  status: 'OK';
  generatedAtUtc: string;
  totalFinishedMatchesInput: number;
  eligibleTargetsCount: number;
  zeroFutureLeakageGuaranteed: true;
  sampleAdequateForConclusions: boolean;
  minimumRecommendedMatches: number;
  engines: EngineBacktestMetrics[];
  byCompetition: Array<{
    competitionCode: string;
    matchesCount: number;
    poissonBrier1N2: number | null;
    combinedBrier1N2: number | null;
    combinedHitRate1N2Pct: number | null;
  }>;
  byMarket: Array<{
    market: string;
    evaluatedCount: number;
    poissonBrier: number | null;
    combinedBrier: number | null;
    combinedHitRatePct: number | null;
  }>;
  warning: string | null;
  disclaimer: string;
}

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

/**
 * PRNG déterministe reproductible (Mulberry32) pour les simulations Monte-Carlo et Random Forest.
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

/**
 * Tirage exact d'une loi de Poisson(lambda) via algorithme de Knuth (borné pour stabilité).
 */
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
 * Extraction de caractéristiques 100% réelles strictement antérieures à matchTsMs (zéro fuite future).
 */
function extractPastFeatures(
  homeId: number | null,
  homeName: string,
  awayId: number | null,
  awayName: string,
  strictHistory: StrictFinishedMatch[],
  refMs: number,
): { valid: boolean; features: number[]; homeMatches: number; awayMatches: number; homeRestDays: number | null; awayRestDays: number | null } {
  const matchTeam = (m: StrictFinishedMatch, tid: number | null, name: string) => {
    const nl = name.trim().toLowerCase();
    const isH = (tid !== null && m.homeTeamId === tid) || (nl !== '' && m.homeTeamName.toLowerCase() === nl);
    const isA = (tid !== null && m.awayTeamId === tid) || (nl !== '' && m.awayTeamName.toLowerCase() === nl);
    return { matched: isH !== isA, isHome: isH };
  };

  const collect = (tid: number | null, name: string) => {
    const arr: Array<{ gf: number; ga: number; pts: number; isHome: boolean; tsMs: number }> = [];
    for (const m of strictHistory) {
      if (m.tsMs >= refMs) continue;
      const r = matchTeam(m, tid, name);
      if (!r.matched) continue;
      const gf = r.isHome ? m.ftHome : m.ftAway;
      const ga = r.isHome ? m.ftAway : m.ftHome;
      const pts = gf > ga ? 3 : gf === ga ? 1 : 0;
      arr.push({ gf, ga, pts, isHome: r.isHome, tsMs: m.tsMs });
      if (arr.length >= 10) break;
    }
    return arr;
  };

  const hArr = collect(homeId, homeName);
  const aArr = collect(awayId, awayName);
  if (hArr.length < 2 || aArr.length < 2) {
    return { valid: false, features: [], homeMatches: hArr.length, awayMatches: aArr.length, homeRestDays: null, awayRestDays: null };
  }

  const avg = (xs: number[]) => (xs.length > 0 ? xs.reduce((a, b) => a + b, 0) / xs.length : 0);
  const hGf = avg(hArr.map((x) => x.gf));
  const hGa = avg(hArr.map((x) => x.ga));
  const hPts = avg(hArr.map((x) => x.pts)) / 3;
  const aGf = avg(aArr.map((x) => x.gf));
  const aGa = avg(aArr.map((x) => x.ga));
  const aPts = avg(aArr.map((x) => x.pts)) / 3;
  const hVenueArr = hArr.filter((x) => x.isHome);
  const aVenueArr = aArr.filter((x) => !x.isHome);
  const hVenuePts = hVenueArr.length > 0 ? avg(hVenueArr.map((x) => x.pts)) / 3 : hPts;
  const aVenuePts = aVenueArr.length > 0 ? avg(aVenueArr.map((x) => x.pts)) / 3 : aPts;

  const hRest = hArr[0] ? clamp((refMs - hArr[0].tsMs) / 86_400_000, 0, 30) : null;
  const aRest = aArr[0] ? clamp((refMs - aArr[0].tsMs) / 86_400_000, 0, 30) : null;
  const restDiff = hRest !== null && aRest !== null ? clamp((hRest - aRest) / 14, -1, 1) : 0;

  return {
    valid: true,
    homeMatches: hArr.length,
    awayMatches: aArr.length,
    homeRestDays: hRest !== null ? round1(hRest) : null,
    awayRestDays: aRest !== null ? round1(aRest) : null,
    features: [
      clamp(hPts - aPts, -1, 1),
      clamp((hGf - hGa) / 3, -1.5, 1.5),
      clamp((aGf - aGa) / 3, -1.5, 1.5),
      clamp((hGf + aGa - (aGf + hGa)) / 4, -1.5, 1.5),
      clamp(hVenuePts - aVenuePts, -1, 1),
      clamp((hGf + aGf + hGa + aGa) / 10, 0, 1.5),
      restDiff,
    ],
  };
}

/**
 * Régression logistique multinomiale (softmax 3 classes : 1 / N / 2) entraînée avec régularisation L2.
 */
function trainAndPredictLogisticSoftmax(
  trainX: number[][],
  trainY: number[], // 0=1, 1=N, 2=2
  targetX: number[],
): [number, number, number] {
  const numFeatures = targetX.length;
  const weights = [
    new Array(numFeatures).fill(0),
    new Array(numFeatures).fill(0),
    new Array(numFeatures).fill(0),
  ];
  const bias = [0.22, -0.18, -0.04]; // léger prior empirique football (domicile > nul/extérieur)
  const lr = 0.08;
  const l2 = 0.08;
  const epochs = 140;

  const softmax = (logits: [number, number, number]): [number, number, number] => {
    const mx = Math.max(logits[0], logits[1], logits[2]);
    const e0 = Math.exp(logits[0] - mx);
    const e1 = Math.exp(logits[1] - mx);
    const e2 = Math.exp(logits[2] - mx);
    const sum = e0 + e1 + e2;
    return [e0 / sum, e1 / sum, e2 / sum];
  };

  for (let ep = 0; ep < epochs; ep++) {
    const gW = [
      new Array(numFeatures).fill(0),
      new Array(numFeatures).fill(0),
      new Array(numFeatures).fill(0),
    ];
    const gB = [0, 0, 0];
    for (let i = 0; i < trainX.length; i++) {
      const x = trainX[i];
      const y = trainY[i];
      const logits: [number, number, number] = [bias[0], bias[1], bias[2]];
      for (let c = 0; c < 3; c++) {
        for (let f = 0; f < numFeatures; f++) logits[c] += weights[c][f] * x[f];
      }
      const p = softmax(logits);
      for (let c = 0; c < 3; c++) {
        const diff = p[c] - (c === y ? 1 : 0);
        gB[c] += diff;
        for (let f = 0; f < numFeatures; f++) gW[c][f] += diff * x[f];
      }
    }
    const invN = 1 / Math.max(1, trainX.length);
    for (let c = 0; c < 3; c++) {
      bias[c] -= lr * gB[c] * invN;
      for (let f = 0; f < numFeatures; f++) {
        weights[c][f] -= lr * (gW[c][f] * invN + l2 * weights[c][f]);
      }
    }
  }

  const outLogits: [number, number, number] = [bias[0], bias[1], bias[2]];
  for (let c = 0; c < 3; c++) {
    for (let f = 0; f < numFeatures; f++) outLogits[c] += weights[c][f] * targetX[f];
  }
  return softmax(outLogits);
}

/**
 * Random Forest compact et déterministe (bagging + sous-échantillonnage de variables) de 25 arbres de profondeur 2.
 */
interface DecisionStumpNode {
  leafProbs?: [number, number, number];
  featureIdx?: number;
  threshold?: number;
  left?: DecisionStumpNode;
  right?: DecisionStumpNode;
}

function classProbs(labels: number[]): [number, number, number] {
  // Lissage de Laplace (+1) pour éviter les probabilités extrêmes 0/1
  let c0 = 1;
  let c1 = 1;
  let c2 = 1;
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
  const inv = 1 / labels.length;
  return 1 - ((c0 * inv) ** 2 + (c1 * inv) ** 2 + (c2 * inv) ** 2);
}

function buildSmallTree(
  X: number[][],
  Y: number[],
  depth: number,
  maxDepth: number,
  rng: () => number,
): DecisionStumpNode {
  if (depth >= maxDepth || Y.length < 8) {
    return { leafProbs: classProbs(Y) };
  }
  const numFeatures = X[0]?.length || 0;
  const candidateFeatures: number[] = [];
  const sampleCount = Math.max(2, Math.floor(Math.sqrt(numFeatures)));
  while (candidateFeatures.length < Math.min(numFeatures, sampleCount)) {
    const f = Math.floor(rng() * numFeatures);
    if (!candidateFeatures.includes(f)) candidateFeatures.push(f);
  }

  let bestGain = 0;
  let bestF = -1;
  let bestT = 0;
  const parentGini = giniImpurity(Y);

  for (const f of candidateFeatures) {
    const vals = X.map((r) => r[f]).sort((a, b) => a - b);
    const quantiles = [0.25, 0.5, 0.75];
    for (const q of quantiles) {
      const t = vals[Math.min(vals.length - 1, Math.floor(vals.length * q))];
      const leftY: number[] = [];
      const rightY: number[] = [];
      for (let i = 0; i < Y.length; i++) {
        if (X[i][f] <= t) leftY.push(Y[i]);
        else rightY.push(Y[i]);
      }
      if (leftY.length < 4 || rightY.length < 4) continue;
      const gWeighted =
        (leftY.length / Y.length) * giniImpurity(leftY) +
        (rightY.length / Y.length) * giniImpurity(rightY);
      const gain = parentGini - gWeighted;
      if (gain > bestGain) {
        bestGain = gain;
        bestF = f;
        bestT = t;
      }
    }
  }

  if (bestF === -1 || bestGain < 0.002) {
    return { leafProbs: classProbs(Y) };
  }

  const leftX: number[][] = [];
  const leftY: number[] = [];
  const rightX: number[][] = [];
  const rightY: number[] = [];
  for (let i = 0; i < Y.length; i++) {
    if (X[i][bestF] <= bestT) {
      leftX.push(X[i]);
      leftY.push(Y[i]);
    } else {
      rightX.push(X[i]);
      rightY.push(Y[i]);
    }
  }
  return {
    featureIdx: bestF,
    threshold: bestT,
    left: buildSmallTree(leftX, leftY, depth + 1, maxDepth, rng),
    right: buildSmallTree(rightX, rightY, depth + 1, maxDepth, rng),
  };
}

function predictTree(node: DecisionStumpNode, x: number[]): [number, number, number] {
  if (node.leafProbs || node.featureIdx === undefined || node.threshold === undefined) {
    return node.leafProbs || [0.34, 0.33, 0.33];
  }
  if (x[node.featureIdx] <= node.threshold && node.left) return predictTree(node.left, x);
  if (node.right) return predictTree(node.right, x);
  return [0.34, 0.33, 0.33];
}

function trainAndPredictRandomForest(
  trainX: number[][],
  trainY: number[],
  targetX: number[],
  seed: number,
  numTrees = 25,
): [number, number, number] {
  const rng = createSeededRng(seed);
  let sum0 = 0;
  let sum1 = 0;
  let sum2 = 0;
  for (let t = 0; t < numTrees; t++) {
    const bagX: number[][] = [];
    const bagY: number[] = [];
    for (let i = 0; i < trainX.length; i++) {
      const idx = Math.floor(rng() * trainX.length);
      bagX.push(trainX[idx]);
      bagY.push(trainY[idx]);
    }
    const tree = buildSmallTree(bagX, bagY, 0, 2, rng);
    const p = predictTree(tree, targetX);
    sum0 += p[0];
    sum1 += p[1];
    sum2 += p[2];
  }
  return [sum0 / numTrees, sum1 / numTrees, sum2 / numTrees];
}

/**
 * Exécute les 7 moteurs indépendants, le comparateur et le rapport final combiné.
 * Aucune donnée inventée : les moteurs sans source réelle (ex: xG, cotes) sont marqués INDISPONIBLE.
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
  realXg?: RealXgInput | null;
  realOdds?: RealOddsInput | null;
  monteCarloSims?: number;
  seedOverride?: number;
  referenceTimeMs?: number;
}): LabFullAnalysisResult {
  const refMs =
    params.referenceTimeMs ??
    (params.match.utcDate ? new Date(params.match.utcDate).getTime() : Date.now());
  const safeRefMs = Number.isFinite(refMs) ? refMs : Date.now();
  const homeName = String(params.match.homeTeam?.name || 'Équipe Domicile').trim();
  const awayName = String(params.match.awayTeam?.name || 'Équipe Extérieur').trim();
  const homeId = params.match.homeTeam?.id ? Number(params.match.homeTeam.id) : null;
  const awayId = params.match.awayTeam?.id ? Number(params.match.awayTeam.id) : null;
  const strictHistory = filterStrictFinishedMatches(params.finishedHistory, safeRefMs);

  // ---- MOTEUR A : POISSON / DIXON-COLES (grille adaptative minimum 13×13) ----
  const v2 = computeV2MatchParameters(
    {
      id: params.match.id ?? null,
      utcDate: params.match.utcDate || new Date(safeRefMs).toISOString(),
      competition: {
        code: params.match.competition?.code || '',
        name: params.match.competition?.name || 'Compétition Officielle',
      },
      homeTeam: { id: homeId, name: homeName },
      awayTeam: { id: awayId, name: awayName },
    },
    params.finishedHistory,
    { referenceTimeMs: safeRefMs },
  );

  const dc = v2.dixonColes;
  const poissonHasEnough = v2.homeExtended.matchesCount10 >= 2 && v2.awayExtended.matchesCount10 >= 2;
  const engineA: EnginePredictionCard = poissonHasEnough
    ? {
        id: 'POISSON_DIXON_COLES',
        code: 'A',
        name: 'Poisson / Dixon-Coles',
        shortName: 'Poisson-DC',
        family: 'PROBABILISTE',
        available: true,
        dataAvailabilityStatus:
          v2.homeExtended.matchesCount10 >= 5 && v2.awayExtended.matchesCount10 >= 5 ? 'DISPONIBLE' : 'PARTIEL',
        unavailableReason: null,
        qualityScore: Math.min(
          92,
          Math.round(
            35 +
              Math.min(10, v2.homeExtended.matchesCount10) * 2.5 +
              Math.min(10, v2.awayExtended.matchesCount10) * 2.5 +
              (v2.hasRealHT ? 7 : 0),
          ),
        ),
        independenceFactor: 1.0,
        prob1: dc.p1,
        probX: dc.px,
        prob2: dc.p2,
        sumCheckPct: round1(dc.p1 + dc.px + dc.p2),
        bttsYes: dc.bttsPct,
        over1_5: dc.overUnderLines.find((l) => l.line === 1.5)?.overPct ?? null,
        over2_5: dc.overUnderLines.find((l) => l.line === 2.5)?.overPct ?? null,
        over3_5: dc.overUnderLines.find((l) => l.line === 3.5)?.overPct ?? null,
        expectedGoalsHome: v2.lambdaHome,
        expectedGoalsAway: v2.lambdaAway,
        top10Scores: dc.top10Scores.map((s) => ({
          score: `${s.home} - ${s.away}`,
          home: s.home,
          away: s.away,
          probabilityPct: round2(s.prob * 100),
        })),
        summaryNote: `Grille ${dc.gridDimensions} • λ=${v2.lambdaHome.toFixed(2)}/${v2.lambdaAway.toFixed(2)} • ρ=${dc.rho} (${v2.rhoCalibration?.method || 'régularisé'}).`,
        strengths: [
          `Distribution exacte normalisée (${dc.gridDimensions}, masse ${dc.probabilityMassCapturedPct}%).`,
          'Correction Dixon-Coles sur petits scores et régularisation bayésienne empirique.',
        ],
        limitations: ['Ne capte ni blessures, ni compositions officielles, ni fatigue hors calendrier.'],
        diagnostics: {
          gridDimensions: dc.gridDimensions,
          rhoApplied: dc.rho,
          independentPoissonDeltaDrawPct: v2.independentPoisson?.deltaDrawPct ?? 0,
          homeMatchesUsed: v2.homeExtended.matchesCount10,
          awayMatchesUsed: v2.awayExtended.matchesCount10,
        },
      }
    : {
        id: 'POISSON_DIXON_COLES',
        code: 'A',
        name: 'Poisson / Dixon-Coles',
        shortName: 'Poisson-DC',
        family: 'PROBABILISTE',
        available: false,
        dataAvailabilityStatus: 'INDISPONIBLE',
        unavailableReason: `Historique officiel insuffisant (${v2.homeExtended.matchesCount10}M Dom / ${v2.awayExtended.matchesCount10}M Ext, minimum 2M par équipe).`,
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
        diagnostics: { homeMatchesUsed: v2.homeExtended.matchesCount10, awayMatchesUsed: v2.awayExtended.matchesCount10 },
      };

  // ---- MOTEUR B : MACHINE LEARNING (Régression logistique + Random Forest, strictement passé) ----
  const targetFeat = extractPastFeatures(homeId, homeName, awayId, awayName, strictHistory, safeRefMs);
  const trainX: number[][] = [];
  const trainY: number[] = [];
  const chronoAsc = [...strictHistory].sort((a, b) => a.tsMs - b.tsMs);
  for (let i = 0; i < chronoAsc.length; i++) {
    const m = chronoAsc[i];
    const priorDesc = chronoAsc.slice(0, i).reverse();
    const feat = extractPastFeatures(m.homeTeamId, m.homeTeamName, m.awayTeamId, m.awayTeamName, priorDesc, m.tsMs);
    if (!feat.valid) continue;
    trainX.push(feat.features);
    trainY.push(m.ftHome > m.ftAway ? 0 : m.ftHome === m.ftAway ? 1 : 2);
  }
  const mlMinSamples = 25;
  let engineB: EnginePredictionCard;
  const baseSeed = params.seedOverride ?? hashSeed(`${homeId ?? homeName}|${awayId ?? awayName}|${params.match.utcDate || ''}`);
  if (targetFeat.valid && trainX.length >= mlMinSamples) {
    const lrProbs = trainAndPredictLogisticSoftmax(trainX, trainY, targetFeat.features);
    const rfProbs = trainAndPredictRandomForest(trainX, trainY, targetFeat.features, baseSeed + 17, 25);
    const blend = normalize3Pct((lrProbs[0] + rfProbs[0]) / 2, (lrProbs[1] + rfProbs[1]) / 2, (lrProbs[2] + rfProbs[2]) / 2);
    engineB = {
      id: 'MACHINE_LEARNING',
      code: 'B',
      name: 'Machine Learning (LogReg + Random Forest)',
      shortName: 'ML (LR+RF)',
      family: 'APPRENTISSAGE',
      available: true,
      dataAvailabilityStatus: trainX.length >= 80 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: Math.min(84, Math.round(32 + Math.min(200, trainX.length) * 0.25)),
      independenceFactor: 0.9,
      prob1: blend.p1,
      probX: blend.px,
      prob2: blend.p2,
      sumCheckPct: blend.sum,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: `Entraîné sur ${trainX.length} matchs officiels strictement antérieurs (zéro fuite future).`,
      strengths: [
        'Combine un modèle linéaire régularisé (Régression logistique L2) et non linéaire (Random Forest 25 arbres).',
        'Validation chronologique stricte sans fuite future.',
      ],
      limitations: [
        'Ne produit pas directement la distribution exacte de scores ni O/U.',
        trainX.length < 80 ? `Échantillon d’entraînement encore limité (${trainX.length} matchs).` : 'Limité aux variables publiques football-data.org V4.',
      ],
      diagnostics: {
        trainingMatchesCount: trainX.length,
        logisticRegression: normalize3Pct(lrProbs[0], lrProbs[1], lrProbs[2]),
        randomForest: normalize3Pct(rfProbs[0], rfProbs[1], rfProbs[2]),
        featuresCount: targetFeat.features.length,
      },
    };
  } else {
    engineB = {
      id: 'MACHINE_LEARNING',
      code: 'B',
      name: 'Machine Learning (LogReg + Random Forest)',
      shortName: 'ML (LR+RF)',
      family: 'APPRENTISSAGE',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: `Échantillon historique passé insuffisant (${trainX.length}/${mlMinSamples} matchs exploitables requis pour éviter le surapprentissage).`,
      qualityScore: 0,
      independenceFactor: 0.9,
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
      summaryNote: 'ML désactivé faute d’historique d’entraînement suffisant.',
      strengths: [],
      limitations: [`Minimum ${mlMinSamples} matchs historiques complets requis.`],
      diagnostics: { trainingMatchesCount: trainX.length, minimumRequired: mlMinSamples },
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
    xg!.awayXgFor >= 0 &&
    xg!.homeXgAgainst >= 0 &&
    xg!.awayXgAgainst >= 0;

  let engineC: EnginePredictionCard;
  if (hasValidXg && xg) {
    const xgLamH = clamp((xg.homeXgFor + xg.awayXgAgainst) / 2, 0.2, 4.5);
    const xgLamA = clamp((xg.awayXgFor + xg.homeXgAgainst) / 2, 0.15, 4.2);
    const xgDist = computeDixonColesDistribution(xgLamH, xgLamA, -0.02);
    engineC = {
      id: 'XG_MODEL',
      code: 'C',
      name: 'Modèle Expected Goals (xG)',
      shortName: 'Modèle xG',
      family: 'QUALITÉ_OCCASIONS',
      available: true,
      dataAvailabilityStatus: xg.matchesSample && xg.matchesSample >= 5 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: xg.matchesSample && xg.matchesSample >= 5 ? 86 : 68,
      independenceFactor: 0.95,
      prob1: xgDist.p1,
      probX: xgDist.px,
      prob2: xgDist.p2,
      sumCheckPct: round1(xgDist.p1 + xgDist.px + xgDist.p2),
      bttsYes: xgDist.bttsPct,
      over1_5: xgDist.overUnderLines.find((l) => l.line === 1.5)?.overPct ?? null,
      over2_5: xgDist.overUnderLines.find((l) => l.line === 2.5)?.overPct ?? null,
      over3_5: xgDist.overUnderLines.find((l) => l.line === 3.5)?.overPct ?? null,
      expectedGoalsHome: round2(xgLamH),
      expectedGoalsAway: round2(xgLamA),
      top10Scores: xgDist.top10Scores.map((s) => ({
        score: `${s.home} - ${s.away}`,
        home: s.home,
        away: s.away,
        probabilityPct: round2(s.prob * 100),
      })),
      summaryNote: `Source xG déclarée : ${xg.source || 'Saisie vérifiée'} (xG≠buts réels).`,
      strengths: ['Mesure la qualité réelle des occasions plutôt que la variance des buts inscrits.'],
      limitations: ['Dépend de la fiabilité de la source xG externe fournie.'],
      diagnostics: { source: xg.source || 'Externe vérifiée', matchesSample: xg.matchesSample ?? null },
    };
  } else {
    engineC = {
      id: 'XG_MODEL',
      code: 'C',
      name: 'Modèle Expected Goals (xG)',
      shortName: 'Modèle xG',
      family: 'QUALITÉ_OCCASIONS',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: 'Expected Goals (xG) non fournis par football-data.org V4 — les buts réels ne sont jamais assimilés à des xG.',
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
      summaryNote: 'DONNÉES INDISPONIBLES — fournissez de vrais xG si disponibles depuis une source fiable.',
      strengths: [],
      limitations: ['Aucun xG fictif ou proxy issu des buts réels n’est généré.'],
      diagnostics: { providerSupport: false },
    };
  }

  // ---- MOTEUR D : SIMULATION MONTE-CARLO (graine reproductible Mulberry32) ----
  const nSims = Math.max(1000, Math.min(25000, Math.floor(params.monteCarloSims ?? 10000)));
  let engineD: EnginePredictionCard;
  if (poissonHasEnough) {
    const rng = createSeededRng(baseSeed);
    let w1 = 0;
    let wx = 0;
    let w2 = 0;
    let bttsCnt = 0;
    let o15 = 0;
    let o25 = 0;
    let o35 = 0;
    let gH = 0;
    let gA = 0;
    const scoreCounts = new Map<string, { home: number; away: number; count: number }>();

    // Variance légère de forme (incertitude paramétrique réaliste centrée sur λ)
    for (let s = 0; s < nSims; s++) {
      // Choc multiplicatif symétrique borné (±6% autour de λ)
      const jitterH = 1 + (rng() - 0.5) * 0.12;
      const jitterA = 1 + (rng() - 0.5) * 0.12;
      const h = samplePoisson(v2.lambdaHome * jitterH, rng);
      const a = samplePoisson(v2.lambdaAway * jitterA, rng);
      gH += h;
      gA += a;
      if (h > a) w1++;
      else if (h === a) wx++;
      else w2++;
      if (h > 0 && a > 0) bttsCnt++;
      const tot = h + a;
      if (tot >= 2) o15++;
      if (tot >= 3) o25++;
      if (tot >= 4) o35++;
      const key = `${h} - ${a}`;
      const existing = scoreCounts.get(key);
      if (existing) existing.count++;
      else scoreCounts.set(key, { home: h, away: a, count: 1 });
    }

    const mcProbs = normalize3Pct(w1, wx, w2);
    const top10Mc: ExactScoreEntry[] = Array.from(scoreCounts.entries())
      .sort((a, b) => b[1].count - a[1].count)
      .slice(0, 10)
      .map(([score, info]) => ({
        score,
        home: info.home,
        away: info.away,
        probabilityPct: round2((info.count / nSims) * 100),
      }));
    const sePct = round2(Math.sqrt((0.5 * 0.5) / nSims) * 100);

    engineD = {
      id: 'MONTE_CARLO',
      code: 'D',
      name: 'Simulation Monte-Carlo',
      shortName: 'Monte-Carlo',
      family: 'SIMULATION',
      available: true,
      dataAvailabilityStatus:
        v2.homeExtended.matchesCount10 >= 5 && v2.awayExtended.matchesCount10 >= 5 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: Math.min(88, Math.round(35 + Math.min(10, v2.homeExtended.matchesCount10) * 2.5 + Math.min(10, v2.awayExtended.matchesCount10) * 2.5)),
      // Corrélé à Poisson car partage les taux d'attaque/défense -> facteur réduit pour éviter le double-comptage
      independenceFactor: 0.45,
      prob1: mcProbs.p1,
      probX: mcProbs.px,
      prob2: mcProbs.p2,
      sumCheckPct: mcProbs.sum,
      bttsYes: round1((bttsCnt / nSims) * 100),
      over1_5: round1((o15 / nSims) * 100),
      over2_5: round1((o25 / nSims) * 100),
      over3_5: round1((o35 / nSims) * 100),
      expectedGoalsHome: round2(gH / nSims),
      expectedGoalsAway: round2(gA / nSims),
      top10Scores: top10Mc,
      summaryNote: `${nSims.toLocaleString('fr-FR')} scénarios simulés • graine=${baseSeed} • erreur std ±${sePct}%.`,
      strengths: ['Reproductible exactement grâce à la graine déterministe Mulberry32.', 'Intègre une légère incertitude paramétrique (±6%) autour des taux λ.'],
      limitations: ['Partage les paramètres λ de Poisson (pondéré à 45% pour éviter le double-comptage).'],
      diagnostics: { simulationsCount: nSims, seedUsed: baseSeed, maxStdErrorPct: sePct },
    };
  } else {
    engineD = {
      id: 'MONTE_CARLO',
      code: 'D',
      name: 'Simulation Monte-Carlo',
      shortName: 'Monte-Carlo',
      family: 'SIMULATION',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: 'Historique officiel insuffisant pour paramétrer les simulations Monte-Carlo.',
      qualityScore: 0,
      independenceFactor: 0.45,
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
      diagnostics: { seedUsed: baseSeed },
    };
  }

  // ---- MOTEUR E : ANALYSE TACTIQUE (forme récente, dom/ext, attaque/défense, repos — zéro possession inventée) ----
  let engineE: EnginePredictionCard;
  if (poissonHasEnough && targetFeat.valid) {
    const hPower =
      0.34 * v2.strengths.homeAttackIndex +
      0.24 * (2 - clamp(v2.strengths.homeDefenseIndex, 0.3, 1.9)) +
      0.22 * (v2.homeExtended.weightedAvgGoalsFor ?? 1.2) / 1.5 +
      0.20 * (0.5 + targetFeat.features[4] * 0.5); // avantage dom/ext
    const aPower =
      0.34 * v2.strengths.awayAttackIndex +
      0.24 * (2 - clamp(v2.strengths.awayDefenseIndex, 0.3, 1.9)) +
      0.22 * (v2.awayExtended.weightedAvgGoalsFor ?? 1.1) / 1.5 +
      0.20 * (0.5 - targetFeat.features[4] * 0.5);
    const diff = (hPower - aPower) * 1.45 + 0.16; // avantage terrain modéré
    const restAdj = targetFeat.features[6] * 0.08;
    const rawH = Math.exp(clamp(diff + restAdj, -1.8, 1.8));
    const rawX = Math.exp(-Math.abs(diff) * 0.65 - 0.18);
    const rawA = Math.exp(clamp(-(diff + restAdj), -1.8, 1.8));
    const tacProbs = normalize3Pct(rawH, rawX, rawA);

    engineE = {
      id: 'TACTICAL_ANALYSIS',
      code: 'E',
      name: 'Analyse Tactique & Forme Dom/Ext',
      shortName: 'Tactique',
      family: 'TACTIQUE',
      available: true,
      dataAvailabilityStatus: 'PARTIEL', // toujours PARTIEL sans possession/pressing/compositions
      unavailableReason: null,
      qualityScore: Math.min(72, Math.round(35 + Math.min(5, v2.homeExtended.matchesCount10) * 3.5 + Math.min(5, v2.awayExtended.matchesCount10) * 3.5)),
      independenceFactor: 0.6,
      prob1: tacProbs.p1,
      probX: tacProbs.px,
      prob2: tacProbs.p2,
      sumCheckPct: tacProbs.sum,
      bttsYes: null,
      over1_5: null,
      over2_5: null,
      over3_5: null,
      expectedGoalsHome: null,
      expectedGoalsAway: null,
      top10Scores: [],
      summaryNote: `Indice puissance Dom/Ext + repos (${targetFeat.homeRestDays ?? 'N/D'}j vs ${targetFeat.awayRestDays ?? 'N/D'}j). Possession/compositions indisponibles.`,
      strengths: ['Évalue la dynamique récente, les splits domicile/extérieur et le différentiel de repos réel.'],
      limitations: ['DONNÉES INDISPONIBLES : possession, pressing, tirs, compositions et blessures.'],
      diagnostics: {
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
      name: 'Analyse Tactique & Forme Dom/Ext',
      shortName: 'Tactique',
      family: 'TACTIQUE',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: 'Données récentes insuffisantes pour évaluer la forme tactique domicile/extérieur.',
      qualityScore: 0,
      independenceFactor: 0.6,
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
      summaryNote: 'Forme tactique non calculable (historique insuffisant).',
      strengths: [],
      limitations: ['Possession, tirs et compositions absents du flux gratuit.'],
      diagnostics: {},
    };
  }

  // ---- MOTEUR F : HISTORIQUE H2H (confrontations directes réelles avec pondération temporelle) ----
  const h2hMutual = strictHistory
    .filter((m) => {
      const hMatchA = (homeId !== null && m.homeTeamId === homeId) || m.homeTeamName.toLowerCase() === homeName.toLowerCase();
      const aMatchB = (awayId !== null && m.awayTeamId === awayId) || m.awayTeamName.toLowerCase() === awayName.toLowerCase();
      const hMatchB = (awayId !== null && m.homeTeamId === awayId) || m.homeTeamName.toLowerCase() === awayName.toLowerCase();
      const aMatchA = (homeId !== null && m.awayTeamId === homeId) || m.awayTeamName.toLowerCase() === homeName.toLowerCase();
      return (hMatchA && aMatchB) || (hMatchB && aMatchA);
    })
    .slice(0, 10);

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
    // Lissage bayésien prudent (+1.2 / +1.0 / +1.2) pour éviter 100% / 0% sur 2-3 confrontations
    let wHome = 1.2;
    let wDraw = 1.0;
    let wAway = 1.2;
    let wBtts = 0.5;
    let wO25 = 0.5;
    let wTot = 1.0;
    for (let i = 0; i < h2hMutual.length; i++) {
      const m = h2hMutual[i];
      const wt = h2hRecords[i].weight;
      const isSameOrient =
        (homeId !== null && m.homeTeamId === homeId) || m.homeTeamName.toLowerCase() === homeName.toLowerCase();
      const gh = isSameOrient ? m.ftHome : m.ftAway;
      const ga = isSameOrient ? m.ftAway : m.ftHome;
      if (gh > ga) wHome += wt;
      else if (gh === ga) wDraw += wt;
      else wAway += wt;
      if (gh > 0 && ga > 0) wBtts += wt;
      if (gh + ga >= 3) wO25 += wt;
      wTot += wt;
    }
    const h2hProbs = normalize3Pct(wHome, wDraw, wAway);
    engineF = {
      id: 'H2H_HISTORY',
      code: 'F',
      name: 'Historique Confrontations Directes (H2H)',
      shortName: 'H2H Réel',
      family: 'HISTORIQUE',
      available: true,
      dataAvailabilityStatus: h2hMutual.length >= 4 ? 'DISPONIBLE' : 'PARTIEL',
      unavailableReason: null,
      qualityScore: Math.min(78, 30 + h2hMutual.length * 9),
      independenceFactor: 0.75,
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
      summaryNote: `${h2hMutual.length} confrontation(s) directe(s) officielle(s) pondérée(s) par récence (demi-vie 365j).`,
      strengths: ['Capture les dynamiques stylistiques spécifiques entre les deux clubs.'],
      limitations: [h2hMutual.length < 4 ? 'Échantillon H2H restreint — fort lissage bayésien appliqué.' : 'Les effectifs évoluent entre saisons.'],
      diagnostics: { matchesCount: h2hMutual.length },
    };
  } else {
    engineF = {
      id: 'H2H_HISTORY',
      code: 'F',
      name: 'Historique Confrontations Directes (H2H)',
      shortName: 'H2H Réel',
      family: 'HISTORIQUE',
      available: false,
      dataAvailabilityStatus: h2hMutual.length === 1 ? 'PARTIEL' : 'INDISPONIBLE',
      unavailableReason:
        h2hMutual.length === 1
          ? '1 seule confrontation directe trouvée (insuffisant pour établir une probabilité fiable ; minimum 2 matchs réels).'
          : 'Aucune confrontation directe officielle disponible dans l’historique chargé (zéro historique inventé).',
      qualityScore: 0,
      independenceFactor: 0.75,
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
      diagnostics: { matchesCount: h2hMutual.length },
    };
  }

  // ---- MOTEUR G : ANALYSE DES COTES (probabilités implicites corrigées de la marge bookmaker) ----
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
    const raw1 = 1 / odds.odd1;
    const rawX = 1 / odds.oddX;
    const raw2 = 1 / odds.odd2;
    const bookSum = raw1 + rawX + raw2;
    const marginPct = round2((bookSum - 1) * 100);
    const fair = normalize3Pct(raw1, rawX, raw2);
    const edge1 = engineA.prob1 !== null ? round1(engineA.prob1 - fair.p1) : null;
    const edgeX = engineA.probX !== null ? round1(engineA.probX - fair.px) : null;
    const edge2 = engineA.prob2 !== null ? round1(engineA.prob2 - fair.p2) : null;

    engineG = {
      id: 'MARKET_ODDS',
      code: 'G',
      name: 'Analyse des Cotes (Sans Marge)',
      shortName: 'Cotes Marché',
      family: 'MARCHÉ',
      available: true,
      dataAvailabilityStatus: 'DISPONIBLE',
      unavailableReason: null,
      qualityScore: marginPct >= 0 && marginPct <= 12 ? 90 : 72,
      independenceFactor: 1.0, // totalement indépendant des calculs internes !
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
      summaryNote: `Cotes réelles ${odds.bookmaker ? `(${odds.bookmaker}) ` : ''}: ${odds.odd1.toFixed(2)} / ${odds.oddX.toFixed(2)} / ${odds.odd2.toFixed(2)} • Marge corrigée : ${marginPct.toFixed(2)}%.`,
      strengths: ['Intègre l’information agrégée du marché (compositions, blessures, flux réels) corrigée de la marge.'],
      limitations: ['Dépend de l’horodatage réel des cotes fournies.'],
      diagnostics: {
        bookmaker: odds.bookmaker || 'Saisie vérifiée',
        capturedAtUtc: odds.capturedAtUtc || null,
        rawOdds: { odd1: odds.odd1, oddX: odds.oddX, odd2: odds.odd2 },
        overroundMarginPct: marginPct,
        modelEdgeVsMarketPct: { e1: edge1, eX: edgeX, e2: edge2 },
      },
    };
  } else {
    engineG = {
      id: 'MARKET_ODDS',
      code: 'G',
      name: 'Analyse des Cotes (Sans Marge)',
      shortName: 'Cotes Marché',
      family: 'MARCHÉ',
      available: false,
      dataAvailabilityStatus: 'INDISPONIBLE',
      unavailableReason: 'Aucune cote bookmaker réelle fournie ou exposée par football-data.org V4 — jamais inventée.',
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
      summaryNote: 'DONNÉES INDISPONIBLES — saisissez de vraies cotes 1/N/2 pour comparer au marché.',
      strengths: [],
      limitations: ['Aucune cote simulée ou estimée artificiellement.'],
      diagnostics: { providerSupport: false },
    };
  }

  const engines = [engineA, engineB, engineC, engineD, engineE, engineF, engineG];
  const comparator = compareSevenEngines(engines);
  const combinedReport = buildCombinedLabReport(engines, comparator, v2);

  return {
    status: 'OK',
    generatedAtUtc: new Date().toISOString(),
    match: {
      id: params.match.id ?? null,
      utcDate: params.match.utcDate || null,
      competitionCode: params.match.competition?.code || null,
      competitionName: params.match.competition?.name || null,
      homeTeamName: homeName,
      awayTeamName: awayName,
      homeTeamId: homeId,
      awayTeamId: awayId,
    },
    engines,
    comparator,
    combinedReport,
    handicapAnalysis: v2.handicapAnalysis || null,
    h2hRecords,
    disclaimer:
      'Estimations statistiques multi-moteurs basées uniquement sur des données officielles réellement disponibles. Aucune garantie de résultat. LA CONFIANCE RESTE.',
  };
}

export function compareSevenEngines(engines: EnginePredictionCard[]): LabComparatorSummary {
  const usable = engines.filter(
    (e) => e.available && e.prob1 !== null && e.probX !== null && e.prob2 !== null,
  );
  if (usable.length === 0) {
    return {
      availableEnginesCount: 0,
      totalEnginesCount: engines.length,
      enginesUsed: [],
      meanProb1Pct: null,
      meanProbXPct: null,
      meanProb2Pct: null,
      maxSpread1Pct: null,
      maxSpreadXPct: null,
      maxSpread2Pct: null,
      stdDev1Pct: null,
      agreementLabel: 'INSUFFISANT',
      favoriteVotes: { home: 0, draw: 0, away: 0 },
      unanimousFavorite: null,
      disagreements: ['Aucun moteur disponible pour comparer ce match (historique insuffisant).'],
    };
  }

  const p1s = usable.map((e) => e.prob1!);
  const pxs = usable.map((e) => e.probX!);
  const p2s = usable.map((e) => e.prob2!);
  const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const spread = (arr: number[]) => (arr.length >= 2 ? Math.max(...arr) - Math.min(...arr) : 0);
  const std = (arr: number[]) => {
    const m = mean(arr);
    return Math.sqrt(arr.reduce((acc, v) => acc + (v - m) ** 2, 0) / arr.length);
  };

  const m1 = round1(mean(p1s));
  const mx = round1(mean(pxs));
  const m2 = round1(mean(p2s));
  const s1 = round1(spread(p1s));
  const sx = round1(spread(pxs));
  const s2 = round1(spread(p2s));
  const sd1 = round1(std(p1s));

  const votes = { home: 0, draw: 0, away: 0 };
  for (const e of usable) {
    const top = Math.max(e.prob1!, e.probX!, e.prob2!);
    if (top === e.prob1!) votes.home++;
    else if (top === e.prob2!) votes.away++;
    else votes.draw++;
  }

  const unanimousFavorite: '1' | 'N' | '2' | null =
    votes.home === usable.length
      ? '1'
      : votes.away === usable.length
        ? '2'
        : votes.draw === usable.length
          ? 'N'
          : null;

  const disagreements: string[] = [];
  if (s1 >= 18 || s2 >= 18) {
    disagreements.push(`Écart élevé entre moteurs : Domicile ${s1.toFixed(1)} pts • Extérieur ${s2.toFixed(1)} pts.`);
  }
  const activeSides = [votes.home > 0, votes.draw > 0, votes.away > 0].filter(Boolean).length;
  if (activeSides >= 2) {
    disagreements.push(`Favoris divergents : ${votes.home} vote(s) « 1 », ${votes.draw} « N », ${votes.away} « 2 ».`);
  }
  if (disagreements.length === 0 && usable.length >= 2) {
    disagreements.push('Consensus global cohérent entre les moteurs disponibles.');
  }

  const maxSpread = Math.max(s1, sx, s2);
  const agreementLabel: LabComparatorSummary['agreementLabel'] =
    usable.length < 2
      ? 'INSUFFISANT'
      : maxSpread >= 24 || (votes.home > 0 && votes.away > 0 && usable.length >= 3)
        ? 'CONTRADICTOIRE'
        : maxSpread >= 15 || !unanimousFavorite
          ? 'DIVERGENT'
          : maxSpread >= 8
            ? 'MODÉRÉ'
            : 'FORT';

  return {
    availableEnginesCount: usable.length,
    totalEnginesCount: engines.length,
    enginesUsed: usable.map((e) => e.id),
    meanProb1Pct: m1,
    meanProbXPct: mx,
    meanProb2Pct: m2,
    maxSpread1Pct: s1,
    maxSpreadXPct: sx,
    maxSpread2Pct: s2,
    stdDev1Pct: sd1,
    agreementLabel,
    favoriteVotes: votes,
    unanimousFavorite,
    disagreements,
  };
}

export function buildCombinedLabReport(
  engines: EnginePredictionCard[],
  comparator: LabComparatorSummary,
  v2: ReturnType<typeof computeV2MatchParameters> | null,
): CombinedFinalReport {
  const usable = engines.filter(
    (e) => e.available && e.prob1 !== null && e.probX !== null && e.prob2 !== null,
  );
  const unavailableNames = engines.filter((e) => !e.available).map((e) => e.shortName);

  if (usable.length === 0) {
    return {
      decision: 'PAS DE SÉLECTION',
      recommendedOutcome: null,
      recommendedLabel: 'PAS DE SÉLECTION — Données officielles insuffisantes',
      prob1: null,
      probX: null,
      prob2: null,
      sumCheckPct: null,
      bttsYes: null,
      bttsNo: null,
      overUnderLines: [],
      coherentTop10Scores: [],
      handicapSummary: { available: false, bestAsianLabel: null, bestAsianDetail: null, europeanSummary: [] },
      halfTimeSummary: { available: false, note: 'Données officielles de 1ère mi-temps indisponibles.', prob1: null, probX: null, prob2: null, over0_5: null, bttsYes: null },
      independentConfidenceScore: 0,
      isProbability: false,
      confidenceLabel: 'INSUFFISANT',
      modelWeights: [],
      doubleCountingMitigationNote: 'Aucun modèle disponible.',
      strengths: [],
      weaknesses: ['Historique insuffisant pour lancer les moteurs statistiques.'],
      disagreements: comparator.disagreements,
      conclusion: 'Aucune sélection possible faute de données officielles suffisantes. Zéro donnée inventée.',
      disclaimer: 'Indice indépendant d’une probabilité de victoire. Aucune garantie. LA CONFIANCE RESTE.',
    };
  }

  // Pondération anti-double-comptage = qualité * indépendance
  const rawWeights = usable.map((e) => ({
    engine: e,
    raw: Math.max(0.05, (e.qualityScore / 100) * e.independenceFactor),
    reason: `Qualité ${e.qualityScore}/100 × Indépendance ${Math.round(e.independenceFactor * 100)}%`,
  }));
  const wSum = rawWeights.reduce((acc, x) => acc + x.raw, 0);

  let wp1 = 0;
  let wpx = 0;
  let wp2 = 0;
  for (const w of rawWeights) {
    const nw = w.raw / wSum;
    wp1 += nw * w.engine.prob1!;
    wpx += nw * w.engine.probX!;
    wp2 += nw * w.engine.prob2!;
  }
  const combinedProbs = normalize3Pct(wp1, wpx, wp2);

  // Agrégation pondérée des scores exacts (moteurs fournissant une distribution réelle : Poisson-DC, xG, Monte-Carlo)
  const scoreMap = new Map<string, { home: number; away: number; weight: number }>();
  const distEngines = rawWeights.filter((w) => w.engine.top10Scores.length > 0);
  const dSum = distEngines.reduce((acc, w) => acc + w.raw, 0) || 1;
  for (const w of distEngines) {
    const nw = w.raw / dSum;
    for (const sc of w.engine.top10Scores) {
      const prev = scoreMap.get(sc.score);
      if (prev) prev.weight += nw * sc.probabilityPct;
      else scoreMap.set(sc.score, { home: sc.home, away: sc.away, weight: nw * sc.probabilityPct });
    }
  }
  const coherentTop10Scores: ExactScoreEntry[] = Array.from(scoreMap.entries())
    .sort((a, b) => b[1].weight - a[1].weight)
    .slice(0, 10)
    .map(([score, v]) => ({
      score,
      home: v.home,
      away: v.away,
      probabilityPct: round2(v.weight),
    }));

  // BTTS & Over/Under pondérés à partir des moteurs disponibles pour ces marchés
  const bttsEngines = rawWeights.filter((w) => w.engine.bttsYes !== null);
  const bSum = bttsEngines.reduce((acc, w) => acc + w.raw, 0);
  const bttsYes = bSum > 0 ? round1(bttsEngines.reduce((acc, w) => acc + (w.raw / bSum) * w.engine.bttsYes!, 0)) : null;
  const bttsNo = bttsYes !== null ? round1(100 - bttsYes) : null;

  const overUnderLines = v2?.dixonColes?.overUnderLines
    ? v2.dixonColes.overUnderLines.map((l) => ({
        line: l.line,
        overPct: l.overPct,
        underPct: l.underPct,
      }))
    : [];

  // Confiance indépendante (≠ probabilité de victoire)
  const availCoverage = Math.min(1, usable.length / 5);
  const avgQual = usable.reduce((a, e) => a + e.qualityScore, 0) / usable.length;
  const spreadPenalty =
    comparator.agreementLabel === 'CONTRADICTOIRE'
      ? 24
      : comparator.agreementLabel === 'DIVERGENT'
        ? 12
        : comparator.agreementLabel === 'MODÉRÉ'
          ? 4
          : 0;
  const independentConfidenceScore = Math.round(
    clamp(avgQual * 0.65 + availCoverage * 35 - spreadPenalty, 10, 92),
  );

  // Règle de décision honnête : si les modèles se contredisent fortement -> PAS DE SÉLECTION ou PRUDENT
  let decision: CombinedFinalReport['decision'];
  let recommendedOutcome: CombinedFinalReport['recommendedOutcome'] = null;
  let recommendedLabel = 'PAS DE SÉLECTION';

  const p1X = round1(combinedProbs.p1 + combinedProbs.px);
  const pX2 = round1(combinedProbs.px + combinedProbs.p2);
  const top1N2 = Math.max(combinedProbs.p1, combinedProbs.px, combinedProbs.p2);

  if (comparator.agreementLabel === 'CONTRADICTOIRE' || usable.length < 2) {
    decision = usable.length < 2 ? 'PAS DE SÉLECTION' : 'PRUDENT';
    recommendedLabel =
      usable.length < 2
        ? 'PAS DE SÉLECTION — Trop peu de moteurs indépendants disponibles'
        : 'PRUDENT — Désaccord fort entre les moteurs';
  } else if (top1N2 >= 54 && comparator.agreementLabel !== 'DIVERGENT') {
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
    `${usable.length}/7 moteurs indépendants actifs avec accord ${comparator.agreementLabel}.`,
    'Double-comptage atténué (Monte-Carlo pondéré à 45%, Tactique à 60% face à Poisson).',
  ];
  const weaknesses: string[] = [];
  if (unavailableNames.length > 0) {
    weaknesses.push(`Moteurs indisponibles faute de source réelle : ${unavailableNames.join(', ')}.`);
  }
  if (comparator.agreementLabel === 'CONTRADICTOIRE' || comparator.agreementLabel === 'DIVERGENT') {
    weaknesses.push(`Divergence notable entre méthodes (écart max ${Math.max(comparator.maxSpread1Pct ?? 0, comparator.maxSpread2Pct ?? 0).toFixed(1)} pts).`);
  }
  weaknesses.push('Compositions officielles, blessures et météo non incluses dans football-data.org V4.');

  return {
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
          ? `Calculé strictement sur les scores officiels score.halfTime (${v2.homeExtended.htMatchesCount10}M Dom / ${v2.awayExtended.htMatchesCount10}M Ext).`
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
    doubleCountingMitigationNote:
      'Les moteurs partageant les mêmes buts bruts (Monte-Carlo, Tactique) reçoivent un facteur d’indépendance réduit face à Poisson/DC, H2H, ML, xG et Cotes.',
    strengths,
    weaknesses,
    disagreements: comparator.disagreements,
    conclusion: `Verdict combiné : ${recommendedLabel}. Synthèse 1/N/2 : ${combinedProbs.p1.toFixed(1)}% / ${combinedProbs.px.toFixed(1)}% / ${combinedProbs.p2.toFixed(1)}% (indice qualité indépendant ${independentConfidenceScore}/100 — jamais une probabilité de victoire).`,
    disclaimer:
      'Rapport probabiliste combiné à visée analytique uniquement — aucune garantie de gain. LA CONFIANCE RESTE.',
  };
}

/**
 * Backtest chronologique multi-moteurs strictement sans fuite future.
 * Mesure séparément chaque moteur exécutable ET le rapport combiné : Brier, LogLoss, Calibration, Couverture, par compétition et par marché.
 */
export function runMultiEngineBacktest(
  rawFinishedMatches: any[],
  options: { maxTargets?: number; monteCarloSims?: number } = {},
): MultiEngineBacktestResult {
  const allClean = filterStrictFinishedMatches(rawFinishedMatches, Date.now() + 1000).sort(
    (a, b) => a.tsMs - b.tsMs,
  );
  const maxTargets = Math.max(10, Math.min(200, Math.floor(options.maxTargets ?? 90)));
  const startIdx = Math.max(6, allClean.length - maxTargets);
  const mcSims = Math.max(1000, Math.min(4000, Math.floor(options.monteCarloSims ?? 1500)));

  type Acc = {
    name: string;
    n: number;
    brier1N2: number;
    ll1N2: number;
    hits1N2: number;
    nO25: number;
    brierO25: number;
    hitsO25: number;
    nBtts: number;
    brierBtts: number;
    calGapSum: number;
  };
  const makeAcc = (name: string): Acc => ({
    name,
    n: 0,
    brier1N2: 0,
    ll1N2: 0,
    hits1N2: 0,
    nO25: 0,
    brierO25: 0,
    hitsO25: 0,
    nBtts: 0,
    brierBtts: 0,
    calGapSum: 0,
  });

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
    POISSON_DIXON_COLES: 'A. Poisson / Dixon-Coles',
    MACHINE_LEARNING: 'B. Machine Learning (LR+RF)',
    XG_MODEL: 'C. Modèle xG',
    MONTE_CARLO: 'D. Simulation Monte-Carlo',
    TACTICAL_ANALYSIS: 'E. Analyse Tactique',
    H2H_HISTORY: 'F. Historique H2H',
    MARKET_ODDS: 'G. Cotes Marché',
    COMBINED_LAB: 'Rapport Final Combiné',
  };
  const accMap = new Map<LabEngineId | 'COMBINED_LAB', Acc>();
  for (const id of ids) accMap.set(id, makeAcc(labelMap[id]));

  const compStats = new Map<string, { n: number; pBrier: number; pN: number; cBrier: number; cHits: number; cN: number }>();

  const record = (
    acc: Acc,
    p1Pct: number,
    pxPct: number,
    p2Pct: number,
    o25Pct: number | null,
    bttsPct: number | null,
    ftH: number,
    ftA: number,
  ) => {
    const p1 = clamp(p1Pct / 100, 0.001, 0.998);
    const px = clamp(pxPct / 100, 0.001, 0.998);
    const p2 = clamp(p2Pct / 100, 0.001, 0.998);
    const sum = p1 + px + p2;
    const np1 = p1 / sum;
    const npx = px / sum;
    const np2 = p2 / sum;
    const y0 = ftH > ftA ? 1 : 0;
    const y1 = ftH === ftA ? 1 : 0;
    const y2 = ftH < ftA ? 1 : 0;
    acc.brier1N2 += (np1 - y0) ** 2 + (npx - y1) ** 2 + (np2 - y2) ** 2;
    const pTrue = y0 ? np1 : y1 ? npx : np2;
    acc.ll1N2 += -Math.log(Math.max(1e-6, pTrue));
    const predMax = Math.max(np1, npx, np2);
    const predClass = predMax === np1 ? 0 : predMax === np2 ? 2 : 1;
    const actualClass = y0 ? 0 : y2 ? 2 : 1;
    if (predClass === actualClass) acc.hits1N2++;
    acc.calGapSum += predMax * 100; // somme des confiances prédites pour l'écart de calibration global |conf_moy - taux_réussite|
    acc.n++;

    if (o25Pct !== null) {
      const po = clamp(o25Pct / 100, 0.001, 0.998);
      const yo = ftH + ftA >= 3 ? 1 : 0;
      acc.brierO25 += (po - yo) ** 2;
      if ((po >= 0.5 ? 1 : 0) === yo) acc.hitsO25++;
      acc.nO25++;
    }
    if (bttsPct !== null) {
      const pb = clamp(bttsPct / 100, 0.001, 0.998);
      const yb = ftH > 0 && ftA > 0 ? 1 : 0;
      acc.brierBtts += (pb - yb) ** 2;
      acc.nBtts++;
    }
  };

  let eligibleTargets = 0;
  for (let i = startIdx; i < allClean.length; i++) {
    const target = allClean[i];
    const priorRaw = allClean.slice(0, i).filter((m) => m.tsMs < target.tsMs).map((p) => ({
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
    });

    if (lab.comparator.availableEnginesCount === 0) continue;
    eligibleTargets++;

    for (const eng of lab.engines) {
      if (!eng.available || eng.prob1 === null || eng.probX === null || eng.prob2 === null) continue;
      record(accMap.get(eng.id)!, eng.prob1, eng.probX, eng.prob2, eng.over2_5, eng.bttsYes, target.ftHome, target.ftAway);
    }

    const cr = lab.combinedReport;
    if (cr.prob1 !== null && cr.probX !== null && cr.prob2 !== null) {
      const o25Comb = cr.overUnderLines.find((l) => l.line === 2.5)?.overPct ?? null;
      record(accMap.get('COMBINED_LAB')!, cr.prob1, cr.probX, cr.prob2, o25Comb, cr.bttsYes, target.ftHome, target.ftAway);

      const compKey = target.competitionCode || 'AUTRE';
      const cs = compStats.get(compKey) || { n: 0, pBrier: 0, pN: 0, cBrier: 0, cHits: 0, cN: 0 };
      cs.n++;
      const y0 = target.ftHome > target.ftAway ? 1 : 0;
      const y1 = target.ftHome === target.ftAway ? 1 : 0;
      const y2 = target.ftHome < target.ftAway ? 1 : 0;
      const cp1 = cr.prob1 / 100;
      const cpx = cr.probX / 100;
      const cp2 = cr.prob2 / 100;
      cs.cBrier += (cp1 - y0) ** 2 + (cpx - y1) ** 2 + (cp2 - y2) ** 2;
      const cPredMax = Math.max(cp1, cpx, cp2);
      if ((cPredMax === cp1 ? 0 : cPredMax === cp2 ? 2 : 1) === (y0 ? 0 : y2 ? 2 : 1)) cs.cHits++;
      cs.cN++;

      const engA = lab.engines.find((e) => e.id === 'POISSON_DIXON_COLES');
      if (engA?.available && engA.prob1 !== null && engA.probX !== null && engA.prob2 !== null) {
        cs.pBrier += (engA.prob1 / 100 - y0) ** 2 + (engA.probX / 100 - y1) ** 2 + (engA.prob2 / 100 - y2) ** 2;
        cs.pN++;
      }
      compStats.set(compKey, cs);
    }
  }

  const enginesMetrics: EngineBacktestMetrics[] = ids.map((id) => {
    const a = accMap.get(id)!;
    const isExternalMissing = (id === 'XG_MODEL' || id === 'MARKET_ODDS') && a.n === 0;
    return {
      id,
      name: a.name,
      evaluatedCount: a.n,
      coveragePct: eligibleTargets > 0 ? round1((a.n / eligibleTargets) * 100) : 0,
      brier1N2: a.n > 0 ? round4(a.brier1N2 / a.n) : null,
      logLoss1N2: a.n > 0 ? round4(a.ll1N2 / a.n) : null,
      hitRate1N2Pct: a.n > 0 ? round1((a.hits1N2 / a.n) * 100) : null,
      brierOver2_5: a.nO25 > 0 ? round4(a.brierO25 / a.nO25) : null,
      brierBtts: a.nBtts > 0 ? round4(a.brierBtts / a.nBtts) : null,
      avgCalibrationGapPct: a.n > 0 ? round1(Math.abs(a.calGapSum / a.n - (a.hits1N2 / a.n) * 100)) : null,
      note: isExternalMissing
        ? 'DONNÉES INDISPONIBLES dans l’historique football-data.org V4 (zéro backtest inventé).'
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
      poissonBrier: poissonAcc.n > 0 ? round4(poissonAcc.brier1N2 / poissonAcc.n) : null,
      combinedBrier: combAcc.n > 0 ? round4(combAcc.brier1N2 / combAcc.n) : null,
      combinedHitRatePct: combAcc.n > 0 ? round1((combAcc.hits1N2 / combAcc.n) * 100) : null,
    },
    {
      market: 'Plus / Moins 2.5',
      evaluatedCount: combAcc.nO25,
      poissonBrier: poissonAcc.nO25 > 0 ? round4(poissonAcc.brierO25 / poissonAcc.nO25) : null,
      combinedBrier: combAcc.nO25 > 0 ? round4(combAcc.brierO25 / combAcc.nO25) : null,
      combinedHitRatePct: combAcc.nO25 > 0 ? round1((combAcc.hitsO25 / combAcc.nO25) * 100) : null,
    },
    {
      market: 'BTTS (Oui / Non)',
      evaluatedCount: combAcc.nBtts,
      poissonBrier: poissonAcc.nBtts > 0 ? round4(poissonAcc.brierBtts / poissonAcc.nBtts) : null,
      combinedBrier: combAcc.nBtts > 0 ? round4(combAcc.brierBtts / combAcc.nBtts) : null,
      combinedHitRatePct: null,
    },
  ];

  const byCompetition = Array.from(compStats.entries())
    .sort((a, b) => b[1].n - a[1].n)
    .map(([code, cs]) => ({
      competitionCode: code,
      matchesCount: cs.n,
      poissonBrier1N2: cs.pN > 0 ? round4(cs.pBrier / cs.pN) : null,
      combinedBrier1N2: cs.cN > 0 ? round4(cs.cBrier / cs.cN) : null,
      combinedHitRate1N2Pct: cs.cN > 0 ? round1((cs.cHits / cs.cN) * 100) : null,
    }));

  const minRecommended = 40;
  const sampleAdequate = eligibleTargets >= minRecommended;

  return {
    status: 'OK',
    generatedAtUtc: new Date().toISOString(),
    totalFinishedMatchesInput: allClean.length,
    eligibleTargetsCount: eligibleTargets,
    zeroFutureLeakageGuaranteed: true,
    sampleAdequateForConclusions: sampleAdequate,
    minimumRecommendedMatches: minRecommended,
    engines: enginesMetrics,
    byCompetition,
    byMarket,
    warning: sampleAdequate
      ? null
      : `Échantillon limité (${eligibleTargets}/${minRecommended} matchs évalués) : ne pas considérer ces chiffres comme une preuve de supériorité statistique définitive.`,
    disclaimer:
      'Backtest walk-forward chronologique strict (zéro fuite future) sur matchs officiels terminés. Un meilleur Brier/LogLoss indique une meilleure calibration, jamais une garantie de gain.',
  };
}
