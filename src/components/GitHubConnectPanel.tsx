import { useCallback, useEffect, useRef, useState } from 'react';
import {
  CheckCircle2,
  AlertTriangle,
  RefreshCw,
  ExternalLink,
  LogOut,
  Link2,
  UploadCloud,
  Copy,
  Check,
} from 'lucide-react';

interface GitHubUser {
  login: string;
  name: string | null;
  avatarUrl: string | null;
  htmlUrl: string | null;
}

interface GitHubOAuthDiagnostics {
  clientIdPresent: boolean;
  clientIdLength: number;
  clientIdHadNoise: boolean;
  clientSecretPresent: boolean;
  clientSecretLength: number;
  clientSecretHadNoise: boolean;
  lastCallbackError: { message: string; at: string } | null;
}

interface GitHubStatus {
  configured: boolean;
  connected: boolean;
  user: GitHubUser | null;
  targetRepo: string;
  branch: string;
  redirectUri: string;
  oauthDiagnostics?: GitHubOAuthDiagnostics;
}

interface GitHubRepoInfo {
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

interface GitHubSyncResult {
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

interface GitHubAuthPermissions {
  login: string | null;
  accountMatchesOwner: boolean;
  scopes: string[];
  hasRepoScope: boolean;
  hasWorkflowScope: boolean;
  writeReady: boolean;
  androidWriteReady: boolean;
}

export function GitHubConnectPanel({ onStatusChange }: { onStatusChange?: (connected: boolean, login?: string | null) => void }) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [repoInfo, setRepoInfo] = useState<GitHubRepoInfo | null>(null);
  const [androidRepoInfo, setAndroidRepoInfo] = useState<GitHubRepoInfo | null>(null);
  const [permissions, setPermissions] = useState<GitHubAuthPermissions | null>(null);
  const [syncResult, setSyncResult] = useState<GitHubSyncResult | null>(null);
  const [commitMessage, setCommitMessage] = useState(
    'DRABO73 V4.0.4 — Moteur Poisson + Dixon-Coles V2, /api/vip/ranking, /api/backtest, FIFA, Corners, Orange Money/Wave & workflow APK V4.0.4 corrigé'
  );
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [checkingRepo, setCheckingRepo] = useState(false);
  const [syncingRepo, setSyncingRepo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);

  const clientCallbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '';

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const fetchRepoInfo = useCallback(async () => {
    setCheckingRepo(true);
    try {
      const res = await fetch('/api/github/repo', { credentials: 'include' });
      const json = await res.json();
      if (!res.ok) {
        setRepoInfo(null);
        setAndroidRepoInfo(null);
        setPermissions(null);
        setError(json.error || 'Impossible de vérifier le dépôt GitHub.');
        return;
      }
      setRepoInfo(json.repo || null);
      setAndroidRepoInfo(json.repos?.android || null);
      setPermissions(json.permissions || null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau lors de la vérification du dépôt.');
    } finally {
      setCheckingRepo(false);
    }
  }, []);

  const fetchStatus = useCallback(async () => {
    setLoadingStatus(true);
    try {
      const res = await fetch('/api/auth/status', { credentials: 'include' });
      const json = (await res.json()) as GitHubStatus;
      setStatus(json);
      onStatusChange?.(Boolean(json.connected), json.user?.login ?? null);
      if (json.connected) {
        await fetchRepoInfo();
      } else {
        setRepoInfo(null);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Impossible de lire le statut GitHub.');
    } finally {
      setLoadingStatus(false);
    }
  }, [fetchRepoInfo, onStatusChange]);

  useEffect(() => {
    void fetchStatus();
  }, [fetchStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(null);
        void fetchStatus();
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        setError(event.data.error || 'Autorisation GitHub refusée ou invalide.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchStatus]);

  const handleConnect = async () => {
    setError(null);
    setSyncResult(null);
    setConnecting(true);
    try {
      const response = await fetch('/api/auth/url', { credentials: 'include' });
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        setConnecting(false);
        setError(payload.error || 'OAuth GitHub non configuré (GITHUB_CLIENT_ID manquant).');
        return;
      }

      const popup = window.open(payload.url, 'github_oauth_popup', 'width=620,height=720');
      if (!popup) {
        setConnecting(false);
        setError('Popup bloquée par le navigateur. Autorisez les popups pour lancer l’autorisation GitHub.');
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        setConnecting(false);
        try {
          const checkRes = await fetch('/api/auth/status', { credentials: 'include' });
          if (checkRes.ok) {
            const checkJson = (await checkRes.json()) as GitHubStatus;
            setStatus(checkJson);
            onStatusChange?.(Boolean(checkJson.connected), checkJson.user?.login ?? null);
            if (checkJson.connected) {
              await fetchRepoInfo();
            }
          }
        } catch {
          // Ignore transient status check errors when user manually closes popup
        }
      }, 500);
    } catch (err) {
      setConnecting(false);
      setError(err instanceof Error ? err.message : 'Erreur lors du lancement OAuth GitHub.');
    }
  };

  const handleDisconnect = async () => {
    setError(null);
    setSyncResult(null);
    try {
      const res = await fetch('/api/auth/logout', {
        method: 'POST',
        credentials: 'include',
      });
      if (!res.ok) {
        const j = await res.json().catch(() => ({}));
        setError(j.error || 'Impossible de déconnecter GitHub.');
        return;
      }
      setRepoInfo(null);
      await fetchStatus();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau lors de la déconnexion.');
    }
  };

  const handleSync = async (targetRepo: 'DRABO73' | 'DRABO73-ANDROID' = 'DRABO73') => {
    setError(null);
    setSyncResult(null);
    setSyncingRepo(targetRepo);
    try {
      const res = await fetch('/api/github/sync', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          repo: targetRepo,
          commitMessage:
            targetRepo === 'DRABO73-ANDROID'
              ? 'DRABO73-ANDROID V4.0.4 — 68 fichiers (versionCode 14), optimisation réseau Infinix Android 12 (cache disque, gzip/keep-alive, requêtes parallèles, délais 10s/18s, diagnostic DNS/SSL) & SafeJson'
              : commitMessage.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        setError(json.error || `Échec de la synchronisation avec ${targetRepo}.`);
        return;
      }
      setSyncResult(json as GitHubSyncResult);
      await fetchRepoInfo();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau pendant la synchronisation.');
    } finally {
      setSyncingRepo(null);
    }
  };

  const effectiveCallbackUrl = status?.redirectUri || clientCallbackUrl;

  const handleCopyCallback = () => {
    if (!effectiveCallbackUrl) return;
    navigator.clipboard?.writeText(effectiveCallbackUrl).then(() => {
      setCopiedCallback(true);
      window.setTimeout(() => setCopiedCallback(false), 2000);
    }).catch(() => undefined);
  };

  return (
    <div className="bg-[#0e0e13] border border-[#d4af37]/45 rounded-2xl p-5 space-y-4 shadow-xl">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#262116] pb-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link2 className="w-4 h-4 text-[#f5d77f]" />
            <h4 className="text-sm font-black text-white">Connexion Officielle GitHub OAuth 2.0</h4>
            {loadingStatus ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-[#1d1c24] text-gray-300 border border-[#302d24]">
                Vérification...
              </span>
            ) : status?.connected ? (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-emerald-950 text-emerald-300 border border-emerald-600/50">
                Connecté{status.user?.login ? ` • @${status.user.login}` : ''}
              </span>
            ) : (
              <span className="text-[10px] font-bold px-2 py-0.5 rounded bg-amber-950 text-amber-300 border border-amber-600/50">
                Non connecté
              </span>
            )}
          </div>
          <p className="text-[11px] text-gray-400">
            Dépôts cibles : <strong className="text-[#f5d77f]">arondrabo5-arch/DRABO73</strong> (Render) &amp; <strong className="text-[#f5d77f]">DRABO73-ANDROID</strong> (APK) • Branche : <code className="text-white">main</code>
          </p>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {!status?.connected ? (
            <button
              type="button"
              onClick={() => void handleConnect()}
              disabled={connecting || loadingStatus}
              className="flex items-center gap-2 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 active:scale-95 disabled:opacity-60 text-black font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg border border-[#fff2be]/40 transition-all"
            >
              {connecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <Link2 className="w-3.5 h-3.5" />}
              <span>{connecting ? 'Autorisation en cours...' : 'Connecter GitHub'}</span>
            </button>
          ) : (
            <>
              <button
                type="button"
                onClick={() => void fetchRepoInfo()}
                disabled={checkingRepo}
                className="flex items-center gap-1.5 bg-[#191922] hover:bg-[#23232e] text-[#f5d77f] font-bold text-[11px] px-3 py-2 rounded-xl border border-[#d4af37]/40 transition-all"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${checkingRepo ? 'animate-spin' : ''}`} />
                <span>Vérifier</span>
              </button>
              <button
                type="button"
                onClick={() => void handleDisconnect()}
                className="flex items-center gap-1.5 bg-[#201616] hover:bg-[#2e1e1e] text-red-300 font-bold text-[11px] px-3 py-2 rounded-xl border border-red-500/40 transition-all"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>Déconnecter</span>
              </button>
            </>
          )}
        </div>
      </div>

      {/* Configuration requise si GITHUB_CLIENT_ID / SECRET absents */}
      {!loadingStatus && status && !status.configured && (
        <div className="bg-[#1b160c] border border-amber-500/40 rounded-xl p-3.5 text-[11px] text-amber-100 space-y-2">
          <div className="flex items-center gap-2 font-bold text-[#f5d77f]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Configuration OAuth GitHub requise (Settings &gt; Secrets)</span>
          </div>
          <p className="text-gray-300 leading-relaxed">
            Pour ouvrir la vraie fenêtre officielle d’autorisation GitHub, créez une <strong>OAuth App</strong> sur{' '}
            <a
              href="https://github.com/settings/developers"
              target="_blank"
              rel="noreferrer"
              className="text-[#f5d77f] underline inline-flex items-center gap-1"
            >
              github.com/settings/developers <ExternalLink className="w-3 h-3" />
            </a>{' '}
            et renseignez <code className="text-white">GITHUB_CLIENT_ID</code> et <code className="text-white">GITHUB_CLIENT_SECRET</code> dans <strong>Settings &gt; Secrets</strong> (jamais dans le chat ni dans le code).
          </p>
        </div>
      )}

      {/* URL exacte de callback envoyée à GitHub (toujours visible tant que non connecté) */}
      {!loadingStatus && !status?.connected && effectiveCallbackUrl && (
        <div className="bg-[#111117] border border-[#302818] rounded-xl p-3 space-y-1.5 text-[10px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-300 font-semibold">
              Authorization callback URL exacte à copier dans GitHub (sans <code className="text-[#f5d77f]">/</code> final) :
            </span>
            <button
              type="button"
              onClick={handleCopyCallback}
              className="shrink-0 flex items-center gap-1 text-[#f5d77f] hover:text-white font-bold"
            >
              {copiedCallback ? <Check className="w-3 h-3 text-emerald-400" /> : <Copy className="w-3 h-3" />}
              <span>{copiedCallback ? 'Copié' : 'Copier'}</span>
            </button>
          </div>
          <div className="bg-[#08080b] border border-[#2a2417] rounded-lg px-2.5 py-1.5 font-mono text-[10px] text-[#f5d77f] break-all select-all">
            {effectiveCallbackUrl}
          </div>
        </div>
      )}

      {/* Diagnostic non-secret des identifiants OAuth (espaces/guillemets détectés) */}
      {!loadingStatus &&
        !status?.connected &&
        (status?.oauthDiagnostics?.clientIdHadNoise || status?.oauthDiagnostics?.clientSecretHadNoise) && (
          <div className="bg-[#1b160c] border border-amber-500/40 rounded-xl p-3 text-[11px] text-amber-100 flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-amber-400 shrink-0 mt-0.5" />
            <span>
              Des espaces ou guillemets parasites ont été détectés et nettoyés automatiquement côté serveur dans{' '}
              {[
                status.oauthDiagnostics.clientIdHadNoise ? 'GITHUB_CLIENT_ID' : null,
                status.oauthDiagnostics.clientSecretHadNoise ? 'GITHUB_CLIENT_SECRET' : null,
              ]
                .filter(Boolean)
                .join(' / ')}
              . Si GitHub refuse encore la connexion, ré-enregistrez la valeur brute exacte dans <strong>Settings &gt; Secrets</strong>.
            </span>
          </div>
        )}

      {/* Erreur réelle affichée sans masquer */}
      {(error || (!status?.connected && status?.oauthDiagnostics?.lastCallbackError?.message)) && (
        <div role="alert" className="bg-[#2a1515] border border-red-500/45 rounded-xl p-3 text-[11px] text-red-200 flex items-start gap-2">
          <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
          <div className="space-y-0.5">
            <span>{error || status?.oauthDiagnostics?.lastCallbackError?.message}</span>
            {!error && status?.oauthDiagnostics?.lastCallbackError?.at && (
              <div className="text-[10px] text-red-300/75 font-mono">
                Dernier retour OAuth : {status.oauthDiagnostics.lastCallbackError.at.replace('T', ' ').slice(0, 19)} UTC
              </div>
            )}
          </div>
        </div>
      )}

      {/* Détails du dépôt vérifié + Bouton Synchroniser avec GitHub */}
      {status?.connected && (
        <div className="space-y-3">
          {permissions && (
            <div className="bg-[#121218] border border-[#2d2618] rounded-xl px-3.5 py-2.5 text-[10px] flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className={permissions.accountMatchesOwner ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                Compte : {permissions.login ? `@${permissions.login}` : 'Inconnu'} {permissions.accountMatchesOwner ? '(propriétaire vérifié)' : '(≠ arondrabo5-arch)'}
              </span>
              {permissions.scopes.length === 0 && (repoInfo?.canPush || androidRepoInfo?.canPush) ? (
                <span className="text-emerald-300">
                  Permissions GitHub App (vérifiées via canPush)
                </span>
              ) : (
                <>
                  <span className={permissions.hasRepoScope ? 'text-emerald-300' : 'text-red-300'}>
                    scope repo : {permissions.hasRepoScope ? 'OK' : 'Manquant'}
                  </span>
                  <span className={permissions.hasWorkflowScope ? 'text-emerald-300' : 'text-red-300'}>
                    scope workflow : {permissions.hasWorkflowScope ? 'OK' : 'Manquant (reconnecter)'}
                  </span>
                </>
              )}
            </div>
          )}

          {repoInfo && (
            <div className="bg-[#14141b] border border-[#2a2518] rounded-xl p-3.5 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-white flex items-center gap-1.5">
                  {repoInfo.exists ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                  )}
                  <span>{repoInfo.fullName}</span>
                  <span className="text-[9px] font-mono text-[#f5d77f] bg-[#211c10] px-1.5 py-0.5 rounded border border-[#d4af37]/30">
                    {repoInfo.branch}
                  </span>
                </span>
                <span className={`text-[10px] font-bold ${repoInfo.canPush ? 'text-emerald-300' : 'text-amber-300'}`}>
                  Accès écriture : {repoInfo.canPush ? 'Autorisé' : 'Refusé'}
                </span>
              </div>
              {repoInfo.headSha && (
                <div className="text-[10px] text-gray-300 font-mono flex flex-wrap items-center gap-2">
                  <span>HEAD actuel : <strong className="text-[#f5d77f]">{repoInfo.headSha.slice(0, 10)}</strong></span>
                  {repoInfo.headDate && <span>• {repoInfo.headDate.replace('T', ' ').slice(0, 19)} UTC</span>}
                  {repoInfo.headMessage && <span className="text-gray-400 truncate max-w-xs">• {repoInfo.headMessage}</span>}
                </div>
              )}
            </div>
          )}

          {androidRepoInfo && (
            <div className="bg-[#14141b] border border-[#2a2518] rounded-xl p-3.5 text-[11px] space-y-1.5">
              <div className="flex items-center justify-between gap-2 flex-wrap">
                <span className="font-bold text-white flex items-center gap-1.5">
                  {androidRepoInfo.exists ? (
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                  ) : (
                    <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                  )}
                  <span>{androidRepoInfo.fullName}</span>
                  <span className="text-[9px] font-mono text-[#f5d77f] bg-[#211c10] px-1.5 py-0.5 rounded border border-[#d4af37]/30">
                    {androidRepoInfo.branch}
                  </span>
                </span>
                <span className={`text-[10px] font-bold ${androidRepoInfo.canPush ? 'text-emerald-300' : 'text-amber-300'}`}>
                  Accès écriture : {androidRepoInfo.canPush ? 'Autorisé' : 'Refusé'}
                </span>
              </div>
              {androidRepoInfo.headSha && (
                <div className="text-[10px] text-gray-300 font-mono flex flex-wrap items-center gap-2">
                  <span>HEAD actuel : <strong className="text-[#f5d77f]">{androidRepoInfo.headSha.slice(0, 10)}</strong></span>
                  {androidRepoInfo.headDate && <span>• {androidRepoInfo.headDate.replace('T', ' ').slice(0, 19)} UTC</span>}
                </div>
              )}
            </div>
          )}

          <div className="flex flex-col sm:flex-row gap-2.5">
            <input
              type="text"
              value={commitMessage}
              onChange={(e) => setCommitMessage(e.target.value)}
              placeholder="Message du commit GitHub..."
              className="flex-1 bg-[#0b0b0f] border border-[#2d2618] focus:border-[#d4af37] outline-none rounded-xl px-3 py-2.5 text-xs text-white"
            />
            <button
              type="button"
              onClick={() => void handleSync('DRABO73')}
              disabled={syncingRepo !== null || (repoInfo !== null && (!repoInfo.exists || !repoInfo.canPush))}
              className="flex items-center justify-center gap-2 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 active:scale-95 disabled:opacity-50 text-black font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg border border-[#fff2be]/40 shrink-0 transition-all"
            >
              {syncingRepo === 'DRABO73' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>{syncingRepo === 'DRABO73' ? 'Envoi DRABO73...' : 'Synchroniser DRABO73'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSync('DRABO73-ANDROID')}
              disabled={syncingRepo !== null || (androidRepoInfo !== null && (!androidRepoInfo.exists || !androidRepoInfo.canPush))}
              className="flex items-center justify-center gap-2 bg-[#1a1710] hover:bg-[#262115] active:scale-95 disabled:opacity-50 text-[#f5d77f] font-bold text-xs px-4 py-2.5 rounded-xl border border-[#d4af37]/50 shrink-0 transition-all"
            >
              {syncingRepo === 'DRABO73-ANDROID' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>{syncingRepo === 'DRABO73-ANDROID' ? 'Envoi Android...' : 'Sync DRABO73-ANDROID'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Preuve réelle de synchronisation */}
      {syncResult && (
        <div className="bg-[#0e2019] border border-emerald-500/45 rounded-xl p-3.5 text-[11px] text-emerald-100 space-y-1.5">
          <div className="flex items-center gap-2 font-bold text-emerald-300">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {syncResult.noChanges
                ? 'Le dépôt GitHub est déjà identique à votre projet local.'
                : syncResult.verified
                  ? `Synchronisation vérifiée en ligne sur ${syncResult.repo} (${syncResult.branch})`
                  : `Commit créé (${syncResult.commitSha.slice(0, 10)}) — vérification finale en attente`}
            </span>
          </div>
          <div className="text-[10px] font-mono text-gray-200 flex flex-wrap items-center gap-2">
            <span>Commit : <strong className="text-[#f5d77f]">{syncResult.commitSha.slice(0, 10)}</strong></span>
            <span>• Fichiers envoyés : <strong>{syncResult.filesUploaded}</strong> / {syncResult.filesScanned}</span>
            <a
              href={syncResult.commitUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[#f5d77f] underline inline-flex items-center gap-1"
            >
              Voir le commit <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}
    </div>
  );
}
