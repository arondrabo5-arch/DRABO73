/**
 * Service Football Data API v4 pour DRABO73 VIP PRONOS V4.0.0
 * Connexion sécurisée à football-data.org via process.env.FOOTBALL_DATA_API_KEY.
 * Ne JAMAIS exposer cette clé au client, au frontend ou dans l'APK.
 * ZÉRO DÉMO : Aucun faux match, aucune statistique inventée.
 */

import crypto from 'crypto';
import dns from 'dns';
import https from 'https';
import {
  ENGINE_V2_VERSION,
  computeV2MatchParameters,
  buildVipMarketPicksForAnalysis,
  runHistoricalBacktest,
  type VipMarketPick
} from './poissonEngineV2.ts';
import {
  ENGINE_V3_VERSION,
  FALLBACK_V3_PARAMS,
  DEFAULT_V3_HALF_LIFE_DAYS,
  filterStrictFinishedMatchesV3,
  fitOpponentStrengthRatings,
  computeV3MatchPrediction,
  runChronologicalV3Backtest,
  type StrictFinishedMatchV3,
  type LearnedEnsembleParams
} from './poissonEngineV3.ts';
import {
  ENGINE_V4_VERSION,
  FALLBACK_V4_PARAMS,
  computeV4MatchPrediction,
  buildVipMarketPicksV4,
  runChronologicalV4Backtest,
  type LearnedV4MarketParams
} from './poissonEngineV4.ts';
import {
  ENGINE_V5_VERSION,
  FALLBACK_V5_PARAMS,
  computeV5MatchPrediction,
  buildVipMarketPicksV5,
  runMultiWindowV5Backtest,
  type LearnedV5Params
} from './poissonEngineV5.ts';
import {
  WORLD_CONTINENTS,
  resolveContinentForArea,
  buildMatchGeoMeta,
  buildContinentCoverage,
  matchesGeoFilter,
  type WorldContinent
} from './worldFootballCatalog.ts';

const discoveredCompetitionCodes = new Set<string>();
const CACHE_TTL_COMPETITIONS_CATALOG_MS = 6 * 60 * 60 * 1000; // 6h pour /v4/competitions (préserve le quota API)

let latestLearnedV3Params: LearnedEnsembleParams | null = null;
let latestLearnedV4Params: LearnedV4MarketParams | null = null;
let latestLearnedV5Params: LearnedV5Params | null = null;
let latestV5BacktestSnapshot: {
  available: boolean;
  generatedAtUtc: string | null;
  evaluatedMatches: number;
  primaryEngineSelected: string | null;
  calibrationEcePct: number | null;
  zeroFutureLeakageGuaranteed: boolean;
  selectedEngineByMarket: Record<string, string> | null;
  markets: {
    outcome1N2?: any;
    doubleChanceBest?: any;
    overUnder1_5?: any;
    overUnder2_5?: any;
    overUnder3_5?: any;
    btts?: any;
    firstHalfOver0_5?: any;
    secondHalfOver0_5?: any;
  } | null;
} | null = null;

export function getLatestBacktestCalibrationSnapshot() {
  return latestV5BacktestSnapshot;
}

if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const FOOTBALL_DATA_BASE_URL =
  process.env.NODE_ENV === 'test' &&
  String(process.env.DRABO_TEST_FOOTBALL_BASE_URL || '').startsWith('http://127.0.0.1:')
    ? String(process.env.DRABO_TEST_FOOTBALL_BASE_URL).replace(/\/+$/, '')
    : 'https://api.football-data.org/v4';

interface CacheEntry {
  timestamp: number;
  ttlMs: number;
  data: any;
}

const cacheStore: Record<string, CacheEntry> = {};
const CACHE_TTL_MATCHES_MS = 4 * 60 * 1000;       // 4 minutes pour les matchs du jour / à venir (préserve 9 req/min)
const CACHE_TTL_HISTORY_MS = 20 * 60 * 1000;      // 20 minutes pour les matchs terminés
const CACHE_TTL_TEAM_LAST5_MS = 30 * 60 * 1000;   // 30 minutes pour les 5 derniers matchs d'une équipe
const CACHE_TTL_COMP_MS = 30 * 60 * 1000;         // 30 minutes pour les matchs terminés d'une compétition
const CACHE_TTL_ANALYSIS_MS = 20 * 60 * 1000;     // 20 minutes pour l'analyse Poisson complète d'un match
const CACHE_TTL_STATUS_MS = 5 * 60 * 1000;        // 5 minutes pour le diagnostic API
const MAX_STALE_FALLBACK_MS = 60 * 60 * 1000;     // Jusqu'à 60 min de cache réel périmé servi uniquement en cas de HTTP 429

// Déduplication des requêtes simultanées identiques
const inFlightRequests = new Map<string, Promise<any>>();

function runDeduplicated<T>(dedupeKey: string, factory: () => Promise<T>): Promise<T> {
  const existing = inFlightRequests.get(dedupeKey);
  if (existing) {
    return existing as Promise<T>;
  }
  const promise = (async () => {
    try {
      return await factory();
    } finally {
      inFlightRequests.delete(dedupeKey);
    }
  })();
  inFlightRequests.set(dedupeKey, promise);
  return promise;
}

function getCached(key: string, defaultTtlMs = CACHE_TTL_MATCHES_MS) {
  const entry = cacheStore[key];
  const ttl = entry?.ttlMs ?? defaultTtlMs;
  if (entry && (Date.now() - entry.timestamp < ttl)) {
    return {
      ...entry.data,
      source: 'cache',
      cacheAgeSeconds: Math.round((Date.now() - entry.timestamp) / 1000),
      cacheTtlSeconds: Math.round(ttl / 1000)
    };
  }
  return null;
}

function setCached(key: string, data: any, ttlMs = CACHE_TTL_MATCHES_MS) {
  cacheStore[key] = {
    timestamp: Date.now(),
    ttlMs,
    data
  };
}

function getStaleCached(key: string, maxStaleMs = MAX_STALE_FALLBACK_MS) {
  const entry = cacheStore[key];
  if (!entry) return null;
  const ageMs = Date.now() - entry.timestamp;
  if (ageMs < maxStaleMs) {
    return {
      ...entry.data,
      source: 'stale_cache',
      staleCache: true,
      cacheAgeSeconds: Math.round(ageMs / 1000),
      cacheTtlSeconds: Math.round(entry.ttlMs / 1000)
    };
  }
  return null;
}

// Limitation stricte de débit (football-data.org : max 10 req/min -> plafond interne à 9 req/60s + file séquentielle)
// Le mock local des tests ne consomme pas le quota réel football-data.org.
// En production, la protection reste strictement limitée à 9 requêtes/minute et 450 ms d'espacement.
const IS_LOCAL_FOOTBALL_TEST = process.env.NODE_ENV === 'test' &&
  String(process.env.DRABO_TEST_FOOTBALL_BASE_URL || '').startsWith('http://127.0.0.1:');
const RATE_LIMIT_WINDOW_MS = 60 * 1000;
const MAX_OUTBOUND_PER_WINDOW = IS_LOCAL_FOOTBALL_TEST ? 100 : 9;
const MIN_REQUEST_SPACING_MS = IS_LOCAL_FOOTBALL_TEST ? 0 : 450;
const outboundTimestamps: number[] = [];
let lastOutboundCallMs = 0;
let upstreamCooldownUntilMs = 0;
let rateLimitQueue: Promise<any> = Promise.resolve();

function sleep(ms: number) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function pruneWindow(nowMs: number) {
  while (outboundTimestamps.length > 0 && nowMs - outboundTimestamps[0] >= RATE_LIMIT_WINDOW_MS) {
    outboundTimestamps.shift();
  }
}

export function getRateLimitSnapshot() {
  const now = Date.now();
  pruneWindow(now);
  let waitSeconds = 0;
  if (upstreamCooldownUntilMs > now) {
    waitSeconds = Math.ceil((upstreamCooldownUntilMs - now) / 1000);
  } else if (outboundTimestamps.length >= MAX_OUTBOUND_PER_WINDOW) {
    const resetAt = outboundTimestamps[0] + RATE_LIMIT_WINDOW_MS + 500;
    waitSeconds = Math.max(1, Math.ceil((resetAt - now) / 1000));
  }
  const cooldownUntilMs =
    upstreamCooldownUntilMs > now
      ? upstreamCooldownUntilMs
      : waitSeconds > 0
        ? outboundTimestamps[0] + RATE_LIMIT_WINDOW_MS + 500
        : null;
  return {
    requestsInCurrentMinute: outboundTimestamps.length,
    maxPerMinute: MAX_OUTBOUND_PER_WINDOW,
    cooldownActive: waitSeconds > 0,
    retryAfterSeconds: waitSeconds,
    retryAt: cooldownUntilMs ? new Date(cooldownUntilMs).toISOString() : null,
    cooldownUntilMs
  };
}

type ThrottledFetchResult =
  | { kind: 'response'; response: Response }
  | { kind: 'rate_limited'; retryAfterSeconds: number; retryAt: string; cooldownUntilMs: number; message: string }
  | { kind: 'network_error'; error: Error };

let preferHttpsIpv4 = false;

function scheduleFootballDataFetch(url: string, apiKey: string, contextLabel: string): Promise<ThrottledFetchResult> {
  const run = async (): Promise<ThrottledFetchResult> => {
    const now = Date.now();
    pruneWindow(now);

    // 1. Respecter un éventuel cooldown HTTP 429 retourné par football-data.org
    if (upstreamCooldownUntilMs > now) {
      const waitSec = Math.max(1, Math.ceil((upstreamCooldownUntilMs - now) / 1000));
      return {
        kind: 'rate_limited',
        retryAfterSeconds: waitSec,
        retryAt: new Date(upstreamCooldownUntilMs).toISOString(),
        cooldownUntilMs: upstreamCooldownUntilMs,
        message: `Limitation football-data.org active sur ${contextLabel}. Réessayez dans ${waitSec} seconde(s).`
      };
    }

    // 2. Respecter la fenêtre glissante (9 req / 60s) pour éviter d'envoyer une requête vouée au 429
    if (outboundTimestamps.length >= MAX_OUTBOUND_PER_WINDOW) {
      const resetMs = outboundTimestamps[0] + RATE_LIMIT_WINDOW_MS + 500;
      const waitMs = Math.max(0, resetMs - now);
      if (waitMs <= 3500) {
        await sleep(waitMs);
        pruneWindow(Date.now());
      } else {
        const waitSec = Math.max(1, Math.ceil(waitMs / 1000));
        const untilMs = Date.now() + waitMs;
        return {
          kind: 'rate_limited',
          retryAfterSeconds: waitSec,
          retryAt: new Date(untilMs).toISOString(),
          cooldownUntilMs: untilMs,
          message: `Limitation de débit (${MAX_OUTBOUND_PER_WINDOW} req/min) atteinte. Réessayez dans ${waitSec} seconde(s).`
        };
      }
    }

    // 3. Espacement minimum entre requêtes séquentielles
    const elapsedSinceLast = Date.now() - lastOutboundCallMs;
    if (elapsedSinceLast < MIN_REQUEST_SPACING_MS) {
      await sleep(MIN_REQUEST_SPACING_MS - elapsedSinceLast);
    }

    const extractNetworkErrorMessage = (err: any): string => {
      if (err?.name === 'TimeoutError' || err?.name === 'AbortError') {
        return 'Délai dépassé (10s) lors de la connexion à football-data.org';
      }
      const baseMsg = err?.message || String(err);
      const causeCode = err?.cause?.code ? ` [${err.cause.code}]` : '';
      const causeMsg =
        err?.cause?.message && err.cause.message !== baseMsg
          ? ` (${err.cause.message})`
          : '';
      return `${baseMsg}${causeCode}${causeMsg}`;
    };

    const attemptFetch = async (): Promise<ThrottledFetchResult> => {
      try {
        const response = await fetch(url, {
          method: 'GET',
          headers: {
            'X-Auth-Token': apiKey,
            Accept: 'application/json'
          },
          signal: AbortSignal.timeout(10000)
        });

        const availableHeader = response.headers.get('X-Requests-Available-Minute');
        const resetHeader = response.headers.get('Retry-After') || response.headers.get('X-RequestCounter-Reset');
        const parsedReset = resetHeader ? Number(resetHeader) : NaN;
        const parsedAvailable = availableHeader !== null ? Number(availableHeader) : NaN;

        if (response.status === 429) {
          const waitSec = Number.isFinite(parsedReset) && parsedReset > 0
            ? Math.min(120, Math.max(5, Math.ceil(parsedReset)))
            : 60;
          upstreamCooldownUntilMs = Date.now() + waitSec * 1000;
        } else if (Number.isFinite(parsedAvailable) && parsedAvailable <= 1) {
          const waitSec = Number.isFinite(parsedReset) && parsedReset > 0
            ? Math.min(65, Math.max(5, Math.ceil(parsedReset)))
            : 30;
          upstreamCooldownUntilMs = Math.max(upstreamCooldownUntilMs, Date.now() + waitSec * 1000);
        }

        return { kind: 'response', response };
      } catch (err: any) {
        return { kind: 'network_error', error: new Error(extractNetworkErrorMessage(err)) };
      }
    };

    const attemptHttpsIpv4Fallback = (): Promise<ThrottledFetchResult> => {
      return new Promise((resolve) => {
        try {
          const parsedUrl = new URL(url);
          const req = https.request(
            {
              hostname: parsedUrl.hostname,
              port: parsedUrl.port ? Number(parsedUrl.port) : 443,
              path: `${parsedUrl.pathname}${parsedUrl.search}`,
              method: 'GET',
              family: 4,
              headers: {
                'X-Auth-Token': apiKey,
                Accept: 'application/json',
                'User-Agent': 'DRABO73-VIP-PRONOS/4.0.0'
              },
              timeout: 10000
            },
            (res) => {
              const chunks: Buffer[] = [];
              res.on('data', (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
              res.on('end', () => {
                const bodyText = Buffer.concat(chunks).toString('utf8');
                const statusCode = res.statusCode || 502;
                const headersObj: Record<string, string> = {};
                for (const [k, v] of Object.entries(res.headers)) {
                  if (typeof v === 'string') headersObj[k] = v;
                  else if (Array.isArray(v) && v.length > 0) headersObj[k] = v.join(', ');
                }
                const availHeader = headersObj['x-requests-available-minute'];
                const retryHeader = headersObj['retry-after'] || headersObj['x-requestcounter-reset'];
                const parsedSec = retryHeader ? Number(retryHeader) : NaN;
                const parsedAvail = availHeader !== undefined ? Number(availHeader) : NaN;
                if (statusCode === 429) {
                  const waitSec = Number.isFinite(parsedSec) && parsedSec > 0
                    ? Math.min(120, Math.max(5, Math.ceil(parsedSec)))
                    : 60;
                  upstreamCooldownUntilMs = Date.now() + waitSec * 1000;
                } else if (Number.isFinite(parsedAvail) && parsedAvail <= 1) {
                  const waitSec = Number.isFinite(parsedSec) && parsedSec > 0
                    ? Math.min(65, Math.max(5, Math.ceil(parsedSec)))
                    : 30;
                  upstreamCooldownUntilMs = Math.max(upstreamCooldownUntilMs, Date.now() + waitSec * 1000);
                }
                resolve({
                  kind: 'response',
                  response: new Response(bodyText, { status: statusCode, headers: headersObj })
                });
              });
            }
          );
          req.on('timeout', () => {
            req.destroy(new Error('Délai dépassé (10s) sur HTTPS IPv4 football-data.org'));
          });
          req.on('error', (err) => {
            resolve({ kind: 'network_error', error: new Error(extractNetworkErrorMessage(err)) });
          });
          req.end();
        } catch (err: any) {
          resolve({ kind: 'network_error', error: new Error(extractNetworkErrorMessage(err)) });
        }
      });
    };

    const executeBestTransport = async (): Promise<ThrottledFetchResult> => {
      if (preferHttpsIpv4) {
        return attemptHttpsIpv4Fallback();
      }
      const primary = await attemptFetch();
      if (primary.kind === 'network_error') {
        const ipv4Res = await attemptHttpsIpv4Fallback();
        if (ipv4Res.kind === 'response') {
          preferHttpsIpv4 = true;
          return ipv4Res;
        }
        return ipv4Res;
      }
      return primary;
    };

    lastOutboundCallMs = Date.now();
    outboundTimestamps.push(lastOutboundCallMs);

    const retryDelaysMs = [400, 1000];
    let result = await executeBestTransport();
    for (const delayMs of retryDelaysMs) {
      const shouldRetry =
        result.kind === 'network_error' ||
        (result.kind === 'response' &&
          (result.response.status === 502 || result.response.status === 503 || result.response.status === 504));
      if (!shouldRetry) break;
      await sleep(delayMs);
      result = await executeBestTransport();
    }
    return result;
  };

  const task = rateLimitQueue.then(run, run);
  rateLimitQueue = task.catch(() => {});
  return task;
}

const INVALID_TOKEN_PLACEHOLDERS = new Set([
  'MY_API_KEY',
  'MY_FOOTBALL_DATA_API_KEY',
  'YOUR_API_KEY',
  'YOUR_FOOTBALL_DATA_API_KEY',
  'FOOTBALL_DATA_API_KEY',
  'FOOTBALL_API_KEY',
  'FOOTBALL_TOKEN',
  'X_AUTH_TOKEN',
  'REPLACE_ME',
  'CHANGEME',
  'VOTRE_CLE_API',
  'NULL',
  'UNDEFINED',
  'NONE',
  'TEST',
  'DEMO',
  '<votre_cle_football_data_org>'
]);

const FOOTBALL_API_ENV_KEYS = [
  'FOOTBALL_DATA_API_KEY',
  'FOOTBALL_DATA_KEY',
  'FOOTBALL_DATA_TOKEN',
  'FOOTBALL_API_KEY',
  'FOOTBALL_TOKEN',
  'X_AUTH_TOKEN'
] as const;

export function sanitizeFootballApiKey(rawKey?: string | null): {
  key: string | null;
  cleaned: boolean;
  looksLikeHex32: boolean;
  length: number;
} {
  if (!rawKey) {
    return { key: null, cleaned: false, looksLikeHex32: false, length: 0 };
  }
  let val = String(rawKey)
    .replace(/[\u00A0\u200B-\u200D\uFEFF\r\n\t]+/g, '')
    .trim();
  const initialVal = val;

  // Retirer d'éventuels guillemets, préfixes copiés sur Render/mobile ou espaces accidentels
  val = val.replace(/^['"`]+|['"`]+$/g, '').trim();
  val = val.replace(
    /^(?:(?:x-auth-token|auth-token|authorization|token|api[-_ ]?key|football_data_api_key|football_data_key|football_data_token|football_api_key|football_token)\s*[:=]\s*|bearer\s+)+/i,
    ''
  ).trim();
  val = val.replace(/^['"`]+|['"`]+$/g, '').replace(/\s+/g, '').trim();

  // Rejeter caractères non-ASCII (empêche TypeError dans fetch Headers) ou placeholders
  if (
    !val ||
    /[^\x21-\x7E]/.test(val) ||
    INVALID_TOKEN_PLACEHOLDERS.has(val) ||
    INVALID_TOKEN_PLACEHOLDERS.has(val.toUpperCase())
  ) {
    return { key: null, cleaned: val !== initialVal, looksLikeHex32: false, length: 0 };
  }

  return {
    key: val,
    cleaned: val !== initialVal,
    looksLikeHex32: /^[a-f0-9]{32}$/i.test(val),
    length: val.length
  };
}

let lastSeenTokenFingerprint: string | null = null;

function computeTokenFingerprint(key: string | null): string | null {
  if (!key) return null;
  return crypto.createHash('sha256').update(key).digest('hex').slice(0, 8);
}

function flushCacheIfTokenChanged(nextFingerprint: string | null) {
  if (lastSeenTokenFingerprint !== null && lastSeenTokenFingerprint !== nextFingerprint) {
    for (const k of Object.keys(cacheStore)) {
      delete cacheStore[k];
    }
  }
  lastSeenTokenFingerprint = nextFingerprint;
}

export type FootballTokenFormatStatus =
  | 'HEX32_VALID'
  | 'NON_HEX32'
  | 'INVALID_CHARS_OR_PLACEHOLDER'
  | 'MISSING';

export function resolveFootballApiKeyMeta(): {
  key: string | null;
  envVarUsed: string | null;
  rawEnvDetected: boolean;
  rawEnvVarName: string | null;
  configuredEnvVars: string[];
  hasMultipleEnvVars: boolean;
  cleaned: boolean;
  hasStrayWhitespace: boolean;
  rawLength: number;
  looksLikeHex32: boolean;
  formatStatus: FootballTokenFormatStatus;
  length: number;
  tokenFingerprint: string | null;
} {
  const configuredEnvVars: string[] = [];
  for (const envName of FOOTBALL_API_ENV_KEYS) {
    const rawVal = process.env[envName];
    if (rawVal && String(rawVal).trim().length > 0) {
      configuredEnvVars.push(envName);
    }
  }

  let firstRawVarName: string | null = configuredEnvVars[0] || null;
  for (const envName of FOOTBALL_API_ENV_KEYS) {
    const rawVal = process.env[envName];
    if (rawVal && String(rawVal).trim().length > 0) {
      const rawStr = String(rawVal);
      const hasStrayWhitespace = /[\s\u00A0\u200B-\u200D\uFEFF]/.test(rawStr);
      const meta = sanitizeFootballApiKey(rawStr);
      if (meta.key && meta.key.length > 5) {
        const tokenFingerprint = computeTokenFingerprint(meta.key);
        flushCacheIfTokenChanged(tokenFingerprint);
        return {
          key: meta.key,
          envVarUsed: envName,
          rawEnvDetected: true,
          rawEnvVarName: envName,
          configuredEnvVars,
          hasMultipleEnvVars: configuredEnvVars.length > 1,
          cleaned: meta.cleaned,
          hasStrayWhitespace,
          rawLength: rawStr.length,
          looksLikeHex32: meta.looksLikeHex32,
          formatStatus: meta.looksLikeHex32 ? 'HEX32_VALID' : 'NON_HEX32',
          length: meta.length,
          tokenFingerprint
        };
      }
    }
  }
  flushCacheIfTokenChanged(null);
  const firstRawVal = firstRawVarName ? String(process.env[firstRawVarName] || '') : '';
  return {
    key: null,
    envVarUsed: null,
    rawEnvDetected: firstRawVarName !== null,
    rawEnvVarName: firstRawVarName,
    configuredEnvVars,
    hasMultipleEnvVars: configuredEnvVars.length > 1,
    cleaned: false,
    hasStrayWhitespace: firstRawVarName !== null && /[\s\u00A0\u200B-\u200D\uFEFF]/.test(firstRawVal),
    rawLength: firstRawVal.length,
    looksLikeHex32: false,
    formatStatus: firstRawVarName !== null ? 'INVALID_CHARS_OR_PLACEHOLDER' : 'MISSING',
    length: 0,
    tokenFingerprint: null
  };
}

/**
 * Récupère la clé API depuis l'environnement Render ou local (nettoyée, jamais exposée)
 */
export function getApiKey(): string | null {
  return resolveFootballApiKeyMeta().key;
}

export function isInvalidTokenErrorResponse(status: number, apiMessage: string): boolean {
  if (status === 401) return true;
  if (status === 400 && /token|api key|auth/i.test(apiMessage || '')) return true;
  return false;
}

/**
 * Vérifie la configuration de la clé, les droits du compte et les compétitions accessibles sur football-data.org v4
 */
export async function checkApiStatus(options: { bypassCache?: boolean } = {}) {
  const tokenMeta = resolveFootballApiKeyMeta();
  const apiKey = tokenMeta.key;
  const configured = !!apiKey && apiKey.length > 5;

  if (!configured) {
    const hasRawValue = tokenMeta.rawEnvDetected;
    const varLabel = tokenMeta.rawEnvVarName || 'FOOTBALL_DATA_API_KEY';
    return {
      configured: false,
      footballTokenConfigured: false,
      connected: false,
      authHeader: 'X-Auth-Token',
      envVarUsed: tokenMeta.rawEnvVarName,
      httpStatus: hasRawValue ? 400 : 503,
      error: hasRawValue ? 'INVALID_API_KEY' : 'API_KEY_MISSING',
      accessibleCompetitions: [] as Array<{ id: number; code: string; name: string }>,
      rateLimit: getRateLimitSnapshot(),
      message: hasRawValue
        ? `Variable ${varLabel} invalide (valeur exemple, guillemets ou caractères non valides détectés). Remplacez-la par votre vraie clé football-data.org v4 (32 caractères hexadécimaux).`
        : 'Variable FOOTBALL_DATA_API_KEY non configurée sur le serveur.',
      serverTime: new Date().toISOString(),
      quotaNote: 'Ajoutez FOOTBALL_DATA_API_KEY dans les variables d\'environnement de Render.'
    };
  }

  const cacheKey = tokenMeta.tokenFingerprint
    ? `api_status_v1:${tokenMeta.tokenFingerprint}`
    : 'api_status_v1';
  if (!options.bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_STATUS_MS);
    if (cached) {
      return { ...cached, rateLimit: getRateLimitSnapshot() };
    }
  }

  return runDeduplicated(options.bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const fetched = await scheduleFootballDataFetch(`${FOOTBALL_DATA_BASE_URL}/competitions`, apiKey, '/competitions');
    if (fetched.kind === 'rate_limited') {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds: fetched.retryAfterSeconds,
          retryAt: fetched.retryAt,
          rateLimit: getRateLimitSnapshot(),
          staleWarning: `Statut réel en cache servi temporairement (limite 9 req/min atteinte, reprise dans ${fetched.retryAfterSeconds}s).`
        };
      }
      return {
        configured: true,
        footballTokenConfigured: true,
        connected: false,
        authHeader: 'X-Auth-Token',
        envVarUsed: tokenMeta.envVarUsed,
        httpStatus: 429,
        error: 'QUOTA_EXCEEDED',
        rateLimited: true,
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        rateLimit: getRateLimitSnapshot(),
        accessibleCompetitions: [],
        message: fetched.message,
        serverTime: new Date().toISOString()
      };
    }
    if (fetched.kind === 'network_error') {
      return {
        configured: true,
        footballTokenConfigured: true,
        connected: false,
        authHeader: 'X-Auth-Token',
        envVarUsed: tokenMeta.envVarUsed,
        rateLimit: getRateLimitSnapshot(),
        accessibleCompetitions: [],
        error: 'NETWORK_ERROR',
        errorDetail: fetched.error.message,
        message: `Impossible de joindre football-data.org : ${fetched.error.message}`,
        serverTime: new Date().toISOString()
      };
    }

    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsedStatus = await safeParseJsonResponse(res, '/competitions');
        if (!parsedStatus.ok) {
          return {
            configured: true,
            footballTokenConfigured: true,
            connected: false,
            authHeader: 'X-Auth-Token',
            envVarUsed: tokenMeta.envVarUsed,
            httpStatus: parsedStatus.httpStatus,
            error: parsedStatus.error,
            rateLimit: getRateLimitSnapshot(),
            accessibleCompetitions: [],
            message: parsedStatus.message,
            serverTime: new Date().toISOString()
          };
        }
        const data: any = parsedStatus.data;
        const authenticatedClient = res.headers?.get?.('x-authenticated-client') || null;
        const comps = Array.isArray(data.competitions)
          ? data.competitions.map((c: any) => ({
              id: c.id,
              code: c.code,
              name: c.name,
              plan: c.plan || null
            }))
          : [];
        const payload = {
          configured: true,
          footballTokenConfigured: true,
          connected: true,
          authHeader: 'X-Auth-Token',
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          configuredEnvVars: tokenMeta.configuredEnvVars,
          hasMultipleEnvVars: tokenMeta.hasMultipleEnvVars,
          hasStrayWhitespace: tokenMeta.hasStrayWhitespace,
          httpStatus: 200,
          competitionsCount: comps.length,
          accessibleCompetitions: comps,
          rateLimit: getRateLimitSnapshot(),
          message: `Connexion football-data.org v4 active et authentifiée (${comps.length} compétitions accessibles).`,
          serverTime: new Date().toISOString()
        };
        setCached(cacheKey, payload, CACHE_TTL_STATUS_MS);
        return payload;
      }

      const rawErr = await res.text();
      const authenticatedClient = res.headers?.get?.('x-authenticated-client') || null;
      const apiMessage = parseFootballDataErrorMessage(rawErr, res.status, res.headers?.get?.('content-type'));

      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const tokenRejected = isInvalidTokenErrorResponse(res.status, apiMessage);
        const multiVarHint = tokenMeta.hasMultipleEnvVars
          ? ` Attention : plusieurs variables sont définies (${tokenMeta.configuredEnvVars.join(', ')}) ; seule ${tokenMeta.envVarUsed} est lue en priorité — supprimez l'ancienne variable.`
          : '';
        return {
          configured: true,
          footballTokenConfigured: true,
          connected: false,
          authHeader: 'X-Auth-Token',
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          configuredEnvVars: tokenMeta.configuredEnvVars,
          hasMultipleEnvVars: tokenMeta.hasMultipleEnvVars,
          hasStrayWhitespace: tokenMeta.hasStrayWhitespace,
          httpStatus: res.status,
          error: tokenRejected ? 'INVALID_API_KEY' : res.status === 403 ? 'FORBIDDEN' : 'BAD_REQUEST',
          tokenDiagnostics: {
            readMode: 'live-process-env',
            envVarUsed: tokenMeta.envVarUsed,
            configuredEnvVars: tokenMeta.configuredEnvVars,
            hasMultipleEnvVars: tokenMeta.hasMultipleEnvVars,
            tokenLength: tokenMeta.length,
            rawLength: tokenMeta.rawLength,
            hasStrayWhitespace: tokenMeta.hasStrayWhitespace,
            looksLikeHex32: tokenMeta.looksLikeHex32,
            formatStatus: tokenMeta.formatStatus,
            hadQuotesOrPrefixCleaned: tokenMeta.cleaned,
            tokenFingerprint: tokenMeta.tokenFingerprint,
            authenticatedClient
          },
          rateLimit: getRateLimitSnapshot(),
          accessibleCompetitions: [],
          apiMessage,
          message: tokenRejected
            ? `Clé ${tokenMeta.envVarUsed || 'FOOTBALL_DATA_API_KEY'} rejetée par football-data.org (HTTP ${res.status})${apiMessage ? ` : ${apiMessage}` : ''}.${multiVarHint} Vérifiez sur football-data.org/client/login et remplacez la valeur dans Render → Environment (32 caractères hexadécimaux, sans guillemets ni espaces).`
            : `Clé ${tokenMeta.envVarUsed || 'FOOTBALL_DATA_API_KEY'} restreinte par football-data.org (HTTP ${res.status})${apiMessage ? ` : ${apiMessage}` : ''}.${multiVarHint}`,
          serverTime: new Date().toISOString()
        };
      } else if (res.status === 429) {
        const rl = getRateLimitSnapshot();
        const stale = getStaleCached(cacheKey);
        if (stale) {
          return {
            ...stale,
            rateLimited: true,
            retryAfterSeconds: rl.retryAfterSeconds || 60,
            retryAt: rl.retryAt,
            rateLimit: rl,
            staleWarning: `Statut réel en cache servi temporairement (HTTP 429 football-data.org, reprise dans ${rl.retryAfterSeconds || 60}s).`
          };
        }
        return {
          configured: true,
          footballTokenConfigured: true,
          connected: false,
          authHeader: 'X-Auth-Token',
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          httpStatus: 429,
          error: 'QUOTA_EXCEEDED',
          rateLimited: true,
          retryAfterSeconds: rl.retryAfterSeconds || 60,
          retryAt: rl.retryAt,
          rateLimit: rl,
          accessibleCompetitions: [],
          apiMessage,
          message: `Quota football-data.org dépassé (limite de 10 requêtes/minute). Réessayez dans ${rl.retryAfterSeconds || 60} seconde(s).`,
          serverTime: new Date().toISOString()
        };
      } else {
        return {
          configured: true,
          footballTokenConfigured: true,
          connected: false,
          authHeader: 'X-Auth-Token',
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          httpStatus: res.status,
          error: res.status >= 500 ? 'SERVER_ERROR' : `HTTP_${res.status}`,
          rateLimit: getRateLimitSnapshot(),
          accessibleCompetitions: [],
          apiMessage,
          message: `Réponse inattendue de football-data.org : HTTP ${res.status}${apiMessage ? ` (${apiMessage})` : ''}`,
          serverTime: new Date().toISOString()
        };
      }
    } catch (err: any) {
      return {
        configured: true,
        footballTokenConfigured: true,
        connected: false,
        authHeader: 'X-Auth-Token',
        envVarUsed: tokenMeta.envVarUsed,
        rateLimit: getRateLimitSnapshot(),
        accessibleCompetitions: [],
        error: 'NETWORK_ERROR',
        errorDetail: err.message,
        message: `Impossible de joindre football-data.org : ${err.message}`,
        serverTime: new Date().toISOString()
      };
    }
  });
}

/**
 * Diagnostic détaillé de l'intégration football-data.org v4 (droits, compétitions, et test optionnel d'équipes)
 */
export async function getFootballDiagnostic(options: { teamIds?: Array<string | number>; probeTeams?: boolean; bypassCache?: boolean } = {}) {
  const apiStatus = await checkApiStatus({ bypassCache: Boolean(options.bypassCache) });
  const todayStr = formatOuagadougouDate(new Date());

  const teamProbes: any[] = [];
  const requestedIds = options.teamIds && options.teamIds.length > 0
    ? options.teamIds
    : (options.probeTeams ? [5890, 102] : []);

  if (apiStatus.footballTokenConfigured && requestedIds.length > 0) {
    for (const tid of requestedIds.slice(0, 4)) {
      const probe = await fetchTeamLast5FinishedMatches(tid, { bypassCache: true });
      teamProbes.push({
        teamId: Number(tid),
        status: probe.status,
        httpStatus: probe.httpStatus || 200,
        error: probe.error || null,
        message: probe.message || null,
        matchesFound: Array.isArray(probe.matches) ? probe.matches.length : 0,
        endpointTested: `/v4/teams/${tid}/matches?status=FINISHED`
      });
    }
  }

  const tokenMeta = resolveFootballApiKeyMeta();
  return {
    status: apiStatus.connected ? 'OK' : 'ERROR',
    service: 'football-data.org v4',
    readMode: 'live-process-env',
    authHeader: 'X-Auth-Token',
    authenticatedClient: (apiStatus as any).authenticatedClient ?? null,
    envVarUsed: tokenMeta.envVarUsed || tokenMeta.rawEnvVarName,
    configuredEnvVars: tokenMeta.configuredEnvVars,
    hasMultipleEnvVars: tokenMeta.hasMultipleEnvVars,
    tokenPresent: apiStatus.footballTokenConfigured,
    tokenLength: tokenMeta.length,
    rawLength: tokenMeta.rawLength,
    hasStrayWhitespace: tokenMeta.hasStrayWhitespace,
    looksLikeHex32: tokenMeta.looksLikeHex32,
    formatStatus: tokenMeta.formatStatus,
    hadQuotesOrPrefixCleaned: tokenMeta.cleaned,
    tokenFingerprint: tokenMeta.tokenFingerprint,
    connected: apiStatus.connected,
    httpStatus: apiStatus.httpStatus || null,
    error: (apiStatus as any).error || null,
    apiMessage: (apiStatus as any).apiMessage || null,
    competitionsCount: apiStatus.competitionsCount || 0,
    accessibleCompetitions: apiStatus.accessibleCompetitions || [],
    date: todayStr,
    timezone: 'Africa/Ouagadougou',
    message: apiStatus.message,
    teamProbes,
    endpointsSupported: [
      '/api/status',
      '/api/health',
      '/api/matches',
      '/api/matches/upcoming',
      '/api/matches/history',
      '/api/football-diagnostic',
      '/api/analyses',
      '/api/analyses/:matchId'
    ]
  };
}

function isHtmlPayload(rawText?: string | null, contentType?: string | null): boolean {
  if (contentType && /text\/html|application\/xhtml/i.test(contentType)) {
    return true;
  }
  const trimmed = String(rawText || '').trim();
  if (!trimmed) return false;
  return /^<\s*(?:!doctype\b|html\b|head\b|body\b|title\b|h1\b|div\b|p\b|script\b)/i.test(trimmed);
}

function parseFootballDataErrorMessage(rawText: string, status: number, contentType?: string | null): string {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.message) return String(parsed.message);
  } catch {}
  if (isHtmlPayload(rawText, contentType)) {
    return `Réponse HTML inattendue reçue de football-data.org (HTTP ${status} — passerelle ou proxy temporairement indisponible).`;
  }
  if (status === 401) return 'Token FOOTBALL_DATA_API_KEY invalide ou non reconnu.';
  if (status === 403) return 'Accès refusé par football-data.org (droits du compte ou compétition hors forfait).';
  if (status === 404) return 'Ressource ou équipe introuvable sur football-data.org.';
  if (status === 429) return 'Quota de 10 requêtes/minute dépassé sur football-data.org.';
  return rawText ? rawText.trim().slice(0, 200) : `HTTP ${status}`;
}

export function isValidNumericId(id: string | number | undefined | null): boolean {
  if (id === undefined || id === null) return false;
  const trimmed = String(id).trim();
  return /^\d+$/.test(trimmed) && Number(trimmed) > 0;
}

async function safeParseJsonResponse(res: Response, contextLabel: string): Promise<{ ok: true; data: any } | { ok: false; error: string; httpStatus: number; message: string }> {
  const contentType = res.headers?.get?.('content-type') || null;
  const raw = await res.text();
  if (!raw || !raw.trim()) {
    return {
      ok: false,
      error: 'INCOMPLETE_API_RESPONSE',
      httpStatus: 502,
      message: `Réponse vide reçue de football-data.org sur ${contextLabel}.`
    };
  }
  if (isHtmlPayload(raw, contentType)) {
    return {
      ok: false,
      error: 'UPSTREAM_HTML_RESPONSE',
      httpStatus: 502,
      message: `Réponse HTML inattendue reçue de football-data.org sur ${contextLabel} (HTTP ${res.status}) au lieu de JSON.`
    };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      return {
        ok: false,
        error: 'INVALID_JSON_RESPONSE',
        httpStatus: 502,
        message: `Format JSON invalide reçu de football-data.org sur ${contextLabel}.`
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      error: 'INVALID_JSON_RESPONSE',
      httpStatus: 502,
      message: `Réponse JSON corrompue ou incomplète reçue de football-data.org sur ${contextLabel}.`
    };
  }
}

const OUAGA_DATE_FMT = (() => {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Ouagadougou',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit'
    });
  } catch {
    return null;
  }
})();

const OUAGA_TIME_FMT = (() => {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false
    });
  } catch {
    return null;
  }
})();

const FR_SHORT_DATE_FMT = (() => {
  try {
    return new Intl.DateTimeFormat('fr-FR', {
      timeZone: 'Africa/Ouagadougou',
      day: '2-digit',
      month: '2-digit'
    });
  } catch {
    return null;
  }
})();

export function formatOuagadougouDate(date: Date = new Date()): string {
  try {
    if (!OUAGA_DATE_FMT) return date.toISOString().split('T')[0];
    const parts = OUAGA_DATE_FMT.formatToParts(date);
    let y = '';
    let m = '';
    let d = '';
    for (let i = 0; i < parts.length; i++) {
      const p = parts[i];
      if (p.type === 'year') y = p.value;
      else if (p.type === 'month') m = p.value;
      else if (p.type === 'day') d = p.value;
    }
    if (y && m && d) return `${y}-${m}-${d}`;
    return OUAGA_DATE_FMT.format(date);
  } catch {
    return date.toISOString().split('T')[0];
  }
}

export function formatOuagadougouTime(date: Date = new Date()): string {
  try {
    if (!OUAGA_TIME_FMT) return date.toISOString().slice(11, 16);
    return OUAGA_TIME_FMT.format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}

function getMatchStatusRank(status?: string): number {
  const s = String(status || '').toUpperCase();
  if (s === 'IN_PLAY' || s === 'LIVE' || s === 'PAUSED' || s === 'HALFTIME') return 0;
  if (s === 'TIMED' || s === 'SCHEDULED') return 1;
  if (s === 'FINISHED') return 3;
  return 2;
}

export function normalizeAndDeduplicateMatches(rawMatches: any[]): any[] {
  if (!Array.isArray(rawMatches)) return [];
  const byId = new Map<number, any>();
  const idByFixtureKey = new Map<string, number>();

  for (const raw of rawMatches) {
    if (!raw || typeof raw !== 'object') continue;
    const numericId = Number(raw.id);
    if (!Number.isFinite(numericId) || numericId <= 0) continue;
    if (!raw.utcDate || Number.isNaN(new Date(raw.utcDate).getTime())) continue;
    const homeName = String(raw.homeTeam?.name || raw.homeTeam?.shortName || '').trim();
    const awayName = String(raw.awayTeam?.name || raw.awayTeam?.shortName || '').trim();
    if (!homeName || !awayName) continue;

    const formatted = formatMatchData(raw);
    const geoMeta = buildMatchGeoMeta(formatted);
    const enrichedFormatted = {
      ...formatted,
      continent: geoMeta.continent,
      country: geoMeta.country,
      area: formatted.area
        ? { ...formatted.area, code: formatted.area.code || geoMeta.areaCode || undefined }
        : { name: geoMeta.country, code: geoMeta.areaCode || undefined }
    };
    const fixtureKey = `${enrichedFormatted.ouagaDateKey}|${enrichedFormatted.kickoffTimeOuaga}|${homeName.toLowerCase()}|${awayName.toLowerCase()}`;
    const existingIdForFixture = idByFixtureKey.get(fixtureKey);

    if (existingIdForFixture !== undefined && existingIdForFixture !== numericId) {
      const existing = byId.get(existingIdForFixture);
      if (existing && getMatchStatusRank(existing.status) <= getMatchStatusRank(enrichedFormatted.status)) {
        continue;
      }
      byId.delete(existingIdForFixture);
    }

    byId.set(numericId, enrichedFormatted);
    idByFixtureKey.set(fixtureKey, numericId);
  }

  return Array.from(byId.values()).sort((a, b) => {
    const ra = getMatchStatusRank(a.status);
    const rb = getMatchStatusRank(b.status);
    if (ra !== rb) return ra - rb;
    const ta = new Date(a.utcDate).getTime();
    const tb = new Date(b.utcDate).getTime();
    if (ra === 3) return tb - ta;
    return ta - tb;
  });
}

function isRefreshRequested(options: any = {}): boolean {
  return (
    options?.bypassCache === true ||
    options?.bypassCache === 'true' ||
    options?.refresh === true ||
    options?.refresh === 'true' ||
    options?.refresh === '1'
  );
}

function addDaysToIsoDate(isoDate: string, deltaDays: number): string {
  const base = new Date(`${isoDate}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().split('T')[0];
}

function isValidIsoDate(val?: string | null): val is string {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
}

function diffDaysBetweenIsoDates(fromStr: string, toStr: string): number {
  const fromMs = new Date(`${fromStr}T00:00:00Z`).getTime();
  const toMs = new Date(`${toStr}T00:00:00Z`).getTime();
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1000));
}

async function fetchMatchesSingleWindow(
  dateFromStr: string,
  dateToStr: string,
  competitions?: string,
  statusFilter?: string,
  bypassCache = false
) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 503,
      error: 'API_KEY_MISSING',
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur. Veuillez configurer la variable dans Render.',
      matches: []
    };
  }

  const cacheTtl = statusFilter === 'FINISHED' ? CACHE_TTL_HISTORY_MS : CACHE_TTL_MATCHES_MS;
  const cacheKey = `matches_${dateFromStr}_${dateToStr}_${competitions || 'ALL'}_${statusFilter || 'ALL'}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, cacheTtl);
    if (cached) return cached;
  }

  const dedupeKey = bypassCache ? `${cacheKey}:refresh` : cacheKey;
  return runDeduplicated(dedupeKey, async () => {
    const params = new URLSearchParams({
      dateFrom: dateFromStr,
      dateTo: dateToStr
    });
    if (competitions) params.set('competitions', competitions);
    if (statusFilter) params.set('status', statusFilter);

    const url = `${FOOTBALL_DATA_BASE_URL}/matches?${params.toString()}`;
    const fetched = await scheduleFootballDataFetch(url, apiKey, '/matches');
    if (fetched.kind === 'rate_limited') {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds: fetched.retryAfterSeconds,
          retryAt: fetched.retryAt,
          staleWarning: `Matchs réels en cache servis temporairement (HTTP 429 évité — reprise dans ${fetched.retryAfterSeconds}s).`
        };
      }
      return {
        status: 'ERROR',
        success: false,
        error: 'RATE_LIMIT_EXCEEDED',
        httpStatus: 429,
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message,
        matches: []
      };
    }
    if (fetched.kind === 'network_error') {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: `Erreur de connexion à football-data.org : ${fetched.error.message}`,
        matches: []
      };
    }

    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, '/matches');
        if (!parsed.ok) {
          return {
            status: 'ERROR',
            success: false,
            httpStatus: parsed.httpStatus,
            error: parsed.error,
            message: parsed.message,
            matches: []
          };
        }
        const json = parsed.data;
        if (!Array.isArray(json.matches)) {
          return {
            status: 'ERROR',
            success: false,
            httpStatus: 502,
            error: 'INCOMPLETE_API_RESPONSE',
            message: 'Champ "matches" manquant ou invalide dans la réponse football-data.org (/matches).',
            matches: []
          };
        }
        const formattedMatches = normalizeAndDeduplicateMatches(json.matches);
        const todayIso = formatOuagadougouDate(new Date());
        const payload = {
          status: 'OK',
          success: true,
          provider: 'football-data.org v4',
          timezone: 'Africa/Ouagadougou',
          today: todayIso,
          date: dateFromStr,
          dateFrom: dateFromStr,
          dateTo: dateToStr,
          total: formattedMatches.length,
          matches: formattedMatches,
          lastUpdated: new Date().toISOString()
        };
        setCached(cacheKey, payload, cacheTtl);
        return { source: 'live', ...payload };
      }

      const errText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(errText, res.status, res.headers?.get?.('content-type'));

      if (res.status === 400) {
        const tokenRejected = isInvalidTokenErrorResponse(400, apiMessage);
        return {
          status: 'ERROR',
          success: false,
          error: tokenRejected ? 'INVALID_API_KEY' : 'BAD_REQUEST',
          httpStatus: 400,
          apiMessage,
          message: tokenRejected
            ? `Clé FOOTBALL_DATA_API_KEY invalide ou refusée par football-data.org (HTTP 400) : ${apiMessage}. Remplacez FOOTBALL_DATA_API_KEY dans Render → Environment (jeton 32 caractères sans guillemets ni espaces).`
            : `Paramètres de requête ou plage de dates refusés par football-data.org (HTTP 400) : ${apiMessage}`,
          matches: []
        };
      } else if (res.status === 401 || res.status === 403) {
        return {
          status: 'ERROR',
          success: false,
          error: res.status === 401 ? 'UNAUTHORIZED' : 'FORBIDDEN',
          httpStatus: res.status,
          apiMessage,
          message: `Clé FOOTBALL_DATA_API_KEY invalide ou non autorisée sur football-data.org (HTTP ${res.status}) : ${apiMessage}`,
          matches: []
        };
      } else if (res.status === 404) {
        return {
          status: 'ERROR',
          success: false,
          error: 'NOT_FOUND',
          httpStatus: 404,
          apiMessage,
          message: `Ressource introuvable sur football-data.org (HTTP 404) : ${apiMessage}`,
          matches: []
        };
      } else if (res.status === 429) {
        const rl = getRateLimitSnapshot();
        const waitSec = rl.retryAfterSeconds || 60;
        const stale = getStaleCached(cacheKey);
        if (stale) {
          return {
            ...stale,
            rateLimited: true,
            retryAfterSeconds: waitSec,
            retryAt: rl.retryAt,
            staleWarning: `Matchs réels en cache servis temporairement (HTTP 429 football-data.org — reprise dans ${waitSec}s).`
          };
        }
        return {
          status: 'ERROR',
          success: false,
          error: 'RATE_LIMIT_EXCEEDED',
          httpStatus: 429,
          retryAfterSeconds: waitSec,
          retryAt: rl.retryAt,
          apiMessage,
          message: `Quota de requêtes dépassé sur football-data.org (10 req/min). Réessayez dans ${waitSec} secondes.`,
          matches: []
        };
      } else {
        const stale = getStaleCached(cacheKey);
        if (stale && res.status >= 500) {
          return {
            ...stale,
            source: 'cache',
            staleWarning: `Matchs réels en cache servis temporairement (HTTP ${res.status} football-data.org).`
          };
        }
        return {
          status: 'ERROR',
          success: false,
          error: `HTTP_${res.status}`,
          httpStatus: res.status,
          apiMessage,
          message: `Erreur football-data.org : HTTP ${res.status} (${apiMessage})`,
          matches: []
        };
      }
    } catch (err: any) {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          source: 'cache',
          staleWarning: `Matchs réels en cache servis temporairement (reconnexion à football-data.org en cours : ${err?.message || 'réseau'}).`
        };
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: `Erreur de connexion à football-data.org : ${err.message}`,
        matches: []
      };
    }
  });
}

async function fetchMatchesWindow(
  dateFromStr: string,
  dateToStr: string,
  competitions?: string,
  statusFilter?: string,
  bypassCache = false
) {
  if (!isValidIsoDate(dateFromStr) || !isValidIsoDate(dateToStr)) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_DATE_RANGE',
      message: 'Format de date invalide. Utilisez YYYY-MM-DD pour dateFrom et dateTo.',
      matches: []
    };
  }

  let effectiveTo = dateToStr;
  const rawSpan = diffDaysBetweenIsoDates(dateFromStr, dateToStr);
  if (rawSpan < 0) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_DATE_RANGE',
      message: `Plage de dates invalide : dateTo (${dateToStr}) est antérieure à dateFrom (${dateFromStr}).`,
      matches: []
    };
  }

  // football-data.org v4 traite dateTo de façon exclusive sur /v4/matches :
  // si dateFrom === dateTo (requête sur un seul jour), on étend dateTo à J+1.
  if (rawSpan === 0) {
    effectiveTo = addDaysToIsoDate(dateFromStr, 1);
  }

  const effectiveSpan = diffDaysBetweenIsoDates(dateFromStr, effectiveTo);
  if (effectiveSpan > 35) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'DATE_RANGE_TOO_LARGE',
      message: 'Plage maximale autorisée : 35 jours.',
      matches: []
    };
  }

  // football-data.org v4 limite chaque appel /v4/matches à 10 jours max : découpage automatique si > 10 jours
  if (effectiveSpan <= 10) {
    return fetchMatchesSingleWindow(dateFromStr, effectiveTo, competitions, statusFilter, bypassCache);
  }

  const combined: any[] = [];
  const seen = new Set<number>();
  let cursor = dateFromStr;
  let lastSource = 'live';

  while (diffDaysBetweenIsoDates(cursor, effectiveTo) > 0) {
    const remaining = diffDaysBetweenIsoDates(cursor, effectiveTo);
    const chunkEnd = remaining > 9 ? addDaysToIsoDate(cursor, 9) : effectiveTo;
    const chunkRes = await fetchMatchesSingleWindow(cursor, chunkEnd, competitions, statusFilter, bypassCache);
    if (chunkRes.status === 'ERROR') {
      return chunkRes;
    }
    lastSource = chunkRes.source || lastSource;
    for (const m of chunkRes.matches || []) {
      if (m && m.id && !seen.has(m.id)) {
        seen.add(m.id);
        combined.push(m);
      }
    }
    cursor = chunkEnd;
  }

  const sortedCombined = normalizeAndDeduplicateMatches(combined);
  const todayIso = formatOuagadougouDate(new Date());

  return {
    status: 'OK',
    success: true,
    source: lastSource,
    provider: 'football-data.org v4',
    timezone: 'Africa/Ouagadougou',
    today: todayIso,
    date: dateFromStr,
    dateFrom: dateFromStr,
    dateTo: effectiveTo,
    total: sortedCombined.length,
    matches: sortedCombined,
    lastUpdated: new Date().toISOString()
  };
}

/**
 * Matchs du jour exacts (note: dateTo est exclusif sur football-data.org v4, donc today..tomorrow en heure Africa/Ouagadougou)
 */
export async function getRealMatches(options: any = {}) {
  const bypassCache = isRefreshRequested(options);
  const todayIso = formatOuagadougouDate(new Date());
  const rawDate = typeof options.date === 'string' ? options.date.trim() : '';
  const rawFrom = typeof options.dateFrom === 'string' ? options.dateFrom.trim() : '';
  const rawTo = typeof options.dateTo === 'string' ? options.dateTo.trim() : '';

  if (rawDate && !isValidIsoDate(rawDate)) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_DATE_RANGE',
      message: 'Format de date invalide. Utilisez YYYY-MM-DD pour date.',
      matches: []
    };
  }

  const dateFromStr = rawFrom || rawDate || todayIso;
  const isSingleDayRequest =
    Boolean(rawDate && !rawFrom && !rawTo) ||
    (!rawDate && !rawFrom && !rawTo) ||
    (Boolean(rawFrom) && (!rawTo || rawTo === rawFrom));

  const dateToStr = rawTo || (isSingleDayRequest ? dateFromStr : addDaysToIsoDate(dateFromStr, 1));

  if (!isValidIsoDate(dateFromStr) || !isValidIsoDate(dateToStr)) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_DATE_RANGE',
      message: 'Format de date invalide. Utilisez YYYY-MM-DD pour dateFrom et dateTo.',
      matches: []
    };
  }

  const offsetFromToday = diffDaysBetweenIsoDates(todayIso, dateFromStr);
  if (isSingleDayRequest && !options.competitions && !options.status && offsetFromToday >= 0 && offsetFromToday <= 9) {
    const futureIso = addDaysToIsoDate(todayIso, 10);
    const sharedRes: any = await fetchMatchesWindow(todayIso, futureIso, undefined, undefined, bypassCache);
    if (sharedRes?.status !== 'OK') return sharedRes;
    const allWindowMatches = sharedRes.matches || [];
    const dayOnly = normalizeAndDeduplicateMatches(
      allWindowMatches.filter((m: any) => {
        const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
        return dk === dateFromStr;
      })
    );
    const nextFutureDates = Array.from(
      new Set<string>(
        allWindowMatches
          .map((m: any) => String(m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '')))
          .filter((dk: string) => Boolean(dk) && dk > dateFromStr)
      )
    ).sort();
    const nextAvailableDate = nextFutureDates[0] || null;
    const nextAvailableCount = nextAvailableDate
      ? allWindowMatches.filter((m: any) => {
          const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
          return dk === nextAvailableDate;
        }).length
      : 0;
    return {
      ...sharedRes,
      status: 'OK',
      success: true,
      provider: 'football-data.org v4',
      timezone: 'Africa/Ouagadougou',
      today: todayIso,
      date: dateFromStr,
      dateFrom: dateFromStr,
      dateTo: dateFromStr,
      nextAvailableDate,
      nextAvailableCount,
      total: dayOnly.length,
      matches: dayOnly
    };
  }

  // Si dateTo est fourni explicitement pour une plage multi-jours, on l'inclut (YYYY-MM-DD inclusif en Africa/Ouagadougou)
  // en interrogeant dateTo + 1 côté football-data.org v4 (qui traite dateTo de façon exclusive).
  const isInclusiveRange = Boolean(rawTo && !isSingleDayRequest && dateToStr > dateFromStr);
  const upstreamTo = isInclusiveRange ? addDaysToIsoDate(dateToStr, 1) : dateToStr;
  const res: any = await fetchMatchesWindow(dateFromStr, upstreamTo, options.competitions, options.status, bypassCache);
  if (res?.status !== 'OK') return res;

  const exclusiveUpper = !isInclusiveRange && dateToStr > dateFromStr;
  const filteredMatches = isSingleDayRequest
    ? normalizeAndDeduplicateMatches(
        (res.matches || []).filter((m: any) => {
          const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
          return dk === dateFromStr;
        })
      )
    : normalizeAndDeduplicateMatches(
        (res.matches || []).filter((m: any) => {
          const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
          if (!dk) return false;
          if (isInclusiveRange) return dk >= dateFromStr && dk <= dateToStr;
          return exclusiveUpper ? (dk >= dateFromStr && dk < dateToStr) : dk === dateFromStr;
        })
      );

  return {
    ...res,
    timezone: 'Africa/Ouagadougou',
    today: todayIso,
    date: dateFromStr,
    dateFrom: dateFromStr,
    dateTo: isSingleDayRequest ? dateFromStr : dateToStr,
    total: filteredMatches.length,
    matches: filteredMatches
  };
}

/**
 * Matchs à venir et en direct sur les 10 prochains jours (/api/matches/upcoming — fenêtre max officielle football-data.org V4 en 1 seul appel)
 */
export async function getUpcomingMatches(options: any = {}) {
  const bypassCache = isRefreshRequested(options);
  const todayIso = formatOuagadougouDate(new Date());
  const parsedDays = Number(options.days);
  const spanDays = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 30 ? Math.floor(parsedDays) : 10;
  const futureIso = addDaysToIsoDate(todayIso, spanDays);
  const rawFrom = typeof options.dateFrom === 'string' ? options.dateFrom.trim() : '';
  const rawTo = typeof options.dateTo === 'string' ? options.dateTo.trim() : '';
  const dateFromStr = rawFrom || todayIso;
  const dateToStr = rawTo || (rawFrom ? addDaysToIsoDate(rawFrom, spanDays) : futureIso);
  if (!isValidIsoDate(dateFromStr) || !isValidIsoDate(dateToStr)) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_DATE_RANGE',
      message: 'Format de date invalide. Utilisez YYYY-MM-DD pour dateFrom et dateTo.',
      matches: []
    };
  }
  // Si dateTo est passé explicitement, la borne est inclusive en heure Africa/Ouagadougou
  // (on envoie dateTo + 1 à football-data.org v4 qui traite dateTo comme exclusif).
  const isInclusiveRange = Boolean(rawTo && dateToStr >= dateFromStr);
  const upstreamTo = isInclusiveRange ? addDaysToIsoDate(dateToStr, 1) : dateToStr;
  const res: any = await fetchMatchesWindow(dateFromStr, upstreamTo, options.competitions, options.status, bypassCache);
  if (res?.status !== 'OK') return res;
  const exclusiveBound = !isInclusiveRange && dateToStr > dateFromStr;
  const allInWindow = normalizeAndDeduplicateMatches(
    (res.matches || []).filter((m: any) => {
      const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
      if (!dk) return false;
      if (isInclusiveRange) return dk >= dateFromStr && dk <= dateToStr;
      return exclusiveBound ? (dk >= dateFromStr && dk < dateToStr) : dk === dateFromStr;
    })
  );

  // Décomptes mondiaux réels calculés avant filtrage continent/pays/compétition
  const continentMatchMap = new Map<WorldContinent, number>();
  const countryMap = new Map<string, { country: string; continent: WorldContinent; count: number }>();
  const compMap = new Map<string, { code: string; name: string; country: string; continent: WorldContinent; count: number }>();
  for (const m of allInWindow) {
    const geo = buildMatchGeoMeta(m);
    continentMatchMap.set(geo.continent, (continentMatchMap.get(geo.continent) || 0) + 1);
    const cExisting = countryMap.get(geo.country);
    if (cExisting) cExisting.count++;
    else countryMap.set(geo.country, { country: geo.country, continent: geo.continent, count: 1 });
    const code = String(m?.competition?.code || m?.competition?.name || 'AUTRE').trim();
    const name = String(m?.competition?.name || code).trim();
    const existing = compMap.get(code);
    if (existing) existing.count++;
    else compMap.set(code, { code, name, country: geo.country, continent: geo.continent, count: 1 });
  }

  // Filtrage optionnel par continent, pays, championnat (rétrocompatible : sans filtre, renvoie TOUS les vrais matchs)
  const filterContinent = typeof options.continent === 'string' ? options.continent.trim() : '';
  const filterCountry = typeof options.country === 'string' ? options.country.trim() : '';
  const filterCompetition =
    typeof options.competition === 'string'
      ? options.competition.trim()
      : typeof options.competitions === 'string'
      ? options.competitions.trim()
      : '';
  const hasGeoFilter = Boolean(filterContinent || filterCountry || filterCompetition);
  const cleaned = hasGeoFilter
    ? allInWindow.filter((m: any) =>
        matchesGeoFilter(m, {
          continent: filterContinent,
          country: filterCountry,
          competition: filterCompetition
        })
      )
    : allInWindow;

  const dateSet = new Set<string>();
  let todayCount = 0;
  for (const m of cleaned) {
    const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
    if (dk) dateSet.add(dk);
    if (dk === todayIso) todayCount++;
  }
  const sortedDates = Array.from(dateSet).sort();
  const nextAvailableDate = sortedDates.find((dk) => dk > todayIso) || sortedDates[0] || null;
  const nextAvailableCount = nextAvailableDate
    ? cleaned.filter((m: any) => {
        const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
        return dk === nextAvailableDate;
      }).length
    : 0;
  const competitionsBreakdown = Array.from(compMap.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  const countriesBreakdown = Array.from(countryMap.values()).sort((a, b) => b.count - a.count || a.country.localeCompare(b.country));
  const continentsBreakdown = WORLD_CONTINENTS.map((continent) => ({
    continent,
    count: continentMatchMap.get(continent) || 0
  }));

  // Pagination optionnelle (rétrocompatible : sans page/limit, renvoie tous les matchs réels)
  const hasPageParam = options.page !== undefined && options.page !== '';
  const hasLimitParam = options.limit !== undefined && options.limit !== '';
  let pageMatches = cleaned;
  let pagination: { page: number; limit: number; total: number; totalPages: number; hasMore: boolean } | undefined;
  if (hasPageParam || hasLimitParam) {
    const reqLimit = Number(options.limit);
    const limit = Number.isFinite(reqLimit) && reqLimit >= 1 && reqLimit <= 250 ? Math.floor(reqLimit) : 50;
    const reqPage = Number(options.page);
    const page = Number.isFinite(reqPage) && reqPage >= 1 ? Math.floor(reqPage) : 1;
    const start = (page - 1) * limit;
    pageMatches = cleaned.slice(start, start + limit);
    const totalPages = Math.max(1, Math.ceil(cleaned.length / limit));
    pagination = { page, limit, total: cleaned.length, totalPages, hasMore: page < totalPages };
  }

  return {
    ...res,
    timezone: 'Africa/Ouagadougou',
    today: todayIso,
    todayCount,
    nextAvailableDate,
    nextAvailableCount,
    date: dateFromStr,
    dateFrom: dateFromStr,
    dateTo: dateToStr,
    windowDays: spanDays,
    competitionsCount: competitionsBreakdown.length,
    competitionsBreakdown,
    countriesBreakdown,
    continentsBreakdown,
    filtersApplied: {
      continent: filterContinent || 'ALL',
      country: filterCountry || 'ALL',
      competition: filterCompetition || 'ALL'
    },
    totalUnfiltered: allInWindow.length,
    africanCompetitionsNote:
      (continentMatchMap.get('Afrique') || 0) > 0
        ? `${continentMatchMap.get('Afrique')} match(s) africain(s) officiel(s) inclus dans ce flux.`
        : 'Aucune compétition africaine accessible dans le plan football-data.org V4 actuel (Europe, Amérique du Sud et International uniquement selon la clé serveur). Aucun match fictif n’est affiché.',
    ...(pagination ? { pagination } : {}),
    total: cleaned.length,
    matches: pageMatches
  };
}

/**
 * Historique réel des matchs terminés sur les 14 derniers jours (/api/matches/history)
 * Utilise deux fenêtres compatibles avec la limite de 10 jours de football-data.org v4 (dateTo exclusif = demain).
 */
export async function getHistoryMatches(options: any = {}) {
  const bypassCache = isRefreshRequested(options);
  const todayIso = formatOuagadougouDate(new Date());
  const tomorrowIso = addDaysToIsoDate(todayIso, 1);
  const rawFrom = typeof options.dateFrom === 'string' ? options.dateFrom.trim() : '';
  const rawTo = typeof options.dateTo === 'string' ? options.dateTo.trim() : '';

  if (rawFrom || rawTo) {
    const reqFrom = rawFrom || addDaysToIsoDate(todayIso, -7);
    const reqTo = rawTo || tomorrowIso;
    const customRes: any = await fetchMatchesWindow(reqFrom, reqTo, options.competitions, 'FINISHED', bypassCache);
    if (customRes?.status !== 'OK') return customRes;
    const cleanedCustom = normalizeAndDeduplicateMatches(customRes.matches || []);
    return {
      ...customRes,
      timezone: 'Africa/Ouagadougou',
      today: todayIso,
      total: cleanedCustom.length,
      matches: cleanedCustom
    };
  }

  const midIso = addDaysToIsoDate(todayIso, -7);
  const oldestIso = addDaysToIsoDate(todayIso, -14);

  const cacheKey = `history_14d_${oldestIso}_${tomorrowIso}_${options.competitions || 'ALL'}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_HISTORY_MS);
    if (cached) return cached;
  }

  return runDeduplicated(cacheKey, async () => {
    const recentRes = await fetchMatchesWindow(midIso, tomorrowIso, options.competitions, 'FINISHED', bypassCache);
    if (recentRes.status === 'ERROR') {
      if (recentRes.httpStatus === 429 || recentRes.error === 'RATE_LIMIT_EXCEEDED') {
        const staleHist = getStaleCached(cacheKey);
        if (staleHist) {
          return {
            ...staleHist,
            rateLimited: true,
            retryAfterSeconds: recentRes.retryAfterSeconds,
            retryAt: recentRes.retryAt,
            staleWarning: `Historique réel en cache servi temporairement (HTTP 429 — reprise dans ${recentRes.retryAfterSeconds || 60}s).`
          };
        }
      }
      return recentRes;
    }

    const rawCombined = [...(recentRes.matches || [])];
    const olderRes = await fetchMatchesWindow(oldestIso, midIso, options.competitions, 'FINISHED', bypassCache);
    if (olderRes.status === 'OK' && Array.isArray(olderRes.matches)) {
      rawCombined.push(...olderRes.matches);
    }

    const combined = normalizeAndDeduplicateMatches(
      rawCombined.filter((m: any) => {
        const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
        return dk >= oldestIso && dk <= todayIso;
      })
    ).sort((a: any, b: any) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());

    const payload = {
      status: 'OK',
      success: true,
      provider: 'football-data.org v4',
      timezone: 'Africa/Ouagadougou',
      today: todayIso,
      dateFrom: oldestIso,
      dateTo: todayIso,
      total: combined.length,
      matches: combined,
      lastUpdated: new Date().toISOString()
    };
    setCached(cacheKey, payload, CACHE_TTL_HISTORY_MS);
    return { source: 'live', ...payload };
  });
}

/**
 * Récupère tous les matchs terminés d'une compétition officielle (/v4/competitions/{code}/matches?status=FINISHED)
 * Un seul appel API met en cache toute la saison de la ligue pendant 10 minutes.
 */
export async function fetchCompetitionFinishedMatches(
  competitionCode?: string | number,
  options: { bypassCache?: boolean } = {}
) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 'ERROR',
      httpStatus: 503,
      error: 'API_KEY_MISSING',
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur.',
      matches: [] as any[]
    };
  }
  if (!competitionCode) {
    return {
      status: 'ERROR',
      httpStatus: 400,
      error: 'MISSING_COMPETITION',
      message: 'Code compétition manquant.',
      matches: [] as any[]
    };
  }

  const bypassCache = isRefreshRequested(options);
  const cacheKey = `comp_finished_${competitionCode}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_COMP_MS);
    if (cached) return cached;
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/competitions/${encodeURIComponent(String(competitionCode))}/matches?status=FINISHED`;
    const fetched = await scheduleFootballDataFetch(url, apiKey, `/competitions/${competitionCode}/matches`);
    if (fetched.kind === 'rate_limited') {
      return {
        status: 'ERROR',
        httpStatus: 429,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message,
        matches: [] as any[]
      };
    }
    if (fetched.kind === 'network_error') {
      return {
        status: 'ERROR',
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: `Erreur réseau sur /competitions/${competitionCode}/matches : ${fetched.error.message}`,
        matches: [] as any[]
      };
    }

    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, `/competitions/${competitionCode}/matches`);
        if (!parsed.ok) {
          return {
            status: 'ERROR',
            httpStatus: parsed.httpStatus,
            error: parsed.error,
            message: parsed.message,
            matches: [] as any[]
          };
        }
        const json = parsed.data;
        if (!Array.isArray(json.matches)) {
          return {
            status: 'ERROR',
            httpStatus: 502,
            error: 'INCOMPLETE_API_RESPONSE',
            message: `Champ "matches" manquant dans la réponse /competitions/${competitionCode}/matches.`,
            matches: [] as any[]
          };
        }
        const nowMs = Date.now();
        const formatted = json.matches
          .filter((m: any) =>
            m &&
            m.status === 'FINISHED' &&
            m.score?.fullTime?.home !== null && m.score?.fullTime?.home !== undefined &&
            m.score?.fullTime?.away !== null && m.score?.fullTime?.away !== undefined &&
            new Date(m.utcDate).getTime() <= nowMs
          )
          .map((m: any) => formatMatchData(m))
          .sort((a: any, b: any) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());

        const payload = {
          status: 'OK',
          httpStatus: 200,
          competition: competitionCode,
          total: formatted.length,
          matches: formatted
        };
        setCached(cacheKey, payload, CACHE_TTL_COMP_MS);
        return { ...payload, source: 'live' };
      }

      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.('content-type'));
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const tokenRejectedComp = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        status: 'ERROR',
        httpStatus: res.status,
        error: tokenRejectedComp ? 'INVALID_API_KEY' : res.status === 403 ? 'FORBIDDEN' : res.status === 404 ? 'COMPETITION_NOT_FOUND' : res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : `HTTP_${res.status}`,
        retryAfterSeconds: rl ? (rl.retryAfterSeconds || 60) : undefined,
        retryAt: rl?.retryAt ?? undefined,
        message: tokenRejectedComp
          ? `Clé FOOTBALL_DATA_API_KEY invalide ou refusée par football-data.org (HTTP ${res.status}) : ${apiMessage}`
          : `Erreur football-data.org sur /competitions/${competitionCode}/matches (HTTP ${res.status}) : ${apiMessage}`,
        apiMessage,
        matches: [] as any[]
      };
    } catch (err: any) {
      return {
        status: 'ERROR',
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: `Erreur réseau sur /competitions/${competitionCode}/matches : ${err.message}`,
        matches: [] as any[]
      };
    }
  });
}

/**
 * Récupère les 5 derniers matchs terminés officiels d'une équipe via /v4/teams/{id}/matches
 * IMPORTANT : ne pas tronquer avec limit=5 côté API (football-data.org v4 trie souvent par ordre chronologique croissant),
 * donc on récupère les matchs FINISHED (limit=100), on trie du plus récent au plus ancien et on prend les 5 derniers.
 * Les erreurs HTTP 401/403/404/429/502 ne sont JAMAIS transformées en succès vide.
 */
export async function fetchTeamLast5FinishedMatches(
  teamId: number | string,
  options: { bypassCache?: boolean } = {}
) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 'ERROR',
      httpStatus: 503,
      matches: [] as any[],
      error: 'API_KEY_MISSING',
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur Render.'
    };
  }
  if (!isValidNumericId(teamId)) {
    return {
      status: 'ERROR',
      httpStatus: 400,
      matches: [] as any[],
      error: 'INVALID_TEAM_ID',
      message: `Identifiant équipe football-data.org invalide ou manquant (${String(teamId || '')}).`
    };
  }

  const bypassCache = isRefreshRequested(options);
  const numericTeamId = Number(teamId);
  const cacheKey = `team_last5_v3_${numericTeamId}`;
  const negCacheKey = `team_neg_v1_${numericTeamId}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_TEAM_LAST5_MS);
    if (cached) return cached;
  }

  // Cache négatif court par équipe : empêche de marteler /teams/62/matches pendant un 429/403/404
  const negCached = getCached(negCacheKey, 60 * 1000);
  if (negCached) {
    const stale = getStaleCached(cacheKey, MAX_STALE_FALLBACK_MS);
    if (stale) {
      const rlSnap = getRateLimitSnapshot();
      const waitSec = Math.max(
        rlSnap.retryAfterSeconds || 0,
        negCached.cooldownUntilMs ? Math.max(1, Math.ceil((negCached.cooldownUntilMs - Date.now()) / 1000)) : 0
      );
      return {
        ...stale,
        rateLimited: negCached.error === 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: waitSec || undefined,
        retryAt: waitSec > 0 ? new Date(Date.now() + waitSec * 1000).toISOString() : undefined,
        cooldownUntilMs: waitSec > 0 ? Date.now() + waitSec * 1000 : undefined,
        staleWarning: negCached.message
      };
    }
    if (negCached.error === 'RATE_LIMIT_EXCEEDED' || !bypassCache) {
      const rlSnap = getRateLimitSnapshot();
      const remSec = negCached.cooldownUntilMs
        ? Math.max(1, Math.ceil((negCached.cooldownUntilMs - Date.now()) / 1000))
        : (rlSnap.retryAfterSeconds || 0);
      return {
        ...negCached,
        retryAfterSeconds: negCached.error === 'RATE_LIMIT_EXCEEDED' ? Math.max(1, remSec) : negCached.retryAfterSeconds,
        retryAt: negCached.error === 'RATE_LIMIT_EXCEEDED' ? new Date(Date.now() + Math.max(1, remSec) * 1000).toISOString() : negCached.retryAt,
        source: 'cooldown_cache'
      };
    }
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/teams/${numericTeamId}/matches?status=FINISHED&limit=500`;
    const fetched = await scheduleFootballDataFetch(url, apiKey, `/teams/${numericTeamId}/matches`);
    if (fetched.kind === 'rate_limited') {
      const negPayload = {
        status: 'ERROR',
        httpStatus: 429,
        teamId: numericTeamId,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        cooldownUntilMs: fetched.cooldownUntilMs,
        message: fetched.message,
        matches: [] as any[]
      };
      setCached(negCacheKey, negPayload, Math.min(120, Math.max(5, fetched.retryAfterSeconds)) * 1000);
      const stale = getStaleCached(cacheKey, MAX_STALE_FALLBACK_MS);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds: fetched.retryAfterSeconds,
          retryAt: fetched.retryAt,
          cooldownUntilMs: fetched.cooldownUntilMs,
          staleWarning: fetched.message
        };
      }
      return negPayload;
    }
    if (fetched.kind === 'network_error') {
      const stale = getStaleCached(cacheKey, MAX_STALE_FALLBACK_MS);
      if (stale) {
        return {
          ...stale,
          staleWarning: `Erreur réseau pour l'équipe #${numericTeamId} : ${fetched.error.message}`
        };
      }
      return {
        status: 'ERROR',
        httpStatus: 503,
        teamId: numericTeamId,
        error: 'NETWORK_ERROR',
        message: `Erreur réseau pour l'équipe #${numericTeamId} : ${fetched.error.message}`,
        matches: [] as any[]
      };
    }

    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, `/teams/${numericTeamId}/matches`);
        if (!parsed.ok) {
          return {
            status: 'ERROR',
            httpStatus: parsed.httpStatus,
            teamId: numericTeamId,
            error: parsed.error,
            message: parsed.message,
            matches: [] as any[]
          };
        }
        const json = parsed.data;
        if (!Array.isArray(json.matches)) {
          return {
            status: 'ERROR',
            httpStatus: 502,
            teamId: numericTeamId,
            error: 'INCOMPLETE_API_RESPONSE',
            message: `Réponse incomplète de football-data.org pour l'équipe #${numericTeamId} (champ matches manquant).`,
            matches: [] as any[]
          };
        }

        const nowMs = Date.now();
        const seenMatchIds = new Set<number>();
        const formatted = json.matches
          .filter((m: any) => {
            if (!m || m.status !== 'FINISHED') return false;
            const ts = m.utcDate ? new Date(m.utcDate).getTime() : NaN;
            if (!Number.isFinite(ts) || ts > nowMs) return false;

            const ftHome = m.score?.fullTime?.home;
            const ftAway = m.score?.fullTime?.away;
            if (ftHome === null || ftHome === undefined || ftAway === null || ftAway === undefined) return false;
            const hGoals = Number(ftHome);
            const aGoals = Number(ftAway);
            if (!Number.isInteger(hGoals) || hGoals < 0 || !Number.isInteger(aGoals) || aGoals < 0) return false;

            const hId = Number(m.homeTeam?.id);
            const aId = Number(m.awayTeam?.id);
            if (!Number.isFinite(hId) || !Number.isFinite(aId) || hId <= 0 || aId <= 0 || hId === aId) return false;
            // Vérification stricte d'appartenance à l'équipe demandée
            if ((hId === numericTeamId) === (aId === numericTeamId)) return false;

            const mid = Number(m.id);
            if (Number.isFinite(mid) && mid > 0) {
              if (seenMatchIds.has(mid)) return false;
              seenMatchIds.add(mid);
            }
            return true;
          })
          .map((m: any) => formatMatchData(m))
          .sort((a: any, b: any) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
          .slice(0, 10);

        const payload = {
          status: 'OK',
          httpStatus: 200,
          teamId: numericTeamId,
          totalReturnedByApi: json.matches.length,
          verifiedFinishedCount: formatted.length,
          matches: formatted
        };
        setCached(cacheKey, payload, CACHE_TTL_TEAM_LAST5_MS);
        return { ...payload, source: 'live' };
      }

      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.('content-type'));
      const tokenRejectedTeam = isInvalidTokenErrorResponse(res.status, apiMessage);
      const errorCode =
        tokenRejectedTeam ? (res.status === 401 ? 'UNAUTHORIZED' : 'INVALID_API_KEY') :
        res.status === 403 ? 'FORBIDDEN' :
        res.status === 404 ? 'TEAM_NOT_FOUND' :
        res.status === 429 ? 'RATE_LIMIT_EXCEEDED' :
        `HTTP_${res.status}`;
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const waitSec = rl ? (rl.retryAfterSeconds || 60) : undefined;
      const untilMs = waitSec ? Date.now() + waitSec * 1000 : undefined;

      const errPayload = {
        status: 'ERROR',
        httpStatus: res.status,
        teamId: numericTeamId,
        error: errorCode,
        retryAfterSeconds: waitSec,
        retryAt: untilMs ? new Date(untilMs).toISOString() : undefined,
        cooldownUntilMs: untilMs,
        apiMessage,
        message: `Erreur football-data.org pour l'équipe #${numericTeamId} (HTTP ${res.status}) : ${apiMessage}`,
        matches: [] as any[]
      };

      if (res.status === 429) {
        setCached(negCacheKey, errPayload, Math.min(120, Math.max(5, waitSec || 60)) * 1000);
        const stale = getStaleCached(cacheKey, MAX_STALE_FALLBACK_MS);
        if (stale) {
          return {
            ...stale,
            rateLimited: true,
            retryAfterSeconds: waitSec,
            retryAt: errPayload.retryAt,
            cooldownUntilMs: untilMs,
            staleWarning: errPayload.message
          };
        }
      } else if (res.status === 403 || res.status === 404) {
        setCached(negCacheKey, errPayload, 5 * 60 * 1000);
      }

      return errPayload;
    } catch (err: any) {
      return {
        status: 'ERROR',
        httpStatus: 503,
        teamId: numericTeamId,
        error: 'NETWORK_ERROR',
        message: `Erreur réseau pour l'équipe #${numericTeamId} : ${err.message}`,
        matches: [] as any[]
      };
    }
  });
}

/**
 * Récupère un match spécifique par son ID (/v4/matches/{id})
 */
export async function getMatchById(matchId: string | number, options: { bypassCache?: boolean } = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 'ERROR',
      httpStatus: 503,
      error: 'API_KEY_MISSING',
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur.'
    };
  }
  if (!isValidNumericId(matchId)) {
    return {
      status: 'ERROR',
      httpStatus: 400,
      error: 'INVALID_MATCH_ID',
      message: `Identifiant match invalide (${String(matchId || '')}). Un entier positif est requis.`
    };
  }

  const bypassCache = isRefreshRequested(options);
  const numericMatchId = Number(matchId);
  const cacheKey = `match_detail_${numericMatchId}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_HISTORY_MS);
    if (cached) return cached;
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const fetched = await scheduleFootballDataFetch(`${FOOTBALL_DATA_BASE_URL}/matches/${numericMatchId}`, apiKey, `/matches/${numericMatchId}`);
    if (fetched.kind === 'rate_limited') {
      return {
        status: 'ERROR',
        httpStatus: 429,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message
      };
    }
    if (fetched.kind === 'network_error') {
      return {
        status: 'ERROR',
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: `Erreur réseau football-data.org : ${fetched.error.message}`
      };
    }

    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, `/matches/${numericMatchId}`);
        if (!parsed.ok) {
          return {
            status: 'ERROR',
            httpStatus: parsed.httpStatus,
            error: parsed.error,
            message: parsed.message
          };
        }
        const data = parsed.data;
        const rawMatch = data.match || data;
        if (!rawMatch || !rawMatch.id || !rawMatch.homeTeam || !rawMatch.awayTeam) {
          return {
            status: 'ERROR',
            httpStatus: 502,
            error: 'INCOMPLETE_MATCH_DATA',
            message: `Réponse incomplète de football-data.org pour le match #${numericMatchId} (données équipes manquantes).`
          };
        }
        const formatted = formatMatchData(rawMatch);
        const payload = { status: 'OK', httpStatus: 200, success: true, match: formatted };
        setCached(cacheKey, payload, CACHE_TTL_HISTORY_MS);
        return payload;
      }

      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.('content-type'));
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const tokenRejectedMatch = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        status: 'ERROR',
        httpStatus: res.status,
        error: tokenRejectedMatch ? (res.status === 401 ? 'UNAUTHORIZED' : 'INVALID_API_KEY') : res.status === 403 ? 'FORBIDDEN' : res.status === 404 ? 'MATCH_NOT_FOUND' : res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : `HTTP_${res.status}`,
        retryAfterSeconds: rl ? (rl.retryAfterSeconds || 60) : undefined,
        retryAt: rl?.retryAt ?? undefined,
        apiMessage,
        message: tokenRejectedMatch
          ? `Clé FOOTBALL_DATA_API_KEY invalide ou refusée par football-data.org (HTTP ${res.status}) : ${apiMessage}`
          : `Impossible de charger le match #${numericMatchId} sur football-data.org (HTTP ${res.status}) : ${apiMessage}`
      };
    } catch (err: any) {
      return {
        status: 'ERROR',
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: `Erreur réseau football-data.org : ${err.message}`
      };
    }
  });
}

/**
 * Récupère le détail et l'historique direct (Head2Head) d'un match
 */
export async function getMatchHeadToHead(matchId: string) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { status: 'ERROR', httpStatus: 503, success: false, error: 'API_KEY_MISSING' };
  }

  const cacheKey = `h2h_${matchId}`;
  const cached = getCached(cacheKey, CACHE_TTL_HISTORY_MS);
  if (cached) return cached;

  return runDeduplicated(cacheKey, async () => {
    const fetched = await scheduleFootballDataFetch(
      `${FOOTBALL_DATA_BASE_URL}/matches/${encodeURIComponent(String(matchId))}/head2head?limit=10`,
      apiKey,
      `/matches/${matchId}/head2head`
    );
    if (fetched.kind === 'rate_limited') {
      return {
        status: 'ERROR',
        httpStatus: 429,
        success: false,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message
      };
    }
    if (fetched.kind === 'network_error') {
      return { status: 'ERROR', httpStatus: 503, success: false, error: fetched.error.message };
    }

    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsedH2H = await safeParseJsonResponse(res, `/matches/${matchId}/head2head`);
        if (!parsedH2H.ok) {
          return {
            status: 'ERROR',
            httpStatus: parsedH2H.httpStatus,
            success: false,
            error: parsedH2H.error,
            message: parsedH2H.message
          };
        }
        const data: any = parsedH2H.data;
        const payload = {
          status: 'OK',
          success: true,
          head2head: data.head2head || null,
          aggregates: data.aggregates || null
        };
        setCached(cacheKey, payload, CACHE_TTL_HISTORY_MS);
        return payload;
      }
      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.('content-type'));
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const tokenRejectedH2H = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        status: 'ERROR',
        httpStatus: res.status,
        success: false,
        error: tokenRejectedH2H ? (res.status === 401 ? 'UNAUTHORIZED' : 'INVALID_API_KEY') : res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : `HTTP_${res.status}`,
        retryAfterSeconds: rl ? (rl.retryAfterSeconds || 60) : undefined,
        retryAt: rl?.retryAt ?? undefined,
        apiMessage,
        message: tokenRejectedH2H
          ? `Clé FOOTBALL_DATA_API_KEY invalide ou refusée par football-data.org (HTTP ${res.status}) : ${apiMessage}. Remplacez FOOTBALL_DATA_API_KEY dans Render → Environment.`
          : apiMessage
      };
    } catch (err: any) {
      return { status: 'ERROR', httpStatus: 503, success: false, error: err.message };
    }
  });
}

/**
 * Analyse approfondie d'un match sélectionné : récupère les 5 derniers matchs terminés
 * de chaque équipe via /v4/teams/{id}/matches (avec repli /v4/competitions/{code}/matches en cas de 403/429)
 * et applique le modèle statistique de Poisson.
 * Cache serveur 10 min + déduplication des appels simultanés identiques.
 * NE TRANSFORME JAMAIS une erreur HTTP 401/403/404/429 en "0 match terminé".
 */
export async function analyzeMatchById(matchId: string | number, options: { bypassCache?: boolean; refresh?: boolean | string } = {}) {
  const bypassCache = isRefreshRequested(options);
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 'ERROR',
      success: false,
      error: 'API_KEY_MISSING',
      httpStatus: 503,
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur Render.'
    };
  }

  if (!isValidNumericId(matchId)) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_MATCH_ID',
      message: `Identifiant de match invalide (${String(matchId || '')}). Un identifiant numérique positif est requis.`
    };
  }

  const normalizedMatchId = String(Number(matchId));
  const analysisCacheKey = `analysis_match_${normalizedMatchId}`;
  if (!bypassCache) {
    const cachedAnalysis = getCached(analysisCacheKey, CACHE_TTL_ANALYSIS_MS);
    if (cachedAnalysis) {
      return {
        ...cachedAnalysis,
        rateLimit: getRateLimitSnapshot()
      };
    }
  }

  return runDeduplicated(bypassCache ? `${analysisCacheKey}:refresh` : analysisCacheKey, async () => {
    // Chercher d'abord le match dans le cache local ou les matchs à venir avant /matches/:id
    let targetMatch: any = null;
    const upcomingRes = await getUpcomingMatches({ bypassCache });
    if (upcomingRes.status === 'OK' && Array.isArray(upcomingRes.matches)) {
      targetMatch = upcomingRes.matches.find((m: any) => String(m.id) === normalizedMatchId);
    } else if (upcomingRes.status === 'ERROR' && (upcomingRes.httpStatus === 401 || upcomingRes.httpStatus === 403 || upcomingRes.error === 'INVALID_API_KEY')) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: upcomingRes.httpStatus,
        error: upcomingRes.error,
        message: upcomingRes.message
      };
    }

    if (!targetMatch) {
      const detailRes = await getMatchById(normalizedMatchId, { bypassCache });
      if (detailRes.status !== 'OK' || !detailRes.match) {
        return {
          status: 'ERROR',
          success: false,
          httpStatus: detailRes.httpStatus || 404,
          error: detailRes.error || 'MATCH_NOT_FOUND',
          retryAfterSeconds: detailRes.retryAfterSeconds,
          retryAt: detailRes.retryAt,
          message: detailRes.message || `Match #${normalizedMatchId} introuvable sur football-data.org.`
        };
      }
      targetMatch = detailRes.match;
    }

    const homeId = targetMatch.homeTeam?.id;
    const awayId = targetMatch.awayTeam?.id;
    const compCode = targetMatch.competition?.code;

    // Si les équipes ne sont pas encore assignées (ex: phase éliminatoire TBD), ne rien inventer et ne pas appeler /teams/null
    if (!isValidNumericId(homeId) || !isValidNumericId(awayId)) {
      const emptyAnalysis = generateStatisticalAnalysis(targetMatch, []);
      return {
        status: 'OK',
        success: true,
        match: targetMatch,
        analysis: {
          ...emptyAnalysis,
          insufficientData: true,
          reason: `Données insuffisantes pour cette analyse : identifiant officiel d'équipe manquant sur football-data.org (Domicile ID: ${homeId ?? 'TBD'}, Extérieur ID: ${awayId ?? 'TBD'}). Aucune statistique calculée.`
        },
        diagnostics: {
          homeTeam: { id: homeId ?? null, name: targetMatch.homeTeam?.name || null, matchesFetched: 0 },
          awayTeam: { id: awayId ?? null, name: targetMatch.awayTeam?.name || null, matchesFetched: 0 }
        }
      };
    }

    // Optimisation quota 429 : si l'historique officiel de la compétition est déjà en cache avec >= 5 matchs terminés
    // pour chaque équipe, éviter de consommer 2 appels /teams/{id}/matches inutiles !
    const cachedCompPool = compCode
      ? (getCached(`comp_finished_${compCode}`, CACHE_TTL_COMP_MS) ||
         getStaleCached(`comp_finished_${compCode}`, MAX_STALE_FALLBACK_MS))
      : null;
    const compPoolMatches: any[] = cachedCompPool?.status === 'OK' && Array.isArray(cachedCompPool.matches)
      ? cachedCompPool.matches
      : [];
    const pickTeamFromPool = (tid: number | string) =>
      compPoolMatches
        .filter((m: any) =>
          m?.status === 'FINISHED' &&
          (Number(m.homeTeam?.id) === Number(tid) || Number(m.awayTeam?.id) === Number(tid))
        )
        .sort((a: any, b: any) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());

    const homeFromComp = !bypassCache ? pickTeamFromPool(homeId) : [];
    const awayFromComp = !bypassCache ? pickTeamFromPool(awayId) : [];
    const homeHasFreshCached = !bypassCache && homeFromComp.length >= 5 && !cachedCompPool?.staleCache;
    const awayHasFreshCached = !bypassCache && awayFromComp.length >= 5 && !cachedCompPool?.staleCache;

    // Appel séquentiel/caché vers /v4/teams/{id}/matches uniquement si la compétition en cache ne couvre pas déjà >= 5 matchs réels
    const homeLast5 = homeHasFreshCached
      ? {
          status: 'OK',
          httpStatus: 200,
          teamId: Number(homeId),
          source: 'competition_cache',
          matches: homeFromComp.slice(0, 10)
        }
      : await fetchTeamLast5FinishedMatches(homeId, { bypassCache });
    if (homeLast5.httpStatus === 401 || homeLast5.error === 'INVALID_API_KEY') {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: homeLast5.httpStatus || 400,
        error: homeLast5.error,
        message: homeLast5.message
      };
    }

    const awayLast5 = awayHasFreshCached
      ? {
          status: 'OK',
          httpStatus: 200,
          teamId: Number(awayId),
          source: 'competition_cache',
          matches: awayFromComp.slice(0, 10)
        }
      : await fetchTeamLast5FinishedMatches(awayId, { bypassCache });
    if (awayLast5.httpStatus === 401 || awayLast5.error === 'INVALID_API_KEY') {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: awayLast5.httpStatus || 400,
        error: awayLast5.error,
        message: awayLast5.message
      };
    }

    const combinedFinished: any[] = [];
    const seenIds = new Set<number>();
    const addMatches = (list: any[]) => {
      for (const m of list || []) {
        if (m && m.id && !seenIds.has(m.id)) {
          seenIds.add(m.id);
          combinedFinished.push(m);
        }
      }
    };

    addMatches(homeLast5.matches || []);
    addMatches(awayLast5.matches || []);
    if (compPoolMatches.length > 0 && (homeLast5.status === 'ERROR' || awayLast5.status === 'ERROR' || homeHasFreshCached || awayHasFreshCached)) {
      addMatches(homeFromComp);
      addMatches(awayFromComp);
    }

    // Repli sur /v4/competitions/{code}/matches?status=FINISHED uniquement si un appel équipe a échoué (hors 429 si cooldown actif) ou manque de matchs
    let competitionFallback: any = null;
    const needCompEnrichment =
      homeLast5.status === 'ERROR' ||
      awayLast5.status === 'ERROR' ||
      (homeLast5.matches?.length || 0) < 5 ||
      (awayLast5.matches?.length || 0) < 5;

    const rlNow = getRateLimitSnapshot();
    const compAlreadyCached = !bypassCache && Boolean(compCode && getCached(`comp_finished_${compCode}`, CACHE_TTL_COMP_MS));

    if (needCompEnrichment && compCode && (compAlreadyCached || !rlNow.cooldownActive)) {
      competitionFallback = await fetchCompetitionFinishedMatches(compCode, { bypassCache });
      if (competitionFallback.status === 'OK') {
        addMatches(competitionFallback.matches || []);
      }
    }

    const homeCountInPool = combinedFinished.filter(
      (m) => m.status === 'FINISHED' && (Number(m.homeTeam?.id) === Number(homeId) || Number(m.awayTeam?.id) === Number(homeId))
    ).length;
    const awayCountInPool = combinedFinished.filter(
      (m) => m.status === 'FINISHED' && (Number(m.homeTeam?.id) === Number(awayId) || Number(m.awayTeam?.id) === Number(awayId))
    ).length;

    const fatalHomeError = homeLast5.status === 'ERROR' && homeCountInPool < 2;
    const fatalAwayError = awayLast5.status === 'ERROR' && awayCountInPool < 2;

    if (fatalHomeError || fatalAwayError) {
      const primaryErr = fatalHomeError ? homeLast5 : awayLast5;
      const retryAfterSeconds =
        primaryErr.retryAfterSeconds ||
        competitionFallback?.retryAfterSeconds ||
        (primaryErr.httpStatus === 429 ? (getRateLimitSnapshot().retryAfterSeconds || 60) : undefined);

      return {
        status: 'ERROR',
        success: false,
        httpStatus: primaryErr.httpStatus || 503,
        error: primaryErr.error || 'FOOTBALL_API_ERROR',
        retryAfterSeconds,
        retryAt: retryAfterSeconds ? new Date(Date.now() + retryAfterSeconds * 1000).toISOString() : undefined,
        message: `${primaryErr.message}${competitionFallback?.status === 'ERROR' ? ` | Repli compétition ${compCode} : ${competitionFallback.message}` : ''}`,
        diagnostics: {
          matchId: targetMatch.id,
          competitionCode: compCode || null,
          homeTeam: {
            id: homeId,
            name: targetMatch.homeTeam?.name,
            httpStatus: homeLast5.httpStatus || null,
            error: homeLast5.error || null,
            matchesFetched: homeLast5.matches?.length || 0
          },
          awayTeam: {
            id: awayId,
            name: targetMatch.awayTeam?.name,
            httpStatus: awayLast5.httpStatus || null,
            error: awayLast5.error || null,
            matchesFetched: awayLast5.matches?.length || 0
          },
          competitionFallback: competitionFallback
            ? { status: competitionFallback.status, httpStatus: competitionFallback.httpStatus, error: competitionFallback.error || null, total: competitionFallback.total || 0 }
            : null
        }
      };
    }

    let cornersSamplesOverride: ExternalCornersFetchResult | null = null;
    if (getCornersProviderStatus().configured) {
      cornersSamplesOverride = await fetchExternalCornersSamples(
        targetMatch.homeTeam?.name || '',
        targetMatch.awayTeam?.name || '',
        { bypassCache }
      );
    }
    const analysis = generateStatisticalAnalysis(targetMatch, combinedFinished);
    if (cornersSamplesOverride && !analysis.insufficientData) {
      analysis.cornersData = computeCornersAnalysis(
        cornersSamplesOverride.home,
        cornersSamplesOverride.away,
        cornersSamplesOverride.sourceName,
        {
          cacheHit: cornersSamplesOverride.cacheHit,
          updatedAtUtc: cornersSamplesOverride.updatedAtUtc,
          unavailableReason: cornersSamplesOverride.unavailableReason,
          reasonCode: cornersSamplesOverride.reasonCode,
          teamResolution: cornersSamplesOverride.teamResolution
        }
      );
      syncStatisticalIndicatorsFromCorners(analysis);
    }
    const payload = {
      status: 'OK',
      success: true,
      match: targetMatch,
      analysis,
      rateLimit: getRateLimitSnapshot(),
      diagnostics: {
        homeTeam: {
          id: homeId,
          name: targetMatch.homeTeam?.name,
          httpStatus: homeLast5.httpStatus || null,
          source: homeLast5.source || null,
          matchesFetched: homeLast5.matches?.length || 0
        },
        awayTeam: {
          id: awayId,
          name: targetMatch.awayTeam?.name,
          httpStatus: awayLast5.httpStatus || null,
          source: awayLast5.source || null,
          matchesFetched: awayLast5.matches?.length || 0
        },
        competitionEnrichment: competitionFallback
          ? { code: compCode, status: competitionFallback.status, httpStatus: competitionFallback.httpStatus, total: competitionFallback.total || 0 }
          : null
      },
      rateLimitNote: (homeLast5.status === 'ERROR' || awayLast5.status === 'ERROR')
        ? (homeLast5.error === 'RATE_LIMIT_EXCEEDED' || awayLast5.error === 'RATE_LIMIT_EXCEEDED')
          ? `Quota API momentanément atteint sur /teams : calcul complété avec les matchs officiels ${compCode || 'disponibles'}.`
          : `Repli compétition ${compCode || 'officielle'} utilisé (${homeLast5.status === 'ERROR' ? homeLast5.message : awayLast5.message}).`
        : null
    };
    setCached(analysisCacheKey, payload, CACHE_TTL_ANALYSIS_MS);
    return { ...payload, source: 'live' };
  });
}

/**
 * Normalise la structure d'un match reçu de football-data.org v4
 */
export function formatMatchData(raw: any) {
  const safeRaw = raw && typeof raw === 'object' ? raw : {};
  const home = safeRaw.homeTeam || {};
  const away = safeRaw.awayTeam || {};
  const comp = safeRaw.competition || {};
  const score = safeRaw.score || {};
  const fullTime = score.fullTime || {};
  const halfTime = score.halfTime || {};
  const parsedDate = safeRaw.utcDate ? new Date(safeRaw.utcDate) : null;
  const hasValidDate = parsedDate !== null && !Number.isNaN(parsedDate.getTime());

  return {
    id: safeRaw.id,
    utcDate: safeRaw.utcDate,
    ouagaDateKey: hasValidDate ? formatOuagadougouDate(parsedDate) : '',
    kickoffTimeOuaga: hasValidDate ? formatOuagadougouTime(parsedDate) : '--:--',
    status: safeRaw.status,
    matchday: safeRaw.matchday,
    area: safeRaw.area || null,
    competition: {
      id: comp.id,
      name: comp.name || 'Compétition Officielle',
      code: comp.code,
      emblem: comp.emblem
    },
    homeTeam: {
      id: home.id,
      name: home.name || 'Équipe Domicile',
      shortName: home.shortName || home.name,
      tla: home.tla,
      crest: home.crest
    },
    awayTeam: {
      id: away.id,
      name: away.name || 'Équipe Extérieur',
      shortName: away.shortName || away.name,
      tla: away.tla,
      crest: away.crest
    },
    score: {
      winner: score.winner ?? null,
      duration: score.duration ?? 'REGULAR',
      fullTime: {
        home: fullTime.home !== undefined ? fullTime.home : null,
        away: fullTime.away !== undefined ? fullTime.away : null
      },
      halfTime: {
        home: halfTime.home !== undefined ? halfTime.home : null,
        away: halfTime.away !== undefined ? halfTime.away : null
      }
    }
  };
}

interface VerifiedRecentMatch {
  matchId: number;
  utcDate: string;
  dateDisplay: string;
  competition: string;
  homeTeamId: number | null;
  homeTeam: string;
  awayTeamId: number | null;
  awayTeam: string;
  isHome: boolean;
  opponent: string;
  goalsFor: number;
  goalsAgainst: number;
  officialScore: string;
  result: 'V' | 'N' | 'D';
  status: 'FINISHED';
}

interface VerifiedRecentHalfTimeMatch {
  matchId: number;
  dateDisplay: string;
  opponent: string;
  venue: 'Dom' | 'Ext';
  scoreHT: string;
  goalsForHT: number;
  goalsAgainstHT: number;
  outcomeHT: 'V' | 'N' | 'D';
}

interface TeamFormStats {
  teamId: number | null;
  teamName: string;
  matchesCount: number;
  isComplete5: boolean;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  avgGoalsFor: number;
  avgGoalsAgainst: number;
  avgGoalsForRaw: number;
  avgGoalsAgainstRaw: number;
  totalGoalsStdDev: number | null;
  mostRecentMatchUtc: string | null;
  dataAgeDays: number | null;
  over15MatchesCount: number;
  over15RatePct: number | null;
  halfTimeMatchesCount: number;
  halfTimeGoalsFor: number;
  halfTimeGoalsAgainst: number;
  recentHalfTimeMatches: VerifiedRecentHalfTimeMatch[];
  homeMatchesCount: number;
  homeWinsCount: number;
  homeWinRatePct: number | null;
  homeAvgGoalsFor: number | null;
  homeAvgGoalsAgainst: number | null;
  awayMatchesCount: number;
  awayWinsCount: number;
  awayWinRatePct: number | null;
  awayAvgGoalsFor: number | null;
  awayAvgGoalsAgainst: number | null;
  formString: string;
  formResults: Array<'V' | 'N' | 'D'>;
  recentResults: string[];
  recentMatches: VerifiedRecentMatch[];
}

function formatFrShortDate(utcDate?: string): string {
  if (!utcDate) return '--/--';
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return '--/--';
  try {
    if (FR_SHORT_DATE_FMT) return FR_SHORT_DATE_FMT.format(d);
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}`;
  } catch {
    const dd = String(d.getUTCDate()).padStart(2, '0');
    const mm = String(d.getUTCMonth() + 1).padStart(2, '0');
    return `${dd}/${mm}`;
  }
}

function parseStrictNonNegativeInt(val: any): number | null {
  if (val === null || val === undefined || typeof val === 'boolean' || val === '') return null;
  const num = Number(val);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) return null;
  return num;
}

function computeTeamLast5Stats(teamId: number | string | undefined, teamName: string, finishedMatches: any[]): TeamFormStats {
  const numericTeamId = teamId && Number(teamId) > 0 ? Number(teamId) : null;
  const normalizedTargetName = String(teamName || '').trim().toLowerCase();
  const nowMs = Date.now();
  const seenIds = new Set<number>();
  const seenCompositeKeys = new Set<string>();

  const allTeamMatches = (Array.isArray(finishedMatches) ? finishedMatches : [])
    .filter((m) => {
      if (!m || m.status !== 'FINISHED') return false;
      const ts = m.utcDate ? new Date(m.utcDate).getTime() : NaN;
      if (!Number.isFinite(ts) || ts > nowMs) return false;

      const ftHome = parseStrictNonNegativeInt(m.score?.fullTime?.home);
      const ftAway = parseStrictNonNegativeInt(m.score?.fullTime?.away);
      if (ftHome === null || ftAway === null) {
        return false;
      }

      const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
      const aId = m.awayTeam?.id && Number(m.awayTeam.id) > 0 ? Number(m.awayTeam.id) : null;
      if (hId && aId && hId === aId) return false;

      const hName = String(m.homeTeam?.name || '').trim().toLowerCase();
      const aName = String(m.awayTeam?.name || '').trim().toLowerCase();
      let matched = false;
      if (numericTeamId && hId && aId) {
        matched = (hId === numericTeamId) !== (aId === numericTeamId);
      } else {
        const isH = (numericTeamId && hId === numericTeamId) || (normalizedTargetName !== '' && hName === normalizedTargetName);
        const isA = (numericTeamId && aId === numericTeamId) || (normalizedTargetName !== '' && aName === normalizedTargetName);
        matched = isH !== isA;
      }
      if (!matched) return false;

      const numericMatchId = m.id && Number(m.id) > 0 ? Number(m.id) : null;
      const dateDay = formatOuagadougouDate(new Date(ts));
      const compositeKey = `${dateDay}|${hId ?? hName}|${aId ?? aName}`;
      if (numericMatchId && seenIds.has(numericMatchId)) return false;
      if (seenCompositeKeys.has(compositeKey)) return false;

      if (numericMatchId) seenIds.add(numericMatchId);
      seenCompositeKeys.add(compositeKey);
      return true;
    })
    .sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());

  let homeMatchesCount = 0;
  let homeWinsCount = 0;
  let homeGoalsForSum = 0;
  let homeGoalsAgainstSum = 0;
  let awayMatchesCount = 0;
  let awayWinsCount = 0;
  let awayGoalsForSum = 0;
  let awayGoalsAgainstSum = 0;
  for (const m of allTeamMatches) {
    const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
    const hName = String(m.homeTeam?.name || '').trim().toLowerCase();
    const isHome = (numericTeamId && hId) ? hId === numericTeamId : (normalizedTargetName !== '' && hName === normalizedTargetName);
    const ftHome = Number(m.score.fullTime.home);
    const ftAway = Number(m.score.fullTime.away);
    if (isHome) {
      homeMatchesCount++;
      homeGoalsForSum += ftHome;
      homeGoalsAgainstSum += ftAway;
      if (ftHome > ftAway) homeWinsCount++;
    } else {
      awayMatchesCount++;
      awayGoalsForSum += ftAway;
      awayGoalsAgainstSum += ftHome;
      if (ftAway > ftHome) awayWinsCount++;
    }
  }

  const relevant = allTeamMatches.slice(0, 5);

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let goalsFor = 0;
  let goalsAgainst = 0;
  let over15MatchesCount = 0;
  let halfTimeMatchesCount = 0;
  let halfTimeGoalsFor = 0;
  let halfTimeGoalsAgainst = 0;
  const totalGoalsList: number[] = [];
  const formChars: Array<'V' | 'N' | 'D'> = [];
  const recentResults: string[] = [];
  const recentMatches: VerifiedRecentMatch[] = [];
  const recentHalfTimeMatches: VerifiedRecentHalfTimeMatch[] = [];

  for (const m of relevant) {
    const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
    const aId = m.awayTeam?.id && Number(m.awayTeam.id) > 0 ? Number(m.awayTeam.id) : null;
    const hName = String(m.homeTeam?.name || '').trim().toLowerCase();
    const isHome = (numericTeamId && hId) ? hId === numericTeamId : (normalizedTargetName !== '' && hName === normalizedTargetName);

    const ftHome = Number(m.score.fullTime.home);
    const ftAway = Number(m.score.fullTime.away);
    const gf = isHome ? ftHome : ftAway;
    const ga = isHome ? ftAway : ftHome;
    goalsFor += gf;
    goalsAgainst += ga;
    totalGoalsList.push(gf + ga);
    if (gf + ga >= 2) {
      over15MatchesCount++;
    }

    const homeLabel = m.homeTeam?.shortName || m.homeTeam?.name || 'Domicile';
    const awayLabel = m.awayTeam?.shortName || m.awayTeam?.name || 'Extérieur';
    const oppName = isHome ? awayLabel : homeLabel;
    const dateDisplay = formatFrShortDate(m.utcDate);

    const htH = parseStrictNonNegativeInt(m.score?.halfTime?.home);
    const htA = parseStrictNonNegativeInt(m.score?.halfTime?.away);
    if (htH !== null && htA !== null && htH + htA <= ftHome + ftAway && htH <= ftHome && htA <= ftAway) {
      const htGf = isHome ? htH : htA;
      const htGa = isHome ? htA : htH;
      halfTimeMatchesCount++;
      halfTimeGoalsFor += htGf;
      halfTimeGoalsAgainst += htGa;
      const outcomeHT: 'V' | 'N' | 'D' = htGf > htGa ? 'V' : htGf === htGa ? 'N' : 'D';
      recentHalfTimeMatches.push({
        matchId: Number(m.id || 0),
        dateDisplay,
        opponent: oppName,
        venue: isHome ? 'Dom' : 'Ext',
        scoreHT: `${htGf}-${htGa}`,
        goalsForHT: htGf,
        goalsAgainstHT: htGa,
        outcomeHT
      });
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
    formChars.push(resChar);

    recentResults.push(`${dateDisplay} • ${isHome ? 'Dom' : 'Ext'} vs ${oppName} : ${gf}-${ga} (${resChar})`);
    recentMatches.push({
      matchId: Number(m.id || 0),
      utcDate: m.utcDate,
      dateDisplay,
      competition: m.competition?.name || 'Compétition Officielle',
      homeTeamId: hId,
      homeTeam: m.homeTeam?.name || homeLabel,
      awayTeamId: aId,
      awayTeam: m.awayTeam?.name || awayLabel,
      isHome,
      opponent: oppName,
      goalsFor: gf,
      goalsAgainst: ga,
      officialScore: `${ftHome}-${ftAway}`,
      result: resChar,
      status: 'FINISHED'
    });
  }

  const n = relevant.length;
  const avgGoalsForRaw = n > 0 ? goalsFor / n : 0;
  const avgGoalsAgainstRaw = n > 0 ? goalsAgainst / n : 0;
  let totalGoalsStdDev: number | null = null;
  if (n >= 2) {
    const meanTot = totalGoalsList.reduce((acc, v) => acc + v, 0) / n;
    const variance = totalGoalsList.reduce((acc, v) => acc + Math.pow(v - meanTot, 2), 0) / n;
    totalGoalsStdDev = Number(Math.sqrt(variance).toFixed(2));
  }
  const mostRecentMatchUtc = n > 0 ? relevant[0].utcDate || null : null;
  const mostRecentMs = mostRecentMatchUtc ? new Date(mostRecentMatchUtc).getTime() : NaN;
  const dataAgeDays = Number.isFinite(mostRecentMs) ? Math.max(0, Math.floor((nowMs - mostRecentMs) / 86_400_000)) : null;

  return {
    teamId: numericTeamId,
    teamName,
    matchesCount: n,
    isComplete5: n === 5,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    avgGoalsFor: n > 0 ? Number(avgGoalsForRaw.toFixed(2)) : 0,
    avgGoalsAgainst: n > 0 ? Number(avgGoalsAgainstRaw.toFixed(2)) : 0,
    avgGoalsForRaw,
    avgGoalsAgainstRaw,
    totalGoalsStdDev,
    mostRecentMatchUtc,
    dataAgeDays,
    over15MatchesCount,
    over15RatePct: n > 0 ? Math.round((over15MatchesCount / n) * 100) : null,
    halfTimeMatchesCount,
    halfTimeGoalsFor,
    halfTimeGoalsAgainst,
    recentHalfTimeMatches,
    homeMatchesCount,
    homeWinsCount,
    homeWinRatePct: homeMatchesCount > 0 ? Math.round((homeWinsCount / homeMatchesCount) * 100) : null,
    homeAvgGoalsFor: homeMatchesCount > 0 ? Number((homeGoalsForSum / homeMatchesCount).toFixed(2)) : null,
    homeAvgGoalsAgainst: homeMatchesCount > 0 ? Number((homeGoalsAgainstSum / homeMatchesCount).toFixed(2)) : null,
    awayMatchesCount,
    awayWinsCount,
    awayWinRatePct: awayMatchesCount > 0 ? Math.round((awayWinsCount / awayMatchesCount) * 100) : null,
    awayAvgGoalsFor: awayMatchesCount > 0 ? Number((awayGoalsForSum / awayMatchesCount).toFixed(2)) : null,
    awayAvgGoalsAgainst: awayMatchesCount > 0 ? Number((awayGoalsAgainstSum / awayMatchesCount).toFixed(2)) : null,
    formString: formChars.length > 0 ? formChars.join('-') : 'Indisponible',
    formResults: formChars,
    recentResults,
    recentMatches
  };
}

function factorial(n: number): number {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}

export function poissonPmf(k: number, lambda: number): number {
  if (!Number.isFinite(lambda) || lambda < 0 || !Number.isInteger(k) || k < 0) return 0;
  if (lambda === 0) return k === 0 ? 1 : 0;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / factorial(k);
}

/**
 * Calcule la distribution conjointe exacte de Poisson P(i,j) = P_dom(i) * P_ext(j)
 * - Plafond adaptatif maxGoals pour capturer > 99.9999% de la masse (évite la troncature à 6 buts).
 * - Formules analytiques exactes pour Over 0.5, Over 1.5, Over 2.5 et BTTS.
 * - Zéro ajustement artificiel pour forcer 100% : tolérance numérique documentée.
 */
export function computePoissonDistribution(lambdaHome: number, lambdaAway: number, maxGoalsOverride?: number) {
  if (!Number.isFinite(lambdaHome) || !Number.isFinite(lambdaAway) || lambdaHome < 0 || lambdaAway < 0) {
    throw new Error(`Paramètres Poisson invalides (lambdaHome=${lambdaHome}, lambdaAway=${lambdaAway})`);
  }

  const maxLambda = Math.max(lambdaHome, lambdaAway, 1);
  const maxGoals = maxGoalsOverride !== undefined
    ? Math.max(1, Math.floor(maxGoalsOverride))
    : Math.max(12, Math.ceil(maxLambda + 6 * Math.sqrt(maxLambda)));

  const scoreGrid: Array<{ home: number; away: number; prob: number }> = [];
  let totalProb = 0;
  let homeWinProb = 0;
  let drawProb = 0;
  let awayWinProb = 0;

  for (let i = 0; i <= maxGoals; i++) {
    const pHome = poissonPmf(i, lambdaHome);
    for (let j = 0; j <= maxGoals; j++) {
      const pAway = poissonPmf(j, lambdaAway);
      const p = pHome * pAway;
      scoreGrid.push({ home: i, away: j, prob: p });
      totalProb += p;
      if (i > j) homeWinProb += p;
      else if (i === j) drawProb += p;
      else awayWinProb += p;
    }
  }

  // Tri décroissant strict par probabilité conjointe exacte (jamais gonflée artificiellement)
  scoreGrid.sort((a, b) => (b.prob - a.prob) || (a.home + a.away - (b.home + b.away)));

  // Formules analytiques fermées exactes (aucune erreur de troncature)
  const lambdaTotal = lambdaHome + lambdaAway;
  const expTotal = Math.exp(-lambdaTotal);
  const poissonCdfRaw = (k: number, lam: number): number => {
    let sum = 0;
    let term = Math.exp(-lam);
    sum += term;
    for (let i = 1; i <= k; i++) {
      term *= lam / i;
      sum += term;
    }
    return Math.max(0, Math.min(1, sum));
  };

  const over0_5Exact = Math.max(0, Math.min(1, 1 - expTotal));
  const over1_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfRaw(1, lambdaTotal)));
  const over2_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfRaw(2, lambdaTotal)));
  const over3_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfRaw(3, lambdaTotal)));
  const over4_5Exact = Math.max(0, Math.min(1, 1 - poissonCdfRaw(4, lambdaTotal)));
  const bttsExact = Math.max(0, Math.min(1, (1 - Math.exp(-lambdaHome)) * (1 - Math.exp(-lambdaAway))));

  const goalLines = [0.5, 1.5, 2.5, 3.5, 4.5] as const;
  const overUnderLines = goalLines.map((line) => {
    const k = Math.floor(line);
    const underExact = poissonCdfRaw(k, lambdaTotal);
    const underPct = Number((underExact * 100).toFixed(1));
    const overPct = Number((100 - underPct).toFixed(1));
    const overExact = Math.max(0, Math.min(1, 1 - underExact));
    return {
      line,
      overRaw: overExact * 100,
      underRaw: underExact * 100,
      overPct,
      underPct,
    };
  });

  // Fourchette de 2 buts consécutifs la plus probable selon la loi de Poisson exacte du total de buts
  let bestRangeStart = 0;
  let bestRangeProb = -1;
  const maxRangeCheck = Math.max(12, Math.ceil(lambdaTotal + 4 * Math.sqrt(Math.max(lambdaTotal, 1))));
  for (let r = 0; r <= maxRangeCheck; r++) {
    const pPair = poissonPmf(r, lambdaTotal) + poissonPmf(r + 1, lambdaTotal);
    if (pPair > bestRangeProb) {
      bestRangeProb = pPair;
      bestRangeStart = r;
    }
  }
  const mostLikelyGoalsRange = `${bestRangeStart}-${bestRangeStart + 1} buts`;
  const mostLikelyGoalsRangePct = Number((Math.max(0, Math.min(1, bestRangeProb)) * 100).toFixed(1));

  const p1Raw = homeWinProb * 100;
  const pxRaw = drawProb * 100;
  const p2Raw = awayWinProb * 100;
  const p1XRaw = p1Raw + pxRaw;
  const pX2Raw = pxRaw + p2Raw;
  const p12Raw = p1Raw + p2Raw;

  // Valeurs arrondies à 1 décimale (aucun +1 artificiel)
  const p1Display = Number(p1Raw.toFixed(1));
  const pxDisplay = Number(pxRaw.toFixed(1));
  const p2Display = Number(p2Raw.toFixed(1));
  const sumDisplay = Number((p1Display + pxDisplay + p2Display).toFixed(1));

  return {
    maxGoalsUsed: maxGoals,
    probabilityMassCapturedPct: Number((totalProb * 100).toFixed(4)),
    numericalTolerancePct: 0.2,
    expectedTotalGoalsRaw: lambdaTotal,
    expectedTotalGoals: Number(lambdaTotal.toFixed(2)),
    mostLikelyGoalsRange,
    mostLikelyGoalsRangePct,
    p1Raw,
    pxRaw,
    p2Raw,
    p1XRaw,
    pX2Raw,
    p12Raw,
    p1: p1Display,
    px: pxDisplay,
    p2: p2Display,
    probabilitySumCheck: sumDisplay,
    rawProbabilitySumCheck: Number((p1Raw + pxRaw + p2Raw).toFixed(4)),
    p1X: Number(p1XRaw.toFixed(1)),
    pX2: Number(pX2Raw.toFixed(1)),
    p12: Number(p12Raw.toFixed(1)),
    over0_5Raw: over0_5Exact * 100,
    over1_5Raw: over1_5Exact * 100,
    over2_5Raw: over2_5Exact * 100,
    over3_5Raw: over3_5Exact * 100,
    over4_5Raw: over4_5Exact * 100,
    bttsRaw: bttsExact * 100,
    over0_5Pct: overUnderLines[0].overPct,
    over1_5Pct: overUnderLines[1].overPct,
    over2_5Pct: overUnderLines[2].overPct,
    over3_5Pct: overUnderLines[3].overPct,
    over4_5Pct: overUnderLines[4].overPct,
    under0_5Pct: overUnderLines[0].underPct,
    under1_5Pct: overUnderLines[1].underPct,
    under2_5Pct: overUnderLines[2].underPct,
    under3_5Pct: overUnderLines[3].underPct,
    under4_5Pct: overUnderLines[4].underPct,
    overUnderLines,
    requestedGoalMarkets: [
      { key: 'over_0_5', label: 'Plus de 0.5 but', line: 0.5, side: 'OVER', probabilityPct: overUnderLines[0].overPct },
      { key: 'over_1_5', label: 'Plus de 1.5 buts', line: 1.5, side: 'OVER', probabilityPct: overUnderLines[1].overPct },
      { key: 'over_2_5', label: 'Plus de 2.5 buts', line: 2.5, side: 'OVER', probabilityPct: overUnderLines[2].overPct },
      { key: 'over_3_5', label: 'Plus de 3.5 buts', line: 3.5, side: 'OVER', probabilityPct: overUnderLines[3].overPct },
      { key: 'under_1_5', label: 'Moins de 1.5 buts', line: 1.5, side: 'UNDER', probabilityPct: overUnderLines[1].underPct },
      { key: 'under_2_5', label: 'Moins de 2.5 buts', line: 2.5, side: 'UNDER', probabilityPct: overUnderLines[2].underPct },
      { key: 'under_3_5', label: 'Moins de 3.5 buts', line: 3.5, side: 'UNDER', probabilityPct: overUnderLines[3].underPct },
      { key: 'under_4_5', label: 'Moins de 4.5 buts', line: 4.5, side: 'UNDER', probabilityPct: overUnderLines[4].underPct }
    ],
    bttsPct: Number((bttsExact * 100).toFixed(1)),
    bttsNoPct: Number((100 - Number((bttsExact * 100).toFixed(1))).toFixed(1)),
    top3Scores: scoreGrid.slice(0, 3)
  };
}

/**
 * Fonction de répartition de Poisson exacte P(X <= k)
 */
export function poissonCdf(k: number, lambda: number): number {
  if (!Number.isFinite(lambda) || lambda < 0 || !Number.isFinite(k) || k < 0) return 0;
  const maxK = Math.floor(k);
  let sum = 0;
  let term = Math.exp(-lambda);
  sum += term;
  for (let i = 1; i <= maxK; i++) {
    term *= lambda / i;
    sum += term;
  }
  return Math.max(0, Math.min(1, sum));
}

export interface CornerSample {
  fixtureId?: number;
  cornersFor: number;
  cornersAgainst?: number;
  cornersFirstHalfFor?: number;
  cornersFirstHalfAgainst?: number;
  isHome?: boolean;
  season?: number;
  leagueId?: number;
  leagueName?: string;
  matchDate?: string;
  homeTeamId?: number;
  homeTeamName?: string;
  awayTeamId?: number;
  awayTeamName?: string;
  scoreHome?: number | null;
  scoreAway?: number | null;
  shotsFor?: number;
  shotsAgainst?: number;
  shotsOnTargetFor?: number;
  shotsOnTargetAgainst?: number;
  yellowCardsFor?: number;
  yellowCardsAgainst?: number;
  possessionPctFor?: number;
  possessionPctAgainst?: number;
}

export interface MostOutcomePoisson {
  homeWinPct: number;
  drawPct: number;
  awayWinPct: number;
  sumCheckPct: number;
}

export interface SecondaryPoissonStatResult {
  key: 'shots' | 'shotsOnTarget' | 'yellowCards';
  label: string;
  sampleHome: number;
  sampleAway: number;
  teamAverages: {
    home: { avgFor: number; avgAgainst: number | null; matchesCount: number };
    away: { avgFor: number; avgAgainst: number | null; matchesCount: number };
  };
  expected: { home: number; away: number; total: number };
  overUnderLines: CornerMarketLine[];
  mostPct: MostOutcomePoisson;
}

export interface RequestedMarketEntry {
  key: string;
  label: string;
  line: number;
  side: 'OVER' | 'UNDER';
  probabilityPct: number;
}

export interface CornerMarketLine {
  line: number;
  overPct: number;
  underPct: number;
  overRaw: number;
  underRaw: number;
}

export interface TeamCornerAverages {
  avgFor: number;
  avgAgainst: number | null;
  matchesCount: number;
  avgForHome?: number | null;
  avgAgainstHome?: number | null;
  homeMatchesCount?: number;
  avgForAway?: number | null;
  avgAgainstAway?: number | null;
  awayMatchesCount?: number;
}

export interface CornersTeamResolutionEntry {
  query: string;
  id: number | null;
  name: string | null;
  candidatesCount?: number;
  seasonsChecked?: number[];
  lastMethodUsed?: 'last' | 'season_fallback' | 'direct_id' | null;
  fixturesPaging?: { current: number; total: number } | null;
  fixturesFound?: number;
  fixturesChecked?: number;
  fixturesWithCorners?: number;
  homeFixturesWithCorners?: number;
  awayFixturesWithCorners?: number;
  firstHalfCornersCount?: number;
  teamIdMismatchCount?: number;
  reasonCode?: string | null;
  reason?: string | null;
}

export interface ExternalCornersFetchResult {
  home: CornerSample[];
  away: CornerSample[];
  sourceName: string;
  cacheHit: boolean;
  updatedAtUtc: string;
  reasonCode?: string | null;
  unavailableReason?: string | null;
  teamResolution?: {
    home: CornersTeamResolutionEntry;
    away: CornersTeamResolutionEntry;
  };
}

export interface CornersFirstHalfResult {
  available: boolean;
  statusLabel: string;
  expectedTotal: number | null;
  expectedHome?: number | null;
  expectedAway?: number | null;
  sampleHome?: number;
  sampleAway?: number;
  overUnderLines?: CornerMarketLine[];
  note: string;
}

export interface CornersAnalysisResult {
  available: boolean;
  insufficientData: boolean;
  status: 'OK' | 'UNAVAILABLE' | 'INSUFFICIENT_DATA';
  statusLabel: string;
  source: string;
  providerConfigured: boolean;
  recommendedSource: string;
  envVarName: string;
  reliability: 'Élevée' | 'Modérée' | 'Limitée' | 'Indisponible';
  reliabilityExplanation: string;
  calculationBasis?: 'VENUE_SPECIFIC' | 'OVERALL_REAL' | null;
  homeWindowUsed?: number;
  awayWindowUsed?: number;
  dataDistinction: {
    official: string;
    estimated: string;
  };
  firstHalfCorners: CornersFirstHalfResult;
  sampleHome: number;
  sampleAway: number;
  updatedAtUtc: string;
  cacheHit?: boolean;
  reasonCode?: string | null;
  teamResolution?: {
    home?: CornersTeamResolutionEntry;
    away?: CornersTeamResolutionEntry;
  } | null;
  teamAverages: {
    home: TeamCornerAverages;
    away: TeamCornerAverages;
  } | null;
  expectedCorners: {
    home: number;
    away: number;
    total: number;
  } | null;
  overUnderLines: CornerMarketLine[];
  requestedMarkets: RequestedMarketEntry[];
  mostCorners: MostOutcomePoisson | null;
  extraStats: {
    shots: SecondaryPoissonStatResult | null;
    shotsOnTarget: SecondaryPoissonStatResult | null;
    yellowCards: SecondaryPoissonStatResult | null;
    possession?: {
      available: boolean;
      homeAvgPct: number | null;
      awayAvgPct: number | null;
      sampleHome: number;
      sampleAway: number;
      source: string;
    } | null;
  } | null;
  note: string;
  disclaimer: string;
}

const CORNERS_CACHE_TTL_MS = 30 * 60 * 1000;
const CORNERS_NEG_CACHE_TTL_MS = 5 * 60 * 1000;
const CORNERS_ERR_CACHE_TTL_MS = 2 * 60 * 1000;
const CORNERS_STATUS_CACHE_TTL_MS = 5 * 60 * 1000;
const CORNERS_QUOTA_CACHE_TTL_MS = 15 * 60 * 1000;
const CORNERS_SUSPENDED_CACHE_TTL_MS = 30 * 60 * 1000;
const CORNERS_FATAL_AUTH_CODES = new Set(['ACCOUNT_SUSPENDED', 'INVALID_API_KEY', 'QUOTA_EXCEEDED']);
const FINISHED_FIXTURE_STATUSES = new Set(['FT', 'AET', 'PEN']);
const CORNERS_UNAVAILABLE_DISPLAY_MSG = 'Données corners temporairement indisponibles';

const cornersRuntimeStats = {
  apiCalls: 0,
  cacheHits: 0,
  lastFingerprint: null as string | null,
  lastFetchAtUtc: null as string | null,
  lastError: null as string | null,
  lastErrorCode: null as string | null,
  lastVerifiedConnected: null as boolean | null,
  lastCheckedAtUtc: null as string | null,
  lastHttpStatus: null as number | null,
  lastEndpoint: null as string | null,
  lastPaging: null as { current: number; total: number } | null,
  lastUpstreamErrors: null as any,
  lastPlan: null as string | null,
  lastSubscriptionActive: null as boolean | null,
  lastMatchesFound: { home: 0, away: 0, total: 0, homeAtHome: 0, awayAtAway: 0 },
  lastCornersRetrieved: { home: 0, away: 0, total: 0, firstHalfHome: 0, firstHalfAway: 0 },
  lastSeasonsChecked: [] as number[],
  quotaCurrent: null as number | null,
  quotaLimitDay: null as number | null,
  quotaRemaining: null as number | null,
  quotaExhausted: false,
  blockedUntilMs: null as number | null,
  lastStatusCheckedAtMs: null as number | null,
  lastStatusDiagnostic: null as any
};

function syncCornersRuntimeFingerprint(fingerprint: string | null) {
  if (cornersRuntimeStats.lastFingerprint !== fingerprint) {
    cornersRuntimeStats.lastFingerprint = fingerprint;
    cornersRuntimeStats.lastError = null;
    cornersRuntimeStats.lastErrorCode = null;
    cornersRuntimeStats.lastVerifiedConnected = null;
    cornersRuntimeStats.lastHttpStatus = null;
    cornersRuntimeStats.lastUpstreamErrors = null;
    cornersRuntimeStats.lastPlan = null;
    cornersRuntimeStats.lastSubscriptionActive = null;
    cornersRuntimeStats.quotaCurrent = null;
    cornersRuntimeStats.quotaLimitDay = null;
    cornersRuntimeStats.quotaRemaining = null;
    cornersRuntimeStats.quotaExhausted = false;
    cornersRuntimeStats.blockedUntilMs = null;
    cornersRuntimeStats.lastStatusCheckedAtMs = null;
    cornersRuntimeStats.lastStatusDiagnostic = null;
  }
}

function recordCornersCooldown(errorCode: string | null) {
  const now = Date.now();
  if (errorCode === 'ACCOUNT_SUSPENDED' || errorCode === 'INVALID_API_KEY') {
    cornersRuntimeStats.blockedUntilMs = now + CORNERS_SUSPENDED_CACHE_TTL_MS;
  } else if (errorCode === 'QUOTA_EXCEEDED') {
    cornersRuntimeStats.blockedUntilMs = now + CORNERS_QUOTA_CACHE_TTL_MS;
  } else if (errorCode === 'NETWORK_ERROR' || errorCode === 'UPSTREAM_ERROR') {
    cornersRuntimeStats.blockedUntilMs = now + CORNERS_ERR_CACHE_TTL_MS;
  } else {
    cornersRuntimeStats.blockedUntilMs = null;
  }
}

function computeCornersAvailabilityMeta(configured: boolean, errorCode: string | null, verifiedConnected: boolean | null) {
  const nextRetryAtUtc = cornersRuntimeStats.blockedUntilMs && cornersRuntimeStats.blockedUntilMs > Date.now()
    ? new Date(cornersRuntimeStats.blockedUntilMs).toISOString()
    : null;
  const isSuspended = errorCode === 'ACCOUNT_SUSPENDED';
  const availabilityState: 'AVAILABLE' | 'SUSPENDED' | 'QUOTA_EXCEEDED' | 'TEMPORARILY_UNAVAILABLE' | 'NOT_CONFIGURED' | 'NOT_TESTED' =
    !configured
      ? 'NOT_CONFIGURED'
      : isSuspended
        ? 'SUSPENDED'
        : errorCode === 'QUOTA_EXCEEDED'
          ? 'QUOTA_EXCEEDED'
          : errorCode
            ? 'TEMPORARILY_UNAVAILABLE'
            : verifiedConnected === true
              ? 'AVAILABLE'
              : 'NOT_TESTED';
  const displayMessage = availabilityState === 'AVAILABLE'
    ? 'Données corners disponibles (API-Football v3)'
    : CORNERS_UNAVAILABLE_DISPLAY_MSG;
  return {
    availabilityState,
    isSuspended,
    displayMessage,
    nextRetryAtUtc,
    renderFreeCompatible: true,
    dedicatedIpRequired: false,
    rateLimitPolicy: {
      cacheTtlMinutes: Math.round(CORNERS_CACHE_TTL_MS / 60000),
      suspendedCooldownMinutes: Math.round(CORNERS_SUSPENDED_CACHE_TTL_MS / 60000),
      quotaCooldownMinutes: Math.round(CORNERS_QUOTA_CACHE_TTL_MS / 60000),
      statusCacheMinutes: Math.round(CORNERS_STATUS_CACHE_TTL_MS / 60000),
      bypassesUpstreamProtections: false
    }
  };
}

export function buildCornersActionRequired(errorCode: string | null, detail?: string | null): string {
  switch (errorCode) {
    case 'API_KEY_MISSING':
      return 'Ajoutez une clé valide dans la variable d’environnement serveur API_FOOTBALL_KEY sur Render puis redéployez le service.';
    case 'ACCOUNT_SUSPENDED':
      return 'Le compte API-Football v3 est suspendu. Connectez-vous sur https://dashboard.api-football.com pour vérifier/réactiver l’abonnement, puis mettez à jour API_FOOTBALL_KEY sur Render.';
    case 'INVALID_API_KEY':
      return 'La clé API_FOOTBALL_KEY a été refusée par API-Football v3. Copiez une clé active depuis https://dashboard.api-football.com dans Render sans guillemets ni espaces.';
    case 'QUOTA_EXCEEDED':
      return 'Quota journalier API-Football v3 épuisé. Attendez la réinitialisation quotidienne (00:00 UTC) ou passez à un plan supérieur sur dashboard.api-football.com.';
    case 'PLAN_RESTRICTED_LAST_PARAM':
      return 'Le plan API-Football v3 ne permet pas le paramètre last=. Le serveur bascule automatiquement sur la requête par saison (?season=).';
    case 'TEAM_NOT_FOUND':
      return 'Vérifiez le nom exact de l’équipe ou fournissez ?homeId= / ?awayId= dans /api/corners/diagnostic.';
    case 'NO_FINISHED_FIXTURES':
      return 'Aucun match terminé retourné pour la saison vérifiée. Testez une autre saison via ?season=YYYY.';
    case 'TEAM_ID_MISMATCH':
      return 'L’ID d’équipe retourné par /teams ne correspond pas à celui présent dans /fixtures/statistics. Vérifiez ?homeId= / ?awayId=.';
    case 'CORNERS_NOT_PROVIDED':
      return 'Cette compétition ou ce plan API-Football v3 ne publie pas la statistique « Corner Kicks » pour ces matchs terminés. Aucune donnée inventée.';
    case 'NETWORK_ERROR':
    case 'UPSTREAM_ERROR':
      return 'API-Football v3 est temporairement inaccessible. Réessayez dans quelques instants via /api/corners/diagnostic?refresh=1.';
    case 'NOT_TESTED_YET':
      return 'Lancez /api/corners/diagnostic?refresh=1 pour tester réellement la connexion API-Football v3.';
    case null:
    case undefined:
    case 'OK':
      return 'Aucune action requise : la source réelle API-Football v3 répond normalement.';
    default:
      return detail
        ? `Vérifiez la réponse API-Football v3 : ${detail}`
        : 'Vérifiez la configuration API_FOOTBALL_KEY et l’état du compte sur dashboard.api-football.com.';
  }
}

export function getCornersCandidateSeasons(explicitSeason?: number | null): number[] {
  if (typeof explicitSeason === 'number' && Number.isInteger(explicitSeason) && explicitSeason >= 2015 && explicitSeason <= 2035) {
    return [explicitSeason];
  }
  const now = new Date();
  const year = now.getUTCFullYear();
  const month = now.getUTCMonth(); // 0-indexed (6 = July)
  const primary = month >= 6 ? year : year - 1;
  return [primary, primary - 1];
}

export function sanitizeApiFootballKey(rawKey?: string | null): {
  key: string | null;
  cleaned: boolean;
  hasStrayWhitespace: boolean;
  rawLength: number;
  length: number;
  tokenFingerprint: string | null;
} {
  if (!rawKey) {
    return { key: null, cleaned: false, hasStrayWhitespace: false, rawLength: 0, length: 0, tokenFingerprint: null };
  }
  const rawStr = String(rawKey);
  const hasStrayWhitespace = /[\s\u00A0\u200B-\u200D\uFEFF]/.test(rawStr);
  let val = rawStr.replace(/[\u00A0\u200B-\u200D\uFEFF\r\n\t]+/g, '').trim();
  const initialVal = val;
  val = val.replace(/^['"`]+|['"`]+$/g, '').trim();
  val = val.replace(/^(?:(?:x-apisports-key|x-rapidapi-key|api[-_ ]?football[-_ ]?key|api[-_ ]?key)\s*[:=]\s*|bearer\s+)/i, '').trim();
  val = val.replace(/^['"`]+|['"`]+$/g, '').trim();
  const isPlaceholder = !val || /^<(.*)>$/.test(val) || /^(?:MY_API_KEY|YOUR_API_KEY|CHANGE_ME|REPLACE_ME)$/i.test(val);
  if (isPlaceholder || val.length < 16) {
    return { key: null, cleaned: val !== initialVal, hasStrayWhitespace, rawLength: rawStr.length, length: 0, tokenFingerprint: null };
  }
  return {
    key: val,
    cleaned: val !== initialVal,
    hasStrayWhitespace,
    rawLength: rawStr.length,
    length: val.length,
    tokenFingerprint: computeTokenFingerprint(val)
  };
}

function resolveApiFootballKeyMeta() {
  const meta = sanitizeApiFootballKey(process.env.API_FOOTBALL_KEY);
  syncCornersRuntimeFingerprint(meta.tokenFingerprint);
  return meta;
}

export function readApiFootballRateLimitHeaders(headers?: { get(name: string): string | null } | null): {
  limitDay: number | null;
  remaining: number | null;
  current: number | null;
} {
  if (!headers || typeof headers.get !== 'function') {
    return { limitDay: null, remaining: null, current: null };
  }
  const rawLimit = headers.get('x-ratelimit-requests-limit') || headers.get('X-RateLimit-requests-Limit');
  const rawRem = headers.get('x-ratelimit-requests-remaining') || headers.get('X-RateLimit-requests-Remaining');
  const limitDay = rawLimit && /^\d+$/.test(rawLimit.trim()) ? Number(rawLimit.trim()) : null;
  const remaining = rawRem && /^\d+$/.test(rawRem.trim()) ? Number(rawRem.trim()) : null;
  const current = limitDay !== null && remaining !== null ? Math.max(0, limitDay - remaining) : null;
  return { limitDay, remaining, current };
}

/**
 * Retourne l'état de la source externe réelle de statistiques de corners (sans exposer aucune clé).
 */
export function getCornersProviderStatus() {
  const keyMeta = resolveApiFootballKeyMeta();
  const isValidConfigured = Boolean(keyMeta.key);
  const baseUrl = String(process.env.API_FOOTBALL_BASE_URL || 'https://v3.football.api-sports.io').trim().replace(/\/+$/, '');
  const hasUpstreamError = Boolean(cornersRuntimeStats.lastErrorCode);
  const exactCause = !isValidConfigured ? 'API_KEY_MISSING' : cornersRuntimeStats.lastErrorCode;
  const statusLabel = !isValidConfigured
    ? 'DONNÉES INDISPONIBLES'
    : hasUpstreamError
      ? 'DONNÉES INDISPONIBLES'
      : cornersRuntimeStats.lastVerifiedConnected === true
        ? 'CONNECTÉ'
        : 'CONFIGURÉ (non testé)';
  const message = !isValidConfigured
    ? 'DONNÉES INDISPONIBLES : football-data.org API V4 ne fournit pas les statistiques de corners. Configurez API_FOOTBALL_KEY côté serveur (Render) pour activer la source réelle API-Football v3.'
    : cornersRuntimeStats.lastErrorCode === 'ACCOUNT_SUSPENDED'
      ? 'DONNÉES INDISPONIBLES : compte API-Football v3 suspendu. Vérifiez ou réactivez l’abonnement sur dashboard.api-football.com puis mettez à jour API_FOOTBALL_KEY sur Render.'
      : hasUpstreamError
        ? `DONNÉES INDISPONIBLES : erreur API-Football v3 (${cornersRuntimeStats.lastErrorCode})${cornersRuntimeStats.lastError ? ` — ${cornersRuntimeStats.lastError}` : ''}.`
        : cornersRuntimeStats.lastVerifiedConnected === true
          ? 'Connexion API-Football v3 vérifiée côté serveur pour les statistiques réelles de corners (cache 30 min actif).'
          : 'Clé API_FOOTBALL_KEY présente côté serveur (connexion réelle non encore testée — lancez /api/corners/diagnostic?refresh=1).';

  const diagnosticCause = exactCause || (cornersRuntimeStats.lastVerifiedConnected ? 'OK' : 'NOT_TESTED_YET');
  const actionRequired = buildCornersActionRequired(diagnosticCause, cornersRuntimeStats.lastError);
  const availMeta = computeCornersAvailabilityMeta(isValidConfigured, exactCause, cornersRuntimeStats.lastVerifiedConnected);

  return {
    configured: isValidConfigured,
    keyPresent: isValidConfigured,
    keyLength: keyMeta.length,
    rawLength: keyMeta.rawLength,
    hasStrayWhitespace: keyMeta.hasStrayWhitespace,
    hadQuotesOrPrefixCleaned: keyMeta.cleaned,
    tokenFingerprint: keyMeta.tokenFingerprint,
    connected: isValidConfigured && !hasUpstreamError ? cornersRuntimeStats.lastVerifiedConnected : false,
    statusLabel,
    displayMessage: availMeta.displayMessage,
    availabilityState: availMeta.availabilityState,
    isSuspended: availMeta.isSuspended,
    nextRetryAtUtc: availMeta.nextRetryAtUtc,
    renderFreeCompatible: availMeta.renderFreeCompatible,
    dedicatedIpRequired: availMeta.dedicatedIpRequired,
    rateLimitPolicy: availMeta.rateLimitPolicy,
    errorCode: exactCause,
    provider: isValidConfigured ? 'API-Football v3' : null,
    recommendedSource: 'API-Football v3 (v3.football.api-sports.io)',
    envVarName: 'API_FOOTBALL_KEY',
    baseUrl,
    primarySourceSupportsCorners: false,
    primarySource: 'football-data.org API V4',
    cacheTtlMinutes: Math.round(CORNERS_CACHE_TTL_MS / 60000),
    cacheStats: {
      apiCalls: cornersRuntimeStats.apiCalls,
      cacheHits: cornersRuntimeStats.cacheHits,
      lastFetchAtUtc: cornersRuntimeStats.lastFetchAtUtc,
      lastCheckedAtUtc: cornersRuntimeStats.lastCheckedAtUtc,
      lastError: cornersRuntimeStats.lastError,
      lastErrorCode: cornersRuntimeStats.lastErrorCode,
      lastHttpStatus: cornersRuntimeStats.lastHttpStatus,
      lastEndpoint: cornersRuntimeStats.lastEndpoint,
      lastPaging: cornersRuntimeStats.lastPaging,
      quotaCurrent: cornersRuntimeStats.quotaCurrent,
      quotaLimitDay: cornersRuntimeStats.quotaLimitDay,
      quotaRemaining: cornersRuntimeStats.quotaRemaining,
      quotaExhausted: cornersRuntimeStats.quotaExhausted
    },
    diagnosticSummary: {
      keyConfigured: isValidConfigured,
      availabilityState: availMeta.availabilityState,
      isSuspended: availMeta.isSuspended,
      displayMessage: availMeta.displayMessage,
      nextRetryAtUtc: availMeta.nextRetryAtUtc,
      renderFreeCompatible: true,
      dedicatedIpRequired: false,
      apiResponse: {
        httpStatus: cornersRuntimeStats.lastHttpStatus,
        endpoint: cornersRuntimeStats.lastEndpoint,
        errors: cornersRuntimeStats.lastUpstreamErrors,
        plan: cornersRuntimeStats.lastPlan,
        active: cornersRuntimeStats.lastSubscriptionActive,
        quotaCurrent: cornersRuntimeStats.quotaCurrent,
        quotaLimitDay: cornersRuntimeStats.quotaLimitDay,
        quotaRemaining: cornersRuntimeStats.quotaRemaining,
        quotaExhausted: cornersRuntimeStats.quotaExhausted,
        paging: cornersRuntimeStats.lastPaging
      },
      matchesFound: cornersRuntimeStats.lastMatchesFound,
      cornersRetrieved: cornersRuntimeStats.lastCornersRetrieved,
      seasonsChecked: cornersRuntimeStats.lastSeasonsChecked,
      exactCause: diagnosticCause,
      actionRequired
    },
    supportedLines: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5],
    requestedLabels: [
      'Plus de 6.5 corners',
      'Moins de 6.5 corners',
      'Plus de 7.5 corners',
      'Moins de 7.5 corners',
      'Plus de 8.5 corners',
      'Moins de 8.5 corners',
      'Plus de 9.5 corners',
      'Moins de 9.5 corners',
      'Plus de 10.5 corners',
      'Moins de 10.5 corners',
      'Plus de 11.5 corners',
      'Moins de 11.5 corners'
    ],
    message
  };
}

function parseApiFootballErrors(errors: any): string | null {
  if (!errors) return null;
  if (Array.isArray(errors)) {
    const msgs = errors.map((e) => String(e || '').trim()).filter(Boolean);
    return msgs.length > 0 ? msgs.join(' ; ') : null;
  }
  if (typeof errors === 'object') {
    const entries = Object.entries(errors)
      .map(([k, v]) => (v ? `${k}: ${String(v).trim()}` : ''))
      .filter(Boolean);
    return entries.length > 0 ? entries.join(' ; ') : null;
  }
  const s = String(errors).trim();
  return s || null;
}

function classifyApiFootballError(httpStatus: number | null, errText: string | null): { code: string; message: string; transient: boolean } {
  const low = String(errText || '').toLowerCase();
  if (httpStatus === 429 || low.includes('request limit') || low.includes('quota') || low.includes('rate limit') || low.includes('too many requests')) {
    return { code: 'QUOTA_EXCEEDED', message: errText || `Quota API-Football v3 atteint (HTTP ${httpStatus ?? 429}).`, transient: true };
  }
  if (low.includes('suspended')) {
    return {
      code: 'ACCOUNT_SUSPENDED',
      message: errText || 'Compte API-Football v3 suspendu. Vérifiez votre abonnement sur https://dashboard.api-football.com et mettez à jour API_FOOTBALL_KEY sur Render.',
      transient: false
    };
  }
  if (low.includes('last parameter') || (low.includes('plan') && low.includes('last'))) {
    return {
      code: 'PLAN_RESTRICTED_LAST_PARAM',
      message: errText || 'Plan API-Football v3 : le paramètre last= n’est pas disponible (bascule automatique vers ?season=).',
      transient: false
    };
  }
  if (httpStatus === 401 || httpStatus === 403 || low.includes('api key') || low.includes('token') || low.includes('access')) {
    return { code: 'INVALID_API_KEY', message: errText || `Clé API-Football v3 invalide ou non autorisée (HTTP ${httpStatus ?? 401}).`, transient: false };
  }
  if (httpStatus && httpStatus >= 500) {
    return { code: 'UPSTREAM_ERROR', message: errText || `Serveur API-Football v3 indisponible (HTTP ${httpStatus}).`, transient: true };
  }
  if (httpStatus && httpStatus >= 400) {
    return { code: `HTTP_${httpStatus}`, message: errText || `Erreur HTTP ${httpStatus} API-Football v3.`, transient: true };
  }
  if (errText) {
    return { code: 'API_ERROR', message: `Erreur API-Football v3 : ${errText}`, transient: true };
  }
  return { code: 'NETWORK_ERROR', message: 'Impossible de joindre API-Football v3 (timeout ou réseau).', transient: true };
}

export function parseStrictCornerCount(val: any): number | null {
  if (typeof val === 'number') {
    return Number.isInteger(val) && val >= 0 ? val : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isInteger(n) && n >= 0 ? n : null;
    }
  }
  return null;
}

function readApiFootballStatByNames(statsList: any, names: string[]): number | null {
  if (!Array.isArray(statsList)) return null;
  const targets = names.map((n) => n.trim().toLowerCase().replace(/\s+/g, ' '));
  const entry = statsList.find((st: any) => {
    const t = String(st?.type || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return targets.includes(t);
  });
  return entry ? parseStrictCornerCount(entry.value) : null;
}

export function parseStrictPercentage(val: any): number | null {
  if (typeof val === 'number') {
    return Number.isFinite(val) && val >= 0 && val <= 100 ? Number(val.toFixed(1)) : null;
  }
  if (typeof val === 'string') {
    const trimmed = val.trim().replace('%', '').replace(',', '.').trim();
    if (/^\d+(?:\.\d+)?$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isFinite(n) && n >= 0 && n <= 100 ? Number(n.toFixed(1)) : null;
    }
  }
  return null;
}

function readApiFootballPctByNames(statsList: any, names: string[]): number | null {
  if (!Array.isArray(statsList)) return null;
  const targets = names.map((n) => n.trim().toLowerCase().replace(/\s+/g, ' '));
  const entry = statsList.find((st: any) => {
    const t = String(st?.type || '').trim().toLowerCase().replace(/\s+/g, ' ');
    return targets.includes(t);
  });
  return entry ? parseStrictPercentage(entry.value) : null;
}

/**
 * Extrait strictement les corners (« Corner Kicks ») et statistiques secondaires d'une réponse
 * API-Football v3 /fixtures/statistics. Détecte les écarts d'ID équipe et lit les corners HT uniquement
 * si l'API fournit explicitement une ventilation 1ère mi-temps (zéro division par 2).
 */
export function extractCornerStatsFromApiFootballResponse(
  rows: any[],
  teamId: number
): {
  mismatch: boolean;
  cornersFor: number | null;
  cornersAgainst: number | null;
  cornersFirstHalfFor: number | null;
  cornersFirstHalfAgainst: number | null;
  shotsFor: number | null;
  shotsAgainst: number | null;
  shotsOnTargetFor: number | null;
  shotsOnTargetAgainst: number | null;
  yellowCardsFor: number | null;
  yellowCardsAgainst: number | null;
  possessionPctFor: number | null;
  possessionPctAgainst: number | null;
} {
  const empty = {
    mismatch: false,
    cornersFor: null,
    cornersAgainst: null,
    cornersFirstHalfFor: null,
    cornersFirstHalfAgainst: null,
    shotsFor: null,
    shotsAgainst: null,
    shotsOnTargetFor: null,
    shotsOnTargetAgainst: null,
    yellowCardsFor: null,
    yellowCardsAgainst: null,
    possessionPctFor: null,
    possessionPctAgainst: null
  };
  if (!Array.isArray(rows) || rows.length < 2) return empty;
  const targetId = Number(teamId);
  const ownRow = rows.find((r: any) => Number(r?.team?.id) === targetId);
  if (!ownRow) {
    return { ...empty, mismatch: true };
  }
  const oppRow = rows.find((r: any) => Number(r?.team?.id) !== targetId);

  const cornerNames = ['corner kicks', 'corner kick', 'corners'];
  const htCornerNames = [
    '1st half corner kicks',
    'first half corner kicks',
    'corner kicks (1st half)',
    'corner kicks 1st half'
  ];

  const extractHtForRow = (row: any): number | null => {
    if (!row) return null;
    if (Array.isArray(row.statistics_first_half)) {
      const v = readApiFootballStatByNames(row.statistics_first_half, cornerNames);
      if (v !== null) return v;
    }
    const inlineHt = readApiFootballStatByNames(row.statistics, htCornerNames);
    if (inlineHt !== null) return inlineHt;
    if (Array.isArray(row.statistics)) {
      const htEntry = row.statistics.find((st: any) => {
        const halfTag = String(st?.half || st?.period || '').trim().toLowerCase();
        const typeNorm = String(st?.type || '').trim().toLowerCase().replace(/\s+/g, ' ');
        return (halfTag === '1st' || halfTag === '1h' || halfTag === 'first') && cornerNames.includes(typeNorm);
      });
      if (htEntry) return parseStrictCornerCount(htEntry.value);
    }
    return null;
  };

  return {
    mismatch: false,
    cornersFor: readApiFootballStatByNames(ownRow.statistics, cornerNames),
    cornersAgainst: oppRow ? readApiFootballStatByNames(oppRow.statistics, cornerNames) : null,
    cornersFirstHalfFor: extractHtForRow(ownRow),
    cornersFirstHalfAgainst: oppRow ? extractHtForRow(oppRow) : null,
    shotsFor: readApiFootballStatByNames(ownRow.statistics, ['total shots']),
    shotsAgainst: oppRow ? readApiFootballStatByNames(oppRow.statistics, ['total shots']) : null,
    shotsOnTargetFor: readApiFootballStatByNames(ownRow.statistics, ['shots on goal', 'shots on target']),
    shotsOnTargetAgainst: oppRow ? readApiFootballStatByNames(oppRow.statistics, ['shots on goal', 'shots on target']) : null,
    yellowCardsFor: readApiFootballStatByNames(ownRow.statistics, ['yellow cards']),
    yellowCardsAgainst: oppRow ? readApiFootballStatByNames(oppRow.statistics, ['yellow cards']) : null,
    possessionPctFor: readApiFootballPctByNames(ownRow.statistics, ['ball possession', 'possession']),
    possessionPctAgainst: oppRow ? readApiFootballPctByNames(oppRow.statistics, ['ball possession', 'possession']) : null
  };
}

function normalizeTeamLookup(name: string): string {
  return String(name || '')
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/\b(fc|cf|sc|ac|as|afc|cfc|ssc|ogc|us|rc|rb|sv|bv|cd|ud|sd|fk|sk)\b/g, ' ')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function pickBestApiFootballTeam(rows: any[], queryName: string): { id: number; name: string } | null {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const qNorm = normalizeTeamLookup(queryName);
  const qRaw = String(queryName || '').toLowerCase().trim();
  const qTokens = qNorm.split(' ').filter((t) => t.length >= 2);
  const exact = rows.find((r) => String(r?.team?.name || '').toLowerCase().trim() === qRaw);
  const normMatch = !exact ? rows.find((r) => normalizeTeamLookup(r?.team?.name || '') === qNorm) : null;
  const partialMatch = !exact && !normMatch && qNorm.length >= 3
    ? rows.find((r) => {
        const tn = normalizeTeamLookup(r?.team?.name || '');
        if (!tn) return false;
        return tn.includes(qNorm) || qNorm.includes(tn);
      })
    : null;
  const tokenOverlap = !exact && !normMatch && !partialMatch && qTokens.length > 0
    ? rows.find((r) => {
        const tTokens = normalizeTeamLookup(r?.team?.name || '').split(' ').filter(Boolean);
        return qTokens.every((qt) => tTokens.includes(qt));
      })
    : null;
  const chosen = exact || normMatch || partialMatch || tokenOverlap || null;
  if (!chosen) return null;
  const id = Number(chosen?.team?.id);
  if (!Number.isInteger(id) || id <= 0) return null;
  return { id, name: String(chosen?.team?.name || queryName) };
}

function sortAndDedupeFixturesDesc(fixtures: any[]): any[] {
  const seen = new Set<number>();
  const valid: any[] = [];
  for (const fx of fixtures || []) {
    const fxId = Number(fx?.fixture?.id);
    if (!Number.isInteger(fxId) || fxId <= 0 || seen.has(fxId)) continue;
    const shortStatus = String(fx?.fixture?.status?.short || '').trim().toUpperCase();
    if (shortStatus && !FINISHED_FIXTURE_STATUSES.has(shortStatus)) continue;
    seen.add(fxId);
    valid.push(fx);
  }
  valid.sort((a, b) => {
    const ta = typeof a?.fixture?.timestamp === 'number' ? a.fixture.timestamp : Date.parse(a?.fixture?.date || '') / 1000 || 0;
    const tb = typeof b?.fixture?.timestamp === 'number' ? b.fixture.timestamp : Date.parse(b?.fixture?.date || '') / 1000 || 0;
    return tb - ta;
  });
  return valid;
}

/**
 * Adaptateur serveur réel API-Football v3 avec cache par équipe (30 min, 5 min négatif, 2 min erreur transitoire),
 * lecture des headers de quota, bascule automatique ?last= → ?season= (pagination incluse),
 * extraction stricte « Corner Kicks » (+ HT si fourni), et court-circuit en cas de compte suspendu / quota épuisé.
 * Retourne strictement null si la clé serveur API_FOOTBALL_KEY est absente.
 * Aucune statistique fictive n'est jamais inventée.
 */
export async function fetchExternalCornersSamples(
  homeTeamName: string,
  awayTeamName: string,
  options?: {
    bypassCache?: boolean;
    homeTeamId?: number | null;
    awayTeamId?: number | null;
    season?: number | null;
    includeFirstHalf?: boolean;
  }
): Promise<ExternalCornersFetchResult | null> {
  const keyMeta = resolveApiFootballKeyMeta();
  const apiKey = keyMeta.key;
  if (!apiKey) return null;
  const status = getCornersProviderStatus();

  // Respecter les limites du compte gratuit : court-circuit si compte suspendu/quota épuisé encore en cooldown
  if (!options?.bypassCache && cornersRuntimeStats.blockedUntilMs && cornersRuntimeStats.blockedUntilMs > Date.now()) {
    cornersRuntimeStats.cacheHits++;
    const errCode = cornersRuntimeStats.lastErrorCode || 'TEMPORARILY_UNAVAILABLE';
    const errMsg = cornersRuntimeStats.lastError || CORNERS_UNAVAILABLE_DISPLAY_MSG;
    return {
      home: [],
      away: [],
      sourceName: 'API-Football v3 (cache cooldown)',
      cacheHit: true,
      updatedAtUtc: cornersRuntimeStats.lastCheckedAtUtc || new Date().toISOString(),
      reasonCode: errCode,
      unavailableReason: `${CORNERS_UNAVAILABLE_DISPLAY_MSG} (${errMsg})`
    };
  }

  const safeFetchJson = async (
    url: string,
    endpointLabel: string
  ): Promise<{
    data: any | null;
    errorCode: string | null;
    errorMessage: string | null;
    transient: boolean;
    httpStatus: number | null;
    paging: { current: number; total: number } | null;
  }> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 8000);
    cornersRuntimeStats.apiCalls++;
    cornersRuntimeStats.lastFetchAtUtc = new Date().toISOString();
    cornersRuntimeStats.lastEndpoint = endpointLabel;
    try {
      const resp = await fetch(url, {
        headers: { 'x-apisports-key': apiKey },
        signal: ctrl.signal
      });
      cornersRuntimeStats.lastHttpStatus = resp.status;
      const rl = readApiFootballRateLimitHeaders(resp.headers);
      if (rl.limitDay !== null) cornersRuntimeStats.quotaLimitDay = rl.limitDay;
      if (rl.remaining !== null) {
        cornersRuntimeStats.quotaRemaining = rl.remaining;
        cornersRuntimeStats.quotaExhausted = rl.remaining <= 0;
      }
      if (rl.current !== null) cornersRuntimeStats.quotaCurrent = rl.current;

      const json: any = await resp.json().catch(() => null);
      const paging = json?.paging && typeof json.paging.current === 'number' && typeof json.paging.total === 'number'
        ? { current: json.paging.current, total: json.paging.total }
        : null;
      cornersRuntimeStats.lastPaging = paging;

      if (!resp.ok) {
        const apiErr = parseApiFootballErrors(json?.errors);
        const cls = classifyApiFootballError(resp.status, apiErr);
        cornersRuntimeStats.lastUpstreamErrors = json?.errors || null;
        cornersRuntimeStats.lastError = cls.message;
        cornersRuntimeStats.lastErrorCode = cls.code;
        if (CORNERS_FATAL_AUTH_CODES.has(cls.code)) cornersRuntimeStats.lastVerifiedConnected = false;
        if (cls.code === 'QUOTA_EXCEEDED') cornersRuntimeStats.quotaExhausted = true;
        recordCornersCooldown(cls.code);
        return { data: null, errorCode: cls.code, errorMessage: cls.message, transient: cls.transient, httpStatus: resp.status, paging };
      }
      const apiErr = parseApiFootballErrors(json?.errors);
      if (apiErr) {
        const cls = classifyApiFootballError(resp.status, apiErr);
        cornersRuntimeStats.lastUpstreamErrors = json?.errors || null;
        if (cls.code !== 'PLAN_RESTRICTED_LAST_PARAM') {
          cornersRuntimeStats.lastError = cls.message;
          cornersRuntimeStats.lastErrorCode = cls.code;
          if (CORNERS_FATAL_AUTH_CODES.has(cls.code)) cornersRuntimeStats.lastVerifiedConnected = false;
          if (cls.code === 'QUOTA_EXCEEDED') cornersRuntimeStats.quotaExhausted = true;
          recordCornersCooldown(cls.code);
        }
        return { data: null, errorCode: cls.code, errorMessage: cls.message, transient: cls.transient, httpStatus: resp.status, paging };
      }
      cornersRuntimeStats.lastUpstreamErrors = null;
      cornersRuntimeStats.lastError = null;
      cornersRuntimeStats.lastErrorCode = null;
      cornersRuntimeStats.lastVerifiedConnected = true;
      cornersRuntimeStats.blockedUntilMs = null;
      return { data: json, errorCode: null, errorMessage: null, transient: false, httpStatus: resp.status, paging };
    } catch (err: any) {
      const msg = err?.name === 'AbortError'
        ? 'Délai dépassé (timeout 8s) vers API-Football v3.'
        : (err?.message || 'Erreur réseau vers API-Football v3.');
      cornersRuntimeStats.lastHttpStatus = null;
      cornersRuntimeStats.lastUpstreamErrors = null;
      cornersRuntimeStats.lastError = msg;
      cornersRuntimeStats.lastErrorCode = 'NETWORK_ERROR';
      return { data: null, errorCode: 'NETWORK_ERROR', errorMessage: msg, transient: true, httpStatus: null, paging: null };
    } finally {
      clearTimeout(timer);
    }
  };

  const explicitSeason = typeof options?.season === 'number' && Number.isInteger(options.season) ? options.season : null;
  const includeFirstHalf = options?.includeFirstHalf === true;

  const fetchTeamCornersCached = async (
    teamName: string,
    explicitTeamId?: number | null
  ): Promise<{ samples: CornerSample[]; cacheHit: boolean; updatedAtUtc: string; resolution: CornersTeamResolutionEntry }> => {
    const cleanName = String(teamName || '').trim();
    const hasExplicitId = typeof explicitTeamId === 'number' && Number.isInteger(explicitTeamId) && explicitTeamId > 0;
    if (!hasExplicitId && cleanName.length < 2) {
      return {
        samples: [],
        cacheHit: false,
        updatedAtUtc: new Date().toISOString(),
        resolution: { query: cleanName, id: null, name: null, reasonCode: 'INVALID_TEAM_NAME', reason: 'Nom d’équipe invalide pour la recherche API-Football v3.' }
      };
    }

    const cacheKey = `corners_v2_${hasExplicitId ? `id_${explicitTeamId}` : cleanName.toLowerCase().replace(/[^a-z0-9]+/g, '_')}_s_${explicitSeason || 'auto'}_ht_${includeFirstHalf ? '1' : '0'}`;
    if (!options?.bypassCache) {
      const cached = getCached(cacheKey, CORNERS_CACHE_TTL_MS);
      if (cached && Array.isArray(cached.samples)) {
        cornersRuntimeStats.cacheHits++;
        return {
          samples: cached.samples,
          cacheHit: true,
          updatedAtUtc: cached.updatedAtUtc || new Date().toISOString(),
          resolution: cached.resolution || { query: cleanName, id: hasExplicitId ? explicitTeamId! : null, name: null }
        };
      }
    }

    return runDeduplicated(cacheKey, async () => {
      const updatedAtUtc = new Date().toISOString();
      let picked: { id: number; name: string } | null = null;
      let candidatesCount = 0;
      let lastMethodUsed: CornersTeamResolutionEntry['lastMethodUsed'] = null;

      if (hasExplicitId) {
        picked = { id: explicitTeamId!, name: cleanName || `Team #${explicitTeamId}` };
        lastMethodUsed = 'direct_id';
      } else {
        const searchRes = await safeFetchJson(`${status.baseUrl}/teams?search=${encodeURIComponent(cleanName)}`, '/teams?search=...');
        if (!searchRes.data) {
          const resEntry: CornersTeamResolutionEntry = {
            query: cleanName,
            id: null,
            name: null,
            candidatesCount: 0,
            reasonCode: searchRes.errorCode || 'NETWORK_ERROR',
            reason: searchRes.errorMessage || 'Échec de recherche de l’équipe sur API-Football v3.'
          };
          setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry }, searchRes.transient ? CORNERS_ERR_CACHE_TTL_MS : CORNERS_NEG_CACHE_TTL_MS);
          return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry };
        }
        const rows = Array.isArray(searchRes.data?.response) ? searchRes.data.response : [];
        candidatesCount = rows.length;
        picked = pickBestApiFootballTeam(rows, cleanName);
        if (!picked) {
          const resEntry: CornersTeamResolutionEntry = {
            query: cleanName,
            id: null,
            name: null,
            candidatesCount,
            reasonCode: 'TEAM_NOT_FOUND',
            reason: `Équipe « ${cleanName} » introuvable dans API-Football v3 (${candidatesCount} candidat(s) évalué(s)).`
          };
          setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry }, CORNERS_NEG_CACHE_TTL_MS);
          return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry };
        }
      }

      const seasonsChecked: number[] = [];
      let fixturesPaging: { current: number; total: number } | null = null;
      let rawFixtures: any[] = [];
      let lastFixturesErrCode: string | null = null;
      let lastFixturesErrMsg: string | null = null;

      // 1) Essai rapide via ?last=15 (sauf si une saison précise est demandée)
      if (!explicitSeason) {
        const lastRes = await safeFetchJson(
          `${status.baseUrl}/fixtures?team=${picked.id}&status=FT&last=15`,
          `/fixtures?team=${picked.id}&status=FT&last=15`
        );
        if (lastRes.data) {
          fixturesPaging = lastRes.paging;
          rawFixtures = sortAndDedupeFixturesDesc(lastRes.data?.response || []);
          lastMethodUsed = 'last';
          for (const fx of rawFixtures) {
            const s = Number(fx?.league?.season);
            if (Number.isInteger(s) && !seasonsChecked.includes(s)) seasonsChecked.push(s);
          }
        } else {
          lastFixturesErrCode = lastRes.errorCode;
          lastFixturesErrMsg = lastRes.errorMessage;
          if (CORNERS_FATAL_AUTH_CODES.has(String(lastRes.errorCode || ''))) {
            const resEntry: CornersTeamResolutionEntry = {
              query: cleanName,
              id: picked.id,
              name: picked.name,
              candidatesCount,
              reasonCode: lastRes.errorCode,
              reason: lastRes.errorMessage
            };
            setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry }, CORNERS_NEG_CACHE_TTL_MS);
            return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry };
          }
        }
      }

      // 2) Repli automatique par saison (+ page 2 max si pagination) si last= non supporté ou insuffisant
      if (rawFixtures.length < 5) {
        const candidateSeasons = getCornersCandidateSeasons(explicitSeason);
        const collected = [...rawFixtures];
        for (const s of candidateSeasons) {
          if (!seasonsChecked.includes(s)) seasonsChecked.push(s);
          const seasonRes = await safeFetchJson(
            `${status.baseUrl}/fixtures?team=${picked.id}&season=${s}&status=FT`,
            `/fixtures?team=${picked.id}&season=${s}&status=FT`
          );
          if (!seasonRes.data) {
            lastFixturesErrCode = seasonRes.errorCode;
            lastFixturesErrMsg = seasonRes.errorMessage;
            if (CORNERS_FATAL_AUTH_CODES.has(String(seasonRes.errorCode || ''))) break;
            continue;
          }
          lastMethodUsed = 'season_fallback';
          fixturesPaging = seasonRes.paging;
          const pageRows = Array.isArray(seasonRes.data?.response) ? seasonRes.data.response : [];
          collected.push(...pageRows);

          if (seasonRes.paging && seasonRes.paging.total > 1 && pageRows.length > 0) {
            const nextPageRes = await safeFetchJson(
              `${status.baseUrl}/fixtures?team=${picked.id}&season=${s}&status=FT&page=2`,
              `/fixtures?team=${picked.id}&season=${s}&status=FT&page=2`
            );
            if (nextPageRes.data) {
              fixturesPaging = nextPageRes.paging || fixturesPaging;
              collected.push(...(Array.isArray(nextPageRes.data?.response) ? nextPageRes.data.response : []));
            }
          }

          rawFixtures = sortAndDedupeFixturesDesc(collected);
          if (rawFixtures.length >= 10) break;
        }
      }

      if (rawFixtures.length === 0) {
        const errCode = lastFixturesErrCode && lastFixturesErrCode !== 'PLAN_RESTRICTED_LAST_PARAM'
          ? lastFixturesErrCode
          : 'NO_FINISHED_FIXTURES';
        const resEntry: CornersTeamResolutionEntry = {
          query: cleanName,
          id: picked.id,
          name: picked.name,
          candidatesCount,
          seasonsChecked,
          lastMethodUsed,
          fixturesPaging,
          fixturesFound: 0,
          fixturesChecked: 0,
          fixturesWithCorners: 0,
          homeFixturesWithCorners: 0,
          awayFixturesWithCorners: 0,
          firstHalfCornersCount: 0,
          reasonCode: errCode,
          reason: lastFixturesErrMsg && errCode !== 'NO_FINISHED_FIXTURES'
            ? lastFixturesErrMsg
            : `Aucun match terminé retourné par API-Football v3 pour ${picked.name} (saisons : ${seasonsChecked.join(', ') || 'auto'}).`
        };
        setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry }, CORNERS_NEG_CACHE_TTL_MS);
        return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry };
      }

      // Prioriser les 5 derniers matchs à domicile et les 5 derniers matchs à l'extérieur (plafond 12 requêtes stats par équipe)
      const homeFixtures = rawFixtures.filter((fx) => Number(fx?.teams?.home?.id) === picked!.id).slice(0, 6);
      const awayFixtures = rawFixtures.filter((fx) => Number(fx?.teams?.away?.id) === picked!.id).slice(0, 6);
      const prioritized: any[] = [];
      const pickedIds = new Set<number>();
      for (const fx of [...homeFixtures.slice(0, 5), ...awayFixtures.slice(0, 5), ...rawFixtures]) {
        const fxId = Number(fx?.fixture?.id);
        if (!Number.isInteger(fxId) || pickedIds.has(fxId)) continue;
        pickedIds.add(fxId);
        prioritized.push(fx);
        if (prioritized.length >= 12) break;
      }

      const samples: CornerSample[] = [];
      let statsErrCode: string | null = null;
      let statsErrMsg: string | null = null;
      let fixturesChecked = 0;
      let teamIdMismatchCount = 0;
      let homeFixturesWithCorners = 0;
      let awayFixturesWithCorners = 0;
      let firstHalfCornersCount = 0;

      for (const fx of prioritized) {
        const fxId = Number(fx?.fixture?.id);
        if (!Number.isInteger(fxId) || fxId <= 0) continue;
        fixturesChecked++;

        const statsUrl = `${status.baseUrl}/fixtures/statistics?fixture=${fxId}${includeFirstHalf ? '&half=true' : ''}`;
        const statsRes = await safeFetchJson(statsUrl, `/fixtures/statistics?fixture=${fxId}${includeFirstHalf ? '&half=true' : ''}`);
        if (!statsRes.data) {
          statsErrCode = statsRes.errorCode;
          statsErrMsg = statsRes.errorMessage;
          if (CORNERS_FATAL_AUTH_CODES.has(String(statsRes.errorCode || ''))) break;
          continue;
        }
        const rows = Array.isArray(statsRes.data?.response) ? statsRes.data.response : [];
        if (rows.length < 2) continue;

        const parsed = extractCornerStatsFromApiFootballResponse(rows, picked.id);
        if (parsed.mismatch) {
          teamIdMismatchCount++;
          continue;
        }

        const fxHomeId = Number(fx?.teams?.home?.id);
        const fxAwayId = Number(fx?.teams?.away?.id);
        const isHome = Number.isInteger(fxHomeId) && Number.isInteger(fxAwayId)
          ? fxHomeId === picked.id
          : undefined;
        const fxSeason = Number(fx?.league?.season);

        if (parsed.cornersFor !== null) {
          if (isHome === true) homeFixturesWithCorners++;
          if (isHome === false) awayFixturesWithCorners++;
          if (parsed.cornersFirstHalfFor !== null) firstHalfCornersCount++;

          samples.push({
            fixtureId: fxId,
            cornersFor: parsed.cornersFor,
            ...(parsed.cornersAgainst !== null ? { cornersAgainst: parsed.cornersAgainst } : {}),
            ...(parsed.cornersFirstHalfFor !== null ? { cornersFirstHalfFor: parsed.cornersFirstHalfFor } : {}),
            ...(parsed.cornersFirstHalfAgainst !== null ? { cornersFirstHalfAgainst: parsed.cornersFirstHalfAgainst } : {}),
            ...(isHome !== undefined ? { isHome } : {}),
            ...(Number.isInteger(fxSeason) ? { season: fxSeason } : {}),
            ...(Number.isInteger(Number(fx?.league?.id)) ? { leagueId: Number(fx.league.id) } : {}),
            ...(fx?.league?.name ? { leagueName: String(fx.league.name) } : {}),
            ...(fx?.fixture?.date ? { matchDate: String(fx.fixture.date) } : {}),
            ...(Number.isInteger(fxHomeId) ? { homeTeamId: fxHomeId } : {}),
            ...(fx?.teams?.home?.name ? { homeTeamName: String(fx.teams.home.name) } : {}),
            ...(Number.isInteger(fxAwayId) ? { awayTeamId: fxAwayId } : {}),
            ...(fx?.teams?.away?.name ? { awayTeamName: String(fx.teams.away.name) } : {}),
            scoreHome: typeof fx?.goals?.home === 'number' ? fx.goals.home : null,
            scoreAway: typeof fx?.goals?.away === 'number' ? fx.goals.away : null,
            ...(parsed.shotsFor !== null ? { shotsFor: parsed.shotsFor } : {}),
            ...(parsed.shotsAgainst !== null ? { shotsAgainst: parsed.shotsAgainst } : {}),
            ...(parsed.shotsOnTargetFor !== null ? { shotsOnTargetFor: parsed.shotsOnTargetFor } : {}),
            ...(parsed.shotsOnTargetAgainst !== null ? { shotsOnTargetAgainst: parsed.shotsOnTargetAgainst } : {}),
            ...(parsed.yellowCardsFor !== null ? { yellowCardsFor: parsed.yellowCardsFor } : {}),
            ...(parsed.yellowCardsAgainst !== null ? { yellowCardsAgainst: parsed.yellowCardsAgainst } : {}),
            ...(parsed.possessionPctFor !== null ? { possessionPctFor: parsed.possessionPctFor } : {}),
            ...(parsed.possessionPctAgainst !== null ? { possessionPctAgainst: parsed.possessionPctAgainst } : {})
          });
        }

        if (homeFixturesWithCorners >= 5 && awayFixturesWithCorners >= 5) break;
        if (samples.length >= 10) break;
      }

      const reasonCode = samples.length >= 3
        ? null
        : (statsErrCode || (teamIdMismatchCount > 0 && samples.length === 0 ? 'TEAM_ID_MISMATCH' : 'CORNERS_NOT_PROVIDED'));
      const reason = samples.length >= 3
        ? null
        : (statsErrMsg ||
          (teamIdMismatchCount > 0 && samples.length === 0
            ? `Écart d'ID équipe détecté entre /teams (${picked.id}) et /fixtures/statistics pour ${picked.name}.`
            : `API-Football v3 ne fournit pas assez de statistiques « Corner Kicks » pour ${picked.name} (${samples.length}/${fixturesChecked} matchs avec corners).`));

      const resEntry: CornersTeamResolutionEntry = {
        query: cleanName,
        id: picked.id,
        name: picked.name,
        candidatesCount,
        seasonsChecked,
        lastMethodUsed,
        fixturesPaging,
        fixturesFound: rawFixtures.length,
        fixturesChecked,
        fixturesWithCorners: samples.length,
        homeFixturesWithCorners,
        awayFixturesWithCorners,
        firstHalfCornersCount,
        teamIdMismatchCount,
        reasonCode,
        reason
      };
      const ttl = samples.length >= 3
        ? CORNERS_CACHE_TTL_MS
        : (statsErrCode ? CORNERS_ERR_CACHE_TTL_MS : CORNERS_NEG_CACHE_TTL_MS);
      setCached(cacheKey, { samples, updatedAtUtc, resolution: resEntry }, ttl);
      return { samples, cacheHit: false, updatedAtUtc, resolution: resEntry };
    });
  };

  try {
    // Exécuter la 1ère équipe d'abord pour éviter de gaspiller le quota si le compte est suspendu ou épuisé
    const homeRes = await fetchTeamCornersCached(homeTeamName, options?.homeTeamId);
    const homeFatal = CORNERS_FATAL_AUTH_CODES.has(String(homeRes.resolution.reasonCode || ''));
    const awayRes = homeFatal
      ? {
          samples: [] as CornerSample[],
          cacheHit: false,
          updatedAtUtc: homeRes.updatedAtUtc,
          resolution: {
            query: String(awayTeamName || '').trim(),
            id: typeof options?.awayTeamId === 'number' ? options.awayTeamId : null,
            name: null,
            reasonCode: homeRes.resolution.reasonCode,
            reason: homeRes.resolution.reason
          } as CornersTeamResolutionEntry
        }
      : await fetchTeamCornersCached(awayTeamName, options?.awayTeamId);

    const seasonsSet = new Set<number>([
      ...(homeRes.resolution.seasonsChecked || []),
      ...(awayRes.resolution.seasonsChecked || [])
    ]);
    cornersRuntimeStats.lastSeasonsChecked = Array.from(seasonsSet).sort((a, b) => b - a);
    cornersRuntimeStats.lastMatchesFound = {
      home: homeRes.resolution.fixturesFound || 0,
      away: awayRes.resolution.fixturesFound || 0,
      total: (homeRes.resolution.fixturesFound || 0) + (awayRes.resolution.fixturesFound || 0),
      homeAtHome: homeRes.resolution.homeFixturesWithCorners || 0,
      awayAtAway: awayRes.resolution.awayFixturesWithCorners || 0
    };
    cornersRuntimeStats.lastCornersRetrieved = {
      home: homeRes.samples.length,
      away: awayRes.samples.length,
      total: homeRes.samples.length + awayRes.samples.length,
      firstHalfHome: homeRes.resolution.firstHalfCornersCount || 0,
      firstHalfAway: awayRes.resolution.firstHalfCornersCount || 0
    };

    const reasonCode = homeRes.samples.length < 3
      ? (homeRes.resolution.reasonCode || 'INSUFFICIENT_CORNERS_DATA')
      : awayRes.samples.length < 3
        ? (awayRes.resolution.reasonCode || 'INSUFFICIENT_CORNERS_DATA')
        : null;
    const reasons: string[] = [];
    if (homeRes.samples.length < 3 && homeRes.resolution.reason) reasons.push(homeRes.resolution.reason);
    if (awayRes.samples.length < 3 && awayRes.resolution.reason && awayRes.resolution.reason !== homeRes.resolution.reason) {
      reasons.push(awayRes.resolution.reason);
    }

    return {
      home: homeRes.samples,
      away: awayRes.samples,
      sourceName: 'API-Football v3 (données réelles)',
      cacheHit: homeRes.cacheHit && awayRes.cacheHit,
      updatedAtUtc: homeRes.updatedAtUtc >= awayRes.updatedAtUtc ? homeRes.updatedAtUtc : awayRes.updatedAtUtc,
      reasonCode,
      unavailableReason: reasons.length > 0 ? reasons.join(' | ') : null,
      teamResolution: {
        home: homeRes.resolution,
        away: awayRes.resolution
      }
    };
  } catch (err: any) {
    return {
      home: [],
      away: [],
      sourceName: 'API-Football v3 (données réelles)',
      cacheHit: false,
      updatedAtUtc: new Date().toISOString(),
      reasonCode: 'NETWORK_ERROR',
      unavailableReason: err?.message || 'Erreur inattendue lors de la récupération des corners API-Football v3.'
    };
  }
}

/**
 * Diagnostic serveur API-Football v3 (sans exposer API_FOOTBALL_KEY).
 * Vérifie la connexion réelle (/status), le quota restant, la réponse API exacte et optionnellement
 * les corners reçus pour 2 équipes (?home=...&away=..., ?homeId=..., ?awayId=..., ?season=..., ?half=1).
 */
export async function diagnoseCornersProvider(options?: {
  home?: string;
  away?: string;
  homeTeamId?: number | null;
  awayTeamId?: number | null;
  season?: number | null;
  includeFirstHalf?: boolean;
  bypassCache?: boolean;
}) {
  const keyMeta = resolveApiFootballKeyMeta();
  const providerMeta = getCornersProviderStatus();
  const checkedAtUtc = new Date().toISOString();
  if (!keyMeta.key) {
    cornersRuntimeStats.lastVerifiedConnected = false;
    cornersRuntimeStats.lastCheckedAtUtc = checkedAtUtc;
    const actionRequired = buildCornersActionRequired('API_KEY_MISSING');
    return {
      status: 'UNAVAILABLE',
      success: false,
      connected: false,
      configured: false,
      keyPresent: false,
      keyLength: 0,
      rawLength: keyMeta.rawLength,
      hasStrayWhitespace: keyMeta.hasStrayWhitespace,
      hadQuotesOrPrefixCleaned: keyMeta.cleaned,
      tokenFingerprint: null,
      statusLabel: 'DONNÉES INDISPONIBLES',
      errorCode: 'API_KEY_MISSING',
      provider: null,
      recommendedSource: providerMeta.recommendedSource,
      envVarName: 'API_FOOTBALL_KEY',
      primarySource: providerMeta.primarySource,
      cacheTtlMinutes: providerMeta.cacheTtlMinutes,
      cacheStats: getCornersProviderStatus().cacheStats,
      diagnosticSummary: {
        keyConfigured: false,
        apiResponse: null,
        matchesFound: { home: 0, away: 0, total: 0, homeAtHome: 0, awayAtAway: 0 },
        cornersRetrieved: { home: 0, away: 0, total: 0, firstHalfHome: 0, firstHalfAway: 0 },
        seasonsChecked: [],
        exactCause: 'API_KEY_MISSING',
        actionRequired
      },
      checkedAtUtc,
      message: 'API_FOOTBALL_KEY absente sur le serveur. Aucune requête envoyée à API-Football v3 et aucune donnée de corners inventée.'
    };
  }

  const apiKey = keyMeta.key;
  const home = String(options?.home || '').trim();
  const away = String(options?.away || '').trim();
  const hasTeamQuery = (home.length >= 2 || Boolean(options?.homeTeamId)) && (away.length >= 2 || Boolean(options?.awayTeamId));

  // Protéger les limites du compte gratuit : réutiliser le diagnostic /status en cache si encore frais
  const statusAgeMs = cornersRuntimeStats.lastStatusCheckedAtMs ? Date.now() - cornersRuntimeStats.lastStatusCheckedAtMs : Infinity;
  const isBlockedActive = Boolean(cornersRuntimeStats.blockedUntilMs && cornersRuntimeStats.blockedUntilMs > Date.now());
  if (!options?.bypassCache && !hasTeamQuery && cornersRuntimeStats.lastStatusDiagnostic && (isBlockedActive || statusAgeMs < CORNERS_STATUS_CACHE_TTL_MS)) {
    cornersRuntimeStats.cacheHits++;
    const cachedAvail = computeCornersAvailabilityMeta(true, cornersRuntimeStats.lastErrorCode, cornersRuntimeStats.lastVerifiedConnected);
    return {
      ...cornersRuntimeStats.lastStatusDiagnostic,
      cacheHit: true,
      displayMessage: cachedAvail.displayMessage,
      availabilityState: cachedAvail.availabilityState,
      isSuspended: cachedAvail.isSuspended,
      nextRetryAtUtc: cachedAvail.nextRetryAtUtc,
      cacheStats: getCornersProviderStatus().cacheStats
    };
  }

  let upstreamStatus: any = null;
  let connected = false;
  let statusError: string | null = null;
  let statusErrorCode: string | null = null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 8000);
  cornersRuntimeStats.apiCalls++;
  cornersRuntimeStats.lastFetchAtUtc = checkedAtUtc;
  cornersRuntimeStats.lastCheckedAtUtc = checkedAtUtc;
  cornersRuntimeStats.lastStatusCheckedAtMs = Date.now();
  cornersRuntimeStats.lastEndpoint = '/status';
  try {
    const resp = await fetch(`${providerMeta.baseUrl}/status`, {
      headers: { 'x-apisports-key': apiKey },
      signal: ctrl.signal
    });
    cornersRuntimeStats.lastHttpStatus = resp.status;
    const rl = readApiFootballRateLimitHeaders(resp.headers);
    if (rl.limitDay !== null) cornersRuntimeStats.quotaLimitDay = rl.limitDay;
    if (rl.remaining !== null) cornersRuntimeStats.quotaRemaining = rl.remaining;

    const json: any = await resp.json().catch(() => null);
    const apiErrText = parseApiFootballErrors(json?.errors);
    if (resp.ok && json && !apiErrText) {
      const current = typeof json?.response?.requests?.current === 'number' ? json.response.requests.current : rl.current;
      const limitDay = typeof json?.response?.requests?.limit_day === 'number' ? json.response.requests.limit_day : rl.limitDay;
      const remaining = current !== null && limitDay !== null ? Math.max(0, limitDay - current) : rl.remaining;
      const quotaExhausted = remaining !== null && remaining <= 0;
      const plan = json?.response?.subscription?.plan || null;
      const active = json?.response?.subscription?.active ?? null;
      cornersRuntimeStats.quotaCurrent = current;
      cornersRuntimeStats.quotaLimitDay = limitDay;
      cornersRuntimeStats.quotaRemaining = remaining;
      cornersRuntimeStats.quotaExhausted = quotaExhausted;
      cornersRuntimeStats.lastPlan = plan;
      cornersRuntimeStats.lastSubscriptionActive = active;
      cornersRuntimeStats.lastUpstreamErrors = null;
      connected = !quotaExhausted;
      if (quotaExhausted) {
        statusErrorCode = 'QUOTA_EXCEEDED';
        statusError = `Quota journalier API-Football v3 épuisé (${current}/${limitDay}).`;
        cornersRuntimeStats.lastErrorCode = statusErrorCode;
        cornersRuntimeStats.lastError = statusError;
        recordCornersCooldown(statusErrorCode);
      } else {
        cornersRuntimeStats.lastErrorCode = null;
        cornersRuntimeStats.lastError = null;
        recordCornersCooldown(null);
      }
      upstreamStatus = {
        httpStatus: resp.status,
        plan,
        active,
        requestsCurrent: current,
        requestsLimitDay: limitDay,
        quotaRemaining: remaining,
        quotaExhausted,
        errors: json?.errors || null
      };
    } else {
      const cls = classifyApiFootballError(resp.status, apiErrText);
      statusErrorCode = cls.code;
      statusError = cls.message;
      cornersRuntimeStats.lastErrorCode = cls.code;
      cornersRuntimeStats.lastError = cls.message;
      cornersRuntimeStats.lastUpstreamErrors = json?.errors || null;
      if (cls.code === 'QUOTA_EXCEEDED') cornersRuntimeStats.quotaExhausted = true;
      recordCornersCooldown(cls.code);
      upstreamStatus = {
        httpStatus: resp.status,
        ...(apiErrText ? { errors: json?.errors } : {})
      };
    }
  } catch (err: any) {
    statusErrorCode = 'NETWORK_ERROR';
    statusError = err?.name === 'AbortError' ? 'Timeout 8s vers API-Football v3 (/status).' : (err?.message || 'NETWORK_ERROR');
    cornersRuntimeStats.lastHttpStatus = null;
    cornersRuntimeStats.lastUpstreamErrors = null;
    cornersRuntimeStats.lastErrorCode = statusErrorCode;
    cornersRuntimeStats.lastError = statusError;
    recordCornersCooldown(statusErrorCode);
  } finally {
    clearTimeout(timer);
  }
  cornersRuntimeStats.lastVerifiedConnected = connected;

  let sampleCheck: any = null;

  if (hasTeamQuery) {
    if (!connected && CORNERS_FATAL_AUTH_CODES.has(String(statusErrorCode || ''))) {
      sampleCheck = {
        homeTeam: home || `Team #${options?.homeTeamId}`,
        awayTeam: away || `Team #${options?.awayTeamId}`,
        cacheHit: false,
        skippedReason: `Requêtes de matchs annulées car /status a retourné ${statusErrorCode} (économie de quota).`,
        teamResolution: null,
        samplesReceived: { home: [], away: [] },
        analysis: computeCornersAnalysis([], [], 'API-Football v3', {
          reasonCode: statusErrorCode,
          unavailableReason: statusError
        })
      };
    } else {
      const fetched = await fetchExternalCornersSamples(home, away, {
        bypassCache: options?.bypassCache,
        homeTeamId: options?.homeTeamId,
        awayTeamId: options?.awayTeamId,
        season: options?.season,
        includeFirstHalf: options?.includeFirstHalf
      });
      if (fetched) {
        const analysis = computeCornersAnalysis(fetched.home, fetched.away, fetched.sourceName, {
          cacheHit: fetched.cacheHit,
          updatedAtUtc: fetched.updatedAtUtc,
          unavailableReason: fetched.unavailableReason,
          reasonCode: fetched.reasonCode,
          teamResolution: fetched.teamResolution
        });
        sampleCheck = {
          homeTeam: home || fetched.teamResolution?.home.name || `Team #${options?.homeTeamId}`,
          awayTeam: away || fetched.teamResolution?.away.name || `Team #${options?.awayTeamId}`,
          cacheHit: fetched.cacheHit,
          teamResolution: fetched.teamResolution || null,
          samplesReceived: {
            home: fetched.home,
            away: fetched.away
          },
          analysis
        };
      }
    }
  }

  const effectiveCause = statusErrorCode || sampleCheck?.analysis?.reasonCode || (connected ? 'OK' : 'UNKNOWN_ERROR');
  const actionRequired = buildCornersActionRequired(effectiveCause, statusError || sampleCheck?.analysis?.note);
  const availMeta = computeCornersAvailabilityMeta(true, statusErrorCode || sampleCheck?.analysis?.reasonCode || null, connected);

  const diagResult = {
    status: connected ? 'OK' : 'ERROR',
    success: connected,
    connected,
    cacheHit: false,
    configured: true,
    keyPresent: true,
    keyLength: keyMeta.length,
    rawLength: keyMeta.rawLength,
    hasStrayWhitespace: keyMeta.hasStrayWhitespace,
    hadQuotesOrPrefixCleaned: keyMeta.cleaned,
    tokenFingerprint: keyMeta.tokenFingerprint,
    statusLabel: connected ? 'CONNECTÉ' : 'DONNÉES INDISPONIBLES',
    displayMessage: availMeta.displayMessage,
    availabilityState: availMeta.availabilityState,
    isSuspended: availMeta.isSuspended,
    nextRetryAtUtc: availMeta.nextRetryAtUtc,
    renderFreeCompatible: availMeta.renderFreeCompatible,
    dedicatedIpRequired: availMeta.dedicatedIpRequired,
    rateLimitPolicy: availMeta.rateLimitPolicy,
    provider: 'API-Football v3',
    envVarName: 'API_FOOTBALL_KEY',
    primarySource: providerMeta.primarySource,
    cacheTtlMinutes: providerMeta.cacheTtlMinutes,
    cacheStats: getCornersProviderStatus().cacheStats,
    upstreamStatus,
    diagnosticSummary: {
      keyConfigured: true,
      availabilityState: availMeta.availabilityState,
      isSuspended: availMeta.isSuspended,
      displayMessage: availMeta.displayMessage,
      nextRetryAtUtc: availMeta.nextRetryAtUtc,
      renderFreeCompatible: true,
      dedicatedIpRequired: false,
      apiResponse: upstreamStatus,
      matchesFound: sampleCheck?.teamResolution
        ? {
            home: sampleCheck.teamResolution.home?.fixturesFound || 0,
            away: sampleCheck.teamResolution.away?.fixturesFound || 0,
            total: (sampleCheck.teamResolution.home?.fixturesFound || 0) + (sampleCheck.teamResolution.away?.fixturesFound || 0),
            homeAtHome: sampleCheck.teamResolution.home?.homeFixturesWithCorners || 0,
            awayAtAway: sampleCheck.teamResolution.away?.awayFixturesWithCorners || 0
          }
        : cornersRuntimeStats.lastMatchesFound,
      cornersRetrieved: sampleCheck
        ? {
            home: sampleCheck.samplesReceived?.home?.length || 0,
            away: sampleCheck.samplesReceived?.away?.length || 0,
            total: (sampleCheck.samplesReceived?.home?.length || 0) + (sampleCheck.samplesReceived?.away?.length || 0),
            firstHalfHome: sampleCheck.teamResolution?.home?.firstHalfCornersCount || 0,
            firstHalfAway: sampleCheck.teamResolution?.away?.firstHalfCornersCount || 0
          }
        : cornersRuntimeStats.lastCornersRetrieved,
      seasonsChecked: sampleCheck?.teamResolution
        ? Array.from(new Set([...(sampleCheck.teamResolution.home?.seasonsChecked || []), ...(sampleCheck.teamResolution.away?.seasonsChecked || [])])).sort((a, b) => b - a)
        : cornersRuntimeStats.lastSeasonsChecked,
      exactCause: effectiveCause,
      actionRequired
    },
    ...(statusErrorCode ? { errorCode: statusErrorCode } : {}),
    ...(statusError ? { error: statusError } : {}),
    ...(sampleCheck ? { sampleCheck } : {}),
    checkedAtUtc,
    message: connected
      ? 'Connexion API-Football v3 vérifiée côté serveur.'
      : `${CORNERS_UNAVAILABLE_DISPLAY_MSG} (${statusError || 'erreur API'}).`
  };
  const { sampleCheck: _ignoredSample, ...statusOnlyCopy } = diagResult;
  cornersRuntimeStats.lastStatusDiagnostic = statusOnlyCopy;
  return diagResult;
}

/**
 * Moteur statistique indépendant de Poisson pour les corners.
 * N'utilise JAMAIS les buts ni aucune approximation inventée.
 * Retourne strictement "DONNÉES INDISPONIBLES" avec le motif précis tant que les données historiques
 * réelles et vérifiées de corners ne sont pas disponibles (< 3 matchs par équipe).
 * Exploite la ventilation domicile/extérieur dès que >= 3 matchs Dom (hôte) et >= 3 matchs Ext (visiteur) sont réels.
 * N'active les corners 1ère mi-temps QUE si l'API fournit de véritables données HT (>= 3 matchs par équipe).
 */
export function computeCornersAnalysis(
  homeCornerSamples: Array<CornerSample>,
  awayCornerSamples: Array<CornerSample>,
  sourceName = 'football-data.org API V4',
  meta?: {
    cacheHit?: boolean;
    updatedAtUtc?: string;
    unavailableReason?: string | null;
    reasonCode?: string | null;
    teamResolution?: { home?: CornersTeamResolutionEntry; away?: CornersTeamResolutionEntry } | null;
  }
): CornersAnalysisResult {
  const providerMeta = getCornersProviderStatus();
  const updatedAtUtc = meta?.updatedAtUtc || new Date().toISOString();
  const dedupeAndValidate = (arr: Array<CornerSample>) => {
    const seenIds = new Set<number>();
    const out: CornerSample[] = [];
    for (const s of arr || []) {
      if (!s || !Number.isInteger(s.cornersFor) || s.cornersFor < 0) continue;
      if (s.cornersAgainst !== undefined && (!Number.isInteger(s.cornersAgainst) || s.cornersAgainst < 0)) continue;
      if (typeof s.fixtureId === 'number' && Number.isInteger(s.fixtureId)) {
        if (seenIds.has(s.fixtureId)) continue;
        seenIds.add(s.fixtureId);
      }
      out.push(s);
      if (out.length >= 10) break;
    }
    return out;
  };
  const validHome = dedupeAndValidate(homeCornerSamples);
  const validAway = dedupeAndValidate(awayCornerSamples);

  const cornerLines = [6.5, 7.5, 8.5, 9.5, 10.5, 11.5];

  const buildFirstHalfCorners = (): CornersFirstHalfResult => {
    const hHtFor = validHome.filter((s) => Number.isInteger(s.cornersFirstHalfFor) && (s.cornersFirstHalfFor as number) >= 0);
    const aHtFor = validAway.filter((s) => Number.isInteger(s.cornersFirstHalfFor) && (s.cornersFirstHalfFor as number) >= 0);
    if (hHtFor.length < 3 || aHtFor.length < 3) {
      return {
        available: false,
        statusLabel: 'Données insuffisantes',
        expectedTotal: null,
        note: `Données insuffisantes : ventilation officielle des corners 1ère mi-temps indisponible (${hHtFor.length}M Dom, ${aHtFor.length}M Ext avec HT — jamais calculé en divisant les corners finaux par 2).`
      };
    }
    const mean = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
    const hHtAg = hHtFor.map((s) => s.cornersFirstHalfAgainst).filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0);
    const aHtAg = aHtFor.map((s) => s.cornersFirstHalfAgainst).filter((v): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0);
    const hMean = mean(hHtFor.map((s) => s.cornersFirstHalfFor as number));
    const aMean = mean(aHtFor.map((s) => s.cornersFirstHalfFor as number));
    const lamHtH = hHtAg.length >= 3 && aHtAg.length >= 3 ? (hMean + mean(aHtAg)) / 2 : hMean;
    const lamHtA = hHtAg.length >= 3 && aHtAg.length >= 3 ? (aMean + mean(hHtAg)) / 2 : aMean;
    const lamHtTot = lamHtH + lamHtA;
    const htLines: CornerMarketLine[] = [2.5, 3.5, 4.5, 5.5].map((line) => {
      const underExact = poissonCdf(Math.floor(line), lamHtTot);
      const overExact = Math.max(0, Math.min(1, 1 - underExact));
      const underPct = Number((underExact * 100).toFixed(1));
      const overPct = Number((100 - underPct).toFixed(1));
      return { line, overRaw: overExact * 100, underRaw: underExact * 100, overPct, underPct };
    });
    return {
      available: true,
      statusLabel: 'Disponible (HT officiel)',
      expectedHome: Number(lamHtH.toFixed(2)),
      expectedAway: Number(lamHtA.toFixed(2)),
      expectedTotal: Number(lamHtTot.toFixed(2)),
      sampleHome: hHtFor.length,
      sampleAway: aHtFor.length,
      overUnderLines: htLines,
      note: `Corners 1ère mi-temps calculés uniquement sur données HT officielles (${hHtFor.length}M Dom, ${aHtFor.length}M Ext).`
    };
  };

  const firstHalfCornersPayload = buildFirstHalfCorners();

  if (validHome.length < 3 || validAway.length < 3) {
    const resolvedReasonCode = meta?.reasonCode || (providerMeta.configured ? 'INSUFFICIENT_CORNERS_DATA' : 'API_KEY_MISSING');
    const fallbackReason = providerMeta.configured
      ? `Données indisponibles : historique réel de corners insuffisant (${validHome.length}/5 Dom, ${validAway.length}/5 Ext). Aucune statistique inventée.`
      : 'Données indisponibles : football-data.org API V4 ne fournit pas les statistiques historiques de corners (aucune donnée inventée). Intégration prête côté serveur via API-Football v3 (API_FOOTBALL_KEY).';
    const unavailableReliabilityExplanation =
      resolvedReasonCode === 'API_KEY_MISSING'
        ? 'Confiance indisponible : la clé serveur API_FOOTBALL_KEY n’est pas configurée pour récupérer les statistiques réelles de corners.'
        : resolvedReasonCode === 'ACCOUNT_SUSPENDED'
          ? 'Confiance indisponible : le compte API-Football v3 est actuellement suspendu (réactivez-le sur dashboard.api-football.com puis mettez à jour API_FOOTBALL_KEY sur Render).'
          : resolvedReasonCode === 'QUOTA_EXCEEDED'
            ? 'Confiance indisponible : le quota API-Football v3 est temporairement épuisé.'
            : resolvedReasonCode === 'INVALID_API_KEY'
              ? 'Confiance indisponible : la clé serveur API-Football v3 a été refusée.'
              : resolvedReasonCode === 'TEAM_ID_MISMATCH'
                ? 'Confiance indisponible : écart d’identifiant équipe entre /teams et /fixtures/statistics.'
                : `Confiance indisponible : minimum 3 matchs terminés avec corners requis par équipe (${validHome.length}/5 Dom, ${validAway.length}/5 Ext actuellement).`;
    return {
      available: false,
      insufficientData: true,
      status: 'UNAVAILABLE',
      statusLabel: 'DONNÉES INDISPONIBLES',
      source: sourceName,
      providerConfigured: providerMeta.configured,
      recommendedSource: providerMeta.recommendedSource,
      envVarName: providerMeta.envVarName,
      reliability: 'Indisponible',
      reliabilityExplanation: unavailableReliabilityExplanation,
      calculationBasis: null,
      homeWindowUsed: validHome.length,
      awayWindowUsed: validAway.length,
      dataDistinction: {
        official: 'Aucune statistique officielle de corners disponible pour cette affiche.',
        estimated: 'Aucune estimation calculée (zéro donnée inventée).'
      },
      firstHalfCorners: firstHalfCornersPayload,
      sampleHome: validHome.length,
      sampleAway: validAway.length,
      updatedAtUtc,
      ...(meta?.cacheHit !== undefined ? { cacheHit: meta.cacheHit } : {}),
      reasonCode: resolvedReasonCode,
      teamResolution: meta?.teamResolution || null,
      teamAverages: null,
      expectedCorners: null,
      overUnderLines: [],
      requestedMarkets: [],
      mostCorners: null,
      extraStats: null,
      note: meta?.unavailableReason ? `Données indisponibles : ${meta.unavailableReason}` : fallbackReason,
      disclaimer: 'Estimations statistiques uniquement — jamais une garantie. Aucun calcul de corners n’est généré sans historique réel vérifié.'
    };
  }

  const avg = (arr: number[]) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const computeVenueStats = (samples: CornerSample[]): TeamCornerAverages => {
    const forAll = samples.map((s) => s.cornersFor);
    const agAll = samples.filter((s) => typeof s.cornersAgainst === 'number').map((s) => s.cornersAgainst as number);
    const homeSamples = samples.filter((s) => s.isHome === true);
    const awaySamples = samples.filter((s) => s.isHome === false);
    const homeAg = homeSamples.filter((s) => typeof s.cornersAgainst === 'number').map((s) => s.cornersAgainst as number);
    const awayAg = awaySamples.filter((s) => typeof s.cornersAgainst === 'number').map((s) => s.cornersAgainst as number);
    return {
      avgFor: Number(avg(forAll).toFixed(2)),
      avgAgainst: agAll.length > 0 ? Number(avg(agAll).toFixed(2)) : null,
      matchesCount: samples.length,
      avgForHome: homeSamples.length > 0 ? Number(avg(homeSamples.map((s) => s.cornersFor)).toFixed(2)) : null,
      avgAgainstHome: homeAg.length > 0 ? Number(avg(homeAg).toFixed(2)) : null,
      homeMatchesCount: homeSamples.length,
      avgForAway: awaySamples.length > 0 ? Number(avg(awaySamples.map((s) => s.cornersFor)).toFixed(2)) : null,
      avgAgainstAway: awayAg.length > 0 ? Number(avg(awayAg).toFixed(2)) : null,
      awayMatchesCount: awaySamples.length
    };
  };

  // Utiliser la fenêtre spécifique domicile (équipe A) / extérieur (équipe B) dès que >= 3 matchs réels sont présents par lieu
  const homeVenueSamples = validHome.filter((s) => s.isHome === true).slice(0, 5);
  const awayVenueSamples = validAway.filter((s) => s.isHome === false).slice(0, 5);
  const useVenueSpecific = homeVenueSamples.length >= 3 && awayVenueSamples.length >= 3;
  const activeHomeWindow = useVenueSpecific ? homeVenueSamples : validHome;
  const activeAwayWindow = useVenueSpecific ? awayVenueSamples : validAway;

  const hForAvg = avg(activeHomeWindow.map((s) => s.cornersFor));
  const aForAvg = avg(activeAwayWindow.map((s) => s.cornersFor));
  const hAgainstArr = activeHomeWindow.filter((s) => typeof s.cornersAgainst === 'number').map((s) => s.cornersAgainst as number);
  const aAgainstArr = activeAwayWindow.filter((s) => typeof s.cornersAgainst === 'number').map((s) => s.cornersAgainst as number);

  const lambdaHome = hAgainstArr.length >= 3 && aAgainstArr.length >= 3
    ? (hForAvg + avg(aAgainstArr)) / 2
    : hForAvg;
  const lambdaAway = hAgainstArr.length >= 3 && aAgainstArr.length >= 3
    ? (aForAvg + avg(hAgainstArr)) / 2
    : aForAvg;
  const lambdaTotal = lambdaHome + lambdaAway;

  const overUnderLines: CornerMarketLine[] = cornerLines.map((line) => {
    const underExact = poissonCdf(Math.floor(line), lambdaTotal);
    const overExact = Math.max(0, Math.min(1, 1 - underExact));
    const underPct = Number((underExact * 100).toFixed(1));
    const overPct = Number((100 - underPct).toFixed(1));
    return {
      line,
      overRaw: overExact * 100,
      underRaw: underExact * 100,
      overPct,
      underPct
    };
  });

  const findLine = (line: number) => overUnderLines.find((l) => l.line === line)!;
  const requestedMarkets: RequestedMarketEntry[] = [
    { key: 'over_6_5', label: 'Plus de 6.5 corners', line: 6.5, side: 'OVER', probabilityPct: findLine(6.5).overPct },
    { key: 'under_6_5', label: 'Moins de 6.5 corners', line: 6.5, side: 'UNDER', probabilityPct: findLine(6.5).underPct },
    { key: 'over_7_5', label: 'Plus de 7.5 corners', line: 7.5, side: 'OVER', probabilityPct: findLine(7.5).overPct },
    { key: 'under_7_5', label: 'Moins de 7.5 corners', line: 7.5, side: 'UNDER', probabilityPct: findLine(7.5).underPct },
    { key: 'over_8_5', label: 'Plus de 8.5 corners', line: 8.5, side: 'OVER', probabilityPct: findLine(8.5).overPct },
    { key: 'under_8_5', label: 'Moins de 8.5 corners', line: 8.5, side: 'UNDER', probabilityPct: findLine(8.5).underPct },
    { key: 'over_9_5', label: 'Plus de 9.5 corners', line: 9.5, side: 'OVER', probabilityPct: findLine(9.5).overPct },
    { key: 'under_9_5', label: 'Moins de 9.5 corners', line: 9.5, side: 'UNDER', probabilityPct: findLine(9.5).underPct },
    { key: 'over_10_5', label: 'Plus de 10.5 corners', line: 10.5, side: 'OVER', probabilityPct: findLine(10.5).overPct },
    { key: 'under_10_5', label: 'Moins de 10.5 corners', line: 10.5, side: 'UNDER', probabilityPct: findLine(10.5).underPct },
    { key: 'over_11_5', label: 'Plus de 11.5 corners', line: 11.5, side: 'OVER', probabilityPct: findLine(11.5).overPct },
    { key: 'under_11_5', label: 'Moins de 11.5 corners', line: 11.5, side: 'UNDER', probabilityPct: findLine(11.5).underPct }
  ];

  const minSample = Math.min(activeHomeWindow.length, activeAwayWindow.length);
  const reliability: CornersAnalysisResult['reliability'] =
    minSample >= 5 ? 'Élevée' : minSample >= 4 ? 'Modérée' : 'Limitée';
  const basisLabel = useVenueSpecific ? 'spécifique domicile/extérieur' : 'globale réelle (lieu mixte)';
  const reliabilityExplanation =
    reliability === 'Élevée'
      ? `Échantillon complet (${basisLabel}) : ${activeHomeWindow.length}/5 matchs Dom et ${activeAwayWindow.length}/5 matchs Ext vérifiés avec corners officiels. Moyennes exploitables (estimation statistique, jamais une garantie).`
      : reliability === 'Modérée'
        ? `Échantillon partiel (${basisLabel}) : ${activeHomeWindow.length}/5 matchs Dom et ${activeAwayWindow.length}/5 matchs Ext vérifiés. Tendance cohérente mais sensible à un match atypique.`
        : `Échantillon réduit (${basisLabel}) : ${activeHomeWindow.length}/5 matchs Dom et ${activeAwayWindow.length}/5 matchs Ext vérifiés. Prudence recommandée, dispersion statistique plus élevée.`;

  const computeMostOutcome = (lamH: number, lamA: number, maxK = 35): MostOutcomePoisson => {
    const safeH = Math.max(0, lamH);
    const safeA = Math.max(0, lamA);
    const pmfH: number[] = [];
    const pmfA: number[] = [];
    let pH = Math.exp(-safeH);
    let pA = Math.exp(-safeA);
    for (let k = 0; k <= maxK; k++) {
      if (k > 0) {
        pH *= safeH / k;
        pA *= safeA / k;
      }
      pmfH.push(pH);
      pmfA.push(pA);
    }
    let win1 = 0;
    let draw = 0;
    let win2 = 0;
    for (let i = 0; i <= maxK; i++) {
      for (let j = 0; j <= maxK; j++) {
        const prob = pmfH[i] * pmfA[j];
        if (i > j) win1 += prob;
        else if (i === j) draw += prob;
        else win2 += prob;
      }
    }
    const norm = win1 + draw + win2 || 1;
    const homeWinPct = Number(((win1 / norm) * 100).toFixed(1));
    const drawPct = Number(((draw / norm) * 100).toFixed(1));
    const awayWinPct = Number((100 - homeWinPct - drawPct).toFixed(1));
    return {
      homeWinPct,
      drawPct,
      awayWinPct,
      sumCheckPct: Number((homeWinPct + drawPct + awayWinPct).toFixed(1))
    };
  };

  const buildSecondaryPoisson = (
    key: 'shots' | 'shotsOnTarget' | 'yellowCards',
    label: string,
    forField: 'shotsFor' | 'shotsOnTargetFor' | 'yellowCardsFor',
    againstField: 'shotsAgainst' | 'shotsOnTargetAgainst' | 'yellowCardsAgainst',
    lines: number[],
    maxK: number
  ): SecondaryPoissonStatResult | null => {
    const hFor = validHome.map((s) => s[forField]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const aFor = validAway.map((s) => s[forField]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    if (hFor.length < 3 || aFor.length < 3) return null;
    const hAg = validHome.map((s) => s[againstField]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const aAg = validAway.map((s) => s[againstField]).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0);
    const hForAvg = avg(hFor);
    const aForAvg = avg(aFor);
    const lamH = hAg.length >= 3 && aAg.length >= 3 ? (hForAvg + avg(aAg)) / 2 : hForAvg;
    const lamA = hAg.length >= 3 && aAg.length >= 3 ? (aForAvg + avg(hAg)) / 2 : aForAvg;
    const lamTot = lamH + lamA;
    const ouLines: CornerMarketLine[] = lines.map((line) => {
      const underExact = poissonCdf(Math.floor(line), lamTot);
      const overExact = Math.max(0, Math.min(1, 1 - underExact));
      const underPct = Number((underExact * 100).toFixed(1));
      const overPct = Number((100 - underPct).toFixed(1));
      return { line, overRaw: overExact * 100, underRaw: underExact * 100, overPct, underPct };
    });
    return {
      key,
      label,
      sampleHome: hFor.length,
      sampleAway: aFor.length,
      teamAverages: {
        home: { avgFor: Number(hForAvg.toFixed(2)), avgAgainst: hAg.length > 0 ? Number(avg(hAg).toFixed(2)) : null, matchesCount: hFor.length },
        away: { avgFor: Number(aForAvg.toFixed(2)), avgAgainst: aAg.length > 0 ? Number(avg(aAg).toFixed(2)) : null, matchesCount: aFor.length }
      },
      expected: {
        home: Number(lamH.toFixed(2)),
        away: Number(lamA.toFixed(2)),
        total: Number(lamTot.toFixed(2))
      },
      overUnderLines: ouLines,
      mostPct: computeMostOutcome(lamH, lamA, maxK)
    };
  };

  const mostCorners = computeMostOutcome(lambdaHome, lambdaAway, 35);
  const shotsStat = buildSecondaryPoisson('shots', 'Tirs', 'shotsFor', 'shotsAgainst', [19.5, 22.5, 24.5, 26.5, 28.5], 45);
  const sotStat = buildSecondaryPoisson('shotsOnTarget', 'Tirs cadrés', 'shotsOnTargetFor', 'shotsOnTargetAgainst', [6.5, 7.5, 8.5, 9.5, 10.5], 30);
  const ycStat = buildSecondaryPoisson('yellowCards', 'Cartons jaunes', 'yellowCardsFor', 'yellowCardsAgainst', [2.5, 3.5, 4.5, 5.5], 20);
  const hPoss = validHome.map((s) => s.possessionPctFor).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
  const aPoss = validAway.map((s) => s.possessionPctFor).filter((v): v is number => typeof v === 'number' && Number.isFinite(v) && v >= 0 && v <= 100);
  const possessionStat = (hPoss.length >= 3 && aPoss.length >= 3)
    ? {
        available: true,
        homeAvgPct: Number(avg(hPoss).toFixed(1)),
        awayAvgPct: Number(avg(aPoss).toFixed(1)),
        sampleHome: hPoss.length,
        sampleAway: aPoss.length,
        source: sourceName
      }
    : null;
  const extraStats = (shotsStat || sotStat || ycStat || possessionStat)
    ? { shots: shotsStat, shotsOnTarget: sotStat, yellowCards: ycStat, possession: possessionStat }
    : null;

  return {
    available: true,
    insufficientData: false,
    status: 'OK',
    statusLabel: `Disponible (${reliability})`,
    source: sourceName,
    providerConfigured: providerMeta.configured,
    recommendedSource: providerMeta.recommendedSource,
    envVarName: providerMeta.envVarName,
    reliability,
    reliabilityExplanation,
    calculationBasis: useVenueSpecific ? 'VENUE_SPECIFIC' : 'OVERALL_REAL',
    homeWindowUsed: activeHomeWindow.length,
    awayWindowUsed: activeAwayWindow.length,
    dataDistinction: {
      official: `Moyennes obtenues/concédées issues des ${validHome.length}M (hôte) et ${validAway.length}M (visiteur) terminés vérifiés (${sourceName})${useVenueSpecific ? ` — modèle calculé sur les ${activeHomeWindow.length} derniers matchs à domicile vs ${activeAwayWindow.length} derniers à l'extérieur` : ''}.`,
      estimated: 'Total de corners attendu, 1/X/2 plus de corners et probabilités Plus/Moins (6.5 à 11.5) issus d’une estimation Poisson indépendante.'
    },
    firstHalfCorners: firstHalfCornersPayload,
    sampleHome: validHome.length,
    sampleAway: validAway.length,
    updatedAtUtc,
    ...(meta?.cacheHit !== undefined ? { cacheHit: meta.cacheHit } : {}),
    reasonCode: null,
    teamResolution: meta?.teamResolution || null,
    teamAverages: {
      home: computeVenueStats(validHome),
      away: computeVenueStats(validAway)
    },
    expectedCorners: {
      home: Number(lambdaHome.toFixed(2)),
      away: Number(lambdaAway.toFixed(2)),
      total: Number(lambdaTotal.toFixed(2))
    },
    overUnderLines,
    requestedMarkets,
    mostCorners,
    extraStats,
    note: `Modèle Poisson corners calculé uniquement sur ${activeHomeWindow.length}M domicile / ${activeAwayWindow.length}M extérieur avec statistiques réelles vérifiées (${useVenueSpecific ? 'spécifique lieu' : 'global réel'}).`,
    disclaimer: 'Estimations statistiques indépendantes (jamais une garantie). Ne remplace pas la lecture tactique ni les compositions officielles.'
  };
}

/**
 * Indice de confiance / qualité des données (0–100, JAMAIS une probabilité de victoire).
 * Repose exclusivement sur :
 *  1) Disponibilité des données officielles (0–30 pts)
 *  2) Qualité et complétude des 5 derniers matchs (0–30 pts)
 *  3) Cohérence statistique (dispersion des scores & absence d'anomalie) (0–20 pts)
 *  4) Fraîcheur des matchs terminés (0–20 pts)
 */
function computeDataConfidenceIndex(
  homeStats: TeamFormStats,
  awayStats: TeamFormStats,
  hasRealHT: boolean,
  hasValidTeamIds: boolean
) {
  // 1. Disponibilité des données (max 30)
  const ftAvail = homeStats.matchesCount >= 2 && awayStats.matchesCount >= 2 ? 15 : 0;
  const idsAvail = hasValidTeamIds ? 5 : 0;
  const venueAvail = (homeStats.homeMatchesCount >= 1 ? 2.5 : 0) + (awayStats.awayMatchesCount >= 1 ? 2.5 : 0);
  const htAvail = hasRealHT ? 5 : Math.min(5, ((homeStats.halfTimeMatchesCount + awayStats.halfTimeMatchesCount) / 10) * 5);
  const dataAvailability = Math.round(Math.min(30, ftAvail + idsAvail + venueAvail + htAvail));

  // 2. Qualité des 5 derniers matchs (max 30)
  const sampleCompleteness = ((homeStats.matchesCount + awayStats.matchesCount) / 10) * 26;
  const venueBalanceBonus = (homeStats.homeMatchesCount >= 2 ? 2 : 0) + (awayStats.awayMatchesCount >= 2 ? 2 : 0);
  const historyQuality = Math.round(Math.min(30, sampleCompleteness + venueBalanceBonus));

  // 3. Cohérence des statistiques (max 20) — pénalise les séries à dispersion extrême (scores aberrants isolés)
  const avgStdDev = (
    (homeStats.totalGoalsStdDev ?? 2.0) + (awayStats.totalGoalsStdDev ?? 2.0)
  ) / 2;
  const dispersionScore = Math.max(0, Math.min(12, 12 - Math.max(0, avgStdDev - 1.2) * 3.5));
  const hDiff = homeStats.homeAvgGoalsFor !== null ? Math.abs(homeStats.homeAvgGoalsFor - homeStats.avgGoalsForRaw) : 1.0;
  const aDiff = awayStats.awayAvgGoalsFor !== null ? Math.abs(awayStats.awayAvgGoalsFor - awayStats.avgGoalsForRaw) : 1.0;
  const venueConsistencyScore = Math.max(0, Math.min(8, 8 - ((hDiff + aDiff) / 2) * 2.5));
  const statisticalConsistency = Math.round(Math.min(20, dispersionScore + venueConsistencyScore));

  // 4. Fraîcheur des données (max 20)
  const ageCandidates = [homeStats.dataAgeDays, awayStats.dataAgeDays].filter((v): v is number => v !== null);
  const maxAgeDays = ageCandidates.length > 0 ? Math.max(...ageCandidates) : 999;
  const dataFreshness =
    maxAgeDays <= 7 ? 20
      : maxAgeDays <= 14 ? 16
        : maxAgeDays <= 30 ? 11
          : maxAgeDays <= 60 ? 6
            : maxAgeDays <= 120 ? 3
              : 1;

  const rawTotal = Math.max(0, Math.min(100, dataAvailability + historyQuality + statisticalConsistency + dataFreshness));
  const minMatches = Math.min(homeStats.matchesCount, awayStats.matchesCount);
  let total = rawTotal;
  let capApplied: string | null = null;
  if (minMatches < 3) {
    if (total > 49) {
      total = 49;
    }
    capApplied = `Historique très partiel (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext) — qualité plafonnée à 49/100 (PASSER).`;
  } else if (minMatches < 5) {
    if (total > 68) {
      total = 68;
    }
    capApplied = `Historique incomplet (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext) — qualité plafonnée à 68/100.`;
  }

  const label =
    total >= 80 && minMatches >= 5 ? 'Données très fiables'
      : total >= 65 && minMatches >= 4 ? 'Données fiables'
        : total >= 50 ? 'Données partielles'
          : 'Données limitées';

  return {
    score: total,
    rawScoreBeforeCap: rawTotal,
    capApplied,
    label,
    isProbability: false,
    maxAgeDays: maxAgeDays < 999 ? maxAgeDays : null,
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
    formula: 'Disponibilité (30) + Qualité 5M (30) + Cohérence (20) + Fraîcheur (20) avec plafonnement si <5/5 matchs = Qualité données /100 (jamais une probabilité de victoire).'
  };
}

/**
 * Confiance du pronostic (0–100, DISTINCTE de la qualité des données et d'une probabilité de victoire).
 * Intègre : qualité des données plafonnée, complétude réelle, dispo score.halfTime, dispersion des buts,
 * netteté du signal 1N2, et absence de contexte externe (blessures/compositions/corners).
 */
function computeForecastConfidenceScore(params: {
  dataQualityScore: number;
  homeStats: TeamFormStats;
  awayStats: TeamFormStats;
  hasRealHT: boolean;
  top1X2Pct: number;
  maxAgeDays: number | null;
  p1?: number;
  px?: number;
  p2?: number;
}): {
  score: number;
  label: string;
  decision: 'JOUABLE' | 'PRUDENT' | 'PASSER';
  reasons: string[];
  modelUncertaintyPct: number | null;
  pillars: Array<{ key: string; label: string; status: 'OK' | 'PARTIEL' | 'LIMITÉ'; detail: string }>;
  isProbability: false;
} {
  const { dataQualityScore, homeStats, awayStats, hasRealHT, top1X2Pct, maxAgeDays, p1, px, p2 } = params;
  const minMatches = Math.min(homeStats.matchesCount, awayStats.matchesCount);
  const reasons: string[] = [];
  let score = dataQualityScore;

  // Entropie de Shannon normalisée sur 1/N/2 (0% = certitude totale, 100% = incertitude maximale 33/33/33)
  let modelUncertaintyPct: number | null = null;
  if (typeof p1 === 'number' && typeof px === 'number' && typeof p2 === 'number') {
    const probs = [p1 / 100, px / 100, p2 / 100].filter((v) => v > 0);
    const sum = probs.reduce((a, b) => a + b, 0);
    if (sum > 0) {
      const h = -probs.reduce((acc, v) => {
        const pn = v / sum;
        return acc + pn * Math.log(pn);
      }, 0);
      modelUncertaintyPct = Math.round(Math.max(0, Math.min(100, (h / Math.log(3)) * 100)));
    }
  }

  if (minMatches < 3) {
    score = Math.min(score - 6, 42);
    reasons.push(`Historique insuffisant (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext).`);
  } else if (minMatches < 5) {
    score = Math.min(score - 8, 64);
    reasons.push(`Historique incomplet (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext).`);
  }

  if (!hasRealHT) {
    score -= 6;
    reasons.push('Scores officiels de 1ère mi-temps indisponibles.');
  }

  const avgStdDev = ((homeStats.totalGoalsStdDev ?? 2.0) + (awayStats.totalGoalsStdDev ?? 2.0)) / 2;
  if (avgStdDev > 1.7) {
    const pen = Math.min(12, Math.round((avgStdDev - 1.7) * 8));
    score -= pen;
    reasons.push(`Dispersion élevée des buts (écart-type moyen ${avgStdDev.toFixed(2)}).`);
  }

  if (top1X2Pct < 45) {
    score -= 10;
    reasons.push(`Match très ouvert (favori 1N2 à seulement ${top1X2Pct}%).`);
  } else if (top1X2Pct < 55) {
    score -= 5;
    reasons.push(`Écart modéré sur le 1N2 (favori à ${top1X2Pct}%).`);
  }

  if (modelUncertaintyPct !== null && modelUncertaintyPct >= 95) {
    score -= 6;
    reasons.push(`Incertitude structurelle élevée du modèle (entropie 1N2 à ${modelUncertaintyPct}%).`);
  }

  if (maxAgeDays !== null && maxAgeDays > 30) {
    score -= 8;
    reasons.push(`Données anciennes (${maxAgeDays} jours depuis le dernier match).`);
  }

  // Contexte non fourni par football-data.org V4 (compositions, blessures, xG)
  score -= 4;
  score = Math.max(0, Math.min(100, Math.round(score)));

  let decision: 'JOUABLE' | 'PRUDENT' | 'PASSER';
  let label: string;
  if (minMatches < 3 || dataQualityScore < 50 || score < 48) {
    decision = 'PASSER';
    label = 'PASSER — Données trop limitées ou match trop incertain';
  } else if (minMatches < 5 || score < 68) {
    decision = 'PRUDENT';
    label = 'Prudent — Fiabilité modérée (historique partiel ou incertitude)';
  } else {
    decision = 'JOUABLE';
    label = 'Exploitable — Base statistique solide (aucune garantie)';
  }

  if (reasons.length === 0) {
    reasons.push('Historique 5/5 complet, données fraîches et signal 1N2 lisible (hors blessures/compositions).');
  }

  const pillars: Array<{ key: string; label: string; status: 'OK' | 'PARTIEL' | 'LIMITÉ'; detail: string }> = [
    {
      key: 'dataQuantity',
      label: 'Quantité de données',
      status: minMatches >= 5 ? 'OK' : minMatches >= 3 ? 'PARTIEL' : 'LIMITÉ',
      detail: `${homeStats.matchesCount}/5 Dom • ${awayStats.matchesCount}/5 Ext (aucune donnée complétée artificiellement)`,
    },
    {
      key: 'dataFreshness',
      label: 'Fraîcheur des données',
      status: maxAgeDays !== null && maxAgeDays <= 14 ? 'OK' : maxAgeDays !== null && maxAgeDays <= 30 ? 'PARTIEL' : 'LIMITÉ',
      detail: maxAgeDays !== null ? `Dernier match il y a ${maxAgeDays} jour(s)` : 'Âge indisponible',
    },
    {
      key: 'historyQuality',
      label: 'Qualité historique',
      status: hasRealHT && homeStats.homeMatchesCount >= 2 && awayStats.awayMatchesCount >= 2 ? 'OK' : hasRealHT || minMatches >= 4 ? 'PARTIEL' : 'LIMITÉ',
      detail: `Dom: ${homeStats.homeMatchesCount}M • Ext: ${awayStats.awayMatchesCount}M • HT officiel: ${hasRealHT ? 'Oui' : 'Indisponible'}`,
    },
    {
      key: 'statisticalConsistency',
      label: 'Cohérence statistique',
      status: avgStdDev <= 1.55 ? 'OK' : avgStdDev <= 1.95 ? 'PARTIEL' : 'LIMITÉ',
      detail: `Écart-type moyen buts : ${avgStdDev.toFixed(2)} (sommes marchés vérifiées à 100,0%)`,
    },
    {
      key: 'modelUncertainty',
      label: 'Incertitude du modèle',
      status: modelUncertaintyPct !== null && modelUncertaintyPct < 82 ? 'OK' : modelUncertaintyPct !== null && modelUncertaintyPct < 93 ? 'PARTIEL' : 'LIMITÉ',
      detail: modelUncertaintyPct !== null ? `Entropie 1N2 : ${modelUncertaintyPct}% (plus bas = signal plus net)` : 'Non calculée',
    },
    {
      key: 'backtestReference',
      label: 'Validation backtest',
      status: 'PARTIEL',
      detail: 'Indice indépendant d’une probabilité de victoire : consultez /api/backtest (walk-forward sans fuite).',
    },
  ];

  return { score, label, decision, reasons, modelUncertaintyPct, pillars, isProbability: false };
}

function buildStatisticalIndicatorsPayload(params: {
  homeAttack: number;
  homeDefense: number;
  awayAttack: number;
  awayDefense: number;
  homeStats: TeamFormStats;
  awayStats: TeamFormStats;
  hasRealHT: boolean;
  maxAgeDays: number | null;
  opponentStrength?: {
    homeOpponentsAnalyzed: number;
    awayOpponentsAnalyzed: number;
    homeAttackSosFactor: number;
    homeDefenseSosFactor: number;
    awayAttackSosFactor: number;
    awayDefenseSosFactor: number;
  } | null;
  cornersData?: any;
}) {
  const { homeAttack, homeDefense, awayAttack, awayDefense, homeStats, awayStats, hasRealHT, maxAgeDays, opponentStrength, cornersData } = params;
  const extra = cornersData?.extraStats ?? null;
  const extSource = cornersData?.source || 'API-Football V3';
  const shots = extra?.shots ?? null;
  const sot = extra?.shotsOnTarget ?? null;
  const yc = extra?.yellowCards ?? null;
  const poss = extra?.possession?.available ? extra.possession : null;

  return {
    attack: {
      label: 'Attaque',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: 'football-data.org V4 (BP officiels)',
      homeValue: `${homeAttack}/100 (${homeStats.avgGoalsForRaw.toFixed(2)} BP/m)`,
      awayValue: `${awayAttack}/100 (${awayStats.avgGoalsForRaw.toFixed(2)} BP/m)`,
      homeScore: homeAttack,
      awayScore: awayAttack
    },
    defense: {
      label: 'Défense',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: 'football-data.org V4 (BC officiels)',
      homeValue: `${homeDefense}/100 (${homeStats.avgGoalsAgainstRaw.toFixed(2)} BC/m)`,
      awayValue: `${awayDefense}/100 (${awayStats.avgGoalsAgainstRaw.toFixed(2)} BC/m)`,
      homeScore: homeDefense,
      awayScore: awayDefense
    },
    recentForm: {
      label: 'Forme récente',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: 'football-data.org V4 (5 derniers matchs terminés)',
      homeValue: `${homeStats.formString || '-'} (${homeStats.wins * 3 + homeStats.draws} pts / ${homeStats.matchesCount}M)`,
      awayValue: `${awayStats.formString || '-'} (${awayStats.wins * 3 + awayStats.draws} pts / ${awayStats.matchesCount}M)`
    },
    opponentStrength: {
      label: 'Force des adversaires',
      available: Boolean(opponentStrength),
      statusLabel: opponentStrength ? 'DISPONIBLE' : 'DONNÉES INDISPONIBLES',
      source: 'football-data.org V4 (SOS)',
      homeValue: opponentStrength
        ? `Att ×${opponentStrength.homeAttackSosFactor} / Déf ×${opponentStrength.homeDefenseSosFactor} (${opponentStrength.homeOpponentsAnalyzed} adv.)`
        : 'DONNÉES INDISPONIBLES',
      awayValue: opponentStrength
        ? `Att ×${opponentStrength.awayAttackSosFactor} / Déf ×${opponentStrength.awayDefenseSosFactor} (${opponentStrength.awayOpponentsAnalyzed} adv.)`
        : 'DONNÉES INDISPONIBLES'
    },
    shots: {
      label: 'Tirs',
      available: Boolean(shots),
      statusLabel: shots ? 'DISPONIBLE' : 'DONNÉES INDISPONIBLES',
      source: extSource,
      homeValue: shots ? `${shots.teamAverages.home.avgFor}/m (${shots.sampleHome}M)` : 'DONNÉES INDISPONIBLES',
      awayValue: shots ? `${shots.teamAverages.away.avgFor}/m (${shots.sampleAway}M)` : 'DONNÉES INDISPONIBLES'
    },
    shotsOnTarget: {
      label: 'Tirs cadrés',
      available: Boolean(sot),
      statusLabel: sot ? 'DISPONIBLE' : 'DONNÉES INDISPONIBLES',
      source: extSource,
      homeValue: sot ? `${sot.teamAverages.home.avgFor}/m (${sot.sampleHome}M)` : 'DONNÉES INDISPONIBLES',
      awayValue: sot ? `${sot.teamAverages.away.avgFor}/m (${sot.sampleAway}M)` : 'DONNÉES INDISPONIBLES'
    },
    yellowCards: {
      label: 'Cartons jaunes',
      available: Boolean(yc),
      statusLabel: yc ? 'DISPONIBLE' : 'DONNÉES INDISPONIBLES',
      source: extSource,
      homeValue: yc ? `${yc.teamAverages.home.avgFor}/m (${yc.sampleHome}M)` : 'DONNÉES INDISPONIBLES',
      awayValue: yc ? `${yc.teamAverages.away.avgFor}/m (${yc.sampleAway}M)` : 'DONNÉES INDISPONIBLES'
    },
    possession: {
      label: 'Possession',
      available: Boolean(poss),
      statusLabel: poss ? 'DISPONIBLE' : 'DONNÉES INDISPONIBLES',
      source: extSource,
      homeValue: poss ? `${poss.homeAvgPct}% (${poss.sampleHome}M)` : 'DONNÉES INDISPONIBLES',
      awayValue: poss ? `${poss.awayAvgPct}% (${poss.sampleAway}M)` : 'DONNÉES INDISPONIBLES'
    },
    historyQuality: {
      label: 'Qualité & quantité de l’historique',
      available: true,
      statusLabel: Math.min(homeStats.matchesCount, awayStats.matchesCount) >= 5 ? 'COMPLET' : 'PARTIEL',
      source: 'football-data.org V4',
      homeValue: `${homeStats.matchesCount}/5M (1H: ${homeStats.halfTimeMatchesCount}M)`,
      awayValue: `${awayStats.matchesCount}/5M (1H: ${awayStats.halfTimeMatchesCount}M)`,
      maxAgeDays: maxAgeDays ?? null,
      hasOfficialHalfTime: hasRealHT
    }
  };
}

function syncStatisticalIndicatorsFromCorners(analysis: any) {
  if (!analysis || !analysis.statisticalIndicators || !analysis.cornersData) return;
  const extra = analysis.cornersData.extraStats ?? null;
  const extSource = analysis.cornersData.source || 'API-Football V3';
  if (extra?.shots) {
    analysis.statisticalIndicators.shots = {
      label: 'Tirs',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: extSource,
      homeValue: `${extra.shots.teamAverages.home.avgFor}/m (${extra.shots.sampleHome}M)`,
      awayValue: `${extra.shots.teamAverages.away.avgFor}/m (${extra.shots.sampleAway}M)`
    };
  }
  if (extra?.shotsOnTarget) {
    analysis.statisticalIndicators.shotsOnTarget = {
      label: 'Tirs cadrés',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: extSource,
      homeValue: `${extra.shotsOnTarget.teamAverages.home.avgFor}/m (${extra.shotsOnTarget.sampleHome}M)`,
      awayValue: `${extra.shotsOnTarget.teamAverages.away.avgFor}/m (${extra.shotsOnTarget.sampleAway}M)`
    };
  }
  if (extra?.yellowCards) {
    analysis.statisticalIndicators.yellowCards = {
      label: 'Cartons jaunes',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: extSource,
      homeValue: `${extra.yellowCards.teamAverages.home.avgFor}/m (${extra.yellowCards.sampleHome}M)`,
      awayValue: `${extra.yellowCards.teamAverages.away.avgFor}/m (${extra.yellowCards.sampleAway}M)`
    };
  }
  if (extra?.possession?.available) {
    analysis.statisticalIndicators.possession = {
      label: 'Possession',
      available: true,
      statusLabel: 'DISPONIBLE',
      source: extSource,
      homeValue: `${extra.possession.homeAvgPct}% (${extra.possession.sampleHome}M)`,
      awayValue: `${extra.possession.awayAvgPct}% (${extra.possession.sampleAway}M)`
    };
  }
}

/**
 * Calcule une analyse statistique par loi de Poisson STRICTEMENT à partir des 5 derniers matchs terminés réels.
 * ZÉRO DONNÉE INVENTÉE : si les données sont insuffisantes (< 2 matchs terminés par équipe),
 * retourne insufficientData: true avec le message « Données insuffisantes pour cette analyse ».
 */
export interface AnalysisPerfContext {
  referenceTimeMs: number;
  strictHistory: StrictFinishedMatchV3[];
  ratingsByComp: Map<string, ReturnType<typeof fitOpponentStrengthRatings>>;
}

export function generateStatisticalAnalysis(
  match: any,
  finishedHistory: any[] = [],
  perfCtx?: AnalysisPerfContext
) {
  const homeName = match.homeTeam?.name || 'Équipe Domicile';
  const awayName = match.awayTeam?.name || 'Équipe Extérieur';
  const homeShort = match.homeTeam?.shortName || homeName;
  const awayShort = match.awayTeam?.shortName || awayName;
  const refMs = perfCtx?.referenceTimeMs ?? Date.now();
  const updatedAtUtc = new Date(refMs).toISOString();

  const homeStats = computeTeamLast5Stats(match.homeTeam?.id, homeName, finishedHistory);
  const awayStats = computeTeamLast5Stats(match.awayTeam?.id, awayName, finishedHistory);

  const hasEnoughData = homeStats.matchesCount >= 2 && awayStats.matchesCount >= 2;
  const hasComplete5History = homeStats.matchesCount === 5 && awayStats.matchesCount === 5;
  const hasValidTeamIds = Boolean(
    match.homeTeam?.id && Number(match.homeTeam.id) > 0 &&
    match.awayTeam?.id && Number(match.awayTeam.id) > 0
  );

  if (!hasEnoughData) {
    return {
      matchId: match.id,
      matchName: `${homeName} vs ${awayName}`,
      competition: match.competition?.name || 'Compétition Officielle',
      competitionCode: String(match.competition?.code || '').trim().toUpperCase() || null,
      utcDate: match.utcDate,
      source: 'football-data.org V4',
      updatedAtUtc,
      model: 'Poisson (football-data.org V4)',
      insufficientData: true,
      hasComplete5History: false,
      sampleSizes: {
        homeFinishedMatches: homeStats.matchesCount,
        awayFinishedMatches: awayStats.matchesCount
      },
      homeForm: homeStats,
      awayForm: awayStats,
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
        handicapAnalysis: null,
        sourceNote: 'Données insuffisantes : les scores officiels de première mi-temps (score.halfTime) sont indisponibles. Aucune statistique fabriquée à partir des scores finaux.'
      },
      reason: `Données insuffisantes pour cette analyse (${homeStats.matchesCount}/5 match(s) terminé(s) pour ${homeName}, ${awayStats.matchesCount}/5 pour ${awayName}). Aucune statistique ni pronostic inventé.`,
      cornersData: computeCornersAnalysis([], [], 'football-data.org API V4'),
      handicapAnalysis: {
        available: false,
        reason: `Données insuffisantes pour calculer les Handicaps (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext).`,
        model: 'Non exécuté (données insuffisantes)',
        gridDimensions: '',
        gridCellsUsed: 0,
        dixonColesRho: 0,
        homeTeamName: homeName,
        awayTeamName: awayName,
        asian: { lines: [], home: [], away: [] },
        european: [],
        recommendedPicks: [],
        methodologyNote: 'Aucun Handicap généré sans au moins 2 matchs officiels terminés par équipe.',
        disclaimer: 'Probabilités mathématiques estimées — aucune donnée inventée.'
      },
      confidence: {
        percentage: null,
        isProbability: false,
        label: 'Données insuffisantes',
        decision: 'PASSER',
        motto: 'LA CONFIANCE RESTE',
        disclaimer: 'Données insuffisantes pour cette analyse : aucun pronostic ni indice généré.'
      },
      decision: 'PASSER',
      engineVersion: ENGINE_V2_VERSION,
      engineV3Version: ENGINE_V3_VERSION,
      engineV4Version: ENGINE_V4_VERSION,
      engineV5Version: ENGINE_V5_VERSION,
      confidenceTier: 'PASSER',
      confidenceTierV5: 'PASSER',
      qualityIndicators: {
        dataQuality: {
          score: 0,
          label: 'Données insuffisantes',
          isProbability: false,
          homeMatches: homeStats.matchesCount,
          awayMatches: awayStats.matchesCount,
          homeMatches10: homeStats.matchesCount,
          awayMatches10: awayStats.matchesCount,
          hasOfficialHalfTime: false,
          capApplied: 'Moins de 2 matchs officiels terminés par équipe.',
          explanation: 'Mesure uniquement la disponibilité, le volume et la fraîcheur des données officielles (jamais une probabilité de victoire).'
        },
        forecastConfidence: {
          score: 0,
          label: 'PASSER — Données insuffisantes',
          decision: 'PASSER',
          reasons: [`Historique insuffisant (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext).`],
          isProbability: false,
          explanation: 'Évalue la solidité réelle du pronostic séparément de la qualité des données.'
        },
        statisticalProbability: null,
        modelConfidence: {
          tier: 'PASSER',
          tierV5: 'PASSER',
          sampleWarning: `Historique insuffisant (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext).`,
          explanation: 'Aucun pronostic émis sans base statistique suffisante.'
        }
      },
      contextAudit: {
        injuriesAvailable: false,
        injuriesStatus: 'UNKNOWN_NOT_PROVIDED',
        lineupsAvailable: false,
        lineupsStatus: 'MISSING_NOT_PROVIDED',
        xgAvailable: false,
        cornersStatus: 'EXTERNAL_API_ONLY',
        insufficientData: true,
        unpredictableMatch: true,
        missingDataFlags: ['DONNEES_INSUFFISANTES', 'BLESSURES_INCONNUES', 'COMPOSITIONS_MANQUANTES', 'XG_INDISPONIBLE'],
        note: 'Données historiques insuffisantes et contexte médical/compositions non fourni par football-data.org V4.'
      },
      vipPicksV4: [],
      vipPicksV5: [],
      secondHalfPrediction: {
        available: false,
        half: '2H',
        label: 'Deuxième Mi-Temps (2H)',
        prediction: 'Données insuffisantes',
        expectedGoalsTotal: null,
        teamAverages: null,
        doubleChance: null,
        goalInHalf: null,
        probabilities: null,
        exactScores: [],
        recentStats: null,
        sourceNote: 'Données insuffisantes : les scores officiels de mi-temps (score.halfTime) sont indisponibles. Aucune statistique de 2ème MT inventée.'
      },
      smartFilter: {
        action: 'PASSER',
        shouldPass: true,
        reliabilityGateScore: 0,
        reasons: [`Données insuffisantes (${homeStats.matchesCount}M Dom / ${awayStats.matchesCount}M Ext).`],
        signals: {
          insufficientData: true,
          modelDisagreement: false,
          highVolatility: true,
          lowSampleStability: true,
          staleData: false
        },
        metrics: {
          maxModelGapPct: 0,
          disagreementJs: 0,
          entropyNormalized: 1,
          minTeamMatches15: Math.min(homeStats.matchesCount, awayStats.matchesCount),
          minEffectiveSampleSize: 0,
          newestMatchAgeDays: null
        },
        disclaimer: 'Le filtre PASSER signale un risque statistique élevé ou des données insuffisantes. Une étiquette JOUABLE ne garantit jamais un gain.'
      },
      bonusStats: {
        available: false,
        home: { matchesCount: 0, avgShotsFor: null, avgShotsOnTargetFor: null, avgYellowCards: null },
        away: { matchesCount: 0, avgShotsFor: null, avgShotsOnTargetFor: null, avgYellowCards: null },
        note: 'Données insuffisantes : aucune statistique bonus simulée.'
      },
      simulationAudit: {
        monteCarloExecuted: false,
        method: 'Non exécuté (données insuffisantes)',
        note: 'Aucune simulation ni probabilité générée sans au moins 2 matchs terminés réels par équipe.'
      },
      vipPicks: buildVipMarketPicksForAnalysis({
        matchId: match.id,
        matchName: `${homeName} vs ${awayName}`,
        competition: match.competition?.name || 'Compétition Officielle',
        utcDate: match.utcDate,
        insufficientData: true,
        reason: `Données insuffisantes pour cette analyse (${homeStats.matchesCount}/5 match(s) terminé(s) pour ${homeName}, ${awayStats.matchesCount}/5 pour ${awayName}). Aucune statistique ni pronostic inventé.`
      })
    };
  }

  // V4.0.6 : Source canonique UNIQUE = v2Engine (Poisson pondéré + SOS + splits dom/ext + Dixon-Coles calibré)
  // Élimine toute divergence entre les cartes (ex: 28,3% vs 40,1% ou grilles 12×12 vs 13×13).
  const v2Engine = computeV2MatchParameters(match, finishedHistory, { referenceTimeMs: refMs });
  const dc = v2Engine.dixonColes;
  const lambdaHomeRaw = v2Engine.lambdaHome;
  const lambdaAwayRaw = v2Engine.lambdaAway;

  // Baseline V1 conservé uniquement à titre d'audit interne (jamais affiché dans les cartes principales)
  const expectedBaseHome = (homeStats.avgGoalsForRaw + awayStats.avgGoalsAgainstRaw) / 2;
  const expectedBaseAway = (awayStats.avgGoalsForRaw + homeStats.avgGoalsAgainstRaw) / 2;
  const legacyV1LamH = Math.min(4.5, Math.max(0.15, expectedBaseHome * 1.06));
  const legacyV1LamA = Math.min(4.5, Math.max(0.15, expectedBaseAway * 0.94));
  const legacyPoisson = computePoissonDistribution(legacyV1LamH, legacyV1LamA);

  // Calcul Première Mi-Temps (1ère MT) basé STRICTEMENT sur les scores mi-temps officiels (zéro invention)
  // Unifié sur v2Engine.halfTimeDixonColes (même règle de grille adaptative que le FT)
  const htDc = v2Engine.halfTimeDixonColes;
  const hasRealHT = Boolean(v2Engine.hasRealHT && htDc && homeStats.halfTimeMatchesCount >= 2 && awayStats.halfTimeMatchesCount >= 2);
  const lambdaHTHome: number | null = hasRealHT ? v2Engine.lambdaHTHome : null;
  const lambdaHTAway: number | null = hasRealHT ? v2Engine.lambdaHTAway : null;
  let halfTimePredictionPayload: {
    available: boolean;
    prediction: string;
    expectedGoalsTotal?: number | null;
    gridDimensions?: string | null;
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
      home: VerifiedRecentHalfTimeMatch[];
      away: VerifiedRecentHalfTimeMatch[];
    } | null;
    probabilities: {
      home: string;
      draw: string;
      away: string;
      over0_5: string;
      under0_5: string;
      over1_5: string;
      under1_5: string;
      bttsYes: string;
      bttsNo: string;
      bttsSumCheckPct: number;
      totalCheckPct: number;
    } | null;
    exactScores: Array<{ score: string; probability: string; rawProbability: number; label: string }>;
    handicapAnalysis?: any | null;
    sourceNote: string;
  };

  if (hasRealHT && htDc) {
    const hHtForAvg = homeStats.halfTimeGoalsFor / homeStats.halfTimeMatchesCount;
    const hHtAgAvg = homeStats.halfTimeGoalsAgainst / homeStats.halfTimeMatchesCount;
    const aHtForAvg = awayStats.halfTimeGoalsFor / awayStats.halfTimeMatchesCount;
    const aHtAgAvg = awayStats.halfTimeGoalsAgainst / awayStats.halfTimeMatchesCount;
    const htOver05Pct = htDc.overUnderLines[0].overPct;
    const htUnder05Pct = htDc.overUnderLines[0].underPct;
    const htOver15Pct = htDc.overUnderLines[1].overPct;
    const htUnder15Pct = htDc.overUnderLines[1].underPct;

    const buildHtTeamProfile = (teamName: string, matchesCount: number, avgForRaw: number, avgAgRaw: number) => {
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

    let halfTimePick = `Moins de 1,5 but 1ère MT (${htUnder15Pct}%)`;
    if (htOver05Pct >= 70) {
      halfTimePick = `Plus de 0,5 but 1ère MT (${htOver05Pct}%)`;
    } else if (htDc.p1X >= 75 && htDc.p1Raw >= htDc.p2Raw) {
      halfTimePick = `${homeShort} ou Nul 1ère MT (${htDc.p1X}%)`;
    } else if (htDc.pX2 >= 75 && htDc.p2Raw > htDc.p1Raw) {
      halfTimePick = `Nul ou ${awayShort} 1ère MT (${htDc.pX2}%)`;
    }

    const htExactScores = htDc.top3Scores.map((s, idx) => ({
      score: `${s.home} - ${s.away}`,
      probability: `${(s.prob * 100).toFixed(2)}%`,
      rawProbability: Number((s.prob * 100).toFixed(4)),
      label: `Score 1ère MT #${idx + 1} (Dixon-Coles ${htDc.gridDimensions})`
    }));

    halfTimePredictionPayload = {
      available: true,
      prediction: halfTimePick,
      expectedGoalsTotal: htDc.expectedTotalGoals,
      gridDimensions: htDc.gridDimensions,
      teamAverages: {
        home: {
          avgFor: Number(hHtForAvg.toFixed(2)),
          avgAgainst: Number(hHtAgAvg.toFixed(2)),
          matchesCount: homeStats.halfTimeMatchesCount
        },
        away: {
          avgFor: Number(aHtForAvg.toFixed(2)),
          avgAgainst: Number(aHtAgAvg.toFixed(2)),
          matchesCount: awayStats.halfTimeMatchesCount
        }
      },
      doubleChance: {
        choice1X: {
          label: `1X (${homeShort} ou Nul 1ère MT)`,
          estimatedProbability: `${htDc.p1X}%`,
          probabilityPct: htDc.p1X
        },
        choiceX2: {
          label: `X2 (Nul ou ${awayShort} 1ère MT)`,
          estimatedProbability: `${htDc.pX2}%`,
          probabilityPct: htDc.pX2
        },
        choice12: {
          label: `12 (${homeShort} ou ${awayShort} 1ère MT)`,
          estimatedProbability: `${htDc.p12}%`,
          probabilityPct: htDc.p12
        }
      },
      goalInFirstHalf: {
        yes: `${htOver05Pct}%`,
        no: `${htUnder05Pct}%`,
        yesPct: htOver05Pct,
        noPct: htUnder05Pct,
        sumCheckPct: Number((htOver05Pct + htUnder05Pct).toFixed(1))
      },
      teamAnalysis: {
        home: buildHtTeamProfile(homeName, homeStats.halfTimeMatchesCount, hHtForAvg, hHtAgAvg),
        away: buildHtTeamProfile(awayName, awayStats.halfTimeMatchesCount, aHtForAvg, aHtAgAvg)
      },
      recentStats: {
        home: homeStats.recentHalfTimeMatches,
        away: awayStats.recentHalfTimeMatches
      },
      probabilities: {
        home: `${htDc.p1}%`,
        draw: `${htDc.px}%`,
        away: `${htDc.p2}%`,
        over0_5: `${htOver05Pct}%`,
        under0_5: `${htUnder05Pct}%`,
        over1_5: `${htOver15Pct}%`,
        under1_5: `${htUnder15Pct}%`,
        bttsYes: `${htDc.bttsPct}%`,
        bttsNo: `${htDc.bttsNoPct}%`,
        bttsSumCheckPct: Number((htDc.bttsPct + htDc.bttsNoPct).toFixed(1)),
        totalCheckPct: htDc.probabilitySumCheck
      },
      exactScores: htExactScores,
      handicapAnalysis: v2Engine.halfTimeHandicapAnalysis,
      sourceNote: `Moteur unifié Dixon-Coles (${htDc.gridDimensions}) calculé uniquement sur les scores officiels de 1ère mi-temps (score.halfTime football-data.org V4 : ${homeStats.halfTimeMatchesCount}M Dom / ${awayStats.halfTimeMatchesCount}M Ext) — jamais à partir des scores finaux.`
    };
  } else {
    halfTimePredictionPayload = {
      available: false,
      prediction: 'Données insuffisantes',
      expectedGoalsTotal: null,
      gridDimensions: null,
      teamAverages: null,
      doubleChance: null,
      goalInFirstHalf: null,
      teamAnalysis: null,
      recentStats: null,
      probabilities: null,
      exactScores: [],
      handicapAnalysis: null,
      sourceNote: 'Données insuffisantes : les scores officiels de première mi-temps (score.halfTime) sont indisponibles (< 2 matchs valides par équipe). Aucune statistique fabriquée à partir des scores finaux.'
    };
  }

  // Indices tactiques documentés : Attaque et Défense dérivées uniquement des BP/BC officiels ;
  // Milieu non calculé arbitrairement faute de statistiques de possession/passes dans football-data.org V4.
  const homeAttack = Math.min(96, Math.max(35, Math.round(44 + homeStats.avgGoalsForRaw * 18)));
  const homeDefense = Math.min(96, Math.max(35, Math.round(92 - homeStats.avgGoalsAgainstRaw * 17)));
  const awayAttack = Math.min(96, Math.max(35, Math.round(44 + awayStats.avgGoalsForRaw * 18)));
  const awayDefense = Math.min(96, Math.max(35, Math.round(92 - awayStats.avgGoalsAgainstRaw * 17)));

  const exactScoresTop10 = dc.top10Scores.map((s, idx) => ({
    score: `${s.home} - ${s.away}`,
    probability: `${(s.prob * 100).toFixed(2)}%`,
    rawProbability: Number((s.prob * 100).toFixed(4)),
    label: `Score #${idx + 1} (Dixon-Coles ${dc.gridDimensions})`
  }));
  const exactScoresTop5 = exactScoresTop10.slice(0, 5);
  const exactScores = exactScoresTop10.slice(0, 3);

  const confidenceIndex = computeDataConfidenceIndex(homeStats, awayStats, hasRealHT, hasValidTeamIds);
  const top1X2Pct = Math.max(dc.p1, dc.px, dc.p2);
  const top1X2Outcome = top1X2Pct === dc.p1 ? '1' : top1X2Pct === dc.p2 ? '2' : 'N';
  const forecastConfidence = computeForecastConfidenceScore({
    dataQualityScore: confidenceIndex.score,
    homeStats,
    awayStats,
    hasRealHT,
    top1X2Pct,
    maxAgeDays: confidenceIndex.maxAgeDays,
    p1: dc.p1,
    px: dc.px,
    p2: dc.p2,
  });

  const dataCompletenessNote = hasComplete5History
    ? 'Historique complet validé : 5/5 derniers matchs terminés officiels par équipe.'
    : `Historique partiel : ${homeStats.matchesCount}/5 matchs terminés (${homeShort}) et ${awayStats.matchesCount}/5 matchs terminés (${awayShort}). Aucun match inventé — fiabilité ajustée.`;

  const strictHistory = perfCtx?.strictHistory ?? filterStrictFinishedMatchesV3(finishedHistory, refMs);
  const compKey = String(match?.competition?.code || '').trim().toUpperCase();
  let cachedRatings = perfCtx?.ratingsByComp.get(compKey);
  if (!cachedRatings && perfCtx) {
    cachedRatings = fitOpponentStrengthRatings(strictHistory, refMs, {
      competitionCode: compKey || undefined,
      halfLifeDays: DEFAULT_V3_HALF_LIFE_DAYS
    });
    perfCtx.ratingsByComp.set(compKey, cachedRatings);
  }

  const engineV3 = computeV3MatchPrediction(match, finishedHistory, {
    referenceTimeMs: refMs,
    learnedParams: latestLearnedV3Params ?? FALLBACK_V3_PARAMS,
    strictHistory,
    cachedRatings
  });
  const engineV4 = computeV4MatchPrediction(match, finishedHistory, {
    referenceTimeMs: refMs,
    learnedParams: latestLearnedV4Params ?? FALLBACK_V4_PARAMS,
    strictHistory,
    cachedRatings
  });
  const engineV5 = computeV5MatchPrediction(match, finishedHistory, {
    referenceTimeMs: refMs,
    learnedParams: latestLearnedV5Params ?? FALLBACK_V5_PARAMS,
    strictHistory,
    cachedRatings,
    precomputed: { v2: v2Engine, v3: engineV3, v4: engineV4 }
  });

  const requestedGoalMarkets = [
    { key: 'over_0_5', label: 'Plus de 0.5 but', line: 0.5, side: 'OVER' as const, probabilityPct: dc.overUnderLines[0].overPct },
    { key: 'over_1_5', label: 'Plus de 1.5 buts', line: 1.5, side: 'OVER' as const, probabilityPct: dc.overUnderLines[1].overPct },
    { key: 'over_2_5', label: 'Plus de 2.5 buts', line: 2.5, side: 'OVER' as const, probabilityPct: dc.overUnderLines[2].overPct },
    { key: 'over_3_5', label: 'Plus de 3.5 buts', line: 3.5, side: 'OVER' as const, probabilityPct: dc.overUnderLines[3].overPct },
    { key: 'under_1_5', label: 'Moins de 1.5 buts', line: 1.5, side: 'UNDER' as const, probabilityPct: dc.overUnderLines[1].underPct },
    { key: 'under_2_5', label: 'Moins de 2.5 buts', line: 2.5, side: 'UNDER' as const, probabilityPct: dc.overUnderLines[2].underPct },
    { key: 'under_3_5', label: 'Moins de 3.5 buts', line: 3.5, side: 'UNDER' as const, probabilityPct: dc.overUnderLines[3].underPct },
    { key: 'under_4_5', label: 'Moins de 4.5 buts', line: 4.5, side: 'UNDER' as const, probabilityPct: dc.overUnderLines[4].underPct }
  ];

  // Vérification de cohérence mathématique stricte : bloque tout pronostic incohérent
  const consistencyIssues: string[] = [];
  if (!Number.isFinite(lambdaHomeRaw) || !Number.isFinite(lambdaAwayRaw) || lambdaHomeRaw < 0 || lambdaAwayRaw < 0) {
    consistencyIssues.push('Paramètres λ invalides ou négatifs.');
  }
  if (Math.abs(dc.probabilitySumCheck - 100) > 0.2) {
    consistencyIssues.push(`Somme 1/N/2 hors tolérance (${dc.probabilitySumCheck}%).`);
  }
  if (Math.abs(dc.bttsPct + dc.bttsNoPct - 100) > 0.2) {
    consistencyIssues.push(`Somme BTTS hors tolérance (${(dc.bttsPct + dc.bttsNoPct).toFixed(1)}%).`);
  }
  if (Math.abs(dc.normalizedSumCheckPct - 100) > 0.2) {
    consistencyIssues.push(`Masse de la grille normalisée hors tolérance (${dc.normalizedSumCheckPct}%).`);
  }
  for (const ou of dc.overUnderLines) {
    if (Math.abs(ou.overPct + ou.underPct - 100) > 0.2) {
      consistencyIssues.push(`Somme Plus/Moins ${ou.line} hors tolérance.`);
      break;
    }
  }
  if (hasRealHT && lambdaHTHome !== null && lambdaHTAway !== null) {
    if (lambdaHTHome > lambdaHomeRaw + 0.35 || lambdaHTAway > lambdaAwayRaw + 0.35) {
      consistencyIssues.push('Écart atypique : λ 1ère MT supérieur à λ temps plein.');
    }
  }
  const consistencyCheck = {
    isConsistent: consistencyIssues.length === 0,
    isBlocked: consistencyIssues.length > 0,
    issues: consistencyIssues,
    blockedReason: consistencyIssues.length > 0
      ? `Pronostic bloqué pour incohérence statistique : ${consistencyIssues.join(' ')}`
      : null,
    checksPerformed: ['λ>=0 & finis', 'Σ(1/N/2)=100%', 'Σ(Plus/Moins)=100%', 'Σ(BTTS)=100%', 'Grille normalisée', 'Cohérence 1H vs FT']
  };

  const finalDecision: 'JOUABLE' | 'PRUDENT' | 'PASSER' = consistencyCheck.isBlocked ? 'PASSER' : forecastConfidence.decision;
  const effectiveTier = finalDecision === 'PASSER' ? 'PASSER' : engineV4.confidence.tier;
  const effectiveTierV5 = finalDecision === 'PASSER' ? 'PASSER' : engineV5.confidence.tier;

  const qualityIndicators = {
    dataQuality: {
      score: confidenceIndex.score,
      rawScoreBeforeCap: confidenceIndex.rawScoreBeforeCap,
      capApplied: confidenceIndex.capApplied,
      label: confidenceIndex.label,
      isProbability: false,
      homeMatches: homeStats.matchesCount,
      awayMatches: awayStats.matchesCount,
      homeMatches10: v2Engine.homeExtended.matchesCount10,
      awayMatches10: v2Engine.awayExtended.matchesCount10,
      hasOfficialHalfTime: hasRealHT,
      explanation: 'Mesure uniquement la disponibilité, le volume et la fraîcheur des données officielles (jamais une probabilité de victoire).'
    },
    forecastConfidence: {
      score: consistencyCheck.isBlocked ? 0 : forecastConfidence.score,
      label: consistencyCheck.isBlocked ? 'BLOQUÉ — Données incohérentes' : forecastConfidence.label,
      decision: finalDecision,
      reasons: consistencyCheck.isBlocked ? consistencyCheck.issues : forecastConfidence.reasons,
      isProbability: false,
      explanation: 'Solidité estimée du pronostic selon le volume historique, la dispersion des buts, la netteté 1N2 et les données manquantes (distinct de la qualité des données).'
    },
    consistencyCheck,
    statisticalProbability: {
      topOutcome1N2: top1X2Outcome,
      topOutcome1N2Pct: top1X2Pct,
      topScore: exactScoresTop10[0]?.score || '-',
      topScorePct: exactScoresTop10[0]?.rawProbability ?? 0,
      gridDimensions: dc.gridDimensions,
      normalizedSumCheckPct: dc.normalizedSumCheckPct,
      probabilitySumCheck1N2: dc.probabilitySumCheck,
      explanation: `Probabilités mathématiques exactes unifiées issues de la grille Poisson + Dixon-Coles ${dc.gridDimensions} normalisée à 100,0%.`
    },
    modelConfidence: {
      tier: effectiveTier,
      tierV5: effectiveTierV5,
      decision: finalDecision,
      sampleWarning: consistencyCheck.isBlocked
        ? consistencyCheck.blockedReason
        : !hasComplete5History
          ? `Historique partiel (${homeStats.matchesCount}/5 Dom, ${awayStats.matchesCount}/5 Ext) : confiance abaissée${finalDecision === 'PASSER' ? ' — verdict PASSER' : ''}.`
          : finalDecision === 'PASSER'
            ? `Signal trop incertain — verdict PASSER.`
            : null,
      explanation: 'Niveau de fiabilité structurelle du modèle selon le volume historique et la cohérence statistique.'
    }
  };

  const defaultCornersData = computeCornersAnalysis([], [], 'football-data.org API V4');
  const statisticalIndicators = buildStatisticalIndicatorsPayload({
    homeAttack,
    homeDefense,
    awayAttack,
    awayDefense,
    homeStats,
    awayStats,
    hasRealHT,
    maxAgeDays: confidenceIndex.maxAgeDays,
    opponentStrength: v2Engine.opponentStrength ?? null,
    cornersData: defaultCornersData
  });

  const baseResult: any = {
    matchId: match.id,
    matchName: `${homeName} vs ${awayName}`,
    competition: match.competition?.name || 'Compétition Officielle',
    competitionCode: String(match.competition?.code || '').trim().toUpperCase() || null,
    utcDate: match.utcDate,
    source: 'football-data.org V4',
    updatedAtUtc,
    decision: finalDecision,
    consistencyCheck,
    statisticalIndicators,
    engineVersion: ENGINE_V2_VERSION,
    engineV3Version: ENGINE_V3_VERSION,
    engineV4Version: ENGINE_V4_VERSION,
    engineV5Version: ENGINE_V5_VERSION,
    confidenceTier: effectiveTier,
    confidenceTierV5: effectiveTierV5,
    contextAudit: engineV5.contextAudit,
    simulationAudit: v2Engine.simulationAudit,
    qualityIndicators,
    exactScoresTop10,
    exactScoresTop5,
    handicapAnalysis: v2Engine.handicapAnalysis,
    v2Engine,
    legacyV1Baseline: {
      homeWinPct: legacyPoisson.p1,
      drawPct: legacyPoisson.px,
      awayWinPct: legacyPoisson.p2,
      expectedTotalGoals: legacyPoisson.expectedTotalGoals,
      note: 'Référence V1 archivée uniquement pour audit comparatif (jamais utilisée pour les cartes principales).'
    },
    engineV3,
    engineV4,
    engineV5,
    secondHalfPrediction: engineV3.secondHalfPrediction,
    smartFilter: engineV3.smartFilter,
    bonusStats: engineV3.bonusStats,
    model: hasComplete5History
      ? `Modèle Unifié Poisson + Dixon-Coles ${dc.gridDimensions} (5–10M pondérés)`
      : `Modèle Unifié Poisson + Dixon-Coles ${dc.gridDimensions} (${homeStats.matchesCount}/5 + ${awayStats.matchesCount}/5M)`,
    insufficientData: false,
    hasComplete5History,
    dataCompletenessNote,
    sampleSizes: {
      homeFinishedMatches: homeStats.matchesCount,
      awayFinishedMatches: awayStats.matchesCount
    },
    poissonParameters: {
      lambdaHome: v2Engine.lambdaHome,
      lambdaAway: v2Engine.lambdaAway,
      lambdaHomeRaw,
      lambdaAwayRaw,
      lambdaHalfTimeHome: lambdaHTHome,
      lambdaHalfTimeAway: lambdaHTAway,
      halfTimeRealDataUsed: hasRealHT,
      maxGoalsGrid: dc.maxGoalsUsed,
      gridDimensions: dc.gridDimensions,
      dixonColesRho: dc.rho,
      probabilityMassCapturedPct: dc.probabilityMassCapturedPct,
      numericalTolerancePct: 0.2
    },
    homeForm: homeStats,
    awayForm: awayStats,
    probabilities: {
      homeWin: `${dc.p1}%`,
      draw: `${dc.px}%`,
      awayWin: `${dc.p2}%`,
      homeWinRaw: Number(dc.p1Raw.toFixed(4)),
      drawRaw: Number(dc.pxRaw.toFixed(4)),
      awayWinRaw: Number(dc.p2Raw.toFixed(4)),
      totalCheckPct: dc.probabilitySumCheck,
      rawTotalCheckPct: dc.rawProbabilitySumCheck,
      numericalTolerancePct: 0.2
    },
    doubleChance: {
      choice1X: {
        label: `1X (${homeShort} ou Nul)`,
        estimatedProbability: `${dc.p1X}%`,
        status: dc.p1X >= 70 ? 'Conseillé' : 'Neutre'
      },
      choiceX2: {
        label: `X2 (Nul ou ${awayShort})`,
        estimatedProbability: `${dc.pX2}%`,
        status: dc.pX2 >= 70 ? 'Conseillé' : 'Neutre'
      },
      choice12: {
        label: `12 (${homeShort} ou ${awayShort})`,
        estimatedProbability: `${dc.p12}%`,
        status: dc.p12 >= 74 ? 'Conseillé' : 'Neutre'
      }
    },
    halfTimePrediction: halfTimePredictionPayload,
    tacticalRatings: {
      home: { attack: homeAttack, midfield: null, midfieldAvailable: false, defense: homeDefense },
      away: { attack: awayAttack, midfield: null, midfieldAvailable: false, defense: awayDefense },
      methodology: {
        attack: `clamp(round(44 + 18 × Moy_BP brute), 35, 96) — Dom: ${homeStats.matchesCount}M, Ext: ${awayStats.matchesCount}M`,
        defense: `clamp(round(92 - 17 × Moy_BC brute), 35, 96) — Dom: ${homeStats.matchesCount}M, Ext: ${awayStats.matchesCount}M`,
        midfield: 'Données indisponibles : football-data.org V4 ne fournit ni possession, ni passes, ni duels, ni compositions.'
      }
    },
    exactScoresEstimated: exactScores,
    goalsEstimation: {
      over0_5: `${dc.overUnderLines[0].overPct}%`,
      under0_5: `${dc.overUnderLines[0].underPct}%`,
      over1_5: `${dc.overUnderLines[1].overPct}%`,
      under1_5: `${dc.overUnderLines[1].underPct}%`,
      over2_5: `${dc.overUnderLines[2].overPct}%`,
      under2_5: `${dc.overUnderLines[2].underPct}%`,
      over3_5: `${dc.overUnderLines[3].overPct}%`,
      under3_5: `${dc.overUnderLines[3].underPct}%`,
      over4_5: `${dc.overUnderLines[4].overPct}%`,
      under4_5: `${dc.overUnderLines[4].underPct}%`,
      bothTeamsScore: `${dc.bttsPct}%`,
      bttsYes: `${dc.bttsPct}%`,
      bttsNo: `${dc.bttsNoPct}%`,
      bttsYesPct: dc.bttsPct,
      bttsNoPct: dc.bttsNoPct,
      bttsSumCheckPct: Number((dc.bttsPct + dc.bttsNoPct).toFixed(1)),
      expectedTotalGoals: dc.expectedTotalGoals,
      expectedTotalGoalsRaw: dc.expectedTotalGoalsRaw,
      mostLikelyGoalsRange: dc.mostLikelyGoalsRange,
      mostLikelyGoalsRangePct: `${dc.mostLikelyGoalsRangePct}%`,
      overUnderLines: dc.overUnderLines,
      homeTeamTotal: v2Engine.teamTotals.home,
      awayTeamTotal: v2Engine.teamTotals.away,
      requestedMarkets: requestedGoalMarkets
    },
    cornersData: defaultCornersData,
    confidence: {
      percentage: confidenceIndex.score,
      rawPercentageBeforeCap: confidenceIndex.rawScoreBeforeCap,
      capApplied: confidenceIndex.capApplied,
      forecastPercentage: consistencyCheck.isBlocked ? 0 : forecastConfidence.score,
      decision: finalDecision,
      isBlocked: consistencyCheck.isBlocked,
      blockedReason: consistencyCheck.blockedReason,
      stars: `${(confidenceIndex.score / 20).toFixed(1)}/5`,
      isProbability: false,
      label: consistencyCheck.isBlocked ? 'Données incohérentes — bloqué' : confidenceIndex.label,
      maxAgeDays: confidenceIndex.maxAgeDays,
      breakdown: confidenceIndex.breakdown,
      formula: confidenceIndex.formula,
      modelUncertaintyPct: forecastConfidence.modelUncertaintyPct,
      pillars: forecastConfidence.pillars,
      motto: 'LA CONFIANCE RESTE',
      disclaimer: `Qualité données ${confidenceIndex.score}/100 (${confidenceIndex.label}) • Confiance pronostic ${consistencyCheck.isBlocked ? 0 : forecastConfidence.score}/100 (${finalDecision}) — jamais une probabilité de victoire. Source unique Poisson + Dixon-Coles (grille ${dc.gridDimensions}, masse ${dc.probabilityMassCapturedPct}%, ρ=${dc.rho}, 1+N+2 = ${dc.probabilitySumCheck}%).`
    }
  };
  baseResult.vipPicks = buildVipMarketPicksForAnalysis(baseResult);
  baseResult.vipPicksV4 = buildVipMarketPicksV4(baseResult);
  baseResult.vipPicksV5 = buildVipMarketPicksV5(baseResult);
  return baseResult;
}

export type ReliabilityTier = 'HAUTE' | 'MODEREE' | 'LIMITEE' | 'INSUFFISANTE';

/**
 * Classe chaque analyse selon la qualité réelle de ses données et le verdict PASSER/PRUDENT/JOUABLE.
 */
export function classifyAnalysisReliability(analysis: any): {
  reliabilityTier: ReliabilityTier;
  reliabilityRank: number;
  reliabilityLabel: string;
  reliabilityReason: string;
} {
  if (!analysis || analysis.insufficientData) {
    return {
      reliabilityTier: 'INSUFFISANTE',
      reliabilityRank: 4,
      reliabilityLabel: 'Données insuffisantes (PASSER)',
      reliabilityReason: analysis?.reason || 'Moins de 2 matchs réels terminés par équipe.'
    };
  }
  const hasSampleSizes = Boolean(
    analysis?.sampleSizes?.homeFinishedMatches !== undefined ||
    analysis?.sampleSizes?.awayFinishedMatches !== undefined ||
    analysis?.homeForm?.matchesCount !== undefined ||
    analysis?.awayForm?.matchesCount !== undefined
  );
  const hCount = Number(analysis?.sampleSizes?.homeFinishedMatches ?? analysis?.homeForm?.matchesCount ?? (analysis?.hasComplete5History ? 5 : 0));
  const aCount = Number(analysis?.sampleSizes?.awayFinishedMatches ?? analysis?.awayForm?.matchesCount ?? (analysis?.hasComplete5History ? 5 : 0));
  const complete5 = Boolean(analysis?.hasComplete5History || (hasSampleSizes && hCount >= 5 && aCount >= 5));
  const score = Number(analysis?.confidence?.percentage ?? 0);
  const decision = String(analysis?.decision ?? analysis?.confidence?.decision ?? '');
  if (decision === 'PASSER' || (hasSampleSizes && Math.min(hCount, aCount) < 3) || score < 50) {
    return {
      reliabilityTier: 'LIMITEE',
      reliabilityRank: 3,
      reliabilityLabel: 'Fiabilité limitée (PASSER)',
      reliabilityReason: `Historique partiel (${hCount}/5 & ${aCount}/5) • qualité données ${score}/100 — pronostic à passer.`
    };
  }
  if (complete5 && score >= 75 && decision !== 'PRUDENT') {
    return {
      reliabilityTier: 'HAUTE',
      reliabilityRank: 1,
      reliabilityLabel: 'Fiabilité haute',
      reliabilityReason: `5/5 matchs officiels par équipe • qualité ${score}/100 • confiance ${analysis?.confidence?.forecastPercentage ?? score}/100`
    };
  }
  if (complete5 || score >= 55) {
    return {
      reliabilityTier: 'MODEREE',
      reliabilityRank: 2,
      reliabilityLabel: 'Fiabilité modérée',
      reliabilityReason: `${hCount}/5 & ${aCount}/5 matchs officiels • qualité ${score}/100${decision ? ` (${decision})` : ''}`
    };
  }
  return {
    reliabilityTier: 'LIMITEE',
    reliabilityRank: 3,
    reliabilityLabel: 'Fiabilité limitée',
    reliabilityReason: `Historique partiel (${hCount}/5 & ${aCount}/5) • indice qualité ${score}/100`
  };
}

/**
 * Calcule les analyses Poisson pour TOUS les prochains matchs réels (/api/analyses)
 * Enrichit en priorité les compétitions ayant le plus de matchs à analyser tout en respectant strictement la limite 9 req/min.
 */
export async function getBulkAnalyses(limit = 120, options: { bypassCache?: boolean; refresh?: boolean | string; days?: number } = {}) {
  const bypassCache = isRefreshRequested(options);
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 120));
  const spanDays = Number.isFinite(Number(options.days)) && Number(options.days) >= 1 && Number(options.days) <= 30
    ? Math.floor(Number(options.days))
    : 10;
  const computeLimit = safeLimit <= 120 ? 120 : safeLimit;
  const bulkCacheKey = computeLimit === 120
    ? `bulk_analyses_full_${spanDays}d`
    : `bulk_analyses_${computeLimit}_${spanDays}d`;

  const sliceBulkPayload = (fullPayload: any, sourceLabel?: string) => {
    const base = sourceLabel ? { ...fullPayload, source: sourceLabel } : { ...fullPayload };
    if (!Array.isArray(base.analyses) || base.analyses.length <= safeLimit) {
      return { ...base, rateLimit: getRateLimitSnapshot() };
    }
    const sliced = base.analyses.slice(0, safeLimit);
    let analyzableCount = 0;
    let todayMatchesCount = 0;
    let todayAnalyzableCount = 0;
    const byReliability = { HAUTE: 0, MODEREE: 0, LIMITEE: 0, INSUFFISANTE: 0 };
    for (const a of sliced as any[]) {
      if (a.reliabilityTier === 'HAUTE') byReliability.HAUTE++;
      else if (a.reliabilityTier === 'MODEREE') byReliability.MODEREE++;
      else if (a.reliabilityTier === 'LIMITEE') byReliability.LIMITEE++;
      else byReliability.INSUFFISANTE++;
      if (!a.insufficientData) analyzableCount++;
      if (a.isTodayOuaga) {
        todayMatchesCount++;
        if (!a.insufficientData) todayAnalyzableCount++;
      }
    }
    return {
      ...base,
      totalAnalyses: sliced.length,
      summary: {
        ...base.summary,
        totalAnalyzed: sliced.length,
        analyzableCount,
        insufficientCount: sliced.length - analyzableCount,
        todayMatchesCount,
        todayAnalyzableCount,
        byReliability
      },
      analyses: sliced,
      rateLimit: getRateLimitSnapshot()
    };
  };

  if (!bypassCache) {
    const cachedBulk = getCached(bulkCacheKey, CACHE_TTL_MATCHES_MS);
    if (cachedBulk) {
      return sliceBulkPayload(cachedBulk, 'cache');
    }
  }

  return runDeduplicated(bypassCache ? `${bulkCacheKey}:refresh` : bulkCacheKey, async () => {
    const upcomingResult = await getUpcomingMatches({ bypassCache, days: spanDays });
    if (upcomingResult.status === 'ERROR') {
      if (upcomingResult.httpStatus === 429 || upcomingResult.error === 'RATE_LIMIT_EXCEEDED') {
        const staleBulk = getStaleCached(bulkCacheKey);
        if (staleBulk) {
          return {
            ...staleBulk,
            rateLimited: true,
            retryAfterSeconds: upcomingResult.retryAfterSeconds,
            retryAt: upcomingResult.retryAt,
            rateLimit: getRateLimitSnapshot(),
            rateLimitNote: `Analyses réelles en cache servies temporairement (limite API atteinte, reprise dans ${upcomingResult.retryAfterSeconds || 60}s).`
          };
        }
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: upcomingResult.httpStatus || 503,
        error: upcomingResult.error,
        retryAfterSeconds: upcomingResult.retryAfterSeconds,
        retryAt: upcomingResult.retryAt,
        message: upcomingResult.message,
        analyses: []
      };
    }

    const historyResult = await getHistoryMatches({ bypassCache });
    if (historyResult.status === 'ERROR') {
      if (historyResult.httpStatus === 429 || historyResult.error === 'RATE_LIMIT_EXCEEDED') {
        const staleBulk = getStaleCached(bulkCacheKey);
        if (staleBulk) {
          return {
            ...staleBulk,
            rateLimited: true,
            retryAfterSeconds: historyResult.retryAfterSeconds,
            retryAt: historyResult.retryAt,
            rateLimit: getRateLimitSnapshot(),
            rateLimitNote: `Analyses réelles en cache servies temporairement (limite API atteinte, reprise dans ${historyResult.retryAfterSeconds || 60}s).`
          };
        }
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: historyResult.httpStatus || 503,
        error: historyResult.error || 'HISTORY_FETCH_ERROR',
        retryAfterSeconds: historyResult.retryAfterSeconds,
        retryAt: historyResult.retryAt,
        message: historyResult.message || 'Erreur lors de la récupération de l\'historique réel football-data.org v4.',
        analyses: []
      };
    }

    const upcomingMatches = upcomingResult.matches || [];
    const combinedFinished: any[] = [];
    const seenIds = new Set<number>();
    const addFinished = (list: any[]) => {
      for (const m of list || []) {
        if (m && m.status === 'FINISHED' && m.id && !seenIds.has(m.id)) {
          seenIds.add(m.id);
          combinedFinished.push(m);
        }
      }
    };

    addFinished(historyResult.matches || []);

    // Prioriser les compétitions ayant le PLUS de matchs réels nécessitant un enrichissement d'historique
    const compNeedCount = new Map<string, number>();
    for (const m of upcomingMatches.slice(0, safeLimit)) {
      const code = m.competition?.code;
      if (!code) continue;
      const hCheck = computeTeamLast5Stats(m.homeTeam?.id, m.homeTeam?.name, combinedFinished);
      const aCheck = computeTeamLast5Stats(m.awayTeam?.id, m.awayTeam?.name, combinedFinished);
      if (hCheck.matchesCount < 2 || aCheck.matchesCount < 2) {
        compNeedCount.set(code, (compNeedCount.get(code) || 0) + 1);
      }
    }
    const compCodesNeeded = Array.from(compNeedCount.entries())
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .map(([code]) => code);

    let liveCalls = 0;
    let rateLimitHit = false;
    let retryAfterSeconds: number | undefined;
    const compDiagnostics: Array<{ code: string; status: string; httpStatus?: number; total?: number }> = [];

    for (const code of compCodesNeeded) {
      const isCached = !bypassCache && Boolean(getCached(`comp_finished_${code}`, CACHE_TTL_COMP_MS));
      const snapBeforeComp = getRateLimitSnapshot();
      if (!isCached && (liveCalls >= 2 || snapBeforeComp.requestsInCurrentMinute >= MAX_OUTBOUND_PER_WINDOW - 2)) {
        break; // Préserver largement le quota 10 req/min de football-data.org v4 pour /api/matches
      }
      if (!isCached && snapBeforeComp.cooldownActive) {
        rateLimitHit = true;
        retryAfterSeconds = snapBeforeComp.retryAfterSeconds;
        break;
      }
      const compRes = await fetchCompetitionFinishedMatches(code, { bypassCache });
      if (!isCached) liveCalls++;
      compDiagnostics.push({
        code,
        status: compRes.status,
        httpStatus: compRes.httpStatus,
        total: compRes.total || 0
      });
      if (compRes.status === 'OK') {
        addFinished(compRes.matches || []);
      } else if (compRes.error === 'INVALID_API_KEY' || compRes.httpStatus === 401 || compRes.httpStatus === 403) {
        // Ne pas bloquer toutes les compétitions si une compétition spécifique est hors forfait gratuit (403),
        // mais interrompre immédiatement si la clé API elle-même est rejetée (400 INVALID_API_KEY ou 401).
        if (compRes.error === 'INVALID_API_KEY' || compRes.httpStatus === 401) {
          return {
            status: 'ERROR',
            success: false,
            httpStatus: compRes.httpStatus || 400,
            error: compRes.error,
            message: compRes.message,
            analyses: []
          };
        }
      } else if (compRes.httpStatus === 429) {
        rateLimitHit = true;
        retryAfterSeconds = compRes.retryAfterSeconds || getRateLimitSnapshot().retryAfterSeconds || 60;
        break;
      }
    }

    const todayOuaga = formatOuagadougouDate(new Date());
    const refMs = Date.now();
    const perfCtx: AnalysisPerfContext = {
      referenceTimeMs: refMs,
      strictHistory: filterStrictFinishedMatchesV3(combinedFinished, refMs),
      ratingsByComp: new Map()
    };
    const upcomingById = new Map<number, any>();
    for (const m of upcomingMatches) {
      if (m && m.id) upcomingById.set(Number(m.id), m);
    }

    const analyses = upcomingMatches
      .slice(0, computeLimit)
      .map((m: any) => {
        const raw = generateStatisticalAnalysis(m, combinedFinished, perfCtx);
        const tier = classifyAnalysisReliability(raw);
        const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : '');
        return {
          ...raw,
          ...tier,
          ouagaDateKey: dk,
          isTodayOuaga: dk === todayOuaga
        };
      })
      .sort((a: any, b: any) => {
        if (a.reliabilityRank !== b.reliabilityRank) return a.reliabilityRank - b.reliabilityRank;
        const aScore = Number(a?.confidence?.percentage ?? 0);
        const bScore = Number(b?.confidence?.percentage ?? 0);
        if (bScore !== aScore) return bScore - aScore;
        return new Date(a.utcDate || 0).getTime() - new Date(b.utcDate || 0).getTime();
      });

    if (rateLimitHit && analyses.every((a: any) => a.insufficientData)) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 429,
        error: 'RATE_LIMIT_429',
        retryAfterSeconds: retryAfterSeconds || 60,
        message: `Limite API football-data.org (HTTP 429) atteinte. Patientez ${retryAfterSeconds || 60}s avant de réessayer.`,
        analyses: []
      };
    }

    const byReliability = { HAUTE: 0, MODEREE: 0, LIMITEE: 0, INSUFFISANTE: 0 };
    const compStatsMap = new Map<string, { code: string; name: string; total: number; analyzable: number }>();
    let analyzableCount = 0;
    let todayMatchesCount = 0;
    let todayAnalyzableCount = 0;
    for (const a of analyses as any[]) {
      if (a.reliabilityTier === 'HAUTE') byReliability.HAUTE++;
      else if (a.reliabilityTier === 'MODEREE') byReliability.MODEREE++;
      else if (a.reliabilityTier === 'LIMITEE') byReliability.LIMITEE++;
      else byReliability.INSUFFISANTE++;
      if (!a.insufficientData) analyzableCount++;
      if (a.isTodayOuaga) {
        todayMatchesCount++;
        if (!a.insufficientData) todayAnalyzableCount++;
      }
      const cName = String(a.competition || 'Compétition Officielle').trim();
      const matchedUpcoming = upcomingById.get(Number(a.matchId));
      const cCode = String(matchedUpcoming?.competition?.code || cName).trim();
      const existing = compStatsMap.get(cCode);
      if (existing) {
        existing.total++;
        if (!a.insufficientData) existing.analyzable++;
      } else {
        compStatsMap.set(cCode, { code: cCode, name: cName, total: 1, analyzable: a.insufficientData ? 0 : 1 });
      }
    }
    const competitionsBreakdown = Array.from(compStatsMap.values()).sort((a, b) => b.total - a.total || a.name.localeCompare(b.name));

    const vipRanking: VipMarketPick[] = (analyses as any[])
      .flatMap((a) => (Array.isArray(a?.vipPicks) ? a.vipPicks : []))
      .filter((p: VipMarketPick) => p && !p.insufficientData)
      .sort((a, b) => b.rankingScore - a.rankingScore || b.probabilityPct - a.probabilityPct)
      .slice(0, 30);

    const allV4Picks = (analyses as any[])
      .flatMap((a) => (Array.isArray(a?.vipPicksV4) ? a.vipPicksV4 : []))
      .filter((p: any) => p && !p.insufficientData);
    const filteredOutPasser = allV4Picks.filter((p: any) => p.confidenceTier === 'PASSER').length;
    const vipRankingV4 = allV4Picks
      .filter((p: any) => p.confidenceTier !== 'PASSER')
      .sort((a: any, b: any) => b.rankingScore - a.rankingScore || b.probabilityPct - a.probabilityPct)
      .slice(0, 40);

    const allV5Picks = (analyses as any[])
      .flatMap((a) => (Array.isArray(a?.vipPicksV5) ? a.vipPicksV5 : []))
      .filter((p: any) => p && !p.insufficientData);
    const filteredOutPasserV5 = allV5Picks.filter((p: any) => p.confidenceTier === 'PASSER').length;
    const vipRankingV5 = allV5Picks
      .filter((p: any) => p.confidenceTier !== 'PASSER')
      .sort((a: any, b: any) => b.rankingScore - a.rankingScore || b.probabilityPct - a.probabilityPct)
      .slice(0, 40);

    const payload = {
      status: 'OK',
      success: true,
      model: 'Poisson + Dixon-Coles V2',
      engineVersion: ENGINE_V2_VERSION,
      engineV3Version: ENGINE_V3_VERSION,
      engineV4Version: ENGINE_V4_VERSION,
      engineV5Version: ENGINE_V5_VERSION,
      timezone: 'Africa/Ouagadougou',
      today: todayOuaga,
      windowDays: spanDays,
      totalAnalyses: analyses.length,
      historyMatchesUsed: combinedFinished.length,
      competitionsEnriched: compDiagnostics,
      summary: {
        totalUpcoming: upcomingMatches.length,
        totalAnalyzed: analyses.length,
        analyzableCount,
        insufficientCount: analyses.length - analyzableCount,
        todayMatchesCount,
        todayAnalyzableCount,
        competitionsCount: competitionsBreakdown.length,
        competitionsBreakdown,
        byReliability
      },
      vipRanking,
      vipRankingV4,
      vipRankingV5,
      filteredOutPasser,
      filteredOutPasserV5,
      rateLimit: getRateLimitSnapshot(),
      rateLimitNote: rateLimitHit
        ? `Quota API football-data.org momentanément atteint (réessayez dans ${retryAfterSeconds || 60}s pour l'enrichissement complet).`
        : null,
      retryAfterSeconds: rateLimitHit ? (retryAfterSeconds || 60) : undefined,
      analyses,
      disclaimer: 'Estimations statistiques classées par niveau de fiabilité des données, jamais des garanties. Analyses Poisson + Dixon-Coles V2 calculées uniquement sur les matchs réels terminés disponibles. Aucune statistique ni cote inventée. LA CONFIANCE RESTE.'
    };
    if (!rateLimitHit) {
      setCached(bulkCacheKey, payload, CACHE_TTL_MATCHES_MS);
    }
    return sliceBulkPayload(payload, 'live');
  });
}

export const SUPPORTED_STANDINGS_COMPETITIONS = [
  { code: 'PL', name: 'Premier League' },
  { code: 'FL1', name: 'Ligue 1' },
  { code: 'PD', name: 'Primera Division (LaLiga)' },
  { code: 'SA', name: 'Serie A' },
  { code: 'BL1', name: 'Bundesliga' },
  { code: 'PPL', name: 'Primeira Liga' },
  { code: 'DED', name: 'Eredivisie' },
  { code: 'ELC', name: 'Championship' },
  { code: 'CL', name: 'UEFA Champions League' },
  { code: 'BSA', name: 'Brasileirão Série A' },
  { code: 'CLI', name: 'Copa Libertadores' },
  { code: 'EC', name: 'European Championship' },
  { code: 'WC', name: 'FIFA World Cup' },
] as const;

const ALLOWED_STANDINGS_CODES = new Set<string>(SUPPORTED_STANDINGS_COMPETITIONS.map((c) => c.code));

export interface AccessibleCompetitionItem {
  id: number | null;
  code: string;
  name: string;
  type: string;
  plan: string | null;
  emblem: string | null;
  country: string;
  areaCode: string;
  areaFlag: string | null;
  continent: WorldContinent;
  currentSeasonStart: string | null;
  currentSeasonEnd: string | null;
  currentMatchday: number | null;
}

/**
 * Découverte automatique de TOUTES les compétitions réellement accessibles
 * avec la clé serveur FOOTBALL_DATA_API_KEY via GET /v4/competitions.
 * Zéro compétition fictive : affiche honnêtement la couverture des 6 continents + International.
 */
export async function getAccessibleCompetitions(options: {
  bypassCache?: boolean;
  continent?: string;
  country?: string;
} = {}) {
  const bypassCache = Boolean(options.bypassCache);
  const cacheKey = 'world_competitions_catalog_v1';

  const applyCatalogFilters = (basePayload: any) => {
    const allComps: AccessibleCompetitionItem[] = Array.isArray(basePayload?.competitions)
      ? basePayload.competitions
      : [];
    const wantedContinentRaw = typeof options.continent === 'string' ? options.continent.trim() : '';
    const wantedCountryRaw = typeof options.country === 'string' ? options.country.trim().toLowerCase() : '';
    const filtered = allComps.filter((c) => {
      if (wantedContinentRaw && wantedContinentRaw.toUpperCase() !== 'ALL' && wantedContinentRaw.toUpperCase() !== 'TOUS') {
        if (c.continent.toLowerCase() !== wantedContinentRaw.toLowerCase()) return false;
      }
      if (wantedCountryRaw && wantedCountryRaw !== 'all' && wantedCountryRaw !== 'tous') {
        if (c.country.toLowerCase() !== wantedCountryRaw && c.areaCode.toLowerCase() !== wantedCountryRaw) return false;
      }
      return true;
    });
    return {
      ...basePayload,
      total: filtered.length,
      totalAccessible: allComps.length,
      competitions: filtered
    };
  };

  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_COMPETITIONS_CATALOG_MS);
    if (cached) return applyCatalogFilters(cached);
  }

  const apiMeta = resolveFootballApiKeyMeta();
  if (!apiMeta.key) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 503,
      error: 'MISSING_API_KEY',
      message: 'FOOTBALL_DATA_API_KEY manquante sur le serveur Render.',
      competitions: [],
      continentCoverage: buildContinentCoverage([])
    };
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/competitions`;
    const fetched = await scheduleFootballDataFetch(url, apiMeta.key!, 'catalogue mondial /v4/competitions');
    if (fetched.kind === 'rate_limited') {
      const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1000);
      if (stale) {
        return applyCatalogFilters({
          ...stale,
          rateLimited: true,
          retryAfterSeconds: fetched.retryAfterSeconds
        });
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 429,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: fetched.retryAfterSeconds,
        message: fetched.message,
        competitions: [],
        continentCoverage: buildContinentCoverage([])
      };
    }
    if (fetched.kind === 'network_error') {
      const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1000);
      if (stale) return applyCatalogFilters(stale);
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: fetched.error.message,
        competitions: [],
        continentCoverage: buildContinentCoverage([])
      };
    }

    const resp = fetched.response;
    if (!resp.ok) {
      const bodyText = await resp.text().catch(() => '');
      const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1000);
      if (stale && (resp.status === 429 || resp.status >= 500)) {
        return applyCatalogFilters(stale);
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: resp.status,
        error: resp.status === 400 || resp.status === 403 ? 'INVALID_API_KEY_OR_TIER' : 'UPSTREAM_ERROR',
        message: `football-data.org /v4/competitions a répondu HTTP ${resp.status}${bodyText ? ` : ${bodyText.slice(0, 140)}` : ''}`,
        competitions: [],
        continentCoverage: buildContinentCoverage([])
      };
    }

    const json: any = await resp.json();
    const rawList: any[] = Array.isArray(json?.competitions) ? json.competitions : [];
    const mapped: AccessibleCompetitionItem[] = rawList
      .filter((c) => c && typeof c === 'object' && (c.code || c.name))
      .map((c) => {
        const code = String(c.code || c.id || '').trim().toUpperCase();
        const name = String(c.name || code).trim();
        const areaName = String(c.area?.name || '').trim();
        const areaCode = String(c.area?.code || '').trim().toUpperCase();
        const continent = resolveContinentForArea(areaName, areaCode, code, name);
        if (code && /^[A-Z0-9]{2,6}$/.test(code)) {
          discoveredCompetitionCodes.add(code);
        }
        return {
          id: typeof c.id === 'number' ? c.id : null,
          code,
          name,
          type: String(c.type || 'LEAGUE').trim(),
          plan: c.plan ? String(c.plan) : null,
          emblem: c.emblem ? String(c.emblem) : null,
          country: areaName || (continent === 'International' ? 'International' : continent),
          areaCode,
          areaFlag: c.area?.flag ? String(c.area.flag) : null,
          continent,
          currentSeasonStart: c.currentSeason?.startDate || null,
          currentSeasonEnd: c.currentSeason?.endDate || null,
          currentMatchday: typeof c.currentSeason?.currentMatchday === 'number' ? c.currentSeason.currentMatchday : null
        };
      })
      .sort((a, b) => a.continent.localeCompare(b.continent) || a.country.localeCompare(b.country) || a.name.localeCompare(b.name));

    const continentCoverage = buildContinentCoverage(mapped);
    const countriesSet = new Map<string, { country: string; continent: WorldContinent; areaCode: string; count: number }>();
    for (const c of mapped) {
      const existing = countriesSet.get(c.country);
      if (existing) existing.count++;
      else countriesSet.set(c.country, { country: c.country, continent: c.continent, areaCode: c.areaCode, count: 1 });
    }
    const unavailableContinents = continentCoverage
      .filter((item) => !item.accessible && item.continent !== 'International')
      .map((item) => item.continent);

    const payload = {
      status: 'OK',
      success: true,
      source: 'live',
      provider: 'football-data.org v4',
      syncedAtUtc: new Date().toISOString(),
      continents: WORLD_CONTINENTS,
      continentCoverage,
      countries: Array.from(countriesSet.values()).sort((a, b) => b.count - a.count || a.country.localeCompare(b.country)),
      competitions: mapped,
      total: mapped.length,
      totalAccessible: mapped.length,
      unavailableContinents,
      disclaimer:
        unavailableContinents.length > 0
          ? `Votre formule football-data.org V4 actuelle n’inclut pas de compétitions accessibles pour : ${unavailableContinents.join(', ')}. Aucune compétition fictive n’est ajoutée.`
          : 'Toutes les régions couvertes par votre formule football-data.org V4 sont synchronisées.'
    };

    setCached(cacheKey, payload, CACHE_TTL_COMPETITIONS_CATALOG_MS);
    return applyCatalogFilters(payload);
  });
}

export async function getCompetitionStandings(
  rawCompetitionCode = 'PL',
  options?: { bypassCache?: boolean }
) {
  const code = String(rawCompetitionCode || 'PL').trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(code) || (!ALLOWED_STANDINGS_CODES.has(code) && !discoveredCompetitionCodes.has(code))) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_COMPETITION',
      message: `Code compétition invalide ou non supporté : ${code}. Codes acceptés : ${Array.from(new Set([...ALLOWED_STANDINGS_CODES, ...discoveredCompetitionCodes])).join(', ')}.`,
      standings: []
    };
  }

  const cacheKey = `standings_${code}`;
  if (!options?.bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_COMP_MS);
    if (cached) return cached;
  }

  const apiMeta = resolveFootballApiKeyMeta();
  if (!apiMeta.key) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 503,
      error: 'MISSING_API_KEY',
      message: 'FOOTBALL_DATA_API_KEY manquante sur le serveur Render.',
      standings: []
    };
  }

  return runDeduplicated(cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/competitions/${encodeURIComponent(code)}/standings`;
    const fetched = await scheduleFootballDataFetch(url, apiMeta.key!, `classement ${code}`);
    if (fetched.kind === 'rate_limited') {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 429,
        error: 'RATE_LIMIT_429',
        retryAfterSeconds: fetched.retryAfterSeconds,
        message: fetched.message,
        standings: []
      };
    }
    if (fetched.kind === 'network_error') {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 503,
        error: 'NETWORK_ERROR',
        message: fetched.error.message,
        standings: []
      };
    }

    const res = fetched.response;
    const rawText = await res.text();
    if (!res.ok) {
      if (isInvalidTokenErrorResponse(res.status, rawText)) {
        return {
          status: 'ERROR',
          success: false,
          httpStatus: res.status,
          error: 'INVALID_API_KEY',
          message: 'Clé FOOTBALL_DATA_API_KEY invalide ou rejetée par football-data.org V4.',
          standings: []
        };
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: res.status,
        error: res.status === 403 ? 'FORBIDDEN_COMPETITION' : res.status === 429 ? 'RATE_LIMIT_429' : 'UPSTREAM_ERROR',
        message: `Erreur football-data.org V4 (HTTP ${res.status}) lors de la récupération du classement ${code}.`,
        standings: []
      };
    }

    let parsed: any;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 502,
        error: 'INVALID_JSON',
        message: 'Réponse JSON invalide reçue de football-data.org V4.',
        standings: []
      };
    }

    const standingsGroups = Array.isArray(parsed?.standings) ? parsed.standings : [];
    const totalGroup =
      standingsGroups.find((g: any) => String(g?.type || '').toUpperCase() === 'TOTAL' && Array.isArray(g?.table)) ||
      standingsGroups.find((g: any) => Array.isArray(g?.table)) ||
      null;

    const rawTable = totalGroup && Array.isArray(totalGroup.table) ? totalGroup.table : [];
    const table = rawTable.map((row: any) => ({
      position: Number(row?.position) || 0,
      teamId: Number(row?.team?.id) || 0,
      teamName: String(row?.team?.name || '').trim(),
      shortName: String(row?.team?.shortName || row?.team?.name || '').trim(),
      tla: String(row?.team?.tla || '').trim(),
      crest: row?.team?.crest ? String(row.team.crest) : null,
      playedGames: Number(row?.playedGames) || 0,
      won: Number(row?.won) || 0,
      draw: Number(row?.draw) || 0,
      lost: Number(row?.lost) || 0,
      points: Number(row?.points) || 0,
      goalsFor: Number(row?.goalsFor) || 0,
      goalsAgainst: Number(row?.goalsAgainst) || 0,
      goalDifference: Number(row?.goalDifference) || 0,
      form: row?.form ? String(row.form) : null
    }));

    const payload = {
      status: 'OK',
      success: true,
      source: 'football-data.org API V4',
      competition: {
        code: String(parsed?.competition?.code || code),
        name: String(parsed?.competition?.name || code),
        emblem: parsed?.competition?.emblem ? String(parsed.competition.emblem) : null
      },
      season: {
        startDate: parsed?.season?.startDate || null,
        endDate: parsed?.season?.endDate || null,
        currentMatchday: parsed?.season?.currentMatchday ?? null
      },
      stage: totalGroup?.stage || null,
      type: totalGroup?.type || 'TOTAL',
      updatedAtUtc: new Date().toISOString(),
      totalTeams: table.length,
      table,
      supportedCompetitions: SUPPORTED_STANDINGS_COMPETITIONS
    };
    setCached(cacheKey, payload, CACHE_TTL_COMP_MS);
    return { ...payload, cacheStatus: 'live' };
  });
}

// ================= ANALYSE PERSONNALISÉE : RECHERCHE D'ÉQUIPES & POISSON 5M =================

export interface OfficialTeamSummary {
  id: number;
  name: string;
  shortName: string;
  tla: string;
  crest: string | null;
  competitionCode: string | null;
  competitionName: string | null;
}

const CACHE_TTL_TEAM_DIR_MS = 6 * 60 * 60 * 1000; // 6 heures par compétition
const TEAM_SEARCH_COMPETITIONS = ['PL', 'PD', 'SA', 'BL1', 'FL1', 'PPL', 'DED', 'ELC', 'CL', 'BSA', 'CLI', 'EC', 'WC'] as const;

const TEAM_SEARCH_ALIASES: Record<string, string[]> = {
  // France (FL1)
  psg: ['paris saint germain', 'paris sg'],
  'paris sg': ['paris saint germain'],
  om: ['olympique de marseille', 'marseille'],
  ol: ['olympique lyonnais', 'lyon'],
  asse: ['as saint etienne', 'saint etienne'],
  'as saint etienne': ['saint etienne'],
  losc: ['lille osc', 'lille'],
  'as monaco': ['monaco'],
  rennes: ['stade rennais'],
  nice: ['ogc nice'],
  lens: ['rc lens'],
  nantes: ['fc nantes'],
  strasbourg: ['rc strasbourg alsace'],
  toulouse: ['toulouse fc'],
  // Angleterre (PL / ELC)
  'man city': ['manchester city'],
  mcfc: ['manchester city'],
  'man utd': ['manchester united'],
  'man united': ['manchester united'],
  mufc: ['manchester united'],
  spurs: ['tottenham hotspur'],
  wolves: ['wolverhampton wanderers'],
  nufc: ['newcastle united'],
  newcastle: ['newcastle united'],
  villa: ['aston villa'],
  'west ham': ['west ham united'],
  'crystal palace': ['crystal palace fc'],
  'nottingham forest': ['nottingham forest fc'],
  arsenal: ['arsenal fc'],
  liverpool: ['liverpool fc'],
  lfc: ['liverpool fc'],
  chelsea: ['chelsea fc'],
  cfc: ['chelsea fc'],
  // Espagne (PD)
  barca: ['fc barcelona', 'barcelona'],
  'barça': ['fc barcelona', 'barcelona'],
  rma: ['real madrid'],
  'real madrid': ['real madrid cf'],
  'real betis': ['real betis balompie'],
  betis: ['real betis balompie', 'real betis'],
  'real sociedad': ['real sociedad de futbol'],
  sociedad: ['real sociedad de futbol', 'real sociedad'],
  atleti: ['club atletico de madrid', 'atletico de madrid', 'atletico madrid'],
  atletico: ['club atletico de madrid', 'atletico de madrid', 'atletico madrid'],
  'atletico madrid': ['club atletico de madrid', 'atletico de madrid'],
  atm: ['club atletico de madrid', 'atletico de madrid'],
  bilbao: ['athletic club'],
  'athletic bilbao': ['athletic club'],
  seville: ['sevilla fc', 'sevilla'],
  valence: ['valencia cf', 'valencia'],
  // Allemagne (BL1)
  bayern: ['fc bayern munchen', 'bayern munchen'],
  'bayern munich': ['fc bayern munchen', 'bayern munchen'],
  bvb: ['borussia dortmund'],
  dortmund: ['borussia dortmund'],
  gladbach: ['borussia monchengladbach'],
  'b monchengladbach': ['borussia monchengladbach'],
  leverkusen: ['bayer 04 leverkusen'],
  b04: ['bayer 04 leverkusen'],
  leipzig: ['rb leipzig'],
  rbl: ['rb leipzig'],
  frankfurt: ['eintracht frankfurt'],
  sge: ['eintracht frankfurt'],
  stuttgart: ['vfb stuttgart'],
  // Italie (SA)
  juve: ['juventus fc', 'juventus'],
  juventus: ['juventus fc'],
  'inter milan': ['fc internazionale milano', 'internazionale milano'],
  'fc inter': ['fc internazionale milano', 'internazionale milano'],
  'ac milan': ['ac milan'],
  acm: ['ac milan'],
  naples: ['ssc napoli', 'napoli'],
  'as roma': ['as roma'],
  lazio: ['ss lazio'],
  // Portugal / Pays-Bas (PPL / DED)
  'sporting cp': ['sporting clube de portugal'],
  scp: ['sporting clube de portugal', 'sporting cp'],
  'sporting lisbonne': ['sporting clube de portugal', 'sporting cp'],
  benfica: ['sl benfica'],
  porto: ['fc porto'],
  ajax: ['afc ajax'],
  psv: ['psv eindhoven', 'psv'],
  feyenoord: ['feyenoord rotterdam'],
};

const AMBIGUOUS_SINGLE_TOKENS = new Set([
  'real',
  'milan',
  'inter',
  'sporting',
  'manchester',
  'united',
  'city',
  'borussia',
  'athletic',
  'olympique',
  'paris',
  'madrid',
  'london',
  'rome',
  'fc',
  'sc',
  'ac',
  'as',
]);

function normalizeTeamQuery(raw: string): string {
  return String(raw || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

function registerTeamInMap(map: Map<number, OfficialTeamSummary>, rawTeam: any, compCode?: string | null, compName?: string | null) {
  const id = Number(rawTeam?.id);
  const name = String(rawTeam?.name || '').trim();
  if (!Number.isFinite(id) || id <= 0 || !name) return;
  const existing = map.get(id);
  map.set(id, {
    id,
    name,
    shortName: String(rawTeam?.shortName || existing?.shortName || name).trim(),
    tla: String(rawTeam?.tla || existing?.tla || '').trim(),
    crest: rawTeam?.crest ? String(rawTeam.crest) : (existing?.crest || null),
    competitionCode: compCode || existing?.competitionCode || null,
    competitionName: compName || existing?.competitionName || null,
  });
}

export function pickSafeUniqueTeamCandidate(
  query: string,
  candidates: Array<OfficialTeamSummary & { score: number }>
): OfficialTeamSummary | null {
  if (!Array.isArray(candidates) || candidates.length === 0) return null;
  const qNorm = normalizeTeamQuery(query);
  // Jamais d'auto-sélection silencieuse sur un mot unique notoirement ambigu (ex: "Real", "Milan", "Manchester")
  if (AMBIGUOUS_SINGLE_TOKENS.has(qNorm) && candidates.length > 1) {
    return null;
  }
  const top = candidates[0];
  const second = candidates[1];
  if (!top || top.score < 85) return null;
  if (candidates.length === 1) {
    return AMBIGUOUS_SINGLE_TOKENS.has(qNorm) && top.score < 96 ? null : top;
  }
  if (top.score >= 96 && (!second || top.score - second.score >= 6)) {
    return top;
  }
  return null;
}

export function rankOfficialTeamCandidates(
  teams: OfficialTeamSummary[],
  rawQuery: string,
  options: { aliases?: string[]; competitionHint?: string | null } = {}
): Array<OfficialTeamSummary & { score: number }> {
  const norm = normalizeTeamQuery(rawQuery);
  const compHint = String(options.competitionHint || '').trim().toUpperCase();
  const extraAliases = Array.isArray(options.aliases)
    ? options.aliases.map((a) => normalizeTeamQuery(a)).filter((a) => a.length >= 2).slice(0, 4)
    : [];
  const scored: Array<OfficialTeamSummary & { score: number }> = [];
  for (const t of teams) {
    let best = scoreTeamMatch(t, norm);
    for (const al of extraAliases) {
      if (AMBIGUOUS_SINGLE_TOKENS.has(al)) continue;
      best = Math.max(best, scoreTeamMatch(t, al));
    }
    if (best > 0) {
      // Bonus mineur de départage uniquement si la compétition correspond déjà exactement (jamais sur un faux match)
      const compBonus =
        compHint && t.competitionCode && t.competitionCode.toUpperCase() === compHint ? 2 : 0;
      scored.push({ ...t, score: Math.min(100, best + compBonus) });
    }
  }
  scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
  return scored;
}

function scoreTeamMatch(team: OfficialTeamSummary, rawNorm: string): number {
  if (!rawNorm) return 0;
  const nameNorm = normalizeTeamQuery(team.name);
  const shortNorm = normalizeTeamQuery(team.shortName);
  const tlaNorm = normalizeTeamQuery(team.tla);
  const aliases = TEAM_SEARCH_ALIASES[rawNorm] || [];
  const targets = [rawNorm, ...aliases];

  let best = 0;
  for (const q of targets) {
    if (!q) continue;
    if (nameNorm === q || shortNorm === q || (tlaNorm && tlaNorm === q)) {
      best = Math.max(best, 100);
      continue;
    }
    const strippedName = nameNorm
      .replace(/\b(fc|cf|sc|ac|as|sl|ssc|afc|sv|tsg|vfb|vfl|rc|cd|ud|ca|club|de)\b/g, ' ')
      .replace(/\s+/g, ' ')
      .trim();
    if (strippedName === q && !AMBIGUOUS_SINGLE_TOKENS.has(q)) {
      best = Math.max(best, 96);
      continue;
    }
    if (shortNorm.startsWith(q) || nameNorm.startsWith(q)) {
      best = Math.max(best, AMBIGUOUS_SINGLE_TOKENS.has(q) ? 78 : 88);
      continue;
    }
    const qTokens = q.split(' ').filter((t) => t.length >= 2);
    if (qTokens.length > 0 && qTokens.every((tok) => nameNorm.includes(tok) || shortNorm.includes(tok))) {
      best = Math.max(best, q.length >= 4 ? 82 : 70);
      continue;
    }
    if (q.length >= 3 && (nameNorm.includes(q) || shortNorm.includes(q))) {
      best = Math.max(best, 72);
    }
  }
  return best;
}

async function fetchCompetitionTeamsCached(
  compCode: string,
  apiKey: string,
  bypassCache = false
): Promise<{ ok: boolean; teams: OfficialTeamSummary[]; httpStatus?: number; error?: string; message?: string }> {
  const code = String(compCode || '').trim().toUpperCase();
  const cacheKey = `comp_teams_${code}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_TEAM_DIR_MS);
    if (cached && Array.isArray(cached.teams)) {
      return { ok: true, teams: cached.teams };
    }
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/competitions/${encodeURIComponent(code)}/teams`;
    const fetched = await scheduleFootballDataFetch(url, apiKey, `/competitions/${code}/teams`);
    if (fetched.kind === 'rate_limited') {
      const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1000);
      if (stale && Array.isArray(stale.teams)) {
        return { ok: true, teams: stale.teams };
      }
      return { ok: false, teams: [], httpStatus: 429, error: 'RATE_LIMIT_EXCEEDED', message: fetched.message };
    }
    if (fetched.kind === 'network_error') {
      return { ok: false, teams: [], httpStatus: 503, error: 'NETWORK_ERROR', message: fetched.error.message };
    }
    const res = fetched.response;
    if (res.status !== 200) {
      const errText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(errText, res.status, res.headers?.get?.('content-type'));
      if (res.status === 429) {
        const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1000);
        if (stale && Array.isArray(stale.teams)) {
          return { ok: true, teams: stale.teams };
        }
      }
      const tokenRejected = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        ok: false,
        teams: [],
        httpStatus: res.status,
        error: tokenRejected ? 'INVALID_API_KEY' : res.status === 429 ? 'RATE_LIMIT_EXCEEDED' : res.status === 403 ? 'FORBIDDEN' : `HTTP_${res.status}`,
        message: apiMessage || `Erreur HTTP ${res.status} sur /competitions/${code}/teams`
      };
    }
    const parsed = await safeParseJsonResponse(res, `/competitions/${code}/teams`);
    if (!parsed.ok) {
      return { ok: false, teams: [], httpStatus: parsed.httpStatus, error: parsed.error, message: parsed.message };
    }
    const compName = String(parsed.data?.competition?.name || code).trim();
    const rawTeams = Array.isArray(parsed.data?.teams) ? parsed.data.teams : [];
    const list: OfficialTeamSummary[] = [];
    for (const t of rawTeams) {
      const id = Number(t?.id);
      const name = String(t?.name || '').trim();
      if (!Number.isFinite(id) || id <= 0 || !name) continue;
      list.push({
        id,
        name,
        shortName: String(t?.shortName || name).trim(),
        tla: String(t?.tla || '').trim(),
        crest: t?.crest ? String(t.crest) : null,
        competitionCode: code,
        competitionName: compName,
      });
    }
    setCached(cacheKey, { teams: list }, CACHE_TTL_TEAM_DIR_MS);
    return { ok: true, teams: list };
  });
}

function collectSeedTeamsFromCache(map: Map<number, OfficialTeamSummary>) {
  for (const [key, entry] of Object.entries(cacheStore)) {
    const data = entry?.data;
    if (!data) continue;
    if (key.startsWith('comp_teams_') && Array.isArray(data.teams)) {
      for (const t of data.teams) {
        registerTeamInMap(map, t, t.competitionCode, t.competitionName);
      }
    } else if (Array.isArray(data.matches)) {
      for (const m of data.matches) {
        registerTeamInMap(map, m?.homeTeam, m?.competition?.code, m?.competition?.name);
        registerTeamInMap(map, m?.awayTeam, m?.competition?.code, m?.competition?.name);
      }
    } else if (Array.isArray(data.table)) {
      const cc = data?.competition?.code || null;
      const cn = data?.competition?.name || null;
      for (const r of data.table) {
        registerTeamInMap(map, { id: r?.teamId, name: r?.teamName, shortName: r?.shortName, tla: r?.tla, crest: r?.crest }, cc, cn);
      }
    }
  }
}

export async function searchTeams(
  rawQuery: string,
  options: { limit?: number; bypassCache?: boolean; allowNetworkScan?: boolean } = {}
): Promise<{
  status: 'OK' | 'ERROR';
  success: boolean;
  httpStatus?: number;
  error?: string;
  query: string;
  count: number;
  teams: Array<OfficialTeamSummary & { score: number }>;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  competitionsScanned?: string[];
  cacheHit?: boolean;
  message: string;
}> {
  const apiKey = getApiKey();
  const query = String(rawQuery || '').trim().slice(0, 80);
  const norm = normalizeTeamQuery(query);
  const limit = Math.min(20, Math.max(1, Number(options.limit) || 10));

  if (!apiKey) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 503,
      error: 'API_KEY_MISSING',
      query,
      count: 0,
      teams: [],
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur Render.'
    };
  }
  if (!norm || norm.length < 2) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_TEAM_QUERY',
      query,
      count: 0,
      teams: [],
      message: 'Veuillez saisir au moins 2 caractères pour rechercher une équipe.'
    };
  }

  const bypassCache = isRefreshRequested(options);
  const allowNetworkScan = options.allowNetworkScan !== false;
  const teamMap = new Map<number, OfficialTeamSummary>();
  collectSeedTeamsFromCache(teamMap);

  const scoreAndRank = () => {
    const scored: Array<OfficialTeamSummary & { score: number }> = [];
    for (const t of teamMap.values()) {
      const s = scoreTeamMatch(t, norm);
      if (s > 0) scored.push({ ...t, score: s });
    }
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return scored;
  };

  let ranked = scoreAndRank();
  const negCacheKey = `team_search_miss_${norm}`;
  if (!bypassCache && allowNetworkScan && ranked.length === 0 && getCached(negCacheKey, 10 * 60 * 1000)) {
    return {
      status: 'OK',
      success: true,
      query,
      count: 0,
      teams: [],
      competitionsScanned: [],
      cacheHit: true,
      message: `Aucune équipe officielle trouvée pour « ${query} » dans les compétitions football-data.org V4 accessibles.`
    };
  }
  let rateLimited = false;
  let retryAfterSeconds: number | undefined;
  const competitionsScanned: string[] = [];

  // Si aucune correspondance exacte/forte en cache, scanner les compétitions officielles football-data.org V4 (cachées 6h)
  if (allowNetworkScan && (ranked.length === 0 || ranked[0].score < 88)) {
    const liveMatchesRes = await getUpcomingMatches({ bypassCache: false });
    if (liveMatchesRes.status === 'OK' && Array.isArray(liveMatchesRes.matches)) {
      for (const m of liveMatchesRes.matches) {
        registerTeamInMap(teamMap, m?.homeTeam, m?.competition?.code, m?.competition?.name);
        registerTeamInMap(teamMap, m?.awayTeam, m?.competition?.code, m?.competition?.name);
      }
      ranked = scoreAndRank();
    } else if (liveMatchesRes.error === 'INVALID_API_KEY' || liveMatchesRes.httpStatus === 401) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: liveMatchesRes.httpStatus || 400,
        error: liveMatchesRes.error,
        query,
        count: 0,
        teams: [],
        message: liveMatchesRes.message || 'Clé FOOTBALL_DATA_API_KEY invalide.'
      };
    }

    let liveCompCalls = 0;
    for (const code of TEAM_SEARCH_COMPETITIONS) {
      if (ranked.length > 0 && ranked[0].score >= 96) break;
      const cachedComp = !bypassCache && Boolean(getCached(`comp_teams_${code}`, CACHE_TTL_TEAM_DIR_MS));
      if (!cachedComp) {
        const snap = getRateLimitSnapshot();
        if (snap.cooldownActive) {
          rateLimited = true;
          retryAfterSeconds = snap.retryAfterSeconds;
          break;
        }
        if (snap.requestsInCurrentMinute >= MAX_OUTBOUND_PER_WINDOW - 1) {
          if (ranked.length === 0) {
            rateLimited = true;
            retryAfterSeconds = snap.retryAfterSeconds || 60;
          }
          break;
        }
        if (liveCompCalls >= 4) {
          break;
        }
      }

      const compTeams = await fetchCompetitionTeamsCached(code, apiKey, bypassCache);
      if (!cachedComp) liveCompCalls++;
      competitionsScanned.push(code);

      if (compTeams.ok) {
        for (const t of compTeams.teams) {
          registerTeamInMap(teamMap, t, t.competitionCode, t.competitionName);
        }
        ranked = scoreAndRank();
      } else if (compTeams.error === 'INVALID_API_KEY' || compTeams.httpStatus === 401) {
        return {
          status: 'ERROR',
          success: false,
          httpStatus: compTeams.httpStatus || 400,
          error: compTeams.error,
          query,
          count: 0,
          teams: [],
          message: compTeams.message || 'Clé FOOTBALL_DATA_API_KEY invalide.'
        };
      } else if (compTeams.httpStatus === 429) {
        rateLimited = true;
        retryAfterSeconds = getRateLimitSnapshot().retryAfterSeconds || 60;
        break;
      }
    }
  }

  const sliced = ranked.slice(0, limit);
  if (sliced.length === 0 && !rateLimited && allowNetworkScan) {
    setCached(negCacheKey, { miss: true }, 10 * 60 * 1000);
  }
  return {
    status: 'OK',
    success: true,
    query,
    count: sliced.length,
    teams: sliced,
    ...(rateLimited ? { rateLimited: true, retryAfterSeconds: retryAfterSeconds || 60 } : {}),
    competitionsScanned,
    message:
      sliced.length > 0
        ? `${sliced.length} équipe(s) officielle(s) trouvée(s) sur football-data.org V4.`
        : rateLimited
          ? `Limite API football-data.org atteinte pendant la recherche. Réessayez dans ${retryAfterSeconds || 60}s.`
          : `Aucune équipe officielle trouvée pour « ${query} » dans les compétitions football-data.org V4 accessibles.`
  };
}

async function fetchTeamProfileById(
  teamId: number,
  apiKey: string
): Promise<OfficialTeamSummary | null> {
  const seed = new Map<number, OfficialTeamSummary>();
  collectSeedTeamsFromCache(seed);
  if (seed.has(teamId)) return seed.get(teamId)!;

  const cacheKey = `team_profile_${teamId}`;
  const cached = getCached(cacheKey, CACHE_TTL_TEAM_DIR_MS);
  if (cached?.team) return cached.team;

  const url = `${FOOTBALL_DATA_BASE_URL}/teams/${teamId}`;
  const fetched = await scheduleFootballDataFetch(url, apiKey, `/teams/${teamId}`);
  if (fetched.kind !== 'response' || fetched.response.status !== 200) return null;
  const parsed = await safeParseJsonResponse(fetched.response, `/teams/${teamId}`);
  if (!parsed.ok || !parsed.data?.id) return null;
  const team: OfficialTeamSummary = {
    id: Number(parsed.data.id),
    name: String(parsed.data.name || '').trim(),
    shortName: String(parsed.data.shortName || parsed.data.name || '').trim(),
    tla: String(parsed.data.tla || '').trim(),
    crest: parsed.data.crest ? String(parsed.data.crest) : null,
    competitionCode: parsed.data.runningCompetitions?.[0]?.code || null,
    competitionName: parsed.data.runningCompetitions?.[0]?.name || null,
  };
  setCached(cacheKey, { team }, CACHE_TTL_TEAM_DIR_MS);
  return team;
}

export async function analyzeCustomMatchup(
  input: {
    home?: string;
    away?: string;
    homeId?: number | string | null;
    awayId?: number | string | null;
    homeAliases?: string[];
    awayAliases?: string[];
    competitionHint?: string | null;
  },
  options: { bypassCache?: boolean; refresh?: boolean | string } = {}
) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 503,
      error: 'API_KEY_MISSING',
      message: 'Clé FOOTBALL_DATA_API_KEY non définie sur le serveur Render.'
    };
  }

  const homeQuery = String(input.home || '').trim().slice(0, 80);
  const awayQuery = String(input.away || '').trim().slice(0, 80);
  const homeAliases = Array.isArray(input.homeAliases)
    ? input.homeAliases.map((s) => String(s || '').trim()).filter((s) => s.length >= 2).slice(0, 3)
    : [];
  const awayAliases = Array.isArray(input.awayAliases)
    ? input.awayAliases.map((s) => String(s || '').trim()).filter((s) => s.length >= 2).slice(0, 3)
    : [];
  const competitionHint = input.competitionHint ? String(input.competitionHint).trim().toUpperCase().slice(0, 8) : null;
  const explicitHomeId = isValidNumericId(input.homeId) ? Number(input.homeId) : null;
  const explicitAwayId = isValidNumericId(input.awayId) ? Number(input.awayId) : null;
  const bypassCache = isRefreshRequested(options);

  if (!explicitHomeId && normalizeTeamQuery(homeQuery).length < 2) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_HOME_TEAM',
      message: 'Veuillez saisir le nom de l’équipe à domicile (minimum 2 caractères).'
    };
  }
  if (!explicitAwayId && normalizeTeamQuery(awayQuery).length < 2) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'INVALID_AWAY_TEAM',
      message: 'Veuillez saisir le nom de l’équipe à l’extérieur (minimum 2 caractères).'
    };
  }

  const resolveCandidatesWithAliases = async (primaryQuery: string, aliases: string[]) => {
    const first = await searchTeams(primaryQuery, { limit: 8, bypassCache: false });
    if (first.status === 'ERROR') return first;
    const mergedMap = new Map<number, OfficialTeamSummary>();
    for (const t of first.teams) mergedMap.set(t.id, t);
    let lastRateLimited = first.rateLimited;
    let lastRetryAfter = first.retryAfterSeconds;
    if (first.teams.length === 0 || (first.teams[0]?.score ?? 0) < 96) {
      for (const alias of aliases) {
        if (AMBIGUOUS_SINGLE_TOKENS.has(normalizeTeamQuery(alias))) continue;
        const alt = await searchTeams(alias, { limit: 8, bypassCache: false });
        if (alt.status === 'ERROR') continue;
        if (alt.rateLimited) {
          lastRateLimited = true;
          lastRetryAfter = alt.retryAfterSeconds || lastRetryAfter;
        }
        for (const t of alt.teams) mergedMap.set(t.id, t);
        if (alt.teams[0]?.score >= 96) break;
      }
    }
    const reranked = rankOfficialTeamCandidates(Array.from(mergedMap.values()), primaryQuery, {
      aliases,
      competitionHint,
    }).slice(0, 8);
    return {
      ...first,
      teams: reranked,
      rateLimited: lastRateLimited,
      retryAfterSeconds: lastRetryAfter,
    };
  };

  // Résolution officielle des deux équipes sur football-data.org V4 (anti-confusion stricte)
  let homeTeam: OfficialTeamSummary | null = null;
  let awayTeam: OfficialTeamSummary | null = null;
  let homeCandidates: Array<OfficialTeamSummary & { score: number }> = [];
  let awayCandidates: Array<OfficialTeamSummary & { score: number }> = [];

  if (explicitHomeId) {
    homeTeam = await fetchTeamProfileById(explicitHomeId, apiKey);
    if (!homeTeam) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 404,
        error: 'HOME_TEAM_NOT_FOUND',
        message: `Équipe à domicile introuvable (#${explicitHomeId}) sur football-data.org V4.`
      };
    }
  } else {
    const hSearch = await resolveCandidatesWithAliases(homeQuery, homeAliases);
    if (hSearch.status === 'ERROR') return hSearch;
    homeCandidates = hSearch.teams;
    if (homeCandidates.length === 0) {
      if (hSearch.rateLimited) {
        return {
          status: 'ERROR',
          success: false,
          httpStatus: 429,
          error: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: hSearch.retryAfterSeconds,
          message: hSearch.message,
          homeCandidates: []
        };
      }
      const afFallback = await tryCustomMatchupViaApiFootball(homeQuery, awayQuery, { bypassCache });
      if (afFallback) return afFallback;
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 404,
        error: 'HOME_TEAM_NOT_FOUND',
        message: `Équipe à domicile « ${homeQuery} » introuvable dans les 13 compétitions gratuites football-data.org V4 (PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC). Aucune équipe inventée ou substituée.`,
        homeCandidates: []
      };
    }
    homeTeam = pickSafeUniqueTeamCandidate(homeQuery, homeCandidates);
  }

  if (explicitAwayId) {
    awayTeam = await fetchTeamProfileById(explicitAwayId, apiKey);
    if (!awayTeam) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 404,
        error: 'AWAY_TEAM_NOT_FOUND',
        message: `Équipe à l’extérieur introuvable (#${explicitAwayId}) sur football-data.org V4.`
      };
    }
  } else {
    const aSearch = await resolveCandidatesWithAliases(awayQuery, awayAliases);
    if (aSearch.status === 'ERROR') return aSearch;
    awayCandidates = aSearch.teams;
    if (awayCandidates.length === 0) {
      if (aSearch.rateLimited) {
        return {
          status: 'ERROR',
          success: false,
          httpStatus: 429,
          error: 'RATE_LIMIT_EXCEEDED',
          retryAfterSeconds: aSearch.retryAfterSeconds,
          message: aSearch.message,
          homeCandidates: homeTeam ? [homeTeam] : homeCandidates,
          awayCandidates: []
        };
      }
      const afFallback = await tryCustomMatchupViaApiFootball(homeQuery, awayQuery, { bypassCache });
      if (afFallback) return afFallback;
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 404,
        error: 'AWAY_TEAM_NOT_FOUND',
        message: `Équipe à l’extérieur « ${awayQuery} » introuvable dans les 13 compétitions gratuites football-data.org V4 (PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC). Aucune équipe inventée ou substituée.`,
        homeCandidates: homeTeam ? [homeTeam] : homeCandidates,
        awayCandidates: []
      };
    }
    awayTeam = pickSafeUniqueTeamCandidate(awayQuery, awayCandidates);
  }

  // Désambiguïsation propre si plusieurs équipes similaires correspondent
  if (!homeTeam || !awayTeam) {
    const needsHome = !homeTeam;
    const needsAway = !awayTeam;
    return {
      status: 'AMBIGUOUS',
      success: false,
      httpStatus: 200,
      error: 'AMBIGUOUS_TEAM',
      message:
        needsHome && needsAway
          ? 'Plusieurs équipes officielles correspondent aux deux noms. Sélectionnez les équipes exactes.'
          : needsHome
            ? `Plusieurs équipes correspondent à « ${homeQuery} ». Choisissez l’équipe à domicile exacte.`
            : `Plusieurs équipes correspondent à « ${awayQuery} ». Choisissez l’équipe à l’extérieur exacte.`,
      homeTeam,
      awayTeam,
      homeCandidates: needsHome ? homeCandidates : (homeTeam ? [homeTeam] : []),
      awayCandidates: needsAway ? awayCandidates : (awayTeam ? [awayTeam] : []),
    };
  }

  if (homeTeam.id === awayTeam.id) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'SAME_TEAM',
      message: 'Veuillez sélectionner deux équipes différentes pour l’analyse personnalisée.'
    };
  }

  const cacheKey = `custom_analysis_${homeTeam.id}_vs_${awayTeam.id}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_ANALYSIS_MS);
    if (cached) {
      return { ...cached, rateLimit: getRateLimitSnapshot() };
    }
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const homeLast5 = await fetchTeamLast5FinishedMatches(homeTeam!.id, { bypassCache });
    if (homeLast5.error === 'INVALID_API_KEY' || homeLast5.httpStatus === 401) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: homeLast5.httpStatus || 400,
        error: homeLast5.error,
        message: homeLast5.message
      };
    }
    const awayLast5 = await fetchTeamLast5FinishedMatches(awayTeam!.id, { bypassCache });
    if (awayLast5.error === 'INVALID_API_KEY' || awayLast5.httpStatus === 401) {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: awayLast5.httpStatus || 400,
        error: awayLast5.error,
        message: awayLast5.message
      };
    }

    const combinedFinished: any[] = [];
    const seenIds = new Set<number>();
    for (const m of [...(homeLast5.matches || []), ...(awayLast5.matches || [])]) {
      if (m && m.id && m.status === 'FINISHED' && !seenIds.has(m.id)) {
        seenIds.add(m.id);
        combinedFinished.push(m);
      }
    }

    const rateLimitedHit = homeLast5.httpStatus === 429 || awayLast5.httpStatus === 429;
    const retryAfterSeconds = homeLast5.retryAfterSeconds || awayLast5.retryAfterSeconds || (rateLimitedHit ? (getRateLimitSnapshot().retryAfterSeconds || 60) : undefined);
    const homeCount = (homeLast5.matches || []).length;
    const awayCount = (awayLast5.matches || []).length;

    if (rateLimitedHit && (homeCount < 2 || awayCount < 2)) {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds,
          staleWarning: `Analyse réelle en cache servie temporairement (limite HTTP 429 — reprise dans ${retryAfterSeconds || 60}s).`
        };
      }
      return {
        status: 'ERROR',
        success: false,
        httpStatus: 429,
        error: 'RATE_LIMIT_EXCEEDED',
        retryAfterSeconds: retryAfterSeconds || 60,
        message: `Limite API football-data.org (HTTP 429) atteinte. Patientez ${retryAfterSeconds || 60}s avant de relancer l’analyse.`
      };
    }

    const syntheticMatchId = 900000000 + ((homeTeam!.id * 1009 + awayTeam!.id) % 99000000);
    const syntheticFixture = {
      id: syntheticMatchId,
      utcDate: new Date().toISOString(),
      status: 'CUSTOM_ANALYSIS',
      competition: {
        code: homeTeam!.competitionCode || awayTeam!.competitionCode || 'CUSTOM',
        name: 'Analyse Personnalisée (Données officielles)'
      },
      homeTeam: {
        id: homeTeam!.id,
        name: homeTeam!.name,
        shortName: homeTeam!.shortName,
        tla: homeTeam!.tla,
        crest: homeTeam!.crest
      },
      awayTeam: {
        id: awayTeam!.id,
        name: awayTeam!.name,
        shortName: awayTeam!.shortName,
        tla: awayTeam!.tla,
        crest: awayTeam!.crest
      }
    };

    const analysis = generateStatisticalAnalysis(syntheticFixture, combinedFinished);
    // Intégration des statistiques réelles de corners (API-Football v3) — zéro donnée inventée
    try {
      const extCorners = await fetchExternalCornersSamples(homeTeam!.name, awayTeam!.name, { bypassCache });
      if (extCorners) {
        analysis.cornersData = computeCornersAnalysis(extCorners.home, extCorners.away, extCorners.sourceName, {
          cacheHit: extCorners.cacheHit,
          updatedAtUtc: extCorners.updatedAtUtc,
          unavailableReason: extCorners.unavailableReason,
          reasonCode: extCorners.reasonCode,
          teamResolution: extCorners.teamResolution
        });
        syncStatisticalIndicatorsFromCorners(analysis);
      }
    } catch {
      // Garde l'état DONNÉES INDISPONIBLES sans jamais bloquer l'analyse buts Poisson
    }
    const isComplete5 = homeCount >= 5 && awayCount >= 5;
    const h2hMutualMatches = combinedFinished
      .filter((m: any) => {
        const mhId = Number(m?.homeTeam?.id);
        const maId = Number(m?.awayTeam?.id);
        return (
          (mhId === homeTeam!.id && maId === awayTeam!.id) ||
          (mhId === awayTeam!.id && maId === homeTeam!.id)
        );
      })
      .sort((a: any, b: any) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime())
      .slice(0, 10)
      .map((m: any) => {
        const hGoals = Number(m?.score?.fullTime?.home);
        const aGoals = Number(m?.score?.fullTime?.away);
        const htHome = m?.score?.halfTime?.home;
        const htAway = m?.score?.halfTime?.away;
        return {
          id: m.id ?? null,
          utcDate: m.utcDate || null,
          competition: m?.competition?.name || m?.competition?.code || null,
          homeTeamName: m?.homeTeam?.shortName || m?.homeTeam?.name || 'Domicile',
          awayTeamName: m?.awayTeam?.shortName || m?.awayTeam?.name || 'Extérieur',
          homeGoals: Number.isFinite(hGoals) ? hGoals : null,
          awayGoals: Number.isFinite(aGoals) ? aGoals : null,
          halfTimeScore:
            htHome !== null && htHome !== undefined && htAway !== null && htAway !== undefined
              ? `${Number(htHome)}-${Number(htAway)}`
              : null,
          homeTeamId: Number(m?.homeTeam?.id) || null,
          awayTeamId: Number(m?.awayTeam?.id) || null,
        };
      });

    let h2hHomeWins = 0;
    let h2hDraws = 0;
    let h2hAwayWins = 0;
    let h2hGoalsHome = 0;
    let h2hGoalsAway = 0;
    for (const hm of h2hMutualMatches) {
      if (hm.homeGoals === null || hm.awayGoals === null) continue;
      const isSameOrientation = hm.homeTeamId === homeTeam!.id;
      const targetHomeG = isSameOrientation ? hm.homeGoals : hm.awayGoals;
      const targetAwayG = isSameOrientation ? hm.awayGoals : hm.homeGoals;
      h2hGoalsHome += targetHomeG;
      h2hGoalsAway += targetAwayG;
      if (targetHomeG > targetAwayG) h2hHomeWins += 1;
      else if (targetHomeG < targetAwayG) h2hAwayWins += 1;
      else h2hDraws += 1;
    }

    const formatRecentWindow = (matches: any[]) =>
      (matches || []).slice(0, 10).map((m: any) => ({
        id: m?.id ?? null,
        utcDate: m?.utcDate || null,
        competition: m?.competition?.name || m?.competition?.code || null,
        homeTeamName: m?.homeTeam?.shortName || m?.homeTeam?.name || 'Dom',
        awayTeamName: m?.awayTeam?.shortName || m?.awayTeam?.name || 'Ext',
        homeGoals: m?.score?.fullTime?.home ?? null,
        awayGoals: m?.score?.fullTime?.away ?? null,
        halfTimeScore:
          m?.score?.halfTime?.home !== null &&
          m?.score?.halfTime?.home !== undefined &&
          m?.score?.halfTime?.away !== null &&
          m?.score?.halfTime?.away !== undefined
            ? `${Number(m.score.halfTime.home)}-${Number(m.score.halfTime.away)}`
            : null,
        homeTeamId: Number(m?.homeTeam?.id) || null,
        awayTeamId: Number(m?.awayTeam?.id) || null,
      }));

    const payload = {
      status: 'OK',
      success: true,
      customAnalysis: true,
      provider: 'football-data.org API V4',
      cornersProvider: analysis.cornersData?.available ? 'API-Football v3' : null,
      homeTeam,
      awayTeam,
      analysis,
      headToHead: {
        available: h2hMutualMatches.length > 0,
        matchesCount: h2hMutualMatches.length,
        homeWins: h2hHomeWins,
        draws: h2hDraws,
        awayWins: h2hAwayWins,
        homeGoalsTotal: h2hGoalsHome,
        awayGoalsTotal: h2hGoalsAway,
        sourceNote:
          h2hMutualMatches.length > 0
            ? `${h2hMutualMatches.length} confrontation(s) directe(s) officielle(s) trouvée(s) dans les 10 derniers matchs.`
            : 'Aucune confrontation directe officielle trouvée dans la fenêtre des 10 derniers matchs de chaque équipe.',
        matches: h2hMutualMatches,
      },
      recentWindow: {
        homeMatchesCount: Math.min(10, homeCount),
        awayMatchesCount: Math.min(10, awayCount),
        homeMatches: formatRecentWindow(homeLast5.matches || []),
        awayMatches: formatRecentWindow(awayLast5.matches || []),
      },
      reliability: {
        complete5Matches: isComplete5,
        reliable: !analysis.insufficientData && isComplete5,
        homeMatchesCount: homeCount,
        awayMatchesCount: awayCount,
        warning: analysis.insufficientData
          ? analysis.reason || 'Données insuffisantes (< 2 matchs terminés par équipe).'
          : !isComplete5
            ? `Fiabilité réduite : ${homeCount}/5 matchs terminés (${homeTeam!.shortName}) et ${awayCount}/5 (${awayTeam!.shortName}). Ne pas considérer comme pleinement fiable.`
            : null
      },
      rateLimited: rateLimitedHit || false,
      retryAfterSeconds: rateLimitedHit ? retryAfterSeconds : undefined,
      disclaimer: 'Estimations statistiques basées sur le modèle de Poisson et les derniers matchs réellement terminés, jamais des garanties. LA CONFIANCE RESTE.'
    };

    if (!analysis.insufficientData && !rateLimitedHit) {
      setCached(cacheKey, payload, CACHE_TTL_ANALYSIS_MS);
    }
    return { ...payload, source: 'live', rateLimit: getRateLimitSnapshot() };
  });
}

/**
 * Relais réel API-Football v3 pour l'analyse personnalisée lorsqu'une équipe (ex: Smouha, Pyramids)
 * n'est pas couverte par les 13 compétitions gratuites football-data.org V4.
 * Retourne strictement une erreur honnête (sans aucune donnée inventée) si API_FOOTBALL_KEY
 * est absente, suspendue, invalide ou si le quota est atteint.
 */
async function tryCustomMatchupViaApiFootball(
  homeQuery: string,
  awayQuery: string,
  options: { bypassCache?: boolean } = {}
): Promise<any | null> {
  const providerMeta = getCornersProviderStatus();
  if (!providerMeta.configured) return null;
  const apiKey = String(process.env.API_FOOTBALL_KEY || '').trim();

  const fetchAf = async (url: string): Promise<{ data: any | null; errorCode: string | null; errorMessage: string | null }> => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7000);
    try {
      const resp = await fetch(url, { headers: { 'x-apisports-key': apiKey }, signal: ctrl.signal });
      const json: any = await resp.json().catch(() => null);
      const apiErr = parseApiFootballErrors(json?.errors);
      if (!resp.ok || apiErr) {
        const cls = classifyApiFootballError(resp.status, apiErr);
        cornersRuntimeStats.lastError = cls.message;
        cornersRuntimeStats.lastErrorCode = cls.code;
        return { data: null, errorCode: cls.code, errorMessage: cls.message };
      }
      return { data: json, errorCode: null, errorMessage: null };
    } catch (err: any) {
      return { data: null, errorCode: 'NETWORK_ERROR', errorMessage: err?.message || 'Erreur réseau API-Football v3.' };
    } finally {
      clearTimeout(timer);
    }
  };

  const hRes = await fetchAf(`${providerMeta.baseUrl}/teams?search=${encodeURIComponent(homeQuery)}`);
  if (!hRes.data) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: hRes.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503,
      error: hRes.errorCode || 'API_FOOTBALL_UNAVAILABLE',
      cornersProviderStatus: hRes.errorCode,
      message: `« ${homeQuery} » / « ${awayQuery} » hors des 13 compétitions gratuites football-data.org V4, et le relais réel API-Football v3 est indisponible (${hRes.errorCode || 'erreur'} : ${hRes.errorMessage}). Aucune équipe ni statistique inventée.`
    };
  }
  const aRes = await fetchAf(`${providerMeta.baseUrl}/teams?search=${encodeURIComponent(awayQuery)}`);
  if (!aRes.data) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: aRes.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503,
      error: aRes.errorCode || 'API_FOOTBALL_UNAVAILABLE',
      cornersProviderStatus: aRes.errorCode,
      message: `« ${homeQuery} » / « ${awayQuery} » hors des 13 compétitions gratuites football-data.org V4, et le relais réel API-Football v3 est indisponible (${aRes.errorCode || 'erreur'} : ${aRes.errorMessage}). Aucune équipe ni statistique inventée.`
    };
  }

  const hPicked = pickBestApiFootballTeam(hRes.data?.response, homeQuery);
  const aPicked = pickBestApiFootballTeam(aRes.data?.response, awayQuery);
  if (!hPicked || !aPicked) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 404,
      error: !hPicked ? 'HOME_TEAM_NOT_FOUND' : 'AWAY_TEAM_NOT_FOUND',
      message: `Équipe ${!hPicked ? `« ${homeQuery} »` : `« ${awayQuery} »`} introuvable sur football-data.org V4 et API-Football v3. Aucune équipe inventée.`
    };
  }
  if (hPicked.id === aPicked.id) {
    return {
      status: 'ERROR',
      success: false,
      httpStatus: 400,
      error: 'SAME_TEAM',
      message: 'Veuillez sélectionner deux équipes différentes pour l’analyse personnalisée.'
    };
  }

  const [hFix, aFix] = await Promise.all([
    fetchAf(`${providerMeta.baseUrl}/fixtures?team=${hPicked.id}&status=FT&last=5`),
    fetchAf(`${providerMeta.baseUrl}/fixtures?team=${aPicked.id}&status=FT&last=5`)
  ]);
  if (!hFix.data || !aFix.data) {
    const err = hFix.errorCode ? hFix : aFix;
    return {
      status: 'ERROR',
      success: false,
      httpStatus: err.errorCode === 'QUOTA_EXCEEDED' ? 429 : 503,
      error: err.errorCode || 'API_FOOTBALL_UNAVAILABLE',
      message: `Équipes trouvées (${hPicked.name} vs ${aPicked.name}), mais impossible de lire leurs 5 derniers matchs terminés (${err.errorMessage}).`
    };
  }

  const mapAfFixture = (fx: any) => ({
    id: Number(fx?.fixture?.id || 0),
    utcDate: String(fx?.fixture?.date || ''),
    status: 'FINISHED',
    competition: { code: String(fx?.league?.id || 'AF3'), name: String(fx?.league?.name || 'Compétition officielle') },
    homeTeam: { id: Number(fx?.teams?.home?.id || 0), name: String(fx?.teams?.home?.name || ''), shortName: String(fx?.teams?.home?.name || ''), crest: fx?.teams?.home?.logo || null },
    awayTeam: { id: Number(fx?.teams?.away?.id || 0), name: String(fx?.teams?.away?.name || ''), shortName: String(fx?.teams?.away?.name || ''), crest: fx?.teams?.away?.logo || null },
    score: {
      fullTime: { home: fx?.goals?.home ?? null, away: fx?.goals?.away ?? null },
      halfTime: { home: fx?.score?.halftime?.home ?? null, away: fx?.score?.halftime?.away ?? null }
    }
  });

  const combined: any[] = [];
  const seen = new Set<number>();
  for (const fx of [...(hFix.data?.response || []), ...(aFix.data?.response || [])]) {
    const mapped = mapAfFixture(fx);
    if (mapped.id > 0 && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      combined.push(mapped);
    }
  }

  const hLogo = (hRes.data?.response || []).find((r: any) => r?.team?.id === hPicked.id)?.team?.logo || null;
  const aLogo = (aRes.data?.response || []).find((r: any) => r?.team?.id === aPicked.id)?.team?.logo || null;
  const homeTeam: OfficialTeamSummary = { id: hPicked.id, name: hPicked.name, shortName: hPicked.name, tla: hPicked.name.slice(0, 3).toUpperCase(), crest: hLogo, competitionCode: 'AF3', competitionName: 'API-Football v3' };
  const awayTeam: OfficialTeamSummary = { id: aPicked.id, name: aPicked.name, shortName: aPicked.name, tla: aPicked.name.slice(0, 3).toUpperCase(), crest: aLogo, competitionCode: 'AF3', competitionName: 'API-Football v3' };
  const syntheticFixture = {
    id: 950000000 + ((hPicked.id * 1009 + aPicked.id) % 40000000),
    utcDate: new Date().toISOString(),
    status: 'CUSTOM_ANALYSIS',
    competition: { code: 'AF3', name: 'Analyse Personnalisée (API-Football v3 réel)' },
    homeTeam,
    awayTeam
  };

  const analysis = generateStatisticalAnalysis(syntheticFixture, combined);
  analysis.source = 'API-Football v3 (données réelles)';
  try {
    const extCorners = await fetchExternalCornersSamples(homeTeam.name, awayTeam.name, { bypassCache: options.bypassCache });
    if (extCorners) {
      analysis.cornersData = computeCornersAnalysis(extCorners.home, extCorners.away, extCorners.sourceName, {
        cacheHit: extCorners.cacheHit,
        updatedAtUtc: extCorners.updatedAtUtc,
        unavailableReason: extCorners.unavailableReason,
        reasonCode: extCorners.reasonCode,
        teamResolution: extCorners.teamResolution
      });
      syncStatisticalIndicatorsFromCorners(analysis);
    }
  } catch {
    // Garde DONNÉES INDISPONIBLES si corners indisponibles
  }

  const hCount = analysis.homeForm?.matchesCount ?? 0;
  const aCount = analysis.awayForm?.matchesCount ?? 0;
  const isComplete5 = hCount >= 5 && aCount >= 5;
  return {
    status: 'OK',
    success: true,
    customAnalysis: true,
    provider: 'API-Football v3 (données réelles)',
    cornersProvider: analysis.cornersData?.available ? 'API-Football v3' : null,
    homeTeam,
    awayTeam,
    analysis,
    reliability: {
      complete5Matches: isComplete5,
      reliable: !analysis.insufficientData && isComplete5,
      homeMatchesCount: hCount,
      awayMatchesCount: aCount,
      warning: analysis.insufficientData
        ? analysis.reason || 'Données insuffisantes (< 2 matchs terminés par équipe).'
        : !isComplete5
          ? `Fiabilité réduite : ${hCount}/5 matchs terminés (${homeTeam.shortName}) et ${aCount}/5 (${awayTeam.shortName}).`
          : null
    },
    rateLimited: false,
    disclaimer: 'Estimations statistiques basées sur le modèle de Poisson et les derniers matchs réellement terminés (API-Football v3), jamais des garanties. LA CONFIANCE RESTE.'
  };
}

/**
 * Retourne le classement statistique VIP des meilleurs pronostics réels (zéro cote inventée, zéro garantie).
 */
export async function getVipRankings(options: { limit?: number; risk?: string; bypassCache?: boolean; days?: number } = {}) {
  const safeLimit = Math.min(50, Math.max(1, Number(options.limit) || 20));
  const riskFilter = String(options.risk || '').trim().toUpperCase();
  const bulk = await getBulkAnalyses(80, { bypassCache: options.bypassCache, days: options.days });
  if (bulk.status === 'ERROR') {
    return bulk;
  }
  const v5List: any[] = Array.isArray((bulk as any).vipRankingV5) ? (bulk as any).vipRankingV5 : [];
  const v4List: any[] = Array.isArray((bulk as any).vipRankingV4) ? (bulk as any).vipRankingV4 : [];
  const legacyList: VipMarketPick[] = Array.isArray((bulk as any).vipRanking) ? (bulk as any).vipRanking : [];
  const v5Learned = Boolean(latestLearnedV5Params?.learnedFromData);
  const usingV5 = v5Learned && v5List.length > 0;
  const usingV4 = !usingV5 && v4List.length > 0;
  let picks: any[] = usingV5 ? v5List : usingV4 ? v4List : legacyList;
  if (riskFilter === 'FAIBLE' || riskFilter === 'MODERE' || riskFilter === 'ELEVE') {
    picks = picks.filter((p) => p.riskLevel === riskFilter);
  }
  const tierCounts = { JOUABLE: 0, PRUDENT: 0, 'TRÈS PRUDENT': 0, PASSER: 0 };
  if (Array.isArray((bulk as any).analyses)) {
    for (const a of (bulk as any).analyses) {
      const t = usingV5
        ? (a?.confidenceTierV5 || a?.engineV5?.confidence?.tier || 'PASSER')
        : (a?.confidenceTier || a?.engineV4?.confidence?.tier || 'PASSER');
      if (t in tierCounts) (tierCounts as any)[t]++;
    }
  }
  const activeV5Params = latestLearnedV5Params ?? FALLBACK_V5_PARAMS;
  const insufficientMatches = Array.isArray((bulk as any).analyses)
    ? (bulk as any).analyses
        .filter((a: any) => a?.insufficientData)
        .slice(0, 10)
        .map((a: any) => ({
          matchId: a.matchId,
          matchName: a.matchName,
          competition: a.competition,
          reason: a.reason || 'Données insuffisantes (< 2 matchs terminés par équipe).'
        }))
    : [];
  return {
    status: 'OK',
    success: true,
    engineVersion: usingV5 ? ENGINE_V5_VERSION : usingV4 ? ENGINE_V4_VERSION : ENGINE_V2_VERSION,
    engineV5Version: ENGINE_V5_VERSION,
    legacyEngineV2Version: ENGINE_V2_VERSION,
    primaryEngineSelected: activeV5Params.primaryEngineSelected,
    selectedEngineByMarket: activeV5Params.selectedEngineByMarket,
    promotionJustification: activeV5Params.promotionJustification,
    calibrationMode: usingV5 ? 'multi_window_per_market_router' : usingV4 ? 'independent_per_market' : 'legacy_v2',
    learnedFromData: usingV5 ? true : Boolean(latestLearnedV4Params?.learnedFromData),
    filteredOutPasserPicks: usingV5
      ? Number((bulk as any).filteredOutPasserV5 || 0)
      : Number((bulk as any).filteredOutPasser || 0),
    confidenceTiersSummary: tierCounts,
    contextAuditSummary: {
      injuriesAvailable: false,
      injuriesStatus: 'UNKNOWN_NOT_PROVIDED',
      lineupsAvailable: false,
      lineupsStatus: 'MISSING_NOT_PROVIDED',
      xgAvailable: false,
      note: 'Les blessures, suspensions et compositions officielles ne sont pas fournies par football-data.org V4.'
    },
    totalPicks: picks.slice(0, safeLimit).length,
    picks: picks.slice(0, safeLimit),
    insufficientMatches,
    summary: (bulk as any).summary || null,
    simulationAudit: {
      monteCarloExecuted: false,
      method: usingV5
        ? 'Moteur V5 Expert : routage du meilleur moteur par marché (validation multi-fenêtres W1/W2/W3) + audit contextuel + filtre 4 niveaux'
        : usingV4
          ? 'Moteur V4 : calibration indépendante par marché (1N2, Double Chance, O/U, BTTS, 1H) + filtre 4 niveaux'
          : 'Grille analytique exacte Poisson + ajustement Dixon-Coles',
      note: 'Aucune cote inventée, aucune promesse de gain. Une probabilité élevée ne garantit jamais la réussite.'
    },
    disclaimer: 'Classement purement statistique à titre informatif — probabilité élevée ≠ garantie de gain. LA CONFIANCE RESTE.'
  };
}

/**
 * Exécute un backtest walk-forward sans fuite future sur les vrais matchs terminés football-data.org V4.
 * Cache serveur 30 minutes pour ménager le quota API.
 */
export async function getModelBacktestReport(options: { bypassCache?: boolean; competitions?: string[] } = {}) {
  const bypassCache = Boolean(options.bypassCache);
  const compList = Array.isArray(options.competitions) && options.competitions.length > 0
    ? options.competitions.map((c) => String(c).trim().toUpperCase()).filter((c) => ALLOWED_STANDINGS_CODES.has(c)).slice(0, 4)
    : ['ELC', 'PL', 'PD', 'SA'];
  const cacheKey = `backtest_v5_${compList.join('_')}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, 30 * 60 * 1000);
    if (cached) return { ...cached, cacheHit: true };
  }

  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const historyResult = await getHistoryMatches({ bypassCache });
    if (historyResult.status === 'ERROR') {
      return {
        status: 'ERROR',
        success: false,
        httpStatus: historyResult.httpStatus || 503,
        error: historyResult.error || 'HISTORY_FETCH_ERROR',
        message: historyResult.message || 'Impossible de charger les matchs terminés pour le backtest.'
      };
    }

    const combined: any[] = [];
    const seen = new Set<number>();
    const pushMatches = (arr: any[]) => {
      for (const m of arr || []) {
        if (m && m.status === 'FINISHED' && m.id && !seen.has(Number(m.id))) {
          seen.add(Number(m.id));
          combined.push(m);
        }
      }
    };
    pushMatches(historyResult.matches || []);

    // Enrichir avec jusqu'à 2 compétitions en respectant le quota 10 req/min
    let liveCalls = 0;
    for (const code of compList) {
      const cachedComp = !bypassCache && Boolean(getCached(`comp_finished_${code}`, CACHE_TTL_COMP_MS));
      const snap = getRateLimitSnapshot();
      if (!cachedComp && (liveCalls >= 2 || snap.cooldownActive || snap.requestsInCurrentMinute >= MAX_OUTBOUND_PER_WINDOW - 2)) {
        continue;
      }
      const compRes = await fetchCompetitionFinishedMatches(code, { bypassCache });
      if (!cachedComp) liveCalls++;
      if (compRes.status === 'OK') {
        pushMatches(compRes.matches || []);
      }
    }

    const report = runHistoricalBacktest(combined);
    const v3Backtest = runChronologicalV3Backtest(combined);
    if (v3Backtest.learnedParams.learnedFromData) {
      latestLearnedV3Params = v3Backtest.learnedParams;
    }
    const v4Backtest = runChronologicalV4Backtest(combined);
    if (v4Backtest.learnedParams.learnedFromData) {
      latestLearnedV4Params = v4Backtest.learnedParams;
    }
    const v5Backtest = runMultiWindowV5Backtest(combined);
    if (v5Backtest.learnedParams.learnedFromData) {
      latestLearnedV5Params = v5Backtest.learnedParams;
    }
    const v5Rep = v5Backtest.comparison?.V5;
    const primaryId = v5Backtest.comparison?.primaryEngineSelected || 'V3';
    const refRep = (v5Backtest.comparison as any)?.[primaryId] ?? v5Rep;
    if (v5Rep && Number(v5Backtest.evaluatedMultiWindowTestMatches || 0) >= 30) {
      const sel = v5Backtest.comparison?.selectedEngineByMarket;
      const pickRep = (key: string) => {
        const eng = sel ? (sel as any)[key] : null;
        return (eng && (v5Backtest.comparison as any)?.[eng]) || v5Rep;
      };
      latestV5BacktestSnapshot = {
        available: true,
        generatedAtUtc: v5Backtest.generatedAtUtc,
        evaluatedMatches: Number(v5Backtest.evaluatedMultiWindowTestMatches || 0),
        primaryEngineSelected: primaryId,
        calibrationEcePct: v5Rep.calibrationEcePct ?? refRep?.calibrationEcePct ?? null,
        zeroFutureLeakageGuaranteed: Boolean(v5Backtest.zeroFutureLeakageGuaranteed),
        selectedEngineByMarket: sel ? { ...sel } : null,
        markets: {
          outcome1N2: pickRep('outcome1N2').outcome1N2,
          doubleChanceBest: pickRep('doubleChance').doubleChanceBest,
          overUnder1_5: pickRep('overUnder1_5').overUnder1_5,
          overUnder2_5: pickRep('overUnder2_5').overUnder2_5,
          overUnder3_5: pickRep('overUnder3_5').overUnder3_5,
          btts: pickRep('btts').btts,
          firstHalfOver0_5: pickRep('firstHalfOver0_5').firstHalfOver0_5,
          secondHalfOver0_5: pickRep('secondHalfOver0_5').secondHalfOver0_5,
        },
      };
    }
    const payload = {
      ...report,
      engineV3Version: ENGINE_V3_VERSION,
      engineV3Backtest: v3Backtest,
      engineV4Version: ENGINE_V4_VERSION,
      engineV4Backtest: v4Backtest,
      engineV5Version: ENGINE_V5_VERSION,
      engineV5Backtest: v5Backtest,
      success: true,
      source: 'football-data.org V4 (matchs officiels terminés)',
      competitionsRequested: compList,
      cacheHit: false
    };
    setCached(cacheKey, payload, 30 * 60 * 1000);
    return payload;
  });
}

