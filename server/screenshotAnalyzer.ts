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

export interface ScreenshotExtractionFailure {
  ok: false;
  httpStatus: number;
  error: string;
  message: string;
}

export interface ScreenshotExtractionSuccess {
  ok: true;
  extracted: ScreenshotExtractionResult;
  model: string;
}

const ALLOWED_MIME_TYPES = new Set(['image/png', 'image/jpeg', 'image/webp']);
const MAX_DECODED_BYTES = 6 * 1024 * 1024; // 6 Mo max après décodage base64
const SCREENSHOT_MODEL = 'gemini-helium';
const SUPPORTED_COMP_CODES = new Set([
  'PL', 'FL1', 'PD', 'SA', 'BL1', 'PPL', 'DED', 'ELC', 'CL', 'BSA', 'CLI', 'EC', 'WC',
]);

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
  | { ok: true; mimeType: string; base64Data: string; decodedBytes: number }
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

  return {
    ok: true,
    mimeType: rawMime,
    base64Data: rawBase64,
    decodedBytes,
  };
}

export async function extractMatchFromScreenshot(input: {
  dataUrl?: unknown;
  imageBase64?: unknown;
  mimeType?: unknown;
}): Promise<ScreenshotExtractionSuccess | ScreenshotExtractionFailure> {
  const normalized = normalizeUploadedImage(input);
  if (normalized.ok === false) return normalized;

  const apiKey = String(process.env.GEMINI_API_KEY || '').trim();
  if (!apiKey) {
    return {
      ok: false,
      httpStatus: 503,
      error: 'GEMINI_API_KEY_MISSING',
      message:
        'La clé GEMINI_API_KEY n’est pas configurée sur ce serveur. Ajoutez-la dans Settings > Secrets pour activer la lecture automatique des captures d’écran.',
    };
  }

  const ai = new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
  });

  const systemInstruction = [
    'Tu es un lecteur OCR strict spécialisé dans les captures d’écran de matchs de football.',
    'RÈGLE ABSOLUE : lis UNIQUEMENT ce qui est réellement visible sur l’image.',
    'Ne devine JAMAIS une équipe, un score, une date, un championnat, une statistique, une composition, un corner ou une cote.',
    'Dans la convention football standard, l’équipe à gauche ou en haut est l’équipe à domicile (homeTeam), et celle à droite ou en bas est l’équipe à l’extérieur (awayTeam), sauf mention contraire explicite (ex: "vs", "@", "(Dom)/(Ext)").',
    'ANTI-CONFUSION STRICTE : ne confonds jamais deux clubs proches (ex: Manchester City vs Manchester United, Inter Milan vs AC Milan, Real Madrid vs Real Betis vs Real Sociedad, Atlético Madrid vs Athletic Club, Borussia Dortmund vs Borussia Mönchengladbach, Sporting CP vs Sporting Gijón, Olympique Lyonnais vs Olympique de Marseille).',
    'Si une abréviation ou un surnom clair est affiché (ex: "PSG", "BVB", "Man Utd", "Barça", "OM", "OL", "Juve"), renseigne homeTeam/awayTeam avec le texte visible exact et ajoute jusqu’à 3 appellations officielles internationales strictement non ambiguës dans homeTeamAliases / awayTeamAliases. Laisse vide si le moindre doute existe.',
    'Pour competitionCodeHint, utilise UNIQUEMENT l’un des 13 codes officiels (PL, FL1, PD, SA, BL1, PPL, DED, ELC, CL, BSA, CLI, EC, WC) si le championnat est clairement visible, sinon null.',
    'Si l’image n’est pas un match de football ou ne montre pas deux équipes lisibles, mets isFootballMatch à false et laisse les champs manquants à null.',
  ].join('\n');

  const userPrompt =
    'Analyse cette capture d’écran de match de football et extrais strictement les informations visibles : équipe à domicile, équipe à l’extérieur, appellations officielles non ambiguës éventuelles, championnat, code championnat éventuel, date, heure, score éventuel, statut éventuel, certitude domicile/extérieur, confiance OCR, notes factuelles visibles et avertissements. Réponds uniquement au format JSON conforme au schéma.';

  try {
    const interaction = await ai.interactions.create({
      model: SCREENSHOT_MODEL,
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
        thinking_level: 'low',
      },
      store: false,
      response_format: {
        type: 'text',
        mime_type: 'application/json',
        schema: EXTRACTION_SCHEMA,
      },
    });

    const rawText = typeof interaction.output_text === 'string' ? interaction.output_text.trim() : '';
    if (!rawText) {
      return {
        ok: false,
        httpStatus: 502,
        error: 'EMPTY_OCR_RESPONSE',
        message: 'Le service de lecture d’image n’a retourné aucune donnée exploitable. Réessayez avec une capture plus nette.',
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
        message: 'Réponse structurée invalide lors de la lecture de la capture. Réessayez avec une image plus lisible.',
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

    const extracted: ScreenshotExtractionResult = {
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
    };

    return {
      ok: true,
      extracted,
      model: SCREENSHOT_MODEL,
    };
  } catch (err: any) {
    const rawMsg = String(err?.message || err || 'Erreur inconnue');
    const upperMsg = rawMsg.toUpperCase();
    const isAuthOrKeyError =
      err?.status === 401 ||
      err?.status === 403 ||
      upperMsg.includes('API_KEY_INVALID') ||
      upperMsg.includes('PERMISSION_DENIED') ||
      upperMsg.includes('UNAUTHENTICATED');
    const isQuotaError =
      err?.status === 429 || upperMsg.includes('RESOURCE_EXHAUSTED') || upperMsg.includes('QUOTA');

    if (isAuthOrKeyError) {
      return {
        ok: false,
        httpStatus: 502,
        error: 'GEMINI_KEY_REJECTED',
        message:
          'Clé GEMINI_API_KEY invalide ou non autorisée. Vérifiez la variable GEMINI_API_KEY dans Settings > Secrets.',
      };
    }

    if (isQuotaError) {
      return {
        ok: false,
        httpStatus: 429,
        error: 'GEMINI_QUOTA_EXCEEDED',
        message: 'Quota temporairement atteint pour la lecture automatique des captures. Patientez quelques instants avant de réessayer.',
      };
    }

    return {
      ok: false,
      httpStatus: 502,
      error: 'GEMINI_OCR_FAILED',
      message: `Impossible de lire la capture d’écran (${rawMsg.slice(0, 180)}).`,
    };
  }
}
