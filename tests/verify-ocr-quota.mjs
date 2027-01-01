import assert from 'node:assert/strict';
import fs from 'node:fs';
import {
  extractMatchFromScreenshot,
  getScreenshotOcrStatus,
  resetScreenshotOcrStateForTests,
} from '../server/screenshotAnalyzer.ts';

// Petite image PNG 1x1 valide en base64 (2 variantes distinctes)
const PNG_DATA_URL_A =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8z8BQDwAEhQGAhKmMIQAAAABJRU5ErkJggg==';
const PNG_DATA_URL_B =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const PNG_DATA_URL_C =
  'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mP8/5+hHgAHggJ/PchI7wAAAABJRU5ErkJggg==';

function okJson(home, away) {
  return {
    output_text: JSON.stringify({
      isFootballMatch: true,
      homeTeam: home,
      awayTeam: away,
      homeTeamAliases: [],
      awayTeamAliases: [],
      competition: 'Premier League',
      competitionCodeHint: 'PL',
      matchDate: '2027-01-02',
      matchTime: '15:00',
      visibleScore: null,
      visibleStatus: 'À venir',
      homeAwayCertainty: 'HIGH',
      extractionConfidencePct: 96,
      visibleNotes: [],
      warnings: [],
    }),
  };
}

async function main() {
  console.log('=== DRABO73 OCR V4 — TESTS QUOTA, CACHE, SECOURS & SAISIE MANUELLE ===');
  const origKey = process.env.GEMINI_API_KEY;

  try {
    // TEST 1 : Clé absente -> refus honnête 503 + statut INDISPONIBLE
    resetScreenshotOcrStateForTests();
    delete process.env.GEMINI_API_KEY;
    const snapMissing = getScreenshotOcrStatus();
    assert.equal(snapMissing.configured, false);
    assert.equal(snapMissing.status, 'INDISPONIBLE');
    const missRes = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_A });
    assert.equal(missRes.ok, false);
    assert.equal(missRes.httpStatus, 503);
    assert.equal(missRes.error, 'GEMINI_API_KEY_MISSING');
    console.log('PASS 1: Clé absente -> HTTP 503 GEMINI_API_KEY_MISSING, zéro donnée inventée.');

    // TEST 2 : thinking_level minimal + Cache SHA-256 (1 seul appel pour 2 requêtes identiques)
    resetScreenshotOcrStateForTests();
    process.env.GEMINI_API_KEY = 'test-key-alpha-12345';
    let calls = 0;
    let lastGenConfig = null;
    const okClient = {
      interactions: {
        create: async (params) => {
          calls++;
          lastGenConfig = params.generation_config;
          assert.equal(params.model, 'gemini-helium');
          return okJson('Arsenal', 'Chelsea');
        },
      },
    };
    const r1 = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_A, clientOverride: okClient });
    assert.equal(r1.ok, true);
    assert.equal(r1.fromCache, false);
    assert.equal(r1.fallbackUsed, false);
    assert.equal(lastGenConfig?.thinking_level, 'minimal');
    const r2 = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_A, clientOverride: okClient });
    assert.equal(r2.ok, true);
    assert.equal(r2.fromCache, true);
    assert.equal(calls, 1, 'Deuxième envoi identique doit utiliser le cache SHA-256 (1 appel API max)');
    console.log('PASS 2: thinking_level=minimal et cache SHA-256 validés (1 appel API pour 2 lectures).');

    // TEST 3 : Coalescence anti-doublon (2 appels concurrents identiques = 1 seul appel Gemini)
    resetScreenshotOcrStateForTests();
    let concurrentCalls = 0;
    const slowClient = {
      interactions: {
        create: async () => {
          concurrentCalls++;
          await new Promise((r) => setTimeout(r, 40));
          return okJson('PSG', 'OM');
        },
      },
    };
    const [c1, c2] = await Promise.all([
      extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_B, clientOverride: slowClient }),
      extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_B, clientOverride: slowClient }),
    ]);
    assert.equal(c1.ok, true);
    assert.equal(c2.ok, true);
    assert.equal(concurrentCalls, 1, '2 appels simultanés sur la même capture doivent être fusionnés (1 seul appel)');
    assert.equal(getScreenshotOcrStatus().stats.coalescedHits, 1);
    console.log('PASS 3: Coalescence des requêtes concurrentes validée (1 appel API pour 2 simultanés).');

    // TEST 4 : 429 sur gemini-helium -> secours automatique sur gemini-3.5-flash-lite
    resetScreenshotOcrStateForTests();
    const modelsTried = [];
    const fallbackClient = {
      interactions: {
        create: async (params) => {
          modelsTried.push(params.model);
          if (params.model === 'gemini-helium') {
            const err = new Error('RESOURCE_EXHAUSTED: rate_limit exceeded per_minute');
            err.status = 429;
            throw err;
          }
          return okJson('Real Madrid', 'Barcelona');
        },
      },
    };
    const fbRes = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_A, clientOverride: fallbackClient });
    assert.equal(fbRes.ok, true);
    assert.equal(fbRes.fallbackUsed, true);
    assert.equal(fbRes.model, 'gemini-3.5-flash-lite');
    assert.deepEqual(modelsTried, ['gemini-helium', 'gemini-3.5-flash-lite']);
    assert.equal(getScreenshotOcrStatus().cooldownActive, false);
    console.log('PASS 4: Secours automatique gemini-helium (429) -> gemini-3.5-flash-lite (200) validé.');

    // TEST 5 : Double 429 -> disjoncteur cooldown actif + Retry-After + blocage même avec forceRefresh
    resetScreenshotOcrStateForTests();
    let quotaHits = 0;
    const quotaClient = {
      interactions: {
        create: async () => {
          quotaHits++;
          const err = new Error('429 RESOURCE_EXHAUSTED: per_minute quota reached. Please retry in 25s');
          err.status = 429;
          throw err;
        },
      },
    };
    const q1 = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_C, clientOverride: quotaClient });
    assert.equal(q1.ok, false);
    assert.equal(q1.httpStatus, 429);
    assert.equal(q1.error, 'GEMINI_QUOTA_EXCEEDED');
    assert.equal(q1.quotaKind, 'RATE_LIMIT_MINUTE');
    assert.equal(q1.retryAfterSeconds, 25);
    assert.equal(q1.fallbackAttempted, true);
    assert.equal(quotaHits, 2);

    const statusDuringCooldown = getScreenshotOcrStatus();
    assert.equal(statusDuringCooldown.status, 'COOLDOWN');
    assert.equal(statusDuringCooldown.cooldownActive, true);
    assert.ok(statusDuringCooldown.retryAfterSeconds > 0 && statusDuringCooldown.retryAfterSeconds <= 25);
    assert.equal('apiKey' in statusDuringCooldown, false);
    assert.ok(!JSON.stringify(statusDuringCooldown).includes('test-key-alpha-12345'), 'Aucune clé ne doit fuiter dans le statut');

    // 3e appel pendant cooldown -> bloqué localement (quotaHits reste à 2)
    const qBlocked = await extractMatchFromScreenshot({
      dataUrl: PNG_DATA_URL_C,
      forceRefresh: true,
      clientOverride: quotaClient,
    });
    assert.equal(qBlocked.ok, false);
    assert.equal(qBlocked.httpStatus, 429);
    assert.equal(quotaHits, 2, 'Le disjoncteur doit bloquer tout appel supplémentaire pendant le cooldown');
    console.log('PASS 5: Double 429 -> disjoncteur cooldown 25s actif, zéro spam API, zéro fuite de clé.');

    // TEST 6 : Rotation de clé réinitialise immédiatement le cooldown
    process.env.GEMINI_API_KEY = 'test-key-beta-67890';
    const afterRotation = getScreenshotOcrStatus();
    assert.equal(afterRotation.cooldownActive, false);
    assert.equal(afterRotation.status, 'DISPONIBLE');
    console.log('PASS 6: Changement de clé serveur réinitialise proprement le cooldown.');

    // TEST 7 : Erreur quota journalier / facturation classifiée correctement
    resetScreenshotOcrStateForTests();
    const dailyClient = {
      interactions: {
        create: async () => {
          const err = new Error('RESOURCE_EXHAUSTED: free_tier quota per_day limit: 0 billing required');
          err.status = 429;
          throw err;
        },
      },
    };
    const dailyRes = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_A, clientOverride: dailyClient });
    assert.equal(dailyRes.ok, false);
    assert.equal(dailyRes.quotaKind, 'QUOTA_DAILY_OR_BILLING');
    assert.ok(dailyRes.retryAfterSeconds >= 180);
    console.log('PASS 7: Classification QUOTA_DAILY_OR_BILLING (cooldown 180s) validée.');

    // TEST 8 : Erreur 401/403 -> GEMINI_KEY_REJECTED sans retry inutile
    resetScreenshotOcrStateForTests();
    let authCalls = 0;
    const authClient = {
      interactions: {
        create: async () => {
          authCalls++;
          const err = new Error('API_KEY_INVALID');
          err.status = 403;
          throw err;
        },
      },
    };
    const authRes = await extractMatchFromScreenshot({ dataUrl: PNG_DATA_URL_A, clientOverride: authClient });
    assert.equal(authRes.ok, false);
    assert.equal(authRes.error, 'GEMINI_KEY_REJECTED');
    assert.equal(authCalls, 1, 'Erreur 403 ne doit pas spammer le modèle de secours');
    console.log('PASS 8: Erreur 401/403 -> GEMINI_KEY_REJECTED (1 seul appel).');

    // TEST 9 : Vérification UI ScreenshotMatchAnalysisPanel.tsx (3 étapes + bouton relance OCR + saisie manuelle)
    const uiSrc = fs.readFileSync('src/components/ScreenshotMatchAnalysisPanel.tsx', 'utf8');
    assert.ok(uiSrc.includes('1. Lecture OCR'), 'Étape 1. Lecture OCR manquante');
    assert.ok(uiSrc.includes('2. Stats Render'), 'Étape 2. Stats Render manquante');
    assert.ok(uiSrc.includes('3. Rapport 10 pts'), 'Étape 3. Rapport 10 pts manquante');
    assert.ok(uiSrc.includes('Relancer la lecture OCR'), 'Bouton Relancer la lecture OCR manquant');
    assert.ok(uiSrc.includes('Saisie manuelle'), 'Saisie manuelle manquante');
    assert.ok(uiSrc.includes('forceRefresh: true'), 'forceRefresh non transmis sur relance OCR');
    assert.ok(uiSrc.includes('INDISPONIBLE'), 'Statut INDISPONIBLE manquant');
    console.log('PASS 9: UI vérifiée (3 étapes, relance OCR, saisie manuelle, INDISPONIBLE).');

    console.log('ALL_OCR_QUOTA_RESILIENCE_TESTS_PASSED');
  } finally {
    resetScreenshotOcrStateForTests();
    if (origKey === undefined) delete process.env.GEMINI_API_KEY;
    else process.env.GEMINI_API_KEY = origKey;
  }
}

main().catch((err) => {
  console.error('OCR_QUOTA_TEST_FAILED:', err);
  process.exit(1);
});
