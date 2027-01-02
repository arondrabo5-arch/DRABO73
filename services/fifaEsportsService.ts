/**
 * Service indépendant FIFA / EA SPORTS FC ESPORTS — DRABO73 VIP PRONOS V4.0.4
 *
 * Règles strictes :
 * - Totalement séparé du moteur de football réel (football-data.org v4 / API-Football v3).
 * - Source réelle unique : PandaScore REST API (https://api.pandascore.co) — slugs `fifa` / `ea-sports-fc`.
 * - La clé serveur `PANDASCORE_TOKEN` / `PANDASCORE_API_KEY` reste EXCLUSIVEMENT côté serveur.
 * - Zéro match fictif, zéro résultat inventé, zéro statistique simulée.
 * - Détection honnête du type de score (`series_wins` vs `goals`) :
 *   sur PandaScore `/fifa`, les scores officiels sont des résultats de série/rencontre
 *   (ex. 1-0 = victoire, 0-0 = nul), PAS les buts inscrits dans le match.
 *   Aucun marché Over/Under buts ni BTTS n'est donc fabriqué en mode `series_wins`.
 * - Zéro fuite future / auto-fuite : toute analyse d'un match utilise uniquement
 *   les rencontres officielles terminées STRICTEMENT antérieures au coup d'envoi.
 */

export const PANDASCORE_BASE_URL = 'https://api.pandascore.co';
export const FIFA_PRIMARY_GAME_SLUG = 'ea-sports-fc';
export const FIFA_FALLBACK_GAME_SLUG = 'fifa';
export const FIFA_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const FIFA_SUPPORTED_OVER_UNDER_LINES = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5] as const;

export type FifaReliabilityTier = 'HAUTE' | 'MODÉRÉE' | 'LIMITÉE' | 'INSUFFISANTE';
export type FifaScoreUnit = 'series_wins' | 'goals';
export type FifaRiskLevel = 'FAIBLE' | 'MODÉRÉ' | 'ÉLEVÉ' | 'TRÈS ÉLEVÉ';
export type FifaRecommendationTier = 'JOUABLE' | 'PRUDENT' | 'TRÈS PRUDENT' | 'PASSER';

export interface FifaKeyInfo {
  key: string | null;
  envVarUsed: string | null;
  cleaned: boolean;
  length: number;
}

export interface FifaEntity {
  id: number;
  name: string;
  acronym: string | null;
  slug: string | null;
  type: 'team' | 'player';
  imageUrl: string | null;
  location: string | null;
  game: string;
}

export interface FifaMatchRecord {
  id: number;
  name: string;
  slug: string | null;
  game: string;
  status: 'not_started' | 'running' | 'finished' | 'canceled' | 'postponed' | 'unknown';
  statusLabel: string;
  beginAt: string | null;
  scheduledAt: string | null;
  endAt: string | null;
  drawAllowed: boolean;
  matchFormat: string;
  numberOfGames: number | null;
  videogameTitle: string | null;
  leagueName: string;
  serieName: string;
  tournamentName: string;
  homeTeam: FifaEntity;
  awayTeam: FifaEntity;
  homeScore: number | null;
  awayScore: number | null;
  winnerId: number | null;
  sourceUrl: string | null;
  source: 'PandaScore API';
  isOfficialScore: boolean;
}

export interface FifaOverUnderLine {
  line: number;
  overPct: number;
  underPct: number;
  checkSumPct: number;
}

export interface FifaExactScore {
  score: string;
  homeGoals: number;
  awayGoals: number;
  probabilityPct: number;
}

export interface FifaDoubleChance {
  available: boolean;
  dc1XPct: number | null;
  dcX2Pct: number | null;
  dc12Pct: number | null;
  bestChoice: '1X' | 'X2' | '12' | null;
  bestPct: number | null;
  note: string;
}

export interface FifaH2HSummary {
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
}

export interface FifaTeamPerformance {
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
  drawRatePct: number | null;
  bttsRatePct: number | null;
  form: string[];
  formScorePct: number | null;
  eloRating: number | null;
  scoreUnit: FifaScoreUnit;
}

export interface FifaMatchAnalysis {
  available: boolean;
  insufficientData: boolean;
  reasonCode: string | null;
  reason: string | null;
  scoreUnit: FifaScoreUnit;
  goalsStatsAvailable: boolean;
  goalsUnavailableReason: string | null;
  modelMethod: string;
  zeroFutureLeakage: boolean;
  reliabilityTier: FifaReliabilityTier;
  reliabilityScore: number | null;
  reliabilityLabel: string;
  riskLevel: FifaRiskLevel;
  riskFlags: string[];
  recommendation: FifaRecommendationTier;
  recommendedPick: string | null;
  recommendedPickPct: number | null;
  justifications: string[];
  eloRatings: {
    home: number;
    away: number;
    diff: number;
  } | null;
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
  doubleChance: FifaDoubleChance | null;
  overUnderLines: FifaOverUnderLine[];
  btts: {
    yesPct: number;
    noPct: number;
    checkSumPct: number;
  } | null;
  exactScoresEstimated: FifaExactScore[];
  h2h: FifaH2HSummary;
  homePerformance: FifaTeamPerformance;
  awayPerformance: FifaTeamPerformance;
  disclaimer: string;
}

export interface FifaCompetitionSummary {
  key: string;
  leagueName: string;
  serieName: string;
  game: string;
  scoreUnit: FifaScoreUnit;
  totalMatches: number;
  upcomingCount: number;
  runningCount: number;
  finishedCount: number;
  matchesWithScores: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeWinRatePct: number | null;
  awayWinRatePct: number | null;
  avgGoalsPerMatch: number | null;
  bttsRatePct: number | null;
  drawRatePct: number | null;
  latestMatchAt: string | null;
}

export interface FifaBacktestReport {
  available: boolean;
  engineMethod: string;
  scoreUnit: FifaScoreUnit;
  zeroFutureLeakage: true;
  totalUniqueFinished: number;
  evaluatedMatches: number;
  skippedInsufficientHistory: number;
  dateRange: {
    fromUtc: string | null;
    toUtc: string | null;
  };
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
    tier: FifaRecommendationTier;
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
    recommendation: FifaRecommendationTier;
    riskLevel: FifaRiskLevel;
  }>;
  note: string;
}

export interface FifaProviderStatus {
  configured: boolean;
  envVarUsed: string | null;
  keyLength: number;
  provider: 'PandaScore REST API';
  primarySlug: string;
  fallbackSlug: string;
  cacheTtlMinutes: number;
  statusLabel: string;
  note: string;
}

export interface FifaPaginationMeta {
  endpoint: FifaEndpointKey;
  totalHeader: number | null;
  pageHeader: number | null;
  perPageHeader: number | null;
  requestedPage: number;
  requestedPerPage: number;
  effectivePerPage: number;
  returnedCount: number;
  hasMore: boolean;
}

export type FifaEndpointKey = 'upcoming' | 'running' | 'past' | 'players' | 'teams' | 'other';

export interface FifaFetchResult<T> {
  status: 'OK' | 'UNAVAILABLE';
  success: boolean;
  available: boolean;
  statusLabel: string;
  reasonCode: string | null;
  message: string;
  gameSlugUsed: string | null;
  source: 'PandaScore REST API';
  cached: boolean;
  updatedAtUtc: string;
  data: T;
  paginationMeta?: FifaPaginationMeta;
  rateLimit?: {
    limit: number | null;
    remaining: number | null;
    cooldownActive: boolean;
    cooldownRemainingSeconds: number;
  };
  upcomingDiagnostics?: {
    primaryEndpointChecked: boolean;
    secondaryFilterChecked: boolean;
    slugsChecked: string[];
    primaryCount: number;
    secondaryCount: number;
    lastOfficialFinishedAt: string | null;
    explanation: string;
  };
  disclaimer: string;
}

const DEFAULT_DISCLAIMER =
  'Rubrique FIFA ESPORTS indépendante du football réel. Estimations statistiques calculées uniquement sur données officielles PandaScore ; aucune probabilité ne garantit un résultat.';

const GOALS_UNAVAILABLE_MSG =
  'PandaScore fournit uniquement le résultat officiel de série/rencontre (ex. 1-0 = victoire, 0-0 = nul), sans le nombre de buts inscrits dans le match. Aucun marché Plus/Moins buts, BTTS ni score exact de buts n’est fabriqué.';

const INVALID_PLACEHOLDERS = new Set([
  'my_api_key',
  'your_api_key',
  'your_token',
  'pandascore_api_key',
  'token',
  'changeme',
  'placeholder',
  'xxx',
]);

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
  updatedAtUtc: string;
  gameSlugUsed: string | null;
  paginationMeta?: FifaPaginationMeta;
}

const apiCache = new Map<string, CacheEntry<unknown>>();
let rateLimitCooldownUntil = 0;

function getPandaScoreBaseUrl(): string {
  const custom = process.env.PANDASCORE_BASE_URL;
  if (typeof custom === 'string' && /^https?:\/\/(127\.0\.0\.1|localhost)(:\d+)?(\/.*)?$/i.test(custom.trim())) {
    return custom.trim().replace(/\/+$/, '');
  }
  return PANDASCORE_BASE_URL;
}

function emptyEndpointPagination() {
  return {
    totalHeader: null as number | null,
    pageHeader: null as number | null,
    perPageHeader: null as number | null,
    updatedAtUtc: null as string | null,
  };
}

const fifaRuntimeStats = {
  lastSuccessSyncAtUtc: null as string | null,
  lastErrorCode: null as string | null,
  lastErrorMessage: null as string | null,
  lastHttpStatus: null as number | null,
  rateLimitLimit: null as number | null,
  rateLimitRemaining: null as number | null,
  lastTotalHeader: null as number | null,
  lastPageHeader: null as number | null,
  lastPerPageHeader: null as number | null,
  paginationByEndpoint: {
    upcoming: emptyEndpointPagination(),
    running: emptyEndpointPagination(),
    past: emptyEndpointPagination(),
    players: emptyEndpointPagination(),
    teams: emptyEndpointPagination(),
  } as Record<Exclude<FifaEndpointKey, 'other'>, ReturnType<typeof emptyEndpointPagination>>,
  requestsCount: 0,
  lastOfficialFinishedAt: null as string | null,
};

function getRateLimitSnapshot() {
  const cooldownMs = Math.max(0, rateLimitCooldownUntil - Date.now());
  return {
    limit: fifaRuntimeStats.rateLimitLimit,
    remaining: fifaRuntimeStats.rateLimitRemaining,
    cooldownActive: cooldownMs > 0,
    cooldownRemainingSeconds: Math.ceil(cooldownMs / 1000),
  };
}

function isQuotaConstrained(): boolean {
  if (Date.now() < rateLimitCooldownUntil) return true;
  if (fifaRuntimeStats.rateLimitRemaining !== null && fifaRuntimeStats.rateLimitRemaining <= 5) {
    return true;
  }
  return false;
}

export function getFifaRuntimeDiagnostics() {
  return {
    ...fifaRuntimeStats,
    paginationByEndpoint: {
      upcoming: { ...fifaRuntimeStats.paginationByEndpoint.upcoming },
      running: { ...fifaRuntimeStats.paginationByEndpoint.running },
      past: { ...fifaRuntimeStats.paginationByEndpoint.past },
      players: { ...fifaRuntimeStats.paginationByEndpoint.players },
      teams: { ...fifaRuntimeStats.paginationByEndpoint.teams },
    },
    rateLimit: getRateLimitSnapshot(),
  };
}

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function round4(val: number): number {
  return Math.round(val * 10000) / 10000;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function parseTs(iso: string | null | undefined): number {
  if (!iso) return 0;
  const ts = Date.parse(iso);
  return Number.isFinite(ts) ? ts : 0;
}

function wilsonCI95Pct(hits: number, n: number): { low: number; high: number } | null {
  if (n <= 0) return null;
  const z = 1.96;
  const phat = hits / n;
  const denom = 1 + (z * z) / n;
  const center = (phat + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat) + (z * z) / (4 * n)) / n)) / denom;
  return {
    low: round1(clamp((center - half) * 100, 0, 100)),
    high: round1(clamp((center + half) * 100, 0, 100)),
  };
}

function sanitizeImageOrExternalUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    if (parsed.protocol !== 'https:') return null;
    return parsed.toString();
  } catch {
    return null;
  }
}

export function sanitizePandaScoreKey(rawInput?: string | null): FifaKeyInfo {
  const candidates: Array<[string, string | undefined]> = rawInput !== undefined
    ? [['DIRECT', rawInput ?? undefined]]
    : [
        ['PANDASCORE_TOKEN', process.env.PANDASCORE_TOKEN],
        ['PANDASCORE_API_KEY', process.env.PANDASCORE_API_KEY],
        ['PANDA_SCORE_API_KEY', process.env.PANDA_SCORE_API_KEY],
        ['FIFA_ESPORTS_API_KEY', process.env.FIFA_ESPORTS_API_KEY],
      ];

  for (const [envName, raw] of candidates) {
    if (typeof raw !== 'string' || !raw.trim()) continue;
    const original = raw;
    const cleaned = raw
      .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
      .trim()
      .replace(/^["'`]+|["'`]+$/g, '')
      .trim()
      .replace(/^(?:Bearer\s+|Authorization\s*:\s*Bearer\s+|PANDASCORE_TOKEN\s*=\s*|PANDASCORE_API_KEY\s*=\s*|PANDA_SCORE_API_KEY\s*=\s*|FIFA_ESPORTS_API_KEY\s*=\s*)/i, '')
      .replace(/^["'`]+|["'`]+$/g, '')
      .replace(/\s+/g, '')
      .trim();

    if (!cleaned || cleaned.length < 10) continue;
    if (INVALID_PLACEHOLDERS.has(cleaned.toLowerCase())) continue;
    if (cleaned.startsWith('<') && cleaned.endsWith('>')) continue;

    return {
      key: cleaned,
      envVarUsed: envName,
      cleaned: cleaned !== original,
      length: cleaned.length,
    };
  }

  return {
    key: null,
    envVarUsed: null,
    cleaned: false,
    length: 0,
  };
}

export function getFifaProviderStatus(): FifaProviderStatus {
  const keyInfo = sanitizePandaScoreKey();
  return {
    configured: Boolean(keyInfo.key),
    envVarUsed: keyInfo.envVarUsed,
    keyLength: keyInfo.length,
    provider: 'PandaScore REST API',
    primarySlug: FIFA_PRIMARY_GAME_SLUG,
    fallbackSlug: FIFA_FALLBACK_GAME_SLUG,
    cacheTtlMinutes: Math.round(FIFA_CACHE_TTL_MS / 60000),
    statusLabel: keyInfo.key ? 'SOURCE CONFIGURÉE' : 'DONNÉES INDISPONIBLES',
    note: keyInfo.key
      ? `Clé serveur PandaScore détectée via ${keyInfo.envVarUsed} (jamais exposée au client). Cache 15 min actif.`
      : 'Aucune clé serveur PANDA_SCORE_API_KEY / PANDASCORE_API_KEY / PANDASCORE_TOKEN (ou FIFA_ESPORTS_API_KEY) configurée. Ajoutez-la dans Render / Settings > Secrets pour activer les matchs réels EA SPORTS FC / FIFA.',
  };
}

export function clearFifaCache(): void {
  apiCache.clear();
  rateLimitCooldownUntil = 0;
}

export function deduplicateFifaMatches(matches: FifaMatchRecord[]): FifaMatchRecord[] {
  const seen = new Set<number>();
  const out: FifaMatchRecord[] = [];
  for (const m of matches || []) {
    if (!m || !Number.isFinite(m.id) || m.id <= 0) continue;
    if (seen.has(m.id)) continue;
    seen.add(m.id);
    out.push(m);
  }
  return out;
}

/**
 * Détecte honnêtement si les scores officiels représentent des résultats de série/rencontre
 * (ex: BO1 1-0 / 0-1 / 0-0, BO3 2-1 / 2-0) ou de véritables scores de buts (ex: 3-2, 4-1).
 */
export function detectFifaScoreUnit(matches: FifaMatchRecord[]): FifaScoreUnit {
  const scored = matches.filter(
    (m) => m.isOfficialScore && m.homeScore !== null && m.awayScore !== null,
  );
  if (scored.length === 0) return 'series_wins';
  for (const m of scored) {
    const hs = m.homeScore as number;
    const as = m.awayScore as number;
    const games = Math.max(1, m.numberOfGames || 1);
    if (hs > games || as > games || hs + as > games) {
      return 'goals';
    }
  }
  return 'series_wins';
}

function mapStatusLabel(status: FifaMatchRecord['status']): string {
  switch (status) {
    case 'running':
      return 'EN COURS';
    case 'not_started':
      return 'PROGRAMMÉ';
    case 'finished':
      return 'TERMINÉ';
    case 'canceled':
      return 'ANNULÉ';
    case 'postponed':
      return 'REPORTÉ';
    default:
      return 'STATUT INCONNU';
  }
}

function normalizeMatchStatus(raw: unknown): FifaMatchRecord['status'] {
  const s = String(raw || '').toLowerCase();
  if (s === 'running' || s === 'live') return 'running';
  if (s === 'not_started' || s === 'upcoming') return 'not_started';
  if (s === 'finished') return 'finished';
  if (s === 'canceled' || s === 'cancelled') return 'canceled';
  if (s === 'postponed') return 'postponed';
  return 'unknown';
}

function normalizeEntity(rawOpponent: any, game: string, idxFallback: number): FifaEntity {
  const opp = rawOpponent?.opponent || rawOpponent || {};
  const oppType: 'team' | 'player' =
    String(rawOpponent?.type || '').toLowerCase() === 'player' ? 'player' : 'team';
  const id = Number(opp.id) || 0;
  const name = String(opp.name || opp.slug || `Participant ${idxFallback}`).trim();
  return {
    id,
    name,
    acronym: typeof opp.acronym === 'string' && opp.acronym.trim() ? opp.acronym.trim() : null,
    slug: typeof opp.slug === 'string' && opp.slug.trim() ? opp.slug.trim() : null,
    type: oppType,
    imageUrl: sanitizeImageOrExternalUrl(opp.image_url),
    location: typeof opp.location === 'string' && opp.location.trim() ? opp.location.trim() : null,
    game,
  };
}

function normalizePandaScoreMatch(raw: any, gameSlug: string): FifaMatchRecord | null {
  const id = Number(raw?.id);
  if (!Number.isFinite(id) || id <= 0) return null;

  const opponents = Array.isArray(raw?.opponents) ? raw.opponents : [];
  if (opponents.length < 2) return null;

  const homeTeam = normalizeEntity(opponents[0], gameSlug, 1);
  const awayTeam = normalizeEntity(opponents[1], gameSlug, 2);

  const results = Array.isArray(raw?.results) ? raw.results : [];
  const homeRes = results.find((r: any) => Number(r?.team_id) === homeTeam.id || Number(r?.player_id) === homeTeam.id);
  const awayRes = results.find((r: any) => Number(r?.team_id) === awayTeam.id || Number(r?.player_id) === awayTeam.id);

  const parseScore = (val: unknown): number | null => {
    if (typeof val === 'number' && Number.isFinite(val) && val >= 0) return Math.round(val);
    return null;
  };

  const homeScore = homeRes ? parseScore(homeRes.score) : null;
  const awayScore = awayRes ? parseScore(awayRes.score) : null;
  const status = normalizeMatchStatus(raw?.status);
  const numberOfGames =
    typeof raw?.number_of_games === 'number' && Number.isFinite(raw.number_of_games) && raw.number_of_games > 0
      ? raw.number_of_games
      : null;
  const drawAllowed = Boolean(raw?.draw);
  const matchFormat =
    numberOfGames && numberOfGames > 1
      ? `BO${numberOfGames}${drawAllowed ? ' (nul possible)' : ' (élimination / sans nul)'}`
      : numberOfGames === 1
        ? (drawAllowed ? 'Match unique (1/N/2)' : 'Match unique (sans nul)')
        : (drawAllowed ? 'Format nul autorisé' : 'Format non précisé');

  const leagueName = String(raw?.league?.name || 'Compétition EA FC / FIFA').trim();
  const serieName = String(raw?.serie?.full_name || raw?.serie?.name || '').trim();
  const tournamentName = String(raw?.tournament?.name || '').trim();
  const winnerId =
    typeof raw?.winner_id === 'number' && Number.isFinite(raw.winner_id) ? raw.winner_id : null;

  return {
    id,
    name: String(raw?.name || `${homeTeam.name} vs ${awayTeam.name}`).trim(),
    slug: typeof raw?.slug === 'string' ? raw.slug : null,
    game: gameSlug,
    status,
    statusLabel: mapStatusLabel(status),
    beginAt: typeof raw?.begin_at === 'string' ? raw.begin_at : (typeof raw?.scheduled_at === 'string' ? raw.scheduled_at : null),
    scheduledAt: typeof raw?.scheduled_at === 'string' ? raw.scheduled_at : (typeof raw?.begin_at === 'string' ? raw.begin_at : null),
    endAt: typeof raw?.end_at === 'string' ? raw.end_at : null,
    drawAllowed,
    matchFormat,
    numberOfGames,
    videogameTitle: typeof raw?.videogame_title?.name === 'string'
      ? raw.videogame_title.name.trim()
      : (typeof raw?.videogame_title === 'string' && raw.videogame_title.trim() ? raw.videogame_title.trim() : null),
    leagueName,
    serieName,
    tournamentName,
    homeTeam,
    awayTeam,
    homeScore,
    awayScore,
    winnerId,
    sourceUrl: sanitizeImageOrExternalUrl(raw?.live?.url || raw?.official_stream_url),
    source: 'PandaScore API',
    isOfficialScore: status === 'finished' && homeScore !== null && awayScore !== null,
  };
}

function poissonPmf(lambda: number, k: number): number {
  if (k < 0) return 0;
  let fact = 1;
  for (let i = 2; i <= k; i += 1) fact *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / fact;
}

/**
 * Calcule les cotes Elo chronologiques (base 1500, K=28) exclusivement sur les matchs
 * officiels terminés antérieurs (zéro fuite future).
 */
export function computeFifaEloRatings(history: FifaMatchRecord[]): Map<number, number> {
  const ratings = new Map<number, number>();
  const sorted = deduplicateFifaMatches(history)
    .filter((m) => m.isOfficialScore && m.homeScore !== null && m.awayScore !== null)
    .sort((a, b) => parseTs(a.beginAt) - parseTs(b.beginAt) || a.id - b.id);

  for (const m of sorted) {
    const hId = m.homeTeam.id;
    const aId = m.awayTeam.id;
    if (hId <= 0 || aId <= 0) continue;
    const rH = ratings.get(hId) ?? 1500;
    const rA = ratings.get(aId) ?? 1500;
    const expH = 1 / (1 + Math.pow(10, (rA - rH) / 400));
    const hs = m.homeScore as number;
    const as = m.awayScore as number;
    const actH = hs > as ? 1 : hs === as ? 0.5 : 0;
    const k = m.leagueName.toLowerCase().includes('world') ? 32 : 24;
    ratings.set(hId, rH + k * (actH - expH));
    ratings.set(aId, rA + k * ((1 - actH) - (1 - expH)));
  }
  return ratings;
}

export function computeTeamPerformance(
  entityId: number,
  name: string,
  history: FifaMatchRecord[],
  eloMap?: Map<number, number>,
): FifaTeamPerformance {
  const cleanPool = deduplicateFifaMatches(history);
  const unit = detectFifaScoreUnit(cleanPool);
  const played = cleanPool
    .filter(
      (m) =>
        m.isOfficialScore &&
        m.homeScore !== null &&
        m.awayScore !== null &&
        (m.homeTeam.id === entityId || m.awayTeam.id === entityId),
    )
    .sort((a, b) => parseTs(b.beginAt) - parseTs(a.beginAt) || b.id - a.id);

  const elo = eloMap ? round1(eloMap.get(entityId) ?? 1500) : null;

  if (played.length === 0) {
    return {
      entityId,
      name,
      matchesCount: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      goalsFor: 0,
      goalsAgainst: 0,
      avgGoalsFor: null,
      avgGoalsAgainst: null,
      winRatePct: null,
      drawRatePct: null,
      bttsRatePct: null,
      form: [],
      formScorePct: null,
      eloRating: elo,
      scoreUnit: unit,
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let bttsHits = 0;
  let weightedPoints = 0;
  let weightSum = 0;
  const form: string[] = [];

  for (let idx = 0; idx < played.length; idx += 1) {
    const m = played[idx];
    const isHome = m.homeTeam.id === entityId;
    const gf = isHome ? (m.homeScore as number) : (m.awayScore as number);
    const ga = isHome ? (m.awayScore as number) : (m.homeScore as number);
    goalsFor += gf;
    goalsAgainst += ga;
    if (gf > 0 && ga > 0) bttsHits += 1;

    const w = Math.exp(-0.22 * idx);
    let pts = 0;
    if (gf > ga) {
      wins += 1;
      pts = 1;
      if (form.length < 5) form.push('V');
    } else if (gf === ga) {
      draws += 1;
      pts = 0.5;
      if (form.length < 5) form.push('N');
    } else {
      losses += 1;
      pts = 0;
      if (form.length < 5) form.push('D');
    }
    weightedPoints += w * pts;
    weightSum += w;
  }

  const n = played.length;
  return {
    entityId,
    name,
    matchesCount: n,
    wins,
    draws,
    losses,
    goalsFor: unit === 'goals' ? goalsFor : 0,
    goalsAgainst: unit === 'goals' ? goalsAgainst : 0,
    avgGoalsFor: unit === 'goals' ? round2(goalsFor / n) : null,
    avgGoalsAgainst: unit === 'goals' ? round2(goalsAgainst / n) : null,
    winRatePct: round1((wins / n) * 100),
    drawRatePct: round1((draws / n) * 100),
    bttsRatePct: unit === 'goals' ? round1((bttsHits / n) * 100) : null,
    form,
    formScorePct: weightSum > 0 ? round1((weightedPoints / weightSum) * 100) : null,
    eloRating: elo,
    scoreUnit: unit,
  };
}

function buildDoubleChance(
  drawApplicable: boolean,
  pHome: number,
  pDraw: number | null,
  pAway: number,
): FifaDoubleChance {
  if (!drawApplicable || pDraw === null) {
    return {
      available: false,
      dc1XPct: null,
      dcX2Pct: null,
      dc12Pct: null,
      bestChoice: null,
      bestPct: null,
      note: 'Double chance non applicable : ce format est à élimination / sans match nul.',
    };
  }
  const dc1X = round1(clamp(pHome + pDraw, 0, 100));
  const dcX2 = round1(clamp(pDraw + pAway, 0, 100));
  const dc12 = round1(clamp(pHome + pAway, 0, 100));
  const opts: Array<{ k: '1X' | 'X2' | '12'; v: number }> = [
    { k: '1X' as const, v: dc1X },
    { k: 'X2' as const, v: dcX2 },
    { k: '12' as const, v: dc12 },
  ].sort((a, b) => b.v - a.v);
  return {
    available: true,
    dc1XPct: dc1X,
    dcX2Pct: dcX2,
    dc12Pct: dc12,
    bestChoice: opts[0].k,
    bestPct: opts[0].v,
    note: `Double chance calculée à partir des probabilités 1/N/2 réelles (meilleure couverture : ${opts[0].k} à ${opts[0].v}%).`,
  };
}

/**
 * Filtre strictement l'historique pour éliminer le match lui-même et tout match futur
 * afin de garantir ZÉRO fuite temporelle sur les pronostics et le backtest.
 */
function filterStrictPriorHistory(target: FifaMatchRecord, rawHistory: FifaMatchRecord[]): FifaMatchRecord[] {
  const deduped = deduplicateFifaMatches(rawHistory);
  const targetTs = parseTs(target.beginAt || target.scheduledAt);
  return deduped.filter((m) => {
    if (!m.isOfficialScore || m.homeScore === null || m.awayScore === null) return false;
    if (m.id === target.id) return false;
    if (targetTs > 0) {
      const mTs = parseTs(m.beginAt || m.scheduledAt);
      if (mTs > 0 && mTs >= targetTs) return false;
    }
    return true;
  });
}

/**
 * Moteur statistique indépendant FIFA / EA SPORTS FC (V2 renforcé) :
 * - En mode `goals` (véritables scores de buts ex. 3-2, 4-1) : Loi de Poisson complète
 *   (1/N/2, Double chance, Plus/Moins 0.5→7.5, BTTS, Top 5 scores exacts).
 * - En mode `series_wins` (scores de série PandaScore ex. 1-0, 0-1, 0-0) : Moteur hybride
 *   Elo + Taux de victoire lissé Beta + Forme récente pondérée + H2H strict antérieur
 *   (sans inventer de buts, d'Over/Under ni de BTTS fictifs).
 */
export function buildFifaMatchAnalysis(
  match: FifaMatchRecord,
  history: FifaMatchRecord[],
): FifaMatchAnalysis {
  const priorHistory = filterStrictPriorHistory(match, history);
  const scoreUnit = detectFifaScoreUnit(priorHistory);
  const goalsStatsAvailable = scoreUnit === 'goals';
  const eloMap = computeFifaEloRatings(priorHistory);

  const homePerf = computeTeamPerformance(match.homeTeam.id, match.homeTeam.name, priorHistory, eloMap);
  const awayPerf = computeTeamPerformance(match.awayTeam.id, match.awayTeam.name, priorHistory, eloMap);

  const h2hMatches = priorHistory
    .filter(
      (m) =>
        (m.homeTeam.id === match.homeTeam.id && m.awayTeam.id === match.awayTeam.id) ||
        (m.homeTeam.id === match.awayTeam.id && m.awayTeam.id === match.homeTeam.id),
    )
    .sort((a, b) => parseTs(b.beginAt) - parseTs(a.beginAt) || b.id - a.id);

  let h2hHomeWins = 0;
  let h2hDraws = 0;
  let h2hAwayWins = 0;
  let h2hGoals = 0;
  for (const m of h2hMatches) {
    const hs = m.homeScore as number;
    const as = m.awayScore as number;
    h2hGoals += hs + as;
    if (hs === as) {
      h2hDraws += 1;
    } else if (
      (m.homeTeam.id === match.homeTeam.id && hs > as) ||
      (m.awayTeam.id === match.homeTeam.id && as > hs)
    ) {
      h2hHomeWins += 1;
    } else {
      h2hAwayWins += 1;
    }
  }

  const h2h: FifaH2HSummary = {
    totalMatches: h2hMatches.length,
    homeWins: h2hHomeWins,
    draws: h2hDraws,
    awayWins: h2hAwayWins,
    avgTotalGoals: goalsStatsAvailable && h2hMatches.length > 0 ? round2(h2hGoals / h2hMatches.length) : null,
    recentMatches: h2hMatches.slice(0, 5).map((m) => ({
      id: m.id,
      date: m.beginAt,
      competition: m.leagueName,
      homeName: m.homeTeam.name,
      awayName: m.awayTeam.name,
      score: `${m.homeScore} - ${m.awayScore}`,
    })),
  };

  const minSample = Math.min(homePerf.matchesCount, awayPerf.matchesCount);
  const drawApplicable = match.drawAllowed;
  const formatNote = drawApplicable
    ? 'Format autorisant le match nul : pronostics 1/N/2 et Double Chance (1X / X2 / 12) disponibles.'
    : 'Format sans match nul (élimination / prolongations / série BO) : probabilité répartie sur Victoire 1 / Victoire 2 (Double Chance non applicable).';

  if (minSample < 2) {
    return {
      available: false,
      insufficientData: true,
      reasonCode: 'INSUFFICIENT_HISTORY',
      reason: `Historique officiel antérieur insuffisant (${homePerf.matchesCount} match(s) pour ${match.homeTeam.name}, ${awayPerf.matchesCount} pour ${match.awayTeam.name} ; minimum 2 par participant). Aucune statistique inventée.`,
      scoreUnit,
      goalsStatsAvailable,
      goalsUnavailableReason: goalsStatsAvailable ? null : GOALS_UNAVAILABLE_MSG,
      modelMethod: 'INACTIF (données insuffisantes)',
      zeroFutureLeakage: true,
      reliabilityTier: 'INSUFFISANTE',
      reliabilityScore: null,
      reliabilityLabel: 'INSUFFISANTE',
      riskLevel: 'TRÈS ÉLEVÉ',
      riskFlags: ['HISTORIQUE_INSUFFISANT'],
      recommendation: 'PASSER',
      recommendedPick: null,
      recommendedPickPct: null,
      justifications: [
        `Échantillon insuffisant avant le coup d'envoi (${homePerf.matchesCount}M / ${awayPerf.matchesCount}M).`,
        'Aucune estimation générée sans base officielle réelle.',
      ],
      eloRatings: null,
      sampleSizes: {
        homeMatches: homePerf.matchesCount,
        awayMatches: awayPerf.matchesCount,
        h2hMatches: h2hMatches.length,
      },
      drawApplicable,
      formatNote,
      expectedGoals: null,
      probabilities1N2: null,
      doubleChance: null,
      overUnderLines: [],
      btts: null,
      exactScoresEstimated: [],
      h2h,
      homePerformance: homePerf,
      awayPerformance: awayPerf,
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  const eloH = eloMap.get(match.homeTeam.id) ?? 1500;
  const eloA = eloMap.get(match.awayTeam.id) ?? 1500;
  const eloProbH = 1 / (1 + Math.pow(10, (eloA - eloH) / 400));

  let probabilities1N2: FifaMatchAnalysis['probabilities1N2'];
  let expectedGoals: FifaMatchAnalysis['expectedGoals'] = null;
  let overUnderLines: FifaOverUnderLine[] = [];
  let btts: FifaMatchAnalysis['btts'] = null;
  let exactScoresEstimated: FifaExactScore[] = [];
  let modelMethod = '';

  if (goalsStatsAvailable && homePerf.avgGoalsFor !== null && homePerf.avgGoalsAgainst !== null && awayPerf.avgGoalsFor !== null && awayPerf.avgGoalsAgainst !== null) {
    modelMethod = 'Poisson buts + Elo + H2H (données réelles buts)';
    const rawLambdaHome = (homePerf.avgGoalsFor + awayPerf.avgGoalsAgainst) / 2;
    const rawLambdaAway = (awayPerf.avgGoalsFor + homePerf.avgGoalsAgainst) / 2;
    const lambdaHome = round2(clamp(rawLambdaHome, 0.1, 8.5));
    const lambdaAway = round2(clamp(rawLambdaAway, 0.1, 8.5));
    expectedGoals = {
      home: lambdaHome,
      away: lambdaAway,
      total: round2(lambdaHome + lambdaAway),
    };

    const MAX_GOALS = 12;
    let pHomeRaw = 0;
    let pDrawRaw = 0;
    let pAwayRaw = 0;
    let bttsYesRaw = 0;
    const totalProbByGoals = new Array<number>(MAX_GOALS * 2 + 1).fill(0);
    const scoreGrid: Array<{ h: number; a: number; p: number }> = [];

    for (let h = 0; h <= MAX_GOALS; h += 1) {
      const ph = poissonPmf(lambdaHome, h);
      for (let a = 0; a <= MAX_GOALS; a += 1) {
        const pa = poissonPmf(lambdaAway, a);
        const p = ph * pa;
        if (h > a) pHomeRaw += p;
        else if (h === a) pDrawRaw += p;
        else pAwayRaw += p;
        if (h > 0 && a > 0) bttsYesRaw += p;
        totalProbByGoals[h + a] += p;
        if (h <= 9 && a <= 9) scoreGrid.push({ h, a, p });
      }
    }

    const mass = pHomeRaw + pDrawRaw + pAwayRaw || 1;
    if (drawApplicable) {
      const hPct = round1((pHomeRaw / mass) * 100);
      const dPct = round1((pDrawRaw / mass) * 100);
      const aPct = round1(100 - hPct - dPct);
      probabilities1N2 = { homeWinPct: hPct, drawPct: dPct, awayWinPct: aPct, checkSumPct: round1(hPct + dPct + aPct) };
    } else {
      const nonDraw = pHomeRaw + pAwayRaw || 1;
      const hPct = round1((pHomeRaw / nonDraw) * 100);
      const aPct = round1(100 - hPct);
      probabilities1N2 = { homeWinPct: hPct, drawPct: null, awayWinPct: aPct, checkSumPct: round1(hPct + aPct) };
    }

    overUnderLines = FIFA_SUPPORTED_OVER_UNDER_LINES.map((line) => {
      const threshold = Math.floor(line);
      let underRaw = 0;
      for (let g = 0; g <= threshold && g < totalProbByGoals.length; g += 1) {
        underRaw += totalProbByGoals[g];
      }
      const underPct = round1(clamp((underRaw / mass) * 100, 0, 100));
      const overPct = round1(100 - underPct);
      return { line, overPct, underPct, checkSumPct: round1(overPct + underPct) };
    });

    const bttsYesPct = round1(clamp((bttsYesRaw / mass) * 100, 0, 100));
    btts = { yesPct: bttsYesPct, noPct: round1(100 - bttsYesPct), checkSumPct: 100 };

    exactScoresEstimated = scoreGrid
      .sort((a, b) => b.p - a.p)
      .slice(0, 5)
      .map((cell) => ({
        score: `${cell.h} - ${cell.a}`,
        homeGoals: cell.h,
        awayGoals: cell.a,
        probabilityPct: round2((cell.p / mass) * 100),
      }));
  } else {
    // Mode HONNÊTE `series_wins` (données officielles PandaScore : 1-0 / 0-1 / 0-0)
    // Modèle calibré : Elo + Taux de victoire lissé Beta(2,2) + Forme récente pondérée + H2H strict antérieur
    modelMethod = 'Elo + Forme récente pondérée + Lissage Beta + H2H (résultats de série)';
    const betaRateH = (homePerf.wins + 0.5 * homePerf.draws + 2) / (homePerf.matchesCount + 4);
    const betaRateA = (awayPerf.wins + 0.5 * awayPerf.draws + 2) / (awayPerf.matchesCount + 4);
    const winRatio = betaRateH / (betaRateH + betaRateA);

    const formH = (homePerf.formScorePct ?? 50) / 100;
    const formA = (awayPerf.formScorePct ?? 50) / 100;
    const formRatio = (formH + 0.15) / (formH + formA + 0.30);

    const h2hRatio = h2hMatches.length > 0
      ? (h2hHomeWins + 0.5 * h2hDraws + 1) / (h2hMatches.length + 2)
      : 0.5;
    const h2hWeight = Math.min(0.16, h2hMatches.length * 0.05);

    const baseWeightSum = 1 - h2hWeight;
    const pHomeDecisive = clamp(
      baseWeightSum * (0.45 * eloProbH + 0.30 * winRatio + 0.25 * formRatio) + h2hWeight * h2hRatio,
      0.12,
      0.88,
    );

    if (drawApplicable) {
      // Taux de nul empirique observé sur les matchs drawAllowed réels (lissé Beta)
      const drawMatches = priorHistory.filter((m) => m.drawAllowed);
      const drawHits = drawMatches.filter((m) => m.homeScore === m.awayScore).length;
      const empDrawRate = drawMatches.length >= 5
        ? clamp((drawHits + 1.5) / (drawMatches.length + 10), 0.08, 0.32)
        : 0.18;
      // Nul légèrement plus probable lorsque les deux joueurs sont proches
      const balanceFactor = 1 - Math.abs(pHomeDecisive - 0.5) * 0.9;
      const pDrawRaw = clamp(empDrawRate * (0.7 + 0.6 * balanceFactor), 0.08, 0.34);
      const rem = 1 - pDrawRaw;
      const hPct = round1(pHomeDecisive * rem * 100);
      const dPct = round1(pDrawRaw * 100);
      const aPct = round1(100 - hPct - dPct);
      probabilities1N2 = { homeWinPct: hPct, drawPct: dPct, awayWinPct: aPct, checkSumPct: round1(hPct + dPct + aPct) };
    } else {
      const hPct = round1(pHomeDecisive * 100);
      const aPct = round1(100 - hPct);
      probabilities1N2 = { homeWinPct: hPct, drawPct: null, awayWinPct: aPct, checkSumPct: round1(hPct + aPct) };
    }
  }

  const doubleChance = buildDoubleChance(
    drawApplicable,
    probabilities1N2.homeWinPct,
    probabilities1N2.drawPct,
    probabilities1N2.awayWinPct,
  );

  // Détection des risques & niveau de confiance honnête
  const riskFlags: string[] = [];
  if (minSample < 3) riskFlags.push('FAIBLE_ECHANTILLON');
  else if (minSample < 5) riskFlags.push('ECHANTILLON_MODERE');
  if (h2hMatches.length === 0) riskFlags.push('AUCUN_H2H_RECENT');

  const probEdge = Math.abs(probabilities1N2.homeWinPct - probabilities1N2.awayWinPct);
  if (probEdge < 10) riskFlags.push('DUEL_TRES_SERRE');
  else if (probEdge < 18) riskFlags.push('ECART_FAIBLE');

  if (!goalsStatsAvailable) riskFlags.push('BUTS_NON_FOURNIS_PAR_SOURCE');

  const targetTs = parseTs(match.beginAt || match.scheduledAt);
  const newestHomeTs = parseTs(homePerf.matchesCount > 0 ? priorHistory.find((m) => m.homeTeam.id === match.homeTeam.id || m.awayTeam.id === match.homeTeam.id)?.beginAt : null);
  const refTs = targetTs > 0 ? targetTs : Date.now();
  const ageDays = newestHomeTs > 0 ? Math.max(0, (refTs - newestHomeTs) / 86400000) : null;
  if (ageDays !== null && ageDays > 45) riskFlags.push('HISTORIQUE_ANCIEN');

  const reliabilityScore = clamp(
    Math.round(
      Math.min(homePerf.matchesCount, 8) * 5 +
        Math.min(awayPerf.matchesCount, 8) * 5 +
        Math.min(h2hMatches.length, 3) * 6 +
        (goalsStatsAvailable ? 8 : 0) +
        (ageDays !== null && ageDays <= 30 ? 6 : 0) -
        (probEdge < 8 ? 10 : 0),
    ),
    15,
    92,
  );

  let reliabilityTier: FifaReliabilityTier = 'LIMITÉE';
  if (minSample >= 5 && h2hMatches.length >= 1 && reliabilityScore >= 65) reliabilityTier = 'HAUTE';
  else if (minSample >= 3 && reliabilityScore >= 45) reliabilityTier = 'MODÉRÉE';

  // Sélection du pronostic principal et niveau de risque
  const top1N2 = probabilities1N2.homeWinPct >= probabilities1N2.awayWinPct
    ? { label: `Victoire ${match.homeTeam.name}`, pct: probabilities1N2.homeWinPct }
    : { label: `Victoire ${match.awayTeam.name}`, pct: probabilities1N2.awayWinPct };

  const useDC = drawApplicable && doubleChance.available && doubleChance.bestPct !== null && doubleChance.bestPct >= 72 && top1N2.pct < 55;
  const recommendedPick = useDC ? `Double Chance ${doubleChance.bestChoice}` : top1N2.label;
  const recommendedPickPct = useDC ? doubleChance.bestPct! : top1N2.pct;

  let riskLevel: FifaRiskLevel = 'MODÉRÉ';
  if (minSample < 3 || probEdge < 8 || reliabilityScore < 40) riskLevel = 'TRÈS ÉLEVÉ';
  else if (probEdge < 16 || reliabilityScore < 55) riskLevel = 'ÉLEVÉ';
  else if (recommendedPickPct >= 66 && minSample >= 5) riskLevel = 'FAIBLE';

  let recommendation: FifaRecommendationTier = 'PRUDENT';
  if (riskLevel === 'TRÈS ÉLEVÉ' || recommendedPickPct < 54) recommendation = 'PASSER';
  else if (riskLevel === 'ÉLEVÉ' || recommendedPickPct < 60) recommendation = 'TRÈS PRUDENT';
  else if (riskLevel === 'FAIBLE' && reliabilityScore >= 68 && recommendedPickPct >= 66) recommendation = 'JOUABLE';

  const justifications: string[] = [
    `Elo estimé (matchs antérieurs) : ${match.homeTeam.name} ${round1(eloH)} vs ${match.awayTeam.name} ${round1(eloA)} (écart ${round1(eloH - eloA) >= 0 ? '+' : ''}${round1(eloH - eloA)}).`,
    `Forme récente : ${match.homeTeam.name} ${homePerf.wins}V/${homePerf.draws}N/${homePerf.losses}D (${homePerf.matchesCount}M, ${homePerf.winRatePct ?? 'N/D'}% vic.) vs ${match.awayTeam.name} ${awayPerf.wins}V/${awayPerf.draws}N/${awayPerf.losses}D (${awayPerf.matchesCount}M, ${awayPerf.winRatePct ?? 'N/D'}% vic.).`,
    h2hMatches.length > 0
      ? `H2H officiel antérieur : ${h2hMatches.length} match(s) (${h2hHomeWins}V ${match.homeTeam.name} / ${h2hDraws}N / ${h2hAwayWins}V ${match.awayTeam.name}).`
      : 'Aucune confrontation directe antérieure dans l’historique récupéré.',
    goalsStatsAvailable && expectedGoals
      ? `Poisson buts : λ=${expectedGoals.home} / ${expectedGoals.away} (total attendu ${expectedGoals.total} buts).`
      : 'Mode résultat de série (PandaScore ne fournit pas les buts détaillés) : pas d’Over/Under ni BTTS fictif.',
  ];
  if (riskFlags.length > 0) {
    justifications.push(`Points de vigilance : ${riskFlags.join(', ')}.`);
  }

  return {
    available: true,
    insufficientData: false,
    reasonCode: null,
    reason: null,
    scoreUnit,
    goalsStatsAvailable,
    goalsUnavailableReason: goalsStatsAvailable ? null : GOALS_UNAVAILABLE_MSG,
    modelMethod,
    zeroFutureLeakage: true,
    reliabilityTier,
    reliabilityScore,
    reliabilityLabel: `${reliabilityTier} (${reliabilityScore}/100)`,
    riskLevel,
    riskFlags,
    recommendation,
    recommendedPick,
    recommendedPickPct,
    justifications,
    eloRatings: {
      home: round1(eloH),
      away: round1(eloA),
      diff: round1(eloH - eloA),
    },
    sampleSizes: {
      homeMatches: homePerf.matchesCount,
      awayMatches: awayPerf.matchesCount,
      h2hMatches: h2hMatches.length,
    },
    drawApplicable,
    formatNote,
    expectedGoals,
    probabilities1N2,
    doubleChance,
    overUnderLines,
    btts,
    exactScoresEstimated,
    h2h,
    homePerformance: homePerf,
    awayPerformance: awayPerf,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

export function summarizeFifaCompetitions(matches: FifaMatchRecord[]): FifaCompetitionSummary[] {
  const deduped = deduplicateFifaMatches(matches);
  const byKey = new Map<string, FifaMatchRecord[]>();
  for (const m of deduped) {
    const key = `${m.game}::${m.leagueName}::${m.serieName}`;
    const list = byKey.get(key) || [];
    list.push(m);
    byKey.set(key, list);
  }

  const summaries: FifaCompetitionSummary[] = [];
  for (const [key, list] of byKey.entries()) {
    const sample = list[0];
    const scored = list.filter((m) => m.isOfficialScore && m.homeScore !== null && m.awayScore !== null);
    const unit = detectFifaScoreUnit(scored);
    const totalGoals = scored.reduce((acc, m) => acc + (m.homeScore as number) + (m.awayScore as number), 0);
    const bttsHits = scored.filter((m) => (m.homeScore as number) > 0 && (m.awayScore as number) > 0).length;
    const homeWins = scored.filter((m) => (m.homeScore as number) > (m.awayScore as number)).length;
    const drawHits = scored.filter((m) => (m.homeScore as number) === (m.awayScore as number)).length;
    const awayWins = scored.filter((m) => (m.homeScore as number) < (m.awayScore as number)).length;
    const dates = list.map((m) => m.beginAt).filter((d): d is string => Boolean(d)).sort();

    summaries.push({
      key,
      leagueName: sample.leagueName,
      serieName: sample.serieName,
      game: sample.game,
      scoreUnit: unit,
      totalMatches: list.length,
      upcomingCount: list.filter((m) => m.status === 'not_started').length,
      runningCount: list.filter((m) => m.status === 'running').length,
      finishedCount: list.filter((m) => m.status === 'finished').length,
      matchesWithScores: scored.length,
      homeWins,
      draws: drawHits,
      awayWins,
      homeWinRatePct: scored.length > 0 ? round1((homeWins / scored.length) * 100) : null,
      awayWinRatePct: scored.length > 0 ? round1((awayWins / scored.length) * 100) : null,
      avgGoalsPerMatch: unit === 'goals' && scored.length > 0 ? round2(totalGoals / scored.length) : null,
      bttsRatePct: unit === 'goals' && scored.length > 0 ? round1((bttsHits / scored.length) * 100) : null,
      drawRatePct: scored.length > 0 ? round1((drawHits / scored.length) * 100) : null,
      latestMatchAt: dates.length > 0 ? dates[dates.length - 1] : null,
    });
  }

  return summaries.sort((a, b) => b.totalMatches - a.totalMatches);
}

/**
 * Backtest chronologique FIFA ESPORTS strictement sans fuite future.
 * Compare chaque prédiction pré-match au résultat officiel sans jamais masquer les échecs.
 */
export function runFifaBacktest(rawMatches: FifaMatchRecord[]): FifaBacktestReport {
  const finished = deduplicateFifaMatches(rawMatches)
    .filter((m) => m.isOfficialScore && m.homeScore !== null && m.awayScore !== null)
    .sort((a, b) => parseTs(a.beginAt) - parseTs(b.beginAt) || a.id - b.id);

  const unit = detectFifaScoreUnit(finished);
  if (finished.length === 0) {
    return {
      available: false,
      engineMethod: 'INACTIF',
      scoreUnit: unit,
      zeroFutureLeakage: true,
      totalUniqueFinished: 0,
      evaluatedMatches: 0,
      skippedInsufficientHistory: 0,
      dateRange: { fromUtc: null, toUtc: null },
      outcomeMarket: {
        hits: 0,
        misses: 0,
        evaluated: 0,
        hitRatePct: null,
        hitRateCI95Pct: null,
        brierScore: null,
        logLoss: null,
        baselineCoinFlipPct: 50,
        baselineHomeBiasPct: null,
        calibrationGapPct: null,
      },
      goalsMarkets: {
        available: false,
        note: GOALS_UNAVAILABLE_MSG,
        over25HitRatePct: null,
        bttsHitRatePct: null,
      },
      byRecommendation: [],
      byCompetition: [],
      byVideogameTitle: [],
      recentEvaluated: [],
      note: 'Aucun match officiel terminé disponible pour évaluer le moteur.',
    };
  }

  let hits = 0;
  let misses = 0;
  let skipped = 0;
  let homeActualWins = 0;
  let brierSum = 0;
  let llSum = 0;
  let predProbSum = 0;
  let o25Hits = 0;
  let bttsHits = 0;
  let goalsCount = 0;

  const byTier = new Map<FifaRecommendationTier, { count: number; hits: number; brier: number }>();
  const byComp = new Map<string, { count: number; hits: number; brier: number }>();
  const byTitle = new Map<string, { count: number; hits: number }>();
  const evaluatedLog: FifaBacktestReport['recentEvaluated'] = [];

  for (let i = 0; i < finished.length; i += 1) {
    const target = finished[i];
    const prior = finished.slice(0, i);
    const analysis = buildFifaMatchAnalysis(target, prior);
    if (!analysis.available || analysis.insufficientData || !analysis.probabilities1N2) {
      skipped += 1;
      continue;
    }

    const hs = target.homeScore as number;
    const as = target.awayScore as number;
    const actualKey = hs > as ? 'HOME' : hs === as ? 'DRAW' : 'AWAY';
    if (actualKey === 'HOME') homeActualWins += 1;

    const pH = analysis.probabilities1N2.homeWinPct / 100;
    const pD = analysis.probabilities1N2.drawPct !== null ? analysis.probabilities1N2.drawPct / 100 : 0;
    const pA = analysis.probabilities1N2.awayWinPct / 100;

    let predKey: 'HOME' | 'DRAW' | 'AWAY' = pH >= pA ? 'HOME' : 'AWAY';
    let predPct = Math.max(analysis.probabilities1N2.homeWinPct, analysis.probabilities1N2.awayWinPct);
    if (target.drawAllowed && analysis.probabilities1N2.drawPct !== null && analysis.probabilities1N2.drawPct > predPct) {
      predKey = 'DRAW';
      predPct = analysis.probabilities1N2.drawPct;
    }

    const correct = predKey === actualKey;
    if (correct) hits += 1;
    else misses += 1;

    const brier = target.drawAllowed
      ? (pH - (actualKey === 'HOME' ? 1 : 0)) ** 2 + (pD - (actualKey === 'DRAW' ? 1 : 0)) ** 2 + (pA - (actualKey === 'AWAY' ? 1 : 0)) ** 2
      : (pH - (actualKey === 'HOME' ? 1 : 0)) ** 2;
    const pActual = clamp(
      actualKey === 'HOME' ? pH : actualKey === 'DRAW' ? Math.max(pD, 1e-4) : pA,
      1e-4,
      1 - 1e-4,
    );
    brierSum += brier;
    llSum += -Math.log(pActual);
    predProbSum += predPct / 100;

    if (unit === 'goals') {
      const o25 = analysis.overUnderLines.find((l) => l.line === 2.5);
      if (o25) {
        goalsCount += 1;
        if ((o25.overPct >= 50) === (hs + as >= 3)) o25Hits += 1;
      }
      if (analysis.btts) {
        if ((analysis.btts.yesPct >= 50) === (hs > 0 && as > 0)) bttsHits += 1;
      }
    }

    const tr = byTier.get(analysis.recommendation) || { count: 0, hits: 0, brier: 0 };
    tr.count += 1; if (correct) tr.hits += 1; tr.brier += brier;
    byTier.set(analysis.recommendation, tr);

    const cp = byComp.get(target.leagueName) || { count: 0, hits: 0, brier: 0 };
    cp.count += 1; if (correct) cp.hits += 1; cp.brier += brier;
    byComp.set(target.leagueName, cp);

    const vt = target.videogameTitle || 'Non précisé';
    const tt = byTitle.get(vt) || { count: 0, hits: 0 };
    tt.count += 1; if (correct) tt.hits += 1;
    byTitle.set(vt, tt);

    evaluatedLog.push({
      id: target.id,
      date: target.beginAt,
      competition: target.leagueName,
      matchName: `${target.homeTeam.name} vs ${target.awayTeam.name}`,
      officialScore: `${hs} - ${as}`,
      predictedPick: predKey === 'HOME' ? target.homeTeam.name : predKey === 'DRAW' ? 'Nul' : target.awayTeam.name,
      predictedPct: predPct,
      actualOutcome: actualKey === 'HOME' ? target.homeTeam.name : actualKey === 'DRAW' ? 'Nul' : target.awayTeam.name,
      correct,
      recommendation: analysis.recommendation,
      riskLevel: analysis.riskLevel,
    });
  }

  const evaluated = hits + misses;
  const hitRatePct = evaluated > 0 ? round1((hits / evaluated) * 100) : null;
  const avgPredPct = evaluated > 0 ? (predProbSum / evaluated) * 100 : null;

  return {
    available: evaluated > 0,
    engineMethod: unit === 'goals'
      ? 'Poisson buts + Elo (backtest chronologique)'
      : 'Elo + Forme récente pondérée + Lissage Beta + H2H (backtest chronologique)',
    scoreUnit: unit,
    zeroFutureLeakage: true,
    totalUniqueFinished: finished.length,
    evaluatedMatches: evaluated,
    skippedInsufficientHistory: skipped,
    dateRange: {
      fromUtc: finished[0]?.beginAt ?? null,
      toUtc: finished[finished.length - 1]?.beginAt ?? null,
    },
    outcomeMarket: {
      hits,
      misses,
      evaluated,
      hitRatePct,
      hitRateCI95Pct: wilsonCI95Pct(hits, evaluated),
      brierScore: evaluated > 0 ? round4(brierSum / evaluated) : null,
      logLoss: evaluated > 0 ? round4(llSum / evaluated) : null,
      baselineCoinFlipPct: 50,
      baselineHomeBiasPct: evaluated > 0 ? round1((homeActualWins / evaluated) * 100) : null,
      calibrationGapPct: hitRatePct !== null && avgPredPct !== null ? round1(Math.abs(avgPredPct - hitRatePct)) : null,
    },
    goalsMarkets: {
      available: unit === 'goals' && goalsCount > 0,
      note: unit === 'goals'
        ? `Évalué sur ${goalsCount} match(s) avec véritables scores de buts.`
        : GOALS_UNAVAILABLE_MSG,
      over25HitRatePct: unit === 'goals' && goalsCount > 0 ? round1((o25Hits / goalsCount) * 100) : null,
      bttsHitRatePct: unit === 'goals' && goalsCount > 0 ? round1((bttsHits / goalsCount) * 100) : null,
    },
    byRecommendation: (['JOUABLE', 'PRUDENT', 'TRÈS PRUDENT', 'PASSER'] as FifaRecommendationTier[]).map((tier) => {
      const s = byTier.get(tier) || { count: 0, hits: 0, brier: 0 };
      return {
        tier,
        count: s.count,
        hits: s.hits,
        misses: s.count - s.hits,
        hitRatePct: s.count > 0 ? round1((s.hits / s.count) * 100) : null,
        avgBrier: s.count > 0 ? round4(s.brier / s.count) : null,
      };
    }),
    byCompetition: Array.from(byComp.entries())
      .map(([leagueName, s]) => ({
        leagueName,
        count: s.count,
        hits: s.hits,
        misses: s.count - s.hits,
        hitRatePct: s.count > 0 ? round1((s.hits / s.count) * 100) : null,
        avgBrier: s.count > 0 ? round4(s.brier / s.count) : null,
      }))
      .sort((a, b) => b.count - a.count),
    byVideogameTitle: Array.from(byTitle.entries())
      .map(([title, s]) => ({
        title,
        count: s.count,
        hits: s.hits,
        misses: s.count - s.hits,
        hitRatePct: s.count > 0 ? round1((s.hits / s.count) * 100) : null,
      }))
      .sort((a, b) => b.count - a.count),
    recentEvaluated: evaluatedLog.slice(-25).reverse(),
    note: 'Évaluation chronologique stricte sur résultats officiels PandaScore (échecs inclus, zéro doublon, zéro fuite future).',
  };
}

interface PandaScoreHttpResult {
  ok: boolean;
  status: number;
  data: unknown;
  errorCode: string | null;
  message: string;
  totalHeader: number | null;
  pageHeader: number | null;
  perPageHeader: number | null;
}

function parseRetryAfterMs(raw: string | null): number {
  if (!raw) return 60_000;
  const trimmed = raw.trim();
  if (/^\d+(\.\d+)?$/.test(trimmed)) {
    return clamp(Math.round(Number(trimmed) * 1000), 15_000, 300_000);
  }
  const dateMs = Date.parse(trimmed);
  if (Number.isFinite(dateMs)) {
    return clamp(dateMs - Date.now(), 15_000, 300_000);
  }
  return 60_000;
}

function buildPaginationMeta(
  endpoint: FifaEndpointKey,
  requestedPage: number,
  requestedPerPage: number,
  returnedCount: number,
  headers: { totalHeader: number | null; pageHeader: number | null; perPageHeader: number | null },
): FifaPaginationMeta {
  const effectivePerPage =
    headers.perPageHeader !== null && headers.perPageHeader > 0
      ? Math.min(requestedPerPage, headers.perPageHeader)
      : requestedPerPage;
  const hasMore =
    headers.totalHeader !== null
      ? requestedPage * (headers.perPageHeader && headers.perPageHeader > 0 ? headers.perPageHeader : effectivePerPage) < headers.totalHeader
      : returnedCount > 0 && returnedCount >= effectivePerPage;
  return {
    endpoint,
    totalHeader: headers.totalHeader,
    pageHeader: headers.pageHeader,
    perPageHeader: headers.perPageHeader,
    requestedPage,
    requestedPerPage,
    effectivePerPage,
    returnedCount,
    hasMore,
  };
}

async function fetchPandaScoreJson(
  apiPath: string,
  token: string,
  endpointKey: FifaEndpointKey = 'other',
): Promise<PandaScoreHttpResult> {
  if (!apiPath.startsWith('/')) {
    return {
      ok: false,
      status: 400,
      data: null,
      errorCode: 'INVALID_PATH',
      message: 'Chemin API invalide.',
      totalHeader: null,
      pageHeader: null,
      perPageHeader: null,
    };
  }
  if (Date.now() < rateLimitCooldownUntil) {
    const waitSec = Math.ceil((rateLimitCooldownUntil - Date.now()) / 1000);
    return {
      ok: false,
      status: 429,
      data: null,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      message: `Limite PandaScore active. Réessayez dans ${waitSec}s.`,
      totalHeader: null,
      pageHeader: null,
      perPageHeader: null,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  fifaRuntimeStats.requestsCount += 1;
  try {
    const resp = await fetch(`${getPandaScoreBaseUrl()}${apiPath}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'DRABO73-VIP-PRONOS/4.0.7',
      },
      signal: controller.signal,
    });

    fifaRuntimeStats.lastHttpStatus = resp.status;
    const parseHeaderInt = (name: string): number | null => {
      const raw = resp.headers.get(name);
      if (raw === null || raw.trim() === '') return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    };
    const rlLimit = parseHeaderInt('x-rate-limit-limit');
    const rlRem = parseHeaderInt('x-rate-limit-remaining');
    const xTotal = parseHeaderInt('x-total');
    const xPage = parseHeaderInt('x-page');
    const xPerPage = parseHeaderInt('x-per-page');
    if (rlLimit !== null) fifaRuntimeStats.rateLimitLimit = rlLimit;
    if (rlRem !== null) {
      fifaRuntimeStats.rateLimitRemaining = rlRem;
      if (rlRem <= 0) {
        rateLimitCooldownUntil = Math.max(rateLimitCooldownUntil, Date.now() + parseRetryAfterMs(resp.headers.get('retry-after')));
      }
    }
    if (endpointKey !== 'other') {
      const slot = fifaRuntimeStats.paginationByEndpoint[endpointKey];
      if (xTotal !== null) slot.totalHeader = xTotal;
      if (xPage !== null) slot.pageHeader = xPage;
      if (xPerPage !== null) slot.perPageHeader = xPerPage;
      slot.updatedAtUtc = new Date().toISOString();
    }
    // Conserve les en-têtes globaux sans jamais écraser un total > 0 par un 0 d'un endpoint vide en parallèle
    if (xTotal !== null && (endpointKey === 'past' || xTotal > 0 || fifaRuntimeStats.lastTotalHeader === null)) {
      fifaRuntimeStats.lastTotalHeader = xTotal;
      if (xPage !== null) fifaRuntimeStats.lastPageHeader = xPage;
      if (xPerPage !== null) fifaRuntimeStats.lastPerPageHeader = xPerPage;
    } else if (fifaRuntimeStats.lastTotalHeader === null) {
      if (xPage !== null) fifaRuntimeStats.lastPageHeader = xPage;
      if (xPerPage !== null) fifaRuntimeStats.lastPerPageHeader = xPerPage;
    }

    if (resp.status === 429) {
      const waitMs = parseRetryAfterMs(resp.headers.get('retry-after'));
      rateLimitCooldownUntil = Date.now() + waitMs;
      fifaRuntimeStats.lastErrorCode = 'RATE_LIMIT_EXCEEDED';
      fifaRuntimeStats.lastErrorMessage = `Limite de requêtes PandaScore atteinte (HTTP 429). Pause ${Math.ceil(waitMs / 1000)}s.`;
      return {
        ok: false,
        status: 429,
        data: null,
        errorCode: 'RATE_LIMIT_EXCEEDED',
        message: `Limite de requêtes PandaScore atteinte (HTTP 429). Cache et pause de ${Math.ceil(waitMs / 1000)}s activés.`,
        totalHeader: xTotal,
        pageHeader: xPage,
        perPageHeader: xPerPage,
      };
    }

    const rawText = await resp.text();
    let parsed: any = null;
    try {
      parsed = rawText ? JSON.parse(rawText) : null;
    } catch {
      parsed = null;
    }

    if (resp.status === 401 || resp.status === 403) {
      const msg = parsed?.error || 'Clé PandaScore invalide ou non autorisée pour cet endpoint.';
      fifaRuntimeStats.lastErrorCode = 'INVALID_API_KEY';
      fifaRuntimeStats.lastErrorMessage = msg;
      return {
        ok: false,
        status: resp.status,
        data: parsed,
        errorCode: 'INVALID_API_KEY',
        message: msg,
        totalHeader: xTotal,
        pageHeader: xPage,
        perPageHeader: xPerPage,
      };
    }

    if (resp.status === 404) {
      const msg = `Endpoint PandaScore introuvable (${apiPath}).`;
      fifaRuntimeStats.lastErrorCode = 'ENDPOINT_NOT_FOUND';
      fifaRuntimeStats.lastErrorMessage = msg;
      return {
        ok: false,
        status: 404,
        data: parsed,
        errorCode: 'ENDPOINT_NOT_FOUND',
        message: msg,
        totalHeader: xTotal,
        pageHeader: xPage,
        perPageHeader: xPerPage,
      };
    }

    if (!resp.ok) {
      const msg = parsed?.error || `Erreur PandaScore HTTP ${resp.status}.`;
      fifaRuntimeStats.lastErrorCode = `HTTP_${resp.status}`;
      fifaRuntimeStats.lastErrorMessage = msg;
      return {
        ok: false,
        status: resp.status,
        data: parsed,
        errorCode: `HTTP_${resp.status}`,
        message: msg,
        totalHeader: xTotal,
        pageHeader: xPage,
        perPageHeader: xPerPage,
      };
    }

    fifaRuntimeStats.lastSuccessSyncAtUtc = new Date().toISOString();
    fifaRuntimeStats.lastErrorCode = null;
    fifaRuntimeStats.lastErrorMessage = null;
    return {
      ok: true,
      status: resp.status,
      data: parsed,
      errorCode: null,
      message: 'OK',
      totalHeader: xTotal,
      pageHeader: xPage,
      perPageHeader: xPerPage,
    };
  } catch (err: any) {
    const isAbort = err?.name === 'AbortError';
    const errCode = isAbort ? 'UPSTREAM_TIMEOUT' : 'NETWORK_ERROR';
    const msg = isAbort
      ? 'Délai dépassé lors de la connexion à PandaScore.'
      : 'Impossible de joindre PandaScore API actuellement.';
    fifaRuntimeStats.lastErrorCode = errCode;
    fifaRuntimeStats.lastErrorMessage = msg;
    return {
      ok: false,
      status: isAbort ? 504 : 502,
      data: null,
      errorCode: errCode,
      message: msg,
      totalHeader: null,
      pageHeader: null,
      perPageHeader: null,
    };
  } finally {
    clearTimeout(timeout);
  }
}

async function fetchWithGameFallback<T>(
  cacheKey: string,
  subPath: string,
  bypassCache: boolean,
  transform: (raw: unknown, gameSlug: string) => T,
  metaOpts: { endpointKey?: FifaEndpointKey; page?: number; perPage?: number } = {},
): Promise<FifaFetchResult<T | null>> {
  const endpointKey = metaOpts.endpointKey || 'other';
  const reqPage = metaOpts.page || 1;
  const reqPerPage = metaOpts.perPage || 50;
  const keyInfo = sanitizePandaScoreKey();
  const nowIso = new Date().toISOString();

  if (!keyInfo.key) {
    return {
      status: 'UNAVAILABLE',
      success: false,
      available: false,
      statusLabel: 'DONNÉES INDISPONIBLES',
      reasonCode: 'API_KEY_MISSING',
      message:
        'Clé serveur PANDASCORE_TOKEN / PANDASCORE_API_KEY absente. Ajoutez un jeton PandaScore dans Render / Settings > Secrets (jamais dans Android ni GitHub) pour activer les vrais matchs EA SPORTS FC / FIFA.',
      gameSlugUsed: null,
      source: 'PandaScore REST API',
      cached: false,
      updatedAtUtc: nowIso,
      data: null,
      rateLimit: getRateLimitSnapshot(),
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  if (!bypassCache) {
    const cached = apiCache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) {
      return {
        status: 'OK',
        success: true,
        available: true,
        statusLabel: 'DONNÉES RÉELLES (CACHE)',
        reasonCode: null,
        message: 'Données réelles PandaScore servies depuis le cache (15 min).',
        gameSlugUsed: cached.gameSlugUsed,
        source: 'PandaScore REST API',
        cached: true,
        updatedAtUtc: cached.updatedAtUtc,
        data: cached.value as T,
        paginationMeta: cached.paginationMeta,
        rateLimit: getRateLimitSnapshot(),
        disclaimer: DEFAULT_DISCLAIMER,
      };
    }
  }

  // Si en pause 429, retourner le cache existant (même expiré) si disponible avant d'échouer honnêtement
  if (Date.now() < rateLimitCooldownUntil) {
    const stale = apiCache.get(cacheKey);
    if (stale) {
      return {
        status: 'OK',
        success: true,
        available: true,
        statusLabel: 'DONNÉES RÉELLES (CACHE SECOURS 429)',
        reasonCode: 'RATE_LIMIT_EXCEEDED',
        message: `Pause quota PandaScore active (${Math.ceil((rateLimitCooldownUntil - Date.now()) / 1000)}s). Dernières données réelles en cache conservées.`,
        gameSlugUsed: stale.gameSlugUsed,
        source: 'PandaScore REST API',
        cached: true,
        updatedAtUtc: stale.updatedAtUtc,
        data: stale.value as T,
        paginationMeta: stale.paginationMeta,
        rateLimit: getRateLimitSnapshot(),
        disclaimer: DEFAULT_DISCLAIMER,
      };
    }
  }

  let lastErr: { errorCode: string | null; message: string; status: number } = {
    errorCode: 'UPSTREAM_ERROR',
    message: 'Aucun endpoint FIFA / EA SPORTS FC n’a répondu.',
    status: 503,
  };
  let emptyFallback: { value: T; slug: string; paginationMeta: FifaPaginationMeta } | null = null;

  for (const slug of [FIFA_FALLBACK_GAME_SLUG, FIFA_PRIMARY_GAME_SLUG]) {
    if (emptyFallback && isQuotaConstrained()) {
      break;
    }
    const res = await fetchPandaScoreJson(`/${slug}${subPath}`, keyInfo.key, endpointKey);
    if (res.ok) {
      const value = transform(res.data, slug);
      const count = Array.isArray(value) ? value.length : (value ? 1 : 0);
      const paginationMeta = buildPaginationMeta(endpointKey, reqPage, reqPerPage, count, res);
      if (Array.isArray(value) && value.length === 0) {
        if (!emptyFallback) emptyFallback = { value, slug, paginationMeta };
        continue;
      }
      apiCache.set(cacheKey, {
        value,
        expiresAt: Date.now() + FIFA_CACHE_TTL_MS,
        updatedAtUtc: nowIso,
        gameSlugUsed: slug,
        paginationMeta,
      });
      return {
        status: 'OK',
        success: true,
        available: true,
        statusLabel: 'DONNÉES RÉELLES',
        reasonCode: null,
        message: `Données réelles récupérées via PandaScore (/${slug}).`,
        gameSlugUsed: slug,
        source: 'PandaScore REST API',
        cached: false,
        updatedAtUtc: nowIso,
        data: value,
        paginationMeta,
        rateLimit: getRateLimitSnapshot(),
        disclaimer: DEFAULT_DISCLAIMER,
      };
    }

    lastErr = { errorCode: res.errorCode, message: res.message, status: res.status };
    if (res.errorCode === 'INVALID_API_KEY' || res.errorCode === 'RATE_LIMIT_EXCEEDED') {
      break;
    }
  }

  if (emptyFallback) {
    apiCache.set(cacheKey, {
      value: emptyFallback.value,
      expiresAt: Date.now() + FIFA_CACHE_TTL_MS,
      updatedAtUtc: nowIso,
      gameSlugUsed: emptyFallback.slug,
      paginationMeta: emptyFallback.paginationMeta,
    });
    return {
      status: 'OK',
      success: true,
      available: true,
      statusLabel: 'AUCUN MATCH ACTUELLEMENT',
      reasonCode: null,
      message: `Connexion PandaScore active (/${emptyFallback.slug}), mais aucun match retourné pour ce filtre actuellement.`,
      gameSlugUsed: emptyFallback.slug,
      source: 'PandaScore REST API',
      cached: false,
      updatedAtUtc: nowIso,
      data: emptyFallback.value,
      paginationMeta: emptyFallback.paginationMeta,
      rateLimit: getRateLimitSnapshot(),
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  return {
    status: 'UNAVAILABLE',
    success: false,
    available: false,
    statusLabel: 'DONNÉES INDISPONIBLES',
    reasonCode: lastErr.errorCode,
    message: lastErr.message,
    gameSlugUsed: null,
    source: 'PandaScore REST API',
    cached: false,
    updatedAtUtc: nowIso,
    data: null,
    rateLimit: getRateLimitSnapshot(),
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

export async function getFifaMatches(options: {
  type?: 'all' | 'upcoming' | 'running' | 'past';
  limit?: number;
  page?: number;
  bypassCache?: boolean;
} = {}): Promise<FifaFetchResult<FifaMatchRecord[]>> {
  const type = options.type || 'all';
  const limit = clamp(Math.floor(Number(options.limit) || 40), 1, 100);
  const page = clamp(Math.floor(Number(options.page) || 1), 1, 1000);

  if (type === 'all') {
    const [runningRes, upcomingRes, pastRes] = await Promise.all([
      getFifaMatches({ type: 'running', limit, page, bypassCache: options.bypassCache }),
      getFifaMatches({ type: 'upcoming', limit, page, bypassCache: options.bypassCache }),
      getFifaMatches({ type: 'past', limit, page, bypassCache: options.bypassCache }),
    ]);
    const anyAvailable = runningRes.available || upcomingRes.available || pastRes.available;
    const baseRes = pastRes.available ? pastRes : (upcomingRes.available ? upcomingRes : runningRes);
    const merged = deduplicateFifaMatches([...runningRes.data, ...upcomingRes.data, ...pastRes.data]);
    const statusOrder: Record<FifaMatchRecord['status'], number> = {
      running: 0,
      not_started: 1,
      finished: 2,
      postponed: 3,
      canceled: 4,
      unknown: 5,
    };
    merged.sort((a, b) => {
      const oa = statusOrder[a.status] ?? 5;
      const ob = statusOrder[b.status] ?? 5;
      if (oa !== ob) return oa - ob;
      const ta = parseTs(a.beginAt);
      const tb = parseTs(b.beginAt);
      return a.status === 'not_started' ? ta - tb : tb - ta;
    });
    const combinedHasMore = Boolean(
      runningRes.paginationMeta?.hasMore ||
      upcomingRes.paginationMeta?.hasMore ||
      pastRes.paginationMeta?.hasMore,
    );
    const pastMeta = pastRes.paginationMeta;
    return {
      ...baseRes,
      status: anyAvailable ? 'OK' : 'UNAVAILABLE',
      success: anyAvailable,
      available: anyAvailable,
      statusLabel: anyAvailable
        ? (merged.length > 0 ? 'DONNÉES RÉELLES' : 'AUCUN MATCH ACTUELLEMENT')
        : 'DONNÉES INDISPONIBLES',
      reasonCode: anyAvailable ? null : (pastRes.reasonCode || upcomingRes.reasonCode || runningRes.reasonCode),
      message: anyAvailable
        ? `Données réelles fusionnées PandaScore (/${baseRes.gameSlugUsed || FIFA_FALLBACK_GAME_SLUG}) : ${runningRes.data.length} en cours, ${upcomingRes.data.length} à venir, ${pastRes.data.length} terminé(s) (page ${page}).`
        : (pastRes.message || upcomingRes.message),
      paginationMeta: pastMeta
        ? { ...pastMeta, returnedCount: merged.length, hasMore: combinedHasMore }
        : {
            endpoint: 'other',
            totalHeader: null,
            pageHeader: page,
            perPageHeader: limit,
            requestedPage: page,
            requestedPerPage: limit,
            effectivePerPage: limit,
            returnedCount: merged.length,
            hasMore: combinedHasMore,
          },
      rateLimit: getRateLimitSnapshot(),
      upcomingDiagnostics: upcomingRes.upcomingDiagnostics,
      data: merged,
    };
  }

  const subPath =
    type === 'upcoming'
      ? `/matches/upcoming?sort=begin_at&page[number]=${page}&page[size]=${limit}`
      : type === 'running'
        ? `/matches/running?page[number]=${page}&page[size]=${limit}`
        : `/matches/past?filter[status]=finished&page[number]=${page}&page[size]=${limit}`;

  const result = await fetchWithGameFallback<FifaMatchRecord[]>(
    `matches:${type}:${limit}:${page}`,
    subPath,
    Boolean(options.bypassCache),
    (raw, slug) => {
      if (!Array.isArray(raw)) return [];
      const normalized = deduplicateFifaMatches(
        raw
          .map((item) => normalizePandaScoreMatch(item, slug))
          .filter((m): m is FifaMatchRecord => m !== null),
      );
      if (type === 'past') {
        const finishedOnly = normalized.filter((m) => m.status === 'finished');
        finishedOnly.sort((a, b) => parseTs(b.endAt || b.beginAt) - parseTs(a.endAt || a.beginAt) || b.id - a.id);
        return finishedOnly;
      }
      return normalized;
    },
    { endpointKey: type, page, perPage: limit },
  );

  const list = result.data || [];

  // Mémorise la date du dernier match officiel terminé pour le diagnostic « À venir »
  if (type === 'past' && list.length > 0) {
    const newest = list
      .filter((m) => m.status === 'finished')
      .map((m) => m.endAt || m.beginAt)
      .filter((d): d is string => Boolean(d))
      .sort()
      .pop();
    if (newest && (!fifaRuntimeStats.lastOfficialFinishedAt || newest > fifaRuntimeStats.lastOfficialFinishedAt)) {
      fifaRuntimeStats.lastOfficialFinishedAt = newest;
    }
  }

  // Si /matches/upcoming renvoie 0 match (et quota disponible), sonder aussi /matches?filter[status]=not_started&sort=begin_at
  if (type === 'upcoming' && result.available && list.length === 0 && !isQuotaConstrained()) {
    const secondary = await fetchWithGameFallback<FifaMatchRecord[]>(
      `matches:upcoming_filter:${limit}:${page}`,
      `/matches?filter[status]=not_started&sort=begin_at&page[number]=${page}&page[size]=${limit}`,
      Boolean(options.bypassCache),
      (raw, slug) => {
        if (!Array.isArray(raw)) return [];
        return deduplicateFifaMatches(
          raw
            .map((item) => normalizePandaScoreMatch(item, slug))
            .filter((m): m is FifaMatchRecord => m !== null),
        );
      },
      { endpointKey: 'upcoming', page, perPage: limit },
    );
    const secList = secondary.data || [];
    const explanation = secList.length > 0
      ? `${secList.length} match(s) à venir récupéré(s) via le filtre secondaire PandaScore (filter[status]=not_started).`
      : `Aucun match EA SPORTS FC / FIFA programmé sur PandaScore actuellement (intersaison ou pause calendrier)${fifaRuntimeStats.lastOfficialFinishedAt ? ` — dernier match officiel terminé le ${fifaRuntimeStats.lastOfficialFinishedAt.slice(0, 10)}` : ''}.`;

    return {
      ...(secList.length > 0 ? secondary : result),
      data: secList.length > 0 ? secList : list,
      message: explanation,
      rateLimit: getRateLimitSnapshot(),
      upcomingDiagnostics: {
        primaryEndpointChecked: true,
        secondaryFilterChecked: true,
        slugsChecked: [FIFA_FALLBACK_GAME_SLUG, FIFA_PRIMARY_GAME_SLUG],
        primaryCount: 0,
        secondaryCount: secList.length,
        lastOfficialFinishedAt: fifaRuntimeStats.lastOfficialFinishedAt,
        explanation,
      },
    };
  }

  if (type === 'upcoming' && result.available) {
    return {
      ...result,
      data: list,
      rateLimit: getRateLimitSnapshot(),
      upcomingDiagnostics: {
        primaryEndpointChecked: true,
        secondaryFilterChecked: false,
        slugsChecked: [result.gameSlugUsed || FIFA_FALLBACK_GAME_SLUG],
        primaryCount: list.length,
        secondaryCount: 0,
        lastOfficialFinishedAt: fifaRuntimeStats.lastOfficialFinishedAt,
        explanation: list.length > 0
          ? `${list.length} match(s) officiel(s) programmé(s) récupéré(s) via PandaScore (/${result.gameSlugUsed || FIFA_FALLBACK_GAME_SLUG}).`
          : 'Aucun match à venir actuellement (vérification secondaire différée pour préserver le quota PandaScore).',
      },
    };
  }

  return {
    ...result,
    rateLimit: getRateLimitSnapshot(),
    data: list,
  };
}

/**
 * Charge jusqu'à `maxPages` (défaut 2, soit 200 matchs max) de l'historique officiel terminé,
 * dédupliqué et mis en cache 15 minutes pour alimenter les analyses et le backtest FIFA.
 * S'arrête immédiatement si X-Total est atteint ou si le quota PandaScore devient faible.
 */
export async function getFifaHistoryPool(options: {
  perPage?: number;
  maxPages?: number;
  bypassCache?: boolean;
} = {}): Promise<FifaFetchResult<FifaMatchRecord[]>> {
  const perPage = clamp(Math.floor(Number(options.perPage) || 100), 10, 100);
  const maxPages = clamp(Math.floor(Number(options.maxPages) || 2), 1, 3);
  const page1 = await getFifaMatches({ type: 'past', limit: perPage, page: 1, bypassCache: options.bypassCache });
  const totalKnown = page1.paginationMeta?.totalHeader ?? null;
  const page1HasMore = page1.paginationMeta?.hasMore ?? (page1.data.length >= Math.max(10, Math.floor(perPage * 0.5)));
  if (
    !page1.available ||
    !page1HasMore ||
    (totalKnown !== null && page1.data.length >= totalKnown) ||
    maxPages < 2 ||
    isQuotaConstrained()
  ) {
    const finished1 = deduplicateFifaMatches((page1.data || []).filter((m) => m.status === 'finished'));
    return { ...page1, data: finished1, rateLimit: getRateLimitSnapshot() };
  }
  const extraPromises: Array<Promise<FifaFetchResult<FifaMatchRecord[]>>> = [];
  for (let p = 2; p <= maxPages; p += 1) {
    if (totalKnown !== null && (p - 1) * perPage >= totalKnown) break;
    extraPromises.push(getFifaMatches({ type: 'past', limit: perPage, page: p, bypassCache: options.bypassCache }));
  }
  const extras = await Promise.all(extraPromises);
  const combined = deduplicateFifaMatches(
    [...page1.data, ...extras.flatMap((r) => r.data || [])].filter((m) => m.status === 'finished'),
  );
  combined.sort((a, b) => parseTs(b.endAt || b.beginAt) - parseTs(a.endAt || a.beginAt) || b.id - a.id);
  return {
    ...page1,
    message: `${combined.length} match(s) officiel(s) terminé(s) dédupliqué(s) (${1 + extras.filter((e) => e.data.length > 0).length} page(s) PandaScore).`,
    rateLimit: getRateLimitSnapshot(),
    data: combined,
  };
}

export async function getFifaPlayers(options: {
  limit?: number;
  page?: number;
  bypassCache?: boolean;
} = {}): Promise<FifaFetchResult<FifaEntity[]>> {
  const limit = clamp(Math.floor(Number(options.limit) || 50), 1, 100);
  const page = clamp(Math.floor(Number(options.page) || 1), 1, 1000);
  const result = await fetchWithGameFallback<FifaEntity[]>(
    `players:${limit}:${page}`,
    `/players?page[number]=${page}&page[size]=${limit}`,
    Boolean(options.bypassCache),
    (raw, slug) => {
      if (!Array.isArray(raw)) return [];
      return raw
        .map((p: any) => ({
          id: Number(p?.id) || 0,
          name: String(p?.name || p?.first_name || p?.slug || '').trim(),
          acronym: typeof p?.current_team?.acronym === 'string' ? p.current_team.acronym : null,
          slug: typeof p?.slug === 'string' ? p.slug : null,
          type: 'player' as const,
          imageUrl: sanitizeImageOrExternalUrl(p?.image_url),
          location: typeof p?.nationality === 'string' && p.nationality.trim() ? p.nationality.trim() : null,
          game: slug,
        }))
        .filter((p) => p.id > 0 && p.name.length > 0);
    },
    { endpointKey: 'players', page, perPage: limit },
  );

  return { ...result, rateLimit: getRateLimitSnapshot(), data: result.data || [] };
}

export async function getFifaTeams(options: {
  limit?: number;
  page?: number;
  bypassCache?: boolean;
} = {}): Promise<FifaFetchResult<FifaEntity[]>> {
  const limit = clamp(Math.floor(Number(options.limit) || 50), 1, 100);
  const page = clamp(Math.floor(Number(options.page) || 1), 1, 1000);
  const result = await fetchWithGameFallback<FifaEntity[]>(
    `teams:${limit}:${page}`,
    `/teams?page[number]=${page}&page[size]=${limit}`,
    Boolean(options.bypassCache),
    (raw, slug) => {
      if (!Array.isArray(raw)) return [];
      return raw
        .map((t: any) => ({
          id: Number(t?.id) || 0,
          name: String(t?.name || t?.slug || '').trim(),
          acronym: typeof t?.acronym === 'string' && t.acronym.trim() ? t.acronym.trim() : null,
          slug: typeof t?.slug === 'string' ? t.slug : null,
          type: 'team' as const,
          imageUrl: sanitizeImageOrExternalUrl(t?.image_url),
          location: typeof t?.location === 'string' && t.location.trim() ? t.location.trim() : null,
          game: slug,
        }))
        .filter((t) => t.id > 0 && t.name.length > 0);
    },
    { endpointKey: 'teams', page, perPage: limit },
  );

  return { ...result, rateLimit: getRateLimitSnapshot(), data: result.data || [] };
}

export async function diagnoseFifaProvider(options: { bypassCache?: boolean } = {}) {
  const status = getFifaProviderStatus();
  const checkedAtUtc = new Date().toISOString();
  const endpoints = {
    diagnostic: '/api/fifa/diagnostic',
    status: '/api/fifa/status',
    upcoming: '/api/fifa/matches/upcoming',
    running: '/api/fifa/matches/running',
    past: '/api/fifa/matches/past',
    matches: '/api/fifa/matches',
    players: '/api/fifa/players',
    competitions: '/api/fifa/competitions',
    history: '/api/fifa/history',
    overview: '/api/fifa/overview',
  };
  const dataPolicy = 'Données officielles PandaScore uniquement. Aucune rencontre, statistique ou prédiction inventée.';

  const buildPaginationPayload = () => {
    const pastSlot = fifaRuntimeStats.paginationByEndpoint.past;
    return {
      cacheTtlMinutes: status.cacheTtlMinutes,
      lastTotalHeader: pastSlot.totalHeader ?? fifaRuntimeStats.lastTotalHeader,
      lastPageHeader: pastSlot.pageHeader ?? fifaRuntimeStats.lastPageHeader,
      lastPerPageHeader: pastSlot.perPageHeader ?? fifaRuntimeStats.lastPerPageHeader,
      byEndpoint: {
        upcoming: { ...fifaRuntimeStats.paginationByEndpoint.upcoming },
        running: { ...fifaRuntimeStats.paginationByEndpoint.running },
        past: { ...fifaRuntimeStats.paginationByEndpoint.past },
        players: { ...fifaRuntimeStats.paginationByEndpoint.players },
        teams: { ...fifaRuntimeStats.paginationByEndpoint.teams },
      },
    };
  };

  if (!status.configured) {
    return {
      status: 'UNAVAILABLE',
      success: false,
      connected: false,
      configured: false,
      keyConfigured: false,
      provider: status.provider,
      game: 'EA SPORTS FC / FIFA',
      envVarUsed: null,
      errorCode: 'API_KEY_MISSING',
      error: status.note,
      statusLabel: 'DONNÉES INDISPONIBLES',
      message: status.note,
      gameSlugUsed: null,
      scoreUnit: 'series_wins' as FifaScoreUnit,
      goalsStatsAvailable: false,
      lastSuccessSyncAtUtc: fifaRuntimeStats.lastSuccessSyncAtUtc,
      lastOfficialFinishedAt: fifaRuntimeStats.lastOfficialFinishedAt,
      rateLimit: getRateLimitSnapshot(),
      pagination: buildPaginationPayload(),
      requestsCount: fifaRuntimeStats.requestsCount,
      endpoints,
      dataPolicy,
      checkedAtUtc,
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  const [pastProbe, runningProbe, upcomingProbe] = await Promise.all([
    getFifaMatches({ type: 'past', limit: 50, bypassCache: options.bypassCache }),
    getFifaMatches({ type: 'running', limit: 25, bypassCache: options.bypassCache }),
    getFifaMatches({ type: 'upcoming', limit: 25, bypassCache: options.bypassCache }),
  ]);

  const anyAvailable = upcomingProbe.available || runningProbe.available || pastProbe.available;
  const firstError = !anyAvailable
    ? (pastProbe.reasonCode || upcomingProbe.reasonCode || runningProbe.reasonCode)
    : null;
  const slugUsed = pastProbe.gameSlugUsed || upcomingProbe.gameSlugUsed || runningProbe.gameSlugUsed;
  const totalSample = upcomingProbe.data.length + runningProbe.data.length + pastProbe.data.length;
  const scoreUnit = detectFifaScoreUnit(pastProbe.data);

  return {
    status: anyAvailable ? 'OK' : 'ERROR',
    success: anyAvailable,
    connected: anyAvailable,
    configured: true,
    keyConfigured: true,
    provider: status.provider,
    game: 'EA SPORTS FC / FIFA',
    envVarUsed: status.envVarUsed,
    errorCode: firstError,
    error: !anyAvailable ? (pastProbe.message || upcomingProbe.message) : null,
    statusLabel: anyAvailable
      ? (totalSample > 0 ? 'DONNÉES RÉELLES' : 'AUCUN MATCH ACTUELLEMENT')
      : 'DONNÉES INDISPONIBLES',
    message: anyAvailable
      ? `Connexion PandaScore réussie (/${slugUsed}) — ${upcomingProbe.data.length} à venir, ${runningProbe.data.length} en cours, ${pastProbe.data.length} terminé(s) lu(s).`
      : (pastProbe.message || upcomingProbe.message),
    gameSlugUsed: slugUsed,
    scoreUnit,
    goalsStatsAvailable: scoreUnit === 'goals',
    goalsNote: scoreUnit === 'goals' ? 'Scores de buts détaillés disponibles.' : GOALS_UNAVAILABLE_MSG,
    sampleCount: totalSample,
    counts: {
      upcoming: upcomingProbe.data.length,
      running: runningProbe.data.length,
      past: pastProbe.data.length,
    },
    upcomingDiagnostics: upcomingProbe.upcomingDiagnostics || null,
    lastSuccessSyncAtUtc: fifaRuntimeStats.lastSuccessSyncAtUtc,
    lastOfficialFinishedAt: fifaRuntimeStats.lastOfficialFinishedAt,
    rateLimit: getRateLimitSnapshot(),
    pagination: buildPaginationPayload(),
    requestsCount: fifaRuntimeStats.requestsCount,
    cached: Boolean(pastProbe.cached && runningProbe.cached && upcomingProbe.cached),
    endpoints,
    dataPolicy,
    checkedAtUtc,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}
