import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import net from 'node:net';
import os from 'node:os';
import path from 'node:path';
import { spawn } from 'node:child_process';

const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), 'drabo73-team-intel-'));
const storeFile = path.join(tmpDir, 'manual_store.json');
process.env.TEAM_INTEL_STORE_FILE = storeFile;

let passed = 0;
function ok(name) {
  passed += 1;
  console.log(`PASS [${passed}] ${name}`);
}

async function getFreePort() {
  return new Promise((resolve, reject) => {
    const s = net.createServer();
    s.unref();
    s.on('error', reject);
    s.listen(0, '127.0.0.1', () => {
      const addr = s.address();
      const port = typeof addr === 'object' && addr ? addr.port : 0;
      s.close(() => resolve(port));
    });
  });
}

async function waitForHealth(baseUrl, timeoutMs = 15000) {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const r = await fetch(`${baseUrl}/api/health`);
      if (r.ok) return await r.json();
    } catch {
      // retry
    }
    await new Promise((res) => setTimeout(res, 250));
  }
  throw new Error('Server did not become healthy in time');
}

let serverProc = null;

try {
  // ---------------- 1. UNIT TESTS ----------------
  const svc = await import('../services/teamIntelligenceService.ts');
  svc.resetManualIntelStoreCache();

  // Strict null preservation (never fake 0)
  const emptyProfile = svc.buildTeamIntelProfile({
    teamId: null,
    teamName: 'Club Test Vide',
  });
  assert.equal(emptyProfile.standing.position, null);
  assert.equal(emptyProfile.standing.points, null);
  assert.equal(emptyProfile.standing.sourceKind, 'UNAVAILABLE');
  assert.equal(emptyProfile.offensiveMetrics.avgGoalsFor, null);
  assert.equal(emptyProfile.defensiveMetrics.avgGoalsAgainst, null);
  assert.equal(emptyProfile.regularityScorePct, null);
  assert.equal(emptyProfile.dataAvailability, 'INDISPONIBLE');
  ok('Strict null preservation when no auto or manual data exists');

  // INSUFFICIENT refuses to invent predictions
  const insuffCmp = svc.compareTeamsIntelligence({
    homeTeam: emptyProfile,
    awayTeam: svc.buildTeamIntelProfile({ teamId: null, teamName: 'Adversaire Vide' }),
  });
  assert.equal(insuffCmp.available, false);
  assert.equal(insuffCmp.insufficientData, true);
  assert.equal(insuffCmp.predictions.probabilities1N2, null);
  assert.equal(insuffCmp.engineIntegration.dataMix, 'INSUFFICIENT');
  ok('Refuses to invent predictions when offensive/defensive averages are missing');

  // Validation rejects empty manual record
  const badSave = svc.saveManualTeamOverride({ teamName: 'Test Empty' }, 'ADMIN ARON73');
  assert.equal(badSave.ok, false);
  ok('Rejects empty manual team override');

  // Save valid manual overrides for home & away + H2H
  const savedHome = svc.saveManualTeamOverride(
    {
      teamName: 'RC Bobo',
      competitionCode: 'BF1',
      standing: { position: 2, points: 34, playedGames: 16, won: 10, draw: 4, lost: 2, goalsFor: 26, goalsAgainst: 11, goalDifference: 15 },
      recentMatches: [
        { dateUtc: '2026-12-20T16:00:00Z', opponentName: 'Club A', venue: 'HOME', teamGoals: 2, opponentGoals: 0 },
        { dateUtc: '2026-12-13T16:00:00Z', opponentName: 'Club B', venue: 'AWAY', teamGoals: 1, opponentGoals: 1 },
        { dateUtc: '2026-12-06T16:00:00Z', opponentName: 'Club C', venue: 'HOME', teamGoals: 3, opponentGoals: 1 },
        { dateUtc: '2026-11-29T16:00:00Z', opponentName: 'Club D', venue: 'AWAY', teamGoals: 2, opponentGoals: 1 },
        { dateUtc: '2026-11-22T16:00:00Z', opponentName: 'Club E', venue: 'HOME', teamGoals: 1, opponentGoals: 0 },
      ],
      sourceReference: 'Feuille officielle FBF',
    },
    'ADMIN ARON73',
  );
  assert.equal(savedHome.ok, true);

  const savedAway = svc.saveManualTeamOverride(
    {
      teamName: 'AS Ouaga',
      competitionCode: 'BF1',
      standing: { position: 7, points: 22, playedGames: 16, won: 6, draw: 4, lost: 6, goalsFor: 18, goalsAgainst: 20, goalDifference: -2 },
      recentMatches: [
        { dateUtc: '2026-12-20T16:00:00Z', opponentName: 'Club F', venue: 'AWAY', teamGoals: 0, opponentGoals: 2 },
        { dateUtc: '2026-12-13T16:00:00Z', opponentName: 'Club G', venue: 'HOME', teamGoals: 2, opponentGoals: 1 },
        { dateUtc: '2026-12-06T16:00:00Z', opponentName: 'Club H', venue: 'AWAY', teamGoals: 1, opponentGoals: 2 },
        { dateUtc: '2026-11-29T16:00:00Z', opponentName: 'Club I', venue: 'HOME', teamGoals: 1, opponentGoals: 1 },
        { dateUtc: '2026-11-22T16:00:00Z', opponentName: 'Club J', venue: 'AWAY', teamGoals: 0, opponentGoals: 1 },
      ],
      sourceReference: 'Feuille officielle FBF',
    },
    'ADMIN ARON73',
  );
  assert.equal(savedAway.ok, true);

  const savedH2H = svc.saveManualH2HOverride(
    {
      teamAName: 'RC Bobo',
      teamBName: 'AS Ouaga',
      matches: [
        { dateUtc: '2026-08-15T16:00:00Z', competition: 'Ligue 1 BF', homeTeamName: 'RC Bobo', awayTeamName: 'AS Ouaga', homeGoals: 2, awayGoals: 1 },
        { dateUtc: '2026-03-10T16:00:00Z', competition: 'Ligue 1 BF', homeTeamName: 'AS Ouaga', awayTeamName: 'RC Bobo', homeGoals: 1, awayGoals: 1 },
      ],
      sourceReference: 'Archives officielles',
    },
    'ADMIN ARON73',
  );
  assert.equal(savedH2H.ok, true);
  ok('Persists valid manual team & H2H overrides to disk');

  // Auto + manual H2H dedup & Dixon-Coles math check
  const homeP = svc.buildTeamIntelProfile({ teamName: 'RC Bobo' });
  const awayP = svc.buildTeamIntelProfile({ teamName: 'AS Ouaga' });
  assert.equal(homeP.dataAvailability, 'COMPLET');
  assert.equal(homeP.standing.sourceKind, 'MANUAL');
  assert.equal(homeP.hasAutoData, false);
  assert.equal(homeP.hasManualData, true);

  const dupAutoH2H = [
    { id: 901, status: 'FINISHED', utcDate: '2026-08-15T16:00:00Z', homeTeam: { name: 'RC Bobo' }, awayTeam: { name: 'AS Ouaga' }, score: { fullTime: { home: 2, away: 1 } } },
    { id: 902, status: 'FINISHED', utcDate: '2025-10-01T16:00:00Z', homeTeam: { name: 'RC Bobo' }, awayTeam: { name: 'AS Ouaga' }, score: { fullTime: { home: 1, away: 0 } } },
  ];
  const cmp = svc.compareTeamsIntelligence({
    homeTeam: homeP,
    awayTeam: awayP,
    autoH2HMatches: dupAutoH2H,
  });
  assert.equal(cmp.available, true);
  // 2 manual + 2 auto with 1 duplicate => 3 unique H2H
  assert.equal(cmp.h2h.totalMatches, 3);
  assert.equal(cmp.engineIntegration.dataMix, 'AUTO_PLUS_MANUAL');
  const sum1N2 = Number((cmp.predictions.probabilities1N2.homeWinPct + cmp.predictions.probabilities1N2.drawPct + cmp.predictions.probabilities1N2.awayWinPct).toFixed(1));
  assert.equal(sum1N2, 100.0);
  assert.equal(cmp.predictions.overUnderLines.length, 6);
  for (const ou of cmp.predictions.overUnderLines) {
    assert.equal(Number((ou.overPct + ou.underPct).toFixed(1)), 100.0);
  }
  assert.equal(Number((cmp.predictions.btts.yesPct + cmp.predictions.btts.noPct).toFixed(1)), 100.0);
  assert.equal(cmp.predictions.exactScores.length, 5);
  for (let i = 1; i < cmp.predictions.exactScores.length; i += 1) {
    assert.ok(cmp.predictions.exactScores[i - 1].probabilityPct >= cmp.predictions.exactScores[i].probabilityPct);
  }
  ok('H2H dedup, Dixon-Coles 1/N/2=100%, O/U 0.5-5.5=100%, BTTS=100%, Top 5 sorted');

  // Cleanup unit records before HTTP test
  assert.equal(svc.deleteManualTeamOverride(savedHome.record.key), true);
  assert.equal(svc.deleteManualTeamOverride(savedAway.record.key), true);
  assert.equal(svc.deleteManualH2HOverride(savedH2H.record.pairKey), true);
  ok('Deletes manual team and H2H records cleanly');

  // ---------------- 2. LIVE HTTP INTEGRATION TESTS ----------------
  const port = await getFreePort();
  const baseUrl = `http://127.0.0.1:${port}`;
  const randomOwnerCode = `TEST_${crypto.randomBytes(12).toString('hex')}`;
  const httpStoreFile = path.join(tmpDir, 'http_manual_store.json');

  serverProc = spawn('npx', ['tsx', 'server.ts'], {
    cwd: process.cwd(),
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'production',
      OWNER_ACCESS_CODE: randomOwnerCode,
      FOOTBALL_DATA_API_KEY: '',
      TEAM_INTEL_STORE_FILE: httpStoreFile,
    },
    stdio: 'pipe',
  });

  const health = await waitForHealth(baseUrl, 20000);
  assert.ok(Array.isArray(health.routes));
  assert.ok(health.routes.includes('/api/team-intel/compare'));
  assert.ok(health.routes.includes('/api/team-intel/manual'));
  assert.ok(health.routes.includes('/api/team-intel/team/:teamId'));
  ok('GET /api/health advertises /api/team-intel/* routes');

  // Auth protection without owner token
  const unauthTeam = await fetch(`${baseUrl}/api/team-intel/manual`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamName: 'Fake', notes: 'Should fail' }),
  });
  assert.ok(unauthTeam.status === 401 || unauthTeam.status === 403);

  const unauthH2H = await fetch(`${baseUrl}/api/team-intel/manual/h2h`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ teamAName: 'A', teamBName: 'B', matches: [{ homeGoals: 1, awayGoals: 0 }] }),
  });
  assert.ok(unauthH2H.status === 401 || unauthH2H.status === 403);

  const unauthDel = await fetch(`${baseUrl}/api/team-intel/manual/name_test`, { method: 'DELETE' });
  assert.ok(unauthDel.status === 401 || unauthDel.status === 403);

  const unauthDelH2H = await fetch(`${baseUrl}/api/team-intel/manual/h2h/a__vs__b`, { method: 'DELETE' });
  assert.ok(unauthDelH2H.status === 401 || unauthDelH2H.status === 403);
  ok('Write/delete /api/team-intel/manual* routes reject unauthenticated requests (401/403)');

  // Obtain owner Bearer token
  const loginResp = await fetch(`${baseUrl}/api/owner/access`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ accessCode: randomOwnerCode, identifier: 'ARON73' }),
  });
  const loginData = await loginResp.json();
  const ownerToken = loginData?.ownerToken || loginData?.token;
  assert.equal(loginResp.status, 200);
  assert.ok(typeof ownerToken === 'string' && ownerToken.length > 10);
  ok('Admin owner Bearer token issued for authenticated test session');

  const authHeaders = {
    'Content-Type': 'application/json',
    Authorization: `Bearer ${ownerToken}`,
  };

  // Create manual home, away & H2H via HTTP
  const postHome = await fetch(`${baseUrl}/api/team-intel/manual`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      teamName: 'FC Test Home',
      competitionCode: 'PL',
      manualStats: { avgGoalsFor: 1.9, avgGoalsAgainst: 0.9 },
      recentMatches: [
        { opponentName: 'Opp 1', venue: 'HOME', teamGoals: 2, opponentGoals: 0 },
        { opponentName: 'Opp 2', venue: 'AWAY', teamGoals: 2, opponentGoals: 1 },
        { opponentName: 'Opp 3', venue: 'HOME', teamGoals: 1, opponentGoals: 1 },
      ],
    }),
  });
  const homeBody = await postHome.json();
  assert.equal(postHome.status, 200);
  assert.equal(homeBody.success, true);

  const postAway = await fetch(`${baseUrl}/api/team-intel/manual`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      teamName: 'FC Test Away',
      competitionCode: 'PL',
      manualStats: { avgGoalsFor: 1.1, avgGoalsAgainst: 1.6 },
      recentMatches: [
        { opponentName: 'Opp 4', venue: 'AWAY', teamGoals: 1, opponentGoals: 2 },
        { opponentName: 'Opp 5', venue: 'HOME', teamGoals: 1, opponentGoals: 1 },
        { opponentName: 'Opp 6', venue: 'AWAY', teamGoals: 0, opponentGoals: 2 },
      ],
    }),
  });
  const awayBody = await postAway.json();
  assert.equal(postAway.status, 200);
  assert.equal(awayBody.success, true);

  const postH2H = await fetch(`${baseUrl}/api/team-intel/manual/h2h`, {
    method: 'POST',
    headers: authHeaders,
    body: JSON.stringify({
      teamAName: 'FC Test Home',
      teamBName: 'FC Test Away',
      matches: [
        { dateUtc: '2026-09-01T15:00:00Z', homeTeamName: 'FC Test Home', awayTeamName: 'FC Test Away', homeGoals: 2, awayGoals: 1 },
      ],
    }),
  });
  const h2hBody = await postH2H.json();
  assert.equal(postH2H.status, 200);
  assert.equal(h2hBody.success, true);

  // Compare via HTTP
  const cmpResp = await fetch(`${baseUrl}/api/team-intel/compare?homeName=FC%20Test%20Home&awayName=FC%20Test%20Away&competition=PL`);
  const cmpJson = await cmpResp.json();
  assert.equal(cmpResp.status, 200);
  assert.equal(cmpJson.success, true);
  assert.equal(cmpJson.comparison.engineIntegration.dataMix, 'MANUAL_ONLY');
  assert.equal(cmpJson.comparison.h2h.totalMatches, 1);
  const p1n2 = cmpJson.comparison.predictions.probabilities1N2;
  assert.equal(Number((p1n2.homeWinPct + p1n2.drawPct + p1n2.awayWinPct).toFixed(1)), 100.0);
  const serialized = JSON.stringify(cmpJson);
  assert.ok(!serialized.includes(randomOwnerCode));
  assert.ok(!serialized.includes(ownerToken));
  ok('GET /api/team-intel/compare computes MANUAL_ONLY comparison with zero secret leaks');

  // Cleanup via HTTP DELETE
  const delH = await fetch(`${baseUrl}/api/team-intel/manual/${encodeURIComponent(homeBody.record.key)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const delA = await fetch(`${baseUrl}/api/team-intel/manual/${encodeURIComponent(awayBody.record.key)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  const delH2H = await fetch(`${baseUrl}/api/team-intel/manual/h2h/${encodeURIComponent(h2hBody.record.pairKey)}`, {
    method: 'DELETE',
    headers: { Authorization: `Bearer ${ownerToken}` },
  });
  assert.equal(delH.status, 200);
  assert.equal(delA.status, 200);
  assert.equal(delH2H.status, 200);
  ok('Authenticated DELETE removes manual team & H2H records cleanly');

  console.log(`\nALL TEAM INTEL CHECKS PASSED: ${passed}/${passed}`);
} finally {
  if (serverProc && serverProc.pid) {
    try {
      serverProc.kill('SIGKILL');
    } catch {
      // ignore
    }
  }
  try {
    fs.rmSync(tmpDir, { recursive: true, force: true });
  } catch {
    // ignore cleanup errors
  }
  process.exit(passed === 11 ? 0 : 1);
}
