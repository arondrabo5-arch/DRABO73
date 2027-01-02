import express from 'express';
import cors from 'cors';
import cookieParser from 'cookie-parser';
import crypto from 'crypto';
import dns from 'dns';
import fs from 'fs';
import path from 'path';
import dotenv from 'dotenv';
import { fileURLToPath } from 'url';
import * as footballService from './services/footballService.ts';
import * as fifaEsportsService from './services/fifaEsportsService.ts';
import * as burkinaFasoService from './services/burkinaFasoService.ts';
import * as teamIntelService from './services/teamIntelligenceService.ts';
import * as exactScoresService from './services/exactScoresService.ts';
import { extractMatchFromScreenshot, getScreenshotOcrStatus } from './server/screenshotAnalyzer.ts';
import {
  LAB_ENGINE_VERSION,
  runSevenEngineLabAnalysis,
  runMultiEngineBacktest,
  type RealOddsInput,
  type RealXgInput,
} from './services/multiEngineLab.ts';
import {
  fetchRealOddsForMatch,
  fetchRealXgForMatch,
  getLabSourcesConfigSnapshot,
  type LabDataSourcesStatus,
} from './services/externalLabSources.ts';
import {
  VIP_COUPON_ENGINE_VERSION,
  MAX_AUTO_COUPON_MATCHES,
  buildStrengthenedVipCoupons,
  buildTrackedCouponRecord,
  computeCouponPerformanceStats,
  settleTrackedCoupons,
  type TrackedCouponRecord,
} from './services/vipCouponEngine.ts';
import {
  SESSION_COOKIE_NAME,
  STATE_COOKIE_NAME,
  appendNonceToCookie,
  consumeOAuthState,
  createOAuthState,
  deleteSessionToken,
  getAppUrlMeta,
  getLastOAuthCallbackError,
  getOAuthCookieOptions,
  getPendingStatesCount,
  getRedirectUri,
  getSession,
  isAllowedRequestOrigin,
  markOAuthStateCompleted,
  recordOAuthCallbackError,
  removeNonceFromCookie,
  renderOAuthCallbackHtml,
  sanitizeOAuthEnvValue,
  saveSessionToken,
  updateSessionUser,
} from './server/oauthHelpers.ts';
import {
  ALLOWED_SYNC_REPOS,
  DEFAULT_GITHUB_ANDROID_REPO,
  DEFAULT_GITHUB_BRANCH,
  DEFAULT_GITHUB_OWNER,
  DEFAULT_GITHUB_REPO,
  RENDER_LIVE_BASE_URL,
  checkRenderLiveStatus,
  fetchGitHubAuthDiagnostics,
  fetchGitHubRepo,
  fetchGitHubUser,
  syncProjectToGitHub,
} from './server/githubSync.ts';

dotenv.config();
if (typeof dns.setDefaultResultOrder === 'function') {
  dns.setDefaultResultOrder('ipv4first');
}

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
// CRITICAL: Nginx terminates TLS upstream and forwards X-Forwarded-Proto: https.
app.set('trust proxy', 1);
const PORT = process.env.PORT || 3000;
const RAW_OWNER_EMAIL_ENV = String(process.env.OWNER_EMAIL || '')
  .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
  .replace(/^["'`]+|["'`]+$/g, '')
  .trim()
  .toLowerCase();
const OWNER_EMAIL = RAW_OWNER_EMAIL_ENV || 'draboaron56@gmail.com';
const OWNER_EMAIL_VALID = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(OWNER_EMAIL);
const OWNER_NAME = 'DRABO ARON';
const OWNER_ALIAS = 'ARON73';
const OWNER_WALLET_PHONE = String(process.env.OWNER_WALLET_PHONE || '22667194768')
  .replace(/[^0-9]/g, '') || '22667194768';

function stripInvisibleChars(value?: string | null): string {
  return String(value || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '');
}

function normalizeIdentityText(value?: string | null): string {
  return stripInvisibleChars(value)
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .trim()
    .toLowerCase()
    .replace(/\s+/g, ' ');
}

function compactIdentityText(value?: string | null): string {
  return normalizeIdentityText(value).replace(/[^a-z0-9]/g, '');
}

const OWNER_IDENTIFIERS = new Set([
  OWNER_EMAIL,
  'draboaron56',
  'drabo aron',
  'aron drabo',
  'aron73',
  'aron 73',
  'drabo73',
  'drabo 73',
  'admin aron73',
  'admin drabo aron',
  'proprietaire aron73',
  'owner aron73',
  'aron73 admin',
  'drabo aron / aron73',
  OWNER_WALLET_PHONE,
  '22667194768',
  '67194768',
]);

const RESERVED_OWNER_TOKENS = [
  compactIdentityText(OWNER_EMAIL),
  OWNER_WALLET_PHONE,
  '22667194768',
  '67194768',
  'draboaron56gmailcom',
  'draboaron56',
  'draboaron',
  'arondrabo',
  'aron73',
  'drabo73',
];

function isOwnerIdentity(value?: string | null): boolean {
  if (!value) return false;
  const normalized = normalizeIdentityText(value);
  if (OWNER_IDENTIFIERS.has(normalized)) return true;
  const compact = compactIdentityText(value);
  return (
    compact === 'draboaron' ||
    compact === 'arondrabo' ||
    compact === 'aron73' ||
    compact === 'drabo73' ||
    compact === 'draboaron73' ||
    compact === 'draboaron56' ||
    compact === 'adminaron73' ||
    compact === 'admindraboaron' ||
    compact === 'proprietairearon73' ||
    compact === 'owneraron73' ||
    compact === 'aron73admin' ||
    compact === compactIdentityText(OWNER_WALLET_PHONE) ||
    compact === '22667194768' ||
    compact === '67194768' ||
    compact === 'draboaronaron73' ||
    compact === compactIdentityText(OWNER_EMAIL)
  );
}

function containsReservedOwnerIdentity(value?: string | null): boolean {
  if (!value) return false;
  if (isOwnerIdentity(value)) return true;
  const compact = compactIdentityText(value);
  return RESERVED_OWNER_TOKENS.some((tok) => tok.length >= 6 && compact.includes(tok));
}

const OWNER_ACCESS_ENV_KEYS = [
  'OWNER_ACCESS_CODE',
  'OWNER_PASSCODE',
  'OWNER_CODE',
  'OWNER_SECRET',
  'OWNER_PASSWORD',
  'ADMIN_ACCESS_CODE',
  'ADMIN_PASSCODE',
  'ADMIN_CODE',
  'ADMIN_SECRET_KEY',
  'ADMIN_SECRET',
  'ADMIN_PASSWORD',
  'DRABO_OWNER_CODE',
] as const;

const INVALID_OWNER_SECRET_PLACEHOLDERS = new Set([
  'CHANGEME',
  'REPLACE_ME',
  'OWNER_ACCESS_CODE',
  'VOTRE_CODE_SECRET',
  '<votre_code_secret_proprietaire>',
  '<VOTRE_CODE_SECRET_PROPRIETAIRE>',
  'NULL',
  'UNDEFINED',
  'NONE',
]);

function sanitizeOwnerSecretValue(rawVal?: string | null): string {
  if (!rawVal) return '';
  let cleaned = String(rawVal)
    .replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '')
    .trim();
  while (
    (cleaned.startsWith('"') && cleaned.endsWith('"')) ||
    (cleaned.startsWith("'") && cleaned.endsWith("'")) ||
    (cleaned.startsWith('`') && cleaned.endsWith('`'))
  ) {
    cleaned = cleaned.slice(1, -1).trim();
  }
  if (
    !cleaned ||
    INVALID_OWNER_SECRET_PLACEHOLDERS.has(cleaned) ||
    INVALID_OWNER_SECRET_PLACEHOLDERS.has(cleaned.toUpperCase())
  ) {
    return '';
  }
  return cleaned;
}

function getConfiguredOwnerPasscodeMeta(): { passcode: string; envVarUsed: string | null } {
  for (const keyName of OWNER_ACCESS_ENV_KEYS) {
    const cleaned = sanitizeOwnerSecretValue(process.env[keyName]);
    if (cleaned) {
      return { passcode: cleaned, envVarUsed: keyName };
    }
  }
  return { passcode: '', envVarUsed: null };
}

function getConfiguredOwnerPasscode(): string {
  return getConfiguredOwnerPasscodeMeta().passcode;
}

// Clé de signature HMAC en mémoire / dérivée des secrets serveur Render (aucun stockage /tmp)
const envSigningSecret = sanitizeOwnerSecretValue(
  process.env.SESSION_SECRET ||
  process.env.OWNER_SESSION_SECRET ||
  process.env.OWNER_TOKEN_SECRET ||
  process.env.ADMIN_TOKEN_SECRET ||
  process.env.JWT_SECRET
);
const initialOwnerPasscode = getConfiguredOwnerPasscode();
const SESSION_SIGNING_KEY: Buffer = envSigningSecret
  ? crypto.createHash('sha256').update(String(envSigningSecret)).digest()
  : initialOwnerPasscode
  ? crypto.createHmac('sha256', 'DRABO73_OWNER_SESSION_KEY_V4').update(initialOwnerPasscode).digest()
  : crypto.randomBytes(32);

function safeEqual(a?: string | Buffer | null, b?: string | Buffer | null): boolean {
  if (a === null || a === undefined || b === null || b === undefined) return false;
  const bufA = Buffer.isBuffer(a) ? a : Buffer.from(String(a), 'utf8');
  const bufB = Buffer.isBuffer(b) ? b : Buffer.from(String(b), 'utf8');
  const digestA = crypto.createHash('sha256').update(bufA).digest();
  const digestB = crypto.createHash('sha256').update(bufB).digest();
  return crypto.timingSafeEqual(digestA, digestB);
}

function ownerConfigured(): boolean {
  const envPasscodeMeta = getConfiguredOwnerPasscodeMeta();
  const ownerPasscodeConfigured = Boolean(envPasscodeMeta.passcode);
  const ownerWalletValid = Boolean(OWNER_WALLET_PHONE && OWNER_WALLET_PHONE.length >= 8);
  const hasSigningKey = Boolean(SESSION_SIGNING_KEY && SESSION_SIGNING_KEY.length >= 32);
  return ownerPasscodeConfigured && OWNER_EMAIL_VALID && ownerWalletValid && hasSigningKey;
}

function getOwnerAuthMeta() {
  const envPasscodeMeta = getConfiguredOwnerPasscodeMeta();
  const envConfigured = Boolean(envPasscodeMeta.passcode);
  return {
    ownerConfigured: ownerConfigured(),
    ownerPasscodeConfigured: envConfigured,
    ownerPasscodeEnvVarUsed: envPasscodeMeta.envVarUsed,
    ownerSetupRequired: !envConfigured,
    ownerEmailConfiguredViaEnv: Boolean(RAW_OWNER_EMAIL_ENV),
    ownerWalletConfiguredViaEnv: Boolean(process.env.OWNER_WALLET_PHONE),
    ownerSessionSecretConfiguredViaEnv: Boolean(envSigningSecret),
    ownerTokenSecretConfiguredViaEnv: Boolean(sanitizeOwnerSecretValue(process.env.OWNER_TOKEN_SECRET)),
    ownerEnvVars: {
      OWNER_ACCESS_CODE: envConfigured,
      OWNER_EMAIL: Boolean(RAW_OWNER_EMAIL_ENV),
      OWNER_WALLET_PHONE: Boolean(process.env.OWNER_WALLET_PHONE),
      OWNER_TOKEN_SECRET: Boolean(sanitizeOwnerSecretValue(process.env.OWNER_TOKEN_SECRET)),
      SESSION_SECRET: Boolean(envSigningSecret),
    },
    ownerAuthMode: envConfigured ? 'ENV_PASSCODE' : 'UNCONFIGURED',
  };
}

function verifyOwnerPasscode(passcodeRaw?: string | null): {
  ok: boolean;
  httpStatus?: number;
  errorCode?: string;
  message?: string;
} {
  const envPasscode = getConfiguredOwnerPasscode();
  if (!envPasscode || !OWNER_EMAIL_VALID) {
    return {
      ok: false,
      httpStatus: 503,
      errorCode: 'OWNER_NOT_CONFIGURED',
      message: 'Accès ADMIN refusé : configurez OWNER_ACCESS_CODE et OWNER_EMAIL dans les variables d\'environnement Render.'
    };
  }

  const rawText = String(passcodeRaw || '').replace(/[\u200B-\u200D\uFEFF\u00A0]/g, '').trim();
  if (!rawText) {
    return {
      ok: false,
      httpStatus: 401,
      errorCode: 'OWNER_PASSCODE_REQUIRED',
      message: 'Code secret Propriétaire requis pour authentifier DRABO ARON / ARON73.'
    };
  }

  const sanitizedCandidate = sanitizeOwnerSecretValue(rawText);
  if (!safeEqual(rawText, envPasscode) && (!sanitizedCandidate || !safeEqual(sanitizedCandidate, envPasscode))) {
    return {
      ok: false,
      httpStatus: 401,
      errorCode: 'INVALID_OWNER_PASSCODE',
      message: 'Code secret Propriétaire invalide.'
    };
  }

  return { ok: true };
}

function createOwnerToken(): string {
  const payload = {
    sub: OWNER_EMAIL,
    alias: OWNER_ALIAS,
    role: 'ADMIN',
    vipPlan: 'ADMIN_LIFETIME',
    vipLifetime: true,
    iat: Date.now(),
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000,
  };
  const payloadB64 = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const sigB64 = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payloadB64).digest('base64url');
  return `${payloadB64}.${sigB64}`;
}

function extractOwnerTokenFromRequest(req: express.Request): string {
  const authHeader = String(req.headers.authorization || '').trim();
  if (authHeader.toLowerCase().startsWith('bearer ')) {
    const bearer = authHeader.slice(7).trim();
    if (bearer) return bearer;
  }
  for (const hName of ['x-owner-token', 'x-admin-token', 'x-auth-token'] as const) {
    const val = String(req.headers[hName] || '').trim();
    if (val) return val;
  }
  return '';
}

function verifyOwnerBearerToken(req: express.Request): { sub: string; alias: string; role: string; vipLifetime: boolean } | null {
  if (!ownerConfigured()) return null;
  const token = extractOwnerTokenFromRequest(req);
  if (!token || !token.includes('.')) return null;
  const parts = token.split('.');
  if (parts.length !== 2) return null;
  const [payloadB64, sigB64] = parts;
  if (!payloadB64 || !sigB64) return null;

  const expectedSigB64 = crypto.createHmac('sha256', SESSION_SIGNING_KEY).update(payloadB64).digest('base64url');
  if (!safeEqual(sigB64, expectedSigB64)) {
    return null;
  }

  try {
    const parsed = JSON.parse(Buffer.from(payloadB64, 'base64url').toString('utf8'));
    if (
      !parsed ||
      !safeEqual(String(parsed.sub || ''), OWNER_EMAIL) ||
      parsed.alias !== OWNER_ALIAS ||
      parsed.role !== 'ADMIN' ||
      parsed.vipLifetime !== true ||
      typeof parsed.exp !== 'number' ||
      parsed.exp <= Date.now()
    ) {
      return null;
    }
    return parsed;
  } catch {
    return null;
  }
}

function requireOwner(req: express.Request, res: express.Response, next: express.NextFunction) {
  if (!ownerConfigured()) {
    return res.status(503).json({
      status: 'ERROR',
      success: false,
      isOwner: false,
      isVip: false,
      role: 'USER',
      vipLifetime: false,
      error: 'OWNER_NOT_CONFIGURED',
      ...getOwnerAuthMeta(),
      message: 'Accès ADMIN refusé : aucun code secret OWNER_ACCESS_CODE configuré sur le serveur.'
    });
  }
  const session = verifyOwnerBearerToken(req);
  if (!session) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      isOwner: false,
      isVip: false,
      role: 'USER',
      vipLifetime: false,
      ...getOwnerAuthMeta(),
      message: 'Accès ADMIN refusé : authentification Propriétaire DRABO ARON / ARON73 (jeton Bearer) requise.'
    });
  }
  (req as any).ownerSession = session;
  return next();
}

function buildOwnerLifetimePayload(ownerToken?: string) {
  return {
    status: 'OK',
    success: true,
    verified: true,
    owner: true,
    isOwner: true,
    vip: true,
    isVip: true,
    role: 'ADMIN',
    adminRole: 'OWNER_ADMIN',
    badgeLabel: 'ADMIN',
    vipLabel: 'VIP ILLIMITÉ',
    vipStatus: 'ACTIVE_LIFETIME_ADMIN',
    vipUnlimited: true,
    lifetime: true,
    vipLifetime: true,
    vipPlan: 'ADMIN_LIFETIME',
    freeForOwner: true,
    paymentBypassed: true,
    requiresPayment: false,
    paymentRequired: false,
    codeRequired: false,
    dailyAnalysisLimit: null,
    unlimitedAnalyses: true,
    unlimitedVipAnalyses: true,
    unlimitedCoupons: true,
    fullAnalysisHistory: true,
    allCompetitionsUnlocked: true,
    adsDisabled: true,
    noAds: true,
    couponsUnlocked: true,
    analysesUnlocked: true,
    ownerPrivileges: {
      allMatchesAnalyses: true,
      poissonStatistics: true,
      last5FinishedAnalysis: true,
      probabilities1N2: true,
      doubleChance1X_X2_12: true,
      exactScores3: true,
      over15AndOver25: true,
      bothTeamsToScore: true,
      firstHalfOfficialOnly: true,
      unlimitedVipAnalyses: true,
      unlimitedCoupons: {
        securite: true,
        duo: true,
        trio: true,
      },
      fullAnalysisHistory: true,
      allFootballDataV4Competitions: true,
    },
    vipActiveUntil: null,
    ownerName: OWNER_NAME,
    ownerAlias: OWNER_ALIAS,
    ownerEmail: OWNER_EMAIL,
    ownerWalletPhone: OWNER_WALLET_PHONE,
    autoPaymentEnabled: false,
    autoPaymentTriggered: false,
    ...(ownerToken ? { ownerToken, token: ownerToken } : {}),
    message: 'Compte Propriétaire DRABO ARON / ARON73 authentifié : ADMIN & VIP ILLIMITÉ ACTIF À VIE — Analyses Poisson, 1N2, 1X/X2/12, 3 scores exacts, Over 1.5/2.5, BTTS, 1ère MT officielle, Coupons Sécurité/Duo/Trio et toutes compétitions API V4 100% gratuits et sans limite quotidienne (zéro publicité, zéro paiement). LA CONFIANCE RESTE.'
  };
}

const publicCorsOptions: cors.CorsOptions = {
  origin: '*',
  methods: ['GET', 'POST', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Accept', 'Authorization', 'X-Auth-Token', 'Cache-Control', 'Pragma', 'X-Requested-With'],
  exposedHeaders: ['Retry-After'],
  maxAge: 86400
};

const ALLOWED_AUTH_ORIGINS = new Set([
  'https://drabo73-we6c.onrender.com',
]);

function isAllowedAuthOrigin(origin?: string): boolean {
  if (!origin) return true;
  if (ALLOWED_AUTH_ORIGINS.has(origin)) return true;
  try {
    const u = new URL(origin);
    if (u.protocol === 'https:' && (u.hostname.endsWith('.run.app') || u.hostname.endsWith('.onrender.com'))) {
      return true;
    }
    if ((u.protocol === 'http:' || u.protocol === 'https:') && (u.hostname === 'localhost' || u.hostname === '127.0.0.1')) {
      return true;
    }
  } catch {
    return false;
  }
  return false;
}

const authCorsOptions: cors.CorsOptions = {
  origin: (origin, callback) => {
    if (isAllowedAuthOrigin(origin)) {
      callback(null, true);
    } else {
      callback(null, false);
    }
  },
  methods: ['GET', 'POST', 'PUT', 'PATCH', 'DELETE', 'OPTIONS'],
  allowedHeaders: ['Content-Type', 'Authorization', 'X-Auth-Token', 'X-Owner-Token', 'X-Admin-Token', 'X-VIP-Code', 'Accept'],
  exposedHeaders: ['Retry-After'],
  credentials: true,
  maxAge: 86400
};

const authCorsMiddleware = cors(authCorsOptions);
const publicCorsMiddleware = cors(publicCorsOptions);

app.use((req, res, next) => {
  if (
    req.path.startsWith('/api/owner') ||
    req.path.startsWith('/api/vip') ||
    req.path.startsWith('/api/fifa') ||
    req.path.startsWith('/api/auth') ||
    req.path.startsWith('/api/github')
  ) {
    return authCorsMiddleware(req, res, next);
  }
  return publicCorsMiddleware(req, res, next);
});

// Limite élargie uniquement pour l'import de captures d'écran (base64)
app.use('/api/analyses/screenshot', express.json({ limit: '10mb' }));
app.use(express.json({ limit: '2mb' }));
app.use(cookieParser());

// Garantir JSON + Cache-Control: no-store + en-têtes de sécurité sur TOUTES les routes /api/* (sans X-Frame-Options pour compatibilité iframe)
app.use('/api', (_req, res, next) => {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.type('application/json; charset=utf-8');
  next();
});

type SupportedPaymentMethod = 'ORANGE_MONEY' | 'WAVE' | 'MOOV_MONEY';

interface SubscriptionRequest {
  id: string;
  name: string;
  phone: string;
  plan: '7_DAYS' | '30_DAYS' | '90_DAYS';
  priceFCFA: number;
  paymentMethod: SupportedPaymentMethod;
  paymentReference?: string;
  transactionRef: string;
  proofNote?: string;
  proofFileName?: string;
  proofImageData?: string;
  proofSubmittedAt?: string;
  status: 'PENDING_VALIDATION' | 'APPROVED' | 'REJECTED';
  createdAt: string;
  reviewedAt?: string;
  adminNote?: string;
  issuedVipCode?: string;
}

interface VipUserRecord {
  id: string;
  name: string;
  phone: string;
  plan: '7_DAYS' | '30_DAYS' | '90_DAYS' | 'CUSTOM';
  durationDays: number;
  code: string;
  status: 'ACTIVE' | 'SUSPENDED';
  source: 'ADMIN_MANUAL' | SupportedPaymentMethod;
  subscriptionId?: string;
  note?: string;
  createdAt: string;
  expiresAt: string;
  updatedAt?: string;
}

interface PublishedCouponPick {
  matchName: string;
  competition?: string;
  pick: string;
  odds?: string;
}

interface PublishedVipCoupon {
  id: string;
  title: string;
  category: 'SECURITE' | 'DUO' | 'TRIO' | 'VIP_GOLD' | 'CORNERS_VIP';
  picks: PublishedCouponPick[];
  totalOdds?: string;
  note?: string;
  dateKey: string;
  publishedBy: string;
  createdAt: string;
}

function resolveVipStoreFile(): string {
  const explicitFile = String(process.env.VIP_STORE_PATH || '').trim();
  if (explicitFile) {
    return path.resolve(explicitFile);
  }
  const configuredDir = String(
    process.env.DATA_DIR ||
    process.env.VIP_DATA_DIR ||
    process.env.RENDER_DISK_PATH ||
    ''
  ).trim();
  const baseDir = configuredDir ? path.resolve(configuredDir) : path.resolve(__dirname, 'data');
  return path.join(baseDir, 'drabo73_vip_store_v4.json');
}

const VIP_STORE_FILE = resolveVipStoreFile();

function loadVipStore(): {
  subscriptions: SubscriptionRequest[];
  vipUsers: VipUserRecord[];
  publishedCoupons: PublishedVipCoupon[];
  trackedCoupons: TrackedCouponRecord[];
} {
  try {
    if (fs.existsSync(VIP_STORE_FILE)) {
      const parsed = JSON.parse(fs.readFileSync(VIP_STORE_FILE, 'utf8'));
      return {
        subscriptions: Array.isArray(parsed?.subscriptions) ? parsed.subscriptions : [],
        vipUsers: Array.isArray(parsed?.vipUsers) ? parsed.vipUsers : [],
        publishedCoupons: Array.isArray(parsed?.publishedCoupons) ? parsed.publishedCoupons : [],
        trackedCoupons: Array.isArray(parsed?.trackedCoupons) ? parsed.trackedCoupons : [],
      };
    }
  } catch {
    // Ignorer fichier corrompu
  }
  return { subscriptions: [], vipUsers: [], publishedCoupons: [], trackedCoupons: [] };
}

function saveVipStore() {
  try {
    const dir = path.dirname(VIP_STORE_FILE);
    if (!fs.existsSync(dir)) {
      fs.mkdirSync(dir, { recursive: true, mode: 0o700 });
    }
    const tmpTarget = `${VIP_STORE_FILE}.tmp.${process.pid}`;
    fs.writeFileSync(
      tmpTarget,
      JSON.stringify({ subscriptions, vipUsers, publishedCoupons, trackedCoupons }, null, 2),
      { encoding: 'utf8', mode: 0o600 }
    );
    fs.renameSync(tmpTarget, VIP_STORE_FILE);
  } catch {
    // Repli mémoire si système en lecture seule
  }
}

function getPlanDurationDays(plan: string): number {
  if (plan === '7_DAYS' || plan === '7d') return 7;
  if (plan === '90_DAYS' || plan === '90d') return 90;
  return 30;
}

function generateVipCode(): string {
  return `D73-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
}

function getOuagaDateKeyNow(): string {
  try {
    return new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Ouagadougou',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(new Date());
  } catch {
    return new Date().toISOString().slice(0, 10);
  }
}

// Stockage sans données de démonstration
const initialVipStore = loadVipStore();
const subscriptions: SubscriptionRequest[] = initialVipStore.subscriptions;
const vipUsers: VipUserRecord[] = initialVipStore.vipUsers;
const publishedCoupons: PublishedVipCoupon[] = initialVipStore.publishedCoupons;
const trackedCoupons: TrackedCouponRecord[] = initialVipStore.trackedCoupons;

let backtestWarmInFlight = false;
function maybeWarmBacktestCalibrationInBackground() {
  if (process.env.NODE_ENV === 'test' || backtestWarmInFlight) return;
  const current = footballService.getLatestBacktestCalibrationSnapshot();
  if (current?.available) return;
  backtestWarmInFlight = true;
  footballService.getModelBacktestReport({ bypassCache: false })
    .catch(() => {})
    .finally(() => {
      backtestWarmInFlight = false;
    });
}

function persistCouponSnapshots(
  dateKey: string,
  internalSnapshots: { securite: any[]; duo: any[]; trio: any[] },
  backtestAvailable: boolean,
) {
  let changed = false;
  const entries: Array<{ category: TrackedCouponRecord['category']; title: string; picks: any[] }> = [
    { category: 'SECURITE', title: `Coupon Sécurité ${dateKey}`, picks: internalSnapshots.securite || [] },
    { category: 'DUO', title: `Coupon Duo ${dateKey}`, picks: internalSnapshots.duo || [] },
    { category: 'TRIO', title: `Coupon Trio ${dateKey}`, picks: internalSnapshots.trio || [] },
  ];
  for (const e of entries) {
    const rec = buildTrackedCouponRecord({
      category: e.category,
      title: e.title,
      dateKey,
      picks: e.picks,
      backtestAvailable,
    });
    if (!rec) continue;
    if (!trackedCoupons.some((existing) => existing.signature === rec.signature)) {
      trackedCoupons.unshift(rec);
      changed = true;
    }
  }
  if (trackedCoupons.length > 300) {
    trackedCoupons.splice(300);
    changed = true;
  }
  if (changed) saveVipStore();
}

// ================= API ROUTES =================

/**
 * Diagnostic et Statut du Serveur DRABO73 VIP PRONOS V4.0.4
 */
app.get('/api/status', async (req, res) => {
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true' || req.query.bypassCache === 'true';
    const apiDiagnostic = await footballService.checkApiStatus({ bypassCache });
    const todayStr = footballService.formatOuagadougouDate(new Date());

    const authMeta = getOwnerAuthMeta();
    const ownerSession = verifyOwnerBearerToken(req);
    const isOwner = Boolean(ownerSession);

    const cornersStatus = footballService.getCornersProviderStatus();
    const burkinaStatus = burkinaFasoService.getBurkinaStatusSummary();

    res.json({
      status: 'OK',
      success: true,
      app: 'DRABO73 VIP PRONOS',
      application: 'DRABO73 VIP PRONOS',
      slogan: 'LA CONFIANCE RESTE',
      version: '4.0.7',
      server: 'server.ts',
      backendEntry: 'server.ts',
      entrypoint: process.env.DRABO_LAUNCHER === 'server.js' ? 'server.js -> server.ts' : 'server.ts',
      inclusiveDates: true,
      date: todayStr,
      today: todayStr,
      localTimeOuagadougou: footballService.formatOuagadougouTime(new Date()),
      timezone: 'Africa/Ouagadougou',
      footballTokenConfigured: !!apiDiagnostic.footballTokenConfigured,
      apiFootballConfigured: !!cornersStatus.configured,
      apiFootballConnected: cornersStatus.connected,
      apiFootballStatusLabel: cornersStatus.statusLabel,
      apiFootballLastErrorCode: cornersStatus.errorCode || null,
      envPresence: {
        FOOTBALL_DATA_API_KEY: Boolean(process.env.FOOTBALL_DATA_API_KEY && process.env.FOOTBALL_DATA_API_KEY.trim().length > 0),
        API_FOOTBALL_KEY: Boolean(process.env.API_FOOTBALL_KEY && process.env.API_FOOTBALL_KEY.trim().length > 0),
        BURKINA_FOOTBALL_API_KEY: Boolean(process.env.BURKINA_FOOTBALL_API_KEY && process.env.BURKINA_FOOTBALL_API_KEY.trim().length > 0),
        PANDASCORE_API_KEY: Boolean(
          (process.env.PANDASCORE_API_KEY && process.env.PANDASCORE_API_KEY.trim().length > 0) ||
          (process.env.PANDA_SCORE_API_KEY && process.env.PANDA_SCORE_API_KEY.trim().length > 0) ||
          (process.env.PANDASCORE_TOKEN && process.env.PANDASCORE_TOKEN.trim().length > 0)
        ),
        OWNER_ACCESS_CODE: Boolean(process.env.OWNER_ACCESS_CODE && process.env.OWNER_ACCESS_CODE.trim().length > 0),
      },
      ownerName: OWNER_NAME,
      ownerAlias: OWNER_ALIAS,
      autoPaymentEnabled: false,
      ownerLifetimeVip: true,
      vipStoragePersistent: !VIP_STORE_FILE.startsWith('/tmp/'),
      isOwner,
      owner: isOwner,
      isVip: isOwner,
      role: isOwner ? 'ADMIN' : 'USER',
      vipPlan: isOwner ? 'ADMIN_LIFETIME' : 'PUBLIC',
      vipLifetime: isOwner,
      paymentBypassed: isOwner,
      requiresPayment: !isOwner,
      vipActiveUntil: null,
      ...authMeta,
      serverTime: new Date().toISOString(),
      renderServerUrl: 'https://drabo73-we6c.onrender.com',
      corsEnabled: true,
      footballData: {
        hasKey: !!apiDiagnostic.footballTokenConfigured,
        ...apiDiagnostic
      },
      apiFootball: {
        configured: cornersStatus.configured,
        connected: cornersStatus.connected,
        statusLabel: cornersStatus.statusLabel,
        errorCode: cornersStatus.errorCode || null,
        lastErrorCode: cornersStatus.cacheStats?.lastErrorCode || null,
        tokenFingerprint: cornersStatus.tokenFingerprint || null,
        keyLength: cornersStatus.keyLength || 0,
        hasStrayWhitespace: cornersStatus.hasStrayWhitespace || false,
        burkinaCode: burkinaStatus?.code || 'BF1'
      }
    });
  } catch (err: any) {
    res.status(500).json({
      status: 'ERROR',
      success: false,
      message: err?.message || 'Erreur interne du serveur'
    });
  }
});

/**
 * Vérification de santé & diagnostic serveur (/api/health)
 */
function resolveFrontendBuildPath(): string {
  const candidates = [
    path.resolve(__dirname, 'dist', 'public'),
    path.resolve(__dirname, 'dist'),
    path.resolve(process.cwd(), 'dist', 'public'),
    path.resolve(process.cwd(), 'dist'),
  ];
  for (const candidate of candidates) {
    if (fs.existsSync(path.join(candidate, 'index.html'))) {
      return candidate;
    }
  }
  return path.resolve(__dirname, 'dist');
}

let renderWarmUpState: 'idle' | 'warming' | 'ready' | 'error' = 'idle';
let renderWarmUpLastCompletedAt: string | null = null;
let renderWarmUpCounts: { competitions: number | null; upcomingMatches: number | null } = {
  competitions: null,
  upcomingMatches: null
};

app.get('/api/health', (_req, res) => {
  const activeDist = resolveFrontendBuildPath();
  const frontendBuilt = fs.existsSync(path.join(activeDist, 'index.html'));
  const authMeta = getOwnerAuthMeta();

  res.json({
    status: 'OK',
    success: true,
    app: 'DRABO73 VIP PRONOS',
    application: 'DRABO73 VIP PRONOS',
    slogan: 'LA CONFIANCE RESTE',
    version: '4.0.7',
    labEngineVersion: LAB_ENGINE_VERSION,
    backendEntry: 'server.ts',
    entrypoint: process.env.DRABO_LAUNCHER === 'server.js' ? 'server.js -> server.ts' : 'server.ts',
    server: 'server.ts',
    ownerName: OWNER_NAME,
    ownerAlias: OWNER_ALIAS,
    autoPaymentEnabled: false,
    ownerLifetimeVip: true,
    vipStoragePersistent: !VIP_STORE_FILE.startsWith('/tmp/'),
    ...authMeta,
    uptimeSeconds: Math.round(process.uptime()),
    serverTime: new Date().toISOString(),
    warmUpState: renderWarmUpState,
    warmUpLastCompletedAt: renderWarmUpLastCompletedAt,
    warmUpCounts: renderWarmUpCounts,
    frontendBuilt,
    frontendPath: path.relative(__dirname, activeDist) || 'dist',
    routes: [
      '/api/status',
      '/api/health',
      '/api/matches',
      '/api/matches/today',
      '/api/matches/upcoming',
      '/api/matches/history',
      '/api/competitions',
      '/api/football-diagnostic',
      '/api/analyses',
      '/api/analyses/custom',
      '/api/analyses/screenshot',
      '/api/analyses/screenshot/status',
      '/api/lab/match/:matchId',
      '/api/lab/analyze',
      '/api/lab/sources-status',
      '/api/lab/backtest',
      '/api/github/render-status',
      '/api/custom-analysis',
      '/api/analyses/:matchId',
      '/api/teams/search',
      '/api/corners/status',
      '/api/corners/diagnostic',
      '/api/standings',
      '/api/team-intel/search',
      '/api/team-intel/manual',
      '/api/team-intel/manual/h2h',
      '/api/team-intel/team/:teamId',
      '/api/team-intel/compare',
      '/api/exact-scores/board',
      '/api/exact-scores/history',
      '/api/exact-scores/match/:matchId',
      '/api/exact-scores/comparisons',
      '/api/exact-scores/track/:matchId',
      '/api/owner/access',
      '/api/owner/verify',
      '/api/vip/owner-status',
      '/api/vip/owner-verify',
      '/api/vip/coupons',
      '/api/vip/coupons/performance',
      '/api/vip/coupons/settle',
      '/api/vip/ranking',
      '/api/backtest',
      '/api/backtest/v3',
      '/api/backtest/v4',
      '/api/backtest/v5',
      '/api/vip/payment-methods',
      '/api/vip/subscribe',
      '/api/vip/activate-code',
      '/api/vip/subscriptions',
      '/api/vip/subscriptions/:id/proof',
      '/api/vip/admin/approve',
      '/api/vip/admin/subscriptions/:id',
      '/api/vip/admin/users',
      '/api/vip/admin/users/:id',
      '/api/fifa/status',
      '/api/fifa/diagnostic',
      '/api/fifa/matches',
      '/api/fifa/matches/upcoming',
      '/api/fifa/matches/running',
      '/api/fifa/matches/past',
      '/api/fifa/matches/:matchId',
      '/api/fifa/players',
      '/api/fifa/competitions',
      '/api/fifa/history',
      '/api/fifa/overview',
      '/api/burkina/status',
      '/api/burkina/diagnostic',
      '/api/burkina/matches',
      '/api/burkina/analyses'
    ]
  });
});

app.get('/health', (_req, res) => res.redirect(307, '/api/health'));

function sendApiError(res: express.Response, statusCode: number, payload: any) {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  if (statusCode === 429) {
    const retrySec = Number(payload?.retryAfterSeconds) > 0 ? Math.ceil(Number(payload.retryAfterSeconds)) : 60;
    res.setHeader('Retry-After', String(retrySec));
  }
  return res.status(statusCode).json(payload);
}

function sendMatchesJson(res: express.Response, result: any, endpointLabel: string) {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  if (!result || typeof result !== 'object') {
    return res.status(502).json({
      status: 'ERROR',
      success: false,
      httpStatus: 502,
      error: 'INVALID_SERVICE_RESPONSE',
      message: `Réponse interne invalide sur ${endpointLabel}.`,
      matches: []
    });
  }
  if (result.status === 'ERROR') {
    const statusCode = Number(result.httpStatus) || 502;
    return sendApiError(res, statusCode, {
      ...result,
      status: 'ERROR',
      success: false,
      matches: Array.isArray(result.matches) ? result.matches : []
    });
  }
  const matchesList = Array.isArray(result.matches) ? result.matches : [];
  return res.status(200).json({
    ...result,
    status: 'OK',
    success: true,
    total: matchesList.length,
    matches: matchesList
  });
}

/**
 * Diagnostic détaillé football-data.org v4 (/api/football-diagnostic)
 */
app.get('/api/football-diagnostic', async (req, res) => {
  try {
    const rawTeams = req.query.teamIds ? String(req.query.teamIds) : '';
    const teamIds = rawTeams
      ? rawTeams.split(',').map((s) => s.trim()).filter(Boolean)
      : undefined;
    const probeTeams = req.query.probeTeams === 'true' || req.query.probeTeams === '1';
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true' || req.query.bypassCache === 'true';
    const diag = await footballService.getFootballDiagnostic({ teamIds, probeTeams, bypassCache });
    const statusCode = diag.status === 'OK' ? 200 : (diag.httpStatus || 503);
    if (statusCode !== 200) return sendApiError(res, statusCode, diag);
    return res.status(200).json(diag);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      message: err?.message || 'Erreur lors du diagnostic football-data.org'
    });
  }
});

/**
 * Matchs réels du jour (/api/matches)
 */
app.get('/api/matches', async (req, res) => {
  try {
    const result = await footballService.getRealMatches(req.query);
    return sendMatchesJson(res, result, '/api/matches');
  } catch (err: any) {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/json; charset=utf-8');
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la récupération des matchs',
      matches: []
    });
  }
});

/**
 * Alias explicite pour les matchs réels du jour (/api/matches/today)
 * Placé AVANT /api/matches/:id pour éviter HTTP 400 INVALID_MATCH_ID sur "today".
 */
app.get('/api/matches/today', async (req, res) => {
  try {
    const result = await footballService.getRealMatches({ ...req.query, date: undefined });
    return sendMatchesJson(res, result, '/api/matches/today');
  } catch (err: any) {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/json; charset=utf-8');
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la récupération des matchs du jour',
      matches: []
    });
  }
});

/**
 * Matchs à venir sur 7 jours (/api/matches/upcoming)
 */
app.get('/api/matches/upcoming', async (req, res) => {
  try {
    const result = await footballService.getUpcomingMatches(req.query);
    return sendMatchesJson(res, result, '/api/matches/upcoming');
  } catch (err: any) {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/json; charset=utf-8');
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la récupération des matchs à venir',
      matches: []
    });
  }
});

/**
 * Découverte mondiale automatique des compétitions accessibles via football-data.org V4 (/api/competitions)
 * Supporte ?continent=..., ?country=..., ?refresh=1 (clé API exclusivement côté serveur).
 */
app.get('/api/competitions', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const continent = typeof req.query.continent === 'string' ? req.query.continent : undefined;
    const country = typeof req.query.country === 'string' ? req.query.country : undefined;
    const result: any = await footballService.getAccessibleCompetitions({ bypassCache, continent, country });
    const statusCode = result?.status === 'OK' ? 200 : result?.httpStatus || 503;
    return res.status(statusCode).json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la découverte des compétitions mondiales',
      competitions: []
    });
  }
});

/**
 * Historique des matchs des 14 derniers jours (/api/matches/history)
 */
app.get('/api/matches/history', async (req, res) => {
  try {
    const result = await footballService.getHistoryMatches(req.query);
    return sendMatchesJson(res, result, '/api/matches/history');
  } catch (err: any) {
    res.setHeader('Cache-Control', 'no-store');
    res.type('application/json; charset=utf-8');
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la récupération de l\'historique',
      matches: []
    });
  }
});

/**
 * Détail et Head-to-Head d'un match (/api/matches/:id)
 */
app.get('/api/matches/:id', async (req, res) => {
  try {
    const matchId = String(req.params.id || '').trim();
    if (!footballService.isValidNumericId(matchId)) {
      return res.status(400).json({
        status: 'ERROR',
        success: false,
        error: 'INVALID_MATCH_ID',
        message: `Identifiant match invalide (${matchId}). Un entier positif est requis.`
      });
    }
    const result = await footballService.getMatchHeadToHead(matchId);
    if (result.status === 'ERROR' && result.httpStatus) {
      return sendApiError(res, result.httpStatus, result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la récupération du match'
    });
  }
});

/**
 * Analyses statistiques Poisson calculées STRICTEMENT à partir des matchs réels et des 5 derniers matchs terminés
 */
async function handleBulkAnalysesRequest(req: express.Request, res: express.Response) {
  try {
    const isOwner = Boolean(verifyOwnerBearerToken(req));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true' || req.query.bypassCache === 'true';
    if (req.query.matchId !== undefined) {
      const requestedMatchId = String(req.query.matchId || '').trim();
      if (!footballService.isValidNumericId(requestedMatchId)) {
        return res.status(400).json({
          status: 'ERROR',
          success: false,
          error: 'INVALID_MATCH_ID',
          message: `Identifiant match invalide (${requestedMatchId}). Un identifiant numérique positif est requis.`
        });
      }
      const singleResult = await footballService.analyzeMatchById(requestedMatchId, { bypassCache });
      if (singleResult.status === 'ERROR') {
        return sendApiError(res, singleResult.httpStatus || 503, singleResult);
      }
      return res.json({
        ...singleResult,
        ...(isOwner ? {
          isOwner: true,
          role: 'ADMIN',
          vipPlan: 'ADMIN_LIFETIME',
          vipLifetime: true,
          unlimitedAnalyses: true,
          dailyAnalysisLimit: null,
          adsDisabled: true,
          requiresPayment: false,
          paymentBypassed: true
        } : {})
      });
    }

    const rawLimit = String(req.query.limit || '').trim().toLowerCase();
    const maxAllowed = 200;
    const requestedLimit = rawLimit === 'all' ? maxAllowed : (Number(req.query.limit) || (isOwner ? 200 : 120));
    const limit = Math.min(maxAllowed, Math.max(1, requestedLimit));
    const rawDays = Number(req.query.days);
    const days = Number.isFinite(rawDays) && rawDays >= 1 && rawDays <= 30 ? Math.floor(rawDays) : 10;
    const result = await footballService.getBulkAnalyses(limit, { bypassCache, days });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json({
      ...result,
      ...(isOwner ? {
        isOwner: true,
        role: 'ADMIN',
        vipPlan: 'ADMIN_LIFETIME',
        vipLifetime: true,
        unlimitedAnalyses: true,
        dailyAnalysisLimit: null,
        adsDisabled: true,
        requiresPayment: false,
        paymentBypassed: true,
        allCompetitionsUnlocked: true
      } : {})
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err.message || 'Erreur lors du calcul des analyses Poisson'
    });
  }
}

app.get('/api/analyses', handleBulkAnalysesRequest);
app.get('/api/analysis', handleBulkAnalysesRequest);

/**
 * Classement statistique VIP des meilleurs pronostics réels (/api/vip/ranking)
 * Zéro cote inventée, zéro garantie de gain, marquage explicite des données insuffisantes.
 */
app.get('/api/vip/ranking', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const limit = Number(req.query.limit) || 20;
    const risk = typeof req.query.risk === 'string' ? req.query.risk : undefined;
    const days = Number(req.query.days) || 10;
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const result = await footballService.getVipRankings({ limit, risk, days, bypassCache });
    if (result.status === 'ERROR') {
      return sendApiError(res, (result as any).httpStatus || 503, result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors du calcul du classement VIP.'
    });
  }
});

/**
 * Backtest chronologique walk-forward sans fuite future (/api/backtest)
 * Compare Baseline, V1 (5M brut), V2 (10M pondéré Dixon-Coles) et V3 (Ensemble appris + Calibration Train/Val/Test).
 */
app.get('/api/backtest', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const rawComps = typeof req.query.competitions === 'string' ? req.query.competitions : '';
    const competitions = rawComps
      ? rawComps.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
      : undefined;
    const result = await footballService.getModelBacktestReport({ bypassCache, competitions });
    if (result.status === 'ERROR') {
      return sendApiError(res, (result as any).httpStatus || 503, result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de l’exécution du backtest.'
    });
  }
});

/**
 * Alias direct du rapport V3 Train / Validation / Test (/api/backtest/v3)
 */
app.get('/api/backtest/v3', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const rawComps = typeof req.query.competitions === 'string' ? req.query.competitions : '';
    const competitions = rawComps
      ? rawComps.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
      : undefined;
    const result: any = await footballService.getModelBacktestReport({ bypassCache, competitions });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json({
      status: 'OK',
      success: true,
      source: result.source,
      competitionsRequested: result.competitionsRequested,
      cacheHit: result.cacheHit,
      ...(result.engineV3Backtest || {})
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de l’exécution du backtest V3.'
    });
  }
});

/**
 * Alias direct du rapport V4 (calibration indépendante par marché + IC 95% + V2/V3/V4) (/api/backtest/v4)
 */
app.get('/api/backtest/v4', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const rawComps = typeof req.query.competitions === 'string' ? req.query.competitions : '';
    const competitions = rawComps
      ? rawComps.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
      : undefined;
    const result: any = await footballService.getModelBacktestReport({ bypassCache, competitions });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json({
      status: 'OK',
      success: true,
      source: result.source,
      competitionsRequested: result.competitionsRequested,
      cacheHit: result.cacheHit,
      ...(result.engineV4Backtest || {})
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de l’exécution du backtest V4.'
    });
  }
});

/**
 * Alias direct du rapport V5 Expert (multi-fenêtres W1/W2/W3 + V2/V3/V4/V5 + routage marché) (/api/backtest/v5)
 */
app.get('/api/backtest/v5', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const rawComps = typeof req.query.competitions === 'string' ? req.query.competitions : '';
    const competitions = rawComps
      ? rawComps.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean)
      : undefined;
    const result: any = await footballService.getModelBacktestReport({ bypassCache, competitions });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json({
      status: 'OK',
      success: true,
      source: result.source,
      competitionsRequested: result.competitionsRequested,
      cacheHit: result.cacheHit,
      ...(result.engineV5Backtest || {})
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de l’exécution du backtest V5.'
    });
  }
});

/**
 * Recherche officielle d'équipes sur football-data.org API V4 (/api/teams/search?q=...)
 */
app.get('/api/teams/search', async (req, res) => {
  try {
    const q = String(req.query.q || req.query.query || '').trim();
    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 10));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const result = await footballService.searchTeams(q, { limit, bypassCache });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 400, result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de la recherche des équipes.',
      teams: []
    });
  }
});

/**
 * Analyse personnalisée entre deux équipes saisies manuellement (/api/analyses/custom)
 */
async function handleCustomAnalysisRequest(req: express.Request, res: express.Response) {
  try {
    const isOwner = Boolean(verifyOwnerBearerToken(req));
    const src = req.method === 'POST' ? (req.body || {}) : (req.query || {});
    const home = String(src.home || src.homeTeam || '').trim();
    const away = String(src.away || src.awayTeam || '').trim();
    const homeId = src.homeId ?? src.homeTeamId ?? null;
    const awayId = src.awayId ?? src.awayTeamId ?? null;
    const homeAliases = Array.isArray(src.homeAliases) ? src.homeAliases : [];
    const awayAliases = Array.isArray(src.awayAliases) ? src.awayAliases : [];
    const competitionHint = src.competitionHint ? String(src.competitionHint).trim().toUpperCase() : null;
    const bypassCache = src.refresh === '1' || src.refresh === 'true' || src.refresh === true || src.bypassCache === true;

    const result: any = await footballService.analyzeCustomMatchup(
      { home, away, homeId, awayId, homeAliases, awayAliases, competitionHint },
      { bypassCache }
    );
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json({
      ...result,
      ...(isOwner ? {
        isOwner: true,
        role: 'ADMIN',
        vipPlan: 'ADMIN_LIFETIME',
        vipLifetime: true,
        unlimitedAnalyses: true,
        dailyAnalysisLimit: null,
        adsDisabled: true,
        requiresPayment: false,
        paymentBypassed: true
      } : {})
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err?.message || 'Erreur lors de l’analyse personnalisée.'
    });
  }
}

app.get('/api/analyses/custom', handleCustomAnalysisRequest);
app.post('/api/analyses/custom', handleCustomAnalysisRequest);
app.get('/api/analysis/custom', handleCustomAnalysisRequest);
app.post('/api/analysis/custom', handleCustomAnalysisRequest);
app.get('/api/custom-analysis', handleCustomAnalysisRequest);
app.post('/api/custom-analysis', handleCustomAnalysisRequest);

/**
 * Analyse complète à partir d'une capture d'écran de match (/api/analyses/screenshot)
 * 1. Lecture OCR stricte côté serveur (Gemini Vision, zéro donnée inventée).
 * 2. Tentative d'analyse officielle sur ce serveur via footballService.analyzeCustomMatchup.
 * 3. Si FOOTBALL_DATA_API_KEY n'est pas définie localement, renvoie EXTRACTED_ONLY afin que
 *    le client interroge immédiatement le serveur Render configuré (/api/analyses/custom).
 */
/**
 * État transparent du moteur OCR capture d'écran (aucun secret exposé).
 */
app.get('/api/analyses/screenshot/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    status: 'OK',
    success: true,
    ocr: getScreenshotOcrStatus(),
  });
});

app.post('/api/analyses/screenshot', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const isOwner = Boolean(verifyOwnerBearerToken(req));
    const body = req.body || {};
    const forceRefresh = body.forceRefresh === true || body.forceRefresh === '1' || body.forceRefresh === 'true';
    const extraction = await extractMatchFromScreenshot({
      dataUrl: body.dataUrl,
      imageBase64: body.imageBase64,
      mimeType: body.mimeType,
      forceRefresh,
    });

    if (extraction.ok === false) {
      if (extraction.httpStatus === 429 && extraction.retryAfterSeconds) {
        res.setHeader('Retry-After', String(extraction.retryAfterSeconds));
      }
      return res.status(extraction.httpStatus).json({
        status: 'ERROR',
        success: false,
        error: extraction.error,
        message: extraction.message,
        retryAfterSeconds: extraction.retryAfterSeconds ?? null,
        cooldownUntilUtc: extraction.cooldownUntilUtc ?? null,
        quotaKind: extraction.quotaKind ?? null,
        fallbackAttempted: Boolean(extraction.fallbackAttempted),
        ocrStatus: getScreenshotOcrStatus(),
      });
    }

    const { extracted, model, fromCache, fallbackUsed, imageHash } = extraction;
    if (!extracted.isFootballMatch || !extracted.homeTeam || !extracted.awayTeam) {
      return res.status(200).json({
        status: 'EXTRACTION_INCOMPLETE',
        success: false,
        error: !extracted.isFootballMatch ? 'NOT_A_FOOTBALL_MATCH' : 'TEAMS_NOT_READABLE',
        extracted,
        model,
        fromCache,
        fallbackUsed,
        imageHash,
        message: !extracted.isFootballMatch
          ? 'Cette image ne semble pas montrer clairement un match de football entre deux équipes.'
          : 'Impossible de lire distinctement les deux équipes sur cette capture. Importez une capture plus nette, relancez la lecture OCR ou saisissez les équipes manuellement.',
      });
    }

    const autoAnalyze = body.autoAnalyze !== false;
    const bypassCache = body.refresh === true || body.refresh === '1' || body.bypassCache === true;

    if (!autoAnalyze) {
      return res.json({
        status: 'EXTRACTED_ONLY',
        success: true,
        extracted,
        model,
        fromCache,
        fallbackUsed,
        imageHash,
        needsClientAnalysis: true,
        analysisResult: null,
      });
    }

    const analysisResult: any = await footballService.analyzeCustomMatchup(
      {
        home: extracted.homeTeam,
        away: extracted.awayTeam,
        homeAliases: extracted.homeTeamAliases,
        awayAliases: extracted.awayTeamAliases,
        competitionHint: extracted.competitionCodeHint,
      },
      { bypassCache }
    );

    if (analysisResult?.error === 'API_KEY_MISSING') {
      return res.json({
        status: 'EXTRACTED_ONLY',
        success: true,
        extracted,
        model,
        fromCache,
        fallbackUsed,
        imageHash,
        needsClientAnalysis: true,
        analysisResult: null,
        serverNote:
          'Capture lue avec succès. Recherche automatique des statistiques officielles en cours via le serveur Render.',
      });
    }

    return res.json({
      status: analysisResult?.status || 'OK',
      success: Boolean(analysisResult?.success),
      extracted,
      model,
      fromCache,
      fallbackUsed,
      imageHash,
      needsClientAnalysis: false,
      analysisResult,
      ...(isOwner
        ? {
            isOwner: true,
            role: 'ADMIN',
            vipPlan: 'ADMIN_LIFETIME',
            vipLifetime: true,
            unlimitedAnalyses: true,
            dailyAnalysisLimit: null,
            adsDisabled: true,
            requiresPayment: false,
            paymentBypassed: true,
          }
        : {}),
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SCREENSHOT_ANALYSIS_ERROR',
      message: err?.message || 'Erreur interne lors de l’analyse de la capture d’écran.',
    });
  }
});

// ================= LABORATOIRE VIP : 7 MOTEURS INDÉPENDANTS, COMPARATEUR & RAPPORT COMBINÉ =================
const labBacktestCache = new Map<string, { ts: number; payload: any }>();
const LAB_BACKTEST_CACHE_TTL_MS = 15 * 60 * 1000;

function parseOptionalRealOdds(raw: any): RealOddsInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const odd1 = Number(raw.odd1);
  const oddX = Number(raw.oddX);
  const odd2 = Number(raw.odd2);
  if (!Number.isFinite(odd1) || !Number.isFinite(oddX) || !Number.isFinite(odd2)) return null;
  if (odd1 <= 1.01 || oddX <= 1.01 || odd2 <= 1.01) return null;
  if (odd1 > 1000 || oddX > 1000 || odd2 > 1000) return null;
  return {
    odd1,
    oddX,
    odd2,
    bookmaker: typeof raw.bookmaker === 'string' && raw.bookmaker.trim() ? raw.bookmaker.trim().slice(0, 60) : undefined,
    capturedAtUtc: typeof raw.capturedAtUtc === 'string' && raw.capturedAtUtc.trim() ? raw.capturedAtUtc.trim().slice(0, 40) : undefined,
  };
}

function parseOptionalRealXg(raw: any): RealXgInput | null {
  if (!raw || typeof raw !== 'object') return null;
  const homeXgFor = Number(raw.homeXgFor);
  const homeXgAgainst = Number(raw.homeXgAgainst);
  const awayXgFor = Number(raw.awayXgFor);
  const awayXgAgainst = Number(raw.awayXgAgainst);
  if (
    !Number.isFinite(homeXgFor) ||
    !Number.isFinite(homeXgAgainst) ||
    !Number.isFinite(awayXgFor) ||
    !Number.isFinite(awayXgAgainst)
  ) {
    return null;
  }
  if (homeXgFor < 0 || homeXgAgainst < 0 || awayXgFor < 0 || awayXgAgainst < 0) return null;
  if (homeXgFor > 10 || homeXgAgainst > 10 || awayXgFor > 10 || awayXgAgainst > 10) return null;
  const sample = raw.matchesSample !== undefined ? Number(raw.matchesSample) : undefined;
  return {
    homeXgFor,
    homeXgAgainst,
    awayXgFor,
    awayXgAgainst,
    matchesSample: sample !== undefined && Number.isFinite(sample) && sample > 0 ? Math.min(200, Math.round(sample)) : undefined,
    source: typeof raw.source === 'string' && raw.source.trim() ? raw.source.trim().slice(0, 80) : undefined,
  };
}

async function collectFinishedMatchesForLab(options: {
  bypassCache?: boolean;
  competitionCode?: string | null;
  competitions?: string[];
  extraMatches?: any[];
}): Promise<{ ok: true; matches: any[] } | { ok: false; httpStatus: number; error: string; message: string }> {
  const bypassCache = Boolean(options.bypassCache);
  const historyRes: any = await footballService.getHistoryMatches({ bypassCache });
  if (historyRes?.status === 'ERROR' && !(options.extraMatches && options.extraMatches.length > 0)) {
    return {
      ok: false,
      httpStatus: historyRes.httpStatus || 503,
      error: historyRes.error || 'HISTORY_UNAVAILABLE',
      message: historyRes.message || 'Impossible de charger les matchs officiels terminés.',
    };
  }

  const combined: any[] = [];
  const seen = new Set<string>();
  const pushAll = (arr: any[]) => {
    for (const m of arr || []) {
      if (!m || m.status !== 'FINISHED') continue;
      const key = m.id
        ? `id:${m.id}`
        : `${m.utcDate || ''}|${m.homeTeam?.id || m.homeTeam?.name || ''}|${m.awayTeam?.id || m.awayTeam?.name || ''}`;
      if (seen.has(key)) continue;
      seen.add(key);
      combined.push(m);
    }
  };
  pushAll(historyRes?.matches || []);
  pushAll(options.extraMatches || []);

  const requestedComps: string[] = [];
  if (options.competitionCode) {
    requestedComps.push(String(options.competitionCode).trim().toUpperCase());
  }
  if (Array.isArray(options.competitions)) {
    for (const c of options.competitions) {
      const code = String(c || '').trim().toUpperCase();
      if (code && !requestedComps.includes(code)) requestedComps.push(code);
    }
  }
  if (requestedComps.length === 0) {
    requestedComps.push('PL', 'PD', 'SA', 'ELC', 'BL1', 'FL1');
  }

  let liveCalls = 0;
  for (const code of requestedComps.slice(0, 6)) {
    const snap = footballService.getRateLimitSnapshot();
    if (snap.cooldownActive) break;
    try {
      const compRes: any = await footballService.fetchCompetitionFinishedMatches(code, { bypassCache });
      if (compRes?.status === 'OK') {
        pushAll(compRes.matches || []);
      }
      if (!compRes?.cacheHit) {
        liveCalls++;
        if (liveCalls >= 3) break;
      }
    } catch {
      // Ne jamais faire échouer toute l'analyse si une ligue secondaire est indisponible
    }
  }

  return { ok: true, matches: combined };
}

/**
 * GET /api/lab/match/:matchId
 * Analyse multi-moteurs (7 moteurs indépendants + comparateur + rapport final combiné) sur un match officiel.
 */
app.get('/api/lab/match/:matchId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const matchId = String(req.params.matchId || '').trim();
    if (!footballService.isValidNumericId(matchId)) {
      return res.status(400).json({
        status: 'ERROR',
        success: false,
        error: 'INVALID_MATCH_ID',
        message: `Identifiant match invalide (${matchId}). Un entier positif est requis.`,
      });
    }
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const matchRes: any = await footballService.getMatchById(matchId, { bypassCache });
    if (matchRes?.status !== 'OK' || !matchRes.match) {
      return sendApiError(res, matchRes?.httpStatus || 404, matchRes || {
        status: 'ERROR',
        error: 'MATCH_NOT_FOUND',
        message: `Match #${matchId} introuvable sur football-data.org V4.`,
      });
    }
    const match = matchRes.match;
    const realOdds = parseOptionalRealOdds({
      odd1: req.query.odd1,
      oddX: req.query.oddX,
      odd2: req.query.odd2,
      bookmaker: req.query.bookmaker,
      capturedAtUtc: req.query.capturedAtUtc,
    });
    const realXg = parseOptionalRealXg({
      homeXgFor: req.query.homeXgFor,
      homeXgAgainst: req.query.homeXgAgainst,
      awayXgFor: req.query.awayXgFor,
      awayXgAgainst: req.query.awayXgAgainst,
      matchesSample: req.query.xgSample,
      source: req.query.xgSource,
    });
    const monteCarloSimsRaw = Number(req.query.sims);
    const monteCarloSims = Number.isFinite(monteCarloSimsRaw) && monteCarloSimsRaw >= 10000
      ? Math.min(25000, Math.round(monteCarloSimsRaw))
      : 10000;

    const hist = await collectFinishedMatchesForLab({
      bypassCache,
      competitionCode: match.competition?.code || null,
    });
    if (!hist.ok) {
      return res.status(hist.httpStatus).json({
        status: 'ERROR',
        success: false,
        error: hist.error,
        message: hist.message,
      });
    }

    // 1. Récupération H2H officiel via football-data.org v4 /matches/:id/head2head (cache & cooldown partagés)
    let officialH2hMatches: any[] = [];
    let h2hSourceSummary: LabDataSourcesStatus['h2h'] = {
      status: 'INDISPONIBLE',
      provider: 'football-data.org v4 (/head2head)',
      fetchedFromApi: false,
      officialMatchesAdded: 0,
      fetchedAtUtc: null,
      reason: 'Endpoint /head2head non disponible (utilisation du seul historique chargé).',
    };
    try {
      const h2hRes: any = await footballService.getMatchHeadToHead(matchId);
      const h2hFetchedAt = new Date().toISOString();
      if (h2hRes?.status === 'OK' && Array.isArray(h2hRes.head2head?.matches)) {
        officialH2hMatches = h2hRes.head2head.matches;
        h2hSourceSummary = {
          status: officialH2hMatches.length >= 4 ? 'DISPONIBLE' : officialH2hMatches.length >= 1 ? 'PARTIEL' : 'INDISPONIBLE',
          provider: 'football-data.org v4 (/head2head)',
          fetchedFromApi: true,
          officialMatchesAdded: officialH2hMatches.length,
          fetchedAtUtc: h2hFetchedAt,
          reason: officialH2hMatches.length > 0
            ? `${officialH2hMatches.length} confrontation(s) officielle(s) récupérée(s).`
            : 'Aucune confrontation antérieure officielle retournée par football-data.org v4.',
        };
      } else if (h2hRes?.error) {
        h2hSourceSummary.fetchedAtUtc = h2hFetchedAt;
        h2hSourceSummary.reason = h2hRes.message || `H2H officiel indisponible (${h2hRes.error}).`;
      }
    } catch (h2hErr: any) {
      h2hSourceSummary.fetchedAtUtc = new Date().toISOString();
      h2hSourceSummary.reason = `H2H officiel inaccessible (${h2hErr?.message || 'erreur réseau'}).`;
    }

    // 2. Récupération auto xG réels (API-Football v3 expected_goals) uniquement si non fournis manuellement
    const autoXgRes = realXg
      ? {
          ok: true,
          status: ((realXg.matchesSample ?? 8) >= 5 ? 'DISPONIBLE' : 'PARTIEL') as 'DISPONIBLE' | 'PARTIEL',
          provider: realXg.source || 'Saisie vérifiée',
          envVar: 'MANUAL',
          configured: true,
          xg: realXg,
          homeFixturesWithXg: realXg.matchesSample ?? 0,
          awayFixturesWithXg: realXg.matchesSample ?? 0,
          reason: `xG réels fournis (${realXg.source || 'saisie manuelle'}).`,
          fetchedAtUtc: new Date().toISOString(),
          fromCache: false,
        }
      : await fetchRealXgForMatch({
          homeTeamName: match.homeTeam?.name || '',
          awayTeamName: match.awayTeam?.name || '',
          bypassCache,
        });

    // 3. Récupération auto cotes bookmakers réelles (The Odds API v4) uniquement si non fournies manuellement
    const autoOddsRes = realOdds
      ? {
          ok: true,
          status: 'DISPONIBLE' as const,
          provider: realOdds.bookmaker || 'Saisie vérifiée',
          envVar: 'MANUAL',
          configured: true,
          odds: realOdds,
          bookmakersCount: 1,
          reason: `Cotes réelles fournies (${realOdds.bookmaker || 'saisie manuelle'}).`,
          capturedAtUtc: realOdds.capturedAtUtc || null,
          fetchedAtUtc: realOdds.capturedAtUtc || new Date().toISOString(),
          fromCache: false,
        }
      : await fetchRealOddsForMatch({
          homeTeamName: match.homeTeam?.name || '',
          awayTeamName: match.awayTeam?.name || '',
          competitionCode: match.competition?.code || null,
          utcDate: match.utcDate || null,
          bypassCache,
        });

    const lab = runSevenEngineLabAnalysis({
      match: {
        id: Number(match.id),
        utcDate: match.utcDate || null,
        competition: { code: match.competition?.code || '', name: match.competition?.name || 'Compétition Officielle' },
        homeTeam: { id: match.homeTeam?.id ? Number(match.homeTeam.id) : null, name: match.homeTeam?.name || '' },
        awayTeam: { id: match.awayTeam?.id ? Number(match.awayTeam.id) : null, name: match.awayTeam?.name || '' },
      },
      finishedHistory: hist.matches,
      officialH2hMatches,
      h2hSourceLabel: h2hSourceSummary.fetchedFromApi ? 'football-data.org v4 /head2head' : 'Historique officiel football-data.org V4',
      realOdds: autoOddsRes.odds,
      realXg: autoXgRes.xg,
      monteCarloSims,
      sourceDiagnosticsMeta: {
        h2hFetchedAtUtc: h2hSourceSummary.fetchedAtUtc,
        h2hError: h2hSourceSummary.fetchedFromApi && h2hSourceSummary.officialMatchesAdded > 0 ? null : h2hSourceSummary.reason,
        xgFetchedAtUtc: autoXgRes.fetchedAtUtc,
        xgError: autoXgRes.ok ? null : autoXgRes.reason,
        xgMatchesCount: autoXgRes.xg?.matchesSample ?? (autoXgRes.homeFixturesWithXg + autoXgRes.awayFixturesWithXg),
        oddsFetchedAtUtc: autoOddsRes.fetchedAtUtc,
        oddsError: autoOddsRes.ok ? null : autoOddsRes.reason,
        oddsBookmakersCount: autoOddsRes.bookmakersCount,
      },
    });

    const { xg: _xgOmit, ...xgStatus } = autoXgRes;
    const { odds: _oddsOmit, ...oddsStatus } = autoOddsRes;
    const dataSourcesStatus: LabDataSourcesStatus = {
      h2h: h2hSourceSummary,
      xg: xgStatus,
      odds: oddsStatus,
    };

    const teamIntelligenceSummary = buildLabTeamIntelligenceSummary(
      match.homeTeam?.id ? Number(match.homeTeam.id) : null,
      match.homeTeam?.name || '',
      match.awayTeam?.id ? Number(match.awayTeam.id) : null,
      match.awayTeam?.name || '',
      match.competition?.code || null,
      h2hSourceSummary.officialMatchesAdded > 0 || officialH2hMatches.length > 0
    );

    return res.json({
      status: 'OK',
      success: true,
      dataSource: 'football-data.org v4',
      finishedHistoryUsedCount: hist.matches.length,
      dataSourcesStatus,
      teamIntelligenceSummary,
      lab,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'LAB_ANALYSIS_ERROR',
      message: err?.message || 'Erreur lors de l’analyse Laboratoire VIP.',
    });
  }
});

/**
 * POST /api/lab/analyze
 * Accepte soit { matchId }, soit { home, away, competitionCode? }, plus realOdds/realXg optionnels réels.
 */
app.post('/api/lab/analyze', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const body = req.body && typeof req.body === 'object' ? req.body : {};
    const realOdds = parseOptionalRealOdds(body.realOdds);
    const realXg = parseOptionalRealXg(body.realXg);
    const monteCarloSimsRaw = Number(body.monteCarloSims);
    const monteCarloSims = Number.isFinite(monteCarloSimsRaw) && monteCarloSimsRaw >= 10000
      ? Math.min(25000, Math.round(monteCarloSimsRaw))
      : 10000;
    const bypassCache = Boolean(body.refresh);

    let matchPayload: {
      id?: number | null;
      utcDate?: string | null;
      competition?: { code?: string | null; name?: string | null };
      homeTeam: { id?: number | null; name: string };
      awayTeam: { id?: number | null; name: string };
    } | null = null;
    const extraMatches: any[] = [];

    if (body.matchId !== undefined && body.matchId !== null && String(body.matchId).trim() !== '') {
      const matchId = String(body.matchId).trim();
      if (!footballService.isValidNumericId(matchId)) {
        return res.status(400).json({
          status: 'ERROR',
          success: false,
          error: 'INVALID_MATCH_ID',
          message: `Identifiant match invalide (${matchId}).`,
        });
      }
      const matchRes: any = await footballService.getMatchById(matchId, { bypassCache });
      if (matchRes?.status !== 'OK' || !matchRes.match) {
        return sendApiError(res, matchRes?.httpStatus || 404, matchRes || {
          status: 'ERROR',
          error: 'MATCH_NOT_FOUND',
          message: `Match #${matchId} introuvable.`,
        });
      }
      const m = matchRes.match;
      matchPayload = {
        id: Number(m.id),
        utcDate: m.utcDate || null,
        competition: { code: m.competition?.code || '', name: m.competition?.name || 'Compétition Officielle' },
        homeTeam: { id: m.homeTeam?.id ? Number(m.homeTeam.id) : null, name: m.homeTeam?.name || '' },
        awayTeam: { id: m.awayTeam?.id ? Number(m.awayTeam.id) : null, name: m.awayTeam?.name || '' },
      };
    } else {
      const home = String(body.home || '').trim();
      const away = String(body.away || '').trim();
      if (!home || !away) {
        return res.status(400).json({
          status: 'ERROR',
          success: false,
          error: 'MISSING_TEAMS',
          message: 'Fournissez soit un matchId officiel, soit les deux noms d’équipes (home et away).',
        });
      }
      const customRes: any = await footballService.analyzeCustomMatchup(
        {
          home,
          away,
          homeId: body.homeId,
          awayId: body.awayId,
          competitionHint: body.competitionCode || body.competitionHint || null,
        },
        { bypassCache }
      );
      if (customRes?.error === 'API_KEY_MISSING') {
        return res.status(503).json({
          status: 'ERROR',
          success: false,
          error: 'API_KEY_MISSING',
          message: customRes.message || 'Clé FOOTBALL_DATA_API_KEY absente sur ce serveur.',
        });
      }
      if (!customRes?.success || !customRes.analysis) {
        return res.status(customRes?.httpStatus || 404).json({
          status: customRes?.status || 'NOT_FOUND',
          success: false,
          error: customRes?.error || 'TEAMS_NOT_RESOLVED',
          message: customRes?.message || 'Impossible d’identifier officiellement les deux équipes dans football-data.org V4.',
          candidates: customRes?.candidates || null,
        });
      }
      const a = customRes.analysis;
      if (Array.isArray(a.homeLast5)) extraMatches.push(...a.homeLast5);
      if (Array.isArray(a.awayLast5)) extraMatches.push(...a.awayLast5);
      if (Array.isArray(a.homeExtended?.matches10)) extraMatches.push(...a.homeExtended.matches10);
      if (Array.isArray(a.awayExtended?.matches10)) extraMatches.push(...a.awayExtended.matches10);
      if (Array.isArray(a.headToHead?.matches)) extraMatches.push(...a.headToHead.matches);
      matchPayload = {
        id: null,
        utcDate: new Date().toISOString(),
        competition: {
          code: String(body.competitionCode || a.competition?.code || '').toUpperCase(),
          name: String(a.competition?.name || 'Analyse Personnalisée Officielle'),
        },
        homeTeam: {
          id: a.homeTeam?.id ? Number(a.homeTeam.id) : (body.homeId ? Number(body.homeId) : null),
          name: String(a.homeTeam?.name || home),
        },
        awayTeam: {
          id: a.awayTeam?.id ? Number(a.awayTeam.id) : (body.awayId ? Number(body.awayId) : null),
          name: String(a.awayTeam?.name || away),
        },
      };
    }

    const hist = await collectFinishedMatchesForLab({
      bypassCache,
      competitionCode: matchPayload.competition?.code || null,
      extraMatches,
    });
    if (!hist.ok) {
      return res.status(hist.httpStatus).json({
        status: 'ERROR',
        success: false,
        error: hist.error,
        message: hist.message,
      });
    }

    // 1. Récupération H2H officiel si matchId officiel présent
    let officialH2hMatches: any[] = [];
    let h2hSourceSummary: LabDataSourcesStatus['h2h'] = {
      status: extraMatches.length > 0 ? 'PARTIEL' : 'INDISPONIBLE',
      provider: matchPayload.id ? 'football-data.org v4 (/head2head)' : 'Historique officiel football-data.org V4',
      fetchedFromApi: false,
      officialMatchesAdded: 0,
      fetchedAtUtc: null,
      reason: matchPayload.id
        ? 'Endpoint /head2head non appelé.'
        : 'Duel personnalisé sans matchId officiel (seul l’historique chargé est exploité).',
    };
    if (matchPayload.id) {
      try {
        const h2hRes: any = await footballService.getMatchHeadToHead(String(matchPayload.id));
        const h2hFetchedAt = new Date().toISOString();
        if (h2hRes?.status === 'OK' && Array.isArray(h2hRes.head2head?.matches)) {
          officialH2hMatches = h2hRes.head2head.matches;
          h2hSourceSummary = {
            status: officialH2hMatches.length >= 4 ? 'DISPONIBLE' : officialH2hMatches.length >= 1 ? 'PARTIEL' : 'INDISPONIBLE',
            provider: 'football-data.org v4 (/head2head)',
            fetchedFromApi: true,
            officialMatchesAdded: officialH2hMatches.length,
            fetchedAtUtc: h2hFetchedAt,
            reason: officialH2hMatches.length > 0
              ? `${officialH2hMatches.length} confrontation(s) officielle(s) récupérée(s).`
              : 'Aucune confrontation antérieure officielle retournée.',
          };
        } else if (h2hRes?.error) {
          h2hSourceSummary.fetchedAtUtc = h2hFetchedAt;
          h2hSourceSummary.reason = h2hRes.message || `H2H officiel indisponible (${h2hRes.error}).`;
        }
      } catch (h2hErr: any) {
        h2hSourceSummary.fetchedAtUtc = new Date().toISOString();
        h2hSourceSummary.reason = `H2H officiel inaccessible (${h2hErr?.message || 'erreur réseau'}).`;
      }
    }

    // 2. Récupération auto xG réels (si non fournis manuellement)
    const autoXgRes = realXg
      ? {
          ok: true,
          status: ((realXg.matchesSample ?? 8) >= 5 ? 'DISPONIBLE' : 'PARTIEL') as 'DISPONIBLE' | 'PARTIEL',
          provider: realXg.source || 'Saisie vérifiée',
          envVar: 'MANUAL',
          configured: true,
          xg: realXg,
          homeFixturesWithXg: realXg.matchesSample ?? 0,
          awayFixturesWithXg: realXg.matchesSample ?? 0,
          reason: `xG réels fournis (${realXg.source || 'saisie manuelle'}).`,
          fetchedAtUtc: new Date().toISOString(),
          fromCache: false,
        }
      : await fetchRealXgForMatch({
          homeTeamName: matchPayload.homeTeam.name,
          awayTeamName: matchPayload.awayTeam.name,
          bypassCache,
        });

    // 3. Récupération auto cotes bookmakers réelles (si non fournies manuellement)
    const autoOddsRes = realOdds
      ? {
          ok: true,
          status: 'DISPONIBLE' as const,
          provider: realOdds.bookmaker || 'Saisie vérifiée',
          envVar: 'MANUAL',
          configured: true,
          odds: realOdds,
          bookmakersCount: 1,
          reason: `Cotes réelles fournies (${realOdds.bookmaker || 'saisie manuelle'}).`,
          capturedAtUtc: realOdds.capturedAtUtc || null,
          fetchedAtUtc: realOdds.capturedAtUtc || new Date().toISOString(),
          fromCache: false,
        }
      : await fetchRealOddsForMatch({
          homeTeamName: matchPayload.homeTeam.name,
          awayTeamName: matchPayload.awayTeam.name,
          competitionCode: matchPayload.competition?.code || null,
          utcDate: matchPayload.utcDate || null,
          bypassCache,
        });

    const lab = runSevenEngineLabAnalysis({
      match: matchPayload,
      finishedHistory: hist.matches,
      officialH2hMatches,
      h2hSourceLabel: h2hSourceSummary.fetchedFromApi ? 'football-data.org v4 /head2head' : 'Historique officiel football-data.org V4',
      realOdds: autoOddsRes.odds,
      realXg: autoXgRes.xg,
      monteCarloSims,
      sourceDiagnosticsMeta: {
        h2hFetchedAtUtc: h2hSourceSummary.fetchedAtUtc,
        h2hError: h2hSourceSummary.fetchedFromApi && h2hSourceSummary.officialMatchesAdded > 0 ? null : h2hSourceSummary.reason,
        xgFetchedAtUtc: autoXgRes.fetchedAtUtc,
        xgError: autoXgRes.ok ? null : autoXgRes.reason,
        xgMatchesCount: autoXgRes.xg?.matchesSample ?? (autoXgRes.homeFixturesWithXg + autoXgRes.awayFixturesWithXg),
        oddsFetchedAtUtc: autoOddsRes.fetchedAtUtc,
        oddsError: autoOddsRes.ok ? null : autoOddsRes.reason,
        oddsBookmakersCount: autoOddsRes.bookmakersCount,
      },
    });

    const { xg: _xgOmit, ...xgStatus } = autoXgRes;
    const { odds: _oddsOmit, ...oddsStatus } = autoOddsRes;
    const dataSourcesStatus: LabDataSourcesStatus = {
      h2h: h2hSourceSummary,
      xg: xgStatus,
      odds: oddsStatus,
    };

    const teamIntelligenceSummary = buildLabTeamIntelligenceSummary(
      matchPayload.homeTeam.id ?? null,
      matchPayload.homeTeam.name,
      matchPayload.awayTeam.id ?? null,
      matchPayload.awayTeam.name,
      matchPayload.competition?.code || null,
      h2hSourceSummary.officialMatchesAdded > 0 || officialH2hMatches.length > 0
    );

    return res.json({
      status: 'OK',
      success: true,
      dataSource: 'football-data.org v4',
      finishedHistoryUsedCount: hist.matches.length,
      dataSourcesStatus,
      teamIntelligenceSummary,
      lab,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'LAB_ANALYZE_ERROR',
      message: err?.message || 'Erreur interne Laboratoire VIP.',
    });
  }
});

/**
 * GET /api/lab/sources-status
 * État transparent des connecteurs externes réels du Laboratoire VIP (aucun secret exposé).
 */
app.get('/api/lab/sources-status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    status: 'OK',
    success: true,
    sources: getLabSourcesConfigSnapshot(),
  });
});

/**
 * GET /api/lab/backtest
 * Backtest chronologique walk-forward strict des 7 moteurs et du Rapport Final Combiné.
 */
app.get('/api/lab/backtest', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const rawComps = typeof req.query.competitions === 'string' ? req.query.competitions : '';
    const competitions = rawComps
      ? rawComps.split(',').map((c) => c.trim().toUpperCase()).filter(Boolean).slice(0, 6)
      : ['PL', 'PD'];
    const maxTargetsRaw = Number(req.query.maxTargets);
    const maxTargets = Number.isFinite(maxTargetsRaw) && maxTargetsRaw >= 10
      ? Math.min(250, Math.round(maxTargetsRaw))
      : 100;
    const cacheKey = `${competitions.join('_')}_mt${maxTargets}`;
    const cached = labBacktestCache.get(cacheKey);
    if (!bypassCache && cached && Date.now() - cached.ts < LAB_BACKTEST_CACHE_TTL_MS) {
      return res.json({
        ...cached.payload,
        cacheHit: true,
        cacheAgeSeconds: Math.round((Date.now() - cached.ts) / 1000),
      });
    }

    const hist = await collectFinishedMatchesForLab({ bypassCache, competitions });
    if (!hist.ok) {
      return res.status(hist.httpStatus).json({
        status: 'ERROR',
        success: false,
        error: hist.error,
        message: hist.message,
      });
    }

    const report = runMultiEngineBacktest(hist.matches, {
      maxTargets,
      monteCarloSims: 1200,
    });
    const payload = {
      ...report,
      success: true,
      dataSource: 'football-data.org v4',
      competitionsRequested: competitions,
      cacheHit: false,
      cacheAgeSeconds: 0,
    };
    labBacktestCache.set(cacheKey, { ts: Date.now(), payload });
    return res.json(payload);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'LAB_BACKTEST_ERROR',
      message: err?.message || 'Erreur lors du backtest multi-moteurs.',
    });
  }
});

async function handleSingleAnalysisRequest(req: express.Request, res: express.Response) {
  try {
    const isOwner = Boolean(verifyOwnerBearerToken(req));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true' || req.query.bypassCache === 'true';
    const matchId = String(req.params.matchId || '').trim();
    if (!footballService.isValidNumericId(matchId)) {
      return res.status(400).json({
        status: 'ERROR',
        success: false,
        error: 'INVALID_MATCH_ID',
        message: `Identifiant match invalide (${matchId}). Un identifiant numérique positif est requis.`
      });
    }
    const result = await footballService.analyzeMatchById(matchId, { bypassCache });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json({
      ...result,
      ...(isOwner ? {
        isOwner: true,
        role: 'ADMIN',
        vipPlan: 'ADMIN_LIFETIME',
        vipLifetime: true,
        unlimitedAnalyses: true,
        dailyAnalysisLimit: null,
        adsDisabled: true,
        requiresPayment: false,
        paymentBypassed: true
      } : {})
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'SERVER_ERROR',
      message: err.message || 'Erreur lors de l\'analyse du match'
    });
  }
}

app.get('/api/analyses/:matchId', handleSingleAnalysisRequest);
app.get('/api/analysis/:matchId', handleSingleAnalysisRequest);

/**
 * Métadonnées d'authentification Propriétaire (aucun email, téléphone ou secret exposé)
 */
function handleOwnerMetaRequest(_req: express.Request, res: express.Response) {
  return res.json({
    status: 'OK',
    success: true,
    ownerName: OWNER_NAME,
    ownerAlias: OWNER_ALIAS,
    autoPaymentEnabled: false,
    ownerLifetimeVip: true,
    ...getOwnerAuthMeta()
  });
}

app.get('/api/vip/owner-meta', handleOwnerMetaRequest);
app.get('/api/owner/meta', handleOwnerMetaRequest);

/**
 * Vérification sécurisée du statut Propriétaire VIP ADMIN À VIE (via jeton Bearer signé serveur)
 */
function handleOwnerStatusRequest(req: express.Request, res: express.Response) {
  const session = verifyOwnerBearerToken(req);
  if (!session) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      verified: false,
      owner: false,
      isOwner: false,
      isVip: false,
      vip: false,
      role: 'USER',
      vipPlan: 'PUBLIC',
      vipLifetime: false,
      paymentBypassed: false,
      requiresPayment: true,
      paymentRequired: true,
      vipActiveUntil: null,
      ...getOwnerAuthMeta(),
      message: 'Authentification Propriétaire DRABO ARON / ARON73 requise (jeton serveur valide).'
    });
  }

  return res.json({
    ...buildOwnerLifetimePayload(),
    ...getOwnerAuthMeta()
  });
}

app.get('/api/vip/owner-status', handleOwnerStatusRequest);
app.post('/api/vip/owner-status', handleOwnerStatusRequest);

const OWNER_LOGIN_WINDOW_MS = 15 * 60 * 1000;
const OWNER_LOGIN_MAX_FAILURES = 10;
const ownerLoginFailuresByIp = new Map<string, { count: number; resetAt: number }>();

function getClientIpKey(req: express.Request): string {
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  return xff || String(req.ip || req.socket?.remoteAddress || 'unknown');
}

function checkOwnerLoginRateLimit(ipKey: string): { allowed: boolean; retryAfterSec: number } {
  const now = Date.now();
  const entry = ownerLoginFailuresByIp.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    ownerLoginFailuresByIp.delete(ipKey);
    return { allowed: true, retryAfterSec: 0 };
  }
  if (entry.count >= OWNER_LOGIN_MAX_FAILURES) {
    return { allowed: false, retryAfterSec: Math.max(1, Math.ceil((entry.resetAt - now) / 1000)) };
  }
  return { allowed: true, retryAfterSec: 0 };
}

function recordOwnerLoginFailure(ipKey: string): void {
  const now = Date.now();
  const entry = ownerLoginFailuresByIp.get(ipKey);
  if (!entry || entry.resetAt <= now) {
    ownerLoginFailuresByIp.set(ipKey, { count: 1, resetAt: now + OWNER_LOGIN_WINDOW_MS });
  } else {
    entry.count += 1;
  }
  // Empêche toute croissance mémoire illimitée
  if (ownerLoginFailuresByIp.size > 5000) {
    for (const [k, v] of ownerLoginFailuresByIp.entries()) {
      if (v.resetAt <= now) ownerLoginFailuresByIp.delete(k);
    }
  }
}

function handleOwnerVerifyRequest(req: express.Request, res: express.Response) {
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const {
    identifier,
    identifiant,
    identifiantProprietaire,
    email,
    emailOrAlias,
    ownerEmail,
    name,
    ownerName,
    alias,
    ownerAlias,
    username,
    login,
    user,
    userId,
    ownerId,
    account,
    phone,
    wallet,
    passcode,
    secret,
    password,
    code,
    accessCode,
    ownerCode,
    adminCode,
    ownerPasscode,
    ownerAccessCode
  } = body;
  const idCandidates = [
    identifier,
    identifiant,
    identifiantProprietaire,
    email,
    emailOrAlias,
    ownerEmail,
    name,
    ownerName,
    alias,
    ownerAlias,
    username,
    login,
    user,
    userId,
    ownerId,
    account,
    phone,
    wallet
  ];
  const hasAnyIdProvided = idCandidates.some((c) => stripInvisibleChars(c as string).trim().length > 0);
  const hasOwnerId = idCandidates.some((c) => isOwnerIdentity(c as string));
  const authMeta = getOwnerAuthMeta();
  const ipKey = getClientIpKey(req);

  const publicRejectionFields = {
    status: 'ERROR',
    success: false,
    verified: false,
    owner: false,
    isOwner: false,
    isVip: false,
    vip: false,
    role: 'USER',
    vipPlan: 'PUBLIC',
    vipLifetime: false,
    paymentBypassed: false,
    requiresPayment: true,
    paymentRequired: true,
    vipActiveUntil: null,
  };

  if (!authMeta.ownerConfigured) {
    return res.status(503).json({
      ...publicRejectionFields,
      error: 'OWNER_NOT_CONFIGURED',
      ...authMeta,
      message: 'Accès ADMIN refusé : configurez OWNER_ACCESS_CODE et OWNER_EMAIL dans les variables d\'environnement Render.'
    });
  }

  const rl = checkOwnerLoginRateLimit(ipKey);
  if (!rl.allowed) {
    res.setHeader('Retry-After', String(rl.retryAfterSec));
    return res.status(429).json({
      ...publicRejectionFields,
      error: 'OWNER_LOGIN_RATE_LIMITED',
      retryAfterSeconds: rl.retryAfterSec,
      ...authMeta,
      message: `Trop de tentatives échouées. Patientez ${rl.retryAfterSec}s avant de réessayer.`
    });
  }

  const secretCandidate = passcode ?? code ?? secret ?? password ?? accessCode ?? ownerAccessCode ?? ownerCode ?? adminCode ?? ownerPasscode;
  const hasSecretText = secretCandidate !== undefined && secretCandidate !== null && stripInvisibleChars(String(secretCandidate)).trim() !== '';

  if (hasAnyIdProvided && !hasOwnerId) {
    // Détecte le cas courant où le code secret a été collé par erreur dans le champ Identifiant (ne le valide jamais, ne l'écho jamais)
    const configuredSecret = getConfiguredOwnerPasscode();
    const swappedSecretInId = Boolean(
      configuredSecret &&
      !hasSecretText &&
      idCandidates.some((c) => {
        const cleaned = stripInvisibleChars(c as string).trim();
        return cleaned.length > 0 && safeEqual(cleaned, configuredSecret);
      })
    );
    recordOwnerLoginFailure(ipKey);
    if (swappedSecretInId) {
      return res.status(400).json({
        ...publicRejectionFields,
        error: 'OWNER_IDENTIFIER_PASSWORD_SWAPPED',
        ...authMeta,
        message: 'Saisissez ARON73 ou DRABO ARON dans le champ Identifiant, et votre code secret uniquement dans le champ Mot de passe.'
      });
    }
    return res.status(403).json({
      ...publicRejectionFields,
      error: 'INVALID_OWNER_IDENTIFIER',
      ...authMeta,
      message: 'Identifiant Propriétaire invalide. Utilisez ARON73 ou DRABO ARON.'
    });
  }

  if (!hasSecretText && !hasAnyIdProvided) {
    const existingSession = verifyOwnerBearerToken(req);
    if (existingSession) {
      return res.json({
        ...buildOwnerLifetimePayload(),
        ...authMeta
      });
    }
  }

  const authCheck = verifyOwnerPasscode(secretCandidate);
  if (!authCheck.ok) {
    recordOwnerLoginFailure(ipKey);
    return res.status(authCheck.httpStatus || 401).json({
      ...publicRejectionFields,
      error: authCheck.errorCode,
      ...getOwnerAuthMeta(),
      message: authCheck.message
    });
  }

  ownerLoginFailuresByIp.delete(ipKey);
  const token = createOwnerToken();
  return res.json({
    ...buildOwnerLifetimePayload(token),
    ...getOwnerAuthMeta()
  });
}

app.post('/api/vip/owner-verify', handleOwnerVerifyRequest);

// Aliases de compatibilité Propriétaire Admin (/api/owner/access & /api/owner/verify)
app.get('/api/owner/access', (req, res) => {
  const session = verifyOwnerBearerToken(req);
  if (!session) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      verified: false,
      owner: false,
      isOwner: false,
      isVip: false,
      vip: false,
      role: 'USER',
      vipPlan: 'PUBLIC',
      vipLifetime: false,
      paymentBypassed: false,
      requiresPayment: true,
      paymentRequired: true,
      vipActiveUntil: null,
      ...getOwnerAuthMeta(),
      message: 'Authentification Propriétaire DRABO ARON / ARON73 requise (jeton serveur valide).'
    });
  }
  return res.json({
    ...buildOwnerLifetimePayload(),
    ...getOwnerAuthMeta()
  });
});

app.post('/api/owner/access', (req, res) => {
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const hasSecretProvided = [body.passcode, body.code, body.secret, body.password, body.accessCode, body.ownerAccessCode, body.ownerCode, body.adminCode, body.ownerPasscode]
    .some((v) => v !== undefined && v !== null && String(v).trim() !== '');
  if (!hasSecretProvided) {
    const session = verifyOwnerBearerToken(req);
    if (session) {
      return res.json({
        ...buildOwnerLifetimePayload(),
        ...getOwnerAuthMeta()
      });
    }
  }
  return handleOwnerVerifyRequest(req, res);
});

app.get('/api/owner/verify', (req, res) => {
  const session = verifyOwnerBearerToken(req);
  if (!session) {
    return res.status(401).json({
      status: 'ERROR',
      success: false,
      verified: false,
      owner: false,
      isOwner: false,
      isVip: false,
      vip: false,
      role: 'USER',
      vipPlan: 'PUBLIC',
      vipLifetime: false,
      paymentBypassed: false,
      requiresPayment: true,
      paymentRequired: true,
      vipActiveUntil: null,
      ...getOwnerAuthMeta(),
      message: 'Accès propriétaire refusé : authentifiez-vous via POST /api/owner/verify ou fournissez un jeton Bearer valide.'
    });
  }
  return res.json({
    ...buildOwnerLifetimePayload(),
    ...getOwnerAuthMeta()
  });
});

app.post('/api/owner/verify', handleOwnerVerifyRequest);

function findActiveVipUserByCode(codeRaw?: string | null): VipUserRecord | null {
  const clean = String(codeRaw || '').trim().toUpperCase().replace(/\s+/g, '');
  if (!clean) return null;
  const found = vipUsers.find((u) => u.code.toUpperCase().replace(/\s+/g, '') === clean);
  if (!found || found.status !== 'ACTIVE') return null;
  if (new Date(found.expiresAt).getTime() <= Date.now()) return null;
  return found;
}

/**
 * Coupons Duo, Trio & Sécurité dérivés strictement des matchs réels football-data.org v4
 * Gratuité permanente et déblocage intégral pour le Propriétaire authentifié (sans paiement)
 */
app.get('/api/vip/coupons', async (req, res) => {
  try {
    const ownerSession = verifyOwnerBearerToken(req);
    const isOwner = Boolean(ownerSession);
    const headerVipCode = String(req.headers['x-vip-code'] || '').trim();
    const activeVipMember = !isOwner && headerVipCode ? findActiveVipUserByCode(headerVipCode) : null;
    const isUnlocked = isOwner || Boolean(activeVipMember);
    const bulk = await footballService.getBulkAnalyses(200);
    if (bulk.status === 'ERROR') {
      return sendApiError(res, bulk.httpStatus || 503, bulk);
    }

    // Lancer le réchauffement du backtest chronologique en arrière-plan s'il n'est pas encore prêt
    maybeWarmBacktestCalibrationInBackground();
    const backtestSnapshot = footballService.getLatestBacktestCalibrationSnapshot();

    // CORNERS VIP : strictement basé sur les matchs réels avec cornersData.available === true (API-Football v3)
    const cornersReliabilityRank = (rel: string): number => {
      const low = String(rel || '').toLowerCase();
      if (low.includes('élev') || low.includes('elev') || low.includes('haute')) return 1;
      if (low.includes('modér') || low.includes('moder')) return 2;
      if (low.includes('limit')) return 3;
      return 4;
    };
    const pickBestCornerMarket = (cd: any): { pick: string; line: number; side: 'OVER' | 'UNDER'; probabilityPct: number } | null => {
      const lines = Array.isArray(cd?.overUnderLines) ? cd.overUnderLines : [];
      if (lines.length === 0) return null;
      const supported = [6.5, 7.5, 8.5, 9.5, 10.5, 11.5];
      let best: { pick: string; line: number; side: 'OVER' | 'UNDER'; probabilityPct: number } | null = null;
      for (const l of lines) {
        const lineVal = Number(l?.line);
        if (!supported.includes(lineVal)) continue;
        const overPct = Number(l?.overPct ?? 0);
        const underPct = Number(l?.underPct ?? 0);
        if ((!best || overPct > best.probabilityPct) && overPct >= 58 && overPct >= underPct && lineVal <= 9.5) {
          best = { pick: `Plus de ${lineVal} corners`, line: lineVal, side: 'OVER', probabilityPct: overPct };
        }
        if ((!best || underPct > best.probabilityPct) && underPct >= 58 && underPct > overPct && lineVal >= 8.5) {
          best = { pick: `Moins de ${lineVal} corners`, line: lineVal, side: 'UNDER', probabilityPct: underPct };
        }
      }
      return best;
    };

    const cornersEligible = (bulk.analyses || [])
      .filter((a: any) => a.cornersData?.available === true && Array.isArray(a.cornersData.overUnderLines) && a.cornersData.overUnderLines.length > 0)
      .map((a: any) => {
        const bestCorner = pickBestCornerMarket(a.cornersData);
        return { a, bestCorner, rRank: cornersReliabilityRank(a.cornersData.reliability) };
      })
      .filter((x: any): x is { a: any; bestCorner: { pick: string; line: number; side: 'OVER' | 'UNDER'; probabilityPct: number }; rRank: number } => x.bestCorner !== null)
      .sort((x: any, y: any) => {
        if (x.rRank !== y.rRank) return x.rRank - y.rRank;
        return Number(y.bestCorner.probabilityPct) - Number(x.bestCorner.probabilityPct);
      });

    const built = buildStrengthenedVipCoupons({
      analyses: bulk.analyses || [],
      cornersEligible,
      backtestSnapshot,
      isOwner,
      isUnlocked,
    });

    const todayKey = getOuagaDateKeyNow();
    if (isUnlocked) {
      persistCouponSnapshots(todayKey, built._internalSnapshots, Boolean(backtestSnapshot?.available));
    }

    const cornersCoupons = built.coupons.corners;
    const cornersProviderMeta = footballService.getCornersProviderStatus();
    const cornersReasonCode = cornersCoupons.length > 0
      ? null
      : (cornersProviderMeta.configured
          ? (cornersProviderMeta.cacheStats?.lastErrorCode || 'NO_REAL_CORNERS_DATA')
          : 'API_KEY_MISSING');
    const cornersReason = cornersCoupons.length > 0
      ? null
      : (cornersReasonCode === 'ACCOUNT_SUSPENDED'
          ? 'Compte API-Football v3 suspendu : réactivez-le sur https://dashboard.api-football.com et mettez à jour API_FOOTBALL_KEY sur Render.'
          : cornersProviderMeta.configured
            ? (cornersProviderMeta.cacheStats?.lastError || 'Aucune statistique réelle de corners disponible sur les matchs actuels via API-Football v3. Zéro pick inventé.')
            : 'Clé serveur API_FOOTBALL_KEY absente sur Render. Aucun pick corners inventé.');
    const cornersVip = {
      available: cornersCoupons.length > 0,
      statusLabel: cornersCoupons.length > 0 ? 'CORNERS VIP DISPONIBLE' : 'DONNÉES INDISPONIBLES',
      provider: cornersProviderMeta.configured ? 'API-Football v3' : null,
      providerConfigured: cornersProviderMeta.configured,
      supportedLines: [6.5, 7.5, 8.5, 9.5, 10.5, 11.5],
      maxMatches: MAX_AUTO_COUPON_MATCHES,
      reasonCode: cornersReasonCode,
      reason: cornersReason,
      locked: !isUnlocked,
      picks: cornersCoupons
    };

    const mappedPublished = publishedCoupons.map((c) => {
      const locked = !isUnlocked && c.category !== 'SECURITE';
      return {
        ...c,
        locked,
        picks: locked
          ? c.picks.map((p) => ({
              matchName: p.matchName,
              competition: p.competition,
              pick: 'VIP REQUIS',
              odds: undefined
            }))
          : c.picks
      };
    });

    const performanceSummary = computeCouponPerformanceStats(trackedCoupons);

    return res.json({
      status: 'OK',
      success: true,
      couponEngineVersion: VIP_COUPON_ENGINE_VERSION,
      maxMatchesPerAutoCoupon: MAX_AUTO_COUPON_MATCHES,
      role: isOwner ? 'ADMIN' : 'USER',
      badgeLabel: isOwner ? 'ADMIN' : activeVipMember ? 'VIP' : 'FREE',
      vipLabel: isOwner ? 'VIP ILLIMITÉ' : activeVipMember ? 'PASS VIP ACTIF' : 'PUBLIC',
      isOwner,
      vipUnlimited: isOwner,
      vipLifetime: isOwner,
      vipPlan: isOwner ? 'ADMIN_LIFETIME' : activeVipMember ? activeVipMember.plan : 'PUBLIC',
      vipActiveUntil: isOwner ? null : (activeVipMember ? activeVipMember.expiresAt : null),
      requiresPayment: !isUnlocked,
      paymentBypassed: isOwner,
      codeRequired: !isUnlocked,
      couponsUnlocked: isUnlocked,
      analysesUnlocked: true,
      dailyAnalysisLimit: isOwner ? null : undefined,
      unlimitedAnalyses: isOwner,
      unlimitedCoupons: isOwner,
      adsDisabled: isOwner,
      noAds: isOwner,
      ...(isOwner ? { ownerWalletPhone: OWNER_WALLET_PHONE, autoPaymentTriggered: false } : {}),
      coupons: {
        securite: built.coupons.securite,
        duo: built.coupons.duo,
        trio: built.coupons.trio,
        corners: cornersCoupons
      },
      couponMeta: built.couponMeta,
      marketReliability: built.marketReliability,
      rejectedSummary: built.rejectedSummary,
      backtestSource: built.backtestSource,
      performanceSummary,
      cornersVip,
      publishedCoupons: mappedPublished,
      publishedTodayCount: publishedCoupons.filter((c) => c.dateKey === todayKey).length,
      source: 'football-data.org API v4 & API-Football v3 (Zéro Démo)'
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      message: err.message || 'Erreur lors de la génération des coupons réels'
    });
  }
});

/**
 * Bilan réel des coupons VIP suivis et réglés uniquement sur matchs officiels FINISHED
 */
app.get('/api/vip/coupons/performance', (req, res) => {
  const ownerSession = verifyOwnerBearerToken(req);
  const isOwner = Boolean(ownerSession);
  const headerVipCode = String(req.headers['x-vip-code'] || '').trim();
  const activeVipMember = !isOwner && headerVipCode ? findActiveVipUserByCode(headerVipCode) : null;
  const isUnlocked = isOwner || Boolean(activeVipMember);
  const stats = computeCouponPerformanceStats(trackedCoupons);
  const limitRaw = Number(req.query.limit || 25);
  const limit = Number.isFinite(limitRaw) && limitRaw >= 1 && limitRaw <= 100 ? Math.floor(limitRaw) : 25;
  const recentCoupons = trackedCoupons.slice(0, limit).map((c) => ({
    ...c,
    picks: !isUnlocked && c.category !== 'SECURITE' && c.status === 'PENDING'
      ? c.picks.map((p) => ({
          matchId: p.matchId,
          matchName: p.matchName,
          competition: p.competition,
          utcDate: p.utcDate,
          marketGroup: p.marketGroup,
          pick: 'VIP REQUIS',
          actualResult: p.actualResult,
        }))
      : c.picks,
  }));
  return res.json({
    status: 'OK',
    success: true,
    engineVersion: VIP_COUPON_ENGINE_VERSION,
    maxMatchesPerAutoCoupon: MAX_AUTO_COUPON_MATCHES,
    performance: stats,
    trackedCoupons: recentCoupons,
    source: 'Règlement réel exclusivement sur matchs officiels status === FINISHED (Zéro historique inventé)'
  });
});

/**
 * Vérifie et règle les coupons VIP en attente à partir des matchs officiellement terminés
 */
app.post('/api/vip/coupons/settle', async (req, res) => {
  try {
    const ownerSession = verifyOwnerBearerToken(req);
    const isOwner = Boolean(ownerSession);
    const headerVipCode = String(req.headers['x-vip-code'] || '').trim();
    const activeVipMember = !isOwner && headerVipCode ? findActiveVipUserByCode(headerVipCode) : null;
    if (!isOwner && !activeVipMember) {
      return res.status(401).json({
        status: 'ERROR',
        success: false,
        error: 'UNAUTHORIZED',
        message: 'Accès réservé aux membres VIP ou à ADMIN ARON73 pour déclencher le règlement officiel.'
      });
    }
    const hist = await footballService.getHistoryMatches({ bypassCache: req.query.refresh === '1' });
    if (hist.status === 'ERROR') {
      return sendApiError(res, hist.httpStatus || 503, hist);
    }
    const finished = (hist.matches || []).filter((m: any) => m && m.status === 'FINISHED');
    const result = settleTrackedCoupons(trackedCoupons, finished);
    if (result.updatedCount > 0 || result.settledPicksCount > 0) {
      saveVipStore();
    }
    return res.json({
      status: 'OK',
      success: true,
      updatedCoupons: result.updatedCount,
      settledPicks: result.settledPicksCount,
      finishedMatchesScanned: finished.length,
      performance: computeCouponPerformanceStats(trackedCoupons),
      message: result.settledPicksCount > 0
        ? `${result.settledPicksCount} sélection(s) réglée(s) sur ${result.updatedCount} coupon(s) à partir des scores officiels.`
        : 'Aucun nouveau match officiel terminé à régler pour les coupons enregistrés.'
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      message: err?.message || 'Erreur lors du règlement réel des coupons'
    });
  }
});

/**
 * Publication d'un coupon VIP officiel (réservée EXCLUSIVEMENT à ADMIN ARON73, illimité par jour)
 */
app.post('/api/vip/coupons', requireOwner, (req, res) => {
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const title = String(body.title || '').trim().slice(0, 120);
  const rawCat = String(body.category || 'VIP_GOLD').trim().toUpperCase();
  const allowedCats: PublishedVipCoupon['category'][] = ['SECURITE', 'DUO', 'TRIO', 'VIP_GOLD', 'CORNERS_VIP'];
  const category: PublishedVipCoupon['category'] = allowedCats.includes(rawCat as any)
    ? (rawCat as PublishedVipCoupon['category'])
    : 'VIP_GOLD';
  const note = body.note ? String(body.note).trim().slice(0, 400) : undefined;
  const totalOdds = body.totalOdds ? String(body.totalOdds).trim().slice(0, 24) : undefined;
  const rawPicks = Array.isArray(body.picks) ? body.picks : [];
  const picks: PublishedCouponPick[] = rawPicks
    .map((p: any) => ({
      matchName: String(p?.matchName || '').trim().slice(0, 120),
      competition: p?.competition ? String(p.competition).trim().slice(0, 80) : undefined,
      pick: String(p?.pick || '').trim().slice(0, 100),
      odds: p?.odds ? String(p.odds).trim().slice(0, 20) : undefined
    }))
    .filter((p: PublishedCouponPick) => p.matchName.length > 0 && p.pick.length > 0)
    .slice(0, 15);

  if (!title || picks.length === 0) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: 'Titre et au moins 1 sélection officielle (matchName + pick) requis pour publier un coupon VIP.'
    });
  }

  const coupon: PublishedVipCoupon = {
    id: `CPN-${crypto.randomBytes(4).toString('hex').toUpperCase()}`,
    title,
    category,
    picks,
    ...(totalOdds ? { totalOdds } : {}),
    ...(note ? { note } : {}),
    dateKey: getOuagaDateKeyNow(),
    publishedBy: OWNER_ALIAS,
    createdAt: new Date().toISOString()
  };

  publishedCoupons.unshift(coupon);
  saveVipStore();

  return res.status(201).json({
    status: 'OK',
    success: true,
    coupon,
    publishedTodayCount: publishedCoupons.filter((c) => c.dateKey === coupon.dateKey).length,
    message: `Coupon VIP « ${coupon.title} » publié par ${OWNER_ALIAS} (${picks.length} sélection(s)).`
  });
});

/**
 * Suppression d'un coupon VIP publié (réservée EXCLUSIVEMENT à ADMIN ARON73)
 */
app.delete('/api/vip/coupons/:id', requireOwner, (req, res) => {
  const targetId = String(req.params.id || '').trim();
  const idx = publishedCoupons.findIndex((c) => c.id === targetId);
  if (idx < 0) {
    return res.status(404).json({
      status: 'ERROR',
      success: false,
      message: 'Coupon VIP introuvable.'
    });
  }
  const [removed] = publishedCoupons.splice(idx, 1);
  saveVipStore();
  return res.json({
    status: 'OK',
    success: true,
    removed,
    message: `Coupon VIP « ${removed.title} » supprimé.`
  });
});

/**
 * Classements officiels réels par compétition via football-data.org API V4 (zéro donnée fictive)
 */
/**
 * État de la source réelle de statistiques de corners (aucune clé exposée)
 */
app.get('/api/corners/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const providerStatus = footballService.getCornersProviderStatus();
  const hasUpstreamError = Boolean(providerStatus.cacheStats?.lastErrorCode);
  return res.json({
    status: hasUpstreamError ? 'ERROR' : 'OK',
    success: !hasUpstreamError,
    ...providerStatus
  });
});

/**
 * Diagnostic serveur API-Football v3 (connexion, quota, cache et statistiques réelles reçues)
 */
app.get('/api/corners/diagnostic', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const home = String(req.query.home || req.query.team || '').trim();
    const away = String(req.query.away || '').trim();
    const parsePosInt = (v: any): number | null => {
      const s = String(v || '').trim();
      if (!/^\d+$/.test(s)) return null;
      const n = Number(s);
      return Number.isInteger(n) && n > 0 ? n : null;
    };
    const homeTeamId = parsePosInt(req.query.homeId);
    const awayTeamId = parsePosInt(req.query.awayId);
    const rawSeason = parsePosInt(req.query.season);
    const season = rawSeason !== null && rawSeason >= 2015 && rawSeason <= 2035 ? rawSeason : null;
    const includeFirstHalf = req.query.half === '1' || req.query.half === 'true';
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const result = await footballService.diagnoseCornersProvider({
      home,
      away,
      homeTeamId,
      awayTeamId,
      season,
      includeFirstHalf,
      bypassCache
    });
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'CORNERS_DIAGNOSTIC_ERROR',
      message: err?.message || 'Erreur lors du diagnostic API-Football v3.'
    });
  }
});

// ============================================================================
// CHAMPIONNAT DU BURKINA FASO — LIGUE 1 (API-Football v3, zéro donnée fictive)
// ============================================================================
app.get('/api/burkina/status', (_req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  return res.json({
    success: true,
    ...burkinaFasoService.getBurkinaStatusSummary(),
  });
});

app.get('/api/burkina/diagnostic', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const refresh = req.query.refresh !== '0' && req.query.refresh !== 'false';
    const result = await burkinaFasoService.diagnoseBurkinaProvider(refresh);
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      connected: false,
      statusLabel: 'DONNÉES INDISPONIBLES',
      errorCode: 'BURKINA_DIAGNOSTIC_ERROR',
      message: err?.message || 'Erreur lors du diagnostic Ligue 1 Burkina Faso.',
    });
  }
});

app.get('/api/burkina/matches', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const result = await burkinaFasoService.getBurkinaMatches({
      date: typeof req.query.date === 'string' ? req.query.date : undefined,
      dateFrom: typeof req.query.dateFrom === 'string' ? req.query.dateFrom : undefined,
      dateTo: typeof req.query.dateTo === 'string' ? req.query.dateTo : undefined,
      days: typeof req.query.days === 'string' ? req.query.days : undefined,
      refresh: typeof req.query.refresh === 'string' ? req.query.refresh : undefined,
    });
    if ((result as any).httpStatus === 400) {
      return res.status(400).json(result);
    }
    return res.json(result);
  } catch (err: any) {
    return res.status(500).json({
      status: 'UNAVAILABLE',
      success: false,
      available: false,
      statusLabel: 'DONNÉES INDISPONIBLES',
      errorCode: 'BURKINA_FETCH_ERROR',
      matches: [],
      message: err?.message || 'Erreur lors de la récupération des matchs de Ligue 1 (Burkina Faso).',
    });
  }
});

app.get('/api/burkina/analyses', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const result = await burkinaFasoService.getBurkinaMatches({
      days: typeof req.query.days === 'string' ? req.query.days : '10',
      refresh: typeof req.query.refresh === 'string' ? req.query.refresh : undefined,
    });
    const matches = Array.isArray(result.matches) ? result.matches : [];
    return res.json({
      status: result.status,
      success: result.success,
      available: result.available,
      statusLabel: result.statusLabel,
      errorCode: result.errorCode ?? null,
      provider: result.provider,
      competition: result.competition,
      timezone: 'Africa/Ouagadougou',
      total: matches.length,
      analyses: matches.map((m: any) => m.analysis).filter(Boolean),
      message: result.message,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'UNAVAILABLE',
      success: false,
      available: false,
      statusLabel: 'DONNÉES INDISPONIBLES',
      analyses: [],
      message: err?.message || 'Erreur lors du calcul des analyses Ligue 1 (Burkina Faso).',
    });
  }
});

// ============================================================================
// RUBRIQUE INDÉPENDANTE : FIFA / EA SPORTS FC ESPORTS (zéro impact football réel)
// ============================================================================
function resolveFifaAccess(req: express.Request) {
  const ownerSession = verifyOwnerBearerToken(req);
  const isOwner = Boolean(ownerSession);
  const headerVipCode = String(req.headers['x-vip-code'] || '').trim();
  const activeVipMember = !isOwner && headerVipCode ? findActiveVipUserByCode(headerVipCode) : null;
  const isVipUnlocked = isOwner || Boolean(activeVipMember);
  return {
    isOwner,
    isVipUnlocked,
    role: isOwner ? 'ADMIN' : activeVipMember ? 'VIP_MEMBER' : 'USER',
    vipLabel: isOwner ? 'ADMIN • VIP À VIE GRATUIT' : activeVipMember ? 'MEMBRE VIP ACTIF' : 'PUBLIC (APERÇU)',
    freeForOwner: isOwner,
  };
}

function gateFifaAnalysisForAccess(
  analysis: fifaEsportsService.FifaMatchAnalysis,
  isVipUnlocked: boolean,
) {
  if (isVipUnlocked || !analysis.available) {
    return {
      ...analysis,
      locked: false,
    };
  }
  return {
    ...analysis,
    locked: true,
    lockReason: analysis.goalsStatsAvailable
      ? 'VIP REQUIS — Activez un pass VIP ou connectez-vous en ADMIN ARON73 pour débloquer 1/N/2, Double Chance, Plus/Moins complet, BTTS, scores exacts et recommandations FIFA ESPORTS.'
      : 'VIP REQUIS — Activez un pass VIP ou connectez-vous en ADMIN ARON73 pour débloquer les probabilités 1/N/2, Double Chance (si nul autorisé), Elo et recommandations FIFA ESPORTS.',
    probabilities1N2: null,
    doubleChance: null,
    recommendedPick: null,
    recommendedPickPct: null,
    overUnderLines: analysis.goalsStatsAvailable ? analysis.overUnderLines.slice(0, 1) : [],
    btts: null,
    exactScoresEstimated: [],
  };
}

app.get('/api/fifa/status', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const access = resolveFifaAccess(req);
  return res.json({
    status: 'OK',
    success: true,
    section: 'FIFA_ESPORTS',
    independentFromRealFootball: true,
    access,
    ...fifaEsportsService.getFifaProviderStatus(),
  });
});

app.get('/api/fifa/diagnostic', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const result = await fifaEsportsService.diagnoseFifaProvider({ bypassCache });
    return res.json({
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      access: resolveFifaAccess(req),
      ...result,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_DIAGNOSTIC_ERROR',
      message: err?.message || 'Erreur lors du diagnostic PandaScore FIFA ESPORTS.',
    });
  }
});

async function handleFifaMatchesRequest(
  req: express.Request,
  res: express.Response,
  forcedMode?: 'all' | 'upcoming' | 'running' | 'past',
) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const access = resolveFifaAccess(req);
    const rawType = forcedMode || String(req.query.type || req.query.status || req.query.filter || req.query.mode || 'all').trim().toLowerCase();
    const mode: 'all' | 'upcoming' | 'running' | 'past' =
      rawType === 'upcoming' || rawType === 'scheduled' || rawType === 'not_started' || rawType === 'a_venir'
        ? 'upcoming'
        : rawType === 'running' || rawType === 'live' || rawType === 'en_cours'
          ? 'running'
          : rawType === 'past' || rawType === 'finished' || rawType === 'termines' || rawType === 'completed'
            ? 'past'
            : 'all';
    const rawLimit = Number(req.query.per_page || req.query.limit) || 50;
    const limit = Math.min(100, Math.max(1, Math.floor(rawLimit)));
    const rawPage = Number(req.query.page) || 1;
    const page = Math.min(1000, Math.max(1, Math.floor(rawPage)));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';

    const matchesRes = await fifaEsportsService.getFifaMatches({ type: mode, limit, page, bypassCache });
    if (!matchesRes.available) {
      return res.json({
        ...matchesRes,
        section: 'FIFA_ESPORTS',
        independentFromRealFootball: true,
        provider: 'PandaScore',
        game: 'EA SPORTS FC / FIFA',
        access,
        type: mode,
        mode,
        page,
        perPage: limit,
        effectivePerPage: limit,
        totalAvailable: null,
        hasMore: false,
        matches: [],
        total: 0,
        count: 0,
        fetchedAt: matchesRes.updatedAtUtc,
      });
    }

    const historyRes = mode === 'past' && limit >= 60
      ? matchesRes
      : await fifaEsportsService.getFifaHistoryPool({ perPage: 100, maxPages: 2, bypassCache: false });
    const historyPool = fifaEsportsService.deduplicateFifaMatches(
      historyRes.available ? [...historyRes.data, ...matchesRes.data] : matchesRes.data,
    );
    const scoreUnit = fifaEsportsService.detectFifaScoreUnit(historyPool);

    const enriched = matchesRes.data.map((m) => ({
      ...m,
      analysis: gateFifaAnalysisForAccess(
        fifaEsportsService.buildFifaMatchAnalysis(m, historyPool),
        access.isVipUnlocked,
      ),
    }));

    const emptyMessage = enriched.length === 0
      ? (mode === 'upcoming'
          ? (matchesRes.upcomingDiagnostics?.explanation || 'Aucun match EA SPORTS FC / FIFA programmé actuellement sur PandaScore. Consultez l’historique officiel (Terminés).')
          : mode === 'running'
            ? 'Aucun match EA SPORTS FC / FIFA en cours actuellement sur PandaScore. Consultez l’historique officiel (Terminés).'
            : 'Aucun match EA SPORTS FC / FIFA retourné par PandaScore pour ce filtre.')
      : matchesRes.message;

    const paginationMeta = matchesRes.paginationMeta;
    const effectivePerPage = paginationMeta?.effectivePerPage || limit;
    const honestHasMore = typeof paginationMeta?.hasMore === 'boolean'
      ? paginationMeta.hasMore
      : (enriched.length > 0 && enriched.length >= effectivePerPage);

    return res.json({
      ...matchesRes,
      message: emptyMessage,
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      provider: 'PandaScore',
      game: 'EA SPORTS FC / FIFA',
      scoreUnit,
      goalsStatsAvailable: scoreUnit === 'goals',
      access,
      type: mode,
      mode,
      page,
      perPage: limit,
      effectivePerPage,
      pageHeader: paginationMeta?.pageHeader ?? page,
      perPageHeader: paginationMeta?.perPageHeader ?? effectivePerPage,
      totalAvailable: paginationMeta?.totalHeader ?? null,
      pagination: paginationMeta || null,
      hasMore: honestHasMore,
      total: enriched.length,
      count: enriched.length,
      matches: enriched,
      fetchedAt: matchesRes.updatedAtUtc,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_MATCHES_ERROR',
      message: err?.message || 'Erreur lors de la récupération des matchs FIFA ESPORTS.',
      matches: [],
      total: 0,
      count: 0,
    });
  }
}

app.get('/api/fifa/matches', (req, res) => handleFifaMatchesRequest(req, res));

// Routes explicites enregistrées AVANT /:matchId pour éviter toute collision Express (HTTP 400)
app.get('/api/fifa/matches/upcoming', (req, res) => handleFifaMatchesRequest(req, res, 'upcoming'));
app.get('/api/fifa/matches/running', (req, res) => handleFifaMatchesRequest(req, res, 'running'));
app.get('/api/fifa/matches/past', (req, res) => handleFifaMatchesRequest(req, res, 'past'));

app.get('/api/fifa/matches/:matchId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const rawId = String(req.params.matchId || '').trim();
  if (!/^\d+$/.test(rawId)) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      error: 'INVALID_FIFA_MATCH_ID',
      message: 'Identifiant de match FIFA invalide (nombre entier attendu).',
    });
  }
  const matchId = Number(rawId);
  const access = resolveFifaAccess(req);
  try {
    const [allRes, pastRes] = await Promise.all([
      fifaEsportsService.getFifaMatches({ type: 'all', limit: 80 }),
      fifaEsportsService.getFifaHistoryPool({ perPage: 100, maxPages: 2 }),
    ]);
    if (!allRes.available) {
      return res.json({
        ...allRes,
        section: 'FIFA_ESPORTS',
        independentFromRealFootball: true,
        access,
        match: null,
        analysis: null,
      });
    }
    const found = allRes.data.find((m) => m.id === matchId)
      || (pastRes.available ? pastRes.data.find((m) => m.id === matchId) : undefined);
    if (!found) {
      return res.status(404).json({
        status: 'ERROR',
        success: false,
        error: 'FIFA_MATCH_NOT_FOUND',
        message: `Aucun match FIFA ESPORTS trouvé avec l’ID ${matchId}.`,
      });
    }
    const historyPool = pastRes.available ? pastRes.data : [];
    const analysis = gateFifaAnalysisForAccess(
      fifaEsportsService.buildFifaMatchAnalysis(found, historyPool),
      access.isVipUnlocked,
    );
    return res.json({
      status: 'OK',
      success: true,
      available: true,
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      access,
      match: found,
      analysis,
      source: 'PandaScore REST API',
      updatedAtUtc: allRes.updatedAtUtc,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_MATCH_DETAIL_ERROR',
      message: err?.message || 'Erreur lors de l’analyse du match FIFA ESPORTS.',
    });
  }
});

app.get('/api/fifa/players', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const access = resolveFifaAccess(req);
    const limit = Math.min(100, Math.max(1, Number(req.query.limit) || 50));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const [playersRes, teamsRes] = await Promise.all([
      fifaEsportsService.getFifaPlayers({ limit, bypassCache }),
      fifaEsportsService.getFifaTeams({ limit, bypassCache }),
    ]);
    const available = playersRes.available || teamsRes.available;
    return res.json({
      status: available ? 'OK' : 'UNAVAILABLE',
      success: available,
      available,
      statusLabel: available ? 'DONNÉES RÉELLES' : 'DONNÉES INDISPONIBLES',
      reasonCode: available ? null : (playersRes.reasonCode || teamsRes.reasonCode),
      message: available
        ? `${playersRes.data.length} joueur(s) pro et ${teamsRes.data.length} équipe(s) récupérés depuis PandaScore.`
        : playersRes.message,
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      access,
      players: playersRes.data,
      teams: teamsRes.data,
      source: 'PandaScore REST API',
      updatedAtUtc: playersRes.updatedAtUtc,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_PLAYERS_ERROR',
      message: err?.message || 'Erreur lors du chargement des joueurs/équipes FIFA ESPORTS.',
    });
  }
});

app.get('/api/fifa/competitions', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const access = resolveFifaAccess(req);
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const [upcomingRes, runningRes, pastRes] = await Promise.all([
      fifaEsportsService.getFifaMatches({ type: 'upcoming', limit: 50, page: 1, bypassCache }),
      fifaEsportsService.getFifaMatches({ type: 'running', limit: 50, page: 1, bypassCache }),
      fifaEsportsService.getFifaHistoryPool({ perPage: 100, maxPages: 2, bypassCache }),
    ]);
    const anyAvailable = upcomingRes.available || runningRes.available || pastRes.available;
    const combined = fifaEsportsService.deduplicateFifaMatches([
      ...runningRes.data,
      ...upcomingRes.data,
      ...pastRes.data,
    ]);
    const scoreUnit = fifaEsportsService.detectFifaScoreUnit(combined);
    const competitions = anyAvailable
      ? fifaEsportsService.summarizeFifaCompetitions(combined)
      : [];
    const baseRes = pastRes.available ? pastRes : (upcomingRes.available ? upcomingRes : runningRes);
    return res.json({
      status: anyAvailable ? 'OK' : 'UNAVAILABLE',
      success: anyAvailable,
      available: anyAvailable,
      statusLabel: baseRes.statusLabel,
      reasonCode: anyAvailable ? null : baseRes.reasonCode,
      message: anyAvailable
        ? `${competitions.length} compétition(s) officielle(s) analysée(s) sur ${combined.length} match(s) unique(s) PandaScore.`
        : baseRes.message,
      gameSlugUsed: baseRes.gameSlugUsed,
      source: 'PandaScore REST API',
      cached: baseRes.cached,
      updatedAtUtc: baseRes.updatedAtUtc,
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      scoreUnit,
      goalsStatsAvailable: scoreUnit === 'goals',
      access,
      count: competitions.length,
      competitions,
      disclaimer: baseRes.disclaimer,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_COMPETITIONS_ERROR',
      message: err?.message || 'Erreur lors de l’analyse des compétitions FIFA ESPORTS.',
    });
  }
});

app.get('/api/fifa/history', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const access = resolveFifaAccess(req);
    const limit = Math.min(100, Math.max(1, Number(req.query.per_page || req.query.limit) || 60));
    const rawPage = Number(req.query.page) || 1;
    const page = Math.min(1000, Math.max(1, Math.floor(rawPage)));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const [pastRes, backtestPoolRes] = await Promise.all([
      fifaEsportsService.getFifaMatches({ type: 'past', limit, page, bypassCache }),
      page === 1 && limit >= 60
        ? Promise.resolve(null)
        : fifaEsportsService.getFifaHistoryPool({ perPage: 100, maxPages: 2, bypassCache: false }),
    ]);
    const scored = fifaEsportsService.deduplicateFifaMatches(
      pastRes.data.filter((m) => m.isOfficialScore),
    );
    const backtestSource = backtestPoolRes && backtestPoolRes.available
      ? fifaEsportsService.deduplicateFifaMatches([...backtestPoolRes.data, ...scored])
      : scored;
    const scoreUnit = fifaEsportsService.detectFifaScoreUnit(backtestSource);
    const eloMap = fifaEsportsService.computeFifaEloRatings(backtestSource);
    const perfMap = new Map<number, { id: number; name: string }>();
    for (const m of backtestSource) {
      if (!m.isOfficialScore) continue;
      if (m.homeTeam.id > 0) perfMap.set(m.homeTeam.id, { id: m.homeTeam.id, name: m.homeTeam.name });
      if (m.awayTeam.id > 0) perfMap.set(m.awayTeam.id, { id: m.awayTeam.id, name: m.awayTeam.name });
    }
    const performances = Array.from(perfMap.values())
      .map((e) => fifaEsportsService.computeTeamPerformance(e.id, e.name, backtestSource, eloMap))
      .sort((a, b) => (b.eloRating ?? 1500) - (a.eloRating ?? 1500) || (b.winRatePct ?? -1) - (a.winRatePct ?? -1))
      .slice(0, 40);
    const backtest = fifaEsportsService.runFifaBacktest(backtestSource);
    const pastPagination = pastRes.paginationMeta;
    const effectivePerPage = pastPagination?.effectivePerPage || limit;
    const honestHasMore = typeof pastPagination?.hasMore === 'boolean'
      ? pastPagination.hasMore
      : (pastRes.data.length > 0 && pastRes.data.length >= effectivePerPage);

    return res.json({
      status: pastRes.status,
      success: pastRes.success,
      available: pastRes.available,
      statusLabel: pastRes.statusLabel,
      reasonCode: pastRes.reasonCode,
      message: pastRes.available
        ? `${scored.length} résultat(s) officiel(s) (page ${page}) · Backtest sans fuite sur ${backtest.evaluatedMatches} match(s) unique(s).`
        : pastRes.message,
      gameSlugUsed: pastRes.gameSlugUsed,
      source: 'PandaScore REST API',
      cached: pastRes.cached,
      updatedAtUtc: pastRes.updatedAtUtc,
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      scoreUnit,
      goalsStatsAvailable: scoreUnit === 'goals',
      access,
      page,
      perPage: limit,
      effectivePerPage,
      totalAvailable: pastPagination?.totalHeader ?? null,
      pagination: pastPagination || null,
      rateLimit: pastRes.rateLimit || null,
      hasMore: honestHasMore,
      resultsCount: scored.length,
      results: scored,
      performances,
      backtest,
      disclaimer: pastRes.disclaimer,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_HISTORY_ERROR',
      message: err?.message || 'Erreur lors de la récupération de l’historique FIFA ESPORTS.',
    });
  }
});

app.get('/api/fifa/overview', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const access = resolveFifaAccess(req);
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const status = fifaEsportsService.getFifaProviderStatus();
    if (!status.configured) {
      return res.json({
        status: 'UNAVAILABLE',
        success: false,
        available: false,
        statusLabel: 'DONNÉES INDISPONIBLES',
        reasonCode: 'API_KEY_MISSING',
        message: status.note,
        section: 'FIFA_ESPORTS',
        independentFromRealFootball: true,
        access,
        provider: status,
        counts: { upcoming: 0, running: 0, finished: 0, competitions: 0 },
        competitions: [],
        matches: [],
        disclaimer: 'Rubrique FIFA ESPORTS indépendante du football réel. Aucune donnée ni statistique inventée.',
      });
    }
    const [runningRes, upcomingRes, pastPoolRes] = await Promise.all([
      fifaEsportsService.getFifaMatches({ type: 'running', limit: 50, bypassCache }),
      fifaEsportsService.getFifaMatches({ type: 'upcoming', limit: 50, bypassCache }),
      fifaEsportsService.getFifaHistoryPool({ perPage: 100, maxPages: 2, bypassCache }),
    ]);
    const anyAvailable = runningRes.available || upcomingRes.available || pastPoolRes.available;
    const allMatches = fifaEsportsService.deduplicateFifaMatches([
      ...(runningRes.available ? runningRes.data : []),
      ...(upcomingRes.available ? upcomingRes.data : []),
      ...(pastPoolRes.available ? pastPoolRes.data : []),
    ]);
    const pastMatches = pastPoolRes.available ? pastPoolRes.data : [];
    const scoreUnit = fifaEsportsService.detectFifaScoreUnit(allMatches);
    const competitions = fifaEsportsService.summarizeFifaCompetitions(allMatches);
    const matches = allMatches.slice(0, 25).map((m) => ({
      ...m,
      analysis: gateFifaAnalysisForAccess(
        fifaEsportsService.buildFifaMatchAnalysis(m, pastMatches),
        access.isVipUnlocked,
      ),
    }));
    const backtest = fifaEsportsService.runFifaBacktest(pastMatches);
    const baseRes = pastPoolRes.available ? pastPoolRes : (upcomingRes.available ? upcomingRes : runningRes);
    return res.json({
      status: anyAvailable ? 'OK' : 'UNAVAILABLE',
      success: anyAvailable,
      available: anyAvailable,
      statusLabel: baseRes.statusLabel,
      reasonCode: anyAvailable ? null : baseRes.reasonCode,
      message: anyAvailable
        ? `Données réelles PandaScore (/${baseRes.gameSlugUsed || fifaEsportsService.FIFA_FALLBACK_GAME_SLUG}) : ${runningRes.data.length} en cours, ${upcomingRes.data.length} à venir, ${pastMatches.filter((m) => m.isOfficialScore).length} terminé(s) dédupliqué(s).`
        : baseRes.message,
      section: 'FIFA_ESPORTS',
      independentFromRealFootball: true,
      scoreUnit,
      goalsStatsAvailable: scoreUnit === 'goals',
      access,
      provider: status,
      upcomingDiagnostics: upcomingRes.upcomingDiagnostics || null,
      counts: {
        upcoming: allMatches.filter((m) => m.status === 'not_started').length,
        running: allMatches.filter((m) => m.status === 'running').length,
        finished: allMatches.filter((m) => m.status === 'finished' && m.isOfficialScore).length,
        competitions: competitions.length,
      },
      competitions,
      matches,
      backtestSummary: {
        evaluatedMatches: backtest.evaluatedMatches,
        hits: backtest.outcomeMarket.hits,
        misses: backtest.outcomeMarket.misses,
        hitRatePct: backtest.outcomeMarket.hitRatePct,
        brierScore: backtest.outcomeMarket.brierScore,
      },
      source: 'PandaScore REST API',
      updatedAtUtc: baseRes.updatedAtUtc,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'FIFA_OVERVIEW_ERROR',
      message: err?.message || 'Erreur lors du chargement de la rubrique FIFA ESPORTS.',
    });
  }
});

app.get('/api/standings', async (req, res) => {
  try {
    const code = String(req.query.competition || req.query.code || 'PL').trim().toUpperCase();
    const bypassCache = String(req.query.refresh || '') === '1' || String(req.query.bypassCache || '') === 'true';
    const result = await footballService.getCompetitionStandings(code, { bypassCache });
    if (result.status === 'ERROR') {
      return sendApiError(res, result.httpStatus || 503, result);
    }
    return res.json(result);
  } catch (err: any) {
    return sendApiError(res, 500, {
      status: 'ERROR',
      success: false,
      error: 'STANDINGS_INTERNAL_ERROR',
      message: err?.message || 'Erreur lors de la récupération du classement officiel.'
    });
  }
});

// ================= MODULE « RENSEIGNEMENTS ÉQUIPES » (AUTO + MANUEL ADMIN + COMPARAISON) =================

const TEAM_INTEL_MATCHES_CACHE_TTL_MS = 15 * 60 * 1000;
const teamIntelMatchesCache = new Map<number, { fetchedAtMs: number; fetchedAtUtc: string; matches: any[] }>();

function buildLabTeamIntelligenceSummary(
  homeId: number | null,
  homeName: string,
  awayId: number | null,
  awayName: string,
  competitionCode: string | null,
  hasAutoH2H: boolean,
) {
  const homeManual = teamIntelService.findManualTeamOverride(homeId, homeName);
  const awayManual = teamIntelService.findManualTeamOverride(awayId, awayName);
  const manualH2H = teamIntelService.findManualH2HOverride(homeId, homeName, awayId, awayName);
  const hasManual = Boolean(homeManual || awayManual || manualH2H);
  return {
    connected: true,
    moduleTitle: 'RENSEIGNEMENTS ÉQUIPES',
    competitionCode: competitionCode || homeManual?.competitionCode || awayManual?.competitionCode || null,
    homeManualPresent: Boolean(homeManual),
    awayManualPresent: Boolean(awayManual),
    manualH2HPresent: Boolean(manualH2H),
    manualH2HMatchesCount: manualH2H ? manualH2H.matches.length : 0,
    autoH2HPresent: hasAutoH2H,
    dataMix: hasManual ? 'AUTO_PLUS_MANUAL' : 'AUTO_ONLY',
    updatedAtUtc: homeManual?.updatedAtUtc || awayManual?.updatedAtUtc || manualH2H?.updatedAtUtc || null,
  };
}

async function fetchTeamFinishedMatchesUpTo10(
  teamId: number | null,
  limit = 10,
  bypassCache = false,
): Promise<{ matches: any[]; fetchedAtUtc: string | null; sourceLabel: string; warning: string | null }> {
  if (!teamId || !Number.isFinite(teamId) || teamId <= 0) {
    return { matches: [], fetchedAtUtc: null, sourceLabel: 'INDISPONIBLE', warning: 'Identifiant équipe football-data.org absent.' };
  }
  const safeLimit = Math.min(10, Math.max(5, Math.floor(limit || 10)));
  const cached = teamIntelMatchesCache.get(teamId);
  if (!bypassCache && cached && Date.now() - cached.fetchedAtMs < TEAM_INTEL_MATCHES_CACHE_TTL_MS) {
    return {
      matches: cached.matches.slice(0, safeLimit),
      fetchedAtUtc: cached.fetchedAtUtc,
      sourceLabel: 'football-data.org v4 (cache)',
      warning: null,
    };
  }

  const keyMeta = footballService.resolveFootballApiKeyMeta();
  if (!keyMeta.key) {
    return {
      matches: [],
      fetchedAtUtc: null,
      sourceLabel: 'INDISPONIBLE',
      warning: 'Clé FOOTBALL_DATA_API_KEY non configurée sur le serveur.',
    };
  }

  const rlSnap = footballService.getRateLimitSnapshot();
  if (!rlSnap.cooldownActive) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 9000);
      try {
        const url = `https://api.football-data.org/v4/teams/${encodeURIComponent(String(teamId))}/matches?status=FINISHED&limit=${safeLimit}`;
        const resp = await fetch(url, {
          headers: { 'X-Auth-Token': keyMeta.key },
          signal: controller.signal,
        });
        if (resp.ok) {
          const data: any = await resp.json();
          const list = Array.isArray(data?.matches) ? data.matches : [];
          const fetchedAtUtc = new Date().toISOString();
          teamIntelMatchesCache.set(teamId, { fetchedAtMs: Date.now(), fetchedAtUtc, matches: list });
          return {
            matches: list.slice(0, safeLimit),
            fetchedAtUtc,
            sourceLabel: 'football-data.org v4 (/teams/matches)',
            warning: null,
          };
        }
        if (resp.status === 429) {
          if (cached) {
            return {
              matches: cached.matches.slice(0, safeLimit),
              fetchedAtUtc: cached.fetchedAtUtc,
              sourceLabel: 'football-data.org v4 (cache secours 429)',
              warning: 'Limite football-data.org atteinte (HTTP 429), cache récent conservé.',
            };
          }
          return {
            matches: [],
            fetchedAtUtc: null,
            sourceLabel: 'INDISPONIBLE',
            warning: 'Limite de requêtes football-data.org atteinte (HTTP 429).',
          };
        }
      } finally {
        clearTimeout(timeout);
      }
    } catch {
      // Fallback below via fetchTeamLast5FinishedMatches
    }
  }

  const fallback = await footballService.fetchTeamLast5FinishedMatches(teamId, { bypassCache });
  if (fallback && fallback.status === 'OK' && Array.isArray(fallback.matches)) {
    const fetchedAtUtc = new Date().toISOString();
    return {
      matches: fallback.matches.slice(0, safeLimit),
      fetchedAtUtc,
      sourceLabel: 'football-data.org v4 (repli 5 derniers matchs)',
      warning: fallback.matches.length < safeLimit ? 'Repli automatique limité aux 5 derniers matchs officiels.' : null,
    };
  }
  return {
    matches: [],
    fetchedAtUtc: null,
    sourceLabel: 'INDISPONIBLE',
    warning: (fallback as any)?.message || 'Historique des matchs officiels indisponible.',
  };
}

function normalizeTextForStandingMatch(name: string): string {
  return String(name || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, ' ')
    .trim();
}

async function resolveAutoTeamIntelData(params: {
  teamId: number | null;
  teamName: string;
  competitionCode: string | null;
  limit: number;
  bypassCache: boolean;
}): Promise<{
  standingRow: any | null;
  competitionCode: string | null;
  competitionName: string | null;
  autoMatches: any[];
  fetchedAtUtc: string | null;
  crestUrl: string | null;
  shortName: string | null;
  warnings: string[];
}> {
  const warnings: string[] = [];
  let standingRow: any | null = null;
  let compCode = params.competitionCode ? params.competitionCode.trim().toUpperCase() : null;
  let compName: string | null = null;
  let crestUrl: string | null = null;
  let shortName: string | null = null;
  let fetchedAtUtc: string | null = null;

  const keyMeta = footballService.resolveFootballApiKeyMeta();
  const [matchesRes, standingsRes] = await Promise.all([
    fetchTeamFinishedMatchesUpTo10(params.teamId, params.limit, params.bypassCache),
    compCode && keyMeta.key
      ? footballService.getCompetitionStandings(compCode, { bypassCache: params.bypassCache }).catch(() => null)
      : Promise.resolve(null),
  ]);

  if (matchesRes.warning) warnings.push(matchesRes.warning);
  if (matchesRes.fetchedAtUtc) fetchedAtUtc = matchesRes.fetchedAtUtc;

  if (standingsRes && (standingsRes as any).status === 'OK' && Array.isArray((standingsRes as any).table)) {
    const sAny = standingsRes as any;
    compCode = sAny.competition?.code || compCode;
    compName = sAny.competition?.name || null;
    const normTarget = normalizeTextForStandingMatch(params.teamName);
    const found = sAny.table.find((row: any) => {
      if (params.teamId && Number(row?.teamId) === params.teamId) return true;
      const rn = normalizeTextForStandingMatch(row?.teamName || '');
      const sn = normalizeTextForStandingMatch(row?.shortName || '');
      return Boolean(normTarget && (rn === normTarget || sn === normTarget || (normTarget.length >= 4 && rn.includes(normTarget))));
    });
    if (found) {
      standingRow = found;
      crestUrl = found.crest || null;
      shortName = found.shortName || null;
      fetchedAtUtc = sAny.updatedAtUtc || fetchedAtUtc;
    } else if (params.teamName) {
      warnings.push(`Équipe introuvable dans le classement ${compCode || ''}.`.trim());
    }
  } else if (compCode && !keyMeta.key) {
    warnings.push('Classement automatique indisponible (FOOTBALL_DATA_API_KEY absente).');
  }

  return {
    standingRow,
    competitionCode: compCode,
    competitionName: compName,
    autoMatches: matchesRes.matches,
    fetchedAtUtc,
    crestUrl,
    shortName,
    warnings,
  };
}

function parseOptionalTeamId(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const s = String(raw).trim();
  if (!s || s.startsWith('manual:')) return null;
  const n = Number(s);
  return Number.isFinite(n) && n > 0 ? Math.floor(n) : null;
}

app.get('/api/team-intel/search', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const q = String(req.query.q || '').trim();
    if (q.length < 2) {
      return res.json({ status: 'OK', success: true, teams: [], manualMatches: [] });
    }
    const qNorm = normalizeTextForStandingMatch(q);
    const manualMatches = teamIntelService
      .listManualTeamOverrides()
      .filter((rec) => normalizeTextForStandingMatch(rec.teamName).includes(qNorm))
      .slice(0, 10)
      .map((rec) => ({
        id: rec.teamId,
        key: rec.key,
        name: rec.teamName,
        competitionCode: rec.competitionCode,
        competitionName: rec.competitionName,
        sourceKind: 'MANUAL',
        updatedAtUtc: rec.updatedAtUtc,
      }));

    const limit = Math.min(20, Math.max(1, Number(req.query.limit) || 12));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const result: any = await footballService.searchTeams(q, { limit, bypassCache });
    if (result?.status === 'ERROR') {
      return res.json({
        status: 'PARTIAL',
        success: true,
        teams: [],
        manualMatches,
        warning: result.message || 'Recherche automatique football-data.org indisponible.',
      });
    }
    return res.json({
      ...result,
      manualMatches,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'TEAM_INTEL_SEARCH_ERROR',
      message: err?.message || 'Erreur lors de la recherche Renseignements Équipes.',
      teams: [],
      manualMatches: [],
    });
  }
});

app.get('/api/team-intel/manual', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const isAdmin = Boolean(verifyOwnerBearerToken(req));
  return res.json({
    status: 'OK',
    success: true,
    isAdmin,
    teams: teamIntelService.listManualTeamOverrides(),
    h2h: teamIntelService.listManualH2HOverrides(),
    updatedAtUtc: new Date().toISOString(),
  });
});

app.post('/api/team-intel/manual', requireOwner, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = (req as any).ownerSession;
  const saved = teamIntelService.saveManualTeamOverride(
    req.body && typeof req.body === 'object' ? req.body : {},
    session?.alias ? `ADMIN ${session.alias}` : 'ADMIN ARON73',
  );
  if (!saved.ok) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      error: 'INVALID_MANUAL_INTEL',
      message: saved.error,
    });
  }
  return res.json({
    status: 'OK',
    success: true,
    record: saved.record,
    message: `Renseignements manuels enregistrés pour ${saved.record.teamName}.`,
  });
});

app.post('/api/team-intel/manual/h2h', requireOwner, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const session = (req as any).ownerSession;
  const saved = teamIntelService.saveManualH2HOverride(
    req.body && typeof req.body === 'object' ? req.body : {},
    session?.alias ? `ADMIN ${session.alias}` : 'ADMIN ARON73',
  );
  if (!saved.ok) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      error: 'INVALID_MANUAL_H2H',
      message: saved.error,
    });
  }
  return res.json({
    status: 'OK',
    success: true,
    record: saved.record,
    message: `Confrontations H2H manuelles enregistrées (${saved.record.matches.length} match(s)).`,
  });
});

app.delete('/api/team-intel/manual/h2h/:pairKey', requireOwner, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const pairKey = decodeURIComponent(String(req.params.pairKey || '')).trim();
  const removed = teamIntelService.deleteManualH2HOverride(pairKey);
  if (!removed) {
    return res.status(404).json({
      status: 'ERROR',
      success: false,
      error: 'NOT_FOUND',
      message: 'Entrée H2H manuelle introuvable.',
    });
  }
  return res.json({ status: 'OK', success: true, deletedPairKey: pairKey });
});

app.delete('/api/team-intel/manual/:key', requireOwner, (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const key = decodeURIComponent(String(req.params.key || '')).trim();
  const removed = teamIntelService.deleteManualTeamOverride(key);
  if (!removed) {
    return res.status(404).json({
      status: 'ERROR',
      success: false,
      error: 'NOT_FOUND',
      message: 'Fiche manuelle équipe introuvable.',
    });
  }
  return res.json({ status: 'OK', success: true, deletedKey: key });
});

app.get('/api/team-intel/team/:teamId', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const rawParam = String(req.params.teamId || '').trim();
    const teamId = parseOptionalTeamId(rawParam);
    const manualByKey = rawParam.startsWith('manual:')
      ? teamIntelService.listManualTeamOverrides().find((r) => r.key === rawParam.slice(7)) || null
      : null;
    const teamName = String(req.query.name || manualByKey?.teamName || '').trim();
    const competitionCode = req.query.competition ? String(req.query.competition).trim().toUpperCase() : null;
    const limit = Math.min(10, Math.max(5, Number(req.query.limit) || 10));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';

    if (!teamId && !teamName && !manualByKey) {
      return res.status(400).json({
        status: 'ERROR',
        success: false,
        error: 'MISSING_TEAM_IDENTIFIER',
        message: 'Fournissez un identifiant officiel football-data.org ou le nom de l’équipe (?name=).',
      });
    }

    const manual = manualByKey || teamIntelService.findManualTeamOverride(teamId, teamName);
    const effectiveName = teamName || manual?.teamName || `Équipe #${teamId}`;
    const autoData = await resolveAutoTeamIntelData({
      teamId,
      teamName: effectiveName,
      competitionCode: competitionCode || manual?.competitionCode || null,
      limit,
      bypassCache,
    });

    const profile = teamIntelService.buildTeamIntelProfile({
      teamId,
      teamName: autoData.standingRow?.teamName || effectiveName,
      shortName: autoData.shortName,
      crestUrl: autoData.crestUrl,
      competitionCode: autoData.competitionCode,
      competitionName: autoData.competitionName,
      autoStandingRow: autoData.standingRow,
      autoMatches: autoData.autoMatches,
      autoFetchedAtUtc: autoData.fetchedAtUtc,
      manualOverride: manual,
      maxMatches: limit,
    });

    return res.json({
      status: 'OK',
      success: true,
      profile,
      warnings: autoData.warnings,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'TEAM_INTEL_PROFILE_ERROR',
      message: err?.message || 'Erreur lors de la récupération des renseignements équipe.',
    });
  }
});

app.get('/api/team-intel/compare', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const homeId = parseOptionalTeamId(req.query.homeId);
    const awayId = parseOptionalTeamId(req.query.awayId);
    const homeName = String(req.query.homeName || '').trim();
    const awayName = String(req.query.awayName || '').trim();
    const competitionCode = req.query.competition ? String(req.query.competition).trim().toUpperCase() : null;
    const matchId = req.query.matchId ? String(req.query.matchId).trim() : null;
    const limit = Math.min(10, Math.max(5, Number(req.query.limit) || 10));
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';

    if ((!homeId && !homeName) || (!awayId && !awayName)) {
      return res.status(400).json({
        status: 'ERROR',
        success: false,
        error: 'MISSING_TEAMS',
        message: 'Sélectionnez deux équipes (domicile et extérieur) pour lancer la comparaison.',
      });
    }

    const homeManual = teamIntelService.findManualTeamOverride(homeId, homeName);
    const awayManual = teamIntelService.findManualTeamOverride(awayId, awayName);
    const resolvedHomeName = homeName || homeManual?.teamName || `Équipe #${homeId}`;
    const resolvedAwayName = awayName || awayManual?.teamName || `Équipe #${awayId}`;

    const [homeAuto, awayAuto, h2hRes] = await Promise.all([
      resolveAutoTeamIntelData({
        teamId: homeId,
        teamName: resolvedHomeName,
        competitionCode: competitionCode || homeManual?.competitionCode || null,
        limit,
        bypassCache,
      }),
      resolveAutoTeamIntelData({
        teamId: awayId,
        teamName: resolvedAwayName,
        competitionCode: competitionCode || awayManual?.competitionCode || null,
        limit,
        bypassCache,
      }),
      matchId && /^\d+$/.test(matchId)
        ? footballService.getMatchHeadToHead(matchId).catch(() => null)
        : Promise.resolve(null),
    ]);

    const autoH2HMatches: any[] = [];
    if (h2hRes && (h2hRes as any).status === 'OK') {
      const h2hObj = (h2hRes as any).head2head;
      if (Array.isArray(h2hObj?.matches)) {
        autoH2HMatches.push(...h2hObj.matches);
      } else if (Array.isArray(h2hObj)) {
        autoH2HMatches.push(...h2hObj);
      }
    }

    const homeProfile = teamIntelService.buildTeamIntelProfile({
      teamId: homeId,
      teamName: homeAuto.standingRow?.teamName || resolvedHomeName,
      shortName: homeAuto.shortName,
      crestUrl: homeAuto.crestUrl,
      competitionCode: homeAuto.competitionCode,
      competitionName: homeAuto.competitionName,
      autoStandingRow: homeAuto.standingRow,
      autoMatches: homeAuto.autoMatches,
      autoFetchedAtUtc: homeAuto.fetchedAtUtc,
      manualOverride: homeManual,
      maxMatches: limit,
    });
    const awayProfile = teamIntelService.buildTeamIntelProfile({
      teamId: awayId,
      teamName: awayAuto.standingRow?.teamName || resolvedAwayName,
      shortName: awayAuto.shortName,
      crestUrl: awayAuto.crestUrl,
      competitionCode: awayAuto.competitionCode,
      competitionName: awayAuto.competitionName,
      autoStandingRow: awayAuto.standingRow,
      autoMatches: awayAuto.autoMatches,
      autoFetchedAtUtc: awayAuto.fetchedAtUtc,
      manualOverride: awayManual,
      maxMatches: limit,
    });

    const comparison = teamIntelService.compareTeamsIntelligence({
      homeTeam: homeProfile,
      awayTeam: awayProfile,
      autoH2HMatches,
      manualH2H: teamIntelService.findManualH2HOverride(homeId, homeProfile.teamName, awayId, awayProfile.teamName),
    });

    return res.json({
      status: 'OK',
      success: true,
      comparison,
      warnings: [...homeAuto.warnings, ...awayAuto.warnings],
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'TEAM_INTEL_COMPARE_ERROR',
      message: err?.message || 'Erreur lors de la comparaison Renseignements Équipes.',
    });
  }
});

// =============================================================================
// MODULE « SCORES EXACTS RÉELS » (Direct • Mi-temps • Finaux • Prédictions • Comparaison)
// =============================================================================

function mapMatchToExactScoreItem(m: any) {
  const matchId = String(m?.id ?? '').trim();
  const fullTime = exactScoresService.normalizeScorePair(m?.score?.fullTime);
  const halfTime = exactScoresService.normalizeScorePair(m?.score?.halfTime);
  const tracked = exactScoresService.getTrackedPrediction(matchId);
  const status = String(m?.status || 'UNKNOWN').toUpperCase();
  const isLive = exactScoresService.isLiveMatchStatus(status);
  const isFinished = exactScoresService.isFinishedMatchStatus(status);

  return {
    matchId,
    utcDate: m?.utcDate || null,
    ouagaDateKey: m?.ouagaDateKey || null,
    kickoffTimeOuaga: m?.kickoffTimeOuaga || null,
    status,
    isLive,
    isFinished,
    competitionCode: m?.competition?.code || null,
    competitionName: m?.competition?.name || null,
    competitionEmblem: m?.competition?.emblem || null,
    homeTeam: {
      id: m?.homeTeam?.id ?? null,
      name: m?.homeTeam?.name || 'INDISPONIBLE',
      shortName: m?.homeTeam?.shortName || null,
      crest: m?.homeTeam?.crest || null,
    },
    awayTeam: {
      id: m?.awayTeam?.id ?? null,
      name: m?.awayTeam?.name || 'INDISPONIBLE',
      shortName: m?.awayTeam?.shortName || null,
      crest: m?.awayTeam?.crest || null,
    },
    score: {
      fullTime,
      fullTimeLabel: exactScoresService.formatScorePair(fullTime),
      halfTime,
      halfTimeLabel: exactScoresService.formatScorePair(halfTime),
      winner: m?.score?.winner ? String(m.score.winner) : null,
      duration: m?.score?.duration ? String(m.score.duration) : null,
    },
    trackedPrediction: tracked
      ? {
          predictedAtUtc: tracked.predictedAtUtc,
          mostLikelyScore: tracked.prediction.mostLikelyScore,
          mostLikelyScorePct: tracked.prediction.mostLikelyScorePct,
          top3Scores: tracked.prediction.topScores.slice(0, 3),
          probabilities1N2: tracked.prediction.probabilities1N2,
          evaluation: tracked.evaluation,
        }
      : null,
  };
}

app.get('/api/exact-scores/board', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const historyDays = Math.min(14, Math.max(1, Number(req.query.days) || 7));

    const [todayRes, historyRes] = await Promise.all([
      footballService.getRealMatches({ refresh: bypassCache ? '1' : undefined }).catch(() => null),
      footballService.getHistoryMatches({ days: String(historyDays), refresh: bypassCache ? '1' : undefined }).catch(() => null),
    ]);

    const todayRaw: any[] = Array.isArray((todayRes as any)?.matches) ? (todayRes as any).matches : [];
    const historyRaw: any[] = Array.isArray((historyRes as any)?.matches) ? (historyRes as any).matches : [];

    // Reconcile tracked predictions automatically with official scores from football-data.org v4
    const combinedRaw = [...todayRaw, ...historyRaw];
    const reconciliation = exactScoresService.reconcileRecordsWithMatches(combinedRaw);

    const seenIds = new Set<string>();
    const liveMatches: any[] = [];
    const todayMatches: any[] = [];
    const recentFinished: any[] = [];

    for (const m of todayRaw) {
      const id = String(m?.id ?? '').trim();
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const item = mapMatchToExactScoreItem(m);
      if (item.isLive) liveMatches.push(item);
      else if (item.isFinished) recentFinished.push(item);
      else todayMatches.push(item);
    }

    for (const m of historyRaw) {
      const id = String(m?.id ?? '').trim();
      if (!id || seenIds.has(id)) continue;
      seenIds.add(id);
      const item = mapMatchToExactScoreItem(m);
      if (item.isFinished) recentFinished.push(item);
      else if (item.isLive) liveMatches.push(item);
    }

    recentFinished.sort((a, b) => (Date.parse(b.utcDate || '') || 0) - (Date.parse(a.utcDate || '') || 0));

    const trackedRecords = exactScoresService.listTrackedPredictions();
    const comparisonMetrics = exactScoresService.computeComparisonMetrics(trackedRecords);

    const warnings: string[] = [];
    if (!todayRes || (todayRes as any)?.status === 'ERROR') {
      warnings.push((todayRes as any)?.message || 'Matchs du jour / en direct temporairement indisponibles.');
    }
    if (!historyRes || (historyRes as any)?.status === 'ERROR') {
      warnings.push((historyRes as any)?.message || 'Historique des résultats officiels temporairement indisponible.');
    }

    return res.json({
      status: 'OK',
      success: true,
      module: 'SCORES_EXACTS_REELS',
      provider: 'football-data.org v4',
      timezone: 'Africa/Ouagadougou',
      serverTime: new Date().toISOString(),
      reconciledCount: reconciliation.reconciledCount,
      counts: {
        live: liveMatches.length,
        today: todayMatches.length,
        finished: recentFinished.length,
        tracked: trackedRecords.length,
      },
      liveMatches,
      todayMatches,
      recentFinished: recentFinished.slice(0, 60),
      comparisonMetrics,
      warnings,
      disclaimer: exactScoresService.EXACT_SCORES_DISCLAIMER,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'EXACT_SCORES_BOARD_ERROR',
      message: err?.message || 'Erreur lors du chargement des scores exacts réels.',
    });
  }
});

app.get('/api/exact-scores/history', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';
    const days = Math.min(14, Math.max(1, Number(req.query.days) || 14));
    const competition = req.query.competition ? String(req.query.competition).trim().toUpperCase() : '';

    const historyRes: any = await footballService.getHistoryMatches({
      days: String(days),
      competition: competition || undefined,
      refresh: bypassCache ? '1' : undefined,
    });

    if (!historyRes || historyRes.status === 'ERROR') {
      return sendApiError(res, historyRes?.httpStatus || 503, {
        status: 'ERROR',
        success: false,
        error: historyRes?.error || 'HISTORY_UNAVAILABLE',
        message: historyRes?.message || 'Historique officiel indisponible.',
        results: [],
      });
    }

    const rawMatches: any[] = Array.isArray(historyRes.matches) ? historyRes.matches : [];
    exactScoresService.reconcileRecordsWithMatches(rawMatches);

    const results = rawMatches
      .filter((m) => exactScoresService.isFinishedMatchStatus(m?.status))
      .map(mapMatchToExactScoreItem)
      .sort((a, b) => (Date.parse(b.utcDate || '') || 0) - (Date.parse(a.utcDate || '') || 0));

    const trackedRecords = exactScoresService.listTrackedPredictions();
    const comparisonMetrics = exactScoresService.computeComparisonMetrics(trackedRecords);

    return res.json({
      status: 'OK',
      success: true,
      provider: 'football-data.org v4',
      days,
      competition: competition || null,
      total: results.length,
      results,
      comparisonMetrics,
      disclaimer: exactScoresService.EXACT_SCORES_DISCLAIMER,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'EXACT_SCORES_HISTORY_ERROR',
      message: err?.message || 'Erreur lors du chargement de l\'historique des scores.',
    });
  }
});

app.get('/api/exact-scores/comparisons', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const shouldReconcile = req.query.reconcile !== '0';
    let reconciledCount = 0;

    if (shouldReconcile) {
      const [todayRes, historyRes] = await Promise.all([
        footballService.getRealMatches({}).catch(() => null),
        footballService.getHistoryMatches({ days: '14' }).catch(() => null),
      ]);
      const combined = [
        ...(Array.isArray((todayRes as any)?.matches) ? (todayRes as any).matches : []),
        ...(Array.isArray((historyRes as any)?.matches) ? (historyRes as any).matches : []),
      ];
      if (combined.length > 0) {
        reconciledCount = exactScoresService.reconcileRecordsWithMatches(combined).reconciledCount;
      }
    }

    const records = exactScoresService.listTrackedPredictions();
    const comparisonMetrics = exactScoresService.computeComparisonMetrics(records);

    return res.json({
      status: 'OK',
      success: true,
      provider: 'football-data.org v4',
      reconciledCount,
      comparisonMetrics,
      records: records.slice(0, 120),
      disclaimer: exactScoresService.EXACT_SCORES_DISCLAIMER,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'EXACT_SCORES_COMPARISONS_ERROR',
      message: err?.message || 'Erreur lors de la comparaison prédictions / résultats.',
    });
  }
});

async function handleExactScoreMatchDetail(req: express.Request, res: express.Response, autoTrack: boolean) {
  res.setHeader('Cache-Control', 'no-store');
  try {
    const matchId = String(req.params.matchId || '').trim();
    if (!footballService.isValidNumericId(matchId)) {
      return res.status(400).json({
        status: 'ERROR',
        success: false,
        error: 'INVALID_MATCH_ID',
        message: `Identifiant match invalide (${matchId}). Un entier positif est requis.`,
      });
    }
    const bypassCache = req.query.refresh === '1' || req.query.refresh === 'true';

    const analysisRes: any = await footballService.analyzeMatchById(matchId, { bypassCache });
    if (!analysisRes || analysisRes.status === 'ERROR') {
      return sendApiError(res, analysisRes?.httpStatus || 503, {
        status: 'ERROR',
        success: false,
        error: analysisRes?.error || 'EXACT_SCORE_ANALYSIS_ERROR',
        message: analysisRes?.message || 'Analyse de score exact indisponible pour ce match.',
      });
    }

    // Lookup official live/HT/FT score from server caches (zero extra API quota burn)
    let matchedRaw: any = null;
    try {
      const [todayRes, historyRes] = await Promise.all([
        footballService.getRealMatches({}).catch(() => null),
        footballService.getHistoryMatches({ days: '14' }).catch(() => null),
      ]);
      const pool = [
        ...(Array.isArray((todayRes as any)?.matches) ? (todayRes as any).matches : []),
        ...(Array.isArray((historyRes as any)?.matches) ? (historyRes as any).matches : []),
      ];
      matchedRaw = pool.find((m) => String(m?.id ?? '') === matchId) || null;
    } catch {
      matchedRaw = null;
    }

    const officialStatus = String(
      matchedRaw?.status || analysisRes?.match?.status || analysisRes?.analysis?.status || 'UNKNOWN',
    ).toUpperCase();
    const rawScore = matchedRaw?.score || analysisRes?.match?.score || analysisRes?.analysis?.score || null;
    const fullTime = exactScoresService.normalizeScorePair(rawScore?.fullTime);
    const halfTime = exactScoresService.normalizeScorePair(rawScore?.halfTime);
    const officialResult =
      officialStatus !== 'UNKNOWN' || fullTime.home !== null || halfTime.home !== null
        ? {
            status: officialStatus,
            fullTime,
            halfTime,
            winner: rawScore?.winner ? String(rawScore.winner) : null,
            updatedAtUtc: new Date().toISOString(),
          }
        : null;

    const freshPrediction = exactScoresService.buildPredictionFromAnalysis(analysisRes);
    const homeName = matchedRaw?.homeTeam?.name || analysisRes?.homeTeam?.name || analysisRes?.analysis?.homeTeam || 'Domicile';
    const awayName = matchedRaw?.awayTeam?.name || analysisRes?.awayTeam?.name || analysisRes?.analysis?.awayTeam || 'Extérieur';
    const compName = matchedRaw?.competition?.name || analysisRes?.analysis?.competition || null;
    const compCode = matchedRaw?.competition?.code || analysisRes?.analysis?.competitionCode || null;
    const utcDate = matchedRaw?.utcDate || analysisRes?.analysis?.utcDate || null;

    let trackedState = { saved: false, reason: 'NOT_TRACKED' };
    let trackedRecord = exactScoresService.getTrackedPrediction(matchId);

    if (autoTrack && freshPrediction.available) {
      const saveOutcome = exactScoresService.recordPredictionIfEligible({
        matchId,
        matchName: `${homeName} vs ${awayName}`,
        homeTeam: homeName,
        awayTeam: awayName,
        homeCrest: matchedRaw?.homeTeam?.crest || analysisRes?.homeTeam?.crest || null,
        awayCrest: matchedRaw?.awayTeam?.crest || analysisRes?.awayTeam?.crest || null,
        competitionCode: compCode,
        competitionName: compName,
        utcDate,
        matchStatus: officialStatus,
        source: 'football-data.org v4 (Dixon-Coles)',
        prediction: freshPrediction,
        officialResult,
      });
      trackedState = { saved: saveOutcome.saved, reason: saveOutcome.reason };
      trackedRecord = saveOutcome.record;
    } else if (trackedRecord && officialResult) {
      exactScoresService.reconcileRecordsWithMatches(
        matchedRaw ? [matchedRaw] : [{ id: matchId, status: officialStatus, score: rawScore }],
      );
      trackedRecord = exactScoresService.getTrackedPrediction(matchId);
    }

    const effectivePrediction = trackedRecord?.prediction ?? freshPrediction;
    const evaluation = officialResult
      ? exactScoresService.evaluatePredictionAgainstResult(effectivePrediction, officialResult)
      : trackedRecord?.evaluation ?? null;

    return res.json({
      status: 'OK',
      success: true,
      matchId,
      matchName: `${homeName} vs ${awayName}`,
      homeTeam: {
        id: matchedRaw?.homeTeam?.id ?? analysisRes?.homeTeam?.id ?? null,
        name: homeName,
        crest: matchedRaw?.homeTeam?.crest || analysisRes?.homeTeam?.crest || null,
      },
      awayTeam: {
        id: matchedRaw?.awayTeam?.id ?? analysisRes?.awayTeam?.id ?? null,
        name: awayName,
        crest: matchedRaw?.awayTeam?.crest || analysisRes?.awayTeam?.crest || null,
      },
      competitionCode: compCode,
      competitionName: compName,
      utcDate,
      official: {
        status: officialStatus,
        isLive: exactScoresService.isLiveMatchStatus(officialStatus),
        isFinished: exactScoresService.isFinishedMatchStatus(officialStatus),
        fullTime,
        fullTimeLabel: exactScoresService.formatScorePair(fullTime),
        halfTime,
        halfTimeLabel: exactScoresService.formatScorePair(halfTime),
        winner: officialResult?.winner ?? null,
      },
      prediction: effectivePrediction,
      evaluation,
      tracking: {
        isTracked: Boolean(trackedRecord),
        savedNow: trackedState.saved,
        reason: trackedState.reason,
        predictedAtUtc: trackedRecord?.predictedAtUtc ?? null,
      },
      provider: 'football-data.org v4',
      disclaimer: exactScoresService.EXACT_SCORES_DISCLAIMER,
    });
  } catch (err: any) {
    return res.status(500).json({
      status: 'ERROR',
      success: false,
      error: 'EXACT_SCORE_MATCH_ERROR',
      message: err?.message || 'Erreur lors du calcul du score exact du match.',
    });
  }
}

app.get('/api/exact-scores/match/:matchId', (req, res) => handleExactScoreMatchDetail(req, res, true));
app.post('/api/exact-scores/track/:matchId', (req, res) => handleExactScoreMatchDetail(req, res, true));

/**
 * Validation & activation d'un code VIP personnel émis par l'administrateur (rôle USER uniquement)
 * Aucun code VIP universel ou codé en dur n'est accepté.
 */
function handleVipCodeValidation(req: express.Request, res: express.Response) {
  const body = (req.body && typeof req.body === 'object') ? req.body : {};
  const query = (req.query && typeof req.query === 'object') ? req.query : {};
  const { code, vipCode, accessCode, passCode, email, name, username, identifier } = body as Record<string, unknown>;
  const rawCodeInput =
    code ??
    vipCode ??
    accessCode ??
    passCode ??
    query.code ??
    query.vipCode ??
    req.headers['x-vip-code'];
  const identityFields = [email, name, username, identifier];

  if (identityFields.some((c) => containsReservedOwnerIdentity(c as string))) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      valid: false,
      isOwner: false,
      role: 'USER',
      vipLifetime: false,
      message: 'Identité Propriétaire DRABO ARON / ARON73 réservée : utilisez la connexion Propriétaire sécurisée avec votre code secret.'
    });
  }

  if (!rawCodeInput || !String(rawCodeInput).trim()) {
    return res.status(400).json({ status: 'ERROR', success: false, valid: false, message: 'Code VIP requis.' });
  }

  const clean = String(rawCodeInput).trim().toUpperCase().replace(/\s+/g, '');

  if (containsReservedOwnerIdentity(clean) || containsReservedOwnerIdentity(String(rawCodeInput))) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      valid: false,
      isOwner: false,
      role: 'USER',
      vipLifetime: false,
      message: 'Identité Propriétaire DRABO ARON / ARON73 réservée : utilisez la connexion Propriétaire sécurisée avec votre code secret.'
    });
  }

  const issuedUser = vipUsers.find((u) => u.code.toUpperCase().replace(/\s+/g, '') === clean);
  if (issuedUser) {
    if (issuedUser.status !== 'ACTIVE') {
      return res.status(403).json({
        status: 'ERROR',
        success: false,
        valid: false,
        isOwner: false,
        role: 'USER',
        vipLifetime: false,
        message: 'Ce code VIP a été suspendu par l\'administrateur DRABO73.'
      });
    }
    if (new Date(issuedUser.expiresAt).getTime() <= Date.now()) {
      return res.status(403).json({
        status: 'ERROR',
        success: false,
        valid: false,
        isOwner: false,
        role: 'USER',
        vipLifetime: false,
        message: 'Ce pass VIP est expiré. Renouvelez votre abonnement Orange Money ou Moov Money.'
      });
    }
    return res.json({
      status: 'OK',
      success: true,
      valid: true,
      isOwner: false,
      isVip: true,
      role: 'USER',
      vipLifetime: false,
      code: issuedUser.code,
      plan: issuedUser.plan,
      memberName: issuedUser.name,
      vipStatus: 'ACTIVE',
      validUntil: issuedUser.expiresAt,
      message: `Pass VIP (${issuedUser.plan}) activé pour ${issuedUser.name} ! LA CONFIANCE RESTE.`
    });
  }

  return res.status(400).json({
    status: 'ERROR',
    success: false,
    valid: false,
    message: 'Code VIP invalide ou inexistant. Souscrivez un pass Orange Money / Moov Money validé par l\'administrateur.'
  });
}

app.post('/api/vip/activate-code', handleVipCodeValidation);
app.get('/api/vip/activate-code', handleVipCodeValidation);
app.post('/api/vip/verify', handleVipCodeValidation);
app.get('/api/vip/verify', handleVipCodeValidation);
app.post('/api/vip/validate', handleVipCodeValidation);
app.get('/api/vip/validate', handleVipCodeValidation);
app.post('/api/vip/verify-code', handleVipCodeValidation);
app.post('/api/vip/check', handleVipCodeValidation);
app.get('/api/vip/status', (req, res) => {
  const candidate = String(req.query.code || req.query.vipCode || req.headers['x-vip-code'] || '').trim();
  if (candidate) {
    return handleVipCodeValidation(req, res);
  }
  const ownerSession = verifyOwnerBearerToken(req);
  if (ownerSession) {
    return res.json(buildOwnerLifetimePayload());
  }
  return res.json({
    status: 'OK',
    success: true,
    isOwner: false,
    isVip: false,
    role: 'USER',
    vipStatus: 'PUBLIC',
    requiresCodeOrPayment: true,
    message: 'Fournissez un code VIP personnel ou authentifiez-vous en tant que Propriétaire.'
  });
});

const OFFICIAL_RECEIVING_PHONE_DISPLAY = '+226 67 19 47 68';
const OFFICIAL_PAYMENT_BENEFICIARY = 'DRABO ARON / DRABO73 VIP';
const MAX_PROOF_IMAGE_DATA_LENGTH = 850_000;
const ALLOWED_PROOF_DATA_URL_REGEX = /^data:image\/(png|jpeg|webp);base64,[A-Za-z0-9+/=]+$/;
const SAFE_PAYMENT_REF_REGEX = /^D73-[A-Z0-9-]{6,32}$/;

function normalizePhoneDigits(raw: unknown): string {
  return String(raw || '').replace(/[^0-9]/g, '');
}

function generatePaymentReference(method: SupportedPaymentMethod): string {
  const prefix = method === 'WAVE' ? 'WV' : method === 'MOOV_MONEY' ? 'MV' : 'OM';
  const dateCompact = getOuagaDateKeyNow().replace(/-/g, '');
  const rand = crypto.randomBytes(2).toString('hex').toUpperCase();
  return `D73-${prefix}-${dateCompact}-${rand}`;
}

function sanitizeProofFileName(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const base = path.basename(raw.trim()).replace(/[^a-zA-Z0-9._-]/g, '_').slice(0, 80);
  return base || undefined;
}

function sanitizeProofNote(raw: unknown): string | undefined {
  if (typeof raw !== 'string') return undefined;
  const cleaned = raw.trim().slice(0, 500);
  return cleaned || undefined;
}

function validateProofImageData(raw: unknown): { ok: true; value?: string } | { ok: false; error: string } {
  if (raw === undefined || raw === null || raw === '') {
    return { ok: true, value: undefined };
  }
  if (typeof raw !== 'string') {
    return { ok: false, error: 'Format de capture invalide.' };
  }
  const trimmed = raw.trim();
  if (!trimmed) return { ok: true, value: undefined };
  if (trimmed.length > MAX_PROOF_IMAGE_DATA_LENGTH) {
    return { ok: false, error: 'La capture d\'écran est trop volumineuse (max 600 Ko).' };
  }
  if (!ALLOWED_PROOF_DATA_URL_REGEX.test(trimmed)) {
    return { ok: false, error: 'Format d\'image non supporté. Utilisez PNG, JPEG ou WEBP uniquement.' };
  }
  return { ok: true, value: trimmed };
}

function sanitizePublicSubscription(sub: SubscriptionRequest) {
  return {
    id: sub.id,
    name: sub.name,
    phone: sub.phone,
    plan: sub.plan,
    priceFCFA: sub.priceFCFA,
    paymentMethod: sub.paymentMethod,
    paymentReference: sub.paymentReference,
    transactionRef: sub.transactionRef,
    proofNote: sub.proofNote,
    proofFileName: sub.proofFileName,
    proofSubmittedAt: sub.proofSubmittedAt,
    hasProofImage: Boolean(sub.proofImageData),
    status: sub.status,
    createdAt: sub.createdAt,
  };
}

/**
 * Catalogue public des moyens de paiement VIP officiels (aucune confirmation automatique)
 */
app.get('/api/vip/payment-methods', (_req, res) => {
  return res.json({
    status: 'OK',
    success: true,
    receivingPhone: OFFICIAL_RECEIVING_PHONE_DISPLAY,
    receivingPhoneDigits: OWNER_WALLET_PHONE,
    beneficiary: OFFICIAL_PAYMENT_BENEFICIARY,
    autoConfirm: false,
    validationPolicy: 'MANUAL_ADMIN_ONLY',
    validatedBy: `${OWNER_NAME} / ${OWNER_ALIAS}`,
    methods: [
      {
        id: 'ORANGE_MONEY',
        label: 'Orange Money',
        phone: OFFICIAL_RECEIVING_PHONE_DISPLAY,
        phoneDigits: OWNER_WALLET_PHONE,
        beneficiary: OFFICIAL_PAYMENT_BENEFICIARY,
        active: true,
      },
      {
        id: 'WAVE',
        label: 'Wave',
        phone: OFFICIAL_RECEIVING_PHONE_DISPLAY,
        phoneDigits: OWNER_WALLET_PHONE,
        beneficiary: OFFICIAL_PAYMENT_BENEFICIARY,
        active: true,
      },
      {
        id: 'MOOV_MONEY',
        label: 'Moov Money',
        phone: OFFICIAL_RECEIVING_PHONE_DISPLAY,
        phoneDigits: OWNER_WALLET_PHONE,
        beneficiary: OFFICIAL_PAYMENT_BENEFICIARY,
        active: true,
      },
    ],
    plans: [
      { id: '7_DAYS', label: 'Pass 7 Jours', durationDays: 7, priceFCFA: 5000 },
      { id: '30_DAYS', label: 'Pass 30 Jours', durationDays: 30, priceFCFA: 15000 },
      { id: '90_DAYS', label: 'Pass 90 Jours', durationDays: 90, priceFCFA: 35000 },
    ],
  });
});

/**
 * Souscription VIP avec Orange Money ou Wave (Moov Money conservé en compatibilité ascendante)
 * Identité Propriétaire strictement interdite. Statut forcé à PENDING_VALIDATION (zéro confirmation auto).
 */
app.post('/api/vip/subscribe', (req, res) => {
  const {
    name,
    phone,
    email,
    plan,
    paymentMethod,
    paymentReference,
    transactionRef,
    proofNote,
    proofFileName,
    proofImageData,
  } = req.body || {};

  if (!name || !phone || !plan || !paymentMethod || !transactionRef) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: 'Tous les champs (Nom, Téléphone, Plan, Moyen de paiement, Référence de transaction) sont obligatoires.'
    });
  }

  const safeProofNote = sanitizeProofNote(proofNote);
  const safeProofFileName = sanitizeProofFileName(proofFileName);
  const safePaymentRefInput = typeof paymentReference === 'string'
    ? paymentReference.trim().toUpperCase()
    : '';

  // Protection stricte : interdire aux utilisateurs publics de créer un compte ou paiement sous l'identité du propriétaire
  if (
    containsReservedOwnerIdentity(name) ||
    containsReservedOwnerIdentity(phone) ||
    containsReservedOwnerIdentity(email) ||
    containsReservedOwnerIdentity(transactionRef) ||
    containsReservedOwnerIdentity(safePaymentRefInput) ||
    containsReservedOwnerIdentity(safeProofNote)
  ) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      role: 'USER',
      isOwner: false,
      vipLifetime: false,
      message: 'Action refusée : les comptes publics ne peuvent pas utiliser l\'identité protégée DRABO ARON / ARON73.'
    });
  }

  const proofCheck = validateProofImageData(proofImageData);
  if (!proofCheck.ok) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: proofCheck.error,
    });
  }

  const normalizedMethod = String(paymentMethod).trim().toUpperCase();
  if (
    normalizedMethod !== 'ORANGE_MONEY' &&
    normalizedMethod !== 'WAVE' &&
    normalizedMethod !== 'MOOV_MONEY'
  ) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: 'Moyen de paiement non supporté. Utilisez ORANGE_MONEY ou WAVE (+226 67 19 47 68).'
    });
  }

  const planCatalog: Record<string, { canonicalPlan: '7_DAYS' | '30_DAYS' | '90_DAYS'; priceFCFA: number }> = {
    '7_DAYS': { canonicalPlan: '7_DAYS', priceFCFA: 5000 },
    '30_DAYS': { canonicalPlan: '30_DAYS', priceFCFA: 15000 },
    '90_DAYS': { canonicalPlan: '90_DAYS', priceFCFA: 35000 },
    '7d': { canonicalPlan: '7_DAYS', priceFCFA: 5000 },
    '30d': { canonicalPlan: '30_DAYS', priceFCFA: 15000 },
    '90d': { canonicalPlan: '90_DAYS', priceFCFA: 35000 }
  };

  const matchedPlan = planCatalog[String(plan).trim()];
  if (!matchedPlan) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: 'Formule invalide. Tarifs officiels : 7 jours (5 000 FCFA), 30 jours (15 000 FCFA) ou 90 jours (35 000 FCFA).'
    });
  }

  const methodTyped = normalizedMethod as SupportedPaymentMethod;
  const canonicalPaymentRef =
    safePaymentRefInput &&
    SAFE_PAYMENT_REF_REGEX.test(safePaymentRefInput) &&
    !subscriptions.some((s) => s.paymentReference === safePaymentRefInput)
      ? safePaymentRefInput
      : generatePaymentReference(methodTyped);

  const nowIso = new Date().toISOString();
  const hasProof = Boolean(proofCheck.value || safeProofNote);

  const newSub: SubscriptionRequest = {
    id: `sub_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    name: String(name).trim().slice(0, 120),
    phone: String(phone).trim().slice(0, 40),
    plan: matchedPlan.canonicalPlan,
    priceFCFA: matchedPlan.priceFCFA,
    paymentMethod: methodTyped,
    paymentReference: canonicalPaymentRef,
    transactionRef: String(transactionRef).trim().slice(0, 100),
    proofNote: safeProofNote,
    proofFileName: proofCheck.value ? safeProofFileName : undefined,
    proofImageData: proofCheck.value,
    proofSubmittedAt: hasProof ? nowIso : undefined,
    status: 'PENDING_VALIDATION',
    createdAt: nowIso
  };

  subscriptions.unshift(newSub);
  saveVipStore();

  const methodLabel =
    methodTyped === 'WAVE'
      ? 'Wave'
      : methodTyped === 'MOOV_MONEY'
      ? 'Moov Money'
      : 'Orange Money';

  return res.json({
    status: 'OK',
    success: true,
    role: 'USER',
    isOwner: false,
    vipLifetime: false,
    autoConfirm: false,
    receivingPhone: OFFICIAL_RECEIVING_PHONE_DISPLAY,
    beneficiary: OFFICIAL_PAYMENT_BENEFICIARY,
    paymentReference: canonicalPaymentRef,
    subscription: sanitizePublicSubscription(newSub),
    message: `Demande ${methodLabel} enregistrée (Réf : ${canonicalPaymentRef}) avec le statut PENDING_VALIDATION. Seul ADMIN ARON73 peut confirmer le paiement et activer le VIP.`
  });
});

/**
 * Transmission / complément de preuve par le client sur une demande PENDING_VALIDATION uniquement.
 * Vérifie la correspondance stricte id + paymentReference + téléphone. Ne modifie jamais le statut.
 */
app.post('/api/vip/subscriptions/:id/proof', (req, res) => {
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) {
    return res.status(404).json({
      status: 'ERROR',
      success: false,
      message: 'Demande de paiement introuvable.'
    });
  }
  if (sub.status !== 'PENDING_VALIDATION') {
    return res.status(409).json({
      status: 'ERROR',
      success: false,
      message: 'Cette demande a déjà été traitée par l\'administrateur.'
    });
  }

  const { paymentReference, phone, proofNote, proofFileName, proofImageData } = req.body || {};
  const suppliedRef = String(paymentReference || '').trim().toUpperCase();
  const suppliedPhone = normalizePhoneDigits(phone);
  const expectedPhone = normalizePhoneDigits(sub.phone);

  if (
    !sub.paymentReference ||
    !suppliedRef ||
    suppliedRef !== sub.paymentReference.toUpperCase() ||
    !suppliedPhone ||
    suppliedPhone !== expectedPhone
  ) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      message: 'Référence de paiement ou numéro de téléphone non concordant.'
    });
  }

  const safeProofNote = sanitizeProofNote(proofNote);
  const safeProofFileName = sanitizeProofFileName(proofFileName);
  if (containsReservedOwnerIdentity(safeProofNote)) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      message: 'Action refusée : identité Propriétaire protégée.'
    });
  }

  const proofCheck = validateProofImageData(proofImageData);
  if (!proofCheck.ok) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: proofCheck.error,
    });
  }

  if (!proofCheck.value && !safeProofNote) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: 'Veuillez joindre une capture d\'écran (PNG/JPEG/WEBP) ou une note de preuve.'
    });
  }

  if (safeProofNote) sub.proofNote = safeProofNote;
  if (proofCheck.value) {
    sub.proofImageData = proofCheck.value;
    sub.proofFileName = safeProofFileName;
  }
  sub.proofSubmittedAt = new Date().toISOString();
  // Toujours maintenir PENDING_VALIDATION — zéro confirmation automatique
  sub.status = 'PENDING_VALIDATION';
  saveVipStore();

  return res.json({
    status: 'OK',
    success: true,
    autoConfirm: false,
    subscription: sanitizePublicSubscription(sub),
    message: 'Preuve transmise à ADMIN ARON73. Statut maintenu à PENDING_VALIDATION en attente de vérification manuelle.'
  });
});

/**
 * Liste des souscriptions VIP (réservée exclusivement au Propriétaire authentifié par jeton Bearer)
 */
app.get('/api/vip/subscriptions', requireOwner, (req, res) => {
  const rawStatus = String(req.query.status || '').trim().toUpperCase();
  const statusMap: Record<string, SubscriptionRequest['status'] | 'ALL'> = {
    ALL: 'ALL',
    TOUS: 'ALL',
    PENDING_VALIDATION: 'PENDING_VALIDATION',
    PENDING: 'PENDING_VALIDATION',
    ATTENTE: 'PENDING_VALIDATION',
    EN_ATTENTE: 'PENDING_VALIDATION',
    APPROVED: 'APPROVED',
    VALIDE: 'APPROVED',
    VALIDES: 'APPROVED',
    VALIDÉS: 'APPROVED',
    REJECTED: 'REJECTED',
    REJETE: 'REJECTED',
    REJETES: 'REJECTED',
    REJETÉS: 'REJECTED',
  };
  const targetStatus = rawStatus ? (statusMap[rawStatus] || rawStatus) : 'ALL';
  const filteredSubscriptions = (
    targetStatus === 'ALL'
      ? subscriptions
      : subscriptions.filter((s) => s.status === targetStatus)
  ).map((s) => ({
    ...s,
    hasProofImage: Boolean(s.proofImageData),
  }));

  const counts = {
    all: subscriptions.length,
    pending: subscriptions.filter((s) => s.status === 'PENDING_VALIDATION').length,
    approved: subscriptions.filter((s) => s.status === 'APPROVED').length,
    rejected: subscriptions.filter((s) => s.status === 'REJECTED').length,
  };

  res.json({
    status: 'OK',
    success: true,
    filter: targetStatus,
    total: filteredSubscriptions.length,
    counts,
    subscriptions: filteredSubscriptions
  });
});

/**
 * Validation / Refus administrateur d'une souscription FCFA (Propriétaire authentifié par jeton Bearer)
 */
app.post('/api/vip/admin/approve', requireOwner, (req, res) => {
  const { id, action, adminNote } = req.body || {};
  const sub = subscriptions.find((s) => s.id === id);
  if (!sub) {
    return res.status(404).json({
      status: 'ERROR',
      success: false,
      message: 'Souscription introuvable.'
    });
  }
  const normalizedAction = String(action || '').trim().toUpperCase();
  if (
    normalizedAction !== 'APPROVED' &&
    normalizedAction !== 'APPROVE' &&
    normalizedAction !== 'REJECTED' &&
    normalizedAction !== 'REJECT' &&
    normalizedAction !== 'PENDING_VALIDATION' &&
    normalizedAction !== 'PENDING'
  ) {
    return res.status(400).json({
      status: 'ERROR',
      success: false,
      message: 'Action invalide. Utilisez APPROVED, REJECTED ou PENDING_VALIDATION.'
    });
  }
  sub.status =
    normalizedAction === 'REJECTED' || normalizedAction === 'REJECT'
      ? 'REJECTED'
      : normalizedAction === 'PENDING_VALIDATION' || normalizedAction === 'PENDING'
      ? 'PENDING_VALIDATION'
      : 'APPROVED';
  sub.reviewedAt = new Date().toISOString();
  if (typeof adminNote === 'string') {
    sub.adminNote = adminNote.trim();
  }

  let issuedVipUser: VipUserRecord | null = null;
  if (sub.status === 'APPROVED') {
    const existingUser = vipUsers.find((u) => u.subscriptionId === sub.id);
    if (existingUser) {
      existingUser.status = 'ACTIVE';
      existingUser.updatedAt = new Date().toISOString();
      issuedVipUser = existingUser;
    } else {
      const days = getPlanDurationDays(sub.plan);
      const exp = new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
      const code = sub.issuedVipCode || generateVipCode();
      sub.issuedVipCode = code;
      issuedVipUser = {
        id: `vip_${Date.now()}`,
        name: sub.name,
        phone: sub.phone,
        plan: sub.plan,
        durationDays: days,
        code,
        status: 'ACTIVE',
        source: sub.paymentMethod,
        subscriptionId: sub.id,
        note: `Validé (${sub.transactionRef})`,
        createdAt: new Date().toISOString(),
        expiresAt: exp,
      };
      vipUsers.unshift(issuedVipUser);
    }
  } else if (sub.status === 'REJECTED') {
    const linked = vipUsers.find((u) => u.subscriptionId === sub.id);
    if (linked) {
      linked.status = 'SUSPENDED';
      linked.updatedAt = new Date().toISOString();
    }
  }

  saveVipStore();

  res.json({
    status: 'OK',
    success: true,
    subscription: sub,
    issuedVipUser,
    message:
      sub.status === 'APPROVED'
        ? `Souscription approuvée par l'administrateur${issuedVipUser ? ` • Code VIP généré : ${issuedVipUser.code}` : ''}.`
        : sub.status === 'REJECTED'
        ? 'Souscription rejetée par l\'administrateur.'
        : 'Souscription remise en attente.'
  });
});

/**
 * Modification d'une souscription FCFA (plan, statut, note) par l'Admin Propriétaire
 */
app.patch('/api/vip/admin/subscriptions/:id', requireOwner, (req, res) => {
  const sub = subscriptions.find((s) => s.id === req.params.id);
  if (!sub) {
    return res.status(404).json({ status: 'ERROR', success: false, message: 'Souscription introuvable.' });
  }
  const { name, phone, plan, status, adminNote } = req.body || {};
  if (containsReservedOwnerIdentity(name) || containsReservedOwnerIdentity(phone)) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      message: 'Action refusée : identité Propriétaire réservée.'
    });
  }
  if (typeof name === 'string' && name.trim()) sub.name = name.trim();
  if (typeof phone === 'string' && phone.trim()) sub.phone = phone.trim();
  if (plan === '7_DAYS' || plan === '30_DAYS' || plan === '90_DAYS') {
    sub.plan = plan;
    sub.priceFCFA = plan === '7_DAYS' ? 5000 : plan === '90_DAYS' ? 35000 : 15000;
  }
  if (status === 'PENDING_VALIDATION' || status === 'APPROVED' || status === 'REJECTED') {
    sub.status = status;
    sub.reviewedAt = new Date().toISOString();
  }
  if (typeof adminNote === 'string') sub.adminNote = adminNote.trim();
  saveVipStore();
  return res.json({ status: 'OK', success: true, subscription: sub, message: 'Souscription mise à jour.' });
});

/**
 * Suppression d'une souscription FCFA par l'Admin Propriétaire
 */
app.delete('/api/vip/admin/subscriptions/:id', requireOwner, (req, res) => {
  const idx = subscriptions.findIndex((s) => s.id === req.params.id);
  if (idx < 0) {
    return res.status(404).json({ status: 'ERROR', success: false, message: 'Souscription introuvable.' });
  }
  const [removed] = subscriptions.splice(idx, 1);
  saveVipStore();
  return res.json({ status: 'OK', success: true, removed, message: 'Souscription supprimée.' });
});

/**
 * Liste des utilisateurs VIP / pass gérés par l'Admin Propriétaire
 */
app.get('/api/vip/admin/users', requireOwner, (_req, res) => {
  const nowMs = Date.now();
  const activeCount = vipUsers.filter(
    (u) => u.status === 'ACTIVE' && new Date(u.expiresAt).getTime() > nowMs
  ).length;
  return res.json({
    status: 'OK',
    success: true,
    total: vipUsers.length,
    activeCount,
    users: vipUsers
  });
});

/**
 * Création / activation manuelle d'un utilisateur VIP par l'Admin Propriétaire
 */
app.post('/api/vip/admin/users', requireOwner, (req, res) => {
  const { name, phone, plan, durationDays, code, vipCode, note } = req.body || {};
  const providedCode = code ?? vipCode;
  if (!name || !String(name).trim()) {
    return res.status(400).json({ status: 'ERROR', success: false, message: 'Nom du membre VIP requis.' });
  }
  if (containsReservedOwnerIdentity(name) || containsReservedOwnerIdentity(phone) || containsReservedOwnerIdentity(providedCode)) {
    return res.status(403).json({
      status: 'ERROR',
      success: false,
      message: 'Identité Propriétaire ARON73 protégée : non autorisée dans la liste membres publics.'
    });
  }
  const rawPlan = String(plan || '').trim().toUpperCase();
  const canonicalPlan: VipUserRecord['plan'] =
    rawPlan === '7_DAYS' || rawPlan === '7D' || rawPlan === '7'
      ? '7_DAYS'
      : rawPlan === '90_DAYS' || rawPlan === '90D' || rawPlan === '90'
      ? '90_DAYS'
      : !rawPlan || rawPlan === '30_DAYS' || rawPlan === '30D' || rawPlan === '30'
      ? '30_DAYS'
      : 'CUSTOM';
  const days = Math.min(3650, Math.max(1, Number(durationDays) || getPlanDurationDays(canonicalPlan)));
  const cleanCode = providedCode && String(providedCode).trim()
    ? String(providedCode).trim().toUpperCase().replace(/\s+/g, '')
    : generateVipCode();

  if (vipUsers.some((u) => u.code.toUpperCase() === cleanCode)) {
    return res.status(409).json({
      status: 'ERROR',
      success: false,
      message: `Le code VIP ${cleanCode} existe déjà.`
    });
  }

  const record: VipUserRecord = {
    id: `vip_${Date.now()}_${crypto.randomBytes(2).toString('hex')}`,
    name: String(name).trim(),
    phone: String(phone || '').trim() || 'Non renseigné',
    plan: canonicalPlan,
    durationDays: days,
    code: cleanCode,
    status: 'ACTIVE',
    source: 'ADMIN_MANUAL',
    note: typeof note === 'string' ? note.trim() : undefined,
    createdAt: new Date().toISOString(),
    expiresAt: new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString(),
  };

  vipUsers.unshift(record);
  saveVipStore();

  return res.json({
    status: 'OK',
    success: true,
    user: record,
    message: `Membre VIP ${record.name} créé avec le code ${record.code} (${days} jours).`
  });
});

/**
 * Modification d'un utilisateur VIP (statut ACTIVE/SUSPENDED, prolongation de jours, nom/note)
 */
app.patch('/api/vip/admin/users/:id', requireOwner, (req, res) => {
  const user = vipUsers.find((u) => u.id === req.params.id);
  if (!user) {
    return res.status(404).json({ status: 'ERROR', success: false, message: 'Utilisateur VIP introuvable.' });
  }
  const { name, phone, status, extendDays, note } = req.body || {};
  if (containsReservedOwnerIdentity(name) || containsReservedOwnerIdentity(phone)) {
    return res.status(403).json({ status: 'ERROR', success: false, message: 'Identité Propriétaire protégée.' });
  }
  if (typeof name === 'string' && name.trim()) user.name = name.trim();
  if (typeof phone === 'string' && phone.trim()) user.phone = phone.trim();
  if (status === 'ACTIVE' || status === 'SUSPENDED') user.status = status;
  if (typeof note === 'string') user.note = note.trim();
  const extraDays = Number(extendDays);
  if (Number.isFinite(extraDays) && extraDays > 0) {
    const baseMs = Math.max(Date.now(), new Date(user.expiresAt).getTime());
    user.expiresAt = new Date(baseMs + Math.min(3650, extraDays) * 24 * 60 * 60 * 1000).toISOString();
    user.durationDays += Math.round(extraDays);
  }
  user.updatedAt = new Date().toISOString();
  saveVipStore();

  return res.json({
    status: 'OK',
    success: true,
    user,
    message: `Membre VIP ${user.name} mis à jour (${user.status}).`
  });
});

/**
 * Suppression d'un utilisateur VIP par l'Admin Propriétaire
 */
app.delete('/api/vip/admin/users/:id', requireOwner, (req, res) => {
  const idx = vipUsers.findIndex((u) => u.id === req.params.id);
  if (idx < 0) {
    return res.status(404).json({ status: 'ERROR', success: false, message: 'Utilisateur VIP introuvable.' });
  }
  const [removed] = vipUsers.splice(idx, 1);
  saveVipStore();
  return res.json({ status: 'OK', success: true, removed, message: `Membre VIP ${removed.name} supprimé.` });
});

// ================= GITHUB OAUTH 2.0 & SYNCHRONISATION RÉELLE =================
const GITHUB_OAUTH_AUTHORIZE_URL = 'https://github.com/login/oauth/authorize';
const GITHUB_OAUTH_TOKEN_URL = 'https://github.com/login/oauth/access_token';
const GITHUB_OAUTH_SCOPE = 'read:user repo workflow';

function prepareGitHubAuthUrl(
  req: express.Request,
  res: express.Response,
  options: { targetOwner?: boolean; switchAccount?: boolean } = {},
): { ok: true; url: string; targetOwnerLogin: string | null; redirectUri: string } | { ok: false } {
  const clientId = sanitizeOAuthEnvValue(process.env['GITHUB_CLIENT_ID']).value;
  const redirectUri = getRedirectUri('/auth/callback');
  if (!clientId) {
    res.status(500).json({
      error: 'GITHUB_CLIENT_ID n’est pas encore configuré dans Settings > Secrets.',
      redirectUri,
    });
    return { ok: false };
  }
  const { state, nonce } = createOAuthState();
  const existingNonceCookie = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;
  const nextNonceCookie = appendNonceToCookie(existingNonceCookie, nonce);
  res.cookie(STATE_COOKIE_NAME, nextNonceCookie, {
    ...getOAuthCookieOptions(),
    maxAge: 10 * 60 * 1000,
  });
  const params = new URLSearchParams({
    client_id: clientId,
    redirect_uri: redirectUri,
    scope: GITHUB_OAUTH_SCOPE,
    state,
    allow_signup: 'false',
  });
  const targetOwnerLogin = options.targetOwner ? DEFAULT_GITHUB_OWNER : null;
  if (targetOwnerLogin) {
    // Suggère explicitement le compte propriétaire @arondrabo5-arch à GitHub
    params.set('login', targetOwnerLogin);
  }
  if (options.switchAccount || options.targetOwner) {
    params.set('prompt', 'select_account');
  }
  return {
    ok: true,
    url: `${GITHUB_OAUTH_AUTHORIZE_URL}?${params.toString()}`,
    targetOwnerLogin,
    redirectUri,
  };
}

app.get('/api/auth/url', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const targetOwner =
    req.query['target'] === 'owner' ||
    req.query['login'] === DEFAULT_GITHUB_OWNER ||
    req.query['owner'] === '1';
  const switchAccount = req.query['switch'] === '1' || req.query['prompt'] === 'select_account';
  const prepared = prepareGitHubAuthUrl(req, res, { targetOwner, switchAccount });
  if (!prepared.ok) return;
  res.json({
    url: prepared.url,
    redirectUri: prepared.redirectUri,
    expectedOwner: DEFAULT_GITHUB_OWNER,
    targetOwnerLogin: prepared.targetOwnerLogin,
    githubLogoutUrl: 'https://github.com/logout',
  });
});

app.get('/auth/github', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const targetOwner = req.query['target'] === 'owner' || req.query['owner'] === '1';
  const switchAccount = req.query['switch'] === '1';
  const prepared = prepareGitHubAuthUrl(req, res, { targetOwner, switchAccount });
  if (!prepared.ok) return;
  res.redirect(302, prepared.url);
});

app.get(['/auth/callback', '/auth/callback/'], async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const error = typeof req.query['error'] === 'string' ? req.query['error'] : undefined;
  const errorDesc = typeof req.query['error_description'] === 'string' ? req.query['error_description'] : undefined;
  const code = typeof req.query['code'] === 'string' ? req.query['code'] : undefined;
  const state = typeof req.query['state'] === 'string' ? req.query['state'] : undefined;
  const stateNonceCookie = req.cookies?.[STATE_COOKIE_NAME] as string | undefined;
  const existingSessionId = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const cookieOpts = getOAuthCookieOptions();

  if (error) {
    res.clearCookie(STATE_COOKIE_NAME, cookieOpts);
    const deniedMsg = errorDesc
      ? `Autorisation refusée par GitHub (${error}) : ${errorDesc.slice(0, 140)}`
      : `Autorisation refusée par GitHub (${error}).`;
    recordOAuthCallbackError(deniedMsg, 'ACCESS_DENIED');
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, deniedMsg, 'ACCESS_DENIED'));
    return;
  }

  if (!code) {
    res.clearCookie(STATE_COOKIE_NAME, cookieOpts);
    const noCodeMsg = 'Code OAuth absent dans la réponse GitHub. Relancez la connexion.';
    recordOAuthCallbackError(noCodeMsg, 'MISSING_CODE');
    res.status(400).type('html').send(renderOAuthCallbackHtml(false, noCodeMsg, 'MISSING_CODE'));
    return;
  }

  const stateCheck = consumeOAuthState(state, stateNonceCookie, existingSessionId);
  if (!stateCheck.ok) {
    if (stateCheck.reason === 'ALREADY_COMPLETED_SAME_SESSION') {
      // Double callback / prefetch Android Chrome après une connexion déjà réussie :
      // répondre 200 idempotent sans rééchanger le code ni écraser le statut.
      res.status(200).type('html').send(renderOAuthCallbackHtml(true));
      return;
    }
    if (stateCheck.reason === 'IN_PROGRESS') {
      res
        .status(200)
        .type('html')
        .send(renderOAuthCallbackHtml(false, stateCheck.message, 'IN_PROGRESS'));
      return;
    }
    if (stateCheck.reason === 'ALREADY_COMPLETED') {
      // Ne pas écraser lastCallbackError si un premier callback avait déjà réussi
      res
        .status(409)
        .type('html')
        .send(renderOAuthCallbackHtml(false, stateCheck.message, 'ALREADY_COMPLETED'));
      return;
    }
    // Note : ne pas effacer le cookie nonce en cas de MISSING_NONCE_COOKIE / NONCE_MISMATCH
    // afin de préserver tout flux concurrent légitime dans un autre onglet.
    if (stateCheck.reason === 'EXPIRED' || stateCheck.reason === 'INVALID_FORMAT') {
      res.clearCookie(STATE_COOKIE_NAME, cookieOpts);
    }
    recordOAuthCallbackError(stateCheck.message, stateCheck.reason);
    res
      .status(400)
      .type('html')
      .send(renderOAuthCallbackHtml(false, stateCheck.message, stateCheck.reason));
    return;
  }

  // Consomme uniquement le nonce utilisé (préserve d'éventuels autres onglets actifs)
  const remainingNonces = removeNonceFromCookie(stateNonceCookie, stateCheck.matchedNonce);
  if (remainingNonces) {
    res.cookie(STATE_COOKIE_NAME, remainingNonces, { ...cookieOpts, maxAge: 10 * 60 * 1000 });
  } else {
    res.clearCookie(STATE_COOKIE_NAME, cookieOpts);
  }

  const clientIdMeta = sanitizeOAuthEnvValue(process.env['GITHUB_CLIENT_ID']);
  const clientSecretMeta = sanitizeOAuthEnvValue(process.env['GITHUB_CLIENT_SECRET']);
  const clientId = clientIdMeta.value;
  const clientSecret = clientSecretMeta.value;
  if (!clientId || !clientSecret) {
    const missingMsg = 'Identifiants OAuth GitHub manquants côté serveur (GITHUB_CLIENT_ID / GITHUB_CLIENT_SECRET).';
    markOAuthStateCompleted(stateCheck.state, { status: 'error' });
    recordOAuthCallbackError(missingMsg, 'MISSING_CREDENTIALS');
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, missingMsg, 'MISSING_CREDENTIALS'));
    return;
  }

  const redirectUri = getRedirectUri('/auth/callback');
  try {
    const tokenResp = await fetch(GITHUB_OAUTH_TOKEN_URL, {
      method: 'POST',
      headers: {
        Accept: 'application/json',
        'Content-Type': 'application/json',
        'User-Agent': 'DRABO73-VIP-PRONOS-V4',
      },
      body: JSON.stringify({
        client_id: clientId,
        client_secret: clientSecret,
        code,
        redirect_uri: redirectUri,
      }),
      signal: AbortSignal.timeout(15000),
    });

    const tokenRaw = await tokenResp.text();
    let tokenData: { access_token?: string; error?: string; error_description?: string } = {};
    try {
      tokenData = tokenRaw ? JSON.parse(tokenRaw) : {};
    } catch {
      const parseMsg = `Réponse GitHub non-JSON lors de l’échange OAuth (HTTP ${tokenResp.status}).`;
      markOAuthStateCompleted(stateCheck.state, { status: 'error' });
      recordOAuthCallbackError(parseMsg, 'TOKEN_EXCHANGE_FAILED');
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, parseMsg, 'TOKEN_EXCHANGE_FAILED'));
      return;
    }

    if (!tokenResp.ok || !tokenData.access_token) {
      const ghErr = String(tokenData.error || '').trim();
      const ghDesc = String(tokenData.error_description || '').trim();
      let friendlyMsg: string;
      let errCode: Parameters<typeof recordOAuthCallbackError>[1] = 'TOKEN_EXCHANGE_FAILED';
      if (tokenResp.status === 404 || ghErr.toLowerCase() === 'not found') {
        friendlyMsg = `Échec échange OAuth GitHub (HTTP ${tokenResp.status}) : GITHUB_CLIENT_ID et GITHUB_CLIENT_SECRET ne correspondent pas à la même OAuth App ou le secret est invalide.`;
        errCode = 'INVALID_CREDENTIALS';
      } else if (ghErr === 'incorrect_client_credentials') {
        friendlyMsg = 'Identifiants OAuth refusés par GitHub (incorrect_client_credentials) : vérifiez GITHUB_CLIENT_SECRET dans Settings > Secrets.';
        errCode = 'INVALID_CREDENTIALS';
      } else if (ghErr === 'redirect_uri_mismatch') {
        friendlyMsg = `URL de callback refusée par GitHub (redirect_uri_mismatch). Attendu exactement : ${redirectUri}`;
        errCode = 'REDIRECT_URI_MISMATCH';
      } else if (ghErr === 'bad_verification_code') {
        friendlyMsg = 'Code OAuth expiré ou déjà utilisé (bad_verification_code). Relancez « Connecter GitHub ».';
        errCode = 'BAD_VERIFICATION_CODE';
      } else if (ghErr === 'unverified_user_email') {
        friendlyMsg = 'Adresse e-mail GitHub non vérifiée.';
      } else {
        friendlyMsg = `Erreur échange OAuth GitHub (HTTP ${tokenResp.status}${ghErr ? ` • ${ghErr}` : ''})${ghDesc ? ` : ${ghDesc}` : ''}.`;
      }
      markOAuthStateCompleted(stateCheck.state, { status: 'error' });
      recordOAuthCallbackError(friendlyMsg, errCode);
      console.error('[GitHub OAuth] Token exchange failed:', { httpStatus: tokenResp.status, ghErr: ghErr || 'unknown' });
      res.status(500).type('html').send(renderOAuthCallbackHtml(false, friendlyMsg, errCode));
      return;
    }

    let userProfile = null;
    try {
      userProfile = await fetchGitHubUser(tokenData.access_token);
    } catch {
      userProfile = null;
    }

    const sessionId = crypto.randomBytes(32).toString('hex');
    saveSessionToken(sessionId, tokenData.access_token, userProfile);
    markOAuthStateCompleted(stateCheck.state, {
      status: 'success',
      sessionId,
      userLogin: userProfile?.login ?? null,
    });
    recordOAuthCallbackError(null);
    res.cookie(SESSION_COOKIE_NAME, sessionId, {
      ...cookieOpts,
      maxAge: 7 * 24 * 60 * 60 * 1000,
    });
    res.type('html').send(renderOAuthCallbackHtml(true));
  } catch (err) {
    const netMsg = err instanceof Error ? err.message : 'Erreur réseau inconnue';
    const causeCode = (err as { cause?: { code?: string } } | null)?.cause?.code;
    const safeMsg = `Erreur réseau lors de l’échange OAuth GitHub (${causeCode || netMsg.slice(0, 80)}).`;
    markOAuthStateCompleted(stateCheck.state, { status: 'error' });
    recordOAuthCallbackError(safeMsg, 'NETWORK_ERROR');
    console.error('[GitHub OAuth] Callback error:', causeCode || netMsg);
    res.status(500).type('html').send(renderOAuthCallbackHtml(false, safeMsg, 'NETWORK_ERROR'));
  }
});

app.get('/api/auth/status', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  let session = getSession(sid);
  let tokenRevoked = false;
  let liveIdentityVerified = false;
  const shouldRefresh = req.query['refresh'] === '1';

  if (session?.accessToken && (shouldRefresh || !session.user?.login)) {
    try {
      const diag = await fetchGitHubAuthDiagnostics(session.accessToken);
      if (diag.httpStatus === 401) {
        deleteSessionToken(sid);
        res.clearCookie(SESSION_COOKIE_NAME, getOAuthCookieOptions());
        session = null;
        tokenRevoked = true;
      } else if (diag.tokenValid && diag.login) {
        const freshUser = {
          login: diag.login,
          name: diag.name,
          avatarUrl: diag.avatarUrl,
          htmlUrl: diag.htmlUrl,
        };
        updateSessionUser(sid, freshUser);
        session = { ...session, user: freshUser };
        liveIdentityVerified = true;
      }
    } catch {
      // Ne supprime pas une session valide en cas d'erreur réseau passagère
    }
  }

  const clientIdMeta = sanitizeOAuthEnvValue(process.env['GITHUB_CLIENT_ID']);
  const clientSecretMeta = sanitizeOAuthEnvValue(process.env['GITHUB_CLIENT_SECRET']);
  const configured = Boolean(clientIdMeta.value && clientSecretMeta.value);
  const connectedLogin = session?.user?.login ?? null;
  const accountMatchesOwner = Boolean(
    connectedLogin && connectedLogin.toLowerCase() === DEFAULT_GITHUB_OWNER.toLowerCase(),
  );
  const appUrlMeta = getAppUrlMeta();
  const cookieOpts = getOAuthCookieOptions();

  res.json({
    configured,
    connected: Boolean(session?.accessToken),
    tokenRevoked,
    liveIdentityVerified,
    user: session?.user ?? null,
    expectedOwner: DEFAULT_GITHUB_OWNER,
    accountMatchesOwner,
    targetRepo: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`,
    targetRepos: [
      `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`,
      `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_ANDROID_REPO}`,
    ],
    branch: DEFAULT_GITHUB_BRANCH,
    scopes: GITHUB_OAUTH_SCOPE,
    redirectUri: getRedirectUri('/auth/callback'),
    renderBaseUrl: RENDER_LIVE_BASE_URL,
    oauthDiagnostics: {
      clientIdPresent: Boolean(clientIdMeta.value),
      clientIdLength: clientIdMeta.value.length,
      clientIdHadNoise: clientIdMeta.hadNoise,
      clientSecretPresent: Boolean(clientSecretMeta.value),
      clientSecretLength: clientSecretMeta.value.length,
      clientSecretHadNoise: clientSecretMeta.hadNoise,
      redirectUriSource: appUrlMeta.source,
      secureCookies: cookieOpts.secure,
      sameSite: cookieOpts.sameSite,
      stateCookiePath: cookieOpts.path,
      pendingStatesCount: getPendingStatesCount(),
      lastCallbackError: getLastOAuthCallbackError(),
    },
  });
});

app.post('/api/auth/logout', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origine non autorisée.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  deleteSessionToken(sid);
  res.clearCookie(SESSION_COOKIE_NAME, getOAuthCookieOptions());
  res.json({ ok: true });
});

app.get('/api/github/repo', async (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session?.accessToken) {
    res.status(401).json({ error: 'GitHub non connecté. Cliquez sur « Connecter @arondrabo5-arch ».' });
    return;
  }
  try {
    const [primaryRepo, androidRepo, permissions] = await Promise.all([
      fetchGitHubRepo(
        session.accessToken,
        DEFAULT_GITHUB_OWNER,
        DEFAULT_GITHUB_REPO,
        DEFAULT_GITHUB_BRANCH,
      ),
      fetchGitHubRepo(
        session.accessToken,
        DEFAULT_GITHUB_OWNER,
        DEFAULT_GITHUB_ANDROID_REPO,
        DEFAULT_GITHUB_BRANCH,
      ),
      fetchGitHubAuthDiagnostics(session.accessToken),
    ]);

    if (permissions.httpStatus === 401 || !permissions.tokenValid) {
      deleteSessionToken(sid);
      res.clearCookie(SESSION_COOKIE_NAME, getOAuthCookieOptions());
      res.status(401).json({
        error: permissions.error || 'Jeton OAuth GitHub révoqué ou expiré. Reconnectez @arondrabo5-arch.',
        tokenRevoked: true,
      });
      return;
    }

    if (permissions.login) {
      updateSessionUser(sid, {
        login: permissions.login,
        name: permissions.name,
        avatarUrl: permissions.avatarUrl,
        htmlUrl: permissions.htmlUrl,
      });
    }

    const scopeAllowsRepo = (repoItem: typeof primaryRepo) => {
      if (permissions.isFineGrainedOrAppToken) return true;
      return repoItem.private
        ? permissions.hasRepoScope
        : permissions.hasRepoScope || permissions.hasPublicRepoScope;
    };

    const writeReady = Boolean(
      primaryRepo.exists && primaryRepo.canPush && scopeAllowsRepo(primaryRepo),
    );
    const androidWriteReady = Boolean(
      androidRepo.exists && androidRepo.canPush && scopeAllowsRepo(androidRepo),
    );

    res.json({
      ok: true,
      expectedOwner: DEFAULT_GITHUB_OWNER,
      connectedLogin: permissions.login,
      accountMatchesOwner: permissions.accountMatchesOwner,
      ownerMismatchReason: permissions.ownerMismatchReason,
      repo: primaryRepo,
      repos: {
        serverWeb: primaryRepo,
        android: androidRepo,
      },
      permissions: {
        ...permissions,
        writeReady,
        androidWriteReady,
      },
    });
  } catch (err) {
    res.status(500).json({ error: err instanceof Error ? err.message : 'Erreur lecture des dépôts GitHub.' });
  }
});

app.get('/api/github/render-status', async (_req, res) => {
  try {
    const status = await checkRenderLiveStatus();
    res.json({ ok: true, render: status });
  } catch (err) {
    res.status(500).json({
      ok: false,
      error: err instanceof Error ? err.message : 'Impossible de vérifier le déploiement Render.',
    });
  }
});

app.post('/api/github/sync', async (req, res) => {
  if (!isAllowedRequestOrigin(req.headers.origin)) {
    res.status(403).json({ error: 'Origine non autorisée.' });
    return;
  }
  const sid = req.cookies?.[SESSION_COOKIE_NAME] as string | undefined;
  const session = getSession(sid);
  if (!session?.accessToken) {
    res.status(401).json({
      ok: false,
      syncStatus: 'FAILED',
      verified: false,
      verifiedOnGitHub: false,
      commitCreated: false,
      error: 'GitHub non connecté. Cliquez sur « Connecter @arondrabo5-arch ».',
    });
    return;
  }
  const requestedRepo =
    typeof req.body?.repo === 'string' && req.body.repo.trim()
      ? req.body.repo.trim()
      : DEFAULT_GITHUB_REPO;
  if (!ALLOWED_SYNC_REPOS.has(requestedRepo)) {
    res.status(400).json({
      ok: false,
      syncStatus: 'FAILED',
      verified: false,
      verifiedOnGitHub: false,
      commitCreated: false,
      error: `Dépôt non autorisé (${requestedRepo}). Dépôts autorisés : DRABO73, DRABO73-ANDROID.`,
    });
    return;
  }
  const isAndroidRepo = requestedRepo === DEFAULT_GITHUB_ANDROID_REPO;
  const commitMessage =
    typeof req.body?.commitMessage === 'string' && req.body.commitMessage.trim()
      ? req.body.commitMessage.trim().slice(0, 200)
      : isAndroidRepo
        ? 'DRABO73-ANDROID V4.0.7 — Laboratoire VIP V2.2, 69 fichiers (versionCode 17), correctifs Kotlin'
        : 'DRABO73 V4.0.7 — Laboratoire VIP V2.2 (sources réelles, divergence, backtests, 10k MC)';
  try {
    const result = await syncProjectToGitHub(session.accessToken, {
      owner: DEFAULT_GITHUB_OWNER,
      repo: requestedRepo,
      branch: DEFAULT_GITHUB_BRANCH,
      mode: isAndroidRepo ? 'android' : 'server-web',
      commitMessage,
      rootDir: __dirname,
    });
    // Si un nouveau commit a été créé mais n'est pas confirmé en ligne sur GitHub,
    // retourne 409 (évite 502/503/504 interceptés par le proxy) avec ok=false.
    if (!result.ok || result.syncStatus === 'UNVERIFIED') {
      res.status(409).json(result);
      return;
    }
    const renderCheck =
      !isAndroidRepo && result.syncStatus === 'VERIFIED'
        ? await checkRenderLiveStatus().catch(() => null)
        : null;
    res.json({
      ...result,
      ...(renderCheck ? { renderCheck } : {}),
    });
  } catch (err) {
    res.status(500).json({
      ok: false,
      syncStatus: 'FAILED',
      verified: false,
      verifiedOnGitHub: false,
      commitCreated: false,
      error: err instanceof Error ? err.message : 'Échec de la synchronisation GitHub.',
    });
  }
});

// Route 404 explicite pour les routes /api/* inconnues
app.all('/api/*', (req, res) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  res.status(404).json({
    status: 'ERROR',
    success: false,
    error: 'NOT_FOUND',
    message: 'Route introuvable',
    path: req.originalUrl
  });
});

// Garantir une réponse JSON structurée pour toute erreur middleware sur /api/*
app.use('/api', (err: any, _req: express.Request, res: express.Response, _next: express.NextFunction) => {
  res.setHeader('Cache-Control', 'no-store');
  res.type('application/json; charset=utf-8');
  const statusCode = Number(err?.status || err?.statusCode) || 400;
  return res.status(statusCode).json({
    status: 'ERROR',
    success: false,
    error: err?.type === 'entity.parse.failed' ? 'INVALID_JSON_BODY' : 'API_MIDDLEWARE_ERROR',
    message: err?.message || 'Erreur lors du traitement de la requête JSON.'
  });
});

// ================= LIVRABLES ZIP DIRECTS =================
function serveZipArchive(res: express.Response, canonicalName: string, fallbackNames: string[] = []) {
  const allNames = [canonicalName, ...fallbackNames];
  const candidates: string[] = [];
  for (const name of allNames) {
    candidates.push(
      path.resolve(__dirname, 'public', name),
      path.resolve(__dirname, name),
      path.resolve(__dirname, 'DRABO73_LIVRAISON_FINALE', name),
      path.resolve(__dirname, 'dist', name),
    );
  }
  const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!found) {
    return res.status(404).json({ status: 'ERROR', message: `Archive introuvable : ${canonicalName}` });
  }
  res.setHeader('Content-Type', 'application/zip');
  res.setHeader('Content-Disposition', `attachment; filename="${canonicalName}"`);
  return res.sendFile(found);
}

app.get('/DRABO73-SERVEUR-V4.0.1.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-SERVEUR-V4.0.1.zip', ['DRABO73-SERVEUR-V4.0.0-REPARE.zip', 'DRABO73-SERVEUR-WEB-V4.0.0.zip'])
);
app.get('/DRABO73-SERVEUR-V4.0.0-REPARE.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-SERVEUR-V4.0.0-REPARE.zip', ['DRABO73-SERVEUR-V4.0.1.zip', 'DRABO73-SERVEUR-WEB-V4.0.0.zip'])
);
app.get('/DRABO73-SERVEUR-WEB-V4.0.0.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-SERVEUR-WEB-V4.0.0.zip', ['DRABO73-SERVEUR-V4.0.0-REPARE.zip', 'DRABO73_V4_SERVER_WEB_COMPLET.zip', 'DRABO73_Render_Full_Deploy_FINAL.zip'])
);
app.get('/DRABO73_V4_SERVER_WEB_COMPLET.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-SERVEUR-WEB-V4.0.0.zip', ['DRABO73_V4_SERVER_WEB_COMPLET.zip', 'DRABO73_Render_Full_Deploy_FINAL.zip'])
);
app.get('/DRABO73_Render_Full_Deploy_FINAL.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-SERVEUR-WEB-V4.0.0.zip', ['DRABO73_V4_SERVER_WEB_COMPLET.zip', 'DRABO73_Render_Full_Deploy_FINAL.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.7.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.7.zip', ['DRABO73-ANDROID-V4.0.6.zip', 'DRABO73-ANDROID-V4.0.5.zip', 'DRABO73-ANDROID-V4.0.4.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.6.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.6.zip', ['DRABO73-ANDROID-V4.0.5.zip', 'DRABO73-ANDROID-V4.0.4.zip', 'DRABO73-ANDROID-V4.0.3.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.5.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.5.zip', ['DRABO73-ANDROID-V4.0.4.zip', 'DRABO73-ANDROID-V4.0.3.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.4.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.4.zip', ['DRABO73-ANDROID-V4.0.3.zip', 'DRABO73-ANDROID-V4.0.2.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.3.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.3.zip', ['DRABO73-ANDROID-V4.0.2.zip', 'DRABO73-ANDROID-V4.0.1.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.2.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.2.zip', ['DRABO73-ANDROID-V4.0.1.zip', 'DRABO73-ANDROID-V4.0.0-REPARE.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.1.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.1.zip', ['DRABO73-ANDROID-V4.0.0-REPARE.zip', 'DRABO73-ANDROID-V4.0.0.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.0-REPARE.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.0-REPARE.zip', ['DRABO73-ANDROID-V4.0.1.zip', 'DRABO73-ANDROID-V4.0.0.zip'])
);
app.get('/DRABO73-ANDROID-V4.0.0.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.0.zip', ['DRABO73-ANDROID-V4.0.0-REPARE.zip', 'DRABO73_V4_ANDROID_63_FICHIERS.zip', 'DRABO73_VIP_PRONOS_Android_Studio.zip'])
);
app.get('/DRABO73_V4_ANDROID_63_FICHIERS.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.0.zip', ['DRABO73_V4_ANDROID_63_FICHIERS.zip', 'DRABO73_VIP_PRONOS_Android_Studio.zip'])
);
app.get('/DRABO73_VIP_PRONOS_Android_Studio.zip', (_req, res) =>
  serveZipArchive(res, 'DRABO73-ANDROID-V4.0.0.zip', ['DRABO73_V4_ANDROID_63_FICHIERS.zip', 'DRABO73_VIP_PRONOS_Android_Studio.zip'])
);

function serveApkFile(res: express.Response, downloadName: string, preferredFilename = 'DRABO73-VIP-PRONOS-v4.0.0.apk') {
  const candidates = [
    path.resolve(__dirname, 'public', preferredFilename),
    path.resolve(__dirname, 'DRABO73_LIVRAISON_FINALE', preferredFilename),
    path.resolve(__dirname, 'public', 'DRABO73-VIP-PRONOS-v4.0.0.apk'),
    path.resolve(__dirname, 'DRABO73_LIVRAISON_FINALE', 'DRABO73-VIP-PRONOS-v4.0.0.apk'),
    path.resolve(__dirname, 'public', 'app-debug.apk'),
    path.resolve(__dirname, 'DRABO73_LIVRAISON_FINALE', 'app-debug.apk'),
    path.resolve(__dirname, 'app-debug.apk'),
    path.resolve(__dirname, 'dist', 'app-debug.apk'),
  ];
  const found = candidates.find((p) => fs.existsSync(p) && fs.statSync(p).isFile());
  if (!found) {
    return res.status(404).json({ status: 'ERROR', message: 'Fichier APK introuvable.' });
  }
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('Content-Type', 'application/vnd.android.package-archive');
  res.setHeader('Content-Disposition', `attachment; filename="${downloadName}"`);
  res.setHeader('X-Drabo73-Apk-Status', 'compiled-versionCode-10');
  return res.sendFile(found);
}

app.get('/app-debug.apk', (_req, res) => serveApkFile(res, 'app-debug.apk', 'app-debug.apk'));
app.get('/DRABO73-VIP-PRONOS-v4.0.0.apk', (_req, res) =>
  serveApkFile(res, 'DRABO73-VIP-PRONOS-v4.0.0.apk', 'DRABO73-VIP-PRONOS-v4.0.0.apk')
);
app.get('/DRABO73-VIP-PRONOS-V4.0.0.apk', (_req, res) =>
  serveApkFile(res, 'DRABO73-VIP-PRONOS-v4.0.0.apk', 'DRABO73-VIP-PRONOS-v4.0.0.apk')
);

// ================= FRONTEND MOUNTING =================
async function startServer() {
  const isProductionMode =
    process.env.NODE_ENV === 'production' ||
    process.env.RENDER === 'true' ||
    Boolean(process.env.RENDER_EXTERNAL_URL) ||
    process.env.DRABO_USE_DIST === 'true' ||
    process.env.npm_lifecycle_event === 'start';

  if (!isProductionMode) {
    const { createServer } = await import('vite');
    const vite = await createServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    let frontendBuildPath = resolveFrontendBuildPath();
    let indexHtmlPath = path.join(frontendBuildPath, 'index.html');

    if (!fs.existsSync(indexHtmlPath)) {
      console.warn('[DRABO73] dist/index.html introuvable au démarrage — lancement automatique de vite build...');
      try {
        const { build } = await import('vite');
        await build({ root: __dirname });
        frontendBuildPath = resolveFrontendBuildPath();
        indexHtmlPath = path.join(frontendBuildPath, 'index.html');
        console.log(`[DRABO73] Frontend compilé automatiquement dans : ${frontendBuildPath}`);
      } catch (buildErr) {
        console.error('[DRABO73] Échec de la compilation automatique Vite :', buildErr);
      }
    }

    app.use(express.static(frontendBuildPath, { index: false }));
    app.use(express.static(path.resolve(__dirname, 'public'), { index: false }));
    app.get('*', (req, res) => {
      if (req.path.startsWith('/assets/')) {
        return res.status(404).type('text/plain').send('Asset introuvable');
      }
      if (fs.existsSync(indexHtmlPath)) {
        return res.sendFile(indexHtmlPath);
      }
      return res.status(503).send(
        '<!doctype html><html lang="fr"><head><meta charset="utf-8"><title>DRABO73 VIP PRONOS</title></head>' +
        '<body style="background:#070709;color:#f5d77f;font-family:sans-serif;padding:40px;text-align:center">' +
        '<h1>DRABO73 VIP PRONOS</h1><p>Frontend non compilé. Exécutez <code>npm run build</code>.</p>' +
        '</body></html>'
      );
    });
  }

  app.listen(PORT, () => {
    console.log(`[DRABO73 VIP PRONOS V4.0.7] Serveur actif sur le port ${PORT}`);
    console.log(`[DRABO73 VIP PRONOS] Slogan : LA CONFIANCE RESTE`);
    console.log(`[DRABO73 VIP PRONOS] Serveur Render : https://drabo73-we6c.onrender.com`);
    // Préchauffage non bloquant du cache Render Free (uniquement si une clé API serveur est configurée)
    const hasFootballKey = Boolean(
      (process.env.FOOTBALL_DATA_API_KEY || process.env.FOOTBALL_DATA_TOKEN || process.env.FOOTBALL_TOKEN || '').trim()
    );
    if (hasFootballKey && process.env.DISABLE_STARTUP_WARMUP !== '1') {
      renderWarmUpState = 'warming';
      setTimeout(() => {
        Promise.allSettled([
          footballService.getAccessibleCompetitions({ bypassCache: false }),
          footballService.getUpcomingMatches({ days: 10 })
        ]).then(([compsRes, upRes]) => {
          const compCount = compsRes.status === 'fulfilled' && (compsRes.value as any)?.status === 'OK'
            ? Number((compsRes.value as any)?.totalAccessible ?? (compsRes.value as any)?.competitions?.length ?? 0)
            : null;
          const upCount = upRes.status === 'fulfilled' && (upRes.value as any)?.status === 'OK'
            ? Number((upRes.value as any)?.total ?? (upRes.value as any)?.matches?.length ?? 0)
            : null;
          renderWarmUpCounts = { competitions: compCount, upcomingMatches: upCount };
          renderWarmUpLastCompletedAt = new Date().toISOString();
          renderWarmUpState = (compCount !== null || upCount !== null) ? 'ready' : 'error';
          console.log(`[DRABO73] Préchauffage Render terminé : comps=${compCount ?? 'N/D'}, upcoming10j=${upCount ?? 'N/D'}`);
        }).catch(() => {
          renderWarmUpState = 'error';
        });
      }, 250);
    }
  });
}

startServer();
