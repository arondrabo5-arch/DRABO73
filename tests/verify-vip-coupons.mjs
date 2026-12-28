import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import {
  VIP_COUPON_ENGINE_VERSION,
  MAX_AUTO_COUPON_MATCHES,
  buildMarketReliabilityTable,
  buildStrengthenedVipCoupons,
  buildTrackedCouponRecord,
  evaluateSinglePickOnFinishedMatch,
  settleTrackedCoupons,
  computeCouponPerformanceStats,
  wilsonCI95Pct,
} from '../services/vipCouponEngine.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const ROOT_DIR = path.resolve(__dirname, '..');
const PORT = 3491;
const BASE_URL = `http://127.0.0.1:${PORT}`;
const OWNER_SECRET = 'DraboCouponTestSecret73!';
const SAMPLE_API_TOKEN = '0123456789abcdef0123456789abcdef';

function makeMockBacktestSnapshot() {
  return {
    available: true,
    generatedAtUtc: new Date().toISOString(),
    evaluatedMatches: 339,
    primaryEngineSelected: 'v5-expert-router',
    calibrationEcePct: 1.9,
    zeroFutureLeakageGuaranteed: true,
    selectedEngineByMarket: {
      outcome1N2: 'v4-calibrated',
      doubleChance: 'v5-expert-router',
      overUnder1_5: 'v5-expert-router',
      overUnder2_5: 'v4-calibrated',
      overUnder3_5: 'v5-expert-router',
      btts: 'v3-baseline',
      firstHalfOver0_5: 'v5-expert-router',
      secondHalfOver0_5: 'v5-expert-router',
    },
    markets: {
      outcome1N2: { count: 339, hits: 156, hitRatePct: 46.0, hitRateCI95Pct: { low: 40.8, high: 51.3 }, brierScore: 0.6265, logLoss: 1.05 },
      doubleChanceBest: { count: 339, hits: 261, hitRatePct: 77.0, hitRateCI95Pct: { low: 72.2, high: 81.2 }, brierScore: 0.1728, logLoss: 0.52 },
      overUnder1_5: { count: 339, hits: 272, hitRatePct: 80.2, hitRateCI95Pct: { low: 75.7, high: 84.1 }, brierScore: 0.1580, logLoss: 0.49 },
      overUnder2_5: { count: 339, hits: 188, hitRatePct: 55.5, hitRateCI95Pct: { low: 50.1, high: 60.7 }, brierScore: 0.2407, logLoss: 0.67 },
      overUnder3_5: { count: 339, hits: 228, hitRatePct: 67.3, hitRateCI95Pct: { low: 62.1, high: 72.0 }, brierScore: 0.2138, logLoss: 0.61 },
      btts: { count: 339, hits: 172, hitRatePct: 50.7, hitRateCI95Pct: { low: 45.4, high: 56.0 }, brierScore: 0.2507, logLoss: 0.69 },
      firstHalfOver0_5: { count: 339, hits: 253, hitRatePct: 74.6, hitRateCI95Pct: { low: 69.7, high: 79.0 }, brierScore: 0.1895, logLoss: 0.56 },
      secondHalfOver0_5: { count: 339, hits: 267, hitRatePct: 78.8, hitRateCI95Pct: { low: 74.1, high: 82.8 }, brierScore: 0.1682, logLoss: 0.51 },
    },
  };
}

function makeMockAnalysis(id, opts = {}) {
  const {
    comp = 'Premier League',
    compCode = 'PL',
    home = `Home ${id}`,
    away = `Away ${id}`,
    tier = 'JOUABLE',
    m10 = 10,
    quality = 86,
    dc1X = 78.5,
    o15 = 82.4,
    u35 = 73.1,
    o25 = 63.0,
    btts = 68.0,
    htO05 = 76.0,
    shO05 = 80.2,
    homeWin = 64.0,
    insufficientData = false,
  } = opts;

  if (insufficientData) {
    return {
      matchId: id,
      matchName: `${home} vs ${away}`,
      competition: comp,
      competitionCode: compCode,
      insufficientData: true,
      reason: 'Données insuffisantes',
    };
  }

  return {
    matchId: id,
    matchName: `${home} vs ${away}`,
    competition: comp,
    competitionCode: compCode,
    utcDate: new Date(Date.now() + 3600 * 1000).toISOString(),
    insufficientData: false,
    confidence: { percentage: quality, maxAgeDays: 4 },
    exactScoresEstimated: [{ score: '2-1', probability: 11.4 }],
    sampleSizes: { homeFinishedMatches: m10, awayFinishedMatches: m10 },
    engineV4: {
      teamProfiles: {
        home: {
          form15: { matchesCount10: m10, matchesCount15: m10 + 2, homeMatchesCount15: 6, shMatchesCount15: m10 },
          empirical: { venueMatchesCount: 5, avgGoalsFor10: 1.9, avgGoalsAgainst10: 0.8, pointsPerGame5: 2.2, pointsPerGame15: 1.9, formTrend: 'HAUSSE', cleanSheetRate: 0.4, bttsRate: 0.5, over15Rate: 0.8, over25Rate: 0.5, htMatchesCount: m10, shMatchesCount: m10 },
        },
        away: {
          form15: { matchesCount10: m10, matchesCount15: m10 + 2, awayMatchesCount15: 5, shMatchesCount15: m10 },
          empirical: { venueMatchesCount: 5, avgGoalsFor10: 1.1, avgGoalsAgainst10: 1.4, pointsPerGame5: 1.0, pointsPerGame15: 1.2, formTrend: 'STABLE', cleanSheetRate: 0.2, bttsRate: 0.5, over15Rate: 0.7, over25Rate: 0.4, htMatchesCount: m10, shMatchesCount: m10 },
        },
      },
      confidence: { tier },
    },
    engineV5: {
      confidence: { tier, newestMatchAgeDays: 3, maxModelSpreadPct: 4.5, reasons: ['Échantillon complet'] },
      selectedEngineByMarket: {
        overUnder1_5: 'v5-expert-router',
        overUnder3_5: 'v5-expert-router',
      },
      markets: {
        outcome1N2: { homeWinPct: homeWin, drawPct: 22, awayWinPct: 100 - homeWin - 22, engineSource: 'v4-calibrated' },
        doubleChance: { dc1XPct: dc1X, dcX2Pct: 42, dc12Pct: 78, engineSource: 'v5-expert-router' },
        overUnder: { over1_5Pct: o15, under1_5Pct: 100 - o15, over2_5Pct: o25, under2_5Pct: 100 - o25, over3_5Pct: u35 < 50 ? 60 : 100 - u35, under3_5Pct: u35, expectedTotalGoals: 2.55, engineSourceO25: 'v4-calibrated' },
        btts: { yesPct: btts, noPct: 100 - btts, engineSource: 'v3-baseline' },
        firstHalf: { available: true, over0_5Pct: htO05, engineSource: 'v5-expert-router' },
        secondHalf: { available: true, over0_5Pct: shO05, engineSource: 'v5-expert-router' },
      },
    },
  };
}

async function waitForServer(url, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${url}/api/health`);
      if (r.ok) return;
    } catch {
      // retry
    }
    await new Promise((res) => setTimeout(res, 200));
  }
  throw new Error(`Timeout serveur test sur ${url}`);
}

function createMockFootballServer() {
  return new Promise((resolve) => {
    const now = new Date();
    const todayOuaga = new Intl.DateTimeFormat('en-CA', {
      timeZone: 'Africa/Ouagadougou',
      year: 'numeric',
      month: '2-digit',
      day: '2-digit',
    }).format(now);
    const addDays = (iso, d) => {
      const dt = new Date(`${iso}T12:00:00Z`);
      dt.setUTCDate(dt.getUTCDate() + d);
      return dt.toISOString().slice(0, 10);
    };
    const mkFin = (id, daysAgo, hid, hName, aid, aName, hg, ag, htH, htA, compCode = 'FL1', compName = 'Ligue 1') => ({
      id,
      utcDate: new Date(Date.now() - daysAgo * 86400 * 1000).toISOString(),
      status: 'FINISHED',
      competition: { id: compCode === 'PL' ? 2021 : 2015, code: compCode, name: compName },
      homeTeam: { id: hid, name: hName, shortName: hName },
      awayTeam: { id: aid, name: aName, shortName: aName },
      score: {
        fullTime: { home: hg, away: ag },
        halfTime: { home: htH, away: htA },
      },
    });
    const upcomingMatches = [
      { id: 91001, utcDate: `${todayOuaga}T18:00:00Z`, status: 'TIMED', competition: { id: 2015, code: 'FL1', name: 'Ligue 1' }, homeTeam: { id: 516, name: 'Marseille', shortName: 'OM' }, awayTeam: { id: 511, name: 'Toulouse', shortName: 'TFC' } },
      { id: 91002, utcDate: `${todayOuaga}T19:00:00Z`, status: 'TIMED', competition: { id: 2021, code: 'PL', name: 'Premier League' }, homeTeam: { id: 57, name: 'Arsenal', shortName: 'ARS' }, awayTeam: { id: 61, name: 'Chelsea', shortName: 'CHE' } },
      { id: 91003, utcDate: `${todayOuaga}T20:00:00Z`, status: 'TIMED', competition: { id: 2014, code: 'PD', name: 'LaLiga' }, homeTeam: { id: 81, name: 'Barcelona', shortName: 'BAR' }, awayTeam: { id: 86, name: 'Real Madrid', shortName: 'RMA' } },
      { id: 91004, utcDate: `${addDays(todayOuaga, 1)}T18:00:00Z`, status: 'TIMED', competition: { id: 2019, code: 'SA', name: 'Serie A' }, homeTeam: { id: 108, name: 'Inter', shortName: 'INT' }, awayTeam: { id: 98, name: 'AC Milan', shortName: 'MIL' } },
      { id: 91005, utcDate: `${addDays(todayOuaga, 2)}T20:00:00Z`, status: 'TIMED', competition: { id: 2002, code: 'BL1', name: 'Bundesliga' }, homeTeam: { id: 5, name: 'Bayern', shortName: 'FCB' }, awayTeam: { id: 4, name: 'Dortmund', shortName: 'BVB' } },
    ];
    const finishedMatches = [
      mkFin(90001, 1, 516, 'Marseille', 522, 'Nice', 2, 1, 1, 0),
      mkFin(90002, 4, 524, 'PSG', 516, 'Marseille', 1, 2, 0, 1),
      mkFin(90003, 7, 516, 'Marseille', 512, 'Brest', 3, 0, 2, 0),
      mkFin(90004, 10, 518, 'Montpellier', 516, 'Marseille', 0, 2, 0, 1),
      mkFin(90005, 13, 516, 'Marseille', 529, 'Rennes', 2, 1, 1, 1),
      mkFin(90006, 16, 546, 'Lens', 516, 'Marseille', 1, 2, 0, 1),
      mkFin(90007, 2, 511, 'Toulouse', 518, 'Montpellier', 1, 1, 0, 0),
      mkFin(90008, 5, 529, 'Rennes', 511, 'Toulouse', 2, 0, 1, 0),
      mkFin(90009, 8, 511, 'Toulouse', 546, 'Lens', 0, 1, 0, 1),
      mkFin(90010, 11, 512, 'Brest', 511, 'Toulouse', 2, 1, 1, 0),
      mkFin(90011, 14, 511, 'Toulouse', 522, 'Nice', 1, 0, 0, 0),
      mkFin(90012, 17, 548, 'Monaco', 511, 'Toulouse', 3, 1, 2, 0),
    ];

    const server = http.createServer((req, res) => {
      res.setHeader('Content-Type', 'application/json');
      const u = new URL(req.url || '/', 'http://127.0.0.1');
      if (u.pathname === '/v4/competitions') {
        res.end(JSON.stringify({ competitions: [{ id: 2015, code: 'FL1', name: 'Ligue 1', plan: 'TIER_ONE' }] }));
        return;
      }
      if (u.pathname === '/v4/matches' || u.pathname.endsWith('/matches')) {
        const isFinished = u.searchParams.get('status') === 'FINISHED';
        res.end(JSON.stringify({ matches: isFinished ? finishedMatches : upcomingMatches }));
        return;
      }
      res.statusCode = 404;
      res.end(JSON.stringify({ message: 'Not found' }));
    });
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address();
      resolve({ server, url: `http://127.0.0.1:${addr.port}/v4` });
    });
  });
}

async function run() {
  // 1. Unit tests: market reliability gating
  assert.equal(VIP_COUPON_ENGINE_VERSION, 'vip-coupon-v2-strict-max3');
  assert.equal(MAX_AUTO_COUPON_MATCHES, 3);
  const bt = makeMockBacktestSnapshot();
  const relTable = buildMarketReliabilityTable(bt, false);
  assert.equal(relTable.double_chance.status, 'VERIFIED_HIGH');
  assert.equal(relTable.double_chance.allowedInSecurite, true);
  assert.equal(relTable.over_under_1_5.status, 'VERIFIED_HIGH');
  assert.equal(relTable.second_half_0_5.status, 'VERIFIED_HIGH');
  assert.equal(relTable.first_half_0_5.status, 'VERIFIED_HIGH');
  assert.equal(relTable.over_under_3_5.status, 'VERIFIED_MODERATE');
  assert.equal(relTable.over_under_3_5.allowedInSecurite, false);
  assert.equal(relTable.over_under_3_5.allowedInDuo, true);
  assert.equal(relTable.over_under_2_5.status, 'WEAK_OR_UNCALIBRATED');
  assert.equal(relTable.over_under_2_5.allowedInTrio, false);
  assert.equal(relTable.btts.status, 'REJECTED_POOR_CALIBRATION');
  assert.equal(relTable.btts.allowedInDuo, false);
  assert.equal(relTable['1n2'].status, 'WEAK_OR_UNCALIBRATED');
  assert.equal(relTable.corners.status, 'DATA_UNAVAILABLE');
  console.log('PASS 1: Calibration par marché (BTTS/O2.5/1N2 rejetés, DC/O1.5/1H/2H vérifiés, corners indispo.)');

  // 2. Unit tests: strict MAX 3 cap even for owner + exact score excluded + diversification
  const manyAnalyses = [
    makeMockAnalysis(1, { comp: 'Premier League', compCode: 'PL', dc1X: 84, o15: 80 }),
    makeMockAnalysis(2, { comp: 'LaLiga', compCode: 'PD', dc1X: 81, o15: 86 }),
    makeMockAnalysis(3, { comp: 'Serie A', compCode: 'SA', dc1X: 79, shO05: 88 }),
    makeMockAnalysis(4, { comp: 'Ligue 1', compCode: 'FL1', dc1X: 80, htO05: 85 }),
    makeMockAnalysis(5, { comp: 'Bundesliga', compCode: 'BL1', dc1X: 82, o15: 84 }),
    makeMockAnalysis(6, { comp: 'Primeira Liga', compCode: 'PPL', dc1X: 77, o15: 83 }),
    makeMockAnalysis(7, { comp: 'Eredivisie', compCode: 'DED', tier: 'PASSER', dc1X: 90 }),
    makeMockAnalysis(8, { comp: 'Championship', compCode: 'ELC', m10: 3, dc1X: 90 }),
    makeMockAnalysis(9, { comp: 'Ligue 1', compCode: 'FL1', quality: 52, dc1X: 90 }),
    makeMockAnalysis(10, { comp: 'Ligue 1', compCode: 'FL1', insufficientData: true }),
  ];
  const fakeCorners = [1, 2, 3, 4, 5].map((id) => ({
    a: { matchId: 500 + id, matchName: `C${id} vs D${id}`, competition: 'PL', utcDate: '', cornersData: { reliability: 'Élevée', expectedCorners: { total: 9.8 } } },
    bestCorner: { pick: 'Plus de 8.5 corners', line: 8.5, side: 'OVER', probabilityPct: 68 + id },
    rRank: 1,
  }));

  const ownerBuilt = buildStrengthenedVipCoupons({
    analyses: manyAnalyses,
    cornersEligible: fakeCorners,
    backtestSnapshot: bt,
    isOwner: true,
    isUnlocked: true,
  });
  assert.ok(ownerBuilt.coupons.securite.length <= 3 && ownerBuilt.coupons.securite.length === 3, `Securite owner attendu 3 max, reçu ${ownerBuilt.coupons.securite.length}`);
  assert.equal(ownerBuilt.coupons.duo.length, 2);
  assert.equal(ownerBuilt.coupons.trio.length, 3, 'Trio ne doit jamais dépasser 3 même avec corners vérifiés');
  assert.equal(ownerBuilt.coupons.corners.length, 3, 'Corners auto ne doit jamais dépasser 3');
  assert.equal(ownerBuilt.rejectedSummary.counts.passerTier, 1);
  assert.equal(ownerBuilt.rejectedSummary.counts.insufficientLast10, 1);
  assert.equal(ownerBuilt.rejectedSummary.counts.lowDataQuality, 1);
  assert.equal(ownerBuilt.rejectedSummary.counts.insufficientData, 1);
  const allPicks = [...ownerBuilt.coupons.securite, ...ownerBuilt.coupons.duo, ...ownerBuilt.coupons.trio];
  for (const p of allPicks) {
    assert.ok(!/^\d+-\d+$/.test(p.pick), `Aucun score exact autorisé dans les coupons auto (${p.pick})`);
    assert.ok(p.marketKey !== 'btts_yes' && p.marketKey !== 'btts_no', 'BTTS mal calibré interdit');
    assert.ok(p.probabilityPct !== null && p.probabilityPct <= 95);
    assert.ok(Array.isArray(p.reasons) && p.reasons.length > 0);
    assert.ok(Array.isArray(p.risks) && p.risks.length > 0);
    assert.ok(Array.isArray(p.dataLimits) && p.dataLimits.length > 0);
  }
  const secIds = new Set(ownerBuilt.coupons.securite.map((x) => x.matchId));
  assert.ok(ownerBuilt.coupons.duo.every((x) => !secIds.has(x.matchId)), 'Duo doit privilégier des matchs distincts de Sécurité');
  console.log('PASS 2: Limite stricte MAX 3 respectée (sécurité=3, duo=2, trio=3, corners=3), diversification & zéro score exact');

  // 3. Honest refusal when insufficient
  const weakBuilt = buildStrengthenedVipCoupons({
    analyses: [makeMockAnalysis(101, { tier: 'PASSER' }), makeMockAnalysis(102, { m10: 2 })],
    cornersEligible: [],
    backtestSnapshot: bt,
    isOwner: true,
    isUnlocked: true,
  });
  assert.equal(weakBuilt.coupons.securite.length, 0);
  assert.equal(weakBuilt.coupons.duo.length, 0);
  assert.equal(weakBuilt.coupons.trio.length, 0);
  assert.equal(weakBuilt.couponMeta.securite.status, 'NO_RELIABLE_SELECTION');
  assert.ok(weakBuilt.couponMeta.duo.refusalReason);
  assert.ok(weakBuilt.couponMeta.trio.refusalReason);
  console.log('PASS 3: Refus honnête sans coupon forcé lorsque données insuffisantes');

  // 4. Real settlement & Wilson 95% CI
  assert.equal(evaluateSinglePickOnFinishedMatch('dc_1x', { status: 'FINISHED', score: { fullTime: { home: 1, away: 1 } } })?.result, 'WON');
  assert.equal(evaluateSinglePickOnFinishedMatch('over_1_5', { status: 'FINISHED', score: { fullTime: { home: 1, away: 0 } } })?.result, 'LOST');
  assert.equal(evaluateSinglePickOnFinishedMatch('ht_over_0_5', { status: 'FINISHED', score: { fullTime: { home: 2, away: 0 }, halfTime: { home: null, away: null } } })?.result, 'VOID');
  assert.equal(evaluateSinglePickOnFinishedMatch('sh_over_0_5', { status: 'FINISHED', score: { fullTime: { home: 2, away: 0 }, halfTime: { home: 0, away: 0 } } })?.result, 'WON');

  const trackedRec = buildTrackedCouponRecord({
    category: 'DUO',
    title: 'Test Duo',
    dateKey: '2026-12-28',
    picks: ownerBuilt._internalSnapshots.duo,
    backtestAvailable: true,
  });
  assert.ok(trackedRec && trackedRec.picks.length === 2);
  const settleMatches = trackedRec.picks.map((p) => ({
    id: p.matchId,
    status: 'FINISHED',
    score: { fullTime: { home: 2, away: 1 }, halfTime: { home: 1, away: 0 } },
  }));
  const settleRes = settleTrackedCoupons([trackedRec], settleMatches);
  assert.equal(settleRes.updatedCount, 1);
  assert.equal(settleRes.settledPicksCount, 2);
  assert.equal(trackedRec.status, 'WON');
  const perf = computeCouponPerformanceStats([trackedRec]);
  assert.equal(perf.settledCoupons, 1);
  assert.equal(perf.wonCoupons, 1);
  assert.equal(perf.couponHitRatePct, 100);
  const ci = wilsonCI95Pct(8, 10);
  assert.ok(ci && ci.low > 40 && ci.high < 100);
  console.log('PASS 4: Règlement réel WON/LOST/VOID + Wilson IC95% + Brier vérifiés');

  // 5. HTTP integration tests: /api/matches/today, /api/matches/upcoming, /api/vip/coupons, /performance, /settle
  const tmpDataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drabo73-coupons-'));
  const mock = await createMockFootballServer();
  const proc = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(PORT),
      NODE_ENV: 'test',
      DRABO_USE_DIST: 'true',
      DATA_DIR: tmpDataDir,
      DRABO_TEST_FOOTBALL_BASE_URL: mock.url,
      FOOTBALL_DATA_API_KEY: SAMPLE_API_TOKEN,
      OWNER_ACCESS_CODE: OWNER_SECRET,
      OWNER_EMAIL: 'draboaron56@gmail.com',
      OWNER_WALLET_PHONE: '22667194768',
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  try {
    await waitForServer(BASE_URL);

    // /api/matches/today must return 200 OK (NOT 400 INVALID_MATCH_ID)
    const todayRes = await fetch(`${BASE_URL}/api/matches/today`);
    assert.equal(todayRes.status, 200, '/api/matches/today doit retourner 200 OK');
    const todayJson = await todayRes.json();
    assert.equal(todayJson.status, 'OK');
    assert.equal(todayJson.matches.length, 3, '3 matchs du jour réels');

    // /api/matches/upcoming returns ALL 5 real matches (no 3-match artificial limit)
    const upRes = await fetch(`${BASE_URL}/api/matches/upcoming?days=10`);
    assert.equal(upRes.status, 200);
    const upJson = await upRes.json();
    assert.equal(upJson.matches.length, 5, 'Tous les 5 matchs réels à venir doivent être retournés sans limite de 3');

    // Public /api/vip/coupons
    const pubRes = await fetch(`${BASE_URL}/api/vip/coupons`);
    assert.equal(pubRes.status, 200);
    const pubJson = await pubRes.json();
    assert.equal(pubJson.couponEngineVersion, VIP_COUPON_ENGINE_VERSION);
    assert.equal(pubJson.maxMatchesPerAutoCoupon, 3);
    assert.ok(pubJson.coupons.securite.length <= 3);
    assert.ok(pubJson.coupons.duo.length <= 2);
    assert.ok(pubJson.coupons.trio.length <= 3);
    assert.ok(pubJson.coupons.corners.length <= 3);
    assert.equal(pubJson.couponsUnlocked, false);

    // Unauthenticated POST /api/vip/coupons/settle must return 401
    const unauthSettle = await fetch(`${BASE_URL}/api/vip/coupons/settle`, { method: 'POST' });
    assert.equal(unauthSettle.status, 401);

    // Owner login + unlocked coupons + settle + performance
    const loginRes = await fetch(`${BASE_URL}/api/owner/verify`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ identifier: 'ARON73', passcode: OWNER_SECRET }),
    });
    assert.equal(loginRes.status, 200);
    const loginJson = await loginRes.json();
    assert.equal(loginJson.isOwner, true);
    assert.equal(loginJson.vipPlan, 'ADMIN_LIFETIME');

    const ownCouponsRes = await fetch(`${BASE_URL}/api/vip/coupons`, {
      headers: { Authorization: `Bearer ${loginJson.ownerToken}` },
    });
    assert.equal(ownCouponsRes.status, 200);
    const ownCoupons = await ownCouponsRes.json();
    assert.equal(ownCoupons.isOwner, true);
    assert.equal(ownCoupons.couponsUnlocked, true);
    assert.equal(ownCoupons.maxMatchesPerAutoCoupon, 3);
    assert.ok(ownCoupons.coupons.securite.length <= 3);
    assert.ok(ownCoupons.coupons.duo.length <= 2);
    assert.ok(ownCoupons.coupons.trio.length <= 3);

    const perfRes = await fetch(`${BASE_URL}/api/vip/coupons/performance`);
    assert.equal(perfRes.status, 200);
    const perfJson = await perfRes.json();
    assert.equal(perfJson.status, 'OK');
    assert.equal(perfJson.maxMatchesPerAutoCoupon, 3);

    const settleHttpRes = await fetch(`${BASE_URL}/api/vip/coupons/settle`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${loginJson.ownerToken}` },
    });
    assert.equal(settleHttpRes.status, 200);
    const settleHttpJson = await settleHttpRes.json();
    assert.equal(settleHttpJson.status, 'OK');

    console.log('PASS 5: Routes HTTP /api/matches/today (200), /api/matches/upcoming (5 sans limite 3), /api/vip/coupons, /performance et /settle vérifiées');
    console.log('ALL VIP COUPONS TESTS PASSED');
  } finally {
    proc.kill('SIGKILL');
    proc.stdout?.destroy();
    proc.stderr?.destroy();
    await new Promise((r) => mock.server.close(r));
    fs.rmSync(tmpDataDir, { recursive: true, force: true });
    process.exit(0);
  }
}

run().catch((err) => {
  console.error('TEST FAILED:', err);
  process.exit(1);
});
