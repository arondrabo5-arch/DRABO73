import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  DEFAULT_GITHUB_ANDROID_REPO,
  DEFAULT_GITHUB_OWNER,
  DEFAULT_GITHUB_REPO,
  checkRenderLiveStatus,
  fetchGitHubAuthDiagnostics,
  fetchGitHubRepo,
  listSyncableProjectFiles,
  syncProjectToGitHub,
} from '../server/githubSync.ts';

function jsonResponse(body, status = 200, headers = {}) {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

const originalFetch = globalThis.fetch;

try {
  // 1. Détection automatique d'un compte différent du propriétaire @arondrabo5-arch
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/user')) {
      return jsonResponse(
        { id: 999, login: 'autre-compte', name: 'Other', avatar_url: null, html_url: 'https://github.com/autre-compte' },
        200,
        { 'x-oauth-scopes': 'read:user, repo, workflow' },
      );
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  const wrongDiag = await fetchGitHubAuthDiagnostics('tok-test');
  assert.equal(wrongDiag.tokenValid, true);
  assert.equal(wrongDiag.login, 'autre-compte');
  assert.equal(wrongDiag.expectedOwner, DEFAULT_GITHUB_OWNER);
  assert.equal(wrongDiag.accountMatchesOwner, false);
  assert.ok(wrongDiag.ownerMismatchReason?.includes('@autre-compte'));
  assert.ok(wrongDiag.ownerMismatchReason?.includes('@arondrabo5-arch'));

  // 2. Compte propriétaire @arondrabo5-arch validé
  globalThis.fetch = async () =>
    jsonResponse(
      { id: 123, login: 'arondrabo5-arch', name: 'DRABO ARON' },
      200,
      { 'x-oauth-scopes': 'read:user, repo, workflow' },
    );
  const ownerDiag = await fetchGitHubAuthDiagnostics('tok-owner');
  assert.equal(ownerDiag.accountMatchesOwner, true);
  assert.equal(ownerDiag.ownerMismatchReason, null);
  assert.equal(ownerDiag.hasRepoScope, true);
  assert.equal(ownerDiag.hasWorkflowScope, true);

  // 3. Vérification indépendante des permissions d'écriture sur DRABO73 et DRABO73-ANDROID
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`)) {
      return jsonResponse({
        full_name: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`,
        private: false,
        permissions: { admin: true, maintain: true, push: true, triage: true, pull: true },
        default_branch: 'main',
      });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}/commits/main`)) {
      return jsonResponse({ sha: 'aaaa1111bbbb2222cccc3333dddd4444eeee5555', commit: { message: 'head', committer: { date: '2026-12-30T10:00:00Z' } } });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_ANDROID_REPO}`)) {
      return jsonResponse({
        full_name: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_ANDROID_REPO}`,
        private: true,
        permissions: { admin: false, maintain: false, push: false, triage: false, pull: true },
        default_branch: 'main',
      });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_ANDROID_REPO}/commits/main`)) {
      return jsonResponse({ sha: '1111222233334444555566667777888899990000', commit: { message: 'android head' } });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  const primary = await fetchGitHubRepo('tok', DEFAULT_GITHUB_OWNER, DEFAULT_GITHUB_REPO, 'main');
  const android = await fetchGitHubRepo('tok', DEFAULT_GITHUB_OWNER, DEFAULT_GITHUB_ANDROID_REPO, 'main');
  assert.equal(primary.exists, true);
  assert.equal(primary.canPush, true);
  assert.equal(primary.permissions.admin, true);
  assert.equal(android.exists, true);
  assert.equal(android.canPush, false);
  assert.ok(android.accessError?.includes('écriture absente'));

  // 4. Dépôt inaccessible (403/404) retourne exists=false sans planter
  globalThis.fetch = async () => jsonResponse({ message: 'Forbidden' }, 403);
  const denied = await fetchGitHubRepo('tok', DEFAULT_GITHUB_OWNER, DEFAULT_GITHUB_REPO, 'main');
  assert.equal(denied.exists, false);
  assert.equal(denied.canPush, false);
  assert.equal(denied.httpStatus, 403);

  // Dossier temporaire pour tester syncProjectToGitHub sans toucher au dépôt réel
  const tmpRoot = fs.mkdtempSync(path.join(os.tmpdir(), 'drabo73-gh-test-'));
  fs.writeFileSync(path.join(tmpRoot, 'index.txt'), 'hello v2.2', 'utf8');
  fs.writeFileSync(path.join(tmpRoot, '.env'), 'SECRET=should_never_sync', 'utf8');
  const listed = listSyncableProjectFiles(tmpRoot).map((f) => f.relPath);
  assert.deepEqual(listed, ['index.txt']); // .env exclu

  // 5. Refus de sync si lecture seule
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/user')) {
      return jsonResponse({ id: 9, login: 'viewer' }, 200, { 'x-oauth-scopes': 'read:user, repo' });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`)) {
      return jsonResponse({ full_name: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`, permissions: { push: false, pull: true } });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}/commits/main`)) {
      return jsonResponse({ sha: '1111111111111111111111111111111111111111' });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  await assert.rejects(
    () => syncProjectToGitHub('tok-viewer', { repo: DEFAULT_GITHUB_REPO, rootDir: tmpRoot }),
    /Accès écriture refusé/,
  );

  // 6. Refus de sync si scope public_repo sur dépôt privé
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/user')) {
      return jsonResponse({ id: 1, login: 'arondrabo5-arch' }, 200, { 'x-oauth-scopes': 'read:user, public_repo' });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`)) {
      return jsonResponse({ full_name: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`, private: true, permissions: { push: true } });
    }
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}/commits/main`)) {
      return jsonResponse({ sha: '1111111111111111111111111111111111111111' });
    }
    throw new Error(`Unexpected URL: ${u}`);
  };
  await assert.rejects(
    () => syncProjectToGitHub('tok-scope', { repo: DEFAULT_GITHUB_REPO, rootDir: tmpRoot }),
    /Scope OAuth insuffisant/,
  );

  // 7. Commit créé mais NON vérifié (ref main restée sur parentSha) => ok=false, syncStatus=UNVERIFIED
  const parentSha = '1111111111111111111111111111111111111111';
  const newCommitSha = '2222222222222222222222222222222222222222';
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || 'GET').toUpperCase();
    if (u.endsWith('/user')) return jsonResponse({ id: 1, login: 'arondrabo5-arch' }, 200, { 'x-oauth-scopes': 'read:user, repo, workflow' });
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`)) {
      return jsonResponse({ full_name: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`, private: false, permissions: { push: true, admin: true } });
    }
    if (u.includes('/commits/main')) return jsonResponse({ sha: parentSha });
    if (u.endsWith('/git/ref/heads/main') && method === 'GET') {
      return jsonResponse({ object: { sha: parentSha } });
    }
    if (u.endsWith(`/git/commits/${parentSha}`)) return jsonResponse({ tree: { sha: 'base-tree-sha' } });
    if (u.includes('/git/trees/base-tree-sha')) return jsonResponse({ tree: [] });
    if (u.endsWith('/git/blobs') && method === 'POST') return jsonResponse({ sha: 'blob-sha-1' });
    if (u.endsWith('/git/trees') && method === 'POST') return jsonResponse({ sha: 'new-tree-sha' });
    if (u.endsWith('/git/commits') && method === 'POST') return jsonResponse({ sha: newCommitSha });
    if (u.endsWith('/git/refs/heads/main') && method === 'PATCH') return jsonResponse({ object: { sha: newCommitSha } });
    if (u.endsWith(`/commits/${newCommitSha}`)) return jsonResponse({ sha: newCommitSha });
    throw new Error(`Unexpected URL: ${method} ${u}`);
  };
  const unverified = await syncProjectToGitHub('tok-owner', { repo: DEFAULT_GITHUB_REPO, rootDir: tmpRoot });
  assert.equal(unverified.ok, false);
  assert.equal(unverified.syncStatus, 'UNVERIFIED');
  assert.equal(unverified.verifiedOnGitHub, false);
  assert.equal(unverified.commitExistsOnGitHub, true);
  assert.equal(unverified.refMatchesCommit, false);

  // 8. Commit créé ET doublement vérifié sur GitHub => ok=true, syncStatus=VERIFIED
  let refPatched = false;
  globalThis.fetch = async (url, init = {}) => {
    const u = String(url);
    const method = (init.method || 'GET').toUpperCase();
    if (u.endsWith('/user')) return jsonResponse({ id: 1, login: 'arondrabo5-arch' }, 200, { 'x-oauth-scopes': 'read:user, repo, workflow' });
    if (u.endsWith(`/repos/${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`)) {
      return jsonResponse({ full_name: `${DEFAULT_GITHUB_OWNER}/${DEFAULT_GITHUB_REPO}`, private: false, permissions: { push: true, admin: true } });
    }
    if (u.includes('/commits/main')) return jsonResponse({ sha: parentSha });
    if (u.endsWith('/git/ref/heads/main') && method === 'GET') {
      return jsonResponse({ object: { sha: refPatched ? newCommitSha : parentSha } });
    }
    if (u.endsWith(`/git/commits/${parentSha}`)) return jsonResponse({ tree: { sha: 'base-tree-sha' } });
    if (u.includes('/git/trees/base-tree-sha')) return jsonResponse({ tree: [] });
    if (u.endsWith('/git/blobs') && method === 'POST') return jsonResponse({ sha: 'blob-sha-1' });
    if (u.endsWith('/git/trees') && method === 'POST') return jsonResponse({ sha: 'new-tree-sha' });
    if (u.endsWith('/git/commits') && method === 'POST') return jsonResponse({ sha: newCommitSha });
    if (u.endsWith('/git/refs/heads/main') && method === 'PATCH') {
      refPatched = true;
      return jsonResponse({ object: { sha: newCommitSha } });
    }
    if (u.endsWith(`/commits/${newCommitSha}`)) return jsonResponse({ sha: newCommitSha, html_url: `https://github.com/arondrabo5-arch/DRABO73/commit/${newCommitSha}` });
    throw new Error(`Unexpected URL: ${method} ${u}`);
  };
  const verified = await syncProjectToGitHub('tok-owner', { repo: DEFAULT_GITHUB_REPO, rootDir: tmpRoot });
  assert.equal(verified.ok, true);
  assert.equal(verified.syncStatus, 'VERIFIED');
  assert.equal(verified.verifiedOnGitHub, true);
  assert.equal(verified.commitCreated, true);
  assert.equal(verified.commitExistsOnGitHub, true);
  assert.equal(verified.refMatchesCommit, true);
  assert.equal(verified.commitSha, newCommitSha);
  assert.equal(verified.verifiedHeadSha, newCommitSha);

  // 9. Vérification réelle du déploiement Render : V2.1 (404 sources-status) vs V2.2 (200)
  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/api/health')) return jsonResponse({ version: '4.0.7', warmUpState: 'ready', matchesCount: 116 });
    if (u.endsWith('/api/lab/sources-status')) return jsonResponse({ error: 'NOT_FOUND' }, 404);
    throw new Error(`Unexpected URL: ${u}`);
  };
  const renderOld = await checkRenderLiveStatus();
  assert.equal(renderOld.deployState, 'V2_1_OUTDATED');
  assert.equal(renderOld.sourcesStatusAvailable, false);
  assert.equal(renderOld.matchesLoaded, 116);

  globalThis.fetch = async (url) => {
    const u = String(url);
    if (u.endsWith('/api/health')) return jsonResponse({ version: '4.0.7', warmUpState: 'ready', matchesCount: 116 });
    if (u.endsWith('/api/lab/sources-status')) return jsonResponse({ ok: true, theOddsApi: { configured: false } });
    throw new Error(`Unexpected URL: ${u}`);
  };
  const renderNew = await checkRenderLiveStatus();
  assert.equal(renderNew.deployState, 'V2_2_LIVE');
  assert.equal(renderNew.sourcesStatusAvailable, true);

  // 10. Vérifie que le projet local inclut les fichiers V2.2 critiques et aucun .env secret
  const projectFiles = listSyncableProjectFiles(process.cwd()).map((f) => f.relPath);
  assert.ok(projectFiles.includes('services/externalLabSources.ts'));
  assert.ok(projectFiles.includes('services/multiEngineLab.ts'));
  assert.ok(projectFiles.includes('server/githubSync.ts'));
  assert.ok(projectFiles.includes('src/components/GitHubConnectPanel.tsx'));
  assert.ok(!projectFiles.includes('.env'));
  assert.ok(projectFiles.includes('.env.example'));

  fs.rmSync(tmpRoot, { recursive: true, force: true });
  console.log('verify-github-oauth-sync: OK (10/10 vérifications passées)');
} finally {
  globalThis.fetch = originalFetch;
}
