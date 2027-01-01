import crypto from 'node:crypto';
import { GoogleGenAI } from '@google/genai';

export interface ScreenshotExtractionResult {
  isFootballMatch: boolean;
  homeTeam: string | null;
  awayTeam: string | null;
  homeTeamAliases: string[];
  awayTeamAliases: string[];
  competition: string | null;
  competitionCodeHint: string | null;
  matchDate: string | null;
  matchTime: string | null;
  visibleScore: string | null;
  visibleStatus: string | null;
  homeAwayCertainty: 'HIGH' | 'MEDIUM' | 'LOW';
  extractionConfidencePct: number;
  visibleNotes: string[];
  warnings: string[];
  rawSourceType: 'SCREENSHOT_OCR_GEMINI';
}

export type OcrQuotaKind = 'RATE_LIMIT_MINUTE' | 'QUOTA_DAILY_OR_BILLING' | 'UNKNOWN_QUOTA' | null;

export interface ScreenshotExtractionFailure {
  ok: false;
  httpStatus: number;
  error: string;
  message: string;
  retryAfterSeconds?: number;
  cooldownUntilUtc?: string | null;
  quotaKind?: OcrQuotaKind;
  fallbackAttempted?: boolean;
  fromCache?: boolean;
}

export interface ScreenshotExtractionSuccess {
  ok: true;
  extracted: ScreenshotExtractionResult;
  model: string;
  fromCache: boolean;
  fallbackUsed: boolean;
  imageHash: string;
}

export interface ScreenshotOcrStatusSnapshot {
  configured: boolean;
  status: 'DISPONIBLE' | 'COOLDOWN' | 'INDISPONIBLE';
  primaryModel: string;
  fallbackModel: string;
  cooldownActive: boolean;
  retryAfterSeconds: number;
  cooldownUntilUtc: string | null;
  lastQuotaKind: OcrQuotaKind;
  lastError: string | null;
  lastErrorMessage: string | null;
  cacheEntries: number;
  cacheTtlSeconds: number;
  inFlightCount: number;
  stats: {
    apiCalls: number;
    cacheHits: number;
    coalescedHits: number;
    fallbackSuccesses: number;
    quotaErrors: number;
  };
}

interface CachedOcrEntry {
  extracted: ScreenshotExtractionResult;
  model: string;
  fallbackUsed: boolean;
  expiresAt: number;
}

interface MinimalOcrInteractionClient {
  interactions: {
    create: (params: any) => Promise<{ output_text?: string }>;
  };
}

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_DECODED_BYTES = 6 * 1024 * 1024; // 6 Mo max après décodage base64
const PRIMARY_OCR_MODEL = 'gemini-helium';
const FALLBACK_OCR_MODEL = 'gemini-3.5-flash-lite';
const OCR_CACHE_TTL_MS = 30 * 60 * 1000; // 30 minutes (évite tout appel redondant pour la même capture)
const OCR_CACHE_MAX_ENTRIES = 60;
const DEFAULT_RPM_COOLDOWN_SEC = 45;
const DEFAULT_DAILY_COOLDOWN_SEC = 180;
const MIN_COOLDOWN_SEC = 10;
const MAX_COOLDOWN_SEC = 300;
const SUPPORTED_COMP_CODES = new Set([
  'PL', 'FL1', 'PD', 'SA', 'BL1', 'PPL', 'DED', 'ELC', 'CL', 'BSA', 'CLI', 'EC', 'WC',
]);

// État runtime partagé serveur (aucune clé stockée en clair : uniquement empreinte SHA-256)
let ocrKeyFingerprint = '';
let cooldownUntilMs = 0;
let lastQuotaKind: OcrQuotaKind = null;
let lastErrorCode: string | null = null;
let lastErrorMessage: string | null = null;
const ocrCache = new Map<string, CachedOcrEntry>();
const inFlightOcr = new Map<string, Promise<ScreenshotExtractionSuccess | ScreenshotExtractionFailure>>();
const ocrStats = {
  apiCalls: 0,
  cacheHits: 0,
  coalescedHits: 0,
  fallbackSuccesses: 0,
  quotaErrors: 0,
};

function computeKeyFingerprint(apiKey: string): string {
  if (!apiKey) return '';
  return crypto.createHash('sha256').update(apiKey).digest('hex').slice(0, 16);
}

function syncKeyFingerprint(apiKey: string): void {
  const next = computeKeyFingerprint(apiKey);
  if (next !== ocrKeyFingerprint) {
    ocrKeyFingerprint = next;
    cooldownUntilMs = 0;
    lastQuotaKind = null;
    lastErrorCode = null;
    lastErrorMessage = null;
  }
}

function pruneOcrCache(nowMs: number): void {
  for (const [k, v] of ocrCache.entries()) {
    if (v.expiresAt <= nowMs) ocrCache.delete(k);
  }
  while (ocrCache.size > OCR_CACHE_MAX_ENTRIES) {
    const oldestKey = ocrCache.keys().next().value;
    if (!oldestKey) break;
    ocrCache.delete(oldestKey);
  }
}

export function resetScreenshotOcrStateForTests(): void {
  ocrKeyFingerprint = '';
  cooldownUntilMs = 0;
  lastQuotaKind = null;
  lastErrorCode = null;
  lastErrorMessage = null;
  ocrCache.clear();
  inFlightOcr.clear();
  ocrStats.apiCalls = 0;
  ocrStats.cacheHits = 0;
  ocrStats.coalescedHits = 0;
  ocrStats.fallbackSuccesses = 0;
  ocrStats.quotaErrors = 0;
}

export function getScreenshotOcrStatus(nowMs = Date.now()): ScreenshotOcrStatusSnapshot {
  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  syncKeyFingerprint(apiKey);
  pruneOcrCache(nowMs);
  const configured = Boolean(apiKey);
  const remainingSec = cooldownUntilMs > nowMs ? Math.ceil((cooldownUntilMs - nowMs) / 1000) : 0;
  const cooldownActive = remainingSec > 0;
  return {
    configured,
    status: !configured ? 'INDISPONIBLE' : cooldownActive ? 'COOLDOWN' : 'DISPONIBLE',
    primaryModel: PRIMARY_OCR_MODEL,
    fallbackModel: FALLBACK_OCR_MODEL,
    cooldownActive,
    retryAfterSeconds: remainingSec,
    cooldownUntilUtc: cooldownActive ? new Date(cooldownUntilMs).toISOString() : null,
    lastQuotaKind: cooldownActive ? lastQuotaKind : null,
    lastError: configured ? lastErrorCode : 'GEMINI_API_KEY_MISSING',
    lastErrorMessage: configured
      ? lastErrorMessage
      : 'Service OCR automatique indisponible (clé serveur absente). Utilisez la saisie manuelle des équipes.',
    cacheEntries: ocrCache.size,
    cacheTtlSeconds: Math.round(OCR_CACHE_TTL_MS / 1000),
    inFlightCount: inFlightOcr.size,
    stats: { ...ocrStats },
  };
}

const EXTRACTION_SCHEMA = {
  type: 'object',
  properties: {
    isFootballMatch: {
      type: 'boolean',
      description: 'True only if the screenshot clearly depicts a football/soccer match between two teams.',
    },
    homeTeam: {
      type: ['string', 'null'],
      description: 'Exact visible home team name (left/top team). Null if unreadable or absent.',
    },
    awayTeam: {
      type: ['string', 'null'],
      description: 'Exact visible away team name (right/bottom team). Null if unreadable or absent.',
    },
    homeTeamAliases: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 unambiguous official/international full names matching ONLY the exact home team visibly shown (e.g. "Paris Saint-Germain" for "PSG"). Empty array if uncertain.',
    },
    awayTeamAliases: {
      type: 'array',
      items: { type: 'string' },
      description: 'Up to 3 unambiguous official/international full names matching ONLY the exact away team visibly shown. Empty array if uncertain.',
    },
    competition: {
      type: ['string', 'null'],
      description: 'Visible league/championship/tournament name. Null if not visible.',
    },
    competitionCodeHint: {
      type: ['string', 'null'],
      description: 'One of PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC ONLY if the visible competition clearly matches that league. Null otherwise.',
    },
    matchDate: {
      type: ['string', 'null'],
      description: 'Visible match date string as displayed on the screenshot. Null if not visible.',
    },
    matchTime: {
      type: ['string', 'null'],
      description: 'Visible kickoff time string as displayed on the screenshot. Null if not visible.',
    },
    visibleScore: {
      type: ['string', 'null'],
      description: 'Visible live or final score (e.g. "2-1") ONLY if explicitly displayed. Null otherwise.',
    },
    visibleStatus: {
      type: ['string', 'null'],
      description: 'Visible match status (e.g. "À venir", "Mi-temps", "Terminé", "72\'"). Null if absent.',
    },
    homeAwayCertainty: {
      type: 'string',
      enum: ['HIGH', 'MEDIUM', 'LOW'],
      description: 'Certainty that homeTeam is truly home and awayTeam is truly away.',
    },
    extractionConfidencePct: {
      type: 'number',
      description: 'Confidence score between 0 and 100 for reading the team names accurately from the image.',
    },
    visibleNotes: {
      type: 'array',
      items: { type: 'string' },
      description: 'Short factual notes strictly about what is visibly shown (stadium, round, visible odds, leg, etc.). Never invent anything.',
    },
    warnings: {
      type: 'array',
      items: { type: 'string' },
      description: 'Warnings if names are truncated, blurry, abbreviated, inverted, or ambiguous.',
    },
  },
  required: [
    'isFootballMatch',
    'homeTeam',
    'awayTeam',
    'homeTeamAliases',
    'awayTeamAliases',
    'competition',
    'competitionCodeHint',
    'matchDate',
    'matchTime',
    'visibleScore',
    'visibleStatus',
    'homeAwayCertainty',
    'extractionConfidencePct',
    'visibleNotes',
    'warnings',
  ],
};

function sanitizeNullableText(value: unknown, maxLen = 100): string | null {
  if (typeof value !== 'string') return null;
  const trimmed = value.replace(/\s+/g, ' ').trim();
  if (!trimmed || /^(null|n\/a|none|inconnu|unknown|-)$/i.test(trimmed)) return null;
  return trimmed.slice(0, maxLen);
}

function sanitizeStringArray(value: unknown, maxItems = 6, maxLen = 160): string[] {
  if (!Array.isArray(value)) return [];
  const out: string[] = [];
  for (const item of value) {
    if (typeof item !== 'string') continue;
    const trimmed = item.replace(/\s+/g, ' ').trim();
    if (!trimmed) continue;
    out.push(trimmed.slice(0, maxLen));
    if (out.length >= maxItems) break;
  }
  return out;
}

export function normalizeUploadedImage(input: {
  dataUrl?: unknown;
  imageBase64?: unknown;
  mimeType?: unknown;
}):
  | { ok: true; mimeType: string; base64Data: string; decodedBytes: number; imageHash: string }
  | ScreenshotExtractionFailure {
  let rawMime = typeof input.mimeType === 'string' ? input.mimeType.trim().toLowerCase() : '';
  let rawBase64 = '';

  if (typeof input.dataUrl === 'string' && input.dataUrl.trim().length > 0) {
    const match = input.dataUrl.trim().match(/^data:([^;,]+);base64,([A-Za-z0-9+/=\r\n]+)$/);
    if (!match) {
      return {
        ok: false,
        httpStatus: 400,
        error: 'INVALID_IMAGE_DATA_URL',
        message: 'Format data URL invalide. Importez une image PNG, JPEG ou WebP valide.',
      };
    }
    rawMime = match[1].trim().toLowerCase();
    rawBase64 = match[2].replace(/\s+/g, '');
  } else if (typeof input.imageBase64 === 'string' && input.imageBase64.trim().length > 0) {
    rawBase64 = input.imageBase64.trim().replace(/\s+/g, '');
  } else {
    return {
      ok: false,
      httpStatus: 400,
      error: 'MISSING_IMAGE',
      message: 'Aucune image reçue. Veuillez importer une capture d’écran de match (PNG, JPEG ou WebP).',
    };
  }

  if (rawMime === 'image/jpg') rawMime = 'image/jpeg';
  if (!ALLOWED_MIME_TYPES.has(rawMime)) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'UNSUPPORTED_IMAGE_TYPE',
      message: `Format d’image non pris en charge (${rawMime || 'inconnu'}). Utilisez PNG, JPEG ou WebP.`,
    };
  }

  if (!/^[A-Za-z0-9+/]+={0,2}$/.test(rawBase64) || rawBase64.length < 32) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'INVALID_BASE64_IMAGE',
      message: 'Contenu image base64 invalide ou corrompu.',
    };
  }

  const padding = rawBase64.endsWith('==') ? 2 : rawBase64.endsWith('=') ? 1 : 0;
  const decodedBytes = Math.floor((rawBase64.length * 3) / 4) - padding;
  if (decodedBytes <= 0 || decodedBytes > MAX_DECODED_BYTES) {
    return {
      ok: false,
      httpStatus: 400,
      error: 'IMAGE_TOO_LARGE',
      message: `Taille d’image invalide (${(decodedBytes / (1024 * 1024)).toFixed(2)} Mo). Limite maximale : 6 Mo.`,
    };
  }

  const imageHash = crypto.createHash('sha256').update(rawMime).update(':').update(rawBase64).digest('hex');

  return {
    ok: true,
    mimeType: rawMime,
    base64Data: rawBase64,
    decodedBytes,
    imageHash,
  };
}

function classifyGeminiError(err: any): {
  kind: 'AUTH' | 'QUOTA' | 'TRANSIENT' | 'OTHER';
  quotaKind: OcrQuotaKind;
  retryAfterSec: number | null;
  rawMsg: string;
} {
  const rawMsg = String(err?.message || err || 'Erreur inconnue');
  const upperMsg = rawMsg.toUpperCase();
  const status = Number(err?.status || err?.statusCode || err?.code || 0);

  const isAuth =
    status === 401 ||
    status === 403 ||
    upperMsg.includes('API_KEY_INVALID') ||
    upperMsg.includes('PERMISSION_DENIED') ||
    upperMsg.includes('UNAUTHENTICATED');
  if (isAuth) {
    return { kind: 'AUTH', quotaKind: null, retryAfterSec: null, rawMsg };
  }

  const isQuota =
    status === 429 ||
    upperMsg.includes('RESOURCE_EXHAUSTED') ||
    upperMsg.includes('TOO MANY REQUESTS') ||
    upperMsg.includes('RATE_LIMIT') ||
    upperMsg.includes('QUOTA');
  if (isQuota) {
    let quotaKind: OcrQuotaKind = 'UNKNOWN_QUOTA';
    if (
      upperMsg.includes('PER_DAY') ||
      upperMsg.includes('PERDAY') ||
      upperMsg.includes('DAILY') ||
      upperMsg.includes('BILLING') ||
      upperMsg.includes('FREE_TIER') ||
      upperMsg.includes('LIMIT: 0')
    ) {
      quotaKind = 'QUOTA_DAILY_OR_BILLING';
    } else if (
      upperMsg.includes('PER_MINUTE') ||
      upperMsg.includes('PERMINUTE') ||
      upperMsg.includes('RPM') ||
      upperMsg.includes('TPM') ||
      upperMsg.includes('RATE_LIMIT')
    ) {
      quotaKind = 'RATE_LIMIT_MINUTE';
    }

    let retryAfterSec: number | null = null;
    const headerRetry = err?.headers?.get?.('retry-after') ?? err?.headers?.['retry-after'] ?? err?.retryAfterSeconds;
    if (headerRetry !== undefined && headerRetry !== null) {
      const parsed = Number(headerRetry);
      if (Number.isFinite(parsed) && parsed > 0) retryAfterSec = Math.ceil(parsed);
    }
    if (retryAfterSec === null) {
      const matchDelay = rawMsg.match(/retry(?:\s*in|\s*after|Delay["'\s:]+)\s*(\d+(?:\.\d+)?)\s*s/i);
      if (matchDelay) {
        const parsed = Number(matchDelay[1]);
        if (Number.isFinite(parsed) && parsed > 0) retryAfterSec = Math.ceil(parsed);
      }
    }
    return { kind: 'QUOTA', quotaKind, retryAfterSec, rawMsg };
  }

  const isTransient =
    status === 500 ||
    status === 502 ||
    status === 503 ||
    status === 504 ||
    upperMsg.includes('UNAVAILABLE') ||
    upperMsg.includes('DEADLINE_EXCEEDED') ||
    upperMsg.includes('OVERLOADED') ||
    upperMsg.includes('ECONNRESET') ||
    upperMsg.includes('FETCH FAILED');
  if (isTransient) {
    return { kind: 'TRANSIENT', quotaKind: null, retryAfterSec: null, rawMsg };
  }

  return { kind: 'OTHER', quotaKind: null, retryAfterSec: null, rawMsg };
}

function buildQuotaFailure(
  quotaKind: OcrQuotaKind,
  retryAfterSeconds: number,
  fallbackAttempted: boolean,
): ScreenshotExtractionFailure {
  const safeSec = Math.max(MIN_COOLDOWN_SEC, Math.min(MAX_COOLDOWN_SEC, Math.ceil(retryAfterSeconds)));
  const cooldownUntilIso = new Date(Date.now() + safeSec * 1000).toISOString();
  const message =
    quotaKind === 'QUOTA_DAILY_OR_BILLING'
      ? `Quota OCR temporairement épuisé (plafond journalier ou niveau de facturation atteint). Patientez ${safeSec}s avant de relancer la lecture OCR, ou saisissez directement les deux équipes ci-dessous pour obtenir l'analyse officielle Render.`
      : `Quota OCR temporairement atteint (limite de requêtes par minute). Patientez ${safeSec}s avant de relancer la lecture OCR, ou saisissez directement les deux équipes ci-dessous.`;

  return {
    ok: false,
    httpStatus: 429,
    error: 'GEMINI_QUOTA_EXCEEDED',
    message,
    retryAfterSeconds: safeSec,
    cooldownUntilUtc: cooldownUntilIso,
    quotaKind,
    fallbackAttempted,
    fromCache: false,
  };
}

function parseInteractionOutput(
  interaction: { output_text?: string },
): { ok: true; extracted: ScreenshotExtractionResult } | ScreenshotExtractionFailure {
  const rawText = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
  if (!rawText) {
    return {
      ok: false,
      httpStatus: 502,
      error: 'EMPTY_OCR_RESPONSE',
      message: 'Le service de lecture d’image n’a retourné aucune donnée exploitable. Réessayez avec une capture plus nette ou utilisez la saisie manuelle.',
    };
  }

  let parsed: Record<string, unknown>;
  try {
    const candidate = JSON.parse(rawText);
    if (!candidate || typeof candidate !== 'object' || Array.isArray(candidate)) {
      throw new Error('JSON non-objet');
    }
    parsed = candidate as Record<string, unknown>;
  } catch {
    return {
      ok: false,
      httpStatus: 502,
      error: 'INVALID_OCR_JSON',
      message: 'Réponse structurée invalide lors de la lecture de la capture. Réessayez avec une image plus lisible ou saisissez les équipes manuellement.',
    };
  }

  const rawCertainty = String(parsed.homeAwayCertainty || '').toUpperCase();
  const homeAwayCertainty: 'HIGH' | 'MEDIUM' | 'LOW' =
    rawCertainty === 'HIGH' || rawCertainty === 'MEDIUM' ? rawCertainty : 'LOW';

  const rawConf = Number(parsed.extractionConfidencePct);
  const extractionConfidencePct = Number.isFinite(rawConf)
    ? Math.max(0, Math.min(100, Math.round(rawConf)))
    : 0;

  const rawCompHint = sanitizeNullableText(parsed.competitionCodeHint, 8);
  const competitionCodeHint =
    rawCompHint && SUPPORTED_COMP_CODES.has(rawCompHint.toUpperCase())
      ? rawCompHint.toUpperCase()
      : null;

  return {
    ok: true,
    extracted: {
      isFootballMatch: Boolean(parsed.isFootballMatch),
      homeTeam: sanitizeNullableText(parsed.homeTeam, 80),
      awayTeam: sanitizeNullableText(parsed.awayTeam, 80),
      homeTeamAliases: sanitizeStringArray(parsed.homeTeamAliases, 3, 80),
      awayTeamAliases: sanitizeStringArray(parsed.awayTeamAliases, 3, 80),
      competition: sanitizeNullableText(parsed.competition, 100),
      competitionCodeHint,
      matchDate: sanitizeNullableText(parsed.matchDate, 60),
      matchTime: sanitizeNullableText(parsed.matchTime, 40),
      visibleScore: sanitizeNullableText(parsed.visibleScore, 30),
      visibleStatus: sanitizeNullableText(parsed.visibleStatus, 50),
      homeAwayCertainty,
      extractionConfidencePct,
      visibleNotes: sanitizeStringArray(parsed.visibleNotes, 6, 160),
      warnings: sanitizeStringArray(parsed.warnings, 6, 160),
      rawSourceType: 'SCREENSHOT_OCR_GEMINI',
    },
  };
}

export async function extractMatchFromScreenshot(input: {
  dataUrl?: unknown;
  imageBase64?: unknown;
  mimeType?: unknown;
  forceRefresh?: boolean;
  clientOverride?: MinimalOcrInteractionClient;
  nowMs?: number;
}): Promise<ScreenshotExtractionSuccess | ScreenshotExtractionFailure> {
  const nowMs = input.nowMs ?? Date.now();
  const normalized = normalizeUploadedImage(input);
  if (normalized.ok === false) return normalized;

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  syncKeyFingerprint(apiKey);

  // 1. Cache SHA-256 : même image = zéro appel Gemini supplémentaire (sauf relance explicite forceRefresh)
  pruneOcrCache(nowMs);
  if (!input.forceRefresh) {
    const cached = ocrCache.get(normalized.imageHash);
    if (cached && cached.expiresAt > nowMs) {
      ocrStats.cacheHits += 1;
      return {
        ok: true,
        extracted: cached.extracted,
        model: cached.model,
        fromCache: true,
        fallbackUsed: cached.fallbackUsed,
        imageHash: normalized.imageHash,
      };
    }
  }

  // 2. Clé absente -> refus immédiat et honnête (aucune donnée inventée)
  if (!apiKey && !input.clientOverride) {
    lastErrorCode = 'GEMINI_API_KEY_MISSING';
    lastErrorMessage =
      'Lecture OCR automatique indisponible (clé serveur absente). Saisissez directement les équipes domicile et extérieur.';
    return {
      ok: false,
      httpStatus: 503,
      error: 'GEMINI_API_KEY_MISSING',
      message:
        'La lecture automatique OCR est indisponible sur ce serveur (clé serveur non configurée). Utilisez la saisie manuelle des équipes ci-dessous pour récupérer les statistiques officielles.',
    };
  }

  // 3. Disjoncteur anti-spam en cas de cooldown 429 actif
  if (cooldownUntilMs > nowMs) {
    const remainingSec = Math.ceil((cooldownUntilMs - nowMs) / 1000);
    return buildQuotaFailure(lastQuotaKind, remainingSec, true);
  }

  // 4. Coalescence des requêtes identiques déjà en cours (évite les doubles-clics / requêtes concurrentes)
  const existingFlight = inFlightOcr.get(normalized.imageHash);
  if (existingFlight) {
    ocrStats.coalescedHits += 1;
    return existingFlight;
  }

  const ai: MinimalOcrInteractionClient =
    input.clientOverride ??
    new GoogleGenAI({
      apiKey,
      httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
    });

  // Consigne compacte pour réduire la consommation de tokens par requête OCR
  const systemInstruction = [
    'Lecteur OCR strict de captures de matchs de football.',
    'Lis UNIQUEMENT ce qui est visible. Ne devine jamais équipe, score, date, ligue, stats, compo, corners ou cotes.',
    'Convention : gauche/haut = homeTeam, droite/bas = awayTeam (sauf mention explicite).',
    'Anti-confusion : distingue strictement clubs proches (Man City/Man Utd, Inter/AC Milan, Real Madrid/Betis/Sociedad, Atlético/Athletic, Dortmund/Mönchengladbach, OL/OM).',
    'Pour abréviations claires (PSG, BVB, Barça, OM, OL, Juve, Man Utd), garde le texte visible exact et ajoute max 3 alias officiels non ambiguës.',
    'competitionCodeHint uniquement parmi PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC sinon null.',
    'Si non-match ou illisible : isFootballMatch=false et champs absents à null.',
  ].join('\n');

  const userPrompt = 'Extrais en JSON strict les infos visibles de cette capture de match de football.';

  const runAttempt = async (modelName: string) => {
    ocrStats.apiCalls += 1;
    return ai.interactions.create({
      model: modelName,
      system_instruction: systemInstruction,
      input: [
        {
          type: 'image',
          mime_type: normalized.mimeType,
          data: normalized.base64Data,
        },
        {
          type: 'text',
          text: userPrompt,
        },
      ],
      generation_config: {
        // Mode "minimal" pour réduire fortement les tokens de raisonnement inutiles sur un OCR pur
        thinking_level: 'minimal',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXTRACTION_SCHEMA,
      },
    });
  };

  const executionPromise = (async (): Promise<ScreenshotExtractionSuccess | ScreenshotExtractionFailure> => {
    const modelsToTry = [PRIMARY_OCR_MODEL, FALLBACK_OCR_MODEL];
    let lastClassified: ReturnType<typeof classifyGeminiError> | null = null;
    let fallbackAttempted = false;

    for (let i = 0; i < modelsToTry.length; i++) {
      const modelName = modelsToTry[i];
      if (i > 0) fallbackAttempted = true;
      try {
        const interaction = await runAttempt(modelName);
        const parsed = parseInteractionOutput(interaction);
        if (parsed.ok === false) {
          lastErrorCode = parsed.error;
          lastErrorMessage = parsed.message;
          return parsed;
        }
        // Succès : effacer tout cooldown précédent et mémoriser en cache SHA-256
        cooldownUntilMs = 0;
        lastQuotaKind = null;
        lastErrorCode = null;
        lastErrorMessage = null;
        if (i > 0) ocrStats.fallbackSuccesses += 1;
        ocrCache.set(normalized.imageHash, {
          extracted: parsed.extracted,
          model: modelName,
          fallbackUsed: i > 0,
          expiresAt: Date.now() + OCR_CACHE_TTL_MS,
        });
        pruneOcrCache(Date.now());
        return {
          ok: true,
          extracted: parsed.extracted,
          model: modelName,
          fromCache: false,
          fallbackUsed: i > 0,
          imageHash: normalized.imageHash,
        };
      } catch (err: any) {
        const classified = classifyGeminiError(err);
        lastClassified = classified;

        if (classified.kind === 'AUTH') {
          lastErrorCode = 'GEMINI_KEY_REJECTED';
          lastErrorMessage =
            'Lecture OCR indisponible (accès refusé par le fournisseur). Utilisez la saisie manuelle des équipes ci-dessous.';
          return {
            ok: false,
            httpStatus: 502,
            error: 'GEMINI_KEY_REJECTED',
            message:
              'La clé du service OCR n’est pas autorisée ou est invalide. Utilisez la saisie manuelle des équipes domicile et extérieur.',
            fallbackAttempted,
          };
        }

        if (classified.kind === 'QUOTA') {
          ocrStats.quotaErrors += 1;
          // Essayer une seule fois le modèle léger de secours (quota séparé) avant d'ouvrir le disjoncteur
          if (i < modelsToTry.length - 1) {
            continue;
          }
          const retrySec =
            classified.retryAfterSec ??
            (classified.quotaKind === 'QUOTA_DAILY_OR_BILLING'
              ? DEFAULT_DAILY_COOLDOWN_SEC
              : DEFAULT_RPM_COOLDOWN_SEC);
          const safeSec = Math.max(MIN_COOLDOWN_SEC, Math.min(MAX_COOLDOWN_SEC, Math.ceil(retrySec)));
          cooldownUntilMs = Date.now() + safeSec * 1000;
          lastQuotaKind = classified.quotaKind;
          lastErrorCode = 'GEMINI_QUOTA_EXCEEDED';
          const fail = buildQuotaFailure(classified.quotaKind, safeSec, fallbackAttempted);
          lastErrorMessage = fail.message;
          return fail;
        }

        if (classified.kind === 'TRANSIENT' && i < modelsToTry.length - 1) {
          // Bref backoff avant tentative unique sur le modèle de secours
          await new Promise((r) => setTimeout(r, 350));
          continue;
        }

        lastErrorCode = 'GEMINI_OCR_FAILED';
        lastErrorMessage = `Lecture OCR temporairement indisponible (${classified.rawMsg.slice(0, 140)}).`;
        return {
          ok: false,
          httpStatus: 502,
          error: 'GEMINI_OCR_FAILED',
          message: `Impossible de lire la capture d’écran (${classified.rawMsg.slice(0, 160)}). Relancez la lecture OCR ou saisissez les équipes manuellement.`,
          fallbackAttempted,
        };
      }
    }

    const fallbackRetry = lastClassified?.retryAfterSec ?? DEFAULT_RPM_COOLDOWN_SEC;
    return buildQuotaFailure(lastClassified?.quotaKind ?? 'UNKNOWN_QUOTA', fallbackRetry, fallbackAttempted);
  })();

  inFlightOcr.set(normalized.imageHash, executionPromise);
  try {
    return await executionPromise;
  } finally {
    inFlightOcr.delete(normalized.imageHash);
  }
}
