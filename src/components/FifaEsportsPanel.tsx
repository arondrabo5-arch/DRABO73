import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BarChart3,
  Calendar,
  CheckCircle2,
  Crown,
  Gamepad2,
  History,
  Lock,
  RefreshCw,
  Search,
  ShieldCheck,
  Trophy,
  Users,
} from 'lucide-react';

interface FifaAccessInfo {
  isOwner: boolean;
  isVipUnlocked: boolean;
  role: string;
  vipLabel: string;
  freeForOwner: boolean;
}

interface FifaEntity {
  id: number;
  name: string;
  acronym: string | null;
  slug: string | null;
  type: 'team' | 'player';
  imageUrl: string | null;
  location: string | null;
  game: string;
}

interface FifaOverUnderLine {
  line: number;
  overPct: number;
  underPct: number;
  checkSumPct: number;
}

interface FifaExactScore {
  score: string;
  homeGoals: number;
  awayGoals: number;
  probabilityPct: number;
}

interface FifaTeamPerformance {
  entityId: number;
  name: string;
  matchesCount: number;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  avgGoalsFor: number | null;
  avgGoalsAgainst: number | null;
  winRatePct: number | null;
  drawRatePct?: number | null;
  bttsRatePct: number | null;
  form: string[];
  formScorePct?: number | null;
  eloRating?: number | null;
  scoreUnit?: 'series_wins' | 'goals';
}

interface FifaDoubleChance {
  available: boolean;
  dc1XPct: number | null;
  dcX2Pct: number | null;
  dc12Pct: number | null;
  bestChoice: '1X' | 'X2' | '12' | null;
  bestPct: number | null;
  note: string;
}

interface FifaMatchAnalysis {
  available: boolean;
  insufficientData: boolean;
  locked?: boolean;
  lockReason?: string;
  reasonCode: string | null;
  reason: string | null;
  scoreUnit?: 'series_wins' | 'goals';
  goalsStatsAvailable?: boolean;
  goalsUnavailableReason?: string | null;
  modelMethod?: string;
  zeroFutureLeakage?: boolean;
  reliabilityTier: 'HAUTE' | 'MODÉRÉE' | 'LIMITÉE' | 'INSUFFISANTE';
  reliabilityScore: number | null;
  reliabilityLabel: string;
  riskLevel?: 'FAIBLE' | 'MODÉRÉ' | 'ÉLEVÉ' | 'TRÈS ÉLEVÉ';
  riskFlags?: string[];
  recommendation?: 'JOUABLE' | 'PRUDENT' | 'TRÈS PRUDENT' | 'PASSER';
  recommendedPick?: string | null;
  recommendedPickPct?: number | null;
  justifications?: string[];
  eloRatings?: { home: number; away: number; diff: number } | null;
  sampleSizes: {
    homeMatches: number;
    awayMatches: number;
    h2hMatches: number;
  };
  drawApplicable: boolean;
  formatNote: string;
  expectedGoals: {
    home: number;
    away: number;
    total: number;
  } | null;
  probabilities1N2: {
    homeWinPct: number;
    drawPct: number | null;
    awayWinPct: number;
    checkSumPct: number;
  } | null;
  doubleChance?: FifaDoubleChance | null;
  overUnderLines: FifaOverUnderLine[];
  btts: {
    yesPct: number;
    noPct: number;
    checkSumPct: number;
  } | null;
  exactScoresEstimated: FifaExactScore[];
  h2h: {
    totalMatches: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    avgTotalGoals: number | null;
    recentMatches: Array<{
      id: number;
      date: string | null;
      competition: string;
      homeName: string;
      awayName: string;
      score: string;
    }>;
  };
  homePerformance: FifaTeamPerformance;
  awayPerformance: FifaTeamPerformance;
  disclaimer: string;
}

interface FifaMatch {
  id: number;
  name: string;
  game: string;
  status: 'not_started' | 'running' | 'finished' | 'canceled' | 'postponed' | 'unknown';
  statusLabel: string;
  beginAt: string | null;
  drawAllowed: boolean;
  matchFormat: string;
  videogameTitle?: string | null;
  leagueName: string;
  serieName: string;
  tournamentName: string;
  homeTeam: FifaEntity;
  awayTeam: FifaEntity;
  homeScore: number | null;
  awayScore: number | null;
  isOfficialScore: boolean;
  source: string;
  analysis?: FifaMatchAnalysis;
}

interface FifaCompetition {
  key: string;
  leagueName: string;
  serieName: string;
  game: string;
  scoreUnit?: 'series_wins' | 'goals';
  totalMatches: number;
  upcomingCount: number;
  runningCount: number;
  finishedCount: number;
  matchesWithScores: number;
  homeWins?: number;
  draws?: number;
  awayWins?: number;
  homeWinRatePct?: number | null;
  awayWinRatePct?: number | null;
  avgGoalsPerMatch: number | null;
  bttsRatePct: number | null;
  drawRatePct: number | null;
  latestMatchAt: string | null;
}

interface FifaBacktestReport {
  available: boolean;
  engineMethod: string;
  scoreUnit: 'series_wins' | 'goals';
  zeroFutureLeakage: boolean;
  totalUniqueFinished: number;
  evaluatedMatches: number;
  skippedInsufficientHistory: number;
  dateRange: { fromUtc: string | null; toUtc: string | null };
  outcomeMarket: {
    hits: number;
    misses: number;
    evaluated: number;
    hitRatePct: number | null;
    hitRateCI95Pct: { low: number; high: number } | null;
    brierScore: number | null;
    logLoss: number | null;
    baselineCoinFlipPct: number;
    baselineHomeBiasPct: number | null;
    calibrationGapPct: number | null;
  };
  goalsMarkets: {
    available: boolean;
    note: string;
    over25HitRatePct: number | null;
    bttsHitRatePct: number | null;
  };
  byRecommendation: Array<{
    tier: 'JOUABLE' | 'PRUDENT' | 'TRÈS PRUDENT' | 'PASSER';
    count: number;
    hits: number;
    misses: number;
    hitRatePct: number | null;
    avgBrier: number | null;
  }>;
  byCompetition: Array<{
    leagueName: string;
    count: number;
    hits: number;
    misses: number;
    hitRatePct: number | null;
    avgBrier: number | null;
  }>;
  byVideogameTitle: Array<{
    title: string;
    count: number;
    hits: number;
    misses: number;
    hitRatePct: number | null;
  }>;
  recentEvaluated: Array<{
    id: number;
    date: string | null;
    competition: string;
    matchName: string;
    officialScore: string;
    predictedPick: string;
    predictedPct: number;
    actualOutcome: string;
    correct: boolean;
    recommendation: string;
    riskLevel: string;
  }>;
  note: string;
}

interface FifaUpcomingDiagnostics {
  primaryEndpointChecked: boolean;
  secondaryFilterChecked: boolean;
  slugsChecked: string[];
  primaryCount: number;
  secondaryCount: number;
  lastOfficialFinishedAt: string | null;
  explanation: string;
}

interface FifaDiagnosticPayload {
  status: string;
  connected?: boolean;
  configured?: boolean;
  keyConfigured?: boolean;
  provider?: string;
  envVarUsed?: string | null;
  errorCode?: string | null;
  error?: string | null;
  statusLabel?: string;
  message?: string;
  note?: string;
  gameSlugUsed?: string | null;
  scoreUnit?: 'series_wins' | 'goals';
  goalsStatsAvailable?: boolean;
  goalsNote?: string;
  upcomingDiagnostics?: FifaUpcomingDiagnostics | null;
  lastOfficialFinishedAt?: string | null;
  checkedAtUtc?: string;
  lastSuccessSyncAtUtc?: string | null;
  sampleCount?: number;
  counts?: { upcoming: number; running: number; past: number };
  rateLimit?: { limit: number | null; remaining: number | null; cooldownActive?: boolean; cooldownRemainingSeconds?: number };
  pagination?: {
    cacheTtlMinutes?: number;
    lastTotalHeader?: number | null;
    lastPageHeader?: number | null;
    lastPerPageHeader?: number | null;
    byEndpoint?: Record<string, { totalHeader: number | null; pageHeader: number | null; perPageHeader: number | null; updatedAtUtc?: string | null }>;
  };
  requestsCount?: number;
  endpoints?: Record<string, string>;
  dataPolicy?: string;
  cached?: boolean;
}

function normalizeAnyFifaMatch(raw: any): FifaMatch | null {
  if (!raw || typeof raw !== 'object') return null;
  const id = Number(raw.id);
  if (!Number.isFinite(id) || id <= 0) return null;

  // Format enrichi (server.ts local / services/fifaEsportsService.ts)
  if (raw.homeTeam && raw.awayTeam && typeof raw.homeTeam.name === 'string') {
    return raw as FifaMatch;
  }

  // Format Render actuel (services/fifaService.ts)
  const opps = Array.isArray(raw.opponents) ? raw.opponents : [];
  if (opps.length < 2) return null;
  const o0 = opps[0] || {};
  const o1 = opps[1] || {};
  const statusRaw = String(raw.status || '').toLowerCase();
  const status: FifaMatch['status'] =
    statusRaw === 'running' || statusRaw === 'live'
      ? 'running'
      : statusRaw === 'not_started' || statusRaw === 'upcoming'
        ? 'not_started'
        : statusRaw === 'finished'
          ? 'finished'
          : statusRaw === 'canceled' || statusRaw === 'cancelled'
            ? 'canceled'
            : statusRaw === 'postponed'
              ? 'postponed'
              : 'unknown';
  const statusLabel =
    status === 'running'
      ? 'EN COURS'
      : status === 'not_started'
        ? 'PROGRAMMÉ'
        : status === 'finished'
          ? 'TERMINÉ'
          : status === 'canceled'
            ? 'ANNULÉ'
            : status === 'postponed'
              ? 'REPORTÉ'
              : 'STATUT INCONNU';
  const hs = typeof o0.score === 'number' && Number.isFinite(o0.score) ? Math.round(o0.score) : null;
  const as = typeof o1.score === 'number' && Number.isFinite(o1.score) ? Math.round(o1.score) : null;
  const drawAllowed = raw.draw === true;
  const gameTitle = String(raw.videogameTitle || raw.videogame || 'EA Sports FC').trim();

  return {
    id,
    name: String(raw.name || `${o0.name || 'Participant 1'} vs ${o1.name || 'Participant 2'}`).trim(),
    game: gameTitle,
    status,
    statusLabel,
    beginAt: typeof raw.beginAt === 'string' ? raw.beginAt : (typeof raw.scheduledAt === 'string' ? raw.scheduledAt : null),
    drawAllowed,
    matchFormat: drawAllowed ? 'Format nul autorisé' : 'Format élimination / sans nul',
    leagueName: String(raw.league || 'Compétition EA FC / FIFA').trim(),
    serieName: String(raw.serie || '').trim(),
    tournamentName: String(raw.tournament || '').trim(),
    homeTeam: {
      id: Number(o0.id) || 0,
      name: String(o0.name || 'Participant 1').trim(),
      acronym: null,
      slug: null,
      type: o0.type === 'team' ? 'team' : 'player',
      imageUrl: safeHttpsUrl(o0.image || null),
      location: null,
      game: gameTitle,
    },
    awayTeam: {
      id: Number(o1.id) || 0,
      name: String(o1.name || 'Participant 2').trim(),
      acronym: null,
      slug: null,
      type: o1.type === 'team' ? 'team' : 'player',
      imageUrl: safeHttpsUrl(o1.image || null),
      location: null,
      game: gameTitle,
    },
    homeScore: hs,
    awayScore: as,
    isOfficialScore: status === 'finished' && hs !== null && as !== null,
    source: String(raw.source || 'PandaScore'),
  };
}

function deriveRealEntitiesFromMatches(list: FifaMatch[]): { players: FifaEntity[]; teams: FifaEntity[] } {
  const playerMap = new Map<string, FifaEntity>();
  const teamMap = new Map<string, FifaEntity>();
  for (const m of list) {
    for (const ent of [m.homeTeam, m.awayTeam]) {
      if (!ent || !ent.name) continue;
      const key = `${ent.id || ent.name.toLowerCase()}`;
      if (ent.type === 'team') {
        if (!teamMap.has(key)) teamMap.set(key, ent);
      } else {
        if (!playerMap.has(key)) playerMap.set(key, ent);
      }
    }
  }
  return {
    players: Array.from(playerMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
    teams: Array.from(teamMap.values()).sort((a, b) => a.name.localeCompare(b.name)),
  };
}

function deriveRealCompetitionsFromMatches(list: FifaMatch[]): FifaCompetition[] {
  const byKey = new Map<string, FifaMatch[]>();
  for (const m of list) {
    const key = `${m.game}::${m.leagueName}::${m.serieName}`;
    const arr = byKey.get(key) || [];
    arr.push(m);
    byKey.set(key, arr);
  }
  return Array.from(byKey.entries())
    .map(([key, items]) => {
      const sample = items[0];
      const scored = items.filter((m) => m.isOfficialScore && m.homeScore !== null && m.awayScore !== null);
      const totalGoals = scored.reduce((s, m) => s + (m.homeScore as number) + (m.awayScore as number), 0);
      const bttsHits = scored.filter((m) => (m.homeScore as number) > 0 && (m.awayScore as number) > 0).length;
      const drawHits = scored.filter((m) => (m.homeScore as number) === (m.awayScore as number)).length;
      const dates = items.map((m) => m.beginAt).filter((d): d is string => Boolean(d)).sort();
      return {
        key,
        leagueName: sample.leagueName,
        serieName: sample.serieName,
        game: sample.game,
        totalMatches: items.length,
        upcomingCount: items.filter((m) => m.status === 'not_started').length,
        runningCount: items.filter((m) => m.status === 'running').length,
        finishedCount: items.filter((m) => m.status === 'finished').length,
        matchesWithScores: scored.length,
        avgGoalsPerMatch: scored.length > 0 ? Math.round((totalGoals / scored.length) * 100) / 100 : null,
        bttsRatePct: scored.length > 0 ? Math.round((bttsHits / scored.length) * 1000) / 10 : null,
        drawRatePct: scored.length > 0 ? Math.round((drawHits / scored.length) * 1000) / 10 : null,
        latestMatchAt: dates.length > 0 ? dates[dates.length - 1] : null,
      };
    })
    .sort((a, b) => b.totalMatches - a.totalMatches);
}

function deriveRealPerformancesFromMatches(scored: FifaMatch[]): FifaTeamPerformance[] {
  const map = new Map<number, { name: string; matches: FifaMatch[] }>();
  for (const m of scored) {
    if (!m.isOfficialScore || m.homeScore === null || m.awayScore === null) continue;
    for (const ent of [m.homeTeam, m.awayTeam]) {
      if (ent.id <= 0) continue;
      const rec = map.get(ent.id) || { name: ent.name, matches: [] };
      rec.matches.push(m);
      map.set(ent.id, rec);
    }
  }
  return Array.from(map.entries())
    .map(([entityId, { name, matches }]) => {
      const sorted = [...matches].sort(
        (a, b) => (b.beginAt ? Date.parse(b.beginAt) : 0) - (a.beginAt ? Date.parse(a.beginAt) : 0),
      );
      let wins = 0;
      let draws = 0;
      let losses = 0;
      let gf = 0;
      let ga = 0;
      let btts = 0;
      const form: string[] = [];
      for (const m of sorted) {
        const isHome = m.homeTeam.id === entityId;
        const myG = isHome ? (m.homeScore as number) : (m.awayScore as number);
        const oppG = isHome ? (m.awayScore as number) : (m.homeScore as number);
        gf += myG;
        ga += oppG;
        if (myG > 0 && oppG > 0) btts += 1;
        if (myG > oppG) {
          wins += 1;
          if (form.length < 5) form.push('V');
        } else if (myG === oppG) {
          draws += 1;
          if (form.length < 5) form.push('N');
        } else {
          losses += 1;
          if (form.length < 5) form.push('D');
        }
      }
      const n = sorted.length;
      return {
        entityId,
        name,
        matchesCount: n,
        wins,
        draws,
        losses,
        goalsFor: gf,
        goalsAgainst: ga,
        avgGoalsFor: n > 0 ? Math.round((gf / n) * 100) / 100 : null,
        avgGoalsAgainst: n > 0 ? Math.round((ga / n) * 100) / 100 : null,
        winRatePct: n > 0 ? Math.round((wins / n) * 1000) / 10 : null,
        bttsRatePct: n > 0 ? Math.round((btts / n) * 1000) / 10 : null,
        form,
      };
    })
    .sort((a, b) => (b.winRatePct ?? -1) - (a.winRatePct ?? -1))
    .slice(0, 30);
}

type FifaSubTab = 'matches' | 'players' | 'competitions' | 'history' | 'diagnostic';

function formatOuagaDateTime(iso: string | null): string {
  if (!iso) return 'Horaire non communiqué';
  const dt = new Date(iso);
  if (Number.isNaN(dt.getTime())) return 'Horaire non communiqué';
  try {
    return `${dt.toLocaleString('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    })} GMT`;
  } catch {
    return iso;
  }
}

function safeHttpsUrl(url: string | null): string | null {
  if (!url) return null;
  try {
    const u = new URL(url);
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function reliabilityBadgeClass(tier: FifaMatchAnalysis['reliabilityTier']): string {
  if (tier === 'HAUTE') return 'bg-emerald-950 text-emerald-300 border-emerald-500/50';
  if (tier === 'MODÉRÉE') return 'bg-[#2a210d] text-[#f5d77f] border-[#d4af37]/50';
  if (tier === 'LIMITÉE') return 'bg-amber-950 text-amber-300 border-amber-500/50';
  return 'bg-[#1f1c24] text-gray-300 border-[#38343f]';
}

export function FifaEsportsPanel({
  apiBase,
  ownerToken,
  vipCode,
  isOwnerAdmin,
  isVipActive,
  onOpenVip,
}: {
  apiBase: string;
  ownerToken: string | null;
  vipCode: string;
  isOwnerAdmin: boolean;
  isVipActive: boolean;
  onOpenVip: () => void;
}) {
  const [subTab, setSubTab] = useState<FifaSubTab>('matches');
  const [matchFilter, setMatchFilter] = useState<'all' | 'upcoming' | 'running' | 'past'>('all');
  const [searchQuery, setSearchQuery] = useState('');

  const [loading, setLoading] = useState(false);
  const [diagLoading, setDiagLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [available, setAvailable] = useState(false);
  const [statusLabel, setStatusLabel] = useState('DONNÉES INDISPONIBLES');
  const [statusMessage, setStatusMessage] = useState<string>('');
  const [reasonCode, setReasonCode] = useState<string | null>(null);
  const [access, setAccess] = useState<FifaAccessInfo | null>(null);
  const [gameSlugUsed, setGameSlugUsed] = useState<string | null>(null);
  const [updatedAtUtc, setUpdatedAtUtc] = useState<string | null>(null);

  const [matches, setMatches] = useState<FifaMatch[]>([]);
  const [matchPage, setMatchPage] = useState(1);
  const [hasMoreMatches, setHasMoreMatches] = useState(false);
  const [totalAvailableMatches, setTotalAvailableMatches] = useState<number | null>(null);
  const [effectivePerPage, setEffectivePerPage] = useState(25);
  const [rateLimitState, setRateLimitState] = useState<{ remaining: number | null; cooldownActive: boolean }>({
    remaining: null,
    cooldownActive: false,
  });
  const [loadingMore, setLoadingMore] = useState(false);
  const [selectedMatchId, setSelectedMatchId] = useState<number | null>(null);
  const [players, setPlayers] = useState<FifaEntity[]>([]);
  const [teams, setTeams] = useState<FifaEntity[]>([]);
  const [competitions, setCompetitions] = useState<FifaCompetition[]>([]);
  const [historyResults, setHistoryResults] = useState<FifaMatch[]>([]);
  const [historyPage, setHistoryPage] = useState(1);
  const [hasMoreHistory, setHasMoreHistory] = useState(false);
  const [historyTotalAvailable, setHistoryTotalAvailable] = useState<number | null>(null);
  const [performances, setPerformances] = useState<FifaTeamPerformance[]>([]);
  const [backtest, setBacktest] = useState<FifaBacktestReport | null>(null);
  const [scoreUnit, setScoreUnit] = useState<'series_wins' | 'goals'>('series_wins');
  const [autoRefresh, setAutoRefresh] = useState(true);
  const [diagnostic, setDiagnostic] = useState<FifaDiagnosticPayload | null>(null);

  const normalizedBase = apiBase.replace(/\/+$/, '');

  const buildHeaders = useCallback((): Record<string, string> => {
    const h: Record<string, string> = { Accept: 'application/json' };
    if (ownerToken && ownerToken.trim()) {
      h.Authorization = `Bearer ${ownerToken.trim()}`;
      h['X-Owner-Token'] = ownerToken.trim();
    } else if (vipCode && vipCode.trim()) {
      h['X-VIP-Code'] = vipCode.trim();
    }
    return h;
  }, [ownerToken, vipCode]);

  const fetchJson = useCallback(
    async (endpoint: string): Promise<{ status: number; data: any }> => {
      const url = normalizedBase ? `${normalizedBase}${endpoint}` : endpoint;
      const res = await fetch(url, { headers: buildHeaders(), cache: 'no-store' });
      const rawText = await res.text();
      let data: any = null;
      try {
        data = rawText ? JSON.parse(rawText) : null;
      } catch {
        data = null;
      }
      if (res.status >= 500) {
        throw new Error(data?.message || `Erreur serveur HTTP ${res.status}`);
      }
      return { status: res.status, data };
    },
    [normalizedBase, buildHeaders],
  );

  const loadMatchesByModes = useCallback(
    async (modes: Array<'upcoming' | 'running' | 'past'>, refresh: boolean, pageNum = 1, perPage = 50) => {
      const qs = `?page=${pageNum}&per_page=${perPage}${refresh ? '&refresh=1' : ''}`;
      const results = await Promise.all(
        modes.map((m) => fetchJson(`/api/fifa/matches/${m}${qs}`)),
      );
      const anyOk = results.some((r) => r.status === 200 && (r.data?.status === 'OK' || r.data?.available === true));
      const anyHasMore = results.some((r) => {
        const d = r.data;
        if (typeof d?.hasMore === 'boolean') return d.hasMore;
        if (typeof d?.pagination?.hasMore === 'boolean') return d.pagination.hasMore;
        const eff = Number(d?.effectivePerPage || d?.perPageHeader || perPage);
        return Array.isArray(d?.matches) && d.matches.length > 0 && d.matches.length >= eff;
      });
      const seen = new Set<number>();
      const merged: FifaMatch[] = [];
      let lastAccess: FifaAccessInfo | null = null;
      let lastUpdated: string | null = null;
      let lastSlug: string | null = null;
      let lastError: string | null = null;
      let lastScoreUnit: 'series_wins' | 'goals' = 'series_wins';
      let lastMsg = '';
      let totalAvail: number | null = null;
      let effPerPage = perPage;
      let rlRemaining: number | null = null;
      let rlCooldown = false;
      for (const r of results) {
        const d = r.data;
        if (d?.access) lastAccess = d.access;
        if (d?.updatedAtUtc || d?.fetchedAt) lastUpdated = d.updatedAtUtc || d.fetchedAt;
        if (d?.gameSlugUsed) lastSlug = d.gameSlugUsed;
        if (d?.scoreUnit === 'goals' || d?.scoreUnit === 'series_wins') lastScoreUnit = d.scoreUnit;
        if (d?.reasonCode || d?.error) lastError = d.reasonCode || d.error;
        if (d?.message && !lastMsg) lastMsg = String(d.message);
        if (typeof d?.totalAvailable === 'number' && (totalAvail === null || d.totalAvailable > totalAvail)) {
          totalAvail = d.totalAvailable;
        }
        if (typeof d?.effectivePerPage === 'number' && d.effectivePerPage > 0) {
          effPerPage = d.effectivePerPage;
        }
        if (d?.rateLimit) {
          if (typeof d.rateLimit.remaining === 'number') rlRemaining = d.rateLimit.remaining;
          if (d.rateLimit.cooldownActive) rlCooldown = true;
        }
        const list = Array.isArray(d?.matches) ? d.matches : [];
        for (const raw of list) {
          const norm = normalizeAnyFifaMatch(raw);
          if (norm && !seen.has(norm.id)) {
            seen.add(norm.id);
            merged.push(norm);
          }
        }
      }
      return {
        anyOk,
        anyHasMore,
        merged,
        lastAccess,
        lastUpdated,
        lastSlug,
        lastScoreUnit,
        lastError,
        lastMsg,
        totalAvail,
        effPerPage,
        rlRemaining,
        rlCooldown,
      };
    },
    [fetchJson],
  );

  const loadMatches = useCallback(
    async (refresh = false, options?: { pageOverride?: number; append?: boolean }) => {
      const targetPage = options?.pageOverride ?? matchPage;
      const append = Boolean(options?.append);
      if (append) setLoadingMore(true);
      else setLoading(true);
      setErrorMsg(null);
      try {
        const modes: Array<'upcoming' | 'running' | 'past'> =
          matchFilter === 'all' ? ['running', 'upcoming', 'past'] : [matchFilter];
        const res = await loadMatchesByModes(modes, refresh, targetPage, 25);
        setAvailable(res.anyOk);
        setHasMoreMatches(res.anyHasMore);
        setTotalAvailableMatches(res.totalAvail);
        setEffectivePerPage(res.effPerPage);
        setRateLimitState({ remaining: res.rlRemaining, cooldownActive: res.rlCooldown });
        setGameSlugUsed(res.lastSlug);
        setScoreUnit(res.lastScoreUnit);
        setUpdatedAtUtc(res.lastUpdated);
        if (res.lastAccess) setAccess(res.lastAccess);

        if (append && !res.anyOk) {
          // Préserver les matchs déjà chargés si la page suivante échoue (quota/réseau)
          setErrorMsg(res.lastMsg || 'Impossible de charger la page suivante PandaScore. Les résultats déjà affichés sont conservés.');
          return;
        }

        if (append) {
          setMatches((prev) => {
            const seen = new Set(prev.map((m) => m.id));
            const next = [...prev];
            for (const item of res.merged) {
              if (!seen.has(item.id)) {
                seen.add(item.id);
                next.push(item);
              }
            }
            return next;
          });
          setMatchPage(targetPage);
          setStatusLabel('DONNÉES RÉELLES');
          setStatusMessage(`Page ${targetPage} ajoutée sans doublon (${res.effPerPage}/page${res.totalAvail !== null ? ` • ${res.totalAvail.toLocaleString('fr-FR')} disponibles` : ''}).`);
          return;
        }

        setMatches(res.merged);
        if (res.anyOk) {
          setReasonCode(null);
          if (res.merged.length > 0) {
            setStatusLabel('DONNÉES RÉELLES');
            setStatusMessage(
              `${res.merged.length} rencontre(s) officielle(s) EA SPORTS FC / FIFA (page ${targetPage}${res.totalAvail !== null ? ` • ${res.totalAvail.toLocaleString('fr-FR')} au total` : ''}).`,
            );
          } else {
            setStatusLabel('AUCUN MATCH ACTUELLEMENT');
            setStatusMessage(
              matchFilter === 'upcoming'
                ? 'Aucun match EA SPORTS FC / FIFA programmé actuellement sur PandaScore. L’historique réel reste disponible dans « Terminés ».'
                : matchFilter === 'running'
                  ? 'Aucun match EA SPORTS FC / FIFA en cours actuellement sur PandaScore. L’historique réel reste disponible dans « Terminés ».'
                  : 'Aucun match EA SPORTS FC / FIFA retourné par PandaScore pour cette page.',
            );
          }
        } else {
          setStatusLabel('DONNÉES INDISPONIBLES');
          setReasonCode(res.lastError);
          setStatusMessage(res.lastMsg || 'Service PandaScore temporairement indisponible.');
        }
        if (res.merged.length > 0) {
          setSelectedMatchId((prev) => (prev && res.merged.some((m) => m.id === prev) ? prev : res.merged[0].id));
        } else {
          setSelectedMatchId(null);
        }
      } catch (err) {
        if (append) {
          setErrorMsg(err instanceof Error ? `${err.message} — résultats déjà chargés conservés.` : 'Erreur réseau — résultats conservés.');
        } else {
          setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau FIFA ESPORTS.');
        }
      } finally {
        if (append) setLoadingMore(false);
        else setLoading(false);
      }
    },
    [loadMatchesByModes, matchFilter, matchPage],
  );

  const loadPlayers = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchJson(`/api/fifa/players?limit=50${refresh ? '&refresh=1' : ''}`);
        if (res.status !== 404 && res.data && res.data.error !== 'NOT_FOUND') {
          const data = res.data;
          setAvailable(Boolean(data?.available));
          setStatusLabel(String(data?.statusLabel || 'DONNÉES INDISPONIBLES'));
          setStatusMessage(String(data?.message || ''));
          setReasonCode(data?.reasonCode ?? null);
          if (data?.access) setAccess(data.access);
          setPlayers(Array.isArray(data?.players) ? data.players : []);
          setTeams(Array.isArray(data?.teams) ? data.teams : []);
          return;
        }
        // Fallback propre sur les matchs réels /api/fifa/matches/past si /players n'est pas encore déployé sur Render
        const past = await loadMatchesByModes(['past'], refresh);
        const derived = deriveRealEntitiesFromMatches(past.merged);
        setAvailable(past.anyOk);
        setReasonCode(past.anyOk ? null : past.lastError);
        setPlayers(derived.players);
        setTeams(derived.teams);
        setStatusLabel(past.anyOk ? 'DONNÉES RÉELLES' : 'DONNÉES INDISPONIBLES');
        setStatusMessage(
          past.anyOk
            ? `${derived.players.length} joueur(s) pro et ${derived.teams.length} équipe(s) extraits des rencontres officielles PandaScore.`
            : past.lastMsg,
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau joueurs/équipes FIFA.');
      } finally {
        setLoading(false);
      }
    },
    [fetchJson, loadMatchesByModes],
  );

  const loadCompetitions = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchJson(`/api/fifa/competitions${refresh ? '?refresh=1' : ''}`);
        if (res.status !== 404 && res.data && res.data.error !== 'NOT_FOUND') {
          const data = res.data;
          setAvailable(Boolean(data?.available));
          setStatusLabel(String(data?.statusLabel || 'DONNÉES INDISPONIBLES'));
          setStatusMessage(String(data?.message || ''));
          setReasonCode(data?.reasonCode ?? null);
          if (data?.scoreUnit === 'goals' || data?.scoreUnit === 'series_wins') setScoreUnit(data.scoreUnit);
          if (data?.access) setAccess(data.access);
          setCompetitions(Array.isArray(data?.competitions) ? data.competitions : []);
          return;
        }
        const all = await loadMatchesByModes(['running', 'upcoming', 'past'], refresh);
        const derived = deriveRealCompetitionsFromMatches(all.merged);
        setAvailable(all.anyOk);
        setReasonCode(all.anyOk ? null : all.lastError);
        setCompetitions(derived);
        setStatusLabel(all.anyOk ? 'DONNÉES RÉELLES' : 'DONNÉES INDISPONIBLES');
        setStatusMessage(
          all.anyOk
            ? `${derived.length} compétition(s) réelle(s) analysée(s) depuis PandaScore.`
            : all.lastMsg,
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau compétitions FIFA.');
      } finally {
        setLoading(false);
      }
    },
    [fetchJson, loadMatchesByModes],
  );

  const loadHistory = useCallback(
    async (refresh = false) => {
      setLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchJson(`/api/fifa/history?page=${historyPage}&per_page=50${refresh ? '&refresh=1' : ''}`);
        if (res.status !== 404 && res.data && res.data.error !== 'NOT_FOUND') {
          const data = res.data;
          setAvailable(Boolean(data?.available));
          setStatusLabel(String(data?.statusLabel || 'DONNÉES INDISPONIBLES'));
          setStatusMessage(String(data?.message || ''));
          setReasonCode(data?.reasonCode ?? null);
          if (data?.scoreUnit === 'goals' || data?.scoreUnit === 'series_wins') setScoreUnit(data.scoreUnit);
          if (data?.access) setAccess(data.access);
          const normResults = Array.isArray(data?.results)
            ? data.results.map(normalizeAnyFifaMatch).filter((m: FifaMatch | null): m is FifaMatch => m !== null)
            : [];
          setHistoryResults(normResults);
          setHistoryTotalAvailable(typeof data?.totalAvailable === 'number' ? data.totalAvailable : null);
          setHasMoreHistory(typeof data?.hasMore === 'boolean' ? data.hasMore : normResults.length >= 50);
          setPerformances(Array.isArray(data?.performances) ? data.performances : []);
          setBacktest(data?.backtest || null);
          return;
        }
        const past = await loadMatchesByModes(['past'], refresh, historyPage, 50);
        const scored = past.merged.filter((m) => m.isOfficialScore);
        setAvailable(past.anyOk);
        setReasonCode(past.anyOk ? null : past.lastError);
        setHistoryResults(scored);
        setHistoryTotalAvailable(past.totalAvail);
        setHasMoreHistory(past.anyHasMore);
        setPerformances(deriveRealPerformancesFromMatches(scored));
        setStatusLabel(past.anyOk ? 'DONNÉES RÉELLES' : 'DONNÉES INDISPONIBLES');
        setStatusMessage(
          past.anyOk
            ? `${scored.length} résultat(s) officiel(s) EA SPORTS FC / FIFA chargé(s) depuis PandaScore (page ${historyPage}).`
            : past.lastMsg,
        );
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erreur réseau historique FIFA.');
      } finally {
        setLoading(false);
      }
    },
    [fetchJson, loadMatchesByModes, historyPage],
  );

  const runDiagnostic = useCallback(
    async (refresh = true) => {
      setDiagLoading(true);
      setErrorMsg(null);
      try {
        const res = await fetchJson(`/api/fifa/diagnostic${refresh ? '?refresh=1' : ''}`);
        const data = (res.data || {}) as FifaDiagnosticPayload;
        const keyOk = Boolean(data.keyConfigured ?? data.configured);
        const isConnected = typeof data.connected === 'boolean' ? data.connected : (res.status === 200 && data.status === 'OK' && keyOk);
        setDiagnostic({
          ...data,
          configured: keyOk,
          keyConfigured: keyOk,
          connected: isConnected,
          message: data.message || data.note || '',
          statusLabel: data.statusLabel || (isConnected ? 'CONNECTÉE' : 'DONNÉES INDISPONIBLES'),
        });
        setAvailable(isConnected);
        setStatusLabel(data.statusLabel || (isConnected ? 'DONNÉES RÉELLES' : 'DONNÉES INDISPONIBLES'));
        setStatusMessage(data.message || data.note || '');
        setReasonCode(data.errorCode ?? null);
        if ((data as any).access) setAccess((data as any).access);
      } catch (err) {
        setErrorMsg(err instanceof Error ? err.message : 'Erreur diagnostic PandaScore.');
      } finally {
        setDiagLoading(false);
      }
    },
    [fetchJson],
  );

  useEffect(() => {
    if (subTab === 'matches') void loadMatches(false);
    else if (subTab === 'players') void loadPlayers(false);
    else if (subTab === 'competitions') void loadCompetitions(false);
    else if (subTab === 'history') void loadHistory(false);
    else if (subTab === 'diagnostic') void runDiagnostic(false);
  }, [subTab, loadMatches, loadPlayers, loadCompetitions, loadHistory, runDiagnostic]);

  useEffect(() => {
    if (!autoRefresh) return undefined;
    const timer = window.setInterval(() => {
      if (typeof document !== 'undefined' && document.visibilityState !== 'visible') return;
      if (rateLimitState.cooldownActive || (rateLimitState.remaining !== null && rateLimitState.remaining <= 5)) return;
      if (subTab === 'matches') void loadMatches(false);
      else if (subTab === 'competitions') void loadCompetitions(false);
      else if (subTab === 'history') void loadHistory(false);
      else if (subTab === 'diagnostic') void runDiagnostic(false);
    }, 180_000);
    return () => window.clearInterval(timer);
  }, [autoRefresh, rateLimitState, subTab, loadMatches, loadCompetitions, loadHistory, runDiagnostic]);

  const filteredMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return matches;
    return matches.filter(
      (m) =>
        m.name.toLowerCase().includes(q) ||
        m.leagueName.toLowerCase().includes(q) ||
        (m.serieName || '').toLowerCase().includes(q) ||
        (m.tournamentName || '').toLowerCase().includes(q) ||
        m.homeTeam.name.toLowerCase().includes(q) ||
        m.awayTeam.name.toLowerCase().includes(q) ||
        (m.homeTeam.acronym || '').toLowerCase().includes(q) ||
        (m.awayTeam.acronym || '').toLowerCase().includes(q),
    );
  }, [matches, searchQuery]);

  const selectedMatch = useMemo(
    () => filteredMatches.find((m) => m.id === selectedMatchId) || filteredMatches[0] || null,
    [filteredMatches, selectedMatchId],
  );

  const effectiveVipUnlocked = Boolean(access?.isVipUnlocked || isOwnerAdmin || isVipActive);

  return (
    <div className="space-y-5">
      {/* En-tête indépendant FIFA ESPORTS */}
      <div className="bg-gradient-to-br from-[#16130b] via-[#0e0e13] to-[#0b0b0d] border border-[#d4af37]/50 rounded-2xl p-5 shadow-2xl">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
          <div className="space-y-1.5">
            <div className="flex items-center gap-2.5 flex-wrap">
              <div className="w-10 h-10 rounded-xl bg-gradient-to-br from-[#f5d77f] via-[#d4af37] to-[#9b7816] flex items-center justify-center shadow-lg">
                <Gamepad2 className="w-5 h-5 text-black" />
              </div>
              <div>
                <div className="flex items-center gap-2 flex-wrap">
                  <h2 className="text-lg font-black tracking-wide text-white">FIFA ESPORTS</h2>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#231c0b] text-[#f5d77f] border border-[#d4af37]/50">
                    EA SPORTS FC / FIFA
                  </span>
                  <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#14141b] text-gray-300 border border-[#302c22]">
                    SÉPARÉ DU FOOTBALL RÉEL
                  </span>
                </div>
                <p className="text-xs text-gray-300">
                  Matchs officiels, joueurs pros, compétitions, confrontations directes, 1/N/2 (si autorisé), Plus/Moins, BTTS et scores exacts estimés — zéro donnée inventée.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {isOwnerAdmin ? (
              <span className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-xl bg-emerald-950/90 text-emerald-300 border border-emerald-500/50">
                <Crown className="w-3.5 h-3.5 text-[#f5d77f]" />
                ADMIN ARON73 • VIP À VIE GRATUIT
              </span>
            ) : effectiveVipUnlocked ? (
              <span className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-xl bg-[#241e0d] text-[#f5d77f] border border-[#d4af37]/50">
                <ShieldCheck className="w-3.5 h-3.5" />
                MEMBRE VIP ACTIF
              </span>
            ) : (
              <button
                type="button"
                onClick={onOpenVip}
                className="flex items-center gap-1.5 text-[11px] font-bold px-3 py-1.5 rounded-xl bg-[#1b160d] hover:bg-[#2a2110] text-[#f5d77f] border border-[#d4af37]/50 transition-all"
              >
                <Lock className="w-3.5 h-3.5" />
                Débloquer pronostics VIP
              </button>
            )}

            <button
              type="button"
              onClick={() => setAutoRefresh((v) => !v)}
              className={`flex items-center gap-1.5 text-[11px] font-bold px-3 py-2 rounded-xl border transition-all ${
                autoRefresh
                  ? 'bg-[#1f1a0d] text-[#f5d77f] border-[#d4af37]/50'
                  : 'bg-[#14141b] text-gray-400 border-[#2d2719] hover:text-white'
              }`}
              title="Actualisation automatique toutes les 3 minutes (uniquement onglet visible)"
            >
              <span>{autoRefresh ? 'Auto 3 min : ON' : 'Auto 3 min : OFF'}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                if (subTab === 'matches') void loadMatches(true);
                else if (subTab === 'players') void loadPlayers(true);
                else if (subTab === 'competitions') void loadCompetitions(true);
                else if (subTab === 'history') void loadHistory(true);
                else void runDiagnostic(true);
              }}
              disabled={loading || diagLoading}
              className="flex items-center gap-1.5 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 disabled:opacity-60 text-black font-bold text-xs px-3.5 py-2 rounded-xl transition-all"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${loading || diagLoading ? 'animate-spin' : ''}`} />
              Actualiser
            </button>
          </div>
        </div>

        {/* Barre de statut honnête de la source réelle */}
        <div
          className={`mt-4 rounded-xl px-3.5 py-2.5 border text-xs flex flex-col sm:flex-row sm:items-center justify-between gap-2 ${
            available
              ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-100'
              : 'bg-[#1c160b] border-amber-500/45 text-amber-100'
          }`}
        >
          <div className="flex items-center gap-2">
            {available ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0" />
            )}
            <span>
              <strong>{statusLabel}</strong>
              {reasonCode ? ` (${reasonCode})` : ''}
              {gameSlugUsed ? ` • /${gameSlugUsed}` : ''}
              {statusMessage ? ` — ${statusMessage}` : ''}
            </span>
          </div>
          <span className="text-[10px] font-mono text-gray-300 shrink-0">
            Source : PandaScore REST API {updatedAtUtc ? `• ${formatOuagaDateTime(updatedAtUtc)}` : ''}
          </span>
        </div>

        {/* Sous-navigation indépendante FIFA ESPORTS */}
        <div className="mt-4 flex items-center gap-1.5 flex-wrap border-t border-[#2a2417] pt-3.5">
          {[
            { id: 'matches' as const, label: 'Matchs & Calendrier', icon: Calendar },
            { id: 'players' as const, label: 'Équipes & Joueurs Pro', icon: Users },
            { id: 'competitions' as const, label: 'Compétitions FIFA', icon: Trophy },
            { id: 'history' as const, label: 'Historique & Perf.', icon: History },
            { id: 'diagnostic' as const, label: 'Diagnostic Source', icon: BarChart3 },
          ].map(({ id, label, icon: Icon }) => (
            <button
              key={id}
              type="button"
              onClick={() => setSubTab(id)}
              className={`flex items-center gap-1.5 px-3 py-2 rounded-xl text-xs font-bold border transition-all ${
                subTab === id
                  ? 'bg-gradient-to-r from-[#d4af37] to-[#aa820a] text-black border-[#fff2be]/40 shadow-md'
                  : 'bg-[#121218] text-gray-300 hover:text-white border-[#2d2719]'
              }`}
            >
              <Icon className="w-3.5 h-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {errorMsg && (
        <div className="bg-[#2a1515] border border-red-500/45 rounded-xl p-3 text-xs text-red-200 flex items-center gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0" />
          <span>{errorMsg}</span>
        </div>
      )}

      {/* === 1. MATCHS, CALENDRIER & ANALYSE STATISTIQUE === */}
      {subTab === 'matches' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-5">
          <div className="lg:col-span-5 bg-[#101015] border border-[#2d2719] rounded-2xl p-4 space-y-3">
            <div className="flex items-center gap-1.5 flex-wrap">
              {[
                { id: 'all' as const, label: 'Tous' },
                { id: 'upcoming' as const, label: 'À venir' },
                { id: 'running' as const, label: 'En cours' },
                { id: 'past' as const, label: 'Terminés' },
              ].map((f) => (
                <button
                  key={f.id}
                  type="button"
                  onClick={() => {
                    setMatchFilter(f.id);
                    setMatchPage(1);
                  }}
                  className={`px-2.5 py-1.5 rounded-lg text-[11px] font-bold border transition-all ${
                    matchFilter === f.id
                      ? 'bg-[#d4af37] text-black border-[#fff2be]/40'
                      : 'bg-[#181820] text-gray-300 border-[#2b2619] hover:text-white'
                  }`}
                >
                  {f.label}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-gray-400 absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Rechercher joueur, équipe, tournoi..."
                className="w-full bg-[#09090d] border border-[#2d2719] focus:border-[#d4af37] outline-none rounded-xl pl-8 pr-3 py-2 text-xs text-white"
              />
            </div>

            {loading ? (
              <div className="py-10 text-center text-xs text-gray-400">Chargement des données réelles FIFA ESPORTS...</div>
            ) : filteredMatches.length === 0 ? (
              <div className="bg-[#17140d] border border-[#3a2f18] rounded-xl p-4 text-xs text-gray-300 space-y-2.5">
                <div className="font-bold text-[#f5d77f]">
                  {available ? 'AUCUN MATCH ACTUELLEMENT POUR CE FILTRE' : 'DONNÉES INDISPONIBLES'}
                </div>
                <p className="text-[11px] text-gray-400 leading-relaxed">
                  {statusMessage || 'Aucun match réel FIFA / EA SPORTS FC retourné par la source officielle. Aucun match fictif n’est affiché.'}
                </p>
                {available && matchFilter !== 'past' && (
                  <button
                    type="button"
                    onClick={() => {
                      setMatchFilter('past');
                      setMatchPage(1);
                    }}
                    className="bg-[#241e0d] hover:bg-[#322912] border border-[#d4af37]/50 text-[#f5d77f] font-bold text-[11px] px-3 py-1.5 rounded-lg"
                  >
                    Voir l’historique officiel (Terminés)
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-2 max-h-[540px] overflow-y-auto pr-1">
                {filteredMatches.map((m) => {
                  const active = selectedMatch?.id === m.id;
                  return (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => setSelectedMatchId(m.id)}
                      className={`w-full text-left rounded-xl p-3 border transition-all space-y-1.5 ${
                        active
                          ? 'bg-[#1f1a0d] border-[#d4af37] shadow-lg'
                          : 'bg-[#14141b] border-[#292418] hover:border-[#d4af37]/50'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-2 text-[10px]">
                        <span className="text-[#f5d77f] font-bold truncate">{m.leagueName}</span>
                        <span className="px-1.5 py-0.5 rounded bg-[#0c0c10] text-gray-300 border border-[#2f2b22] shrink-0">
                          {m.statusLabel}
                        </span>
                      </div>
                      <div className="flex items-center justify-between gap-2 text-xs font-bold text-white">
                        <span className="truncate">{m.homeTeam.name}</span>
                        <span className="text-[#f5d77f] font-mono shrink-0">
                          {m.homeScore !== null && m.awayScore !== null ? `${m.homeScore} - ${m.awayScore}` : 'VS'}
                        </span>
                        <span className="truncate text-right">{m.awayTeam.name}</span>
                      </div>
                      <div className="flex items-center justify-between text-[10px] text-gray-400">
                        <span>{formatOuagaDateTime(m.beginAt)}</span>
                        <span>{m.matchFormat}</span>
                      </div>
                    </button>
                  );
                })}
              </div>
            )}

            {/* Pagination réelle PandaScore */}
            {available && (matchPage > 1 || hasMoreMatches) && (
              <div className="space-y-2 pt-2 border-t border-[#262115] text-[11px]">
                {hasMoreMatches && (
                  <button
                    type="button"
                    disabled={loading || loadingMore}
                    onClick={() => void loadMatches(false, { pageOverride: matchPage + 1, append: true })}
                    className="w-full py-2 rounded-lg bg-[#1d180c] hover:bg-[#2a2210] border border-[#d4af37]/50 text-[#f5d77f] font-bold disabled:opacity-40 transition-all"
                  >
                    {loadingMore
                      ? 'Chargement de la suite...'
                      : `Charger les ${effectivePerPage} rencontre(s) suivante(s)`}
                  </button>
                )}
                <div className="flex items-center justify-between gap-2">
                  <button
                    type="button"
                    disabled={loading || loadingMore || matchPage <= 1}
                    onClick={() => setMatchPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg bg-[#181820] border border-[#2f291c] text-gray-200 disabled:opacity-40"
                  >
                    ← Précédent
                  </button>
                  <span className="text-gray-400 font-mono text-[10px]">
                    Page {matchPage}
                    {totalAvailableMatches !== null ? ` • ${totalAvailableMatches.toLocaleString('fr-FR')} total` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={loading || loadingMore || !hasMoreMatches}
                    onClick={() => setMatchPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded-lg bg-[#181820] border border-[#2f291c] text-gray-200 disabled:opacity-40"
                  >
                    Suivant →
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="lg:col-span-7 bg-[#101015] border border-[#2d2719] rounded-2xl p-5 space-y-4">
            {!selectedMatch ? (
              <div className="py-12 text-center space-y-2.5">
                <Gamepad2 className="w-8 h-8 text-[#d4af37] mx-auto opacity-80" />
                <div className="text-sm font-black text-white">Sélectionnez une rencontre FIFA / EA SPORTS FC</div>
                <p className="text-xs text-gray-400 max-w-md mx-auto">
                  {available && matches.length === 0
                    ? statusMessage || 'Aucun match EA SPORTS FC / FIFA programmé ou en cours actuellement sur PandaScore.'
                    : <>Dès que la clé serveur <code className="text-[#f5d77f]">PANDASCORE_TOKEN</code> / <code className="text-[#f5d77f]">PANDASCORE_API_KEY</code> est configurée sur Render / Settings &gt; Secrets, les vraies rencontres s’affichent ici automatiquement.</>}
                </p>
              </div>
            ) : (
              <>
                <div className="border-b border-[#2b2517] pb-3.5 space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="text-[11px] font-bold text-[#f5d77f]">{selectedMatch.leagueName}{selectedMatch.serieName ? ` • ${selectedMatch.serieName}` : ''}</span>
                    <span className={`text-[10px] font-bold px-2 py-0.5 rounded border ${reliabilityBadgeClass(selectedMatch.analysis?.reliabilityTier || 'INSUFFISANTE')}`}>
                      Fiabilité : {selectedMatch.analysis?.reliabilityLabel || 'INSUFFISANTE'}
                    </span>
                  </div>
                  <div className="flex items-center justify-between gap-3 pt-1">
                    <div className="text-base font-black text-white">{selectedMatch.homeTeam.name}</div>
                    <div className="text-lg font-black text-[#f5d77f] font-mono">
                      {selectedMatch.homeScore !== null && selectedMatch.awayScore !== null
                        ? `${selectedMatch.homeScore} - ${selectedMatch.awayScore}`
                        : 'VS'}
                    </div>
                    <div className="text-base font-black text-white text-right">{selectedMatch.awayTeam.name}</div>
                  </div>
                  <div className="text-[11px] text-gray-400">
                    {formatOuagaDateTime(selectedMatch.beginAt)} • {selectedMatch.matchFormat}
                  </div>
                </div>

                {selectedMatch.analysis && (
                  <div className="space-y-4">
                    <div className="text-[11px] text-gray-300 bg-[#16161d] border border-[#2d2719] rounded-xl p-3">
                      {selectedMatch.analysis.formatNote}
                    </div>

                    {selectedMatch.analysis.insufficientData ? (
                      <div className="bg-[#1b160c] border border-amber-500/45 rounded-xl p-4 text-xs text-amber-100 space-y-1">
                        <div className="font-bold text-[#f5d77f]">DONNÉES STATISTIQUES INSUFFISANTES</div>
                        <p>{selectedMatch.analysis.reason}</p>
                      </div>
                    ) : selectedMatch.analysis.locked ? (
                      <div className="bg-[#19150b] border border-[#d4af37]/50 rounded-xl p-4 text-xs text-gray-200 space-y-2.5">
                        <div className="flex items-center gap-2 font-bold text-[#f5d77f]">
                          <Lock className="w-4 h-4" />
                          <span>Pronostics avancés FIFA ESPORTS réservés VIP / ADMIN ARON73</span>
                        </div>
                        <p className="text-[11px] text-gray-300">{selectedMatch.analysis.lockReason}</p>
                        <button
                          type="button"
                          onClick={onOpenVip}
                          className="bg-gradient-to-r from-[#f5d77f] to-[#d4af37] text-black font-bold text-xs px-4 py-2 rounded-xl"
                        >
                          Ouvrir l’espace VIP / Admin
                        </button>
                      </div>
                    ) : (
                      <>
                        {/* En-tête Risque / Recommandation / Méthode */}
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                          <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-2.5">
                            <div className="text-[10px] text-gray-400">Recommandation</div>
                            <div className={`font-black mt-0.5 ${
                              selectedMatch.analysis.recommendation === 'JOUABLE'
                                ? 'text-emerald-300'
                                : selectedMatch.analysis.recommendation === 'PASSER'
                                  ? 'text-red-400'
                                  : 'text-[#f5d77f]'
                            }`}>
                              {selectedMatch.analysis.recommendation || 'PRUDENT'}
                            </div>
                          </div>
                          <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-2.5">
                            <div className="text-[10px] text-gray-400">Niveau de risque</div>
                            <div className="font-black text-white mt-0.5">{selectedMatch.analysis.riskLevel || 'MODÉRÉ'}</div>
                          </div>
                          <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-2.5">
                            <div className="text-[10px] text-gray-400">Pronostic analysé</div>
                            <div className="font-bold text-[#f5d77f] mt-0.5 truncate">
                              {selectedMatch.analysis.recommendedPick
                                ? `${selectedMatch.analysis.recommendedPick} (${selectedMatch.analysis.recommendedPickPct}%)`
                                : 'Non concluant'}
                            </div>
                          </div>
                        </div>

                        {/* Elo Ratings */}
                        {selectedMatch.analysis.eloRatings && (
                          <div className="bg-[#14141b] border border-[#2d2719] rounded-xl px-3 py-2 flex items-center justify-between text-[11px] text-gray-200 flex-wrap gap-2">
                            <span className="text-gray-400">Elo pré-match (matchs antérieurs uniquement)</span>
                            <span className="font-mono font-bold text-[#f5d77f]">
                              {selectedMatch.homeTeam.name} {selectedMatch.analysis.eloRatings.home} · {selectedMatch.awayTeam.name} {selectedMatch.analysis.eloRatings.away} ({selectedMatch.analysis.eloRatings.diff >= 0 ? '+' : ''}{selectedMatch.analysis.eloRatings.diff})
                            </span>
                          </div>
                        )}

                        {/* 1/N/2 ou Victoire A/B selon format */}
                        {selectedMatch.analysis.probabilities1N2 && (
                          <div className="space-y-2">
                            <h4 className="text-xs font-black text-[#f5d77f] uppercase tracking-wide">
                              {selectedMatch.analysis.drawApplicable ? 'Pronostic 1 / N / 2' : 'Issue (format sans match nul)'}
                            </h4>
                            <div className={`grid gap-2 ${selectedMatch.analysis.drawApplicable ? 'grid-cols-3' : 'grid-cols-2'}`}>
                              <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3 text-center">
                                <div className="text-[10px] text-gray-400 truncate">1 · {selectedMatch.homeTeam.name}</div>
                                <div className="text-lg font-black text-white">{selectedMatch.analysis.probabilities1N2.homeWinPct}%</div>
                              </div>
                              {selectedMatch.analysis.drawApplicable && (
                                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3 text-center">
                                  <div className="text-[10px] text-gray-400">N · Match nul</div>
                                  <div className="text-lg font-black text-[#f5d77f]">{selectedMatch.analysis.probabilities1N2.drawPct}%</div>
                                </div>
                              )}
                              <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3 text-center">
                                <div className="text-[10px] text-gray-400 truncate">2 · {selectedMatch.awayTeam.name}</div>
                                <div className="text-lg font-black text-white">{selectedMatch.analysis.probabilities1N2.awayWinPct}%</div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Double Chance si match nul autorisé */}
                        {selectedMatch.analysis.doubleChance?.available && (
                          <div className="space-y-1.5">
                            <h4 className="text-xs font-black text-[#f5d77f] uppercase tracking-wide">Double Chance</h4>
                            <div className="grid grid-cols-3 gap-2 text-center">
                              <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-2.5">
                                <div className="text-[10px] text-gray-400">1X</div>
                                <div className="text-sm font-black text-white">{selectedMatch.analysis.doubleChance.dc1XPct}%</div>
                              </div>
                              <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-2.5">
                                <div className="text-[10px] text-gray-400">X2</div>
                                <div className="text-sm font-black text-white">{selectedMatch.analysis.doubleChance.dcX2Pct}%</div>
                              </div>
                              <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-2.5">
                                <div className="text-[10px] text-gray-400">12</div>
                                <div className="text-sm font-black text-white">{selectedMatch.analysis.doubleChance.dc12Pct}%</div>
                              </div>
                            </div>
                          </div>
                        )}

                        {/* Transparence honnête sur les buts en mode series_wins */}
                        {selectedMatch.analysis.goalsStatsAvailable === false ? (
                          <div className="bg-[#18140d] border border-[#3a2f18] rounded-xl p-3 text-[11px] text-gray-300 leading-relaxed">
                            <strong className="text-[#f5d77f]">Scores de série uniquement :</strong>{' '}
                            {selectedMatch.analysis.goalsUnavailableReason || 'PandaScore fournit uniquement le résultat officiel de la rencontre (1-0 = victoire, 0-0 = nul), sans le nombre de buts inscrits dans le match. Aucun Over/Under buts, BTTS ni score exact fictif n’est affiché.'}
                          </div>
                        ) : (
                          <>
                            {/* BTTS & Buts attendus */}
                            {selectedMatch.analysis.btts && selectedMatch.analysis.expectedGoals && (
                              <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3 text-center">
                                  <div className="text-[10px] text-gray-400">Buts attendus (Poisson)</div>
                                  <div className="text-base font-black text-[#f5d77f]">
                                    {selectedMatch.analysis.expectedGoals.total} ({selectedMatch.analysis.expectedGoals.home} / {selectedMatch.analysis.expectedGoals.away})
                                  </div>
                                </div>
                                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3 text-center">
                                  <div className="text-[10px] text-gray-400">BTTS · OUI</div>
                                  <div className="text-base font-black text-emerald-300">{selectedMatch.analysis.btts.yesPct}%</div>
                                </div>
                                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3 text-center">
                                  <div className="text-[10px] text-gray-400">BTTS · NON</div>
                                  <div className="text-base font-black text-white">{selectedMatch.analysis.btts.noPct}%</div>
                                </div>
                              </div>
                            )}

                            {/* Plus / Moins de buts (0.5 -> 7.5) */}
                            {selectedMatch.analysis.overUnderLines.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-black text-[#f5d77f] uppercase tracking-wide">
                                  Plus / Moins de buts (0.5 → 7.5)
                                </h4>
                                <div className="overflow-x-auto border border-[#2d2719] rounded-xl">
                                  <table className="w-full text-xs">
                                    <thead className="bg-[#18150d] text-[#f5d77f]">
                                      <tr>
                                        <th className="py-2 px-3 text-left">Seuil</th>
                                        <th className="py-2 px-3 text-right">Plus de</th>
                                        <th className="py-2 px-3 text-right">Moins de</th>
                                      </tr>
                                    </thead>
                                    <tbody className="divide-y divide-[#232018]">
                                      {selectedMatch.analysis.overUnderLines.map((row) => (
                                        <tr key={row.line} className="bg-[#121218]">
                                          <td className="py-1.5 px-3 font-bold text-white">{row.line} buts</td>
                                          <td className="py-1.5 px-3 text-right text-emerald-300 font-semibold">{row.overPct}%</td>
                                          <td className="py-1.5 px-3 text-right text-gray-200 font-semibold">{row.underPct}%</td>
                                        </tr>
                                      ))}
                                    </tbody>
                                  </table>
                                </div>
                              </div>
                            )}

                            {/* Scores exacts estimés */}
                            {selectedMatch.analysis.exactScoresEstimated.length > 0 && (
                              <div className="space-y-2">
                                <h4 className="text-xs font-black text-[#f5d77f] uppercase tracking-wide">
                                  Scores exacts estimés (Top 5)
                                </h4>
                                <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                  {selectedMatch.analysis.exactScoresEstimated.map((sc) => (
                                    <div key={sc.score} className="bg-[#16161d] border border-[#d4af37]/35 rounded-xl p-2.5 text-center">
                                      <div className="text-sm font-black text-white font-mono">{sc.score}</div>
                                      <div className="text-[11px] font-bold text-[#f5d77f]">{sc.probabilityPct}%</div>
                                    </div>
                                  ))}
                                </div>
                              </div>
                            )}
                          </>
                        )}

                        {/* Justifications statistiques du modèle */}
                        {Array.isArray(selectedMatch.analysis.justifications) && selectedMatch.analysis.justifications.length > 0 && (
                          <div className="bg-[#14141b] border border-[#2d2719] rounded-xl p-3.5 space-y-1.5">
                            <div className="text-xs font-black text-[#f5d77f]">
                              Justification statistique ({selectedMatch.analysis.modelMethod || 'Moteur FIFA'})
                            </div>
                            <ul className="space-y-1 text-[11px] text-gray-300 list-disc pl-4">
                              {selectedMatch.analysis.justifications.map((line, i) => (
                                <li key={`just-${i}`}>{line}</li>
                              ))}
                            </ul>
                          </div>
                        )}
                      </>
                    )}

                    {/* Confrontations directes (H2H) */}
                    <div className="bg-[#14141b] border border-[#2d2719] rounded-xl p-3.5 space-y-2">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-black text-[#f5d77f]">Confrontations directes (H2H)</span>
                        <span className="text-gray-300 font-mono">
                          {selectedMatch.analysis.h2h.totalMatches} match(s) • V:{selectedMatch.analysis.h2h.homeWins} / N:{selectedMatch.analysis.h2h.draws} / D:{selectedMatch.analysis.h2h.awayWins}
                        </span>
                      </div>
                      {selectedMatch.analysis.h2h.recentMatches.length === 0 ? (
                        <div className="text-[11px] text-gray-400">Aucune confrontation directe récente disponible dans l’historique officiel récupéré.</div>
                      ) : (
                        <div className="space-y-1">
                          {selectedMatch.analysis.h2h.recentMatches.map((h) => (
                            <div key={h.id} className="flex items-center justify-between text-[11px] text-gray-200 bg-[#0d0d12] rounded-lg px-2.5 py-1.5">
                              <span className="truncate">{h.homeName} vs {h.awayName}</span>
                              <span className="font-mono font-bold text-[#f5d77f] shrink-0">{h.score}</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        </div>
      )}

      {/* === 2. ÉQUIPES & JOUEURS PRO === */}
      {subTab === 'players' && (
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
          <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-black text-[#f5d77f] flex items-center gap-2">
              <Users className="w-4 h-4" /> Joueurs professionnels FIFA / EA FC ({players.length})
            </h3>
            {loading ? (
              <div className="text-xs text-gray-400 py-8 text-center">Chargement...</div>
            ) : players.length === 0 ? (
              <div className="text-xs text-gray-400 bg-[#17140d] border border-[#3a2f18] rounded-xl p-4">
                DONNÉES INDISPONIBLES — {statusMessage || 'Aucun joueur professionnel retourné.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[460px] overflow-y-auto">
                {players.map((p) => {
                  const safeImg = safeHttpsUrl(p.imageUrl);
                  return (
                    <div key={p.id} className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3 flex items-center gap-2.5">
                      {safeImg ? (
                        <img src={safeImg} alt={p.name} className="w-9 h-9 rounded-lg object-cover border border-[#d4af37]/40 shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#211c10] text-[#f5d77f] font-black text-xs flex items-center justify-center shrink-0">
                          {p.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{p.name}</div>
                        <div className="text-[10px] text-gray-400 truncate">
                          {p.acronym || 'Pro'}{p.location ? ` • ${p.location}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-4 space-y-3">
            <h3 className="text-sm font-black text-[#f5d77f] flex items-center gap-2">
              <ShieldCheck className="w-4 h-4" /> Équipes / Clubs Esports ({teams.length})
            </h3>
            {loading ? (
              <div className="text-xs text-gray-400 py-8 text-center">Chargement...</div>
            ) : teams.length === 0 ? (
              <div className="text-xs text-gray-400 bg-[#17140d] border border-[#3a2f18] rounded-xl p-4">
                DONNÉES INDISPONIBLES — {statusMessage || 'Aucune équipe esports retournée.'}
              </div>
            ) : (
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 max-h-[460px] overflow-y-auto">
                {teams.map((t) => {
                  const safeImg = safeHttpsUrl(t.imageUrl);
                  return (
                    <div key={t.id} className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3 flex items-center gap-2.5">
                      {safeImg ? (
                        <img src={safeImg} alt={t.name} className="w-9 h-9 rounded-lg object-contain bg-[#0b0b0f] p-1 border border-[#d4af37]/40 shrink-0" />
                      ) : (
                        <div className="w-9 h-9 rounded-lg bg-[#211c10] text-[#f5d77f] font-black text-xs flex items-center justify-center shrink-0">
                          {(t.acronym || t.name).slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <div className="min-w-0">
                        <div className="text-xs font-bold text-white truncate">{t.name}</div>
                        <div className="text-[10px] text-gray-400 truncate">
                          {t.acronym || t.game}{t.location ? ` • ${t.location}` : ''}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* === 3. ANALYSE DES COMPÉTITIONS FIFA === */}
      {subTab === 'competitions' && (
        <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-4 space-y-3">
          <h3 className="text-sm font-black text-[#f5d77f] flex items-center gap-2">
            <Trophy className="w-4 h-4" /> Analyse des compétitions FIFA / EA SPORTS FC ({competitions.length})
          </h3>
          {loading ? (
            <div className="text-xs text-gray-400 py-8 text-center">Chargement...</div>
          ) : competitions.length === 0 ? (
            <div className="text-xs text-gray-400 bg-[#17140d] border border-[#3a2f18] rounded-xl p-4">
              DONNÉES INDISPONIBLES — {statusMessage || 'Aucune compétition réelle disponible actuellement.'}
            </div>
          ) : (
            <div className="overflow-x-auto border border-[#2d2719] rounded-xl">
              <table className="w-full text-xs">
                <thead className="bg-[#18150d] text-[#f5d77f]">
                  <tr>
                    <th className="py-2.5 px-3 text-left">Compétition</th>
                    <th className="py-2.5 px-3 text-right">Matchs</th>
                    <th className="py-2.5 px-3 text-right">À venir</th>
                    <th className="py-2.5 px-3 text-right">Terminés</th>
                    <th className="py-2.5 px-3 text-right">V1 / N / V2</th>
                    <th className="py-2.5 px-3 text-right">
                      {scoreUnit === 'goals' ? 'Moy. buts / BTTS' : 'Type de score'}
                    </th>
                    <th className="py-2.5 px-3 text-right">Dernier match</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-[#232018]">
                  {competitions.map((c) => (
                    <tr key={c.key} className="bg-[#121218]">
                      <td className="py-2 px-3">
                        <div className="font-bold text-white">{c.leagueName}</div>
                        {c.serieName && <div className="text-[10px] text-gray-400">{c.serieName}</div>}
                      </td>
                      <td className="py-2 px-3 text-right text-gray-200">{c.totalMatches}</td>
                      <td className="py-2 px-3 text-right text-[#f5d77f]">{c.upcomingCount}</td>
                      <td className="py-2 px-3 text-right text-emerald-300">{c.finishedCount}</td>
                      <td className="py-2 px-3 text-right text-white font-mono">
                        {c.homeWins ?? '—'} / {c.draws ?? '—'} / {c.awayWins ?? '—'}
                      </td>
                      <td className="py-2 px-3 text-right text-gray-300 font-mono text-[11px]">
                        {c.scoreUnit === 'goals' && c.avgGoalsPerMatch !== null
                          ? `${c.avgGoalsPerMatch} · ${c.bttsRatePct ?? 'N/D'}%`
                          : 'Résultat série'}
                      </td>
                      <td className="py-2 px-3 text-right text-gray-400 font-mono text-[10px]">
                        {c.latestMatchAt ? c.latestMatchAt.slice(0, 10) : '—'}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      )}

      {/* === 4. HISTORIQUE DES RÉSULTATS & PERFORMANCES === */}
      {subTab === 'history' && (
        <div className="space-y-5">
          {/* Performance réelle du moteur FIFA (backtest sans fuite future, échecs inclus) */}
          {backtest && backtest.available && (
            <div className="bg-[#101015] border border-[#d4af37]/40 rounded-2xl p-4 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                <div>
                  <h3 className="text-sm font-black text-[#f5d77f]">
                    Performance réelle du moteur FIFA (Backtest sans fuite future)
                  </h3>
                  <p className="text-[11px] text-gray-400">
                    {backtest.engineMethod} · {backtest.evaluatedMatches} match(s) évalué(s) sur {backtest.totalUniqueFinished} unique(s) (échecs inclus, zéro doublon).
                  </p>
                </div>
                <span className="text-[10px] font-mono text-gray-300">
                  {backtest.dateRange.fromUtc ? backtest.dateRange.fromUtc.slice(0, 10) : '—'} → {backtest.dateRange.toUtc ? backtest.dateRange.toUtc.slice(0, 10) : '—'}
                </span>
              </div>

              <div className="grid grid-cols-2 lg:grid-cols-5 gap-2.5 text-xs">
                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3">
                  <div className="text-[10px] text-gray-400">Taux de réussite</div>
                  <div className="text-base font-black text-[#f5d77f] mt-0.5">
                    {backtest.outcomeMarket.hitRatePct !== null ? `${backtest.outcomeMarket.hitRatePct}%` : 'N/D'}
                  </div>
                  {backtest.outcomeMarket.hitRateCI95Pct && (
                    <div className="text-[10px] text-gray-400 font-mono">
                      IC 95% : {backtest.outcomeMarket.hitRateCI95Pct.low}–{backtest.outcomeMarket.hitRateCI95Pct.high}%
                    </div>
                  )}
                </div>
                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3">
                  <div className="text-[10px] text-gray-400">Réussis / Échoués</div>
                  <div className="text-base font-black text-white mt-0.5 font-mono">
                    <span className="text-emerald-300">{backtest.outcomeMarket.hits}</span>
                    {' / '}
                    <span className="text-red-400">{backtest.outcomeMarket.misses}</span>
                  </div>
                </div>
                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3">
                  <div className="text-[10px] text-gray-400">Brier Score</div>
                  <div className="text-base font-black text-white mt-0.5 font-mono">
                    {backtest.outcomeMarket.brierScore ?? 'N/D'}
                  </div>
                </div>
                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3">
                  <div className="text-[10px] text-gray-400">LogLoss</div>
                  <div className="text-base font-black text-white mt-0.5 font-mono">
                    {backtest.outcomeMarket.logLoss ?? 'N/D'}
                  </div>
                </div>
                <div className="bg-[#16161d] border border-[#2d2719] rounded-xl p-3">
                  <div className="text-[10px] text-gray-400">Réf. (50% / biais J1)</div>
                  <div className="text-base font-black text-gray-200 mt-0.5 font-mono">
                    50% / {backtest.outcomeMarket.baselineHomeBiasPct ?? '—'}%
                  </div>
                </div>
              </div>

              {backtest.byCompetition.length > 0 && (
                <div className="overflow-x-auto border border-[#2d2719] rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-[#18150d] text-[#f5d77f]">
                      <tr>
                        <th className="py-2 px-3 text-left">Compétition</th>
                        <th className="py-2 px-3 text-right">Évalués</th>
                        <th className="py-2 px-3 text-right">V / D</th>
                        <th className="py-2 px-3 text-right">Réussite</th>
                        <th className="py-2 px-3 text-right">Brier</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#232018]">
                      {backtest.byCompetition.map((c) => (
                        <tr key={c.leagueName} className="bg-[#121218]">
                          <td className="py-1.5 px-3 font-bold text-white">{c.leagueName}</td>
                          <td className="py-1.5 px-3 text-right text-gray-300">{c.count}</td>
                          <td className="py-1.5 px-3 text-right font-mono">
                            <span className="text-emerald-300">{c.hits}</span> / <span className="text-red-400">{c.misses}</span>
                          </td>
                          <td className="py-1.5 px-3 text-right font-bold text-[#f5d77f]">{c.hitRatePct !== null ? `${c.hitRatePct}%` : 'N/D'}</td>
                          <td className="py-1.5 px-3 text-right text-gray-300 font-mono">{c.avgBrier ?? 'N/D'}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          )}

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
            <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-black text-[#f5d77f] flex items-center gap-2">
                <History className="w-4 h-4" /> Résultats officiels ({historyResults.length})
              </h3>
              {loading ? (
                <div className="text-xs text-gray-400 py-8 text-center">Chargement...</div>
              ) : historyResults.length === 0 ? (
                <div className="text-xs text-gray-400 bg-[#17140d] border border-[#3a2f18] rounded-xl p-4">
                  DONNÉES INDISPONIBLES — {statusMessage || 'Aucun résultat officiel terminé récupéré.'}
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto">
                  {historyResults.map((m) => (
                    <div key={m.id} className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3 space-y-1">
                      <div className="flex items-center justify-between text-[10px] text-gray-400">
                        <span className="text-[#f5d77f] font-bold truncate">{m.leagueName}</span>
                        <span>{formatOuagaDateTime(m.beginAt)}</span>
                      </div>
                      <div className="flex items-center justify-between text-xs font-bold text-white">
                        <span className="truncate">{m.homeTeam.name}</span>
                        <span className="font-mono text-[#f5d77f] px-2">{m.homeScore} - {m.awayScore}</span>
                        <span className="truncate text-right">{m.awayTeam.name}</span>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {available && (historyPage > 1 || hasMoreHistory) && (
                <div className="flex items-center justify-between gap-2 pt-2 border-t border-[#262115] text-[11px]">
                  <button
                    type="button"
                    disabled={loading || historyPage <= 1}
                    onClick={() => setHistoryPage((p) => Math.max(1, p - 1))}
                    className="px-2.5 py-1 rounded-lg bg-[#181820] border border-[#2f291c] text-gray-200 disabled:opacity-40"
                  >
                    ← Précédent
                  </button>
                  <span className="text-gray-400 font-mono text-[10px]">
                    Page {historyPage}
                    {historyTotalAvailable !== null ? ` • ${historyTotalAvailable.toLocaleString('fr-FR')} total` : ''}
                  </span>
                  <button
                    type="button"
                    disabled={loading || !hasMoreHistory}
                    onClick={() => setHistoryPage((p) => p + 1)}
                    className="px-2.5 py-1 rounded-lg bg-[#181820] border border-[#2f291c] text-gray-200 disabled:opacity-40"
                  >
                    Suivant →
                  </button>
                </div>
              )}
            </div>

            <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-4 space-y-3">
              <h3 className="text-sm font-black text-[#f5d77f] flex items-center gap-2">
                <BarChart3 className="w-4 h-4" /> Classement Elo & Forme ({performances.length})
              </h3>
              {loading ? (
                <div className="text-xs text-gray-400 py-8 text-center">Chargement...</div>
              ) : performances.length === 0 ? (
                <div className="text-xs text-gray-400 bg-[#17140d] border border-[#3a2f18] rounded-xl p-4">
                  DONNÉES INDISPONIBLES — Aucun bilan de performance calculable sans scores officiels.
                </div>
              ) : (
                <div className="space-y-2 max-h-[460px] overflow-y-auto">
                  {performances.map((p) => (
                    <div key={p.entityId} className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3 flex items-center justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="text-xs font-bold text-white truncate">{p.name}</div>
                        <div className="text-[10px] text-gray-400">
                          {p.matchesCount} M · V:{p.wins} N:{p.draws} D:{p.losses}
                          {p.eloRating !== null && p.eloRating !== undefined ? ` · Elo ${p.eloRating}` : ''}
                          {p.scoreUnit === 'goals' && p.avgGoalsFor !== null ? ` · Moy. ${p.avgGoalsFor}/${p.avgGoalsAgainst}` : ''}
                        </div>
                      </div>
                      <div className="text-right shrink-0 space-y-1">
                        <div className="text-xs font-black text-[#f5d77f]">{p.winRatePct !== null ? `${p.winRatePct}%` : 'N/D'}</div>
                        <div className="flex items-center gap-1 justify-end">
                          {p.form.map((f, idx) => (
                            <span
                              key={`${p.entityId}-${idx}`}
                              className={`text-[9px] font-black px-1.5 py-0.5 rounded ${
                                f === 'V'
                                  ? 'bg-emerald-950 text-emerald-300'
                                  : f === 'N'
                                    ? 'bg-amber-950 text-amber-300'
                                    : 'bg-red-950 text-red-300'
                              }`}
                            >
                              {f}
                            </span>
                          ))}
                        </div>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* === 5. DIAGNOSTIC SOURCE RÉELLE PANDASCORE === */}
      {subTab === 'diagnostic' && (
        <div className="bg-[#101015] border border-[#2d2719] rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between flex-wrap gap-3">
            <div>
              <h3 className="text-sm font-black text-[#f5d77f]">Diagnostic PandaScore REST API (EA SPORTS FC / FIFA)</h3>
              <p className="text-xs text-gray-400">
                La clé <code className="text-white">PANDA_SCORE_API_KEY</code> / <code className="text-white">PANDASCORE_API_KEY</code> / <code className="text-white">PANDASCORE_TOKEN</code> reste exclusivement côté serveur (Render / Settings &gt; Secrets). Elle n’est jamais exposée dans le navigateur, Android ni GitHub.
              </p>
            </div>
            <button
              type="button"
              onClick={() => void runDiagnostic(true)}
              disabled={diagLoading}
              className="bg-gradient-to-r from-[#f5d77f] to-[#d4af37] text-black font-bold text-xs px-4 py-2 rounded-xl flex items-center gap-2 disabled:opacity-60"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${diagLoading ? 'animate-spin' : ''}`} />
              Tester PandaScore
            </button>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Clé configurée</div>
              <div className="font-black text-white mt-0.5">{diagnostic?.keyConfigured || diagnostic?.configured ? 'OUI (côté serveur)' : 'NON'}</div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Connexion réelle</div>
              <div className={`font-black mt-0.5 ${diagnostic?.connected ? 'text-emerald-300' : 'text-red-400'}`}>
                {diagnostic?.connected ? 'CONNECTÉE' : 'INDISPONIBLE'}
              </div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Code / Statut</div>
              <div className="font-black text-[#f5d77f] mt-0.5">{diagnostic?.errorCode || diagnostic?.statusLabel || '—'}</div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Variable serveur</div>
              <div className="font-mono font-bold text-white mt-0.5">{diagnostic?.envVarUsed || 'PANDA_SCORE_API_KEY / PANDASCORE_API_KEY'}</div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Matchs lus (À venir / Live / Terminés)</div>
              <div className="font-mono font-black text-white mt-0.5">
                {diagnostic?.counts
                  ? `${diagnostic.counts.upcoming} / ${diagnostic.counts.running} / ${diagnostic.counts.past}`
                  : '—'}
              </div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Dernière synchro réussie</div>
              <div className="font-mono font-bold text-emerald-300 mt-0.5 text-[11px]">
                {diagnostic?.lastSuccessSyncAtUtc ? formatOuagaDateTime(diagnostic.lastSuccessSyncAtUtc) : 'Aucune'}
              </div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Limite requêtes (PandaScore)</div>
              <div className="font-mono font-bold text-white mt-0.5">
                {diagnostic?.rateLimit?.remaining !== null && diagnostic?.rateLimit?.remaining !== undefined
                  ? `${diagnostic.rateLimit.remaining}${diagnostic.rateLimit.limit ? ` / ${diagnostic.rateLimit.limit}` : ''}`
                  : 'N/D'}
                {diagnostic?.rateLimit?.cooldownActive ? ' (pause 429)' : ''}
              </div>
            </div>
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3">
              <div className="text-[10px] text-gray-400">Pagination / Cache</div>
              <div className="font-mono font-bold text-white mt-0.5">
                {(() => {
                  const pastTotal = diagnostic?.pagination?.byEndpoint?.past?.totalHeader ?? diagnostic?.pagination?.lastTotalHeader;
                  const perPageHdr = diagnostic?.pagination?.byEndpoint?.past?.perPageHeader ?? diagnostic?.pagination?.lastPerPageHeader;
                  const ttl = diagnostic?.pagination?.cacheTtlMinutes ?? 15;
                  if (pastTotal !== null && pastTotal !== undefined) {
                    return `${pastTotal.toLocaleString('fr-FR')} terminés${perPageHdr ? ` (${perPageHdr}/p)` : ''} • cache ${ttl} min`;
                  }
                  return `Cache ${ttl} min`;
                })()}
              </div>
            </div>
          </div>

          <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3 text-[11px] text-gray-300 flex flex-wrap gap-2">
            <span className="text-[#f5d77f] font-bold">Routes vérifiées :</span>
            <code className="text-white">/api/fifa/diagnostic</code>
            <code className="text-white">/api/fifa/matches/upcoming</code>
            <code className="text-white">/api/fifa/matches/running</code>
            <code className="text-white">/api/fifa/matches/past</code>
          </div>

          {(diagnostic?.upcomingDiagnostics?.explanation || diagnostic?.goalsNote) && (
            <div className="bg-[#15151d] border border-[#2b2518] rounded-xl p-3.5 text-[11px] text-gray-300 space-y-1.5">
              {diagnostic.upcomingDiagnostics?.explanation && (
                <div>
                  <strong className="text-[#f5d77f]">Diagnostic « À venir » :</strong>{' '}
                  {diagnostic.upcomingDiagnostics.explanation}
                </div>
              )}
              {diagnostic.goalsNote && (
                <div>
                  <strong className="text-[#f5d77f]">Type de score ({diagnostic.scoreUnit || 'series_wins'}) :</strong>{' '}
                  {diagnostic.goalsNote}
                </div>
              )}
            </div>
          )}

          {(diagnostic?.message || diagnostic?.error) && (
            <div className="bg-[#16140e] border border-[#3a2f18] rounded-xl p-3 text-xs text-gray-200">
              {diagnostic.message || diagnostic.error}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
