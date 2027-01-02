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
export const RENDER_LIVE_BASE_URL = 'https://drabo73-we6c.onrender.com';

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

export interface GitHubRepoPermissions {
  admin: boolean;
  maintain: boolean;
  push: boolean;
  triage: boolean;
  pull: boolean;
}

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
  httpStatus: number;
  accessError: string | null;
  permissions: GitHubRepoPermissions;
  headSha: string | null;
  headDate: string | null;
  headMessage: string | null;
  headUrl: string | null;
}

export type GitHubSyncStatus = 'VERIFIED' | 'NO_CHANGES' | 'UNVERIFIED' | 'FAILED';

export interface GitHubSyncResult {
  ok: boolean;
  syncStatus: GitHubSyncStatus;
  verified: boolean;
  verifiedOnGitHub: boolean;
  commitCreated: boolean;
  commitExistsOnGitHub: boolean;
  refMatchesCommit: boolean;
  noChanges: boolean;
  connectedLogin: string | null;
  expectedOwner: string;
  accountMatchesOwner: boolean;
  repo: string;
  branch: string;
  parentSha: string;
  commitSha: string;
  verifiedHeadSha: string | null;
  commitUrl: string;
  filesUploaded: number;
  filesScanned: number;
  commitMessage: string;
  verifiedAt: string;
  error?: string;
}

export interface RenderDeployStatus {
  reachable: boolean;
  baseUrl: string;
  healthHttpStatus: number | null;
  sourcesHttpStatus: number | null;
  liveVersion: string | null;
  warmUpState: string | null;
  matchesLoaded: number | null;
  sourcesStatusAvailable: boolean;
  deployState: 'V2_2_LIVE' | 'V2_1_OUTDATED' | 'DEPLOYING_OR_ERROR' | 'UNREACHABLE';
  checkedAt: string;
  note: string;
}

function validateSlug(value: string, label: string): string {
  const clean = value.trim();
  if (!clean || !SAFE_SLUG_RE.test(clean) || clean === '.' || clean === '..') {
    throw new Error(`${label} invalide.`);
  }
  return clean;
}

export interface GitHubAuthDiagnostics {
  id: number | null;
  login: string | null;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
  tokenValid: boolean;
  httpStatus: number;
  expectedOwner: string;
  accountMatchesOwner: boolean;
  ownerMismatchReason: string | null;
  scopes: string[];
  hasRepoScope: boolean;
  hasPublicRepoScope: boolean;
  hasWorkflowScope: boolean;
  isFineGrainedOrAppToken: boolean;
  checkedAt: string;
  error: string | null;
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
    signal: init.signal ?? AbortSignal.timeout(15000),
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
  const checkedAt = new Date().toISOString();
  const res = await githubRequest<{
    id?: number;
    login?: string;
    name?: string | null;
    avatar_url?: string | null;
    html_url?: string | null;
    message?: string;
  }>(token, '/user');

  const rawScopesHeader = res.headers.get('x-oauth-scopes');
  const scopes = rawScopesHeader
    ? rawScopesHeader
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean)
    : [];
  const isFineGrainedOrAppToken = rawScopesHeader === null;
  const tokenValid = Boolean(res.ok && res.data?.login);
  const login = tokenValid ? (res.data.login ?? null) : null;
  const accountMatchesOwner = Boolean(
    login && login.toLowerCase() === DEFAULT_GITHUB_OWNER.toLowerCase(),
  );
  const ownerMismatchReason =
    tokenValid && login && !accountMatchesOwner
      ? `Le compte connecté est @${login}, différent du propriétaire attendu @${DEFAULT_GITHUB_OWNER}.`
      : null;

  return {
    id: typeof res.data?.id === 'number' ? res.data.id : null,
    login,
    name: res.data?.name ?? null,
    avatarUrl: res.data?.avatar_url ?? null,
    htmlUrl: res.data?.html_url ?? null,
    tokenValid,
    httpStatus: res.status,
    expectedOwner: DEFAULT_GITHUB_OWNER,
    accountMatchesOwner,
    ownerMismatchReason,
    scopes,
    hasRepoScope: scopes.includes('repo'),
    hasPublicRepoScope: scopes.includes('public_repo'),
    hasWorkflowScope: scopes.includes('workflow'),
    isFineGrainedOrAppToken,
    checkedAt,
    error: tokenValid
      ? null
      : res.data?.message || `Échec vérification identité OAuth GitHub (HTTP ${res.status}).`,
  };
}

export async function fetchGitHubUser(token: string): Promise<GitHubUserProfile> {
  const diag = await fetchGitHubAuthDiagnostics(token);
  if (!diag.tokenValid || !diag.login) {
    throw new Error(diag.error || `Impossible de récupérer le profil GitHub (HTTP ${diag.httpStatus}).`);
  }
  return {
    login: diag.login,
    name: diag.name,
    avatarUrl: diag.avatarUrl,
    htmlUrl: diag.htmlUrl,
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

  const emptyPermissions: GitHubRepoPermissions = {
    admin: false,
    maintain: false,
    push: false,
    triage: false,
    pull: false,
  };

  const repoRes = await githubRequest<{
    full_name?: string;
    private?: boolean;
    html_url?: string;
    default_branch?: string;
    permissions?: Partial<GitHubRepoPermissions>;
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
      httpStatus: 404,
      accessError: `Dépôt ${owner}/${repo} introuvable ou privé sans accès autorisé.`,
      permissions: emptyPermissions,
      headSha: null,
      headDate: null,
      headMessage: null,
      headUrl: null,
    };
  }
  if (repoRes.status === 403 || repoRes.status === 401) {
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
      httpStatus: repoRes.status,
      accessError:
        repoRes.data?.message || `Accès refusé à ${owner}/${repo} (HTTP ${repoRes.status}).`,
      permissions: emptyPermissions,
      headSha: null,
      headDate: null,
      headMessage: null,
      headUrl: null,
    };
  }
  if (!repoRes.ok) {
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
      httpStatus: repoRes.status,
      accessError:
        repoRes.data?.message || `Erreur lecture dépôt GitHub (HTTP ${repoRes.status}).`,
      permissions: emptyPermissions,
      headSha: null,
      headDate: null,
      headMessage: null,
      headUrl: null,
    };
  }

  const permissions: GitHubRepoPermissions = {
    admin: Boolean(repoRes.data.permissions?.admin),
    maintain: Boolean(repoRes.data.permissions?.maintain),
    push: Boolean(repoRes.data.permissions?.push),
    triage: Boolean(repoRes.data.permissions?.triage),
    pull: Boolean(repoRes.data.permissions?.pull),
  };
  const canPush = Boolean(permissions.push || permissions.maintain || permissions.admin);

  let headSha: string | null = null;
  let headDate: string | null = null;
  let headMessage: string | null = null;
  let headUrl: string | null = null;

  const commitRes = await githubRequest<{
    sha?: string;
    html_url?: string;
    commit?: { message?: string; committer?: { date?: string } };
  }>(
    token,
    `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}/commits/${encodeURIComponent(branch)}`,
  );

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
    canPush,
    exists: true,
    httpStatus: repoRes.status,
    accessError: canPush
      ? null
      : `Permission en écriture absente (push=${permissions.push}, maintain=${permissions.maintain}, admin=${permissions.admin}).`,
    permissions,
    headSha,
    headDate,
    headMessage,
    headUrl,
  };
}

export async function checkRenderLiveStatus(): Promise<RenderDeployStatus> {
  const checkedAt = new Date().toISOString();
  let healthHttpStatus: number | null = null;
  let sourcesHttpStatus: number | null = null;
  let liveVersion: string | null = null;
  let warmUpState: string | null = null;
  let matchesLoaded: number | null = null;
  let sourcesStatusAvailable = false;

  try {
    const [healthRes, sourcesRes] = await Promise.all([
      fetch(`${RENDER_LIVE_BASE_URL}/api/health`, {
        headers: { Accept: 'application/json', 'User-Agent': 'DRABO73-VIP-PRONOS-V4' },
        signal: AbortSignal.timeout(8000),
      }).catch(() => null),
      fetch(`${RENDER_LIVE_BASE_URL}/api/lab/sources-status`, {
        headers: { Accept: 'application/json', 'User-Agent': 'DRABO73-VIP-PRONOS-V4' },
        signal: AbortSignal.timeout(8000),
      }).catch(() => null),
    ]);

    if (healthRes) {
      healthHttpStatus = healthRes.status;
      if (healthRes.ok) {
        const hJson = (await healthRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (hJson) {
          liveVersion =
            typeof hJson['version'] === 'string'
              ? hJson['version']
              : typeof hJson['appVersion'] === 'string'
                ? hJson['appVersion']
                : null;
          warmUpState =
            typeof hJson['warmUpState'] === 'string'
              ? hJson['warmUpState']
              : typeof (hJson['cache'] as Record<string, unknown> | undefined)?.['warmUpState'] === 'string'
                ? ((hJson['cache'] as Record<string, unknown>)['warmUpState'] as string)
                : null;
          const warmUpCounts = hJson['warmUpCounts'] as Record<string, unknown> | undefined;
          const mCount =
            hJson['matchesCount'] ??
            hJson['totalMatches'] ??
            hJson['matches'] ??
            warmUpCounts?.['upcomingMatches'];
          matchesLoaded = typeof mCount === 'number' ? mCount : null;
        }
      }
    }

    if (sourcesRes) {
      sourcesHttpStatus = sourcesRes.status;
      if (sourcesRes.ok) {
        const sJson = (await sourcesRes.json().catch(() => null)) as Record<string, unknown> | null;
        if (sJson && typeof sJson === 'object') {
          sourcesStatusAvailable = true;
        }
      }
    }
  } catch {
    return {
      reachable: false,
      baseUrl: RENDER_LIVE_BASE_URL,
      healthHttpStatus: null,
      sourcesHttpStatus: null,
      liveVersion: null,
      warmUpState: null,
      matchesLoaded: null,
      sourcesStatusAvailable: false,
      deployState: 'UNREACHABLE',
      checkedAt,
      note: 'Serveur Render injoignable ou en cours de réveil (Render Free).',
    };
  }

  if (healthHttpStatus === null) {
    return {
      reachable: false,
      baseUrl: RENDER_LIVE_BASE_URL,
      healthHttpStatus: null,
      sourcesHttpStatus,
      liveVersion: null,
      warmUpState: null,
      matchesLoaded: null,
      sourcesStatusAvailable: false,
      deployState: 'UNREACHABLE',
      checkedAt,
      note: 'Serveur Render injoignable ou délai dépassé (timeout 8s).',
    };
  }

  if (healthHttpStatus >= 200 && healthHttpStatus < 300 && sourcesStatusAvailable) {
    return {
      reachable: true,
      baseUrl: RENDER_LIVE_BASE_URL,
      healthHttpStatus,
      sourcesHttpStatus,
      liveVersion,
      warmUpState,
      matchesLoaded,
      sourcesStatusAvailable: true,
      deployState: 'V2_2_LIVE',
      checkedAt,
      note: `Render actif — Laboratoire VIP V2.2 détecté (/api/lab/sources-status HTTP ${sourcesHttpStatus}).`,
    };
  }

  if (healthHttpStatus >= 200 && healthHttpStatus < 300 && sourcesHttpStatus === 404) {
    return {
      reachable: true,
      baseUrl: RENDER_LIVE_BASE_URL,
      healthHttpStatus,
      sourcesHttpStatus,
      liveVersion,
      warmUpState,
      matchesLoaded,
      sourcesStatusAvailable: false,
      deployState: 'V2_1_OUTDATED',
      checkedAt,
      note: 'Render répond sur /api/health mais /api/lab/sources-status renvoie 404 (déploiement V2.2 pas encore actif).',
    };
  }

  return {
    reachable: true,
    baseUrl: RENDER_LIVE_BASE_URL,
    healthHttpStatus,
    sourcesHttpStatus,
    liveVersion,
    warmUpState,
    matchesLoaded,
    sourcesStatusAvailable,
    deployState: 'DEPLOYING_OR_ERROR',
    checkedAt,
    note: `Réponse Render partielle ou en cours de redéploiement (/api/health HTTP ${healthHttpStatus}, /api/lab/sources-status HTTP ${sourcesHttpStatus ?? 'n/a'}).`,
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

  for (const [key, item] of Object.entries(ANDROID_FILES)) {
    const relPath = String(item?.path || key).replace(/^\/+/, '');
    if (!relPath || seen.has(relPath)) continue;
    seen.add(relPath);
    entries.push({
      relPath,
      buffer: Buffer.from(String(item?.content ?? ''), 'utf8'),
    });
  }

  const workflowAbs = path.resolve(resolvedRoot, 'public/android-apk.yml');
  if (workflowAbs.startsWith(resolvedRoot + path.sep) && fs.existsSync(workflowAbs) && fs.statSync(workflowAbs).isFile()) {
    const existingIdx = entries.findIndex((e) => e.relPath === '.github/workflows/android-apk.yml');
    const wfBuf = fs.readFileSync(workflowAbs);
    if (existingIdx >= 0) entries[existingIdx] = { relPath: '.github/workflows/android-apk.yml', buffer: wfBuf };
    else entries.push({ relPath: '.github/workflows/android-apk.yml', buffer: wfBuf });
  }

  const zipCandidates = [
    'DRABO73-ANDROID-V4.0.7.zip',
    'DRABO73-ANDROID-V4.0.6.zip',
    'DRABO73-ANDROID-V4.0.5.zip',
    'DRABO73-ANDROID-V4.0.4.zip',
    'DRABO73-ANDROID-V4.0.3.zip',
    'DRABO73-ANDROID-V4.0.2.zip',
    'DRABO73-ANDROID-V4.0.1.zip',
    'DRABO73-ANDROID-V4.0.0-REPARE.zip',
  ];
  for (const candidate of zipCandidates) {
    const abs = path.resolve(resolvedRoot, 'public', candidate);
    if (abs.startsWith(resolvedRoot + path.sep) && fs.existsSync(abs) && fs.statSync(abs).isFile()) {
      entries.push({ relPath: candidate, buffer: fs.readFileSync(abs) });
      break;
    }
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
      ? 'DRABO73-ANDROID V4.0.7 (versionCode 17) — 80 fichiers, Renseignements Équipes & Scores Exacts Réels'
      : 'DRABO73 V4.0.7 — Renseignements Équipes & Scores Exacts Réels (Direct, MT, Top 10, Comparaison)';
  const commitMessage = (options.commitMessage || defaultMsg).trim().slice(0, 200);

  // 1. Vérifie l'identité OAuth réelle avant toute écriture
  const authDiag = await fetchGitHubAuthDiagnostics(token);
  if (!authDiag.tokenValid || !authDiag.login) {
    throw new Error(authDiag.error || 'Session GitHub invalide ou expirée. Reconnectez-vous.');
  }

  // 2. Vérifie que le dépôt EXISTE et que le compte connecté dispose réellement du droit d'écriture
  const repoInfo = await fetchGitHubRepo(token, owner, repo, branch);
  if (!repoInfo.exists) {
    throw new Error(
      repoInfo.accessError ||
        `Dépôt ${owner}/${repo} introuvable ou inaccessible pour @${authDiag.login}. Aucun nouveau dépôt n’a été créé.`,
    );
  }
  if (!repoInfo.canPush) {
    const mismatchNote = !authDiag.accountMatchesOwner
      ? ` Le compte connecté (@${authDiag.login}) diffère du propriétaire @${owner}.`
      : '';
    throw new Error(
      `Accès écriture refusé sur ${owner}/${repo} pour @${authDiag.login}.${mismatchNote} Connectez @${owner} ou accordez la permission push.`,
    );
  }
  if (!authDiag.isFineGrainedOrAppToken) {
    const needsFullRepo = repoInfo.private;
    const scopeOk = needsFullRepo
      ? authDiag.hasRepoScope
      : authDiag.hasRepoScope || authDiag.hasPublicRepoScope;
    if (!scopeOk) {
      throw new Error(
        `Scope OAuth insuffisant pour écrire sur ${owner}/${repo} (${needsFullRepo ? 'repo requis pour un dépôt privé' : 'repo ou public_repo requis'}). Reconnectez GitHub.`,
      );
    }
  }

  const basePath = `/repos/${encodeURIComponent(owner)}/${encodeURIComponent(repo)}`;

  // 3. Récupère le dernier commit de la branche main pour préserver tout l'historique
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

  // 4. Compare les SHA-1 locaux avec l'arbre distant pour n'envoyer que les fichiers réellement modifiés/nouveaux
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
      syncStatus: 'NO_CHANGES',
      verified: false,
      verifiedOnGitHub: false,
      commitCreated: false,
      commitExistsOnGitHub: true,
      refMatchesCommit: true,
      noChanges: true,
      connectedLogin: authDiag.login,
      expectedOwner: owner,
      accountMatchesOwner: authDiag.accountMatchesOwner,
      repo: `${owner}/${repo}`,
      branch,
      parentSha,
      commitSha: parentSha,
      verifiedHeadSha: parentSha,
      commitUrl: `https://github.com/${owner}/${repo}/commit/${parentSha}`,
      filesUploaded: 0,
      filesScanned: localEntries.length,
      commitMessage: 'Aucun fichier modifié : aucun nouveau commit créé sur GitHub.',
      verifiedAt: new Date().toISOString(),
    };
  }

  // Vérification workflow scope si on touche .github/workflows/*
  const touchesWorkflow = changedFiles.some((f) => f.relPath.startsWith('.github/workflows/'));
  if (touchesWorkflow && !authDiag.isFineGrainedOrAppToken && !authDiag.hasWorkflowScope) {
    throw new Error(
      `Le scope OAuth "workflow" est manquant pour modifier .github/workflows/* sur ${owner}/${repo}. Reconnectez GitHub.`,
    );
  }

  // 5. Création des blobs sur GitHub (par lots de 4 pour ménager l'API)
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

  // 6. Création du tree basé sur baseTreeSha (aucune suppression des fichiers existants non listés)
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

  // 7. Création du commit conservant l'historique (parents: [parentSha])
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

  // 8. Mise à jour fast-forward de la branche main (force: false)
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

  // 9. Double vérification indépendante sur GitHub :
  //    a) Le commit existe bien via GET /repos/{owner}/{repo}/commits/{commitSha}
  //    b) La branche pointe réellement vers ce nouveau commit SHA via GET /repos/{owner}/{repo}/git/ref/heads/{branch}
  const [verifyCommitRes, verifyRefRes] = await Promise.all([
    githubRequest<{ sha?: string; html_url?: string }>(
      token,
      `${basePath}/commits/${encodeURIComponent(commitSha)}`,
    ),
    githubRequest<{ object?: { sha?: string } }>(
      token,
      `${basePath}/git/ref/heads/${encodeURIComponent(branch)}`,
    ),
  ]);

  const commitExistsOnGitHub = Boolean(
    verifyCommitRes.ok && verifyCommitRes.data?.sha === commitSha,
  );
  const verifiedHeadSha =
    verifyRefRes.ok && typeof verifyRefRes.data?.object?.sha === 'string'
      ? verifyRefRes.data.object.sha
      : null;
  const refMatchesCommit = Boolean(verifiedHeadSha && verifiedHeadSha === commitSha);
  const isDistinctNewCommit = Boolean(commitSha && commitSha !== parentSha);
  const verifiedOnGitHub = commitExistsOnGitHub && refMatchesCommit && isDistinctNewCommit;

  return {
    ok: verifiedOnGitHub,
    syncStatus: verifiedOnGitHub ? 'VERIFIED' : 'UNVERIFIED',
    verified: verifiedOnGitHub,
    verifiedOnGitHub,
    commitCreated: isDistinctNewCommit,
    commitExistsOnGitHub,
    refMatchesCommit,
    noChanges: false,
    connectedLogin: authDiag.login,
    expectedOwner: owner,
    accountMatchesOwner: authDiag.accountMatchesOwner,
    repo: `${owner}/${repo}`,
    branch,
    parentSha,
    commitSha,
    verifiedHeadSha,
    commitUrl:
      verifyCommitRes.data?.html_url ||
      newCommitRes.data.html_url ||
      `https://github.com/${owner}/${repo}/commit/${commitSha}`,
    filesUploaded: treeEntries.length,
    filesScanned: localEntries.length,
    commitMessage,
    verifiedAt: new Date().toISOString(),
    ...(verifiedOnGitHub
      ? {}
      : {
          error: `Le commit ${commitSha.slice(0, 10)} n’a pas pu être confirmé en ligne sur ${owner}/${repo}@${branch} (commitExists=${commitExistsOnGitHub}, refMatches=${refMatchesCommit}).`,
        }),
  };
}
