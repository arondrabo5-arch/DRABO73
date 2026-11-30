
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

app.use(cors());
app.use(express.json({ limit: "1mb" }));

// =====================================
// OUTILS ET DATES
// =====================================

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

// =====================================
// PROPRIETAIRE
// =====================================

function createOwnerToken() {
  const payload = Buffer.from(JSON.stringify({
    role: "owner",
    vip: true,
    vipPlan: "ADMIN_LIFETIME",
    vipLifetime: true,
    analysis: true,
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

  const parts = token.split(".");
  if (parts.length !== 2) return false;

  const [payload, signature] = parts;

  const expected = crypto
    .createHmac("sha256", OWNER_TOKEN_SECRET)
    .update(payload)
    .digest("hex");

  if (!safeEqual(signature, expected)) return false;

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString()
    );

    return data.role === "owner" &&
      data.vip === true &&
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

// =====================================
// FOOTBALL-DATA API V4
// =====================================

async function footballRequest(endpoint) {
  if (!FOOTBALL_TOKEN) {
    const error = new Error(
      "Aucun jeton FOOTBALL_DATA_API_KEY configuré"
    );
    error.status = 503;
    throw error;
  }

  const controller = new AbortController();
  const timeout = setTimeout(
    () => controller.abort(),
    15000
  );

  try {
    const response = await fetch(
      `${API_BASE}${endpoint}`,
      {
        method: "GET",
        headers: {
          "X-Auth-Token": FOOTBALL_TOKEN,
          "Accept": "application/json"
        },
        signal: controller.signal
      }
    );

    const data = await response.json().catch(() => ({}));

    if (!response.ok) {
      const error = new Error(
        data.message || `Football API erreur ${response.status}`
      );
      error.status = response.status;
      throw error;
    }

    return data;
  } finally {
    clearTimeout(timeout);
  }
}

function handleError(res, error) {
  console.error("DRABO73:", error.message);

  return res.status(
    error.status ||
    (error.name === "AbortError" ? 504 : 500)
  ).json({
    status: "ERROR",
    message: error.name === "AbortError"
      ? "Délai de connexion dépassé"
      : error.message
  });
}

// =====================================
// DONNEES REELLES ET HISTORIQUES
// =====================================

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

  return {
    played: matches.length,
    wins,
    draws,
    losses,
    goalsFor,
    goalsAgainst,
    averageScored: Number(
      (goalsFor / matches.length).toFixed(2)
    ),
    averageConceded: Number(
      (goalsAgainst / matches.length).toFixed(2)
    )
  };
}

// =====================================
// CALCUL POISSON
// =====================================

function poissonProbability(k, lambda) {
  let factorial = 1;

  for (let i = 2; i <= k; i++) {
    factorial *= i;
  }

  return (
    Math.exp(-lambda) *
    Math.pow(lambda, k) /
    factorial
  );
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

  const total = scores.reduce(
    (sum, item) => sum + item.probability,
    0
  );

  if (!total) {
    throw new Error("Calcul Poisson impossible");
  }

  for (const score of scores) {
    score.probability /= total;
  }

  const sum = condition =>
    scores
      .filter(condition)
      .reduce((total, score) => total + score.probability, 0);

  const homeWin = sum(s => s.home > s.away);
  const draw = sum(s => s.home === s.away);
  const awayWin = sum(s => s.home < s.away);

  const percent = value =>
    Number((value * 100).toFixed(2));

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

// =====================================
// ACCUEIL ET SANTE
// =====================================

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
    ownerConfigured: Boolean(
      OWNER_ACCESS_CODE && OWNER_TOKEN_SECRET
    ),
    date: localDate(),
    timezone: TIMEZONE
  });
});

// =====================================
// PROPRIETAIRE
// =====================================

app.post("/api/owner/access", (req, res) => {
  if (!OWNER_ACCESS_CODE || !OWNER_TOKEN_SECRET) {
    return res.status(503).json({
      status: "ERROR",
      message: "Configuration propriétaire manquante"
    });
  }

  const code = String(req.body?.code || "");

  if (!safeEqual(code, OWNER_ACCESS_CODE)) {
    return res.status(401).json({
      status: "ERROR",
      message: "Code propriétaire incorrect"
    });
  }

  res.json({
    status: "OK",
    role: "owner",
    vip: true,
    vipLifetime: true,
    vipPlan: "ADMIN_LIFETIME",
    analysis: true,
    paymentRequired: false,
    token: createOwnerToken()
  });
});

app.get("/api/owner/verify", requireOwner, (req, res) => {
  res.json({
    status: "OK",
    role: "owner",
    vip: true,
    vipLifetime: true,
    vipPlan: "ADMIN_LIFETIME",
    analysis: true,
    paymentRequired: false
  });
});

// =====================================
// MATCHS DU JOUR
// Date de fin exclusive : lendemain
// =====================================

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
      dateTo,
      total: data.matches?.length || 0,
      matches: data.matches || []
    });
  } catch (error) {
    handleError(res, error);
  }
});

// =====================================
// PROCHAINS MATCHS
// =====================================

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

// =====================================
// HISTORIQUE DES RESULTATS
// =====================================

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

// =====================================
// MATCHS SUR UNE PERIODE
// =====================================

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

    const exclusiveDateTo = addDays(to, 1);

    const data = await footballRequest(
      `/matches?dateFrom=${from}&dateTo=${exclusiveDateTo}`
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

// =====================================
// DETAILS D'UN MATCH
// =====================================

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

    res.json({
      status: "OK",
      match: data
    });
  } catch (error) {
    handleError(res, error);
  }
});

// =====================================
// EQUIPES
// =====================================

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

    res.json({
      status: "OK",
      team: data
    });
  } catch (error) {
    handleError(res, error);
  }
});

// =====================================
// MATCHS RECENTS D'UNE EQUIPE
// =====================================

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
      .filter(m =>
        m.status === "FINISHED" &&
        Number.isInteger(m.score?.fullTime?.home) &&
        Number.isInteger(m.score?.fullTime?.away)
      )
      .sort((a, b) =>
        new Date(b.utcDate) - new Date(a.utcDate)
      );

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

// =====================================
// COMPETITIONS
// =====================================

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

// =====================================
// CLASSEMENT
// =====================================

app.get(
  "/api/competitions/:id/standings",
  async (req, res) => {
    try {
      const id = validId(req.params.id);

      if (!id) {
        return res.status(400).json({
          status: "ERROR",
          message: "Compétition invalide"
        });
      }

      const data = await footballRequest(
        `/competitions/${id}/standings`
      );

      res.json({
        status: "OK",
        standings: data.standings || [],
        competition: data.competition || null
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// =====================================
// MATCHS D'UNE COMPETITION
// =====================================

app.get(
  "/api/competitions/:id/matches",
  async (req, res) => {
    try {
      const id = validId(req.params.id);

      if (!id) {
        return res.status(400).json({
          status: "ERROR",
          message: "Compétition invalide"
        });
      }

      const data = await footballRequest(
        `/competitions/${id}/matches`
      );

      res.json({
        status: "OK",
        total: data.matches?.length || 0,
        matches: data.matches || []
      });
    } catch (error) {
      handleError(res, error);
    }
  }
);

// =====================================
// ANALYSES VIP : 5 DERNIERS MATCHS
// =====================================

app.get("/api/analyses/:matchId", async (req, res) => {
  try {
    const matchId = validId(req.params.matchId);

    if (!matchId) {
      return res.status(400).json({
        status: "ERROR",
        message: "Identifiant de match invalide"
      });
    }

    // L'identifiant demandé doit être un vrai ID de match
    const match = await footballRequest(
      `/matches/${matchId}`
    );

    const homeId = match.homeTeam?.id;
    const awayId = match.awayTeam?.id;

    if (!homeId || !awayId) {
      return res.status(422).json({
        status: "ERROR",
        message: "Équipes introuvables"
      });
    }

    // Les deux historiques sont récupérés en parallèle
    const [homeMatches, awayMatches] = await Promise.all([
      getLastFiveMatches(homeId),
      getLastFiveMatches(awayId)
    ]);

    // Pas de prédiction si les données sont insuffisantes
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
      (homeStats.averageScored +
        awayStats.averageConceded) / 2
    ));

    const lambdaAway = Math.min(8, Math.max(
      0.05,
      (awayStats.averageScored +
        homeStats.averageConceded) / 2
    ));

    const poisson = calculatePoisson(
      lambdaHome,
      lambdaAway
    );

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
      probabilities: poisson.probabilities,
      exactScores: poisson.exactScores,
      disclaimer:
        "Estimations statistiques, jamais des garanties."
    });
  } catch (error) {
    handleError(res, error);
  }
});

// =====================================
// ANCIENNE ROUTE : COMPATIBILITE
// =====================================

app.get("/api/analysis/:id", (req, res) => {
  res.redirect(
    307,
    `/api/analyses/${encodeURIComponent(req.params.id)}`
  );
});

// =====================================
// DIAGNOSTIC FOOTBALL
// =====================================

app.get("/api/football-diagnostic", (req, res) => {
  res.json({
    status: "OK",
    provider: "football-data.org",
    apiVersion: "V4",
    tokenConfigured: Boolean(FOOTBALL_TOKEN),
    analysisRoute: "/api/analyses/:matchId",
    historyPerTeam: 5,
    fakeStatistics: false,
    timezone: TIMEZONE
  });
});

// =====================================
// ROUTE INCONNUE
// =====================================

app.use((req, res) => {
  res.status(404).json({
    status: "ERROR",
    message: "Route introuvable",
    path: req.originalUrl
  });
});

// =====================================
// ERREURS GLOBALES
// =====================================


app.listen(PORT, "0.0.0.0", () => {
  console.log("--------------------------------");
  console.log("DRABO73 VIP PRONOS V4.0.0");
  console.log("LA CONFIANCE RESTE");
  console.log(`Serveur actif sur le port ${PORT}`);
  console.log(`Football API: ${Boolean(FOOTBALL_TOKEN)}`);
  console.log(
    `Owner configured: ${Boolean(
      OWNER_ACCESS_CODE && OWNER_TOKEN_SECRET
    )}`
  );
  console.log("Analysis route: /api/analyses/:matchId");
  console.log("History: 5 derniers matchs terminés");
  console.log("--------------------------------");
});
