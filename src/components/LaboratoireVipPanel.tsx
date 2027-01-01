import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  BarChart2,
  CheckCircle2,
  Clock,
  FlaskConical,
  GitCompare,
  History,
  Layers,
  Loader2,
  RefreshCw,
  ShieldAlert,
  Trash2,
} from 'lucide-react';

type LabSubView = 'INDIVIDUAL' | 'COMPARATOR' | 'COMBINED' | 'HISTORY' | 'BACKTESTS';

type LabAvailability = 'DISPONIBLE' | 'PARTIEL' | 'INDISPONIBLE';

interface ExactScoreEntry {
  score: string;
  home: number;
  away: number;
  probabilityPct: number;
}

interface EngineSourceDiagnostic {
  source: string;
  lastFetchedAtUtc: string | null;
  dataCount: number;
  dataUnit: string;
  error: string | null;
  status: LabAvailability;
}

interface PartialSignalEntry {
  code: string;
  id: string;
  name: string;
  shortName: string;
  status: 'PARTIEL';
  prob1: number | null;
  probX: number | null;
  prob2: number | null;
  favorite: '1' | 'N' | '2' | null;
  reason: string;
}

interface CoreEngineDivergencePair {
  pairLabel: string;
  engineA: { code: string; id: string; shortName: string; status: LabAvailability; fav: '1' | 'N' | '2' };
  engineB: { code: string; id: string; shortName: string; status: LabAvailability; fav: '1' | 'N' | '2' };
  delta1Pct: number;
  deltaXPct: number;
  delta2Pct: number;
  maxDeltaPct: number;
  jsd: number;
  sameFavorite: boolean;
  severity: 'ALIGNÉ' | 'MODÉRÉ' | 'DIVERGENT' | 'OPPOSÉ';
  explanation: string;
}

interface EnginePredictionCard {
  id: string;
  code: string;
  name: string;
  shortName: string;
  family: string;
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
  sourceDiagnostic?: EngineSourceDiagnostic;
  diagnostics: Record<string, unknown>;
}

interface LabComparatorSummary {
  availableEnginesCount: number;
  fullyAvailableEnginesCount?: number;
  partialEnginesCount?: number;
  totalEnginesCount: number;
  enginesUsed: string[];
  partialEnginesUsed?: string[];
  statusCounts?: { disponible: number; partial: number; unavailable: number };
  unavailableEngines?: Array<{ code: string; id: string; name: string; reason: string }>;
  agreementBasisNote?: string;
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
  primaryConsensus?: {
    basis: 'DISPONIBLE_UNIQUEMENT';
    enginesCount: number;
    enginesIds: string[];
    votes: { home: number; draw: number; away: number };
    favorite: '1' | 'N' | '2' | null;
    meanProb1Pct: number | null;
    meanProbXPct: number | null;
    meanProb2Pct: number | null;
  };
  partialSignalsSummary?: {
    enginesCount: number;
    votes: { home: number; draw: number; away: number };
    meanProb1Pct: number | null;
    meanProbXPct: number | null;
    meanProb2Pct: number | null;
    differsFromPrimaryConsensus: boolean;
    signals: PartialSignalEntry[];
  };
  crossGroupDivergences?: string[];
  coreEngineDivergences?: CoreEngineDivergencePair[];
  jensenShannonDivergence?: number | null;
  disagreements: string[];
}

interface LabDataSourcesStatusUI {
  h2h?: { status: LabAvailability; provider: string; fetchedFromApi: boolean; officialMatchesAdded: number; fetchedAtUtc?: string | null; reason: string };
  xg?: { status: LabAvailability; provider: string; configured: boolean; fetchedAtUtc?: string | null; reason: string };
  odds?: { status: LabAvailability; provider: string; configured: boolean; bookmakersCount: number; fetchedAtUtc?: string | null; reason: string };
}

interface CombinedFinalReport {
  consensusBasis?: 'DISPONIBLE_UNIQUEMENT';
  primaryEnginesUsedCount?: number;
  partialSignalsCount?: number;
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
  modelWeights: Array<{ id: string; name: string; rawWeight: number; normalizedWeightPct: number; reason: string }>;
  calibrationApplied?: {
    temperature1N2: number;
    temperatureO25: number;
    temperatureBtts: number;
    method?: string;
    note?: string;
  };
  doubleCountingMitigationNote: string;
  confidenceBreakdown?: {
    engineCoveragePts: number;
    meanQualityPts: number;
    agreementPenaltyPts: number;
    jsdPenaltyPts: number;
    appliedPenaltyPts: number;
    totalScore: number;
    formula: string;
  };
  mathAudit?: {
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
  divergenceAlert?: {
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

interface LabFullAnalysisResult {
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

interface LabHistoryEntry {
  key: string;
  savedAtUtc: string;
  finishedHistoryUsedCount: number;
  result: LabFullAnalysisResult;
}

interface EngineBacktestMetrics {
  id: string;
  name: string;
  evaluatedCount: number;
  coveragePct: number;
  brier1N2: number | null;
  logLoss1N2: number | null;
  hitRate1N2Pct: number | null;
  brierSkillScore1N2?: number | null;
  brierOver2_5: number | null;
  brierBtts: number | null;
  avgCalibrationGapPct: number | null;
  ecePct?: number | null;
  note: string;
}

interface SimpleBaselineMetrics {
  name: string;
  evaluatedCount: number;
  brier1N2: number | null;
  logLoss1N2: number | null;
  hitRate1N2Pct: number | null;
  brierOver2_5: number | null;
  brierBtts: number | null;
}

interface MultiEngineBacktestPayload {
  status: string;
  engineVersion?: string;
  generatedAtUtc: string;
  dataSource?: string;
  cacheHit?: boolean;
  cacheAgeSeconds?: number;
  totalFinishedMatchesInput: number;
  eligibleTargetsCount: number;
  zeroFutureLeakageGuaranteed: boolean;
  sampleAdequateForConclusions: boolean;
  minimumRecommendedMatches: number;
  superiorityClaimAllowed?: boolean;
  bestSingleEngineId?: string | null;
  bestSingleEngineBrier1N2?: number | null;
  combinedVsBestSingleDeltaBrier?: number | null;
  baselineReference?: SimpleBaselineMetrics;
  baselineComparisonSummary?: string;
  engines: EngineBacktestMetrics[];
  byCompetition: Array<{
    competitionCode: string;
    matchesCount: number;
    baselineBrier1N2?: number | null;
    poissonBrier1N2: number | null;
    combinedBrier1N2: number | null;
    brierSkillScore1N2?: number | null;
    combinedHitRate1N2Pct: number | null;
    combinedLogLoss1N2?: number | null;
  }>;
  byMarket: Array<{
    market: string;
    evaluatedCount: number;
    baselineBrier?: number | null;
    poissonBrier: number | null;
    combinedBrier: number | null;
    combinedLogLoss?: number | null;
    combinedHitRatePct: number | null;
  }>;
  handicapMarketsSummary?: {
    asianHandicap0: { settledCount: number; pushCount: number; pushRatePct: number | null; hitRatePct: number | null; brier: number | null };
    asianHandicapMinus05: { count: number; hitRatePct: number | null; brier: number | null };
    europeanHandicapMinus1: { count: number; hitRatePct: number | null; brier: number | null };
  };
  exactScoreSummary?: {
    count: number;
    top1HitPct: number | null;
    top3HitPct: number | null;
    top5HitPct: number | null;
    top10HitPct: number | null;
    exactLogLoss: number | null;
    uniqueTop1Scores: number;
    top1Share11Pct: number | null;
  };
  dynamicWeightsSnapshot?: Array<{ id: string; normalizedWeightPct: number; pastLogLoss: number | null; correlationPenalty: number; method: string }>;
  calibrationTemperatures?: Record<string, number>;
  calibrationBins?: Array<{
    rangeLabel: string;
    count: number;
    avgPredictedPct: number | null;
    actualHitRatePct: number | null;
    gapPct: number | null;
  }>;
  dataPeriod?: {
    fromUtc: string | null;
    toUtc: string | null;
    evaluatedFromUtc: string | null;
    evaluatedToUtc: string | null;
    spanDays: number | null;
  };
  roiSummary?: {
    status: string;
    roiPct: number | null;
    reason: string;
  };
  correlationMatrix?: Record<string, Record<string, number>>;
  warning: string | null;
  disclaimer: string;
}

export interface LabSelectableMatch {
  id: number | string;
  utcDate?: string | null;
  competition?: { code?: string | null; name?: string | null } | string | null;
  homeTeam?: { id?: number | null; name?: string | null } | string | null;
  awayTeam?: { id?: number | null; name?: string | null } | string | null;
}

interface LaboratoireVipPanelProps {
  apiBaseUrl: string;
  selectableMatches: LabSelectableMatch[];
  initialMatchId?: string | number | null;
  targetLabel?: string;
}

const LAB_HISTORY_KEY = 'drabo73_lab_history_v1';
const LAB_HISTORY_MAX = 30;

function cleanTeamLabel(raw: string): string {
  const words = raw.trim().replace(/\s+/g, ' ').split(' ').filter(Boolean);
  const out: string[] = [];
  for (const w of words) {
    if (out.length === 0 || out[out.length - 1].toLowerCase() !== w.toLowerCase()) {
      out.push(w);
    }
  }
  return out.join(' ');
}

function extractTeamName(team: LabSelectableMatch['homeTeam']): string {
  if (!team) return '';
  const raw = typeof team === 'string' ? team : String(team.name || '');
  return cleanTeamLabel(raw);
}

function extractCompCode(comp: LabSelectableMatch['competition']): string {
  if (!comp) return '';
  return typeof comp === 'string' ? comp : String(comp.code || comp.name || '');
}

function formatPct(val: number | null | undefined): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return `${val.toFixed(1)}%`;
}

function formatNum(val: number | null | undefined, digits = 4): string {
  if (val === null || val === undefined || !Number.isFinite(val)) return '—';
  return val.toFixed(digits);
}

function readLabHistory(): LabHistoryEntry[] {
  try {
    const raw = localStorage.getItem(LAB_HISTORY_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.slice(0, LAB_HISTORY_MAX) : [];
  } catch {
    return [];
  }
}

function writeLabHistory(entries: LabHistoryEntry[]) {
  try {
    localStorage.setItem(LAB_HISTORY_KEY, JSON.stringify(entries.slice(0, LAB_HISTORY_MAX)));
  } catch {
    // Stockage local saturé ou restreint
  }
}

function availabilityBadgeClass(status: LabAvailability): string {
  if (status === 'DISPONIBLE') return 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50';
  if (status === 'PARTIEL') return 'bg-amber-950/60 text-amber-300 border-amber-700/50';
  return 'bg-red-950/50 text-red-300 border-red-800/50';
}

function agreementBadgeClass(label: LabComparatorSummary['agreementLabel']): string {
  if (label === 'FORT') return 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60';
  if (label === 'MODÉRÉ') return 'bg-amber-950/70 text-amber-300 border-amber-700/60';
  if (label === 'DIVERGENT' || label === 'CONTRADICTOIRE') return 'bg-red-950/70 text-red-300 border-red-700/60';
  return 'bg-[#1a1a24] text-gray-300 border-[#2f2b1f]';
}

function decisionBadgeClass(decision: CombinedFinalReport['decision']): string {
  if (decision === 'SOUTENU') return 'bg-emerald-950/80 text-emerald-200 border-emerald-600/70';
  if (decision === 'PRUDENT') return 'bg-amber-950/80 text-amber-200 border-amber-600/70';
  return 'bg-red-950/80 text-red-200 border-red-600/70';
}

export const LaboratoireVipPanel: React.FC<LaboratoireVipPanelProps> = ({
  apiBaseUrl,
  selectableMatches,
  initialMatchId,
  targetLabel = 'SERVEUR',
}) => {
  const [subView, setSubView] = useState<LabSubView>('INDIVIDUAL');
  const [inputMode, setInputMode] = useState<'OFFICIAL' | 'CUSTOM'>('OFFICIAL');
  const [selectedMatchId, setSelectedMatchId] = useState<string>(
    initialMatchId ? String(initialMatchId) : selectableMatches[0]?.id ? String(selectableMatches[0].id) : ''
  );
  const [customHome, setCustomHome] = useState('');
  const [customAway, setCustomAway] = useState('');
  const [customComp, setCustomComp] = useState('');
  const [monteCarloSims, setMonteCarloSims] = useState<number>(10000);

  // Cotes réelles optionnelles (jamais inventées)
  const [useRealOdds, setUseRealOdds] = useState(false);
  const [odd1, setOdd1] = useState('');
  const [oddX, setOddX] = useState('');
  const [odd2, setOdd2] = useState('');
  const [bookmaker, setBookmaker] = useState('');

  // xG réels optionnels (jamais assimilés aux buts réels)
  const [useRealXg, setUseRealXg] = useState(false);
  const [homeXgFor, setHomeXgFor] = useState('');
  const [homeXgAgainst, setHomeXgAgainst] = useState('');
  const [awayXgFor, setAwayXgFor] = useState('');
  const [awayXgAgainst, setAwayXgAgainst] = useState('');
  const [xgSource, setXgSource] = useState('');

  const [isRunning, setIsRunning] = useState(false);
  const [runError, setRunError] = useState<string | null>(null);
  const [activeResult, setActiveResult] = useState<LabFullAnalysisResult | null>(null);
  const [activeSourcesStatus, setActiveSourcesStatus] = useState<LabDataSourcesStatusUI | null>(null);
  const [activeHistoryCount, setActiveHistoryCount] = useState<number>(0);
  const [expandedScoresEngineId, setExpandedScoresEngineId] = useState<string | null>(null);

  const [historyEntries, setHistoryEntries] = useState<LabHistoryEntry[]>(() => readLabHistory());

  const [backtestLoading, setBacktestLoading] = useState(false);
  const [backtestError, setBacktestError] = useState<string | null>(null);
  const [backtestData, setBacktestData] = useState<MultiEngineBacktestPayload | null>(null);

  const uniqueSelectableMatches = useMemo(() => {
    const seen = new Set<string>();
    const out: LabSelectableMatch[] = [];
    for (const m of selectableMatches) {
      const idKey = String(m.id || '').trim();
      const pairKey = `${extractTeamName(m.homeTeam).toLowerCase()}|${extractTeamName(m.awayTeam).toLowerCase()}|${String(m.utcDate || '').slice(0, 10)}`;
      if (!idKey || seen.has(idKey) || seen.has(pairKey)) continue;
      seen.add(idKey);
      seen.add(pairKey);
      out.push(m);
    }
    return out;
  }, [selectableMatches]);

  useEffect(() => {
    if (!selectedMatchId && uniqueSelectableMatches.length > 0 && uniqueSelectableMatches[0]?.id) {
      setSelectedMatchId(String(uniqueSelectableMatches[0].id));
    }
  }, [uniqueSelectableMatches, selectedMatchId]);

  const baseUrl = useMemo(() => (apiBaseUrl || '').replace(/\/+$/, ''), [apiBaseUrl]);

  const runLabAnalysis = useCallback(async () => {
    setRunError(null);
    const payload: Record<string, unknown> = { monteCarloSims };

    if (inputMode === 'OFFICIAL') {
      if (!selectedMatchId.trim()) {
        setRunError('Sélectionnez un match officiel ou passez en mode Saisie manuelle.');
        return;
      }
      payload.matchId = selectedMatchId.trim();
    } else {
      if (!customHome.trim() || !customAway.trim()) {
        setRunError('Renseignez les deux équipes (domicile et extérieur).');
        return;
      }
      payload.home = customHome.trim();
      payload.away = customAway.trim();
      if (customComp.trim()) payload.competitionCode = customComp.trim().toUpperCase();
    }

    if (useRealOdds) {
      const o1 = Number(odd1.replace(',', '.'));
      const ox = Number(oddX.replace(',', '.'));
      const o2 = Number(odd2.replace(',', '.'));
      if (!Number.isFinite(o1) || !Number.isFinite(ox) || !Number.isFinite(o2) || o1 <= 1.01 || ox <= 1.01 || o2 <= 1.01) {
        setRunError('Cotes réelles invalides : les 3 cotes 1 / N / 2 doivent être > 1.01 (ou décochez l’option Cotes réelles).');
        return;
      }
      payload.realOdds = {
        odd1: o1,
        oddX: ox,
        odd2: o2,
        bookmaker: bookmaker.trim() || undefined,
      };
    }

    if (useRealXg) {
      const hf = Number(homeXgFor.replace(',', '.'));
      const ha = Number(homeXgAgainst.replace(',', '.'));
      const af = Number(awayXgFor.replace(',', '.'));
      const aa = Number(awayXgAgainst.replace(',', '.'));
      if (![hf, ha, af, aa].every((v) => Number.isFinite(v) && v >= 0 && v <= 10)) {
        setRunError('xG réels invalides : renseignez les 4 valeurs entre 0 et 10 (ou décochez l’option xG réels).');
        return;
      }
      payload.realXg = {
        homeXgFor: hf,
        homeXgAgainst: ha,
        awayXgFor: af,
        awayXgAgainst: aa,
        source: xgSource.trim() || undefined,
      };
    }

    setIsRunning(true);
    try {
      const res = await fetch(`${baseUrl}/api/lab/analyze`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          res.status === 404
            ? `Route /api/lab/analyze absente sur ${targetLabel} (déploiement serveur requis).`
            : `Réponse invalide du serveur (HTTP ${res.status}).`
        );
      }
      const data = await res.json();
      if (!res.ok || !data?.lab) {
        const msg =
          res.status === 404 || data?.error === 'INVALID_MATCH_ID'
            ? `Route Laboratoire VIP non encore déployée sur ${targetLabel} ou match introuvable (${data?.message || `HTTP ${res.status}`}).`
            : data?.message || `Erreur serveur (HTTP ${res.status}).`;
        setRunError(msg);
        return;
      }
      const labResult: LabFullAnalysisResult = data.lab;
      const usedCount = Number(data.finishedHistoryUsedCount || 0);
      setActiveResult(labResult);
      setActiveSourcesStatus(data.dataSourcesStatus || null);
      setActiveHistoryCount(usedCount);

      const entry: LabHistoryEntry = {
        key: `${labResult.generatedAtUtc}_${labResult.match.homeTeamName}_${labResult.match.awayTeamName}`,
        savedAtUtc: labResult.generatedAtUtc,
        finishedHistoryUsedCount: usedCount,
        result: labResult,
      };
      const updated = [entry, ...historyEntries.filter((h) => h.key !== entry.key)].slice(0, LAB_HISTORY_MAX);
      setHistoryEntries(updated);
      writeLabHistory(updated);
    } catch (err: any) {
      setRunError(err?.message || 'Erreur de communication avec le serveur.');
    } finally {
      setIsRunning(false);
    }
  }, [
    baseUrl,
    bookmaker,
    customAway,
    customComp,
    customHome,
    historyEntries,
    homeXgAgainst,
    homeXgFor,
    inputMode,
    monteCarloSims,
    odd1,
    odd2,
    oddX,
    selectedMatchId,
    targetLabel,
    useRealOdds,
    useRealXg,
    awayXgAgainst,
    awayXgFor,
    xgSource,
  ]);

  const loadLabBacktest = useCallback(async (forceRefresh = false) => {
    setBacktestLoading(true);
    setBacktestError(null);
    try {
      const qs = forceRefresh ? '?refresh=1' : '';
      const res = await fetch(`${baseUrl}/api/lab/backtest${qs}`);
      const contentType = res.headers.get('content-type') || '';
      if (!contentType.includes('application/json')) {
        throw new Error(
          res.status === 404
            ? `Route /api/lab/backtest non déployée sur ${targetLabel}.`
            : `Réponse invalide du serveur (HTTP ${res.status}).`
        );
      }
      const data = await res.json();
      if (!res.ok || data?.status !== 'OK') {
        setBacktestError(data?.message || `Impossible d’exécuter le backtest multi-moteurs (HTTP ${res.status}).`);
        return;
      }
      setBacktestData(data as MultiEngineBacktestPayload);
    } catch (err: any) {
      setBacktestError(err?.message || 'Erreur de chargement du backtest multi-moteurs.');
    } finally {
      setBacktestLoading(false);
    }
  }, [baseUrl, targetLabel]);

  useEffect(() => {
    if (subView === 'BACKTESTS' && !backtestData && !backtestLoading && !backtestError) {
      void loadLabBacktest(false);
    }
  }, [backtestData, backtestError, backtestLoading, loadLabBacktest, subView]);

  const removeHistoryEntry = (key: string) => {
    const next = historyEntries.filter((h) => h.key !== key);
    setHistoryEntries(next);
    writeLabHistory(next);
  };

  const clearHistory = () => {
    setHistoryEntries([]);
    writeLabHistory([]);
  };

  const subTabs: Array<{ id: LabSubView; label: string; icon: React.ReactNode }> = [
    { id: 'INDIVIDUAL', label: 'Analyse', icon: <FlaskConical className="w-3 h-3" /> },
    { id: 'COMPARATOR', label: '7 Moteurs', icon: <GitCompare className="w-3 h-3" /> },
    { id: 'COMBINED', label: 'Rapport', icon: <Layers className="w-3 h-3" /> },
    { id: 'HISTORY', label: `Historique (${historyEntries.length})`, icon: <History className="w-3 h-3" /> },
    { id: 'BACKTESTS', label: 'Backtests', icon: <BarChart2 className="w-3 h-3" /> },
  ];

  return (
    <div className="p-3 space-y-3 text-white text-xs">
      {/* En-tête Laboratoire VIP */}
      <div className="bg-gradient-to-br from-[#1b170d] via-[#13131b] to-[#0e0e14] border border-[#d4af37]/40 rounded-2xl p-3 space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 min-w-0">
            <FlaskConical className="w-4 h-4 text-[#f5d77f] shrink-0" />
            <div className="min-w-0">
              <div className="font-black text-[#f5d77f] text-[12px] tracking-wide truncate">
                LABORATOIRE VIP — 7 MOTEURS
              </div>
              <div className="text-[9px] text-gray-400 truncate">
                Poisson-DC • ML • xG réel • Monte-Carlo • Tactique • H2H • Cotes marché
              </div>
            </div>
          </div>
          <span className="text-[8.5px] font-bold px-2 py-0.5 rounded bg-[#231f14] border border-[#d4af37]/40 text-[#f5d77f] shrink-0">
            {targetLabel}
          </span>
        </div>
        <div className="text-[8.5px] text-gray-400 leading-snug">
          Zéro donnée inventée : les moteurs sans source réelle (xG, cotes) restent explicitement marqués <span className="text-red-300 font-bold">INDISPONIBLE</span>.
        </div>
      </div>

      {/* Navigation 5 vues */}
      <div className="grid grid-cols-5 gap-1 bg-[#111117] border border-[#2a2417] rounded-xl p-1">
        {subTabs.map((tab) => (
          <button
            key={tab.id}
            type="button"
            onClick={() => setSubView(tab.id)}
            className={`flex flex-col items-center justify-center gap-0.5 py-1.5 px-1 rounded-lg text-[8.5px] font-bold transition-all ${
              subView === tab.id
                ? 'bg-[#d4af37] text-black'
                : 'text-gray-400 hover:text-white hover:bg-[#1a1a24]'
            }`}
          >
            {tab.icon}
            <span className="truncate max-w-full">{tab.label}</span>
          </button>
        ))}
      </div>

      {/* ================= VUE 1 : ANALYSE INDIVIDUELLE ================= */}
      {subView === 'INDIVIDUAL' && (
        <div className="space-y-3">
          <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-3 space-y-2.5">
            <div className="grid grid-cols-2 gap-1.5">
              <button
                type="button"
                onClick={() => setInputMode('OFFICIAL')}
                className={`py-1.5 rounded-lg text-[10px] font-bold border ${
                  inputMode === 'OFFICIAL'
                    ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                    : 'bg-[#101016] text-gray-300 border-[#2a2417]'
                }`}
              >
                Match officiel
              </button>
              <button
                type="button"
                onClick={() => setInputMode('CUSTOM')}
                className={`py-1.5 rounded-lg text-[10px] font-bold border ${
                  inputMode === 'CUSTOM'
                    ? 'bg-[#d4af37] text-black border-[#f5d77f]'
                    : 'bg-[#101016] text-gray-300 border-[#2a2417]'
                }`}
              >
                Saisie manuelle
              </button>
            </div>

            {inputMode === 'OFFICIAL' ? (
              <div className="space-y-1">
                <label className="text-[9.5px] text-gray-300 font-semibold block">
                  Sélectionner un match ({uniqueSelectableMatches.length} disponible{uniqueSelectableMatches.length > 1 ? 's' : ''})
                </label>
                {uniqueSelectableMatches.length === 0 ? (
                  <div className="text-[9.5px] text-amber-300 bg-amber-950/30 border border-amber-800/40 rounded-lg p-2">
                    Aucun match officiel chargé actuellement. Ouvrez l’onglet Football ou passez en Saisie manuelle.
                  </div>
                ) : (
                  <select
                    value={selectedMatchId}
                    onChange={(e) => setSelectedMatchId(e.target.value)}
                    className="w-full bg-[#0d0d12] border border-[#2f291c] rounded-lg px-2.5 py-2 text-[10px] text-white"
                  >
                    {uniqueSelectableMatches.map((m) => (
                      <option key={String(m.id)} value={String(m.id)}>
                        [{extractCompCode(m.competition) || '—'}] {extractTeamName(m.homeTeam)} vs {extractTeamName(m.awayTeam)}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            ) : (
              <div className="space-y-2">
                <div className="grid grid-cols-2 gap-2">
                  <div>
                    <label className="text-[9px] text-gray-400 block mb-0.5">Domicile</label>
                    <input
                      type="text"
                      value={customHome}
                      onChange={(e) => setCustomHome(e.target.value)}
                      placeholder="Ex: Arsenal"
                      className="w-full bg-[#0d0d12] border border-[#2f291c] rounded-lg px-2 py-1.5 text-[10px] text-white"
                    />
                  </div>
                  <div>
                    <label className="text-[9px] text-gray-400 block mb-0.5">Extérieur</label>
                    <input
                      type="text"
                      value={customAway}
                      onChange={(e) => setCustomAway(e.target.value)}
                      placeholder="Ex: Chelsea"
                      className="w-full bg-[#0d0d12] border border-[#2f291c] rounded-lg px-2 py-1.5 text-[10px] text-white"
                    />
                  </div>
                </div>
                <div>
                  <label className="text-[9px] text-gray-400 block mb-0.5">Code ligue optionnel (PL, PD, FL1, SA, BL1…)</label>
                  <input
                    type="text"
                    value={customComp}
                    onChange={(e) => setCustomComp(e.target.value.toUpperCase())}
                    placeholder="PL"
                    maxLength={5}
                    className="w-full bg-[#0d0d12] border border-[#2f291c] rounded-lg px-2 py-1.5 text-[10px] text-white"
                  />
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2 text-[9.5px]">
              <span className="text-gray-400">Simulations Monte-Carlo</span>
              <select
                value={monteCarloSims}
                onChange={(e) => setMonteCarloSims(Number(e.target.value))}
                className="bg-[#0d0d12] border border-[#2f291c] rounded-lg px-2 py-1 text-[10px] text-[#f5d77f]"
              >
                <option value={10000}>10 000 (min.)</option>
                <option value={15000}>15 000</option>
                <option value={20000}>20 000</option>
              </select>
            </div>

            {/* Cotes réelles optionnelles */}
            <div className="border-t border-[#242016] pt-2 space-y-1.5">
              <label className="flex items-center gap-2 text-[9.5px] text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useRealOdds}
                  onChange={(e) => setUseRealOdds(e.target.checked)}
                  className="accent-[#d4af37]"
                />
                <span>Ajouter mes cotes bookmaker réelles (active le Moteur G)</span>
              </label>
              {useRealOdds && (
                <div className="grid grid-cols-4 gap-1.5">
                  <input
                    type="text"
                    value={odd1}
                    onChange={(e) => setOdd1(e.target.value)}
                    placeholder="Cote 1"
                    className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                  />
                  <input
                    type="text"
                    value={oddX}
                    onChange={(e) => setOddX(e.target.value)}
                    placeholder="Cote N"
                    className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                  />
                  <input
                    type="text"
                    value={odd2}
                    onChange={(e) => setOdd2(e.target.value)}
                    placeholder="Cote 2"
                    className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                  />
                  <input
                    type="text"
                    value={bookmaker}
                    onChange={(e) => setBookmaker(e.target.value)}
                    placeholder="Bookmaker"
                    className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                  />
                </div>
              )}
            </div>

            {/* xG réels optionnels */}
            <div className="border-t border-[#242016] pt-2 space-y-1.5">
              <label className="flex items-center gap-2 text-[9.5px] text-gray-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={useRealXg}
                  onChange={(e) => setUseRealXg(e.target.checked)}
                  className="accent-[#d4af37]"
                />
                <span>Ajouter de vrais Expected Goals xG (active le Moteur C)</span>
              </label>
              {useRealXg && (
                <div className="space-y-1.5">
                  <div className="grid grid-cols-2 gap-1.5">
                    <input
                      type="text"
                      value={homeXgFor}
                      onChange={(e) => setHomeXgFor(e.target.value)}
                      placeholder="xG Pour Dom"
                      className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                    />
                    <input
                      type="text"
                      value={homeXgAgainst}
                      onChange={(e) => setHomeXgAgainst(e.target.value)}
                      placeholder="xG Contre Dom"
                      className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                    />
                    <input
                      type="text"
                      value={awayXgFor}
                      onChange={(e) => setAwayXgFor(e.target.value)}
                      placeholder="xG Pour Ext"
                      className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                    />
                    <input
                      type="text"
                      value={awayXgAgainst}
                      onChange={(e) => setAwayXgAgainst(e.target.value)}
                      placeholder="xG Contre Ext"
                      className="bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                    />
                  </div>
                  <input
                    type="text"
                    value={xgSource}
                    onChange={(e) => setXgSource(e.target.value)}
                    placeholder="Source réelle (ex: FBref, Understat, Opta…)"
                    className="w-full bg-[#0d0d12] border border-[#2f291c] rounded px-2 py-1 text-[10px]"
                  />
                </div>
              )}
            </div>

            <button
              type="button"
              disabled={isRunning}
              onClick={() => void runLabAnalysis()}
              className="w-full bg-gradient-to-r from-[#d4af37] to-[#f5d77f] text-black font-black py-2.5 rounded-xl text-[11px] flex items-center justify-center gap-2 hover:brightness-105 disabled:opacity-60"
            >
              {isRunning ? (
                <>
                  <Loader2 className="w-4 h-4 animate-spin" />
                  <span>Calcul des 7 moteurs en cours…</span>
                </>
              ) : (
                <>
                  <FlaskConical className="w-4 h-4" />
                  <span>Lancer les 7 moteurs</span>
                </>
              )}
            </button>

            {runError && (
              <div className="bg-red-950/50 border border-red-700/50 rounded-lg p-2 text-[9.5px] text-red-200 flex items-start gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
                <span>{runError}</span>
              </div>
            )}
          </div>

          {activeResult && (
            <div className="bg-[#14141c] border border-[#d4af37]/40 rounded-xl p-3 space-y-2">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="text-[11px] font-black text-[#f5d77f] truncate">
                    {activeResult.match.homeTeamName} vs {activeResult.match.awayTeamName}
                  </div>
                  <div className="text-[9px] text-gray-400">
                    {activeResult.match.competitionName || 'Compétition officielle'} • {activeHistoryCount} match(s) historiques analysés
                  </div>
                </div>
                <span className={`text-[8.5px] font-black px-2 py-0.5 rounded border shrink-0 ${decisionBadgeClass(activeResult.combinedReport.decision)}`}>
                  {activeResult.combinedReport.decision}
                </span>
              </div>
              <div className="grid grid-cols-3 gap-1.5 text-center">
                <div className="bg-[#0e0e14] border border-[#2a2417] rounded-lg p-1.5">
                  <div className="text-[8.5px] text-gray-400">1 (Dom)</div>
                  <div className="text-[12px] font-black text-[#f5d77f]">{formatPct(activeResult.combinedReport.prob1)}</div>
                </div>
                <div className="bg-[#0e0e14] border border-[#2a2417] rounded-lg p-1.5">
                  <div className="text-[8.5px] text-gray-400">N (Nul)</div>
                  <div className="text-[12px] font-black text-white">{formatPct(activeResult.combinedReport.probX)}</div>
                </div>
                <div className="bg-[#0e0e14] border border-[#2a2417] rounded-lg p-1.5">
                  <div className="text-[8.5px] text-gray-400">2 (Ext)</div>
                  <div className="text-[12px] font-black text-[#f5d77f]">{formatPct(activeResult.combinedReport.prob2)}</div>
                </div>
              </div>
              <div className="grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setSubView('COMPARATOR')}
                  className="bg-[#1b1b26] border border-[#3a3220] text-[#f5d77f] font-bold py-1.5 rounded-lg text-[9.5px]"
                >
                  Comparer les 7 moteurs ({activeResult.comparator.availableEnginesCount}/7)
                </button>
                <button
                  type="button"
                  onClick={() => setSubView('COMBINED')}
                  className="bg-[#d4af37]/20 border border-[#d4af37]/60 text-[#f5d77f] font-bold py-1.5 rounded-lg text-[9.5px]"
                >
                  Lire le rapport final
                </button>
              </div>
            </div>
          )}
        </div>
      )}

      {/* ================= VUE 2 : COMPARAISON DES 7 MOTEURS ================= */}
      {subView === 'COMPARATOR' && (
        <div className="space-y-2.5">
          {!activeResult ? (
            <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-4 text-center text-gray-400 text-[10px]">
              Lancez d’abord une analyse dans l’onglet <span className="text-[#f5d77f] font-bold">Analyse</span> pour comparer les 7 moteurs indépendants.
            </div>
          ) : (
            <>
              <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-2">
                <div className="flex items-center justify-between gap-2">
                  <div className="text-[10px] font-black text-[#f5d77f]">
                    {activeResult.comparator.fullyAvailableEnginesCount !== undefined
                      ? `Consensus principal : ${activeResult.comparator.fullyAvailableEnginesCount} DISPONIBLE`
                      : `Accord : ${activeResult.comparator.availableEnginesCount}/7 moteurs actifs`}
                  </div>
                  <span className={`text-[8.5px] font-black px-2 py-0.5 rounded border ${agreementBadgeClass(activeResult.comparator.agreementLabel)}`}>
                    {activeResult.comparator.agreementLabel}
                  </span>
                </div>

                {/* BLOC 1 : Consensus principal (DISPONIBLE uniquement) */}
                <div className="bg-[#0e0e14] border border-emerald-800/40 rounded-lg p-2 space-y-1.5">
                  <div className="flex items-center justify-between text-[8.5px]">
                    <span className="font-black text-emerald-300">
                      1. Consensus principal (DISPONIBLE uniquement)
                    </span>
                    <span className="text-gray-300 font-bold">
                      Fav. : {activeResult.comparator.primaryConsensus?.favorite ?? activeResult.comparator.unanimousFavorite ?? 'Partagé'}
                    </span>
                  </div>
                  <div className="grid grid-cols-4 gap-1 text-[8.5px] text-center">
                    <div className="bg-[#14141c] rounded p-1 border border-[#242016]">
                      <div className="text-gray-400">Votes 1/N/2</div>
                      <div className="font-bold text-white">
                        {activeResult.comparator.primaryConsensus?.votes.home ?? activeResult.comparator.favoriteVotes.home}/
                        {activeResult.comparator.primaryConsensus?.votes.draw ?? activeResult.comparator.favoriteVotes.draw}/
                        {activeResult.comparator.primaryConsensus?.votes.away ?? activeResult.comparator.favoriteVotes.away}
                      </div>
                    </div>
                    <div className="bg-[#14141c] rounded p-1 border border-[#242016]">
                      <div className="text-gray-400">Écart max</div>
                      <div className="font-bold text-amber-300">{formatPct(activeResult.comparator.maxSpread1Pct)}</div>
                    </div>
                    <div className="bg-[#14141c] rounded p-1 border border-[#242016]">
                      <div className="text-gray-400">Éc.-type</div>
                      <div className="font-bold text-white">{formatPct(activeResult.comparator.stdDev1Pct)}</div>
                    </div>
                    <div className="bg-[#14141c] rounded p-1 border border-[#242016]">
                      <div className="text-gray-400">JSD</div>
                      <div className="font-bold text-[#f5d77f]">
                        {activeResult.comparator.jensenShannonDivergence !== null && activeResult.comparator.jensenShannonDivergence !== undefined
                          ? activeResult.comparator.jensenShannonDivergence.toFixed(3)
                          : '—'}
                      </div>
                    </div>
                  </div>
                  {activeResult.comparator.primaryConsensus && activeResult.comparator.primaryConsensus.meanProb1Pct !== null && (
                    <div className="flex items-center justify-between text-[8px] text-gray-300 pt-0.5">
                      <span>Moyenne complète ({activeResult.comparator.primaryConsensus.enginesCount} moteur{activeResult.comparator.primaryConsensus.enginesCount > 1 ? 's' : ''})</span>
                      <span className="font-bold text-[#f5d77f]">
                        {formatPct(activeResult.comparator.primaryConsensus.meanProb1Pct)} / {formatPct(activeResult.comparator.primaryConsensus.meanProbXPct)} / {formatPct(activeResult.comparator.primaryConsensus.meanProb2Pct)}
                      </span>
                    </div>
                  )}
                </div>

                {/* BLOC 2 : Signaux complémentaires (PARTIEL — hors vote principal) */}
                {activeResult.comparator.partialSignalsSummary && (
                  <div className="bg-[#0e0e14] border border-amber-700/40 rounded-lg p-2 space-y-1.5">
                    <div className="flex items-center justify-between text-[8.5px]">
                      <span className="font-black text-amber-300">
                        2. Signaux complémentaires (PARTIEL — hors vote principal)
                      </span>
                      <span className="text-[7.5px] font-bold px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-200">
                        {activeResult.comparator.partialSignalsSummary.enginesCount} moteur{activeResult.comparator.partialSignalsSummary.enginesCount > 1 ? 's' : ''}
                      </span>
                    </div>
                    {activeResult.comparator.partialSignalsSummary.enginesCount === 0 ? (
                      <div className="text-[8px] text-gray-400">Aucun moteur partiel actif sur ce match.</div>
                    ) : (
                      <div className="space-y-1">
                        {activeResult.comparator.partialSignalsSummary.signals.map((sig) => (
                          <div key={sig.id} className="bg-[#14141c] border border-[#2a2417] rounded px-2 py-1 text-[8px] space-y-0.5">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-white truncate">
                                [{sig.code}] {sig.shortName}
                              </span>
                              <span className="font-bold text-amber-300 shrink-0">
                                {formatPct(sig.prob1)} / {formatPct(sig.probX)} / {formatPct(sig.prob2)} (fav. {sig.favorite ?? '—'})
                              </span>
                            </div>
                            <div className="text-[7.5px] text-gray-400 line-clamp-2">{sig.reason}</div>
                          </div>
                        ))}
                        {activeResult.comparator.partialSignalsSummary.differsFromPrimaryConsensus && (
                          <div className="text-[7.5px] text-amber-200 font-bold">
                            ⚠ Au moins un signal PARTIEL diffère du favori du consensus principal.
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                )}

                {activeResult.comparator.statusCounts && (
                  <div className="flex flex-wrap items-center gap-1.5 text-[8px] font-bold">
                    <span className="px-1.5 py-0.5 rounded border bg-emerald-950/60 text-emerald-300 border-emerald-700/50">
                      {activeResult.comparator.statusCounts.disponible} DISPONIBLE
                    </span>
                    <span className="px-1.5 py-0.5 rounded border bg-amber-950/60 text-amber-300 border-amber-700/50">
                      {activeResult.comparator.statusCounts.partial} PARTIEL
                    </span>
                    <span className="px-1.5 py-0.5 rounded border bg-red-950/60 text-red-300 border-red-800/50">
                      {activeResult.comparator.statusCounts.unavailable} INDISPONIBLE
                    </span>
                  </div>
                )}
                {activeResult.comparator.agreementBasisNote && (
                  <div className="text-[8px] text-gray-300 leading-snug">
                    {activeResult.comparator.agreementBasisNote}
                  </div>
                )}
                {activeSourcesStatus && (
                  <div className="grid grid-cols-3 gap-1 pt-1 text-[8px]">
                    {[
                      { label: 'H2H officiel', src: activeSourcesStatus.h2h },
                      { label: 'xG réel', src: activeSourcesStatus.xg },
                      { label: 'Cotes bookmakers', src: activeSourcesStatus.odds },
                    ].map((it) => (
                      <div key={it.label} className="bg-[#0e0e14] border border-[#242016] rounded p-1.5 space-y-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-gray-200 truncate">{it.label}</span>
                          <span className={`text-[7px] font-black px-1 py-0.2 rounded border shrink-0 ${availabilityBadgeClass(it.src?.status || 'INDISPONIBLE')}`}>
                            {it.src?.status || 'INDISPONIBLE'}
                          </span>
                        </div>
                        <div className="text-[7px] text-gray-400 leading-tight line-clamp-2">{it.src?.reason || 'Non configuré'}</div>
                      </div>
                    ))}
                  </div>
                )}
                {activeResult.comparator.crossGroupDivergences && activeResult.comparator.crossGroupDivergences.length > 0 && (
                  <div className="bg-amber-950/35 border border-amber-700/50 rounded-lg p-2 space-y-0.5 text-[8px] text-amber-200">
                    <div className="font-black text-amber-300">Écarts Consensus principal vs Signaux partiels</div>
                    {activeResult.comparator.crossGroupDivergences.map((d, idx) => (
                      <div key={idx}>• {d}</div>
                    ))}
                  </div>
                )}
                {activeResult.comparator.disagreements.length > 0 && (
                  <div className="bg-red-950/25 border border-red-800/40 rounded-lg p-2 space-y-0.5 text-[8.5px] text-red-200">
                    {activeResult.comparator.disagreements.map((d, idx) => (
                      <div key={idx}>• {d}</div>
                    ))}
                  </div>
                )}
              </div>

              {/* ANALYSE DES DIVERGENCES : POISSON / ML / MONTE-CARLO / ELO */}
              {activeResult.comparator.coreEngineDivergences && activeResult.comparator.coreEngineDivergences.length > 0 && (
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-1.5">
                  <div className="text-[9.5px] font-black text-[#f5d77f]">
                    Analyse des divergences : Poisson / ML / Monte-Carlo / Elo
                  </div>
                  <div className="space-y-1.5">
                    {activeResult.comparator.coreEngineDivergences.map((pair) => {
                      const sevCls =
                        pair.severity === 'ALIGNÉ'
                          ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                          : pair.severity === 'MODÉRÉ'
                            ? 'bg-amber-950/60 text-amber-300 border-amber-700/50'
                            : 'bg-red-950/60 text-red-300 border-red-800/50';
                      return (
                        <div key={pair.pairLabel} className="bg-[#0e0e14] border border-[#242016] rounded-lg p-2 space-y-1 text-[8px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white truncate">{pair.pairLabel}</span>
                            <span className={`text-[7px] font-black px-1.5 py-0.5 rounded border shrink-0 ${sevCls}`}>
                              {pair.severity}
                            </span>
                          </div>
                          <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[7.5px] text-gray-300">
                            <span>Δ1: <strong className="text-[#f5d77f]">{pair.delta1Pct.toFixed(1)} pts</strong></span>
                            <span>ΔN: <strong>{pair.deltaXPct.toFixed(1)} pts</strong></span>
                            <span>Δ2: <strong className="text-[#f5d77f]">{pair.delta2Pct.toFixed(1)} pts</strong></span>
                            <span>JSD: <strong>{pair.jsd.toFixed(3)}</strong></span>
                            <span>Fav.: <strong>{pair.engineA.fav} vs {pair.engineB.fav}</strong></span>
                          </div>
                          <div className="text-[7.5px] text-gray-400 leading-snug">{pair.explanation}</div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {activeResult.engines.map((eng) => {
                const isExpanded = expandedScoresEngineId === eng.id;
                const mlVal = eng.id === 'MACHINE_LEARNING'
                  ? (eng.diagnostics?.chronologicalValidation as {
                      sampleCount?: number;
                      brier?: number | null;
                      logLoss?: number | null;
                      baselineBrier?: number | null;
                      baselineLogLoss?: number | null;
                      brierSkillScore?: number | null;
                      validationStatus?: string;
                    } | undefined)
                  : undefined;
                return (
                  <div
                    key={eng.id}
                    className={`bg-[#14141c] border rounded-xl p-2.5 space-y-1.5 ${
                      eng.available ? 'border-[#2f291c]' : 'border-red-900/40 opacity-85'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <div className="flex items-center gap-1.5">
                          <span className="inline-flex items-center justify-center w-4 h-4 rounded bg-[#d4af37]/20 border border-[#d4af37]/50 text-[#f5d77f] text-[9px] font-black">
                            {eng.code}
                          </span>
                          <span className="font-bold text-[10px] text-white truncate">{eng.name}</span>
                        </div>
                        <div className="text-[8.5px] text-gray-400 mt-0.5">
                          Famille {eng.family} • Indépendance {(eng.independenceFactor * 100).toFixed(0)}% • Qualité {eng.qualityScore}/100
                        </div>
                      </div>
                      <span className={`text-[8px] font-black px-1.5 py-0.5 rounded border shrink-0 ${availabilityBadgeClass(eng.dataAvailabilityStatus)}`}>
                        {eng.dataAvailabilityStatus}
                      </span>
                    </div>

                    {eng.available ? (
                      <>
                        <div className="grid grid-cols-5 gap-1 text-center text-[9px]">
                          <div className="bg-[#0e0e14] rounded py-1 border border-[#242016]">
                            <div className="text-[7.5px] text-gray-400">1</div>
                            <div className="font-black text-[#f5d77f]">{formatPct(eng.prob1)}</div>
                          </div>
                          <div className="bg-[#0e0e14] rounded py-1 border border-[#242016]">
                            <div className="text-[7.5px] text-gray-400">N</div>
                            <div className="font-black text-white">{formatPct(eng.probX)}</div>
                          </div>
                          <div className="bg-[#0e0e14] rounded py-1 border border-[#242016]">
                            <div className="text-[7.5px] text-gray-400">2</div>
                            <div className="font-black text-[#f5d77f]">{formatPct(eng.prob2)}</div>
                          </div>
                          <div className="bg-[#0e0e14] rounded py-1 border border-[#242016]">
                            <div className="text-[7.5px] text-gray-400">BTTS</div>
                            <div className="font-bold text-gray-200">{formatPct(eng.bttsYes)}</div>
                          </div>
                          <div className="bg-[#0e0e14] rounded py-1 border border-[#242016]">
                            <div className="text-[7.5px] text-gray-400">+2.5</div>
                            <div className="font-bold text-gray-200">{formatPct(eng.over2_5)}</div>
                          </div>
                        </div>
                        <div className="text-[8.5px] text-gray-300 leading-snug">{eng.summaryNote}</div>

                        {/* Validation chronologique dédiée Moteur B (ML vs référence naïve) */}
                        {mlVal && mlVal.sampleCount !== undefined && (
                          <div className="bg-[#0e0e14] border border-[#2a2417] rounded-lg p-1.5 text-[7.5px] space-y-1">
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-bold text-[#f5d77f]">Validation chronologique 80/20 (n={mlVal.sampleCount})</span>
                              <span
                                className={`px-1.5 py-0.5 rounded border font-black text-[7px] ${
                                  mlVal.validationStatus === 'VALIDÉ_SUPÉRIEUR'
                                    ? 'bg-emerald-950/60 text-emerald-300 border-emerald-700/50'
                                    : 'bg-amber-950/60 text-amber-300 border-amber-700/50'
                                }`}
                              >
                                {mlVal.validationStatus || 'NON_ÉVALUÉ'}
                              </span>
                            </div>
                            <div className="grid grid-cols-4 gap-1 text-center text-gray-300">
                              <div className="bg-[#14141c] rounded py-0.5">
                                <div className="text-[6.5px] text-gray-400">Brier ML</div>
                                <div className="font-bold text-white">{mlVal.brier !== null && mlVal.brier !== undefined ? mlVal.brier.toFixed(4) : '—'}</div>
                              </div>
                              <div className="bg-[#14141c] rounded py-0.5">
                                <div className="text-[6.5px] text-gray-400">Réf. naïve</div>
                                <div className="font-bold text-gray-200">{mlVal.baselineBrier !== null && mlVal.baselineBrier !== undefined ? mlVal.baselineBrier.toFixed(4) : '—'}</div>
                              </div>
                              <div className="bg-[#14141c] rounded py-0.5">
                                <div className="text-[6.5px] text-gray-400">BSS</div>
                                <div className={`font-bold ${(mlVal.brierSkillScore ?? -1) > 0 ? 'text-emerald-300' : 'text-amber-300'}`}>
                                  {mlVal.brierSkillScore !== null && mlVal.brierSkillScore !== undefined ? `${(mlVal.brierSkillScore * 100).toFixed(1)}%` : '—'}
                                </div>
                              </div>
                              <div className="bg-[#14141c] rounded py-0.5">
                                <div className="text-[6.5px] text-gray-400">LogLoss</div>
                                <div className="font-bold text-white">{mlVal.logLoss !== null && mlVal.logLoss !== undefined ? mlVal.logLoss.toFixed(4) : '—'}</div>
                              </div>
                            </div>
                          </div>
                        )}

                        {eng.top10Scores.length > 0 && (
                          <div>
                            <button
                              type="button"
                              onClick={() => setExpandedScoresEngineId(isExpanded ? null : eng.id)}
                              className="text-[8.5px] font-bold text-[#f5d77f] underline"
                            >
                              {isExpanded ? 'Masquer Top 10 scores exacts' : 'Voir Top 10 scores exacts'}
                            </button>
                            {isExpanded && (
                              <div className="grid grid-cols-5 gap-1 mt-1.5">
                                {eng.top10Scores.map((s) => (
                                  <div key={s.score} className="bg-[#0c0c11] border border-[#26221a] rounded py-1 text-center">
                                    <div className="text-[9px] font-black text-white">{s.score}</div>
                                    <div className="text-[7.5px] text-[#f5d77f]">{s.probabilityPct.toFixed(1)}%</div>
                                  </div>
                                ))}
                              </div>
                            )}
                          </div>
                        )}
                      </>
                    ) : (
                      <div className="text-[8.5px] text-red-200 bg-red-950/30 border border-red-900/40 rounded-lg p-2">
                        {eng.unavailableReason || 'Données réelles insuffisantes ou indisponibles.'}
                      </div>
                    )}

                    {/* Diagnostic source uniforme */}
                    {eng.sourceDiagnostic && (
                      <div className="bg-[#0c0c11] border border-[#221f18] rounded-lg px-2 py-1.5 text-[7.5px] text-gray-400 space-y-0.5">
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate"><strong className="text-gray-300">Source :</strong> {eng.sourceDiagnostic.source}</span>
                          <span className="shrink-0 font-bold text-gray-200">
                            {eng.sourceDiagnostic.dataCount} {eng.sourceDiagnostic.dataUnit}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-2">
                          <span className="truncate">
                            <strong className="text-gray-300">Maj UTC :</strong>{' '}
                            {eng.sourceDiagnostic.lastFetchedAtUtc ? eng.sourceDiagnostic.lastFetchedAtUtc.slice(0, 19).replace('T', ' ') : 'Non récupéré'}
                          </span>
                          <span className={`font-black shrink-0 ${eng.sourceDiagnostic.status === 'DISPONIBLE' ? 'text-emerald-300' : eng.sourceDiagnostic.status === 'PARTIEL' ? 'text-amber-300' : 'text-red-300'}`}>
                            {eng.sourceDiagnostic.status}
                          </span>
                        </div>
                        {eng.sourceDiagnostic.error && (
                          <div className="text-amber-200/90 leading-snug">
                            <strong className="text-amber-300">Diagnostic :</strong> {eng.sourceDiagnostic.error}
                          </div>
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
            </>
          )}
        </div>
      )}

      {/* ================= VUE 3 : RAPPORT FINAL COMBINÉ ================= */}
      {subView === 'COMBINED' && (
        <div className="space-y-2.5">
          {!activeResult ? (
            <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-4 text-center text-gray-400 text-[10px]">
              Aucun rapport combiné actif. Lancez d’abord une analyse dans l’onglet <span className="text-[#f5d77f] font-bold">Analyse</span>.
            </div>
          ) : (() => {
            const rep = activeResult.combinedReport;
            return (
              <>
                <div className="bg-[#14141c] border border-[#d4af37]/50 rounded-xl p-3 space-y-2">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <div className="text-[11px] font-black text-[#f5d77f]">
                        {activeResult.match.homeTeamName} vs {activeResult.match.awayTeamName}
                      </div>
                      <div className="text-[9px] text-gray-300 mt-0.5">{rep.recommendedLabel}</div>
                    </div>
                    <span className={`text-[9px] font-black px-2 py-1 rounded border shrink-0 ${decisionBadgeClass(rep.decision)}`}>
                      {rep.decision}
                    </span>
                  </div>

                  <div className="grid grid-cols-3 gap-1.5 text-center">
                    <div className="bg-[#0d0d12] border border-[#2a2417] rounded-lg py-1.5">
                      <div className="text-[8px] text-gray-400">1</div>
                      <div className="text-[13px] font-black text-[#f5d77f]">{formatPct(rep.prob1)}</div>
                    </div>
                    <div className="bg-[#0d0d12] border border-[#2a2417] rounded-lg py-1.5">
                      <div className="text-[8px] text-gray-400">N</div>
                      <div className="text-[13px] font-black text-white">{formatPct(rep.probX)}</div>
                    </div>
                    <div className="bg-[#0d0d12] border border-[#2a2417] rounded-lg py-1.5">
                      <div className="text-[8px] text-gray-400">2</div>
                      <div className="text-[13px] font-black text-[#f5d77f]">{formatPct(rep.prob2)}</div>
                    </div>
                  </div>

                  {rep.prob1 !== null && rep.probX !== null && rep.prob2 !== null && (
                    <div className="grid grid-cols-3 gap-1.5 text-center text-[9px]">
                      <div className="bg-[#0e0e14] border border-[#242016] rounded py-1">
                        <span className="text-gray-400">1X : </span>
                        <span className="font-bold text-emerald-300">{formatPct(rep.prob1 + rep.probX)}</span>
                      </div>
                      <div className="bg-[#0e0e14] border border-[#242016] rounded py-1">
                        <span className="text-gray-400">12 : </span>
                        <span className="font-bold text-white">{formatPct(rep.prob1 + rep.prob2)}</span>
                      </div>
                      <div className="bg-[#0e0e14] border border-[#242016] rounded py-1">
                        <span className="text-gray-400">X2 : </span>
                        <span className="font-bold text-emerald-300">{formatPct(rep.probX + rep.prob2)}</span>
                      </div>
                    </div>
                  )}

                  <div className="bg-[#101016] border border-[#2a2417] rounded-lg p-2 flex items-center justify-between gap-2">
                    <div>
                      <div className="text-[8.5px] text-gray-400">Indice de confiance indépendant (≠ probabilité)</div>
                      <div className="text-[10px] font-bold text-white">{rep.confidenceLabel}</div>
                      {rep.calibrationApplied && (
                        <div className="text-[7.5px] text-gray-400 mt-0.5">
                          Calibration T : 1N2={rep.calibrationApplied.temperature1N2.toFixed(2)} • O2.5={rep.calibrationApplied.temperatureO25.toFixed(2)} • BTTS={rep.calibrationApplied.temperatureBtts.toFixed(2)}
                        </div>
                      )}
                    </div>
                    <div className="text-[14px] font-black text-[#f5d77f]">{rep.independentConfidenceScore}/100</div>
                  </div>

                  {rep.confidenceBreakdown && (
                    <div className="grid grid-cols-3 gap-1 text-center text-[7.5px]">
                      <div className="bg-[#0e0e14] border border-[#242016] rounded p-1">
                        <div className="text-gray-400">Qualité (×0.65)</div>
                        <div className="font-bold text-white">+{rep.confidenceBreakdown.meanQualityPts.toFixed(1)}</div>
                      </div>
                      <div className="bg-[#0e0e14] border border-[#242016] rounded p-1">
                        <div className="text-gray-400">Couverture</div>
                        <div className="font-bold text-emerald-300">+{rep.confidenceBreakdown.engineCoveragePts.toFixed(1)}</div>
                      </div>
                      <div className="bg-[#0e0e14] border border-[#242016] rounded p-1">
                        <div className="text-gray-400">Pénalité désaccord</div>
                        <div className="font-bold text-amber-300">-{rep.confidenceBreakdown.appliedPenaltyPts.toFixed(1)}</div>
                      </div>
                    </div>
                  )}

                  {rep.divergenceAlert?.active && (
                    <div
                      className={`rounded-lg p-2 border text-[9px] font-bold leading-snug ${
                        rep.divergenceAlert.blocked
                          ? 'bg-red-950/50 border-red-700/70 text-red-200'
                          : 'bg-amber-950/50 border-amber-700/70 text-amber-200'
                      }`}
                    >
                      <div>
                        ⚠ {rep.divergenceAlert.label || 'ALERTE DIVERGENCE'} ({rep.divergenceAlert.severity})
                        {rep.divergenceAlert.blocked ? ' — SÉLECTION VIP BLOQUÉE' : ' — CONFIANCE RÉDUITE'}
                      </div>
                      {rep.divergenceAlert.reason && (
                        <div className="font-normal mt-0.5">{rep.divergenceAlert.reason}</div>
                      )}
                    </div>
                  )}

                  <div className="text-[9px] text-gray-200 leading-snug bg-[#101016] border border-[#242016] rounded-lg p-2">
                    {rep.conclusion}
                  </div>
                  <div className="flex items-center justify-between text-[7.5px] text-gray-400 pt-0.5">
                    <span>
                      Base : <strong className="text-emerald-300">{rep.primaryEnginesUsedCount ?? activeResult.comparator.fullyAvailableEnginesCount ?? activeResult.comparator.availableEnginesCount} moteur(s) DISPONIBLE</strong> (consensus principal)
                    </span>
                    <span className="text-amber-300 font-bold">
                      {rep.partialSignalsCount ?? activeResult.comparator.partialEnginesCount ?? 0} signal/signaux PARTIEL hors vote
                    </span>
                  </div>
                </div>

                {/* Signaux complémentaires PARTIEL (affichés séparément du consensus principal) */}
                {activeResult.comparator.partialSignalsSummary && activeResult.comparator.partialSignalsSummary.enginesCount > 0 && (
                  <div className="bg-[#14141c] border border-amber-700/45 rounded-xl p-2.5 space-y-1.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="text-[9.5px] font-black text-amber-300">
                        Signaux complémentaires (PARTIEL — exclus du consensus principal)
                      </div>
                      <span className="text-[7.5px] font-black px-1.5 py-0.5 rounded bg-amber-950/60 border border-amber-700/50 text-amber-200 shrink-0">
                        {activeResult.comparator.partialSignalsSummary.enginesCount} PARTIEL
                      </span>
                    </div>
                    <div className="space-y-1">
                      {activeResult.comparator.partialSignalsSummary.signals.map((sig) => (
                        <div key={sig.id} className="bg-[#0e0e14] border border-[#2a2417] rounded-lg px-2 py-1.5 text-[8px] space-y-0.5">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-bold text-white truncate">[{sig.code}] {sig.name}</span>
                            <span className="font-black text-amber-300 shrink-0">
                              {formatPct(sig.prob1)} / {formatPct(sig.probX)} / {formatPct(sig.prob2)} (fav. {sig.favorite ?? '—'})
                            </span>
                          </div>
                          <div className="text-[7.5px] text-gray-400">{sig.reason}</div>
                        </div>
                      ))}
                    </div>
                    {activeResult.comparator.crossGroupDivergences && activeResult.comparator.crossGroupDivergences.length > 0 && (
                      <div className="bg-amber-950/35 border border-amber-800/40 rounded p-1.5 text-[7.5px] text-amber-200 space-y-0.5">
                        {activeResult.comparator.crossGroupDivergences.map((msg, i) => (
                          <div key={i}>• {msg}</div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* Top 10 scores exacts cohérents */}
                {rep.coherentTop10Scores.length > 0 && (
                  <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-1.5">
                    <div className="text-[9.5px] font-black text-[#f5d77f]">Top 10 scores exacts cohérents</div>
                    <div className="grid grid-cols-5 gap-1">
                      {rep.coherentTop10Scores.map((s, idx) => (
                        <div
                          key={s.score}
                          className={`rounded py-1 text-center border ${
                            idx === 0 ? 'bg-[#251f10] border-[#d4af37]/70' : 'bg-[#0e0e14] border-[#26221a]'
                          }`}
                        >
                          <div className="text-[9px] font-black text-white">{s.score}</div>
                          <div className="text-[7.5px] text-[#f5d77f]">{s.probabilityPct.toFixed(1)}%</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {/* BTTS + Over/Under 0.5 à 4.5 */}
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-2">
                  <div className="flex items-center justify-between text-[9.5px]">
                    <span className="font-black text-[#f5d77f]">BTTS (Les deux équipes marquent)</span>
                    <span className="font-bold text-white">
                      Oui {formatPct(rep.bttsYes)} • Non {formatPct(rep.bttsNo)}
                    </span>
                  </div>
                  {rep.overUnderLines.length > 0 && (
                    <div className="grid grid-cols-5 gap-1 text-center text-[8.5px]">
                      {rep.overUnderLines.map((l) => (
                        <div key={l.line} className="bg-[#0e0e14] border border-[#26221a] rounded py-1 px-0.5">
                          <div className="text-gray-400">±{l.line}</div>
                          <div className="font-bold text-emerald-300">+{l.overPct.toFixed(0)}%</div>
                          <div className="text-gray-400">-{l.underPct.toFixed(0)}%</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                {/* Handicaps & 1ère mi-temps */}
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-2">
                  <div className="text-[9.5px] font-black text-[#f5d77f]">Handicaps (Asiatique & Européen)</div>
                  {rep.handicapSummary.available ? (
                    <div className="space-y-1.5 text-[8.5px]">
                      {rep.handicapSummary.bestAsianLabel && (
                        <div className="bg-[#0e0e14] border border-[#2a2417] rounded p-1.5">
                          <span className="font-bold text-white">{rep.handicapSummary.bestAsianLabel}</span>
                          {rep.handicapSummary.bestAsianDetail && (
                            <span className="text-gray-400"> — {rep.handicapSummary.bestAsianDetail}</span>
                          )}
                        </div>
                      )}
                      {rep.handicapSummary.europeanSummary.slice(0, 4).map((eh, i) => (
                        <div key={i} className="flex items-center justify-between bg-[#0e0e14] rounded px-2 py-1 border border-[#221f18]">
                          <span className="text-gray-300 font-semibold">{eh.displayLabel}</span>
                          <span className="text-[#f5d77f] font-bold">
                            {eh.homePct.toFixed(1)}% / {eh.drawPct.toFixed(1)}% / {eh.awayPct.toFixed(1)}%
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="text-[8.5px] text-gray-400">Handicaps non calculables sans distribution Poisson complète.</div>
                  )}

                  <div className="border-t border-[#242016] pt-2 space-y-1">
                    <div className="text-[9.5px] font-black text-[#f5d77f]">1ère mi-temps (données officielles uniquement)</div>
                    {rep.halfTimeSummary.available ? (
                      <div className="text-[8.5px] text-gray-200">
                        1MT : {formatPct(rep.halfTimeSummary.prob1)} / {formatPct(rep.halfTimeSummary.probX)} / {formatPct(rep.halfTimeSummary.prob2)}
                        {' • '}+0.5 MT : {formatPct(rep.halfTimeSummary.over0_5)}
                        {' • '}BTTS MT : {formatPct(rep.halfTimeSummary.bttsYes)}
                      </div>
                    ) : (
                      <div className="text-[8.5px] text-gray-400">{rep.halfTimeSummary.note}</div>
                    )}
                  </div>
                </div>

                {/* Pondération anti-double-comptage */}
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-1.5">
                  <div className="text-[9.5px] font-black text-[#f5d77f]">Pondération anti-double-comptage</div>
                  <div className="space-y-1">
                    {rep.modelWeights.map((w) => (
                      <div key={w.id} className="flex items-center justify-between text-[8.5px] bg-[#0e0e14] rounded px-2 py-1 border border-[#221f18]">
                        <div className="min-w-0 pr-2">
                          <div className="font-bold text-white truncate">{w.name}</div>
                          <div className="text-[7.5px] text-gray-400 truncate">{w.reason}</div>
                        </div>
                        <span className="font-black text-[#f5d77f] shrink-0">{w.normalizedWeightPct.toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                  <div className="text-[8px] text-gray-400 leading-snug">{rep.doubleCountingMitigationNote}</div>
                  {rep.mathAudit && (
                    <div className="bg-[#0e0e14] border border-[#242016] rounded-lg p-2 space-y-1 text-[7.5px]">
                      <div className="font-bold text-[#f5d77f]">Vérification mathématique</div>
                      <div className="flex justify-between text-gray-300">
                        <span>Somme des poids / 1N2</span>
                        <span className="font-bold text-white">
                          {rep.mathAudit.weightsSumPct.toFixed(1)}% / {rep.mathAudit.sumCheck1N2Pct !== null ? `${rep.mathAudit.sumCheck1N2Pct.toFixed(1)}%` : '—'}
                        </span>
                      </div>
                      {rep.mathAudit.weightedProb1CheckPct !== null && (
                        <div className="flex justify-between text-gray-300">
                          <span>Somme pondérée brute (avant T)</span>
                          <span className="font-semibold text-gray-200">
                            {rep.mathAudit.weightedProb1CheckPct.toFixed(1)}% / {rep.mathAudit.weightedProbXCheckPct?.toFixed(1)}% / {rep.mathAudit.weightedProb2CheckPct?.toFixed(1)}%
                          </span>
                        </div>
                      )}
                      <div className="flex justify-between text-gray-400">
                        <span>Écart calibration T={rep.mathAudit.temperatureApplied1N2.toFixed(2)} • Anti-corr</span>
                        <span>
                          {rep.mathAudit.maxDeltaVsCombinedPct !== null ? `${rep.mathAudit.maxDeltaVsCombinedPct.toFixed(1)} pts` : '—'} • {rep.mathAudit.doubleCountingMitigated ? `${rep.mathAudit.correlationPenaltyAppliedCount} pén.` : 'Non'}
                        </span>
                      </div>
                    </div>
                  )}
                </div>

                {/* Forces, limites & désaccords */}
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-2 text-[8.5px]">
                  {rep.strengths.length > 0 && (
                    <div>
                      <div className="font-bold text-emerald-300 flex items-center gap-1 mb-0.5">
                        <CheckCircle2 className="w-3 h-3" /> Forces
                      </div>
                      {rep.strengths.map((s, i) => <div key={i} className="text-gray-300">• {s}</div>)}
                    </div>
                  )}
                  {rep.weaknesses.length > 0 && (
                    <div>
                      <div className="font-bold text-amber-300 flex items-center gap-1 mb-0.5">
                        <ShieldAlert className="w-3 h-3" /> Limites
                      </div>
                      {rep.weaknesses.map((w, i) => <div key={i} className="text-gray-300">• {w}</div>)}
                    </div>
                  )}
                  {rep.disagreements.length > 0 && (
                    <div>
                      <div className="font-bold text-red-300 flex items-center gap-1 mb-0.5">
                        <AlertTriangle className="w-3 h-3" /> Désaccords relevés
                      </div>
                      {rep.disagreements.map((d, i) => <div key={i} className="text-red-200">• {d}</div>)}
                    </div>
                  )}
                </div>

                {/* H2H réel */}
                {activeResult.h2hRecords.length > 0 && (
                  <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-1">
                    <div className="text-[9.5px] font-black text-[#f5d77f]">Confrontations directes officielles (H2H)</div>
                    {activeResult.h2hRecords.map((h, i) => (
                      <div key={i} className="flex items-center justify-between text-[8.5px] bg-[#0e0e14] rounded px-2 py-1 border border-[#221f18]">
                        <span className="text-gray-300 truncate pr-2">
                          {h.utcDate.slice(0, 10)} • {h.competition} • {h.homeTeam} vs {h.awayTeam}
                        </span>
                        <span className="font-black text-[#f5d77f] shrink-0">{h.score}</span>
                      </div>
                    ))}
                  </div>
                )}

                <div className="text-[8px] text-gray-500 text-center px-2">{rep.disclaimer}</div>
              </>
            );
          })()}
        </div>
      )}

      {/* ================= VUE 4 : HISTORIQUE DES ANALYSES ================= */}
      {subView === 'HISTORY' && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-[9.5px] font-bold text-[#f5d77f]">
              Archives locales ({historyEntries.length}/{LAB_HISTORY_MAX})
            </span>
            {historyEntries.length > 0 && (
              <button
                type="button"
                onClick={clearHistory}
                className="text-[8.5px] text-red-300 flex items-center gap-1 hover:text-red-200"
              >
                <Trash2 className="w-3 h-3" /> Vider
              </button>
            )}
          </div>
          {historyEntries.length === 0 ? (
            <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-4 text-center text-gray-400 text-[10px]">
              Aucune analyse Laboratoire sauvegardée localement pour le moment.
            </div>
          ) : (
            historyEntries.map((entry) => (
              <div key={entry.key} className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2.5 space-y-1.5">
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <div className="font-bold text-[10px] text-white truncate">
                      {entry.result.match.homeTeamName} vs {entry.result.match.awayTeamName}
                    </div>
                    <div className="text-[8px] text-gray-400 flex items-center gap-1 mt-0.5">
                      <Clock className="w-2.5 h-2.5" />
                      {entry.savedAtUtc.slice(0, 16).replace('T', ' ')} UTC • {entry.result.comparator.availableEnginesCount}/7 moteurs
                    </div>
                  </div>
                  <span className={`text-[8px] font-black px-1.5 py-0.5 rounded border shrink-0 ${decisionBadgeClass(entry.result.combinedReport.decision)}`}>
                    {entry.result.combinedReport.decision}
                  </span>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setActiveResult(entry.result);
                      setActiveHistoryCount(entry.finishedHistoryUsedCount);
                      setSubView('COMBINED');
                    }}
                    className="text-[8.5px] font-bold text-[#f5d77f] bg-[#231f14] border border-[#d4af37]/40 rounded px-2.5 py-1"
                  >
                    Rouvrir le rapport
                  </button>
                  <button
                    type="button"
                    onClick={() => removeHistoryEntry(entry.key)}
                    className="text-[8.5px] text-red-300 px-2 py-1"
                  >
                    Supprimer
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      )}

      {/* ================= VUE 5 : PERFORMANCES & BACKTESTS ================= */}
      {subView === 'BACKTESTS' && (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between gap-2">
            <div className="text-[9.5px] font-bold text-[#f5d77f] flex items-center gap-1.5">
              <Activity className="w-3.5 h-3.5" />
              Backtest walk-forward (zéro fuite future)
            </div>
            <button
              type="button"
              disabled={backtestLoading}
              onClick={() => void loadLabBacktest(true)}
              className="flex items-center gap-1 bg-[#1e1b13] border border-[#d4af37]/50 text-[#f5d77f] text-[8.5px] font-bold px-2 py-1 rounded-lg disabled:opacity-50"
            >
              <RefreshCw className={`w-3 h-3 ${backtestLoading ? 'animate-spin' : ''}`} />
              Recalculer
            </button>
          </div>

          {backtestLoading && (
            <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-4 flex items-center justify-center gap-2 text-[#f5d77f] text-[10px]">
              <Loader2 className="w-4 h-4 animate-spin" />
              Évaluation chronologique des 7 moteurs…
            </div>
          )}

          {backtestError && (
            <div className="bg-red-950/50 border border-red-700/50 rounded-xl p-2.5 text-[9px] text-red-200 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-red-400" />
              <span>{backtestError}</span>
            </div>
          )}

          {backtestData && (
            <>
              {backtestData.warning && (
                <div className="bg-amber-950/40 border border-amber-700/50 rounded-xl p-2 text-[8.5px] text-amber-200">
                  {backtestData.warning}
                </div>
              )}

              <div className="grid grid-cols-3 gap-1.5 text-center text-[8.5px]">
                <div className="bg-[#14141c] border border-[#2a2417] rounded-lg p-1.5">
                  <div className="text-gray-400">Matchs source</div>
                  <div className="font-black text-white text-[11px]">{backtestData.totalFinishedMatchesInput}</div>
                </div>
                <div className="bg-[#14141c] border border-[#2a2417] rounded-lg p-1.5">
                  <div className="text-gray-400">Évalués</div>
                  <div className="font-black text-[#f5d77f] text-[11px]">{backtestData.eligibleTargetsCount}</div>
                </div>
                <div className="bg-[#14141c] border border-[#2a2417] rounded-lg p-1.5">
                  <div className="text-gray-400">Échantillon</div>
                  <div className={`font-black text-[10px] ${backtestData.sampleAdequateForConclusions ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {backtestData.sampleAdequateForConclusions ? 'SUFFISANT' : 'LIMITÉ'}
                  </div>
                </div>
              </div>

              {(backtestData.engineVersion || backtestData.cacheHit !== undefined) && (
                <div className="flex items-center justify-between text-[7.5px] text-gray-400 px-1">
                  <span>{backtestData.engineVersion || 'Lab V2.1'}</span>
                  <span className={backtestData.cacheHit ? 'text-sky-300 font-bold' : 'text-emerald-300 font-bold'}>
                    {backtestData.cacheHit
                      ? `CACHE (${backtestData.cacheAgeSeconds ?? 0}s)`
                      : 'CALCUL LIVE'}
                  </span>
                </div>
              )}

              {backtestData.dataPeriod && (
                <div className="bg-[#12121a] border border-[#242016] rounded-lg px-2 py-1.5 text-[7.5px] text-gray-300 space-y-0.5">
                  <div>
                    <span className="text-[#f5d77f] font-bold">Période source : </span>
                    {backtestData.dataPeriod.fromUtc ? backtestData.dataPeriod.fromUtc.slice(0, 10) : '—'} → {backtestData.dataPeriod.toUtc ? backtestData.dataPeriod.toUtc.slice(0, 10) : '—'}
                    {backtestData.dataPeriod.spanDays !== null ? ` (${backtestData.dataPeriod.spanDays} j)` : ''}
                  </div>
                  {backtestData.dataPeriod.evaluatedFromUtc && (
                    <div className="text-gray-400">
                      Cibles évaluées : {backtestData.dataPeriod.evaluatedFromUtc.slice(0, 10)} → {backtestData.dataPeriod.evaluatedToUtc?.slice(0, 10)}
                    </div>
                  )}
                </div>
              )}

              {backtestData.roiSummary && (
                <div className="bg-[#12121a] border border-amber-800/40 rounded-lg px-2 py-1.5 text-[7.5px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-amber-300">ROI historique</span>
                    <span className="font-black text-amber-200">{backtestData.roiSummary.roiPct !== null ? `${backtestData.roiSummary.roiPct.toFixed(1)}%` : 'INDISPONIBLE'}</span>
                  </div>
                  <div className="text-gray-400 mt-0.5 leading-snug">{backtestData.roiSummary.reason}</div>
                </div>
              )}

              {/* Référence simple + garde-fou d'honnêteté */}
              {backtestData.baselineReference && (
                <div className="bg-[#12121a] border border-[#2a2417] rounded-xl p-2 space-y-1">
                  <div className="flex items-center justify-between gap-2 text-[8.5px]">
                    <span className="font-black text-gray-200">Référence simple (baseline)</span>
                    <span className={`font-bold px-1.5 py-0.5 rounded border text-[7.5px] ${
                      backtestData.superiorityClaimAllowed
                        ? 'bg-emerald-950/70 text-emerald-300 border-emerald-700/60'
                        : 'bg-amber-950/60 text-amber-300 border-amber-700/60'
                    }`}>
                      {backtestData.superiorityClaimAllowed ? 'SUPÉRIORITÉ PROUVÉE' : 'PRUDENCE REQUISE'}
                    </span>
                  </div>
                  <div className="text-[8px] text-gray-300">
                    Brier {formatNum(backtestData.baselineReference.brier1N2, 4)} • LL {formatNum(backtestData.baselineReference.logLoss1N2, 4)} • Hit {formatPct(backtestData.baselineReference.hitRate1N2Pct)} • O2.5 {formatNum(backtestData.baselineReference.brierOver2_5, 4)} • BTTS {formatNum(backtestData.baselineReference.brierBtts, 4)}
                  </div>
                  {backtestData.baselineComparisonSummary && (
                    <div className="text-[8px] text-[#f5d77f] leading-snug">{backtestData.baselineComparisonSummary}</div>
                  )}
                </div>
              )}

              {/* Tableau par moteur */}
              <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1.5 overflow-x-auto">
                <div className="text-[9px] font-black text-[#f5d77f]">Par moteur (BSS &gt; 0 = bat la référence simple)</div>
                <table className="w-full text-[7.5px] border-collapse min-w-[330px]">
                  <thead>
                    <tr className="text-gray-400 border-b border-[#242016]">
                      <th className="text-left py-1 pr-1">Moteur</th>
                      <th className="text-right px-0.5">n</th>
                      <th className="text-right px-0.5">Brier</th>
                      <th className="text-right px-0.5">BSS</th>
                      <th className="text-right px-0.5">LL</th>
                      <th className="text-right pl-0.5">ECE</th>
                    </tr>
                  </thead>
                  <tbody>
                    {backtestData.engines.map((em) => {
                      const bss = em.brierSkillScore1N2;
                      return (
                        <tr key={em.id} className={`border-b border-[#1c1a14] ${em.id === 'COMBINED_LAB' ? 'bg-[#1f1b10] font-bold text-[#f5d77f]' : 'text-gray-200'}`}>
                          <td className="py-1 pr-1 truncate max-w-[115px]">{em.name}</td>
                          <td className="text-right px-0.5">{em.evaluatedCount}</td>
                          <td className="text-right px-0.5">{formatNum(em.brier1N2, 4)}</td>
                          <td className={`text-right px-0.5 ${bss !== null && bss !== undefined ? (bss > 0 ? 'text-emerald-300' : 'text-red-300') : ''}`}>
                            {bss !== null && bss !== undefined ? `${bss > 0 ? '+' : ''}${(bss * 100).toFixed(1)}%` : '—'}
                          </td>
                          <td className="text-right px-0.5">{formatNum(em.logLoss1N2, 4)}</td>
                          <td className="text-right pl-0.5">{em.ecePct !== null && em.ecePct !== undefined ? `${em.ecePct.toFixed(1)}%` : (em.avgCalibrationGapPct !== null ? `${em.avgCalibrationGapPct.toFixed(1)}%` : '—')}</td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Pondération Simplex dynamique */}
              {backtestData.dynamicWeightsSnapshot && backtestData.dynamicWeightsSnapshot.length > 0 && (
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1">
                  <div className="text-[9px] font-black text-[#f5d77f]">Poids adaptatifs (Simplex-LogLoss)</div>
                  <div className="grid grid-cols-2 gap-1 text-[8px]">
                    {backtestData.dynamicWeightsSnapshot.map((w) => (
                      <div key={w.id} className="bg-[#0e0e14] rounded px-2 py-1 border border-[#221f18] flex items-center justify-between gap-1">
                        <span className="text-gray-300 truncate">{w.id.replace('_ANALYSIS', '').replace('_DIXON_COLES', '-DC')}</span>
                        <span className="font-black text-[#f5d77f] shrink-0">{w.normalizedWeightPct.toFixed(1)}%</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Scores exacts & Handicaps */}
              {(backtestData.exactScoreSummary || backtestData.handicapMarketsSummary) && (
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1 text-[8px]">
                  <div className="text-[9px] font-black text-[#f5d77f]">Scores exacts &amp; Handicaps</div>
                  {backtestData.exactScoreSummary && backtestData.exactScoreSummary.count > 0 && (
                    <div className="text-gray-300">
                      Scores ({backtestData.exactScoreSummary.count} matchs) : Top1 {formatPct(backtestData.exactScoreSummary.top1HitPct)} • Top3 {formatPct(backtestData.exactScoreSummary.top3HitPct)} • Top5 {formatPct(backtestData.exactScoreSummary.top5HitPct)} • Top10 {formatPct(backtestData.exactScoreSummary.top10HitPct)} • {backtestData.exactScoreSummary.uniqueTop1Scores} scores #1 distincts
                    </div>
                  )}
                  {backtestData.handicapMarketsSummary && (
                    <div className="text-gray-400">
                      AH0 ({backtestData.handicapMarketsSummary.asianHandicap0.settledCount}R/{backtestData.handicapMarketsSummary.asianHandicap0.pushCount}P) : {formatPct(backtestData.handicapMarketsSummary.asianHandicap0.hitRatePct)}
                      {' • '}AH-0.5 : {formatPct(backtestData.handicapMarketsSummary.asianHandicapMinus05.hitRatePct)}
                      {' • '}EH-1 : {formatPct(backtestData.handicapMarketsSummary.europeanHandicapMinus1.hitRatePct)}
                    </div>
                  )}
                </div>
              )}

              {/* Par marché */}
              {backtestData.byMarket.length > 0 && (
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1">
                  <div className="text-[9px] font-black text-[#f5d77f]">Par marché</div>
                  {backtestData.byMarket.map((mk) => (
                    <div key={mk.market} className="flex items-center justify-between text-[8px] bg-[#0e0e14] rounded px-2 py-1 border border-[#221f18]">
                      <span className="font-semibold text-white">{mk.market} ({mk.evaluatedCount} matchs)</span>
                      <span className="text-gray-300">
                        {mk.baselineBrier !== null && mk.baselineBrier !== undefined ? `Base ${formatNum(mk.baselineBrier, 4)} • ` : ''}DC {formatNum(mk.poissonBrier, 4)} • Lab {formatNum(mk.combinedBrier, 4)}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Par compétition */}
              {backtestData.byCompetition.length > 0 && (
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1">
                  <div className="text-[9px] font-black text-[#f5d77f]">Par compétition</div>
                  {backtestData.byCompetition.map((c) => (
                    <div key={c.competitionCode} className="flex items-center justify-between text-[8px] bg-[#0e0e14] rounded px-2 py-1 border border-[#221f18]">
                      <span className="font-semibold text-white">{c.competitionCode} ({c.matchesCount} matchs)</span>
                      <span className="text-gray-300">
                        Lab {formatNum(c.combinedBrier1N2, 4)}
                        {c.brierSkillScore1N2 !== null && c.brierSkillScore1N2 !== undefined
                          ? ` • BSS ${c.brierSkillScore1N2 > 0 ? '+' : ''}${(c.brierSkillScore1N2 * 100).toFixed(1)}%`
                          : ''}
                        {` • ${formatPct(c.combinedHitRate1N2Pct)}`}
                      </span>
                    </div>
                  ))}
                </div>
              )}

              {/* Calibration par tranches */}
              {backtestData.calibrationBins && backtestData.calibrationBins.length > 0 && (
                <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1">
                  <div className="text-[9px] font-black text-[#f5d77f]">Calibration Combiné (tranches de fiabilité)</div>
                  <div className="grid grid-cols-5 gap-1 text-center text-[7.5px]">
                    {backtestData.calibrationBins.map((bin) => (
                      <div key={bin.rangeLabel} className="bg-[#0e0e14] border border-[#221f18] rounded p-1">
                        <div className="text-gray-400">{bin.rangeLabel}</div>
                        <div className="font-bold text-white">{bin.count} matchs</div>
                        <div className="text-[#f5d77f]">
                          {bin.avgPredictedPct !== null ? `${bin.avgPredictedPct.toFixed(0)}%` : '—'} / {bin.actualHitRatePct !== null ? `${bin.actualHitRatePct.toFixed(0)}%` : '—'}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Matrice de corrélation hors échantillon */}
              {backtestData.correlationMatrix && Object.keys(backtestData.correlationMatrix).length > 0 && (() => {
                const keys = Object.keys(backtestData.correlationMatrix);
                const shortKey = (k: string) =>
                  k === 'POISSON_DIXON_COLES' ? 'PDC' :
                  k === 'MONTE_CARLO' ? 'MC' :
                  k === 'MACHINE_LEARNING' ? 'ML' :
                  k === 'TACTICAL_ANALYSIS' ? 'TAC' :
                  k.slice(0, 3);
                return (
                  <div className="bg-[#14141c] border border-[#2a2417] rounded-xl p-2 space-y-1 overflow-x-auto">
                    <div className="text-[9px] font-black text-[#f5d77f]">Matrice de corrélation (hors échantillon)</div>
                    <table className="w-full text-[7.5px] border-collapse">
                      <thead>
                        <tr className="text-gray-400 border-b border-[#242016]">
                          <th className="text-left py-0.5 pr-1">Moteur</th>
                          {keys.map((col) => (
                            <th key={col} className="text-center px-1">{shortKey(col)}</th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {keys.map((row) => (
                          <tr key={row} className="border-b border-[#1c1a14] text-gray-200">
                            <td className="py-0.5 pr-1 font-bold text-gray-300">{shortKey(row)}</td>
                            {keys.map((col) => {
                              const val = backtestData.correlationMatrix?.[row]?.[col];
                              const cls =
                                row === col ? 'text-gray-500' :
                                val !== undefined && val >= 0.85 ? 'text-amber-300 font-bold' :
                                val !== undefined && val >= 0.6 ? 'text-white' : 'text-emerald-300';
                              return (
                                <td key={col} className={`text-center px-1 ${cls}`}>
                                  {val !== undefined ? val.toFixed(2) : '—'}
                                </td>
                              );
                            })}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                );
              })()}

              <div className="text-[8px] text-gray-500 text-center px-1">{backtestData.disclaimer}</div>
            </>
          )}
        </div>
      )}
    </div>
  );
};
