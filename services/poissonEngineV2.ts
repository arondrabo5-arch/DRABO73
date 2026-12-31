/**
 * DRABO73 VIP PRONOS — Moteur Statistique V2 (Poisson Pondéré + Dixon-Coles + Calibration + VIP Ranking + Backtest)
 *
 * Principes stricts :
 *  - Zéro donnée inventée, zéro cote inventée, zéro promesse de gain.
 *  - Audit honnête : aucune simulation Monte-Carlo "5M" fictive n'est prétendue ;
 *    toutes les probabilités sont calculées exactement sur la grille analytique Poisson + Dixon-Coles.
 *  - Backtest strictement chronologique sans fuite future (walk-forward : utcDate < matchUtcDate).
 */

export const ENGINE_V2_VERSION = 'v2-dixon-coles';
export const DEFAULT_HALF_LIFE_DAYS = 50;
export const DEFAULT_SHRINKAGE_K = 5.0;
export const DEFAULT_VENUE_SHRINKAGE_K = 5.8;
export const DEFAULT_DIXON_COLES_RHO = -0.03;
export const DEFAULT_H2H_MAX_WEIGHT = 0.14;
export const DEFAULT_HOME_ADV_FACTOR = 1.07;
export const DEFAULT_AWAY_ADV_FACTOR = 0.93;
export const DEFAULT_LEAGUE_HOME_MEAN = 1.48;
export const DEFAULT_LEAGUE_AWAY_MEAN = 1.21;
export const DIXON_COLES_MLE_MIN_MATCHES = 40;

export type RiskLevel = 'FAIBLE' | 'MODERE' | 'ELEVE';

export const ASIAN_HANDICAP_LINES = [
  0, -0.25, 0.25, -0.5, 0.5, -0.75, 0.75, -1, 1, -1.25, 1.25, -1.5, 1.5, -2, 2,
] as const;

export const EUROPEAN_HANDICAP_LINES = [-1, -2, 1, 2] as const;

export interface AsianHandicapLineResult {
  line: number;
  label: string;
  side: 'home' | 'away';
  isQuarterLine: boolean;
  winPct: number;
  halfWinPct: number;
  pushPct: number;
  halfLossPct: number;
  lossPct: number;
  sumCheckPct: number;
  nonLossPct: number;
  effectiveWinPct: number;
  expectedSettlementUnit: number;
  raw: {
    win: number;
    halfWin: number;
    push: number;
    halfLoss: number;
    loss: number;
  };
  summary: string;
  explanation: string;
  winRule: string;
  pushRule: string;
  lossRule: string;
}

export interface EuropeanHandicapLineResult {
  line: number;
  label: string;
  displayLabel: string;
  homePct: number;
  drawPct: number;
  awayPct: number;
  sumCheckPct: number;
  topOutcome: '1' | 'N' | '2';
  topOutcomePct: number;
  raw: {
    home: number;
    draw: number;
    away: number;
  };
  explanation: string;
}

export interface TeamGoalTotalLine {
  line: number;
  overPct: number;
  underPct: number;
  sumCheckPct: number;
}

export interface TeamGoalTotalsDistribution {
  home: {
    expectedGoals: number;
    overUnderLines: TeamGoalTotalLine[];
  };
  away: {
    expectedGoals: number;
    overUnderLines: TeamGoalTotalLine[];
  };
  gridDimensions: string;
}

export interface RecommendedHandicapPick {
  type: 'ASIAN' | 'EUROPEAN';
  side: 'home' | 'away' | 'match';
  line: number;
  lineLabel: string;
  marketLabel: string;
  primaryProbabilityPct: number;
  winPct: number;
  halfWinPct?: number;
  pushPct?: number;
  halfLossPct?: number;
  lossPct?: number;
  justification: string;
}

export interface HandicapAnalysisResult {
  available: boolean;
  model: string;
  gridDimensions: string;
  gridCellsUsed: number;
  dixonColesRho: number;
  homeTeamName: string;
  awayTeamName: string;
  asian: {
    lines: number[];
    home: AsianHandicapLineResult[];
    away: AsianHandicapLineResult[];
  };
  european: EuropeanHandicapLineResult[];
  recommendedPicks: RecommendedHandicapPick[];
  methodologyNote: string;
  disclaimer: string;
}

export interface StrictFinishedMatch {
  id: number | null;
  utcDate: string;
  tsMs: number;
  competitionCode: string;
  competitionName: string;
  homeTeamId: number | null;
  homeTeamName: string;
  awayTeamId: number | null;
  awayTeamName: string;
  ftHome: number;
  ftAway: number;
  htHome: number | null;
  htAway: number | null;
}

export interface ExtendedTeamFormStats {
  matchesCount5: number;
  matchesCount10: number;
  wins10: number;
  draws10: number;
  losses10: number;
  goalsFor10: number;
  goalsAgainst10: number;
  avgGoalsFor10: number | null;
  avgGoalsAgainst10: number | null;
  formString10: string;
  // Moyennes pondérées par récence (demi-vie 28j)
  halfLifeDays: number;
  effectiveSampleSize: number;
  weightedAvgGoalsFor: number | null;
  weightedAvgGoalsAgainst: number | null;
  // Splits domicile / extérieur pondérés
  homeMatchesCount10: number;
  awayMatchesCount10: number;
  weightedHomeAvgGoalsFor: number | null;
  weightedHomeAvgGoalsAgainst: number | null;
  weightedAwayAvgGoalsFor: number | null;
  weightedAwayAvgGoalsAgainst: number | null;
  // 1ère mi-temps pondérée (strictement depuis score.halfTime officiel)
  htMatchesCount10: number;
  weightedHtGoalsFor: number | null;
  weightedHtGoalsAgainst: number | null;
}

export interface HeadToHeadSummary {
  matchesCount: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeAvgGoals: number | null;
  awayAvgGoals: number | null;
  weightApplied: number;
  note: string;
}

export interface LeagueBaselineRates {
  matchesUsed: number;
  competitionScoped: boolean;
  competitionCode: string | null;
  homeGoalsMean: number;
  awayGoalsMean: number;
  totalGoalsMean: number;
  drawRate: number;
  bttsRate: number;
  over25Rate: number;
  source: 'competition' | 'global_history' | 'empirical_prior';
}

export interface DixonColesDistribution {
  rho: number;
  maxGoalsUsed: number;
  probabilityMassCapturedPct: number;
  expectedTotalGoalsRaw: number;
  expectedTotalGoals: number;
  p1Raw: number;
  pxRaw: number;
  p2Raw: number;
  p1XRaw: number;
  pX2Raw: number;
  p12Raw: number;
  p1: number;
  px: number;
  p2: number;
  p1X: number;
  pX2: number;
  p12: number;
  probabilitySumCheck: number;
  rawProbabilitySumCheck: number;
  over0_5Raw: number;
  over1_5Raw: number;
  over2_5Raw: number;
  over3_5Raw: number;
  over4_5Raw: number;
  bttsRaw: number;
  overUnderLines: Array<{
    line: number;
    overRaw: number;
    underRaw: number;
    overPct: number;
    underPct: number;
  }>;
  bttsPct: number;
  bttsNoPct: number;
  mostLikelyGoalsRange: string;
  mostLikelyGoalsRangePct: number;
  gridDimensions: string;
  gridCellsCount: number;
  normalizedSumCheckPct: number;
  gridExpectedHome: number;
  gridExpectedAway: number;
  lambdaHomeGap: number;
  lambdaAwayGap: number;
  top10Scores: Array<{ home: number; away: number; prob: number }>;
  top5Scores: Array<{ home: number; away: number; prob: number }>;
  top3Scores: Array<{ home: number; away: number; prob: number }>;
}

export interface TeamStrengthMetrics {
  homeAttackIndex: number;
  homeDefenseIndex: number;
  awayAttackIndex: number;
  awayDefenseIndex: number;
  leagueHomeMean: number;
  leagueAwayMean: number;
  shrinkageK: number;
  venueShrinkageK: number;
  note: string;
}

export interface VipMarketPick {
  matchId: number | string;
  matchName: string;
  competition: string;
  utcDate: string;
  marketGroup: '1N2' | 'DOUBLE_CHANCE' | 'BUTS' | 'BTTS' | 'PREMIERE_MT' | 'CORNERS' | 'HANDICAP';
  marketKey: string;
  marketLabel: string;
  probabilityPct: number;
  riskLevel: RiskLevel;
  rankingScore: number;
  dataQualityScore: number;
  dataFreshnessDays: number | null;
  insufficientData: boolean;
  statisticalJustification: string;
}

export interface V2ParameterResult {
  lambdaHome: number;
  lambdaAway: number;
  lambdaHTHome: number | null;
  lambdaHTAway: number | null;
  hasRealHT: boolean;
  homeExtended: ExtendedTeamFormStats;
  awayExtended: ExtendedTeamFormStats;
  h2h: HeadToHeadSummary;
  leagueBaseline: LeagueBaselineRates;
  strengths: TeamStrengthMetrics;
  dixonColes: DixonColesDistribution;
  independentPoisson?: {
    rho: number;
    p1: number;
    px: number;
    p2: number;
    bttsPct: number;
    topScore: string;
    deltaDrawPct: number;
    deltaHomePct: number;
    deltaAwayPct: number;
  };
  halfTimeDixonColes: DixonColesDistribution | null;
  handicapAnalysis: HandicapAnalysisResult;
  halfTimeHandicapAnalysis: HandicapAnalysisResult | null;
  teamTotals: TeamGoalTotalsDistribution;
  rhoCalibration?: RhoCalibrationSummary;
  opponentStrength?: {
    homeOpponentsAnalyzed: number;
    awayOpponentsAnalyzed: number;
    homeAttackSosFactor: number;
    homeDefenseSosFactor: number;
    awayAttackSosFactor: number;
    awayDefenseSosFactor: number;
    note: string;
  };
  scoreProfile: {
    label: string;
    rhoApplied: number;
    top1Score: string;
    top1ProbPct: number;
    top5CumulativePct: number;
    top10CumulativePct: number;
    expectedTotalGoals: number;
    topScoreEntropyBits: number;
    isLowScoreClusterDominant: boolean;
    antiRepetitionNote: string;
  };
  simulationAudit: {
    monteCarloExecuted: false;
    method: string;
    gridMaxGoals: number;
    gridDimensions: string;
    gridCellsCount: number;
    massCapturedPct: number;
    normalizedSumCheckPct: number;
    gridExpectedHome: number;
    gridExpectedAway: number;
    lambdaHomeGap: number;
    lambdaAwayGap: number;
    dixonColesRho: number;
    note: string;
  };
}

export interface RhoCalibrationSummary {
  rhoBase: number;
  rhoApplied: number;
  method: 'MLE_PAST_ONLY' | 'REGULARIZED_DEFAULT' | 'EXPLICIT_OVERRIDE';
  sampleSize: number;
  lowScoreMatchesCount: number;
  note: string;
}

function parseStrictNonNegInt(val: unknown): number | null {
  if (val === null || val === undefined || typeof val === 'boolean' || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) return null;
  return num;
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

function round4(v: number): number {
  return Number(v.toFixed(4));
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function factorialSafe(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

function pmf(k: number, lam: number): number {
  if (!Number.isFinite(lam) || lam < 0 || !Number.isInteger(k) || k < 0) return 0;
  if (lam === 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lam) * Math.pow(lam, k)) / factorialSafe(k);
}

/**
 * Facteur de corrélation de Dixon-Coles τ(x, y; λ, μ, ρ) pour les scores bas (0-0, 1-0, 0-1, 1-1).
 * Borné à >= 0 afin de préserver une vraie distribution de probabilité.
 */
function dixonColesTau(x: number, y: number, lam: number, mu: number, rho: number): number {
  if (x === 0 && y === 0) return Math.max(0, 1 - lam * mu * rho);
  if (x === 0 && y === 1) return Math.max(0, 1 + lam * rho);
  if (x === 1 && y === 0) return Math.max(0, 1 + mu * rho);
  if (x === 1 && y === 1) return Math.max(0, 1 - rho);
  return 1;
}

/**
 * Distribution conjointe exacte de Poisson ajustée par Dixon-Coles (grille adaptative renormalisée).
 * Lorsque rho = 0, elle coïncide exactement avec le modèle de Poisson indépendant.
 */
export function computeDixonColesDistribution(
  lambdaHome: number,
  lambdaAway: number,
  rho = DEFAULT_DIXON_COLES_RHO,
  maxGoalsOverride?: number,
): DixonColesDistribution {
  if (!Number.isFinite(lambdaHome) || !Number.isFinite(lambdaAway) || lambdaHome < 0 || lambdaAway < 0) {
    throw new Error(`Paramètres Dixon-Coles invalides (lambdaHome=${lambdaHome}, lambdaAway=${lambdaAway})`);
  }
  const safeRho = Number.isFinite(rho) ? clamp(rho, -0.25, 0.25) : 0;
  const maxLambda = Math.max(lambdaHome, lambdaAway, 1);
  const maxGoals =
    maxGoalsOverride !== undefined
      ? Math.max(4, Math.floor(maxGoalsOverride))
      : Math.max(12, Math.ceil(maxLambda + 6 * Math.sqrt(maxLambda)));

  const cells: Array<{ home: number; away: number; prob: number }> = [];
  let rawSum = 0;

  for (let i = 0; i <= maxGoals; i++) {
    const pH = pmf(i, lambdaHome);
    for (let j = 0; j <= maxGoals; j++) {
      const pA = pmf(j, lambdaAway);
      const tau = safeRho !== 0 ? dixonColesTau(i, j, lambdaHome, lambdaAway, safeRho) : 1;
      const p = Math.max(0, pH * pA * tau);
      cells.push({ home: i, away: j, prob: p });
      rawSum += p;
    }
  }

  const invSum = rawSum > 0 ? 1 / rawSum : 1;
  let homeWinProb = 0;
  let drawProb = 0;
  let awayWinProb = 0;
  let bttsProb = 0;
  const totalGoalProb = new Float64Array(maxGoals * 2 + 1);

  let normalizedSum = 0;
  let gridExpectedHome = 0;
  let gridExpectedAway = 0;

  for (const c of cells) {
    c.prob *= invSum;
    normalizedSum += c.prob;
    gridExpectedHome += c.home * c.prob;
    gridExpectedAway += c.away * c.prob;
    if (c.home > c.away) homeWinProb += c.prob;
    else if (c.home === c.away) drawProb += c.prob;
    else awayWinProb += c.prob;
    if (c.home > 0 && c.away > 0) bttsProb += c.prob;
    const tot = c.home + c.away;
    if (tot < totalGoalProb.length) totalGoalProb[tot] += c.prob;
  }

  cells.sort((a, b) => (b.prob - a.prob) || (a.home + a.away - (b.home + b.away)));

  const goalLines = [0.5, 1.5, 2.5, 3.5, 4.5] as const;
  const overUnderLines = goalLines.map((line) => {
    const kMax = Math.floor(line);
    let underExact = 0;
    for (let g = 0; g <= Math.min(kMax, totalGoalProb.length - 1); g++) {
      underExact += totalGoalProb[g];
    }
    underExact = clamp(underExact, 0, 1);
    const overExact = clamp(1 - underExact, 0, 1);
    const underPct = round1(underExact * 100);
    const overPct = round1(100 - underPct);
    return {
      line,
      overRaw: overExact * 100,
      underRaw: underExact * 100,
      overPct,
      underPct,
    };
  });

  // Fourchette de 2 buts consécutifs la plus probable
  let bestRangeStart = 0;
  let bestRangeProb = -1;
  for (let r = 0; r < totalGoalProb.length - 1; r++) {
    const pPair = totalGoalProb[r] + totalGoalProb[r + 1];
    if (pPair > bestRangeProb) {
      bestRangeProb = pPair;
      bestRangeStart = r;
    }
  }

  const p1Raw = homeWinProb * 100;
  const pxRaw = drawProb * 100;
  const p2Raw = awayWinProb * 100;
  const p1XRaw = p1Raw + pxRaw;
  const pX2Raw = pxRaw + p2Raw;
  const p12Raw = p1Raw + p2Raw;
  let p1 = round1(p1Raw);
  let px = round1(pxRaw);
  let p2 = round1(p2Raw);
  const diff1N2 = round1(100 - (p1 + px + p2));
  if (diff1N2 !== 0) {
    if (p1 >= px && p1 >= p2) p1 = round1(p1 + diff1N2);
    else if (px >= p1 && px >= p2) px = round1(px + diff1N2);
    else p2 = round1(p2 + diff1N2);
  }
  const p1X = round1(p1 + px);
  const pX2 = round1(px + p2);
  const p12 = round1(p1 + p2);
  const bttsPct = round1(clamp(bttsProb, 0, 1) * 100);
  const lambdaTotal = lambdaHome + lambdaAway;

  return {
    rho: safeRho,
    maxGoalsUsed: maxGoals,
    probabilityMassCapturedPct: round4(clamp(rawSum, 0, 1) * 100),
    expectedTotalGoalsRaw: lambdaTotal,
    expectedTotalGoals: Number(lambdaTotal.toFixed(2)),
    p1Raw,
    pxRaw,
    p2Raw,
    p1XRaw,
    pX2Raw,
    p12Raw,
    p1,
    px,
    p2,
    p1X,
    pX2,
    p12,
    probabilitySumCheck: round1(p1 + px + p2),
    rawProbabilitySumCheck: round4(p1Raw + pxRaw + p2Raw),
    over0_5Raw: overUnderLines[0].overRaw,
    over1_5Raw: overUnderLines[1].overRaw,
    over2_5Raw: overUnderLines[2].overRaw,
    over3_5Raw: overUnderLines[3].overRaw,
    over4_5Raw: overUnderLines[4].overRaw,
    bttsRaw: clamp(bttsProb, 0, 1) * 100,
    overUnderLines,
    bttsPct,
    bttsNoPct: round1(100 - bttsPct),
    mostLikelyGoalsRange: `${bestRangeStart}-${bestRangeStart + 1} buts`,
    mostLikelyGoalsRangePct: round1(clamp(bestRangeProb, 0, 1) * 100),
    gridDimensions: `${maxGoals + 1}x${maxGoals + 1}`,
    gridCellsCount: cells.length,
    normalizedSumCheckPct: round4(normalizedSum * 100),
    gridExpectedHome: round4(gridExpectedHome),
    gridExpectedAway: round4(gridExpectedAway),
    lambdaHomeGap: round4(Math.abs(gridExpectedHome - lambdaHome)),
    lambdaAwayGap: round4(Math.abs(gridExpectedAway - lambdaAway)),
    top10Scores: cells.slice(0, 10),
    top5Scores: cells.slice(0, 5),
    top3Scores: cells.slice(0, 3),
  };
}

/**
 * Arrondit un vecteur de probabilités (en %) à 1 décimale tout en garantissant
 * une somme EXACTEMENT égale à 100.0 % (ajustement sur la plus grande composante non nulle).
 */
function roundPctGroupExact100(rawPcts: number[]): number[] {
  const rounded = rawPcts.map((v) => round1(Math.max(0, v)));
  let sum = rounded.reduce((a, b) => a + b, 0);
  const diff = round1(100 - sum);
  if (diff !== 0) {
    let bestIdx = 0;
    for (let i = 1; i < rawPcts.length; i++) {
      if (rawPcts[i] > rawPcts[bestIdx]) bestIdx = i;
    }
    rounded[bestIdx] = round1(Math.max(0, rounded[bestIdx] + diff));
    sum = rounded.reduce((a, b) => a + b, 0);
  }
  return rounded;
}

function formatHandicapLineLabel(line: number): string {
  if (line === 0) return '0';
  return line > 0 ? `+${line}` : `${line}`;
}

/**
 * Construit la grille analytique exacte normalisée (Poisson + Dixon-Coles) afin de calculer
 * toutes les lignes de Handicap Asiatique et Européen sur 100 % de la distribution.
 */
function buildNormalizedScoreCells(
  lambdaHome: number,
  lambdaAway: number,
  rho: number,
  maxGoalsOverride?: number,
): { cells: Array<{ home: number; away: number; prob: number }>; maxGoals: number; gridDimensions: string; safeRho: number } {
  const safeRho = Number.isFinite(rho) ? clamp(rho, -0.25, 0.25) : 0;
  const maxLambda = Math.max(lambdaHome, lambdaAway, 1);
  const maxGoals =
    maxGoalsOverride !== undefined
      ? Math.max(4, Math.floor(maxGoalsOverride))
      : Math.max(12, Math.ceil(maxLambda + 6 * Math.sqrt(maxLambda)));

  const cells: Array<{ home: number; away: number; prob: number }> = [];
  let rawSum = 0;
  for (let i = 0; i <= maxGoals; i++) {
    const pH = pmf(i, lambdaHome);
    for (let j = 0; j <= maxGoals; j++) {
      const pA = pmf(j, lambdaAway);
      const tau = safeRho !== 0 ? dixonColesTau(i, j, lambdaHome, lambdaAway, safeRho) : 1;
      const p = Math.max(0, pH * pA * tau);
      cells.push({ home: i, away: j, prob: p });
      rawSum += p;
    }
  }
  const invSum = rawSum > 0 ? 1 / rawSum : 1;
  for (const c of cells) c.prob *= invSum;
  return { cells, maxGoals, gridDimensions: `${maxGoals + 1}x${maxGoals + 1}`, safeRho };
}

/**
 * Calcule intégralement les Handicaps Asiatiques (0, ±0.25, ±0.5, ±0.75, ±1, ±1.25, ±1.5, ±2)
 * et Européens (-1, -2, +1, +2 en 1/N/2) sur toute la distribution exacte des scores.
 */
export function computeHandicapAnalysisFromCells(
  cells: Array<{ home: number; away: number; prob: number }>,
  options: {
    homeTeamName?: string;
    awayTeamName?: string;
    gridDimensions: string;
    rho: number;
  },
): HandicapAnalysisResult {
  const homeTeamName = String(options.homeTeamName || 'Domicile').trim();
  const awayTeamName = String(options.awayTeamName || 'Extérieur').trim();

  const settleSingle = (teamGoals: number, oppGoals: number, line: number): 1 | 0 | -1 => {
    const diff = teamGoals + line - oppGoals;
    if (diff > 1e-9) return 1;
    if (Math.abs(diff) <= 1e-9) return 0;
    return -1;
  };

  const evalAsianLine = (line: number, side: 'home' | 'away'): AsianHandicapLineResult => {
    const isQuarterLine = Math.abs(line * 2 - Math.round(line * 2)) > 1e-9;
    let win = 0;
    let halfWin = 0;
    let push = 0;
    let halfLoss = 0;
    let loss = 0;

    for (const c of cells) {
      const tg = side === 'home' ? c.home : c.away;
      const og = side === 'home' ? c.away : c.home;
      if (!isQuarterLine) {
        const s = settleSingle(tg, og, line);
        if (s === 1) win += c.prob;
        else if (s === 0) push += c.prob;
        else loss += c.prob;
      } else {
        const s1 = settleSingle(tg, og, line - 0.25);
        const s2 = settleSingle(tg, og, line + 0.25);
        const sum = s1 + s2;
        if (sum === 2) win += c.prob;
        else if (sum === 1) halfWin += c.prob;
        else if (sum === 0) push += c.prob;
        else if (sum === -1) halfLoss += c.prob;
        else loss += c.prob;
      }
    }

    const rWin = win * 100;
    const rHalfWin = halfWin * 100;
    const rPush = push * 100;
    const rHalfLoss = halfLoss * 100;
    const rLoss = loss * 100;
    const [winPct, halfWinPct, pushPct, halfLossPct, lossPct] = roundPctGroupExact100([
      rWin, rHalfWin, rPush, rHalfLoss, rLoss,
    ]);
    const nonLossPct = round1(winPct + halfWinPct + pushPct);
    const effectiveWinPct = round1(rWin + 0.5 * rHalfWin);
    const expectedSettlementUnit = Number(((rWin + 0.5 * rHalfWin - 0.5 * rHalfLoss - rLoss) / 100).toFixed(4));
    const label = formatHandicapLineLabel(line);
    const sideName = side === 'home' ? homeTeamName : awayTeamName;
    const parts: string[] = [`Gain ${winPct}%`];
    if (isQuarterLine || halfWinPct > 0) parts.push(`½G ${halfWinPct}%`);
    if (pushPct > 0 || !isQuarterLine) parts.push(`Remb. ${pushPct}%`);
    if (isQuarterLine || halfLossPct > 0) parts.push(`½P ${halfLossPct}%`);
    parts.push(`Perte ${lossPct}%`);

    let winRule = '';
    let pushRule = '';
    let lossRule = '';
    if (line === 0) {
      winRule = `${sideName} gagne le match.`;
      pushRule = 'Match nul : mise remboursée.';
      lossRule = `${sideName} perd le match.`;
    } else if (!isQuarterLine) {
      const margin = Math.abs(line);
      const isWhole = Math.abs(line - Math.round(line)) < 1e-9;
      if (line < 0) {
        if (isWhole) {
          winRule = `${sideName} gagne par ${margin + 1} buts ou plus.`;
          pushRule = `${sideName} gagne par exactement ${margin} but${margin > 1 ? 's' : ''} : remboursé.`;
          lossRule = `${sideName} gagne de moins de ${margin} but${margin > 1 ? 's' : ''}, fait nul ou perd.`;
        } else {
          const minWin = Math.ceil(margin);
          winRule = `${sideName} gagne par ${minWin} but${minWin > 1 ? 's' : ''} ou plus.`;
          pushRule = 'Pas de remboursement (demi-but).';
          lossRule = `Victoire par moins de ${minWin} but${minWin > 1 ? 's' : ''}, nul ou défaite.`;
        }
      } else {
        if (isWhole) {
          winRule = `${sideName} gagne, fait nul ou perd par moins de ${margin} but${margin > 1 ? 's' : ''}.`;
          pushRule = `${sideName} perd par exactement ${margin} but${margin > 1 ? 's' : ''} : remboursé.`;
          lossRule = `${sideName} perd par ${margin + 1} buts ou plus.`;
        } else {
          const maxLoss = Math.floor(margin);
          winRule = `${sideName} gagne, fait nul ou perd par au plus ${maxLoss} but${maxLoss > 1 ? 's' : ''}.`;
          pushRule = 'Pas de remboursement (demi-but).';
          lossRule = `${sideName} perd par ${maxLoss + 1} buts ou plus.`;
        }
      }
    } else {
      const l1 = formatHandicapLineLabel(line - 0.25);
      const l2 = formatHandicapLineLabel(line + 0.25);
      winRule = `Les deux moitiés (${l1} / ${l2}) gagnent.`;
      pushRule = `Split 50/50 (${l1} et ${l2}) : possible demi-gain ou demi-perte avec moitié remboursée.`;
      lossRule = `Les deux moitiés (${l1} / ${l2}) perdent.`;
    }
    const explanation = `Gagnant : ${winRule} Remboursé : ${pushRule} Perdant : ${lossRule}`;

    return {
      line,
      label,
      side,
      isQuarterLine,
      winPct,
      halfWinPct,
      pushPct,
      halfLossPct,
      lossPct,
      sumCheckPct: round1(winPct + halfWinPct + pushPct + halfLossPct + lossPct),
      nonLossPct,
      effectiveWinPct,
      expectedSettlementUnit,
      raw: {
        win: round4(rWin),
        halfWin: round4(rHalfWin),
        push: round4(rPush),
        halfLoss: round4(rHalfLoss),
        loss: round4(rLoss),
      },
      summary: parts.join(' • '),
      explanation,
      winRule,
      pushRule,
      lossRule,
    };
  };

  const asianHome = ASIAN_HANDICAP_LINES.map((line) => evalAsianLine(line, 'home'));
  const asianAway = ASIAN_HANDICAP_LINES.map((line) => evalAsianLine(line, 'away'));

  const european: EuropeanHandicapLineResult[] = EUROPEAN_HANDICAP_LINES.map((line) => {
    let h = 0;
    let d = 0;
    let a = 0;
    for (const c of cells) {
      const adjH = c.home + line;
      if (adjH > c.away) h += c.prob;
      else if (adjH === c.away) d += c.prob;
      else a += c.prob;
    }
    const rH = h * 100;
    const rD = d * 100;
    const rA = a * 100;
    const [homePct, drawPct, awayPct] = roundPctGroupExact100([rH, rD, rA]);
    const label = formatHandicapLineLabel(line);
    const maxPct = Math.max(homePct, drawPct, awayPct);
    const topOutcome: '1' | 'N' | '2' =
      maxPct === homePct ? '1' : maxPct === awayPct ? '2' : 'N';
    const marginAbs = Math.abs(line);
    const explanation =
      line < 0
        ? `Handicap virtuel ${label} appliqué à ${homeTeamName} : 1 si victoire par ${marginAbs + 1}+ buts, N si victoire par exactement ${marginAbs} but${marginAbs > 1 ? 's' : ''}, 2 sinon (pas de remboursement).`
        : `Avantage virtuel ${label} donné à ${homeTeamName} : 1 si victoire, nul ou défaite par ≤${marginAbs - 1} but${marginAbs - 1 > 1 ? 's' : ''}, N si défaite par exactement ${marginAbs} but${marginAbs > 1 ? 's' : ''}, 2 si défaite par ${marginAbs + 1}+ buts.`;
    return {
      line,
      label,
      displayLabel: `EH ${label} (1 / N / 2)`,
      homePct,
      drawPct,
      awayPct,
      sumCheckPct: round1(homePct + drawPct + awayPct),
      topOutcome,
      topOutcomePct: maxPct,
      raw: {
        home: round4(rH),
        draw: round4(rD),
        away: round4(rA),
      },
      explanation,
    };
  });

  // Top sélections équilibrées (informatives, ni triviales >92% ni trop risquées <55%)
  const recommendedCandidates: Array<RecommendedHandicapPick & { score: number }> = [];
  for (const row of [...asianHome, ...asianAway]) {
    if (Math.abs(row.line) > 1.5) continue;
    if (row.winPct >= 42 && row.nonLossPct >= 62 && row.nonLossPct <= 92) {
      const teamLabel = row.side === 'home' ? homeTeamName : awayTeamName;
      recommendedCandidates.push({
        type: 'ASIAN',
        side: row.side,
        line: row.line,
        lineLabel: row.label,
        marketLabel: `AH ${teamLabel} ${row.label}`,
        primaryProbabilityPct: row.effectiveWinPct,
        winPct: row.winPct,
        halfWinPct: row.halfWinPct,
        pushPct: row.pushPct,
        halfLossPct: row.halfLossPct,
        lossPct: row.lossPct,
        justification: `Gain ${row.winPct}%${row.halfWinPct > 0 ? ` • ½G ${row.halfWinPct}%` : ''}${row.pushPct > 0 ? ` • Remb. ${row.pushPct}%` : ''} • Non-perte ${row.nonLossPct}%`,
        score: row.effectiveWinPct * 0.65 + row.nonLossPct * 0.35 - Math.abs(row.line) * 2.5,
      });
    }
  }
  for (const er of european) {
    if (er.topOutcomePct >= 58 && er.topOutcomePct <= 90) {
      const outcomeLabel =
        er.topOutcome === '1'
          ? `${homeTeamName} (1)`
          : er.topOutcome === '2'
            ? `${awayTeamName} (2)`
            : 'Nul (N)';
      recommendedCandidates.push({
        type: 'EUROPEAN',
        side: 'match',
        line: er.line,
        lineLabel: er.label,
        marketLabel: `EH ${er.label} : ${outcomeLabel}`,
        primaryProbabilityPct: er.topOutcomePct,
        winPct: er.topOutcomePct,
        justification: `1: ${er.homePct}% • N: ${er.drawPct}% • 2: ${er.awayPct}% (somme 100,0%)`,
        score: er.topOutcomePct * 0.9 - Math.abs(er.line) * 2.0,
      });
    }
  }
  recommendedCandidates.sort((a, b) => b.score - a.score);
  const recommendedPicks: RecommendedHandicapPick[] = recommendedCandidates
    .slice(0, 4)
    .map(({ score: _s, ...rest }) => rest);

  return {
    available: true,
    model: `Grille analytique exacte Poisson + Dixon-Coles (${options.gridDimensions})`,
    gridDimensions: options.gridDimensions,
    gridCellsUsed: cells.length,
    dixonColesRho: options.rho,
    homeTeamName,
    awayTeamName,
    asian: {
      lines: [...ASIAN_HANDICAP_LINES],
      home: asianHome,
      away: asianAway,
    },
    european,
    recommendedPicks,
    methodologyNote:
      'Calculé sur 100 % des cellules normalisées de la distribution exacte des scores. Lignes quart de but (±0.25, ±0.75, ±1.25) décomposées à 50/50 en demi-gain, remboursement et demi-perte.',
    disclaimer:
      'Probabilités mathématiques estimées — aucune cote inventée, aucune promesse de gain.',
  };
}

/**
 * Calcule les totaux de buts individuels Domicile / Extérieur (Plus/Moins 0.5, 1.5, 2.5, 3.5)
 * directement depuis la grille normalisée des scores (cohérence exacte 100,0 %).
 */
export function computeTeamGoalTotalsFromCells(
  cells: Array<{ home: number; away: number; prob: number }>,
  gridDimensions: string,
): TeamGoalTotalsDistribution {
  const lines = [0.5, 1.5, 2.5, 3.5];
  let expectedHome = 0;
  let expectedAway = 0;
  for (const c of cells) {
    expectedHome += c.home * c.prob;
    expectedAway += c.away * c.prob;
  }
  const buildLines = (side: 'home' | 'away'): TeamGoalTotalLine[] =>
    lines.map((line) => {
      let over = 0;
      let under = 0;
      for (const c of cells) {
        const g = side === 'home' ? c.home : c.away;
        if (g > line) over += c.prob;
        else under += c.prob;
      }
      const [overPct, underPct] = roundPctGroupExact100([over * 100, under * 100]);
      return { line, overPct, underPct, sumCheckPct: round1(overPct + underPct) };
    });

  return {
    home: {
      expectedGoals: round4(expectedHome),
      overUnderLines: buildLines('home'),
    },
    away: {
      expectedGoals: round4(expectedAway),
      overUnderLines: buildLines('away'),
    },
    gridDimensions,
  };
}

/**
 * Helper direct pour calculer le module Handicap à partir de (λHome, λAway, ρ).
 */
export function computeHandicapAnalysis(
  lambdaHome: number,
  lambdaAway: number,
  rho = DEFAULT_DIXON_COLES_RHO,
  homeTeamName?: string,
  awayTeamName?: string,
): HandicapAnalysisResult {
  const { cells, gridDimensions, safeRho } = buildNormalizedScoreCells(lambdaHome, lambdaAway, rho);
  return computeHandicapAnalysisFromCells(cells, {
    homeTeamName,
    awayTeamName,
    gridDimensions,
    rho: safeRho,
  });
}

/**
 * Filtre strictement les matchs terminés, dédupliqués, sans score corrompu ni fuite future (ts < refMs).
 */
export function filterStrictFinishedMatches(
  rawMatches: any[],
  referenceTimeMs: number,
): StrictFinishedMatch[] {
  const seenIds = new Set<number>();
  const seenComposite = new Set<string>();
  const clean: StrictFinishedMatch[] = [];

  for (const m of Array.isArray(rawMatches) ? rawMatches : []) {
    if (!m || m.status !== 'FINISHED') continue;
    const tsMs = m.utcDate ? new Date(m.utcDate).getTime() : NaN;
    if (!Number.isFinite(tsMs) || tsMs >= referenceTimeMs) continue;

    const ftHome = parseStrictNonNegInt(m.score?.fullTime?.home);
    const ftAway = parseStrictNonNegInt(m.score?.fullTime?.away);
    if (ftHome === null || ftAway === null) continue;

    const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
    const aId = m.awayTeam?.id && Number(m.awayTeam.id) > 0 ? Number(m.awayTeam.id) : null;
    if (hId && aId && hId === aId) continue;

    const hName = String(m.homeTeam?.name || '').trim();
    const aName = String(m.awayTeam?.name || '').trim();
    const dayKey = new Date(tsMs).toISOString().slice(0, 10);
    const compKey = `${dayKey}|${hId ?? hName.toLowerCase()}|${aId ?? aName.toLowerCase()}`;
    const numId = m.id && Number(m.id) > 0 ? Number(m.id) : null;

    if (numId !== null && seenIds.has(numId)) continue;
    if (seenComposite.has(compKey)) continue;
    if (numId !== null) seenIds.add(numId);
    seenComposite.add(compKey);

    const rawHtH = parseStrictNonNegInt(m.score?.halfTime?.home);
    const rawHtA = parseStrictNonNegInt(m.score?.halfTime?.away);
    const htValid =
      rawHtH !== null &&
      rawHtA !== null &&
      rawHtH <= ftHome &&
      rawHtA <= ftAway;

    clean.push({
      id: numId,
      utcDate: m.utcDate,
      tsMs,
      competitionCode: String(m.competition?.code || '').trim().toUpperCase(),
      competitionName: String(m.competition?.name || 'Compétition Officielle').trim(),
      homeTeamId: hId,
      homeTeamName: hName,
      awayTeamId: aId,
      awayTeamName: aName,
      ftHome,
      ftAway,
      htHome: htValid ? rawHtH : null,
      htAway: htValid ? rawHtA : null,
    });
  }

  clean.sort((a, b) => b.tsMs - a.tsMs);
  return clean;
}

function teamMatchesEntry(
  m: StrictFinishedMatch,
  teamId: number | null,
  teamNameLower: string,
): { matched: boolean; isHome: boolean } {
  const hLow = m.homeTeamName.toLowerCase();
  const aLow = m.awayTeamName.toLowerCase();
  if (teamId && m.homeTeamId && m.awayTeamId) {
    const isH = m.homeTeamId === teamId;
    const isA = m.awayTeamId === teamId;
    return { matched: isH !== isA, isHome: isH };
  }
  const isH = (teamId !== null && m.homeTeamId === teamId) || (teamNameLower !== '' && hLow === teamNameLower);
  const isA = (teamId !== null && m.awayTeamId === teamId) || (teamNameLower !== '' && aLow === teamNameLower);
  return { matched: isH !== isA, isHome: isH };
}

function recencyWeight(matchTsMs: number, refMs: number, index: number, halfLifeDays: number): number {
  const ageDays = Math.max(0, (refMs - matchTsMs) / 86_400_000);
  const dateDecay = Math.exp((-Math.LN2 * ageDays) / Math.max(7, halfLifeDays));
  const rankDecay = Math.pow(0.92, index);
  return dateDecay * rankDecay;
}

/**
 * Calcule la forme étendue (5 et 10 derniers matchs), les moyennes pondérées par récence,
 * et les performances domicile / extérieur strictement réelles.
 */
export function computeExtendedTeamFormStats(
  teamId: number | string | undefined,
  teamName: string,
  strictHistory: StrictFinishedMatch[],
  refMs: number,
  halfLifeDays = DEFAULT_HALF_LIFE_DAYS,
): ExtendedTeamFormStats {
  const numId = teamId && Number(teamId) > 0 ? Number(teamId) : null;
  const targetLower = String(teamName || '').trim().toLowerCase();

  const teamMatches: Array<{ match: StrictFinishedMatch; isHome: boolean }> = [];
  for (const m of strictHistory) {
    const res = teamMatchesEntry(m, numId, targetLower);
    if (res.matched) {
      teamMatches.push({ match: m, isHome: res.isHome });
    }
  }

  const last10 = teamMatches.slice(0, 10);
  const matchesCount5 = Math.min(5, teamMatches.length);
  const matchesCount10 = last10.length;

  let wins10 = 0;
  let draws10 = 0;
  let losses10 = 0;
  let goalsFor10 = 0;
  let goalsAgainst10 = 0;
  const chars10: Array<'V' | 'N' | 'D'> = [];

  let wSum = 0;
  let wSqSum = 0;
  let wGf = 0;
  let wGa = 0;

  let hCount10 = 0;
  let hWSum = 0;
  let hWGf = 0;
  let hWGa = 0;

  let aCount10 = 0;
  let aWSum = 0;
  let aWGf = 0;
  let aWGa = 0;

  let htCount10 = 0;
  let htWSum = 0;
  let htWGf = 0;
  let htWGa = 0;

  for (let idx = 0; idx < last10.length; idx++) {
    const { match: m, isHome } = last10[idx];
    const gf = isHome ? m.ftHome : m.ftAway;
    const ga = isHome ? m.ftAway : m.ftHome;
    const w = recencyWeight(m.tsMs, refMs, idx, halfLifeDays);

    goalsFor10 += gf;
    goalsAgainst10 += ga;
    if (gf > ga) {
      wins10++;
      chars10.push('V');
    } else if (gf === ga) {
      draws10++;
      chars10.push('N');
    } else {
      losses10++;
      chars10.push('D');
    }

    wSum += w;
    wSqSum += w * w;
    wGf += w * gf;
    wGa += w * ga;

    if (isHome) {
      hCount10++;
      hWSum += w;
      hWGf += w * gf;
      hWGa += w * ga;
    } else {
      aCount10++;
      aWSum += w;
      aWGf += w * gf;
      aWGa += w * ga;
    }

    if (m.htHome !== null && m.htAway !== null) {
      const htGf = isHome ? m.htHome : m.htAway;
      const htGa = isHome ? m.htAway : m.htHome;
      htCount10++;
      htWSum += w;
      htWGf += w * htGf;
      htWGa += w * htGa;
    }
  }

  const effectiveSampleSize = wSqSum > 0 ? Number(((wSum * wSum) / wSqSum).toFixed(2)) : 0;

  return {
    matchesCount5,
    matchesCount10,
    wins10,
    draws10,
    losses10,
    goalsFor10,
    goalsAgainst10,
    avgGoalsFor10: matchesCount10 > 0 ? Number((goalsFor10 / matchesCount10).toFixed(2)) : null,
    avgGoalsAgainst10: matchesCount10 > 0 ? Number((goalsAgainst10 / matchesCount10).toFixed(2)) : null,
    formString10: chars10.length > 0 ? chars10.join('-') : 'Indisponible',
    halfLifeDays,
    effectiveSampleSize,
    weightedAvgGoalsFor: wSum > 0 ? round4(wGf / wSum) : null,
    weightedAvgGoalsAgainst: wSum > 0 ? round4(wGa / wSum) : null,
    homeMatchesCount10: hCount10,
    awayMatchesCount10: aCount10,
    weightedHomeAvgGoalsFor: hWSum > 0 ? round4(hWGf / hWSum) : null,
    weightedHomeAvgGoalsAgainst: hWSum > 0 ? round4(hWGa / hWSum) : null,
    weightedAwayAvgGoalsFor: aWSum > 0 ? round4(aWGf / aWSum) : null,
    weightedAwayAvgGoalsAgainst: aWSum > 0 ? round4(aWGa / aWSum) : null,
    htMatchesCount10: htCount10,
    weightedHtGoalsFor: htWSum > 0 ? round4(htWGf / htWSum) : null,
    weightedHtGoalsAgainst: htWSum > 0 ? round4(htWGa / htWSum) : null,
  };
}

/**
 * Calcule la ligne de base réelle de la ligue (moyenne buts domicile/extérieur, taux nul/BTTS/Over2.5)
 * à partir des matchs historiques strictement antérieurs.
 */
export function computeLeagueBaselineRates(
  competitionCode: string | null | undefined,
  strictHistory: StrictFinishedMatch[],
): LeagueBaselineRates {
  const code = String(competitionCode || '').trim().toUpperCase() || null;
  const compMatches = code ? strictHistory.filter((m) => m.competitionCode === code) : [];

  const pool =
    compMatches.length >= 12
      ? compMatches
      : strictHistory.length >= 20
        ? strictHistory
        : null;

  if (!pool) {
    return {
      matchesUsed: strictHistory.length,
      competitionScoped: false,
      competitionCode: code,
      homeGoalsMean: DEFAULT_LEAGUE_HOME_MEAN,
      awayGoalsMean: DEFAULT_LEAGUE_AWAY_MEAN,
      totalGoalsMean: Number((DEFAULT_LEAGUE_HOME_MEAN + DEFAULT_LEAGUE_AWAY_MEAN).toFixed(2)),
      drawRate: 0.255,
      bttsRate: 0.51,
      over25Rate: 0.50,
      source: 'empirical_prior',
    };
  }

  let hSum = 0;
  let aSum = 0;
  let draws = 0;
  let btts = 0;
  let o25 = 0;
  for (const m of pool) {
    hSum += m.ftHome;
    aSum += m.ftAway;
    if (m.ftHome === m.ftAway) draws++;
    if (m.ftHome > 0 && m.ftAway > 0) btts++;
    if (m.ftHome + m.ftAway >= 3) o25++;
  }
  const n = pool.length;
  const hRaw = hSum / n;
  const aRaw = aSum / n;
  // Léger shrinkage vers les moyennes européennes historiques si n < 60
  const alpha = n / (n + 15);
  const homeGoalsMean = Number((alpha * hRaw + (1 - alpha) * DEFAULT_LEAGUE_HOME_MEAN).toFixed(3));
  const awayGoalsMean = Number((alpha * aRaw + (1 - alpha) * DEFAULT_LEAGUE_AWAY_MEAN).toFixed(3));

  return {
    matchesUsed: n,
    competitionScoped: pool === compMatches,
    competitionCode: code,
    homeGoalsMean,
    awayGoalsMean,
    totalGoalsMean: Number((homeGoalsMean + awayGoalsMean).toFixed(2)),
    drawRate: Number((draws / n).toFixed(3)),
    bttsRate: Number((btts / n).toFixed(3)),
    over25Rate: Number((o25 / n).toFixed(3)),
    source: pool === compMatches ? 'competition' : 'global_history',
  };
}

/**
 * Confrontations directes strictement réelles et antérieures au match.
 */
export function computeHeadToHeadSummary(
  homeTeamId: number | string | undefined,
  homeTeamName: string,
  awayTeamId: number | string | undefined,
  awayTeamName: string,
  strictHistory: StrictFinishedMatch[],
): HeadToHeadSummary {
  const hId = homeTeamId && Number(homeTeamId) > 0 ? Number(homeTeamId) : null;
  const aId = awayTeamId && Number(awayTeamId) > 0 ? Number(awayTeamId) : null;
  const hLow = String(homeTeamName || '').trim().toLowerCase();
  const aLow = String(awayTeamName || '').trim().toLowerCase();

  let count = 0;
  let homeWins = 0;
  let draws = 0;
  let awayWins = 0;
  let hGoals = 0;
  let aGoals = 0;

  for (const m of strictHistory) {
    const isDirect =
      (teamMatchesEntry(m, hId, hLow).matched && teamMatchesEntry(m, aId, aLow).matched);
    if (!isDirect) continue;
    const hIsMatchHome = teamMatchesEntry(m, hId, hLow).isHome;
    const hg = hIsMatchHome ? m.ftHome : m.ftAway;
    const ag = hIsMatchHome ? m.ftAway : m.ftHome;
    count++;
    hGoals += hg;
    aGoals += ag;
    if (hg > ag) homeWins++;
    else if (hg === ag) draws++;
    else awayWins++;
    if (count >= 6) break;
  }

  if (count === 0) {
    return {
      matchesCount: 0,
      homeWins: 0,
      draws: 0,
      awayWins: 0,
      homeAvgGoals: null,
      awayAvgGoals: null,
      weightApplied: 0,
      note: 'Aucune confrontation directe antérieure vérifiée dans l’historique disponible.',
    };
  }

  const weightApplied = Number(clamp((count / (count + 6)) * DEFAULT_H2H_MAX_WEIGHT, 0.03, DEFAULT_H2H_MAX_WEIGHT).toFixed(3));
  return {
    matchesCount: count,
    homeWins,
    draws,
    awayWins,
    homeAvgGoals: Number((hGoals / count).toFixed(2)),
    awayAvgGoals: Number((aGoals / count).toFixed(2)),
    weightApplied,
    note: `${count} confrontation(s) directe(s) réelle(s) intégrée(s) avec pondération prudente de ${Math.round(weightApplied * 100)}%.`,
  };
}

/**
 * Estime ρ de Dixon-Coles par maximum de vraisemblance régularisé (MLE)
 * STRICTEMENT sur des matchs terminés antérieurs (zéro fuite future).
 * Utilise un prior gaussien centré sur priorRho pour éviter tout sur-apprentissage sur petits échantillons.
 */
export function fitDixonColesRhoMle(
  strictHistory: StrictFinishedMatch[],
  options: {
    maxAbsRho?: number;
    minMatches?: number;
    priorRho?: number;
    priorStrength?: number;
  } = {},
): {
  rho: number;
  sampleSize: number;
  lowScoreMatchesCount: number;
  calibrated: boolean;
  method: 'MLE_PAST_ONLY' | 'REGULARIZED_DEFAULT';
  note: string;
} {
  const maxAbs = clamp(options.maxAbsRho ?? 0.11, 0.04, 0.22);
  const minMatches = Math.max(20, options.minMatches ?? DIXON_COLES_MLE_MIN_MATCHES);
  const priorRho = clamp(options.priorRho ?? DEFAULT_DIXON_COLES_RHO, -maxAbs, maxAbs);
  const priorStrength = Math.max(10, options.priorStrength ?? 220);

  const n = strictHistory.length;
  const lowScoreMatchesCount = strictHistory.filter((m) => m.ftHome <= 1 && m.ftAway <= 1).length;
  if (n < minMatches || lowScoreMatchesCount < 8) {
    return {
      rho: priorRho,
      sampleSize: n,
      lowScoreMatchesCount,
      calibrated: false,
      method: 'REGULARIZED_DEFAULT',
      note: `Historique antérieur insuffisant (${n}/${minMatches} matchs requis) — prior régularisé ρ=${priorRho} appliqué.`,
    };
  }

  let sumH = 0;
  let sumA = 0;
  const teamTotals = new Map<string, { gf: number; ga: number; n: number }>();
  for (const m of strictHistory) {
    sumH += m.ftHome;
    sumA += m.ftAway;
    const hKey = m.homeTeamId ? `id:${m.homeTeamId}` : `nm:${m.homeTeamName.toLowerCase()}`;
    const aKey = m.awayTeamId ? `id:${m.awayTeamId}` : `nm:${m.awayTeamName.toLowerCase()}`;
    const hr = teamTotals.get(hKey) || { gf: 0, ga: 0, n: 0 };
    hr.gf += m.ftHome; hr.ga += m.ftAway; hr.n += 1;
    teamTotals.set(hKey, hr);
    const ar = teamTotals.get(aKey) || { gf: 0, ga: 0, n: 0 };
    ar.gf += m.ftAway; ar.ga += m.ftHome; ar.n += 1;
    teamTotals.set(aKey, ar);
  }
  const meanH = Math.max(0.5, sumH / n);
  const meanA = Math.max(0.5, sumA / n);
  const meanAll = (meanH + meanA) / 2;

  // Pré-calculer (x, y, lam, mu) uniquement pour les scores bas {0,1}x{0,1} avec lissage fort
  const lowRows: Array<{ x: number; y: number; lam: number; mu: number }> = [];
  for (const m of strictHistory) {
    if (m.ftHome > 1 || m.ftAway > 1) continue;
    const hKey = m.homeTeamId ? `id:${m.homeTeamId}` : `nm:${m.homeTeamName.toLowerCase()}`;
    const aKey = m.awayTeamId ? `id:${m.awayTeamId}` : `nm:${m.awayTeamName.toLowerCase()}`;
    const hr = teamTotals.get(hKey)!;
    const ar = teamTotals.get(aKey)!;
    const hAtt = ((hr.gf + 4 * meanAll) / (hr.n + 4)) / meanAll;
    const hDef = ((hr.ga + 4 * meanAll) / (hr.n + 4)) / meanAll;
    const aAtt = ((ar.gf + 4 * meanAll) / (ar.n + 4)) / meanAll;
    const aDef = ((ar.ga + 4 * meanAll) / (ar.n + 4)) / meanAll;
    const lam = clamp(meanH * hAtt * aDef, 0.25, 3.8);
    const mu = clamp(meanA * aAtt * hDef, 0.2, 3.4);
    lowRows.push({ x: m.ftHome, y: m.ftAway, lam, mu });
  }

  let bestRho = priorRho;
  let bestObj = -Infinity;
  const step = 0.005;
  for (let cand = -maxAbs; cand <= maxAbs + 1e-9; cand += step) {
    const r = Number(cand.toFixed(3));
    let ll = 0;
    let valid = true;
    for (const row of lowRows) {
      const t = dixonColesTau(row.x, row.y, row.lam, row.mu, r);
      if (t <= 1e-4) {
        valid = false;
        break;
      }
      ll += Math.log(t);
    }
    if (!valid) continue;
    // Prior gaussien régularisé centré sur priorRho
    const penalty = 0.5 * priorStrength * (r - priorRho) * (r - priorRho);
    const obj = ll - penalty;
    if (obj > bestObj) {
      bestObj = obj;
      bestRho = r;
    }
  }

  return {
    rho: bestRho,
    sampleSize: n,
    lowScoreMatchesCount,
    calibrated: true,
    method: 'MLE_PAST_ONLY',
    note: `ρ=${bestRho} calibré par MLE régularisé sur ${n} matchs passés (${lowScoreMatchesCount} scores bas, zéro fuite future).`,
  };
}

/**
 * Calcule les paramètres λ V2 (forme 5M/10M pondérée, splits dom/ext, forces atk/def,
 * shrinkage bayésien empirique, H2H borné et distribution Dixon-Coles calibrée).
 */
export function computeV2MatchParameters(
  match: any,
  rawHistory: any[],
  options: {
    referenceTimeMs?: number;
    rho?: number;
    halfLifeDays?: number;
    shrinkageK?: number;
    venueShrinkageK?: number;
    skipRhoMle?: boolean;
  } = {},
): V2ParameterResult {
  const matchTs = match?.utcDate ? new Date(match.utcDate).getTime() : NaN;
  const refMs = Number.isFinite(options.referenceTimeMs)
    ? (options.referenceTimeMs as number)
    : Number.isFinite(matchTs)
      ? Math.min(Date.now(), matchTs)
      : Date.now();

  const halfLifeDays = options.halfLifeDays ?? DEFAULT_HALF_LIFE_DAYS;
  const shrinkageK = options.shrinkageK ?? DEFAULT_SHRINKAGE_K;
  const venueShrinkageK = options.venueShrinkageK ?? DEFAULT_VENUE_SHRINKAGE_K;

  const strictHistory = filterStrictFinishedMatches(rawHistory, refMs);
  const rhoFit =
    options.rho !== undefined
      ? {
          rho: clamp(options.rho, -0.25, 0.25),
          sampleSize: strictHistory.length,
          lowScoreMatchesCount: strictHistory.filter((m) => m.ftHome <= 1 && m.ftAway <= 1).length,
          calibrated: false,
          method: 'EXPLICIT_OVERRIDE' as const,
          note: `ρ=${clamp(options.rho, -0.25, 0.25)} fourni explicitement.`,
        }
      : options.skipRhoMle
        ? {
            rho: DEFAULT_DIXON_COLES_RHO,
            sampleSize: strictHistory.length,
            lowScoreMatchesCount: strictHistory.filter((m) => m.ftHome <= 1 && m.ftAway <= 1).length,
            calibrated: false,
            method: 'REGULARIZED_DEFAULT' as const,
            note: `Prior régularisé ρ=${DEFAULT_DIXON_COLES_RHO}.`,
          }
        : fitDixonColesRhoMle(strictHistory);
  const rho = rhoFit.rho;
  const homeName = match?.homeTeam?.name || 'Équipe Domicile';
  const awayName = match?.awayTeam?.name || 'Équipe Extérieur';
  const homeExt = computeExtendedTeamFormStats(match?.homeTeam?.id, homeName, strictHistory, refMs, halfLifeDays);
  const awayExt = computeExtendedTeamFormStats(match?.awayTeam?.id, awayName, strictHistory, refMs, halfLifeDays);
  const leagueBaseline = computeLeagueBaselineRates(match?.competition?.code, strictHistory);
  const h2h = computeHeadToHeadSummary(match?.homeTeam?.id, homeName, match?.awayTeam?.id, awayName, strictHistory);

  const avgLeagueGoal = (leagueBaseline.homeGoalsMean + leagueBaseline.awayGoalsMean) / 2;

  // Shrinkage empirique sur la forme globale pondérée (10M max)
  const shrink = (obs: number | null, n: number, prior: number, k: number): number => {
    if (obs === null || n <= 0) return prior;
    return (n * obs + k * prior) / (n + k);
  };

  // Shrinkage empirique hiérarchique : les splits domicile/extérieur se rétractent vers
  // la moyenne propre rétractée de l'équipe (pas une seconde fois vers la moyenne de ligue).
  const blendVenue = (
    overallShrunk: number,
    venueObs: number | null,
    venueCount: number,
  ): number => {
    if (venueObs === null || venueCount <= 0) return overallShrunk;
    const venueShrunk = shrink(venueObs, venueCount, overallShrunk, venueShrinkageK);
    const wVenue = clamp(venueCount / (venueCount + venueShrinkageK), 0, 0.62);
    return (1 - wVenue) * overallShrunk + wVenue * venueShrunk;
  };

  const hOverallAtt = shrink(homeExt.weightedAvgGoalsFor, homeExt.matchesCount10, avgLeagueGoal, shrinkageK);
  const hOverallDef = shrink(homeExt.weightedAvgGoalsAgainst, homeExt.matchesCount10, avgLeagueGoal, shrinkageK);
  const aOverallAtt = shrink(awayExt.weightedAvgGoalsFor, awayExt.matchesCount10, avgLeagueGoal, shrinkageK);
  const aOverallDef = shrink(awayExt.weightedAvgGoalsAgainst, awayExt.matchesCount10, avgLeagueGoal, shrinkageK);

  const hVenueAtt = blendVenue(hOverallAtt, homeExt.weightedHomeAvgGoalsFor, homeExt.homeMatchesCount10);
  const hVenueDef = blendVenue(hOverallDef, homeExt.weightedHomeAvgGoalsAgainst, homeExt.homeMatchesCount10);
  const aVenueAtt = blendVenue(aOverallAtt, awayExt.weightedAwayAvgGoalsFor, awayExt.awayMatchesCount10);
  const aVenueDef = blendVenue(aOverallDef, awayExt.weightedAwayAvgGoalsAgainst, awayExt.awayMatchesCount10);

  // Ajustement prudent par la force réelle des adversaires rencontrés (SOS — 0 donnée inventée)
  const computeSosFactors = (targetId: number | null, targetName: string): {
    opponentsAnalyzed: number;
    attackFactor: number;
    defenseFactor: number;
  } => {
    const tLower = String(targetName || '').trim().toLowerCase();
    const oppStats = new Map<string, { gf: number; ga: number; n: number }>();
    for (const m of strictHistory) {
      const hKey = m.homeTeamId ? `id:${m.homeTeamId}` : `nm:${m.homeTeamName.toLowerCase()}`;
      const aKey = m.awayTeamId ? `id:${m.awayTeamId}` : `nm:${m.awayTeamName.toLowerCase()}`;
      const hRec = oppStats.get(hKey) || { gf: 0, ga: 0, n: 0 };
      hRec.gf += m.ftHome; hRec.ga += m.ftAway; hRec.n += 1;
      oppStats.set(hKey, hRec);
      const aRec = oppStats.get(aKey) || { gf: 0, ga: 0, n: 0 };
      aRec.gf += m.ftAway; aRec.ga += m.ftHome; aRec.n += 1;
      oppStats.set(aKey, aRec);
    }
    const recent = strictHistory
      .filter((m) => teamMatchesEntry(m, targetId, tLower).matched)
      .slice(0, 10);
    let attSum = 0;
    let defSum = 0;
    let count = 0;
    for (const m of recent) {
      const res = teamMatchesEntry(m, targetId, tLower);
      const oppKey = res.isHome
        ? (m.awayTeamId ? `id:${m.awayTeamId}` : `nm:${m.awayTeamName.toLowerCase()}`)
        : (m.homeTeamId ? `id:${m.homeTeamId}` : `nm:${m.homeTeamName.toLowerCase()}`);
      const opp = oppStats.get(oppKey);
      if (!opp || opp.n < 2) continue;
      // Lissage empirique renforcé (n+4) pour éviter d'amplifier la variance sur petits échantillons
      const oppGaShrunk = (opp.ga + 4 * avgLeagueGoal) / (opp.n + 4);
      const oppGfShrunk = (opp.gf + 4 * avgLeagueGoal) / (opp.n + 4);
      attSum += avgLeagueGoal / Math.max(0.5, oppGaShrunk);
      defSum += avgLeagueGoal / Math.max(0.5, oppGfShrunk);
      count++;
    }
    if (count === 0) return { opponentsAnalyzed: 0, attackFactor: 1, defenseFactor: 1 };
    const weight = clamp(count / 10, 0, 0.25);
    const rawAtt = attSum / count;
    const rawDef = defSum / count;
    return {
      opponentsAnalyzed: count,
      attackFactor: clamp(1 + weight * (rawAtt - 1), 0.84, 1.20),
      defenseFactor: clamp(1 + weight * (rawDef - 1), 0.84, 1.20),
    };
  };

  const homeSos = computeSosFactors(match?.homeTeam?.id ? Number(match.homeTeam.id) : null, homeName);
  const awaySos = computeSosFactors(match?.awayTeam?.id ? Number(match.awayTeam.id) : null, awayName);

  // Forces relatives attaque / défense normalisées autour de la moyenne de ligue (+ SOS réel)
  const homeAttackIndex = clamp((hVenueAtt / Math.max(0.4, avgLeagueGoal)) * homeSos.attackFactor, 0.30, 2.55);
  const homeDefenseIndex = clamp((hVenueDef / Math.max(0.4, avgLeagueGoal)) * homeSos.defenseFactor, 0.30, 2.55);
  const awayAttackIndex = clamp((aVenueAtt / Math.max(0.4, avgLeagueGoal)) * awaySos.attackFactor, 0.30, 2.55);
  const awayDefenseIndex = clamp((aVenueDef / Math.max(0.4, avgLeagueGoal)) * awaySos.defenseFactor, 0.30, 2.55);

  // Interaction attaque × défense amortie (0.25 -> 0.60 à 10/10M) pour éviter d'amplifier la variance sur petits échantillons
  const multH = leagueBaseline.homeGoalsMean * homeAttackIndex * awayDefenseIndex;
  const addH = leagueBaseline.homeGoalsMean * ((homeAttackIndex + awayDefenseIndex) / 2);
  const multA = leagueBaseline.awayGoalsMean * awayAttackIndex * homeDefenseIndex;
  const addA = leagueBaseline.awayGoalsMean * ((awayAttackIndex + homeDefenseIndex) / 2);
  const sampleBalance = clamp((Math.min(homeExt.matchesCount10, awayExt.matchesCount10) - 2) / 8, 0, 1);
  const multWeight = 0.25 + 0.35 * sampleBalance;
  let lambdaHomeRaw = multWeight * multH + (1 - multWeight) * addH;
  let lambdaAwayRaw = multWeight * multA + (1 - multWeight) * addA;

  // Intégration prudente des confrontations directes réelles si disponibles
  if (h2h.matchesCount > 0 && h2h.homeAvgGoals !== null && h2h.awayAvgGoals !== null && h2h.weightApplied > 0) {
    lambdaHomeRaw = (1 - h2h.weightApplied) * lambdaHomeRaw + h2h.weightApplied * h2h.homeAvgGoals;
    lambdaAwayRaw = (1 - h2h.weightApplied) * lambdaAwayRaw + h2h.weightApplied * h2h.awayAvgGoals;
  }

  const lambdaHome = round4(clamp(lambdaHomeRaw, 0.18, 4.6));
  const lambdaAway = round4(clamp(lambdaAwayRaw, 0.15, 4.2));
  const totalExpected = lambdaHome + lambdaAway;

  // ρ adaptatif de Dixon-Coles : atténue la correction scores bas sur les matchs ouverts/prolifiques
  // OU nettement déséquilibrés (|λH - λA| > 1.25), pour éviter tout biais artificiel sur 1-1 / 2-1 / 1-0.
  const lamDiffAbs = Math.abs(lambdaHome - lambdaAway);
  const openAttenuation = totalExpected <= 2.6 ? 1 : clamp(1 - (totalExpected - 2.6) / 1.0, 0, 1);
  const asymAttenuation = lamDiffAbs <= 1.25 ? 1 : clamp(1 - (lamDiffAbs - 1.25) / 1.0, 0, 1);
  const effectiveRho =
    options.rho !== undefined
      ? clamp(options.rho, -0.25, 0.25)
      : Number((rho * openAttenuation * asymAttenuation).toFixed(4));

  const dixonColes = computeDixonColesDistribution(lambdaHome, lambdaAway, effectiveRho);
  const { cells: fullNormalizedCells } = buildNormalizedScoreCells(lambdaHome, lambdaAway, effectiveRho, dixonColes.maxGoalsUsed);
  const independentPoisson = computeDixonColesDistribution(lambdaHome, lambdaAway, 0, dixonColes.maxGoalsUsed);
  const handicapAnalysis = computeHandicapAnalysisFromCells(fullNormalizedCells, {
    homeTeamName: homeName,
    awayTeamName: awayName,
    gridDimensions: dixonColes.gridDimensions,
    rho: dixonColes.rho,
  });

  const top1 = dixonColes.top10Scores[0];
  const top5CumulativePct = round1(dixonColes.top5Scores.reduce((acc, s) => acc + s.prob, 0) * 100);
  const top10CumulativePct = round1(dixonColes.top10Scores.reduce((acc, s) => acc + s.prob, 0) * 100);
  const lamDiff = lambdaHome - lambdaAway;
  const profileLabel =
    lamDiff >= 1.15
      ? 'Déséquilibré (Domicile)'
      : lamDiff <= -0.95
        ? 'Déséquilibré (Extérieur)'
        : totalExpected <= 2.15
          ? 'Fermé / Défensif'
          : totalExpected >= 3.25
            ? 'Ouvert / Offensif'
            : 'Équilibré';
  const top1ScoreStr = top1 ? `${top1.home} - ${top1.away}` : '-';
  const top10NormSum = dixonColes.top10Scores.reduce((acc, s) => acc + s.prob, 0);
  let topScoreEntropyBits = 0;
  if (top10NormSum > 0) {
    for (const s of dixonColes.top10Scores) {
      const pn = s.prob / top10NormSum;
      if (pn > 0) topScoreEntropyBits -= pn * Math.log2(pn);
    }
  }
  topScoreEntropyBits = Number(topScoreEntropyBits.toFixed(2));
  const isLowScoreClusterDominant = top1ScoreStr === '1 - 1' || top1ScoreStr === '2 - 1';
  const antiRepetitionNote = isLowScoreClusterDominant
    ? `Score ${top1ScoreStr} issu des forces réelles (λ=${lambdaHome.toFixed(2)}/${lambdaAway.toFixed(2)}, ρ=${effectiveRho}) — aucun score forcé.`
    : `Profil ${profileLabel} différencié : #1=${top1ScoreStr} (λ=${lambdaHome.toFixed(2)}/${lambdaAway.toFixed(2)}, ρ=${effectiveRho}, entropie Top10=${topScoreEntropyBits} bits).`;

  // Première mi-temps pondérée (strictement depuis score.halfTime officiel)
  const teamTotals = computeTeamGoalTotalsFromCells(fullNormalizedCells, dixonColes.gridDimensions);
  const hasRealHT = homeExt.htMatchesCount10 >= 2 && awayExt.htMatchesCount10 >= 2;
  let lambdaHTHome: number | null = null;
  let lambdaHTAway: number | null = null;
  let halfTimeDixonColes: DixonColesDistribution | null = null;
  let halfTimeHandicapAnalysis: HandicapAnalysisResult | null = null;
  if (hasRealHT) {
    const htPriorH = leagueBaseline.homeGoalsMean * 0.44;
    const htPriorA = leagueBaseline.awayGoalsMean * 0.44;
    const hHtAtt = shrink(homeExt.weightedHtGoalsFor, homeExt.htMatchesCount10, htPriorH, 2.2);
    const hHtDef = shrink(homeExt.weightedHtGoalsAgainst, homeExt.htMatchesCount10, htPriorA, 2.2);
    const aHtAtt = shrink(awayExt.weightedHtGoalsFor, awayExt.htMatchesCount10, htPriorA, 2.2);
    const aHtDef = shrink(awayExt.weightedHtGoalsAgainst, awayExt.htMatchesCount10, htPriorH, 2.2);
    lambdaHTHome = round4(clamp((hHtAtt + aHtDef) / 2, 0.1, 2.4));
    lambdaHTAway = round4(clamp((aHtAtt + hHtDef) / 2, 0.08, 2.2));
    halfTimeDixonColes = computeDixonColesDistribution(lambdaHTHome, lambdaHTAway, effectiveRho * 0.6);
    const { cells: htCells } = buildNormalizedScoreCells(
      lambdaHTHome,
      lambdaHTAway,
      halfTimeDixonColes.rho,
      halfTimeDixonColes.maxGoalsUsed,
    );
    halfTimeHandicapAnalysis = computeHandicapAnalysisFromCells(htCells, {
      homeTeamName: homeName,
      awayTeamName: awayName,
      gridDimensions: halfTimeDixonColes.gridDimensions,
      rho: halfTimeDixonColes.rho,
    });
  }

  return {
    lambdaHome,
    lambdaAway,
    lambdaHTHome,
    lambdaHTAway,
    hasRealHT,
    homeExtended: homeExt,
    awayExtended: awayExt,
    h2h,
    leagueBaseline,
    strengths: {
      homeAttackIndex: Number(homeAttackIndex.toFixed(3)),
      homeDefenseIndex: Number(homeDefenseIndex.toFixed(3)),
      awayAttackIndex: Number(awayAttackIndex.toFixed(3)),
      awayDefenseIndex: Number(awayDefenseIndex.toFixed(3)),
      leagueHomeMean: leagueBaseline.homeGoalsMean,
      leagueAwayMean: leagueBaseline.awayGoalsMean,
      shrinkageK,
      venueShrinkageK,
      note: `Forces normalisées vs ligne de base ${leagueBaseline.source} (${leagueBaseline.matchesUsed}M), shrinkage hiérarchique k=${shrinkageK}/${venueShrinkageK}, ρ adaptatif=${effectiveRho}.`,
    },
    dixonColes,
    independentPoisson: {
      rho: 0,
      p1: independentPoisson.p1,
      px: independentPoisson.px,
      p2: independentPoisson.p2,
      bttsPct: independentPoisson.bttsPct,
      topScore: independentPoisson.top10Scores[0]
        ? `${independentPoisson.top10Scores[0].home} - ${independentPoisson.top10Scores[0].away}`
        : '-',
      deltaDrawPct: round1(dixonColes.px - independentPoisson.px),
      deltaHomePct: round1(dixonColes.p1 - independentPoisson.p1),
      deltaAwayPct: round1(dixonColes.p2 - independentPoisson.p2),
    },
    halfTimeDixonColes,
    handicapAnalysis,
    halfTimeHandicapAnalysis,
    teamTotals,
    rhoCalibration: {
      rhoBase: rhoFit.rho,
      rhoApplied: effectiveRho,
      method: rhoFit.method,
      sampleSize: rhoFit.sampleSize,
      lowScoreMatchesCount: rhoFit.lowScoreMatchesCount,
      note: rhoFit.note,
    },
    opponentStrength: {
      homeOpponentsAnalyzed: homeSos.opponentsAnalyzed,
      awayOpponentsAnalyzed: awaySos.opponentsAnalyzed,
      homeAttackSosFactor: Number(homeSos.attackFactor.toFixed(3)),
      homeDefenseSosFactor: Number(homeSos.defenseFactor.toFixed(3)),
      awayAttackSosFactor: Number(awaySos.attackFactor.toFixed(3)),
      awayDefenseSosFactor: Number(awaySos.defenseFactor.toFixed(3)),
      note: `Force des adversaires calculée uniquement sur les matchs FINISHED disponibles (${homeSos.opponentsAnalyzed} adv. Dom, ${awaySos.opponentsAnalyzed} adv. Ext ; facteur neutre 1.00 si historique insuffisant).`,
    },
    scoreProfile: {
      label: profileLabel,
      rhoApplied: effectiveRho,
      top1Score: top1ScoreStr,
      top1ProbPct: top1 ? round1(top1.prob * 100) : 0,
      top5CumulativePct,
      top10CumulativePct,
      expectedTotalGoals: dixonColes.expectedTotalGoals,
      topScoreEntropyBits,
      isLowScoreClusterDominant,
      antiRepetitionNote,
    },
    simulationAudit: {
      monteCarloExecuted: false,
      method: `Grille analytique exacte Poisson + Dixon-Coles adaptatif (${dixonColes.gridDimensions}, 5–10M pondérés, splits dom/ext, force adversaires & Handicaps)`,
      gridMaxGoals: dixonColes.maxGoalsUsed,
      gridDimensions: dixonColes.gridDimensions,
      gridCellsCount: dixonColes.gridCellsCount,
      massCapturedPct: dixonColes.probabilityMassCapturedPct,
      normalizedSumCheckPct: dixonColes.normalizedSumCheckPct,
      gridExpectedHome: dixonColes.gridExpectedHome,
      gridExpectedAway: dixonColes.gridExpectedAway,
      lambdaHomeGap: dixonColes.lambdaHomeGap,
      lambdaAwayGap: dixonColes.lambdaAwayGap,
      dixonColesRho: dixonColes.rho,
      note: `Transparence V4.0.6 : grille unifiée Poisson + Dixon-Coles ${dixonColes.gridDimensions} normalisée à 100,0%, somme 1+N+2 exactement égale à 100,0%, Handicaps Asiatiques/Européens exacts, zéro simulation fictive.`,
    },
  };
}

/**
 * Génère et classe les meilleurs pronostics statistiques d'un match pour l'espace VIP.
 * Aucune cote inventée, aucune promesse de gain, marquage explicite si données insuffisantes.
 */
export function buildVipMarketPicksForAnalysis(analysis: any): VipMarketPick[] {
  const matchId = analysis?.matchId ?? '';
  const matchName = String(analysis?.matchName || 'Match officiel');
  const competition = String(analysis?.competition || 'Compétition Officielle');
  const utcDate = String(analysis?.utcDate || '');
  const dataQualityScore = Number(analysis?.confidence?.percentage ?? 0);
  const freshnessDays = analysis?.confidence?.maxAgeDays ?? null;

  if (!analysis || analysis.insufficientData) {
    return [
      {
        matchId,
        matchName,
        competition,
        utcDate,
        marketGroup: '1N2',
        marketKey: 'insufficient_data',
        marketLabel: 'Données insuffisantes — aucun pronostic émis',
        probabilityPct: 0,
        riskLevel: 'ELEVE',
        rankingScore: 0,
        dataQualityScore: 0,
        dataFreshnessDays: null,
        insufficientData: true,
        statisticalJustification: analysis?.reason || 'Moins de 2 matchs officiels terminés par équipe.',
      },
    ];
  }

  const dc: DixonColesDistribution | undefined = analysis?.v2Engine?.dixonColes;
  const lamH = Number(analysis?.v2Engine?.lambdaHome ?? analysis?.poissonParameters?.lambdaHome ?? 0);
  const lamA = Number(analysis?.v2Engine?.lambdaAway ?? analysis?.poissonParameters?.lambdaAway ?? 0);
  const h10 = Number(analysis?.v2Engine?.homeExtended?.matchesCount10 ?? analysis?.homeForm?.matchesCount ?? 0);
  const a10 = Number(analysis?.v2Engine?.awayExtended?.matchesCount10 ?? analysis?.awayForm?.matchesCount ?? 0);
  const h2hN = Number(analysis?.v2Engine?.h2h?.matchesCount ?? 0);
  const freshnessBonus = freshnessDays !== null && freshnessDays <= 7 ? 1 : freshnessDays !== null && freshnessDays <= 14 ? 0.94 : 0.85;
  const qualityFactor = 0.55 + (clamp(dataQualityScore, 0, 100) / 100) * 0.45;
  const baseJust = `λ=${lamH.toFixed(2)} vs ${lamA.toFixed(2)} • échantillon ${h10}M/${a10}M${h2hN > 0 ? ` • H2H ${h2hN}M` : ''} • qualité ${dataQualityScore}/100`;

  const candidates: Array<{
    group: VipMarketPick['marketGroup'];
    key: string;
    label: string;
    pct: number;
    extra: string;
  }> = [];

  if (dc) {
    candidates.push(
      { group: '1N2', key: 'home_win', label: 'Victoire Domicile (1)', pct: dc.p1, extra: `Dixon-Coles ρ=${dc.rho}` },
      { group: '1N2', key: 'away_win', label: 'Victoire Extérieur (2)', pct: dc.p2, extra: `Dixon-Coles ρ=${dc.rho}` },
      { group: 'DOUBLE_CHANCE', key: 'dc_1x', label: 'Double Chance 1X', pct: dc.p1X, extra: '1 ou Nul' },
      { group: 'DOUBLE_CHANCE', key: 'dc_x2', label: 'Double Chance X2', pct: dc.pX2, extra: 'Nul ou 2' },
      { group: 'DOUBLE_CHANCE', key: 'dc_12', label: 'Double Chance 12', pct: dc.p12, extra: '1 ou 2' },
    );
    for (const ou of dc.overUnderLines) {
      candidates.push({
        group: 'BUTS',
        key: `over_${String(ou.line).replace('.', '_')}`,
        label: `Plus de ${ou.line} buts`,
        pct: ou.overPct,
        extra: `Total attendu ${dc.expectedTotalGoals}`,
      });
      candidates.push({
        group: 'BUTS',
        key: `under_${String(ou.line).replace('.', '_')}`,
        label: `Moins de ${ou.line} buts`,
        pct: ou.underPct,
        extra: `Total attendu ${dc.expectedTotalGoals}`,
      });
    }
    candidates.push(
      { group: 'BTTS', key: 'btts_yes', label: 'Les 2 équipes marquent (Oui)', pct: dc.bttsPct, extra: 'BTTS Poisson + Dixon-Coles' },
      { group: 'BTTS', key: 'btts_no', label: 'Les 2 équipes marquent (Non)', pct: dc.bttsNoPct, extra: 'BTTS Poisson + Dixon-Coles' },
    );
  }

  // 1ère MT uniquement si scores officiels score.halfTime disponibles
  const htDc: DixonColesDistribution | undefined = analysis?.v2Engine?.halfTimeDixonColes ?? undefined;
  if (analysis?.halfTimePrediction?.available && htDc) {
    candidates.push(
      { group: 'PREMIERE_MT', key: 'ht_over_0_5', label: '1ère MT : Plus de 0,5 but', pct: htDc.overUnderLines[0].overPct, extra: `λHT total ${htDc.expectedTotalGoals}` },
      { group: 'PREMIERE_MT', key: 'ht_under_1_5', label: '1ère MT : Moins de 1,5 but', pct: htDc.overUnderLines[1].underPct, extra: `λHT total ${htDc.expectedTotalGoals}` },
    );
  }

  // Handicaps Asiatiques et Européens (uniquement depuis la grille exacte Poisson + Dixon-Coles)
  const hc: HandicapAnalysisResult | undefined = analysis?.handicapAnalysis ?? analysis?.v2Engine?.handicapAnalysis;
  if (hc?.available && Array.isArray(hc.recommendedPicks)) {
    for (const rp of hc.recommendedPicks.slice(0, 3)) {
      candidates.push({
        group: 'HANDICAP',
        key: `hc_${rp.type.toLowerCase()}_${rp.side}_${String(rp.line).replace('-', 'm').replace('+', 'p').replace('.', '_')}`,
        label: rp.marketLabel,
        pct: rp.primaryProbabilityPct,
        extra: rp.justification,
      });
    }
  }

  // Corners uniquement si source réelle API-Football v3 disponible
  if (analysis?.cornersData?.available && Array.isArray(analysis?.cornersData?.overUnderLines)) {
    for (const cl of analysis.cornersData.overUnderLines) {
      if (cl.line >= 7.5 && cl.line <= 11.5) {
        candidates.push({
          group: 'CORNERS',
          key: `corners_over_${String(cl.line).replace('.', '_')}`,
          label: `Corners : Plus de ${cl.line}`,
          pct: Number(cl.overPct),
          extra: `Source réelle API-Football v3`,
        });
        candidates.push({
          group: 'CORNERS',
          key: `corners_under_${String(cl.line).replace('.', '_')}`,
          label: `Corners : Moins de ${cl.line}`,
          pct: Number(cl.underPct),
          extra: `Source réelle API-Football v3`,
        });
      }
    }
  }

  const picks: VipMarketPick[] = candidates
    .filter((c) => Number.isFinite(c.pct) && c.pct >= 58 && c.pct <= 97)
    .map((c) => {
      const riskLevel: RiskLevel =
        c.pct >= 74 && dataQualityScore >= 65
          ? 'FAIBLE'
          : c.pct >= 62 && dataQualityScore >= 50
            ? 'MODERE'
            : 'ELEVE';
      // Éviter de privilégier uniquement les lignes triviales (ex: Over 0.5 @ 96%) face aux marchés informatifs
      const infoBonus = c.key === 'over_0_5' || c.key === 'under_4_5' ? 0.88 : 1.0;
      const rankingScore = Number((c.pct * qualityFactor * freshnessBonus * infoBonus).toFixed(1));
      return {
        matchId,
        matchName,
        competition,
        utcDate,
        marketGroup: c.group,
        marketKey: c.key,
        marketLabel: c.label,
        probabilityPct: round1(c.pct),
        riskLevel,
        rankingScore,
        dataQualityScore,
        dataFreshnessDays: freshnessDays,
        insufficientData: false,
        statisticalJustification: `${baseJust} • ${c.extra}`,
      };
    })
    .sort((a, b) => b.rankingScore - a.rankingScore || b.probabilityPct - a.probabilityPct);

  return picks.slice(0, 6);
}

// ================= BACKTEST WALK-FORWARD STRICTEMENT SANS FUITE FUTURE =================

export interface MarketMetricSummary {
  count: number;
  hits: number;
  hitRatePct: number | null;
  brierScore: number | null;
  logLoss: number | null;
}

export interface CalibrationBin {
  label: string;
  minPct: number;
  maxPct: number;
  count: number;
  avgPredictedPct: number | null;
  observedHitRatePct: number | null;
  absGapPct: number | null;
}

export interface ExactScoreDiversitySummary {
  uniqueTop1Scores: number;
  top1Share11Pct: number;
  top1Share21Pct: number;
  top1Share10Pct: number;
  top1ExactHitRatePct: number | null;
  top5ExactHitRatePct: number | null;
  top1ExactLogLoss: number | null;
  mostFrequentTop1: Array<{ score: string; count: number; sharePct: number }>;
}

export interface HandicapBacktestSummary {
  asianHandicap0: {
    settledCount: number;
    pushCount: number;
    pushRatePct: number | null;
    hitRatePct: number | null;
    brierScore: number | null;
    logLoss: number | null;
  };
  asianHandicapMinus05: MarketMetricSummary;
  europeanHandicapMinus1: MarketMetricSummary;
}

export interface EngineBacktestReport {
  engineName: string;
  matchesEvaluated: number;
  markets: {
    outcome1N2: MarketMetricSummary;
    doubleChanceBest: MarketMetricSummary;
    overUnder1_5: MarketMetricSummary;
    overUnder2_5: MarketMetricSummary;
    overUnder3_5: MarketMetricSummary;
    btts: MarketMetricSummary;
    firstHalfOver0_5: MarketMetricSummary;
    exactScoreTop3: MarketMetricSummary;
  };
  handicapMarkets?: HandicapBacktestSummary;
  exactScoreDiversity?: ExactScoreDiversitySummary;
  avgCalibrationGapPct?: number | null;
  calibrationBinary: CalibrationBin[];
  byCompetition: Array<{
    code: string;
    name: string;
    matches: number;
    outcome1N2HitRatePct: number | null;
    outcome1N2Brier: number | null;
    overUnder2_5HitRatePct: number | null;
  }>;
}

export interface EngineReplacementDecision {
  replaceLegacy: boolean;
  recommendation: 'REPLACE_V1_WITH_V2' | 'KEEP_V1_INSUFFICIENT_GAIN' | 'INSUFFICIENT_SAMPLE';
  evaluatedMatches: number;
  minRecommendedMatches: number;
  improvedMetricsCount: number;
  totalMetricsCompared: number;
  checks: {
    brier1N2Better: boolean;
    logLoss1N2Better: boolean;
    overUnder25BrierBetter: boolean;
    bttsBrierBetter: boolean;
    calibrationGapBetter: boolean;
    exactLogLossBetter: boolean;
  };
  summary: string;
}

export interface BacktestComparisonResult {
  status: 'OK';
  generatedAtUtc: string;
  totalFinishedMatchesInput: number;
  evaluatedMatches: number;
  skippedInsufficientHistory: number;
  zeroFutureLeakageGuaranteed: true;
  baselineV1: EngineBacktestReport;
  upgradedV2: EngineBacktestReport;
  deltaV2MinusV1: {
    outcome1N2BrierDelta: number | null;
    outcome1N2LogLossDelta: number | null;
    outcome1N2HitRateDeltaPct: number | null;
    overUnder2_5BrierDelta: number | null;
    bttsBrierDelta: number | null;
    firstHalfOver0_5BrierDelta: number | null;
    avgCalibrationGapDeltaPct?: number | null;
    exactScoreLogLossDelta?: number | null;
    interpretation: string;
  };
  replacementDecision?: EngineReplacementDecision;
  rhoCalibrationSummary?: {
    mleActivatedCount: number;
    defaultFallbackCount: number;
    latestRhoApplied: number;
    latestMethod: 'MLE_PAST_ONLY' | 'REGULARIZED_DEFAULT' | 'EXPLICIT_OVERRIDE';
  };
  outOfSampleHoldOut?: {
    available: boolean;
    splitRatio: string;
    splitTimestampUtc: string | null;
    holdOutMatchesCount: number;
    baselineV1: {
      brier1N2: number | null;
      logLoss1N2: number | null;
      hitRate1N2Pct: number | null;
      brierOver2_5: number | null;
      brierBtts: number | null;
      avgCalibrationGapPct: number | null;
    } | null;
    upgradedV2: {
      brier1N2: number | null;
      logLoss1N2: number | null;
      hitRate1N2Pct: number | null;
      brierOver2_5: number | null;
      brierBtts: number | null;
      avgCalibrationGapPct: number | null;
    } | null;
    note: string;
  };
  disclaimer: string;
}

function safeLogLossProb(p: number): number {
  return -Math.log(clamp(p, 1e-6, 1 - 1e-6));
}

function legacyV1Predict(
  m: StrictFinishedMatch,
  priorHistory: StrictFinishedMatch[],
): {
  dc: DixonColesDistribution;
  htDc: DixonColesDistribution | null;
} | null {
  const hMatches = priorHistory
    .map((x) => ({ x, res: teamMatchesEntry(x, m.homeTeamId, m.homeTeamName.toLowerCase()) }))
    .filter((o) => o.res.matched)
    .slice(0, 5);
  const aMatches = priorHistory
    .map((x) => ({ x, res: teamMatchesEntry(x, m.awayTeamId, m.awayTeamName.toLowerCase()) }))
    .filter((o) => o.res.matched)
    .slice(0, 5);

  if (hMatches.length < 2 || aMatches.length < 2) return null;

  const avgOf = (list: typeof hMatches, isFor: boolean) => {
    let sum = 0;
    for (const o of list) {
      sum += o.res.isHome ? (isFor ? o.x.ftHome : o.x.ftAway) : (isFor ? o.x.ftAway : o.x.ftHome);
    }
    return sum / list.length;
  };

  const hFor = avgOf(hMatches, true);
  const hAg = avgOf(hMatches, false);
  const aFor = avgOf(aMatches, true);
  const aAg = avgOf(aMatches, false);

  const lamH = clamp(((hFor + aAg) / 2) * 1.06, 0.15, 4.5);
  const lamA = clamp(((aFor + hAg) / 2) * 0.94, 0.15, 4.5);
  const dc = computeDixonColesDistribution(lamH, lamA, 0);

  const hHt = hMatches.filter((o) => o.x.htHome !== null && o.x.htAway !== null);
  const aHt = aMatches.filter((o) => o.x.htHome !== null && o.x.htAway !== null);
  let htDc: DixonColesDistribution | null = null;
  if (hHt.length >= 2 && aHt.length >= 2) {
    const htAvg = (list: typeof hMatches, isFor: boolean) => {
      let sum = 0;
      for (const o of list) {
        const hh = o.x.htHome as number;
        const ha = o.x.htAway as number;
        sum += o.res.isHome ? (isFor ? hh : ha) : (isFor ? ha : hh);
      }
      return sum / list.length;
    };
    const lhh = clamp((htAvg(hHt, true) + htAvg(aHt, false)) / 2, 0.1, 2.5);
    const lha = clamp((htAvg(aHt, true) + htAvg(hHt, false)) / 2, 0.1, 2.5);
    htDc = computeDixonColesDistribution(lhh, lha, 0, 8);
  }
  return { dc, htDc };
}

class MetricAccumulator {
  count = 0;
  hits = 0;
  brierSum = 0;
  logLossSum = 0;

  addBinary(prob: number, actual: 0 | 1) {
    const p = clamp(prob, 0, 1);
    this.count++;
    const pred = p >= 0.5 ? 1 : 0;
    if (pred === actual) this.hits++;
    this.brierSum += (p - actual) * (p - actual);
    this.logLossSum += safeLogLossProb(actual === 1 ? p : 1 - p);
  }

  addMulti3(probs: [number, number, number], actualIdx: 0 | 1 | 2) {
    const sum = probs[0] + probs[1] + probs[2] || 1;
    const p = [probs[0] / sum, probs[1] / sum, probs[2] / sum];
    this.count++;
    const best = p[0] >= p[1] && p[0] >= p[2] ? 0 : p[1] >= p[2] ? 1 : 2;
    if (best === actualIdx) this.hits++;
    let b = 0;
    for (let i = 0; i < 3; i++) {
      const y = i === actualIdx ? 1 : 0;
      b += (p[i] - y) * (p[i] - y);
    }
    this.brierSum += b;
    this.logLossSum += safeLogLossProb(p[actualIdx]);
  }

  addHitOnly(hit: boolean) {
    this.count++;
    if (hit) this.hits++;
  }

  summarize(): MarketMetricSummary {
    if (this.count === 0) {
      return { count: 0, hits: 0, hitRatePct: null, brierScore: null, logLoss: null };
    }
    return {
      count: this.count,
      hits: this.hits,
      hitRatePct: Number(((this.hits / this.count) * 100).toFixed(1)),
      brierScore: this.brierSum > 0 ? Number((this.brierSum / this.count).toFixed(4)) : null,
      logLoss: this.logLossSum > 0 ? Number((this.logLossSum / this.count).toFixed(4)) : null,
    };
  }
}

function createReportAccumulator(engineName: string) {
  const m1n2 = new MetricAccumulator();
  const dcBest = new MetricAccumulator();
  const o15 = new MetricAccumulator();
  const o25 = new MetricAccumulator();
  const o35 = new MetricAccumulator();
  const btts = new MetricAccumulator();
  const ht05 = new MetricAccumulator();
  const exact3 = new MetricAccumulator();
  const exact5 = new MetricAccumulator();
  const exact1 = new MetricAccumulator();
  const ah0Settled = new MetricAccumulator();
  const ahMinus05 = new MetricAccumulator();
  const ehMinus1 = new MetricAccumulator();
  let ah0PushCount = 0;
  let exactLogLossSum = 0;
  let exactLogLossCount = 0;
  const top1Counts = new Map<string, number>();
  const calSamples: Array<{ prob: number; actual: 0 | 1 }> = [];
  const compMap = new Map<string, { name: string; m1n2: MetricAccumulator; o25: MetricAccumulator }>();
  let matchesEvaluated = 0;

  return {
    record(
      m: StrictFinishedMatch,
      dc: DixonColesDistribution,
      htDc: DixonColesDistribution | null,
      fullCells?: Array<{ home: number; away: number; prob: number }>,
    ) {
      matchesEvaluated++;
      const actual1n2: 0 | 1 | 2 = m.ftHome > m.ftAway ? 0 : m.ftHome === m.ftAway ? 1 : 2;
      const tot = m.ftHome + m.ftAway;
      const actO15: 0 | 1 = tot >= 2 ? 1 : 0;
      const actO25: 0 | 1 = tot >= 3 ? 1 : 0;
      const actO35: 0 | 1 = tot >= 4 ? 1 : 0;
      const actBtts: 0 | 1 = m.ftHome > 0 && m.ftAway > 0 ? 1 : 0;

      m1n2.addMulti3([dc.p1Raw / 100, dc.pxRaw / 100, dc.p2Raw / 100], actual1n2);

      // Meilleure Double Chance choisie avant match
      const dcChoices = [
        { p: dc.p1XRaw / 100, hit: actual1n2 === 0 || actual1n2 === 1 },
        { p: dc.pX2Raw / 100, hit: actual1n2 === 1 || actual1n2 === 2 },
        { p: dc.p12Raw / 100, hit: actual1n2 === 0 || actual1n2 === 2 },
      ].sort((a, b) => b.p - a.p);
      dcBest.addBinary(dcChoices[0].p, dcChoices[0].hit ? 1 : 0);

      o15.addBinary(dc.over1_5Raw / 100, actO15);
      o25.addBinary(dc.over2_5Raw / 100, actO25);
      o35.addBinary(dc.over3_5Raw / 100, actO35);
      btts.addBinary(dc.bttsRaw / 100, actBtts);

      // Handicaps depuis la grille complète (AH 0 DNB, AH -0.5, EH -1)
      const pHomeWin = dc.p1Raw / 100;
      const pAwayWin = dc.p2Raw / 100;
      const nonDrawMass = Math.max(1e-6, pHomeWin + pAwayWin);
      if (m.ftHome === m.ftAway) {
        ah0PushCount++;
      } else {
        ah0Settled.addBinary(pHomeWin / nonDrawMass, m.ftHome > m.ftAway ? 1 : 0);
      }
      ahMinus05.addBinary(pHomeWin, m.ftHome > m.ftAway ? 1 : 0);

      if (fullCells && fullCells.length > 0) {
        let ehH = 0;
        let ehD = 0;
        let ehA = 0;
        let actualCellProb = 0;
        for (const c of fullCells) {
          const adj = c.home - 1 - c.away;
          if (adj > 0) ehH += c.prob;
          else if (adj === 0) ehD += c.prob;
          else ehA += c.prob;
          if (c.home === m.ftHome && c.away === m.ftAway) actualCellProb = c.prob;
        }
        const adjActual = m.ftHome - 1 - m.ftAway;
        const ehActIdx: 0 | 1 | 2 = adjActual > 0 ? 0 : adjActual === 0 ? 1 : 2;
        ehMinus1.addMulti3([ehH, ehD, ehA], ehActIdx);
        exactLogLossSum += safeLogLossProb(actualCellProb);
        exactLogLossCount++;
      }

      calSamples.push(
        { prob: dc.over1_5Raw / 100, actual: actO15 },
        { prob: dc.over2_5Raw / 100, actual: actO25 },
        { prob: dc.over3_5Raw / 100, actual: actO35 },
        { prob: dc.bttsRaw / 100, actual: actBtts },
        { prob: dc.p1Raw / 100, actual: actual1n2 === 0 ? 1 : 0 },
        { prob: dc.pxRaw / 100, actual: actual1n2 === 1 ? 1 : 0 },
        { prob: dc.p2Raw / 100, actual: actual1n2 === 2 ? 1 : 0 },
      );

      if (htDc && m.htHome !== null && m.htAway !== null) {
        const actHt05: 0 | 1 = m.htHome + m.htAway >= 1 ? 1 : 0;
        ht05.addBinary(htDc.over0_5Raw / 100, actHt05);
      }

      const top1 = dc.top3Scores[0];
      if (top1) {
        const key = `${top1.home}-${top1.away}`;
        top1Counts.set(key, (top1Counts.get(key) || 0) + 1);
      }
      const top1Hit = Boolean(top1 && top1.home === m.ftHome && top1.away === m.ftAway);
      const top3Hit = dc.top3Scores.some((s) => s.home === m.ftHome && s.away === m.ftAway);
      const top5Hit = dc.top5Scores.some((s) => s.home === m.ftHome && s.away === m.ftAway);
      exact1.addHitOnly(top1Hit);
      exact3.addHitOnly(top3Hit);
      exact5.addHitOnly(top5Hit);

      const code = m.competitionCode || m.competitionName || 'AUTRE';
      let comp = compMap.get(code);
      if (!comp) {
        comp = { name: m.competitionName || code, m1n2: new MetricAccumulator(), o25: new MetricAccumulator() };
        compMap.set(code, comp);
      }
      comp.m1n2.addMulti3([dc.p1Raw / 100, dc.pxRaw / 100, dc.p2Raw / 100], actual1n2);
      comp.o25.addBinary(dc.over2_5Raw / 100, actO25);
    },
    build(): EngineBacktestReport {
      const bins: CalibrationBin[] = [
        [0, 20],
        [20, 40],
        [40, 60],
        [60, 80],
        [80, 100],
      ].map(([minPct, maxPct]) => {
        const rows = calSamples.filter((s) => {
          const pct = s.prob * 100;
          return pct >= minPct && (maxPct === 100 ? pct <= maxPct : pct < maxPct);
        });
        if (rows.length === 0) {
          return {
            label: `${minPct}-${maxPct}%`,
            minPct,
            maxPct,
            count: 0,
            avgPredictedPct: null,
            observedHitRatePct: null,
            absGapPct: null,
          };
        }
        const avgPred = (rows.reduce((acc, r) => acc + r.prob, 0) / rows.length) * 100;
        const obsRate = (rows.reduce((acc, r) => acc + r.actual, 0) / rows.length) * 100;
        return {
          label: `${minPct}-${maxPct}%`,
          minPct,
          maxPct,
          count: rows.length,
          avgPredictedPct: round1(avgPred),
          observedHitRatePct: round1(obsRate),
          absGapPct: round1(Math.abs(avgPred - obsRate)),
        };
      });

      let calWeightSum = 0;
      let calGapWeighted = 0;
      for (const b of bins) {
        if (b.count > 0 && b.absGapPct !== null) {
          calWeightSum += b.count;
          calGapWeighted += b.count * b.absGapPct;
        }
      }
      const avgCalibrationGapPct = calWeightSum > 0 ? round1(calGapWeighted / calWeightSum) : null;

      const byCompetition = Array.from(compMap.entries())
        .map(([code, c]) => {
          const m1 = c.m1n2.summarize();
          const o2 = c.o25.summarize();
          return {
            code,
            name: c.name,
            matches: m1.count,
            outcome1N2HitRatePct: m1.hitRatePct,
            outcome1N2Brier: m1.brierScore,
            overUnder2_5HitRatePct: o2.hitRatePct,
          };
        })
        .sort((a, b) => b.matches - a.matches);

      const denom = Math.max(1, matchesEvaluated);
      const shareOf = (sc: string) =>
        matchesEvaluated > 0 ? round1(((top1Counts.get(sc) || 0) / denom) * 100) : 0;
      const mostFrequentTop1 = Array.from(top1Counts.entries())
        .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
        .slice(0, 6)
        .map(([score, count]) => ({
          score,
          count,
          sharePct: round1((count / denom) * 100),
        }));

      const ah0Sum = ah0Settled.summarize();
      return {
        engineName,
        matchesEvaluated,
        markets: {
          outcome1N2: m1n2.summarize(),
          doubleChanceBest: dcBest.summarize(),
          overUnder1_5: o15.summarize(),
          overUnder2_5: o25.summarize(),
          overUnder3_5: o35.summarize(),
          btts: btts.summarize(),
          firstHalfOver0_5: ht05.summarize(),
          exactScoreTop3: exact3.summarize(),
        },
        handicapMarkets: {
          asianHandicap0: {
            settledCount: ah0Sum.count,
            pushCount: ah0PushCount,
            pushRatePct: matchesEvaluated > 0 ? round1((ah0PushCount / matchesEvaluated) * 100) : null,
            hitRatePct: ah0Sum.hitRatePct,
            brierScore: ah0Sum.brierScore,
            logLoss: ah0Sum.logLoss,
          },
          asianHandicapMinus05: ahMinus05.summarize(),
          europeanHandicapMinus1: ehMinus1.summarize(),
        },
        exactScoreDiversity: {
          uniqueTop1Scores: top1Counts.size,
          top1Share11Pct: shareOf('1-1'),
          top1Share21Pct: shareOf('2-1'),
          top1Share10Pct: shareOf('1-0'),
          top1ExactHitRatePct: exact1.summarize().hitRatePct,
          top5ExactHitRatePct: exact5.summarize().hitRatePct,
          top1ExactLogLoss: exactLogLossCount > 0 ? round4(exactLogLossSum / exactLogLossCount) : null,
          mostFrequentTop1,
        },
        avgCalibrationGapPct,
        calibrationBinary: bins,
        byCompetition,
      };
    },
  };
}

/**
 * Exécute un backtest chronologique strictement sans fuite future comparant
 * l'ancien moteur V1 (5M brut × 1.06/0.94) au moteur V2 (10M pondéré + Dom/Ext + H2H + Shrinkage + Dixon-Coles MLE).
 */
export function runHistoricalBacktest(
  rawFinishedMatches: any[],
  options: { rho?: number; halfLifeDays?: number; shrinkageK?: number; venueShrinkageK?: number } = {},
): BacktestComparisonResult {
  // Trier chronologiquement (du plus ancien au plus récent) après filtrage strict
  const allClean = filterStrictFinishedMatches(rawFinishedMatches, Date.now() + 1000).sort(
    (a, b) => a.tsMs - b.tsMs,
  );

  const accV1 = createReportAccumulator('Ancien moteur V1 (Poisson 5M brut × 1.06/0.94)');
  const accV2 = createReportAccumulator('Moteur V2 (10M pondéré + Dom/Ext + H2H + Shrinkage + Dixon-Coles MLE)');
  const accHoldOutV1 = createReportAccumulator('Hold-Out V1 (Poisson indépendant)');
  const accHoldOutV2 = createReportAccumulator('Hold-Out V2 (Dixon-Coles régularisé)');
  const evaluatedRecords: Array<{
    target: StrictFinishedMatch;
    v1Dc: DixonColesDistribution;
    v1HtDc: DixonColesDistribution | null;
    v1Cells: Array<{ home: number; away: number; prob: number }>;
    v2Dc: DixonColesDistribution;
    v2HtDc: DixonColesDistribution | null;
    v2Cells: Array<{ home: number; away: number; prob: number }>;
  }> = [];

  let skipped = 0;
  let evaluated = 0;
  let mleActivatedCount = 0;
  let defaultFallbackCount = 0;
  let latestRhoApplied = DEFAULT_DIXON_COLES_RHO;
  let latestMethod: 'MLE_PAST_ONLY' | 'REGULARIZED_DEFAULT' | 'EXPLICIT_OVERRIDE' = 'REGULARIZED_DEFAULT';
  let cachedRhoFit: ReturnType<typeof fitDixonColesRhoMle> | null = null;
  let cachedRhoPriorLen = -1;

  for (let i = 0; i < allClean.length; i++) {
    const target = allClean[i];
    // Strict walk-forward : uniquement les matchs STRICTEMENT antérieurs à target.tsMs
    const prior = allClean.slice(0, i).filter((x) => x.tsMs < target.tsMs);
    if (prior.length < 4) {
      skipped++;
      continue;
    }

    const v1 = legacyV1Predict(target, prior);
    if (!v1) {
      skipped++;
      continue;
    }

    // Recalcul MLE régularisé strictement sur le passé (par palier de 12 matchs pour garder un walk-forward déterministe rapide)
    let rhoToUse: number;
    let rhoMethod: 'MLE_PAST_ONLY' | 'REGULARIZED_DEFAULT' | 'EXPLICIT_OVERRIDE';
    if (options.rho !== undefined) {
      rhoToUse = clamp(options.rho, -0.25, 0.25);
      rhoMethod = 'EXPLICIT_OVERRIDE';
    } else {
      if (!cachedRhoFit || prior.length - cachedRhoPriorLen >= 12 || (cachedRhoPriorLen < DIXON_COLES_MLE_MIN_MATCHES && prior.length >= DIXON_COLES_MLE_MIN_MATCHES)) {
        cachedRhoFit = fitDixonColesRhoMle(prior);
        cachedRhoPriorLen = prior.length;
      }
      rhoToUse = cachedRhoFit.rho;
      rhoMethod = cachedRhoFit.method;
      if (cachedRhoFit.calibrated) mleActivatedCount++;
      else defaultFallbackCount++;
    }
    latestRhoApplied = rhoToUse;
    latestMethod = rhoMethod;

    const rawPrior = prior.map((p) => ({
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

    const v2 = computeV2MatchParameters(
      {
        id: target.id,
        utcDate: target.utcDate,
        competition: { code: target.competitionCode, name: target.competitionName },
        homeTeam: { id: target.homeTeamId, name: target.homeTeamName },
        awayTeam: { id: target.awayTeamId, name: target.awayTeamName },
      },
      rawPrior,
      {
        referenceTimeMs: target.tsMs,
        rho: rhoToUse,
        halfLifeDays: options.halfLifeDays ?? DEFAULT_HALF_LIFE_DAYS,
        shrinkageK: options.shrinkageK ?? DEFAULT_SHRINKAGE_K,
        venueShrinkageK: options.venueShrinkageK ?? DEFAULT_VENUE_SHRINKAGE_K,
      },
    );

    const v1LamH = clamp(v1.dc.gridExpectedHome, 0.15, 4.5);
    const v1LamA = clamp(v1.dc.gridExpectedAway, 0.15, 4.5);
    const { cells: v1Cells } = buildNormalizedScoreCells(v1LamH, v1LamA, 0, v1.dc.maxGoalsUsed);
    const { cells: v2Cells } = buildNormalizedScoreCells(v2.lambdaHome, v2.lambdaAway, v2.dixonColes.rho, v2.dixonColes.maxGoalsUsed);

    accV1.record(target, v1.dc, v1.htDc, v1Cells);
    accV2.record(target, v2.dixonColes, v2.halfTimeDixonColes, v2Cells);
    evaluatedRecords.push({
      target,
      v1Dc: v1.dc,
      v1HtDc: v1.htDc,
      v1Cells,
      v2Dc: v2.dixonColes,
      v2HtDc: v2.halfTimeDixonColes,
      v2Cells,
    });
    evaluated++;
  }

  // Test hors échantillon chronologique indépendant : derniers 30% des matchs évalués
  const holdOutStartIdx = evaluatedRecords.length >= 10
    ? Math.floor(evaluatedRecords.length * 0.7)
    : evaluatedRecords.length;
  for (let h = holdOutStartIdx; h < evaluatedRecords.length; h++) {
    const rec = evaluatedRecords[h];
    accHoldOutV1.record(rec.target, rec.v1Dc, rec.v1HtDc, rec.v1Cells);
    accHoldOutV2.record(rec.target, rec.v2Dc, rec.v2HtDc, rec.v2Cells);
  }
  const holdOutCount = evaluatedRecords.length - holdOutStartIdx;
  const holdOutV1 = holdOutCount > 0 ? accHoldOutV1.build() : null;
  const holdOutV2 = holdOutCount > 0 ? accHoldOutV2.build() : null;
  const splitTimestampUtc = holdOutCount > 0 ? evaluatedRecords[holdOutStartIdx].target.utcDate : null;

  const r1 = accV1.build();
  const r2 = accV2.build();
  const diff = (a: number | null | undefined, b: number | null | undefined, d = 4) =>
    a !== null && a !== undefined && b !== null && b !== undefined ? Number((a - b).toFixed(d)) : null;

  const brier1n2Delta = diff(r2.markets.outcome1N2.brierScore, r1.markets.outcome1N2.brierScore, 4);
  const logLoss1n2Delta = diff(r2.markets.outcome1N2.logLoss, r1.markets.outcome1N2.logLoss, 4);
  const hit1n2Delta = diff(r2.markets.outcome1N2.hitRatePct, r1.markets.outcome1N2.hitRatePct, 1);
  const brierO25Delta = diff(r2.markets.overUnder2_5.brierScore, r1.markets.overUnder2_5.brierScore, 4);
  const brierBttsDelta = diff(r2.markets.btts.brierScore, r1.markets.btts.brierScore, 4);
  const brierHt05Delta = diff(r2.markets.firstHalfOver0_5.brierScore, r1.markets.firstHalfOver0_5.brierScore, 4);
  const calGapDelta = diff(r2.avgCalibrationGapPct, r1.avgCalibrationGapPct, 1);
  const exactLLDelta = diff(r2.exactScoreDiversity?.top1ExactLogLoss, r1.exactScoreDiversity?.top1ExactLogLoss, 4);

  const checks = {
    brier1N2Better: brier1n2Delta !== null && brier1n2Delta < 0,
    logLoss1N2Better: logLoss1n2Delta !== null && logLoss1n2Delta < 0,
    overUnder25BrierBetter: brierO25Delta !== null && brierO25Delta < 0,
    bttsBrierBetter: brierBttsDelta !== null && brierBttsDelta < 0,
    calibrationGapBetter: calGapDelta !== null && calGapDelta < 0,
    exactLogLossBetter: exactLLDelta !== null && exactLLDelta < 0,
  };
  const improvedMetricsCount = Object.values(checks).filter(Boolean).length;
  const totalMetricsCompared = 6;
  const minRecommendedMatches = 40;
  const replaceLegacy =
    evaluated >= minRecommendedMatches &&
    checks.brier1N2Better &&
    checks.logLoss1N2Better &&
    improvedMetricsCount >= 4;

  const recommendation: EngineReplacementDecision['recommendation'] =
    evaluated < minRecommendedMatches
      ? 'INSUFFICIENT_SAMPLE'
      : replaceLegacy
        ? 'REPLACE_V1_WITH_V2'
        : 'KEEP_V1_INSUFFICIENT_GAIN';

  const replacementSummary =
    evaluated < minRecommendedMatches
      ? `Échantillon insuffisant (${evaluated}/${minRecommendedMatches} matchs évalués) — aucune substitution automatique de l’ancien moteur autorisée.`
      : replaceLegacy
        ? `Remplacement validé : V2 (Dixon-Coles MLE) améliore ${improvedMetricsCount}/${totalMetricsCompared} métriques clés dont Brier 1N2 (${brier1n2Delta}) et Log Loss 1N2 (${logLoss1n2Delta}) sur ${evaluated} matchs réels.`
        : `Prudence : V2 améliore ${improvedMetricsCount}/${totalMetricsCompared} métriques clés sur ${evaluated} matchs réels — maintien de la comparaison continue / sélection par marché (V1 conservé en référence).`;

  const improvedCore4 = [brier1n2Delta, logLoss1n2Delta, brierO25Delta, brierBttsDelta].filter(
    (v) => v !== null && v < 0,
  ).length;
  const interpretation =
    evaluated === 0
      ? 'Échantillon historique insuffisant (< 2 matchs antérieurs par équipe) pour calculer un backtest fiable.'
      : improvedCore4 >= 3
        ? `Le moteur V2 (Dixon-Coles MLE) améliore ${improvedCore4}/4 indicateurs probabilistes clés (Brier Score / Log Loss plus bas = meilleure calibration) sur ${evaluated} matchs réels.`
        : improvedCore4 >= 1
          ? `Résultat mixte sur ${evaluated} matchs réels : V2 améliore ${improvedCore4}/4 métriques probabilistes clés (augmenter la profondeur historique multi-journées pour stabiliser la comparaison).`
          : `Sur ce petit échantillon (${evaluated} matchs), l’ancien moteur reste proche ou meilleur que V2 : aucune substitution non prouvée.`;

  return {
    status: 'OK',
    generatedAtUtc: new Date().toISOString(),
    totalFinishedMatchesInput: allClean.length,
    evaluatedMatches: evaluated,
    skippedInsufficientHistory: skipped,
    zeroFutureLeakageGuaranteed: true,
    baselineV1: r1,
    upgradedV2: r2,
    deltaV2MinusV1: {
      outcome1N2BrierDelta: brier1n2Delta,
      outcome1N2LogLossDelta: logLoss1n2Delta,
      outcome1N2HitRateDeltaPct: hit1n2Delta,
      overUnder2_5BrierDelta: brierO25Delta,
      bttsBrierDelta: brierBttsDelta,
      firstHalfOver0_5BrierDelta: brierHt05Delta,
      avgCalibrationGapDeltaPct: calGapDelta,
      exactScoreLogLossDelta: exactLLDelta,
      interpretation,
    },
    replacementDecision: {
      replaceLegacy,
      recommendation,
      evaluatedMatches: evaluated,
      minRecommendedMatches,
      improvedMetricsCount,
      totalMetricsCompared,
      checks,
      summary: replacementSummary,
    },
    rhoCalibrationSummary: {
      mleActivatedCount,
      defaultFallbackCount,
      latestRhoApplied,
      latestMethod,
    },
    outOfSampleHoldOut: {
      available: holdOutCount > 0 && Boolean(holdOutV1) && Boolean(holdOutV2),
      splitRatio: '70/30 chronologique strict',
      splitTimestampUtc,
      holdOutMatchesCount: holdOutCount,
      baselineV1: holdOutV1
        ? {
            brier1N2: holdOutV1.markets.outcome1N2.brierScore,
            logLoss1N2: holdOutV1.markets.outcome1N2.logLoss,
            hitRate1N2Pct: holdOutV1.markets.outcome1N2.hitRatePct,
            brierOver2_5: holdOutV1.markets.overUnder2_5.brierScore,
            brierBtts: holdOutV1.markets.btts.brierScore,
            avgCalibrationGapPct: holdOutV1.avgCalibrationGapPct ?? null,
          }
        : null,
      upgradedV2: holdOutV2
        ? {
            brier1N2: holdOutV2.markets.outcome1N2.brierScore,
            logLoss1N2: holdOutV2.markets.outcome1N2.logLoss,
            hitRate1N2Pct: holdOutV2.markets.outcome1N2.hitRatePct,
            brierOver2_5: holdOutV2.markets.overUnder2_5.brierScore,
            brierBtts: holdOutV2.markets.btts.brierScore,
            avgCalibrationGapPct: holdOutV2.avgCalibrationGapPct ?? null,
          }
        : null,
      note:
        holdOutCount > 0
          ? `Validation hors échantillon indépendante sur les ${holdOutCount} derniers matchs chronologiques (zéro fuite future).`
          : 'Échantillon insuffisant (< 10 matchs évalués) pour découper un test hors échantillon indépendant.',
    },
    disclaimer:
      'Backtest walk-forward sans fuite future sur matchs officiels réellement terminés. Un meilleur Brier Score / Log Loss mesure la qualité de calibration statistique, jamais une garantie de gains.',
  };
}
