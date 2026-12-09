# DRABO73 VIP PRONOS V4.0.0

Application football en français, interface noire et or, fuseau horaire `Africa/Ouagadougou`.

## Démarrage

- Runtime : Node.js 24
- Entrée serveur : `server.js`
- Installation : `npm install`
- Démarrage : `npm start`
- Tests : `npm test`

Le test vérifie la syntaxe du serveur, les scripts JavaScript de l'interface et les routes API principales avec les secrets désactivés.

## Variables Render

Configurer les variables dans **Render → DRABO73 → Environment**. Ne jamais mettre les secrets dans GitHub.

| Nom | Obligatoire | Utilité |
|---|---|---|
| `FOOTBALL_DATA_API_KEY` | Oui | Clé football-data.org API V4 |
| `OWNER_ACCESS_CODE` | Oui pour l'ADMIN | Code privé choisi par le propriétaire |
| `OWNER_TOKEN_SECRET` | Oui pour l'ADMIN | Secret long et aléatoire pour signer les sessions |
| `OWNER_EMAIL` | Non | Adresse affichée dans la session propriétaire |

L'accès ADMIN n'est déclaré configuré que si `OWNER_ACCESS_CODE` et `OWNER_TOKEN_SECRET` sont tous les deux présents. Après modification des variables, redéployer le service Render.

## Routes principales

- `GET /api/status` : état du serveur et présence des variables (sans exposer les secrets).
- `GET /api/health` : contrôle de santé.
- `GET /api/matches` : matchs du jour.
- `GET /api/matches/upcoming` : matchs à venir.
- `GET /api/matches/history` : résultats terminés récents.
- `GET /api/analyses?limit=5` : liste de matchs réels.
- `GET /api/analyses/:matchId` : analyse Poisson calculée uniquement si cinq matchs terminés valides sont disponibles pour chaque équipe.
- `POST /api/owner/access` : connexion propriétaire avec JSON `{"code":"..." }`.
- `GET /api/vip/owner-status` : état ADMIN avec jeton Bearer valide.
- `GET /api/vip/plans` : tarifs Orange Money / Moov Money, sans validation automatique.

Les analyses sont des estimations statistiques, jamais des garanties. Les données non fournies par football-data.org ne sont pas inventées.
