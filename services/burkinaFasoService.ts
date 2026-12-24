/**
 * Service serveur dédié : Championnat du Burkina Faso — Ligue 1 (Fasofoot Ligue 1)
 *
 * Source réelle : API-Football v3 (v3.football.api-sports.io)
 * Variables d'environnement serveur uniquement (jamais exposées côté client / Android / GitHub) :
 *   - BURKINA_FOOTBALL_API_KEY (optionnelle, prioritaire si dédiée)
 *   - API_FOOTBALL_KEY (réutilise la clé serveur API-Football v3 déjà configurée pour les Corners)
 *   - API_FOOTBALL_BASE_URL (défaut : https://v3.football.api-sports.io)
 *   - BURKINA_LEAGUE_ID (optionnelle : si absente, résolution dynamique via /leagues?country=Burkina Faso)
 *
 * Règle absolue : zéro match, score, équipe, statistique ou probabilité inventée.
 */

import { formatOuagadougouDate, formatOuagadougouTime } from './footballService';

export const BURKINA_COMPETITION_CODE = 'BF1';
export const BURKINA_COMPETITION_NAME = 'Ligue 1 (Burkina Faso)';
export const BURKINA_ID_OFFSET = 900_000_000;

const CACHE_TTL_MATCHES_MS = 10 * 60 * 1000; // 10 min
const CACHE_TTL_LEAGUE_MS = 6 * 60 * 60 * 1000; // 6 h
const STALE_FALLBACK_MAX_MS = 60 * 60 * 1000; // 1 h max en cas de HTTP 429

export type BurkinaErrorCode =
  | 'API_KEY_MISSING'
  | 'ACCOUNT_SUSPENDED'
  | 'INVALID_API_KEY'
  | 'QUOTA_EXCEEDED'
  | 'LEAGUE_NOT_FOUND'
  | 'NETWORK_ERROR'
  | 'UPSTREAM_ERROR';

interface CacheEntry<T> {
  timestamp: number;
  ttlMs: number;
  data: T;
}

const burkinaCache = new Map<string, CacheEntry<any>>();
const inflightRequests = new Map<string, Promise<any>>();

let resolvedLeagueCache: {
  timestamp: number;
  leagueId: number;
  leagueName: string;
  season: number;
  logo: string | null;
} | null = null;

function getCache<T>(key: string): { data: T; stale: boolean } | null {
  const entry = burkinaCache.get(key);
  if (!entry) return null;
  const age = Date.now() - entry.timestamp;
  if (age <= entry.ttlMs) return { data: entry.data as T, stale: false };
  if (age <= STALE_FALLBACK_MAX_MS) return { data: entry.data as T, stale: true };
  return null;
}

function setCache<T>(key: string, data: T, ttlMs = CACHE_TTL_MATCHES_MS): void {
  burkinaCache.set(key, { timestamp: Date.now(), ttlMs, data });
}

export function clearBurkinaCache(): void {
  burkinaCache.clear();
  resolvedLeagueCache = null;
}

function getBaseUrl(): string {
  if (
    process.env.NODE_ENV === 'test' &&
    String(process.env.DRABO_TEST_BURKINA_BASE_URL || '').startsWith('http://127.0.0.1:')
  ) {
    return String(process.env.DRABO_TEST_BURKINA_BASE_URL).replace(/\/+$/, '');
  }
  const raw = String(process.env.API_FOOTBALL_BASE_URL || 'https://v3.football.api-sports.io').trim();
  try {
    const u = new URL(raw);
    if (u.protocol === 'https:') return u.toString().replace(/\/+$/, '');
  } catch {
    // fallback to default
  }
  return 'https://v3.football.api-sports.io';
}

export function sanitizeBurkinaApiKey(raw?: string | null): string | null {
  if (!raw || typeof raw !== 'string') return null;
  let cleaned = raw.trim();
  cleaned = cleaned.replace(/^['"]+|['"]+$/g, '').trim();
  cleaned = cleaned.replace(/^Bearer\s+/i, '').trim();
  cleaned = cleaned.replace(/^(BURKINA_FOOTBALL_API_KEY|API_FOOTBALL_KEY)\s*=\s*/i, '').trim();
  cleaned = cleaned.replace(/\s+/g, '');
  if (!cleaned || cleaned.length < 16) return null;
  if (/^(your_|changeme|placeholder|example|test_key|demo|null|undefined|xxxx)/i.test(cleaned)) {
    return null;
  }
  return cleaned;
}

function resolveApiKeyMeta(): { key: string | null; envVarUsed: string | null } {
  const candidates: Array<{ name: string; value: string | undefined }> = [
    { name: 'BURKINA_FOOTBALL_API_KEY', value: process.env.BURKINA_FOOTBALL_API_KEY },
    { name: 'API_FOOTBALL_KEY', value: process.env.API_FOOTBALL_KEY },
  ];
  for (const c of candidates) {
    const clean = sanitizeBurkinaApiKey(c.value);
    if (clean) return { key: clean, envVarUsed: c.name };
  }
  return { key: null, envVarUsed: null };
}

function safeHttpsUrl(url?: string | null): string | null {
  if (!url || typeof url !== 'string') return null;
  try {
    const u = new URL(url.trim());
    return u.protocol === 'https:' ? u.toString() : null;
  } catch {
    return null;
  }
}

function addDaysIso(isoDate: string, delta: number): string {
  const d = new Date(`${isoDate}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + delta);
  return d.toISOString().split('T')[0];
}

function isValidIsoDate(val?: string | null): val is string {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const d = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(val);
}

export function normalizeTeamNameForDedup(name?: string | null): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|sc|as|us|ac|ef|rc|of|cf|afc|club|sport|football|ouagadougou|bobo)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function getStatusRank(status?: string): number {
  const s = String(status || '').toUpperCase();
  if (s === 'IN_PLAY' || s === 'LIVE' || s === 'PAUSED' || s === 'HALFTIME') return 0;
  if (s === 'TIMED' || s === 'SCHEDULED') return 1;
  if (s === 'FINISHED') return 3;
  return 2;
}

export function deduplicateMatchesAcrossSources<T extends Record<string, any>>(
  primary: T[],
  secondary: T[],
): T[] {
  const byId = new Map<number, T>();
  const idByFixtureKey = new Map<string, number>();

  const insert = (m: T) => {
    if (!m || typeof m !== 'object') return;
    const idNum = Number(m.id);
    if (!Number.isFinite(idNum) || idNum <= 0) return;
    const dk =
      typeof m.ouagaDateKey === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(m.ouagaDateKey)
        ? m.ouagaDateKey
        : m.utcDate && !Number.isNaN(new Date(m.utcDate).getTime())
          ? formatOuagadougouDate(new Date(m.utcDate))
          : '';
    if (!dk) return;
    const tm =
      typeof m.kickoffTimeOuaga === 'string' && /^\d{2}:\d{2}$/.test(m.kickoffTimeOuaga)
        ? m.kickoffTimeOuaga
        : m.utcDate && !Number.isNaN(new Date(m.utcDate).getTime())
          ? formatOuagadougouTime(new Date(m.utcDate))
          : '';
    const hKey = normalizeTeamNameForDedup(m.homeTeam?.name || m.homeTeam?.shortName);
    const aKey = normalizeTeamNameForDedup(m.awayTeam?.name || m.awayTeam?.shortName);
    if (!hKey || !aKey) return;
    const fixtureKey = `${dk}|${tm}|${hKey}|${aKey}`;
    const existingId = idByFixtureKey.get(fixtureKey);
    if (existingId !== undefined && existingId !== idNum) {
      const existing = byId.get(existingId);
      if (existing && getStatusRank(existing.status) <= getStatusRank(m.status)) {
        return;
      }
      byId.delete(existingId);
    }
    byId.set(idNum, m);
    idByFixtureKey.set(fixtureKey, idNum);
  };

  for (const m of secondary) insert(m);
  for (const m of primary) insert(m);

  return Array.from(byId.values()).sort((a, b) => {
    const ra = getStatusRank(a.status);
    const rb = getStatusRank(b.status);
    if (ra !== rb) return ra - rb;
    const ta = new Date(a.utcDate).getTime();
    const tb = new Date(b.utcDate).getTime();
    if (ra === 3) return tb - ta;
    return ta - tb;
  });
}

function mapApiSportsStatus(short?: string | null): { status: string; statusLabel: string } {
  const s = String(short || '').toUpperCase();
  if (s === '1H' || s === '2H' || s === 'ET' || s === 'BT' || s === 'P' || s === 'LIVE') {
    return { status: 'IN_PLAY', statusLabel: 'EN DIRECT' };
  }
  if (s === 'HT') {
    return { status: 'PAUSED', statusLabel: 'MI-TEMPS' };
  }
  if (s === 'FT' || s === 'AET' || s === 'PEN') {
    return { status: 'FINISHED', statusLabel: 'TERMINÉ' };
  }
  if (s === 'PST') return { status: 'POSTPONED', statusLabel: 'REPORTÉ' };
  if (s === 'CANC' || s === 'ABD') return { status: 'CANCELLED', statusLabel: 'ANNULÉ' };
  if (s === 'SUSP' || s === 'INT') return { status: 'SUSPENDED', statusLabel: 'INTERROMPU' };
  if (s === 'NS' || s === 'TBD') return { status: 'TIMED', statusLabel: 'PROGRAMMÉ' };
  return { status: 'SCHEDULED', statusLabel: 'PROGRAMMÉ' };
}

function parseStrictNonNegInt(val: any): number | null {
  if (typeof val !== 'number' || !Number.isFinite(val) || !Number.isInteger(val) || val < 0) {
    return null;
  }
  return val;
}

function factorial(n: number): number {
  if (n <= 1) return 1;
  let r = 1;
  for (let i = 2; i <= n; i++) r *= i;
  return r;
}

function poissonPmf(lambda: number, k: number): number {
  if (lambda <= 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / factorial(k);
}

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

export interface BurkinaNormalizedMatch {
  id: number;
  externalFixtureId: number;
  sourceProvider: string;
  sourceRegion: 'BURKINA_FASO';
  country: 'Burkina Faso';
  utcDate: string;
  ouagaDateKey: string;
  kickoffTimeOuaga: string;
  status: string;
  statusLabel: string;
  elapsed: number | null;
  matchday: string | null;
  venue: string | null;
  competition: {
    id: number;
    code: string;
    name: string;
    emblem: string | null;
  };
  homeTeam: {
    id: number;
    name: string;
    shortName: string;
    crest: string | null;
  };
  awayTeam: {
    id: number;
    name: string;
    shortName: string;
    crest: string | null;
  };
  score: {
    fullTime: { home: number | null; away: number | null };
    halfTime: { home: number | null; away: number | null };
  };
  isOfficialResult: boolean;
  analysis?: BurkinaMatchAnalysis;
}

export interface BurkinaMatchAnalysis {
  matchId: number;
  available: boolean;
  insufficientData: boolean;
  reliabilityTier: 'HAUTE' | 'MODÉRÉE' | 'LIMITÉE' | 'INSUFFISANTE';
  reliabilityLabel: string;
  reason: string | null;
  sampleSizes: { homeMatches: number; awayMatches: number };
  expectedGoals: { home: number; away: number; total: number } | null;
  probabilities1N2: { homeWinPct: number; drawPct: number; awayWinPct: number; checkSumPct: number } | null;
  doubleChance: { oneX: number; x2: number; oneTwo: number } | null;
  overUnder: Array<{ line: number; overPct: number; underPct: number }>;
  btts: { yesPct: number; noPct: number } | null;
  exactScores: Array<{ score: string; probabilityPct: number }>;
  source: string;
  disclaimer: string;
}

function classifyUpstreamError(
  httpStatus: number,
  errorsObj: any,
): { code: BurkinaErrorCode; message: string } {
  const errEntries =
    errorsObj && typeof errorsObj === 'object' && !Array.isArray(errorsObj)
      ? Object.entries(errorsObj).map(([k, v]) => `${k}: ${String(v)}`)
      : [];
  const joined = errEntries.join(' | ');
  if (/suspend/i.test(joined)) {
    return {
      code: 'ACCOUNT_SUSPENDED',
      message: `Données indisponibles — compte API-Football v3 suspendu (${joined}). Réactivez-le sur dashboard.api-football.com.`,
    };
  }
  if (/quota|limit|requests/i.test(joined) || httpStatus === 429) {
    return {
      code: 'QUOTA_EXCEEDED',
      message: `Données indisponibles — quota API-Football v3 atteint (${joined || 'HTTP 429'}).`,
    };
  }
  if (httpStatus === 401 || httpStatus === 403 || /token|key|auth/i.test(joined)) {
    return {
      code: 'INVALID_API_KEY',
      message: `Données indisponibles — clé API-Football v3 invalide ou non autorisée (${joined || `HTTP ${httpStatus}`}).`,
    };
  }
  return {
    code: 'UPSTREAM_ERROR',
    message: `Données indisponibles — erreur API-Football v3 (${joined || `HTTP ${httpStatus}`}).`,
  };
}

async function apiSportsGet(
  endpointPath: string,
  apiKey: string,
): Promise<{ ok: true; data: any } | { ok: false; code: BurkinaErrorCode; message: string; httpStatus: number }> {
  const url = `${getBaseUrl()}${endpointPath}`;
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const res = await fetch(url, {
      headers: {
        'x-apisports-key': apiKey,
        Accept: 'application/json',
      },
      signal: controller.signal,
    }).finally(() => clearTimeout(timer));

    const text = await res.text();
    let json: any = null;
    try {
      json = text ? JSON.parse(text) : null;
    } catch {
      return {
        ok: false,
        code: 'UPSTREAM_ERROR',
        httpStatus: 502,
        message: 'Données indisponibles — réponse non JSON reçue depuis API-Football v3.',
      };
    }

    const errors = json?.errors;
    const hasErrors =
      errors &&
      ((Array.isArray(errors) && errors.length > 0) ||
        (!Array.isArray(errors) && typeof errors === 'object' && Object.keys(errors).length > 0));

    if (!res.ok || hasErrors) {
      const classified = classifyUpstreamError(res.status, errors);
      return { ok: false, code: classified.code, httpStatus: res.status || 502, message: classified.message };
    }
    return { ok: true, data: json };
  } catch (err: any) {
    return {
      ok: false,
      code: 'NETWORK_ERROR',
      httpStatus: 503,
      message: `Données indisponibles — erreur réseau vers API-Football v3 (${err?.message || 'timeout'}).`,
    };
  }
}

async function resolveBurkinaLeague(
  apiKey: string,
  bypassCache = false,
): Promise<
  | { ok: true; leagueId: number; leagueName: string; season: number; logo: string | null }
  | { ok: false; code: BurkinaErrorCode; message: string }
> {
  const envLeagueId = Number(process.env.BURKINA_LEAGUE_ID);
  if (Number.isFinite(envLeagueId) && envLeagueId > 0) {
    const seasonGuess = Number(formatOuagadougouDate(new Date()).slice(0, 4));
    return {
      ok: true,
      leagueId: Math.floor(envLeagueId),
      leagueName: BURKINA_COMPETITION_NAME,
      season: Number.isFinite(seasonGuess) ? seasonGuess : 2026,
      logo: null,
    };
  }

  if (!bypassCache && resolvedLeagueCache && Date.now() - resolvedLeagueCache.timestamp <= CACHE_TTL_LEAGUE_MS) {
    return {
      ok: true,
      leagueId: resolvedLeagueCache.leagueId,
      leagueName: resolvedLeagueCache.leagueName,
      season: resolvedLeagueCache.season,
      logo: resolvedLeagueCache.logo,
    };
  }

  const res = await apiSportsGet('/leagues?country=Burkina%20Faso', apiKey);
  if (!res.ok) return { ok: false, code: res.code, message: res.message };

  const items = Array.isArray(res.data?.response) ? res.data.response : [];
  const preferred =
    items.find((it: any) => /ligue\s*1|fasofoot|1st\s*division|premiere/i.test(String(it?.league?.name || ''))) ||
    items.find((it: any) => String(it?.league?.type || '').toLowerCase() === 'league') ||
    items[0];

  const leagueId = Number(preferred?.league?.id);
  if (!preferred || !Number.isFinite(leagueId) || leagueId <= 0) {
    return {
      ok: false,
      code: 'LEAGUE_NOT_FOUND',
      message: 'Données indisponibles — aucune ligue burkinabè (Ligue 1 / Fasofoot) retournée par API-Football v3.',
    };
  }

  const seasons = Array.isArray(preferred?.seasons) ? preferred.seasons : [];
  const currentSeason =
    seasons.find((s: any) => s?.current === true) ||
    [...seasons].sort((a: any, b: any) => (Number(b?.year) || 0) - (Number(a?.year) || 0))[0];
  const fallbackYear = Number(formatOuagadougouDate(new Date()).slice(0, 4)) || 2026;
  const season = Number(currentSeason?.year) || fallbackYear;

  const entry = {
    timestamp: Date.now(),
    leagueId: Math.floor(leagueId),
    leagueName: String(preferred?.league?.name || BURKINA_COMPETITION_NAME),
    season,
    logo: safeHttpsUrl(preferred?.league?.logo),
  };
  resolvedLeagueCache = entry;
  return { ok: true, ...entry };
}

function normalizeFixture(raw: any, leagueLogo: string | null): BurkinaNormalizedMatch | null {
  const fixtureId = Number(raw?.fixture?.id);
  const dateStr = raw?.fixture?.date;
  if (!Number.isFinite(fixtureId) || fixtureId <= 0 || typeof dateStr !== 'string') return null;
  const dt = new Date(dateStr);
  if (Number.isNaN(dt.getTime())) return null;

  const homeName = String(raw?.teams?.home?.name || '').trim();
  const awayName = String(raw?.teams?.away?.name || '').trim();
  if (!homeName || !awayName) return null;

  const homeId = Number(raw?.teams?.home?.id) || 0;
  const awayId = Number(raw?.teams?.away?.id) || 0;
  const mapped = mapApiSportsStatus(raw?.fixture?.status?.short);
  const ftHome = parseStrictNonNegInt(raw?.goals?.home ?? raw?.score?.fulltime?.home);
  const ftAway = parseStrictNonNegInt(raw?.goals?.away ?? raw?.score?.fulltime?.away);
  const htHome = parseStrictNonNegInt(raw?.score?.halftime?.home);
  const htAway = parseStrictNonNegInt(raw?.score?.halftime?.away);

  const ouagaDateKey = formatOuagadougouDate(dt);
  const kickoffTimeOuaga = formatOuagadougouTime(dt);
  const leagueId = Number(raw?.league?.id) || 0;

  return {
    id: BURKINA_ID_OFFSET + Math.floor(fixtureId),
    externalFixtureId: Math.floor(fixtureId),
    sourceProvider: 'API-Football v3',
    sourceRegion: 'BURKINA_FASO',
    country: 'Burkina Faso',
    utcDate: dt.toISOString(),
    ouagaDateKey,
    kickoffTimeOuaga,
    status: mapped.status,
    statusLabel: mapped.statusLabel,
    elapsed: typeof raw?.fixture?.status?.elapsed === 'number' ? raw.fixture.status.elapsed : null,
    matchday: raw?.league?.round ? String(raw.league.round) : null,
    venue: raw?.fixture?.venue?.name ? String(raw.fixture.venue.name) : null,
    competition: {
      id: leagueId,
      code: BURKINA_COMPETITION_CODE,
      name: BURKINA_COMPETITION_NAME,
      emblem: safeHttpsUrl(raw?.league?.logo) || leagueLogo,
    },
    homeTeam: {
      id: homeId > 0 ? BURKINA_ID_OFFSET + homeId : 0,
      name: homeName,
      shortName: homeName,
      crest: safeHttpsUrl(raw?.teams?.home?.logo),
    },
    awayTeam: {
      id: awayId > 0 ? BURKINA_ID_OFFSET + awayId : 0,
      name: awayName,
      shortName: awayName,
      crest: safeHttpsUrl(raw?.teams?.away?.logo),
    },
    score: {
      fullTime: { home: ftHome, away: ftAway },
      halfTime: { home: htHome, away: htAway },
    },
    isOfficialResult: mapped.status === 'FINISHED' && ftHome !== null && ftAway !== null,
  };
}

export function buildBurkinaMatchAnalysis(
  match: BurkinaNormalizedMatch,
  finishedPool: BurkinaNormalizedMatch[],
): BurkinaMatchAnalysis {
  const beforeMs = new Date(match.utcDate).getTime();
  const validFinished = finishedPool.filter(
    (m) =>
      m.id !== match.id &&
      m.isOfficialResult &&
      m.score.fullTime.home !== null &&
      m.score.fullTime.away !== null &&
      new Date(m.utcDate).getTime() <= beforeMs,
  );

  const collectTeam = (teamId: number, teamName: string) => {
    const key = normalizeTeamNameForDedup(teamName);
    return validFinished
      .filter((m) => {
        if (teamId > 0) return m.homeTeam.id === teamId || m.awayTeam.id === teamId;
        return (
          normalizeTeamNameForDedup(m.homeTeam.name) === key ||
          normalizeTeamNameForDedup(m.awayTeam.name) === key
        );
      })
      .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
      .slice(0, 5);
  };

  const homeHistory = collectTeam(match.homeTeam.id, match.homeTeam.name);
  const awayHistory = collectTeam(match.awayTeam.id, match.awayTeam.name);

  if (homeHistory.length < 2 || awayHistory.length < 2) {
    return {
      matchId: match.id,
      available: false,
      insufficientData: true,
      reliabilityTier: 'INSUFFISANTE',
      reliabilityLabel: 'DONNÉES INSUFFISANTES',
      reason: `Historique officiel insuffisant (${homeHistory.length} match(s) terminé(s) pour ${match.homeTeam.name}, ${awayHistory.length} pour ${match.awayTeam.name}). Minimum requis : 2 par équipe — aucune probabilité inventée.`,
      sampleSizes: { homeMatches: homeHistory.length, awayMatches: awayHistory.length },
      expectedGoals: null,
      probabilities1N2: null,
      doubleChance: null,
      overUnder: [],
      btts: null,
      exactScores: [],
      source: 'API-Football v3 (Ligue 1 Burkina Faso)',
      disclaimer: 'Estimations statistiques (loi de Poisson) uniquement lorsque des résultats officiels réels suffisants existent.',
    };
  }

  const avgForAgainst = (items: BurkinaNormalizedMatch[], teamId: number, teamName: string) => {
    const key = normalizeTeamNameForDedup(teamName);
    let gf = 0;
    let ga = 0;
    for (const m of items) {
      const isHome = teamId > 0 ? m.homeTeam.id === teamId : normalizeTeamNameForDedup(m.homeTeam.name) === key;
      const mg = isHome ? (m.score.fullTime.home as number) : (m.score.fullTime.away as number);
      const og = isHome ? (m.score.fullTime.away as number) : (m.score.fullTime.home as number);
      gf += mg;
      ga += og;
    }
    return { gf: gf / items.length, ga: ga / items.length };
  };

  const hStats = avgForAgainst(homeHistory, match.homeTeam.id, match.homeTeam.name);
  const aStats = avgForAgainst(awayHistory, match.awayTeam.id, match.awayTeam.name);

  // Lambda équilibré sans inventer de biais excessif
  const lambdaHome = Math.max(0.2, Math.min(4.5, (hStats.gf + aStats.ga) / 2));
  const lambdaAway = Math.max(0.2, Math.min(4.5, (aStats.gf + hStats.ga) / 2));

  let pHome = 0;
  let pDraw = 0;
  let pAway = 0;
  let pBtts = 0;
  const maxG = 7;
  const matrix: Array<{ h: number; a: number; p: number }> = [];
  for (let h = 0; h <= maxG; h++) {
    const ph = poissonPmf(lambdaHome, h);
    for (let a = 0; a <= maxG; a++) {
      const pa = poissonPmf(lambdaAway, a);
      const p = ph * pa;
      matrix.push({ h, a, p });
      if (h > a) pHome += p;
      else if (h === a) pDraw += p;
      else pAway += p;
      if (h > 0 && a > 0) pBtts += p;
    }
  }
  const sum = pHome + pDraw + pAway || 1;
  const homeWinPct = round1((pHome / sum) * 100);
  const drawPct = round1((pDraw / sum) * 100);
  const awayWinPct = round1(100 - homeWinPct - drawPct);

  const overUnder = [0.5, 1.5, 2.5, 3.5].map((line) => {
    let under = 0;
    for (const c of matrix) {
      if (c.h + c.a < line) under += c.p;
    }
    const underPct = round1((under / sum) * 100);
    return { line, overPct: round1(100 - underPct), underPct };
  });

  const exactScores = [...matrix]
    .sort((a, b) => b.p - a.p)
    .slice(0, 3)
    .map((c) => ({ score: `${c.h} - ${c.a}`, probabilityPct: round1((c.p / sum) * 100) }));

  const bttsYes = round1((pBtts / sum) * 100);
  const minSample = Math.min(homeHistory.length, awayHistory.length);
  const reliabilityTier = minSample >= 5 ? 'HAUTE' : minSample >= 3 ? 'MODÉRÉE' : 'LIMITÉE';

  return {
    matchId: match.id,
    available: true,
    insufficientData: false,
    reliabilityTier,
    reliabilityLabel: `${reliabilityTier} (${homeHistory.length}/${awayHistory.length} matchs)`,
    reason: null,
    sampleSizes: { homeMatches: homeHistory.length, awayMatches: awayHistory.length },
    expectedGoals: { home: round2(lambdaHome), away: round2(lambdaAway), total: round2(lambdaHome + lambdaAway) },
    probabilities1N2: { homeWinPct, drawPct, awayWinPct, checkSumPct: round1(homeWinPct + drawPct + awayWinPct) },
    doubleChance: {
      oneX: round1(homeWinPct + drawPct),
      x2: round1(drawPct + awayWinPct),
      oneTwo: round1(homeWinPct + awayWinPct),
    },
    overUnder,
    btts: { yesPct: bttsYes, noPct: round1(100 - bttsYes) },
    exactScores,
    source: 'API-Football v3 (Ligue 1 Burkina Faso)',
    disclaimer: 'Probabilités estimées par loi de Poisson à partir des derniers résultats officiels réels uniquement.',
  };
}

export function getBurkinaStatusSummary() {
  const meta = resolveApiKeyMeta();
  return {
    section: 'BURKINA_FASO_LIGUE_1',
    provider: 'API-Football v3 (v3.football.api-sports.io)',
    competition: BURKINA_COMPETITION_NAME,
    code: BURKINA_COMPETITION_CODE,
    timezone: 'Africa/Ouagadougou',
    keyConfigured: Boolean(meta.key),
    envVarUsed: meta.envVarUsed,
    leagueIdConfigured: resolvedLeagueCache?.leagueId || (Number(process.env.BURKINA_LEAGUE_ID) || null),
    season: resolvedLeagueCache?.season || null,
    status: meta.key ? 'READY' : 'UNAVAILABLE',
    statusLabel: meta.key ? 'CLÉ SERVEUR CONFIGURÉE' : 'DONNÉES INDISPONIBLES',
    errorCode: meta.key ? null : 'API_KEY_MISSING',
    message: meta.key
      ? 'Clé API-Football v3 présente côté serveur. Vérification en direct via /api/burkina/diagnostic.'
      : 'Données indisponibles : configurez API_FOOTBALL_KEY ou BURKINA_FOOTBALL_API_KEY côté serveur (Render). Aucun match fictif généré.',
  };
}

export async function getBurkinaMatches(options: {
  date?: string;
  dateFrom?: string;
  dateTo?: string;
  days?: number | string;
  refresh?: boolean | string;
} = {}) {
  const bypassCache = options.refresh === true || options.refresh === 'true' || options.refresh === '1';
  const todayIso = formatOuagadougouDate(new Date());
  const rawDate = typeof options.date === 'string' ? options.date.trim() : '';
  const rawFrom = typeof options.dateFrom === 'string' ? options.dateFrom.trim() : '';
  const rawTo = typeof options.dateTo === 'string' ? options.dateTo.trim() : '';
  const parsedDays = Number(options.days);
  const spanDays = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 30 ? Math.floor(parsedDays) : 10;

  if (rawDate && !isValidIsoDate(rawDate)) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      errorCode: 'INVALID_DATE_RANGE',
      message: 'Format de date invalide. Utilisez YYYY-MM-DD.',
      matches: [],
    };
  }

  const dateFromStr = rawFrom || rawDate || todayIso;
  const dateToStr = rawTo || (rawDate ? rawDate : addDaysIso(dateFromStr, spanDays));

  if (!isValidIsoDate(dateFromStr) || !isValidIsoDate(dateToStr) || dateToStr < dateFromStr) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      errorCode: 'INVALID_DATE_RANGE',
      message: 'Plage de dates invalide (YYYY-MM-DD).',
      matches: [],
    };
  }

  const keyMeta = resolveApiKeyMeta();
  if (!keyMeta.key) {
    return {
      status: 'UNAVAILABLE',
      success: false,
      available: false,
      statusLabel: 'DONNÉES INDISPONIBLES',
      errorCode: 'API_KEY_MISSING' as BurkinaErrorCode,
      provider: 'API-Football v3',
      competition: BURKINA_COMPETITION_NAME,
      code: BURKINA_COMPETITION_CODE,
      timezone: 'Africa/Ouagadougou',
      today: todayIso,
      dateFrom: dateFromStr,
      dateTo: dateToStr,
      todayCount: 0,
      total: 0,
      matches: [] as BurkinaNormalizedMatch[],
      finishedMatches: [] as BurkinaNormalizedMatch[],
      nextAvailableDate: null,
      nextAvailableCount: 0,
      message: 'Données indisponibles : aucune clé serveur API_FOOTBALL_KEY / BURKINA_FOOTBALL_API_KEY configurée. Aucun match fictif affiché.',
      checkedAtUtc: new Date().toISOString(),
    };
  }

  const cacheKey = `bf_matches_${dateFromStr}_${dateToStr}`;
  if (!bypassCache) {
    const cached = getCache<any>(cacheKey);
    if (cached && !cached.stale) {
      return { ...cached.data, cached: true };
    }
  }

  const dedupeKey = bypassCache ? `${cacheKey}:refresh` : cacheKey;
  if (inflightRequests.has(dedupeKey)) {
    return inflightRequests.get(dedupeKey)!;
  }

  const task = (async () => {
    const league = await resolveBurkinaLeague(keyMeta.key as string, bypassCache);
    if (!league.ok) {
      const stale = getCache<any>(cacheKey);
      if (stale?.stale && league.code === 'QUOTA_EXCEEDED') {
        return { ...stale.data, cached: true, staleWarning: league.message };
      }
      return {
        status: 'UNAVAILABLE',
        success: false,
        available: false,
        statusLabel: 'DONNÉES INDISPONIBLES',
        errorCode: league.code,
        provider: 'API-Football v3',
        competition: BURKINA_COMPETITION_NAME,
        code: BURKINA_COMPETITION_CODE,
        timezone: 'Africa/Ouagadougou',
        today: todayIso,
        dateFrom: dateFromStr,
        dateTo: dateToStr,
        todayCount: 0,
        total: 0,
        matches: [] as BurkinaNormalizedMatch[],
        finishedMatches: [] as BurkinaNormalizedMatch[],
        nextAvailableDate: null,
        nextAvailableCount: 0,
        message: league.message,
        checkedAtUtc: new Date().toISOString(),
      };
    }

    const histFrom = addDaysIso(todayIso, -30);
    const [upcomingRes, finishedRes] = await Promise.all([
      apiSportsGet(
        `/fixtures?league=${league.leagueId}&season=${league.season}&from=${dateFromStr}&to=${dateToStr}&timezone=Africa/Ouagadougou`,
        keyMeta.key as string,
      ),
      apiSportsGet(
        `/fixtures?league=${league.leagueId}&season=${league.season}&from=${histFrom}&to=${todayIso}&status=FT-AET-PEN&timezone=Africa/Ouagadougou`,
        keyMeta.key as string,
      ),
    ]);

    if (!upcomingRes.ok) {
      const stale = getCache<any>(cacheKey);
      if (stale?.stale && upcomingRes.code === 'QUOTA_EXCEEDED') {
        return { ...stale.data, cached: true, staleWarning: upcomingRes.message };
      }
      return {
        status: 'UNAVAILABLE',
        success: false,
        available: false,
        statusLabel: 'DONNÉES INDISPONIBLES',
        errorCode: upcomingRes.code,
        provider: 'API-Football v3',
        competition: league.leagueName,
        code: BURKINA_COMPETITION_CODE,
        leagueId: league.leagueId,
        season: league.season,
        timezone: 'Africa/Ouagadougou',
        today: todayIso,
        dateFrom: dateFromStr,
        dateTo: dateToStr,
        todayCount: 0,
        total: 0,
        matches: [] as BurkinaNormalizedMatch[],
        finishedMatches: [] as BurkinaNormalizedMatch[],
        nextAvailableDate: null,
        nextAvailableCount: 0,
        message: upcomingRes.message,
        checkedAtUtc: new Date().toISOString(),
      };
    }

    const finishedNormalized: BurkinaNormalizedMatch[] = finishedRes.ok
      ? (Array.isArray(finishedRes.data?.response) ? finishedRes.data.response : [])
          .map((r: any) => normalizeFixture(r, league.logo))
          .filter((m: BurkinaNormalizedMatch | null): m is BurkinaNormalizedMatch => m !== null)
      : [];

    const windowNormalized: BurkinaNormalizedMatch[] = (
      Array.isArray(upcomingRes.data?.response) ? upcomingRes.data.response : []
    )
      .map((r: any) => normalizeFixture(r, league.logo))
      .filter((m: BurkinaNormalizedMatch | null): m is BurkinaNormalizedMatch => m !== null)
      .filter((m: BurkinaNormalizedMatch) => m.ouagaDateKey >= dateFromStr && m.ouagaDateKey <= dateToStr);

    const dedupedMatches = deduplicateMatchesAcrossSources(windowNormalized, []);
    const analyzedMatches = dedupedMatches.map((m) => ({
      ...m,
      analysis: buildBurkinaMatchAnalysis(m, finishedNormalized),
    }));

    const todayCount = analyzedMatches.filter((m) => m.ouagaDateKey === todayIso).length;
    const futureDates = Array.from(new Set(analyzedMatches.map((m) => m.ouagaDateKey)))
      .filter((dk) => dk > todayIso)
      .sort();
    const nextAvailableDate = futureDates[0] || null;
    const nextAvailableCount = nextAvailableDate
      ? analyzedMatches.filter((m) => m.ouagaDateKey === nextAvailableDate).length
      : 0;

    const payload = {
      status: 'OK',
      success: true,
      available: true,
      statusLabel: analyzedMatches.length > 0 ? 'DONNÉES RÉELLES' : 'AUCUN MATCH ACTUELLEMENT',
      errorCode: null,
      provider: 'API-Football v3',
      competition: league.leagueName,
      code: BURKINA_COMPETITION_CODE,
      leagueId: league.leagueId,
      season: league.season,
      timezone: 'Africa/Ouagadougou',
      today: todayIso,
      dateFrom: dateFromStr,
      dateTo: dateToStr,
      todayCount,
      nextAvailableDate,
      nextAvailableCount,
      total: analyzedMatches.length,
      matches: analyzedMatches,
      finishedMatches: deduplicateMatchesAcrossSources(finishedNormalized, []),
      cached: false,
      message:
        analyzedMatches.length > 0
          ? `${analyzedMatches.length} rencontre(s) officielle(s) de ${league.leagueName} récupérée(s) via API-Football v3.`
          : `Aucun match officiel de ${league.leagueName} programmé entre le ${dateFromStr} et le ${dateToStr} (Africa/Ouagadougou).`,
      checkedAtUtc: new Date().toISOString(),
    };

    setCache(cacheKey, payload, CACHE_TTL_MATCHES_MS);
    return payload;
  })();

  inflightRequests.set(dedupeKey, task);
  try {
    return await task;
  } finally {
    inflightRequests.delete(dedupeKey);
  }
}

export async function diagnoseBurkinaProvider(refresh = true) {
  const keyMeta = resolveApiKeyMeta();
  const base = getBurkinaStatusSummary();
  if (!keyMeta.key) {
    return {
      ...base,
      connected: false,
      counts: { today: 0, upcoming: 0, live: 0, finished: 0 },
      checkedAtUtc: new Date().toISOString(),
    };
  }
  const result = await getBurkinaMatches({ days: 10, refresh });
  const matches = Array.isArray(result.matches) ? result.matches : [];
  const finished = Array.isArray(result.finishedMatches) ? result.finishedMatches : [];
  return {
    ...base,
    connected: Boolean(result.available),
    status: result.status,
    statusLabel: result.statusLabel,
    errorCode: result.errorCode ?? null,
    leagueId: (result as any).leagueId ?? base.leagueIdConfigured,
    season: (result as any).season ?? base.season,
    competition: (result as any).competition ?? base.competition,
    message: result.message,
    counts: {
      today: result.todayCount || 0,
      upcoming: matches.filter((m: any) => m.status === 'TIMED' || m.status === 'SCHEDULED').length,
      live: matches.filter((m: any) => m.status === 'IN_PLAY' || m.status === 'PAUSED' || m.status === 'LIVE').length,
      finished: finished.length,
    },
    checkedAtUtc: new Date().toISOString(),
  };
}
