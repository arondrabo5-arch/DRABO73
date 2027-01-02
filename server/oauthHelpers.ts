import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const COMPLETED_STATE_TTL_MS = 2 * 60 * 1000; // 2 minutes (anti double-callback / Android prefetch)
const MAX_PENDING_STATES = 1000;
const MAX_COMPLETED_STATES = 500;
const MAX_COOKIE_NONCES = 4; // Tolère double-clic / multi-onglets sans écraser le premier nonce
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;
const NONCE_HEX_RE = /^[a-f0-9]{64}$/;
const SIGNED_STATE_RE = /^([a-f0-9]{48})\.(\d{13})\.([a-f0-9]{24})$/;

export interface GitHubUserProfile {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
}

export type OAuthCallbackErrorCode =
  | 'ACCESS_DENIED'
  | 'MISSING_CODE'
  | 'MISSING_STATE'
  | 'INVALID_FORMAT'
  | 'EXPIRED'
  | 'MISSING_NONCE_COOKIE'
  | 'NONCE_MISMATCH'
  | 'UNKNOWN_OR_RESTARTED'
  | 'ALREADY_COMPLETED'
  | 'IN_PROGRESS'
  | 'MISSING_CREDENTIALS'
  | 'REDIRECT_URI_MISMATCH'
  | 'BAD_VERIFICATION_CODE'
  | 'INVALID_CREDENTIALS'
  | 'TOKEN_EXCHANGE_FAILED'
  | 'NETWORK_ERROR';

export interface OAuthLastError {
  message: string;
  code: OAuthCallbackErrorCode | null;
  at: string;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
  createdAt: number;
}

interface CompletedStateEntry {
  status: 'in_progress' | 'success' | 'error';
  sessionIdHash: string | null;
  userLogin: string | null;
  expiresAt: number;
  at: string;
}

interface SessionEntry {
  accessToken: string;
  user: GitHubUserProfile | null;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __draboOAuthPendingStates?: Map<string, PendingStateEntry>;
  __draboOAuthCompletedStates?: Map<string, CompletedStateEntry>;
  __draboOAuthSessions?: Map<string, SessionEntry>;
  __draboOAuthLastError?: OAuthLastError | null;
  __draboOAuthStateSigningKey?: Buffer;
};

const pendingStates = (globalStore.__draboOAuthPendingStates ??= new Map());
const completedStates = (globalStore.__draboOAuthCompletedStates ??= new Map());
const sessions = (globalStore.__draboOAuthSessions ??= new Map());

function getStateSigningKey(): Buffer {
  const envSecret = String(
    process.env['SESSION_SECRET'] || process.env['OWNER_TOKEN_SECRET'] || '',
  ).trim();
  if (envSecret.length >= 16) {
    return crypto.createHash('sha256').update(`drabo73-oauth-state:${envSecret}`, 'utf8').digest();
  }
  if (!globalStore.__draboOAuthStateSigningKey) {
    globalStore.__draboOAuthStateSigningKey = crypto.randomBytes(32);
  }
  return globalStore.__draboOAuthStateSigningKey;
}

export function sanitizeOAuthEnvValue(raw?: string | null): {
  value: string;
  hadNoise: boolean;
  rawLength: number;
} {
  if (!raw) return { value: '', hadNoise: false, rawLength: 0 };
  const rawStr = String(raw);
  let val = rawStr.replace(/[\u00A0\u200B-\u200D\uFEFF\r\n\t]+/g, '').trim();
  val = val.replace(/^['"`]+|['"`]+$/g, '').trim();
  return {
    value: val,
    hadNoise: val !== rawStr,
    rawLength: rawStr.length,
  };
}

export function recordOAuthCallbackError(
  message: string | null,
  code: OAuthCallbackErrorCode | null = null,
): void {
  globalStore.__draboOAuthLastError = message
    ? { message: message.slice(0, 320), code, at: new Date().toISOString() }
    : null;
}

export function getLastOAuthCallbackError(): OAuthLastError | null {
  return globalStore.__draboOAuthLastError ?? null;
}

function escapeHtmlText(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

export const STATE_COOKIE_NAME = 'oauth_state_nonce';
export const SESSION_COOKIE_NAME = 'oauth_session';

export function getAppUrlMeta(): {
  url: string;
  source: 'APP_URL' | 'RENDER_EXTERNAL_URL' | 'LOCAL_FALLBACK';
} {
  const rawAppUrl = sanitizeOAuthEnvValue(process.env['APP_URL']).value;
  if (rawAppUrl) {
    return { url: rawAppUrl.replace(/\/+$/, ''), source: 'APP_URL' };
  }
  const rawRenderUrl = sanitizeOAuthEnvValue(process.env['RENDER_EXTERNAL_URL']).value;
  if (rawRenderUrl) {
    return { url: rawRenderUrl.replace(/\/+$/, ''), source: 'RENDER_EXTERNAL_URL' };
  }
  return { url: 'http://localhost:3000', source: 'LOCAL_FALLBACK' };
}

export function getAppUrl(): string {
  return getAppUrlMeta().url;
}

export function isHttpsAppUrl(): boolean {
  try {
    return new URL(getAppUrl()).protocol === 'https:';
  } catch {
    return false;
  }
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
}

export function getOAuthCookieOptions(): {
  httpOnly: true;
  secure: boolean;
  sameSite: 'none' | 'lax';
  path: '/';
} {
  const secure = isHttpsAppUrl();
  // IMPORTANT: Ne jamais mettre Partitioned (CHIPS) sur les cookies OAuth
  // afin que la popup top-level et l'iframe partagent le même cookie jar.
  // Sur HTTP localhost uniquement (tests locaux), fallback safe SameSite=Lax.
  return {
    httpOnly: true,
    secure,
    sameSite: secure ? 'none' : 'lax',
    path: '/',
  };
}

export function isAllowedRequestOrigin(originHeader: string | undefined): boolean {
  if (!originHeader) return false;
  try {
    return originHeader === getExpectedOrigin();
  } catch {
    return false;
  }
}

export function getRedirectUri(callbackPath = '/auth/callback'): string {
  const normalizedPath = callbackPath.startsWith('/') ? callbackPath : `/${callbackPath}`;
  return `${getAppUrl()}${normalizedPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

function signStatePayload(randomHex: string, issuedAtMs: number): string {
  return crypto
    .createHmac('sha256', getStateSigningKey())
    .update(`${randomHex}.${issuedAtMs}`, 'utf8')
    .digest('hex')
    .slice(0, 24);
}

function pruneMaps(now: number): void {
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  for (const [key, entry] of completedStates.entries()) {
    if (entry.expiresAt <= now) completedStates.delete(key);
  }
  while (completedStates.size >= MAX_COMPLETED_STATES) {
    const oldestKey = completedStates.keys().next().value;
    if (!oldestKey) break;
    completedStates.delete(oldestKey);
  }
}

export function parseNoncesFromCookie(rawCookie: string | undefined): string[] {
  if (!rawCookie || typeof rawCookie !== 'string') return [];
  const parts = rawCookie
    .split('.')
    .map((p) => p.trim())
    .filter((p) => NONCE_HEX_RE.test(p));
  return parts.slice(-MAX_COOKIE_NONCES);
}

export function appendNonceToCookie(existingRawCookie: string | undefined, newNonce: string): string {
  const existing = parseNoncesFromCookie(existingRawCookie).filter((n) => n !== newNonce);
  const next = [...existing, newNonce].slice(-MAX_COOKIE_NONCES);
  return next.join('.');
}

export function removeNonceFromCookie(existingRawCookie: string | undefined, usedNonce: string): string | null {
  const remaining = parseNoncesFromCookie(existingRawCookie).filter((n) => n !== usedNonce);
  return remaining.length > 0 ? remaining.join('.') : null;
}

export function getPendingStatesCount(): number {
  pruneMaps(Date.now());
  return pendingStates.size;
}

export function createOAuthState(): { state: string; nonce: string; expiresAt: number } {
  const now = Date.now();
  pruneMaps(now);
  const randomHex = crypto.randomBytes(24).toString('hex');
  const sig = signStatePayload(randomHex, now);
  const state = `${randomHex}.${now}.${sig}`;
  const nonce = crypto.randomBytes(32).toString('hex');
  const expiresAt = now + STATE_TTL_MS;
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt,
    createdAt: now,
  });
  return { state, nonce, expiresAt };
}

export type ConsumeOAuthStateResult =
  | { ok: true; state: string; matchedNonce: string }
  | {
      ok: false;
      reason:
        | 'MISSING_STATE'
        | 'INVALID_FORMAT'
        | 'ALREADY_COMPLETED_SAME_SESSION'
        | 'ALREADY_COMPLETED'
        | 'IN_PROGRESS'
        | 'EXPIRED'
        | 'MISSING_NONCE_COOKIE'
        | 'NONCE_MISMATCH'
        | 'UNKNOWN_OR_RESTARTED';
      userLogin?: string | null;
      message: string;
    };

export function consumeOAuthState(
  incomingState: string | undefined,
  rawCookieNonce: string | undefined,
  currentSessionId?: string | undefined,
): ConsumeOAuthStateResult {
  const now = Date.now();
  pruneMaps(now);

  if (!incomingState || typeof incomingState !== 'string') {
    return {
      ok: false,
      reason: 'MISSING_STATE',
      message: 'Paramètre OAuth state absent de la réponse GitHub. Relancez la connexion.',
    };
  }

  // 1) Gestion idempotente des doubles callbacks / prefetch Android Chrome
  const completed = completedStates.get(incomingState);
  if (completed) {
    if (completed.status === 'in_progress') {
      return {
        ok: false,
        reason: 'IN_PROGRESS',
        message: 'Une validation GitHub identique est déjà en cours. Patientez quelques secondes.',
      };
    }
    const incomingSidHash = currentSessionId ? sha256Hex(currentSessionId) : null;
    if (
      completed.status === 'success' &&
      completed.sessionIdHash &&
      incomingSidHash &&
      constantTimeEqualHex(completed.sessionIdHash, incomingSidHash)
    ) {
      return {
        ok: false,
        reason: 'ALREADY_COMPLETED_SAME_SESSION',
        userLogin: completed.userLogin,
        message: 'GitHub est déjà connecté pour cette session.',
      };
    }
    return {
      ok: false,
      reason: 'ALREADY_COMPLETED',
      message:
        'Ce lien d’autorisation GitHub a déjà été utilisé. Si votre compte apparaît connecté, fermez cette fenêtre ; sinon relancez « Connecter GitHub ».',
    };
  }

  // 2) Validation du format signé du state
  const match = SIGNED_STATE_RE.exec(incomingState);
  if (!match) {
    return {
      ok: false,
      reason: 'INVALID_FORMAT',
      message: 'Format de paramètre state OAuth invalide. Relancez « Connecter GitHub ».',
    };
  }

  const [, randomHex, issuedAtStr, providedSig] = match;
  const issuedAtMs = Number(issuedAtStr);
  const expectedSig = signStatePayload(randomHex, issuedAtMs);
  const entry = pendingStates.get(incomingState);

  if (!entry) {
    if (constantTimeEqualHex(expectedSig, providedSig) && now - issuedAtMs > STATE_TTL_MS) {
      return {
        ok: false,
        reason: 'EXPIRED',
        message: 'La demande d’autorisation GitHub a expiré (plus de 10 minutes). Relancez la connexion.',
      };
    }
    return {
      ok: false,
      reason: 'UNKNOWN_OR_RESTARTED',
      message:
        'Session OAuth introuvable ou expirée (redémarrage serveur ou changement d’URL). Relancez « Connecter GitHub » depuis cette page.',
    };
  }

  if (entry.expiresAt <= now) {
    pendingStates.delete(incomingState);
    return {
      ok: false,
      reason: 'EXPIRED',
      message: 'La demande d’autorisation GitHub a expiré (plus de 10 minutes). Relancez la connexion.',
    };
  }

  // 3) Vérification du cookie navigateur (RFC 6749 §10.12 — anti Login CSRF)
  // Ne pas supprimer pendingStates si le cookie est absent/erroné afin d'éviter un DoS sur un état légitime.
  const candidateNonces = parseNoncesFromCookie(rawCookieNonce);
  if (candidateNonces.length === 0) {
    return {
      ok: false,
      reason: 'MISSING_NONCE_COOKIE',
      message:
        'Cookie de sécurité OAuth absent (souvent bloqué par Android Chrome dans l’aperçu intégré). Ouvrez l’application dans un nouvel onglet ou autorisez les cookies tiers puis relancez « Connecter GitHub ».',
    };
  }

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  let matchedNonce: string | null = null;
  for (const cand of candidateNonces) {
    const actualBuf = Buffer.from(sha256Hex(cand), 'utf8');
    if (expectedBuf.length === actualBuf.length && crypto.timingSafeEqual(expectedBuf, actualBuf)) {
      matchedNonce = cand;
    }
  }

  if (!matchedNonce) {
    return {
      ok: false,
      reason: 'NONCE_MISMATCH',
      message:
        'État OAuth ne correspondant pas à ce navigateur (autre onglet ou cookies réinitialisés). Fermez les anciennes fenêtres GitHub puis relancez la connexion.',
    };
  }

  // Consommation unique atomique avant l'échange du code auprès de GitHub
  pendingStates.delete(incomingState);
  completedStates.set(incomingState, {
    status: 'in_progress',
    sessionIdHash: null,
    userLogin: null,
    expiresAt: now + COMPLETED_STATE_TTL_MS,
    at: new Date(now).toISOString(),
  });
  return { ok: true, state: incomingState, matchedNonce };
}

export function markOAuthStateCompleted(
  state: string,
  info: { status: 'success' | 'error'; sessionId?: string | null; userLogin?: string | null },
): void {
  const now = Date.now();
  completedStates.set(state, {
    status: info.status,
    sessionIdHash: info.sessionId ? sha256Hex(info.sessionId) : null,
    userLogin: info.userLogin ?? null,
    expiresAt: now + COMPLETED_STATE_TTL_MS,
    at: new Date(now).toISOString(),
  });
}

function constantTimeEqualHex(a: string, b: string): boolean {
  const ab = Buffer.from(a, 'utf8');
  const bb = Buffer.from(b, 'utf8');
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

export function saveSessionToken(
  sessionId: string,
  accessToken: string,
  user: GitHubUserProfile | null = null,
): void {
  const now = Date.now();
  for (const [key, entry] of sessions.entries()) {
    if (entry.expiresAt <= now) sessions.delete(key);
  }
  while (sessions.size >= MAX_SESSIONS) {
    const oldestKey = sessions.keys().next().value;
    if (!oldestKey) break;
    sessions.delete(oldestKey);
  }
  sessions.set(sessionId, {
    accessToken,
    user,
    expiresAt: now + SESSION_TTL_MS,
  });
}

export function getSession(sessionId: string | undefined): SessionEntry | null {
  if (!sessionId) return null;
  const entry = sessions.get(sessionId);
  if (!entry) return null;
  if (entry.expiresAt <= Date.now()) {
    sessions.delete(sessionId);
    return null;
  }
  return entry;
}

export function getSessionToken(sessionId: string | undefined): string | null {
  return getSession(sessionId)?.accessToken ?? null;
}

export function updateSessionUser(
  sessionId: string | undefined,
  user: GitHubUserProfile | null,
): void {
  if (!sessionId) return;
  const entry = sessions.get(sessionId);
  if (!entry) return;
  entry.user = user;
}

export function deleteSessionToken(sessionId: string | undefined): void {
  if (sessionId) sessions.delete(sessionId);
}

export function renderOAuthCallbackHtml(
  success: boolean,
  errorMessage?: string,
  errorCode?: OAuthCallbackErrorCode | null,
): string {
  const safeErrorMsg = errorMessage ? errorMessage.slice(0, 320) : 'Échec de l’autorisation GitHub';
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: safeErrorMsg, errorCode: errorCode || null };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'GitHub connecté. Cette fenêtre va se fermer automatiquement (ou vous rediriger vers DRABO73).'
    : escapeHtmlText(safeErrorMsg);
  const safeRedirectError = encodeURIComponent(errorCode || 'OAUTH_ERROR');
  const fallbackHref = success
    ? '/deploy?oauth=success'
    : `/deploy?oauth_error=${safeRedirectError}`;
  const actionsHtml = success
    ? `<div class="actions"><a class="btn gold" href="/deploy?oauth=success">Retourner à DRABO73</a></div>`
    : `<div class="actions"><a class="btn gold" href="/auth/github?target=owner&amp;switch=1">Relancer GitHub</a><a class="btn ghost" href="${fallbackHref}">Retour DRABO73</a></div>`;

  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1" />
    <title>Autorisation GitHub — DRABO73</title>
    <style>
      body { font-family: system-ui, -apple-system, sans-serif; background: #070709; color: #f5d77f; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 20px; text-align: center; }
      .box { background: #121217; border: 1px solid #d4af37; border-radius: 16px; padding: 24px 26px; max-width: 440px; width: 100%; box-shadow: 0 20px 50px rgba(0,0,0,0.65); }
      strong { font-size: 16px; display: block; }
      p { color: #e5e7eb; font-size: 13px; line-height: 1.55; margin: 12px 0 0; }
      .actions { display: flex; flex-wrap: wrap; gap: 10px; justify-content: center; margin-top: 18px; }
      .btn { display: inline-block; padding: 10px 16px; border-radius: 10px; font-size: 12px; font-weight: 800; text-decoration: none; }
      .btn.gold { background: linear-gradient(90deg, #f5d77f, #d4af37); color: #050507; }
      .btn.ghost { background: #1b1b24; color: #f5d77f; border: 1px solid rgba(212,175,55,0.45); }
    </style>
  </head>
  <body>
    <div class="box">
      <strong>${success ? 'Autorisation GitHub validée' : 'Autorisation GitHub échouée'}</strong>
      <p>${statusText}</p>
      ${actionsHtml}
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var ok = ${success ? 'true' : 'false'};
        var target = ${JSON.stringify(fallbackHref)};
        if (window.opener && !window.opener.closed) {
          try {
            window.opener.postMessage(msg, window.location.origin);
          } catch (e) {}
          if (ok) {
            setTimeout(function () {
              try { window.close(); } catch (e) {}
            }, 150);
          }
        } else if (ok) {
          window.location.replace(target);
        }
      })();
    </script>
  </body>
</html>`;
}
