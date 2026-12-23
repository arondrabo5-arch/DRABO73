import crypto from "crypto";
import dns from "dns";
import https from "https";
if (typeof dns.setDefaultResultOrder === "function") {
  dns.setDefaultResultOrder("ipv4first");
}
const FOOTBALL_DATA_BASE_URL = process.env.NODE_ENV === "test" && String(process.env.DRABO_TEST_FOOTBALL_BASE_URL || "").startsWith("http://127.0.0.1:") ? String(process.env.DRABO_TEST_FOOTBALL_BASE_URL).replace(/\/+$/, "") : "https://api.football-data.org/v4";
const cacheStore = {};
const CACHE_TTL_MATCHES_MS = 4 * 60 * 1e3;
const CACHE_TTL_HISTORY_MS = 20 * 60 * 1e3;
const CACHE_TTL_TEAM_LAST5_MS = 30 * 60 * 1e3;
const CACHE_TTL_COMP_MS = 30 * 60 * 1e3;
const CACHE_TTL_ANALYSIS_MS = 20 * 60 * 1e3;
const CACHE_TTL_STATUS_MS = 5 * 60 * 1e3;
const MAX_STALE_FALLBACK_MS = 60 * 60 * 1e3;
const inFlightRequests = /* @__PURE__ */ new Map();
function runDeduplicated(dedupeKey, factory) {
  const existing = inFlightRequests.get(dedupeKey);
  if (existing) {
    return existing;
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
function getCached(key, defaultTtlMs = CACHE_TTL_MATCHES_MS) {
  const entry = cacheStore[key];
  const ttl = entry?.ttlMs ?? defaultTtlMs;
  if (entry && Date.now() - entry.timestamp < ttl) {
    return {
      ...entry.data,
      source: "cache",
      cacheAgeSeconds: Math.round((Date.now() - entry.timestamp) / 1e3),
      cacheTtlSeconds: Math.round(ttl / 1e3)
    };
  }
  return null;
}
function setCached(key, data, ttlMs = CACHE_TTL_MATCHES_MS) {
  cacheStore[key] = {
    timestamp: Date.now(),
    ttlMs,
    data
  };
}
function getStaleCached(key, maxStaleMs = MAX_STALE_FALLBACK_MS) {
  const entry = cacheStore[key];
  if (!entry) return null;
  const ageMs = Date.now() - entry.timestamp;
  if (ageMs < maxStaleMs) {
    return {
      ...entry.data,
      source: "stale_cache",
      staleCache: true,
      cacheAgeSeconds: Math.round(ageMs / 1e3),
      cacheTtlSeconds: Math.round(entry.ttlMs / 1e3)
    };
  }
  return null;
}
const RATE_LIMIT_WINDOW_MS = 60 * 1e3;
const MAX_OUTBOUND_PER_WINDOW = 9;
const MIN_REQUEST_SPACING_MS = 450;
const outboundTimestamps = [];
let lastOutboundCallMs = 0;
let upstreamCooldownUntilMs = 0;
let rateLimitQueue = Promise.resolve();
function sleep(ms) {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
function pruneWindow(nowMs) {
  while (outboundTimestamps.length > 0 && nowMs - outboundTimestamps[0] >= RATE_LIMIT_WINDOW_MS) {
    outboundTimestamps.shift();
  }
}
function getRateLimitSnapshot() {
  const now = Date.now();
  pruneWindow(now);
  let waitSeconds = 0;
  if (upstreamCooldownUntilMs > now) {
    waitSeconds = Math.ceil((upstreamCooldownUntilMs - now) / 1e3);
  } else if (outboundTimestamps.length >= MAX_OUTBOUND_PER_WINDOW) {
    const resetAt = outboundTimestamps[0] + RATE_LIMIT_WINDOW_MS + 500;
    waitSeconds = Math.max(1, Math.ceil((resetAt - now) / 1e3));
  }
  return {
    requestsInCurrentMinute: outboundTimestamps.length,
    maxPerMinute: MAX_OUTBOUND_PER_WINDOW,
    cooldownActive: waitSeconds > 0,
    retryAfterSeconds: waitSeconds,
    retryAt: waitSeconds > 0 ? new Date(now + waitSeconds * 1e3).toISOString() : null
  };
}
let preferHttpsIpv4 = false;
function scheduleFootballDataFetch(url, apiKey, contextLabel) {
  const run = async () => {
    const now = Date.now();
    pruneWindow(now);
    if (upstreamCooldownUntilMs > now) {
      const waitSec = Math.max(1, Math.ceil((upstreamCooldownUntilMs - now) / 1e3));
      return {
        kind: "rate_limited",
        retryAfterSeconds: waitSec,
        retryAt: new Date(upstreamCooldownUntilMs).toISOString(),
        message: `Limitation football-data.org active sur ${contextLabel}. R\xE9essayez dans ${waitSec} seconde(s).`
      };
    }
    if (outboundTimestamps.length >= MAX_OUTBOUND_PER_WINDOW) {
      const resetMs = outboundTimestamps[0] + RATE_LIMIT_WINDOW_MS + 500;
      const waitMs = Math.max(0, resetMs - now);
      if (waitMs <= 3500) {
        await sleep(waitMs);
        pruneWindow(Date.now());
      } else {
        const waitSec = Math.max(1, Math.ceil(waitMs / 1e3));
        return {
          kind: "rate_limited",
          retryAfterSeconds: waitSec,
          retryAt: new Date(Date.now() + waitMs).toISOString(),
          message: `Limitation de d\xE9bit (${MAX_OUTBOUND_PER_WINDOW} req/min) atteinte. R\xE9essayez dans ${waitSec} seconde(s).`
        };
      }
    }
    const elapsedSinceLast = Date.now() - lastOutboundCallMs;
    if (elapsedSinceLast < MIN_REQUEST_SPACING_MS) {
      await sleep(MIN_REQUEST_SPACING_MS - elapsedSinceLast);
    }
    const extractNetworkErrorMessage = (err) => {
      if (err?.name === "TimeoutError" || err?.name === "AbortError") {
        return "D\xE9lai d\xE9pass\xE9 (10s) lors de la connexion \xE0 football-data.org";
      }
      const baseMsg = err?.message || String(err);
      const causeCode = err?.cause?.code ? ` [${err.cause.code}]` : "";
      const causeMsg = err?.cause?.message && err.cause.message !== baseMsg ? ` (${err.cause.message})` : "";
      return `${baseMsg}${causeCode}${causeMsg}`;
    };
    const attemptFetch = async () => {
      try {
        const response = await fetch(url, {
          method: "GET",
          headers: {
            "X-Auth-Token": apiKey,
            Accept: "application/json"
          },
          signal: AbortSignal.timeout(1e4)
        });
        const availableHeader = response.headers.get("X-Requests-Available-Minute");
        const resetHeader = response.headers.get("Retry-After") || response.headers.get("X-RequestCounter-Reset");
        const parsedReset = resetHeader ? Number(resetHeader) : NaN;
        const parsedAvailable = availableHeader !== null ? Number(availableHeader) : NaN;
        if (response.status === 429) {
          const waitSec = Number.isFinite(parsedReset) && parsedReset > 0 ? Math.min(120, Math.max(5, Math.ceil(parsedReset))) : 60;
          upstreamCooldownUntilMs = Date.now() + waitSec * 1e3;
        } else if (Number.isFinite(parsedAvailable) && parsedAvailable <= 1) {
          const waitSec = Number.isFinite(parsedReset) && parsedReset > 0 ? Math.min(65, Math.max(5, Math.ceil(parsedReset))) : 30;
          upstreamCooldownUntilMs = Math.max(upstreamCooldownUntilMs, Date.now() + waitSec * 1e3);
        }
        return { kind: "response", response };
      } catch (err) {
        return { kind: "network_error", error: new Error(extractNetworkErrorMessage(err)) };
      }
    };
    const attemptHttpsIpv4Fallback = () => {
      return new Promise((resolve) => {
        try {
          const parsedUrl = new URL(url);
          const req = https.request(
            {
              hostname: parsedUrl.hostname,
              port: parsedUrl.port ? Number(parsedUrl.port) : 443,
              path: `${parsedUrl.pathname}${parsedUrl.search}`,
              method: "GET",
              family: 4,
              headers: {
                "X-Auth-Token": apiKey,
                Accept: "application/json",
                "User-Agent": "DRABO73-VIP-PRONOS/4.0.0"
              },
              timeout: 1e4
            },
            (res) => {
              const chunks = [];
              res.on("data", (chunk) => chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk)));
              res.on("end", () => {
                const bodyText = Buffer.concat(chunks).toString("utf8");
                const statusCode = res.statusCode || 502;
                const headersObj = {};
                for (const [k, v] of Object.entries(res.headers)) {
                  if (typeof v === "string") headersObj[k] = v;
                  else if (Array.isArray(v) && v.length > 0) headersObj[k] = v.join(", ");
                }
                const availHeader = headersObj["x-requests-available-minute"];
                const retryHeader = headersObj["retry-after"] || headersObj["x-requestcounter-reset"];
                const parsedSec = retryHeader ? Number(retryHeader) : NaN;
                const parsedAvail = availHeader !== void 0 ? Number(availHeader) : NaN;
                if (statusCode === 429) {
                  const waitSec = Number.isFinite(parsedSec) && parsedSec > 0 ? Math.min(120, Math.max(5, Math.ceil(parsedSec))) : 60;
                  upstreamCooldownUntilMs = Date.now() + waitSec * 1e3;
                } else if (Number.isFinite(parsedAvail) && parsedAvail <= 1) {
                  const waitSec = Number.isFinite(parsedSec) && parsedSec > 0 ? Math.min(65, Math.max(5, Math.ceil(parsedSec))) : 30;
                  upstreamCooldownUntilMs = Math.max(upstreamCooldownUntilMs, Date.now() + waitSec * 1e3);
                }
                resolve({
                  kind: "response",
                  response: new Response(bodyText, { status: statusCode, headers: headersObj })
                });
              });
            }
          );
          req.on("timeout", () => {
            req.destroy(new Error("D\xE9lai d\xE9pass\xE9 (10s) sur HTTPS IPv4 football-data.org"));
          });
          req.on("error", (err) => {
            resolve({ kind: "network_error", error: new Error(extractNetworkErrorMessage(err)) });
          });
          req.end();
        } catch (err) {
          resolve({ kind: "network_error", error: new Error(extractNetworkErrorMessage(err)) });
        }
      });
    };
    const executeBestTransport = async () => {
      if (preferHttpsIpv4) {
        return attemptHttpsIpv4Fallback();
      }
      const primary = await attemptFetch();
      if (primary.kind === "network_error") {
        const ipv4Res = await attemptHttpsIpv4Fallback();
        if (ipv4Res.kind === "response") {
          preferHttpsIpv4 = true;
          return ipv4Res;
        }
        return ipv4Res;
      }
      return primary;
    };
    lastOutboundCallMs = Date.now();
    outboundTimestamps.push(lastOutboundCallMs);
    const retryDelaysMs = [400, 1e3];
    let result = await executeBestTransport();
    for (const delayMs of retryDelaysMs) {
      const shouldRetry = result.kind === "network_error" || result.kind === "response" && (result.response.status === 502 || result.response.status === 503 || result.response.status === 504);
      if (!shouldRetry) break;
      await sleep(delayMs);
      result = await executeBestTransport();
    }
    return result;
  };
  const task = rateLimitQueue.then(run, run);
  rateLimitQueue = task.catch(() => {
  });
  return task;
}
const INVALID_TOKEN_PLACEHOLDERS = /* @__PURE__ */ new Set([
  "MY_API_KEY",
  "MY_FOOTBALL_DATA_API_KEY",
  "YOUR_API_KEY",
  "YOUR_FOOTBALL_DATA_API_KEY",
  "FOOTBALL_DATA_API_KEY",
  "FOOTBALL_API_KEY",
  "FOOTBALL_TOKEN",
  "X_AUTH_TOKEN",
  "REPLACE_ME",
  "CHANGEME",
  "VOTRE_CLE_API",
  "NULL",
  "UNDEFINED",
  "NONE",
  "TEST",
  "DEMO",
  "<votre_cle_football_data_org>"
]);
const FOOTBALL_API_ENV_KEYS = [
  "FOOTBALL_DATA_API_KEY",
  "FOOTBALL_DATA_KEY",
  "FOOTBALL_DATA_TOKEN",
  "FOOTBALL_API_KEY",
  "FOOTBALL_TOKEN",
  "X_AUTH_TOKEN"
];
function sanitizeFootballApiKey(rawKey) {
  if (!rawKey) {
    return { key: null, cleaned: false, looksLikeHex32: false, length: 0 };
  }
  let val = String(rawKey).replace(/[\u00A0\u200B-\u200D\uFEFF\r\n\t]+/g, "").trim();
  const initialVal = val;
  val = val.replace(/^['"`]+|['"`]+$/g, "").trim();
  val = val.replace(
    /^(?:(?:x-auth-token|auth-token|authorization|token|api[-_ ]?key|football_data_api_key|football_data_key|football_data_token|football_api_key|football_token)\s*[:=]\s*|bearer\s+)+/i,
    ""
  ).trim();
  val = val.replace(/^['"`]+|['"`]+$/g, "").replace(/\s+/g, "").trim();
  if (!val || /[^\x21-\x7E]/.test(val) || INVALID_TOKEN_PLACEHOLDERS.has(val) || INVALID_TOKEN_PLACEHOLDERS.has(val.toUpperCase())) {
    return { key: null, cleaned: val !== initialVal, looksLikeHex32: false, length: 0 };
  }
  return {
    key: val,
    cleaned: val !== initialVal,
    looksLikeHex32: /^[a-f0-9]{32}$/i.test(val),
    length: val.length
  };
}
let lastSeenTokenFingerprint = null;
function computeTokenFingerprint(key) {
  if (!key) return null;
  return crypto.createHash("sha256").update(key).digest("hex").slice(0, 8);
}
function flushCacheIfTokenChanged(nextFingerprint) {
  if (lastSeenTokenFingerprint !== null && lastSeenTokenFingerprint !== nextFingerprint) {
    for (const k of Object.keys(cacheStore)) {
      delete cacheStore[k];
    }
  }
  lastSeenTokenFingerprint = nextFingerprint;
}
function resolveFootballApiKeyMeta() {
  const configuredEnvVars = [];
  for (const envName of FOOTBALL_API_ENV_KEYS) {
    const rawVal = process.env[envName];
    if (rawVal && String(rawVal).trim().length > 0) {
      configuredEnvVars.push(envName);
    }
  }
  let firstRawVarName = configuredEnvVars[0] || null;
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
          formatStatus: meta.looksLikeHex32 ? "HEX32_VALID" : "NON_HEX32",
          length: meta.length,
          tokenFingerprint
        };
      }
    }
  }
  flushCacheIfTokenChanged(null);
  const firstRawVal = firstRawVarName ? String(process.env[firstRawVarName] || "") : "";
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
    formatStatus: firstRawVarName !== null ? "INVALID_CHARS_OR_PLACEHOLDER" : "MISSING",
    length: 0,
    tokenFingerprint: null
  };
}
function getApiKey() {
  return resolveFootballApiKeyMeta().key;
}
function isInvalidTokenErrorResponse(status, apiMessage) {
  if (status === 401) return true;
  if (status === 400 && /token|api key|auth/i.test(apiMessage || "")) return true;
  return false;
}
async function checkApiStatus(options = {}) {
  const tokenMeta = resolveFootballApiKeyMeta();
  const apiKey = tokenMeta.key;
  const configured = !!apiKey && apiKey.length > 5;
  if (!configured) {
    const hasRawValue = tokenMeta.rawEnvDetected;
    const varLabel = tokenMeta.rawEnvVarName || "FOOTBALL_DATA_API_KEY";
    return {
      configured: false,
      footballTokenConfigured: false,
      connected: false,
      authHeader: "X-Auth-Token",
      envVarUsed: tokenMeta.rawEnvVarName,
      httpStatus: hasRawValue ? 400 : 503,
      error: hasRawValue ? "INVALID_API_KEY" : "API_KEY_MISSING",
      accessibleCompetitions: [],
      rateLimit: getRateLimitSnapshot(),
      message: hasRawValue ? `Variable ${varLabel} invalide (valeur exemple, guillemets ou caract\xE8res non valides d\xE9tect\xE9s). Remplacez-la par votre vraie cl\xE9 football-data.org v4 (32 caract\xE8res hexad\xE9cimaux).` : "Variable FOOTBALL_DATA_API_KEY non configur\xE9e sur le serveur.",
      serverTime: (/* @__PURE__ */ new Date()).toISOString(),
      quotaNote: "Ajoutez FOOTBALL_DATA_API_KEY dans les variables d'environnement de Render."
    };
  }
  const cacheKey = tokenMeta.tokenFingerprint ? `api_status_v1:${tokenMeta.tokenFingerprint}` : "api_status_v1";
  if (!options.bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_STATUS_MS);
    if (cached) {
      return { ...cached, rateLimit: getRateLimitSnapshot() };
    }
  }
  return runDeduplicated(options.bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const fetched = await scheduleFootballDataFetch(`${FOOTBALL_DATA_BASE_URL}/competitions`, apiKey, "/competitions");
    if (fetched.kind === "rate_limited") {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds: fetched.retryAfterSeconds,
          retryAt: fetched.retryAt,
          rateLimit: getRateLimitSnapshot(),
          staleWarning: `Statut r\xE9el en cache servi temporairement (limite 9 req/min atteinte, reprise dans ${fetched.retryAfterSeconds}s).`
        };
      }
      return {
        configured: true,
        footballTokenConfigured: true,
        connected: false,
        authHeader: "X-Auth-Token",
        envVarUsed: tokenMeta.envVarUsed,
        httpStatus: 429,
        error: "QUOTA_EXCEEDED",
        rateLimited: true,
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        rateLimit: getRateLimitSnapshot(),
        accessibleCompetitions: [],
        message: fetched.message,
        serverTime: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    if (fetched.kind === "network_error") {
      return {
        configured: true,
        footballTokenConfigured: true,
        connected: false,
        authHeader: "X-Auth-Token",
        envVarUsed: tokenMeta.envVarUsed,
        rateLimit: getRateLimitSnapshot(),
        accessibleCompetitions: [],
        error: "NETWORK_ERROR",
        errorDetail: fetched.error.message,
        message: `Impossible de joindre football-data.org : ${fetched.error.message}`,
        serverTime: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsedStatus = await safeParseJsonResponse(res, "/competitions");
        if (!parsedStatus.ok) {
          return {
            configured: true,
            footballTokenConfigured: true,
            connected: false,
            authHeader: "X-Auth-Token",
            envVarUsed: tokenMeta.envVarUsed,
            httpStatus: parsedStatus.httpStatus,
            error: parsedStatus.error,
            rateLimit: getRateLimitSnapshot(),
            accessibleCompetitions: [],
            message: parsedStatus.message,
            serverTime: (/* @__PURE__ */ new Date()).toISOString()
          };
        }
        const data = parsedStatus.data;
        const authenticatedClient2 = res.headers?.get?.("x-authenticated-client") || null;
        const comps = Array.isArray(data.competitions) ? data.competitions.map((c) => ({
          id: c.id,
          code: c.code,
          name: c.name,
          plan: c.plan || null
        })) : [];
        const payload = {
          configured: true,
          footballTokenConfigured: true,
          connected: true,
          authHeader: "X-Auth-Token",
          authenticatedClient: authenticatedClient2,
          envVarUsed: tokenMeta.envVarUsed,
          configuredEnvVars: tokenMeta.configuredEnvVars,
          hasMultipleEnvVars: tokenMeta.hasMultipleEnvVars,
          hasStrayWhitespace: tokenMeta.hasStrayWhitespace,
          httpStatus: 200,
          competitionsCount: comps.length,
          accessibleCompetitions: comps,
          rateLimit: getRateLimitSnapshot(),
          message: `Connexion football-data.org v4 active et authentifi\xE9e (${comps.length} comp\xE9titions accessibles).`,
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
        };
        setCached(cacheKey, payload, CACHE_TTL_STATUS_MS);
        return payload;
      }
      const rawErr = await res.text();
      const authenticatedClient = res.headers?.get?.("x-authenticated-client") || null;
      const apiMessage = parseFootballDataErrorMessage(rawErr, res.status, res.headers?.get?.("content-type"));
      if (res.status === 400 || res.status === 401 || res.status === 403) {
        const tokenRejected = isInvalidTokenErrorResponse(res.status, apiMessage);
        const multiVarHint = tokenMeta.hasMultipleEnvVars ? ` Attention : plusieurs variables sont d\xE9finies (${tokenMeta.configuredEnvVars.join(", ")}) ; seule ${tokenMeta.envVarUsed} est lue en priorit\xE9 \u2014 supprimez l'ancienne variable.` : "";
        return {
          configured: true,
          footballTokenConfigured: true,
          connected: false,
          authHeader: "X-Auth-Token",
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          configuredEnvVars: tokenMeta.configuredEnvVars,
          hasMultipleEnvVars: tokenMeta.hasMultipleEnvVars,
          hasStrayWhitespace: tokenMeta.hasStrayWhitespace,
          httpStatus: res.status,
          error: tokenRejected ? "INVALID_API_KEY" : res.status === 403 ? "FORBIDDEN" : "BAD_REQUEST",
          tokenDiagnostics: {
            readMode: "live-process-env",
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
          message: tokenRejected ? `Cl\xE9 ${tokenMeta.envVarUsed || "FOOTBALL_DATA_API_KEY"} rejet\xE9e par football-data.org (HTTP ${res.status})${apiMessage ? ` : ${apiMessage}` : ""}.${multiVarHint} V\xE9rifiez sur football-data.org/client/login et remplacez la valeur dans Render \u2192 Environment (32 caract\xE8res hexad\xE9cimaux, sans guillemets ni espaces).` : `Cl\xE9 ${tokenMeta.envVarUsed || "FOOTBALL_DATA_API_KEY"} restreinte par football-data.org (HTTP ${res.status})${apiMessage ? ` : ${apiMessage}` : ""}.${multiVarHint}`,
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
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
            staleWarning: `Statut r\xE9el en cache servi temporairement (HTTP 429 football-data.org, reprise dans ${rl.retryAfterSeconds || 60}s).`
          };
        }
        return {
          configured: true,
          footballTokenConfigured: true,
          connected: false,
          authHeader: "X-Auth-Token",
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          httpStatus: 429,
          error: "QUOTA_EXCEEDED",
          rateLimited: true,
          retryAfterSeconds: rl.retryAfterSeconds || 60,
          retryAt: rl.retryAt,
          rateLimit: rl,
          accessibleCompetitions: [],
          apiMessage,
          message: `Quota football-data.org d\xE9pass\xE9 (limite de 10 requ\xEAtes/minute). R\xE9essayez dans ${rl.retryAfterSeconds || 60} seconde(s).`,
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
        };
      } else {
        return {
          configured: true,
          footballTokenConfigured: true,
          connected: false,
          authHeader: "X-Auth-Token",
          authenticatedClient,
          envVarUsed: tokenMeta.envVarUsed,
          httpStatus: res.status,
          error: res.status >= 500 ? "SERVER_ERROR" : `HTTP_${res.status}`,
          rateLimit: getRateLimitSnapshot(),
          accessibleCompetitions: [],
          apiMessage,
          message: `R\xE9ponse inattendue de football-data.org : HTTP ${res.status}${apiMessage ? ` (${apiMessage})` : ""}`,
          serverTime: (/* @__PURE__ */ new Date()).toISOString()
        };
      }
    } catch (err) {
      return {
        configured: true,
        footballTokenConfigured: true,
        connected: false,
        authHeader: "X-Auth-Token",
        envVarUsed: tokenMeta.envVarUsed,
        rateLimit: getRateLimitSnapshot(),
        accessibleCompetitions: [],
        error: "NETWORK_ERROR",
        errorDetail: err.message,
        message: `Impossible de joindre football-data.org : ${err.message}`,
        serverTime: (/* @__PURE__ */ new Date()).toISOString()
      };
    }
  });
}
async function getFootballDiagnostic(options = {}) {
  const apiStatus = await checkApiStatus({ bypassCache: Boolean(options.bypassCache) });
  const todayStr = formatOuagadougouDate(/* @__PURE__ */ new Date());
  const teamProbes = [];
  const requestedIds = options.teamIds && options.teamIds.length > 0 ? options.teamIds : options.probeTeams ? [5890, 102] : [];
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
    status: apiStatus.connected ? "OK" : "ERROR",
    service: "football-data.org v4",
    readMode: "live-process-env",
    authHeader: "X-Auth-Token",
    authenticatedClient: apiStatus.authenticatedClient ?? null,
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
    error: apiStatus.error || null,
    apiMessage: apiStatus.apiMessage || null,
    competitionsCount: apiStatus.competitionsCount || 0,
    accessibleCompetitions: apiStatus.accessibleCompetitions || [],
    date: todayStr,
    timezone: "Africa/Ouagadougou",
    message: apiStatus.message,
    teamProbes,
    endpointsSupported: [
      "/api/status",
      "/api/health",
      "/api/matches",
      "/api/matches/upcoming",
      "/api/matches/history",
      "/api/football-diagnostic",
      "/api/analyses",
      "/api/analyses/:matchId"
    ]
  };
}
function isHtmlPayload(rawText, contentType) {
  if (contentType && /text\/html|application\/xhtml/i.test(contentType)) {
    return true;
  }
  const trimmed = String(rawText || "").trim();
  if (!trimmed) return false;
  return /^<\s*(?:!doctype\b|html\b|head\b|body\b|title\b|h1\b|div\b|p\b|script\b)/i.test(trimmed);
}
function parseFootballDataErrorMessage(rawText, status, contentType) {
  try {
    const parsed = JSON.parse(rawText);
    if (parsed?.message) return String(parsed.message);
  } catch {
  }
  if (isHtmlPayload(rawText, contentType)) {
    return `R\xE9ponse HTML inattendue re\xE7ue de football-data.org (HTTP ${status} \u2014 passerelle ou proxy temporairement indisponible).`;
  }
  if (status === 401) return "Token FOOTBALL_DATA_API_KEY invalide ou non reconnu.";
  if (status === 403) return "Acc\xE8s refus\xE9 par football-data.org (droits du compte ou comp\xE9tition hors forfait).";
  if (status === 404) return "Ressource ou \xE9quipe introuvable sur football-data.org.";
  if (status === 429) return "Quota de 10 requ\xEAtes/minute d\xE9pass\xE9 sur football-data.org.";
  return rawText ? rawText.trim().slice(0, 200) : `HTTP ${status}`;
}
function isValidNumericId(id) {
  if (id === void 0 || id === null) return false;
  const trimmed = String(id).trim();
  return /^\d+$/.test(trimmed) && Number(trimmed) > 0;
}
async function safeParseJsonResponse(res, contextLabel) {
  const contentType = res.headers?.get?.("content-type") || null;
  const raw = await res.text();
  if (!raw || !raw.trim()) {
    return {
      ok: false,
      error: "INCOMPLETE_API_RESPONSE",
      httpStatus: 502,
      message: `R\xE9ponse vide re\xE7ue de football-data.org sur ${contextLabel}.`
    };
  }
  if (isHtmlPayload(raw, contentType)) {
    return {
      ok: false,
      error: "UPSTREAM_HTML_RESPONSE",
      httpStatus: 502,
      message: `R\xE9ponse HTML inattendue re\xE7ue de football-data.org sur ${contextLabel} (HTTP ${res.status}) au lieu de JSON.`
    };
  }
  try {
    const parsed = JSON.parse(raw);
    if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
      return {
        ok: false,
        error: "INVALID_JSON_RESPONSE",
        httpStatus: 502,
        message: `Format JSON invalide re\xE7u de football-data.org sur ${contextLabel}.`
      };
    }
    return { ok: true, data: parsed };
  } catch {
    return {
      ok: false,
      error: "INVALID_JSON_RESPONSE",
      httpStatus: 502,
      message: `R\xE9ponse JSON corrompue ou incompl\xE8te re\xE7ue de football-data.org sur ${contextLabel}.`
    };
  }
}
function formatOuagadougouDate(date = /* @__PURE__ */ new Date()) {
  try {
    const parts = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Ouagadougou",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).formatToParts(date);
    const y = parts.find((p) => p.type === "year")?.value;
    const m = parts.find((p) => p.type === "month")?.value;
    const d = parts.find((p) => p.type === "day")?.value;
    if (y && m && d) return `${y}-${m}-${d}`;
    return new Intl.DateTimeFormat("en-CA", {
      timeZone: "Africa/Ouagadougou",
      year: "numeric",
      month: "2-digit",
      day: "2-digit"
    }).format(date);
  } catch {
    return date.toISOString().split("T")[0];
  }
}
function formatOuagadougouTime(date = /* @__PURE__ */ new Date()) {
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Africa/Ouagadougou",
      hour: "2-digit",
      minute: "2-digit",
      hour12: false
    }).format(date);
  } catch {
    return date.toISOString().slice(11, 16);
  }
}
function getMatchStatusRank(status) {
  const s = String(status || "").toUpperCase();
  if (s === "IN_PLAY" || s === "LIVE" || s === "PAUSED" || s === "HALFTIME") return 0;
  if (s === "TIMED" || s === "SCHEDULED") return 1;
  if (s === "FINISHED") return 3;
  return 2;
}
function normalizeAndDeduplicateMatches(rawMatches) {
  if (!Array.isArray(rawMatches)) return [];
  const byId = /* @__PURE__ */ new Map();
  const idByFixtureKey = /* @__PURE__ */ new Map();
  for (const raw of rawMatches) {
    if (!raw || typeof raw !== "object") continue;
    const numericId = Number(raw.id);
    if (!Number.isFinite(numericId) || numericId <= 0) continue;
    if (!raw.utcDate || Number.isNaN(new Date(raw.utcDate).getTime())) continue;
    const homeName = String(raw.homeTeam?.name || raw.homeTeam?.shortName || "").trim();
    const awayName = String(raw.awayTeam?.name || raw.awayTeam?.shortName || "").trim();
    if (!homeName || !awayName) continue;
    const formatted = formatMatchData(raw);
    const fixtureKey = `${formatted.ouagaDateKey}|${formatted.kickoffTimeOuaga}|${homeName.toLowerCase()}|${awayName.toLowerCase()}`;
    const existingIdForFixture = idByFixtureKey.get(fixtureKey);
    if (existingIdForFixture !== void 0 && existingIdForFixture !== numericId) {
      const existing = byId.get(existingIdForFixture);
      if (existing && getMatchStatusRank(existing.status) <= getMatchStatusRank(formatted.status)) {
        continue;
      }
      byId.delete(existingIdForFixture);
    }
    byId.set(numericId, formatted);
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
function isRefreshRequested(options = {}) {
  return options?.bypassCache === true || options?.bypassCache === "true" || options?.refresh === true || options?.refresh === "true" || options?.refresh === "1";
}
function addDaysToIsoDate(isoDate, deltaDays) {
  const base = /* @__PURE__ */ new Date(`${isoDate}T00:00:00Z`);
  base.setUTCDate(base.getUTCDate() + deltaDays);
  return base.toISOString().split("T")[0];
}
function isValidIsoDate(val) {
  if (!val || !/^\d{4}-\d{2}-\d{2}$/.test(val)) return false;
  const parsed = /* @__PURE__ */ new Date(`${val}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().startsWith(val);
}
function diffDaysBetweenIsoDates(fromStr, toStr) {
  const fromMs = (/* @__PURE__ */ new Date(`${fromStr}T00:00:00Z`)).getTime();
  const toMs = (/* @__PURE__ */ new Date(`${toStr}T00:00:00Z`)).getTime();
  return Math.round((toMs - fromMs) / (24 * 60 * 60 * 1e3));
}
async function fetchMatchesSingleWindow(dateFromStr, dateToStr, competitions, statusFilter, bypassCache = false) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 503,
      error: "API_KEY_MISSING",
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur. Veuillez configurer la variable dans Render.",
      matches: []
    };
  }
  const cacheTtl = statusFilter === "FINISHED" ? CACHE_TTL_HISTORY_MS : CACHE_TTL_MATCHES_MS;
  const cacheKey = `matches_${dateFromStr}_${dateToStr}_${competitions || "ALL"}_${statusFilter || "ALL"}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, cacheTtl);
    if (cached) return cached;
  }
  return runDeduplicated(cacheKey, async () => {
    const params = new URLSearchParams({
      dateFrom: dateFromStr,
      dateTo: dateToStr
    });
    if (competitions) params.set("competitions", competitions);
    if (statusFilter) params.set("status", statusFilter);
    const url = `${FOOTBALL_DATA_BASE_URL}/matches?${params.toString()}`;
    const fetched = await scheduleFootballDataFetch(url, apiKey, "/matches");
    if (fetched.kind === "rate_limited") {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds: fetched.retryAfterSeconds,
          retryAt: fetched.retryAt,
          staleWarning: `Matchs r\xE9els en cache servis temporairement (HTTP 429 \xE9vit\xE9 \u2014 reprise dans ${fetched.retryAfterSeconds}s).`
        };
      }
      return {
        status: "ERROR",
        success: false,
        error: "RATE_LIMIT_EXCEEDED",
        httpStatus: 429,
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message,
        matches: []
      };
    }
    if (fetched.kind === "network_error") {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: `Erreur de connexion \xE0 football-data.org : ${fetched.error.message}`,
        matches: []
      };
    }
    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, "/matches");
        if (!parsed.ok) {
          return {
            status: "ERROR",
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
            status: "ERROR",
            success: false,
            httpStatus: 502,
            error: "INCOMPLETE_API_RESPONSE",
            message: 'Champ "matches" manquant ou invalide dans la r\xE9ponse football-data.org (/matches).',
            matches: []
          };
        }
        const formattedMatches = normalizeAndDeduplicateMatches(json.matches);
        const todayIso = formatOuagadougouDate(/* @__PURE__ */ new Date());
        const payload = {
          status: "OK",
          success: true,
          provider: "football-data.org v4",
          timezone: "Africa/Ouagadougou",
          today: todayIso,
          date: dateFromStr,
          dateFrom: dateFromStr,
          dateTo: dateToStr,
          total: formattedMatches.length,
          matches: formattedMatches,
          lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
        };
        setCached(cacheKey, payload, cacheTtl);
        return { source: "live", ...payload };
      }
      const errText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(errText, res.status, res.headers?.get?.("content-type"));
      if (res.status === 400) {
        const tokenRejected = isInvalidTokenErrorResponse(400, apiMessage);
        return {
          status: "ERROR",
          success: false,
          error: tokenRejected ? "INVALID_API_KEY" : "BAD_REQUEST",
          httpStatus: 400,
          apiMessage,
          message: tokenRejected ? `Cl\xE9 FOOTBALL_DATA_API_KEY invalide ou refus\xE9e par football-data.org (HTTP 400) : ${apiMessage}. Remplacez FOOTBALL_DATA_API_KEY dans Render \u2192 Environment (jeton 32 caract\xE8res sans guillemets ni espaces).` : `Param\xE8tres de requ\xEAte ou plage de dates refus\xE9s par football-data.org (HTTP 400) : ${apiMessage}`,
          matches: []
        };
      } else if (res.status === 401 || res.status === 403) {
        return {
          status: "ERROR",
          success: false,
          error: res.status === 401 ? "UNAUTHORIZED" : "FORBIDDEN",
          httpStatus: res.status,
          apiMessage,
          message: `Cl\xE9 FOOTBALL_DATA_API_KEY invalide ou non autoris\xE9e sur football-data.org (HTTP ${res.status}) : ${apiMessage}`,
          matches: []
        };
      } else if (res.status === 404) {
        return {
          status: "ERROR",
          success: false,
          error: "NOT_FOUND",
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
            staleWarning: `Matchs r\xE9els en cache servis temporairement (HTTP 429 football-data.org \u2014 reprise dans ${waitSec}s).`
          };
        }
        return {
          status: "ERROR",
          success: false,
          error: "RATE_LIMIT_EXCEEDED",
          httpStatus: 429,
          retryAfterSeconds: waitSec,
          retryAt: rl.retryAt,
          apiMessage,
          message: `Quota de requ\xEAtes d\xE9pass\xE9 sur football-data.org (10 req/min). R\xE9essayez dans ${waitSec} secondes.`,
          matches: []
        };
      } else {
        return {
          status: "ERROR",
          success: false,
          error: `HTTP_${res.status}`,
          httpStatus: res.status,
          apiMessage,
          message: `Erreur football-data.org : HTTP ${res.status} (${apiMessage})`,
          matches: []
        };
      }
    } catch (err) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: `Erreur de connexion \xE0 football-data.org : ${err.message}`,
        matches: []
      };
    }
  });
}
async function fetchMatchesWindow(dateFromStr, dateToStr, competitions, statusFilter, bypassCache = false) {
  if (!isValidIsoDate(dateFromStr) || !isValidIsoDate(dateToStr)) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_DATE_RANGE",
      message: "Format de date invalide. Utilisez YYYY-MM-DD pour dateFrom et dateTo.",
      matches: []
    };
  }
  let effectiveTo = dateToStr;
  const rawSpan = diffDaysBetweenIsoDates(dateFromStr, dateToStr);
  if (rawSpan < 0) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_DATE_RANGE",
      message: `Plage de dates invalide : dateTo (${dateToStr}) est ant\xE9rieure \xE0 dateFrom (${dateFromStr}).`,
      matches: []
    };
  }
  if (rawSpan === 0) {
    effectiveTo = addDaysToIsoDate(dateFromStr, 1);
  }
  const effectiveSpan = diffDaysBetweenIsoDates(dateFromStr, effectiveTo);
  if (effectiveSpan > 35) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "DATE_RANGE_TOO_LARGE",
      message: "Plage maximale autoris\xE9e : 35 jours.",
      matches: []
    };
  }
  if (effectiveSpan <= 10) {
    return fetchMatchesSingleWindow(dateFromStr, effectiveTo, competitions, statusFilter, bypassCache);
  }
  const combined = [];
  const seen = /* @__PURE__ */ new Set();
  let cursor = dateFromStr;
  let lastSource = "live";
  while (diffDaysBetweenIsoDates(cursor, effectiveTo) > 0) {
    const remaining = diffDaysBetweenIsoDates(cursor, effectiveTo);
    const chunkEnd = remaining > 9 ? addDaysToIsoDate(cursor, 9) : effectiveTo;
    const chunkRes = await fetchMatchesSingleWindow(cursor, chunkEnd, competitions, statusFilter, bypassCache);
    if (chunkRes.status === "ERROR") {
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
  const todayIso = formatOuagadougouDate(/* @__PURE__ */ new Date());
  return {
    status: "OK",
    success: true,
    source: lastSource,
    provider: "football-data.org v4",
    timezone: "Africa/Ouagadougou",
    today: todayIso,
    date: dateFromStr,
    dateFrom: dateFromStr,
    dateTo: effectiveTo,
    total: sortedCombined.length,
    matches: sortedCombined,
    lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
  };
}
async function getRealMatches(options = {}) {
  const bypassCache = isRefreshRequested(options);
  const todayIso = formatOuagadougouDate(/* @__PURE__ */ new Date());
  const rawDate = typeof options.date === "string" ? options.date.trim() : "";
  const rawFrom = typeof options.dateFrom === "string" ? options.dateFrom.trim() : "";
  const rawTo = typeof options.dateTo === "string" ? options.dateTo.trim() : "";
  if (rawDate && !isValidIsoDate(rawDate)) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_DATE_RANGE",
      message: "Format de date invalide. Utilisez YYYY-MM-DD pour date.",
      matches: []
    };
  }
  const dateFromStr = rawFrom || rawDate || todayIso;
  const isSingleDayRequest = Boolean(rawDate && !rawFrom && !rawTo) || !rawDate && !rawFrom && !rawTo || Boolean(rawFrom) && (!rawTo || rawTo === rawFrom);
  const dateToStr = rawTo || (isSingleDayRequest ? dateFromStr : addDaysToIsoDate(dateFromStr, 1));
  if (!isValidIsoDate(dateFromStr) || !isValidIsoDate(dateToStr)) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_DATE_RANGE",
      message: "Format de date invalide. Utilisez YYYY-MM-DD pour dateFrom et dateTo.",
      matches: []
    };
  }
  const offsetFromToday = diffDaysBetweenIsoDates(todayIso, dateFromStr);
  if (isSingleDayRequest && !options.competitions && !options.status && offsetFromToday >= 0 && offsetFromToday <= 9) {
    const futureIso = addDaysToIsoDate(todayIso, 10);
    const sharedRes = await fetchMatchesWindow(todayIso, futureIso, void 0, void 0, bypassCache);
    if (sharedRes?.status !== "OK") return sharedRes;
    const dayOnly = normalizeAndDeduplicateMatches(
      (sharedRes.matches || []).filter((m) => {
        const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
        return dk === dateFromStr;
      })
    );
    return {
      ...sharedRes,
      status: "OK",
      success: true,
      provider: "football-data.org v4",
      timezone: "Africa/Ouagadougou",
      today: todayIso,
      date: dateFromStr,
      dateFrom: dateFromStr,
      dateTo: dateFromStr,
      total: dayOnly.length,
      matches: dayOnly
    };
  }
  const res = await fetchMatchesWindow(dateFromStr, dateToStr, options.competitions, options.status, bypassCache);
  if (res?.status !== "OK") return res;
  const exclusiveUpper = dateToStr > dateFromStr;
  const filteredMatches = isSingleDayRequest ? normalizeAndDeduplicateMatches(
    (res.matches || []).filter((m) => {
      const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
      return dk === dateFromStr;
    })
  ) : normalizeAndDeduplicateMatches(
    (res.matches || []).filter((m) => {
      const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
      if (!dk) return false;
      return exclusiveUpper ? dk >= dateFromStr && dk < dateToStr : dk === dateFromStr;
    })
  );
  return {
    ...res,
    timezone: "Africa/Ouagadougou",
    today: todayIso,
    date: dateFromStr,
    dateFrom: dateFromStr,
    dateTo: isSingleDayRequest ? dateFromStr : res.dateTo,
    total: filteredMatches.length,
    matches: filteredMatches
  };
}
async function getUpcomingMatches(options = {}) {
  const bypassCache = isRefreshRequested(options);
  const todayIso = formatOuagadougouDate(/* @__PURE__ */ new Date());
  const parsedDays = Number(options.days);
  const spanDays = Number.isFinite(parsedDays) && parsedDays >= 1 && parsedDays <= 30 ? Math.floor(parsedDays) : 10;
  const futureIso = addDaysToIsoDate(todayIso, spanDays);
  const rawFrom = typeof options.dateFrom === "string" ? options.dateFrom.trim() : "";
  const rawTo = typeof options.dateTo === "string" ? options.dateTo.trim() : "";
  const dateFromStr = rawFrom || todayIso;
  const dateToStr = rawTo || (rawFrom ? addDaysToIsoDate(rawFrom, spanDays) : futureIso);
  const res = await fetchMatchesWindow(dateFromStr, dateToStr, options.competitions, options.status, bypassCache);
  if (res?.status !== "OK") return res;
  const exclusiveBound = dateToStr > dateFromStr;
  const cleaned = normalizeAndDeduplicateMatches(
    (res.matches || []).filter((m) => {
      const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
      if (!dk) return false;
      return exclusiveBound ? dk >= dateFromStr && dk < dateToStr : dk === dateFromStr;
    })
  );
  const compMap = /* @__PURE__ */ new Map();
  let todayCount = 0;
  for (const m of cleaned) {
    const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
    if (dk === todayIso) todayCount++;
    const code = String(m?.competition?.code || m?.competition?.name || "AUTRE").trim();
    const name = String(m?.competition?.name || code).trim();
    const existing = compMap.get(code);
    if (existing) existing.count++;
    else compMap.set(code, { code, name, count: 1 });
  }
  const competitionsBreakdown = Array.from(compMap.values()).sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
  return {
    ...res,
    timezone: "Africa/Ouagadougou",
    today: todayIso,
    todayCount,
    date: dateFromStr,
    dateFrom: dateFromStr,
    dateTo: dateToStr,
    windowDays: spanDays,
    competitionsCount: competitionsBreakdown.length,
    competitionsBreakdown,
    total: cleaned.length,
    matches: cleaned
  };
}
async function getHistoryMatches(options = {}) {
  const bypassCache = isRefreshRequested(options);
  const todayIso = formatOuagadougouDate(/* @__PURE__ */ new Date());
  const tomorrowIso = addDaysToIsoDate(todayIso, 1);
  const rawFrom = typeof options.dateFrom === "string" ? options.dateFrom.trim() : "";
  const rawTo = typeof options.dateTo === "string" ? options.dateTo.trim() : "";
  if (rawFrom || rawTo) {
    const reqFrom = rawFrom || addDaysToIsoDate(todayIso, -7);
    const reqTo = rawTo || tomorrowIso;
    const customRes = await fetchMatchesWindow(reqFrom, reqTo, options.competitions, "FINISHED", bypassCache);
    if (customRes?.status !== "OK") return customRes;
    const cleanedCustom = normalizeAndDeduplicateMatches(customRes.matches || []);
    return {
      ...customRes,
      timezone: "Africa/Ouagadougou",
      today: todayIso,
      total: cleanedCustom.length,
      matches: cleanedCustom
    };
  }
  const midIso = addDaysToIsoDate(todayIso, -7);
  const oldestIso = addDaysToIsoDate(todayIso, -14);
  const cacheKey = `history_14d_${oldestIso}_${tomorrowIso}_${options.competitions || "ALL"}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_HISTORY_MS);
    if (cached) return cached;
  }
  return runDeduplicated(cacheKey, async () => {
    const recentRes = await fetchMatchesWindow(midIso, tomorrowIso, options.competitions, "FINISHED", bypassCache);
    if (recentRes.status === "ERROR") {
      if (recentRes.httpStatus === 429 || recentRes.error === "RATE_LIMIT_EXCEEDED") {
        const staleHist = getStaleCached(cacheKey);
        if (staleHist) {
          return {
            ...staleHist,
            rateLimited: true,
            retryAfterSeconds: recentRes.retryAfterSeconds,
            retryAt: recentRes.retryAt,
            staleWarning: `Historique r\xE9el en cache servi temporairement (HTTP 429 \u2014 reprise dans ${recentRes.retryAfterSeconds || 60}s).`
          };
        }
      }
      return recentRes;
    }
    const rawCombined = [...recentRes.matches || []];
    const olderRes = await fetchMatchesWindow(oldestIso, midIso, options.competitions, "FINISHED", bypassCache);
    if (olderRes.status === "OK" && Array.isArray(olderRes.matches)) {
      rawCombined.push(...olderRes.matches);
    }
    const combined = normalizeAndDeduplicateMatches(
      rawCombined.filter((m) => {
        const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
        return dk >= oldestIso && dk <= todayIso;
      })
    ).sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());
    const payload = {
      status: "OK",
      success: true,
      provider: "football-data.org v4",
      timezone: "Africa/Ouagadougou",
      today: todayIso,
      dateFrom: oldestIso,
      dateTo: todayIso,
      total: combined.length,
      matches: combined,
      lastUpdated: (/* @__PURE__ */ new Date()).toISOString()
    };
    setCached(cacheKey, payload, CACHE_TTL_HISTORY_MS);
    return { source: "live", ...payload };
  });
}
async function fetchCompetitionFinishedMatches(competitionCode, options = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: "ERROR",
      httpStatus: 503,
      error: "API_KEY_MISSING",
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur.",
      matches: []
    };
  }
  if (!competitionCode) {
    return {
      status: "ERROR",
      httpStatus: 400,
      error: "MISSING_COMPETITION",
      message: "Code comp\xE9tition manquant.",
      matches: []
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
    if (fetched.kind === "rate_limited") {
      return {
        status: "ERROR",
        httpStatus: 429,
        error: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message,
        matches: []
      };
    }
    if (fetched.kind === "network_error") {
      return {
        status: "ERROR",
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: `Erreur r\xE9seau sur /competitions/${competitionCode}/matches : ${fetched.error.message}`,
        matches: []
      };
    }
    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, `/competitions/${competitionCode}/matches`);
        if (!parsed.ok) {
          return {
            status: "ERROR",
            httpStatus: parsed.httpStatus,
            error: parsed.error,
            message: parsed.message,
            matches: []
          };
        }
        const json = parsed.data;
        if (!Array.isArray(json.matches)) {
          return {
            status: "ERROR",
            httpStatus: 502,
            error: "INCOMPLETE_API_RESPONSE",
            message: `Champ "matches" manquant dans la r\xE9ponse /competitions/${competitionCode}/matches.`,
            matches: []
          };
        }
        const nowMs = Date.now();
        const formatted = json.matches.filter(
          (m) => m && m.status === "FINISHED" && m.score?.fullTime?.home !== null && m.score?.fullTime?.home !== void 0 && m.score?.fullTime?.away !== null && m.score?.fullTime?.away !== void 0 && new Date(m.utcDate).getTime() <= nowMs
        ).map((m) => formatMatchData(m)).sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());
        const payload = {
          status: "OK",
          httpStatus: 200,
          competition: competitionCode,
          total: formatted.length,
          matches: formatted
        };
        setCached(cacheKey, payload, CACHE_TTL_COMP_MS);
        return { ...payload, source: "live" };
      }
      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.("content-type"));
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const tokenRejectedComp = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        status: "ERROR",
        httpStatus: res.status,
        error: tokenRejectedComp ? "INVALID_API_KEY" : res.status === 403 ? "FORBIDDEN" : res.status === 404 ? "COMPETITION_NOT_FOUND" : res.status === 429 ? "RATE_LIMIT_EXCEEDED" : `HTTP_${res.status}`,
        retryAfterSeconds: rl ? rl.retryAfterSeconds || 60 : void 0,
        retryAt: rl?.retryAt ?? void 0,
        message: tokenRejectedComp ? `Cl\xE9 FOOTBALL_DATA_API_KEY invalide ou refus\xE9e par football-data.org (HTTP ${res.status}) : ${apiMessage}` : `Erreur football-data.org sur /competitions/${competitionCode}/matches (HTTP ${res.status}) : ${apiMessage}`,
        apiMessage,
        matches: []
      };
    } catch (err) {
      return {
        status: "ERROR",
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: `Erreur r\xE9seau sur /competitions/${competitionCode}/matches : ${err.message}`,
        matches: []
      };
    }
  });
}
async function fetchTeamLast5FinishedMatches(teamId, options = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: "ERROR",
      httpStatus: 503,
      matches: [],
      error: "API_KEY_MISSING",
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur Render."
    };
  }
  if (!isValidNumericId(teamId)) {
    return {
      status: "ERROR",
      httpStatus: 400,
      matches: [],
      error: "INVALID_TEAM_ID",
      message: `Identifiant \xE9quipe football-data.org invalide ou manquant (${String(teamId || "")}).`
    };
  }
  const bypassCache = isRefreshRequested(options);
  const numericTeamId = Number(teamId);
  const cacheKey = `team_last5_v3_${numericTeamId}`;
  if (!bypassCache) {
    const cached = getCached(cacheKey, CACHE_TTL_TEAM_LAST5_MS);
    if (cached) return cached;
  }
  return runDeduplicated(bypassCache ? `${cacheKey}:refresh` : cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/teams/${numericTeamId}/matches?status=FINISHED&limit=500`;
    const fetched = await scheduleFootballDataFetch(url, apiKey, `/teams/${numericTeamId}/matches`);
    if (fetched.kind === "rate_limited") {
      return {
        status: "ERROR",
        httpStatus: 429,
        teamId: numericTeamId,
        error: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message,
        matches: []
      };
    }
    if (fetched.kind === "network_error") {
      return {
        status: "ERROR",
        httpStatus: 503,
        teamId: numericTeamId,
        error: "NETWORK_ERROR",
        message: `Erreur r\xE9seau pour l'\xE9quipe #${numericTeamId} : ${fetched.error.message}`,
        matches: []
      };
    }
    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, `/teams/${numericTeamId}/matches`);
        if (!parsed.ok) {
          return {
            status: "ERROR",
            httpStatus: parsed.httpStatus,
            teamId: numericTeamId,
            error: parsed.error,
            message: parsed.message,
            matches: []
          };
        }
        const json = parsed.data;
        if (!Array.isArray(json.matches)) {
          return {
            status: "ERROR",
            httpStatus: 502,
            teamId: numericTeamId,
            error: "INCOMPLETE_API_RESPONSE",
            message: `R\xE9ponse incompl\xE8te de football-data.org pour l'\xE9quipe #${numericTeamId} (champ matches manquant).`,
            matches: []
          };
        }
        const nowMs = Date.now();
        const seenMatchIds = /* @__PURE__ */ new Set();
        const formatted = json.matches.filter((m) => {
          if (!m || m.status !== "FINISHED") return false;
          const ts = m.utcDate ? new Date(m.utcDate).getTime() : NaN;
          if (!Number.isFinite(ts) || ts > nowMs) return false;
          const ftHome = m.score?.fullTime?.home;
          const ftAway = m.score?.fullTime?.away;
          if (ftHome === null || ftHome === void 0 || ftAway === null || ftAway === void 0) return false;
          const hGoals = Number(ftHome);
          const aGoals = Number(ftAway);
          if (!Number.isInteger(hGoals) || hGoals < 0 || !Number.isInteger(aGoals) || aGoals < 0) return false;
          const hId = Number(m.homeTeam?.id);
          const aId = Number(m.awayTeam?.id);
          if (!Number.isFinite(hId) || !Number.isFinite(aId) || hId <= 0 || aId <= 0 || hId === aId) return false;
          if (hId === numericTeamId === (aId === numericTeamId)) return false;
          const mid = Number(m.id);
          if (Number.isFinite(mid) && mid > 0) {
            if (seenMatchIds.has(mid)) return false;
            seenMatchIds.add(mid);
          }
          return true;
        }).map((m) => formatMatchData(m)).sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime()).slice(0, 5);
        const payload = {
          status: "OK",
          httpStatus: 200,
          teamId: numericTeamId,
          totalReturnedByApi: json.matches.length,
          verifiedFinishedCount: formatted.length,
          matches: formatted
        };
        setCached(cacheKey, payload, CACHE_TTL_TEAM_LAST5_MS);
        return { ...payload, source: "live" };
      }
      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.("content-type"));
      const tokenRejectedTeam = isInvalidTokenErrorResponse(res.status, apiMessage);
      const errorCode = tokenRejectedTeam ? res.status === 401 ? "UNAUTHORIZED" : "INVALID_API_KEY" : res.status === 403 ? "FORBIDDEN" : res.status === 404 ? "TEAM_NOT_FOUND" : res.status === 429 ? "RATE_LIMIT_EXCEEDED" : `HTTP_${res.status}`;
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      return {
        status: "ERROR",
        httpStatus: res.status,
        teamId: numericTeamId,
        error: errorCode,
        retryAfterSeconds: rl ? rl.retryAfterSeconds || 60 : void 0,
        retryAt: rl?.retryAt ?? void 0,
        apiMessage,
        message: `Erreur football-data.org pour l'\xE9quipe #${numericTeamId} (HTTP ${res.status}) : ${apiMessage}`,
        matches: []
      };
    } catch (err) {
      return {
        status: "ERROR",
        httpStatus: 503,
        teamId: numericTeamId,
        error: "NETWORK_ERROR",
        message: `Erreur r\xE9seau pour l'\xE9quipe #${numericTeamId} : ${err.message}`,
        matches: []
      };
    }
  });
}
async function getMatchById(matchId, options = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: "ERROR",
      httpStatus: 503,
      error: "API_KEY_MISSING",
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur."
    };
  }
  if (!isValidNumericId(matchId)) {
    return {
      status: "ERROR",
      httpStatus: 400,
      error: "INVALID_MATCH_ID",
      message: `Identifiant match invalide (${String(matchId || "")}). Un entier positif est requis.`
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
    if (fetched.kind === "rate_limited") {
      return {
        status: "ERROR",
        httpStatus: 429,
        error: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message
      };
    }
    if (fetched.kind === "network_error") {
      return {
        status: "ERROR",
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: `Erreur r\xE9seau football-data.org : ${fetched.error.message}`
      };
    }
    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsed = await safeParseJsonResponse(res, `/matches/${numericMatchId}`);
        if (!parsed.ok) {
          return {
            status: "ERROR",
            httpStatus: parsed.httpStatus,
            error: parsed.error,
            message: parsed.message
          };
        }
        const data = parsed.data;
        const rawMatch = data.match || data;
        if (!rawMatch || !rawMatch.id || !rawMatch.homeTeam || !rawMatch.awayTeam) {
          return {
            status: "ERROR",
            httpStatus: 502,
            error: "INCOMPLETE_MATCH_DATA",
            message: `R\xE9ponse incompl\xE8te de football-data.org pour le match #${numericMatchId} (donn\xE9es \xE9quipes manquantes).`
          };
        }
        const formatted = formatMatchData(rawMatch);
        const payload = { status: "OK", httpStatus: 200, success: true, match: formatted };
        setCached(cacheKey, payload, CACHE_TTL_HISTORY_MS);
        return payload;
      }
      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.("content-type"));
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const tokenRejectedMatch = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        status: "ERROR",
        httpStatus: res.status,
        error: tokenRejectedMatch ? res.status === 401 ? "UNAUTHORIZED" : "INVALID_API_KEY" : res.status === 403 ? "FORBIDDEN" : res.status === 404 ? "MATCH_NOT_FOUND" : res.status === 429 ? "RATE_LIMIT_EXCEEDED" : `HTTP_${res.status}`,
        retryAfterSeconds: rl ? rl.retryAfterSeconds || 60 : void 0,
        retryAt: rl?.retryAt ?? void 0,
        apiMessage,
        message: tokenRejectedMatch ? `Cl\xE9 FOOTBALL_DATA_API_KEY invalide ou refus\xE9e par football-data.org (HTTP ${res.status}) : ${apiMessage}` : `Impossible de charger le match #${numericMatchId} sur football-data.org (HTTP ${res.status}) : ${apiMessage}`
      };
    } catch (err) {
      return {
        status: "ERROR",
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: `Erreur r\xE9seau football-data.org : ${err.message}`
      };
    }
  });
}
async function getMatchHeadToHead(matchId) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return { status: "ERROR", httpStatus: 503, success: false, error: "API_KEY_MISSING" };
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
    if (fetched.kind === "rate_limited") {
      return {
        status: "ERROR",
        httpStatus: 429,
        success: false,
        error: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: fetched.retryAfterSeconds,
        retryAt: fetched.retryAt,
        message: fetched.message
      };
    }
    if (fetched.kind === "network_error") {
      return { status: "ERROR", httpStatus: 503, success: false, error: fetched.error.message };
    }
    const res = fetched.response;
    try {
      if (res.status === 200) {
        const parsedH2H = await safeParseJsonResponse(res, `/matches/${matchId}/head2head`);
        if (!parsedH2H.ok) {
          return {
            status: "ERROR",
            httpStatus: parsedH2H.httpStatus,
            success: false,
            error: parsedH2H.error,
            message: parsedH2H.message
          };
        }
        const data = parsedH2H.data;
        const payload = {
          status: "OK",
          success: true,
          head2head: data.head2head || null,
          aggregates: data.aggregates || null
        };
        setCached(cacheKey, payload, CACHE_TTL_HISTORY_MS);
        return payload;
      }
      const rawText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(rawText, res.status, res.headers?.get?.("content-type"));
      const rl = res.status === 429 ? getRateLimitSnapshot() : null;
      const tokenRejectedH2H = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        status: "ERROR",
        httpStatus: res.status,
        success: false,
        error: tokenRejectedH2H ? res.status === 401 ? "UNAUTHORIZED" : "INVALID_API_KEY" : res.status === 429 ? "RATE_LIMIT_EXCEEDED" : `HTTP_${res.status}`,
        retryAfterSeconds: rl ? rl.retryAfterSeconds || 60 : void 0,
        retryAt: rl?.retryAt ?? void 0,
        apiMessage,
        message: tokenRejectedH2H ? `Cl\xE9 FOOTBALL_DATA_API_KEY invalide ou refus\xE9e par football-data.org (HTTP ${res.status}) : ${apiMessage}. Remplacez FOOTBALL_DATA_API_KEY dans Render \u2192 Environment.` : apiMessage
      };
    } catch (err) {
      return { status: "ERROR", httpStatus: 503, success: false, error: err.message };
    }
  });
}
async function analyzeMatchById(matchId, options = {}) {
  const bypassCache = isRefreshRequested(options);
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: "ERROR",
      success: false,
      error: "API_KEY_MISSING",
      httpStatus: 503,
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur Render."
    };
  }
  if (!isValidNumericId(matchId)) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_MATCH_ID",
      message: `Identifiant de match invalide (${String(matchId || "")}). Un identifiant num\xE9rique positif est requis.`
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
    let targetMatch = null;
    const upcomingRes = await getUpcomingMatches({ bypassCache });
    if (upcomingRes.status === "OK" && Array.isArray(upcomingRes.matches)) {
      targetMatch = upcomingRes.matches.find((m) => String(m.id) === normalizedMatchId);
    } else if (upcomingRes.status === "ERROR" && (upcomingRes.httpStatus === 401 || upcomingRes.httpStatus === 403 || upcomingRes.error === "INVALID_API_KEY")) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: upcomingRes.httpStatus,
        error: upcomingRes.error,
        message: upcomingRes.message
      };
    }
    if (!targetMatch) {
      const detailRes = await getMatchById(normalizedMatchId, { bypassCache });
      if (detailRes.status !== "OK" || !detailRes.match) {
        return {
          status: "ERROR",
          success: false,
          httpStatus: detailRes.httpStatus || 404,
          error: detailRes.error || "MATCH_NOT_FOUND",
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
    if (!isValidNumericId(homeId) || !isValidNumericId(awayId)) {
      const emptyAnalysis = generateStatisticalAnalysis(targetMatch, []);
      return {
        status: "OK",
        success: true,
        match: targetMatch,
        analysis: {
          ...emptyAnalysis,
          insufficientData: true,
          reason: `Donn\xE9es insuffisantes pour cette analyse : identifiant officiel d'\xE9quipe manquant sur football-data.org (Domicile ID: ${homeId ?? "TBD"}, Ext\xE9rieur ID: ${awayId ?? "TBD"}). Aucune statistique calcul\xE9e.`
        },
        diagnostics: {
          homeTeam: { id: homeId ?? null, name: targetMatch.homeTeam?.name || null, matchesFetched: 0 },
          awayTeam: { id: awayId ?? null, name: targetMatch.awayTeam?.name || null, matchesFetched: 0 }
        }
      };
    }
    const homeLast5 = await fetchTeamLast5FinishedMatches(homeId, { bypassCache });
    if (homeLast5.httpStatus === 401 || homeLast5.error === "INVALID_API_KEY") {
      return {
        status: "ERROR",
        success: false,
        httpStatus: homeLast5.httpStatus || 400,
        error: homeLast5.error,
        message: homeLast5.message
      };
    }
    const awayLast5 = await fetchTeamLast5FinishedMatches(awayId, { bypassCache });
    if (awayLast5.httpStatus === 401 || awayLast5.error === "INVALID_API_KEY") {
      return {
        status: "ERROR",
        success: false,
        httpStatus: awayLast5.httpStatus || 400,
        error: awayLast5.error,
        message: awayLast5.message
      };
    }
    const combinedFinished = [];
    const seenIds = /* @__PURE__ */ new Set();
    const addMatches = (list) => {
      for (const m of list || []) {
        if (m && m.id && !seenIds.has(m.id)) {
          seenIds.add(m.id);
          combinedFinished.push(m);
        }
      }
    };
    addMatches(homeLast5.matches || []);
    addMatches(awayLast5.matches || []);
    let competitionFallback = null;
    const needCompEnrichment = homeLast5.status === "ERROR" || awayLast5.status === "ERROR" || (homeLast5.matches?.length || 0) < 5 || (awayLast5.matches?.length || 0) < 5;
    const rlNow = getRateLimitSnapshot();
    const compAlreadyCached = !bypassCache && Boolean(compCode && getCached(`comp_finished_${compCode}`, CACHE_TTL_COMP_MS));
    if (needCompEnrichment && compCode && (compAlreadyCached || !rlNow.cooldownActive)) {
      competitionFallback = await fetchCompetitionFinishedMatches(compCode, { bypassCache });
      if (competitionFallback.status === "OK") {
        addMatches(competitionFallback.matches || []);
      }
    }
    const homeCountInPool = combinedFinished.filter(
      (m) => m.status === "FINISHED" && (Number(m.homeTeam?.id) === Number(homeId) || Number(m.awayTeam?.id) === Number(homeId))
    ).length;
    const awayCountInPool = combinedFinished.filter(
      (m) => m.status === "FINISHED" && (Number(m.homeTeam?.id) === Number(awayId) || Number(m.awayTeam?.id) === Number(awayId))
    ).length;
    const fatalHomeError = homeLast5.status === "ERROR" && homeCountInPool < 2;
    const fatalAwayError = awayLast5.status === "ERROR" && awayCountInPool < 2;
    if (fatalHomeError || fatalAwayError) {
      const primaryErr = fatalHomeError ? homeLast5 : awayLast5;
      const retryAfterSeconds = primaryErr.retryAfterSeconds || competitionFallback?.retryAfterSeconds || (primaryErr.httpStatus === 429 ? getRateLimitSnapshot().retryAfterSeconds || 60 : void 0);
      return {
        status: "ERROR",
        success: false,
        httpStatus: primaryErr.httpStatus || 503,
        error: primaryErr.error || "FOOTBALL_API_ERROR",
        retryAfterSeconds,
        retryAt: retryAfterSeconds ? new Date(Date.now() + retryAfterSeconds * 1e3).toISOString() : void 0,
        message: `${primaryErr.message}${competitionFallback?.status === "ERROR" ? ` | Repli comp\xE9tition ${compCode} : ${competitionFallback.message}` : ""}`,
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
          competitionFallback: competitionFallback ? { status: competitionFallback.status, httpStatus: competitionFallback.httpStatus, error: competitionFallback.error || null, total: competitionFallback.total || 0 } : null
        }
      };
    }
    let cornersSamplesOverride = null;
    if (getCornersProviderStatus().configured) {
      cornersSamplesOverride = await fetchExternalCornersSamples(
        targetMatch.homeTeam?.name || "",
        targetMatch.awayTeam?.name || "",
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
    }
    const payload = {
      status: "OK",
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
        competitionEnrichment: competitionFallback ? { code: compCode, status: competitionFallback.status, httpStatus: competitionFallback.httpStatus, total: competitionFallback.total || 0 } : null
      },
      rateLimitNote: homeLast5.status === "ERROR" || awayLast5.status === "ERROR" ? homeLast5.error === "RATE_LIMIT_EXCEEDED" || awayLast5.error === "RATE_LIMIT_EXCEEDED" ? `Quota API momentan\xE9ment atteint sur /teams : calcul compl\xE9t\xE9 avec les matchs officiels ${compCode || "disponibles"}.` : `Repli comp\xE9tition ${compCode || "officielle"} utilis\xE9 (${homeLast5.status === "ERROR" ? homeLast5.message : awayLast5.message}).` : null
    };
    setCached(analysisCacheKey, payload, CACHE_TTL_ANALYSIS_MS);
    return { ...payload, source: "live" };
  });
}
function formatMatchData(raw) {
  const safeRaw = raw && typeof raw === "object" ? raw : {};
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
    ouagaDateKey: hasValidDate ? formatOuagadougouDate(parsedDate) : "",
    kickoffTimeOuaga: hasValidDate ? formatOuagadougouTime(parsedDate) : "--:--",
    status: safeRaw.status,
    matchday: safeRaw.matchday,
    area: safeRaw.area || null,
    competition: {
      id: comp.id,
      name: comp.name || "Comp\xE9tition Officielle",
      code: comp.code,
      emblem: comp.emblem
    },
    homeTeam: {
      id: home.id,
      name: home.name || "\xC9quipe Domicile",
      shortName: home.shortName || home.name,
      tla: home.tla,
      crest: home.crest
    },
    awayTeam: {
      id: away.id,
      name: away.name || "\xC9quipe Ext\xE9rieur",
      shortName: away.shortName || away.name,
      tla: away.tla,
      crest: away.crest
    },
    score: {
      winner: score.winner ?? null,
      duration: score.duration ?? "REGULAR",
      fullTime: {
        home: fullTime.home !== void 0 ? fullTime.home : null,
        away: fullTime.away !== void 0 ? fullTime.away : null
      },
      halfTime: {
        home: halfTime.home !== void 0 ? halfTime.home : null,
        away: halfTime.away !== void 0 ? halfTime.away : null
      }
    }
  };
}
function formatFrShortDate(utcDate) {
  if (!utcDate) return "--/--";
  const d = new Date(utcDate);
  if (Number.isNaN(d.getTime())) return "--/--";
  try {
    return new Intl.DateTimeFormat("fr-FR", {
      timeZone: "Africa/Ouagadougou",
      day: "2-digit",
      month: "2-digit"
    }).format(d);
  } catch {
    const dd = String(d.getUTCDate()).padStart(2, "0");
    const mm = String(d.getUTCMonth() + 1).padStart(2, "0");
    return `${dd}/${mm}`;
  }
}
function parseStrictNonNegativeInt(val) {
  if (val === null || val === void 0 || typeof val === "boolean" || val === "") return null;
  const num = Number(val);
  if (!Number.isFinite(num) || !Number.isInteger(num) || num < 0) return null;
  return num;
}
function computeTeamLast5Stats(teamId, teamName, finishedMatches) {
  const numericTeamId = teamId && Number(teamId) > 0 ? Number(teamId) : null;
  const normalizedTargetName = String(teamName || "").trim().toLowerCase();
  const nowMs = Date.now();
  const seenIds = /* @__PURE__ */ new Set();
  const seenCompositeKeys = /* @__PURE__ */ new Set();
  const allTeamMatches = (Array.isArray(finishedMatches) ? finishedMatches : []).filter((m) => {
    if (!m || m.status !== "FINISHED") return false;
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
    const hName = String(m.homeTeam?.name || "").trim().toLowerCase();
    const aName = String(m.awayTeam?.name || "").trim().toLowerCase();
    let matched = false;
    if (numericTeamId && hId && aId) {
      matched = hId === numericTeamId !== (aId === numericTeamId);
    } else {
      const isH = numericTeamId && hId === numericTeamId || normalizedTargetName !== "" && hName === normalizedTargetName;
      const isA = numericTeamId && aId === numericTeamId || normalizedTargetName !== "" && aName === normalizedTargetName;
      matched = isH !== isA;
    }
    if (!matched) return false;
    const numericMatchId = m.id && Number(m.id) > 0 ? Number(m.id) : null;
    const dateDay = new Date(ts).toISOString().slice(0, 10);
    const compositeKey = `${dateDay}|${hId ?? hName}|${aId ?? aName}`;
    if (numericMatchId && seenIds.has(numericMatchId)) return false;
    if (seenCompositeKeys.has(compositeKey)) return false;
    if (numericMatchId) seenIds.add(numericMatchId);
    seenCompositeKeys.add(compositeKey);
    return true;
  }).sort((a, b) => new Date(b.utcDate).getTime() - new Date(a.utcDate).getTime());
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
    const hName = String(m.homeTeam?.name || "").trim().toLowerCase();
    const isHome = numericTeamId && hId ? hId === numericTeamId : normalizedTargetName !== "" && hName === normalizedTargetName;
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
  const totalGoalsList = [];
  const formChars = [];
  const recentResults = [];
  const recentMatches = [];
  const recentHalfTimeMatches = [];
  for (const m of relevant) {
    const hId = m.homeTeam?.id && Number(m.homeTeam.id) > 0 ? Number(m.homeTeam.id) : null;
    const aId = m.awayTeam?.id && Number(m.awayTeam.id) > 0 ? Number(m.awayTeam.id) : null;
    const hName = String(m.homeTeam?.name || "").trim().toLowerCase();
    const isHome = numericTeamId && hId ? hId === numericTeamId : normalizedTargetName !== "" && hName === normalizedTargetName;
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
    const homeLabel = m.homeTeam?.shortName || m.homeTeam?.name || "Domicile";
    const awayLabel = m.awayTeam?.shortName || m.awayTeam?.name || "Ext\xE9rieur";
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
      const outcomeHT = htGf > htGa ? "V" : htGf === htGa ? "N" : "D";
      recentHalfTimeMatches.push({
        matchId: Number(m.id || 0),
        dateDisplay,
        opponent: oppName,
        venue: isHome ? "Dom" : "Ext",
        scoreHT: `${htGf}-${htGa}`,
        goalsForHT: htGf,
        goalsAgainstHT: htGa,
        outcomeHT
      });
    }
    let resChar;
    if (gf > ga) {
      wins++;
      resChar = "V";
    } else if (gf === ga) {
      draws++;
      resChar = "N";
    } else {
      losses++;
      resChar = "D";
    }
    formChars.push(resChar);
    recentResults.push(`${dateDisplay} \u2022 ${isHome ? "Dom" : "Ext"} vs ${oppName} : ${gf}-${ga} (${resChar})`);
    recentMatches.push({
      matchId: Number(m.id || 0),
      utcDate: m.utcDate,
      dateDisplay,
      competition: m.competition?.name || "Comp\xE9tition Officielle",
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
      status: "FINISHED"
    });
  }
  const n = relevant.length;
  const avgGoalsForRaw = n > 0 ? goalsFor / n : 0;
  const avgGoalsAgainstRaw = n > 0 ? goalsAgainst / n : 0;
  let totalGoalsStdDev = null;
  if (n >= 2) {
    const meanTot = totalGoalsList.reduce((acc, v) => acc + v, 0) / n;
    const variance = totalGoalsList.reduce((acc, v) => acc + Math.pow(v - meanTot, 2), 0) / n;
    totalGoalsStdDev = Number(Math.sqrt(variance).toFixed(2));
  }
  const mostRecentMatchUtc = n > 0 ? relevant[0].utcDate || null : null;
  const mostRecentMs = mostRecentMatchUtc ? new Date(mostRecentMatchUtc).getTime() : NaN;
  const dataAgeDays = Number.isFinite(mostRecentMs) ? Math.max(0, Math.floor((nowMs - mostRecentMs) / 864e5)) : null;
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
    over15RatePct: n > 0 ? Math.round(over15MatchesCount / n * 100) : null,
    halfTimeMatchesCount,
    halfTimeGoalsFor,
    halfTimeGoalsAgainst,
    recentHalfTimeMatches,
    homeMatchesCount,
    homeWinsCount,
    homeWinRatePct: homeMatchesCount > 0 ? Math.round(homeWinsCount / homeMatchesCount * 100) : null,
    homeAvgGoalsFor: homeMatchesCount > 0 ? Number((homeGoalsForSum / homeMatchesCount).toFixed(2)) : null,
    homeAvgGoalsAgainst: homeMatchesCount > 0 ? Number((homeGoalsAgainstSum / homeMatchesCount).toFixed(2)) : null,
    awayMatchesCount,
    awayWinsCount,
    awayWinRatePct: awayMatchesCount > 0 ? Math.round(awayWinsCount / awayMatchesCount * 100) : null,
    awayAvgGoalsFor: awayMatchesCount > 0 ? Number((awayGoalsForSum / awayMatchesCount).toFixed(2)) : null,
    awayAvgGoalsAgainst: awayMatchesCount > 0 ? Number((awayGoalsAgainstSum / awayMatchesCount).toFixed(2)) : null,
    formString: formChars.length > 0 ? formChars.join("-") : "Indisponible",
    formResults: formChars,
    recentResults,
    recentMatches
  };
}
function factorial(n) {
  let res = 1;
  for (let i = 2; i <= n; i++) res *= i;
  return res;
}
function poissonPmf(k, lambda) {
  if (!Number.isFinite(lambda) || lambda < 0 || !Number.isInteger(k) || k < 0) return 0;
  if (lambda === 0) return k === 0 ? 1 : 0;
  return Math.exp(-lambda) * Math.pow(lambda, k) / factorial(k);
}
function computePoissonDistribution(lambdaHome, lambdaAway, maxGoalsOverride) {
  if (!Number.isFinite(lambdaHome) || !Number.isFinite(lambdaAway) || lambdaHome < 0 || lambdaAway < 0) {
    throw new Error(`Param\xE8tres Poisson invalides (lambdaHome=${lambdaHome}, lambdaAway=${lambdaAway})`);
  }
  const maxLambda = Math.max(lambdaHome, lambdaAway, 1);
  const maxGoals = maxGoalsOverride !== void 0 ? Math.max(1, Math.floor(maxGoalsOverride)) : Math.max(12, Math.ceil(maxLambda + 6 * Math.sqrt(maxLambda)));
  const scoreGrid = [];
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
  scoreGrid.sort((a, b) => b.prob - a.prob || a.home + a.away - (b.home + b.away));
  const lambdaTotal = lambdaHome + lambdaAway;
  const expTotal = Math.exp(-lambdaTotal);
  const poissonCdfRaw = (k, lam) => {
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
  const goalLines = [0.5, 1.5, 2.5, 3.5, 4.5];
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
      underPct
    };
  });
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
      { key: "over_0_5", label: "Plus de 0.5 but", line: 0.5, side: "OVER", probabilityPct: overUnderLines[0].overPct },
      { key: "over_1_5", label: "Plus de 1.5 buts", line: 1.5, side: "OVER", probabilityPct: overUnderLines[1].overPct },
      { key: "over_2_5", label: "Plus de 2.5 buts", line: 2.5, side: "OVER", probabilityPct: overUnderLines[2].overPct },
      { key: "over_3_5", label: "Plus de 3.5 buts", line: 3.5, side: "OVER", probabilityPct: overUnderLines[3].overPct },
      { key: "under_1_5", label: "Moins de 1.5 buts", line: 1.5, side: "UNDER", probabilityPct: overUnderLines[1].underPct },
      { key: "under_2_5", label: "Moins de 2.5 buts", line: 2.5, side: "UNDER", probabilityPct: overUnderLines[2].underPct },
      { key: "under_3_5", label: "Moins de 3.5 buts", line: 3.5, side: "UNDER", probabilityPct: overUnderLines[3].underPct },
      { key: "under_4_5", label: "Moins de 4.5 buts", line: 4.5, side: "UNDER", probabilityPct: overUnderLines[4].underPct }
    ],
    bttsPct: Number((bttsExact * 100).toFixed(1)),
    bttsNoPct: Number((100 - Number((bttsExact * 100).toFixed(1))).toFixed(1)),
    top3Scores: scoreGrid.slice(0, 3)
  };
}
function poissonCdf(k, lambda) {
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
const CORNERS_CACHE_TTL_MS = 30 * 60 * 1e3;
const CORNERS_NEG_CACHE_TTL_MS = 10 * 60 * 1e3;
const CORNERS_ERR_CACHE_TTL_MS = 2 * 60 * 1e3;
const cornersRuntimeStats = {
  apiCalls: 0,
  cacheHits: 0,
  lastFetchAtUtc: null,
  lastError: null,
  lastErrorCode: null,
  quotaCurrent: null,
  quotaLimitDay: null,
  quotaExhausted: false
};
function getCornersProviderStatus() {
  const rawKey = String(process.env.API_FOOTBALL_KEY || "").trim();
  const isValidConfigured = rawKey.length >= 16 && !/^<(.*)>$/.test(rawKey) && rawKey !== "MY_API_KEY";
  const baseUrl = String(process.env.API_FOOTBALL_BASE_URL || "https://v3.football.api-sports.io").trim().replace(/\/+$/, "");
  return {
    configured: isValidConfigured,
    provider: isValidConfigured ? "API-Football v3" : null,
    recommendedSource: "API-Football v3 (v3.football.api-sports.io)",
    envVarName: "API_FOOTBALL_KEY",
    baseUrl,
    primarySourceSupportsCorners: false,
    primarySource: "football-data.org API V4",
    cacheTtlMinutes: Math.round(CORNERS_CACHE_TTL_MS / 6e4),
    cacheStats: {
      apiCalls: cornersRuntimeStats.apiCalls,
      cacheHits: cornersRuntimeStats.cacheHits,
      lastFetchAtUtc: cornersRuntimeStats.lastFetchAtUtc,
      lastError: cornersRuntimeStats.lastError,
      lastErrorCode: cornersRuntimeStats.lastErrorCode,
      quotaCurrent: cornersRuntimeStats.quotaCurrent,
      quotaLimitDay: cornersRuntimeStats.quotaLimitDay,
      quotaExhausted: cornersRuntimeStats.quotaExhausted
    },
    supportedLines: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5],
    requestedLabels: [
      "Plus de 6.5 corners",
      "Moins de 6.5 corners",
      "Plus de 7.5 corners",
      "Moins de 7.5 corners",
      "Plus de 8.5 corners",
      "Moins de 8.5 corners",
      "Plus de 9.5 corners",
      "Moins de 9.5 corners",
      "Plus de 10.5 corners",
      "Moins de 10.5 corners",
      "Plus de 11.5 corners",
      "Moins de 11.5 corners"
    ],
    message: isValidConfigured ? "Source r\xE9elle API-Football v3 configur\xE9e c\xF4t\xE9 serveur pour les statistiques historiques de corners (cache 30 min actif)." : "DONN\xC9ES INDISPONIBLES : football-data.org API V4 ne fournit pas les statistiques de corners. Configurez API_FOOTBALL_KEY c\xF4t\xE9 serveur (Render) pour activer la source r\xE9elle API-Football v3."
  };
}
function parseApiFootballErrors(errors) {
  if (!errors) return null;
  if (Array.isArray(errors)) {
    const msgs = errors.map((e) => String(e || "").trim()).filter(Boolean);
    return msgs.length > 0 ? msgs.join(" ; ") : null;
  }
  if (typeof errors === "object") {
    const entries = Object.entries(errors).map(([k, v]) => v ? `${k}: ${String(v).trim()}` : "").filter(Boolean);
    return entries.length > 0 ? entries.join(" ; ") : null;
  }
  const s = String(errors).trim();
  return s || null;
}
function classifyApiFootballError(httpStatus, errText) {
  const low = String(errText || "").toLowerCase();
  if (httpStatus === 429 || low.includes("request limit") || low.includes("quota") || low.includes("rate limit") || low.includes("too many requests")) {
    return { code: "QUOTA_EXCEEDED", message: errText || `Quota API-Football v3 atteint (HTTP ${httpStatus ?? 429}).`, transient: true };
  }
  if (low.includes("suspended")) {
    return {
      code: "ACCOUNT_SUSPENDED",
      message: errText || "Compte API-Football v3 suspendu. V\xE9rifiez votre abonnement sur https://dashboard.api-football.com et mettez \xE0 jour API_FOOTBALL_KEY sur Render.",
      transient: false
    };
  }
  if (httpStatus === 401 || httpStatus === 403 || low.includes("api key") || low.includes("token") || low.includes("access")) {
    return { code: "INVALID_API_KEY", message: errText || `Cl\xE9 API-Football v3 invalide ou non autoris\xE9e (HTTP ${httpStatus ?? 401}).`, transient: false };
  }
  if (httpStatus && httpStatus >= 500) {
    return { code: "UPSTREAM_ERROR", message: errText || `Serveur API-Football v3 indisponible (HTTP ${httpStatus}).`, transient: true };
  }
  if (httpStatus && httpStatus >= 400) {
    return { code: `HTTP_${httpStatus}`, message: errText || `Erreur HTTP ${httpStatus} API-Football v3.`, transient: true };
  }
  if (errText) {
    return { code: "API_ERROR", message: `Erreur API-Football v3 : ${errText}`, transient: true };
  }
  return { code: "NETWORK_ERROR", message: "Impossible de joindre API-Football v3 (timeout ou r\xE9seau).", transient: true };
}
function parseStrictCornerCount(val) {
  if (typeof val === "number") {
    return Number.isInteger(val) && val >= 0 ? val : null;
  }
  if (typeof val === "string") {
    const trimmed = val.trim();
    if (/^\d+$/.test(trimmed)) {
      const n = Number(trimmed);
      return Number.isInteger(n) && n >= 0 ? n : null;
    }
  }
  return null;
}
function normalizeTeamLookup(name) {
  return String(name || "").toLowerCase().normalize("NFD").replace(/[\u0300-\u036f]/g, "").replace(/\b(fc|cf|sc|ac|as|afc|cfc|ssc|ogc|us|rc|rb|sv|bv|cd|ud|sd|fk|sk)\b/g, " ").replace(/[^a-z0-9]+/g, " ").trim();
}
function pickBestApiFootballTeam(rows, queryName) {
  if (!Array.isArray(rows) || rows.length === 0) return null;
  const qNorm = normalizeTeamLookup(queryName);
  const qRaw = String(queryName || "").toLowerCase().trim();
  const exact = rows.find((r) => String(r?.team?.name || "").toLowerCase().trim() === qRaw);
  const normMatch = !exact ? rows.find((r) => normalizeTeamLookup(r?.team?.name || "") === qNorm) : null;
  const partialMatch = !exact && !normMatch && qNorm.length >= 3 ? rows.find((r) => {
    const tn = normalizeTeamLookup(r?.team?.name || "");
    return tn.includes(qNorm) || qNorm.includes(tn);
  }) : null;
  const chosen = exact || normMatch || partialMatch || rows[0];
  const id = chosen?.team?.id;
  if (!Number.isInteger(id) || id <= 0) return null;
  return { id, name: String(chosen?.team?.name || queryName) };
}
async function fetchExternalCornersSamples(homeTeamName, awayTeamName, options) {
  const status = getCornersProviderStatus();
  if (!status.configured) return null;
  const apiKey = String(process.env.API_FOOTBALL_KEY || "").trim();
  const safeFetchJson = async (url) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7e3);
    cornersRuntimeStats.apiCalls++;
    cornersRuntimeStats.lastFetchAtUtc = (/* @__PURE__ */ new Date()).toISOString();
    try {
      const resp = await fetch(url, {
        headers: { "x-apisports-key": apiKey },
        signal: ctrl.signal
      });
      const json = await resp.json().catch(() => null);
      if (!resp.ok) {
        const apiErr2 = parseApiFootballErrors(json?.errors);
        const cls = classifyApiFootballError(resp.status, apiErr2);
        cornersRuntimeStats.lastError = cls.message;
        cornersRuntimeStats.lastErrorCode = cls.code;
        if (cls.code === "QUOTA_EXCEEDED") cornersRuntimeStats.quotaExhausted = true;
        return { data: null, errorCode: cls.code, errorMessage: cls.message, transient: cls.transient };
      }
      const apiErr = parseApiFootballErrors(json?.errors);
      if (apiErr) {
        const cls = classifyApiFootballError(resp.status, apiErr);
        cornersRuntimeStats.lastError = cls.message;
        cornersRuntimeStats.lastErrorCode = cls.code;
        if (cls.code === "QUOTA_EXCEEDED") cornersRuntimeStats.quotaExhausted = true;
        return { data: null, errorCode: cls.code, errorMessage: cls.message, transient: cls.transient };
      }
      cornersRuntimeStats.lastError = null;
      cornersRuntimeStats.lastErrorCode = null;
      return { data: json, errorCode: null, errorMessage: null, transient: false };
    } catch (err) {
      const msg = err?.name === "AbortError" ? "D\xE9lai d\xE9pass\xE9 (timeout 7s) vers API-Football v3." : err?.message || "Erreur r\xE9seau vers API-Football v3.";
      cornersRuntimeStats.lastError = msg;
      cornersRuntimeStats.lastErrorCode = "NETWORK_ERROR";
      return { data: null, errorCode: "NETWORK_ERROR", errorMessage: msg, transient: true };
    } finally {
      clearTimeout(timer);
    }
  };
  const fetchTeamCornersCached = async (teamName) => {
    const cleanName = String(teamName || "").trim();
    if (cleanName.length < 2) {
      return {
        samples: [],
        cacheHit: false,
        updatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
        resolution: { query: cleanName, id: null, name: null, reasonCode: "INVALID_TEAM_NAME", reason: "Nom d\u2019\xE9quipe invalide pour la recherche API-Football v3." }
      };
    }
    const cacheKey = `corners_team_${cleanName.toLowerCase().replace(/[^a-z0-9]+/g, "_")}`;
    if (!options?.bypassCache) {
      const cached = getCached(cacheKey, CORNERS_CACHE_TTL_MS);
      if (cached && Array.isArray(cached.samples)) {
        cornersRuntimeStats.cacheHits++;
        return {
          samples: cached.samples,
          cacheHit: true,
          updatedAtUtc: cached.updatedAtUtc || (/* @__PURE__ */ new Date()).toISOString(),
          resolution: cached.resolution || { query: cleanName, id: null, name: null }
        };
      }
    }
    return runDeduplicated(cacheKey, async () => {
      const updatedAtUtc = (/* @__PURE__ */ new Date()).toISOString();
      const searchRes = await safeFetchJson(`${status.baseUrl}/teams?search=${encodeURIComponent(cleanName)}`);
      if (!searchRes.data) {
        const resEntry2 = {
          query: cleanName,
          id: null,
          name: null,
          reasonCode: searchRes.errorCode || "NETWORK_ERROR",
          reason: searchRes.errorMessage || "\xC9chec de recherche de l\u2019\xE9quipe sur API-Football v3."
        };
        setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry2 }, searchRes.transient ? CORNERS_ERR_CACHE_TTL_MS : CORNERS_NEG_CACHE_TTL_MS);
        return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry2 };
      }
      const picked = pickBestApiFootballTeam(searchRes.data?.response, cleanName);
      if (!picked) {
        const resEntry2 = {
          query: cleanName,
          id: null,
          name: null,
          reasonCode: "TEAM_NOT_FOUND",
          reason: `\xC9quipe \xAB ${cleanName} \xBB introuvable dans API-Football v3.`
        };
        setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry2 }, CORNERS_NEG_CACHE_TTL_MS);
        return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry2 };
      }
      const fixturesRes = await safeFetchJson(`${status.baseUrl}/fixtures?team=${picked.id}&status=FT&last=10`);
      if (!fixturesRes.data) {
        const resEntry2 = {
          query: cleanName,
          id: picked.id,
          name: picked.name,
          reasonCode: fixturesRes.errorCode || "NETWORK_ERROR",
          reason: fixturesRes.errorMessage || "Impossible de r\xE9cup\xE9rer les 5 \xE0 10 derniers matchs termin\xE9s."
        };
        setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry2 }, fixturesRes.transient ? CORNERS_ERR_CACHE_TTL_MS : CORNERS_NEG_CACHE_TTL_MS);
        return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry2 };
      }
      const fixtures = Array.isArray(fixturesRes.data?.response) ? fixturesRes.data.response : [];
      if (fixtures.length === 0) {
        const resEntry2 = {
          query: cleanName,
          id: picked.id,
          name: picked.name,
          fixturesChecked: 0,
          fixturesWithCorners: 0,
          reasonCode: "NO_FINISHED_FIXTURES",
          reason: `Aucun match termin\xE9 retourn\xE9 par API-Football v3 pour ${picked.name}.`
        };
        setCached(cacheKey, { samples: [], updatedAtUtc, resolution: resEntry2 }, CORNERS_NEG_CACHE_TTL_MS);
        return { samples: [], cacheHit: false, updatedAtUtc, resolution: resEntry2 };
      }
      const seen = /* @__PURE__ */ new Set();
      const samples = [];
      let statsErrCode = null;
      let statsErrMsg = null;
      let fixturesChecked = 0;
      for (const fx of fixtures) {
        const fxId = fx?.fixture?.id;
        if (!Number.isInteger(fxId) || seen.has(fxId)) continue;
        seen.add(fxId);
        fixturesChecked++;
        const statsRes = await safeFetchJson(`${status.baseUrl}/fixtures/statistics?fixture=${fxId}`);
        if (!statsRes.data) {
          statsErrCode = statsRes.errorCode;
          statsErrMsg = statsRes.errorMessage;
          if (statsRes.errorCode === "QUOTA_EXCEEDED" || statsRes.errorCode === "INVALID_API_KEY" || statsRes.errorCode === "ACCOUNT_SUSPENDED") break;
          continue;
        }
        const rows = Array.isArray(statsRes.data?.response) ? statsRes.data.response : [];
        if (rows.length < 2) continue;
        const ownRow = rows.find((r) => r?.team?.id === picked.id);
        const oppRow = rows.find((r) => r?.team?.id !== picked.id);
        const readStatByNames = (row, names) => {
          if (!Array.isArray(row?.statistics)) return null;
          const entry = row.statistics.find(
            (st) => names.includes(String(st?.type || "").trim().toLowerCase())
          );
          return parseStrictCornerCount(entry?.value);
        };
        const cFor = readStatByNames(ownRow, ["corner kicks"]);
        const cAgainst = readStatByNames(oppRow, ["corner kicks"]);
        const shFor = readStatByNames(ownRow, ["total shots"]);
        const shAgainst = readStatByNames(oppRow, ["total shots"]);
        const sotFor = readStatByNames(ownRow, ["shots on goal", "shots on target"]);
        const sotAgainst = readStatByNames(oppRow, ["shots on goal", "shots on target"]);
        const ycFor = readStatByNames(ownRow, ["yellow cards"]);
        const ycAgainst = readStatByNames(oppRow, ["yellow cards"]);
        const fxHomeId = fx?.teams?.home?.id;
        const fxAwayId = fx?.teams?.away?.id;
        const isHome = Number.isInteger(fxHomeId) && Number.isInteger(fxAwayId) ? fxHomeId === picked.id : void 0;
        if (cFor !== null) {
          samples.push({
            fixtureId: fxId,
            cornersFor: cFor,
            ...cAgainst !== null ? { cornersAgainst: cAgainst } : {},
            ...isHome !== void 0 ? { isHome } : {},
            ...shFor !== null ? { shotsFor: shFor } : {},
            ...shAgainst !== null ? { shotsAgainst: shAgainst } : {},
            ...sotFor !== null ? { shotsOnTargetFor: sotFor } : {},
            ...sotAgainst !== null ? { shotsOnTargetAgainst: sotAgainst } : {},
            ...ycFor !== null ? { yellowCardsFor: ycFor } : {},
            ...ycAgainst !== null ? { yellowCardsAgainst: ycAgainst } : {}
          });
        }
        if (samples.length >= 10) break;
      }
      const reasonCode = samples.length >= 3 ? null : statsErrCode || "CORNERS_NOT_PROVIDED";
      const reason = samples.length >= 3 ? null : statsErrMsg || `La comp\xE9tition/API ne fournit pas assez de statistiques de corners pour ${picked.name} (${samples.length}/${fixturesChecked} matchs avec corners).`;
      const resEntry = {
        query: cleanName,
        id: picked.id,
        name: picked.name,
        fixturesChecked,
        fixturesWithCorners: samples.length,
        reasonCode,
        reason
      };
      const ttl = samples.length >= 3 ? CORNERS_CACHE_TTL_MS : statsErrCode ? CORNERS_ERR_CACHE_TTL_MS : CORNERS_NEG_CACHE_TTL_MS;
      setCached(cacheKey, { samples, updatedAtUtc, resolution: resEntry }, ttl);
      return { samples, cacheHit: false, updatedAtUtc, resolution: resEntry };
    });
  };
  try {
    const [homeRes, awayRes] = await Promise.all([
      fetchTeamCornersCached(homeTeamName),
      fetchTeamCornersCached(awayTeamName)
    ]);
    const reasonCode = homeRes.samples.length < 3 ? homeRes.resolution.reasonCode || "INSUFFICIENT_CORNERS_DATA" : awayRes.samples.length < 3 ? awayRes.resolution.reasonCode || "INSUFFICIENT_CORNERS_DATA" : null;
    const reasons = [];
    if (homeRes.samples.length < 3 && homeRes.resolution.reason) reasons.push(homeRes.resolution.reason);
    if (awayRes.samples.length < 3 && awayRes.resolution.reason) reasons.push(awayRes.resolution.reason);
    return {
      home: homeRes.samples,
      away: awayRes.samples,
      sourceName: "API-Football v3 (donn\xE9es r\xE9elles)",
      cacheHit: homeRes.cacheHit && awayRes.cacheHit,
      updatedAtUtc: homeRes.updatedAtUtc >= awayRes.updatedAtUtc ? homeRes.updatedAtUtc : awayRes.updatedAtUtc,
      reasonCode,
      unavailableReason: reasons.length > 0 ? reasons.join(" | ") : null,
      teamResolution: {
        home: homeRes.resolution,
        away: awayRes.resolution
      }
    };
  } catch (err) {
    return {
      home: [],
      away: [],
      sourceName: "API-Football v3 (donn\xE9es r\xE9elles)",
      cacheHit: false,
      updatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
      reasonCode: "NETWORK_ERROR",
      unavailableReason: err?.message || "Erreur inattendue lors de la r\xE9cup\xE9ration des corners API-Football v3."
    };
  }
}
async function diagnoseCornersProvider(options) {
  const providerMeta = getCornersProviderStatus();
  const checkedAtUtc = (/* @__PURE__ */ new Date()).toISOString();
  if (!providerMeta.configured) {
    return {
      status: "OK",
      success: true,
      connected: false,
      configured: false,
      statusLabel: "DONN\xC9ES INDISPONIBLES",
      errorCode: "API_KEY_MISSING",
      provider: null,
      recommendedSource: providerMeta.recommendedSource,
      envVarName: "API_FOOTBALL_KEY",
      primarySource: providerMeta.primarySource,
      cacheTtlMinutes: providerMeta.cacheTtlMinutes,
      cacheStats: providerMeta.cacheStats,
      checkedAtUtc,
      message: "API_FOOTBALL_KEY absente sur le serveur Render. Aucune requ\xEAte envoy\xE9e \xE0 API-Football v3 et aucune donn\xE9e de corners invent\xE9e."
    };
  }
  const apiKey = String(process.env.API_FOOTBALL_KEY || "").trim();
  let upstreamStatus = null;
  let connected = false;
  let statusError = null;
  let statusErrorCode = null;
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), 7e3);
  try {
    const resp = await fetch(`${providerMeta.baseUrl}/status`, {
      headers: { "x-apisports-key": apiKey },
      signal: ctrl.signal
    });
    const json = await resp.json().catch(() => null);
    const apiErrText = parseApiFootballErrors(json?.errors);
    if (resp.ok && json && !apiErrText) {
      const current = typeof json?.response?.requests?.current === "number" ? json.response.requests.current : null;
      const limitDay = typeof json?.response?.requests?.limit_day === "number" ? json.response.requests.limit_day : null;
      const remaining = current !== null && limitDay !== null ? Math.max(0, limitDay - current) : null;
      const quotaExhausted = remaining !== null && remaining <= 0;
      cornersRuntimeStats.quotaCurrent = current;
      cornersRuntimeStats.quotaLimitDay = limitDay;
      cornersRuntimeStats.quotaExhausted = quotaExhausted;
      connected = !quotaExhausted;
      if (quotaExhausted) {
        statusErrorCode = "QUOTA_EXCEEDED";
        statusError = `Quota journalier API-Football v3 \xE9puis\xE9 (${current}/${limitDay}).`;
      }
      upstreamStatus = {
        httpStatus: resp.status,
        plan: json?.response?.subscription?.plan || null,
        active: json?.response?.subscription?.active ?? null,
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
      upstreamStatus = {
        httpStatus: resp.status,
        ...apiErrText ? { errors: json?.errors } : {}
      };
    }
  } catch (err) {
    statusErrorCode = "NETWORK_ERROR";
    statusError = err?.name === "AbortError" ? "Timeout 7s vers API-Football v3 (/status)." : err?.message || "NETWORK_ERROR";
  } finally {
    clearTimeout(timer);
  }
  let sampleCheck = null;
  const home = String(options?.home || "").trim();
  const away = String(options?.away || "").trim();
  if (home.length >= 2 && away.length >= 2) {
    const fetched = await fetchExternalCornersSamples(home, away, { bypassCache: options?.bypassCache });
    if (fetched) {
      const analysis = computeCornersAnalysis(fetched.home, fetched.away, fetched.sourceName, {
        cacheHit: fetched.cacheHit,
        updatedAtUtc: fetched.updatedAtUtc,
        unavailableReason: fetched.unavailableReason,
        reasonCode: fetched.reasonCode,
        teamResolution: fetched.teamResolution
      });
      sampleCheck = {
        homeTeam: home,
        awayTeam: away,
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
  return {
    status: "OK",
    success: true,
    connected,
    configured: true,
    provider: "API-Football v3",
    envVarName: "API_FOOTBALL_KEY",
    primarySource: providerMeta.primarySource,
    cacheTtlMinutes: providerMeta.cacheTtlMinutes,
    cacheStats: getCornersProviderStatus().cacheStats,
    upstreamStatus,
    ...statusErrorCode ? { errorCode: statusErrorCode } : {},
    ...statusError ? { error: statusError } : {},
    ...sampleCheck ? { sampleCheck } : {},
    checkedAtUtc,
    message: connected ? "Connexion API-Football v3 v\xE9rifi\xE9e c\xF4t\xE9 serveur." : `Connexion API-Football v3 non confirm\xE9e (${statusError || "erreur API"}).`
  };
}
function computeCornersAnalysis(homeCornerSamples, awayCornerSamples, sourceName = "football-data.org API V4", meta) {
  const providerMeta = getCornersProviderStatus();
  const updatedAtUtc = meta?.updatedAtUtc || (/* @__PURE__ */ new Date()).toISOString();
  const dedupeAndValidate = (arr) => {
    const seenIds = /* @__PURE__ */ new Set();
    const out = [];
    for (const s of arr || []) {
      if (!s || !Number.isInteger(s.cornersFor) || s.cornersFor < 0) continue;
      if (s.cornersAgainst !== void 0 && (!Number.isInteger(s.cornersAgainst) || s.cornersAgainst < 0)) continue;
      if (typeof s.fixtureId === "number" && Number.isInteger(s.fixtureId)) {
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
  const firstHalfCornersPayload = {
    available: false,
    statusLabel: "Donn\xE9es insuffisantes",
    expectedTotal: null,
    note: "Donn\xE9es insuffisantes : API-Football v3 ne fournit pas de ventilation officielle garantie des corners en 1\xE8re mi-temps (jamais calcul\xE9 en divisant les corners finaux par 2)."
  };
  if (validHome.length < 3 || validAway.length < 3) {
    const resolvedReasonCode = meta?.reasonCode || (providerMeta.configured ? "INSUFFICIENT_CORNERS_DATA" : "API_KEY_MISSING");
    const fallbackReason = providerMeta.configured ? `Donn\xE9es indisponibles : historique r\xE9el de corners insuffisant (${validHome.length}/5 Dom, ${validAway.length}/5 Ext). Aucune statistique invent\xE9e.` : "Donn\xE9es indisponibles : football-data.org API V4 ne fournit pas les statistiques historiques de corners (aucune donn\xE9e invent\xE9e). Int\xE9gration pr\xEAte c\xF4t\xE9 serveur via API-Football v3 (API_FOOTBALL_KEY).";
    const unavailableReliabilityExplanation = resolvedReasonCode === "API_KEY_MISSING" ? "Confiance indisponible : la cl\xE9 serveur API_FOOTBALL_KEY n\u2019est pas configur\xE9e pour r\xE9cup\xE9rer les statistiques r\xE9elles de corners." : resolvedReasonCode === "ACCOUNT_SUSPENDED" ? "Confiance indisponible : le compte API-Football v3 est actuellement suspendu (reactivez-le sur dashboard.api-football.com puis mettez \xE0 jour API_FOOTBALL_KEY sur Render)." : resolvedReasonCode === "QUOTA_EXCEEDED" ? "Confiance indisponible : le quota API-Football v3 est temporairement \xE9puis\xE9." : resolvedReasonCode === "INVALID_API_KEY" ? "Confiance indisponible : la cl\xE9 serveur API-Football v3 a \xE9t\xE9 refus\xE9e." : `Confiance indisponible : minimum 3 matchs termin\xE9s avec corners requis par \xE9quipe (${validHome.length}/5 Dom, ${validAway.length}/5 Ext actuellement).`;
    return {
      available: false,
      insufficientData: true,
      status: "UNAVAILABLE",
      statusLabel: "DONN\xC9ES INDISPONIBLES",
      source: sourceName,
      providerConfigured: providerMeta.configured,
      recommendedSource: providerMeta.recommendedSource,
      envVarName: providerMeta.envVarName,
      reliability: "Indisponible",
      reliabilityExplanation: unavailableReliabilityExplanation,
      dataDistinction: {
        official: "Aucune statistique officielle de corners disponible pour cette affiche.",
        estimated: "Aucune estimation calcul\xE9e (z\xE9ro donn\xE9e invent\xE9e)."
      },
      firstHalfCorners: firstHalfCornersPayload,
      sampleHome: validHome.length,
      sampleAway: validAway.length,
      updatedAtUtc,
      ...meta?.cacheHit !== void 0 ? { cacheHit: meta.cacheHit } : {},
      reasonCode: resolvedReasonCode,
      teamResolution: meta?.teamResolution || null,
      teamAverages: null,
      expectedCorners: null,
      overUnderLines: [],
      requestedMarkets: [],
      mostCorners: null,
      extraStats: null,
      note: meta?.unavailableReason ? `Donn\xE9es indisponibles : ${meta.unavailableReason}` : fallbackReason,
      disclaimer: "Estimations statistiques uniquement \u2014 jamais une garantie. Aucun calcul de corners n\u2019est g\xE9n\xE9r\xE9 sans historique r\xE9el v\xE9rifi\xE9."
    };
  }
  const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
  const computeVenueStats = (samples) => {
    const forAll = samples.map((s) => s.cornersFor);
    const agAll = samples.filter((s) => typeof s.cornersAgainst === "number").map((s) => s.cornersAgainst);
    const homeSamples = samples.filter((s) => s.isHome === true);
    const awaySamples = samples.filter((s) => s.isHome === false);
    const homeAg = homeSamples.filter((s) => typeof s.cornersAgainst === "number").map((s) => s.cornersAgainst);
    const awayAg = awaySamples.filter((s) => typeof s.cornersAgainst === "number").map((s) => s.cornersAgainst);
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
  const hForAvg = avg(validHome.map((s) => s.cornersFor));
  const aForAvg = avg(validAway.map((s) => s.cornersFor));
  const hAgainstArr = validHome.filter((s) => typeof s.cornersAgainst === "number").map((s) => s.cornersAgainst);
  const aAgainstArr = validAway.filter((s) => typeof s.cornersAgainst === "number").map((s) => s.cornersAgainst);
  const lambdaHome = hAgainstArr.length >= 3 && aAgainstArr.length >= 3 ? (hForAvg + avg(aAgainstArr)) / 2 : hForAvg;
  const lambdaAway = hAgainstArr.length >= 3 && aAgainstArr.length >= 3 ? (aForAvg + avg(hAgainstArr)) / 2 : aForAvg;
  const lambdaTotal = lambdaHome + lambdaAway;
  const overUnderLines = cornerLines.map((line) => {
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
  const findLine = (line) => overUnderLines.find((l) => l.line === line);
  const requestedMarkets = [
    { key: "over_6_5", label: "Plus de 6.5 corners", line: 6.5, side: "OVER", probabilityPct: findLine(6.5).overPct },
    { key: "under_6_5", label: "Moins de 6.5 corners", line: 6.5, side: "UNDER", probabilityPct: findLine(6.5).underPct },
    { key: "over_7_5", label: "Plus de 7.5 corners", line: 7.5, side: "OVER", probabilityPct: findLine(7.5).overPct },
    { key: "under_7_5", label: "Moins de 7.5 corners", line: 7.5, side: "UNDER", probabilityPct: findLine(7.5).underPct },
    { key: "over_8_5", label: "Plus de 8.5 corners", line: 8.5, side: "OVER", probabilityPct: findLine(8.5).overPct },
    { key: "under_8_5", label: "Moins de 8.5 corners", line: 8.5, side: "UNDER", probabilityPct: findLine(8.5).underPct },
    { key: "over_9_5", label: "Plus de 9.5 corners", line: 9.5, side: "OVER", probabilityPct: findLine(9.5).overPct },
    { key: "under_9_5", label: "Moins de 9.5 corners", line: 9.5, side: "UNDER", probabilityPct: findLine(9.5).underPct },
    { key: "over_10_5", label: "Plus de 10.5 corners", line: 10.5, side: "OVER", probabilityPct: findLine(10.5).overPct },
    { key: "under_10_5", label: "Moins de 10.5 corners", line: 10.5, side: "UNDER", probabilityPct: findLine(10.5).underPct },
    { key: "over_11_5", label: "Plus de 11.5 corners", line: 11.5, side: "OVER", probabilityPct: findLine(11.5).overPct },
    { key: "under_11_5", label: "Moins de 11.5 corners", line: 11.5, side: "UNDER", probabilityPct: findLine(11.5).underPct }
  ];
  const minSample = Math.min(validHome.length, validAway.length);
  const reliability = minSample >= 5 ? "\xC9lev\xE9e" : minSample >= 4 ? "Mod\xE9r\xE9e" : "Limit\xE9e";
  const reliabilityExplanation = reliability === "\xC9lev\xE9e" ? `\xC9chantillon complet : ${validHome.length}/5 matchs Dom et ${validAway.length}/5 matchs Ext v\xE9rifi\xE9s avec corners officiels. Moyennes exploitables (estimation statistique, jamais une garantie).` : reliability === "Mod\xE9r\xE9e" ? `\xC9chantillon partiel : ${validHome.length}/5 matchs Dom et ${validAway.length}/5 matchs Ext v\xE9rifi\xE9s. Tendance coh\xE9rente mais sensible \xE0 un match atypique.` : `\xC9chantillon r\xE9duit : ${validHome.length}/5 matchs Dom et ${validAway.length}/5 matchs Ext v\xE9rifi\xE9s. Prudence recommand\xE9e, dispersion statistique plus \xE9lev\xE9e.`;
  const computeMostOutcome = (lamH, lamA, maxK = 35) => {
    const safeH = Math.max(0, lamH);
    const safeA = Math.max(0, lamA);
    const pmfH = [];
    const pmfA = [];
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
    const homeWinPct = Number((win1 / norm * 100).toFixed(1));
    const drawPct = Number((draw / norm * 100).toFixed(1));
    const awayWinPct = Number((100 - homeWinPct - drawPct).toFixed(1));
    return {
      homeWinPct,
      drawPct,
      awayWinPct,
      sumCheckPct: Number((homeWinPct + drawPct + awayWinPct).toFixed(1))
    };
  };
  const buildSecondaryPoisson = (key, label, forField, againstField, lines, maxK) => {
    const hFor = validHome.map((s) => s[forField]).filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
    const aFor = validAway.map((s) => s[forField]).filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
    if (hFor.length < 3 || aFor.length < 3) return null;
    const hAg = validHome.map((s) => s[againstField]).filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
    const aAg = validAway.map((s) => s[againstField]).filter((v) => typeof v === "number" && Number.isFinite(v) && v >= 0);
    const hForAvg2 = avg(hFor);
    const aForAvg2 = avg(aFor);
    const lamH = hAg.length >= 3 && aAg.length >= 3 ? (hForAvg2 + avg(aAg)) / 2 : hForAvg2;
    const lamA = hAg.length >= 3 && aAg.length >= 3 ? (aForAvg2 + avg(hAg)) / 2 : aForAvg2;
    const lamTot = lamH + lamA;
    const ouLines = lines.map((line) => {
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
        home: { avgFor: Number(hForAvg2.toFixed(2)), avgAgainst: hAg.length > 0 ? Number(avg(hAg).toFixed(2)) : null, matchesCount: hFor.length },
        away: { avgFor: Number(aForAvg2.toFixed(2)), avgAgainst: aAg.length > 0 ? Number(avg(aAg).toFixed(2)) : null, matchesCount: aFor.length }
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
  const shotsStat = buildSecondaryPoisson("shots", "Tirs", "shotsFor", "shotsAgainst", [19.5, 22.5, 24.5, 26.5, 28.5], 45);
  const sotStat = buildSecondaryPoisson("shotsOnTarget", "Tirs cadr\xE9s", "shotsOnTargetFor", "shotsOnTargetAgainst", [6.5, 7.5, 8.5, 9.5, 10.5], 30);
  const ycStat = buildSecondaryPoisson("yellowCards", "Cartons jaunes", "yellowCardsFor", "yellowCardsAgainst", [2.5, 3.5, 4.5, 5.5], 20);
  const extraStats = shotsStat || sotStat || ycStat ? { shots: shotsStat, shotsOnTarget: sotStat, yellowCards: ycStat } : null;
  return {
    available: true,
    insufficientData: false,
    status: "OK",
    statusLabel: `Disponible (${reliability})`,
    source: sourceName,
    providerConfigured: providerMeta.configured,
    recommendedSource: providerMeta.recommendedSource,
    envVarName: providerMeta.envVarName,
    reliability,
    reliabilityExplanation,
    dataDistinction: {
      official: `Moyennes obtenues/conc\xE9d\xE9es issues des ${validHome.length}M (Dom) et ${validAway.length}M (Ext) termin\xE9s v\xE9rifi\xE9s (${sourceName}).`,
      estimated: "Total de corners attendu, 1/X/2 plus de corners et probabilit\xE9s Plus/Moins (6.5 \xE0 11.5) issus d\u2019une estimation Poisson ind\xE9pendante."
    },
    firstHalfCorners: firstHalfCornersPayload,
    sampleHome: validHome.length,
    sampleAway: validAway.length,
    updatedAtUtc,
    ...meta?.cacheHit !== void 0 ? { cacheHit: meta.cacheHit } : {},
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
    note: `Mod\xE8le Poisson corners calcul\xE9 uniquement sur ${validHome.length}M domicile / ${validAway.length}M ext\xE9rieur avec statistiques r\xE9elles v\xE9rifi\xE9es.`,
    disclaimer: "Estimations statistiques ind\xE9pendantes (jamais une garantie). Ne remplace pas la lecture tactique ni les compositions officielles."
  };
}
function computeDataConfidenceIndex(homeStats, awayStats, hasRealHT, hasValidTeamIds) {
  const ftAvail = homeStats.matchesCount >= 2 && awayStats.matchesCount >= 2 ? 15 : 0;
  const idsAvail = hasValidTeamIds ? 5 : 0;
  const venueAvail = (homeStats.homeMatchesCount >= 1 ? 2.5 : 0) + (awayStats.awayMatchesCount >= 1 ? 2.5 : 0);
  const htAvail = hasRealHT ? 5 : Math.min(5, (homeStats.halfTimeMatchesCount + awayStats.halfTimeMatchesCount) / 10 * 5);
  const dataAvailability = Math.round(Math.min(30, ftAvail + idsAvail + venueAvail + htAvail));
  const sampleCompleteness = (homeStats.matchesCount + awayStats.matchesCount) / 10 * 26;
  const venueBalanceBonus = (homeStats.homeMatchesCount >= 2 ? 2 : 0) + (awayStats.awayMatchesCount >= 2 ? 2 : 0);
  const historyQuality = Math.round(Math.min(30, sampleCompleteness + venueBalanceBonus));
  const avgStdDev = ((homeStats.totalGoalsStdDev ?? 2) + (awayStats.totalGoalsStdDev ?? 2)) / 2;
  const dispersionScore = Math.max(0, Math.min(12, 12 - Math.max(0, avgStdDev - 1.2) * 3.5));
  const hDiff = homeStats.homeAvgGoalsFor !== null ? Math.abs(homeStats.homeAvgGoalsFor - homeStats.avgGoalsForRaw) : 1;
  const aDiff = awayStats.awayAvgGoalsFor !== null ? Math.abs(awayStats.awayAvgGoalsFor - awayStats.avgGoalsForRaw) : 1;
  const venueConsistencyScore = Math.max(0, Math.min(8, 8 - (hDiff + aDiff) / 2 * 2.5));
  const statisticalConsistency = Math.round(Math.min(20, dispersionScore + venueConsistencyScore));
  const ageCandidates = [homeStats.dataAgeDays, awayStats.dataAgeDays].filter((v) => v !== null);
  const maxAgeDays = ageCandidates.length > 0 ? Math.max(...ageCandidates) : 999;
  const dataFreshness = maxAgeDays <= 7 ? 20 : maxAgeDays <= 14 ? 16 : maxAgeDays <= 30 ? 11 : maxAgeDays <= 60 ? 6 : maxAgeDays <= 120 ? 3 : 1;
  const total = Math.max(0, Math.min(100, dataAvailability + historyQuality + statisticalConsistency + dataFreshness));
  const label = total >= 80 ? "Donn\xE9es tr\xE8s fiables" : total >= 60 ? "Donn\xE9es fiables" : total >= 40 ? "Donn\xE9es partielles" : "Donn\xE9es limit\xE9es";
  return {
    score: total,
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
    formula: "Disponibilit\xE9 (30) + Qualit\xE9 5M (30) + Coh\xE9rence (20) + Fra\xEEcheur (20) = Indice qualit\xE9 donn\xE9es /100 (jamais une probabilit\xE9 de victoire)."
  };
}
function generateStatisticalAnalysis(match, finishedHistory = []) {
  const homeName = match.homeTeam?.name || "\xC9quipe Domicile";
  const awayName = match.awayTeam?.name || "\xC9quipe Ext\xE9rieur";
  const homeShort = match.homeTeam?.shortName || homeName;
  const awayShort = match.awayTeam?.shortName || awayName;
  const updatedAtUtc = (/* @__PURE__ */ new Date()).toISOString();
  const homeStats = computeTeamLast5Stats(match.homeTeam?.id, homeName, finishedHistory);
  const awayStats = computeTeamLast5Stats(match.awayTeam?.id, awayName, finishedHistory);
  const hasEnoughData = homeStats.matchesCount >= 2 && awayStats.matchesCount >= 2;
  const hasComplete5History = homeStats.matchesCount === 5 && awayStats.matchesCount === 5;
  const hasValidTeamIds = Boolean(
    match.homeTeam?.id && Number(match.homeTeam.id) > 0 && match.awayTeam?.id && Number(match.awayTeam.id) > 0
  );
  if (!hasEnoughData) {
    return {
      matchId: match.id,
      matchName: `${homeName} vs ${awayName}`,
      competition: match.competition?.name || "Comp\xE9tition Officielle",
      utcDate: match.utcDate,
      source: "football-data.org V4",
      updatedAtUtc,
      model: "Poisson (football-data.org V4)",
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
        prediction: "Donn\xE9es insuffisantes",
        expectedGoalsTotal: null,
        teamAverages: null,
        doubleChance: null,
        goalInFirstHalf: null,
        teamAnalysis: null,
        recentStats: null,
        probabilities: null,
        exactScores: [],
        sourceNote: "Donn\xE9es insuffisantes : les scores officiels de premi\xE8re mi-temps (score.halfTime) sont indisponibles. Aucune statistique fabriqu\xE9e \xE0 partir des scores finaux."
      },
      reason: `Donn\xE9es insuffisantes pour cette analyse (${homeStats.matchesCount}/5 match(s) termin\xE9(s) pour ${homeName}, ${awayStats.matchesCount}/5 pour ${awayName}). Aucune statistique ni pronostic invent\xE9.`,
      cornersData: computeCornersAnalysis([], [], "football-data.org API V4"),
      confidence: {
        percentage: null,
        isProbability: false,
        label: "Donn\xE9es insuffisantes",
        motto: "LA CONFIANCE RESTE",
        disclaimer: "Donn\xE9es insuffisantes pour cette analyse : aucun pronostic ni indice g\xE9n\xE9r\xE9."
      }
    };
  }
  const expectedBaseHome = (homeStats.avgGoalsForRaw + awayStats.avgGoalsAgainstRaw) / 2;
  const expectedBaseAway = (awayStats.avgGoalsForRaw + homeStats.avgGoalsAgainstRaw) / 2;
  const lambdaHomeRaw = Math.min(4.5, Math.max(0.15, expectedBaseHome * 1.06));
  const lambdaAwayRaw = Math.min(4.5, Math.max(0.15, expectedBaseAway * 0.94));
  const poisson = computePoissonDistribution(lambdaHomeRaw, lambdaAwayRaw);
  const hasRealHT = homeStats.halfTimeMatchesCount >= 2 && awayStats.halfTimeMatchesCount >= 2;
  let lambdaHTHome = null;
  let lambdaHTAway = null;
  let halfTimePredictionPayload;
  if (hasRealHT) {
    const hHtForAvg = homeStats.halfTimeGoalsFor / homeStats.halfTimeMatchesCount;
    const hHtAgAvg = homeStats.halfTimeGoalsAgainst / homeStats.halfTimeMatchesCount;
    const aHtForAvg = awayStats.halfTimeGoalsFor / awayStats.halfTimeMatchesCount;
    const aHtAgAvg = awayStats.halfTimeGoalsAgainst / awayStats.halfTimeMatchesCount;
    const lambdaHTHomeRaw = Math.min(2.5, Math.max(0.1, (hHtForAvg + aHtAgAvg) / 2));
    const lambdaHTAwayRaw = Math.min(2.5, Math.max(0.1, (aHtForAvg + hHtAgAvg) / 2));
    lambdaHTHome = Number(lambdaHTHomeRaw.toFixed(4));
    lambdaHTAway = Number(lambdaHTAwayRaw.toFixed(4));
    const htPoisson = computePoissonDistribution(lambdaHTHomeRaw, lambdaHTAwayRaw);
    const htUnder05Pct = Number((100 - htPoisson.over0_5Pct).toFixed(1));
    const htUnder15Pct = Number((100 - htPoisson.over1_5Pct).toFixed(1));
    const buildHtTeamProfile = (teamName, matchesCount, avgForRaw, avgAgRaw) => {
      const avgGoalsFor = Number(avgForRaw.toFixed(2));
      const avgGoalsAgainst = Number(avgAgRaw.toFixed(2));
      const probToScorePct = Number(((1 - Math.exp(-Math.max(0, avgForRaw))) * 100).toFixed(1));
      const cleanSheetPct = Number((Math.exp(-Math.max(0, avgAgRaw)) * 100).toFixed(1));
      const summary = avgForRaw >= 0.85 ? `Entame offensive : marque ~${probToScorePct}% des 1\xE8res MT` : avgAgRaw <= 0.45 ? `Entame solide : clean sheet estim\xE9 ~${cleanSheetPct}%` : `Entame \xE9quilibr\xE9e : BP ${avgGoalsFor} / BC ${avgGoalsAgainst} en 1\xE8re MT`;
      return { teamName, matchesCount, avgGoalsFor, avgGoalsAgainst, probToScorePct, cleanSheetPct, summary };
    };
    let halfTimePick = `Moins de 1,5 but 1\xE8re MT (${htUnder15Pct}%)`;
    if (htPoisson.over0_5Pct >= 70) {
      halfTimePick = `Plus de 0,5 but 1\xE8re MT (${htPoisson.over0_5Pct}%)`;
    } else if (htPoisson.p1X >= 75 && htPoisson.p1Raw >= htPoisson.p2Raw) {
      halfTimePick = `${homeShort} ou Nul 1\xE8re MT (${htPoisson.p1X}%)`;
    } else if (htPoisson.pX2 >= 75 && htPoisson.p2Raw > htPoisson.p1Raw) {
      halfTimePick = `Nul ou ${awayShort} 1\xE8re MT (${htPoisson.pX2}%)`;
    }
    const htExactScores = htPoisson.top3Scores.map((s, idx) => ({
      score: `${s.home} - ${s.away}`,
      probability: `${(s.prob * 100).toFixed(2)}%`,
      rawProbability: Number((s.prob * 100).toFixed(4)),
      label: `Score 1\xE8re MT #${idx + 1}`
    }));
    halfTimePredictionPayload = {
      available: true,
      prediction: halfTimePick,
      expectedGoalsTotal: htPoisson.expectedTotalGoals,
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
          label: `1X (${homeShort} ou Nul 1\xE8re MT)`,
          estimatedProbability: `${htPoisson.p1X}%`,
          probabilityPct: htPoisson.p1X
        },
        choiceX2: {
          label: `X2 (Nul ou ${awayShort} 1\xE8re MT)`,
          estimatedProbability: `${htPoisson.pX2}%`,
          probabilityPct: htPoisson.pX2
        },
        choice12: {
          label: `12 (${homeShort} ou ${awayShort} 1\xE8re MT)`,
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
        home: buildHtTeamProfile(homeName, homeStats.halfTimeMatchesCount, hHtForAvg, hHtAgAvg),
        away: buildHtTeamProfile(awayName, awayStats.halfTimeMatchesCount, aHtForAvg, aHtAgAvg)
      },
      recentStats: {
        home: homeStats.recentHalfTimeMatches,
        away: awayStats.recentHalfTimeMatches
      },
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
      exactScores: htExactScores,
      sourceNote: `Calcul\xE9 uniquement sur les scores officiels de 1\xE8re mi-temps (score.halfTime football-data.org V4 : ${homeStats.halfTimeMatchesCount}M Dom / ${awayStats.halfTimeMatchesCount}M Ext) \u2014 jamais \xE0 partir des scores finaux.`
    };
  } else {
    halfTimePredictionPayload = {
      available: false,
      prediction: "Donn\xE9es insuffisantes",
      expectedGoalsTotal: null,
      teamAverages: null,
      doubleChance: null,
      goalInFirstHalf: null,
      teamAnalysis: null,
      recentStats: null,
      probabilities: null,
      exactScores: [],
      sourceNote: "Donn\xE9es insuffisantes : les scores officiels de premi\xE8re mi-temps (score.halfTime) sont indisponibles (< 2 matchs valides par \xE9quipe). Aucune statistique fabriqu\xE9e \xE0 partir des scores finaux."
    };
  }
  const homeAttack = Math.min(96, Math.max(35, Math.round(44 + homeStats.avgGoalsForRaw * 18)));
  const homeDefense = Math.min(96, Math.max(35, Math.round(92 - homeStats.avgGoalsAgainstRaw * 17)));
  const awayAttack = Math.min(96, Math.max(35, Math.round(44 + awayStats.avgGoalsForRaw * 18)));
  const awayDefense = Math.min(96, Math.max(35, Math.round(92 - awayStats.avgGoalsAgainstRaw * 17)));
  const exactScores = poisson.top3Scores.map((s, idx) => ({
    score: `${s.home} - ${s.away}`,
    probability: `${(s.prob * 100).toFixed(2)}%`,
    rawProbability: Number((s.prob * 100).toFixed(4)),
    label: idx === 0 ? "Score Poisson #1" : idx === 1 ? "Score Poisson #2" : "Score Poisson #3"
  }));
  const confidenceIndex = computeDataConfidenceIndex(homeStats, awayStats, hasRealHT, hasValidTeamIds);
  const dataCompletenessNote = hasComplete5History ? "Historique complet valid\xE9 : 5/5 derniers matchs termin\xE9s officiels par \xE9quipe." : `Historique partiel : ${homeStats.matchesCount}/5 matchs termin\xE9s (${homeShort}) et ${awayStats.matchesCount}/5 matchs termin\xE9s (${awayShort}). Aucun match invent\xE9.`;
  return {
    matchId: match.id,
    matchName: `${homeName} vs ${awayName}`,
    competition: match.competition?.name || "Comp\xE9tition Officielle",
    utcDate: match.utcDate,
    source: "football-data.org V4",
    updatedAtUtc,
    model: hasComplete5History ? "Mod\xE8le Statistique Poisson (5/5 derniers matchs termin\xE9s valid\xE9s)" : `Mod\xE8le Statistique Poisson (${homeStats.matchesCount}/5 + ${awayStats.matchesCount}/5 matchs termin\xE9s)`,
    insufficientData: false,
    hasComplete5History,
    dataCompletenessNote,
    sampleSizes: {
      homeFinishedMatches: homeStats.matchesCount,
      awayFinishedMatches: awayStats.matchesCount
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
      numericalTolerancePct: poisson.numericalTolerancePct
    },
    homeForm: homeStats,
    awayForm: awayStats,
    probabilities: {
      homeWin: `${poisson.p1}%`,
      draw: `${poisson.px}%`,
      awayWin: `${poisson.p2}%`,
      homeWinRaw: Number(poisson.p1Raw.toFixed(4)),
      drawRaw: Number(poisson.pxRaw.toFixed(4)),
      awayWinRaw: Number(poisson.p2Raw.toFixed(4)),
      totalCheckPct: poisson.probabilitySumCheck,
      rawTotalCheckPct: poisson.rawProbabilitySumCheck,
      numericalTolerancePct: poisson.numericalTolerancePct
    },
    doubleChance: {
      choice1X: {
        label: `1X (${homeShort} ou Nul)`,
        estimatedProbability: `${poisson.p1X}%`,
        status: poisson.p1X >= 70 ? "Conseill\xE9" : "Neutre"
      },
      choiceX2: {
        label: `X2 (Nul ou ${awayShort})`,
        estimatedProbability: `${poisson.pX2}%`,
        status: poisson.pX2 >= 70 ? "Conseill\xE9" : "Neutre"
      },
      choice12: {
        label: `12 (${homeShort} ou ${awayShort})`,
        estimatedProbability: `${poisson.p12}%`,
        status: poisson.p12 >= 74 ? "Conseill\xE9" : "Neutre"
      }
    },
    halfTimePrediction: halfTimePredictionPayload,
    tacticalRatings: {
      home: { attack: homeAttack, midfield: null, midfieldAvailable: false, defense: homeDefense },
      away: { attack: awayAttack, midfield: null, midfieldAvailable: false, defense: awayDefense },
      methodology: {
        attack: `clamp(round(44 + 18 \xD7 Moy_BP brute), 35, 96) \u2014 Dom: ${homeStats.matchesCount}M, Ext: ${awayStats.matchesCount}M`,
        defense: `clamp(round(92 - 17 \xD7 Moy_BC brute), 35, 96) \u2014 Dom: ${homeStats.matchesCount}M, Ext: ${awayStats.matchesCount}M`,
        midfield: "Donn\xE9es indisponibles : football-data.org V4 ne fournit ni possession, ni passes, ni duels, ni compositions."
      }
    },
    exactScoresEstimated: exactScores,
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
      expectedTotalGoalsRaw: poisson.expectedTotalGoalsRaw,
      mostLikelyGoalsRange: poisson.mostLikelyGoalsRange,
      mostLikelyGoalsRangePct: `${poisson.mostLikelyGoalsRangePct}%`,
      overUnderLines: poisson.overUnderLines,
      requestedMarkets: poisson.requestedGoalMarkets
    },
    cornersData: computeCornersAnalysis([], [], "football-data.org API V4"),
    confidence: {
      percentage: confidenceIndex.score,
      stars: `${(confidenceIndex.score / 20).toFixed(1)}/5`,
      isProbability: false,
      label: confidenceIndex.label,
      breakdown: confidenceIndex.breakdown,
      formula: confidenceIndex.formula,
      motto: "LA CONFIANCE RESTE",
      disclaimer: `Indice de qualit\xE9 des donn\xE9es (${confidenceIndex.score}/100 \u2014 ${confidenceIndex.label}), jamais une probabilit\xE9 de victoire. Mod\xE8le Poisson exact (grille ${poisson.maxGoalsUsed}\xD7${poisson.maxGoalsUsed}, masse ${poisson.probabilityMassCapturedPct}%, 1+N+2 = ${poisson.probabilitySumCheck}%).`
    }
  };
}
function classifyAnalysisReliability(analysis) {
  if (!analysis || analysis.insufficientData) {
    return {
      reliabilityTier: "INSUFFISANTE",
      reliabilityRank: 4,
      reliabilityLabel: "Donn\xE9es insuffisantes",
      reliabilityReason: analysis?.reason || "Moins de 2 matchs r\xE9els termin\xE9s par \xE9quipe."
    };
  }
  const hCount = Number(analysis?.sampleSizes?.homeFinishedMatches ?? analysis?.homeForm?.matchesCount ?? 0);
  const aCount = Number(analysis?.sampleSizes?.awayFinishedMatches ?? analysis?.awayForm?.matchesCount ?? 0);
  const complete5 = Boolean(analysis?.hasComplete5History || hCount >= 5 && aCount >= 5);
  const score = Number(analysis?.confidence?.percentage ?? 0);
  if (complete5 && score >= 75) {
    return {
      reliabilityTier: "HAUTE",
      reliabilityRank: 1,
      reliabilityLabel: "Fiabilit\xE9 haute",
      reliabilityReason: `5/5 matchs officiels par \xE9quipe \u2022 indice qualit\xE9 ${score}/100`
    };
  }
  if (complete5 || score >= 55) {
    return {
      reliabilityTier: "MODEREE",
      reliabilityRank: 2,
      reliabilityLabel: "Fiabilit\xE9 mod\xE9r\xE9e",
      reliabilityReason: `${hCount}/5 & ${aCount}/5 matchs officiels \u2022 indice qualit\xE9 ${score}/100`
    };
  }
  return {
    reliabilityTier: "LIMITEE",
    reliabilityRank: 3,
    reliabilityLabel: "Fiabilit\xE9 limit\xE9e",
    reliabilityReason: `Historique partiel (${hCount}/5 & ${aCount}/5) \u2022 indice qualit\xE9 ${score}/100`
  };
}
async function getBulkAnalyses(limit = 120, options = {}) {
  const bypassCache = isRefreshRequested(options);
  const safeLimit = Math.min(200, Math.max(1, Number(limit) || 120));
  const spanDays = Number.isFinite(Number(options.days)) && Number(options.days) >= 1 && Number(options.days) <= 30 ? Math.floor(Number(options.days)) : 10;
  const bulkCacheKey = `bulk_analyses_${safeLimit}_${spanDays}d`;
  if (!bypassCache) {
    const cachedBulk = getCached(bulkCacheKey, CACHE_TTL_MATCHES_MS);
    if (cachedBulk) {
      return { ...cachedBulk, rateLimit: getRateLimitSnapshot() };
    }
  }
  return runDeduplicated(bypassCache ? `${bulkCacheKey}:refresh` : bulkCacheKey, async () => {
    const upcomingResult = await getUpcomingMatches({ bypassCache, days: spanDays });
    if (upcomingResult.status === "ERROR") {
      if (upcomingResult.httpStatus === 429 || upcomingResult.error === "RATE_LIMIT_EXCEEDED") {
        const staleBulk = getStaleCached(bulkCacheKey);
        if (staleBulk) {
          return {
            ...staleBulk,
            rateLimited: true,
            retryAfterSeconds: upcomingResult.retryAfterSeconds,
            retryAt: upcomingResult.retryAt,
            rateLimit: getRateLimitSnapshot(),
            rateLimitNote: `Analyses r\xE9elles en cache servies temporairement (limite API atteinte, reprise dans ${upcomingResult.retryAfterSeconds || 60}s).`
          };
        }
      }
      return {
        status: "ERROR",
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
    if (historyResult.status === "ERROR") {
      if (historyResult.httpStatus === 429 || historyResult.error === "RATE_LIMIT_EXCEEDED") {
        const staleBulk = getStaleCached(bulkCacheKey);
        if (staleBulk) {
          return {
            ...staleBulk,
            rateLimited: true,
            retryAfterSeconds: historyResult.retryAfterSeconds,
            retryAt: historyResult.retryAt,
            rateLimit: getRateLimitSnapshot(),
            rateLimitNote: `Analyses r\xE9elles en cache servies temporairement (limite API atteinte, reprise dans ${historyResult.retryAfterSeconds || 60}s).`
          };
        }
      }
      return {
        status: "ERROR",
        success: false,
        httpStatus: historyResult.httpStatus || 503,
        error: historyResult.error || "HISTORY_FETCH_ERROR",
        retryAfterSeconds: historyResult.retryAfterSeconds,
        retryAt: historyResult.retryAt,
        message: historyResult.message || "Erreur lors de la r\xE9cup\xE9ration de l'historique r\xE9el football-data.org v4.",
        analyses: []
      };
    }
    const upcomingMatches = upcomingResult.matches || [];
    const combinedFinished = [];
    const seenIds = /* @__PURE__ */ new Set();
    const addFinished = (list) => {
      for (const m of list || []) {
        if (m && m.status === "FINISHED" && m.id && !seenIds.has(m.id)) {
          seenIds.add(m.id);
          combinedFinished.push(m);
        }
      }
    };
    addFinished(historyResult.matches || []);
    const compNeedCount = /* @__PURE__ */ new Map();
    for (const m of upcomingMatches.slice(0, safeLimit)) {
      const code = m.competition?.code;
      if (!code) continue;
      const hCheck = computeTeamLast5Stats(m.homeTeam?.id, m.homeTeam?.name, combinedFinished);
      const aCheck = computeTeamLast5Stats(m.awayTeam?.id, m.awayTeam?.name, combinedFinished);
      if (hCheck.matchesCount < 2 || aCheck.matchesCount < 2) {
        compNeedCount.set(code, (compNeedCount.get(code) || 0) + 1);
      }
    }
    const compCodesNeeded = Array.from(compNeedCount.entries()).sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([code]) => code);
    let liveCalls = 0;
    let rateLimitHit = false;
    let retryAfterSeconds;
    const compDiagnostics = [];
    for (const code of compCodesNeeded) {
      const isCached = !bypassCache && Boolean(getCached(`comp_finished_${code}`, CACHE_TTL_COMP_MS));
      const snapBeforeComp = getRateLimitSnapshot();
      if (!isCached && (liveCalls >= 2 || snapBeforeComp.requestsInCurrentMinute >= MAX_OUTBOUND_PER_WINDOW - 2)) {
        break;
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
      if (compRes.status === "OK") {
        addFinished(compRes.matches || []);
      } else if (compRes.error === "INVALID_API_KEY" || compRes.httpStatus === 401 || compRes.httpStatus === 403) {
        if (compRes.error === "INVALID_API_KEY" || compRes.httpStatus === 401) {
          return {
            status: "ERROR",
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
    const todayOuaga = formatOuagadougouDate(/* @__PURE__ */ new Date());
    const analyses = upcomingMatches.slice(0, safeLimit).map((m) => {
      const raw = generateStatisticalAnalysis(m, combinedFinished);
      const tier = classifyAnalysisReliability(raw);
      const dk = m?.ouagaDateKey || (m?.utcDate ? formatOuagadougouDate(new Date(m.utcDate)) : "");
      return {
        ...raw,
        ...tier,
        ouagaDateKey: dk,
        isTodayOuaga: dk === todayOuaga
      };
    }).sort((a, b) => {
      if (a.reliabilityRank !== b.reliabilityRank) return a.reliabilityRank - b.reliabilityRank;
      const aScore = Number(a?.confidence?.percentage ?? 0);
      const bScore = Number(b?.confidence?.percentage ?? 0);
      if (bScore !== aScore) return bScore - aScore;
      return new Date(a.utcDate || 0).getTime() - new Date(b.utcDate || 0).getTime();
    });
    if (rateLimitHit && analyses.every((a) => a.insufficientData)) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 429,
        error: "RATE_LIMIT_429",
        retryAfterSeconds: retryAfterSeconds || 60,
        message: `Limite API football-data.org (HTTP 429) atteinte. Patientez ${retryAfterSeconds || 60}s avant de r\xE9essayer.`,
        analyses: []
      };
    }
    const byReliability = { HAUTE: 0, MODEREE: 0, LIMITEE: 0, INSUFFISANTE: 0 };
    const compStatsMap = /* @__PURE__ */ new Map();
    let analyzableCount = 0;
    let todayMatchesCount = 0;
    let todayAnalyzableCount = 0;
    for (const a of analyses) {
      if (a.reliabilityTier === "HAUTE") byReliability.HAUTE++;
      else if (a.reliabilityTier === "MODEREE") byReliability.MODEREE++;
      else if (a.reliabilityTier === "LIMITEE") byReliability.LIMITEE++;
      else byReliability.INSUFFISANTE++;
      if (!a.insufficientData) analyzableCount++;
      if (a.isTodayOuaga) {
        todayMatchesCount++;
        if (!a.insufficientData) todayAnalyzableCount++;
      }
      const cName = String(a.competition || "Comp\xE9tition Officielle").trim();
      const matchedUpcoming = upcomingMatches.find((m) => Number(m.id) === Number(a.matchId));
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
    const payload = {
      status: "OK",
      success: true,
      model: "Poisson",
      timezone: "Africa/Ouagadougou",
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
      rateLimit: getRateLimitSnapshot(),
      rateLimitNote: rateLimitHit ? `Quota API football-data.org momentan\xE9ment atteint (r\xE9essayez dans ${retryAfterSeconds || 60}s pour l'enrichissement complet).` : null,
      retryAfterSeconds: rateLimitHit ? retryAfterSeconds || 60 : void 0,
      analyses,
      disclaimer: "Estimations statistiques class\xE9es par niveau de fiabilit\xE9 des donn\xE9es, jamais des garanties. Analyses Poisson calcul\xE9es uniquement sur les matchs r\xE9els termin\xE9s disponibles. Aucune statistique invent\xE9e. LA CONFIANCE RESTE."
    };
    if (!rateLimitHit) {
      setCached(bulkCacheKey, payload, CACHE_TTL_MATCHES_MS);
    }
    return { ...payload, source: "live" };
  });
}
const SUPPORTED_STANDINGS_COMPETITIONS = [
  { code: "PL", name: "Premier League" },
  { code: "FL1", name: "Ligue 1" },
  { code: "PD", name: "Primera Division (LaLiga)" },
  { code: "SA", name: "Serie A" },
  { code: "BL1", name: "Bundesliga" },
  { code: "PPL", name: "Primeira Liga" },
  { code: "DED", name: "Eredivisie" },
  { code: "ELC", name: "Championship" },
  { code: "CL", name: "UEFA Champions League" },
  { code: "BSA", name: "Brasileir\xE3o S\xE9rie A" },
  { code: "CLI", name: "Copa Libertadores" },
  { code: "EC", name: "European Championship" },
  { code: "WC", name: "FIFA World Cup" }
];
const ALLOWED_STANDINGS_CODES = new Set(SUPPORTED_STANDINGS_COMPETITIONS.map((c) => c.code));
async function getCompetitionStandings(rawCompetitionCode = "PL", options) {
  const code = String(rawCompetitionCode || "PL").trim().toUpperCase();
  if (!/^[A-Z0-9]{2,6}$/.test(code) || !ALLOWED_STANDINGS_CODES.has(code)) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_COMPETITION",
      message: `Code comp\xE9tition invalide ou non support\xE9 : ${code}. Codes accept\xE9s : ${Array.from(ALLOWED_STANDINGS_CODES).join(", ")}.`,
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
      status: "ERROR",
      success: false,
      httpStatus: 503,
      error: "MISSING_API_KEY",
      message: "FOOTBALL_DATA_API_KEY manquante sur le serveur Render.",
      standings: []
    };
  }
  return runDeduplicated(cacheKey, async () => {
    const url = `${FOOTBALL_DATA_BASE_URL}/competitions/${encodeURIComponent(code)}/standings`;
    const fetched = await scheduleFootballDataFetch(url, apiMeta.key, `classement ${code}`);
    if (fetched.kind === "rate_limited") {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 429,
        error: "RATE_LIMIT_429",
        retryAfterSeconds: fetched.retryAfterSeconds,
        message: fetched.message,
        standings: []
      };
    }
    if (fetched.kind === "network_error") {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 503,
        error: "NETWORK_ERROR",
        message: fetched.error.message,
        standings: []
      };
    }
    const res = fetched.response;
    const rawText = await res.text();
    if (!res.ok) {
      if (isInvalidTokenErrorResponse(res.status, rawText)) {
        return {
          status: "ERROR",
          success: false,
          httpStatus: res.status,
          error: "INVALID_API_KEY",
          message: "Cl\xE9 FOOTBALL_DATA_API_KEY invalide ou rejet\xE9e par football-data.org V4.",
          standings: []
        };
      }
      return {
        status: "ERROR",
        success: false,
        httpStatus: res.status,
        error: res.status === 403 ? "FORBIDDEN_COMPETITION" : res.status === 429 ? "RATE_LIMIT_429" : "UPSTREAM_ERROR",
        message: `Erreur football-data.org V4 (HTTP ${res.status}) lors de la r\xE9cup\xE9ration du classement ${code}.`,
        standings: []
      };
    }
    let parsed;
    try {
      parsed = JSON.parse(rawText);
    } catch {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 502,
        error: "INVALID_JSON",
        message: "R\xE9ponse JSON invalide re\xE7ue de football-data.org V4.",
        standings: []
      };
    }
    const standingsGroups = Array.isArray(parsed?.standings) ? parsed.standings : [];
    const totalGroup = standingsGroups.find((g) => String(g?.type || "").toUpperCase() === "TOTAL" && Array.isArray(g?.table)) || standingsGroups.find((g) => Array.isArray(g?.table)) || null;
    const rawTable = totalGroup && Array.isArray(totalGroup.table) ? totalGroup.table : [];
    const table = rawTable.map((row) => ({
      position: Number(row?.position) || 0,
      teamId: Number(row?.team?.id) || 0,
      teamName: String(row?.team?.name || "").trim(),
      shortName: String(row?.team?.shortName || row?.team?.name || "").trim(),
      tla: String(row?.team?.tla || "").trim(),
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
      status: "OK",
      success: true,
      source: "football-data.org API V4",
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
      type: totalGroup?.type || "TOTAL",
      updatedAtUtc: (/* @__PURE__ */ new Date()).toISOString(),
      totalTeams: table.length,
      table,
      supportedCompetitions: SUPPORTED_STANDINGS_COMPETITIONS
    };
    setCached(cacheKey, payload, CACHE_TTL_COMP_MS);
    return { ...payload, cacheStatus: "live" };
  });
}
const CACHE_TTL_TEAM_DIR_MS = 6 * 60 * 60 * 1e3;
const TEAM_SEARCH_COMPETITIONS = ["PL", "PD", "SA", "BL1", "FL1", "PPL", "DED", "ELC", "CL", "BSA", "CLI", "EC", "WC"];
const TEAM_SEARCH_ALIASES = {
  psg: ["paris saint germain", "paris sg"],
  om: ["olympique de marseille", "marseille"],
  ol: ["olympique lyonnais", "lyon"],
  asse: ["saint etienne"],
  barca: ["fc barcelona", "barcelona"],
  bar\u00E7a: ["fc barcelona", "barcelona"],
  real: ["real madrid"],
  rma: ["real madrid"],
  atletico: ["atletico de madrid", "atletico madrid"],
  atm: ["atletico de madrid", "atletico madrid"],
  "man city": ["manchester city"],
  mcfc: ["manchester city"],
  "man utd": ["manchester united"],
  "man united": ["manchester united"],
  mufc: ["manchester united"],
  spurs: ["tottenham hotspur"],
  wolves: ["wolverhampton wanderers"],
  bayern: ["bayern munchen", "fc bayern munchen"],
  bvb: ["borussia dortmund"],
  dortmund: ["borussia dortmund"],
  juve: ["juventus"],
  inter: ["internazionale milano", "inter milan", "fc internazionale"],
  milan: ["ac milan"],
  naples: ["ssc napoli", "napoli"],
  sporting: ["sporting clube de portugal", "sporting cp"],
  benfica: ["sl benfica"],
  porto: ["fc porto"],
  ajax: ["afc ajax"],
  psv: ["psv"],
  arsenal: ["arsenal fc"],
  liverpool: ["liverpool fc"],
  chelsea: ["chelsea fc"]
};
function normalizeTeamQuery(raw) {
  return String(raw || "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
}
function registerTeamInMap(map, rawTeam, compCode, compName) {
  const id = Number(rawTeam?.id);
  const name = String(rawTeam?.name || "").trim();
  if (!Number.isFinite(id) || id <= 0 || !name) return;
  const existing = map.get(id);
  map.set(id, {
    id,
    name,
    shortName: String(rawTeam?.shortName || existing?.shortName || name).trim(),
    tla: String(rawTeam?.tla || existing?.tla || "").trim(),
    crest: rawTeam?.crest ? String(rawTeam.crest) : existing?.crest || null,
    competitionCode: compCode || existing?.competitionCode || null,
    competitionName: compName || existing?.competitionName || null
  });
}
function scoreTeamMatch(team, rawNorm) {
  if (!rawNorm) return 0;
  const nameNorm = normalizeTeamQuery(team.name);
  const shortNorm = normalizeTeamQuery(team.shortName);
  const tlaNorm = normalizeTeamQuery(team.tla);
  const aliases = TEAM_SEARCH_ALIASES[rawNorm] || [];
  const targets = [rawNorm, ...aliases];
  let best = 0;
  for (const q of targets) {
    if (!q) continue;
    if (nameNorm === q || shortNorm === q || tlaNorm && tlaNorm === q) {
      best = Math.max(best, 100);
      continue;
    }
    const strippedName = nameNorm.replace(/\b(fc|cf|sc|ac|as|sl|ssc|afc|sv|tsg|vfb|vfl|rc|cd|ud|ca|club|de)\b/g, " ").replace(/\s+/g, " ").trim();
    if (strippedName === q) {
      best = Math.max(best, 96);
      continue;
    }
    if (shortNorm.startsWith(q) || nameNorm.startsWith(q)) {
      best = Math.max(best, 88);
      continue;
    }
    const qTokens = q.split(" ").filter((t) => t.length >= 2);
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
async function fetchCompetitionTeamsCached(compCode, apiKey, bypassCache = false) {
  const code = String(compCode || "").trim().toUpperCase();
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
    if (fetched.kind === "rate_limited") {
      const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1e3);
      if (stale && Array.isArray(stale.teams)) {
        return { ok: true, teams: stale.teams };
      }
      return { ok: false, teams: [], httpStatus: 429, error: "RATE_LIMIT_EXCEEDED", message: fetched.message };
    }
    if (fetched.kind === "network_error") {
      return { ok: false, teams: [], httpStatus: 503, error: "NETWORK_ERROR", message: fetched.error.message };
    }
    const res = fetched.response;
    if (res.status !== 200) {
      const errText = await res.text();
      const apiMessage = parseFootballDataErrorMessage(errText, res.status, res.headers?.get?.("content-type"));
      if (res.status === 429) {
        const stale = getStaleCached(cacheKey, 24 * 60 * 60 * 1e3);
        if (stale && Array.isArray(stale.teams)) {
          return { ok: true, teams: stale.teams };
        }
      }
      const tokenRejected = isInvalidTokenErrorResponse(res.status, apiMessage);
      return {
        ok: false,
        teams: [],
        httpStatus: res.status,
        error: tokenRejected ? "INVALID_API_KEY" : res.status === 429 ? "RATE_LIMIT_EXCEEDED" : res.status === 403 ? "FORBIDDEN" : `HTTP_${res.status}`,
        message: apiMessage || `Erreur HTTP ${res.status} sur /competitions/${code}/teams`
      };
    }
    const parsed = await safeParseJsonResponse(res, `/competitions/${code}/teams`);
    if (!parsed.ok) {
      return { ok: false, teams: [], httpStatus: parsed.httpStatus, error: parsed.error, message: parsed.message };
    }
    const compName = String(parsed.data?.competition?.name || code).trim();
    const rawTeams = Array.isArray(parsed.data?.teams) ? parsed.data.teams : [];
    const list = [];
    for (const t of rawTeams) {
      const id = Number(t?.id);
      const name = String(t?.name || "").trim();
      if (!Number.isFinite(id) || id <= 0 || !name) continue;
      list.push({
        id,
        name,
        shortName: String(t?.shortName || name).trim(),
        tla: String(t?.tla || "").trim(),
        crest: t?.crest ? String(t.crest) : null,
        competitionCode: code,
        competitionName: compName
      });
    }
    setCached(cacheKey, { teams: list }, CACHE_TTL_TEAM_DIR_MS);
    return { ok: true, teams: list };
  });
}
function collectSeedTeamsFromCache(map) {
  for (const [key, entry] of Object.entries(cacheStore)) {
    const data = entry?.data;
    if (!data) continue;
    if (key.startsWith("comp_teams_") && Array.isArray(data.teams)) {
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
async function searchTeams(rawQuery, options = {}) {
  const apiKey = getApiKey();
  const query = String(rawQuery || "").trim().slice(0, 80);
  const norm = normalizeTeamQuery(query);
  const limit = Math.min(20, Math.max(1, Number(options.limit) || 10));
  if (!apiKey) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 503,
      error: "API_KEY_MISSING",
      query,
      count: 0,
      teams: [],
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur Render."
    };
  }
  if (!norm || norm.length < 2) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_TEAM_QUERY",
      query,
      count: 0,
      teams: [],
      message: "Veuillez saisir au moins 2 caract\xE8res pour rechercher une \xE9quipe."
    };
  }
  const bypassCache = isRefreshRequested(options);
  const allowNetworkScan = options.allowNetworkScan !== false;
  const teamMap = /* @__PURE__ */ new Map();
  collectSeedTeamsFromCache(teamMap);
  const scoreAndRank = () => {
    const scored = [];
    for (const t of teamMap.values()) {
      const s = scoreTeamMatch(t, norm);
      if (s > 0) scored.push({ ...t, score: s });
    }
    scored.sort((a, b) => b.score - a.score || a.name.localeCompare(b.name));
    return scored;
  };
  let ranked = scoreAndRank();
  const negCacheKey = `team_search_miss_${norm}`;
  if (!bypassCache && allowNetworkScan && ranked.length === 0 && getCached(negCacheKey, 10 * 60 * 1e3)) {
    return {
      status: "OK",
      success: true,
      query,
      count: 0,
      teams: [],
      competitionsScanned: [],
      cacheHit: true,
      message: `Aucune \xE9quipe officielle trouv\xE9e pour \xAB ${query} \xBB dans les comp\xE9titions football-data.org V4 accessibles.`
    };
  }
  let rateLimited = false;
  let retryAfterSeconds;
  const competitionsScanned = [];
  if (allowNetworkScan && (ranked.length === 0 || ranked[0].score < 88)) {
    const liveMatchesRes = await getUpcomingMatches({ bypassCache: false });
    if (liveMatchesRes.status === "OK" && Array.isArray(liveMatchesRes.matches)) {
      for (const m of liveMatchesRes.matches) {
        registerTeamInMap(teamMap, m?.homeTeam, m?.competition?.code, m?.competition?.name);
        registerTeamInMap(teamMap, m?.awayTeam, m?.competition?.code, m?.competition?.name);
      }
      ranked = scoreAndRank();
    } else if (liveMatchesRes.error === "INVALID_API_KEY" || liveMatchesRes.httpStatus === 401) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: liveMatchesRes.httpStatus || 400,
        error: liveMatchesRes.error,
        query,
        count: 0,
        teams: [],
        message: liveMatchesRes.message || "Cl\xE9 FOOTBALL_DATA_API_KEY invalide."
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
      } else if (compTeams.error === "INVALID_API_KEY" || compTeams.httpStatus === 401) {
        return {
          status: "ERROR",
          success: false,
          httpStatus: compTeams.httpStatus || 400,
          error: compTeams.error,
          query,
          count: 0,
          teams: [],
          message: compTeams.message || "Cl\xE9 FOOTBALL_DATA_API_KEY invalide."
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
    setCached(negCacheKey, { miss: true }, 10 * 60 * 1e3);
  }
  return {
    status: "OK",
    success: true,
    query,
    count: sliced.length,
    teams: sliced,
    ...rateLimited ? { rateLimited: true, retryAfterSeconds: retryAfterSeconds || 60 } : {},
    competitionsScanned,
    message: sliced.length > 0 ? `${sliced.length} \xE9quipe(s) officielle(s) trouv\xE9e(s) sur football-data.org V4.` : rateLimited ? `Limite API football-data.org atteinte pendant la recherche. R\xE9essayez dans ${retryAfterSeconds || 60}s.` : `Aucune \xE9quipe officielle trouv\xE9e pour \xAB ${query} \xBB dans les comp\xE9titions football-data.org V4 accessibles.`
  };
}
async function fetchTeamProfileById(teamId, apiKey) {
  const seed = /* @__PURE__ */ new Map();
  collectSeedTeamsFromCache(seed);
  if (seed.has(teamId)) return seed.get(teamId);
  const cacheKey = `team_profile_${teamId}`;
  const cached = getCached(cacheKey, CACHE_TTL_TEAM_DIR_MS);
  if (cached?.team) return cached.team;
  const url = `${FOOTBALL_DATA_BASE_URL}/teams/${teamId}`;
  const fetched = await scheduleFootballDataFetch(url, apiKey, `/teams/${teamId}`);
  if (fetched.kind !== "response" || fetched.response.status !== 200) return null;
  const parsed = await safeParseJsonResponse(fetched.response, `/teams/${teamId}`);
  if (!parsed.ok || !parsed.data?.id) return null;
  const team = {
    id: Number(parsed.data.id),
    name: String(parsed.data.name || "").trim(),
    shortName: String(parsed.data.shortName || parsed.data.name || "").trim(),
    tla: String(parsed.data.tla || "").trim(),
    crest: parsed.data.crest ? String(parsed.data.crest) : null,
    competitionCode: parsed.data.runningCompetitions?.[0]?.code || null,
    competitionName: parsed.data.runningCompetitions?.[0]?.name || null
  };
  setCached(cacheKey, { team }, CACHE_TTL_TEAM_DIR_MS);
  return team;
}
async function analyzeCustomMatchup(input, options = {}) {
  const apiKey = getApiKey();
  if (!apiKey) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 503,
      error: "API_KEY_MISSING",
      message: "Cl\xE9 FOOTBALL_DATA_API_KEY non d\xE9finie sur le serveur Render."
    };
  }
  const homeQuery = String(input.home || "").trim().slice(0, 80);
  const awayQuery = String(input.away || "").trim().slice(0, 80);
  const explicitHomeId = isValidNumericId(input.homeId) ? Number(input.homeId) : null;
  const explicitAwayId = isValidNumericId(input.awayId) ? Number(input.awayId) : null;
  const bypassCache = isRefreshRequested(options);
  if (!explicitHomeId && normalizeTeamQuery(homeQuery).length < 2) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_HOME_TEAM",
      message: "Veuillez saisir le nom de l\u2019\xE9quipe \xE0 domicile (minimum 2 caract\xE8res)."
    };
  }
  if (!explicitAwayId && normalizeTeamQuery(awayQuery).length < 2) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "INVALID_AWAY_TEAM",
      message: "Veuillez saisir le nom de l\u2019\xE9quipe \xE0 l\u2019ext\xE9rieur (minimum 2 caract\xE8res)."
    };
  }
  let homeTeam = null;
  let awayTeam = null;
  let homeCandidates = [];
  let awayCandidates = [];
  if (explicitHomeId) {
    homeTeam = await fetchTeamProfileById(explicitHomeId, apiKey);
    if (!homeTeam) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 404,
        error: "HOME_TEAM_NOT_FOUND",
        message: `\xC9quipe \xE0 domicile introuvable (#${explicitHomeId}) sur football-data.org V4.`
      };
    }
  } else {
    const hSearch = await searchTeams(homeQuery, { limit: 8, bypassCache: false });
    if (hSearch.status === "ERROR") return hSearch;
    homeCandidates = hSearch.teams;
    if (homeCandidates.length === 0) {
      if (hSearch.rateLimited) {
        return {
          status: "ERROR",
          success: false,
          httpStatus: 429,
          error: "RATE_LIMIT_EXCEEDED",
          retryAfterSeconds: hSearch.retryAfterSeconds,
          message: hSearch.message,
          homeCandidates: []
        };
      }
      const afFallback = await tryCustomMatchupViaApiFootball(homeQuery, awayQuery, { bypassCache });
      if (afFallback) return afFallback;
      return {
        status: "ERROR",
        success: false,
        httpStatus: 404,
        error: "HOME_TEAM_NOT_FOUND",
        message: `\xC9quipe \xE0 domicile \xAB ${homeQuery} \xBB introuvable dans les 13 comp\xE9titions gratuites football-data.org V4 (PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC). Aucune \xE9quipe invent\xE9e.`,
        homeCandidates: []
      };
    }
    const exactHome = homeCandidates[0].score >= 96 || homeCandidates.length === 1;
    if (exactHome) {
      homeTeam = homeCandidates[0];
    }
  }
  if (explicitAwayId) {
    awayTeam = await fetchTeamProfileById(explicitAwayId, apiKey);
    if (!awayTeam) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: 404,
        error: "AWAY_TEAM_NOT_FOUND",
        message: `\xC9quipe \xE0 l\u2019ext\xE9rieur introuvable (#${explicitAwayId}) sur football-data.org V4.`
      };
    }
  } else {
    const aSearch = await searchTeams(awayQuery, { limit: 8, bypassCache: false });
    if (aSearch.status === "ERROR") return aSearch;
    awayCandidates = aSearch.teams;
    if (awayCandidates.length === 0) {
      if (aSearch.rateLimited) {
        return {
          status: "ERROR",
          success: false,
          httpStatus: 429,
          error: "RATE_LIMIT_EXCEEDED",
          retryAfterSeconds: aSearch.retryAfterSeconds,
          message: aSearch.message,
          homeCandidates: homeTeam ? [homeTeam] : homeCandidates,
          awayCandidates: []
        };
      }
      const afFallback = await tryCustomMatchupViaApiFootball(homeQuery, awayQuery, { bypassCache });
      if (afFallback) return afFallback;
      return {
        status: "ERROR",
        success: false,
        httpStatus: 404,
        error: "AWAY_TEAM_NOT_FOUND",
        message: `\xC9quipe \xE0 l\u2019ext\xE9rieur \xAB ${awayQuery} \xBB introuvable dans les 13 comp\xE9titions gratuites football-data.org V4 (PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC). Aucune \xE9quipe invent\xE9e.`,
        homeCandidates: homeTeam ? [homeTeam] : homeCandidates,
        awayCandidates: []
      };
    }
    const exactAway = awayCandidates[0].score >= 96 || awayCandidates.length === 1;
    if (exactAway) {
      awayTeam = awayCandidates[0];
    }
  }
  if (!homeTeam || !awayTeam) {
    const needsHome = !homeTeam;
    const needsAway = !awayTeam;
    return {
      status: "AMBIGUOUS",
      success: false,
      httpStatus: 200,
      error: "AMBIGUOUS_TEAM",
      message: needsHome && needsAway ? "Plusieurs \xE9quipes officielles correspondent aux deux noms. S\xE9lectionnez les \xE9quipes exactes." : needsHome ? `Plusieurs \xE9quipes correspondent \xE0 \xAB ${homeQuery} \xBB. Choisissez l\u2019\xE9quipe \xE0 domicile exacte.` : `Plusieurs \xE9quipes correspondent \xE0 \xAB ${awayQuery} \xBB. Choisissez l\u2019\xE9quipe \xE0 l\u2019ext\xE9rieur exacte.`,
      homeTeam,
      awayTeam,
      homeCandidates: needsHome ? homeCandidates : homeTeam ? [homeTeam] : [],
      awayCandidates: needsAway ? awayCandidates : awayTeam ? [awayTeam] : []
    };
  }
  if (homeTeam.id === awayTeam.id) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "SAME_TEAM",
      message: "Veuillez s\xE9lectionner deux \xE9quipes diff\xE9rentes pour l\u2019analyse personnalis\xE9e."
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
    const homeLast5 = await fetchTeamLast5FinishedMatches(homeTeam.id, { bypassCache });
    if (homeLast5.error === "INVALID_API_KEY" || homeLast5.httpStatus === 401) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: homeLast5.httpStatus || 400,
        error: homeLast5.error,
        message: homeLast5.message
      };
    }
    const awayLast5 = await fetchTeamLast5FinishedMatches(awayTeam.id, { bypassCache });
    if (awayLast5.error === "INVALID_API_KEY" || awayLast5.httpStatus === 401) {
      return {
        status: "ERROR",
        success: false,
        httpStatus: awayLast5.httpStatus || 400,
        error: awayLast5.error,
        message: awayLast5.message
      };
    }
    const combinedFinished = [];
    const seenIds = /* @__PURE__ */ new Set();
    for (const m of [...homeLast5.matches || [], ...awayLast5.matches || []]) {
      if (m && m.id && m.status === "FINISHED" && !seenIds.has(m.id)) {
        seenIds.add(m.id);
        combinedFinished.push(m);
      }
    }
    const rateLimitedHit = homeLast5.httpStatus === 429 || awayLast5.httpStatus === 429;
    const retryAfterSeconds = homeLast5.retryAfterSeconds || awayLast5.retryAfterSeconds || (rateLimitedHit ? getRateLimitSnapshot().retryAfterSeconds || 60 : void 0);
    const homeCount = (homeLast5.matches || []).length;
    const awayCount = (awayLast5.matches || []).length;
    if (rateLimitedHit && (homeCount < 2 || awayCount < 2)) {
      const stale = getStaleCached(cacheKey);
      if (stale) {
        return {
          ...stale,
          rateLimited: true,
          retryAfterSeconds,
          staleWarning: `Analyse r\xE9elle en cache servie temporairement (limite HTTP 429 \u2014 reprise dans ${retryAfterSeconds || 60}s).`
        };
      }
      return {
        status: "ERROR",
        success: false,
        httpStatus: 429,
        error: "RATE_LIMIT_EXCEEDED",
        retryAfterSeconds: retryAfterSeconds || 60,
        message: `Limite API football-data.org (HTTP 429) atteinte. Patientez ${retryAfterSeconds || 60}s avant de relancer l\u2019analyse.`
      };
    }
    const syntheticMatchId = 9e8 + (homeTeam.id * 1009 + awayTeam.id) % 99e6;
    const syntheticFixture = {
      id: syntheticMatchId,
      utcDate: (/* @__PURE__ */ new Date()).toISOString(),
      status: "CUSTOM_ANALYSIS",
      competition: {
        code: homeTeam.competitionCode || awayTeam.competitionCode || "CUSTOM",
        name: "Analyse Personnalis\xE9e (Donn\xE9es officielles)"
      },
      homeTeam: {
        id: homeTeam.id,
        name: homeTeam.name,
        shortName: homeTeam.shortName,
        tla: homeTeam.tla,
        crest: homeTeam.crest
      },
      awayTeam: {
        id: awayTeam.id,
        name: awayTeam.name,
        shortName: awayTeam.shortName,
        tla: awayTeam.tla,
        crest: awayTeam.crest
      }
    };
    const analysis = generateStatisticalAnalysis(syntheticFixture, combinedFinished);
    try {
      const extCorners = await fetchExternalCornersSamples(homeTeam.name, awayTeam.name, { bypassCache });
      if (extCorners) {
        analysis.cornersData = computeCornersAnalysis(extCorners.home, extCorners.away, extCorners.sourceName, {
          cacheHit: extCorners.cacheHit,
          updatedAtUtc: extCorners.updatedAtUtc,
          unavailableReason: extCorners.unavailableReason,
          reasonCode: extCorners.reasonCode,
          teamResolution: extCorners.teamResolution
        });
      }
    } catch {
    }
    const isComplete5 = homeCount >= 5 && awayCount >= 5;
    const payload = {
      status: "OK",
      success: true,
      customAnalysis: true,
      provider: "football-data.org API V4",
      cornersProvider: analysis.cornersData?.available ? "API-Football v3" : null,
      homeTeam,
      awayTeam,
      analysis,
      reliability: {
        complete5Matches: isComplete5,
        reliable: !analysis.insufficientData && isComplete5,
        homeMatchesCount: homeCount,
        awayMatchesCount: awayCount,
        warning: analysis.insufficientData ? analysis.reason || "Donn\xE9es insuffisantes (< 2 matchs termin\xE9s par \xE9quipe)." : !isComplete5 ? `Fiabilit\xE9 r\xE9duite : ${homeCount}/5 matchs termin\xE9s (${homeTeam.shortName}) et ${awayCount}/5 (${awayTeam.shortName}). Ne pas consid\xE9rer comme pleinement fiable.` : null
      },
      rateLimited: rateLimitedHit || false,
      retryAfterSeconds: rateLimitedHit ? retryAfterSeconds : void 0,
      disclaimer: "Estimations statistiques bas\xE9es sur le mod\xE8le de Poisson et les derniers matchs r\xE9ellement termin\xE9s, jamais des garanties. LA CONFIANCE RESTE."
    };
    if (!analysis.insufficientData && !rateLimitedHit) {
      setCached(cacheKey, payload, CACHE_TTL_ANALYSIS_MS);
    }
    return { ...payload, source: "live", rateLimit: getRateLimitSnapshot() };
  });
}
async function tryCustomMatchupViaApiFootball(homeQuery, awayQuery, options = {}) {
  const providerMeta = getCornersProviderStatus();
  if (!providerMeta.configured) return null;
  const apiKey = String(process.env.API_FOOTBALL_KEY || "").trim();
  const fetchAf = async (url) => {
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), 7e3);
    try {
      const resp = await fetch(url, { headers: { "x-apisports-key": apiKey }, signal: ctrl.signal });
      const json = await resp.json().catch(() => null);
      const apiErr = parseApiFootballErrors(json?.errors);
      if (!resp.ok || apiErr) {
        const cls = classifyApiFootballError(resp.status, apiErr);
        cornersRuntimeStats.lastError = cls.message;
        cornersRuntimeStats.lastErrorCode = cls.code;
        return { data: null, errorCode: cls.code, errorMessage: cls.message };
      }
      return { data: json, errorCode: null, errorMessage: null };
    } catch (err) {
      return { data: null, errorCode: "NETWORK_ERROR", errorMessage: err?.message || "Erreur r\xE9seau API-Football v3." };
    } finally {
      clearTimeout(timer);
    }
  };
  const hRes = await fetchAf(`${providerMeta.baseUrl}/teams?search=${encodeURIComponent(homeQuery)}`);
  if (!hRes.data) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: hRes.errorCode === "QUOTA_EXCEEDED" ? 429 : 503,
      error: hRes.errorCode || "API_FOOTBALL_UNAVAILABLE",
      cornersProviderStatus: hRes.errorCode,
      message: `\xAB ${homeQuery} \xBB / \xAB ${awayQuery} \xBB hors des 13 comp\xE9titions gratuites football-data.org V4, et le relais r\xE9el API-Football v3 est indisponible (${hRes.errorCode || "erreur"} : ${hRes.errorMessage}). Aucune \xE9quipe ni statistique invent\xE9e.`
    };
  }
  const aRes = await fetchAf(`${providerMeta.baseUrl}/teams?search=${encodeURIComponent(awayQuery)}`);
  if (!aRes.data) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: aRes.errorCode === "QUOTA_EXCEEDED" ? 429 : 503,
      error: aRes.errorCode || "API_FOOTBALL_UNAVAILABLE",
      cornersProviderStatus: aRes.errorCode,
      message: `\xAB ${homeQuery} \xBB / \xAB ${awayQuery} \xBB hors des 13 comp\xE9titions gratuites football-data.org V4, et le relais r\xE9el API-Football v3 est indisponible (${aRes.errorCode || "erreur"} : ${aRes.errorMessage}). Aucune \xE9quipe ni statistique invent\xE9e.`
    };
  }
  const hPicked = pickBestApiFootballTeam(hRes.data?.response, homeQuery);
  const aPicked = pickBestApiFootballTeam(aRes.data?.response, awayQuery);
  if (!hPicked || !aPicked) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 404,
      error: !hPicked ? "HOME_TEAM_NOT_FOUND" : "AWAY_TEAM_NOT_FOUND",
      message: `\xC9quipe ${!hPicked ? `\xAB ${homeQuery} \xBB` : `\xAB ${awayQuery} \xBB`} introuvable sur football-data.org V4 et API-Football v3. Aucune \xE9quipe invent\xE9e.`
    };
  }
  if (hPicked.id === aPicked.id) {
    return {
      status: "ERROR",
      success: false,
      httpStatus: 400,
      error: "SAME_TEAM",
      message: "Veuillez s\xE9lectionner deux \xE9quipes diff\xE9rentes pour l\u2019analyse personnalis\xE9e."
    };
  }
  const [hFix, aFix] = await Promise.all([
    fetchAf(`${providerMeta.baseUrl}/fixtures?team=${hPicked.id}&status=FT&last=5`),
    fetchAf(`${providerMeta.baseUrl}/fixtures?team=${aPicked.id}&status=FT&last=5`)
  ]);
  if (!hFix.data || !aFix.data) {
    const err = hFix.errorCode ? hFix : aFix;
    return {
      status: "ERROR",
      success: false,
      httpStatus: err.errorCode === "QUOTA_EXCEEDED" ? 429 : 503,
      error: err.errorCode || "API_FOOTBALL_UNAVAILABLE",
      message: `\xC9quipes trouv\xE9es (${hPicked.name} vs ${aPicked.name}), mais impossible de lire leurs 5 derniers matchs termin\xE9s (${err.errorMessage}).`
    };
  }
  const mapAfFixture = (fx) => ({
    id: Number(fx?.fixture?.id || 0),
    utcDate: String(fx?.fixture?.date || ""),
    status: "FINISHED",
    competition: { code: String(fx?.league?.id || "AF3"), name: String(fx?.league?.name || "Comp\xE9tition officielle") },
    homeTeam: { id: Number(fx?.teams?.home?.id || 0), name: String(fx?.teams?.home?.name || ""), shortName: String(fx?.teams?.home?.name || ""), crest: fx?.teams?.home?.logo || null },
    awayTeam: { id: Number(fx?.teams?.away?.id || 0), name: String(fx?.teams?.away?.name || ""), shortName: String(fx?.teams?.away?.name || ""), crest: fx?.teams?.away?.logo || null },
    score: {
      fullTime: { home: fx?.goals?.home ?? null, away: fx?.goals?.away ?? null },
      halfTime: { home: fx?.score?.halftime?.home ?? null, away: fx?.score?.halftime?.away ?? null }
    }
  });
  const combined = [];
  const seen = /* @__PURE__ */ new Set();
  for (const fx of [...hFix.data?.response || [], ...aFix.data?.response || []]) {
    const mapped = mapAfFixture(fx);
    if (mapped.id > 0 && !seen.has(mapped.id)) {
      seen.add(mapped.id);
      combined.push(mapped);
    }
  }
  const hLogo = (hRes.data?.response || []).find((r) => r?.team?.id === hPicked.id)?.team?.logo || null;
  const aLogo = (aRes.data?.response || []).find((r) => r?.team?.id === aPicked.id)?.team?.logo || null;
  const homeTeam = { id: hPicked.id, name: hPicked.name, shortName: hPicked.name, tla: hPicked.name.slice(0, 3).toUpperCase(), crest: hLogo, competitionCode: "AF3", competitionName: "API-Football v3" };
  const awayTeam = { id: aPicked.id, name: aPicked.name, shortName: aPicked.name, tla: aPicked.name.slice(0, 3).toUpperCase(), crest: aLogo, competitionCode: "AF3", competitionName: "API-Football v3" };
  const syntheticFixture = {
    id: 95e7 + (hPicked.id * 1009 + aPicked.id) % 4e7,
    utcDate: (/* @__PURE__ */ new Date()).toISOString(),
    status: "CUSTOM_ANALYSIS",
    competition: { code: "AF3", name: "Analyse Personnalis\xE9e (API-Football v3 r\xE9el)" },
    homeTeam,
    awayTeam
  };
  const analysis = generateStatisticalAnalysis(syntheticFixture, combined);
  analysis.source = "API-Football v3 (donn\xE9es r\xE9elles)";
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
    }
  } catch {
  }
  const hCount = analysis.homeForm?.matchesCount ?? 0;
  const aCount = analysis.awayForm?.matchesCount ?? 0;
  const isComplete5 = hCount >= 5 && aCount >= 5;
  return {
    status: "OK",
    success: true,
    customAnalysis: true,
    provider: "API-Football v3 (donn\xE9es r\xE9elles)",
    cornersProvider: analysis.cornersData?.available ? "API-Football v3" : null,
    homeTeam,
    awayTeam,
    analysis,
    reliability: {
      complete5Matches: isComplete5,
      reliable: !analysis.insufficientData && isComplete5,
      homeMatchesCount: hCount,
      awayMatchesCount: aCount,
      warning: analysis.insufficientData ? analysis.reason || "Donn\xE9es insuffisantes (< 2 matchs termin\xE9s par \xE9quipe)." : !isComplete5 ? `Fiabilit\xE9 r\xE9duite : ${hCount}/5 matchs termin\xE9s (${homeTeam.shortName}) et ${aCount}/5 (${awayTeam.shortName}).` : null
    },
    rateLimited: false,
    disclaimer: "Estimations statistiques bas\xE9es sur le mod\xE8le de Poisson et les derniers matchs r\xE9ellement termin\xE9s (API-Football v3), jamais des garanties. LA CONFIANCE RESTE."
  };
}
export {
  SUPPORTED_STANDINGS_COMPETITIONS,
  analyzeCustomMatchup,
  analyzeMatchById,
  checkApiStatus,
  classifyAnalysisReliability,
  computeCornersAnalysis,
  computePoissonDistribution,
  diagnoseCornersProvider,
  fetchCompetitionFinishedMatches,
  fetchExternalCornersSamples,
  fetchTeamLast5FinishedMatches,
  formatMatchData,
  formatOuagadougouDate,
  formatOuagadougouTime,
  generateStatisticalAnalysis,
  getApiKey,
  getBulkAnalyses,
  getCompetitionStandings,
  getCornersProviderStatus,
  getFootballDiagnostic,
  getHistoryMatches,
  getMatchById,
  getMatchHeadToHead,
  getRateLimitSnapshot,
  getRealMatches,
  getUpcomingMatches,
  isInvalidTokenErrorResponse,
  isValidNumericId,
  normalizeAndDeduplicateMatches,
  poissonCdf,
  poissonPmf,
  resolveFootballApiKeyMeta,
  sanitizeFootballApiKey,
  searchTeams
};
