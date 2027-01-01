import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import { execFileSync } from 'node:child_process';
import {
  computeDixonColesDistribution,
  computeV2MatchParameters,
  DEFAULT_DIXON_COLES_RHO,
  DEFAULT_SHRINKAGE_K,
  DEFAULT_VENUE_SHRINKAGE_K,
  runHistoricalBacktest,
} from '../services/poissonEngineV2.ts';

function makeFinishedMatch(id, dateIso, homeId, homeName, awayId, awayName, hg, ag, comp = 'FL1') {
  return {
    id,
    utcDate: dateIso,
    status: 'FINISHED',
    competition: { code: comp, name: comp },
    homeTeam: { id: homeId, name: homeName, shortName: homeName },
    awayTeam: { id: awayId, name: awayName, shortName: awayName },
    score: {
      fullTime: { home: hg, away: ag },
      halfTime: { home: Math.floor(hg / 2), away: Math.floor(ag / 2) },
    },
  };
}

function build10MatchHistory(targetDateMs, homeScores, awayScores) {
  // Home team id=1, Away team id=2, Opponents id=100+i / 200+i
  const hist = [];
  let id = 1000;
  homeScores.forEach(([gf, ga, isHome], i) => {
    const d = new Date(targetDateMs - (i + 1) * 5 * 86400_000).toISOString();
    const oppId = 100 + i;
    if (isHome) hist.push(makeFinishedMatch(id++, d, 1, 'Équipe A', oppId, `AdvA${i}`, gf, ga));
    else hist.push(makeFinishedMatch(id++, d, oppId, `AdvA${i}`, 1, 'Équipe A', ga, gf));
  });
  awayScores.forEach(([gf, ga, isHome], i) => {
    const d = new Date(targetDateMs - (i + 1) * 5 * 86400_000).toISOString();
    const oppId = 200 + i;
    if (isHome) hist.push(makeFinishedMatch(id++, d, 2, 'Équipe B', oppId, `AdvB${i}`, gf, ga));
    else hist.push(makeFinishedMatch(id++, d, oppId, `AdvB${i}`, 2, 'Équipe B', ga, gf));
  });
  return hist;
}

const refMs = Date.UTC(2026, 11, 29, 18, 0, 0);
const upcoming = {
  id: 99999,
  utcDate: new Date(refMs).toISOString(),
  status: 'SCHEDULED',
  competition: { code: 'FL1', name: 'Ligue 1' },
  homeTeam: { id: 1, name: 'Équipe A', shortName: 'Équipe A' },
  awayTeam: { id: 2, name: 'Équipe B', shortName: 'Équipe B' },
};

const profiles = [
  {
    name: 'Fermé / Défensif',
    home: [[0,0,true],[1,0,true],[0,0,false],[0,1,false],[1,0,true],[0,0,false],[0,1,true],[0,0,false],[1,0,false],[0,0,true]],
    away: [[0,0,false],[0,1,false],[1,0,true],[0,0,true],[0,0,false],[0,1,false],[1,0,true],[0,0,false],[0,1,true],[0,0,false]],
    expectAny: ['0-0', '1-0', '0-1'],
  },
  {
    name: 'Déséquilibré Domicile',
    home: [[4,0,true],[3,1,true],[3,0,false],[4,1,true],[2,0,false],[3,0,true],[4,0,true],[2,1,false],[3,0,true],[3,1,false]],
    away: [[0,3,false],[0,2,false],[1,3,true],[0,4,false],[0,2,true],[1,2,false],[0,3,false],[0,2,true],[1,3,false],[0,3,false]],
    expectAny: ['3-0', '2-0', '4-0', '3-1'],
  },
  {
    name: 'Déséquilibré Extérieur',
    home: [[0,3,true],[0,2,true],[1,3,false],[0,2,true],[0,3,false],[1,2,true],[0,2,true],[0,3,false],[0,2,true],[1,3,false]],
    away: [[3,0,false],[4,1,false],[3,0,true],[2,0,false],[3,1,false],[4,0,true],[2,0,false],[3,0,false],[3,1,true],[2,0,false]],
    expectAny: ['0-2', '0-3', '0-4', '1-3'],
  },
  {
    name: 'Équilibré',
    home: [[1,1,true],[2,1,true],[1,1,false],[0,1,false],[1,0,true],[1,1,false],[2,1,true],[1,1,false],[1,2,true],[1,1,false]],
    away: [[1,1,false],[1,2,false],[1,1,true],[2,1,true],[1,1,false],[0,1,false],[1,1,true],[1,0,false],[1,1,true],[1,1,false]],
    expectAny: ['1-1', '1-0', '0-1', '2-1', '1-2'],
  },
  {
    name: 'Ouvert / Offensif',
    home: [[3,2,true],[2,2,true],[3,3,false],[4,2,true],[2,3,false],[3,2,true],[2,2,false],[3,1,true],[2,2,true],[3,2,false]],
    away: [[2,2,false],[2,3,false],[3,2,true],[2,2,true],[3,2,false],[2,3,false],[3,3,true],[2,2,false],[3,1,false],[2,2,true]],
    expectAny: ['2-2', '2-1', '3-2', '2-3', '1-2', '3-1'],
  },
];

console.log('=== 1. VÉRIFICATION DES 5 PROFILS DE SCORES EXACTS (10M + SPLITS DOM/EXT) ===');
const top1Set = new Set();
for (const p of profiles) {
  const hist = build10MatchHistory(refMs, p.home, p.away);
  const res = computeV2MatchParameters(upcoming, hist, { referenceTimeMs: refMs });
  const dc = res.dixonColes;
  const top5 = dc.top5Scores.map((s) => `${s.home}-${s.away} (${(s.prob * 100).toFixed(2)}%)`);
  const top1 = `${dc.top5Scores[0].home}-${dc.top5Scores[0].away}`;
  top1Set.add(top1);

  // Sample count used = 10 matches per team
  assert.equal(res.homeExtended.matchesCount10, 10, `${p.name}: home matchesCount10 should be 10`);
  assert.equal(res.awayExtended.matchesCount10, 10, `${p.name}: away matchesCount10 should be 10`);
  assert.equal(dc.top5Scores.length, 5, `${p.name}: must return 5 exact scores`);

  // Strictly descending probability order
  for (let i = 0; i < 4; i++) {
    assert.ok(dc.top5Scores[i].prob >= dc.top5Scores[i + 1].prob - 1e-12, `${p.name}: top5 not sorted`);
  }

  // Exact probability sum invariants
  const sum1X2 = dc.p1 + dc.px + dc.p2;
  assert.ok(Math.abs(sum1X2 - 100) <= 0.3, `${p.name}: 1+N+2=${sum1X2}`);
  assert.ok(Math.abs(dc.bttsPct + dc.bttsNoPct - 100) <= 0.2, `${p.name}: BTTS sum`);
  for (const line of [0.5, 1.5, 2.5, 3.5, 4.5]) {
    const entry = dc.overUnderLines.find((x) => x.line === line);
    assert.ok(entry && Number.isFinite(entry.overPct) && Number.isFinite(entry.underPct), `${p.name}: missing O/U ${line}`);
    assert.ok(Math.abs(entry.overPct + entry.underPct - 100) <= 0.2, `${p.name}: O/U ${line} sum=${entry.overPct + entry.underPct}`);
  }
  assert.ok(p.expectAny.includes(top1), `${p.name}: unexpected top1=${top1}, expected one of ${p.expectAny.join(', ')}`);

  console.log(
    `[${p.name}] λ=${res.lambdaHome.toFixed(2)}/${res.lambdaAway.toFixed(2)} (tot=${res.scoreProfile.expectedTotalGoals}) ` +
      `ρ=${res.scoreProfile.rhoApplied} | ${res.scoreProfile.label} | Top5: ${top5.join(', ')}`,
  );
}
assert.ok(top1Set.size >= 4, `Expected at least 4 distinct top1 scores across 5 extreme profiles, got ${top1Set.size}`);
console.log(`PASS 1: ${top1Set.size}/5 profils donnent un score exact #1 distinct (${[...top1Set].join(', ')}).\n`);

// Verify adaptive rho decays linearly to 0 on high-scoring games
const openDist = computeDixonColesDistribution(2.3, 2.0, { rho: DEFAULT_DIXON_COLES_RHO });
const indepDist = computeDixonColesDistribution(2.3, 2.0, { rho: 0 });
assert.equal(openDist.top5Scores[0].home, indepDist.top5Scores[0].home);
assert.equal(openDist.top5Scores[0].away, indepDist.top5Scores[0].away);
assert.ok(Math.abs(openDist.top5Scores[0].prob - indepDist.top5Scores[0].prob) < 1e-6, 'Adaptive rho should vanish for λH+λA >= 3.6');
console.log('PASS 2: ρ adaptatif s’annule proprement sur les matchs très ouverts (λH+λA ≥ 3.6).\n');

// Verify source wiring (server, web, Android)
const fbSrc = fs.readFileSync('services/footballService.ts', 'utf8');
const fnIdx = fbSrc.indexOf('async function fetchTeamLast5FinishedMatches');
assert.ok(fnIdx > 0, 'fetchTeamLast5FinishedMatches missing');
const fnBody = fbSrc.slice(fnIdx, fnIdx + 7500);
assert.ok(fnBody.includes('.slice(0, 10)'), 'fetchTeamLast5FinishedMatches must keep up to 10 finished matches');
assert.ok(!fnBody.includes('.slice(0, 5)'), 'fetchTeamLast5FinishedMatches must not truncate at 5');

const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
assert.ok(appSrc.includes('Top 10 Scores Exacts Estimés'), 'Web UI must label Top 10');
assert.ok(appSrc.includes('selectedAnalysis.exactScoresTop10'), 'Web UI must render exactScoresTop10');
assert.ok(appSrc.includes('selectedAnalysis.v2Engine?.scoreProfile'), 'Web UI must render scoreProfile');

const zip1 = 'public/DRABO73-ANDROID-V4.0.6.zip';
const zip2 = 'DRABO73_LIVRAISON_FINALE/DRABO73-ANDROID-V4.0.6.zip';
const h1 = crypto.createHash('sha256').update(fs.readFileSync(zip1)).digest('hex');
const h2 = crypto.createHash('sha256').update(fs.readFileSync(zip2)).digest('hex');
assert.equal(h1, h2, 'Android ZIP mirrors must be identical');
const zipCheck = execFileSync(
  'python3',
  [
    '-c',
    `import zipfile
with zipfile.ZipFile("${zip1}") as z:
    assert len(z.namelist()) == 69, len(z.namelist())
    pr = [n for n in z.namelist() if n.endswith("PronoRepository.kt")][0]
    pf = [n for n in z.namelist() if n.endswith("PronosFragment.kt")][0]
    pr_t = z.read(pr).decode("utf-8")
    pf_t = z.read(pf).decode("utf-8")
    assert pr_t.count("exactScoresTop10") == 3
    assert "TOP 10 SCORES EXACTS" in pf_t
print("ANDROID_OK")`,
  ],
  { encoding: 'utf8' },
).trim();
assert.equal(zipCheck, 'ANDROID_OK');
console.log(`PASS 3: Câblage serveur (10M), Web (Top 10 + profil) et Android V4.0.6 (69 fichiers, SHA-256 ${h1.slice(0, 12)}…) vérifié.\n`);

// Honest walk-forward backtest on real Render finished history if present
const livePath = '/tmp/drabo_live_hist.json';
if (fs.existsSync(livePath)) {
  const liveRaw = JSON.parse(fs.readFileSync(livePath, 'utf8'));
  const matches = Array.isArray(liveRaw) ? liveRaw : liveRaw.matches || [];
  const oldParams = { rho: -0.10, halfLifeDays: 28, shrinkageK: 3.5, venueShrinkageK: 4.0 };
  const newParams = {
    rho: DEFAULT_DIXON_COLES_RHO,
    halfLifeDays: 35,
    shrinkageK: DEFAULT_SHRINKAGE_K,
    venueShrinkageK: DEFAULT_VENUE_SHRINKAGE_K,
  };

  function evalConfig(label, params) {
    const sorted = [...matches]
      .filter((m) => m?.score?.fullTime?.home != null && m?.score?.fullTime?.away != null && m?.utcDate)
      .sort((a, b) => new Date(a.utcDate).getTime() - new Date(b.utcDate).getTime());
    let n = 0;
    let brier1X2 = 0;
    let logLoss1X2 = 0;
    let brierO25 = 0;
    let brierBTTS = 0;
    let top3Hits = 0;
    let top5Hits = 0;
    const top1Dist = {};
    for (let i = 0; i < sorted.length; i++) {
      const target = sorted[i];
      const prior = sorted.slice(0, i);
      const tMs = new Date(target.utcDate).getTime();
      const pred = computeV2MatchParameters(target, prior, { referenceTimeMs: tMs, ...params });
      if (pred.homeExtended.matchesCount10 < 1 || pred.awayExtended.matchesCount10 < 1) continue;
      n++;
      const hg = target.score.fullTime.home;
      const ag = target.score.fullTime.away;
      const actual1 = hg > ag ? 1 : 0;
      const actualX = hg === ag ? 1 : 0;
      const actual2 = hg < ag ? 1 : 0;
      const p1 = pred.dixonColes.p1Raw / 100;
      const px = pred.dixonColes.pxRaw / 100;
      const p2 = pred.dixonColes.p2Raw / 100;
      brier1X2 += (p1 - actual1) ** 2 + (px - actualX) ** 2 + (p2 - actual2) ** 2;
      const pTrue = actual1 ? p1 : actualX ? px : p2;
      logLoss1X2 += -Math.log(Math.max(1e-9, pTrue));
      const pO25 = pred.dixonColes.over2_5Raw / 100;
      const aO25 = hg + ag > 2.5 ? 1 : 0;
      brierO25 += (pO25 - aO25) ** 2;
      const pBTTS = pred.dixonColes.bttsPct / 100;
      const aBTTS = hg > 0 && ag > 0 ? 1 : 0;
      brierBTTS += (pBTTS - aBTTS) ** 2;
      const top5Keys = pred.dixonColes.top5Scores.map((s) => `${s.home}-${s.away}`);
      const actualScore = `${hg}-${ag}`;
      if (top5Keys.slice(0, 3).includes(actualScore)) top3Hits++;
      if (top5Keys.includes(actualScore)) top5Hits++;
      top1Dist[top5Keys[0]] = (top1Dist[top5Keys[0]] || 0) + 1;
    }
    const share11 = n > 0 ? (((top1Dist['1-1'] || 0) / n) * 100).toFixed(1) : '0.0';
    console.log(
      `[${label}] n=${n} | Brier1X2=${(brier1X2 / Math.max(1, n)).toFixed(4)} | LL1X2=${(logLoss1X2 / Math.max(1, n)).toFixed(4)} | ` +
        `BrierO2.5=${(brierO25 / Math.max(1, n)).toFixed(4)} | BrierBTTS=${(brierBTTS / Math.max(1, n)).toFixed(4)} | ` +
        `Top3=${top3Hits}/${n} | Top5=${top5Hits}/${n} | distinctTop1=${Object.keys(top1Dist).length} | 1-1=${share11}% | dist=${JSON.stringify(top1Dist)}`,
    );
  }

  console.log('=== 2. BACKTEST CHRONOLOGIQUE RÉEL (RENDER /tmp/drabo_live_hist.json) ===');
  evalConfig('ANCIEN V2 (rho=-0.10, k=3.5, vk=4.0)', oldParams);
  evalConfig('NOUVEAU V2 (rho=-0.04 adaptatif, k=2.6, vk=3.0)', newParams);
  const bt = runHistoricalBacktest(matches, { minHistoryPerTeam: 1 });
  console.log(
    `[BACKTEST INTÉGRÉ] évalués=${bt.evaluatedMatches} | V1 Brier1X2=${bt.baselineV1.markets.outcome1N2.brierScore} | V2 Brier1X2=${bt.upgradedV2.markets.outcome1N2.brierScore}`,
  );
} else {
  console.log('NOTE: /tmp/drabo_live_hist.json absent — backtest live ignoré.');
}

console.log('\nALL_POISSON_DIVERSITY_CHECKS_PASSED');
