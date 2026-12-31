import React, { useCallback, useEffect, useState } from 'react';

interface MarketMetricSummary {
  count: number;
  hits: number;
  hitRatePct: number | null;
  brierScore: number | null;
  logLoss: number | null;
}

interface CalibrationBin {
  label: string;
  minPct: number;
  maxPct: number;
  count: number;
  avgPredictedPct: number | null;
  observedHitRatePct: number | null;
  absGapPct: number | null;
}

interface ExactScoreDiversitySummary {
  uniqueTop1Scores: number;
  top1Share11Pct: number;
  top1Share21Pct: number;
  top1Share10Pct: number;
  top1ExactHitRatePct: number | null;
  top5ExactHitRatePct: number | null;
  top1ExactLogLoss: number | null;
  mostFrequentTop1: Array<{ score: string; count: number; sharePct: number }>;
}

interface HandicapBacktestSummary {
  asianHandicap0: {
    settledCount: number;
    pushCount: number;
    pushRatePct: number | null;
    hitRatePct: number | null;
    brierScore: number | null;
    logLoss: number | null;
  };
  asianHandicapMinus05: MarketMetricSummary;
  europeanHandicapMinus1: MarketMetricSummary;
}

interface EngineBacktestReport {
  engineName: string;
  matchesEvaluated: number;
  markets: {
    outcome1N2: MarketMetricSummary;
    doubleChanceBest: MarketMetricSummary;
    overUnder1_5: MarketMetricSummary;
    overUnder2_5: MarketMetricSummary;
    overUnder3_5: MarketMetricSummary;
    btts: MarketMetricSummary;
    firstHalfOver0_5: MarketMetricSummary;
    exactScoreTop3: MarketMetricSummary;
  };
  handicapMarkets?: HandicapBacktestSummary;
  exactScoreDiversity?: ExactScoreDiversitySummary;
  avgCalibrationGapPct?: number | null;
  calibrationBinary: CalibrationBin[];
}

interface BacktestResponse {
  status: string;
  generatedAtUtc?: string;
  totalFinishedMatchesInput?: number;
  evaluatedMatches?: number;
  skippedInsufficientHistory?: number;
  zeroFutureLeakageGuaranteed?: boolean;
  baselineV1?: EngineBacktestReport;
  upgradedV2?: EngineBacktestReport;
  deltaV2MinusV1?: {
    outcome1N2BrierDelta: number | null;
    outcome1N2LogLossDelta: number | null;
    outcome1N2HitRateDeltaPct: number | null;
    overUnder2_5BrierDelta: number | null;
    bttsBrierDelta: number | null;
    firstHalfOver0_5BrierDelta: number | null;
    avgCalibrationGapDeltaPct?: number | null;
    exactScoreLogLossDelta?: number | null;
    interpretation: string;
  };
  replacementDecision?: {
    replaceLegacy: boolean;
    recommendation: 'REPLACE_V1_WITH_V2' | 'KEEP_V1_INSUFFICIENT_GAIN' | 'INSUFFICIENT_SAMPLE';
    evaluatedMatches: number;
    minRecommendedMatches: number;
    improvedMetricsCount: number;
    totalMetricsCompared: number;
    summary: string;
  };
  rhoCalibrationSummary?: {
    mleActivatedCount: number;
    defaultFallbackCount: number;
    latestRhoApplied: number;
    latestMethod: 'MLE_PAST_ONLY' | 'REGULARIZED_DEFAULT' | 'EXPLICIT_OVERRIDE';
  };
  outOfSampleHoldOut?: {
    available: boolean;
    splitRatio: string;
    splitTimestampUtc: string | null;
    holdOutMatchesCount: number;
    baselineV1: {
      brier1N2: number | null;
      logLoss1N2: number | null;
      hitRate1N2Pct: number | null;
      brierOver2_5: number | null;
      brierBtts: number | null;
      avgCalibrationGapPct: number | null;
    } | null;
    upgradedV2: {
      brier1N2: number | null;
      logLoss1N2: number | null;
      hitRate1N2Pct: number | null;
      brierOver2_5: number | null;
      brierBtts: number | null;
      avgCalibrationGapPct: number | null;
    } | null;
    note: string;
  };
  disclaimer?: string;
  message?: string;
}

interface BacktestComparisonPanelProps {
  apiBaseUrl: string;
}

const fmtPct = (v: number | null | undefined) => (v !== null && v !== undefined ? `${v.toFixed(1)}%` : '—');
const fmtNum = (v: number | null | undefined, d = 4) => (v !== null && v !== undefined ? v.toFixed(d) : '—');
const fmtDelta = (v: number | null | undefined, d = 4, suffix = '') => {
  if (v === null || v === undefined) return '—';
  const sign = v > 0 ? '+' : '';
  return `${sign}${v.toFixed(d)}${suffix}`;
};

export const BacktestComparisonPanel: React.FC<BacktestComparisonPanelProps> = ({ apiBaseUrl }) => {
  const [data, setData] = useState<BacktestResponse | null>(null);
  const [loading, setLoading] = useState<boolean>(false);
  const [error, setError] = useState<string | null>(null);
  const [expanded, setExpanded] = useState<boolean>(false);

  const loadBacktest = useCallback(async (forceRefresh = false) => {
    setLoading(true);
    setError(null);
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 30000);
    try {
      const qs = forceRefresh ? '?refresh=1' : '';
      const res = await fetch(`${apiBaseUrl}/api/backtest${qs}`, {
        headers: { Accept: 'application/json' },
        signal: controller.signal,
      });
      const json = (await res.json()) as BacktestResponse;
      if (!res.ok || json.status !== 'OK') {
        setError(json.message || `Vérification backtest indisponible (HTTP ${res.status}).`);
      } else {
        setData(json);
      }
    } catch (err: any) {
      if (err?.name === 'AbortError') {
        setError('Délai d’attente dépassé — serveur en cours de réveil.');
      } else {
        setError(err?.message || 'Erreur de connexion au backtest serveur.');
      }
    } finally {
      window.clearTimeout(timer);
      setLoading(false);
    }
  }, [apiBaseUrl]);

  useEffect(() => {
    if (expanded && !data && !loading) {
      void loadBacktest(false);
    }
  }, [expanded, data, loading, loadBacktest]);

  const v1 = data?.baselineV1;
  const v2 = data?.upgradedV2;
  const rd = data?.replacementDecision;
  const rho = data?.rhoCalibrationSummary;

  const marketRows =
    v1 && v2
      ? [
          { label: '1N2', a: v1.markets.outcome1N2, b: v2.markets.outcome1N2 },
          { label: 'Double Chance', a: v1.markets.doubleChanceBest, b: v2.markets.doubleChanceBest },
          { label: 'Plus/Moins 1.5', a: v1.markets.overUnder1_5, b: v2.markets.overUnder1_5 },
          { label: 'Plus/Moins 2.5', a: v1.markets.overUnder2_5, b: v2.markets.overUnder2_5 },
          { label: 'Plus/Moins 3.5', a: v1.markets.overUnder3_5, b: v2.markets.overUnder3_5 },
          { label: 'BTTS', a: v1.markets.btts, b: v2.markets.btts },
          { label: '1ère MT +0.5', a: v1.markets.firstHalfOver0_5, b: v2.markets.firstHalfOver0_5 },
          ...(v1.handicapMarkets && v2.handicapMarkets
            ? [
                {
                  label: 'AH 0 (DNB)',
                  a: {
                    count: v1.handicapMarkets.asianHandicap0.settledCount,
                    hits: 0,
                    hitRatePct: v1.handicapMarkets.asianHandicap0.hitRatePct,
                    brierScore: v1.handicapMarkets.asianHandicap0.brierScore,
                    logLoss: v1.handicapMarkets.asianHandicap0.logLoss,
                  },
                  b: {
                    count: v2.handicapMarkets.asianHandicap0.settledCount,
                    hits: 0,
                    hitRatePct: v2.handicapMarkets.asianHandicap0.hitRatePct,
                    brierScore: v2.handicapMarkets.asianHandicap0.brierScore,
                    logLoss: v2.handicapMarkets.asianHandicap0.logLoss,
                  },
                },
                { label: 'AH -0.5', a: v1.handicapMarkets.asianHandicapMinus05, b: v2.handicapMarkets.asianHandicapMinus05 },
                { label: 'EH -1', a: v1.handicapMarkets.europeanHandicapMinus1, b: v2.handicapMarkets.europeanHandicapMinus1 },
              ]
            : []),
        ]
      : [];

  return (
    <div className="bg-[#101015] border border-[#d4af37]/30 rounded-lg p-2.5 space-y-2">
      <div className="flex items-center justify-between gap-2">
        <div className="min-w-0">
          <div className="text-[10px] font-black text-[#f5d77f]">
            🧪 Backtest Comparatif &amp; Calibration (V1 vs V2 Dixon-Coles)
          </div>
          <div className="text-[8.5px] text-gray-400">
            Validation chronologique sans fuite future • Données football-data.org V4 uniquement
          </div>
        </div>
        <div className="flex items-center gap-1.5 shrink-0">
          {expanded && (
            <button
              type="button"
              onClick={() => void loadBacktest(true)}
              disabled={loading}
              className="px-2 py-0.5 rounded bg-[#261f0e] border border-[#d4af37]/40 text-[#f5d77f] text-[8.5px] font-bold disabled:opacity-50"
            >
              {loading ? 'Calcul…' : 'Actualiser'}
            </button>
          )}
          <button
            type="button"
            onClick={() => setExpanded((prev) => !prev)}
            className="px-2 py-0.5 rounded bg-[#181822] border border-[#2e2e3a] text-gray-200 text-[8.5px] font-bold"
          >
            {expanded ? 'Masquer' : 'Voir l’audit'}
          </button>
        </div>
      </div>

      {expanded && (
        <div className="space-y-2 pt-1 border-t border-[#22222d]">
          {loading && !data && (
            <div className="text-[9px] text-amber-300/90 py-1">
              Vérification des données en cours… calcul du backtest chronologique sur matchs terminés officiels.
            </div>
          )}

          {error && (
            <div className="text-[9px] text-red-300 bg-red-950/30 border border-red-500/30 rounded p-2">
              {error}
            </div>
          )}

          {data && v1 && v2 && (
            <>
              {/* Verdict de remplacement honnête */}
              <div
                className={`rounded-lg p-2 border text-[9px] leading-snug ${
                  rd?.recommendation === 'REPLACE_V1_WITH_V2'
                    ? 'bg-emerald-950/30 border-emerald-500/40 text-emerald-200'
                    : 'bg-[#1a160c] border-[#d4af37]/35 text-amber-200'
                }`}
              >
                <div className="flex flex-wrap items-center justify-between gap-1 font-bold mb-0.5">
                  <span>
                    {rd?.recommendation === 'REPLACE_V1_WITH_V2'
                      ? '✅ V2 Dixon-Coles validé sur le backtest'
                      : rd?.recommendation === 'INSUFFICIENT_SAMPLE'
                        ? '⚠ Échantillon insuffisant — aucune substitution forcée'
                        : '⚖ Maintien de la comparaison continue V1 / V2'}
                  </span>
                  <span className="text-[8.5px] text-gray-300">
                    {data.evaluatedMatches ?? 0} matchs évalués • {data.skippedInsufficientHistory ?? 0} ignorés
                  </span>
                </div>
                <div>{rd?.summary || data.deltaV2MinusV1?.interpretation}</div>
                {rho && (
                  <div className="text-[8px] text-gray-300 mt-1">
                    Calibration Dixon-Coles : ρ={rho.latestRhoApplied} ({rho.latestMethod === 'MLE_PAST_ONLY' ? 'MLE régularisé sur le passé' : 'prior régularisé par défaut'}) • MLE actif sur {rho.mleActivatedCount} match(s) • Zéro fuite future : {data.zeroFutureLeakageGuaranteed ? 'OUI' : 'NON'}
                  </div>
                )}
              </div>

              {/* Tableau comparatif V1 vs V2 */}
              <div className="overflow-x-auto">
                <table className="w-full text-[8.5px] border-collapse">
                  <thead>
                    <tr className="text-gray-400 border-b border-[#262633]">
                      <th className="text-left py-1 pr-2 font-semibold">Marché</th>
                      <th className="text-right py-1 px-1 font-semibold">V1 Taux</th>
                      <th className="text-right py-1 px-1 font-semibold">V2 Taux</th>
                      <th className="text-right py-1 px-1 font-semibold">V1 Brier</th>
                      <th className="text-right py-1 px-1 font-semibold">V2 Brier</th>
                      <th className="text-right py-1 pl-1 font-semibold">V1 / V2 LL</th>
                    </tr>
                  </thead>
                  <tbody>
                    {marketRows.map((row) => {
                      const brierBetter =
                        row.b.brierScore !== null && row.a.brierScore !== null && row.b.brierScore < row.a.brierScore;
                      const brierWorse =
                        row.b.brierScore !== null && row.a.brierScore !== null && row.b.brierScore > row.a.brierScore;
                      return (
                        <tr key={row.label} className="border-b border-[#1a1a24] last:border-b-0">
                          <td className="py-1 pr-2 text-gray-200 font-medium">{row.label}</td>
                          <td className="py-1 px-1 text-right text-gray-400">{fmtPct(row.a.hitRatePct)}</td>
                          <td className="py-1 px-1 text-right text-[#f5d77f] font-bold">{fmtPct(row.b.hitRatePct)}</td>
                          <td className="py-1 px-1 text-right text-gray-400">{fmtNum(row.a.brierScore)}</td>
                          <td
                            className={`py-1 px-1 text-right font-bold ${
                              brierBetter ? 'text-emerald-300' : brierWorse ? 'text-red-300' : 'text-gray-200'
                            }`}
                          >
                            {fmtNum(row.b.brierScore)}
                          </td>
                          <td className="py-1 pl-1 text-right text-gray-300">
                            {fmtNum(row.a.logLoss, 3)} / {fmtNum(row.b.logLoss, 3)}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>

              {/* Diversité & précision scores exacts */}
              {v1.exactScoreDiversity && v2.exactScoreDiversity && (
                <div className="bg-[#0d0d12] border border-[#232330] rounded p-2 space-y-1 text-[8.5px]">
                  <div className="font-bold text-[#f5d77f]">🎯 Distribution réelle des scores exacts (zéro diversité forcée)</div>
                  <div className="grid grid-cols-2 gap-2 text-gray-300">
                    <div>
                      <div className="text-gray-400">Ancien V1 :</div>
                      <div>
                        {v1.exactScoreDiversity.uniqueTop1Scores} scores #1 uniques • 1-1: {v1.exactScoreDiversity.top1Share11Pct}% • 2-1: {v1.exactScoreDiversity.top1Share21Pct}%
                      </div>
                      <div>
                        Top3: {fmtPct(v1.markets.exactScoreTop3.hitRatePct)} • Top5: {fmtPct(v1.exactScoreDiversity.top5ExactHitRatePct)} • LL: {fmtNum(v1.exactScoreDiversity.top1ExactLogLoss)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#f5d77f]">V2 Dixon-Coles :</div>
                      <div>
                        {v2.exactScoreDiversity.uniqueTop1Scores} scores #1 uniques • 1-1: {v2.exactScoreDiversity.top1Share11Pct}% • 2-1: {v2.exactScoreDiversity.top1Share21Pct}%
                      </div>
                      <div>
                        Top3: {fmtPct(v2.markets.exactScoreTop3.hitRatePct)} • Top5: {fmtPct(v2.exactScoreDiversity.top5ExactHitRatePct)} • LL: {fmtNum(v2.exactScoreDiversity.top1ExactLogLoss)}
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Calibration par tranche */}
              {Array.isArray(v2.calibrationBinary) && v2.calibrationBinary.length > 0 && (
                <div className="bg-[#0d0d12] border border-[#232330] rounded p-2 space-y-1 text-[8.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#f5d77f]">📈 Calibration V2 (Prédit vs Observé)</span>
                    <span className="text-gray-400">
                      Écart moyen pondéré : {fmtPct(v2.avgCalibrationGapPct)} (Δ vs V1 :{' '}
                      {fmtDelta(data.deltaV2MinusV1?.avgCalibrationGapDeltaPct, 1, '%')})
                    </span>
                  </div>
                  <div className="space-y-1">
                    {v2.calibrationBinary.map((bin) => (
                      <div key={bin.label} className="flex items-center gap-2">
                        <span className="w-12 text-gray-400 shrink-0">{bin.label}</span>
                        <div className="flex-1 h-2 bg-[#1a1a24] rounded overflow-hidden relative">
                          {bin.avgPredictedPct !== null && (
                            <div
                              className="h-full bg-[#d4af37]/45 absolute left-0 top-0"
                              style={{ width: `${Math.min(100, Math.max(0, bin.avgPredictedPct))}%` }}
                            />
                          )}
                          {bin.observedHitRatePct !== null && (
                            <div
                              className="h-1 bg-emerald-400 absolute left-0 bottom-0"
                              style={{ width: `${Math.min(100, Math.max(0, bin.observedHitRatePct))}%` }}
                            />
                          )}
                        </div>
                        <span className="w-28 text-right text-gray-300 shrink-0">
                          {bin.count > 0
                            ? `${fmtPct(bin.avgPredictedPct)} → ${fmtPct(bin.observedHitRatePct)} (n=${bin.count})`
                            : 'n=0'}
                        </span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {data.outOfSampleHoldOut?.available && data.outOfSampleHoldOut.baselineV1 && data.outOfSampleHoldOut.upgradedV2 && (
                <div className="bg-[#0d0d12] border border-[#d4af37]/30 rounded p-2 space-y-1 text-[8.5px]">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-bold text-[#f5d77f]">🧪 Test hors échantillon ({data.outOfSampleHoldOut.splitRatio})</span>
                    <span className="text-gray-400">{data.outOfSampleHoldOut.holdOutMatchesCount} matchs</span>
                  </div>
                  <div className="grid grid-cols-2 gap-2 text-gray-300">
                    <div>
                      <div className="text-gray-400">Poisson réf. (V1) :</div>
                      <div>Brier 1N2 : {fmtNum(data.outOfSampleHoldOut.baselineV1.brier1N2)} • LL : {fmtNum(data.outOfSampleHoldOut.baselineV1.logLoss1N2, 3)}</div>
                      <div>O2.5 : {fmtNum(data.outOfSampleHoldOut.baselineV1.brierOver2_5)} • BTTS : {fmtNum(data.outOfSampleHoldOut.baselineV1.brierBtts)} • Écart : {fmtPct(data.outOfSampleHoldOut.baselineV1.avgCalibrationGapPct)}</div>
                    </div>
                    <div>
                      <div className="text-[#f5d77f]">Dixon-Coles (V2) :</div>
                      <div>Brier 1N2 : {fmtNum(data.outOfSampleHoldOut.upgradedV2.brier1N2)} • LL : {fmtNum(data.outOfSampleHoldOut.upgradedV2.logLoss1N2, 3)}</div>
                      <div>O2.5 : {fmtNum(data.outOfSampleHoldOut.upgradedV2.brierOver2_5)} • BTTS : {fmtNum(data.outOfSampleHoldOut.upgradedV2.brierBtts)} • Écart : {fmtPct(data.outOfSampleHoldOut.upgradedV2.avgCalibrationGapPct)}</div>
                    </div>
                  </div>
                  <div className="text-[7.5px] text-gray-400">{data.outOfSampleHoldOut.note}</div>
                </div>
              )}

              {data.disclaimer && (
                <div className="text-[7.5px] text-gray-500 leading-snug">{data.disclaimer}</div>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
};
