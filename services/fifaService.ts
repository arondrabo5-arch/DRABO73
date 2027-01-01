/**
 * Données réelles EA SPORTS FC via PandaScore.
 * La clé API reste côté serveur. Aucune donnée de démonstration ni prédiction artificielle.
 */
import dns from 'dns';

if (typeof dns.setDefaultResultOrder === 'function') dns.setDefaultResultOrder('ipv4first');

const BASE_URL = 'https://api.pandascore.co/fifa';
const CACHE_TTL_MS = 60_000;
const cache = new Map<string, { at: number; data: any }>();
const inFlight = new Map<string, Promise<any>>();
let quotaBlockedUntil = 0;
let lastQuotaRemaining: number | null = null;
let lastQuotaReset: string | null = null;

function clean(value: unknown, max = 80): string {
  return String(value ?? '').trim().slice(0, max);
}

function getKey(): string {
  return String(process.env.PANDASCORE_API_KEY || '').trim();
}

export function getFifaDiagnostic() {
  return {
    status: getKey() ? 'OK' : 'ERROR',
    success: Boolean(getKey()),
    error: getKey() ? null : 'PANDASCORE_KEY_MISSING',
    provider: 'PandaScore',
    game: 'EA SPORTS FC / FIFA',
    keyConfigured: Boolean(getKey()),
    endpoints: {
      upcoming: '/fifa/matches/upcoming',
      running: '/fifa/matches/running',
      past: '/fifa/matches/past'
    },
    dataPolicy: 'Données officielles PandaScore uniquement. Aucune rencontre, statistique ou prédiction inventée.',
    quota: { remaining: lastQuotaRemaining, resetAt: lastQuotaReset, blockedUntil: quotaBlockedUntil || null },
    note: getKey()
      ? 'Clé PandaScore détectée côté serveur. La disponibilité dépend du forfait et de la couverture EA SPORTS FC.'
      : 'Données indisponibles : configurez PANDASCORE_API_KEY dans les variables Render. Ne collez jamais la clé dans le navigateur ou le dépôt.'
  };
}

function normalizeMatch(m: any) {
  const opponents = Array.isArray(m?.opponents) ? m.opponents : [];
  const results = Array.isArray(m?.results) ? m.results : [];
  const scoreById = new Map(results.map((r: any) => [String(r?.team_id ?? r?.player_id ?? ''), r?.score]));
  const participants = opponents.map((entry: any) => {
    const opponent = entry?.opponent || {};
    return {
      id: opponent.id ?? null,
      name: clean(opponent.name, 120) || 'Participant inconnu',
      type: clean(opponent.type, 20) || null,
      image: opponent.image_url || null,
      score: scoreById.get(String(opponent.id ?? '')) ?? null
    };
  });
  return {
    id: m?.id ?? null,
    name: clean(m?.name, 200),
    status: clean(m?.status, 30),
    scheduledAt: m?.scheduled_at || m?.begin_at || null,
    beginAt: m?.begin_at || null,
    endAt: m?.end_at || null,
    league: clean(m?.league?.name, 120) || null,
    serie: clean(m?.serie?.full_name || m?.serie?.name, 120) || null,
    tournament: clean(m?.tournament?.name, 120) || null,
    videogame: clean(m?.videogame?.name, 80) || 'EA SPORTS FC',
    videogameTitle: clean(m?.videogame_title?.name || m?.videogame_title, 80) || null,
    opponents: participants,
    winner: m?.winner?.name ? clean(m.winner.name, 120) : null,
    draw: typeof m?.draw === 'boolean' ? m.draw : null,
    detailedStats: m?.detailed_stats === true,
    complete: Array.isArray(m?.games) ? m.games.every((g: any) => g?.complete === true || g?.status === 'finished') : null,
    source: 'PandaScore'
  };
}

async function requestMatches(mode: string, query: Record<string, unknown>) {
  const key = getKey();
  if (!key) {
    return {
      status: 'ERROR', success: false, error: 'PANDASCORE_KEY_MISSING',
      message: 'Données FIFA indisponibles : PANDASCORE_API_KEY non configurée sur le serveur.',
      matches: [], total: 0, provider: 'PandaScore'
    };
  }
  const perPageRaw = Number(query.per_page || 50);
  const perPage = Number.isFinite(perPageRaw) ? Math.min(100, Math.max(1, Math.floor(perPageRaw))) : 50;
  const pageRaw = Number(query.page || 1);
  const page = Number.isFinite(pageRaw) ? Math.min(100, Math.max(1, Math.floor(pageRaw))) : 1;
  if (Date.now() < quotaBlockedUntil) {
    return { status: 'ERROR', success: false, error: 'PANDASCORE_RATE_LIMIT', httpStatus: 429,
      message: 'Quota PandaScore temporairement épuisé. Le serveur attend la réinitialisation du quota.',
      retryAfterSeconds: Math.ceil((quotaBlockedUntil - Date.now()) / 1000), matches: [], total: 0, provider: 'PandaScore',
      quota: { remaining: lastQuotaRemaining, resetAt: lastQuotaReset } };
  }
  const url = new URL(`${BASE_URL}/matches/${mode}`);
  url.searchParams.set('per_page', String(perPage));
  url.searchParams.set('page', String(page));
  if (query['filter[detailed_stats]'] === 'true') url.searchParams.set('filter[detailed_stats]', 'true');
  const cacheKey = url.toString().replace(/\?.*$/, '') + `?page=${page}&per_page=${perPage}&detailed=${url.searchParams.get('filter[detailed_stats]') || 'all'}`;
  const cached = cache.get(cacheKey);
  if (cached && Date.now() - cached.at < CACHE_TTL_MS) {
    return { ...cached.data, source: 'cache', cacheAgeSeconds: Math.floor((Date.now() - cached.at) / 1000) };
  }
  if (inFlight.has(cacheKey)) return inFlight.get(cacheKey);
  const task = (async () => {
    const response = await fetch(url, {
      headers: { Accept: 'application/json', Authorization: `Bearer ${key}` },
      signal: AbortSignal.timeout(12_000)
    });
    const raw = await response.text();
    let body: any;
    try { body = raw ? JSON.parse(raw) : []; } catch { body = null; }
    const remainingHeader = response.headers.get('x-rate-limit-remaining');
    const resetHeader = response.headers.get('x-rate-limit-reset');
    if (remainingHeader !== null && Number.isFinite(Number(remainingHeader))) lastQuotaRemaining = Number(remainingHeader);
    if (resetHeader) lastQuotaReset = resetHeader;
    if (lastQuotaRemaining === 0) {
      const resetNumeric = Number(lastQuotaReset);
      const resetDate = lastQuotaReset ? Date.parse(lastQuotaReset) : NaN;
      const resetMs = Number.isFinite(resetNumeric) && resetNumeric > Date.now() / 1000
        ? resetNumeric * 1000
        : Number.isFinite(resetDate) && resetDate > Date.now() ? resetDate : Date.now() + 60_000;
      quotaBlockedUntil = Math.max(quotaBlockedUntil, Math.min(resetMs, Date.now() + 60 * 60 * 1000));
    }
    if (!response.ok) {
      const messages: Record<number, string> = {
        401: 'PandaScore refuse la clé API (HTTP 401). Vérifiez PANDASCORE_API_KEY sur Render.',
        403: 'Accès EA SPORTS FC refusé par le forfait ou les autorisations PandaScore (HTTP 403).',
        429: 'Limite de requêtes PandaScore atteinte. Réessayez plus tard.'
      };
      if (response.status === 429) {
        const retryAfter = Number(response.headers.get('retry-after'));
        const resetEpoch = resetHeader ? Number(resetHeader) : NaN;
        const waitMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000
          : Number.isFinite(resetEpoch) && resetEpoch > Date.now() / 1000 ? (resetEpoch * 1000 - Date.now()) : 60_000;
        quotaBlockedUntil = Date.now() + Math.min(Math.max(waitMs, 15_000), 60 * 60 * 1000);
      }
      return {
        status: 'ERROR', success: false, error: response.status === 429 ? 'PANDASCORE_RATE_LIMIT' : 'PANDASCORE_HTTP_ERROR',
        httpStatus: response.status, message: messages[response.status] || `PandaScore a répondu HTTP ${response.status}.`,
        matches: [], total: 0, provider: 'PandaScore',
        retryAfterSeconds: response.status === 429 ? Math.ceil((quotaBlockedUntil - Date.now()) / 1000) : null,
        quota: { remaining: lastQuotaRemaining, resetAt: lastQuotaReset }
      };
    }
    if (!Array.isArray(body)) {
      return { status: 'ERROR', success: false, error: 'PANDASCORE_INVALID_RESPONSE', message: 'Réponse PandaScore invalide.', matches: [], total: 0, provider: 'PandaScore' };
    }
    const data = {
      status: 'OK', success: true, provider: 'PandaScore', game: 'EA SPORTS FC / FIFA',
      mode, page, perPage, total: body.length, hasMore: body.length === perPage,
      matches: body.map(normalizeMatch),
      quota: { remaining: lastQuotaRemaining, resetAt: lastQuotaReset },
      fetchedAt: new Date().toISOString(),
      note: 'Les résultats et statistiques affichés proviennent de PandaScore. Les prédictions et cotes bookmaker ne sont pas fournies par cette route.'
    };
    cache.set(cacheKey, { at: Date.now(), data });
    return data;
  })();
  inFlight.set(cacheKey, task);
  try { return await task; } finally { inFlight.delete(cacheKey); }
}

export async function getFifaMatches(mode: 'upcoming' | 'running' | 'past', query: Record<string, unknown> = {}) {
  return requestMatches(mode, query);
}
