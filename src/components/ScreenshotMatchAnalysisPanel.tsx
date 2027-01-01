import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  Camera,
  Upload,
  AlertTriangle,
  RefreshCw,
  CheckCircle2,
  ShieldCheck,
  Info,
  X,
  ArrowRightLeft,
  ChevronDown,
  ChevronUp,
  Target,
  Edit3,
  Clock,
} from 'lucide-react';
import { CornersPoissonCard, type CornersDataProp } from './CornersPoissonCard';

interface OfficialTeamSummary {
  id: number;
  name: string;
  shortName: string;
  tla: string;
  crest: string | null;
  competitionCode: string | null;
  competitionName: string | null;
  score?: number;
}

interface ExtractedScreenshotMatch {
  isFootballMatch: boolean;
  homeTeam: string | null;
  awayTeam: string | null;
  homeTeamAliases?: string[];
  awayTeamAliases?: string[];
  competition: string | null;
  competitionCodeHint?: string | null;
  matchDate: string | null;
  matchTime: string | null;
  visibleScore: string | null;
  visibleStatus: string | null;
  homeAwayCertainty: 'HIGH' | 'MEDIUM' | 'LOW';
  extractionConfidencePct: number;
  visibleNotes: string[];
  warnings: string[];
  rawSourceType?: string;
}

interface TeamFormData {
  teamId: number;
  teamName: string;
  matchesCount: number;
  isComplete5?: boolean;
  wins: number;
  draws: number;
  losses: number;
  goalsFor: number;
  goalsAgainst: number;
  avgGoalsFor: number;
  avgGoalsAgainst: number;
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
  formResults?: string[];
  recentResults?: string[];
}

interface AsianHandicapLine {
  line: number;
  label: string;
  winPct: number;
  halfWinPct: number;
  pushPct: number;
  halfLossPct: number;
  lossPct: number;
  nonLossPct?: number;
}

interface EuropeanHandicapLine {
  line: number;
  label: string;
  displayLabel: string;
  homePct: number;
  drawPct: number;
  awayPct: number;
  topOutcome: '1' | 'N' | '2';
  topOutcomePct: number;
}

interface HandicapAnalysisPayload {
  available: boolean;
  model?: string;
  gridDimensions?: string;
  dixonColesRho?: number;
  asian?: {
    lines: number[];
    home: AsianHandicapLine[];
    away: AsianHandicapLine[];
  };
  european?: EuropeanHandicapLine[];
  recommendedPicks?: Array<{
    type: 'ASIAN' | 'EUROPEAN';
    side: 'home' | 'away' | 'match';
    lineLabel: string;
    marketLabel: string;
    primaryProbabilityPct: number;
    justification: string;
  }>;
}

interface RecentWindowMatch {
  id: number | null;
  utcDate: string | null;
  competition: string | null;
  homeTeamName: string;
  awayTeamName: string;
  homeGoals: number | null;
  awayGoals: number | null;
  halfTimeScore: string | null;
  homeTeamId: number | null;
  awayTeamId: number | null;
}

interface HeadToHeadSummary {
  available: boolean;
  matchesCount: number;
  homeWins: number;
  draws: number;
  awayWins: number;
  homeGoalsTotal: number;
  awayGoalsTotal: number;
  sourceNote: string;
  matches: RecentWindowMatch[];
}

interface CustomAnalysisResult {
  status: string;
  success: boolean;
  provider?: string;
  cornersProvider?: string | null;
  homeTeam?: OfficialTeamSummary;
  awayTeam?: OfficialTeamSummary;
  headToHead?: HeadToHeadSummary;
  recentWindow?: {
    homeMatchesCount: number;
    awayMatchesCount: number;
    homeMatches: RecentWindowMatch[];
    awayMatches: RecentWindowMatch[];
  };
  analysis?: {
    insufficientData?: boolean;
    reason?: string;
    hasComplete5History?: boolean;
    dataCompletenessNote?: string;
    homeForm?: TeamFormData;
    awayForm?: TeamFormData;
    poissonParameters?: {
      lambdaHome: number;
      lambdaAway: number;
      dixonColesRho?: number;
    };
    probabilities?: {
      homeWin: string;
      draw: string;
      awayWin: string;
    };
    doubleChance?: {
      choice1X: { label: string; estimatedProbability: string; status: string };
      choiceX2: { label: string; estimatedProbability: string; status: string };
      choice12: { label: string; estimatedProbability: string; status: string };
    };
    goalsEstimation?: {
      over0_5?: string;
      under0_5?: string;
      over1_5: string;
      under1_5?: string;
      over2_5: string;
      under2_5?: string;
      over3_5?: string;
      under3_5?: string;
      over4_5?: string;
      under4_5?: string;
      bothTeamsScore: string;
      bttsYes: string;
      bttsNo: string;
      bttsYesPct?: number;
      bttsNoPct?: number;
      expectedTotalGoals?: number;
      mostLikelyGoalsRange?: string;
    };
    exactScoresEstimated?: Array<{
      score: string;
      probability: string;
      label: string;
    }>;
    exactScoresTop5?: Array<{
      score: string;
      probability: string;
      label: string;
    }>;
    exactScoresTop10?: Array<{
      score: string;
      probability: string;
      label: string;
    }>;
    confidence?: {
      percentage: number;
      forecastPercentage?: number;
      label: string;
      decision?: string;
      modelUncertaintyPct?: number | null;
      pillars?: Array<{ key: string; label: string; status: 'OK' | 'PARTIEL' | 'LIMITÉ'; detail: string }>;
    };
    halfTimePrediction?: {
      available: boolean;
      prediction: string;
      expectedGoalsTotal?: number | null;
      probabilities?: {
        home: string;
        draw: string;
        away: string;
        over0_5: string;
        under0_5: string;
        over1_5?: string;
        under1_5?: string;
        bttsYes: string;
        bttsNo: string;
      } | null;
      exactScores?: Array<{ score: string; probability: string; label: string }>;
      sourceNote?: string;
    };
    handicapAnalysis?: HandicapAnalysisPayload | null;
    cornersData?: CornersDataProp;
  };
  reliability?: {
    complete5Matches: boolean;
    reliable: boolean;
    homeMatchesCount: number;
    awayMatchesCount: number;
    warning: string | null;
  };
  staleWarning?: string;
  rateLimited?: boolean;
  retryAfterSeconds?: number;
  disclaimer?: string;
  homeCandidates?: OfficialTeamSummary[];
  awayCandidates?: OfficialTeamSummary[];
  error?: string;
  message?: string;
}

interface ScreenshotMatchAnalysisPanelProps {
  apiBaseUrl: string;
  cooldownSecondsLeft: number;
  onRateLimit: (res: Response | null, json: any) => number;
  targetLabel?: string;
}

type PipelineStep = 'IDLE' | 'OCR' | 'FETCH_STATS' | 'DONE' | 'ERROR';

function parsePct(raw?: string | number | null): number | null {
  if (raw === null || raw === undefined) return null;
  if (typeof raw === 'number') return Number.isFinite(raw) ? raw : null;
  const n = parseFloat(String(raw).replace('%', '').replace(',', '.').trim());
  return Number.isFinite(n) ? n : null;
}

function formatShortDate(iso: string | null): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: '2-digit' });
}

async function compressImageToDataUrl(file: File): Promise<{ dataUrl: string; mimeType: string }> {
  const allowed = new Set(['image/png', 'image/jpeg', 'image/jpg', 'image/webp']);
  const fileMime = (file.type || '').toLowerCase();
  if (fileMime && !allowed.has(fileMime)) {
    throw new Error('Format non pris en charge. Importez une capture PNG, JPEG ou WebP.');
  }
  if (file.size > 15 * 1024 * 1024) {
    throw new Error('Image trop volumineuse (max 15 Mo avant compression).');
  }

  const rawDataUrl = await new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result || ''));
    reader.onerror = () => reject(new Error('Impossible de lire le fichier image sélectionné.'));
    reader.readAsDataURL(file);
  });

  // Redimensionner systématiquement à 1280px max pour réduire les tokens OCR tout en gardant le texte net.
  return await new Promise<{ dataUrl: string; mimeType: string }>((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const maxDim = 1280;
      let width = img.naturalWidth || img.width;
      let height = img.naturalHeight || img.height;
      const needsResize = width > maxDim || height > maxDim;
      if (!needsResize && file.size <= 450 * 1024 && allowed.has(fileMime)) {
        resolve({
          dataUrl: rawDataUrl,
          mimeType: fileMime === 'image/jpg' ? 'image/jpeg' : fileMime,
        });
        return;
      }
      if (needsResize) {
        const ratio = Math.min(maxDim / width, maxDim / height);
        width = Math.max(1, Math.round(width * ratio));
        height = Math.max(1, Math.round(height * ratio));
      }
      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) {
        reject(new Error('Impossible de compresser la capture dans ce navigateur.'));
        return;
      }
      ctx.fillStyle = '#0d0d12';
      ctx.fillRect(0, 0, width, height);
      ctx.drawImage(img, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', 0.82);
      resolve({ dataUrl, mimeType: 'image/jpeg' });
    };
    img.onerror = () => reject(new Error('Le fichier sélectionné ne semble pas être une image valide.'));
    img.src = rawDataUrl;
  });
}

function TeamCrest({ team, size = 'md' }: { team?: OfficialTeamSummary | null; size?: 'sm' | 'md' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim = size === 'sm' ? 'w-6 h-6 text-[8px]' : 'w-10 h-10 text-[10px]';
  const initials =
    (team?.tla || team?.shortName || team?.name || '?')
      .replace(/[^A-Za-z0-9]/g, '')
      .slice(0, 3)
      .toUpperCase() || '?';

  if (team?.crest && !imgFailed) {
    return (
      <img
        src={team.crest}
        alt={team.name}
        onError={() => setImgFailed(true)}
        className={`${dim} rounded-full bg-white/95 object-contain p-0.5 border border-[#d4af37]/60 shrink-0`}
      />
    );
  }
  return (
    <div
      className={`${dim} rounded-full bg-[#1f1b10] border border-[#d4af37]/60 text-[#f3cf55] font-black flex items-center justify-center shrink-0`}
      title={team?.name || ''}
    >
      {initials}
    </div>
  );
}

function FormBadge({ char }: { char: string }) {
  const upper = char.toUpperCase();
  const color =
    upper === 'V' || upper === 'W'
      ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
      : upper === 'N' || upper === 'D'
        ? 'bg-amber-500/20 text-amber-200 border-amber-500/40'
        : 'bg-red-500/20 text-red-300 border-red-500/40';
  return (
    <span className={`inline-flex items-center justify-center w-4 h-4 rounded text-[9px] font-black border ${color}`}>
      {upper}
    </span>
  );
}

interface ComputedVerdict {
  bestMarket: string;
  bestSelection: string;
  bestProbabilityPct: number | null;
  confidenceLabel: 'ÉLEVÉE' | 'MODÉRÉE' | 'LIMITÉE' | 'PASSER';
  risks: string[];
  unavailableData: string[];
  conclusion: string;
}

function buildTransparentVerdict(
  result: CustomAnalysisResult,
  extracted: ExtractedScreenshotMatch | null
): ComputedVerdict {
  const analysis = result.analysis;
  const homeName = result.homeTeam?.shortName || result.homeTeam?.name || 'Domicile';
  const awayName = result.awayTeam?.shortName || result.awayTeam?.name || 'Extérieur';
  const reliability = result.reliability;
  const risks: string[] = [];
  const unavailableData: string[] = [
    'Compositions officielles et absences/blessures (non fournies par le flux gratuit)',
    'Possession, tirs cadrés et xG détaillés',
  ];

  if (!analysis?.halfTimePrediction?.available) {
    unavailableData.push('Scores de 1ère mi-temps officiels (score.halfTime insuffisant)');
  }
  if (!analysis?.cornersData?.available) {
    unavailableData.push('Statistiques réelles de corners (API-Football v3 indisponible ou non configurée)');
  }
  if (!result.headToHead?.available) {
    unavailableData.push('Confrontations directes récentes (aucun duel mutuel dans les 10 derniers matchs officiels)');
  }
  if (!analysis?.handicapAnalysis?.available) {
    unavailableData.push('Grille complète de handicaps (non retournée par ce serveur)');
  }

  if (extracted && extracted.homeAwayCertainty !== 'HIGH') {
    risks.push(
      `Ordre domicile/extérieur lu avec certitude ${extracted.homeAwayCertainty} sur la capture : vérifiez l’inversion éventuelle.`
    );
  }
  if (extracted && extracted.extractionConfidencePct < 80) {
    risks.push(`Lisibilité OCR modérée (${extracted.extractionConfidencePct}%) : validez les deux noms d’équipes.`);
  }
  if (reliability?.warning) {
    risks.push(reliability.warning);
  }

  if (!analysis || analysis.insufficientData) {
    return {
      bestMarket: 'Décision',
      bestSelection: 'PASSER / DONNÉES INSUFFISANTES',
      bestProbabilityPct: null,
      confidenceLabel: 'PASSER',
      risks: [...risks, analysis?.reason || 'Historique officiel insuffisant pour un modèle probabiliste fiable.'],
      unavailableData,
      conclusion: `Analyse suspendue par prudence : les matchs officiels récents de ${homeName} et ${awayName} sont insuffisants pour recommander un pari. Aucune donnée n’a été inventée.`,
    };
  }

  const p1 = parsePct(analysis.probabilities?.homeWin);
  const px = parsePct(analysis.probabilities?.draw);
  const p2 = parsePct(analysis.probabilities?.awayWin);
  const p1x = parsePct(analysis.doubleChance?.choice1X?.estimatedProbability);
  const px2 = parsePct(analysis.doubleChance?.choiceX2?.estimatedProbability);
  const p12 = parsePct(analysis.doubleChance?.choice12?.estimatedProbability);
  const o15 = parsePct(analysis.goalsEstimation?.over1_5);
  const o25 = parsePct(analysis.goalsEstimation?.over2_5);
  const u25 = parsePct(analysis.goalsEstimation?.under2_5);
  const u35 = parsePct(analysis.goalsEstimation?.under3_5);
  const bYes = parsePct(analysis.goalsEstimation?.bttsYesPct ?? analysis.goalsEstimation?.bttsYes);
  const bNo = parsePct(analysis.goalsEstimation?.bttsNoPct ?? analysis.goalsEstimation?.bttsNo);

  const candidates: Array<{ market: string; selection: string; pct: number; weight: number }> = [];
  if (p1 !== null && p1 >= 52) candidates.push({ market: '1 / N / 2', selection: `Victoire ${homeName} (1)`, pct: p1, weight: p1 + 3 });
  if (p2 !== null && p2 >= 52) candidates.push({ market: '1 / N / 2', selection: `Victoire ${awayName} (2)`, pct: p2, weight: p2 + 3 });
  if (p1x !== null && p1x >= 68) candidates.push({ market: 'Double Chance', selection: `1X (${homeName} ou Nul)`, pct: p1x, weight: p1x });
  if (px2 !== null && px2 >= 68) candidates.push({ market: 'Double Chance', selection: `X2 (Nul ou ${awayName})`, pct: px2, weight: px2 });
  if (p12 !== null && p12 >= 76) candidates.push({ market: 'Double Chance', selection: `12 (${homeName} ou ${awayName})`, pct: p12, weight: p12 - 2 });
  if (o15 !== null && o15 >= 74) candidates.push({ market: 'Buts', selection: 'Plus de 1.5 buts', pct: o15, weight: o15 - 1 });
  if (o25 !== null && o25 >= 58) candidates.push({ market: 'Buts', selection: 'Plus de 2.5 buts', pct: o25, weight: o25 });
  if (u25 !== null && u25 >= 60) candidates.push({ market: 'Buts', selection: 'Moins de 2.5 buts', pct: u25, weight: u25 });
  if (u35 !== null && u35 >= 76) candidates.push({ market: 'Buts', selection: 'Moins de 3.5 buts', pct: u35, weight: u35 - 2 });
  if (bYes !== null && bYes >= 60) candidates.push({ market: 'BTTS', selection: 'Les deux équipes marquent : OUI', pct: bYes, weight: bYes - 1 });
  if (bNo !== null && bNo >= 60) candidates.push({ market: 'BTTS', selection: 'Les deux équipes marquent : NON', pct: bNo, weight: bNo - 1 });

  candidates.sort((a, b) => b.weight - a.weight);
  const top = candidates[0];

  if (p1 !== null && p2 !== null && Math.abs(p1 - p2) < 10) {
    risks.push(`Duel très équilibré (${homeName} ${p1.toFixed(1)}% vs ${awayName} ${p2.toFixed(1)}%) : forte variance sur le 1/N/2.`);
  }
  if (px !== null && px >= 28) {
    risks.push(`Probabilité de match nul significative (${px.toFixed(1)}%).`);
  }
  if (!result.headToHead?.available) {
    risks.push('Absence de confrontations directes récentes dans la fenêtre officielle des 10 derniers matchs.');
  }
  if (result.analysis?.goalsEstimation?.expectedTotalGoals !== undefined) {
    const exp = result.analysis.goalsEstimation.expectedTotalGoals;
    if (exp >= 3.2) {
      risks.push(`Projection offensive élevée (${exp.toFixed(2)} buts attendus) : prudence sur les marchés Under.`);
    } else if (exp <= 2.0) {
      risks.push(`Projection fermée (${exp.toFixed(2)} buts attendus) : risque accru de 0-0 / 1-0 / 0-1.`);
    }
  }
  if (risks.length === 0) {
    risks.push('Aléa sportif inhérent au football (cartons rouges, penalties, rotations d’effectif non publiques).');
  }

  const isReliableWindow = Boolean(reliability?.complete5Matches);
  if (!top) {
    return {
      bestMarket: 'Prudence',
      bestSelection: 'Aucun avantage net — PASSER',
      bestProbabilityPct: Math.max(p1 ?? 0, px ?? 0, p2 ?? 0) || null,
      confidenceLabel: 'LIMITÉE',
      risks,
      unavailableData,
      conclusion: `Aucun marché ne dégage un avantage statistique franc entre ${homeName} et ${awayName}. La prudence (passer ce match) reste préférable.`,
    };
  }

  const confidenceLabel: 'ÉLEVÉE' | 'MODÉRÉE' | 'LIMITÉE' =
    isReliableWindow && top.pct >= 72
      ? 'ÉLEVÉE'
      : isReliableWindow && top.pct >= 60
        ? 'MODÉRÉE'
        : 'LIMITÉE';

  const expGoalsTxt =
    analysis.goalsEstimation?.expectedTotalGoals !== undefined
      ? ` Total de buts attendu : ${analysis.goalsEstimation.expectedTotalGoals.toFixed(2)}.`
      : '';

  return {
    bestMarket: top.market,
    bestSelection: top.selection,
    bestProbabilityPct: top.pct,
    confidenceLabel,
    risks,
    unavailableData,
    conclusion: `${homeName} vs ${awayName} : la tendance statistique la plus solide est « ${top.selection} » (${top.pct.toFixed(1)}%, confiance ${confidenceLabel}).${expGoalsTxt} Ce pronostic est une estimation probabiliste basée uniquement sur les matchs officiels vérifiés — jamais une garantie.`,
  };
}

export function ScreenshotMatchAnalysisPanel({
  apiBaseUrl,
  cooldownSecondsLeft,
  onRateLimit,
  targetLabel,
}: ScreenshotMatchAnalysisPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const homeInputRef = useRef<HTMLInputElement | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [previewMimeType, setPreviewMimeType] = useState<string>('image/jpeg');
  const [fileName, setFileName] = useState<string | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);
  const [step, setStep] = useState<PipelineStep>('IDLE');
  const [stepNote, setStepNote] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const [ocrErrorCode, setOcrErrorCode] = useState<string | null>(null);
  const [ocrCooldownLeft, setOcrCooldownLeft] = useState<number>(0);
  const [ocrQuotaKind, setOcrQuotaKind] = useState<string | null>(null);
  const [ocrMeta, setOcrMeta] = useState<{ model?: string; fromCache?: boolean; fallbackUsed?: boolean } | null>(null);
  const [ocrManualFallback, setOcrManualFallback] = useState<boolean>(false);
  const [showManualForm, setShowManualForm] = useState<boolean>(false);

  const [extracted, setExtracted] = useState<ExtractedScreenshotMatch | null>(null);
  const [homeEdit, setHomeEdit] = useState('');
  const [awayEdit, setAwayEdit] = useState('');
  const [selectedHomeId, setSelectedHomeId] = useState<number | null>(null);
  const [selectedAwayId, setSelectedAwayId] = useState<number | null>(null);
  const [ambiguousState, setAmbiguousState] = useState<{
    message: string;
    homeCandidates: OfficialTeamSummary[];
    awayCandidates: OfficialTeamSummary[];
  } | null>(null);
  const [result, setResult] = useState<CustomAnalysisResult | null>(null);

  const [showAllExactScores, setShowAllExactScores] = useState(false);
  const [handicapSide, setHandicapSide] = useState<'home' | 'away'>('home');
  const [showFullHandicap, setShowFullHandicap] = useState(false);

  useEffect(() => {
    if (ocrCooldownLeft <= 0) return;
    const id = window.setInterval(() => {
      setOcrCooldownLeft((prev) => (prev > 1 ? prev - 1 : 0));
    }, 1000);
    return () => window.clearInterval(id);
  }, [ocrCooldownLeft]);

  const fetchOfficialMatchup = async (params: {
    home: string;
    away: string;
    homeId?: number | null;
    awayId?: number | null;
    homeAliases?: string[];
    awayAliases?: string[];
    competitionHint?: string | null;
  }) => {
    setStep('FETCH_STATS');
    setStepNote('Recherche des statistiques officielles (5 à 10 derniers matchs, H2H, Poisson/Dixon-Coles)...');
    setAmbiguousState(null);
    setErrorMsg(null);

    try {
      const res = await fetch(`${apiBaseUrl}/api/analyses/custom`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json',
        },
        body: JSON.stringify({
          home: params.home.trim(),
          away: params.away.trim(),
          ...(params.homeId ? { homeId: params.homeId } : {}),
          ...(params.awayId ? { awayId: params.awayId } : {}),
          ...(params.homeAliases && params.homeAliases.length > 0 ? { homeAliases: params.homeAliases } : {}),
          ...(params.awayAliases && params.awayAliases.length > 0 ? { awayAliases: params.awayAliases } : {}),
          ...(params.competitionHint ? { competitionHint: params.competitionHint } : {}),
        }),
      });

      const contentType = res.headers.get('content-type') || '';
      const json: CustomAnalysisResult | null = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;

      if (res.status === 429 || json?.error === 'RATE_LIMIT_EXCEEDED') {
        const waitSec = onRateLimit(res, json);
        setStep('ERROR');
        setErrorMsg(
          json?.message || `Limite HTTP 429 atteinte sur football-data.org V4. Patientez ${waitSec}s avant de relancer.`
        );
        return;
      }

      if (!json) {
        setStep('ERROR');
        setErrorMsg(`Réponse inattendue du serveur officiel (HTTP ${res.status}). Aucune donnée fictive générée.`);
        return;
      }

      if (json.status === 'AMBIGUOUS') {
        setResult(null);
        setStep('DONE');
        setStepNote('Sélectionnez les deux équipes officielles correspondantes pour terminer le rapport.');
        setAmbiguousState({
          message:
            json.message || 'Plusieurs équipes officielles correspondent. Veuillez confirmer les équipes exactes.',
          homeCandidates: json.homeCandidates || [],
          awayCandidates: json.awayCandidates || [],
        });
        return;
      }

      if (!res.ok || json.status === 'ERROR' || !json.success) {
        setResult(null);
        setStep('ERROR');
        setErrorMsg(
          json.message ||
            `Impossible de récupérer les statistiques officielles (HTTP ${res.status}). Vérifiez ou corrigez les noms des équipes ci-dessus.`
        );
        return;
      }

      setResult(json);
      setStep('DONE');
      setStepNote(null);
    } catch (err: any) {
      setStep('ERROR');
      setErrorMsg(`Erreur réseau vers le serveur (${err?.message || 'connexion interrompue'}).`);
    }
  };

  const processScreenshotDataUrl = async (dataUrl: string, mimeType: string, options?: { forceRefresh?: boolean }) => {
    if (ocrCooldownLeft > 0) {
      setStep('ERROR');
      setOcrErrorCode('GEMINI_QUOTA_EXCEEDED');
      setShowManualForm(true);
      setOcrManualFallback(true);
      setErrorMsg(
        `Quota OCR temporairement atteint. Patientez ${ocrCooldownLeft}s avant de relancer la lecture OCR, ou saisissez directement les deux équipes ci-dessous.`
      );
      return;
    }

    setStep('OCR');
    setStepNote('Lecture de la capture d’écran (domicile, extérieur, championnat, date)...');
    setErrorMsg(null);
    setOcrErrorCode(null);
    setOcrQuotaKind(null);
    setOcrMeta(null);
    setOcrManualFallback(false);
    setResult(null);
    setAmbiguousState(null);
    setExtracted(null);
    setSelectedHomeId(null);
    setSelectedAwayId(null);

    try {
      const payload = JSON.stringify({
        dataUrl,
        mimeType,
        autoAnalyze: true,
        ...(options?.forceRefresh ? { forceRefresh: true } : {}),
      });
      // Tente d'abord la route locale (même origine où la clé serveur est configurée)
      let res = await fetch('/api/analyses/screenshot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
        body: payload,
      });

      // Repli si l'app est hébergée sur une autre origine que le serveur API
      if (res.status === 404 && apiBaseUrl && !apiBaseUrl.startsWith(window.location.origin)) {
        res = await fetch(`${apiBaseUrl}/api/analyses/screenshot`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
          body: payload,
        });
      }

      const contentType = res.headers.get('content-type') || '';
      const json: any = contentType.includes('application/json') ? await res.json().catch(() => null) : null;

      if (!json) {
        setStep('ERROR');
        setOcrErrorCode('OCR_INVALID_RESPONSE');
        setShowManualForm(true);
        setOcrManualFallback(true);
        setErrorMsg(
          `La route /api/analyses/screenshot a retourné une réponse inattendue (HTTP ${res.status}). Vous pouvez relancer la lecture OCR ou saisir les équipes manuellement.`
        );
        return;
      }

      if (json.extracted) {
        setExtracted(json.extracted);
        if (json.extracted.homeTeam) setHomeEdit(json.extracted.homeTeam);
        if (json.extracted.awayTeam) setAwayEdit(json.extracted.awayTeam);
      }

      if (json.model || json.fromCache !== undefined || json.fallbackUsed !== undefined) {
        setOcrMeta({
          model: json.model,
          fromCache: Boolean(json.fromCache),
          fallbackUsed: Boolean(json.fallbackUsed),
        });
      }

      if (res.status === 429 || json.error === 'GEMINI_QUOTA_EXCEEDED') {
        const headerRetry = Number(res.headers.get('retry-after'));
        const bodyRetry = Number(json.retryAfterSeconds);
        const waitSec =
          Number.isFinite(bodyRetry) && bodyRetry > 0
            ? Math.ceil(bodyRetry)
            : Number.isFinite(headerRetry) && headerRetry > 0
              ? Math.ceil(headerRetry)
              : 45;
        setOcrCooldownLeft(waitSec);
        setOcrErrorCode('GEMINI_QUOTA_EXCEEDED');
        setOcrQuotaKind(json.quotaKind || null);
        setOcrManualFallback(true);
        setShowManualForm(true);
        setStep('ERROR');
        setErrorMsg(
          json.message ||
            `Quota OCR temporairement atteint. Patientez ${waitSec}s avant de relancer la lecture OCR, ou saisissez les équipes manuellement ci-dessous.`
        );
        return;
      }

      // OCR may succeed while the local analysis endpoint fails with HTTP 200.
      // If both team names were extracted, continue with the configured Render API
      // instead of incorrectly reporting that the screenshot itself could not be read.
      if (
        json.extracted?.homeTeam &&
        json.extracted?.awayTeam &&
        (!res.ok || json.status === 'ERROR' || json.success === false)
      ) {
        setStepNote('Capture lue : récupération des statistiques officielles via Render...');
        await fetchOfficialMatchup({
          home: json.extracted.homeTeam,
          away: json.extracted.awayTeam,
          homeAliases: json.extracted.homeTeamAliases,
          awayAliases: json.extracted.awayTeamAliases,
          competitionHint: json.extracted.competitionCodeHint,
        });
        return;
      }

      if (!res.ok || json.status === 'ERROR') {
        setStep('ERROR');
        setOcrErrorCode(json.error || 'GEMINI_OCR_FAILED');
        setOcrManualFallback(true);
        setShowManualForm(true);
        setErrorMsg(
          json.message ||
            `Impossible de lire la capture d’écran (HTTP ${res.status}). Relancez la lecture OCR ou saisissez les équipes manuellement.`
        );
        return;
      }

      if (json.status === 'EXTRACTION_INCOMPLETE') {
        setStep('ERROR');
        setOcrErrorCode(json.error || 'TEAMS_NOT_READABLE');
        setOcrManualFallback(true);
        setShowManualForm(true);
        setErrorMsg(
          json.message ||
            'Les deux équipes n’ont pas pu être identifiées avec certitude. Relancez la lecture OCR ou saisissez les noms ci-dessous.'
        );
        return;
      }

      // Cas 1 : le serveur a déjà effectué OCR + analyse officielle en un seul appel
      if (!json.needsClientAnalysis && json.analysisResult) {
        const ar: CustomAnalysisResult = json.analysisResult;
        if (ar.status === 'AMBIGUOUS') {
          setStep('DONE');
          setAmbiguousState({
            message: ar.message || 'Plusieurs équipes officielles correspondent. Confirmez votre sélection.',
            homeCandidates: ar.homeCandidates || [],
            awayCandidates: ar.awayCandidates || [],
          });
          return;
        }
        if (ar.error === 'RATE_LIMIT_EXCEEDED') {
          const waitSec = onRateLimit(null, ar);
          setStep('ERROR');
          setErrorMsg(ar.message || `Limite HTTP 429 atteinte sur football-data.org V4. Patientez ${waitSec}s.`);
          return;
        }
        if (ar.status === 'ERROR' || !ar.success) {
          setStep('ERROR');
          setShowManualForm(true);
          setErrorMsg(ar.message || 'Équipes lues, mais analyse officielle impossible sur le serveur.');
          return;
        }
        setResult(ar);
        setStep('DONE');
        setStepNote(null);
        return;
      }

      // Cas 2 : OCR terminé sur ce serveur, statistiques officielles récupérées automatiquement depuis Render
      if (json.extracted?.homeTeam && json.extracted?.awayTeam) {
        await fetchOfficialMatchup({
          home: json.extracted.homeTeam,
          away: json.extracted.awayTeam,
          homeAliases: json.extracted.homeTeamAliases,
          awayAliases: json.extracted.awayTeamAliases,
          competitionHint: json.extracted.competitionCodeHint,
        });
      }
    } catch (err: any) {
      setStep('ERROR');
      setOcrErrorCode('OCR_NETWORK_ERROR');
      setOcrManualFallback(true);
      setShowManualForm(true);
      setErrorMsg(`Erreur réseau lors de la lecture OCR (${err?.message || 'connexion interrompue'}). Utilisez la saisie manuelle ou relancez l’OCR.`);
    }
  };

  const handleRetryOcr = () => {
    if (!previewUrl || isBusy || ocrCooldownLeft > 0) return;
    void processScreenshotDataUrl(previewUrl, previewMimeType, { forceRefresh: true });
  };

  const handleFileSelected = async (file: File | null | undefined) => {
    if (!file) return;
    setErrorMsg(null);
    setFileName(file.name);
    try {
      const { dataUrl, mimeType } = await compressImageToDataUrl(file);
      setPreviewUrl(dataUrl);
      setPreviewMimeType(mimeType);
      await processScreenshotDataUrl(dataUrl, mimeType);
    } catch (err: any) {
      setStep('ERROR');
      setOcrErrorCode('IMAGE_LOAD_ERROR');
      setShowManualForm(true);
      setErrorMsg(err?.message || 'Impossible de charger cette capture d’écran.');
    }
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragOver(false);
    const file = e.dataTransfer.files?.[0];
    void handleFileSelected(file);
  };

  const handleClear = () => {
    setPreviewUrl(null);
    setPreviewMimeType('image/jpeg');
    setFileName(null);
    setExtracted(null);
    setOcrErrorCode(null);
    setOcrQuotaKind(null);
    setOcrMeta(null);
    setOcrManualFallback(false);
    setHomeEdit('');
    setAwayEdit('');
    setSelectedHomeId(null);
    setSelectedAwayId(null);
    setAmbiguousState(null);
    setResult(null);
    setErrorMsg(null);
    setStep('IDLE');
    setStepNote(null);
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const handleManualAnalyze = () => {
    const h = homeEdit.trim();
    const a = awayEdit.trim();
    if (h.length < 2 || a.length < 2) {
      setErrorMsg('Saisissez au moins 2 caractères pour les deux équipes (domicile et extérieur).');
      return;
    }
    if (!extracted) {
      setOcrManualFallback(true);
    }
    void fetchOfficialMatchup({
      home: h,
      away: a,
      homeId: selectedHomeId,
      awayId: selectedAwayId,
      homeAliases: extracted?.homeTeamAliases,
      awayAliases: extracted?.awayTeamAliases,
      competitionHint: extracted?.competitionCodeHint,
    });
  };

  const handleSwapTeams = () => {
    const nextHome = awayEdit;
    const nextAway = homeEdit;
    setHomeEdit(nextHome);
    setAwayEdit(nextAway);
    setSelectedHomeId(null);
    setSelectedAwayId(null);
    if (nextHome.trim().length >= 2 && nextAway.trim().length >= 2) {
      void fetchOfficialMatchup({ home: nextHome, away: nextAway });
    }
  };

  const verdict = useMemo(() => (result?.success ? buildTransparentVerdict(result, extracted) : null), [result, extracted]);

  const analysis = result?.analysis;
  const homeTeam = result?.homeTeam;
  const awayTeam = result?.awayTeam;
  const homeForm = analysis?.homeForm;
  const awayForm = analysis?.awayForm;
  const handicap = analysis?.handicapAnalysis;
  const isBusy = step === 'OCR' || step === 'FETCH_STATS';

  return (
    <div className="bg-gradient-to-br from-[#19150b] via-[#121218] to-[#0d0d12] border border-[#d4af37]/60 rounded-xl p-3 space-y-3 shadow-lg shadow-black/50">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-[11px] font-black text-[#f3cf55] uppercase tracking-wider flex items-center gap-1.5">
            <Camera className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>ANALYSE PAR CAPTURE D’ÉCRAN</span>
          </h4>
          <p className="text-[9px] text-gray-400 mt-0.5">
            Importez une capture d’un match : identification auto + statistiques officielles Render + rapport complet en 10 points.
          </p>
        </div>
        {targetLabel && (
          <span className="shrink-0 text-[8px] font-bold px-1.5 py-0.5 rounded bg-[#1d190f] border border-[#3a3019] text-[#e7cb6e]">
            {targetLabel}
          </span>
        )}
      </div>

      {/* Zone d'importation / Glisser-déposer */}
      <div
        onDragOver={(e) => {
          e.preventDefault();
          setIsDragOver(true);
        }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={handleDrop}
        className={`relative rounded-xl border-2 border-dashed transition-colors p-3 ${
          isDragOver
            ? 'border-[#f3cf55] bg-[#d4af37]/10'
            : 'border-[#3a3019] bg-[#0d0d12]/80 hover:border-[#d4af37]/70'
        }`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept="image/png,image/jpeg,image/webp"
          onChange={(e) => void handleFileSelected(e.target.files?.[0])}
          className="hidden"
          disabled={isBusy}
        />

        {!previewUrl ? (
          <div className="space-y-2">
            <button
              type="button"
              disabled={isBusy}
              onClick={() => fileInputRef.current?.click()}
              className="w-full flex flex-col items-center justify-center gap-2 py-3.5 text-center disabled:opacity-50"
            >
              <div className="w-10 h-10 rounded-full bg-[#1f1b10] border border-[#d4af37]/50 flex items-center justify-center">
                <Upload className="w-4 h-4 text-[#f3cf55]" />
              </div>
              <div>
                <div className="text-[11px] font-black text-[#f3cf55]">
                  Importer une capture d’écran de match
                </div>
                <div className="text-[9px] text-gray-400 mt-0.5">
                  PNG, JPEG ou WebP — lecture OCR optimisée + stats officielles Render
                </div>
              </div>
            </button>
            <div className="flex justify-center">
              <button
                type="button"
                onClick={() => {
                  setShowManualForm(true);
                  setTimeout(() => homeInputRef.current?.focus(), 60);
                }}
                className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-[#1d190f] border border-[#3a3019] text-[9px] font-bold text-[#e7cb6e] hover:border-[#d4af37]"
              >
                <Edit3 className="w-3 h-3" />
                <span>Saisie manuelle (si OCR indisponible)</span>
              </button>
            </div>
          </div>
        ) : (
          <div className="flex items-start gap-2.5">
            <img
              src={previewUrl}
              alt="Capture importée"
              className="w-20 h-20 rounded-lg object-cover border border-[#d4af37]/50 bg-black shrink-0"
            />
            <div className="flex-1 min-w-0 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="text-[10px] font-bold text-white truncate">{fileName || 'Capture de match'}</span>
                <button
                  type="button"
                  onClick={handleClear}
                  className="p-1 rounded bg-[#1d190f] border border-[#3a3019] text-gray-300 hover:text-white"
                  title="Supprimer la capture"
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <button
                  type="button"
                  disabled={isBusy}
                  onClick={() => fileInputRef.current?.click()}
                  className="px-2 py-1 rounded-lg bg-[#1d190f] border border-[#3a3019] text-[9px] font-bold text-[#e7cb6e] hover:border-[#d4af37]"
                >
                  Changer d’image
                </button>
                <button
                  type="button"
                  disabled={isBusy || ocrCooldownLeft > 0}
                  onClick={handleRetryOcr}
                  className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#231d0f] border border-[#d4af37]/70 text-[9px] font-bold text-[#f3cf55] hover:bg-[#2d2513] disabled:opacity-50"
                >
                  {ocrCooldownLeft > 0 ? (
                    <>
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>Relancer OCR ({ocrCooldownLeft}s)</span>
                    </>
                  ) : (
                    <>
                      <RefreshCw className={`w-3 h-3 shrink-0 ${step === 'OCR' ? 'animate-spin' : ''}`} />
                      <span>Relancer la lecture OCR</span>
                    </>
                  )}
                </button>
                {homeEdit.trim().length >= 2 && awayEdit.trim().length >= 2 && (
                  <button
                    type="button"
                    disabled={isBusy || cooldownSecondsLeft > 0}
                    onClick={handleManualAnalyze}
                    className="px-2 py-1 rounded-lg bg-gradient-to-r from-[#b89122] via-[#e2c057] to-[#b89122] text-black text-[9px] font-black uppercase disabled:opacity-50"
                  >
                    {cooldownSecondsLeft > 0 ? `Stats (${cooldownSecondsLeft}s)` : 'Analyser ces équipes'}
                  </button>
                )}
              </div>
              {isBusy && (
                <div className="flex items-center gap-1.5 text-[9px] text-[#f3cf55] font-semibold">
                  <RefreshCw className="w-3 h-3 animate-spin shrink-0" />
                  <span>{stepNote || 'Analyse en cours...'}</span>
                </div>
              )}
              {ocrMeta?.model && !isBusy && (
                <div className="text-[8px] text-gray-400">
                  OCR : <span className="text-gray-200 font-semibold">{ocrMeta.model}</span>
                  {ocrMeta.fromCache && <span className="ml-1 text-emerald-300 font-bold">• Cache (0 quota)</span>}
                  {ocrMeta.fallbackUsed && <span className="ml-1 text-amber-300 font-bold">• Modèle secours</span>}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* Progression des 3 étapes conservées */}
      <div className="grid grid-cols-3 gap-1.5 text-[8px] font-bold">
        {[
          { id: 'OCR', label: '1. Lecture OCR' },
          { id: 'FETCH_STATS', label: '2. Stats Render' },
          { id: 'DONE', label: '3. Rapport 10 pts' },
        ].map((s) => {
          const ocrFailedOrSkipped = s.id === 'OCR' && !extracted && (ocrManualFallback || Boolean(ocrErrorCode));
          const isDone =
            (s.id === 'OCR' && Boolean(extracted)) ||
            (s.id === 'FETCH_STATS' && step === 'DONE' && Boolean(result?.success)) ||
            (s.id === 'DONE' && step === 'DONE' && Boolean(result?.success));
          const isCurrent = step === s.id;
          return (
            <div
              key={s.id}
              className={`px-2 py-1 rounded-lg border text-center ${
                ocrFailedOrSkipped
                  ? 'bg-amber-950/50 border-amber-600/50 text-amber-200'
                  : isDone
                    ? 'bg-emerald-950/50 border-emerald-500/40 text-emerald-300'
                    : isCurrent
                      ? 'bg-[#2a210e] border-[#d4af37] text-[#f3cf55]'
                      : 'bg-[#0d0d12] border-[#262632] text-gray-400'
              }`}
            >
              <div>{s.label}</div>
              {ocrFailedOrSkipped && (
                <div className="text-[7px] uppercase tracking-wide text-amber-300 mt-0.5">
                  {ocrErrorCode === 'GEMINI_QUOTA_EXCEEDED' ? 'QUOTA / MANUEL' : 'INDISPONIBLE'}
                </div>
              )}
            </div>
          );
        })}
      </div>

      {/* Champs de vérification / saisie manuelle des équipes (toujours accessibles si OCR indisponible) */}
      {(extracted || previewUrl || showManualForm || ocrManualFallback) && (
        <div className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2.5 space-y-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-[9px] font-black uppercase text-[#f3cf55]">
              {extracted ? 'Équipes identifiées (modifiables)' : 'Saisie manuelle des équipes'}
            </span>
            {extracted ? (
              <span className="text-[8px] font-mono text-gray-300">
                Confiance OCR : <strong className="text-[#f3cf55]">{extracted.extractionConfidencePct}%</strong> • Dom/Ext :{' '}
                <strong>{extracted.homeAwayCertainty}</strong>
              </span>
            ) : (
              <span className="text-[8px] text-amber-300 font-bold">
                OCR {ocrErrorCode === 'GEMINI_QUOTA_EXCEEDED' ? 'en pause quota' : 'non requis / indisponible'}
              </span>
            )}
          </div>
          <div className="grid grid-cols-[1fr_auto_1fr] gap-1.5 items-end">
            <div>
              <label className="block text-[8px] font-bold text-[#e7cb6e] uppercase mb-0.5">Domicile</label>
              <input
                ref={homeInputRef}
                type="text"
                value={homeEdit}
                onChange={(e) => {
                  setHomeEdit(e.target.value);
                  setSelectedHomeId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && homeEdit.trim().length >= 2 && awayEdit.trim().length >= 2 && !isBusy && cooldownSecondsLeft === 0) {
                    handleManualAnalyze();
                  }
                }}
                placeholder="Ex: Arsenal"
                className="w-full px-2 py-1.5 rounded-lg bg-[#121218] border border-[#3a3019] text-[10px] text-white focus:outline-none focus:border-[#d4af37]"
              />
            </div>
            <button
              type="button"
              onClick={handleSwapTeams}
              title="Inverser domicile et extérieur"
              className="p-1.5 rounded-lg bg-[#1d190f] border border-[#3a3019] text-[#f3cf55] hover:border-[#d4af37]"
            >
              <ArrowRightLeft className="w-3.5 h-3.5" />
            </button>
            <div>
              <label className="block text-[8px] font-bold text-[#e7cb6e] uppercase mb-0.5">Extérieur</label>
              <input
                type="text"
                value={awayEdit}
                onChange={(e) => {
                  setAwayEdit(e.target.value);
                  setSelectedAwayId(null);
                }}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' && homeEdit.trim().length >= 2 && awayEdit.trim().length >= 2 && !isBusy && cooldownSecondsLeft === 0) {
                    handleManualAnalyze();
                  }
                }}
                placeholder="Ex: Chelsea"
                className="w-full px-2 py-1.5 rounded-lg bg-[#121218] border border-[#3a3019] text-[10px] text-white focus:outline-none focus:border-[#d4af37]"
              />
            </div>
          </div>

          <button
            type="button"
            disabled={isBusy || cooldownSecondsLeft > 0 || homeEdit.trim().length < 2 || awayEdit.trim().length < 2}
            onClick={handleManualAnalyze}
            className="w-full py-1.5 rounded-lg bg-gradient-to-r from-[#b89122] via-[#e2c057] to-[#b89122] text-black text-[10px] font-black uppercase tracking-wide disabled:opacity-45 flex items-center justify-center gap-1.5"
          >
            {step === 'FETCH_STATS' ? (
              <>
                <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                <span>Récupération des stats Render...</span>
              </>
            ) : cooldownSecondsLeft > 0 ? (
              <span>Patientez {cooldownSecondsLeft}s avant l’analyse</span>
            ) : (
              <>
                <Target className="w-3.5 h-3.5" />
                <span>Analyser via Stats Render → Rapport 10 pts</span>
              </>
            )}
          </button>

          {extracted && (extracted.competition || extracted.matchDate || extracted.matchTime || extracted.visibleScore) && (
            <div className="flex flex-wrap gap-1.5 text-[8px] text-gray-300 pt-1 border-t border-[#1e1e28]">
              {extracted.competition && (
                <span className="px-1.5 py-0.5 rounded bg-[#18150e] border border-[#3a3019] text-[#f5d77f]">
                  {extracted.competition}
                </span>
              )}
              {extracted.matchDate && (
                <span className="px-1.5 py-0.5 rounded bg-[#181820] border border-[#2c2c38]">
                  {extracted.matchDate}
                </span>
              )}
              {extracted.matchTime && (
                <span className="px-1.5 py-0.5 rounded bg-[#181820] border border-[#2c2c38]">
                  {extracted.matchTime}
                </span>
              )}
              {extracted.visibleScore && (
                <span className="px-1.5 py-0.5 rounded bg-[#181820] border border-[#d4af37]/40 text-white font-mono">
                  Score visible : {extracted.visibleScore}
                </span>
              )}
              {extracted.visibleStatus && (
                <span className="px-1.5 py-0.5 rounded bg-[#181820] border border-[#2c2c38]">
                  {extracted.visibleStatus}
                </span>
              )}
            </div>
          )}

          {extracted && extracted.warnings.length > 0 && (
            <div className="text-[8px] text-amber-200 bg-amber-950/40 border border-amber-500/30 rounded p-1.5 space-y-0.5">
              {extracted.warnings.map((w, idx) => (
                <div key={idx}>• {w}</div>
              ))}
            </div>
          )}
        </div>
      )}

      {errorMsg && (
        <div
          className={`p-2.5 rounded-lg border text-[10px] space-y-1.5 ${
            ocrErrorCode === 'GEMINI_QUOTA_EXCEEDED'
              ? 'bg-amber-950/60 border-amber-500/50 text-amber-100'
              : 'bg-red-950/60 border-red-500/40 text-red-200'
          }`}
        >
          <div className="flex items-start gap-1.5">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <div className="font-black uppercase text-[9px]">
                {ocrErrorCode === 'GEMINI_QUOTA_EXCEEDED'
                  ? `Quota OCR temporairement atteint${ocrQuotaKind === 'QUOTA_DAILY_OR_BILLING' ? ' (journalier / facturation)' : ''}`
                  : ocrErrorCode === 'GEMINI_API_KEY_MISSING'
                    ? 'Lecture OCR automatique indisponible'
                    : 'Alerte lecture / analyse'}
              </div>
              <div className="leading-snug">{errorMsg}</div>
            </div>
          </div>
          {previewUrl && ocrErrorCode && (
            <div className="flex flex-wrap gap-1.5 pl-5">
              <button
                type="button"
                disabled={isBusy || ocrCooldownLeft > 0}
                onClick={handleRetryOcr}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-[#1d190f] border border-[#d4af37]/70 text-[#f3cf55] text-[9px] font-bold disabled:opacity-50"
              >
                <RefreshCw className="w-3 h-3" />
                <span>{ocrCooldownLeft > 0 ? `Relancer OCR dans ${ocrCooldownLeft}s` : 'Relancer la lecture OCR'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setShowManualForm(true);
                  setTimeout(() => homeInputRef.current?.focus(), 60);
                }}
                className="inline-flex items-center gap-1 px-2 py-1 rounded bg-black/50 border border-[#3a3019] text-gray-200 text-[9px] font-bold"
              >
                <Edit3 className="w-3 h-3" />
                <span>Saisir les équipes</span>
              </button>
            </div>
          )}
        </div>
      )}

      {/* Désambiguïsation officielle si plusieurs clubs correspondent */}
      {ambiguousState && (
        <div className="p-2.5 rounded-lg bg-[#1d180e] border border-[#d4af37]/50 space-y-2 text-[10px]">
          <div className="text-[#f3cf55] font-bold flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{ambiguousState.message}</span>
          </div>
          {ambiguousState.homeCandidates.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9px] uppercase font-bold text-gray-300">Choisir domicile :</div>
              <div className="flex flex-wrap gap-1.5">
                {ambiguousState.homeCandidates.map((t) => (
                  <button
                    key={`sc-h-${t.id}`}
                    type="button"
                    onClick={() => {
                      setHomeEdit(t.name);
                      setSelectedHomeId(t.id);
                      const nextAwayId =
                        selectedAwayId ||
                        (ambiguousState.awayCandidates.length === 1 ? ambiguousState.awayCandidates[0].id : null);
                      const nextAwayName =
                        selectedAwayId
                          ? awayEdit
                          : ambiguousState.awayCandidates.length === 1
                            ? ambiguousState.awayCandidates[0].name
                            : awayEdit;
                      if (nextAwayId) {
                        setAwayEdit(nextAwayName);
                        setSelectedAwayId(nextAwayId);
                        void fetchOfficialMatchup({
                          home: t.name,
                          away: nextAwayName,
                          homeId: t.id,
                          awayId: nextAwayId,
                        });
                      }
                    }}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                      selectedHomeId === t.id
                        ? 'bg-[#d4af37] text-black border-[#f3cf55]'
                        : 'bg-[#0d0d12] text-gray-100 border-[#3a3019] hover:border-[#d4af37]'
                    }`}
                  >
                    <TeamCrest team={t} size="sm" />
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
          {ambiguousState.awayCandidates.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9px] uppercase font-bold text-gray-300">Choisir extérieur :</div>
              <div className="flex flex-wrap gap-1.5">
                {ambiguousState.awayCandidates.map((t) => (
                  <button
                    key={`sc-a-${t.id}`}
                    type="button"
                    onClick={() => {
                      setAwayEdit(t.name);
                      setSelectedAwayId(t.id);
                      const nextHomeId =
                        selectedHomeId ||
                        (ambiguousState.homeCandidates.length === 1 ? ambiguousState.homeCandidates[0].id : null);
                      const nextHomeName =
                        selectedHomeId
                          ? homeEdit
                          : ambiguousState.homeCandidates.length === 1
                            ? ambiguousState.homeCandidates[0].name
                            : homeEdit;
                      if (nextHomeId) {
                        setHomeEdit(nextHomeName);
                        setSelectedHomeId(nextHomeId);
                        void fetchOfficialMatchup({
                          home: nextHomeName,
                          away: t.name,
                          homeId: nextHomeId,
                          awayId: t.id,
                        });
                      }
                    }}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-semibold ${
                      selectedAwayId === t.id
                        ? 'bg-[#d4af37] text-black border-[#f3cf55]'
                        : 'bg-[#0d0d12] text-gray-100 border-[#3a3019] hover:border-[#d4af37]'
                    }`}
                  >
                    <TeamCrest team={t} size="sm" />
                    <span>{t.name}</span>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      )}

      {/* RAPPORT COMPLET EN 10 POINTS */}
      {result && result.success && homeTeam && awayTeam && analysis && verdict && (
        <div className="space-y-2.5 pt-2 border-t border-[#d4af37]/30">
          {/* 1. MATCH IDENTIFIÉ */}
          <div className="bg-[#0d0d12] border border-[#d4af37]/40 rounded-lg p-2.5 space-y-1.5">
            <div className="text-[8px] font-black uppercase text-[#e7cb6e] tracking-wider">
              1. Match identifié officiellement
            </div>
            <div className="flex items-center justify-between gap-2">
              <div className="flex items-center gap-2 min-w-0 flex-1">
                <TeamCrest team={homeTeam} />
                <div className="min-w-0">
                  <div className="text-[11px] font-black text-white truncate">{homeTeam.name}</div>
                  <div className="text-[8px] text-[#e7cb6e] font-semibold">DOMICILE</div>
                </div>
              </div>
              <span className="text-[10px] font-black text-[#d4af37] px-1 shrink-0">VS</span>
              <div className="flex items-center gap-2 min-w-0 flex-1 justify-end text-right">
                <div className="min-w-0">
                  <div className="text-[11px] font-black text-white truncate">{awayTeam.name}</div>
                  <div className="text-[8px] text-[#e7cb6e] font-semibold">EXTÉRIEUR</div>
                </div>
                <TeamCrest team={awayTeam} />
              </div>
            </div>
            <div className="flex flex-wrap items-center justify-between gap-1 text-[8px] text-gray-400 pt-1 border-t border-[#1e1e28]">
              <span>
                Compétition : <strong className="text-gray-200">{extracted?.competition || homeTeam.competitionName || awayTeam.competitionName || 'N/D'}</strong>
              </span>
              <span>Source : {result.provider || 'football-data.org V4'}</span>
            </div>
          </div>

          {result.staleWarning && (
            <div className="p-2 rounded-lg bg-amber-950/60 border border-amber-500/40 text-[9px] text-amber-200">
              {result.staleWarning}
            </div>
          )}

          {result.reliability?.warning ? (
            <div className="p-2 rounded-lg bg-amber-950/50 border border-amber-500/40 text-[9px] text-amber-200 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <span>{result.reliability.warning}</span>
            </div>
          ) : (
            <div className="p-1.5 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-[9px] text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span>
                Historique vérifié : {result.reliability?.homeMatchesCount ?? homeForm?.matchesCount ?? 0} matchs ({homeTeam.shortName}) et{' '}
                {result.reliability?.awayMatchesCount ?? awayForm?.matchesCount ?? 0} matchs ({awayTeam.shortName}).
              </span>
            </div>
          )}

          {/* 9. MEILLEUR PRONOSTIC MIS EN AVANT */}
          <div className="bg-gradient-to-r from-[#241c0a] via-[#17130a] to-[#241c0a] border border-[#d4af37] rounded-lg p-2.5 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <span className="text-[9px] font-black uppercase text-[#f3cf55] flex items-center gap-1">
                <Target className="w-3.5 h-3.5" />
                <span>Meilleur pronostic ({verdict.bestMarket})</span>
              </span>
              <span
                className={`text-[8px] font-black px-1.5 py-0.5 rounded border ${
                  verdict.confidenceLabel === 'ÉLEVÉE'
                    ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                    : verdict.confidenceLabel === 'MODÉRÉE'
                      ? 'bg-[#d4af37]/20 text-[#f3cf55] border-[#d4af37]/50'
                      : 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                }`}
              >
                CONFIANCE {verdict.confidenceLabel}
              </span>
            </div>
            <div className="flex items-baseline justify-between gap-2">
              <div className="text-xs font-black text-white">{verdict.bestSelection}</div>
              {verdict.bestProbabilityPct !== null && (
                <div className="text-sm font-black font-mono text-[#f3cf55]">
                  {verdict.bestProbabilityPct.toFixed(1)}%
                </div>
              )}
            </div>
            {analysis.confidence && (
              <div className="pt-1 border-t border-[#3a3019] space-y-1 text-[8px]">
                <div className="flex flex-wrap items-center justify-between gap-1 text-gray-300">
                  <span>
                    Indice qualité données : <strong className="text-[#f3cf55]">{analysis.confidence.percentage}/100</strong>
                    {typeof analysis.confidence.forecastPercentage === 'number' && (
                      <> • Confiance modèle : <strong className="text-white">{analysis.confidence.forecastPercentage}/100</strong></>
                    )}
                  </span>
                  <span className="text-amber-200/90 font-semibold">Jamais une probabilité de victoire</span>
                </div>
                {Array.isArray(analysis.confidence.pillars) && analysis.confidence.pillars.length > 0 && (
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-1">
                    {analysis.confidence.pillars.map((p) => (
                      <div key={p.key} className="bg-[#0d0d12]/80 border border-[#2b2719] rounded px-1.5 py-0.5">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-gray-300 truncate">{p.label}</span>
                          <span
                            className={`font-black ${
                              p.status === 'OK'
                                ? 'text-emerald-300'
                                : p.status === 'PARTIEL'
                                  ? 'text-amber-200'
                                  : 'text-red-300'
                            }`}
                          >
                            {p.status}
                          </span>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          {!analysis.insufficientData && (
            <>
              {/* 2. FORME RÉCENTE & BUTS MARQUÉS / ENCAISSÉS */}
              {homeForm && awayForm && (
                <div className="space-y-1.5">
                  <div className="text-[9px] font-black uppercase text-[#f3cf55] tracking-wider">
                    2. Derniers matchs (5 à 10) & Buts marqués / encaissés
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {[
                      { label: homeTeam.shortName || homeTeam.name, form: homeForm, winList: result.recentWindow?.homeMatches },
                      { label: awayTeam.shortName || awayTeam.name, form: awayForm, winList: result.recentWindow?.awayMatches },
                    ].map(({ label, form, winList }, sideIdx) => (
                      <div key={`${label}-${sideIdx}`} className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2 space-y-1">
                        <div className="flex items-center justify-between gap-1">
                          <span className="text-[10px] font-black text-[#f3cf55] truncate">{label}</span>
                          <span className="text-[8px] text-gray-400 shrink-0">
                            {winList?.length || form.matchesCount} matchs officiels
                          </span>
                        </div>
                        <div className="flex items-center gap-1 flex-wrap">
                          {(form.formResults || []).map((c, idx) => (
                            <FormBadge key={idx} char={c} />
                          ))}
                        </div>
                        <div className="text-[9px] text-gray-300 grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5">
                          <span>BP moy : <strong className="text-emerald-300">{form.avgGoalsFor}</strong></span>
                          <span>BC moy : <strong className="text-amber-200">{form.avgGoalsAgainst}</strong></span>
                          <span>Dom : <strong className="text-white">{form.homeWinRatePct !== null ? `${form.homeWinRatePct}%` : 'n/d'}</strong></span>
                          <span>Ext : <strong className="text-white">{form.awayWinRatePct !== null ? `${form.awayWinRatePct}%` : 'n/d'}</strong></span>
                        </div>
                        {winList && winList.length > 0 ? (
                          <ul className="pt-1 border-t border-[#1e1e28] space-y-0.5 text-[8px] text-gray-400 font-mono">
                            {winList.slice(0, 6).map((m, i) => (
                              <li key={`${m.id ?? i}-${i}`} className="flex items-center justify-between gap-1">
                                <span className="truncate">
                                  {formatShortDate(m.utcDate)} • {m.homeTeamName} - {m.awayTeamName}
                                </span>
                                <strong className="text-white shrink-0">
                                  {m.homeGoals}-{m.awayGoals}
                                </strong>
                              </li>
                            ))}
                          </ul>
                        ) : form.recentResults && form.recentResults.length > 0 ? (
                          <ul className="pt-1 border-t border-[#1e1e28] space-y-0.5 text-[8px] text-gray-400">
                            {form.recentResults.slice(0, 5).map((line, i) => (
                              <li key={i} className="truncate">{line}</li>
                            ))}
                          </ul>
                        ) : null}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* 3. CONFRONTATIONS DIRECTES (H2H) */}
              <div className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2 space-y-1">
                <div className="flex items-center justify-between">
                  <span className="text-[9px] font-black uppercase text-[#f3cf55]">3. Confrontations directes (H2H)</span>
                  <span className={`text-[8px] font-bold ${result.headToHead?.available ? 'text-emerald-300' : 'text-amber-300'}`}>
                    {result.headToHead?.available ? `${result.headToHead.matchesCount} MATCH(S)` : 'INDISPONIBLE'}
                  </span>
                </div>
                {result.headToHead?.available ? (
                  <div className="space-y-1 text-[9px]">
                    <div className="grid grid-cols-3 gap-1 text-center font-mono">
                      <div className="bg-[#181820] py-1 rounded">
                        <div className="text-[7px] text-gray-400">{homeTeam.tla || 'DOM'}</div>
                        <strong className="text-[#f3cf55]">{result.headToHead.homeWins} V</strong>
                      </div>
                      <div className="bg-[#181820] py-1 rounded">
                        <div className="text-[7px] text-gray-400">NULS</div>
                        <strong className="text-white">{result.headToHead.draws} N</strong>
                      </div>
                      <div className="bg-[#181820] py-1 rounded">
                        <div className="text-[7px] text-gray-400">{awayTeam.tla || 'EXT'}</div>
                        <strong className="text-[#f3cf55]">{result.headToHead.awayWins} V</strong>
                      </div>
                    </div>
                    <div className="space-y-0.5 text-[8px] text-gray-300 font-mono">
                      {result.headToHead.matches.slice(0, 5).map((m, idx) => (
                        <div key={`${m.id ?? idx}`} className="flex justify-between gap-1">
                          <span className="truncate">
                            {formatShortDate(m.utcDate)} • {m.homeTeamName} vs {m.awayTeamName}
                          </span>
                          <strong className="text-[#f3cf55] shrink-0">
                            {m.homeGoals}-{m.awayGoals}
                          </strong>
                        </div>
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="text-[8px] text-gray-400">
                    {result.headToHead?.sourceNote ||
                      'Aucune confrontation directe récente disponible dans cette réponse serveur (jamais inventée).'}
                  </div>
                )}
              </div>

              {/* 4. 1 / N / 2 & DOUBLE CHANCE */}
              {(analysis.probabilities || analysis.doubleChance) && (
                <div className="space-y-1.5">
                  <div className="text-[9px] font-black uppercase text-[#f3cf55] tracking-wider">
                    4. Probabilités 1 / N / 2 & Double Chance
                  </div>
                  {analysis.probabilities && (
                    <div className="grid grid-cols-3 gap-1.5">
                      <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-center">
                        <div className="text-[8px] text-gray-400 font-bold">1 ({homeTeam.tla || 'DOM'})</div>
                        <div className="text-xs font-black text-[#f3cf55] font-mono">{analysis.probabilities.homeWin}</div>
                      </div>
                      <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-center">
                        <div className="text-[8px] text-gray-400 font-bold">N (NUL)</div>
                        <div className="text-xs font-black text-white font-mono">{analysis.probabilities.draw}</div>
                      </div>
                      <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-center">
                        <div className="text-[8px] text-gray-400 font-bold">2 ({awayTeam.tla || 'EXT'})</div>
                        <div className="text-xs font-black text-[#f3cf55] font-mono">{analysis.probabilities.awayWin}</div>
                      </div>
                    </div>
                  )}
                  {analysis.doubleChance && (
                    <div className="grid grid-cols-3 gap-1.5">
                      {[
                        { code: '1X', pct: analysis.doubleChance.choice1X.estimatedProbability },
                        { code: 'X2', pct: analysis.doubleChance.choiceX2.estimatedProbability },
                        { code: '12', pct: analysis.doubleChance.choice12.estimatedProbability },
                      ].map((dc) => (
                        <div key={dc.code} className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-1.5 text-center">
                          <div className="text-[8px] text-gray-400 font-bold">{dc.code}</div>
                          <div className="text-[11px] font-black text-emerald-300 font-mono">{dc.pct}</div>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              )}

              {/* 5. OVER/UNDER 0.5 → 4.5 & BTTS */}
              {analysis.goalsEstimation && (() => {
                const ge = analysis.goalsEstimation;
                const rows = [
                  { line: '0.5', over: ge.over0_5, under: ge.under0_5 },
                  { line: '1.5', over: ge.over1_5, under: ge.under1_5 },
                  { line: '2.5', over: ge.over2_5, under: ge.under2_5 },
                  { line: '3.5', over: ge.over3_5, under: ge.under3_5 },
                  { line: '4.5', over: ge.over4_5, under: ge.under4_5 },
                ].filter((r) => r.over || r.under);
                const bYes = typeof ge.bttsYesPct === 'number' ? ge.bttsYesPct : parsePct(ge.bttsYes || ge.bothTeamsScore);
                const bNo = typeof ge.bttsNoPct === 'number' ? ge.bttsNoPct : (bYes !== null ? Number((100 - bYes).toFixed(1)) : null);
                return (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
                      <span className="font-black uppercase text-[#f3cf55]">5. Plus / Moins de buts (0.5 → 4.5) & BTTS</span>
                      <span className="text-gray-300 font-mono">
                        Total att. : <strong className="text-[#f5d77f]">{ge.expectedTotalGoals ?? 'N/D'}</strong>
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-center text-[9px]">
                      <div className="bg-[#181820] py-1 rounded text-gray-300 font-semibold">Ligne</div>
                      <div className="bg-[#181820] py-1 rounded text-emerald-300 font-semibold">Plus de</div>
                      <div className="bg-[#181820] py-1 rounded text-amber-300 font-semibold">Moins de</div>
                      {rows.map((r) => {
                        const ov = parsePct(r.over);
                        const un = parsePct(r.under) ?? (ov !== null ? Number((100 - ov).toFixed(1)) : null);
                        return (
                          <React.Fragment key={r.line}>
                            <div className="bg-[#0d0d12] py-0.5 rounded text-gray-200 font-mono">{r.line}</div>
                            <div className="bg-[#0d0d12] py-0.5 rounded text-[#f3cf55] font-mono font-bold">{ov !== null ? `${ov.toFixed(1)}%` : 'N/D'}</div>
                            <div className="bg-[#0d0d12] py-0.5 rounded text-amber-200 font-mono">{un !== null ? `${un.toFixed(1)}%` : 'N/D'}</div>
                          </React.Fragment>
                        );
                      })}
                    </div>
                    <div className="grid grid-cols-2 gap-1.5">
                      <div className="bg-[#0d0d12] border border-emerald-700/40 rounded-lg p-1.5 text-center">
                        <div className="text-[8px] text-emerald-300 font-bold">BTTS OUI</div>
                        <div className="text-[11px] font-black text-white font-mono">{bYes !== null ? `${bYes.toFixed(1)}%` : ge.bttsYes}</div>
                      </div>
                      <div className="bg-[#0d0d12] border border-amber-700/40 rounded-lg p-1.5 text-center">
                        <div className="text-[8px] text-amber-300 font-bold">BTTS NON</div>
                        <div className="text-[11px] font-black text-white font-mono">{bNo !== null ? `${bNo.toFixed(1)}%` : ge.bttsNo}</div>
                      </div>
                    </div>
                  </div>
                );
              })()}

              {/* 6. HANDICAP ASIATIQUE & EUROPÉEN */}
              <div className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2 space-y-1.5">
                <div className="flex items-center justify-between gap-2">
                  <span className="text-[9px] font-black uppercase text-[#f3cf55]">6. Handicap Asiatique & Européen</span>
                  {handicap?.available && handicap.asian && (
                    <div className="flex gap-1">
                      <button
                        type="button"
                        onClick={() => setHandicapSide('home')}
                        className={`px-1.5 py-0.5 rounded text-[8px] font-bold border ${
                          handicapSide === 'home'
                            ? 'bg-[#d4af37] text-black border-[#f3cf55]'
                            : 'bg-[#181820] text-gray-300 border-[#2f2716]'
                        }`}
                      >
                        {homeTeam.tla || 'DOM'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setHandicapSide('away')}
                        className={`px-1.5 py-0.5 rounded text-[8px] font-bold border ${
                          handicapSide === 'away'
                            ? 'bg-[#d4af37] text-black border-[#f3cf55]'
                            : 'bg-[#181820] text-gray-300 border-[#2f2716]'
                        }`}
                      >
                        {awayTeam.tla || 'EXT'}
                      </button>
                    </div>
                  )}
                </div>

                {handicap?.available && handicap.asian ? (
                  <div className="space-y-1.5">
                    {(() => {
                      const lines = handicapSide === 'home' ? handicap.asian.home : handicap.asian.away;
                      const visible = showFullHandicap ? lines : lines.filter((l) => [0, -0.5, 0.5, -1, 1, -1.5, 1.5].includes(l.line));
                      return (
                        <div className="overflow-x-auto">
                          <table className="w-full text-[8px] font-mono text-center">
                            <thead className="text-gray-400">
                              <tr>
                                <th className="text-left py-0.5">Asiatique</th>
                                <th>Gain</th>
                                <th>½ Gain</th>
                                <th>Remb.</th>
                                <th>½ Perte</th>
                                <th>Perte</th>
                              </tr>
                            </thead>
                            <tbody className="divide-y divide-[#1e1e28]">
                              {visible.map((l) => (
                                <tr key={`${handicapSide}-${l.line}`}>
                                  <td className="text-left py-0.5 font-bold text-[#f3cf55]">{l.label}</td>
                                  <td className="text-emerald-300">{l.winPct.toFixed(1)}%</td>
                                  <td className="text-emerald-200">{l.halfWinPct.toFixed(1)}%</td>
                                  <td className="text-gray-300">{l.pushPct.toFixed(1)}%</td>
                                  <td className="text-amber-200">{l.halfLossPct.toFixed(1)}%</td>
                                  <td className="text-red-300">{l.lossPct.toFixed(1)}%</td>
                                </tr>
                              ))}
                            </tbody>
                          </table>
                        </div>
                      );
                    })()}
                    <button
                      type="button"
                      onClick={() => setShowFullHandicap((prev) => !prev)}
                      className="text-[8px] font-bold text-[#e7cb6e] flex items-center gap-0.5"
                    >
                      {showFullHandicap ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
                      <span>{showFullHandicap ? 'Réduire les lignes asiatiques' : 'Afficher les 15 lignes asiatiques (0 à ±2)'}</span>
                    </button>

                    {handicap.european && handicap.european.length > 0 && (
                      <div className="pt-1 border-t border-[#1e1e28] grid grid-cols-2 sm:grid-cols-4 gap-1 text-[8px] font-mono text-center">
                        {handicap.european.map((eh) => (
                          <div key={eh.line} className="bg-[#181820] rounded p-1 border border-[#2b2719]">
                            <div className="font-bold text-[#f3cf55]">{eh.displayLabel || eh.label}</div>
                            <div className="text-gray-300 mt-0.5">
                              1:{eh.homePct.toFixed(0)}% • N:{eh.drawPct.toFixed(0)}% • 2:{eh.awayPct.toFixed(0)}%
                            </div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="text-[8px] text-gray-400">
                    Module handicap détaillé non fourni par cette réponse serveur.
                  </div>
                )}
              </div>

              {/* 7. SCORES EXACTS & 1ÈRE MI-TEMPS */}
              {(() => {
                const topScoresList =
                  analysis.exactScoresTop10 && analysis.exactScoresTop10.length > 0
                    ? analysis.exactScoresTop10
                    : analysis.exactScoresTop5 && analysis.exactScoresTop5.length > 0
                      ? analysis.exactScoresTop5
                      : analysis.exactScoresEstimated || [];
                return (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="text-[9px] font-black uppercase text-[#f3cf55]">7. Scores exacts & 1ère Mi-Temps</span>
                      {topScoresList.length > 5 && (
                        <button
                          type="button"
                          onClick={() => setShowAllExactScores((v) => !v)}
                          className="text-[8px] font-bold text-[#e7cb6e]"
                        >
                          {showAllExactScores ? 'Top 5' : `Top ${Math.min(10, topScoresList.length)}`}
                        </button>
                      )}
                    </div>

                    {topScoresList.length > 0 && (
                      <div className="grid grid-cols-5 gap-1">
                        {topScoresList.slice(0, showAllExactScores ? 10 : 5).map((s, idx) => (
                          <div key={s.score} className="bg-[#18150e] border border-[#d4af37]/35 rounded-lg p-1.5 text-center">
                            <div className="text-[7px] text-[#e7cb6e]">#{idx + 1}</div>
                            <div className="text-[11px] font-black text-white font-mono">{s.score}</div>
                            <div className="text-[8px] text-[#f3cf55] font-mono">{s.probability}</div>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                );
              })()}

              <div className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2 space-y-1 text-[9px]">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-gray-200">1ère Mi-Temps (score.halfTime officiel)</span>
                    <span className={`text-[8px] font-bold ${analysis.halfTimePrediction?.available ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {analysis.halfTimePrediction?.available ? 'DISPONIBLE' : 'INDISPONIBLE'}
                    </span>
                  </div>
                  {analysis.halfTimePrediction?.available && analysis.halfTimePrediction.probabilities ? (
                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-1 text-center font-mono text-[8px]">
                      <div className="bg-[#181820] py-1 rounded">1HT <strong className="block text-[#f3cf55]">{analysis.halfTimePrediction.probabilities.home}</strong></div>
                      <div className="bg-[#181820] py-1 rounded">NHT <strong className="block text-white">{analysis.halfTimePrediction.probabilities.draw}</strong></div>
                      <div className="bg-[#181820] py-1 rounded">2HT <strong className="block text-[#f3cf55]">{analysis.halfTimePrediction.probabilities.away}</strong></div>
                      <div className="bg-[#181820] py-1 rounded">+0.5 <strong className="block text-emerald-300">{analysis.halfTimePrediction.probabilities.over0_5}</strong></div>
                      <div className="bg-[#181820] py-1 rounded">BTTS+ <strong className="block text-emerald-300">{analysis.halfTimePrediction.probabilities.bttsYes}</strong></div>
                      <div className="bg-[#181820] py-1 rounded">BTTS- <strong className="block text-amber-300">{analysis.halfTimePrediction.probabilities.bttsNo}</strong></div>
                    </div>
                  ) : (
                    <div className="text-[8px] text-gray-400">
                      {analysis.halfTimePrediction?.sourceNote ||
                        'Scores officiels de 1ère mi-temps indisponibles (jamais déduits du score final).'}
                    </div>
                  )}
                </div>
            </>
          )}

          {/* 8. CORNERS (UNIQUEMENT SI DONNÉES RÉELLES DISPONIBLES) */}
          <div className="space-y-1">
            <div className="text-[9px] font-black uppercase text-[#f3cf55]">8. Corners</div>
            {analysis.cornersData?.available ? (
              <CornersPoissonCard
                matchId={`screenshot_${homeTeam.id}_${awayTeam.id}`}
                matchName={`${homeTeam.name} vs ${awayTeam.name}`}
                cornersData={analysis.cornersData}
              />
            ) : (
              <div className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2 text-[8px] text-gray-400 flex items-center justify-between">
                <span>Aucune donnée réelle de corners disponible (jamais inventée).</span>
                <span className="text-amber-300 font-bold shrink-0">INDISPONIBLE</span>
              </div>
            )}
          </div>

          {/* 9. RISQUES */}
          <div className="bg-[#16120c] border border-amber-500/35 rounded-lg p-2 space-y-1">
            <div className="text-[9px] font-black uppercase text-amber-300">9. Risques identifiés</div>
            <ul className="space-y-0.5 text-[8.5px] text-amber-100/90">
              {verdict.risks.map((risk, idx) => (
                <li key={idx}>• {risk}</li>
              ))}
            </ul>
          </div>

          {/* 10. CONCLUSION & DONNÉES INDISPONIBLES */}
          <div className="bg-[#0d0d12] border border-[#d4af37]/40 rounded-lg p-2.5 space-y-1.5">
            <div className="text-[9px] font-black uppercase text-[#f3cf55]">10. Conclusion & Transparence</div>
            <p className="text-[9.5px] text-gray-100 leading-relaxed">{verdict.conclusion}</p>
            <div className="pt-1 border-t border-[#1e1e28] text-[8px] text-gray-400 space-y-0.5">
              <div className="font-bold text-gray-300">Données non disponibles pour ce match :</div>
              {verdict.unavailableData.map((u, idx) => (
                <div key={idx}>— {u}</div>
              ))}
            </div>
            <div className="pt-1 flex items-start gap-1.5 text-[8px] text-[#e7cb6e]">
              <ShieldCheck className="w-3 h-3 shrink-0 mt-0.5" />
              <span>
                {result.disclaimer ||
                  'Estimations statistiques basées uniquement sur des matchs officiels vérifiés, jamais des garanties. LA CONFIANCE RESTE.'}
              </span>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
