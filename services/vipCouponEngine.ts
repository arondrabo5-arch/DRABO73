/**
 * DRABO73 VIP PRONOS — Moteur de Coupons VIP Renforcé (v2-strict-max3)
 *
 * Règles absolues :
 *  - Zéro faux match, zéro score inventé, zéro statistique simulée, zéro garantie de gain.
 *  - MAXIMUM 3 matchs par coupon automatique (Sécurité <= 3, Duo <= 2, Trio <= 3, Corners <= 3).
 *  - Zéro score exact dans les coupons automatisés (probabilité ~10–15% inadaptée à un combiné prudent).
 *  - Analyse réelle des 10 derniers matchs terminés par équipe (forme récente, dom/ext, buts, HT/2H).
 *  - Séparation stricte entre probabilité calibrée du marché et score de qualité des données.
 *  - Fiabilité par marché issue du backtest chronologique multi-fenêtres (sans fuite future).
 *  - Refus explicite des sélections insuffisantes, mal calibrées ou PASSER (jamais de coupon forcé).
 *  - Enregistrement et règlement réel sur matchs officiels terminés (status === 'FINISHED').
 */

export const VIP_COUPON_ENGINE_VERSION = 'vip-coupon-v2-strict-max3';
export const MAX_AUTO_COUPON_MATCHES = 3;

export type MarketReliabilityStatus =
  | 'VERIFIED_HIGH'
  | 'VERIFIED_MODERATE'
  | 'WEAK_OR_UNCALIBRATED'
  | 'REJECTED_POOR_CALIBRATION'
  | 'UNBACKTESTED'
  | 'DATA_UNAVAILABLE';

export interface MarketReliabilityEntry {
  marketKey: string;
  label: string;
  status: MarketReliabilityStatus;
  allowedInSecurite: boolean;
  allowedInDuo: boolean;
  allowedInTrio: boolean;
  sampleCount: number;
  hits: number | null;
  hitRatePct: number | null;
  hitRateCI95Pct: { low: number; high: number } | null;
  brierScore: number | null;
  logLoss: number | null;
  engineSource: string | null;
  reason: string;
}

export interface BacktestCalibrationSnapshot {
  available: boolean;
  generatedAtUtc: string | null;
  evaluatedMatches: number;
  primaryEngineSelected: string | null;
  calibrationEcePct: number | null;
  zeroFutureLeakageGuaranteed: boolean;
  selectedEngineByMarket: Record<string, string> | null;
  markets: {
    outcome1N2?: any;
    doubleChanceBest?: any;
    overUnder1_5?: any;
    overUnder2_5?: any;
    overUnder3_5?: any;
    btts?: any;
    firstHalfOver0_5?: any;
    secondHalfOver0_5?: any;
  } | null;
}

export interface Last10TeamProfile {
  homeMatches10: number;
  awayMatches10: number;
  homeMatches15: number;
  awayMatches15: number;
  homeVenueMatches: number;
  awayVenueMatches: number;
  homeAvgFor10: number | null;
  homeAvgAgainst10: number | null;
  awayAvgFor10: number | null;
  awayAvgAgainst10: number | null;
  homePpg5: number | null;
  homePpg15: number | null;
  awayPpg5: number | null;
  awayPpg15: number | null;
  homeFormTrend: string;
  awayFormTrend: string;
  homeCleanSheetRatePct: number | null;
  awayCleanSheetRatePct: number | null;
  homeBttsRatePct: number | null;
  awayBttsRatePct: number | null;
  homeOver15RatePct: number | null;
  awayOver15RatePct: number | null;
  homeOver25RatePct: number | null;
  awayOver25RatePct: number | null;
  htMatchesHome: number;
  htMatchesAway: number;
  shMatchesHome: number;
  shMatchesAway: number;
  cornersAvailable: boolean;
}

export interface CouponCandidatePick {
  matchId: number | string;
  matchName: string;
  competition: string;
  competitionCode: string;
  utcDate: string;
  marketGroup: 'DOUBLE_CHANCE' | 'BUTS' | 'PREMIERE_MT' | 'DEUXIEME_MT' | 'BTTS' | '1N2' | 'CORNERS';
  marketKey: string;
  marketFamily: string;
  pickLabel: string;
  probabilityPct: number;
  dataQualityScore: number;
  confidenceTier: string;
  engineSource: string;
  riskLevel: 'FAIBLE' | 'MODERE' | 'ELEVE';
  selectionScore: number;
  marketReliability: MarketReliabilityEntry;
  last10Summary: Last10TeamProfile;
  reasons: string[];
  risks: string[];
  dataLimits: string[];
  freshnessDays: number | null;
  maxModelSpreadPct: number | null;
  expectedTotalGoals: number | null;
}

export interface BuiltCouponPickOutput {
  matchId: number | string;
  matchName: string;
  competition: string;
  utcDate: string;
  market: string;
  marketGroup: string;
  marketKey: string;
  pick: string;
  /** Probabilité calibrée du marché (rétrocompatibilité champ Android `confidence`, jamais une certitude). */
  confidence: number;
  probabilityPct: number | null;
  dataQualityScore: number;
  confidenceTier: string;
  engineSource: string;
  riskLevel: 'FAIBLE' | 'MODERE' | 'ELEVE';
  locked: boolean;
  marketReliability: {
    status: MarketReliabilityStatus;
    hitRatePct: number | null;
    hitRateCI95Pct: { low: number; high: number } | null;
    brierScore: number | null;
    sampleCount: number;
  };
  last10Summary: Last10TeamProfile;
  reasons: string[];
  risks: string[];
  dataLimits: string[];
}

export interface CouponGroupMeta {
  status: 'READY' | 'PARTIAL' | 'NO_RELIABLE_SELECTION' | 'LOCKED';
  count: number;
  targetCount: number;
  maxAllowedMatches: number;
  combinedProbabilityPct: number | null;
  avgPickProbabilityPct: number | null;
  avgDataQualityScore: number | null;
  distinctCompetitions: number;
  distinctMarkets: number;
  riskSummary: string;
  refusalReason: string | null;
  disclaimer: string;
}

export interface TrackedCouponPick {
  matchId: number | string;
  matchName: string;
  competition: string;
  utcDate: string;
  marketGroup: string;
  marketKey: string;
  pick: string;
  probabilityPct: number;
  dataQualityScore: number;
  confidenceTier: string;
  engineSource: string;
  actualResult: 'PENDING' | 'WON' | 'LOST' | 'VOID';
  actualScoreFT: string | null;
  actualScoreHT: string | null;
  settledAt: string | null;
  settlementNote?: string | null;
}

export interface TrackedCouponRecord {
  id: string;
  category: 'SECURITE' | 'DUO' | 'TRIO' | 'CORNERS_VIP' | 'PUBLISHED';
  title: string;
  dateKey: string;
  createdAt: string;
  engineVersion: string;
  backtestAvailable: boolean;
  combinedProbabilityPct: number | null;
  picks: TrackedCouponPick[];
  status: 'PENDING' | 'WON' | 'LOST' | 'VOID' | 'PARTIAL';
  settledAt: string | null;
  signature: string;
}

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function round1(v: number): number {
  return Number(v.toFixed(1));
}

function round2(v: number): number {
  return Number(v.toFixed(2));
}

function round4(v: number): number {
  return Number(v.toFixed(4));
}

function toPct(v: unknown): number | null {
  const n = Number(v);
  return Number.isFinite(n) ? round1(clamp(n * 100, 0, 100)) : null;
}

export function wilsonCI95Pct(hits: number, n: number): { low: number; high: number } | null {
  if (n <= 0) return null;
  const z = 1.96;
  const phat = hits / n;
  const denom = 1 + (z * z) / n;
  const center = (phat + (z * z) / (2 * n)) / denom;
  const half = (z * Math.sqrt((phat * (1 - phat) + (z * z) / (4 * n)) / n)) / denom;
  return {
    low: round1(clamp((center - half) * 100, 0, 100)),
    high: round1(clamp((center + half) * 100, 0, 100)),
  };
}

export function buildMarketReliabilityTable(
  snapshot: BacktestCalibrationSnapshot | null,
  cornersAvailable: boolean,
): Record<string, MarketReliabilityEntry> {
  const hasBt = Boolean(snapshot && snapshot.available && snapshot.markets);
  const mk = (
    marketKey: string,
    label: string,
    metric: any | null,
    engineSource: string | null,
    structuralSafe: boolean,
    isCorners = false,
  ): MarketReliabilityEntry => {
    if (isCorners && !cornersAvailable) {
      return {
        marketKey,
        label,
        status: 'DATA_UNAVAILABLE',
        allowedInSecurite: false,
        allowedInDuo: false,
        allowedInTrio: false,
        sampleCount: 0,
        hits: null,
        hitRatePct: null,
        hitRateCI95Pct: null,
        brierScore: null,
        logLoss: null,
        engineSource: 'API-Football v3',
        reason: 'Données réelles de corners indisponibles actuellement (aucun pick corners inventé).',
      };
    }

    if (!hasBt || !metric || Number(metric.count || 0) < 30 || metric.brierScore === null || metric.brierScore === undefined) {
      return {
        marketKey,
        label,
        status: 'UNBACKTESTED',
        allowedInSecurite: structuralSafe,
        allowedInDuo: structuralSafe,
        allowedInTrio: structuralSafe,
        sampleCount: Number(metric?.count || 0),
        hits: metric?.hits ?? null,
        hitRatePct: metric?.hitRatePct ?? null,
        hitRateCI95Pct: metric?.hitRateCI95Pct ?? null,
        brierScore: metric?.brierScore ?? null,
        logLoss: metric?.logLoss ?? null,
        engineSource,
        reason: hasBt
          ? `Échantillon backtest insuffisant (${Number(metric?.count || 0)} matchs < 30).`
          : 'Backtest chronologique pas encore exécuté depuis le démarrage : garde structurelle prudente appliquée.',
      };
    }

    const count = Number(metric.count);
    const brier = Number(metric.brierScore);
    const hitRate = metric.hitRatePct !== null ? Number(metric.hitRatePct) : null;
    const is1N2 = marketKey === '1n2';

    let status: MarketReliabilityStatus;
    let allowedInSecurite = false;
    let allowedInDuo = false;
    let allowedInTrio = false;
    let reason = '';

    if (is1N2) {
      if (brier <= 0.56 && (hitRate ?? 0) >= 56) {
        status = 'VERIFIED_MODERATE';
        allowedInDuo = true;
        allowedInTrio = true;
        reason = `1N2 modérément fiable sur ${count} matchs (Brier ${brier.toFixed(4)}, ${hitRate}%).`;
      } else {
        status = 'WEAK_OR_UNCALIBRATED';
        reason = `1N2 trop volatil sur ${count} matchs (Brier ${brier.toFixed(4)}, ${hitRate}%) — Double Chance privilégiée.`;
      }
    } else if (brier >= 0.249) {
      status = 'REJECTED_POOR_CALIBRATION';
      reason = `Écarté automatiquement : Brier ${brier.toFixed(4)} ≥ 0.249 (proche ou pire que le hasard 0.250, ${hitRate}% sur ${count} matchs).`;
    } else if (brier > 0.225) {
      status = 'WEAK_OR_UNCALIBRATED';
      reason = `Fiabilité insuffisante pour coupons VIP : Brier ${brier.toFixed(4)} (${hitRate}% sur ${count} matchs).`;
    } else if (brier <= 0.19) {
      status = 'VERIFIED_HIGH';
      allowedInSecurite = true;
      allowedInDuo = true;
      allowedInTrio = true;
      reason = `Haute fiabilité backtestée : Brier ${brier.toFixed(4)} (${hitRate}% sur ${count} matchs sans fuite future).`;
    } else {
      status = 'VERIFIED_MODERATE';
      allowedInDuo = true;
      allowedInTrio = true;
      reason = `Fiabilité modérée backtestée : Brier ${brier.toFixed(4)} (${hitRate}% sur ${count} matchs sans fuite future).`;
    }

    return {
      marketKey,
      label,
      status,
      allowedInSecurite,
      allowedInDuo,
      allowedInTrio,
      sampleCount: count,
      hits: metric.hits ?? null,
      hitRatePct: hitRate,
      hitRateCI95Pct: metric.hitRateCI95Pct ?? null,
      brierScore: round4(brier),
      logLoss: metric.logLoss !== null ? round4(Number(metric.logLoss)) : null,
      engineSource,
      reason,
    };
  };

  const m = snapshot?.markets ?? null;
  const sel = snapshot?.selectedEngineByMarket ?? null;
  return {
    double_chance: mk('double_chance', 'Double Chance (1X / X2 / 12)', m?.doubleChanceBest ?? null, sel?.doubleChance ?? null, true),
    over_under_1_5: mk('over_under_1_5', 'Plus / Moins 1.5 buts', m?.overUnder1_5 ?? null, sel?.overUnder1_5 ?? null, true),
    over_under_3_5: mk('over_under_3_5', 'Plus / Moins 3.5 buts', m?.overUnder3_5 ?? null, sel?.overUnder3_5 ?? null, true),
    second_half_0_5: mk('second_half_0_5', '2ème MT : Plus / Moins 0.5 but', m?.secondHalfOver0_5 ?? null, sel?.secondHalfOver0_5 ?? null, false),
    first_half_0_5: mk('first_half_0_5', '1ère MT : Plus / Moins 0.5 but', m?.firstHalfOver0_5 ?? null, sel?.firstHalfOver0_5 ?? null, false),
    over_under_2_5: mk('over_under_2_5', 'Plus / Moins 2.5 buts', m?.overUnder2_5 ?? null, sel?.overUnder2_5 ?? null, false),
    btts: mk('btts', 'Les 2 équipes marquent (BTTS)', m?.btts ?? null, sel?.btts ?? null, false),
    '1n2': mk('1n2', 'Résultat final 1N2', m?.outcome1N2 ?? null, sel?.outcome1N2 ?? null, false),
    corners: mk('corners', 'Corners (6.5 → 11.5)', null, 'API-Football v3', false, true),
  };
}

function extractLast10Profile(a: any): Last10TeamProfile {
  const hf15 = a?.engineV4?.teamProfiles?.home?.form15 ?? a?.engineV3?.teamForm15?.home ?? null;
  const af15 = a?.engineV4?.teamProfiles?.away?.form15 ?? a?.engineV3?.teamForm15?.away ?? null;
  const he = a?.engineV4?.teamProfiles?.home?.empirical ?? null;
  const ae = a?.engineV4?.teamProfiles?.away?.empirical ?? null;
  const hFallback = Number(a?.sampleSizes?.homeFinishedMatches ?? a?.homeForm?.matchesCount ?? 0);
  const aFallback = Number(a?.sampleSizes?.awayFinishedMatches ?? a?.awayForm?.matchesCount ?? 0);

  return {
    homeMatches10: Number(hf15?.matchesCount10 ?? hFallback),
    awayMatches10: Number(af15?.matchesCount10 ?? aFallback),
    homeMatches15: Number(hf15?.matchesCount15 ?? hFallback),
    awayMatches15: Number(af15?.matchesCount15 ?? aFallback),
    homeVenueMatches: Number(he?.venueMatchesCount ?? hf15?.homeMatchesCount15 ?? 0),
    awayVenueMatches: Number(ae?.venueMatchesCount ?? af15?.awayMatchesCount15 ?? 0),
    homeAvgFor10: hf15?.avgGoalsFor10 ?? (a?.homeForm?.avgGoalsForRaw !== undefined ? round2(Number(a.homeForm.avgGoalsForRaw)) : null),
    homeAvgAgainst10: hf15?.avgGoalsAgainst10 ?? (a?.homeForm?.avgGoalsAgainstRaw !== undefined ? round2(Number(a.homeForm.avgGoalsAgainstRaw)) : null),
    awayAvgFor10: af15?.avgGoalsFor10 ?? (a?.awayForm?.avgGoalsForRaw !== undefined ? round2(Number(a.awayForm.avgGoalsForRaw)) : null),
    awayAvgAgainst10: af15?.avgGoalsAgainst10 ?? (a?.awayForm?.avgGoalsAgainstRaw !== undefined ? round2(Number(a.awayForm.avgGoalsAgainstRaw)) : null),
    homePpg5: he?.pointsPerGame5 ?? null,
    homePpg15: he?.pointsPerGame15 ?? null,
    awayPpg5: ae?.pointsPerGame5 ?? null,
    awayPpg15: ae?.pointsPerGame15 ?? null,
    homeFormTrend: String(he?.formTrend || 'INCONNU'),
    awayFormTrend: String(ae?.formTrend || 'INCONNU'),
    homeCleanSheetRatePct: toPct(he?.cleanSheetRate),
    awayCleanSheetRatePct: toPct(ae?.cleanSheetRate),
    homeBttsRatePct: toPct(he?.bttsRate),
    awayBttsRatePct: toPct(ae?.bttsRate),
    homeOver15RatePct: toPct(he?.over15Rate),
    awayOver15RatePct: toPct(ae?.over15Rate),
    homeOver25RatePct: toPct(he?.over25Rate),
    awayOver25RatePct: toPct(ae?.over25Rate),
    htMatchesHome: Number(he?.htMatchesCount ?? a?.homeForm?.halfTimeMatchesCount ?? 0),
    htMatchesAway: Number(ae?.htMatchesCount ?? a?.awayForm?.halfTimeMatchesCount ?? 0),
    shMatchesHome: Number(he?.shMatchesCount ?? hf15?.shMatchesCount15 ?? 0),
    shMatchesAway: Number(ae?.shMatchesCount ?? af15?.shMatchesCount15 ?? 0),
    cornersAvailable: Boolean(a?.cornersData?.available === true),
  };
}

function buildReasonsAndRisks(params: {
  marketKey: string;
  probabilityPct: number;
  dataQualityScore: number;
  confidenceTier: string;
  engineSource: string;
  last10: Last10TeamProfile;
  rel: MarketReliabilityEntry;
  maxSpreadPct: number | null;
  freshnessDays: number | null;
  expectedTotalGoals: number | null;
  homeShort: string;
  awayShort: string;
}): { reasons: string[]; risks: string[]; dataLimits: string[] } {
  const {
    marketKey, probabilityPct, dataQualityScore, confidenceTier, engineSource,
    last10, rel, maxSpreadPct, freshnessDays, expectedTotalGoals, homeShort, awayShort,
  } = params;

  const reasons: string[] = [
    `Probabilité calibrée ${probabilityPct.toFixed(1)}% via moteur ${engineSource} (${confidenceTier}, qualité données ${dataQualityScore}/100).`,
    `Échantillon réel : ${last10.homeMatches10}/10M (${homeShort}, ${last10.homeVenueMatches}M dom.) et ${last10.awayMatches10}/10M (${awayShort}, ${last10.awayVenueMatches}M ext.).`,
  ];
  if (last10.homeAvgFor10 !== null && last10.homeAvgAgainst10 !== null && last10.awayAvgFor10 !== null && last10.awayAvgAgainst10 !== null) {
    reasons.push(`Buts sur 10M : ${homeShort} ${last10.homeAvgFor10} BP / ${last10.homeAvgAgainst10} BC • ${awayShort} ${last10.awayAvgFor10} BP / ${last10.awayAvgAgainst10} BC.`);
  }
  if (rel.status === 'VERIFIED_HIGH' || rel.status === 'VERIFIED_MODERATE') {
    reasons.push(`Marché vérifié en backtest chronologique : ${rel.hitRatePct}% (Brier ${rel.brierScore}, n=${rel.sampleCount} sans fuite future).`);
  }
  if (marketKey === 'over_1_5' && expectedTotalGoals !== null) {
    reasons.push(`Total de buts attendu (Poisson calibré) : ${expectedTotalGoals} buts • +1.5 observé ${last10.homeOver15RatePct ?? '—'}% / ${last10.awayOver15RatePct ?? '—'}%.`);
  }
  if (marketKey === 'under_3_5' && expectedTotalGoals !== null) {
    reasons.push(`Total de buts attendu modéré : ${expectedTotalGoals} buts (marge défensive sur 3.5).`);
  }
  if (marketKey === 'ht_over_0_5') {
    reasons.push(`Scores officiels 1ère MT vérifiés : ${last10.htMatchesHome}M (${homeShort}) / ${last10.htMatchesAway}M (${awayShort}).`);
  }
  if (marketKey === 'sh_over_0_5') {
    reasons.push(`Scores officiels 2ème MT vérifiés (FT − HT) : ${last10.shMatchesHome}M (${homeShort}) / ${last10.shMatchesAway}M (${awayShort}).`);
  }

  const risks: string[] = [
    `Risque d'échec statistique estimé : ${round1(Math.max(0, 100 - probabilityPct)).toFixed(1)}% (probabilité ≠ certitude).`,
  ];
  if (confidenceTier === 'TRÈS PRUDENT') risks.push('Match classé TRÈS PRUDENT : incertitude inter-modèles ou volatilité notable.');
  else if (confidenceTier === 'PRUDENT') risks.push('Match classé PRUDENT : variance modérée à prendre en compte dans la mise.');
  if (maxSpreadPct !== null && maxSpreadPct >= 10) risks.push(`Écart entre moteurs V2/V3/V4 : ${maxSpreadPct.toFixed(1)} pts (désaccord partiel).`);
  if (last10.homeMatches10 < 10 || last10.awayMatches10 < 10) risks.push(`Historique 10 matchs partiel (${last10.homeMatches10}/10 dom., ${last10.awayMatches10}/10 ext.).`);
  if (last10.homeVenueMatches < 3 || last10.awayVenueMatches < 3) risks.push(`Faible échantillon domicile/extérieur pur (${last10.homeVenueMatches}M dom., ${last10.awayVenueMatches}M ext.).`);
  if (freshnessDays !== null && freshnessDays > 10) risks.push(`Dernier match ancien (${Math.round(freshnessDays)} jours) : possible rupture de forme.`);
  if (rel.status === 'UNBACKTESTED') risks.push('Backtest chronologique non encore exécuté dans cette session : fiabilité historique à confirmer.');

  const dataLimits: string[] = [
    'Blessures, suspensions et compositions officielles non fournies par football-data.org V4.',
    'xG avancé fournisseur non inclus (estimations issues des buts réels officiels).',
  ];
  if (!last10.cornersAvailable) dataLimits.push('Statistiques réelles de corners indisponibles pour ce match (API-Football v3).');
  if (last10.htMatchesHome < 5 || last10.htMatchesAway < 5) dataLimits.push(`Échantillon mi-temps réduit (${last10.htMatchesHome}M dom. / ${last10.htMatchesAway}M ext.).`);

  return { reasons, risks, dataLimits };
}

function getCompetitionCode(a: any): string {
  return String(a?.competitionCode || a?.competition || 'UNKNOWN').trim().toUpperCase();
}

function computeCombinedProbabilityPct(picks: Array<{ probabilityPct: number | null }>): number | null {
  if (picks.length === 0) return null;
  let p = 1;
  for (const item of picks) {
    if (item.probabilityPct === null || !Number.isFinite(item.probabilityPct)) return null;
    p *= clamp(item.probabilityPct / 100, 0, 1);
  }
  return round1(p * 100);
}

function selectDiversifiedPicks(
  pool: CouponCandidatePick[],
  targetCount: number,
  options: {
    excludeMatchIds: Set<string>;
    allowFallbackReuseMatchIds?: boolean;
    preferDifferentMarkets?: boolean;
  },
): CouponCandidatePick[] {
  const safeTarget = Math.min(MAX_AUTO_COUPON_MATCHES, Math.max(0, targetCount));
  const pickFromList = (
    list: CouponCandidatePick[],
    current: CouponCandidatePick[],
    usedMatch: Set<string>,
    compCount: Map<string, number>,
    marketCount: Map<string, number>,
    maxPerComp: number,
    requireNewMarketFamily: boolean,
  ) => {
    for (const c of list) {
      if (current.length >= safeTarget) break;
      const mid = String(c.matchId);
      if (usedMatch.has(mid)) continue;
      const cCode = c.competitionCode || c.competition;
      if ((compCount.get(cCode) || 0) >= maxPerComp) continue;
      if (requireNewMarketFamily && (marketCount.get(c.marketFamily) || 0) >= 1) continue;
      current.push(c);
      usedMatch.add(mid);
      compCount.set(cCode, (compCount.get(cCode) || 0) + 1);
      marketCount.set(c.marketFamily, (marketCount.get(c.marketFamily) || 0) + 1);
    }
  };

  const selected: CouponCandidatePick[] = [];
  const usedMatch = new Set<string>(options.excludeMatchIds);
  const compCount = new Map<string, number>();
  const marketCount = new Map<string, number>();

  if (options.preferDifferentMarkets) pickFromList(pool, selected, usedMatch, compCount, marketCount, 1, true);
  pickFromList(pool, selected, usedMatch, compCount, marketCount, 1, false);
  pickFromList(pool, selected, usedMatch, compCount, marketCount, 2, false);

  if (selected.length < safeTarget && options.allowFallbackReuseMatchIds) {
    const ownUsed = new Set<string>(selected.map((s) => String(s.matchId)));
    const ownComp = new Map<string, number>();
    const ownMarket = new Map<string, number>();
    for (const s of selected) {
      const ck = s.competitionCode || s.competition;
      ownComp.set(ck, (ownComp.get(ck) || 0) + 1);
      ownMarket.set(s.marketFamily, (ownMarket.get(s.marketFamily) || 0) + 1);
    }
    pickFromList(pool, selected, ownUsed, ownComp, ownMarket, 1, true);
    pickFromList(pool, selected, ownUsed, ownComp, ownMarket, 2, false);
  }

  return selected.slice(0, safeTarget);
}

function formatPickOutput(c: CouponCandidatePick, isUnlocked: boolean, publicVisible: boolean): BuiltCouponPickOutput {
  const locked = !publicVisible && !isUnlocked;
  return {
    matchId: c.matchId,
    matchName: c.matchName,
    competition: c.competition,
    utcDate: c.utcDate,
    market: c.marketGroup,
    marketGroup: c.marketGroup,
    marketKey: c.marketKey,
    pick: locked ? 'VIP REQUIS' : c.pickLabel,
    confidence: Math.round(c.probabilityPct),
    probabilityPct: locked ? null : c.probabilityPct,
    dataQualityScore: c.dataQualityScore,
    confidenceTier: c.confidenceTier,
    engineSource: c.engineSource,
    riskLevel: c.riskLevel,
    locked,
    marketReliability: {
      status: c.marketReliability.status,
      hitRatePct: c.marketReliability.hitRatePct,
      hitRateCI95Pct: c.marketReliability.hitRateCI95Pct,
      brierScore: c.marketReliability.brierScore,
      sampleCount: c.marketReliability.sampleCount,
    },
    last10Summary: c.last10Summary,
    reasons: locked ? ['Sélection détaillée réservée aux membres VIP et à ADMIN ARON73.'] : c.reasons,
    risks: locked ? [`Risque estimé : ${(100 - c.probabilityPct).toFixed(1)}% (probabilité ≠ certitude).`] : c.risks,
    dataLimits: c.dataLimits,
  };
}

function buildGroupMeta(
  picks: CouponCandidatePick[],
  targetCount: number,
  locked: boolean,
  refusalWhenEmpty: string,
  riskDescription: string,
): CouponGroupMeta {
  const count = picks.length;
  const status: CouponGroupMeta['status'] =
    count === 0 ? 'NO_RELIABLE_SELECTION' : count >= targetCount ? (locked ? 'LOCKED' : 'READY') : (locked ? 'LOCKED' : 'PARTIAL');
  const combinedProb = locked ? null : computeCombinedProbabilityPct(picks);
  const avgProb = count > 0 && !locked ? round1(picks.reduce((s, p) => s + p.probabilityPct, 0) / count) : null;
  const avgQual = count > 0 ? Math.round(picks.reduce((s, p) => s + p.dataQualityScore, 0) / count) : null;
  const comps = new Set(picks.map((p) => p.competitionCode || p.competition)).size;
  const markets = new Set(picks.map((p) => p.marketFamily)).size;

  return {
    status,
    count,
    targetCount,
    maxAllowedMatches: MAX_AUTO_COUPON_MATCHES,
    combinedProbabilityPct: combinedProb,
    avgPickProbabilityPct: avgProb,
    avgDataQualityScore: avgQual,
    distinctCompetitions: comps,
    distinctMarkets: markets,
    riskSummary: riskDescription,
    refusalReason: count === 0
      ? refusalWhenEmpty
      : count < targetCount
        ? `Seulement ${count}/${targetCount} sélection(s) respecte(nt) les critères stricts : aucun remplissage artificiel.`
        : null,
    disclaimer: 'Probabilité statistique calibrée ≠ garantie de réussite. Maximum 3 matchs par coupon automatique.',
  };
}

/**
 * Construit les coupons VIP Sécurité (max 3), Duo (max 2), Trio (max 3) et Corners (max 3)
 * avec filtres stricts, calibration réelle par marché, diversification et refus honnête si insuffisant.
 */
export function buildStrengthenedVipCoupons(params: {
  analyses: any[];
  cornersEligible: Array<{ a: any; bestCorner: { pick: string; line: number; side: 'OVER' | 'UNDER'; probabilityPct: number }; rRank: number }>;
  backtestSnapshot: BacktestCalibrationSnapshot | null;
  isOwner: boolean;
  isUnlocked: boolean;
}) {
  const { analyses, cornersEligible, backtestSnapshot, isOwner, isUnlocked } = params;
  const cornersAvailable = cornersEligible.length > 0;
  const marketReliability = buildMarketReliabilityTable(backtestSnapshot, cornersAvailable);

  const rejectedCounts = {
    insufficientData: 0,
    passerTier: 0,
    insufficientLast10: 0,
    lowDataQuality: 0,
    poorMarketCalibration: 0,
    belowProbFloor: 0,
    exactScoresExcluded: 0,
  };
  const rejectedExamples: Array<{ matchName: string; reason: string }> = [];
  const pushRejectExample = (matchName: string, reason: string) => {
    if (rejectedExamples.length < 12) rejectedExamples.push({ matchName, reason });
  };

  const securitePool: CouponCandidatePick[] = [];
  const duoPool: CouponCandidatePick[] = [];
  const trioPool: CouponCandidatePick[] = [];

  for (const a of analyses || []) {
    const matchName = String(a?.matchName || 'Match officiel');
    if (!a || a.insufficientData) {
      rejectedCounts.insufficientData++;
      pushRejectExample(matchName, a?.reason || 'Données historiques insuffisantes.');
      continue;
    }

    const v5 = a.engineV5;
    const v4 = a.engineV4;
    if (!v5?.markets) {
      rejectedCounts.insufficientData++;
      continue;
    }

    if (Array.isArray(a.exactScoresEstimated) && a.exactScoresEstimated.length > 0) {
      rejectedCounts.exactScoresExcluded++;
    }

    const tier = String(v5.confidence?.tier || v4?.confidence?.tier || 'PASSER');
    if (tier === 'PASSER') {
      rejectedCounts.passerTier++;
      pushRejectExample(matchName, `Classé PASSER par le moteur V5 (${v5.confidence?.reasons?.[0] || 'incertitude élevée'}).`);
      continue;
    }

    const last10 = extractLast10Profile(a);
    const minM10 = Math.min(last10.homeMatches10, last10.awayMatches10);
    if (minM10 < 5) {
      rejectedCounts.insufficientLast10++;
      pushRejectExample(matchName, `Échantillon 10M insuffisant (${last10.homeMatches10}/10 dom., ${last10.awayMatches10}/10 ext. — min 5 requis).`);
      continue;
    }

    const dataQualityScore = Number(a.confidence?.percentage ?? 0);
    if (dataQualityScore < 60) {
      rejectedCounts.lowDataQuality++;
      pushRejectExample(matchName, `Score de qualité des données trop bas (${dataQualityScore}/100 < 60).`);
      continue;
    }

    const competition = String(a.competition || 'Compétition Officielle');
    const competitionCode = getCompetitionCode(a);
    const utcDate = String(a.utcDate || '');
    const freshnessDays = v5.confidence?.newestMatchAgeDays ?? a.confidence?.maxAgeDays ?? null;
    const maxSpreadPct = v5.confidence?.maxModelSpreadPct ?? null;
    const expectedTotalGoals = v5.markets.overUnder?.expectedTotalGoals ?? null;
    const parts = matchName.split(' vs ');
    const homeShort = parts[0]?.trim() || 'Dom.';
    const awayShort = parts[1]?.trim() || 'Ext.';
    const m = v5.markets;

    const rawMarkets: Array<{
      group: CouponCandidatePick['marketGroup'];
      key: string;
      family: string;
      relKey: string;
      label: string;
      pct: number | null;
      src: string;
    }> = [
      { group: 'DOUBLE_CHANCE', key: 'dc_1x', family: 'DOUBLE_CHANCE', relKey: 'double_chance', label: `1X (${homeShort} ou Nul)`, pct: m.doubleChance?.dc1XPct ?? null, src: m.doubleChance?.engineSource || 'V5' },
      { group: 'DOUBLE_CHANCE', key: 'dc_x2', family: 'DOUBLE_CHANCE', relKey: 'double_chance', label: `X2 (Nul ou ${awayShort})`, pct: m.doubleChance?.dcX2Pct ?? null, src: m.doubleChance?.engineSource || 'V5' },
      { group: 'DOUBLE_CHANCE', key: 'dc_12', family: 'DOUBLE_CHANCE', relKey: 'double_chance', label: `12 (${homeShort} ou ${awayShort})`, pct: m.doubleChance?.dc12Pct ?? null, src: m.doubleChance?.engineSource || 'V5' },
      { group: 'BUTS', key: 'over_1_5', family: 'TOTAL_BUTS_1_5', relKey: 'over_under_1_5', label: 'Plus de 1.5 buts', pct: m.overUnder?.over1_5Pct ?? null, src: v5.selectedEngineByMarket?.overUnder1_5 || 'V5' },
      { group: 'BUTS', key: 'under_1_5', family: 'TOTAL_BUTS_1_5', relKey: 'over_under_1_5', label: 'Moins de 1.5 buts', pct: m.overUnder?.under1_5Pct ?? null, src: v5.selectedEngineByMarket?.overUnder1_5 || 'V5' },
      { group: 'BUTS', key: 'over_3_5', family: 'TOTAL_BUTS_3_5', relKey: 'over_under_3_5', label: 'Plus de 3.5 buts', pct: m.overUnder?.over3_5Pct ?? null, src: v5.selectedEngineByMarket?.overUnder3_5 || 'V5' },
      { group: 'BUTS', key: 'under_3_5', family: 'TOTAL_BUTS_3_5', relKey: 'over_under_3_5', label: 'Moins de 3.5 buts', pct: m.overUnder?.under3_5Pct ?? null, src: v5.selectedEngineByMarket?.overUnder3_5 || 'V5' },
      { group: 'BUTS', key: 'over_2_5', family: 'TOTAL_BUTS_2_5', relKey: 'over_under_2_5', label: 'Plus de 2.5 buts', pct: m.overUnder?.over2_5Pct ?? null, src: m.overUnder?.engineSourceO25 || 'V5' },
      { group: 'BUTS', key: 'under_2_5', family: 'TOTAL_BUTS_2_5', relKey: 'over_under_2_5', label: 'Moins de 2.5 buts', pct: m.overUnder?.under2_5Pct ?? null, src: m.overUnder?.engineSourceO25 || 'V5' },
      { group: 'BTTS', key: 'btts_yes', family: 'BTTS', relKey: 'btts', label: 'Les 2 équipes marquent (Oui)', pct: m.btts?.yesPct ?? null, src: m.btts?.engineSource || 'V5' },
      { group: 'BTTS', key: 'btts_no', family: 'BTTS', relKey: 'btts', label: 'Les 2 équipes marquent (Non)', pct: m.btts?.noPct ?? null, src: m.btts?.engineSource || 'V5' },
      { group: '1N2', key: 'home_win', family: '1N2', relKey: '1n2', label: `Victoire ${homeShort} (1)`, pct: m.outcome1N2?.homeWinPct ?? null, src: m.outcome1N2?.engineSource || 'V5' },
      { group: '1N2', key: 'away_win', family: '1N2', relKey: '1n2', label: `Victoire ${awayShort} (2)`, pct: m.outcome1N2?.awayWinPct ?? null, src: m.outcome1N2?.engineSource || 'V5' },
    ];

    if (m.firstHalf?.available && last10.htMatchesHome >= 4 && last10.htMatchesAway >= 4) {
      rawMarkets.push({
        group: 'PREMIERE_MT',
        key: 'ht_over_0_5',
        family: 'PREMIERE_MT',
        relKey: 'first_half_0_5',
        label: '1ère MT : Plus de 0.5 but',
        pct: m.firstHalf.over0_5Pct ?? null,
        src: m.firstHalf.engineSource || 'V5',
      });
    }
    if (m.secondHalf?.available && last10.shMatchesHome >= 4 && last10.shMatchesAway >= 4) {
      rawMarkets.push({
        group: 'DEUXIEME_MT',
        key: 'sh_over_0_5',
        family: 'DEUXIEME_MT',
        relKey: 'second_half_0_5',
        label: '2ème MT : Plus de 0.5 but',
        pct: m.secondHalf.over0_5Pct ?? null,
        src: m.secondHalf.engineSource || 'V5',
      });
    }

    const matchCandidates: CouponCandidatePick[] = [];
    for (const rm of rawMarkets) {
      if (rm.pct === null || !Number.isFinite(rm.pct) || rm.pct > 95) continue;
      const rel = marketReliability[rm.relKey];
      if (!rel) continue;
      if (!rel.allowedInSecurite && !rel.allowedInDuo && !rel.allowedInTrio) {
        rejectedCounts.poorMarketCalibration++;
        continue;
      }

      const brierPenalty = rel.brierScore !== null ? clamp((rel.brierScore - 0.14) * 140, 0, 18) : 6;
      const tierBonus = tier === 'JOUABLE' ? 4 : tier === 'PRUDENT' ? 1.5 : -4;
      const sampleBonus = minM10 >= 10 ? 3 : minM10 >= 8 ? 1.5 : minM10 >= 6 ? 0 : -2.5;
      const spreadPenalty = maxSpreadPct !== null ? clamp((maxSpreadPct - 6) * 0.4, 0, 6) : 2;
      const freshBonus = freshnessDays !== null && freshnessDays <= 7 ? 1.5 : freshnessDays !== null && freshnessDays <= 14 ? 0 : -3;
      const cappedProb = round1(Math.min(rm.pct, 92));
      const selectionScore = round2(cappedProb + tierBonus + sampleBonus + freshBonus - brierPenalty - spreadPenalty + (dataQualityScore - 70) * 0.08);
      const riskLevel: 'FAIBLE' | 'MODERE' | 'ELEVE' =
        tier === 'JOUABLE' && rm.pct >= 74 && rel.status === 'VERIFIED_HIGH'
          ? 'FAIBLE'
          : rm.pct >= 66 && rel.status !== 'WEAK_OR_UNCALIBRATED'
            ? 'MODERE'
            : 'ELEVE';

      const { reasons, risks, dataLimits } = buildReasonsAndRisks({
        marketKey: rm.key,
        probabilityPct: round1(rm.pct),
        dataQualityScore,
        confidenceTier: tier,
        engineSource: rm.src,
        last10,
        rel,
        maxSpreadPct,
        freshnessDays,
        expectedTotalGoals,
        homeShort,
        awayShort,
      });

      matchCandidates.push({
        matchId: a.matchId,
        matchName,
        competition,
        competitionCode,
        utcDate,
        marketGroup: rm.group,
        marketKey: rm.key,
        marketFamily: rm.family,
        pickLabel: rm.label,
        probabilityPct: round1(rm.pct),
        dataQualityScore,
        confidenceTier: tier,
        engineSource: rm.src,
        riskLevel,
        selectionScore,
        marketReliability: rel,
        last10Summary: last10,
        reasons,
        risks,
        dataLimits,
        freshnessDays,
        maxModelSpreadPct: maxSpreadPct,
        expectedTotalGoals,
      });
    }

    if (matchCandidates.length === 0) {
      rejectedCounts.belowProbFloor++;
      continue;
    }

    const bestSec = matchCandidates
      .filter((c) =>
        c.marketReliability.allowedInSecurite &&
        (tier === 'JOUABLE' || tier === 'PRUDENT') &&
        minM10 >= 6 &&
        dataQualityScore >= 65 &&
        c.probabilityPct >= 72 &&
        c.probabilityPct <= 95
      )
      .sort((x, y) => y.selectionScore - x.selectionScore || y.probabilityPct - x.probabilityPct)[0];
    if (bestSec) securitePool.push(bestSec);

    const bestDuo = matchCandidates
      .filter((c) =>
        c.marketReliability.allowedInDuo &&
        (tier === 'JOUABLE' || tier === 'PRUDENT') &&
        minM10 >= 6 &&
        dataQualityScore >= 65 &&
        c.probabilityPct >= 66 &&
        c.probabilityPct <= 95
      )
      .sort((x, y) => y.selectionScore - x.selectionScore || y.probabilityPct - x.probabilityPct)[0];
    if (bestDuo) duoPool.push(bestDuo);

    const bestTrio = matchCandidates
      .filter((c) =>
        c.marketReliability.allowedInTrio &&
        minM10 >= 5 &&
        dataQualityScore >= 60 &&
        c.probabilityPct >= (tier === 'TRÈS PRUDENT' ? 74 : 64) &&
        c.probabilityPct <= 95 &&
        (tier !== 'TRÈS PRUDENT' || c.marketReliability.status === 'VERIFIED_HIGH')
      )
      .sort((x, y) => y.selectionScore - x.selectionScore || y.probabilityPct - x.probabilityPct)[0];
    if (bestTrio) trioPool.push(bestTrio);
  }

  securitePool.sort((x, y) => y.selectionScore - x.selectionScore || y.probabilityPct - x.probabilityPct);
  duoPool.sort((x, y) => y.selectionScore - x.selectionScore || y.probabilityPct - x.probabilityPct);
  trioPool.sort((x, y) => y.selectionScore - x.selectionScore || y.probabilityPct - x.probabilityPct);

  // RÈGLE STRICTE : MAXIMUM 3 matchs par coupon automatique (y compris pour OWNER / ADMIN)
  const secTarget = Math.min(MAX_AUTO_COUPON_MATCHES, isOwner ? 3 : 2);
  const securiteSelected = selectDiversifiedPicks(securitePool, secTarget, {
    excludeMatchIds: new Set(),
    preferDifferentMarkets: true,
  });

  const secMatchIds = new Set(securiteSelected.map((s) => String(s.matchId)));
  const duoSelected = selectDiversifiedPicks(duoPool, 2, {
    excludeMatchIds: secMatchIds,
    allowFallbackReuseMatchIds: true,
    preferDifferentMarkets: true,
  });

  const usedBeforeTrio = new Set<string>([
    ...secMatchIds,
    ...duoSelected.map((d) => String(d.matchId)),
  ]);
  const trioSelected = selectDiversifiedPicks(trioPool, MAX_AUTO_COUPON_MATCHES, {
    excludeMatchIds: usedBeforeTrio,
    allowFallbackReuseMatchIds: true,
    preferDifferentMarkets: true,
  });

  const finalDuo = duoSelected.length >= 2 ? duoSelected.slice(0, 2) : [];
  const finalTrio = trioSelected.length >= 3 ? trioSelected.slice(0, MAX_AUTO_COUPON_MATCHES) : [];

  const securiteOutput = securiteSelected.map((c) => formatPickOutput(c, isUnlocked, true));
  const duoOutput = finalDuo.map((c) => formatPickOutput(c, isUnlocked, false));
  const trioOutput = finalTrio.map((c) => formatPickOutput(c, isUnlocked, false));

  // CORNERS VIP : strictement API-Football v3 réel, MAX 3 sélections automatiques
  const cornersCoupons = cornersEligible.slice(0, MAX_AUTO_COUPON_MATCHES).map(({ a, bestCorner }: any) => {
    const prob = round1(Number(bestCorner.probabilityPct));
    const relLabel = String(a.cornersData.reliability || 'Modérée');
    return {
      matchId: a.matchId,
      matchName: a.matchName,
      competition: a.competition,
      utcDate: a.utcDate || '',
      market: 'CORNERS',
      marketGroup: 'CORNERS',
      marketKey: `corners_${String(bestCorner.side).toLowerCase()}_${String(bestCorner.line).replace('.', '_')}`,
      line: bestCorner.line,
      side: bestCorner.side,
      expectedTotal: a.cornersData.expectedCorners?.total ?? null,
      expectedHome: a.cornersData.expectedCorners?.home ?? null,
      expectedAway: a.cornersData.expectedCorners?.away ?? null,
      probabilityPct: isUnlocked ? prob : null,
      dataQualityScore: relLabel.toLowerCase().includes('élev') ? 85 : relLabel.toLowerCase().includes('mod') ? 70 : 55,
      reliability: relLabel,
      firstHalfStatus: a.cornersData.firstHalfCorners?.statusLabel || 'Données insuffisantes',
      pick: isUnlocked ? `${bestCorner.pick} (${prob.toFixed(1)}%)` : 'VIP REQUIS',
      confidence: Math.round(prob),
      locked: !isUnlocked,
      riskLevel: prob >= 68 ? 'MODERE' : 'ELEVE',
      reasons: isUnlocked
        ? [`Données réelles API-Football v3 • Fiabilité ${relLabel} • Total attendu ${a.cornersData.expectedCorners?.total ?? '—'} corners.`]
        : ['Sélection corners réservée aux membres VIP et à ADMIN ARON73.'],
      risks: [`Risque estimé : ${(100 - prob).toFixed(1)}% • Variance corners élevée (cartons, scénario de match).`],
      dataLimits: ['Backtest chronologique multi-fenêtres corners non encore suffisant pour garantie de calibration.'],
    };
  });

  // Garantir strictement <= 3 matchs même si un corner vérifié est intégré au Trio (remplace le 3e slot uniquement si plus pertinent)
  const verifiedCornerForCombo = cornersEligible.find((x: any) => x.rRank <= 2 && Number(x.bestCorner.probabilityPct) >= 64);
  if (
    verifiedCornerForCombo &&
    trioOutput.length >= 2 &&
    !trioOutput.some((t) => String(t.matchId) === String(verifiedCornerForCombo.a.matchId))
  ) {
    const vc = verifiedCornerForCombo;
    const prob = round1(Number(vc.bestCorner.probabilityPct));
    const cornerPick: BuiltCouponPickOutput = {
      matchId: vc.a.matchId,
      matchName: vc.a.matchName,
      competition: vc.a.competition,
      utcDate: vc.a.utcDate || '',
      market: 'CORNERS',
      marketGroup: 'CORNERS',
      marketKey: `corners_${String(vc.bestCorner.side).toLowerCase()}_${String(vc.bestCorner.line).replace('.', '_')}`,
      pick: isUnlocked ? `${vc.bestCorner.pick} (${prob.toFixed(1)}%)` : 'VIP REQUIS',
      confidence: Math.round(prob),
      probabilityPct: isUnlocked ? prob : null,
      dataQualityScore: vc.rRank === 1 ? 85 : 70,
      confidenceTier: vc.rRank === 1 ? 'PRUDENT' : 'TRÈS PRUDENT',
      engineSource: 'API-Football v3',
      riskLevel: 'MODERE',
      locked: !isUnlocked,
      marketReliability: {
        status: 'UNBACKTESTED',
        hitRatePct: null,
        hitRateCI95Pct: null,
        brierScore: null,
        sampleCount: 0,
      },
      last10Summary: extractLast10Profile(vc.a),
      reasons: [`Corner vérifié API-Football v3 (${prob.toFixed(1)}%).`],
      risks: [`Risque estimé : ${(100 - prob).toFixed(1)}% (variance corners).`],
      dataLimits: ['Backtest corners non disponible tant que le flux historique complet reste limité.'],
    };
    if (trioOutput.length < MAX_AUTO_COUPON_MATCHES) {
      trioOutput.push(cornerPick);
    }
  }

  return {
    engineVersion: VIP_COUPON_ENGINE_VERSION,
    maxMatchesPerAutoCoupon: MAX_AUTO_COUPON_MATCHES,
    coupons: {
      securite: securiteOutput.slice(0, MAX_AUTO_COUPON_MATCHES),
      duo: duoOutput.slice(0, 2),
      trio: trioOutput.slice(0, MAX_AUTO_COUPON_MATCHES),
      corners: cornersCoupons.slice(0, MAX_AUTO_COUPON_MATCHES),
    },
    couponMeta: {
      securite: buildGroupMeta(
        securiteSelected,
        secTarget,
        false,
        'Aucune sélection ne satisfait les critères Sécurité (JOUABLE/PRUDENT, ≥ 6M/10, qualité ≥ 65, marché VERIFIED_HIGH ≥ 72%). Coupon volontairement vide.',
        'Sélections simples à haute fiabilité historique (max 3, jamais garanties).'
      ),
      duo: buildGroupMeta(
        finalDuo,
        2,
        !isUnlocked,
        duoSelected.length === 1
          ? '1 seule sélection fiable trouvée : Duo volontairement refusé pour éviter un second pick faible.'
          : 'Aucune paire fiable (≥ 66%, marchés calibrés, hors scores exacts & BTTS) disponible. Coupon Duo refusé.',
        'Combiné de 2 sélections diversifiées (risque multiplié par rapport à une sélection simple).'
      ),
      trio: buildGroupMeta(
        finalTrio,
        MAX_AUTO_COUPON_MATCHES,
        !isUnlocked,
        trioSelected.length > 0
          ? `Seulement ${trioSelected.length}/3 sélections fiables : Trio volontairement refusé (zéro remplissage artificiel).`
          : 'Aucune combinaison de 3 sélections calibrées disponible. Coupon Trio refusé.',
        'Combiné de 3 sélections diversifiées maximum (variance nettement plus élevée qu’un simple ou Duo).'
      ),
    },
    marketReliability,
    rejectedSummary: {
      totalEvaluated: (analyses || []).length,
      counts: rejectedCounts,
      examples: rejectedExamples,
      note: 'Les matchs PASSER, à données < 5/10 matchs, qualité < 60/100, les scores exacts et les marchés mal calibrés (ex. BTTS Brier ≥ 0.249) sont volontairement écartés.',
    },
    backtestSource: backtestSnapshot
      ? {
          available: backtestSnapshot.available,
          generatedAtUtc: backtestSnapshot.generatedAtUtc,
          evaluatedMatches: backtestSnapshot.evaluatedMatches,
          primaryEngineSelected: backtestSnapshot.primaryEngineSelected,
          calibrationEcePct: backtestSnapshot.calibrationEcePct,
          zeroFutureLeakageGuaranteed: backtestSnapshot.zeroFutureLeakageGuaranteed,
        }
      : {
          available: false,
          generatedAtUtc: null,
          evaluatedMatches: 0,
          primaryEngineSelected: null,
          calibrationEcePct: null,
          zeroFutureLeakageGuaranteed: true,
        },
    _internalSnapshots: {
      securite: securiteSelected,
      duo: finalDuo,
      trio: finalTrio,
    },
  };
}

function hashSimple(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i++) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h;
}

export function buildTrackedCouponRecord(params: {
  category: TrackedCouponRecord['category'];
  title: string;
  dateKey: string;
  picks: CouponCandidatePick[];
  backtestAvailable: boolean;
}): TrackedCouponRecord | null {
  if (!params.picks || params.picks.length === 0) return null;
  const capped = params.picks.slice(0, MAX_AUTO_COUPON_MATCHES);
  const sigParts = capped.map((p) => `${p.matchId}:${p.marketKey}`).sort().join('|');
  const signature = `${params.dateKey}:${params.category}:${sigParts}`;
  return {
    id: `TRK-${params.category.slice(0, 3)}-${params.dateKey.replace(/-/g, '')}-${Math.abs(hashSimple(signature)).toString(36).toUpperCase().slice(0, 5)}`,
    category: params.category,
    title: params.title,
    dateKey: params.dateKey,
    createdAt: new Date().toISOString(),
    engineVersion: VIP_COUPON_ENGINE_VERSION,
    backtestAvailable: params.backtestAvailable,
    combinedProbabilityPct: computeCombinedProbabilityPct(capped),
    picks: capped.map((p) => ({
      matchId: p.matchId,
      matchName: p.matchName,
      competition: p.competition,
      utcDate: p.utcDate,
      marketGroup: p.marketGroup,
      marketKey: p.marketKey,
      pick: p.pickLabel,
      probabilityPct: p.probabilityPct,
      dataQualityScore: p.dataQualityScore,
      confidenceTier: p.confidenceTier,
      engineSource: p.engineSource,
      actualResult: 'PENDING',
      actualScoreFT: null,
      actualScoreHT: null,
      settledAt: null,
      settlementNote: null,
    })),
    status: 'PENDING',
    settledAt: null,
    signature,
  };
}

export function evaluateSinglePickOnFinishedMatch(
  marketKey: string,
  finishedMatch: any,
): { result: 'WON' | 'LOST' | 'VOID'; ftScore: string | null; htScore: string | null; note: string } | null {
  if (!finishedMatch || finishedMatch.status !== 'FINISHED') return null;
  const ftH = finishedMatch.score?.fullTime?.home;
  const ftA = finishedMatch.score?.fullTime?.away;
  if (typeof ftH !== 'number' || typeof ftA !== 'number') return null;
  const ftScore = `${ftH}-${ftA}`;
  const htH = finishedMatch.score?.halfTime?.home;
  const htA = finishedMatch.score?.halfTime?.away;
  const hasHT = typeof htH === 'number' && typeof htA === 'number';
  const htScore = hasHT ? `${htH}-${htA}` : null;
  const totalFT = ftH + ftA;

  const boolRes = (ok: boolean, note: string) => ({
    result: (ok ? 'WON' : 'LOST') as 'WON' | 'LOST',
    ftScore,
    htScore,
    note,
  });

  switch (marketKey) {
    case 'home_win': return boolRes(ftH > ftA, `Score final ${ftScore}`);
    case 'draw': return boolRes(ftH === ftA, `Score final ${ftScore}`);
    case 'away_win': return boolRes(ftA > ftH, `Score final ${ftScore}`);
    case 'dc_1x': return boolRes(ftH >= ftA, `Score final ${ftScore}`);
    case 'dc_x2': return boolRes(ftA >= ftH, `Score final ${ftScore}`);
    case 'dc_12': return boolRes(ftH !== ftA, `Score final ${ftScore}`);
    case 'over_1_5': return boolRes(totalFT >= 2, `${totalFT} buts (${ftScore})`);
    case 'under_1_5': return boolRes(totalFT <= 1, `${totalFT} buts (${ftScore})`);
    case 'over_2_5': return boolRes(totalFT >= 3, `${totalFT} buts (${ftScore})`);
    case 'under_2_5': return boolRes(totalFT <= 2, `${totalFT} buts (${ftScore})`);
    case 'over_3_5': return boolRes(totalFT >= 4, `${totalFT} buts (${ftScore})`);
    case 'under_3_5': return boolRes(totalFT <= 3, `${totalFT} buts (${ftScore})`);
    case 'btts_yes': return boolRes(ftH > 0 && ftA > 0, `Score final ${ftScore}`);
    case 'btts_no': return boolRes(ftH === 0 || ftA === 0, `Score final ${ftScore}`);
    case 'ht_over_0_5':
      if (!hasHT) return { result: 'VOID', ftScore, htScore: null, note: 'Score officiel 1ère MT indisponible (VOID).' };
      return boolRes(htH + htA >= 1, `1ère MT ${htScore}`);
    case 'ht_under_0_5':
      if (!hasHT) return { result: 'VOID', ftScore, htScore: null, note: 'Score officiel 1ère MT indisponible (VOID).' };
      return boolRes(htH + htA === 0, `1ère MT ${htScore}`);
    case 'sh_over_0_5': {
      if (!hasHT) return { result: 'VOID', ftScore, htScore: null, note: 'Score officiel mi-temps indisponible (VOID).' };
      const shGoals = (ftH - htH) + (ftA - htA);
      if (ftH < htH || ftA < htA) return { result: 'VOID', ftScore, htScore, note: 'Score mi-temps incohérent (VOID).' };
      return boolRes(shGoals >= 1, `2ème MT : ${shGoals} but(s) (FT ${ftScore}, HT ${htScore})`);
    }
    default: return null;
  }
}

export function settleTrackedCoupons(
  records: TrackedCouponRecord[],
  finishedMatches: any[],
): { updatedCount: number; settledPicksCount: number } {
  const byId = new Map<string, any>();
  for (const m of finishedMatches || []) {
    if (m && m.status === 'FINISHED' && m.id !== undefined) byId.set(String(m.id), m);
  }
  const nowIso = new Date().toISOString();
  let updatedCount = 0;
  let settledPicksCount = 0;

  for (const rec of records) {
    if (rec.status === 'WON' || rec.status === 'LOST' || rec.status === 'VOID') continue;
    let recChanged = false;
    for (const p of rec.picks) {
      if (p.actualResult !== 'PENDING') continue;
      const match = byId.get(String(p.matchId));
      if (!match) continue;
      const ev = evaluateSinglePickOnFinishedMatch(p.marketKey, match);
      if (!ev) continue;
      p.actualResult = ev.result;
      p.actualScoreFT = ev.ftScore;
      p.actualScoreHT = ev.htScore;
      p.settledAt = nowIso;
      p.settlementNote = ev.note;
      recChanged = true;
      settledPicksCount++;
    }
    if (recChanged) {
      const results = rec.picks.map((p) => p.actualResult);
      if (results.includes('PENDING')) rec.status = results.includes('LOST') ? 'LOST' : 'PARTIAL';
      else if (results.every((r) => r === 'VOID')) { rec.status = 'VOID'; rec.settledAt = nowIso; }
      else if (results.some((r) => r === 'LOST')) { rec.status = 'LOST'; rec.settledAt = nowIso; }
      else { rec.status = 'WON'; rec.settledAt = nowIso; }
      updatedCount++;
    }
  }
  return { updatedCount, settledPicksCount };
}

export function computeCouponPerformanceStats(records: TrackedCouponRecord[]) {
  const byCategory: Record<string, { tracked: number; settled: number; won: number; lost: number; void: number; pending: number; hitRatePct: number | null; hitRateCI95Pct: { low: number; high: number } | null }> = {};
  const byMarket: Record<string, { marketGroup: string; settled: number; won: number; lost: number; void: number; hitRatePct: number | null; avgPredictedPct: number | null; brierScore: number | null }> = {};

  let settledCoupons = 0, wonCoupons = 0, lostCoupons = 0, voidCoupons = 0, pendingCoupons = 0;
  let settledPicks = 0, wonPicks = 0, lostPicks = 0, brierSum = 0;

  for (const r of records) {
    if (!byCategory[r.category]) {
      byCategory[r.category] = { tracked: 0, settled: 0, won: 0, lost: 0, void: 0, pending: 0, hitRatePct: null, hitRateCI95Pct: null };
    }
    const cat = byCategory[r.category];
    cat.tracked++;
    if (r.status === 'WON') { wonCoupons++; settledCoupons++; cat.won++; cat.settled++; }
    else if (r.status === 'LOST') { lostCoupons++; settledCoupons++; cat.lost++; cat.settled++; }
    else if (r.status === 'VOID') { voidCoupons++; cat.void++; }
    else { pendingCoupons++; cat.pending++; }

    for (const p of r.picks) {
      if (p.actualResult === 'PENDING') continue;
      if (!byMarket[p.marketGroup]) {
        byMarket[p.marketGroup] = { marketGroup: p.marketGroup, settled: 0, won: 0, lost: 0, void: 0, hitRatePct: null, avgPredictedPct: null, brierScore: null };
      }
      const mk = byMarket[p.marketGroup];
      if (p.actualResult === 'VOID') { mk.void++; continue; }
      const y = p.actualResult === 'WON' ? 1 : 0;
      const prob = clamp((Number(p.probabilityPct) || 50) / 100, 0.01, 0.99);
      const b = (prob - y) ** 2;
      settledPicks++; brierSum += b; mk.settled++;
      (mk as any)._predSum = ((mk as any)._predSum || 0) + prob * 100;
      (mk as any)._brierSum = ((mk as any)._brierSum || 0) + b;
      if (y === 1) { wonPicks++; mk.won++; } else { lostPicks++; mk.lost++; }
    }
  }

  for (const cat of Object.values(byCategory)) {
    const denom = cat.won + cat.lost;
    cat.hitRatePct = denom > 0 ? round1((cat.won / denom) * 100) : null;
    cat.hitRateCI95Pct = denom > 0 ? wilsonCI95Pct(cat.won, denom) : null;
  }

  const byMarketClean = Object.values(byMarket).map((m: any) => {
    const denom = m.won + m.lost;
    return {
      marketGroup: m.marketGroup,
      settled: denom,
      won: m.won,
      lost: m.lost,
      void: m.void,
      hitRatePct: denom > 0 ? round1((m.won / denom) * 100) : null,
      hitRateCI95Pct: denom > 0 ? wilsonCI95Pct(m.won, denom) : null,
      avgPredictedPct: denom > 0 ? round1(m._predSum / denom) : null,
      brierScore: denom > 0 ? round4(m._brierSum / denom) : null,
    };
  }).sort((a, b) => b.settled - a.settled);

  const couponDenom = wonCoupons + lostCoupons;
  const pickDenom = wonPicks + lostPicks;
  return {
    totalTrackedCoupons: records.length,
    settledCoupons,
    wonCoupons,
    lostCoupons,
    voidCoupons,
    pendingCoupons,
    couponHitRatePct: couponDenom > 0 ? round1((wonCoupons / couponDenom) * 100) : null,
    couponHitRateCI95Pct: couponDenom > 0 ? wilsonCI95Pct(wonCoupons, couponDenom) : null,
    settledPicks,
    wonPicks,
    lostPicks,
    pickHitRatePct: pickDenom > 0 ? round1((wonPicks / pickDenom) * 100) : null,
    pickHitRateCI95Pct: pickDenom > 0 ? wilsonCI95Pct(wonPicks, pickDenom) : null,
    pickBrierScore: pickDenom > 0 ? round4(brierSum / pickDenom) : null,
    byCategory,
    byMarket: byMarketClean,
    note: couponDenom === 0
      ? 'Aucun coupon enregistré n’est encore terminé. Aucun taux de réussite inventé.'
      : `Bilan calculé uniquement sur ${couponDenom} coupon(s) officiellement terminé(s) (${pickDenom} sélections réglées).`,
  };
}
