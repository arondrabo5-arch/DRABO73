import crypto from 'node:crypto';

const STATE_TTL_MS = 10 * 60 * 1000; // 10 minutes
const MAX_PENDING_STATES = 1000;
const SESSION_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days
const MAX_SESSIONS = 5000;

export interface GitHubUserProfile {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
}

interface PendingStateEntry {
  nonceHash: string;
  expiresAt: number;
}

interface SessionEntry {
  accessToken: string;
  user: GitHubUserProfile | null;
  expiresAt: number;
}

const globalStore = globalThis as typeof globalThis & {
  __draboOAuthPendingStates?: Map<string, PendingStateEntry>;
  __draboOAuthSessions?: Map<string, SessionEntry>;
  __draboOAuthLastError?: { message: string; at: string } | null;
};

const pendingStates = (globalStore.__draboOAuthPendingStates ??= new Map());
const sessions = (globalStore.__draboOAuthSessions ??= new Map());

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

export function recordOAuthCallbackError(message: string | null): void {
  globalStore.__draboOAuthLastError = message
    ? { message: message.slice(0, 260), at: new Date().toISOString() }
    : null;
}

export function getLastOAuthCallbackError(): { message: string; at: string } | null {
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

export function getAppUrl(): string {
  const raw = process.env['APP_URL'] || 'http://localhost:3000';
  return raw.replace(/\/+$/, '');
}

export function getExpectedOrigin(): string {
  return new URL(getAppUrl()).origin;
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
  return `${getAppUrl()}${callbackPath}`;
}

function sha256Hex(value: string): string {
  return crypto.createHash('sha256').update(value, 'utf8').digest('hex');
}

export function createOAuthState(): { state: string; nonce: string } {
  const now = Date.now();
  for (const [key, entry] of pendingStates.entries()) {
    if (entry.expiresAt <= now) pendingStates.delete(key);
  }
  while (pendingStates.size >= MAX_PENDING_STATES) {
    const oldestKey = pendingStates.keys().next().value;
    if (!oldestKey) break;
    pendingStates.delete(oldestKey);
  }
  const state = crypto.randomBytes(32).toString('hex');
  const nonce = crypto.randomBytes(32).toString('hex');
  pendingStates.set(state, {
    nonceHash: sha256Hex(nonce),
    expiresAt: now + STATE_TTL_MS,
  });
  return { state, nonce };
}

export function consumeOAuthState(
  incomingState: string | undefined,
  cookieNonce: string | undefined,
): boolean {
  if (!incomingState || !cookieNonce) return false;
  const entry = pendingStates.get(incomingState);
  if (!entry) return false;
  pendingStates.delete(incomingState); // Single-use
  if (entry.expiresAt <= Date.now()) return false;

  const expectedBuf = Buffer.from(entry.nonceHash, 'utf8');
  const actualBuf = Buffer.from(sha256Hex(cookieNonce), 'utf8');
  return (
    expectedBuf.length === actualBuf.length &&
    crypto.timingSafeEqual(expectedBuf, actualBuf)
  );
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
): string {
  const safeErrorMsg = errorMessage ? errorMessage.slice(0, 260) : 'Échec de l’autorisation GitHub';
  const payload = success
    ? { type: 'OAUTH_AUTH_SUCCESS' }
    : { type: 'OAUTH_AUTH_ERROR', error: safeErrorMsg };
  const safeJson = JSON.stringify(payload).replace(/</g, '\\u003c');
  const statusText = success
    ? 'GitHub connecté. Cette fenêtre va se fermer automatiquement.'
    : escapeHtmlText(safeErrorMsg);

  return `<!doctype html>
<html lang="fr">
  <head>
    <meta charset="utf-8" />
    <title>Autorisation GitHub — DRABO73</title>
    <style>
      body { font-family: system-ui, sans-serif; background: #070709; color: #f5d77f; display: flex; align-items: center; justify-content: center; min-height: 100vh; margin: 0; padding: 24px; text-align: center; }
      .box { background: #121217; border: 1px solid #d4af37; border-radius: 16px; padding: 24px 28px; max-width: 420px; }
      p { color: #e5e7eb; font-size: 14px; line-height: 1.5; margin: 10px 0 0; }
    </style>
  </head>
  <body>
    <div class="box">
      <strong>${success ? 'Autorisation GitHub validée' : 'Autorisation GitHub échouée'}</strong>
      <p>${statusText}</p>
    </div>
    <script>
      (function () {
        var msg = ${safeJson};
        var ok = ${success ? 'true' : 'false'};
        if (window.opener) {
          try {
            window.opener.postMessage(msg, window.location.origin);
          } catch (e) {}
          if (ok) {
            window.close();
          }
        } else if (ok) {
          window.location.href = '/';
        }
      })();
    </script>
  </body>
</html>`;
}
