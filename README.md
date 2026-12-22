# DRABO73 VIP PRONOS V4.0.0 - Full-Stack Render (`server.ts` en Production)

Application officielle **DRABO73 VIP PRONOS**.
Devise : **« LA CONFIANCE RESTE »**.

## Dépôt GitHub
https://github.com/arondrabo5-arch/DRABO73 (branche `main`)

## Configuration Render (Settings & Environment)
- **Build Command** : `npm install && npm run build`
- **Start Command** : `npx tsx server.ts` *(ou `npm start` qui lance `tsx server.ts` ; `server.js` reste un relais de compatibilité vers `server.ts`)*
- **Variables d'environnement sur Render** :
  - `FOOTBALL_DATA_API_KEY` : votre clé secrète `football-data.org` v4 (32 caractères hexadécimaux, sans guillemets ni espaces)
  - `OWNER_EMAIL` : e-mail du Propriétaire **DRABO ARON / ARON73** (VIP ADMIN À VIE sans paiement, non exposé sur les routes publiques)
  - `OWNER_WALLET_PHONE` : numéro portefeuille Orange/Moov Money du Propriétaire (non exposé sur les routes publiques)
  - `OWNER_ACCESS_CODE` : code secret Propriétaire **obligatoire** configuré sur Render (aucune création automatique du compte ADMIN sans ce code)
  - `DATA_DIR` : répertoire persistant de stockage VIP (par défaut `./data`, hors `/tmp`)
  - `SESSION_SECRET` *(optionnel)* : secret HMAC persistant pour conserver la session Bearer ADMIN après redémarrage Render

## Affichage & Routage (`server.ts`)
- `GET /` (et toutes les routes frontend `/matches`, `/analyses`, `/pronos`, `/history`, `/bankroll`, `/vip`, `/settings`, `/support`) : sert l'interface React compilée (`dist/index.html` ou `dist/public/index.html`) via fallback SPA.
- `GET /api/health` : JSON de santé et diagnostic serveur (`server: "server.ts"`, `entrypoint: "server.ts"`).
- `GET /api/status` : Statut global, clé `FOOTBALL_DATA_API_KEY` et statut Propriétaire (`ownerConfigured: true` uniquement si `OWNER_ACCESS_CODE` est configuré).
- `GET /api/matches` : Matchs officiels du jour (`football-data.org` v4).
- `GET /api/matches/upcoming` : Matchs officiels à venir (7 jours).
- `GET /api/matches/history` : Historique réel des 14 derniers jours (deux fenêtres de 7 jours).
- `GET /api/football-diagnostic` : Diagnostic détaillé API `football-data.org` v4.
- `GET /api/analyses` & `GET /api/analyses/:matchId` : Analyses **Poisson** calculées strictement sur les **5 derniers matchs terminés réels** de chaque équipe (`1X`, `X2`, `12`, 3 scores exacts, 1ère MT, Attaque/Milieu/Défense ; zéro donnée inventée).
- `POST /api/vip/owner-verify`, `GET /api/vip/owner-status`, `POST/GET /api/owner/verify` & `POST/GET /api/owner/access` : Authentification sécurisée côté serveur pour **DRABO ARON / ARON73** (`ADMIN`, **VIP À VIE** `ADMIN_LIFETIME`, `vipLifetime: true`, `vipActiveUntil: null`, `paymentBypassed: true`, `requiresPayment: false`, avec jeton Bearer signé).
- `GET /api/vip/coupons` : Coupons **Sécurité, Duo et Trio** dérivés des matchs réels `football-data.org` v4 (débloqués gratuitement sans paiement pour le Propriétaire authentifié ou un membre VIP actif).
- `POST /api/vip/activate-code` : Validation des codes VIP personnels émis par l'administrateur (rôle `USER` uniquement, aucun code universel public).
- `POST /api/vip/subscribe` : Souscription Orange Money / Moov Money FCFA avec validation manuelle par l'administrateur.
- `GET /api/vip/subscriptions` & `POST /api/vip/admin/approve` : Administration Propriétaire protégée par jeton Bearer.

## Déploiement & Archives officielles V4.0.0
- **Serveur + Web** : `DRABO73-SERVEUR-WEB-V4.0.0.zip` (inclut `render.yaml`, `.node-version`, `.github/workflows/server-web-ci.yml`, `.github/workflows/android-apk.yml`, `server.ts`, `server.js`, `services/`, `src/`, `public/`, guides d'installation).
- **Application Android (63 fichiers)** : `DRABO73-ANDROID-V4.0.0.zip`
  - Package : `com.drabo73.vip.pronos`
  - Version : `4.0.0` (`versionCode = 10`)
  - Compatibilité : Android 7 à Android 14+ (Android 12 API 31+ supporté, `targetSdk = 34`)
  - Compilation APK automatique sur GitHub Actions : `.github/workflows/android-apk.yml` (présent aussi bien dans `arondrabo5-arch/DRABO73` que dans le dépôt Android dédié `https://github.com/arondrabo5-arch/DRABO73-ANDROID` via `DRABO73-ANDROID-V4.0.0.zip`).
