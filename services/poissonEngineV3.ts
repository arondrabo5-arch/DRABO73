/**
 * DRABO73 VIP PRONOS — Moteur Statistique V3
 * (Poisson + Dixon-Coles + Force d'Adversaire Régularisée + Forme 5/10/15M
 *  + xG Optionnel Réel + Ensemble Pondéré Appris + Calibration Température
 *  + 2ème Mi-Temps Officielle + Filtre Intelligent PASSER + Backtest Train/Val/Test)
 *
 * Principes absolus :
 *  - Zéro match inventé, zéro statistique fictive, zéro xG inventé, zéro cote inventée.
 *  - Zéro promesse de gain / zéro prédiction présentée comme certaine.
 *  - Zéro fuite future : toute estimation n'utilise que tsMs < refMs.
 *  - Les poids d'ensemble et les températures de calibration sont appris sur les
 *    données historiques (splits chronologiques Train / Validation), jamais prétendus
 *    supérieurs sans preuve sur le split Test hors échantillon.
 */

import {
  type DixonColesDistribution,
  type StrictFinishedMatch,
  type CalibrationBin,
  computeDixonColesDistribution,
  computeLeagueBaselineRates,
  computeHeadToHeadSummary,
  computeV2MatchParameters,
} from './poissonEngineV2.ts';

export const ENGINE_V3_VERSION = 'v3-calibrated-ensemble';
export const DEFAULT_V3_HALF_LIFE_DAYS = 32;
export const DEFAULT_V3_SHRINKAGE_K = 3.0;
export const DEFAULT_V3_VENUE_SHRINKAGE_K = 4.5;
export const DEFAULT_V3_DIXON_COLES_RHO = -0.09;
export const DEFAULT_OPP_RIDGE_LAMBDA = 1.6;
export const DEFAULT_OPP_ITERATIONS = 14;

export type SmartFilterAction = 'JOUABLE' | 'PRUDENT' | 'PASSER';

export interface StrictFinishedMatchV3 extends StrictFinishedMatch {
  shHome: number | null;
  shAway: number | null;
  homeXg: number | null;
  awayXg: number | null;
  homeShots: number | null;
  awayShots: number | null;
  homeShotsOnTarget: number | null;
  awayShotsOnTarget: number | null;
  homeYellowCards: number | null;
  awayYellowCards: number | null;
}

export interface ExtendedTeamForm15 {
  matchesCount5: number;
  matchesCount10: number;
  matchesCount15: number;
  wins5: number;
  draws5: number;
  losses5: number;
  wins10: number;
  draws10: number;
  losses10: number;
  wins15: number;
  draws15: number;
  losses15: number;
  goalsFor15: number;
  goalsAgainst15: number;
  avgGoalsFor5: number | null;
  avgGoalsAgainst5: number | null;
  avgGoalsFor10: number | null;
  avgGoalsAgainst10: number | null;
  avgGoalsFor15: number | null;
  avgGoalsAgainst15: number | null;
  formString15: string;
  halfLifeDays: number;
  effectiveSampleSize: number;
  newestMatchAgeDays: number | null;
  weightedAvgGoalsFor: number | null;
  weightedAvgGoalsAgainst: number | null;
  homeMatchesCount15: number;
  awayMatchesCount15: number;
  weightedHomeAvgGoalsFor: number | null;
  weightedHomeAvgGoalsAgainst: number | null;
  weightedAwayAvgGoalsFor: number | null;
  weightedAwayAvgGoalsAgainst: number | null;
  htMatchesCount15: number;
  weightedHtGoalsFor: number | null;
  weightedHtGoalsAgainst: number | null;
  shMatchesCount15: number;
  weightedShGoalsFor: number | null;
  weightedShGoalsAgainst: number | null;
  recentSecondHalfMatches: Array<{
    date: string;
    opponent: string;
    venue: 'Dom' | 'Ext';
    shGoalsFor: number;
    shGoalsAgainst: number;
    score2H: string;
  }>;
  xgMatchesCount15: number;
  weightedXgFor: number | null;
  weightedXgAgainst: number | null;
  bonusStatsMatchesCount15: number;
  avgShotsFor: number | null;
  avgShotsOnTargetFor: number | null;
  avgYellowCards: number | null;
}

export interface LearnedEnsembleParams {
  rho: number;
  weights: {
    baseline: number;
    dixonColes: number;
    opponentAdjusted: number;
    formVenue: number;
  };
  temperature1n2: number;
  temperatureBinary: number;
  learnedFromData: boolean;
  trainSampleSize: number;
  validationSampleSize: number;
  source: 'chronological_train_val' | 'fallback_prior';
  note: string;
}

export interface SmartFilterDecision {
  action: SmartFilterAction;
  shouldPass: boolean;
  reliabilityGateScore: number; // 0-100 (qualité/convergence, jamais une probabilité de gain)
  reasons: string[];
  signals: {
    insufficientData: boolean;
    modelDisagreement: boolean;
    highVolatility: boolean;
    lowSampleStability: boolean;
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

export interface HalfPredictionPayload {
  available: boolean;
  half: '1H' | '2H';
  label: string;
  prediction: string;
  expectedGoalsTotal: number | null;
  teamAverages: {
    home: { avgFor: number; avgAgainst: number; matchesCount: number };
    away: { avgFor: number; avgAgainst: number; matchesCount: number };
  } | null;
  doubleChance: {
    choice1X: { label: string; estimatedProbability: string; probabilityPct: number };
    choiceX2: { label: string; estimatedProbability: string; probabilityPct: number };
    choice12: { label: string; estimatedProbability: string; probabilityPct: number };
  } | null;
  goalInHalf: {
    yes: string;
    no: string;
    yesPct: number;
    noPct: number;
    sumCheckPct: number;
  } | null;
  probabilities: {
    home: string;
    draw: string;
    away: string;
    homePct: number;
    drawPct: number;
    awayPct: number;
    over0_5: string;
    under0_5: string;
    over1_5: string;
    under1_5: string;
    over2_5: string;
    under2_5: string;
    bttsYes: string;
    bttsNo: string;
    bttsSumCheckPct: number;
    totalCheckPct: number;
  } | null;
  exactScores: Array<{
    score: string;
    probability: string;
    rawProbability: number;
    label: string;
  }>;
  recentStats: {
    home: Array<{ date: string; opponent: string; venue: 'Dom' | 'Ext'; shGoalsFor: number; shGoalsAgainst: number; score2H: string }>;
    away: Array<{ date: string; opponent: string; venue: 'Dom' | 'Ext'; shGoalsFor: number; shGoalsAgainst: number; score2H: string }>;
  } | null;
  sourceNote: string;
}

export interface SubModelPrediction {
  lambdaHome: number;
  lambdaAway: number;
  p1: number;
  px: number;
  p2: number;
  over1_5: number;
  over2_5: number;
  over3_5: number;
  btts: number;
  distribution: DixonColesDistribution;
}

export interface EngineV3MatchResult {
  engineVersion: typeof ENGINE_V3_VERSION;
  lambdaHome: number;
  lambdaAway: number;
  ensembleProbabilities: {
    homeWinPct: number;
    drawPct: number;
    awayWinPct: number;
    p1Raw: number;
    pxRaw: number;
    p2Raw: number;
    dc1XPct: number;
    dcX2Pct: number;
    dc12Pct: number;
    over0_5Pct: number;
    under0_5Pct: number;
    over1_5Pct: number;
    under1_5Pct: number;
    over2_5Pct: number;
    under2_5Pct: number;
    over3_5Pct: number;
    under3_5Pct: number;
    over4_5Pct: number;
    under4_5Pct: number;
    bttsYesPct: number;
    bttsNoPct: number;
    expectedTotalGoals: number;
    sumCheck1N2Pct: number;
    exactScoresTop5: Array<{ home: number; away: number; prob: number; score: string; pct: number }>;
    calibrationApplied: boolean;
    temperature1n2: number;
    temperatureBinary: number;
  };
  subModels: {
    baseline: { lambdaHome: number; lambdaAway: number; p1Pct: number; pxPct: number; p2Pct: number; over2_5Pct: number; bttsPct: number };
    dixonColes: { lambdaHome: number; lambdaAway: number; p1Pct: number; pxPct: number; p2Pct: number; over2_5Pct: number; bttsPct: number };
    opponentAdjusted: {
      lambdaHome: number;
      lambdaAway: number;
      p1Pct: number;
      pxPct: number;
      p2Pct: number;
      over2_5Pct: number;
      bttsPct: number;
      matchesFitted: number;
      homeAttackRating: number;
      homeDefenseRating: number;
      awayAttackRating: number;
      awayDefenseRating: number;
    };
    formVenue: { lambdaHome: number; lambdaAway: number; p1Pct: number; pxPct: number; p2Pct: number; over2_5Pct: number; bttsPct: number };
  };
  learnedParams: LearnedEnsembleParams;
  homeForm15: ExtendedTeamForm15;
  awayForm15: ExtendedTeamForm15;
  xgIntegration: {
    xgAvailable: boolean;
    xgUsed: boolean;
    homeXgMatches: number;
    awayXgMatches: number;
    note: string;
  };
  bonusStats: {
    available: boolean;
    home: { matchesCount: number; avgShotsFor: number | null; avgShotsOnTargetFor: number | null; avgYellowCards: number | null };
    away: { matchesCount: number; avgShotsFor: number | null; avgShotsOnTargetFor: number | null; avgYellowCards: number | null };
    note: string;
  };
  secondHalfPrediction: HalfPredictionPayload;
  smartFilter: SmartFilterDecision;
  simulationAudit: {
    monteCarloExecuted: false;
    method: string;
    note: string;
  };
  disclaimer: string;
}

export const FALLBACK_V3_PARAMS: LearnedEnsembleParams = {
  rho: DEFAULT_V3_DIXON_COLES_RHO,
  weights: {
    baseline: 0.12,
    dixonColes: 0.34,
    opponentAdjusted: 0.34,
    formVenue: 0.20,
  },
  temperature1n2: 1.0,
  temperatureBinary: 1.0,
  learnedFromData: false,
  trainSampleSize: 0,
  validationSampleSize: 0,
  source: 'fallback_prior',
  note: 'Poids neutres par défaut (aucun entraînement chronologique fourni pour cet appel unitaire).',
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

function round4(v: number): number {
  return Number(v.toFixed(4));
}

function parseNonNegNumber(v: unknown): number | null {
  if (typeof v === 'number' && Number.isFinite(v) && v >= 0) return v;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

function parseStrictInt(v: unknown): number | null {
  if (typeof v !== 'number' || !Number.isInteger(v) || v < 0) return null;
  return v;
}

function teamKeyFromParts(id: number | null, name: string): string {
  if (id !== null && id > 0) return `id:${id}`;
  return `name:${name.trim().toLowerCase()}`;
}

/**
 * Normalise strictement les matchs officiels terminés avec extraction honnête :
 *  - 2ème MT = fullTime - halfTime UNIQUEMENT si score.halfTime officiel présent et <= fullTime.
 *  - xG uniquement si champs numériques réels présents (jamais inventés).
 *  - Bonus stats (tirs, tirs cadrés, cartons jaunes) uniquement si présents.
 */
export function filterStrictFinishedMatchesV3(
  rawMatches: any[],
  referenceTimeMs: number = Date.now(),
): StrictFinishedMatchV3[] {
  if (!Array.isArray(rawMatches) || rawMatches.length === 0) return [];
  const clean: StrictFinishedMatchV3[] = [];
  const seenIds = new Set<number>();
  const seenComposite = new Set<string>();

  for (const m of rawMatches) {
    if (!m || m.status !== 'FINISHED') continue;
    const ftHome = parseStrictInt(m.score?.fullTime?.home);
    const ftAway = parseStrictInt(m.score?.fullTime?.away);
    if (ftHome === null || ftAway === null) continue;
    const tsMs = typeof m.utcDate === 'string' ? Date.parse(m.utcDate) : NaN;
    if (!Number.isFinite(tsMs) || tsMs >= referenceTimeMs) continue;

    const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
    const aId = m.awayTeam?.id && Number(m.awayTeam.id) > 0 ? Number(m.awayTeam.id) : null;
    if (hId && aId && hId === aId) continue;

    const hName = String(m.homeTeam?.name || '').trim();
    const aName = String(m.awayTeam?.name || '').trim();
    if (!hName && !hId) continue;
    if (!aName && !aId) continue;

    const dayKey = new Date(tsMs).toISOString().slice(0, 10);
    const compKey = `${dayKey}|${hId ?? hName.toLowerCase()}|${aId ?? aName.toLowerCase()}`;
    const numId = m.id && Number(m.id) > 0 ? Number(m.id) : null;

    if (numId !== null && seenIds.has(numId)) continue;
    if (seenComposite.has(compKey)) continue;
    if (numId !== null) seenIds.add(numId);
    seenComposite.add(compKey);

    const rawHtH = parseStrictInt(m.score?.halfTime?.home);
    const rawHtA = parseStrictInt(m.score?.halfTime?.away);
    const htValid = rawHtH !== null && rawHtA !== null && rawHtH <= ftHome && rawHtA <= ftAway;

    const homeXg = parseNonNegNumber(m.homeXg ?? m.xg?.home ?? m.expectedGoals?.home);
    const awayXg = parseNonNegNumber(m.awayXg ?? m.xg?.away ?? m.expectedGoals?.away);
    const hasBothXg = homeXg !== null && awayXg !== null && homeXg <= 10 && awayXg <= 10;

    const homeShots = parseNonNegNumber(m.statistics?.home?.shots ?? m.stats?.home?.shots);
    const awayShots = parseNonNegNumber(m.statistics?.away?.shots ?? m.stats?.away?.shots);
    const homeSot = parseNonNegNumber(m.statistics?.home?.shotsOnTarget ?? m.stats?.home?.shotsOnTarget);
    const awaySot = parseNonNegNumber(m.statistics?.away?.shotsOnTarget ?? m.stats?.away?.shotsOnTarget);
    const homeYc = parseNonNegNumber(m.statistics?.home?.yellowCards ?? m.stats?.home?.yellowCards);
    const awayYc = parseNonNegNumber(m.statistics?.away?.yellowCards ?? m.stats?.away?.yellowCards);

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
      shHome: htValid ? ftHome - rawHtH! : null,
      shAway: htValid ? ftAway - rawHtA! : null,
      homeXg: hasBothXg ? homeXg : null,
      awayXg: hasBothXg ? awayXg : null,
      homeShots,
      awayShots,
      homeShotsOnTarget: homeSot,
      awayShotsOnTarget: awaySot,
      homeYellowCards: homeYc,
      awayYellowCards: awayYc,
    });
  }

  clean.sort((a, b) => b.tsMs - a.tsMs);
  return clean;
}

function expDecayWeight(matchTsMs: number, refMs: number, halfLifeDays: number): number {
  const ageDays = Math.max(0, (refMs - matchTsMs) / 86_400_000);
  // Décroissance exponentielle UNIQUE (corrige le double-decay de V2 : dateDecay * 0.92^index)
  return Math.exp((-Math.LN2 * ageDays) / Math.max(10, halfLifeDays));
}

function teamMatchesEntry(
  m: StrictFinishedMatchV3,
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

/**
 * Forme étendue sur 5, 10 et 15 derniers matchs terminés officiels.
 * Inclut splits domicile/extérieur, 1ère MT officielle, 2ème MT officielle, xG réel optionnel et stats bonus réelles.
 */
export function computeTeamForm15(
  teamId: number | string | undefined,
  teamName: string,
  strictHistory: StrictFinishedMatchV3[],
  refMs: number,
  halfLifeDays = DEFAULT_V3_HALF_LIFE_DAYS,
): ExtendedTeamForm15 {
  const numId = teamId && Number(teamId) > 0 ? Number(teamId) : null;
  const targetLower = String(teamName || '').trim().toLowerCase();

  const teamMatches: Array<{ match: StrictFinishedMatchV3; isHome: boolean }> = [];
  for (const m of strictHistory) {
    const r = teamMatchesEntry(m, numId, targetLower);
    if (r.matched) teamMatches.push({ match: m, isHome: r.isHome });
  }

  const last15 = teamMatches.slice(0, 15);
  const matchesCount5 = Math.min(5, last15.length);
  const matchesCount10 = Math.min(10, last15.length);
  const matchesCount15 = last15.length;

  let wins5 = 0, draws5 = 0, losses5 = 0, gf5 = 0, ga5 = 0;
  let wins10 = 0, draws10 = 0, losses10 = 0, gf10 = 0, ga10 = 0;
  let wins15 = 0, draws15 = 0, losses15 = 0, gf15 = 0, ga15 = 0;
  const chars: Array<'V' | 'N' | 'D'> = [];

  let wSum = 0, wSqSum = 0, wGf = 0, wGa = 0;
  let hCount = 0, hWSum = 0, hWGf = 0, hWGa = 0;
  let aCount = 0, aWSum = 0, aWGf = 0, aWGa = 0;
  let htCount = 0, htWSum = 0, htWGf = 0, htWGa = 0;
  let shCount = 0, shWSum = 0, shWGf = 0, shWGa = 0;
  let xgCount = 0, xgWSum = 0, xgWF = 0, xgWA = 0;
  let bonusCount = 0, shotsSum = 0, sotSum = 0, ycSum = 0, ycCount = 0, shotsCount = 0, sotCount = 0;

  const recent2H: ExtendedTeamForm15['recentSecondHalfMatches'] = [];

  for (let i = 0; i < last15.length; i++) {
    const { match: m, isHome } = last15[i];
    const gf = isHome ? m.ftHome : m.ftAway;
    const ga = isHome ? m.ftAway : m.ftHome;
    const w = expDecayWeight(m.tsMs, refMs, halfLifeDays);

    gf15 += gf; ga15 += ga;
    const resChar: 'V' | 'N' | 'D' = gf > ga ? 'V' : gf === ga ? 'N' : 'D';
    chars.push(resChar);
    if (resChar === 'V') wins15++;
    else if (resChar === 'N') draws15++;
    else losses15++;

    if (i < 10) {
      gf10 += gf; ga10 += ga;
      if (resChar === 'V') wins10++; else if (resChar === 'N') draws10++; else losses10++;
    }
    if (i < 5) {
      gf5 += gf; ga5 += ga;
      if (resChar === 'V') wins5++; else if (resChar === 'N') draws5++; else losses5++;
    }

    wSum += w; wSqSum += w * w; wGf += w * gf; wGa += w * ga;

    if (isHome) {
      hCount++; hWSum += w; hWGf += w * gf; hWGa += w * ga;
    } else {
      aCount++; aWSum += w; aWGf += w * gf; aWGa += w * ga;
    }

    if (m.htHome !== null && m.htAway !== null) {
      const htGf = isHome ? m.htHome : m.htAway;
      const htGa = isHome ? m.htAway : m.htHome;
      htCount++; htWSum += w; htWGf += w * htGf; htWGa += w * htGa;
    }

    if (m.shHome !== null && m.shAway !== null) {
      const shGf = isHome ? m.shHome : m.shAway;
      const shGa = isHome ? m.shAway : m.shHome;
      shCount++; shWSum += w; shWGf += w * shGf; shWGa += w * shGa;
      if (recent2H.length < 5) {
        recent2H.push({
          date: m.utcDate.slice(0, 10),
          opponent: isHome ? m.awayTeamName : m.homeTeamName,
          venue: isHome ? 'Dom' : 'Ext',
          shGoalsFor: shGf,
          shGoalsAgainst: shGa,
          score2H: `${shGf}-${shGa}`,
        });
      }
    }

    if (m.homeXg !== null && m.awayXg !== null) {
      const xF = isHome ? m.homeXg : m.awayXg;
      const xA = isHome ? m.awayXg : m.homeXg;
      xgCount++; xgWSum += w; xgWF += w * xF; xgWA += w * xA;
    }

    const myShots = isHome ? m.homeShots : m.awayShots;
    const mySot = isHome ? m.homeShotsOnTarget : m.awayShotsOnTarget;
    const myYc = isHome ? m.homeYellowCards : m.awayYellowCards;
    if (myShots !== null || mySot !== null || myYc !== null) bonusCount++;
    if (myShots !== null) { shotsSum += myShots; shotsCount++; }
    if (mySot !== null) { sotSum += mySot; sotCount++; }
    if (myYc !== null) { ycSum += myYc; ycCount++; }
  }

  const effectiveSampleSize = wSqSum > 0 ? Number(((wSum * wSum) / wSqSum).toFixed(2)) : 0;
  const newestMatchAgeDays = last15.length > 0
    ? Number(Math.max(0, (refMs - last15[0].match.tsMs) / 86_400_000).toFixed(1))
    : null;

  return {
    matchesCount5,
    matchesCount10,
    matchesCount15,
    wins5, draws5, losses5,
    wins10, draws10, losses10,
    wins15, draws15, losses15,
    goalsFor15: gf15,
    goalsAgainst15: ga15,
    avgGoalsFor5: matchesCount5 > 0 ? Number((gf5 / matchesCount5).toFixed(2)) : null,
    avgGoalsAgainst5: matchesCount5 > 0 ? Number((ga5 / matchesCount5).toFixed(2)) : null,
    avgGoalsFor10: matchesCount10 > 0 ? Number((gf10 / matchesCount10).toFixed(2)) : null,
    avgGoalsAgainst10: matchesCount10 > 0 ? Number((ga10 / matchesCount10).toFixed(2)) : null,
    avgGoalsFor15: matchesCount15 > 0 ? Number((gf15 / matchesCount15).toFixed(2)) : null,
    avgGoalsAgainst15: matchesCount15 > 0 ? Number((ga15 / matchesCount15).toFixed(2)) : null,
    formString15: chars.length > 0 ? chars.join('-') : 'Indisponible',
    halfLifeDays,
    effectiveSampleSize,
    newestMatchAgeDays,
    weightedAvgGoalsFor: wSum > 0 ? Number((wGf / wSum).toFixed(3)) : null,
    weightedAvgGoalsAgainst: wSum > 0 ? Number((wGa / wSum).toFixed(3)) : null,
    homeMatchesCount15: hCount,
    awayMatchesCount15: aCount,
    weightedHomeAvgGoalsFor: hWSum > 0 ? Number((hWGf / hWSum).toFixed(3)) : null,
    weightedHomeAvgGoalsAgainst: hWSum > 0 ? Number((hWGa / hWSum).toFixed(3)) : null,
    weightedAwayAvgGoalsFor: aWSum > 0 ? Number((aWGf / aWSum).toFixed(3)) : null,
    weightedAwayAvgGoalsAgainst: aWSum > 0 ? Number((aWGa / aWSum).toFixed(3)) : null,
    htMatchesCount15: htCount,
    weightedHtGoalsFor: htWSum > 0 ? Number((htWGf / htWSum).toFixed(3)) : null,
    weightedHtGoalsAgainst: htWSum > 0 ? Number((htWGa / htWSum).toFixed(3)) : null,
    shMatchesCount15: shCount,
    weightedShGoalsFor: shWSum > 0 ? Number((shWGf / shWSum).toFixed(3)) : null,
    weightedShGoalsAgainst: shWSum > 0 ? Number((shWGa / shWSum).toFixed(3)) : null,
    recentSecondHalfMatches: recent2H,
    xgMatchesCount15: xgCount,
    weightedXgFor: xgWSum > 0 ? Number((xgWF / xgWSum).toFixed(3)) : null,
    weightedXgAgainst: xgWSum > 0 ? Number((xgWA / xgWSum).toFixed(3)) : null,
    bonusStatsMatchesCount15: bonusCount,
    avgShotsFor: shotsCount > 0 ? Number((shotsSum / shotsCount).toFixed(2)) : null,
    avgShotsOnTargetFor: sotCount > 0 ? Number((sotSum / sotCount).toFixed(2)) : null,
    avgYellowCards: ycCount > 0 ? Number((ycSum / ycCount).toFixed(2)) : null,
  };
}

/**
 * Modèle Poisson log-linéaire régularisé par force d'adversaire (type Maher / Dixon-Coles MLE ridge).
 * Résout itérativement :
 *   log(λ_home) = μ + η_home + att_h - def_a
 *   log(λ_away) = μ + att_a - def_h
 * en tenant compte uniquement des matchs strictement antérieurs (zéro fuite future).
 * Si des données réelles xG existent sur un match, combine 0.65 * buts + 0.35 * xG.
 */
export function fitOpponentStrengthRatings(
  strictHistory: StrictFinishedMatchV3[],
  refMs: number,
  options: {
    competitionCode?: string;
    halfLifeDays?: number;
    ridgeLambda?: number;
    iterations?: number;
  } = {},
): {
  mu: number;
  homeAdvLog: number;
  matchesFitted: number;
  att: Map<string, number>;
  def: Map<string, number>;
} {
  const halfLife = options.halfLifeDays ?? DEFAULT_V3_HALF_LIFE_DAYS;
  const ridge = options.ridgeLambda ?? DEFAULT_OPP_RIDGE_LAMBDA;
  const iterations = options.iterations ?? DEFAULT_OPP_ITERATIONS;
  const compUpper = String(options.competitionCode || '').trim().toUpperCase();

  // Si >= 20 matchs dans la même compétition, privilégier le graphe de ligue (cohérence de niveau)
  const scoped = compUpper
    ? strictHistory.filter((m) => m.competitionCode === compUpper)
    : [];
  const used = scoped.length >= 20 ? scoped : strictHistory;
  // Limiter aux 450 matchs les plus récents pour performance O(n * iter) < 1ms
  const pool = used.slice(0, 450);

  if (pool.length < 6) {
    return { mu: Math.log(1.30), homeAdvLog: Math.log(1.18), matchesFitted: pool.length, att: new Map(), def: new Map() };
  }

  let totalW = 0, wH = 0, wA = 0;
  const entries = pool.map((m) => {
    const w = expDecayWeight(m.tsMs, refMs, halfLife);
    // Utilisation stricte du xG uniquement si présent sur le match réel
    const yH = m.homeXg !== null && m.awayXg !== null ? 0.65 * m.ftHome + 0.35 * m.homeXg : m.ftHome;
    const yA = m.homeXg !== null && m.awayXg !== null ? 0.65 * m.ftAway + 0.35 * m.awayXg : m.ftAway;
    const hk = teamKeyFromParts(m.homeTeamId, m.homeTeamName);
    const ak = teamKeyFromParts(m.awayTeamId, m.awayTeamName);
    totalW += w; wH += w * yH; wA += w * yA;
    return { hk, ak, yH, yA, w };
  });

  const meanH = Math.max(0.5, wH / Math.max(1e-6, totalW));
  const meanA = Math.max(0.4, wA / Math.max(1e-6, totalW));
  const mu = Math.log(meanA);
  const homeAdvLog = clamp(Math.log(meanH / meanA), 0.0, 0.45);

  const att = new Map<string, number>();
  const def = new Map<string, number>();
  const keys = new Set<string>();
  for (const e of entries) { keys.add(e.hk); keys.add(e.ak); }
  for (const k of keys) { att.set(k, 0); def.set(k, 0); }

  const attNum = new Map<string, number>();
  const attDen = new Map<string, number>();
  const defNum = new Map<string, number>();
  const defDen = new Map<string, number>();

  for (let it = 0; it < iterations; it++) {
    attNum.clear(); attDen.clear(); defNum.clear(); defDen.clear();

    for (const e of entries) {
      const aH = att.get(e.hk) ?? 0;
      const dH = def.get(e.hk) ?? 0;
      const aA = att.get(e.ak) ?? 0;
      const dA = def.get(e.ak) ?? 0;

      const lamH = clamp(Math.exp(mu + homeAdvLog + aH - dA), 0.15, 5.5);
      const lamA = clamp(Math.exp(mu + aA - dH), 0.15, 5.5);

      // Mise à jour multiplicative amortie (Poisson IRLS diagonale avec pénalité L2)
      attNum.set(e.hk, (attNum.get(e.hk) ?? 0) + e.w * (e.yH - lamH));
      attDen.set(e.hk, (attDen.get(e.hk) ?? 0) + e.w * lamH);
      defNum.set(e.ak, (defNum.get(e.ak) ?? 0) - e.w * (e.yH - lamH));
      defDen.set(e.ak, (defDen.get(e.ak) ?? 0) + e.w * lamH);

      attNum.set(e.ak, (attNum.get(e.ak) ?? 0) + e.w * (e.yA - lamA));
      attDen.set(e.ak, (attDen.get(e.ak) ?? 0) + e.w * lamA);
      defNum.set(e.hk, (defNum.get(e.hk) ?? 0) - e.w * (e.yA - lamA));
      defDen.set(e.hk, (defDen.get(e.hk) ?? 0) + e.w * lamA);
    }

    let sumAtt = 0, sumDef = 0;
    const step = 0.65;
    for (const k of keys) {
      const curA = att.get(k) ?? 0;
      const curD = def.get(k) ?? 0;
      const gradA = (attNum.get(k) ?? 0) - ridge * curA;
      const hessA = (attDen.get(k) ?? 0) + ridge;
      const gradD = (defNum.get(k) ?? 0) - ridge * curD;
      const hessD = (defDen.get(k) ?? 0) + ridge;
      const nextA = clamp(curA + step * (gradA / Math.max(0.5, hessA)), -1.1, 1.1);
      const nextD = clamp(curD + step * (gradD / Math.max(0.5, hessD)), -1.1, 1.1);
      att.set(k, nextA);
      def.set(k, nextD);
      sumAtt += nextA;
      sumDef += nextD;
    }

    // Contrainte d'identifiabilité : moyenne des attaques et défenses = 0
    const meanAtt = sumAtt / Math.max(1, keys.size);
    const meanDef = sumDef / Math.max(1, keys.size);
    for (const k of keys) {
      att.set(k, (att.get(k) ?? 0) - meanAtt);
      def.set(k, (def.get(k) ?? 0) - meanDef);
    }
  }

  return { mu, homeAdvLog, matchesFitted: pool.length, att, def };
}

function makeSubModel(lambdaHome: number, lambdaAway: number, rho: number): SubModelPrediction {
  const lH = round4(clamp(lambdaHome, 0.2, 4.3));
  const lA = round4(clamp(lambdaAway, 0.18, 3.9));
  const dist = computeDixonColesDistribution(lH, lA, rho);
  // DixonColesDistribution.*Raw utilise l'échelle 0..100 -> convertir strictement en probabilités 0..1
  return {
    lambdaHome: lH,
    lambdaAway: lA,
    p1: dist.p1Raw / 100,
    px: dist.pxRaw / 100,
    p2: dist.p2Raw / 100,
    over1_5: dist.over1_5Raw / 100,
    over2_5: dist.over2_5Raw / 100,
    over3_5: dist.over3_5Raw / 100,
    btts: dist.bttsRaw / 100,
    distribution: dist,
  };
}

function computeFourSubModels(
  match: any,
  strictHistory: StrictFinishedMatchV3[],
  refMs: number,
  rho: number,
  halfLifeDays = DEFAULT_V3_HALF_LIFE_DAYS,
  cachedRatings?: ReturnType<typeof fitOpponentStrengthRatings>,
) {
  const homeName = match?.homeTeam?.name || 'Équipe Domicile';
  const awayName = match?.awayTeam?.name || 'Équipe Extérieur';
  const homeId = match?.homeTeam?.id && Number(match.homeTeam.id) > 0 ? Number(match.homeTeam.id) : null;
  const awayId = match?.awayTeam?.id && Number(match.awayTeam.id) > 0 ? Number(match.awayTeam.id) : null;

  const home15 = computeTeamForm15(homeId ?? undefined, homeName, strictHistory, refMs, halfLifeDays);
  const away15 = computeTeamForm15(awayId ?? undefined, awayName, strictHistory, refMs, halfLifeDays);
  const league = computeLeagueBaselineRates(match?.competition?.code, strictHistory);
  const h2h = computeHeadToHeadSummary(homeId ?? undefined, homeName, awayId ?? undefined, awayName, strictHistory);

  const avgGoal = (league.homeGoalsMean + league.awayGoalsMean) / 2;
  const shrink = (obs: number | null, n: number, prior: number, k: number) =>
    obs === null || n <= 0 ? prior : (n * obs + k * prior) / (n + k);

  // 0. Baseline de référence (moyenne de ligue pure, aucun biais équipe)
  const baseline = makeSubModel(league.homeGoalsMean, league.awayGoalsMean, 0);

  // 1. Dixon-Coles raffiné (15M, décroissance exponentielle unique, splits Dom/Ext + shrinkage)
  const kG = DEFAULT_V3_SHRINKAGE_K;
  const kV = DEFAULT_V3_VENUE_SHRINKAGE_K;
  const useHomeXg = home15.xgMatchesCount15 >= 3 && home15.weightedXgFor !== null && home15.weightedXgAgainst !== null;
  const useAwayXg = away15.xgMatchesCount15 >= 3 && away15.weightedXgFor !== null && away15.weightedXgAgainst !== null;
  const hGfEff = useHomeXg && home15.weightedAvgGoalsFor !== null
    ? 0.65 * home15.weightedAvgGoalsFor + 0.35 * home15.weightedXgFor!
    : home15.weightedAvgGoalsFor;
  const hGaEff = useHomeXg && home15.weightedAvgGoalsAgainst !== null
    ? 0.65 * home15.weightedAvgGoalsAgainst + 0.35 * home15.weightedXgAgainst!
    : home15.weightedAvgGoalsAgainst;
  const aGfEff = useAwayXg && away15.weightedAvgGoalsFor !== null
    ? 0.65 * away15.weightedAvgGoalsFor + 0.35 * away15.weightedXgFor!
    : away15.weightedAvgGoalsFor;
  const aGaEff = useAwayXg && away15.weightedAvgGoalsAgainst !== null
    ? 0.65 * away15.weightedAvgGoalsAgainst + 0.35 * away15.weightedXgAgainst!
    : away15.weightedAvgGoalsAgainst;

  const hAttG = shrink(hGfEff, home15.matchesCount15, avgGoal, kG);
  const hDefG = shrink(hGaEff, home15.matchesCount15, avgGoal, kG);
  const aAttG = shrink(aGfEff, away15.matchesCount15, avgGoal, kG);
  const aDefG = shrink(aGaEff, away15.matchesCount15, avgGoal, kG);

  const blendV = (overall: number, vObs: number | null, vN: number, vPrior: number) => {
    if (vObs === null || vN <= 0) return overall;
    const vs = shrink(vObs, vN, vPrior, kV);
    const w = clamp(vN / (vN + kV), 0, 0.50);
    return (1 - w) * overall + w * vs;
  };
  const hVA = blendV(hAttG, home15.weightedHomeAvgGoalsFor, home15.homeMatchesCount15, league.homeGoalsMean);
  const hVD = blendV(hDefG, home15.weightedHomeAvgGoalsAgainst, home15.homeMatchesCount15, league.awayGoalsMean);
  const aVA = blendV(aAttG, away15.weightedAwayAvgGoalsFor, away15.awayMatchesCount15, league.awayGoalsMean);
  const aVD = blendV(aDefG, away15.weightedAwayAvgGoalsAgainst, away15.awayMatchesCount15, league.homeGoalsMean);

  const dcLamH = league.homeGoalsMean * clamp(hVA / Math.max(0.4, avgGoal), 0.4, 2.2) * clamp(aVD / Math.max(0.4, avgGoal), 0.4, 2.2);
  const dcLamA = league.awayGoalsMean * clamp(aVA / Math.max(0.4, avgGoal), 0.4, 2.2) * clamp(hVD / Math.max(0.4, avgGoal), 0.4, 2.2);
  const dixonColes = makeSubModel(dcLamH, dcLamA, rho);

  // 2. Modèle Force d'Adversaire régularisé (Poisson log-linéaire itératif)
  const ratings = cachedRatings ?? fitOpponentStrengthRatings(strictHistory, refMs, {
    competitionCode: match?.competition?.code,
    halfLifeDays,
  });
  const hk = teamKeyFromParts(homeId, homeName);
  const ak = teamKeyFromParts(awayId, awayName);
  const rHa = ratings.att.get(hk) ?? 0;
  const rHd = ratings.def.get(hk) ?? 0;
  const rAa = ratings.att.get(ak) ?? 0;
  const rAd = ratings.def.get(ak) ?? 0;
  const oppLamH = Math.exp(ratings.mu + ratings.homeAdvLog + rHa - rAd);
  const oppLamA = Math.exp(ratings.mu + rAa - rHd);
  const opponentAdjusted = makeSubModel(oppLamH, oppLamA, rho);

  // 3. Modèle Forme 5/10/15M + H2H borné (additif stable pour petits échantillons)
  const momH = home15.avgGoalsFor5 !== null && home15.avgGoalsFor15 !== null && home15.matchesCount15 >= 6
    ? clamp((home15.avgGoalsFor5 - home15.avgGoalsFor15) * 0.15, -0.22, 0.22)
    : 0;
  const momA = away15.avgGoalsFor5 !== null && away15.avgGoalsFor15 !== null && away15.matchesCount15 >= 6
    ? clamp((away15.avgGoalsFor5 - away15.avgGoalsFor15) * 0.15, -0.22, 0.22)
    : 0;
  let fvH = ((hAttG + aDefG) / 2) * (league.homeGoalsMean / Math.max(0.5, avgGoal)) + momH;
  let fvA = ((aAttG + hDefG) / 2) * (league.awayGoalsMean / Math.max(0.5, avgGoal)) + momA;
  if (h2h.matchesCount > 0 && h2h.homeAvgGoals !== null && h2h.awayAvgGoals !== null && h2h.weightApplied > 0) {
    const wH2h = Math.min(0.12, h2h.weightApplied);
    fvH = (1 - wH2h) * fvH + wH2h * h2h.homeAvgGoals;
    fvA = (1 - wH2h) * fvA + wH2h * h2h.awayAvgGoals;
  }
  const formVenue = makeSubModel(fvH, fvA, rho * 0.85);

  return {
    home15,
    away15,
    league,
    h2h,
    useXg: useHomeXg || useAwayXg,
    ratingsMeta: {
      matchesFitted: ratings.matchesFitted,
      homeAttackRating: Number(Math.exp(rHa).toFixed(3)),
      homeDefenseRating: Number(Math.exp(-rHd).toFixed(3)),
      awayAttackRating: Number(Math.exp(rAa).toFixed(3)),
      awayDefenseRating: Number(Math.exp(-rAd).toFixed(3)),
    },
    baseline,
    dixonColes,
    opponentAdjusted,
    formVenue,
  };
}

function applyTemperature3Way(p1: number, px: number, p2: number, T: number): [number, number, number] {
  const safeT = clamp(T, 0.65, 2.0);
  const eps = 1e-6;
  const a1 = Math.pow(clamp(p1, eps, 1), 1 / safeT);
  const ax = Math.pow(clamp(px, eps, 1), 1 / safeT);
  const a2 = Math.pow(clamp(p2, eps, 1), 1 / safeT);
  const s = a1 + ax + a2;
  return [a1 / s, ax / s, a2 / s];
}

function applyTemperatureBinary(p: number, T: number): number {
  const safeT = clamp(T, 0.65, 2.0);
  const pc = clamp(p, 1e-5, 1 - 1e-5);
  const logit = Math.log(pc / (1 - pc)) / safeT;
  return 1 / (1 + Math.exp(-logit));
}

function jensenShannon3(a: [number, number, number], b: [number, number, number]): number {
  const m: [number, number, number] = [(a[0] + b[0]) / 2, (a[1] + b[1]) / 2, (a[2] + b[2]) / 2];
  const kl = (p: [number, number, number], q: [number, number, number]) =>
    p.reduce((acc, pi, idx) => (pi > 1e-9 && q[idx] > 1e-9 ? acc + pi * Math.log(pi / q[idx]) : acc), 0);
  return clamp((0.5 * kl(a, m) + 0.5 * kl(b, m)) / Math.LN2, 0, 1);
}

function normalizedEntropy3(p1: number, px: number, p2: number): number {
  const h = [p1, px, p2].reduce((acc, p) => (p > 1e-9 ? acc - p * Math.log(p) : acc), 0);
  return clamp(h / Math.log(3), 0, 1);
}

/**
 * Filtre intelligent PASSER : détecte les matchs à données insuffisantes, forte entropie,
 * désaccord inter-modèles ou données périmées. N'augmente jamais artificiellement la confiance.
 */
export function computeSmartFilter(input: {
  homeForm15: ExtendedTeamForm15;
  awayForm15: ExtendedTeamForm15;
  subModels: {
    dixonColes: { p1: number; px: number; p2: number };
    opponentAdjusted: { p1: number; px: number; p2: number };
    formVenue: { p1: number; px: number; p2: number };
  };
  ensemble1n2: [number, number, number];
}): SmartFilterDecision {
  const { homeForm15: h, awayForm15: a, subModels, ensemble1n2 } = input;
  const minMatches = Math.min(h.matchesCount15, a.matchesCount15);
  const minEss = Math.min(h.effectiveSampleSize, a.effectiveSampleSize);
  const newestAges = [h.newestMatchAgeDays, a.newestMatchAgeDays].filter((v): v is number => v !== null);
  const maxNewestAge = newestAges.length > 0 ? Math.max(...newestAges) : null;

  const pDC: [number, number, number] = [subModels.dixonColes.p1, subModels.dixonColes.px, subModels.dixonColes.p2];
  const pOp: [number, number, number] = [subModels.opponentAdjusted.p1, subModels.opponentAdjusted.px, subModels.opponentAdjusted.p2];
  const pFv: [number, number, number] = [subModels.formVenue.p1, subModels.formVenue.px, subModels.formVenue.p2];

  const maxGap = Math.max(
    Math.abs(pDC[0] - pOp[0]), Math.abs(pDC[1] - pOp[1]), Math.abs(pDC[2] - pOp[2]),
    Math.abs(pDC[0] - pFv[0]), Math.abs(pDC[1] - pFv[1]), Math.abs(pDC[2] - pFv[2]),
    Math.abs(pOp[0] - pFv[0]), Math.abs(pOp[1] - pFv[1]), Math.abs(pOp[2] - pFv[2]),
  ) * 100;

  const jsMax = Math.max(
    jensenShannon3(pDC, pOp),
    jensenShannon3(pDC, pFv),
    jensenShannon3(pOp, pFv),
  );

  const entropyNorm = normalizedEntropy3(ensemble1n2[0], ensemble1n2[1], ensemble1n2[2]);

  const insufficientData = minMatches < 3;
  const modelDisagreement = maxGap >= 14 || jsMax >= 0.035;
  const severeDisagreement = maxGap >= 22 || jsMax >= 0.07;
  const highVolatility = entropyNorm >= 0.965; // Quasi équiprobable (~33/33/33)
  const lowSampleStability = minEss < 4.0;
  const staleData = maxNewestAge !== null && maxNewestAge > 21;
  const veryStale = maxNewestAge !== null && maxNewestAge > 35;

  const reasons: string[] = [];
  if (insufficientData) reasons.push(`Échantillon insuffisant (min ${minMatches} match(s) terminé(s) par équipe).`);
  if (severeDisagreement) reasons.push(`Désaccord majeur entre modèles (écart max ${maxGap.toFixed(1)} pts).`);
  else if (modelDisagreement) reasons.push(`Divergence notable entre modèles (écart max ${maxGap.toFixed(1)} pts).`);
  if (highVolatility) reasons.push(`Match très ouvert / incertain (entropie 1N2 ${(entropyNorm * 100).toFixed(1)}%).`);
  if (lowSampleStability) reasons.push(`Faible taille d'échantillon effectif (${minEss.toFixed(1)}).`);
  if (veryStale) reasons.push(`Données anciennes (${maxNewestAge?.toFixed(0)} jours depuis le dernier match).`);
  else if (staleData) reasons.push(`Fraîcheur limitée (${maxNewestAge?.toFixed(0)} jours depuis le dernier match).`);

  // Score de filtrage qualité/convergence (jamais une probabilité de gain)
  let gateScore = 100;
  if (minMatches < 3) gateScore -= 45;
  else if (minMatches < 5) gateScore -= 18;
  else if (minMatches < 8) gateScore -= 8;
  gateScore -= Math.min(30, Math.max(0, (maxGap - 6) * 1.4));
  gateScore -= Math.min(20, Math.max(0, (entropyNorm - 0.88) * 180));
  if (lowSampleStability) gateScore -= 10;
  if (veryStale) gateScore -= 25;
  else if (staleData) gateScore -= 12;
  gateScore = Math.round(clamp(gateScore, 0, 100));

  let action: SmartFilterAction = 'JOUABLE';
  if (minMatches < 2 || severeDisagreement || veryStale || (insufficientData && highVolatility) || gateScore < 48) {
    action = 'PASSER';
  } else if (insufficientData || modelDisagreement || highVolatility || lowSampleStability || staleData || gateScore < 72) {
    action = 'PRUDENT';
  }

  if (reasons.length === 0) {
    reasons.push('Convergence inter-modèles correcte et historique récent suffisant (aucune certitude garantie).');
  }

  return {
    action,
    shouldPass: action === 'PASSER',
    reliabilityGateScore: gateScore,
    reasons,
    signals: {
      insufficientData,
      modelDisagreement,
      highVolatility,
      lowSampleStability,
      staleData,
    },
    metrics: {
      maxModelGapPct: round1(maxGap),
      disagreementJs: Number(jsMax.toFixed(4)),
      entropyNormalized: Number(entropyNorm.toFixed(4)),
      minTeamMatches15: minMatches,
      minEffectiveSampleSize: Number(minEss.toFixed(2)),
      newestMatchAgeDays: maxNewestAge,
    },
    disclaimer:
      'Le filtre PASSER signale un risque statistique élevé ou des données insuffisantes. Une étiquette JOUABLE ne garantit jamais un gain.',
  };
}

/**
 * Construit les marchés de mi-temps (1H ou 2H) STRICTEMENT à partir des scores officiels.
 * Pour 2H : uniquement FT - HT lorsque score.halfTime est officiellement fourni.
 */
function buildHalfPayload(
  half: '1H' | '2H',
  homeName: string,
  awayName: string,
  homeForm: ExtendedTeamForm15,
  awayForm: ExtendedTeamForm15,
  leagueHomeMean: number,
  leagueAwayMean: number,
  rho: number,
): HalfPredictionPayload {
  const is2H = half === '2H';
  const label = is2H ? 'Deuxième Mi-Temps (2H)' : 'Première Mi-Temps (1H)';
  const hCount = is2H ? homeForm.shMatchesCount15 : homeForm.htMatchesCount15;
  const aCount = is2H ? awayForm.shMatchesCount15 : awayForm.htMatchesCount15;
  const hFor = is2H ? homeForm.weightedShGoalsFor : homeForm.weightedHtGoalsFor;
  const hAg = is2H ? homeForm.weightedShGoalsAgainst : homeForm.weightedHtGoalsAgainst;
  const aFor = is2H ? awayForm.weightedShGoalsFor : awayForm.weightedHtGoalsFor;
  const aAg = is2H ? awayForm.weightedShGoalsAgainst : awayForm.weightedHtGoalsAgainst;

  if (hCount < 2 || aCount < 2 || hFor === null || hAg === null || aFor === null || aAg === null) {
    return {
      available: false,
      half,
      label,
      prediction: 'Données insuffisantes',
      expectedGoalsTotal: null,
      teamAverages: null,
      doubleChance: null,
      goalInHalf: null,
      probabilities: null,
      exactScores: [],
      recentStats: null,
      sourceNote: is2H
        ? 'Données insuffisantes : les scores officiels de mi-temps (score.halfTime) sont absents (< 2 matchs/équipe). Aucune 2ème MT inventée.'
        : 'Données insuffisantes : scores officiels de 1ère mi-temps indisponibles (< 2 matchs/équipe).',
    };
  }

  // Part empirique réaliste (1H ≈ 44%, 2H ≈ 56%) utilisée UNIQUEMENT comme prior de shrinkage
  const share = is2H ? 0.56 : 0.44;
  const priorH = leagueHomeMean * share;
  const priorA = leagueAwayMean * share;
  const k = 2.8;
  const shrink = (obs: number, n: number, prior: number) => (n * obs + k * prior) / (n + k);

  const lH = round4(clamp((shrink(hFor, hCount, priorH) + shrink(aAg, aCount, priorH)) / 2, 0.12, 2.5));
  const lA = round4(clamp((shrink(aFor, aCount, priorA) + shrink(hAg, hCount, priorA)) / 2, 0.10, 2.2));
  const dist = computeDixonColesDistribution(lH, lA, rho * 0.65, 8);

  const o05 = dist.overUnderLines[0].overPct;
  const u05 = dist.overUnderLines[0].underPct;
  const o15 = dist.overUnderLines[1].overPct;
  const u15 = dist.overUnderLines[1].underPct;
  const o25 = dist.overUnderLines[2].overPct;
  const u25 = dist.overUnderLines[2].underPct;
  const hShort = homeName.split(' ')[0];
  const aShort = awayName.split(' ')[0];

  let prediction = `Moins de 1,5 but ${is2H ? '2H' : '1H'} (${u15}%)`;
  if (o05 >= 74) prediction = `Plus de 0,5 but ${is2H ? '2H' : '1H'} (${o05}%)`;
  else if (dist.p1X >= 76 && dist.p1Raw >= dist.p2Raw) prediction = `${hShort} ou Nul ${is2H ? '2H' : '1H'} (${dist.p1X}%)`;
  else if (dist.pX2 >= 76 && dist.p2Raw > dist.p1Raw) prediction = `Nul ou ${aShort} ${is2H ? '2H' : '1H'} (${dist.pX2}%)`;

  return {
    available: true,
    half,
    label,
    prediction,
    expectedGoalsTotal: dist.expectedTotalGoals,
    teamAverages: {
      home: { avgFor: Number(hFor.toFixed(2)), avgAgainst: Number(hAg.toFixed(2)), matchesCount: hCount },
      away: { avgFor: Number(aFor.toFixed(2)), avgAgainst: Number(aAg.toFixed(2)), matchesCount: aCount },
    },
    doubleChance: {
      choice1X: { label: `1X (${hShort} ou Nul ${is2H ? '2H' : '1H'})`, estimatedProbability: `${dist.p1X}%`, probabilityPct: dist.p1X },
      choiceX2: { label: `X2 (Nul ou ${aShort} ${is2H ? '2H' : '1H'})`, estimatedProbability: `${dist.pX2}%`, probabilityPct: dist.pX2 },
      choice12: { label: `12 (${hShort} ou ${aShort} ${is2H ? '2H' : '1H'})`, estimatedProbability: `${dist.p12}%`, probabilityPct: dist.p12 },
    },
    goalInHalf: {
      yes: `${o05}%`,
      no: `${u05}%`,
      yesPct: o05,
      noPct: u05,
      sumCheckPct: Number((o05 + u05).toFixed(1)),
    },
    probabilities: {
      home: `${dist.p1}%`,
      draw: `${dist.px}%`,
      away: `${dist.p2}%`,
      homePct: dist.p1,
      drawPct: dist.px,
      awayPct: dist.p2,
      over0_5: `${o05}%`,
      under0_5: `${u05}%`,
      over1_5: `${o15}%`,
      under1_5: `${u15}%`,
      over2_5: `${o25}%`,
      under2_5: `${u25}%`,
      bttsYes: `${dist.bttsPct}%`,
      bttsNo: `${dist.bttsNoPct}%`,
      bttsSumCheckPct: Number((dist.bttsPct + dist.bttsNoPct).toFixed(1)),
      totalCheckPct: dist.probabilitySumCheck,
    },
    exactScores: dist.top3Scores.map((s, idx) => ({
      score: `${s.home} - ${s.away}`,
      probability: `${(s.prob * 100).toFixed(2)}%`,
      rawProbability: Number((s.prob * 100).toFixed(4)),
      label: `Score ${is2H ? '2H' : '1H'} #${idx + 1}`,
    })),
    recentStats: is2H
      ? { home: homeForm.recentSecondHalfMatches, away: awayForm.recentSecondHalfMatches }
      : null,
    sourceNote: is2H
      ? `Calculé strictement à partir des buts officiels de 2ème MT (fullTime - halfTime football-data.org V4 : ${hCount}M Dom / ${aCount}M Ext). Aucune donnée fabriquée.`
      : `Calculé strictement à partir de score.halfTime officiel (${hCount}M Dom / ${aCount}M Ext).`,
  };
}

/**
 * Prédiction complète du moteur V3 pour un match donné.
 * Accepte optionnellement des paramètres appris sur le split Train/Validation.
 */
export function computeV3MatchPrediction(
  match: any,
  rawHistory: any[],
  options: {
    referenceTimeMs?: number;
    learnedParams?: LearnedEnsembleParams;
    halfLifeDays?: number;
    strictHistory?: StrictFinishedMatchV3[];
    cachedRatings?: ReturnType<typeof fitOpponentStrengthRatings>;
  } = {},
): EngineV3MatchResult {
  const refMs = options.referenceTimeMs ?? Date.now();
  const params = options.learnedParams ?? FALLBACK_V3_PARAMS;
  const halfLifeDays = options.halfLifeDays ?? DEFAULT_V3_HALF_LIFE_DAYS;
  const strictHistory = options.strictHistory ?? filterStrictFinishedMatchesV3(rawHistory, refMs);
  const subs = computeFourSubModels(match, strictHistory, refMs, params.rho, halfLifeDays, options.cachedRatings);

  const w = params.weights;
  const wSum = w.baseline + w.dixonColes + w.opponentAdjusted + w.formVenue || 1;
  const wb = w.baseline / wSum;
  const wd = w.dixonColes / wSum;
  const wo = w.opponentAdjusted / wSum;
  const wf = w.formVenue / wSum;

  const lamH = round4(
    wb * subs.baseline.lambdaHome +
    wd * subs.dixonColes.lambdaHome +
    wo * subs.opponentAdjusted.lambdaHome +
    wf * subs.formVenue.lambdaHome,
  );
  const lamA = round4(
    wb * subs.baseline.lambdaAway +
    wd * subs.dixonColes.lambdaAway +
    wo * subs.opponentAdjusted.lambdaAway +
    wf * subs.formVenue.lambdaAway,
  );

  // Combinaison des probabilités 1N2 des 4 sous-modèles
  const rawP1 = wb * subs.baseline.p1 + wd * subs.dixonColes.p1 + wo * subs.opponentAdjusted.p1 + wf * subs.formVenue.p1;
  const rawPX = wb * subs.baseline.px + wd * subs.dixonColes.px + wo * subs.opponentAdjusted.px + wf * subs.formVenue.px;
  const rawP2 = wb * subs.baseline.p2 + wd * subs.dixonColes.p2 + wo * subs.opponentAdjusted.p2 + wf * subs.formVenue.p2;
  const [calP1, calPX, calP2] = applyTemperature3Way(rawP1, rawPX, rawP2, params.temperature1n2);

  // Distribution exacte combinée à λ ensemble (scores exacts cohérents) + calibration binaire température
  const ensDist = computeDixonColesDistribution(lamH, lamA, params.rho);
  const mixBin = (sel: (s: SubModelPrediction) => number) => {
    const raw = wb * sel(subs.baseline) + wd * sel(subs.dixonColes) + wo * sel(subs.opponentAdjusted) + wf * sel(subs.formVenue);
    return applyTemperatureBinary(raw, params.temperatureBinary);
  };

  const o05 = mixBin((s) => s.distribution.over0_5Raw / 100);
  const o15 = mixBin((s) => s.over1_5);
  const o25 = mixBin((s) => s.over2_5);
  const o35 = mixBin((s) => s.over3_5);
  const o45 = mixBin((s) => s.distribution.over4_5Raw / 100);
  const btts = mixBin((s) => s.btts);

  const p1Pct = round1(calP1 * 100);
  const pxPct = round1(calPX * 100);
  const p2Pct = round1(100 - p1Pct - pxPct);
  const o05Pct = round1(o05 * 100);
  const o15Pct = round1(o15 * 100);
  const o25Pct = round1(o25 * 100);
  const o35Pct = round1(o35 * 100);
  const o45Pct = round1(o45 * 100);
  const bttsPct = round1(btts * 100);

  const homeName = match?.homeTeam?.name || 'Équipe Domicile';
  const awayName = match?.awayTeam?.name || 'Équipe Extérieur';

  const secondHalfPrediction = buildHalfPayload(
    '2H',
    homeName,
    awayName,
    subs.home15,
    subs.away15,
    subs.league.homeGoalsMean,
    subs.league.awayGoalsMean,
    params.rho,
  );

  const smartFilter = computeSmartFilter({
    homeForm15: subs.home15,
    awayForm15: subs.away15,
    subModels: {
      dixonColes: subs.dixonColes,
      opponentAdjusted: subs.opponentAdjusted,
      formVenue: subs.formVenue,
    },
    ensemble1n2: [calP1, calPX, calP2],
  });

  const hasBonus = subs.home15.bonusStatsMatchesCount15 > 0 || subs.away15.bonusStatsMatchesCount15 > 0;

  return {
    engineVersion: ENGINE_V3_VERSION,
    lambdaHome: lamH,
    lambdaAway: lamA,
    ensembleProbabilities: {
      homeWinPct: p1Pct,
      drawPct: pxPct,
      awayWinPct: p2Pct,
      p1Raw: round4(calP1),
      pxRaw: round4(calPX),
      p2Raw: round4(calP2),
      dc1XPct: round1(p1Pct + pxPct),
      dcX2Pct: round1(pxPct + p2Pct),
      dc12Pct: round1(p1Pct + p2Pct),
      over0_5Pct: o05Pct,
      under0_5Pct: round1(100 - o05Pct),
      over1_5Pct: o15Pct,
      under1_5Pct: round1(100 - o15Pct),
      over2_5Pct: o25Pct,
      under2_5Pct: round1(100 - o25Pct),
      over3_5Pct: o35Pct,
      under3_5Pct: round1(100 - o35Pct),
      over4_5Pct: o45Pct,
      under4_5Pct: round1(100 - o45Pct),
      bttsYesPct: bttsPct,
      bttsNoPct: round1(100 - bttsPct),
      expectedTotalGoals: round1(lamH + lamA),
      sumCheck1N2Pct: round1(p1Pct + pxPct + p2Pct),
      exactScoresTop5: ensDist.top5Scores.map((s) => ({
        home: s.home,
        away: s.away,
        prob: round4(s.prob),
        score: `${s.home} - ${s.away}`,
        pct: round1(s.prob * 100),
      })),
      calibrationApplied: params.temperature1n2 !== 1 || params.temperatureBinary !== 1,
      temperature1n2: params.temperature1n2,
      temperatureBinary: params.temperatureBinary,
    },
    subModels: {
      baseline: {
        lambdaHome: subs.baseline.lambdaHome,
        lambdaAway: subs.baseline.lambdaAway,
        p1Pct: round1(subs.baseline.p1 * 100),
        pxPct: round1(subs.baseline.px * 100),
        p2Pct: round1(subs.baseline.p2 * 100),
        over2_5Pct: round1(subs.baseline.over2_5 * 100),
        bttsPct: round1(subs.baseline.btts * 100),
      },
      dixonColes: {
        lambdaHome: subs.dixonColes.lambdaHome,
        lambdaAway: subs.dixonColes.lambdaAway,
        p1Pct: round1(subs.dixonColes.p1 * 100),
        pxPct: round1(subs.dixonColes.px * 100),
        p2Pct: round1(subs.dixonColes.p2 * 100),
        over2_5Pct: round1(subs.dixonColes.over2_5 * 100),
        bttsPct: round1(subs.dixonColes.btts * 100),
      },
      opponentAdjusted: {
        lambdaHome: subs.opponentAdjusted.lambdaHome,
        lambdaAway: subs.opponentAdjusted.lambdaAway,
        p1Pct: round1(subs.opponentAdjusted.p1 * 100),
        pxPct: round1(subs.opponentAdjusted.px * 100),
        p2Pct: round1(subs.opponentAdjusted.p2 * 100),
        over2_5Pct: round1(subs.opponentAdjusted.over2_5 * 100),
        bttsPct: round1(subs.opponentAdjusted.btts * 100),
        ...subs.ratingsMeta,
      },
      formVenue: {
        lambdaHome: subs.formVenue.lambdaHome,
        lambdaAway: subs.formVenue.lambdaAway,
        p1Pct: round1(subs.formVenue.p1 * 100),
        pxPct: round1(subs.formVenue.px * 100),
        p2Pct: round1(subs.formVenue.p2 * 100),
        over2_5Pct: round1(subs.formVenue.over2_5 * 100),
        bttsPct: round1(subs.formVenue.btts * 100),
      },
    },
    learnedParams: params,
    homeForm15: subs.home15,
    awayForm15: subs.away15,
    xgIntegration: {
      xgAvailable: subs.useXg,
      xgUsed: subs.useXg,
      homeXgMatches: subs.home15.xgMatchesCount15,
      awayXgMatches: subs.away15.xgMatchesCount15,
      note: subs.useXg
        ? `xG réels intégrés (0.65 buts + 0.35 xG) sur ${subs.home15.xgMatchesCount15}M Dom / ${subs.away15.xgMatchesCount15}M Ext.`
        : 'xG non fournis par football-data.org V4 : calcul exclusivement sur buts officiels (zéro xG inventé).',
    },
    bonusStats: {
      available: hasBonus,
      home: {
        matchesCount: subs.home15.bonusStatsMatchesCount15,
        avgShotsFor: subs.home15.avgShotsFor,
        avgShotsOnTargetFor: subs.home15.avgShotsOnTargetFor,
        avgYellowCards: subs.home15.avgYellowCards,
      },
      away: {
        matchesCount: subs.away15.bonusStatsMatchesCount15,
        avgShotsFor: subs.away15.avgShotsFor,
        avgShotsOnTargetFor: subs.away15.avgShotsOnTargetFor,
        avgYellowCards: subs.away15.avgYellowCards,
      },
      note: hasBonus
        ? 'Statistiques bonus issues uniquement de champs officiels reçus.'
        : 'Tirs, tirs cadrés et cartons jaunes non fournis par football-data.org V4 (aucune valeur simulée).',
    },
    secondHalfPrediction,
    smartFilter,
    simulationAudit: {
      monteCarloExecuted: false,
      method: 'Ensemble exact multi-modèles (Baseline + Dixon-Coles 15M + Force d’adversaire Poisson régularisée + Forme/H2H) + calibration température',
      note: 'Calcul analytique déterministe sans bruit Monte-Carlo fictif. Aucune garantie de gain.',
    },
    disclaimer:
      'Modèle statistique probabiliste à titre informatif uniquement — jamais une certitude ni une promesse de gain. LA CONFIANCE RESTE.',
  };
}

// ================= BACKTEST CHRONOLOGIQUE TRAIN / VALIDATION / TEST (ZERO LEAKAGE) =================

interface BinaryAcc {
  count: number;
  hits: number;
  brier: number;
  logLoss: number;
  bins: Array<{ label: string; min: number; max: number; count: number; sumP: number; sumY: number }>;
}

function createBinAcc(): BinaryAcc {
  return {
    count: 0,
    hits: 0,
    brier: 0,
    logLoss: 0,
    bins: [
      { label: '0-20%', min: 0, max: 0.2, count: 0, sumP: 0, sumY: 0 },
      { label: '20-40%', min: 0.2, max: 0.4, count: 0, sumP: 0, sumY: 0 },
      { label: '40-60%', min: 0.4, max: 0.6, count: 0, sumP: 0, sumY: 0 },
      { label: '60-80%', min: 0.6, max: 0.8, count: 0, sumP: 0, sumY: 0 },
      { label: '80-100%', min: 0.8, max: 1.01, count: 0, sumP: 0, sumY: 0 },
    ],
  };
}

function addBinSample(acc: BinaryAcc, p: number, y: 0 | 1) {
  const pc = clamp(p, 1e-6, 1 - 1e-6);
  acc.count++;
  if ((pc >= 0.5 ? 1 : 0) === y) acc.hits++;
  acc.brier += (pc - y) * (pc - y);
  acc.logLoss += -(y * Math.log(pc) + (1 - y) * Math.log(1 - pc));
  const b = acc.bins.find((x) => pc >= x.min && pc < x.max) ?? acc.bins[acc.bins.length - 1];
  b.count++; b.sumP += pc; b.sumY += y;
}

function summarizeBin(acc: BinaryAcc) {
  return {
    count: acc.count,
    hits: acc.hits,
    hitRatePct: acc.count > 0 ? round1((acc.hits / acc.count) * 100) : null,
    brierScore: acc.count > 0 ? round4(acc.brier / acc.count) : null,
    logLoss: acc.count > 0 ? round4(acc.logLoss / acc.count) : null,
  };
}

function summarizeCalib(acc: BinaryAcc): { ecePct: number | null; bins: CalibrationBin[] } {
  const bins: CalibrationBin[] = acc.bins.map((b) => {
    const avgP = b.count > 0 ? (b.sumP / b.count) * 100 : null;
    const obsY = b.count > 0 ? (b.sumY / b.count) * 100 : null;
    return {
      label: b.label,
      minPct: Math.round(b.min * 100),
      maxPct: Math.min(100, Math.round(b.max * 100)),
      count: b.count,
      avgPredictedPct: avgP !== null ? round1(avgP) : null,
      observedHitRatePct: obsY !== null ? round1(obsY) : null,
      absGapPct: avgP !== null && obsY !== null ? round1(Math.abs(avgP - obsY)) : null,
    };
  });
  const ece = acc.count > 0
    ? acc.bins.reduce((s, b) => (b.count > 0 ? s + (b.count / acc.count) * Math.abs(b.sumP / b.count - b.sumY / b.count) : s), 0) * 100
    : null;
  return { ecePct: ece !== null ? round1(ece) : null, bins };
}

interface ModelEvalReport {
  modelName: string;
  matchesEvaluated: number;
  outcome1N2: { count: number; hits: number; hitRatePct: number | null; brierScore: number | null; logLoss: number | null };
  doubleChanceBest: ReturnType<typeof summarizeBin>;
  overUnder1_5: ReturnType<typeof summarizeBin>;
  overUnder2_5: ReturnType<typeof summarizeBin>;
  overUnder3_5: ReturnType<typeof summarizeBin>;
  btts: ReturnType<typeof summarizeBin>;
  firstHalfOver0_5: ReturnType<typeof summarizeBin>;
  secondHalfOver0_5: ReturnType<typeof summarizeBin>;
  secondHalfOver1_5: ReturnType<typeof summarizeBin>;
  exactScoreTop3: { count: number; hits: number; hitRatePct: number | null };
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
  }>;
}

function createEvalAcc(modelName: string) {
  let n = 0, hits1n2 = 0, brier1n2 = 0, ll1n2 = 0, exactHits = 0;
  const dcBest = createBinAcc();
  const o15 = createBinAcc();
  const o25 = createBinAcc();
  const o35 = createBinAcc();
  const btts = createBinAcc();
  const ht05 = createBinAcc();
  const sh05 = createBinAcc();
  const sh15 = createBinAcc();
  const calAll = createBinAcc();
  const byComp = new Map<string, { name: string; n: number; h1: number; b1: number; l1: number; h25: number }>();

  return {
    record(
      t: StrictFinishedMatchV3,
      p1: number,
      px: number,
      p2: number,
      o15p: number,
      o25p: number,
      o35p: number,
      bttsP: number,
      top3: Array<{ home: number; away: number }>,
      ht05p: number | null,
      sh05p: number | null,
      sh15p: number | null,
    ) {
      const eps = 1e-6;
      const sum = p1 + px + p2 || 1;
      const q1 = clamp(p1 / sum, eps, 1 - eps);
      const qx = clamp(px / sum, eps, 1 - eps);
      const q2 = clamp(p2 / sum, eps, 1 - eps);
      const y: 0 | 1 | 2 = t.ftHome > t.ftAway ? 0 : t.ftHome === t.ftAway ? 1 : 2;
      const probs = [q1, qx, q2];
      const pred = q1 >= qx && q1 >= q2 ? 0 : qx >= q2 ? 1 : 2;

      n++;
      if (pred === y) hits1n2++;
      const b1 = Math.pow(q1 - (y === 0 ? 1 : 0), 2) + Math.pow(qx - (y === 1 ? 1 : 0), 2) + Math.pow(q2 - (y === 2 ? 1 : 0), 2);
      const l1 = -Math.log(probs[y]);
      brier1n2 += b1;
      ll1n2 += l1;

      const dcOpts: Array<{ p: number; hit: 0 | 1 }> = [
        { p: q1 + qx, hit: y !== 2 ? 1 : 0 },
        { p: qx + q2, hit: y !== 0 ? 1 : 0 },
        { p: q1 + q2, hit: y !== 1 ? 1 : 0 },
      ];
      const bestDc = dcOpts.sort((a, b) => b.p - a.p)[0];
      addBinSample(dcBest, bestDc.p, bestDc.hit);

      const tot = t.ftHome + t.ftAway;
      addBinSample(o15, o15p, tot >= 2 ? 1 : 0);
      addBinSample(o25, o25p, tot >= 3 ? 1 : 0);
      addBinSample(o35, o35p, tot >= 4 ? 1 : 0);
      addBinSample(btts, bttsP, t.ftHome > 0 && t.ftAway > 0 ? 1 : 0);
      addBinSample(calAll, o15p, tot >= 2 ? 1 : 0);
      addBinSample(calAll, o25p, tot >= 3 ? 1 : 0);
      addBinSample(calAll, o35p, tot >= 4 ? 1 : 0);
      addBinSample(calAll, bttsP, t.ftHome > 0 && t.ftAway > 0 ? 1 : 0);

      if (ht05p !== null && t.htHome !== null && t.htAway !== null) {
        addBinSample(ht05, ht05p, t.htHome + t.htAway >= 1 ? 1 : 0);
        addBinSample(calAll, ht05p, t.htHome + t.htAway >= 1 ? 1 : 0);
      }
      if (sh05p !== null && sh15p !== null && t.shHome !== null && t.shAway !== null) {
        const shTot = t.shHome + t.shAway;
        addBinSample(sh05, sh05p, shTot >= 1 ? 1 : 0);
        addBinSample(sh15, sh15p, shTot >= 2 ? 1 : 0);
        addBinSample(calAll, sh05p, shTot >= 1 ? 1 : 0);
      }

      if (top3.some((s) => s.home === t.ftHome && s.away === t.ftAway)) exactHits++;

      const code = t.competitionCode || 'OTHER';
      const entry = byComp.get(code) ?? { name: t.competitionName, n: 0, h1: 0, b1: 0, l1: 0, h25: 0 };
      entry.n++;
      if (pred === y) entry.h1++;
      entry.b1 += b1;
      entry.l1 += l1;
      if ((o25p >= 0.5 ? 1 : 0) === (tot >= 3 ? 1 : 0)) entry.h25++;
      byComp.set(code, entry);
    },
    build(): ModelEvalReport {
      const cal = summarizeCalib(calAll);
      return {
        modelName,
        matchesEvaluated: n,
        outcome1N2: {
          count: n,
          hits: hits1n2,
          hitRatePct: n > 0 ? round1((hits1n2 / n) * 100) : null,
          brierScore: n > 0 ? round4(brier1n2 / n) : null,
          logLoss: n > 0 ? round4(ll1n2 / n) : null,
        },
        doubleChanceBest: summarizeBin(dcBest),
        overUnder1_5: summarizeBin(o15),
        overUnder2_5: summarizeBin(o25),
        overUnder3_5: summarizeBin(o35),
        btts: summarizeBin(btts),
        firstHalfOver0_5: summarizeBin(ht05),
        secondHalfOver0_5: summarizeBin(sh05),
        secondHalfOver1_5: summarizeBin(sh15),
        exactScoreTop3: {
          count: n,
          hits: exactHits,
          hitRatePct: n > 0 ? round1((exactHits / n) * 100) : null,
        },
        calibrationEcePct: cal.ecePct,
        calibrationBins: cal.bins,
        byCompetition: Array.from(byComp.entries())
          .map(([code, c]) => ({
            code,
            name: c.name,
            matches: c.n,
            outcome1N2HitRatePct: c.n > 0 ? round1((c.h1 / c.n) * 100) : null,
            outcome1N2Brier: c.n > 0 ? round4(c.b1 / c.n) : null,
            outcome1N2LogLoss: c.n > 0 ? round4(c.l1 / c.n) : null,
            overUnder2_5HitRatePct: c.n > 0 ? round1((c.h25 / c.n) * 100) : null,
          }))
          .sort((a, b) => b.matches - a.matches),
      };
    },
  };
}

interface TrainSample {
  target: StrictFinishedMatchV3;
  baseline: SubModelPrediction;
  dixonColes: SubModelPrediction;
  opponentAdjusted: SubModelPrediction;
  formVenue: SubModelPrediction;
  v2Dist: DixonColesDistribution;
  v2HtDist: DixonColesDistribution | null;
  v1Dist: DixonColesDistribution;
  v1HtDist: DixonColesDistribution | null;
  htPred05: number | null;
  shPred05: number | null;
  shPred15: number | null;
  homeForm15: ExtendedTeamForm15;
  awayForm15: ExtendedTeamForm15;
}

function legacyV1PredictSimple(target: StrictFinishedMatchV3, priorDesc: StrictFinishedMatchV3[]): {
  dc: DixonColesDistribution;
  htDc: DixonColesDistribution | null;
} | null {
  const gather = (id: number | null, name: string) => {
    const low = name.toLowerCase();
    return priorDesc.filter((m) => {
      if (id && m.homeTeamId && m.awayTeamId) return m.homeTeamId === id || m.awayTeamId === id;
      return m.homeTeamName.toLowerCase() === low || m.awayTeamName.toLowerCase() === low;
    }).slice(0, 5);
  };
  const hM = gather(target.homeTeamId, target.homeTeamName);
  const aM = gather(target.awayTeamId, target.awayTeamName);
  if (hM.length < 2 || aM.length < 2) return null;

  const avg = (arr: StrictFinishedMatchV3[], id: number | null, name: string, field: 'ft' | 'ht') => {
    const low = name.toLowerCase();
    let gf = 0, ga = 0, c = 0;
    for (const m of arr) {
      const isH = id && m.homeTeamId ? m.homeTeamId === id : m.homeTeamName.toLowerCase() === low;
      const g1 = field === 'ft' ? (isH ? m.ftHome : m.ftAway) : (isH ? m.htHome : m.htAway);
      const g2 = field === 'ft' ? (isH ? m.ftAway : m.ftHome) : (isH ? m.htAway : m.htHome);
      if (g1 === null || g2 === null) continue;
      gf += g1; ga += g2; c++;
    }
    return c > 0 ? { gf: gf / c, ga: ga / c, c } : { gf: 0, ga: 0, c: 0 };
  };
  const hF = avg(hM, target.homeTeamId, target.homeTeamName, 'ft');
  const aF = avg(aM, target.awayTeamId, target.awayTeamName, 'ft');
  const lamH = clamp(((hF.gf + aF.ga) / 2) * 1.06, 0.15, 4.5);
  const lamA = clamp(((aF.gf + hF.ga) / 2) * 0.94, 0.15, 4.5);
  const hHt = avg(hM, target.homeTeamId, target.homeTeamName, 'ht');
  const aHt = avg(aM, target.awayTeamId, target.awayTeamName, 'ht');
  const htDc = hHt.c >= 2 && aHt.c >= 2
    ? computeDixonColesDistribution(clamp((hHt.gf + aHt.ga) / 2, 0.12, 2.2), clamp((aHt.gf + hHt.ga) / 2, 0.1, 2.0), 0, 8)
    : null;
  return { dc: computeDixonColesDistribution(lamH, lamA, 0), htDc };
}

function learnWeightsOnTrain(samples: TrainSample[]): LearnedEnsembleParams['weights'] {
  if (samples.length < 15) return { ...FALLBACK_V3_PARAMS.weights };

  const evalLoss = (wb: number, wd: number, wo: number, wf: number) => {
    let ll = 0, br = 0;
    for (const s of samples) {
      const p1 = wb * s.baseline.p1 + wd * s.dixonColes.p1 + wo * s.opponentAdjusted.p1 + wf * s.formVenue.p1;
      const px = wb * s.baseline.px + wd * s.dixonColes.px + wo * s.opponentAdjusted.px + wf * s.formVenue.px;
      const p2 = wb * s.baseline.p2 + wd * s.dixonColes.p2 + wo * s.opponentAdjusted.p2 + wf * s.formVenue.p2;
      const y = s.target.ftHome > s.target.ftAway ? 0 : s.target.ftHome === s.target.ftAway ? 1 : 2;
      const q = [clamp(p1, 1e-6, 1), clamp(px, 1e-6, 1), clamp(p2, 1e-6, 1)];
      ll += -Math.log(q[y]);
      br += (q[0] - (y === 0 ? 1 : 0)) ** 2 + (q[1] - (y === 1 ? 1 : 0)) ** 2 + (q[2] - (y === 2 ? 1 : 0)) ** 2;
    }
    // Légère régularisation L2 vers le simplexe uniforme (évite le sur-apprentissage sur petits samples)
    const reg = 0.03 * ((wb - 0.25) ** 2 + (wd - 0.25) ** 2 + (wo - 0.25) ** 2 + (wf - 0.25) ** 2);
    return ll / samples.length + 0.5 * (br / samples.length) + reg;
  };

  let best = { wb: 0.25, wd: 0.25, wo: 0.25, wf: 0.25, loss: evalLoss(0.25, 0.25, 0.25, 0.25) };
  // Recherche sur grille simplexe (pas 0.05) — 100% déterministe et sans minimum local
  for (let ib = 0; ib <= 12; ib++) {
    const wb = ib * 0.05;
    for (let id = 0; id <= 20 - ib; id++) {
      const wd = id * 0.05;
      for (let io = 0; io <= 20 - ib - id; io++) {
        const wo = io * 0.05;
        const wf = Math.max(0, 1 - wb - wd - wo);
        const loss = evalLoss(wb, wd, wo, wf);
        if (loss < best.loss) {
          best = { wb, wd, wo, wf, loss };
        }
      }
    }
  }
  return {
    baseline: Number(best.wb.toFixed(3)),
    dixonColes: Number(best.wd.toFixed(3)),
    opponentAdjusted: Number(best.wo.toFixed(3)),
    formVenue: Number(best.wf.toFixed(3)),
  };
}

function learnTemperature1N2OnVal(samples: TrainSample[], w: LearnedEnsembleParams['weights']): number {
  if (samples.length < 40) return 1.0;
  let bestT = 1.0, bestLL = Infinity;
  for (let t = 0.85; t <= 1.351; t += 0.05) {
    let ll = 0;
    for (const s of samples) {
      const p1 = w.baseline * s.baseline.p1 + w.dixonColes * s.dixonColes.p1 + w.opponentAdjusted * s.opponentAdjusted.p1 + w.formVenue * s.formVenue.p1;
      const px = w.baseline * s.baseline.px + w.dixonColes * s.dixonColes.px + w.opponentAdjusted * s.opponentAdjusted.px + w.formVenue * s.formVenue.px;
      const p2 = w.baseline * s.baseline.p2 + w.dixonColes * s.dixonColes.p2 + w.opponentAdjusted * s.opponentAdjusted.p2 + w.formVenue * s.formVenue.p2;
      const [c1, cx, c2] = applyTemperature3Way(p1, px, p2, t);
      const y = s.target.ftHome > s.target.ftAway ? 0 : s.target.ftHome === s.target.ftAway ? 1 : 2;
      ll += -Math.log(clamp([c1, cx, c2][y], 1e-6, 1));
    }
    const avg = ll / samples.length + 0.04 * (t - 1.0) ** 2;
    if (avg < bestLL) { bestLL = avg; bestT = Number(t.toFixed(2)); }
  }
  return bestT;
}

function learnTemperatureBinaryOnVal(samples: TrainSample[], w: LearnedEnsembleParams['weights']): number {
  if (samples.length < 40) return 1.0;
  let bestT = 1.0, bestLL = Infinity;
  for (let t = 0.85; t <= 1.351; t += 0.05) {
    let ll = 0, cnt = 0;
    for (const s of samples) {
      const tot = s.target.ftHome + s.target.ftAway;
      const markets: Array<{ p: number; y: number }> = [
        { p: w.baseline * s.baseline.over1_5 + w.dixonColes * s.dixonColes.over1_5 + w.opponentAdjusted * s.opponentAdjusted.over1_5 + w.formVenue * s.formVenue.over1_5, y: tot >= 2 ? 1 : 0 },
        { p: w.baseline * s.baseline.over2_5 + w.dixonColes * s.dixonColes.over2_5 + w.opponentAdjusted * s.opponentAdjusted.over2_5 + w.formVenue * s.formVenue.over2_5, y: tot >= 3 ? 1 : 0 },
        { p: w.baseline * s.baseline.over3_5 + w.dixonColes * s.dixonColes.over3_5 + w.opponentAdjusted * s.opponentAdjusted.over3_5 + w.formVenue * s.formVenue.over3_5, y: tot >= 4 ? 1 : 0 },
        { p: w.baseline * s.baseline.btts + w.dixonColes * s.dixonColes.btts + w.opponentAdjusted * s.opponentAdjusted.btts + w.formVenue * s.formVenue.btts, y: s.target.ftHome > 0 && s.target.ftAway > 0 ? 1 : 0 },
      ];
      for (const mk of markets) {
        const pc = clamp(applyTemperatureBinary(mk.p, t), 1e-6, 1 - 1e-6);
        ll += -(mk.y * Math.log(pc) + (1 - mk.y) * Math.log(1 - pc));
        cnt++;
      }
    }
    const avg = ll / Math.max(1, cnt) + 0.04 * (t - 1.0) ** 2;
    if (avg < bestLL) { bestLL = avg; bestT = Number(t.toFixed(2)); }
  }
  return bestT;
}

function learnRhoOnTrain(
  trainItems: Array<{ target: StrictFinishedMatchV3; lamH: number; lamA: number }>,
): number {
  if (trainItems.length < 15) return DEFAULT_V3_DIXON_COLES_RHO;
  let bestRho = DEFAULT_V3_DIXON_COLES_RHO, bestLL = Infinity;
  for (let rho = -0.18; rho <= 0.061; rho += 0.03) {
    let ll = 0;
    for (const item of trainItems) {
      const dist = computeDixonColesDistribution(item.lamH, item.lamA, rho, 8);
      const y = item.target.ftHome > item.target.ftAway ? 0 : item.target.ftHome === item.target.ftAway ? 1 : 2;
      ll += -Math.log(clamp([dist.p1Raw / 100, dist.pxRaw / 100, dist.p2Raw / 100][y], 1e-6, 1));
    }
    const avg = ll / trainItems.length;
    if (avg < bestLL) { bestLL = avg; bestRho = Number(rho.toFixed(2)); }
  }
  return bestRho;
}

export interface ChronologicalV3BacktestResult {
  status: 'OK';
  engineVersion: typeof ENGINE_V3_VERSION;
  generatedAtUtc: string;
  zeroFutureLeakageGuaranteed: true;
  totalFinishedMatchesInput: number;
  eligibleWalkForwardMatches: number;
  skippedInsufficientHistory: number;
  splits: {
    method: 'chronological_50_25_25';
    train: { count: number; fromUtc: string | null; toUtc: string | null };
    validation: { count: number; fromUtc: string | null; toUtc: string | null };
    test: { count: number; fromUtc: string | null; toUtc: string | null };
  };
  learnedParams: LearnedEnsembleParams;
  heldOutTestComparison: {
    baseline: ModelEvalReport;
    legacyV1: ModelEvalReport;
    v2DixonColes: ModelEvalReport;
    v3CalibratedEnsemble: ModelEvalReport;
    deltaV3MinusV2: {
      outcome1N2BrierDelta: number | null;
      outcome1N2LogLossDelta: number | null;
      outcome1N2HitRateDeltaPct: number | null;
      overUnder2_5BrierDelta: number | null;
      bttsBrierDelta: number | null;
      firstHalfOver0_5BrierDelta: number | null;
      calibrationEceDeltaPct: number | null;
    };
    deltaV3MinusV1: {
      outcome1N2BrierDelta: number | null;
      outcome1N2LogLossDelta: number | null;
      outcome1N2HitRateDeltaPct: number | null;
      overUnder2_5BrierDelta: number | null;
      bttsBrierDelta: number | null;
    };
    verdict: string;
  };
  smartFilterTestAudit: {
    passerCount: number;
    prudentCount: number;
    jouableCount: number;
    passer1N2HitRatePct: number | null;
    passer1N2Brier: number | null;
    kept1N2HitRatePct: number | null;
    kept1N2Brier: number | null;
    note: string;
  };
  disclaimer: string;
}

/**
 * Exécute un backtest chronologique strict Train (50%) / Validation (25%) / Test (25%)
 * sans aucune fuite future.
 */
export function runChronologicalV3Backtest(
  rawFinishedMatches: any[],
  options: { halfLifeDays?: number } = {},
): ChronologicalV3BacktestResult {
  const halfLifeDays = options.halfLifeDays ?? DEFAULT_V3_HALF_LIFE_DAYS;
  const allClean = filterStrictFinishedMatchesV3(rawFinishedMatches, Date.now() + 1000).sort(
    (a, b) => a.tsMs - b.tsMs,
  );

  // Étape 1 : construire les paires walk-forward strictes (prior.tsMs < target.tsMs)
  const rawSamples: Array<{ target: StrictFinishedMatchV3; priorDesc: StrictFinishedMatchV3[]; v1: { dc: DixonColesDistribution; htDc: DixonColesDistribution | null } }> = [];
  let skipped = 0;

  for (let i = 0; i < allClean.length; i++) {
    const target = allClean[i];
    const priorAsc = allClean.slice(0, i).filter((x) => x.tsMs < target.tsMs);
    if (priorAsc.length < 4) { skipped++; continue; }
    const priorDesc = priorAsc.slice().reverse();
    const v1 = legacyV1PredictSimple(target, priorDesc);
    if (!v1) { skipped++; continue; }
    rawSamples.push({ target, priorDesc, v1 });
  }

  const eligible = rawSamples.length;
  const trainEnd = Math.floor(eligible * 0.50);
  const valEnd = Math.floor(eligible * 0.75);

  // Étape 2 : apprendre ρ uniquement sur le split TRAIN (sans fuite Val/Test)
  const rhoSeed: Array<{ target: StrictFinishedMatchV3; lamH: number; lamA: number }> = [];
  for (let i = 0; i < trainEnd; i++) {
    const item = rawSamples[i];
    const s0 = computeFourSubModels(
      {
        id: item.target.id,
        utcDate: item.target.utcDate,
        competition: { code: item.target.competitionCode, name: item.target.competitionName },
        homeTeam: { id: item.target.homeTeamId, name: item.target.homeTeamName },
        awayTeam: { id: item.target.awayTeamId, name: item.target.awayTeamName },
      },
      item.priorDesc,
      item.target.tsMs,
      DEFAULT_V3_DIXON_COLES_RHO,
      halfLifeDays,
    );
    rhoSeed.push({ target: item.target, lamH: s0.dixonColes.lambdaHome, lamA: s0.dixonColes.lambdaAway });
  }
  const learnedRho = learnRhoOnTrain(rhoSeed);

  // Étape 3 : évaluer tous les sous-modèles avec ρ appris sur TRAIN uniquement
  // (mise en cache légère des ratings par tranche de 10 matchs pour garder un runtime < 1s)
  const samples: TrainSample[] = [];
  let cachedRatingKey = '';
  let cachedRatings: ReturnType<typeof fitOpponentStrengthRatings> | undefined;

  for (let i = 0; i < eligible; i++) {
    const item = rawSamples[i];
    const t = item.target;
    const matchObj = {
      id: t.id,
      utcDate: t.utcDate,
      competition: { code: t.competitionCode, name: t.competitionName },
      homeTeam: { id: t.homeTeamId, name: t.homeTeamName },
      awayTeam: { id: t.awayTeamId, name: t.awayTeamName },
    };

    const rKey = `${t.competitionCode}|${Math.floor(item.priorDesc.length / 4)}`;
    if (rKey !== cachedRatingKey) {
      cachedRatings = fitOpponentStrengthRatings(item.priorDesc, t.tsMs, {
        competitionCode: t.competitionCode,
        halfLifeDays,
      });
      cachedRatingKey = rKey;
    }

    const subs = computeFourSubModels(matchObj, item.priorDesc, t.tsMs, learnedRho, halfLifeDays, cachedRatings);
    const v2 = computeV2MatchParameters(
      matchObj,
      item.priorDesc.map((p) => ({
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
      })),
      { referenceTimeMs: t.tsMs },
    );

    const htPayload = buildHalfPayload('1H', t.homeTeamName, t.awayTeamName, subs.home15, subs.away15, subs.league.homeGoalsMean, subs.league.awayGoalsMean, learnedRho);
    const shPayload = buildHalfPayload('2H', t.homeTeamName, t.awayTeamName, subs.home15, subs.away15, subs.league.homeGoalsMean, subs.league.awayGoalsMean, learnedRho);

    samples.push({
      target: t,
      baseline: subs.baseline,
      dixonColes: subs.dixonColes,
      opponentAdjusted: subs.opponentAdjusted,
      formVenue: subs.formVenue,
      v2Dist: v2.dixonColes,
      v2HtDist: v2.halfTimeDixonColes,
      v1Dist: item.v1.dc,
      v1HtDist: item.v1.htDc,
      htPred05: htPayload.goalInHalf ? htPayload.goalInHalf.yesPct / 100 : null,
      shPred05: shPayload.goalInHalf ? shPayload.goalInHalf.yesPct / 100 : null,
      shPred15: shPayload.probabilities ? Number(shPayload.probabilities.over1_5.replace('%', '')) / 100 : null,
      homeForm15: subs.home15,
      awayForm15: subs.away15,
    });
  }

  const trainSamples = samples.slice(0, trainEnd);
  const valSamples = samples.slice(trainEnd, valEnd);
  const testSamples = samples.slice(valEnd);

  // Étape 4 : apprendre les poids sur TRAIN, puis les températures sur VALIDATION
  const learnedWeights = learnWeightsOnTrain(trainSamples);
  const temp1n2 = learnTemperature1N2OnVal(valSamples, learnedWeights);
  const tempBin = learnTemperatureBinaryOnVal(valSamples, learnedWeights);
  const learnedFromData = trainSamples.length >= 15;

  const learnedParams: LearnedEnsembleParams = {
    rho: learnedRho,
    weights: learnedWeights,
    temperature1n2: temp1n2,
    temperatureBinary: tempBin,
    learnedFromData,
    trainSampleSize: trainSamples.length,
    validationSampleSize: valSamples.length,
    source: learnedFromData ? 'chronological_train_val' : 'fallback_prior',
    note: learnedFromData
      ? `ρ=${learnedRho} et poids appris sur TRAIN (${trainSamples.length}M) ; températures T1N2=${temp1n2} / Tbin=${tempBin} apprises sur VALIDATION (${valSamples.length}M). Évaluation finale effectuée sur TEST vierge (${testSamples.length}M).`
      : `Échantillon insuffisant (${eligible}M éligibles) : poids par défaut conservés sans sur-apprentissage.`,
  };

  // Étape 5 : évaluation strictement hors échantillon sur TEST
  const accBase = createEvalAcc('Baseline de référence (Moyenne ligue + avantage domicile)');
  const accV1 = createEvalAcc('Ancien moteur V1 (Poisson 5M brut × 1.06/0.94)');
  const accV2 = createEvalAcc('Moteur V2 actuel (10M pondéré + H2H + Dixon-Coles)');
  const accV3 = createEvalAcc('Nouveau moteur V3 (Ensemble appris + Force adversaire + Calibration T)');

  let passerCount = 0, prudentCount = 0, jouableCount = 0;
  let passerHits = 0, passerBrier = 0;
  let keptCount = 0, keptHits = 0, keptBrier = 0;

  const evalSet = testSamples.length > 0 ? testSamples : samples;
  for (const s of evalSet) {
    const t = s.target;
    const w = learnedWeights;
    accBase.record(
      t,
      s.baseline.p1, s.baseline.px, s.baseline.p2,
      s.baseline.over1_5, s.baseline.over2_5, s.baseline.over3_5, s.baseline.btts,
      s.baseline.distribution.top3Scores,
      null, null, null,
    );
    accV1.record(
      t,
      s.v1Dist.p1Raw / 100, s.v1Dist.pxRaw / 100, s.v1Dist.p2Raw / 100,
      s.v1Dist.over1_5Raw / 100, s.v1Dist.over2_5Raw / 100, s.v1Dist.over3_5Raw / 100, s.v1Dist.bttsRaw / 100,
      s.v1Dist.top3Scores,
      s.v1HtDist ? s.v1HtDist.over0_5Raw / 100 : null,
      null, null,
    );
    accV2.record(
      t,
      s.v2Dist.p1Raw / 100, s.v2Dist.pxRaw / 100, s.v2Dist.p2Raw / 100,
      s.v2Dist.over1_5Raw / 100, s.v2Dist.over2_5Raw / 100, s.v2Dist.over3_5Raw / 100, s.v2Dist.bttsRaw / 100,
      s.v2Dist.top3Scores,
      s.v2HtDist ? s.v2HtDist.over0_5Raw / 100 : null,
      null, null,
    );

    const rp1 = w.baseline * s.baseline.p1 + w.dixonColes * s.dixonColes.p1 + w.opponentAdjusted * s.opponentAdjusted.p1 + w.formVenue * s.formVenue.p1;
    const rpx = w.baseline * s.baseline.px + w.dixonColes * s.dixonColes.px + w.opponentAdjusted * s.opponentAdjusted.px + w.formVenue * s.formVenue.px;
    const rp2 = w.baseline * s.baseline.p2 + w.dixonColes * s.dixonColes.p2 + w.opponentAdjusted * s.opponentAdjusted.p2 + w.formVenue * s.formVenue.p2;
    const [cp1, cpx, cp2] = applyTemperature3Way(rp1, rpx, rp2, temp1n2);

    const lamH = w.baseline * s.baseline.lambdaHome + w.dixonColes * s.dixonColes.lambdaHome + w.opponentAdjusted * s.opponentAdjusted.lambdaHome + w.formVenue * s.formVenue.lambdaHome;
    const lamA = w.baseline * s.baseline.lambdaAway + w.dixonColes * s.dixonColes.lambdaAway + w.opponentAdjusted * s.opponentAdjusted.lambdaAway + w.formVenue * s.formVenue.lambdaAway;
    const top3V3 = computeDixonColesDistribution(lamH, lamA, learnedRho).top3Scores;

    const cO15 = applyTemperatureBinary(w.baseline * s.baseline.over1_5 + w.dixonColes * s.dixonColes.over1_5 + w.opponentAdjusted * s.opponentAdjusted.over1_5 + w.formVenue * s.formVenue.over1_5, tempBin);
    const cO25 = applyTemperatureBinary(w.baseline * s.baseline.over2_5 + w.dixonColes * s.dixonColes.over2_5 + w.opponentAdjusted * s.opponentAdjusted.over2_5 + w.formVenue * s.formVenue.over2_5, tempBin);
    const cO35 = applyTemperatureBinary(w.baseline * s.baseline.over3_5 + w.dixonColes * s.dixonColes.over3_5 + w.opponentAdjusted * s.opponentAdjusted.over3_5 + w.formVenue * s.formVenue.over3_5, tempBin);
    const cBtts = applyTemperatureBinary(w.baseline * s.baseline.btts + w.dixonColes * s.dixonColes.btts + w.opponentAdjusted * s.opponentAdjusted.btts + w.formVenue * s.formVenue.btts, tempBin);

    accV3.record(t, cp1, cpx, cp2, cO15, cO25, cO35, cBtts, top3V3, s.htPred05, s.shPred05, s.shPred15);

    const sf = computeSmartFilter({
      homeForm15: s.homeForm15,
      awayForm15: s.awayForm15,
      subModels: { dixonColes: s.dixonColes, opponentAdjusted: s.opponentAdjusted, formVenue: s.formVenue },
      ensemble1n2: [cp1, cpx, cp2],
    });
    const y = t.ftHome > t.ftAway ? 0 : t.ftHome === t.ftAway ? 1 : 2;
    const pred = cp1 >= cpx && cp1 >= cp2 ? 0 : cpx >= cp2 ? 1 : 2;
    const br = (cp1 - (y === 0 ? 1 : 0)) ** 2 + (cpx - (y === 1 ? 1 : 0)) ** 2 + (cp2 - (y === 2 ? 1 : 0)) ** 2;
    if (sf.action === 'PASSER') {
      passerCount++; passerBrier += br; if (pred === y) passerHits++;
    } else {
      if (sf.action === 'PRUDENT') prudentCount++; else jouableCount++;
      keptCount++; keptBrier += br; if (pred === y) keptHits++;
    }
  }

  const rBase = accBase.build();
  const rV1 = accV1.build();
  const rV2 = accV2.build();
  const rV3 = accV3.build();

  const d = (a: number | null, b: number | null, dec = 4) => (a !== null && b !== null ? Number((a - b).toFixed(dec)) : null);
  const deltaV3V2 = {
    outcome1N2BrierDelta: d(rV3.outcome1N2.brierScore, rV2.outcome1N2.brierScore),
    outcome1N2LogLossDelta: d(rV3.outcome1N2.logLoss, rV2.outcome1N2.logLoss),
    outcome1N2HitRateDeltaPct: d(rV3.outcome1N2.hitRatePct, rV2.outcome1N2.hitRatePct, 1),
    overUnder2_5BrierDelta: d(rV3.overUnder2_5.brierScore, rV2.overUnder2_5.brierScore),
    bttsBrierDelta: d(rV3.btts.brierScore, rV2.btts.brierScore),
    firstHalfOver0_5BrierDelta: d(rV3.firstHalfOver0_5.brierScore, rV2.firstHalfOver0_5.brierScore),
    calibrationEceDeltaPct: d(rV3.calibrationEcePct, rV2.calibrationEcePct, 1),
  };
  const deltaV3V1 = {
    outcome1N2BrierDelta: d(rV3.outcome1N2.brierScore, rV1.outcome1N2.brierScore),
    outcome1N2LogLossDelta: d(rV3.outcome1N2.logLoss, rV1.outcome1N2.logLoss),
    outcome1N2HitRateDeltaPct: d(rV3.outcome1N2.hitRatePct, rV1.outcome1N2.hitRatePct, 1),
    overUnder2_5BrierDelta: d(rV3.overUnder2_5.brierScore, rV1.overUnder2_5.brierScore),
    bttsBrierDelta: d(rV3.btts.brierScore, rV1.btts.brierScore),
  };

  const v3BeatsV2Metrics = [
    deltaV3V2.outcome1N2BrierDelta,
    deltaV3V2.outcome1N2LogLossDelta,
    deltaV3V2.overUnder2_5BrierDelta,
    deltaV3V2.bttsBrierDelta,
  ].filter((x) => x !== null && x < 0).length;

  const verdict =
    testSamples.length === 0
      ? `Échantillon historique trop faible (${eligible}M) pour constituer un split Test séparé.`
      : v3BeatsV2Metrics >= 3
        ? `Sur le split TEST vierge (${testSamples.length}M), V3 améliore ${v3BeatsV2Metrics}/4 métriques probabilistes clés vs V2 (Brier / Log Loss plus bas = meilleure calibration).`
        : v3BeatsV2Metrics >= 1
          ? `Résultat nuancé sur le split TEST vierge (${testSamples.length}M) : V3 améliore ${v3BeatsV2Metrics}/4 métriques clés vs V2 — augmenter la profondeur historique multi-saisons.`
          : `Sur le split TEST vierge (${testSamples.length}M), V3 ne surclasse pas V2 : aucune amélioration revendiquée.`;

  const splitMeta = (arr: TrainSample[]) => ({
    count: arr.length,
    fromUtc: arr.length > 0 ? arr[0].target.utcDate : null,
    toUtc: arr.length > 0 ? arr[arr.length - 1].target.utcDate : null,
  });

  return {
    status: 'OK',
    engineVersion: ENGINE_V3_VERSION,
    generatedAtUtc: new Date().toISOString(),
    zeroFutureLeakageGuaranteed: true,
    totalFinishedMatchesInput: allClean.length,
    eligibleWalkForwardMatches: eligible,
    skippedInsufficientHistory: skipped,
    splits: {
      method: 'chronological_50_25_25',
      train: splitMeta(trainSamples),
      validation: splitMeta(valSamples),
      test: splitMeta(testSamples),
    },
    learnedParams,
    heldOutTestComparison: {
      baseline: rBase,
      legacyV1: rV1,
      v2DixonColes: rV2,
      v3CalibratedEnsemble: rV3,
      deltaV3MinusV2: deltaV3V2,
      deltaV3MinusV1: deltaV3V1,
      verdict,
    },
    smartFilterTestAudit: {
      passerCount,
      prudentCount,
      jouableCount,
      passer1N2HitRatePct: passerCount > 0 ? round1((passerHits / passerCount) * 100) : null,
      passer1N2Brier: passerCount > 0 ? round4(passerBrier / passerCount) : null,
      kept1N2HitRatePct: keptCount > 0 ? round1((keptHits / keptCount) * 100) : null,
      kept1N2Brier: keptCount > 0 ? round4(keptBrier / keptCount) : null,
      note: 'Compare la précision et le Brier des matchs filtrés PASSER vs conservés (PRUDENT/JOUABLE) sur le split TEST.',
    },
    disclaimer:
      'Backtest chronologique strictement sans fuite future sur matchs officiels terminés. Un meilleur Brier Score / Log Loss indique une meilleure calibration statistique, jamais une garantie de gains.',
  };
}
