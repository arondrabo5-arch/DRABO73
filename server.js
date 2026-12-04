import express from "express";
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

const OWNER_EMAIL = (process.env.OWNER_EMAIL || "").trim();
const OWNER_WALLET_PHONE = (process.env.OWNER_WALLET_PHONE || "").trim();

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// --------------------------------------------------
// UTILITAIRES
// --------------------------------------------------

function localDate(date = new Date()) {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: TIMEZONE,
    year: "numeric",
    month: "2-digit",
    day: "2-digit"
  }).format(date);
}

function addDays(dateString, days) {
  const date = new Date(`${dateString}T12:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function validId(value) {
  const id = Number(value);
  return Number.isSafeInteger(id) && id > 0 ? id : null;
}

function safeEqual(a, b) {
  const first = Buffer.from(String(a || ""));
  const second = Buffer.from(String(b || ""));
  return first.length === second.length &&
    crypto.timingSafeEqual(first, second);
}

function handleError(res, error) {
  console.error("DRABO73:", error?.message || error);
  const status = Number(error?.status) ||
    (error?.name === "AbortError" ? 504 : 500);

  return res.status(status).json({
    status: "ERROR",
    message: error?.name === "AbortError"
      ? "Délai de connexion dépassé"
      : (error?.message || "Erreur serveur")
  });
}

function ownerConfigured() {
  return Boolean(OWNER_ACCESS_CODE && OWNER_TOKEN_SECRET);
}

// --------------------------------------------------
// AUTHENTIFICATION PROPRIETAIRE
// --------------------------------------------------

function createOwnerToken() {
  if (!OWNER_TOKEN_SECRET) {
    throw new Error("OWNER_TOKEN_SECRET non configuré");
  }

  const payload = Buffer.from(JSON.stringify({
    role: "owner",
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    analysis: true,
    couponsUnlocked: true,
    paymentRequired: false,
    exp: Date.now() + 30 * 24 * 60 * 60 * 1000
  })).toString("base64url");

  const signature = crypto
    .createHmac("sha256", OWNER_TOKEN_SECRET)
    .update(payload)
    .digest("hex");

  return `${payload}.${signature}`;
}

function verifyOwnerToken(token) {
  if (!token || !OWNER_TOKEN_SECRET) return false;

  const parts = String(token).split(".");
  if (parts.length !== 2) return false;

  const [payload, signature] = parts;
  const expected = crypto
    .createHmac("sha256", OWNER_TOKEN_SECRET)
    .update(payload)
    .digest("hex");

  if (!safeEqual(signature, expected)) return false;

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    );
    return data.role === "owner" &&
      data.vip === true &&
      data.vipLifetime === true &&
      data.exp > Date.now();
  } catch {
    return false;
  }
}

function requireOwner(req, res, next) {
  const authorization = req.headers.authorization || "";
  const token = authorization.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";

  if (!verifyOwnerToken(token)) {
    return res.status(401).json({
      status: "ERROR",
      message: "Accès propriétaire refusé"
    });
  }

  next();
}

function ownerLogin(req, res) {
  if (!ownerConfigured()) {
    return res.status(503).json({
      status: "ERROR",
      message: "Configuration propriétaire manquante sur Render"
    });
  }

  const suppliedCode = String(
    req.body?.code ||
    req.body?.accessCode ||
    req.body?.ownerCode ||
    req.body?.password ||
    ""
  );

  if (!safeEqual(suppliedCode, OWNER_ACCESS_CODE)) {
    return res.status(401).json({
      status: "ERROR",
      message: "Code propriétaire incorrect"
    });
  }

  const token = createOwnerToken();

  return res.json({
    status: "OK",
    authenticated: true,
    role: "ADMIN",
    owner: true,
    vip: true,
    vipActive: true,
    vipLifetime: true,
    vipPlan: "ADMIN_LIFETIME",
    analysis: true,
    analysesUnlocked: true,
    couponsUnlocked: true,
    requiresPayment: false,
    paymentRequired: false,
    token,
    ownerEmail: OWNER_EMAIL || null,
    ownerWalletPhone: OWNER_WALLET_PHONE || null
  });
}

app.post("/api/owner/verify", ownerLogin);
app.post("/api/owner/access", ownerLogin);

app.get("/api/owner/verify", requireOwner, (req, res) => {
  res.json({
    status: "OK",
    authenticated: true,
    role: "ADMIN",
    owner: true,
    vip: true,
    vipActive: true,
    vipLifetime: true,
    vipPlan: "ADMIN_LIFETIME",
    analysis: true,
    analysesUnlocked: true,
    couponsUnlocked: true,
    requiresPayment: false,
    paymentRequired: false,
    ownerEmail: OWNER_EMAIL || null,
    ownerWalletPhone: OWNER_WALLET_PHONE || null
  });
});

app.get("/api/owner/access", requireOwner, (req, res) => {
  res.json({
    status: "OK",
    authenticated: true,
    role: "ADMIN",
    owner: true,
    vip: true,
    vipActive: true,
    vipLifetime: true,
    vipPlan: "ADMIN_LIFETIME",
    analysis: true,
    analysesUnlocked: true,
    couponsUnlocked: true,
    requiresPayment: false,
    paymentRequired: false,
    ownerEmail: OWNER_EMAIL || null,
    ownerWalletPhone: OWNER_WALLET_PHONE || null
  });
});

// --------------------------------------------------
// FOOTBALL-DATA.ORG API V4
// --------------------------------------------------

async function footballRequest(endpoint) {
  if (!FOOTBALL_TOKEN) {
    const error = new Error(
      "Aucun jeton FOOTBALL_DATA_API_KEY configuré sur le serveur"
    );
    error.status = 503;
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 15000);

  try {
    const response = await fetch(`${API_BASE}${endpoint}`, {
      method: "GET",
      headers: {
        "X-Auth-Token": FOOTBALL_TOKEN,
        "Accept": "application/json"
      },
      signal: controller.signal
    });

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(
        data.message || `Football-data.org erreur HTTP ${response.status}`
      );
      error.status = response.status;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

async function getLastFiveMatches(teamId) {
  const data = await footballRequest(
    `/teams/${teamId}/matches?status=FINISHED&limit=20`
  );

  return (data.matches || [])
    .filter(match =>
      match.status === "FINISHED" &&
      Number.isInteger(match.score?.fullTime?.home) &&
      Number.isInteger(match.score?.fullTime?.away)
    )
    .sort((a, b) =>
      new Date(b.utcDate).getTime() -
      new Date(a.utcDate).getTime()
    )
    .slice(0, 5);
}

function teamStats(matches, teamId) {
  let goalsFor = 0;
  let goalsAgainst = 0;
  let wins = 0;
  let draws = 0;
  let losses = 0;

  for (const match of matches) {
    const isHome = match.homeTeam.id === teamId;
    const homeGoals = match.score.fullTime.home;
    const awayGoals = match.score.fullTime.away;
    const scored = isHome ? homeGoals : awayGoals;
    const conceded = isHome ? awayGoals : homeGoals;

    goalsFor += scored;
    goalsAgainst += conceded;

    if (scored > conceded) wins++;
    else if (scored === conceded) draws++;
    else losses++;
  }

  const played = matches.length;

  return {
    played,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    averageScored: Number((goalsFor / played).toFixed(2)),
    averageConceded: Number((goalsAgainst / played).toFixed(2))
  };
}

// --------------------------------------------------
// MODELE DE POISSON
// --------------------------------------------------

function poissonProbability(k, lambda) {
  let factorial = 1;
  for (let i = 2; i <= k; i++) factorial *= i;

  return Math.exp(-lambda) * Math.pow(lambda, k) / factorial;
}

function calculatePoisson(lambdaHome, lambdaAway) {
  const scores = [];

  for (let home = 0; home <= 10; home++) {
    for (let away = 0; away <= 10; away++) {
      scores.push({
        home,
        away,
        probability:
          poissonProbability(home, lambdaHome) *
          poissonProbability(away, lambdaAway)
      });
    }
  }

  const total = scores.reduce((sum, item) => sum + item.probability, 0);
  if (!Number.isFinite(total) || total <= 0) {
    throw new Error("Calcul Poisson impossible");
  }

  for (const score of scores) score.probability /= total;

  const sum = condition => scores
    .filter(condition)
    .reduce((value, score) => value + score.probability, 0);

  const homeWin = sum(s => s.home > s.away);
  const draw = sum(s => s.home === s.away);
  const awayWin = sum(s => s.home < s.away);
  const percent = value => Number((value * 100).toFixed(2));

  const exactScores = [...scores]
    .sort((a, b) => b.probability - a.probability)
    .slice(0, 3)
    .map(score => ({
      score: `${score.home}-${score.away}`,
      probability: percent(score.probability)
    }));

  return {
    probabilities: {
      "1": percent(homeWin),
      "X": percent(draw),
      "2": percent(awayWin),
      "1X": percent(homeWin + draw),
      "X2": percent(draw + awayWin),
      "12": percent(homeWin + awayWin)
    },
    exactScores
  };
}

// --------------------------------------------------
// ACCUEIL, SANTE ET STATUT
// --------------------------------------------------

app.get("/", (req, res) => {
  res.json({
    status: "OK",
    application: "DRABO73 VIP PRONOS",
    slogan: "LA CONFIANCE RESTE",
    version: "4.0.0",
    server: "Serveur actif"
  });
});

app.get("/health", (req, res) => {
  res.json({
    status: "OK",
    server: "DRABO73",
    time: new Date().toISOString()
  });
});

app.get("/api/health", (req, res) => {
  res.json({
    status: "OK",
    server: "DRABO73",
    time: new Date().toISOString()
  });
});

app.get("/api/status", (req, res) => {
  res.json({
    status: "OK",
    application: "DRABO73 VIP PRONOS",
    slogan: "LA CONFIANCE RESTE",
    version: "4.0.0",
    server: "server.js",
    backendEntry: "server.js",
    inclusiveDates: true,
    footballTokenConfigured: Boolean(FOOTBALL_TOKEN),
    ownerConfigured: ownerConfigured(),
    date: localDate(),
    timezone: TIMEZONE
  });
});

// --------------------------------------------------
// MATCHS
// --------------------------------------------------

app.get("/api/matches", async (req, res) => {
  try {
    const date = localDate();
    const dateTo = addDays(date, 1);
    const data = await footballRequest(
      `/matches?dateFrom=${date}&dateTo=${dateTo}`
    );

    res.json({
      status: "OK",
      date,
      dateTo: date,
      total: data.matches?.length || 0,
      matches: data.matches || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/matches/upcoming", async (req, res) => {
  try {
    const dateFrom = localDate();
    const dateTo = addDays(dateFrom, 8);
    const data = await footballRequest(
      `/matches?dateFrom=${dateFrom}&dateTo=${dateTo}&status=SCHEDULED`
    );

    res.json({
      status: "OK",
      dateFrom,
      dateTo,
      total: data.matches?.length || 0,
      matches: data.matches || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/matches/history", async (req, res) => {
  try {
    const dateTo = localDate();
    const dateFrom = addDays(dateTo, -7);
    const exclusiveDateTo = addDays(dateTo, 1);
    const data = await footballRequest(
      `/matches?dateFrom=${dateFrom}&dateTo=${exclusiveDateTo}&status=FINISHED`
    );

    res.json({
      status: "OK",
      dateFrom,
      dateTo,
      total: data.matches?.length || 0,
      matches: data.matches || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/matches/period", async (req, res) => {
  try {
    const from = String(req.query.from || localDate());
    const to = String(req.query.to || addDays(from, 7));

    if (
      !/^\d{4}-\d{2}-\d{2}$/.test(from) ||
      !/^\d{4}-\d{2}-\d{2}$/.test(to) ||
      from > to
    ) {
      return res.status(400).json({
        status: "ERROR",
        message: "Dates invalides"
      });
    }

    const data = await footballRequest(
      `/matches?dateFrom=${from}&dateTo=${addDays(to, 1)}`
    );

    res.json({
      status: "OK",
      dateFrom: from,
      dateTo: to,
      total: data.matches?.length || 0,
      matches: data.matches || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/matches/:id", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) {
      return res.status(400).json({
        status: "ERROR",
        message: "Identifiant de match invalide"
      });
    }

    const data = await footballRequest(`/matches/${id}`);
    res.json({ status: "OK", match: data });
  } catch (error) {
    handleError(res, error);
  }
});

// --------------------------------------------------
// EQUIPES
// --------------------------------------------------

app.get("/api/teams/:id/matches", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) {
      return res.status(400).json({
        status: "ERROR",
        message: "Identifiant équipe invalide"
      });
    }

    const data = await footballRequest(
      `/teams/${id}/matches?status=FINISHED&limit=20`
    );

    const matches = (data.matches || [])
      .filter(match =>
        match.status === "FINISHED" &&
        Number.isInteger(match.score?.fullTime?.home) &&
        Number.isInteger(match.score?.fullTime?.away)
      )
      .sort((a, b) => new Date(b.utcDate) - new Date(a.utcDate));

    res.json({
      status: "OK",
      teamId: id,
      total: matches.length,
      matches
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/teams/:id", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) {
      return res.status(400).json({
        status: "ERROR",
        message: "Identifiant équipe invalide"
      });
    }

    const data = await footballRequest(`/teams/${id}`);
    res.json({ status: "OK", team: data });
  } catch (error) {
    handleError(res, error);
  }
});

// --------------------------------------------------
// COMPETITIONS ET CLASSEMENTS
// --------------------------------------------------

app.get("/api/competitions", async (req, res) => {
  try {
    const data = await footballRequest("/competitions");
    res.json({
      status: "OK",
      total: data.competitions?.length || 0,
      competitions: data.competitions || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/competitions/:id/standings", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) {
      return res.status(400).json({
        status: "ERROR",
        message: "Compétition invalide"
      });
    }

    const data = await footballRequest(`/competitions/${id}/standings`);
    res.json({
      status: "OK",
      standings: data.standings || [],
      competition: data.competition || null
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/competitions/:id/matches", async (req, res) => {
  try {
    const id = validId(req.params.id);
    if (!id) {
      return res.status(400).json({
        status: "ERROR",
        message: "Compétition invalide"
      });
    }

    const data = await footballRequest(`/competitions/${id}/matches`);
    res.json({
      status: "OK",
      total: data.matches?.length || 0,
      matches: data.matches || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

// --------------------------------------------------
// ANALYSES
// GET /api/analyses?limit=5 : liste les vrais matchs
// GET /api/analyses/:matchId : analyse Poisson d'un match
// --------------------------------------------------

app.get("/api/analyses", async (req, res) => {
  try {
    const requestedLimit = Number.parseInt(req.query.limit, 10);
    const limit = Number.isFinite(requestedLimit)
      ? Math.min(20, Math.max(1, requestedLimit))
      : 5;

    const dateFrom = localDate();
    const dateTo = addDays(dateFrom, 8);
    const data = await footballRequest(
      `/matches?dateFrom=${dateFrom}&dateTo=${dateTo}`
    );

    const matches = (data.matches || [])
      .filter(match => match.homeTeam?.id && match.awayTeam?.id)
      .slice(0, limit)
      .map(match => ({
        id: match.id,
        utcDate: match.utcDate,
        status: match.status,
        competition: match.competition?.name || null,
        homeTeam: match.homeTeam,
        awayTeam: match.awayTeam,
        score: match.score || null,
        analysisUrl: `/api/analyses/${match.id}`
      }));

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      dateFrom,
      dateTo,
      total: matches.length,
      limit,
      matches,
      note: "Cette route liste les matchs réels. Demandez /api/analyses/:matchId pour calculer une analyse Poisson."
    });
  } catch (error) {
    handleError(res, error);
  }
});

app.get("/api/analyses/:matchId", async (req, res) => {
  try {
    const matchId = validId(req.params.matchId);
    if (!matchId) {
      return res.status(400).json({
        status: "ERROR",
        message: "Identifiant de match invalide"
      });
    }

    const match = await footballRequest(`/matches/${matchId}`);
    const homeId = match.homeTeam?.id;
    const awayId = match.awayTeam?.id;

    if (!homeId || !awayId) {
      return res.status(422).json({
        status: "ERROR",
        message: "Équipes introuvables"
      });
    }

    const [homeMatches, awayMatches] = await Promise.all([
      getLastFiveMatches(homeId),
      getLastFiveMatches(awayId)
    ]);

    if (homeMatches.length < 5 || awayMatches.length < 5) {
      return res.status(422).json({
        status: "UNAVAILABLE",
        message: "Cinq matchs terminés réels sont requis pour chaque équipe.",
        predictionAvailable: false,
        homeMatchesFound: homeMatches.length,
        awayMatchesFound: awayMatches.length,
        requiredPerTeam: 5
      });
    }

    const homeStats = teamStats(homeMatches, homeId);
    const awayStats = teamStats(awayMatches, awayId);

    const lambdaHome = Math.min(8, Math.max(
      0.05,
      (homeStats.averageScored + awayStats.averageConceded) / 2
    ));

    const lambdaAway = Math.min(8, Math.max(
      0.05,
      (awayStats.averageScored + homeStats.averageConceded) / 2
    ));

    const poisson = calculatePoisson(lambdaHome, lambdaAway);

    res.json({
      status: "OK",
      source: "football-data.org API V4",
      method: "Poisson",
      match: {
        id: match.id,
        homeTeam: match.homeTeam.name,
        awayTeam: match.awayTeam.name,
        homeTeamId: homeId,
        awayTeamId: awayId,
        date: match.utcDate,
        competition: match.competition?.name || null,
        status: match.status,
        score: match.score || null
      },
      history: {
        requiredPerTeam: 5,
        home: {
          team: match.homeTeam.name,
          stats: homeStats,
          matches: homeMatches
        },
        away: {
          team: match.awayTeam.name,
          stats: awayStats,
          matches: awayMatches
        }
      },
      expectedGoals: {
        home: Number(lambdaHome.toFixed(2)),
        away: Number(lambdaAway.toFixed(2))
      },
 