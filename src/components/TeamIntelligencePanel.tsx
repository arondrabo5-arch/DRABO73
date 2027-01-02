import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeftRight,
  Camera,
  CheckCircle2,
  Database,
  FlaskConical,
  Lock,
  Plus,
  RefreshCw,
  Search,
  Shield,
  ShieldAlert,
  Trash2,
  TrendingUp,
  Upload,
} from 'lucide-react';

type SourceKind = 'AUTO' | 'MANUAL' | 'UNAVAILABLE';

interface MatchSummaryOption {
  id: number;
  homeTeamName: string;
  homeTeamId?: number | null;
  awayTeamName: string;
  awayTeamId?: number | null;
  competitionCode?: string | null;
  competitionName?: string | null;
  utcDate?: string | null;
}

interface SearchTeamOption {
  id: number | null;
  key?: string;
  name: string;
  competitionCode?: string | null;
  competitionName?: string | null;
  sourceKind: 'AUTO' | 'MANUAL';
}

interface IntelMatchItem {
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

interface IntelH2HItem {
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

interface IntelSplitStats {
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

interface ManualTeamRecord {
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

interface ManualH2HRecord {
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

interface TeamIntelProfile {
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
    sourceKind: SourceKind;
    sourceLabel: string;
    updatedAtUtc: string | null;
  }>;
  standing: {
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
    sourceKind: SourceKind;
    sourceLabel: string;
    updatedAtUtc: string | null;
  };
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
    sourceKind: SourceKind;
  };
  defensiveMetrics: {
    avgGoalsAgainst: number | null;
    cleanSheetPct: number | null;
    conceding2PlusPct: number | null;
    goalsAgainstStdDev: number | null;
    strengthIndex: number | null;
    sourceKind: SourceKind;
  };
  formTrend: {
    letters: string[];
    weightedScorePct: number | null;
    sampleSize: number;
    sourceKind: SourceKind;
  };
  regularityScorePct: number | null;
  manualOverride: ManualTeamRecord | null;
  updatedAtUtc: string;
}

interface TeamIntelComparison {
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
    sourceKind: SourceKind;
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
    probabilities1N2: { homeWinPct: number; drawPct: number; awayWinPct: number; checkSumPct: number } | null;
    doubleChance: { dc1XPct: number; dcX2Pct: number; dc12Pct: number; bestChoice: '1X' | 'X2' | '12'; bestPct: number } | null;
    overUnderLines: Array<{ line: number; overPct: number; underPct: number; checkSumPct: number }>;
    btts: { yesPct: number; noPct: number; checkSumPct: number } | null;
    exactScores: Array<{ score: string; homeGoals: number; awayGoals: number; probabilityPct: number }>;
    recommendedPick: string | null;
    recommendedPickPct: number | null;
    riskLevel: 'FAIBLE' | 'MODÉRÉ' | 'ÉLEVÉ' | 'TRÈS ÉLEVÉ';
    verdict: 'JOUABLE' | 'PRUDENT' | 'TRÈS PRUDENT' | 'PASSER';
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

export interface TeamIntelligencePanelProps {
  apiBase: string;
  ownerToken: string | null;
  isOwnerAdmin: boolean;
  selectableMatches?: MatchSummaryOption[];
  initialHomeTeam?: { id?: number | null; name: string } | null;
  initialAwayTeam?: { id?: number | null; name: string } | null;
  initialCompetitionCode?: string | null;
  initialMatchId?: number | string | null;
  onOpenInLab?: (params: { matchId?: number | null; homeName: string; awayName: string; competitionCode?: string | null }) => void;
}

const COMPETITION_OPTIONS = [
  { code: '', label: 'Auto / Libre' },
  { code: 'PL', label: 'Premier League (PL)' },
  { code: 'FL1', label: 'Ligue 1 (FL1)' },
  { code: 'PD', label: 'La Liga (PD)' },
  { code: 'SA', label: 'Serie A (SA)' },
  { code: 'BL1', label: 'Bundesliga (BL1)' },
  { code: 'CL', label: 'Champions League (CL)' },
  { code: 'DED', label: 'Eredivisie (DED)' },
  { code: 'PPL', label: 'Primeira Liga (PPL)' },
];

function fmtVal(val: number | string | null | undefined, suffix = ''): string {
  if (val === null || val === undefined || val === '') return 'INDISPONIBLE';
  return `${val}${suffix}`;
}

function fmtDate(iso: string | null | undefined): string {
  if (!iso) return 'Date inconnue';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return 'Date inconnue';
  return d.toLocaleDateString('fr-FR', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function fmtDateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString('fr-FR', { day: '2-digit', month: '2-digit', hour: '2-digit', minute: '2-digit' });
}

function SourceBadge({ kind, label }: { kind: SourceKind; label?: string }) {
  if (kind === 'AUTO') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-emerald-500/15 text-emerald-300 border border-emerald-500/40">
        <CheckCircle2 className="w-3 h-3" />
        {label || 'AUTO'}
      </span>
    );
  }
  if (kind === 'MANUAL') {
    return (
      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-[#D4AF37]/20 text-[#F5D061] border border-[#D4AF37]/50">
        <Shield className="w-3 h-3" />
        {label || 'MANUEL'}
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold uppercase tracking-wide bg-zinc-800 text-zinc-400 border border-zinc-700">
      <AlertTriangle className="w-3 h-3" />
      {label || 'INDISPONIBLE'}
    </span>
  );
}

function riskBadgeClasses(level: TeamIntelComparison['predictions']['riskLevel']): string {
  if (level === 'FAIBLE') return 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40';
  if (level === 'MODÉRÉ') return 'bg-[#D4AF37]/20 text-[#F5D061] border-[#D4AF37]/40';
  if (level === 'ÉLEVÉ') return 'bg-orange-500/20 text-orange-300 border-orange-500/40';
  return 'bg-red-500/20 text-red-300 border-red-500/40';
}

function metricBarPct(value: number | null, max = 2.5): number {
  if (value === null || !Number.isFinite(value)) return 0;
  return Math.max(4, Math.min(100, Math.round((value / max) * 100)));
}

function FormDots({ letters }: { letters: string[] }) {
  if (!letters.length) {
    return <span className="text-xs text-zinc-500">INDISPONIBLE</span>;
  }
  return (
    <div className="flex flex-wrap gap-1">
      {letters.map((l, idx) => {
        const cls =
          l === 'V'
            ? 'bg-emerald-500/25 text-emerald-300 border-emerald-500/40'
            : l === 'N'
              ? 'bg-amber-500/25 text-amber-300 border-amber-500/40'
              : 'bg-red-500/25 text-red-300 border-red-500/40';
        return (
          <span key={idx} className={`w-5 h-5 inline-flex items-center justify-center rounded text-[10px] font-black border ${cls}`}>
            {l}
          </span>
        );
      })}
    </div>
  );
}

function TeamCard({ profile, sideLabel }: { profile: TeamIntelProfile; sideLabel: string }) {
  const splitRows = [
    { label: 'Global', data: profile.overallStats },
    { label: 'Domicile', data: profile.homeStats },
    { label: 'Extérieur', data: profile.awayStats },
  ];

  return (
    <div className="rounded-2xl border border-[#D4AF37]/25 bg-zinc-950/90 p-4 space-y-4">
      <div className="flex items-start justify-between gap-3 border-b border-zinc-800 pb-3">
        <div className="flex items-center gap-3 min-w-0">
          {profile.crestUrl ? (
            <img src={profile.crestUrl} alt={profile.teamName} className="w-10 h-10 object-contain rounded-lg bg-zinc-900 p-1 border border-zinc-800" />
          ) : (
            <div className="w-10 h-10 rounded-lg bg-[#D4AF37]/10 border border-[#D4AF37]/30 flex items-center justify-center text-[#D4AF37] font-black text-sm shrink-0">
              {profile.teamName.slice(0, 2).toUpperCase()}
            </div>
          )}
          <div className="min-w-0">
            <div className="text-[10px] font-bold uppercase tracking-widest text-[#D4AF37]/80">{sideLabel}</div>
            <h3 className="text-base font-black text-white truncate">{profile.teamName}</h3>
            <div className="text-[11px] text-zinc-400 truncate">
              {profile.competitionName || profile.competitionCode || 'Championnat non précisé'}
            </div>
          </div>
        </div>
        <div className="flex flex-col items-end gap-1 shrink-0">
          <span
            className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${
              profile.dataAvailability === 'COMPLET'
                ? 'bg-emerald-500/15 text-emerald-300 border-emerald-500/40'
                : profile.dataAvailability === 'PARTIEL'
                  ? 'bg-amber-500/15 text-amber-300 border-amber-500/40'
                  : 'bg-zinc-800 text-zinc-400 border-zinc-700'
            }`}
          >
            {profile.dataAvailability}
          </span>
          <span className="text-[10px] text-zinc-500">MàJ {fmtDateTime(profile.updatedAtUtc)}</span>
        </div>
      </div>

      {/* Classement */}
      <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-2">
        <div className="flex items-center justify-between gap-2">
          <span className="text-xs font-bold text-[#F5D061] uppercase tracking-wide">Classement</span>
          <SourceBadge kind={profile.standing.sourceKind} label={profile.standing.sourceKind === 'AUTO' ? 'AUTO' : profile.standing.sourceKind === 'MANUAL' ? 'MANUEL' : 'INDISPONIBLE'} />
        </div>
        {profile.standing.position !== null || profile.standing.points !== null ? (
          <div className="grid grid-cols-4 gap-2 text-center">
            <div className="rounded-lg bg-zinc-950 p-2 border border-zinc-800">
              <div className="text-[10px] text-zinc-500">Rang</div>
              <div className="text-sm font-black text-white">{fmtVal(profile.standing.position, 'e')}</div>
            </div>
            <div className="rounded-lg bg-zinc-950 p-2 border border-zinc-800">
              <div className="text-[10px] text-zinc-500">Pts</div>
              <div className="text-sm font-black text-[#F5D061]">{fmtVal(profile.standing.points)}</div>
            </div>
            <div className="rounded-lg bg-zinc-950 p-2 border border-zinc-800">
              <div className="text-[10px] text-zinc-500">V/N/D</div>
              <div className="text-xs font-bold text-zinc-200">
                {profile.standing.won !== null && profile.standing.draw !== null && profile.standing.lost !== null
                  ? `${profile.standing.won}/${profile.standing.draw}/${profile.standing.lost}`
                  : 'INDISP.'}
              </div>
            </div>
            <div className="rounded-lg bg-zinc-950 p-2 border border-zinc-800">
              <div className="text-[10px] text-zinc-500">Diff.</div>
              <div className="text-sm font-black text-zinc-200">
                {profile.standing.goalDifference !== null
                  ? `${profile.standing.goalDifference > 0 ? '+' : ''}${profile.standing.goalDifference}`
                  : 'INDISP.'}
              </div>
            </div>
          </div>
        ) : (
          <div className="text-xs text-zinc-500 italic">Classement indisponible (non fourni automatiquement ni saisi manuellement).</div>
        )}
      </div>

      {/* Forme & Régularité */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
        <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-1.5">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-bold text-zinc-300">Forme récente ({profile.formTrend.sampleSize}M)</span>
            <SourceBadge kind={profile.formTrend.sourceKind} />
          </div>
          <FormDots letters={profile.formTrend.letters} />
          <div className="text-[11px] text-zinc-400">
            Score pondéré : <strong className="text-white">{fmtVal(profile.formTrend.weightedScorePct, '%')}</strong>
          </div>
        </div>
        <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-1.5">
          <span className="text-[11px] font-bold text-zinc-300 block">Régularité & Indices</span>
          <div className="text-xs text-zinc-300 flex justify-between">
            <span>Régularité</span>
            <strong className="text-[#F5D061]">{fmtVal(profile.regularityScorePct, '%')}</strong>
          </div>
          <div className="text-xs text-zinc-300 flex justify-between">
            <span>Force offensive</span>
            <strong className="text-emerald-300">{fmtVal(profile.offensiveMetrics.strengthIndex)}</strong>
          </div>
          <div className="text-xs text-zinc-300 flex justify-between">
            <span>Force défensive</span>
            <strong className="text-sky-300">{fmtVal(profile.defensiveMetrics.strengthIndex)}</strong>
          </div>
        </div>
      </div>

      {/* Domicile / Extérieur */}
      <div className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-2">
        <div className="text-xs font-bold text-[#F5D061] uppercase tracking-wide">Performances Domicile / Extérieur</div>
        <div className="overflow-x-auto">
          <table className="w-full text-[11px]">
            <thead>
              <tr className="text-zinc-500 border-b border-zinc-800">
                <th className="text-left py-1 pr-2">Split</th>
                <th className="text-center py-1 px-1">MJ</th>
                <th className="text-center py-1 px-1">BP/M</th>
                <th className="text-center py-1 px-1">BC/M</th>
                <th className="text-center py-1 px-1">BTTS</th>
                <th className="text-center py-1 pl-1">+2.5</th>
              </tr>
            </thead>
            <tbody>
              {splitRows.map((row) => (
                <tr key={row.label} className="border-b border-zinc-800/50 last:border-0 text-zinc-200">
                  <td className="py-1.5 pr-2 font-semibold">{row.label}</td>
                  <td className="py-1.5 px-1 text-center">{row.data ? row.data.played : '—'}</td>
                  <td className="py-1.5 px-1 text-center text-emerald-300 font-bold">{fmtVal(row.data?.avgGoalsFor)}</td>
                  <td className="py-1.5 px-1 text-center text-rose-300 font-bold">{fmtVal(row.data?.avgGoalsAgainst)}</td>
                  <td className="py-1.5 px-1 text-center">{fmtVal(row.data?.bttsPct, '%')}</td>
                  <td className="py-1.5 pl-1 text-center">{fmtVal(row.data?.over25Pct, '%')}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Statistiques offensives & défensives */}
      <div className="grid grid-cols-2 gap-2 text-[11px]">
        <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-2.5 space-y-1">
          <div className="font-bold text-emerald-300">Attaque</div>
          <div className="flex justify-between text-zinc-300"><span>Moy. buts/m</span><strong>{fmtVal(profile.offensiveMetrics.avgGoalsFor)}</strong></div>
          <div className="flex justify-between text-zinc-300"><span>Marque dans</span><strong>{fmtVal(profile.offensiveMetrics.scoringFrequencyPct, '%')}</strong></div>
          <div className="flex justify-between text-zinc-300"><span>≥ 2 buts</span><strong>{fmtVal(profile.offensiveMetrics.over15ForPct, '%')}</strong></div>
        </div>
        <div className="rounded-xl bg-zinc-900/60 border border-zinc-800 p-2.5 space-y-1">
          <div className="font-bold text-sky-300">Défense</div>
          <div className="flex justify-between text-zinc-300"><span>Encaissés/m</span><strong>{fmtVal(profile.defensiveMetrics.avgGoalsAgainst)}</strong></div>
          <div className="flex justify-between text-zinc-300"><span>Clean sheet</span><strong>{fmtVal(profile.defensiveMetrics.cleanSheetPct, '%')}</strong></div>
          <div className="flex justify-between text-zinc-300"><span>Encaisse ≥ 2</span><strong>{fmtVal(profile.defensiveMetrics.conceding2PlusPct, '%')}</strong></div>
        </div>
      </div>

      {/* Notes manuelles admin */}
      {(profile.manualOverride?.injuriesSummary || profile.manualOverride?.notes) && (
        <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/40 p-3 space-y-1 text-xs">
          <div className="flex items-center justify-between gap-2">
            <span className="font-bold text-[#F5D061]">Complément manuel administrateur</span>
            <SourceBadge kind="MANUAL" />
          </div>
          {profile.manualOverride.injuriesSummary && (
            <p className="text-zinc-200"><strong className="text-amber-200">Absents / Blessures :</strong> {profile.manualOverride.injuriesSummary}</p>
          )}
          {profile.manualOverride.notes && (
            <p className="text-zinc-300">{profile.manualOverride.notes}</p>
          )}
        </div>
      )}

      {/* 5–10 derniers matchs */}
      <div className="space-y-1.5">
        <div className="text-xs font-bold text-zinc-300">Derniers matchs ({profile.recentMatches.length})</div>
        {profile.recentMatches.length === 0 ? (
          <div className="text-xs text-zinc-500 italic rounded-lg bg-zinc-900/50 border border-zinc-800 p-2.5">
            Aucun match officiel récent disponible.
          </div>
        ) : (
          <div className="space-y-1 max-h-56 overflow-y-auto pr-1">
            {profile.recentMatches.map((m) => (
              <div key={m.id} className="flex items-center justify-between gap-2 text-[11px] rounded-lg bg-zinc-900/70 border border-zinc-800/80 px-2.5 py-1.5">
                <div className="flex items-center gap-2 min-w-0">
                  <span
                    className={`w-5 h-5 shrink-0 inline-flex items-center justify-center rounded font-black text-[10px] border ${
                      m.result === 'V'
                        ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                        : m.result === 'N'
                          ? 'bg-amber-500/20 text-amber-300 border-amber-500/40'
                          : 'bg-red-500/20 text-red-300 border-red-500/40'
                    }`}
                  >
                    {m.result}
                  </span>
                  <div className="min-w-0">
                    <div className="text-zinc-200 font-semibold truncate">
                      {m.venue === 'HOME' ? 'Dom.' : m.venue === 'AWAY' ? 'Ext.' : 'Neutre'} vs {m.opponentName}
                    </div>
                    <div className="text-[10px] text-zinc-500 truncate">{fmtDate(m.dateUtc)} • {m.competition || 'Compétition'}</div>
                  </div>
                </div>
                <div className="flex items-center gap-1.5 shrink-0">
                  <span className="font-black text-white">{m.teamGoals}-{m.opponentGoals}</span>
                  <SourceBadge kind={m.sourceKind} />
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Sources */}
      <div className="pt-2 border-t border-zinc-800/80 space-y-1">
        <div className="text-[10px] uppercase tracking-wider font-bold text-zinc-500">Traçabilité des sources</div>
        {profile.sourcesSummary.map((s) => (
          <div key={s.section} className="flex items-center justify-between gap-2 text-[10px] text-zinc-400">
            <span className="truncate">{s.section} : {s.sourceLabel}</span>
            <SourceBadge kind={s.sourceKind} />
          </div>
        ))}
      </div>
    </div>
  );
}

export const TeamIntelligencePanel: React.FC<TeamIntelligencePanelProps> = ({
  apiBase,
  ownerToken,
  isOwnerAdmin,
  selectableMatches = [],
  initialHomeTeam,
  initialAwayTeam,
  initialCompetitionCode,
  initialMatchId,
  onOpenInLab,
}) => {
  const [subTab, setSubTab] = useState<'compare' | 'manual'>('compare');

  // Sélection équipes
  const [selectedMatchId, setSelectedMatchId] = useState<string>(initialMatchId ? String(initialMatchId) : '');
  const [homeName, setHomeName] = useState(initialHomeTeam?.name || '');
  const [homeId, setHomeId] = useState<string>(initialHomeTeam?.id ? String(initialHomeTeam.id) : '');
  const [awayName, setAwayName] = useState(initialAwayTeam?.name || '');
  const [awayId, setAwayId] = useState<string>(initialAwayTeam?.id ? String(initialAwayTeam.id) : '');
  const [competitionCode, setCompetitionCode] = useState(initialCompetitionCode || '');
  const [matchLimit, setMatchLimit] = useState<number>(10);

  // Recherche équipes
  const [searchSide, setSearchSide] = useState<'home' | 'away'>('home');
  const [searchQuery, setSearchQuery] = useState('');
  const [searchLoading, setSearchLoading] = useState(false);
  const [searchResults, setSearchResults] = useState<SearchTeamOption[]>([]);
  const [searchWarning, setSearchWarning] = useState<string | null>(null);

  // Résultat comparaison
  const [comparing, setComparing] = useState(false);
  const [compareError, setCompareError] = useState<string | null>(null);
  const [compareWarnings, setCompareWarnings] = useState<string[]>([]);
  const [comparison, setComparison] = useState<TeamIntelComparison | null>(null);

  // Analyse par capture d'écran (OCR Render existant)
  const screenshotInputRef = useRef<HTMLInputElement | null>(null);
  const [ocrPreviewUrl, setOcrPreviewUrl] = useState<string | null>(null);
  const [ocrBase64, setOcrBase64] = useState<string | null>(null);
  const [ocrMimeType, setOcrMimeType] = useState<string>('image/jpeg');
  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrError, setOcrError] = useState<string | null>(null);
  const [ocrMeta, setOcrMeta] = useState<{
    homeTeam: string;
    awayTeam: string;
    competition: string | null;
    competitionCodeHint: string | null;
    matchDate: string | null;
    visibleScore: string | null;
    certainty: 'HIGH' | 'MEDIUM' | 'LOW';
    confidencePct: number;
    warnings: string[];
    model: string | null;
    fromCache: boolean;
    needsConfirmation: boolean;
    matchedHomeId: number | null;
    matchedAwayId: number | null;
    matchedFixtureId: number | null;
  } | null>(null);

  // Stockage manuel admin
  const [manualTeams, setManualTeams] = useState<ManualTeamRecord[]>([]);
  const [manualH2H, setManualH2H] = useState<ManualH2HRecord[]>([]);
  const [manualStatusMsg, setManualStatusMsg] = useState<string | null>(null);
  const [manualError, setManualError] = useState<string | null>(null);
  const [savingManual, setSavingManual] = useState(false);

  // Formulaire équipe manuelle
  const [formTeamName, setFormTeamName] = useState('');
  const [formTeamId, setFormTeamId] = useState('');
  const [formCompCode, setFormCompCode] = useState('');
  const [formPosition, setFormPosition] = useState('');
  const [formPoints, setFormPoints] = useState('');
  const [formPlayed, setFormPlayed] = useState('');
  const [formWon, setFormWon] = useState('');
  const [formDraw, setFormDraw] = useState('');
  const [formLost, setFormLost] = useState('');
  const [formGF, setFormGF] = useState('');
  const [formGA, setFormGA] = useState('');
  const [formAvgGF, setFormAvgGF] = useState('');
  const [formAvgGA, setFormAvgGA] = useState('');
  const [formInjuries, setFormInjuries] = useState('');
  const [formNotes, setFormNotes] = useState('');
  const [formSourceRef, setFormSourceRef] = useState('');
  const [formMatches, setFormMatches] = useState<Array<{ opponentName: string; venue: 'HOME' | 'AWAY' | 'NEUTRAL'; teamGoals: string; opponentGoals: string; dateUtc: string }>>([
    { opponentName: '', venue: 'HOME', teamGoals: '', opponentGoals: '', dateUtc: '' },
  ]);

  // Formulaire H2H manuel
  const [h2hTeamA, setH2hTeamA] = useState('');
  const [h2hTeamB, setH2hTeamB] = useState('');
  const [h2hSourceRef, setH2hSourceRef] = useState('');
  const [h2hRows, setH2hRows] = useState<Array<{ dateUtc: string; competition: string; homeTeamName: string; awayTeamName: string; homeGoals: string; awayGoals: string }>>([
    { dateUtc: '', competition: '', homeTeamName: '', awayTeamName: '', homeGoals: '', awayGoals: '' },
  ]);

  const baseUrl = useMemo(() => apiBase.replace(/\/+$/, ''), [apiBase]);

  const loadManualList = useCallback(async () => {
    try {
      const headers: Record<string, string> = {};
      if (ownerToken) headers.Authorization = `Bearer ${ownerToken}`;
      const resp = await fetch(`${baseUrl}/api/team-intel/manual`, { headers });
      const data = await resp.json();
      if (resp.ok && data?.success) {
        setManualTeams(Array.isArray(data.teams) ? data.teams : []);
        setManualH2H(Array.isArray(data.h2h) ? data.h2h : []);
      }
    } catch {
      // ignore non-fatal initial load error
    }
  }, [baseUrl, ownerToken]);

  useEffect(() => {
    loadManualList();
  }, [loadManualList]);

  useEffect(() => {
    if (initialHomeTeam?.name) {
      setHomeName(initialHomeTeam.name);
      setHomeId(initialHomeTeam.id ? String(initialHomeTeam.id) : '');
    }
    if (initialAwayTeam?.name) {
      setAwayName(initialAwayTeam.name);
      setAwayId(initialAwayTeam.id ? String(initialAwayTeam.id) : '');
    }
    if (initialCompetitionCode !== undefined && initialCompetitionCode !== null) {
      setCompetitionCode(initialCompetitionCode);
    }
    if (initialMatchId) {
      setSelectedMatchId(String(initialMatchId));
    }
  }, [initialHomeTeam?.name, initialHomeTeam?.id, initialAwayTeam?.name, initialAwayTeam?.id, initialCompetitionCode, initialMatchId]);

  const runComparison = useCallback(async (refresh = false) => {
    if (!homeName.trim() && !homeId.trim()) {
      setCompareError('Renseignez au moins le nom ou l’identifiant de l’équipe domicile.');
      return;
    }
    if (!awayName.trim() && !awayId.trim()) {
      setCompareError('Renseignez au moins le nom ou l’identifiant de l’équipe extérieure.');
      return;
    }
    setComparing(true);
    setCompareError(null);
    setCompareWarnings([]);
    try {
      const qs = new URLSearchParams();
      if (homeId.trim()) qs.set('homeId', homeId.trim());
      if (awayId.trim()) qs.set('awayId', awayId.trim());
      if (homeName.trim()) qs.set('homeName', homeName.trim());
      if (awayName.trim()) qs.set('awayName', awayName.trim());
      if (competitionCode.trim()) qs.set('competition', competitionCode.trim());
      if (selectedMatchId.trim()) qs.set('matchId', selectedMatchId.trim());
      qs.set('limit', String(matchLimit));
      if (refresh) qs.set('refresh', '1');

      const resp = await fetch(`${baseUrl}/api/team-intel/compare?${qs.toString()}`);
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setCompareError(data?.message || `Erreur HTTP ${resp.status} lors de la comparaison.`);
        return;
      }
      setComparison(data.comparison);
      setCompareWarnings(Array.isArray(data.warnings) ? data.warnings : []);
    } catch (err: any) {
      setCompareError(err?.message || 'Erreur réseau lors de la comparaison des équipes.');
    } finally {
      setComparing(false);
    }
  }, [apiBase, awayId, awayName, baseUrl, competitionCode, homeId, homeName, matchLimit, selectedMatchId]);

  const runComparisonWithOverride = useCallback(async (params: {
    hId?: string;
    aId?: string;
    hName: string;
    aName: string;
    comp?: string;
    mId?: string;
    refresh?: boolean;
  }) => {
    setComparing(true);
    setCompareError(null);
    setCompareWarnings([]);
    try {
      const qs = new URLSearchParams();
      if (params.hId) qs.set('homeId', params.hId);
      if (params.aId) qs.set('awayId', params.aId);
      if (params.hName.trim()) qs.set('homeName', params.hName.trim());
      if (params.aName.trim()) qs.set('awayName', params.aName.trim());
      if (params.comp) qs.set('competition', params.comp);
      if (params.mId) qs.set('matchId', params.mId);
      qs.set('limit', String(matchLimit));
      if (params.refresh) qs.set('refresh', '1');
      const resp = await fetch(`${baseUrl}/api/team-intel/compare?${qs.toString()}`);
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setCompareError(data?.message || `Erreur HTTP ${resp.status} lors de la comparaison.`);
        return;
      }
      setComparison(data.comparison);
      setCompareWarnings(Array.isArray(data.warnings) ? data.warnings : []);
    } catch (err: any) {
      setCompareError(err?.message || 'Erreur réseau lors de la comparaison des équipes.');
    } finally {
      setComparing(false);
    }
  }, [baseUrl, matchLimit]);

  const compressImageToBase64 = useCallback(async (file: File): Promise<{ base64: string; mimeType: string; dataUrl: string }> => {
    const allowed = new Set(['image/png', 'image/jpeg', 'image/webp']);
    if (!allowed.has(file.type)) {
      throw new Error('Format non pris en charge. Utilisez PNG, JPG ou WebP.');
    }
    if (file.size > 6 * 1024 * 1024) {
      throw new Error('Image trop volumineuse (max 6 Mo).');
    }
    const rawDataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => resolve(String(reader.result || ''));
      reader.onerror = () => reject(new Error('Impossible de lire le fichier image.'));
      reader.readAsDataURL(file);
    });
    return await new Promise((resolve) => {
      const img = new Image();
      img.onload = () => {
        const maxDim = 1400;
        let w = img.width;
        let h = img.height;
        if (w > maxDim || h > maxDim) {
          const ratio = Math.min(maxDim / w, maxDim / h);
          w = Math.max(1, Math.round(w * ratio));
          h = Math.max(1, Math.round(h * ratio));
        }
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) {
          const b64 = rawDataUrl.split(',')[1] || '';
          resolve({ base64: b64, mimeType: file.type, dataUrl: rawDataUrl });
          return;
        }
        ctx.drawImage(img, 0, 0, w, h);
        const outUrl = canvas.toDataURL('image/jpeg', 0.85);
        resolve({ base64: outUrl.split(',')[1] || '', mimeType: 'image/jpeg', dataUrl: outUrl });
      };
      img.onerror = () => {
        const b64 = rawDataUrl.split(',')[1] || '';
        resolve({ base64: b64, mimeType: file.type, dataUrl: rawDataUrl });
      };
      img.src = rawDataUrl;
    });
  }, []);

  const executeTeamIntelOcr = useCallback(async (imgB64: string, mime: string, forceRefresh = false) => {
    setOcrLoading(true);
    setOcrError(null);
    setOcrMeta(null);
    try {
      const resp = await fetch(`${baseUrl}/api/analyses/screenshot`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          imageBase64: imgB64,
          mimeType: mime,
          autoAnalyze: false,
          forceRefresh,
        }),
      });
      const data = await resp.json();
      if (!resp.ok || data?.success === false) {
        const retryMsg = data?.retryAfterSeconds ? ` (réessayez dans ${data.retryAfterSeconds}s)` : '';
        setOcrError((data?.message || `Échec OCR (HTTP ${resp.status}).`) + retryMsg);
        return;
      }
      const ext = data?.extracted || {};
      const hRaw = String(ext.homeTeam || '').trim();
      const aRaw = String(ext.awayTeam || '').trim();
      if (!hRaw || !aRaw) {
        setOcrError('Les deux équipes ne sont pas lisibles avec certitude sur cette capture. Saisissez-les manuellement ou importez une image plus nette.');
        return;
      }

      const certainty: 'HIGH' | 'MEDIUM' | 'LOW' =
        ext.homeAwayCertainty === 'HIGH' || ext.homeAwayCertainty === 'MEDIUM' ? ext.homeAwayCertainty : 'LOW';
      const confidencePct = typeof ext.extractionConfidencePct === 'number' ? ext.extractionConfidencePct : 0;

      // Recherche automatique des IDs réels sur football-data.org v4
      const [hSearch, aSearch] = await Promise.all([
        fetch(`${baseUrl}/api/team-intel/search?q=${encodeURIComponent(hRaw)}&limit=5`).then((r) => r.json()).catch(() => null),
        fetch(`${baseUrl}/api/team-intel/search?q=${encodeURIComponent(aRaw)}&limit=5`).then((r) => r.json()).catch(() => null),
      ]);
      const hAuto = Array.isArray(hSearch?.teams) ? hSearch.teams[0] : null;
      const aAuto = Array.isArray(aSearch?.teams) ? aSearch.teams[0] : null;

      const resolvedHomeName = hAuto?.name || hRaw;
      const resolvedAwayName = aAuto?.name || aRaw;
      const resolvedHomeId: number | null = typeof hAuto?.id === 'number' ? hAuto.id : null;
      const resolvedAwayId: number | null = typeof aAuto?.id === 'number' ? aAuto.id : null;
      const resolvedComp = String(ext.competitionCodeHint || hAuto?.competitionCode || aAuto?.competitionCode || '').toUpperCase();

      // Match officiel correspondant si présent dans les matchs chargés
      const hNorm = resolvedHomeName.toLowerCase();
      const aNorm = resolvedAwayName.toLowerCase();
      const matchedFixture = selectableMatches.find((m) => {
        const mh = m.homeTeamName.toLowerCase();
        const ma = m.awayTeamName.toLowerCase();
        return (mh.includes(hRaw.toLowerCase()) || hNorm.includes(mh)) &&
               (ma.includes(aRaw.toLowerCase()) || aNorm.includes(ma));
      }) || null;

      const finalHomeId = matchedFixture?.homeTeamId ?? resolvedHomeId;
      const finalAwayId = matchedFixture?.awayTeamId ?? resolvedAwayId;
      const finalComp = matchedFixture?.competitionCode || resolvedComp || '';
      const needsConfirmation = certainty !== 'HIGH' || confidencePct < 80 || !finalHomeId || !finalAwayId;

      setHomeName(resolvedHomeName);
      setAwayName(resolvedAwayName);
      setHomeId(finalHomeId ? String(finalHomeId) : '');
      setAwayId(finalAwayId ? String(finalAwayId) : '');
      if (finalComp) setCompetitionCode(finalComp);
      if (matchedFixture?.id) setSelectedMatchId(String(matchedFixture.id));

      setOcrMeta({
        homeTeam: resolvedHomeName,
        awayTeam: resolvedAwayName,
        competition: ext.competition || matchedFixture?.competitionName || null,
        competitionCodeHint: finalComp || null,
        matchDate: ext.matchDate || null,
        visibleScore: ext.visibleScore || null,
        certainty,
        confidencePct,
        warnings: Array.isArray(ext.warnings) ? ext.warnings : [],
        model: data?.model || null,
        fromCache: Boolean(data?.fromCache),
        needsConfirmation,
        matchedHomeId: finalHomeId,
        matchedAwayId: finalAwayId,
        matchedFixtureId: matchedFixture?.id ?? null,
      });

      if (!needsConfirmation) {
        await runComparisonWithOverride({
          hId: finalHomeId ? String(finalHomeId) : undefined,
          aId: finalAwayId ? String(finalAwayId) : undefined,
          hName: resolvedHomeName,
          aName: resolvedAwayName,
          comp: finalComp || undefined,
          mId: matchedFixture?.id ? String(matchedFixture.id) : undefined,
        });
      }
    } catch (err: any) {
      setOcrError(err?.message || 'Erreur réseau lors de la lecture OCR.');
    } finally {
      setOcrLoading(false);
    }
  }, [baseUrl, runComparisonWithOverride, selectableMatches]);

  const handleScreenshotSelected = useCallback(async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = '';
    if (!file) return;
    setOcrError(null);
    try {
      const { base64, mimeType, dataUrl } = await compressImageToBase64(file);
      setOcrPreviewUrl(dataUrl);
      setOcrBase64(base64);
      setOcrMimeType(mimeType);
      await executeTeamIntelOcr(base64, mimeType, false);
    } catch (err: any) {
      setOcrError(err?.message || 'Impossible de préparer la capture.');
    }
  }, [compressImageToBase64, executeTeamIntelOcr]);

  const handleSearchTeams = useCallback(async () => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setSearchWarning('Saisissez au moins 2 caractères pour rechercher une équipe.');
      return;
    }
    setSearchLoading(true);
    setSearchWarning(null);
    try {
      const resp = await fetch(`${baseUrl}/api/team-intel/search?q=${encodeURIComponent(q)}&limit=10`);
      const data = await resp.json();
      const autoList: SearchTeamOption[] = Array.isArray(data?.teams)
        ? data.teams.map((t: any) => ({
            id: t.id ?? null,
            name: t.name,
            competitionCode: t.competitionCode || null,
            competitionName: t.competitionName || null,
            sourceKind: 'AUTO' as const,
          }))
        : [];
      const manualList: SearchTeamOption[] = Array.isArray(data?.manualMatches)
        ? data.manualMatches.map((m: any) => ({
            id: m.id ?? null,
            key: m.key,
            name: m.name,
            competitionCode: m.competitionCode || null,
            competitionName: m.competitionName || null,
            sourceKind: 'MANUAL' as const,
          }))
        : [];
      setSearchResults([...manualList, ...autoList]);
      if (data?.warning) setSearchWarning(data.warning);
    } catch {
      setSearchWarning('Recherche momentanément indisponible.');
    } finally {
      setSearchLoading(false);
    }
  }, [baseUrl, searchQuery]);

  const applySelectedMatch = (matchIdStr: string) => {
    setSelectedMatchId(matchIdStr);
    const found = selectableMatches.find((m) => String(m.id) === matchIdStr);
    if (!found) return;
    setHomeName(found.homeTeamName);
    setHomeId(found.homeTeamId ? String(found.homeTeamId) : '');
    setAwayName(found.awayTeamName);
    setAwayId(found.awayTeamId ? String(found.awayTeamId) : '');
    setCompetitionCode(found.competitionCode || '');
  };

  const handleSaveManualTeam = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerToken) {
      setManualError('Authentification administrateur (Bearer token) requise.');
      return;
    }
    setSavingManual(true);
    setManualError(null);
    setManualStatusMsg(null);
    try {
      const payload = {
        teamName: formTeamName.trim(),
        teamId: formTeamId.trim() ? Number(formTeamId.trim()) : null,
        competitionCode: formCompCode.trim().toUpperCase() || null,
        standing: {
          position: formPosition !== '' ? Number(formPosition) : null,
          points: formPoints !== '' ? Number(formPoints) : null,
          playedGames: formPlayed !== '' ? Number(formPlayed) : null,
          won: formWon !== '' ? Number(formWon) : null,
          draw: formDraw !== '' ? Number(formDraw) : null,
          lost: formLost !== '' ? Number(formLost) : null,
          goalsFor: formGF !== '' ? Number(formGF) : null,
          goalsAgainst: formGA !== '' ? Number(formGA) : null,
        },
        manualStats: {
          avgGoalsFor: formAvgGF !== '' ? Number(formAvgGF) : null,
          avgGoalsAgainst: formAvgGA !== '' ? Number(formAvgGA) : null,
        },
        recentMatches: formMatches
          .filter((r) => r.opponentName.trim() && r.teamGoals !== '' && r.opponentGoals !== '')
          .map((r) => ({
            dateUtc: r.dateUtc || null,
            opponentName: r.opponentName.trim(),
            venue: r.venue,
            teamGoals: Number(r.teamGoals),
            opponentGoals: Number(r.opponentGoals),
          })),
        injuriesSummary: formInjuries.trim() || null,
        notes: formNotes.trim() || null,
        sourceReference: formSourceRef.trim() || 'Saisie manuelle admin ARON73',
      };

      const resp = await fetch(`${baseUrl}/api/team-intel/manual`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setManualError(data?.message || `Erreur HTTP ${resp.status}.`);
        return;
      }
      setManualStatusMsg(data.message || 'Renseignements manuels enregistrés.');
      await loadManualList();
    } catch (err: any) {
      setManualError(err?.message || 'Erreur lors de la sauvegarde.');
    } finally {
      setSavingManual(false);
    }
  };

  const handleDeleteManualTeam = async (key: string) => {
    if (!ownerToken) return;
    setManualError(null);
    setManualStatusMsg(null);
    try {
      const resp = await fetch(`${baseUrl}/api/team-intel/manual/${encodeURIComponent(key)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setManualError(data?.message || 'Suppression impossible.');
        return;
      }
      setManualStatusMsg('Fiche manuelle supprimée.');
      await loadManualList();
    } catch {
      setManualError('Erreur réseau lors de la suppression.');
    }
  };

  const handleSaveManualH2H = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ownerToken) return;
    setSavingManual(true);
    setManualError(null);
    setManualStatusMsg(null);
    try {
      const payload = {
        teamAName: h2hTeamA.trim(),
        teamBName: h2hTeamB.trim(),
        sourceReference: h2hSourceRef.trim() || 'Saisie manuelle admin ARON73',
        matches: h2hRows
          .filter((r) => r.homeGoals !== '' && r.awayGoals !== '')
          .map((r) => ({
            dateUtc: r.dateUtc || null,
            competition: r.competition.trim() || null,
            homeTeamName: r.homeTeamName.trim() || h2hTeamA.trim(),
            awayTeamName: r.awayTeamName.trim() || h2hTeamB.trim(),
            homeGoals: Number(r.homeGoals),
            awayGoals: Number(r.awayGoals),
          })),
      };
      const resp = await fetch(`${baseUrl}/api/team-intel/manual/h2h`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${ownerToken}`,
        },
        body: JSON.stringify(payload),
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setManualError(data?.message || `Erreur HTTP ${resp.status}.`);
        return;
      }
      setManualStatusMsg(data.message || 'H2H manuel enregistré.');
      await loadManualList();
    } catch (err: any) {
      setManualError(err?.message || 'Erreur lors de la sauvegarde H2H.');
    } finally {
      setSavingManual(false);
    }
  };

  const handleDeleteManualH2H = async (pairKey: string) => {
    if (!ownerToken) return;
    try {
      const resp = await fetch(`${baseUrl}/api/team-intel/manual/h2h/${encodeURIComponent(pairKey)}`, {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${ownerToken}` },
      });
      const data = await resp.json();
      if (!resp.ok || !data?.success) {
        setManualError(data?.message || 'Suppression H2H impossible.');
        return;
      }
      setManualStatusMsg('Confrontations H2H manuelles supprimées.');
      await loadManualList();
    } catch {
      setManualError('Erreur réseau lors de la suppression H2H.');
    }
  };

  const loadOverrideIntoForm = (rec: ManualTeamRecord) => {
    setFormTeamName(rec.teamName);
    setFormTeamId(rec.teamId ? String(rec.teamId) : '');
    setFormCompCode(rec.competitionCode || '');
    setFormPosition(rec.standing?.position !== null && rec.standing?.position !== undefined ? String(rec.standing.position) : '');
    setFormPoints(rec.standing?.points !== null && rec.standing?.points !== undefined ? String(rec.standing.points) : '');
    setFormPlayed(rec.standing?.playedGames !== null && rec.standing?.playedGames !== undefined ? String(rec.standing.playedGames) : '');
    setFormWon(rec.standing?.won !== null && rec.standing?.won !== undefined ? String(rec.standing.won) : '');
    setFormDraw(rec.standing?.draw !== null && rec.standing?.draw !== undefined ? String(rec.standing.draw) : '');
    setFormLost(rec.standing?.lost !== null && rec.standing?.lost !== undefined ? String(rec.standing.lost) : '');
    setFormGF(rec.standing?.goalsFor !== null && rec.standing?.goalsFor !== undefined ? String(rec.standing.goalsFor) : '');
    setFormGA(rec.standing?.goalsAgainst !== null && rec.standing?.goalsAgainst !== undefined ? String(rec.standing.goalsAgainst) : '');
    setFormAvgGF(rec.manualStats?.avgGoalsFor !== null && rec.manualStats?.avgGoalsFor !== undefined ? String(rec.manualStats.avgGoalsFor) : '');
    setFormAvgGA(rec.manualStats?.avgGoalsAgainst !== null && rec.manualStats?.avgGoalsAgainst !== undefined ? String(rec.manualStats.avgGoalsAgainst) : '');
    setFormInjuries(rec.injuriesSummary || '');
    setFormNotes(rec.notes || '');
    setFormSourceRef(rec.sourceReference || '');
    setFormMatches(
      rec.recentMatches && rec.recentMatches.length > 0
        ? rec.recentMatches.map((m) => ({
            opponentName: m.opponentName,
            venue: m.venue,
            teamGoals: String(m.teamGoals),
            opponentGoals: String(m.opponentGoals),
            dateUtc: m.dateUtc ? m.dateUtc.slice(0, 10) : '',
          }))
        : [{ opponentName: '', venue: 'HOME', teamGoals: '', opponentGoals: '', dateUtc: '' }],
    );
  };

  return (
    <div className="space-y-5 text-white">
      {/* En-tête DRABO73 */}
      <div className="rounded-2xl border border-[#D4AF37]/40 bg-gradient-to-br from-zinc-950 via-black to-zinc-900 p-5 flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div className="flex items-start gap-3">
          <div className="w-11 h-11 rounded-xl bg-[#D4AF37]/15 border border-[#D4AF37]/50 flex items-center justify-center shrink-0">
            <Database className="w-5 h-5 text-[#F5D061]" />
          </div>
          <div>
            <div className="text-[10px] font-black uppercase tracking-[0.2em] text-[#D4AF37]">
              DRABO73 VIP PRONOS • LA CONFIANCE RESTE
            </div>
            <h2 className="text-xl sm:text-2xl font-black text-white tracking-tight">RENSEIGNEMENTS ÉQUIPES</h2>
            <p className="text-xs text-zinc-400 mt-0.5 max-w-2xl">
              Données automatiques <strong className="text-emerald-300">football-data.org v4</strong> + compléments manuels administrateur clairement identifiés. Aucune donnée manquante n’est convertie en 0.
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setSubTab('compare')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wide border transition cursor-pointer ${
              subTab === 'compare'
                ? 'bg-[#D4AF37] text-black border-[#F5D061]'
                : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-[#D4AF37]/50'
            }`}
          >
            Comparaison & Pronostics
          </button>
          <button
            type="button"
            onClick={() => setSubTab('manual')}
            className={`px-3.5 py-2 rounded-xl text-xs font-black uppercase tracking-wide border transition cursor-pointer inline-flex items-center gap-1.5 ${
              subTab === 'manual'
                ? 'bg-[#D4AF37] text-black border-[#F5D061]'
                : 'bg-zinc-900 text-zinc-300 border-zinc-700 hover:border-[#D4AF37]/50'
            }`}
          >
            {isOwnerAdmin ? <Shield className="w-3.5 h-3.5" /> : <Lock className="w-3.5 h-3.5" />}
            Saisie manuelle ({manualTeams.length})
          </button>
        </div>
      </div>

      {subTab === 'compare' ? (
        <>
          {/* Sélection des deux équipes */}
          <div className="rounded-2xl border border-[#D4AF37]/25 bg-zinc-950/90 p-4 space-y-4">
            {/* ANALYSE PAR CAPTURE D'ÉCRAN (OCR Render réutilisé) */}
            <div className="rounded-xl border border-[#D4AF37]/35 bg-gradient-to-br from-[#17130a] to-black p-3.5 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] font-black uppercase tracking-wider text-[#F5D061] flex items-center gap-1.5">
                    <Camera className="w-3.5 h-3.5" />
                    Analyse par capture d’écran (OCR)
                  </div>
                  <p className="text-[10px] text-zinc-400">
                    Importez une capture d’écran de match pour identifier automatiquement les 2 équipes et charger leurs données réelles (sinon NON DISPONIBLES).
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={screenshotInputRef}
                    type="file"
                    accept="image/png,image/jpeg,image/webp"
                    onChange={handleScreenshotSelected}
                    className="hidden"
                  />
                  <button
                    type="button"
                    disabled={ocrLoading}
                    onClick={() => screenshotInputRef.current?.click()}
                    className="px-3.5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F5D061] text-black text-[11px] font-black uppercase tracking-wide flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5" />
                    {ocrLoading ? 'Lecture OCR…' : 'Importer une capture'}
                  </button>
                  {ocrBase64 && (
                    <button
                      type="button"
                      disabled={ocrLoading}
                      onClick={() => executeTeamIntelOcr(ocrBase64, ocrMimeType, true)}
                      className="px-2.5 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-[10px] font-bold hover:border-[#D4AF37]/50 cursor-pointer"
                    >
                      Relancer OCR
                    </button>
                  )}
                </div>
              </div>

              {ocrPreviewUrl && (
                <div className="flex items-center gap-3 pt-1">
                  <img
                    src={ocrPreviewUrl}
                    alt="Aperçu capture"
                    className="w-16 h-16 object-cover rounded-lg border border-[#D4AF37]/40 shrink-0"
                  />
                  <div className="flex-1 min-w-0 space-y-1 text-[11px]">
                    {ocrLoading && <div className="text-[#F5D061] font-semibold">Lecture OCR des équipes sur le serveur Render…</div>}
                    {ocrMeta && (
                      <>
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="font-black text-white">
                            {ocrMeta.homeTeam} vs {ocrMeta.awayTeam}
                          </span>
                          <span
                            className={`px-1.5 py-0.5 rounded text-[9px] font-bold border ${
                              ocrMeta.certainty === 'HIGH' && !ocrMeta.needsConfirmation
                                ? 'bg-emerald-500/20 text-emerald-300 border-emerald-500/40'
                                : 'bg-amber-500/20 text-amber-200 border-amber-500/40'
                            }`}
                          >
                            Certitude : {ocrMeta.certainty === 'HIGH' ? 'ÉLEVÉE' : ocrMeta.certainty === 'MEDIUM' ? 'MOYENNE' : 'FAIBLE'} ({ocrMeta.confidencePct}%)
                          </span>
                          {ocrMeta.fromCache && <span className="text-[9px] text-zinc-400">cache</span>}
                        </div>
                        <div className="text-[10px] text-zinc-400">
                          Compétition : {ocrMeta.competition || 'NON DISPONIBLES'} • Score visible : {ocrMeta.visibleScore || 'NON DISPONIBLES'}
                        </div>
                        {ocrMeta.needsConfirmation && (
                          <div className="flex flex-wrap items-center gap-2 pt-1">
                            <span className="text-[10px] text-amber-200">
                              Vérifiez les noms des équipes ci-dessous avant de confirmer :
                            </span>
                            <button
                              type="button"
                              onClick={() => runComparison(false)}
                              className="px-2.5 py-1 rounded-lg bg-[#D4AF37] text-black text-[10px] font-black cursor-pointer"
                            >
                              Confirmer & Analyser
                            </button>
                          </div>
                        )}
                      </>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setOcrPreviewUrl(null);
                      setOcrBase64(null);
                      setOcrMeta(null);
                      setOcrError(null);
                    }}
                    className="text-[10px] text-zinc-400 hover:text-white cursor-pointer"
                  >
                    Effacer
                  </button>
                </div>
              )}

              {ocrError && (
                <div className="rounded-lg bg-red-500/10 border border-red-500/40 px-3 py-2 text-[11px] text-red-200">
                  {ocrError}
                </div>
              )}
            </div>

            {selectableMatches.length > 0 && (
              <div>
                <label className="block text-[11px] font-bold uppercase tracking-wider text-[#F5D061] mb-1.5">
                  Préremplir depuis un match chargé
                </label>
                <select
                  value={selectedMatchId}
                  onChange={(e) => applySelectedMatch(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white focus:border-[#D4AF37] outline-none"
                >
                  <option value="">— Choisir un match officiel —</option>
                  {selectableMatches.slice(0, 60).map((m) => (
                    <option key={m.id} value={String(m.id)}>
                      {m.homeTeamName} vs {m.awayTeamName} {m.competitionCode ? `(${m.competitionCode})` : ''}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-4 gap-3">
              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-300">Équipe domicile</label>
                <input
                  value={homeName}
                  onChange={(e) => setHomeName(e.target.value)}
                  placeholder="Ex: Arsenal"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white focus:border-[#D4AF37] outline-none"
                />
                <input
                  value={homeId}
                  onChange={(e) => setHomeId(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="ID football-data (optionnel)"
                  className="w-full rounded-lg bg-zinc-900/60 border border-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 focus:border-[#D4AF37] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-300">Équipe extérieure</label>
                <input
                  value={awayName}
                  onChange={(e) => setAwayName(e.target.value)}
                  placeholder="Ex: Liverpool"
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white focus:border-[#D4AF37] outline-none"
                />
                <input
                  value={awayId}
                  onChange={(e) => setAwayId(e.target.value.replace(/[^0-9]/g, ''))}
                  placeholder="ID football-data (optionnel)"
                  className="w-full rounded-lg bg-zinc-900/60 border border-zinc-800 px-2.5 py-1 text-[11px] text-zinc-300 focus:border-[#D4AF37] outline-none"
                />
              </div>

              <div className="space-y-1">
                <label className="text-[11px] font-bold text-zinc-300">Championnat (classement)</label>
                <select
                  value={competitionCode}
                  onChange={(e) => setCompetitionCode(e.target.value)}
                  className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white focus:border-[#D4AF37] outline-none"
                >
                  {COMPETITION_OPTIONS.map((c) => (
                    <option key={c.code || 'auto'} value={c.code}>{c.label}</option>
                  ))}
                </select>
                <div className="flex items-center gap-2 pt-0.5">
                  <span className="text-[10px] text-zinc-400">Derniers matchs :</span>
                  {[5, 10].map((lim) => (
                    <button
                      key={lim}
                      type="button"
                      onClick={() => setMatchLimit(lim)}
                      className={`px-2 py-0.5 rounded text-[10px] font-bold border cursor-pointer ${
                        matchLimit === lim
                          ? 'bg-[#D4AF37]/25 text-[#F5D061] border-[#D4AF37]/50'
                          : 'bg-zinc-900 text-zinc-400 border-zinc-700'
                      }`}
                    >
                      {lim}M
                    </button>
                  ))}
                </div>
              </div>

              <div className="flex flex-col justify-end gap-2">
                <button
                  type="button"
                  disabled={comparing}
                  onClick={() => runComparison(false)}
                  className="w-full py-2.5 px-4 rounded-xl bg-[#D4AF37] hover:bg-[#F5D061] text-black font-black text-xs uppercase tracking-wide flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  <ArrowLeftRight className="w-4 h-4" />
                  {comparing ? 'Analyse en cours…' : 'Analyser les 2 équipes'}
                </button>
                <button
                  type="button"
                  disabled={comparing}
                  onClick={() => runComparison(true)}
                  className="w-full py-1.5 px-3 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-zinc-300 font-bold text-[11px] flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  Actualiser (sans cache)
                </button>
              </div>
            </div>

            {/* Recherche rapide d'équipes */}
            <div className="pt-3 border-t border-zinc-800/80 space-y-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-[11px] font-bold text-zinc-400">Recherche rapide :</span>
                <div className="flex rounded-lg overflow-hidden border border-zinc-700 text-[10px] font-bold">
                  <button
                    type="button"
                    onClick={() => setSearchSide('home')}
                    className={`px-2.5 py-1 cursor-pointer ${searchSide === 'home' ? 'bg-[#D4AF37] text-black' : 'bg-zinc-900 text-zinc-400'}`}
                  >
                    → Domicile
                  </button>
                  <button
                    type="button"
                    onClick={() => setSearchSide('away')}
                    className={`px-2.5 py-1 cursor-pointer ${searchSide === 'away' ? 'bg-[#D4AF37] text-black' : 'bg-zinc-900 text-zinc-400'}`}
                  >
                    → Extérieur
                  </button>
                </div>
                <div className="flex-1 min-w-[180px] flex gap-1.5">
                  <input
                    value={searchQuery}
                    onChange={(e) => setSearchQuery(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') handleSearchTeams();
                    }}
                    placeholder="Rechercher un club (auto + manuel)…"
                    className="flex-1 rounded-lg bg-zinc-900 border border-zinc-700 px-3 py-1.5 text-xs text-white focus:border-[#D4AF37] outline-none"
                  />
                  <button
                    type="button"
                    disabled={searchLoading}
                    onClick={handleSearchTeams}
                    className="px-3 py-1.5 rounded-lg bg-zinc-800 hover:bg-zinc-700 border border-[#D4AF37]/40 text-[#F5D061] text-xs font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Search className="w-3.5 h-3.5" />
                    {searchLoading ? '…' : 'Chercher'}
                  </button>
                </div>
              </div>
              {searchWarning && <div className="text-[11px] text-amber-300">{searchWarning}</div>}
              {searchResults.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {searchResults.map((t, i) => (
                    <button
                      key={`${t.sourceKind}_${t.id ?? t.key ?? t.name}_${i}`}
                      type="button"
                      onClick={() => {
                        if (searchSide === 'home') {
                          setHomeName(t.name);
                          setHomeId(t.id ? String(t.id) : '');
                        } else {
                          setAwayName(t.name);
                          setAwayId(t.id ? String(t.id) : '');
                        }
                        if (!competitionCode && t.competitionCode) setCompetitionCode(t.competitionCode);
                      }}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-zinc-900 hover:bg-zinc-800 border border-zinc-700 text-[11px] text-zinc-200 cursor-pointer"
                    >
                      <span>{t.name}</span>
                      <SourceBadge kind={t.sourceKind} />
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {compareError && (
            <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200 flex items-center gap-2">
              <ShieldAlert className="w-4 h-4 shrink-0" />
              {compareError}
            </div>
          )}

          {compareWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs text-amber-200 space-y-1">
              {compareWarnings.map((w, i) => (
                <div key={i} className="flex items-center gap-2">
                  <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                  <span>{w}</span>
                </div>
              ))}
            </div>
          )}

          {/* Résultats de la comparaison */}
          {comparison && (
            <div className="space-y-4">
              {/* Bandeau intégration moteurs */}
              <div className="rounded-2xl border border-[#D4AF37]/40 bg-zinc-950 p-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                <div className="space-y-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-xs font-black uppercase tracking-wider text-[#F5D061]">
                      Intégration moteurs DRABO73
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black border bg-zinc-900 text-zinc-200 border-[#D4AF37]/40">
                      {comparison.engineIntegration.dataMix === 'AUTO_ONLY'
                        ? '100% AUTO'
                        : comparison.engineIntegration.dataMix === 'AUTO_PLUS_MANUAL'
                          ? 'AUTO + MANUEL'
                          : comparison.engineIntegration.dataMix === 'MANUAL_ONLY'
                            ? '100% MANUEL ADMIN'
                            : 'DONNÉES INSUFFISANTES'}
                    </span>
                    <span className={`px-2 py-0.5 rounded-full text-[10px] font-black border ${riskBadgeClasses(comparison.predictions.riskLevel)}`}>
                      Risque : {comparison.predictions.riskLevel}
                    </span>
                    <span className="px-2 py-0.5 rounded-full text-[10px] font-black border bg-zinc-900 text-white border-zinc-700">
                      Verdict : {comparison.predictions.verdict}
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">{comparison.engineIntegration.note}</p>
                </div>
                {onOpenInLab && (
                  <button
                    type="button"
                    onClick={() =>
                      onOpenInLab({
                        matchId: selectedMatchId ? Number(selectedMatchId) : null,
                        homeName: comparison.homeTeam.teamName,
                        awayName: comparison.awayTeam.teamName,
                        competitionCode: comparison.competitionCode,
                      })
                    }
                    className="px-4 py-2 rounded-xl bg-zinc-900 hover:bg-zinc-800 border border-[#D4AF37]/50 text-[#F5D061] text-xs font-black inline-flex items-center gap-2 shrink-0 cursor-pointer"
                  >
                    <FlaskConical className="w-4 h-4" />
                    Ouvrir dans le Laboratoire VIP 7 moteurs
                  </button>
                )}
              </div>

              {/* Comparaison intelligente & Pronostics */}
              <div className="rounded-2xl border border-[#D4AF37]/30 bg-zinc-950/95 p-4 space-y-4">
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-zinc-800 pb-3">
                  <div className="flex items-center gap-2">
                    <TrendingUp className="w-4 h-4 text-[#F5D061]" />
                    <h3 className="text-sm font-black uppercase tracking-wide text-white">Comparaison intelligente & Probabilités</h3>
                  </div>
                  <span className="text-[10px] text-zinc-400">{comparison.predictions.modelMethod}</span>
                </div>

                {/* Barres comparatives */}
                <div className="grid grid-cols-1 md:grid-cols-2 gap-3 text-xs">
                  {[
                    {
                      label: 'Force offensive (indice)',
                      h: comparison.comparison.homeAttackRating,
                      a: comparison.comparison.awayAttackRating,
                      max: 2.5,
                      suffix: '',
                    },
                    {
                      label: 'Force défensive (indice)',
                      h: comparison.comparison.homeDefenseRating,
                      a: comparison.comparison.awayDefenseRating,
                      max: 2.5,
                      suffix: '',
                    },
                    {
                      label: 'Forme récente pondérée',
                      h: comparison.comparison.homeFormPct,
                      a: comparison.comparison.awayFormPct,
                      max: 100,
                      suffix: '%',
                    },
                    {
                      label: 'Régularité / Constance',
                      h: comparison.comparison.homeRegularityPct,
                      a: comparison.comparison.awayRegularityPct,
                      max: 100,
                      suffix: '%',
                    },
                  ].map((row) => (
                    <div key={row.label} className="rounded-xl bg-zinc-900/70 border border-zinc-800 p-3 space-y-1.5">
                      <div className="flex justify-between text-[11px]">
                        <strong className="text-[#F5D061]">{fmtVal(row.h, row.suffix)}</strong>
                        <span className="text-zinc-400 font-semibold">{row.label}</span>
                        <strong className="text-sky-300">{fmtVal(row.a, row.suffix)}</strong>
                      </div>
                      <div className="grid grid-cols-2 gap-1.5 h-2">
                        <div className="bg-zinc-950 rounded-full overflow-hidden flex justify-end">
                          <div className="bg-[#D4AF37] h-full rounded-full" style={{ width: `${metricBarPct(row.h, row.max)}%` }} />
                        </div>
                        <div className="bg-zinc-950 rounded-full overflow-hidden">
                          <div className="bg-sky-400 h-full rounded-full" style={{ width: `${metricBarPct(row.a, row.max)}%` }} />
                        </div>
                      </div>
                    </div>
                  ))}
                </div>

                <div className="text-[11px] text-zinc-400 rounded-lg bg-zinc-900/50 border border-zinc-800 px-3 py-2">
                  <strong className="text-[#F5D061]">Avantage domicile :</strong> {comparison.comparison.homeAdvantageNote}
                </div>

                {comparison.predictions.available && comparison.predictions.probabilities1N2 ? (
                  <div className="space-y-4">
                    {/* 1/N/2 & Double Chance & BTTS */}
                    <div className="grid grid-cols-1 lg:grid-cols-3 gap-3">
                      <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-2">
                        <div className="flex items-center justify-between">
                          <span className="text-xs font-black text-[#F5D061]">Probabilités 1 / N / 2</span>
                          <span className="text-[10px] text-zinc-500">Σ = {comparison.predictions.probabilities1N2.checkSumPct}%</span>
                        </div>
                        <div className="grid grid-cols-3 gap-2 text-center">
                          <div className="rounded-lg bg-zinc-950 p-2 border border-[#D4AF37]/30">
                            <div className="text-[10px] text-zinc-400">1 ({comparison.homeTeam.teamName.slice(0, 6)})</div>
                            <div className="text-lg font-black text-[#F5D061]">{comparison.predictions.probabilities1N2.homeWinPct}%</div>
                          </div>
                          <div className="rounded-lg bg-zinc-950 p-2 border border-zinc-700">
                            <div className="text-[10px] text-zinc-400">Nul (N)</div>
                            <div className="text-lg font-black text-white">{comparison.predictions.probabilities1N2.drawPct}%</div>
                          </div>
                          <div className="rounded-lg bg-zinc-950 p-2 border border-sky-500/30">
                            <div className="text-[10px] text-zinc-400">2 ({comparison.awayTeam.teamName.slice(0, 6)})</div>
                            <div className="text-lg font-black text-sky-300">{comparison.predictions.probabilities1N2.awayWinPct}%</div>
                          </div>
                        </div>
                        {comparison.predictions.expectedGoals && (
                          <div className="text-[11px] text-zinc-400 text-center">
                            Buts attendus (λ) : <strong className="text-white">{comparison.predictions.expectedGoals.home}</strong> – <strong className="text-white">{comparison.predictions.expectedGoals.away}</strong> (total {comparison.predictions.expectedGoals.total})
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-2">
                        <span className="text-xs font-black text-[#F5D061] block">BTTS & Double Chance</span>
                        {comparison.predictions.btts && (
                          <div className="grid grid-cols-2 gap-2 text-center">
                            <div className="rounded-lg bg-zinc-950 p-2 border border-emerald-500/30">
                              <div className="text-[10px] text-zinc-400">BTTS Oui</div>
                              <div className="text-base font-black text-emerald-300">{comparison.predictions.btts.yesPct}%</div>
                            </div>
                            <div className="rounded-lg bg-zinc-950 p-2 border border-zinc-700">
                              <div className="text-[10px] text-zinc-400">BTTS Non</div>
                              <div className="text-base font-black text-zinc-200">{comparison.predictions.btts.noPct}%</div>
                            </div>
                          </div>
                        )}
                        {comparison.predictions.doubleChance && (
                          <div className="grid grid-cols-3 gap-1.5 text-center text-[11px]">
                            <div className="rounded bg-zinc-950 py-1.5 border border-zinc-800">1X : <strong>{comparison.predictions.doubleChance.dc1XPct}%</strong></div>
                            <div className="rounded bg-zinc-950 py-1.5 border border-zinc-800">12 : <strong>{comparison.predictions.doubleChance.dc12Pct}%</strong></div>
                            <div className="rounded bg-zinc-950 py-1.5 border border-zinc-800">X2 : <strong>{comparison.predictions.doubleChance.dcX2Pct}%</strong></div>
                          </div>
                        )}
                      </div>

                      <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-2">
                        <span className="text-xs font-black text-[#F5D061] block">Scores exacts estimés (Top 5)</span>
                        <div className="space-y-1">
                          {comparison.predictions.exactScores.map((sc) => (
                            <div key={sc.score} className="flex items-center justify-between text-xs rounded-lg bg-zinc-950 px-2.5 py-1 border border-zinc-800">
                              <span className="font-black text-white">{sc.score}</span>
                              <span className="text-[#F5D061] font-bold">{sc.probabilityPct}%</span>
                            </div>
                          ))}
                        </div>
                      </div>
                    </div>

                    {/* Over / Under 0.5 -> 5.5 */}
                    <div className="rounded-xl bg-zinc-900/80 border border-zinc-800 p-3 space-y-2">
                      <span className="text-xs font-black text-[#F5D061] block">Over / Under (0.5 → 5.5)</span>
                      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2">
                        {comparison.predictions.overUnderLines.map((ou) => (
                          <div key={ou.line} className="rounded-lg bg-zinc-950 p-2 border border-zinc-800 text-center space-y-0.5">
                            <div className="text-[10px] font-bold text-zinc-400">Ligne {ou.line}</div>
                            <div className="text-[11px] text-emerald-300 font-bold">+{ou.line} : {ou.overPct}%</div>
                            <div className="text-[11px] text-zinc-300">-{ou.line} : {ou.underPct}%</div>
                          </div>
                        ))}
                      </div>
                    </div>

                    {/* Option principale & justifications */}
                    <div className="rounded-xl bg-[#D4AF37]/10 border border-[#D4AF37]/40 p-3 space-y-2">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="text-xs font-black text-[#F5D061]">
                          Option estimée la plus solide : <span className="text-white">{comparison.predictions.recommendedPick}</span> ({comparison.predictions.recommendedPickPct}%)
                        </div>
                        <div className="flex flex-wrap gap-1">
                          {comparison.predictions.riskFlags.map((flag) => (
                            <span key={flag} className="px-2 py-0.5 rounded text-[10px] font-bold bg-zinc-950 text-amber-300 border border-amber-500/30">
                              {flag}
                            </span>
                          ))}
                        </div>
                      </div>
                      <ul className="text-[11px] text-zinc-300 space-y-1 list-disc list-inside">
                        {comparison.predictions.justifications.map((j, i) => (
                          <li key={i}>{j}</li>
                        ))}
                      </ul>
                    </div>
                  </div>
                ) : (
                  <div className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-4 text-xs text-amber-200 space-y-1">
                    <div className="font-black">Estimations suspendues — Données insuffisantes</div>
                    <p>{comparison.reason || 'Impossible de calculer les probabilités sans données offensives/défensives vérifiées.'}</p>
                    <p className="text-[11px] text-amber-100/80">Utilisez l’onglet « Saisie manuelle » (Administrateur) pour compléter les informations manquantes.</p>
                  </div>
                )}

                <p className="text-[10px] text-zinc-500 italic">{comparison.disclaimer}</p>
              </div>

              {/* Confrontations directes H2H */}
              <div className="rounded-2xl border border-[#D4AF37]/25 bg-zinc-950/90 p-4 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <h3 className="text-sm font-black text-white uppercase tracking-wide">
                    Confrontations directes (H2H) — {comparison.h2h.totalMatches} match(s)
                  </h3>
                  <SourceBadge kind={comparison.h2h.sourceKind} />
                </div>
                {comparison.h2h.totalMatches === 0 ? (
                  <div className="text-xs text-zinc-500 italic">
                    INDISPONIBLE : aucune confrontation directe officielle chargée ou saisie manuellement pour ce duel.
                  </div>
                ) : (
                  <>
                    <div className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-center text-xs">
                      <div className="rounded-lg bg-zinc-900 p-2 border border-zinc-800"><div className="text-[10px] text-zinc-500">V. {comparison.homeTeam.teamName.slice(0, 8)}</div><strong className="text-[#F5D061]">{comparison.h2h.homeWins}</strong></div>
                      <div className="rounded-lg bg-zinc-900 p-2 border border-zinc-800"><div className="text-[10px] text-zinc-500">Nuls</div><strong className="text-white">{comparison.h2h.draws}</strong></div>
                      <div className="rounded-lg bg-zinc-900 p-2 border border-zinc-800"><div className="text-[10px] text-zinc-500">V. {comparison.awayTeam.teamName.slice(0, 8)}</div><strong className="text-sky-300">{comparison.h2h.awayWins}</strong></div>
                      <div className="rounded-lg bg-zinc-900 p-2 border border-zinc-800"><div className="text-[10px] text-zinc-500">Moy. buts</div><strong>{fmtVal(comparison.h2h.avgTotalGoals)}</strong></div>
                      <div className="rounded-lg bg-zinc-900 p-2 border border-zinc-800"><div className="text-[10px] text-zinc-500">BTTS</div><strong>{fmtVal(comparison.h2h.bttsPct, '%')}</strong></div>
                      <div className="rounded-lg bg-zinc-900 p-2 border border-zinc-800"><div className="text-[10px] text-zinc-500">+2.5 buts</div><strong>{fmtVal(comparison.h2h.over25Pct, '%')}</strong></div>
                    </div>
                    <div className="space-y-1">
                      {comparison.h2h.matches.map((h) => (
                        <div key={h.id} className="flex items-center justify-between gap-2 text-[11px] rounded-lg bg-zinc-900/70 border border-zinc-800 px-3 py-1.5">
                          <div className="min-w-0">
                            <span className="font-semibold text-zinc-200">{h.homeTeamName} vs {h.awayTeamName}</span>
                            <span className="text-zinc-500 ml-2">{fmtDate(h.dateUtc)} • {h.competition || 'Officiel'}</span>
                          </div>
                          <div className="flex items-center gap-2 shrink-0">
                            <strong className="text-white">{h.homeGoals} - {h.awayGoals}</strong>
                            <SourceBadge kind={h.sourceKind} />
                          </div>
                        </div>
                      ))}
                    </div>
                  </>
                )}
              </div>

              {/* Cartes détaillées des 2 équipes */}
              <div className="grid grid-cols-1 xl:grid-cols-2 gap-4">
                <TeamCard profile={comparison.homeTeam} sideLabel="Équipe domicile" />
                <TeamCard profile={comparison.awayTeam} sideLabel="Équipe extérieure" />
              </div>
            </div>
          )}
        </>
      ) : (
        /* Onglet Saisie manuelle Administrateur */
        <div className="space-y-4">
          {!isOwnerAdmin || !ownerToken ? (
            <div className="rounded-2xl border border-[#D4AF37]/30 bg-zinc-950 p-6 text-center space-y-2">
              <Lock className="w-8 h-8 text-[#D4AF37] mx-auto" />
              <h3 className="text-base font-black text-white">Espace réservé à l’administrateur DRABO ARON / ARON73</h3>
              <p className="text-xs text-zinc-400 max-w-lg mx-auto">
                La consultation des renseignements est ouverte, mais l’ajout, la modification ou la suppression de données manuelles nécessite une authentification administrateur (jeton Bearer vérifié côté serveur).
              </p>
            </div>
          ) : (
            <>
              {manualError && (
                <div className="rounded-xl border border-red-500/40 bg-red-500/10 p-3 text-xs text-red-200">{manualError}</div>
              )}
              {manualStatusMsg && (
                <div className="rounded-xl border border-emerald-500/40 bg-emerald-500/10 p-3 text-xs text-emerald-200">{manualStatusMsg}</div>
              )}

              {/* Formulaire fiche équipe manuelle */}
              <form onSubmit={handleSaveManualTeam} className="rounded-2xl border border-[#D4AF37]/30 bg-zinc-950 p-4 space-y-4">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <h3 className="text-sm font-black text-[#F5D061] uppercase">Ajouter / Compléter une fiche équipe (MANUEL)</h3>
                  <SourceBadge kind="MANUAL" />
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 text-xs">
                  <input required value={formTeamName} onChange={(e) => setFormTeamName(e.target.value)} placeholder="Nom de l’équipe *" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-[#D4AF37]" />
                  <input value={formTeamId} onChange={(e) => setFormTeamId(e.target.value.replace(/[^0-9]/g, ''))} placeholder="ID officiel (optionnel)" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-[#D4AF37]" />
                  <input value={formCompCode} onChange={(e) => setFormCompCode(e.target.value.toUpperCase())} placeholder="Code championnat (ex: PL, FL1)" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white outline-none focus:border-[#D4AF37]" />
                </div>

                <div className="space-y-1.5">
                  <div className="text-[11px] font-bold text-zinc-400">Classement manuel (optionnel)</div>
                  <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-2 text-xs">
                    <input type="number" value={formPosition} onChange={(e) => setFormPosition(e.target.value)} placeholder="Rang" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formPoints} onChange={(e) => setFormPoints(e.target.value)} placeholder="Pts" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formPlayed} onChange={(e) => setFormPlayed(e.target.value)} placeholder="MJ" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formWon} onChange={(e) => setFormWon(e.target.value)} placeholder="V" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formDraw} onChange={(e) => setFormDraw(e.target.value)} placeholder="N" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formLost} onChange={(e) => setFormLost(e.target.value)} placeholder="D" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formGF} onChange={(e) => setFormGF(e.target.value)} placeholder="BP" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input type="number" value={formGA} onChange={(e) => setFormGA(e.target.value)} placeholder="BC" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <input type="number" step="0.01" value={formAvgGF} onChange={(e) => setFormAvgGF(e.target.value)} placeholder="Moyenne buts marqués / match (si pas de matchs)" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                  <input type="number" step="0.01" value={formAvgGA} onChange={(e) => setFormAvgGA(e.target.value)} placeholder="Moyenne buts encaissés / match (si pas de matchs)" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                </div>

                <div className="space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] font-bold text-zinc-400">Matchs récents manuels (max 10)</span>
                    {formMatches.length < 10 && (
                      <button
                        type="button"
                        onClick={() => setFormMatches((prev) => [...prev, { opponentName: '', venue: 'HOME', teamGoals: '', opponentGoals: '', dateUtc: '' }])}
                        className="text-[11px] font-bold text-[#F5D061] inline-flex items-center gap-1 cursor-pointer"
                      >
                        <Plus className="w-3.5 h-3.5" /> Ajouter un match
                      </button>
                    )}
                  </div>
                  {formMatches.map((row, idx) => (
                    <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs items-center">
                      <input type="date" value={row.dateUtc} onChange={(e) => setFormMatches((prev) => prev.map((r, i) => (i === idx ? { ...r, dateUtc: e.target.value } : r)))} className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                      <input value={row.opponentName} onChange={(e) => setFormMatches((prev) => prev.map((r, i) => (i === idx ? { ...r, opponentName: e.target.value } : r)))} placeholder="Adversaire" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white sm:col-span-2" />
                      <select value={row.venue} onChange={(e) => setFormMatches((prev) => prev.map((r, i) => (i === idx ? { ...r, venue: e.target.value as 'HOME' | 'AWAY' | 'NEUTRAL' } : r)))} className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white">
                        <option value="HOME">Dom.</option>
                        <option value="AWAY">Ext.</option>
                        <option value="NEUTRAL">Neutre</option>
                      </select>
                      <div className="flex items-center gap-1">
                        <input type="number" min={0} max={20} value={row.teamGoals} onChange={(e) => setFormMatches((prev) => prev.map((r, i) => (i === idx ? { ...r, teamGoals: e.target.value } : r)))} placeholder="BP" className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                        <span className="text-zinc-500">-</span>
                        <input type="number" min={0} max={20} value={row.opponentGoals} onChange={(e) => setFormMatches((prev) => prev.map((r, i) => (i === idx ? { ...r, opponentGoals: e.target.value } : r)))} placeholder="BC" className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                      </div>
                      <button type="button" onClick={() => setFormMatches((prev) => prev.filter((_, i) => i !== idx))} className="text-red-400 hover:text-red-300 justify-self-end cursor-pointer">
                        <Trash2 className="w-4 h-4" />
                      </button>
                    </div>
                  ))}
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
                  <input value={formInjuries} onChange={(e) => setFormInjuries(e.target.value)} placeholder="Absences / blessures vérifiées" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                  <input value={formSourceRef} onChange={(e) => setFormSourceRef(e.target.value)} placeholder="Source (ex: communiqué officiel club)" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                </div>
                <textarea rows={2} value={formNotes} onChange={(e) => setFormNotes(e.target.value)} placeholder="Notes tactiques / contexte vérifié…" className="w-full rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-xs text-white" />

                <button
                  type="submit"
                  disabled={savingManual}
                  className="px-5 py-2.5 rounded-xl bg-[#D4AF37] hover:bg-[#F5D061] text-black font-black text-xs uppercase cursor-pointer disabled:opacity-50"
                >
                  {savingManual ? 'Enregistrement…' : 'Enregistrer la fiche manuelle'}
                </button>
              </form>

              {/* Formulaire H2H manuel */}
              <form onSubmit={handleSaveManualH2H} className="rounded-2xl border border-[#D4AF37]/30 bg-zinc-950 p-4 space-y-3">
                <div className="flex items-center justify-between border-b border-zinc-800 pb-2">
                  <h3 className="text-sm font-black text-[#F5D061] uppercase">Ajouter des confrontations H2H (MANUEL)</h3>
                  <SourceBadge kind="MANUAL" />
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-2 text-xs">
                  <input required value={h2hTeamA} onChange={(e) => setH2hTeamA(e.target.value)} placeholder="Équipe A *" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                  <input required value={h2hTeamB} onChange={(e) => setH2hTeamB(e.target.value)} placeholder="Équipe B *" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                  <input value={h2hSourceRef} onChange={(e) => setH2hSourceRef(e.target.value)} placeholder="Source officielle H2H" className="rounded-xl bg-zinc-900 border border-zinc-700 px-3 py-2 text-white" />
                </div>
                {h2hRows.map((row, idx) => (
                  <div key={idx} className="grid grid-cols-2 sm:grid-cols-6 gap-2 text-xs items-center">
                    <input type="date" value={row.dateUtc} onChange={(e) => setH2hRows((prev) => prev.map((r, i) => (i === idx ? { ...r, dateUtc: e.target.value } : r)))} className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input value={row.competition} onChange={(e) => setH2hRows((prev) => prev.map((r, i) => (i === idx ? { ...r, competition: e.target.value } : r)))} placeholder="Compétition" className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input value={row.homeTeamName} onChange={(e) => setH2hRows((prev) => prev.map((r, i) => (i === idx ? { ...r, homeTeamName: e.target.value } : r)))} placeholder={h2hTeamA || 'Domicile'} className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <input value={row.awayTeamName} onChange={(e) => setH2hRows((prev) => prev.map((r, i) => (i === idx ? { ...r, awayTeamName: e.target.value } : r)))} placeholder={h2hTeamB || 'Extérieur'} className="rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    <div className="flex items-center gap-1">
                      <input type="number" min={0} max={20} value={row.homeGoals} onChange={(e) => setH2hRows((prev) => prev.map((r, i) => (i === idx ? { ...r, homeGoals: e.target.value } : r)))} placeholder="Dom" className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                      <span className="text-zinc-500">-</span>
                      <input type="number" min={0} max={20} value={row.awayGoals} onChange={(e) => setH2hRows((prev) => prev.map((r, i) => (i === idx ? { ...r, awayGoals: e.target.value } : r)))} placeholder="Ext" className="w-full rounded-lg bg-zinc-900 border border-zinc-700 px-2 py-1.5 text-white" />
                    </div>
                    <button type="button" onClick={() => setH2hRows((prev) => prev.filter((_, i) => i !== idx))} className="text-red-400 justify-self-end cursor-pointer">
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                ))}
                <div className="flex flex-wrap gap-2">
                  {h2hRows.length < 10 && (
                    <button type="button" onClick={() => setH2hRows((prev) => [...prev, { dateUtc: '', competition: '', homeTeamName: '', awayTeamName: '', homeGoals: '', awayGoals: '' }])} className="px-3 py-2 rounded-xl bg-zinc-900 border border-zinc-700 text-zinc-200 text-xs font-bold inline-flex items-center gap-1 cursor-pointer">
                      <Plus className="w-3.5 h-3.5" /> Ajouter un duel
                    </button>
                  )}
                  <button type="submit" disabled={savingManual} className="px-5 py-2 rounded-xl bg-[#D4AF37] hover:bg-[#F5D061] text-black font-black text-xs uppercase cursor-pointer disabled:opacity-50">
                    Enregistrer le H2H manuel
                  </button>
                </div>
              </form>
            </>
          )}

          {/* Liste des fiches manuelles enregistrées */}
          <div className="rounded-2xl border border-[#D4AF37]/25 bg-zinc-950 p-4 space-y-3">
            <h3 className="text-xs font-black uppercase text-zinc-300">Fiches équipes manuelles enregistrées ({manualTeams.length})</h3>
            {manualTeams.length === 0 ? (
              <div className="text-xs text-zinc-500 italic">Aucune fiche manuelle enregistrée.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {manualTeams.map((rec) => (
                  <div key={rec.key} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{rec.teamName} {rec.competitionCode ? `(${rec.competitionCode})` : ''}</div>
                      <div className="text-[10px] text-zinc-400">
                        {rec.recentMatches?.length || 0} match(s) • MàJ {fmtDateTime(rec.updatedAtUtc)} • {rec.updatedBy}
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <SourceBadge kind="MANUAL" />
                      {isOwnerAdmin && ownerToken && (
                        <>
                          <button type="button" onClick={() => loadOverrideIntoForm(rec)} className="px-2 py-1 rounded bg-zinc-800 text-[#F5D061] text-[10px] font-bold cursor-pointer">
                            Éditer
                          </button>
                          <button type="button" onClick={() => handleDeleteManualTeam(rec.key)} className="p-1 text-red-400 hover:text-red-300 cursor-pointer">
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}

            <h3 className="text-xs font-black uppercase text-zinc-300 pt-2">H2H manuels enregistrés ({manualH2H.length})</h3>
            {manualH2H.length === 0 ? (
              <div className="text-xs text-zinc-500 italic">Aucun H2H manuel enregistré.</div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-2">
                {manualH2H.map((rec) => (
                  <div key={rec.pairKey} className="rounded-xl bg-zinc-900 border border-zinc-800 p-3 flex items-center justify-between gap-2 text-xs">
                    <div className="min-w-0">
                      <div className="font-bold text-white truncate">{rec.teamAName} vs {rec.teamBName}</div>
                      <div className="text-[10px] text-zinc-400">{rec.matches.length} duel(s) • MàJ {fmtDateTime(rec.updatedAtUtc)}</div>
                    </div>
                    <div className="flex items-center gap-1.5 shrink-0">
                      <SourceBadge kind="MANUAL" />
                      {isOwnerAdmin && ownerToken && (
                        <button type="button" onClick={() => handleDeleteManualH2H(rec.pairKey)} className="p-1 text-red-400 hover:text-red-300 cursor-pointer">
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
};

export default TeamIntelligencePanel;
