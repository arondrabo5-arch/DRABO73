/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { Suspense, lazy, useState, useEffect, useMemo, useRef } from 'react';
import { CornersPoissonCard, type MostOutcomePoisson, type SecondaryPoissonStat } from './components/CornersPoissonCard';
import { PromoCodesBar } from './components/PromoCodesBar';

const GitHubConnectPanel = lazy(() =>
  import('./components/GitHubConnectPanel').then((m) => ({ default: m.GitHubConnectPanel })),
);
const CustomMatchAnalysisPanel = lazy(() =>
  import('./components/CustomMatchAnalysisPanel').then((m) => ({ default: m.CustomMatchAnalysisPanel })),
);
const ScreenshotMatchAnalysisPanel = lazy(() =>
  import('./components/ScreenshotMatchAnalysisPanel').then((m) => ({ default: m.ScreenshotMatchAnalysisPanel })),
);
const FifaEsportsPanel = lazy(() =>
  import('./components/FifaEsportsPanel').then((m) => ({ default: m.FifaEsportsPanel })),
);
const BacktestComparisonPanel = lazy(() =>
  import('./components/BacktestComparisonPanel').then((m) => ({ default: m.BacktestComparisonPanel })),
);
const LaboratoireVipPanel = lazy(() =>
  import('./components/LaboratoireVipPanel').then((m) => ({ default: m.LaboratoireVipPanel })),
);
const TeamIntelligencePanel = lazy(() =>
  import('./components/TeamIntelligencePanel').then((m) => ({ default: m.TeamIntelligencePanel })),
);
const ExactScoresPanel = lazy(() =>
  import('./components/ExactScoresPanel').then((m) => ({ default: m.ExactScoresPanel })),
);

function LazyPanelFallback({ label }: { label: string }) {
  return (
    <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-6 text-center text-xs text-gray-300">
      Chargement du module {label}...
    </div>
  );
}
import {
  Download,
  Smartphone,
  Code2,
  ShieldCheck,
  Crown,
  TrendingUp,
  Lock,
  CheckCircle2,
  Copy,
  Check,
  ChevronRight,
  Plus,
  Terminal,
  FolderArchive,
  Sparkles,
  AlertTriangle,
  RefreshCw,
  Server,
  Activity,
  BarChart3,
  Clock,
  Globe,
  Pencil,
  Trash2,
  UserPlus,
  Users,
  Menu,
  Wallet,
  Trophy,
  Home,
  Gamepad2,
  Upload,
  Eye,
  FileImage,
  X
} from 'lucide-react';
import confetti from 'canvas-confetti';
import type { AndroidFile } from './androidFilesData';
let cachedAndroidFiles: Record<string, AndroidFile> | null = null;
async function loadAndroidFiles(): Promise<Record<string, AndroidFile>> {
  if (cachedAndroidFiles) return cachedAndroidFiles;
  const mod = await import('./androidFilesData');
  cachedAndroidFiles = mod.ANDROID_FILES;
  return cachedAndroidFiles;
}

// Types pour les matchs réels football-data.org v4
interface RealMatch {
  id: number;
  utcDate: string;
  status: string;
  matchday?: number;
  continent?: string;
  country?: string;
  area?: {
    id?: number;
    name?: string;
    code?: string;
    flag?: string;
  };
  competition: {
    id: number;
    name: string;
    code?: string;
    emblem?: string;
  };
  homeTeam: {
    id: number;
    name: string;
    shortName?: string;
    tla?: string;
    crest?: string;
  };
  awayTeam: {
    id: number;
    name: string;
    shortName?: string;
    tla?: string;
    crest?: string;
  };
  score?: {
    fullTime?: {
      home: number | null;
      away: number | null;
    };
    halfTime?: {
      home: number | null;
      away: number | null;
    };
  };
}

// Types pour les analyses de matchs (Modèle Poisson, Zéro donnée inventée)
interface TeamFormSummary {
  matchesCount: number;
  isComplete5?: boolean;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  avgGoalsFor: number;
  avgGoalsAgainst: number;
  avgGoalsForRaw?: number;
  avgGoalsAgainstRaw?: number;
  totalGoalsStdDev?: number | null;
  mostRecentMatchUtc?: string | null;
  dataAgeDays?: number | null;
  halfTimeMatchesCount?: number;
  halfTimeGoalsFor?: number;
  halfTimeGoalsAgainst?: number;
  formString: string;
  recentResults: string[];
}

interface MatchAnalysis {
  matchId: number;
  matchName: string;
  competition: string;
  utcDate: string;
  source?: string;
  updatedAtUtc?: string;
  model?: string;
  insufficientData?: boolean;
  hasComplete5History?: boolean;
  dataCompletenessNote?: string;
  reliabilityTier?: 'HAUTE' | 'MODEREE' | 'LIMITEE' | 'INSUFFISANTE';
  reliabilityRank?: number;
  reliabilityLabel?: string;
  reliabilityReason?: string;
  ouagaDateKey?: string;
  isTodayOuaga?: boolean;
  reason?: string;
  sampleSizes?: {
    homeFinishedMatches: number;
    awayFinishedMatches: number;
  };
  poissonParameters?: {
    lambdaHome: number;
    lambdaAway: number;
    lambdaHomeRaw?: number;
    lambdaAwayRaw?: number;
    lambdaHalfTimeHome: number | null;
    lambdaHalfTimeAway: number | null;
    halfTimeRealDataUsed: boolean;
    maxGoalsGrid?: number;
    probabilityMassCapturedPct?: number;
    numericalTolerancePct?: number;
  };
  homeForm?: TeamFormSummary;
  awayForm?: TeamFormSummary;
  probabilities?: {
    homeWin: string;
    draw: string;
    awayWin: string;
    homeWinRaw?: number;
    drawRaw?: number;
    awayWinRaw?: number;
    totalCheckPct?: number;
    rawTotalCheckPct?: number;
    numericalTolerancePct?: number;
  };
  doubleChance?: {
    choice1X: {
      label: string;
      estimatedProbability: string;
      status: string;
    };
    choiceX2: {
      label: string;
      estimatedProbability: string;
      status: string;
    };
    choice12?: {
      label: string;
      estimatedProbability: string;
      status: string;
    };
  };
  halfTimePrediction?: {
    available?: boolean;
    prediction: string;
    expectedGoalsTotal?: number | null;
    teamAverages?: {
      home: { avgFor: number; avgAgainst: number; matchesCount: number };
      away: { avgFor: number; avgAgainst: number; matchesCount: number };
    } | null;
    doubleChance?: {
      choice1X: { label: string; estimatedProbability: string; probabilityPct: number };
      choiceX2: { label: string; estimatedProbability: string; probabilityPct: number };
      choice12: { label: string; estimatedProbability: string; probabilityPct: number };
    } | null;
    goalInFirstHalf?: {
      yes: string;
      no: string;
      yesPct: number;
      noPct: number;
      sumCheckPct: number;
    } | null;
    teamAnalysis?: {
      home: {
        teamName: string;
        matchesCount: number;
        avgGoalsFor: number;
        avgGoalsAgainst: number;
        probToScorePct: number;
        cleanSheetPct: number;
        summary: string;
      };
      away: {
        teamName: string;
        matchesCount: number;
        avgGoalsFor: number;
        avgGoalsAgainst: number;
        probToScorePct: number;
        cleanSheetPct: number;
        summary: string;
      };
    } | null;
    recentStats?: {
      home: Array<{
        matchId: number;
        dateDisplay: string;
        opponent: string;
        venue: 'Dom' | 'Ext';
        scoreHT: string;
        goalsForHT: number;
        goalsAgainstHT: number;
        outcomeHT: 'V' | 'N' | 'D';
      }>;
      away: Array<{
        matchId: number;
        dateDisplay: string;
        opponent: string;
        venue: 'Dom' | 'Ext';
        scoreHT: string;
        goalsForHT: number;
        goalsAgainstHT: number;
        outcomeHT: 'V' | 'N' | 'D';
      }>;
    } | null;
    probabilities: {
      home: string;
      draw: string;
      away: string;
      over0_5: string;
      under0_5?: string;
      over1_5?: string;
      under1_5?: string;
      bttsYes?: string;
      bttsNo?: string;
      bttsSumCheckPct?: number;
      totalCheckPct?: number;
    } | null;
    exactScores?: Array<{ score: string; probability: string; rawProbability?: number; label: string }>;
    handicapAnalysis?: MatchAnalysis['handicapAnalysis'] | null;
    sourceNote: string;
  };
  tacticalRatings?: {
    home: { attack: number; midfield: number | null; midfieldAvailable?: boolean; defense: number };
    away: { attack: number; midfield: number | null; midfieldAvailable?: boolean; defense: number };
    methodology?: {
      attack: string;
      defense: string;
      midfield: string;
    };
  };
  exactScoresEstimated?: Array<{ score: string; probability: string; rawProbability?: number; label: string }>;
  exactScoresTop5?: Array<{ score: string; probability: string; rawProbability?: number; label: string }>;
  exactScoresTop10?: Array<{ score: string; probability: string; rawProbability?: number; label: string }>;
  decision?: 'JOUABLE' | 'PRUDENT' | 'PASSER';
  qualityIndicators?: {
    dataQuality: {
      score: number;
      rawScoreBeforeCap?: number;
      capApplied?: string | null;
      label: string;
      isProbability: boolean;
      homeMatches: number;
      awayMatches: number;
      homeMatches10?: number;
      awayMatches10?: number;
      hasOfficialHalfTime: boolean;
      explanation: string;
    };
    forecastConfidence?: {
      score: number;
      label: string;
      decision: 'JOUABLE' | 'PRUDENT' | 'PASSER';
      reasons: string[];
      isProbability: boolean;
      explanation: string;
    };
    statisticalProbability: {
      topOutcome1N2: string;
      topOutcome1N2Pct: number;
      topScore: string;
      topScorePct: number;
      gridDimensions: string;
      normalizedSumCheckPct: number;
      probabilitySumCheck1N2?: number;
      explanation: string;
    } | null;
    modelConfidence: {
      tier: string;
      tierV5?: string;
      decision?: 'JOUABLE' | 'PRUDENT' | 'PASSER';
      sampleWarning: string | null;
      explanation: string;
    };
  };
  v2Engine?: {
    lambdaHome?: number;
    lambdaAway?: number;
    homeExtended?: { matchesCount10?: number; matchesCount?: number };
    awayExtended?: { matchesCount10?: number; matchesCount?: number };
    opponentStrength?: {
      homeOpponentsAnalyzed: number;
      awayOpponentsAnalyzed: number;
      homeAttackSosFactor: number;
      homeDefenseSosFactor: number;
      awayAttackSosFactor: number;
      awayDefenseSosFactor: number;
      note: string;
    };
    scoreProfile?: {
      label: string;
      rhoApplied: number;
      top1Score: string;
      top1ProbPct: number;
      top5CumulativePct: number;
      top10CumulativePct?: number;
      expectedTotalGoals: number;
      topScoreEntropyBits?: number;
      isLowScoreClusterDominant?: boolean;
      antiRepetitionNote?: string;
    };
    simulationAudit?: {
      gridDimensions?: string;
      gridCellsCount?: number;
      normalizedSumCheckPct?: number;
      massCapturedPct?: number;
    };
  };
  handicapAnalysis?: {
    available: boolean;
    reason?: string;
    model: string;
    gridDimensions: string;
    gridCellsUsed: number;
    dixonColesRho: number;
    homeTeamName: string;
    awayTeamName: string;
    asian: {
      lines: number[];
      home: Array<{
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
        summary: string;
        explanation?: string;
      }>;
      away: Array<{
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
        summary: string;
        explanation?: string;
      }>;
    };
    european: Array<{
      line: number;
      label: string;
      displayLabel: string;
      homePct: number;
      drawPct: number;
      awayPct: number;
      sumCheckPct: number;
      topOutcome: '1' | 'N' | '2';
      topOutcomePct: number;
      explanation?: string;
    }>;
    recommendedPicks: Array<{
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
    }>;
    methodologyNote: string;
    disclaimer: string;
  };
  goalsEstimation?: {
    over0_5?: string;
    under0_5?: string;
    over1_5: string;
    under1_5?: string;
    over2_5: string;
    under2_5?: string;
    over3_5?: string;
    under3_5?: string;
    over4_5?: string;
    under4_5?: string;
    bothTeamsScore: string;
    bttsYes?: string;
    bttsNo?: string;
    bttsYesPct?: number;
    bttsNoPct?: number;
    bttsSumCheckPct?: number;
    expectedTotalGoals?: number;
    mostLikelyGoalsRange?: string;
    mostLikelyGoalsRangePct?: string;
    overUnderLines?: Array<{ line: number; overPct: number; underPct: number }>;
    homeTeamTotal?: {
      expectedGoals: number;
      overUnderLines: Array<{ line: number; overPct: number; underPct: number; sumCheckPct: number }>;
    };
    awayTeamTotal?: {
      expectedGoals: number;
      overUnderLines: Array<{ line: number; overPct: number; underPct: number; sumCheckPct: number }>;
    };
    requestedMarkets?: Array<{ key: string; label: string; line: number; side: 'OVER' | 'UNDER'; probabilityPct: number }>;
  };
  consistencyCheck?: {
    isConsistent: boolean;
    isBlocked: boolean;
    issues: string[];
    blockedReason: string | null;
    checksPerformed: string[];
  };
  statisticalIndicators?: Record<string, {
    label: string;
    available: boolean;
    statusLabel: string;
    source: string;
    homeValue: string;
    awayValue: string;
  }>;
  cornersData: {
    available: boolean;
    insufficientData?: boolean;
    status?: string;
    statusLabel?: string;
    source?: string;
    updatedAtUtc?: string;
    cacheHit?: boolean;
    reasonCode?: string | null;
    providerConfigured?: boolean;
    recommendedSource?: string;
    reliability?: string;
    reliabilityExplanation?: string;
    dataDistinction?: {
      official: string;
      estimated: string;
    };
    firstHalfCorners?: {
      available: boolean;
      statusLabel: string;
      expectedTotal: number | null;
      note: string;
    };
    teamAverages?: {
      home: {
        avgFor: number;
        avgAgainst: number | null;
        matchesCount: number;
        avgForHome?: number | null;
        avgAgainstHome?: number | null;
        homeMatchesCount?: number;
        avgForAway?: number | null;
        avgAgainstAway?: number | null;
        awayMatchesCount?: number;
      };
      away: {
        avgFor: number;
        avgAgainst: number | null;
        matchesCount: number;
        avgForHome?: number | null;
        avgAgainstHome?: number | null;
        homeMatchesCount?: number;
        avgForAway?: number | null;
        avgAgainstAway?: number | null;
        awayMatchesCount?: number;
      };
    } | null;
    expectedCorners?: { home: number; away: number; total: number } | null;
    overUnderLines?: Array<{ line: number; overPct: number; underPct: number }>;
    requestedMarkets?: Array<{ key: string; label: string; line: number; side: 'OVER' | 'UNDER'; probabilityPct: number }>;
    mostCorners?: MostOutcomePoisson | null;
    extraStats?: {
      shots: SecondaryPoissonStat | null;
      shotsOnTarget: SecondaryPoissonStat | null;
      yellowCards: SecondaryPoissonStat | null;
    } | null;
    note: string;
    disclaimer?: string;
  };
  confidence: {
    percentage: number | null;
    stars?: string;
    isProbability?: boolean;
    label?: string;
    breakdown?: {
      dataAvailability: number;
      dataAvailabilityMax: number;
      historyQuality: number;
      historyQualityMax: number;
      statisticalConsistency: number;
      statisticalConsistencyMax: number;
      dataFreshness: number;
      dataFreshnessMax: number;
    };
    formula?: string;
    motto: string;
    disclaimer: string;
  };
}

interface EndpointCheckResult {
  endpoint: string;
  status: number;
  ok: boolean;
  latencyMs: number;
  message: string;
  testedAt: string;
}

function formatClientShortDate(utcDate?: string): string {
  if (!utcDate) return '--/--';
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return '--/--';
  try {
    return d.toLocaleDateString('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      day: '2-digit',
      month: '2-digit'
    });
  } catch {
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}`;
  }
}

function formatOuagaSyncClock(date: Date = new Date()): string {
  try {
    return `${date.toLocaleTimeString('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
      hour12: false
    })} GMT`;
  } catch {
    return `${date.toISOString().slice(11, 19)} GMT`;
  }
}

function computeTeamFormClient(teamId: number | string | undefined, teamName: string, finished: RealMatch[]): TeamFormSummary {
  const numericId = teamId && Number(teamId) > 0 ? Number(teamId) : null;
  const normalizedTarget = String(teamName || '').trim().toLowerCase();
  const nowMs = Date.now();
  const seen = new Set<number>();

  const relevant = finished
    .filter((m) => {
      if (!m || m.status !== 'FINISHED') return false;
      const ts = m.utcDate ? new Date(m.utcDate).getTime() : NaN;
      if (!Number.isFinite(ts) || ts > nowMs) return false;

      const ft = m.score?.fullTime;
      if (ft?.home === null || ft?.home === undefined || ft?.away === null || ft?.away === undefined) return false;
      const ftH = Number(ft.home);
      const ftA = Number(ft.away);
      if (!Number.isInteger(ftH) || ftH < 0 || !Number.isInteger(ftA) || ftA < 0) return false;

      if (m.id && seen.has(Number(m.id))) return false;

      const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
      const aId = m.awayTeam?.id && Number(m.awayTeam.id) > 0 ? Number(m.awayTeam.id) : null;
      if (hId && aId && hId === aId) return false;

      let matched = false;
      if (numericId && hId && aId) {
        matched = (hId === numericId) !== (aId === numericId);
      } else {
        const hName = String(m.homeTeam?.name || '').trim().toLowerCase();
        const aName = String(m.awayTeam?.name || '').trim().toLowerCase();
        const isH = (numericId && hId === numericId) || (normalizedTarget !== '' && hName === normalizedTarget);
        const isA = (numericId && aId === numericId) || (normalizedTarget !== '' && aName === normalizedTarget);
        matched = isH !== isA;
      }

      if (matched) {
        if (m.id) seen.add(Number(m.id));
        return true;
      }
      return false;
    })
    .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
    .slice(0, 5);

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let halfTimeMatchesCount = 0;
  let halfTimeGoalsFor = 0;
  let halfTimeGoalsAgainst = 0;
  const chars: string[] = [];
  const recentResults: string[] = [];

  for (const m of relevant) {
    const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
    const hName = String(m.homeTeam?.name || '').trim().toLowerCase();
    const isHome = (numericId && hId) ? hId === numericId : (normalizedTarget !== '' && hName === normalizedTarget);
    const gf = Number(isHome ? m.score!.fullTime!.home : m.score!.fullTime!.away);
    const ga = Number(isHome ? m.score!.fullTime!.away : m.score!.fullTime!.home);
    goalsFor += gf;
    goalsAgainst += ga;

    const ht = m.score?.halfTime;
    if (ht?.home !== null && ht?.home !== undefined && ht?.away !== null && ht?.away !== undefined) {
      const htH = Number(ht.home);
      const htA = Number(ht.away);
      if (Number.isInteger(htH) && htH >= 0 && Number.isInteger(htA) && htA >= 0) {
        halfTimeMatchesCount++;
        halfTimeGoalsFor += isHome ? htH : htA;
        halfTimeGoalsAgainst += isHome ? htA : htH;
      }
    }

    let resChar: 'V' | 'N' | 'D';
    if (gf > ga) {
      wins++;
      resChar = 'V';
    } else if (gf === ga) {
      draws++;
      resChar = 'N';
    } else {
      losses++;
      resChar = 'D';
    }
    chars.push(resChar);
    const oppName = isHome ? (m.awayTeam?.shortName || m.awayTeam?.name) : (m.homeTeam?.shortName || m.homeTeam?.name);
    recentResults.push(`${formatClientShortDate(m.utcDate)} • ${isHome ? 'Dom' : 'Ext'} vs ${oppName} : ${gf}-${ga} (${resChar})`);
  }

  const n = relevant.length;
  return {
    matchesCount: n,
    isComplete5: n === 5,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    avgGoalsFor: n > 0 ? Number((goalsFor / n).toFixed(2)) : 0,
    avgGoalsAgainst: n > 0 ? Number((goalsAgainst / n).toFixed(2)) : 0,
    halfTimeMatchesCount,
    halfTimeGoalsFor,
    halfTimeGoalsAgainst,
    formString: chars.length > 0 ? chars.join('-') : 'Indisponible',
    recentResults
  };
}

function clientFactorial(n: number): number {
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function clientPoissonPmf(k: number, lambda: number): number {
  if (!Number.isFinite(lambda) || lambda < 0 || !Number.isInteger(k) || k < 0) return 0;
  if (lambda === 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / clientFactorial(k);
}

function computeClientPoisson(lambdaHome: number, lambdaAway: number, maxGoalsOverride?: number) {
  const maxLambda = Math.max(lambdaHome, lambdaAway, 1);
  const maxGoals = maxGoalsOverride !== undefined
    ? Math.max(1, Math.floor(maxGoalsOverride))
    : Math.max(12, Math.ceil(maxLambda + 6 * Math.sqrt(maxLambda)));

  const cells: Array<{ home: number; away: number; prob: number }> = [];
  let total = 0;
  let hP = 0;
  let dP = 0;
  let aP = 0;
  for (let i = 0; i <= maxGoals; i++) {
    const pH = clientPoissonPmf(i, lambdaHome);
    for (let j = 0; j <= maxGoals; j++) {
      const p = pH * clientPoissonPmf(j, lambdaAway);
      cells.push({ home: i, away: j, prob: p });
      total += p;
      if (i > j) hP += p;
      else if (i === j) dP += p;
      else aP += p;
    }
  }
  cells.sort((a, b) => (b.prob - a.prob) || (a.home + a.away - (b.home + b.away)));

  const lambdaTotal = lambdaHome + lambdaAway;
  const poissonCdfClient = (k: number, lam: number): number => {
    let sum = 0;
    let term = Math.exp(-lam);
    sum += term;
    for (let i = 1; i <= k; i++) {
      term *= lam / i;
      sum += term;
    }
    return Math.max(0, Math.min(1, sum));
  };
  const over0_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfClient(0, lambdaTotal)));
  const over1_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfClient(1, lambdaTotal)));
  const over2_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfClient(2, lambdaTotal)));
  const over3_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfClient(3, lambdaTotal)));
  const over4_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfClient(4, lambdaTotal)));
  const bttsExact = Math.max(0, Math.min(1, (1 - Math.exp(-lambdaHome)) * (1 - Math.exp(-lambdaAway))));

  let bestRangeStart = 0;
  let bestRangeProb = -1;
  const maxR = Math.max(12, Math.ceil(lambdaTotal + 4 * Math.sqrt(Math.max(lambdaTotal, 1))));
  for (let r = 0; r <= maxR; r++) {
    const pPair = clientPoissonPmf(r, lambdaTotal) + clientPoissonPmf(r + 1, lambdaTotal);
    if (pPair > bestRangeProb) {
      bestRangeProb = pPair;
      bestRangeStart = r;
    }
  }

  const p1Raw = hP * 100;
  const pxRaw = dP * 100;
  const p2Raw = aP * 100;
  const p1 = Number(p1Raw.toFixed(1));
  const px = Number(pxRaw.toFixed(1));
  const p2 = Number(p2Raw.toFixed(1));

  return {
    maxGoalsUsed: maxGoals,
    probabilityMassCapturedPct: Number((total * 100).toFixed(4)),
    expectedTotalGoals: Number(lambdaTotal.toFixed(2)),
    mostLikelyGoalsRange: `${bestRangeStart}-${bestRangeStart + 1} buts`,
    mostLikelyGoalsRangePct: Number((Math.max(0, Math.min(1, bestRangeProb)) * 100).toFixed(1)),
    p1Raw,
    pxRaw,
    p2Raw,
    p1,
    px,
    p2,
    probabilitySumCheck: Number((p1 + px + p2).toFixed(1)),
    p1X: Number((p1Raw + pxRaw).toFixed(1)),
    pX2: Number((pxRaw + p2Raw).toFixed(1)),
    p12: Number((p1Raw + p2Raw).toFixed(1)),
    over0_5Pct: Number((over0_5Exact * 100).toFixed(1)),
    over1_5Pct: Number((over1_5Exact * 100).toFixed(1)),
    over2_5Pct: Number((over2_5Exact * 100).toFixed(1)),
    over3_5Pct: Number((over3_5Exact * 100).toFixed(1)),
    over4_5Pct: Number((over4_5Exact * 100).toFixed(1)),
    under0_5Pct: Number(((1 - over0_5Exact) * 100).toFixed(1)),
    under1_5Pct: Number(((1 - over1_5Exact) * 100).toFixed(1)),
    under2_5Pct: Number(((1 - over2_5Exact) * 100).toFixed(1)),
    under3_5Pct: Number(((1 - over3_5Exact) * 100).toFixed(1)),
    under4_5Pct: Number(((1 - over4_5Exact) * 100).toFixed(1)),
    bttsPct: Number((bttsExact * 100).toFixed(1)),
    bttsNoPct: Number((100 - Number((bttsExact * 100).toFixed(1))).toFixed(1)),
    top3Scores: cells.slice(0, 3)
  };
}

function buildAnalysisFromValidatedForms(
  matchInfo: {
    matchId: number;
    homeName: string;
    awayName: string;
    homeShort: string;
    awayShort: string;
    competition: string;
    utcDate: string;
  },
  homeForm: TeamFormSummary,
  awayForm: TeamFormSummary
): MatchAnalysis {
  const { matchId, homeName, awayName, homeShort, awayShort, competition, utcDate } = matchInfo;
  const hasComplete5History = homeForm.matchesCount === 5 && awayForm.matchesCount === 5;
  const updatedAtUtc = new Date().toISOString();

  if (homeForm.matchesCount < 2 || awayForm.matchesCount < 2) {
    return {
      matchId,
      matchName: `${homeName} vs ${awayName}`,
      competition,
      utcDate,
      source: 'football-data.org V4',
      updatedAtUtc,
      model: 'Modèle Statistique Poisson (football-data.org V4)',
      insufficientData: true,
      hasComplete5History: false,
      sampleSizes: {
        homeFinishedMatches: homeForm.matchesCount,
        awayFinishedMatches: awayForm.matchesCount
      },
      homeForm,
      awayForm,
      halfTimePrediction: {
        available: false,
        prediction: 'Données insuffisantes',
        expectedGoalsTotal: null,
        teamAverages: null,
        doubleChance: null,
        goalInFirstHalf: null,
        teamAnalysis: null,
        recentStats: null,
        probabilities: null,
        exactScores: [],
        sourceNote: 'Données officielles de première mi-temps indisponibles.'
      },
      reason: `Données insuffisantes pour cette analyse (${homeForm.matchesCount}/5 match(s) terminé(s) pour ${homeName}, ${awayForm.matchesCount}/5 pour ${awayName}). Aucune statistique ni pronostic inventé.`,
      cornersData: {
        available: false,
        note: 'Données indisponibles : corners, possession, passes et compositions non fournis par football-data.org V4 (jamais inventés).'
      },
      confidence: {
        percentage: null,
        isProbability: false,
        label: 'Données insuffisantes',
        motto: 'LA CONFIANCE RESTE',
        disclaimer: 'Données insuffisantes pour cette analyse : aucun pronostic ni indice généré.'
      }
    };
  }

  const hGfRaw = homeForm.matchesCount > 0 ? homeForm.goalsFor / homeForm.matchesCount : homeForm.avgGoalsFor;
  const hGaRaw = homeForm.matchesCount > 0 ? homeForm.goalsAgainst / homeForm.matchesCount : homeForm.avgGoalsAgainst;
  const aGfRaw = awayForm.matchesCount > 0 ? awayForm.goalsFor / awayForm.matchesCount : awayForm.avgGoalsFor;
  const aGaRaw = awayForm.matchesCount > 0 ? awayForm.goalsAgainst / awayForm.matchesCount : awayForm.avgGoalsAgainst;

  const rawPoolAvg = (hGfRaw + hGaRaw + aGfRaw + aGaRaw) / 4;
  const baselineRaw = Math.min(2.2, Math.max(0.75, rawPoolAvg > 0 ? rawPoolAvg : 1.25));
  const lambdaHomeRaw = Math.min(4.5, Math.max(0.15, baselineRaw * (hGfRaw / baselineRaw) * (aGaRaw / baselineRaw) * 1.08));
  const lambdaAwayRaw = Math.min(4.5, Math.max(0.15, baselineRaw * (aGfRaw / baselineRaw) * (hGaRaw / baselineRaw) * 0.94));

  const poisson = computeClientPoisson(lambdaHomeRaw, lambdaAwayRaw);

  const hasRealHT = (homeForm.halfTimeMatchesCount || 0) >= 2 && (awayForm.halfTimeMatchesCount || 0) >= 2;
  let lambdaHTHome: number | null = null;
  let lambdaHTAway: number | null = null;
  let halfTimePayload: NonNullable<MatchAnalysis['halfTimePrediction']>;

  if (hasRealHT) {
    const hHtForAvg = (homeForm.halfTimeGoalsFor || 0) / homeForm.halfTimeMatchesCount!;
    const hHtAgAvg = (homeForm.halfTimeGoalsAgainst || 0) / homeForm.halfTimeMatchesCount!;
    const aHtForAvg = (awayForm.halfTimeGoalsFor || 0) / awayForm.halfTimeMatchesCount!;
    const aHtAgAvg = (awayForm.halfTimeGoalsAgainst || 0) / awayForm.halfTimeMatchesCount!;
    const lambdaHTHomeRaw = Math.min(2.5, Math.max(0.1, (hHtForAvg + aHtAgAvg) / 2));
    const lambdaHTAwayRaw = Math.min(2.5, Math.max(0.1, (aHtForAvg + hHtAgAvg) / 2));
    lambdaHTHome = Number(lambdaHTHomeRaw.toFixed(4));
    lambdaHTAway = Number(lambdaHTAwayRaw.toFixed(4));

    const htPoisson = computeClientPoisson(lambdaHTHomeRaw, lambdaHTAwayRaw);
    const htUnder05Pct = Number((100 - htPoisson.over0_5Pct).toFixed(1));
    const htUnder15Pct = Number((100 - htPoisson.over1_5Pct).toFixed(1));
    let halfTimePick = `Moins de 1,5 but 1ère MT (${htUnder15Pct}%)`;
    if (htPoisson.over0_5Pct >= 70) {
      halfTimePick = `Plus de 0,5 but 1ère MT (${htPoisson.over0_5Pct}%)`;
    } else if (htPoisson.p1X >= 75 && htPoisson.p1Raw >= htPoisson.p2Raw) {
      halfTimePick = `${homeShort} ou Nul 1ère MT (${htPoisson.p1X}%)`;
    } else if (htPoisson.pX2 >= 75 && htPoisson.p2Raw > htPoisson.p1Raw) {
      halfTimePick = `Nul ou ${awayShort} 1ère MT (${htPoisson.pX2}%)`;
    }
    const buildClientHtTeamProfile = (teamName: string, matchesCount: number, avgForRaw: number, avgAgRaw: number) => {
      const avgGoalsFor = Number(avgForRaw.toFixed(2));
      const avgGoalsAgainst = Number(avgAgRaw.toFixed(2));
      const probToScorePct = Number(((1 - Math.exp(-Math.max(0, avgForRaw))) * 100).toFixed(1));
      const cleanSheetPct = Number((Math.exp(-Math.max(0, avgAgRaw)) * 100).toFixed(1));
      const summary = avgForRaw >= 0.85
        ? `Entame offensive : marque ~${probToScorePct}% des 1ères MT`
        : avgAgRaw <= 0.45
          ? `Entame solide : clean sheet estimé ~${cleanSheetPct}%`
          : `Entame équilibrée : BP ${avgGoalsFor} / BC ${avgGoalsAgainst} en 1ère MT`;
      return { teamName, matchesCount, avgGoalsFor, avgGoalsAgainst, probToScorePct, cleanSheetPct, summary };
    };
    halfTimePayload = {
      available: true,
      prediction: halfTimePick,
      expectedGoalsTotal: htPoisson.expectedTotalGoals,
      teamAverages: {
        home: {
          avgFor: Number(hHtForAvg.toFixed(2)),
          avgAgainst: Number(hHtAgAvg.toFixed(2)),
          matchesCount: homeForm.halfTimeMatchesCount!
        },
        away: {
          avgFor: Number(aHtForAvg.toFixed(2)),
          avgAgainst: Number(aHtAgAvg.toFixed(2)),
          matchesCount: awayForm.halfTimeMatchesCount!
        }
      },
      doubleChance: {
        choice1X: {
          label: `1X (${homeShort} ou Nul 1ère MT)`,
          estimatedProbability: `${htPoisson.p1X}%`,
          probabilityPct: htPoisson.p1X
        },
        choiceX2: {
          label: `X2 (Nul ou ${awayShort} 1ère MT)`,
          estimatedProbability: `${htPoisson.pX2}%`,
          probabilityPct: htPoisson.pX2
        },
        choice12: {
          label: `12 (${homeShort} ou ${awayShort} 1ère MT)`,
          estimatedProbability: `${htPoisson.p12}%`,
          probabilityPct: htPoisson.p12
        }
      },
      goalInFirstHalf: {
        yes: `${htPoisson.over0_5Pct}%`,
        no: `${htUnder05Pct}%`,
        yesPct: htPoisson.over0_5Pct,
        noPct: htUnder05Pct,
        sumCheckPct: Number((htPoisson.over0_5Pct + htUnder05Pct).toFixed(1))
      },
      teamAnalysis: {
        home: buildClientHtTeamProfile(homeName, homeForm.halfTimeMatchesCount!, hHtForAvg, hHtAgAvg),
        away: buildClientHtTeamProfile(awayName, awayForm.halfTimeMatchesCount!, aHtForAvg, aHtAgAvg)
      },
      recentStats: null,
      probabilities: {
        home: `${htPoisson.p1}%`,
        draw: `${htPoisson.px}%`,
        away: `${htPoisson.p2}%`,
        over0_5: `${htPoisson.over0_5Pct}%`,
        under0_5: `${htUnder05Pct}%`,
        over1_5: `${htPoisson.over1_5Pct}%`,
        under1_5: `${htUnder15Pct}%`,
        bttsYes: `${htPoisson.bttsPct}%`,
        bttsNo: `${htPoisson.bttsNoPct}%`,
        bttsSumCheckPct: Number((htPoisson.bttsPct + htPoisson.bttsNoPct).toFixed(1)),
        totalCheckPct: htPoisson.probabilitySumCheck
      },
      exactScores: htPoisson.top3Scores.map((s, idx) => ({
        score: `${s.home} - ${s.away}`,
        probability: `${(s.prob * 100).toFixed(2)}%`,
        rawProbability: Number((s.prob * 100).toFixed(4)),
        label: `Score 1ère MT #${idx + 1}`
      })),
      sourceNote: `Calculé uniquement sur les scores officiels de 1ère mi-temps (score.halfTime football-data.org V4 : ${homeForm.halfTimeMatchesCount}M Dom / ${awayForm.halfTimeMatchesCount}M Ext) — jamais à partir des scores finaux.`
    };
  } else {
    halfTimePayload = {
      available: false,
      prediction: 'Données insuffisantes',
      expectedGoalsTotal: null,
      teamAverages: null,
      doubleChance: null,
      goalInFirstHalf: null,
      teamAnalysis: null,
      recentStats: null,
      probabilities: null,
      exactScores: [],
      sourceNote: 'Données insuffisantes : les scores officiels de première mi-temps (score.halfTime) sont indisponibles (< 2 matchs valides par équipe). Aucune statistique fabriquée à partir des scores finaux.'
    };
  }

  const homeAttack = Math.min(96, Math.max(35, Math.round(44 + hGfRaw * 18)));
  const homeDefense = Math.min(96, Math.max(35, Math.round(92 - hGaRaw * 17)));
  const awayAttack = Math.min(96, Math.max(35, Math.round(44 + aGfRaw * 18)));
  const awayDefense = Math.min(96, Math.max(35, Math.round(92 - aGaRaw * 17)));

  // Indice de qualité des données /100 (jamais une probabilité de victoire)
  const dataAvailability = Math.round(Math.min(30, 15 + 5 + (hasRealHT ? 5 : 2) + 5));
  const historyQuality = Math.round(Math.min(30, ((homeForm.matchesCount + awayForm.matchesCount) / 10) * 30));
  const statisticalConsistency = 14;
  const ageDays = [homeForm.dataAgeDays, awayForm.dataAgeDays].filter((v): v is number => typeof v === 'number');
  const maxAge = ageDays.length > 0 ? Math.max(...ageDays) : 14;
  const dataFreshness = maxAge <= 7 ? 20 : maxAge <= 14 ? 16 : maxAge <= 30 ? 11 : maxAge <= 60 ? 6 : 2;
  const conf = Math.min(100, Math.max(0, dataAvailability + historyQuality + statisticalConsistency + dataFreshness));
  const confLabel = conf >= 80 ? 'Données très fiables' : conf >= 60 ? 'Données fiables' : conf >= 40 ? 'Données partielles' : 'Données limitées';

  return {
    matchId,
    matchName: `${homeName} vs ${awayName}`,
    competition,
    utcDate,
    source: 'football-data.org V4',
    updatedAtUtc,
    model: hasComplete5History
      ? 'Modèle Statistique Poisson (5/5 derniers matchs terminés validés)'
      : `Modèle Statistique Poisson (${homeForm.matchesCount}/5 + ${awayForm.matchesCount}/5 matchs terminés)`,
    insufficientData: false,
    hasComplete5History,
    dataCompletenessNote: hasComplete5History
      ? 'Historique complet validé : 5/5 derniers matchs terminés officiels par équipe.'
      : `Historique partiel : ${homeForm.matchesCount}/5 matchs terminés (${homeShort}) et ${awayForm.matchesCount}/5 matchs terminés (${awayShort}). Aucun match inventé.`,
    sampleSizes: {
      homeFinishedMatches: homeForm.matchesCount,
      awayFinishedMatches: awayForm.matchesCount
    },
    poissonParameters: {
      lambdaHome: Number(lambdaHomeRaw.toFixed(4)),
      lambdaAway: Number(lambdaAwayRaw.toFixed(4)),
      lambdaHomeRaw,
      lambdaAwayRaw,
      lambdaHalfTimeHome: lambdaHTHome,
      lambdaHalfTimeAway: lambdaHTAway,
      halfTimeRealDataUsed: hasRealHT,
      maxGoalsGrid: poisson.maxGoalsUsed,
      probabilityMassCapturedPct: poisson.probabilityMassCapturedPct,
      numericalTolerancePct: 0.2
    },
    homeForm,
    awayForm,
    probabilities: {
      homeWin: `${poisson.p1}%`,
      draw: `${poisson.px}%`,
      awayWin: `${poisson.p2}%`,
      totalCheckPct: poisson.probabilitySumCheck,
      numericalTolerancePct: 0.2
    },
    doubleChance: {
      choice1X: {
        label: `1X (${homeShort} ou Nul)`,
        estimatedProbability: `${poisson.p1X}%`,
        status: poisson.p1X >= 70 ? 'Conseillé' : 'Neutre'
      },
      choiceX2: {
        label: `X2 (Nul ou ${awayShort})`,
        estimatedProbability: `${poisson.pX2}%`,
        status: poisson.pX2 >= 70 ? 'Conseillé' : 'Neutre'
      },
      choice12: {
        label: `12 (${homeShort} ou ${awayShort})`,
        estimatedProbability: `${poisson.p12}%`,
        status: poisson.p12 >= 74 ? 'Conseillé' : 'Neutre'
      }
    },
    halfTimePrediction: halfTimePayload,
    tacticalRatings: {
      home: { attack: homeAttack, midfield: null, midfieldAvailable: false, defense: homeDefense },
      away: { attack: awayAttack, midfield: null, midfieldAvailable: false, defense: awayDefense },
      methodology: {
        attack: `clamp(round(44 + 18 × Moy_BP brute), 35, 96) — Dom: ${homeForm.matchesCount}M, Ext: ${awayForm.matchesCount}M`,
        defense: `clamp(round(92 - 17 × Moy_BC brute), 35, 96) — Dom: ${homeForm.matchesCount}M, Ext: ${awayForm.matchesCount}M`,
        midfield: 'Données indisponibles : football-data.org V4 ne fournit ni possession, ni passes, ni duels.'
      }
    },
    exactScoresEstimated: poisson.top3Scores.map((s, idx) => ({
      score: `${s.home} - ${s.away}`,
      probability: `${(s.prob * 100).toFixed(2)}%`,
      rawProbability: Number((s.prob * 100).toFixed(4)),
      label: idx === 0 ? 'Score Poisson #1' : idx === 1 ? 'Score Poisson #2' : 'Score Poisson #3'
    })),
    goalsEstimation: {
      over0_5: `${poisson.over0_5Pct}%`,
      under0_5: `${poisson.under0_5Pct}%`,
      over1_5: `${poisson.over1_5Pct}%`,
      under1_5: `${poisson.under1_5Pct}%`,
      over2_5: `${poisson.over2_5Pct}%`,
      under2_5: `${poisson.under2_5Pct}%`,
      over3_5: `${poisson.over3_5Pct}%`,
      under3_5: `${poisson.under3_5Pct}%`,
      over4_5: `${poisson.over4_5Pct}%`,
      under4_5: `${poisson.under4_5Pct}%`,
      bothTeamsScore: `${poisson.bttsPct}%`,
      bttsYes: `${poisson.bttsPct}%`,
      bttsNo: `${poisson.bttsNoPct}%`,
      bttsYesPct: poisson.bttsPct,
      bttsNoPct: poisson.bttsNoPct,
      bttsSumCheckPct: Number((poisson.bttsPct + poisson.bttsNoPct).toFixed(1)),
      expectedTotalGoals: poisson.expectedTotalGoals,
      mostLikelyGoalsRange: poisson.mostLikelyGoalsRange,
      mostLikelyGoalsRangePct: `${poisson.mostLikelyGoalsRangePct}%`
    },
    cornersData: {
      available: false,
      insufficientData: true,
      status: 'UNAVAILABLE',
      statusLabel: 'Données indisponibles',
      providerConfigured: false,
      recommendedSource: 'API-Football v3 (v3.football.api-sports.io)',
      reliability: 'Indisponible',
      reliabilityExplanation: 'Confiance indisponible : les statistiques de corners proviennent exclusivement du serveur (API_FOOTBALL_KEY).',
      dataDistinction: {
        official: 'Aucune statistique officielle de corners disponible côté client.',
        estimated: 'Aucune estimation calculée (zéro donnée inventée).'
      },
      firstHalfCorners: {
        available: false,
        statusLabel: 'Données insuffisantes',
        expectedTotal: null,
        note: 'Données insuffisantes : API-Football v3 ne fournit pas de ventilation officielle garantie des corners en 1ère mi-temps (jamais calculé en divisant les corners finaux par 2).'
      },
      expectedCorners: null,
      overUnderLines: [],
      requestedMarkets: [],
      note: 'Données indisponibles : football-data.org API V4 ne fournit pas les statistiques historiques de corners (aucune donnée inventée). Intégration prête côté serveur via API-Football v3 (API_FOOTBALL_KEY).'
    },
    confidence: {
      percentage: conf,
      stars: `${(conf / 20).toFixed(1)}/5`,
      isProbability: false,
      label: confLabel,
      breakdown: {
        dataAvailability,
        dataAvailabilityMax: 30,
        historyQuality,
        historyQualityMax: 30,
        statisticalConsistency,
        statisticalConsistencyMax: 20,
        dataFreshness,
        dataFreshnessMax: 20
      },
      formula: 'Disponibilité (30) + Qualité 5M (30) + Cohérence (20) + Fraîcheur (20) = Indice qualité données /100 (jamais une probabilité de victoire).',
      motto: 'LA CONFIANCE RESTE',
      disclaimer: `Indice de qualité des données (${conf}/100 — ${confLabel}), jamais une probabilité de victoire. Modèle Poisson exact (grille ${poisson.maxGoalsUsed}×${poisson.maxGoalsUsed}, masse ${poisson.probabilityMassCapturedPct}%, 1+N+2 = ${poisson.probabilitySumCheck}%).`
    }
  };
}

function buildRealAnalysisFromHistory(match: RealMatch, finishedHistory: RealMatch[]): MatchAnalysis {
  const homeName = match.homeTeam?.name || 'Équipe Domicile';
  const awayName = match.awayTeam?.name || 'Équipe Extérieur';
  const homeShort = match.homeTeam?.shortName || homeName;
  const awayShort = match.awayTeam?.shortName || awayName;
  const homeForm = computeTeamFormClient(match.homeTeam?.id, homeName, finishedHistory);
  const awayForm = computeTeamFormClient(match.awayTeam?.id, awayName, finishedHistory);
  return buildAnalysisFromValidatedForms(
    {
      matchId: match.id,
      homeName,
      awayName,
      homeShort,
      awayShort,
      competition: match.competition?.name || 'Compétition Officielle',
      utcDate: match.utcDate
    },
    homeForm,
    awayForm
  );
}

function isValidAnalysisPayload(a: any): a is MatchAnalysis {
  if (!a || typeof a !== 'object' || !a.matchId || !a.cornersData || !a.confidence) {
    return false;
  }
  if (a.insufficientData === true) {
    return typeof a.reason === 'string' && a.reason.trim().length > 0;
  }
  return Boolean(
    a.homeForm &&
      a.awayForm &&
      a.probabilities?.homeWin &&
      a.probabilities?.draw &&
      a.probabilities?.awayWin &&
      a.doubleChance?.choice1X?.estimatedProbability &&
      a.doubleChance?.choiceX2?.estimatedProbability &&
      a.tacticalRatings?.home &&
      a.tacticalRatings?.away &&
      Array.isArray(a.exactScoresEstimated) &&
      a.exactScoresEstimated.length >= 3 &&
      a.halfTimePrediction?.prediction
  );
}

function normalizeCompactRenderAnalysis(raw: any, matchFallback: RealMatch): MatchAnalysis | null {
  if (!raw || typeof raw !== 'object' || !raw.expectedGoals || !raw.probabilities) return null;

  const homeName = matchFallback.homeTeam?.name || 'Équipe Domicile';
  const awayName = matchFallback.awayTeam?.name || 'Équipe Extérieur';
  const homeShort = matchFallback.homeTeam?.shortName || homeName;
  const awayShort = matchFallback.awayTeam?.shortName || awayName;
  const competition = matchFallback.competition?.name || 'Compétition Officielle';
  const utcDate = matchFallback.utcDate || '';
  const sampleHome = Number(raw.sample?.home ?? raw.form?.home?.matches ?? 0);
  const sampleAway = Number(raw.sample?.away ?? raw.form?.away?.matches ?? 0);

  const buildCompactForm = (node: any, countFallback: number): TeamFormSummary => {
    const cnt = Number(node?.matches ?? countFallback ?? 0);
    const gf = Number(node?.goalsScored ?? 0);
    const ga = Number(node?.goalsConceded ?? 0);
    const avgGf = Number(node?.goalsScoredAverage ?? (cnt > 0 ? Number((gf / cnt).toFixed(2)) : 0));
    const avgGa = Number(node?.goalsConcededAverage ?? (cnt > 0 ? Number((ga / cnt).toFixed(2)) : 0));
    return {
      matchesCount: cnt,
      isComplete5: cnt === 5,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: gf,
      goalsAgainst: ga,
      avgGoalsFor: avgGf,
      avgGoalsAgainst: avgGa,
      halfTimeMatchesCount: 0,
      halfTimeGoalsFor: 0,
      halfTimeGoalsAgainst: 0,
      formString: cnt > 0 ? `${cnt}/5M` : 'Indisponible',
      recentResults:
        cnt > 0
          ? [`Synthèse ${cnt} dernier(s) match(s) FINISHED : ${gf} BP / ${ga} BC (moy ${avgGf.toFixed(2)} / ${avgGa.toFixed(2)})`]
          : []
    };
  };

  const homeForm = buildCompactForm(raw.form?.home, sampleHome);
  const awayForm = buildCompactForm(raw.form?.away, sampleAway);

  if (raw.available === false || homeForm.matchesCount < 2 || awayForm.matchesCount < 2) {
    return {
      matchId: Number(raw.matchId || matchFallback.id),
      matchName: `${homeName} vs ${awayName}`,
      competition,
      utcDate,
      insufficientData: true,
      hasComplete5History: false,
      dataCompletenessNote: `Historique insuffisant (${homeForm.matchesCount}/5 domicile, ${awayForm.matchesCount}/5 extérieur).`,
      reason:
        typeof raw.reason === 'string' && raw.reason.trim().length > 0
          ? raw.reason
          : `Données insuffisantes : ${homeForm.matchesCount}/5 matchs terminés pour ${homeName} et ${awayForm.matchesCount}/5 pour ${awayName}.`,
      sampleSizes: { homeFinishedMatches: homeForm.matchesCount, awayFinishedMatches: awayForm.matchesCount },
      homeForm,
      awayForm,
      cornersData: {
        available: false,
        note: 'Corners, possession et compositions non fournis par football-data.org v4 (jamais inventés).'
      },
      confidence: {
        percentage: null,
        motto: 'LA CONFIANCE RESTE',
        disclaimer: 'Données insuffisantes : aucun résultat ni statistique inventé.'
      }
    };
  }

  const p1 = Math.round(Number(raw.probabilities['1'] ?? 0));
  const px = Math.round(Number(raw.probabilities['N'] ?? 0));
  const p2 = Math.round(Number(raw.probabilities['2'] ?? 0));
  const p1X = Math.round(Number(raw.probabilities['1X'] ?? Math.min(100, p1 + px)));
  const pX2 = Math.round(Number(raw.probabilities['X2'] ?? Math.min(100, px + p2)));
  const p12 = Math.round(Number(raw.probabilities['12'] ?? Math.min(100, p1 + p2)));
  const o15 = Math.round(Number(raw.probabilities.over15 ?? 0));
  const o25 = Math.round(Number(raw.probabilities.over25 ?? 0));
  const btts = Math.round(Number(raw.probabilities.bothTeamsToScore ?? 0));

  const clampScore = (val: number, minV: number, maxV: number) => Math.max(minV, Math.min(maxV, Math.round(val)));
  const homeAttack = clampScore(44 + homeForm.avgGoalsFor * 18, 35, 96);
  const homeDefense = clampScore(92 - homeForm.avgGoalsAgainst * 17, 35, 96);
  const awayAttack = clampScore(44 + awayForm.avgGoalsFor * 18, 35, 96);
  const awayDefense = clampScore(92 - awayForm.avgGoalsAgainst * 17, 35, 96);

  const sampleCoverage = Math.min(1, (homeForm.matchesCount + awayForm.matchesCount) / 10);
  const conf = Math.min(100, Math.max(20, Math.round(25 + sampleCoverage * 55)));
  const hasComplete5History = homeForm.matchesCount === 5 && awayForm.matchesCount === 5;

  const rawExactSource = Array.isArray(raw.exactScoresTop10) && raw.exactScoresTop10.length > 0
    ? raw.exactScoresTop10
    : Array.isArray(raw.exactScoresTop5) && raw.exactScoresTop5.length > 0
      ? raw.exactScoresTop5
      : Array.isArray(raw.exactScores)
        ? raw.exactScores
        : [];
  const formatScoreItem = (s: any, idx: number, prefix: string) => {
    const rawScore = String(s?.score || '-');
    const scoreLabel = rawScore.includes('-') && !rawScore.includes(' - ') ? rawScore.replace('-', ' - ') : rawScore;
    const probVal = typeof s?.probability === 'number' ? `${s.probability.toFixed(1)}%` : String(s?.probability || '-');
    return {
      score: scoreLabel,
      probability: probVal,
      label: String(s?.label || `${prefix} #${idx + 1}`)
    };
  };
  const exactScoresTop10List: Array<{ score: string; probability: string; label: string }> = rawExactSource
    .slice(0, 10)
    .map((s: any, idx: number) => formatScoreItem(s, idx, 'Score'));
  const exactScoresTop5List = exactScoresTop10List.slice(0, 5);
  const exactScoresList = exactScoresTop10List.slice(0, 3);

  return {
    matchId: Number(raw.matchId || matchFallback.id),
    matchName: `${homeName} vs ${awayName}`,
    competition,
    utcDate,
    model: String(raw.method || 'Modèle Statistique Poisson (5 derniers matchs terminés)'),
    insufficientData: false,
    hasComplete5History,
    dataCompletenessNote: hasComplete5History
      ? 'Historique complet validé : 5/5 derniers matchs terminés officiels par équipe.'
      : `Historique partiel : ${homeForm.matchesCount}/5 matchs terminés (${homeShort}) et ${awayForm.matchesCount}/5 matchs terminés (${awayShort}). Aucun match inventé.`,
    sampleSizes: {
      homeFinishedMatches: homeForm.matchesCount,
      awayFinishedMatches: awayForm.matchesCount
    },
    poissonParameters: {
      lambdaHome: Number(raw.expectedGoals.home ?? 0),
      lambdaAway: Number(raw.expectedGoals.away ?? 0),
      lambdaHalfTimeHome: null,
      lambdaHalfTimeAway: null,
      halfTimeRealDataUsed: false
    },
    homeForm,
    awayForm,
    probabilities: {
      homeWin: `${p1}%`,
      draw: `${px}%`,
      awayWin: `${p2}%`,
      totalCheckPct: p1 + px + p2
    },
    doubleChance: {
      choice1X: {
        label: `1X (${homeShort} ou Nul)`,
        estimatedProbability: `${p1X}%`,
        status: p1X >= 70 ? 'Conseillé' : 'Neutre'
      },
      choiceX2: {
        label: `X2 (Nul ou ${awayShort})`,
        estimatedProbability: `${pX2}%`,
        status: pX2 >= 70 ? 'Conseillé' : 'Neutre'
      },
      choice12: {
        label: `12 (${homeShort} ou ${awayShort})`,
        estimatedProbability: `${p12}%`,
        status: p12 >= 74 ? 'Conseillé' : 'Neutre'
      }
    },
    halfTimePrediction: {
      available: false,
      prediction: 'Données officielles de première mi-temps indisponibles.',
      probabilities: null,
      sourceNote: String(raw.method || 'Modèle Poisson — 5 derniers matchs FINISHED')
    },
    tacticalRatings: {
      home: { attack: homeAttack, midfield: null, midfieldAvailable: false, defense: homeDefense },
      away: { attack: awayAttack, midfield: null, midfieldAvailable: false, defense: awayDefense },
      methodology: {
        attack: 'clamp(round(44 + 18 × Moy_BP), 35, 96)',
        defense: 'clamp(round(92 - 17 × Moy_BC), 35, 96)',
        midfield: 'Indisponible : football-data.org v4 ne fournit ni possession, ni passes, ni duels.'
      }
    },
    exactScoresEstimated: exactScoresList,
    exactScoresTop5: exactScoresTop5List.length > 0 ? exactScoresTop5List : undefined,
    exactScoresTop10: exactScoresTop10List.length > 0 ? exactScoresTop10List : undefined,
    goalsEstimation: {
      over1_5: `${o15}%`,
      over2_5: `${o25}%`,
      bothTeamsScore: `${btts}%`
    },
    cornersData: {
      available: false,
      note: 'Corners, possession et compositions non fournis par football-data.org v4 (jamais inventés).'
    },
    confidence: {
      percentage: conf,
      stars: `${(conf / 20).toFixed(1)}/5`,
      motto: 'LA CONFIANCE RESTE',
      disclaimer:
        typeof raw.warning === 'string' && raw.warning.trim()
          ? raw.warning
          : `Estimations statistiques, jamais des garanties. Modèle Poisson calculé sur ${homeForm.matchesCount}/5 + ${awayForm.matchesCount}/5 matchs terminés réels.`
    }
  };
}

function normalizeAnalysisApiResponse(json: any, matchFallback: RealMatch): MatchAnalysis | null {
  if (!json || typeof json !== 'object') return null;
  if (isValidAnalysisPayload(json.analysis)) {
    const a = json.analysis as MatchAnalysis;
    const hc = a.homeForm?.matchesCount ?? a.sampleSizes?.homeFinishedMatches ?? 0;
    const ac = a.awayForm?.matchesCount ?? a.sampleSizes?.awayFinishedMatches ?? 0;
    const isComplete5 = hc === 5 && ac === 5;
    return {
      ...a,
      hasComplete5History: isComplete5,
      homeForm: a.homeForm ? { ...a.homeForm, isComplete5: hc === 5 } : a.homeForm,
      awayForm: a.awayForm ? { ...a.awayForm, isComplete5: ac === 5 } : a.awayForm
    };
  }

  if (json.analysis && typeof json.analysis === 'object') {
    const compact = normalizeCompactRenderAnalysis(json.analysis, {
      ...matchFallback,
      homeTeam: json.match?.homeTeam || matchFallback.homeTeam,
      awayTeam: json.match?.awayTeam || matchFallback.awayTeam,
      competition: json.match?.competition || matchFallback.competition,
      utcDate: json.match?.utcDate || matchFallback.utcDate
    });
    if (compact) return compact;
  }

  // Format plat Render (/api/analyses/:matchId : match, history, expectedGoals, probabilities, exactScores)
  // Validation stricte des 5 derniers matchs terminés + recalcul complet Poisson (λ, 1+N+2 = 100%)
  if (!json.history?.home || !json.history?.away) {
    return null;
  }

  const mObj = json.match || {};
  const homeId = mObj.homeTeamId ?? matchFallback.homeTeam?.id;
  const awayId = mObj.awayTeamId ?? matchFallback.awayTeam?.id;
  const homeName = (typeof mObj.homeTeam === 'string' ? mObj.homeTeam : mObj.homeTeam?.name) || matchFallback.homeTeam?.name || 'Équipe Domicile';
  const awayName = (typeof mObj.awayTeam === 'string' ? mObj.awayTeam : mObj.awayTeam?.name) || matchFallback.awayTeam?.name || 'Équipe Extérieur';
  const homeShort = matchFallback.homeTeam?.shortName || homeName;
  const awayShort = matchFallback.awayTeam?.shortName || awayName;
  const competition = (typeof mObj.competition === 'string' ? mObj.competition : mObj.competition?.name) || matchFallback.competition?.name || 'Compétition Officielle';
  const utcDate = mObj.date || mObj.utcDate || matchFallback.utcDate;

  const homeMatches: RealMatch[] = Array.isArray(json.history.home.matches) ? json.history.home.matches : [];
  const awayMatches: RealMatch[] = Array.isArray(json.history.away.matches) ? json.history.away.matches : [];

  const homeForm = computeTeamFormClient(homeId, homeName, homeMatches);
  const awayForm = computeTeamFormClient(awayId, awayName, awayMatches);

  return buildAnalysisFromValidatedForms(
    {
      matchId: Number(mObj.id || matchFallback.id),
      homeName,
      awayName,
      homeShort,
      awayShort,
      competition,
      utcDate
    },
    homeForm,
    awayForm
  );
}

// Types pour les abonnements VIP
interface VipPlan {
  id: '7_DAYS' | '30_DAYS' | '90_DAYS';
  title: string;
  durationDays: number;
  priceFCFA: number;
  badge: string;
  popular?: boolean;
}

const VIP_PLANS: VipPlan[] = [
  { id: '7_DAYS', title: 'Pass 7 Jours', durationDays: 7, priceFCFA: 5000, badge: 'Découverte' },
  { id: '30_DAYS', title: 'Pass 30 Jours', durationDays: 30, priceFCFA: 15000, badge: 'Recommandé ⭐', popular: true },
  { id: '90_DAYS', title: 'Pass 90 Jours', durationDays: 90, priceFCFA: 35000, badge: 'Prestige Or' }
];

interface BetRecord {
  id: string;
  title: string;
  selection: string;
  odds: number;
  stake: number;
  status: 'PENDING' | 'WON' | 'LOST';
  date: string;
}

const RENDER_BASE_URL = 'https://drabo73-we6c.onrender.com';
const OWNER_WALLET_PHONE = '22667194768';
const OFFICIAL_RECEIVING_PHONE_DISPLAY = '+226 67 19 47 68';
const WHATSAPP_GROUP_URL = 'https://chat.whatsapp.com/LVFpcjpmY0TFownks6Ycu8?s=cl&p=a&iam=2';
const WhatsAppIcon: React.FC<{ className?: string }> = ({ className = 'w-4 h-4' }) => (
  <svg viewBox="0 0 24 24" fill="currentColor" aria-hidden="true" className={className}>
    <path d="M20.52 3.48A11.86 11.86 0 0 0 12.06 0C5.49 0 .14 5.34.14 11.91c0 2.1.55 4.15 1.59 5.95L0 24l6.33-1.66a11.9 11.9 0 0 0 5.73 1.46h.01c6.57 0 11.92-5.34 11.92-11.91 0-3.18-1.24-6.17-3.47-8.41ZM12.07 21.8h-.01a9.89 9.89 0 0 1-5.04-1.38l-.36-.21-3.75.98 1-3.66-.24-.38a9.87 9.87 0 0 1-1.52-5.24c0-5.46 4.44-9.9 9.92-9.9 2.65 0 5.14 1.03 7.01 2.9a9.83 9.83 0 0 1 2.9 7c0 5.46-4.45 9.89-9.91 9.89Zm5.44-7.41c-.3-.15-1.76-.87-2.03-.97-.27-.1-.47-.15-.67.15-.2.3-.77.97-.94 1.16-.17.2-.35.22-.64.07-.3-.15-1.26-.46-2.4-1.48-.89-.79-1.49-1.76-1.66-2.06-.17-.3-.02-.46.13-.61.13-.13.3-.35.45-.52.15-.17.2-.3.3-.5.1-.2.05-.37-.02-.52-.08-.15-.67-1.61-.92-2.21-.24-.58-.49-.5-.67-.51h-.57c-.2 0-.52.07-.79.37-.27.3-1.04 1.02-1.04 2.48s1.07 2.88 1.21 3.07c.15.2 2.1 3.2 5.08 4.49.71.31 1.26.49 1.69.63.71.22 1.36.19 1.87.12.57-.09 1.76-.72 2.01-1.41.25-.7.25-1.29.17-1.41-.07-.13-.27-.2-.57-.35Z" />
  </svg>
);
const ALLOWED_CLIENT_PROOF_DATA_URL = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const isSafeProofImageDataUrl = (value?: unknown): value is string =>
  typeof value === 'string' && value.length <= 850_000 && ALLOWED_CLIENT_PROOF_DATA_URL.test(value);
const formatPaymentMethodLabel = (method?: string): string => {
  const m = String(method || '').toUpperCase();
  if (m === 'WAVE') return 'Wave';
  if (m === 'MOOV_MONEY') return 'Moov Money';
  return 'Orange Money';
};
const generateClientPaymentRef = (method: 'ORANGE_MONEY' | 'WAVE'): string => {
  const prefix = method === 'WAVE' ? 'WV' : 'OM';
  let dateCompact = '';
  try {
    dateCompact = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Ouagadougou',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).format(new Date()).replace(/-/g, '');
  } catch {
    dateCompact = new Date().toISOString().slice(0, 10).replace(/-/g, '');
  }
  const bytes = new Uint8Array(2);
  if (typeof window !== 'undefined' && window.crypto?.getRandomValues) {
    window.crypto.getRandomValues(bytes);
  } else {
    bytes[0] = Math.floor(Math.random() * 256);
    bytes[1] = Math.floor(Math.random() * 256);
  }
  const hex = Array.from(bytes).map(b => b.toString(16).padStart(2, '0')).join('').toUpperCase();
  return `D73-${prefix}-${dateCompact}-${hex}`;
};
const OWNER_ADMIN_ALIASES = [
  'draboaron56@gmail.com',
  'drabo aron',
  'aron drabo',
  'aron73',
  'aron 73',
  'drabo73',
  'drabo 73',
  'drabo aron / aron73',
  '22667194768',
  '67194768'
];
const isOwnerIdentifier = (value: string) => {
  const normalized = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
  if (OWNER_ADMIN_ALIASES.includes(normalized)) return true;
  const compact = normalized.replace(/[^a-z0-9]/g, '');
  return ['draboaron56gmailcom', 'draboaron', 'arondrabo', 'aron73', 'drabo73', '22667194768', '67194768', 'draboaronaron73'].includes(compact);
};
const isReservedOwnerInput = (value: string) => {
  if (isOwnerIdentifier(value)) return true;
  const compact = value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return ['draboaron56gmailcom', 'draboaron', 'arondrabo', 'aron73', 'drabo73', '22667194768', '67194768'].some(t => compact.includes(t));
};
const IS_HOSTED_ON_RENDER = typeof window !== 'undefined' && (window.location.hostname === 'drabo73-we6c.onrender.com' || window.location.hostname.endsWith('.onrender.com'));
const BANKROLL_STORAGE_KEY = 'drabo73_bankroll_bets_v4';
const SETTINGS_STORAGE_KEY = 'drabo73_app_settings_v4';

interface AppSettings {
  apiTarget: 'local' | 'render';
  renderServerUrl: string;
  initialBankroll: number;
  defaultStake: number;
  currency: '€' | 'FCFA';
  defaultMatchFilter: 'ALL' | 'LIVE' | 'UPCOMING' | 'FINISHED';
  autoRefreshEnabled: boolean;
}

const DEFAULT_APP_SETTINGS: AppSettings = {
  apiTarget: 'render',
  renderServerUrl: RENDER_BASE_URL,
  initialBankroll: 50000,
  defaultStake: 2000,
  currency: 'FCFA',
  defaultMatchFilter: 'ALL',
  autoRefreshEnabled: true
};

function sanitizeServerUrl(raw: string): string {
  const trimmed = String(raw || '').trim().replace(/\/+$/, '');
  if (!trimmed) return RENDER_BASE_URL;
  try {
    const u = new URL(trimmed);
    if (u.protocol === 'https:' || (u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1'))) {
      return `${u.protocol}//${u.host}${u.pathname === '/' ? '' : u.pathname}`;
    }
  } catch {}
  return RENDER_BASE_URL;
}

function loadPersistedSettings(): AppSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_STORAGE_KEY);
    if (!raw) return DEFAULT_APP_SETTINGS;
    const parsed = JSON.parse(raw);
    return {
      apiTarget: 'render',
      renderServerUrl: sanitizeServerUrl(parsed?.renderServerUrl || RENDER_BASE_URL),
      initialBankroll: Number.isFinite(Number(parsed?.initialBankroll)) && Number(parsed?.initialBankroll) >= 0 ? Number(parsed.initialBankroll) : 50000,
      defaultStake: Number.isFinite(Number(parsed?.defaultStake)) && Number(parsed?.defaultStake) > 0 ? Number(parsed.defaultStake) : 2000,
      currency: parsed?.currency === '€' ? '€' : 'FCFA',
      defaultMatchFilter: ['ALL', 'LIVE', 'UPCOMING', 'FINISHED'].includes(parsed?.defaultMatchFilter) ? parsed.defaultMatchFilter : 'ALL',
      autoRefreshEnabled: typeof parsed?.autoRefreshEnabled === 'boolean' ? parsed.autoRefreshEnabled : true
    };
  } catch {
    return DEFAULT_APP_SETTINGS;
  }
}

async function fetchWithTimeout(url: string, init: RequestInit = {}, timeoutMs = 55000): Promise<Response> {
  const controller = new AbortController();
  const timer = window.setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, { ...init, signal: controller.signal });
  } catch (err: any) {
    if (err?.name === 'AbortError') {
      throw new Error(`Délai d'attente dépassé (${Math.round(timeoutMs / 1000)}s) lors de la connexion au serveur`);
    }
    const rawMsg = String(err?.message || err || '');
    if (/failed to fetch|fetch failed|networkerror|load failed/i.test(rawMsg)) {
      throw new Error(`Connexion réseau/CORS interrompue (${rawMsg}) sur ${url.split('?')[0]}`);
    }
    throw err;
  } finally {
    window.clearTimeout(timer);
  }
}

async function wakeUpRenderServer(base: string, timeoutMs = 45000): Promise<boolean> {
  try {
    const res = await fetchWithTimeout(
      `${base}/api/health`,
      { headers: { Accept: 'application/json' }, cache: 'no-store' },
      timeoutMs
    );
    return res.ok;
  } catch {
    return false;
  }
}

async function fetchWithRetry(
  url: string,
  init: RequestInit = {},
  timeoutMs = 45000,
  retryDelayMs = 1200,
  maxAttempts = 2,
  onRetry?: (attempt: number, maxAttempts: number, reason: string) => void
): Promise<Response> {
  let lastError: any = null;
  for (let attempt = 1; attempt <= maxAttempts; attempt++) {
    try {
      const res = await fetchWithTimeout(url, init, attempt === 1 ? timeoutMs : Math.min(60000, timeoutMs + 10000));
      const isTransientStatus = res.status === 500 || res.status === 502 || res.status === 503 || res.status === 504;
      if (isTransientStatus && attempt < maxAttempts) {
        onRetry?.(attempt + 1, maxAttempts, `HTTP ${res.status}`);
        await new Promise((r) => window.setTimeout(r, retryDelayMs * attempt));
        continue;
      }
      return res;
    } catch (err: any) {
      lastError = err;
      const msg = String(err?.message || '');
      const isRetryable =
        /Délai d'attente dépassé|Connexion réseau|CORS|fetch failed|NetworkError|Load failed/i.test(msg) ||
        err?.name === 'AbortError' ||
        err?.name === 'TypeError';
      if (!isRetryable || attempt >= maxAttempts) {
        throw err;
      }
      onRetry?.(attempt + 1, maxAttempts, msg || 'timeout');
      await new Promise((r) => window.setTimeout(r, retryDelayMs * attempt));
    }
  }
  throw lastError || new Error('Échec de connexion après plusieurs tentatives');
}

async function safeParseApiJsonResponse(
  res: Response,
  endpointLabel: string
): Promise<{ ok: true; data: any } | { ok: false; isHtml: boolean; isEmpty: boolean; errorMessage: string }> {
  const contentType = res.headers.get('content-type') || '';
  const rawText = await res.text().catch(() => '');
  const trimmed = rawText.trim();
  const looksLikeHtml =
    /text\/html|application\/xhtml/i.test(contentType) ||
    /^<\s*(?:!doctype\b|html\b|head\b|body\b|title\b|h1\b|div\b|p\b|script\b)/i.test(trimmed);

  if (!trimmed) {
    return {
      ok: false,
      isHtml: false,
      isEmpty: true,
      errorMessage: `Réponse vide reçue de ${endpointLabel} (HTTP ${res.status}).`
    };
  }
  if (looksLikeHtml) {
    return {
      ok: false,
      isHtml: true,
      isEmpty: false,
      errorMessage: `Réponse HTML reçue de ${endpointLabel} au lieu de JSON (HTTP ${res.status} — serveur Render en redémarrage ou route backend absente).`
    };
  }
  try {
    const parsed = JSON.parse(trimmed);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        isHtml: false,
        isEmpty: false,
        errorMessage: `Format JSON inattendu reçu de ${endpointLabel} (HTTP ${res.status}).`
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      isHtml: false,
      isEmpty: false,
      errorMessage: `Réponse JSON invalide ou corrompue reçue de ${endpointLabel} (HTTP ${res.status}).`
    };
  }
}

function formatMatchDateTime(utcDate?: string): string {
  if (!utcDate) return '--/-- • --:--';
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return String(utcDate);
  try {
    return d.toLocaleString('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      day: '2-digit',
      month: '2-digit',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch {
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    const hh = String(d.getUTCHours()).padStart(2, '0');
    const min = String(d.getUTCMinutes()).padStart(2, '0');
    return `${dd}/${mm} ${hh}:${min}`;
  }
}

function getOuagaDateKey(utcDate?: string): string {
  if (!utcDate) return '';
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return '';
  try {
    const parts = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Ouagadougou',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    }).formatToParts(d);
    const y = parts.find(p => p.type === 'year')?.value;
    const m = parts.find(p => p.type === 'month')?.value;
    const day = parts.find(p => p.type === 'day')?.value;
    if (y && m && day) return `${y}-${m}-${day}`;
  } catch {}
  return d.toISOString().slice(0, 10);
}

function getMatchOuagaDateKey(m: { ouagaDateKey?: string; utcDate?: string }): string {
  if (m?.ouagaDateKey && /^\d{4}-\d{2}-\d{2}$/.test(m.ouagaDateKey)) {
    return m.ouagaDateKey;
  }
  return getOuagaDateKey(m?.utcDate);
}

function getTodayOuagaDateKey(): string {
  return getOuagaDateKey(new Date().toISOString());
}

function addDaysToDateKey(dateKey: string, deltaDays: number): string {
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, (d || 1) + deltaDays));
  return dt.toISOString().slice(0, 10);
}

function formatOuagaTime(utcDate?: string): string {
  if (!utcDate) return '--:--';
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return '--:--';
  try {
    return d.toLocaleTimeString('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch {
    return d.toISOString().slice(11, 16);
  }
}

function formatDateChipDisplay(dateKey: string, todayKey: string): { top: string; bottom: string } {
  if (dateKey === todayKey) {
    return { top: 'AUJ', bottom: `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}` };
  }
  if (dateKey === addDaysToDateKey(todayKey, 1)) {
    return { top: 'DEM', bottom: `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}` };
  }
  if (dateKey === addDaysToDateKey(todayKey, -1)) {
    return { top: 'HIER', bottom: `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}` };
  }
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const days = ['DIM', 'LUN', 'MAR', 'MER', 'JEU', 'VEN', 'SAM'];
  return {
    top: days[dt.getUTCDay()] || 'JOUR',
    bottom: `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`
  };
}

function formatDateSectionHeader(dateKey: string, todayKey: string): string {
  const shortDate = `${dateKey.slice(8, 10)}/${dateKey.slice(5, 7)}`;
  if (dateKey === todayKey) return `AUJOURD'HUI • ${shortDate}`;
  if (dateKey === addDaysToDateKey(todayKey, 1)) return `DEMAIN • ${shortDate}`;
  if (dateKey === addDaysToDateKey(todayKey, -1)) return `HIER • ${shortDate}`;
  const [y, m, d] = dateKey.split('-').map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  const fullDays = ['DIMANCHE', 'LUNDI', 'MARDI', 'MERCREDI', 'JEUDI', 'VENDREDI', 'SAMEDI'];
  return `${fullDays[dt.getUTCDay()] || 'JOUR'} • ${shortDate}`;
}

interface LeagueGroupEntry {
  name: string;
  emblem?: string;
  code?: string;
  items: RealMatch[];
}

interface DateGroupEntry {
  dateKey: string;
  label: string;
  totalCount: number;
  leagues: LeagueGroupEntry[];
}

function groupMatchesByDateAndLeague(items: RealMatch[], todayKey: string): DateGroupEntry[] {
  const byDate = new Map<string, RealMatch[]>();
  for (const m of items) {
    const dk = getMatchOuagaDateKey(m) || todayKey;
    const list = byDate.get(dk);
    if (list) list.push(m);
    else byDate.set(dk, [m]);
  }
  const allKeys = Array.from(byDate.keys());
  const futureOrToday = allKeys.filter((k) => k >= todayKey).sort((a, b) => a.localeCompare(b));
  const past = allKeys.filter((k) => k < todayKey).sort((a, b) => b.localeCompare(a));
  const orderedKeys = [...futureOrToday, ...past];

  return orderedKeys.map((dk) => {
    const dayMatches = (byDate.get(dk) || []).slice().sort((a, b) => {
      const ta = new Date(a.utcDate).getTime();
      const tb = new Date(b.utcDate).getTime();
      return ta - tb;
    });
    const leagueMap = new Map<string, LeagueGroupEntry>();
    for (const m of dayMatches) {
      const key = m.competition?.name || 'Compétition Officielle';
      const existing = leagueMap.get(key);
      if (existing) existing.items.push(m);
      else {
        leagueMap.set(key, {
          name: key,
          emblem: m.competition?.emblem,
          code: m.competition?.code,
          items: [m]
        });
      }
    }
    const leagues = Array.from(leagueMap.values()).sort(
      (a, b) => getCompetitionPriority(a.code, a.name) - getCompetitionPriority(b.code, b.name)
    );
    return {
      dateKey: dk,
      label: formatDateSectionHeader(dk, todayKey),
      totalCount: dayMatches.length,
      leagues
    };
  });
}

function getCompetitionPriority(code?: string, name?: string): number {
  const c = String(code || '').toUpperCase();
  const n = String(name || '').toLowerCase();
  if (c === 'CL' || n.includes('champions league')) return 1;
  if (c === 'PL' || n.includes('premier league')) return 2;
  if (c === 'PD' || n.includes('laliga') || n.includes('primera')) return 3;
  if (c === 'SA' || n.includes('serie a')) return 4;
  if (c === 'BL1' || n.includes('bundesliga')) return 5;
  if (c === 'BF1' || n.includes('burkina') || n.includes('fasofoot')) return 8;
  if (c === 'FL1' || n.includes('ligue 1')) return 6;
  if (c === 'ELC' || n.includes('championship')) return 7;
  if (c === 'EC' || c === 'WC') return 0;
  return 20;
}

const WORLD_CONTINENTS_UI = [
  'Europe',
  'Afrique',
  'Asie',
  'Amérique du Nord',
  'Amérique du Sud',
  'Océanie',
  'International'
] as const;

const WORLD_CONTINENT_SHORT_LABEL: Record<string, string> = {
  Europe: 'Europe',
  Afrique: 'Afrique',
  Asie: 'Asie',
  'Amérique du Nord': 'Amér. Nord',
  'Amérique du Sud': 'Amér. Sud',
  Océanie: 'Océanie',
  International: 'Inter.'
};

function getClientMatchGeo(m: RealMatch): { continent: string; country: string; compCode: string; compName: string } {
  const compCode = String(m.competition?.code || '').trim().toUpperCase();
  const compName = String(m.competition?.name || compCode || 'Compétition').trim();
  const rawCountry = String(m.country || m.area?.name || '').trim();
  if (m.continent && WORLD_CONTINENTS_UI.includes(m.continent as any)) {
    return { continent: m.continent, country: rawCountry || m.continent, compCode, compName };
  }
  const norm = `${rawCountry} ${m.area?.code || ''} ${compName}`.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
  let continent = 'International';
  if (['WC', 'CWC', 'OLY'].includes(compCode)) continent = 'International';
  else if (['CL', 'EL', 'ECL', 'EC', 'UNL', 'PL', 'PD', 'SA', 'BL1', 'FL1', 'PPL', 'DED', 'ELC'].includes(compCode)) continent = 'Europe';
  else if (['BSA', 'BSB', 'CLI', 'CS', 'CA'].includes(compCode)) continent = 'Amérique du Sud';
  else if (['BF1', 'AFCON', 'CAFCL'].includes(compCode) || /burkina|africa|afrique|caf|egypt|morocco|tunisia|algeria|senegal|ivory|cote d'ivoire|nigeria|ghana|cameroon|south africa|mali/.test(norm)) continent = 'Afrique';
  else if (/asia|asie|afc|japan|korea|saudi|china|qatar|iran|iraq|india|thailand|indonesia|vietnam/.test(norm)) continent = 'Asie';
  else if (/concacaf|mls|north america|central america|caribbean|usa|united states|mexico|canada|costa rica|panama|jamaica/.test(norm)) continent = 'Amérique du Nord';
  else if (/oceania|ofc|australia|new zealand|fiji/.test(norm)) continent = 'Océanie';
  else if (/south america|conmebol|brazil|argentina|uruguay|colombia|chile|peru|ecuador|paraguay|bolivia|venezuela|libertadores|brasileir/.test(norm)) continent = 'Amérique du Sud';
  else if (/europe|uefa|england|france|spain|italy|germany|portugal|netherlands|belgium|scotland|turkey|greece|poland|austria|switzerland|denmark|sweden|norway|croatia|serbia|czech|ukraine/.test(norm)) continent = 'Europe';
  return { continent, country: rawCountry || (continent === 'International' ? 'International' : continent), compCode, compName };
}

function ClubCrest({
  name,
  tla,
  crest,
  size = 'md'
}: {
  name: string;
  tla?: string;
  crest?: string;
  size?: 'sm' | 'md';
}) {
  const [failed, setFailed] = useState(false);
  const initials = (tla || name || 'FC')
    .replace(/[^A-Za-z0-9]/g, '')
    .slice(0, 3)
    .toUpperCase() || 'FC';
  const dim = size === 'sm' ? 'w-7 h-7 text-[9px]' : 'w-9 h-9 text-[10px]';

  if (crest && !failed) {
    return (
      <div className={`${dim} rounded-full bg-[#0d0d12] border border-[#d4af37]/35 p-1 flex items-center justify-center shrink-0 overflow-hidden`}>
        <img
          src={crest}
          alt={name}
          referrerPolicy="no-referrer"
          loading="lazy"
          onError={() => setFailed(true)}
          className="w-full h-full object-contain"
        />
      </div>
    );
  }
  return (
    <div className={`${dim} rounded-full bg-[#1b170e] border border-[#d4af37]/50 flex items-center justify-center shrink-0 font-black text-[#f5d77f] tracking-tight`}>
      {initials}
    </div>
  );
}

function LeagueEmblem({ name, emblem }: { name: string; emblem?: string }) {
  const [failed, setFailed] = useState(false);
  if (emblem && !failed) {
    return (
      <img
        src={emblem}
        alt={name}
        referrerPolicy="no-referrer"
        loading="lazy"
        onError={() => setFailed(true)}
        className="w-4 h-4 rounded-sm object-contain bg-white/90 p-0.5 shrink-0"
      />
    );
  }
  return <Trophy className="w-3.5 h-3.5 text-[#d4af37] shrink-0" />;
}

function getMatchStatusMeta(status?: string): {
  label: string;
  group: 'LIVE' | 'UPCOMING' | 'FINISHED' | 'OTHER';
  badgeClass: string;
} {
  const s = String(status || '').toUpperCase();
  if (s === 'IN_PLAY' || s === 'LIVE' || s === 'PAUSED' || s === 'HALFTIME') {
    return {
      label: s === 'PAUSED' || s === 'HALFTIME' ? 'Mi-temps (Direct)' : 'En direct',
      group: 'LIVE',
      badgeClass: 'bg-red-500/20 text-red-300 border border-red-500/40'
    };
  }
  if (s === 'TIMED' || s === 'SCHEDULED') {
    return {
      label: 'À venir',
      group: 'UPCOMING',
      badgeClass: 'bg-[#d4af37]/20 text-[#f5d77f] border border-[#d4af37]/40'
    };
  }
  if (s === 'FINISHED') {
    return {
      label: 'Terminé',
      group: 'FINISHED',
      badgeClass: 'bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/30'
    };
  }
  return {
    label: s === 'POSTPONED' ? 'Reporté' : s === 'SUSPENDED' ? 'Suspendu' : s === 'CANCELLED' ? 'Annulé' : (s || 'Inconnu'),
    group: 'OTHER',
    badgeClass: 'bg-amber-900/30 text-amber-300 border border-amber-500/30'
  };
}

export default function App() {
  // Navigation principale de l'espace de travail (avec support des routes SPA)
  const [activeWorkspaceTab, setActiveWorkspaceTab] = useState<'simulator' | 'fifa_esports' | 'team_intel' | 'exact_scores' | 'render_diagnostic' | 'code' | 'github_render' | 'apk_guide'>(() => {
    const p = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/';
    if (p.startsWith('/fifa')) return 'fifa_esports';
    if (p.startsWith('/renseignements')) return 'team_intel';
    if (p.startsWith('/scores-exacts')) return 'exact_scores';
    if (p.startsWith('/diagnostic')) return 'render_diagnostic';
    if (p.startsWith('/code')) return 'code';
    if (p.startsWith('/deploy')) return 'github_render';
    if (p.startsWith('/apk')) return 'apk_guide';
    return 'simulator';
  });
  const [teamIntelSeed, setTeamIntelSeed] = useState<{
    matchId?: number | null;
    homeTeam?: { id?: number | null; name: string } | null;
    awayTeam?: { id?: number | null; name: string } | null;
    competitionCode?: string | null;
  } | null>(null);

  const [githubHeaderState, setGithubHeaderState] = useState<{ connected: boolean; login: string | null }>({
    connected: false,
    login: null,
  });
  const handleGithubStatusChange = React.useCallback((connected: boolean, login?: string | null) => {
    setGithubHeaderState((prev) =>
      prev.connected === connected && prev.login === (login ?? null)
        ? prev
        : { connected, login: login ?? null }
    );
  }, []);
  useEffect(() => {
    fetch('/api/auth/status', { credentials: 'include' })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j && typeof j.connected === 'boolean') {
          handleGithubStatusChange(j.connected, j.user?.login ?? null);
        }
      })
      .catch(() => undefined);
  }, [handleGithubStatusChange]);

  // Écran du smartphone DRABO73 (9 fonctionnalités complètes + routage SPA direct)
  const [phoneScreen, setPhoneScreen] = useState<'home' | 'matches' | 'analyses' | 'pronos' | 'history' | 'bankroll' | 'vip' | 'settings' | 'support' | 'lab'>(() => {
    const p = typeof window !== 'undefined' ? window.location.pathname.toLowerCase() : '/';
    if (p.startsWith('/lab') || p.startsWith('/laboratoire')) return 'lab';
    if (p.startsWith('/matches') || p.startsWith('/matchs')) return 'matches';
    if (p.startsWith('/analyses')) return 'analyses';
    if (p.startsWith('/pronos')) return 'pronos';
    if (p.startsWith('/history') || p.startsWith('/historique')) return 'history';
    if (p.startsWith('/bankroll')) return 'bankroll';
    if (p.startsWith('/vip')) return 'vip';
    if (p.startsWith('/settings') || p.startsWith('/parametres')) return 'settings';
    if (p.startsWith('/support') || p.startsWith('/contact')) return 'support';
    return 'home';
  });

  // Statut VIP & Propriétaire Administrateur (vérifié uniquement par le serveur via jeton Bearer en mémoire React)
  const [ownerToken, setOwnerToken] = useState<string | null>(null);
  const [isOwnerAdmin, setIsOwnerAdmin] = useState<boolean>(false);
  const [ownerIdentifierInput, setOwnerIdentifierInput] = useState<string>('ARON73');
  const [ownerPasscodeInput, setOwnerPasscodeInput] = useState<string>('');
  const [ownerAuthLoading, setOwnerAuthLoading] = useState<boolean>(false);
  const [ownerAuthError, setOwnerAuthError] = useState<string | null>(null);
  const [ownerAuthMeta, setOwnerAuthMeta] = useState<{ ownerPasscodeConfigured: boolean; ownerSetupRequired: boolean; ownerAuthMode?: string } | null>(null);
  const ownerPasscodeInputRef = useRef<HTMLInputElement | null>(null);
  const ownerAuthBaseRef = useRef<string | null>(null);
  const [serverCoupons, setServerCoupons] = useState<{
    securite: any[];
    duo: any[];
    trio: any[];
    corners?: any[];
    cornersVip?: any;
    paymentBypassed?: boolean;
    couponEngineVersion?: string;
    maxMatchesPerAutoCoupon?: number;
    couponMeta?: any;
    marketReliability?: Record<string, any>;
    rejectedSummary?: any;
    backtestSource?: any;
    performanceSummary?: any;
  } | null>(null);
  const [isSettlingCoupons, setIsSettlingCoupons] = useState<boolean>(false);
  const [settleCouponsNotice, setSettleCouponsNotice] = useState<string | null>(null);
  const [isVip, setIsVip] = useState<boolean>(() => {
    try {
      return localStorage.getItem('drabo73_is_vip') === 'true';
    } catch {
      return false;
    }
  });
  const [activeVipCode, setActiveVipCode] = useState<string | null>(() => {
    try {
      return localStorage.getItem('drabo73_vip_code');
    } catch {
      return null;
    }
  });
  const hasVipAccess = isOwnerAdmin || isVip;
  const [vipCodeInput, setVipCodeInput] = useState<string>('');
  const [vipCodeError, setVipCodeError] = useState<string | null>(null);
  const [vipSuccessNotice, setVipSuccessNotice] = useState<string | null>(null);
  const initialSettings = useMemo(() => loadPersistedSettings(), []);
  const [adminSubscriptions, setAdminSubscriptions] = useState<any[]>([]);
  const [adminSubFilter, setAdminSubFilter] = useState<'ALL' | 'PENDING_VALIDATION' | 'APPROVED' | 'REJECTED'>('ALL');
  const [adminVipUsers, setAdminVipUsers] = useState<any[]>([]);
  const [isLoadingAdminSubs, setIsLoadingAdminSubs] = useState<boolean>(false);
  const [adminActionMessage, setAdminActionMessage] = useState<string | null>(null);
  const [newVipUserName, setNewVipUserName] = useState<string>('');
  const [newVipUserPhone, setNewVipUserPhone] = useState<string>('');
  const [newVipUserPlan, setNewVipUserPlan] = useState<'7_DAYS' | '30_DAYS' | '90_DAYS' | 'CUSTOM'>('30_DAYS');
  const [newVipUserCustomDays, setNewVipUserCustomDays] = useState<string>('30');
  const [newVipUserCode, setNewVipUserCode] = useState<string>('');
  const [copiedVipCode, setCopiedVipCode] = useState<string | null>(null);

  // Données des matchs réels et historique officiel (Zéro Démo)
  const [matches, setMatches] = useState<RealMatch[]>([]);
  const [historyMatches, setHistoryMatches] = useState<RealMatch[]>([]);
  const [analyses, setAnalyses] = useState<MatchAnalysis[]>([]);
  const [selectedAnalysisMatchId, setSelectedAnalysisMatchId] = useState<number | null>(null);
  const [selectedAnalysis, setSelectedAnalysis] = useState<MatchAnalysis | null>(null);
  const [handicapSide, setHandicapSide] = useState<'home' | 'away'>('home');
  const [isLoadingSelectedAnalysis, setIsLoadingSelectedAnalysis] = useState<boolean>(false);
  const [selectedAnalysisError, setSelectedAnalysisError] = useState<string | null>(null);
  const [reliabilityFilter, setReliabilityFilter] = useState<'ALL' | 'HAUTE' | 'MODEREE' | 'LIMITEE'>('ALL');
  const [analysisTabMode, setAnalysisTabMode] = useState<'ALL' | 'POISSON' | 'CUSTOM' | 'SCREENSHOT' | 'CORNERS'>('ALL');
  const [cornersDiagLoading, setCornersDiagLoading] = useState<boolean>(false);
  const [cornersDiagResult, setCornersDiagResult] = useState<{
    connected: boolean;
    configured: boolean;
    errorCode?: string | null;
    error?: string | null;
    message?: string | null;
    checkedAtUtc?: string | null;
  } | null>(null);
  const latestAnalysisRequestRef = useRef<number>(0);
  const ANALYSIS_CACHE_STORAGE_KEY = 'drabo73_analysis_cache_v1';
  const ANALYSIS_CACHE_TTL_MS = 20 * 60 * 1000;
  const clientAnalysisCacheRef = useRef<Map<number, { timestamp: number; analysis: MatchAnalysis; rateLimitNote?: string | null }>>(
    (() => {
      const m = new Map<number, { timestamp: number; analysis: MatchAnalysis; rateLimitNote?: string | null }>();
      try {
        const raw = typeof window !== 'undefined' ? window.localStorage.getItem('drabo73_analysis_cache_v1') : null;
        if (raw) {
          const parsed = JSON.parse(raw);
          const now = Date.now();
          if (parsed && typeof parsed === 'object') {
            for (const [k, v] of Object.entries(parsed)) {
              const id = Number(k);
              const entry = v as any;
              if (Number.isFinite(id) && id > 0 && entry?.analysis && typeof entry.timestamp === 'number' && now - entry.timestamp < 20 * 60 * 1000) {
                m.set(id, { timestamp: entry.timestamp, analysis: entry.analysis, rateLimitNote: entry.rateLimitNote || null });
              }
            }
          }
        }
      } catch {
        // Ignore storage errors safely
      }
      return m;
    })()
  );
  const persistAnalysisCacheEntry = (matchId: number, entry: { timestamp: number; analysis: MatchAnalysis; rateLimitNote?: string | null }) => {
    clientAnalysisCacheRef.current.set(matchId, entry);
    try {
      const entries = Array.from(clientAnalysisCacheRef.current.entries())
        .sort((a, b) => b[1].timestamp - a[1].timestamp)
        .slice(0, 120);
      clientAnalysisCacheRef.current = new Map(entries);
      const obj: Record<string, any> = {};
      for (const [id, val] of entries) {
        obj[String(id)] = val;
      }
      window.localStorage.setItem(ANALYSIS_CACHE_STORAGE_KEY, JSON.stringify(obj));
    } catch {
      // Quota exceeded or disabled storage — keep in-memory cache
    }
  };
  const clearAnalysisCache = () => {
    clientAnalysisCacheRef.current.clear();
    try {
      window.localStorage.removeItem(ANALYSIS_CACHE_STORAGE_KEY);
    } catch {
      // Ignore storage errors safely
    }
  };
  const inFlightAnalysisPromiseRef = useRef<Map<number, Promise<void>>>(new Map());
  const inFlightMatchesLoadRef = useRef<Promise<void> | null>(null);
  const matchesLoadGenRef = useRef<number>(0);
  const rateLimitCooldownUntilRef = useRef<number>(0);
  const [rateLimitCooldownUntil, setRateLimitCooldownUntil] = useState<number>(0);
  const [cooldownSecondsLeft, setCooldownSecondsLeft] = useState<number>(0);
  const [isLoadingMatches, setIsLoadingMatches] = useState<boolean>(false);
  const [matchesError, setMatchesError] = useState<string | null>(null);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [matchesSource, setMatchesSource] = useState<string>('attente');
  const [burkinaStatus, setBurkinaStatus] = useState<{
    available: boolean;
    statusLabel: string;
    errorCode?: string | null;
    message?: string;
    count: number;
  } | null>(null);
  const [matchStatusFilter, setMatchStatusFilter] = useState<'ALL' | 'LIVE' | 'UPCOMING' | 'FINISHED'>(initialSettings.defaultMatchFilter);
  const [showPhoneMenu, setShowPhoneMenu] = useState<boolean>(false);
  const [selectedDateFilter, setSelectedDateFilter] = useState<string>('ALL');
  const [selectedContinentFilter, setSelectedContinentFilter] = useState<string>('ALL');
  const [selectedCountryFilter, setSelectedCountryFilter] = useState<string>('ALL');
  const [selectedCompetitionFilter, setSelectedCompetitionFilter] = useState<string>('ALL');
  const [worldCompetitionsCatalog, setWorldCompetitionsCatalog] = useState<{
    totalAccessible: number;
    competitions: Array<{ code: string; name: string; country: string; continent: string; plan?: string | null }>;
    continentCoverage: Array<{ continent: string; competitionsCount: number; matchesCount: number; accessible: boolean }>;
    disclaimer?: string;
  } | null>(null);
  const [competitionsLoadState, setCompetitionsLoadState] = useState<'loading' | 'ok' | 'error'>('loading');
  const [renderWakeMessage, setRenderWakeMessage] = useState<string | null>(null);
  const [serverTodayOuagaKey, setServerTodayOuagaKey] = useState<string>(() => getTodayOuagaDateKey());
  const hasManualDateFilterRef = useRef<boolean>(false);
  const selectDateTab = (val: string) => {
    hasManualDateFilterRef.current = true;
    setSelectedDateFilter(val);
    if (val !== 'ALL') {
      const currentToday = serverTodayOuagaKey || getTodayOuagaDateKey();
      if (val > currentToday && matchStatusFilter === 'FINISHED') {
        setMatchStatusFilter('ALL');
      } else if (val < currentToday && matchStatusFilter === 'UPCOMING') {
        setMatchStatusFilter('ALL');
      }
    }
  };
  const [lastMatchesSyncGmt, setLastMatchesSyncGmt] = useState<string | null>(null);
  const lastMatchesFetchAtRef = useRef<number>(0);

  // Diagnostic de connexion Render (6 endpoints officiels)
  const [serverStatus, setServerStatus] = useState<any>(null);
  const [renderDirectStatus, setRenderDirectStatus] = useState<any>(null);
  const [lastDataOrigin, setLastDataOrigin] = useState<'live' | 'cache' | 'stale' | 'unknown'>('unknown');
  const [endpointDiagnostics, setEndpointDiagnostics] = useState<EndpointCheckResult[]>([]);
  const [isCheckingServer, setIsCheckingServer] = useState<boolean>(false);
  const [pingLatencyMs, setPingLatencyMs] = useState<number | null>(null);

  // Paramètres configurables & Serveur cible
  const [apiTarget, setApiTarget] = useState<'local' | 'render'>(initialSettings.apiTarget);
  const [customRenderUrl, setCustomRenderUrl] = useState<string>(initialSettings.renderServerUrl);
  const [renderUrlInput, setRenderUrlInput] = useState<string>(initialSettings.renderServerUrl);
  const [defaultStake, setDefaultStake] = useState<number>(initialSettings.defaultStake);
  const [currencyUnit, setCurrencyUnit] = useState<'€' | 'FCFA'>(initialSettings.currency);
  const [autoRefreshEnabled, setAutoRefreshEnabled] = useState<boolean>(initialSettings.autoRefreshEnabled);
  const [settingsSavedMessage, setSettingsSavedMessage] = useState<string | null>(null);
  const activeRenderUrl = sanitizeServerUrl(customRenderUrl);
  const apiTargetRef = useRef<'local' | 'render'>(IS_HOSTED_ON_RENDER ? 'render' : initialSettings.apiTarget);
  const activeRenderUrlRef = useRef<string>(activeRenderUrl);
  apiTargetRef.current = IS_HOSTED_ON_RENDER ? 'render' : apiTarget;
  activeRenderUrlRef.current = activeRenderUrl;
  const effectiveTarget: 'local' | 'render' = IS_HOSTED_ON_RENDER ? 'render' : apiTarget;
  const effectiveBaseUrl = IS_HOSTED_ON_RENDER ? '' : (effectiveTarget === 'render' ? activeRenderUrl : '');

  const runCornersLiveDiagnostic = async () => {
    setCornersDiagLoading(true);
    try {
      const res = await fetch(`${effectiveBaseUrl}/api/corners/diagnostic?refresh=1`, {
        headers: { Accept: 'application/json' }
      });
      const json = await res.json().catch(() => null);
      if (!json) {
        setCornersDiagResult({
          connected: false,
          configured: false,
          errorCode: `HTTP_${res.status}`,
          message: `Réponse inattendue du serveur (HTTP ${res.status}).`
        });
      } else {
        setCornersDiagResult({
          connected: Boolean(json.connected),
          configured: Boolean(json.configured),
          errorCode: json.errorCode || null,
          error: json.error || null,
          message: json.message || null,
          checkedAtUtc: json.checkedAtUtc || null
        });
      }
    } catch (err: any) {
      setCornersDiagResult({
        connected: false,
        configured: false,
        errorCode: 'NETWORK_ERROR',
        message: `Erreur réseau lors du test API-Football v3 (${err?.message || 'connexion interrompue'}).`
      });
    } finally {
      setCornersDiagLoading(false);
    }
  };

  // Modal de souscription Orange Money / Wave (+226 67 19 47 68)
  const [showSubscriptionModal, setShowSubscriptionModal] = useState<boolean>(false);
  const [selectedPlan, setSelectedPlan] = useState<VipPlan>(VIP_PLANS[1]);
  const [paymentMethod, setPaymentMethod] = useState<'ORANGE_MONEY' | 'WAVE'>('ORANGE_MONEY');
  const [paymentReference, setPaymentReference] = useState<string>(() => generateClientPaymentRef('ORANGE_MONEY'));
  const [subscriberName, setSubscriberName] = useState<string>('');
  const [subscriberPhone, setSubscriberPhone] = useState<string>('');
  const [transactionRef, setTransactionRef] = useState<string>('');
  const [proofNote, setProofNote] = useState<string>('');
  const [proofFileName, setProofFileName] = useState<string>('');
  const [proofImageData, setProofImageData] = useState<string | null>(null);
  const [proofUploadError, setProofUploadError] = useState<string | null>(null);
  const [copiedWalletKey, setCopiedWalletKey] = useState<string | null>(null);
  const [copiedPaymentRef, setCopiedPaymentRef] = useState<boolean>(false);
  const [submittingPayment, setSubmittingPayment] = useState<boolean>(false);
  const [paymentSuccessMessage, setPaymentSuccessMessage] = useState<string | null>(null);
  const [paymentErrorMessage, setPaymentErrorMessage] = useState<string | null>(null);
  const [lastSubmittedSub, setLastSubmittedSub] = useState<{
    id: string;
    paymentReference: string;
    paymentMethod: string;
    priceFCFA: number;
    status: string;
    hasProof: boolean;
  } | null>(null);
  const [adminPreviewProofSub, setAdminPreviewProofSub] = useState<any | null>(null);

  // Bankroll interactive (Zéro pari fictif pré-rempli, persistance localStorage, entièrement modifiable)
  const [initialBankroll, setInitialBankroll] = useState<number>(initialSettings.initialBankroll);
  const [capitalInput, setCapitalInput] = useState<string>(String(initialSettings.initialBankroll));
  const [bets, setBets] = useState<BetRecord[]>(() => {
    try {
      const saved = localStorage.getItem(BANKROLL_STORAGE_KEY);
      if (saved) {
        const parsed = JSON.parse(saved);
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    return [];
  });

  useEffect(() => {
    try {
      localStorage.setItem(BANKROLL_STORAGE_KEY, JSON.stringify(bets));
    } catch {}
  }, [bets]);

  useEffect(() => {
    try {
      const nextSettings: AppSettings = {
        apiTarget: 'render',
        renderServerUrl: activeRenderUrl,
        initialBankroll,
        defaultStake,
        currency: currencyUnit,
        defaultMatchFilter: matchStatusFilter,
        autoRefreshEnabled
      };
      localStorage.setItem(SETTINGS_STORAGE_KEY, JSON.stringify(nextSettings));
    } catch {}
  }, [activeRenderUrl, initialBankroll, defaultStake, currencyUnit, matchStatusFilter, autoRefreshEnabled]);

  const [showAddBetModal, setShowAddBetModal] = useState<boolean>(false);
  const [editingBetId, setEditingBetId] = useState<string | null>(null);
  const [newBetTitle, setNewBetTitle] = useState<string>('');
  const [newBetSelection, setNewBetSelection] = useState<string>('');
  const [newBetOdds, setNewBetOdds] = useState<string>('1.85');
  const [newBetStake, setNewBetStake] = useState<string>(String(initialSettings.defaultStake));
  const [newBetStatus, setNewBetStatus] = useState<'PENDING' | 'WON' | 'LOST'>('PENDING');

  // Code Explorer State
  const [selectedFilePath, setSelectedFilePath] = useState<string>('app/src/main/java/com/drabo73/vip/pronos/ui/MainActivity.kt');
  const [androidFilesMap, setAndroidFilesMap] = useState<Record<string, AndroidFile> | null>(() => cachedAndroidFiles);
  useEffect(() => {
    if (activeWorkspaceTab !== 'code' || androidFilesMap) return;
    let alive = true;
    void loadAndroidFiles().then((files) => {
      if (alive) setAndroidFilesMap(files);
    });
    return () => {
      alive = false;
    };
  }, [activeWorkspaceTab, androidFilesMap]);
  const [copiedCode, setCopiedCode] = useState<boolean>(false);
  const [searchFilter, setSearchFilter] = useState<string>('');

  useEffect(() => {
    if (!rateLimitCooldownUntil) {
      rateLimitCooldownUntilRef.current = 0;
      setCooldownSecondsLeft(0);
      return;
    }
    const tick = () => {
      const rem = Math.max(0, Math.ceil((rateLimitCooldownUntil - Date.now()) / 1000));
      setCooldownSecondsLeft(rem);
      if (rem === 0) {
        rateLimitCooldownUntilRef.current = 0;
        setRateLimitCooldownUntil(0);
      }
    };
    tick();
    const id = window.setInterval(tick, 1000);
    return () => window.clearInterval(id);
  }, [rateLimitCooldownUntil]);

  const registerRateLimit = (res: Response | null, json: any): number => {
    const headerRetry = res?.headers?.get('Retry-After');
    const parsedHeader = headerRetry ? Number(headerRetry) : NaN;
    const parsedBody = json?.retryAfterSeconds ? Number(json.retryAfterSeconds) : NaN;
    const waitSec = Number.isFinite(parsedBody) && parsedBody > 0
      ? Math.ceil(parsedBody)
      : (Number.isFinite(parsedHeader) && parsedHeader > 0 ? Math.ceil(parsedHeader) : 60);
    const until = Date.now() + waitSec * 1000;
    rateLimitCooldownUntilRef.current = until;
    setRateLimitCooldownUntil(until);
    return waitSec;
  };

  // Chargement initial strictement depuis la cible active — aucune élévation admin via URL ou drapeau localStorage non vérifié
  useEffect(() => {
    let storedToken: string | null = null;
    try {
      localStorage.removeItem('drabo73_owner_admin');
      storedToken = localStorage.getItem('drabo73_owner_token');
    } catch {}
    let cancelled = false;
    (async () => {
      let verifiedOwnerToken: string | null = null;
      if (storedToken && storedToken.includes('.')) {
        const bases = IS_HOSTED_ON_RENDER
          ? ['']
          : Array.from(new Set([effectiveBaseUrl, ''].filter((v) => v !== undefined)));
        for (const base of bases) {
          for (const ep of ['/api/owner/access', '/api/owner/verify', '/api/vip/owner-status']) {
            try {
              const vr = await fetchWithTimeout(
                `${base}${ep}`,
                {
                  headers: {
                    Accept: 'application/json',
                    Authorization: `Bearer ${storedToken}`,
                    'X-Owner-Token': storedToken
                  }
                },
                10000
              );
              if (vr.ok) {
                const parsed = await safeParseApiJsonResponse(vr, ep);
                const d = parsed.ok ? parsed.data : null;
                const isOwn = d?.isOwner === true || d?.owner === true;
                const rRole = String(d?.role || (isOwn ? 'ADMIN' : '')).toUpperCase();
                const rLifetime = d?.vipLifetime === true || d?.vipPlan === 'ADMIN_LIFETIME' || (isOwn && rRole === 'ADMIN');
                const rPaymentOk = d?.requiresPayment !== true && d?.paymentRequired !== true && d?.paymentBypassed !== false;
                if (isOwn && rRole === 'ADMIN' && rLifetime && rPaymentOk) {
                  verifiedOwnerToken = storedToken;
                  ownerAuthBaseRef.current = base;
                  break;
                }
              } else if (vr.status === 401 || vr.status === 403) {
                try {
                  localStorage.removeItem('drabo73_owner_token');
                } catch {}
                break;
              }
            } catch {}
          }
          if (verifiedOwnerToken) break;
        }
      }
      if (!cancelled && verifiedOwnerToken) {
        setOwnerToken(verifiedOwnerToken);
        setIsOwnerAdmin(true);
      }
      await fetchMatchesAndAnalyses(IS_HOSTED_ON_RENDER ? 'render' : undefined);
      if (!cancelled) {
        if (rateLimitCooldownUntilRef.current <= Date.now()) {
          await runFiveEndpointDiagnostics(IS_HOSTED_ON_RENDER ? 'render' : undefined);
        }
        if (verifiedOwnerToken) {
          void fetchServerCoupons(verifiedOwnerToken);
          void fetchAdminSubscriptions(undefined, verifiedOwnerToken);
        }
      }
    })();
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    if (!autoRefreshEnabled) return;
    const AUTO_REFRESH_INTERVAL_MS = 4 * 60 * 1000;
    const intervalId = window.setInterval(() => {
      if (
        (typeof document === 'undefined' || document.visibilityState === 'visible') &&
        rateLimitCooldownUntilRef.current <= Date.now()
      ) {
        void fetchMatchesAndAnalyses(undefined, false);
      }
    }, AUTO_REFRESH_INTERVAL_MS);
    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastMatchesFetchAtRef.current >= AUTO_REFRESH_INTERVAL_MS &&
        rateLimitCooldownUntilRef.current <= Date.now()
      ) {
        void fetchMatchesAndAnalyses(undefined, false);
      }
    };
    if (typeof document !== 'undefined') {
      document.addEventListener('visibilitychange', onVisibilityChange);
    }
    return () => {
      window.clearInterval(intervalId);
      if (typeof document !== 'undefined') {
        document.removeEventListener('visibilitychange', onVisibilityChange);
      }
    };
  }, [autoRefreshEnabled, effectiveTarget, activeRenderUrl]);

  const getSynchronizedAuthBase = (targetOverride?: 'local' | 'render', customUrlOverride?: string): string => {
    if (IS_HOSTED_ON_RENDER) return '';
    const renderUrl = customUrlOverride ? sanitizeServerUrl(customUrlOverride) : activeRenderUrlRef.current;
    if (targetOverride === 'local') return '';
    if (targetOverride === 'render') return renderUrl;
    if (ownerAuthBaseRef.current !== null) return ownerAuthBaseRef.current;
    return apiTargetRef.current === 'render' ? renderUrl : '';
  };

  const fetchServerCoupons = async (
    tokenOverride?: string | null,
    targetOverride?: 'local' | 'render',
    customUrlOverride?: string,
    vipCodeOverride?: string | null
  ) => {
    const token = tokenOverride !== undefined ? tokenOverride : ownerToken;
    const vipCodeToUse = vipCodeOverride !== undefined ? vipCodeOverride : activeVipCode;
    const chosenTarget = IS_HOSTED_ON_RENDER ? 'render' : (targetOverride || apiTargetRef.current);
    const renderUrl = customUrlOverride ? sanitizeServerUrl(customUrlOverride) : activeRenderUrlRef.current;
    const base = token
      ? getSynchronizedAuthBase(targetOverride, customUrlOverride)
      : (IS_HOSTED_ON_RENDER ? '' : (chosenTarget === 'render' ? renderUrl : ''));
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        headers['X-Owner-Token'] = token;
      } else if (vipCodeToUse) {
        headers['X-VIP-Code'] = vipCodeToUse;
      }
      const res = await fetchWithTimeout(`${base}/api/vip/coupons`, { headers }, 20000);
      const parsedCoupons = await safeParseApiJsonResponse(res, '/api/vip/coupons');
      if (res.ok && parsedCoupons.ok && parsedCoupons.data?.coupons) {
        const json = parsedCoupons.data;
        setServerCoupons({
          securite: Array.isArray(json.coupons.securite) ? json.coupons.securite : [],
          duo: Array.isArray(json.coupons.duo) ? json.coupons.duo : [],
          trio: Array.isArray(json.coupons.trio) ? json.coupons.trio : [],
          corners: Array.isArray(json.coupons.corners) ? json.coupons.corners : [],
          cornersVip: json.cornersVip || null,
          paymentBypassed: Boolean(json.paymentBypassed),
          couponEngineVersion: json.couponEngineVersion || undefined,
          maxMatchesPerAutoCoupon: Number(json.maxMatchesPerAutoCoupon || 3),
          couponMeta: json.couponMeta || null,
          marketReliability: json.marketReliability || null,
          rejectedSummary: json.rejectedSummary || null,
          backtestSource: json.backtestSource || null,
          performanceSummary: json.performanceSummary || null,
        });
      }
    } catch {
      // Silencieux si route absente sur un déploiement antérieur
    }
  };

  const settleCouponsFromOfficialResults = async () => {
    const token = ownerToken;
    const vipCodeToUse = activeVipCode;
    if (!token && !vipCodeToUse) {
      setSettleCouponsNotice('Accès VIP ou Propriétaire ARON73 requis pour régler les résultats officiels.');
      return;
    }
    const base = token
      ? getSynchronizedAuthBase()
      : (IS_HOSTED_ON_RENDER ? '' : (apiTargetRef.current === 'render' ? activeRenderUrlRef.current : ''));
    setIsSettlingCoupons(true);
    setSettleCouponsNotice(null);
    try {
      const headers: Record<string, string> = { Accept: 'application/json' };
      if (token) {
        headers.Authorization = `Bearer ${token}`;
        headers['X-Owner-Token'] = token;
      } else if (vipCodeToUse) {
        headers['X-VIP-Code'] = vipCodeToUse;
      }
      const res = await fetchWithTimeout(`${base}/api/vip/coupons/settle`, { method: 'POST', headers }, 25000);
      const parsed = await safeParseApiJsonResponse(res, '/api/vip/coupons/settle');
      if (res.ok && parsed.ok) {
        const msg = String(parsed.data?.message || 'Vérification des résultats officiels terminée.');
        setSettleCouponsNotice(msg);
        if (parsed.data?.performance) {
          setServerCoupons((prev) => prev ? { ...prev, performanceSummary: parsed.data.performance } : prev);
        }
      } else {
        const errMsg = parsed.ok
          ? String(parsed.data?.message || `Échec vérification (HTTP ${res.status}).`)
          : String(parsed.errorMessage || `Échec vérification (HTTP ${res.status}).`);
        setSettleCouponsNotice(errMsg);
      }
    } catch (err: any) {
      setSettleCouponsNotice(err?.message || 'Erreur réseau lors de la vérification des résultats officiels.');
    } finally {
      setIsSettlingCoupons(false);
    }
  };

  const fetchAdminSubscriptions = async (targetOverride?: 'local' | 'render', tokenOverride?: string | null) => {
    const token = tokenOverride !== undefined ? tokenOverride : ownerToken;
    if (!token) {
      setAdminSubscriptions([]);
      setAdminVipUsers([]);
      return;
    }
    const base = getSynchronizedAuthBase(targetOverride);
    setIsLoadingAdminSubs(true);
    try {
      const [subRes, usersRes] = await Promise.all([
        fetchWithTimeout(`${base}/api/vip/subscriptions`, {
          headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Owner-Token': token }
        }, 20000),
        fetchWithTimeout(`${base}/api/vip/admin/users`, {
          headers: { Accept: 'application/json', Authorization: `Bearer ${token}`, 'X-Owner-Token': token }
        }, 20000).catch(() => null)
      ]);
      if (subRes.ok) {
        const subParsed = await safeParseApiJsonResponse(subRes, '/api/vip/subscriptions');
        if (subParsed.ok) {
          setAdminSubscriptions(Array.isArray(subParsed.data.subscriptions) ? subParsed.data.subscriptions : []);
        }
      } else if ((subRes.status === 401 || subRes.status === 403) && base === ownerAuthBaseRef.current) {
        setOwnerToken(null);
        setIsOwnerAdmin(false);
        ownerAuthBaseRef.current = null;
        setAdminSubscriptions([]);
        setAdminVipUsers([]);
        return;
      }
      if (usersRes && usersRes.ok) {
        const usersParsed = await safeParseApiJsonResponse(usersRes, '/api/vip/admin/users');
        if (usersParsed.ok) {
          setAdminVipUsers(Array.isArray(usersParsed.data.users) ? usersParsed.data.users : []);
        }
      } else if ((usersRes?.status === 401 || usersRes?.status === 403) && base === ownerAuthBaseRef.current) {
        setOwnerToken(null);
        setIsOwnerAdmin(false);
        ownerAuthBaseRef.current = null;
        setAdminSubscriptions([]);
        setAdminVipUsers([]);
        return;
      }
      if (subRes.status === 404 || usersRes?.status === 404) {
        setAdminActionMessage('Le serveur Render actif ne dispose pas encore des routes /api/vip/subscriptions et /api/vip/admin/users (HTTP 404). Déployez la mise à jour sur GitHub/Render.');
      } else if (!subRes.ok || (usersRes && !usersRes.ok)) {
        const errCode = !subRes.ok ? subRes.status : usersRes?.status;
        setAdminActionMessage(`Synchronisation admin incomplète (HTTP ${errCode}).`);
      }
    } catch (err: any) {
      setAdminActionMessage(`Erreur de synchronisation admin : ${err?.message || 'serveur indisponible'}`);
    } finally {
      setIsLoadingAdminSubs(false);
    }
  };

  const handleAdminReviewSubscription = async (id: string, action: 'APPROVED' | 'REJECTED' | 'PENDING_VALIDATION') => {
    setAdminActionMessage(null);
    if (!ownerToken) {
      setAdminActionMessage('Session Propriétaire expirée. Reconnectez-vous avec votre code secret.');
      return;
    }
    const base = getSynchronizedAuthBase();
    try {
      const res = await fetchWithTimeout(`${base}/api/vip/admin/approve`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`
        },
        body: JSON.stringify({ id, action })
      }, 15000);
      const parsedApprove = await safeParseApiJsonResponse(res, '/api/vip/admin/approve');
      if (res.ok && parsedApprove.ok && parsedApprove.data.success) {
        setAdminActionMessage(parsedApprove.data.message || 'Statut mis à jour.');
        await fetchAdminSubscriptions(undefined, ownerToken);
      } else {
        setAdminActionMessage(parsedApprove.ok ? (parsedApprove.data.message || 'Erreur lors de la validation.') : parsedApprove.errorMessage);
      }
    } catch (err: any) {
      setAdminActionMessage(`Erreur réseau : ${err.message}`);
    }
  };

  const handleAdminDeleteSubscription = async (id: string) => {
    setAdminActionMessage(null);
    if (!ownerToken) return;
    const base = getSynchronizedAuthBase();
    try {
      const res = await fetchWithTimeout(`${base}/api/vip/admin/subscriptions/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` }
      }, 15000);
      const parsedDel = await safeParseApiJsonResponse(res, '/api/vip/admin/subscriptions');
      if (res.ok && parsedDel.ok && parsedDel.data.success) {
        setAdminActionMessage(parsedDel.data.message || 'Souscription supprimée.');
        await fetchAdminSubscriptions(undefined, ownerToken);
      } else {
        setAdminActionMessage(parsedDel.ok ? (parsedDel.data.message || `Impossible de supprimer (HTTP ${res.status}).`) : parsedDel.errorMessage);
      }
    } catch (err: any) {
      setAdminActionMessage(`Erreur réseau : ${err.message}`);
    }
  };

  const handleAdminCreateVipUser = async (e: React.FormEvent) => {
    e.preventDefault();
    setAdminActionMessage(null);
    if (!ownerToken) return;
    if (!newVipUserName.trim()) {
      setAdminActionMessage('Saisissez le nom du membre VIP à activer.');
      return;
    }
    const base = getSynchronizedAuthBase();
    try {
      const durationDays =
        newVipUserPlan === '7_DAYS'
          ? 7
          : newVipUserPlan === '90_DAYS'
          ? 90
          : newVipUserPlan === '30_DAYS'
          ? 30
          : Math.max(1, Number(newVipUserCustomDays) || 30);
      const res = await fetchWithTimeout(`${base}/api/vip/admin/users`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`
        },
        body: JSON.stringify({
          name: newVipUserName.trim(),
          phone: newVipUserPhone.trim(),
          plan: newVipUserPlan,
          durationDays,
          code: newVipUserCode.trim() || undefined
        })
      }, 15000);
      const parsedUser = await safeParseApiJsonResponse(res, '/api/vip/admin/users');
      if (res.ok && parsedUser.ok && parsedUser.data.success) {
        setAdminActionMessage(parsedUser.data.message || 'Membre VIP créé.');
        setNewVipUserName('');
        setNewVipUserPhone('');
        setNewVipUserCode('');
        await fetchAdminSubscriptions(undefined, ownerToken);
      } else {
        setAdminActionMessage(parsedUser.ok ? (parsedUser.data.message || `Erreur création membre VIP (HTTP ${res.status}).`) : parsedUser.errorMessage);
      }
    } catch (err: any) {
      setAdminActionMessage(`Erreur réseau : ${err.message}`);
    }
  };

  const handleAdminUpdateVipUser = async (
    id: string,
    patch: { status?: 'ACTIVE' | 'SUSPENDED'; extendDays?: number }
  ) => {
    setAdminActionMessage(null);
    if (!ownerToken) return;
    const base = getSynchronizedAuthBase();
    try {
      const res = await fetchWithTimeout(`${base}/api/vip/admin/users/${encodeURIComponent(id)}`, {
        method: 'PATCH',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`
        },
        body: JSON.stringify(patch)
      }, 15000);
      const parsedPatch = await safeParseApiJsonResponse(res, '/api/vip/admin/users');
      if (res.ok && parsedPatch.ok && parsedPatch.data.success) {
        setAdminActionMessage(parsedPatch.data.message || 'Membre VIP mis à jour.');
        await fetchAdminSubscriptions(undefined, ownerToken);
      } else {
        setAdminActionMessage(parsedPatch.ok ? (parsedPatch.data.message || `Erreur mise à jour (HTTP ${res.status}).`) : parsedPatch.errorMessage);
      }
    } catch (err: any) {
      setAdminActionMessage(`Erreur réseau : ${err.message}`);
    }
  };

  const handleAdminDeleteVipUser = async (id: string) => {
    setAdminActionMessage(null);
    if (!ownerToken) return;
    const base = getSynchronizedAuthBase();
    try {
      const res = await fetchWithTimeout(`${base}/api/vip/admin/users/${encodeURIComponent(id)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` }
      }, 15000);
      const parsedDelUser = await safeParseApiJsonResponse(res, '/api/vip/admin/users');
      if (res.ok && parsedDelUser.ok && parsedDelUser.data.success) {
        setAdminActionMessage(parsedDelUser.data.message || 'Membre VIP supprimé.');
        await fetchAdminSubscriptions(undefined, ownerToken);
      } else {
        setAdminActionMessage(parsedDelUser.ok ? (parsedDelUser.data.message || `Erreur suppression (HTTP ${res.status}).`) : parsedDelUser.errorMessage);
      }
    } catch (err: any) {
      setAdminActionMessage(`Erreur réseau : ${err.message}`);
    }
  };

  const fetchOwnerAuthMeta = async () => {
    const tryMeta = async (base: string) => {
      try {
        const metaRes = await fetchWithTimeout(`${base}/api/vip/owner-meta`, { headers: { Accept: 'application/json' } }, 10000);
        if (metaRes.ok) {
          const parsedMeta = await safeParseApiJsonResponse(metaRes, '/api/vip/owner-meta');
          if (parsedMeta.ok && typeof parsedMeta.data.ownerSetupRequired === 'boolean') {
            setOwnerAuthMeta({
              ownerPasscodeConfigured: Boolean(parsedMeta.data.ownerPasscodeConfigured),
              ownerSetupRequired: Boolean(parsedMeta.data.ownerSetupRequired),
              ownerAuthMode: parsedMeta.data.ownerAuthMode
            });
            return true;
          }
        }
      } catch {}
      return false;
    };
    const okPrimary = await tryMeta(effectiveBaseUrl);
    if (!okPrimary && !IS_HOSTED_ON_RENDER && effectiveBaseUrl) {
      await tryMeta('');
    }
  };

  useEffect(() => {
    if (phoneScreen === 'vip') {
      void fetchOwnerAuthMeta();
      if (isOwnerAdmin && ownerToken) {
        fetchAdminSubscriptions(undefined, ownerToken);
      }
    }
  }, [isOwnerAdmin, ownerToken, phoneScreen, effectiveTarget]);

  useEffect(() => {
    if (phoneScreen === 'pronos') {
      fetchServerCoupons(ownerToken);
    }
  }, [phoneScreen, isOwnerAdmin, ownerToken, effectiveTarget]);

  const runFiveEndpointDiagnostics = async (targetOverride?: 'local' | 'render', customUrlOverride?: string, bypassStatusCache = false) => {
    setIsCheckingServer(true);
    const chosenTarget = IS_HOSTED_ON_RENDER ? 'render' : (targetOverride || apiTargetRef.current);
    const renderBase = customUrlOverride ? sanitizeServerUrl(customUrlOverride) : activeRenderUrlRef.current;
    const base = IS_HOSTED_ON_RENDER ? '' : (chosenTarget === 'render' ? renderBase : '');

    const endpoints = [
      '/api/status',
      '/api/health',
      '/api/matches/upcoming',
      '/api/matches/history',
      '/api/football-diagnostic',
      '/api/corners/status',
      '/api/analyses'
    ];

    const checks: EndpointCheckResult[] = [];
    for (const ep of endpoints) {
      const start = performance.now();
      try {
        const suffix = bypassStatusCache && (ep === '/api/status' || ep === '/api/football-diagnostic') ? '?refresh=1' : '';
        const res = await fetchWithTimeout(`${base}${ep}${suffix}`, { headers: { Accept: 'application/json' } }, 15000);
        const latencyMs = Math.round(performance.now() - start);
        let msg = `HTTP ${res.status}`;
        let epOk = res.status >= 200 && res.status < 300;
        let epStatus = res.status;
        const parsedCheck = await safeParseApiJsonResponse(res, ep);
        if (parsedCheck.ok) {
          const json = parsedCheck.data;
          if (ep === '/api/status') {
            setServerStatus(json);
            setPingLatencyMs(latencyMs);
            const srvDateKey =
              typeof json?.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(json.today)
                ? json.today
                : (typeof json?.date === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(json.date) ? json.date : null);
            if (srvDateKey) {
              setServerTodayOuagaKey(srvDateKey);
            }
            const footballConnected =
              json?.footballData?.connected !== false && json?.footballTokenConfigured !== false;
            const isStale = Boolean(json?.stale === true || json?.footballData?.stale === true);
            const isCache = Boolean(json?.cacheHit === true || json?.source === 'cache');
            const diagState =
              res.status === 200 && footballConnected
                ? isStale
                  ? 'STALE_DATA'
                  : isCache
                    ? 'CACHE_LOCAL'
                    : 'LIVE'
                : 'API_KEY_ERROR';
            setRenderDirectStatus({
              ok: res.status === 200 && footballConnected,
              state: diagState,
              httpStatus: res.status,
              target: chosenTarget,
              url: base || 'LOCAL (/api)',
              data: json,
              latencyMs,
              testedAt: formatOuagaSyncClock()
            });
            if (!footballConnected) {
              epOk = false;
              epStatus = json?.footballData?.httpStatus || res.status;
              msg = `HTTP ${epStatus} • ${json?.footballData?.message || 'Clé FOOTBALL_DATA_API_KEY non connectée'}`;
            }
          }
          if (ep === '/api/corners/status') {
            const cornerErr = json?.cacheStats?.lastErrorCode || (json?.configured === false ? 'API_KEY_MISSING' : null);
            if (json?.success === false || json?.configured === false || cornerErr) {
              epOk = false;
              msg = `${cornerErr || 'UNAVAILABLE'} • ${json?.message || 'API-Football v3 indisponible'}`;
            } else if (json?.connected === true) {
              msg = `HTTP ${res.status} • API-Football v3 connecté`;
            } else {
              msg = `HTTP ${res.status} • Clé présente (non encore testée via /api/corners/diagnostic)`;
            }
          }
          if (msg === `HTTP ${res.status}`) {
            if (typeof json.total === 'number') {
              msg = `HTTP ${res.status} • ${json.total} matchs réels`;
            } else if (json.message) {
              msg = `HTTP ${res.status} • ${json.message}`;
            } else if (json.status) {
              msg = `HTTP ${res.status} • status=${json.status}`;
            }
          }
        } else {
          epOk = false;
          msg = `HTTP ${res.status} • ${parsedCheck.errorMessage}`;
          if (ep === '/api/status') {
            setRenderDirectStatus({
              ok: false,
              state: res.status >= 500 || res.status === 0 ? 'NETWORK_ERROR' : 'API_KEY_ERROR',
              httpStatus: res.status,
              target: chosenTarget,
              url: base || 'LOCAL (/api)',
              latencyMs,
              testedAt: formatOuagaSyncClock()
            });
          }
        }
        checks.push({
          endpoint: ep,
          status: epStatus,
          ok: epOk,
          latencyMs,
          message: msg,
          testedAt: formatOuagaSyncClock()
        });
      } catch (err: any) {
        if (ep === '/api/status') {
          setRenderDirectStatus({
            ok: false,
            state: 'NETWORK_ERROR',
            httpStatus: 0,
            target: chosenTarget,
            url: base || 'LOCAL (/api)',
            errorMessage: err?.message || 'Réseau indisponible',
            latencyMs: Math.round(performance.now() - start),
            testedAt: formatOuagaSyncClock()
          });
        }
        checks.push({
          endpoint: ep,
          status: 0,
          ok: false,
          latencyMs: Math.round(performance.now() - start),
          message: `Erreur réseau : ${err.message}`,
          testedAt: formatOuagaSyncClock()
        });
      }
    }

    setEndpointDiagnostics(checks);
    setIsCheckingServer(false);
  };

  const fetchMatchesAndAnalyses = async (
    targetOverride?: 'local' | 'render',
    forceRefresh = false,
    customUrlOverride?: string
  ) => {
    if (!forceRefresh && inFlightMatchesLoadRef.current) {
      return inFlightMatchesLoadRef.current;
    }
    if (rateLimitCooldownUntilRef.current > Date.now()) {
      const rem = Math.max(1, Math.ceil((rateLimitCooldownUntilRef.current - Date.now()) / 1000));
      setIsLoadingMatches(false);
      setMatchesError(`Limitation API HTTP 429 active : réessayez dans ${rem} seconde(s).`);
      return;
    }
    if (forceRefresh) {
      clearAnalysisCache();
    }

    const loadGen = ++matchesLoadGenRef.current;
    let task: Promise<void> | null = null;
    task = (async () => {
      setIsLoadingMatches(true);
      setMatchesError(null);
      setHistoryError(null);
      setRenderWakeMessage('Vérification des données en cours…');
      if (!worldCompetitionsCatalog) setCompetitionsLoadState('loading');
      const activeTarget = IS_HOSTED_ON_RENDER ? 'render' : (targetOverride || apiTargetRef.current);
      const renderBase = customUrlOverride ? sanitizeServerUrl(customUrlOverride) : activeRenderUrlRef.current;
      const base = IS_HOSTED_ON_RENDER ? '' : (activeTarget === 'render' ? renderBase : '');
      const refreshQuery = forceRefresh ? '?refresh=1' : '';

      let upcomingList: RealMatch[] = [];
      let finishedList: RealMatch[] = [];

      const isValidMatchRecord = (m: any): m is RealMatch => {
        if (!m || typeof m !== 'object') return false;
        const idNum = Number(m.id);
        if (!Number.isFinite(idNum) || idNum <= 0) return false;
        if (!m.utcDate || Number.isNaN(new Date(m.utcDate).getTime())) return false;
        const hName = String(m.homeTeam?.name || m.homeTeam?.shortName || '').trim();
        const aName = String(m.awayTeam?.name || m.awayTeam?.shortName || '').trim();
        return Boolean(hName && aName);
      };

      const mergeDeduplicatedMatches = (primary: RealMatch[], secondary: RealMatch[]): RealMatch[] => {
        const byId = new Map<number, RealMatch>();
        const idByFixtureKey = new Map<string, number>();
        const insertMatch = (m: RealMatch) => {
          if (!isValidMatchRecord(m)) return;
          const idNum = Number(m.id);
          const dk = getMatchOuagaDateKey(m);
          const tm = formatOuagaTime(m.utcDate);
          const hName = String(m.homeTeam?.name || m.homeTeam?.shortName || '').trim().toLowerCase();
          const aName = String(m.awayTeam?.name || m.awayTeam?.shortName || '').trim().toLowerCase();
          const fixtureKey = `${dk}|${tm}|${hName}|${aName}`;
          const existingId = idByFixtureKey.get(fixtureKey);
          if (existingId !== undefined && existingId !== idNum) {
            byId.delete(existingId);
          }
          byId.set(idNum, m);
          idByFixtureKey.set(fixtureKey, idNum);
        };
        for (const m of secondary) insertMatch(m);
        for (const m of primary) insertMatch(m);
        return Array.from(byId.values());
      };

      try {
        let resolvedTodayOuaga = serverTodayOuagaKey || getTodayOuagaDateKey();
        const initialTodayParam = resolvedTodayOuaga;
        let todayList: RealMatch[] = [];
        let upcomingErrorMessage: string | null = null;
        let todayErrorMessage: string | null = null;
        let upcomingSourceTag = 'live';
        let rateLimitedHit = false;
        let isAuthOrConfigError = false;

        const todayParamsInitial = new URLSearchParams({
          date: initialTodayParam,
        });
        if (forceRefresh) todayParamsInitial.set('refresh', '1');

        const upcomingParams = new URLSearchParams({ days: '10' });
        if (forceRefresh) upcomingParams.set('refresh', '1');
        const compsUrl = forceRefresh ? `${base}/api/competitions?refresh=1` : `${base}/api/competitions`;

        // Chargement progressif : réveil Render Free + 3 tentatives bornées sur /api/matches/upcoming?days=10
        const fetchUpcomingWithWakeUp = async (): Promise<Response> => {
          try {
            return await fetchWithRetry(
              `${base}/api/matches/upcoming?${upcomingParams.toString()}`,
              { headers: { Accept: 'application/json' } },
              45000,
              1200,
              3,
              (nextAttempt, maxAtt, reason) => {
                if (loadGen === matchesLoadGenRef.current) {
                  setRenderWakeMessage(
                    `Réveil du serveur Render en cours… Vérification des données en cours (tentative ${nextAttempt}/${maxAtt} • ${reason.slice(0, 48)})`
                  );
                }
              }
            );
          } catch (firstErr) {
            if (loadGen === matchesLoadGenRef.current) {
              setRenderWakeMessage('Réveil du serveur Render en cours… Nouvelle tentative de vérification des données.');
            }
            await wakeUpRenderServer(base, 45000);
            return await fetchWithTimeout(
              `${base}/api/matches/upcoming?${upcomingParams.toString()}`,
              { headers: { Accept: 'application/json' } },
              55000
            ).catch(() => {
              throw firstErr;
            });
          }
        };

        const todayPromise = fetchWithRetry(
          `${base}/api/matches?${todayParamsInitial.toString()}`,
          { headers: { Accept: 'application/json' } },
          30000,
          1000,
          2
        ).then(async (res) => {
          // Affichage progressif immédiat des matchs du jour dès réponse
          if (res.ok && loadGen === matchesLoadGenRef.current) {
            try {
              const cloned = res.clone();
              const parsed = await safeParseApiJsonResponse(cloned, '/api/matches');
              const j = parsed.ok ? parsed.data : null;
              if (j && (j.status === 'OK' || j.success === true) && Array.isArray(j.matches)) {
                const validToday = j.matches.filter(isValidMatchRecord);
                if (validToday.length > 0) {
                  setMatches((prev) => (prev.length === 0 ? validToday : mergeDeduplicatedMatches(validToday, prev)));
                }
              }
            } catch {}
          }
          return res;
        });

        const [upSettled, todaySettled, compsSettled] = await Promise.allSettled([
          fetchUpcomingWithWakeUp(),
          todayPromise,
          fetchWithRetry(compsUrl, { headers: { Accept: 'application/json' } }, 30000, 1200, 2)
        ]);
        if (loadGen !== matchesLoadGenRef.current) return;
        if (compsSettled.status === 'fulfilled' && compsSettled.value.ok) {
          try {
            const cParsed = await safeParseApiJsonResponse(compsSettled.value, '/api/competitions');
            const cJson = cParsed.ok ? cParsed.data : null;
            if (cJson && cJson.status === 'OK' && Array.isArray(cJson.competitions)) {
              setWorldCompetitionsCatalog({
                totalAccessible: Number(cJson.totalAccessible || cJson.competitions.length),
                competitions: cJson.competitions,
                continentCoverage: Array.isArray(cJson.continentCoverage) ? cJson.continentCoverage : [],
                disclaimer: typeof cJson.disclaimer === 'string' ? cJson.disclaimer : undefined
              });
              setCompetitionsLoadState('ok');
            } else {
              setCompetitionsLoadState((prev) => (worldCompetitionsCatalog ? prev : 'error'));
            }
          } catch {
            setCompetitionsLoadState((prev) => (worldCompetitionsCatalog ? prev : 'error'));
          }
        } else {
          setCompetitionsLoadState((prev) => (worldCompetitionsCatalog ? prev : 'error'));
        }

        if (upSettled.status === 'fulfilled') {
          try {
            const upRes = upSettled.value;
            const upParsed = await safeParseApiJsonResponse(upRes, '/api/matches/upcoming');
            const upJson = upParsed.ok ? upParsed.data : null;

            if (upRes.ok) {
              if (upJson && (upJson.status === 'OK' || upJson.success === true) && Array.isArray(upJson.matches)) {
                const srvUpcomingToday =
                  typeof upJson.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(upJson.today)
                    ? upJson.today
                    : (typeof upJson.dateFrom === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(upJson.dateFrom) ? upJson.dateFrom : null);
                if (srvUpcomingToday) {
                  resolvedTodayOuaga = srvUpcomingToday;
                  setServerTodayOuagaKey(srvUpcomingToday);
                }
                upcomingList = upJson.matches.filter(isValidMatchRecord);
                if (upJson.stale === true) {
                  upcomingSourceTag = 'périmé';
                  setLastDataOrigin('stale');
                } else if (upJson.source === 'cache' || upJson.cacheHit === true) {
                  upcomingSourceTag = 'cache';
                  setLastDataOrigin('cache');
                } else {
                  setLastDataOrigin('live');
                }
              } else {
                upcomingErrorMessage =
                  upJson?.message ||
                  (!upParsed.ok ? upParsed.errorMessage : 'Champ "matches" manquant ou invalide dans la réponse de /api/matches/upcoming.');
              }
            } else if (upRes.status === 429) {
              rateLimitedHit = true;
              const waitSec = registerRateLimit(upRes, upJson);
              upcomingErrorMessage = `Limitation HTTP 429 : patientez ${waitSec}s avant de réessayer. ${upJson?.message || ''}`;
            } else {
              const rawServerMsg = String(upJson?.message || '');
              upcomingErrorMessage = !upParsed.ok
                ? upParsed.errorMessage
                : /fetch failed/i.test(rawServerMsg)
                ? `Le serveur ${activeTarget === 'render' ? 'Render' : 'local'} a signalé « fetch failed » (connexion à football-data.org interrompue, HTTP ${upRes.status}). Appuyez sur Réessayer.`
                : (rawServerMsg || `Erreur serveur /api/matches/upcoming (HTTP ${upRes.status}).`);
              isAuthOrConfigError =
                upJson?.error === 'INVALID_API_KEY' ||
                upJson?.error === 'API_KEY_MISSING' ||
                upJson?.error === 'UNAUTHORIZED' ||
                upRes.status === 401;
            }
          } catch (upParseErr: any) {
            if (loadGen !== matchesLoadGenRef.current) return;
            upcomingErrorMessage = `Erreur lors de la lecture de /api/matches/upcoming : ${upParseErr?.message || 'Erreur inconnue'}`;
          }
        } else {
          const upErr: any = upSettled.reason;
          upcomingErrorMessage = `Erreur de connexion sur /api/matches/upcoming : ${upErr?.message || 'Réseau indisponible'}`;
        }

        const handleTodayResponse = async (todayRes: Response) => {
          const todayParsed = await safeParseApiJsonResponse(todayRes, '/api/matches');
          const todayJson = todayParsed.ok ? todayParsed.data : null;
          if (todayRes.ok && todayJson && (todayJson.status === 'OK' || todayJson.success === true) && Array.isArray(todayJson.matches)) {
            const serverTodayFromMatches =
              typeof todayJson.today === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(todayJson.today)
                ? todayJson.today
                : resolvedTodayOuaga;
            resolvedTodayOuaga = serverTodayFromMatches;
            setServerTodayOuagaKey(serverTodayFromMatches);
            todayList = todayJson.matches
              .filter(isValidMatchRecord)
              .filter((m: RealMatch) => getMatchOuagaDateKey(m) === serverTodayFromMatches);
          } else if (todayRes.status === 429) {
            registerRateLimit(todayRes, todayJson);
            todayErrorMessage = todayJson?.message || 'Limitation HTTP 429 sur /api/matches.';
          } else if (!todayRes.ok) {
            todayErrorMessage = !todayParsed.ok
              ? todayParsed.errorMessage
              : (todayJson?.message || `Erreur serveur /api/matches (HTTP ${todayRes.status}).`);
          }
        };

        if (todaySettled.status === 'fulfilled') {
          try {
            await handleTodayResponse(todaySettled.value);
          } catch (todayParseErr: any) {
            todayErrorMessage = `Erreur réseau sur /api/matches : ${todayParseErr?.message || 'Réseau indisponible'}`;
          }
        } else {
          const todayErr: any = todaySettled.reason;
          todayErrorMessage = `Erreur réseau sur /api/matches : ${todayErr?.message || 'Réseau indisponible'}`;
        }

        // Si le serveur indique une date Ouagadougou différente de l'horloge locale, recharger ?date= exacte
        if (
          resolvedTodayOuaga !== initialTodayParam &&
          !rateLimitedHit &&
          !isAuthOrConfigError &&
          rateLimitCooldownUntilRef.current <= Date.now()
        ) {
          try {
            const syncParams = new URLSearchParams({ date: resolvedTodayOuaga });
            if (forceRefresh) syncParams.set('refresh', '1');
            const syncRes = await fetchWithTimeout(`${base}/api/matches?${syncParams.toString()}`, { headers: { Accept: 'application/json' } }, 20000);
            if (loadGen !== matchesLoadGenRef.current) return;
            await handleTodayResponse(syncRes);
          } catch {}
        }

        // Récupération indépendante de la Ligue 1 (Burkina Faso) via /api/burkina/matches (zéro donnée inventée)
        let burkinaUpcoming: RealMatch[] = [];
        let burkinaFinished: RealMatch[] = [];
        try {
          const bfQuery = `?days=10${forceRefresh ? '&refresh=1' : ''}`;
          const bfRes = await fetchWithTimeout(`${base}/api/burkina/matches${bfQuery}`, { headers: { Accept: 'application/json' } }, 12000);
          if (loadGen !== matchesLoadGenRef.current) return;
          const bfParsed = await safeParseApiJsonResponse(bfRes, '/api/burkina/matches');
          const bfJson = bfParsed.ok ? bfParsed.data : null;
          if (bfRes.ok && bfJson && bfJson.available === true && Array.isArray(bfJson.matches)) {
            burkinaUpcoming = bfJson.matches.filter(isValidMatchRecord);
            burkinaFinished = Array.isArray(bfJson.finishedMatches) ? bfJson.finishedMatches.filter(isValidMatchRecord) : [];
            setBurkinaStatus({
              available: true,
              statusLabel: String(bfJson.statusLabel || 'DONNÉES RÉELLES'),
              errorCode: null,
              message: String(bfJson.message || ''),
              count: burkinaUpcoming.length,
            });
          } else {
            setBurkinaStatus({
              available: false,
              statusLabel: 'DONNÉES INDISPONIBLES',
              errorCode: bfJson?.errorCode || null,
              message: String(bfJson?.message || 'Données indisponibles pour la Ligue 1 (Burkina Faso).'),
              count: 0,
            });
          }
        } catch {
          setBurkinaStatus({
            available: false,
            statusLabel: 'DONNÉES INDISPONIBLES',
            errorCode: 'NETWORK_ERROR',
            message: 'Données indisponibles : impossible de joindre la source Ligue 1 (Burkina Faso).',
            count: 0,
          });
        }

        const mergedUpcoming = mergeDeduplicatedMatches(todayList, [...upcomingList, ...burkinaUpcoming]);
        upcomingList = mergedUpcoming;
        if (burkinaFinished.length > 0) {
          setHistoryMatches((prev) => mergeDeduplicatedMatches(burkinaFinished, prev));
        }

        if (!hasManualDateFilterRef.current) {
          // Afficher par défaut TOUS les matchs réellement disponibles (aujourd'hui + prochains jours)
          setSelectedDateFilter('ALL');
        }

        const combinedError = upcomingErrorMessage || (mergedUpcoming.length === 0 ? todayErrorMessage : null);
        if (mergedUpcoming.length > 0 || !combinedError) {
          const todayCountNow = mergedUpcoming.filter((m) => getMatchOuagaDateKey(m) === resolvedTodayOuaga).length;
          setMatches(mergedUpcoming);
          setMatchesError(combinedError && mergedUpcoming.length === 0 ? combinedError : null);
          setMatchesSource(
            `${activeTarget === 'render' ? 'Render' : 'Local'} • ${todayCountNow} aujourd'hui / ${mergedUpcoming.length} total (${upcomingSourceTag}${burkinaUpcoming.length > 0 ? ` • BF1:${burkinaUpcoming.length}` : ''})`
          );
          lastMatchesFetchAtRef.current = Date.now();
          setLastMatchesSyncGmt(formatOuagaSyncClock());
        } else {
          setMatches([]);
          setMatchesError(combinedError);
        }

        // Débloquer l'affichage principal immédiatement dès réception des matchs (avant l'historique & les analyses en masse)
        if (loadGen === matchesLoadGenRef.current) {
          setIsLoadingMatches(false);
          setRenderWakeMessage(null);
        }

        try {
          const histRes = await fetchWithRetry(
            `${base}/api/matches/history${refreshQuery}`,
            { headers: { Accept: 'application/json' } },
            22000,
            600
          );
          if (loadGen !== matchesLoadGenRef.current) return;

          const histParsed = await safeParseApiJsonResponse(histRes, '/api/matches/history');
          const histJson = histParsed.ok ? histParsed.data : null;

          if (histRes.ok) {
            if (histJson && (histJson.status === 'OK' || histJson.success === true) && Array.isArray(histJson.matches)) {
              const histById = new Map<number, RealMatch>();
              for (const hm of histJson.matches) {
                if (isValidMatchRecord(hm) && hm.status === 'FINISHED') {
                  histById.set(Number(hm.id), hm);
                }
              }
              finishedList = Array.from(histById.values());
              setHistoryMatches(finishedList);
              setHistoryError(null);
            } else {
              setHistoryMatches([]);
              setHistoryError(
                histJson?.message ||
                (!histParsed.ok ? histParsed.errorMessage : 'Champ "matches" manquant ou invalide dans la réponse de /api/matches/history.')
              );
            }
          } else {
            if (histRes.status === 429) {
              const waitSec = registerRateLimit(histRes, histJson);
              setHistoryError(`Limitation HTTP 429 sur /api/matches/history : patientez ${waitSec}s.`);
            } else {
              const rawHistMsg = String(histJson?.message || '');
              setHistoryMatches([]);
              setHistoryError(
                !histParsed.ok
                  ? histParsed.errorMessage
                  : /fetch failed/i.test(rawHistMsg)
                  ? `Le serveur ${activeTarget === 'render' ? 'Render' : 'local'} a signalé « fetch failed » sur /api/matches/history (HTTP ${histRes.status}).`
                  : (rawHistMsg || `Erreur serveur /api/matches/history (HTTP ${histRes.status}).`)
              );
            }
          }
        } catch (histErr: any) {
          if (loadGen !== matchesLoadGenRef.current) return;
          setHistoryMatches([]);
          setHistoryError(`Erreur de connexion sur /api/matches/history : ${histErr?.message || 'Réseau indisponible'}`);
        }

        if (loadGen !== matchesLoadGenRef.current) return;

        // Calculer les analyses Poisson de base sur l'historique chargé, puis enrichir via /api/analyses si déployé et hors cooldown
        let computedAnalyses = upcomingList.map((m) =>
          buildRealAnalysisFromHistory(m, finishedList)
        );

        if (upcomingList.length > 0 && rateLimitCooldownUntilRef.current <= Date.now()) {
          try {
            const bulkLimit = 200;
            const bulkUrl = `${base}/api/analyses?limit=${bulkLimit}${forceRefresh ? '&refresh=1' : ''}`;
            const bulkHeaders: Record<string, string> = { Accept: 'application/json' };
            if (ownerToken) {
              bulkHeaders.Authorization = `Bearer ${ownerToken}`;
            }
            const bulkRes = await fetchWithTimeout(bulkUrl, { headers: bulkHeaders }, 25000);
            if (loadGen !== matchesLoadGenRef.current) return;
            const bulkParsed = await safeParseApiJsonResponse(bulkRes, '/api/analyses');
            if (bulkRes.ok && bulkParsed.ok) {
              const bulkJson = bulkParsed.data;
              if (bulkJson?.retryAfterSeconds) {
                registerRateLimit(bulkRes, bulkJson);
              }
              if (bulkJson.status === 'OK' || bulkJson.success === true) {
                const serverByMatchId = new Map<number, MatchAnalysis>();
                if (Array.isArray(bulkJson.analyses)) {
                  for (const a of bulkJson.analyses) {
                    if (isValidAnalysisPayload(a)) {
                      serverByMatchId.set(Number(a.matchId), a);
                      if (!a.insufficientData) {
                        persistAnalysisCacheEntry(Number(a.matchId), {
                          timestamp: Date.now(),
                          analysis: a,
                          rateLimitNote: bulkJson.rateLimitNote || null
                        });
                      }
                    }
                  }
                } else if (Array.isArray(bulkJson.matches)) {
                  for (const item of bulkJson.matches) {
                    const fallbackMatch = upcomingList.find((u) => u.id === Number(item?.id)) || item;
                    const normalized = normalizeCompactRenderAnalysis(item?.analysis, fallbackMatch);
                    if (normalized) {
                      serverByMatchId.set(Number(normalized.matchId), normalized);
                      if (!normalized.insufficientData) {
                        persistAnalysisCacheEntry(Number(normalized.matchId), {
                          timestamp: Date.now(),
                          analysis: normalized,
                          rateLimitNote: bulkJson.rateLimitNote || null
                        });
                      }
                    }
                  }
                }
                if (serverByMatchId.size > 0) {
                  computedAnalyses = computedAnalyses.map((localItem) => serverByMatchId.get(Number(localItem.matchId)) || localItem);
                }
              }
            } else if (bulkRes.status === 429) {
              registerRateLimit(bulkRes, bulkParsed.ok ? bulkParsed.data : null);
            }
          } catch {
            // L'appel unitaire /api/analyses/:matchId prendra le relais
          }
        }

        if (loadGen !== matchesLoadGenRef.current) return;
        setAnalyses(computedAnalyses);
        if (upcomingList.length > 0) {
          const todayKeyNow = getTodayOuagaDateKey();
          const currentSelected =
            upcomingList.find(m => m.id === selectedAnalysisMatchId) ||
            upcomingList.find(m => getOuagaDateKey(m.utcDate) === todayKeyNow) ||
            upcomingList[0];
          setSelectedAnalysisMatchId(currentSelected.id);
          const matchedComputed = computedAnalyses.find(a => a.matchId === currentSelected.id) || null;
          setSelectedAnalysis(matchedComputed);
          void selectMatchForAnalysis(currentSelected, false, finishedList, forceRefresh, activeTarget, renderBase);
        } else {
          setSelectedAnalysisMatchId(null);
          setSelectedAnalysis(null);
        }
      } finally {
        if (loadGen === matchesLoadGenRef.current) {
          setIsLoadingMatches(false);
          setRenderWakeMessage(null);
        }
        if (inFlightMatchesLoadRef.current === task) {
          inFlightMatchesLoadRef.current = null;
        }
      }
    })();

    inFlightMatchesLoadRef.current = task;
    return task;
  };

  // Basculement immédiat entre Render Production et Dev Local (/api) sans fermeture obsolète ni blocage de cooldown
  const switchApiTarget = (
    nextTarget: 'local' | 'render',
    nextCustomUrl?: string,
    notice?: string
  ) => {
    const resolvedTarget: 'local' | 'render' = IS_HOSTED_ON_RENDER ? 'render' : nextTarget;
    const resolvedUrl = nextCustomUrl ? sanitizeServerUrl(nextCustomUrl) : activeRenderUrlRef.current;

    apiTargetRef.current = resolvedTarget;
    activeRenderUrlRef.current = resolvedUrl;
    setApiTarget(resolvedTarget);
    if (nextCustomUrl) {
      setCustomRenderUrl(resolvedUrl);
      setRenderUrlInput(resolvedUrl);
    }

    // Réinitialiser tout cooldown HTTP 429 et erreurs liés au serveur précédent
    rateLimitCooldownUntilRef.current = 0;
    setRateLimitCooldownUntil(0);
    setCooldownSecondsLeft(0);
    setMatchesError(null);
    setHistoryError(null);
    setSelectedAnalysisError(null);
    clearAnalysisCache();
    inFlightAnalysisPromiseRef.current.clear();
    inFlightMatchesLoadRef.current = null;
    matchesLoadGenRef.current += 1;
    latestAnalysisRequestRef.current += 1;

    if (notice) {
      setSettingsSavedMessage(notice);
    }

    void fetchMatchesAndAnalyses(resolvedTarget, true, resolvedUrl);
    void runFiveEndpointDiagnostics(resolvedTarget, resolvedUrl, true);
    void fetchServerCoupons(ownerToken, resolvedTarget, resolvedUrl);
  };

  // Sélectionner un vrai match et charger son analyse approfondie (5 derniers matchs + Poisson via /api/analyses/:id)
  // Cache local 5 min + déduplication des requêtes simultanées identiques + respect du délai HTTP 429
  const selectMatchForAnalysis = async (
    match: RealMatch,
    navigateToAnalyses = true,
    historyOverride?: RealMatch[],
    forceRefresh = false,
    targetOverride?: 'local' | 'render',
    customUrlOverride?: string
  ) => {
    if (navigateToAnalyses) {
      setPhoneScreen('analyses');
    }
    setSelectedAnalysisMatchId(match.id);

    // Match Ligue 1 (Burkina Faso) : utiliser exclusivement l'analyse réelle API-Football v3 (jamais football-data.org V4)
    if (match.competition?.code === 'BF1' || match.id >= 900_000_000) {
      const bfRaw = (match as any).analysis;
      const bfMatchName = `${match.homeTeam?.name || 'Domicile'} vs ${match.awayTeam?.name || 'Extérieur'}`;
      const bfCornersUnavailable: MatchAnalysis['cornersData'] = {
        available: false,
        status: 'UNAVAILABLE',
        statusLabel: 'DONNÉES INDISPONIBLES',
        source: 'API-Football v3',
        note: 'Statistiques de corners indisponibles pour cette rencontre de Ligue 1 (Burkina Faso).',
      };
      if (bfRaw && bfRaw.available === true && bfRaw.probabilities1N2) {
        const line05 = bfRaw.overUnder?.find((x: any) => x.line === 0.5);
        const line15 = bfRaw.overUnder?.find((x: any) => x.line === 1.5);
        const line25 = bfRaw.overUnder?.find((x: any) => x.line === 2.5);
        const line35 = bfRaw.overUnder?.find((x: any) => x.line === 3.5);
        const bfMapped: MatchAnalysis = {
          matchId: match.id,
          matchName: bfMatchName,
          competition: match.competition?.name || 'Ligue 1 (Burkina Faso)',
          utcDate: match.utcDate,
          source: 'API-Football v3 (Ligue 1 Burkina Faso)',
          insufficientData: false,
          reliabilityTier: bfRaw.reliabilityTier === 'MODÉRÉE' ? 'MODEREE' : bfRaw.reliabilityTier === 'LIMITÉE' ? 'LIMITEE' : bfRaw.reliabilityTier === 'HAUTE' ? 'HAUTE' : 'INSUFFISANTE',
          reliabilityLabel: bfRaw.reliabilityLabel || 'LIMITÉE',
          ouagaDateKey: getMatchOuagaDateKey(match),
          sampleSizes: {
            homeFinishedMatches: Number(bfRaw.sampleSizes?.homeMatches || 0),
            awayFinishedMatches: Number(bfRaw.sampleSizes?.awayMatches || 0),
          },
          poissonParameters: bfRaw.expectedGoals
            ? {
                lambdaHome: Number(bfRaw.expectedGoals.home),
                lambdaAway: Number(bfRaw.expectedGoals.away),
                lambdaHalfTimeHome: null,
                lambdaHalfTimeAway: null,
                halfTimeRealDataUsed: false,
              }
            : undefined,
          probabilities: {
            homeWin: `${bfRaw.probabilities1N2.homeWinPct}%`,
            draw: `${bfRaw.probabilities1N2.drawPct}%`,
            awayWin: `${bfRaw.probabilities1N2.awayWinPct}%`,
            homeWinRaw: Number(bfRaw.probabilities1N2.homeWinPct),
            drawRaw: Number(bfRaw.probabilities1N2.drawPct),
            awayWinRaw: Number(bfRaw.probabilities1N2.awayWinPct),
            totalCheckPct: Number(bfRaw.probabilities1N2.checkSumPct),
          },
          doubleChance: bfRaw.doubleChance
            ? {
                choice1X: {
                  label: '1X',
                  estimatedProbability: `${bfRaw.doubleChance.oneX}%`,
                  status: 'Estimé (Poisson)',
                },
                choiceX2: {
                  label: 'X2',
                  estimatedProbability: `${bfRaw.doubleChance.x2}%`,
                  status: 'Estimé (Poisson)',
                },
                choice12: {
                  label: '12',
                  estimatedProbability: `${bfRaw.doubleChance.oneTwo}%`,
                  status: 'Estimé (Poisson)',
                },
              }
            : undefined,
          goalsEstimation: {
            over0_5: line05 ? `${line05.overPct}%` : undefined,
            under0_5: line05 ? `${line05.underPct}%` : undefined,
            over1_5: line15 ? `${line15.overPct}%` : '--',
            under1_5: line15 ? `${line15.underPct}%` : undefined,
            over2_5: line25 ? `${line25.overPct}%` : '--',
            under2_5: line25 ? `${line25.underPct}%` : undefined,
            over3_5: line35 ? `${line35.overPct}%` : undefined,
            under3_5: line35 ? `${line35.underPct}%` : undefined,
            bothTeamsScore: bfRaw.btts ? `${bfRaw.btts.yesPct}%` : '--',
            bttsYes: bfRaw.btts ? `${bfRaw.btts.yesPct}%` : undefined,
            bttsNo: bfRaw.btts ? `${bfRaw.btts.noPct}%` : undefined,
            bttsYesPct: bfRaw.btts ? Number(bfRaw.btts.yesPct) : undefined,
            bttsNoPct: bfRaw.btts ? Number(bfRaw.btts.noPct) : undefined,
            expectedTotalGoals: bfRaw.expectedGoals ? Number(bfRaw.expectedGoals.total) : undefined,
            overUnderLines: Array.isArray(bfRaw.overUnder) ? bfRaw.overUnder : undefined,
          },
          exactScoresEstimated: Array.isArray(bfRaw.exactScores)
            ? bfRaw.exactScores.map((s: any) => ({
                score: String(s.score),
                probability: `${s.probabilityPct}%`,
                rawProbability: Number(s.probabilityPct),
                label: 'Estimé (Poisson)',
              }))
            : [],
          cornersData: bfCornersUnavailable,
          confidence: {
            percentage: null,
            isProbability: false,
            label: bfRaw.reliabilityLabel || 'LIMITÉE',
            motto: 'LA CONFIANCE RESTE',
            disclaimer: bfRaw.disclaimer || 'Estimations statistiques (loi de Poisson) uniquement sur résultats officiels réels.',
          },
        };
        setSelectedAnalysis(bfMapped);
        setSelectedAnalysisError(null);
        setIsLoadingSelectedAnalysis(false);
        return;
      }
      const bfInsuff: MatchAnalysis = {
        matchId: match.id,
        matchName: bfMatchName,
        competition: match.competition?.name || 'Ligue 1 (Burkina Faso)',
        utcDate: match.utcDate,
        source: 'API-Football v3 (Ligue 1 Burkina Faso)',
        insufficientData: true,
        reliabilityTier: 'INSUFFISANTE',
        reliabilityLabel: 'DONNÉES INSUFFISANTES',
        ouagaDateKey: getMatchOuagaDateKey(match),
        reason: bfRaw?.reason || 'Historique officiel insuffisant pour calculer une probabilité fiable sur ce match de Ligue 1 (Burkina Faso).',
        sampleSizes: {
          homeFinishedMatches: Number(bfRaw?.sampleSizes?.homeMatches || 0),
          awayFinishedMatches: Number(bfRaw?.sampleSizes?.awayMatches || 0),
        },
        cornersData: bfCornersUnavailable,
        confidence: {
          percentage: null,
          isProbability: false,
          label: 'DONNÉES INSUFFISANTES',
          motto: 'LA CONFIANCE RESTE',
          disclaimer: 'Aucune probabilité ni prédiction inventée sans historique officiel suffisant.',
        },
      };
      setSelectedAnalysis(bfInsuff);
      setSelectedAnalysisError(null);
      setIsLoadingSelectedAnalysis(false);
      return;
    }

    const cachedClient = !forceRefresh ? clientAnalysisCacheRef.current.get(match.id) : undefined;
    if (cachedClient && Date.now() - cachedClient.timestamp < ANALYSIS_CACHE_TTL_MS) {
      setSelectedAnalysis(cachedClient.analysis);
      setSelectedAnalysisError(cachedClient.rateLimitNote || null);
      setIsLoadingSelectedAnalysis(false);
      return;
    }

    if (!forceRefresh) {
      const existingPromise = inFlightAnalysisPromiseRef.current.get(match.id);
      if (existingPromise) {
        return existingPromise;
      }
    }

    if (rateLimitCooldownUntilRef.current > Date.now()) {
      const rem = Math.max(1, Math.ceil((rateLimitCooldownUntilRef.current - Date.now()) / 1000));
      setIsLoadingSelectedAnalysis(false);
      setSelectedAnalysisError(`Limitation API HTTP 429 active : réessayez dans ${rem} seconde(s).`);
      return;
    }

    const runPromise = (async () => {
      const requestId = ++latestAnalysisRequestRef.current;
      setSelectedAnalysisError(null);
      setIsLoadingSelectedAnalysis(true);

      const localFallback = buildRealAnalysisFromHistory(match, historyOverride ?? historyMatches);
      const activeTarget = IS_HOSTED_ON_RENDER ? 'render' : (targetOverride || apiTargetRef.current);
      const renderBase = customUrlOverride ? sanitizeServerUrl(customUrlOverride) : activeRenderUrlRef.current;
      const base = IS_HOSTED_ON_RENDER ? '' : (activeTarget === 'render' ? renderBase : '');

      try {
        const singleHeaders: Record<string, string> = { Accept: 'application/json' };
        if (ownerToken) {
          singleHeaders.Authorization = `Bearer ${ownerToken}`;
        }
        const res = await fetchWithTimeout(
          `${base}/api/analyses/${encodeURIComponent(String(match.id))}${forceRefresh ? '?refresh=1' : ''}`,
          { headers: singleHeaders },
          25000
        );
        if (requestId !== latestAnalysisRequestRef.current) return;

        const parsedAnalysisRes = await safeParseApiJsonResponse(res, `/api/analyses/${match.id}`);
        if (res.ok) {
          if (!parsedAnalysisRes.ok) {
            setSelectedAnalysis(null);
            setSelectedAnalysisError(parsedAnalysisRes.errorMessage);
            return;
          }
          const json = parsedAnalysisRes.data;
          const normalizedAnalysis = (json?.status === 'OK' || json?.success === true)
            ? normalizeAnalysisApiResponse(json, match)
            : null;
          if (normalizedAnalysis) {
            setSelectedAnalysis(normalizedAnalysis);
            if (json.rateLimitNote) {
              setSelectedAnalysisError(json.rateLimitNote);
            }
            if (!normalizedAnalysis.insufficientData) {
              persistAnalysisCacheEntry(match.id, {
                timestamp: Date.now(),
                analysis: normalizedAnalysis,
                rateLimitNote: json.rateLimitNote || null
              });
            }
            setAnalyses(prev => {
              const idx = prev.findIndex(a => a.matchId === match.id);
              if (idx >= 0) {
                const copy = [...prev];
                copy[idx] = normalizedAnalysis;
                return copy;
              }
              return [normalizedAnalysis, ...prev];
            });
            return;
          }
          // Repli automatique par IDs officiels des deux équipes (sans saisie manuelle)
          if (match.homeTeam?.id > 0 && match.awayTeam?.id > 0) {
            try {
              const customRes = await fetchWithTimeout(
                `${base}/api/analyses/custom`,
                {
                  method: 'POST',
                  headers: { ...singleHeaders, 'Content-Type': 'application/json' },
                  body: JSON.stringify({
                    homeTeamId: match.homeTeam.id,
                    awayTeamId: match.awayTeam.id,
                    homeTeamName: match.homeTeam.name,
                    awayTeamName: match.awayTeam.name
                  })
                },
                25000
              );
              if (customRes.ok) {
                const cParsed = await safeParseApiJsonResponse(customRes, '/api/analyses/custom');
                const cNorm = cParsed.ok && (cParsed.data?.status === 'OK' || cParsed.data?.success === true)
                  ? normalizeAnalysisApiResponse(cParsed.data, match)
                  : null;
                if (cNorm) {
                  setSelectedAnalysis(cNorm);
                  if (!cNorm.insufficientData) {
                    persistAnalysisCacheEntry(match.id, { timestamp: Date.now(), analysis: cNorm, rateLimitNote: null });
                  }
                  setAnalyses(prev => {
                    const idx = prev.findIndex(a => a.matchId === match.id);
                    if (idx >= 0) { const copy = [...prev]; copy[idx] = cNorm; return copy; }
                    return [cNorm, ...prev];
                  });
                  return;
                }
              }
            } catch {
              // Poursuit vers le message honnête ci-dessous
            }
          }
          setSelectedAnalysis(null);
          setSelectedAnalysisError(json?.message || 'Réponse incomplète du serveur pour cette analyse (aucune donnée inventée).');
        } else {
          const errJson: any = parsedAnalysisRes.ok ? parsedAnalysisRes.data : null;

          const isMissingRouteOnOldDeploy =
            res.status === 404 && (!errJson?.error) && String(errJson?.message || '').toLowerCase().includes('route introuvable');
          const apiMsg = errJson?.message || `Erreur football-data.org / serveur (HTTP ${res.status}).`;
          const isUpstreamFetchFailedOnOldDeploy =
            res.status >= 500 && /fetch failed/i.test(String(apiMsg));

          if (isMissingRouteOnOldDeploy || isUpstreamFetchFailedOnOldDeploy) {
            if (!localFallback.insufficientData) {
              setSelectedAnalysis(localFallback);
              setSelectedAnalysisError(
                isMissingRouteOnOldDeploy
                  ? `Route /api/analyses/${match.id} absente sur ce déploiement (HTTP 404) : calcul Poisson effectué uniquement sur les matchs terminés réels déjà chargés.`
                  : `Le serveur distant a renvoyé « ${apiMsg} » (HTTP ${res.status}) : calcul Poisson affiché uniquement à partir des matchs terminés réels déjà reçus (déployez la mise à jour serveur V4.0.6 pour corriger le fetch IPv4).`
              );
            } else {
              const hCount = localFallback.sampleSizes?.homeFinishedMatches ?? 0;
              const aCount = localFallback.sampleSizes?.awayFinishedMatches ?? 0;
              setSelectedAnalysis({
                ...localFallback,
                reason: isMissingRouteOnOldDeploy
                  ? `Le serveur Render actif ne dispose pas encore de /api/analyses/${match.id} (HTTP 404 Route introuvable) et l'historique récent ne contient que ${hCount} match(s) terminé(s) pour ${match.homeTeam.name} et ${aCount} pour ${match.awayTeam.name}. Déployez la mise à jour serveur sur GitHub/Render pour activer GET /v4/teams/{id}/matches.`
                  : `Le serveur distant a renvoyé HTTP ${res.status} (« ${apiMsg} ») lors de l'appel à football-data.org et l'historique local ne contient que ${hCount} match(s) terminé(s) pour ${match.homeTeam.name} et ${aCount} pour ${match.awayTeam.name}. Aucune statistique inventée.`
              });
              setSelectedAnalysisError(
                isMissingRouteOnOldDeploy
                  ? `Render exécute encore l'ancienne version sans /api/analyses/:matchId (HTTP 404 Route introuvable). Synchronisez le backend V4.0.7 sur GitHub/Render pour charger les 5 derniers matchs réels de ${match.homeTeam.name} (ID ${match.homeTeam.id}) et ${match.awayTeam.name} (ID ${match.awayTeam.id}).`
                  : `Erreur serveur Render HTTP ${res.status} (« ${apiMsg} ») lors de l'appel /api/analyses/${match.id}. Vérifiez le déploiement V4.0.7 sur Render puis réessayez.`
              );
            }
          } else {
            if (res.status === 429) {
              const waitSec = registerRateLimit(res, errJson);
              setSelectedAnalysis(null);
              setSelectedAnalysisError(`Limite API (HTTP 429) atteinte sur football-data.org — patientez ${waitSec}s avant de réessayer. ${apiMsg}`);
            } else {
              // Repli automatique par identifiants officiels des équipes sur 404/500 (sans saisie manuelle)
              if ((res.status === 404 || res.status >= 500) && match.homeTeam?.id > 0 && match.awayTeam?.id > 0) {
                try {
                  const customRes = await fetchWithTimeout(
                    `${base}/api/analyses/custom`,
                    {
                      method: 'POST',
                      headers: { ...singleHeaders, 'Content-Type': 'application/json' },
                      body: JSON.stringify({
                        homeTeamId: match.homeTeam.id,
                        awayTeamId: match.awayTeam.id,
                        homeTeamName: match.homeTeam.name,
                        awayTeamName: match.awayTeam.name
                      })
                    },
                    25000
                  );
                  if (customRes.ok) {
                    const cParsed = await safeParseApiJsonResponse(customRes, '/api/analyses/custom');
                    const cNorm = cParsed.ok && (cParsed.data?.status === 'OK' || cParsed.data?.success === true)
                      ? normalizeAnalysisApiResponse(cParsed.data, match)
                      : null;
                    if (cNorm) {
                      setSelectedAnalysis(cNorm);
                      if (!cNorm.insufficientData) {
                        persistAnalysisCacheEntry(match.id, { timestamp: Date.now(), analysis: cNorm, rateLimitNote: null });
                      }
                      setAnalyses(prev => {
                        const idx = prev.findIndex(a => a.matchId === match.id);
                        if (idx >= 0) { const copy = [...prev]; copy[idx] = cNorm; return copy; }
                        return [cNorm, ...prev];
                      });
                      return;
                    }
                  } else if (customRes.status === 429) {
                    const cErr = await safeParseApiJsonResponse(customRes, '/api/analyses/custom');
                    const waitSec = registerRateLimit(customRes, cErr.ok ? cErr.data : null);
                    setSelectedAnalysis(null);
                    setSelectedAnalysisError(`Limite API (HTTP 429) atteinte — patientez ${waitSec}s.`);
                    return;
                  }
                } catch {
                  // Conserve le message d'erreur honnête ci-dessous
                }
              }
              const statusLabel =
                errJson?.error === 'INVALID_API_KEY' || (res.status === 400 && /token|api key/i.test(String(apiMsg)))
                  ? 'Clé API football-data.org invalide ou refusée (HTTP 400)'
                  : res.status === 403
                  ? 'Accès refusé (HTTP 403) par football-data.org'
                  : res.status === 404
                  ? 'Match ou équipe introuvable (HTTP 404) sur football-data.org'
                  : `HTTP ${res.status}`;
              setSelectedAnalysis(null);
              setSelectedAnalysisError(`${statusLabel} : ${apiMsg}`);
            }
          }
        }
      } catch (err: any) {
        if (requestId !== latestAnalysisRequestRef.current) return;
        if (!localFallback.insufficientData) {
          setSelectedAnalysis(localFallback);
          setSelectedAnalysisError(`Erreur réseau : ${err.message}. Calcul Poisson basé sur l'historique réel en cache.`);
        } else {
          setSelectedAnalysis(null);
          setSelectedAnalysisError(`Erreur réseau lors de l'appel /api/analyses/${match.id} : ${err.message}`);
        }
      } finally {
        inFlightAnalysisPromiseRef.current.delete(match.id);
        if (requestId === latestAnalysisRequestRef.current) {
          setIsLoadingSelectedAnalysis(false);
        }
      }
    })();

    inFlightAnalysisPromiseRef.current.set(match.id, runPromise);
    return runPromise;
  };

  // Préchargement progressif doux des analyses (1 match toutes les 4.5s, max 10, stop immédiat sur HTTP 429)
  useEffect(() => {
    if (isLoadingMatches || matches.length === 0) return;
    if (rateLimitCooldownUntilRef.current > Date.now()) return;
    let cancelled = false;
    let timerId: number | null = null;
    const queue = matches
      .filter((m) => {
        if (!m || !m.id || m.competition?.code === 'BF1' || m.id >= 900_000_000) return false;
        const cached = clientAnalysisCacheRef.current.get(m.id);
        return !(cached && Date.now() - cached.timestamp < ANALYSIS_CACHE_TTL_MS);
      })
      .slice(0, 10);
    if (queue.length === 0) return;

    const runNext = async (idx: number) => {
      if (cancelled || idx >= queue.length) return;
      if (rateLimitCooldownUntilRef.current > Date.now()) return;
      const targetMatch = queue[idx];
      const existing = clientAnalysisCacheRef.current.get(targetMatch.id);
      if (existing && Date.now() - existing.timestamp < ANALYSIS_CACHE_TTL_MS) {
        timerId = window.setTimeout(() => void runNext(idx + 1), 300);
        return;
      }
      if (!inFlightAnalysisPromiseRef.current.has(targetMatch.id)) {
        try {
          const base = effectiveBaseUrl;
          const headers: Record<string, string> = { Accept: 'application/json' };
          if (ownerToken) headers.Authorization = `Bearer ${ownerToken}`;
          const res = await fetchWithTimeout(`${base}/api/analyses/${targetMatch.id}`, { headers }, 20000);
          if (cancelled) return;
          if (res.status === 429) {
            const parsed429 = await safeParseApiJsonResponse(res, `/api/analyses/${targetMatch.id}`);
            registerRateLimit(res, parsed429.ok ? parsed429.data : null);
            return;
          }
          if (res.ok) {
            const parsed = await safeParseApiJsonResponse(res, `/api/analyses/${targetMatch.id}`);
            const norm = parsed.ok && (parsed.data?.status === 'OK' || parsed.data?.success === true)
              ? normalizeAnalysisApiResponse(parsed.data, targetMatch)
              : null;
            if (norm && !norm.insufficientData) {
              persistAnalysisCacheEntry(targetMatch.id, {
                timestamp: Date.now(),
                analysis: norm,
                rateLimitNote: parsed.ok ? (parsed.data?.rateLimitNote || null) : null
              });
              setAnalyses(prev => {
                const existingIdx = prev.findIndex(a => a.matchId === targetMatch.id);
                if (existingIdx >= 0) {
                  const copy = [...prev];
                  copy[existingIdx] = norm;
                  return copy;
                }
                return [...prev, norm];
              });
            }
          }
        } catch {
          // Ne jamais perturber l'interface lors du préchargement silencieux
        }
      }
      if (!cancelled && rateLimitCooldownUntilRef.current <= Date.now()) {
        timerId = window.setTimeout(() => void runNext(idx + 1), 4500);
      }
    };

    timerId = window.setTimeout(() => void runNext(0), 3500);
    return () => {
      cancelled = true;
      if (timerId !== null) window.clearTimeout(timerId);
    };
  }, [matches, isLoadingMatches, effectiveBaseUrl, ownerToken]);

  // Calculs Bankroll
  const stats = useMemo(() => {
    let netProfit = 0;
    let totalStaked = 0;
    let wonCount = 0;
    let settledCount = 0;

    bets.forEach(b => {
      if (b.status === 'WON') {
        const profit = (b.stake * b.odds) - b.stake;
        netProfit += profit;
        totalStaked += b.stake;
        wonCount++;
        settledCount++;
      } else if (b.status === 'LOST') {
        netProfit -= b.stake;
        totalStaked += b.stake;
        settledCount++;
      }
    });

    const totalCapital = initialBankroll + netProfit;
    const roi = totalStaked > 0 ? (netProfit / totalStaked) * 100 : 0;
    const winRate = settledCount > 0 ? (wonCount / settledCount) * 100 : 0;

    return { totalCapital, netProfit, roi, winRate, count: bets.length };
  }, [bets, initialBankroll]);

  const analysisByMatchId = useMemo(() => {
    const map = new Map<number, MatchAnalysis>();
    for (const a of analyses) {
      if (a?.matchId) map.set(a.matchId, a);
    }
    if (selectedAnalysis?.matchId) {
      map.set(selectedAnalysis.matchId, selectedAnalysis);
    }
    return map;
  }, [analyses, selectedAnalysis]);

  const todayOuagaKey = serverTodayOuagaKey || getTodayOuagaDateKey();

  const homeAvailableDateKeys = useMemo(() => {
    const keySet = new Set<string>();
    keySet.add(todayOuagaKey);
    for (const m of matches) {
      const k = getMatchOuagaDateKey(m);
      if (k && k >= todayOuagaKey) keySet.add(k);
    }
    return Array.from(keySet).sort((a, b) => a.localeCompare(b));
  }, [matches, todayOuagaKey]);

  const nextAvailableMatchDay = useMemo(() => {
    const futureKeys = homeAvailableDateKeys.filter(
      (k) => k > todayOuagaKey && matches.some((m) => getMatchOuagaDateKey(m) === k)
    );
    const nextKey = futureKeys[0] || null;
    if (!nextKey) return null;
    const count = matches.filter((m) => getMatchOuagaDateKey(m) === nextKey).length;
    return {
      dateKey: nextKey,
      count,
      chip: formatDateChipDisplay(nextKey, todayOuagaKey)
    };
  }, [homeAvailableDateKeys, matches, todayOuagaKey]);

  const availableDateKeys = useMemo(() => {
    const keySet = new Set<string>();
    keySet.add(todayOuagaKey);
    for (const m of matches) {
      const k = getMatchOuagaDateKey(m);
      if (k) keySet.add(k);
    }
    for (const hm of historyMatches) {
      const k = getMatchOuagaDateKey(hm);
      if (k) keySet.add(k);
    }
    const futureOrToday = Array.from(keySet)
      .filter((k) => k >= todayOuagaKey)
      .sort((a, b) => a.localeCompare(b));
    const past = Array.from(keySet)
      .filter((k) => k < todayOuagaKey)
      .sort((a, b) => b.localeCompare(a));
    return [...futureOrToday, ...past];
  }, [matches, historyMatches, todayOuagaKey]);

  const featuredGrandMatches = useMemo(() => {
    const dateScoped =
      selectedDateFilter === 'ALL'
        ? matches
        : matches.filter((m) => getMatchOuagaDateKey(m) === selectedDateFilter);
    const effectiveScoped =
      dateScoped.length > 0
        ? dateScoped
        : selectedDateFilter === todayOuagaKey && matches.length > 0
        ? matches.filter((m) => getMatchOuagaDateKey(m) >= todayOuagaKey)
        : dateScoped;
    const pool = effectiveScoped.filter((m) => {
      const g = getMatchStatusMeta(m.status).group;
      return g === 'LIVE' || g === 'UPCOMING';
    });
    const basePool = pool.length > 0 ? pool : effectiveScoped;
    return [...basePool]
      .sort((a, b) => {
        const aLive = getMatchStatusMeta(a.status).group === 'LIVE' ? 0 : 1;
        const bLive = getMatchStatusMeta(b.status).group === 'LIVE' ? 0 : 1;
        if (aLive !== bLive) return aLive - bLive;
        if (dateScoped.length === 0) {
          const dayDiff = getMatchOuagaDateKey(a).localeCompare(getMatchOuagaDateKey(b));
          if (dayDiff !== 0) return dayDiff;
        }
        const pDiff =
          getCompetitionPriority(a.competition?.code, a.competition?.name) -
          getCompetitionPriority(b.competition?.code, b.competition?.name);
        if (pDiff !== 0) return pDiff;
        return new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime();
      });
  }, [matches, selectedDateFilter, todayOuagaKey]);

  // Authentification Propriétaire sécurisée côté serveur (POST /api/vip/owner-verify)
  const handleOwnerLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setOwnerAuthError(null);
    setVipSuccessNotice(null);

    const idVal = ownerIdentifierInput.trim();
    const passVal = ownerPasscodeInput.trim();
    if (!idVal || !passVal) {
      setOwnerAuthError('Renseignez votre identifiant Propriétaire (ARON73 / DRABO ARON) et votre code secret.');
      return;
    }

    setOwnerAuthLoading(true);
    try {
      const verifyPayload = {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          identifier: idVal,
          passcode: passVal,
          code: passVal,
          accessCode: passVal,
          ownerAccessCode: passVal,
          ownerCode: passVal,
          adminCode: passVal
        })
      };
      let usedBase = effectiveBaseUrl;
      let usedLocalFallback = false;
      let res: Response | null = null;
      let primaryVipVerifyWas404 = false;
      try {
        res = await fetchWithTimeout(`${effectiveBaseUrl}/api/vip/owner-verify`, verifyPayload, 35000);
        if (res.status === 404 || res.status === 405) {
          primaryVipVerifyWas404 = true;
          res = await fetchWithTimeout(`${effectiveBaseUrl}/api/owner/verify`, verifyPayload, 35000);
          if (res.status === 404 || res.status === 405) {
            res = await fetchWithTimeout(`${effectiveBaseUrl}/api/owner/access`, verifyPayload, 35000);
          }
        }
      } catch {
        res = null;
      }
      const shouldTryLocalOwnerVerify =
        !IS_HOSTED_ON_RENDER &&
        Boolean(effectiveBaseUrl) &&
        (!res || res.status === 404 || (primaryVipVerifyWas404 && !res.ok));
      if (shouldTryLocalOwnerVerify) {
        try {
          const localRes = await fetchWithTimeout('/api/vip/owner-verify', verifyPayload, 25000);
          if (localRes.status !== 404) {
            res = localRes;
            usedBase = '';
            usedLocalFallback = true;
          }
        } catch {
          // Conserver la réponse Render si le serveur local n'est pas joignable
        }
      }
      if (!res) {
        throw new Error('Serveur injoignable');
      }
      const parsedOwner = await safeParseApiJsonResponse(res, '/api/vip/owner-verify');
      const json = parsedOwner.ok ? parsedOwner.data : null;
      const resolvedToken = json?.ownerToken || json?.token;
      const resolvedIsOwner = json?.isOwner === true || json?.owner === true;
      const resolvedRole = String(json?.role || (resolvedIsOwner ? 'ADMIN' : '')).toUpperCase();
      const resolvedVipLifetime =
        json?.vipLifetime === true ||
        json?.vipUnlimited === true ||
        json?.vipPlan === 'ADMIN_LIFETIME' ||
        json?.vip === 'ADMIN_LIFETIME' ||
        (resolvedIsOwner && resolvedRole === 'ADMIN');
      const resolvedPaymentBypassed = json?.paymentBypassed !== false && json?.requiresPayment !== true && json?.paymentRequired !== true;
      if (res.ok && resolvedIsOwner && resolvedRole === 'ADMIN' && resolvedVipLifetime && resolvedPaymentBypassed && resolvedToken) {
        ownerAuthBaseRef.current = usedBase;
        setOwnerToken(resolvedToken);
        setIsOwnerAdmin(true);
        try {
          localStorage.setItem('drabo73_owner_token', resolvedToken);
        } catch {}
        setOwnerPasscodeInput('');
        setOwnerAuthError(null);
        setOwnerAuthMeta({ ownerPasscodeConfigured: true, ownerSetupRequired: false, ownerAuthMode: json.ownerAuthMode });
        setVipSuccessNotice(
          'Compte Propriétaire DRABO ARON / ARON73 authentifié : ADMIN • VIP ILLIMITÉ (ACTIF À VIE) sans paiement ni code VIP.'
        );
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#D4AF37', '#F5D77F', '#FFFFFF']
        });
        const targetAfterAuth = usedLocalFallback ? 'local' : undefined;
        await fetchAdminSubscriptions(targetAfterAuth, resolvedToken);
        await fetchServerCoupons(resolvedToken, targetAfterAuth);
        void runFiveEndpointDiagnostics(targetAfterAuth);
      } else {
        ownerAuthBaseRef.current = null;
        setOwnerToken(null);
        setIsOwnerAdmin(false);
        setOwnerAuthError(json?.message || (!parsedOwner.ok ? parsedOwner.errorMessage : `Authentification refusée (HTTP ${res.status}).`));
      }
    } catch (err: any) {
      setOwnerAuthError(`Impossible de joindre le serveur pour vérifier l'identité : ${err.message}`);
    } finally {
      setOwnerAuthLoading(false);
    }
  };

  // Activation code VIP standard côté serveur (rôle USER uniquement — le Propriétaire ARON73 n'a jamais besoin de code VIP)
  const handleActivateVipCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setVipCodeError(null);
    setVipSuccessNotice(null);

    const raw = vipCodeInput.trim();
    if (!raw) {
      setVipCodeError('Veuillez saisir un code VIP.');
      return;
    }

    if (isOwnerIdentifier(raw) || isReservedOwnerInput(raw)) {
      setOwnerIdentifierInput(raw);
      setVipCodeInput('');
      setVipCodeError(null);
      setOwnerAuthError('Compte Propriétaire ARON73 reconnu : aucun code VIP ni paiement Orange/Moov Money n\'est requis. Saisissez uniquement votre code secret Propriétaire ci-dessus.');
      ownerPasscodeInputRef.current?.focus();
      return;
    }

    try {
      const cleanCode = raw.replace(/\s+/g, '').toUpperCase();
      let res: Response | null = null;
      let parsedCode: Awaited<ReturnType<typeof safeParseApiJsonResponse>> | null = null;
      for (const ep of ['/api/vip/activate-code', '/api/vip/verify', '/api/vip/validate']) {
        res = await fetchWithTimeout(`${effectiveBaseUrl}${ep}`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ code: cleanCode, vipCode: cleanCode })
        }, 25000);
        parsedCode = await safeParseApiJsonResponse(res, ep);
        if (res.status !== 404) break;
      }
      const json = parsedCode?.ok ? parsedCode.data : null;
      if (res && res.ok && json?.success) {
        const normalizedCode = String(json.code || cleanCode).trim().toUpperCase();
        setIsVip(true);
        setActiveVipCode(normalizedCode);
        try {
          localStorage.setItem('drabo73_is_vip', 'true');
          localStorage.setItem('drabo73_vip_code', normalizedCode);
        } catch {}
        setVipCodeInput('');
        setVipSuccessNotice(json.message || 'Pass VIP activé ! « LA CONFIANCE RESTE »');
        confetti({
          particleCount: 80,
          spread: 60,
          origin: { y: 0.6 },
          colors: ['#D4AF37', '#F5D77F', '#FFFFFF']
        });
        void fetchServerCoupons(null, undefined, undefined, normalizedCode);
      } else if (res?.status === 404) {
        setVipCodeError(
          'Service de validation VIP (/api/vip/activate-code) introuvable sur Render (HTTP 404). Synchronisez le backend V4.0.7 sur GitHub/Render.'
        );
      } else {
        setVipCodeError(
          json?.message ||
            (parsedCode && !parsedCode.ok
              ? parsedCode.errorMessage
              : 'Code VIP invalide. Contactez l\'assistance WhatsApp ou souscrivez un pass officiel.')
        );
      }
    } catch (err: any) {
      setVipCodeError(`Erreur serveur lors de la validation du code : ${err.message}`);
    }
  };

  const openSubscriptionModal = (plan: VipPlan, preferredMethod?: 'ORANGE_MONEY' | 'WAVE') => {
    const nextMethod = preferredMethod || paymentMethod;
    setSelectedPlan(plan);
    setPaymentMethod(nextMethod);
    setPaymentReference(generateClientPaymentRef(nextMethod));
    setPaymentSuccessMessage(null);
    setPaymentErrorMessage(null);
    setProofUploadError(null);
    setLastSubmittedSub(null);
    setShowSubscriptionModal(true);
  };

  const handleSelectPaymentMethod = (nextMethod: 'ORANGE_MONEY' | 'WAVE') => {
    setPaymentMethod(nextMethod);
    setPaymentReference(generateClientPaymentRef(nextMethod));
  };

  const copyTextToClipboard = async (text: string): Promise<boolean> => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(text);
        return true;
      }
    } catch {}
    try {
      const textarea = document.createElement('textarea');
      textarea.value = text;
      textarea.style.position = 'fixed';
      textarea.style.opacity = '0';
      document.body.appendChild(textarea);
      textarea.select();
      const ok = document.execCommand('copy');
      document.body.removeChild(textarea);
      return ok;
    } catch {
      return false;
    }
  };

  const handleCopyReceivingPhone = async (key: string) => {
    const ok = await copyTextToClipboard(OFFICIAL_RECEIVING_PHONE_DISPLAY);
    if (ok) {
      setCopiedWalletKey(key);
      setTimeout(() => setCopiedWalletKey((curr) => (curr === key ? null : curr)), 2200);
    }
  };

  const handleCopyPaymentRef = async () => {
    const ok = await copyTextToClipboard(paymentReference);
    if (ok) {
      setCopiedPaymentRef(true);
      setTimeout(() => setCopiedPaymentRef(false), 2200);
    }
  };

  const handleProofFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    setProofUploadError(null);
    const file = e.target.files?.[0];
    if (!file) return;
    if (!['image/png', 'image/jpeg', 'image/webp'].includes(file.type)) {
      setProofUploadError('Format non supporté. Choisissez une image PNG, JPEG ou WEBP.');
      e.target.value = '';
      return;
    }
    if (file.size > 6 * 1024 * 1024) {
      setProofUploadError('Image trop volumineuse (max 6 Mo avant compression).');
      e.target.value = '';
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      const rawDataUrl = typeof reader.result === 'string' ? reader.result : '';
      if (!rawDataUrl) {
        setProofUploadError('Impossible de lire le fichier image.');
        return;
      }
      if (rawDataUrl.length <= 800_000 && ALLOWED_CLIENT_PROOF_DATA_URL.test(rawDataUrl)) {
        setProofImageData(rawDataUrl);
        setProofFileName(file.name);
        return;
      }
      const img = new Image();
      img.onload = () => {
        const maxWidth = 1080;
        const scale = img.width > maxWidth ? maxWidth / img.width : 1;
        const canvas = document.createElement('canvas');
        canvas.width = Math.max(1, Math.round(img.width * scale));
        canvas.height = Math.max(1, Math.round(img.height * scale));
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          setProofUploadError('Compression image indisponible sur ce navigateur.');
          return;
        }
        ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
        const compressed = canvas.toDataURL('image/jpeg', 0.78);
        if (compressed.length > 850_000) {
          setProofUploadError('La capture reste trop lourde après compression (max 600 Ko).');
          return;
        }
        setProofImageData(compressed);
        setProofFileName(file.name.replace(/\.[^.]+$/, '.jpg'));
      };
      img.onerror = () => setProofUploadError('Image invalide ou corrompue.');
      img.src = rawDataUrl;
    };
    reader.onerror = () => setProofUploadError('Erreur lors de la lecture du fichier.');
    reader.readAsDataURL(file);
  };

  // Soumission souscription Orange Money / Wave vers le serveur (PENDING_VALIDATION uniquement, zéro confirmation auto)
  const handleSubmitSubscription = async (e: React.FormEvent) => {
    e.preventDefault();
    setPaymentErrorMessage(null);
    if (!subscriberName.trim() || !subscriberPhone.trim() || !transactionRef.trim()) {
      setPaymentErrorMessage('Veuillez remplir tous les champs obligatoires (Nom, Téléphone, Référence de transaction).');
      return;
    }

    if (
      isReservedOwnerInput(subscriberName) ||
      isReservedOwnerInput(subscriberPhone) ||
      isReservedOwnerInput(transactionRef) ||
      isReservedOwnerInput(proofNote)
    ) {
      setPaymentErrorMessage('Identité ou numéro portefeuille Propriétaire DRABO ARON / ARON73 protégé : non autorisé pour une souscription publique.');
      return;
    }

    setSubmittingPayment(true);
    try {
      const res = await fetchWithTimeout(`${effectiveBaseUrl}/api/vip/subscribe`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          name: subscriberName,
          phone: subscriberPhone,
          plan: selectedPlan.id,
          paymentMethod,
          paymentReference,
          transactionRef,
          proofNote: proofNote.trim() || undefined,
          proofFileName: proofImageData ? proofFileName : undefined,
          proofImageData: proofImageData || undefined
        })
      }, 25000);

      const parsedSub = await safeParseApiJsonResponse(res, '/api/vip/subscribe');
      if (parsedSub.ok && (parsedSub.data.success || parsedSub.data.status === 'OK')) {
        const sub = parsedSub.data.subscription || {};
        const confirmedRef = String(sub.paymentReference || parsedSub.data.paymentReference || paymentReference);
        setLastSubmittedSub({
          id: String(sub.id || ''),
          paymentReference: confirmedRef,
          paymentMethod: String(sub.paymentMethod || paymentMethod),
          priceFCFA: Number(sub.priceFCFA || selectedPlan.priceFCFA),
          status: String(sub.status || 'PENDING_VALIDATION'),
          hasProof: Boolean(sub.hasProofImage || proofNote.trim())
        });
        setPaymentSuccessMessage(
          `Demande enregistrée (Réf : ${confirmedRef}) avec le statut PENDING_VALIDATION. Aucune confirmation automatique : seul ADMIN ARON73 peut confirmer le paiement et activer votre Pass VIP.`
        );
        setTransactionRef('');
        setProofNote('');
        setProofFileName('');
        setProofImageData(null);
      } else {
        setPaymentErrorMessage(parsedSub.ok ? (parsedSub.data.message || 'Erreur lors de l\'enregistrement.') : parsedSub.errorMessage);
      }
    } catch (err: any) {
      setPaymentErrorMessage(`Erreur de transmission serveur (${effectiveBaseUrl || 'local'}) : ${err.message}`);
    } finally {
      setSubmittingPayment(false);
    }
  };

  // Navigation fluide et réactive entre les 9 écrans
  const navigateToPhoneScreen = (
    targetScreen: 'home' | 'matches' | 'analyses' | 'pronos' | 'history' | 'bankroll' | 'vip' | 'settings' | 'support' | 'lab'
  ) => {
    setShowPhoneMenu(false);
    setPhoneScreen(targetScreen);
    if (
      (targetScreen === 'matches' || targetScreen === 'analyses' || targetScreen === 'history' || targetScreen === 'pronos') &&
      matches.length === 0 &&
      historyMatches.length === 0 &&
      !isLoadingMatches &&
      rateLimitCooldownUntilRef.current <= Date.now()
    ) {
      void fetchMatchesAndAnalyses();
      return;
    }
    if (
      targetScreen === 'analyses' &&
      !selectedAnalysis &&
      !isLoadingSelectedAnalysis &&
      rateLimitCooldownUntilRef.current <= Date.now()
    ) {
      const pool = matches.length > 0 ? matches : historyMatches;
      if (pool.length > 0) {
        const chosen = pool.find((m) => m.id === selectedAnalysisMatchId) || pool[0];
        void selectMatchForAnalysis(chosen, false);
      }
    }
  };

  // Ajout ou modification d'un pari personnel Bankroll
  const openAddBetModal = () => {
    setEditingBetId(null);
    setNewBetTitle('');
    setNewBetSelection('');
    setNewBetOdds('1.85');
    setNewBetStake(String(defaultStake));
    setNewBetStatus('PENDING');
    setShowAddBetModal(true);
  };

  const openEditBetModal = (bet: BetRecord) => {
    setEditingBetId(bet.id);
    setNewBetTitle(bet.title);
    setNewBetSelection(bet.selection);
    setNewBetOdds(String(bet.odds));
    setNewBetStake(String(bet.stake));
    setNewBetStatus(bet.status);
    setShowAddBetModal(true);
  };

  const handleAddBet = (e: React.FormEvent) => {
    e.preventDefault();
    if (!newBetTitle.trim()) return;

    const parsedOdds = Math.max(1.01, parseFloat(newBetOdds) || 1.85);
    const parsedStake = Math.max(1, parseFloat(newBetStake) || defaultStake);

    if (editingBetId) {
      setBets((prev) =>
        prev.map((b) =>
          b.id === editingBetId
            ? {
                ...b,
                title: newBetTitle.trim(),
                selection: newBetSelection.trim() || 'Sélection personnalisée',
                odds: parsedOdds,
                stake: parsedStake,
                status: newBetStatus
              }
            : b
        )
      );
    } else {
      const newBet: BetRecord = {
        id: 'bet_' + Date.now(),
        title: newBetTitle.trim(),
        selection: newBetSelection.trim() || 'Sélection personnalisée',
        odds: parsedOdds,
        stake: parsedStake,
        status: newBetStatus,
        date: new Date().toLocaleDateString('fr-FR')
      };
      setBets((prev) => [newBet, ...prev]);
    }

    setShowAddBetModal(false);
    setEditingBetId(null);
    setNewBetTitle('');
    setNewBetSelection('');
  };

  const handleUpdateBetStatus = (id: string, status: 'PENDING' | 'WON' | 'LOST') => {
    setBets((prev) => prev.map((b) => (b.id === id ? { ...b, status } : b)));
  };

  const handleDeleteBet = (id: string) => {
    setBets((prev) => prev.filter((b) => b.id !== id));
  };

  const handleUpdateInitialCapital = (rawVal: string) => {
    const parsed = Number(rawVal);
    if (Number.isFinite(parsed) && parsed >= 0) {
      setInitialBankroll(parsed);
      setCapitalInput(String(parsed));
    }
  };

  const triggerArchiveDownload = async (urlPath: string, fileName: string, fallbackAndroidGen = false) => {
    try {
      const response = await fetch(urlPath);
      const ct = response.headers.get('content-type') || '';
      if (response.ok && !ct.includes('text/html')) {
        const blob = await response.blob();
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        return;
      }
    } catch {}

    if (fallbackAndroidGen) {
      try {
        const JSZipModule = await import('jszip');
        const JSZip = JSZipModule.default || JSZipModule;
        const filesMap = await loadAndroidFiles();
        const zip = new JSZip();

        Object.values(filesMap).forEach(file => {
          zip.file(file.path, file.content);
        });

        const blob = await zip.generateAsync({ type: 'blob' });
        const url = window.URL.createObjectURL(blob);
        const a = document.createElement('a');
        a.href = url;
        a.download = fileName;
        document.body.appendChild(a);
        a.click();
        document.body.removeChild(a);
        window.URL.revokeObjectURL(url);
        return;
      } catch (err) {
        console.error('Erreur génération ZIP:', err);
      }
    }

    const a = document.createElement('a');
    a.href = urlPath;
    a.download = fileName;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
  };

  // Téléchargement ZIP Android V4.0.7 (versionCode 17)
  const handleDownloadZip = async () =>
    triggerArchiveDownload('/DRABO73-ANDROID-V4.0.7.zip', 'DRABO73-ANDROID-V4.0.7.zip', true);

  const handleDownloadBackendFixZip = async () =>
    triggerArchiveDownload('/DRABO73-SERVEUR-V4.0.1.zip', 'DRABO73-SERVEUR-V4.0.1.zip', false);

  const handleDownloadApk = async () =>
    triggerArchiveDownload('/DRABO73-VIP-PRONOS-v4.0.0.apk', 'DRABO73-VIP-PRONOS-v4.0.0.apk', true);

  const handleCopyCode = () => {
    const file = androidFilesMap?.[selectedFilePath];
    if (file) {
      navigator.clipboard.writeText(file.content);
      setCopiedCode(true);
      setTimeout(() => setCopiedCode(false), 2000);
    }
  };

  const fileList = useMemo(() => {
    const all = androidFilesMap ? Object.values(androidFilesMap) : [];
    if (!searchFilter.trim()) return all;
    return all.filter(f => f.path.toLowerCase().includes(searchFilter.toLowerCase()));
  }, [androidFilesMap, searchFilter]);

  const selectedFile = androidFilesMap?.[selectedFilePath] || fileList[0];

  return (
    <div className="min-h-screen bg-[#070709] text-gray-100 flex flex-col font-sans selection:bg-[#d4af37] selection:text-black">
      {/* Top Luxury Header */}
      <header className="border-b border-[#242116] bg-[#0c0c10]/95 backdrop-blur sticky top-0 z-50 px-4 lg:px-8 py-3.5">
        <div className="max-w-7xl mx-auto flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#f5d77f] via-[#d4af37] to-[#8d6d12] flex items-center justify-center shadow-lg shadow-[#d4af37]/20 border border-[#fff2be]/40 text-black font-black text-xl">
              D
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-lg lg:text-xl font-black tracking-wide text-white flex items-center gap-2">
                  DRABO73 <span className="text-[#f3cf55]">VIP PRONOS</span>
                </h1>
                <span className="text-[10px] uppercase font-bold tracking-wider px-2 py-0.5 rounded bg-[#2a220f] border border-[#d4af37]/50 text-[#f5d77f]">
                  Android 12–14+
                </span>
              </div>
              <p className="text-xs text-[#d4af37] font-semibold tracking-wide">
                « LA CONFIANCE RESTE » • Serveur Render Connecté
              </p>
            </div>
          </div>

          {/* Navigation Controls */}
          <div className="flex items-center gap-1.5 bg-[#141419] p-1 rounded-xl border border-[#2b2719] flex-wrap">
            <button
              onClick={() => setActiveWorkspaceTab('simulator')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'simulator'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Smartphone className="w-3.5 h-3.5" />
              <span>Simulateur Android</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('fifa_esports')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'fifa_esports'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-[#f5d77f] hover:text-white'
              }`}
            >
              <Gamepad2 className="w-3.5 h-3.5" />
              <span>FIFA ESPORTS</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('team_intel')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'team_intel'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-[#f5d77f] hover:text-white'
              }`}
            >
              <Users className="w-3.5 h-3.5" />
              <span>Renseignements Équipes</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('exact_scores')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'exact_scores'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-[#f5d77f] hover:text-white'
              }`}
            >
              <Trophy className="w-3.5 h-3.5" />
              <span>Scores Exacts Réels</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('render_diagnostic')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'render_diagnostic'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Server className="w-3.5 h-3.5" />
              <span>Diagnostic Render</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('code')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'code'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Code2 className="w-3.5 h-3.5" />
              <span>Projet Android (80 fichiers)</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('github_render')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'github_render'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Activity className="w-3.5 h-3.5" />
              <span>GitHub / Render Sync</span>
            </button>

            <button
              onClick={() => setActiveWorkspaceTab('apk_guide')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                activeWorkspaceTab === 'apk_guide'
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black shadow-md'
                  : 'text-gray-400 hover:text-white'
              }`}
            >
              <Terminal className="w-3.5 h-3.5" />
              <span>Guide APK</span>
            </button>
          </div>

          {/* Actions APK V4.0.6 (versionCode 16), GitHub OAuth & ZIP Android */}
          <div className="flex items-center gap-2 flex-wrap">
            <button
              type="button"
              onClick={() => setActiveWorkspaceTab('github_render')}
              className={`flex items-center gap-1.5 px-3.5 py-2 rounded-xl text-xs font-bold border transition-all ${
                githubHeaderState.connected
                  ? 'bg-[#10241a] hover:bg-[#153123] text-emerald-300 border-emerald-500/60'
                  : 'bg-[#1f190d] hover:bg-[#2c2312] text-[#f5d77f] border-[#d4af37]/60'
              }`}
            >
              <Globe className="w-3.5 h-3.5" />
              <span>
                {githubHeaderState.connected
                  ? `GitHub Connecté${githubHeaderState.login ? ` (@${githubHeaderState.login})` : ''}`
                  : 'Connecter GitHub'}
              </span>
            </button>
            <a
              href="https://github.com/arondrabo5-arch/DRABO73-ANDROID/actions"
              target="_blank"
              rel="noopener noreferrer"
              title="Builds GitHub Actions pour DRABO73 VIP PRONOS V4.0.7 (versionCode 17)"
              className="flex items-center gap-1.5 bg-[#1b1810] hover:bg-[#2a2414] text-[#f5d77f] px-3.5 py-2 rounded-xl text-xs font-bold border border-[#d4af37]/50 transition-all"
            >
              <Download className="w-3.5 h-3.5" />
              <span>APK V4.0.7 (v17)</span>
            </a>

            <button
              onClick={handleDownloadZip}
              className="flex items-center gap-2 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 active:scale-95 text-black px-4 py-2 rounded-xl text-xs font-bold shadow-lg shadow-[#d4af37]/20 transition-all border border-[#fff2be]/40"
            >
              <Download className="w-4 h-4 text-black" />
              <span>DRABO73-ANDROID-V4.0.7.zip</span>
            </button>
          </div>
        </div>
      </header>

      {/* Bandeau visible Codes Promo & Support WhatsApp */}
      <PromoCodesBar />

      {/* Main Content Area */}
      <main className="flex-1 max-w-7xl mx-auto w-full p-4 lg:p-6">
        {/* ================= ONGLET 1 : SIMULATEUR ANDROID DRABO73 ================= */}
        {activeWorkspaceTab === 'simulator' && (
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-8 items-start">
            {/* Colonne Gauche : Menus & Contrôles Rapides */}
            <div className="lg:col-span-5 space-y-4">
              {/* Carte Présentation */}
              <div className="bg-[#121217] border border-[#2d2719] rounded-2xl p-5 shadow-xl relative overflow-hidden">
                <div className="flex items-center gap-2 text-[#f3cf55] text-xs font-bold uppercase tracking-wider mb-2">
                  <Crown className="w-4 h-4" />
                  <span>Projet Android Officiel DRABO73</span>
                </div>
                <h2 className="text-xl font-black text-white mb-1">
                  DRABO73 VIP PRONOS
                </h2>
                <p className="text-xs text-[#d4af37] font-semibold mb-3">
                  « LA CONFIANCE RESTE »
                </p>
                <p className="text-xs text-gray-300 leading-relaxed mb-4">
                  Application connectée à votre serveur Render avec gestion sécurisée de l'API <strong className="text-white">football-data.org v4</strong>. Abonnements Orange Money et Moov Money intégrés.
                </p>

                {/* Statut Serveur Render en direct (Aucun statut fictif) */}
                <div className="bg-[#0b0b0e] p-3 rounded-xl border border-[#262114] space-y-2 mb-4">
                  <div className="flex items-center justify-between text-xs">
                    <span className="text-gray-400">Serveur Render :</span>
                    {(() => {
                      const dataAgeMs = lastMatchesFetchAtRef.current > 0 ? Date.now() - lastMatchesFetchAtRef.current : 0;
                      const isDataStale = lastDataOrigin === 'stale' || (lastMatchesFetchAtRef.current > 0 && dataAgeMs > 30 * 60 * 1000);
                      if (!renderDirectStatus) {
                        return <span className="font-mono text-[#f5d77f] font-bold">Vérification...</span>;
                      }
                      if (renderDirectStatus.state === 'NETWORK_ERROR' || renderDirectStatus.httpStatus === 0) {
                        return <span className="font-mono text-red-400 font-bold">ERREUR RÉSEAU</span>;
                      }
                      if (!renderDirectStatus.ok) {
                        return <span className="font-mono text-red-400 font-bold">CLÉ API / ERREUR ({renderDirectStatus.httpStatus})</span>;
                      }
                      if (isDataStale || renderDirectStatus.state === 'STALE_DATA') {
                        return <span className="font-mono text-amber-300 font-bold">DONNÉES PÉRIMÉES</span>;
                      }
                      if (lastDataOrigin === 'cache' || renderDirectStatus.state === 'CACHE_LOCAL') {
                        return <span className="font-mono text-sky-300 font-bold">CACHE LOCAL (HTTP {renderDirectStatus.httpStatus})</span>;
                      }
                      return (
                        <span className="font-mono text-[#10b981] font-bold flex items-center gap-1.5">
                          <span className="w-2 h-2 rounded-full bg-[#10b981]" />
                          SERVEUR LIVE (HTTP {renderDirectStatus.httpStatus} • {pingLatencyMs ?? renderDirectStatus.latencyMs} ms)
                        </span>
                      );
                    })()}
                  </div>
                  <div className="text-[11px] font-mono text-gray-400 truncate">
                    https://drabo73-we6c.onrender.com
                  </div>
                  <div className="flex items-center justify-between text-[11px] pt-1 border-t border-[#1f1b13]">
                    <span className="text-gray-400">Flux Football :</span>
                    <span className="text-[#f5d77f] font-semibold">
                      football-data.org v4 (Zéro Démo)
                    </span>
                  </div>
                </div>

                {/* 10 Raccourcis Rapides de navigation du smartphone */}
                <div className="space-y-1.5">
                  <div className="text-xs font-bold text-gray-400 mb-2">10 Écrans de l&apos;application :</div>
                  <div className="grid grid-cols-3 gap-1.5 text-[11px]">
                    <button
                      onClick={() => navigateToPhoneScreen('home')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'home' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      1. Accueil
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('matches')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'matches' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      2. Football
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('analyses')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'analyses' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      3. Analyses
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('vip')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'vip' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      4. VIP / Admin
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('pronos')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'pronos' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      5. Combinés
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('history')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'history' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      6. Historique
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('bankroll')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'bankroll' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      7. Bankroll
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('settings')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'settings' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      8. Paramètres
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('support')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left ${phoneScreen === 'support' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#181822] text-gray-300 hover:text-white'}`}
                    >
                      9. Support
                    </button>
                    <button
                      onClick={() => navigateToPhoneScreen('lab')}
                      className={`p-2 rounded-lg font-semibold transition-all text-left col-span-2 ${phoneScreen === 'lab' ? 'bg-[#d4af37] text-black font-bold' : 'bg-[#1b170e] text-[#f5d77f] border border-[#d4af37]/30 hover:bg-[#251f12]'}`}
                    >
                      10. LABORATOIRE VIP (7 moteurs)
                    </button>
                  </div>
                </div>
              </div>

              {/* Contrôleur VIP & Souscription */}
              <div className="bg-[#121217] border border-[#2d2719] rounded-2xl p-4 shadow-xl flex items-center justify-between gap-3">
                <div>
                  <div className="text-xs font-bold text-white flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#d4af37]" />
                    <span>Statut Membre &amp; Propriétaire</span>
                  </div>
                  <div className="text-[11px] text-gray-400">
                    {isOwnerAdmin ? (
                      <span className="text-[#f5d77f] font-bold">👑 ADMIN • VIP ILLIMITÉ (ACTIF À VIE — DRABO ARON / ARON73 • Sans paiement)</span>
                    ) : hasVipAccess ? (
                      <span className="text-[#10b981] font-bold">Pass VIP Actif ⭐ (Membre)</span>
                    ) : (
                      <span className="text-gray-400">Accès Public (Free)</span>
                    )}
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => setPhoneScreen('vip')}
                    className="px-3 py-1.5 rounded-xl text-xs font-bold bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black"
                  >
                    {isOwnerAdmin ? 'ADMIN • VIP ILLIMITÉ' : 'Espace VIP / Owner'}
                  </button>

                  {!isOwnerAdmin && (
                    <button
                      onClick={() => setShowSubscriptionModal(true)}
                      className="px-3 py-1.5 rounded-xl text-xs font-bold bg-[#261f0e] border border-[#d4af37]/60 text-[#f5d77f] hover:bg-[#382d12]"
                    >
                      Souscrire FCFA
                    </button>
                  )}
                </div>
              </div>
            </div>

            {/* Colonne Droite : Smartphone Android Virtuel */}
            <div className="lg:col-span-7 flex justify-center">
              <div className="w-full max-w-[390px] h-[780px] bg-[#000000] rounded-[48px] p-3 shadow-2xl shadow-[#d4af37]/10 border-[5px] border-[#252219] relative flex flex-col overflow-hidden">
                {/* Punch Hole Camera */}
                <div className="absolute top-4 left-1/2 -translate-x-1/2 flex items-center gap-2 z-50">
                  <div className="w-3 h-3 rounded-full bg-[#0a0a0c] border border-[#1f1d18]" />
                </div>

                {/* Android Status Bar */}
                <div className="pt-2 px-6 pb-1 flex items-center justify-between text-[11px] text-gray-400 font-mono select-none z-40 bg-[#0b0b0d]">
                  <span>20:45</span>
                  <div className="flex items-center gap-1.5">
                    <span className="text-[9px] font-bold text-[#d4af37]">5G</span>
                    <div className="w-4 h-2 rounded-sm border border-gray-400 flex items-center p-0.5">
                      <div className="h-full w-full bg-[#d4af37] rounded-xs" />
                    </div>
                  </div>
                </div>

                {/* Écran Interne du Smartphone */}
                <div className="flex-1 bg-[#0b0b0d] text-gray-100 flex flex-col overflow-hidden rounded-[36px] relative">
                  {/* En-tête DRABO73 avec Menu et Solde */}
                  <div className="bg-[#121217] border-b border-[#282215] px-3 py-2 flex items-center justify-between gap-2 shrink-0 relative z-30">
                    <div className="flex items-center gap-2 min-w-0">
                      <button
                        type="button"
                        onClick={() => setShowPhoneMenu(v => !v)}
                        aria-label="Ouvrir le menu DRABO73"
                        className="w-9 h-9 rounded-xl bg-[#1a1a22] border border-[#322a19] text-[#f5d77f] flex items-center justify-center hover:border-[#d4af37] active:scale-95 transition-all shrink-0"
                      >
                        {showPhoneMenu ? <X className="w-4 h-4" /> : <Menu className="w-4 h-4" />}
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPhoneScreen('home')}
                        className="flex items-center gap-2 text-left min-w-0"
                      >
                        <div className="w-7 h-7 rounded-lg bg-gradient-to-tr from-[#d4af37] to-[#f5d77f] flex items-center justify-center font-black text-black text-xs shrink-0">
                          D
                        </div>
                        <div className="min-w-0">
                          <div className="text-[11px] font-black tracking-wide text-[#f3cf55] truncate leading-tight">
                            DRABO73
                          </div>
                          <div className="text-[8px] text-gray-400 font-semibold tracking-wider truncate leading-tight">
                            LA CONFIANCE RESTE
                          </div>
                        </div>
                      </button>
                    </div>

                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        type="button"
                        onClick={() => navigateToPhoneScreen('bankroll')}
                        title="Solde Bankroll"
                        className="px-2.5 py-1.5 rounded-xl bg-[#191610] border border-[#d4af37]/45 flex items-center gap-1.5 text-[10px] font-black text-[#f5d77f] tabular-nums hover:border-[#f5d77f] transition-all"
                      >
                        <Wallet className="w-3 h-3 text-[#d4af37] shrink-0" />
                        <span>
                          {currencyUnit === 'FCFA'
                            ? `${Math.round(stats.totalCapital).toLocaleString('fr-FR')} F`
                            : `${stats.totalCapital.toFixed(0)} €`}
                        </span>
                      </button>

                      <button
                        type="button"
                        onClick={() => navigateToPhoneScreen('vip')}
                        title="Statut VIP / Admin"
                        className={`w-8 h-8 rounded-xl flex items-center justify-center transition-all shrink-0 ${
                          isOwnerAdmin
                            ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black'
                            : hasVipAccess
                            ? 'bg-[#2a2210] border border-[#d4af37] text-[#f5d77f]'
                            : 'bg-[#1a1a22] border border-[#2d2618] text-gray-400 hover:text-[#f5d77f]'
                        }`}
                      >
                        {hasVipAccess ? <Crown className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
                      </button>
                    </div>
                  </div>

                  {/* Tiroir Menu DRABO73 (Accès complet aux 9 écrans) */}
                  {showPhoneMenu && (
                    <div className="absolute inset-x-0 top-[53px] bottom-[58px] bg-[#0a0a0e]/98 backdrop-blur-md z-40 overflow-y-auto p-3.5 space-y-3 border-b border-[#d4af37]/30">
                      <div className="flex items-center justify-between bg-[#15151c] border border-[#2f2716] rounded-2xl p-3">
                        <div className="min-w-0">
                          <div className="text-xs font-black text-[#f3cf55]">MENU DRABO73 VIP V4.0.6</div>
                          <div className="text-[10px] text-gray-400 truncate">
                            {isOwnerAdmin
                              ? '👑 ADMIN • VIP ILLIMITÉ (ARON73 / DRABO ARON)'
                              : hasVipAccess
                              ? '⭐ Pass VIP Actif'
                              : isOwnerIdentifier(ownerIdentifierInput)
                              ? '👑 Propriétaire ARON73 • Ouvrir VIP pour connexion'
                              : 'Accès Free • « LA CONFIANCE RESTE »'}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => setShowPhoneMenu(false)}
                          className="p-1.5 rounded-lg bg-[#221c10] text-[#f5d77f]"
                        >
                          <X className="w-4 h-4" />
                        </button>
                      </div>

                      <div className="grid grid-cols-2 gap-2 text-xs">
                        {([
                          { id: 'home', label: '1. Accueil', sub: 'Grandes rencontres' },
                          { id: 'matches', label: '2. Football', sub: 'Matchs par ligue' },
                          { id: 'analyses', label: '3. Analyses 5M', sub: 'Modèle Poisson réel' },
                          { id: 'vip', label: '4. Espace VIP', sub: isOwnerAdmin ? 'Admin À Vie' : 'Pass FCFA' },
                          { id: 'pronos', label: '5. Combinés', sub: 'Sécurité / Duo / Trio' },
                          { id: 'history', label: '6. Historique', sub: `${historyMatches.length} terminés` },
                          { id: 'bankroll', label: '7. Bankroll', sub: `${Math.round(stats.totalCapital).toLocaleString('fr-FR')} ${currencyUnit}` },
                          { id: 'settings', label: '8. Paramètres', sub: effectiveTarget === 'render' ? 'Serveur Render' : 'Dev Local' },
                          { id: 'support', label: '9. Support', sub: 'WhatsApp & Telegram' },
                          { id: 'lab', label: '10. Labo VIP', sub: '7 moteurs indépendants' }
                        ] as const).map((item) => (
                          <button
                            key={item.id}
                            type="button"
                            onClick={() => navigateToPhoneScreen(item.id)}
                            className={`p-2.5 rounded-xl border text-left transition-all ${
                              phoneScreen === item.id
                                ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                : 'bg-[#14141b] text-white border-[#2a2417] hover:border-[#d4af37]/50'
                            }`}
                          >
                            <div className="text-[11px] font-black">{item.label}</div>
                            <div className={`text-[9px] truncate ${phoneScreen === item.id ? 'text-black/80 font-semibold' : 'text-gray-400'}`}>
                              {item.sub}
                            </div>
                          </button>
                        ))}
                      </div>

                      <div className="bg-[#14141b] border border-[#2a2417] rounded-xl p-3 flex items-center justify-between gap-2 text-[10px]">
                        <div className="min-w-0">
                          <div className="font-bold text-white">Source : {effectiveTarget === 'local' ? 'Local (/api)' : 'Render (dist.)'}</div>
                          <div className="text-gray-400 truncate">football-data.org v4 exclusif</div>
                        </div>
                        <button
                          type="button"
                          disabled={isLoadingMatches || cooldownSecondsLeft > 0}
                          onClick={() => {
                            void fetchMatchesAndAnalyses(undefined, true);
                            setShowPhoneMenu(false);
                          }}
                          className="px-2.5 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold shrink-0 disabled:opacity-50"
                        >
                          {cooldownSecondsLeft > 0 ? `${cooldownSecondsLeft}s` : 'Actualiser'}
                        </button>
                      </div>
                    </div>
                  )}

                  {/* Corps de l'écran avec défilement */}
                  <div className="flex-1 overflow-y-auto overflow-x-hidden">
                    {/* 1. ACCUEIL (Disposition TEJ TIPS Noir & Or : Carrousel, Dates, Ligues, Logos, Pronos) */}
                    {phoneScreen === 'home' && (() => {
                      const combinedHomeMap = new Map<number, RealMatch>();
                      for (const m of matches) {
                        if (m?.id) combinedHomeMap.set(m.id, m);
                      }
                      for (const hm of historyMatches) {
                        if (hm?.id && getMatchOuagaDateKey(hm) === todayOuagaKey && !combinedHomeMap.has(hm.id)) {
                          combinedHomeMap.set(hm.id, hm);
                        }
                      }
                      const allHomeMatches = Array.from(combinedHomeMap.values()).sort((a, b) => {
                        const ga = getMatchStatusMeta(a.status).group;
                        const gb = getMatchStatusMeta(b.status).group;
                        const rank = (g: string) => (g === 'LIVE' ? 0 : g === 'UPCOMING' ? 1 : g === 'OTHER' ? 2 : 3);
                        if (rank(ga) !== rank(gb)) return rank(ga) - rank(gb);
                        if (ga === 'FINISHED') return new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime();
                        return new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime();
                      });

                      const matchesGeoClient = (m: RealMatch): boolean => {
                        const geo = getClientMatchGeo(m);
                        if (selectedContinentFilter !== 'ALL' && geo.continent !== selectedContinentFilter) return false;
                        if (selectedCountryFilter !== 'ALL' && geo.country !== selectedCountryFilter) return false;
                        if (selectedCompetitionFilter !== 'ALL') {
                          const key = geo.compCode || geo.compName;
                          if (key !== selectedCompetitionFilter && geo.compName !== selectedCompetitionFilter) return false;
                        }
                        return true;
                      };

                      const homeContinentCounts = new Map<string, number>();
                      const homeCountryOptions = new Map<string, number>();
                      const homeCompOptions = new Map<string, { code: string; name: string; count: number }>();
                      for (const m of allHomeMatches) {
                        const geo = getClientMatchGeo(m);
                        homeContinentCounts.set(geo.continent, (homeContinentCounts.get(geo.continent) || 0) + 1);
                        if (selectedContinentFilter === 'ALL' || geo.continent === selectedContinentFilter) {
                          homeCountryOptions.set(geo.country, (homeCountryOptions.get(geo.country) || 0) + 1);
                        }
                        if (
                          (selectedContinentFilter === 'ALL' || geo.continent === selectedContinentFilter) &&
                          (selectedCountryFilter === 'ALL' || geo.country === selectedCountryFilter)
                        ) {
                          const k = geo.compCode || geo.compName;
                          const ex = homeCompOptions.get(k);
                          if (ex) ex.count++;
                          else homeCompOptions.set(k, { code: k, name: geo.compName, count: 1 });
                        }
                      }
                      const hasActiveGeoFilter =
                        selectedContinentFilter !== 'ALL' ||
                        selectedCountryFilter !== 'ALL' ||
                        selectedCompetitionFilter !== 'ALL';

                      const dateFilteredHome = (
                        selectedDateFilter === 'ALL'
                          ? allHomeMatches
                          : allHomeMatches.filter((m) => getMatchOuagaDateKey(m) === selectedDateFilter)
                      ).filter(matchesGeoClient);

                      const homeSliceLimit = Math.max(250, dateFilteredHome.length);
                      const homeDateGroups = groupMatchesByDateAndLeague(
                        dateFilteredHome.slice(0, homeSliceLimit),
                        todayOuagaKey
                      );
                      const leagueSections = homeDateGroups.flatMap((dg) => dg.leagues);

                      return (
                        <div className="p-3 space-y-3.5">
                          {/* Accès rapide officiel Groupe WhatsApp DRABO73 */}
                          <a
                            href={WHATSAPP_GROUP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-2 w-full py-2.5 px-3 rounded-xl bg-gradient-to-r from-[#1d170b] via-[#121218] to-[#1d170b] border border-[#d4af37]/75 text-[#f5d77f] hover:from-[#d4af37] hover:to-[#aa820a] hover:text-black font-black text-[11px] uppercase tracking-wider shadow-md transition-all group"
                          >
                            <WhatsAppIcon className="w-4 h-4 shrink-0 text-[#25D366] group-hover:text-black transition-colors" />
                            <span>REJOINDRE NOTRE GROUPE WHATSAPP</span>
                          </a>

                          {/* Carrousel des Grandes Rencontres */}
                          <section className="space-y-2">
                            <div className="flex items-center justify-between gap-2">
                              <div>
                                <h2 className="text-xs font-black text-[#f5d77f] uppercase tracking-wider">
                                  {dateFilteredHome.length === 0 && featuredGrandMatches.length > 0 && nextAvailableMatchDay
                                    ? `Prochaines Affiches (${nextAvailableMatchDay.chip.top} ${nextAvailableMatchDay.chip.bottom})`
                                    : 'Grandes Rencontres'}
                                </h2>
                                <p className="text-[9px] text-gray-400">
                                  Flux réel football-data.org v4 • « LA CONFIANCE RESTE »
                                </p>
                              </div>
                              <div className="flex items-center gap-1 shrink-0">
                                {!IS_HOSTED_ON_RENDER && (
                                  <button
                                    type="button"
                                    onClick={() => switchApiTarget(effectiveTarget === 'local' ? 'render' : 'local')}
                                    className="px-2 py-1 rounded-lg bg-[#1a1812] border border-[#d4af37]/40 text-[#f5d77f] text-[9px] font-bold"
                                  >
                                    {effectiveTarget === 'local' ? 'Render' : 'Local'}
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={() => {
                                    void fetchMatchesAndAnalyses(undefined, true);
                                    void runFiveEndpointDiagnostics(undefined, undefined, true);
                                  }}
                                  disabled={isLoadingMatches || cooldownSecondsLeft > 0}
                                  className="px-2.5 py-1 rounded-lg bg-[#d4af37] text-black font-bold text-[9px] flex items-center gap-1 disabled:opacity-50"
                                >
                                  <RefreshCw className={`w-2.5 h-2.5 ${isLoadingMatches ? 'animate-spin' : ''}`} />
                                  <span>{cooldownSecondsLeft > 0 ? `${cooldownSecondsLeft}s` : 'Actualiser'}</span>
                                </button>
                              </div>
                            </div>

                            {matchesError && (
                              <div className="p-2.5 bg-[#291717] border border-red-500/40 rounded-xl text-[10px] text-red-200 space-y-1.5">
                                <div>
                                  <strong className="text-red-400">API / Serveur : </strong>
                                  {matchesError}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    disabled={cooldownSecondsLeft > 0}
                                    onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                                    className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/40 text-red-200 font-bold disabled:opacity-50"
                                  >
                                    {cooldownSecondsLeft > 0 ? `Réessayer (${cooldownSecondsLeft}s)` : 'Réessayer'}
                                  </button>
                                  {!IS_HOSTED_ON_RENDER && (
                                    <button
                                      type="button"
                                      onClick={() => switchApiTarget(effectiveTarget === 'render' ? 'local' : 'render')}
                                      className="px-2.5 py-1 rounded bg-[#d4af37] text-black font-bold"
                                    >
                                      {effectiveTarget === 'render' ? 'Serveur Local (/api)' : 'Serveur Render (/api)'}
                                    </button>
                                  )}
                                </div>
                              </div>
                            )}

                            {isLoadingMatches && featuredGrandMatches.length === 0 ? (
                              <div className="bg-[#15151c] border border-[#2d2719] rounded-2xl p-4 text-center space-y-1.5">
                                <RefreshCw className="w-4 h-4 text-[#f5d77f] animate-spin mx-auto" />
                                <div className="text-[11px] font-bold text-[#f5d77f]">Chargement des grandes rencontres réelles...</div>
                              </div>
                            ) : featuredGrandMatches.length > 0 ? (
                              <div className="flex gap-2.5 overflow-x-auto snap-x snap-mandatory pb-1">
                                {featuredGrandMatches.map((m) => {
                                  const statusMeta = getMatchStatusMeta(m.status);
                                  const a = analysisByMatchId.get(m.id);
                                  const hasScore =
                                    m.score?.fullTime?.home !== null &&
                                    m.score?.fullTime?.home !== undefined &&
                                    m.score?.fullTime?.away !== null &&
                                    m.score?.fullTime?.away !== undefined;
                                  let pronoLabel = 'Analyser 5M (Poisson)';
                                  let pronoSub = 'Appuyer pour charger';
                                  if (a && !a.insufficientData && a.doubleChance) {
                                    const p1x = parseInt(a.doubleChance.choice1X.estimatedProbability, 10) || 0;
                                    const px2 = parseInt(a.doubleChance.choiceX2.estimatedProbability, 10) || 0;
                                    const bestDc = p1x >= px2 ? a.doubleChance.choice1X : a.doubleChance.choiceX2;
                                    pronoLabel = bestDc.label;
                                    pronoSub = `${bestDc.estimatedProbability} • Score ${(a.exactScoresTop10?.[0] || a.exactScoresTop5?.[0] || a.exactScoresEstimated?.[0])?.score || '-'}`;
                                  }

                                  return (
                                    <button
                                      key={`hero_${m.id}`}
                                      type="button"
                                      onClick={() => void selectMatchForAnalysis(m)}
                                      className="snap-start shrink-0 w-[262px] text-left bg-gradient-to-br from-[#1b170d] via-[#13131a] to-[#0d0d12] border border-[#d4af37]/45 hover:border-[#f5d77f] rounded-2xl p-3 space-y-2.5 transition-all"
                                    >
                                      <div className="flex items-center justify-between gap-2 text-[9px]">
                                        <div className="flex items-center gap-1.5 min-w-0">
                                          <LeagueEmblem name={m.competition.name} emblem={m.competition.emblem} />
                                          <span className="font-bold text-[#f5d77f] truncate">{m.competition.name}</span>
                                        </div>
                                        <span className={`px-1.5 py-0.5 rounded font-bold shrink-0 ${statusMeta.badgeClass}`}>
                                          {statusMeta.group === 'LIVE' ? 'DIRECT' : formatOuagaTime(m.utcDate)}
                                        </span>
                                      </div>

                                      <div className="flex items-center justify-between gap-2">
                                        <div className="flex-1 flex flex-col items-center text-center gap-1 min-w-0">
                                          <ClubCrest name={m.homeTeam.name} tla={m.homeTeam.tla} crest={m.homeTeam.crest} size="md" />
                                          <span className="text-[10px] font-bold text-white truncate w-full">
                                            {m.homeTeam.name || m.homeTeam.shortName}
                                          </span>
                                        </div>

                                        <div className="px-2 py-1 rounded-xl bg-[#0a0a0f] border border-[#322915] text-center shrink-0 min-w-[54px] tabular-nums">
                                          <div className="text-xs font-black text-[#f5d77f]">
                                            {hasScore ? `${m.score!.fullTime!.home} - ${m.score!.fullTime!.away}` : formatOuagaTime(m.utcDate)}
                                          </div>
                                          <div className="text-[8px] text-gray-400">
                                            {formatClientShortDate(m.utcDate)}
                                          </div>
                                        </div>

                                        <div className="flex-1 flex flex-col items-center text-center gap-1 min-w-0">
                                          <ClubCrest name={m.awayTeam.name} tla={m.awayTeam.tla} crest={m.awayTeam.crest} size="md" />
                                          <span className="text-[10px] font-bold text-white truncate w-full">
                                            {m.awayTeam.name || m.awayTeam.shortName}
                                          </span>
                                        </div>
                                      </div>

                                      <div className="pt-2 border-t border-[#2b2416] flex items-center justify-between gap-2 text-[10px]">
                                        <span className="font-bold text-[#f5d77f] truncate">{pronoLabel}</span>
                                        <span className="text-[9px] text-gray-300 font-mono shrink-0 tabular-nums">{pronoSub}</span>
                                      </div>
                                      {a && (
                                        <div className="flex items-center justify-between gap-1.5 text-[8px] font-mono tabular-nums pt-0.5">
                                          <span className={a.cornersData?.available ? 'text-emerald-300 truncate' : 'text-amber-300/90 truncate'}>
                                            Corners : {a.cornersData?.available && a.cornersData.expectedCorners ? `~${a.cornersData.expectedCorners.total}` : 'Données indisponibles'}
                                          </span>
                                          <span className={a.halfTimePrediction?.probabilities ? 'text-[#f5d77f] shrink-0' : 'text-amber-300/90 shrink-0'}>
                                            1MT : {a.halfTimePrediction?.probabilities ? (a.halfTimePrediction.goalInFirstHalf ? `But ${a.halfTimePrediction.goalInFirstHalf.yes}` : a.halfTimePrediction.probabilities.over0_5) : 'Insuff.'}
                                          </span>
                                        </div>
                                      )}
                                    </button>
                                  );
                                })}
                              </div>
                            ) : !matchesError && (
                              <div className="bg-[#15151c] border border-[#2d2719] rounded-2xl p-3.5 text-center text-[11px] text-gray-300 space-y-2">
                                <div>
                                  {selectedDateFilter !== 'ALL'
                                    ? `Aucune rencontre officielle programmée le ${formatDateChipDisplay(selectedDateFilter, todayOuagaKey).bottom} (GMT Ouagadougou) dans les compétitions football-data.org v4 autorisées.`
                                    : 'Aucune grande rencontre programmée dans la fenêtre actuelle sur football-data.org v4.'}
                                </div>
                                {selectedDateFilter !== 'ALL' && allHomeMatches.length > 0 && (
                                  <div className="flex items-center justify-center gap-2 flex-wrap">
                                    {nextAvailableMatchDay && selectedDateFilter !== nextAvailableMatchDay.dateKey && (
                                      <button
                                        type="button"
                                        onClick={() => selectDateTab(nextAvailableMatchDay.dateKey)}
                                        className="px-2.5 py-1 rounded-lg bg-[#d4af37] text-black font-bold text-[10px]"
                                      >
                                        Voir {nextAvailableMatchDay.chip.top} {nextAvailableMatchDay.chip.bottom} ({nextAvailableMatchDay.count})
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      onClick={() => selectDateTab('ALL')}
                                      className="px-2.5 py-1 rounded-lg bg-[#252014] border border-[#d4af37]/40 text-[#f5d77f] font-bold text-[10px]"
                                    >
                                      Toutes ({allHomeMatches.length})
                                    </button>
                                  </div>
                                )}
                              </div>
                            )}
                          </section>

                          {/* Navigation Horizontale par Date (Aujourd'hui en premier, fuseau GMT Africa/Ouagadougou) */}
                          <section className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[10px] font-bold text-gray-400 uppercase tracking-wider truncate">
                                {selectedDateFilter === 'ALL'
                                  ? 'Calendrier par date (Africa/Ouagadougou)'
                                  : selectedDateFilter === todayOuagaKey
                                  ? 'Matchs du jour (Africa/Ouagadougou)'
                                  : `Matchs du ${formatDateChipDisplay(selectedDateFilter, todayOuagaKey).bottom} (GMT)`}
                              </span>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className="text-[9px] text-[#d4af37] font-semibold tabular-nums">
                                  {dateFilteredHome.length} match{dateFilteredHome.length > 1 ? 's' : ''}
                                  {lastMatchesSyncGmt ? ` • ${lastMatchesSyncGmt}` : ''}
                                </span>
                                <button
                                  type="button"
                                  disabled={cooldownSecondsLeft > 0 || isLoadingMatches}
                                  onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                                  className="px-2 py-0.5 rounded-lg bg-[#1d190f] hover:bg-[#2a2314] border border-[#d4af37]/40 text-[#f5d77f] font-bold text-[9px] disabled:opacity-50"
                                >
                                  ↻ {isLoadingMatches ? '...' : 'Actualiser'}
                                </button>
                              </div>
                            </div>
                            <div className="flex gap-1.5 overflow-x-auto pb-1">
                              <button
                                type="button"
                                onClick={() => selectDateTab('ALL')}
                                className={`shrink-0 px-3 py-1.5 rounded-xl border text-center transition-all min-h-[42px] flex flex-col items-center justify-center ${
                                  selectedDateFilter === 'ALL'
                                    ? 'bg-[#d4af37] text-black border-[#f5d77f] font-black'
                                    : 'bg-[#14141c] text-gray-300 border-[#2b2516]'
                                }`}
                              >
                                <span className="text-[9px] leading-none font-bold">TOUTES</span>
                                <span className="text-[10px] leading-tight tabular-nums">{allHomeMatches.length}</span>
                              </button>
                              {homeAvailableDateKeys.map((dk) => {
                                const lbl = formatDateChipDisplay(dk, todayOuagaKey);
                                const isSel = selectedDateFilter === dk;
                                const dkCount = allHomeMatches.filter((m) => getMatchOuagaDateKey(m) === dk && matchesGeoClient(m)).length;
                                return (
                                  <button
                                    key={`date_${dk}`}
                                    type="button"
                                    onClick={() => selectDateTab(dk)}
                                    className={`shrink-0 px-2.5 py-1.5 rounded-xl border text-center transition-all min-w-[56px] min-h-[42px] flex flex-col items-center justify-center ${
                                      isSel
                                        ? 'bg-[#d4af37] text-black border-[#f5d77f] font-black'
                                        : 'bg-[#14141c] text-gray-300 border-[#2b2516]'
                                    }`}
                                  >
                                    <span className="text-[8px] leading-none font-bold">{lbl.top} ({dkCount})</span>
                                    <span className="text-[10px] leading-tight font-mono tabular-nums">{lbl.bottom}</span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Filtre mondial : Continent / Pays / Championnat (données réelles API uniquement) */}
                            <div className="bg-[#121218] border border-[#2b2416] rounded-xl p-2 space-y-1.5">
                              <div className="flex items-center justify-between gap-2">
                                <span className="text-[9px] font-bold text-[#f5d77f] uppercase tracking-wider">
                                  {worldCompetitionsCatalog
                                    ? `Couverture mondiale (${worldCompetitionsCatalog.totalAccessible} compétitions API)`
                                    : homeCompOptions.size > 0
                                      ? `Couverture mondiale (${homeCompOptions.size} compétitions actives)`
                                      : competitionsLoadState === 'error'
                                        ? 'Couverture mondiale — Vérification des données en cours'
                                        : 'Couverture mondiale — Vérification des données en cours…'}
                                </span>
                                {hasActiveGeoFilter && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setSelectedContinentFilter('ALL');
                                      setSelectedCountryFilter('ALL');
                                      setSelectedCompetitionFilter('ALL');
                                    }}
                                    className="text-[9px] font-bold text-[#d4af37] hover:underline"
                                  >
                                    Tout effacer
                                  </button>
                                )}
                              </div>
                              <div className="flex gap-1 overflow-x-auto pb-0.5">
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedContinentFilter('ALL');
                                    setSelectedCountryFilter('ALL');
                                    setSelectedCompetitionFilter('ALL');
                                  }}
                                  className={`shrink-0 px-2 py-1 rounded-lg border text-[9px] font-bold ${
                                    selectedContinentFilter === 'ALL'
                                      ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                      : 'bg-[#181820] text-gray-300 border-[#2b2516]'
                                  }`}
                                >
                                  Monde ({allHomeMatches.length})
                                </button>
                                {WORLD_CONTINENTS_UI.map((cont) => {
                                  const matchCnt = homeContinentCounts.get(cont) || 0;
                                  const covCnt = worldCompetitionsCatalog?.continentCoverage.find((c) => c.continent === cont)?.competitionsCount || 0;
                                  const isSel = selectedContinentFilter === cont;
                                  const active = matchCnt > 0 || covCnt > 0;
                                  return (
                                    <button
                                      key={`h_cont_${cont}`}
                                      type="button"
                                      onClick={() => {
                                        setSelectedContinentFilter(cont);
                                        setSelectedCountryFilter('ALL');
                                        setSelectedCompetitionFilter('ALL');
                                      }}
                                      className={`shrink-0 px-2 py-1 rounded-lg border text-[9px] font-bold ${
                                        isSel
                                          ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                          : active
                                          ? 'bg-[#181820] text-gray-200 border-[#2b2516]'
                                          : 'bg-[#111117] text-gray-500 border-[#201c13]'
                                      }`}
                                      title={
                                        !worldCompetitionsCatalog && homeCompOptions.size === 0
                                          ? `${cont} : Vérification des données en cours`
                                          : active
                                            ? `${cont} : ${matchCnt} match(s), ${covCnt} compétition(s)`
                                            : `${cont} : 0 compétition accessible sur le plan API actuel`
                                      }
                                    >
                                      {WORLD_CONTINENT_SHORT_LABEL[cont] || cont} ({matchCnt})
                                    </button>
                                  );
                                })}
                              </div>
                              <div className="grid grid-cols-2 gap-1.5">
                                <select
                                  aria-label="Filtrer par pays"
                                  value={selectedCountryFilter}
                                  onChange={(e) => {
                                    setSelectedCountryFilter(e.target.value);
                                    setSelectedCompetitionFilter('ALL');
                                  }}
                                  className="bg-[#0d0d13] border border-[#2d2616] rounded-lg px-2 py-1 text-[10px] text-gray-200 focus:outline-none focus:border-[#d4af37]"
                                >
                                  <option value="ALL">Tous les pays ({homeCountryOptions.size})</option>
                                  {Array.from(homeCountryOptions.entries())
                                    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                                    .map(([country, cnt]) => (
                                      <option key={`hc_${country}`} value={country}>
                                        {country} ({cnt})
                                      </option>
                                    ))}
                                </select>
                                <select
                                  aria-label="Filtrer par championnat"
                                  value={selectedCompetitionFilter}
                                  onChange={(e) => setSelectedCompetitionFilter(e.target.value)}
                                  className="bg-[#0d0d13] border border-[#2d2616] rounded-lg px-2 py-1 text-[10px] text-gray-200 focus:outline-none focus:border-[#d4af37]"
                                >
                                  <option value="ALL">Tous les championnats ({homeCompOptions.size})</option>
                                  {Array.from(homeCompOptions.values())
                                    .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
                                    .map((c) => (
                                      <option key={`hl_${c.code}`} value={c.code}>
                                        {c.name} ({c.count})
                                      </option>
                                    ))}
                                </select>
                              </div>
                              {worldCompetitionsCatalog?.disclaimer && selectedContinentFilter !== 'ALL' && (homeContinentCounts.get(selectedContinentFilter) || 0) === 0 && (
                                <div className="text-[9px] text-amber-300/90 leading-snug">
                                  {selectedContinentFilter} : aucune compétition accessible sur votre plan football-data.org V4 actuel (0 match fictif affiché).
                                </div>
                              )}
                            </div>
                          </section>

                          {/* Matchs Regroupés par Championnat (Logos, Horaires, Scores & Pronostic sous chaque match) */}
                          <section className="space-y-3">
                            {renderWakeMessage && (
                              <div className="bg-[#1b170e] border border-[#d4af37]/50 rounded-xl px-3 py-2 text-[10px] text-[#f5d77f] flex items-center justify-between gap-2">
                                <span>⏳ {renderWakeMessage}</span>
                              </div>
                            )}
                            {leagueSections.length === 0 && !isLoadingMatches && matchesError ? (
                              <div className="bg-[#171212] border border-[#d4af37]/40 rounded-2xl p-4 text-center text-[11px] text-amber-200 space-y-2.5">
                                <div className="font-bold text-[#f5d77f]">Vérification des données en cours</div>
                                <div className="text-[10px] text-gray-300 leading-relaxed">{matchesError}</div>
                                <button
                                  type="button"
                                  onClick={() => fetchMatchesAndAnalyses(undefined, false)}
                                  className="px-3.5 py-1.5 rounded-xl bg-[#d4af37] text-black font-bold text-[10px]"
                                >
                                  Réessayer maintenant
                                </button>
                              </div>
                            ) : leagueSections.length === 0 && !isLoadingMatches ? (
                              <div className="space-y-3">
                                <div className="bg-[#15151c] border border-[#2a2417] rounded-2xl p-4 text-center text-[11px] text-gray-300 space-y-2.5">
                                  <div className="font-bold text-[#f5d77f]">
                                    {selectedDateFilter === todayOuagaKey
                                      ? `0 match officiel aujourd'hui (${formatDateChipDisplay(todayOuagaKey, todayOuagaKey).bottom} — GMT Africa/Ouagadougou)`
                                      : `0 match officiel le ${formatDateChipDisplay(selectedDateFilter, todayOuagaKey).bottom} (GMT Africa/Ouagadougou)`}
                                  </div>
                                  <div className="text-[10px] text-gray-400 leading-relaxed">
                                    L'API officielle football-data.org v4 n'a aucune rencontre programmée à cette date sur ses 13 compétitions autorisées (aucun match fictif généré ; championnats nationaux africains non inclus dans ce flux).
                                    {nextAvailableMatchDay
                                      ? ` Reprise dès ${nextAvailableMatchDay.chip.top} ${nextAvailableMatchDay.chip.bottom} (${nextAvailableMatchDay.count} matchs) • ${allHomeMatches.length} matchs au total sur 10 jours.`
                                      : ''}
                                  </div>
                                  <div className="flex items-center justify-center gap-2 flex-wrap">
                                    {nextAvailableMatchDay && selectedDateFilter !== nextAvailableMatchDay.dateKey && (
                                      <button
                                        type="button"
                                        onClick={() => selectDateTab(nextAvailableMatchDay.dateKey)}
                                        className="px-3 py-1.5 rounded-xl bg-[#d4af37] text-black font-bold text-[10px]"
                                      >
                                        Prochaine journée : {nextAvailableMatchDay.chip.top} {nextAvailableMatchDay.chip.bottom} ({nextAvailableMatchDay.count})
                                      </button>
                                    )}
                                    {selectedDateFilter !== 'ALL' && allHomeMatches.length > 0 && (
                                      <button
                                        type="button"
                                        onClick={() => selectDateTab('ALL')}
                                        className="px-3 py-1.5 rounded-xl bg-[#252014] border border-[#d4af37]/50 text-[#f5d77f] font-bold text-[10px]"
                                      >
                                        Toutes les dates ({allHomeMatches.length})
                                      </button>
                                    )}
                                    <button
                                      type="button"
                                      disabled={cooldownSecondsLeft > 0}
                                      onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                                      className="px-3 py-1.5 rounded-xl bg-[#1a1812] border border-[#d4af37]/30 text-gray-200 font-bold text-[10px]"
                                    >
                                      ↻ Actualiser
                                    </button>
                                  </div>
                                </div>

                                {selectedDateFilter !== 'ALL' && selectedDateFilter >= todayOuagaKey && nextAvailableMatchDay && nextAvailableMatchDay.dateKey !== selectedDateFilter && (() => {
                                  const nextDayMatches = allHomeMatches.filter(
                                    (m) => getMatchOuagaDateKey(m) === nextAvailableMatchDay.dateKey
                                  );
                                  if (nextDayMatches.length === 0) return null;
                                  return (
                                    <div className="bg-[#121218] border border-[#d4af37]/35 rounded-2xl overflow-hidden">
                                      <div className="bg-[#1b170d] border-b border-[#d4af37]/30 px-3 py-2 flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-black text-[#f5d77f]">
                                          Prochaine journée : {nextAvailableMatchDay.chip.top} {nextAvailableMatchDay.chip.bottom}
                                        </span>
                                        <span className="text-[9px] text-[#d4af37] font-mono tabular-nums">
                                          {nextDayMatches.length} match{nextDayMatches.length > 1 ? 's' : ''}
                                        </span>
                                      </div>
                                      <div className="divide-y divide-[#221e14]">
                                        {nextDayMatches.map((m) => {
                                          const statusMeta = getMatchStatusMeta(m.status);
                                          return (
                                            <div
                                              key={`home_next_${m.id}`}
                                              onClick={() => void selectMatchForAnalysis(m)}
                                              role="button"
                                              tabIndex={0}
                                              onKeyDown={(ev) => {
                                                if (ev.key === 'Enter' || ev.key === ' ') {
                                                  ev.preventDefault();
                                                  void selectMatchForAnalysis(m);
                                                }
                                              }}
                                              className="p-3 hover:bg-[#191922] cursor-pointer transition-all space-y-1.5"
                                            >
                                              <div className="flex items-center justify-between text-[9px] text-gray-400">
                                                <span className="font-bold text-[#d4af37] truncate">{m.competition?.name}</span>
                                                <span className="font-mono tabular-nums shrink-0">
                                                  {formatClientShortDate(m.utcDate)} • {formatOuagaTime(m.utcDate)} GMT • {statusMeta.label}
                                                </span>
                                              </div>
                                              <div className="flex items-center justify-between gap-2">
                                                <div className="flex-1 flex items-center gap-2 min-w-0">
                                                  <ClubCrest name={m.homeTeam.name} tla={m.homeTeam.tla} crest={m.homeTeam.crest} size="sm" />
                                                  <span className="text-[11px] font-bold text-white truncate">
                                                    {m.homeTeam.name || m.homeTeam.shortName}
                                                  </span>
                                                </div>
                                                <span className="px-2 py-0.5 rounded bg-[#0b0b0f] border border-[#2c2516] font-mono text-[10px] font-black text-[#f5d77f]">
                                                  VS
                                                </span>
                                                <div className="flex-1 flex items-center justify-end gap-2 min-w-0">
                                                  <span className="text-[11px] font-bold text-white truncate text-right">
                                                    {m.awayTeam.name || m.awayTeam.shortName}
                                                  </span>
                                                  <ClubCrest name={m.awayTeam.name} tla={m.awayTeam.tla} crest={m.awayTeam.crest} size="sm" />
                                                </div>
                                              </div>
                                              <div className="flex items-center justify-end pt-1">
                                                <button
                                                  type="button"
                                                  onClick={(ev) => {
                                                    ev.stopPropagation();
                                                    void selectMatchForAnalysis(m);
                                                  }}
                                                  className="px-2.5 py-1 rounded-lg bg-[#241d0c] border border-[#d4af37]/60 text-[#f5d77f] hover:bg-[#d4af37] hover:text-black text-[9px] font-black uppercase tracking-wider transition-colors"
                                                >
                                                  {(() => {
                                                    const cached = clientAnalysisCacheRef.current.get(m.id);
                                                    const hasReal = cached && Date.now() - cached.timestamp < ANALYSIS_CACHE_TTL_MS && !cached.analysis.insufficientData;
                                                    return hasReal ? 'Voir Analyse' : 'Analyser';
                                                  })()}
                                                </button>
                                              </div>
                                            </div>
                                          );
                                        })}
                                      </div>
                                    </div>
                                  );
                                })()}
                              </div>
                            ) : (
                              homeDateGroups.map((dateGroup) => (
                                <div key={`home_date_${dateGroup.dateKey}`} className="space-y-2.5">
                                  <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#241d0d] to-[#14141b] border border-[#d4af37]/45">
                                    <span className="text-[10px] font-black text-[#f5d77f] uppercase tracking-wider">
                                      {dateGroup.label}
                                    </span>
                                    <span className="text-[9px] font-mono font-bold text-[#d4af37] tabular-nums shrink-0">
                                      {dateGroup.totalCount} match{dateGroup.totalCount > 1 ? 's' : ''}
                                    </span>
                                  </div>
                                  {dateGroup.leagues.map((group) => (
                                    <div key={`home_grp_${dateGroup.dateKey}_${group.name}`} className="bg-[#121218] border border-[#282216] rounded-2xl overflow-hidden">
                                      <div className="bg-[#18150f] border-b border-[#2b2416] px-3 py-2 flex items-center justify-between gap-2">
                                        <div className="flex items-center gap-2 min-w-0">
                                          <LeagueEmblem name={group.name} emblem={group.emblem} />
                                          <span className="text-[11px] font-black text-[#f5d77f] truncate">{group.name}</span>
                                        </div>
                                        <span className="text-[9px] text-gray-400 font-mono shrink-0 tabular-nums">{group.items.length}</span>
                                      </div>

                                  <div className="divide-y divide-[#221e14]">
                                    {group.items.map((m) => {
                                      const statusMeta = getMatchStatusMeta(m.status);
                                      const a = analysisByMatchId.get(m.id);
                                      const hasScore =
                                        m.score?.fullTime?.home !== null &&
                                        m.score?.fullTime?.home !== undefined &&
                                        m.score?.fullTime?.away !== null &&
                                        m.score?.fullTime?.away !== undefined;
                                      let pronosticText = 'Pronostic Poisson 5M : Appuyer pour analyser';
                                      let pronosticRight = '5M →';
                                      let hasRealProno = false;

                                      if (a) {
                                        if (a.insufficientData) {
                                          pronosticText = 'Historique < 5M : voir détails réels';
                                          pronosticRight = 'Détails →';
                                        } else if (a.doubleChance) {
                                          hasRealProno = true;
                                          const p1x = parseInt(a.doubleChance.choice1X.estimatedProbability, 10) || 0;
                                          const px2 = parseInt(a.doubleChance.choiceX2.estimatedProbability, 10) || 0;
                                          const bestDc = p1x >= px2 ? a.doubleChance.choice1X : a.doubleChance.choiceX2;
                                          pronosticText = `${bestDc.label} (${bestDc.estimatedProbability})`;
                                          pronosticRight = `${(a.exactScoresTop10?.[0] || a.exactScoresTop5?.[0] || a.exactScoresEstimated?.[0])?.score || '-'} • Qualité ${a.confidence.percentage ?? '--'}/100`;
                                        }
                                      }

                                      return (
                                        <div
                                          key={`home_m_${m.id}`}
                                          onClick={() => void selectMatchForAnalysis(m)}
                                          role="button"
                                          tabIndex={0}
                                          onKeyDown={(ev) => {
                                            if (ev.key === 'Enter' || ev.key === ' ') {
                                              ev.preventDefault();
                                              void selectMatchForAnalysis(m);
                                            }
                                          }}
                                          className="p-3 hover:bg-[#191922] cursor-pointer transition-all space-y-2"
                                        >
                                          <div className="flex items-center justify-between text-[9px] text-gray-400">
                                            <span className="font-mono tabular-nums">
                                              {formatClientShortDate(m.utcDate)} • {formatOuagaTime(m.utcDate)} GMT
                                            </span>
                                            <span className={`px-1.5 py-0.5 rounded font-bold ${statusMeta.badgeClass}`}>
                                              {statusMeta.label}
                                            </span>
                                          </div>

                                          <div className="flex items-center justify-between gap-2">
                                            <div className="flex-1 flex items-center gap-2 min-w-0">
                                              <ClubCrest name={m.homeTeam.name} tla={m.homeTeam.tla} crest={m.homeTeam.crest} size="sm" />
                                              <span className="text-[11px] font-bold text-white truncate">
                                                {m.homeTeam.name || m.homeTeam.shortName}
                                              </span>
                                            </div>

                                            <div className="px-2.5 py-1 rounded-lg bg-[#0b0b0f] border border-[#2c2516] font-mono text-[11px] font-black text-[#f5d77f] shrink-0 tabular-nums">
                                              {hasScore ? `${m.score!.fullTime!.home} - ${m.score!.fullTime!.away}` : 'VS'}
                                            </div>

                                            <div className="flex-1 flex items-center justify-end gap-2 min-w-0">
                                              <span className="text-[11px] font-bold text-white truncate text-right">
                                                {m.awayTeam.name || m.awayTeam.shortName}
                                              </span>
                                              <ClubCrest name={m.awayTeam.name} tla={m.awayTeam.tla} crest={m.awayTeam.crest} size="sm" />
                                            </div>
                                          </div>

                                          {/* Pronostic + Bouton explicite ANALYSER sous chaque match */}
                                          <div className="pt-1.5 border-t border-[#1e1b13] flex items-center justify-between gap-2 text-[10px]">
                                            <div className="min-w-0 flex-1">
                                              <div className={hasRealProno ? 'font-bold text-[#f5d77f] truncate' : 'text-gray-300 truncate'}>
                                                {pronosticText}
                                              </div>
                                              {hasRealProno && (
                                                <div className="text-[8px] font-mono font-bold text-[#d4af37] tabular-nums truncate">
                                                  {pronosticRight}
                                                </div>
                                              )}
                                            </div>
                                            <button
                                              type="button"
                                              onClick={(ev) => {
                                                ev.stopPropagation();
                                                void selectMatchForAnalysis(m);
                                              }}
                                              className="shrink-0 px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#f5d77f] to-[#d4af37] text-black font-black text-[9px] uppercase tracking-wider hover:brightness-110"
                                            >
                                              {a ? 'Voir Analyse' : 'Analyser'}
                                            </button>
                                          </div>
                                          {a && (
                                            <div className="flex flex-wrap items-center justify-between gap-1.5 text-[8px] font-mono tabular-nums pt-0.5">
                                              <span className={a.cornersData?.available ? 'text-emerald-300' : 'text-amber-300/90'}>
                                                Corners : {a.cornersData?.available && a.cornersData.expectedCorners ? `${a.cornersData.expectedCorners.total} att. (${a.cornersData.reliability || 'OK'})` : 'Données indisponibles'}
                                              </span>
                                              <span className={a.halfTimePrediction?.probabilities ? 'text-[#f5d77f]' : 'text-amber-300/90'}>
                                                1ère MT : {a.halfTimePrediction?.probabilities ? `${a.halfTimePrediction.goalInFirstHalf ? `But Oui ${a.halfTimePrediction.goalInFirstHalf.yes}` : `O0.5 ${a.halfTimePrediction.probabilities.over0_5}`} • ${a.halfTimePrediction.exactScores?.[0]?.score || '-'}` : 'Données insuffisantes'}
                                              </span>
                                            </div>
                                          )}
                                        </div>
                                      );
                                    })}
                                      </div>
                                    </div>
                                  ))}
                                </div>
                              ))
                            )}
                          </section>

                          {/* Accès rapides aux autres écrans DRABO73 (9 écrans conservés) */}
                          <section className="grid grid-cols-2 gap-2 text-xs pt-1">
                            <button
                              type="button"
                              onClick={() => navigateToPhoneScreen('pronos')}
                              className="bg-[#16161d] border border-[#2a2316] p-2.5 rounded-xl text-left hover:border-[#d4af37]/50"
                            >
                              <div className="font-bold text-[#f3cf55] text-[11px]">Combinés VIP</div>
                              <div className="text-[9px] text-gray-400">Sécurité, Duo &amp; Trio</div>
                            </button>

                            <button
                              type="button"
                              onClick={() => navigateToPhoneScreen('bankroll')}
                              className="bg-[#16161d] border border-[#2a2316] p-2.5 rounded-xl text-left hover:border-[#d4af37]/50"
                            >
                              <div className="font-bold text-[#10b981] text-[11px]">Bankroll Tracker</div>
                              <div className="text-[9px] text-gray-400 tabular-nums">
                                {Math.round(stats.totalCapital).toLocaleString('fr-FR')} {currencyUnit}
                              </div>
                            </button>

                            <button
                              type="button"
                              onClick={() => navigateToPhoneScreen('history')}
                              className="bg-[#16161d] border border-[#2a2316] p-2.5 rounded-xl text-left hover:border-[#d4af37]/50"
                            >
                              <div className="font-bold text-white text-[11px]">Historique 14j</div>
                              <div className="text-[9px] text-gray-400">{historyMatches.length} matchs terminés</div>
                            </button>

                            <button
                              type="button"
                              onClick={() => navigateToPhoneScreen('support')}
                              className="bg-[#16161d] border border-[#2a2316] p-2.5 rounded-xl text-left hover:border-[#d4af37]/50"
                            >
                              <div className="font-bold text-white text-[11px]">Support &amp; Réglages</div>
                              <div className="text-[9px] text-gray-400">WhatsApp &amp; Telegram</div>
                            </button>
                          </section>
                        </div>
                      );
                    })()}

                    {/* 2. FOOTBALL — MATCHS OFFICIELS PAR DATE & CHAMPIONNAT (football-data.org v4) */}
                    {phoneScreen === 'matches' && (() => {
                      const combinedMap = new Map<number, RealMatch>();
                      for (const m of matches) {
                        if (m?.id) combinedMap.set(m.id, m);
                      }
                      for (const hm of historyMatches) {
                        if (hm?.id && !combinedMap.has(hm.id)) {
                          combinedMap.set(hm.id, hm);
                        }
                      }
                      const allCombined = Array.from(combinedMap.values());
                      const liveMatches = allCombined.filter(m => getMatchStatusMeta(m.status).group === 'LIVE');
                      const upcomingOnly = allCombined
                        .filter(m => getMatchStatusMeta(m.status).group === 'UPCOMING')
                        .sort((a, b) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime());
                      const finishedOnly = allCombined
                        .filter(m => getMatchStatusMeta(m.status).group === 'FINISHED')
                        .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());
                      const otherMatches = allCombined.filter(m => getMatchStatusMeta(m.status).group === 'OTHER');

                      const orderedAll = [...liveMatches, ...upcomingOnly, ...otherMatches, ...finishedOnly];
                      const statusFiltered =
                        matchStatusFilter === 'LIVE'
                          ? liveMatches
                          : matchStatusFilter === 'UPCOMING'
                          ? upcomingOnly
                          : matchStatusFilter === 'FINISHED'
                          ? finishedOnly
                          : orderedAll;

                      const matchesGeoClientTab = (m: RealMatch): boolean => {
                        const geo = getClientMatchGeo(m);
                        if (selectedContinentFilter !== 'ALL' && geo.continent !== selectedContinentFilter) return false;
                        if (selectedCountryFilter !== 'ALL' && geo.country !== selectedCountryFilter) return false;
                        if (selectedCompetitionFilter !== 'ALL') {
                          const key = geo.compCode || geo.compName;
                          if (key !== selectedCompetitionFilter && geo.compName !== selectedCompetitionFilter) return false;
                        }
                        return true;
                      };
                      const tabContinentCounts = new Map<string, number>();
                      const tabCountryOptions = new Map<string, number>();
                      const tabCompOptions = new Map<string, { code: string; name: string; count: number }>();
                      for (const m of statusFiltered) {
                        const geo = getClientMatchGeo(m);
                        tabContinentCounts.set(geo.continent, (tabContinentCounts.get(geo.continent) || 0) + 1);
                        if (selectedContinentFilter === 'ALL' || geo.continent === selectedContinentFilter) {
                          tabCountryOptions.set(geo.country, (tabCountryOptions.get(geo.country) || 0) + 1);
                        }
                        if (
                          (selectedContinentFilter === 'ALL' || geo.continent === selectedContinentFilter) &&
                          (selectedCountryFilter === 'ALL' || geo.country === selectedCountryFilter)
                        ) {
                          const k = geo.compCode || geo.compName;
                          const ex = tabCompOptions.get(k);
                          if (ex) ex.count++;
                          else tabCompOptions.set(k, { code: k, name: geo.compName, count: 1 });
                        }
                      }
                      const hasActiveGeoFilterTab =
                        selectedContinentFilter !== 'ALL' ||
                        selectedCountryFilter !== 'ALL' ||
                        selectedCompetitionFilter !== 'ALL';

                      const displayedMatches = (
                        selectedDateFilter === 'ALL'
                          ? statusFiltered
                          : statusFiltered.filter((m) => getMatchOuagaDateKey(m) === selectedDateFilter)
                      ).filter(matchesGeoClientTab);

                      const matchesSliceLimit = Math.max(250, displayedMatches.length);
                      const matchDateGroups = groupMatchesByDateAndLeague(
                        displayedMatches.slice(0, matchesSliceLimit),
                        todayOuagaKey
                      );

                      const activeMatchError =
                        matchStatusFilter === 'FINISHED'
                          ? historyError
                          : matchStatusFilter === 'ALL'
                          ? (matchesError || historyError)
                          : matchesError;

                      return (
                        <div className="p-3 space-y-3">
                          <div className="flex items-center justify-between gap-2">
                            <div className="min-w-0">
                              <h3 className="text-xs font-black text-[#f5d77f] uppercase tracking-wider truncate">
                                Football — {selectedDateFilter === todayOuagaKey ? 'Matchs du jour' : 'Ligues & Matchs'}
                              </h3>
                              <p className="text-[10px] text-gray-400 truncate">
                                {matchesSource}{lastMatchesSyncGmt ? ` • ${lastMatchesSyncGmt}` : ''}{autoRefreshEnabled ? ' • Auto 3m' : ''}
                              </p>
                            </div>
                            <button
                              type="button"
                              onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                              disabled={cooldownSecondsLeft > 0}
                              className="px-2.5 py-1.5 rounded-xl bg-[#d4af37] text-black disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-1 text-[10px] font-bold shrink-0"
                              title="Actualiser"
                            >
                              <RefreshCw className={`w-3 h-3 ${isLoadingMatches ? 'animate-spin' : ''}`} />
                              <span>{cooldownSecondsLeft > 0 ? `${cooldownSecondsLeft}s` : isLoadingMatches ? 'Sync...' : 'Actualiser'}</span>
                            </button>
                          </div>

                          {/* Sélecteur de Serveur Cible */}
                          <div className="flex items-center justify-between p-1.5 bg-[#121217] rounded-xl border border-[#2b2518] text-[10px]">
                            <span className="text-gray-400 font-medium pl-1">Serveur :</span>
                            {IS_HOSTED_ON_RENDER ? (
                              <span className="px-2 py-0.5 rounded-lg font-bold bg-[#d4af37] text-black">
                                Render Production
                              </span>
                            ) : (
                              <div className="flex items-center gap-1">
                                <button
                                  type="button"
                                  onClick={() => switchApiTarget('render')}
                                  className={`px-2 py-0.5 rounded-lg font-bold transition-all ${
                                    apiTarget === 'render' ? 'bg-[#d4af37] text-black' : 'text-gray-400 hover:text-white'
                                  }`}
                                >
                                  Render (onrender.com)
                                </button>
                                <button
                                  type="button"
                                  onClick={() => switchApiTarget('local')}
                                  className={`px-2 py-0.5 rounded-lg font-bold transition-all ${
                                    apiTarget === 'local' ? 'bg-[#d4af37] text-black' : 'text-gray-400 hover:text-white'
                                  }`}
                                >
                                  Dev Local (/api)
                                </button>
                              </div>
                            )}
                          </div>

                          {/* Filtres par statut réel : Tous / Direct / À venir / Terminés */}
                          <div className="grid grid-cols-4 gap-1 text-[9px] font-bold">
                            {([
                              { id: 'ALL', label: `Tous (${allCombined.length})` },
                              { id: 'LIVE', label: `Direct (${liveMatches.length})` },
                              { id: 'UPCOMING', label: `À venir (${upcomingOnly.length})` },
                              { id: 'FINISHED', label: `Terminés (${finishedOnly.length})` }
                            ] as const).map((tab) => (
                              <button
                                key={tab.id}
                                type="button"
                                onClick={() => setMatchStatusFilter(tab.id)}
                                className={`py-1.5 px-1 rounded-lg border text-center transition-all ${
                                  matchStatusFilter === tab.id
                                    ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                    : 'bg-[#14141b] text-gray-300 border-[#282316]'
                                }`}
                              >
                                {tab.label}
                              </button>
                            ))}
                          </div>

                          {/* Navigation Horizontale par Date (TOUTES, AUJ, DEM, puis jours suivants — GMT Ouagadougou) */}
                          <div className="flex gap-1.5 overflow-x-auto pb-1">
                            <button
                              type="button"
                              onClick={() => selectDateTab('ALL')}
                              className={`shrink-0 px-2.5 py-1 rounded-xl border text-center min-h-[38px] flex flex-col items-center justify-center ${
                                selectedDateFilter === 'ALL'
                                  ? 'bg-[#d4af37] text-black border-[#f5d77f] font-black'
                                  : 'bg-[#14141c] text-gray-300 border-[#2b2516]'
                              }`}
                            >
                              <span className="text-[8px] font-bold">TOUTES</span>
                              <span className="text-[9px] tabular-nums">{statusFiltered.length}</span>
                            </button>
                            {availableDateKeys.map((dk) => {
                              const lbl = formatDateChipDisplay(dk, todayOuagaKey);
                              const isSel = selectedDateFilter === dk;
                              const dkCount = statusFiltered.filter((m) => getMatchOuagaDateKey(m) === dk && matchesGeoClientTab(m)).length;
                              return (
                                <button
                                  key={`mdate_${dk}`}
                                  type="button"
                                  onClick={() => selectDateTab(dk)}
                                  className={`shrink-0 px-2.5 py-1 rounded-xl border text-center min-w-[54px] min-h-[38px] flex flex-col items-center justify-center ${
                                    isSel
                                      ? 'bg-[#d4af37] text-black border-[#f5d77f] font-black'
                                      : 'bg-[#14141c] text-gray-300 border-[#2b2516]'
                                  }`}
                                >
                                  <span className="text-[8px] font-bold">{lbl.top} ({dkCount})</span>
                                  <span className="text-[9px] font-mono tabular-nums">{lbl.bottom}</span>
                                </button>
                              );
                            })}
                          </div>

                          {/* Filtres mondiaux Continent / Pays / Championnat (Matchs) */}
                          <div className="bg-[#121218] border border-[#2b2416] rounded-xl p-2 space-y-1.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="text-[9px] font-bold text-[#f5d77f] uppercase tracking-wider">
                                Continents, pays & championnats
                              </span>
                              {hasActiveGeoFilterTab && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    setSelectedContinentFilter('ALL');
                                    setSelectedCountryFilter('ALL');
                                    setSelectedCompetitionFilter('ALL');
                                  }}
                                  className="text-[9px] font-bold text-[#d4af37] hover:underline"
                                >
                                  Tout effacer
                                </button>
                              )}
                            </div>
                            <div className="flex gap-1 overflow-x-auto pb-0.5">
                              <button
                                type="button"
                                onClick={() => {
                                  setSelectedContinentFilter('ALL');
                                  setSelectedCountryFilter('ALL');
                                  setSelectedCompetitionFilter('ALL');
                                }}
                                className={`shrink-0 px-2 py-1 rounded-lg border text-[9px] font-bold ${
                                  selectedContinentFilter === 'ALL'
                                    ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                    : 'bg-[#181820] text-gray-300 border-[#2b2516]'
                                }`}
                              >
                                Monde ({statusFiltered.length})
                              </button>
                              {WORLD_CONTINENTS_UI.map((cont) => {
                                const cnt = tabContinentCounts.get(cont) || 0;
                                const isSel = selectedContinentFilter === cont;
                                return (
                                  <button
                                    key={`t_cont_${cont}`}
                                    type="button"
                                    onClick={() => {
                                      setSelectedContinentFilter(cont);
                                      setSelectedCountryFilter('ALL');
                                      setSelectedCompetitionFilter('ALL');
                                    }}
                                    className={`shrink-0 px-2 py-1 rounded-lg border text-[9px] font-bold ${
                                      isSel
                                        ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                        : cnt > 0
                                        ? 'bg-[#181820] text-gray-200 border-[#2b2516]'
                                        : 'bg-[#111117] text-gray-500 border-[#201c13]'
                                    }`}
                                  >
                                    {WORLD_CONTINENT_SHORT_LABEL[cont] || cont} ({cnt})
                                  </button>
                                );
                              })}
                            </div>
                            <div className="grid grid-cols-2 gap-1.5">
                              <select
                                aria-label="Pays (Matchs)"
                                value={selectedCountryFilter}
                                onChange={(e) => {
                                  setSelectedCountryFilter(e.target.value);
                                  setSelectedCompetitionFilter('ALL');
                                }}
                                className="bg-[#0d0d13] border border-[#2d2616] rounded-lg px-2 py-1 text-[10px] text-gray-200 focus:outline-none focus:border-[#d4af37]"
                              >
                                <option value="ALL">Tous pays ({tabCountryOptions.size})</option>
                                {Array.from(tabCountryOptions.entries())
                                  .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
                                  .map(([country, cnt]) => (
                                    <option key={`tc_${country}`} value={country}>
                                      {country} ({cnt})
                                    </option>
                                  ))}
                              </select>
                              <select
                                aria-label="Championnat (Matchs)"
                                value={selectedCompetitionFilter}
                                onChange={(e) => setSelectedCompetitionFilter(e.target.value)}
                                className="bg-[#0d0d13] border border-[#2d2616] rounded-lg px-2 py-1 text-[10px] text-gray-200 focus:outline-none focus:border-[#d4af37]"
                              >
                                <option value="ALL">Tous championnats ({tabCompOptions.size})</option>
                                {Array.from(tabCompOptions.values())
                                  .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name))
                                  .map((c) => (
                                    <option key={`tl_${c.code}`} value={c.code}>
                                      {c.name} ({c.count})
                                    </option>
                                  ))}
                              </select>
                            </div>
                          </div>

                          {/* Statut dédié Ligue 1 Burkina Faso (API-Football v3 — zéro donnée fictive) */}
                          {burkinaStatus && (
                            <div
                              className={`rounded-xl px-2.5 py-1.5 border text-[10px] flex items-center justify-between gap-2 ${
                                burkinaStatus.available
                                  ? 'bg-[#102016] border-emerald-500/40 text-emerald-200'
                                  : 'bg-[#1b160c] border-amber-500/40 text-amber-200'
                              }`}
                            >
                              <span className="truncate">
                                <strong className="text-[#f5d77f]">BF • Ligue 1 Burkina Faso :</strong>{' '}
                                {burkinaStatus.available
                                  ? burkinaStatus.count > 0
                                    ? `${burkinaStatus.count} match(s) officiel(s) intégré(s) (AUJ/SAM/DIM/TOUTES)`
                                    : 'Source active — 0 match programmé sur 10 jours'
                                  : `Données indisponibles${burkinaStatus.errorCode ? ` (${burkinaStatus.errorCode})` : ''}`}
                              </span>
                              <span className="text-[9px] font-mono text-gray-300 shrink-0">API-Football v3</span>
                            </div>
                          )}

                          {activeMatchError && (() => {
                            const isTempRateLimit = /429|limitation|quota|9 req\/min|10 req\/min/i.test(activeMatchError);
                            return (
                              <div
                                className={`p-2.5 rounded-xl text-[10px] space-y-1.5 border ${
                                  isTempRateLimit
                                    ? 'bg-[#261e0c] border-amber-500/45 text-amber-100'
                                    : 'bg-[#291717] border-red-500/40 text-red-200'
                                }`}
                              >
                                <div>
                                  <span className={`font-bold ${isTempRateLimit ? 'text-[#f5d77f]' : 'text-red-400'}`}>
                                    {isTempRateLimit
                                      ? `Pause temporaire HTTP 429 — ${effectiveTarget === 'render' ? 'Render' : 'Serveur local AI Studio'} (ce n’est pas une absence de matchs) : `
                                      : `Erreur serveur / API (${effectiveTarget === 'render' ? activeRenderUrl : 'Serveur local AI Studio /api'}) : `}
                                  </span>
                                  {activeMatchError}
                                  {!IS_HOSTED_ON_RENDER && effectiveTarget === 'local' && /400|INVALID_API_KEY/i.test(activeMatchError) && (
                                    <span className="block mt-1 text-[#f5d77f]">
                                      Note : cette erreur provient du serveur local AI Studio. Cliquez sur « Basculer Serveur Render (/api) » ci-dessous pour utiliser la production Render.
                                    </span>
                                  )}
                                </div>
                                <div className="flex flex-wrap gap-1.5">
                                  <button
                                    type="button"
                                    disabled={cooldownSecondsLeft > 0}
                                    onClick={() => fetchMatchesAndAnalyses(undefined, !isTempRateLimit)}
                                    className={`px-2.5 py-1 rounded font-bold disabled:opacity-50 disabled:cursor-not-allowed border ${
                                      isTempRateLimit
                                        ? 'bg-amber-500/20 border-amber-400/40 text-[#f5d77f]'
                                        : 'bg-red-500/20 border-red-400/40 text-red-200'
                                    }`}
                                  >
                                    {cooldownSecondsLeft > 0 ? `Réessayer (${cooldownSecondsLeft}s)` : 'Réessayer'}
                                  </button>
                                {!IS_HOSTED_ON_RENDER && (
                                  <button
                                    type="button"
                                    onClick={() => switchApiTarget(effectiveTarget === 'render' ? 'local' : 'render')}
                                    className="px-2.5 py-1 rounded bg-[#d4af37] text-black font-bold"
                                  >
                                    {effectiveTarget === 'render'
                                      ? 'Basculer Serveur Local (/api)'
                                      : 'Basculer Serveur Render (/api)'}
                                  </button>
                                )}
                              </div>
                            </div>
                            );
                          })()}

                          {isLoadingMatches && displayedMatches.length === 0 && (
                            <div className="bg-[#17171e] border border-[#2f2716] p-4 rounded-xl text-center space-y-1.5">
                              <RefreshCw className="w-4 h-4 text-[#f5d77f] animate-spin mx-auto" />
                              <div className="text-[11px] font-bold text-[#f5d77f]">Chargement des matchs réels...</div>
                            </div>
                          )}

                          {!isLoadingMatches && !activeMatchError && displayedMatches.length === 0 && (
                            <div className="space-y-3">
                              <div className="bg-[#17171e] border border-[#2f2716] p-4 rounded-xl text-center text-[11px] text-gray-300 space-y-2.5">
                                <div className="font-bold text-[#f5d77f]">
                                  {selectedDateFilter === todayOuagaKey
                                    ? `0 match officiel aujourd'hui (${formatDateChipDisplay(todayOuagaKey, todayOuagaKey).bottom} — GMT Africa/Ouagadougou)`
                                    : '0 match officiel pour ce filtre sur football-data.org v4'}
                                </div>
                                <div className="text-[10px] text-gray-400 leading-relaxed">
                                  {selectedDateFilter === todayOuagaKey
                                    ? `Aucune rencontre officielle n'est programmée ce jour dans les compétitions football-data.org v4 autorisées (aucun match fictif généré).${nextAvailableMatchDay ? ` Prochaine journée : ${nextAvailableMatchDay.chip.top} ${nextAvailableMatchDay.chip.bottom} (${nextAvailableMatchDay.count} matchs) • ${statusFiltered.length} matchs disponibles.` : ''}`
                                    : 'Aucune rencontre officielle trouvée pour cette combinaison date/statut sur football-data.org v4.'}
                                </div>
                                <div className="flex items-center justify-center gap-2 flex-wrap">
                                  {nextAvailableMatchDay && selectedDateFilter !== nextAvailableMatchDay.dateKey && (
                                    <button
                                      type="button"
                                      onClick={() => selectDateTab(nextAvailableMatchDay.dateKey)}
                                      className="px-3 py-1 rounded-lg bg-[#d4af37] text-black font-bold text-[10px]"
                                    >
                                      Voir {nextAvailableMatchDay.chip.top} {nextAvailableMatchDay.chip.bottom} ({nextAvailableMatchDay.count})
                                    </button>
                                  )}
                                  {selectedDateFilter !== 'ALL' && (
                                    <button
                                      type="button"
                                      onClick={() => selectDateTab('ALL')}
                                      className="px-3 py-1 rounded-lg bg-[#252014] border border-[#d4af37]/40 text-[#f5d77f] font-bold text-[10px]"
                                    >
                                      Toutes les dates ({statusFiltered.length})
                                    </button>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                                    className="px-3 py-1 rounded-lg bg-[#1a1812] border border-[#d4af37]/30 text-gray-200 font-bold text-[10px]"
                                  >
                                    ↻ Actualiser
                                  </button>
                                </div>
                              </div>

                              {selectedDateFilter !== 'ALL' &&
                                selectedDateFilter >= todayOuagaKey &&
                                nextAvailableMatchDay &&
                                nextAvailableMatchDay.dateKey !== selectedDateFilter &&
                                matchStatusFilter !== 'FINISHED' &&
                                matchStatusFilter !== 'LIVE' && (() => {
                                  const nextDayList = statusFiltered.filter(
                                    (m) => getMatchOuagaDateKey(m) === nextAvailableMatchDay.dateKey
                                  );
                                  if (nextDayList.length === 0) return null;
                                  return (
                                    <div className="bg-[#121218] border border-[#d4af37]/35 rounded-2xl overflow-hidden">
                                      <div className="bg-[#1b170d] border-b border-[#d4af37]/30 px-3 py-2 flex items-center justify-between gap-2">
                                        <span className="text-[11px] font-black text-[#f5d77f]">
                                          Prochaine journée disponible : {nextAvailableMatchDay.chip.top} {nextAvailableMatchDay.chip.bottom}
                                        </span>
                                        <span className="text-[9px] text-[#d4af37] font-mono tabular-nums">
                                          {nextDayList.length} match{nextDayList.length > 1 ? 's' : ''}
                                        </span>
                                      </div>
                                      <div className="divide-y divide-[#221e14]">
                                        {nextDayList.map((m) => (
                                          <div
                                            key={`m_next_${m.id}`}
                                            onClick={() => void selectMatchForAnalysis(m)}
                                            role="button"
                                            tabIndex={0}
                                            onKeyDown={(ev) => {
                                              if (ev.key === 'Enter' || ev.key === ' ') {
                                                ev.preventDefault();
                                                void selectMatchForAnalysis(m);
                                              }
                                            }}
                                            className="p-3 hover:bg-[#191922] cursor-pointer transition-all space-y-1.5"
                                          >
                                            <div className="flex items-center justify-between text-[9px] text-gray-400">
                                              <span className="font-bold text-[#d4af37] truncate">{m.competition?.name}</span>
                                              <span className="font-mono tabular-nums shrink-0">
                                                {formatMatchDateTime(m.utcDate)} GMT
                                              </span>
                                            </div>
                                            <div className="flex items-center justify-between gap-2">
                                              <div className="flex-1 flex items-center gap-2 min-w-0">
                                                <ClubCrest name={m.homeTeam.name} tla={m.homeTeam.tla} crest={m.homeTeam.crest} size="sm" />
                                                <span className="text-[11px] font-bold text-white truncate">
                                                  {m.homeTeam.name || m.homeTeam.shortName}
                                                </span>
                                              </div>
                                              <span className="px-2 py-0.5 rounded bg-[#0b0b0f] border border-[#2c2516] font-mono text-[10px] font-black text-[#f5d77f]">
                                                VS
                                              </span>
                                              <div className="flex-1 flex items-center justify-end gap-2 min-w-0">
                                                <span className="text-[11px] font-bold text-white truncate text-right">
                                                  {m.awayTeam.name || m.awayTeam.shortName}
                                                </span>
                                                <ClubCrest name={m.awayTeam.name} tla={m.awayTeam.tla} crest={m.awayTeam.crest} size="sm" />
                                              </div>
                                            </div>
                                            <div className="flex items-center justify-end pt-1">
                                              <button
                                                type="button"
                                                onClick={(ev) => {
                                                  ev.stopPropagation();
                                                  void selectMatchForAnalysis(m);
                                                }}
                                                className="px-2.5 py-1 rounded-lg bg-[#241d0c] border border-[#d4af37]/60 text-[#f5d77f] hover:bg-[#d4af37] hover:text-black text-[9px] font-black uppercase tracking-wider transition-colors"
                                              >
                                                {(() => {
                                                  const cached = clientAnalysisCacheRef.current.get(m.id);
                                                  const hasReal = cached && Date.now() - cached.timestamp < ANALYSIS_CACHE_TTL_MS && !cached.analysis.insufficientData;
                                                  return hasReal ? 'Voir Analyse' : 'Analyser';
                                                })()}
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    </div>
                                  );
                                })()}
                            </div>
                          )}

                          {/* Matchs regroupés par date (AUJOURD'HUI, DEMAIN, jours suivants) puis par championnat */}
                          <div className="space-y-3">
                            {matchDateGroups.map((dateGroup) => (
                              <div key={`m_date_${dateGroup.dateKey}`} className="space-y-2.5">
                                <div className="flex items-center justify-between gap-2 px-3 py-1.5 rounded-xl bg-gradient-to-r from-[#241d0d] to-[#14141b] border border-[#d4af37]/45">
                                  <span className="text-[10px] font-black text-[#f5d77f] uppercase tracking-wider">
                                    {dateGroup.label}
                                  </span>
                                  <span className="text-[9px] font-mono font-bold text-[#d4af37] tabular-nums shrink-0">
                                    {dateGroup.totalCount} match{dateGroup.totalCount > 1 ? 's' : ''}
                                  </span>
                                </div>
                                {dateGroup.leagues.map((group) => (
                                  <div key={`m_grp_${dateGroup.dateKey}_${group.name}`} className="bg-[#121218] border border-[#282216] rounded-2xl overflow-hidden">
                                    <div className="bg-[#18150f] border-b border-[#2b2416] px-3 py-2 flex items-center justify-between gap-2">
                                      <div className="flex items-center gap-2 min-w-0">
                                        <LeagueEmblem name={group.name} emblem={group.emblem} />
                                        <span className="text-[11px] font-black text-[#f5d77f] truncate">{group.name}</span>
                                      </div>
                                      <span className="text-[9px] text-gray-400 font-mono shrink-0 tabular-nums">{group.items.length}</span>
                                    </div>

                                <div className="divide-y divide-[#221e14]">
                                  {group.items.map(m => {
                                    const statusMeta = getMatchStatusMeta(m.status);
                                    const a = analysisByMatchId.get(m.id);
                                    const hasScore =
                                      m.score?.fullTime?.home !== null &&
                                      m.score?.fullTime?.home !== undefined &&
                                      m.score?.fullTime?.away !== null &&
                                      m.score?.fullTime?.away !== undefined;
                                    let pronoText = 'Voir l\'analyse Poisson 5M →';
                                    let pronoMeta = 'Statistiques 5M';
                                    let hasRealProno = false;
                                    if (a) {
                                      if (a.insufficientData) {
                                        pronoText = 'Historique < 5M : voir détails réels';
                                        pronoMeta = 'Détails →';
                                      } else if (a.doubleChance) {
                                        hasRealProno = true;
                                        const p1x = parseInt(a.doubleChance.choice1X.estimatedProbability, 10) || 0;
                                        const px2 = parseInt(a.doubleChance.choiceX2.estimatedProbability, 10) || 0;
                                        const bestDc = p1x >= px2 ? a.doubleChance.choice1X : a.doubleChance.choiceX2;
                                        pronoText = `${bestDc.label} (${bestDc.estimatedProbability})`;
                                        pronoMeta = `${(a.exactScoresTop10?.[0] || a.exactScoresTop5?.[0] || a.exactScoresEstimated?.[0])?.score || '-'} • Qualité ${a.confidence.percentage ?? '--'}/100`;
                                      }
                                    }

                                    return (
                                      <div
                                        key={m.id}
                                        onClick={() => void selectMatchForAnalysis(m)}
                                        role="button"
                                        tabIndex={0}
                                        onKeyDown={(ev) => {
                                          if (ev.key === 'Enter' || ev.key === ' ') {
                                            ev.preventDefault();
                                            void selectMatchForAnalysis(m);
                                          }
                                        }}
                                        className="p-3 hover:bg-[#191922] cursor-pointer transition-all space-y-2"
                                      >
                                        <div className="flex items-center justify-between text-[9px] text-gray-400">
                                          <span className="flex items-center gap-1 font-mono tabular-nums">
                                            <Clock className="w-2.5 h-2.5 text-gray-500" />
                                            {formatMatchDateTime(m.utcDate)} GMT
                                          </span>
                                          <span className={`px-1.5 py-0.5 rounded font-bold ${statusMeta.badgeClass}`}>
                                            {statusMeta.label}
                                          </span>
                                        </div>

                                        <div className="flex items-center justify-between gap-2">
                                          <div className="flex-1 flex items-center gap-2 min-w-0">
                                            <ClubCrest name={m.homeTeam.name} tla={m.homeTeam.tla} crest={m.homeTeam.crest} size="sm" />
                                            <span className="text-[11px] font-bold text-white truncate">
                                              {m.homeTeam.name || m.homeTeam.shortName}
                                            </span>
                                          </div>

                                          <div className="px-2.5 py-1 text-[11px] font-mono font-black text-[#f5d77f] bg-[#0b0b0f] rounded-lg border border-[#2b2719] shrink-0 tabular-nums">
                                            {hasScore
                                              ? `${m.score!.fullTime!.home} - ${m.score!.fullTime!.away}`
                                              : 'VS'}
                                          </div>

                                          <div className="flex-1 flex items-center justify-end gap-2 min-w-0">
                                            <span className="text-[11px] font-bold text-white text-right truncate">
                                              {m.awayTeam.name || m.awayTeam.shortName}
                                            </span>
                                            <ClubCrest name={m.awayTeam.name} tla={m.awayTeam.tla} crest={m.awayTeam.crest} size="sm" />
                                          </div>
                                        </div>

                                        <div className="pt-1.5 border-t border-[#1e1b13] flex items-center justify-between gap-2 text-[10px]">
                                          <div className="min-w-0 flex-1">
                                            <div className={hasRealProno ? 'text-[#f5d77f] font-bold truncate' : 'text-gray-300 truncate'}>
                                              {pronoText}
                                            </div>
                                            {hasRealProno && (
                                              <div className="text-[8px] text-[#d4af37] font-mono font-bold tabular-nums truncate">
                                                {pronoMeta}
                                              </div>
                                            )}
                                          </div>
                                          <button
                                            type="button"
                                            onClick={(ev) => {
                                              ev.stopPropagation();
                                              void selectMatchForAnalysis(m);
                                            }}
                                            className="shrink-0 px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#f5d77f] to-[#d4af37] text-black font-black text-[9px] uppercase tracking-wider hover:brightness-110"
                                          >
                                            {a ? 'Voir Analyse' : 'Analyser'}
                                          </button>
                                        </div>
                                        {a && (
                                          <div className="flex flex-wrap items-center justify-between gap-1.5 text-[8px] font-mono tabular-nums pt-0.5">
                                            <span className={a.cornersData?.available ? 'text-emerald-300' : 'text-amber-300/90'}>
                                              Corners : {a.cornersData?.available && a.cornersData.expectedCorners ? `${a.cornersData.expectedCorners.total} att. (${a.cornersData.reliability || 'OK'})` : 'Données indisponibles'}
                                            </span>
                                            <span className={a.halfTimePrediction?.probabilities ? 'text-[#f5d77f]' : 'text-amber-300/90'}>
                                              1ère MT : {a.halfTimePrediction?.probabilities ? `${a.halfTimePrediction.goalInFirstHalf ? `But Oui ${a.halfTimePrediction.goalInFirstHalf.yes}` : `O0.5 ${a.halfTimePrediction.probabilities.over0_5}`} • ${a.halfTimePrediction.exactScores?.[0]?.score || '-'}` : 'Données insuffisantes'}
                                            </span>
                                          </div>
                                        )}
                                      </div>
                                    );
                                  })}
                                    </div>
                                  </div>
                                ))}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })()}

                    {/* 3. ANALYSES DES MATCHS (Modèle Statistique Poisson — 5 derniers matchs réels) */}
                    {phoneScreen === 'analyses' && (() => {
                      const baseSelectableMatches = matches.length > 0 ? matches : historyMatches;
                      const analysisByMatchId = new Map<number, MatchAnalysis>();
                      for (const a of analyses) {
                        analysisByMatchId.set(Number(a.matchId), a);
                      }
                      const getLocalTier = (m: RealMatch): { tier: 'HAUTE' | 'MODEREE' | 'LIMITEE' | 'INSUFFISANTE'; rank: number; score: number } => {
                        const a = analysisByMatchId.get(Number(m.id));
                        if (!a || a.insufficientData) return { tier: 'INSUFFISANTE', rank: 4, score: 0 };
                        const score = Number(a.confidence?.percentage ?? 0);
                        if (a.reliabilityTier) {
                          const rk = a.reliabilityRank ?? (a.reliabilityTier === 'HAUTE' ? 1 : a.reliabilityTier === 'MODEREE' ? 2 : a.reliabilityTier === 'LIMITEE' ? 3 : 4);
                          return { tier: a.reliabilityTier, rank: rk, score };
                        }
                        if (a.hasComplete5History && score >= 75) return { tier: 'HAUTE', rank: 1, score };
                        if (a.hasComplete5History || score >= 55) return { tier: 'MODEREE', rank: 2, score };
                        return { tier: 'LIMITEE', rank: 3, score };
                      };
                      const tierCounts = { ALL: baseSelectableMatches.length, HAUTE: 0, MODEREE: 0, LIMITEE: 0, INSUFFISANTE: 0 };
                      const compSet = new Set<string>();
                      for (const m of baseSelectableMatches) {
                        const t = getLocalTier(m).tier;
                        tierCounts[t]++;
                        compSet.add(m.competition?.code || m.competition?.name || 'AUTRE');
                      }
                      const todayRealCount = baseSelectableMatches.filter((m) => getMatchOuagaDateKey(m) === todayOuagaKey).length;
                      const selectableMatches = [...baseSelectableMatches]
                        .filter((m) => reliabilityFilter === 'ALL' || getLocalTier(m).tier === reliabilityFilter)
                        .sort((a, b) => {
                          const ta = getLocalTier(a);
                          const tb = getLocalTier(b);
                          if (ta.rank !== tb.rank) return ta.rank - tb.rank;
                          if (tb.score !== ta.score) return tb.score - ta.score;
                          return new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime();
                        });
                      return (
                      <div className="p-3.5 space-y-3">
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3 flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider mb-1">
                              Analyses Poisson (5 Derniers Matchs)
                            </h3>
                            <p className="text-[10px] text-gray-300">
                              Sélectionnez un match réel football-data.org v4. Zéro statistique, corner, possession ou compo inventée.
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => {
                              const mObj = selectableMatches.find(x => x.id === selectedAnalysisMatchId) || selectableMatches[0];
                              if (!mObj || matchesError) {
                                void fetchMatchesAndAnalyses(undefined, true);
                              }
                              if (mObj) {
                                void selectMatchForAnalysis(mObj, false, undefined, true);
                              }
                            }}
                            disabled={cooldownSecondsLeft > 0}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[10px] flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <RefreshCw className={`w-3 h-3 ${(isLoadingMatches || isLoadingSelectedAnalysis) ? 'animate-spin' : ''}`} />
                            <span>{cooldownSecondsLeft > 0 ? `${cooldownSecondsLeft}s` : 'Actualiser'}</span>
                          </button>
                        </div>

                        {/* 5 boutons clairs pour chaque type d'analyse */}
                        <div className="grid grid-cols-5 gap-1" role="tablist" aria-label="Types d'analyse">
                          {([
                            { key: 'ALL', label: 'Tout' },
                            { key: 'SCREENSHOT', label: 'Capture' },
                            { key: 'POISSON', label: 'Poisson' },
                            { key: 'CUSTOM', label: 'Perso.' },
                            { key: 'CORNERS', label: 'Corners' },
                          ] as const).map((mode) => (
                            <button
                              key={mode.key}
                              type="button"
                              role="tab"
                              aria-selected={analysisTabMode === mode.key}
                              onClick={() => setAnalysisTabMode(mode.key)}
                              className={`py-2 px-1 rounded-xl text-[9.5px] font-black uppercase tracking-wide border transition-all ${
                                analysisTabMode === mode.key
                                  ? 'bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] text-black border-[#fff2be]/50 shadow-md shadow-[#d4af37]/20'
                                  : 'bg-[#121218] text-gray-300 border-[#2f2716] hover:border-[#d4af37]/60 hover:text-[#f5d77f]'
                              }`}
                            >
                              {mode.label}
                            </button>
                          ))}
                        </div>

                        {(analysisTabMode === 'ALL' || analysisTabMode === 'SCREENSHOT') && (
                          <Suspense fallback={<LazyPanelFallback label="Analyse par capture" />}>
                            <ScreenshotMatchAnalysisPanel
                              apiBaseUrl={effectiveBaseUrl}
                              cooldownSecondsLeft={cooldownSecondsLeft}
                              onRateLimit={registerRateLimit}
                              targetLabel={IS_HOSTED_ON_RENDER || effectiveTarget === 'render' ? 'RENDER V4' : 'LOCAL /api'}
                            />
                          </Suspense>
                        )}
                        {(analysisTabMode === 'ALL' || analysisTabMode === 'CUSTOM') && (
                          <Suspense fallback={<LazyPanelFallback label="Analyse personnalisée" />}>
                            <CustomMatchAnalysisPanel
                              apiBaseUrl={effectiveBaseUrl}
                              cooldownSecondsLeft={cooldownSecondsLeft}
                              onRateLimit={registerRateLimit}
                              targetLabel={IS_HOSTED_ON_RENDER || effectiveTarget === 'render' ? 'RENDER V4' : 'LOCAL /api'}
                            />
                          </Suspense>
                        )}

                        {/* Carte spéciale CORNERS VIP (API-Football v3 — zéro donnée inventée) */}
                        {(analysisTabMode === 'ALL' || analysisTabMode === 'CORNERS') && (() => {
                          const realCornerAnalyses = analyses
                            .filter((a) => a.cornersData?.available && a.cornersData.expectedCorners && Array.isArray(a.cornersData.overUnderLines) && a.cornersData.overUnderLines.length > 0)
                            .sort((a, b) => {
                              const rank = (r?: string) => {
                                const low = String(r || '').toLowerCase();
                                if (low.includes('élev') || low.includes('haute')) return 1;
                                if (low.includes('modér')) return 2;
                                return 3;
                              };
                              return rank(a.cornersData.reliability) - rank(b.cornersData.reliability);
                            });
                          const firstUnavailable = analyses.find((a) => a.cornersData && !a.cornersData.available)?.cornersData;
                          const cornersSuspended =
                            firstUnavailable?.reasonCode === 'ACCOUNT_SUSPENDED' ||
                            serverCoupons?.cornersVip?.reasonCode === 'ACCOUNT_SUSPENDED';
                          const focusMatch = realCornerAnalyses[0]
                            ? baseSelectableMatches.find((m) => m.id === realCornerAnalyses[0].matchId)
                            : baseSelectableMatches[0];

                          return (
                            <div className="bg-gradient-to-br from-[#1b160b] via-[#121218] to-[#0d0d12] border border-[#d4af37]/60 rounded-xl p-3 space-y-2 shadow-lg shadow-black/40">
                              <div className="flex items-center justify-between gap-2">
                                <div className="flex items-center gap-1.5">
                                  <Crown className="w-3.5 h-3.5 text-[#f3cf55]" />
                                  <h4 className="text-[11px] font-black text-[#f3cf55] uppercase tracking-wider">
                                    CORNERS VIP
                                  </h4>
                                </div>
                                <span
                                  className={`px-1.5 py-0.5 rounded text-[8px] font-bold border ${
                                    realCornerAnalyses.length > 0
                                      ? 'bg-emerald-950/70 text-emerald-300 border-emerald-500/40'
                                      : 'bg-amber-950/70 text-amber-300 border-amber-500/40'
                                  }`}
                                >
                                  {realCornerAnalyses.length > 0
                                    ? `${realCornerAnalyses.length} MATCH(S) RÉEL(S)`
                                    : 'DONNÉES INDISPONIBLES'}
                                </span>
                              </div>
                              <p className="text-[9px] text-gray-300 leading-snug">
                                Seuils analysés : <strong className="text-[#f5d77f]">6.5 • 7.5 • 8.5 • 9.5 • 10.5 • 11.5</strong> (Plus/Moins, Dom/Ext, Total, 1ère MT si disponible, loi de Poisson via API-Football v3).
                              </p>
                              {realCornerAnalyses.length > 0 ? (
                                <div className="space-y-1.5">
                                  {realCornerAnalyses.slice(0, 4).map((a) => {
                                    const cd = a.cornersData;
                                    const line85 = cd.overUnderLines?.find((l: any) => l.line === 8.5);
                                    const line95 = cd.overUnderLines?.find((l: any) => l.line === 9.5);
                                    const linked = baseSelectableMatches.find((m) => m.id === a.matchId);
                                    return (
                                      <button
                                        key={`cvip_${a.matchId}`}
                                        type="button"
                                        onClick={() => linked && void selectMatchForAnalysis(linked)}
                                        className="w-full text-left bg-[#0d0d12] border border-[#2f2716] hover:border-[#d4af37]/60 rounded-lg p-2 space-y-1 transition-colors"
                                      >
                                        <div className="flex items-center justify-between gap-2 text-[10px]">
                                          <span className="font-bold text-white truncate">{a.matchName}</span>
                                          <span className="text-[8px] px-1.5 py-0.5 rounded bg-[#261f0e] text-[#f5d77f] font-bold shrink-0">
                                            {cd.reliability || 'Modérée'}
                                          </span>
                                        </div>
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[9px] font-mono text-gray-300">
                                          <span>Total att. : <strong className="text-[#f5d77f]">{cd.expectedCorners?.total}</strong></span>
                                          {hasVipAccess ? (
                                            <>
                                              {line85 && <span>+8.5 : <strong className="text-emerald-300">{line85.overPct.toFixed(1)}%</strong></span>}
                                              {line95 && <span>-9.5 : <strong className="text-amber-300">{line95.underPct.toFixed(1)}%</strong></span>}
                                            </>
                                          ) : (
                                            <span className="text-[#f5d77f] font-bold">VIP REQUIS</span>
                                          )}
                                          <span className="text-gray-400">1ère MT : N/D</span>
                                        </div>
                                      </button>
                                    );
                                  })}
                                </div>
                              ) : (
                                <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-[9px] space-y-1">
                                  <div className={`font-bold ${cornersSuspended ? 'text-red-300' : 'text-amber-300'}`}>
                                    {cornersSuspended
                                      ? '⚠️ Données corners temporairement indisponibles (compte API-Football v3 suspendu).'
                                      : 'ℹ️ Données corners temporairement indisponibles.'}
                                  </div>
                                  <div className="text-gray-400 leading-snug">
                                    {cornersSuspended
                                      ? 'Réactivez le compte sur dashboard.api-football.com puis mettez à jour API_FOOTBALL_KEY sur Render. Aucun chiffre de corners n’est inventé.'
                                      : 'Ouvrez un match pour consulter le diagnostic API-Football v3 ou utiliser la saisie manuelle Poisson (seuils 6.5 à 11.5).'}
                                  </div>
                                  <div className="flex flex-wrap gap-1.5 pt-1">
                                    <button
                                      type="button"
                                      disabled={cornersDiagLoading}
                                      onClick={() => void runCornersLiveDiagnostic()}
                                      className="px-2.5 py-1 rounded bg-[#1d190f] border border-[#d4af37]/60 text-[#f5d77f] font-bold text-[9px] flex items-center gap-1 disabled:opacity-50"
                                    >
                                      <RefreshCw className={`w-3 h-3 ${cornersDiagLoading ? 'animate-spin' : ''}`} />
                                      <span>{cornersDiagLoading ? 'Test...' : 'Tester API-Football'}</span>
                                    </button>
                                    {focusMatch && (
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setAnalysisTabMode('POISSON');
                                          void selectMatchForAnalysis(focusMatch);
                                        }}
                                        className="px-2.5 py-1 rounded bg-[#261f0e] border border-[#d4af37]/50 text-[#f5d77f] font-bold text-[9px]"
                                      >
                                        Calculateur Corners →
                                      </button>
                                    )}
                                  </div>
                                  {cornersDiagResult && (
                                    <div
                                      className={`mt-1.5 p-2 rounded border text-[9px] leading-snug ${
                                        cornersDiagResult.connected
                                          ? 'bg-emerald-950/60 border-emerald-500/40 text-emerald-200'
                                          : cornersDiagResult.errorCode === 'ACCOUNT_SUSPENDED'
                                            ? 'bg-red-950/60 border-red-500/40 text-red-200'
                                            : 'bg-amber-950/60 border-amber-500/40 text-amber-200'
                                      }`}
                                    >
                                      <div className="font-bold">
                                        {cornersDiagResult.connected
                                          ? '✓ API-Football v3 connecté'
                                          : `✕ API-Football v3 non connecté${cornersDiagResult.errorCode ? ` (${cornersDiagResult.errorCode})` : ''}`}
                                      </div>
                                      <div>{cornersDiagResult.message || cornersDiagResult.error || 'Aucune donnée retournée.'}</div>
                                      {cornersDiagResult.checkedAtUtc && (
                                        <div className="text-[8px] opacity-80 font-mono mt-0.5">
                                          Vérifié : {cornersDiagResult.checkedAtUtc.slice(0, 19).replace('T', ' ')} UTC
                                        </div>
                                      )}
                                    </div>
                                  )}
                                </div>
                              )}
                            </div>
                          );
                        })()}

                        {analysisTabMode === 'CORNERS' && selectedAnalysis?.cornersData && (
                          <CornersPoissonCard
                            matchId={selectedAnalysis.matchId}
                            matchName={selectedAnalysis.matchName}
                            cornersData={selectedAnalysis.cornersData}
                          />
                        )}

                        {(analysisTabMode === 'ALL' || analysisTabMode === 'POISSON') && matchesError && (
                          <div className="p-2.5 bg-[#291717] border border-red-500/40 rounded-xl text-[10px] text-red-200 space-y-1.5">
                            <div><strong className="text-red-400">Erreur API : </strong>{matchesError}</div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={cooldownSecondsLeft > 0}
                                onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                                className="px-2.5 py-1 rounded bg-red-500/20 text-red-200 border border-red-400/40 font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                              >
                                {cooldownSecondsLeft > 0 ? `Réessayer (${cooldownSecondsLeft}s)` : 'Réessayer'}
                              </button>
                              {!IS_HOSTED_ON_RENDER && (
                                <button
                                  type="button"
                                  onClick={() => switchApiTarget(effectiveTarget === 'render' ? 'local' : 'render')}
                                  className="px-2.5 py-1 rounded bg-[#d4af37] text-black font-bold"
                                >
                                  {effectiveTarget === 'render'
                                    ? 'Basculer Serveur Local (/api)'
                                    : 'Basculer Serveur Render (/api)'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {(analysisTabMode === 'ALL' || analysisTabMode === 'POISSON') && selectedAnalysisError && (
                          <div className="p-2.5 bg-red-950/60 border border-red-500/40 rounded-lg text-[10px] text-red-100 space-y-1.5">
                            <div>⚠️ {selectedAnalysisError}</div>
                            <div className="flex flex-wrap gap-1.5">
                              {selectedAnalysisMatchId && (
                                <button
                                  type="button"
                                  disabled={isLoadingSelectedAnalysis || cooldownSecondsLeft > 0}
                                  onClick={() => {
                                    const found = selectableMatches.find(x => x.id === selectedAnalysisMatchId);
                                    if (found) void selectMatchForAnalysis(found, false, undefined, true);
                                  }}
                                  className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/40 text-red-200 font-bold disabled:opacity-50 disabled:cursor-not-allowed"
                                >
                                  {cooldownSecondsLeft > 0 ? `Réessayer dans ${cooldownSecondsLeft}s` : 'Réessayer l\'analyse'}
                                </button>
                              )}
                              {!IS_HOSTED_ON_RENDER && (
                                <button
                                  type="button"
                                  onClick={() => switchApiTarget(effectiveTarget === 'render' ? 'local' : 'render')}
                                  className="px-2.5 py-1 rounded bg-[#d4af37] text-black font-bold"
                                >
                                  {effectiveTarget === 'render'
                                    ? 'Basculer Serveur Local (/api)'
                                    : 'Basculer Serveur Render (/api)'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {/* Sélecteur de match réel classé par fiabilité */}
                        {(analysisTabMode === 'ALL' || analysisTabMode === 'POISSON') && (baseSelectableMatches.length > 0 ? (
                          <div className="bg-[#121218] border border-[#2b2516] rounded-xl p-2.5 space-y-2">
                            <div className="grid grid-cols-3 gap-1.5 text-center">
                              <div className="bg-[#0a0a0e] border border-[#2a2417] rounded-lg py-1 px-1.5">
                                <div className="text-[8px] text-gray-400 uppercase font-bold">Aujourd’hui</div>
                                <div className="text-[11px] font-black text-[#f3cf55]">{todayRealCount}</div>
                              </div>
                              <div className="bg-[#0a0a0e] border border-[#2a2417] rounded-lg py-1 px-1.5">
                                <div className="text-[8px] text-gray-400 uppercase font-bold">Total (10j)</div>
                                <div className="text-[11px] font-black text-white">{baseSelectableMatches.length}</div>
                              </div>
                              <div className="bg-[#0a0a0e] border border-[#2a2417] rounded-lg py-1 px-1.5">
                                <div className="text-[8px] text-gray-400 uppercase font-bold">Championnats</div>
                                <div className="text-[11px] font-black text-emerald-300">{compSet.size}</div>
                              </div>
                            </div>
                            <div className="flex flex-wrap gap-1">
                              {([
                                { key: 'ALL', label: `Tous (${tierCounts.ALL})` },
                                { key: 'HAUTE', label: `Haute (${tierCounts.HAUTE})` },
                                { key: 'MODEREE', label: `Modérée (${tierCounts.MODEREE})` },
                                { key: 'LIMITEE', label: `Limitée (${tierCounts.LIMITEE})` }
                              ] as const).map((tab) => (
                                <button
                                  key={tab.key}
                                  type="button"
                                  onClick={() => setReliabilityFilter(tab.key)}
                                  className={`px-2 py-0.5 rounded text-[9px] font-bold border transition-all ${
                                    reliabilityFilter === tab.key
                                      ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                      : 'bg-[#1a1a22] text-gray-300 border-[#2c2516]'
                                  }`}
                                >
                                  {tab.label}
                                </button>
                              ))}
                            </div>
                            <label className="text-[10px] font-bold text-[#f5d77f] block">
                              Matchs officiels classés par fiabilité ({selectableMatches.length} affichés{matches.length === 0 ? ' • terminés récents' : ''}) :
                            </label>
                            <div className="flex gap-1.5 items-center">
                              <select
                                value={selectedAnalysisMatchId ?? ''}
                                onChange={(e) => {
                                  const id = Number(e.target.value);
                                  const found = selectableMatches.find(m => m.id === id);
                                  if (found) void selectMatchForAnalysis(found, false);
                                }}
                                className="flex-1 min-w-0 bg-[#0a0a0e] border border-[#3a311c] rounded-lg px-2.5 py-2 text-[11px] text-white font-semibold focus:outline-none focus:border-[#d4af37]"
                              >
                                {selectableMatches.map((m) => {
                                  const t = getLocalTier(m);
                                  const tag = t.tier === 'HAUTE' ? '★' : t.tier === 'MODEREE' ? '◆' : t.tier === 'LIMITEE' ? '•' : '○';
                                  return (
                                    <option key={m.id} value={m.id}>
                                      {tag} [{m.competition.code || m.competition.name}] {m.homeTeam.name || m.homeTeam.shortName} vs {m.awayTeam.name || m.awayTeam.shortName}
                                    </option>
                                  );
                                })}
                              </select>
                              <button
                                type="button"
                                disabled={isLoadingSelectedAnalysis || cooldownSecondsLeft > 0}
                                onClick={() => {
                                  const target = selectableMatches.find(m => m.id === selectedAnalysisMatchId) || selectableMatches[0];
                                  if (target) void selectMatchForAnalysis(target, false, undefined, true);
                                }}
                                className="shrink-0 px-2.5 py-2 rounded-lg bg-gradient-to-r from-[#f5d77f] to-[#d4af37] text-black font-black text-[10px] uppercase disabled:opacity-50"
                              >
                                Analyser
                              </button>
                            </div>
                            <div className="flex gap-1.5 overflow-x-auto pt-1 pb-0.5">
                              {selectableMatches.map((m) => {
                                const t = getLocalTier(m);
                                const dotColor =
                                  t.tier === 'HAUTE' ? 'bg-emerald-400' :
                                  t.tier === 'MODEREE' ? 'bg-[#f3cf55]' :
                                  t.tier === 'LIMITEE' ? 'bg-amber-400' : 'bg-gray-500';
                                return (
                                  <button
                                    key={m.id}
                                    type="button"
                                    onClick={() => void selectMatchForAnalysis(m, false)}
                                    className={`shrink-0 px-2 py-1 rounded-lg text-[9px] font-bold border transition-all flex items-center gap-1 ${
                                      selectedAnalysisMatchId === m.id
                                        ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                        : 'bg-[#1a1a22] text-gray-300 border-[#2c2516]'
                                    }`}
                                  >
                                    <span className={`w-1.5 h-1.5 rounded-full ${selectedAnalysisMatchId === m.id ? 'bg-black' : dotColor}`} />
                                    <span>{m.homeTeam.name || m.homeTeam.shortName} vs {m.awayTeam.name || m.awayTeam.shortName}</span>
                                  </button>
                                );
                              })}
                            </div>
                          </div>
                        ) : !isLoadingMatches && !matchesError && (
                          <div className="bg-[#17171e] border border-[#2f2716] p-4 rounded-xl text-center text-xs text-gray-400 space-y-2">
                            <div>Aucune rencontre officielle disponible sur football-data.org v4.</div>
                            <button
                              type="button"
                              onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                              className="px-3 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[11px]"
                            >
                              Actualiser les matchs réels
                            </button>
                          </div>
                        ))}

                        {/* État de chargement (ne bloque plus la vue si un match ou sélecteur est déjà prêt) */}
                        {(analysisTabMode === 'ALL' || analysisTabMode === 'POISSON') && (isLoadingSelectedAnalysis || (isLoadingMatches && selectableMatches.length === 0)) && (
                          <div className="bg-[#17171e] border border-[#2f2716] p-5 rounded-xl text-center space-y-2">
                            <RefreshCw className="w-5 h-5 text-[#f5d77f] animate-spin mx-auto" />
                            <div className="text-xs font-bold text-[#f5d77f]">
                              Calcul Poisson sur les 5 derniers matchs réels...
                            </div>
                            <div className="text-[10px] text-gray-400">
                              Récupération des statistiques officielles football-data.org v4
                            </div>
                          </div>
                        )}

                        {/* Détail de l'analyse sélectionnée */}
                        {(analysisTabMode === 'ALL' || analysisTabMode === 'POISSON') && !isLoadingSelectedAnalysis && selectedAnalysis && (
                          <div className="bg-[#17171e] border border-[#2f2716] p-3.5 rounded-xl space-y-3">
                            <div className="flex items-center justify-between">
                              <span className="text-[10px] font-semibold text-[#f5d77f]">{selectedAnalysis.competition}</span>
                              <span className="text-[10px] text-gray-400 font-mono">
                                {selectedAnalysis.confidence.percentage !== null
                                  ? `Indice qualité données : ${selectedAnalysis.confidence.percentage}/100 (${selectedAnalysis.confidence.label || selectedAnalysis.confidence.stars})`
                                  : 'Données insuffisantes'}
                              </span>
                            </div>

                            <div>
                              <div className="text-xs font-black text-white">{selectedAnalysis.matchName}</div>
                              <div className="text-[10px] text-gray-400 font-mono mt-0.5">
                                {formatMatchDateTime(selectedAnalysis.utcDate)} GMT
                                {selectedAnalysis.poissonParameters ? ` • λ Poisson : ${selectedAnalysis.poissonParameters.lambdaHome} vs ${selectedAnalysis.poissonParameters.lambdaAway}` : ''}
                              </div>
                            </div>

                            {selectedAnalysis.insufficientData ? (
                              <div className="bg-[#111116] p-3 rounded-lg border border-amber-700/40 text-xs text-amber-200 space-y-1.5">
                                <div className="font-bold text-amber-300">⚠️ Données insuffisantes pour cette analyse</div>
                                <div className="text-[10px] leading-relaxed">{selectedAnalysis.reason}</div>
                              </div>
                            ) : (
                              <>
                                {/* Synthèse rapide des 6 marchés principaux */}
                                <div className="grid grid-cols-2 sm:grid-cols-3 gap-1.5 text-[9px]">
                                  <div className="bg-[#111116] border border-[#d4af37]/35 rounded-lg p-1.5">
                                    <div className="text-[7px] text-gray-400 uppercase font-bold">1 / N / 2</div>
                                    <div className="text-[#f5d77f] font-mono font-bold truncate">
                                      {selectedAnalysis.probabilities
                                        ? `${selectedAnalysis.probabilities.homeWin} / ${selectedAnalysis.probabilities.draw} / ${selectedAnalysis.probabilities.awayWin}`
                                        : 'N/D'}
                                    </div>
                                  </div>
                                  <div className="bg-[#111116] border border-[#d4af37]/35 rounded-lg p-1.5">
                                    <div className="text-[7px] text-gray-400 uppercase font-bold">Score probable #1</div>
                                    <div className="text-white font-mono font-black">
                                      {(selectedAnalysis.exactScoresTop10?.[0] || selectedAnalysis.exactScoresTop5?.[0] || selectedAnalysis.exactScoresEstimated?.[0])
                                        ? `${(selectedAnalysis.exactScoresTop10?.[0] || selectedAnalysis.exactScoresTop5?.[0] || selectedAnalysis.exactScoresEstimated?.[0])!.score} (${(selectedAnalysis.exactScoresTop10?.[0] || selectedAnalysis.exactScoresTop5?.[0] || selectedAnalysis.exactScoresEstimated?.[0])!.probability})`
                                        : 'N/D'}
                                    </div>
                                  </div>
                                  <div className="bg-[#111116] border border-[#2f2716] rounded-lg p-1.5">
                                    <div className="text-[7px] text-gray-400 uppercase font-bold">Plus / Moins 2.5</div>
                                    <div className="font-mono font-bold text-emerald-300 truncate">
                                      {selectedAnalysis.goalsEstimation?.over2_5
                                        ? `+${selectedAnalysis.goalsEstimation.over2_5} / -${selectedAnalysis.goalsEstimation.under2_5 || 'N/D'}`
                                        : 'N/D'}
                                    </div>
                                  </div>
                                  <div className="bg-[#111116] border border-[#2f2716] rounded-lg p-1.5">
                                    <div className="text-[7px] text-gray-400 uppercase font-bold">BTTS OUI / NON</div>
                                    <div className="font-mono font-bold text-white truncate">
                                      {selectedAnalysis.goalsEstimation?.bttsYes
                                        ? `${selectedAnalysis.goalsEstimation.bttsYes} / ${selectedAnalysis.goalsEstimation.bttsNo || 'N/D'}`
                                        : 'N/D'}
                                    </div>
                                  </div>
                                  <div className="bg-[#111116] border border-[#2f2716] rounded-lg p-1.5">
                                    <div className="text-[7px] text-gray-400 uppercase font-bold">1ère Mi-Temps</div>
                                    <div className={`font-mono font-bold truncate ${selectedAnalysis.halfTimePrediction?.available ? 'text-[#f5d77f]' : 'text-amber-300'}`}>
                                      {selectedAnalysis.halfTimePrediction?.available
                                        ? (selectedAnalysis.halfTimePrediction.exactScores?.[0]?.score || selectedAnalysis.halfTimePrediction.probabilities?.over0_5 || 'Dispo')
                                        : 'Insuffisant'}
                                    </div>
                                  </div>
                                  <div className="bg-[#111116] border border-[#2f2716] rounded-lg p-1.5">
                                    <div className="text-[7px] text-gray-400 uppercase font-bold">Corners</div>
                                    <div className={`font-mono font-bold truncate ${selectedAnalysis.cornersData?.available ? 'text-emerald-300' : 'text-amber-300'}`}>
                                      {selectedAnalysis.cornersData?.available && selectedAnalysis.cornersData.expectedCorners
                                        ? `Att. ${selectedAnalysis.cornersData.expectedCorners.total}`
                                        : 'Indisponible'}
                                    </div>
                                  </div>
                                </div>

                                {/* SECTION 1 : MATCH COMPLET */}
                                <div className="flex items-center gap-2 pt-0.5">
                                  <span className="h-px flex-1 bg-[#d4af37]/30" />
                                  <span className="text-[9px] font-black tracking-[0.18em] text-[#f5d77f] uppercase">1. MATCH COMPLET</span>
                                  <span className="h-px flex-1 bg-[#d4af37]/30" />
                                </div>
                                {/* Forme récente & Buts marqués (BP) / encaissés (BC) + Moyennes */}
                                {selectedAnalysis.homeForm && selectedAnalysis.awayForm && (() => {
                                  const homeCount = selectedAnalysis.homeForm.matchesCount;
                                  const awayCount = selectedAnalysis.awayForm.matchesCount;
                                  const isComplete5 = homeCount === 5 && awayCount === 5;
                                  return (
                                    <div className="bg-[#111116] p-2.5 rounded-lg border border-[#242016] space-y-2 text-[10px]">
                                      <div className="font-bold text-[#f5d77f]">
                                        Forme récente, BP / BC &amp; Moyennes ({isComplete5 ? '5/5 matchs terminés' : `${homeCount}/5 Dom • ${awayCount}/5 Ext`}) :
                                      </div>
                                      {isComplete5 ? (
                                        <div className="text-[9px] text-emerald-300 bg-emerald-950/30 border border-emerald-700/30 rounded px-2 py-1">
                                          ✓ Historique complet validé : 5/5 derniers matchs terminés officiels par équipe.
                                        </div>
                                      ) : (
                                        <div className="text-[9px] text-amber-300/90 bg-amber-950/30 border border-amber-700/30 rounded px-2 py-1">
                                          ⚠️ Historique incomplet : {homeCount}/5 matchs terminés à domicile, {awayCount}/5 à l'extérieur (aucun match inventé).
                                        </div>
                                      )}
                                      <div className="grid grid-cols-2 gap-2">
                                        <div className="bg-[#181820] p-2 rounded border border-[#2b2719] space-y-1">
                                          <div className="font-bold text-white truncate">Domicile ({homeCount}/5m)</div>
                                          <div className="text-[#f5d77f] font-mono font-bold">Forme : {selectedAnalysis.homeForm.formString}</div>
                                          <div className="text-gray-300 font-mono">BP : {selectedAnalysis.homeForm.goalsFor} • BC : {selectedAnalysis.homeForm.goalsAgainst}</div>
                                          <div className="text-gray-400 font-mono">Moy : {selectedAnalysis.homeForm.avgGoalsFor} BP / {selectedAnalysis.homeForm.avgGoalsAgainst} BC</div>
                                        </div>
                                        <div className="bg-[#181820] p-2 rounded border border-[#2b2719] space-y-1">
                                          <div className="font-bold text-white truncate">Extérieur ({awayCount}/5m)</div>
                                          <div className="text-[#f5d77f] font-mono font-bold">Forme : {selectedAnalysis.awayForm.formString}</div>
                                          <div className="text-gray-300 font-mono">BP : {selectedAnalysis.awayForm.goalsFor} • BC : {selectedAnalysis.awayForm.goalsAgainst}</div>
                                          <div className="text-gray-400 font-mono">Moy : {selectedAnalysis.awayForm.avgGoalsFor} BP / {selectedAnalysis.awayForm.avgGoalsAgainst} BC</div>
                                        </div>
                                      </div>
                                      {selectedAnalysis.homeForm.recentResults?.length > 0 && (
                                        <div className="text-[9px] text-gray-400 space-y-1 pt-1 border-t border-[#231f14]">
                                          <div><strong className="text-gray-300">Dom ({homeCount}/5) :</strong> {selectedAnalysis.homeForm.recentResults.slice(0, 5).join(' • ')}</div>
                                          <div><strong className="text-gray-300">Ext ({awayCount}/5) :</strong> {selectedAnalysis.awayForm.recentResults?.slice(0, 5).join(' • ')}</div>
                                        </div>
                                      )}
                                    </div>
                                  );
                                })()}

                                {/* Attaque, Milieu et Défense */}
                                {selectedAnalysis.tacticalRatings && (
                                  <div className="bg-[#111116] p-2.5 rounded-lg border border-[#242016] text-[10px] space-y-1.5">
                                    <div className="font-bold text-[#f5d77f]">Attaque, Milieu &amp; Défense (Dom vs Ext) :</div>
                                    <div className="space-y-1">
                                      <div className="flex justify-between text-gray-200">
                                        <span>Attaque (44 + 18×Moy.BP)</span>
                                        <span className="font-mono font-bold text-white">{selectedAnalysis.tacticalRatings.home.attack} / 100 vs {selectedAnalysis.tacticalRatings.away.attack} / 100</span>
                                      </div>
                                      <div className="flex justify-between text-gray-200">
                                        <span>Milieu</span>
                                        <span className="font-mono text-amber-300">
                                          {selectedAnalysis.tacticalRatings.home.midfield !== null && selectedAnalysis.tacticalRatings.away.midfield !== null
                                            ? `${selectedAnalysis.tacticalRatings.home.midfield} / 100 vs ${selectedAnalysis.tacticalRatings.away.midfield} / 100`
                                            : 'Indisponible (API v4 sans possession/passes)'}
                                        </span>
                                      </div>
                                      <div className="flex justify-between text-gray-200">
                                        <span>Défense (92 − 17×Moy.BC)</span>
                                        <span className="font-mono font-bold text-white">{selectedAnalysis.tacticalRatings.home.defense} / 100 vs {selectedAnalysis.tacticalRatings.away.defense} / 100</span>
                                      </div>
                                    </div>
                                  </div>
                                )}

                                {/* Probabilités Poisson 1X, X2 et 12 */}
                                {selectedAnalysis.doubleChance && (
                                  <div className="bg-[#111116] p-2.5 rounded-lg border border-[#242016] space-y-1.5 text-[10px]">
                                    <div className="flex items-center justify-between">
                                      <span className="font-bold text-[#f5d77f]">Probabilités Poisson (1X, X2, 12) :</span>
                                      {selectedAnalysis.probabilities && (
                                        <span className="text-[9px] text-emerald-300 font-mono">1+N+2 = 100%</span>
                                      )}
                                    </div>
                                    {selectedAnalysis.probabilities && (
                                      <div className="grid grid-cols-3 gap-1 text-center pb-1 border-b border-[#231f14]">
                                        <div className="bg-[#181820] py-1 rounded text-gray-300">1 : <strong className="text-white">{selectedAnalysis.probabilities.homeWin}</strong></div>
                                        <div className="bg-[#181820] py-1 rounded text-gray-300">N : <strong className="text-white">{selectedAnalysis.probabilities.draw}</strong></div>
                                        <div className="bg-[#181820] py-1 rounded text-gray-300">2 : <strong className="text-white">{selectedAnalysis.probabilities.awayWin}</strong></div>
                                      </div>
                                    )}
                                    <div className="flex items-center justify-between text-gray-200">
                                      <span>{selectedAnalysis.doubleChance.choice1X.label}</span>
                                      <span className="font-bold text-[#10b981] font-mono">{selectedAnalysis.doubleChance.choice1X.estimatedProbability}</span>
                                    </div>
                                    <div className="flex items-center justify-between text-gray-200">
                                      <span>{selectedAnalysis.doubleChance.choiceX2.label}</span>
                                      <span className="font-bold text-[#f5d77f] font-mono">{selectedAnalysis.doubleChance.choiceX2.estimatedProbability}</span>
                                    </div>
                                    {selectedAnalysis.doubleChance.choice12 && (
                                      <div className="flex items-center justify-between text-gray-200">
                                        <span>{selectedAnalysis.doubleChance.choice12.label}</span>
                                        <span className="font-bold text-white font-mono">{selectedAnalysis.doubleChance.choice12.estimatedProbability}</span>
                                      </div>
                                    )}
                                    {selectedAnalysis.goalsEstimation && (() => {
                                      const ge = selectedAnalysis.goalsEstimation;
                                      const lamTotal = typeof ge.expectedTotalGoals === 'number'
                                        ? ge.expectedTotalGoals
                                        : selectedAnalysis.poissonParameters
                                          ? selectedAnalysis.poissonParameters.lambdaHome + selectedAnalysis.poissonParameters.lambdaAway
                                          : null;
                                      const parsePct = (v?: string) => {
                                        if (!v) return null;
                                        const n = parseFloat(v.replace('%', '').replace(',', '.'));
                                        return Number.isFinite(n) ? n : null;
                                      };
                                      const poissonPair = (line: number, rawO?: string, rawU?: string): { o: string; u: string } => {
                                        const pO = parsePct(rawO);
                                        const pU = parsePct(rawU);
                                        if (pO !== null && pU !== null) return { o: `${pO.toFixed(1)}%`, u: `${pU.toFixed(1)}%` };
                                        if (pO !== null) return { o: `${pO.toFixed(1)}%`, u: `${Math.max(0, 100 - pO).toFixed(1)}%` };
                                        if (pU !== null) return { o: `${Math.max(0, 100 - pU).toFixed(1)}%`, u: `${pU.toFixed(1)}%` };
                                        if (lamTotal !== null && Number.isFinite(lamTotal) && lamTotal >= 0) {
                                          const k = Math.floor(line);
                                          let sum = 0;
                                          let term = Math.exp(-lamTotal);
                                          sum += term;
                                          for (let i = 1; i <= k; i++) { term *= lamTotal / i; sum += term; }
                                          const uPct = Math.max(0, Math.min(100, sum * 100));
                                          const oPct = Math.max(0, Math.min(100, 100 - uPct));
                                          return { o: `${oPct.toFixed(1)}%`, u: `${uPct.toFixed(1)}%` };
                                        }
                                        return { o: 'N/D', u: 'N/D' };
                                      };
                                      const rows5 = [
                                        { label: '0.5', ...poissonPair(0.5, ge.over0_5, ge.under0_5) },
                                        { label: '1.5', ...poissonPair(1.5, ge.over1_5, ge.under1_5) },
                                        { label: '2.5', ...poissonPair(2.5, ge.over2_5, ge.under2_5) },
                                        { label: '3.5', ...poissonPair(3.5, ge.over3_5, ge.under3_5) },
                                        { label: '4.5', ...poissonPair(4.5, ge.over4_5, ge.under4_5) },
                                      ];
                                      return (
                                      <div className="space-y-1.5 pt-1.5 border-t border-[#231f14] text-[9px]">
                                        <div className="flex flex-wrap items-center justify-between gap-1 text-[9px] text-gray-300">
                                          <span>Total buts attendu : <strong className="text-[#f5d77f] font-mono">{lamTotal !== null ? lamTotal.toFixed(2) : 'N/D'}</strong></span>
                                          {ge.mostLikelyGoalsRange && (
                                            <span>Fourchette : <strong className="text-emerald-300">{ge.mostLikelyGoalsRange} ({ge.mostLikelyGoalsRangePct})</strong></span>
                                          )}
                                        </div>
                                        <div className="grid grid-cols-3 gap-1 text-center pt-0.5">
                                          <div className="bg-[#181820] py-1 rounded text-gray-300 font-semibold">Ligne</div>
                                          <div className="bg-[#181820] py-1 rounded text-emerald-300 font-semibold">Plus de</div>
                                          <div className="bg-[#181820] py-1 rounded text-amber-300 font-semibold">Moins de</div>
                                          {rows5.map((row) => (
                                            <React.Fragment key={row.label}>
                                              <div className="bg-[#14141b] py-0.5 rounded text-gray-200 font-mono">{row.label}</div>
                                              <div className="bg-[#14141b] py-0.5 rounded text-[#f5d77f] font-mono font-bold">{row.o}</div>
                                              <div className="bg-[#14141b] py-0.5 rounded text-amber-200 font-mono">{row.u}</div>
                                            </React.Fragment>
                                          ))}
                                        </div>
                                        {(ge.homeTeamTotal || ge.awayTeamTotal) && (
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                                            {([
                                              { title: `Total Domicile`, data: ge.homeTeamTotal },
                                              { title: `Total Extérieur`, data: ge.awayTeamTotal },
                                            ] as const).map(({ title, data }) => data && (
                                              <div key={title} className="bg-[#15151c] border border-[#2b2719] rounded p-1.5 space-y-1">
                                                <div className="flex items-center justify-between text-[8.5px]">
                                                  <span className="font-bold text-[#f5d77f]">{title}</span>
                                                  <span className="font-mono text-gray-300">λ={data.expectedGoals.toFixed(2)}</span>
                                                </div>
                                                <div className="grid grid-cols-4 gap-1 text-center font-mono text-[7.5px]">
                                                  {data.overUnderLines.map((tl) => (
                                                    <div key={`${title}_${tl.line}`} className="bg-[#101016] rounded py-0.5 border border-[#232018]">
                                                      <div className="text-gray-400">+{tl.line}</div>
                                                      <div className="text-emerald-300 font-bold">{tl.overPct.toFixed(0)}%</div>
                                                      <div className="text-amber-200">{tl.underPct.toFixed(0)}%</div>
                                                    </div>
                                                  ))}
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                        )}
                                        {(() => {
                                          const yesNum = typeof ge.bttsYesPct === 'number'
                                            ? ge.bttsYesPct
                                            : parsePct(ge.bttsYes || ge.bothTeamsScore);
                                          const noNum = typeof ge.bttsNoPct === 'number'
                                            ? ge.bttsNoPct
                                            : (yesNum !== null ? Number((100 - yesNum).toFixed(1)) : null);
                                          return (
                                            <div className="bg-[#181820] p-2 rounded border border-[#d4af37]/30 space-y-1">
                                              <div className="text-[9px] font-bold text-[#f5d77f]">BTTS – Les deux équipes marquent (Poisson 5M)</div>
                                              <div className="grid grid-cols-2 gap-1.5 text-center">
                                                <div className="bg-[#111116] py-1 rounded border border-emerald-700/40">
                                                  <div className="text-[8px] text-emerald-300 font-semibold">BTTS OUI</div>
                                                  <div className="text-xs font-black text-white font-mono">{yesNum !== null ? `${yesNum.toFixed(1)}%` : 'N/D'}</div>
                                                </div>
                                                <div className="bg-[#111116] py-1 rounded border border-amber-700/40">
                                                  <div className="text-[8px] text-amber-300 font-semibold">BTTS NON</div>
                                                  <div className="text-xs font-black text-white font-mono">{noNum !== null ? `${noNum.toFixed(1)}%` : 'N/D'}</div>
                                                </div>
                                              </div>
                                              {yesNum !== null && noNum !== null && (
                                                <div className="text-[8px] text-gray-400 text-center font-mono">
                                                  Vérification : OUI ({yesNum.toFixed(1)}%) + NON ({noNum.toFixed(1)}%) = {(yesNum + noNum).toFixed(1)}%
                                                </div>
                                              )}
                                            </div>
                                          );
                                        })()}
                                        <div className="text-[8px] text-gray-400 italic">
                                          Plus de + Moins de = 100 % sur chaque ligne (modèle Poisson exact — estimation sans garantie).
                                        </div>
                                      </div>
                                      );
                                    })()}
                                  </div>
                                )}

                                {/* SECTION 2 : CORNERS - POISSON (7.5 / 8.5 / 9.5 / 10.5 / 11.5, 1/X/2 + saisie manuelle + Tirs / Tirs cadrés / Cartons jaunes) */}
                                {selectedAnalysis.cornersData && (
                                  <>
                                    <div className="flex items-center gap-2 pt-1">
                                      <span className="h-px flex-1 bg-[#d4af37]/30" />
                                      <span className="text-[9px] font-black tracking-[0.18em] text-[#f5d77f] uppercase">2. CORNERS</span>
                                      <span className="h-px flex-1 bg-[#d4af37]/30" />
                                    </div>
                                    <CornersPoissonCard
                                      matchId={selectedAnalysis.matchId}
                                      matchName={selectedAnalysis.matchName}
                                      cornersData={selectedAnalysis.cornersData}
                                    />
                                    {/* Note : Corners 1ère mi-temps affiché dans la carte ci-dessus (jamais fabriqué). */}
                                  </>
                                )}

                                {/* Top 10 Scores Exacts Estimés (Poisson + Dixon-Coles ≥ 12×12) */}
                                {(selectedAnalysis.exactScoresTop10?.length || selectedAnalysis.exactScoresTop5?.length || selectedAnalysis.exactScoresEstimated?.length) ? (() => {
                                  const displayScores = selectedAnalysis.exactScoresTop10?.length
                                    ? selectedAnalysis.exactScoresTop10
                                    : selectedAnalysis.exactScoresTop5?.length
                                      ? selectedAnalysis.exactScoresTop5
                                      : (selectedAnalysis.exactScoresEstimated || []);
                                  const isTop10 = displayScores.length >= 10;
                                  const isTop5 = displayScores.length >= 5 && !isTop10;
                                  const profile = selectedAnalysis.v2Engine?.scoreProfile;
                                  const sos = selectedAnalysis.v2Engine?.opponentStrength;
                                  const audit = selectedAnalysis.v2Engine?.simulationAudit;
                                  const nH = selectedAnalysis.v2Engine?.homeExtended?.matchesCount10 ?? selectedAnalysis.sampleSizes?.homeFinishedMatches;
                                  const nA = selectedAnalysis.v2Engine?.awayExtended?.matchesCount10 ?? selectedAnalysis.sampleSizes?.awayFinishedMatches;
                                  return (
                                    <div className="bg-[#111116] p-2.5 rounded-lg border border-[#242016] text-[10px] space-y-1.5">
                                      <div className="flex flex-wrap items-center justify-between gap-1">
                                        <span className="font-bold text-[#f5d77f]">
                                          {isTop10
                                            ? `Top 10 Scores Exacts Estimés (Grille unifiée ${audit?.gridDimensions || selectedAnalysis.qualityIndicators?.statisticalProbability?.gridDimensions || 'Dixon-Coles'}) :`
                                            : isTop5
                                              ? 'Top 5 Scores Exacts Estimés (Poisson + Dixon-Coles) :'
                                              : '3 Scores Exacts Estimés (Poisson) :'}
                                        </span>
                                        {profile?.label && (
                                          <span className="text-[8px] font-bold px-1.5 py-0.5 rounded bg-[#1d1a10] border border-[#d4af37]/35 text-[#f5d77f]">
                                            {profile.label}
                                          </span>
                                        )}
                                      </div>
                                      <div className={`grid gap-1.5 text-center ${displayScores.length >= 5 ? 'grid-cols-2 sm:grid-cols-5' : 'grid-cols-3'}`}>
                                        {displayScores.map((sc, i) => (
                                          <div
                                            key={`${sc.score}_${i}`}
                                            className={`p-1.5 rounded border ${i === 0 ? 'bg-[#1f1b10] border-[#d4af37]/50' : 'bg-[#181820] border-[#2b2719]'}`}
                                          >
                                            <div className="text-[7px] text-gray-400 font-semibold">#{i + 1}</div>
                                            <div className="font-bold text-white font-mono text-xs">{sc.score}</div>
                                            <div className="text-[9px] text-[#f5d77f] font-bold">{sc.probability}</div>
                                          </div>
                                        ))}
                                      </div>
                                      {profile && (
                                        <div className="flex flex-wrap items-center justify-between gap-1 text-[8px] text-gray-400 font-mono pt-1 border-t border-[#231f14]">
                                          <span>Échantillon : {nH ?? '--'}M Dom / {nA ?? '--'}M Ext</span>
                                          <span>
                                            ρ : {profile.rhoApplied} • Cumul Top {isTop10 ? '10' : '5'} : {isTop10 && profile.top10CumulativePct ? profile.top10CumulativePct : profile.top5CumulativePct}%
                                            {audit?.normalizedSumCheckPct ? ` • Σ=${audit.normalizedSumCheckPct}%` : ''}
                                          </span>
                                        </div>
                                      )}
                                      {profile?.antiRepetitionNote && (
                                        <div className="text-[8px] text-amber-200/80 leading-tight">
                                          {profile.antiRepetitionNote}
                                        </div>
                                      )}
                                      {sos && (sos.homeOpponentsAnalyzed > 0 || sos.awayOpponentsAnalyzed > 0) && (
                                        <div className="text-[8px] text-gray-400 font-mono">
                                          Force adversaires (SOS) : Dom ({sos.homeOpponentsAnalyzed} adv.) Att×{sos.homeAttackSosFactor} Déf×{sos.homeDefenseSosFactor} • Ext ({sos.awayOpponentsAnalyzed} adv.) Att×{sos.awayAttackSosFactor} Déf×{sos.awayDefenseSosFactor}
                                        </div>
                                      )}
                                    </div>
                                  );
                                })() : null}

                                {/* MODULE HANDICAP : ASIATIQUE (15 lignes) & EUROPÉEN (4 lignes 1/N/2) */}
                                {selectedAnalysis.handicapAnalysis?.available && (() => {
                                  const hc = selectedAnalysis.handicapAnalysis;
                                  const activeRows = handicapSide === 'home' ? hc.asian.home : hc.asian.away;
                                  const activeTeamLabel = handicapSide === 'home' ? hc.homeTeamName : hc.awayTeamName;
                                  return (
                                    <>
                                      <div className="flex items-center gap-2 pt-1">
                                        <span className="h-px flex-1 bg-[#d4af37]/30" />
                                        <span className="text-[9px] font-black tracking-[0.18em] text-[#f5d77f] uppercase">HANDICAP ASIATIQUE &amp; EUROPÉEN</span>
                                        <span className="h-px flex-1 bg-[#d4af37]/30" />
                                      </div>
                                      <div className="bg-[#111116] p-2.5 rounded-lg border border-[#d4af37]/40 text-[10px] space-y-2.5">
                                        <div className="flex flex-wrap items-center justify-between gap-2">
                                          <div>
                                            <div className="font-bold text-[#f5d77f]">Handicap Asiatique (15 lignes)</div>
                                            <div className="text-[8px] text-gray-400 font-mono">
                                              Grille {hc.gridDimensions} ({hc.gridCellsUsed} scores) • ρ={hc.dixonColesRho} • Σ=100,0%
                                            </div>
                                          </div>
                                          <div className="flex items-center gap-1 bg-[#181820] p-0.5 rounded-md border border-[#2b2719]">
                                            <button
                                              type="button"
                                              onClick={() => setHandicapSide('home')}
                                              className={`px-2 py-0.5 rounded text-[8.5px] font-bold transition-colors ${
                                                handicapSide === 'home'
                                                  ? 'bg-[#d4af37] text-black'
                                                  : 'text-gray-300 hover:text-white'
                                              }`}
                                            >
                                              Dom ({hc.homeTeamName.slice(0, 12)})
                                            </button>
                                            <button
                                              type="button"
                                              onClick={() => setHandicapSide('away')}
                                              className={`px-2 py-0.5 rounded text-[8.5px] font-bold transition-colors ${
                                                handicapSide === 'away'
                                                  ? 'bg-[#d4af37] text-black'
                                                  : 'text-gray-300 hover:text-white'
                                              }`}
                                            >
                                              Ext ({hc.awayTeamName.slice(0, 12)})
                                            </button>
                                          </div>
                                        </div>

                                        <div className="overflow-x-auto rounded border border-[#252015]">
                                          <table className="w-full text-[8.5px] font-mono border-collapse">
                                            <thead>
                                              <tr className="bg-[#1a1710] text-[#f5d77f] border-b border-[#2b2719]">
                                                <th className="py-1 px-1.5 text-left font-bold">AH {activeTeamLabel.slice(0, 10)}</th>
                                                <th className="py-1 px-1 text-right text-emerald-300">Gain</th>
                                                <th className="py-1 px-1 text-right text-amber-200">½Gain</th>
                                                <th className="py-1 px-1 text-right text-gray-300">Remb.</th>
                                                <th className="py-1 px-1 text-right text-orange-300">½Perte</th>
                                                <th className="py-1 px-1.5 text-right text-rose-300">Perte</th>
                                              </tr>
                                            </thead>
                                            <tbody>
                                              {activeRows.map((row) => (
                                                <tr
                                                  key={`ah_${handicapSide}_${row.line}`}
                                                  className="border-b border-[#1d1c24] last:border-b-0 hover:bg-[#17161f]"
                                                >
                                                  <td className="py-1 px-1.5 font-bold text-white whitespace-nowrap">{row.label}</td>
                                                  <td className="py-1 px-1 text-right text-emerald-300 font-semibold">{row.winPct.toFixed(1)}%</td>
                                                  <td className="py-1 px-1 text-right text-amber-200">{row.halfWinPct.toFixed(1)}%</td>
                                                  <td className="py-1 px-1 text-right text-gray-300">{row.pushPct.toFixed(1)}%</td>
                                                  <td className="py-1 px-1 text-right text-orange-300">{row.halfLossPct.toFixed(1)}%</td>
                                                  <td className="py-1 px-1.5 text-right text-rose-300">{row.lossPct.toFixed(1)}%</td>
                                                </tr>
                                              ))}
                                            </tbody>
                                          </table>
                                        </div>
                                        {(() => {
                                          const sampleWhole = activeRows.find((r) => r.line === -1);
                                          const sampleZero = activeRows.find((r) => r.line === 0);
                                          const sampleHalf = activeRows.find((r) => r.line === -0.5);
                                          return (sampleWhole?.explanation || sampleZero?.explanation || sampleHalf?.explanation) ? (
                                            <div className="bg-[#16161d] border border-[#282315] rounded p-1.5 text-[7.5px] text-gray-300 space-y-0.5 leading-snug">
                                              <div className="font-bold text-[#f5d77f]">Explication des résultats (gagnant / remboursé / perdant) :</div>
                                              {sampleZero?.explanation && <div>• <strong>AH 0 :</strong> {sampleZero.explanation}</div>}
                                              {sampleHalf?.explanation && <div>• <strong>AH -0.5 :</strong> {sampleHalf.explanation}</div>}
                                              {sampleWhole?.explanation && <div>• <strong>AH -1 :</strong> {sampleWhole.explanation}</div>}
                                            </div>
                                          ) : null;
                                        })()}

                                        <div className="space-y-1.5 pt-1 border-t border-[#242016]">
                                          <div className="font-bold text-[#f5d77f]">Handicap Européen (-1, -2, +1, +2 • 1 / N / 2)</div>
                                          <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                                            {hc.european.map((er) => (
                                              <div
                                                key={`eh_${er.line}`}
                                                className="bg-[#16161d] border border-[#2b2719] rounded-md p-1.5 space-y-1"
                                              >
                                                <div className="flex items-center justify-between text-[8.5px]">
                                                  <span className="font-bold text-white">{er.displayLabel}</span>
                                                  <span className="text-[#f5d77f] font-mono font-bold">Σ={er.sumCheckPct.toFixed(1)}%</span>
                                                </div>
                                                <div className="grid grid-cols-3 gap-1 text-center font-mono text-[8.5px]">
                                                  <div className={`py-0.5 rounded border ${er.topOutcome === '1' ? 'bg-[#221d10] border-[#d4af37]/60 text-[#f5d77f] font-bold' : 'bg-[#111116] border-[#242016] text-gray-300'}`}>
                                                    1: {er.homePct.toFixed(1)}%
                                                  </div>
                                                  <div className={`py-0.5 rounded border ${er.topOutcome === 'N' ? 'bg-[#221d10] border-[#d4af37]/60 text-[#f5d77f] font-bold' : 'bg-[#111116] border-[#242016] text-gray-300'}`}>
                                                    N: {er.drawPct.toFixed(1)}%
                                                  </div>
                                                  <div className={`py-0.5 rounded border ${er.topOutcome === '2' ? 'bg-[#221d10] border-[#d4af37]/60 text-[#f5d77f] font-bold' : 'bg-[#111116] border-[#242016] text-gray-300'}`}>
                                                    2: {er.awayPct.toFixed(1)}%
                                                  </div>
                                                </div>
                                              </div>
                                            ))}
                                          </div>
                                        </div>

                                        <div className="text-[7.5px] text-gray-400 leading-tight">
                                          {hc.methodologyNote} {hc.disclaimer}
                                        </div>
                                      </div>
                                    </>
                                  );
                                })()}

                                {/* SECTION 3 : PREMIÈRE MI-TEMPS (données officielles score.halfTime uniquement) */}
                                {selectedAnalysis.halfTimePrediction && (
                                  <>
                                    <div className="flex items-center gap-2 pt-1">
                                      <span className="h-px flex-1 bg-[#d4af37]/30" />
                                      <span className="text-[9px] font-black tracking-[0.18em] text-[#f5d77f] uppercase">3. PREMIÈRE MI-TEMPS</span>
                                      <span className="h-px flex-1 bg-[#d4af37]/30" />
                                    </div>
                                    <div className="bg-[#111116] p-2.5 rounded-lg border border-[#d4af37]/40 text-[10px] space-y-2">
                                    <div className="flex items-center justify-between gap-2">
                                      <span className="font-bold text-[#f5d77f]">Pronostic Première Mi-Temps (1ère MT)</span>
                                      <span className={`px-1.5 py-0.5 rounded text-[8px] font-bold ${selectedAnalysis.halfTimePrediction.probabilities ? 'bg-emerald-950 text-emerald-300 border border-emerald-700/40' : 'bg-amber-950 text-amber-300 border border-amber-700/40'}`}>
                                        {selectedAnalysis.halfTimePrediction.probabilities ? 'Scores officiels HT' : 'Données insuffisantes'}
                                      </span>
                                    </div>
                                    <div className="text-xs font-black text-white">{selectedAnalysis.halfTimePrediction.prediction}</div>
                                    {selectedAnalysis.halfTimePrediction.probabilities ? (() => {
                                      const hp = selectedAnalysis.halfTimePrediction.probabilities;
                                      const parseP = (s?: string) => {
                                        if (!s) return null;
                                        const n = parseFloat(s.replace('%', '').replace(',', '.'));
                                        return Number.isFinite(n) ? n : null;
                                      };
                                      const o05 = parseP(hp.over0_5);
                                      const u05 = parseP(hp.under0_5) ?? (o05 !== null ? Number((100 - o05).toFixed(1)) : null);
                                      const o15 = parseP(hp.over1_5);
                                      const u15 = parseP(hp.under1_5) ?? (o15 !== null ? Number((100 - o15).toFixed(1)) : null);
                                      const bYes = parseP(hp.bttsYes);
                                      const bNo = parseP(hp.bttsNo) ?? (bYes !== null ? Number((100 - bYes).toFixed(1)) : null);
                                      return (
                                        <div className="space-y-1.5 text-[9px]">
                                          {selectedAnalysis.halfTimePrediction.teamAverages && (
                                            <div className="grid grid-cols-2 gap-1 text-[8px]">
                                              <div className="bg-[#14141b] px-2 py-1 rounded border border-[#242016]">
                                                <div className="text-gray-400">Moy. buts 1MT Dom ({selectedAnalysis.halfTimePrediction.teamAverages.home.matchesCount}M)</div>
                                                <div className="text-white font-mono">BP : <strong className="text-[#f5d77f]">{selectedAnalysis.halfTimePrediction.teamAverages.home.avgFor}</strong> • BC : <strong>{selectedAnalysis.halfTimePrediction.teamAverages.home.avgAgainst}</strong></div>
                                              </div>
                                              <div className="bg-[#14141b] px-2 py-1 rounded border border-[#242016]">
                                                <div className="text-gray-400">Moy. buts 1MT Ext ({selectedAnalysis.halfTimePrediction.teamAverages.away.matchesCount}M)</div>
                                                <div className="text-white font-mono">BP : <strong className="text-[#f5d77f]">{selectedAnalysis.halfTimePrediction.teamAverages.away.avgFor}</strong> • BC : <strong>{selectedAnalysis.halfTimePrediction.teamAverages.away.avgAgainst}</strong></div>
                                              </div>
                                            </div>
                                          )}
                                          <div className="grid grid-cols-3 gap-1 text-center">
                                            <div className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                                              <div className="text-[8px] text-gray-400">1 (Dom)</div>
                                              <div className="font-bold text-[#f5d77f] font-mono">{hp.home}</div>
                                            </div>
                                            <div className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                                              <div className="text-[8px] text-gray-400">N (Nul)</div>
                                              <div className="font-bold text-white font-mono">{hp.draw}</div>
                                            </div>
                                            <div className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                                              <div className="text-[8px] text-gray-400">2 (Ext)</div>
                                              <div className="font-bold text-[#f5d77f] font-mono">{hp.away}</div>
                                            </div>
                                          </div>
                                          {selectedAnalysis.halfTimePrediction.doubleChance && (
                                            <div className="space-y-1">
                                              <div className="text-[8px] font-bold text-[#f5d77f]">Double chance 1ère MT :</div>
                                              <div className="grid grid-cols-3 gap-1 text-center">
                                                <div className="bg-[#14141b] py-1 rounded border border-[#d4af37]/30">
                                                  <div className="text-[8px] text-gray-400">1X</div>
                                                  <div className="font-bold text-emerald-300 font-mono">{selectedAnalysis.halfTimePrediction.doubleChance.choice1X.estimatedProbability}</div>
                                                </div>
                                                <div className="bg-[#14141b] py-1 rounded border border-[#d4af37]/30">
                                                  <div className="text-[8px] text-gray-400">X2</div>
                                                  <div className="font-bold text-[#f5d77f] font-mono">{selectedAnalysis.halfTimePrediction.doubleChance.choiceX2.estimatedProbability}</div>
                                                </div>
                                                <div className="bg-[#14141b] py-1 rounded border border-[#d4af37]/30">
                                                  <div className="text-[8px] text-gray-400">12</div>
                                                  <div className="font-bold text-white font-mono">{selectedAnalysis.halfTimePrediction.doubleChance.choice12.estimatedProbability}</div>
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                          <div className="grid grid-cols-3 gap-1 text-center">
                                            <div className="bg-[#181820] py-0.5 rounded text-gray-300 font-semibold">Ligne 1MT</div>
                                            <div className="bg-[#181820] py-0.5 rounded text-emerald-300 font-semibold">Plus de</div>
                                            <div className="bg-[#181820] py-0.5 rounded text-amber-300 font-semibold">Moins de</div>
                                            <div className="bg-[#14141b] py-0.5 rounded text-gray-200 font-mono">0.5 but</div>
                                            <div className="bg-[#14141b] py-0.5 rounded text-[#f5d77f] font-mono font-bold">{o05 !== null ? `${o05.toFixed(1)}%` : 'N/D'}</div>
                                            <div className="bg-[#14141b] py-0.5 rounded text-amber-200 font-mono">{u05 !== null ? `${u05.toFixed(1)}%` : 'N/D'}</div>
                                            <div className="bg-[#14141b] py-0.5 rounded text-gray-200 font-mono">1.5 but</div>
                                            <div className="bg-[#14141b] py-0.5 rounded text-[#f5d77f] font-mono font-bold">{o15 !== null ? `${o15.toFixed(1)}%` : 'N/D'}</div>
                                            <div className="bg-[#14141b] py-0.5 rounded text-amber-200 font-mono">{u15 !== null ? `${u15.toFixed(1)}%` : 'N/D'}</div>
                                          </div>
                                          <div className="grid grid-cols-2 gap-1 text-center">
                                            <div className="bg-[#14141b] py-1 rounded border border-[#d4af37]/35">
                                              <span className="text-[#f5d77f] font-semibold mr-1">But 1MT OUI :</span>
                                              <strong className="text-white font-mono">{selectedAnalysis.halfTimePrediction.goalInFirstHalf?.yes ?? (o05 !== null ? `${o05.toFixed(1)}%` : 'N/D')}</strong>
                                            </div>
                                            <div className="bg-[#14141b] py-1 rounded border border-[#2b2719]">
                                              <span className="text-gray-300 font-semibold mr-1">But 1MT NON :</span>
                                              <strong className="text-white font-mono">{selectedAnalysis.halfTimePrediction.goalInFirstHalf?.no ?? (u05 !== null ? `${u05.toFixed(1)}%` : 'N/D')}</strong>
                                            </div>
                                          </div>
                                          <div className="grid grid-cols-2 gap-1 text-center">
                                            <div className="bg-[#14141b] py-1 rounded border border-emerald-700/40">
                                              <span className="text-emerald-300 font-semibold mr-1">BTTS 1MT OUI :</span>
                                              <strong className="text-white font-mono">{bYes !== null ? `${bYes.toFixed(1)}%` : 'N/D'}</strong>
                                            </div>
                                            <div className="bg-[#14141b] py-1 rounded border border-amber-700/40">
                                              <span className="text-amber-300 font-semibold mr-1">BTTS 1MT NON :</span>
                                              <strong className="text-white font-mono">{bNo !== null ? `${bNo.toFixed(1)}%` : 'N/D'}</strong>
                                            </div>
                                          </div>
                                          {selectedAnalysis.halfTimePrediction.teamAnalysis && (
                                            <div className="space-y-1">
                                              <div className="text-[8px] font-bold text-[#f5d77f]">Analyse séparée des 2 équipes (1ère MT) :</div>
                                              <div className="grid grid-cols-2 gap-1 text-[8px]">
                                                <div className="bg-[#14141b] px-2 py-1 rounded border border-[#2b2719] space-y-0.5">
                                                  <div className="font-bold text-white truncate">{selectedAnalysis.halfTimePrediction.teamAnalysis.home.teamName} ({selectedAnalysis.halfTimePrediction.teamAnalysis.home.matchesCount}M)</div>
                                                  <div className="text-gray-300 font-mono">Marquer : <strong className="text-emerald-300">{selectedAnalysis.halfTimePrediction.teamAnalysis.home.probToScorePct}%</strong> • CS : <strong>{selectedAnalysis.halfTimePrediction.teamAnalysis.home.cleanSheetPct}%</strong></div>
                                                  <div className="text-gray-400 leading-tight">{selectedAnalysis.halfTimePrediction.teamAnalysis.home.summary}</div>
                                                </div>
                                                <div className="bg-[#14141b] px-2 py-1 rounded border border-[#2b2719] space-y-0.5">
                                                  <div className="font-bold text-white truncate">{selectedAnalysis.halfTimePrediction.teamAnalysis.away.teamName} ({selectedAnalysis.halfTimePrediction.teamAnalysis.away.matchesCount}M)</div>
                                                  <div className="text-gray-300 font-mono">Marquer : <strong className="text-emerald-300">{selectedAnalysis.halfTimePrediction.teamAnalysis.away.probToScorePct}%</strong> • CS : <strong>{selectedAnalysis.halfTimePrediction.teamAnalysis.away.cleanSheetPct}%</strong></div>
                                                  <div className="text-gray-400 leading-tight">{selectedAnalysis.halfTimePrediction.teamAnalysis.away.summary}</div>
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                          {selectedAnalysis.halfTimePrediction.exactScores && selectedAnalysis.halfTimePrediction.exactScores.length > 0 && (
                                            <div>
                                              <div className="text-[8px] font-bold text-[#f5d77f] mb-1">3 Scores Exacts Estimés à la Mi-Temps :</div>
                                              <div className="grid grid-cols-3 gap-1 text-center">
                                                {selectedAnalysis.halfTimePrediction.exactScores.map((sc, i) => (
                                                  <div key={i} className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                                                    <div className="font-bold text-white font-mono text-[10px]">{sc.score}</div>
                                                    <div className="text-[8px] text-[#f5d77f] font-bold">{sc.probability}</div>
                                                  </div>
                                                ))}
                                              </div>
                                            </div>
                                          )}
                                          {selectedAnalysis.halfTimePrediction.recentStats && (selectedAnalysis.halfTimePrediction.recentStats.home.length > 0 || selectedAnalysis.halfTimePrediction.recentStats.away.length > 0) && (
                                            <div className="space-y-1">
                                              <div className="text-[8px] font-bold text-[#f5d77f]">Statistiques récentes des 1ères MT (score.halfTime officiel) :</div>
                                              <div className="grid grid-cols-2 gap-1 text-[8px]">
                                                <div className="bg-[#14141b] px-2 py-1 rounded border border-[#2b2719] space-y-0.5">
                                                  <div className="font-bold text-gray-300">Domicile ({selectedAnalysis.halfTimePrediction.recentStats.home.length}M)</div>
                                                  {selectedAnalysis.halfTimePrediction.recentStats.home.slice(0, 5).map((hm, idx) => (
                                                    <div key={`${hm.matchId}-${idx}`} className="font-mono text-gray-300 flex justify-between gap-1">
                                                      <span className="truncate">{hm.dateDisplay} {hm.opponent}</span>
                                                      <span className="text-[#f5d77f] shrink-0">{hm.scoreHT} ({hm.outcomeHT})</span>
                                                    </div>
                                                  ))}
                                                </div>
                                                <div className="bg-[#14141b] px-2 py-1 rounded border border-[#2b2719] space-y-0.5">
                                                  <div className="font-bold text-gray-300">Extérieur ({selectedAnalysis.halfTimePrediction.recentStats.away.length}M)</div>
                                                  {selectedAnalysis.halfTimePrediction.recentStats.away.slice(0, 5).map((am, idx) => (
                                                    <div key={`${am.matchId}-${idx}`} className="font-mono text-gray-300 flex justify-between gap-1">
                                                      <span className="truncate">{am.dateDisplay} {am.opponent}</span>
                                                      <span className="text-[#f5d77f] shrink-0">{am.scoreHT} ({am.outcomeHT})</span>
                                                    </div>
                                                  ))}
                                                </div>
                                              </div>
                                            </div>
                                          )}
                                          {selectedAnalysis.halfTimePrediction.handicapAnalysis?.available && (() => {
                                            const hthc = selectedAnalysis.halfTimePrediction!.handicapAnalysis!;
                                            const coreLines = new Set([-1.5, -1, -0.5, 0.5, 1, 1.5]);
                                            const htAsian = hthc.asian.home.filter((r) => coreLines.has(r.line));
                                            return (
                                              <div className="space-y-1 pt-1 border-t border-[#242016]">
                                                <div className="text-[8px] font-bold text-[#f5d77f]">Handicap 1ère Mi-Temps (scores officiels score.halfTime • Dom.) :</div>
                                                <div className="grid grid-cols-3 gap-1 text-[7.5px] font-mono">
                                                  {htAsian.map((r) => (
                                                    <div key={`ht_ah_${r.line}`} className="bg-[#14141b] border border-[#2b2719] rounded px-1.5 py-0.5 flex items-center justify-between gap-1">
                                                      <span className="text-white font-bold">{r.label}</span>
                                                      <span className="text-emerald-300">G {r.winPct.toFixed(0)}%</span>
                                                      {r.pushPct > 0 && <span className="text-gray-300">R {r.pushPct.toFixed(0)}%</span>}
                                                    </div>
                                                  ))}
                                                </div>
                                              </div>
                                            );
                                          })()}
                                          <div className="text-[8px] text-gray-400 italic">{selectedAnalysis.halfTimePrediction.sourceNote}</div>
                                        </div>
                                      );
                                    })() : (
                                      <div className="text-[9px] text-amber-300 leading-snug">
                                        {selectedAnalysis.halfTimePrediction.sourceNote}
                                      </div>
                                    )}
                                    </div>
                                  </>
                                )}
                              </>
                            )}

                            {selectedAnalysis.consistencyCheck?.isBlocked && (
                              <div className="bg-rose-950/60 border border-rose-500/60 rounded-lg p-2.5 text-[9px] text-rose-200 space-y-0.5">
                                <div className="font-black text-rose-300 uppercase tracking-wide">⛔ Pronostic bloqué — Données incohérentes</div>
                                <div>{selectedAnalysis.consistencyCheck.blockedReason}</div>
                              </div>
                            )}

                            {selectedAnalysis.statisticalIndicators && (
                              <div className="bg-[#111116] p-2.5 rounded-lg border border-[#d4af37]/35 text-[9px] space-y-1.5">
                                <div className="font-bold text-[#f5d77f] uppercase tracking-wider text-[8.5px]">
                                  Indicateurs Statistiques &amp; Sources Réelles
                                </div>
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1">
                                  {Object.entries(selectedAnalysis.statisticalIndicators).map(([key, ind]) => (
                                    <div key={key} className="bg-[#16161d] border border-[#262219] rounded px-2 py-1 space-y-0.5">
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="font-bold text-white text-[8px]">{ind.label}</span>
                                        <span className={`text-[7px] font-bold px-1 rounded ${ind.available ? 'bg-emerald-950 text-emerald-300' : 'bg-amber-950 text-amber-300'}`}>
                                          {ind.statusLabel}
                                        </span>
                                      </div>
                                      <div className="text-[7.5px] font-mono text-gray-300">
                                        Dom : <strong className="text-[#f5d77f]">{ind.homeValue}</strong> • Ext : <strong className="text-[#f5d77f]">{ind.awayValue}</strong>
                                      </div>
                                      <div className="text-[7px] text-gray-500 truncate">Source : {ind.source}</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}

                            <div className="text-[9px] text-gray-400 italic">
                              ℹ️ {selectedAnalysis.cornersData.note}
                            </div>

                            {selectedAnalysis.qualityIndicators && (() => {
                              const qi = selectedAnalysis.qualityIndicators;
                              const fc = qi.forecastConfidence;
                              const decision = fc?.decision || selectedAnalysis.decision || qi.modelConfidence.decision || 'PRUDENT';
                              const decisionColor =
                                decision === 'PASSER'
                                  ? 'border-rose-500/50 bg-[#221216]'
                                  : decision === 'PRUDENT'
                                    ? 'border-amber-500/45 bg-[#1e1910]'
                                    : 'border-emerald-500/45 bg-[#101e17]';
                              const decisionTextColor =
                                decision === 'PASSER'
                                  ? 'text-rose-300'
                                  : decision === 'PRUDENT'
                                    ? 'text-amber-300'
                                    : 'text-emerald-300';
                              return (
                                <div className="space-y-1.5 pt-1">
                                  <div className="grid grid-cols-1 sm:grid-cols-3 gap-1.5 text-[9px]">
                                    <div className="bg-[#111116] p-2 rounded-lg border border-[#2b2719]">
                                      <div className="text-[7px] text-gray-400 uppercase font-bold">Qualité des données</div>
                                      <div className="text-[#f5d77f] font-mono font-bold">
                                        {qi.dataQuality.score}/100 ({qi.dataQuality.label})
                                      </div>
                                      <div className="text-[7px] text-gray-400 leading-tight mt-0.5">
                                        {qi.dataQuality.capApplied || `Jamais une proba de victoire (${qi.dataQuality.homeMatches}/5 Dom, ${qi.dataQuality.awayMatches}/5 Ext).`}
                                      </div>
                                    </div>
                                    <div className={`p-2 rounded-lg border ${decisionColor}`}>
                                      <div className="flex items-center justify-between gap-1">
                                        <span className="text-[7px] text-gray-300 uppercase font-bold">Confiance pronostic</span>
                                        <span className={`text-[7px] font-black px-1 py-0.5 rounded bg-black/40 ${decisionTextColor}`}>
                                          {decision}
                                        </span>
                                      </div>
                                      <div className={`font-mono font-bold ${decisionTextColor}`}>
                                        {fc ? `${fc.score}/100` : (qi.modelConfidence.tierV5 || qi.modelConfidence.tier)}
                                      </div>
                                      <div className="text-[7px] text-gray-300 leading-tight mt-0.5">
                                        {fc?.reasons?.[0] || qi.modelConfidence.sampleWarning || 'Volume historique complet validé.'}
                                      </div>
                                    </div>
                                    <div className="bg-[#111116] p-2 rounded-lg border border-[#d4af37]/35">
                                      <div className="text-[7px] text-gray-400 uppercase font-bold">Probabilité unifiée 1N2</div>
                                      <div className="text-emerald-300 font-mono font-bold">
                                        {qi.statisticalProbability
                                          ? `${qi.statisticalProbability.topOutcome1N2} : ${qi.statisticalProbability.topOutcome1N2Pct}%`
                                          : 'Indisponible'}
                                      </div>
                                      <div className="text-[7px] text-gray-400 leading-tight mt-0.5">
                                        {qi.statisticalProbability
                                          ? `Grille ${qi.statisticalProbability.gridDimensions} • 1+N+2=${qi.statisticalProbability.probabilitySumCheck1N2 ?? 100}%`
                                          : 'Aucune grille générée'}
                                      </div>
                                    </div>
                                  </div>
                                </div>
                              );
                            })()}

                            <div className="text-[9px] text-center text-[#d4af37] font-semibold pt-1 border-t border-[#231e13]">
                              « LA CONFIANCE RESTE » — Estimations statistiques, jamais des garanties. {selectedAnalysis.confidence.disclaimer}
                            </div>
                          </div>
                        )}

                        {!isLoadingSelectedAnalysis && !selectedAnalysis && selectableMatches.length > 0 && (
                          <div className="bg-[#17171e] border border-[#2f2716] p-4 rounded-xl text-center text-xs text-gray-300 space-y-2">
                            <div className="font-bold text-amber-300">Analyse Poisson prête à charger</div>
                            <div className="text-[10px] text-gray-400">
                              {selectedAnalysisError || 'Sélectionnez ou actualisez un match officiel pour charger les 5 derniers matchs terminés (football-data.org v4).'}
                            </div>
                            <button
                              type="button"
                              disabled={isLoadingSelectedAnalysis || cooldownSecondsLeft > 0}
                              onClick={() => {
                                const mObj = selectableMatches.find(x => x.id === selectedAnalysisMatchId) || selectableMatches[0];
                                if (mObj) void selectMatchForAnalysis(mObj, false, undefined, true);
                              }}
                              className="px-3 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[11px] disabled:opacity-50"
                            >
                              Charger l&apos;analyse 5M
                            </button>
                          </div>
                        )}
                      </div>
                      );
                    })()}

                    {/* 4. PRONOSTICS VIP (Calculés uniquement sur les matchs réels avec historique suffisant) */}
                    {phoneScreen === 'pronos' && (
                      <div className="p-3.5 space-y-3">
                        <div className="bg-[#17171e] border border-[#2e2716] rounded-xl p-3 flex items-start justify-between gap-2">
                          <div>
                            <div className="flex items-center gap-2 mb-1">
                              <ShieldCheck className="w-4 h-4 text-[#f3cf55]" />
                              <h3 className="text-xs font-black text-white uppercase tracking-wider">
                                Pronostics VIP Officiels
                              </h3>
                            </div>
                            <p className="text-[10px] text-gray-300">
                              Basés uniquement sur les matchs réels football-data.org v4 (modèle Poisson).
                            </p>
                          </div>
                          <button
                            onClick={() => {
                              fetchMatchesAndAnalyses(undefined, true);
                              fetchServerCoupons();
                            }}
                            disabled={isLoadingMatches || cooldownSecondsLeft > 0}
                            className="shrink-0 px-2 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[10px] flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <RefreshCw className={`w-3 h-3 ${isLoadingMatches ? 'animate-spin' : ''}`} />
                            <span>{cooldownSecondsLeft > 0 ? `${cooldownSecondsLeft}s` : 'Actualiser'}</span>
                          </button>
                        </div>

                        {isOwnerAdmin && (
                          <div className="bg-[#1b160b] border border-[#d4af37]/50 rounded-xl px-3 py-2 text-[10px] text-[#f5d77f] font-bold flex items-center justify-between">
                            <span>👑 ADMIN • VIP ILLIMITÉ — DRABO ARON / ARON73 (Coupons &amp; Analyses gratuits sans paiement)</span>
                            <button
                              onClick={() => setPhoneScreen('vip')}
                              className="underline text-white shrink-0 ml-2"
                            >
                              Admin →
                            </button>
                          </div>
                        )}

                        {(() => {
                          const qualified = analyses.filter((a) => !a.insufficientData && a.doubleChance);
                          if (qualified.length === 0 && !serverCoupons) {
                            return (
                              <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-4 text-center text-xs text-gray-400 space-y-2">
                                <div>
                                  {matchesError
                                    ? matchesError
                                    : 'Aucun pronostic généré sur la fenêtre globale actuelle (données historiques insuffisantes). Ouvrez Analyses pour charger les 5 derniers matchs par équipe.'}
                                </div>
                                <div className="flex items-center justify-center gap-2 flex-wrap">
                                  {matchesError && (
                                    <>
                                      <button
                                        type="button"
                                        disabled={isLoadingMatches || cooldownSecondsLeft > 0}
                                        onClick={() => {
                                          void fetchMatchesAndAnalyses(undefined, true);
                                          void fetchServerCoupons(ownerToken);
                                        }}
                                        className="px-3 py-1.5 rounded-lg bg-red-500/20 border border-red-400/40 text-red-200 font-bold text-[11px] disabled:opacity-50 disabled:cursor-not-allowed"
                                      >
                                        {cooldownSecondsLeft > 0 ? `Réessayer (${cooldownSecondsLeft}s)` : 'Réessayer'}
                                      </button>
                                      {!IS_HOSTED_ON_RENDER && (
                                        <button
                                          type="button"
                                          onClick={() => switchApiTarget(effectiveTarget === 'render' ? 'local' : 'render')}
                                          className="px-3 py-1.5 rounded-lg bg-[#241f11] border border-[#d4af37]/50 text-[#f5d77f] font-bold text-[11px]"
                                        >
                                          {effectiveTarget === 'render'
                                            ? 'Basculer Serveur Local (/api)'
                                            : 'Basculer Serveur Render (/api)'}
                                        </button>
                                      )}
                                    </>
                                  )}
                                  <button
                                    type="button"
                                    onClick={() => navigateToPhoneScreen('analyses')}
                                    className="px-3 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[11px]"
                                  >
                                    Ouvrir Analyses Poisson (5M) →
                                  </button>
                                </div>
                              </div>
                            );
                          }
                          const safeList = qualified.filter((a) => (a.confidence.percentage || 0) < 70).slice(0, 5);
                          const goldList = qualified.filter((a) => (a.confidence.percentage || 0) >= 70).slice(0, 5);
                          const usingServerCoupons = Boolean(serverCoupons);
                          const securiteItems = (usingServerCoupons ? (serverCoupons?.securite || []) : []).slice(0, 3);
                          const duoItems = (usingServerCoupons ? (serverCoupons?.duo || []) : []).slice(0, 2);
                          const trioItems = (usingServerCoupons ? (serverCoupons?.trio || []) : []).slice(0, 3);
                          const cornersItems = (usingServerCoupons && Array.isArray(serverCoupons?.corners) ? serverCoupons!.corners! : []).slice(0, 3);
                          const couponMeta = serverCoupons?.couponMeta || null;
                          const marketRelEntries = serverCoupons?.marketReliability ? Object.values(serverCoupons.marketReliability) as any[] : [];
                          const perf = serverCoupons?.performanceSummary || null;
                          const btSrc = serverCoupons?.backtestSource || null;
                          const rej = serverCoupons?.rejectedSummary || null;

                          const renderCouponPickCard = (c: any, keyPrefix: string) => {
                            const probText = c.probabilityPct !== null && c.probabilityPct !== undefined
                              ? `${Number(c.probabilityPct).toFixed(1)}%`
                              : (c.confidence ? `${c.confidence}%` : '—');
                            const relStatus = c.marketReliability?.status || '';
                            const relBadgeClass = relStatus === 'VERIFIED_HIGH'
                              ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/30'
                              : relStatus === 'VERIFIED_MODERATE'
                                ? 'bg-amber-500/15 text-amber-300 border-amber-500/30'
                                : 'bg-gray-500/15 text-gray-300 border-gray-500/30';
                            const relBadgeText = relStatus === 'VERIFIED_HIGH'
                              ? 'VÉRIFIÉ +'
                              : relStatus === 'VERIFIED_MODERATE'
                                ? 'MODÉRÉ'
                                : relStatus === 'UNBACKTESTED'
                                  ? 'NON BACKTESTÉ'
                                  : '';
                            return (
                              <div key={`${keyPrefix}_${c.matchId}_${c.marketKey || c.market || 'm'}`} className="bg-[#0d0d12] border border-[#252015] rounded-lg p-2 space-y-1">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="text-[9px] text-gray-400 truncate">{c.competition}</div>
                                    <div className="text-[10.5px] font-bold text-gray-100 truncate">{c.matchName}</div>
                                  </div>
                                  <span className="text-[10px] font-black text-[#f5d77f] shrink-0 text-right">
                                    {c.pick}
                                  </span>
                                </div>
                                <div className="flex flex-wrap items-center gap-1 text-[8.5px]">
                                  <span className="px-1.5 py-0.5 rounded bg-[#261f0e] text-[#f5d77f] font-bold border border-[#d4af37]/30">
                                    Prob. calibrée {probText}
                                  </span>
                                  {c.dataQualityScore !== undefined && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#181822] text-gray-300 border border-[#2e2e3a]">
                                      Qualité {c.dataQualityScore}/100
                                    </span>
                                  )}
                                  {c.confidenceTier && (
                                    <span className="px-1.5 py-0.5 rounded bg-[#181822] text-gray-300 border border-[#2e2e3a]">
                                      {c.confidenceTier}
                                    </span>
                                  )}
                                  {relBadgeText && (
                                    <span className={`px-1.5 py-0.5 rounded font-bold border ${relBadgeClass}`}>
                                      {relBadgeText}
                                    </span>
                                  )}
                                </div>
                                {c.last10Summary && (
                                  <div className="text-[8.5px] text-gray-400 leading-snug">
                                    10M : {c.last10Summary.homeMatches10}/10 dom. ({c.last10Summary.homeAvgFor10 ?? '—'} BP / {c.last10Summary.homeAvgAgainst10 ?? '—'} BC) • {c.last10Summary.awayMatches10}/10 ext. ({c.last10Summary.awayAvgFor10 ?? '—'} BP / {c.last10Summary.awayAvgAgainst10 ?? '—'} BC)
                                  </div>
                                )}
                                {Array.isArray(c.reasons) && c.reasons.length > 0 && !c.locked && (
                                  <div className="text-[8.5px] text-emerald-300/90 leading-snug">
                                    ✓ {c.reasons[0]}
                                  </div>
                                )}
                                {Array.isArray(c.risks) && c.risks.length > 0 && (
                                  <div className="text-[8.5px] text-amber-300/90 leading-snug">
                                    ⚠ {c.risks[0]}
                                  </div>
                                )}
                                {Array.isArray(c.dataLimits) && c.dataLimits.length > 0 && !c.locked && (
                                  <div className="text-[8px] text-gray-400 leading-snug">
                                    ℹ Limite : {c.dataLimits[0]}
                                  </div>
                                )}
                              </div>
                            );
                          };

                          return (
                            <div className="space-y-3">
                              {/* Coupons Officiels Renforcés (MAX 3 matchs / coupon auto, zéro score exact, calibration réelle) */}
                              <div className="bg-[#14141b] border border-[#d4af37]/35 rounded-xl p-3 space-y-2.5">
                                <div className="flex items-start justify-between gap-2">
                                  <div>
                                    <div className="text-xs font-black text-[#f5d77f]">Coupons VIP Renforcés • Max 3 Matchs</div>
                                    <div className="text-[9px] text-gray-400">
                                      10 derniers matchs réels • Marchés calibrés • Zéro score exact • Zéro garantie
                                    </div>
                                  </div>
                                  <span className="text-[9px] px-2 py-0.5 rounded bg-[#261f0e] text-[#f5d77f] font-bold shrink-0">
                                    {isOwnerAdmin ? 'ADMIN • VIP ILLIMITÉ' : hasVipAccess ? 'VIP DÉBLOQUÉ' : 'VIP REQUIS'}
                                  </span>
                                </div>

                                {btSrc && (
                                  <div className="text-[9px] px-2 py-1 rounded bg-[#101015] border border-[#252015] text-gray-300">
                                    {btSrc.available
                                      ? `Calibration active : backtest chronologique sur ${btSrc.evaluatedMatches} matchs réels (ECE ${btSrc.calibrationEcePct ?? '—'}%, sans fuite future).`
                                      : 'Calibration chronologique en cours de réchauffement côté serveur : règles structurelles prudentes appliquées.'}
                                  </div>
                                )}

                                {/* Sécurité (max 3) */}
                                <div className="bg-[#101015] border border-[#252015] rounded-lg p-2 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-[#10b981]">
                                      🛡️ Coupon Sécurité ({securiteItems.length}/{couponMeta?.securite?.targetCount || 3} • max 3)
                                    </span>
                                    {couponMeta?.securite?.combinedProbabilityPct != null && (
                                      <span className="text-[9px] text-emerald-300 font-bold">
                                        Combinée ~{couponMeta.securite.combinedProbabilityPct}%
                                      </span>
                                    )}
                                  </div>
                                  {securiteItems.length > 0 ? (
                                    securiteItems.map((c: any) => renderCouponPickCard(c, 'sec'))
                                  ) : (
                                    <div className="text-[9.5px] text-amber-300/90 leading-snug bg-[#17130a] border border-amber-500/20 rounded p-2">
                                      {couponMeta?.securite?.refusalReason || (usingServerCoupons
                                        ? 'Aucune sélection ne satisfait les critères Sécurité stricts aujourd’hui. Coupon volontairement vide.'
                                        : 'Chargement des sélections calibrées depuis le serveur...')}
                                    </div>
                                  )}
                                </div>

                                {/* Duo (max 2) */}
                                <div className="bg-[#101015] border border-[#2f2716] rounded-lg p-2 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-[#f5d77f] flex items-center gap-1">
                                      ⭐ Coupon Duo ({duoItems.length}/2)
                                      {!hasVipAccess && <Lock className="w-3 h-3 text-[#f5d77f]" />}
                                    </span>
                                    {hasVipAccess && couponMeta?.duo?.combinedProbabilityPct != null && (
                                      <span className="text-[9px] text-[#f5d77f] font-bold">
                                        Combinée ~{couponMeta.duo.combinedProbabilityPct}%
                                      </span>
                                    )}
                                  </div>
                                  {duoItems.length > 0 ? (
                                    hasVipAccess ? (
                                      duoItems.map((c: any) => renderCouponPickCard(c, 'duo'))
                                    ) : (
                                      <div className="text-[10px] text-gray-400">
                                        {duoItems.length} sélection(s) calibrée(s) prête(s) — Réservé VIP &amp; Propriétaire ARON73
                                      </div>
                                    )
                                  ) : (
                                    <div className="text-[9.5px] text-amber-300/90 leading-snug bg-[#17130a] border border-amber-500/20 rounded p-2">
                                      {couponMeta?.duo?.refusalReason || 'Coupon Duo volontairement refusé : moins de 2 sélections fiables et calibrées disponibles.'}
                                    </div>
                                  )}
                                </div>

                                {/* Trio (max 3) */}
                                <div className="bg-[#101015] border border-[#2f2716] rounded-lg p-2 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-[#f5d77f] flex items-center gap-1">
                                      👑 Coupon Trio ({trioItems.length}/3 • max 3)
                                      {!hasVipAccess && <Lock className="w-3 h-3 text-[#f5d77f]" />}
                                    </span>
                                    {hasVipAccess && couponMeta?.trio?.combinedProbabilityPct != null && (
                                      <span className="text-[9px] text-[#f5d77f] font-bold">
                                        Combinée ~{couponMeta.trio.combinedProbabilityPct}%
                                      </span>
                                    )}
                                  </div>
                                  {trioItems.length > 0 ? (
                                    hasVipAccess ? (
                                      trioItems.map((c: any) => renderCouponPickCard(c, 'trio'))
                                    ) : (
                                      <div className="text-[10px] text-gray-400">
                                        {trioItems.length} sélection(s) calibrée(s) prête(s) — Réservé VIP &amp; Propriétaire ARON73
                                      </div>
                                    )
                                  ) : (
                                    <div className="text-[9.5px] text-amber-300/90 leading-snug bg-[#17130a] border border-amber-500/20 rounded p-2">
                                      {couponMeta?.trio?.refusalReason || 'Coupon Trio volontairement refusé : moins de 3 sélections calibrées disponibles.'}
                                    </div>
                                  )}
                                </div>

                                {/* Corners VIP (max 3, API-Football v3 réel uniquement) */}
                                <div className="bg-[#101015] border border-[#d4af37]/40 rounded-lg p-2 space-y-1">
                                  <div className="text-[10px] font-bold text-[#f5d77f] flex items-center justify-between">
                                    <span>🚩 CORNERS VIP ({cornersItems.length}/3 • 6.5 → 11.5)</span>
                                    {!hasVipAccess ? (
                                      <Lock className="w-3 h-3 text-[#f5d77f]" />
                                    ) : (
                                      <span className="text-[8px] font-bold text-gray-300">
                                        {serverCoupons?.cornersVip?.available ? 'API-Football v3' : 'DONNÉES INDISPONIBLES'}
                                      </span>
                                    )}
                                  </div>
                                  {cornersItems.length > 0 ? (
                                    hasVipAccess ? (
                                      cornersItems.map((c: any) => (
                                        <div key={`cv_${c.matchId}`} className="text-[10px] text-gray-200 flex items-center justify-between gap-2">
                                          <span className="truncate">{c.matchName}</span>
                                          <span className="text-[#f5d77f] font-semibold shrink-0">{c.pick} • {c.reliability}</span>
                                        </div>
                                      ))
                                    ) : (
                                      <div className="text-[10px] text-gray-400">
                                        {cornersItems.length} sélection(s) corners vérifiée(s) — Réservé VIP &amp; ARON73
                                      </div>
                                    )
                                  ) : (
                                    <div className="text-[9px] text-amber-300/90 leading-snug">
                                      {serverCoupons?.cornersVip?.reason || 'DONNÉES INDISPONIBLES : aucune statistique réelle API-Football v3 disponible pour les matchs actuels. Zéro pick corners inventé.'}
                                    </div>
                                  )}
                                </div>

                                {/* Module Handicap VIP (Asiatique & Européen — basé sur la distribution exacte Dixon-Coles) */}
                                <div className="bg-[#101015] border border-[#d4af37]/35 rounded-lg p-2 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[10px] font-bold text-[#f5d77f] flex items-center gap-1">
                                      ⚖️ Handicap VIP (Asiatique &amp; Européen)
                                      {!hasVipAccess && <Lock className="w-3 h-3 text-[#f5d77f]" />}
                                    </span>
                                    {selectedAnalysis?.handicapAnalysis?.available && (
                                      <span className="text-[8.5px] font-mono text-gray-400">
                                        {selectedAnalysis.handicapAnalysis.gridDimensions} • 100,0%
                                      </span>
                                    )}
                                  </div>
                                  {selectedAnalysis?.handicapAnalysis?.available && selectedAnalysis.handicapAnalysis.recommendedPicks.length > 0 ? (
                                    hasVipAccess ? (
                                      <div className="space-y-1">
                                        <div className="text-[8.5px] text-gray-400">
                                          {selectedAnalysis.matchName} — sélections équilibrées (aucune cote inventée) :
                                        </div>
                                        {selectedAnalysis.handicapAnalysis.recommendedPicks.map((hp, i) => (
                                          <div
                                            key={`vip_hc_${hp.type}_${hp.side}_${hp.line}_${i}`}
                                            className="flex items-center justify-between gap-2 bg-[#16151d] border border-[#2b2719] rounded px-2 py-1 text-[9px]"
                                          >
                                            <div className="min-w-0">
                                              <div className="font-bold text-white truncate">{hp.marketLabel}</div>
                                              <div className="text-[8px] text-gray-400 truncate">{hp.justification}</div>
                                            </div>
                                            <span className="shrink-0 font-mono font-black text-[#f5d77f]">
                                              {hp.primaryProbabilityPct.toFixed(1)}%
                                            </span>
                                          </div>
                                        ))}
                                      </div>
                                    ) : (
                                      <div className="text-[10px] text-gray-400">
                                        {selectedAnalysis.handicapAnalysis.recommendedPicks.length} sélection(s) Handicap calculée(s) — Réservé VIP &amp; Propriétaire ARON73
                                      </div>
                                    )
                                  ) : (
                                    <div className="text-[9px] text-amber-300/90 leading-snug">
                                      Sélectionnez un match officiel analysé dans l&apos;onglet Matchs pour afficher les lignes Handicap Asiatique (15) &amp; Européen (4).
                                    </div>
                                  )}
                                </div>

                                {/* Fiabilité historique des marchés (backtest réel) */}
                                {marketRelEntries.length > 0 && (
                                  <div className="bg-[#101015] border border-[#252015] rounded-lg p-2 space-y-1">
                                    <div className="text-[9.5px] font-bold text-[#f5d77f]">📊 Fiabilité réelle par marché (backtest)</div>
                                    <div className="grid grid-cols-1 gap-1">
                                      {marketRelEntries.map((m: any) => (
                                        <div key={`mr_${m.marketKey}`} className="flex items-center justify-between gap-2 text-[8.5px] border-b border-[#1c1c24] pb-0.5 last:border-b-0">
                                          <span className="text-gray-300 truncate">{m.label}</span>
                                          <span className={`shrink-0 font-bold ${
                                            m.status === 'VERIFIED_HIGH' ? 'text-emerald-300' :
                                            m.status === 'VERIFIED_MODERATE' ? 'text-amber-300' :
                                            m.status === 'REJECTED_POOR_CALIBRATION' || m.status === 'WEAK_OR_UNCALIBRATED' ? 'text-red-300' :
                                            'text-gray-400'
                                          }`}>
                                            {m.hitRatePct !== null ? `${m.hitRatePct}% (Brier ${m.brierScore})` : m.status === 'DATA_UNAVAILABLE' ? 'Indispo.' : 'Non testé'}
                                          </span>
                                        </div>
                                      ))}
                                    </div>
                                  </div>
                                )}

                                {/* Audit Backtest Comparatif & Calibration (V1 vs V2 Dixon-Coles MLE) */}
                                <Suspense fallback={<LazyPanelFallback label="Backtest comparatif" />}>
                                  <BacktestComparisonPanel
                                    apiBaseUrl={IS_HOSTED_ON_RENDER ? '' : (apiTargetRef.current === 'render' ? activeRenderUrlRef.current : '')}
                                  />
                                </Suspense>

                                {/* Sélections écartées par transparence */}
                                {rej?.counts && (
                                  <div className="text-[8.5px] text-gray-400 bg-[#101015] border border-[#20202a] rounded-lg p-2 leading-snug">
                                    Filtres appliqués sur {rej.totalEvaluated} match(s) : {rej.counts.insufficientData} données insuffisantes • {rej.counts.passerTier} PASSER • {rej.counts.insufficientLast10} &lt;5/10M • {rej.counts.lowDataQuality} qualité &lt;60 • {rej.counts.exactScoresExcluded} scores exacts exclus • {rej.counts.poorMarketCalibration} marchés mal calibrés refusés.
                                  </div>
                                )}

                                {/* Suivi de performance réel (zéro historique inventé) */}
                                <div className="bg-[#101015] border border-[#252015] rounded-lg p-2 space-y-1.5">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[9.5px] font-bold text-[#f5d77f]">✅ Suivi réel des coupons</span>
                                    {hasVipAccess && (
                                      <button
                                        type="button"
                                        onClick={settleCouponsFromOfficialResults}
                                        disabled={isSettlingCoupons}
                                        className="px-2 py-0.5 rounded bg-[#261f0e] border border-[#d4af37]/40 text-[#f5d77f] text-[8.5px] font-bold disabled:opacity-50"
                                      >
                                        {isSettlingCoupons ? 'Vérif...' : 'Vérifier résultats'}
                                      </button>
                                    )}
                                  </div>
                                  <div className="text-[8.5px] text-gray-300 leading-snug">
                                    {perf && perf.settledCoupons > 0
                                      ? `Réglés : ${perf.wonCoupons}G / ${perf.lostCoupons}P (${perf.couponHitRatePct ?? '—'}%, IC95% ${perf.couponHitRateCI95Pct ? `${perf.couponHitRateCI95Pct.low}–${perf.couponHitRateCI95Pct.high}%` : '—'}) • Sélections : ${perf.wonPicks}/${perf.settledPicks} (Brier ${perf.pickBrierScore ?? '—'}) • En attente : ${perf.pendingCoupons}.`
                                      : `Coupons suivis : ${perf?.totalTrackedCoupons ?? 0} (${perf?.pendingCoupons ?? 0} en attente). Aucun coupon terminé encore — zéro bilan inventé.`}
                                  </div>
                                  {settleCouponsNotice && (
                                    <div className="text-[8.5px] text-[#f5d77f]">{settleCouponsNotice}</div>
                                  )}
                                </div>

                                {(securiteItems.length > 0 || duoItems.length > 0 || trioItems.length > 0) && (
                                  <a
                                    href={`https://wa.me/?text=${encodeURIComponent(
                                      [
                                        '👑 DRABO73 VIP PRONOS V4.0.6 — « LA CONFIANCE RESTE »',
                                        '⚠ Probabilités statistiques calibrées (jamais garanties) • Max 3 matchs / coupon.',
                                        securiteItems.length > 0 ? `\n🛡️ Coupon Sécurité:\n${securiteItems.map((c: any) => `• ${c.matchName} -> ${c.pick} (prob. ${c.probabilityPct ?? c.confidence}%)`).join('\n')}` : '',
                                        hasVipAccess && duoItems.length > 0 ? `\n⭐ Coupon Duo:\n${duoItems.map((c: any) => `• ${c.matchName} -> ${c.pick} (prob. ${c.probabilityPct ?? c.confidence}%)`).join('\n')}` : '',
                                        hasVipAccess && trioItems.length > 0 ? `\n👑 Coupon Trio:\n${trioItems.map((c: any) => `• ${c.matchName} -> ${c.pick} (prob. ${c.probabilityPct ?? c.confidence}%)`).join('\n')}` : '',
                                        hasVipAccess && cornersItems.length > 0
                                          ? `\n🚩 CORNERS VIP:\n${cornersItems.map((c: any) => `• ${c.matchName} -> ${c.pick} (${c.reliability})`).join('\n')}`
                                          : '',
                                      ].filter(Boolean).join('\n')
                                    )}`}
                                    target="_blank"
                                    rel="noopener noreferrer"
                                    className="w-full py-1.5 rounded-lg bg-[#10b981]/20 border border-[#10b981]/40 text-[#34d399] font-bold text-[10px] flex items-center justify-center gap-1.5 hover:bg-[#10b981]/30"
                                  >
                                    <span>💬 Partager les Coupons sur WhatsApp</span>
                                  </a>
                                )}
                              </div>

                              {safeList.length > 0 && (
                                <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3">
                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-black text-white">Sélections Réelles Safe</span>
                                    <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[#261f0e] border border-[#d4af37]/50 text-[#f5d77f]">
                                      SAFE 🛡️
                                    </span>
                                  </div>
                                  <div className="space-y-1.5 text-xs text-gray-200">
                                    {safeList.map((a) => {
                                      const pick1X = parseInt(a.doubleChance!.choice1X.estimatedProbability, 10) >= parseInt(a.doubleChance!.choiceX2.estimatedProbability, 10);
                                      const chosen = pick1X ? a.doubleChance!.choice1X : a.doubleChance!.choiceX2;
                                      const linkedMatch = matches.find(m => m.id === a.matchId);
                                      return (
                                        <div
                                          key={a.matchId}
                                          onClick={() => linkedMatch && selectMatchForAnalysis(linkedMatch)}
                                          className="p-2 bg-[#121217] rounded-lg border border-[#211d13] cursor-pointer hover:border-[#d4af37]/50"
                                        >
                                          <div className="text-[10px] text-gray-400">{a.competition}</div>
                                          <div className="font-semibold">{a.matchName}</div>
                                          <div className="text-[#f5d77f] text-[11px] flex items-center justify-between">
                                            <span>{chosen.label} • {chosen.estimatedProbability}</span>
                                            <span className="text-[9px] underline">Analyse →</span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}

                              {goldList.length > 0 && (
                                <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3 relative overflow-hidden">
                                  {!hasVipAccess && (
                                    <div className="absolute inset-0 bg-[#0d0d12]/92 backdrop-blur-xs rounded-xl flex flex-col items-center justify-center p-3 text-center z-10 border border-[#d4af37]/30">
                                      <Lock className="w-5 h-5 text-[#f5d77f] mb-1" />
                                      <div className="text-xs font-bold text-[#f5d77f]">
                                        PRONOSTICS EXCLUSIFS VIP DRABO73
                                      </div>
                                      <p className="text-[10px] text-gray-300 max-w-[210px] mb-2 leading-tight">
                                        {goldList.length} sélection(s) haute confiance basées sur les derniers matchs réels.
                                      </p>
                                      <button
                                        onClick={() => setPhoneScreen('vip')}
                                        className="bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-bold text-[10px] px-3 py-1 rounded-lg"
                                      >
                                        Activer l'Accès VIP
                                      </button>
                                    </div>
                                  )}

                                  <div className="flex items-center justify-between mb-2">
                                    <span className="text-xs font-black text-white">Sélections VIP Gold</span>
                                    <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[#382b0e] text-[#f5d77f]">
                                      VIP GOLD ⭐
                                    </span>
                                  </div>
                                  <div className="space-y-1.5 text-xs text-gray-200">
                                    {goldList.map((a) => {
                                      const pick1X = parseInt(a.doubleChance!.choice1X.estimatedProbability, 10) >= parseInt(a.doubleChance!.choiceX2.estimatedProbability, 10);
                                      const chosen = pick1X ? a.doubleChance!.choice1X : a.doubleChance!.choiceX2;
                                      const linkedMatch = matches.find(m => m.id === a.matchId);
                                      return (
                                        <div
                                          key={a.matchId}
                                          onClick={() => linkedMatch && selectMatchForAnalysis(linkedMatch)}
                                          className="p-2 bg-[#121217] rounded-lg cursor-pointer hover:border hover:border-[#d4af37]/40"
                                        >
                                          <div className="text-[10px] text-gray-400">{a.competition}</div>
                                          <div className="font-semibold">{a.matchName}</div>
                                          <div className="text-[#f5d77f] text-[11px] flex items-center justify-between">
                                            <span>{chosen.label} • Qualité {a.confidence.percentage}/100</span>
                                            <span className="text-[9px] underline">Analyse →</span>
                                          </div>
                                        </div>
                                      );
                                    })}
                                  </div>
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </div>
                    )}

                    {/* 5. HISTORIQUE RÉEL (/api/matches/history) */}
                    {phoneScreen === 'history' && (
                      <div className="p-3.5 space-y-3">
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3 flex items-center justify-between gap-2">
                          <div>
                            <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider mb-0.5">
                              Historique Officiel (14 derniers jours)
                            </h3>
                            <p className="text-[10px] text-gray-300">
                              Matchs terminés réels football-data.org v4 ({historyMatches.length} disponibles).
                            </p>
                          </div>
                          <button
                            type="button"
                            onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                            disabled={cooldownSecondsLeft > 0}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[10px] flex items-center gap-1 disabled:opacity-50 disabled:cursor-not-allowed"
                          >
                            <RefreshCw className={`w-3 h-3 ${isLoadingMatches ? 'animate-spin' : ''}`} />
                            <span>{cooldownSecondsLeft > 0 ? `${cooldownSecondsLeft}s` : 'Actualiser'}</span>
                          </button>
                        </div>

                        {historyError && (
                          <div className="p-2.5 bg-[#291717] border border-red-500/40 rounded-xl text-[10px] text-red-200 space-y-1.5">
                            <div>
                              <strong className="text-red-400">Erreur serveur / API : </strong>
                              {historyError}
                            </div>
                            <div className="flex flex-wrap gap-1.5">
                              <button
                                type="button"
                                disabled={cooldownSecondsLeft > 0}
                                onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                                className="px-2.5 py-1 rounded bg-red-500/20 border border-red-400/40 text-red-200 font-bold disabled:opacity-50"
                              >
                                {cooldownSecondsLeft > 0 ? `Réessayer (${cooldownSecondsLeft}s)` : 'Réessayer'}
                              </button>
                              {!IS_HOSTED_ON_RENDER && (
                                <button
                                  type="button"
                                  onClick={() => switchApiTarget(effectiveTarget === 'render' ? 'local' : 'render')}
                                  className="px-2.5 py-1 rounded bg-[#d4af37] text-black font-bold"
                                >
                                  {effectiveTarget === 'render'
                                    ? 'Basculer Serveur Local (/api)'
                                    : 'Basculer Serveur Render (/api)'}
                                </button>
                              )}
                            </div>
                          </div>
                        )}

                        {isLoadingMatches && historyMatches.length === 0 && (
                          <div className="bg-[#17171e] border border-[#2f2716] p-4 rounded-xl text-center space-y-1.5">
                            <RefreshCw className="w-4 h-4 text-[#f5d77f] animate-spin mx-auto" />
                            <div className="text-[11px] font-bold text-[#f5d77f]">Chargement de l&apos;historique réel...</div>
                          </div>
                        )}

                        {!isLoadingMatches && !historyError && historyMatches.length === 0 && (
                          <div className="bg-[#17171e] border border-[#2f2716] p-4 rounded-xl text-center text-[11px] text-gray-400 space-y-2">
                            <div>Aucun match terminé sur les 14 derniers jours sur football-data.org v4.</div>
                            <button
                              type="button"
                              onClick={() => fetchMatchesAndAnalyses(undefined, true)}
                              className="px-3 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[10px]"
                            >
                              Actualiser l&apos;historique réel
                            </button>
                          </div>
                        )}

                        <div className="space-y-2">
                          {historyMatches.slice(0, 25).map((hm) => (
                            <div key={hm.id} className="bg-[#17171e] border border-[#2f2716] p-3 rounded-xl">
                              <div className="flex items-center justify-between mb-1">
                                <span className="text-[10px] font-bold text-[#f5d77f]">{hm.competition.name}</span>
                                <span className="text-[9px] font-bold px-2 py-0.5 rounded bg-[#10b981]/20 text-[#10b981]">
                                  TERMINÉ
                                </span>
                              </div>
                              <div className="flex items-center justify-between text-xs font-bold text-white">
                                <span className="flex-1 truncate">{hm.homeTeam.name || hm.homeTeam.shortName}</span>
                                <span className="px-2 py-0.5 mx-1.5 bg-[#0c0c10] rounded font-mono text-[#f5d77f] border border-[#2b2719]">
                                  {hm.score?.fullTime?.home ?? '-'} - {hm.score?.fullTime?.away ?? '-'}
                                </span>
                                <span className="flex-1 text-right truncate">{hm.awayTeam.name || hm.awayTeam.shortName}</span>
                              </div>
                              <div className="text-[9px] text-gray-500 mt-1 font-mono">
                                {formatMatchDateTime(hm.utcDate)} GMT
                              </div>
                            </div>
                          ))}
                        </div>
                      </div>
                    )}

                    {/* 6. BANKROLL (Entièrement modifiable : capital initial, ajout/édition/statut/suppression) */}
                    {phoneScreen === 'bankroll' && (
                      <div className="p-3.5 space-y-3.5">
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between">
                            <div>
                              <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider">
                                Gestionnaire de Bankroll
                              </h3>
                              <p className="text-[9px] text-gray-400">
                                Rigueur • Patience • « LA CONFIANCE RESTE »
                              </p>
                            </div>
                            <TrendingUp className="w-4 h-4 text-[#10b981]" />
                          </div>

                          <div className="grid grid-cols-2 gap-2">
                            <div className="bg-[#101015] p-2.5 rounded-lg border border-[#242016]">
                              <div className="text-[9px] text-gray-400">Capital Total</div>
                              <div className="text-sm font-black text-white font-mono">{stats.totalCapital.toFixed(2)} {currencyUnit}</div>
                            </div>
                            <div className="bg-[#101015] p-2.5 rounded-lg border border-[#242016]">
                              <div className="text-[9px] text-gray-400">Bénéfice Net</div>
                              <div className={`text-sm font-black font-mono ${stats.netProfit >= 0 ? 'text-[#10b981]' : 'text-red-400'}`}>
                                {stats.netProfit >= 0 ? '+ ' : ''}{stats.netProfit.toFixed(2)} {currencyUnit}
                              </div>
                            </div>
                            <div className="bg-[#101015] p-2.5 rounded-lg border border-[#242016]">
                              <div className="text-[9px] text-gray-400">R.O.I.</div>
                              <div className="text-sm font-black text-[#f5d77f] font-mono">{stats.roi >= 0 ? '+' : ''}{stats.roi.toFixed(1)} %</div>
                            </div>
                            <div className="bg-[#101015] p-2.5 rounded-lg border border-[#242016]">
                              <div className="text-[9px] text-gray-400">Taux Réussite</div>
                              <div className="text-sm font-black text-white font-mono">{stats.winRate.toFixed(1)} %</div>
                            </div>
                          </div>

                          {/* Modification directe du Capital Initial */}
                          <div className="bg-[#101015] p-2 rounded-lg border border-[#242016] flex items-center justify-between gap-2">
                            <span className="text-[10px] text-gray-300 shrink-0">Capital initial ({currencyUnit}) :</span>
                            <div className="flex items-center gap-1.5">
                              <input
                                type="number"
                                min="0"
                                step="10"
                                value={capitalInput}
                                onChange={(e) => setCapitalInput(e.target.value)}
                                className="w-24 bg-[#0b0b0e] border border-[#3a311c] rounded px-2 py-1 text-[11px] text-white font-mono focus:outline-none focus:border-[#d4af37]"
                              />
                              <button
                                type="button"
                                onClick={() => handleUpdateInitialCapital(capitalInput)}
                                className="px-2 py-1 rounded bg-[#252013] border border-[#d4af37]/50 text-[#f5d77f] font-bold text-[10px]"
                              >
                                Appliquer
                              </button>
                            </div>
                          </div>

                          <button
                            type="button"
                            onClick={openAddBetModal}
                            className="w-full bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-bold text-xs py-2 rounded-lg flex items-center justify-center gap-1.5"
                          >
                            <Plus className="w-3.5 h-3.5" />
                            <span>Ajouter un Pari Personnel</span>
                          </button>
                        </div>

                        {/* Liste des paris modifiables */}
                        <div className="space-y-2">
                          <div className="text-xs font-bold text-white flex items-center justify-between">
                            <span>Paris Enregistrés ({bets.length})</span>
                            {bets.length > 0 ? (
                              <button
                                type="button"
                                onClick={() => setBets([])}
                                className="text-[10px] text-red-300 hover:underline font-semibold"
                              >
                                Vider la liste
                              </button>
                            ) : (
                              <span className="text-[10px] text-gray-400 font-normal">Stockage local réel</span>
                            )}
                          </div>

                          {bets.length === 0 ? (
                            <div className="bg-[#17171e] border border-[#272115] p-3.5 rounded-xl text-center text-[11px] text-gray-400">
                              Aucun pari enregistré. Ajoutez vos propres paris pour suivre votre ROI réel.
                            </div>
                          ) : (
                            bets.map(b => (
                              <div key={b.id} className="bg-[#17171e] border border-[#272115] p-2.5 rounded-xl text-xs space-y-2">
                                <div className="flex items-start justify-between gap-2">
                                  <div className="min-w-0">
                                    <div className="font-semibold text-white text-[11px] truncate">{b.title}</div>
                                    <div className="text-[10px] text-gray-400">
                                      {b.selection} • Mise : {b.stake} {currencyUnit} • Cote : {b.odds.toFixed(2)}
                                    </div>
                                  </div>
                                  <span className={`shrink-0 text-[9px] font-bold px-2 py-0.5 rounded ${
                                    b.status === 'WON' ? 'bg-[#10b981]/20 text-[#10b981]' : b.status === 'LOST' ? 'bg-red-900/20 text-red-400' : 'bg-amber-900/20 text-amber-300'
                                  }`}>
                                    {b.status === 'WON' ? 'GAGNÉ' : b.status === 'LOST' ? 'PERDU' : 'EN COURS'}
                                  </span>
                                </div>
                                <div className="flex items-center justify-between gap-1 pt-1.5 border-t border-[#241f14] text-[9px]">
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateBetStatus(b.id, 'WON')}
                                      className={`px-2 py-0.5 rounded border font-bold ${b.status === 'WON' ? 'bg-[#10b981]/30 border-[#10b981] text-[#10b981]' : 'bg-[#121217] border-[#2b2719] text-gray-300'}`}
                                    >
                                      Gagné
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateBetStatus(b.id, 'LOST')}
                                      className={`px-2 py-0.5 rounded border font-bold ${b.status === 'LOST' ? 'bg-red-900/40 border-red-500 text-red-300' : 'bg-[#121217] border-[#2b2719] text-gray-300'}`}
                                    >
                                      Perdu
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleUpdateBetStatus(b.id, 'PENDING')}
                                      className={`px-2 py-0.5 rounded border font-bold ${b.status === 'PENDING' ? 'bg-amber-900/40 border-amber-500 text-amber-300' : 'bg-[#121217] border-[#2b2719] text-gray-300'}`}
                                    >
                                      En cours
                                    </button>
                                  </div>
                                  <div className="flex items-center gap-1">
                                    <button
                                      type="button"
                                      onClick={() => openEditBetModal(b)}
                                      className="p-1 rounded bg-[#221c0e] text-[#f5d77f] border border-[#d4af37]/40"
                                      title="Modifier ce pari"
                                    >
                                      <Pencil className="w-3 h-3" />
                                    </button>
                                    <button
                                      type="button"
                                      onClick={() => handleDeleteBet(b.id)}
                                      className="p-1 rounded bg-red-950/60 text-red-300 border border-red-500/40"
                                      title="Supprimer ce pari"
                                    >
                                      <Trash2 className="w-3 h-3" />
                                    </button>
                                  </div>
                                </div>
                              </div>
                            ))
                          )}
                        </div>
                      </div>
                    )}

                    {/* 7. ESPACE VIP & PAIEMENT FCFA */}
                    {phoneScreen === 'vip' && (
                      <div className="p-3.5 space-y-3.5">
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-4 text-center">
                          <div className="w-12 h-12 mx-auto rounded-full bg-gradient-to-tr from-[#d4af37] to-[#f5d77f] flex items-center justify-center text-black mb-2 shadow-lg shadow-[#d4af37]/30">
                            <Crown className="w-6 h-6 fill-black" />
                          </div>
                          <h3 className="text-sm font-black text-[#f3cf55] tracking-wide uppercase">
                            CLUB VIP DRABO73
                          </h3>
                          <p className="text-[10px] text-gray-300 mb-2">
                            {isOwnerAdmin
                              ? `Compte Propriétaire ADMIN • Portefeuille ${OFFICIAL_RECEIVING_PHONE_DISPLAY} • Accès VIP ILLIMITÉ gratuit`
                              : 'Abonnements officiels Orange Money & Wave'}
                          </p>

                          <div className={`p-2 rounded-lg text-xs font-bold ${
                            hasVipAccess ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black' : 'bg-[#221c0e] text-[#f5d77f] border border-[#d4af37]/40'
                          }`}>
                            {isOwnerAdmin
                              ? 'DRABO ARON • ADMINISTRATEUR PROPRIÉTAIRE • VIP À VIE ACTIVÉ 👑 (ARON73 • Aucun paiement ni code VIP requis)'
                              : isVip
                              ? '✓ Statut : Membre VIP Actif • « LA CONFIANCE RESTE »'
                              : 'Statut : Non Membre VIP'}
                          </div>
                          {isOwnerAdmin && (
                            <div className="mt-2.5 bg-[#0e0e14] border border-[#d4af37]/40 rounded-lg p-2.5 text-left text-[10px] text-gray-200 space-y-1">
                              <div className="font-black text-[#f5d77f] uppercase tracking-wide">
                                Privilèges Illimités Propriétaire (100% Gratuit À Vie • Sans Pub)
                              </div>
                              <div className="text-[9.5px] leading-relaxed text-gray-300">
                                ✓ Toutes analyses &amp; Poisson 5M • ✓ Probabilités 1N2 &amp; 1X/X2/12 • ✓ 3 scores exacts • ✓ +1.5 / +2.5 &amp; BTTS • ✓ 1ère MT (si officielle) • ✓ Coupons Sécurité, Duo &amp; Trio sans limite • ✓ Historique complet • ✓ Toutes compétitions football-data.org V4
                              </div>
                            </div>
                          )}
                        </div>

                        {!isOwnerAdmin && (
                          <form onSubmit={handleOwnerLogin} className="bg-[#1b160b] border border-[#d4af37]/60 rounded-xl p-3 space-y-2 shadow-lg">
                            <div>
                              <div className="text-[11px] font-black text-[#f5d77f] uppercase tracking-wide">
                                👑 CONNEXION PROPRIÉTAIRE ADMIN (DRABO ARON / ARON73)
                              </div>
                              <div className="text-[10px] text-gray-300">
                                ADMIN + VIP ILLIMITÉ À VIE • Sans code VIP ni paiement Orange Money / Wave
                              </div>
                              {isOwnerIdentifier(ownerIdentifierInput) && (
                                <div className="mt-1.5 text-[9px] text-emerald-300 bg-emerald-950/40 px-2 py-1 rounded border border-emerald-500/30 font-semibold">
                                  ✓ Compte Propriétaire DRABO ARON / ARON73 reconnu — accès ADMIN • VIP ILLIMITÉ À VIE gratuit.
                                </div>
                              )}
                              {(ownerAuthMeta?.ownerSetupRequired || serverStatus?.ownerSetupRequired) && (
                                <div className="mt-1 text-[9px] text-amber-300 bg-[#291f0b] px-2 py-1 rounded border border-[#d4af37]/40">
                                  Configuration requise : définissez OWNER_ACCESS_CODE et OWNER_EMAIL dans les variables d'environnement Render (aucune création automatique).
                                </div>
                              )}
                            </div>

                            <input
                              type="text"
                              value={ownerIdentifierInput}
                              onChange={e => setOwnerIdentifierInput(e.target.value)}
                              placeholder="Identifiant Propriétaire (ARON73 ou DRABO ARON)"
                              className="w-full bg-[#0e0e13] border border-[#382f1b] rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder-gray-500 focus:outline-none focus:border-[#d4af37]"
                            />

                            <input
                              ref={ownerPasscodeInputRef}
                              type="password"
                              value={ownerPasscodeInput}
                              onChange={e => setOwnerPasscodeInput(e.target.value)}
                              placeholder="Code secret Propriétaire (min. 6 caractères)"
                              className="w-full bg-[#0e0e13] border border-[#382f1b] rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder-gray-500 focus:outline-none focus:border-[#d4af37]"
                            />

                            {ownerAuthError && (
                              <div className="text-[10px] text-amber-300 flex items-center gap-1">
                                <AlertTriangle className="w-3 h-3 shrink-0" />
                                <span>{ownerAuthError}</span>
                              </div>
                            )}

                            <button
                              type="submit"
                              disabled={ownerAuthLoading}
                              className="w-full py-2 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-black text-[11px] tracking-wide disabled:opacity-60"
                            >
                              {ownerAuthLoading ? 'Vérification serveur...' : '👑 CONNEXION PROPRIÉTAIRE ADMIN'}
                            </button>
                          </form>
                        )}

                        {/* Moyens de paiement officiels Orange Money & Wave + Les 3 Plans FCFA (masqués pour le Propriétaire ADMIN À VIE) */}
                        {!isOwnerAdmin && (
                          <div className="space-y-2.5">
                            <div className="bg-[#14141b] border border-[#d4af37]/50 rounded-xl p-3 space-y-2">
                              <div className="flex items-center justify-between gap-2">
                                <div className="text-[11px] font-black text-[#f3cf55] uppercase tracking-wide">
                                  Moyens de Paiement Officiels
                                </div>
                                <span className="text-[9px] text-gray-400">DRABO ARON</span>
                              </div>
                              <div className="text-[10px] text-gray-300">
                                Numéro de réception : <strong className="text-white font-mono">{OFFICIAL_RECEIVING_PHONE_DISPLAY}</strong>
                              </div>

                              <div className="space-y-1.5">
                                {([
                                  { id: 'ORANGE_MONEY' as const, label: '1. ORANGE MONEY', badgeColor: 'text-[#ff8c1a]', borderColor: 'border-[#ff7900]/40', bgColor: 'bg-[#ff7900]/10' },
                                  { id: 'WAVE' as const, label: '2. WAVE', badgeColor: 'text-[#38bdf8]', borderColor: 'border-[#0ea5e9]/40', bgColor: 'bg-[#0ea5e9]/10' }
                                ]).map((m) => (
                                  <div key={m.id} className={`p-2 rounded-lg border ${m.borderColor} ${m.bgColor} flex items-center justify-between gap-2`}>
                                    <div className="min-w-0">
                                      <div className={`text-[10px] font-black ${m.badgeColor}`}>{m.label}</div>
                                      <div className="text-[10px] font-mono text-white">{OFFICIAL_RECEIVING_PHONE_DISPLAY}</div>
                                    </div>
                                    <div className="flex items-center gap-1 shrink-0">
                                      <button
                                        type="button"
                                        onClick={() => handleCopyReceivingPhone(`card_${m.id}`)}
                                        className="px-2 py-1 rounded bg-[#0e0e13] border border-[#d4af37]/50 text-[#f5d77f] text-[9px] font-bold flex items-center gap-1"
                                      >
                                        {copiedWalletKey === `card_${m.id}` ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                                        <span>{copiedWalletKey === `card_${m.id}` ? 'Copié' : 'COPIER LE NUMÉRO'}</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => openSubscriptionModal(selectedPlan, m.id)}
                                        className="px-2 py-1 rounded bg-[#d4af37] text-black text-[9px] font-black"
                                      >
                                        Choisir
                                      </button>
                                    </div>
                                  </div>
                                ))}
                              </div>

                              <div className="text-[9.5px] text-amber-200/90 bg-[#221a0b] border border-[#d4af37]/30 rounded-lg px-2 py-1.5">
                                Validation manuelle uniquement : aucune confirmation automatique. Seul ADMIN ARON73 confirme le paiement et active le VIP.
                              </div>
                            </div>

                            <div className="space-y-2">
                              <div className="text-xs font-bold text-white">Formules d'Abonnement VIP (Public) :</div>
                              {VIP_PLANS.map(plan => (
                                <div
                                  key={plan.id}
                                  onClick={() => openSubscriptionModal(plan)}
                                  className={`p-3 rounded-xl border cursor-pointer transition-all flex items-center justify-between ${
                                    plan.popular
                                      ? 'bg-[#1e190e] border-[#d4af37] shadow-md'
                                      : 'bg-[#17171e] border-[#292316] hover:border-[#d4af37]/40'
                                  }`}
                                >
                                  <div>
                                    <div className="text-xs font-black text-white flex items-center gap-2">
                                      <span>{plan.title}</span>
                                      <span className="text-[9px] px-1.5 py-0.2 rounded bg-[#d4af37]/20 text-[#f5d77f] font-bold">
                                        {plan.badge}
                                      </span>
                                    </div>
                                    <div className="text-[10px] text-gray-400">
                                      Orange Money / Wave • Validation Admin ARON73
                                    </div>
                                  </div>
                                  <div className="text-right">
                                    <div className="text-xs font-black text-[#f3cf55] font-mono">
                                      {plan.priceFCFA.toLocaleString()} FCFA
                                    </div>
                                    <div className="text-[9px] text-gray-400">Souscrire →</div>
                                  </div>
                                </div>
                              ))}
                            </div>
                          </div>
                        )}

                        {/* Activation avec un code VIP (strictement réservée aux membres ordinaires) */}
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3.5">
                          <h4 className="text-xs font-black text-white mb-1">
                            {isOwnerAdmin ? '👑 Statut Propriétaire ADMIN • VIP ILLIMITÉ' : isVip ? 'Votre Pass VIP est actif' : 'Activer avec un Code VIP (Membres Ordinaires)'}
                          </h4>
                          <p className="text-[10px] text-gray-400 mb-2">
                            {isOwnerAdmin
                              ? 'Accès Propriétaire DRABO ARON / ARON73 vérifié par le serveur : 100 % gratuit à vie, sans limite quotidienne, sans publicité — Toutes analyses, Poisson 5M, 1N2, 1X/X2/12, 3 scores exacts, +1.5/+2.5, BTTS, 1ère MT officielle, Coupons Sécurité / Duo / Trio, Historique complet & Toutes compétitions API V4.'
                              : isVip
                              ? 'Accès Pass VIP Standard (30 jours) débloqué.'
                              : 'Validation des codes VIP réservée uniquement aux membres ordinaires. Le propriétaire DRABO ARON / ARON73 utilise « CONNEXION PROPRIÉTAIRE ADMIN » sans code VIP ni paiement.'}
                          </p>

                          {!hasVipAccess ? (
                            <form onSubmit={handleActivateVipCode} className="space-y-2">
                              <input
                                type="text"
                                value={vipCodeInput}
                                onChange={e => setVipCodeInput(e.target.value)}
                                placeholder="Saisissez votre code VIP"
                                className="w-full bg-[#0e0e13] border border-[#382f1b] rounded-lg px-3 py-2 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#d4af37] font-mono"
                              />

                              {vipCodeError && (
                                <div className="text-[10px] text-red-400 flex items-center gap-1">
                                  <AlertTriangle className="w-3 h-3 shrink-0" />
                                  <span>{vipCodeError}</span>
                                </div>
                              )}

                              <button
                                type="submit"
                                className="w-full bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-bold text-xs py-2 rounded-lg"
                              >
                                Valider le Code VIP
                              </button>
                            </form>
                          ) : (
                            <div className="space-y-2">
                              {isOwnerAdmin && (
                                <div className="space-y-2.5">
                                  <div className="p-2 bg-[#1c180e] border border-[#d4af37]/50 rounded-lg text-[10px] text-[#f5d77f] font-bold flex items-center justify-between gap-2">
                                    <span>👑 Admin (DRABO ARON / ARON73 • {OWNER_WALLET_PHONE})</span>
                                    <button
                                      type="button"
                                      onClick={() => fetchAdminSubscriptions()}
                                      className="px-2 py-0.5 rounded bg-[#2a2312] text-[#f5d77f] border border-[#d4af37]/40 text-[9px]"
                                    >
                                      {isLoadingAdminSubs ? '...' : 'Actualiser'}
                                    </button>
                                  </div>

                                  {adminActionMessage && (
                                    <div className="p-2 bg-[#122e1b] border border-[#10b981]/40 rounded-lg text-[10px] text-[#34d399]">
                                      {adminActionMessage}
                                    </div>
                                  )}

                                  {/* Gestion des Abonnements Orange / Moov Money */}
                                  <div className="bg-[#0d0d12] border border-[#2a2315] rounded-lg p-2.5 space-y-2">
                                    <div className="flex items-center justify-between">
                                      <span className="text-[10px] font-bold text-[#f5d77f]">
                                        💳 Abonnements &amp; Paiements ({adminSubscriptions.length})
                                      </span>
                                    </div>
                                    <div className="grid grid-cols-4 gap-1 text-[9px] font-bold">
                                      {([
                                        { id: 'ALL', label: `Tous (${adminSubscriptions.length})` },
                                        { id: 'PENDING_VALIDATION', label: `Attente (${adminSubscriptions.filter((s) => s.status === 'PENDING_VALIDATION').length})` },
                                        { id: 'APPROVED', label: `Validés (${adminSubscriptions.filter((s) => s.status === 'APPROVED').length})` },
                                        { id: 'REJECTED', label: `Rejetés (${adminSubscriptions.filter((s) => s.status === 'REJECTED').length})` }
                                      ] as const).map((f) => (
                                        <button
                                          key={f.id}
                                          type="button"
                                          onClick={() => setAdminSubFilter(f.id)}
                                          className={`py-1 rounded border text-center ${
                                            adminSubFilter === f.id
                                              ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                              : 'bg-[#15151d] text-gray-300 border-[#2c2516]'
                                          }`}
                                        >
                                          {f.label}
                                        </button>
                                      ))}
                                    </div>

                                    {(() => {
                                      const filteredSubs =
                                        adminSubFilter === 'ALL'
                                          ? adminSubscriptions
                                          : adminSubscriptions.filter((s) => s.status === adminSubFilter);
                                      if (filteredSubs.length === 0) {
                                        return (
                                          <div className="text-[10px] text-gray-500">
                                            Aucune demande dans cette catégorie sur le serveur actif.
                                          </div>
                                        );
                                      }
                                      return filteredSubs.slice(0, 12).map((sub) => (
                                        <div key={sub.id} className="p-2 bg-[#15151d] border border-[#2c2516] rounded text-[10px] space-y-1.5">
                                          <div className="flex items-center justify-between font-bold text-white">
                                            <span>{sub.name} ({sub.phone})</span>
                                            <span className="text-[#f5d77f]">{Number(sub.priceFCFA || 0).toLocaleString()} FCFA</span>
                                          </div>
                                          <div className="text-gray-400 space-y-0.5">
                                            <div>
                                              <span className="text-white font-semibold">{formatPaymentMethodLabel(sub.paymentMethod)}</span> • Réf SMS : <span className="font-mono text-gray-200">{sub.transactionRef}</span> •{' '}
                                              <strong className={sub.status === 'APPROVED' ? 'text-[#10b981]' : sub.status === 'REJECTED' ? 'text-red-400' : 'text-amber-300'}>
                                                {sub.status}
                                              </strong>
                                            </div>
                                            {sub.paymentReference && (
                                              <div>
                                                Réf paiement : <span className="font-mono text-[#f5d77f]">{sub.paymentReference}</span>
                                              </div>
                                            )}
                                            {sub.proofNote && (
                                              <div className="text-[9.5px] text-gray-300 bg-[#0d0d12] border border-[#2a2315] rounded px-1.5 py-1">
                                                Preuve : {sub.proofNote}
                                              </div>
                                            )}
                                          </div>
                                          {isSafeProofImageDataUrl(sub.proofImageData) && (
                                            <button
                                              type="button"
                                              onClick={() => setAdminPreviewProofSub(sub)}
                                              className="w-full py-1 px-2 bg-[#1c180e] text-[#f5d77f] border border-[#d4af37]/40 rounded font-bold flex items-center justify-center gap-1"
                                            >
                                              <Eye className="w-3 h-3" />
                                              <span>Voir la preuve{sub.proofFileName ? ` (${sub.proofFileName})` : ''}</span>
                                            </button>
                                          )}
                                          {sub.issuedVipCode && (
                                            <div className="text-[9px] text-[#10b981] font-mono">
                                              Code VIP généré : <strong>{sub.issuedVipCode}</strong>
                                            </div>
                                          )}
                                          <div className="flex flex-wrap gap-1 pt-0.5">
                                            {sub.status !== 'APPROVED' && (
                                              <button
                                                type="button"
                                                onClick={() => handleAdminReviewSubscription(sub.id, 'APPROVED')}
                                                className="flex-1 py-1 px-2 bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/40 rounded font-bold"
                                              >
                                                Approuver
                                              </button>
                                            )}
                                            {sub.status !== 'REJECTED' && (
                                              <button
                                                type="button"
                                                onClick={() => handleAdminReviewSubscription(sub.id, 'REJECTED')}
                                                className="flex-1 py-1 px-2 bg-red-900/30 text-red-300 border border-red-500/40 rounded font-bold"
                                              >
                                                Rejeter
                                              </button>
                                            )}
                                            <button
                                              type="button"
                                              onClick={() => handleAdminDeleteSubscription(sub.id)}
                                              className="py-1 px-2 bg-[#231d14] text-gray-300 border border-[#3a311c] rounded font-bold"
                                              title="Supprimer la demande"
                                            >
                                              Suppr.
                                            </button>
                                          </div>
                                        </div>
                                      ));
                                    })()}
                                  </div>

                                  {/* Gestion des Utilisateurs VIP & Pass */}
                                  <div className="bg-[#0d0d12] border border-[#2a2315] rounded-lg p-2.5 space-y-2">
                                    <div className="flex items-center justify-between text-[10px] font-bold text-[#f5d77f]">
                                      <span className="flex items-center gap-1">
                                        <Users className="w-3.5 h-3.5" />
                                        <span>Utilisateurs VIP &amp; Pass ({adminVipUsers.length})</span>
                                      </span>
                                    </div>

                                    <form onSubmit={handleAdminCreateVipUser} className="space-y-1.5 bg-[#14141c] p-2 rounded border border-[#292316]">
                                      <div className="text-[9px] font-bold text-gray-300 flex items-center gap-1">
                                        <UserPlus className="w-3 h-3 text-[#f5d77f]" />
                                        <span>Activer un nouvel utilisateur VIP</span>
                                      </div>
                                      <div className="grid grid-cols-2 gap-1.5">
                                        <input
                                          type="text"
                                          required
                                          placeholder="Nom du membre"
                                          value={newVipUserName}
                                          onChange={(e) => setNewVipUserName(e.target.value)}
                                          className="bg-[#0b0b0e] border border-[#382f1b] rounded px-2 py-1 text-[10px] text-white"
                                        />
                                        <input
                                          type="text"
                                          placeholder="Téléphone (+226...)"
                                          value={newVipUserPhone}
                                          onChange={(e) => setNewVipUserPhone(e.target.value)}
                                          className="bg-[#0b0b0e] border border-[#382f1b] rounded px-2 py-1 text-[10px] text-white"
                                        />
                                      </div>
                                      <div className="grid grid-cols-2 gap-1.5">
                                        <select
                                          value={newVipUserPlan}
                                          onChange={(e) => setNewVipUserPlan(e.target.value as any)}
                                          className="bg-[#0b0b0e] border border-[#382f1b] rounded px-2 py-1 text-[10px] text-white"
                                        >
                                          <option value="7_DAYS">Pass 7 Jours</option>
                                          <option value="30_DAYS">Pass 30 Jours</option>
                                          <option value="90_DAYS">Pass 90 Jours</option>
                                          <option value="CUSTOM">Durée personnalisée</option>
                                        </select>
                                        <input
                                          type="text"
                                          placeholder="Code VIP (auto si vide)"
                                          value={newVipUserCode}
                                          onChange={(e) => setNewVipUserCode(e.target.value)}
                                          className="bg-[#0b0b0e] border border-[#382f1b] rounded px-2 py-1 text-[10px] text-white font-mono"
                                        />
                                      </div>
                                      {newVipUserPlan === 'CUSTOM' && (
                                        <input
                                          type="number"
                                          min="1"
                                          max="3650"
                                          placeholder="Nombre de jours"
                                          value={newVipUserCustomDays}
                                          onChange={(e) => setNewVipUserCustomDays(e.target.value)}
                                          className="w-full bg-[#0b0b0e] border border-[#382f1b] rounded px-2 py-1 text-[10px] text-white font-mono"
                                        />
                                      )}
                                      <button
                                        type="submit"
                                        className="w-full py-1.5 rounded bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-black text-[10px]"
                                      >
                                        + Créer &amp; Activer le Pass VIP
                                      </button>
                                    </form>

                                    {adminVipUsers.length === 0 ? (
                                      <div className="text-[10px] text-gray-500">
                                        Aucun membre VIP manuel enregistré. Utilisez le formulaire ci-dessus ou approuvez un paiement.
                                      </div>
                                    ) : (
                                      <div className="space-y-1.5">
                                        {adminVipUsers.slice(0, 12).map((u) => (
                                          <div key={u.id} className="p-2 bg-[#15151d] border border-[#2c2516] rounded text-[10px] space-y-1">
                                            <div className="flex items-center justify-between font-bold text-white">
                                              <span>{u.name} • {u.phone}</span>
                                              <span className={u.status === 'ACTIVE' ? 'text-[#10b981]' : 'text-red-400'}>{u.status}</span>
                                            </div>
                                            <div className="flex items-center justify-between text-[9px] text-gray-300">
                                              <span>
                                                Code : <strong className="font-mono text-[#f5d77f]">{u.code}</strong> ({u.durationDays}j)
                                              </span>
                                              <button
                                                type="button"
                                                onClick={() => {
                                                  navigator.clipboard?.writeText(u.code);
                                                  setCopiedVipCode(u.code);
                                                  window.setTimeout(() => setCopiedVipCode(null), 1500);
                                                }}
                                                className="px-1.5 py-0.5 rounded bg-[#221c0e] text-[#f5d77f] border border-[#d4af37]/30"
                                              >
                                                {copiedVipCode === u.code ? 'Copié ✓' : 'Copier'}
                                              </button>
                                            </div>
                                            <div className="flex flex-wrap gap-1 pt-0.5">
                                              <button
                                                type="button"
                                                onClick={() =>
                                                  handleAdminUpdateVipUser(u.id, {
                                                    status: u.status === 'ACTIVE' ? 'SUSPENDED' : 'ACTIVE'
                                                  })
                                                }
                                                className="px-2 py-0.5 rounded bg-[#221c0e] text-[#f5d77f] border border-[#d4af37]/40 font-bold"
                                              >
                                                {u.status === 'ACTIVE' ? 'Suspendre' : 'Réactiver'}
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleAdminUpdateVipUser(u.id, { extendDays: 30 })}
                                                className="px-2 py-0.5 rounded bg-[#10b981]/20 text-[#10b981] border border-[#10b981]/40 font-bold"
                                              >
                                                +30 jours
                                              </button>
                                              <button
                                                type="button"
                                                onClick={() => handleAdminDeleteVipUser(u.id)}
                                                className="px-2 py-0.5 rounded bg-red-900/30 text-red-300 border border-red-500/40 font-bold"
                                              >
                                                Suppr.
                                              </button>
                                            </div>
                                          </div>
                                        ))}
                                      </div>
                                    )}
                                  </div>
                                </div>
                              )}
                              {vipSuccessNotice && (
                                <div className="p-2 bg-[#122e1b] border border-[#10b981]/40 rounded-lg text-[10px] text-[#34d399] font-medium">
                                  {vipSuccessNotice}
                                </div>
                              )}
                              <button
                                onClick={() => {
                                  ownerAuthBaseRef.current = null;
                                  setIsVip(false);
                                  setActiveVipCode(null);
                                  setIsOwnerAdmin(false);
                                  setOwnerToken(null);
                                  setServerCoupons(null);
                                  setAdminSubscriptions([]);
                                  setAdminVipUsers([]);
                                  setAdminActionMessage(null);
                                  setVipSuccessNotice(null);
                                  try {
                                    localStorage.removeItem('drabo73_is_vip');
                                    localStorage.removeItem('drabo73_vip_code');
                                    localStorage.removeItem('drabo73_owner_admin');
                                    localStorage.removeItem('drabo73_owner_token');
                                  } catch {}
                                }}
                                className="w-full bg-[#201d16] text-gray-300 text-[10px] font-semibold py-1.5 rounded-lg border border-[#382f1b]"
                              >
                                {isOwnerAdmin ? 'Fermer la session Propriétaire' : 'Réinitialiser l\'accès VIP'}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    )}

                    {/* 8. PARAMÈTRES (Entièrement modifiables & persistés + Diagnostic 6 Endpoints) */}
                    {phoneScreen === 'settings' && (
                      <div className="p-3.5 space-y-3">
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3">
                          <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider mb-1">
                            Paramètres &amp; Configuration
                          </h3>
                          <p className="text-[10px] text-gray-300">
                            Modifiez vos préférences serveur, bankroll, actualisation et testez les 6 endpoints.
                          </p>
                        </div>

                        {settingsSavedMessage && (
                          <div className="p-2 bg-[#122e1b] border border-[#10b981]/40 rounded-lg text-[10px] text-[#34d399] font-semibold">
                            ✓ {settingsSavedMessage}
                          </div>
                        )}

                        {/* Configuration Serveur Cible */}
                        <div className="bg-[#17171e] border border-[#2f2716] p-3 rounded-xl space-y-2 text-xs">
                          <div className="font-bold text-white flex items-center justify-between">
                            <span>Source API &amp; Serveur</span>
                            <span className={`text-[9px] px-2 py-0.5 rounded font-bold ${
                              renderDirectStatus?.ok ? 'bg-[#10b981]/20 text-[#10b981]' : 'bg-amber-900/30 text-amber-300'
                            }`}>
                              {renderDirectStatus?.ok ? `HTTP ${renderDirectStatus.httpStatus}` : 'VÉRIF.'}
                            </span>
                          </div>

                          {!IS_HOSTED_ON_RENDER && (
                            <div className="grid grid-cols-2 gap-1.5 text-[10px]">
                              <button
                                type="button"
                                onClick={() =>
                                  switchApiTarget('render', undefined, 'Serveur cible réglé sur Render Production.')
                                }
                                className={`py-1.5 px-2 rounded-lg font-bold border ${
                                  apiTarget === 'render'
                                    ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                    : 'bg-[#101015] text-gray-300 border-[#2b2719]'
                                }`}
                              >
                                Render Production
                              </button>
                              <button
                                type="button"
                                onClick={() =>
                                  switchApiTarget('local', undefined, 'Serveur cible réglé sur Dev Local (/api).')
                                }
                                className={`py-1.5 px-2 rounded-lg font-bold border ${
                                  apiTarget === 'local'
                                    ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                                    : 'bg-[#101015] text-gray-300 border-[#2b2719]'
                                }`}
                              >
                                Dev Local (/api)
                              </button>
                            </div>
                          )}

                          <div className="space-y-1">
                            <label className="text-[10px] text-gray-400 block">URL Serveur Render HTTPS :</label>
                            <div className="flex gap-1.5">
                              <input
                                type="url"
                                value={renderUrlInput}
                                onChange={(e) => setRenderUrlInput(e.target.value)}
                                className="flex-1 bg-[#0b0b0e] border border-[#2b2719] rounded px-2 py-1 text-[10px] font-mono text-white focus:outline-none focus:border-[#d4af37]"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  const cleaned = sanitizeServerUrl(renderUrlInput);
                                  switchApiTarget('render', cleaned, `Serveur Render basculé et enregistré : ${cleaned}`);
                                }}
                                className="px-2 py-1 rounded bg-[#d4af37] text-black font-bold text-[10px] shrink-0"
                              >
                                Appliquer
                              </button>
                            </div>
                            {activeRenderUrl !== RENDER_BASE_URL && (
                              <button
                                type="button"
                                onClick={() => {
                                  switchApiTarget('render', RENDER_BASE_URL, 'URL officielle Render restaurée.');
                                }}
                                className="text-[9px] text-[#f5d77f] underline"
                              >
                                Réinitialiser l&apos;URL officielle ({RENDER_BASE_URL})
                              </button>
                            )}
                          </div>

                          <div className="space-y-1 text-[10px] font-mono pt-1">
                            {endpointDiagnostics.map((ep) => (
                              <div key={ep.endpoint} className="flex items-center justify-between bg-[#101015] px-2 py-1 rounded">
                                <span className="text-gray-300 truncate">{ep.endpoint}</span>
                                <span className={ep.ok ? 'text-[#10b981] font-bold' : 'text-red-400 font-bold'}>
                                  {ep.status || 'ERR'}
                                </span>
                              </div>
                            ))}
                          </div>

                          <button
                            type="button"
                            onClick={() => runFiveEndpointDiagnostics(undefined, undefined, true)}
                            disabled={isCheckingServer}
                            className="w-full py-1.5 bg-[#252013] text-[#f5d77f] text-[11px] font-bold rounded-lg border border-[#d4af37]/40 hover:bg-[#342b17]"
                          >
                            {isCheckingServer ? 'Diagnostic en cours...' : 'Tester les 6 Endpoints Serveur'}
                          </button>
                        </div>

                        {/* Préférences Bankroll & Affichage */}
                        <div className="bg-[#17171e] border border-[#2f2716] p-3 rounded-xl space-y-2.5 text-xs">
                          <div className="font-bold text-[#f5d77f] text-[11px]">Préférences Bankroll &amp; Matchs</div>

                          <div className="grid grid-cols-2 gap-2 text-[10px]">
                            <div>
                              <label className="text-gray-400 block mb-1">Mise par défaut</label>
                              <input
                                type="number"
                                min="1"
                                step="5"
                                value={defaultStake}
                                onChange={(e) => {
                                  const v = Math.max(1, Number(e.target.value) || 1);
                                  setDefaultStake(v);
                                  setSettingsSavedMessage('Mise par défaut mise à jour.');
                                }}
                                className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded px-2 py-1 text-white font-mono"
                              />
                            </div>
                            <div>
                              <label className="text-gray-400 block mb-1">Devise d&apos;affichage</label>
                              <select
                                value={currencyUnit}
                                onChange={(e) => {
                                  setCurrencyUnit(e.target.value === 'FCFA' ? 'FCFA' : '€');
                                  setSettingsSavedMessage('Devise mise à jour.');
                                }}
                                className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded px-2 py-1 text-white"
                              >
                                <option value="FCFA">Franc CFA (FCFA)</option>
                                <option value="€">Euro (€)</option>
                              </select>
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 text-[10px]">
                            <div>
                              <label className="text-gray-400 block mb-1">Filtre matchs initial</label>
                              <select
                                value={matchStatusFilter}
                                onChange={(e) => {
                                  setMatchStatusFilter(e.target.value as any);
                                  setSettingsSavedMessage('Filtre initial sauvegardé.');
                                }}
                                className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded px-2 py-1 text-white"
                              >
                                <option value="ALL">Tous les matchs</option>
                                <option value="LIVE">En direct</option>
                                <option value="UPCOMING">À venir</option>
                                <option value="FINISHED">Terminés</option>
                              </select>
                            </div>
                            <div>
                              <label className="text-gray-400 block mb-1">Auto-actualisation (3 min)</label>
                              <button
                                type="button"
                                onClick={() => {
                                  setAutoRefreshEnabled((v) => !v);
                                  setSettingsSavedMessage('Préférence d\'actualisation enregistrée.');
                                }}
                                className={`w-full py-1 px-2 rounded font-bold border ${
                                  autoRefreshEnabled
                                    ? 'bg-[#10b981]/20 text-[#10b981] border-[#10b981]/50'
                                    : 'bg-[#0b0b0e] text-gray-300 border-[#2b2719]'
                                }`}
                              >
                                {autoRefreshEnabled ? 'Activée ✓' : 'Manuelle'}
                              </button>
                            </div>
                          </div>

                          <div className="flex gap-1.5 pt-1 text-[10px]">
                            <button
                              type="button"
                              onClick={() => {
                                clearAnalysisCache();
                                setSettingsSavedMessage('Cache local vidé et synchronisation relancée.');
                                void fetchMatchesAndAnalyses(undefined, true);
                              }}
                              className="flex-1 py-1.5 rounded-lg bg-[#201d16] text-[#f5d77f] border border-[#d4af37]/40 font-bold"
                            >
                              Vider le cache &amp; Sync
                            </button>
                            <button
                              type="button"
                              onClick={() => {
                                setApiTarget(DEFAULT_APP_SETTINGS.apiTarget);
                                setCustomRenderUrl(RENDER_BASE_URL);
                                setRenderUrlInput(RENDER_BASE_URL);
                                setInitialBankroll(DEFAULT_APP_SETTINGS.initialBankroll);
                                setCapitalInput(String(DEFAULT_APP_SETTINGS.initialBankroll));
                                setDefaultStake(DEFAULT_APP_SETTINGS.defaultStake);
                                setCurrencyUnit(DEFAULT_APP_SETTINGS.currency);
                                setMatchStatusFilter(DEFAULT_APP_SETTINGS.defaultMatchFilter);
                                setAutoRefreshEnabled(DEFAULT_APP_SETTINGS.autoRefreshEnabled);
                                setSettingsSavedMessage('Paramètres par défaut restaurés.');
                              }}
                              className="flex-1 py-1.5 rounded-lg bg-[#121218] text-gray-300 border border-[#2b2719] font-bold"
                            >
                              Réinitialiser
                            </button>
                          </div>
                        </div>

                        {/* Raccourci Admin Propriétaire */}
                        <div className="bg-[#1b160b] border border-[#d4af37]/40 p-3 rounded-xl flex items-center justify-between gap-2 text-xs">
                          <div>
                            <div className="font-bold text-[#f5d77f]">👑 Espace Admin Propriétaire</div>
                            <div className="text-[10px] text-gray-300">
                              {isOwnerAdmin ? 'Session vérifiée • DRABO ARON / ARON73' : 'DRABO ARON / ARON73 • Connexion sécurisée requise'}
                            </div>
                          </div>
                          <button
                            type="button"
                            onClick={() => navigateToPhoneScreen('vip')}
                            className="px-2.5 py-1.5 bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-black rounded-lg text-[10px] shrink-0"
                          >
                            {isOwnerAdmin ? 'Ouvrir Admin →' : 'Connexion →'}
                          </button>
                        </div>

                        {/* Informations Application */}
                        <div className="bg-[#17171e] border border-[#2f2716] p-3 rounded-xl space-y-1.5 text-xs text-gray-300">
                          <div className="flex justify-between">
                            <span className="text-gray-400">Application :</span>
                            <span className="text-white font-bold">DRABO73 VIP PRONOS</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-400">Version :</span>
                            <span className="text-white">4.0.7 VIP (Laboratoire VIP V2.2 • Dixon-Coles Unifié • PASSER)</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-400">Package Android :</span>
                            <span className="text-[#f5d77f] font-mono">com.drabo73.vip.pronos</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-400">Compatibilité :</span>
                            <span className="text-white">Android 12, 13, 14+ (API 24–34)</span>
                          </div>
                          <div className="flex justify-between">
                            <span className="text-gray-400">Slogan officiel :</span>
                            <span className="text-[#f5d77f] font-semibold">« LA CONFIANCE RESTE »</span>
                          </div>
                        </div>
                      </div>
                    )}

                    {/* 9. SUPPORT & ASSISTANCE */}
                    {phoneScreen === 'support' && (
                      <div className="p-3.5 space-y-3.5">
                        <div className="bg-[#17171e] border border-[#2f2716] rounded-xl p-3.5">
                          <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider mb-1">
                            Assistance Directe DRABO73
                          </h3>
                          <p className="text-[10px] text-gray-300">
                            Rejoignez la communauté VIP ou contactez le service client (+226 67 19 47 68) pour vos activations.
                          </p>
                        </div>

                        <div className="space-y-2">
                          <a
                            href={WHATSAPP_GROUP_URL}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="flex items-center justify-center gap-2 w-full bg-gradient-to-r from-[#1d170b] via-[#121218] to-[#1d170b] border border-[#d4af37] text-[#f5d77f] hover:from-[#d4af37] hover:to-[#aa820a] hover:text-black font-black text-xs p-3 rounded-xl text-center shadow-md transition-all group"
                          >
                            <WhatsAppIcon className="w-4 h-4 shrink-0 text-[#25D366] group-hover:text-black transition-colors" />
                            <span>REJOINDRE NOTRE GROUPE WHATSAPP</span>
                          </a>

                          <a
                            href="https://t.me/drabo73_vip"
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-bold text-xs p-3 rounded-xl text-center shadow-md hover:brightness-110"
                          >
                            📱 Canal Telegram VIP Officiel
                          </a>

                          <a
                            href={`https://wa.me/${OWNER_WALLET_PHONE}?text=Bonjour%20Drabo73,%20je%20souhaite%20activer%20mon%20acc%C3%A8s%20VIP`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="block bg-[#17171e] border border-[#3a311b] text-[#f5d77f] font-bold text-xs p-3 rounded-xl text-center hover:bg-[#201d16]"
                          >
                            💬 Concierge WhatsApp Privé (+226 67 19 47 68)
                          </a>
                        </div>

                        {/* Charte de Jeu Responsable */}
                        <div className="bg-[#15151c] border border-[#252015] rounded-xl p-3 text-[10px] text-gray-400 space-y-1">
                          <div className="text-white font-bold flex items-center gap-1.5">
                            <AlertTriangle className="w-3.5 h-3.5 text-[#f5d77f]" />
                            <span>Charte du Parieur Responsable</span>
                          </div>
                          <p>• Interdit aux mineurs (-18 ans).</p>
                          <p>• Ne misez que ce que vous pouvez vous permettre de perdre.</p>
                          <p>• Aucun résultat n'est garanti à 100%.</p>
                          <div className="text-center text-[#d4af37] font-serif italic pt-2">
                            « LA CONFIANCE RESTE »
                          </div>
                        </div>
                      </div>
                    )}

                    {phoneScreen === 'lab' && (
                      <div className="space-y-2">
                        {(() => {
                          const pool = matches.length > 0 ? matches : historyMatches;
                          const active = selectedAnalysisMatchId
                            ? pool.find((m) => m.id === selectedAnalysisMatchId) || null
                            : null;
                          return (
                            <button
                              type="button"
                              onClick={() => {
                                setTeamIntelSeed(
                                  active
                                    ? {
                                        matchId: active.id,
                                        homeTeam: { id: active.homeTeam?.id ?? null, name: active.homeTeam?.name || '' },
                                        awayTeam: { id: active.awayTeam?.id ?? null, name: active.awayTeam?.name || '' },
                                        competitionCode: active.competition?.code || null,
                                      }
                                    : null,
                                );
                                setActiveWorkspaceTab('team_intel');
                              }}
                              className="w-full py-1.5 px-3 rounded-xl bg-[#18160f] border border-[#d4af37]/40 text-[#f5d77f] text-[10px] font-bold flex items-center justify-center gap-1.5 hover:bg-[#231f13] transition"
                            >
                              <Users className="w-3.5 h-3.5" />
                              <span>Ouvrir dans Renseignements Équipes</span>
                            </button>
                          );
                        })()}
                        <Suspense fallback={<LazyPanelFallback label="Laboratoire VIP 7 moteurs" />}>
                          <LaboratoireVipPanel
                            apiBaseUrl={effectiveBaseUrl}
                            selectableMatches={matches.length > 0 ? matches : historyMatches}
                            initialMatchId={selectedAnalysisMatchId}
                            targetLabel={IS_HOSTED_ON_RENDER || effectiveTarget === 'render' ? 'RENDER V4' : 'LOCAL /api'}
                          />
                        </Suspense>
                      </div>
                    )}
                  </div>

                  {/* Barre de navigation inférieure : Accueil, Football, Analyses, VIP, Combinés */}
                  <div className="bg-[#121217] border-t border-[#242116] grid grid-cols-5 py-1.5 px-1 text-[9px] shrink-0 select-none">
                    <button
                      type="button"
                      onClick={() => navigateToPhoneScreen('home')}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-[44px] transition-all ${
                        phoneScreen === 'home' ? 'text-[#f5d77f] font-bold' : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <Home className="w-4 h-4" />
                      <span>Accueil</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToPhoneScreen('matches')}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-[44px] transition-all ${
                        phoneScreen === 'matches' ? 'text-[#f5d77f] font-bold' : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <Trophy className="w-4 h-4" />
                      <span>Football</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToPhoneScreen('analyses')}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-[44px] transition-all ${
                        phoneScreen === 'analyses' ? 'text-[#f5d77f] font-bold' : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <BarChart3 className="w-4 h-4" />
                      <span>Analyses</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToPhoneScreen('vip')}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-[44px] transition-all ${
                        phoneScreen === 'vip' ? 'text-[#f5d77f] font-bold' : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <Crown className="w-4 h-4" />
                      <span>VIP</span>
                    </button>

                    <button
                      type="button"
                      onClick={() => navigateToPhoneScreen('pronos')}
                      className={`flex flex-col items-center justify-center gap-0.5 py-1 min-h-[44px] transition-all ${
                        phoneScreen === 'pronos' ? 'text-[#f5d77f] font-bold' : 'text-gray-400 hover:text-gray-200'
                      }`}
                    >
                      <ShieldCheck className="w-4 h-4" />
                      <span>Combinés</span>
                    </button>
                  </div>

                  <div className="py-1 flex justify-center bg-[#121217]">
                    <div className="w-24 h-1 bg-gray-500 rounded-full" />
                  </div>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ONGLET 2 : DIAGNOSTIC SERVEUR RENDER (5 ENDPOINTS) ================= */}
        {activeWorkspaceTab === 'render_diagnostic' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-[#121217] border border-[#2d2719] rounded-2xl p-6 shadow-xl">
              <div className="flex flex-wrap items-center justify-between gap-3 mb-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#d4af37] to-[#f5d77f] flex items-center justify-center text-black font-black">
                    <Server className="w-5 h-5" />
                  </div>
                  <div>
                    <h3 className="text-base font-black text-white">
                      Diagnostic Réel des 6 Endpoints Render
                    </h3>
                    <p className="text-xs text-[#d4af37]">
                      Vérification HTTP en direct de drabo73-we6c.onrender.com
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    onClick={() => runFiveEndpointDiagnostics('render')}
                    disabled={isCheckingServer}
                    className="flex items-center gap-1.5 px-4 py-2 bg-[#d4af37] text-black font-bold text-xs rounded-xl hover:brightness-110 shadow-md"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCheckingServer ? 'animate-spin' : ''}`} />
                    <span>Tester Render (6 routes)</span>
                  </button>
                  {!IS_HOSTED_ON_RENDER && (
                    <button
                      onClick={() => runFiveEndpointDiagnostics('local')}
                      disabled={isCheckingServer}
                      className="flex items-center gap-1.5 px-3 py-2 bg-[#1c1c24] text-[#f5d77f] border border-[#d4af37]/40 font-bold text-xs rounded-xl hover:bg-[#252532]"
                    >
                      <span>Tester Local</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Tableau de bord de statut réel */}
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3 mb-6">
                <div className="bg-[#0b0b0e] border border-[#242016] p-4 rounded-xl">
                  <div className="text-xs text-gray-400 mb-1">
                    Cible testée ({renderDirectStatus?.target === 'local' ? 'LOCAL' : 'RENDER'})
                  </div>
                  {(() => {
                    if (!renderDirectStatus) {
                      return <div className="text-sm font-bold text-[#f5d77f]">Vérification...</div>;
                    }
                    const dataAgeMs = lastMatchesFetchAtRef.current > 0 ? Date.now() - lastMatchesFetchAtRef.current : 0;
                    const isDataStale = lastDataOrigin === 'stale' || (lastMatchesFetchAtRef.current > 0 && dataAgeMs > 30 * 60 * 1000);
                    if (renderDirectStatus.state === 'NETWORK_ERROR' || renderDirectStatus.httpStatus === 0) {
                      return (
                        <div className="text-sm font-bold flex items-center gap-1.5 text-red-400">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                          ERREUR RÉSEAU (HTTP 0)
                        </div>
                      );
                    }
                    if (!renderDirectStatus.ok) {
                      return (
                        <div className="text-sm font-bold flex items-center gap-1.5 text-red-400">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500" />
                          Clé API / Flux en erreur (HTTP {renderDirectStatus.httpStatus})
                        </div>
                      );
                    }
                    if (isDataStale || renderDirectStatus.state === 'STALE_DATA') {
                      return (
                        <div className="text-sm font-bold flex items-center gap-1.5 text-amber-300">
                          <span className="w-2.5 h-2.5 rounded-full bg-amber-400" />
                          DONNÉES PÉRIMÉES (HTTP {renderDirectStatus.httpStatus})
                        </div>
                      );
                    }
                    if (lastDataOrigin === 'cache' || renderDirectStatus.state === 'CACHE_LOCAL') {
                      return (
                        <div className="text-sm font-bold flex items-center gap-1.5 text-sky-300">
                          <span className="w-2.5 h-2.5 rounded-full bg-sky-400" />
                          CACHE LOCAL (HTTP {renderDirectStatus.httpStatus})
                        </div>
                      );
                    }
                    return (
                      <div className="text-sm font-bold flex items-center gap-1.5 text-[#10b981]">
                        <span className="w-2.5 h-2.5 rounded-full bg-[#10b981]" />
                        SERVEUR LIVE (HTTP {renderDirectStatus.httpStatus})
                      </div>
                    );
                  })()}
                  <div className="text-[11px] text-gray-500 font-mono mt-1 truncate">
                    {renderDirectStatus?.url || 'https://drabo73-we6c.onrender.com'}
                  </div>
                </div>

                <div className="bg-[#0b0b0e] border border-[#242016] p-4 rounded-xl">
                  <div className="text-xs text-gray-400 mb-1">Latence /api/status</div>
                  <div className="text-sm font-bold text-[#f5d77f] font-mono">
                    {pingLatencyMs !== null ? `${pingLatencyMs} ms` : '—'}
                  </div>
                  <div className="text-[11px] text-gray-500 mt-1">Mesure réelle du dernier test</div>
                </div>

                <div className="bg-[#0b0b0e] border border-[#242016] p-4 rounded-xl">
                  <div className="text-xs text-gray-400 mb-1">Clé FOOTBALL_DATA_API_KEY</div>
                  {(() => {
                    const hasKey = Boolean(serverStatus?.footballTokenConfigured || serverStatus?.footballData?.hasKey);
                    const fb = serverStatus?.footballData;
                    const isRejected =
                      hasKey &&
                      fb &&
                      fb.connected === false &&
                      (fb.error === 'INVALID_API_KEY' || fb.httpStatus === 400 || fb.httpStatus === 401 || fb.httpStatus === 403);
                    const label = !serverStatus
                      ? '—'
                      : !hasKey
                      ? 'Absente sur cette cible'
                      : isRejected
                      ? `Rejetée (HTTP ${fb.httpStatus || 400})`
                      : fb?.connected
                      ? 'Valide et connectée (Serveur)'
                      : 'Configurée (non connectée)';
                    const colorClass = !serverStatus || !hasKey
                      ? 'text-red-400'
                      : isRejected
                      ? 'text-red-400'
                      : fb?.connected
                      ? 'text-[#10b981]'
                      : 'text-amber-300';
                    return (
                      <>
                        <div className={`text-sm font-bold ${colorClass}`}>{label}</div>
                        <div className="text-[11px] text-gray-500 mt-1">
                          {isRejected
                            ? 'Remplacez FOOTBALL_DATA_API_KEY dans Render → Environment (32 hex sans espaces)'
                            : !hasKey && renderDirectStatus?.target === 'local'
                              ? 'Local sans clé — basculez sur Render pour le flux réel'
                              : 'Strictement côté serveur'}
                        </div>
                      </>
                    );
                  })()}
                </div>

                <div className="bg-[#0b0b0e] border border-[#242016] p-4 rounded-xl">
                  <div className="text-xs text-gray-400 mb-1">API_FOOTBALL_KEY (Corners VIP / BF1)</div>
                  {(() => {
                    const af = serverStatus?.apiFootball;
                    const hasKey = Boolean(af?.configured ?? serverStatus?.apiFootballConfigured);
                    const errCode = af?.lastErrorCode || af?.errorCode || serverStatus?.apiFootballLastErrorCode;
                    const isConnected = af?.connected === true && !errCode;
                    const label = !serverStatus
                      ? '—'
                      : !hasKey
                        ? 'Absente sur cette cible'
                        : errCode === 'ACCOUNT_SUSPENDED'
                          ? 'Compte suspendu'
                          : errCode
                            ? `Erreur (${errCode})`
                            : isConnected
                              ? 'Valide et connectée'
                              : 'Configurée (non testée)';
                    const colorClass = !serverStatus
                      ? 'text-gray-400'
                      : isConnected
                        ? 'text-[#10b981]'
                        : !hasKey || errCode
                          ? 'text-red-400'
                          : 'text-amber-300';
                    return (
                      <>
                        <div className={`text-sm font-bold ${colorClass}`}>{label}</div>
                        <div className="text-[11px] text-gray-500 mt-1">
                          {errCode === 'ACCOUNT_SUSPENDED'
                            ? 'Réactivez sur dashboard.api-football.com'
                            : 'Zéro donnée corners inventée'}
                        </div>
                      </>
                    );
                  })()}
                </div>
              </div>

              {/* Résultats des endpoints exigés */}
              <div className="space-y-2 mb-6">
                <div className="text-xs font-bold text-[#f5d77f] uppercase tracking-wider">
                  État réel des endpoints obligatoires (football-data.org V4 &amp; API-Football V3) :
                </div>
                {endpointDiagnostics.map((ep) => (
                  <div
                    key={ep.endpoint}
                    className={`p-3 rounded-xl border flex flex-wrap items-center justify-between gap-2 text-xs ${
                      ep.ok ? 'bg-[#102d1a]/50 border-[#10b981]/50' : 'bg-[#291717]/60 border-red-500/40'
                    }`}
                  >
                    <div className="font-mono font-bold text-white">{ep.endpoint}</div>
                    <div className="flex items-center gap-3">
                      <span className="text-[11px] text-gray-300">{ep.message}</span>
                      <span className="text-[10px] font-mono text-gray-400">{ep.latencyMs} ms</span>
                      <span className={`px-2 py-0.5 rounded font-bold text-[10px] ${
                        ep.ok ? 'bg-[#10b981]/20 text-[#10b981]' : 'bg-red-500/20 text-red-300'
                      }`}>
                        {ep.ok ? 'OK' : `HTTP ${ep.status || 'ERR'}`}
                      </span>
                    </div>
                  </div>
                ))}
              </div>

              {/* Explication technique de la clé FOOTBALL_DATA_API_KEY */}
              <div className="bg-[#181824] border border-[#2e2a3d] p-4 rounded-xl text-xs text-gray-300 space-y-2 mb-6">
                <div className="font-bold text-white flex items-center gap-2">
                  <ShieldCheck className="w-4 h-4 text-[#10b981]" />
                  <span>Sécurisation de la variable FOOTBALL_DATA_API_KEY</span>
                </div>
                <p>
                  • La clé <strong className="text-white">football-data.org v4</strong> est lue côté serveur exclusivement via <code className="text-[#f5d77f]">process.env.FOOTBALL_DATA_API_KEY</code> et envoyée avec l'en-tête <code className="text-[#f5d77f]">X-Auth-Token</code>.
                </p>
                <p>
                  • Elle n'est <strong className="text-[#10b981]">JAMAIS exposée</strong> dans le frontend React, sur GitHub ni dans l'APK Android.
                </p>
              </div>

              {/* Résultat brut du test /api/status */}
              {serverStatus && (
                <div className="bg-[#07070a] border border-[#242116] rounded-xl p-4 font-mono text-xs text-gray-300">
                  <div className="text-gray-500 mb-2">// Réponse brute de /api/status :</div>
                  <pre className="whitespace-pre overflow-x-auto text-[#f5d77f]">
                    {JSON.stringify(serverStatus, null, 2)}
                  </pre>
                </div>
              )}
            </div>
          </div>
        )}

        {/* ================= ONGLET 3 : EXPLORATEUR DE CODE ANDROID ================= */}
        {activeWorkspaceTab === 'code' && (
          <div className="bg-[#101015] border border-[#2b2518] rounded-2xl overflow-hidden shadow-2xl flex flex-col h-[750px]">
            <div className="bg-[#15151c] border-b border-[#2b2518] px-4 py-3 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-3">
                <FolderArchive className="w-5 h-5 text-[#f5d77f]" />
                <div>
                  <h3 className="text-sm font-bold text-white flex items-center gap-2">
                    Projet Android Studio : <span className="text-[#f5d77f]">DRABO73_VIP_PRONOS</span>
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    64 fichiers (63 Android Studio + Workflow APK GitHub Actions • incl. MatchAnalysis.kt) • Package com.drabo73.vip.pronos • Kotlin &amp; XML
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleCopyCode}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#202029] hover:bg-[#2b2b38] text-xs text-gray-200 border border-[#3b3525]"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-[#10b981]" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copiedCode ? 'Copié !' : 'Copier'}</span>
                </button>

                <button
                  onClick={handleDownloadZip}
                  className="flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#aa820a] hover:brightness-110 text-xs font-bold text-black shadow-md"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Télécharger DRABO73.zip</span>
                </button>
              </div>
            </div>

            <div className="flex-1 grid grid-cols-1 md:grid-cols-12 overflow-hidden">
              <div className="md:col-span-4 border-r border-[#262115] bg-[#0c0c10] flex flex-col overflow-hidden">
                <div className="p-3 border-b border-[#262115]">
                  <input
                    type="text"
                    value={searchFilter}
                    onChange={e => setSearchFilter(e.target.value)}
                    placeholder="Filtrer les fichiers..."
                    className="w-full bg-[#15151c] border border-[#2b2518] rounded-lg px-3 py-1.5 text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#d4af37]"
                  />
                </div>

                <div className="flex-1 overflow-y-auto p-2 space-y-1">
                  {fileList.map(file => {
                    const isSelected = file.path === selectedFilePath;
                    const isKotlin = file.path.endsWith('.kt');
                    const isXml = file.path.endsWith('.xml');
                    const isGradle = file.path.includes('gradle');

                    return (
                      <button
                        key={file.path}
                        onClick={() => setSelectedFilePath(file.path)}
                        className={`w-full text-left px-2.5 py-1.5 rounded-lg text-xs font-mono flex items-center justify-between transition-all ${
                          isSelected
                            ? 'bg-[#282213] text-[#f5d77f] font-semibold border border-[#d4af37]/40'
                            : 'text-gray-300 hover:bg-[#15151c] hover:text-white'
                        }`}
                      >
                        <div className="truncate flex items-center gap-2">
                          <span className={`text-[10px] px-1 py-0.2 rounded font-sans font-bold ${
                            isKotlin ? 'bg-purple-900/40 text-purple-300' : isXml ? 'bg-amber-900/40 text-amber-300' : isGradle ? 'bg-blue-900/40 text-blue-300' : 'bg-gray-800 text-gray-300'
                          }`}>
                            {isKotlin ? 'KT' : isXml ? 'XML' : isGradle ? 'GRADLE' : 'CFG'}
                          </span>
                          <span className="truncate">{file.path}</span>
                        </div>
                        <ChevronRight className="w-3.5 h-3.5 text-gray-500 shrink-0 ml-1" />
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="md:col-span-8 bg-[#09090c] flex flex-col overflow-hidden">
                <div className="px-4 py-2 border-b border-[#262115] bg-[#101015] flex items-center justify-between text-xs font-mono text-gray-400">
                  <span className="text-[#f5d77f] truncate">{selectedFile ? selectedFile.path : 'Chargement des sources Android...'}</span>
                  <span>{selectedFile ? `${selectedFile.content.split('\n').length} lignes` : '—'}</span>
                </div>

                <div className="flex-1 overflow-auto p-4 font-mono text-xs text-gray-200 leading-relaxed bg-[#07070a]">
                  <pre className="whitespace-pre">{selectedFile ? selectedFile.content : 'Chargement des fichiers sources Android V4.0.7...'}</pre>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ONGLET 4 : GITHUB & RENDER DEPLOYMENT ================= */}
        {activeWorkspaceTab === 'github_render' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-[#121217] border border-[#2d2719] rounded-2xl p-6 shadow-xl">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 mb-5 border-b border-[#252014] pb-4">
                <div>
                  <h3 className="text-base font-black text-white flex items-center gap-2">
                    <Activity className="w-5 h-5 text-[#f5d77f]" />
                    Audit Backend &amp; Synchronisation Render / GitHub
                  </h3>
                  <p className="text-xs text-gray-400 mt-1">
                    Dépôt GitHub : <strong className="text-[#f5d77f]">https://github.com/arondrabo5-arch/DRABO73</strong> (branche <code className="text-white">main</code>)
                  </p>
                </div>

                <button
                  onClick={handleDownloadBackendFixZip}
                  className="bg-gradient-to-r from-[#d4af37] to-[#aa820a] hover:brightness-110 text-black font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg flex items-center gap-2 shrink-0 self-start md:self-auto"
                >
                  <Download className="w-4 h-4" />
                  <span>Télécharger le Pack Backend (.ZIP)</span>
                </button>
              </div>

              {/* PANNEAU OFFICIEL GITHUB OAUTH 2.0 & SYNCHRONISATION RÉELLE */}
              <div className="mb-5">
                <Suspense fallback={<LazyPanelFallback label="Connexion GitHub OAuth" />}>
                  <GitHubConnectPanel onStatusChange={handleGithubStatusChange} />
                </Suspense>
              </div>

              {/* RAPPEL DE TRANSPARENCE TECHNIQUE */}
              <div className="bg-[#1c180e] border border-[#d4af37]/40 p-4 rounded-xl text-xs text-amber-200/90 space-y-1.5 mb-5">
                <div className="font-bold flex items-center gap-2 text-[#f5d77f]">
                  <CheckCircle2 className="w-4 h-4 text-[#10b981]" />
                  Synchronisation sécurisée vers arondrabo5-arch/DRABO73 (main)
                </div>
                <p className="text-[11px] leading-relaxed">
                  Utilisez le bouton <strong>« Connecter GitHub »</strong> ci-dessus pour autoriser directement votre compte <strong>@arondrabo5-arch</strong> via OAuth 2.0 (aucun mot de passe ni jeton demandé dans le chat), puis <strong>« Synchroniser avec GitHub »</strong> pour créer un vrai commit conservant tout l’historique et vérifier le SHA en ligne. Render redéploiera automatiquement la branche <code className="text-white">main</code>.
                </p>
              </div>

              {/* LES 7 POINTS DE CONTRÔLE VALIDÉS */}
              <div className="space-y-2.5 mb-6">
                <h4 className="text-xs font-bold text-[#f5d77f] uppercase tracking-wider">
                  Checklist de Vérification en Local :
                </h4>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-2 text-xs">
                  <div className="bg-[#0b0b0e] border border-[#242016] p-3 rounded-xl flex items-start gap-2.5">
                    <span className="text-xs bg-[#10b981]/20 text-[#10b981] font-bold px-1.5 py-0.5 rounded shrink-0">✓ POINT 1</span>
                    <div>
                      <div className="font-semibold text-white">Entrypoint server.js -&gt; server.ts</div>
                      <div className="text-[11px] text-gray-400"><code className="text-[#f5d77f]">"start": "node server.js"</code> lance directement <code className="text-gray-300">server.ts</code> sans casser les routes existantes.</div>
                    </div>
                  </div>

                  <div className="bg-[#0b0b0e] border border-[#242016] p-3 rounded-xl flex items-start gap-2.5">
                    <span className="text-xs bg-[#10b981]/20 text-[#10b981] font-bold px-1.5 py-0.5 rounded shrink-0">✓ POINT 2</span>
                    <div>
                      <div className="font-semibold text-white">Propriétaire DRABO ARON / ARON73 sécurisé</div>
                      <div className="text-[11px] text-gray-400"><code className="text-gray-300">ownerConfigured: true</code> dès que <code className="text-[#f5d77f]">OWNER_ACCESS_CODE</code> (ou code propriétaire initialisé) est valide + VIP ADMIN À VIE gratuit sans paiement.</div>
                    </div>
                  </div>

                  <div className="bg-[#0b0b0e] border border-[#242016] p-3 rounded-xl flex items-start gap-2.5">
                    <span className="text-xs bg-[#10b981]/20 text-[#10b981] font-bold px-1.5 py-0.5 rounded shrink-0">✓ POINT 3</span>
                    <div>
                      <div className="font-semibold text-white">Route "/" → Interface React</div>
                      <div className="text-[11px] text-gray-400">Fallback SPA vers <code className="text-gray-300">dist/index.html</code> et diagnostic sur <code className="text-gray-300">/api/health</code>.</div>
                    </div>
                  </div>

                  <div className="bg-[#0b0b0e] border border-[#242016] p-3 rounded-xl flex items-start gap-2.5">
                    <span className="text-xs bg-[#10b981]/20 text-[#10b981] font-bold px-1.5 py-0.5 rounded shrink-0">✓ POINT 4</span>
                    <div>
                      <div className="font-semibold text-white">football-data.org API v4</div>
                      <div className="text-[11px] text-gray-400"><code className="text-gray-300">process.env.FOOTBALL_DATA_API_KEY</code> via <code className="text-gray-300">services/footballService.ts</code>.</div>
                    </div>
                  </div>
                </div>

                <div className="bg-[#0b0b0e] border border-[#d4af37]/30 p-3 rounded-xl flex items-start gap-2.5">
                  <span className="text-xs bg-amber-500/20 text-[#f5d77f] font-bold px-1.5 py-0.5 rounded shrink-0">SYNC GIT</span>
                  <div>
                    <div className="font-semibold text-white">Synchronisation GitHub (branche main) &amp; Render</div>
                    <div className="text-[11px] text-gray-300">
                      Utilisez la synchronisation OAuth GitHub ci-dessus pour publier la version <strong className="text-white">V4.0.7</strong> sur <code className="text-white">arondrabo5-arch/DRABO73</code> (archive serveur héritée <code className="text-gray-400">DRABO73-SERVEUR-V4.0.1.zip</code> conservée ci-dessous).
                    </div>
                  </div>
                </div>
              </div>

              {/* TEST EN DIRECT SUR RENDER */}
              <div className="bg-[#0b0b0e] border border-[#242016] p-4 rounded-xl mb-6">
                <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 mb-3">
                  <div>
                    <h4 className="text-xs font-bold text-white flex items-center gap-2">
                      <Globe className="w-4 h-4 text-[#f5d77f]" />
                      Testeur en temps réel de votre serveur Render (6 endpoints)
                    </h4>
                    <p className="text-[11px] text-gray-400 font-mono mt-0.5">
                      URL : https://drabo73-we6c.onrender.com
                    </p>
                  </div>

                  <button
                    onClick={() => runFiveEndpointDiagnostics('render')}
                    disabled={isCheckingServer}
                    className="bg-[#211d13] border border-[#d4af37]/40 hover:bg-[#2e2717] text-[#f5d77f] text-xs font-semibold px-3 py-1.5 rounded-lg flex items-center gap-1.5 shrink-0"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${isCheckingServer ? 'animate-spin' : ''}`} />
                    <span>{isCheckingServer ? 'Vérification...' : 'Interroger Render maintenant'}</span>
                  </button>
                </div>

                {endpointDiagnostics.length > 0 && (
                  <div className="space-y-1.5">
                    {endpointDiagnostics.map((ep) => (
                      <div
                        key={ep.endpoint}
                        className={`p-2.5 rounded-lg text-xs font-mono border flex items-center justify-between gap-2 ${
                          ep.ok
                            ? 'bg-[#10b981]/10 border-[#10b981]/30 text-[#10b981]'
                            : ep.status === 404
                            ? 'bg-amber-900/20 border-amber-600/40 text-amber-200'
                            : 'bg-red-900/20 border-red-600/40 text-red-200'
                        }`}
                      >
                        <span className="font-bold">{ep.endpoint}</span>
                        <span className="text-[11px] truncate">{ep.message}</span>
                        <span className="shrink-0 font-bold">HTTP {ep.status || 'ERR'}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {/* MÉTHODE SIMPLE TÉLÉPHONE INFINIX + COMMANDES GIT PC */}
              <div className="space-y-4">
                <div className="bg-[#0e1410] border border-[#10b981]/30 p-4 rounded-xl text-xs space-y-2">
                  <div className="font-sans font-bold text-[#10b981]">
                    Méthode Simple sur Téléphone Infinix (Sans commandes) :
                  </div>
                  <ol className="list-decimal list-inside text-[11px] text-gray-200 space-y-1">
                    <li>Téléchargez <strong>DRABO73-SERVEUR-V4.0.1.zip</strong> puis décompressez-le dans votre gestionnaire de fichiers Infinix (activez <em>Afficher les fichiers cachés</em> pour voir le dossier <code className="text-white">.github/</code>).</li>
                    <li>Ouvrez <code className="text-[#f5d77f]">github.com/arondrabo5-arch/DRABO73</code> dans Chrome (mode bureau), cliquez sur <strong>Add file &gt; Upload files</strong> et sélectionnez les fichiers extraits (<code className="text-white">server.ts</code>, <code className="text-white">server.js</code>, <code className="text-white">package.json</code>, <code className="text-white">render.yaml</code>, <code className="text-white">.github/</code>, <code className="text-white">services/</code>, <code className="text-white">src/</code>).</li>
                    <li>Appuyez sur <strong>Commit changes</strong> (branche <code className="text-white">main</code>).</li>
                    <li>Ouvrez <code className="text-[#f5d77f]">dashboard.render.com</code> &gt; service <strong>drabo73-we6c</strong> &gt; <strong>Manual Deploy &gt; Clear build cache &amp; deploy</strong>.</li>
                  </ol>
                </div>

                <div className="bg-[#07070a] border border-[#242016] p-4 rounded-xl font-mono text-xs">
                  <div className="text-gray-400 mb-2 font-sans font-bold text-[11px] text-[#f5d77f]">
                    Alternative PC (Git) : Mettre à jour votre dépôt GitHub (Frontend + Backend)
                  </div>
                  <div className="text-[#f5d77f] space-y-1">
                    <div># Extrayez DRABO73-SERVEUR-V4.0.1.zip dans votre dépôt local DRABO73</div>
                    <div>git status</div>
                    <div>git add server.ts server.js services/ package.json render.yaml .node-version .github/ index.html vite.config.ts tsconfig.json src public .env.example README.md</div>
                    <div>git commit -m "feat(analyses): poisson model /api/analyses + DRABO ARON lifetime admin"</div>
                    <div>git push origin main</div>
                  </div>
                </div>

                <div className="bg-[#0b0b0e] border border-[#242016] p-4 rounded-xl text-xs space-y-2">
                  <div className="font-sans font-bold text-[#f5d77f]">
                    Étape 2 : Configuration Build &amp; Environment sur Render
                  </div>
                  <p className="text-gray-300 text-[11px]">
                    Dans votre tableau de bord <strong>Render.com &gt; Service drabo73-we6c &gt; Settings &amp; Environment</strong> :
                  </p>
                  <div className="p-2.5 bg-[#14141c] rounded-lg font-mono text-white text-[11px] space-y-1">
                    <div>Build Command : <span className="text-[#f5d77f]">npm install &amp;&amp; npm run build</span></div>
                    <div>Start Command : <span className="text-[#f5d77f]">npx tsx server.ts</span></div>
                    <div><span className="text-[#10b981]">FOOTBALL_DATA_API_KEY</span> = <span className="text-gray-400">&lt;votre_cle_football_data_org&gt;</span></div>
                    <div><span className="text-[#10b981]">OWNER_EMAIL</span> = <span className="text-gray-400">&lt;votre_email_proprietaire&gt;</span></div>
                    <div><span className="text-[#10b981]">OWNER_WALLET_PHONE</span> = <span className="text-gray-400">&lt;votre_numero_portefeuille&gt;</span></div>
                    <div><span className="text-[#10b981]">OWNER_ACCESS_CODE</span> = <span className="text-gray-400">&lt;votre_code_secret_proprietaire&gt;</span></div>
                    <div><span className="text-[#10b981]">OWNER_TOKEN_SECRET</span> = <span className="text-gray-400">&lt;secret_signature_token_proprietaire&gt;</span></div>
                    <div><span className="text-[#10b981]">DATA_DIR</span> = <span className="text-gray-400">./data</span></div>
                    <div><span className="text-[#10b981]">SESSION_SECRET</span> = <span className="text-gray-400">&lt;secret_hmac_aleatoire_recommande&gt;</span></div>
                  </div>
                  <p className="text-gray-400 text-[11px]">
                    La route <code className="text-[#f5d77f]">/</code> affiche désormais l'application React DRABO73 VIP PRONOS et <code className="text-[#f5d77f]">/api/health</code> renvoie le JSON de diagnostic.
                  </p>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= ONGLET 5 : GUIDE COMPILATION APK ================= */}
        {activeWorkspaceTab === 'apk_guide' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-[#121217] border border-[#3b321a] rounded-2xl p-6 shadow-xl">
              <div className="flex items-center gap-3 mb-3">
                <div className="w-10 h-10 rounded-xl bg-gradient-to-tr from-[#d4af37] to-[#f5d77f] flex items-center justify-center text-black font-black">
                  <Terminal className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-black text-white">
                    APK V4.0.6 (versionCode 16) &amp; Sources Android (69 fichiers)
                  </h3>
                  <p className="text-xs text-[#d4af37]">
                    Workflow GitHub Actions V4.0.6 (Gradle 8.4 + JDK 17 + Android SDK 34)
                  </p>
                </div>
              </div>

              <div className="bg-[#14140e] border border-[#d4af37]/50 p-4 rounded-xl text-xs text-amber-100 space-y-2 mb-4 leading-relaxed">
                <p className="font-bold text-[#f5d77f] flex items-center gap-2">
                  <CheckCircle2 className="w-4 h-4 text-[#f5d77f]" />
                  <span>Package local V4.0.6 (versionCode 16) prêt — dernier APK compilé en ligne : V4.0.5 (run 52542477366)</span>
                </p>
                <p>
                  Sources complètes (<strong>69 fichiers</strong> dont <code className="text-white">SafeJson.kt</code>, moteur unifié Dixon-Coles 100,0%, verdict <code className="text-white">PASSER</code>, Top 10 scores exacts, cache disque 6&nbsp;h, gzip/keep-alive, requêtes parallèles et Coil SVG) dans <code className="text-[#f5d77f]">DRABO73-ANDROID-V4.0.6.zip</code> : <code className="text-white">versionCode = 16</code>, <code className="text-white">versionName = 4.0.6</code>, <code className="text-white">minSdk = 24</code>, <code className="text-white">targetSdk = 34</code>, pointant exclusivement vers <code className="text-[#f5d77f]">https://drabo73-we6c.onrender.com</code>.
                </p>
                <p className="text-amber-200/90">
                  Dernier build GitHub Actions vert vérifié : V4.0.5 run <code className="text-white">52542477366</code> (commit <code className="text-white">308b960</code>, artifact <code className="text-white">18152403406</code>, 6,64&nbsp;Mo debug APK). Poussez V4.0.6 vers GitHub pour déclencher automatiquement la compilation APK V4.0.6 (pour un APK release signé, ajouter les secrets keystore dans <code className="text-white">DRABO73-ANDROID</code>).
                </p>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 mb-6">
                <div className="bg-[#0b0b0e] border border-[#262114] p-3.5 rounded-xl">
                  <div className="w-6 h-6 rounded-full bg-[#10b981] text-black font-bold text-xs flex items-center justify-center mb-2">
                    1
                  </div>
                  <h5 className="text-xs font-bold text-white mb-1">APK V4.0.6 (après push GitHub)</h5>
                  <p className="text-[11px] text-gray-400">
                    Après le push de V4.0.6, téléchargez l&apos;artefact <code className="text-[#f5d77f]">DRABO73-VIP-PRONOS-v4.0.6-debug-apk</code> depuis GitHub Actions et installez l&apos;APK sur Android.
                  </p>
                </div>

                <div className="bg-[#0b0b0e] border border-[#262114] p-3.5 rounded-xl">
                  <div className="w-6 h-6 rounded-full bg-[#d4af37] text-black font-bold text-xs flex items-center justify-center mb-2">
                    2
                  </div>
                  <h5 className="text-xs font-bold text-white mb-1">Recompilation automatique</h5>
                  <p className="text-[11px] text-gray-400">
                    Le workflow <code className="text-[#f5d77f]">.github/workflows/android-apk.yml</code> est inclus dans le ZIP Android pour recompiler à tout moment sur GitHub.
                  </p>
                </div>

                <div className="bg-[#0b0b0e] border border-[#262114] p-3.5 rounded-xl">
                  <div className="w-6 h-6 rounded-full bg-[#d4af37] text-black font-bold text-xs flex items-center justify-center mb-2">
                    3
                  </div>
                  <h5 className="text-xs font-bold text-white mb-1">PC (Android Studio)</h5>
                  <p className="text-[11px] text-gray-400">
                    Ouvrez le dossier extrait dans Android Studio puis cliquez sur <em>Build &gt; Build APK(s)</em> ou exécutez <code className="text-[#f5d77f]">gradle assembleDebug</code>.
                  </p>
                </div>
              </div>

              <div className="bg-[#07070a] border border-[#242116] rounded-xl p-4 font-mono text-xs mb-6">
                <div className="text-gray-400 mb-2">// Ligne de commande (PC avec Gradle / Android Studio) :</div>
                <div className="text-[#f5d77f]">
                  cd DRABO73_VIP_PRONOS<br />
                  gradle assembleDebug
                </div>
                <div className="text-gray-500 mt-2">
                  # Fichier APK généré : app/build/outputs/apk/debug/app-debug.apk
                </div>
              </div>

              <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[#252014] pt-4">
                <div className="text-xs text-gray-400">APK V4.0.6 (versionCode 16) • 69 fichiers sources Android vérifiés • Dixon-Coles unifié 100% &amp; PASSER</div>
                <div className="flex flex-wrap items-center gap-2">
                  <a
                    href="https://github.com/arondrabo5-arch/DRABO73-ANDROID/actions/runs/52542477366"
                    target="_blank"
                    rel="noopener noreferrer"
                    className="bg-gradient-to-r from-[#10b981] to-[#059669] hover:brightness-110 text-black font-bold text-xs px-5 py-2.5 rounded-xl shadow-lg flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Dernier APK vert V4.0.5 (run 52542477366)</span>
                  </a>
                  <button
                    onClick={handleDownloadZip}
                    className="bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 text-black font-bold text-xs px-5 py-2.5 rounded-xl shadow-lg flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Télécharger DRABO73-ANDROID-V4.0.6.zip</span>
                  </button>
                  <button
                    onClick={handleDownloadBackendFixZip}
                    className="bg-[#1b1810] hover:bg-[#2a2414] border border-[#d4af37]/50 text-[#f5d77f] font-semibold text-xs px-4 py-2.5 rounded-xl flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Archive héritée SERVEUR V4.0.1</span>
                  </button>
                  <button
                    onClick={handleDownloadApk}
                    className="bg-[#141419] hover:bg-[#1e1e26] border border-[#3a3629] text-gray-300 font-semibold text-xs px-4 py-2.5 rounded-xl flex items-center gap-2"
                  >
                    <Download className="w-4 h-4" />
                    <span>Archive héritée v4.0.0 (v10)</span>
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* ================= RUBRIQUE INDÉPENDANTE : FIFA ESPORTS ================= */}
        {activeWorkspaceTab === 'fifa_esports' && (
          <Suspense fallback={<LazyPanelFallback label="FIFA ESPORTS" />}>
            <FifaEsportsPanel
              apiBase={effectiveBaseUrl}
              ownerToken={ownerToken}
              vipCode={vipCodeInput}
              isOwnerAdmin={isOwnerAdmin}
              isVipActive={hasVipAccess}
              onOpenVip={() => {
                setActiveWorkspaceTab('simulator');
                navigateToPhoneScreen('vip');
              }}
            />
          </Suspense>
        )}

        {/* ================= MODULE : RENSEIGNEMENTS ÉQUIPES ================= */}
        {activeWorkspaceTab === 'team_intel' && (
          <Suspense fallback={<LazyPanelFallback label="Renseignements Équipes" />}>
            <TeamIntelligencePanel
              apiBase={effectiveBaseUrl}
              ownerToken={ownerToken}
              isOwnerAdmin={isOwnerAdmin}
              selectableMatches={(matches.length > 0 ? matches : historyMatches).map((m) => ({
                id: m.id,
                homeTeamName: m.homeTeam?.name || '',
                homeTeamId: m.homeTeam?.id ?? null,
                awayTeamName: m.awayTeam?.name || '',
                awayTeamId: m.awayTeam?.id ?? null,
                competitionCode: m.competition?.code || null,
                competitionName: m.competition?.name || null,
                utcDate: m.utcDate || null,
              }))}
              initialHomeTeam={teamIntelSeed?.homeTeam || null}
              initialAwayTeam={teamIntelSeed?.awayTeam || null}
              initialCompetitionCode={teamIntelSeed?.competitionCode || null}
              initialMatchId={teamIntelSeed?.matchId || null}
              onOpenInLab={({ matchId }) => {
                if (matchId && Number.isFinite(matchId)) {
                  setSelectedAnalysisMatchId(matchId);
                }
                setActiveWorkspaceTab('simulator');
                navigateToPhoneScreen('lab');
              }}
            />
          </Suspense>
        )}

        {/* ================= MODULE : SCORES EXACTS RÉELS ================= */}
        {activeWorkspaceTab === 'exact_scores' && (
          <Suspense fallback={<LazyPanelFallback label="Scores Exacts Réels" />}>
            <ExactScoresPanel apiBase={effectiveBaseUrl} />
          </Suspense>
        )}
      </main>

      {/* Modal de souscription Orange Money / Wave */}
      {showSubscriptionModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-[#14141a] border border-[#382f1b] rounded-2xl w-full max-w-md p-5 shadow-2xl text-xs space-y-3.5 my-auto max-h-[92vh] overflow-y-auto">
            <div className="flex items-center justify-between">
              <h3 className="text-sm font-black text-[#f3cf55] uppercase tracking-wide">
                Abonnement VIP DRABO73 ({selectedPlan.priceFCFA.toLocaleString()} FCFA)
              </h3>
              <button
                type="button"
                onClick={() => setShowSubscriptionModal(false)}
                className="text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <p className="text-[11px] text-gray-300">
              Formule choisie : <strong className="text-white">{selectedPlan.title}</strong> valide {selectedPlan.durationDays} jours • <strong className="text-[#f5d77f] font-mono">{selectedPlan.priceFCFA.toLocaleString()} FCFA</strong>.
            </p>

            {paymentSuccessMessage ? (
              <div className="p-3.5 bg-[#1b160b] border border-[#d4af37]/60 rounded-xl text-center space-y-2.5">
                <Clock className="w-6 h-6 text-[#f5d77f] mx-auto" />
                <div className="font-black text-[#f3cf55] text-xs uppercase tracking-wide">
                  Demande transmise — PENDING_VALIDATION
                </div>
                <p className="text-[11px] text-gray-200 leading-relaxed">{paymentSuccessMessage}</p>
                {lastSubmittedSub && (
                  <div className="bg-[#0e0e13] border border-[#2b2518] rounded-lg p-2.5 text-left text-[10px] space-y-1">
                    <div>Moyen : <strong className="text-white">{formatPaymentMethodLabel(lastSubmittedSub.paymentMethod)}</strong></div>
                    <div>Montant : <strong className="text-[#f5d77f] font-mono">{lastSubmittedSub.priceFCFA.toLocaleString()} FCFA</strong></div>
                    <div>Référence : <strong className="text-white font-mono">{lastSubmittedSub.paymentReference}</strong></div>
                    <div>Statut : <strong className="text-amber-300 font-mono">{lastSubmittedSub.status}</strong></div>
                    <div>Preuve jointe : <strong className="text-white">{lastSubmittedSub.hasProof ? 'Oui' : 'Non'}</strong></div>
                  </div>
                )}
                <button
                  type="button"
                  onClick={() => {
                    setShowSubscriptionModal(false);
                    setPaymentSuccessMessage(null);
                    setLastSubmittedSub(null);
                  }}
                  className="w-full py-2 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-black text-[11px]"
                >
                  Fermer
                </button>
              </div>
            ) : (
              <form onSubmit={handleSubmitSubscription} className="space-y-3 pt-1">
                <div>
                  <label className="text-gray-300 block mb-1 font-semibold">Moyen de paiement</label>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={() => handleSelectPaymentMethod('ORANGE_MONEY')}
                      className={`py-2 rounded-lg font-bold text-[11px] border transition-all ${
                        paymentMethod === 'ORANGE_MONEY'
                          ? 'bg-[#ff7900]/20 text-[#ff8c1a] border-[#ff7900]'
                          : 'bg-[#181820] text-gray-400 border-[#2b2719]'
                      }`}
                    >
                      1. Orange Money
                    </button>
                    <button
                      type="button"
                      onClick={() => handleSelectPaymentMethod('WAVE')}
                      className={`py-2 rounded-lg font-bold text-[11px] border transition-all ${
                        paymentMethod === 'WAVE'
                          ? 'bg-[#0ea5e9]/20 text-[#38bdf8] border-[#0ea5e9]'
                          : 'bg-[#181820] text-gray-400 border-[#2b2719]'
                      }`}
                    >
                      2. Wave
                    </button>
                  </div>
                </div>

                <div className="p-2.5 bg-[#0e0e13] border border-[#d4af37]/40 rounded-xl text-[10px] text-gray-300 space-y-2">
                  <div className="flex items-center justify-between gap-2">
                    <div>
                      <div className="text-gray-400">
                        Numéro de réception ({formatPaymentMethodLabel(paymentMethod)})
                      </div>
                      <div className="text-xs font-black font-mono text-white">
                        {OFFICIAL_RECEIVING_PHONE_DISPLAY}
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => handleCopyReceivingPhone('modal')}
                      className="px-2.5 py-1.5 rounded-lg bg-[#1c180e] border border-[#d4af37]/60 text-[#f5d77f] font-bold text-[10px] flex items-center gap-1 shrink-0"
                    >
                      {copiedWalletKey === 'modal' ? <Check className="w-3.5 h-3.5 text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                      <span>{copiedWalletKey === 'modal' ? 'Copié !' : 'COPIER LE NUMÉRO'}</span>
                    </button>
                  </div>

                  <div className="border-t border-[#262115] pt-1.5 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-gray-400">Référence de paiement (à conserver)</div>
                      <div className="text-[11px] font-black font-mono text-[#f5d77f]">{paymentReference}</div>
                    </div>
                    <button
                      type="button"
                      onClick={handleCopyPaymentRef}
                      className="px-2 py-1 rounded bg-[#181820] border border-[#382f1b] text-gray-200 font-bold text-[9px] flex items-center gap-1 shrink-0"
                    >
                      {copiedPaymentRef ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
                      <span>{copiedPaymentRef ? 'Copiée' : 'Copier'}</span>
                    </button>
                  </div>

                  <div className="border-t border-[#262115] pt-1.5 flex items-center justify-between text-[10px]">
                    <span>Bénéficiaire : <strong className="text-white">DRABO ARON</strong></span>
                    <span>Montant : <strong className="text-[#f5d77f] font-mono">{selectedPlan.priceFCFA.toLocaleString()} FCFA</strong></span>
                  </div>
                </div>

                <div>
                  <label className="text-gray-300 block mb-1">Votre Nom &amp; Prénom *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: Moussa Ouedraogo"
                    value={subscriberName}
                    onChange={e => setSubscriberName(e.target.value)}
                    className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-[#d4af37]"
                  />
                </div>

                <div>
                  <label className="text-gray-300 block mb-1">Votre Numéro de Téléphone *</label>
                  <input
                    type="text"
                    required
                    placeholder="ex: +226 70 12 34 56"
                    value={subscriberPhone}
                    onChange={e => setSubscriberPhone(e.target.value)}
                    className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-[#d4af37]"
                  />
                </div>

                <div>
                  <label className="text-gray-300 block mb-1">ID de Transaction / Référence SMS *</label>
                  <input
                    type="text"
                    required
                    placeholder={paymentMethod === 'WAVE' ? 'ex: WV-BF-884210' : 'ex: OM-BF-9823412'}
                    value={transactionRef}
                    onChange={e => setTransactionRef(e.target.value)}
                    className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white focus:outline-none focus:border-[#d4af37] font-mono"
                  />
                </div>

                <div className="space-y-2 p-2.5 bg-[#101016] border border-[#2b2719] rounded-xl">
                  <div className="flex items-center gap-1.5 text-[11px] font-bold text-[#f5d77f]">
                    <FileImage className="w-3.5 h-3.5" />
                    <span>Transmettre ma preuve de paiement</span>
                  </div>

                  <label className="flex items-center justify-center gap-2 py-2 px-3 rounded-lg border border-dashed border-[#d4af37]/50 bg-[#0b0b0e] text-[#f5d77f] cursor-pointer hover:bg-[#1a160c] text-[10px] font-bold">
                    <Upload className="w-3.5 h-3.5" />
                    <span>{proofFileName ? `Capture : ${proofFileName}` : 'Joindre une capture (PNG / JPEG / WEBP)'}</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg,image/webp"
                      onChange={handleProofFileChange}
                      className="hidden"
                    />
                  </label>

                  {proofImageData && (
                    <div className="relative rounded-lg overflow-hidden border border-[#2b2719] bg-black">
                      <img src={proofImageData} alt="Aperçu preuve paiement" className="max-h-32 w-full object-contain" />
                      <button
                        type="button"
                        onClick={() => {
                          setProofImageData(null);
                          setProofFileName('');
                        }}
                        className="absolute top-1 right-1 px-1.5 py-0.5 rounded bg-black/80 text-red-300 text-[9px] border border-red-500/40"
                      >
                        Retirer
                      </button>
                    </div>
                  )}

                  {proofUploadError && (
                    <div className="text-[10px] text-red-300">{proofUploadError}</div>
                  )}

                  <textarea
                    rows={2}
                    placeholder="Message / détail de la preuve (facultatif : nom d'envoi, heure exacte...)"
                    value={proofNote}
                    onChange={e => setProofNote(e.target.value)}
                    className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-2.5 py-1.5 text-[11px] text-white placeholder-gray-500 focus:outline-none focus:border-[#d4af37]"
                  />
                </div>

                <p className="text-[10px] text-amber-200/90 bg-[#211a0c] border border-[#d4af37]/30 rounded-lg px-2.5 py-1.5">
                  Votre demande sera créée avec le statut <strong className="font-mono">PENDING_VALIDATION</strong>. Aucune confirmation automatique : seul <strong>ADMIN ARON73</strong> peut valider le paiement et activer votre Pass VIP.
                </p>

                {paymentErrorMessage && (
                  <div className="p-2.5 bg-red-950/60 border border-red-500/40 rounded-lg text-[11px] text-red-300">
                    {paymentErrorMessage}
                  </div>
                )}

                <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262115]">
                  <button
                    type="button"
                    onClick={() => setShowSubscriptionModal(false)}
                    className="px-3 py-1.5 rounded-lg bg-[#202029] text-gray-300"
                  >
                    Annuler
                  </button>
                  <button
                    type="submit"
                    disabled={submittingPayment}
                    className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-bold hover:brightness-110 disabled:opacity-60"
                  >
                    {submittingPayment ? 'Envoi...' : 'Envoyer pour validation Admin'}
                  </button>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* Modal Aperçu Preuve de Paiement (ADMIN ARON73 uniquement) */}
      {isOwnerAdmin && adminPreviewProofSub && isSafeProofImageDataUrl(adminPreviewProofSub.proofImageData) && (
        <div className="fixed inset-0 bg-black/85 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#14141a] border border-[#d4af37]/60 rounded-2xl w-full max-w-md p-4 shadow-2xl space-y-3 text-xs">
            <div className="flex items-center justify-between gap-2">
              <div className="font-black text-[#f3cf55] uppercase tracking-wide">
                Preuve de paiement — {formatPaymentMethodLabel(adminPreviewProofSub.paymentMethod)}
              </div>
              <button
                type="button"
                onClick={() => setAdminPreviewProofSub(null)}
                className="text-gray-400 hover:text-white"
              >
                ✕
              </button>
            </div>
            <div className="text-[10px] text-gray-300 space-y-0.5">
              <div>Client : <strong className="text-white">{adminPreviewProofSub.name}</strong> ({adminPreviewProofSub.phone})</div>
              <div>Montant : <strong className="text-[#f5d77f] font-mono">{Number(adminPreviewProofSub.priceFCFA || 0).toLocaleString()} FCFA</strong></div>
              <div>Réf SMS : <strong className="text-white font-mono">{adminPreviewProofSub.transactionRef}</strong></div>
              {adminPreviewProofSub.paymentReference && (
                <div>Réf paiement : <strong className="text-[#f5d77f] font-mono">{adminPreviewProofSub.paymentReference}</strong></div>
              )}
              {adminPreviewProofSub.proofNote && (
                <div>Note : <span className="text-gray-200">{adminPreviewProofSub.proofNote}</span></div>
              )}
            </div>
            <div className="bg-black rounded-xl border border-[#2b2719] p-2 flex items-center justify-center">
              <img
                src={adminPreviewProofSub.proofImageData}
                alt={`Preuve paiement ${adminPreviewProofSub.paymentReference || adminPreviewProofSub.id}`}
                className="max-h-[60vh] w-full object-contain rounded"
              />
            </div>
            <button
              type="button"
              onClick={() => setAdminPreviewProofSub(null)}
              className="w-full py-2 rounded-lg bg-[#202029] text-gray-200 font-bold"
            >
              Fermer
            </button>
          </div>
        </div>
      )}

      {/* Modal Ajout / Modification Pari Bankroll */}
      {showAddBetModal && (
        <div className="fixed inset-0 bg-black/80 backdrop-blur-sm z-50 flex items-center justify-center p-4">
          <div className="bg-[#14141a] border border-[#382f1b] rounded-2xl w-full max-w-sm p-5 shadow-2xl text-xs space-y-3">
            <h3 className="text-sm font-black text-[#f3cf55] uppercase tracking-wide">
              {editingBetId ? 'Modifier le Pari Personnel' : 'Enregistrer un Pari Personnel'}
            </h3>
            <form onSubmit={handleAddBet} className="space-y-3 pt-1">
              <div>
                <label className="text-gray-300 block mb-1">Match</label>
                <input
                  type="text"
                  required
                  placeholder="ex: Bayern Munich vs Dortmund"
                  value={newBetTitle}
                  onChange={e => setNewBetTitle(e.target.value)}
                  className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white"
                />
              </div>

              <div>
                <label className="text-gray-300 block mb-1">Pronostic</label>
                <input
                  type="text"
                  placeholder="ex: Double Chance 1X"
                  value={newBetSelection}
                  onChange={e => setNewBetSelection(e.target.value)}
                  className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white"
                />
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="text-gray-300 block mb-1">Cote</label>
                  <input
                    type="number"
                    step="0.01"
                    min="1.01"
                    required
                    value={newBetOdds}
                    onChange={e => setNewBetOdds(e.target.value)}
                    className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
                <div>
                  <label className="text-gray-300 block mb-1">Mise ({currencyUnit})</label>
                  <input
                    type="number"
                    step="1"
                    min="1"
                    required
                    value={newBetStake}
                    onChange={e => setNewBetStake(e.target.value)}
                    className="w-full bg-[#0b0b0e] border border-[#2b2719] rounded-lg px-3 py-1.5 text-white"
                  />
                </div>
              </div>

              <div>
                <label className="text-gray-300 block mb-1">Résultat</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewBetStatus('PENDING')}
                    className={`py-1 rounded-lg text-[10px] font-bold border ${newBetStatus === 'PENDING' ? 'bg-amber-900/40 text-amber-300 border-amber-500/60' : 'bg-[#181820] text-gray-400'}`}
                  >
                    En cours
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewBetStatus('WON')}
                    className={`py-1 rounded-lg text-[10px] font-bold border ${newBetStatus === 'WON' ? 'bg-[#10b981]/30 text-[#10b981] border-[#10b981]' : 'bg-[#181820] text-gray-400'}`}
                  >
                    Gagné
                  </button>
                  <button
                    type="button"
                    onClick={() => setNewBetStatus('LOST')}
                    className={`py-1 rounded-lg text-[10px] font-bold border ${newBetStatus === 'LOST' ? 'bg-red-900/40 text-red-400 border-red-500' : 'bg-[#181820] text-gray-400'}`}
                  >
                    Perdu
                  </button>
                </div>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-[#262115]">
                <button
                  type="button"
                  onClick={() => {
                    setShowAddBetModal(false);
                    setEditingBetId(null);
                  }}
                  className="px-3 py-1.5 rounded-lg bg-[#202029] text-gray-300"
                >
                  Annuler
                </button>
                <button
                  type="submit"
                  className="px-4 py-1.5 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black font-bold"
                >
                  {editingBetId ? 'Mettre à jour' : 'Enregistrer'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Footer Signature */}
      <footer className="border-t border-[#201d14] bg-[#09090c] py-4 px-6 text-center text-xs text-gray-500">
        <p className="text-[#f5d77f] font-serif italic mb-1">
          « LA CONFIANCE RESTE » — DRABO73 VIP PRONOS
        </p>
        <p className="text-[10px] text-gray-600">
          Serveur Render : drabo73-we6c.onrender.com • football-data.org v4
        </p>
      </footer>
    </div>
  );
}
