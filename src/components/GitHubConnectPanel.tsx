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
  ShieldAlert,
  UserCheck,
  Server,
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
  redirectUriSource?: 'APP_URL' | 'RENDER_EXTERNAL_URL' | 'LOCAL_FALLBACK';
  secureCookies?: boolean;
  sameSite?: 'none' | 'lax';
  stateCookiePath?: string;
  pendingStatesCount?: number;
  lastCallbackError: { message: string; code?: string | null; at: string } | null;
}

interface GitHubStatus {
  configured: boolean;
  connected: boolean;
  tokenRevoked?: boolean;
  liveIdentityVerified?: boolean;
  user: GitHubUser | null;
  expectedOwner?: string;
  accountMatchesOwner?: boolean;
  targetRepo: string;
  branch: string;
  redirectUri: string;
  renderBaseUrl?: string;
  oauthDiagnostics?: GitHubOAuthDiagnostics;
}

interface GitHubRepoPermissions {
  admin: boolean;
  maintain: boolean;
  push: boolean;
  triage: boolean;
  pull: boolean;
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
  httpStatus?: number;
  accessError?: string | null;
  permissions?: GitHubRepoPermissions;
  headSha: string | null;
  headDate: string | null;
  headMessage: string | null;
  headUrl: string | null;
}

interface RenderDeployStatus {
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

interface GitHubSyncResult {
  ok: boolean;
  syncStatus: 'VERIFIED' | 'NO_CHANGES' | 'UNVERIFIED' | 'FAILED';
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
  verifiedAt?: string;
  error?: string;
  renderCheck?: RenderDeployStatus | null;
}

interface GitHubAuthPermissions {
  login: string | null;
  expectedOwner?: string;
  accountMatchesOwner: boolean;
  ownerMismatchReason?: string | null;
  tokenValid?: boolean;
  isFineGrainedOrAppToken?: boolean;
  scopes: string[];
  hasRepoScope: boolean;
  hasPublicRepoScope?: boolean;
  hasWorkflowScope: boolean;
  writeReady: boolean;
  androidWriteReady: boolean;
}

const EXPECTED_OWNER = 'arondrabo5-arch';

export function GitHubConnectPanel({
  onStatusChange,
}: {
  onStatusChange?: (connected: boolean, login?: string | null) => void;
}) {
  const [status, setStatus] = useState<GitHubStatus | null>(null);
  const [repoInfo, setRepoInfo] = useState<GitHubRepoInfo | null>(null);
  const [androidRepoInfo, setAndroidRepoInfo] = useState<GitHubRepoInfo | null>(null);
  const [permissions, setPermissions] = useState<GitHubAuthPermissions | null>(null);
  const [syncResult, setSyncResult] = useState<GitHubSyncResult | null>(null);
  const [renderStatus, setRenderStatus] = useState<RenderDeployStatus | null>(null);
  const [commitMessage, setCommitMessage] = useState(
    'DRABO73 V4.0.7 — Laboratoire VIP V2.2 (sources réelles, divergence, backtests, 10k MC)',
  );
  const [loadingStatus, setLoadingStatus] = useState(true);
  const [connecting, setConnecting] = useState(false);
  const [checkingRepo, setCheckingRepo] = useState(false);
  const [checkingRender, setCheckingRender] = useState(false);
  const [syncingRepo, setSyncingRepo] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [copiedCallback, setCopiedCallback] = useState(false);
  const popupRef = useRef<Window | null>(null);
  const pollTimerRef = useRef<number | null>(null);
  const connectingRef = useRef(false);

  const isEmbeddedInIframe = (() => {
    if (typeof window === 'undefined') return false;
    try {
      return window.self !== window.top;
    } catch {
      return true;
    }
  })();
  const isAndroidBrowser =
    typeof navigator !== 'undefined' && /Android/i.test(navigator.userAgent || '');

  const clientCallbackUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/auth/callback` : '';

  const stopPolling = () => {
    if (pollTimerRef.current !== null) {
      window.clearInterval(pollTimerRef.current);
      pollTimerRef.current = null;
    }
  };

  const fetchRenderStatus = useCallback(async () => {
    setCheckingRender(true);
    try {
      const res = await fetch('/api/github/render-status', { credentials: 'include' });
      const json = await res.json();
      if (res.ok && json.render) {
        setRenderStatus(json.render as RenderDeployStatus);
      }
    } catch {
      // Conserve le dernier état connu sans inventer de statut
    } finally {
      setCheckingRender(false);
    }
  }, []);

  const fetchRepoInfo = useCallback(async () => {
    setCheckingRepo(true);
    try {
      const res = await fetch('/api/github/repo', { credentials: 'include' });
      const json = await res.json();
      if (!res.ok) {
        setRepoInfo(null);
        setAndroidRepoInfo(null);
        setPermissions(null);
        if (json.tokenRevoked) {
          setStatus((prev) =>
            prev
              ? { ...prev, connected: false, tokenRevoked: true, user: null, accountMatchesOwner: false }
              : prev,
          );
          onStatusChange?.(false, null);
        }
        setError(json.error || 'Impossible de vérifier les dépôts GitHub.');
        return;
      }
      setRepoInfo(json.repo || null);
      setAndroidRepoInfo(json.repos?.android || null);
      setPermissions(json.permissions || null);
      if (json.connectedLogin) {
        setStatus((prev) =>
          prev
            ? {
                ...prev,
                connected: true,
                user: {
                  login: json.connectedLogin,
                  name: prev.user?.name ?? null,
                  avatarUrl: prev.user?.avatarUrl ?? null,
                  htmlUrl: prev.user?.htmlUrl ?? null,
                },
                accountMatchesOwner: Boolean(json.accountMatchesOwner),
              }
            : prev,
        );
        onStatusChange?.(true, json.connectedLogin);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau lors de la vérification des dépôts.');
    } finally {
      setCheckingRepo(false);
    }
  }, [onStatusChange]);

  const fetchStatus = useCallback(
    async (refreshLiveIdentity = false) => {
      setLoadingStatus(true);
      try {
        const qs = refreshLiveIdentity ? '?refresh=1' : '';
        const res = await fetch(`/api/auth/status${qs}`, { credentials: 'include' });
        const json = (await res.json()) as GitHubStatus;
        setStatus(json);
        onStatusChange?.(Boolean(json.connected), json.user?.login ?? null);
        if (json.connected) {
          await fetchRepoInfo();
        } else {
          setRepoInfo(null);
          setAndroidRepoInfo(null);
          setPermissions(null);
        }
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Impossible de lire le statut GitHub.');
      } finally {
        setLoadingStatus(false);
      }
    },
    [fetchRepoInfo, onStatusChange],
  );

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const oauthResult = params.get('oauth');
      const oauthErrCode = params.get('oauth_error');
      if (oauthResult === 'success') {
        setError(null);
        setErrorCode(null);
        params.delete('oauth');
        const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      } else if (oauthErrCode) {
        const friendlyByCode: Record<string, string> = {
          MISSING_NONCE_COOKIE:
            'Cookie de sécurité OAuth absent (souvent bloqué par Android Chrome dans l’aperçu intégré). Ouvrez cette page dans un nouvel onglet puis relancez « Connecter GitHub ».',
          NONCE_MISMATCH:
            'État OAuth ne correspondant pas à ce navigateur (autre onglet ou cookies réinitialisés). Relancez la connexion.',
          EXPIRED:
            'La demande d’autorisation GitHub a expiré (plus de 10 minutes). Relancez la connexion.',
          ALREADY_COMPLETED:
            'Ce lien d’autorisation GitHub a déjà été utilisé. Vérifiez si votre compte est déjà connecté ou relancez.',
          UNKNOWN_OR_RESTARTED:
            'Session OAuth introuvable (redémarrage serveur ou changement d’URL). Relancez la connexion.',
          REDIRECT_URI_MISMATCH:
            'URL de callback refusée par GitHub (redirect_uri_mismatch). Vérifiez l’URL exacte ci-dessous.',
          ACCESS_DENIED:
            'Autorisation GitHub refusée par l’utilisateur.',
        };
        setErrorCode(oauthErrCode);
        setError(friendlyByCode[oauthErrCode] || 'Échec de l’autorisation GitHub. Relancez la connexion.');
        params.delete('oauth_error');
        const nextUrl = `${window.location.pathname}${params.toString() ? `?${params.toString()}` : ''}${window.location.hash}`;
        window.history.replaceState({}, '', nextUrl);
      }
    }
    void fetchStatus(true);
    void fetchRenderStatus();
  }, [fetchStatus, fetchRenderStatus]);

  useEffect(() => {
    const handleMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!popupRef.current || event.source !== popupRef.current) return;
      if (event.data?.type === 'OAUTH_AUTH_SUCCESS') {
        stopPolling();
        popupRef.current = null;
        connectingRef.current = false;
        setConnecting(false);
        setError(null);
        setErrorCode(null);
        void fetchStatus(true);
      } else if (event.data?.type === 'OAUTH_AUTH_ERROR') {
        stopPolling();
        popupRef.current = null;
        connectingRef.current = false;
        setConnecting(false);
        setErrorCode(typeof event.data.errorCode === 'string' ? event.data.errorCode : null);
        setError(event.data.error || 'Autorisation GitHub refusée ou invalide.');
      }
    };
    window.addEventListener('message', handleMessage);
    return () => {
      window.removeEventListener('message', handleMessage);
      stopPolling();
    };
  }, [fetchStatus]);

  const handleConnect = async (options: { targetOwner?: boolean; clearFirst?: boolean } = {}) => {
    // Protection anti double-clic (fréquent sur Android Chrome tactile)
    if (connectingRef.current) return;
    connectingRef.current = true;
    const targetOwner = Boolean(options.targetOwner);
    setError(null);
    setErrorCode(null);
    setSyncResult(null);
    setConnecting(true);
    try {
      if (options.clearFirst && status?.connected) {
        const logoutRes = await fetch('/api/auth/logout', {
          method: 'POST',
          credentials: 'include',
        });
        if (!logoutRes.ok) {
          connectingRef.current = false;
          setConnecting(false);
          setError('Impossible de réinitialiser la session GitHub avant reconnexion.');
          return;
        }
        setRepoInfo(null);
        setAndroidRepoInfo(null);
        setPermissions(null);
        onStatusChange?.(false, null);
      }

      // Hors iframe (onglet direct Android Chrome / Render) : redirection top-level 1st-party
      // pour garantir le stockage fiable de oauth_state_nonce et oauth_session sans bloqueur de popup.
      if (!isEmbeddedInIframe) {
        const directPath = targetOwner
          ? '/auth/github?target=owner&switch=1'
          : '/auth/github';
        window.location.assign(directPath);
        return;
      }

      const authUrlEndpoint = targetOwner
        ? '/api/auth/url?target=owner&switch=1'
        : '/api/auth/url';
      const response = await fetch(authUrlEndpoint, {
        credentials: 'include',
        cache: 'no-store',
      });
      const payload = (await response.json()) as { url?: string; error?: string };
      if (!response.ok || !payload.url) {
        connectingRef.current = false;
        setConnecting(false);
        setError(payload.error || 'OAuth GitHub non configuré (GITHUB_CLIENT_ID manquant).');
        return;
      }

      const popup = window.open(payload.url, 'github_oauth_popup', 'width=620,height=720');
      if (!popup) {
        connectingRef.current = false;
        setConnecting(false);
        setError(
          isAndroidBrowser
            ? 'Popup bloquée par Android Chrome. Ouvrez DRABO73 dans un nouvel onglet (bouton ci-dessous) ou autorisez les popups.'
            : 'Popup bloquée par le navigateur. Autorisez les popups pour lancer l’autorisation GitHub.',
        );
        return;
      }

      popupRef.current = popup;
      stopPolling();
      pollTimerRef.current = window.setInterval(async () => {
        if (!popup.closed) return;
        stopPolling();
        popupRef.current = null;
        connectingRef.current = false;
        setConnecting(false);
        try {
          const checkRes = await fetch('/api/auth/status?refresh=1', {
            credentials: 'include',
            cache: 'no-store',
          });
          if (checkRes.ok) {
            const checkJson = (await checkRes.json()) as GitHubStatus;
            setStatus(checkJson);
            onStatusChange?.(Boolean(checkJson.connected), checkJson.user?.login ?? null);
            if (checkJson.connected) {
              setError(null);
              setErrorCode(null);
              await fetchRepoInfo();
            }
          }
        } catch {
          // Ignore les erreurs réseau transitoires à la fermeture manuelle
        }
      }, 500);
    } catch (err) {
      connectingRef.current = false;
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
      setAndroidRepoInfo(null);
      setPermissions(null);
      await fetchStatus(false);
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
              ? 'DRABO73-ANDROID V4.0.7 — Laboratoire VIP V2.2, 69 fichiers (versionCode 17), correctifs Kotlin'
              : commitMessage.trim(),
        }),
      });
      const json = (await res.json()) as GitHubSyncResult & { error?: string };
      if (!res.ok) {
        if (json.syncStatus === 'UNVERIFIED' && json.commitSha) {
          setSyncResult(json);
        }
        setError(json.error || `Échec de la synchronisation avec ${targetRepo}.`);
        await fetchRepoInfo();
        return;
      }
      setSyncResult(json);
      if (json.renderCheck) {
        setRenderStatus(json.renderCheck);
      }
      await fetchRepoInfo();
      if (targetRepo === 'DRABO73' && json.syncStatus === 'VERIFIED' && !json.renderCheck) {
        void fetchRenderStatus();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erreur réseau pendant la synchronisation.');
    } finally {
      setSyncingRepo(null);
    }
  };

  const effectiveCallbackUrl = status?.redirectUri || clientCallbackUrl;
  const connectedLogin = permissions?.login || status?.user?.login || null;
  const expectedOwner = permissions?.expectedOwner || status?.expectedOwner || EXPECTED_OWNER;
  const accountMatchesOwner = Boolean(
    status?.connected &&
      connectedLogin &&
      connectedLogin.toLowerCase() === expectedOwner.toLowerCase(),
  );
  const hasOwnerMismatch = Boolean(status?.connected && connectedLogin && !accountMatchesOwner);

  const primaryWriteAllowed = Boolean(repoInfo?.exists && repoInfo?.canPush);
  const androidWriteAllowed = Boolean(androidRepoInfo?.exists && androidRepoInfo?.canPush);

  const writeSummaryLabel = !status?.connected
    ? 'INCONNU'
    : checkingRepo && !repoInfo && !androidRepoInfo
      ? 'VÉRIFICATION...'
      : primaryWriteAllowed && androidWriteAllowed
        ? 'AUTORISÉ (2/2)'
        : primaryWriteAllowed || androidWriteAllowed
          ? `PARTIEL (${primaryWriteAllowed ? 'DRABO73' : 'ANDROID'})`
          : 'REFUSÉ';

  const writeSummaryOk = status?.connected && primaryWriteAllowed && androidWriteAllowed;
  const writeSummaryPartial = status?.connected && !writeSummaryOk && (primaryWriteAllowed || androidWriteAllowed);

  const isRealVerifiedSync = Boolean(
    syncResult &&
      syncResult.ok &&
      syncResult.syncStatus === 'VERIFIED' &&
      syncResult.verifiedOnGitHub &&
      syncResult.commitCreated &&
      syncResult.commitExistsOnGitHub &&
      syncResult.refMatchesCommit &&
      syncResult.commitSha,
  );

  const syncSummaryLabel = syncingRepo
    ? `EN COURS (${syncingRepo})`
    : isRealVerifiedSync
      ? `VÉRIFIÉE (${syncResult!.commitSha.slice(0, 8)})`
      : syncResult?.syncStatus === 'NO_CHANGES'
        ? 'AUCUN NOUVEAU COMMIT'
        : syncResult?.syncStatus === 'UNVERIFIED'
          ? 'NON VÉRIFIÉE'
          : error && !syncResult
            ? 'ÉCHEC'
            : 'EN ATTENTE';

  const handleCopyCallback = () => {
    if (!effectiveCallbackUrl) return;
    navigator.clipboard
      ?.writeText(effectiveCallbackUrl)
      .then(() => {
        setCopiedCallback(true);
        window.setTimeout(() => setCopiedCallback(false), 2000);
      })
      .catch(() => undefined);
  };

  return (
    <div className="bg-[#0e0e13] border border-[#d4af37]/45 rounded-2xl p-5 space-y-4 shadow-xl">
      {/* En-tête + actions principales */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-b border-[#262116] pb-3.5">
        <div className="space-y-1">
          <div className="flex items-center gap-2 flex-wrap">
            <Link2 className="w-4 h-4 text-[#f5d77f]" />
            <h4 className="text-sm font-black text-white">Connexion Officielle GitHub OAuth 2.0</h4>
          </div>
          <p className="text-[11px] text-gray-400">
            Propriétaire requis : <strong className="text-[#f5d77f]">@{expectedOwner}</strong> • Dépôts :{' '}
            <strong className="text-white">{expectedOwner}/DRABO73</strong> &amp;{' '}
            <strong className="text-white">DRABO73-ANDROID</strong> • Branche :{' '}
            <code className="text-[#f5d77f]">main</code>
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {!status?.connected ? (
            <button
              type="button"
              onClick={() => void handleConnect({ targetOwner: true })}
              disabled={connecting || loadingStatus}
              className="flex items-center gap-2 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 active:scale-95 disabled:opacity-60 text-black font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg border border-[#fff2be]/40 transition-all"
            >
              {connecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
              <span>{connecting ? 'Autorisation en cours...' : `Connecter @${expectedOwner}`}</span>
            </button>
          ) : (
            <>
              {hasOwnerMismatch && (
                <button
                  type="button"
                  onClick={() => void handleConnect({ targetOwner: true, clearFirst: true })}
                  disabled={connecting}
                  className="flex items-center gap-1.5 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 active:scale-95 disabled:opacity-60 text-black font-bold text-[11px] px-3 py-2 rounded-xl shadow-lg border border-[#fff2be]/40 transition-all"
                >
                  {connecting ? <RefreshCw className="w-3.5 h-3.5 animate-spin" /> : <UserCheck className="w-3.5 h-3.5" />}
                  <span>Connecter @{expectedOwner}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => void fetchStatus(true)}
                disabled={checkingRepo || loadingStatus}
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

      {/* Bandeau obligatoire 3 états réels : CONNECTÉ / ACCÈS ÉCRITURE / SYNCHRONISATION */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
        <div
          className={`rounded-xl border px-3.5 py-2.5 ${
            loadingStatus
              ? 'bg-[#14141b] border-[#2d2618]'
              : accountMatchesOwner
                ? 'bg-[#0e2019] border-emerald-500/50'
                : status?.connected
                  ? 'bg-[#21190c] border-amber-500/55'
                  : 'bg-[#1b1414] border-red-500/40'
          }`}
        >
          <div className="text-[10px] font-bold tracking-wider uppercase text-gray-400">CONNECTÉ</div>
          <div
            className={`text-xs font-black mt-0.5 ${
              loadingStatus
                ? 'text-gray-300'
                : accountMatchesOwner
                  ? 'text-emerald-300'
                  : status?.connected
                    ? 'text-amber-300'
                    : 'text-red-300'
            }`}
          >
            {loadingStatus
              ? 'VÉRIFICATION...'
              : accountMatchesOwner
                ? `OUI (@${connectedLogin})`
                : status?.connected
                  ? `MAUVAIS COMPTE (@${connectedLogin || '?'})`
                  : status?.tokenRevoked
                    ? 'SESSION RÉVOQUÉE'
                    : 'NON CONNECTÉ'}
          </div>
        </div>

        <div
          className={`rounded-xl border px-3.5 py-2.5 ${
            writeSummaryOk
              ? 'bg-[#0e2019] border-emerald-500/50'
              : writeSummaryPartial
                ? 'bg-[#21190c] border-amber-500/55'
                : status?.connected
                  ? 'bg-[#211414] border-red-500/45'
                  : 'bg-[#14141b] border-[#2d2618]'
          }`}
        >
          <div className="text-[10px] font-bold tracking-wider uppercase text-gray-400">ACCÈS ÉCRITURE</div>
          <div
            className={`text-xs font-black mt-0.5 ${
              writeSummaryOk
                ? 'text-emerald-300'
                : writeSummaryPartial
                  ? 'text-amber-300'
                  : status?.connected
                    ? 'text-red-300'
                    : 'text-gray-300'
            }`}
          >
            {writeSummaryLabel}
          </div>
        </div>

        <div
          className={`rounded-xl border px-3.5 py-2.5 ${
            isRealVerifiedSync
              ? 'bg-[#0e2019] border-emerald-500/50'
              : syncResult?.syncStatus === 'UNVERIFIED' || (error && !syncResult)
                ? 'bg-[#211414] border-red-500/45'
                : syncResult?.syncStatus === 'NO_CHANGES'
                  ? 'bg-[#1b180e] border-[#d4af37]/45'
                  : 'bg-[#14141b] border-[#2d2618]'
          }`}
        >
          <div className="text-[10px] font-bold tracking-wider uppercase text-gray-400">SYNCHRONISATION</div>
          <div
            className={`text-xs font-black mt-0.5 ${
              isRealVerifiedSync
                ? 'text-emerald-300'
                : syncResult?.syncStatus === 'UNVERIFIED' || (error && !syncResult)
                  ? 'text-red-300'
                  : syncResult?.syncStatus === 'NO_CHANGES'
                    ? 'text-[#f5d77f]'
                    : 'text-gray-300'
            }`}
          >
            {syncSummaryLabel}
          </div>
        </div>
      </div>

      {/* Alerte automatique de différence entre compte connecté et propriétaire */}
      {hasOwnerMismatch && (
        <div role="alert" className="bg-[#23190a] border border-amber-500/60 rounded-xl p-3.5 text-[11px] text-amber-100 space-y-2">
          <div className="flex items-center gap-2 font-black text-amber-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>
              Écart d’identité détecté : connecté en tant que @{connectedLogin}, propriétaire attendu @{expectedOwner}
            </span>
          </div>
          <p className="text-gray-200 leading-relaxed">
            {permissions?.ownerMismatchReason ||
              `Les dépôts ${expectedOwner}/DRABO73 et ${expectedOwner}/DRABO73-ANDROID appartiennent à @${expectedOwner}.`}
            {' '}Pour basculer de compte, cliquez sur <strong>« Connecter @{expectedOwner} »</strong>. Si votre navigateur reste connecté sur <code className="text-white">@{connectedLogin}</code>, déconnectez-vous d’abord sur{' '}
            <a
              href="https://github.com/logout"
              target="_blank"
              rel="noreferrer"
              className="text-[#f5d77f] underline inline-flex items-center gap-0.5"
            >
              github.com/logout <ExternalLink className="w-3 h-3" />
            </a>
            .
          </p>
        </div>
      )}

      {/* Configuration requise si GITHUB_CLIENT_ID / SECRET absents */}
      {!loadingStatus && status && !status.configured && (
        <div className="bg-[#1b160c] border border-amber-500/40 rounded-xl p-3.5 text-[11px] text-amber-100 space-y-2">
          <div className="flex items-center gap-2 font-bold text-[#f5d77f]">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>Configuration OAuth GitHub requise (Settings &gt; Secrets)</span>
          </div>
          <p className="text-gray-300 leading-relaxed">
            Créez une <strong>OAuth App</strong> sur{' '}
            <a
              href="https://github.com/settings/developers"
              target="_blank"
              rel="noreferrer"
              className="text-[#f5d77f] underline inline-flex items-center gap-1"
            >
              github.com/settings/developers <ExternalLink className="w-3 h-3" />
            </a>{' '}
            et renseignez <code className="text-white">GITHUB_CLIENT_ID</code> et{' '}
            <code className="text-white">GITHUB_CLIENT_SECRET</code> dans <strong>Settings &gt; Secrets</strong>.
          </p>
        </div>
      )}

      {/* URL exacte de callback envoyée à GitHub */}
      {!loadingStatus && !status?.connected && effectiveCallbackUrl && (
        <div className="bg-[#111117] border border-[#302818] rounded-xl p-3 space-y-1.5 text-[10px]">
          <div className="flex items-center justify-between gap-2">
            <span className="text-gray-300 font-semibold">
              Authorization callback URL exacte à enregistrer dans GitHub (sans <code className="text-[#f5d77f]">/</code> final) :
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

      {/* Diagnostic non-secret des identifiants OAuth */}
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

      {/* Erreur réelle affichée sans masquer + bouton mode direct Android Chrome */}
      {(error || (!status?.connected && status?.oauthDiagnostics?.lastCallbackError?.message)) && (
        <div role="alert" className="bg-[#2a1515] border border-red-500/45 rounded-xl p-3 text-[11px] text-red-200 space-y-2">
          <div className="flex items-start gap-2">
            <AlertTriangle className="w-4 h-4 text-red-400 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <span>{error || status?.oauthDiagnostics?.lastCallbackError?.message}</span>
              {(errorCode || status?.oauthDiagnostics?.lastCallbackError?.code) && (
                <div className="text-[10px] text-red-300/80 font-mono">
                  Code : {errorCode || status?.oauthDiagnostics?.lastCallbackError?.code}
                  {!error && status?.oauthDiagnostics?.lastCallbackError?.at
                    ? ` • ${status.oauthDiagnostics.lastCallbackError.at.replace('T', ' ').slice(0, 19)} UTC`
                    : ''}
                </div>
              )}
            </div>
          </div>
          {isEmbeddedInIframe &&
            (errorCode === 'MISSING_NONCE_COOKIE' ||
              errorCode === 'NONCE_MISMATCH' ||
              status?.oauthDiagnostics?.lastCallbackError?.code === 'MISSING_NONCE_COOKIE' ||
              /cookie|popup/i.test(error || '')) && (
              <div className="flex flex-wrap items-center gap-2 pt-1">
                <a
                  href={typeof window !== 'undefined' ? `${window.location.origin}/deploy` : '/deploy'}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#d4af37] text-black font-bold text-[10px] hover:brightness-110 transition"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>Ouvrir dans un nouvel onglet (mode Android recommandé)</span>
                </a>
                <span className="text-[10px] text-gray-300">
                  Dans un onglet direct, les cookies GitHub deviennent 1re partie et ne sont plus bloqués par Android Chrome.
                </span>
              </div>
            )}
        </div>
      )}

      {/* Détails des 2 dépôts + permissions réelles + boutons Sync */}
      {status?.connected && (
        <div className="space-y-3">
          {permissions && (
            <div className="bg-[#121218] border border-[#2d2618] rounded-xl px-3.5 py-2.5 text-[10px] flex flex-wrap items-center gap-x-4 gap-y-1.5">
              <span className={permissions.accountMatchesOwner ? 'text-emerald-300 font-bold' : 'text-amber-300 font-bold'}>
                Identité /user : {permissions.login ? `@${permissions.login}` : 'Inconnue'}{' '}
                {permissions.accountMatchesOwner ? '(propriétaire vérifié)' : `(≠ @${expectedOwner})`}
              </span>
              {permissions.isFineGrainedOrAppToken ? (
                <span className="text-gray-300">
                  Type jeton : GitHub App / Fine-grained (droits lus par dépôt)
                </span>
              ) : (
                <>
                  <span className={permissions.hasRepoScope ? 'text-emerald-300' : 'text-red-300'}>
                    scope repo : {permissions.hasRepoScope ? 'OK' : 'Manquant'}
                  </span>
                  <span className={permissions.hasWorkflowScope ? 'text-emerald-300' : 'text-amber-300'}>
                    scope workflow : {permissions.hasWorkflowScope ? 'OK' : 'Manquant'}
                  </span>
                </>
              )}
            </div>
          )}

          {[repoInfo, androidRepoInfo]
            .filter((item): item is GitHubRepoInfo => item !== null)
            .map((info) => {
              const permLabel = !info.exists
                ? `INACCESSIBLE (${info.httpStatus ?? '404'})`
                : info.canPush
                  ? info.permissions?.admin
                    ? 'AUTORISÉ (admin)'
                    : info.permissions?.maintain
                      ? 'AUTORISÉ (maintain)'
                      : 'AUTORISÉ (push)'
                  : 'REFUSÉ (lecture seule)';
              return (
                <div key={info.fullName} className="bg-[#14141b] border border-[#2a2518] rounded-xl p-3.5 text-[11px] space-y-1.5">
                  <div className="flex items-center justify-between gap-2 flex-wrap">
                    <span className="font-bold text-white flex items-center gap-1.5">
                      {info.exists && info.canPush ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                      ) : (
                        <AlertTriangle className="w-3.5 h-3.5 text-red-400" />
                      )}
                      <span>{info.fullName}</span>
                      <span className="text-[9px] font-mono text-[#f5d77f] bg-[#211c10] px-1.5 py-0.5 rounded border border-[#d4af37]/30">
                        {info.branch}
                      </span>
                      <span className="text-[9px] text-gray-400">{info.private ? 'privé' : 'public'}</span>
                    </span>
                    <span className={`text-[10px] font-black ${info.exists && info.canPush ? 'text-emerald-300' : 'text-red-300'}`}>
                      ACCÈS ÉCRITURE : {permLabel}
                    </span>
                  </div>
                  {info.accessError && (
                    <div className="text-[10px] text-amber-200/90">{info.accessError}</div>
                  )}
                  {info.headSha && (
                    <div className="text-[10px] text-gray-300 font-mono flex flex-wrap items-center gap-2">
                      <span>
                        HEAD vérifié : <strong className="text-[#f5d77f]">{info.headSha.slice(0, 10)}</strong>
                      </span>
                      {info.headDate && <span>• {info.headDate.replace('T', ' ').slice(0, 19)} UTC</span>}
                      {info.headMessage && <span className="text-gray-400 truncate max-w-xs">• {info.headMessage}</span>}
                    </div>
                  )}
                </div>
              );
            })}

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
              disabled={syncingRepo !== null || !repoInfo || !repoInfo.exists || !repoInfo.canPush}
              className="flex items-center justify-center gap-2 bg-gradient-to-r from-[#f5d77f] via-[#d4af37] to-[#aa820a] hover:brightness-110 active:scale-95 disabled:opacity-50 text-black font-bold text-xs px-4 py-2.5 rounded-xl shadow-lg border border-[#fff2be]/40 shrink-0 transition-all"
            >
              {syncingRepo === 'DRABO73' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>{syncingRepo === 'DRABO73' ? 'Envoi DRABO73...' : 'Synchroniser DRABO73'}</span>
            </button>
            <button
              type="button"
              onClick={() => void handleSync('DRABO73-ANDROID')}
              disabled={syncingRepo !== null || !androidRepoInfo || !androidRepoInfo.exists || !androidRepoInfo.canPush}
              className="flex items-center justify-center gap-2 bg-[#1a1710] hover:bg-[#262115] active:scale-95 disabled:opacity-50 text-[#f5d77f] font-bold text-xs px-4 py-2.5 rounded-xl border border-[#d4af37]/50 shrink-0 transition-all"
            >
              {syncingRepo === 'DRABO73-ANDROID' ? <RefreshCw className="w-4 h-4 animate-spin" /> : <UploadCloud className="w-4 h-4" />}
              <span>{syncingRepo === 'DRABO73-ANDROID' ? 'Envoi Android...' : 'Sync DRABO73-ANDROID'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Preuve réelle de synchronisation (jamais "Synchronisation réussie" sans SHA vérifié en ligne) */}
      {syncResult && (
        <div
          className={`rounded-xl p-3.5 text-[11px] space-y-1.5 border ${
            isRealVerifiedSync
              ? 'bg-[#0e2019] border-emerald-500/45 text-emerald-100'
              : syncResult.syncStatus === 'NO_CHANGES'
                ? 'bg-[#1b180e] border-[#d4af37]/45 text-amber-100'
                : 'bg-[#2a1515] border-red-500/45 text-red-100'
          }`}
        >
          <div className="flex items-center gap-2 font-bold">
            {isRealVerifiedSync ? (
              <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            ) : (
              <AlertTriangle className="w-4 h-4 text-amber-300 shrink-0" />
            )}
            <span>
              {isRealVerifiedSync
                ? `Synchronisation réussie et vérifiée sur GitHub (${syncResult.repo}@${syncResult.branch})`
                : syncResult.syncStatus === 'NO_CHANGES'
                  ? 'Aucun nouveau commit créé : le dépôt GitHub est déjà identique aux fichiers locaux.'
                  : `Synchronisation non vérifiée — ne pas considérer comme publiée (${syncResult.repo}@${syncResult.branch})`}
            </span>
          </div>
          <div className="text-[10px] font-mono text-gray-200 flex flex-wrap items-center gap-2">
            <span>
              SHA commit : <strong className="text-[#f5d77f]">{syncResult.commitSha}</strong>
            </span>
            <span>• Fichiers : <strong>{syncResult.filesUploaded}</strong> / {syncResult.filesScanned}</span>
            <span>• Commit GitHub : <strong>{syncResult.commitExistsOnGitHub ? 'OUI' : 'NON'}</strong></span>
            <span>• Ref main alignée : <strong>{syncResult.refMatchesCommit ? 'OUI' : 'NON'}</strong></span>
            <a
              href={syncResult.commitUrl}
              target="_blank"
              rel="noreferrer"
              className="text-[#f5d77f] underline inline-flex items-center gap-1"
            >
              Vérifier sur GitHub <ExternalLink className="w-3 h-3" />
            </a>
          </div>
        </div>
      )}

      {/* Vérification réelle du déploiement Render en direct */}
      <div className="bg-[#111118] border border-[#2d2618] rounded-xl p-3.5 text-[11px] space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-bold text-white">
            <Server className="w-4 h-4 text-[#f5d77f]" />
            <span>Déploiement Render en direct</span>
            {renderStatus && (
              <span
                className={`text-[10px] font-black px-2 py-0.5 rounded border ${
                  renderStatus.deployState === 'V2_2_LIVE'
                    ? 'bg-emerald-950 text-emerald-300 border-emerald-500/50'
                    : renderStatus.deployState === 'V2_1_OUTDATED'
                      ? 'bg-amber-950 text-amber-300 border-amber-500/50'
                      : 'bg-red-950 text-red-300 border-red-500/50'
                }`}
              >
                {renderStatus.deployState === 'V2_2_LIVE'
                  ? 'V2.2 ACTIVE'
                  : renderStatus.deployState === 'V2_1_OUTDATED'
                    ? 'V2.1 (V2.2 EN ATTENTE)'
                    : renderStatus.deployState === 'UNREACHABLE'
                      ? 'INJOIGNABLE'
                      : 'REDÉPLOIEMENT / ERREUR'}
              </span>
            )}
          </div>
          <button
            type="button"
            onClick={() => void fetchRenderStatus()}
            disabled={checkingRender}
            className="flex items-center gap-1.5 bg-[#191922] hover:bg-[#23232e] text-[#f5d77f] font-bold text-[10px] px-2.5 py-1.5 rounded-lg border border-[#d4af37]/35 transition-all"
          >
            <RefreshCw className={`w-3 h-3 ${checkingRender ? 'animate-spin' : ''}`} />
            <span>{checkingRender ? 'Vérification...' : 'Vérifier Render'}</span>
          </button>
        </div>
        {renderStatus ? (
          <div className="text-[10px] text-gray-300 space-y-1">
            <div>{renderStatus.note}</div>
            <div className="font-mono text-gray-400 flex flex-wrap gap-x-3 gap-y-0.5">
              <span>/api/health : HTTP {renderStatus.healthHttpStatus ?? 'err'}</span>
              <span>/api/lab/sources-status : HTTP {renderStatus.sourcesHttpStatus ?? 'err'}</span>
              {renderStatus.liveVersion && <span>version : {renderStatus.liveVersion}</span>}
              {renderStatus.matchesLoaded !== null && <span>matchs : {renderStatus.matchesLoaded}</span>}
              <span>vérifié : {renderStatus.checkedAt.replace('T', ' ').slice(0, 19)} UTC</span>
            </div>
          </div>
        ) : (
          <div className="text-[10px] text-gray-400">
            Aucun contrôle Render effectué pour le moment.
          </div>
        )}
      </div>
    </div>
  );
}
