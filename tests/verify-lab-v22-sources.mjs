import assert from 'node:assert/strict';
import {
  fetchRealOddsForMatch,
  fetchRealXgForMatch,
  getLabSourcesConfigSnapshot,
} from '../services/externalLabSources.ts';
import {
  buildCombinedLabReport,
  compareSevenEngines,
  runSevenEngineLabAnalysis,
} from '../services/multiEngineLab.ts';

async function main() {
  console.log('--- VERIFY LAB V2.2 (LIVE SOURCES + HONEST COMPARATOR + UPGRADED ENGINES) ---');

  // 1. Aucun secret exposé et aucune fausse cote / faux xG quand les clés sont absentes
  const origOddsKey = process.env.THE_ODDS_API_KEY;
  const origOddsKey2 = process.env.ODDS_API_KEY;
  const origAfKey = process.env.API_FOOTBALL_KEY;
  delete process.env.THE_ODDS_API_KEY;
  delete process.env.ODDS_API_KEY;
  delete process.env.API_FOOTBALL_KEY;

  const snap = getLabSourcesConfigSnapshot();
  assert.equal(snap.xg.configured, false);
  assert.equal(snap.xg.status, 'INDISPONIBLE');
  assert.equal(snap.odds.configured, false);
  assert.equal(snap.odds.status, 'INDISPONIBLE');
  assert.equal('apiKey' in snap.odds, false);

  const oddsRes = await fetchRealOddsForMatch({
    homeTeamName: 'Arsenal',
    awayTeamName: 'Chelsea',
    competitionCode: 'PL',
    utcDate: '2027-01-10T15:00:00Z',
  });
  assert.equal(oddsRes.ok, false);
  assert.equal(oddsRes.status, 'INDISPONIBLE');
  assert.equal(oddsRes.odds, null);

  const xgRes = await fetchRealXgForMatch({
    homeTeamName: 'Arsenal',
    awayTeamName: 'Chelsea',
  });
  assert.equal(xgRes.ok, false);
  assert.equal(xgRes.status, 'INDISPONIBLE');
  assert.equal(xgRes.xg, null);

  // Restore env vars
  if (origOddsKey !== undefined) process.env.THE_ODDS_API_KEY = origOddsKey;
  if (origOddsKey2 !== undefined) process.env.ODDS_API_KEY = origOddsKey2;
  if (origAfKey !== undefined) process.env.API_FOOTBALL_KEY = origAfKey;

  // 2. Construire un historique déterministe de 90 matchs officiels (passés) + 1 H2H futur (doit être filtré!)
  const teams = ['Alpha', 'Beta', 'Gamma', 'Delta', 'Epsilon', 'Zeta'];
  const history = [];
  const baseMs = Date.parse('2026-08-01T15:00:00Z');
  let id = 1000;
  for (let round = 0; round < 30; round++) {
    for (let p = 0; p < 3; p++) {
      const h = teams[(p * 2 + round) % teams.length];
      const a = teams[(p * 2 + 1 + round) % teams.length];
      const ftH = (round + p) % 3 === 0 ? 2 : (round + p) % 2 === 0 ? 1 : 0;
      const ftA = (round + p) % 4 === 0 ? 0 : 1;
      history.push({
        id: id++,
        utcDate: new Date(baseMs + round * 3 * 86_400_000).toISOString(),
        status: 'FINISHED',
        competition: { code: 'PL', name: 'Premier League' },
        homeTeam: { id: teams.indexOf(h) + 1, name: h },
        awayTeam: { id: teams.indexOf(a) + 1, name: a },
        score: { fullTime: { home: ftH, away: ftA } },
      });
    }
  }

  const refDate = '2026-12-20T15:00:00Z';
  const officialH2h = [
    {
      id: 9001,
      utcDate: '2026-12-18T15:00:00Z',
      status: 'FINISHED',
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 1, name: 'Alpha' },
      awayTeam: { id: 2, name: 'Beta' },
      score: { fullTime: { home: 2, away: 1 } },
    },
    {
      id: 9002,
      utcDate: '2026-12-12T15:00:00Z',
      status: 'FINISHED',
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 2, name: 'Beta' },
      awayTeam: { id: 1, name: 'Alpha' },
      score: { fullTime: { home: 1, away: 1 } },
    },
    {
      id: 9003,
      utcDate: '2026-12-05T15:00:00Z',
      status: 'FINISHED',
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 1, name: 'Alpha' },
      awayTeam: { id: 2, name: 'Beta' },
      score: { fullTime: { home: 3, away: 0 } },
    },
    // Duplicata exact du 9001 -> doit être dédupliqué
    {
      id: 9099,
      utcDate: '2026-12-18T15:00:00Z',
      status: 'FINISHED',
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 1, name: 'Alpha' },
      awayTeam: { id: 2, name: 'Beta' },
      score: { fullTime: { home: 2, away: 1 } },
    },
    // Match futur -> NE DOIT JAMAIS entrer dans H2H (zéro fuite future)
    {
      id: 9999,
      utcDate: '2027-02-01T15:00:00Z',
      status: 'FINISHED',
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 1, name: 'Alpha' },
      awayTeam: { id: 2, name: 'Beta' },
      score: { fullTime: { home: 5, away: 0 } },
    },
  ];

  const lab = runSevenEngineLabAnalysis({
    match: {
      id: 777777,
      utcDate: refDate,
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 1, name: 'Alpha' },
      awayTeam: { id: 2, name: 'Beta' },
    },
    finishedHistory: history,
    officialH2hMatches: officialH2h,
    h2hSourceLabel: 'football-data.org v4 /head2head',
    realXg: null,
    realOdds: null,
    monteCarloSims: 4000,
    referenceTimeMs: Date.parse(refDate),
  });

  assert.equal(lab.engines.length, 7);
  const byCode = Object.fromEntries(lab.engines.map((e) => [e.code, e]));

  // Engine A
  assert.equal(byCode.A.available, true);
  assert.ok(Number.isFinite(byCode.A.diagnostics.expectedTotalGoals));

  // Engine B (chronological validation vs naive baseline — no artificial quality score)
  assert.equal(byCode.B.available, true);
  const mlVal = byCode.B.diagnostics.chronologicalValidation;
  assert.ok(mlVal.sampleCount > 0);
  assert.ok(Number.isFinite(mlVal.brier));
  assert.ok(Number.isFinite(mlVal.logLoss));
  assert.ok(Number.isFinite(mlVal.baselineBrier));
  assert.ok(Number.isFinite(mlVal.baselineLogLoss));
  assert.ok(['VALIDÉ_SUPÉRIEUR', 'SOUS_RÉFÉRENCE', 'ÉCHANTILLON_INSUFFISANT'].includes(mlVal.validationStatus));
  if (mlVal.validationStatus === 'SOUS_RÉFÉRENCE') {
    assert.ok(byCode.B.qualityScore <= 45, `ML under baseline MUST be capped <= 45, got ${byCode.B.qualityScore}`);
    assert.equal(byCode.B.dataAvailabilityStatus, 'PARTIEL', 'ML under baseline MUST be PARTIEL');
  } else if (mlVal.validationStatus === 'ÉCHANTILLON_INSUFFISANT') {
    assert.ok(byCode.B.qualityScore <= 50, `ML short validation MUST be capped <= 50, got ${byCode.B.qualityScore}`);
  }

  // Uniform sourceDiagnostic on ALL 7 engines
  for (const e of lab.engines) {
    assert.ok(e.sourceDiagnostic, `Engine ${e.code} MUST expose sourceDiagnostic`);
    assert.equal(typeof e.sourceDiagnostic.source, 'string');
    assert.ok(e.sourceDiagnostic.source.length > 0);
    assert.ok(e.sourceDiagnostic.lastFetchedAtUtc === null || typeof e.sourceDiagnostic.lastFetchedAtUtc === 'string');
    assert.ok(Number.isFinite(e.sourceDiagnostic.dataCount));
    assert.equal(typeof e.sourceDiagnostic.dataUnit, 'string');
    assert.ok(e.sourceDiagnostic.error === null || typeof e.sourceDiagnostic.error === 'string');
    assert.equal(e.sourceDiagnostic.status, e.dataAvailabilityStatus);
  }

  // Engine C & G strictly INDISPONIBLE without real data
  assert.equal(byCode.C.available, false);
  assert.equal(byCode.C.dataAvailabilityStatus, 'INDISPONIBLE');
  assert.equal(byCode.G.available, false);
  assert.equal(byCode.G.dataAvailabilityStatus, 'INDISPONIBLE');

  // Engine D (95% CI)
  assert.equal(byCode.D.available, true);
  assert.ok(Number.isFinite(byCode.D.diagnostics.ci95HalfWidthPct));

  // Engine E (Elo momentum + always PARTIEL without tactical tracking)
  assert.equal(byCode.E.available, true);
  assert.equal(byCode.E.dataAvailabilityStatus, 'PARTIEL');
  assert.ok(Number.isFinite(byCode.E.diagnostics.homeEloMomentum5));
  assert.ok(Number.isFinite(byCode.E.diagnostics.eloDiffEffective));

  // Engine F (official H2H merged, deduped, zero future match!)
  assert.equal(byCode.F.available, true);
  assert.equal(lab.h2hRecords.some((r) => r.score === '5-0'), false, 'Future H2H match MUST be excluded!');
  const dups = lab.h2hRecords.filter((r) => r.utcDate.startsWith('2026-12-18'));
  assert.equal(dups.length, 1, 'Duplicate H2H match MUST be deduplicated!');
  assert.equal(byCode.F.diagnostics.source, 'football-data.org v4 /head2head');
  assert.equal(
    byCode.F.diagnostics.rawHomeWins + byCode.F.diagnostics.rawDraws + byCode.F.diagnostics.rawAwayWins,
    byCode.F.diagnostics.matchesCount,
  );

  // Comparator honesty: ONLY DISPONIBLE engines vote in primaryConsensus; PARTIEL is strictly separate!
  const comp = compareSevenEngines(lab.engines);
  assert.equal(comp.statusCounts.disponible + comp.statusCounts.partial + comp.statusCounts.unavailable, 7);
  assert.equal(comp.fullyAvailableEnginesCount, comp.statusCounts.disponible);
  assert.equal(comp.partialEnginesCount, comp.statusCounts.partial);
  assert.equal(comp.availableEnginesCount, comp.fullyAvailableEnginesCount, 'Primary availableEnginesCount MUST count DISPONIBLE only');
  assert.equal(comp.primaryConsensus.basis, 'DISPONIBLE_UNIQUEMENT');
  assert.equal(comp.primaryConsensus.enginesCount, comp.fullyAvailableEnginesCount);
  assert.equal(comp.fullyAvailableEnginesCount, comp.favoriteVotes.home + comp.favoriteVotes.draw + comp.favoriteVotes.away);
  assert.equal(comp.partialSignalsSummary.enginesCount, comp.partialEnginesCount);
  assert.ok(comp.partialSignalsSummary.signals.some((s) => s.code === 'E'), 'Engine E (PARTIEL) MUST appear in partialSignalsSummary');
  assert.ok(comp.coreEngineDivergences.length >= 6, `Expected >=6 pairwise divergences among A/B/D/E, got ${comp.coreEngineDivergences.length}`);
  assert.ok(comp.unavailableEngines.some((u) => u.code === 'C'));
  assert.ok(comp.unavailableEngines.some((u) => u.code === 'G'));
  assert.match(comp.agreementBasisNote, /DISPONIBLE\(S\) dans le consensus principal/);
  assert.match(comp.agreementBasisNote, /PARTIEL\(S\) affiché\(s\) séparément/);
  assert.equal(lab.combinedReport.consensusBasis, 'DISPONIBLE_UNIQUEMENT');
  assert.equal(lab.combinedReport.primaryEnginesUsedCount, comp.fullyAvailableEnginesCount);
  assert.equal(lab.combinedReport.partialSignalsCount, comp.partialEnginesCount);

  // Explicit 'matchs' wording (never ambiguous '172M'!)
  assert.match(byCode.B.summaryNote, /\d+ matchs passés/);
  assert.doesNotMatch(byCode.B.summaryNote, /\d+M\b/);

  // Monte-Carlo 10,000 minimum enforced (without seedOverride)
  const labMinMc = runSevenEngineLabAnalysis({
    match: {
      id: 777778,
      utcDate: refDate,
      competition: { code: 'PL', name: 'Premier League' },
      homeTeam: { id: 1, name: 'Alpha' },
      awayTeam: { id: 2, name: 'Beta' },
    },
    finishedHistory: history,
    monteCarloSims: 500, // doit être remonté au plancher strict de 10 000 !
    referenceTimeMs: Date.parse(refDate),
  });
  const mcMin = labMinMc.engines.find((e) => e.code === 'D');
  assert.ok(mcMin.diagnostics.simulationsCount >= 10000, `Expected >=10000 sims, got ${mcMin.diagnostics.simulationsCount}`);

  // Monte-Carlo stability check across two independent seeds at 10,000 simulations
  const labS1 = runSevenEngineLabAnalysis({
    match: { id: 777779, utcDate: refDate, competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 1, name: 'Alpha' }, awayTeam: { id: 2, name: 'Beta' } },
    finishedHistory: history,
    monteCarloSims: 10000,
    seedOverride: 101,
    referenceTimeMs: Date.parse(refDate),
  });
  const labS2 = runSevenEngineLabAnalysis({
    match: { id: 777779, utcDate: refDate, competition: { code: 'PL', name: 'Premier League' }, homeTeam: { id: 1, name: 'Alpha' }, awayTeam: { id: 2, name: 'Beta' } },
    finishedHistory: history,
    monteCarloSims: 10000,
    seedOverride: 999,
    referenceTimeMs: Date.parse(refDate),
  });
  const mc1 = labS1.engines.find((e) => e.code === 'D');
  const mc2 = labS2.engines.find((e) => e.code === 'D');
  const mcDelta = Math.max(Math.abs(mc1.prob1 - mc2.prob1), Math.abs(mc1.probX - mc2.probX), Math.abs(mc1.prob2 - mc2.prob2));
  assert.ok(mcDelta <= 2.5, `Monte-Carlo 10k instability detected: Δ=${mcDelta.toFixed(2)} pts`);

  // ALERTE DIVERGENCE blocking + named disagreement explanations
  const fakeDivEngines = [
    { ...byCode.A, prob1: 72, probX: 16, prob2: 12, sumCheckPct: 100, qualityScore: 90 },
    { ...byCode.B, prob1: 15, probX: 20, prob2: 65, sumCheckPct: 100, qualityScore: 90 },
  ];
  const divComp = compareSevenEngines(fakeDivEngines);
  assert.equal(divComp.agreementLabel, 'CONTRADICTOIRE');
  assert.ok(divComp.disagreements.some((d) => d.includes(byCode.A.shortName) && d.includes(byCode.B.shortName)), 'Disagreement MUST name opposing engines!');
  const divRep = buildCombinedLabReport(fakeDivEngines, divComp, null, null, null);
  assert.equal(divRep.divergenceAlert.active, true);
  assert.equal(divRep.divergenceAlert.severity, 'FORTE');
  assert.equal(divRep.divergenceAlert.blocked, true);
  assert.equal(divRep.decision, 'PAS DE SÉLECTION');
  assert.ok(divRep.independentConfidenceScore <= 32, `Expected confidence <= 32, got ${divRep.independentConfidenceScore}`);

  console.log('ALL_LAB_V2_2_SOURCE_AND_ENGINE_TESTS_PASSED', {
    statusCounts: comp.statusCounts,
    fullyAvailable: comp.fullyAvailableEnginesCount,
    partial: comp.partialEnginesCount,
    votes: comp.favoriteVotes,
    mlValBrier: byCode.B.diagnostics.chronologicalValidation.brier,
    mlValLogLoss: byCode.B.diagnostics.chronologicalValidation.logLoss,
    mcMinSims: mcMin.diagnostics.simulationsCount,
    mcSeedDeltaPct: Number(mcDelta.toFixed(2)),
    mcCi95: byCode.D.diagnostics.ci95HalfWidthPct,
    eloDiffEffective: byCode.E.diagnostics.eloDiffEffective,
    h2hCount: lab.h2hRecords.length,
    h2hWld: `${byCode.F.diagnostics.rawHomeWins}V/${byCode.F.diagnostics.rawDraws}N/${byCode.F.diagnostics.rawAwayWins}D`,
    divergenceAlertBlocked: divRep.divergenceAlert.blocked,
    divergenceCappedConf: divRep.independentConfidenceScore,
  });
}

main().catch((err) => {
  console.error('TEST_FAILED:', err);
  process.exit(1);
});
