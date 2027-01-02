/**
 * Module « RENSEIGNEMENTS ÉQUIPES » — DRABO73 VIP PRONOS V4.0.7
 *
 * Règles strictes de fiabilité & transparence :
 * - Aucune statistique inventée.
 * - Une donnée manquante reste STRICTEMENT `null` (jamais transformée en 0).
 * - Chaque donnée affiche sa provenance (`AUTO`, `MANUEL`, ou `UNAVAILABLE`), sa source et sa date.
 * - Les saisies manuelles sont réservées à l'administrateur authentifié (`requireOwner`).
 * - Toutes les estimations (1/N/2, Over/Under, BTTS, Scores exacts) sont calculées par
 *   modèle Poisson + correction Dixon-Coles et ne constituent jamais une garantie.
 */

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

export type IntelSourceKind = 'AUTO' | 'MANUAL' | 'UNAVAILABLE';
export type IntelRiskLevel = 'FAIBLE' | 'MODÉRÉ' | 'ÉLEVÉ' | 'TRÈS ÉLEVÉ';
export type IntelVerdict = 'JOUABLE' | 'PRUDENT' | 'TRÈS PRUDENT' | 'PASSER';

export interface IntelMatchItem {
  id: string;
  dateUtc: string | null;
  competition: string | null;
  opponentName: string;
  venue: 'HOME' | 'AWAY' | 'NEUTRAL';
  teamGoals: number;
  opponentGoals: number;
  result: 'V' | 'N' | 'D';
  sourceKind: 'AUTO' | 'MANUAL';
  sourceLabel: string;
}

export interface IntelH2HItem {
  id: string;
  dateUtc: string | null;
  competition: string | null;
  homeTeamName: string;
  awayTeamName: string;
  homeGoals: number;
  awayGoals: number;
  sourceKind: 'AUTO' | 'MANUAL';
  sourceLabel: string;
}

export interface IntelStandingSnapshot {
  position: number | null;
  points: number | null;
  playedGames: number | null;
  won: number | null;
  draw: number | null;
  lost: number | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
  goalDifference: number | null;
  form: string | null;
  competitionCode: string | null;
  competitionName: string | null;
  sourceKind: IntelSourceKind;
  sourceLabel: string;
  updatedAtUtc: string | null;
}

export interface IntelSplitStats {
  played: number;
  wins: number | null;
  draws: number | null;
  losses: number | null;
  goalsFor: number | null;
  goalsAgainst: number | null;
  avgGoalsFor: number | null;
  avgGoalsAgainst: number | null;
  cleanSheets: number | null;
  failedToScore: number | null;
  bttsPct: number | null;
  over25Pct: number | null;
  winRatePct: number | null;
  pointsPerGame: number | null;
}

export interface ManualTeamOverrideRecord {
  key: string;
  teamId: number | null;
  teamName: string;
  competitionCode: string | null;
  competitionName: string | null;
  standing?: {
    position?: number | null;
    points?: number | null;
    playedGames?: number | null;
    won?: number | null;
    draw?: number | null;
    lost?: number | null;
    goalsFor?: number | null;
    goalsAgainst?: number | null;
    goalDifference?: number | null;
    form?: string | null;
  } | null;
  manualStats?: {
    avgGoalsFor?: number | null;
    avgGoalsAgainst?: number | null;
    homeAvgGoalsFor?: number | null;
    homeAvgGoalsAgainst?: number | null;
    awayAvgGoalsFor?: number | null;
    awayAvgGoalsAgainst?: number | null;
    bttsPct?: number | null;
    over25Pct?: number | null;
    cleanSheets?: number | null;
  } | null;
  recentMatches?: Array<{
    dateUtc?: string | null;
    competition?: string | null;
    opponentName: string;
    venue: 'HOME' | 'AWAY' | 'NEUTRAL';
    teamGoals: number;
    opponentGoals: number;
  }>;
  notes?: string | null;
  injuriesSummary?: string | null;
  sourceReference?: string | null;
  updatedBy: string;
  updatedAtUtc: string;
}

export interface ManualH2HOverrideRecord {
  pairKey: string;
  teamAName: string;
  teamBName: string;
  teamAId: number | null;
  teamBId: number | null;
  matches: Array<{
    dateUtc?: string | null;
    competition?: string | null;
    homeTeamName: string;
    awayTeamName: string;
    homeGoals: number;
    awayGoals: number;
  }>;
  sourceReference?: string | null;
  updatedBy: string;
  updatedAtUtc: string;
}

interface ManualIntelStore {
  version: number;
  teams: Record<string, ManualTeamOverrideRecord>;
  h2h: Record<string, ManualH2HOverrideRecord>;
}

export interface TeamIntelProfile {
  key: string;
  teamId: number | null;
  teamName: string;
  shortName: string | null;
  crestUrl: string | null;
  competitionCode: string | null;
  competitionName: string | null;
  dataAvailability: 'COMPLET' | 'PARTIEL' | 'INDISPONIBLE';
  hasAutoData: boolean;
  hasManualData: boolean;
  sourcesSummary: Array<{
    section: string;
    sourceKind: IntelSourceKind;
    sourceLabel: string;
    updatedAtUtc: string | null;
  }>;
  standing: IntelStandingSnapshot;
  recentMatches: IntelMatchItem[];
  overallStats: IntelSplitStats | null;
  homeStats: IntelSplitStats | null;
  awayStats: IntelSplitStats | null;
  offensiveMetrics: {
    avgGoalsFor: number | null;
    scoringFrequencyPct: number | null;
    over15ForPct: number | null;
    goalsStdDev: number | null;
    strengthIndex: number | null;
    sourceKind: IntelSourceKind;
  };
  defensiveMetrics: {
    avgGoalsAgainst: number | null;
    cleanSheetPct: number | null;
    conceding2PlusPct: number | null;
    goalsAgainstStdDev: number | null;
    strengthIndex: number | null;
    sourceKind: IntelSourceKind;
  };
  formTrend: {
    letters: string[];
    weightedScorePct: number | null;
    sampleSize: number;
    sourceKind: IntelSourceKind;
  };
  regularityScorePct: number | null;
  manualOverride: ManualTeamOverrideRecord | null;
  updatedAtUtc: string;
}

export interface TeamIntelComparisonResult {
  available: boolean;
  insufficientData: boolean;
  reason: string | null;
  generatedAtUtc: string;
  competitionCode: string | null;
  competitionName: string | null;
  homeTeam: TeamIntelProfile;
  awayTeam: TeamIntelProfile;
  h2h: {
    totalMatches: number;
    homeWins: number;
    draws: number;
    awayWins: number;
    avgTotalGoals: number | null;
    bttsPct: number | null;
    over25Pct: number | null;
    sourceKind: IntelSourceKind;
    matches: IntelH2HItem[];
  };
  comparison: {
    homeAttackRating: number | null;
    awayAttackRating: number | null;
    homeDefenseRating: number | null;
    awayDefenseRating: number | null;
    homeFormPct: number | null;
    awayFormPct: number | null;
    homeRegularityPct: number | null;
    awayRegularityPct: number | null;
    homeAdvantageFactor: number | null;
    homeAdvantageNote: string;
  };
  predictions: {
    available: boolean;
    modelMethod: string;
    expectedGoals: { home: number; away: number; total: number } | null;
    probabilities1N2: {
      homeWinPct: number;
      drawPct: number;
      awayWinPct: number;
      checkSumPct: number;
    } | null;
    doubleChance: {
      dc1XPct: number;
      dcX2Pct: number;
      dc12Pct: number;
      bestChoice: '1X' | 'X2' | '12';
      bestPct: number;
    } | null;
    overUnderLines: Array<{
      line: number;
      overPct: number;
      underPct: number;
      checkSumPct: number;
    }>;
    btts: {
      yesPct: number;
      noPct: number;
      checkSumPct: number;
    } | null;
    exactScores: Array<{
      score: string;
      homeGoals: number;
      awayGoals: number;
      probabilityPct: number;
    }>;
    recommendedPick: string | null;
    recommendedPickPct: number | null;
    riskLevel: IntelRiskLevel;
    verdict: IntelVerdict;
    riskFlags: string[];
    justifications: string[];
  };
  engineIntegration: {
    connected: true;
    dataMix: 'AUTO_ONLY' | 'AUTO_PLUS_MANUAL' | 'MANUAL_ONLY' | 'INSUFFICIENT';
    autoFieldsCount: number;
    manualFieldsCount: number;
    adjustedLambdaHome: number | null;
    adjustedLambdaAway: number | null;
    note: string;
  };
  disclaimer: string;
}

const DEFAULT_DISCLAIMER =
  'Estimations statistiques DRABO73 calculées sur données réelles vérifiées et/ou compléments manuels explicitement signalés. Aucune probabilité ne garantit un résultat sportif.';

const DEFAULT_LEAGUE_AVG_GOALS_PER_TEAM = 1.35;

function round1(n: number): number {
  return Math.round(n * 10) / 10;
}

function round2(n: number): number {
  return Math.round(n * 100) / 100;
}

function clamp(n: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, n));
}

function normalizeTextKey(input: string): string {
  return String(input || '')
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '_')
    .replace(/^_+|_+$/g, '')
    .slice(0, 64);
}

export function buildTeamIntelKey(teamId?: number | null, teamName?: string | null): string {
  if (typeof teamId === 'number' && Number.isFinite(teamId) && teamId > 0) {
    return `id_${Math.floor(teamId)}`;
  }
  const slug = normalizeTextKey(teamName || '');
  return slug ? `name_${slug}` : '';
}

export function buildH2HPairKey(
  aId: number | null | undefined,
  aName: string,
  bId: number | null | undefined,
  bName: string,
): string {
  const ka = buildTeamIntelKey(aId, aName);
  const kb = buildTeamIntelKey(bId, bName);
  return [ka, kb].sort().join('__vs__');
}

function safeHttpsUrl(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  try {
    const parsed = new URL(trimmed);
    return parsed.protocol === 'https:' ? parsed.toString() : null;
  } catch {
    return null;
  }
}

function parseNullableNumber(raw: unknown, min: number, max: number, integer = false): number | null {
  if (raw === null || raw === undefined || raw === '') return null;
  const n = Number(raw);
  if (!Number.isFinite(n)) return null;
  if (n < min || n > max) return null;
  return integer ? Math.round(n) : round2(n);
}

function parseNullableString(raw: unknown, maxLen: number): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().slice(0, maxLen);
  return cleaned.length > 0 ? cleaned : null;
}

function parseIsoOrNull(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const t = raw.trim();
  if (!t) return null;
  const ms = Date.parse(t);
  return Number.isFinite(ms) ? new Date(ms).toISOString() : null;
}

function resolveManualStorePath(): string {
  const explicit = String(process.env.TEAM_INTEL_STORE_FILE || '').trim();
  if (explicit) return path.resolve(explicit);
  const dir = String(
    process.env.DATA_DIR ||
      process.env.VIP_DATA_DIR ||
      process.env.RENDER_DISK_PATH ||
      '',
  ).trim();
  const baseDir = dir ? path.resolve(dir) : path.resolve(__dirname, '..', 'data');
  return path.join(baseDir, 'drabo73_team_intel_manual.json');
}

let inMemoryStore: ManualIntelStore | null = null;
let loadedStorePath = '';

function loadManualStore(): ManualIntelStore {
  const targetPath = resolveManualStorePath();
  if (inMemoryStore && loadedStorePath === targetPath) {
    return inMemoryStore;
  }
  loadedStorePath = targetPath;
  try {
    if (fs.existsSync(targetPath)) {
      const raw = JSON.parse(fs.readFileSync(targetPath, 'utf8'));
      inMemoryStore = {
        version: 1,
        teams: raw && typeof raw.teams === 'object' && raw.teams ? raw.teams : {},
        h2h: raw && typeof raw.h2h === 'object' && raw.h2h ? raw.h2h : {},
      };
      return inMemoryStore;
    }
  } catch {
    // fallback empty store if unreadable
  }
  inMemoryStore = { version: 1, teams: {}, h2h: {} };
  return inMemoryStore;
}

function saveManualStore(store: ManualIntelStore): void {
  const targetPath = resolveManualStorePath();
  const dir = path.dirname(targetPath);
  if (!fs.existsSync(dir)) {
    fs.mkdirSync(dir, { recursive: true });
  }
  const tmpPath = `${targetPath}.tmp`;
  fs.writeFileSync(tmpPath, JSON.stringify(store, null, 2), 'utf8');
  fs.renameSync(tmpPath, targetPath);
  inMemoryStore = store;
  loadedStorePath = targetPath;
}

export function resetManualIntelStoreCache(): void {
  inMemoryStore = null;
  loadedStorePath = '';
}

export function listManualTeamOverrides(): ManualTeamOverrideRecord[] {
  const store = loadManualStore();
  return Object.values(store.teams).sort((a, b) => (b.updatedAtUtc || '').localeCompare(a.updatedAtUtc || ''));
}

export function listManualH2HOverrides(): ManualH2HOverrideRecord[] {
  const store = loadManualStore();
  return Object.values(store.h2h).sort((a, b) => (b.updatedAtUtc || '').localeCompare(a.updatedAtUtc || ''));
}

export function findManualTeamOverride(teamId?: number | null, teamName?: string | null): ManualTeamOverrideRecord | null {
  const store = loadManualStore();
  if (typeof teamId === 'number' && Number.isFinite(teamId) && teamId > 0) {
    const byId = store.teams[`id_${Math.floor(teamId)}`];
    if (byId) return byId;
  }
  if (teamName) {
    const nameKey = buildTeamIntelKey(null, teamName);
    if (store.teams[nameKey]) return store.teams[nameKey];
    const targetNorm = normalizeTextKey(teamName);
    for (const rec of Object.values(store.teams)) {
      if (normalizeTextKey(rec.teamName) === targetNorm) return rec;
    }
  }
  return null;
}

export function findManualH2HOverride(
  aId: number | null | undefined,
  aName: string,
  bId: number | null | undefined,
  bName: string,
): ManualH2HOverrideRecord | null {
  const store = loadManualStore();
  const keyDirect = buildH2HPairKey(aId, aName, bId, bName);
  if (store.h2h[keyDirect]) return store.h2h[keyDirect];
  const keyByName = buildH2HPairKey(null, aName, null, bName);
  if (store.h2h[keyByName]) return store.h2h[keyByName];
  const normA = normalizeTextKey(aName);
  const normB = normalizeTextKey(bName);
  for (const rec of Object.values(store.h2h)) {
    const ra = normalizeTextKey(rec.teamAName);
    const rb = normalizeTextKey(rec.teamBName);
    if ((ra === normA && rb === normB) || (ra === normB && rb === normA)) return rec;
  }
  return null;
}

export function saveManualTeamOverride(
  payload: Record<string, unknown>,
  updatedBy = 'ADMIN ARON73',
): { ok: true; record: ManualTeamOverrideRecord } | { ok: false; error: string } {
  const rawTeamName = parseNullableString(payload.teamName, 100);
  if (!rawTeamName || rawTeamName.length < 2) {
    return { ok: false, error: 'Le nom de l’équipe est requis (au moins 2 caractères).' };
  }
  const teamId = parseNullableNumber(payload.teamId, 1, 99_999_999, true);
  const key = buildTeamIntelKey(teamId, rawTeamName);
  if (!key) {
    return { ok: false, error: 'Clé équipe invalide.' };
  }

  const rawStanding = payload.standing && typeof payload.standing === 'object' ? (payload.standing as Record<string, unknown>) : null;
  const standing = rawStanding
    ? {
        position: parseNullableNumber(rawStanding.position, 1, 100, true),
        points: parseNullableNumber(rawStanding.points, 0, 200, true),
        playedGames: parseNullableNumber(rawStanding.playedGames, 0, 100, true),
        won: parseNullableNumber(rawStanding.won, 0, 100, true),
        draw: parseNullableNumber(rawStanding.draw, 0, 100, true),
        lost: parseNullableNumber(rawStanding.lost, 0, 100, true),
        goalsFor: parseNullableNumber(rawStanding.goalsFor, 0, 400, true),
        goalsAgainst: parseNullableNumber(rawStanding.goalsAgainst, 0, 400, true),
        goalDifference: parseNullableNumber(rawStanding.goalDifference, -300, 300, true),
        form: parseNullableString(rawStanding.form, 30),
      }
    : null;

  const rawStats = payload.manualStats && typeof payload.manualStats === 'object' ? (payload.manualStats as Record<string, unknown>) : null;
  const manualStats = rawStats
    ? {
        avgGoalsFor: parseNullableNumber(rawStats.avgGoalsFor, 0, 10),
        avgGoalsAgainst: parseNullableNumber(rawStats.avgGoalsAgainst, 0, 10),
        homeAvgGoalsFor: parseNullableNumber(rawStats.homeAvgGoalsFor, 0, 10),
        homeAvgGoalsAgainst: parseNullableNumber(rawStats.homeAvgGoalsAgainst, 0, 10),
        awayAvgGoalsFor: parseNullableNumber(rawStats.awayAvgGoalsFor, 0, 10),
        awayAvgGoalsAgainst: parseNullableNumber(rawStats.awayAvgGoalsAgainst, 0, 10),
        bttsPct: parseNullableNumber(rawStats.bttsPct, 0, 100),
        over25Pct: parseNullableNumber(rawStats.over25Pct, 0, 100),
        cleanSheets: parseNullableNumber(rawStats.cleanSheets, 0, 100, true),
      }
    : null;

  const recentMatches: NonNullable<ManualTeamOverrideRecord['recentMatches']> = [];
  if (Array.isArray(payload.recentMatches)) {
    for (const item of payload.recentMatches.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const opp = parseNullableString(rec.opponentName, 80);
      const tg = parseNullableNumber(rec.teamGoals, 0, 20, true);
      const og = parseNullableNumber(rec.opponentGoals, 0, 20, true);
      if (!opp || tg === null || og === null) continue;
      const vRaw = String(rec.venue || 'HOME').toUpperCase();
      const venue: 'HOME' | 'AWAY' | 'NEUTRAL' =
        vRaw === 'AWAY' ? 'AWAY' : vRaw === 'NEUTRAL' ? 'NEUTRAL' : 'HOME';
      recentMatches.push({
        dateUtc: parseIsoOrNull(rec.dateUtc),
        competition: parseNullableString(rec.competition, 80),
        opponentName: opp,
        venue,
        teamGoals: tg,
        opponentGoals: og,
      });
    }
  }

  const hasAnyStandingField = Boolean(standing && Object.values(standing).some((v) => v !== null));
  const hasAnyManualStat = Boolean(manualStats && Object.values(manualStats).some((v) => v !== null));
  const notes = parseNullableString(payload.notes, 1000);
  const injuriesSummary = parseNullableString(payload.injuriesSummary, 500);
  const sourceReference = parseNullableString(payload.sourceReference, 200);

  if (!hasAnyStandingField && !hasAnyManualStat && recentMatches.length === 0 && !notes && !injuriesSummary) {
    return { ok: false, error: 'Veuillez renseigner au moins une donnée réelle (classement, match, statistique ou note).' };
  }

  const record: ManualTeamOverrideRecord = {
    key,
    teamId,
    teamName: rawTeamName,
    competitionCode: parseNullableString(payload.competitionCode, 10)?.toUpperCase() || null,
    competitionName: parseNullableString(payload.competitionName, 100),
    standing: hasAnyStandingField ? standing : null,
    manualStats: hasAnyManualStat ? manualStats : null,
    recentMatches,
    notes,
    injuriesSummary,
    sourceReference: sourceReference || 'Saisie manuelle administrateur',
    updatedBy,
    updatedAtUtc: new Date().toISOString(),
  };

  const store = loadManualStore();
  store.teams[key] = record;
  saveManualStore(store);
  return { ok: true, record };
}

export function deleteManualTeamOverride(key: string): boolean {
  const cleanKey = String(key || '').trim();
  if (!cleanKey) return false;
  const store = loadManualStore();
  if (!store.teams[cleanKey]) return false;
  delete store.teams[cleanKey];
  saveManualStore(store);
  return true;
}

export function saveManualH2HOverride(
  payload: Record<string, unknown>,
  updatedBy = 'ADMIN ARON73',
): { ok: true; record: ManualH2HOverrideRecord } | { ok: false; error: string } {
  const teamAName = parseNullableString(payload.teamAName, 100);
  const teamBName = parseNullableString(payload.teamBName, 100);
  if (!teamAName || !teamBName) {
    return { ok: false, error: 'Les noms des deux équipes sont requis pour enregistrer des confrontations H2H.' };
  }
  const teamAId = parseNullableNumber(payload.teamAId, 1, 99_999_999, true);
  const teamBId = parseNullableNumber(payload.teamBId, 1, 99_999_999, true);
  const pairKey = buildH2HPairKey(teamAId, teamAName, teamBId, teamBName);

  const matches: ManualH2HOverrideRecord['matches'] = [];
  if (Array.isArray(payload.matches)) {
    for (const item of payload.matches.slice(0, 10)) {
      if (!item || typeof item !== 'object') continue;
      const rec = item as Record<string, unknown>;
      const hn = parseNullableString(rec.homeTeamName, 100) || teamAName;
      const an = parseNullableString(rec.awayTeamName, 100) || teamBName;
      const hg = parseNullableNumber(rec.homeGoals, 0, 20, true);
      const ag = parseNullableNumber(rec.awayGoals, 0, 20, true);
      if (hg === null || ag === null) continue;
      matches.push({
        dateUtc: parseIsoOrNull(rec.dateUtc),
        competition: parseNullableString(rec.competition, 80),
        homeTeamName: hn,
        awayTeamName: an,
        homeGoals: hg,
        awayGoals: ag,
      });
    }
  }

  if (matches.length === 0) {
    return { ok: false, error: 'Ajoutez au moins une confrontation directe avec score officiel valide.' };
  }

  const record: ManualH2HOverrideRecord = {
    pairKey,
    teamAName,
    teamBName,
    teamAId,
    teamBId,
    matches,
    sourceReference: parseNullableString(payload.sourceReference, 200) || 'Saisie manuelle administrateur',
    updatedBy,
    updatedAtUtc: new Date().toISOString(),
  };

  const store = loadManualStore();
  store.h2h[pairKey] = record;
  saveManualStore(store);
  return { ok: true, record };
}

export function deleteManualH2HOverride(pairKey: string): boolean {
  const cleanKey = String(pairKey || '').trim();
  if (!cleanKey) return false;
  const store = loadManualStore();
  if (!store.h2h[cleanKey]) return false;
  delete store.h2h[cleanKey];
  saveManualStore(store);
  return true;
}

function normalizeAutoMatchForTeam(raw: any, teamId: number | null, teamName: string): IntelMatchItem | null {
  if (!raw || typeof raw !== 'object') return null;
  const status = String(raw.status || 'FINISHED').toUpperCase();
  if (status !== 'FINISHED') return null;
  const hg = raw?.score?.fullTime?.home ?? raw?.homeScore ?? null;
  const ag = raw?.score?.fullTime?.away ?? raw?.awayScore ?? null;
  if (typeof hg !== 'number' || typeof ag !== 'number' || !Number.isFinite(hg) || !Number.isFinite(ag)) {
    return null;
  }
  const homeId = Number(raw?.homeTeam?.id) || null;
  const awayId = Number(raw?.awayTeam?.id) || null;
  const homeName = String(raw?.homeTeam?.name || '').trim();
  const awayName = String(raw?.awayTeam?.name || '').trim();
  const normTarget = normalizeTextKey(teamName);
  const isHome =
    (teamId && homeId === teamId) ||
    (!teamId && normalizeTextKey(homeName) === normTarget) ||
    (normalizeTextKey(homeName) === normTarget && normalizeTextKey(awayName) !== normTarget);
  const isAway =
    (teamId && awayId === teamId) ||
    (!teamId && normalizeTextKey(awayName) === normTarget) ||
    (normalizeTextKey(awayName) === normTarget && !isHome);
  if (!isHome && !isAway) return null;

  const teamGoals = Math.round(isHome ? hg : ag);
  const opponentGoals = Math.round(isHome ? ag : hg);
  const opponentName = isHome ? (awayName || 'Adversaire') : (homeName || 'Adversaire');
  const result: 'V' | 'N' | 'D' =
    teamGoals > opponentGoals ? 'V' : teamGoals === opponentGoals ? 'N' : 'D';

  return {
    id: `auto_${raw.id ?? `${raw.utcDate}_${homeName}_${awayName}`}`,
    dateUtc: parseIsoOrNull(raw.utcDate),
    competition: parseNullableString(raw?.competition?.name || raw?.competitionName || raw?.competition?.code, 80),
    opponentName,
    venue: isHome ? 'HOME' : 'AWAY',
    teamGoals,
    opponentGoals,
    result,
    sourceKind: 'AUTO',
    sourceLabel: 'football-data.org v4',
  };
}

function computeSplitStats(matches: IntelMatchItem[]): IntelSplitStats | null {
  if (matches.length === 0) return null;
  let wins = 0;
  let draws = 0;
  let losses = 0;
  let gf = 0;
  let ga = 0;
  let cleanSheets = 0;
  let failedToScore = 0;
  let btts = 0;
  let over25 = 0;
  for (const m of matches) {
    gf += m.teamGoals;
    ga += m.opponentGoals;
    if (m.result === 'V') wins += 1;
    else if (m.result === 'N') draws += 1;
    else losses += 1;
    if (m.opponentGoals === 0) cleanSheets += 1;
    if (m.teamGoals === 0) failedToScore += 1;
    if (m.teamGoals > 0 && m.opponentGoals > 0) btts += 1;
    if (m.teamGoals + m.opponentGoals >= 3) over25 += 1;
  }
  const n = matches.length;
  return {
    played: n,
    wins,
    draws,
    losses,
    goalsFor: gf,
    goalsAgainst: ga,
    avgGoalsFor: round2(gf / n),
    avgGoalsAgainst: round2(ga / n),
    cleanSheets,
    failedToScore,
    bttsPct: round1((btts / n) * 100),
    over25Pct: round1((over25 / n) * 100),
    winRatePct: round1((wins / n) * 100),
    pointsPerGame: round2((wins * 3 + draws) / n),
  };
}

function stdDev(values: number[]): number | null {
  if (values.length < 2) return null;
  const mean = values.reduce((s, v) => s + v, 0) / values.length;
  const variance = values.reduce((s, v) => s + (v - mean) ** 2, 0) / values.length;
  return round2(Math.sqrt(variance));
}

function computeRegularityPct(matches: IntelMatchItem[]): number | null {
  if (matches.length < 3) return null;
  const pts = matches.map((m) => (m.result === 'V' ? 3 : m.result === 'N' ? 1 : 0));
  const sdPts = stdDev(pts);
  const gfSd = stdDev(matches.map((m) => m.teamGoals)) ?? 0;
  const gaSd = stdDev(matches.map((m) => m.opponentGoals)) ?? 0;
  const ptsStability = sdPts !== null ? clamp(1 - sdPts / 1.5, 0, 1) : 0.5;
  const goalStability = clamp(1 - (gfSd + gaSd) / 5.0, 0, 1);
  return round1((0.6 * ptsStability + 0.4 * goalStability) * 100);
}

function dedupeMatches(items: IntelMatchItem[]): IntelMatchItem[] {
  const seen = new Set<string>();
  const out: IntelMatchItem[] = [];
  for (const m of items) {
    const key = `${(m.dateUtc || '').slice(0, 10)}|${normalizeTextKey(m.opponentName)}|${m.venue}|${m.teamGoals}-${m.opponentGoals}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(m);
  }
  return out.sort((a, b) => {
    const ta = a.dateUtc ? Date.parse(a.dateUtc) : 0;
    const tb = b.dateUtc ? Date.parse(b.dateUtc) : 0;
    return tb - ta;
  });
}

export function buildTeamIntelProfile(params: {
  teamId?: number | null;
  teamName: string;
  shortName?: string | null;
  crestUrl?: string | null;
  competitionCode?: string | null;
  competitionName?: string | null;
  autoStandingRow?: any | null;
  autoMatches?: any[];
  autoFetchedAtUtc?: string | null;
  manualOverride?: ManualTeamOverrideRecord | null;
  maxMatches?: number;
}): TeamIntelProfile {
  const nowIso = new Date().toISOString();
  const maxMatches = clamp(Math.floor(params.maxMatches || 10), 5, 10);
  const manual = params.manualOverride !== undefined
    ? params.manualOverride
    : findManualTeamOverride(params.teamId, params.teamName);

  const normalizedAutoMatches = Array.isArray(params.autoMatches)
    ? params.autoMatches
        .map((m) => normalizeAutoMatchForTeam(m, params.teamId ?? null, params.teamName))
        .filter((m): m is IntelMatchItem => m !== null)
    : [];

  const normalizedManualMatches: IntelMatchItem[] = (manual?.recentMatches || []).map((m, idx) => ({
    id: `manual_${manual?.key || 'team'}_${idx}_${m.opponentName}`,
    dateUtc: m.dateUtc || null,
    competition: m.competition || manual?.competitionName || null,
    opponentName: m.opponentName,
    venue: m.venue,
    teamGoals: m.teamGoals,
    opponentGoals: m.opponentGoals,
    result: m.teamGoals > m.opponentGoals ? 'V' : m.teamGoals === m.opponentGoals ? 'N' : 'D',
    sourceKind: 'MANUAL',
    sourceLabel: manual?.sourceReference || 'Saisie manuelle admin',
  }));

  const mergedMatches = dedupeMatches([...normalizedAutoMatches, ...normalizedManualMatches]).slice(0, maxMatches);
  const hasAutoMatches = normalizedAutoMatches.length > 0;
  const hasManualMatches = normalizedManualMatches.length > 0;

  // Classement : priorité AUTO officiel, complété par MANUEL pour les champs manquants
  const row = params.autoStandingRow;
  const mStd = manual?.standing || null;
  const autoHasStanding = Boolean(row && typeof row.position === 'number');
  const manualHasStanding = Boolean(mStd && Object.values(mStd).some((v) => v !== null && v !== undefined));

  const standing: IntelStandingSnapshot = {
    position: autoHasStanding ? row.position : (mStd?.position ?? null),
    points: autoHasStanding && typeof row.points === 'number' ? row.points : (mStd?.points ?? null),
    playedGames: autoHasStanding && typeof row.playedGames === 'number' ? row.playedGames : (mStd?.playedGames ?? null),
    won: autoHasStanding && typeof row.won === 'number' ? row.won : (mStd?.won ?? null),
    draw: autoHasStanding && typeof row.draw === 'number' ? row.draw : (mStd?.draw ?? null),
    lost: autoHasStanding && typeof row.lost === 'number' ? row.lost : (mStd?.lost ?? null),
    goalsFor: autoHasStanding && typeof row.goalsFor === 'number' ? row.goalsFor : (mStd?.goalsFor ?? null),
    goalsAgainst: autoHasStanding && typeof row.goalsAgainst === 'number' ? row.goalsAgainst : (mStd?.goalsAgainst ?? null),
    goalDifference: autoHasStanding && typeof row.goalDifference === 'number' ? row.goalDifference : (mStd?.goalDifference ?? null),
    form: autoHasStanding && typeof row.form === 'string' && row.form.trim() ? row.form.trim() : (mStd?.form ?? null),
    competitionCode: params.competitionCode || manual?.competitionCode || null,
    competitionName: params.competitionName || manual?.competitionName || null,
    sourceKind: autoHasStanding ? 'AUTO' : (manualHasStanding ? 'MANUAL' : 'UNAVAILABLE'),
    sourceLabel: autoHasStanding
      ? 'football-data.org v4 (/standings)'
      : (manualHasStanding ? (manual?.sourceReference || 'Saisie manuelle admin') : 'INDISPONIBLE'),
    updatedAtUtc: autoHasStanding
      ? (params.autoFetchedAtUtc || nowIso)
      : (manualHasStanding ? (manual?.updatedAtUtc || null) : null),
  };

  const overallStats = computeSplitStats(mergedMatches);
  const homeStats = computeSplitStats(mergedMatches.filter((m) => m.venue === 'HOME'));
  const awayStats = computeSplitStats(mergedMatches.filter((m) => m.venue === 'AWAY'));

  const mStats = manual?.manualStats || null;
  const effectiveAvgGF = overallStats?.avgGoalsFor ?? mStats?.avgGoalsFor ?? (
    standing.goalsFor !== null && standing.playedGames && standing.playedGames > 0
      ? round2(standing.goalsFor / standing.playedGames)
      : null
  );
  const effectiveAvgGA = overallStats?.avgGoalsAgainst ?? mStats?.avgGoalsAgainst ?? (
    standing.goalsAgainst !== null && standing.playedGames && standing.playedGames > 0
      ? round2(standing.goalsAgainst / standing.playedGames)
      : null
  );

  const avgSourceKind: IntelSourceKind = overallStats
    ? (hasAutoMatches ? 'AUTO' : 'MANUAL')
    : (mStats?.avgGoalsFor !== null && mStats?.avgGoalsFor !== undefined) || manualHasStanding
      ? 'MANUAL'
      : 'UNAVAILABLE';

  const scoringFrequencyPct = overallStats
    ? round1(((overallStats.played - (overallStats.failedToScore ?? 0)) / overallStats.played) * 100)
    : null;
  const over15ForPct = mergedMatches.length > 0
    ? round1((mergedMatches.filter((m) => m.teamGoals >= 2).length / mergedMatches.length) * 100)
    : null;
  const cleanSheetPct = overallStats && overallStats.cleanSheets !== null
    ? round1((overallStats.cleanSheets / overallStats.played) * 100)
    : null;
  const conceding2PlusPct = mergedMatches.length > 0
    ? round1((mergedMatches.filter((m) => m.opponentGoals >= 2).length / mergedMatches.length) * 100)
    : null;

  const attackStrength = effectiveAvgGF !== null
    ? round2(effectiveAvgGF / DEFAULT_LEAGUE_AVG_GOALS_PER_TEAM)
    : null;
  const defenseStrength = effectiveAvgGA !== null
    ? round2(DEFAULT_LEAGUE_AVG_GOALS_PER_TEAM / Math.max(effectiveAvgGA, 0.35))
    : null;

  // Forme récente pondérée exponentiellement (du plus récent au plus ancien)
  let weightedPts = 0;
  let weightSum = 0;
  for (let i = 0; i < mergedMatches.length; i += 1) {
    const w = Math.exp(-0.18 * i);
    const pts = mergedMatches[i].result === 'V' ? 1 : mergedMatches[i].result === 'N' ? 0.5 : 0;
    weightedPts += w * pts;
    weightSum += w;
  }

  const formLetters = mergedMatches.slice(0, 10).map((m) => m.result);
  const regularityScorePct = computeRegularityPct(mergedMatches);

  const hasAutoData = autoHasStanding || hasAutoMatches;
  const hasManualData = Boolean(manual);

  let dataAvailability: TeamIntelProfile['dataAvailability'] = 'INDISPONIBLE';
  if (mergedMatches.length >= 5 && standing.position !== null) dataAvailability = 'COMPLET';
  else if (mergedMatches.length > 0 || standing.position !== null || effectiveAvgGF !== null) dataAvailability = 'PARTIEL';

  const sourcesSummary: TeamIntelProfile['sourcesSummary'] = [
    {
      section: 'Classement',
      sourceKind: standing.sourceKind,
      sourceLabel: standing.sourceLabel,
      updatedAtUtc: standing.updatedAtUtc,
    },
    {
      section: 'Matchs récents (5–10)',
      sourceKind: hasAutoMatches && hasManualMatches
        ? 'MANUAL'
        : hasAutoMatches
          ? 'AUTO'
          : hasManualMatches
            ? 'MANUAL'
            : 'UNAVAILABLE',
      sourceLabel: hasAutoMatches && hasManualMatches
        ? `football-data.org v4 (${normalizedAutoMatches.length}) + manuel admin (${normalizedManualMatches.length})`
        : hasAutoMatches
          ? `football-data.org v4 (${normalizedAutoMatches.length} matchs)`
          : hasManualMatches
            ? `${manual?.sourceReference || 'Saisie manuelle admin'} (${normalizedManualMatches.length} matchs)`
            : 'INDISPONIBLE',
      updatedAtUtc: hasAutoMatches ? (params.autoFetchedAtUtc || nowIso) : (hasManualMatches ? (manual?.updatedAtUtc || null) : null),
    },
    {
      section: 'Contexte / Notes admin',
      sourceKind: manual?.notes || manual?.injuriesSummary ? 'MANUAL' : 'UNAVAILABLE',
      sourceLabel: manual?.notes || manual?.injuriesSummary ? (manual.sourceReference || 'Saisie manuelle admin') : 'INDISPONIBLE',
      updatedAtUtc: manual?.notes || manual?.injuriesSummary ? manual.updatedAtUtc : null,
    },
  ];

  return {
    key: buildTeamIntelKey(params.teamId, params.teamName),
    teamId: params.teamId ?? manual?.teamId ?? null,
    teamName: params.teamName,
    shortName: params.shortName || null,
    crestUrl: safeHttpsUrl(params.crestUrl),
    competitionCode: params.competitionCode || manual?.competitionCode || null,
    competitionName: params.competitionName || manual?.competitionName || null,
    dataAvailability,
    hasAutoData,
    hasManualData,
    sourcesSummary,
    standing,
    recentMatches: mergedMatches,
    overallStats,
    homeStats,
    awayStats,
    offensiveMetrics: {
      avgGoalsFor: effectiveAvgGF,
      scoringFrequencyPct,
      over15ForPct,
      goalsStdDev: stdDev(mergedMatches.map((m) => m.teamGoals)),
      strengthIndex: attackStrength,
      sourceKind: avgSourceKind,
    },
    defensiveMetrics: {
      avgGoalsAgainst: effectiveAvgGA,
      cleanSheetPct,
      conceding2PlusPct,
      goalsAgainstStdDev: stdDev(mergedMatches.map((m) => m.opponentGoals)),
      strengthIndex: defenseStrength,
      sourceKind: effectiveAvgGA !== null ? avgSourceKind : 'UNAVAILABLE',
    },
    formTrend: {
      letters: formLetters,
      weightedScorePct: weightSum > 0 ? round1((weightedPts / weightSum) * 100) : null,
      sampleSize: mergedMatches.length,
      sourceKind: hasAutoMatches ? 'AUTO' : (hasManualMatches ? 'MANUAL' : 'UNAVAILABLE'),
    },
    regularityScorePct,
    manualOverride: manual || null,
    updatedAtUtc: params.autoFetchedAtUtc || manual?.updatedAtUtc || nowIso,
  };
}

function poissonPmf(lambda: number, k: number): number {
  let fact = 1;
  for (let i = 2; i <= k; i += 1) fact *= i;
  return (Math.exp(-lambda) * Math.pow(lambda, k)) / fact;
}

function dixonColesTau(h: number, a: number, lh: number, la: number, rho: number): number {
  if (h === 0 && a === 0) return Math.max(0.1, 1 - lh * la * rho);
  if (h === 0 && a === 1) return Math.max(0.1, 1 + lh * rho);
  if (h === 1 && a === 0) return Math.max(0.1, 1 + la * rho);
  if (h === 1 && a === 1) return Math.max(0.1, 1 - rho);
  return 1;
}

export function compareTeamsIntelligence(params: {
  homeTeam: TeamIntelProfile;
  awayTeam: TeamIntelProfile;
  autoH2HMatches?: any[];
  manualH2H?: ManualH2HOverrideRecord | null;
  leagueAvgGoalsPerTeam?: number | null;
}): TeamIntelComparisonResult {
  const { homeTeam, awayTeam } = params;
  const nowIso = new Date().toISOString();
  const leagueAvg = params.leagueAvgGoalsPerTeam && params.leagueAvgGoalsPerTeam > 0.6
    ? params.leagueAvgGoalsPerTeam
    : DEFAULT_LEAGUE_AVG_GOALS_PER_TEAM;

  const manualH2HRec = params.manualH2H !== undefined
    ? params.manualH2H
    : findManualH2HOverride(homeTeam.teamId, homeTeam.teamName, awayTeam.teamId, awayTeam.teamName);

  const normHome = normalizeTextKey(homeTeam.teamName);
  const normAway = normalizeTextKey(awayTeam.teamName);

  const h2hItems: IntelH2HItem[] = [];
  if (Array.isArray(params.autoH2HMatches)) {
    for (const raw of params.autoH2HMatches) {
      const status = String(raw?.status || 'FINISHED').toUpperCase();
      if (status !== 'FINISHED') continue;
      const hg = raw?.score?.fullTime?.home ?? raw?.homeScore ?? null;
      const ag = raw?.score?.fullTime?.away ?? raw?.awayScore ?? null;
      if (typeof hg !== 'number' || typeof ag !== 'number') continue;
      h2hItems.push({
        id: `auto_h2h_${raw.id ?? `${raw.utcDate}_${hg}_${ag}`}`,
        dateUtc: parseIsoOrNull(raw.utcDate),
        competition: parseNullableString(raw?.competition?.name || raw?.competitionName, 80),
        homeTeamName: String(raw?.homeTeam?.name || homeTeam.teamName),
        awayTeamName: String(raw?.awayTeam?.name || awayTeam.teamName),
        homeGoals: Math.round(hg),
        awayGoals: Math.round(ag),
        sourceKind: 'AUTO',
        sourceLabel: 'football-data.org v4 (/head2head)',
      });
    }
  }
  if (manualH2HRec) {
    manualH2HRec.matches.forEach((m, idx) => {
      h2hItems.push({
        id: `manual_h2h_${manualH2HRec.pairKey}_${idx}`,
        dateUtc: m.dateUtc || null,
        competition: m.competition || null,
        homeTeamName: m.homeTeamName,
        awayTeamName: m.awayTeamName,
        homeGoals: m.homeGoals,
        awayGoals: m.awayGoals,
        sourceKind: 'MANUAL',
        sourceLabel: manualH2HRec.sourceReference || 'Saisie manuelle admin',
      });
    });
  }

  // Déduplication H2H
  const seenH2H = new Set<string>();
  const dedupedH2H = h2hItems
    .filter((item) => {
      const key = `${(item.dateUtc || '').slice(0, 10)}|${normalizeTextKey(item.homeTeamName)}|${normalizeTextKey(item.awayTeamName)}|${item.homeGoals}-${item.awayGoals}`;
      if (seenH2H.has(key)) return false;
      seenH2H.add(key);
      return true;
    })
    .sort((a, b) => (b.dateUtc ? Date.parse(b.dateUtc) : 0) - (a.dateUtc ? Date.parse(a.dateUtc) : 0));

  let h2hHomeWins = 0;
  let h2hDraws = 0;
  let h2hAwayWins = 0;
  let h2hTotalGoals = 0;
  let h2hBtts = 0;
  let h2hOver25 = 0;
  for (const m of dedupedH2H) {
    h2hTotalGoals += m.homeGoals + m.awayGoals;
    if (m.homeGoals > 0 && m.awayGoals > 0) h2hBtts += 1;
    if (m.homeGoals + m.awayGoals >= 3) h2hOver25 += 1;
    if (m.homeGoals === m.awayGoals) {
      h2hDraws += 1;
    } else {
      const winnerNorm = m.homeGoals > m.awayGoals
        ? normalizeTextKey(m.homeTeamName)
        : normalizeTextKey(m.awayTeamName);
      if (winnerNorm === normHome) h2hHomeWins += 1;
      else if (winnerNorm === normAway) h2hAwayWins += 1;
    }
  }

  const hasAutoH2H = dedupedH2H.some((m) => m.sourceKind === 'AUTO');
  const hasManualH2H = dedupedH2H.some((m) => m.sourceKind === 'MANUAL');
  const h2hSourceKind: IntelSourceKind = dedupedH2H.length === 0
    ? 'UNAVAILABLE'
    : (hasAutoH2H ? 'AUTO' : 'MANUAL');

  // Extraction des moyennes offensives/défensives (domicile/extérieur si >=2 matchs, sinon global, sinon manuels)
  const homeGF = (homeTeam.homeStats && homeTeam.homeStats.played >= 2 ? homeTeam.homeStats.avgGoalsFor : null)
    ?? homeTeam.manualOverride?.manualStats?.homeAvgGoalsFor
    ?? homeTeam.offensiveMetrics.avgGoalsFor;
  const homeGA = (homeTeam.homeStats && homeTeam.homeStats.played >= 2 ? homeTeam.homeStats.avgGoalsAgainst : null)
    ?? homeTeam.manualOverride?.manualStats?.homeAvgGoalsAgainst
    ?? homeTeam.defensiveMetrics.avgGoalsAgainst;
  const awayGF = (awayTeam.awayStats && awayTeam.awayStats.played >= 2 ? awayTeam.awayStats.avgGoalsFor : null)
    ?? awayTeam.manualOverride?.manualStats?.awayAvgGoalsFor
    ?? awayTeam.offensiveMetrics.avgGoalsFor;
  const awayGA = (awayTeam.awayStats && awayTeam.awayStats.played >= 2 ? awayTeam.awayStats.avgGoalsAgainst : null)
    ?? awayTeam.manualOverride?.manualStats?.awayAvgGoalsAgainst
    ?? awayTeam.defensiveMetrics.avgGoalsAgainst;

  // Avantage domicile calculé ou facteur neutre documenté
  const homeAdvantageFactor =
    homeTeam.homeStats && homeTeam.homeStats.played >= 2 && homeTeam.homeStats.avgGoalsFor !== null && homeTeam.overallStats?.avgGoalsFor
      ? round2(clamp((homeTeam.homeStats.avgGoalsFor + 0.3) / (homeTeam.overallStats.avgGoalsFor + 0.3), 1.0, 1.24))
      : 1.09;
  const homeAdvantageNote = homeTeam.homeStats && homeTeam.homeStats.played >= 2
    ? `Calculé sur ${homeTeam.homeStats.played} match(s) à domicile de ${homeTeam.teamName} (facteur ×${homeAdvantageFactor}).`
    : `Facteur domicile neutre modéré (×${homeAdvantageFactor}) faute d'échantillon domicile ≥ 2.`;

  const autoFieldsCount =
    (homeTeam.hasAutoData ? 1 : 0) +
    (awayTeam.hasAutoData ? 1 : 0) +
    (hasAutoH2H ? 1 : 0);
  const manualFieldsCount =
    (homeTeam.hasManualData ? 1 : 0) +
    (awayTeam.hasManualData ? 1 : 0) +
    (hasManualH2H ? 1 : 0);

  const canCompute = homeGF !== null && homeGA !== null && awayGF !== null && awayGA !== null;
  const riskFlags: string[] = [];
  if (homeTeam.recentMatches.length < 3 || awayTeam.recentMatches.length < 3) {
    riskFlags.push('ECHANTILLON_FAIBLE');
  }
  if (dedupedH2H.length === 0) riskFlags.push('H2H_INDISPONIBLE');
  if (manualFieldsCount > 0) riskFlags.push('DONNEES_MANUELLES_PRESENTES');

  let predictions: TeamIntelComparisonResult['predictions'];
  let adjustedLambdaHome: number | null = null;
  let adjustedLambdaAway: number | null = null;

  if (!canCompute) {
    predictions = {
      available: false,
      modelMethod: 'INACTIF (données offensives/défensives insuffisantes)',
      expectedGoals: null,
      probabilities1N2: null,
      doubleChance: null,
      overUnderLines: [],
      btts: null,
      exactScores: [],
      recommendedPick: null,
      recommendedPickPct: null,
      riskLevel: 'TRÈS ÉLEVÉ',
      verdict: 'PASSER',
      riskFlags: [...riskFlags, 'STATS_BUTS_MANQUANTES'],
      justifications: [
        'Au moins une équipe ne dispose pas de moyennes buts marqués / encaissés vérifiées.',
        'Complétez les renseignements manuels ou sélectionnez des équipes avec historique officiel football-data.org v4.',
      ],
    };
  } else {
    // Attaque / Défense relatives + forme légère + avantage domicile
    const homeAttackRaw = homeGF / leagueAvg;
    const homeDefRaw = homeGA / leagueAvg;
    const awayAttackRaw = awayGF / leagueAvg;
    const awayDefRaw = awayGA / leagueAvg;

    const formAdjH = homeTeam.formTrend.weightedScorePct !== null
      ? clamp(0.92 + (homeTeam.formTrend.weightedScorePct / 100) * 0.16, 0.92, 1.08)
      : 1.0;
    const formAdjA = awayTeam.formTrend.weightedScorePct !== null
      ? clamp(0.92 + (awayTeam.formTrend.weightedScorePct / 100) * 0.16, 0.92, 1.08)
      : 1.0;

    // Utiliser un léger bonus domicile uniquement si les moyennes ne viennent pas déjà exclusivement du split dom/ext
    const usingHomeSplit = Boolean(homeTeam.homeStats && homeTeam.homeStats.played >= 2);
    const usingAwaySplit = Boolean(awayTeam.awayStats && awayTeam.awayStats.played >= 2);
    const appliedHomeBoost = usingHomeSplit && usingAwaySplit ? 1.0 : homeAdvantageFactor;

    let lh = leagueAvg * homeAttackRaw * awayDefRaw * appliedHomeBoost * formAdjH;
    let la = leagueAvg * awayAttackRaw * homeDefRaw * formAdjA;

    // Ajustement léger H2H si ≥ 2 confrontations officielles
    if (dedupedH2H.length >= 2) {
      const h2hAvgTotal = h2hTotalGoals / dedupedH2H.length;
      const curTotal = lh + la;
      if (curTotal > 0.4) {
        const blendFactor = clamp(1 + 0.12 * ((h2hAvgTotal - curTotal) / curTotal), 0.9, 1.1);
        lh *= blendFactor;
        la *= blendFactor;
      }
    }

    const lambdaHome = round2(clamp(lh, 0.25, 4.5));
    const lambdaAway = round2(clamp(la, 0.2, 4.2));
    adjustedLambdaHome = lambdaHome;
    adjustedLambdaAway = lambdaAway;

    const MAX_G = 10;
    const rho = -0.08;
    let pH = 0;
    let pD = 0;
    let pA = 0;
    let pBtts = 0;
    const totalDist = new Array<number>(MAX_G * 2 + 1).fill(0);
    const grid: Array<{ h: number; a: number; p: number }> = [];

    for (let h = 0; h <= MAX_G; h += 1) {
      const ph = poissonPmf(lambdaHome, h);
      for (let a = 0; a <= MAX_G; a += 1) {
        const pa = poissonPmf(lambdaAway, a);
        const p = ph * pa * dixonColesTau(h, a, lambdaHome, lambdaAway, rho);
        if (h > a) pH += p;
        else if (h === a) pD += p;
        else pA += p;
        if (h > 0 && a > 0) pBtts += p;
        totalDist[h + a] += p;
        if (h <= 6 && a <= 6) grid.push({ h, a, p });
      }
    }
    const mass = pH + pD + pA || 1;
    const homeWinPct = round1((pH / mass) * 100);
    const drawPct = round1((pD / mass) * 100);
    const awayWinPct = round1(100 - homeWinPct - drawPct);

    const dc1X = round1(homeWinPct + drawPct);
    const dcX2 = round1(drawPct + awayWinPct);
    const dc12 = round1(homeWinPct + awayWinPct);
    const dcSorted = [
      { k: '1X' as const, v: dc1X },
      { k: 'X2' as const, v: dcX2 },
      { k: '12' as const, v: dc12 },
    ].sort((a, b) => b.v - a.v);

    const lines = [0.5, 1.5, 2.5, 3.5, 4.5, 5.5];
    const overUnderLines = lines.map((line) => {
      const cap = Math.floor(line);
      let underMass = 0;
      for (let g = 0; g <= cap && g < totalDist.length; g += 1) underMass += totalDist[g];
      const underPct = round1(clamp((underMass / mass) * 100, 0, 100));
      const overPct = round1(100 - underPct);
      return { line, overPct, underPct, checkSumPct: 100 };
    });

    const yesPct = round1(clamp((pBtts / mass) * 100, 0, 100));
    const noPct = round1(100 - yesPct);

    const exactScores = grid
      .sort((a, b) => b.p - a.p)
      .slice(0, 5)
      .map((cell) => ({
        score: `${cell.h} - ${cell.a}`,
        homeGoals: cell.h,
        awayGoals: cell.a,
        probabilityPct: round2((cell.p / mass) * 100),
      }));

    const edge = Math.abs(homeWinPct - awayWinPct);
    if (edge < 12) riskFlags.push('DUEL_SERRE');
    if ((homeTeam.regularityScorePct !== null && homeTeam.regularityScorePct < 40) ||
        (awayTeam.regularityScorePct !== null && awayTeam.regularityScorePct < 40)) {
      riskFlags.push('FORTE_VARIANCE');
    }

    const bestStraight = homeWinPct >= awayWinPct
      ? { label: `Victoire ${homeTeam.teamName}`, pct: homeWinPct }
      : { label: `Victoire ${awayTeam.teamName}`, pct: awayWinPct };
    const useDC = bestStraight.pct < 55 && dcSorted[0].v >= 72;
    const recommendedPick = useDC ? `Double Chance ${dcSorted[0].k}` : bestStraight.label;
    const recommendedPickPct = useDC ? dcSorted[0].v : bestStraight.pct;

    const minMatches = Math.min(homeTeam.recentMatches.length, awayTeam.recentMatches.length);
    let riskLevel: IntelRiskLevel = 'MODÉRÉ';
    if (minMatches < 3 || edge < 8) riskLevel = 'TRÈS ÉLEVÉ';
    else if (edge < 18 || minMatches < 5) riskLevel = 'ÉLEVÉ';
    else if (recommendedPickPct >= 66 && minMatches >= 5 && !riskFlags.includes('FORTE_VARIANCE')) {
      riskLevel = 'FAIBLE';
    }

    let verdict: IntelVerdict = 'PRUDENT';
    if (riskLevel === 'TRÈS ÉLEVÉ' || recommendedPickPct < 54) verdict = 'PASSER';
    else if (riskLevel === 'ÉLEVÉ' || recommendedPickPct < 60) verdict = 'TRÈS PRUDENT';
    else if (riskLevel === 'FAIBLE' && recommendedPickPct >= 66) verdict = 'JOUABLE';

    const justifications: string[] = [
      `Attaque / Défense estimées : λ(${homeTeam.teamName}) = ${lambdaHome} vs λ(${awayTeam.teamName}) = ${lambdaAway} (total attendu ${round2(lambdaHome + lambdaAway)} buts).`,
      homeAdvantageNote,
      `Forme récente : ${homeTeam.teamName} ${homeTeam.formTrend.weightedScorePct !== null ? `${homeTeam.formTrend.weightedScorePct}%` : 'INDISPONIBLE'} vs ${awayTeam.teamName} ${awayTeam.formTrend.weightedScorePct !== null ? `${awayTeam.formTrend.weightedScorePct}%` : 'INDISPONIBLE'}.`,
      dedupedH2H.length > 0
        ? `Confrontations directes : ${dedupedH2H.length} match(s) (${h2hHomeWins}V ${homeTeam.teamName} / ${h2hDraws}N / ${h2hAwayWins}V ${awayTeam.teamName}).`
        : 'Aucune confrontation directe vérifiée disponible (H2H neutre).',
    ];
    if (manualFieldsCount > 0) {
      justifications.push('Intègre des compléments manuels administrateur explicitement identifiés.');
    }

    predictions = {
      available: true,
      modelMethod: 'Poisson + correction Dixon-Coles (ρ=-0.08) + Forme + Dom/Ext + H2H',
      expectedGoals: { home: lambdaHome, away: lambdaAway, total: round2(lambdaHome + lambdaAway) },
      probabilities1N2: { homeWinPct, drawPct, awayWinPct, checkSumPct: round1(homeWinPct + drawPct + awayWinPct) },
      doubleChance: { dc1XPct: dc1X, dcX2Pct: dcX2, dc12Pct: dc12, bestChoice: dcSorted[0].k, bestPct: dcSorted[0].v },
      overUnderLines,
      btts: { yesPct, noPct, checkSumPct: 100 },
      exactScores,
      recommendedPick,
      recommendedPickPct,
      riskLevel,
      verdict,
      riskFlags,
      justifications,
    };
  }

  const dataMix: TeamIntelComparisonResult['engineIntegration']['dataMix'] =
    !predictions.available
      ? 'INSUFFICIENT'
      : autoFieldsCount > 0 && manualFieldsCount > 0
        ? 'AUTO_PLUS_MANUAL'
        : autoFieldsCount > 0
          ? 'AUTO_ONLY'
          : 'MANUAL_ONLY';

  return {
    available: predictions.available,
    insufficientData: !predictions.available,
    reason: predictions.available ? null : 'Moyennes offensives/défensives insuffisantes pour comparer les deux équipes.',
    generatedAtUtc: nowIso,
    competitionCode: homeTeam.competitionCode || awayTeam.competitionCode || null,
    competitionName: homeTeam.competitionName || awayTeam.competitionName || null,
    homeTeam,
    awayTeam,
    h2h: {
      totalMatches: dedupedH2H.length,
      homeWins: h2hHomeWins,
      draws: h2hDraws,
      awayWins: h2hAwayWins,
      avgTotalGoals: dedupedH2H.length > 0 ? round2(h2hTotalGoals / dedupedH2H.length) : null,
      bttsPct: dedupedH2H.length > 0 ? round1((h2hBtts / dedupedH2H.length) * 100) : null,
      over25Pct: dedupedH2H.length > 0 ? round1((h2hOver25 / dedupedH2H.length) * 100) : null,
      sourceKind: h2hSourceKind,
      matches: dedupedH2H.slice(0, 10),
    },
    comparison: {
      homeAttackRating: homeTeam.offensiveMetrics.strengthIndex,
      awayAttackRating: awayTeam.offensiveMetrics.strengthIndex,
      homeDefenseRating: homeTeam.defensiveMetrics.strengthIndex,
      awayDefenseRating: awayTeam.defensiveMetrics.strengthIndex,
      homeFormPct: homeTeam.formTrend.weightedScorePct,
      awayFormPct: awayTeam.formTrend.weightedScorePct,
      homeRegularityPct: homeTeam.regularityScorePct,
      awayRegularityPct: awayTeam.regularityScorePct,
      homeAdvantageFactor,
      homeAdvantageNote,
    },
    predictions,
    engineIntegration: {
      connected: true,
      dataMix,
      autoFieldsCount,
      manualFieldsCount,
      adjustedLambdaHome,
      adjustedLambdaAway,
      note: dataMix === 'AUTO_PLUS_MANUAL'
        ? 'Renseignements AUTO (football-data.org v4) enrichis avec des données MANUELLES admin et transmis aux moteurs DRABO73.'
        : dataMix === 'AUTO_ONLY'
          ? 'Renseignements 100% automatiques football-data.org v4 connectés aux moteurs DRABO73.'
          : dataMix === 'MANUAL_ONLY'
            ? 'Estimation calculée uniquement à partir des renseignements MANUELS vérifiés par l’administrateur.'
            : 'Données insuffisantes pour alimenter les moteurs VIP.',
    },
    disclaimer: DEFAULT_DISCLAIMER,
  };
}
