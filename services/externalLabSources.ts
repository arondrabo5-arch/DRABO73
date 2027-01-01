/**
 * Connecteurs serveur RÉELS pour le Laboratoire VIP DRABO73 (zéro donnée inventée).
 * - Cotes bookmakers (Moteur G) : The Odds API v4 (THE_ODDS_API_KEY / ODDS_API_KEY)
 * - Expected Goals xG réels (Moteur C) : API-Football v3 (API_FOOTBALL_KEY, stat "expected_goals" uniquement)
 * - Aucune clé codée en dur ; aucune valeur fictive de secours ; aucune substitution des xG par les buts.
 */

import type { RealOddsInput, RealXgInput } from './multiEngineLab.ts';

export type ExternalSourceStatus = 'DISPONIBLE' | 'PARTIEL' | 'INDISPONIBLE';

export interface ExternalOddsLookupResult {
  ok: boolean;
  status: ExternalSourceStatus;
  provider: string;
  envVar: string;
  configured: boolean;
  odds: RealOddsInput | null;
  bookmakersCount: number;
  reason: string;
  capturedAtUtc: string | null;
  fetchedAtUtc: string | null;
  fromCache: boolean;
}

export interface ExternalXgLookupResult {
  ok: boolean;
  status: ExternalSourceStatus;
  provider: string;
  envVar: string;
  configured: boolean;
  xg: RealXgInput | null;
  homeFixturesWithXg: number;
  awayFixturesWithXg: number;
  reason: string;
  fetchedAtUtc: string | null;
  fromCache: boolean;
}

export interface ExternalH2hSourceSummary {
  status: ExternalSourceStatus;
  provider: string;
  fetchedFromApi: boolean;
  officialMatchesAdded: number;
  fetchedAtUtc: string | null;
  reason: string;
}

export interface LabDataSourcesStatus {
  h2h: ExternalH2hSourceSummary;
  xg: Omit<ExternalXgLookupResult, 'xg'>;
  odds: Omit<ExternalOddsLookupResult, 'odds'>;
}

// -----------------------------------------------------------------------------
// Utilitaires communs (cache mémoire TTL + normalisation noms d'équipes)
// -----------------------------------------------------------------------------

interface CacheEntry<T> {
  value: T;
  expiresAt: number;
}

const oddsCompCache = new Map<string, CacheEntry<any[]>>();
const xgTeamCache = new Map<string, CacheEntry<{ teamId: number | null; samples: Array<{ xgFor: number; xgAgainst: number; fixtureId: number; date: string }> }>>();
const apiFootballTeamIdCache = new Map<string, CacheEntry<number | null>>();
const oddsCooldown = { untilMs: 0, reason: '' };
const xgCooldown = { untilMs: 0, reason: '' };

const ODDS_CACHE_TTL_MS = 10 * 60 * 1000; // 10 min
const XG_CACHE_TTL_MS = 6 * 60 * 60 * 1000; // 6 h
const TEAM_ID_CACHE_TTL_MS = 24 * 60 * 60 * 1000; // 24 h
const REQUEST_TIMEOUT_MS = 9000;

const COMP_TO_ODDS_SPORT_KEY: Record<string, string> = {
  PL: 'soccer_epl',
  PD: 'soccer_spain_la_liga',
  BL1: 'soccer_germany_bundesliga',
  SA: 'soccer_italy_serie_a',
  FL1: 'soccer_france_ligue_one',
  CL: 'soccer_uefa_champs_league',
  EL: 'soccer_uefa_europa_league',
  ELC: 'soccer_efl_champ',
  DED: 'soccer_netherlands_eredivisie',
  PPL: 'soccer_portugal_primeira_liga',
  BSA: 'soccer_brazil_serie_a',
  WC: 'soccer_fifa_world_cup',
  EC: 'soccer_uefa_european_championship',
};

const TEAM_STOP_WORDS = new Set([
  'fc', 'cf', 'ac', 'sc', 'afc', 'ssc', 'as', 'us', 'rc', 'rcd', 'cd', 'ud', 'sd', 'ca', 'sv', 'bv',
  'tsv', 'fsv', 'vfb', 'vfl', 'rb', 'bsc', 'fk', 'sk', 'nk', 'if', 'bk', 'ogc', 'aj', 'osc', 'stade',
  'club', 'de', 'la', 'el', 'the', 'calcio', 'sporting', 'athletic', 'united', 'city', 'hotspur',
  'football', 'deportivo', 'balompie', 'real', 'inter', 'internazionale', 'societa', 'sportiva',
]);

function normalizeTeamName(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function teamTokens(raw: string): Set<string> {
  const norm = normalizeTeamName(raw);
  const parts = norm.split(' ').filter((w) => w.length >= 2 && !TEAM_STOP_WORDS.has(w));
  if (parts.length > 0) return new Set(parts);
  return new Set(norm.split(' ').filter((w) => w.length >= 2));
}

function teamNamesMatch(a: string, b: string): boolean {
  const na = normalizeTeamName(a);
  const nb = normalizeTeamName(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na.length >= 4 && nb.length >= 4 && (na.includes(nb) || nb.includes(na))) return true;
  const ta = teamTokens(a);
  const tb = teamTokens(b);
  if (ta.size === 0 || tb.size === 0) return false;
  let inter = 0;
  for (const t of ta) if (tb.has(t)) inter++;
  const union = ta.size + tb.size - inter;
  const jaccard = union > 0 ? inter / union : 0;
  return inter >= 1 && jaccard >= 0.5;
}

function median(values: number[]): number {
  if (values.length === 0) return NaN;
  const sorted = [...values].sort((x, y) => x - y);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 1 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
}

function getOddsApiKey(): string {
  return String(process.env.THE_ODDS_API_KEY || process.env.ODDS_API_KEY || '').trim();
}

function getOddsApiBaseUrl(): string {
  const raw = String(process.env.ODDS_API_BASE_URL || 'https://api.the-odds-api.com/v4').trim().replace(/\/+$/, '');
  return raw.startsWith('https://') ? raw : 'https://api.the-odds-api.com/v4';
}

function getApiFootballKey(): string {
  return String(process.env.API_FOOTBALL_KEY || '').trim();
}

function getApiFootballBaseUrl(): string {
  const raw = String(process.env.API_FOOTBALL_BASE_URL || 'https://v3.football.api-sports.io').trim().replace(/\/+$/, '');
  return raw.startsWith('https://') ? raw : 'https://v3.football.api-sports.io';
}

async function fetchJsonWithTimeout(url: string, headers: Record<string, string>): Promise<{ status: number; data: any; headers: Headers }> {
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), REQUEST_TIMEOUT_MS);
  try {
    const res = await fetch(url, { method: 'GET', headers, signal: ctrl.signal });
    const text = await res.text();
    let data: any = null;
    try {
      data = text ? JSON.parse(text) : null;
    } catch {
      data = null;
    }
    return { status: res.status, data, headers: res.headers };
  } finally {
    clearTimeout(timer);
  }
}

export function getLabSourcesConfigSnapshot() {
  const oddsKey = getOddsApiKey();
  const afKey = getApiFootballKey();
  const fdKey = String(process.env.FOOTBALL_DATA_API_KEY || '').trim();
  return {
    h2h: {
      provider: 'football-data.org v4 (/head2head)',
      envVar: 'FOOTBALL_DATA_API_KEY',
      configured: fdKey.length > 0,
      status: fdKey.length > 0 ? ('DISPONIBLE' as ExternalSourceStatus) : ('INDISPONIBLE' as ExternalSourceStatus),
    },
    xg: {
      provider: 'API-Football v3 (/fixtures/statistics expected_goals)',
      envVar: 'API_FOOTBALL_KEY',
      configured: afKey.length > 0,
      cooldownActive: Date.now() < xgCooldown.untilMs,
      cooldownReason: Date.now() < xgCooldown.untilMs ? xgCooldown.reason : null,
      status: afKey.length > 0 && Date.now() >= xgCooldown.untilMs ? ('PARTIEL' as ExternalSourceStatus) : ('INDISPONIBLE' as ExternalSourceStatus),
    },
    odds: {
      provider: 'The Odds API v4 (h2h 1N2)',
      envVar: 'THE_ODDS_API_KEY',
      configured: oddsKey.length > 0,
      supportedCompetitions: Object.keys(COMP_TO_ODDS_SPORT_KEY),
      cooldownActive: Date.now() < oddsCooldown.untilMs,
      cooldownReason: Date.now() < oddsCooldown.untilMs ? oddsCooldown.reason : null,
      status: oddsKey.length > 0 && Date.now() >= oddsCooldown.untilMs ? ('DISPONIBLE' as ExternalSourceStatus) : ('INDISPONIBLE' as ExternalSourceStatus),
    },
  };
}

// -----------------------------------------------------------------------------
// 1. COTES BOOKMAKERS RÉELLES — The Odds API v4 (Moteur G)
// -----------------------------------------------------------------------------

export async function fetchRealOddsForMatch(params: {
  homeTeamName: string;
  awayTeamName: string;
  competitionCode?: string | null;
  utcDate?: string | null;
  bypassCache?: boolean;
}): Promise<ExternalOddsLookupResult> {
  const provider = 'The Odds API v4';
  const envVar = 'THE_ODDS_API_KEY';
  const apiKey = getOddsApiKey();

  if (!apiKey) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: false,
      odds: null,
      bookmakersCount: 0,
      reason: `Clé serveur ${envVar} absente : aucune cote bookmaker récupérée (zéro cote inventée).`,
      capturedAtUtc: null,
      fetchedAtUtc: null,
      fromCache: false,
    };
  }

  if (Date.now() < oddsCooldown.untilMs) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: true,
      odds: null,
      bookmakersCount: 0,
      reason: oddsCooldown.reason || 'Quota The Odds API temporairement atteint (cooldown actif).',
      capturedAtUtc: null,
      fetchedAtUtc: new Date().toISOString(),
      fromCache: false,
    };
  }

  const code = String(params.competitionCode || '').trim().toUpperCase();
  const sportKey = COMP_TO_ODDS_SPORT_KEY[code];
  if (!sportKey) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: true,
      odds: null,
      bookmakersCount: 0,
      reason: code
        ? `Compétition ${code} non mappée sur The Odds API v4 (aucune cote fabriquée).`
        : 'Compétition inconnue : impossible de cibler les cotes bookmakers officielles.',
      capturedAtUtc: null,
      fetchedAtUtc: new Date().toISOString(),
      fromCache: false,
    };
  }

  const now = Date.now();
  const cacheKey = `odds_${sportKey}`;
  const cached = !params.bypassCache ? oddsCompCache.get(cacheKey) : undefined;
  let events: any[] | null = cached && cached.expiresAt > now ? cached.value : null;
  let fromCache = Boolean(events);

  if (!events) {
    try {
      const url = `${getOddsApiBaseUrl()}/sports/${encodeURIComponent(sportKey)}/odds/?apiKey=${encodeURIComponent(apiKey)}&regions=eu,uk&markets=h2h&oddsFormat=decimal`;
      const res = await fetchJsonWithTimeout(url, { Accept: 'application/json' });
      if (res.status === 401 || res.status === 403) {
        oddsCooldown.untilMs = Date.now() + 30 * 60 * 1000;
        oddsCooldown.reason = `Clé ${envVar} refusée par The Odds API (HTTP ${res.status}).`;
        return {
          ok: false,
          status: 'INDISPONIBLE',
          provider,
          envVar,
          configured: true,
          odds: null,
          bookmakersCount: 0,
          reason: oddsCooldown.reason,
          capturedAtUtc: null,
          fetchedAtUtc: new Date().toISOString(),
          fromCache: false,
        };
      }
      if (res.status === 429) {
        oddsCooldown.untilMs = Date.now() + 15 * 60 * 1000;
        oddsCooldown.reason = 'Quota The Odds API v4 temporairement dépassé (HTTP 429).';
        return {
          ok: false,
          status: 'INDISPONIBLE',
          provider,
          envVar,
          configured: true,
          odds: null,
          bookmakersCount: 0,
          reason: oddsCooldown.reason,
          capturedAtUtc: null,
          fetchedAtUtc: new Date().toISOString(),
          fromCache: false,
        };
      }
      if (res.status !== 200 || !Array.isArray(res.data)) {
        return {
          ok: false,
          status: 'INDISPONIBLE',
          provider,
          envVar,
          configured: true,
          odds: null,
          bookmakersCount: 0,
          reason: `The Odds API a retourné HTTP ${res.status} (aucune cote utilisée).`,
          capturedAtUtc: null,
          fetchedAtUtc: new Date().toISOString(),
          fromCache: false,
        };
      }
      events = res.data;
      oddsCompCache.set(cacheKey, { value: events, expiresAt: Date.now() + ODDS_CACHE_TTL_MS });
      fromCache = false;
    } catch (err: any) {
      return {
        ok: false,
        status: 'INDISPONIBLE',
        provider,
        envVar,
        configured: true,
        odds: null,
        bookmakersCount: 0,
        reason: `Erreur réseau vers The Odds API v4 (${err?.message || 'timeout'}).`,
        capturedAtUtc: null,
        fetchedAtUtc: new Date().toISOString(),
        fromCache: false,
      };
    }
  }

  const targetTs = params.utcDate ? new Date(params.utcDate).getTime() : NaN;
  const matched = events.find((ev: any) => {
    if (!ev?.home_team || !ev?.away_team) return false;
    const sameOrder = teamNamesMatch(ev.home_team, params.homeTeamName) && teamNamesMatch(ev.away_team, params.awayTeamName);
    if (!sameOrder) return false;
    if (Number.isFinite(targetTs) && ev.commence_time) {
      const evTs = new Date(ev.commence_time).getTime();
      if (Number.isFinite(evTs) && Math.abs(evTs - targetTs) > 36 * 3_600_000) return false;
    }
    return true;
  });

  if (!matched || !Array.isArray(matched.bookmakers) || matched.bookmakers.length === 0) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: true,
      odds: null,
      bookmakersCount: 0,
      reason: `Aucune cote 1N2 trouvée pour ${params.homeTeamName} vs ${params.awayTeamName} sur ${provider}.`,
      capturedAtUtc: null,
      fetchedAtUtc: new Date().toISOString(),
      fromCache,
    };
  }

  const o1s: number[] = [];
  const oXs: number[] = [];
  const o2s: number[] = [];
  let latestUpdate: string | null = null;
  let pinnacleOdds: { odd1: number; oddX: number; odd2: number; lastUpdate: string | null } | null = null;

  for (const bm of matched.bookmakers) {
    const h2hMarket = Array.isArray(bm?.markets) ? bm.markets.find((m: any) => m?.key === 'h2h') : null;
    if (!h2hMarket || !Array.isArray(h2hMarket.outcomes)) continue;
    let o1: number | null = null;
    let oX: number | null = null;
    let o2: number | null = null;
    for (const out of h2hMarket.outcomes) {
      const price = Number(out?.price);
      if (!Number.isFinite(price) || price <= 1.01) continue;
      const nm = String(out?.name || '');
      if (nm.toLowerCase() === 'draw') oX = price;
      else if (teamNamesMatch(nm, matched.home_team)) o1 = price;
      else if (teamNamesMatch(nm, matched.away_team)) o2 = price;
    }
    if (o1 !== null && oX !== null && o2 !== null) {
      o1s.push(o1);
      oXs.push(oX);
      o2s.push(o2);
      const upd = typeof h2hMarket.last_update === 'string' ? h2hMarket.last_update : typeof bm.last_update === 'string' ? bm.last_update : null;
      if (upd && (!latestUpdate || upd > latestUpdate)) latestUpdate = upd;
      if (String(bm?.key || '').toLowerCase() === 'pinnacle') {
        pinnacleOdds = { odd1: o1, oddX: oX, odd2: o2, lastUpdate: upd };
      }
    }
  }

  if (o1s.length === 0) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: true,
      odds: null,
      bookmakersCount: 0,
      reason: `Marché 1N2 incomplet sur ${provider} pour ce match.`,
      capturedAtUtc: null,
      fetchedAtUtc: new Date().toISOString(),
      fromCache,
    };
  }

  const chosen = pinnacleOdds
    ? {
        odd1: Math.round(pinnacleOdds.odd1 * 100) / 100,
        oddX: Math.round(pinnacleOdds.oddX * 100) / 100,
        odd2: Math.round(pinnacleOdds.odd2 * 100) / 100,
        bookmaker: `Pinnacle (réf. sur ${o1s.length} bookmakers • ${provider})`,
        capturedAtUtc: pinnacleOdds.lastUpdate || latestUpdate || new Date().toISOString(),
      }
    : {
        odd1: Math.round(median(o1s) * 100) / 100,
        oddX: Math.round(median(oXs) * 100) / 100,
        odd2: Math.round(median(o2s) * 100) / 100,
        bookmaker: o1s.length >= 2 ? `Médiane ${o1s.length} bookmakers (${provider})` : `1 bookmaker (${provider})`,
        capturedAtUtc: latestUpdate || new Date().toISOString(),
      };

  const status: ExternalSourceStatus = o1s.length >= 2 ? 'DISPONIBLE' : 'PARTIEL';
  return {
    ok: true,
    status,
    provider,
    envVar,
    configured: true,
    odds: chosen,
    bookmakersCount: o1s.length,
    reason: `${o1s.length} bookmaker(s) réel(s) récupéré(s) via ${provider}.`,
    capturedAtUtc: chosen.capturedAtUtc,
    fetchedAtUtc: new Date().toISOString(),
    fromCache,
  };
}

// -----------------------------------------------------------------------------
// 2. EXPECTED GOALS (xG) RÉELS — API-Football v3 (Moteur C)
//    Extrait STRICTEMENT le champ "expected_goals". Jamais remplacé par des buts !
// -----------------------------------------------------------------------------

function parseStrictXgValue(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim().replace(',', '.');
  if (!/^\d+(\.\d+)?$/.test(s)) return null;
  const v = Number(s);
  return Number.isFinite(v) && v >= 0 && v <= 10 ? v : null;
}

async function resolveApiFootballTeamId(teamName: string, apiKey: string): Promise<number | null> {
  const norm = normalizeTeamName(teamName);
  if (!norm) return null;
  const cached = apiFootballTeamIdCache.get(norm);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const searchTerm = Array.from(teamTokens(teamName)).slice(0, 2).join(' ') || norm.split(' ')[0];
  const url = `${getApiFootballBaseUrl()}/teams?search=${encodeURIComponent(searchTerm)}`;
  const res = await fetchJsonWithTimeout(url, {
    Accept: 'application/json',
    'x-apisports-key': apiKey,
  });

  if (res.status === 401 || res.status === 403 || res.data?.errors?.access) {
    xgCooldown.untilMs = Date.now() + 30 * 60 * 1000;
    xgCooldown.reason = 'Clé API_FOOTBALL_KEY refusée ou compte suspendu (xG indisponibles).';
    return null;
  }
  if (res.status === 429 || res.data?.errors?.rateLimit || res.data?.errors?.requests) {
    xgCooldown.untilMs = Date.now() + 15 * 60 * 1000;
    xgCooldown.reason = 'Quota API-Football v3 dépassé temporairement (xG indisponibles).';
    return null;
  }

  const list: any[] = Array.isArray(res.data?.response) ? res.data.response : [];
  const exact = list.find((it) => it?.team?.id && teamNamesMatch(it.team.name || '', teamName));
  const id = exact?.team?.id ? Number(exact.team.id) : null;
  apiFootballTeamIdCache.set(norm, { value: id, expiresAt: Date.now() + TEAM_ID_CACHE_TTL_MS });
  return id;
}

async function fetchTeamRealXgSamples(
  teamName: string,
  apiKey: string,
  bypassCache: boolean,
): Promise<{ samples: Array<{ xgFor: number; xgAgainst: number; fixtureId: number; date: string }>; fromCache: boolean }> {
  const norm = normalizeTeamName(teamName);
  const cached = !bypassCache ? xgTeamCache.get(norm) : undefined;
  if (cached && cached.expiresAt > Date.now()) {
    return { samples: cached.value.samples, fromCache: true };
  }

  const teamId = await resolveApiFootballTeamId(teamName, apiKey);
  if (!teamId || Date.now() < xgCooldown.untilMs) {
    return { samples: [], fromCache: false };
  }

  const fixUrl = `${getApiFootballBaseUrl()}/fixtures?team=${teamId}&last=8&status=FT`;
  const fixRes = await fetchJsonWithTimeout(fixUrl, {
    Accept: 'application/json',
    'x-apisports-key': apiKey,
  });
  if (fixRes.status === 429 || fixRes.data?.errors?.rateLimit || fixRes.data?.errors?.requests) {
    xgCooldown.untilMs = Date.now() + 15 * 60 * 1000;
    xgCooldown.reason = 'Quota API-Football v3 dépassé temporairement (xG indisponibles).';
    return { samples: [], fromCache: false };
  }
  const fixtures: any[] = Array.isArray(fixRes.data?.response) ? fixRes.data.response : [];
  const samples: Array<{ xgFor: number; xgAgainst: number; fixtureId: number; date: string }> = [];

  for (const f of fixtures.slice(0, 6)) {
    const fixtureId = Number(f?.fixture?.id);
    if (!Number.isFinite(fixtureId) || fixtureId <= 0) continue;
    const statsUrl = `${getApiFootballBaseUrl()}/fixtures/statistics?fixture=${fixtureId}`;
    const statsRes = await fetchJsonWithTimeout(statsUrl, {
      Accept: 'application/json',
      'x-apisports-key': apiKey,
    });
    if (statsRes.status === 429 || statsRes.data?.errors?.rateLimit || statsRes.data?.errors?.requests) {
      xgCooldown.untilMs = Date.now() + 15 * 60 * 1000;
      xgCooldown.reason = 'Quota API-Football v3 dépassé temporairement (xG indisponibles).';
      break;
    }
    const respArr: any[] = Array.isArray(statsRes.data?.response) ? statsRes.data.response : [];
    if (respArr.length !== 2) continue;

    let xgFor: number | null = null;
    let xgAgainst: number | null = null;
    for (const entry of respArr) {
      const eId = Number(entry?.team?.id);
      const xgItem = Array.isArray(entry?.statistics)
        ? entry.statistics.find((st: any) => String(st?.type || '').toLowerCase() === 'expected_goals')
        : null;
      const val = parseStrictXgValue(xgItem?.value);
      if (val === null) continue;
      if (eId === teamId) xgFor = val;
      else xgAgainst = val;
    }
    if (xgFor !== null && xgAgainst !== null) {
      samples.push({
        xgFor,
        xgAgainst,
        fixtureId,
        date: String(f?.fixture?.date || ''),
      });
    }
  }

  xgTeamCache.set(norm, { value: { teamId, samples }, expiresAt: Date.now() + XG_CACHE_TTL_MS });
  return { samples, fromCache: false };
}

export async function fetchRealXgForMatch(params: {
  homeTeamName: string;
  awayTeamName: string;
  bypassCache?: boolean;
}): Promise<ExternalXgLookupResult> {
  const provider = 'API-Football v3 (expected_goals)';
  const envVar = 'API_FOOTBALL_KEY';
  const apiKey = getApiFootballKey();

  if (!apiKey) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: false,
      xg: null,
      homeFixturesWithXg: 0,
      awayFixturesWithXg: 0,
      reason: `Clé serveur ${envVar} absente : aucun Expected Goal (xG) réel récupéré (buts réels jamais utilisés comme xG).`,
      fetchedAtUtc: null,
      fromCache: false,
    };
  }

  if (Date.now() < xgCooldown.untilMs) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: true,
      xg: null,
      homeFixturesWithXg: 0,
      awayFixturesWithXg: 0,
      reason: xgCooldown.reason || 'Source API-Football v3 temporairement suspendue ou en cooldown.',
      fetchedAtUtc: new Date().toISOString(),
      fromCache: false,
    };
  }

  try {
    const h = await fetchTeamRealXgSamples(params.homeTeamName, apiKey, Boolean(params.bypassCache));
    if (Date.now() < xgCooldown.untilMs) {
      return {
        ok: false,
        status: 'INDISPONIBLE',
        provider,
        envVar,
        configured: true,
        xg: null,
        homeFixturesWithXg: h.samples.length,
        awayFixturesWithXg: 0,
        reason: xgCooldown.reason || 'API-Football v3 indisponible (quota/compte).',
        fetchedAtUtc: new Date().toISOString(),
        fromCache: false,
      };
    }
    const a = await fetchTeamRealXgSamples(params.awayTeamName, apiKey, Boolean(params.bypassCache));

    if (h.samples.length < 3 || a.samples.length < 3) {
      return {
        ok: false,
        status: h.samples.length > 0 || a.samples.length > 0 ? 'PARTIEL' : 'INDISPONIBLE',
        provider,
        envVar,
        configured: true,
        xg: null,
        homeFixturesWithXg: h.samples.length,
        awayFixturesWithXg: a.samples.length,
        reason: `xG réels insuffisants (${h.samples.length} matchs Dom / ${a.samples.length} matchs Ext avec expected_goals ; min. 3 matchs/équipe requis).`,
        fetchedAtUtc: new Date().toISOString(),
        fromCache: h.fromCache && a.fromCache,
      };
    }

    const avg = (vals: number[]) => Math.round((vals.reduce((s, v) => s + v, 0) / vals.length) * 100) / 100;
    const minSample = Math.min(h.samples.length, a.samples.length);
    const xg: RealXgInput = {
      homeXgFor: avg(h.samples.map((x) => x.xgFor)),
      homeXgAgainst: avg(h.samples.map((x) => x.xgAgainst)),
      awayXgFor: avg(a.samples.map((x) => x.xgFor)),
      awayXgAgainst: avg(a.samples.map((x) => x.xgAgainst)),
      matchesSample: minSample,
      source: `${provider} (${h.samples.length} Dom / ${a.samples.length} Ext)`,
    };

    return {
      ok: true,
      status: minSample >= 5 ? 'DISPONIBLE' : 'PARTIEL',
      provider,
      envVar,
      configured: true,
      xg,
      homeFixturesWithXg: h.samples.length,
      awayFixturesWithXg: a.samples.length,
      reason: `xG officiels extraits de ${h.samples.length} matchs Dom / ${a.samples.length} matchs Ext via API-Football v3.`,
      fetchedAtUtc: new Date().toISOString(),
      fromCache: h.fromCache && a.fromCache,
    };
  } catch (err: any) {
    return {
      ok: false,
      status: 'INDISPONIBLE',
      provider,
      envVar,
      configured: true,
      xg: null,
      homeFixturesWithXg: 0,
      awayFixturesWithXg: 0,
      reason: `Erreur réseau API-Football v3 (${err?.message || 'timeout'}).`,
      fetchedAtUtc: new Date().toISOString(),
      fromCache: false,
    };
  }
}
