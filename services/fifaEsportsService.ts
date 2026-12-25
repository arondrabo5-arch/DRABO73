/**
 * Service indépendant FIFA / EA SPORTS FC ESPORTS — DRABO73 VIP PRONOS
 *
 * Règles strictes :
 * - Totalement séparé du moteur de football réel (football-data.org v4 / API-Football v3).
 * - Source réelle unique : PandaScore REST API (https://api.pandascore.co) — slugs `ea-sports-fc` / `fifa`.
 * - La clé serveur `PANDASCORE_TOKEN` (ou `PANDASCORE_API_KEY` / `FIFA_ESPORTS_API_KEY`) reste EXCLUSIVEMENT côté serveur.
 * - Zéro match fictif, zéro résultat inventé, zéro statistique simulée.
 */

export const PANDASCORE_BASE_URL = 'https://api.pandascore.co';
export const FIFA_PRIMARY_GAME_SLUG = 'ea-sports-fc';
export const FIFA_FALLBACK_GAME_SLUG = 'fifa';
export const FIFA_CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
export const FIFA_SUPPORTED_OVER_UNDER_LINES = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5, 6.5, 7.5] as const;

export type FifaReliabilityTier = 'HAUTE' | 'MODÉRÉE' | 'LIMITÉE' | 'INSUFFISANTE';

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
  bttsRatePct: number | null;
  form: string[];
}

export interface FifaMatchAnalysis {
  available: boolean;
  insufficientData: boolean;
  reasonCode: string | null;
  reason: string | null;
  reliabilityTier: FifaReliabilityTier;
  reliabilityScore: number | null;
  reliabilityLabel: string;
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
  totalMatches: number;
  upcomingCount: number;
  runningCount: number;
  finishedCount: number;
  matchesWithScores: number;
  avgGoalsPerMatch: number | null;
  bttsRatePct: number | null;
  drawRatePct: number | null;
  latestMatchAt: string | null;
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
  disclaimer: string;
}

const DEFAULT_DISCLAIMER =
  'Rubrique FIFA ESPORTS indépendante du football réel. Estimations statistiques (loi de Poisson) uniquement sur données réelles PandaScore ; jamais de résultats ni statistiques inventés.';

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
}

const apiCache = new Map<string, CacheEntry<unknown>>();
let rateLimitCooldownUntil = 0;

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
  requestsCount: 0,
};

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function round2(val: number): number {
  return Math.round(val * 100) / 100;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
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
    let cleaned = raw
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

export function computeTeamPerformance(
  entityId: number,
  name: string,
  history: FifaMatchRecord[],
): FifaTeamPerformance {
  const played = history
    .filter(
      (m) =>
        m.isOfficialScore &&
        m.homeScore !== null &&
        m.awayScore !== null &&
        (m.homeTeam.id === entityId || m.awayTeam.id === entityId),
    )
    .sort((a, b) => {
      const ta = a.beginAt ? Date.parse(a.beginAt) : 0;
      const tb = b.beginAt ? Date.parse(b.beginAt) : 0;
      return tb - ta;
    });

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
      bttsRatePct: null,
      form: [],
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let bttsHits = 0;
  const form: string[] = [];

  for (const m of played) {
    const isHome = m.homeTeam.id === entityId;
    const gf = isHome ? (m.homeScore as number) : (m.awayScore as number);
    const ga = isHome ? (m.awayScore as number) : (m.homeScore as number);
    goalsFor += gf;
    goalsAgainst += ga;
    if (gf > 0 && ga > 0) bttsHits += 1;
    if (gf > ga) {
      wins += 1;
      if (form.length < 5) form.push('V');
    } else if (gf === ga) {
      draws += 1;
      if (form.length < 5) form.push('N');
    } else {
      losses += 1;
      if (form.length < 5) form.push('D');
    }
  }

  const n = played.length;
  return {
    entityId,
    name,
    matchesCount: n,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    avgGoalsFor: round2(goalsFor / n),
    avgGoalsAgainst: round2(goalsAgainst / n),
    winRatePct: round1((wins / n) * 100),
    bttsRatePct: round1((bttsHits / n) * 100),
    form,
  };
}

/**
 * Moteur statistique indépendant FIFA / EA SPORTS FC (loi de Poisson)
 * Fonctionne exclusivement sur des matchs terminés réels avec scores officiels.
 */
export function buildFifaMatchAnalysis(
  match: FifaMatchRecord,
  history: FifaMatchRecord[],
): FifaMatchAnalysis {
  const homePerf = computeTeamPerformance(match.homeTeam.id, match.homeTeam.name, history);
  const awayPerf = computeTeamPerformance(match.awayTeam.id, match.awayTeam.name, history);

  const h2hMatches = history
    .filter(
      (m) =>
        m.isOfficialScore &&
        m.homeScore !== null &&
        m.awayScore !== null &&
        ((m.homeTeam.id === match.homeTeam.id && m.awayTeam.id === match.awayTeam.id) ||
          (m.homeTeam.id === match.awayTeam.id && m.awayTeam.id === match.homeTeam.id)),
    )
    .sort((a, b) => (b.beginAt ? Date.parse(b.beginAt) : 0) - (a.beginAt ? Date.parse(a.beginAt) : 0));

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
    avgTotalGoals: h2hMatches.length > 0 ? round2(h2hGoals / h2hMatches.length) : null,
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
    ? 'Format autorisant le match nul : pronostic 1/N/2 disponible.'
    : 'Format sans match nul (prolongations / tirs au but / série BO) : probabilité répartie sur Victoire Domicile / Victoire Extérieur.';

  if (
    minSample < 2 ||
    homePerf.avgGoalsFor === null ||
    homePerf.avgGoalsAgainst === null ||
    awayPerf.avgGoalsFor === null ||
    awayPerf.avgGoalsAgainst === null
  ) {
    return {
      available: false,
      insufficientData: true,
      reasonCode: 'INSUFFICIENT_HISTORY',
      reason: `Historique officiel insuffisant (${homePerf.matchesCount} match(s) pour ${match.homeTeam.name}, ${awayPerf.matchesCount} pour ${match.awayTeam.name} ; minimum 2 par participant). Aucune statistique inventée.`,
      reliabilityTier: 'INSUFFISANTE',
      reliabilityScore: null,
      reliabilityLabel: 'INSUFFISANTE',
      sampleSizes: {
        homeMatches: homePerf.matchesCount,
        awayMatches: awayPerf.matchesCount,
        h2hMatches: h2hMatches.length,
      },
      drawApplicable,
      formatNote,
      expectedGoals: null,
      probabilities1N2: null,
      overUnderLines: [],
      btts: null,
      exactScoresEstimated: [],
      h2h,
      homePerformance: homePerf,
      awayPerformance: awayPerf,
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  // Note : les scores multi-jeux BO (sans nul) sont modélisés avec une grille Poisson plus large (max 12 buts/équipe)
  const rawLambdaHome = (homePerf.avgGoalsFor + awayPerf.avgGoalsAgainst) / 2;
  const rawLambdaAway = (awayPerf.avgGoalsFor + homePerf.avgGoalsAgainst) / 2;
  const lambdaHome = round2(clamp(rawLambdaHome, 0.1, 8.5));
  const lambdaAway = round2(clamp(rawLambdaAway, 0.1, 8.5));
  const expectedTotal = round2(lambdaHome + lambdaAway);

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
  let probabilities1N2: FifaMatchAnalysis['probabilities1N2'];
  if (drawApplicable) {
    const hPct = round1((pHomeRaw / mass) * 100);
    const dPct = round1((pDrawRaw / mass) * 100);
    const aPct = round1(100 - hPct - dPct);
    probabilities1N2 = {
      homeWinPct: hPct,
      drawPct: dPct,
      awayWinPct: aPct,
      checkSumPct: round1(hPct + dPct + aPct),
    };
  } else {
    const nonDraw = pHomeRaw + pAwayRaw || 1;
    const hPct = round1((pHomeRaw / nonDraw) * 100);
    const aPct = round1(100 - hPct);
    probabilities1N2 = {
      homeWinPct: hPct,
      drawPct: null,
      awayWinPct: aPct,
      checkSumPct: round1(hPct + aPct),
    };
  }

  const overUnderLines: FifaOverUnderLine[] = FIFA_SUPPORTED_OVER_UNDER_LINES.map((line) => {
    const threshold = Math.floor(line);
    let underRaw = 0;
    for (let g = 0; g <= threshold && g < totalProbByGoals.length; g += 1) {
      underRaw += totalProbByGoals[g];
    }
    const underPct = round1(clamp((underRaw / mass) * 100, 0, 100));
    const overPct = round1(100 - underPct);
    return {
      line,
      overPct,
      underPct,
      checkSumPct: round1(overPct + underPct),
    };
  });

  const bttsYesPct = round1(clamp((bttsYesRaw / mass) * 100, 0, 100));
  const bttsNoPct = round1(100 - bttsYesPct);

  const exactScoresEstimated: FifaExactScore[] = scoreGrid
    .sort((a, b) => b.p - a.p)
    .slice(0, 5)
    .map((cell) => ({
      score: `${cell.h} - ${cell.a}`,
      homeGoals: cell.h,
      awayGoals: cell.a,
      probabilityPct: round2((cell.p / mass) * 100),
    }));

  const reliabilityScore = clamp(
    Math.round(
      Math.min(homePerf.matchesCount, 5) * 7 +
        Math.min(awayPerf.matchesCount, 5) * 7 +
        Math.min(h2hMatches.length, 3) * 8 +
        (drawApplicable ? 6 : 2),
    ),
    20,
    95,
  );
  let reliabilityTier: FifaReliabilityTier = 'LIMITÉE';
  if (minSample >= 5 && h2hMatches.length >= 1) reliabilityTier = 'HAUTE';
  else if (minSample >= 3) reliabilityTier = 'MODÉRÉE';

  return {
    available: true,
    insufficientData: false,
    reasonCode: null,
    reason: null,
    reliabilityTier,
    reliabilityScore,
    reliabilityLabel: `${reliabilityTier} (${reliabilityScore}/100)`,
    sampleSizes: {
      homeMatches: homePerf.matchesCount,
      awayMatches: awayPerf.matchesCount,
      h2hMatches: h2hMatches.length,
    },
    drawApplicable,
    formatNote,
    expectedGoals: {
      home: lambdaHome,
      away: lambdaAway,
      total: expectedTotal,
    },
    probabilities1N2,
    overUnderLines,
    btts: {
      yesPct: bttsYesPct,
      noPct: bttsNoPct,
      checkSumPct: round1(bttsYesPct + bttsNoPct),
    },
    exactScoresEstimated,
    h2h,
    homePerformance: homePerf,
    awayPerformance: awayPerf,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}

export function summarizeFifaCompetitions(matches: FifaMatchRecord[]): FifaCompetitionSummary[] {
  const byKey = new Map<string, FifaMatchRecord[]>();
  for (const m of matches) {
    const key = `${m.game}::${m.leagueName}::${m.serieName}`;
    const list = byKey.get(key) || [];
    list.push(m);
    byKey.set(key, list);
  }

  const summaries: FifaCompetitionSummary[] = [];
  for (const [key, list] of byKey.entries()) {
    const sample = list[0];
    const scored = list.filter((m) => m.isOfficialScore && m.homeScore !== null && m.awayScore !== null);
    const totalGoals = scored.reduce((acc, m) => acc + (m.homeScore as number) + (m.awayScore as number), 0);
    const bttsHits = scored.filter((m) => (m.homeScore as number) > 0 && (m.awayScore as number) > 0).length;
    const drawHits = scored.filter((m) => (m.homeScore as number) === (m.awayScore as number)).length;
    const dates = list.map((m) => m.beginAt).filter((d): d is string => Boolean(d)).sort();

    summaries.push({
      key,
      leagueName: sample.leagueName,
      serieName: sample.serieName,
      game: sample.game,
      totalMatches: list.length,
      upcomingCount: list.filter((m) => m.status === 'not_started').length,
      runningCount: list.filter((m) => m.status === 'running').length,
      finishedCount: list.filter((m) => m.status === 'finished').length,
      matchesWithScores: scored.length,
      avgGoalsPerMatch: scored.length > 0 ? round2(totalGoals / scored.length) : null,
      bttsRatePct: scored.length > 0 ? round1((bttsHits / scored.length) * 100) : null,
      drawRatePct: scored.length > 0 ? round1((drawHits / scored.length) * 100) : null,
      latestMatchAt: dates.length > 0 ? dates[dates.length - 1] : null,
    });
  }

  return summaries.sort((a, b) => b.totalMatches - a.totalMatches);
}

async function fetchPandaScoreJson(
  apiPath: string,
  token: string,
): Promise<{ ok: boolean; status: number; data: unknown; errorCode: string | null; message: string }> {
  if (!apiPath.startsWith('/')) {
    return { ok: false, status: 400, data: null, errorCode: 'INVALID_PATH', message: 'Chemin API invalide.' };
  }
  if (Date.now() < rateLimitCooldownUntil) {
    const waitSec = Math.ceil((rateLimitCooldownUntil - Date.now()) / 1000);
    return {
      ok: false,
      status: 429,
      data: null,
      errorCode: 'RATE_LIMIT_EXCEEDED',
      message: `Limite PandaScore active. Réessayez dans ${waitSec}s.`,
    };
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12000);
  fifaRuntimeStats.requestsCount += 1;
  try {
    const resp = await fetch(`${PANDASCORE_BASE_URL}${apiPath}`, {
      method: 'GET',
      headers: {
        Authorization: `Bearer ${token}`,
        Accept: 'application/json',
        'User-Agent': 'DRABO73-VIP-PRONOS/4.0.1',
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
    if (rlRem !== null) fifaRuntimeStats.rateLimitRemaining = rlRem;
    if (xTotal !== null) fifaRuntimeStats.lastTotalHeader = xTotal;
    if (xPage !== null) fifaRuntimeStats.lastPageHeader = xPage;
    if (xPerPage !== null) fifaRuntimeStats.lastPerPageHeader = xPerPage;

    if (resp.status === 429) {
      rateLimitCooldownUntil = Date.now() + 60_000;
      fifaRuntimeStats.lastErrorCode = 'RATE_LIMIT_EXCEEDED';
      fifaRuntimeStats.lastErrorMessage = 'Limite de requêtes PandaScore atteinte (HTTP 429).';
      return {
        ok: false,
        status: 429,
        data: null,
        errorCode: 'RATE_LIMIT_EXCEEDED',
        message: 'Limite de requêtes PandaScore atteinte (HTTP 429). Cache et délai de protection activés.',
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
      };
    }

    fifaRuntimeStats.lastSuccessSyncAtUtc = new Date().toISOString();
    fifaRuntimeStats.lastErrorCode = null;
    fifaRuntimeStats.lastErrorMessage = null;
    return { ok: true, status: resp.status, data: parsed, errorCode: null, message: 'OK' };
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
): Promise<FifaFetchResult<T | null>> {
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
        disclaimer: DEFAULT_DISCLAIMER,
      };
    }
  }

  let lastErr: { errorCode: string | null; message: string; status: number } = {
    errorCode: 'UPSTREAM_ERROR',
    message: 'Aucun endpoint FIFA / EA SPORTS FC n’a répondu.',
    status: 503,
  };
  let emptyFallback: { value: T; slug: string } | null = null;

  for (const slug of [FIFA_FALLBACK_GAME_SLUG, FIFA_PRIMARY_GAME_SLUG]) {
    const res = await fetchPandaScoreJson(`/${slug}${subPath}`, keyInfo.key);
    if (res.ok) {
      const value = transform(res.data, slug);
      // Si un slug renvoie un tableau vide, tester aussi l'autre slug avant de conclure à 0 match
      if (Array.isArray(value) && value.length === 0) {
        if (!emptyFallback) emptyFallback = { value, slug };
        continue;
      }
      apiCache.set(cacheKey, {
        value,
        expiresAt: Date.now() + FIFA_CACHE_TTL_MS,
        updatedAtUtc: nowIso,
        gameSlugUsed: slug,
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
  const page = clamp(Math.floor(Number(options.page) || 1), 1, 100);

  if (type === 'all') {
    const [runningRes, upcomingRes, pastRes] = await Promise.all([
      getFifaMatches({ type: 'running', limit, page, bypassCache: options.bypassCache }),
      getFifaMatches({ type: 'upcoming', limit, page, bypassCache: options.bypassCache }),
      getFifaMatches({ type: 'past', limit, page, bypassCache: options.bypassCache }),
    ]);
    const anyAvailable = runningRes.available || upcomingRes.available || pastRes.available;
    const baseRes = pastRes.available ? pastRes : (upcomingRes.available ? upcomingRes : runningRes);
    const seen = new Set<number>();
    const merged: FifaMatchRecord[] = [];
    for (const pool of [runningRes.data, upcomingRes.data, pastRes.data]) {
      for (const m of pool) {
        if (!seen.has(m.id)) {
          seen.add(m.id);
          merged.push(m);
        }
      }
    }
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
      const ta = a.beginAt ? Date.parse(a.beginAt) : 0;
      const tb = b.beginAt ? Date.parse(b.beginAt) : 0;
      // À venir: plus proche d'abord; En cours/Terminés: plus récent d'abord
      return a.status === 'not_started' ? ta - tb : tb - ta;
    });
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
      data: merged,
    };
  }

  const subPath =
    type === 'upcoming'
      ? `/matches/upcoming?page[number]=${page}&page[size]=${limit}`
      : type === 'running'
        ? `/matches/running?page[number]=${page}&page[size]=${limit}`
        : `/matches/past?page[number]=${page}&page[size]=${limit}`;

  const result = await fetchWithGameFallback<FifaMatchRecord[]>(
    `matches:${type}:${limit}:${page}`,
    subPath,
    Boolean(options.bypassCache),
    (raw, slug) => {
      if (!Array.isArray(raw)) return [];
      return raw
        .map((item) => normalizePandaScoreMatch(item, slug))
        .filter((m): m is FifaMatchRecord => m !== null);
    },
  );

  return {
    ...result,
    data: result.data || [],
  };
}

export async function getFifaPlayers(options: {
  limit?: number;
  page?: number;
  bypassCache?: boolean;
} = {}): Promise<FifaFetchResult<FifaEntity[]>> {
  const limit = clamp(Math.floor(Number(options.limit) || 50), 1, 100);
  const page = clamp(Math.floor(Number(options.page) || 1), 1, 100);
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
  );

  return {
    ...result,
    data: result.data || [],
  };
}

export async function getFifaTeams(options: {
  limit?: number;
  page?: number;
  bypassCache?: boolean;
} = {}): Promise<FifaFetchResult<FifaEntity[]>> {
  const limit = clamp(Math.floor(Number(options.limit) || 50), 1, 100);
  const page = clamp(Math.floor(Number(options.page) || 1), 1, 100);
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
  );

  return {
    ...result,
    data: result.data || [],
  };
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
      lastSuccessSyncAtUtc: fifaRuntimeStats.lastSuccessSyncAtUtc,
      rateLimit: {
        limit: fifaRuntimeStats.rateLimitLimit,
        remaining: fifaRuntimeStats.rateLimitRemaining,
        cooldownActive: Date.now() < rateLimitCooldownUntil,
      },
      pagination: {
        cacheTtlMinutes: status.cacheTtlMinutes,
        lastTotalHeader: fifaRuntimeStats.lastTotalHeader,
        lastPageHeader: fifaRuntimeStats.lastPageHeader,
        lastPerPageHeader: fifaRuntimeStats.lastPerPageHeader,
      },
      requestsCount: fifaRuntimeStats.requestsCount,
      endpoints,
      dataPolicy,
      checkedAtUtc,
      disclaimer: DEFAULT_DISCLAIMER,
    };
  }

  const [upcomingProbe, runningProbe, pastProbe] = await Promise.all([
    getFifaMatches({ type: 'upcoming', limit: 25, bypassCache: options.bypassCache }),
    getFifaMatches({ type: 'running', limit: 25, bypassCache: options.bypassCache }),
    getFifaMatches({ type: 'past', limit: 50, bypassCache: options.bypassCache }),
  ]);

  const anyAvailable = upcomingProbe.available || runningProbe.available || pastProbe.available;
  const firstError = !anyAvailable
    ? (pastProbe.reasonCode || upcomingProbe.reasonCode || runningProbe.reasonCode)
    : null;
  const slugUsed = pastProbe.gameSlugUsed || upcomingProbe.gameSlugUsed || runningProbe.gameSlugUsed;
  const totalSample = upcomingProbe.data.length + runningProbe.data.length + pastProbe.data.length;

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
    sampleCount: totalSample,
    counts: {
      upcoming: upcomingProbe.data.length,
      running: runningProbe.data.length,
      past: pastProbe.data.length,
    },
    lastSuccessSyncAtUtc: fifaRuntimeStats.lastSuccessSyncAtUtc,
    rateLimit: {
      limit: fifaRuntimeStats.rateLimitLimit,
      remaining: fifaRuntimeStats.rateLimitRemaining,
      cooldownActive: Date.now() < rateLimitCooldownUntil,
    },
    pagination: {
      cacheTtlMinutes: status.cacheTtlMinutes,
      lastTotalHeader: fifaRuntimeStats.lastTotalHeader,
      lastPageHeader: fifaRuntimeStats.lastPageHeader,
      lastPerPageHeader: fifaRuntimeStats.lastPerPageHeader,
    },
    requestsCount: fifaRuntimeStats.requestsCount,
    cached: Boolean(pastProbe.cached && upcomingProbe.cached),
    endpoints,
    dataPolicy,
    checkedAtUtc,
    disclaimer: DEFAULT_DISCLAIMER,
  };
}
