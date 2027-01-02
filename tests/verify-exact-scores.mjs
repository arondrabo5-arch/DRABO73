import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

// Configure isolated temporary store file before importing service
const tmpStore = path.join(os.tmpdir(), `drabo73-exact-scores-test-${Date.now()}.json`);
process.env.EXACT_SCORES_STORE_FILE = tmpStore;

const svc = await import('../services/exactScoresService.ts');

let passed = 0;
async function test(name, fn) {
  await fn();
  console.log(`PASS: ${name}`);
  passed += 1;
}

try {
  await test('1. Insufficient stats return available=false and zero fake scores', () => {
    const res = svc.computeExactScoresFromAverages({
      homeAvgFor: null,
      homeAvgAgainst: 1.1,
      awayAvgFor: 1.2,
      awayAvgAgainst: 1.4,
      homeMatchesCount: 5,
      awayMatchesCount: 5,
    });
    assert.equal(res.available, false);
    assert.equal(res.insufficientData, true);
    assert.equal(res.topScores.length, 0);
    assert.equal(res.probabilities1N2, null);
    assert.equal(res.mostLikelyScore, null);
  });

  await test('2. Sample size < 2 returns available=false', () => {
    const res = svc.computeExactScoresFromAverages({
      homeAvgFor: 1.8,
      homeAvgAgainst: 0.9,
      awayAvgFor: 1.2,
      awayAvgAgainst: 1.5,
      homeMatchesCount: 1,
      awayMatchesCount: 5,
    });
    assert.equal(res.available, false);
    assert.equal(res.topScores.length, 0);
  });

  await test('3. Valid stats produce normalized Dixon-Coles Top 10 & 1/N/2 checkSum=100%', () => {
    const res = svc.computeExactScoresFromAverages({
      homeAvgFor: 2.1,
      homeAvgAgainst: 0.8,
      awayAvgFor: 1.1,
      awayAvgAgainst: 1.6,
      homeMatchesCount: 6,
      awayMatchesCount: 6,
    });
    assert.equal(res.available, true);
    assert.equal(res.topScores.length, 10);
    assert.ok(res.probabilities1N2);
    assert.ok(Math.abs(res.probabilities1N2.checkSumPct - 100) < 0.05);
    assert.ok(res.btts);
    assert.ok(Math.abs(res.btts.checkSumPct - 100) < 0.05);
    assert.equal(res.overUnderLines.length, 5);
    assert.ok(res.topScores[0].probabilityPct >= res.topScores[1].probabilityPct);
    // Half-time must remain unavailable when not provided
    assert.equal(res.halfTimeAvailable, false);
    assert.equal(res.halfTimeTopScores.length, 0);
  });

  await test('4. Missing scores normalize to null -> INDISPONIBLE', () => {
    const p = svc.normalizeScorePair({ home: null, away: undefined });
    assert.equal(p.home, null);
    assert.equal(p.away, null);
    assert.equal(svc.formatScorePair(p), 'INDISPONIBLE');
    assert.equal(svc.formatScorePair({ home: 2, away: 1 }), '2 - 1');
  });

  await test('5. Exact Top 1 evaluation detects EXACT, HT null stays null', () => {
    const pred = svc.computeExactScoresFromAverages({
      homeAvgFor: 2.0,
      homeAvgAgainst: 1.0,
      awayAvgFor: 1.0,
      awayAvgAgainst: 1.5,
      homeMatchesCount: 5,
      awayMatchesCount: 5,
    });
    const top1 = pred.topScores[0];
    const ev = svc.evaluatePredictionAgainstResult(pred, {
      status: 'FINISHED',
      fullTime: { home: top1.homeGoals, away: top1.awayGoals },
      halfTime: { home: null, away: null },
      winner: null,
      updatedAtUtc: new Date().toISOString(),
    });
    assert.ok(ev);
    assert.equal(ev.exactTop1Hit, true);
    assert.equal(ev.exactTop3Hit, true);
    assert.equal(ev.exactRank, 1);
    assert.equal(ev.verdictBadge, 'EXACT');
    assert.equal(ev.actualHalfTimeLabel, 'INDISPONIBLE');
    assert.equal(ev.halfTimeExactTop1Hit, null);
  });

  await test('6. Unfinished match returns null evaluation', () => {
    const pred = svc.computeExactScoresFromAverages({
      homeAvgFor: 1.5,
      homeAvgAgainst: 1.0,
      awayAvgFor: 1.2,
      awayAvgAgainst: 1.3,
      homeMatchesCount: 5,
      awayMatchesCount: 5,
    });
    const ev = svc.evaluatePredictionAgainstResult(pred, {
      status: 'IN_PLAY',
      fullTime: { home: 1, away: 0 },
      halfTime: { home: 1, away: 0 },
      winner: null,
      updatedAtUtc: new Date().toISOString(),
    });
    assert.equal(ev, null);
  });

  await test('7. Empty comparison metrics return null percentages (never fake 0%)', () => {
    const m = svc.computeComparisonMetrics([]);
    assert.equal(m.totalTracked, 0);
    assert.equal(m.totalEvaluated, 0);
    assert.equal(m.top1RatePct, null);
    assert.equal(m.top3RatePct, null);
    assert.equal(m.outcome1N2RatePct, null);
  });

  await test('8. Atomic store persists pre-match prediction, blocks overwrite, and auto-reconciles on finish', () => {
    svc.resetExactScoresStoreCache();
    const pred = svc.computeExactScoresFromAverages({
      homeAvgFor: 2.0,
      homeAvgAgainst: 0.7,
      awayAvgFor: 1.0,
      awayAvgAgainst: 1.4,
      homeMatchesCount: 5,
      awayMatchesCount: 5,
    });
    const save1 = svc.recordPredictionIfEligible({
      matchId: '999001',
      matchName: 'Arsenal FC vs Chelsea FC',
      homeTeam: 'Arsenal FC',
      awayTeam: 'Chelsea FC',
      homeCrest: null,
      awayCrest: null,
      competitionCode: 'PL',
      competitionName: 'Premier League',
      utcDate: '2027-01-05T20:00:00Z',
      matchStatus: 'TIMED',
      source: 'test',
      prediction: pred,
    });
    assert.equal(save1.saved, true);
    assert.equal(save1.record.evaluation, null);

    // Attempt overwrite with different prediction after match started
    const save2 = svc.recordPredictionIfEligible({
      matchId: '999001',
      matchName: 'Arsenal FC vs Chelsea FC',
      homeTeam: 'Arsenal FC',
      awayTeam: 'Chelsea FC',
      homeCrest: null,
      awayCrest: null,
      competitionCode: 'PL',
      competitionName: 'Premier League',
      utcDate: '2027-01-05T20:00:00Z',
      matchStatus: 'IN_PLAY',
      source: 'test-overwrite',
      prediction: pred,
    });
    assert.equal(save2.saved, false);
    assert.equal(save2.reason, 'LOCKED_EXISTING_MATCH_STARTED');

    // Reconcile when match finishes officially
    const top1 = pred.topScores[0];
    const recRes = svc.reconcileRecordsWithMatches([
      {
        id: 999001,
        status: 'FINISHED',
        score: {
          fullTime: { home: top1.homeGoals, away: top1.awayGoals },
          halfTime: { home: 1, away: 0 },
          winner: 'HOME_TEAM',
        },
      },
    ]);
    assert.equal(recRes.reconciledCount, 1);

    // Reload from disk to confirm atomic persistence
    svc.resetExactScoresStoreCache();
    const reloaded = svc.getTrackedPrediction('999001');
    assert.ok(reloaded?.evaluation?.evaluated);
    assert.equal(reloaded.evaluation.exactTop1Hit, true);
    assert.equal(reloaded.evaluation.actualHalfTimeLabel, '1 - 0');

    const metrics = svc.computeComparisonMetrics(svc.listTrackedPredictions());
    assert.equal(metrics.totalEvaluated, 1);
    assert.equal(metrics.top1RatePct, 100);
  });

  await test('9. Invalid matchId rejected safely', () => {
    const res = svc.recordPredictionIfEligible({
      matchId: '../evil',
      matchName: 'X vs Y',
      homeTeam: 'X',
      awayTeam: 'Y',
      homeCrest: null,
      awayCrest: null,
      competitionCode: null,
      competitionName: null,
      utcDate: null,
      matchStatus: 'TIMED',
      source: 'test',
      prediction: svc.computeExactScoresFromAverages({
        homeAvgFor: 1.5, homeAvgAgainst: 1.0, awayAvgFor: 1.0, awayAvgAgainst: 1.2, homeMatchesCount: 5, awayMatchesCount: 5,
      }),
    });
    assert.equal(res.saved, false);
    assert.equal(res.reason, 'INVALID_MATCH_ID');
    assert.equal(svc.getTrackedPrediction('__proto__'), null);
  });

  await test('10. Live/finished status detection works properly', () => {
    assert.equal(svc.isLiveMatchStatus('IN_PLAY'), true);
    assert.equal(svc.isLiveMatchStatus('PAUSED'), true);
    assert.equal(svc.isLiveMatchStatus('FINISHED'), false);
    assert.equal(svc.isFinishedMatchStatus('FINISHED'), true);
    assert.equal(svc.isFinishedMatchStatus('TIMED'), false);
  });

  console.log(`\nALL ${passed}/10 EXACT SCORES TESTS PASSED.`);
} finally {
  try { fs.unlinkSync(tmpStore); } catch {}
}
