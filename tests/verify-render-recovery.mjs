import assert from 'node:assert/strict';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';

console.log('=== VERIFICATION CORRECTION URGENTE RENDER V4.0.7 ===');

// 1. Package & version checks
const pkg = JSON.parse(fs.readFileSync('package.json', 'utf8'));
assert.equal(pkg.version, '4.0.7');
const srv = fs.readFileSync('server.ts', 'utf8');
assert.ok(srv.includes("version: '4.0.7'"));
assert.ok(srv.includes('renderWarmUpState'));
assert.ok(srv.includes('/DRABO73-ANDROID-V4.0.7.zip'));
assert.ok(srv.includes('/DRABO73-ANDROID-V4.0.6.zip'));

// 2. Web Render Free wake-up, bounded retries, progressive loading & no "0 compétition"
const appSrc = fs.readFileSync('src/App.tsx', 'utf8');
assert.ok(appSrc.includes('wakeUpRenderServer'), 'wakeUpRenderServer present');
assert.ok(appSrc.includes('fetchUpcomingWithWakeUp'), 'fetchUpcomingWithWakeUp present');
assert.ok(appSrc.includes('Vérification des données en cours'), 'honest loading/error message present');
assert.ok(appSrc.includes('Réveil du serveur Render en cours'), 'Render wake-up banner present');
assert.ok(!appSrc.includes('worldCompetitionsCatalog?.totalAccessible ?? homeCompOptions.size} compétitions API'), 'no false 0 compétition fallback');
assert.ok(/fetchWithRetry\([\s\S]*?45000,\s*1200,\s*3,/.test(appSrc), 'bounded 3 retries present');

// 3. Backend stale-while-revalidate on 5xx / network error
const fsSrc = fs.readFileSync('services/footballService.ts', 'utf8');
assert.ok(fsSrc.includes('getStaleCached(cacheKey)') && fsSrc.includes('res.status >= 500'), 'stale cache fallback on 5xx');

// 4. Android V4.0.7 (versionCode 17, com.drabo73.vip.pronos, 69 files, 20s/45s/25s timeouts)
const zip1 = 'public/DRABO73-ANDROID-V4.0.7.zip';
const zip2 = 'DRABO73_LIVRAISON_FINALE/DRABO73-ANDROID-V4.0.7.zip';
const h1 = crypto.createHash('sha256').update(fs.readFileSync(zip1)).digest('hex');
const h2 = crypto.createHash('sha256').update(fs.readFileSync(zip2)).digest('hex');
assert.equal(h1, h2);
const pyOut = execFileSync('python3', [
  '-c',
  `import zipfile
with zipfile.ZipFile("${zip1}") as z:
    names = z.namelist()
    assert len(names) == 69, f"Expected 69 files, got {len(names)}"
    gradle = z.read("app/build.gradle.kts").decode()
    assert 'applicationId = "com.drabo73.vip.pronos"' in gradle
    assert 'versionCode = 17' in gradle
    assert 'versionName = "4.0.7"' in gradle
    rk = [n for n in names if n.endswith("PronoRepository.kt")][0]
    repo = z.read(rk).decode()
    assert "HTTP_CONNECT_TIMEOUT_MS = 20_000" in repo
    assert "HTTP_READ_TIMEOUT_MS = 45_000" in repo
    assert "HTTP_RETRY_DELAY_MS = 1_200L" in repo
    assert "readTimeout = 25_000" in repo
    assert "Vérification des données en cours" in repo
    print("OK")`,
], { encoding: 'utf8' }).trim();
assert.equal(pyOut, 'OK');
console.log(`PASS 1–4: Web, Backend & Android V4.0.7 (versionCode 17, 69 fichiers, SHA-256 ${h1.slice(0, 12)}…) vérifiés.`);

// 5. Live Render verification (HTTP 200, JSON valid, 13 competitions, >3 real matches without cap)
const healthRes = await fetch('https://drabo73-we6c.onrender.com/api/health');
assert.equal(healthRes.status, 200, 'Render /api/health HTTP 200');
const healthJson = await healthRes.json();
assert.equal(healthJson.status, 'OK');
assert.equal(healthJson.ownerLifetimeVip, true);

const compsRes = await fetch('https://drabo73-we6c.onrender.com/api/competitions');
assert.equal(compsRes.status, 200, 'Render /api/competitions HTTP 200');
const compsJson = await compsRes.json();
assert.equal(compsJson.status, 'OK');
assert.equal(compsJson.totalAccessible, 13, '13 authorized football-data.org V4 competitions');

const upRes = await fetch('https://drabo73-we6c.onrender.com/api/matches/upcoming?days=10');
assert.equal(upRes.status, 200, 'Render /api/matches/upcoming?days=10 HTTP 200');
const upJson = await upRes.json();
assert.equal(upJson.status, 'OK');
assert.ok(Array.isArray(upJson.matches) && upJson.matches.length > 3, 'More than 3 real matches returned (no artificial cap)');
console.log(`PASS 5: Render LIVE HTTP 200 — /api/health (${healthJson.version}), /api/competitions (${compsJson.totalAccessible}/13), /api/matches/upcoming?days=10 (${upJson.matches.length} matchs réels).`);

console.log('ALL_RENDER_RECOVERY_TESTS_PASSED');
