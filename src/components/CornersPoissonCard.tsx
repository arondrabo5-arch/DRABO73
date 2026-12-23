import { useEffect, useMemo, useState } from 'react';
import { Calculator, RotateCcw, SlidersHorizontal } from 'lucide-react';

export interface MostOutcomePoisson {
  homeWinPct: number;
  drawPct: number;
  awayWinPct: number;
  sumCheckPct: number;
}

export interface PoissonOverUnderLine {
  line: number;
  overPct: number;
  underPct: number;
}

export interface SecondaryPoissonStat {
  key: 'shots' | 'shotsOnTarget' | 'yellowCards';
  label: string;
  sampleHome: number;
  sampleAway: number;
  teamAverages: {
    home: { avgFor: number; avgAgainst: number | null; matchesCount: number };
    away: { avgFor: number; avgAgainst: number | null; matchesCount: number };
  };
  expected: { home: number; away: number; total: number };
  overUnderLines: PoissonOverUnderLine[];
  mostPct: MostOutcomePoisson;
}

export interface CornersDataProp {
  available: boolean;
  insufficientData?: boolean;
  status?: string;
  statusLabel?: string;
  source?: string;
  updatedAtUtc?: string;
  cacheHit?: boolean;
  reasonCode?: string | null;
  providerConfigured?: boolean;
  recommendedSource?: string;
  reliability?: string;
  reliabilityExplanation?: string;
  dataDistinction?: {
    official: string;
    estimated: string;
  };
  firstHalfCorners?: {
    available: boolean;
    statusLabel: string;
    expectedTotal: number | null;
    note: string;
  };
  teamAverages?: {
    home: {
      avgFor: number;
      avgAgainst: number | null;
      matchesCount: number;
      avgForHome?: number | null;
      avgAgainstHome?: number | null;
      homeMatchesCount?: number;
      avgForAway?: number | null;
      avgAgainstAway?: number | null;
      awayMatchesCount?: number;
    };
    away: {
      avgFor: number;
      avgAgainst: number | null;
      matchesCount: number;
      avgForHome?: number | null;
      avgAgainstHome?: number | null;
      homeMatchesCount?: number;
      avgForAway?: number | null;
      avgAgainstAway?: number | null;
      awayMatchesCount?: number;
    };
  } | null;
  expectedCorners?: { home: number; away: number; total: number } | null;
  overUnderLines?: PoissonOverUnderLine[];
  mostCorners?: MostOutcomePoisson | null;
  extraStats?: {
    shots: SecondaryPoissonStat | null;
    shotsOnTarget: SecondaryPoissonStat | null;
    yellowCards: SecondaryPoissonStat | null;
  } | null;
  note: string;
  disclaimer?: string;
}

interface ManualEntry {
  homeCorners: string;
  awayCorners: string;
  homeShots?: string;
  awayShots?: string;
  homeSot?: string;
  awaySot?: string;
  homeYc?: string;
  awayYc?: string;
}

const STORAGE_KEY = 'drabo73_manual_corners_v1';
const CORNER_LINES_DISPLAY = [6.5, 7.5, 8.5, 9.5, 10.5, 11.5];

function poissonCdf(k: number, lambda: number): number {
  const safeLambda = Math.max(0, lambda);
  if (safeLambda === 0) return k >= 0 ? 1 : 0;
  let term = Math.exp(-safeLambda);
  let sum = term;
  for (let i = 1; i <= k; i++) {
    term *= safeLambda / i;
    sum += term;
  }
  return Math.max(0, Math.min(1, sum));
}

function computePoissonDistribution(lambdaHome: number, lambdaAway: number, lines: number[], maxK = 35) {
  const safeH = Math.max(0, lambdaHome);
  const safeA = Math.max(0, lambdaAway);
  const total = safeH + safeA;

  const overUnderLines: PoissonOverUnderLine[] = lines.map((line) => {
    const underExact = poissonCdf(Math.floor(line), total);
    const underPct = Number((underExact * 100).toFixed(1));
    const overPct = Number((100 - underPct).toFixed(1));
    return { line, overPct, underPct };
  });

  const pmfH: number[] = [];
  const pmfA: number[] = [];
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
  const homeWinPct = Number(((win1 / norm) * 100).toFixed(1));
  const drawPct = Number(((draw / norm) * 100).toFixed(1));
  const awayWinPct = Number((100 - homeWinPct - drawPct).toFixed(1));

  return {
    expected: {
      home: Number(safeH.toFixed(2)),
      away: Number(safeA.toFixed(2)),
      total: Number(total.toFixed(2)),
    },
    overUnderLines,
    most: {
      homeWinPct,
      drawPct,
      awayWinPct,
      sumCheckPct: Number((homeWinPct + drawPct + awayWinPct).toFixed(1)),
    } as MostOutcomePoisson,
  };
}

function parsePositiveNum(raw?: string, maxVal = 40): number | null {
  if (!raw || raw.trim() === '') return null;
  const n = Number(raw.trim().replace(',', '.'));
  if (!Number.isFinite(n) || n < 0 || n > maxVal) return null;
  return n;
}

function loadAllManualEntries(): Record<string, ManualEntry> {
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === 'object' ? parsed : {};
  } catch {
    return {};
  }
}

function saveManualEntry(matchKey: string, entry: ManualEntry | null) {
  try {
    const all = loadAllManualEntries();
    if (!entry) {
      delete all[matchKey];
    } else {
      all[matchKey] = entry;
    }
    window.localStorage.setItem(STORAGE_KEY, JSON.stringify(all));
  } catch {
    // Ignore storage quota errors
  }
}

function ExtraPoissonBlock({
  title,
  expected,
  overUnderLines,
  mostPct,
  sourceTag,
  unitLabel,
  team1Label,
  team2Label,
}: {
  title: string;
  expected: { home: number; away: number; total: number };
  overUnderLines: PoissonOverUnderLine[];
  mostPct: MostOutcomePoisson;
  sourceTag: string;
  unitLabel: string;
  team1Label: string;
  team2Label: string;
}) {
  return (
    <div className="bg-[#14141b] p-2 rounded border border-[#2b2719] space-y-1.5 text-[9px]">
      <div className="flex items-center justify-between gap-2">
        <span className="font-bold text-[#f5d77f]">{title} - Poisson</span>
        <span className="text-[7px] px-1.5 py-0.5 rounded bg-[#1d1a11] border border-[#d4af37]/30 text-[#f5d77f]">
          {sourceTag}
        </span>
      </div>
      <div className="flex flex-wrap gap-2 text-gray-300 font-mono text-[8px]">
        <span>{team1Label} : <strong className="text-white">{expected.home.toFixed(2)}</strong></span>
        <span>{team2Label} : <strong className="text-white">{expected.away.toFixed(2)}</strong></span>
        <span>Total attendu : <strong className="text-[#f5d77f]">{expected.total.toFixed(2)} {unitLabel}</strong></span>
      </div>
      <div className="grid grid-cols-3 gap-1 text-center">
        <div className="bg-[#181820] py-0.5 rounded text-gray-300 font-semibold">Ligne</div>
        <div className="bg-[#181820] py-0.5 rounded text-emerald-300 font-semibold">Plus de</div>
        <div className="bg-[#181820] py-0.5 rounded text-amber-300 font-semibold">Moins de</div>
        {overUnderLines.map((ln) => (
          <div key={ln.line} className="contents">
            <div className="bg-[#111116] py-0.5 rounded text-gray-200 font-mono">{ln.line}</div>
            <div className="bg-[#111116] py-0.5 rounded text-[#f5d77f] font-mono font-bold">{ln.overPct.toFixed(1)}%</div>
            <div className="bg-[#111116] py-0.5 rounded text-amber-200 font-mono">{ln.underPct.toFixed(1)}%</div>
          </div>
        ))}
      </div>
      <div className="grid grid-cols-3 gap-1 text-center pt-0.5">
        <div className="bg-[#111116] py-1 rounded border border-[#2b2719]">
          <div className="text-[7px] text-gray-400">1 ({team1Label})</div>
          <div className="font-bold text-[#f5d77f] font-mono">{mostPct.homeWinPct.toFixed(1)}%</div>
        </div>
        <div className="bg-[#111116] py-1 rounded border border-[#2b2719]">
          <div className="text-[7px] text-gray-400">X (Égalité)</div>
          <div className="font-bold text-white font-mono">{mostPct.drawPct.toFixed(1)}%</div>
        </div>
        <div className="bg-[#111116] py-1 rounded border border-[#2b2719]">
          <div className="text-[7px] text-gray-400">2 ({team2Label})</div>
          <div className="font-bold text-[#f5d77f] font-mono">{mostPct.awayWinPct.toFixed(1)}%</div>
        </div>
      </div>
    </div>
  );
}

export function CornersPoissonCard({
  matchId,
  matchName,
  cornersData,
}: {
  matchId: number | string;
  matchName?: string;
  cornersData: CornersDataProp;
}) {
  const matchKey = String(matchId || matchName || 'default');
  const [team1Name, team2Name] = useMemo(() => {
    const parts = String(matchName || '').split(/\s+vs\s+/i);
    return [parts[0]?.trim() || 'Équipe 1', parts[1]?.trim() || 'Équipe 2'];
  }, [matchName]);

  const [manual, setManual] = useState<ManualEntry>(() => {
    const saved = loadAllManualEntries()[matchKey];
    return saved || { homeCorners: '', awayCorners: '', homeShots: '', awayShots: '', homeSot: '', awaySot: '', homeYc: '', awayYc: '' };
  });
  const [showManualForm, setShowManualForm] = useState<boolean>(!cornersData.available);
  const [showExtraInputs, setShowExtraInputs] = useState<boolean>(false);

  useEffect(() => {
    const saved = loadAllManualEntries()[matchKey];
    setManual(saved || { homeCorners: '', awayCorners: '', homeShots: '', awayShots: '', homeSot: '', awaySot: '', homeYc: '', awayYc: '' });
    setShowManualForm(!cornersData.available || Boolean(saved?.homeCorners && saved?.awayCorners));
  }, [matchKey, cornersData.available]);

  const updateManualField = (field: keyof ManualEntry, value: string) => {
    setManual((prev) => {
      const next = { ...prev, [field]: value };
      const hasAny = Object.values(next).some((v) => String(v || '').trim() !== '');
      saveManualEntry(matchKey, hasAny ? next : null);
      return next;
    });
  };

  const resetManual = () => {
    const empty: ManualEntry = { homeCorners: '', awayCorners: '', homeShots: '', awayShots: '', homeSot: '', awaySot: '', homeYc: '', awayYc: '' };
    setManual(empty);
    saveManualEntry(matchKey, null);
  };

  const parsedManualH = parsePositiveNum(manual.homeCorners, 25);
  const parsedManualA = parsePositiveNum(manual.awayCorners, 25);
  const hasManualCorners = parsedManualH !== null && parsedManualA !== null;

  const manualPoisson = useMemo(() => {
    if (!hasManualCorners) return null;
    return computePoissonDistribution(parsedManualH!, parsedManualA!, CORNER_LINES_DISPLAY, 35);
  }, [hasManualCorners, parsedManualH, parsedManualA]);

  const apiAvailable = Boolean(cornersData.available && cornersData.expectedCorners && cornersData.overUnderLines && cornersData.overUnderLines.length > 0);
  const apiMostCorners = useMemo(() => {
    if (!apiAvailable || !cornersData.expectedCorners) return null;
    if (cornersData.mostCorners) return cornersData.mostCorners;
    return computePoissonDistribution(cornersData.expectedCorners.home, cornersData.expectedCorners.away, CORNER_LINES_DISPLAY, 35).most;
  }, [apiAvailable, cornersData.expectedCorners, cornersData.mostCorners]);

  const activeSource: 'manual' | 'api' | 'none' = hasManualCorners ? 'manual' : apiAvailable ? 'api' : 'none';

  const activeExpected = activeSource === 'manual' && manualPoisson
    ? manualPoisson.expected
    : activeSource === 'api' && cornersData.expectedCorners
      ? cornersData.expectedCorners
      : null;

  const activeLines: PoissonOverUnderLine[] = useMemo(() => {
    if (activeSource === 'manual' && manualPoisson) return manualPoisson.overUnderLines;
    if (activeSource === 'api' && cornersData.expectedCorners) {
      const apiMap = new Map((cornersData.overUnderLines || []).map((l) => [l.line, l]));
      const lamTot = cornersData.expectedCorners.total;
      return CORNER_LINES_DISPLAY.map((line) => {
        const hit = apiMap.get(line);
        if (hit) return hit;
        const underExact = poissonCdf(Math.floor(line), lamTot);
        const underPct = Number((underExact * 100).toFixed(1));
        return { line, overPct: Number((100 - underPct).toFixed(1)), underPct };
      });
    }
    return [];
  }, [activeSource, manualPoisson, cornersData.expectedCorners, cornersData.overUnderLines]);

  const activeMost = activeSource === 'manual' && manualPoisson ? manualPoisson.most : apiMostCorners;
  const under95Line = activeLines.find((l) => l.line === 9.5) || null;

  // Extra stats (Tirs, Tirs cadrés, Cartons jaunes) — API ou saisie manuelle optionnelle
  const manualShotsH = parsePositiveNum(manual.homeShots, 45);
  const manualShotsA = parsePositiveNum(manual.awayShots, 45);
  const manualSotH = parsePositiveNum(manual.homeSot, 25);
  const manualSotA = parsePositiveNum(manual.awaySot, 25);
  const manualYcH = parsePositiveNum(manual.homeYc, 12);
  const manualYcA = parsePositiveNum(manual.awayYc, 12);

  const manualShots = manualShotsH !== null && manualShotsA !== null
    ? computePoissonDistribution(manualShotsH, manualShotsA, [19.5, 22.5, 24.5, 26.5, 28.5], 45)
    : null;
  const manualSot = manualSotH !== null && manualSotA !== null
    ? computePoissonDistribution(manualSotH, manualSotA, [6.5, 7.5, 8.5, 9.5, 10.5], 30)
    : null;
  const manualYc = manualYcH !== null && manualYcA !== null
    ? computePoissonDistribution(manualYcH, manualYcA, [2.5, 3.5, 4.5, 5.5], 20)
    : null;

  const team1Short = team1Name.split(' ').slice(0, 2).join(' ');
  const team2Short = team2Name.split(' ').slice(0, 2).join(' ');

  return (
    <div className="bg-[#111116] p-2.5 rounded-lg border border-[#d4af37]/35 text-[10px] space-y-2">
      {/* Header */}
      <div className="flex items-center justify-between gap-2 flex-wrap">
        <span className="font-bold text-[#f5d77f] flex items-center gap-1.5">
          <Calculator className="w-3.5 h-3.5" />
          <span>Corners - Poisson</span>
        </span>
        <div className="flex items-center gap-1.5">
          {activeSource === 'api' && (
            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold bg-emerald-950 text-emerald-300 border border-emerald-700/40">
              Officiel + Estimation ({cornersData.reliability || 'Modérée'})
            </span>
          )}
          {activeSource === 'manual' && (
            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold bg-[#2a220f] text-[#f5d77f] border border-[#d4af37]/50">
              Estimation (Saisie manuelle)
            </span>
          )}
          {activeSource === 'none' && (
            <span className="px-1.5 py-0.5 rounded text-[8px] font-bold bg-amber-950 text-amber-300 border border-amber-700/40">
              DONNÉES INDISPONIBLES
            </span>
          )}
          <button
            type="button"
            onClick={() => setShowManualForm((v) => !v)}
            className="px-1.5 py-0.5 rounded text-[8px] font-semibold bg-[#181820] text-gray-200 border border-[#2b2719] hover:border-[#d4af37]/60 flex items-center gap-1"
            title="Saisir ou modifier les moyennes de corners manuellement"
          >
            <SlidersHorizontal className="w-2.5 h-2.5 text-[#f5d77f]" />
            <span>{showManualForm ? 'Masquer saisie' : 'Saisie manuelle'}</span>
          </button>
        </div>
      </div>

      {/* Formulaire de saisie manuelle (instantané) */}
      {(showManualForm || activeSource === 'none') && (
        <div className="bg-[#181820] p-2 rounded border border-[#2b2719] space-y-1.5 text-[9px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-[#f5d77f] font-semibold">
              {apiAvailable
                ? 'Saisie manuelle optionnelle (remplace le calcul API) :'
                : 'API sans corners pour ce match — entrez les moyennes :'}
            </span>
            {(manual.homeCorners || manual.awayCorners || manual.homeShots || manual.homeSot || manual.homeYc) && (
              <button
                type="button"
                onClick={resetManual}
                className="text-[8px] text-amber-300 hover:text-amber-200 flex items-center gap-0.5"
              >
                <RotateCcw className="w-2.5 h-2.5" />
                Réinitialiser
              </button>
            )}
          </div>
          <div className="grid grid-cols-2 gap-1.5">
            <label className="space-y-0.5">
              <span className="text-[8px] text-gray-400 block truncate">Corners moyens {team1Short}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                max="25"
                placeholder="ex: 5.4"
                value={manual.homeCorners}
                onChange={(e) => updateManualField('homeCorners', e.target.value)}
                aria-label="Corners moyens équipe 1"
                className="w-full px-2 py-1 rounded bg-[#111116] border border-[#2b2719] focus:border-[#d4af37] outline-none text-white font-mono text-[10px]"
              />
            </label>
            <label className="space-y-0.5">
              <span className="text-[8px] text-gray-400 block truncate">Corners moyens {team2Short}</span>
              <input
                type="number"
                inputMode="decimal"
                step="0.1"
                min="0"
                max="25"
                placeholder="ex: 4.2"
                value={manual.awayCorners}
                onChange={(e) => updateManualField('awayCorners', e.target.value)}
                aria-label="Corners moyens équipe 2"
                className="w-full px-2 py-1 rounded bg-[#111116] border border-[#2b2719] focus:border-[#d4af37] outline-none text-white font-mono text-[10px]"
              />
            </label>
          </div>
          <div className="text-[8px] text-gray-400">
            Recalcul instantané par la loi de Poisson. Tant qu’aucune donnée API ni saisie manuelle n’est fournie, aucun chiffre n’est inventé.
          </div>
        </div>
      )}

      {/* Résultats Corners - Poisson (API OU saisie manuelle) */}
      {activeExpected && activeLines.length > 0 && activeMost ? (
        <div className="space-y-1.5 text-[9px]">
          {/* Moyennes API domicile / extérieur (5 à 10 derniers matchs) */}
          {activeSource === 'api' && cornersData.teamAverages && (
            <div className="grid grid-cols-2 gap-1 text-[8px]">
              <div className="bg-[#14141b] px-2 py-1 rounded border border-[#242016] space-y-0.5">
                <div className="text-gray-400">Domicile ({cornersData.teamAverages.home.matchesCount}M)</div>
                <div className="text-white font-mono">
                  Obtenus : <strong className="text-[#f5d77f]">{cornersData.teamAverages.home.avgFor}</strong> • Concédés : <strong>{cornersData.teamAverages.home.avgAgainst ?? 'N/D'}</strong>
                </div>
                {(cornersData.teamAverages.home.homeMatchesCount || 0) > 0 && (
                  <div className="text-gray-400 font-mono">
                    À dom. ({cornersData.teamAverages.home.homeMatchesCount}M) : {cornersData.teamAverages.home.avgForHome ?? 'N/D'} / {cornersData.teamAverages.home.avgAgainstHome ?? 'N/D'}
                  </div>
                )}
                {(cornersData.teamAverages.home.awayMatchesCount || 0) > 0 && (
                  <div className="text-gray-400 font-mono">
                    À l’ext. ({cornersData.teamAverages.home.awayMatchesCount}M) : {cornersData.teamAverages.home.avgForAway ?? 'N/D'} / {cornersData.teamAverages.home.avgAgainstAway ?? 'N/D'}
                  </div>
                )}
              </div>
              <div className="bg-[#14141b] px-2 py-1 rounded border border-[#242016] space-y-0.5">
                <div className="text-gray-400">Extérieur ({cornersData.teamAverages.away.matchesCount}M)</div>
                <div className="text-white font-mono">
                  Obtenus : <strong className="text-[#f5d77f]">{cornersData.teamAverages.away.avgFor}</strong> • Concédés : <strong>{cornersData.teamAverages.away.avgAgainst ?? 'N/D'}</strong>
                </div>
                {(cornersData.teamAverages.away.homeMatchesCount || 0) > 0 && (
                  <div className="text-gray-400 font-mono">
                    À dom. ({cornersData.teamAverages.away.homeMatchesCount}M) : {cornersData.teamAverages.away.avgForHome ?? 'N/D'} / {cornersData.teamAverages.away.avgAgainstHome ?? 'N/D'}
                  </div>
                )}
                {(cornersData.teamAverages.away.awayMatchesCount || 0) > 0 && (
                  <div className="text-gray-400 font-mono">
                    À l’ext. ({cornersData.teamAverages.away.awayMatchesCount}M) : {cornersData.teamAverages.away.avgForAway ?? 'N/D'} / {cornersData.teamAverages.away.avgAgainstAway ?? 'N/D'}
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Corners attendus Éq 1 / Éq 2 / Total */}
          <div className="grid grid-cols-3 gap-1 text-center">
            <div className="bg-[#181820] py-1 px-1 rounded border border-[#2b2719]">
              <div className="text-[7px] text-gray-400 truncate">Attendus {team1Short}</div>
              <div className="text-xs font-black text-white font-mono">{activeExpected.home.toFixed(2)}</div>
            </div>
            <div className="bg-[#181820] py-1 px-1 rounded border border-[#2b2719]">
              <div className="text-[7px] text-gray-400 truncate">Attendus {team2Short}</div>
              <div className="text-xs font-black text-white font-mono">{activeExpected.away.toFixed(2)}</div>
            </div>
            <div className="bg-[#181820] py-1 px-1 rounded border border-[#d4af37]/40">
              <div className="text-[7px] text-[#f5d77f] font-semibold">Total attendu</div>
              <div className="text-xs font-black text-[#f5d77f] font-mono">{activeExpected.total.toFixed(2)}</div>
            </div>
          </div>

          {/* Tableau Plus de / Moins de (6.5 → 11.5) — même style que Total de buts */}
          <div className="grid grid-cols-3 gap-1 text-center">
            <div className="bg-[#181820] py-1 rounded text-gray-300 font-semibold">Ligne</div>
            <div className="bg-[#181820] py-1 rounded text-emerald-300 font-semibold">Plus de</div>
            <div className="bg-[#181820] py-1 rounded text-amber-300 font-semibold">Moins de</div>
            {activeLines.map((ln) => (
              <div key={ln.line} className="contents">
                <div className={`py-0.5 rounded font-mono ${ln.line === 9.5 ? 'bg-[#1d1a11] text-[#f5d77f] font-bold border border-[#d4af37]/30' : 'bg-[#14141b] text-gray-200'}`}>
                  {ln.line}
                </div>
                <div className="bg-[#14141b] py-0.5 rounded text-[#f5d77f] font-mono font-bold">{ln.overPct.toFixed(1)}%</div>
                <div className={`py-0.5 rounded font-mono ${ln.line === 9.5 ? 'bg-[#1d1a11] text-amber-300 font-bold border border-amber-700/35' : 'bg-[#14141b] text-amber-200'}`}>
                  {ln.underPct.toFixed(1)}%
                </div>
              </div>
            ))}
          </div>

          {/* Mise en avant Moins de 9.5 corners */}
          {under95Line && (
            <div className="bg-[#181820] p-1.5 rounded border border-[#d4af37]/30 flex items-center justify-between text-[9px]">
              <span className="text-gray-300 font-semibold">Moins de 9.5 corners (Estimation)</span>
              <strong className="text-amber-300 font-mono text-xs">{under95Line.underPct.toFixed(1)}%</strong>
            </div>
          )}

          {/* Équipe avec le plus de corners : 1 / X / 2 */}
          <div className="bg-[#181820] p-2 rounded border border-[#d4af37]/30 space-y-1">
            <div className="text-[9px] font-bold text-[#f5d77f]">
              Équipe avec le plus de corners (1 / X / 2 — Estimation)
            </div>
            <div className="grid grid-cols-3 gap-1.5 text-center">
              <div className="bg-[#111116] py-1 rounded border border-[#2b2719]">
                <div className="text-[8px] text-gray-400 truncate">1 ({team1Short})</div>
                <div className="text-xs font-black text-[#f5d77f] font-mono">{activeMost.homeWinPct.toFixed(1)}%</div>
              </div>
              <div className="bg-[#111116] py-1 rounded border border-[#2b2719]">
                <div className="text-[8px] text-gray-400">X (Égalité)</div>
                <div className="text-xs font-black text-white font-mono">{activeMost.drawPct.toFixed(1)}%</div>
              </div>
              <div className="bg-[#111116] py-1 rounded border border-[#2b2719]">
                <div className="text-[8px] text-gray-400 truncate">2 ({team2Short})</div>
                <div className="text-xs font-black text-[#f5d77f] font-mono">{activeMost.awayWinPct.toFixed(1)}%</div>
              </div>
            </div>
            <div className="text-[8px] text-gray-400 text-center font-mono">
              Vérification : 1 + X + 2 = {activeMost.sumCheckPct.toFixed(1)}% • Estimation Poisson sans garantie
            </div>
          </div>

          <div className="bg-[#14141b] px-2 py-1 rounded border border-[#2b2719] flex items-center justify-between gap-2 text-[8px]">
            <span className="text-gray-300 font-semibold">Corners 1ère mi-temps</span>
            <span className="text-amber-300 font-bold">
              {cornersData.firstHalfCorners?.statusLabel || 'Données insuffisantes'}
            </span>
          </div>

          {activeSource === 'api' && cornersData.reliabilityExplanation && (
            <div className="text-[8px] text-[#f5d77f]/90 leading-snug bg-[#181611] px-2 py-1 rounded border border-[#d4af37]/25">
              <strong className="text-[#f5d77f]">Confiance ({cornersData.reliability}) : </strong>
              {cornersData.reliabilityExplanation}
            </div>
          )}
          <div className="text-[8px] text-gray-400">
            {activeSource === 'manual'
              ? 'Source : Saisie manuelle utilisateur • Statut : Estimation Poisson (jamais présenté comme donnée officielle API).'
              : `Source : ${cornersData.source || 'API-Football v3'} • Qualité : ${cornersData.reliability || 'Modérée'}${cornersData.updatedAtUtc ? ` • MAJ : ${cornersData.updatedAtUtc.slice(0, 16).replace('T', ' ')} UTC` : ''}${cornersData.cacheHit ? ' (cache)' : ''} • Estimation Poisson indépendante des buts.`}
          </div>
        </div>
      ) : (
        <div className="space-y-1 text-[9px]">
          <div className="text-amber-300 font-bold tracking-wide">
            DONNÉES INDISPONIBLES{cornersData.reasonCode ? ` (${cornersData.reasonCode})` : ''}
          </div>
          {cornersData.reasonCode === 'ACCOUNT_SUSPENDED' && (
            <div className="bg-red-950/60 border border-red-500/40 rounded px-2 py-1 text-[8px] text-red-200 leading-snug">
              Compte API-Football v3 suspendu : vérifiez ou réactivez l’abonnement sur dashboard.api-football.com puis mettez à jour API_FOOTBALL_KEY sur Render.
            </div>
          )}
          <div className="text-gray-300 leading-snug">{cornersData.note}</div>
          <div className="bg-[#14141b] px-2 py-1 rounded border border-[#2b2719] flex items-center justify-between gap-2 text-[8px]">
            <span className="text-gray-300 font-semibold">Corners 1ère mi-temps</span>
            <span className="text-amber-300 font-bold">
              {cornersData.firstHalfCorners?.statusLabel || 'Données insuffisantes'}
            </span>
          </div>
          <div className="text-[8px] text-gray-400">
            Source : {cornersData.source || 'football-data.org API V4'} • Astuce : entrez ci-dessus les corners moyens des 2 équipes pour obtenir instantanément l’estimation Poisson.
          </div>
        </div>
      )}

      {/* Statistiques bonus : Tirs, Tirs cadrés, Cartons jaunes (Poisson si données API ou saisie manuelle) */}
      {(cornersData.extraStats?.shots || manualShots) && (
        <ExtraPoissonBlock
          title="Tirs"
          expected={manualShots ? manualShots.expected : cornersData.extraStats!.shots!.expected}
          overUnderLines={manualShots ? manualShots.overUnderLines : cornersData.extraStats!.shots!.overUnderLines}
          mostPct={manualShots ? manualShots.most : cornersData.extraStats!.shots!.mostPct}
          sourceTag={manualShots ? 'Estimation (manuel)' : `API (${cornersData.extraStats!.shots!.sampleHome}M/${cornersData.extraStats!.shots!.sampleAway}M)`}
          unitLabel="tirs"
          team1Label={team1Short}
          team2Label={team2Short}
        />
      )}
      {(cornersData.extraStats?.shotsOnTarget || manualSot) && (
        <ExtraPoissonBlock
          title="Tirs cadrés"
          expected={manualSot ? manualSot.expected : cornersData.extraStats!.shotsOnTarget!.expected}
          overUnderLines={manualSot ? manualSot.overUnderLines : cornersData.extraStats!.shotsOnTarget!.overUnderLines}
          mostPct={manualSot ? manualSot.most : cornersData.extraStats!.shotsOnTarget!.mostPct}
          sourceTag={manualSot ? 'Estimation (manuel)' : `API (${cornersData.extraStats!.shotsOnTarget!.sampleHome}M/${cornersData.extraStats!.shotsOnTarget!.sampleAway}M)`}
          unitLabel="cadrés"
          team1Label={team1Short}
          team2Label={team2Short}
        />
      )}
      {(cornersData.extraStats?.yellowCards || manualYc) && (
        <ExtraPoissonBlock
          title="Cartons jaunes"
          expected={manualYc ? manualYc.expected : cornersData.extraStats!.yellowCards!.expected}
          overUnderLines={manualYc ? manualYc.overUnderLines : cornersData.extraStats!.yellowCards!.overUnderLines}
          mostPct={manualYc ? manualYc.most : cornersData.extraStats!.yellowCards!.mostPct}
          sourceTag={manualYc ? 'Estimation (manuel)' : `API (${cornersData.extraStats!.yellowCards!.sampleHome}M/${cornersData.extraStats!.yellowCards!.sampleAway}M)`}
          unitLabel="cartons"
          team1Label={team1Short}
          team2Label={team2Short}
        />
      )}

      {/* Accordéon optionnel : saisie manuelle Tirs / Tirs cadrés / Cartons jaunes */}
      <div className="pt-1 border-t border-[#242016]">
        <button
          type="button"
          onClick={() => setShowExtraInputs((v) => !v)}
          className="text-[8px] text-[#f5d77f] hover:text-[#fff2be] font-semibold"
        >
          {showExtraInputs ? '− Masquer' : '+'} Tirs, Tirs cadrés & Cartons jaunes (Poisson optionnel)
        </button>
        {showExtraInputs && (
          <div className="mt-1.5 grid grid-cols-2 gap-1.5 text-[8px]">
            <label className="space-y-0.5">
              <span className="text-gray-400">Tirs moy. {team1Short}</span>
              <input type="number" step="0.1" min="0" max="45" placeholder="ex: 13.5" value={manual.homeShots || ''} onChange={(e) => updateManualField('homeShots', e.target.value)} className="w-full px-1.5 py-0.5 rounded bg-[#181820] border border-[#2b2719] text-white font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-gray-400">Tirs moy. {team2Short}</span>
              <input type="number" step="0.1" min="0" max="45" placeholder="ex: 10.2" value={manual.awayShots || ''} onChange={(e) => updateManualField('awayShots', e.target.value)} className="w-full px-1.5 py-0.5 rounded bg-[#181820] border border-[#2b2719] text-white font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-gray-400">Tirs cadrés moy. {team1Short}</span>
              <input type="number" step="0.1" min="0" max="25" placeholder="ex: 5.1" value={manual.homeSot || ''} onChange={(e) => updateManualField('homeSot', e.target.value)} className="w-full px-1.5 py-0.5 rounded bg-[#181820] border border-[#2b2719] text-white font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-gray-400">Tirs cadrés moy. {team2Short}</span>
              <input type="number" step="0.1" min="0" max="25" placeholder="ex: 3.8" value={manual.awaySot || ''} onChange={(e) => updateManualField('awaySot', e.target.value)} className="w-full px-1.5 py-0.5 rounded bg-[#181820] border border-[#2b2719] text-white font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-gray-400">Cartons jaunes {team1Short}</span>
              <input type="number" step="0.1" min="0" max="12" placeholder="ex: 1.9" value={manual.homeYc || ''} onChange={(e) => updateManualField('homeYc', e.target.value)} className="w-full px-1.5 py-0.5 rounded bg-[#181820] border border-[#2b2719] text-white font-mono" />
            </label>
            <label className="space-y-0.5">
              <span className="text-gray-400">Cartons jaunes {team2Short}</span>
              <input type="number" step="0.1" min="0" max="12" placeholder="ex: 2.3" value={manual.awayYc || ''} onChange={(e) => updateManualField('awayYc', e.target.value)} className="w-full px-1.5 py-0.5 rounded bg-[#181820] border border-[#2b2719] text-white font-mono" />
            </label>
          </div>
        )}
      </div>
    </div>
  );
}
