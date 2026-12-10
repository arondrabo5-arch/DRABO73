
import express, { Request, Response, NextFunction } from "express";
import crypto from "crypto";
import dotenv from "dotenv";
import cors from "cors";

dotenv.config();

const app = express();
const PORT = Number(process.env.PORT) || 3000;

const API_BASE = "https://api.football-data.org/v4";
const TIMEZONE = "Africa/Ouagadougou";

const FOOTBALL_TOKEN = (
  process.env.FOOTBALL_DATA_API_KEY ||
  process.env.FOOTBALL_TOKEN ||
  ""
).trim();

const OWNER_ACCESS_CODE = (
  process.env.OWNER_ACCESS_CODE ||
  process.env.ADMIN_SECRET_KEY ||
  ""
).trim();

const OWNER_TOKEN_SECRET = (
  process.env.OWNER_TOKEN_SECRET ||
  process.env.ADMIN_TOKEN_SECRET ||
  ""
).trim();

const OWNER_EMAIL = (process.env.OWNER_EMAIL || "")
  .trim()
  .toLowerCase();

type AnyObject = Record<string, any>;

// Masque les scores incoherents renvoyes pour les matchs pas encore commences.
function sanitizeScheduledMatch(match: AnyObject): AnyObject {
  if (match.status !== "TIMED" && match.status !== "SCHEDULED") return match;
  return {
    ...match,
    score: {
      ...(match.score || {}),
      winner: null,
      fullTime: { home: null, away: null },
      halfTime: { home: null, away: null }
    }
  };
}

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// DATE OFFICIELLE BURKINA FASO
function localDate(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

// AJOUT DE JOURS
function addDays(date: string, days: number): string {
  const d = new Date(`${date}T12:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

// VALIDATION ID
function validId(value: string): boolean {
  return /^\d+$/.test(value);
}

// COMPARAISON SECURISEE
function safeEqual(a: string, b: string): boolean {
  const aa = Buffer.from(a);
  const bb = Buffer.from(b);

  return (
    aa.length === bb.length &&
    crypto.timingSafeEqual(aa, bb)
  );
}

// CONFIGURATION ADMIN
function ownerConfigured(): boolean {
  return Boolean(OWNER_ACCESS_CODE && OWNER_TOKEN_SECRET);
}

// GESTION ERREURS
function handleError(res: Response, error: unknown): void {
  const message =
    error instanceof Error
      ? error.message
      : "Erreur serveur inconnue";

  console.error("[DRABO73]", message);

  const upstream429 = /football-data\\.org HTTP 429/i.test(message);
  const retryMatch = message.match(/retry(?:-after)?[^0-9]*(\\d+)/i);
  const retrySeconds = retryMatch ? Number(retryMatch[1]) : 60;
  res.status(upstream429 ? 429 : 502).json({
    status: "ERROR",
    message: upstream429
      ? `Limite football-data.org atteinte. Réessayez dans environ ${retrySeconds} secondes. Les données officielles déjà en cache restent utilisables.`
      : message,
    retryAfterSeconds: upstream429 ? retrySeconds : undefined
  });
}

// CREATION TOKEN ADMIN
function createOwnerToken(payload: AnyObject): string {
  const header = Buffer.from(
    JSON.stringify({
      alg: "HS256",
      typ: "JWT"
    })
  ).toString("base64url");

  const body = Buffer.from(
    JSON.stringify({
      ...payload,
      exp: Math.floor(Date.now() / 1000) +
        30 * 24 * 60 * 60
    })
  ).toString("base64url");

  const signature = crypto
    .createHmac("sha256", OWNER_TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");

  return `${header}.${body}.${signature}`;
}

// VERIFICATION TOKEN ADMIN
function verifyOwnerToken(token: string): boolean {
  if (!ownerConfigured()) return false;

  const parts = token.split(".");

  // Compatibilite avec les anciens jetons emis par server.js (payload.signature).
  // Le secret reste exclusivement cote serveur et la signature est verifiee avant lecture.
  if (parts.length === 2) {
    const [legacyBody, legacySignature] = parts;
    const expectedLegacySignature = crypto
      .createHmac("sha256", OWNER_TOKEN_SECRET)
      .update(legacyBody)
      .digest("hex");

    if (!safeEqual(legacySignature, expectedLegacySignature)) return false;

    try {
      const legacyPayload = JSON.parse(
        Buffer.from(legacyBody, "base64url").toString("utf8")
      );

      return (
        legacyPayload.role === "owner" &&
        legacyPayload.vip === true &&
        legacyPayload.vipLifetime === true &&
        Number(legacyPayload.exp) > Math.floor(Date.now() / 1000)
      );
    } catch {
      return false;
    }
  }

  if (parts.length !== 3) return false;

  const [header, body, signature] = parts;
  const expected = crypto
    .createHmac("sha256", OWNER_TOKEN_SECRET)
    .update(`${header}.${body}`)
    .digest("base64url");

  if (!safeEqual(signature, expected)) return false;

  try {
    const payload = JSON.parse(
      Buffer.from(body, "base64url").toString("utf8")
    );

    return (
      payload.role === "owner" &&
      Number(payload.exp) > Math.floor(Date.now() / 1000)
    );
  } catch {
    return false;
  }
}

// VERIFICATION ADMIN
function isOwner(req: Request): boolean {
  const authorization = req.headers.authorization || "";

  if (!authorization.startsWith("Bearer ")) {
    return false;
  }

  return verifyOwnerToken(
    authorization.slice(7).trim()
  );
}

// PROTECTION ADMIN
function requireOwner(
  req: Request,
  res: Response,
  next: NextFunction
): void {
  if (!isOwner(req)) {
    res.status(401).json({
      status: "ERROR",
      message: "Accès ADMIN refusé"
    });
    return;
  }

  next();
}

// ACCUEIL WEB : afficher l'interface de l'application.
app.get("/", (_req, res) => {
  res.sendFile("index.html", {
    root: `${process.cwd()}/public`,
    headers: { "Cache-Control": "no-cache" }
  });
});

// HEALTH
app.get("/health", (_req, res) => {
  res.json({ status: "OK" });
});

app.get("/api/health", (_req, res) => {
  res.json({
    status: "OK",
    backendEntry: "server.ts",
    inclusiveDates: true,
    timestamp: new Date().toISOString()
  });
});

// STATUT
app.get("/api/status", (_req, res) => {
  res.json({
    status: "OK",
    app: "DRABO73 VIP PRONOS",
    version: "4.0.0",
    backendEntry: "server.ts",
    inclusiveDates: true,
    timezone: TIMEZONE,
    date: localDate(),
    footballTokenConfigured: Boolean(FOOTBALL_TOKEN),
    ownerConfigured: ownerConfigured()
  });
});

// CACHE EN MEMOIRE POUR LIMITER LES APPELS ET EVITER HTTP 429
const footballCache = new Map<string, { data: AnyObject; expiresAt: number }>();
const footballInFlight = new Map<string, Promise<AnyObject>>();

function footballCacheTtl(path: string): number {
  const parts = path.split("/");
  if (parts.length === 4 && parts[1] === "teams" && /^\d+$/.test(parts[2]) && parts[3] === "matches") return 6 * 60 * 60 * 1000;
  if (path === "/competitions") return 6 * 60 * 60 * 1000;
  if (path.startsWith("/matches/")) return 60 * 1000;
  if (path === "/matches") return 60 * 1000;
  return 30 * 1000;
}

// LIMITEUR GLOBAL : une seule requête externe à la fois, au maximum 9 par minute.
let footballQueue: Promise<void> = Promise.resolve();
let nextFootballRequestAt = 0;
let footballBlockedUntil = 0;

async function waitForFootballSlot(): Promise<void> {
  let release!: () => void;
  const previous = footballQueue;
  footballQueue = new Promise<void>(resolve => { release = resolve; });
  await previous;
  try {
    const allowedAt = Math.max(nextFootballRequestAt, footballBlockedUntil);
    const delay = Math.max(0, allowedAt - Date.now());
    if (delay > 0) await new Promise(resolve => setTimeout(resolve, delay));
    nextFootballRequestAt = Date.now() + 6500;
  } finally {
    release();
  }
}

// REQUETE FOOTBALL-DATA.ORG AVEC CACHE ET REUTILISATION DES REQUETES SIMULTANEES
async function footballRequest(
  path: string,
  query: Record<string, string> = {}
): Promise<AnyObject> {
  if (!FOOTBALL_TOKEN) {
    throw new Error("Clé football-data.org absente dans les variables Render");
  }

  const url = new URL(`${API_BASE}${path}`);
  for (const [key, value] of Object.entries(query)) url.searchParams.set(key, value);
  const cacheKey = url.toString();
  const now = Date.now();
  const cached = footballCache.get(cacheKey);

  if (cached && cached.expiresAt > now) return cached.data;
  const pending = footballInFlight.get(cacheKey);
  if (pending) return pending;

  const request = (async (): Promise<AnyObject> => {
    await waitForFootballSlot();
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 20000);
    try {
      const response = await fetch(url, {
        headers: { "X-Auth-Token": FOOTBALL_TOKEN },
        signal: controller.signal
      });
      const text = await response.text();
      let data: AnyObject;
      try { data = text ? JSON.parse(text) : {}; }
      catch { data = { message: text }; }

      if (!response.ok) {
        if (response.status === 429) {
          const retryAfter = Number(response.headers.get("retry-after") || 60);
          footballBlockedUntil = Date.now() + Math.max(1, retryAfter) * 1000;
          // Le cache périmé n'est utilisé qu'en secours pendant une limitation explicite.
          if (cached) {
            console.warn("[DRABO73] HTTP 429 : réutilisation du dernier résultat officiel en cache.");
            return cached.data;
          }
          throw new Error(`football-data.org HTTP 429: limite atteinte. Réessayez dans ${Math.max(1, retryAfter)} secondes.`);
        }
        throw new Error(`football-data.org HTTP ${response.status}: ${data.message || response.statusText}`);
      }

      footballCache.set(cacheKey, { data, expiresAt: Date.now() + footballCacheTtl(path) });
      return data;
    } finally {
      clearTimeout(timeout);
      footballInFlight.delete(cacheKey);
    }
  })();

  footballInFlight.set(cacheKey, request);
  return request;
}

// DIAGNOSTIC FOOTBALL
app.get("/api/football-diagnostic", async (_req, res) => {
  try {
    const data = await footballRequest("/competitions");

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      tokenConfigured: true,
      competitionsReturned:
        Array.isArray(data.competitions)
          ? data.competitions.length
          : 0
    });
  } catch (error) {
    handleError(res, error);
  }
});

// MATCHS DU JOUR
app.get("/api/matches", async (req, res) => {
  try {
    const date = String(req.query.date || localDate());

    if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) {
      res.status(400).json({
        status: "ERROR",
        message: "Date invalide. Format attendu YYYY-MM-DD"
      });
      return;
    }

    // football-data.org V4 traite dateTo comme une borne exclusive.
    // Ajouter un jour pour inclure toute la date demandée.
    const endExclusive = addDays(date, 1);
    const data = await footballRequest("/matches", {
      dateFrom: date,
      dateTo: endExclusive
    });

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      date,
      dateFrom: date,
      dateTo: date,
      total:
        data.resultSet?.count ??
        data.matches?.length ??
        0,
      matches: (data.matches || []).map(sanitizeScheduledMatch)
    });
  } catch (error) {
    handleError(res, error);
  }
});

// MATCHS A VENIR
app.get("/api/matches/upcoming", async (_req, res) => {
  try {
    const from = localDate();
    const to = addDays(from, 7);

    const data = await footballRequest("/matches", {
      dateFrom: from,
      dateTo: to
    });

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      dateFrom: from,
      dateTo: to,
      total: data.matches?.length || 0,
      matches: (data.matches || []).map(sanitizeScheduledMatch)
    });
  } catch (error) {
    handleError(res, error);
  }
});

// HISTORIQUE MATCHS TERMINES
app.get("/api/matches/history", async (_req, res) => {
  try {
    const to = localDate();
    const from = addDays(to, -7);

    const data = await footballRequest("/matches", {
      dateFrom: from,
      dateTo: addDays(to, 1),
      status: "FINISHED"
    });

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      dateFrom: from,
      dateTo: to,
      total: data.matches?.length || 0,
      matches: (data.matches || []).map(sanitizeScheduledMatch)
    });
  } catch (error) {
    handleError(res, error);
  }
});

// MATCHS PAR PERIODE
app.get("/api/matches/period", async (req, res) => {
  try {
    const from = String(req.query.from || "");
    const to = String(req.query.to || "");

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      from > to
    ) {
      res.status(400).json({
        status: "ERROR",
        message: "Dates from et to invalides"
      });
      return;
    }

    const data = await footballRequest("/matches", {
      dateFrom: from,
      dateTo: addDays(to, 1)
    });

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      dateFrom: from,
      dateTo: to,
      total: data.matches?.length || 0,
      matches: (data.matches || []).map(sanitizeScheduledMatch)
    });
  } catch (error) {
    handleError(res, error);
  }
});

// MATCH PAR ID
app.get("/api/matches/:id", async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      res.status(400).json({
        status: "ERROR",
        message: "ID invalide"
      });
      return;
    }

    const data = await footballRequest(
      `/matches/${req.params.id}`
    );

    res.json({
      status: "OK",
      match: sanitizeScheduledMatch(data)
    });
  } catch (error) {
    handleError(res, error);
  }
});

// MATCHS D'UNE EQUIPE
app.get("/api/teams/:id/matches", async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      res.status(400).json({
        status: "ERROR",
        message: "ID invalide"
      });
      return;
    }

    const data = await footballRequest(
      `/teams/${req.params.id}/matches`,
      {
        status: "FINISHED",
        limit: "20"
      }
    );

    res.json({
      status: "OK",
      total: data.matches?.length || 0,
      matches: (data.matches || []).map(sanitizeScheduledMatch)
    });
  } catch (error) {
    handleError(res, error);
  }
});

// INFORMATIONS EQUIPE
app.get("/api/teams/:id", async (req, res) => {
  try {
    if (!validId(req.params.id)) {
      res.status(400).json({
        status: "ERROR",
        message: "ID invalide"
      });
      return;
    }

    const data = await footballRequest(
      `/teams/${req.params.id}`
    );

    res.json({
      status: "OK",
      team: data
    });
  } catch (error) {
    handleError(res, error);
  }
});

// COMPETITIONS
app.get("/api/competitions", async (_req, res) => {
  try {
    const data = await footballRequest("/competitions");

    res.json({
      status: "OK",
      competitions: data.competitions || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

// CLASSEMENTS
app.get(
  "/api/competitions/:id/standings",
  async (req, res) => {
    try {
      const data = await footballRequest(
        `/competitions/${encodeURIComponent(req.params.id)}/standings`
      );

      res.json({
        status: "OK",
        ...data
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// MATCHS D'UNE COMPETITION
app.get(
  "/api/competitions/:id/matches",
  async (req, res) => {
    try {
      const data = await footballRequest(
        `/competitions/${encodeURIComponent(req.params.id)}/matches`
      );

      res.json({
        status: "OK",
        ...data
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// VERIFICATION ADMIN
function verifyOwnerCode(
  code: string,
  res: Response
): boolean {
  if (!ownerConfigured()) {
    res.status(503).json({
      status: "ERROR",
      message: "Configuration ADMIN absente dans Render"
    });
    return false;
  }

  if (!safeEqual(code, OWNER_ACCESS_CODE)) {
    res.status(401).json({
      status: "ERROR",
      message: "Code ADMIN incorrect"
    });
    return false;
  }

  return true;
}

// CONNEXION ADMIN
app.post("/api/owner/verify", (req, res) => {
  const code = String(
    req.body?.code ||
    req.body?.accessCode ||
    req.body?.ownerAccessCode ||
    req.body?.ownerCode ||
    req.body?.passcode ||
    req.body?.password ||
    ""
  ).trim();

  if (!verifyOwnerCode(code, res)) return;

  const token = createOwnerToken({
    role: "owner",
    owner: true,
    email: OWNER_EMAIL || undefined,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    analysis: true,
    couponsUnlocked: true,
    paymentRequired: false
  });

  res.json({
    status: "OK",
    role: "ADMIN",
    owner: true,
    isOwner: true,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    paymentRequired: false,
    token
  });
});

// ACCES PROPRIETAIRE
app.post("/api/owner/access", (req, res) => {
  const code = String(
    req.body?.code ||
    req.body?.accessCode ||
    req.body?.ownerAccessCode ||
    req.body?.ownerCode ||
    req.body?.password ||
    ""
  ).trim();

  if (!verifyOwnerCode(code, res)) return;

  const token = createOwnerToken({
    role: "owner",
    owner: true,
    isOwner: true,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    analysis: true,
    couponsUnlocked: true,
    paymentRequired: false
  });

  res.json({
    status: "OK",
    role: "ADMIN",
    owner: true,
    isOwner: true,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    paymentRequired: false,
    token
  });
});

// COMPATIBILITE ANDROID : anciennes routes VIP proprietaire.
// Elles reutilisent exactement la meme verification securisee que /api/owner/verify.
app.post("/api/vip/owner-verify", (req, res) => {
  const code = String(
    req.body?.code ||
    req.body?.accessCode ||
    req.body?.ownerAccessCode ||
    req.body?.passcode ||
    req.body?.password ||
    ""
  );

  if (!verifyOwnerCode(code, res)) return;

  const token = createOwnerToken({
    role: "owner",
    owner: true,
    email: OWNER_EMAIL || undefined,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    analysis: true,
    couponsUnlocked: true,
    paymentRequired: false
  });

  res.setHeader("Cache-Control", "no-store");
  res.json({
    status: "OK",
    verified: true,
    role: "ADMIN",
    owner: true,
    isOwner: true,
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    paymentRequired: false,
    token
  });
});

app.get("/api/vip/owner-status", requireOwner, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    status: "OK",
    verified: true,
    role: "ADMIN",
    owner: true,
    isOwner: true,
    memberType: "OWNER",
    vip: true,
    vipStatus: "ACTIVE",
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    paymentRequired: false,
    analysis: true,
    couponsUnlocked: true
  });
});

// Variante POST pour les clients Android qui interrogent le statut en POST.
app.post("/api/vip/owner-status", requireOwner, (_req, res) => {
  res.setHeader("Cache-Control", "no-store");
  res.json({
    status: "OK",
    verified: true,
    role: "ADMIN",
    owner: true,
    isOwner: true,
    memberType: "OWNER",
    vip: true,
    vipStatus: "ACTIVE",
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    paymentRequired: false,
    analysis: true,
    couponsUnlocked: true
  });
});

// VERIFICATION ACCES PROPRIETAIRE
app.get(
  "/api/owner/access",
  requireOwner,
  (_req, res) => {
    res.json({
      status: "OK",
      role: "ADMIN",
      owner: true,
      isOwner: true,
      vip: true,
      vipPlan: "ADMIN_LIFETIME",
      vipLifetime: true,
      paymentRequired: false
    });
  }
);

app.get(
  "/api/owner/verify",
  requireOwner,
  (_req, res) => {
    res.json({
      status: "OK",
      verified: true,
      isOwner: true,
      role: "ADMIN",
      vipLifetime: true
    });
  }
);

// OUTILS STATISTIQUES POISSON — DONNEES REELLES UNIQUEMENT
function poissonProbability(lambda: number, goals: number): number {
  if (!Number.isFinite(lambda) || lambda < 0) return 0;
  let factorial = 1;
  for (let i = 2; i <= goals; i++) factorial *= i;
  return Math.exp(-lambda) * Math.pow(lambda, goals) / factorial;
}

function roundedPercentages(values: number[]): number[] {
  const raw = values.map(v => Math.max(0, v) * 100);
  const floors = raw.map(Math.floor);
  const remaining = 100 - floors.reduce((a, b) => a + b, 0);
  const order = raw.map((v, i) => ({ i, fraction: v - floors[i] })).sort((a, b) => b.fraction - a.fraction);
  for (let i = 0; i < remaining; i++) floors[order[i % order.length].i]++;
  return floors;
}

async function lastFiveFinishedMatches(teamId: number): Promise<AnyObject[]> {
  const data = await footballRequest('/teams/' + teamId + '/matches', { status: 'FINISHED', limit: '20' });
  const now = Date.now();
  const unique = new Map<number, AnyObject>();
  for (const match of (Array.isArray(data.matches) ? data.matches : [])) {
    const id = Number(match.id);
    const date = Date.parse(match.utcDate || '');
    const home = match.score?.fullTime?.home;
    const away = match.score?.fullTime?.away;
    if (Number.isInteger(id) && id > 0 && match.status === 'FINISHED' && Number.isFinite(date) && date <= now && Number.isInteger(home) && Number.isInteger(away)) unique.set(id, match);
  }
  return [...unique.values()].sort((a, b) => Date.parse(b.utcDate) - Date.parse(a.utcDate)).slice(0, 5);
}

function summarizeTeamForm(matches: AnyObject[], teamId: number) {
  let scored = 0;
  let conceded = 0;
  for (const match of matches) {
    const homeId = Number(match.homeTeam?.id);
    const awayId = Number(match.awayTeam?.id);
    const homeGoals = match.score.fullTime.home as number;
    const awayGoals = match.score.fullTime.away as number;
    if (homeId === teamId) { scored += homeGoals; conceded += awayGoals; }
    else if (awayId === teamId) { scored += awayGoals; conceded += homeGoals; }
  }
  return { matches: matches.length, goalsScored: scored, goalsConceded: conceded, goalsScoredAverage: scored / matches.length, goalsConcededAverage: conceded / matches.length };
}

async function buildMatchAnalysis(match: AnyObject): Promise<AnyObject> {
  const homeId = Number(match.homeTeam?.id);
  const awayId = Number(match.awayTeam?.id);
  if (!Number.isInteger(homeId) || !Number.isInteger(awayId) || homeId <= 0 || awayId <= 0) return { matchId: match.id, available: false, message: 'Identifiants des équipes indisponibles.' };
  const results = await Promise.all([lastFiveFinishedMatches(homeId), lastFiveFinishedMatches(awayId)]);
  const homeMatches = results[0];
  const awayMatches = results[1];
  if (homeMatches.length < 5 || awayMatches.length < 5) return { matchId: match.id, available: false, message: 'Données insuffisantes : 5 matchs réellement terminés sont nécessaires pour chaque équipe.', sample: { home: homeMatches.length, away: awayMatches.length } };
  const homeForm = summarizeTeamForm(homeMatches, homeId);
  const awayForm = summarizeTeamForm(awayMatches, awayId);
  const lambdaHome = (homeForm.goalsScoredAverage + awayForm.goalsConcededAverage) / 2;
  const lambdaAway = (awayForm.goalsScoredAverage + homeForm.goalsConcededAverage) / 2;
  const matrix: { home: number; away: number; probability: number }[] = [];
  for (let h = 0; h <= 6; h++) for (let a = 0; a <= 6; a++) matrix.push({ home: h, away: a, probability: poissonProbability(lambdaHome, h) * poissonProbability(lambdaAway, a) });
  const total = matrix.reduce((sum, item) => sum + item.probability, 0);
  if (!Number.isFinite(total) || total <= 0) return { matchId: match.id, available: false, message: 'Calcul statistique indisponible.' };
  const sumWhere = (test: (x: { home: number; away: number; probability: number }) => boolean) => matrix.filter(test).reduce((sum, x) => sum + x.probability, 0) / total;
  const [p1, pn, p2] = roundedPercentages([sumWhere(x => x.home > x.away), sumWhere(x => x.home === x.away), sumWhere(x => x.home < x.away)]);
  const over15 = sumWhere(x => x.home + x.away >= 2);
  const over25 = sumWhere(x => x.home + x.away >= 3);
  const btts = sumWhere(x => x.home > 0 && x.away > 0);
  const exactScores = [...matrix].sort((a, b) => b.probability - a.probability).slice(0, 3).map(x => ({ score: String(x.home) + '-' + String(x.away), probability: Math.round(x.probability / total * 1000) / 10 }));
  return { matchId: match.id, available: true, source: 'football-data.org API V4', method: 'Poisson — 5 derniers matchs FINISHED par équipe', sample: { home: 5, away: 5 }, form: { home: homeForm, away: awayForm }, expectedGoals: { home: Math.round(lambdaHome * 100) / 100, away: Math.round(lambdaAway * 100) / 100 }, probabilities: { '1': p1, 'N': pn, '2': p2, '1X': p1 + pn, 'X2': pn + p2, '12': p1 + p2, over15: Math.round(over15 * 100), over25: Math.round(over25 * 100), bothTeamsToScore: Math.round(btts * 100) }, exactScores, warning: 'Estimations statistiques, jamais des garanties.' };
}

// LISTE DES MATCHS REELS A ANALYSER (aucun calcul massif au chargement)
app.get('/api/analyses', async (req, res) => {
  try {
    const from = localDate();
    const to = addDays(from, 7);
    const data = await footballRequest('/matches', { dateFrom: from, dateTo: to });
    const matches = (Array.isArray(data.matches) ? data.matches : [])
      .filter((match: AnyObject) => match.homeTeam?.id && match.awayTeam?.id)
      .map((match: AnyObject) => ({
        ...sanitizeScheduledMatch(match),
        analysisUrl: `/api/analyses/${match.id}`
      }));
    res.json({
      status: 'OK',
      source: 'football-data.org API V4',
      dateFrom: from,
      dateTo: to,
      total: matches.length,
      matches,
      note: 'Liste officielle uniquement. Le calcul Poisson est lancé uniquement pour le match sélectionné.'
    });
  } catch (error) { handleError(res, error); }
});

// ANALYSE D'UN MATCH PAR ID
app.get('/api/analyses/:matchId', async (req, res) => {
  try {
    if (!validId(req.params.matchId)) { res.status(400).json({ status: 'ERROR', message: 'ID de match invalide' }); return; }
    const match = await footballRequest('/matches/' + req.params.matchId);
    const analysis = await buildMatchAnalysis(match);
    res.json({ status: 'OK', match: sanitizeScheduledMatch(match), analysis });
  } catch (error) { handleError(res, error); }
});


// ACTUALITES FOOTBALL EN FRANCAIS — SOURCE DISTINCTE DES DONNEES DE MATCHS
let newsCache: { items: AnyObject[]; expiresAt: number } | null = null;
let newsRetryAfterAt = 0;
function decodeNewsXml(value: string): string {
  return value.replace(/<!\[CDATA\[([\s\S]*?)\]\]>/g, "$1")
    .replace(/&amp;/g, "&").replace(/&quot;/g, '"')
    .replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">").replace(/&#(\d+);/g, (_m, n) => String.fromCodePoint(Number(n)));
}
function newsXmlTag(block: string, tag: string): string {
  const match = block.match(new RegExp("<" + tag + "(?:\\s[^>]*)?>([\\s\\S]*?)</" + tag + ">", "i"));
  return match ? decodeNewsXml(match[1]).trim() : "";
}
function newsXmlSourceUrl(block: string): string {
  const match = block.match(/<source[^>]*url=["']([^"']+)["'][^>]*>/i);
  return match ? decodeNewsXml(match[1]).trim() : "";
}
app.get("/api/news", async (_req, res) => {
  const now = Date.now();
  if (newsCache && newsCache.expiresAt > now) {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ status: "OK", source: "Google Actualités RSS", language: "fr", cached: true, articles: newsCache.items });
    return;
  }

  // Evite les appels répétés pendant une limitation temporaire de Google Actualités.
  if (now < newsRetryAfterAt && newsCache) {
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ status: "OK", source: "Google Actualités RSS", language: "fr", cached: true, stale: true, articles: newsCache.items });
    return;
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 12000);
    let xml = "";
    try {
      const response = await fetch("https://news.google.com/rss/search?q=football&hl=fr&gl=BF&ceid=BF:fr", {
        headers: { "User-Agent": "DRABO73-VIP-PRONOS/4.0" }, signal: controller.signal
      });
      if (!response.ok) {
        if (response.status === 429) newsRetryAfterAt = Date.now() + 5 * 60 * 1000;
        throw new Error("Flux actualités indisponible (HTTP " + response.status + ")");
      }
      xml = await response.text();
    } finally { clearTimeout(timeout); }

    const items = [...xml.matchAll(/<item(?:\s[^>]*)?>([\s\S]*?)<\/item>/gi)].slice(0, 20).map(match => {
      const block = match[1];
      return { title: newsXmlTag(block, "title"), url: newsXmlTag(block, "link"),
        publishedAt: newsXmlTag(block, "pubDate"), source: newsXmlTag(block, "source") || "Google Actualités",
        sourceUrl: newsXmlSourceUrl(block) };
    }).filter(item => item.title && /^https?:\/\//i.test(item.url));
    if (!items.length) throw new Error("Aucun article disponible dans le flux actuellement.");

    newsCache = { items, expiresAt: Date.now() + 10 * 60 * 1000 };
    newsRetryAfterAt = 0;
    res.setHeader("Cache-Control", "public, max-age=300");
    res.json({ status: "OK", source: "Google Actualités RSS", language: "fr", cached: false, articles: items });
  } catch (error) {
    // En cas de panne ou de HTTP 429, afficher les derniers articles reçus plutôt qu'une page vide.
    if (newsCache) {
      res.setHeader("Cache-Control", "public, max-age=300");
      res.json({ status: "OK", source: "Google Actualités RSS", language: "fr", cached: true, stale: true, articles: newsCache.items });
      return;
    }
    const message = error instanceof Error ? error.message : "Erreur de chargement des actualités";
    res.status(502).json({ status: "ERROR", message: "Actualités temporairement indisponibles : " + message });
  }
});

// COUPONS VIP — catalogue et matchs officiels uniquement.
// Aucun pronostic ni résultat fictif n'est généré par cette route.
app.get("/api/vip/coupons", async (_req, res) => {
  try {
    const from = localDate();
    const to = addDays(from, 7);
    const data = await footballRequest("/matches", {
      dateFrom: from,
      dateTo: to
    });
    const matches = (Array.isArray(data.matches) ? data.matches : [])
      .filter((match: AnyObject) =>
        match && Number.isInteger(Number(match.id)) &&
        match.homeTeam?.id && match.awayTeam?.id &&
        ["SCHEDULED", "TIMED", "IN_PLAY", "PAUSED", "FINISHED"].includes(match.status)
      )
      .map((match: AnyObject) => ({
        id: match.id,
        utcDate: match.utcDate,
        status: match.status,
        competition: match.competition?.name || null,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        score: sanitizeScheduledMatch(match).score
      }));
    res.setHeader("Cache-Control", "no-store");
    res.json({
      status: "OK",
      source: "football-data.org API V4",
      dateFrom: from,
      dateTo: to,
      couponTypes: [
        { id: "DUO", name: "Duo", selections: 2 },
        { id: "TRIO", name: "Trio", selections: 3 },
        { id: "SECURITE", name: "Sécurité", selections: 2, note: "Sélection prudente, sans garantie de gain." }
      ],
      totalMatches: matches.length,
      matches,
      coupons: [],
      message: "Choisissez des matchs réels pour composer un coupon. Aucun pari ni résultat n'est inventé."
    });
  } catch (error) {
    handleError(res, error);
  }
});

// ROUTE INCONNUE
app.use((_req, res) => {
  res.status(404).json({
    status: "ERROR",
    message: "Route introuvable"
  });
});

// DEMARRAGE SERVEUR
app.listen(PORT, "0.0.0.0", () => {
  console.log(
    `DRABO73 VIP PRONOS V4.0.0 démarré sur le port ${PORT}`
  );

  console.log("Backend: server.ts");

  console.log(
    `Football token configured: ${Boolean(FOOTBALL_TOKEN)}`
  );

  console.log(
    `Owner configured: ${ownerConfigured()}`
  );
});
