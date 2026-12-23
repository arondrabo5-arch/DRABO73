import React, { useState } from 'react';
import { Search, AlertTriangle, RefreshCw, ShieldCheck, CheckCircle2, Info } from 'lucide-react';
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

interface CustomAnalysisResult {
  status: string;
  success: boolean;
  provider?: string;
  homeTeam?: OfficialTeamSummary;
  awayTeam?: OfficialTeamSummary;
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
      bttsSumCheckPct?: number;
      expectedTotalGoals?: number;
      mostLikelyGoalsRange?: string;
      mostLikelyGoalsRangePct?: string;
    };
    exactScoresEstimated?: Array<{
      score: string;
      probability: string;
      label: string;
    }>;
    confidence?: {
      percentage: number;
      label: string;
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

interface CustomMatchAnalysisPanelProps {
  apiBaseUrl: string;
  cooldownSecondsLeft: number;
  onRateLimit: (res: Response | null, json: any) => number;
  targetLabel?: string;
}

function TeamCrest({ team, size = 'md' }: { team?: OfficialTeamSummary | null; size?: 'sm' | 'md' }) {
  const [imgFailed, setImgFailed] = useState(false);
  const dim = size === 'sm' ? 'w-6 h-6 text-[8px]' : 'w-10 h-10 text-[10px]';
  const initials = (team?.tla || team?.shortName || team?.name || '?')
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

export function CustomMatchAnalysisPanel({
  apiBaseUrl,
  cooldownSecondsLeft,
  onRateLimit,
  targetLabel
}: CustomMatchAnalysisPanelProps) {
  const [homeInput, setHomeInput] = useState('');
  const [awayInput, setAwayInput] = useState('');
  const [selectedHomeId, setSelectedHomeId] = useState<number | null>(null);
  const [selectedAwayId, setSelectedAwayId] = useState<number | null>(null);
  const [isLoading, setIsLoading] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [ambiguousState, setAmbiguousState] = useState<{
    message: string;
    homeCandidates: OfficialTeamSummary[];
    awayCandidates: OfficialTeamSummary[];
  } | null>(null);
  const [result, setResult] = useState<CustomAnalysisResult | null>(null);

  const runAnalysis = async (overrideHomeId?: number | null, overrideAwayId?: number | null, overrideHomeName?: string, overrideAwayName?: string) => {
    const hText = (overrideHomeName !== undefined ? overrideHomeName : homeInput).trim();
    const aText = (overrideAwayName !== undefined ? overrideAwayName : awayInput).trim();
    const hId = overrideHomeId !== undefined ? overrideHomeId : selectedHomeId;
    const aId = overrideAwayId !== undefined ? overrideAwayId : selectedAwayId;

    if (!hId && hText.length < 2) {
      setErrorMsg('Veuillez saisir le nom complet de l’équipe à domicile (minimum 2 caractères).');
      setErrorCode('INVALID_INPUT');
      return;
    }
    if (!aId && aText.length < 2) {
      setErrorMsg('Veuillez saisir le nom complet de l’équipe à l’extérieur (minimum 2 caractères).');
      setErrorCode('INVALID_INPUT');
      return;
    }

    setIsLoading(true);
    setErrorMsg(null);
    setErrorCode(null);
    setAmbiguousState(null);

    try {
      const endpoint = `${apiBaseUrl}/api/analyses/custom`;
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Accept: 'application/json'
        },
        body: JSON.stringify({
          home: hText,
          away: aText,
          ...(hId ? { homeId: hId } : {}),
          ...(aId ? { awayId: aId } : {})
        })
      });

      const contentType = res.headers.get('content-type') || '';
      const json: CustomAnalysisResult | null = contentType.includes('application/json')
        ? await res.json().catch(() => null)
        : null;

      if (res.status === 429 || json?.error === 'RATE_LIMIT_EXCEEDED') {
        const waitSec = onRateLimit(res, json);
        setErrorCode('RATE_LIMIT_EXCEEDED');
        setErrorMsg(
          json?.message ||
            `Limite HTTP 429 atteinte sur football-data.org V4. Patientez ${waitSec}s avant de relancer.`
        );
        return;
      }

      if (res.status === 404 && !json?.error) {
        setErrorCode('ENDPOINT_NOT_DEPLOYED');
        setErrorMsg(
          'La route /api/analyses/custom n’est pas encore déployée sur ce serveur Render. Synchronisez DRABO73 puis réessayez.'
        );
        return;
      }

      if (!json) {
        setErrorCode(`HTTP_${res.status}`);
        setErrorMsg(`Réponse inattendue du serveur (HTTP ${res.status}). Aucune donnée fictive générée.`);
        return;
      }

      if (json.status === 'AMBIGUOUS') {
        setResult(null);
        setAmbiguousState({
          message: json.message || 'Plusieurs équipes officielles correspondent. Veuillez sélectionner les équipes exactes.',
          homeCandidates: json.homeCandidates || [],
          awayCandidates: json.awayCandidates || []
        });
        return;
      }

      if (!res.ok || json.status === 'ERROR' || !json.success) {
        setResult(null);
        setErrorCode(json.error || `HTTP_${res.status}`);
        setErrorMsg(
          json.message ||
            `Impossible d’analyser ce duel (HTTP ${res.status}). Vérifiez les noms des équipes.`
        );
        return;
      }

      setResult(json);
    } catch (err: any) {
      setErrorCode('NETWORK_ERROR');
      setErrorMsg(`Erreur réseau lors de l’appel au serveur (${err?.message || 'connexion interrompue'}).`);
    } finally {
      setIsLoading(false);
    }
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    void runAnalysis();
  };

  const handlePickHomeCandidate = (team: OfficialTeamSummary) => {
    setHomeInput(team.name);
    setSelectedHomeId(team.id);
    if (selectedAwayId) {
      void runAnalysis(team.id, selectedAwayId, team.name, awayInput);
    } else if (ambiguousState?.awayCandidates?.length === 1) {
      const onlyAway = ambiguousState.awayCandidates[0];
      setAwayInput(onlyAway.name);
      setSelectedAwayId(onlyAway.id);
      void runAnalysis(team.id, onlyAway.id, team.name, onlyAway.name);
    }
  };

  const handlePickAwayCandidate = (team: OfficialTeamSummary) => {
    setAwayInput(team.name);
    setSelectedAwayId(team.id);
    if (selectedHomeId) {
      void runAnalysis(selectedHomeId, team.id, homeInput, team.name);
    } else if (ambiguousState?.homeCandidates?.length === 1) {
      const onlyHome = ambiguousState.homeCandidates[0];
      setHomeInput(onlyHome.name);
      setSelectedHomeId(onlyHome.id);
      void runAnalysis(onlyHome.id, team.id, onlyHome.name, team.name);
    }
  };

  const analysis = result?.analysis;
  const homeForm = analysis?.homeForm;
  const awayForm = analysis?.awayForm;
  const homeTeam = result?.homeTeam;
  const awayTeam = result?.awayTeam;
  const reliability = result?.reliability;

  return (
    <div className="bg-[#121218] border border-[#d4af37]/50 rounded-xl p-3 space-y-2.5 shadow-lg shadow-black/40">
      <div className="flex items-center justify-between gap-2">
        <div>
          <h4 className="text-[11px] font-black text-[#f3cf55] uppercase tracking-wider flex items-center gap-1.5">
            <Search className="w-3.5 h-3.5 text-[#d4af37]" />
            <span>ANALYSE PERSONNALISÉE</span>
          </h4>
          <p className="text-[9px] text-gray-400 mt-0.5">
            Saisissez deux équipes officielles (football-data.org V4 via serveur Render). Zéro donnée fictive.
          </p>
        </div>
        {targetLabel && (
          <span className="shrink-0 text-[8px] font-bold px-1.5 py-0.5 rounded bg-[#1d190f] border border-[#3a3019] text-[#e7cb6e]">
            {targetLabel}
          </span>
        )}
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
          <div>
            <label className="block text-[9px] font-bold text-[#e7cb6e] uppercase mb-1">
              Équipe à domicile
            </label>
            <input
              type="text"
              value={homeInput}
              onChange={(e) => {
                setHomeInput(e.target.value);
                setSelectedHomeId(null);
              }}
              placeholder="Ex : Real Madrid, Arsenal, PSG..."
              maxLength={80}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d0d12] border border-[#3a3019] text-[11px] text-white placeholder:text-gray-500 focus:outline-none focus:border-[#d4af37]"
            />
          </div>
          <div>
            <label className="block text-[9px] font-bold text-[#e7cb6e] uppercase mb-1">
              Équipe à l’extérieur
            </label>
            <input
              type="text"
              value={awayInput}
              onChange={(e) => {
                setAwayInput(e.target.value);
                setSelectedAwayId(null);
              }}
              placeholder="Ex : Barcelona, Liverpool, Bayern..."
              maxLength={80}
              className="w-full px-2.5 py-1.5 rounded-lg bg-[#0d0d12] border border-[#3a3019] text-[11px] text-white placeholder:text-gray-500 focus:outline-none focus:border-[#d4af37]"
            />
          </div>
        </div>

        <button
          type="submit"
          disabled={isLoading || cooldownSecondsLeft > 0}
          className="w-full py-2 rounded-lg bg-gradient-to-r from-[#b89122] via-[#e2c057] to-[#b89122] text-black font-black text-[10px] uppercase tracking-wider flex items-center justify-center gap-1.5 disabled:opacity-50 disabled:cursor-not-allowed transition-opacity"
        >
          {isLoading ? (
            <>
              <RefreshCw className="w-3.5 h-3.5 animate-spin" />
              <span>Analyse officielle en cours...</span>
            </>
          ) : cooldownSecondsLeft > 0 ? (
            <span>Limite 429 — patientez {cooldownSecondsLeft}s</span>
          ) : (
            <>
              <Search className="w-3.5 h-3.5" />
              <span>ANALYSER LE MATCH</span>
            </>
          )}
        </button>
      </form>

      {errorMsg && (
        <div
          className={`p-2 rounded-lg border text-[10px] flex items-start gap-1.5 ${
            errorCode === 'RATE_LIMIT_EXCEEDED'
              ? 'bg-amber-950/60 border-amber-500/40 text-amber-200'
              : 'bg-red-950/60 border-red-500/40 text-red-200'
          }`}
        >
          <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
          <span>{errorMsg}</span>
        </div>
      )}

      {ambiguousState && (
        <div className="p-2.5 rounded-lg bg-[#1d180e] border border-[#d4af37]/50 space-y-2 text-[10px]">
          <div className="text-[#f3cf55] font-bold flex items-start gap-1.5">
            <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
            <span>{ambiguousState.message}</span>
          </div>
          {ambiguousState.homeCandidates.length > 0 && (
            <div className="space-y-1">
              <div className="text-[9px] uppercase font-bold text-gray-300">Domicile :</div>
              <div className="flex flex-wrap gap-1.5">
                {ambiguousState.homeCandidates.map((t) => (
                  <button
                    key={`h-${t.id}`}
                    type="button"
                    onClick={() => handlePickHomeCandidate(t)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors ${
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
              <div className="text-[9px] uppercase font-bold text-gray-300">Extérieur :</div>
              <div className="flex flex-wrap gap-1.5">
                {ambiguousState.awayCandidates.map((t) => (
                  <button
                    key={`a-${t.id}`}
                    type="button"
                    onClick={() => handlePickAwayCandidate(t)}
                    className={`flex items-center gap-1.5 px-2 py-1 rounded-lg border text-[10px] font-semibold transition-colors ${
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

      {result && result.success && homeTeam && awayTeam && analysis && (
        <div className="space-y-2.5 pt-2 border-t border-[#2f2716]">
          {/* En-tête du duel */}
          <div className="flex items-center justify-between gap-2 bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2.5">
            <div className="flex items-center gap-2 min-w-0 flex-1">
              <TeamCrest team={homeTeam} />
              <div className="min-w-0">
                <div className="text-[11px] font-black text-white truncate">{homeTeam.name}</div>
                <div className="text-[8px] text-[#e7cb6e] font-semibold">DOMICILE</div>
              </div>
            </div>
            <span className="text-[10px] font-black text-[#d4af37] px-1.5 shrink-0">VS</span>
            <div className="flex items-center gap-2 min-w-0 flex-1 justify-end text-right">
              <div className="min-w-0">
                <div className="text-[11px] font-black text-white truncate">{awayTeam.name}</div>
                <div className="text-[8px] text-[#e7cb6e] font-semibold">EXTÉRIEUR</div>
              </div>
              <TeamCrest team={awayTeam} />
            </div>
          </div>

          {result.staleWarning && (
            <div className="p-2 rounded-lg bg-amber-950/60 border border-amber-500/40 text-[9px] text-amber-200">
              ⚠️ {result.staleWarning}
            </div>
          )}

          {/* Badge de fiabilité */}
          {reliability?.warning ? (
            <div className="p-2 rounded-lg bg-amber-950/60 border border-amber-500/50 text-[9px] text-amber-200 flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5 text-amber-400" />
              <div>
                <strong className="text-amber-300">Données partielles ou insuffisantes : </strong>
                {reliability.warning}
              </div>
            </div>
          ) : (
            <div className="p-2 rounded-lg bg-emerald-950/50 border border-emerald-500/40 text-[9px] text-emerald-200 flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-emerald-400" />
              <span>
                5/5 derniers matchs officiels terminés vérifiés par équipe ({result.provider || 'football-data.org V4'}).
              </span>
            </div>
          )}

          {analysis.insufficientData ? (
            <div className="p-3 rounded-lg bg-[#1a1610] border border-[#3a3019] text-[10px] text-gray-200 text-center">
              {analysis.reason || 'Données officielles insuffisantes pour calculer un modèle de Poisson fiable.'}
            </div>
          ) : (
            <>
              {/* 1 / N / 2 */}
              {analysis.probabilities && (
                <div className="space-y-1">
                  <div className="text-[9px] font-black uppercase text-[#f3cf55] tracking-wider">
                    Probabilités 1 / N / 2 (Poisson)
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-center">
                      <div className="text-[8px] text-gray-400 font-bold">1 ({homeTeam.tla || 'DOM'})</div>
                      <div className="text-xs font-black text-[#f3cf55]">{analysis.probabilities.homeWin}</div>
                    </div>
                    <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-center">
                      <div className="text-[8px] text-gray-400 font-bold">N (NUL)</div>
                      <div className="text-xs font-black text-white">{analysis.probabilities.draw}</div>
                    </div>
                    <div className="bg-[#0d0d12] border border-[#3a3019] rounded-lg p-2 text-center">
                      <div className="text-[8px] text-gray-400 font-bold">2 ({awayTeam.tla || 'EXT'})</div>
                      <div className="text-xs font-black text-[#f3cf55]">{analysis.probabilities.awayWin}</div>
                    </div>
                  </div>
                </div>
              )}

              {/* Double chance 1X / X2 / 12 */}
              {analysis.doubleChance && (
                <div className="space-y-1">
                  <div className="text-[9px] font-black uppercase text-[#f3cf55] tracking-wider">
                    Double Chance
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {[
                      { code: '1X', pct: analysis.doubleChance.choice1X.estimatedProbability },
                      { code: 'X2', pct: analysis.doubleChance.choiceX2.estimatedProbability },
                      { code: '12', pct: analysis.doubleChance.choice12.estimatedProbability }
                    ].map((dc) => (
                      <div key={dc.code} className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-1.5 text-center">
                        <div className="text-[8px] text-gray-400 font-bold">{dc.code}</div>
                        <div className="text-[11px] font-black text-emerald-300">{dc.pct}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Plus / Moins de buts (0.5 → 4.5) & BTTS OUI / NON */}
              {analysis.goalsEstimation && (() => {
                const ge = analysis.goalsEstimation;
                const goalRows = [
                  { line: '0.5', over: ge.over0_5, under: ge.under0_5 },
                  { line: '1.5', over: ge.over1_5, under: ge.under1_5 },
                  { line: '2.5', over: ge.over2_5, under: ge.under2_5 },
                  { line: '3.5', over: ge.over3_5, under: ge.under3_5 },
                  { line: '4.5', over: ge.over4_5, under: ge.under4_5 },
                ].filter((r) => r.over || r.under);
                const parsePct = (raw?: string) => {
                  if (!raw) return null;
                  const n = parseFloat(String(raw).replace('%', '').replace(',', '.'));
                  return Number.isFinite(n) ? n : null;
                };
                const bYes = typeof ge.bttsYesPct === 'number' ? ge.bttsYesPct : parsePct(ge.bttsYes || ge.bothTeamsScore);
                const bNo = typeof ge.bttsNoPct === 'number' ? ge.bttsNoPct : (bYes !== null ? Number((100 - bYes).toFixed(1)) : null);
                return (
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-1 text-[9px]">
                      <span className="font-black uppercase text-[#f3cf55] tracking-wider">Plus / Moins de buts (Poisson)</span>
                      <span className="text-gray-300 font-mono">
                        Total att. : <strong className="text-[#f5d77f]">{ge.expectedTotalGoals ?? 'N/D'}</strong>
                        {ge.mostLikelyGoalsRange ? ` • ${ge.mostLikelyGoalsRange}` : ''}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-1 text-center text-[9px]">
                      <div className="bg-[#181820] py-1 rounded text-gray-300 font-semibold">Ligne</div>
                      <div className="bg-[#181820] py-1 rounded text-emerald-300 font-semibold">Plus de</div>
                      <div className="bg-[#181820] py-1 rounded text-amber-300 font-semibold">Moins de</div>
                      {goalRows.map((row) => {
                        const oVal = parsePct(row.over);
                        const uVal = parsePct(row.under) ?? (oVal !== null ? Number((100 - oVal).toFixed(1)) : null);
                        return (
                          <React.Fragment key={row.line}>
                            <div className="bg-[#0d0d12] py-0.5 rounded text-gray-200 font-mono">{row.line}</div>
                            <div className="bg-[#0d0d12] py-0.5 rounded text-[#f3cf55] font-mono font-bold">{oVal !== null ? `${oVal.toFixed(1)}%` : 'N/D'}</div>
                            <div className="bg-[#0d0d12] py-0.5 rounded text-amber-200 font-mono">{uVal !== null ? `${uVal.toFixed(1)}%` : 'N/D'}</div>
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
                    {bYes !== null && bNo !== null && (
                      <div className="text-[8px] text-gray-400 text-center font-mono">
                        Vérification BTTS : OUI + NON = {(bYes + bNo).toFixed(1)}% • Plus + Moins = 100.0%
                      </div>
                    )}
                  </div>
                );
              })()}

              {/* 3 scores exacts les plus probables */}
              {analysis.exactScoresEstimated && analysis.exactScoresEstimated.length > 0 && (
                <div className="space-y-1">
                  <div className="text-[9px] font-black uppercase text-[#f3cf55] tracking-wider">
                    3 scores exacts les plus probables
                  </div>
                  <div className="grid grid-cols-3 gap-1.5">
                    {analysis.exactScoresEstimated.slice(0, 3).map((s, idx) => (
                      <div key={s.score} className="bg-[#18150e] border border-[#d4af37]/40 rounded-lg p-2 text-center">
                        <div className="text-[8px] text-[#e7cb6e] font-bold">#{idx + 1}</div>
                        <div className="text-xs font-black text-white">{s.score}</div>
                        <div className="text-[9px] text-[#f3cf55] font-bold">{s.probability}</div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Statistiques des 5 derniers matchs par équipe */}
              {homeForm && awayForm && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {[
                    { label: homeTeam.shortName || homeTeam.name, form: homeForm, isHomeTeam: true },
                    { label: awayTeam.shortName || awayTeam.name, form: awayForm, isHomeTeam: false }
                  ].map(({ label, form, isHomeTeam }) => (
                    <div key={`${label}-${isHomeTeam}`} className="bg-[#0d0d12] border border-[#2f2716] rounded-lg p-2 space-y-1">
                      <div className="flex items-center justify-between gap-1">
                        <span className="text-[10px] font-black text-[#f3cf55] truncate">{label}</span>
                        <span className="text-[8px] text-gray-400 shrink-0">{form.matchesCount}/5 matchs</span>
                      </div>
                      <div className="flex items-center gap-1 flex-wrap">
                        {(form.formResults || []).map((c, idx) => (
                          <FormBadge key={idx} char={c} />
                        ))}
                      </div>
                      <div className="text-[9px] text-gray-300 grid grid-cols-2 gap-x-2 gap-y-0.5 pt-0.5">
                        <span>BP moy : <strong className="text-white">{form.avgGoalsFor}</strong></span>
                        <span>BC moy : <strong className="text-white">{form.avgGoalsAgainst}</strong></span>
                        <span>
                          Dom : <strong className="text-white">
                            {form.homeWinRatePct !== null ? `${form.homeWinRatePct}%` : 'n/d'}
                          </strong>
                        </span>
                        <span>
                          Ext : <strong className="text-white">
                            {form.awayWinRatePct !== null ? `${form.awayWinRatePct}%` : 'n/d'}
                          </strong>
                        </span>
                      </div>
                      {form.recentResults && form.recentResults.length > 0 && (
                        <ul className="pt-1 border-t border-[#20202b] space-y-0.5 text-[8px] text-gray-400">
                          {form.recentResults.slice(0, 5).map((line, i) => (
                            <li key={i} className="truncate">{line}</li>
                          ))}
                        </ul>
                      )}
                    </div>
                  ))}
                </div>
              )}
              {/* Buts attendus (λ Poisson) */}
              {analysis.poissonParameters && (
                <div className="bg-[#0d0d12] border border-[#2f2716] rounded-lg px-2.5 py-1.5 flex items-center justify-between text-[9px] font-mono">
                  <span className="text-gray-300">λ Dom : <strong className="text-white">{Number(analysis.poissonParameters.lambdaHome).toFixed(2)}</strong></span>
                  <span className="text-gray-300">λ Ext : <strong className="text-white">{Number(analysis.poissonParameters.lambdaAway).toFixed(2)}</strong></span>
                  <span className="text-[#f3cf55]">Total att. : <strong>{analysis.goalsEstimation?.expectedTotalGoals ?? (Number(analysis.poissonParameters.lambdaHome) + Number(analysis.poissonParameters.lambdaAway)).toFixed(2)}</strong></span>
                </div>
              )}

              {/* Analyse 1ère mi-temps séparée (scores officiels score.halfTime uniquement) */}
              {analysis.halfTimePrediction && (
                <div className="bg-[#0d0d12] border border-[#d4af37]/30 rounded-lg p-2 space-y-1 text-[9px]">
                  <div className="flex items-center justify-between">
                    <span className="font-black uppercase text-[#f3cf55]">1ère Mi-Temps (Séparée)</span>
                    <span className={`text-[8px] font-bold ${analysis.halfTimePrediction.available ? 'text-emerald-300' : 'text-amber-300'}`}>
                      {analysis.halfTimePrediction.available ? 'OFFICIEL score.halfTime' : 'DONNÉES INSUFFISANTES'}
                    </span>
                  </div>
                  {analysis.halfTimePrediction.available && analysis.halfTimePrediction.probabilities ? (
                    <div className="space-y-1.5 text-gray-200">
                      <div className="grid grid-cols-3 gap-1 text-center font-mono">
                        <div className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                          <div className="text-[7px] text-gray-400">1 HT</div>
                          <strong className="text-[#f3cf55]">{analysis.halfTimePrediction.probabilities.home}</strong>
                        </div>
                        <div className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                          <div className="text-[7px] text-gray-400">N HT</div>
                          <strong className="text-white">{analysis.halfTimePrediction.probabilities.draw}</strong>
                        </div>
                        <div className="bg-[#181820] py-1 rounded border border-[#2b2719]">
                          <div className="text-[7px] text-gray-400">2 HT</div>
                          <strong className="text-[#f3cf55]">{analysis.halfTimePrediction.probabilities.away}</strong>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-1 text-center font-mono text-[8px]">
                        <div className="bg-[#14141b] py-1 rounded border border-[#2b2719]">+0.5 : <strong className="text-emerald-300">{analysis.halfTimePrediction.probabilities.over0_5}</strong></div>
                        <div className="bg-[#14141b] py-1 rounded border border-[#2b2719]">−0.5 : <strong className="text-amber-300">{analysis.halfTimePrediction.probabilities.under0_5}</strong></div>
                        <div className="bg-[#14141b] py-1 rounded border border-[#2b2719]">BTTS OUI : <strong className="text-emerald-300">{analysis.halfTimePrediction.probabilities.bttsYes}</strong></div>
                        <div className="bg-[#14141b] py-1 rounded border border-[#2b2719]">BTTS NON : <strong className="text-amber-300">{analysis.halfTimePrediction.probabilities.bttsNo}</strong></div>
                      </div>
                      {analysis.halfTimePrediction.probabilities.over1_5 && (
                        <div className="grid grid-cols-2 gap-1 text-center font-mono text-[8px]">
                          <div className="bg-[#14141b] py-0.5 rounded border border-[#2b2719]">+1.5 HT : <strong className="text-emerald-300">{analysis.halfTimePrediction.probabilities.over1_5}</strong></div>
                          <div className="bg-[#14141b] py-0.5 rounded border border-[#2b2719]">−1.5 HT : <strong className="text-amber-300">{analysis.halfTimePrediction.probabilities.under1_5 || 'N/D'}</strong></div>
                        </div>
                      )}
                      {analysis.halfTimePrediction.exactScores && analysis.halfTimePrediction.exactScores.length > 0 && (
                        <div className="grid grid-cols-3 gap-1 text-center">
                          {analysis.halfTimePrediction.exactScores.slice(0, 3).map((sc) => (
                            <div key={sc.score} className="bg-[#181820] py-1 rounded border border-[#2b2719] text-[8px]">
                              <div className="font-bold text-white font-mono">{sc.score}</div>
                              <div className="text-[#f3cf55] font-mono">{sc.probability}</div>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  ) : (
                    <div className="text-[8px] text-gray-400">
                      {analysis.halfTimePrediction.sourceNote || 'Scores officiels de 1ère mi-temps indisponibles (jamais déduits du score final).'}
                    </div>
                  )}
                </div>
              )}
            </>
          )}

          {/* Corners - Poisson (données réelles API-Football v3 ou saisie manuelle) */}
          {analysis.cornersData && (
            <CornersPoissonCard
              matchId={`custom_${homeTeam.id}_${awayTeam.id}`}
              matchName={`${homeTeam.name} vs ${awayTeam.name}`}
              cornersData={analysis.cornersData}
            />
          )}

          {/* Mention obligatoire */}
          <div className="p-2 rounded-lg bg-[#15120a] border border-[#3a3019] text-[8px] text-gray-300 flex items-start gap-1.5">
            <ShieldCheck className="w-3 h-3 text-[#d4af37] shrink-0 mt-0.5" />
            <span>
              {result.disclaimer ||
                'Estimations statistiques basées sur le modèle de Poisson et les matchs réellement terminés, jamais des garanties. LA CONFIANCE RESTE.'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
