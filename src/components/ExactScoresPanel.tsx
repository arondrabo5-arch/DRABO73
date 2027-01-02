import { useEffect, useState, useCallback, useMemo } from 'react';
import {
  RefreshCw,
  Trophy,
  Activity,
  Clock,
  CheckCircle2,
  XCircle,
  AlertTriangle,
  Search,
  BarChart3,
} from 'lucide-react';

interface ScorePair {
  home: number | null;
  away: number | null;
}

interface ExactScoreCandidate {
  score: string;
  homeGoals: number;
  awayGoals: number;
  probabilityPct: number;
  label?: string;
}

interface ExactScoreEvaluation {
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

interface ExactScoreMatchItem {
  matchId: string;
  utcDate: string | null;
  ouagaDateKey?: string | null;
  kickoffTimeOuaga?: string | null;
  status: string;
  isLive: boolean;
  isFinished: boolean;
  competitionCode: string | null;
  competitionName: string | null;
  competitionEmblem?: string | null;
  homeTeam: { id: number | null; name: string; shortName?: string | null; crest: string | null };
  awayTeam: { id: number | null; name: string; shortName?: string | null; crest: string | null };
  score: {
    fullTime: ScorePair;
    fullTimeLabel: string;
    halfTime: ScorePair;
    halfTimeLabel: string;
    winner: string | null;
  };
  trackedPrediction?: {
    predictedAtUtc: string;
    mostLikelyScore: string | null;
    mostLikelyScorePct: number | null;
    top3Scores: ExactScoreCandidate[];
    probabilities1N2: { homeWinPct: number; drawPct: number; awayWinPct: number; checkSumPct: number } | null;
    evaluation: ExactScoreEvaluation | null;
  } | null;
}

interface ComparisonMetrics {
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

interface TrackedRecord {
  matchId: string;
  matchName: string;
  homeTeam: string;
  awayTeam: string;
  competitionName: string | null;
  utcDate: string | null;
  predictedAtUtc: string;
  prediction: {
    mostLikelyScore: string | null;
    mostLikelyScorePct: number | null;
    topScores: ExactScoreCandidate[];
    probabilities1N2: { homeWinPct: number; drawPct: number; awayWinPct: number } | null;
  };
  officialResult: {
    status: string;
    fullTime: ScorePair;
    halfTime: ScorePair;
  } | null;
  evaluation: ExactScoreEvaluation | null;
}

interface MatchDetailPayload {
  matchId: string;
  matchName: string;
  homeTeam: { id: number | null; name: string; crest: string | null };
  awayTeam: { id: number | null; name: string; crest: string | null };
  competitionName: string | null;
  utcDate: string | null;
  official: {
    status: string;
    isLive: boolean;
    isFinished: boolean;
    fullTime: ScorePair;
    fullTimeLabel: string;
    halfTime: ScorePair;
    halfTimeLabel: string;
  };
  prediction: {
    available: boolean;
    insufficientData: boolean;
    method: string;
    gridDimensions: string | null;
    lambdaHome: number | null;
    lambdaAway: number | null;
    expectedTotalGoals: number | null;
    topScores: ExactScoreCandidate[];
    mostLikelyScore: string | null;
    mostLikelyScorePct: number | null;
    probabilities1N2: { homeWinPct: number; drawPct: number; awayWinPct: number; checkSumPct: number } | null;
    btts: { yesPct: number; noPct: number; checkSumPct: number } | null;
    overUnderLines: Array<{ line: number; overPct: number; underPct: number }>;
    halfTimeAvailable: boolean;
    halfTimeTopScores: ExactScoreCandidate[];
    halfTimeNote: string;
    dataSamples: {
      homeMatchesCount: number | null;
      awayMatchesCount: number | null;
      homeHalfTimeCount: number | null;
      awayHalfTimeCount: number | null;
    };
  };
  evaluation: ExactScoreEvaluation | null;
  tracking?: { isTracked: boolean; savedNow: boolean; reason: string; predictedAtUtc: string | null };
  disclaimer: string;
}

interface ExactScoresPanelProps {
  apiBase: string;
}

const LIVE_STATUSES = new Set(['IN_PLAY', 'PAUSED', 'LIVE', 'EXTRA_TIME', 'PENALTY_SHOOTOUT']);
const FINISHED_STATUSES = new Set(['FINISHED', 'AWARDED']);

function fmtPct(v: number | null | undefined): string {
  if (v === null || v === undefined || !Number.isFinite(v)) return 'INDISPONIBLE';
  return `${v.toFixed(1)}%`;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return 'Date inconnue';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleString('fr-FR', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function statusBadgeInfo(status: string): { label: string; cls: string } {
  const s = (status || '').toUpperCase();
  if (s === 'PAUSED') return { label: 'MI-TEMPS', cls: 'bg-amber-500/20 text-amber-300 border-amber-500/40' };
  if (LIVE_STATUSES.has(s)) return { label: 'EN DIRECT', cls: 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40' };
  if (FINISHED_STATUSES.has(s)) return { label: 'TERMINÉ', cls: 'bg-gray-500/20 text-gray-200 border-gray-500/40' };
  if (s === 'POSTPONED') return { label: 'REPORTÉ', cls: 'bg-red-500/20 text-red-300 border-red-500/40' };
  if (s === 'CANCELLED') return { label: 'ANNULÉ', cls: 'bg-red-500/20 text-red-300 border-red-500/40' };
  return { label: 'À VENIR', cls: 'bg-[#d4af37]/15 text-[#f3cf55] border-[#d4af37]/40' };
}

function verdictBadgeInfo(badge: ExactScoreEvaluation['verdictBadge']): { label: string; cls: string } {
  switch (badge) {
    case 'EXACT':
      return { label: 'SCORE EXACT', cls: 'bg-emerald-500/25 text-emerald-300 border-emerald-400/60' };
    case 'TOP_3':
      return { label: 'TOP 3 OK', cls: 'bg-emerald-500/15 text-emerald-200 border-emerald-500/40' };
    case 'TOP_5':
      return { label: 'TOP 5 OK', cls: 'bg-[#d4af37]/20 text-[#f3cf55] border-[#d4af37]/50' };
    case 'TOP_10':
      return { label: 'TOP 10 OK', cls: 'bg-amber-500/15 text-amber-200 border-amber-500/40' };
    case 'DIRECTION_OK':
      return { label: '1N2 OK', cls: 'bg-sky-500/15 text-sky-200 border-sky-500/40' };
    default:
      return { label: 'MANQUÉ', cls: 'bg-red-500/15 text-red-300 border-red-500/40' };
  }
}

function formatScorePairClient(raw: any): { pair: ScorePair; label: string } {
  const h = typeof raw?.home === 'number' && Number.isInteger(raw.home) ? raw.home : null;
  const a = typeof raw?.away === 'number' && Number.isInteger(raw.away) ? raw.away : null;
  return {
    pair: { home: h, away: a },
    label: h !== null && a !== null ? `${h} - ${a}` : 'INDISPONIBLE',
  };
}

export function ExactScoresPanel({ apiBase }: ExactScoresPanelProps) {
  const base = apiBase.replace(/\/+$/, '');
  const [subTab, setSubTab] = useState<'live' | 'history' | 'comparisons'>('live');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [warnings, setWarnings] = useState<string[]>([]);
  const [usedFallback, setUsedFallback] = useState(false);

  const [liveMatches, setLiveMatches] = useState<ExactScoreMatchItem[]>([]);
  const [todayMatches, setTodayMatches] = useState<ExactScoreMatchItem[]>([]);
  const [recentFinished, setRecentFinished] = useState<ExactScoreMatchItem[]>([]);
  const [trackedRecords, setTrackedRecords] = useState<TrackedRecord[]>([]);
  const [metrics, setMetrics] = useState<ComparisonMetrics | null>(null);

  const [searchQuery, setSearchQuery] = useState('');
  const [selectedDetail, setSelectedDetail] = useState<MatchDetailPayload | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const loadBoard = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setError(null);
      setWarnings([]);
      try {
        const res = await fetch(`${base}/api/exact-scores/board?days=7${refresh ? '&refresh=1' : ''}`, {
          headers: { Accept: 'application/json' },
        });
        if (res.status === 404) {
          // Compatibility fallback against older backend instance
          const [tRes, hRes] = await Promise.all([
            fetch(`${base}/api/matches/today`),
            fetch(`${base}/api/matches/history?days=7`),
          ]);
          const tJson = tRes.ok ? await tRes.json() : { matches: [] };
          const hJson = hRes.ok ? await hRes.json() : { matches: [] };
          const mapFallback = (m: any): ExactScoreMatchItem => {
            const ft = formatScorePairClient(m?.score?.fullTime);
            const ht = formatScorePairClient(m?.score?.halfTime);
            const st = String(m?.status || 'UNKNOWN').toUpperCase();
            return {
              matchId: String(m?.id ?? ''),
              utcDate: m?.utcDate || null,
              ouagaDateKey: m?.ouagaDateKey || null,
              kickoffTimeOuaga: m?.kickoffTimeOuaga || null,
              status: st,
              isLive: LIVE_STATUSES.has(st),
              isFinished: FINISHED_STATUSES.has(st),
              competitionCode: m?.competition?.code || null,
              competitionName: m?.competition?.name || null,
              homeTeam: { id: m?.homeTeam?.id ?? null, name: m?.homeTeam?.name || 'INDISPONIBLE', crest: m?.homeTeam?.crest || null },
              awayTeam: { id: m?.awayTeam?.id ?? null, name: m?.awayTeam?.name || 'INDISPONIBLE', crest: m?.awayTeam?.crest || null },
              score: { fullTime: ft.pair, fullTimeLabel: ft.label, halfTime: ht.pair, halfTimeLabel: ht.label, winner: m?.score?.winner || null },
            };
          };
          const tList: ExactScoreMatchItem[] = (Array.isArray(tJson.matches) ? tJson.matches : []).map(mapFallback);
          const hList: ExactScoreMatchItem[] = (Array.isArray(hJson.matches) ? hJson.matches : []).map(mapFallback);
          setLiveMatches(tList.filter((m) => m.isLive));
          setTodayMatches(tList.filter((m) => !m.isLive && !m.isFinished));
          setRecentFinished(hList.filter((m) => m.isFinished));
          setUsedFallback(true);
          setWarnings(['Mode compatibilité actif : le suivi persistant et la comparaison automatique nécessitent le déploiement du backend mis à jour.']);
          setLoading(false);
          return;
        }
        const json = await res.json();
        if (!res.ok || json.success === false) {
          throw new Error(json.message || `Erreur serveur (HTTP ${res.status})`);
        }
        setUsedFallback(false);
        setLiveMatches(Array.isArray(json.liveMatches) ? json.liveMatches : []);
        setTodayMatches(Array.isArray(json.todayMatches) ? json.todayMatches : []);
        setRecentFinished(Array.isArray(json.recentFinished) ? json.recentFinished : []);
        setMetrics(json.comparisonMetrics || null);
        setWarnings(Array.isArray(json.warnings) ? json.warnings : []);
      } catch (err: any) {
        setError(err?.message || 'Impossible de charger les scores exacts réels.');
      } finally {
        setLoading(false);
      }
    },
    [base],
  );

  const loadComparisons = useCallback(async () => {
    try {
      const res = await fetch(`${base}/api/exact-scores/comparisons`);
      if (!res.ok) return;
      const json = await res.json();
      if (json?.success) {
        setTrackedRecords(Array.isArray(json.records) ? json.records : []);
        setMetrics(json.comparisonMetrics || null);
      }
    } catch {
      // handled silently on fallback
    }
  }, [base]);

  useEffect(() => {
    loadBoard(false);
    loadComparisons();
  }, [loadBoard, loadComparisons]);

  const openMatchExactScores = async (matchId: string) => {
    setDetailLoading(true);
    setDetailError(null);
    setSelectedDetail(null);
    try {
      const res = await fetch(`${base}/api/exact-scores/match/${encodeURIComponent(matchId)}`);
      if (res.status === 404) {
        const fbRes = await fetch(`${base}/api/analyses/${encodeURIComponent(matchId)}`);
        const fbJson = await fbRes.json();
        if (!fbRes.ok || fbJson.success === false) {
          throw new Error(fbJson.message || 'Analyse indisponible pour ce match.');
        }
        const an = fbJson.analysis || {};
        const topRaw = Array.isArray(an.exactScoresTop10) ? an.exactScoresTop10 : [];
        const topScores: ExactScoreCandidate[] = topRaw.slice(0, 10).map((item: any, idx: number) => {
          const parts = String(item?.score || '').split('-').map((s) => Number(s.trim()));
          return {
            score: String(item?.score || '—'),
            homeGoals: Number.isInteger(parts[0]) ? parts[0] : 0,
            awayGoals: Number.isInteger(parts[1]) ? parts[1] : 0,
            probabilityPct: Number(item?.rawProbability ?? parseFloat(String(item?.probability || '0'))) || 0,
            label: String(item?.label || `Score #${idx + 1}`),
          };
        });
        setSelectedDetail({
          matchId,
          matchName: String(an.matchName || `${fbJson.homeTeam?.name || 'Dom.'} vs ${fbJson.awayTeam?.name || 'Ext.'}`),
          homeTeam: { id: fbJson.homeTeam?.id ?? null, name: fbJson.homeTeam?.name || 'Domicile', crest: fbJson.homeTeam?.crest || null },
          awayTeam: { id: fbJson.awayTeam?.id ?? null, name: fbJson.awayTeam?.name || 'Extérieur', crest: fbJson.awayTeam?.crest || null },
          competitionName: an.competition || null,
          utcDate: an.utcDate || null,
          official: { status: 'UNKNOWN', isLive: false, isFinished: false, fullTime: { home: null, away: null }, fullTimeLabel: 'INDISPONIBLE', halfTime: { home: null, away: null }, halfTimeLabel: 'INDISPONIBLE' },
          prediction: {
            available: topScores.length > 0,
            insufficientData: Boolean(an.insufficientData) || topScores.length === 0,
            method: String(an.modelVersion || 'Moteur unifié Dixon-Coles'),
            gridDimensions: an.dixonColes?.gridDimensions || null,
            lambdaHome: an.expectedGoals?.home ?? null,
            lambdaAway: an.expectedGoals?.away ?? null,
            expectedTotalGoals: an.goalsEstimation?.expectedTotalGoals ? Number(an.goalsEstimation.expectedTotalGoals) : null,
            topScores,
            mostLikelyScore: topScores[0]?.score || null,
            mostLikelyScorePct: topScores[0]?.probabilityPct ?? null,
            probabilities1N2: null,
            btts: null,
            overUnderLines: [],
            halfTimeAvailable: false,
            halfTimeTopScores: [],
            halfTimeNote: 'INDISPONIBLE via fallback.',
            dataSamples: { homeMatchesCount: null, awayMatchesCount: null, homeHalfTimeCount: null, awayHalfTimeCount: null },
          },
          evaluation: null,
          disclaimer: String(fbJson.disclaimer || 'Estimations statistiques, jamais des garanties. LA CONFIANCE RESTE.'),
        });
        setDetailLoading(false);
        return;
      }
      const json = await res.json();
      if (!res.ok || json.success === false) {
        throw new Error(json.message || `Erreur serveur (HTTP ${res.status})`);
      }
      setSelectedDetail(json);
      loadComparisons();
    } catch (err: any) {
      setDetailError(err?.message || 'Impossible de calculer les scores exacts.');
    } finally {
      setDetailLoading(false);
    }
  };

  const q = searchQuery.trim().toLowerCase();
  const filterItems = useCallback(
    (items: ExactScoreMatchItem[]) => {
      if (!q) return items;
      return items.filter(
        (m) =>
          m.homeTeam.name.toLowerCase().includes(q) ||
          m.awayTeam.name.toLowerCase().includes(q) ||
          (m.competitionName || '').toLowerCase().includes(q),
      );
    },
    [q],
  );

  const filteredLive = useMemo(() => filterItems(liveMatches), [filterItems, liveMatches]);
  const filteredToday = useMemo(() => filterItems(todayMatches), [filterItems, todayMatches]);
  const filteredFinished = useMemo(() => filterItems(recentFinished), [filterItems, recentFinished]);

  const renderMatchCard = (m: ExactScoreMatchItem) => {
    const st = statusBadgeInfo(m.status);
    const ev = m.trackedPrediction?.evaluation;
    const evBadge = ev ? verdictBadgeInfo(ev.verdictBadge) : null;

    return (
      <div
        key={m.matchId}
        className="bg-[#14141b] border border-[#2d2719] hover:border-[#d4af37]/60 rounded-xl p-3.5 transition-all"
      >
        <div className="flex items-center justify-between gap-2 mb-2">
          <span className="text-[10px] font-semibold text-gray-400 truncate">
            {m.competitionName || 'Compétition inconnue'} • {fmtDate(m.utcDate)}
          </span>
          <span className={`px-2 py-0.5 rounded-full border text-[9px] font-bold shrink-0 ${st.cls}`}>
            {st.label}
          </span>
        </div>

        <div className="flex items-center justify-between gap-3">
          <div className="flex-1 min-w-0 space-y-1.5">
            <div className="flex items-center gap-2 min-w-0">
              {m.homeTeam.crest ? (
                <img src={m.homeTeam.crest} alt="" className="w-5 h-5 object-contain shrink-0" />
              ) : (
                <div className="w-5 h-5 rounded-full bg-[#24242e] shrink-0" />
              )}
              <span className="text-xs font-semibold text-white truncate">{m.homeTeam.name}</span>
            </div>
            <div className="flex items-center gap-2 min-w-0">
              {m.awayTeam.crest ? (
                <img src={m.awayTeam.crest} alt="" className="w-5 h-5 object-contain shrink-0" />
              ) : (
                <div className="w-5 h-5 rounded-full bg-[#24242e] shrink-0" />
              )}
              <span className="text-xs font-semibold text-white truncate">{m.awayTeam.name}</span>
            </div>
          </div>

          <div className="text-right shrink-0">
            <div className="text-base font-black text-[#f3cf55] leading-tight">
              {m.score.fullTimeLabel}
            </div>
            <div className="text-[10px] text-gray-400 mt-0.5">
              MT : <span className={m.score.halfTime.home !== null ? 'text-gray-200 font-semibold' : 'text-gray-500'}>{m.score.halfTimeLabel}</span>
            </div>
          </div>
        </div>

        <div className="mt-3 pt-2.5 border-t border-[#24242e] flex items-center justify-between gap-2 flex-wrap">
          <div className="flex items-center gap-1.5 text-[10px]">
            {m.trackedPrediction?.mostLikelyScore ? (
              <span className="text-[#f5d77f] font-semibold">
                Prédit : {m.trackedPrediction.mostLikelyScore} ({fmtPct(m.trackedPrediction.mostLikelyScorePct)})
              </span>
            ) : (
              <span className="text-gray-500">Aucune prédiction enregistrée</span>
            )}
            {evBadge && (
              <span className={`px-1.5 py-0.5 rounded border text-[9px] font-bold ${evBadge.cls}`}>
                {evBadge.label}
              </span>
            )}
          </div>
          <button
            onClick={() => openMatchExactScores(m.matchId)}
            className="px-2.5 py-1 rounded-lg bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black text-[10px] font-bold hover:brightness-110 transition-all"
          >
            Scores Exacts (Top 10)
          </button>
        </div>
      </div>
    );
  };

  return (
    <div className="space-y-4">
      {/* En-tête noir & or DRABO73 */}
      <div className="bg-gradient-to-r from-[#17140d] via-[#111116] to-[#17140d] border border-[#d4af37]/40 rounded-2xl p-5 flex flex-wrap items-center justify-between gap-4">
        <div className="flex items-center gap-3.5">
          <div className="w-11 h-11 rounded-xl bg-gradient-to-br from-[#f3cf55] to-[#9b7816] text-black font-black text-xl flex items-center justify-center shadow-lg">
            D
          </div>
          <div>
            <h2 className="text-lg font-black text-[#f3cf55] tracking-wide uppercase flex items-center gap-2">
              <Trophy className="w-5 h-5" />
              Scores Exacts Réels
            </h2>
            <p className="text-[11px] text-gray-300">
              Scores en direct • Mi-temps • Finaux officiels • Prédiction Dixon-Coles • Comparaison auto •{' '}
              <span className="text-[#f5d77f] font-semibold">« LA CONFIANCE RESTE »</span>
            </p>
          </div>
        </div>
        <button
          onClick={() => {
            loadBoard(true);
            loadComparisons();
          }}
          disabled={loading}
          className="flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#d4af37]/15 border border-[#d4af37]/50 text-[#f3cf55] text-xs font-bold hover:bg-[#d4af37]/25 transition-all disabled:opacity-50"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
          Actualiser Render
        </button>
      </div>

      {/* Statistiques réelles de comparaison */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-6 gap-2.5">
        <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-3 text-center">
          <div className="text-[10px] text-gray-400">En direct</div>
          <div className="text-lg font-black text-emerald-400">{liveMatches.length}</div>
        </div>
        <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-3 text-center">
          <div className="text-[10px] text-gray-400">Finaux officiels</div>
          <div className="text-lg font-black text-[#f3cf55]">{recentFinished.length}</div>
        </div>
        <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-3 text-center">
          <div className="text-[10px] text-gray-400">Évalués auto</div>
          <div className="text-lg font-black text-white">{metrics ? metrics.totalEvaluated : 0}</div>
        </div>
        <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-3 text-center">
          <div className="text-[10px] text-gray-400">Exact Top 1</div>
          <div className="text-sm font-black text-[#f3cf55]">
            {metrics ? fmtPct(metrics.top1RatePct) : 'INDISPONIBLE'}
          </div>
        </div>
        <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-3 text-center">
          <div className="text-[10px] text-gray-400">Top 3</div>
          <div className="text-sm font-black text-emerald-300">
            {metrics ? fmtPct(metrics.top3RatePct) : 'INDISPONIBLE'}
          </div>
        </div>
        <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-3 text-center">
          <div className="text-[10px] text-gray-400">Direction 1N2</div>
          <div className="text-sm font-black text-sky-300">
            {metrics ? fmtPct(metrics.outcome1N2RatePct) : 'INDISPONIBLE'}
          </div>
        </div>
      </div>

      {/* Messages d'erreur / compatibilité */}
      {error && (
        <div className="bg-red-500/10 border border-red-500/40 rounded-xl p-3 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {(warnings.length > 0 || usedFallback) && (
        <div className="bg-amber-500/10 border border-amber-500/40 rounded-xl p-3 text-[11px] text-amber-200 space-y-1">
          {warnings.map((w, i) => (
            <div key={i}>• {w}</div>
          ))}
        </div>
      )}

      {/* Sous-onglets + Recherche */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div className="flex items-center gap-1.5 bg-[#101015] border border-[#2d2719] rounded-xl p-1">
          <button
            onClick={() => setSubTab('live')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              subTab === 'live' ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black' : 'text-gray-300 hover:text-white'
            }`}
          >
            <Activity className="w-3.5 h-3.5" />
            Direct &amp; Jour ({liveMatches.length + todayMatches.length})
          </button>
          <button
            onClick={() => setSubTab('history')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              subTab === 'history' ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black' : 'text-gray-300 hover:text-white'
            }`}
          >
            <Clock className="w-3.5 h-3.5" />
            Historique ({recentFinished.length})
          </button>
          <button
            onClick={() => {
              setSubTab('comparisons');
              loadComparisons();
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
              subTab === 'comparisons' ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black' : 'text-gray-300 hover:text-white'
            }`}
          >
            <BarChart3 className="w-3.5 h-3.5" />
            Comparaison ({trackedRecords.length})
          </button>
        </div>

        <div className="relative flex-1 max-w-xs">
          <Search className="w-3.5 h-3.5 text-gray-500 absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder="Filtrer équipe ou championnat..."
            className="w-full pl-8 pr-3 py-1.5 rounded-xl bg-[#14141b] border border-[#2d2719] text-xs text-white placeholder-gray-500 focus:outline-none focus:border-[#d4af37]"
          />
        </div>
      </div>

      {/* Détail Top 10 Score Exact & Comparaison */}
      {(detailLoading || detailError || selectedDetail) && (
        <div className="bg-[#121218] border border-[#d4af37]/50 rounded-2xl p-4 space-y-3">
          {detailLoading && (
            <div className="text-xs text-[#f3cf55] text-center py-4">
              Calcul du modèle Poisson / Dixon-Coles sur les vraies statistiques...
            </div>
          )}
          {detailError && (
            <div className="text-xs text-red-300 flex items-center justify-between gap-2">
              <span>❌ {detailError}</span>
              <button onClick={() => setDetailError(null)} className="text-gray-400 hover:text-white">Fermer</button>
            </div>
          )}
          {selectedDetail && (
            <>
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-[#f3cf55]">{selectedDetail.matchName}</h3>
                  <p className="text-[11px] text-gray-400">
                    {selectedDetail.competitionName || 'Compétition inconnue'} • {selectedDetail.prediction.method}
                  </p>
                </div>
                <button
                  onClick={() => setSelectedDetail(null)}
                  className="px-2.5 py-1 rounded-lg bg-[#24242e] text-gray-200 text-[10px] font-semibold hover:bg-[#333340]"
                >
                  Fermer
                </button>
              </div>

              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-center">
                <div className="bg-[#1a1a22] rounded-xl p-2.5">
                  <div className="text-[10px] text-gray-400">Score officiel (FT)</div>
                  <div className="text-base font-black text-[#f3cf55]">{selectedDetail.official.fullTimeLabel}</div>
                </div>
                <div className="bg-[#1a1a22] rounded-xl p-2.5">
                  <div className="text-[10px] text-gray-400">Score mi-temps (MT)</div>
                  <div className="text-base font-black text-white">{selectedDetail.official.halfTimeLabel}</div>
                </div>
                <div className="bg-[#1a1a22] rounded-xl p-2.5">
                  <div className="text-[10px] text-gray-400">Score prédit #1</div>
                  <div className="text-base font-black text-emerald-300">
                    {selectedDetail.prediction.mostLikelyScore || 'INDISPONIBLE'}
                  </div>
                </div>
                <div className="bg-[#1a1a22] rounded-xl p-2.5">
                  <div className="text-[10px] text-gray-400">Verdict comparaison</div>
                  <div className="text-xs font-black mt-1">
                    {selectedDetail.evaluation ? (
                      <span className={`px-2 py-0.5 rounded border ${verdictBadgeInfo(selectedDetail.evaluation.verdictBadge).cls}`}>
                        {verdictBadgeInfo(selectedDetail.evaluation.verdictBadge).label}
                      </span>
                    ) : (
                      <span className="text-gray-400">EN ATTENTE</span>
                    )}
                  </div>
                </div>
              </div>

              {selectedDetail.prediction.available && selectedDetail.prediction.topScores.length > 0 ? (
                <div className="grid md:grid-cols-2 gap-3">
                  <div className="space-y-1.5">
                    <div className="text-[11px] font-bold text-[#f3cf55] uppercase">
                      Top {selectedDetail.prediction.topScores.length} Scores Exacts Probables
                    </div>
                    {selectedDetail.prediction.topScores.map((s, idx) => {
                      const isActual =
                        selectedDetail.official.isFinished &&
                        selectedDetail.official.fullTime.home === s.homeGoals &&
                        selectedDetail.official.fullTime.away === s.awayGoals;
                      const barW = Math.min(100, Math.max(4, s.probabilityPct * 4));
                      return (
                        <div key={s.score} className={`flex items-center gap-2 text-[11px] p-1.5 rounded-lg ${isActual ? 'bg-emerald-500/20 border border-emerald-400/50' : 'bg-[#1a1a22]'}`}>
                          <span className="w-5 text-gray-400 font-semibold">#{idx + 1}</span>
                          <span className="w-12 font-black text-white">{s.score}</span>
                          <div className="flex-1 h-2 bg-[#0d0d12] rounded-full overflow-hidden">
                            <div
                              className={`h-full rounded-full ${isActual ? 'bg-emerald-400' : 'bg-gradient-to-r from-[#d4af37] to-[#f3cf55]'}`}
                              style={{ width: `${barW}%` }}
                            />
                          </div>
                          <span className="w-12 text-right font-bold text-[#f3cf55]">{s.probabilityPct.toFixed(1)}%</span>
                          {isActual && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />}
                        </div>
                      );
                    })}
                  </div>

                  <div className="space-y-2.5">
                    {selectedDetail.prediction.probabilities1N2 && (
                      <div className="bg-[#1a1a22] rounded-xl p-3 text-xs space-y-1">
                        <div className="text-[10px] font-bold text-[#f3cf55] uppercase">Probabilités 1 / N / 2</div>
                        <div className="flex justify-between">
                          <span>Domicile (1) : <strong>{fmtPct(selectedDetail.prediction.probabilities1N2.homeWinPct)}</strong></span>
                          <span>Nul (N) : <strong>{fmtPct(selectedDetail.prediction.probabilities1N2.drawPct)}</strong></span>
                          <span>Extérieur (2) : <strong>{fmtPct(selectedDetail.prediction.probabilities1N2.awayWinPct)}</strong></span>
                        </div>
                      </div>
                    )}
                    <div className="bg-[#1a1a22] rounded-xl p-3 text-xs space-y-1.5">
                      <div className="text-[10px] font-bold text-[#f3cf55] uppercase">Scores Mi-Temps Prédits (1ère MT)</div>
                      {selectedDetail.prediction.halfTimeAvailable && selectedDetail.prediction.halfTimeTopScores.length > 0 ? (
                        <div className="flex flex-wrap gap-1.5">
                          {selectedDetail.prediction.halfTimeTopScores.map((ht) => (
                            <span key={ht.score} className="px-2 py-1 rounded-lg bg-[#24242e] text-[11px] font-semibold text-white">
                              {ht.score} <span className="text-[#f3cf55]">({ht.probabilityPct.toFixed(1)}%)</span>
                            </span>
                          ))}
                        </div>
                      ) : (
                        <div className="text-[11px] text-gray-400">{selectedDetail.prediction.halfTimeNote}</div>
                      )}
                    </div>
                    <p className="text-[10px] text-gray-500">{selectedDetail.disclaimer}</p>
                  </div>
                </div>
              ) : (
                <div className="bg-[#1a1a22] rounded-xl p-3 text-xs text-amber-200">
                  INDISPONIBLE — statistiques réelles insuffisantes pour calculer des scores exacts fiables pour ce match.
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Contenu par sous-onglet */}
      {subTab === 'live' && (
        <div className="space-y-4">
          <div className="space-y-2.5">
            <h3 className="text-xs font-black text-emerald-400 uppercase tracking-wider flex items-center gap-1.5">
              <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
              Matchs en direct ({filteredLive.length})
            </h3>
            {filteredLive.length === 0 ? (
              <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-4 text-xs text-gray-400">
                Aucun match en direct actuellement sur football-data.org v4.
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">{filteredLive.map(renderMatchCard)}</div>
            )}
          </div>

          <div className="space-y-2.5">
            <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider">
              Matchs du jour ({filteredToday.length})
            </h3>
            {filteredToday.length === 0 ? (
              <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-4 text-xs text-gray-400">
                Aucun autre match programmé aujourd'hui.
              </div>
            ) : (
              <div className="grid md:grid-cols-2 gap-3">{filteredToday.map(renderMatchCard)}</div>
            )}
          </div>
        </div>
      )}

      {subTab === 'history' && (
        <div className="space-y-2.5">
          <h3 className="text-xs font-black text-[#f3cf55] uppercase tracking-wider">
            Historique des résultats officiels ({filteredFinished.length})
          </h3>
          {filteredFinished.length === 0 ? (
            <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-4 text-xs text-gray-400">
              Aucun résultat officiel disponible.
            </div>
          ) : (
            <div className="grid md:grid-cols-2 gap-3">{filteredFinished.map(renderMatchCard)}</div>
          )}
        </div>
      )}

      {subTab === 'comparisons' && (
        <div className="space-y-3">
          {metrics && (
            <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-4 grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div>
                <span className="text-gray-400 block text-[10px]">Top 5</span>
                <strong className="text-[#f3cf55]">{fmtPct(metrics.top5RatePct)}</strong> ({metrics.top5Hits}/{metrics.totalEvaluated})
              </div>
              <div>
                <span className="text-gray-400 block text-[10px]">Top 10</span>
                <strong className="text-[#f3cf55]">{fmtPct(metrics.top10RatePct)}</strong> ({metrics.top10Hits}/{metrics.totalEvaluated})
              </div>
              <div>
                <span className="text-gray-400 block text-[10px]">BTTS / +2.5</span>
                <strong className="text-white">{fmtPct(metrics.bttsRatePct)} / {fmtPct(metrics.over25RatePct)}</strong>
              </div>
              <div>
                <span className="text-gray-400 block text-[10px]">Exact Mi-temps #1</span>
                <strong className="text-white">{fmtPct(metrics.halfTimeTop1RatePct)}</strong> ({metrics.halfTimeTop1Hits}/{metrics.halfTimeTop1Evaluated})
              </div>
            </div>
          )}

          {trackedRecords.length === 0 ? (
            <div className="bg-[#121218] border border-[#2d2719] rounded-xl p-4 text-xs text-gray-400">
              Aucune prédiction de score exact enregistrée pour le moment. Ouvrez « Scores Exacts (Top 10) » sur un match pour lancer le suivi et la comparaison automatique.
            </div>
          ) : (
            <div className="space-y-2">
              {trackedRecords.map((r) => {
                const ev = r.evaluation;
                const badge = ev ? verdictBadgeInfo(ev.verdictBadge) : null;
                return (
                  <div
                    key={r.matchId}
                    className="bg-[#14141b] border border-[#2d2719] rounded-xl p-3 flex flex-wrap items-center justify-between gap-2 text-xs"
                  >
                    <div>
                      <div className="font-bold text-white">{r.matchName}</div>
                      <div className="text-[10px] text-gray-400">
                        {r.competitionName || 'Compétition inconnue'} • Prédit #1 :{' '}
                        <span className="text-[#f5d77f] font-semibold">
                          {r.prediction.mostLikelyScore || 'INDISP.'} ({fmtPct(r.prediction.mostLikelyScorePct)})
                        </span>
                      </div>
                    </div>
                    <div className="flex items-center gap-2">
                      <div className="text-right">
                        <div className="font-black text-[#f3cf55]">
                          {ev ? ev.actualScoreLabel : 'EN ATTENTE'}
                        </div>
                        <div className="text-[10px] text-gray-400">
                          MT : {ev ? ev.actualHalfTimeLabel : 'INDISP.'}
                        </div>
                      </div>
                      {badge ? (
                        <span className={`px-2 py-0.5 rounded border text-[9px] font-bold flex items-center gap-1 ${badge.cls}`}>
                          {ev?.exactTop1Hit ? <CheckCircle2 className="w-3 h-3" /> : ev?.verdictBadge === 'MANQUE' ? <XCircle className="w-3 h-3" /> : null}
                          {badge.label}
                        </span>
                      ) : (
                        <span className="px-2 py-0.5 rounded border border-amber-500/40 bg-amber-500/10 text-amber-200 text-[9px] font-bold">
                          EN ATTENTE
                        </span>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
