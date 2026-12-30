import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { GitHubUserProfile } from './oauthHelpers.ts';
import { ANDROID_FILES } from '../src/androidFilesData.ts';

export const DEFAULT_GITHUB_OWNER = 'arondrabo5-arch';
export const DEFAULT_GITHUB_REPO = 'DRABO73';
export const DEFAULT_GITHUB_ANDROID_REPO = 'DRABO73-ANDROID';
export const DEFAULT_GITHUB_BRANCH = 'main';
export const ALLOWED_SYNC_REPOS = new Set<string>([
  DEFAULT_GITHUB_REPO,
  DEFAULT_GITHUB_ANDROID_REPO,
]);

const GITHUB_API_BASE = 'https://api.github.com';
const SAFE_SLUG_RE = /^[A-Za-z0-9._-]+$/;
const MAX_FILE_BYTES = 2 * 1024 * 1024; // 2 Mo par fichier
const MAX_SYNC_FILES = 250;

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  'coverage',
  'data',
  'DRABO73_LIVRAISON_FINALE',
  '.aistudio',
]);

const IGNORED_FILE_EXTS = ['.log', '.tmp', '.apk'];

export interface GitHubRepoInfo {
  fullName: string;
  owner: string;
  repo: string;
  branch: string;
  private: boolean;
  htmlUrl: string;
  defaultBranch: string;
  canPush: boolean;
  exists: boolean;
  headSha: string | null;
  headDate: string | null;
  headMessage: string | null;
  headUrl: string | null;
}

export interface GitHubSyncResult {
  ok: boolean;
  verified: boolean;
  noChanges: boolean;
  repo: string;
  branch: string;
  parentSha: string;
  commitSha: string;
  commitUrl: string;
  filesUploaded: number;
  filesScanned: number;
  commitMessage: string;
}

function validateSlug(value: string, label: string): string {
  const clean = value.trim();
  if (!clean || !SAFE_SLUG_RE.test(clean) || clean === '.' || clean === '..') {
    throw new Error(`${label} invalide.`);
  }
  return clean;
}

export interface GitHubAuthDiagnostics {
  login: string | null;
  accountMatchesOwner: boolean;
  scopes: string[];
  hasRepoScope: boolean;
  hasWorkflowScope: boolean;
}

async function githubRequest<T>(
  token: string,
  apiPath: string,
  init: RequestInit = {},
): Promise<{ status: number; ok: boolean; data: T; headers: Headers }> {
  if (!apiPath.startsWith('/')) {
    throw new Error('Chemin API GitHub invalide.');
  }
  const resp = await fetch(`${GITHUB_API_BASE}${apiPath}`, {
    ...init,
    headers: {
      Accept: 'application/vnd.github+json',
      Authorization: `Bearer ${token}`,
      'User-Agent': 'DRABO73-VIP-PRONOS-V4',
      'X-GitHub-Api-Version': '2022-11-28',
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
      ...(init.headers || {}),
    },
  });
  const text = await resp.text();
  let parsed: unknown = null;
  try {
    parsed = text ? JSON.parse(text) : null;
  } catch {
    parsed = { message: text.slice(0, 200) };
  }
  return { status: resp.status, ok: resp.ok, data: parsed as T, headers: resp.headers };
}

export async function fetchGitHubAuthDiagnostics(token: string): Promise<GitHubAuthDiagnostics> {
  const res = await githubRequest<{ login?: string }>(token, '/user');
  const rawScopes = res.headers.get('x-oauth-scopes') || '';
  const scopes = rawScopes
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  const login = res.ok && res.data?.login ? res.data.login : null;
  return {
    login,
    accountMatchesOwner: Boolean(login && login.toLowerCase() === DEFAULT_GITHUB_OWNER.toLowerCase()),
    scopes,
    hasRepoScope: scopes.includes('repo') || scopes.includes('public_repo'),
    hasWorkflowScope: scopes.includes('workflow'),
  };
}

export async function fetchGitHubUser(token: string): Promise<GitHubUserProfile> {
  const res = await githubRequest<{
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
    html_url?: string | null;
    message?: string;
  }>(token, '/user');
  if (!res.ok || !res.data?.login) {
    throw new Error(res.data?.message || `Impossible de récupérer le profil GitHub (HTTP ${res.status}).`);
  }
  return {
    login: res.data.login,
    name: res.data.name ?? null,
    avatarUrl: res.data.avatar_url ?? null,
    htmlUrl: res.data.html_url ?? null,
  };
}

export async function fetchGitHubRepo(
  token: string,
  ownerInput = DEFAULT_GITHUB_OWNER,
  repoInput = DEFAULT_GITHUB_REPO,
  branchInput = DEFAULT_GITHUB_BRANCH,
): Promise<GitHubRepoInfo> {
  const owner = validateSlug(ownerInput, 'Propriétaire GitHub');
  const repo = validateSlug(repoInput, 'Nom du dépôt');
  const branch = validateSlug(branchInput, 'Branche GitHub');

  const repoRes = await githubRequest<{
    full_name?: string;
    private?: boolean;
    html_url?: string;
    default_branch?: string;
    permissions?: { push?: boolean; admin?: boolean };
    message?: string;
  }>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`);

  if (repoRes.status === 404) {
    return {
      fullName: `${owner}/${repo}`,
      owner,
      repo,
      branch,
      private: false,
      htmlUrl: `https://github.com/${owner}/${repo}`,
      defaultBranch: branch,
      canPush: false,
      exists: false,
      headSha: null,
      headDate: null,
      headMessage: null,
      headUrl: null,
    };
  }
  if (!repoRes.ok) {
    throw new Error(repoRes.data?.message || `Erreur lecture dépôt GitHub (HTTP ${repoRes.status}).`);
  }

  let headSha: string | null = null;
  let headDate: string | null = null;
  let headMessage: string | null = null;
  let headUrl: string | null = null;

  const commitRes = await githubRequest<{
    sha?: string;
    html_url?: string;
    commit?: { message?: string; committer?: { date?: string } };
  }>(token, `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`);

  if (commitRes.ok && commitRes.data?.sha) {
    headSha = commitRes.data.sha;
    headDate = commitRes.data.commit?.committer?.date ?? null;
    headMessage = commitRes.data.commit?.message?.split(/\r?\n/)[0] ?? null;
    headUrl = commitRes.data.html_url ?? null;
  }

  return {
    fullName: repoRes.data.full_name || `${owner}/${repo}`,
    owner,
    repo,
    branch,
    private: Boolean(repoRes.data.private),
    htmlUrl: repoRes.data.html_url || `https://github.com/${owner}/${repo}`,
    defaultBranch: repoRes.data.default_branch || branch,
    canPush: Boolean(repoRes.data.permissions?.push || repoRes.data.permissions?.admin),
    exists: true,
    headSha,
    headDate,
    headMessage,
    headUrl,
  };
}

function shouldSkipFile(relPosix: string): boolean {
  const base = path.posix.basename(relPosix);
  if (base === '.DS_Store' || base === '.gitcredentials') return true;
  if (base.startsWith('.env') && base !== '.env.example') return true;
  const lower = base.toLowerCase();
  if (IGNORED_FILE_EXTS.some((ext) => lower.endsWith(ext))) return true;
  return false;
}

function computeGitBlobSha(buf: Buffer): string {
  const header = Buffer.from(`blob ${buf.length}\0`, 'utf8');
  return crypto.createHash('sha1').update(header).update(buf).digest('hex');
}

export function listSyncableProjectFiles(rootDir: string): Array<{ relPath: string; absPath: string }> {
  const resolvedRoot = path.resolve(rootDir);
  const results: Array<{ relPath: string; absPath: string }> = [];

  const walk = (dir: string) => {
    const entries = fs.readdirSync(dir, { withFileTypes: true });
    for (const entry of entries) {
      if (results.length >= MAX_SYNC_FILES) return;
      const abs = path.resolve(dir, entry.name);
      if (!abs.startsWith(resolvedRoot + path.sep)) continue;
      if (entry.isSymbolicLink()) continue;
      if (entry.isDirectory()) {
        if (IGNORED_DIRS.has(entry.name)) continue;
        walk(abs);
        continue;
      }
      if (!entry.isFile()) continue;
      const relPosix = path.relative(resolvedRoot, abs).split(path.sep).join('/');
      if (shouldSkipFile(relPosix)) continue;
      const stat = fs.statSync(abs);
      if (stat.size > MAX_FILE_BYTES) continue;
      results.push({ relPath: relPosix, absPath: abs });
    }
  };

  walk(resolvedRoot);
  return results.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

function listAndroidSyncEntries(rootDir: string): Array<{ relPath: string; buffer: Buffer }> {
  const resolvedRoot = path.resolve(rootDir);
  const entries: Array<{ relPath: string; buffer: Buffer }> = [];
  const seen = new Set<string>();

  // 1. Publie directement les 69 fichiers Android V4.0.4 (versionCode 14 : groupe WhatsApp, analyse auto, cache disque, gzip/keep-alive, SafeJson, Coil SVG)
  for (const [key, item] of Object.entries(ANDROID_FILES)) {
    const relPath = String(item?.path || key).replace(/^\/+/, '');
    if (!relPath || seen.has(relPath)) continue;
    seen.add(relPath);
    entries.push({
      relPath,
      buffer: Buffer.from(String(item?.content ?? ''), 'utf8'),
    });
  }

  // 2. Garantit le workflow public/android-apk.yml le plus récent
  const workflowAbs = path.resolve(resolvedRoot, 'public/android-apk.yml');
  if (workflowAbs.startsWith(resolvedRoot + path.sep) && fs.existsSync(workflowAbs) && fs.statSync(workflowAbs).isFile()) {
    const existingIdx = entries.findIndex((e) => e.relPath === '.github/workflows/android-apk.yml');
    const wfBuf = fs.readFileSync(workflowAbs);
    if (existingIdx >= 0) entries[existingIdx] = { relPath: '.github/workflows/android-apk.yml', buffer: wfBuf };
    else entries.push({ relPath: '.github/workflows/android-apk.yml', buffer: wfBuf });
  }

  // 3. Archive ZIP v4.0.7 (versionCode 17) en complément (avec fallback v4.0.6 / v4.0.5 / v4.0.4 / v4.0.3 / v4.0.2 / v4.0.1 / v4.0.0)
  const zipV407 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.7.zip');
  const zipV406 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.6.zip');
  const zipV405 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.5.zip');
  const zipV404 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.4.zip');
  const zipV403 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.3.zip');
  const zipV402 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.2.zip');
  const zipV401 = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.1.zip');
  const zipLegacy = path.resolve(resolvedRoot, 'public/DRABO73-ANDROID-V4.0.0-REPARE.zip');
  if (zipV407.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV407) && fs.statSync(zipV407).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.7.zip', buffer: fs.readFileSync(zipV407) });
  } else if (zipV406.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV406) && fs.statSync(zipV406).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.6.zip', buffer: fs.readFileSync(zipV406) });
  } else if (zipV405.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV405) && fs.statSync(zipV405).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.5.zip', buffer: fs.readFileSync(zipV405) });
  } else if (zipV404.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV404) && fs.statSync(zipV404).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.4.zip', buffer: fs.readFileSync(zipV404) });
  } else if (zipV403.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV403) && fs.statSync(zipV403).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.3.zip', buffer: fs.readFileSync(zipV403) });
  } else if (zipV402.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV402) && fs.statSync(zipV402).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.2.zip', buffer: fs.readFileSync(zipV402) });
  } else if (zipV401.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipV401) && fs.statSync(zipV401).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.1.zip', buffer: fs.readFileSync(zipV401) });
  } else if (zipLegacy.startsWith(resolvedRoot + path.sep) && fs.existsSync(zipLegacy) && fs.statSync(zipLegacy).isFile()) {
    entries.push({ relPath: 'DRABO73-ANDROID-V4.0.0-REPARE.zip', buffer: fs.readFileSync(zipLegacy) });
  }

  return entries.sort((a, b) => a.relPath.localeCompare(b.relPath));
}

export async function syncProjectToGitHub(
  token: string,
  options: {
    owner?: string;
    repo?: string;
    branch?: string;
    commitMessage?: string;
    mode?: 'server-web' | 'android';
    rootDir: string;
  },
): Promise<GitHubSyncResult> {
  const owner = validateSlug(options.owner || DEFAULT_GITHUB_OWNER, 'Propriétaire GitHub');
  const repo = validateSlug(options.repo || DEFAULT_GITHUB_REPO, 'Nom du dépôt');
  if (!ALLOWED_SYNC_REPOS.has(repo)) {
    throw new Error(`Dépôt non autorisé (${owner}/${repo}). Dépôts autorisés : DRABO73, DRABO73-ANDROID.`);
  }
  const branch = validateSlug(options.branch || DEFAULT_GITHUB_BRANCH, 'Branche GitHub');
  const syncMode = options.mode || (repo === DEFAULT_GITHUB_ANDROID_REPO ? 'android' : 'server-web');
  const defaultMsg =
    syncMode === 'android'
      ? 'DRABO73-ANDROID V4.0.7 — Réveil Render Free, délais adaptés, Handicap & 1H, versionCode 17'
      : 'DRABO73 V4.0.7 — Réveil Render Free, préchauffage cache, délais progressifs, Handicap & 13 compétitions';
  const commitMessage = (options.commitMessage || defaultMsg).trim().slice(0, 200);

  // 1. Vérifie que le dépôt EXISTE et que l'utilisateur a les droits d'écriture (ne crée JAMAIS de nouveau dépôt)
  const repoInfo = await fetchGitHubRepo(token, owner, repo, branch);
  if (!repoInfo.exists) {
    throw new Error(`Dépôt ${owner}/${repo} introuvable ou inaccessible. Aucun nouveau dépôt n’a été créé.`);
  }
  if (!repoInfo.canPush) {
    throw new Error(`Le compte connecté n’a pas l’autorisation d’écrire sur ${owner}/${repo}. Vérifiez les permissions OAuth.`);
  }

  const basePath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  // 2. Récupère le dernier commit de la branche main pour préserver tout l'historique
  const refRes = await githubRequest<{ object?: { sha?: string }; message?: string }>(
    token,
    `${basePath}/git/ref/heads/${encodeURIComponent(branch)}`,
  );
  if (!refRes.ok || !refRes.data?.object?.sha) {
    throw new Error(refRes.data?.message || `Impossible de lire la référence refs/heads/${branch}.`);
  }
  const parentSha = refRes.data.object.sha;

  const baseCommitRes = await githubRequest<{ tree?: { sha?: string }; message?: string }>(
    token,
    `${basePath}/git/commits/${encodeURIComponent(parentSha)}`,
  );
  if (!baseCommitRes.ok || !baseCommitRes.data?.tree?.sha) {
    throw new Error(baseCommitRes.data?.message || 'Impossible de lire l’arbre du commit actuel.');
  }
  const baseTreeSha = baseCommitRes.data.tree.sha;

  // 3. Compare les SHA-1 locaux avec l'arbre distant pour n'envoyer que les fichiers réellement modifiés/nouveaux
  const remoteTreeRes = await githubRequest<{
    tree?: Array<{ path?: string; type?: string; sha?: string }>;
    truncated?: boolean;
  }>(token, `${basePath}/git/trees/${encodeURIComponent(baseTreeSha)}?recursive=1`);

  const remoteBlobMap = new Map<string, string>();
  if (remoteTreeRes.ok && Array.isArray(remoteTreeRes.data?.tree)) {
    for (const item of remoteTreeRes.data.tree) {
      if (item.type === 'blob' && item.path && item.sha) {
        remoteBlobMap.set(item.path, item.sha);
      }
    }
  }

  const localEntries =
    syncMode === 'android'
      ? listAndroidSyncEntries(options.rootDir)
      : listSyncableProjectFiles(options.rootDir).map((file) => ({
          relPath: file.relPath,
          buffer: fs.readFileSync(file.absPath),
        }));
  if (localEntries.length === 0) {
    throw new Error('Aucun fichier valide trouvé à synchroniser.');
  }
  const changedFiles: Array<{ relPath: string; buffer: Buffer }> = [];

  for (const entry of localEntries) {
    const localSha = computeGitBlobSha(entry.buffer);
    if (remoteBlobMap.get(entry.relPath) !== localSha) {
      changedFiles.push({ relPath: entry.relPath, buffer: entry.buffer });
    }
  }

  if (changedFiles.length === 0) {
    return {
      ok: true,
      verified: true,
      noChanges: true,
      repo: `${owner}/${repo}`,
      branch,
      parentSha,
      commitSha: parentSha,
      commitUrl: `https://github.com/${owner}/${repo}/commit/${parentSha}`,
      filesUploaded: 0,
      filesScanned: localEntries.length,
      commitMessage: 'Aucun fichier modifié : le dépôt GitHub est déjà à jour.',
    };
  }

  // 4. Création des blobs sur GitHub (par lots de 4 pour ménager l'API)
  const treeEntries: Array<{ path: string; mode: '100644'; type: 'blob'; sha: string }> = [];
  for (let i = 0; i < changedFiles.length; i += 4) {
    const batch = changedFiles.slice(i, i + 4);
    const uploaded = await Promise.all(
      batch.map(async (f) => {
        const blobRes = await githubRequest<{ sha?: string; message?: string }>(
          token,
          `${basePath}/git/blobs`,
          {
            method: 'POST',
            body: JSON.stringify({
              content: f.buffer.toString('base64'),
              encoding: 'base64',
            }),
          },
        );
        if (!blobRes.ok || !blobRes.data?.sha) {
          throw new Error(blobRes.data?.message || `Échec d’envoi du fichier ${f.relPath} (HTTP ${blobRes.status}).`);
        }
        return {
          path: f.relPath,
          mode: '100644' as const,
          type: 'blob' as const,
          sha: blobRes.data.sha,
        };
      }),
    );
    treeEntries.push(...uploaded);
  }

  // 5. Création du tree basé sur baseTreeSha (aucune suppression des fichiers existants non listés)
  const newTreeRes = await githubRequest<{ sha?: string; message?: string }>(
    token,
    `${basePath}/git/trees`,
    {
      method: 'POST',
      body: JSON.stringify({
        base_tree: baseTreeSha,
        tree: treeEntries,
      }),
    },
  );
  if (!newTreeRes.ok || !newTreeRes.data?.sha) {
    throw new Error(newTreeRes.data?.message || `Échec création de l’arbre GitHub (HTTP ${newTreeRes.status}).`);
  }

  // 6. Création du commit conservant l'historique (parents: [parentSha])
  const newCommitRes = await githubRequest<{ sha?: string; html_url?: string; message?: string }>(
    token,
    `${basePath}/git/commits`,
    {
      method: 'POST',
      body: JSON.stringify({
        message: commitMessage,
        tree: newTreeRes.data.sha,
        parents: [parentSha],
      }),
    },
  );
  if (!newCommitRes.ok || !newCommitRes.data?.sha) {
    throw new Error(newCommitRes.data?.message || `Échec création du commit GitHub (HTTP ${newCommitRes.status}).`);
  }
  const commitSha = newCommitRes.data.sha;

  // 7. Mise à jour fast-forward de la branche main (force: false)
  const patchRefRes = await githubRequest<{ object?: { sha?: string }; message?: string }>(
    token,
    `${basePath}/git/refs/heads/${encodeURIComponent(branch)}`,
    {
      method: 'PATCH',
      body: JSON.stringify({
        sha: commitSha,
        force: false,
      }),
    },
  );
  if (!patchRefRes.ok) {
    throw new Error(patchRefRes.data?.message || `Échec mise à jour de la branche ${branch} (HTTP ${patchRefRes.status}).`);
  }

  // 8. Vérification réelle en ligne du nouveau HEAD sur GitHub
  const verifyRes = await githubRequest<{ sha?: string; html_url?: string }>(
    token,
    `${basePath}/commits/${encodeURIComponent(branch)}`,
  );
  const verified = Boolean(verifyRes.ok && verifyRes.data?.sha === commitSha);

  return {
    ok: true,
    verified,
    noChanges: false,
    repo: `${owner}/${repo}`,
    branch,
    parentSha,
    commitSha,
    commitUrl: verifyRes.data?.html_url || newCommitRes.data.html_url || `https://github.com/${owner}/${repo}/commit/${commitSha}`,
    filesUploaded: treeEntries.length,
    filesScanned: localEntries.length,
    commitMessage,
  };
}
