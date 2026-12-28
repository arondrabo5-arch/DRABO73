import assert from 'node:assert/strict';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync, spawn } from 'node:child_process';
import {
  WORLD_CONTINENTS,
  resolveContinentForArea,
  buildMatchGeoMeta,
  buildContinentCoverage,
  matchesGeoFilter
} from '../services/worldFootballCatalog.ts';

const ROOT_DIR = process.cwd();

async function run() {
  // 1. Unit tests: classification des 6 continents + International
  assert.deepEqual(
    WORLD_CONTINENTS,
    ['Europe', 'Afrique', 'Asie', 'Amérique du Nord', 'Amérique du Sud', 'Océanie', 'International'],
    'WORLD_CONTINENTS doit couvrir les 6 continents + International'
  );
  assert.equal(resolveContinentForArea('England', 'ENG', 'PL', 'Premier League'), 'Europe');
  assert.equal(resolveContinentForArea('Burkina Faso', 'BFA', 'BF1', 'Ligue 1 FasoFoot'), 'Afrique');
  assert.equal(resolveContinentForArea('Egypt', 'EGY', 'EGPL', 'Egyptian Premier League'), 'Afrique');
  assert.equal(resolveContinentForArea('Japan', 'JPN', 'J1', 'J1 League'), 'Asie');
  assert.equal(resolveContinentForArea('Saudi Arabia', 'SAU', 'SPL', 'Saudi Pro League'), 'Asie');
  assert.equal(resolveContinentForArea('United States', 'USA', 'MLS', 'Major League Soccer'), 'Amérique du Nord');
  assert.equal(resolveContinentForArea('Mexico', 'MEX', 'LMX', 'Liga MX'), 'Amérique du Nord');
  assert.equal(resolveContinentForArea('Brazil', 'BRA', 'BSA', 'Campeonato Brasileiro Série A'), 'Amérique du Sud');
  assert.equal(resolveContinentForArea('South America', 'SAM', 'CLI', 'Copa Libertadores'), 'Amérique du Sud');
  assert.equal(resolveContinentForArea('Australia', 'AUS', 'AL', 'A-League Men'), 'Océanie');
  assert.equal(resolveContinentForArea('World', 'INT', 'WC', 'FIFA World Cup'), 'International');

  const sampleGeo = buildMatchGeoMeta({ area: { name: 'Brazil', code: 'BRA' }, competition: { code: 'BSA', name: 'Série A' } });
  assert.equal(sampleGeo.continent, 'Amérique du Sud');
  assert.equal(sampleGeo.country, 'Brazil');
  assert.equal(matchesGeoFilter({ area: { name: 'Brazil' }, competition: { code: 'BSA', name: 'Série A' } }, { continent: 'Amérique du Sud', country: 'Brazil', competition: 'BSA' }), true);
  assert.equal(matchesGeoFilter({ area: { name: 'Brazil' }, competition: { code: 'BSA', name: 'Série A' } }, { continent: 'Europe' }), false);

  const cov = buildContinentCoverage([
    { continent: 'Europe', code: 'PL' },
    { continent: 'Amérique du Sud', code: 'BSA' }
  ]);
  assert.equal(cov.find((c) => c.continent === 'Europe')?.competitionsCount, 1);
  assert.equal(cov.find((c) => c.continent === 'Afrique')?.accessible, false);
  assert.equal(cov.find((c) => c.continent === 'Océanie')?.competitionsCount, 0);
  console.log('PASS 1: Classification mondiale des 6 continents + International & filtres unitaires validés');

  // 2. Serveur mock football-data.org V4 local pour tester /api/competitions et /api/matches/upcoming?continent=...
  const fakeKey = 'a1b2c3d4e5f678901234567890abcdef';
  const todayIso = new Date().toISOString().slice(0, 10);
  const tomorrowIso = new Date(Date.now() + 86400000).toISOString().slice(0, 10);
  const mockMatches = [
    { id: 1001, utcDate: `${todayIso}T18:00:00Z`, status: 'TIMED', area: { name: 'England', code: 'ENG' }, competition: { id: 2021, name: 'Premier League', code: 'PL' }, homeTeam: { id: 1, name: 'Arsenal FC' }, awayTeam: { id: 2, name: 'Chelsea FC' }, score: { fullTime: { home: null, away: null } } },
    { id: 1002, utcDate: `${tomorrowIso}T15:00:00Z`, status: 'TIMED', area: { name: 'France', code: 'FRA' }, competition: { id: 2015, name: 'Ligue 1', code: 'FL1' }, homeTeam: { id: 3, name: 'Paris SG' }, awayTeam: { id: 4, name: 'Marseille' }, score: { fullTime: { home: null, away: null } } },
    { id: 1003, utcDate: `${tomorrowIso}T20:00:00Z`, status: 'TIMED', area: { name: 'Brazil', code: 'BRA' }, competition: { id: 2013, name: 'Brasileirão', code: 'BSA' }, homeTeam: { id: 5, name: 'Flamengo' }, awayTeam: { id: 6, name: 'Palmeiras' }, score: { fullTime: { home: null, away: null } } },
    { id: 1004, utcDate: `${tomorrowIso}T19:00:00Z`, status: 'TIMED', area: { name: 'Morocco', code: 'MAR' }, competition: { id: 3001, name: 'Botola Pro', code: 'BOT' }, homeTeam: { id: 7, name: 'Wydad AC' }, awayTeam: { id: 8, name: 'Raja CA' }, score: { fullTime: { home: null, away: null } } },
    { id: 1005, utcDate: `${tomorrowIso}T11:00:00Z`, status: 'TIMED', area: { name: 'Japan', code: 'JPN' }, competition: { id: 3002, name: 'J1 League', code: 'J1' }, homeTeam: { id: 9, name: 'Urawa Reds' }, awayTeam: { id: 10, name: 'Gamba Osaka' }, score: { fullTime: { home: null, away: null } } },
  ];
  const mockComps = [
    { id: 2021, code: 'PL', name: 'Premier League', type: 'LEAGUE', plan: 'TIER_ONE', area: { name: 'England', code: 'ENG' } },
    { id: 2015, code: 'FL1', name: 'Ligue 1', type: 'LEAGUE', plan: 'TIER_ONE', area: { name: 'France', code: 'FRA' } },
    { id: 2013, code: 'BSA', name: 'Brasileirão', type: 'LEAGUE', plan: 'TIER_ONE', area: { name: 'Brazil', code: 'BRA' } },
    { id: 3001, code: 'BOT', name: 'Botola Pro', type: 'LEAGUE', plan: 'TIER_FOUR', area: { name: 'Morocco', code: 'MAR' } },
    { id: 3002, code: 'J1', name: 'J1 League', type: 'LEAGUE', plan: 'TIER_FOUR', area: { name: 'Japan', code: 'JPN' } },
  ];

  const mockUpstream = http.createServer((req, res) => {
    res.setHeader('Content-Type', 'application/json');
    const url = req.url || '';
    if (url.startsWith('/competitions') || url.startsWith('/v4/competitions')) {
      res.end(JSON.stringify({ count: mockComps.length, competitions: mockComps }));
      return;
    }
    if (url.startsWith('/matches') || url.startsWith('/v4/matches')) {
      res.end(JSON.stringify({ resultSet: { count: mockMatches.length }, matches: mockMatches }));
      return;
    }
    res.statusCode = 404;
    res.end(JSON.stringify({ message: 'Not mocked' }));
  });
  await new Promise((resolve) => mockUpstream.listen(0, '127.0.0.1', resolve));
  const mockPort = mockUpstream.address().port;

  const appPort = 3495;
  const dataDir = path.join(ROOT_DIR, `.tmp_world_test_${Date.now()}`);
  fs.mkdirSync(dataDir, { recursive: true });
  const serverProc = spawn('npx', ['tsx', 'server.ts'], {
    cwd: ROOT_DIR,
    env: {
      ...process.env,
      PORT: String(appPort),
      NODE_ENV: 'test',
      DATA_DIR: dataDir,
      FOOTBALL_DATA_API_KEY: fakeKey,
      DRABO_TEST_FOOTBALL_BASE_URL: `http://127.0.0.1:${mockPort}`
    },
    stdio: ['ignore', 'pipe', 'pipe']
  });

  try {
    const base = `http://127.0.0.1:${appPort}`;
    for (let i = 0; i < 60; i++) {
      try {
        const h = await fetch(`${base}/api/health`);
        if (h.ok) break;
      } catch {}
      await new Promise((r) => setTimeout(r, 300));
    }

    const healthJson = await (await fetch(`${base}/api/health`)).json();
    assert.ok((healthJson.routes || []).includes('/api/competitions'), '/api/health doit lister /api/competitions');

    const compRes = await fetch(`${base}/api/competitions`);
    const compRaw = await compRes.text();
    assert.equal(compRes.status, 200, `/api/competitions doit répondre 200 (reçu ${compRes.status}): ${compRaw}`);
    assert.ok(!compRaw.includes(fakeKey), 'Aucune fuite de clé API dans /api/competitions');
    const compJson = JSON.parse(compRaw);
    assert.equal(compJson.totalAccessible, 5, 'Doit découvrir les 5 compétitions réelles');
    assert.equal(compJson.continentCoverage.find((c) => c.continent === 'Afrique')?.competitionsCount, 1);
    assert.equal(compJson.continentCoverage.find((c) => c.continent === 'Océanie')?.accessible, false);
    assert.ok(compJson.unavailableContinents.includes('Océanie'), 'Doit signaler honnêtement Océanie indisponible');
    console.log('PASS 2: GET /api/competitions découvre dynamiquement les compétitions sans fuite de clé ni données fictives');

    const allRes = await (await fetch(`${base}/api/matches/upcoming?days=10`)).json();
    assert.equal(allRes.total, 5, 'Ne doit PAS limiter la liste générale à 3 matchs');
    assert.ok(allRes.continentsBreakdown.some((c) => c.continent === 'Europe' && c.count === 2));
    assert.ok(allRes.countriesBreakdown.some((c) => c.country === 'Brazil' && c.count === 1));

    const afRes = await (await fetch(`${base}/api/matches/upcoming?days=10&continent=Afrique`)).json();
    assert.equal(afRes.total, 1, 'Filtre continent=Afrique doit retourner 1 match réel');
    assert.equal(afRes.matches[0].country, 'Morocco');

    const brRes = await (await fetch(`${base}/api/matches/upcoming?days=10&country=Brazil&competition=BSA`)).json();
    assert.equal(brRes.total, 1, 'Filtre country=Brazil&competition=BSA doit retourner 1 match réel');
    console.log('PASS 3: Filtrage continent/pays/championnat + affichage intégral sans limite 3 validés sur /api/matches/upcoming');

    // 3. Vérifier UI Web & ZIP Android
    const appSrc = fs.readFileSync(path.join(ROOT_DIR, 'src/App.tsx'), 'utf8');
    assert.ok(appSrc.includes('/api/competitions') && appSrc.includes('WORLD_CONTINENTS_UI') && appSrc.includes('selectedContinentFilter'), 'Web UI doit charger /api/competitions et filtrer par continent/pays/championnat');
    const andZip = path.join(ROOT_DIR, 'public/DRABO73-ANDROID-V4.0.4.zip');
    const andList = execFileSync('unzip', ['-Z1', andZip], { encoding: 'utf8' }).trim().split('\n').filter(Boolean);
    assert.equal(andList.length, 68, 'ZIP Android V4.0.4 doit contenir exactement 68 fichiers');
    const pt = execFileSync('unzip', ['-p', andZip, 'app/src/main/java/com/drabo73/vip/pronos/data/model/PronoTicket.kt'], { encoding: 'utf8' });
    const pf = execFileSync('unzip', ['-p', andZip, 'app/src/main/java/com/drabo73/vip/pronos/ui/pronos/PronosFragment.kt'], { encoding: 'utf8' });
    const pr = execFileSync('unzip', ['-p', andZip, 'app/src/main/java/com/drabo73/vip/pronos/data/repository/PronoRepository.kt'], { encoding: 'utf8' });
    assert.ok(pt.includes('val continent: String = ""') && pt.includes('val country: String = ""'), 'PronoTicket.kt doit exposer continent et country');
    assert.ok(pr.includes('fun resolveContinentName('), 'PronoRepository.kt doit classifier les continents');
    assert.ok(pf.includes('buildWorldFilterStrip(') && pf.includes('ticketMatchesGeoFilter('), 'PronosFragment.kt doit afficher les filtres continent/pays/ligue');
    console.log('PASS 4: Web & Android V4.0.4 (68 fichiers) intègrent le filtre mondial complet');

    console.log('\nALL WORLD FOOTBALL EXTENSION TESTS PASSED: 4/4');
  } finally {
    serverProc.kill('SIGKILL');
    mockUpstream.closeAllConnections?.();
    mockUpstream.close();
    fs.rmSync(dataDir, { recursive: true, force: true });
  }
  process.exit(0);
}

run().catch((err) => {
  console.error('WORLD TEST FAILED:', err);
  process.exit(1);
});
