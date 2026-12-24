/**
 * Tests de vérification — Ligue 1 (Burkina Faso) via API-Football v3
 * Exécution : npx tsx tests/verify-burkina.mjs
 */

import assert from 'node:assert/strict';
import http from 'node:http';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';

let passed = 0;
let failed = 0;

async function test(name, fn) {
  try {
    await fn();
    passed++;
    console.log(`PASS ${passed}: ${name}`);
  } catch (err) {
    failed++;
    console.error(`FAIL: ${name} ->`, err?.message || err);
  }
}

const bfMod = await import('../services/burkinaFasoService.ts');

// 1-2. Sanitisation des clés serveur
await test('sanitizeBurkinaApiKey rejects missing, short, and placeholder tokens', () => {
  assert.equal(bfMod.sanitizeBurkinaApiKey(''), null);
  assert.equal(bfMod.sanitizeBurkinaApiKey(null), null);
  assert.equal(bfMod.sanitizeBurkinaApiKey('short123'), null);
  assert.equal(bfMod.sanitizeBurkinaApiKey('your_api_key_placeholder_123456'), null);
  assert.equal(bfMod.sanitizeBurkinaApiKey('changeme_1234567890123456'), null);
});

await test('sanitizeBurkinaApiKey strips quotes, Bearer prefix, env prefix, and whitespace', () => {
  assert.equal(
    bfMod.sanitizeBurkinaApiKey('  "Bearer abcdef0123456789abcdef0123456789"  '),
    'abcdef0123456789abcdef0123456789',
  );
  assert.equal(
    bfMod.sanitizeBurkinaApiKey('BURKINA_FOOTBALL_API_KEY=0123456789abcdef0123456789abcdef'),
    '0123456789abcdef0123456789abcdef',
  );
});

// 3. Déduplication inter-sources
await test('deduplicateMatchesAcrossSources removes duplicates across sources and prefers live status', () => {
  const fdList = [
    {
      id: 5001,
      utcDate: '2026-12-26T16:00:00Z',
      ouagaDateKey: '2026-12-26',
      kickoffTimeOuaga: '16:00',
      status: 'SCHEDULED',
      homeTeam: { name: 'ASFA Yennenga' },
      awayTeam: { name: 'Etoile Filante' },
    },
  ];
  const bfList = [
    {
      id: 900001001,
      utcDate: '2026-12-26T16:00:00Z',
      ouagaDateKey: '2026-12-26',
      kickoffTimeOuaga: '16:00',
      status: 'IN_PLAY',
      homeTeam: { name: 'ASFA Yennenga FC' },
      awayTeam: { name: 'Etoile Filante Ouagadougou' },
    },
  ];
  const merged = bfMod.deduplicateMatchesAcrossSources(fdList, bfList);
  assert.equal(merged.length, 1);
  assert.equal(merged[0].status, 'IN_PLAY');
  assert.equal(merged[0].id, 900001001);
});

// 4. Analyses Poisson uniquement si historique suffisant
await test('buildBurkinaMatchAnalysis refuses to invent probabilities with insufficient history', () => {
  const target = {
    id: 900009999,
    externalFixtureId: 9999,
    sourceProvider: 'API-Football v3',
    sourceRegion: 'BURKINA_FASO',
    country: 'Burkina Faso',
    utcDate: '2026-12-26T16:00:00Z',
    ouagaDateKey: '2026-12-26',
    kickoffTimeOuaga: '16:00',
    status: 'TIMED',
    statusLabel: 'PROGRAMMÉ',
    elapsed: null,
    matchday: 'Regular Season - 10',
    venue: 'Stade Municipal',
    competition: { id: 554, code: 'BF1', name: 'Ligue 1 (Burkina Faso)', emblem: null },
    homeTeam: { id: 900000101, name: 'ASFA Yennenga', shortName: 'ASFA Yennenga', crest: null },
    awayTeam: { id: 900000102, name: 'Rail Club du Kadiogo', shortName: 'RCK', crest: null },
    score: { fullTime: { home: null, away: null }, halfTime: { home: null, away: null } },
    isOfficialResult: false,
  };
  const a = bfMod.buildBurkinaMatchAnalysis(target, []);
  assert.equal(a.available, false);
  assert.equal(a.insufficientData, true);
  assert.equal(a.reliabilityTier, 'INSUFFISANTE');
  assert.equal(a.probabilities1N2, null);
});

await test('buildBurkinaMatchAnalysis computes coherent Poisson 1/N/2, DC, O/U, BTTS, and exact scores', () => {
  const makeFin = (id, dt, hId, hName, aId, aName, hg, ag) => ({
    id,
    externalFixtureId: id,
    sourceProvider: 'API-Football v3',
    sourceRegion: 'BURKINA_FASO',
    country: 'Burkina Faso',
    utcDate: dt,
    ouagaDateKey: dt.slice(0, 10),
    kickoffTimeOuaga: '16:00',
    status: 'FINISHED',
    statusLabel: 'TERMINÉ',
    elapsed: 90,
    matchday: 'J8',
    venue: null,
    competition: { id: 554, code: 'BF1', name: 'Ligue 1 (Burkina Faso)', emblem: null },
    homeTeam: { id: hId, name: hName, shortName: hName, crest: null },
    awayTeam: { id: aId, name: aName, shortName: aName, crest: null },
    score: { fullTime: { home: hg, away: ag }, halfTime: { home: Math.min(hg, 1), away: 0 } },
    isOfficialResult: true,
  });
  const pool = [
    makeFin(900000001, '2026-12-01T16:00:00Z', 900000101, 'ASFA Yennenga', 900000201, 'USO', 2, 1),
    makeFin(900000002, '2026-12-08T16:00:00Z', 900000202, 'AS Douanes', 900000101, 'ASFA Yennenga', 0, 2),
    makeFin(900000003, '2026-12-03T16:00:00Z', 900000102, 'RCK', 900000203, 'ASFB', 1, 1),
    makeFin(900000004, '2026-12-10T16:00:00Z', 900000204, 'Majestic', 900000102, 'RCK', 2, 0),
  ];
  const target = {
    id: 900009000,
    externalFixtureId: 9000,
    sourceProvider: 'API-Football v3',
    sourceRegion: 'BURKINA_FASO',
    country: 'Burkina Faso',
    utcDate: '2026-12-26T16:00:00Z',
    ouagaDateKey: '2026-12-26',
    kickoffTimeOuaga: '16:00',
    status: 'TIMED',
    statusLabel: 'PROGRAMMÉ',
    elapsed: null,
    matchday: 'J11',
    venue: null,
    competition: { id: 554, code: 'BF1', name: 'Ligue 1 (Burkina Faso)', emblem: null },
    homeTeam: { id: 900000101, name: 'ASFA Yennenga', shortName: 'ASFA', crest: null },
    awayTeam: { id: 900000102, name: 'RCK', shortName: 'RCK', crest: null },
    score: { fullTime: { home: null, away: null }, halfTime: { home: null, away: null } },
    isOfficialResult: false,
  };
  const a = bfMod.buildBurkinaMatchAnalysis(target, pool);
  assert.equal(a.available, true);
  assert.equal(a.insufficientData, false);
  assert.ok(Math.abs(a.probabilities1N2.checkSumPct - 100) <= 0.2);
  assert.equal(a.overUnder.length, 4);
  assert.equal(a.exactScores.length, 3);
  assert.ok(Math.abs((a.btts.yesPct + a.btts.noPct) - 100) <= 0.2);
});

// 5-7. Mock serveur API-Football v3 (suspendu + actif avec matchs AUJ/SAM/DIM)
let mockMode = 'suspended';
const SECRET_TEST_KEY = 'secret_bf_key_0123456789abcdef9999';
const todayIso = new Intl.DateTimeFormat('en-CA', {
  timeZone: 'Africa/Ouagadougou',
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
}).format(new Date());

const mockSrv = http.createServer((req, res) => {
  res.writeHead(200, { 'Content-Type': 'application/json' });
  if (mockMode === 'suspended') {
    res.end(JSON.stringify({ errors: { access: 'Your account is suspended, check on https://dashboard.api-football.com.' }, response: [] }));
    return;
  }
  const u = new URL(req.url || '/', 'http://127.0.0.1');
  if (u.pathname === '/leagues') {
    res.end(JSON.stringify({
      errors: [],
      response: [
        {
          league: { id: 554, name: 'Ligue 1', type: 'League', logo: 'https://media.api-sports.io/football/leagues/554.png' },
          seasons: [{ year: 2026, current: true }],
        },
      ],
    }));
    return;
  }
  if (u.pathname === '/fixtures') {
    const statusParam = u.searchParams.get('status') || '';
    if (statusParam === 'FT-AET-PEN') {
      res.end(JSON.stringify({
        errors: [],
        response: [
          { fixture: { id: 101, date: '2026-12-05T16:00:00Z', status: { short: 'FT', elapsed: 90 } }, league: { id: 554, name: 'Ligue 1', round: 'J9' }, teams: { home: { id: 1, name: 'ASFA Yennenga' }, away: { id: 3, name: 'USO' } }, goals: { home: 2, away: 0 }, score: { halftime: { home: 1, away: 0 }, fulltime: { home: 2, away: 0 } } },
          { fixture: { id: 102, date: '2026-12-12T16:00:00Z', status: { short: 'FT', elapsed: 90 } }, league: { id: 554, name: 'Ligue 1', round: 'J10' }, teams: { home: { id: 4, name: 'AS Douanes' }, away: { id: 1, name: 'ASFA Yennenga' } }, goals: { home: 1, away: 1 }, score: { halftime: { home: 0, away: 1 }, fulltime: { home: 1, away: 1 } } },
          { fixture: { id: 103, date: '2026-12-06T16:00:00Z', status: { short: 'FT', elapsed: 90 } }, league: { id: 554, name: 'Ligue 1', round: 'J9' }, teams: { home: { id: 2, name: 'RCK' }, away: { id: 5, name: 'Etoile Filante' } }, goals: { home: 1, away: 2 }, score: { halftime: { home: 1, away: 1 }, fulltime: { home: 1, away: 2 } } },
          { fixture: { id: 104, date: '2026-12-13T16:00:00Z', status: { short: 'FT', elapsed: 90 } }, league: { id: 554, name: 'Ligue 1', round: 'J10' }, teams: { home: { id: 6, name: 'ASFB' }, away: { id: 2, name: 'RCK' } }, goals: { home: 0, away: 1 }, score: { halftime: { home: 0, away: 0 }, fulltime: { home: 0, away: 1 } } },
        ],
      }));
      return;
    }
    res.end(JSON.stringify({
      errors: [],
      response: [
        { fixture: { id: 201, date: `${todayIso}T16:00:00Z`, status: { short: '2H', elapsed: 63 }, venue: { name: 'Stade Municipal Issoufou Joseph Conombo' } }, league: { id: 554, name: 'Ligue 1', round: 'J11' }, teams: { home: { id: 1, name: 'ASFA Yennenga' }, away: { id: 2, name: 'RCK' } }, goals: { home: 1, away: 0 }, score: { halftime: { home: 1, away: 0 }, fulltime: { home: null, away: null } } },
        { fixture: { id: 202, date: '2026-12-26T16:00:00Z', status: { short: 'NS', elapsed: null } }, league: { id: 554, name: 'Ligue 1', round: 'J12' }, teams: { home: { id: 3, name: 'USO' }, away: { id: 5, name: 'Etoile Filante' } }, goals: { home: null, away: null }, score: { halftime: { home: null, away: null }, fulltime: { home: null, away: null } } },
        { fixture: { id: 203, date: '2026-12-27T18:00:00Z', status: { short: 'NS', elapsed: null } }, league: { id: 554, name: 'Ligue 1', round: 'J12' }, teams: { home: { id: 4, name: 'AS Douanes' }, away: { id: 6, name: 'ASFB' } }, goals: { home: null, away: null }, score: { halftime: { home: null, away: null }, fulltime: { home: null, away: null } } },
      ],
    }));
    return;
  }
  res.end(JSON.stringify({ errors: [], response: [] }));
});

await new Promise((r) => mockSrv.listen(0, '127.0.0.1', r));
const mockPort = mockSrv.address().port;

const TEST_PORT = 3981;
const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drabo-bf-'));

// Test A: sans clé API
const serverProcNoKey = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(TEST_PORT),
    DATA_DIR: tmpDir,
    API_FOOTBALL_KEY: '',
    BURKINA_FOOTBALL_API_KEY: '',
    FOOTBALL_DATA_API_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

async function waitForServer(port) {
  const deadline = Date.now() + 15000;
  while (Date.now() < deadline) {
    try {
      const r = await fetch(`http://127.0.0.1:${port}/api/health`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 250));
  }
  throw new Error('Server failed to start');
}

try {
  await waitForServer(TEST_PORT);
  await test('GET /api/health lists all canonical /api/burkina/* routes', async () => {
    const r = await fetch(`http://127.0.0.1:${TEST_PORT}/api/health`);
    const d = await r.json();
    for (const rt of ['/api/burkina/status', '/api/burkina/diagnostic', '/api/burkina/matches', '/api/burkina/analyses']) {
      assert.ok(d.routes.includes(rt), `Missing ${rt} in /api/health`);
    }
  });

  await test('Without API key, /api/burkina/matches honestly returns DONNÉES INDISPONIBLES and 0 fake matches', async () => {
    const r = await fetch(`http://127.0.0.1:${TEST_PORT}/api/burkina/matches`);
    assert.equal(r.status, 200);
    const d = await r.json();
    assert.equal(d.available, false);
    assert.equal(d.statusLabel, 'DONNÉES INDISPONIBLES');
    assert.equal(d.errorCode, 'API_KEY_MISSING');
    assert.equal(d.matches.length, 0);
  });

  await test('Invalid date returns HTTP 400 on /api/burkina/matches', async () => {
    const r = await fetch(`http://127.0.0.1:${TEST_PORT}/api/burkina/matches?date=bad-date`);
    assert.equal(r.status, 400);
  });
} finally {
  serverProcNoKey.kill('SIGKILL');
  serverProcNoKey.unref();
}

// Test B: avec clé API et mock API-Football v3 (suspendu puis actif)
const TEST_PORT_2 = 3982;
const serverProcWithKey = spawn(process.execPath, ['--import', 'tsx', 'server.ts'], {
  env: {
    ...process.env,
    NODE_ENV: 'test',
    PORT: String(TEST_PORT_2),
    DATA_DIR: tmpDir,
    BURKINA_FOOTBALL_API_KEY: SECRET_TEST_KEY,
    DRABO_TEST_BURKINA_BASE_URL: `http://127.0.0.1:${mockPort}`,
    FOOTBALL_DATA_API_KEY: '',
  },
  stdio: ['ignore', 'pipe', 'pipe'],
});

try {
  await waitForServer(TEST_PORT_2);

  await test('Suspended API-Football account returns ACCOUNT_SUSPENDED and 0 fake matches without key leak', async () => {
    mockMode = 'suspended';
    const r = await fetch(`http://127.0.0.1:${TEST_PORT_2}/api/burkina/diagnostic?refresh=1`);
    const txt = await r.text();
    assert.ok(!txt.includes(SECRET_TEST_KEY), 'API key leaked in diagnostic!');
    const d = JSON.parse(txt);
    assert.equal(d.connected, false);
    assert.equal(d.statusLabel, 'DONNÉES INDISPONIBLES');
    assert.equal(d.errorCode, 'ACCOUNT_SUSPENDED');
  });

  await test('Active API-Football mock returns AUJ live score, SAM/DIM fixtures in Africa/Ouagadougou, and real Poisson analysis', async () => {
    mockMode = 'active';
    const r = await fetch(`http://127.0.0.1:${TEST_PORT_2}/api/burkina/matches?dateFrom=2026-12-24&dateTo=2026-12-28&refresh=1`);
    const txt = await r.text();
    assert.ok(!txt.includes(SECRET_TEST_KEY), 'API key leaked in matches!');
    const d = JSON.parse(txt);
    assert.equal(d.available, true);
    assert.equal(d.timezone, 'Africa/Ouagadougou');
    assert.equal(d.leagueId, 554);
    assert.equal(d.matches.length, 3);
    assert.equal(d.finishedMatches.length, 4);

    const live = d.matches.find((m) => m.externalFixtureId === 201);
    assert.ok(live);
    assert.equal(live.status, 'IN_PLAY');
    assert.equal(live.score.fullTime.home, 1);
    assert.equal(live.score.fullTime.away, 0);
    assert.equal(live.competition.code, 'BF1');
    assert.equal(live.ouagaDateKey, todayIso);
    assert.equal(live.analysis.available, true);
    assert.ok(Math.abs(live.analysis.probabilities1N2.checkSumPct - 100) <= 0.2);

    const sat = d.matches.find((m) => m.externalFixtureId === 202);
    assert.equal(sat.ouagaDateKey, '2026-12-26');
    assert.equal(sat.analysis.insufficientData, true);

    const sun = d.matches.find((m) => m.externalFixtureId === 203);
    assert.equal(sun.ouagaDateKey, '2026-12-27');
    assert.equal(sun.kickoffTimeOuaga, '18:00');
  });

  await test('GET /api/burkina/analyses exposes real analyses and refuses fabrication for insufficient history', async () => {
    const r = await fetch(`http://127.0.0.1:${TEST_PORT_2}/api/burkina/analyses?refresh=1`);
    const d = await r.json();
    assert.equal(d.available, true);
    assert.equal(d.analyses.length, 3);
    assert.equal(d.analyses.filter((a) => a.available).length, 1);
    assert.equal(d.analyses.filter((a) => a.insufficientData).length, 2);
  });
} finally {
  serverProcWithKey.kill('SIGKILL');
  serverProcWithKey.unref();
  mockSrv.close();
  fs.rmSync(tmpDir, { recursive: true, force: true });
}

console.log(`BURKINA LIGUE 1 Verification Summary: ${passed} passed, ${failed} failed.`);
process.exit(failed > 0 ? 1 : 0);
