import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export interface ScorePair {
  home: number | null;
  away: number | null;
}

export interface ExactScoreCandidate {
  score: string;
  homeGoals: number;
  awayGoals: number;
  probabilityPct: number;
  label: string;
}

export interface ExactScoreOverUnderLine {
  line: number;
  overPct: number;
  underPct: number;
  checkSumPct: number;
}

export interface ExactScorePredictionPayload {
  available: boolean;
  insufficientData: boolean;
  method: string;
  gridDimensions: string | null;
  rho: number | null;
  lambdaHome: number | null;
  lambdaAway: number | null;
  expectedTotalGoals: number | null;
  topScores: ExactScoreCandidate[];
  mostLikelyScore: string | null;
  mostLikelyScorePct: number | null;
  probabilities1N2: {
    homeWinPct: number;
    drawPct: number;
    awayWinPct: number;
    checkSumPct: number;
  } | null;
  btts: {
    yesPct: number;
    noPct: number;
    checkSumPct: number;
  } | null;
  overUnderLines: ExactScoreOverUnderLine[];
  halfTimeAvailable: boolean;
  halfTimeTopScores: ExactScoreCandidate[];
  halfTimeNote: string;
  dataSamples: {
    homeMatchesCount: number | null;
    awayMatchesCount: number | null;
    homeHalfTimeCount: number | null;
    awayHalfTimeCount: number | null;
  };
  disclaimer: string;
}

export interface OfficialResultSnapshot {
  status: string;
  fullTime: ScorePair;
  halfTime: ScorePair;
  winner: string | null;
  updatedAtUtc: string;
}

export interface ExactScoreEvaluation {
  evaluated: boolean;
  actualScoreLabel: string;
  actualHalfTimeLabel: string;
  actualOutcome1N2: '1' | 'N' | '2';
  predictedOutcome1N2: '1' | 'N' | '2' | null;
  outcome1N2Hit: boolean | null;
  top1PredictedScore: string | null;
  exactTop1Hit: boolean;
  exactTop3Hit: boolean;
  exactTop5Hit: boolean;
  exactTop10Hit: boolean;
  exactRank: number | null;
  goalDiffHit: boolean | null;
  bttsHit: boolean | null;
  over25Hit: boolean | null;
  actualScoreProbPct: number | null;
  halfTimeExactTop1Hit: boolean | null;
  verdictBadge: 'EXACT' | 'TOP_3' | 'TOP_5' | 'TOP_10' | 'DIRECTION_OK' | 'MANQUE';
  evaluatedAtUtc: string;
}

export interface TrackedExactScoreRecord {
  matchId: string;
  matchName: string;
  homeTeam: string;
  awayTeam: string;
  homeCrest: string | null;
  awayCrest: string | null;
  competitionCode: string | null;
  competitionName: string | null;
  utcDate: string | null;
  predictedAtUtc: string;
  source: string;
  prediction: ExactScorePredictionPayload;
  officialResult: OfficialResultSnapshot | null;
  evaluation: ExactScoreEvaluation | null;
}

export interface ExactScoreComparisonMetrics {
  totalTracked: number;
  totalEvaluated: number;
  pendingCount: number;
  top1Hits: number;
  top1RatePct: number | null;
  top3Hits: number;
  top3RatePct: number | null;
  top5Hits: number;
  top5RatePct: number | null;
  top10Hits: number;
  top10RatePct: number | null;
  outcome1N2Hits: number;
  outcome1N2RatePct: number | null;
  goalDiffHits: number;
  goalDiffRatePct: number | null;
  bttsHits: number;
  bttsRatePct: number | null;
  over25Hits: number;
  over25RatePct: number | null;
  halfTimeTop1Evaluated: number;
  halfTimeTop1Hits: number;
  halfTimeTop1RatePct: number | null;
  avgActualScoreProbPct: number | null;
  dataSource: string;
}

interface ExactScoresStoreFile {
  version: number;
  records: Record<string, TrackedExactScoreRecord>;
}

const MAX_TRACKED_RECORDS = 500;
const LIVE_STATUSES = new Set([
  'IN_PLAY',
  'PAUSED',
  'LIVE',
  'EXTRA_TIME',
  'PENALTY_SHOOTOUT',
]);
const FINISHED_STATUSES = new Set(['FINISHED', 'AWARDED']);

export const EXACT_SCORES_DISCLAIMER =
  'Estimations statistiques (Poisson + Dixon-Coles) calculées uniquement à partir des matchs officiels réels. Aucune probabilité ne garantit un résultat sportif. LA CONFIANCE RESTE.';

function round2(v: number): number {
  return Number(v.toFixed(2));
}

function parseStrictGoalInt(v: unknown): number | null {
  if (typeof v === 'number' && Number.isInteger(v) && v >= 0 && v <= 40) return v;
  if (typeof v === 'string' && /^\d+$/.test(v.trim())) {
    const n = Number(v.trim());
    if (Number.isInteger(n) && n >= 0 && n <= 40) return n;
  }
  return null;
}

function parseStrictFiniteNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v)) return v;
  if (typeof v === 'string') {
    const cleaned = v.replace('%', '').replace(',', '.').trim();
    if (!cleaned) return null;
    const n = Number(cleaned);
    if (Number.isFinite(n)) return n;
  }
  return null;
}

export function isLiveMatchStatus(status: unknown): boolean {
  return LIVE_STATUSES.has(String(status || '').trim().toUpperCase());
}

export function isFinishedMatchStatus(status: unknown): boolean {
  return FINISHED_STATUSES.has(String(status || '').trim().toUpperCase());
}

export function normalizeScorePair(raw: any): ScorePair {
  if (!raw || typeof raw !== 'object') {
    return { home: null, away: null };
  }
  return {
    home: parseStrictGoalInt(raw.home),
    away: parseStrictGoalInt(raw.away),
  };
}

export function formatScorePair(pair: ScorePair): string {
  if (pair.home === null || pair.away === null) return 'INDISPONIBLE';
  return `${pair.home} - ${pair.away}`;
}

export function deriveOutcome1N2(homeGoals: number, awayGoals: number): '1' | 'N' | '2' {
  if (homeGoals > awayGoals) return '1';
  if (homeGoals < awayGoals) return '2';
  return 'N';
}

function factorial(n: number): number {
  let acc = 1;
  for (let i = 2; i <= n; i += 1) acc *= i;
  return acc;
}

function poissonPmf(k: number, lambda: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.pow(lambda, k) * Math.exp(-lambda)) / factorial(k);
}

function dixonColesTau(h: number, a: number, lambdaH: number, lambdaA: number, rho: number): number {
  if (h === 0 && a === 0) return Math.max(0.05, 1 - lambdaH * lambdaA * rho);
  if (h === 0 && a === 1) return Math.max(0.05, 1 + lambdaH * rho);
  if (h === 1 && a === 0) return Math.max(0.05, 1 + lambdaA * rho);
  if (h === 1 && a === 1) return Math.max(0.05, 1 - rho);
  return 1;
}

/**
 * Pure Poisson + Dixon-Coles exact score engine based strictly on verified team averages.
 * Returns available: false if any input is missing or sample size is insufficient (< 2 matches).
 */
export function computeExactScoresFromAverages(input: {
  homeAvgFor: number | null;
  homeAvgAgainst: number | null;
  awayAvgFor: number | null;
  awayAvgAgainst: number | null;
  homeMatchesCount: number | null;
  awayMatchesCount: number | null;
  homeAdvantageFactor?: number;
  rho?: number;
}): ExactScorePredictionPayload {
  const {
    homeAvgFor,
    homeAvgAgainst,
    awayAvgFor,
    awayAvgAgainst,
    homeMatchesCount,
    awayMatchesCount,
    homeAdvantageFactor = 1.08,
    rho = -0.08,
  } = input;

  const sampleOk =
    homeMatchesCount !== null &&
    awayMatchesCount !== null &&
    homeMatchesCount >= 2 &&
    awayMatchesCount >= 2;

  const statsOk =
    homeAvgFor !== null &&
    homeAvgAgainst !== null &&
    awayAvgFor !== null &&
    awayAvgAgainst !== null &&
    Number.isFinite(homeAvgFor) &&
    Number.isFinite(homeAvgAgainst) &&
    Number.isFinite(awayAvgFor) &&
    Number.isFinite(awayAvgAgainst) &&
    homeAvgFor >= 0 &&
    homeAvgAgainst >= 0 &&
    awayAvgFor >= 0 &&
    awayAvgAgainst >= 0;

  if (!sampleOk || !statsOk) {
    return {
      available: false,
      insufficientData: true,
      method: 'INACTIF (statistiques réelles insuffisantes)',
      gridDimensions: null,
      rho: null,
      lambdaHome: null,
      lambdaAway: null,
      expectedTotalGoals: null,
      topScores: [],
      mostLikelyScore: null,
      mostLikelyScorePct: null,
      probabilities1N2: null,
      btts: null,
      overUnderLines: [],
      halfTimeAvailable: false,
      halfTimeTopScores: [],
      halfTimeNote: 'INDISPONIBLE — scores officiels de mi-temps insuffisants.',
      dataSamples: {
        homeMatchesCount: homeMatchesCount ?? null,
        awayMatchesCount: awayMatchesCount ?? null,
        homeHalfTimeCount: null,
        awayHalfTimeCount: null,
      },
      disclaimer: EXACT_SCORES_DISCLAIMER,
    };
  }

  const adv = Math.min(1.25, Math.max(1.0, homeAdvantageFactor));
  const rawLambdaH = ((homeAvgFor + awayAvgAgainst) / 2) * adv;
  const rawLambdaA = (awayAvgFor + homeAvgAgainst) / 2;
  const lambdaHome = Math.min(5.5, Math.max(0.15, Number(rawLambdaH.toFixed(3))));
  const lambdaAway = Math.min(5.5, Math.max(0.15, Number(rawLambdaA.toFixed(3))));
  const maxGoals = Math.min(8, Math.max(5, Math.ceil(Math.max(lambdaHome, lambdaAway) + 3.5)));

  const cells: Array<{ h: number; a: number; p: number }> = [];
  let totalMass = 0;

  for (let h = 0; h <= maxGoals; h += 1) {
    const pH = poissonPmf(h, lambdaHome);
    for (let a = 0; a <= maxGoals; a += 1) {
      const pA = poissonPmf(a, lambdaAway);
      const tau = dixonColesTau(h, a, lambdaHome, lambdaAway, rho);
      const mass = Math.max(0, pH * pA * tau);
      cells.push({ h, a, p: mass });
      totalMass += mass;
    }
  }

  if (totalMass <= 0) {
    totalMass = 1;
  }

  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let pBttsYes = 0;
  const overMass = [0, 0, 0, 0, 0]; // 0.5, 1.5, 2.5, 3.5, 4.5
  const lines = [0.5, 1.5, 2.5, 3.5, 4.5];

  const normalized = cells.map((c) => {
    const prob = c.p / totalMass;
    if (c.h > c.a) pHome += prob;
    else if (c.h === c.a) pDraw += prob;
    else pAway += prob;
    if (c.h > 0 && c.a > 0) pBttsYes += prob;
    const sum = c.h + c.a;
    lines.forEach((line, idx) => {
      if (sum > line) overMass[idx] += prob;
    });
    return { ...c, prob };
  });

  normalized.sort((x, y) => y.prob - x.prob);
  const topScores: ExactScoreCandidate[] = normalized.slice(0, 10).map((cell, idx) => ({
    score: `${cell.h} - ${cell.a}`,
    homeGoals: cell.h,
    awayGoals: cell.a,
    probabilityPct: round2(cell.prob * 100),
    label: `Score #${idx + 1} (Dixon-Coles ${maxGoals + 1}×${maxGoals + 1})`,
  }));

  const homePct = round2(pHome * 100);
  const drawPct = round2(pDraw * 100);
  const awayPct = round2(Math.max(0, 100 - homePct - drawPct));
  const bttsYesPct = round2(pBttsYes * 100);
  const bttsNoPct = round2(Math.max(0, 100 - bttsYesPct));

  const overUnderLines: ExactScoreOverUnderLine[] = lines.map((line, idx) => {
    const ov = round2(overMass[idx] * 100);
    const un = round2(Math.max(0, 100 - ov));
    return { line, overPct: ov, underPct: un, checkSumPct: round2(ov + un) };
  });

  return {
    available: true,
    insufficientData: false,
    method: `Poisson + Dixon-Coles (ρ=${rho})`,
    gridDimensions: `${maxGoals + 1}×${maxGoals + 1}`,
    rho,
    lambdaHome: round2(lambdaHome),
    lambdaAway: round2(lambdaAway),
    expectedTotalGoals: round2(lambdaHome + lambdaAway),
    topScores,
    mostLikelyScore: topScores[0]?.score ?? null,
    mostLikelyScorePct: topScores[0]?.probabilityPct ?? null,
    probabilities1N2: {
      homeWinPct: homePct,
      drawPct,
      awayWinPct: awayPct,
      checkSumPct: round2(homePct + drawPct + awayPct),
    },
    btts: {
      yesPct: bttsYesPct,
      noPct: bttsNoPct,
      checkSumPct: round2(bttsYesPct + bttsNoPct),
    },
    overUnderLines,
    halfTimeAvailable: false,
    halfTimeTopScores: [],
    halfTimeNote: 'INDISPONIBLE — scores officiels de mi-temps non fournis par cette source.',
    dataSamples: {
      homeMatchesCount,
      awayMatchesCount,
      homeHalfTimeCount: null,
      awayHalfTimeCount: null,
    },
    disclaimer: EXACT_SCORES_DISCLAIMER,
  };
}

/**
 * Converts a footballService.analyzeMatchById() payload into a strict ExactScorePredictionPayload.
 */
export function buildPredictionFromAnalysis(analysisResult: any): ExactScorePredictionPayload {
  const an = analysisResult?.analysis;
  if (!an || an.insufficientData) {
    return {
      available: false,
      insufficientData: true,
      method: 'INACTIF (données réelles insuffisantes)',
      gridDimensions: null,
      rho: null,
      lambdaHome: null,
      lambdaAway: null,
      expectedTotalGoals: null,
      topScores: [],
      mostLikelyScore: null,
      mostLikelyScorePct: null,
      probabilities1N2: null,
      btts: null,
      overUnderLines: [],
      halfTimeAvailable: false,
      halfTimeTopScores: [],
      halfTimeNote: 'INDISPONIBLE — données insuffisantes pour calculer les scores de mi-temps.',
      dataSamples: {
        homeMatchesCount: parseStrictGoalInt(an?.homeForm?.count),
        awayMatchesCount: parseStrictGoalInt(an?.awayForm?.count),
        homeHalfTimeCount: parseStrictGoalInt(an?.halfTimePrediction?.samples?.home?.matchesCount),
        awayHalfTimeCount: parseStrictGoalInt(an?.halfTimePrediction?.samples?.away?.matchesCount),
      },
      disclaimer: String(analysisResult?.disclaimer || EXACT_SCORES_DISCLAIMER),
    };
  }

  const rawTop = Array.isArray(an.exactScoresTop10) && an.exactScoresTop10.length > 0
    ? an.exactScoresTop10
    : Array.isArray(an.exactScoresTop5) && an.exactScoresTop5.length > 0
      ? an.exactScoresTop5
      : Array.isArray(an.exactScores)
        ? an.exactScores
        : [];

  const topScores: ExactScoreCandidate[] = rawTop.slice(0, 10).map((item: any, idx: number) => {
    const scoreStr = String(item?.score || '').trim();
    const parts = scoreStr.split('-').map((s) => s.trim());
    const hG = parseStrictGoalInt(parts[0]) ?? 0;
    const aG = parseStrictGoalInt(parts[1]) ?? 0;
    const rawPct = parseStrictFiniteNumber(item?.rawProbability)
      ?? parseStrictFiniteNumber(item?.probability)
      ?? 0;
    return {
      score: `${hG} - ${aG}`,
      homeGoals: hG,
      awayGoals: aG,
      probabilityPct: round2(rawPct),
      label: String(item?.label || `Score #${idx + 1}`),
    };
  }).filter((s: ExactScoreCandidate) => s.probabilityPct >= 0);

  const probs = an.probabilities || {};
  const pH = parseStrictFiniteNumber(probs.homeWin);
  const pD = parseStrictFiniteNumber(probs.draw);
  const pA = parseStrictFiniteNumber(probs.awayWin);
  const probabilities1N2 =
    pH !== null && pD !== null && pA !== null
      ? {
          homeWinPct: round2(pH),
          drawPct: round2(pD),
          awayWinPct: round2(pA),
          checkSumPct: round2(pH + pD + pA),
        }
      : null;

  const goalsEst = an.goalsEstimation || {};
  const bYes = parseStrictFiniteNumber(goalsEst.bttsYes);
  const bNo = parseStrictFiniteNumber(goalsEst.bttsNo);
  const btts =
    bYes !== null && bNo !== null
      ? { yesPct: round2(bYes), noPct: round2(bNo), checkSumPct: round2(bYes + bNo) }
      : null;

  const ouLines: ExactScoreOverUnderLine[] = [];
  const lineMap: Array<[number, unknown, unknown]> = [
    [0.5, goalsEst.over0_5, goalsEst.under0_5],
    [1.5, goalsEst.over1_5, goalsEst.under1_5],
    [2.5, goalsEst.over2_5, goalsEst.under2_5],
    [3.5, goalsEst.over3_5, goalsEst.under3_5],
    [4.5, goalsEst.over4_5, goalsEst.under4_5],
  ];
  for (const [line, ovRaw, unRaw] of lineMap) {
    const ov = parseStrictFiniteNumber(ovRaw);
    const un = parseStrictFiniteNumber(unRaw);
    if (ov !== null) {
      const cleanUn = un !== null ? round2(un) : round2(Math.max(0, 100 - ov));
      ouLines.push({ line, overPct: round2(ov), underPct: cleanUn, checkSumPct: round2(ov + cleanUn) });
    }
  }

  const htPred = an.halfTimePrediction;
  const htRaw = htPred?.available && Array.isArray(htPred?.exactScores) ? htPred.exactScores : [];
  const halfTimeTopScores: ExactScoreCandidate[] = htRaw.slice(0, 6).map((item: any, idx: number) => {
    const scoreStr = String(item?.score || '').trim();
    const parts = scoreStr.split('-').map((s) => s.trim());
    const hG = parseStrictGoalInt(parts[0]) ?? 0;
    const aG = parseStrictGoalInt(parts[1]) ?? 0;
    const rawPct = parseStrictFiniteNumber(item?.rawProbability)
      ?? parseStrictFiniteNumber(item?.probability)
      ?? 0;
    return {
      score: `${hG} - ${aG}`,
      homeGoals: hG,
      awayGoals: aG,
      probabilityPct: round2(rawPct),
      label: String(item?.label || `MT #${idx + 1}`),
    };
  });

  const lamH = parseStrictFiniteNumber(an.expectedGoals?.home)
    ?? parseStrictFiniteNumber(goalsEst.lambdaHome)
    ?? parseStrictFiniteNumber(an.dixonColes?.lambdaHome);
  const lamA = parseStrictFiniteNumber(an.expectedGoals?.away)
    ?? parseStrictFiniteNumber(goalsEst.lambdaAway)
    ?? parseStrictFiniteNumber(an.dixonColes?.lambdaAway);
  const expTot = parseStrictFiniteNumber(goalsEst.expectedTotalGoals)
    ?? (lamH !== null && lamA !== null ? round2(lamH + lamA) : null);

  return {
    available: topScores.length > 0,
    insufficientData: topScores.length === 0,
    method: String(an.modelVersion || 'Moteur unifié Dixon-Coles (football-data.org v4)'),
    gridDimensions: an.dixonColes?.gridDimensions ? String(an.dixonColes.gridDimensions) : null,
    rho: parseStrictFiniteNumber(an.dixonColes?.dixonColesRho),
    lambdaHome: lamH !== null ? round2(lamH) : null,
    lambdaAway: lamA !== null ? round2(lamA) : null,
    expectedTotalGoals: expTot !== null ? round2(expTot) : null,
    topScores,
    mostLikelyScore: topScores[0]?.score ?? null,
    mostLikelyScorePct: topScores[0]?.probabilityPct ?? null,
    probabilities1N2,
    btts,
    overUnderLines: ouLines,
    halfTimeAvailable: halfTimeTopScores.length > 0,
    halfTimeTopScores,
    halfTimeNote:
      halfTimeTopScores.length > 0
        ? String(htPred?.sourceNote || 'Scores de 1ère mi-temps calculés sur score.halfTime officiel.')
        : String(htPred?.sourceNote || 'INDISPONIBLE — scores officiels de mi-temps insuffisants (< 2 matchs).'),
    dataSamples: {
      homeMatchesCount: parseStrictGoalInt(an.homeForm?.count),
      awayMatchesCount: parseStrictGoalInt(an.awayForm?.count),
      homeHalfTimeCount: parseStrictGoalInt(htPred?.samples?.home?.matchesCount),
      awayHalfTimeCount: parseStrictGoalInt(htPred?.samples?.away?.matchesCount),
    },
    disclaimer: String(analysisResult?.disclaimer || EXACT_SCORES_DISCLAIMER),
  };
}

/**
 * Automatically evaluates an exact score prediction against an official FINISHED match score.
 */
export function evaluatePredictionAgainstResult(
  prediction: ExactScorePredictionPayload,
  official: OfficialResultSnapshot,
  nowUtc: string = new Date().toISOString(),
): ExactScoreEvaluation | null {
  if (
    !isFinishedMatchStatus(official.status) ||
    official.fullTime.home === null ||
    official.fullTime.away === null
  ) {
    return null;
  }
  const actualH = official.fullTime.home;
  const actualA = official.fullTime.away;
  const actualLabel = `${actualH} - ${actualA}`;
  const actualHtLabel = formatScorePair(official.halfTime);
  const actualOutcome = deriveOutcome1N2(actualH, actualA);
  const actualDiff = actualH - actualA;
  const actualBtts = actualH > 0 && actualA > 0;
  const actualOver25 = actualH + actualA > 2.5;

  const top1 = prediction.topScores[0] ?? null;
  const rankIdx = prediction.topScores.findIndex(
    (c) => c.homeGoals === actualH && c.awayGoals === actualA,
  );
  const exactRank = rankIdx >= 0 ? rankIdx + 1 : null;
  const exactTop1Hit = exactRank === 1;
  const exactTop3Hit = exactRank !== null && exactRank <= 3;
  const exactTop5Hit = exactRank !== null && exactRank <= 5;
  const exactTop10Hit = exactRank !== null && exactRank <= 10;

  let predictedOutcome1N2: '1' | 'N' | '2' | null = null;
  if (prediction.probabilities1N2) {
    const { homeWinPct, drawPct, awayWinPct } = prediction.probabilities1N2;
    predictedOutcome1N2 =
      homeWinPct >= drawPct && homeWinPct >= awayWinPct
        ? '1'
        : awayWinPct >= drawPct
          ? '2'
          : 'N';
  } else if (top1) {
    predictedOutcome1N2 = deriveOutcome1N2(top1.homeGoals, top1.awayGoals);
  }
  const outcome1N2Hit = predictedOutcome1N2 !== null ? predictedOutcome1N2 === actualOutcome : null;
  const goalDiffHit = top1 ? top1.homeGoals - top1.awayGoals === actualDiff : null;

  const bttsHit = prediction.btts
    ? (prediction.btts.yesPct >= 50) === actualBtts
    : null;

  const ou25Line = prediction.overUnderLines.find((l) => l.line === 2.5);
  const over25Hit = ou25Line ? (ou25Line.overPct >= 50) === actualOver25 : null;

  const actualScoreProbPct = rankIdx >= 0 ? prediction.topScores[rankIdx].probabilityPct : null;

  let halfTimeExactTop1Hit: boolean | null = null;
  if (
    official.halfTime.home !== null &&
    official.halfTime.away !== null &&
    prediction.halfTimeTopScores.length > 0
  ) {
    const htTop1 = prediction.halfTimeTopScores[0];
    halfTimeExactTop1Hit =
      htTop1.homeGoals === official.halfTime.home && htTop1.awayGoals === official.halfTime.away;
  }

  let verdictBadge: ExactScoreEvaluation['verdictBadge'] = 'MANQUE';
  if (exactTop1Hit) verdictBadge = 'EXACT';
  else if (exactTop3Hit) verdictBadge = 'TOP_3';
  else if (exactTop5Hit) verdictBadge = 'TOP_5';
  else if (exactTop10Hit) verdictBadge = 'TOP_10';
  else if (outcome1N2Hit) verdictBadge = 'DIRECTION_OK';

  return {
    evaluated: true,
    actualScoreLabel: actualLabel,
    actualHalfTimeLabel: actualHtLabel,
    actualOutcome1N2: actualOutcome,
    predictedOutcome1N2,
    outcome1N2Hit,
    top1PredictedScore: top1?.score ?? null,
    exactTop1Hit,
    exactTop3Hit,
    exactTop5Hit,
    exactTop10Hit,
    exactRank,
    goalDiffHit,
    bttsHit,
    over25Hit,
    actualScoreProbPct,
    halfTimeExactTop1Hit,
    verdictBadge,
    evaluatedAtUtc: nowUtc,
  };
}

export function computeComparisonMetrics(
  records: TrackedExactScoreRecord[],
): ExactScoreComparisonMetrics {
  const totalTracked = records.length;
  const evaluated = records.filter((r) => r.evaluation?.evaluated);
  const n = evaluated.length;
  const pendingCount = Math.max(0, totalTracked - n);

  const pct = (hits: number, denom: number): number | null =>
    denom > 0 ? round2((hits / denom) * 100) : null;

  let top1Hits = 0;
  let top3Hits = 0;
  let top5Hits = 0;
  let top10Hits = 0;
  let outcome1N2Hits = 0;
  let outcome1N2Denom = 0;
  let goalDiffHits = 0;
  let goalDiffDenom = 0;
  let bttsHits = 0;
  let bttsDenom = 0;
  let over25Hits = 0;
  let over25Denom = 0;
  let htEval = 0;
  let htHits = 0;
  let probSum = 0;
  let probCount = 0;

  for (const r of evaluated) {
    const ev = r.evaluation!;
    if (ev.exactTop1Hit) top1Hits += 1;
    if (ev.exactTop3Hit) top3Hits += 1;
    if (ev.exactTop5Hit) top5Hits += 1;
    if (ev.exactTop10Hit) top10Hits += 1;
    if (ev.outcome1N2Hit !== null) {
      outcome1N2Denom += 1;
      if (ev.outcome1N2Hit) outcome1N2Hits += 1;
    }
    if (ev.goalDiffHit !== null) {
      goalDiffDenom += 1;
      if (ev.goalDiffHit) goalDiffHits += 1;
    }
    if (ev.bttsHit !== null) {
      bttsDenom += 1;
      if (ev.bttsHit) bttsHits += 1;
    }
    if (ev.over25Hit !== null) {
      over25Denom += 1;
      if (ev.over25Hit) over25Hits += 1;
    }
    if (ev.halfTimeExactTop1Hit !== null) {
      htEval += 1;
      if (ev.halfTimeExactTop1Hit) htHits += 1;
    }
    if (ev.actualScoreProbPct !== null && Number.isFinite(ev.actualScoreProbPct)) {
      probSum += ev.actualScoreProbPct;
      probCount += 1;
    }
  }

  return {
    totalTracked,
    totalEvaluated: n,
    pendingCount,
    top1Hits,
    top1RatePct: pct(top1Hits, n),
    top3Hits,
    top3RatePct: pct(top3Hits, n),
    top5Hits,
    top5RatePct: pct(top5Hits, n),
    top10Hits,
    top10RatePct: pct(top10Hits, n),
    outcome1N2Hits,
    outcome1N2RatePct: pct(outcome1N2Hits, outcome1N2Denom),
    goalDiffHits,
    goalDiffRatePct: pct(goalDiffHits, goalDiffDenom),
    bttsHits,
    bttsRatePct: pct(bttsHits, bttsDenom),
    over25Hits,
    over25RatePct: pct(over25Hits, over25Denom),
    halfTimeTop1Evaluated: htEval,
    halfTimeTop1Hits: htHits,
    halfTimeTop1RatePct: pct(htHits, htEval),
    avgActualScoreProbPct: probCount > 0 ? round2(probSum / probCount) : null,
    dataSource: 'Prédictions enregistrées vs résultats officiels football-data.org v4',
  };
}

// ---------- Atomic Persistent Store ----------

function resolveStorePath(): string {
  const explicit = String(process.env.EXACT_SCORES_STORE_FILE || '').trim();
  if (explicit) return path.resolve(explicit);
  const dir = String(
    process.env.DATA_DIR ||
      process.env.VIP_DATA_DIR ||
      process.env.RENDER_DISK_PATH ||
      '',
  ).trim();
  const baseDir = dir ? path.resolve(dir) : path.resolve(__dirname, '..', 'data');
  return path.join(baseDir, 'drabo73_exact_scores_predictions.json');
}

let cachedStore: ExactScoresStoreFile | null = null;
let cachedStorePath = '';

function loadStore(): ExactScoresStoreFile {
  const target = resolveStorePath();
  if (cachedStore && cachedStorePath === target) return cachedStore;
  cachedStorePath = target;
  try {
    if (fs.existsSync(target)) {
      const parsed = JSON.parse(fs.readFileSync(target, 'utf8'));
      const cleanRecords: Record<string, TrackedExactScoreRecord> = {};
      if (parsed && typeof parsed.records === 'object' && parsed.records) {
        for (const [k, v] of Object.entries(parsed.records)) {
          if (/^\d+$/.test(k) && v && typeof v === 'object') {
            cleanRecords[k] = v as TrackedExactScoreRecord;
          }
        }
      }
      cachedStore = { version: 1, records: cleanRecords };
      return cachedStore;
    }
  } catch {
    // Fallback empty store if unreadable
  }
  cachedStore = { version: 1, records: {} };
  return cachedStore;
}

function saveStore(store: ExactScoresStoreFile): void {
  const target = resolveStorePath();
  const dir = path.dirname(target);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmp = `${target}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmp, target);
  cachedStore = store;
  cachedStorePath = target;
}

export function resetExactScoresStoreCache(): void {
  cachedStore = null;
  cachedStorePath = '';
}

export function getTrackedPrediction(matchId: string): TrackedExactScoreRecord | null {
  const cleanId = String(matchId || '').trim();
  if (!/^\d+$/.test(cleanId)) return null;
  const store = loadStore();
  return Object.prototype.hasOwnProperty.call(store.records, cleanId)
    ? store.records[cleanId]
    : null;
}

export function listTrackedPredictions(): TrackedExactScoreRecord[] {
  const store = loadStore();
  return Object.values(store.records).sort((a, b) => {
    const tA = Date.parse(a.utcDate || a.predictedAtUtc || '') || 0;
    const tB = Date.parse(b.utcDate || b.predictedAtUtc || '') || 0;
    return tB - tA;
  });
}

/**
 * Records a pre-match prediction atomically.
 * Never overwrites an existing prediction for a match that has already started or finished.
 */
export function recordPredictionIfEligible(input: {
  matchId: string;
  matchName: string;
  homeTeam: string;
  awayTeam: string;
  homeCrest: string | null;
  awayCrest: string | null;
  competitionCode: string | null;
  competitionName: string | null;
  utcDate: string | null;
  matchStatus: string | null;
  source: string;
  prediction: ExactScorePredictionPayload;
  officialResult?: OfficialResultSnapshot | null;
}): { saved: boolean; reason: string; record: TrackedExactScoreRecord | null } {
  const cleanId = String(input.matchId || '').trim();
  if (!/^\d+$/.test(cleanId)) {
    return { saved: false, reason: 'INVALID_MATCH_ID', record: null };
  }
  if (!input.prediction.available || input.prediction.topScores.length === 0) {
    return { saved: false, reason: 'INSUFFICIENT_DATA', record: null };
  }

  const store = loadStore();
  const existing = Object.prototype.hasOwnProperty.call(store.records, cleanId)
    ? store.records[cleanId]
    : null;

  const isStartedOrFinished =
    isLiveMatchStatus(input.matchStatus) || isFinishedMatchStatus(input.matchStatus);

  // Never overwrite an already-logged prediction once the match started/finished
  if (existing) {
    let changed = false;
    if (input.officialResult) {
      existing.officialResult = input.officialResult;
      const ev = evaluatePredictionAgainstResult(existing.prediction, input.officialResult);
      if (ev) {
        existing.evaluation = ev;
        changed = true;
      } else {
        changed = true;
      }
    }
    if (changed) {
      store.records[cleanId] = existing;
      saveStore(store);
    }
    return {
      saved: false,
      reason: isStartedOrFinished ? 'LOCKED_EXISTING_MATCH_STARTED' : 'ALREADY_TRACKED',
      record: existing,
    };
  }

  // Keep record integrity honest: if caller tracks an already-finished match,
  // record it explicitly with postMatch label only if caller passed officialResult.
  const nowUtc = new Date().toISOString();
  const official = input.officialResult ?? null;
  const evaluation = official
    ? evaluatePredictionAgainstResult(input.prediction, official, nowUtc)
    : null;

  const record: TrackedExactScoreRecord = {
    matchId: cleanId,
    matchName: input.matchName,
    homeTeam: input.homeTeam,
    awayTeam: input.awayTeam,
    homeCrest: input.homeCrest,
    awayCrest: input.awayCrest,
    competitionCode: input.competitionCode,
    competitionName: input.competitionName,
    utcDate: input.utcDate,
    predictedAtUtc: nowUtc,
    source: input.source,
    prediction: input.prediction,
    officialResult: official,
    evaluation,
  };

  store.records[cleanId] = record;

  // Enforce bounded store size (drop oldest entries first)
  const keys = Object.keys(store.records);
  if (keys.length > MAX_TRACKED_RECORDS) {
    const sortedOldestFirst = Object.values(store.records).sort((a, b) => {
      const tA = Date.parse(a.predictedAtUtc || '') || 0;
      const tB = Date.parse(b.predictedAtUtc || '') || 0;
      return tA - tB;
    });
    const toRemove = keys.length - MAX_TRACKED_RECORDS;
    for (let i = 0; i < toRemove; i += 1) {
      delete store.records[sortedOldestFirst[i].matchId];
    }
  }

  saveStore(store);
  return { saved: true, reason: isStartedOrFinished ? 'SAVED_WITH_OFFICIAL_RESULT' : 'SAVED_PREMATCH', record };
}

/**
 * Reconciles tracked predictions against fresh official match lists returned by football-data.org v4.
 */
export function reconcileRecordsWithMatches(matches: any[]): {
  reconciledCount: number;
  updatedRecords: TrackedExactScoreRecord[];
} {
  if (!Array.isArray(matches) || matches.length === 0) {
    return { reconciledCount: 0, updatedRecords: [] };
  }
  const store = loadStore();
  let reconciledCount = 0;
  const updatedRecords: TrackedExactScoreRecord[] = [];
  const nowUtc = new Date().toISOString();
  let dirty = false;

  for (const m of matches) {
    const matchId = String(m?.id ?? '').trim();
    if (!/^\d+$/.test(matchId)) continue;
    if (!Object.prototype.hasOwnProperty.call(store.records, matchId)) continue;
    const rec = store.records[matchId];
    const official: OfficialResultSnapshot = {
      status: String(m?.status || 'UNKNOWN').toUpperCase(),
      fullTime: normalizeScorePair(m?.score?.fullTime),
      halfTime: normalizeScorePair(m?.score?.halfTime),
      winner: m?.score?.winner ? String(m.score.winner) : null,
      updatedAtUtc: nowUtc,
    };

    const prevStatus = rec.officialResult?.status;
    const prevFt = formatScorePair(rec.officialResult?.fullTime ?? { home: null, away: null });
    const newFt = formatScorePair(official.fullTime);
    const prevHt = formatScorePair(rec.officialResult?.halfTime ?? { home: null, away: null });
    const newHt = formatScorePair(official.halfTime);

    const statusChanged = prevStatus !== official.status || prevFt !== newFt || prevHt !== newHt;
    if (statusChanged || (!rec.evaluation && isFinishedMatchStatus(official.status))) {
      rec.officialResult = official;
      const ev = evaluatePredictionAgainstResult(rec.prediction, official, nowUtc);
      if (ev) {
        const wasEvaluated = Boolean(rec.evaluation?.evaluated);
        rec.evaluation = ev;
        if (!wasEvaluated) reconciledCount += 1;
      }
      store.records[matchId] = rec;
      updatedRecords.push(rec);
      dirty = true;
    }
  }

  if (dirty) {
    saveStore(store);
  }
  return { reconciledCount, updatedRecords };
}
